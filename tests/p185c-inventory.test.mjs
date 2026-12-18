import { afterEach, beforeAll, expect, it, vi } from "vitest";
import { catalogById } from "../src/content/catalog";
import { ledger, undo } from "../src/economy/ledger";
import { emptyPolicy } from "../src/governance/policy";
import * as picker from "../src/picker";
import { armorFailure, inventoryWidgets } from "../src/sheet/inventory";
import { initInventoryCreation } from "../src/sheet/inventory-create";
import { buildCreation, catalogRows } from "../src/sheet/inventory-create-data";
import * as creationData from "../src/sheet/inventory-create-data";
import { transact } from "../src/sheet/inventory-transfer";
import { review } from "../src/ux/requests";
import * as policy from "../src/governance/policy";
import * as cards from "../src/lab/card-record";
import * as battle from "../src/lab/battle-state";
import * as privacy from "../src/lab/private-events";
import * as sizePanel from "../src/character/size-panel";
import { writerEpoch } from "../src/lab/authority";
import { turnWrite } from "../src/lab/turn";
import { commit, quantityStep } from "../src/economy/ledger";
import { initAttackAmmo } from "../src/sheet/attack-ammo";
import { effectAction } from "../src/sheet/buff-actions";
import { initItemEdits, itemEditor } from "../src/item/service";
import { itemDetails } from "../src/item/details";
import { configurePaths, initPoolRequests } from "../src/content/panel";

beforeAll(()=>{initInventoryCreation();initItemEdits();initPoolRequests();});
afterEach(()=>{vi.useRealTimers();vi.restoreAllMocks();vi.unstubAllGlobals();});
const scope="pf1-reborn",id=n=>String(n).padStart(16,"0");
const blade={mode:"base",source:"weapon-longsword",name:"Flame",quantity:1,container:"",
  material:"coldIron",enhancement:1,masterwork:true,notes:"Inscription"};
