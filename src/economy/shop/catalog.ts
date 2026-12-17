import { z } from "zod";
import { catalogById, normalize, packItem, type Entry } from "../../content/catalog";
import { language, localizeEntry } from "../../content/locale";
import { gearDescription } from "../../content/crb2/gear";
import { itemView } from "../../content/view";
import { itemRefs } from "../../governance/changes";
import { decision } from "../../governance/policy";
import { currentEntry, extension, offerSources, resources, selectedEntry, sourceOf } from "../../governance/registry";
import { corePack } from "../../governance/sources";
import { scope } from "../../lab/authority";
import { byId } from "../../spells/catalog";
import { basic, cp, itemDC, minimumCL, price, validCircle, type Recipe } from "../pricing";
import { sold } from "../ledger";
import { tradable } from "../trade";
import { unitPrice, type Category, type Listing, type Shop } from "./config";

type Item=foundry.documents.Item;
type Actor=foundry.documents.Actor;
type Check=ReturnType<typeof decision>;
export type Offer={key:string;name:string;cn:string;description:string;zh:string;category:Category;
  value:number;cl:number;system:Record<string,unknown>;aliases?:string[];circle?:number};
const kind=(type?:string):Category=>type==="weapon" || type==="magic"?type:
  type==="armor" || type==="shield" || type==="accessory"?"armor":"supply";
const readable=(pack:LabPack|undefined,user:LabUser)=>!!pack?.visible && pack.documentName==="Item" &&
  pack.testUserPermission(game.user,"OBSERVER") && pack.testUserPermission(user,"OBSERVER");
type Spell=Extract<Entry,{type:"spell"}>|NonNullable<ReturnType<typeof extension>>;
// A re-registered pack may reuse the same ID with new bindings. Cache by registration, not ID.
type Device=Offer & {book:Recipe["book"]};
const devices=new WeakMap<Spell,Device[]>();
function devicesFor(e:Spell) {
  const cached=devices.get(e);
  if (cached) return cached;
  const offers:Device[]=[];
  if (!e.bindings) return offers;
  for (const category of ["potion","scroll","wand"] as const) for (const {book,level} of e.bindings) {
    if (!validCircle(category,e.contentId,level)) continue;
    const cl=minimumCL(book,level);
    const recipe:Recipe={...basic,kind:category,slot:"none",enhancement:0,book,cl,spell:e.contentId};
    const {market,charges}=price(recipe);
    const key=`${category}:${book}:${e.contentId}`;
    const product={recipe,charges,dc:itemDC(level)};
    offers.push({key,category,book,cl,circle:level,value:market,name:`${category} · ${e.en.name}`,
      cn:`${{potion:"魔药",scroll:"卷轴",wand:"魔杖"}[category]} · ${e.cn.name}`,
      description:`${book} ${level} · ${e.en.description}`,zh:`${book} ${level} · ${e.cn.description}`,
      system:{price:market,product,kind:"gear",weight:0,summary:e.en.description}});
  }
  offers.sort((a,b)=>a.value-b.value || a.book.localeCompare(b.book));
  devices.set(e,offers);
  return offers;
}

function selectedDevice(e:Spell,category:string,check:Check) {
  return devicesFor(e).find(d=>d.category===category && check({contentId:`class-${d.book}`}).availability==="allowed");
}

const indexFields=["identified","contentId","sourceBook","sourcePack","price","weight","kind","defense","dexCap","penalty","restrictive","heavy","reserved","product"].map(k=>`system.${k}`);
export async function loadGearIndexes(user:LabUser,key?:string) {
  const packs=new Set<string>(),loaded=new Set<string>(),check=decision();
  const contentId=key?.replace(/^(?:potion|scroll|wand):[a-z]+:/,"");
  for (const e of contentId?offerSources(contentId):resources()) if ((e.type==="gear" || e.type==="spell") && "pack" in e &&
      game.modules.get(e.sourcePack)?.active && check(e).availability==="allowed")
    packs.add(`${e.sourcePack}.${e.pack}`);
  for (const id of packs) {
    try {
      const pack=game.packs.get(id);
      if (!pack || !readable(pack,user)) continue;
      await pack.getIndex({fields:indexFields});
      loaded.add(id);
    } catch (error) {
      if (key) throw error;
      console.warn("PF1 Reborn | Skipping unavailable shop index",id,error);
    }
  }
  return loaded;
}

