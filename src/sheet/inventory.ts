import { animal, animalStats } from "../character/companion";
import { coins, load, type Wallet } from "../character/rules";
import { stature } from "../character/stature";
import { sealedLocaleItem } from "../content/actor-locale";
import { catalogById } from "../content/catalog";
import { canEquip, gearSlot, wornGear } from "../content/crb2/gear";
import { byOrder } from "../content/order";
import { gearGroup } from "../content/ordering";
import { itemView } from "../content/view";
import { gold, total, wallet } from "../economy/pricing";
import { tradable } from "../economy/trade";
import { extension } from "../governance/registry";
import { freeItem } from "../hud/free";
import { scope } from "../lab/authority";
import { appearance } from "../qol/appearance";
import { canAttempt } from "../qol/identify";
import { carriedInventory, followerLoad, loadMode } from "../quarter/load";
import type { Cell, Cells, SheetContext, SheetGroup, SheetRow, WidgetData, WidgetDef } from "./contract";
import { inventoryActions, unique } from "./inventory-actions";
import type { GearCategory } from "./inventory-create-data";
import { capacity, movable, packing, packingFlag } from "./inventory-packing";

type Item=foundry.documents.Item;
const categories=[
  ["weapons","武器","Weapons","weapon","weapon"],
  ["armor","防具与盾牌","Armor & shields","armor","armor"],
  ["wondrous","奇物与衣物","Wondrous items & clothing","magic","magic"],
  ["consumables","消耗品","Consumables","consumable","consumable"],
  ["containers","容器","Containers","supply","container"],
  ["loot","战利品与杂物","Loot & supplies","supply","loot"]
] as const;
type Group=typeof categories[number][0];

export const inventoryDefs:readonly WidgetDef[]=[
  {id:"wealth",cn:"财富",en:"Wealth",fields:[
    ["pp","铂币 PP","PP"],["gp","金币 GP","GP"],["gp-up","金币换算","Convert GP"],
    ["sp","银币 SP","SP"],["sp-up","银币换算","Convert SP"],["cp","铜币 CP","CP"],["cp-up","铜币换算","Convert CP"],
    ["cash","现金总值","Cash"],["coin-weight","硬币重量","Coin weight"]
  ]},
  {id:"inventory-grouped",cn:"背包",en:"Inventory",fields:[
    ["addItem","添加物品","Add item"],["search","搜索","Search"],["category","分类","Category"],
    ["drop","卸下行囊","Drop packs"],["recover","拾回行囊","Pick up packs"]
  ],columns:[
    ["name","名称","Item"],["less","减少","Decrease"],["quantity","数量","Quantity"],["more","增加","Increase"],
    ["slot","槽位","Slot"],["use","使用","Use"],["value","总价","Value"],["weight","总重","Weight"],
    ["identified","鉴定","Identification"],["carried","携带","Carried"],["equipped","装备","Equipped"],
    ["charges","充能 / 次数","Charges / uses"],["container","所在容器","Container"],["split","拆分堆叠","Split stack"],
    ["give","赠予队友","Give to teammate"],["edit","编辑","Edit"]
  ],tools:[["add","添加物品","Add item"],["browse","浏览合集","Browse"],["shields","浏览盾牌","Browse shields"],["accessories","防具附件","Armor accessories"]]},
  {id:"encumbrance",cn:"负重与搬运",en:"Encumbrance & lifting",fields:[
    ["weight","总重","Weight"],["assets","已知资产","Known wealth"],["carried-value","随身资产","Carried wealth"],
    ["band","负重","Load"],["light","轻载","Light"],["medium","中载","Medium"],["heavy","重载","Heavy"],
    ["overhead","举过头顶","Lift overhead"],["lift","离地搬运","Lift off ground"],["drag","推拉拖拽","Push / drag"]
  ]}
];

