import { character, cn, type Actor } from "../character/actor";
import { wolf } from "../character/companion";
import { mod } from "../character/rules";
import { drainedLevels } from "../character/stature";
import { levelCount, snapshot, state, type Vitals } from "./rules";

export function profile(a:Actor,v:Vitals) {
  const s=a.system,hero=s.build?character(a):undefined,companion=s.bond?wolf(s.bond.rank):undefined;
  const base=hero?hero.score.con+(s.abilityDrain?.con??0):companion?.score.con??s.npcScores?.con;
  const con=base==null?null:Math.max(0,base-v.abilityDrain.con);
  const hd=hero?.level??companion?.hd??s.creature?.level??s.battle?.level??0;
  const diehard=v.survival.diehard || !!hero?.taken.includes("diehard") ||
    [...a.items??[]].some(i=>i.type==="feat" && i.system.contentId==="diehard" && i.system.enabled!==false);
  const status:ReturnType<typeof state> = hd && levelCount(v)+drainedLevels(a)>=hd?"dead":state(v,con,hd,diehard);
  return {con,hd,diehard,status,modifier:con===null?null:mod(con)-Math.floor(v.abilityDamage.con/2)} as const;
}
export function healthState(a:Actor) {
  const s=a.system;
  if (!s.hp || !s.survival) return s.hp?.value<0?"dying":"well";
  if (s.hp.value>0 && s.nonlethal<s.hp.value && !levelCount(s) && !drainedLevels(a) &&
      !s.abilityDamage?.con && !s.abilityDrain?.con) return "well";
  return profile(a,snapshot(a)).status;
}
const labels={well:["正常","Well"],dying:["濒死","Dying"],stable:["稳定","Stable"],dead:["死亡","Dead"],
  diehard:["顽强 · GM 裁决","Diehard · GM ruling"],disabled:["失能","Disabled"],unconscious:["昏迷","Unconscious"]};
export function lifeLabel(value:keyof typeof labels) {return labels[value][cn()?0:1];}
export function highlight(a:Actor,before:Vitals,after:Vitals) {
  const initial=profile(a,before).status,final=profile(a,after).status;
  if (initial!==final && (final==="dying" || final==="dead" || final==="stable")) return lifeLabel(final);
  if (initial==="dying" && after.hp>=0) return lifeLabel("stable");
}
