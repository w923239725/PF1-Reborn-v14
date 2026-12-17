import { character, cn, inventory, type Actor } from "../character/actor";
import { animal, animalStats, companionHP } from "../character/companion";
import { recoveryMax } from "../character/daily";
import { abilities, derive, mod } from "../character/rules";
import { drainedLevels, stature } from "../character/stature";
import { LabError } from "../lab/settlement";
import { timedAbilityBoosts } from "../time/effects";
import { afflictionStatus, damagePenalty, levelCount, recover, snapshot, state, type Injuries, type Vitals } from "./rules";

export function profile(a:Actor,v:Vitals,additionalDrain=0) {
  const s=a.system,hero=s.build?character(a):undefined,link=animal(s),boosts=timedAbilityBoosts(a);
  const companion=link?animalStats(link,stature(a),{},0,boosts):undefined;
  const base=hero?.baseScore??companion?.score??{...s.npcScores};
  if (!hero && !companion) for (const k of abilities) if (base[k]!=null) base[k]+=boosts[k];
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
  if (s.survival.dead) return "dead";
  if (s.hp.value>0 && s.nonlethal<s.hp.value && !levelCount(s) && !drainedLevels(a) &&
      !abilities.some(k=>s.abilityDamage?.[k] || s.abilityDrain?.[k] || s.npcScores?.[k]===0)) return "well";
  return profile(a,snapshot(a)).status;
}
export function sealDeath(a:Actor,before:Vitals,after:Vitals,incoming=0) {
  if (before.survival.dead || profile(a,after,incoming).status==="dead" || profile(a,before).status==="dead")
    after.survival.dead=true;
}
export function restRisk(a:Actor,until:number) {
  const v=snapshot(a),s=v.survival,now=game.time.worldTime,life=profile(a,v).status;
  if (life==="dead" || life==="dying" || v.hp<0 && !s.stable && life!=="diehard") return {at:now,reason:lifeLabel(life)};
  if (s.bleed) return {at:now,reason:cn()?"流血":"Bleeding"};
  const c=game.combat, combat=c?.active && c.started && c.turns.some(p=>p.actor===a)?c.id:"";
  return [...s.saves.map(r=>({at:r.at,reason:cn()?"负向等级豁免":"Negative level save"})),
    ...s.afflictions.flatMap(r=>{
      const status=afflictionStatus(r,{now,combat,round:c?.round??0,turn:""});
      if (status==="expired" || status==="paused" || r.expiresAt!==undefined && r.next>=r.expiresAt && status!=="combat") return [];
      return [{at:r.unit==="round"?now:r.next,reason:r.name}];
    })]
    .filter(r=>r.at<=until).sort((a,b)=>a.at-b.at)[0];
}
export function requireSafeParty(actors:Actor[],until:number) {
  const [first]=actors.flatMap(a=>{
    const risk=restRisk(a,until);
    return risk?[{a,risk}]:[];
  }).sort((a,b)=>a.risk.at-b.risk.at);
  if (!first) return;
  const {a,risk}=first;
  const note=cn()?"请取消勾选该角色，或先分段处理再休息":"Exclude this character or resolve the incident before resting";
  if (typeof ui!=="undefined") ui.notifications.warn(foundry.utils.escapeHTML(`${a.name} · ${risk.at}s · ${risk.reason} · ${note}`));
  throw new LabError("Blocked");
}

export function manualMax(base:Actor["system"],injuries:Partial<Injuries>,drained:number,boost=0) {
  const con=base.npcScores?.con,drain=injuries.abilityDrain?.con??0;
  const loss=damagePenalty(injuries,"con")+(con==null?Math.floor(drain/2)-boost/2:mod(con)-mod(Math.max(0,con+boost-drain)));
  const max=base.masterLink?.kind==="familiar"?base.masterLink.halfHP:base.hp.max;
  return Math.max(1,max-5*(levelCount(injuries)+drained)-loss*(base.creature?.level??base.battle?.level??1));
}

export function healingCap(a:Actor) {
  return a.system.build?recoveryMax(character(a),drainedLevels(a)):a.system.hp.max;
}

// Compare the actual capped maxima, not HD × modifier: every class die has
// its own one-HP floor and a GM override can fix the maximum altogether.
export function syncCon(a:Actor,before:Vitals,after:Vitals,removedDrain=0) {
  const changed=before.abilityDamage.con!==after.abilityDamage.con || before.abilityDrain.con!==after.abilityDrain.con;
  if (!changed && !removedDrain && levelCount(after)>=levelCount(before)) return;
  const s=a.system,bag=s.build && inventory(a),afterDrain=Math.max(0,drainedLevels(a)-removedDrain);
  const maximum=(v:Vitals,combat:number)=>{
    if (s.build && bag) {
      const hero=derive(s.build,{...bag,abilityDamage:v.abilityDamage,abilityDrain:v.abilityDrain,
        negativeLevels:v.negativeLevels},s.rulings?.values);
      return recoveryMax(hero,combat);
    }
    const link=animal(s);
    if (link) {
      const pet=animalStats(link,stature(a),v,levelCount(v),timedAbilityBoosts(a));
      return Math.max(1,companionHP(link.rank,s.rulings,pet.values.hp)-5*combat);
    }
    return manualMax(a.toObject().system,v,combat,timedAbilityBoosts(a).con);
  };
  // Isolate CON from both kinds of drain before applying the final HP floor.
  const zero={temp:0,permanent:0};
  const delta=changed?maximum({...after,negativeLevels:zero},0)-maximum({...before,negativeLevels:zero},0):0;
  const max=maximum(after,afterDrain);
  const target=after.hp+delta+5*removedDrain;
  after.hp=delta<0?Math.min(max,target):target<=max?target:Math.max(Math.min(before.hp,target),max);
  if (delta<0 || after.hp>=0) after.survival.stable=false;
  return max;
}
export function restVitals(a:Actor,hp:number,care=false) {
  const before=snapshot(a),stats=profile(a,before);
  requireSafeParty([a],game.time.worldTime);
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