function fixture(player=false) {
  const gm={id:id(1),isGM:true,active:true,role:4,name:"GM"},pc={id:id(2),isGM:false,active:true,name:"Player"};
  const settings={economy:true,labGM:gm.id,governance:emptyPolicy(),loadMode:"light"};
  let serial=100,log=[],claims={};
  const randomID=()=>id(serial++);
  const doc={getFlag:(_,k)=>structuredClone({economyV1:log,routineClaims:claims}[k]),
    async update(patch){
      log=structuredClone(patch[`flags.${scope}.economyV1`]??log);
      claims=structuredClone(patch[`flags.${scope}.==routineClaims`]??claims);
      return this;
    }};
  const book={metadata:{packageType:"world"},ownership:{PLAYER:"NONE",TRUSTED:"NONE",ASSISTANT:"NONE"},
    testUserPermission:u=>u.isGM,locked:false,documentName:"JournalEntry",getDocument:async()=>doc,getDocuments:async()=>[doc],set:vi.fn()};
  const pack={visible:true,documentName:"Item",testUserPermission:()=>true};
  class Item {
    constructor({_id=randomID(),name="Rope",img="bag.svg",system,flags}) {
      Object.assign(this,{name,img,id:_id,visible:true,isOwner:true,type:"gear",_stats:{modifiedTime:1},
        flags:flags?.[scope]??{},system:{kind:"gear",quantity:1,price:1,weight:1,reserved:"",carried:true,equipped:false,...system}});
    }
    testUserPermission(){return true;}
    toObject(){return {system:structuredClone(this.system)};}
    getFlag(_,key){return this.flags[key];}
    async update(patch) {
      if (patch["==system"]) this.system=structuredClone(patch["==system"]);
      if ("system.equipped" in patch) this.system.equipped=patch["system.equipped"];
      for (const [path,value] of Object.entries(patch)) if (path.startsWith("system."))
        this.system[path.replace(/^system\.(==)?/,"")]=structuredClone(value);
      this.flags.financeStep=patch[`flags.${scope}.financeStep`];
      this._stats.modifiedTime++;
      return this;
    }
  }
  function person(n) {
    const items=Object.assign([],{get:id=>items.find(i=>i.id===id)});
    return {id:id(n),uuid:`Actor.${id(n)}`,name:`Hero ${n}`,type:"character",items,visible:true,isOwner:true,
      system:{npcScores:{str:10},wallet:{pp:0,gp:0,sp:0,cp:0}},
      testUserPermission:(u,p)=>u.isGM || p==="OBSERVER" || n===3,
      getFlag(_,k){if (k==="personalPacking") return this.links;},
      toObject(){return {system:this.system};},
      async update(patch){this.links=patch[`flags.${scope}.personalPacking`];return this;},
      add(data){const item=new Item(data);item.parent=this;items.push(item);return item;},
      async createEmbeddedDocuments(_,rows){return rows.map(r=>this.add(r));},
      async deleteEmbeddedDocuments(_,ids){return items.splice(items.findIndex(i=>ids.includes(i.id)),1);}};
  }
  const actor=person(3),target=person(4),viewer=player?pc:gm;
  const input=vi.fn(async()=>({quantity:1})),confirm=vi.fn(async()=>true);
  const chat=vi.fn(async data=>{
    const m={...data,id:randomID(),author:game.user,isContentVisible:true,timestamp:Date.now(),getFlag:(_,k)=>data.flags[scope][k]};
    game.messages.set(m.id,m);
    return m;
  });
  vi.stubGlobal("game",{user:viewer,users:new Map([[gm.id,gm],[pc.id,pc]]),actors:new Map([[actor.id,actor],[target.id,target]]),
    messages:new Map(),modules:new Map(),packs:new Map([["world.rebornledger",book],[`${scope}.content`,pack],[`${scope}.spells`,pack]]),
    ready:true,scenes:[],combats:[],time:{worldTime:0},socket:{connected:true},i18n:{lang:"en",localize:k=>k},
    settings:{settings:new Map([[`${scope}.governance`,{}]]),get:(_,k)=>settings[k]}});
  vi.stubGlobal("CONST",{USER_ROLES:{GAMEMASTER:4}});
  vi.stubGlobal("ui",{notifications:{info:vi.fn(),warn:vi.fn(),error:vi.fn()}});
  vi.stubGlobal("foundry",{documents:{Item,ChatMessage:{create:chat}},utils:{randomID,escapeHTML:String},
    applications:{api:{DialogV2:{confirm,input}}}});
  const ctx={viewer,actor,items:actor.items,gm:!player,mode:"free",editable:true,verify:vi.fn(),refresh:vi.fn(),say:(_,en)=>en};
  const bag=()=>inventoryWidgets(ctx)["inventory-grouped"];
  const row=item=>bag().groups.flatMap(g=>g.rows).find(r=>r.id===item.id)?.cells;
  return {actor,target,gm,pc,pack,settings,ctx,bag,row,confirm,input};
}

it.each(["create","give"])("blocks %s before writing when an observer's policy excludes the source",async route=>{
  const {actor,ctx,pc,gm,target}=fixture();
  const decide=policy.decision;
  vi.spyOn(policy,"decision").mockImplementation((p,zh,user)=>decide(user===pc?
    {...emptyPolicy(),bans:[{kind:"content",id:blade.source,reason:""}]}:p,zh,user));
  if(route==="create") expect(()=>buildCreation(blade,actor,gm)).toThrow("Blocked");
  else {
    const i=actor.add({system:{contentId:blade.source,quantity:2}});
    vi.spyOn(picker,"pick").mockResolvedValue({id:target.id});
    const row=inventoryWidgets(ctx)["inventory-grouped"].groups.flatMap(g=>g.rows).find(r=>r.id===i.id);
    await expect(row.cells.give.run()).rejects.toThrow("Blocked");
    expect(i.system.quantity).toBe(2);
  }
  expect(await ledger()).toHaveLength(0);
});

it.each(["save","activate"])("checks invalid duration before disabled buff %s",async route=>{
  const {actor,ctx}=fixture(true);
  const details={category:"buff",duration:"unknown"};
  const item=actor.add({name:"Bad duration",system:{enabled:false,details}});
  item.type="buff";
  const state={ctx,visible:[item],action:fn=>async()=>fn(),verify:ctx.verify};
  if(route==="activate") await expect(effectAction(state,{kind:"buff",key:item.id},true)()).rejects.toThrow("Invalid");
  else await expect(itemEditor(item,true).save({name:item.name,summary:"",enabled:false,details})).rejects.toThrow("Invalid");
  expect(game.messages.size).toBe(0);
});

