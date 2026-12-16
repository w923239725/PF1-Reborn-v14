import { afterEach, expect, it, vi } from "vitest";
import { readFileSync } from "node:fs";
import sample from "../integrations/pf1-reborn-sample-pack/module.json";
import { registerContentPack } from "../src/governance/registry";
import { emptyPolicy } from "../src/governance/policy";
import { ledger, sold, undo } from "../src/economy/ledger";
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
          parts.reduce((o,k)=>o[k]??={},this.flags)[end]=copy(v);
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
    const a={...flags,id:id(n),type,name:`Actor ${n}`,flags:{},visible:true,isOwner:true,prototypeToken:{hidden:false},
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
  return {buyer,shop,other,config,gm,pc,list,intent,send,order,latest,settings,confirm,input,roll,create,doc,Item};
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
it("serves a registered extension through its readable index and removes it on unload",async()=>{
  const {list,intent,settings,config}=fixture();
  config.categories=[...categories];
  config.alwaysBelow=100000;
  const scroll=`scroll:wizard:${sample.id}--motes`;
  await expect(quoteVirtualShop(intent(scroll))).rejects.toThrow("Blocked");
  game.modules.set(sample.id,{...sample,active:true});
  const manifest=sample.flags[scope].contentPack;
  const ext=manifest.entries.find(e=>e.type==="gear");
  for(const p of sample.packs){
    const collection=`${sample.id}.${p.name}`;
    const pack={collection,visible:true,documentName:p.type,testUserPermission:()=>true,
      getIndex:vi.fn(async()=>[]),index:new Map()};
    if(p.name===ext.pack)pack.index.set(ext.docId,{type:"gear",system:{contentId:ext.contentId,sourcePack:sample.id,
      sourceBook:manifest.sourceBook,price:125,weight:1.5}});
    game.packs.set(collection,pack);
  }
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
