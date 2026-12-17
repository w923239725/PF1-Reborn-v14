import { character, cn, designated } from "../character/actor";
import { selected, switches, type Switch } from "../rules/loadout";
import { button, confirm, esc, input } from "../spells/display";
import { checkGM, report, scope } from "./authority";
import { costFor, finish, signature, start } from "./battle";
import { reverse } from "./battle-ledger";
import { disabled, history, member, participants, pending, statuses, undoCandidate, type Combat, type Participant } from "./battle-state";
import { after, interrupt, reached } from "./clock";
import { activeHold, activeStances, committedStances, grapple, recordedHold, stance, veil } from "./relations";
import { readyForPrivate } from "./private-events";
import { reorder } from "./sequence";
import { LabError } from "./settlement";
import { inReach, requireLine } from "./space";
import { activeTurn, requireTurn, turnWrite, type ActiveTurn } from "./turn";

export const optionText=(key:string)=>game.i18n.localize(`Reborn.Turn.${key}`);
function origin(turn:ActiveTurn) {
  checkGM();
  const live=requireTurn(turn.stamp);
  if (pending(live.combat) || !live.combat.combatant) throw new LabError("Pending");
  return member(live.combat,live.combat.combatant.id);
}
export async function toggle(turn:ActiveTurn,key:Switch) {
  const c=turn.combat,p=origin(turn);
  const enabled=!activeStances(c,p.id).includes(key);
  if (committedStances(c,p.id).includes(key)) throw new LabError("Blocked");
  if (enabled && ((key==="power" || key==="expertise") && p.actor.system.magic.bow ||
    key==="aim" && !p.actor.system.magic.bow && p.actor.system.loadout?.active && !selected(p.actor)?.range)) throw new LabError("Manual");
  const before=signature(turn);
  if (disabled(c,p)) throw new LabError("Blocked");
  const feat={power:"powerAttack",aim:"deadlyAim",expertise:"combatExpertise",defensive:""}[key];
  const stats=stance(c,p);
  if (enabled && feat && (!p.actor.system.build || !character(p.actor).taken.includes(feat))) {
    if (!await confirm(optionText(key),cn()?"未核实专长。由 GM 确认角色符合条件或特批？":"Unverified feat. Confirm eligibility or grant an exception?")) return;
  }
  await turnWrite(async()=>{
    origin(turn);
    if (turn.intent) {
      if (signature(turn)!==before) throw new LabError("StaleTurn");
      await turn.intent.claim();
    }
    const e=start(turn,p,[p],"stance");
    e.stance={key,enabled};
    e.summary=`${p.token.name} · BAB ${stats.bab} · ${optionText(key)} ${enabled?"✓":"—"}`;
    await finish(turn,before,e);
    p.actor.render(false);
  });
}
const show=(p:Participant)=>`${p.token.name} · ${p.token.id.slice(-4)}`;
function roster(list:Participant[],selected?:string) {
  return list.map(p=>`<option value="${p.id}" ${p.id===selected?"selected":""}>${esc(show(p))}</option>`).join("");
}
export async function relations(turn:ActiveTurn) {
  const p=origin(turn),c=turn.combat,list=participants(c),before=signature(turn);
  const actions=["grapple","release","invisible","greater","visible","detect","undetect"] as const;
  const data=await input(optionText("Relations"),`<p>${optionText("relationHint")}</p>
    <select name="kind">${actions.map(k=>`<option value="${k}">${optionText(k)}</option>`).join("")}</select>
    <label>${optionText("from")}<select name="source">${roster(list,p.id)}</select></label>
    <label>${optionText("subject")}<select name="target">${roster(list,p.id)}</select></label>
    <label><input type="checkbox" name="limb">${cn()?"仅抓取特殊能力：已核准单肢 −20 检定，施擒方不受擒抱":"Grab only: GM verified limb-only check at −20; grappler stays free"}</label>
    <label>${optionText("duration")}<input type="number" name="rounds" min="1" max="99999" required value="10"></label>
    ${list.map(x=>`<div>${esc(show(x))} · ${grapple(c,x.id)?optionText("grapple"):""} ${optionText(veil(c,x.id)??"visible")}</div>`).join("")}`);
  if (!data) return;
  const kind=actions.find(k=>k===data.kind);
  const source=member(c,String(data.source)),target=member(c,String(data.target));
  const count=Number(data.rounds);
  if (!kind || !Number.isInteger(count) || count<1 || count>99999) throw new LabError("Invalid");
  const link=kind==="grapple" || kind==="release";
  const pair=link || kind==="detect" || kind==="undetect";
  if (pair && source.actor.uuid===target.actor.uuid) throw new LabError("Manual");
  if (kind==="grapple") {
    requireLine(source.token,target.token);
    if (!inReach(source.token,target.token) || [source,target].some(x=>activeHold(c,x.id) || statuses(c,x.id).has("prone") ||
        disabled(c,x))) throw new LabError("Manual");
  } else if (kind==="release") {
    const bound=recordedHold(c,source.id);
    if (!bound || bound.id!==recordedHold(c,target.id)?.id) throw new LabError("Conflict");
  }
  const e=start(turn,source,[target],link?kind:"ruling");
  if (kind==="grapple" && data.limb===true) e.limb=true;
  if (kind==="grapple" && veil(c,source.id)==="invisible") {
    if (!await confirm(optionText("Relations"),game.i18n.localize("Reborn.Battle.breakAttack"))) return;
    e.reveal=true;
  }
  if (!link) {
    e.private=true;
    if (kind==="detect" || kind==="undetect") e.detect={subject:target.id,observer:source.id,enabled:kind==="detect"};
    else e.veil={subjects:[target.id],kind,end:after(c,count)};
  }
  e.summary=`${optionText(kind)} · ${pair?show(source)+" → ":""}${show(target)}${e.veil?` · ${count}`:""}${e.limb?" · Grab −20":""}`;
  if (!await confirm(optionText("Relations"),e.summary)) return;
  await turnWrite(()=>finish(turn,before,e));
}

