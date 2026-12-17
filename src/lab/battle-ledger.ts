import { checkGM, report, requireDirector, scope } from "./authority";
import { actingMember, events, member, pending, undoCandidate } from "./battle-state";
import type { Change, Combat, Event, Participant } from "./battle-state";
import { LabError } from "./settlement";
import { requireTurn } from "./turn";
import { currentToken, writeHealth } from "./health-write";
import { changeTrap, trapActor } from "../core/hazard-store";
import { bodySubjects, preflightForms, reconcileForms } from "../core/forms";
import { issuedSummon, reverseBatch } from "../forms/batches";
import { battleSignal } from "../lifecycle";
import { battle, cardMode, conceal } from "../chronicle/record";
import { forget } from "../chronicle/service";
import { reservation, updateSlot } from "../spells/resources";
import { checkUse, debitItem } from "../spells/consumable";
import { ensureSettled, equal } from "../economy/ledger";
import { changeHP, resolveNonlethalDamage, snapshot, vitalPatch, type Vitals } from "../depth/rules";
import { healthState, profile, sealDeath } from "../depth/health";
import { timers } from "../time/effects";
import { orderPatch, sequence } from "./sequence";
import { projected, readyForPrivate, secure } from "./private-events";
import { activeStances, recordedHold, veil } from "./relations";
import { playerUses } from "../spells/effects";
import { stacked } from "../spells/engine";
import { chargeState, writeCharge } from "./capacity";
import type { ActiveTurn } from "./turn";
import type { Turn } from "../rules/turn";

const path = `flags.${scope}`;

export function change(p: Participant, after: { value: number; temp: number }): Change {
  const hp = p.actor.system.hp;
  const delta = p.token.actorLink ? null : p.token.delta.toObject().system?.hp;
  if (![after.value, after.temp, after.value - hp.value, after.temp - hp.temp].every(Number.isSafeInteger) ||
      after.temp < 0) throw new LabError("InvalidNumber");
  return {
    id: p.id, uuid: p.actor.uuid, hp: after.value - hp.value, temp: after.temp - hp.temp,
    inheritHP: !p.token.actorLink && delta?.value === undefined,
    inheritTemp: !p.token.actorLink && delta?.temp === undefined
  };
}

export function careChange(p:Participant,after:Vitals):Change {
  const delta=change(p,{value:after.hp,temp:p.actor.system.hp.temp});
  delta.care={before:snapshot(p.actor),after};
  return delta;
}
export function hitChange(p:Participant,after:{value:number;temp:number},nonlethal:number) {
  const d=change(p,after);
  if (nonlethal) {
    const before=snapshot(p.actor),next=structuredClone(before);
    changeHP(next,d.hp);
    next.nonlethal=resolveNonlethalDamage(before.nonlethal,nonlethal,p.actor.system.hp.max,"unknown").nonlethal;
    d.care={before,after:next};
  }
  return d;
}

function guard(c: Combat) {
  checkGM();
  if (!readyForPrivate(c)) throw new LabError("Unavailable");
  if (game.combat !== c || !c.active || !c.started) throw new LabError("StaleTurn");
}

async function store(c: Combat, log: Event[], cost?: { key: string; state: Turn }, last=log.at(-1)) {
  guard(c);
  const patch: Record<string, unknown> = { [`${path}.events`]: log.map(e=>projected(e,c)) };
  const undo=last?.phase==="undone";
  if (last?.order) Object.assign(patch,orderPatch(c,last,undo));
  if (cost) patch[`${path}.${cost.key}`] = cost.state;
  const saved = await c.update(patch);
  if (!saved || (last?.order && JSON.stringify(sequence(c))!==JSON.stringify(undo?last.order.before:last.order.after)) ||
      JSON.stringify(events(c)) !== JSON.stringify(log) ||
      (cost && JSON.stringify(c.getFlag(scope, cost.key)) !== JSON.stringify(cost.state))) {
    throw new LabError("Uncertain");
  }
}

function participant(c:Combat,e:Event,id:string) {
  return e.kind==="ruling" && e.private && !e.targets.length && e.source===id && id===c.combatant?.id
    ?actingMember(c):member(c,id);
}
function subject(c: Combat, e:Event, delta: Change, undo = false) {
  const p = undo ? c.turns.find(t => t.id === delta.id) : participant(c,e,delta.id);
  if (!p?.token || !currentToken(p.token) || !p.actor || p.token.actor !== p.actor || p.token.parent !== game.scenes.active) {
    throw new LabError("Conflict");
  }
  if (p.actor.uuid !== delta.uuid || (!p.token.actorLink && p.actor.hasPlayerOwner && !issuedSummon(p.token))) throw new LabError("Conflict");
  return { ...p, token: p.token, actor: p.actor };
}

