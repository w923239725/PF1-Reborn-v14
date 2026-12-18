import { z } from "zod";
import { catalogById, safeContentText, type Entry } from "../content/catalog";
import { gearDescription } from "../content/crb2/gear";
import { keys, offer, type Offer } from "../economy/shop/catalog";
import { id, preset, quantity, sku } from "../economy/shop/config";
import { decision } from "../governance/policy";
import { currentEntry, selectedEntry } from "../governance/registry";
import { safeText } from "../item/changes";
import type { ItemDetails } from "../item/contract";
import { baseDetails, validateDetails } from "../item/details";
import { scope } from "../lab/authority";
import { LabError } from "../lab/settlement";
import { entryRow, type PickRow } from "../picker";
import { physicalTypes } from "../rules/loadout";
import { say } from "../ux/settings";

export const gearCategories=["weapon","armor","shield","magic","consumable","container","loot"] as const;
export type GearCategory=typeof gearCategories[number];
export const slots=["none","belt","body","chest","eyes","feet","hands","head","headband","neck","ring","shoulders","wrists"] as const;
export const categoryNames=():Record<GearCategory,string>=>({
  weapon:say("武器","Weapon"),armor:say("护甲","Armor"),shield:say("盾牌","Shield"),magic:say("奇物与衣物","Wondrous & clothing"),
  consumable:say("消耗品","Consumable"),container:say("容器","Container"),loot:say("战利品与杂物","Loot & supplies")
});
const line=(max:number)=>safeText(max).trim().refine(s=>safeContentText(s) && !/\p{C}/u.test(s));
const customization={
  name:line(120).refine(s=>s.length>0),material:line(60),masterwork:z.boolean(),enhancement:z.int().min(0).max(5),
  notes:safeText(2000).trim().refine(safeContentText)
};
const source=sku.refine(key=>!key.startsWith("world:"));
const base={quantity,container:id.or(z.literal(""))};
const cost={price:z.int().min(0).max(100000000000),weight:z.number().min(0).max(1000000)};
const blank=z.discriminatedUnion("category",[
  z.strictObject({category:z.literal("weapon"),count:z.int().min(1).max(10),faces:z.int().min(2).max(100),
    physical:z.enum(physicalTypes),threshold:z.int().min(2).max(20),multiplier:z.int().min(2).max(4),
    grip:z.enum(["main","offHand","twoHanded","bow"]),range:z.int().min(0).max(10000),reach:z.literal([5,10])}),
  z.strictObject({category:z.enum(["armor","shield"]),defense:z.int().min(0).max(99),dexCap:z.int().min(-1).max(99),
    penalty:z.int().min(0).max(99),failure:z.int().min(0).max(100),restrictive:z.boolean(),heavy:z.boolean()}),
  z.strictObject({category:z.literal("magic"),slot:z.enum(slots)}),
  z.strictObject({category:z.literal("container"),capacity:z.number().min(0).max(1000000),weightPercent:z.int().min(0).max(100)}),
  z.strictObject({category:z.literal("consumable"),charges:z.int().min(0).max(10000)}),
  z.strictObject({category:z.literal("loot")})
]);
export const creation=z.discriminatedUnion("mode",[
  z.strictObject({...base,mode:z.literal("direct"),source}),
  z.strictObject({...base,mode:z.literal("base"),source,...customization}),
  z.strictObject({...base,mode:z.literal("blank"),...customization,...cost,profile:blank})
]);
export type Creation=z.infer<typeof creation>;
type Template={offer:Offer;entry:Entry;details:ItemDetails};
const blocked=()=>new LabError("Blocked");

// The same canonical offers as the shop, without world items, prices set by a shop or executable document data.
function standard(key:string,user:LabUser,check:ReturnType<typeof decision>):Template|undefined {
  const [kind,,spell]=key.split(":"),entry=catalogById.get(spell??key);
  if (!entry || (spell?entry.type!=="spell":entry.type!=="gear") ||
      selectedEntry(entry.contentId,check,user) || !currentEntry(entry,check,user) || check(entry).reason) return;
  const pack=game.packs.get(`${scope}.${spell?"spells":"content"}`);
  if (!pack?.visible || pack.documentName!=="Item" || !pack.testUserPermission(user,"OBSERVER") ||
      pack.index?.has(entry.docId)===false) return;
  const data=offer(key,user,check);
  if (!data) return;
  if (spell) {
    return {entry,offer:data,details:{category:"consumable",subType:kind,spell,level:data.cl}};
  }
  return {entry,offer:data,details:baseDetails(key,"gear")};
}

