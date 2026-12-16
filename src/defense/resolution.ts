import { cn } from "../character/actor";
import { checkGM } from "../lab/authority";
import { statuses, type Combat, type Event, type Participant } from "../lab/battle-state";
import { LabError } from "../lab/settlement";
import type { AttackFacts, AttackResult } from "../rules/attack";
import { obscurity, smiteDefense, targetBonuses } from "./state";
import { rollImage } from "./roll";
import { physicalDR } from "../rules/components";
import { guards } from "./guards";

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
  if (f.mode==="maneuver") return;
  const bonus=targetBonuses(c,from,to),ac=smiteDefense(c,from,to);
  if (bonus.notes.length || ac) {
    f.base+=bonus.attack;f.ac+=ac;
    const notes=f.notes??=[];
    notes.push(...bonus.notes);
    if (ac) notes.push(`${cn()?"制裁偏斜":"Smite deflection"} · AC +${ac}`);
    if (f.pool) f.pool.profile.flat+=bonus.damage;
    if (bonus.smite) {
      if (f.components) f.components.ignoreDR=true;
      if (f.guard?.type==="physical") f.guard.amount=0;
      if (bonus.first) f.firstSmite={key:bonus.smite,amount:bonus.first};
    }
    if (bonus.bane) {
      if (f.components) f.components.enhancement+=2;
      if (!bonus.smite && f.guard?.type==="physical") {
        f.guard.amount=physicalDR(to.actor.system.dr,guards(to.actor).dr,undefined,(from.actor.system.magic?.enhancement??0)+2).amount;
      }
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
export async function intercept(c:Combat,from:Participant,to:Participant,hit:boolean,margin:number,missed:boolean) {
  const {mirror}=obscurity(c,from,to,statuses(c,from.id).has("blind"));
  if (!mirror || missed) return;
  const die=hit?await authorityDie(mirror.count+1):undefined;
  if (rollImage(hit,margin,mirror.count,die)) return mirror.key;
}
