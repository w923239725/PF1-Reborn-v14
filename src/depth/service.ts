import { cn, stamp, type Actor } from "../character/actor";
import { commitInTurn, ensureSettled, equal, ledger, undo } from "../economy/ledger";
import { requireDirector } from "../lab/authority";
import { finish, signature, start } from "../lab/battle";
import { careChange, reverse } from "../lab/battle-ledger";
import { participants, statuses, undoCandidate } from "../lab/battle-state";
import { turnKey } from "../lab/clock";
import { LabError } from "../lab/settlement";
import { digest } from "../lab/stamp";
import { activeTurn, turnWrite } from "../lab/turn";
import { penalty } from "../rules/encounter";
import { confirm } from "../spells/display";
import { bonuses, passiveBonuses, passiveConditions, saveBonus } from "../spells/effects";
import { stacked } from "../spells/engine";
import type { DepthView, Save, Treatment } from "./contract";
import { healingCap, lifeLabel, profile, syncCon } from "./health";
import { applyTreatment, due, levelPenalty, requiresLife, snapshot, treatment, warded, type Clock } from "./rules";

export const say=(zh:string,en:string)=>cn()?zh:en;
export function fight(a:Actor) {
  const c=game.combat;
  if (!c?.active || !c.started) return;
  const active=participants(c).filter(p=>p.actor===a);
  if (active.length===1) return {c,p:active[0]};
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
  if (!actor.isOwner || actor.system.venue && actor.system.venue!=="none" ||
      (actor.isToken?actor.hasPlayerOwner || !fight(actor):game.actors.get(actor.id)!==actor)) throw new LabError("Blocked");
  const v=snapshot(actor),s=v.survival,t=clock(actor);
  const {con,hd,status,diehard}=profile(actor,v);
  const dead=status==="dead";
  return {actor,con,hd,diehard,manualDiehard:s.diehard,state:lifeLabel(status),dead,damage:v.abilityDamage,drain:v.abilityDrain,
    nonlethal:v.nonlethal,bleed:s.bleed,languages:s.languages,senses:s.senses,...v.negativeLevels,
    dc:s.saves[0]?.dc??15,negativeDue:dead?null:s.saves[0]?.at??null,ward:warded(actor),
    canStabilize:!!t.turn && status==="dying" && con!==null && t.turn!==s.lastCheck && !s.bleed,
    canBleed:!!t.turn && !!s.bleed && status!=="dead" && t.turn!==s.lastBleed,
    afflictions:s.afflictions.map(row=>({...row,due:!dead && due(row,t)})),
    revision:digest([actor.uuid,stamp(actor),t,game.combat?.turn])};
}
export function modifiers(a:Actor) {
  const current=fight(a);
  const list=current?bonuses(current.c,current.p):passiveBonuses(a);
  const conditions=current?statuses(current.c,current.p.id):passiveConditions(a);
  function save(key:Save) {
    const base=a.system.battle[key];
    return base==null?null:base+saveBonus(list,key)+penalty(conditions);
  }
  return {list,conditions,save};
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
  const labels=v.afflictions.filter(a=>a.due || a.unit!=="round" && a.next<=now).map(a=>a.name);
  if (v.negativeDue!==null && v.negativeDue<=now) labels.push(say("负向等级 · 强韧","Negative level · Fortitude"));
  if (v.canBleed) labels.push(say("流血","Bleed"));
  if (v.canStabilize) labels.push(`${say("稳定","Stabilize")} DC ${10-v.actor.system.hp.value}`);
  return labels;
}
function verify(v:DepthView) {
  if (view(v.actor).revision!==v.revision) throw new LabError("Conflict");
}
export async function treat(v:DepthView,input:Treatment) {
  requireDirector();
  const action=treatment.parse(input),a=v.actor;
  verify(v);
  const title=say("伤情与恢复","Injuries and recovery");
  const note=action.kind==="bleed"?say("流血后仍濒死且本轮尚未稳定检定时，自动失败并额外损失 1 点生命。","If still dying after bleeding, an outstanding stabilization check fails automatically for 1 more HP."):
    action.kind==="restorePermanent"?say("核实 1,000 gp 材料及每周限制","Verify 1,000 gp components and the weekly limit"):
    action.kind==="restore" || action.kind==="lesser"?say("仅结算恢复；请先核对施法、法术位与材料。","Recovery only; verify casting, slots and components first."):
    say("按面板选择结算，可从最近一笔撤销。","Apply selected change. Undo is available for the latest entry.");
  if (!await confirm(title,`${a.name} · ${v.state}\n${note}`)) return;
  await turnWrite(async()=>{
    await ensureSettled();verify(v);
    const before=snapshot(a),t=clock(a),stats=profile(a,before),live=view(a);
    if (live.dead && requiresLife(action)) throw new LabError("Blocked");
    const current=fight(a),turn=current && activeTurn();
    if (current && !turn || !current && [...game.combats].some(c=>c.started && c.turns.some(p=>p.actor===a))) throw new LabError("Manual");
    const expected=turn && signature(turn);
    let passed:boolean|undefined,amount:number|undefined,detail="";
    if (action.kind==="stabilize" || action.kind==="negativeSave" || action.kind==="save") {
      const row=action.kind==="save"?live.afflictions.find(r=>r.id===action.id):undefined;
      const stabilize=action.kind==="stabilize";
      if (stabilize && !live.canStabilize || action.kind==="save" && !row?.due ||
          action.kind==="negativeSave" && (live.negativeDue===null || live.negativeDue>t.now)) throw new LabError("Blocked");
      const {save,list,conditions}=modifiers(a);
      const modifier=stabilize?(stats.modifier??0)-levelPenalty(a)-stacked(list,"negativeLevels")+penalty(conditions):save(row?.save??"fort");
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
    const after=applyTreatment(before,action,t,{...live,max,passed,amount});
    syncCon(a,before,after);
    if (equal(before,after)) throw new LabError("Blocked");
    const summary=`${a.name} · ${title} · ${detail} · HP ${before.hp} → ${after.hp} · ${lifeLabel(profile(a,after).status)}`;
    if (current && turn && expected) {
      const e=start(turn,current.p,[current.p],"ruling");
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
  const current=fight(a);
  if (current) {
    const event=undoCandidate(current.c);
    if (!event?.changes.some(d=>d.uuid===a.uuid && d.care)) throw new LabError("Conflict");
    if (await confirm(say("撤回","Undo"),event.summary)) await turnWrite(()=>reverse(current.c,event.id));
  } else {
    const row=(await ledger()).filter(e=>e.phase!=="undone").at(-1);
    if (row?.purpose!=="depth" || row.steps[0]?.actor!==a.id) throw new LabError("Conflict");
    if (await confirm(say("撤回","Undo"),row.summary)) await undo(row.id);
  }
}
