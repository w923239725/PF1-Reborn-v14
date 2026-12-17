import { sizeStats, sizes } from "../rules/size";
import { LabError } from "../lab/settlement";
import { defaultLoadout, type Loadout, type Scheme } from "../rules/loadout";
import type { Creature, FormData, Options, Alignment } from "./contract";
import { printedProfiles, recordSummary, strengthGain, summonProfile } from "./bestiary";
import { arraySchema, emptyDefense, type DefenseArray, type Reduction } from "../defense/model";

export function quantity(tier:number,rank:number) {
  if (!Number.isInteger(rank) || !Number.isInteger(tier) || rank<1 || rank>tier || tier>9) return;
  return rank===tier?"1":rank===tier-1?"1d3":"1d4+1";
}
export function total(formula:string,roll:number,superior:boolean) {
  if (!Number.isInteger(roll) || !(formula==="1"?roll===1:formula==="1d3"?roll>=1 && roll<=3:
    formula==="1d4+1" && roll>=2 && roll<=5)) throw RangeError("Invalid summon roll");
  return roll+Number(superior && roll>1);
}
export function opposed(alignment:Alignment,types:readonly string[]) {
  return types.some(type=>type==="chaotic" && alignment.startsWith("l") || type==="lawful" && alignment.startsWith("c") ||
    type==="evil" && alignment.endsWith("g") || type==="good" && alignment.endsWith("e"));
}
export function templateFor(alignment:Alignment,option:Options["template"]):"celestial"|"fiendish" {
  if (alignment.endsWith("e")) return "fiendish";
  if (alignment.endsWith("g")) return "celestial";
  return option==="fiendish"?"fiendish":"celestial";
}
export type Template=ReturnType<typeof templateFor>;
export function smiteHint(template:Template,zh=false) {
  return template==="celestial"?(zh?"破邪斩 1 次/日":"Smite evil 1/day"):(zh?"破善斩 1 次/日":"Smite good 1/day");
}
const naturalId=(index:number)=>`naturalAttack${String(index).padStart(3,"0")}`;
export function naturalProfiles(attacks:FormData["attacks"],str:number,base?:number,dex=str):Scheme[] {
  const count=attacks.reduce((n,p)=>n+p.number,0);
  return attacks.map((p,index)=>{
    const secondary=count>1 && p.secondary;
    const bonus=(base===undefined?0:base+(p.ability==="dex"?dex:str))-(secondary?5:0);
    return {id:naturalId(index),name:p.name,
      count:p.count,faces:p.faces,type:p.type,style:secondary?"secondary":"natural",ability:p.ability??"str",...(p.trip && {trip:true}),
      flat:str<0?str:Math.floor(str*(count===1?1.5:secondary?0.5:1)),bonus,
      threshold:20,multiplier:2,reach:5,minimum:5,range:0,enhancement:0,tags:[],parts:[],
      routine:Array<number>(p.number).fill(0),group:"natural"};
  });
}
export function fitsForm(raw:Loadout,data:FormData) {
  return data.meld || raw.profiles.length+data.attacks.length<=20 &&
    !raw.profiles.some(p=>data.attacks.some((_,i)=>p.id===naturalId(i)));
}
export function formLoadout(raw:Loadout,data:FormData,str:number,choice:unknown):Loadout {
  if (!fitsForm(raw,data)) throw new LabError("Blocked");
  const natural=naturalProfiles(data.attacks,str);
  const profiles=data.meld?natural:[...raw.profiles,...natural];
  const active=profiles.find(p=>p.id===choice)?.id??(data.meld?profiles[0]?.id??"":raw.active);
  return {...raw,active,profiles};
}
export function summonDefenses(c:Creature,template?:Template):{defenseArray:DefenseArray}|{blocking:"dr"|"defense"} {
  const defenseArray:DefenseArray=structuredClone(c.entry?.record.defenseArray??c.defenseArray??emptyDefense);
  if (!template) return {defenseArray};
  const resistance=c.hd<5?5:c.hd<11?10:15;
  if (c.hd>=5) {
    const granted:Reduction={amount:resistance-5,requires:[template==="celestial"?"evil":"good"],match:"any"};
    const merged=new Map<string,Reduction>();
    for (const row of [...defenseArray.dr,granted]) {
      const key=`${row.requires.length<=1?"":row.match}:${[...row.requires].sort().join(",")}`;
      const prior=merged.get(key);
      if (prior) prior.amount=Math.max(prior.amount,row.amount);
      else merged.set(key,row);
    }
    defenseArray.dr=[...merged.values()];
  }
  const types=template==="celestial"?["cold","acid","electricity"] as const:["cold","fire"] as const;
  for (const type of types) {
    const prior=defenseArray.energy.find(v=>v.type===type);
    if (prior) prior.resistance=Math.max(prior.resistance,resistance);
    else defenseArray.energy.push({type,resistance,immune:false,vulnerable:false});
  }
  const parsed=arraySchema.safeParse(defenseArray);
  if (parsed.success) return {defenseArray};
  return {blocking:parsed.error.issues.some(i=>i.code==="too_big" && i.path.length===1 && i.path[0]==="dr")?"dr":"defense"};
}
export function summonStats(c:Creature,augment:boolean,template?:Template,baseCard=false) {
  const defense=summonDefenses(c,template);
  if ("blocking" in defense) throw new LabError("Manual");
  const entry=c.entry && !baseCard?summonProfile(c.entry,augment):c.entry;
  const record=entry?.record;
  const str=c.str+(augment?4:0),con=c.con+(augment?4:0),hp=c.hp+(augment?2*c.hd:0);
  const size=sizeStats(sizes.indexOf(c.size)).attack;
  const power=Math.floor((str-10)/2),dex=Math.floor((c.dex-10)/2);
  const profiles=record?printedProfiles(record,augment):naturalProfiles(c.attacks,power,c.bab+size,dex);
  const sr=template?Math.floor(c.cr)+5+Number(c.hd>=5):0;
  const senses=[...new Set([...c.senses,...(template?["darkvision 60 ft"]:[])])];
  const maneuver=c.bab+(sizes.indexOf(c.size)<=2?dex:power)-size;
  const cmbUp=augment && record && sizes.indexOf(c.size)>2?strengthGain(record,"agileManeuvers"):0;
  const creatureType=record?.creatureType??(c.category==="giant"?"humanoid":c.category==="elemental"?"outsider":c.category.replace("-"," "));
  const traits=record?.subtypes??[...new Set([...c.subtypes,...(["giant","elemental"].includes(c.category)?[c.category]:[])])];
  const movement=record?[]:Object.entries(c.speeds??{}).map(([k,n])=>`${k} ${n} ft`);
  return {creature:{contentId:c.contentId,level:c.hd,challengeRating:c.cr,creatureType,traits:[...traits],
      ...(record && {sourceBook:record.sourceBook,sourcePack:"pf1-reborn-creatures-core"})},
    npcScores:record?{...(record.abilities.str!==null && {str}),dex:c.dex,con,
      ...(record.abilities.int!==null && {int:record.abilities.int}),wis:record.abilities.wis,cha:record.abilities.cha}:{str,dex:c.dex,con},
    hp:{max:hp,value:hp},ac:c.ac,initiative:record?.initiative??dex,speed:c.speed,
    stature:{base:c.size,shape:c.shape??(c.category==="animal"?"long":"tall")},
    summary:[...senses,...movement,...(template?[smiteHint(template)]:[]),...(record?[recordSummary(record,entry?.variant)]:[])].join(", "),
    loadout:{...defaultLoadout,profiles,active:profiles[0]?.id??"",bab:c.bab,criticalImmune:record?.criticalImmune??c.criticalImmune??false},
    attack:{base:profiles[0]?.bonus??0,cmb:record?record.cmb+cmbUp:maneuver},
    defenses:{touch:c.touch,flat:c.flat,...(record && {flatTouch:record.flatTouch}),
      maneuver:record?record.cmd+Number(augment && record.abilities.str!==null)*2:10+c.bab+power-size+dex},
    battle:{fort:c.fort+(augment?2:0),ref:c.ref,will:c.will,sr:Math.max(sr,record?.sr??c.sr??0),level:Math.min(c.hd,20),threatens:!!profiles.length},
    ...(record && !profiles.length && {damage:{count:0}}),defenseArray:defense.defenseArray};
}
