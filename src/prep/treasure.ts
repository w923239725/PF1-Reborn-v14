import { catalog, catalogById, packItem, type Entry } from "../content/catalog";
import { basic, exchange, itemDC, price, type Recipe } from "../economy/pricing";
import { corePack } from "../governance/sources";
import type { LootKind, Treasure } from "./model";

type Item=Treasure["items"][number];
type ItemKind=Exclude<LootKind,"coins">;
type Gear=Extract<Entry,{type:"gear"}>;
type Offer={price:number;item:(cn:boolean)=>Item;device?:true};

const equipment=catalog.filter((entry):entry is Gear=>entry.type==="gear" && entry.price>0);
const curios=new Set(["supply-bell","supply-fishhook","supply-hourglass","supply-inkpen","supply-merchants-scale",
  "supply-mirror","supply-sealing-wax","supply-sewing-needle","supply-signal-whistle","supply-signet-ring","supply-whetstone"]);
function category(e:Gear):ItemKind {
  if (e.subtype==="magic" || e.contentId==="supply-everburning-torch") return "magic";
  if (e.category==="alchemical") return "consumables";
  return curios.has(e.contentId)?"curios":"gear";
}
function native(e:Gear):Offer {
  return {price:e.price,item:cn=>{
    const {system}=packItem(e);
    return {type:"gear",name:cn?e.cn.name:e.en.name,system:{...system,summary:cn?e.cn.description:system.summary,reserved:""}};
  }};
}

// Representative appraisals, not a random treasure table or spell components.
// AoN CRB anchors: Magic Mouth, Continual Flame, Secret Chest, Binding, Instant Summons, Raise Dead.
const valuables=[
  [10,"Polished jade chip","抛光玉片"],
  [50,"Rose-cut ruby","玫瑰切面红宝石"],
  [50,"Miniature inlaid chest","微雕镶纹匣"],
  [100,"Gold filigree brooch","金丝花纹胸针"],
  [500,"Oval-cut opal","椭圆切面欧泊"],
  [1000,"Star-cut sapphire","星形切面蓝宝石"],
  [5000,"Faceted clear diamond","多面净钻"]
] as const;
function gems(source:{sourceBook:Gear["sourceBook"];sourcePack:string}):Offer[] {
  return valuables.map(([gp,en,cn])=>({price:gp*100,item:zh=>({type:"gear",name:zh?cn:en,
    system:{...source,kind:"gear",price:gp*100,carried:true,equipped:false,reserved:""}})}));
}

// Use only approved CRB spell bindings with no priced crafting component.
const recipes=[
  ["scroll","guidance","cleric"],
  ["scroll","cure-light-wounds","cleric"],
  ["scroll","mage-armor","wizard"],
  ["scroll","haste","wizard"],
  ["potion","cure-light-wounds","cleric"],
  ["potion","shield-of-faith","cleric"],
  ["potion","barkskin","druid"],
  ["potion","fly","wizard"]
] as const;
const devices=recipes.map(([kind,spell,book])=>{
  const entry=catalogById.get(spell);
  if (entry?.type!=="spell" || entry.sourceBook.id!=="crb" || entry.sourcePack!==corePack)
    throw new Error(`Unknown CRB loot spell: ${spell}`);
  const formula:Recipe={...basic,kind,spell,book,slot:"none",enhancement:0,cl:20};
  formula.cl=price(formula).minimum;
  const {market,charges,circle}=price(formula);
  const {sourceBook,sourcePack}=entry;
  const offer:Offer={price:market,device:true,item:cn=>{
    const name=cn?`${kind==="scroll"?"卷轴":"药水"}：${entry.cn.name}`:
      `${kind==="scroll"?"Scroll":"Potion"}: ${entry.en.name}`;
    return {type:"gear",name,system:{sourceBook,sourcePack,kind:"gear",price:market,
      carried:true,equipped:false,reserved:"",product:{recipe:{...formula},charges,dc:itemDC(circle)}}};
  }};
  return {spell,offer};
});

const maxStacks=10,maxStack=6,maxUnits=30;