function marker(p: Participant, id: string) {
  return p.actor.getFlag(scope, `m1Writes.${id}`);
}

// Session-only identity checks supplement the persistent receipts used after reload.
const tokenChecks=new WeakMap<Combat,Map<string,ReturnType<typeof watchTokens>>>();
function watchTokens(c:Combat,e:Event) {
  const ids=new Set([e.source,...e.targets,...e.changes.map(d=>d.id)]);
  const watched=c.turns.flatMap(p=>ids.has(p.id) && p.token && !p.token.actorLink?[{id:p.id,ref:new WeakRef(p.token)}]:[]);
  return (code:"Conflict"|"Pending")=>{
    for (const {id,ref} of watched) {
      const token=ref.deref();
      if (!token || token.actorLink || !currentToken(token) || c.turns.find(p=>p.id===id)?.token!==token) throw new LabError(code);
    }
  };
}

const careKeys=["survival","abilityDamage","abilityDrain","negativeLevels","nonlethal","timed"] as const;
function rememberOverrides(p:Participant,d:Change) {
  if (p.token.actorLink || !d.care) return;
  const raw=p.token.delta.toObject().system;
  d.overrides={};
  for (const key of careKeys) {
    if (key==="timed"?!d.timers:equal(d.care.before[key],d.care.after[key])) continue;
    d.overrides[key]=structuredClone(raw?.[key]??null);
  }
}
function careFields(p:Participant,d:Change,undo:boolean,patch:Record<string,unknown>) {
  if (!d.care) return;
  const fields=vitalPatch(undo?d.care.before:d.care.after);
  delete fields["system.hp.value"];
  if (!d.overrides) {
    Object.assign(patch,fields);
    if (d.timers) patch["system.timed.entries"]=undo?d.timers.before:d.timers.after;
    return;
  }
  if (p.token.actorLink || !p.token.baseActor) throw new LabError("Conflict");
  const own=p.token.delta.toObject().system;
  for (const key of careKeys) {
    if (!Object.hasOwn(d.overrides,key)) continue;
    const prior=d.overrides[key];
    if (!undo) {
      if (!equal(own?.[key]??null,prior)) throw new LabError("Conflict");
      if (key==="timed") patch["system.timed.entries"]=d.timers!.after;
      else patch[key==="survival"?"system.==survival":`system.${key}`]=d.care.after[key];
      continue;
    }
    // Removing an override must reveal the original value, not a later
    // prototype edit. Partial local objects must keep their sparse shape.
    const base=p.token.baseActor.system[key];
    const restored=prior && typeof prior==="object" && typeof base==="object"?{...base,...prior}:prior??base;
    const expected=key==="timed"?{entries:d.timers!.before}:d.care.before[key];
    if (!equal(restored,expected)) throw new LabError("Conflict");
    patch[`system.${prior===null?"-=":"=="}${key}`]=prior;
  }
}
function restoredOverrides(p:Participant,d:Change) {
  const own=p.token.delta.toObject().system;
  return careKeys.every(k=>!Object.hasOwn(d.overrides!,k) || equal(own?.[k]??null,d.overrides![k]));
}
function prepare(c: Combat, e: Event, d: Change, undo: boolean) {
  guard(c);
  const p = subject(c, e, d, undo);
  const head = p.actor.getFlag(scope, "m1Head");
  const mark = marker(p, e.id);
  if (undo && e.phase !== "done" && (mark === "undone" || mark == null)) return;
  if (undo ? mark !== "done" || head !== e.id : mark != null) throw new LabError("Conflict");
  if (d.care && !equal(snapshot(p.actor),undo?d.care.after:d.care.before)) throw new LabError("Conflict");
  if (d.timers && !equal(timers(p.actor),undo?d.timers.after:d.timers.before)) throw new LabError("Conflict");
  const hp = p.actor.system.hp;
  const value = hp.value + (undo ? -d.hp : d.hp);
  const temp = hp.temp + (undo ? -d.temp : d.temp);
  if (!Number.isSafeInteger(value) || !Number.isSafeInteger(temp) || temp < 0) throw new LabError("Conflict");
  const restoreHP = undo && d.hp !== 0 && d.inheritHP;
  const restoreTemp = undo && d.temp !== 0 && d.inheritTemp;
  if ((restoreHP && p.token.baseActor?.system.hp.value !== value) ||
      (restoreTemp && p.token.baseActor?.system.hp.temp !== temp)) throw new LabError("Conflict");
  if (undo && !p.token.actorLink) {
    const delta = p.token.delta.toObject().system?.hp;
    if ((d.hp && delta?.value === undefined) || (d.temp && delta?.temp === undefined)) throw new LabError("Conflict");
  }
  const status = undo ? "undone" : "done";
  const patch: Record<string, unknown> = {
    [`${path}.m1Writes.${e.id}`]: status,
    [`${path}.m1Head`]: undo ? d.previous??null : e.id,
    [`${path}.labHead`]: null
  };
  careFields(p,d,undo,patch);
  if (d.hp) patch[`system.hp.${restoreHP ? "-=value" : "value"}`] = restoreHP ? null : value;
  if (d.temp) patch[`system.hp.${restoreTemp ? "-=temp" : "temp"}`] = restoreTemp ? null : temp;
  return { p, patch, value, temp, status };
}

