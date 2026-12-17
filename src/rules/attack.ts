import { energyAmount, mitigate } from "./mitigation";
import { rollImage } from "../defense/roll";
import type { Mitigation } from "./mitigation";
import { tacticalModifiers, validDie } from "./encounter";
export { validDie };
import type { Tactics } from "./encounter";
import { afterTemporary, consume } from "./pools";
import type { Use } from "./pools";
import { reduceHit, type Components } from "./components";
import type { Scheme } from "./loadout";

export const modes = ["normal", "touch", "flat", "flatTouch", "maneuver"] as const;
export type AttackMode = typeof modes[number];

export interface DamageProfile {
  ranged?:boolean;
  effectiveSteps?:number;
  parts?:Scheme["parts"];
  count: number;
  faces: number;
  flat: number;
  extraD6: number;
  threshold: number;
  multiplier: number;
}

export interface AttackPool {
  components?:number[][];
  profile: DamageProfile;
  confirmation: number;
  groups: number[][];
  extra: number[];
}

export interface AttackFacts {
  mirror?:{key:string;count:number;rolls:Record<number,number>};
  firstSmite?:{key:string;amount:number};
  bane?:[number,number];
  heldManeuver?:boolean;
  criticalImmune?:boolean;
  lostDex?:boolean;
  components?:Components;
  notes?:string[];
  space?:string;
  barrier?: Use;
  temporary?: Use[];
  sheetTemp?: number;
  guidance?: Use;
  guidanceBonus?:number;
  percentile?: number;
  tactics?: Tactics;
  mode?: AttackMode;
  pool?: AttackPool;
  guard?: Mitigation;
  die: number;
  base: number;
  ac: number;
  morale: number;
  markedMorale: number;
  marked: boolean;
}

export interface Ruling {
  grappleCheck?:boolean;
  precisionImmune?:boolean;
  criticalImmune?:boolean;
  tactics?: Tactics;
  die: number;
  adjustment: number;
  confirmation?: number;
  damage: number | null;
}

export type Reason = "applied" | "suppressed" | "otherTarget" | "inactive";

function inRange(value: number, min: number, max: number) {
  return Number.isSafeInteger(value) && value >= min && value <= max;
}

export function validProfile(p: DamageProfile) {
  return inRange(p.count, 0, 16) && inRange(p.faces, p.count===1?1:2, 100) && inRange(p.extraD6, 0, 10) &&
    inRange(p.threshold, 2, 20) && inRange(p.multiplier, 2, 4) && inRange(p.flat, -10000, 10000);
}

function checkedSum(...values: number[]) {
  return values.reduce((total, value) => {
    const sum = total + value;
    if (!Number.isSafeInteger(sum)) throw new RangeError("Invalid attack total");
    return sum;
  }, 0);
}

function check(die: number, base: number, bonus: number, adjustment: number, defense: number) {
  const total = checkedSum(die, base, bonus, adjustment);
  return { total, hit: die === 20 || (die !== 1 && total >= defense) };
}

function validatePool({ profile: p, confirmation, groups, extra }: AttackPool) {
  if (!validProfile(p) || !validDie(confirmation) ||
      groups.length !== (p.count ? p.multiplier : 0) ||
      groups.some(group => group.length !== p.count || group.some(v => !inRange(v, 1, p.faces))) ||
      extra.length !== (p.count ? p.extraD6 : 0) || extra.some(v => !inRange(v, 1, 6))) {
    throw new RangeError("Invalid attack rolls");
  }
}

