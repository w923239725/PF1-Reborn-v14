import { activeRules, character, cn, designated } from "../character/actor";
import { ruleBonuses } from "../character/house";
import { casting, manualCastingLevel, manualHD, manualRestActor } from "../character/daily";
import { stature } from "../character/stature";
import { wornBonuses } from "../content/crb2/gear";
import { occupied } from "../core/followers";
import { healthState, linkConHP, requireManualHD } from "../depth/health";
import { passiveConditions } from "../spells/effects";
import { canCastInForm } from "../forms/catalog";
import { checkGM, currentRequest, scope, writer, writerEpoch } from "../lab/authority";
import { LabError } from "../lab/settlement";
import { digest } from "../lab/stamp";
import { disclosed } from "../library";
import { decision } from "../governance/policy";
import { visibleSource } from "../governance/registry";
import { commit, goods, ledger, undo, type Step } from "../economy/ledger";
import { carriedInventory } from "../quarter/load";
import { attends, pc as partyPC } from "../quarter/state";
import { available, slotKey, spendSlot } from "../spells/books";
import { device } from "../spells/consumable";
import { button, confirm, esc, text } from "../spells/display";
import { durationSeconds, routineManualTarget, timedSpells, timers, timerAbilityBonus, timerBonuses, type Timed } from "../time/effects";
import { actorLabels, routine, type Cast, type Choice, type Roster, type Routine } from "./routine-model";
import { z } from "zod";

type Actor=foundry.documents.Actor;
const say=(zh:string,en:string)=>cn()?zh:en;
const blocked=()=>new LabError("Blocked");
const request=z.strictObject({queue:routine,revision:z.string().regex(/^[a-f0-9]{64}$/)});
const livingOnly=["barkskin","death-ward","bears-endurance"];
const outOfCombat=(a:Actor,user:LabUser)=>!a.isToken && a.visible && game.actors.get(a.id)===a &&
  (!a.system.venue || a.system.venue==="none") && disclosed(a,user) && !occupied(a);
const unlinked=(a:Actor)=>!a.system.masterLink && !a.system.bond;
const builtPC=(a:Actor)=>a.type==="character" && !!a.system.build && unlinked(a);
const owns=(a:Actor,user:LabUser)=>game.users.get(user.id)===user && a.testUserPermission(user,"OWNER");
function ownedCaster(id:string,user:LabUser) {
  const a=game.actors.get(id);
  return a && (builtPC(a) || manualRestActor(a) && partyPC(a) && attends(a)) &&
    outOfCombat(a,user) && owns(a,user)?a:undefined;
}
function target(a:Actor,user:LabUser,check:ReturnType<typeof decision>) {
  if (a.type==="character" && unlinked(a)) {
    if ((builtPC(a) || partyPC(a) && attends(a)) && outOfCombat(a,user))
      return {a,proof:[a.name,a.type,!!a.system.build,manualRestActor(a)?manualHD(a.system):null]};
    return;
  }
  if (a.type!=="npc" || a.system.build || a.system.masterLink && a.system.bond) return;
  const link=a.system.masterLink??a.system.bond;
  if (!link || link.suspended || !Number.isInteger(link.rank) || link.rank<1 || link.rank>20) return;
  const master=game.actors.get(link.master);
  if (!partyPC(master) || !attends(master) || !owns(master,user) ||
      !outOfCombat(a,user) || !master.visible || !visibleSource(a.system.creature,check,user)) return;
  return {a,proof:[a.name,a.type,link,master.id]};
}
function spellAllowsTarget(a:Actor,spell:string) {
  return (!livingOnly.includes(spell) || !a.system.magic?.undead) &&
    (spell!=="bears-endurance" || !manualRestActor(a) || manualHD(a.system)!==null) &&
    (spell!=="air-walk" || stature(a).current.name!=="colossal");
}
function castingIssue(a:Actor,user:LabUser) {
  const state=healthState(a);
  if (state==="dead") return say("施法者已死亡","Caster is dead");
  const conditions=passiveConditions(a);
  if (conditions.has("stunned")) return say("施法者处于震慑状态","Caster is stunned");
  if (conditions.has("unconscious") || state==="unconscious" || state==="dying" || state==="stable")
    return say("施法者失去意识","Caster is unconscious");
  if (!canCastInForm(a,user)) return say("当前形态无法施法","Caster cannot cast in the current form");
}
export function routineCasterIssue(id:string,user=game.user) {
  const a=ownedCaster(id,user);
  return a && castingIssue(a,user);
}
export class RoutineCasterError extends LabError {
  constructor(readonly row:number,readonly reason:string) { super("Blocked"); }
  get detail() {return say(`第 ${this.row} 行：${this.reason}`,`Row ${this.row}: ${this.reason}`);}
}
const personal=(s:typeof timedSpells[number])=>s.rule.kind==="auto" && s.rule.target==="self" ||
  routineManualTarget(s.id)==="self" || ["heightened-awareness","see-invisibility"].includes(s.id);
