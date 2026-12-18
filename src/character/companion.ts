import { mod, type Scores } from "./rules";
import type { Body } from "../rules/size";
import type { Ruling } from "./house";
import { damagePenalty, levelCount, type Injuries } from "../depth/rules";
import type { Pet } from "../core/types";
export { animal } from "../core/types";
import { skills } from "./skills";

export function familiarSkills(s:foundry.documents.Actor["system"],woundPenalty=0) {
  const link=s.masterLink;
  if (link?.kind!=="familiar" || link.suspended) return [];
  return skills.flatMap(skill=>{
    const rank=link.ranks[skill.id],score=s.npcScores?.[skill.ability];
    if (!rank || score==null) return [];
    const effective=Math.max(0,score-(s.abilityDrain?.[skill.ability]??0));
    return [{...skill,rank,total:rank+mod(effective)-damagePenalty(s,skill.ability)-levelCount(s)-woundPenalty}];
  });
}

export function companionHP(rank:number,ruling?:Ruling|null,base=wolf(rank).values.hp) {
  return Math.max(1,ruling?.values.hp??(base+(ruling?.adjustments?.hp??0)));
}

export function wolf(rank:number,body?:Body,injuries:Partial<Injuries>={},penalty=levelCount(injuries)) {
  return animalStats({rank,growth:7},body,injuries,penalty);
}
export function animalStats({rank,growth}:Pet,body?:Body,injuries:Partial<Injuries>={},penalty=levelCount(injuries),
  boosts:Partial<Scores>={}) {
  if (!Number.isInteger(rank) || rank<1 || rank>20) throw new RangeError("bond");
  const hd = Math.floor((3*rank+6)/4);
  const bonus = Math.floor(rank/3);
  const cat=growth===4,advanced=Number(rank>=growth);
  const large = cat?0:advanced;
  const score = {str:(cat?12:13)+bonus+(cat?4:8)*advanced+Math.floor(hd/4),
    dex:(cat?21:15)+bonus-2*advanced,con:(cat?13:15)+(cat?2:4)*advanced,int:2,wis:12,cha:6};
  const originalStrength=mod(score.str);
  score.str+=body?.str??0;
  score.dex+=body?.dex??0;
  const size=body?.current.attack??(cat?1-advanced:-large);
  for (const k of Object.keys(score) as (keyof typeof score)[]) score[k]=Math.max(0,score[k]+(boosts[k]??0)-(injuries.abilityDrain?.[k]??0));
  const str = mod(score.str)-damagePenalty(injuries,"str");
  const dexMod=mod(score.dex), dexPenalty=damagePenalty(injuries,"dex");
  const dex=dexMod-dexPenalty, denied=Math.min(0,dexMod)-dexPenalty;
  const con = mod(score.con)-damagePenalty(injuries,"con");
  const bab = Math.floor(hd*0.75);
  const natural = (cat?1:2)+2*bonus+2*large;
  const good = 2+Math.floor(hd/2);
  return {score,hd,large,originalStrength,strikes:rank>=9?2:1,values:{
    hp:Math.max(1,Math.floor(hd*4.5)+hd*con-5*levelCount(injuries)),attack:bab+str+size-penalty,bab,
    cmb:bab+((body?.current.index??4)<=2?dex:str)-size-penalty,cmd:10+bab+str+dex-size-penalty,
    ac:10+natural+dex+size,touch:10+dex+size,flat:10+natural+size+denied,flatTouch:10+size+denied,
    fort:good+con-penalty,ref:good+dex-penalty,will:Math.floor(hd/3)+mod(score.wis)-damagePenalty(injuries,"wis")-penalty,
    initiative:dex-penalty,speed:50
  },damage:{count:1,faces:cat?(advanced?6:4):large?8:6,flat:cat?str:Math.floor(str*1.5)}};
}