// This first slice handles two positive morale sources, not penalties or other bonus types.
export function resolveAttack(facts: AttackFacts, ruling: Ruling) {
  const { die: rolled, ac, morale, markedMorale, marked, pool, mode = "normal" } = facts;
  const exempt=mode==="maneuver" && facts.heldManeuver && ruling.grappleCheck;
  const base=exempt?checkedSum(facts.base,2):facts.base;
  const { die, adjustment, damage } = ruling;
  if (!validDie(rolled) || !validDie(die) || typeof marked !== "boolean" ||
      !modes.includes(mode) || ![base, ac, morale, markedMorale, adjustment].every(Number.isSafeInteger) ||
      morale < 0 || markedMorale < 0 || (damage !== null && (!Number.isSafeInteger(damage) || damage < 0)) ||
      (ruling.confirmation !== undefined && !validDie(ruling.confirmation))) throw new RangeError("Invalid attack input");
  if (pool) validatePool(pool);
  if (facts.bane && (facts.bane.length!==2 || facts.bane.some(v=>!inRange(v,1,6)))) throw new RangeError("Invalid bane dice");

  const useMark = marked && markedMorale > morale;
  const bonus = useMark ? markedMorale : morale;
  const tactics = ruling.tactics ?? facts.tactics;
  const mods = tactics ? tacticalModifiers(tactics) : { attack: 0, defense: 0, missed: false };
  const effectiveAC = checkedSum(ac, mods.defense);
  const adjusted = checkedSum(adjustment, mods.attack);
  const primary = check(die, base, bonus, adjusted, effectiveAC);
  const total = primary.total;
  const mirror=facts.mirror;
  const imageHit=mirror && !mods.missed && rollImage(primary.hit,total-effectiveAC,mirror.count,mirror.rolls[mirror.count],die)?mirror.key:undefined;
  const hit = primary.hit && !mods.missed && !imageHit;
  const damagingHit = hit && mode !== "maneuver";
  const confirmationDie = ruling.confirmation ?? pool?.confirmation;
  const confirmation = damagingHit && pool && die >= pool.profile.threshold && confirmationDie !== undefined
    ? { rolled: pool.confirmation, die: confirmationDie, ...check(confirmationDie, base, bonus, adjusted, effectiveAC) }
    : null;
  const criticalImmune=ruling.criticalImmune??facts.criticalImmune;
  const confirmed=!!confirmation?.hit;
  if (criticalImmune && confirmation) confirmation.hit=false;
  const multiplier = confirmation?.hit && pool ? pool.profile.multiplier : 1;
  // Repeat the base roll and its modifier, not the first roll's result or the extra dice.
  const parts = damagingHit && pool?.profile.count ? {
    groups: pool.groups.slice(0, multiplier), flat: pool.profile.flat + (tactics?.damagePenalty ?? 0)+(facts.firstSmite?.amount??0),
    extra:facts.bane?pool.extra.concat(facts.bane):pool.extra
  } : null;
  const raw = parts ? checkedSum(...parts.groups.flat(), parts.flat * multiplier, ...parts.extra) : null;
  const minimum = raw !== null && raw < 1;
  const touch = mode === "touch" || mode === "flatTouch";
  const uses: Use[] = [];
  if (facts.guidance) uses.push({ ...facts.guidance, amount: 1 });
  const mixed=raw!==null && facts.components && pool
    ? reduceHit(raw,pool.components??[],{...facts.components,precisionImmune:ruling.precisionImmune??facts.components.precisionImmune},uses,damage!==null,touch) : undefined;
  const beforeMitigation=mixed?mixed.physical+mixed.energy.reduce((n,r)=>n+r.raw,0):minimum?1:raw??0;
  const adjustedAmount=facts.guard && facts.guard.type!=="physical"?energyAmount(beforeMitigation,facts.guard):beforeMitigation;
  const exposed = mixed || facts.guard?.immune || damage !== null ? adjustedAmount : consume(uses,facts.barrier,adjustedAmount);
  const net = mixed?.total??(facts.guard ? mitigate(exposed, {...facts.guard,vulnerable:false}, touch) : exposed);
  const minimumNonlethal = damage===null && minimum && (mixed?mixed.physical===0 && mixed.total===0 &&
    (mixed.bypass || facts.components?.dr===0 && !mixed.checks?.some(r=>!r.bypass && r.amount)):net>0);
  const automatic = mixed?net:minimum?0:net;
  const override = damagingHit ? damage : null;
  const loss = afterTemporary(uses,facts.temporary ?? [],facts.sheetTemp ?? 0,override ?? automatic);
  const generalReason: Reason = !morale ? "inactive" : useMark ? "suppressed" : "applied";
  const markedReason: Reason = !markedMorale ? "inactive" : !marked ? "otherTarget" :
    useMark ? "applied" : "suppressed";
  // Keep target AC and HP out of the shared breakdown.
  return {
    rolled, die, base, morale, markedMorale, generalReason, markedReason, bonus,
    ...(imageHit && {imageHit}),...(damagingHit && facts.firstSmite && {smiteHit:facts.firstSmite.key}),
    ...(mirror && !mods.missed && primary.hit && {imageRoll:{faces:mirror.count+1,die:mirror.rolls[mirror.count]}}),
    ...(exempt && {grappleCheck:true}),
    adjustment, total, hit, mode, confirmation, parts, minimumNonlethal,
    ...(criticalImmune && confirmation && {criticalImmune:true,confirmed}),
    ...(mixed && {mixed}),...(facts.notes?.length && {notes:facts.notes}),
    ...(tactics && { tactics, mods, concealed: primary.hit && mods.missed }),
    damageType: facts.guard?.type ?? null, beforeMitigation, automatic, override, loss, uses
  };
}

export type AttackResult = ReturnType<typeof resolveAttack>;