const sourceAllowed=(entry:Choice["cast"],check:ReturnType<typeof decision>)=>
  [entry.spell,`class-${entry.book}`].every(contentId=>check({contentId}).availability==="allowed");
const deviceAllowed=(item:foundry.documents.Item,a:Actor,user:LabUser,check:ReturnType<typeof decision>)=>
  item.parent===a && item.visible && item.testUserPermission(user,"OBSERVER") &&
  item.system.identified!==false && check(item.system).availability==="allowed";
function source(entry:Omit<Cast,"targets"|"energy">,user:LabUser,check:ReturnType<typeof decision>,row?:number) {
  const a=ownedCaster(entry.caster,user);
  const spell=timedSpells.find(s=>s.id===entry.spell);
  if (!a) throw blocked();
  const issue=castingIssue(a,user);
  if (issue) throw row===undefined?blocked():new RoutineCasterError(row,issue);
  if (!spell || !sourceAllowed(entry,check)) throw blocked();
  const hero=a.system.build?character(a):undefined,binding=spell.bindings.find(b=>b.book===entry.book);
  if (!binding || hero && !hero.levels[entry.book]) throw blocked();
  const level=binding.level,key=slotKey(entry.book,level),slot=a.system.spellSlots[key];
  const caster=hero?casting(hero,entry.book,level):undefined;
  const cl=caster?.cl??manualCastingLevel(a,entry.book);
  const unlocked=caster?.unlocked??!!(slot && slot.capacity>0);
  if (cl===null) throw blocked();
  if (entry.source==="slot") {
    if (!unlocked || !available(slot,entry.book,spell)) throw blocked();
    return {a,spell,cl,slot,key,level};
  }
  const item=entry.item && a.items.get(entry.item);
  if (!item || !deviceAllowed(item,a,user,check)) throw blocked();
  const d=device(item);
  if (!d || d.spell.id!==spell.id || d.book!==entry.book || d.use.kind!==entry.source ||
      d.left<1 || d.use.charges<1 || entry.source==="scroll" && (!unlocked || cl<d.use.cl)) throw blocked();
  return {a,spell,cl:d.use.cl,item,key,level};
}
export function roster():Roster {
  const user=game.user,check=decision(undefined,undefined,user);
  if (game.users.get(user.id)!==user) return {casters:[],targets:[]};
  const list=[...game.actors].filter(a=>target(a,user,check) && healthState(a)!=="dead");
  const names=actorLabels(list);
  const targets=list.map(a=>({id:a.id,name:names.get(a.id)!}));
  const exclusions=new Map([...livingOnly,"air-walk"].map(spell=>
    [spell,list.filter(a=>!spellAllowsTarget(a,spell)).map(a=>a.id)] as const));
  const casters=list.filter(a=>ownedCaster(a.id,user)).map(a=>{
    const choices:Choice[]=[];
    const add=(cast:Choice["cast"])=>{
      try {
        const {spell,cl,item}=source(cast,user,check);
        const excludedTargets=exclusions.get(spell.id);
        choices.push({cast,label:`${text(spell).name} · ${cast.book} · ${item?.name??say("法术位","Slot")} · CL ${cl}`,
          energy:spell.id==="resist-energy",self:personal(spell),...(excludedTargets?.length && {excludedTargets})});
      } catch(error) {
        if (!(error instanceof LabError && error.code==="Blocked")) console.warn("Reborn | Routine source unavailable",a.id,error);
      }
    };
    for (const s of timedSpells) for (const b of s.bindings)
      if (a.system.spellSlots[slotKey(b.book,b.level)]) add({caster:a.id,source:"slot",book:b.book,spell:s.id});
    for (const i of a.items) {
      if (i.type!=="gear" || i.system.identified===false) continue;
      const r=i.system.product?.recipe;
      if (r && (r.kind==="wand" || r.kind==="scroll")) add({caster:a.id,source:r.kind,item:i.id,book:r.book,spell:r.spell});
    }
    return {id:a.id,name:names.get(a.id)!,choices};
  });
  return {casters:casters.filter(c=>c.choices.length),targets};
}