function ranged() {
  const {gm,actor}=fixture();
  const bow=actor.add({system:{equipped:true,details:{category:"weapon",ammo:"arrow"}}});
  const ammo=actor.add({system:{contentId:"weapon-arrows",quantity:1}});
  const other=actor.add({system:{quantity:2}});
  actor.system.loadout={profiles:[{id:bow.id,group:`weapon_${bow.id}`}]};
  const combat=game.combat={id:id(800),active:true,started:true,turns:[{id:"archer",actor,token:{actor,actorLink:true}}],getFlag:()=>undefined};
  game.combats=[combat];
  let log=[];
  vi.useFakeTimers();
  const hook=vi.fn();
  vi.stubGlobal("Hooks",{on:hook});
  vi.spyOn(battle,"events").mockImplementation(()=>log);
  vi.spyOn(cards,"cachedRecord").mockReturnValue({nonce:"nonce",gm:gm.id,epoch:writerEpoch(),original:[{},{}]});
  game.messages.set("message",{author:gm,isContentVisible:true,whisper:[gm.id],getFlag:()=>"nonce"});
  let ready;
  vi.spyOn(privacy,"afterPrivateRefresh").mockImplementation(fn=>{ready=fn;});
  initAttackAmmo();
  const onUpdate=hook.mock.calls.find(([name])=>name==="updateCombat")[1];
  const setLog=(...phases)=>{
    log=phases.map((phase,n)=>({id:id(900+n),source:"archer",schemeId:bow.id,kind:"series",gm:gm.id,private:true,phase,
      card:{id:"message",first:n,count:1,total:2,itemId:ammo.id}}));
  };
  const emit=(...phases)=>{
    setLog(...phases);
    onUpdate(combat,{"flags.pf1-reborn.events":[]});
  };
  emit("applying");
  return {emit,actor,ammo,other,bow,setLog,ready:()=>ready?.()};
}

it("reconciles a non-tail slice once on private readiness without a further combat update, then refunds after reconnect",async()=>{
  const {ammo,setLog,ready}=ranged();
  setLog("done","manual");
  ready();ready();
  await vi.advanceTimersByTimeAsync(400);
  expect(ammo.system.details?.charges).toBe(19);
  expect(await ledger()).toHaveLength(1);
  setLog("undone","manual");
  ready();
  await vi.advanceTimersByTimeAsync(400);
  expect(ammo.system.details).toBeUndefined();
  expect((await ledger())[0].phase).toBe("undone");
});

it.each(["ready","update"])("rescans a never-dispatched debit on %s after the retry window expires",async signal=>{
  const {emit,ready,ammo}=ranged();
  vi.spyOn(console,"error").mockImplementation(()=>{});
  const busy=vi.spyOn(battle,"pending").mockReturnValue(true);
  emit("done");
  await vi.advanceTimersByTimeAsync(2200);
  expect(ui.notifications.error).toHaveBeenCalledOnce();
  expect(await ledger()).toEqual([]);
  busy.mockReturnValue(false);
  if(signal==="ready") ready();else emit("done");
  await vi.advanceTimersByTimeAsync(220);
  expect(ammo.system.details?.charges).toBe(19);
  expect(await ledger()).toHaveLength(1);
});

it("never dispatches again after an unconfirmed ledger write",async()=>{
  const {emit,ready}=ranged();
  vi.spyOn(console,"error").mockImplementation(()=>{});
  const journal=await game.packs.get("world.rebornledger").getDocument();
  const update=vi.spyOn(journal,"update").mockRejectedValueOnce(Error("missing acknowledgement"));
  emit("done");
  await vi.advanceTimersByTimeAsync(200);
  ready();emit("done");
  await vi.advanceTimersByTimeAsync(2400);
  expect(update).toHaveBeenCalledOnce();
  expect(ui.notifications.error).toHaveBeenCalledOnce();
});

