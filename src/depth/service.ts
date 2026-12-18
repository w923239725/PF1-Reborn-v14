import { cn, stamp, type Actor } from "../character/actor";
import { commitInTurn, ensureSettled, equal, ledger, undo } from "../economy/ledger";
import { issuedSummon } from "../forms/batches";
import { requireDirector } from "../lab/authority";
import { finish, signature, start } from "../lab/battle";
import { careChange, reverse } from "../lab/battle-ledger";
import { participants, statuses, undoCandidate } from "../lab/battle-state";
import { turnKey } from "../lab/clock";
import { LabError } from "../lab/settlement";
import { digest } from "../lab/stamp";
import { activeTurn, turnWrite } from "../lab/turn";
import { penalty } from "../rules/encounter";
import { wounds } from "./wounds";
import { confirm } from "../spells/display";
import { bonuses, liveGrants, passiveBonuses, passiveConditions, pool, saveBonus } from "../spells/effects";
import { stacked } from "../spells/engine";
import type { DepthView, Save, Treatment } from "./contract";
import { healingCap, lifeLabel, profile, sealDeath, syncCon } from "./health";
import { afflictionStatus, applyTreatment, levelPenalty, requiresLife, resolveNonlethalDamage, snapshot, treatment, warded, type Clock } from "./rules";

export const say=(zh:string,en:string)=>cn()?zh:en;
export const oneShotRollHint=()=>say(
  "本次不计入神导术等一次性加值。若要使用这些加值，请改走可记录消耗的单人结算。",
  "This roll omits one-use bonuses such as Guidance. To use them, resolve the roll individually in a workflow that records their use.");
export const reviveHint=()=>say(
  "显式复活解除死亡标志，生命至少恢复至 1。请先处理致死的属性伤害和负向等级。",
  "Clear the death flag and restore at least 1 HP. If the underlying cause remains, resolve it first.");
