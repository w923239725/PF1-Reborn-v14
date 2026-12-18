import { character, cn, inventory, invalidateHealth, type Actor } from "../character/actor";
import { animal, animalStats, companionHP } from "../character/companion";
import { dailyReset, manualHD, recoveryMax } from "../character/daily";
import { abilities, derive, mod } from "../character/rules";
import { drainedLevels, stature } from "../character/stature";
import { LabError } from "../lab/settlement";
import { conTimer, timedAbilityBoosts, timerAbilityBonus, timerBoosts, timers, type Timed } from "../time/effects";
import { afflictionStatus, applyHealing, damagePenalty, levelCount, recover, snapshot, state, type Injuries, type Vitals } from "./rules";

const needsHD=(a:Actor)=>a.type==="character" && !a.system.build && !animal(a.system) && manualHD(a.system)===null;
export const verifyHDLabel=()=>cn()?"须由 GM 核实生命骰（HD）":"GM must verify Hit Dice (HD)";
export function requireManualHD(a:Actor) {
  if (!needsHD(a)) return;
  if (typeof ui!=="undefined") ui.notifications.warn(foundry.utils.escapeHTML(`${a.name} · ${verifyHDLabel()}`));
  throw new LabError("Manual");
}

export function profile(a:Actor,v:Vitals,additionalDrain=0,projectedBoosts?:ReturnType<typeof timerBoosts>) {
  if (additionalDrain>0) requireManualHD(a);
  const s=a.system,link=animal(s),boosts=projectedBoosts??timedAbilityBoosts(a);
  const hero=!s.build?undefined:projectedBoosts?
    derive(s.build,{...inventory(a),boosts},s.rulings?.values):character(a);
  const companion=link?animalStats(link,stature(a),{},0,boosts):undefined;
  const base=hero?.baseScore??companion?.score??{...s.npcScores};
  if (!hero && !companion) for (const k of abilities) if (base[k]!=null) base[k]+=boosts[k];
  const con=base.con==null?null:Math.max(0,base.con-v.abilityDrain.con);
  const hd=hero?.level??companion?.hd??(a.type==="character"?manualHD(s)??0:s.creature?.level??s.battle?.level??0);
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
  if (levelCount(after)>levelCount(before)) requireManualHD(a);
  if (before.survival.dead || profile(a,after,incoming).status==="dead" || profile(a,before).status==="dead")
    after.survival.dead=true;
}
function unsafeRest(v:Vitals,life:ReturnType<typeof profile>["status"]) {
  return life==="dead" || life==="dying" || v.hp<0 && !v.survival.stable && life!=="diehard";
}
export function restRisk(a:Actor,until:number) {
  const v=snapshot(a),now=game.time.worldTime,life=profile(a,v).status;
  if (unsafeRest(v,life)) return {at:now,reason:lifeLabel(life)};
  if (v.survival.bleed) return {at:now,reason:cn()?"流血":"Bleeding"};
  return scheduledRisk(a,v,until);
}
function scheduledRisk(a:Actor,v:Vitals,until:number,after=-Infinity) {
  const s=v.survival,now=game.time.worldTime;
  const entries=timers(a);
  const times=new Set(entries.filter(t=>timerAbilityBonus(t) && t.end>after && t.end<=until).map(t=>Math.max(now,t.end)));
  const risks:{at:number;reason:string}[]=[];
  for (const at of [...times].sort((a,b)=>a-b)) {
    // Each projection starts from the same HP so a previous CON expiry is never debited twice.
    const projected=structuredClone(v),remaining=entries.filter(t=>t.end>at);
    syncTimerCon(a,projected,remaining);
    const status=profile(a,projected,0,timerBoosts(remaining)).status;
    if (unsafeRest(projected,status)) {
      risks.push({at,reason:lifeLabel(status)});
      break;
    }
  }
  const c=game.combat, combat=c?.active && c.started && c.turns.some(p=>p.actor===a)?c.id:"";
  return [...risks,...s.saves.map(r=>({at:r.at,reason:cn()?"负向等级豁免":"Negative level save"})),
    ...s.afflictions.flatMap(r=>{
      const status=afflictionStatus(r,{now,combat,round:c?.round??0,turn:""});
      if (status==="expired" || status==="paused" || r.expiresAt!==undefined && r.next>=r.expiresAt && status!=="combat") return [];
      // A pending save can still be lost when the affliction expires during this skip.
      if (status==="due" && r.unit!=="round" && r.next<=after && r.expiresAt!==undefined)
        return [{at:r.expiresAt,reason:r.name}];
      return [{at:r.unit==="round"?now:r.next,reason:r.name}];
    })]
    .filter(r=>r.at>after && r.at<=until).sort((a,b)=>a.at-b.at)[0];
}
function* clockActors() {
  yield* game.actors;
  const scenes=new Set(Array.from(game.scenes??[]));
  if (game.scenes?.active) scenes.add(game.scenes.active);
  for (const scene of scenes) for (const token of scene.tokens) {
    if (token.actorLink) continue;
    const actor=token.actor;
    if (actor?.isToken) yield actor;
  }
}
export function requireSafeSkip(from:number,to:number) {
  const seen=new Set<string>();
  for (const a of clockActors()) {
    if (!["character","npc"].includes(a.type) || seen.has(a.uuid)) continue;
    seen.add(a.uuid);
    const s=a.system.survival;
    if ((!s?.saves.length && !s?.afflictions.length && !a.system.timed?.entries.length) || healthState(a)==="dead") continue;
    const risk=scheduledRisk(a,snapshot(a),to,from);
    if (!risk) continue;
    const hint=cn()?"请切到严格模式分段推进，或先处理该节点。":"Use strict mode to advance in stages, or resolve the event first.";
    ui.notifications.warn(foundry.utils.escapeHTML(`${a.name} · ${risk.at}s · ${risk.reason} · ${hint}`));
    throw new LabError("Blocked");
  }
}
export function requireSettledAbilities(a:Actor,until:number) {
  if (!timers(a).some(t=>t.end<=until && timerAbilityBonus(t))) return;
  const note=cn()?"有属性增益已到期或将在休息期间到期。请在世界时间面板勾选「结算到期效果」并休息。":
    "An ability bonus has expired or expires during rest. Rest with effects settlement in the world clock.";
  ui.notifications.warn(foundry.utils.escapeHTML(`${a.name} · ${note}`));
  throw new LabError("Blocked");
}
export function requireSafeParty(actors:Actor[],until:number,participating=true) {
  const [first]=actors.flatMap(a=>{
    const risk=needsHD(a)?{at:game.time.worldTime,reason:verifyHDLabel()}:restRisk(a,until);
    return risk?[{a,risk}]:[];
  }).sort((a,b)=>a.risk.at-b.risk.at);
  if (!first) return;
  const {a,risk}=first;
  const note=participating?
    (cn()?"请取消勾选该角色，或先分段处理再休息":"Exclude this character or resolve the incident before resting"):
    (cn()?"未参营角色也会结算到期效果，请先分段处理":"This character is not resting but effects expire. Resolve the incident first");
  if (typeof ui!=="undefined") ui.notifications.warn(foundry.utils.escapeHTML(`${a.name} · ${risk.at}s · ${risk.reason} · ${note}`));
  throw new LabError("Blocked");
}

