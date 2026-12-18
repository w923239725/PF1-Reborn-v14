import { afterEach, expect, it, vi } from "vitest";
import { character } from "../src/character/actor";
import { carriedInventory } from "../src/quarter/load";
import { defaultLoadout } from "../src/rules/loadout";
import { adjudicate, appraisal, attempt, canAttempt, initIdentification, maskItem, reveal } from "../src/qol/identify";
import { planRoutine, settleRoutine, undoRoutine } from "../src/qol/routine";
import { fitsStorage } from "../src/qol/routine-panel";
import { fxPreset } from "../src/qol/fx";
import { eligible, initReactions } from "../src/qol/reactions";
import { bindingFx, playPreset } from "../src/qol/presentation";
import { projected } from "../src/lab/private-events";
import { opportunities } from "../src/lab/battle-state";
import { usesLeft } from "../src/lab/capacity";
import { device } from "../src/spells/consumable";
import { skillModifier } from "../src/spells/cast";
import { commit, ledger, undo } from "../src/economy/ledger";
import { basic } from "../src/economy/pricing";
import { getActorSummary } from "../src/summaries";
import { searchCatalog } from "../src/content/search";
import { search } from "../src/library";
import { gearLabel, initCharacter } from "../src/character/sheet";
import { itemView } from "../src/content/view";
import { project } from "../src/lifecycle";
import { timedBonuses, timedSpells } from "../src/time/effects";
import { plan, advance, initClock } from "../src/time/panel";
import { energyTypes } from "../src/rules/mitigation";
import { tradable, transfer } from "../src/economy/trade";
import { emptyPolicy } from "../src/governance/policy";
import { initialSurvival } from "../src/depth/rules";
import { approve as approveTeam, configure, propose } from "../src/quarter/orders";
import { initQuarter } from "../src/quarter/index";
import { assets, availableBox, loadPreview } from "../src/quarter/panel";
import { attends, burden, dropped, packing, roster, shares, weights } from "../src/quarter/state";
import { decide, pay, split } from "../src/economy/trade";
import { preset } from "../src/economy/shop/config";
import { progress } from "../src/economy/crafting";
import { allowHandoff, sealCustody } from "../src/economy/ledger";

const id=n=>String(n).padStart(16,"0"),copy=structuredClone,scope="pf1-reborn";
const collection=values=>Object.assign(values,{get:id=>values.find(v=>v.id===id)});
afterEach(()=>{vi.useRealTimers();vi.unstubAllGlobals();vi.restoreAllMocks()});
function fixture(){
  vi.stubGlobal("CONST",{USER_ROLES:{GAMEMASTER:4}});
  let seq=100,log=[];
  const randomID=()=>id(seq++);
  const gm={id:id(1),isGM:true,role:4,active:true},pc={id:id(2),isGM:false,active:true};
  const values={labGM:gm.id,governance:emptyPolicy(),house:{entries:[]},settlement:"chat",economy:true};
  const doc={getFlag:(_,key)=>key==="economyV1"?copy(log):undefined,
    update:async data=>{log=copy(Object.values(data)[0]);return doc}};
  const pack={locked:false,documentName:"JournalEntry",metadata:{packageType:"world"},ownership:{PLAYER:"NONE",TRUSTED:"NONE",ASSISTANT:"NONE"},
    testUserPermission:u=>u.isGM,getDocument:async()=>doc,getDocuments:async()=>[doc],set(){}};
  const packs=collection([]);packs.get=key=>key==="world.rebornledger"?pack:undefined;
  const common={
    visible:true,isOwner:true,prototypeToken:{hidden:false},testUserPermission:()=>true,
    getFlag(_,key){return key==="financeStep"?this.proof:this.flags?.[key]},
    toObject(){return {system:copy(this.system),flags:this.flags?{[scope]:copy(this.flags)}:{}}},
    async update(data){
      this.proof=data[`flags.${scope}.financeStep`];
      if(data["==system"])Object.assign(this,{name:data.name,img:data.img,system:copy(data["==system"])});
      for(const [key,value] of Object.entries(data))if(key.startsWith(`flags.${scope}.`) && key!==`flags.${scope}.financeStep`){
        const k=key.slice(`flags.${scope}.`.length);
        if(k.startsWith("-="))delete this.flags?.[k.slice(2)];
        else (this.flags??={})[k]=copy(value);
      }
      if(data["system.timed.entries"])this.system.timed.entries=copy(data["system.timed.entries"]);
      if("system.hp.value" in data)this.system.hp.value=data["system.hp.value"];
      for(const key of ["dead","stable"])if(`system.survival.${key}` in data)this.system.survival[key]=data[`system.survival.${key}`];
      if(data["system.wallet"])this.system.wallet=copy(data["system.wallet"]);
      for(const k of Object.keys(data))if(k.startsWith("system.spellSlots."))this.system.spellSlots[k.split(".")[2]].spent=copy(data[k]);
      return this;
    }
  };
  class Item {
    constructor({name,type="gear",img="item.svg",_id=randomID(),system,flags}){
      Object.assign(this,common,{name,type,id:_id,img,proof:flags?.[scope]?.financeStep,flags:copy(flags?.[scope]??{}),_stats:{modifiedTime:123},
        system:{kind:"gear",equipped:false,carried:true,reserved:"",weight:1,price:0,quantity:1,identified:true,...system}});
    }
  }
  const actor=n=>{
    const a={...common,id:id(n),name:`Hero ${n}`,uuid:`Actor.${id(n)}`,type:"character",items:collection([]),
      system:{build:{version:1,race:"human",flexible:"int",scores:{str:12,dex:14,con:12,int:18,wis:12,cha:16},
        steps:Array.from({length:5},()=>({job:"wizard",die:6,ranks:{spellcraft:1},feats:[],choice:"",variants:[]}))},
        hp:{value:5,max:10,temp:0},nonlethal:0,survival:copy(initialSurvival),
        wallet:{gp:1,pp:0,sp:0,cp:0},defenses:{},attack:{base:1},magic:{},damage:{count:1,faces:6,flat:0},
        extensions:{pools:{},tracks:{}},timed:{entries:[]},battle:{level:5},loadout:copy(defaultLoadout),
        energy:Object.fromEntries(energyTypes.map(k=>[k,{resistance:0,immune:false}])),
        spellSlots:{"wizard-1":{capacity:2,known:["mage-armor","shield"],prepared:["mage-armor","mage-armor"],spent:[]}}},
      async createEmbeddedDocuments(_,rows){return rows.map(data=>{const i=new Item(data);i.parent=a;a.items.push(i);return i})},
      async deleteEmbeddedDocuments(_,ids){return a.items.splice(a.items.findIndex(i=>i.id===ids[0]),1)}};
    return a;
  };
  const caster=actor(3),ally=actor(4),actors=collection([caster,ally]);
  const deviceItem=(kind,spell)=>{
    const item=new Item({name:kind,system:{quantity:kind==="wand"?1:3,
      product:{recipe:{...basic,slot:"none",enhancement:0,kind,spell,book:"wizard",cl:3},charges:kind==="wand"?3:1,dc:12}}});
    item.parent=caster;caster.items.push(item);return item;
  };
  const wand=deviceItem("wand","cats-grace"),scroll=deviceItem("scroll","bulls-strength");
  const queue={name:"Dawn",entries:[{caster:caster.id,book:"wizard",spell:"mage-armor",source:"slot",targets:[caster.id,ally.id]},
    {caster:caster.id,book:"wizard",spell:"cats-grace",source:"wand",item:wand.id,targets:[caster.id]},
    {caster:caster.id,book:"wizard",spell:"bulls-strength",source:"scroll",item:scroll.id,targets:[ally.id]}]};
  vi.stubGlobal("game",{user:gm,users:new Map([[pc.id,pc],[gm.id,gm]]),world:{id:"qa"},ready:true,socket:{connected:true},actors,packs,items:collection([]),
    combats:[],scenes:[],messages:new Map(),modules:new Map(),time:{worldTime:100,advance:async n=>game.time.worldTime+=n},
    settings:{settings:new Map([[`${scope}.governance`,{}]]),get:(_,k)=>values[k]},i18n:{lang:"en",localize:k=>k}});
  const chat=vi.fn(async data=>({id:randomID(),...data}));
  vi.stubGlobal("foundry",{documents:{Item,ChatMessage:{create:chat}},utils:{randomID,escapeHTML:s=>s},
    applications:{api:{DialogV2:{confirm:async()=>true}}},
    dice:{Roll:class {async evaluate(){return {total:10}}}}});
  vi.stubGlobal("localStorage",{getItem:()=>null,setItem(){}});
  vi.stubGlobal("ui",{notifications:{info:vi.fn(),warn:vi.fn(),error:vi.fn()}});
  const state=()=>[caster.system.spellSlots["wizard-1"].spent.length,wand.system.product.charges,
    scroll.system.quantity,...actors.map(a=>a.system.timed.entries.length)];
  return {caster,ally,actor,gm,pc,Item,wand,scroll,queue,state,values,chat,doc};
}

