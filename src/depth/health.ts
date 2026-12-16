import { character, cn, inventory, type Actor } from "../character/actor";
import { companionHP, wolf } from "../character/companion";
import { abilities, derive, mod } from "../character/rules";
import { drainedLevels, stature } from "../character/stature";
import { LabError } from "../lab/settlement";
import { damagePenalty, levelCount, recover, snapshot, state, type Injuries, type Vitals } from "./rules";

export function profile(a:Actor,v:Vitals,additionalDrain=0) {
  const s=a.system,hero=s.build?character(a):undefined,companion=s.bond?wolf(s.bond.rank,stature(a)):undefined;
  const base=hero?.baseScore??companion?.score??s.npcScores??{};
  const con=base.con==null?null:Math.max(0,base.con-v.abilityDrain.con);
  const hd=hero?.level??companion?.hd??s.creature?.level??s.battle?.level??0;
  const diehard=v.survival.diehard || !!hero?.taken.includes("diehard") ||
    [...a.items??[]].some(i=>i.type==="feat" && i.system.contentId==="diehard" && i.system.enabled!==false);
  const status:ReturnType<typeof state> = hd && levelCount(v)+drainedLevels(a)+additionalDrain>=hd?"dead":state(v,con,hd,diehard,base);
  return {con,hd,diehard,status,modifier:con===null?null:mod(con)-Math.floor(v.abilityDamage.con/2)} as const;
}
export function healthState(a:Actor) {
  const s=a.system;
  if (!s.hp || !s.survival) return s.hp?.value<0?"dying":"well";
  if (s.hp.value>0 && s.nonlethal<s.hp.value && !levelCount(s) && !drainedLevels(a) &&
      !abilities.some(k=>s.abilityDamage?.[k] || s.abilityDrain?.[k] || s.npcScores?.[k]===0)) return "well";
  return profile(a,snapshot(a)).status;
}

export function manualMax(base:Actor["system"],injuries:Partial<Injuries>,drained:number) {
  const con=base.npcScores?.con,drain=injuries.abilityDrain?.con??0;
  const loss=damagePenalty(injuries,"con")+(con==null?Math.floor(drain/2):mod(con)-mod(Math.max(0,con-drain)));
  return Math.max(1,base.hp.max-5*(levelCount(injuries)+drained)-loss*(base.creature?.level??base.battle?.level??1));
}

export function healingCap(a:Actor) {
  const {hp,build}=a.system;
  if (!build) return hp.max;
  const hero=character(a);
  if (hero.restedMax>=hero.values.hp) return hp.max;
  return Math.min(hp.max,Math.max(1,hero.restedMax-5*drainedLevels(a)));
}

// Compare the actual capped maxima, not HD × modifier: every class die has
// its own one-HP floor and a GM override can fix the maximum altogether.
export function syncCon(a:Actor,before:Vitals,after:Vitals,removedDrain=0) {
  const changed=before.abilityDamage.con!==after.abilityDamage.con || before.abilityDrain.con!==after.abilityDrain.con;
  if (!changed && !removedDrain && levelCount(after)>=levelCount(before)) return;
  const s=a.system,bag=s.build && inventory(a),drained=drainedLevels(a);
  const maximum=(v:Vitals,combat:number,capRecovery=false)=>{
    if (s.build && bag) {
      const hero=derive(s.build,{...bag,abilityDamage:v.abilityDamage,abilityDrain:v.abilityDrain,
        negativeLevels:v.negativeLevels},s.rulings?.values);
      const hp=capRecovery?Math.min(hero.values.hp,hero.restedMax):hero.values.hp;
      return Math.max(1,hp-5*combat);
    }
    if (s.bond) {
      const pet=wolf(s.bond.rank,stature(a),v);
      return Math.max(1,companionHP(s.bond.rank,s.rulings,pet.values.hp)-5*combat);
    }
    return manualMax(a.toObject().system,v,combat);
  };
  // Isolate the CON delta at the original drain. Persistent levels have
  // already been refunded; combat grants are refunded exactly once here.
  const delta=changed?maximum({...after,negativeLevels:before.negativeLevels},drained)-maximum(before,drained):0;
  const max=maximum(after,Math.max(0,drained-removedDrain),delta>=0);
  after.hp=Math.min(max,after.hp+delta+5*removedDrain);
  if (delta<0 || after.hp>=0) after.survival.stable=false;
}
export function restVitals(a:Actor,hp:number,care=false) {
  const before=snapshot(a),stats=profile(a,before);
  if (stats.status==="dead") throw new LabError("Blocked");
  const after=structuredClone(before);
  recover(after,hp,stats.hd,care);
  syncCon(a,before,after);
  return after;
}
const labels={well:["正常","Well"],dying:["濒死","Dying"],stable:["稳定","Stable"],dead:["死亡","Dead"],
  diehard:["顽强 · GM 裁决","Diehard · GM ruling"],disabled:["失能","Disabled"],unconscious:["昏迷","Unconscious"]};
export function lifeLabel(value:keyof typeof labels) {return labels[value][cn()?0:1];}
export function highlight(a:Actor,before:Vitals,after:Vitals) {
  const initial=profile(a,before).status,final=profile(a,after).status;
  if (initial!==final && (final==="dying" || final==="dead" || final==="stable")) return lifeLabel(final);
  if (initial==="dying" && after.hp>=0) return lifeLabel("stable");
}