function category(item:Item):Group {
  if (sealedLocaleItem(item)) return "loot";
  if (capacity(item)!=null) return "containers";
  const s=item.system,key=s.contentId??"",entry=catalogById.get(key);
  const base=entry?.type==="gear"?entry:undefined;
  const spec=base?undefined:extension(key);
  if (base?.weapon?.category==="ammunition") return "loot";
  if (base?.subtype==="accessory") return "armor";
  switch (s.details?.category) {
    case "weapon": return "weapons";
    case "armor": case "shield": return "armor";
    case "magic": return "wondrous";
    case "consumable": return "consumables";
    case "loot": return "loot";
  }
  if (base?.category==="clothing") return "wondrous";
  const group=gearGroup(base?.subtype??spec?.subtype??s.kind,base?.category,s.product?.recipe?.kind);
  switch (group) {
    case "weapon": return "weapons";
    case "armor": case "shield": case "accessory": return "armor";
    case "magic": return "wondrous";
    case "consumable": return "consumables";
    default: return "loot";
  }
}

function slot(ctx:SheetContext,item:Item) {
  const s=item.system;
  const key=gearSlot(s)??s.product?.recipe?.slot;
  if (!key || key==="none") return;
  const names:Record<string,string>={weapon:"武器",armor:"护甲",shield:"盾牌",hand:"持用",belt:"腰",body:"身",chest:"胸",eyes:"眼",feet:"足",
    hands:"手",head:"头",headband:"额",neck:"颈",ring:"戒",shoulders:"肩",wrists:"腕"};
  if (Object.hasOwn(names,key)) return {text:ctx.say(names[key],key)};
  return {text:key};
}

export function armorFailure(ctx:SheetContext):number|null {
  if (ctx.actor.system.activePolymorph?.mechanics?.meld) return 0;
  const visible=new Set(ctx.items);
  const gear=[...ctx.actor.items].filter(i=>i.type==="gear");
  if (gear.some(i=>!visible.has(i))) return null;
  const worn=wornGear(gear.filter(i=>!sealedLocaleItem(i)).sort(byOrder).map(i=>i.system));
  if (!ctx.hero && (["armor","shield"] as const).some(kind=>
    ctx.actor.system.magic?.[kind]>0 && !worn.some(s=>s.kind===kind))) return null;
  let result=0;
  for (const s of worn) {
    if (s.kind!=="armor" && s.kind!=="shield") continue;
    if (s.details?.category===s.kind && s.details.failure!=null) {
      const failure=s.details.failure;
      if (!Number.isInteger(failure) || failure<0 || failure>100) return null;
      result+=failure;
      continue;
    }
    const e=catalogById.get(s.contentId??"");
    if (e?.type!=="gear" || e.subtype!==s.kind || !e.armor) return null;
    result+=e.armor.failure;
  }
  return result;
}

type Commands=ReturnType<typeof inventoryActions>;
function wealth(ctx:SheetContext,cash:Wallet,actions:Commands):Cells {
  const writable=actions.mutable || actions.trade;
  const fields:Cells={cash:{text:gold(total(cash))},
    "coin-weight":{text:`${coins.reduce((sum,k)=>sum+cash[k],0)/50} lb`,detail:ctx.say("50 枚 = 1 磅","50 coins = 1 lb")}};
  for (const k of coins) {
    const text=String(cash[k]);
    fields[k]=writable?{text,input:"number",min:0,value:text,run:v=>actions.coin(k,v)}:{text};
    if (k!=="pp" && writable && game.settings.get(scope,"economy") && !game.settings.get(scope,"externalTrade"))
      fields[`${k}-up`]={text:`↑ ${k.toUpperCase()}`,disabled:cash[k]<10,run:()=>actions.convert(k)};
  }
  return fields;
}