export function manualMax(base:Actor["system"],injuries:Partial<Injuries>,drained:number,boost=0,type?:Actor["type"]) {
  const con=base.npcScores?.con,drain=injuries.abilityDrain?.con??0;
  const loss=damagePenalty(injuries,"con")+(con==null?Math.floor(drain/2)-boost/2:mod(con)-mod(Math.max(0,con+boost-drain)));
  const max=base.masterLink?.kind==="familiar"?base.masterLink.halfHP:base.hp.max;
  const hd=type==="character"?manualHD(base)??0:base.creature?.level??base.battle?.level??1;
  return Math.max(1,max-5*(levelCount(injuries)+drained)-loss*hd);
}

export function healingCap(a:Actor) {
  return a.system.build?recoveryMax(character(a),drainedLevels(a)):a.system.hp.max;
}

export function projectHeal(a:Actor,before:Vitals,current:Timed[],amount:number,max:number) {
  const v=structuredClone(before);
  const kept=current.filter(t=>t.kind!=="condition" || !["blind","sickened","stunned"].includes(t.key));
  const damage=abilities.filter(k=>v.abilityDamage[k]);
  for (const key of damage) v.abilityDamage[key]=0;
  v.survival.afflictions=[];
  applyHealing(v,amount,syncCon(a,before,v)??max);
  return {v,kept,damage};
}

