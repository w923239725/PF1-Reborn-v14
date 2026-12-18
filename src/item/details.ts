import { z } from "zod";
import { abilities } from "../character/keys";
import { catalogById } from "../content/catalog";
import { sealedLocaleItem } from "../content/actor-locale";
import { extension } from "../governance/registry";
import { physicalTypes, styles } from "../rules/loadout";
import { technique } from "../rules/technique";
import { byId } from "../spells/catalog";
import facts from "../sheet/spell-facts.json";
import { containerCapacity } from "../sheet/inventory-packing";
import { categories, type ItemCategory, type ItemDetails } from "./contract";
import { changesSchema, safeText } from "./changes";

const short=safeText(128).optional(),line=safeText(512).optional();
const int=(low:number,high:number)=>z.int().min(low).max(high).optional();
const action=z.strictObject({name:safeText(100).refine(v=>!!v.trim()),technique:technique.refine(t=>
  (!t.manual || safeText(500).safeParse(t.manual).success) &&
  [t.fail,t.success].every(b=>!b || b.rules.every(r=>safeText(120).safeParse(r.reason).success)))});
export const detailSchema=z.strictObject({
  category:z.enum(categories),subType:short,material:short,masterwork:z.boolean().optional(),
  enhancement:int(0,5),slot:short,level:int(0,20),school:short,subSchool:short,descriptors:line,bindings:line,
  time:line,components:line,distance:line,area:line,target:line,duration:line,save:line,sr:line,spell:short,
  expiresAt:z.int().optional(),charges:int(0,1000000),maximum:int(0,1000000),failure:int(0,100),
  capacity:z.number().min(0).max(1e6).optional(),weightPercent:int(0,100),count:int(0,10),faces:int(0,100),
  flat:int(-999,999),physical:z.enum(physicalTypes).optional(),threshold:int(2,20),multiplier:int(0,4),
  range:int(0,10000),reach:int(0,1000),grip:z.enum(styles).optional(),ammo:short,tags:line,prerequisites:safeText(2000).optional(),
  notes:safeText(8000).optional(),changes:changesSchema.optional(),actions:z.array(action).max(12).optional(),activeAction:int(0,11),
  skill:z.strictObject({ability:z.enum(abilities),rank:z.int().min(0).max(100),classSkill:z.boolean(),
    trained:z.boolean(),acp:z.boolean(),background:z.boolean()}).optional()
}).refine(d=>(d.charges??0)<=(d.maximum??1000000) && (!d.skill || d.category==="skill") &&
  (!d.activeAction || d.activeAction<(d.actions?.length??0)) &&
  (!d.count || (d.faces??0)>=2) && (!d.multiplier || d.multiplier>=2),"Invalid item details");

export function validateDetails(raw:unknown):ItemDetails {
  return detailSchema.parse(raw);
}

export function matchesItemType(type:string|undefined,category:ItemCategory) {
  return type==="gear"?["weapon","armor","shield","magic","consumable","container","loot"].includes(category):
    type===category;
}

const spellFacts:Readonly<Record<string,{school?:string;time?:string;components?:string;range?:string|number;save?:string;sr?:string}>>=facts;
function category(type:string):ItemCategory {
  return categories.find(k=>k===type)??"loot";
}
export function baseDetails(contentId:string,type="gear"):ItemDetails {
  const e=catalogById.get(contentId);
  if (e?.type==="gear") {
    const w=e.weapon;
    if (w && w.mode!=="ammunition") return {category:"weapon",subType:w.category,
      count:w.count,faces:w.faces,flat:0,threshold:w.threshold,multiplier:w.multiplier,
      physical:w.physical==="none"?undefined:w.physical,range:w.range||w.maximumRange||0,reach:w.tags.includes("reach")?10:5,
      grip:w.mode==="ranged"?"bow":w.tags.includes("two-handed")?"twoHanded":"main",tags:w.tags.join(", "),
      enhancement:0,masterwork:false};
    if (e.subtype==="armor" || e.subtype==="shield") return {category:e.subtype,subType:e.armor?.category,
      failure:e.armor?.failure,slot:e.subtype,masterwork:false,enhancement:0};
    const capacity=containerCapacity(contentId);
    if (capacity!=null) return {category:"container",...(Number.isFinite(capacity)?{capacity,weightPercent:0}:{weightPercent:100})};
    if (e.magic || e.category==="clothing") return {category:"magic",slot:e.magic?.slot??"none",level:e.magic?.cl,subType:e.category};
    if (e.category==="alchemical") return {category:"consumable",subType:e.category};
    return {category:"loot",subType:w?.mode??e.category??e.subtype,tags:w?.tags.join(", ")};
  }
  if (type==="spell" || e?.type==="spell") {
    const s=byId.get(contentId),f=spellFacts[contentId];
    return {category:"spell",school:f?.school,components:f?.components,time:f?.time,
      distance:f?.range===undefined?undefined:typeof f.range==="number"?`${f.range} ft`:f.range,
      save:f?.save,sr:f?.sr,bindings:s?.bindings.map(b=>`${b.book} ${b.level}`).join(", "),
      duration:s?String(s.rule.duration):undefined};
  }
  if (e) return {category:e.type,subType:e.type==="feat"?"feat":e.type};
  const ext=contentId?extension(contentId):undefined;
  return {category:category(ext?.subtype??ext?.type??type)};
}

export function itemDetails(item:foundry.documents.Item):ItemDetails {
  if (sealedLocaleItem(item)) return {category:"loot"};
  const s=item.system;
  const base=baseDetails(s.contentId??"",item.type==="gear"?s.kind:item.type);
  if (s.featureKind) base.subType=s.featureKind;
  const recipe=s.product?.recipe;
  if (recipe && ["potion","scroll","wand"].includes(recipe.kind)) {
    Object.assign(base,{category:"consumable",subType:recipe.kind,spell:recipe.spell,level:recipe.cl,
      charges:s.product?.charges,maximum:recipe.kind==="wand"?50:1});
  }
  if (s.technique) base.actions=[{name:item.name,technique:s.technique}];
  if (s.details==null) return base;
  return {...base,...validateDetails(s.details)};
}