export function fight(a:Actor) {
  const c=game.combat;
  if (!c?.active || !c.started) return;
  const active=participants(c).filter(p=>p.actor===a);
  if (active.length===1) return {c,p:active[0]};
}
export function eligibleDepthActor(a:Actor) {
  if (!a.isOwner || a.system.venue && a.system.venue!=="none") return false;
  if (!a.isToken) return game.actors.get(a.id)===a;
  const current=fight(a);
  return !!current && (!a.hasPlayerOwner || a.token===current.p.token && issuedSummon(current.p.token));
}
function clock(a:Actor):Clock {
  const current=fight(a);
  const now=Math.floor(game.time.worldTime);
  return current?{now,combat:current.c.id,round:current.c.round,
    turn:current.p===current.c.combatant?`${current.c.id}:${turnKey(current.c,current.p.id)}`:""}:
    {now,combat:"",round:0,turn:""};
}
export function view(actor:Actor):DepthView {
  requireDirector();
  if (!eligibleDepthActor(actor)) throw new LabError("Blocked");
  const v=snapshot(actor),s=v.survival,t=clock(actor);
  const {con,hd,status,diehard}=profile(actor,v);
  const dead=status==="dead";
  return {actor,con,hd,diehard,manualDiehard:s.diehard,state:lifeLabel(status),dead,damage:v.abilityDamage,drain:v.abilityDrain,
    nonlethal:v.nonlethal,bleed:s.bleed,languages:s.languages,senses:s.senses,...v.negativeLevels,
    dc:s.saves[0]?.dc??15,negativeDue:dead?null:s.saves[0]?.at??null,ward:warded(actor),
    canStabilize:!!t.turn && status==="dying" && con!==null && t.turn!==s.lastCheck && !s.bleed,
    canBleed:!!t.turn && !!s.bleed && status!=="dead" && t.turn!==s.lastBleed,
    afflictionClock:{now:t.now,round:t.combat?t.round:null},
    afflictions:s.afflictions.map(row=>{
      const status=afflictionStatus(row,t),sameClock=row.unit!=="round" || !!t.combat && row.combat===t.combat;
      return {...row,status,due:!dead && status==="due",canPause:status==="waiting" || status==="due",
        canResume:!dead && status==="paused" && sameClock && (row.unit==="round"?t.round:t.now)>=(row.pausedAt??0)};
    }),
    revision:digest([actor.uuid,stamp(actor),t,game.combat?.turn])};
}
function rollModifiers(a:Actor,readOnly:boolean) {
  const current=fight(a);
  const raw=current?bonuses(current.c,current.p):passiveBonuses(a);
  // Guidance is the consumable roll modifier; absorb and temp are damage pools, not roll modifiers.
  const omittedOneShot=readOnly && raw.some(b=>b.stat==="guidance" && b.value>0);
  const list=readOnly?raw.filter(b=>b.stat!=="guidance"):raw;
  const conditions=current?statuses(current.c,current.p.id):passiveConditions(a);
  function save(key:Save) {
    const base=a.system.battle[key];
    return base==null?null:base+saveBonus(list,key)+penalty(conditions);
  }
  return {list,conditions,save,omittedOneShot};
}
export function modifiers(a:Actor,readOnly=false) {
  const {list,conditions,save}=rollModifiers(a,readOnly);
  return {list,conditions,save};
}
export function initiativeCheck(a:Actor,{list,conditions}:ReturnType<typeof modifiers>) {
  return a.system.initiative+penalty(conditions)-stacked(list,"negativeLevels");
}
export function readOnlyModifiers(a:Actor):ReturnType<typeof modifiers> & {omittedOneShot:boolean} {
  requireDirector();
  return rollModifiers(a,true);
}
export function rollSource(a:Actor) {
  const preview=readOnlyModifiers(a);
  const turn=preview.omittedOneShot && activeTurn(),current=turn && fight(a);
  const source=current && pool(liveGrants(current.c,current.p.id),"guidance");
  if (!current || !source) return {ctx:preview};
  return {ctx:{...modifiers(a),omittedOneShot:false},use:{...source,amount:1},participant:current.p.id};
}
export async function die(faces=20) {
  requireDirector();
  const {total}=await new foundry.dice.Roll(`1d${faces}`).evaluate({allowInteractive:false});
  requireDirector();
  if (!Number.isSafeInteger(total) || total<1 || total>faces) throw new LabError("InvalidRoll");
  return total;
}
export function savingThrow(roll:number,modifier:number,dc:number) {
  return roll===20 || roll!==1 && roll+modifier>=dc;
}
export function dueLabels(v:DepthView,now=game.time.worldTime) {
  if (v.dead) return [];
  const labels=v.afflictions.filter(a=>a.unit==="round"?a.due:
    afflictionStatus(a,{now:Math.floor(now),combat:"",round:0,turn:""})==="due").map(a=>a.name);
  if (v.negativeDue!==null && v.negativeDue<=now) labels.push(say("负向等级 · 强韧","Negative level · Fortitude"));
  if (v.canBleed) labels.push(say("流血","Bleed"));
  if (v.canStabilize) labels.push(`${say("稳定","Stabilize")} DC ${10-v.actor.system.hp.value}`);
  return labels;
}
export function expiredLabels(v:DepthView,prior:{now?:number;round?:number}) {
  return v.afflictions.filter(a=>{
    const from=a.unit==="round"?prior.round:prior.now;
    return a.status==="expired" && from!==undefined && a.expiresAt!==undefined && from<a.expiresAt &&
      (a.maxSaves===undefined || (a.attempts??0)<a.maxSaves);
  }).map(a=>`${a.name} · ${say("已达折磨截止","Affliction deadline reached")}`);
}
function verify(v:DepthView) {
  if (view(v.actor).revision!==v.revision) throw new LabError("Conflict");
}
export async function treat(v:DepthView,input:Treatment) {
  requireDirector();
  const action=treatment.parse(input),a=v.actor;
  verify(v);
  if (action.kind==="revive" && !v.dead) throw new LabError("Blocked");
  if (v.dead && requiresLife(action)) throw new LabError("Blocked");
  const guidanceApplies=action.kind==="negativeSave" || action.kind==="save";
  const shownOmission=guidanceApplies && rollSource(a).ctx.omittedOneShot;
  const title=say("伤情与恢复","Injuries and recovery");
  const incoming=action.kind==="nonlethal" &&
    resolveNonlethalDamage(v.nonlethal,action.amount,a.system.hp.max,action.regeneration);
  if (incoming && incoming.lethal && a.system.hp.temp>0) throw new LabError("Manual");
  const note=action.kind==="revive"?reviveHint():
    incoming?say(`本次承伤：非致命 +${incoming.nonlethal-v.nonlethal}；致命溢出 ${incoming.lethal}（直接扣除生命值）。`,
      `This hit: +${incoming.nonlethal-v.nonlethal} nonlethal; ${incoming.lethal} lethal overflow (applied directly to HP).`):
    action.kind==="bleed"?say("回合开始时已濒死且尚未稳定检定时，自动失败并额外损失 1 点生命。","If already dying at turn start, an outstanding stabilization check fails automatically for 1 more HP."):
    action.kind==="restorePermanent"?say("核实 1,000 gp 材料及每周限制","Verify 1,000 gp components and the weekly limit"):
    action.kind==="restore" || action.kind==="lesser"?say("仅结算恢复；请先核对施法、法术位与材料。","Recovery only; verify casting, slots and components first."):
    say("按面板选择结算，可从最近一笔撤销。","Apply selected change. Undo is available for the latest entry.");
  if (!await confirm(title,`${a.name} · ${v.state}\n${note}${shownOmission?`\n${oneShotRollHint()}`:""}`)) return;
  await turnWrite(async()=>{
    await ensureSettled();verify(v);
    const before=snapshot(a),t=clock(a),stats=profile(a,before),live=view(a);
    if (action.kind==="revive"?!live.dead:live.dead && requiresLife(action)) throw new LabError("Blocked");
    const current=fight(a),turn=current && activeTurn(guidanceApplies?current.p.id:undefined);
    if (current && !turn || !current && [...game.combats].some(c=>c.started && c.turns.some(p=>p.actor===a))) throw new LabError("Manual");
    const expected=turn && signature(turn);
    const source=guidanceApplies?rollSource(a):undefined;
    if (source && source.ctx.omittedOneShot!==shownOmission) throw new LabError("Conflict");
    let passed:boolean|undefined,amount:number|undefined,detail="";
    if (action.kind==="stabilize" || action.kind==="negativeSave" || action.kind==="save") {
      const row=action.kind==="save"?live.afflictions.find(r=>r.id===action.id):undefined;
      const stabilize=action.kind==="stabilize";
      if (stabilize && !live.canStabilize || action.kind==="save" && !row?.due ||
          action.kind==="negativeSave" && (live.negativeDue===null || live.negativeDue>t.now)) throw new LabError("Blocked");
      const {save,list,conditions}=source?.ctx??readOnlyModifiers(a);
      const modifier=stabilize?(stats.modifier??0)-levelPenalty(a)-wounds(a).penalty-stacked(list,"negativeLevels")+penalty(conditions):save(row?.save??"fort");
      if (modifier===null) throw new LabError("MissingSave");
      const dc=stabilize?10-before.hp:row?.dc??live.dc;
      const roll=await die();
      passed=stabilize?roll===20 || roll+modifier>=dc:savingThrow(roll,modifier,dc);
      detail=`d20 ${roll} + (${modifier}) / DC ${dc} · ${passed?say("成功","Success"):say("失败","Failure")}`;
    } else if (action.kind==="lesser") {
      amount=await die(4);detail=`1d4: ${amount}`;
    }
    verify(v);
    const max=action.kind==="adjust" && action.target==="hp" && action.amount>0?healingCap(a):a.system.hp.max;
    const after=applyTreatment(before,action,t,{...live,max,passed,amount,temporaryHP:a.system.hp.temp});
    syncCon(a,before,after);
    if (action.kind!=="revive") sealDeath(a,before,after);
    else if (profile(a,after).status==="dead") throw new LabError("Blocked");
    if (equal(before,after)) throw new LabError("Blocked");
    if (action.kind==="nonlethal" || action.kind==="adjust" && action.target==="nonlethal") {
      const label=action.kind==="nonlethal"?say("本次非致命承伤","Incoming nonlethal damage"):say("非致命计数校正","Nonlethal tally correction");
      detail=`${label} ${before.nonlethal} → ${after.nonlethal}`;
    } else if (action.kind==="afflict") detail=`${say("添加折磨","Add affliction")} · ${action.entry.name}`;
    else if (action.kind==="pause" || action.kind==="resume" || action.kind==="remove") {
      const label=action.kind==="pause"?say("暂停折磨","Pause affliction"):
        action.kind==="resume"?say("恢复折磨","Resume affliction"):say("移除折磨","Remove affliction");
      detail=`${label} · ${before.survival.afflictions.find(r=>r.id===action.id)?.name??""}`;
    } else if (action.kind==="save") {
      const row=after.survival.afflictions.find(r=>r.id===action.id);
      if (row && afflictionStatus(row,t)==="expired") detail+=` · ${say("已达最大豁免次数","Maximum save attempts reached")}`;
    }
    const summary=`${a.name} · ${title} · ${detail} · HP ${before.hp} → ${after.hp} · ${lifeLabel(profile(a,after).status)}`;
    if (current && turn && expected) {
      const e=start(turn,current.p,[current.p],"ruling");
      e.private=true;
      if (source?.use) e.uses=[source.use];
      e.changes=[careChange(current.p,after)];e.summary=summary;
      await finish(turn,expected,e);
    } else await commitInTurn("depth",undefined,()=>{
      verify(v);
      return {summary,steps:[{kind:"care",actor:a.id,before:{vitals:before},after:{vitals:after}}]};
    });
    ui.notifications.info(foundry.utils.escapeHTML(summary));
  });
}
export async function undoDepth(a:Actor) {
  requireDirector();
  if (!eligibleDepthActor(a)) throw new LabError("Blocked");
  const current=fight(a);
  if (current) {
    const event=undoCandidate(current.c);
    if (!event?.changes.some(d=>d.id===current.p.id && d.uuid===a.uuid && d.care)) throw new LabError("Conflict");
    if (await confirm(say("撤回","Undo"),event.summary)) await turnWrite(()=>{
      if (!eligibleDepthActor(a) || fight(a)?.p!==current.p) throw new LabError("Conflict");
      return reverse(current.c,event.id);
    });
  } else {
    const row=(await ledger()).filter(e=>e.phase!=="undone").at(-1);
    const step=row?.steps[0];
    if (row?.purpose!=="depth" || row.steps.length!==1 || step?.kind!=="care" ||
        step.actor!==a.id || step.before.daily || step.after.daily) throw new LabError("Conflict");
    if (await confirm(say("撤回","Undo"),row.summary)) {
      if (!eligibleDepthActor(a) || fight(a)) throw new LabError("Conflict");
      await undo(row.id);
    }
  }
}