async function apply(c: Combat, e: Event, d: Change, undo: boolean) {
  const prepared = prepare(c, e, d, undo);
  if (!prepared) return;
  const { p, patch, value, temp, status } = prepared;
  const saved = await writeHealth(p.token, p.actor, patch);
  const live = subject(c, e, d, undo);
  if (!saved || live.token!==p.token || live.actor.system.hp.value !== value || live.actor.system.hp.temp !== temp ||
      (d.care && !equal(snapshot(live.actor),undo?d.care.before:d.care.after)) ||
      (d.timers && !equal(timers(live.actor),undo?d.timers.before:d.timers.after)) ||
      (undo && d.overrides && !restoredOverrides(live,d)) ||
      marker(live, e.id) !== status || (live.actor.getFlag(scope, "m1Head") ?? null) !== (undo ? d.previous??null : e.id)) {
    throw new LabError("Uncertain");
  }
}

// A 14.360 batch can omit a vetoed operation. Persist the reservation first;
// interrupted casts can only be compensated, never automatically replayed.
export async function commit(turn: ActiveTurn, event: Event, cost?: { key: string; state: Turn }) {
  const c = turn.combat;
  turn.intent?.verify();
  const verifyTokens=watchTokens(c,event);
  if (event.trap && (!event.private || trapActor(event.trap).system.hazardKey!==event.trap.before)) throw new LabError("Conflict");
  if (event.magic) await ensureSettled();
  if (turn.untrackedSave) {
    requireDirector();
    if (cost || event.cost || event.kind!=="ruling" || event.magic || event.trap || event.technique ||
        event.uses?.length || event.changes.length!==1 || !event.changes[0].care ||
        event.changes[0].id!==event.source || event.source!==turn.untrackedSave || !event.private) throw new LabError("Blocked");
  }
  requireTurn(turn.stamp,turn.untrackedSave);
  if (pending(c) || events(c).some(e => e.id === event.id)) throw new LabError("Pending");
  verifyTokens("Conflict");
  const slot = reservation(c, event, false);
  chargeState(c,event,false);
  checkUse(c,event,false);
  if (cost?.state.entries.at(-1)?.kind==="standard") {
    const source=participant(c,event,event.source),a=source.actor;
    const own=event.changes.find(d=>d.id===source.id);
    if (a.system.hp.value===0 && healthState(a)==="disabled" && (own?.hp??0)<=0) {
      const d=own??change(source,a.system.hp);
      d.hp--;
      if (d.care) changeHP(d.care.after,-1);
      if (!own) event.changes.push(d);
      event.summary+="\n0 HP · −1 HP";
    }
  }
  const incoming=new Map<string,number>();
  for (const grant of event.magic?.grants??[]) {
    const levels=stacked(grant.bonuses,"negativeLevels");
    if (levels>0) incoming.set(grant.subject,(incoming.get(grant.subject)??0)+levels);
  }
  for (const [id,levels] of incoming) {
    if (event.changes.some(d=>d.id===id)) continue;
    const p=member(c,id);
    if (profile(p.actor,snapshot(p.actor),levels).status==="dead") event.changes.push(change(p,p.actor.system.hp));
  }
  if (new Set(event.changes.map(d => d.uuid)).size !== event.changes.length) throw new LabError("Manual");
  for (const d of event.changes) {
    const target=participant(c,event,d.id),a=target.actor;
    if (a.system.survival && (d.hp || incoming.has(d.id) || d.care)) {
      const prior=d.care?.before??snapshot(a),next=d.care?.after??structuredClone(prior);
      if (!d.care) changeHP(next,d.hp);
      if (!d.care || d.hp<0 || incoming.has(d.id)) sealDeath(a,prior,next,incoming.get(d.id));
      if (prior.nonlethal!==next.nonlethal || !equal(prior.survival,next.survival)) d.care={before:prior,after:next};
    }
    if (d.care) {
      requireDirector();
      rememberOverrides(target,d);
    }
    if (d.care && !event.private) {
      const visibility=game.settings.get("core","messageMode");
      cardMode(event,visibility);
      if (visibility==="public" && !event.defensive && (event.kind==="cast" || event.ranged)) event.publicReaction=true;
      event.private=true;
    }
  }
  const before = event.changes.map(d => {
    const target = prepare(c, event, d, false);
    if (!target) throw new LabError("Conflict");
    return { ...target.p.actor.system.hp };
  });
  const log = events(c);
  const incapacitated=[event.effect,...(event.magic?.grants??[])]
    .flatMap(g=>g && ["prone","stunned","unconscious"].includes(("kind" in g?g.kind:g.condition)??"")?[g.subject]:[]);
  // The derived combat cache still describes the state before this event.
  for (const [id,levels] of incoming) {
    const actor=member(c,id).actor;
    const after=event.changes.find(d=>d.id===id)?.care?.after??snapshot(actor);
    if (profile(actor,after,levels).status==="dead") incapacitated.push(id);
  }
  for (const [i,d] of event.changes.entries()) {
    const actor=participant(c,event,d.id).actor,value=before[i].value+d.hp;
    if (value<0 || (d.care?.after.nonlethal??actor.system.nonlethal)>value ||
        d.care && ["unconscious","dead"].includes(profile(actor,d.care.after).status)) incapacitated.push(d.id);
  }
  if (event.kind==="release") incapacitated.push(event.source);
  for (const id of incapacitated) {
    const pair=recordedHold(c,id);
    if (!pair) continue;
    event.freed=[...new Set([...(event.freed??[]),pair.source,...pair.targets])];
    if (!pair.private && !event.releasedHolds?.includes(pair.id)) (event.releasedHolds??=[]).push(pair.id);
    if (pair.private) {event.private=true;delete event.publicReaction;conceal(event);}
  }
  if (event.source===c.combatant?.id && ["strike","series","rush"].includes(event.kind)) {
    const actor=c.turns.find(t=>t.id===event.source)?.actor;
    const ranged=event.ranged??actor?.system.magic?.bow;
    const keys=activeStances(c,event.source).filter(k=>k==="defensive" || (ranged?k==="aim":k!=="aim"));
    if (keys.length) event.committedStances=keys;
  }
  if ([event.source,...event.targets,...(event.order?.after.list.map(p=>p._id)??[])].some(id=>veil(c,id)) ||
      event.cancel?.some(k=>log.some(row=>row.private && k.startsWith(`${row.id}:`))) ||
      event.removed?.some(id=>log.some(row=>row.private && row.id===id))) {
    event.private=true;
    delete event.publicReaction;
    conceal(event);
  }
  const resize=bodySubjects(event,log);
  const completed:Event[]=[...log,{...event,phase:"done"}];
  preflightForms(c,completed,resize);
  await secure(c,event);
  turn.intent?.verify();
  requireTurn(turn.stamp,turn.untrackedSave);
  verifyTokens("Conflict");
  const phase = event.changes.length || event.magic || event.trap || resize.size ? "applying" : "done";
  const checks=tokenChecks.get(c)??new Map<string,typeof verifyTokens>();
  checks.set(event.id,verifyTokens);
  tokenChecks.set(c,checks);
  await store(c, [...log, { ...event, phase }], cost);
  if (phase === "applying") {
    verifyTokens("Pending");
    if (event.trap) await changeTrap(event.trap,false);
    await writeCharge(c,event,false);
    verifyTokens("Pending");
    await debitItem(c,event,false);
    if (slot) {
      const current = reservation(c,event,false);
      if (current?.token !== slot.token || JSON.stringify(current.next) !== JSON.stringify(slot.next)) throw new LabError("Conflict");
      await updateSlot(c, event, false);
    }
    for (const [i, d] of event.changes.entries()) {
      verifyTokens("Pending");
      const live=subject(c,event,d).actor.system.hp;
      if (live.value !== before[i].value || live.temp !== before[i].temp || live.max !== before[i].max ||
          c.round !== event.clock.round || c.turn !== event.clock.turn) throw new LabError("Pending");
      await apply(c, event, d, false);
    }
    verifyTokens("Pending");
    if (slot && (c.round!==event.clock.round || c.turn!==event.clock.turn ||
        JSON.stringify(slot.token.actor?.system.spellSlots[slot.key]?.spent) !== JSON.stringify(slot.next.spent))) throw new LabError("Pending");
    checkUse(c,event,false,true);
    if (event.technique) chargeState(c,event,true);
    if (c.round!==event.clock.round || c.turn!==event.clock.turn) throw new LabError("Pending");
    if (resize.size) {
      try {
        await reconcileForms(c,completed,resize);
        verifyTokens("Pending");
      } catch (error) {
        await reverse(c,event.id);
        throw error;
      }
    }
    await store(c,completed);
  }
  battleSignal(c, event, "actionResolved");
  battle(c,event);
  if (event.effect || event.removed?.length || event.uses?.length || event.magic?.grants.length || event.cancel?.length) {
    battleSignal(c, event, "effectChanged");
  }
}

