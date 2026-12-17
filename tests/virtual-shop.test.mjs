import { afterEach, expect, it, vi } from "vitest";
import { readFileSync } from "node:fs";
import sample from "../integrations/pf1-reborn-sample-pack/module.json";
import { registerContentPack } from "../src/governance/registry";
import { emptyPolicy } from "../src/governance/policy";
import { commit, goods, ledger, sold, undo, walletStep } from "../src/economy/ledger";
import { decide, pay, split, transfer } from "../src/economy/trade";
import { charge, usesLeft, writeCharge } from "../src/lab/capacity";
import { gear, initCharacter, wallet } from "../src/character/sheet";
import { initRules } from "../src/character/editor";
import { openShop } from "../src/economy/shop/browser";
import { initMarket } from "../src/economy/shop/panel";
import { total } from "../src/economy/pricing";
import { categories, filterShelf, preset, settlementsKeys, unitPrice } from "../src/economy/shop/config";
import { configure, createShop, restock, store } from "../src/economy/shop/store";
import { request, approveMarket, quoteVirtualShop, shelf } from "../src/economy/shop/orders";
import { protectedPath } from "../src/character/actor";
import { device } from "../src/spells/consumable";

const scope="pf1-reborn",packId="world.rebornledger",bag="gear-backpack",cloak="magic-cloak-of-resistance-1";
const id=n=>String(n).padStart(16,"0");
const copy=structuredClone;
afterEach(()=>{vi.unstubAllGlobals();vi.restoreAllMocks();});
function fixture() {
  let seq=100;
  const randomID=()=>id(seq++);
  const settings={economy:true,externalTrade:false,labGM:id(1),governance:emptyPolicy()};
  const gm={id:id(1),isGM:true,active:true,name:"Referee"},pc={id:id(2),isGM:false,active:true,name:"Client"};
  const users=new Map([[gm.id,gm],[pc.id,pc]]);
  const actors=new Map(),messages=new Map();
  const config=preset("smallTown",randomID());
  let log=[];
  const doc={getFlag:()=>copy(log),update:vi.fn(async patch=>{log=copy(Object.values(patch)[0]);return doc;})};
  const packs=new Map([[packId,{metadata:{packageType:"world"},ownership:{PLAYER:"NONE",TRUSTED:"NONE",ASSISTANT:"NONE"},
    testUserPermission:u=>u.isGM,locked:false,documentName:"JournalEntry",getDocument:async()=>doc,getDocuments:async()=>[doc],set:vi.fn()}]]);
  for(const name of ["content","spells"])packs.set(`${scope}.${name}`,{visible:true,documentName:"Item",testUserPermission:()=>true});
  const flags={
    getFlag(_,key){return key.split(".").reduce((obj,k)=>obj?.[k],this.flags)},
    async update(patch){
      for (const [key,v] of Object.entries(patch)){
        if(key.startsWith("flags.")){
          const parts=key.split(".").slice(2),end=parts.pop().replace(/^==/,"");
          const target=parts.reduce((o,k)=>o[k]??={},this.flags);
          if(end.startsWith("-="))delete target[end.slice(2)];
          else target[end]=copy(v);
        }else if(key==="system.wallet")this.system.wallet=copy(v);
        else this[key.replace(/^==/,"")]=copy(v);
      }
      return this;
    }
  };
  class Item {
    constructor({type="gear",name,system,img="icons/svg/item-bag.svg",flags:data,_id=randomID()}){
      Object.assign(this,flags,{type,name,system:{reserved:"",equipped:false,carried:true,quantity:1,...copy(system)},
        img,id:_id,visible:true,flags:copy(data?.[scope]??{}),_stats:{modifiedTime:1}});
    }
    testUserPermission(){return this.visible;}
    toObject(){return {system:copy(this.system)};}
  }
  const actor=(n,type="character")=>{
    const a={...flags,id:id(n),uuid:`Actor.${id(n)}`,type,name:`Actor ${n}`,flags:{},visible:true,isOwner:true,prototypeToken:{hidden:false},
      testUserPermission:(u,v)=>u.isGM || v==="OBSERVER" || n===3,items:[],
      system:{wallet:{pp:0,gp:15000,sp:0,cp:0},venue:type==="npc"?"market":"none"},
      createEmbeddedDocuments:vi.fn(async(_,rows)=>rows.map(row=>{
        const item=new Item(row);item.parent=a;a.items.push(item);return item;
      })),
      deleteEmbeddedDocuments:vi.fn(async(_,ids)=>a.items.splice(a.items.findIndex(i=>i.id===ids[0]),1))};
    a.items.get=k=>a.items.find(i=>i.id===k);
    actors.set(a.id,a);return a;
  };
  const buyer=actor(3),other=actor(4),shop=actor(5,"npc");
  shop.flags.virtualShop=config;
  const roll=vi.fn(async()=>({total:75}));
  const confirm=vi.fn(async()=>true),input=vi.fn(async()=>({decision:"yes"}));
  const create=vi.fn(async data=>{
    const a=actor(seq++,"npc");a.flags=data.flags[scope];a.name=data.name;return a;
  });
  vi.stubGlobal("game",{actors,users,user:gm,messages,packs,modules:new Map(),items:[],combats:[],scenes:[],time:{worldTime:0},
    socket:{connected:true},settings:{settings:new Map([[`${scope}.governance`,{}]]),get:(_,k)=>settings[k]},
    i18n:{lang:"en",localize:k=>k}});
  const chat=vi.fn(async data=>{
    const msg={id:randomID(),author:game.user,isContentVisible:true,blind:false,whisper:data.whisper,
      getFlag:(_,k)=>data.flags[scope]?.[k]};
    messages.set(msg.id,msg);return msg;
  });
  vi.stubGlobal("ui",{notifications:{info:vi.fn(),warn:vi.fn()}});
  vi.stubGlobal("foundry",{utils:{randomID,escapeHTML:s=>s},applications:{api:{DialogV2:{confirm,input}}},
    dice:{Roll:class{constructor(formula){expect(formula).toBe("1d100");}evaluate(){return roll();}}},
    documents:{Actor:{create},Item,ChatMessage:{create:chat}}});
  const intent=(key=bag,action="buy",quantity=1)=>({shop:shop.id,buyer:buyer.id,key,action,quantity});
  const send=async v=>{
    const quote=await quoteVirtualShop(v);
    await request(v,quote);
    return [...messages.values()].at(-1);
  };
  const order=async v=>{game.user=pc;try{return await send(v);}finally{game.user=gm;}};
  const list=()=>shelf(shop.id,buyer.id);
  const latest=async()=>(await ledger()).at(-1);
  return {buyer,shop,other,actor,config,gm,pc,list,intent,send,order,latest,settings,confirm,input,roll,create,doc,Item};
}