it("waits for the real private event and cold card caches, then recovers without another combat hook",async()=>{
  const {actor,gm}=fixture();
  const bow=actor.add({system:{equipped:true,details:{category:"weapon",ammo:"arrows"}}});
  const ammo=actor.add({system:{contentId:"weapon-arrows"}});
  actor.system.loadout={profiles:[{id:bow.id,group:`weapon_${bow.id}`}]};
  const cid=id(820),mid=id(821),eid=id(822);
  const log=[{id:eid,private:true,phase:"done"},{id:id(823),phase:"done",kind:"ruling"}];
  const combat=game.combat={id:cid,active:true,started:true,turns:[{id:"archer",actor,token:{actor,actorLink:true}}],
    getFlag:(_,key)=>key==="events"?log:undefined};
  game.combats=[combat];
  const store={
    [cid+eid]:JSON.stringify({id:eid,private:true,source:"archer",schemeId:bow.id,kind:"strike",gm:gm.id,
      card:{id:mid,first:0,count:1,total:1,itemId:ammo.id}}),
    [`card_${cid}_${mid}`]:JSON.stringify({version:1,nonce:"nonce",gm:gm.id,epoch:writerEpoch(),
      first:1,state:"closed",original:[{}],lines:[{}]})
  };
  const book=await game.packs.get("world.rebornledger").getDocument(),read=book.getFlag;
  book.getFlag=(ns,key)=>key==="combatPrivate"?store:read(ns,key);
  game.messages.set(mid,{author:gm,isContentVisible:true,whisper:[gm.id],getFlag:()=>"nonce"});
  ui.chat={updateMessage:async()=>{}};
  vi.spyOn(sizePanel,"syncSizes").mockImplementation(()=>{});
  const hooks=[],socket=[];
  vi.stubGlobal("Hooks",{on:(key,fn)=>hooks.push([key,fn])});
  game.socket.on=(key,fn)=>socket.push([key,fn]);
  const fire=(listeners,key,...args)=>listeners.filter(([k])=>key===k).forEach(([,fn])=>fn(...args));
  vi.useFakeTimers();
  privacy.initPrivateEvents();
  initAttackAmmo();
  fire(hooks,"updateCombat",combat,{[`flags.${scope}.events`]:log});
  expect(privacy.readyForPrivate(combat)).toBe(false);
  fire(hooks,"ready");
  await vi.advanceTimersByTimeAsync(450);
  expect(cards.cachedRecord(combat,mid)?.nonce).toBe("nonce");
  expect(ammo.system.details?.charges).toBe(19);
  const reconnect=async()=>{
    fire(socket,"disconnect");cards.resetRecords();fire(socket,"connect");
    await vi.advanceTimersByTimeAsync(450);
  };
  await reconnect();
  expect(await ledger()).toHaveLength(1);
  log[0].phase="undone";
  await reconnect();
  expect((await ledger())[0].phase).toBe("undone");
  expect(ammo.system.details).toBeUndefined();
  expect(ui.notifications.error).not.toHaveBeenCalled();
});

it("debits the stack pinned in the card even if the preferred ammunition changes during the delay",async()=>{
  const {actor,emit,bow,ammo}=ranged();
  const other=actor.add({system:{contentId:"weapon-arrows",quantity:1}});
  emit("done");
  bow.flags.attackAmmo=other.id;
  await vi.advanceTimersByTimeAsync(200);
  expect(other.system.details).toBeUndefined();
  expect(ammo.system.details?.charges).toBe(19);
  expect((await ledger())[0].ammo).toMatchObject({itemId:ammo.id,count:1});
});

it("does not commute an unrelated unmarked depth receipt as an ammunition refund",async()=>{
  const {actor,emit,other,ammo}=ranged();
  await commit("depth",id(900),()=>({summary:"other action",steps:[quantityStep(actor,ammo.id,1)]}));
  await commit("trade",undefined,()=>({summary:"later",steps:[quantityStep(actor,other.id,1)]}));
  emit("undone");
  await vi.advanceTimersByTimeAsync(240);
  expect(ammo.system.quantity).toBe(2);
  expect((await ledger()).map(e=>e.phase)).toEqual(["done","done"]);
});

it("retries a transient handoff before committing, then unwinds both live ammo slices newest first",async()=>{
  const {emit,ammo}=ranged();
  vi.spyOn(battle,"pending").mockReturnValueOnce(true);
  emit("done");
  await vi.advanceTimersByTimeAsync(350);
  expect(ammo.system.details?.charges).toBe(19);
  emit("done","done");
  await vi.advanceTimersByTimeAsync(200);
  expect(ammo.system.details.charges).toBe(18);
  emit("undone","undone");
  await vi.advanceTimersByTimeAsync(400);
  expect((await ledger()).map(e=>e.phase)).toEqual(["undone","undone"]);
  expect(ammo.system.details).toBeUndefined();
});