function team() {
  const f=fixture(),{caster,ally,actor,values,Item,pc,chat}=f;
  const vault=actor(7),box=actor(8),spare=actor(9);
  game.actors.push(vault,box,spare);
  for(const a of [caster,ally,spare])a.hasPlayerOwner=true;
  for(const a of [vault,box]){
    a.type=a===box?"npc":"loot";a.system.venue="loot";a.system.build=null;
    a.system.wallet={pp:0,gp:0,sp:0,cp:a===box?2000:0};
    a.testUserPermission=(u,k)=>u.isGM||k==="OBSERVER";
    a.setFlag=async(_,key,value)=>a.update({[`flags.${scope}.${key}`]:value});
  }
  ally.testUserPermission=(u,k)=>u.isGM||k==="OBSERVER";
  const add=(a,name,system={})=>{
    const i=new Item({name,system});i.parent=a;a.items.push(i);return i;
  };
  Object.assign(values,{loadMode:"strict",quartermaster:true,crafting:true,
    partyRoster:{version:1,vault:vault.id,members:[caster.id,ally.id],stewards:[caster.id]}});
  game.settings.settings.set(`${scope}.partyRoster`,{});
  game.settings.set=async(_,key,v)=>values[key]=copy(v);
  const send=async op=>{
    game.user=pc;
    try {
      await propose(op);
      const data=chat.mock.lastCall[0];
      const m={...data,author:pc,id:foundry.utils.randomID(),isContentVisible:true,getFlag:(s,k)=>data.flags[s][k]};
      game.messages.set(m.id,m);return m;
    } finally {game.user=f.gm;}
  };
  return {...f,vault,box,spare,add,send};
}
it.each(["cash","craft","pay"])("removes an empty coin assignment in the same receipt and restores it on undo: %s",async kind=>{
  const {vault,caster,ally}=team();vault.system.wallet.cp=100;
  await propose({kind:"assign",places:{coins:caster.id}});
  if(kind==="cash")await propose({kind,to:ally.id,amount:100});
  if(kind==="craft")await propose({kind,maker:caster.id,to:ally.id,name:"Token",cl:3,price:200});
  if(kind==="pay")await commit("trade",undefined,()=>pay(vault,ally,100));
  expect(vault.system.wallet.cp).toBe(0);
  expect(packing(vault).places).not.toHaveProperty("coins");
  await undo((await ledger()).at(-1).id);
  expect(packing(vault).places.coins).toBe(caster.id);
  expect(vault.system.wallet.cp).toBe(100);
});
it("clears a last-coin purchase, reports insufficient funds and rejects invalid aggregate quantities without charging",async()=>{
  const {vault,caster,actor}=team(),shop=actor(22);
  shop.type="npc";shop.system.venue="market";shop.flags={virtualShop:preset("smallTown",id(43))};
  game.actors.push(shop);
  const original=game.packs.get;
  game.packs.get=key=>key===`${scope}.content`?{documentName:"Item",visible:true,testUserPermission:()=>true}:original(key);
  vault.system.wallet.cp=200;
  await propose({kind:"assign",places:{coins:caster.id}});
  const line={key:"gear-backpack",actor:caster.id,quantity:1},op={kind:"buy",shop:shop.id,lines:[line]};
  await propose(op);
  expect(packing(vault).places.coins).toBeUndefined();
  await expect(propose(op)).rejects.toMatchObject({code:"Blocked"});
  await expect(propose({...op,lines:[line,{...line,quantity:1000000}]})).rejects.toMatchObject({code:"InvalidNumber"});
  await undo((await ledger()).at(-1).id);
  expect(packing(vault).places.coins).toBe(caster.id);
  expect(vault.system.wallet.cp).toBe(200);
});
it("cleans the assignment and origin of aggregated sale lines and reverses both",async()=>{
  const {vault,caster,box,add,actor}=team(),shop=actor(22);
  shop.type="npc";shop.system.venue="market";shop.flags={virtualShop:preset("smallTown",id(43))};
  game.actors.push(shop);
  add(box,"Bandage",{quantity:2,price:50});
  await propose({kind:"sweep",box:box.id});
  const i=vault.items[0].id;
  await propose({kind:"assign",places:{[i]:caster.id}});
  const before=packing(vault),line={item:i,actor:vault.id,quantity:1};
  await propose({kind:"sell",shop:shop.id,split:false,lines:[line,line]});
  expect(packing(vault)).toMatchObject({places:{},origins:{}});
  expect([packing(vault).places[i],packing(vault).origins[i]]).toEqual([undefined,undefined]);
  await undo((await ledger()).at(-1).id);
  expect(packing(vault)).toEqual(before);
});
it("does not let a legacy ghost coin assignment block the next deposit or a different assignment",async()=>{
  const {vault,caster,ally,box,add}=team();
  const i=add(vault,"Pack"),j=add(vault,"Parcel");
  vault.flags={packing:JSON.stringify({revision:id(210),places:{[i.id]:caster.id,coins:caster.id},origins:{}})};
  await propose({kind:"pack",actor:caster.id,drop:true});
  await propose({kind:"assign",places:{[j.id]:ally.id}});
  await propose({kind:"sweep",box:box.id});
  expect(packing(vault).places).toEqual({[i.id]:caster.id,[j.id]:ally.id});
  expect(burden(ally.id)).toBe(1);
  await undo((await ledger()).at(-1).id);
  expect(box.system.wallet.cp).toBe(2000);
  expect(vault.system.wallet.cp).toBe(0);
});
it.each(["missing","suspended","off"])("allows GM recovery of a dropped pack when %s",async kind=>{
  const {vault,caster,actor,add,values,send,box}=team();
  const pet=actor(45);pet.type="npc";pet.system.bond={master:caster.id,rank:2};game.actors.push(pet);
  const key=add(vault,"Pack").id;
  await propose({kind:"assign",places:{[key]:pet.id}});
  await propose({kind:"pack",actor:pet.id,drop:true});
  if(kind==="missing")game.actors.splice(game.actors.indexOf(pet),1);
  if(kind==="suspended")pet.system.bond.suspended=true;
  if(kind!=="off"){
    await expect(propose({kind:"move",lines:[{actor:vault.id,item:key,to:caster.id,quantity:1}]})).rejects.toThrow("Blocked");
    await expect(commit("trade",undefined,()=>transfer(vault,caster,key,1,0))).rejects.toThrow("Blocked");
    expect(vault.items.get(key).system.quantity).toBe(1);
  }
  if(kind==="off"){
    values.loadMode="off";
    await propose({kind:"move",lines:[{actor:vault.id,item:key,to:caster.id,quantity:1}]});
  }
  await expect(send({kind:"recover",actor:pet.id})).rejects.toThrow();
  await propose({kind:"recover",actor:pet.id});
  expect(dropped(vault).actors[pet.id]).toBeUndefined();
  expect(packing(vault).places[key]).toBeUndefined();
  expect((await ledger()).at(-1).purpose).toBe("quarter");
  box.type="loot";await configure(roster(),{...roster(),vault:box.id});
});
it("refuses to undo pack recovery after switching vaults without changing either vault or the journal",async()=>{
  const {vault,caster,box,add,values}=team();
  const item=add(vault,"Pack");
  await propose({kind:"assign",places:{[item.id]:caster.id}});
  await propose({kind:"pack",actor:caster.id,drop:true});
  values.loadMode="off";
  await propose({kind:"recover",actor:caster.id});
  const log=await ledger(),clean=copy(vault.flags),next=copy(box.flags);
  box.type="loot";await configure(roster(),{...roster(),vault:box.id});
  await expect(undo(log.at(-1).id)).rejects.toThrow("Blocked");
  expect(vault.flags).toEqual(clean);
  expect(box.flags).toEqual(next);
  expect(await ledger()).toEqual(log);
});
it.each(["secret","hidden token"])("removes the burden for both viewers when the vault becomes %s",async reason=>{
  const {vault,caster,add,gm,pc}=team();
  const item=add(vault,"Pack",{weight:55});
  vault.system.wallet.cp=50;
  const op={kind:"assign",places:{[item.id]:caster.id,coins:caster.id}};
  await propose(op);expect(burden(caster.id)).toBe(56);
  expect(carriedInventory(caster).extraWeight).toBe(56);
  expect(carriedInventory({...caster,isToken:true}).extraWeight).toBe(0);
  expect(carriedInventory({...caster,pack:"world.heroes"}).extraWeight).toBe(0);
  if (reason==="secret")vault.system.secret=true;
  else game.scenes.push({tokens:[{actorId:vault.id,hidden:true}]});
  for(const u of [pc,gm]){game.user=u;expect(burden(caster.id)).toBe(0);}
  await undo((await ledger()).at(-1).id);
  await expect(propose(op)).rejects.toThrow();
});
it("refreshes already prepared carrier speed when a hidden vault token or combatant appears and disappears",async()=>{
  const {vault,caster,add}=team(),hooks=new Map();
  await propose({kind:"assign",places:{[add(vault,"Pack",{weight:80}).id]:caster.id}});
  const fire=async(event,...args)=>{
    for(const fn of hooks.get(event)??[])fn(...args);
    await new Promise(resolve=>setImmediate(resolve));
  };
  for (const a of game.actors) {
    a.reset=vi.fn(()=>{if(a===caster)a.system.speed=character(a).values.speed;});
    a.render=vi.fn();
  }
  game.settings.register=vi.fn();
  vi.stubGlobal("Hooks",{on:(k,f)=>hooks.set(k,[...hooks.get(k)??[],f])});
  initQuarter();
  await fire("ready");
  expect(caster.system.speed).toBe(20);
  const token={actorId:vault.id,hidden:true},scene={tokens:[token]};
  game.scenes.push(scene);
  await fire("createToken",token);
  expect(caster.system.speed).toBe(30);
  token.hidden=false;await fire("updateToken",token,{hidden:false});
  expect(caster.system.speed).toBe(20);
  caster.reset.mockClear();
  await fire("updateToken",{actorId:caster.id},{x:100});
  expect(caster.reset).not.toHaveBeenCalled();
  token.hidden=true;await fire("updateToken",token,{hidden:true});
  expect(caster.system.speed).toBe(30);
  game.scenes.length=0;await fire("deleteScene",scene);
  expect(caster.system.speed).toBe(20);
  const member={actorId:vault.id,hidden:true};
  const combat={turns:[member]};
  game.combats.push(combat);await fire("createCombatant",member);
  expect(caster.system.speed).toBe(30);
  game.combats.length=0;await fire("deleteCombat",combat);
  expect(caster.system.speed).toBe(20);
});
it.each(["wizard","monk"])("keeps GM and player load, speed and defenses identical after permission loss: %s",async job=>{
  const {vault,caster,add,pc,gm}=team();
  for(const level of caster.system.build.steps)level.job=job;
  const hidden=add(vault,"Unknown",{weight:95}),visible=add(vault,"Public",{weight:2});
  const op={kind:"assign",places:{[hidden.id]:caster.id,[visible.id]:caster.id}};
  const stats=()=>{const {enc,values}=character(caster);return [burden(caster.id),enc.weight,enc.category,enc.cap,values.speed,values.ac]};
  await propose(op);
  expect(stats()).toMatchObject([97,101.02,"heavy",1,20,11]);
  hidden.testUserPermission=u=>u.isGM;
  const authoritative=stats();
  game.user=pc;
  expect(stats()).toEqual(authoritative);
  expect(stats()[0]).toBe(2);
  expect(stats().slice(2)).toEqual(["light",Infinity,job==="monk"?40:30,job==="monk"?14:12]);
  expect(weights(vault).has(hidden.id)).toBe(false);
  game.user=gm;
  await undo((await ledger()).at(-1).id);
  await expect(propose(op)).rejects.toThrow("Blocked");
});
it.each(["move","sweep"])("moves old vault inventory into a replacement without touching retired assignments: %s",async kind=>{
  const {vault,box,caster,add}=team();
  const row=add(vault,"Old");
  await propose({kind:"assign",places:{[row.id]:caster.id}});
  const old=packing(vault);
  box.type="loot";await configure(roster(),{...roster(),vault:box.id});
  await propose(kind==="move"?{kind,lines:[{actor:vault.id,item:row.id,quantity:1,to:box.id}]}:{kind,box:vault.id});
  expect(packing(vault)).toEqual(old);
  expect(box.items.map(i=>i.name)).toEqual(["Old"]);
  await undo((await ledger()).at(-1).id);
  expect(row.system.quantity).toBe(1);
});
it("cleans an old zero-balance coin assignment on a zero-hour refund, restoring the old image on undo",async()=>{
  const {vault,caster,ally,add}=team();
  const row=add(vault,"Pack");vault.system.wallet.cp=100;
  await propose({kind:"assign",places:{[row.id]:caster.id}});
  await propose({kind:"craft",maker:caster.id,to:ally.id,name:"Token",cl:3,price:200});
  const job=(await ledger()).at(-1).job;
  const old=packing(vault);old.places.coins=caster.id;vault.flags.packing=JSON.stringify(old);
  await propose({kind:"pack",actor:caster.id,drop:true});
  await commit("craft",undefined,log=>progress(caster,job,log,"cancel"));
  expect(packing(vault).places).not.toHaveProperty("coins");
  expect(vault.system.wallet).toEqual({pp:0,gp:1,sp:0,cp:0});
  await undo((await ledger()).at(-1).id);
  expect(vault.system.wallet.cp).toBe(0);
  expect(packing(vault)).toEqual(old);
});
it("skips depleted devices but sweeps whole sealed goods and ordinary rows in the same legacy chest",async()=>{
  const {vault,box,add}=team();
  const wand=add(box,"Spent",{product:{recipe:{...basic,kind:"wand"},charges:0}});
  const parcel=add(box,"Private",{quantity:3});await maskItem(parcel,box,"Unknown",16);
  add(box,"Other");
  await propose({kind:"sweep",box:box.id});
  expect(wand.system.quantity).toBe(1);
  expect(vault.items.map(i=>i.system.quantity)).toEqual([3,1]);
  expect(sealCustody(await ledger(),parcel.system.seal).step.actor).toBe(vault.id);
});
it("automatically rolls back a non-vault payout if attendance changes after debit",async()=>{
  const {box,caster,ally,values}=team();
  const write=box.update.bind(box);
  box.update=vi.fn(async patch=>{
    const result=await write(patch);
    if(patch["system.wallet"]?.cp===0)values.partyRoster.version++;
    return result;
  });
  await expect(commit("trade",undefined,()=>split(box,[caster,ally]))).rejects.toThrow("Conflict");
  expect((await ledger()).at(-1).phase).toBe("undone");
  expect(box.system.wallet.cp).toBe(2000);
  expect(allowHandoff()).toBe(true);
});
it.each([true,false])("preserves unobservable carriers and excludes hidden weights for a steward=%s",async manage=>{
  const {vault,add,send,caster,ally,pc,gm,values}=team();
  const first=add(vault,"Others"),second=add(vault,"Free"),hidden=add(vault,"Hidden",{weight:777});
  await propose({kind:"assign",places:{[first.id]:ally.id,[hidden.id]:ally.id}});
  hidden.testUserPermission=u=>u.isGM;ally.testUserPermission=u=>u.isGM;
  if(!manage)values.partyRoster.stewards=[];
  const order=await send({kind:"assign",places:{[second.id]:caster.id}});
  await approveTeam(order);
  expect(packing(vault).places).toEqual({[first.id]:ally.id,[second.id]:caster.id,[hidden.id]:ally.id});
  game.user=pc;
  expect(weights(vault).has(hidden.id)).toBe(false);
  expect(shares(vault,roster(),packing(vault).places).total).toBe(200);
  game.user=gm;
  await expect(send({kind:"assign",places:{[first.id]:caster.id}})).rejects.toThrow("Blocked");
  await expect(send({kind:"assign",places:{[hidden.id]:caster.id}})).rejects.toThrow();
  await approveTeam(await send({kind:"assign",places:{[second.id]:null}}));
  expect(packing(vault).places[second.id]).toBeUndefined();
});
it("sweeps spendable legacy rows and a legal full wallet without including reserved, worn or non-gear rows",async()=>{
  const {vault,box,add}=team();
  add(box,"Talent").type="feat";add(box,"Worn",{equipped:true});add(box,"Reserved",{reserved:"recipe"});
  add(box,"Gone",{quantity:0});add(box,"Parcel");
  const coins={pp:100000000,gp:100000000,sp:100000000,cp:100000000};
  box.system.wallet={...coins};
  await propose({kind:"sweep",box:box.id});
  expect(vault.system.wallet).toEqual(coins);expect(vault.items.map(i=>i.name)).toEqual(["Parcel"]);
  await expect(propose({kind:"sweep",box:box.id})).rejects.toThrow("Blocked");
});
it("supports legacy non-gear and reserved rows without hiding the ordinary remaining loot",async()=>{
  const {vault,box,add}=team();add(box,"Trait").type="feat";add(box,"In use",{reserved:"job"});add(box,"Free");
  await propose({kind:"sweep",box:box.id});
  expect(vault.items.map(i=>i.name)).toEqual(["Free"]);
});
it("rechecks the roster version on confirmed split, including an edit with no membership difference",async()=>{
  const {box,caster,values}=team();
  foundry.applications.api.DialogV2.confirm=async()=>{values.partyRoster.version++;return true};
  await expect(decide(()=>split(box,[caster]))).rejects.toThrow("Conflict");
  expect(box.system.wallet.cp).toBe(2000);
});
it("shows no extra weight for a dropped mount with no recorded strength",()=>{
  const {actor,caster}=team();
  const pet=actor(79);
  pet.type="npc";pet.system.build=null;
  pet.system.masterLink={master:caster.id,kind:"mount",rank:5};
  expect(loadPreview(pet,42,true)).toContain("+0 lb");
  expect(loadPreview(pet,42,false)).toContain("+42 lb");
});
it("lets only authorized, observing player stewards request a chest sweep",()=>{
  const {pc,box,values}=team();game.user=pc;
  expect(availableBox(box)).toBe(true);
  box.testUserPermission=()=>false;expect(availableBox(box)).toBe(false);
  box.testUserPermission=()=>true;values.partyRoster.stewards=[];expect(availableBox(box)).toBe(false);
});
it.each([0,1,100])("reports a controlled error on invalid or unfunded commissions: %s",async price=>{
  const {caster,ally}=team();
  await expect(propose({kind:"craft",maker:caster.id,to:ally.id,price,cl:1,name:"Token"}))
    .rejects.toMatchObject({code:price===100?"Blocked":"InvalidNumber"});
  await expect(propose({kind:"cash",amount:1,to:ally.id})).rejects.toMatchObject({code:"Blocked"});
});
it("only allows scoped pack updates and requires pickup before reassignment, transfer or undo",async()=>{
  const {vault,caster,ally,send,add,pc,gm}=team(),hooks={};
  vi.stubGlobal("Hooks",{on:(key,fn)=>hooks[key]=fn});
  foundry.utils.flattenObject=x=>x;
  initCharacter();
  const write=vault.update.bind(vault);
  vault.update=async patch=>{
    expect(hooks.preUpdateActor(vault,patch)).toBeUndefined();
    return write(patch);
  };
  for (const u of [pc,{id:id(20),isGM:true,role:3},gm]) {
    game.user=u;
    for(const name of ["packing","packDrops","-=packDrops","==packing"])
      expect(hooks.preUpdateActor(vault,{[`flags.${scope}.${name}`]:"forged"})).toBe(false);
  }
  const i=add(vault,"Bulk"),j=add(vault,"Other");
  const places={[i.id]:caster.id};
  await propose({kind:"assign",places});
  const receipt=(await ledger()).at(-1);
  const pending=await send({kind:"assign",places:{...places,[j.id]:ally.id}});
  await propose({kind:"pack",actor:caster.id,drop:true});
  await expect(approveTeam(pending)).rejects.toThrow("Conflict");
  for(const next of [{},{...places,[j.id]:caster.id}])await expect(propose({kind:"assign",places:next})).rejects.toThrow("Blocked");
  await expect(propose({kind:"move",lines:[{actor:vault.id,item:i.id,quantity:1,to:ally.id}]})).rejects.toThrow("Blocked");
  await expect(undo(receipt.id)).rejects.toThrow("Blocked");
  await propose({kind:"pack",actor:caster.id,drop:false});
  await undo(receipt.id);
  expect(burden(caster.id)).toBe(0);
});
it("lets a member take a free load after a prior carrier left the roster",async()=>{
  const {vault,caster,ally,send,add}=team();
  const i=add(vault,"Old"),j=add(vault,"New");
  await propose({kind:"assign",places:{[i.id]:ally.id}});
  await configure(roster(),{...roster(),members:[caster.id],stewards:[]});
  await approveTeam(await send({kind:"assign",places:{[j.id]:caster.id}}));
  expect(packing(vault).places).toEqual({[j.id]:caster.id});
});
it("lets an ordinary member claim the previously assigned row itself after its former carrier leaves",async()=>{
  const {vault,add,ally,caster,send}=team();
  const i=add(vault,"Former load");
  await propose({kind:"assign",places:{[i.id]:ally.id}});
  await configure(roster(),{...roster(),members:[caster.id],stewards:[]});
  await approveTeam(await send({kind:"assign",places:{[i.id]:caster.id}}));
  expect(packing(vault).places[i.id]).toBe(caster.id);
});
it("sweeps a legacy chest with two seals, coins and ordinary goods, preserves chain of custody and reverses atomically",async()=>{
  const {vault,box,add,send,caster,spare}=team();
  expect(attends(spare)).toBe(false);
  const seals=[];
  for(const n of [1,2]){
    const i=add(box,`Secret ${n}`,{price:1234567});
    await maskItem(i,box,`Parcel ${n}`,19);
    seals.push(i.system.seal);
  }
  add(box,"Rope",{weight:10,price:30});
  const request=await send({kind:"sweep",box:box.id});
  expect(JSON.stringify(request)).not.toMatch(/Secret|1234567/);
  expect(vault.items).toHaveLength(0);
  await approveTeam(request);
  const log=await ledger(),entry=log.at(-1);
  expect(entry.purpose).toBe("quarter");
  for(const seal of seals)expect(sealCustody(log,seal).step.actor).toBe(vault.id);
  expect(assets(vault)).toEqual({cash:2000,unknown:true,known:2030,goal:null});
  expect(new Set(Object.values(packing(vault).origins)).size).toBe(1);
  expect(entry.summary).toContain(`#${Object.values(packing(vault).origins)[0].slice(-6)}`);
  const [parcel]=vault.items;
  await propose({kind:"move",lines:[{actor:vault.id,item:parcel.id,quantity:1,to:caster.id}]});
  expect(sealCustody(await ledger(),seals[0]).step.actor).toBe(caster.id);
  await expect(undo(entry.id)).rejects.toThrow("Conflict");
  await undo((await ledger()).at(-1).id);
  await undo(entry.id);
  expect(vault.items).toHaveLength(0);
  expect(box.system.wallet.cp).toBe(2000);
  await expect(approveTeam(request)).rejects.toThrow("Duplicate");
});
it("binds approvals to attendance, user ownership and a single inventory revision; preserves coin weight and exact denominations",async()=>{
  const {vault,box,caster,ally,send,values}=team();
  await propose({kind:"sweep",box:box.id});
  await propose({kind:"assign",places:{coins:caster.id}});
  const op={kind:"cash",to:ally.id,amount:1};
  const a=await send(op),b=await send(op);
  expect(burden(caster.id)).toBe(40);
  await approveTeam(a);
  expect(vault.system.wallet.cp).toBe(1999);
  expect(burden(caster.id)).toBe(39.98);
  await expect(approveTeam(b)).rejects.toThrow("Conflict");
  await undo((await ledger()).at(-1).id);
  await propose({kind:"exchange",actor:vault.id,coins:{pp:2,gp:0,sp:0,cp:0}});
  expect(burden(caster.id)).toBe(.04);
  await undo((await ledger()).at(-1).id);
  expect(vault.system.wallet.cp).toBe(2000);
  values.loadMode="light";
  await propose({kind:"pack",actor:caster.id,drop:true});expect(burden(caster.id)).toBe(0);
  await propose({kind:"pack",actor:caster.id,drop:false});expect(burden(caster.id)).toBe(40);
  const c=await send(op);
  await configure(roster(),{...roster(),stewards:[]});
  await expect(approveTeam(c)).rejects.toThrow("Conflict");
  await expect(send(op)).rejects.toThrow("Blocked");
  await expect(configure({...roster(),version:1},roster())).rejects.toThrow("Conflict");
});
it("compensates a failed team delivery without blocking the next handoff",async()=>{
  const {vault,box,add}=team();add(box,"Rope");
  vault.createEmbeddedDocuments=vi.fn(async()=>{throw Error("delivery");});
  await expect(propose({kind:"sweep",box:box.id})).rejects.toThrow("delivery");
  expect([box.system.wallet.cp,vault.system.wallet.cp,box.items[0].system.quantity]).toEqual([2000,0,1]);
  expect((await ledger()).at(-1).phase).toBe("undone");
  expect(allowHandoff()).toBe(true);
});
it("rechecks both stewards against the same vault revision and rejects stale applications and non-members",async()=>{
  const {vault,box,add,send,caster,ally,spare,values,pc}=team();
  const second={...pc,id:id(27)};
  game.users.set(second.id,second);
  caster.testUserPermission=(u,k)=>u.isGM||u===pc||k==="OBSERVER";
  ally.testUserPermission=(u,k)=>u.isGM||u===second||k==="OBSERVER";
  values.partyRoster.stewards.push(ally.id);
  const parcel=add(vault,"Parcel",{weight:10});
  const op={kind:"move",lines:[{actor:vault.id,item:parcel.id,quantity:1,to:caster.id}]};
  const first=await send(op),other=await send(op);
  other.author=second;other.whisper=[game.user.id,second.id];
  const results=await Promise.allSettled([approveTeam(first),approveTeam(other)]);
  expect(results.filter(x=>x.status==="fulfilled")).toHaveLength(1);
  expect(caster.items.filter(i=>i.name==="Parcel")).toHaveLength(1);
  expect((await ledger()).filter(e=>e.phase==="done")).toHaveLength(1);
  await expect(send({kind:"cash",amount:1,to:spare.id})).rejects.toThrow("Blocked");
  const sweep=await send({kind:"sweep",box:box.id});
  caster.testUserPermission=(u,k)=>u.isGM||k==="OBSERVER";
  await expect(approveTeam(sweep)).rejects.toThrow("Blocked");
  values.quartermaster=false;
  expect(attends(spare)).toBe(false);
});
it("funds the commission from the vault, refunds the payer on cancellation and delivers to the selected PC",async()=>{
  const {vault,caster,ally}=team();
  vault.system.wallet.gp=1000;
  await propose({kind:"craft",maker:caster.id,to:ally.id,name:"Beacon",price:100000,cl:3});
  const log=await ledger(),j=log.at(-1).job;
  expect(packing(vault).work[j.id]).toMatchObject({maker:caster.id,to:ally.id,saving:50000});
  expect(vault.system.wallet.gp).toBe(500);
  expect(progress(caster,j,log,"cancel").steps[0].actor).toBe(vault.id);
  await commit("craft",undefined,live=>progress(caster,j,live,"work",8,50));
  expect(ally.items.at(-1).name).toBe("Beacon");
  expect(packing(vault).work[j.id]).toBeUndefined();
  await undo((await ledger()).at(-1).id);
  expect(packing(vault).work[j.id].state).toBe("queued");
  await undo(log.at(-1).id);
  expect(ally.items).toHaveLength(0);expect(vault.system.wallet.gp).toBe(1000);
});

