import { incapacitated, opposed, penalty, reactionAllowed } from "../rules/encounter";
import { acted, after, cycle, reached, started, turnKey } from "./clock";
import type { Switch } from "../rules/loadout";
import type { Clock, Effect, Tactics } from "../rules/encounter";
import { evidence, footprint, meleeReach, rangedAttack, requireLine, spatialLabel, threat, withinReach } from "./space";
import { readTurn } from "../rules/turn";
import type { Turn } from "../rules/turn";
import { scope } from "./authority";
import { LabError } from "./settlement";
import type { Result } from "../lifecycle";
import type { MagicCast } from "../spells/effects";
import type { Use } from "../rules/pools";
import { bonuses, liveGrants } from "../spells/effects";
import { stacked } from "../spells/engine";
import { activeRules } from "../character/actor";
import { conditions } from "../rules/encounter";
import { visibleTimers } from "../time/effects";
import { loadout, selected } from "../rules/loadout";
import { openEvents, publicParticipant } from "./private-events";
import { activeEvents, grapple, unseen, veil } from "./relations";
import { healthState } from "../depth/health";
import type { Vitals } from "../depth/rules";
import { obscurity } from "../defense/state";
import { currentToken } from "./health-write";

export type Combat = foundry.documents.Combat;
export type Actor = foundry.documents.Actor;
export interface Participant extends LabCombatant { actor: Actor; token: LabToken }
export type Command = "strike" | "series" | "rush" | "aoo" | "immediate" | "pulse" | "heal" | "status" | "clear" | "cast" | "check" |
  "stance"|"grapple"|"release"|"ruling"|"delay"|"ready"|"trigger";

export interface Change {
  overrides?:Partial<Record<Exclude<keyof Vitals,"hp">|"timed",unknown>>;
  care?:{before:Vitals;after:Vitals};
  timers?:{before:import("../time/effects").Timed[];after:import("../time/effects").Timed[]};
  previous?:string;
  id: string;
  uuid: string;
  hp: number;
  temp: number;
  inheritHP: boolean;
  inheritTemp: boolean;
}

export interface Event {
  formBatch?:boolean;
  trap?:import("../core/hazard-store").TrapStep;
  binding?:{slot:import("../defense/model").TargetSlot;owner:string;recipient:string;scheme:string};
  images?:{count:number;end:Clock;owner:string};
  imageHits?:string[];
  smites?:string[];
  limb?:boolean;
  card?:{id:string;first:number;count:number;total:number;itemId?:string};
  technique?:import("./capacity").Charge;
  private?:boolean;
  playerEffects?:Pick<import("../spells/engine").Grant,"subject"|"rounds"|"bonuses"|"body"|"condition">[];
  releasedHolds?:string[];
  expiry?:Clock;
  area?:{region:string;level:string;elevation:number};
  window?:{id:string;prior:string};
  held?:string[];
  freed?:string[];
  delayed?:string;
  ranged?:boolean;
  schemeId?:string;
  publicReaction?:boolean;
  defensive?:boolean;
  concentrationLost?:boolean;
  reactionSource?:string;
  spentReaction?:string;
  veil?:{subjects:string[];kind:"invisible"|"greater"|"visible";end?:Clock};
  detect?:{observer:string;subject:string;enabled:boolean};
  reveal?:boolean;
  id: string;
  gm: string;
  source: string;
  kind: Command;
  clock: Clock;
  targets: string[];
  changes: Change[];
  results?: Record<string, Result>;
  magic?: MagicCast;
  uses?: Use[];
  cancel?: string[];
  effect?: Effect;
  removed?: string[];
  slot?: boolean;
  sequence?: number;
  opportunity?: string;
  cycle?:number;
  stance?:{key:Switch;enabled:boolean};
  committedStances?:Switch[];
  order?:import("./sequence").Reorder;
  ready?:string;
  request?:string;
  cost?: { key: string; before: Turn; revision: number;after?:Turn["entries"] };
  summary: string;
  phase: "applying" | "done" | "undoing" | "undone" | "manual";
}

