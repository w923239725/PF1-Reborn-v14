import { z } from "zod";
import { conditions } from "../rules/encounter";
import { byId, allSpells as spells } from "../spells/catalog";
import { rounds, scale } from "../spells/schema";
import type { Bonus } from "../spells/engine";
import { energyTypes } from "../rules/mitigation";
import type { Ability, Scores } from "../character/rules";
import { buffSources } from "../item/buff";

const timer=z.strictObject({id:z.string().regex(/^[a-zA-Z0-9]{16}$/),end:z.int(),level:z.int().min(1).max(20),
  kind:z.enum(["spell","condition"]),key:z.string().max(96),energy:z.enum(energyTypes).optional(),
  conHP:z.union([z.literal(true),z.int().nonnegative()]).optional()})
  .refine(v=>v.conHP===undefined || v.kind==="spell" && v.key==="bears-endurance")
  .refine(v=>(v.key==="resist-energy")===(v.energy!==undefined));
export type Timed=z.infer<typeof timer>;
export const conTimer=(t:Timed)=>t.kind==="spell" && t.key==="bears-endurance";
const abilitySpells=new Map<string,Ability>([
  ["bulls-strength","str"],["cats-grace","dex"],["bears-endurance","con"],
  ["foxs-cunning","int"],["owls-wisdom","wis"],["eagles-splendor","cha"]
]);
export function timerAbilityBonus(v:Timed) {
  const ability=v.kind==="spell" && abilitySpells.get(v.key);
  return ability?{ability,value:4}:undefined;
}
export function timedAbilityBoosts(a:foundry.documents.Actor):Scores {
  const scores=timerBoosts(a.system.timed?.entries?.length?visibleTimers(a):[]);
  for (const {key} of buffSources(a)) {
    const ability=abilitySpells.get(key);
    if (ability) scores[ability]=Math.max(scores[ability],4);
  }
  return scores;
}
export function timerBoosts(entries:readonly Timed[]):Scores {
  const boosts:Scores={str:0,dex:0,con:0,int:0,wis:0,cha:0};
  for (const timer of entries) {
    const b=timerAbilityBonus(timer);
    if (b) boosts[b.ability]=Math.max(boosts[b.ability],b.value);
  }
  return boosts;
}
const manualRoutine=new Map<string,"self"|"creature">([
  ["freedom-of-movement","creature"],["darkvision","creature"],["delay-poison","creature"],
  ["endure-elements","creature"],["comprehend-languages","self"],["tongues","creature"],
  ["air-walk","creature"],["overland-flight","self"],["water-walk","creature"]
]);
export const routineManualTarget=(id:string)=>manualRoutine.get(id);
const extras=new Set(["resistance","resist-energy","death-ward","see-invisibility",
  "heightened-awareness"]);
export function durationSeconds(spell:typeof spells[number],level:number) {
  if (spell.id==="resistance") return 60;
  if (abilitySpells.has(spell.id)) return 60*level;
  return 6*(rounds(spell.rule.duration,level)??0);
}
// Pools, reactions and area membership need a combat ledger. Never create
// a second copy of those sources in the world clock.
export const timedSpells=spells.filter(({id,rule:r})=>extras.has(id) || abilitySpells.has(id) ||
  manualRoutine.has(id) && !!rounds(r.duration,1) || r.kind==="auto" && !r.region && !r.damage && !r.healing &&
  !r.sr && !r.save && !r.touch && !r.chooseEnergy && !r.counter && r.modifiers?.length &&
  r.modifiers.every(m=>!m.filter && m.stats.every(s=>["ac","attack","save","damage","skill","speed","ref","perception","missileImmunity"].includes(s))) &&
  !!rounds(r.duration,1));
export function timers(a:foundry.documents.Actor) {
  const values=z.array(timer).max(100).parse(a.system.timed===undefined?[]:a.system.timed.entries);
  if (new Set(values.map(v=>v.id)).size!==values.length || values.some(v=>v.kind==="condition"?
    !conditions.some(k=>k===v.key):!timedSpells.some(s=>s.id===v.key))) throw new RangeError("timer");
  return values;
}
// Membership, not the clock, is authoritative until the GM settles expiry.
export function visibleTimers(a:foundry.documents.Actor) {
  try {return timers(a);}
  catch {
    console.warn("Reborn | Invalid timed effects ignored",a.uuid);
    return [];
  }
}
export function timerLabel(row:Timed,seconds:string) {
  const left=Math.ceil(row.end-game.time.worldTime);
  return left>0?`${left} ${seconds}`:game.i18n.localize("Reborn.Time.awaiting");
}
export function timerBonuses(v:Timed):Bonus[] {
  if (v.kind!=="spell") return [];
  if (v.key==="resistance") return [{source:v.key,stat:"save",type:"resistance",value:1}];
  if (v.key==="heightened-awareness") return [{source:v.key,stat:"perception",type:"competence",value:2}];
  const r=byId.get(v.key)?.rule;
  if (!r || r.kind!=="auto") return [];
  return (r.modifiers??[]).flatMap(m=>m.stats.map(stat=>({source:v.key,stat,type:m.type,value:scale(m.value,v.level),
    ...(v.energy && {energy:v.energy})})));
}
export function timedBonuses(a:foundry.documents.Actor):Bonus[] {
  const list=visibleTimers(a).flatMap(timerBonuses);
  for (const {key,level} of buffSources(a)) {
    const effects=timerBonuses({kind:"spell",key,level,id:"",end:0});
    list.push(...effects.filter(b=>key!=="prayer" || b.value>0));
  }
  return list;
}
