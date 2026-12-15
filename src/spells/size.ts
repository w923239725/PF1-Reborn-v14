import type { SpellDefinition } from "./schema";

// Supplemental content is intentionally separate from the seven frozen rankings.
function person(grow:boolean):SpellDefinition {
  const name=grow?"Enlarge Person":"Reduce Person";
  return {
    id:grow?"enlarge-person":"reduce-person",docId:grow?"SizeEnlarge00001":"SizeReduce000001",
    name,cn:grow?"变巨术":"缩小术",legacyName:name,legacyId:"",source:`CRB p.${grow?277:330}`,tier:"L1",
    bindings:[{book:"wizard",level:1},{book:"sorcerer",level:1}],
    rule:{kind:"auto",action:"full",target:"one",duration:"minute/level",save:"fort",sr:true,check:"negate",
      counter:grow?"reduce-person":"enlarge-person",body:grow?1:-1,
      en:`One humanoid, 1 round to cast. ${grow?"Grow: Str +2, Dex −2":"Shrink: Str −2, Dex +2"}. Confirm space and completion.`,
      zh:`单个人形生物，施法需一轮。${grow?"增大一档，力量 +2、敏捷 −2":"缩小一档，力量 −2、敏捷 +2"}。请确认空间与施法完成时点。`}
  };
}
export const sizeSpells=[person(true),person(false)];
export const sizeBuffs=[
  {id:"BuffEnlarge00001",name:"Enlarge Person",change:{kind:"actual",steps:1,person:true}},
  {id:"BuffReduce000001",name:"Reduce Person",change:{kind:"actual",steps:-1,person:true}},
  {id:"BuffGravityBow01",name:"Gravity Bow",change:{kind:"effective",steps:1,filter:"bow"}},
  {id:"BuffLeadBlades01",name:"Lead Blades",change:{kind:"effective",steps:1,filter:"melee"}}
] as const;
