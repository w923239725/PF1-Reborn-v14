import { z } from "zod";
import { designated, stamp, write, type Actor } from "../character/actor";
import { healthState, sealDeath } from "../depth/health";
import { image } from "../depth/receipt";
import { wounds } from "../depth/wounds";
import { commit, equal, ledger, undo } from "../economy/ledger";
import { requireDirector, scope } from "../lab/authority";
import { LabError } from "../lab/settlement";
import { currentToken, writeHealth } from "../lab/health-write";
import { pending } from "../lab/battle-state";
import { turnWrite } from "../lab/turn";
import { digest } from "../lab/stamp";
import { disclosed } from "../library";
import { button, confirm, input } from "../spells/display";
import { encounterEpoch, registerRequest, sendRequest, type Review } from "./requests";
import { say } from "./settings";

const edit=z.strictObject({actor:z.string().regex(/^[a-zA-Z0-9]{16}$/),revision:z.string().length(64),
  key:z.enum(["hp","temp","nonlethal"]),amount:z.string().trim().regex(/^(?:[+-]|=-?)?\d{1,7}$/)});
type Edit=z.infer<typeof edit>;
const title=()=>say("调整生命","Edit health");
const policy=()=>game.settings.get(scope,"hpPermission");
const turnContext=()=>[game.combat?.id,game.combat?.round,game.combat?.turn,encounterEpoch()];
const revision=(a:Actor)=>digest([a.uuid,a.system.hp.value,a.system.hp.temp,a.system.hp.max,a.system.nonlethal,
  a._stats?.modifiedTime,policy(),...turnContext()]);
const label=(k:Edit["key"])=>k==="hp"?"HP":k==="temp"?say("临时 HP","Temp HP"):say("非致命伤","Nonlethal");
const allowed=(a:Actor,user:LabUser)=>!a.isToken && game.actors.get(a.id)===a && a.testUserPermission(user,"OWNER") &&
  (user.isGM?designated():a.type==="character" && !a.system.masterLink && !a.system.bond &&
    ["direct","approval"].includes(policy()) && disclosed(a,user));