function carriedLoad(ctx:SheetContext) {
  if (ctx.hero) return ctx.hero.enc;
  const a=ctx.actor,s=a.system,body=stature(a),pet=animal(s);
  const follower=followerLoad(a,body,pet?animalStats(pet,body,s).score.str:undefined);
  if (follower) return follower;
  const str=s.npcScores?.str;
  if (str==null) return;
  const bag=carriedInventory(a);
  return load(Math.max(0,str+body.str+(bag.boosts?.str??0)-(s.abilityDrain?.str??0)),body.current,bag);
}

// The model permits stacks whose total in copper exceeds Number.MAX_SAFE_INTEGER.
const worth=(item:Item)=>BigInt(item.system.price)*BigInt(item.system.quantity);
const money=(cp:bigint)=>`${cp/100n}.${String(cp%100n).padStart(2,"0")} gp`;
const weight=(item:Item,unit=item.system.weight)=>Math.round(unit*100)*item.system.quantity;
const pounds=(n:number)=>`${n} lb`;
function encumbrance(ctx:SheetContext,items:Item[],cash:Wallet,complete:boolean,weights:Map<string,number>):Cells {
  const {actor:a,say}=ctx;
  const stock=a.type==="loot" || a.system.venue==="loot";
  const known=items.filter(i=>!sealedLocaleItem(i));
  const hidden=!complete || known.length!==items.length;
  const assets=(list:Item[])=>money(list.reduce((sum,i)=>sum+worth(i),BigInt(total(cash))))+(hidden?" + ?":"");
  const fields:Cells={assets:{text:assets(known)}};
  if (!stock) fields["carried-value"]={text:assets(known.filter(i=>i.system.carried))};
  // Even a total or a progress bar can disclose the quantity of an unidentified stack.
  if (hidden) return {...fields,weight:{text:"—",detail:say("含未公开物品","Undisclosed items")}};
  const enc=stock?undefined:carriedLoad(ctx);
  const mode=loadMode();
  const hundredths=known.reduce((n,i)=>n+(stock || i.system.carried?weight(i,weights.get(i.id)):0),
    coins.reduce((n,k)=>n+cash[k]*2,0));
  fields.weight={text:pounds(enc?.weight??(!stock && mode==="off"?0:hundredths/100))};
  if (!enc) return fields;
  const labels={light:say("轻载","Light"),medium:say("中载","Medium"),heavy:say("重载","Heavy"),over:say("超载","Overloaded")};
  fields.band={text:mode==="off"?say("免算","Off"):labels[enc.category],tone:enc.category==="over"?"danger":"muted"};
  (["light","medium","heavy"] as const).forEach((key,index)=>{
    const max=enc.limits[index];
    fields[key]={text:`${enc.weight} / ${pounds(max)}`,active:enc.category===key,
      tone:enc.weight>max?"danger":enc.category===key?"success":"muted",progress:max>0?{value:Math.min(max,enc.weight),max}:undefined};
  });
  const heavy=enc.limits[2];
  return {...fields,overhead:{text:pounds(heavy)},lift:{text:pounds(heavy*2)},drag:{text:pounds(heavy*5)}};
}

