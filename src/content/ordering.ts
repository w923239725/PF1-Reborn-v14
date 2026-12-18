import { extension, type Extension } from "../governance/registry";
import { byId } from "../spells/catalog";
import { firstCircle, naturalName } from "./natural";
export { firstCircle, naturalName };

export const features=["feat","trait","classFeat","racial","other"] as const;
type Feature=typeof features[number];
export const gearGroups=["weapon","armor","shield","accessory","magic","consumable","supply"] as const;
export type GearGroup=typeof gearGroups[number];
export const groups=["race","class",...features,...gearGroups] as const;
export type Group=typeof groups[number];

export function spellRank(contentId?:string,book?:string,level?:number) {
  let rank=31;
  for (const b of byId.get(contentId??"")?.bindings??[]) {
    if (b.rank && (!book || b.book===book) && (level===undefined || level===b.level)) rank=Math.min(rank,b.rank);
  }
  return rank;
}

function featureType(type:string,kind:unknown,spec?:Extension):Feature|"class"|"race"|undefined {
  if (type!=="feat" && type!=="trait" && type!=="class" && type!=="race") return;
  if (spec?.classOption || spec?.archetype) return "classFeat";
  return features.find(value=>value===kind)??type;
}

export function featureGroup(item:foundry.documents.Item):Feature {
  const group=featureType(item.type,item.system.featureKind,extension(item.system.contentId??""));
  return !group || group==="class" || group==="race"?"other":group;
}

export function gearGroup(subtype?:string,category?:string,recipe?:string):GearGroup {
  if (category==="alchemical" || recipe==="potion" || recipe==="scroll" || recipe==="wand") return "consumable";
  if (recipe==="custom") return "magic";
  return gearGroups.find(k=>k===subtype)??gearGroups.find(k=>k===recipe)??"supply";
}

export type IndexData={contentId?:string;featureKind?:unknown;kind?:string;product?:{recipe?:{kind?:string}}|null;
  details?:{category?:string}|null};
export function itemGroup(type:string,system:IndexData|undefined,spec?:Extension,subtype?:string,category?:string) {
  if (type==="gear") {
    const custom=system?.details?.category;
    if (custom==="container" || custom==="loot") return "supply";
    return gearGroup(custom??subtype??system?.kind,category,system?.product?.recipe?.kind);
  }
  return featureType(type,system?.featureKind,spec);
}

export type OrderRow={
  type:string;name:string;english?:string;group?:Group;category?:string;
  level?:number;challengeRating?:number;bindings?:readonly {book:string;level:number}[];
};
const order=new Map<string,number>([...groups,"gear","skill","spell","buff","character","npc","hazard","loot"]
  .map((name,i)=>[name,i]));
const category=(r:OrderRow)=>r.group??r.type;
function number(r:OrderRow,book?:string) {
  if (r.type==="spell") return r.bindings?.length?firstCircle(r.bindings,book):r.level??Infinity;
  return r.challengeRating??Infinity;
}

export function catalogOrder(a:OrderRow,b:OrderRow,book?:string):number {
  const left=category(a),right=category(b);
  return (order.get(left)??Infinity)-(order.get(right)??Infinity) ||
    number(a,book)-number(b,book) ||
    (left==="feat" || left==="trait" || left==="classFeat"?naturalName(a.category??"",b.category??""):0) ||
    naturalName(a.english??a.name,b.english??b.name);
}