it("refunds an earlier slice without reverting an intervening unrelated inventory receipt",async()=>{
  const {emit,ammo,actor,other}=ranged();
  emit("done");
  await vi.advanceTimersByTimeAsync(150);
  expect(ammo.system.details.charges).toBe(19);
  await commit("trade",undefined,()=>({summary:"unrelated",steps:[quantityStep(actor,other.id,-1)]}));
  const [debit,last]=await ledger();
  await expect(undo(debit.id)).rejects.toThrow();
  emit("undone");
  await vi.advanceTimersByTimeAsync(200);
  expect(ammo.system.details).toBeUndefined();
  expect(other.system.quantity).toBe(1);
  expect((await ledger()).find(e=>e.id===debit.id).phase).toBe("undone");
  await undo(last.id);
  expect(other.system.quantity).toBe(2);
});

it("waits for the writer before even reading the refund and rechecks the combat during the locked read",async()=>{
  const {emit,ammo}=ranged();
  emit("done");
  await vi.advanceTimersByTimeAsync(150);
  const book=game.packs.get("world.rebornledger"),read=vi.spyOn(book,"getDocument");
  const lock=Promise.withResolvers(),busy=turnWrite(()=>lock.promise);
  emit("undone");
  await vi.advanceTimersByTimeAsync(140);
  lock.resolve();await busy;
  expect(read).not.toHaveBeenCalled();
  const doc=await read();
  read.mockImplementationOnce(async()=>{game.combat.active=false;return doc;});
  await vi.advanceTimersByTimeAsync(120);
  expect(ammo.system.details.charges).toBe(19);
  game.combat.active=true;
  await vi.advanceTimersByTimeAsync(200);
  expect(ammo.system.details).toBeUndefined();
});

it("does not commute a refund across a later change to the same stack",async()=>{
  const {emit,actor,ammo}=ranged();
  emit("done");
  await vi.advanceTimersByTimeAsync(150);
  await commit("trade",undefined,()=>({summary:"same stack",steps:[quantityStep(actor,ammo.id,1)]}));
  vi.spyOn(console,"error").mockImplementation(()=>{});
  emit("undone");
  await vi.advanceTimersByTimeAsync(170);
  expect(ui.notifications.warn).toHaveBeenCalledWith(expect.stringContaining("refund unconfirmed"));
  expect((await ledger()).map(e=>e.phase)).toEqual(["done","done"]);
  expect(ammo.system.quantity).toBe(2);
  expect(ammo.system.details.charges).toBe(19);
});

it("removes a projected legacy action from the actual technique as well as the draft",async()=>{
  const {actor}=fixture();
  const item=actor.add({name:"Talent",system:{technique:{template:"special",manual:"Original"}}});
  item.type="feat";
  const details=itemDetails(item);
  expect(details.actions).toHaveLength(1);
  details.actions.splice(0,1);
  await itemEditor(item,true).save({name:item.name,summary:"",details});
  expect(item.system.technique).toBeNull();
  expect(itemDetails(item).actions).toEqual([]);
});

it("does not claim a player edit before checking the clock, ownership and live image",async()=>{
  const {actor,gm,confirm}=fixture(true);
  const item=actor.add({name:"Timed",system:{enabled:false}});
  item.type="buff";
  await itemEditor(item,true).save({name:item.name,summary:"",enabled:true,details:{category:"buff",duration:"2 rounds"}});
  const message=[...game.messages.values()][0];
  game.user=gm;
  await review(message,false);
  expect(item.system.enabled).toBe(false);
  confirm.mockImplementationOnce(async()=>{game.time.worldTime++;return true;});
  await expect(review(message,true)).rejects.toThrow("Conflict");
  expect(item.system.enabled).toBe(false);
  await review(message,true);
  expect(item.system.details.expiresAt).toBe(13);
  await expect(review(message,true)).rejects.toThrow("Conflict");
});

