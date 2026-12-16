import { z } from "zod";
import { catalogById, normalize, packItem, type Entry } from "../../content/catalog";
import { language, localizeEntry } from "../../content/locale";
import { gearDescription } from "../../content/crb2/gear";
import { itemView } from "../../content/view";
import { itemRefs } from "../../governance/changes";
import { decision } from "../../governance/policy";
import { extension, resources, sourceOf } from "../../governance/registry";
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
const devices=new WeakMap<Spell,Offer[]>();
function devicesFor(e:Spell) {
  const cached=devices.get(e);
  if (cached) return cached;
  const offers:Offer[]=[];
  if (!e.bindings) return offers;
  for (const category of ["potion","scroll","wand"] as const) {
    const binding=e.bindings.filter(b=>validCircle(category,e.contentId,b.level))
      .map(b=>({...b,cl:minimumCL(b.book,b.level)}))
      .sort((a,b)=>(a.level||.5)*a.cl-(b.level||.5)*b.cl || a.book.localeCompare(b.book))[0];
    if (!binding) continue;
    const {cl,book,level}=binding;
    const recipe:Recipe={...basic,kind:category,slot:"none",enhancement:0,book,cl,spell:e.contentId};
    const {market,charges}=price(recipe);
    const key=`${category}:${book}:${e.contentId}`;
    const product={recipe,charges,dc:itemDC(level)};
    offers.push({key,category,cl,circle:level,value:market,name:`${category} · ${e.en.name}`,
      cn:`${{potion:"魔药",scroll:"卷轴",wand:"魔杖"}[category]} · ${e.cn.name}`,
      description:`${book} ${level} · ${e.en.description}`,zh:`${book} ${level} · ${e.cn.description}`,
      system:{price:market,product,kind:"gear",weight:0,summary:e.en.description}});
  }
  devices.set(e,offers);
  return offers;
}

const indexFields=["contentId","sourceBook","sourcePack","price","weight","kind","defense","dexCap","penalty","restrictive","heavy","reserved","product"].map(k=>`system.${k}`);
export async function loadGearIndexes(user:LabUser,key?:string) {
  const packs=new Set<string>();
  for (const e of key?[extension(key)]:resources()) if (e?.type==="gear" && "pack" in e)
    packs.add(`${e.sourcePack}.${e.pack}`);
  for (const id of packs) {
    const pack=game.packs.get(id);
    if (pack && readable(pack,user)) await pack.getIndex({fields:indexFields});
  }
}

const baseFields=z.object({
  price:cp,weight:z.number().min(0).max(1000000),kind:z.enum(["gear","armor","shield"]).default("gear"),
  defense:z.int().min(0).max(99).default(0),dexCap:z.int().min(-1).max(99).default(-1),
  penalty:z.int().min(0).max(99).default(0),restrictive:z.boolean().default(false),heavy:z.boolean().default(false)
});
function gear(key:string,user:LabUser,check:Check):Offer|undefined {
  const e=catalogById.get(key)??extension(key);
  if (e?.type!=="gear" || check(e).availability!=="allowed") return;
  const category=kind(e.subtype);
  const common={key,category,name:e.en.name,cn:e.cn.name,description:e.en.description,zh:e.cn.description};
  if ("pack" in e) {
    const pack=game.packs.get(`${e.sourcePack}.${e.pack}`);
    if (!game.modules.get(e.sourcePack)?.active || !readable(pack,user)) return;
    const row=pack?.index?.get(e.docId),s=row?.system;
    if (row?.type!=="gear" || !s || s.contentId!==key || s.sourcePack!==e.sourcePack ||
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
      item.system.contentId || item.system.product || item.system.reserved || item.system.equipped ||
      item.system.technique || item.system.house?.entries.length || check(item.system).availability!=="allowed") return;
  const fields=baseFields.safeParse(item.system);
  if (!fields.success) return;
  const {name,description}=itemView(item);
  return {key,name,cn:name,category:kind(fields.data.kind),description,zh:description,
    cl:0,value:fields.data.price,system:{...fields.data,...sourceOf(item.system),summary:description}};
}

export function offer(key:string,user:LabUser,check:Check):Offer|undefined {
  if (key.startsWith("world:")) return world(key,user,check);
  if (!key.includes(":")) return gear(key,user,check);
  const id=key.split(":")[2];
  const spell=catalogById.get(id)??extension(id);
  if (spell?.type!=="spell" || !byId.has(id) || check(spell).availability!=="allowed") return;
  const collection="pack" in spell?`${spell.sourcePack}.${spell.pack}`:`${scope}.spells`;
  if ("pack" in spell && !game.modules.get(spell.sourcePack)?.active || !readable(game.packs.get(collection),user)) return;
  return devicesFor(spell).find(device=>device.key===key);
}

export function keys(config:Shop) {
  const ids:string[]=[];
  const includeDevices=config.categories.some(k=>k==="potion" || k==="scroll" || k==="wand");
  for (const e of resources()) {
    if (e.type==="gear") ids.push(e.contentId);
    if (includeDevices && e.type==="spell") {
      for (const d of devicesFor(e)) if (config.categories.includes(d.category)) ids.push(d.key);
    }
  }
  return [...ids,...config.specialStock.filter(s=>s.key.startsWith("world:")).map(s=>s.key)];
}

export function listing(shop:Actor,c:Shop,o:Offer,zh=language()==="cn"):Listing|undefined {
  const lot=c.specialStock.find(s=>s.key===o.key);
  if (!c.categories.includes(o.category) || o.cl>c.maxCL || o.value>c.maxPrice || !lot && o.key.startsWith("world:")) return;
  const permanent=!o.cl && c.mundane || o.value<=c.alwaysBelow;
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
      item.getFlag(scope,"locked") || itemRefs(s).some(r=>check(r).availability!=="allowed")) return;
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
  return {key:item.id,name,description,terms:normalize([name,item.name,...aliases].join(" ")),category,cl:product?.recipe.cl??0,
    price,state:"sell",remaining:s.quantity,tradeGood};
}