it("counts mixed-language routine storage in UTF-8 bytes rather than JS code units",()=>{
  const near="早".repeat(87381);
  expect(fitsStorage(near+"x")).toBe(true);
  expect(fitsStorage(near+"早")).toBe(false);
});
it("preflights all targets, charges each source once per cast, expires by CL and reverses the entire batch",async()=>{
  const {caster,ally,queue,state}=fixture();
  const prior=state(),draft=planRoutine(queue);
  expect(state()).toEqual(prior);await settleRoutine(queue,draft.revision);
  expect(state()).toEqual([2,2,2,2,2]);expect(await ledger()).toHaveLength(1);
  expect(character(caster).score.dex).toBe(18);expect(character(ally).score.str).toBe(16);
  expect(caster.system.timed.entries.map(r=>r.end)).toEqual([18100,280]);
  await advance(await plan(100,300,{rest:[],effects:true,summons:false,craft:false}));
  expect(state()).toEqual([2,2,2,1,1]);expect(character(ally).score.str).toBe(12);
  await undoRoutine();expect(state()).toEqual(prior);
});
function bearBuff() {
  const {ally,caster}=fixture();
  const spell="bears-endurance";
  caster.system.spellSlots["wizard-2"]={capacity:1,known:[spell],prepared:[spell],spent:[]};
  ally.system.build.scores.con=10;
  ally.system.hp={value:15,max:30,temp:2};ally.system.nonlethal=4;
  const queue={name:"CON",entries:[{caster:caster.id,book:"wizard",spell,source:"slot",targets:[ally.id]}]};
  return {ally,caster,cast:()=>settleRoutine(queue,planRoutine(queue).revision),
    expire:()=>plan(100,400,{rest:[],effects:true,summons:false,craft:false}).then(advance),
    state:()=>[ally.system.hp.value,character(ally).values.hp,ally.system.hp.temp,ally.system.nonlethal]};
}
it("applies only the effective CON HP increase and preserves subsequent damage on routine reversal",async()=>{
  const {ally,cast,state,caster}=bearBuff();
  await cast();expect(state()).toEqual([25,40,2,4]);
  ally.system.hp.value-=8;
  await undoRoutine();expect(state()).toEqual([7,30,2,4]);
  expect(caster.system.spellSlots["wizard-2"].spent).toEqual([]);
});
it("uses the net increase above a worn belt and preserves the negative-level deduction",async()=>{
  const {ally,cast,state}=bearBuff();
  await ally.createEmbeddedDocuments("Item",[{name:"Belt",type:"gear",system:{
    contentId:"magic-belt-of-mighty-constitution-2",carried:true,equipped:true}}]);
  ally.system.negativeLevels={temp:1,permanent:0};
  expect(state()).toEqual([15,30,2,4]);
  await cast();expect(state()).toEqual([20,35,2,4]);
  await undoRoutine();expect(state()).toEqual([15,30,2,4]);
});
it.each([true,false])("returns only the HP actually granted when belt wear flips (worn at cast: %s)",async worn=>{
  const {ally,cast,state,expire}=bearBuff();
  const [belt]=await ally.createEmbeddedDocuments("Item",[{name:"Belt",type:"gear",system:{
    contentId:"magic-belt-of-mighty-constitution-4",carried:true,equipped:worn}}]);
  await cast();expect(state()).toEqual([worn?15:25,40,2,4]);
  belt.system.equipped=!worn;
  await expire();expect(state()).toEqual([15,worn?30:40,2,4]);
});
it.each([true,false])("preserves wounds on undo across a GM maximum change (fixed at cast: %s)",async fixed=>{
  const {ally,cast,state}=bearBuff();
  const ruling={values:{hp:32}};
  ally.system.rulings=fixed?ruling:null;
  await cast();ally.system.hp.value-=3;
  ally.system.rulings=fixed?null:ruling;
  await undoRoutine();expect(state()).toEqual([12,fixed?30:32,2,4]);
});
it.each([true,false])("keeps a shared credit when the initial timer expires before its replacement (belt: %s)",async worn=>{
  const {ally,caster,cast,state}=bearBuff();
  const [belt]=await ally.createEmbeddedDocuments("Item",[{name:"Belt",type:"gear",system:{
    contentId:"magic-belt-of-mighty-constitution-4",carried:true,equipped:worn}}]);
  caster.system.spellSlots["wizard-2"].prepared.push("bears-endurance");
  caster.system.spellSlots["wizard-2"].capacity=2;
  await cast();belt.system.equipped=!worn;
  game.time.worldTime=150;await cast();
  await advance(await plan(150,400,{rest:[],effects:true,summons:false,craft:false}));
  expect(ally.system.timed.entries).toHaveLength(1);
  expect(state()[0]).toBe(worn?15:25);
  await undoRoutine();
  expect(state()).toEqual([15,worn?30:40,2,4]);
});
it("keeps a negative stable recipient stable through a partial CON gain and expiry",async()=>{
  const {ally,cast,expire}=bearBuff();
  ally.system.build.steps.length=2;
  ally.system.hp.value=-7;ally.system.survival.stable=true;
  await cast();expect(ally.system.hp.value).toBe(-3);
  await expire();expect(ally.system.hp.value).toBe(-7);
  expect(ally.system.survival.stable).toBe(true);
});
function trackHealthWrites(ally,timestamp) {
  ally._stats={modifiedTime:timestamp};
  const hooks={};
  vi.stubGlobal("Hooks",{on:(name,fn)=>{hooks[name]=fn}});
  foundry.utils.flattenObject=function flatten(data,prefix="",out={}) {
    for(const [key,value] of Object.entries(data)){
      if(value && typeof value==="object" && !Array.isArray(value))flatten(value,`${prefix}${key}.`,out);
      else out[prefix+key]=value;
    }
    return out;
  };
  foundry.utils.setProperty=(data,path,v)=>{data[path]=v;return true;};
  initClock();
  const update=ally.update.bind(ally);
  ally.update=async changes=>{
    if(hooks.preUpdateActor?.(ally,changes,{},game.user.id)===false)return;
    const saved=await update(changes);
    for(const [path,value] of Object.entries(foundry.utils.flattenObject(changes))){
      if(!path.startsWith("system."))continue;
      const keys=path.replaceAll("==","").split("."),key=keys.pop();
      keys.reduce((obj,k)=>obj[k]??={},ally)[key]=copy(value);
    }
    if(timestamp!==undefined)ally._stats.modifiedTime++;
    return saved;
  };
}
it.each(["nonlethal","survival.bleed","survival.stable","abilityDamage.dex","abilityDrain.str","negativeLevels.temp"])(
  "does not restore stability after a round trip through %s without an HP change",async field=>{
    const {ally,cast}=bearBuff();
    trackHealthWrites(ally);
    Object.assign(ally.system,{abilityDamage:{dex:0},abilityDrain:{str:0},negativeLevels:{temp:0,permanent:0}});
    ally.system.hp.value=-3;ally.system.survival.stable=true;
    await cast();
    const [group,key]=field.split(".");
    const old=key?ally.system[group][key]:ally.system[group];
    const change=value=>ally.update(key?{[`system.==${group}`]:{...ally.system[group],[key]:value}}:{"system.nonlethal":value});
    await change(key==="stable"?true:old+1);await change(old);
    expect(ally.system.hp.value).toBe(7);
    await undoRoutine();
    expect(ally.system.hp.value).toBe(-3);
    expect(ally.system.survival.stable).toBe(false);
  });
