import type { Combat, Event, Participant } from "./battle-state";
import { reached } from "./clock";
import { openEvents } from "./private-events";
import { character, cn } from "../character/actor";
import { selected, type Switch } from "../rules/loadout";
import { stanceValues } from "../rules/stances";
import type { AttackFacts } from "../rules/attack";
import { animal, animalStats } from "../character/companion";
import { inReach, onPlane } from "./space";
import { LabError } from "./settlement";
import { stature } from "../character/stature";
import { healthState } from "../depth/health";
import { sight } from "../defense/state";

export const activeEvents=(c:Combat)=>openEvents(c).filter(e=>e.phase==="done" && reached(c,e.clock));

export function recordedHold(c:Combat,id:string) {
  let pair:Event|undefined;
  for (const e of activeEvents(c)) {
    if (e.held?.includes(id)) pair=e;
    if (e.freed?.includes(id) || (pair && e.releasedHolds?.includes(pair.id))) pair=undefined;
    if (e.kind==="grapple" && (e.source===id || e.targets[0]===id)) pair=e;
    if (!pair) continue;
    const includes=(who:string)=>pair!.source===who || pair!.targets[0]===who;
    if (e.kind==="release" && includes(e.source) || (e.effect && ["prone","unconscious","stunned"].includes(e.effect.kind) && includes(e.effect.subject)) ||
        e.magic?.grants.some(g=>g.condition && ["prone","unconscious","stunned"].includes(g.condition) && includes(g.subject))) pair=undefined;
  }
  if (pair && c.getFlag("pf1-reborn",`endedHolds.${pair.id}`)!==true) return pair;
}
export function activeHold(c:Combat,id:string) {
  const pair=recordedHold(c,id);
  if (!pair) return;
  const able=(a:foundry.documents.Actor)=>a.system.hp.value>=0 && !["dead","unconscious"].includes(healthState(a));
  if (pair.held) {
    const p=c.turns.find(v=>v.id===id);
    return p?.actor && !p.defeated && !p.hidden && !p.token?.hidden && able(p.actor)?pair:undefined;
  }
  const participants=[pair.source,pair.targets[0]].map(k=>c.turns.find(p=>p.id===k));
  if (participants.some(p=>!p?.token || !p.actor || p.defeated || p.hidden || p.token.hidden || !able(p.actor) ||
      p.actor.system.timed?.entries.some(v=>v.kind==="condition" && ["prone","unconscious","stunned"].includes(v.key)))) return;
  const [a,b]=participants.map(p=>p?.token);
  if (!a || !b || !onPlane(a,b) || !inReach(a,b)) return;
  return pair;
}
export function grapple(c:Combat,id:string) {
  const pair=activeHold(c,id);
  return pair?.limb && pair.source===id?undefined:pair;
}
export function veil(c:Combat,id:string) {
  let normal=false,greater=false;
  const log=activeEvents(c);
  const cancelled=new Set(log.flatMap(e=>e.cancel??[]));
  for (const e of log) {
    if (e.veil?.subjects.includes(id) && !cancelled.has(`${e.id}:${id}`)) {
      if (e.veil.kind==="visible") normal=greater=false;
      else if (!e.veil.end || !reached(c,e.veil.end)) {
        if (e.veil.kind==="greater") greater=true;
        else normal=true;
      }
    }
    if (e.source===id && e.reveal) normal=false;
  }
  return greater?"greater":normal?"invisible":undefined;
}
export function unseen(c:Combat,subject:string,observer:string) {
  if (subject===observer || !veil(c,subject)) return false;
  const p=c.turns.find(p=>p.id===observer);
  if (p?.actor && p.token && sight(c,{...p,id:p.id,actor:p.actor,token:p.token}).seeInvisible) return false;
  const seen=activeEvents(c).filter(e=>e.detect?.subject===subject && e.detect.observer===observer).at(-1);
  return !seen?.detect?.enabled;
}
export function activeStances(c:Combat,id:string) {
  const active=new Set<Switch>();
  for (const e of activeEvents(c)) {
    if (e.source!==id || !e.stance || reached(c,{...e.clock,round:e.clock.round+1})) continue;
    if (e.stance.enabled) active.add(e.stance.key);
    else active.delete(e.stance.key);
  }
  return [...active];
}
export function committedStances(c:Combat,id:string) {
  return activeEvents(c).filter(e=>e.source===id && e.committedStances && !reached(c,{...e.clock,round:e.clock.round+1}))
    .flatMap(e=>e.committedStances??[]);
}
export function stance(c:Combat,p:Participant,touch=false,ranged?:boolean) {
  const actor=p.actor;
  const hero=actor.system.build && character(actor);
  const pet=animal(actor.system);
  const bab=hero?.values.bab??(pet?animalStats(pet).values.bab:actor.system.loadout?.bab??0);
  const keys=activeStances(c,p.id);
  const style=ranged?"bow":selected(actor)?.style??(actor.system.magic?.bow?"bow":"main");
  const ranks=hero?.ranks.find(s=>s.id==="acrobatics")?.rank??0;
  const active=stanceValues(keys,bab,style,touch,ranks);
  const earned=stanceValues(committedStances(c,p.id),bab,"main",false,ranks);
  return {keys,bab,...active,dodge:earned.dodge};
}
export function dexLoss(p:Participant,flat:boolean) {
  const s=p.actor.system;
  if (s.build) {
    const hero=character(p.actor),dex=hero.mods.dex;
    return flat?Math.min(0,dex-2)-Math.min(0,dex):Math.min(hero.enc.cap,dex-2)-Math.min(hero.enc.cap,dex);
  }
  return flat?Math.min(0,(s.ac-(s.defenses.flat??s.ac))-2):-2;
}
export function combatAdjustments(c:Combat,from:Participant,to:Participant,f:AttackFacts,revealed=false) {
  const touch=f.mode==="touch" || f.mode==="flatTouch";
  const flat=f.mode==="flat" || f.mode==="flatTouch";
  const atk=stance(c,from,touch || f.mode==="maneuver",f.tactics?.ranged),def=stance(c,to);
  const notes:string[]=[...(f.notes??[])];
  if (atk.keys.length) {
    f.base+=atk.attack;
    if (f.pool) f.pool.profile.flat+=atk.damage;
    notes.push(`BAB ${atk.bab} · ${atk.keys.join(" / ")} · ${cn()?"命中":"attack"} ${atk.attack} · ${cn()?"伤害":"damage"} +${atk.damage}`);
  }
  if (def.dodge && !flat && !f.lostDex) {
    f.ac+=def.dodge;
    notes.push(`${def.keys.join(" / ")} · AC +${def.dodge}`);
  }
  if (grapple(c,from.id)) {
    const profile=selected(from.actor);
    if (f.mode!=="maneuver" && (profile?.style==="twoHanded" || profile?.style==="bow" ||
        (!profile && from.actor.system.magic?.bow))) throw new LabError("Blocked");
    const dex=profile?.ability==="dex" || (profile?.ability==="manual" && profile.style==="bow") || (!profile && from.actor.system.magic?.bow);
    const penalty=2+((f.mode==="maneuver"?stature(from.actor).current.index<=2:dex)?2:0);
    if (f.mode==="maneuver") f.heldManeuver=true;
    f.base-=penalty;
    notes.push(`${cn()?"擒抱":"Grappled"} · DEX −4 · ${cn()?"命中":"attack"} −${penalty}`);
  }
  if (grapple(c,to.id)) {
    const penalty=f.mode==="maneuver"?-2:dexLoss(to,flat);
    f.ac+=penalty;
    notes.push(`${cn()?"目标被擒抱":"Grappled target"} · DEX −4 · AC/CMD ${penalty}`);
  }
  if (!revealed && unseen(c,from.id,to.id)) notes.push(cn()?"对方无法看见攻方：命中 +2，目标失去敏捷防御":"Unseen attacker: +2, deny Dexterity to AC");
  if (unseen(c,to.id,from.id)) notes.push(cn()?"无法看见目标：50% 隐蔽失手":"Unseen target: 50% miss chance");
  if (notes.length) f.notes=notes;
}