const baseFields=z.object({
  price:cp,weight:z.number().min(0).max(1000000),kind:z.enum(["gear","armor","shield"]).default("gear"),
  defense:z.int().min(0).max(99).default(0),dexCap:z.int().min(-1).max(99).default(-1),
  penalty:z.int().min(0).max(99).default(0),restrictive:z.boolean().default(false),heavy:z.boolean().default(false)
});
function gear(key:string,user:LabUser,check:Check):Offer|undefined {
  const e=selectedEntry(key,check,user)??catalogById.get(key);
  if (e?.type!=="gear" || !currentEntry(e,check,user) || check(e).availability!=="allowed") return;
  const category=kind(e.subtype);
  const common={key,category,name:e.en.name,cn:e.cn.name,description:e.en.description,zh:e.cn.description};
  if ("pack" in e) {
    const pack=game.packs.get(`${e.sourcePack}.${e.pack}`);
    if (!game.modules.get(e.sourcePack)?.active || !readable(pack,user)) return;
    const row=pack?.index?.get(e.docId),s=row?.system;
    if (row?.type!=="gear" || !s || s.identified===false || s.contentId!==key || s.sourcePack!==e.sourcePack ||
        s.sourceBook?.id!==e.sourceBook.id || s.reserved || s.product || category==="magic" && !e.cl) return;
    const fields=baseFields.safeParse(s);
    if (!fields.success) return;
    return {...common,cl:e.cl??0,value:fields.data.price,
      system:{...fields.data,...sourceOf(e),summary:e.en.description}};
  }
  if (!readable(game.packs.get(`${scope}.content`),user)) return;
  const local=localizeEntry(e);
  const details=gearDescription(e,language()==="cn");
  return {...common,description:`${local.description}\nBase: ${details}`,zh:`${local.description}\n原价：${details}`,
    aliases:[...e.aliases,local.displayName??local.name],cl:e.magic?.cl??0,value:e.price,system:packItem(e).system};
}

function world(key:string,user:LabUser,check:Check):Offer|undefined {
  const item=[...game.items].find(i=>`world:${i.id}`===key);
  if (!item || item.parent || item.type!=="gear" || !item.visible || !item.testUserPermission(user,"OBSERVER") ||
      item.system.identified===false || item.system.contentId || item.system.product || item.system.reserved || item.system.equipped ||
      item.system.technique || item.system.house?.entries?.length || check(item.system).availability!=="allowed") return;
  const fields=baseFields.safeParse(item.system);
  if (!fields.success) return;
  const {name,description}=itemView(item);
  return {key,name,cn:name,category:kind(fields.data.kind),description,zh:description,
    cl:0,value:fields.data.price,system:{...fields.data,...sourceOf(item.system),summary:description}};
}

export function offer(key:string,user:LabUser,check:Check):Offer|undefined {
  if (key.startsWith("world:")) return world(key,user,check);
  if (!key.includes(":")) return gear(key,user,check);
  const [category,,id]=key.split(":");
  const spell=selectedEntry(id,check,user)??catalogById.get(id);
  if (spell?.type!=="spell" || !currentEntry(spell,check,user) || !byId.has(id) || check(spell).availability!=="allowed") return;
  const collection="pack" in spell?`${spell.sourcePack}.${spell.pack}`:`${scope}.spells`;
  if ("pack" in spell && !game.modules.get(spell.sourcePack)?.active || !readable(game.packs.get(collection),user)) return;
  const device=selectedDevice(spell,category,check);
  return device?.key===key?device:undefined;
}