it("restores stability after unwinding an unrelated routine with a newer document timestamp",async()=>{
  const {ally,caster,cast}=bearBuff();
  trackHealthWrites(ally,10);
  ally.system.hp.value=-3;ally.system.survival.stable=true;
  await cast();expect(ally.system.hp.value).toBe(7);
  const second={name:"Armor",entries:[{caster:caster.id,book:"wizard",spell:"mage-armor",source:"slot",targets:[ally.id]}]};
  await settleRoutine(second,planRoutine(second).revision);
  await undoRoutine();
  expect(ally.system.timed.entries.map(t=>t.key)).toEqual(["bears-endurance"]);
  await undoRoutine();
  expect(ally.system.hp.value).toBe(-3);
  expect(ally.system.survival.stable).toBe(true);
  expect(ally.getFlag(scope,"stableGuard")).toBeUndefined();
});
it.each(["hp.temp","nonlethal","survival.bleed","abilityDamage","abilityDrain","negativeLevels"])(
  "refuses stale stability when %s changes even without a document timestamp",async field=>{
    const {ally,cast}=bearBuff();
    ally.system.hp.value=-3;ally.system.survival.stable=true;
    await cast();
    const s=ally.system;
    if(field==="hp.temp")s.hp.temp--;
    else if(field==="nonlethal")s.nonlethal--;
    else if(field==="survival.bleed")s.survival.bleed=1;
    else if(field==="negativeLevels")s.negativeLevels={temp:1,permanent:0};
    else s[field]={dex:2};
    await undoRoutine();
    expect(s.hp.value).toBe(-3);expect(s.survival.stable).toBe(false);
  });