it("applies all eight settlement defaults in integer cp and creates an empty carrier",async()=>{
  const {create,config}=fixture();
  expect(settlementsKeys().map(key=>{
    const c=preset(key,id(5));return [c.baseValue,c.purchaseLimit];
  })).toEqual([[5000,50000],[20000,100000],[50000,250000],[100000,500000],[200000,1000000],
    [400000,2500000],[800000,5000000],[1600000,10000000]]);
  await createShop("Hill",config);
  const data=create.mock.calls[0][0];
  expect(data.items).toBeUndefined();
  expect(JSON.stringify(data.flags[scope].virtualShop).length).toBeLessThan(600);
});
it("uses an in-memory bilingual shelf without creating items, applies price, CL and P10 on both quote and listing",async()=>{
  const {list,shop,config,settings,intent}=fixture();
  config.baseValue=config.maxPrice;config.mundane=true;
  const rows=(await list()).buy;
  expect(rows).toHaveLength(320);
  expect(filterShelf(rows,"背包","supply",200).map(x=>x.key)).toContain(bag);
  expect(filterShelf(rows,"BACKPACK","",200).map(x=>x.key)).toContain(bag);
  expect(shop.createEmbeddedDocuments).not.toHaveBeenCalled();
  config.categories=["magic"];config.maxCL=1;
  expect((await list()).buy.every(r=>r.category==="magic"&&r.cl<=1)).toBe(true);
  expect((await list()).buy.some(r=>r.key===cloak)).toBe(false);
  config.categories=["supply"];config.maxPrice=199;
  await expect(quoteVirtualShop(intent())).rejects.toThrow("Blocked");
  config.maxPrice=200;settings.governance.disabledBooks=["crb"];
  expect((await list()).buy).toEqual([]);
  settings.governance={...emptyPolicy(),bans:[{kind:"content",id:bag,reason:"House"}]};
  expect((await list()).buy.some(r=>r.key===bag)).toBe(false);
  await expect(quoteVirtualShop(intent())).rejects.toThrow("Blocked");
});
function samplePack(){
  game.modules.set(sample.id,{...sample,active:true});
  const manifest=copy(sample.flags[scope].contentPack);
  const ext=manifest.entries.find(e=>e.type==="gear");
  for(const p of sample.packs){
    const collection=`${sample.id}.${p.name}`;
    const pack={collection,visible:true,documentName:p.type,testUserPermission:()=>true,
      getIndex:vi.fn(async()=>[]),index:new Map()};
    if(p.name===ext.pack)pack.index.set(ext.docId,{type:"gear",system:{contentId:ext.contentId,sourcePack:sample.id,
      sourceBook:manifest.sourceBook,price:125,weight:1.5}});
    game.packs.set(collection,pack);
  }
  return {manifest,ext,pack:game.packs.get(`${sample.id}.${ext.pack}`)};
}
function spellPack(sourcePack,contentId,priority) {
  const collection=sourcePack+".spells",docId=sourcePack.padEnd(16,"x");
  const sourceBook={id:sourcePack,en:sourcePack,cn:sourcePack},label={name:"Test pulse",description:"Test"};
  const index=new Map(),pack={collection,documentName:"Item",visible:true,testUserPermission:()=>true,index,indexed:false,
    getIndex:vi.fn(async()=>{
      pack.indexed=true;
      if(!priority)index.set(docId,{type:"spell",system:{sourcePack,contentId,sourceBook}});
      return index.values();
    })};
  game.modules.set(sourcePack,{active:true});game.packs.set(collection,pack);
  const remove=registerContentPack({version:1,sourcePack,sourceBook,priority,replacesPacks:priority?["primary"]:[],
    entries:[{type:"spell",pack:"spells",contentId,docId,en:label,cn:label,bindings:[{book:"wizard",level:1}]}]});
  return {pack,remove};
}
it("P16BR2 skips a deleted spell instead of failing the whole scroll, wand and potion shelf",async()=>{
  const {config,list}=fixture();
  config.categories=[...categories];
  const base=spellPack("primary","primary--pulse",0),overlay=spellPack("higher","higher--pulse",10);
  try {
    await overlay.pack.getIndex();
    const keys=(await list()).buy.map(r=>r.key);
    expect(keys).toContain("scroll:wizard:primary--pulse");
    expect(keys).toContain(bag);
    expect(keys).not.toContain("scroll:wizard:higher--pulse");
  } finally {overlay.remove();base.remove();}
});
it.each([true,false])("P16BR2 first quote loads spell-only replacement indexes before fallback, same ID=%s",async same=>{
  const {config,intent}=fixture();
  config.categories=["scroll"];config.alwaysBelow=100000;
  const base=spellPack("primary","primary--pulse",0),overlay=spellPack("higher",same?"primary--pulse":"higher--pulse",10);
  try {
    const quote=await quoteVirtualShop(intent("scroll:wizard:primary--pulse"));
    expect(quote.price).toBe(2500);
    expect(overlay.pack.getIndex).toHaveBeenCalledOnce();
    expect(base.pack.getIndex).toHaveBeenCalledOnce();
  } finally {overlay.remove();base.remove();}
});
it("serves a registered extension through its readable index and removes it on unload",async()=>{
  const {list,intent,settings,config}=fixture();
  config.categories=[...categories];
  config.alwaysBelow=100000;
  const scroll=`scroll:wizard:${sample.id}--motes`;
  await expect(quoteVirtualShop(intent(scroll))).rejects.toThrow("Blocked");
  const {manifest,ext}=samplePack();
  const remove=registerContentPack(manifest);
  try {
    expect((await list()).buy.find(row=>row.key===ext.contentId).price).toBe(125);
    game.packs.get(`${scope}.spells`).visible=false;
    expect((await quoteVirtualShop(intent(scroll))).price).toBe(2500);
    settings.governance.disabledPacks=[sample.id];
    await expect(quoteVirtualShop(intent(scroll))).rejects.toThrow("Blocked");
    await expect(quoteVirtualShop(intent(ext.contentId))).rejects.toThrow("Blocked");
    settings.governance=emptyPolicy();
    game.packs.get(`${sample.id}.${ext.pack}`).visible=false;
    await expect(quoteVirtualShop(intent(scroll))).rejects.toThrow("Blocked");
    expect((await list()).buy.some(row=>row.key===ext.contentId)).toBe(false);
    game.packs.get(`${sample.id}.${ext.pack}`).visible=true;
  }finally{remove();}
  await expect(quoteVirtualShop(intent(scroll))).rejects.toThrow("Blocked");
  await expect(quoteVirtualShop(intent(ext.contentId))).rejects.toThrow("Blocked");
  const changed=copy(manifest);
  changed.entries.find(e=>e.type==="spell").bindings[0].level=2;
  const unload=registerContentPack(changed);
  try {expect((await quoteVirtualShop(intent(scroll))).price).toBe(15000);}
  finally{unload();}
});
it("reselects the cheapest permitted device binding for the shelf, quote and pending approval",async()=>{
  const {config,list,intent,order,settings,buyer}=fixture();
  config.categories=["scroll","wand"];config.alwaysBelow=1e6;
  const {manifest}=samplePack();
  const spell=manifest.entries.find(e=>e.type==="spell");
  spell.bindings.push({book:"cleric",level:2});
  const remove=registerContentPack(manifest);
  const scroll=`scroll:wizard:${spell.contentId}`,alternate=`scroll:cleric:${spell.contentId}`;
  const matches=async()=> (await list()).buy.filter(r=>r.key.endsWith(`:${spell.contentId}`)).map(r=>r.key);
  try {
    expect(await matches()).toEqual([scroll,`wand:wizard:${spell.contentId}`]);
    await expect(quoteVirtualShop(intent(alternate))).rejects.toThrow("Blocked");
    const pending=await order(intent(scroll));
    settings.governance.bans=[{kind:"content",id:"class-wizard",reason:""}];
    expect(await matches()).toEqual([alternate,`wand:cleric:${spell.contentId}`]);
    await expect(quoteVirtualShop(intent(scroll))).rejects.toThrow("Blocked");
    await expect(approveMarket(pending)).rejects.toThrow("Blocked");
    expect(buyer.items).toHaveLength(0);
    expect((await quoteVirtualShop(intent(alternate))).price).toBe(15000);
    settings.governance.disabledBooks=["crb"];
    expect(await matches()).toEqual([]);
    settings.governance=emptyPolicy();
    expect((await quoteVirtualShop(intent(scroll))).price).toBe(2500);
  }finally{remove();}
});
it("skips inactive and disabled indexes, isolates a failed pack without serving stale index rows",async()=>{
  const {list,settings,intent,buyer,Item}=fixture();
  const {manifest,ext,pack}=samplePack();
  ext.subtype="magic";ext.cl=8;
  const remove=registerContentPack(manifest);
  const item=new Item({name:ext.en.name,system:{price:125,contentId:ext.contentId}});
  buyer.items.push(item,new Item({name:"Cloak",system:{price:100000,contentId:cloak}}));
  try {
    game.modules.get(sample.id).active=false;
    expect((await list()).sell.some(r=>r.key===item.id)).toBe(false);
    await expect(quoteVirtualShop(intent(item.id,"sell"))).rejects.toThrow("Blocked");
    game.modules.get(sample.id).active=true;
    settings.governance.disabledPacks=[sample.id];await list();
    expect(pack.getIndex).not.toHaveBeenCalled();
    settings.governance=emptyPolicy();
    const normal=await list();
    expect(normal.sell.map(r=>r.cl)).toEqual([8,5]);
    expect(normal.buy.some(r=>r.key===ext.contentId)).toBe(true);
    pack.getIndex.mockRejectedValue(Error("unavailable index"));
    const warn=vi.spyOn(console,"warn").mockImplementation(()=>{});
    const rows=(await list()).buy;
    expect(warn).toHaveBeenCalled();
    expect(rows.some(r=>r.key===bag)).toBe(true);
    expect(rows.some(r=>r.key===ext.contentId)).toBe(false);
    await expect(quoteVirtualShop(intent(ext.contentId,"probe"))).rejects.toThrow("unavailable index");
  }finally{remove();}
});
it("refreshes the mounted browser on register and unload, then unsubscribes on close",async()=>{
  const {config,shop,buyer}=fixture(),{manifest,ext,pack}=samplePack();
  config.specialStock=[{key:ext.contentId,quantity:1}];
  let close;
  const node=()=>({dataset:{},value:"",children:[],ownerDocument:{createElement:node},
    append(...els){this.children.push(...els);},replaceChildren(...els){this.children=els;},
    get valueAsNumber(){return Number(this.value);},setAttribute(){},addEventListener(){}});
  const root=node();
  foundry.applications.api.DialogV2=class {
    element={querySelector:()=>root};
    addEventListener(_,fn){close=fn;}
    async render(){}
  };
  vi.stubGlobal("window",{innerWidth:1280});
  vi.stubGlobal("Hooks",{on:vi.fn(),off:vi.fn()});
  await openShop(shop.id,buyer.id);
  const list=root.children.find(e=>"shopList" in e.dataset);
  const present=()=>list.children.some(e=>e.dataset.shopKey===ext.contentId);
  expect(present()).toBe(false);
  const remove=registerContentPack(manifest);
  try {
    await vi.waitFor(()=>expect(present()).toBe(true));
    remove();
    await vi.waitFor(()=>expect(present()).toBe(false));
  }finally{close();remove();}
  pack.getIndex.mockClear();
  const unload=registerContentPack(manifest);
  try {await Promise.resolve();expect(pack.getIndex).not.toHaveBeenCalled();}
  finally {unload();}
});
it("never revives an earlier request on roll → GM → roll and does not reroll a settled inquiry",async()=>{
  const {shop,order,intent,roll,buyer}=fixture();
  shop.flags.virtualShop.version=1;
  await approveMarket(await order(intent(cloak,"probe")),true);
  const initial=store(shop),pending=await order(intent(cloak));
  await configure(shop,initial,{...initial,mode:"gm"});
  await configure(shop,store(shop),initial);
  expect(store(shop)).toEqual({...initial,version:3});
  await expect(approveMarket(pending)).rejects.toThrow("Conflict");
  expect(buyer.items).toHaveLength(0);
  await approveMarket(await order(intent(cloak)));
  expect(buyer.items).toHaveLength(1);
  expect(roll).toHaveBeenCalledOnce();
});
it("validates newly listed stock against past sales and only accepts chances from 1 to 99",async()=>{
  const {shop,config}=fixture();
  shop.flags.virtualSold={[bag]:2};
  await expect(configure(shop,config,{...config,specialStock:[{key:bag,quantity:1}]})).rejects.toThrow("Conflict");
  for(const chance of [0,100,1.5])await expect(configure(shop,config,{...config,chance})).rejects.toThrow();
  expect(store(shop)).toEqual(config);
  for(const chance of [1,99]){
    await configure(shop,store(shop),{...config,chance});
    expect(store(shop).chance).toBe(chance);
  }
});
function inventoryHooks(){
  const hooks={};
  vi.stubGlobal("Hooks",{on:(name,fn)=>hooks[name]=fn});
  game.settings.register=vi.fn();
  foundry.utils.flattenObject=x=>x;
  initCharacter();initRules();
  return hooks;
}
it("excludes the carrier from both sides of physical transfers, money, editing and embedded item creation",async()=>{
  const {shop,buyer,Item}=fixture(),hooks=inventoryHooks();
  const item=new Item({name:"Ribbon",system:{price:100}});
  buyer.items.push(item);
  for(const [from,to] of [[shop,buyer],[buyer,shop]]){
    expect(()=>transfer(from,to,item.id,1,0)).toThrow("Blocked");
    expect(()=>pay(from,to,100)).toThrow("Blocked");
  }
  await expect(gear(shop)).rejects.toThrow("Blocked");
  await expect(wallet(shop)).rejects.toThrow("Blocked");
  await expect(commit("trade",undefined,()=>({steps:[walletStep(shop,100)],summary:"test"}))).rejects.toThrow("Blocked");
  expect(hooks.preUpdateActor(shop,{items:[item]})).toBe(false);
  expect(hooks.preUpdateActor(shop,{"system.wallet.cp":100})).toBe(false);
  item.parent=shop;
  expect(hooks.preCreateItem(item,{},{rebornLedger:true})).toBe(false);
  expect(shop.items).toHaveLength(0);
  expect(await ledger()).toEqual([]);
});
it("only authorizes the current stock step while interrupted and unwinds it with a fresh proof",async()=>{
  const {shop,buyer,send,intent,latest,config}=fixture(),hooks=inventoryHooks();
  config.specialStock=[{key:bag,quantity:2}];
  const path=`flags.${scope}.virtualSold.${bag}`;
  const update=shop.update.bind(shop);
  const seen=[];
  shop.update=async patch=>{
    expect(hooks.preUpdateActor(shop,patch)).toBeUndefined();
    expect(hooks.preUpdateActor(shop,{...patch,[path]:42})).toBe(false);
    expect(hooks.preUpdateActor(shop,{...patch,"==flags.other":true})).toBe(false);
    expect(hooks.preUpdateActor(shop,{...patch,flags:null})).toBe(false);
    expect(hooks.preUpdateActor(shop,{...patch,[`flags.${scope}.financeStep`]:"old"})).toBe(false);
    seen.push(patch);return update(patch);
  };
  vi.spyOn(buyer,"update").mockRejectedValueOnce(Error("offline"));
  await expect(send(intent())).rejects.toThrow("offline");
  expect(hooks.preUpdateActor(shop,seen[0])).toBe(false);
  expect(hooks.preUpdateActor(shop,{flags:null})).toBe(false);
  expect(hooks.preUpdateActor(shop,{[`flags.${scope}`]:null})).toBe(false);
  expect(hooks.preUpdateActor(shop,{[`flags.${scope}`]:{}})).toBe(false);
  expect(hooks.preUpdateActor(shop,{[`flags.${scope}.==virtualShop.version`]:2})).toBeUndefined();
  expect(hooks.preUpdateActor(shop,{[`flags.${scope}.-=virtualSold`]:null})).toBe(false);
  expect(hooks.preUpdateActor(shop,{[`flags.==${scope}.other`]:1})).toBe(false);
  await undo((await latest()).id);
  expect(seen.map(p=>p[path])).toEqual([1,0]);
  expect(sold(shop,bag)).toBe(0);
});
it("renders the trade-good switch only once across repeated sheet hooks",()=>{
  const {Item,buyer}=fixture(),hooks={},buttons=[];
  vi.stubGlobal("Hooks",{on:(name,fn)=>hooks[name]=fn});
  initMarket((_,key)=>buttons.push(key));
  const item=new Item({name:"Ribbon"});item.parent=buyer;
  const root={querySelector:query=>buttons.some(k=>query.includes(k))};
  for(let n=0;n<2;n++)hooks.renderGearSheet({item},{querySelector:()=>root});
  expect(buttons).toEqual(["fullValue"]);
});
it("prices optional devices using the same spell and recipe as P4, gates CL, and issues one usable wand",async()=>{
  const {list,config,intent,send,buyer,settings}=fixture();
  config.categories=[...categories];
  const devices=(await list()).buy.filter(r=>r.key.endsWith(":cure-light-wounds"));
  expect(devices.map(x=>x.price)).toEqual([5000,2500,75000]);
  const wand=devices[2];config.alwaysBelow=100000;
  await expect(quoteVirtualShop(intent(wand.key,"buy",2))).rejects.toThrow("Blocked");
  await send(intent(wand.key));
  expect(device(buyer.items[0]).use.charges).toBe(50);
  buyer.items[0].system.product.charges=11;
  expect((await list()).sell[0].price).toBe(8250);
  buyer.items[0].system.product.charges=0;
  expect((await list()).sell).toHaveLength(0);
  config.maxCL=0;
  await expect(quoteVirtualShop(intent(wand.key))).rejects.toThrow("Blocked");
  config.maxCL=20;settings.governance.bans=[{kind:"content",id:"cure-light-wounds",reason:"No"}];
  await expect(quoteVirtualShop(intent(wand.key))).rejects.toThrow("Blocked");
});
it("does not turn world stock into a second catalog or expose unreadable, reserved or unsupported templates",async()=>{
  const {Item,config,list,intent,order,buyer}=fixture();
  const stock=new Item({name:"Blue ribbon",system:{price:100,weight:0.1}});
  game.items.push(stock);
  const key=`world:${stock.id}`;
  await expect(quoteVirtualShop(intent(key))).rejects.toThrow("Blocked");
  config.specialStock=[{key,quantity:2}];
  const msg=await order(intent(key));
  stock.visible=false;
  await expect(approveMarket(msg)).rejects.toThrow("Blocked");
  stock.visible=true;stock.system.reserved="job";
  await expect(quoteVirtualShop(intent(key))).rejects.toThrow("Blocked");
  stock.system.reserved="";stock.system.price=100_000_000_000;config.saleRate=110;
  expect((await list()).buy.some(r=>r.key===key)).toBe(false);
  stock.system.price=100;stock.system.kind="other";
  expect((await list()).buy.some(r=>r.key===key)).toBe(false);
  stock.system.kind="gear";stock.system.technique={};
  await expect(quoteVirtualShop(intent(key))).rejects.toThrow("Blocked");
  expect(buyer.items).toHaveLength(0);
});
it("keeps a completed request spent even after undo and rejects a different writer or buyer",async()=>{
  const {buyer,gm,pc,order,intent,latest}=fixture();
  const msg=await order(intent());
  game.user=pc;
  await expect(approveMarket(msg)).rejects.toThrow();
  game.user=gm;msg.blind=true;
  await expect(approveMarket(msg)).rejects.toThrow("Unavailable");
  msg.blind=false;
  buyer.testUserPermission=u=>u===gm;
  await expect(approveMarket(msg)).rejects.toThrow("Unavailable");
  buyer.testUserPermission=()=>true;
  await approveMarket(msg);
  await undo((await latest()).id);
  await expect(approveMarket(msg)).rejects.toThrow("Duplicate");
  expect(buyer.items).toHaveLength(0);
});
it("persists a failed roll of 76 against the default threshold even after reconnect",async()=>{
  const {shop,order,roll,intent}=fixture();
  roll.mockResolvedValueOnce({total:76});
  const msg=await order(intent(cloak,"probe"));
  await approveMarket(msg,true);
  shop.flags=copy(shop.flags);
  expect(store(shop).probeLog[cloak]).toBe(-76);
  await expect(approveMarket(msg,true)).rejects.toThrow("Blocked");
  expect(roll).toHaveBeenCalledOnce();
});
it("locks d100 at the inclusive threshold across users, settings edits and repeat messages, releasing only on refresh",async()=>{
  const {shop,order,roll,intent,list}=fixture();
  const query=intent(cloak,"probe");
  const first=await order(query),second=await order(query);
  await approveMarket(first,true);
  expect(store(shop).probeLog[cloak]).toBe(75);
  expect((await list()).buy.find(r=>r.key===cloak).state).toBe("buy");
  await expect(approveMarket(second,true)).rejects.toThrow("Blocked");
  const prior=store(shop);
  await configure(shop,prior,{...prior,chance:1,probeLog:{}});
  expect(store(shop).probeLog[cloak]).toBe(75);
  expect(roll).toHaveBeenCalledOnce();
  await restock(shop,store(shop));
  await expect(approveMarket(first,true)).rejects.toThrow("Conflict");
  const fresh=await order(query);
  await approveMarket(fresh,true);
  expect(store(shop).probeLog[cloak]).toBe(-75);
  expect(roll).toHaveBeenCalledTimes(2);
  await expect(quoteVirtualShop(intent(cloak))).rejects.toThrow("Blocked");
});
it("reserves before rolling and leaves interrupted probes locked",async()=>{
  const {shop,order,roll,intent}=fixture();
  const query=await order(intent(cloak,"probe"));
  roll.mockRejectedValueOnce(Error("disconnect"));
  await expect(approveMarket(query,true)).rejects.toThrow("disconnect");
  expect(store(shop).probeLog[cloak]).toBe("pending");
  await expect(approveMarket(query,true)).rejects.toThrow("Blocked");
  expect(roll).toHaveBeenCalledOnce();
});
it.each(["yes","no"])("requires explicit GM supply decision %s and never rolls",async choice=>{
  const {config,input,roll,order,intent,shop}=fixture();
  config.mode="gm";input.mockResolvedValue({decision:choice});
  const msg=await order(intent(cloak,"probe"));
  await approveMarket(msg,true);expect(input).not.toHaveBeenCalled();
  await approveMarket(msg);expect(store(shop).probeLog[cloak]).toBe(choice==="yes");
  await expect(approveMarket(msg)).rejects.toThrow("Blocked");
  expect(roll).not.toHaveBeenCalled();
});
it("sells the last unit exactly once, rejects replays and restores the cap, wallet and inventory on undo",async()=>{
  const {shop,buyer,config,intent,order,latest,list}=fixture();
  config.specialStock=[{key:bag,quantity:1,price:99}];
  const a=await order(intent()),b=await order(intent()),before=total(buyer.system.wallet);
  const results=await Promise.allSettled([approveMarket(a),approveMarket(b)]);
  expect(results.filter(r=>r.status==="fulfilled")).toHaveLength(1);
  expect(sold(shop,bag)).toBe(1);expect(buyer.items).toHaveLength(1);
  expect(total(buyer.system.wallet)).toBe(before-99);
  expect((await list()).buy.find(x=>x.key===bag).state).toBe("sold");
  const entry=await latest();
  expect(entry.steps.map(s=>s.kind)).toEqual(["stock","wallet","item"]);
  await expect(configure(shop,config,{...config,specialStock:[]})).rejects.toThrow("Conflict");
  await restock(shop,store(shop));
  expect((await list()).buy.find(x=>x.key===bag).state).toBe("sold");
  await undo(entry.id);
  expect(sold(shop,bag)).toBe(0);expect(buyer.items).toHaveLength(0);
  expect(total(buyer.system.wallet)).toBe(before);
  await expect(approveMarket(entry.request===a.id?a:b)).rejects.toThrow("Conflict");
});
it("restores a limited stock reservation after a failed wallet step and blocks other orders until recovery",async()=>{
  const {config,buyer,intent,shop,send,latest}=fixture();
  config.specialStock=[{key:bag,quantity:1}];
  vi.spyOn(buyer,"update").mockRejectedValueOnce(Error("lost"));
  await expect(send(intent())).rejects.toThrow("lost");
  expect(sold(shop,bag)).toBe(1);
  await expect(send(intent("supply-rope"))).rejects.toThrow("Pending");
  await undo((await latest()).id);
  expect(sold(shop,bag)).toBe(0);
});
it("recovers a delivered item exactly once when the delivery acknowledgement is lost",async()=>{
  const {config,buyer,intent,shop,send,latest}=fixture();
  const before=copy(buyer.system.wallet);
  config.specialStock=[{key:bag,quantity:1}];
  const create=buyer.createEmbeddedDocuments.getMockImplementation();
  buyer.createEmbeddedDocuments.mockImplementationOnce(async(...args)=>{
    await create(...args);
    throw Error("connection lost");
  });
  await expect(send(intent())).rejects.toThrow("connection lost");
  expect(buyer.items).toHaveLength(1);expect(sold(shop,bag)).toBe(1);
  const interrupted=await latest();
  expect(interrupted).toMatchObject({phase:"applying",cursor:2});
  await undo(interrupted.id);
  expect(buyer.items).toHaveLength(0);expect(sold(shop,bag)).toBe(0);
  expect(buyer.system.wallet).toEqual(before);
  await expect(undo(interrupted.id)).rejects.toThrow("Conflict");
});
it("prices buybacks in whole cp, only pays full trade value on a GM flag and enforces order limits",async()=>{
  const {Item,buyer,list,config,intent,send,latest}=fixture(),before=total(buyer.system.wallet);
  const item=new Item({name:"Gem",system:{quantity:4,price:205}});buyer.items.push(item);
  expect(unitPrice(101,90)).toBe(91);
  expect(unitPrice(101,110)).toBe(112);
  expect((await list()).sell[0].price).toBe(102);
  item.flags.tradeGood=true;
  expect(protectedPath(`flags.${scope}.tradeGood`)).toBe(true);
  expect((await list()).sell[0].price).toBe(205);
  config.purchaseLimit=410;
  await expect(quoteVirtualShop(intent(item.id,"sell",3))).rejects.toThrow("Blocked");
  await send(intent(item.id,"sell",2));expect(item.system.quantity).toBe(2);
  expect(total(buyer.system.wallet)).toBe(before+410);
  await undo((await latest()).id);expect(item.system.quantity).toBe(4);
  expect(total(buyer.system.wallet)).toBe(before);
  item.flags.locked=true;expect((await list()).sell).toEqual([]);
  item.flags.locked=false;item.system.reserved="pending";expect((await list()).sell).toEqual([]);
  item.system.reserved="";item.system.equipped=true;expect((await list()).sell).toEqual([]);
});
it("keeps a 2300 gp trade-good quote across handoff and equal loot division without copying arbitrary flags",async()=>{
  const {Item,buyer,other,actor,intent,latest}=fixture(),loot=actor(6,"loot");
  loot.system.venue="loot";loot.system.wallet.gp=0;
  const lot=(await buyer.createEmbeddedDocuments("Item",[{name:"Trade bullion",system:{quantity:5,price:230000},
    flags:{[scope]:{tradeGood:true,arbitrary:"private"}}}]))[0];
  const price=async(a,item)=>(await quoteVirtualShop({...intent(item.id,"sell"),buyer:a.id})).unit;
  expect(await price(buyer,lot)).toBe(230000);
  const preview=()=>transfer(buyer,loot,lot.id,4,0),reviewed=preview();
  lot.flags.tradeGood=false;
  await expect(decide(preview,reviewed)).rejects.toThrow("Conflict");
  expect(await ledger()).toHaveLength(0);
  lot.flags.tradeGood=true;
  await decide(preview,reviewed);
  const handed=loot.items[0];
  expect(handed.flags).not.toHaveProperty("arbitrary");
  expect(goods(handed).flags).toEqual({tradeGood:true});
  await commit("trade",undefined,()=>split(loot,[buyer,other]));
  const portion=other.items[0],entry=await latest();
  expect([buyer.items.at(-1),portion].map(i=>[i.system.quantity,i.flags.tradeGood])).toEqual([[2,true],[2,true]]);
  expect(await price(other,portion)).toBe(230000);
  portion.flags.tradeGood=false;
  await expect(undo(entry.id)).rejects.toThrow("Conflict");
  portion.flags.tradeGood=true;
  await undo(entry.id);
  expect([loot.items[0].system.quantity,loot.items[0].flags.tradeGood]).toEqual([4,true]);
  expect(other.items).toHaveLength(0);
});
it("moves a limited physical instance without a second rest, and refuses finance undo across an unmatched use",async()=>{
  const {buyer,other,latest}=fixture();
  buyer.system.lastRest=0;other.system.lastRest=1000;game.time.worldTime=2000;
  const scene={};game.scenes.active=scene;
  const [charm]=await buyer.createEmbeddedDocuments("Item",[{name:"Pulse charm",system:{kind:"gear",
    technique:{template:"wondrous",uses:2,parts:[{type:"force",count:0,faces:2,flat:1}]}}}]);
  const use=(actor,item,eventId)=>{
    const p={id:"source",actor,token:{actor,actorLink:true,parent:scene}};
    const clock={round:1,turn:0},combat={...clock,turns:[p]};
    const event={id:eventId,source:p.id,phase:"done",clock,magic:{owner:actor.uuid},technique:charge(actor,item)};
    return undo=>writeCharge(combat,event,undo);
  };
  await use(buyer,charm,"first")(false);
  const before=goods(charm).flags.techniqueUses;
  const move=()=>commit("trade",undefined,()=>transfer(buyer,other,charm.id,1,0));
  await move();
  const moved=other.items[0],entry=await latest();
  expect(buyer.items).toHaveLength(0);
  expect(goods(moved).flags.techniqueUses).toEqual({...before,owner:other.id,rest:1000});
  expect(usesLeft(other,moved)).toBe(1);
  const second=use(other,moved,"second");await second(false);
  expect(usesLeft(other,moved)).toBe(0);
  await expect(undo(entry.id)).rejects.toThrow("Conflict");
  await second(true);await undo(entry.id);
  const returned=buyer.items.get(charm.id);
  expect(usesLeft(buyer,returned)).toBe(1);
  expect(goods(returned).flags.techniqueUses.instance).toBe(before.instance);
  await move();
  expect(usesLeft(other,other.items[0])).toBe(1);
  other.system.lastRest=87400;
  expect(usesLeft(other,other.items[0])).toBe(2);
});
it("rejects ambiguous limited-use stacks with a reconciliation message, even if the whole stack is selected",async()=>{
  const {buyer,other,actor,intent}=fixture(),loot=actor(6,"loot");
  loot.system.venue="loot";
  const [stack]=await buyer.createEmbeddedDocuments("Item",[{name:"Stacked charms",system:{kind:"gear",price:100,
    quantity:3,technique:{template:"wondrous",uses:2,manual:"Sound the charm"}}}]);
  for(const quantity of [1,3])expect(()=>transfer(buyer,other,stack.id,quantity,0)).toThrow(/per-item usage/);
  await expect(quoteVirtualShop(intent(stack.id,"sell"))).rejects.toThrow(/per-item usage/);
  await loot.createEmbeddedDocuments("Item",[{name:stack.name,system:stack.system}]);
  expect(()=>split(loot,[buyer,other])).toThrow(/per-item usage/);
  expect(usesLeft(buyer,stack)).toBe(0);
  expect(await ledger()).toHaveLength(0);
});
it.each([["economy",false],["externalTrade",true]])("keeps read-only estimates and refuses native writes when %s changes",async(key,value)=>{
  const {settings,intent,order,shop,buyer,list,send}=fixture();
  const msg=await order(intent());settings[key]=value;
  expect((await quoteVirtualShop(intent())).readOnly).toBe(true);
  expect((await list()).readOnly).toBe(true);
  await expect(approveMarket(msg)).rejects.toThrow("Blocked");
  await expect(send(intent())).rejects.toThrow("Blocked");
  await expect(restock(shop,store(shop))).rejects.toThrow("Blocked");
  expect(buyer.items).toHaveLength(0);
});
it("rejects stale policy, tampered private requests and ownership changes before committing",async()=>{
  const {order,intent,settings,confirm,buyer,other,pc}=fixture();
  const msg=await order(intent());
  const original=msg.getFlag;
  msg.getFlag=(s,k)=>({...original(s,k),price:1});
  await expect(approveMarket(msg)).rejects.toThrow("Conflict");
  msg.getFlag=original;
  msg.whisper=[];await expect(approveMarket(msg)).rejects.toThrow("Unavailable");
  msg.whisper=[settings.labGM,pc.id];
  game.user=pc;
  await expect(quoteVirtualShop({...intent(),buyer:other.id})).rejects.toThrow("Unavailable");
  game.user=game.users.get(settings.labGM);
  confirm.mockImplementationOnce(async()=>{settings.governance.disabledBooks=["crb"];return true;});
  await expect(approveMarket(msg)).rejects.toThrow("Blocked");
  expect(buyer.items).toHaveLength(0);
});
it("keeps every shop style on the themed root with no external resources",()=>{
  const css=readFileSync("public/shop.css","utf8");
  expect(css).not.toMatch(/@import|@font-face|url\s*\(|https?:/i);
  for(const [,header] of css.replace(/\/\*[\s\S]*?\*\//g,"").matchAll(/([^{}]+)\{/g)) {
    if(header.trim().startsWith("@media "))continue;
    const selectors=header.replace(/\((?:[^()]|\([^()]*\))*\)/g,"");
    for(const selector of selectors.split(","))
      expect(selector.trim()).toMatch(/^\.reborn-shop\[data-pf1-theme/);
  }
});