it("checks the submitted class path again on GM approval and never writes on the player",async()=>{
  const {actor,gm,input}=fixture(true);
  actor.system.build={version:1,race:"human",flexible:"cha",scores:{str:10,dex:10,con:10,int:10,wis:10,cha:16},
    steps:[{job:"sorcerer",die:6,feats:[],choice:"",variants:[],ranks:{}}]};
  Object.assign(actor.system,{hp:{value:6,temp:0},magic:{},house:{entries:[]},spellSlots:{}});
  const item=actor.add({name:"Sorcerer",system:{contentId:"class-sorcerer",enabled:true,path:"",secondPath:""}});
  item.type="class";
  input.mockResolvedValueOnce({path:"arcane",bond:true});
  await configurePaths(actor,item,catalogById.get("class-sorcerer"));
  const message=[...game.messages.values()][0];
  game.user=gm;
  await review(message,false);
  expect(item.system.path).toBe("");
  item.testUserPermission=user=>user.isGM;
  await expect(review(message,true)).rejects.toThrow("Blocked");
  item.testUserPermission=()=>true;
  await review(message,true);
  expect(item.system).toMatchObject({path:"arcane",secondPath:"object"});
  await expect(review(message,true)).rejects.toThrow("Conflict");
});

it("retains all base stats and provenance, permits a custom name and puts the weapon in the combat equipment slot",async()=>{
  const {actor,ctx,bag,row}=fixture();
  expect(bag().fields.addItem.run).toBeTypeOf("function");
  expect(bag().groups.filter(g=>g.tools.add.run && g.tools.browse.run)).toHaveLength(6);
  const entry=catalogById.get(blade.source);
  expect(picker.pickerIndex(catalogRows())("longsword","Weapon").some(v=>v.id===blade.source)).toBe(true);
  await transact(ctx,{kind:"add",value:blade});
  const item=actor.items[0];
  expect(item.system).toMatchObject({kind:"gear",weight:entry.weight,price:entry.price,sourcePack:entry.sourcePack,
    details:{category:"weapon",count:1,faces:8,threshold:19,multiplier:2,enhancement:1,masterwork:true,material:"coldIron"}});
  expect(row(item).name.text).toBe("Flame");
  expect(row(item).slot.text).toBe("weapon");
  await row(item).equipped.run();
  expect(item.system.equipped).toBe(true);
  expect(row(item).give).toBeUndefined();
  actor.add({system:{kind:"armor",equipped:true,details:{category:"armor",failure:13}}});
  expect(armorFailure(ctx)).toBe(13);
});

it("preflights personal capacity and uses effective load without manufacturing a shared chest transfer",async()=>{
  const {actor,ctx,bag}=fixture();
  const pack=actor.add({system:{details:{category:"container",capacity:8,weightPercent:50}}});
  const value={mode:"direct",source:blade.source,container:pack.id,quantity:3};
  await expect(transact(ctx,{kind:"add",value})).rejects.toThrow("Blocked");
  expect(actor.items).toHaveLength(1);
  await transact(ctx,{kind:"add",value:{...value,quantity:2}});
  const child=bag().groups.find(g=>g.id==="containers").rows[0].children[0];
  expect(child.cells.weight.text).toBe("4 lb");
  expect(child.cells.split).toBeUndefined();
  expect((await ledger()).at(-1).steps.map(s=>s.kind)).toEqual(["item"]);
});

it("keeps PC packing and dropping as intents until the designated GM approves the whole branch",async()=>{
  const {gm,pc,actor,row,bag}=fixture(true);
  const pack=actor.add({system:{contentId:"gear-backpack"}}),rope=actor.add({});
  await row(rope).container.run(pack.id);
  expect(actor.links).toBeUndefined();
  game.user=gm;
  await review([...game.messages.values()][0],true);
  expect(JSON.parse(actor.links)).toEqual([[rope.id,pack.id]]);
  game.user=pc;
  await bag().fields.drop.run();
  expect(rope.system.carried).toBe(true);
  game.user=gm;
  await review([...game.messages.values()][1],true);
  expect(actor.items.map(i=>i.system.carried)).toEqual([false,false]);
});