it.each([undefined,"",42])("never treats a missing, empty or old numeric proof (%s) as a matching stamp",async proof=>{
  const {ally,cast}=bearBuff();
  ally.system.hp.value=-3;ally.system.survival.stable=true;
  await cast();
  const log=await ledger(),row=log.at(-1).steps.find(s=>s.kind==="timed");
  expect(typeof row.stableRevision).toBe("string");
  expect(row.stableRevision.length).toBeGreaterThan(0);
  row.stableRevision=proof;
  const book=await game.packs.get("world.rebornledger").getDocument();
  await book.update({[`flags.${scope}.economyV1`]:log});
  await undoRoutine();expect(ally.system.survival.stable).toBe(false);
});
it.each([undefined,1])("does not infer immediate stable undo from HP alone after intervening edits (timestamp %s)",async timestamp=>{
  const {ally,cast}=bearBuff();
  trackHealthWrites(ally,timestamp);
  ally.system.hp.value=-3;ally.system.survival.stable=true;
  await cast();expect(ally.system.hp.value).toBe(7);
  await ally.update({"system.hp.value":5});await ally.update({"system.hp.value":7});
  await undoRoutine();expect(ally.system.hp.value).toBe(-3);
  expect(ally.system.survival.stable).toBe(false);
});
it("credits animal HD rather than master level and removes only the gain on undo",async()=>{
  const {caster,ally,actor,values}=fixture();
  ally.hasPlayerOwner=true;ally.system.venue="none";
  const pet=actor(52);
  pet.type="npc";pet.system.build=null;pet.system.bond={master:ally.id,rank:7};
  pet.system.venue="none";pet.system.hp.value=8;
  game.actors.push(pet);
  values.partyRoster={members:[ally.id,caster.id],stewards:[],vault:"",version:1};
  const spell="bears-endurance";
  caster.system.spellSlots["wizard-2"]={capacity:1,known:[spell],prepared:[spell],spent:[]};
  const queue={name:"Companion",entries:[{caster:caster.id,book:"wizard",spell,source:"slot",targets:[pet.id]}]};
  await settleRoutine(queue,planRoutine(queue).revision);
  expect(pet.system.hp.value).toBe(20);
  pet.system.hp.value-=3;await undoRoutine();
  expect(pet.system.hp.value).toBe(5);
});
it("expires Bear's Endurance after healing, and never subtracts twice on later undo",async()=>{
  const {ally,cast,state,expire}=bearBuff();
  await cast();
  ally.system.hp.value=40;
  await expire();expect(state()).toEqual([30,30,2,4]);
  await undoRoutine();expect(state()).toEqual([30,30,2,4]);
});
it("removing the last CON boost uses the new death threshold, not the boosted one",async()=>{
  const {ally,cast,state,expire}=bearBuff();
  await cast();ally.system.hp.value=-1;ally.system.survival.stable=true;
  await expire();expect(state()).toEqual([-11,30,2,4]);
  expect(ally.system.survival).toMatchObject({dead:true,stable:false});
});
it("never gains extra HP from a second copy or a fixed GM maximum",async()=>{
  const {ally,cast,state,expire}=bearBuff();
  ally.system.rulings={values:{hp:30}};
  await cast();expect(state()).toEqual([15,30,2,4]);await expire();expect(state()).toEqual([15,30,2,4]);
  const next=bearBuff();
  await next.cast();
  next.ally.system.timed.entries.push({...next.ally.system.timed.entries[0],id:id(77),end:125});
  await advance(await plan(100,125,{rest:[],effects:true,summons:false,craft:false}));
  expect(next.state()).toEqual([25,40,2,4]);
  await advance(await plan(125,400,{rest:[],effects:true,summons:false,craft:false}));
  expect(next.state()).toEqual([15,30,2,4]);
});
it.each([[15,15],[40,30]])("does not debit unawarded HP for an old 1.4.44 timer at %i HP",async(value,expected)=>{
  const {ally,state,expire}=bearBuff();
  ally.system.timed.entries=[{kind:"spell",id:id(77),key:"bears-endurance",level:1,end:125}];
  ally.system.hp.value=value;
  await expire();expect(state()).toEqual([expected,30,2,4]);
});
it("restores stability on immediate undo when CON lifted a stable character above zero",async()=>{
  const {ally,cast}=bearBuff();
  ally.system.hp.value=-3;ally.system.survival.stable=true;
  await cast();expect(ally.system.hp.value).toBe(7);expect(ally.system.survival.stable).toBe(false);
  await undoRoutine();
  expect(ally.system.hp.value).toBe(-3);expect(ally.system.survival.stable).toBe(true);
});
it("does not double count queued resources, tolerate hidden targets, or apply a stale preview",async()=>{
  const {caster,ally,queue,state,pc,values}=fixture();
  const draft=planRoutine(queue,pc),initial=state();
  for(const cast of queue.entries){
    expect(()=>planRoutine({...queue,entries:Array(4).fill(cast)})).toThrow("Blocked");
  }
  ally.system.secret=true;expect(()=>planRoutine(queue,pc)).toThrow("Blocked");
  ally.system.secret=false;caster.testUserPermission=()=>false;
  expect(()=>planRoutine(queue,pc)).toThrow("Blocked");caster.testUserPermission=()=>true;
  values.governance.disabledBooks=["crb"];expect(()=>planRoutine(queue)).toThrow("Blocked");
  values.governance=emptyPolicy();game.time.worldTime++;
  expect(planRoutine(queue,pc).revision).toBe(draft.revision);
  caster.name="Renamed after preview";
  await expect(settleRoutine(queue,draft.revision)).rejects.toThrow("Conflict");
  expect(state()).toEqual(initial);expect(await ledger()).toHaveLength(0);
});
const unsuitableForm={source:"wild:wolf",size:"medium"};
it.each(["stunned","unconscious"])("rejects %s at positive HP both at preview and before a routine debit",async key=>{
  const {caster,queue,state}=fixture(),{revision}=planRoutine(queue);
  caster.system.timed.entries=[{id:id(81),kind:"condition",key,end:200,level:1}];
  const initial=state();
  expect(()=>planRoutine(queue)).toThrow("Blocked");
  await expect(settleRoutine(queue,revision)).rejects.toMatchObject({code:"Blocked",row:1});
  expect(state()).toEqual(initial);expect(await ledger()).toEqual([]);
});
it("advertises See Invisibility's automatic detection, not just a timer",()=>{
  const {caster}=fixture();
  caster.system.spellSlots["wizard-2"]={capacity:1,known:["see-invisibility"],prepared:["see-invisibility"],spent:[]};
  const entry={caster:caster.id,book:"wizard",spell:"see-invisibility",source:"slot",targets:[caster.id]};
  const summary=planRoutine({name:"Sight",entries:[entry]}).summary;
  expect(summary).not.toMatch(/timer only/i);
  expect(summary).toContain("Detects invisibility in combat");
});
it.each([
  ["dead",a=>{a.system.hp.value=-12}],
  ["unconscious",a=>{a.system.nonlethal=6}],
  ["cannot cast in the current form",a=>{a.system.activePolymorph=unsuitableForm}]
])("rejects a caster who becomes %s after preview and identifies the row",async(reason,change)=>{
  const {caster,ally,queue,state}=fixture();
  queue.entries.unshift({...queue.entries[0],caster:ally.id,targets:[ally.id]});
  const {revision}=planRoutine(queue),before=state();
  change(caster);
  expect(()=>planRoutine(queue)).toThrow("Blocked");
  await expect(settleRoutine(queue,revision)).rejects.toMatchObject({code:"Blocked",row:2,
    detail:expect.stringMatching(`^Row 2: .*${reason}`)});
  expect(state()).toEqual(before);
  expect(ally.system.spellSlots["wizard-1"].spent).toEqual([]);
  expect(await ledger()).toHaveLength(0);
});
it("allows humanoid form and respects the requester's access to Natural Spell at approval",async()=>{
  const {caster,gm,pc,Item,queue,state}=fixture();
  caster.system.activePolymorph={source:"alter:human",size:"medium",
    mechanics:{meld:false,str:0,dex:0,con:0,armor:0,speed:30,senses:[],attacks:[]}};
  const {revision}=planRoutine(queue,pc);
  const msg={id:id(50),author:pc,isContentVisible:true,whisper:[gm.id,pc.id],getFlag:()=>({queue,revision})};
  game.messages.set(msg.id,msg);
  const feat=new Item({type:"feat",name:"Natural Spell",system:{contentId:"naturalSpell"}});
  feat.testUserPermission=user=>user===gm;
  caster.items.push(feat);
  caster.system.activePolymorph=unsuitableForm;
  expect(planRoutine(queue,gm).revision).toBe(revision);
  await expect(settleRoutine(queue,revision,msg)).rejects.toMatchObject({row:1,
    detail:"Row 1: Caster cannot cast in the current form"});
  expect(state()).toEqual([0,3,3,0,0]);
  feat.testUserPermission=()=>true;
  await settleRoutine(queue,revision,msg);
  expect(state()).toEqual([2,2,2,2,2]);
});
it.each([0,1,2,3])("vetoes and refunds a routine when a caster is barred after ledger cursor %d",async cursor=>{
  const {caster,queue,state,doc}=fixture();
  const save=doc.update,before=state(),{revision}=planRoutine(queue);
  let debits;
  doc.update=async patch=>{
    const saved=await save(patch),row=Object.values(patch)[0].at(-1);
    if (row?.phase==="applying" && row.cursor===cursor) {
      debits=state();
      caster.system.activePolymorph=unsuitableForm;
    }
    return saved;
  };
  await expect(settleRoutine(queue,revision)).rejects.toMatchObject({row:1,code:"Blocked"});
  expect(debits).toEqual([cursor>=1?2:0,cursor>=2?2:3,cursor>=3?2:3,0,0]);
  expect(state()).toEqual(before);
  expect((await ledger())[0].phase).toBe("undone");
});
it("compensates all prior debits when one target vetoes the timer write",async()=>{
  const {ally,queue,state}=fixture();
  const before=state(),draft=planRoutine(queue);
  vi.spyOn(ally,"update").mockResolvedValueOnce(undefined);
  await expect(settleRoutine(queue,draft.revision)).rejects.toThrow("Uncertain");
  expect(state()).toEqual(before);expect((await ledger())[0].phase).toBe("undone");
});
it.each([false,true])("reconciles an uncertain final routine write against storage (landed: %s)",async landed=>{
  const {queue,state,doc}=fixture(),prior=state(),save=doc.update;
  let rejected=false,lastApplying,phaseAtCommit;
  doc.update=async patch=>{
    const row=Object.values(patch)[0].at(-1);
    if (row.phase==="applying")lastApplying=row;
    if (!rejected && row.phase==="done"){
      rejected=true;
      phaseAtCommit=lastApplying.phase;
      if(landed)await save(patch);
      return undefined;
    }
    return save(patch);
  };
  const run=settleRoutine(queue,planRoutine(queue).revision);
  if(landed) await run;
  else await expect(run).rejects.toThrow("Uncertain");
  expect(rejected).toBe(true);
  expect(phaseAtCommit).toBe("applying");
  expect((await ledger())[0].phase).toBe(landed?"done":"undone");
  expect(state()).toEqual(landed?[2,2,2,2,2]:prior);
});
it("includes enabled conditional buffs in overlap previews and rechecks on approval",async()=>{
  const {caster,ally,queue,Item}=fixture();
  caster.system.spellSlots["wizard-3"]={capacity:1,known:["heroism"],prepared:["heroism"],spent:[]};
  queue.entries=[{...queue.entries[0],spell:"heroism",targets:[ally.id]}];
  ally.system.house={entries:[]};
  const buff=new Item({type:"buff",name:"Morale",system:{enabled:true,house:{entries:[
    {kind:"bonus",when:"always",target:"attack",type:"morale",amount:3,ability:"str",reason:"Test"}
  ]}}});
  ally.items.push(buff);
  const draft=planRoutine(queue);
  expect(draft.summary).toContain("overlaps");
  buff.system.enabled=false;
  expect(planRoutine(queue).summary).not.toContain("overlaps");
  await expect(settleRoutine(queue,draft.revision)).rejects.toThrow("Conflict");
});
it("reports non-stacking physical armor and shield without suppressing the rest of the spell",()=>{
  const {caster,ally,queue,Item}=fixture();
  const cast=queue.entries[0];
  queue.entries=[cast];
  ally.items.push(new Item({name:"Suit",system:{equipped:true,defense:5,kind:"armor",penalty:0,dexCap:-1}}));
  expect(planRoutine(queue).summary).toContain("overlaps");
  caster.items.push(new Item({name:"Guard",system:{equipped:true,defense:4,kind:"shield",penalty:0,dexCap:-1}}));
  caster.system.spellSlots["wizard-1"].prepared=["shield"];
  cast.spell="shield";cast.targets=[caster.id];
  expect(planRoutine(queue).summary).toContain("overlaps");
});
it("honors spontaneous counts, personal targeting, stronger bonuses and keyed energy resistance",async()=>{
  const {caster,ally,queue}=fixture();
  const raw=queue.entries[0];
  caster.system.build.steps.forEach(s=>s.job="sorcerer");
  caster.system.spellSlots["sorcerer-1"]={capacity:1,prepared:[],known:["mage-armor","shield"],spent:[]};
  raw.book="sorcerer";queue.entries=[raw];
  expect(()=>planRoutine(queue)).toThrow("Blocked");
  raw.targets=[ally.id];raw.spell="shield";expect(()=>planRoutine(queue)).toThrow("Blocked");
  raw.spell="mage-armor";
  ally.system.timed.entries=[{kind:"spell",key:"mage-armor",id:id(9),end:100000,level:10}];
  expect(planRoutine(queue).summary).toContain("overlaps");
  ally.system.timed.entries=[{kind:"spell",key:"resist-energy",id:id(9),energy:"fire",end:10000,level:7}];
  expect(timedBonuses(ally)).toMatchObject([{stat:"resist",energy:"fire",value:20}]);
  for(const id of ["freedom-of-movement","death-ward","see-invisibility","heightened-awareness","resistance"])
    expect(timedSpells.some(s=>s.id===id)).toBe(true);
});
it("limits Heightened Awareness to Perception and trained Knowledge without stacking competence",()=>{
  const {caster}=fixture();
  caster.system.timed.entries=[{kind:"spell",key:"heightened-awareness",id:id(9),end:200,level:5}];
  const list=timedBonuses(caster);
  const check=(id,rank)=>skillModifier({id,rank,ability:id==="perception"?"wis":"int"},list,new Set());
  expect(check("knowledgeArcana",1)).toBe(2);
  expect(check("knowledgeArcana",0)).toBe(0);
  expect(check("spellcraft",1)).toBe(0);
  expect(check("perception",0)).toBe(2);
  list.push({source:"other",stat:"skill",type:"competence",value:3});
  expect(check("knowledgeArcana",1)).toBe(3);
});
it("keeps the true image and DC in GM storage only, reveals and re-seals by undo",async()=>{
  const {caster,gm,pc,Item,chat}=fixture();
  const original=new Item({name:"PrivateOnyx",system:{price:123456,contentId:"magic-cloak-of-resistance-1",summary:"HiddenLore"}});
  game.items.push(original);original.testUserPermission=u=>u.isGM;
  expect(appraisal(original)).toEqual({dc:20,skill:"spellcraft"});
  await maskItem(original,caster,"Grey shawl",39);
  const item=caster.items.at(-1);
  item._stats.modifiedTime=null;
  game.user=pc;await attempt(item,caster.id);
  expect(chat.mock.calls[0][0].rolls).toBeUndefined();
  expect(chat.mock.calls[0][0].flags[scope].identify).toMatchObject({containerId:caster.id,appraiserId:caster.id});
  expect(item.system).not.toHaveProperty("identifySkill");
  expect(chat.mock.calls[0][0].flags[scope].identify.revision).toBe(0);
  const summary=getActorSummary(caster.id).items.at(-1);
  expect(summary).toEqual({name:"Grey shawl",type:"gear",weight:1,id:item.id,identified:false});
  expect(item.system.identifyDC).toBeFalsy();expect(device(item)).toBeUndefined();expect(tradable(item)).toBe(false);
  expect(JSON.stringify([item.system,item.name,summary,chat.mock.calls])).not.toMatch(/PrivateOnyx|HiddenLore|123456|magic-cloak|identifyDC.:39/);
  await expect(reveal(item)).rejects.toThrow("Unavailable");
  game.user=gm;await reveal(item);
  expect(item.name).toBe(original.name);expect(item.system.price).toBe(123456);
  await undo((await ledger()).at(-1).id);expect(item.name).toBe("Grey shawl");expect(item.system.identified).toBe(false);
});
async function inspection(dc=99) {
  const f=fixture(),{caster,pc,gm,Item,values,chat}=f;
  const original=new Item({name:"True name",system:{price:777,contentId:"magic-cloak-of-resistance-1"}});
  game.items.push(original);values.settlement="auto";
  await maskItem(original,caster,"Wrapped",dc);
  const item=caster.items.at(-1),roll=vi.spyOn(foundry.dice.Roll.prototype,"evaluate");
  async function send(target=item,appraiserId=caster.id,user=pc){
    game.user=user;await attempt(target,appraiserId);
    const m=await chat.mock.results.at(-1).value;
    Object.assign(m,{author:user,isContentVisible:true,blind:false,rolls:[],getFlag:(s,k)=>m.flags[s][k]});
    game.messages.set(m.id,m);game.user=gm;
    return m;
  }
  return {...f,item,roll,send};
}
it("follows a sealed lot between observable loot and a fighter, locking each PC (not each owner or container)",async()=>{
  const {caster,ally:fighter,actor,pc,gm,Item,chat,send,doc,roll}=await inspection();
  const coOwner={id:id(8),active:true,isGM:false};
  game.users.set(coOwner.id,coOwner);
  const box=actor(5),backup=actor(6);
  game.actors.push(box,backup);
  box.type="loot";box.system.venue="loot";
  for(const container of [box,fighter])container.testUserPermission=(u,level)=>u.isGM || level==="OBSERVER";
  const original=new Item({name:"Secret Blade",system:{price:230000,quantity:2,
    contentId:"magic-cloak-of-resistance-1"},flags:{[scope]:{tradeGood:true}}});
  original.parent=box;box.items.push(original);
  await maskItem(original,box,"Bound parcel",99);
  expect(original.getFlag(scope,"tradeGood")).toBeUndefined();
  game.user=pc;
  expect(canAttempt(original)).toBe(true);
  await expect(attempt(original,fighter.id)).rejects.toThrow("Blocked");
  await expect(attempt(original,box.id)).rejects.toThrow("Blocked");
  box.system.secret=true;
  await expect(attempt(original,caster.id)).rejects.toThrow("Blocked");
  box.system.secret=false;
  game.user=gm;
  const first=await send(original,caster.id),stale=await send(original,backup.id);
  await adjudicate(first);
  expect(first.flags[scope].identify).toMatchObject({containerId:box.id,appraiserId:caster.id});
  expect(()=>transfer(box,fighter,original.id,1,0)).toThrow("Blocked");
  expect(()=>transfer(box,fighter,original.id,2,1)).toThrow("Blocked");
  await commit("trade",undefined,()=>transfer(box,fighter,original.id,2,0));
  const outbound=(await ledger()).at(-1),parcel=fighter.items.at(-1);
  expect(box.items.get(original.id)).toBeUndefined();
  expect(parcel.system.seal).toBe(original.system.seal);
  await expect(adjudicate(stale)).rejects.toThrow("Conflict");
  const shared=await send(parcel,caster.id,coOwner);
  await expect(adjudicate(shared)).rejects.toThrow("Duplicate");
  const second=await send(parcel,backup.id);
  backup.testUserPermission=(u,level)=>u.isGM || level==="OBSERVER";
  await expect(adjudicate(second)).rejects.toThrow("Blocked");
  backup.testUserPermission=()=>true;
  await adjudicate(second);
  expect(roll).toHaveBeenCalledTimes(2);
  expect(JSON.stringify([parcel.system,parcel.flags,chat.mock.calls,outbound])).not.toMatch(/Secret Blade|230000|magic-cloak|tradeGood/);
  expect(doc.getFlag(scope,"economyV1").find(e=>e.mask?.key===parcel.system.seal).mask.checks)
    .toMatchObject([{appraiserActorId:caster.id,containerId:box.id},{appraiserActorId:backup.id,containerId:fighter.id}]);
  await commit("trade",undefined,()=>transfer(fighter,box,parcel.id,2,0));
  const inbound=(await ledger()).at(-1);
  await undo(inbound.id);
  const returned=fighter.items.get(parcel.id);
  await reveal(returned);
  expect(returned.name).toBe("Secret Blade");
  expect(returned.getFlag(scope,"tradeGood")).toBe(true);
  await undo((await ledger()).at(-1).id);
  expect(returned.getFlag(scope,"tradeGood")).toBeUndefined();
  await undo(outbound.id);
  const restored=box.items.get(original.id);
  expect(restored.name).toBe("Bound parcel");
  await expect(adjudicate(await send(restored,caster.id))).rejects.toThrow("Duplicate");
});
it("treats a legacy check as the original container PC's attempt even when another PC can now inspect it",async()=>{
  const {caster,ally,doc,item,send,roll}=await inspection();
  const first=await send();
  const flag=first.flags[scope].identify;
  first.flags[scope].identify={actor:flag.containerId,item:flag.item,seal:flag.seal,revision:flag.revision,day:flag.day};
  const rows=await ledger();
  rows[0].mask.checks=[{request:first.id,user:first.author.id,day:flag.day,die:5,total:10}];
  await doc.update({ledger:rows});
  await expect(adjudicate(await send())).rejects.toThrow("Duplicate");
  ally.testUserPermission=()=>true;
  await adjudicate(await send(item,ally.id));
  expect(roll).toHaveBeenCalledOnce();
  expect((await ledger())[0].mask.checks.at(-1).appraiserActorId).toBe(ally.id);
  expect((await ledger())[0].steps[0].actor).toBe(caster.id);
});
it("offers only eligible appraisers and verifies the selected actor before the whisper",async()=>{
  const {caster,ally,pc,item,chat}=await inspection();
  game.user=pc;
  const input=vi.fn(async()=>({appraiser:ally.id}));
  foundry.applications.api.DialogV2.input=input;
  await attempt(item);
  expect(input.mock.calls[0][0].content).toContain(ally.name);
  expect(chat.mock.calls[0][0].flags[scope].identify).toMatchObject({containerId:caster.id,appraiserId:ally.id});
  input.mockImplementationOnce(async()=>{
    ally.testUserPermission=(u,level)=>u.isGM || level==="OBSERVER";
    return {appraiser:ally.id};
  });
  await expect(attempt(item)).rejects.toThrow("Conflict");
  expect(chat).toHaveBeenCalledOnce();
});
it("keeps a spent technique private while sealed and preserves its remaining uses on reveal to a new holder",async()=>{
  const {caster,actor,Item}=fixture(),box=actor(5);
  box.type="loot";box.system.venue="loot";game.actors.push(box);
  caster.system.lastRest=90;
  const charm=new Item({name:"Quiet halo",system:{technique:{template:"wondrous",uses:2,manual:"Light the halo"}}});
  charm.parent=box;box.items.push(charm);
  box.flags={[`techniqueUses.${charm.id}`]:{rest:null,ids:["spent"]}};
  expect(usesLeft(box,charm)).toBe(1);
  await maskItem(charm,box,"Pouch",90);
  expect(charm.getFlag(scope,"techniqueUses")).toBeUndefined();
  await commit("trade",undefined,()=>transfer(box,caster,charm.id,1,0));
  const pouch=caster.items.at(-1);
  expect(JSON.stringify(pouch.toObject())).not.toMatch(/techniqueUses|Quiet halo|Light the halo|spent/);
  await reveal(pouch);
  expect(usesLeft(caster,pouch)).toBe(1);
  await undo((await ledger()).at(-1).id);
  expect(pouch.getFlag(scope,"techniqueUses")).toBeUndefined();
  expect(usesLeft(caster,pouch)).toBe(0);
});
it("P16R1 does not accept identification requests on a hazard",async()=>{
  const {caster,item,chat}=await inspection();
  caster.type="hazard";
  await expect(attempt(item)).rejects.toThrow("Blocked");
  expect(chat).not.toHaveBeenCalled();
});
it("rolls only on the designated GM and locks a failed check across messages until the next game day",async()=>{
  const {send,roll,item,pc,gm}=await inspection();
  const m=await send();expect(roll).not.toHaveBeenCalled();
  game.user=pc;await expect(adjudicate(m)).rejects.toThrow("Unavailable");game.user=gm;
  for(const rolls of [null,{},[{total:20,formula:"1d20"}]]){
    m.rolls=rolls;await expect(adjudicate(m)).rejects.toThrow("Blocked");
  }
  expect(roll).not.toHaveBeenCalled();
  m.rolls=[];await adjudicate(m);
  await expect(adjudicate(await send())).rejects.toThrow("Duplicate");
  expect(roll).toHaveBeenCalledExactlyOnceWith({allowInteractive:false});
  expect(item.system.identified).toBe(false);
  game.time.worldTime+=86400;
  await expect(adjudicate(m)).rejects.toThrow("Conflict");
  await adjudicate(await send());
  expect((await ledger())[0].mask.checks.map(c=>c.day)).toEqual([0,1]);
  expect(roll).toHaveBeenCalledTimes(2);
});
it("restores the GM verdict on redraw and does not roll again after a reveal or undo",async()=>{
  const {send,roll,item}=await inspection(1),m=await send();
  await adjudicate(m);expect(item.name).toBe("True name");
  const hooks={},append=vi.fn();
  vi.stubGlobal("Hooks",{on:(k,fn)=>hooks[k]=fn});
  initIdentification();
  hooks.renderChatMessageHTML(m,{querySelector:()=>null,ownerDocument:{createElement:()=>({dataset:{}})},append});
  await vi.waitFor(()=>expect(append).toHaveBeenCalledOnce());
  expect(append.mock.calls[0][0].dataset.identification).toBe("passed");
  expect((await ledger()).at(-1).request).toBe(m.id);
  await undo((await ledger()).at(-1).id);
  await expect(adjudicate(await send())).rejects.toThrow("Duplicate");
  expect(item.system.identified).toBe(false);expect(roll).toHaveBeenCalledOnce();
});
it("offers undo only for the latest revealed item, not another item with a finance marker",async()=>{
  const {send,item,wand,queue}=await inspection(1);
  await adjudicate(await send());
  const hooks={};
  vi.stubGlobal("Hooks",{on:(k,fn)=>hooks[k]=fn});
  initIdentification();
  const controls=async item=>{
    const root={dataset:{},children:[],ownerDocument:{createElement:()=>({dataset:{},addEventListener(){}})},
      append(b){this.children.push(b);this.lastElementChild=b}};
    hooks.renderGearSheet({item},{querySelector:()=>root});
    await new Promise(resolve=>setTimeout(resolve,0));
    return root.children.map(b=>b.dataset.reborn);
  };
  wand.proof="unrelated";
  expect(await controls(wand)).not.toContain("undoReveal");
  expect(await controls(item)).toContain("undoReveal");
  await settleRoutine(queue,planRoutine(queue).revision);
  expect(await controls(item)).not.toContain("undoReveal");
});
it("invalidates worn bonuses and wounded rules on an identification-only change",()=>{
  const {caster,Item}=fixture();
  const belt=new Item({name:"Belt",system:{equipped:true,contentId:"magic-belt-of-mighty-constitution-2",identified:false}});
  caster.items.push(belt);
  caster.system.hp.value=character(caster).values.hp;
  caster.system.house={entries:[{kind:"adjust",target:"ac",amount:2,type:"luck",ability:"dex",reason:"Test",when:"wounded"}]};
  const prior=character(caster);
  belt.system.identified=true;
  expect(character(caster).values.hp).toBe(prior.values.hp+5);
  expect(character(caster).values.ac).toBe(prior.values.ac+2);
  belt.system.identified=false;
  expect(character(caster).values).toEqual(prior.values);
});
it("never matches a masked item by its old name, price, aliases or registry identity",async()=>{
  const {caster,pc,Item}=fixture();
  const hidden=new Item({name:"PrivateOnyx",system:{identified:false,price:123456,contentId:"magic-cloak-of-resistance-1",
    unidentifiedName:"Grey shawl",summary:"HiddenLore",equipped:true}});
  game.items.push(hidden);caster.items.push(hidden);game.user=pc;
  expect((await search("PrivateOnyx"))).toHaveLength(0);
  expect((await searchCatalog("PrivateOnyx",{source:"world"}))).toHaveLength(0);
  const info=[itemView(hidden),gearLabel(hidden),await search("Grey shawl"),await searchCatalog("Grey shawl",{source:"world"}),getActorSummary(caster.id)];
  expect(JSON.stringify(info)).not.toMatch(/PrivateOnyx|HiddenLore|123456|magic-cloak/);
  expect(character(caster).worn.save).toBe(0);
});
it("uses the executed attack scheme, not the active one, and never falls back for a missing scheme",()=>{
  const {caster}=fixture();
  const first={id:id(5),name:"One",style:"main",ability:"str",bonus:0,count:1,faces:6,flat:0,threshold:20,
    multiplier:2,reach:5,minimum:5,range:0,type:"piercing",enhancement:0,tags:[],parts:[],fxPreset:{style:"thrust",color:"gold"}};
  const second={...first,id:id(6),fxPreset:{style:"slash",color:"frost"}};
  caster.system.loadout={...defaultLoadout,active:first.id,profiles:[first,second]};
  expect(bindingFx(caster,{kind:"series",schemeId:second.id})).toEqual(second.fxPreset);
  expect(bindingFx(caster,{kind:"strike",schemeId:id(7)})).toBeUndefined();
  expect(bindingFx(caster,{kind:"strike"})).toEqual(first.fxPreset);
});
it("only emits whitelisted presentation metadata for resolved visible actions",()=>{
  const {caster}=fixture();
  const scene=game.scenes.active={};
  const source={actor:caster,parent:scene,object:{isVisible:true},id:"s"};
  const fx={style:"beam",color:"gold",asset:"jb2a.sample.01"};
  const signal={actionId:"action",contentId:"cast",source,visibility:"public",fxPreset:fx};
  const payload=project("actionResolved",signal);
  expect(payload.fxPreset).toEqual(fx);expect(Object.isFrozen(payload.fxPreset)).toBe(true);
  expect(project("actionRolled",signal).fxPreset).toBeUndefined();
  expect(project("actionResolved",{...signal,blind:true}).fxPreset).toBeUndefined();
  for(const asset of ["https://example.test/x","../a","jb2a.__proto__","jb2a.fx<script>"])
    expect(fxPreset.safeParse({...fx,asset}).success).toBe(false);
  source.hidden=true;expect(project("actionResolved",signal)).toBeNull();
});
it("requires both visible opponents and an authorized eligible client for a reaction",()=>{
  const {caster,ally,pc}=fixture();game.user=pc;
  const scene=game.scenes.active={tokens:[]};
  const turns=[caster,ally].map((actor,i)=>({actor,id:id(10+i),token:{actor,parent:scene,id:id(20+i),object:{isVisible:true},disposition:i?1:-1}}));
  const c=game.combat={active:true,started:true,round:2,turn:0,turns,getFlag:()=>undefined};
  expect(eligible(c,...turns,false)).toBe(true);
  turns[0].token.hidden=true;expect(eligible(c,...turns,false)).toBe(false);
  turns[0].token.hidden=false;caster.system.secret=true;expect(eligible(c,...turns,false)).toBe(false);
  caster.system.secret=false;ally.testUserPermission=()=>false;expect(eligible(c,...turns,false)).toBe(false);
});

