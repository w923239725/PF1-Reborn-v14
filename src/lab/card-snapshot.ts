import { itemImage } from "../character/actor";
import { providerRevision } from "../providers";
import { liveGrants } from "../spells/effects";
import { scope, writerEpoch } from "./authority";
import { events } from "./battle-state";
import { mapStamp } from "./space";
import { digest } from "./stamp";
import type { ActiveTurn } from "./turn";

export interface Subjects {source:string;targets:string[];request?:string}

export function boundary(turn:ActiveTurn,request?:string,log=events(turn.combat)) {
  return digest([turn.combat.id,turn.identity,turn.stamp,turn.combat.turn,turn.combat.round,writerEpoch(),
    game.settings.get(scope,"settlement"),game.settings.get("core","messageMode"),log.map(e=>[e.id,e.phase]),request]);
}

function subject(turn:ActiveTurn,id:string,log:ReturnType<typeof events>) {
  const p=turn.combat.turns.find(p=>p.id===id);
  const a=p?.actor,t=p?.token;
  const live=t?.parent.tokens?.get?.(t.id);
  const image=digest([id,p?.hidden,p?.defeated,a?.uuid,a?.type,a?.prototypeToken?.hidden,
    a?.system._source??a?.system,a?.system.hp,a?.system.ac,a?.system.defenses,a?.system.attack,
    a?.system.damage,a?.system.magic,a?.system.loadout,
    a && ["m1Head","labHead","attackMark","techniqueUses","formAttack"].map(k=>a.getFlag?.(scope,k)),
    Array.from(a?.items??[],itemImage),liveGrants(turn.combat,id,log),
    t && [t.id,t.name,t.x,t.y,t.elevation,t.level,t.width,t.height,t.disposition,t.hidden,t.actorLink,t.actorId,
      t.object?.isVisible,t.parent.id,t.parent.tokens ? live===t : undefined]]);
  return {a,t,live,image};
}

export function snapshot(turn:ActiveTurn,{source,targets,request}:Subjects) {
  const log=events(turn.combat),scene=turn.token.parent;
  const head=boundary(turn,request,log);
  // Do not incorporate the rest of the roster or a region's dynamic token membership.
  const rules=digest([providerRevision(),game.settings.get(scope,"house"),
    scene.grid && scene.levels && scene.walls && scene.regions ? mapStamp(scene):scene.id]);
  const ids=[source,...targets];
  const refs=ids.map(id=>subject(turn,id,log));
  const selection=digest(ids);
  return {boundary:head,rules,refs,selection,selfTarget:targets.includes(source),
    fingerprint:digest([head,rules,selection,refs.map(p=>p.image)])};
}

export type CardSnapshot=ReturnType<typeof snapshot>;

export function compare(before:CardSnapshot,after:CardSnapshot):"expired"|"ready"|"changed" {
  if (before.boundary!==after.boundary || before.rules!==after.rules || before.selection!==after.selection ||
      before.refs.length!==after.refs.length ||
      before.refs.some((p,i)=>p.a!==after.refs[i].a || p.t!==after.refs[i].t || p.live!==after.refs[i].live) ||
      before.selfTarget!==after.selfTarget || !before.selfTarget && before.refs[0]?.image!==after.refs[0]?.image) return "expired";
  return before.fingerprint===after.fingerprint?"ready":"changed";
}