export function participants(c: Combat): Participant[] {
  return c.turns.filter((p): p is Participant => Boolean(p.actor && p.actor.type!=="hazard" && p.actor.type!=="loot" &&
    p.token && currentToken(p.token) && p.token.actor === p.actor &&
    p.token.parent === game.scenes.active && !p.token.hidden && !p.hidden));
}

export function member(c: Combat, id: string) {
  const p = participants(c).find(p => p.id === id);
  if (!p) throw new LabError("StaleTurn");
  return p;
}
export function combatLabel(c:Combat,p:Participant) {
  const same=participants(c).filter(other=>other.id!==p.id && other.token.name===p.token.name);
  if (!same.length) return p.token.name;
  let length=4;
  while (length<p.token.id.length && same.some(other=>other.token.id.slice(-length)===p.token.id.slice(-length))) length++;
  return `${p.token.name} · ${p.token.id.slice(-length)}`;
}
// A GM can record their hidden combatant's own expenditure without making
// that actor selectable as a target or visible to players.
export function actingMember(c:Combat) {
  const current=c.combatant;
  if (!current || !current.actor || !current.token || !currentToken(current.token) ||
      current.token.parent!==game.scenes.active || current.token.actor!==current.actor ||
      !game.user.isGM && (current.hidden || current.token.hidden)) throw new LabError("StaleTurn");
  return {...current,id:current.id,actor:current.actor,token:current.token};
}

export function events(c: Combat): Event[] {
  return openEvents(c);
}

export function pending(c: Combat) {
  const last = undoCandidate(c);
  return last?.phase === "applying" || last?.phase === "undoing";
}

export function undoCandidate(c:Combat) {
  const log=events(c);
  const last=log.at(-1);
  if (last?.phase!=="undone") return last;
  const prior=log.reverse().find(e=>e.phase!=="undone");
  // Once an interrupt's action is reversed, allow undoing its order and reservation.
  return prior?.order || prior?.kind==="ready" || (prior?.card && prior.card.id===last.card?.id) ? prior : undefined;
}

export function history(c: Combat) {
  return activeEvents(c);
}

export function clock(c: Combat): Clock {
  return after(c,0);
}

export function effects(c: Combat, id: string) {
  const past = history(c);
  const removed = new Set(past.flatMap(e => e.removed ?? []));
  return past.filter(e => e.effect?.subject === id && !removed.has(e.id) && !reached(c,e.effect.end));
}

export function statuses(c: Combat, id: string) {
  const set = new Set(effects(c, id).map(e => e.effect!.kind));
  // A committed charge has already used the movement. Its AC penalty survives
  // an abandoned or reversed attack and expires when the charger next starts.
  const round=c.round-Number(!started(c,id));
  if (c.turns.some(p=>p.id===id) && round>=1 &&
      readTurn(c.getFlag(scope,`turns.r${round}.${id}`)).entries.some(e=>e.kind==="charge" && e.committed))
    set.add("charging");
  const grants = liveGrants(c,id);
  for (const grant of grants) if (grant.condition) set.add(grant.condition);
  const a = c.turns.find(p=>p.id===id)?.actor;
  if (a) for (const row of visibleTimers(a)) {
    const condition=conditions.find(k=>row.kind==="condition" && k===row.key);
    if (condition) set.add(condition);
  }
  if (a) for (const r of activeRules(a)) {
    const k = conditions.find(k=>k===r.target);
    if (!k) continue;
    if (r.kind==="grant") set.add(k);
    if (r.kind==="suppress") set.delete(k);
  }
  if (grants.some(g => g.bonuses.some(b => b.stat === "fearImmunity"))) set.delete("shaken");
  if (a && ["dying","stable","dead","unconscious"].includes(healthState(a))) set.add("unconscious");
  return set;
}