export async function initiative(turn:ActiveTurn,initial:"delay"|"ready"="delay",
  requested?:{kind:"delay";after:string}|{kind:"ready";note:string}) {
  const p=origin(turn),c=turn.combat,before=signature(turn);
  const list=participants(c);
  const used=history(c).filter(e=>e.kind==="trigger").map(e=>e.ready);
  const ready=history(c).filter(e=>e.kind==="ready" && !used.includes(e.id) &&
    !reached(c,{...e.clock,round:e.clock.round+1}) && e.source!==p.id && list.some(x=>x.id===e.source));
  const data:Record<string,unknown>|null=requested??await input(optionText("Sequence"),`<p>${optionText("readyHint")}</p>
    <select name="kind">${["delay","ready","trigger"].map(k=>`<option value="${k}"${initial===k?" selected":""}>${optionText(k)}</option>`).join("")}</select>
    <label>${optionText("delayAfter")}<select name="after">${roster(list.filter(x=>!x.defeated && c.turns.indexOf(x)>c.turn))}</select></label>
    <label>${optionText("trigger")}<select name="ready">${ready.map(e=>`<option value="${e.id}">${esc(e.summary)}</option>`).join("")}</select></label>
    <label>${optionText("note")}<input name="note" maxlength="160"></label>`);
  if (!data) return;
  const kind=data.kind;
  if (interrupt(c,p.id)) throw new LabError("Blocked");
  if (kind!=="delay" && kind!=="ready" && kind!=="trigger") throw new LabError("Invalid");
  const held=ready.find(e=>e.id===data.ready);
  if (kind==="trigger" && !held) throw new LabError("Blocked");
  const source=kind==="trigger"?member(c,held!.source):p;
  if (disabled(c,source)) throw new LabError("Blocked");
  const e=start(turn,source,[],kind);
  if (requested) e.private=true;
  let cost:ReturnType<typeof costFor>|undefined;
  if (kind==="ready") {
    const note=String(data.note??"").trim();
    if (!note || note.length>160) throw new LabError("Invalid");
    cost=costFor(turn,p,e,"standard");
    e.summary=`${show(p)} · ${optionText(kind)} · ${note}`;
  } else {
    if (kind==="delay" && (turn.state.entries.length || activeStances(c,p.id).length || history(c).some(v=>v.kind==="delay" &&
      v.source===p.id && v.clock.round===c.round))) throw new LabError("Blocked");
    if (kind==="trigger") e.ready=held!.id;
    e.order=reorder(c,source.id,kind==="delay"?String(data.after):p.id,kind==="delay");
    const order=e.order.after.list.map(x=>show(member(c,x._id))).join(" → ");
    e.summary=`${optionText(kind)} · ${held && kind==="trigger"?held.summary:show(p)}\n${order}`;
  }
  if (!requested && !await confirm(optionText("Sequence"),e.summary)) return;
  await turnWrite(async()=>{
    await turn.intent?.claim();
    await finish(turn,before,e,cost);
  });
}