export function catalogRows():PickRow[] {
  const check=decision(),labels=categoryNames(),rows:PickRow[]=[];
  const config=preset("thorp","");
  config.categories.push("potion","scroll","wand");
  for (const key of keys(config,check,new Set())) {
    const template=standard(key,game.user,check);
    if (!template) continue;
    const {offer:o,entry,details:d}=template;
    const row=entryRow(entry),gear=entry.type==="gear"?entry:undefined;
    const slot=d.slot??gear?.magic?.slot,sub=d.subType??gear?.category??gear?.armor?.category;
    const price=o.value<100?say("< 1 金币","< 1 gp"):o.value<10000?"1–99 gp":o.value<100000?"100–999 gp":"≥ 1000 gp";
    rows.push({...row,id:key,label:gear?row.label:`${say(o.cn,o.name)} · ${row.label}`,
      aliases:[...row.aliases??[],o.name,o.cn,key],group:gear?.subtype==="accessory"?labels.armor:labels[d.category as GearCategory],
      tags:[price,...sub?[sub]:[],...slot?[slot]:[],...d.category==="shield"?[labels.armor]:[]],
      detail:`${facts(template)}\n${row.detail??""}`});
  }
  return rows;
}
function facts(t:Template) {
  return t.entry.type==="gear"?gearDescription(t.entry,game.i18n.lang==="cn"):
    `${t.offer.value} cp · ${t.details.subType} · CL ${t.offer.cl} · ${t.offer.circle}`;
}
export function standardPreview(key:string) {
  const t=standard(source.parse(key),game.user,decision());
  if (!t) throw blocked();
  return {name:say(t.offer.cn,t.offer.name),details:t.details,summary:facts(t)};
}

export function buildCreation(value:Creation,actor:foundry.documents.Actor,user:LabUser) {
  const v=creation.parse(value);
  const system:Record<string,unknown>={kind:"gear",quantity:v.quantity,equipped:false,carried:true};
  let name:string,details:ItemDetails,description:string;
  if (v.mode==="blank") {
    const p=v.profile;
    name=v.name;
    Object.assign(system,{price:v.price,weight:v.weight});
    if ("defense" in p) {
      const {category,failure,...armor}=p;
      Object.assign(system,armor,{kind:category});
      details={category,failure};
    } else if (p.category==="consumable") {
      if (p.charges && v.quantity!==1) throw blocked();
      details=p.charges?{...p,maximum:p.charges}:{category:p.category};
    } else {
      if (p.category==="weapon" && p.grip==="bow" && !p.range) throw blocked();
      details=p;
    }
    description=`${say("空白自建","Custom")} · ${v.price} cp · ${v.weight} lb · ${JSON.stringify(p)}`;
  } else {
    const check=decision(undefined,undefined,user);
    const t=standard(v.source,user,check);
    if (!t || t.details.subType==="wand" && v.quantity!==1) throw blocked();
    const pack=game.packs.get(`${scope}.${t.entry.type==="gear"?"content":"spells"}`)!;
    for (const reader of game.users.values()) {
      if (!actor.testUserPermission(reader,"OBSERVER")) continue;
      const readerCheck=decision(undefined,undefined,reader);
      if (!pack.testUserPermission(reader,"OBSERVER") || readerCheck(t.entry).reason ||
          !currentEntry(t.entry,readerCheck,reader)) throw blocked();
    }
    name=t.offer.name;
    details=t.details;
    Object.assign(system,t.offer.system,{quantity:v.quantity});
    description=`${t.entry.sourcePack} · ${v.source} · ${say(t.offer.cn,t.offer.name)} · ${facts(t)}`;
  }
  if (v.mode!=="direct") {
    name=v.name;
    details={...details,masterwork:v.masterwork,enhancement:v.enhancement,
      ...(v.material && {material:v.material}),...(v.notes && {notes:v.notes})};
    description+=`\n${v.masterwork?say("精工","Masterwork"):""} +${v.enhancement} · ${v.material}\n${v.notes}`;
  }
  system.details=validateDetails(details);
  return {name,system,description};
}