function overlap(a:Actor,prior:Timed[],next:Timed) {
  const hero=a.system.build?character(a):undefined;
  const worn=hero?.worn??wornBonuses(carriedInventory(a).gear);
  const ability=timerAbilityBonus(next),active=prior.flatMap(t=>timerAbilityBonus(t)??[]);
  if (ability) {
    const floor=Math.max(worn[ability.ability],...active.filter(b=>b.ability===ability.ability).map(b=>b.value));
    return {warning:floor>=ability.value,facts:floor};
  }
  const old=prior.flatMap(timerBonuses).concat(ruleBonuses(activeRules(a)));
  const bonuses=timerBonuses(next).map(b=>{
    const floor=b.type==="resistance" && b.stat==="save"?worn.save:
      b.type==="armor"?hero?.enc.armor??a.system.magic?.armor??0:
      b.type==="shield"?hero?.enc.shield??a.system.magic?.shield??0:
      b.type==="naturalEnhancement"?worn.naturalEnhancement:b.type==="deflection"?worn.deflection:b.stat==="speed"?worn.speed:0;
    const matching=old.filter(o=>(o.stat===b.stat || b.stat==="perception" && o.stat==="skill") &&
      o.type===b.type && o.energy===b.energy && (o.source===b.source || !["dodge","untyped"].includes(b.type)));
    return {floor,matching,value:b.value};
  });
  const warning=prior.some(t=>t.key===next.key && t.energy===next.energy && t.level>=next.level) ||
    bonuses.some(b=>b.floor>=b.value || b.matching.some(o=>o.value>=b.value));
  return {warning,facts:bonuses};
}
export function planRoutine(input:Routine,user:LabUser=game.user) {
  return routinePlan(input,user).plan;
}
function routinePlan(input:Routine,user:LabUser) {
  const queue=routine.parse(input),now=Math.floor(game.time.worldTime),check=decision(undefined,undefined,user);
  if (game.users.get(user.id)!==user || !Number.isSafeInteger(now)) throw blocked();
  const charges=new Map<string,Extract<Step,{kind:"spell"|"item"}>>();
  const effects=new Map<string,Extract<Step,{kind:"timed"}>>();
  const eligible=new Map([...game.actors].flatMap(a=>{
    const allowed=target(a,user,check);
    return allowed && healthState(a)!=="dead"?[[a.id,allowed] as const]:[];
  }));
  const names=actorLabels([...eligible.values()].map(({a})=>a));
  const targetReads=new Map<string,{proof:string;spells:Set<string>}>();
  const manualCasterReads: {actor:Actor; book:Cast["book"]; key:string; cl:number|null; slot:string|null}[]=[];
  const slotConfiguration=(a:Actor,key:string)=>{
    const row=a.system.spellSlots[key];
    return row?digest({...row,spent:[]}):null;
  };
  // The confirmation signs the inputs, not the clock; expiry is anchored by the writer.
  const facts:unknown[]=[queue],lines:string[]=[];
  for (const [index,entry] of queue.entries.entries()) {
    const {a,spell,cl,level,key,slot,item}=source(entry,user,check,index+1);
    if (personal(spell) && (entry.targets.length!==1 || entry.targets[0]!==a.id) ||
        (spell.id==="resist-energy")!==!!entry.energy || !Number.isInteger(cl) || cl<1 || cl>20) throw blocked();
    const duration=durationSeconds(spell,cl);
    if (duration<=0) throw blocked();
    const count=entry.targets.length,costKey=`${a.id}:${entry.source}:${item?.id??key}`;
    facts.push([a.name,cl,duration,item?goods(item):slot]);
    if (!a.system.build) {
      const read={actor:a,book:entry.book,key,cl:manualCastingLevel(a,entry.book),slot:slotConfiguration(a,key)};
      manualCasterReads.push(read);
      facts.push([read.cl,read.slot]);
    }
    if (item) {
      const existing=charges.get(costKey),before=goods(item);
      const after=existing?.kind==="item"?existing.after:structuredClone(before);
      if (!after) throw blocked();
      if (entry.source==="wand") {
        const product=item.system.product!;
        const planned=after.system.product;
        if (!planned || typeof planned!=="object" || !("charges" in planned) || typeof planned.charges!=="number") throw blocked();
        const chargesLeft=planned.charges-count;
        if (chargesLeft<0) throw blocked();
        after.system.product={...product,charges:chargesLeft};
      } else {
        const left=Number(after.system.quantity)-count;
        if (left<0) throw blocked();
        after.system.quantity=left;
      }
      charges.set(costKey,{kind:"item",id:item.id,actor:a.id,before,after});
    }
    for (const targetId of entry.targets) {
      const allowed=eligible.get(targetId),to=allowed?.a;
      if (!allowed || !to) throw blocked();
      if (spell.id==="bears-endurance") requireManualHD(to);
      if (!spellAllowsTarget(to,spell.id)) throw blocked();
      const id=foundry.utils.randomID();
      if (slot && level) {
        const existing=charges.get(costKey);
        const current={...slot,spent:existing?.kind==="spell"?existing.after:slot.spent};
        if (!available(current,entry.book,spell)) throw blocked();
        const spent=spendSlot(current,{id,book:entry.book,spell:spell.id,level}).spent;
        charges.set(costKey,{kind:"spell",actor:a.id,key,before:structuredClone(slot.spent),after:spent});
      }
      const step:Extract<Step,{kind:"timed"}>=effects.get(targetId)??{kind:"timed",actor:targetId,before:[],after:[]};
      const live=timers(to),prior=live.concat(step.after);
      if (prior.length>=100 || !Number.isSafeInteger(now+duration)) throw blocked();
      const timer:Timed={id,key:spell.id,kind:"spell",level:cl,end:now+duration,...(entry.energy && {energy:entry.energy})};
      const {warning,facts:bonuses}=overlap(to,prior,timer);
      facts.push([allowed.proof,live,bonuses]);
      if (!targetReads.has(targetId)) targetReads.set(targetId,{proof:digest([allowed.proof,live]),spells:new Set()});
      targetReads.get(targetId)!.spells.add(spell.id);
      step.after.push(linkConHP(to,timer,prior));effects.set(targetId,step);
      const cost=item?`${entry.source} · ${item.name} −1`:`${entry.book} ${level} · ${level?"−1":say("戏法","Cantrip")}`;
      lines.push(`${names.get(a.id)??a.name} → ${names.get(to.id)} · ${text(spell).name} ${entry.energy??""} · ${cost} · CL ${cl} · ${duration}s`+
        (routineManualTarget(spell.id)?say(" · 仅计时，效果由 GM 裁定"," · Timer only; GM adjudication"):"")+
        (spell.id==="see-invisibility"?say(" · 战斗中自动识破隐形"," · Detects invisibility in combat"):"")+
        (warning?say(" · 已有同等或更强加值，部分或全部不叠加"," · Equal or stronger bonus; overlaps"):""));
    }
  }
  const plan={queue,revision:digest(facts),steps:[...charges.values(),...effects.values()],summary:lines.join("\n")};
  return {plan,validateInputs(){
    const currentCheck=decision(undefined,undefined,user);
    for (const {actor,book,key,cl,slot} of manualCasterReads)
      if (manualCastingLevel(actor,book)!==cl || slotConfiguration(actor,key)!==slot) throw new LabError("Conflict");
    for (const entry of queue.entries) {
      if (!sourceAllowed(entry,currentCheck)) throw blocked();
      if (entry.item) {
        const a=game.actors.get(entry.caster),item=a?.items.get(entry.item);
        if (!a || !item || !deviceAllowed(item,a,user,currentCheck)) throw blocked();
      }
    }
    for (const [id,{proof,spells}] of targetReads) {
      const a=eligible.get(id)!.a,current=target(a,user,currentCheck);
      if (!current || healthState(a)==="dead" || [...spells].some(spell=>!spellAllowsTarget(a,spell))) throw blocked();
      const ours=new Set(effects.get(id)!.after.map(t=>t.id));
      if (digest([current.proof,timers(a).filter(t=>!ours.has(t.id))])!==proof) throw new LabError("Conflict");
    }
  }};
}
const title=()=>say("一键早操","Daily buffs");
function authenticate(m:LabMessage) {
  checkGM();
  currentRequest(m);
  if (!m.author || m.author.isGM || game.users.get(m.author.id)!==m.author || game.messages.get(m.id)!==m ||
      m.blind || !m.isContentVisible || ![m.author.id,game.user.id].every(id=>m.whisper.includes(id))) throw blocked();
  return {user:m.author,...request.parse(m.getFlag(scope,"routine"))};
}
export async function settleRoutine(value:Routine,revision:string,m?:LabMessage) {
  await commit("routine",m?.id,()=>{
    const live=m?authenticate(m):{user:game.user,queue:value,revision};
    const {plan,validateInputs}=routinePlan(live.queue,live.user);
    if (plan.revision!==revision || live.revision!==revision) throw new LabError("Conflict");
    const casters=new Map<string,number>();
    for (const [index,{caster}] of plan.queue.entries.entries()) if (!casters.has(caster)) casters.set(caster,index+1);
    const validateStep=()=>{
      if (m && authenticate(m).user!==live.user) throw blocked();
      for (const [caster,row] of casters) {
        const a=ownedCaster(caster,live.user);
        const issue=a?castingIssue(a,live.user):say("施法者已不可用","Caster unavailable");
        if (issue) throw new RoutineCasterError(row,issue);
      }
      validateInputs();
    };
    return {steps:plan.steps,summary:`${title()} · ${plan.queue.name}\n${plan.summary}`,validateStep};
  });
  ui.notifications.info(title()+" ✓");
}
export async function runRoutine(value:Routine) {
  const gm=writer(),plan=planRoutine(value);
  if (!await confirm(title(),`${plan.queue.name}\n${plan.summary}`)) return;
  if (writer()!==gm || planRoutine(value).revision!==plan.revision) throw new LabError("Conflict");
  if (designated()) return settleRoutine(value,plan.revision);
  if (game.user.isGM) throw blocked();
  const sent=await foundry.documents.ChatMessage.create({whisper:[gm.id,game.user.id],content:`<p>${title()} · ${esc(plan.queue.name)}</p>`,
    flags:{[scope]:{routine:{queue:plan.queue,revision:plan.revision},writerEpoch:writerEpoch()}}});
  if (!sent) throw new LabError("Uncertain");
  ui.notifications.info(game.i18n.localize("Reborn.Economy.sent"));
}
export async function undoRoutine() {
  checkGM();
  const last=(await ledger()).filter(e=>e.phase!=="undone").at(-1);
  if (!last || last.purpose!=="routine") throw new LabError("Conflict");
  if (await confirm(say("整批撤回","Undo batch"),last.summary)) await undo(last.id);
}
export function initRoutine(open:()=>Promise<void>) {
  Hooks.on("renderActorDirectory",(_,html)=>{
    if (!html.querySelector("[data-reborn=routines]")) {
      const root=html.querySelector<HTMLElement>(".directory-header")??html;
      button(root,"routines",open);root.lastElementChild!.textContent=title();
    }
  });
  Hooks.on("renderChatMessageHTML",(m,html)=>{
    if (!designated() || m.blind || !m.isContentVisible || !m.whisper.includes(game.user.id) ||
        !m.getFlag(scope,"routine") || html.querySelector("[data-reborn=routineApprove]")) return;
    button(html,"routineApprove",async()=>{
      try {
        const {queue,revision,user}=authenticate(m);
        const plan=planRoutine(queue,user);
        if (revision!==plan.revision) throw new LabError("Conflict");
        if (await confirm(title(),`${user.name} · ${queue.name}\n${plan.summary}`)) await settleRoutine(queue,revision,m);
      } catch (error) {
        if (!(error instanceof RoutineCasterError)) throw error;
        ui.notifications.error(error.detail);
      }
    });
    html.lastElementChild!.textContent=say("核对早操","Review buffs");
  });
}
