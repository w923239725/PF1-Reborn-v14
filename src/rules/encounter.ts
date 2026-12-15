import { mitigate } from "./mitigation";
import type { Mitigation } from "./mitigation";
import type { Point } from "./movement";

export const conditions = ["prone", "shaken", "sickened", "stunned", "blind", "unconscious"] as const;
export type Condition = typeof conditions[number];
export interface Clock { round: number; turn: number;anchor?:string }
export interface Effect {
  subject: string;
  kind: Condition | "charging";
  start: Clock;
  end: Clock;
}

export function validDie(value: number) {
  return Number.isInteger(value) && value >= 1 && value <= 20;
}

export function active(e: Effect, now: Clock) {
  const before = (a: Clock, b: Clock) => a.round < b.round || (a.round === b.round && a.turn < b.turn);
  return !before(now, e.start) && before(now, e.end);
}

export function swiftRound(clock: Clock, ownerIndex: number) {
  return clock.round + Number(ownerIndex < clock.turn);
}

export function reactionAllowed(kind: "immediate" | "aoo", flat: boolean, disabled: boolean,
                                reflexes: boolean, used: number, allowance: number) {
  if (disabled) return false;
  return kind === "immediate" ? !flat && used === 0 :
    (!flat || reflexes) && used < allowance;
}

export function incapacitated(status: Set<string>) {
  return status.has("stunned") || status.has("unconscious");
}

export function penalty(status: Set<string>) {
  return (status.has("shaken") ? -2 : 0) + (status.has("sickened") ? -2 : 0);
}

export function opposed(a: Point, target: Point, flank: Point, size: number) {
  // The line joining the two centers must cross opposite sides or corners.
  // Reach and line of effect are checked independently for each participant.
  const ax=a.x-target.x,ay=a.y-target.y,bx=flank.x-target.x,by=flank.y-target.y;
  const crosses=(x1:number,y1:number,x2:number,y2:number)=>{
    if (x1*x2>=0 || Math.min(Math.abs(x1),Math.abs(x2))<size) return false;
    return [-size/2,size/2].every(x=>Math.abs(y1+(x-x1)*(y2-y1)/(x2-x1))<=size/2);
  };
  return size>0 && (crosses(ax,ay,bx,by) || crosses(ay,ax,by,bx));
}

export function chargePath(from: Point, target: Point, size: number, speed: number | null) {
  const x = (target.x - from.x) / size;
  const y = (target.y - from.y) / size;
  const cells = Math.max(Math.abs(x), Math.abs(y)) - 1;
  const diagonal = x !== 0 && y !== 0;
  const feet = 5 * (cells + (diagonal ? Math.floor(cells / 2) : 0));
  if (!Number.isInteger(x) || !Number.isInteger(y) || (diagonal && Math.abs(x) !== Math.abs(y)) ||
      !speed || feet < 10 || feet > 2 * speed || cells > 60) return null;
  return { x: from.x, y: from.y, dx: Math.sign(x), dy: Math.sign(y), cells };
}

export interface Tactics {
  space?:string;
  flank: boolean;
  charge: boolean;
  ranged: boolean;
  cover: boolean;
  conceal: number;
  percentile: number;
  index: number;
  attackPenalty: number;
  damagePenalty: number;
  defensePenalty: number;
  targetProne: boolean;
  sourceProne: boolean;
}

export function tacticalModifiers(t: Tactics) {
  if (![0, 20, 50].includes(t.conceal) || !Number.isInteger(t.percentile) || t.percentile < 1 ||
      t.percentile > 100 || !Number.isInteger(t.index) || t.index < 0 || t.index > 3 ||
      (t.charge && t.ranged)) throw new RangeError("Invalid tactics");
  const flank = !t.ranged && t.flank ? 2 : 0;
  const charge = t.charge ? 2 : 0;
  const iterative = -5 * t.index;
  const prone = !t.ranged && t.sourceProne ? -4 : 0;
  const attack = flank + charge + iterative + t.attackPenalty + prone;
  const defense = t.defensePenalty + (t.cover ? 4 : 0) + (t.targetProne ? t.ranged ? 4 : -4 : 0);
  return { attack, defense, missed: t.percentile <= t.conceal };
}

export function heal(hp: number, max: number, amount: number) {
  if (![hp, max, amount].every(Number.isSafeInteger) || max < 1 || amount < 0) throw new RangeError("Invalid healing");
  return hp + Math.min(amount, Math.max(0, max - hp));
}

export interface SpellTarget {
  save: number;
  sr: number;
  penetration: number;
  die: number;
  guard: Mitigation;
}

export function spellDamage(shared: number, level: number, dc: number, t: SpellTarget) {
  if (![shared, level, dc, t.save, t.sr, t.save + t.die, level + t.penetration].every(Number.isSafeInteger) ||
      shared < 0 || level < 1 || dc < 1 || t.sr < 0 || !validDie(t.die) || !validDie(t.penetration)) {
    throw new RangeError("Invalid spell data");
  }
  const resisted = level + t.penetration < t.sr;
  const saved = !resisted && (t.die === 20 || (t.die !== 1 && t.die + t.save >= dc));
  const raw = resisted ? 0 : saved ? Math.floor(shared / 2) : shared;
  return { resisted, saved, raw, loss: mitigate(raw, t.guard, false) };
}
