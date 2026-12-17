import type { Actor } from "../character/actor";
import type { EnergyType } from "../rules/mitigation";
import { energyAmount } from "../rules/mitigation";
import { consume, type Use } from "../rules/pools";
import { bypassesDR, physicalDR } from "../rules/components";
import { arraySchema, emptyDefense } from "./model";

export function guards(a:Actor) {
  const raw=a.system.defenseArray;
  return raw==null?emptyDefense:arraySchema.parse(raw);
}
export function unprofiledDR(a:Actor,enhancement:number,array=guards(a)) {
  const {dr,loadout}=a.system;
  const bypass=bypassesDR({bypass:loadout?.bypass??"none",bypassOr:loadout?.bypassOr,enhancement});
  return physicalDR(bypass?0:dr,array.dr,undefined,enhancement).amount;
}
export function protection(a:Actor,type:EnergyType,array=guards(a)) {
  const base=a.system.energy[type];
  let {resistance,immune}=base,vulnerable=false;
  for (const row of array.energy) if (row.type===type) {
    resistance=Math.max(resistance,row.resistance);
    immune||=row.immune;
    vulnerable||=row.vulnerable;
  }
  return {resistance,immune,...(vulnerable && {vulnerable})};
}
export function energyPacket(a:Actor,type:EnergyType,raw:number,bonus:number,uses:Use[],barrier?:Use) {
  const defense=protection(a,type),adjusted=energyAmount(raw,defense);
  const exposed=defense.immune?0:consume(uses,barrier,adjusted);
  const net=Math.max(0,exposed-Math.max(defense.resistance,bonus));
  const label=(key:string)=>game.i18n.localize(`Reborn.${key}`);
  const adjustment=defense.immune?` → 0 (${label("Attack.Immune")})`:defense.vulnerable?` × 1.5 → ${adjusted}`:"";
  return {net,detail:`${label(`Attack.Type.${type}`)} ${raw}${adjustment} · ${label("Magic.absorb")} −${adjusted-exposed} · ${label("Attack.Resistance")} −${exposed-net} → ${net}`};
}
export function penetrationBonus(actor:Actor) {
  const ids=new Set<string>(actor.system.build?.steps.flatMap(s=>s.feats)??[]);
  for (const item of actor.items??[]) if (item.type==="feat" && item.system.enabled!==false && item.system.contentId) ids.add(item.system.contentId);
  return (Number(ids.has("spellPenetration"))+Number(ids.has("greaterSpellPenetration")))*2;
}
