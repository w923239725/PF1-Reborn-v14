import { mod } from "./rules";
import type { Body } from "../rules/size";
import type { Ruling } from "./house";
import { damagePenalty, levelCount, type Injuries } from "../depth/rules";

export function companionHP(rank:number,ruling?:Ruling|null,base=wolf(rank).values.hp) {
  return Math.max(1,ruling?.values.hp??(base+(ruling?.adjustments?.hp??0)));
}

export function wolf(rank:number,body?:Body,injuries:Partial<Injuries>={},penalty=levelCount(injuries)) {
  if (!Number.isInteger(rank) || rank<1 || rank>20) throw new RangeError("bond");
  const hd = Math.floor((3*rank+6)/4);
  const bonus = Math.floor(rank/3);
  const large = Number(rank>=7);
  const score = {str:13+bonus+8*large+Math.floor(hd/4),dex:15+bonus-2*large,con:15+4*large,int:2,wis:12,cha:6};
  const originalStrength=mod(score.str);
  score.str+=body?.str??0;
  score.dex+=body?.dex??0;
  const size=body?.current.attack??-large;
  for (const k of Object.keys(score) as (keyof typeof score)[]) score[k]=Math.max(0,score[k]-(injuries.abilityDrain?.[k]??0));
  const str = mod(score.str)-damagePenalty(injuries,"str"), dex = mod(score.dex)-damagePenalty(injuries,"dex");
  const con = mod(score.con)-damagePenalty(injuries,"con");
  const bab = Math.floor(hd*0.75);
  const natural = 2+2*bonus+2*large;
  const good = 2+Math.floor(hd/2);
  return {score,hd,large,originalStrength,strikes:rank>=9?2:1,values:{
    hp:Math.max(1,Math.floor(hd*4.5)+hd*con-5*levelCount(injuries)),attack:bab+str+size-penalty,bab,
    cmb:bab+((body?.current.index??4)<=2?dex:str)-size-penalty,cmd:10+bab+str+dex-size-penalty,
    ac:10+natural+dex+size,touch:10+dex+size,flat:10+natural+size,flatTouch:10+size,
    fort:good+con-penalty,ref:good+dex-penalty,will:Math.floor(hd/3)+mod(score.wis)-damagePenalty(injuries,"wis")-penalty,
    initiative:dex-penalty,speed:50
  },damage:{count:1,faces:large?8:6,flat:Math.floor(str*1.5)}};
}
