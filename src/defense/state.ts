import { character, cn } from "../character/actor";
import { mod } from "../character/rules";
import { damagePenalty } from "../depth/rules";
import type { Combat, Event, Participant } from "../lab/battle-state";
import { reached } from "../lab/clock";
import { activeEvents, unseen } from "../lab/relations";
import { selected } from "../rules/loadout";
import { liveGrants, bonuses } from "../spells/effects";
import { bonusValue, stacked, type Context } from "../spells/engine";
import type { AttackMode } from "../rules/attack";
import { guards } from "./guards";
import { visibleTimers } from "../time/effects";
import type { TargetSlot } from "./model";
import { roles } from "../forms/statblock";

export function tags(p:Participant) {
  const s=p.actor.system,c=s.creature;
  const traits=(c?.traits??[]).filter(t=>!roles.some(role=>t===role) && !/^(companion|familiar)-/.test(t));
  return [...new Set([c?.creatureType,...traits,...(s.magic?.undead?["undead"]:[])]
    .flatMap(v=>typeof v==="string" && v.trim()?[v.trim().toLowerCase()]:[]))];
}
export function images(c:Combat,p:Participant) {
  const log=activeEvents(c);
  const current=log.filter(e=>e.source===p.id && e.images?.owner===p.actor.uuid).at(-1);
  if (!current?.images || !current.images.count || reached(c,current.images.end) ||
      log.some(e=>e.cancel?.includes(`${current.id}:${p.id}`))) return;
  const spent=log.reduce((n,e)=>n+(e.imageHits?.filter(k=>k===current.id).length??0),0);
  const count=current.images.count-spent;
  return count>0?{key:current.id,count}:undefined;
}
export function bindings(c:Combat,p:Participant) {
  const slots=new Map<TargetSlot["kind"],Event & {binding:NonNullable<Event["binding"]>}>();
  for (const e of activeEvents(c)) {
    if (!e.binding || e.source!==p.id || e.binding.owner!==p.actor.uuid) continue;
    const slot=e.binding.slot;
    if (slot.enabled) slots.set(slot.kind,{...e,binding:e.binding});
    else slots.delete(slot.kind);
  }
  return slots;
}
export function targetBonuses(c:Combat,from:Participant,to:Participant,weapon=true) {
  let attack=0,damage=0,deflection=0,bane=false,smite="",first=0;
  const notes:string[]=[],targetTags=tags(to);
  for (const e of bindings(c,from).values()) {
    const {slot,recipient,scheme}=e.binding;
    if (slot.type?!targetTags.includes(slot.type.toLowerCase()):slot.target!==to.id || recipient!==to.actor.uuid) continue;
    if (slot.kind==="smite") {
      const s=from.actor.system,hero=s.build && character(from.actor);
      const rank=hero?hero.levels.paladin:s.battle.level;
      if (!rank) continue;
      const cha=Math.max(0,hero?.mods.cha??(mod(Math.max(0,(s.npcScores?.cha??10)-(s.abilityDrain?.cha??0)))-damagePenalty(s,"cha")));
      smite=e.id;attack+=cha;damage+=rank;deflection=cha;
      const special=slot.special || targetTags.includes("undead") || targetTags.includes("dragon") ||
        targetTags.includes("outsider") && targetTags.includes("evil");
      if (special && !activeEvents(c).some(r=>r.smites?.includes(smite))) first=rank;
      notes.push(`${cn()?"制裁邪恶":"Smite evil"} · +${cha} / +${rank} · DR ✓`);
    } else if (slot.kind==="bane") {
      if (!weapon || !scheme || scheme!==selected(from.actor)?.id) continue;
      bane=true;attack+=2;damage+=2;
      notes.push(`${cn()?"破敌":"Bane"} · +2 / +2 + 2d6`);
    } else if (slot.kind==="favored") {
      const active=bonuses(c,from,to).filter(b=>b.type==="favored" && b.value>0);
      const context:Context={filters:["marked"]};
      // The attack pipeline already includes marked modifiers. Add only the excess.
      const atk=Math.max(0,slot.attack-stacked(active,"attack",context));
      const dmg=Math.max(0,slot.damage-stacked(active,"damage",context));
      attack+=atk;damage+=dmg;
      notes.push(`${cn()?"宿敌（净增）":"Favored enemy (net)"} · +${atk} / +${dmg}`);
    } else {
      attack+=slot.attack;damage+=slot.damage;
      notes.push(`${cn()?"目标修正":"Target modifier"} · ${slot.attack} / ${slot.damage}`);
    }
  }
  return {attack,damage,deflection,bane,smite,first,notes};
}
export function smiteDefense(c:Combat,from:Participant,to:Participant,mode:AttackMode="normal") {
  const value=targetBonuses(c,to,from).deflection;
  if (!value) return 0;
  const hero=to.actor.system.build?character(to.actor):undefined;
  const target=mode==="normal"?"ac":mode==="maneuver"?"cmd":mode;
  const worn=hero?Math.max(hero.worn.deflection,hero.bonusFloors[`${target}:deflection`]??0):0;
  const spells=stacked(bonuses(c,to).filter(b=>b.type==="deflection" && bonusValue(b,target)>0),"ac",{target});
  return Math.max(0,value-worn-spells);
}
export function sight(c:Combat,p:Participant) {
  const settings=guards(p.actor);
  const grants=liveGrants(c,p.id);
  const trueSight=settings.trueSight || grants.some(g=>g.spell==="true-seeing");
  const seeInvisible=trueSight || settings.seeInvisible || grants.some(g=>g.spell==="see-invisibility") ||
    visibleTimers(p.actor).some(t=>t.kind==="spell" && t.key==="see-invisibility");
  return {trueSight,seeInvisible};
}
export function obscurity(c:Combat,from:Participant,to:Participant,blind:boolean) {
  const vision=sight(c,from);
  const hidden=blind || unseen(c,to.id,from.id);
  const grants=liveGrants(c,to.id);
  const magical=vision.trueSight?0:grants.some(g=>g.spell==="displacement")?50:grants.some(g=>g.spell==="blur")?20:0;
  const conceal=Math.max(hidden?50:0,magical,vision.trueSight?0:guards(to.actor).conceal);
  return {conceal,mirror:hidden || vision.trueSight?undefined:images(c,to)};
}