it("uses reversible ledger steps and preserves flags and quantities for splits and gifts",async()=>{
  const {actor,target,row}=fixture();
  const item=actor.add({system:{quantity:4,weight:1},flags:{[scope]:{tradeGood:true}}});
  await row(item).split.run();
  expect(actor.items.map(i=>i.system.quantity)).toEqual([3,1]);
  expect(actor.items[1].flags.tradeGood).toBe(true);
  vi.spyOn(picker,"pick").mockResolvedValue({id:target.id});
  await row(item).give.run();
  expect(item.system.quantity).toBe(2);
  expect(target.items[0].flags.tradeGood).toBe(true);
  const entries=await ledger();
  expect(entries.map(e=>e.steps.length)).toEqual([2,2]);
  await undo(entries[1].id);
  expect(target.items).toHaveLength(0);
  expect(item.system.quantity).toBe(3);
});

it("rejects a changed recipient or excess carried weight without debiting the source",async()=>{
  const {actor,target,row,input}=fixture();
  const item=actor.add({system:{quantity:2,weight:101}});
  vi.spyOn(picker,"pick").mockResolvedValue({id:target.id});
  await expect(row(item).give.run()).rejects.toThrow("Blocked");
  item.system.weight=1;
  input.mockImplementationOnce(async()=>{target.system.npcScores.str--;return {quantity:1};});
  await expect(row(item).give.run()).rejects.toThrow("Conflict");
  expect(item.system.quantity).toBe(2);
  expect(target.items).toHaveLength(0);
});

it.each(["add","give","carry"])("uses the receiving hero's Strength changes for the %s ledger gate",async kind=>{
  for(const [formula,weight,accept] of [["4",110,true],["-4",75,false]]) {
    const {actor,target,ctx}=fixture();
    const carrier=kind==="give"?target:actor;
    Object.assign(carrier.system,{build:{version:1,race:"human",flexible:"wis",
      scores:{str:10,dex:10,con:10,int:10,wis:10,cha:10},
      steps:[{job:"fighter",die:10,choice:"",feats:[],variants:[],ranks:{}}]},
      hp:{value:10,max:10},magic:{},house:{entries:[]}});
    const feat=carrier.add({name:"Strength",system:{details:{category:"feat",changes:[
      {target:"str",kind:"adjust",type:"untyped",formula,when:"always",reason:"Test"}]}}});
    feat.type="feat";
    const run=async()=>{
      if(kind==="add") return transact(ctx,{kind,value:{mode:"blank",quantity:1,container:"",name:"Stone",notes:"",
        material:"",enhancement:0,masterwork:false,price:1,weight,profile:{category:"loot"}}});
      const item=actor.add({system:{weight,carried:kind==="give"}});
      if(kind==="carry") return transact(ctx,{kind,roots:[item.id],carried:true});
      vi.spyOn(picker,"pick").mockResolvedValue({id:target.id});
      const row=inventoryWidgets(ctx)["inventory-grouped"].groups.flatMap(g=>g.rows).find(r=>r.id===item.id);
      await row.cells.give.run();
    };
    if (accept) await run();else await expect(run()).rejects.toThrow("Blocked");
    expect((await ledger()).map(e=>e.phase)).toEqual(accept?["done"]:[]);
  }
});

it.each(["give","carry","add"])("projects the %s item's own Strength changes before checking burden",async kind=>{
  for(const [formula,weight,accept] of [["4",110,true],["-4",75,false]]) {
    const {actor,target,ctx,row}=fixture(),receiver=kind==="give"?target:actor;
    Object.assign(receiver.system,{build:{version:1,race:"human",flexible:"wis",
      scores:{str:10,dex:10,con:10,int:10,wis:10,cha:10},steps:[{job:"fighter",die:10,choice:"",feats:[],variants:[],ranks:{}}]},
      hp:{value:10,max:10},magic:{},house:{entries:[]}});
    const system={kind:"gear",quantity:1,weight,carried:kind!=="carry",details:{category:"loot",changes:[
      {target:"str",kind:"adjust",type:"untyped",formula,when:"always",reason:"Carried"}]}};
    const item=kind==="add"?undefined:actor.add({system});
    if(kind==="add") vi.spyOn(creationData,"buildCreation").mockReturnValue({name:"Stone",system,description:"Test"});
    vi.spyOn(picker,"pick").mockResolvedValue({id:target.id});
    const run=()=>kind==="give"?row(item).give.run():kind==="add"?transact(ctx,{kind,value:blade}):
      transact(ctx,{kind,roots:[item.id],carried:true});
    if (accept) await run();else await expect(run()).rejects.toThrow("Blocked");
    expect((await ledger()).length).toBe(Number(accept));
  }
});

