import { character, itemImage } from "../character/actor";
import { castingAbility } from "../character/daily";
import { drainedLevels } from "../character/stature";
import { penetrationBonus } from "../defense/guards";
import { healthState } from "../depth/health";
import { levelPenalty, warded } from "../depth/rules";
import { canCastInForm } from "../forms/catalog";
import { providerRevision } from "../providers";
import { bonuses, liveGrants } from "../spells/effects";
import { classes } from "../spells/schema";
import { visibleTimers } from "../time/effects";
import { scope, writerEpoch } from "./authority";
import { disabled, events, flankSupport, statuses, type Combat, type Participant } from "./battle-state";
import { activeHold } from "./relations";
import { mapStamp } from "./space";
import { digest } from "./stamp";
import type { ActiveTurn } from "./turn";

export interface Subjects {source:string;targets:string[];request?:string;melee?:ReadonlySet<string>}

export function boundary(turn:ActiveTurn,request?:string,log=events(turn.combat)) {
  return digest([turn.combat.id,turn.identity,turn.stamp,turn.combat.turn,turn.combat.round,writerEpoch(),
    game.settings.get(scope,"settlement"),game.settings.get("core","messageMode"),log.map(e=>[e.id,e.phase]),request]);
}

function participant(p:LabCombatant|undefined):p is Participant {
  return !!p?.actor && !!p.token;
}

function casterInputs(c:Combat,p:Participant) {
  const a=p.actor,s=a.system;
  const hero=s.build ? character(a) : undefined;
  const formal=hero && classes.filter(book=>hero.levels[book]>0)
    .map(book=>[book,hero.levels[book],hero.mods[castingAbility[book]]]);
  const items=Array.from(a.items??[]).flatMap(i=>{
    const config=i.system.technique;
    const gear=i.type==="gear" && (i.system.product?.recipe || i.system.equipped || i.system.carried && i.system.house?.entries.length);
    if (!config && !gear) return [];
    const ability=config?.ability;
    const score=ability && (hero?.mods[ability]??[s.npcScores?.[ability],s.abilityDamage?.[ability],s.abilityDrain?.[ability]]);
    return [[itemImage(i),score,a.getFlag?.(scope,`techniqueUses.${i.id}`),i.getFlag?.(scope,"techniqueUses"),
      gear && [i.system.quantity,i.system.product?.charges,i.system.equipped,i.getFlag?.(scope,"itemUse"),i.getFlag?.(scope,"financeStep")]]];
  });
  return [healthState(a),disabled(c,p),canCastInForm(a),[...statuses(c,p.id)].sort(),
    s.spellSlots,s.battle?.slots,s.battle?.level,s.battle?.dc,formal,
    levelPenalty(a),warded(a)?0:drainedLevels(a),penetrationBonus(a),
    s.attack,s.magic?.enhancement,s.magic?.favored,a.getFlag?.(scope,"attackMark"),
    bonuses(c,p).filter(b=>["attack","guidance","negativeLevels","staggered"].includes(b.stat)),
    s.loadout,items,items.length?s.lastRest:undefined];
}

function subject(c:Combat,id:string,p:LabCombatant|undefined,log:ReturnType<typeof events>,selfSource:boolean) {
  const a=p?.actor,t=p?.token;
  const live=t?.parent.tokens?.get?.(t.id);
  const identity=[id,p?.hidden,p?.defeated,a?.uuid,a?.type,a?.prototypeToken?.hidden];
  const token=t && [t.id,t.name,t.x,t.y,t.elevation,t.level,t.width,t.height,t.disposition,t.hidden,t.actorLink,t.actorId,
    t.actor===a,t.object?.isVisible,t.parent.id,t.parent.tokens ? live===t : undefined];
  const place=digest(t && [p?.hidden,t.x,t.y,t.elevation,t.level,t.width,t.height,t.hidden,t.object?.isVisible,t.parent.id,t.movement?.id]);
  // Timers stay applied until settled; record when each becomes due, not the clock itself.
  const now=game.time?.worldTime??-Infinity;
  const timers=a && visibleTimers(a).map(row=>[row,row.end<=now]);
  const hold=participant(p) ? activeHold(c,id)?.id : undefined;
  const image=digest([identity,token,hold,timers,
    a?.system._source??a?.system,a?.system.hp,a?.system.ac,a?.system.defenses,a?.system.attack,
    a?.system.damage,a?.system.magic,a?.system.loadout,a?.system.battle,a?.system.speed,
    a && ["m1Head","labHead","attackMark","techniqueUses","formAttack"].map(k=>a.getFlag?.(scope,k)),
    Array.from(a?.items??[],itemImage),liveGrants(c,id,log)]);
  // The target image still sees routine HP updates; the caster check sees eligibility and cast inputs.
  const sourceImage=selfSource && participant(p) ? digest([identity,token,hold,timers,casterInputs(c,p)]) : image;
  return {id,a,t,live,image,sourceImage,place};
}

export function snapshot(turn:ActiveTurn,{source,targets,request,melee}:Subjects) {
  const c=turn.combat,log=events(c),scene=turn.token.parent;
  const head=boundary(turn,request,log);
  // Do not incorporate the rest of the roster or a region's dynamic token membership.
  const rules=digest([providerRevision(),game.settings.get(scope,"house"),
    scene.grid && scene.levels && scene.walls && scene.regions ? mapStamp(scene):scene.id]);
  const ids=[...new Set([source,...targets])],selfTarget=targets.includes(source);
  const subjects=ids.map(id=>c.turns.find(p=>p.id===id));
  const refs=ids.map((id,i)=>subject(c,id,subjects[i],log,i===0 && selfTarget));
  const from=subjects[0];
  // Before dice are rolled the mode is unknown. Keep the potential support separate
  // from the fingerprint so submission can select just the actual melee targets.
  const flanks=subjects.slice(1).map(to=>participant(from) && participant(to) &&
    (!melee || melee.has(to.id)) && flankSupport(c,from,to));
  const selection=digest(ids);
  return {boundary:head,rules,refs,selection,selfTarget,flanks,
    fingerprint:digest([head,rules,selection,refs.map(p=>p.image)])};
}

export type CardSnapshot=ReturnType<typeof snapshot>;

export function compare(before:CardSnapshot,after:CardSnapshot,pinTargets=false):"expired"|"ready"|"changed" {
  if (before.boundary!==after.boundary || before.rules!==after.rules || before.selection!==after.selection ||
      before.refs.length!==after.refs.length ||
      before.refs.some((p,i)=>p.a!==after.refs[i].a || p.t!==after.refs[i].t || p.live!==after.refs[i].live ||
        pinTargets && p.place!==after.refs[i].place) ||
      before.selfTarget!==after.selfTarget || before.refs[0]?.sourceImage!==after.refs[0]?.sourceImage) return "expired";
  return before.fingerprint===after.fingerprint && before.flanks.every((v,i)=>v===after.flanks[i])?"ready":"changed";
}