export function treasure(gp:number,kinds:readonly LootKind[],allowed:(id:string)=>boolean,random:()=>number=Math.random):Treasure {
  if (!Number.isFinite(gp) || gp<0 || gp>1_000_000) throw new RangeError("budget");
  // Keep exact decimal budgets such as 1.15, but never round a partial copper up.
  const cents=Math.round(gp*100);
  const budget=Math.max(0,cents-Number(cents/100>gp));
  const selected=new Set(kinds);
  const pools=new Map<ItemKind,Offer[]>();
  const decisions=new Map<string,boolean>();
  const permitted=(id:string)=>{
    if (!decisions.has(id)) decisions.set(id,allowed(id));
    return decisions.get(id);
  };
  const add=(kind:ItemKind,offer:Offer)=>{
    const pool=pools.get(kind);
    if (pool) pool.push(offer);
    else pools.set(kind,[offer]);
  };
  for (const e of equipment) {
    const kind=category(e);
    if (selected.has(kind) && e.price<=budget && permitted(e.contentId)) add(kind,native(e));
  }
  if (selected.has("consumables")) for (const {spell,offer} of devices)
    if (offer.price<=budget && permitted(spell)) add("consumables",offer);
  if (selected.has("gems") && budget>=valuables[0][0]*100) {
    // The predicate takes IDs only. A real resource from the same book and pack
    // must pass; an unregistered gemstone cannot prove availability of either.
    const witness=equipment.find(e=>e.sourceBook.id==="crb" && e.sourcePack===corePack && permitted(e.contentId));
    if (witness) for (const offer of gems({sourceBook:witness.sourceBook,sourcePack:witness.sourcePack}))
      if (offer.price<=budget) add("gems",offer);
  }

  const groups=[...pools.values()].map(list=>list.sort((a,b)=>a.price-b.price)).sort((a,b)=>a[0].price-b[0].price);
  const covered:Offer[][]=[];
  let minimum=0;
  for (const group of groups) {
    if (minimum+group[0].price>budget) break;
    covered.push(group);
    minimum+=group[0].price;
  }
  const hasCoins=selected.has("coins");
  const coinReserve=Number(hasCoins && minimum<budget);
  let remaining=budget-coinReserve,units=0;
  const stacks=new Map<Offer,number>();
  const take=(offer:Offer,n:number)=>{
    stacks.set(offer,(stacks.get(offer)??0)+n);
    remaining-=offer.price*n;
    units+=n;
  };
  const pick=(offers:Offer[])=>{
    const roll=random();
    const index=Number.isFinite(roll)?Math.min(offers.length-1,Math.max(0,Math.floor(roll*offers.length))):0;
    return offers[index];
  };

  // Hold back the cheapest entry in every later category before spending on variety.
  for (const [i,group] of covered.entries()) {
    minimum-=group[0].price;
    const affordable=group.filter(o=>o.price<=remaining-minimum);
    const nativeDevices=affordable.filter(o=>o.device);
    const pool=nativeDevices.length?nativeDevices:affordable;
    const share=Math.max(pool[0].price,Math.floor(remaining/(covered.length-i)));
    take(pick(pool.filter(o=>o.price<=share)),1);
  }

  const offers=covered.flat();
  while (remaining>0 && units<maxUnits) {
    const affordable=offers.filter(o=>o.price<=remaining &&
      (stacks.has(o)?stacks.get(o)!<maxStack:stacks.size<maxStacks));
    if (!affordable.length) break;
    const high=Math.max(...affordable.map(o=>o.price));
    const offer=pick(affordable.filter(o=>o.price>=high/2));
    take(offer,Math.min(maxStack-(stacks.get(offer)??0),maxUnits-units,Math.floor(remaining/offer.price)));
  }

  const cn=typeof game!=="undefined" && game.i18n?.lang==="cn";
  const items=[...stacks].map(([offer,quantity])=>{
    const item=offer.item(cn);
    return {...item,system:{...item.system,quantity}};
  });
  const unspent=remaining+coinReserve;
  const wallet=exchange({pp:0,gp:0,sp:0,cp:0},hasCoins?unspent:0);
  return {wallet,items,total:hasCoins?budget:budget-unspent};
}