it("permits an inert weightless item without a Strength score, but still checks mass and Strength changes",async()=>{
  const {actor,ctx,settings}=fixture();
  settings.loadMode="strict";delete actor.system.npcScores;
  const value={mode:"blank",quantity:1,container:"",name:"Note",notes:"",material:"",enhancement:0,
    masterwork:false,price:0,weight:0,profile:{category:"loot"}};
  await transact(ctx,{kind:"add",value});
  await expect(transact(ctx,{kind:"add",value:{...value,weight:0.01}})).rejects.toThrow("Blocked");
  const item=actor.add({system:{carried:false,weight:0,details:{category:"loot",changes:[
    {target:"str",kind:"adjust",type:"untyped",formula:"-2",when:"always",reason:"Heavy"}]}}});
  await expect(transact(ctx,{kind:"carry",roots:[item.id],carried:true})).rejects.toThrow("Blocked");
  expect(await ledger()).toHaveLength(1);
});

it("accepts only category-specific data in a blank creation and never trusts inline rules",()=>{
  const {actor,pc}=fixture();
  const value={mode:"blank",quantity:1,container:"",name:"Buckler",notes:"",enhancement:2,masterwork:true,
    price:50,weight:2,material:"Mithral",profile:{category:"shield",defense:1,failure:0,dexCap:-1,penalty:0,restrictive:false,heavy:false}};
  expect(buildCreation(value,actor,pc).system).toMatchObject({kind:"shield",defense:1,weight:2,price:50,
    details:{category:"shield",enhancement:2,masterwork:true,failure:0,material:"Mithral"}});
  expect(()=>buildCreation({...value,profile:{...value.profile,changes:[]}},actor,pc)).toThrow();
  expect(()=>buildCreation({...value,notes:"[[1d20]]"},actor,pc)).toThrow();
  expect(()=>buildCreation({...blade,price:1},actor,pc)).toThrow();
});

it("requires manual GM approval, sends only intent, and refuses a changed request or banned base",async()=>{
  const {actor,gm,ctx,settings,confirm}=fixture(true);
  await transact(ctx,{kind:"add",value:blade});
  const m=[...game.messages.values()][0],data=m.getFlag(scope,"uxRequest").data;
  expect(data.action.value).toEqual(blade);
  expect(actor.items).toHaveLength(0);
  game.user=gm;
  await review(m,false);
  expect(confirm).not.toHaveBeenCalled();
  data.action.value.technique={uses:1};
  await expect(review(m,true)).rejects.toThrow();
  delete data.action.value.technique;
  confirm.mockImplementationOnce(async()=>{settings.governance.bans.push({kind:"content",id:blade.source,reason:""});return true;});
  await expect(review(m,true)).rejects.toThrow("Blocked");
  expect(actor.items).toHaveLength(0);
  settings.governance.bans=[];
  await review(m,true);
  expect(actor.items[0].system.price).toBe(catalogById.get(blade.source).price);
  await expect(review(m,true)).rejects.toThrow();
  expect(actor.items).toHaveLength(1);
});

it("rejects sealed, reserved, charged, stale, external-trade and synthetic sources",async()=>{
  const {actor,settings,ctx,bag,row,input,pc,pack}=fixture();
  const item=actor.add({system:{quantity:2}});
  for (const patch of [{seal:"secret"},{reserved:"order"},{details:{category:"magic",charges:1,maximum:3}}]) {
    const i=actor.add({system:{quantity:2,...patch}});
    await expect(transact(ctx,{kind:"split",item:i.id,quantity:1})).rejects.toThrow("Blocked");
  }
  input.mockImplementationOnce(async()=>{item.system.quantity=4;return {quantity:1};});
  await expect(row(item).split.run()).rejects.toThrow("Conflict");
  pack.testUserPermission=u=>u!==pc;
  expect(()=>buildCreation(blade,actor,pc)).toThrow("Blocked");
  settings.externalTrade=true;
  expect(row(item).give).toBeUndefined();
  settings.externalTrade=false;
  actor.isToken=true;
  expect(bag().fields.addItem).toBeUndefined();
  await expect(transact(ctx,{kind:"add",value:blade})).rejects.toThrow("Blocked");
});
