import { z } from "zod";
import { character, designated, type Actor } from "../character/actor";
import { sheetBreakdowns } from "../character/breakdown";
import { casting, manualCastingLevel } from "../character/daily";
import { abilities } from "../character/keys";
import { canRollManualSkill, manualSkillTotal } from "../character/manual";
import { stature } from "../character/stature";
import { visibleRanks } from "../content/view";
import { checkOptions } from "../hud/free";
import { healingCap, healthState, linkConHP, projectHeal, requireManualHD } from "../depth/health";
import { image } from "../depth/receipt";
import { applyHealing, levelPenalty } from "../depth/rules";
import { initiativeCheck, modifiers } from "../depth/service";
import { wounds } from "../depth/wounds";
import { commit, goods, type Step } from "../economy/ledger";
import { canCastInForm } from "../forms/catalog";
import { decision } from "../governance/policy";
import { requireDirector, scope } from "../lab/authority";
import { charge, usesLeft } from "../lab/capacity";
import { LabError } from "../lab/settlement";
import { digest } from "../lab/stamp";
import { disclosed } from "../library";
import { penalty } from "../rules/encounter";
import { energyTypes } from "../rules/mitigation";
import { technique } from "../rules/technique";
import { available, slotKey, spendSlot } from "../spells/books";
import { skillModifier } from "../spells/cast";
import { byId } from "../spells/catalog";
import { device } from "../spells/consumable";
import { confirm, esc, input, text } from "../spells/display";
import { passiveConditions } from "../spells/effects";
import { stacked } from "../spells/engine";
import { binding, classes, scale, type SpellDefinition } from "../spells/schema";
import { durationSeconds, routineManualTarget, timedSpells, timers } from "../time/effects";
import { encounterEpoch, registerRequest, sendRequest, type Review } from "./requests";
import { say } from "./settings";

const id=z.string().regex(/^[a-zA-Z0-9]{16}$/);
const action=z.discriminatedUnion("kind",[
  z.strictObject({kind:z.literal("spell"),spell:z.string().max(128),book:z.enum(classes),level:z.int().min(0).max(9)}),
  z.strictObject({kind:z.enum(["device","technique"]),item:id})
]);
export type ExploreIntent=z.infer<typeof action>|{kind:"check";key:string};
const request=z.strictObject({actor:id,target:id,intent:action,energy:z.enum(energyTypes).optional(),revision:z.string().length(64)});
type Request=z.infer<typeof request>;
const blocked=()=>new LabError("Blocked");
const title=()=>say("自由模式","Free exploration");

export function playMode(actor:Actor):"free"|"turn"|"waiting" {
  const c=game.combat;
  if (!c?.started && !Array.from(game.combats??[]).some(v=>v.started)) return "free";
  const p=c?.combatant;
  return c?.started && c.active && p && !p.defeated && (p.token?.actor??p.actor)===actor &&
    (game.user.isGM || !p.hidden && !p.token?.hidden && actor.isOwner)?"turn":"waiting";
}