it("keeps optional Sequencer playback local, with no work for missing providers or hidden targets",async()=>{
  const {caster}=fixture();
  const source={id:"src",actor:caster,object:{isVisible:true}},target={id:"to",actor:caster,object:{isVisible:true}};
  game.scenes.active={tokens:collection([source,target])};
  const play=vi.fn(),effect=vi.fn(()=>({file(){return this},tint(){return this},atLocation(){return this},stretchTo(){return this}}));
  vi.stubGlobal("Sequence",class {effect=effect;play=play});
  const fx={style:"arrow",color:"gold",asset:"jb2a.test"};
  await playPreset("src",["to"],fx);expect(effect).not.toHaveBeenCalled();
  game.modules.set("sequencer",{active:true});target.hidden=true;
  await playPreset("src",["to"],fx);expect(effect).not.toHaveBeenCalled();
  target.hidden=false;await playPreset("src",["to"],fx);
  expect(play).toHaveBeenCalledExactlyOnceWith({local:true});
});

function reactionFixture(){
  const {caster,ally,pc,values,chat}=fixture();
  const hooks={},mounted=[];
  vi.stubGlobal("Hooks",{on:(key,fn)=>hooks[key]=fn});
  game.settings.register=vi.fn();game.user=pc;
  foundry.utils.flattenObject=x=>x;
  const parent={append:node=>mounted.push(node.dataset.reaction)};
  vi.stubGlobal("document",{body:parent,querySelector:()=>null,createElement:()=>({dataset:{},append(){},setAttribute(){},addEventListener(){},remove(){}})});
  const scene=game.scenes.active={tokens:[]};
  const turns=[caster,ally].map((actor,i)=>({actor,id:id(10+i),token:{actor,parent:scene,id:id(20+i),object:{isVisible:true},disposition:i?1:-1}}));
  scene.tokens=collection(turns.map(p=>p.token));
  const event={id:"first",kind:"strike",phase:"done",source:turns[0].id,targets:[turns[1].id],clock:{round:1,turn:0}};
  const c=game.combat={active:true,started:true,round:2,turn:0,turns,combatant:turns[0],getFlag:(_,key)=>key==="events"?[event]:key==="turnTracker"?true:undefined};
  initReactions();
  return {hooks,mounted,turns,event,c,values,chat,scene};
}
it("dispatches reaction modes locally without writing a chat message or waiting for a modal",()=>{
  const {hooks,mounted,turns,event,c,values,chat}=reactionFixture();
  for(const mode of ["off","banner","highlight"]){
    values.reactionAlert=event.id=mode;
    hooks.updateCombat(c,{[`flags.${scope}.events`]:[event]});
  }
  event.id="hidden";turns[0].token.hidden=true;
  hooks.updateCombat(c,{[`flags.${scope}.events`]:[event]});
  hooks.deleteCombat();
  expect(mounted).toEqual(["banner","highlight"]);expect(chat).not.toHaveBeenCalled();
});
it("uses movement endpoints even when the animated document still shows the origin",()=>{
  const {hooks,mounted,turns,values,scene}=reactionFixture();
  vi.stubGlobal("CONST",{GRID_TYPES:{SQUARE:1}});
  values.reactionAlert="banner";
  Object.assign(scene,{grid:{type:1,size:100,distance:5},levels:{size:1},walls:{size:0}});
  const origin={x:900,y:900,level:"ground",elevation:0};
  const destination={...origin,x:800};
  turns.forEach(({token},i)=>Object.assign(token,origin,{x:900+i*100,width:1,height:1}));
  Object.assign(turns[1].actor.system.battle,{threatens:true,opportunities:1});
  const source=turns[0].token;
  const move={method:"dragging",pending:{waypoints:[]},origin,destination};
  hooks.moveToken(source,move,{});
  expect(mounted).toEqual(["banner"]);
  source.x=800;
  hooks.moveToken(source,{...move,method:"keyboard"},{});
  hooks.moveToken(source,{...move,destination:origin},{});
  hooks.moveToken(source,{...move,destination:{...destination,level:"upper"}},{});
  hooks.moveToken(source,move,{isUndo:true});
  source.hidden=true;
  hooks.moveToken(source,move,{});
  hooks.deleteCombat();
  expect(mounted).toEqual(["banner","banner"]);
});
function manualFixture(){
  const {hooks,mounted,turns,values,scene,c}=reactionFixture();
  vi.stubGlobal("CONST",{GRID_TYPES:{SQUARE:1}});
  values.reactionAlert="banner";
  Object.assign(scene,{grid:{type:1,size:100,distance:5},levels:{size:1},walls:{size:0}});
  const origin={x:900,y:900,level:"ground",elevation:0};
  turns.forEach(({token},i)=>Object.assign(token,origin,{x:900+i*100,width:1,height:1}));
  const [source,reactor]=turns;
  reactor.actor.hasPlayerOwner=true;
  Object.assign(reactor.actor.system.battle,{threatens:true,opportunities:1});
  const move={id:id(29),method:"dragging",pending:{waypoints:[]},origin,destination:{...origin,x:800}};
  const raw={id:id(27),private:true,kind:"ruling",source:source.id,targets:[reactor.id],phase:"done",
    clock:{round:1,turn:1},veil:{subjects:[source.id],kind:"invisible"}};
  const flags={turnTracker:true,events:[projected(raw,c)]};
  c.getFlag=(_,k)=>flags[k];
  const step=(n,x=900)=>hooks.moveToken(source.token,{...move,id:id(n),origin:{...origin,x},destination:{...origin,x:x-100}},{});
  const ack=n=>{
    flags.visibleMove=id(n);
    hooks.updateCombat(c,{[`flags.${scope}.visibleMove`]:id(n)});
  };
  return {hooks,mounted,c,source,reactor,move,raw,flags,step,ack};
}
it("withholds manual reactions without GM visibility confirmation and accounts for private AoO spending",()=>{
  const {hooks,mounted,c,source,reactor,move,raw,flags}=manualFixture();
  expect(JSON.stringify(flags.events)).not.toContain(source.id);
  hooks.moveToken(source.token,move,{});
  expect(mounted).toEqual([]);
  const spent=projected({...raw,veil:undefined,kind:"aoo",source:reactor.id,targets:[source.id],cycle:1},c);
  expect(JSON.stringify(spent)).not.toContain(source.id);
  flags.events.push(spent);
  expect(opportunities(c,reactor)).toHaveLength(1);
  flags.visibleMove=move.id;
  hooks.updateCombat(c,{[`flags.${scope}.visibleMove`]:move.id});
  expect(mounted).toEqual([]);
  spent.phase="undone";
  expect(opportunities(c,reactor)).toHaveLength(0);
  hooks.moveToken(source.token,{...move,id:id(30)},{});
  expect(mounted).toEqual([]);
  flags.visibleMove=id(30);
  hooks.updateCombat(c,{[`flags.${scope}.visibleMove`]:id(30)});
  expect(mounted).toEqual(["banner"]);
  hooks.deleteCombat();
});
it.each(["moves first","confirmations first"])("matches rapid manual moves by ID with %s",order=>{
  const {step,ack,mounted,hooks}=manualFixture();
  if(order==="moves first"){step(1);step(2,800);}
  else {ack(1);ack(2);}
  expect(mounted).toEqual([]);
  if(order==="moves first"){ack(1);ack(2);}
  else {step(1);step(2,800);}
  expect(mounted).toEqual(["banner"]);
  ack(1);step(1);
  expect(mounted).toEqual(["banner"]);
  hooks.deleteCombat();
});
it("reads the delivered confirmation even when the combat document has already advanced",()=>{
  const {step,hooks,flags,c,mounted}=manualFixture();
  step(1);step(2,800);
  flags.visibleMove=id(2);
  hooks.updateCombat(c,{[`flags.${scope}.visibleMove`]:id(1)});
  expect(mounted).toEqual(["banner"]);
  hooks.deleteCombat();
});
it.each(["canvasTearDown","combatTurnChange","deleteCombat"])("drops both sides of a manual move on %s",hook=>{
  const {step,ack,mounted,hooks,c}=manualFixture();
  step(1);ack(2);
  hooks[hook](c);
  step(2);ack(1);
  expect(mounted).toEqual([]);
  step(3);ack(3);
  expect(mounted).toEqual(["banner"]);
  hooks.deleteCombat();
});
it("expires pending moves and early confirmations after eight seconds, even if the combat flag remains",()=>{
  vi.useFakeTimers();
  const {step,ack,mounted,hooks}=manualFixture();
  step(1);ack(2);
  vi.advanceTimersByTime(8000);
  step(2);ack(1);
  expect(mounted).toEqual([]);
  hooks.deleteCombat();
});
it.each(["moves","confirmations"])("retains the last 16 %s and only notifies for visible pairs",side=>{
  const {step,ack,mounted,hooks,source}=manualFixture();
  const [first,other]=side==="moves"?[step,ack]:[ack,step];
  for(let n=1;n<=17;n++)first(n);
  other(1);
  expect(mounted).toEqual([]);
  other(2);
  expect(mounted).toEqual(["banner"]);
  source.token.hidden=true;
  other(3);
  expect(mounted).toEqual(["banner"]);
  hooks.deleteCombat();
});