export function disabled(c: Combat, p: Participant) {
  return p.defeated || !!p.actor.system.bond?.suspended || !!p.actor.system.masterLink?.suspended || incapacitated(statuses(c, p.id)) ||
    stacked(bonuses(c, p), "dazed") > 0;
}

export function flatFooted(c: Combat, p: Participant) {
  return c.round===1 && !acted(c,p.id);
}

export function opportunities(c: Combat, p: Participant) {
  const index = c.turns.findIndex(t=>t.id===p.id);
  const start = cycle(c,p.id);
  return history(c).filter(e => (e.source === p.id && e.kind === "aoo" || e.spentReaction===p.id) &&
    (e.cycle!==undefined?e.cycle===start:e.clock.round > start || (e.clock.round === start && e.clock.turn >= index)));
}

export function canReact(c: Combat, p: Participant) {
  const b = p.actor.system.battle;
  return b.threatens && !grapple(c,p.id) && selected(p.actor)?.style!=="bow" && !statuses(c, p.id).has("blind") &&
    reactionAllowed("aoo", flatFooted(c, p), disabled(c, p), b.reflexes,
      opportunities(c, p).length, b.reflexes ? b.opportunities : Math.min(1, b.opportunities));
}

export function canFlank(c: Combat, p: Participant) {
  return !!p.actor.system.battle?.threatens && !grapple(c,p.id) && selected(p.actor)?.style!=="bow" && !disabled(c, p) && !statuses(c, p.id).has("blind");
}

// The strike can use a different weapon from the active loadout. The supporting ally is independent of it.
export function flankSupport(c: Combat, from: Participant, to: Participant) {
  const scene=from.token.parent;
  if (!scene.grid || !scene.walls || from.token.disposition*to.token.disposition!==-1 ||
      evidence(from.token,to.token).kind!=="clear") return false;
  const canReach=(profile:ReturnType<typeof meleeReach>)=>!!profile?.reach && withinReach(from.token,to.token,profile);
  if (!canReach(meleeReach(from.token,undefined,from.actor)) &&
      !loadout.safeParse(from.actor.system.loadout).data?.profiles.some(s=>canReach(meleeReach(from.token,s,from.actor)))) return false;
  const a=footprint(from.token),b=footprint(to.token);
  return !!a && !!b && participants(c).some(p=>{
    if (p.id===from.id || p.actor.uuid===from.actor.uuid || p.token.disposition!==from.token.disposition ||
        !publicParticipant(p) || veil(c,p.id) || !canFlank(c,p) || !threat(p.token,to.token)) return false;
    const ally=footprint(p.token);
    return !!ally && opposed(a,b,ally,scene.grid.size);
  });
}

export function flanking(c:Combat,from:Participant,to:Participant) {
  return canFlank(c,from) && threat(from.token,to.token,from.actor) && flankSupport(c,from,to);
}

export function slots(c: Combat, p: Participant) {
  return p.actor.system.battle.slots - events(c).filter(e => e.slot && e.phase !== "undone" && e.source === p.id).length;
}

export function turnState(c: Combat, p: Participant, round = c.round) {
  const key = turnKey(c,p.id,round);
  return { key, state: readTurn(c.getFlag(scope, key)) };
}

export function tactics(c: Combat, from: Participant, to: Participant, percentile: number, index = 0,
                        charge = false): Tactics {
  const source = statuses(c, from.id);
  const target = statuses(c, to.id);
  const line=requireLine(from.token,to.token);
  return {
    flank:flanking(c,from,to), charge, ranged: !charge && rangedAttack(from.token,to.token,selected(from.actor)),
    cover:line==="cover",space:spatialLabel(from.token,to.token),conceal:obscurity(c,from,to,source.has("blind")).conceal,percentile,index,
    attackPenalty: penalty(source), damagePenalty: source.has("sickened") ? -2 : 0,
    defensePenalty: (target.has("charging") ? -2 : 0) +
      (target.has("stunned") ? -2 : 0) + (target.has("blind") ? -2 : 0),
    targetProne: target.has("prone"), sourceProne: source.has("prone")
  };
}
