import { mitigate } from "./mitigation";
import type { Mitigation } from "./mitigation";
import type { Point } from "./movement";
import { separation, threatens, type Body } from "./geometry";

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
  const body=(p:Point) => {
    const {width=1,height=1}=p as Partial<Body>;
    return {...p,width,height};
  };
  const [from,to,ally]=[a,target,flank].map(body);
  if (!Number.isFinite(size) || size<=0 || [from,to,ally].some(p=>!Number.isFinite(separation(p,p,size)) ||
      p.width*p.height>256)) return false;
  const center=(p:Body)=>({x:p.x+p.width*size/2,y:p.y+p.height*size/2});
  const t=center(to);
  const crosses=(u:Point,v:Point)=>{
    const ax=u.x-t.x,ay=u.y-t.y,bx=v.x-t.x,by=v.y-t.y;
    return borders(ax,ay,bx,by,to.width*size/2,to.height*size/2) ||
      borders(ay,ax,by,bx,to.height*size/2,to.width*size/2);
  };
  const cells=(p:Body)=>Array.from({length:p.width*p.height},(_,i)=>({
    x:p.x+(i%p.width+0.5)*size,y:p.y+(Math.floor(i/p.width)+0.5)*size
  }));
  const gaps=[separation(from,to,size),separation(ally,to,size)];
  return gaps.every(n=>Number.isFinite(n) && n>0) &&
    cells(from).some(u=>cells(ally).some(v=>crosses(u,v)));
}

function borders(x1:number,y1:number,x2:number,y2:number,halfX:number,halfY:number) {
  if (x1*x2>=0 || Math.min(Math.abs(x1),Math.abs(x2))<halfX) return false;
  return [-halfX,halfX].every(x=>Math.abs(y1+(x-x1)*(y2-y1)/(x2-x1))<=halfY);
}

export interface MeleeReach {reach:number;minimum:number}

export function chargeStop(from:Body,target:Body,size:number,speed:number|null,{reach,minimum}:MeleeReach) {
  if (!speed || !Number.isSafeInteger(speed) || speed<0 || !Number.isFinite(separation(from,target,size)) ||
      ![5,10,15,20,30].includes(reach) || !Number.isSafeInteger(minimum) || minimum<0 || minimum>reach ||
      from.width*from.height>256 || target.width*target.height>256 ||
      separation(from,target,size)===0 || threatens(from,target,size,reach,minimum)) return null;
  const feet=(x:number,y:number)=>5*(Math.max(Math.abs(x),Math.abs(y))+Math.floor(Math.min(Math.abs(x),Math.abs(y))/2));
  const tx=(target.x-from.x)/size,ty=(target.y-from.y)/size,margin=reach/5;
  const cap=Math.min(60,Math.floor(speed*2/5));
  let closest=Infinity, routes:Point[]=[];
  // Measure the nearest attack space before inspecting walls or occupants, never route around a blocked landing.
  for (let x=Math.max(-cap,Math.round(tx)-from.width+1-margin);x<=Math.min(cap,Math.round(tx)+target.width-1+margin);x++) {
    for (let y=Math.max(-cap,Math.round(ty)-from.height+1-margin);y<=Math.min(cap,Math.round(ty)+target.height-1+margin);y++) {
      const length=feet(x,y);
      if (length>closest || length>speed*2) continue;
      const end={...from,x:from.x+x*size,y:from.y+y*size};
      if (separation(end,target,size)===0 || !threatens(end,target,size,reach,minimum)) continue;
      if (length<closest) {closest=length;routes=[];}
      const cells=Math.max(Math.abs(x),Math.abs(y));
      if (cells<2 || x && y && Math.abs(x)!==Math.abs(y)) continue;
      const prev={...end,x:end.x-Math.sign(x)*size,y:end.y-Math.sign(y)*size};
      // A reach weapon cannot charge by backing out of its minimum range.
      if (separation(end,target,size)>=separation(prev,target,size)) continue;
      routes.push({x,y});
    }
  }
  if (routes.length!==1) return null;
  const [{x,y}]=routes;
  return {x:from.x,y:from.y,dx:Math.sign(x),dy:Math.sign(y),cells:Math.max(Math.abs(x),Math.abs(y))};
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