export function healthValue(key:Edit["key"],before:number,text:string,max:number) {
  const amount=edit.shape.amount.parse(text);
  const value=/^[+-]/.test(amount)?before+Number(amount):Number(amount.replace(/^=/,""));
  if (value===before || value<(key==="hp"?-1000000:0) || (key==="hp"?value>max && value>before:value>1000000))
    throw new LabError("InvalidNumber");
  return value;
}
function plan(row:Edit,user:LabUser) {
  const a=game.actors.get(row.actor);
  if (!a || !allowed(a,user) || revision(a)!==row.revision) throw new LabError("Conflict");
  return transition(a,row.key,row.amount);
}
function transition(a:Actor,key:Edit["key"],amount:string) {
  if (healthState(a)==="dead") throw new LabError("Blocked");
  const before=image(a,false,true),after=structuredClone(before);
  const current=key==="temp"?before.tempHP!:before.vitals[key];
  const next=healthValue(key,current,amount,a.system.hp.max);
  if (key==="temp") after.tempHP=next;
  else after.vitals[key]=next;
  const state=after.vitals.survival;
  if (key==="hp") {
    sealDeath(a,before.vitals,after.vitals);
    state.stable=next<0 && next>current;
  }
  if (state.dead || state.bleed>0) state.stable=false;
  return {a,before,after,next,summary:`${a.name} · ${label(key)} ${current} → ${next}`};
}
export async function settleHealth(data:unknown,ctx?:Review) {
  requireDirector();
  const row=edit.parse(data),user=ctx?.user??game.user;
  const preview=plan(row,user);
  if (ctx && !ctx.manual && policy()!=="direct") return;
  if (ctx?.manual && !await confirm(title(),`${user.name} · ${preview.summary}`)) return;
  const mode=policy(),turn=digest(turnContext());
  await commit("depth",ctx?.message.id,()=>{
    const validateStep=(cursor=0)=>{
      ctx?.verify();
      if (policy()!==mode || !allowed(preview.a,user)) throw new LabError("Blocked");
      if (cursor===0?revision(preview.a)!==row.revision:digest(turnContext())!==turn) throw new LabError("Conflict");
    };
    validateStep(0);
    const {a,before,after,summary}=plan(row,user);
    if (summary!==preview.summary) throw new LabError("Conflict");
    return {steps:[{kind:"care",actor:a.id,before,after}],summary,validateStep};
  });
}
export function tokenHealthControl(a:Actor,verify:()=>void) {
  const token=a.token;
  return {editableTier:healthState(a)==="dead"?"gm":"direct",submit:(key:Edit["key"],amount:string)=>turnWrite(async()=>{
    requireDirector();
    verify();
    if (a.type!=="npc" || !a.isToken || !token || token.actorLink || token.actor!==a || !a.isOwner)
      throw new LabError("Blocked");
    if ([...game.combats].some(c=>c.turns.some(p=>p.actor===a) && pending(c))) throw new LabError("Pending");
    const {before,after,next}=transition(a,key,amount);
    const path=key==="nonlethal"?"nonlethal":key==="hp"?"hp.value":"hp.temp";
    const patch:Record<string,unknown>={[`system.${path}`]:next};
    if (!equal(before.vitals.survival,after.vitals.survival)) patch["system.==survival"]=after.vitals.survival;
    if (!await writeHealth(token,a,patch) || !currentToken(token) || token.actorLink || !token.actor ||
        !equal(image(token.actor,false,true),after))
      throw new LabError("Uncertain");
  })};
}
export function healthControl(a:Actor) {
  const initial=revision(a);
  const editableTier=allowed(a,game.user) && healthState(a)!=="dead"?(designated()?"direct":policy()):"gm";
  return {editableTier,submit:async(key:Edit["key"],amount:string)=>{
    if (editableTier==="gm") throw new LabError("Blocked");
    return submit(a,edit.parse({actor:a.id,revision:initial,key,amount}));
  }};
}
async function submit(a:Actor,row:Edit) {
  const {summary}=plan(row,game.user);
  if (designated()) return settleHealth(row);
  await sendRequest("health",row,summary);
}
async function change(a:Actor) {
  const initial=revision(a);
  const result=await input(title(),`<select name="key">${edit.shape.key.options.map(k=>`<option value="${k}">${label(k)}</option>`).join("")}</select>
    <label>${say("填数值或增减量","Value or change")} <input name="amount" required placeholder="15 / +8 / -5 / =-2"></label>`,
    !game.user.isGM && policy()==="approval"?say("提交申请","Request"):say("应用","Apply"));
  if (!result) return;
  const row=edit.parse({actor:a.id,revision:initial,key:result.key,amount:result.amount});
  await submit(a,row);
}
async function adjust(a:Actor) {
  requireDirector();
  const expected=stamp(a);
  const data=await input(say("覆写伤势","Override wounds"),
    `<label>${say("档位（−1 自动）","Level (−1 auto)")}<input type="number" name="level" value="${a.system.woundOverride}" min="-1" max="3" required></label>
    <label>${say("惩罚调整","Penalty adjustment")}<input type="number" name="mod" value="${a.system.woundMod}" min="-6" max="6" required></label>`);
  if (!data) return;
  const level=z.coerce.number().int().min(-1).max(3).parse(data.level),mod=z.coerce.number().int().min(-6).max(6).parse(data.mod);
  await write(a,expected,{"system.woundOverride":level,"system.woundMod":mod},
    ()=>a.system.woundOverride===level && a.system.woundMod===mod);
}
async function reverse(a:Actor) {
  requireDirector();
  const e=(await ledger()).filter(row=>row.phase!=="undone").at(-1);
  if (!e || !["depth","routine"].includes(e.purpose??"") || !e.steps.some(s=>s.actor===a.id)) throw new LabError("Conflict");
  if (await confirm(say("撤回上一笔","Undo last entry"),e.summary)) await undo(e.id);
}
export { adjust as adjustWounds, reverse as undoVital };
export function initVitals() {
  registerRequest("health",settleHealth,true);
  Hooks.on("renderCreatureSheet",({actor:a},html)=>{
    const root=html.querySelector<HTMLElement>(".reborn-card");
    if (!root || root.querySelector("[data-vitals]") || !a.isOwner) return;
    if (!designated()) for (const el of root.querySelectorAll<HTMLInputElement>('[name^="system.hp."],[name="system.nonlethal"]')) {
      el.disabled=true;el.removeAttribute("name");
    }
    const box=root.ownerDocument.createElement("section"),w=wounds(a);
    box.dataset.vitals="";
    const state=say("健康 轻伤 受伤 重伤","Healthy Grazed Wounded Critical").split(" ")[w.level];
    box.textContent=`HP ${a.system.hp.value}/${a.system.hp.max} · ${label("temp")} ${a.system.hp.temp} · ${label("nonlethal")} ${a.system.nonlethal}`+
      ` · ${say("措手不及 CMD","Flat-footed CMD")} ${a.system.defenses.flatManeuver??"—"}`+
      (w.multiplier?` · ${state} −${w.penalty}${a.system.woundOverride>=0?" *":""}`:"");
    const add=(id:string,name:string,run:()=>Promise<unknown>)=>{
      button(box,id,run,true);box.lastElementChild!.textContent=name;
    };
    if (allowed(a,game.user)) {
      if (healthState(a)==="dead") box.append(say(" · 复活请用生存面板"," · Revive in the survival panel"));
      else add("editHP",!game.user.isGM && policy()==="approval"?say("申请调整生命","Request HP change"):title(),()=>change(a));
    }
    if (designated() && !a.isToken) {
      if (w.multiplier) add("adjustWounds",say("调整伤势","Adjust wounds"),()=>adjust(a));
      add("undoVital",say("撤回生命 / 探索","Undo health / exploration"),()=>reverse(a));
    }
    root.prepend(box);
  });
}
