import type { Scheme, Bypass } from "./loadout";
import { energyTypes, type EnergyType } from "./mitigation";
import { consume, type Use } from "./pools";

export interface Components {
  scheme:Scheme;
  bypass:Bypass;
  bypassOr?:Bypass;
  precisionImmune?:boolean;
  dr:number;
  energy:Record<EnergyType,{resistance:number;immune:boolean}>;
  barriers?:Partial<Record<EnergyType,Use>>;
  enhancement:number;
}

export function bypassesDR(f:Components) {
  const {scheme:s,enhancement:n}=f;
  if (f.bypass==="none") return false;
  return [f.bypass,f.bypassOr].some(k=>k && k!=="none" && (k===s.type || k===s.also || s.tags.some(t=>t===k) || (k==="magic" && n>=1) ||
    (["silver","coldIron"].includes(k) && n>=3) || (k==="adamantine" && n>=4) ||
    (["good","evil","lawful","chaotic"].includes(k) && n>=5)));
}

export function reduceHit(base:number,rolls:number[][],f:Components,uses:Use[],override:boolean,touch=false) {
  const {scheme}=f;
  if (!Number.isSafeInteger(base) || !Number.isInteger(f.dr) || f.dr<0 || rolls.length!==scheme.parts.length) {
    throw new RangeError("Invalid components");
  }
  const rows=scheme.parts.map((p,i)=>{
    const dice=rolls[i];
    if (dice.length!==p.count || dice.some(n=>!Number.isInteger(n) || n<1 || n>p.faces)) throw new RangeError("Invalid component dice");
    const immune=p.type==="precision" && !!f.precisionImmune;
    return {type:p.type,dice,flat:p.flat,amount:immune?0:dice.reduce((sum,n)=>sum+n,p.flat),...(immune && {immune})};
  });
  const physical=Math.max(0,base+rows.reduce((sum,r)=>sum+(r.type==="precision" || r.type==="physical"?r.amount:0),0));
  const bypass=touch || bypassesDR(f);
  const dr=bypass?0:Math.min(physical,f.dr);
  const energy=energyTypes.flatMap(type=>{
    const raw=rows.filter(r=>r.type===type).reduce((sum,r)=>sum+r.amount,0);
    if (!raw) return [];
    const guard=f.energy[type];
    if (!Number.isSafeInteger(guard?.resistance) || guard.resistance<0 || typeof guard.immune!=="boolean") {
      throw new RangeError("Invalid energy defense");
    }
    const exposed=guard.immune?0:override?raw:consume(uses,f.barriers?.[type],raw);
    const net=Math.max(0,exposed-guard.resistance);
    return [{type,raw,immune:guard.immune,absorbed:guard.immune?0:raw-exposed,resisted:exposed-net,net}];
  });
  const packets=[{type:"physical",amount:physical-dr},...energy.map(r=>({type:r.type,amount:r.net}))];
  return {name:scheme.name,rows,physical,dr,bypass,required:f.bypass,alternative:f.bypassOr,energy,packets,
    total:packets.reduce((sum,p)=>sum+p.amount,0)};
}
