import { cn } from "../character/actor";
import { checkGM } from "../lab/authority";
import { statuses, type Combat, type Event, type Participant } from "../lab/battle-state";
import { LabError } from "../lab/settlement";
import type { AttackFacts, AttackResult } from "../rules/attack";
import { obscurity, smiteDefense, targetBonuses } from "./state";
import { rollImage } from "./roll";
import { stacked, type Bonus, type Outcome } from "../spells/engine";

export async function authorityDie(faces:number) {
  checkGM();
  const {total}=await new foundry.dice.Roll(`1d${faces}`).evaluate({allowInteractive:false});
  checkGM();
  if (!Number.isSafeInteger(total) || total<1 || total>faces) throw new LabError("InvalidRoll");
  return total;
}
export async function attackDefense(c:Combat,from:Participant,to:Participant,f:AttackFacts,priorStrikes=0) {
  checkGM();
  const {conceal,mirror}=obscurity(c,from,to,statuses(c,from.id).has("blind"));
  if (f.tactics) f.tactics.conceal=conceal;
  const ac=smiteDefense(c,from,to,f.mode);
  if (ac) {
    f.ac+=ac;
    (f.notes??=[]).push(`${cn()?"制裁偏斜":"Smite deflection"} · ${f.mode==="maneuver"?"CMD":"AC"} +${ac}`);
  }
  if (f.mode==="maneuver") return;
  const bonus=targetBonuses(c,from,to);
  if (bonus.notes.length) {
    f.base+=bonus.attack;
    const notes=f.notes??=[];
    notes.push(...bonus.notes);
    if (f.pool) f.pool.profile.flat+=bonus.damage;
    if (bonus.smite) {
      if (f.components) f.components.ignoreDR=true;
      if (f.guard?.type==="physical") f.guard.amount=0;
      if (bonus.first) f.firstSmite={key:bonus.smite,amount:bonus.first};
    }
    if (bonus.bane) {
      if (f.components) f.components.enhancement+=2;
      f.bane=[await authorityDie(6),await authorityDie(6)];
    }
  }
  if (mirror) {
    const rolls:Record<number,number>={};
    // Edited volleys can change which previous shots consumed images. Fix
    // every reachable die once, before a preview or split application.
    for (let n=mirror.count;n>=Math.max(1,mirror.count-priorStrikes);n--) rolls[n]=await authorityDie(n+1);
    f.mirror={...mirror,rolls};
  }
}
export function trackHit(event:Pick<Event,"imageHits"|"smites">,r:AttackResult) {
  if (r.imageHit) (event.imageHits??=[]).push(r.imageHit);
  if (r.smiteHit) (event.smites??=[]).push(r.smiteHit);
}
export function effectAttack(c:Combat,from:Participant,to:Participant,offense:Bonus[]) {
  const bonus=targetBonuses(c,from,to,false);
  const favored=stacked(offense.filter(b=>b.type==="favored"),"damage",{filters:["marked"]});
  return {...bonus,damage:bonus.damage+bonus.first+favored};
}
export function spendFirst(event:Event,bonus:ReturnType<typeof effectAttack>|undefined,out:Outcome,notes:string[]) {
  if (!bonus?.first || !out.hit || out.resisted || !out.damage.some(d=>d.type!=="drain" && d.amount>0)) return;
  (event.smites??=[]).push(bonus.smite);
  notes.push(`${cn()?"制裁首击":"First smite hit"} +${bonus.first}`);
  return bonus.smite;
}
export async function intercept(c:Combat,from:Participant,to:Participant,hit:boolean,margin:number,missed:boolean,attackDie:number) {
  const {mirror}=obscurity(c,from,to,statuses(c,from.id).has("blind"));
  if (!mirror || missed) return;
  const die=hit?await authorityDie(mirror.count+1):undefined;
  if (rollImage(hit,margin,mirror.count,die,attackDie)) return mirror.key;
}