const filters=new WeakMap<SheetContext["actor"],{viewer:LabUser;search:string;group:string}>();
const normalize=(value:string)=>value.normalize("NFKC").trim().toLowerCase();
export function inventoryWidgets(ctx:SheetContext):Record<string,WidgetData> {
  const {actor:a,viewer,say}=ctx;
  const items=ctx.items.filter(i=>i.type==="gear").sort(byOrder);
  const visible=new Set(items),complete=[...a.items].every(i=>i.type!=="gear" || visible.has(i));
  const known=items.filter(i=>!sealedLocaleItem(i));
  const stock=a.type==="loot" || a.system.venue==="loot";
  const bags=packing(known,stock?undefined:packingFlag(a)),actions=inventoryActions(ctx,items,bags,complete);
  const containers=known.filter(i=>capacity(i)!=null && movable(i) && i.system.quantity===1);
  const views=new Map(known.map(i=>[i,itemView(i)]));
  const name=(item:Item)=>views.get(item)?.name??appearance(item.system);
  const state=filters.get(a);
  const filter=state?.viewer===viewer?state:{viewer,search:"",group:""};
  function change(key:"search"|"group",value="") {
    ctx.verify();
    filters.set(a,{...filter,[key]:value.slice(0,120)});
    ctx.refresh();
  }
  const all=say("全部","All");
  const add=(type?:GearCategory):Cell|undefined=>actions.trade?
    {text:say("+ 添加物品","+ Add item"),run:()=>actions.add(type)}:undefined;
  const fields:Cells={
    addItem:add(categories.find(([id])=>id===filter.group)?.[4]),
    search:{text:filter.search,input:"text",value:filter.search,run:value=>change("search",value)},
    category:{text:filter.group||all,input:"select",value:filter.group,options:[{value:"",label:all},
      ...categories.map(([value,cn,en])=>({value,label:say(cn,en)}))],run:value=>change("group",value)}
  };
  const groups=new Map<Group,SheetGroup>();
  function browse(type:string,text:string):Cell {
    return {text,run:()=>{ctx.verify();return ctx.browse(type);}};
  }
  for (const [id,cn,en,type,profile] of categories) {
    const tools:Cells={add:add(profile),browse:browse(type,say("浏览合集","Browse"))};
    if (id==="armor") {
      tools.shields=browse("shield",say("盾牌","Shields"));
      tools.accessories=browse("accessory",say("附件","Accessories"));
    }
    groups.set(id,{id,title:say(cn,en),tools,rows:[]});
  }
  if ((actions.mutable || actions.trade) && actions.canPack && a.type!=="loot" && a.system.venue!=="loot") {
    for (const carried of [false,true]) {
      const roots=containers.filter(i=>i.isOwner && !bags.parents.has(i.id) && i.system.carried!==carried &&
        bags.branch(i).every(child=>child.isOwner));
      if (roots.length) fields[carried?"recover":"drop"]={text:carried?say("拾回行囊","Pick up packs"):say("卸下行囊","Drop packs"),
        run:()=>actions.carry(roots,carried)};
    }
  }
  function row(item:Item):SheetRow {
    const id=item.id,s=item.system;
    if (sealedLocaleItem(item)) {
      const canIdentify=s.identified===false && !!s.seal && (ctx.gm?actions.mutable:!viewer.isGM && canAttempt(item));
      return {id:`masked-${items.indexOf(item)}`,cells:{name:{text:appearance(s)},identified:{text:canIdentify?
        ctx.gm?say("揭示","Reveal"):say("申请鉴定","Request appraisal"):say("未鉴定","Unidentified"),
        run:canIdentify?()=>actions.identify(item):undefined}}};
    }
    const owned=item.isOwner && !s.reserved && !item.getFlag?.(scope,"locked");
    const writable=actions.mutable && owned;
    const packed=bags.parents.get(id),filled=bags.children.has(id);
    const portable=(actions.mutable || actions.trade) && owned && actions.canPack && movable(item);
    const exchange=actions.trade && owned && complete && !packed && !filled;
    const stack=(writable || exchange) && !s.equipped && !unique(item) && !filled;
    const quantity=String(s.quantity),carried=s.carried,equipped=s.equipped;
    const limit=stock?undefined:capacity(item);
    const effective=bags.weights.get(id),percent=s.details?.weightPercent??(s.details?.capacity==null && Number.isFinite(limit)?0:100);
    const detail=[bags.overloaded.has(id)?say("已超载，内容物不减重","Over capacity; no weight reduction"):
      limit!=null?`${Number.isFinite(limit)?`${limit} lb · `:""}${say("内容物重量","Contents weigh")} ${percent}%`:"",
      effective!=null?`${say("原重","Original weight")} ${pounds(weight(item)/100)}`:""].filter(Boolean).join(" · ")||undefined;
    const cells:Cells={
      name:{text:name(item),image:item.img,run:()=>actions.open(item),detail:s.reserved?say("已保留","Reserved"):undefined},
      quantity:stack?{text:quantity,value:quantity,input:"number",min:0,run:v=>actions.quantity(item,v)}:{text:quantity},
      slot:slot(ctx,item),value:{text:money(worth(item))},weight:{text:pounds(weight(item,effective)/100),detail,tone:bags.overloaded.has(id)?"danger":undefined},
      carried:{text:carried?say("随身","Carried"):say("卸下","Dropped"),active:carried,
        run:portable && !packed?()=>actions.carry([item],!carried):undefined},
      identified:{text:say("已鉴定","Identified"),active:true,run:writable && movable(item) && !packed && !filled?()=>actions.mask(item):undefined}
    };
    if (stack) {
      if (s.quantity>0) cells.less={text:"−1",run:()=>actions.quantity(item,"-1")};
      if (s.quantity<1000000) cells.more={text:"+1",run:()=>actions.quantity(item,"+1")};
      if (writable && !packed) cells.edit={text:say("编辑","Edit"),run:()=>actions.editor(item)};
    }
    if (exchange && carried && movable(item) && tradable(item) && (!unique(item) || s.quantity===1)) {
      if (stack && s.quantity>1) cells.split={text:say("拆分","Split"),run:()=>actions.transfer(item,"split")};
      cells.give={text:say("赠予","Give"),run:()=>actions.transfer(item,"give")};
    }
    const target=gearSlot(s);
    if (equipped || target && target!=="none") {
      const available=equipped || carried && s.quantity>0 && complete && (known.length!==items.length || canEquip(a,id,s));
      cells.equipped={text:equipped?say("卸装","Unequip"):say("装备","Equip"),active:equipped,
        run:(writable || exchange) && !packed && !filled && !stock && available?()=>actions.wear(item):undefined};
    }
    if (portable && containers.length) {
      const subtree=new Set(bags.branch(item)),outside=say("不装袋","Outside");
      const options=containers.filter(i=>i.isOwner && !subtree.has(i) && i.system.carried===carried)
        .map(i=>({value:i.id,label:name(i)}));
      if (options.length || packed) cells.container={text:options.find(o=>o.value===packed)?.label??outside,input:"select",
        value:packed??"",options:[{value:"",label:outside},...options],run:value=>actions.move(item,value)};
    }
    if (s.details?.charges!=null) cells.charges={text:`${s.details.charges} / ${s.details.maximum??"—"}`};
    if (s.product || s.technique) {
      const tile=ctx.editable && (a.type==="character" || a.type==="npc") && (!a.system.venue || a.system.venue==="none") &&
        carried && !s.reserved && s.quantity>0?freeItem(a,item):undefined;
      if (s.product?.recipe?.kind==="wand") cells.charges={text:`${s.product.charges} / 50`};
      else if (tile?.count) cells.charges={text:tile.count};
      if (!item.getFlag?.(scope,"locked") && tile?.run && (ctx.mode==="free" || ctx.mode==="turn" && tile.key.startsWith("device:")))
        cells.use={text:say("使用","Use"),run:()=>actions.use(item)};
    }
    return {id,cells,children:bags.children.get(id)?.map(row)};
  }
  const needle=normalize(filter.search);
  for (const item of items) {
    if (bags.parents.has(item.id)) continue;
    const group=groups.get(category(item))!;
    if (needle && !bags.branch(item).some(i=>normalize([name(i),...views.get(i)?.aliases??[]].join(" ")).includes(needle))) continue;
    group.rows.push(row(item));
  }
  const cash=wallet.safeParse(a.system.wallet);
  return {
    wealth:{fields:cash.success?wealth(ctx,cash.data,actions):{}},
    "inventory-grouped":{fields,groups:[...groups.values()].filter(g=>!filter.group || g.id===filter.group)},
    encumbrance:{fields:cash.success?encumbrance(ctx,items,cash.data,complete,bags.weights):{}}
  };
}