function access(a:Actor,user:LabUser,owner:boolean) {
  if (!a || playMode(a)!=="free" || !["character","npc"].includes(a.type) || a.system.venue && a.system.venue!=="none" ||
      !a.testUserPermission(user,owner?"OWNER":"OBSERVER") || !user.isGM && !disclosed(a,user) ||
      (a.isToken?a.token?.actor!==a:game.actors.get(a.id)!==a)) throw blocked();
}
function revision(a:Actor,target:Actor,intent:Request["intent"]) {
  const i=intent.kind!=="spell"?a.items.get(intent.item):undefined;
  return digest([a.uuid,a._stats?.modifiedTime,target.uuid,target._stats?.modifiedTime,target.system.hp.value,
    i && [i._stats?.modifiedTime,i.system.quantity,i.system.product?.charges,a.getFlag(scope,`techniqueUses.${i.id}`)],
    intent.kind==="spell" && a.system.spellSlots[slotKey(intent.book,intent.level)]?.spent,game.time.worldTime,encounterEpoch()]);
}
export function canExploreAction(a:Actor) {
  if (a.isToken || a.system.venue && a.system.venue!=="none" ||
      ["unconscious","stable","dying","dead"].includes(healthState(a))) return false;
  const conditions=passiveConditions(a);
  return !conditions.has("stunned") && !conditions.has("unconscious");
}
function source(a:Actor,intent:Request["intent"],user:LabUser) {
  access(a,user,true);
  if (!canExploreAction(a)) throw blocked();
  const check=decision(undefined,undefined,user);
  const allowed=(contentId:string)=>check({contentId}).availability==="allowed";
  const steps:Step[]=[];
  let spell:SpellDefinition|undefined,cl=0,name="",self=false;
  if (intent.kind==="spell") {
    const {book,level}=intent;
    spell=byId.get(intent.spell);
    if (!spell || binding(spell,book).level!==level || !allowed(`class-${book}`) || !canCastInForm(a,user)) throw blocked();
    const key=slotKey(book,level),row=a.system.spellSlots[key];
    const stats=a.system.build?casting(character(a),book,level):undefined;
    cl=stats?.cl??manualCastingLevel(a,book)??0;
    if (stats && !stats.unlocked || !available(row,book,spell)) throw new LabError("NoSlots");
    if (level) steps.push({kind:"spell",actor:a.id,key,before:structuredClone(row.spent),
      after:spendSlot(row,{id:foundry.utils.randomID(),spell:spell.id,book,level}).spent});
    name=`${text(spell).name} · ${book} ${level}${level?" −1":""}`;
  } else {
    const i=a.items.get(intent.item);
    if (!i || i.parent!==a || !i.visible || !i.testUserPermission(user,"OBSERVER") || i.system.identified===false ||
        i.system.enabled===false || check(i.system).availability!=="allowed") throw blocked();
    name=i.name;
    if (intent.kind==="device") {
      const d=device(i);
      if (!d || !d.left || !d.use.charges || !allowed(`class-${d.book}`)) throw blocked();
      spell=d.spell;cl=d.use.cl;self=d.use.kind==="potion";
      if (!self) {
        const stats=a.system.build?casting(character(a),d.book,d.level):undefined;
        const level=stats?.cl??manualCastingLevel(a,d.book);
        if (!level || level<1 || d.use.kind==="scroll" && (level<cl || stats && !stats.unlocked)) throw new LabError("Manual");
      }
      const before=goods(i),after=structuredClone(before);
      if (d.use.kind==="wand") after.system.product={...i.system.product!,charges:d.use.charges-1};
      else after.system.quantity=d.use.quantity-1;
      steps.push({kind:"item",actor:a.id,id:i.id,before,after});
      name+=` · ${text(spell).name} −1`;
    } else {
      const config=technique.parse(i.system.technique);
      if (!usesLeft(a,i) || config.spell && !allowed(config.spell)) throw blocked();
      self=true;
      if (config.uses) {
        const {before}=charge(a,i);
        steps.push({kind:"ability",actor:a.id,key:i.id,rest:before.rest,
          stamp:digest([i.name,i.system.technique,i.getFlag(scope,"techniqueUses")]),
          before:structuredClone(a.getFlag(scope,`techniqueUses.${i.id}`)??null),
          after:{rest:before.rest,ids:[...before.ids,foundry.utils.randomID()]}});
        name+=" −1";
      }
      name+=` · ${config.manual??say("效果手裁","Resolve effect manually")}`;
    }
  }
  if (spell) {
    if (!allowed(spell.id) || !Number.isInteger(cl) || cl<1 || cl>20) throw blocked();
    self ||= spell.rule.kind==="auto" && spell.rule.target==="self" || routineManualTarget(spell.id)==="self" ||
      ["heightened-awareness","see-invisibility"].includes(spell.id);
    name+=` · CL ${cl}`;
    if (!timedSpells.some(s=>s.id===spell?.id) && !(spell.rule.kind==="auto" && spell.rule.healing))
      name+=` · ${say("仅消费，效果手裁","Cost only, adjudicate effect")}: ${text(spell).summary}`;
  }
  return {steps,spell,cl,self,name};
}

function read(row:Request,user:LabUser) {
  const a=game.actors.get(row.actor),target=game.actors.get(row.target);
  if (!a || !target || revision(a,target,row.intent)!==row.revision) throw new LabError("Conflict");
  access(target,user,false);
  const data=source(a,row.intent,user);
  if (data.self && a!==target || healthState(target)==="dead" ||
      (data.spell?.id==="resist-energy")!==!!row.energy) throw blocked();
  return {...data,a,target,summary:`${a.name} → ${target.name} · ${data.name}${row.energy?" · "+row.energy:""}`};
}
export async function settleExploration(data:unknown,ctx?:Review) {
  requireDirector();
  const row=request.parse(data),user=ctx?.user??game.user;
  const preview=read(row,user);
  if (ctx && !await confirm(title(),`${user.name} · ${preview.summary}`)) return;
  const r=preview.spell?.rule;
  const dice=r?.kind==="auto" && r.healing==="dice" && r.dice;
  const formula=dice?`${scale(dice.count,preview.cl)}d${dice.faces} + ${scale(dice.bonus??0,preview.cl)}`:"";
  const roll=formula?await new foundry.dice.Roll(formula).evaluate({allowInteractive:false}):null;
  let result="";
  await commit("routine",ctx?.message.id,()=>{
    ctx?.verify();
    const {a,target,steps,spell,cl,summary}=read(row,user);
    const epoch=encounterEpoch();
    if (summary!==preview.summary || preview.spell?.id!==spell?.id || preview.cl!==cl) throw new LabError("Conflict");
    result=summary;
    if (spell && timedSpells.some(s=>s.id===spell.id)) {
      const prior=timers(target),duration=durationSeconds(spell,cl);
      if (prior.length>=100 || duration<=0 || ["barkskin","death-ward","bears-endurance"].includes(spell.id) && target.system.magic.undead ||
          spell.id==="air-walk" && stature(target).current.name==="colossal") throw blocked();
      if (spell.id==="bears-endurance") requireManualHD(target);
      const timer=linkConHP(target,{kind:"spell",key:spell.id,level:cl,end:Math.floor(game.time.worldTime)+duration,
        id:foundry.utils.randomID(),...(row.energy && {energy:row.energy})},prior);
      steps.push({kind:"timed",actor:target.id,before:[],after:[timer]});
      result+=` · ${duration}s`+(routineManualTarget(spell.id)?say("（仅计时）"," (timer only)"):"");
    } else if (r?.kind==="auto" && r.healing) {
      if (target.system.magic.undead) throw new LabError("Manual");
      const amount=r.healing==="dice"?roll?.total:scale(r.healing,cl);
      if (amount==null || !Number.isSafeInteger(amount) || amount<1) throw new LabError("InvalidRoll");
      const before=image(target,false,false,!!r.cleanse),after=structuredClone(before);
      if (before.timers) {
        const {v,kept}=projectHeal(target,before.vitals,before.timers,amount,healingCap(target));
        after.vitals=v;
        after.timers=kept;
        result+=say(" · 已处理属性伤害、毒病与支持的异常；其他异常请核对",
          " · Cleansed ability damage, afflictions and supported conditions; review other conditions");
      } else applyHealing(after.vitals,amount,healingCap(target));
      if (digest(before)!==digest(after)) steps.push({kind:"care",actor:target.id,before,after});
      result+=` · ${formula?formula+" = ":""}${amount} · HP ${before.vitals.hp} → ${after.vitals.hp}`;
    }
    return {summary:result,steps,validateStep:()=>{
      ctx?.verify();access(a,user,true);access(target,user,false);
      if (epoch!==encounterEpoch()) throw new LabError("StaleTurn");
      if (spell && decision(undefined,undefined,user)({contentId:spell.id}).availability!=="allowed") throw blocked();
    }};
  });
  ui.notifications.info(title()+" ✓");
  if (!await foundry.documents.ChatMessage.create({content:`<p>${esc(result)}</p>`,flags:{},whisper:[...new Set([user.id,game.user.id])]}))
    throw new LabError("Uncertain");
}