export function keys(config:Shop,check:Check,loaded:ReadonlySet<string>) {
  const ids:string[]=[];
  const types=config.categories.filter(k=>k==="potion" || k==="scroll" || k==="wand");
  for (const e of resources()) {
    if (e.type!=="gear" && e.type!=="spell" || "pack" in e && !loaded.has(`${e.sourcePack}.${e.pack}`) ||
        !currentEntry(e,check)) continue;
    if (e.type==="gear") ids.push(e.contentId);
    if (e.type==="spell" && types.length && byId.has(e.contentId)) for (const category of types) {
      const device=selectedDevice(e,category,check);
      if (device) ids.push(device.key);
    }
  }
  return [...ids,...config.specialStock.filter(s=>s.key.startsWith("world:")).map(s=>s.key)];
}

export const guaranteed=(c:Shop,o:Offer)=>(!o.cl && c.mundane) || o.value<=c.alwaysBelow;

export function buyRows(shop:Actor,config:Shop,user:LabUser,check:Check,loaded:ReadonlySet<string>) {
  const rows:Listing[]=[];
  for (const key of new Set(keys(config,check,loaded))) {
    const item=offer(key,user,check),row=item && listing(shop,config,item);
    if (row) rows.push(row);
  }
  return rows.sort((a,b)=>Number(b.remaining!==undefined)-Number(a.remaining!==undefined));
}

export function listing(shop:Actor,c:Shop,o:Offer,zh=language()==="cn"):Listing|undefined {
  const lot=c.specialStock.find(s=>s.key===o.key);
  if (!c.categories.includes(o.category) || o.cl>c.maxCL || o.value>c.maxPrice || !lot && o.key.startsWith("world:")) return;
  const permanent=guaranteed(c,o);
  if (!permanent && !lot && o.value>c.baseValue) return;
  if (lot?.price===undefined && o.value*c.saleRate>c.maxPrice*100) return;
  const price=lot?.price??unitPrice(o.value,c.saleRate);
  if (price>c.maxPrice) return;
  const probe=c.probeLog[o.key];
  const remaining=lot?Math.max(0,lot.quantity-sold(shop,o.key)):undefined;
  const state=!price?"unpriced":remaining===0?"sold":lot || permanent?"buy":
    probe===undefined?"probe":probe==="pending"?"pending":probe===true || Number(probe)>0?"buy":"absent";
  const terms=normalize([o.name,o.cn,o.key,...o.aliases??[]].join(" "));
  return {key:o.key,category:o.category,name:zh?o.cn:o.name,description:zh?o.zh:o.description,
    terms,price,state,remaining,cl:o.cl,roll:typeof probe==="number"?Math.abs(probe):undefined};
}

export function resale(item:Item,user:LabUser,c:Shop,check:Check):Listing|undefined {
  const s=item.system;
  if (!c.buyback || !item.visible || item.type!=="gear" || !item.testUserPermission(user,"OBSERVER") ||
      s.equipped || s.reserved || !s.quantity || s.quantity<1 || !s.price || !tradable(item) ||
      item.getFlag(scope,"locked") || itemRefs(s).some(r=>{
        const {availability,sourcePack}=check(r);
        return availability!=="allowed" || sourcePack && sourcePack!==corePack && !game.modules.get(sourcePack)?.active;
      })) return;
  const tradeGood=item.getFlag(scope,"tradeGood")===true;
  const rate=tradeGood?c.tradeRate:c.buyRate;
  const product=s.product;
  const value=cp.parse(s.price);
  const price=product?.recipe.kind==="wand"?Math.floor(value*rate*product.charges/5000):unitPrice(value,rate,true);
  if (!price || price>c.purchaseLimit) return;
  const entry=catalogById.get(s.contentId??"")??extension(s.contentId??"");
  const device=product?.recipe.kind;
  const category=device==="potion" || device==="scroll" || device==="wand"?device:
    kind(entry?.type==="gear"?entry.subtype:s.kind==="gear"?"gear":"armor");
  const {name,description,aliases}=itemView(item);
  const cl=entry?.type==="gear"?("pack" in entry?entry.cl:entry.magic?.cl):undefined;
  return {key:item.id,name,description,terms:normalize([name,item.name,...aliases].join(" ")),category,cl:product?.recipe.cl??cl??0,
    price,state:"sell",remaining:s.quantity,tradeGood};
}