export async function reverse(c: Combat, expectedId: string) {
  guard(c);
  const candidate=undoCandidate(c);
  if (!candidate || candidate.id!==expectedId) throw new LabError("Conflict");
  const verifyTokens=tokenChecks.get(c)?.get(expectedId)??watchTokens(c,candidate);
  if (candidate.magic) await ensureSettled();
  guard(c);
  verifyTokens("Conflict");
  const log = events(c);
  const e = undoCandidate(c);
  if (!e || e.id !== expectedId || e.phase === "undone" || e.phase === "manual" || e.gm !== game.user.id) throw new LabError("Conflict");
  if (e.changes.some(d=>d.care)) requireDirector();
  const cost = e.cost;
  if (e.magic?.grants.length && playerUses(c).some(u =>
    [u.key,...(u.overlapping ?? [])].some(k => k.startsWith(`${e.id}:`)))) throw new LabError("Conflict");
  const live=cost?c.getFlag(scope,cost.key) as Turn|undefined:undefined;
  if (cost && live?.revision!==cost.revision &&
      (!cost.after || JSON.stringify(live?.entries)!==JSON.stringify(cost.after))) throw new LabError("Conflict");
  for (const d of e.changes) prepare(c, e, d, true);
  reservation(c, e, true);
  chargeState(c,e,true);
  checkUse(c,e,true);

  if (e.trap) {
    const key=trapActor(e.trap).system.hazardKey;
    if (key!==e.trap.after && (e.phase==="done" || key!==e.trap.before)) throw new LabError("Conflict");
  }
  const resize=bodySubjects(e,log);
  const remaining=log.filter(row=>row.id!==e.id);
  preflightForms(c,remaining,resize);
  if (e.changes.length || e.magic || e.trap || e.formBatch || resize.size) {
    if (e.phase !== "undoing") await store(c,log.map(row=>row.id===e.id?{...row,phase:"undoing"}:row));
    for (const d of e.changes) {
      verifyTokens("Pending");
      await apply(c, e, d, true);
    }
    verifyTokens("Pending");
    if (e.magic) await updateSlot(c, e, true);
    verifyTokens("Pending");
    await debitItem(c,e,true);
    verifyTokens("Pending");
    await writeCharge(c,e,true);
    verifyTokens("Pending");
    if (e.trap && trapActor(e.trap).system.hazardKey===e.trap.after) await changeTrap(e.trap,true);
    if (resize.size) await reconcileForms(c,remaining,resize);
    if (e.formBatch) await reverseBatch(e.id,c.id);
  }
  const undone:Event={...e,phase:"undone"};
  await store(c, log.map(row=>row.id===e.id?undone:row), cost && {
    key: cost.key, state: { ...cost.before, revision: (live?.revision??cost.revision)+1 }
  },undone);
  tokenChecks.get(c)?.delete(e.id);
  battleSignal(c, e, "actionUndone");
  forget(`b:${e.id}`);
  for (const message of game.messages?.values()??[]) {
    if (message.isContentVisible && (message.getFlag(scope,"attackReport")===e.id ||
        (e.card && e.card.id===message.id))) {
      void ui.chat.updateMessage(message).catch(report);
    }
  }
  if (e.effect || e.removed?.length || e.uses?.length || e.magic?.grants.length || e.cancel?.length) {
    battleSignal(c, e, "effectChanged");
  }
}

export async function closeManually(c: Combat, id: string) {
  guard(c);
  const log = events(c);
  const last = undoCandidate(c);
  if (!last || last.id !== id || !pending(c)) throw new LabError("Conflict");
  await store(c,log.map(e=>e.id===id?{...e,phase:"manual"}:e));
  tokenChecks.get(c)?.delete(id);
  const message=last.card && game.messages.get(last.card.id);
  if (message?.isContentVisible) void ui.chat.updateMessage(message).catch(report);
}