export async function resumeReady(turn:ActiveTurn) {
  const current=origin(turn);
  const e=interrupt(turn.combat,current.id);
  if (!e?.order) throw new LabError("StaleTurn");
  const target=e.order.before.current;
  if (!await confirm(optionText("Resume"),`${optionText("resumeHint")} · ${show(member(turn.combat,target))}`)) return;
  await turnWrite(async()=>{
    origin(turn);
    const c=turn.combat;
    if (interrupt(c,current.id)?.id!==e.id) throw new LabError("Conflict");
    const next=c.turns.findIndex((p,i)=>i>c.turn && !p.defeated);
    const index=next<0?c.turns.findIndex(p=>!p.defeated):next;
    if (index<0) throw new LabError("Manual");
    const round=c.round+Number(next<0),id=c.turns[index].id;
    const saved=await c.update({turn:index,round,"flags.pf1-reborn.orderRevision":`${e.id}:resume`});
    if (!saved || c.combatant?.id!==id || c.round!==round) throw new LabError("Uncertain");
  });
}
export async function undoLast(c:Combat) {
  checkGM();
  const e=undoCandidate(c);
  if (!e || e.phase!=="done") throw new LabError("Conflict");
  if (await confirm(optionText("UndoEvent"),e.summary)) {
    await turnWrite(()=>reverse(c,e.id));
    c.turns.find(p=>p.id===e.source)?.actor?.render(false);
  }
}
// A native edit outside the settlement ledger can permanently sever a bond.
// Publish its opaque event ID, never the identity of the unseen participant.
export async function reconcileHolds() {
  const c=game.combat;
  if (!c?.started || !c.active || !designated() || !readyForPrivate(c) || pending(c)) return;
  const ended=new Set<string>();
  for (const p of c.turns) {
    const pair=recordedHold(c,p.id);
    if (pair && !activeHold(c,p.id)) ended.add(pair.id);
  }
  if (!ended.size) return;
  checkGM();
  if (!await c.update(Object.fromEntries([...ended].map(id=>[`flags.${scope}.endedHolds.${id}`,true]))) ||
      [...ended].some(id=>c.getFlag(scope,`endedHolds.${id}`)!==true)) throw new LabError("Uncertain");
}
export function initOptions() {
  let scheduled=false;
  const refresh=()=>{
    if (scheduled || !game.ready || !designated()) return;
    scheduled=true;
    setTimeout(()=>{
      scheduled=false;
      void reconcileHolds().catch(report);
    },0);
  };
  for (const hook of ["updateCombatant","deleteCombatant","deleteToken","updateCombat","canvasReady"] as const) Hooks.on(hook,refresh);
  Hooks.on("updateActor",refresh);
  Hooks.on("updateToken",refresh);
  Hooks.on("preUpdateToken",(token,data)=>{
    const c=game.combat;
    if (!c?.started || !["x","y","level","elevation"].some(k=>k in data && Reflect.get(data,k)!==Reflect.get(token,k))) return;
    const p=c.turns.find(v=>v.token===token);
    if (p && grapple(c,p.id)) {
      ui.notifications.warn(optionText("grapple"));
      return false;
    }
  });
  Hooks.on("renderCreatureSheet",({actor},html)=>{
    const root=html.querySelector<HTMLElement>(".reborn-card");
    if (!root || !designated() || root.querySelector("[data-stances]")) return;
    const turn=activeTurn();
    if (!turn || turn.actor!==actor || turn.token.hidden || turn.combat.combatant?.hidden) return;
    const bar=html.ownerDocument.createElement("div");
    bar.className="reborn-actions";bar.dataset.stances="1";
    const active=activeStances(turn.combat,turn.combat.combatant!.id);
    for (const k of switches) {
      button(bar,k,async()=>{
        const live=activeTurn();
        if (!live || live.actor!==actor) throw new LabError("StaleTurn");
        await toggle(live,k);
      });
      bar.lastElementChild!.textContent=`${active.includes(k)?"✓ ":""}${optionText(k)}`;
    }
    root.prepend(bar);
  });
}
