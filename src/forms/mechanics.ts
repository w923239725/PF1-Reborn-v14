import { sizeStats, sizes } from "../rules/size";
import { defaultLoadout, type Loadout, type Scheme } from "../rules/loadout";
import type { Creature, FormData, Options, Alignment } from "./contract";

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
export function naturalProfiles(attacks:FormData["attacks"],str:number,base?:number):Scheme[] {
  const count=attacks.reduce((n,p)=>n+p.number,0);
  return attacks.map((p,index)=>{
    const secondary=count>1 && p.secondary;
    const bonus=(base===undefined?0:base+str)-(secondary?5:0);
    return {id:`naturalAttack${String(index).padStart(3,"0")}`,name:p.name,
      count:p.count,faces:p.faces,type:p.type,style:secondary?"secondary":"natural",ability:"str",
      flat:str<0?str:Math.floor(str*(count===1?1.5:secondary?0.5:1)),bonus,
      threshold:20,multiplier:2,reach:5,minimum:5,range:0,enhancement:0,tags:[],parts:[],
      routine:Array<number>(p.number).fill(0),group:"natural"};
  });
}
export function formLoadout(raw:Loadout,data:FormData,str:number,choice:unknown):Loadout {
  const natural=naturalProfiles(data.attacks,str);
  const profiles=data.meld?natural:[...raw.profiles,...natural.filter(p=>!raw.profiles.some(r=>r.id===p.id))].slice(0,20);
  const active=profiles.find(p=>p.id===choice)?.id??(data.meld?profiles[0]?.id??"":raw.active);
  return {...raw,active,profiles};
}
export function summonStats(c:Creature,augment:boolean,template?:Template) {
  const str=c.str+(augment?4:0),con=c.con+(augment?4:0),hp=c.hp+(augment?2*c.hd:0);
  const size=sizeStats(sizes.indexOf(c.size)).attack;
  const power=Math.floor((str-10)/2),dex=Math.floor((c.dex-10)/2);
  const profiles=naturalProfiles(c.attacks,power,c.bab+size);
  const resistance=c.hd<5?5:c.hd<11?10:15;
  const types=template==="celestial"?["cold","acid","electricity"]:template?["cold","fire"]:[];
  const sr=template?Math.floor(c.cr)+5+Number(c.hd>=5):0;
  const senses=[...new Set([...c.senses,...(template?["darkvision 60 ft"]:[])])];
  const maneuver=c.bab+power-size;
  return {npcScores:{str,dex:c.dex,con},hp:{max:hp,value:hp},ac:c.ac,initiative:dex,speed:c.speed,
    stature:{base:c.size,shape:c.category==="animal"?"long":"tall"},summary:senses.join(", "),
    loadout:{...defaultLoadout,profiles,active:profiles[0]?.id??"",bab:c.bab},
    attack:{base:profiles[0]?.bonus??0,cmb:maneuver},defenses:{touch:c.touch,flat:c.flat,maneuver:10+maneuver+dex},
    battle:{fort:c.fort+(augment?2:0),ref:c.ref,will:c.will,sr,level:Math.min(c.hd,20),threatens:!!profiles.length},
    defenseArray:{conceal:0,trueSight:false,seeInvisible:false,
      dr:template && c.hd>=5?[{amount:resistance-5,requires:[template==="celestial"?"evil":"good"],match:"any"}]:[],
      energy:types.map(type=>({type,resistance,immune:false,vulnerable:false}))}};
}
