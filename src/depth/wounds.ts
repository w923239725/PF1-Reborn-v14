import type { Actor } from "../character/actor";
import { mod, type Derived } from "../character/rules";

export function woundLevel(value:number,temp:number,max:number) {
  return Math.max(0,Math.min(3,4-Math.ceil((value+temp)*4/max)));
}

export function woundMode(a:Actor) {
  if (a.type!=="character" && a.type!=="npc") return 0;
  const key=a.type==="npc"?"woundsNPC":"woundsPC";
  if (typeof game==="undefined" || !game.settings?.settings?.has(`pf1-reborn.${key}`)) return 0;
  const mode=game.settings.get("pf1-reborn",key);
  return mode==="standard"?1:mode==="double"?2:0;
}

export function wounds(a:Actor,max=a.system.hp?.max) {
  const {hp,woundOverride:override,woundMod:mod=0}=a.system;
  const multiplier=woundMode(a);
  const level=override>=0?override:hp && max>0?woundLevel(hp.value,hp.temp,max):0;
  return {level,multiplier,penalty:multiplier?Math.max(0,level*multiplier+mod):0};
}

export function injuredCL(cl:number,penalty=0) {
  return cl>0?Math.max(1,cl-penalty):cl;
}

export function adjustHero(d:Derived,woundPenalty:number) {
  if (woundPenalty) {
    for (const key of ["ac","touch","flat","flatTouch","attack","cmb","cmd","fort","ref","will","initiative"] as const)
      d.values[key]-=woundPenalty;
    for (const skill of d.ranks) skill.total-=woundPenalty;
  }
  return Object.assign(d,{woundPenalty});
}

export function finishDefense(a:Actor,hero?:Derived,petDex?:number) {
  const s=a.system,d=s.defenses;
  if (!d) return;
  const loss=hero?0:wounds(a).penalty;
  if (loss) {
    s.ac-=loss;
    s.initiative-=loss;
    s.attack.base-=loss;
    if (s.attack.cmb!=null) s.attack.cmb-=loss;
    for (const k of ["touch","flat","flatTouch","maneuver"] as const) if (d[k]!=null) d[k]-=loss;
    for (const k of ["fort","ref","will"] as const) if (s.battle[k]!=null) s.battle[k]-=loss;
  }
  // CMD uses uncapped Dexterity. Losing an AC bonus capped by armor is not equivalent.
  if (d.maneuver!=null) {
    const dex=hero?.score.dex??petDex;
    const lost=dex!=null?Math.max(0,mod(dex))+Number(!!hero?.taken.includes("dodge")):
      d.flat!=null?Math.max(0,s.ac-d.flat):null;
    d.flatManeuver=lost===null?null:d.maneuver-lost;
  }
}