// Compare capped maxima, not HD × modifier: each class die has a one-HP floor.
function limits(a:Actor,v:Vitals,combat:number,boosts:ReturnType<typeof timerBoosts>) {
  const s=a.system;
  if (s.build) {
    const hero=derive(s.build,{...inventory(a),boosts,abilityDamage:v.abilityDamage,abilityDrain:v.abilityDrain,
      negativeLevels:v.negativeLevels},s.rulings?.values);
    return {max:recoveryMax(hero,combat),con:hero.score.con};
  }
  const link=animal(s);
  if (link) {
    const pet=animalStats(link,stature(a),v,levelCount(v),boosts);
    return {max:Math.max(1,companionHP(link.rank,s.rulings,pet.values.hp)-5*combat),con:pet.score.con};
  }
  const base=a.toObject().system;
  return {max:manualMax(base,v,combat,boosts.con,a.type),
    con:base.npcScores?.con==null?null:Math.max(0,base.npcScores.con+boosts.con-v.abilityDrain.con)};
}
export function syncCon(a:Actor,before:Vitals,after:Vitals,removedDrain=0,boosts=timedAbilityBoosts(a)) {
  const changed=before.abilityDamage.con!==after.abilityDamage.con || before.abilityDrain.con!==after.abilityDrain.con;
  if (!changed && !removedDrain && levelCount(after)>=levelCount(before)) return;
  const afterDrain=Math.max(0,drainedLevels(a)-removedDrain);
  const maximum=(v:Vitals,combat:number)=>limits(a,v,combat,boosts).max;
  // Isolate CON from both kinds of drain before applying the final HP floor.
  const zero={temp:0,permanent:0};
  const delta=changed?maximum({...after,negativeLevels:zero},0)-maximum({...before,negativeLevels:zero},0):0;
  const max=maximum(after,afterDrain);
  const target=after.hp+delta+5*removedDrain;
  after.hp=delta<0?Math.min(max,target):target<=max?target:Math.max(Math.min(before.hp,target),max);
  if (delta<0 || after.hp>=0) after.survival.stable=false;
  return max;
}

// Overlapping casts share the first award, even if its own timer ends first.
export function linkConHP(a:Actor,row:Timed,prior:readonly Timed[]):Timed {
  if (!conTimer(row)) return row;
  requireManualHD(a);
  const existing=prior.find(conTimer);
  if (existing) return existing.conHP===undefined?row:{...row,conHP:existing.conHP};
  const v=snapshot(a),hp=v.hp;
  syncTimerCon(a,v,[...prior,row]);
  return {...row,conHP:Math.max(0,v.hp-hp)};
}

// Numeric awards survive equipment/ruling changes. True is the 1.4.45 marker;
// earlier saves without a marker only received a higher ceiling.
export function syncTimerCon(a:Actor,v:Vitals,entries:readonly Timed[]) {
  const from=timedAbilityBoosts(a),to=timerBoosts(entries);
  if (from.con===to.con) return;
  const award=timers(a).find(conTimer)?.conHP;
  if (to.con>from.con || award===true) requireManualHD(a);
  const combat=drainedLevels(a),before=limits(a,v,combat,from),after=limits(a,v,combat,to);
  const dead=profile(a,v).status==="dead";
  const shift=!from.con || award===true?after.max-before.max:-(award??0);
  if (dead && to.con>from.con) throw new LabError("Blocked");
  const hp=v.hp;
  v.hp=Math.min(after.max,hp+shift);
  if (hp>=0 || v.hp>=0) v.survival.stable=false;
  if (dead || after.con!==null && (after.con<=v.abilityDamage.con || v.hp<=-after.con)) {
    v.survival.dead=true;
    v.survival.stable=false;
  }
}

export function timerUpdate(a:Actor,entries:Timed[],restoreStableHP?:number) {
  const patch:Record<string,unknown>={"system.timed.entries":entries};
  if (timerBoosts(entries).con===timedAbilityBoosts(a).con) return {patch,verified:()=>true};
  const next=snapshot(a);
  syncTimerCon(a,next,entries);
  const award=entries.find(conTimer)?.conHP;
  if (typeof award==="number" && award!==Math.max(0,next.hp-a.system.hp.value)) throw new LabError("Conflict");
  if (next.hp===restoreStableHP && next.hp<0 && !next.survival.dead) next.survival.stable=true;
  Object.assign(patch,invalidateHealth,{"system.hp.value":next.hp,"system.survival.stable":next.survival.stable});
  if (next.survival.dead) patch["system.survival.dead"]=true;
  return {patch,verified:(current:Actor)=>current.system.hp.value===next.hp &&
    current.system.survival.stable===next.survival.stable && current.system.survival.dead===next.survival.dead};
}
type ManualReset={end:number;last:number|null;slots:Actor["system"]["spellSlots"];pools:Actor["system"]["extensions"]["pools"]};
export function restAfterExpiry(a:Actor,remaining:Timed[],care:boolean,manual?:ManualReset) {
  requireManualHD(a);
  const before=snapshot(a),boosts=timerBoosts(remaining);
  syncTimerCon(a,before,remaining);
  const {hd,status}=profile(a,before,0,boosts);
  if (unsafeRest(before,status)) throw new LabError("Blocked");
  const cap=limits(a,before,drainedLevels(a),boosts).max;
  const reset=manual && dailyReset(manual.end,manual.last,before.hp,{manualHD:manualHD(a.system),max:cap,care},
    manual.slots,manual);
  const natural=reset?.hp??Math.min(cap,before.hp+hd*(care?2:1));
  const after=structuredClone(before);
  recover(after,natural,hd,care);
  syncCon(a,before,after,0,boosts);
  return {natural,after,reset};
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