function checkValue(a:Actor,key:string) {
  access(a,game.user,true);
  const name=checkOptions(a).find(o=>o.key===key)?.name;
  if (!name) throw new LabError("Manual");
  const {save,list,conditions}=modifiers(a);
  if (key==="fort" || key==="ref" || key==="will") return {name,value:save(key)};
  if (key==="initiative") return {name,value:initiativeCheck(a,{list,conditions,save})};
  const ability=abilities.find(k=>k===key);
  if (ability) {
    const mod=sheetBreakdowns(a).get(ability)?.modifier;
    if (mod==null) throw new LabError("Manual");
    return {name,value:mod-levelPenalty(a)-wounds(a).penalty+penalty(conditions)+
      (key==="str"?stacked(list,"strength"):0)-stacked(list,"negativeLevels")};
  }
  if (stature(a).conflict) throw new LabError("Manual");
  const skill=a.system.build && visibleRanks(a,character(a)).find(s=>s.id===key);
  if (skill && (!skill.trained || skill.rank)) return {name,value:skill.total+skillModifier(skill,list,conditions)};
  const row=a.system.manualSkills?.find(s=>s.id===key);
  const total=row && manualSkillTotal(a,row.id);
  if (!row || total==null || !canRollManualSkill(row)) throw new LabError("Manual");
  return {name,value:total+skillModifier({id:row.key,ability:row.ability,rank:row.rank??0},list,conditions)};
}
export async function explore(a:Actor,intent:ExploreIntent) {
  if (intent.kind==="check") {
    const {name,value}=checkValue(a,intent.key);
    if (value==null) throw new LabError("Manual");
    const roll=await new foundry.dice.Roll("1d20").evaluate({allowInteractive:true});
    if (checkValue(a,intent.key).value!==value) throw new LabError("Conflict");
    const content=`${a.name} · ${name} · ${roll.total} + (${value}) = ${roll.total+value}`;
    if (!await foundry.documents.ChatMessage.create({whisper:[game.user.id],flags:{},content:`<p>${esc(content)}</p>`}))
      throw new LabError("Uncertain");
    return;
  }
  const {name,self,spell}=source(a,action.parse(intent),game.user);
  const targets=self?[]:[...game.user.targets];
  const target=targets.length?targets[0].document.actor:a;
  if (targets.length>1 || !target || target.isToken || targets.some(t=>!t.isVisible)) throw new LabError("Manual");
  access(target,game.user,false);
  const proof=revision(a,target,intent);
  const detail=`${a.name} → ${target.name} · ${name}`;
  const choice=spell?.id==="resist-energy"?await input(title(),`<p>${esc(detail)}</p><select name="energy">${
    energyTypes.map(k=>`<option>${k}</option>`).join("")}</select>`):await confirm(title(),detail);
  if (!choice) return;
  const row=request.parse({actor:a.id,target:target.id,intent,revision:proof,...(typeof choice==="object" && {energy:choice.energy})});
  const preview=read(row,game.user);
  if (designated()) return settleExploration(row);
  return sendRequest("exploration",row,preview.summary);
}
export function initExploration() {
  registerRequest("exploration",settleExploration,false);
}
