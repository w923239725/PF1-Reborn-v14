import type { Rule } from "../character/house";
import type { Ability } from "../character/rules";
import type { Technique } from "../rules/technique";
import type { Scheme } from "../rules/loadout";

export const categories=["weapon","armor","shield","magic","consumable","container","loot","spell","feat","trait","race","class","skill","buff"] as const;
export type ItemCategory=typeof categories[number];
export const changeTypes=["untyped","morale","luck","competence","dodge","enhancement","deflection","resistance","naturalEnhancement",
  "armor","shield","insight","sacred","profane","alchemical","circumstance","racial","trait","size","inherent"] as const;
export type ItemChange={kind:"adjust"|"set"|"bonus";target:string;formula:string;type:typeof changeTypes[number];
  when:Rule["when"];reason:string};
export type ItemAction={name:string;technique:Technique};
export interface ItemDetails {
  category:ItemCategory;
  subType?:string;
  material?:string;
  masterwork?:boolean;
  enhancement?:number;
  slot?:string;
  level?:number;
  school?:string;
  subSchool?:string;
  descriptors?:string;
  bindings?:string;
  time?:string;
  components?:string;
  distance?:string;
  area?:string;
  target?:string;
  duration?:string;
  expiresAt?:number;
  save?:string;
  sr?:string;
  spell?:string;
  charges?:number;
  maximum?:number;
  failure?:number;
  capacity?:number;
  weightPercent?:number;
  count?:number;
  faces?:number;
  flat?:number;
  physical?:Scheme["type"];
  threshold?:number;
  multiplier?:number;
  range?:number;
  reach?:number;
  grip?:Scheme["style"];
  ammo?:string;
  tags?:string;
  prerequisites?:string;
  notes?:string;
  skill?:{ability:Ability;rank:number;classSkill:boolean;trained:boolean;acp:boolean;background:boolean};
  changes?:ItemChange[];
  actions?:ItemAction[];
  activeAction?:number;
}
export interface ItemEdit {
  name:string;
  summary:string;
  details:ItemDetails;
  enabled?:boolean;
  gear?:{quantity:number;weight:number;price:number;carried:boolean;equipped:boolean;defense:number;dexCap:number;
    penalty:number;restrictive:boolean;heavy:boolean};
}
