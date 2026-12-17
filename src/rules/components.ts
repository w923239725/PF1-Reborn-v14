import type { Scheme, Bypass } from "./loadout";
import { energyAmount, energyTypes, type EnergyType } from "./mitigation";
import type { Reduction } from "../defense/model";
import { consume, type Use } from "./pools";

export interface Components {
  scheme:Scheme;
  bypass:Bypass;
  bypassOr?:Bypass;
  precisionImmune?:boolean;
  dr:number;
  energy:Record<EnergyType,{resistance:number;immune:boolean;vulnerable?:boolean}>;
  reductions?:Reduction[];
  ignoreDR?:boolean;
  barriers?:Partial<Record<EnergyType,Use>>;
  enhancement:number;
}

function penetrates(k:Bypass,s:Scheme|undefined,n:number) {
  return k!=="none" && (k===s?.type || k===s?.also || s?.tags.some(t=>t===k) || (k==="magic" && n>=1) ||
    (["silver","coldIron"].includes(k) && n>=3) || (k==="adamantine" && n>=4) ||
    (["good","evil","lawful","chaotic"].includes(k) && n>=5));
}
export function bypassesDR(f:Pick<Components,"bypass"|"bypassOr"|"enhancement"> & {scheme?:Scheme}) {
  return f.bypass!=="none" && [f.bypass,f.bypassOr].some(k=>k && penetrates(k,f.scheme,f.enhancement));
}
export function physicalDR(dr:number,rows:readonly Reduction[],scheme?:Scheme,enhancement=0,ignore=false) {
  let amount=ignore?0:dr;
  const checks=rows.map(row=>{
    const test=(k:Bypass)=>penetrates(k,scheme,enhancement);
    const bypass=ignore || row.requires.length>0 && (row.match==="all"?row.requires.every(test):row.requires.some(test));
    if (!bypass) amount=Math.max(amount,row.amount);
    return {...row,bypass};
  });
  return {amount,checks};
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
  const legacy=touch || !!f.ignoreDR || bypassesDR(f);
  const active=physicalDR(legacy?0:f.dr,f.reductions??[],scheme,f.enhancement,touch || f.ignoreDR);
  const bypass=active.amount===0 && (legacy || active.checks.length>0 && !f.dr);
  const dr=Math.min(physical,active.amount);
  const energy=energyTypes.flatMap(type=>{
    const raw=rows.filter(r=>r.type===type).reduce((sum,r)=>sum+r.amount,0);
    if (!raw) return [];
    const guard=f.energy[type];
    if (!Number.isSafeInteger(guard?.resistance) || guard.resistance<0 || typeof guard.immune!=="boolean") {
      throw new RangeError("Invalid energy defense");
    }
    const adjusted=energyAmount(raw,guard);
    const exposed=guard.immune?0:override?adjusted:consume(uses,f.barriers?.[type],adjusted);
    const net=Math.max(0,exposed-guard.resistance);
    return [{type,raw,immune:guard.immune,...(guard.vulnerable && {adjusted}),absorbed:adjusted-exposed,resisted:exposed-net,net}];
  });
  const packets=[{type:"physical",amount:physical-dr},...energy.map(r=>({type:r.type,amount:r.net}))];
  return {name:scheme.name,rows,physical,dr,bypass,required:f.bypass,alternative:f.bypassOr,energy,packets,
    ...(active.checks.length && {checks:active.checks,legacy,baseDR:f.dr}),
    total:packets.reduce((sum,p)=>sum+p.amount,0)};
}
