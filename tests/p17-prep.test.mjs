import { afterEach, expect, it, vi } from "vitest";
import { sources, sourceSnapshot, withLiveFormSource } from "../src/forms/catalog";
import { watchCandidates } from "../src/forms/candidates";
import { examples } from "../src/forms/library";
import { menuData, tools } from "../src/prep/encounter";
import { checkClear, clearEncounter } from "../src/prep/generate";
import { canCloseLootEncounter, closeLootEncounter } from "../src/prep/retire";
import { commitPrep, readPrep, start, undoPrep } from "../src/prep/store";

const id=n=>String(n).padStart(16,"0"),scope="pf1-reborn";
const wallet=gp=>({pp:0,gp,sp:0,cp:0});
class Collection extends Map {
  [Symbol.iterator]() {return this.values();}
  add(doc) { this.set(doc.id,doc);return doc; }
}
afterEach(()=>vi.unstubAllGlobals());

function world() {
  const gm={id:id(1),active:true,isGM:true,role:4},player={id:id(2),active:true,isGM:false,role:1};
  const policy={disabledBooks:[],disabledPacks:[],bans:[]};
  const settings={gmPrep:true,economy:true,labGM:gm.id,governance:policy};
  const data={economyV1:[]};
  const doc={getFlag:(_,key)=>data[key],update:vi.fn(async patch=>{
    for (const [field,value] of Object.entries(patch)) data[field.split(".").at(-1)]=value;
    return doc;
  })};
  const book={documentName:"JournalEntry",metadata:{packageType:"world"},locked:false,
    ownership:{PLAYER:"NONE",TRUSTED:"NONE",ASSISTANT:"NONE"},testUserPermission:()=>false,getDocument:async()=>doc};
  const hooks=new Map(),fire=(event,value)=>{for (const fn of hooks.get(event)??[]) fn(value);};
  const confirm=vi.fn(async()=>true);
  vi.stubGlobal("Hooks",{on:(name,fn)=>hooks.set(name,[...hooks.get(name)??[],fn])});
  vi.stubGlobal("foundry",{utils:{randomID:()=>id(555),escapeHTML:s=>s},applications:{api:{DialogV2:{confirm}}}});
  vi.stubGlobal("CONST",{GRID_TYPES:{SQUARE:1},USER_ROLES:{GAMEMASTER:4}});
  vi.stubGlobal("ui",{notifications:{info:vi.fn(),warn:vi.fn()}});
  vi.stubGlobal("game",{world:{id:"p17"},user:gm,users:new Map([[gm.id,gm],[player.id,player]]),
    modules:new Map(),packs:new Collection([["world.rebornledger",book]]),socket:{connected:true},folders:[],
    actors:new Collection(),scenes:new Collection(),combats:new Collection(),playlists:new Collection(),
    settings:{get:(_,key)=>settings[key],settings:new Map([[`${scope}.governance`,{}]])},i18n:{lang:"en"}});
  return {gm,player,data,doc,confirm,fire,policy,settings};
}

function encounter({full=false,quarter=true}={}) {
  const w=world();
  const [batchId,sceneId,chestId,tokenId,combatId,heroId,foreignId]=[10,11,12,13,14,15,16].map(id);
  const batchFlag=(_,key)=>key==="prepBatch"?batchId:undefined;
  const box=game.actors.add({id:chestId,type:"loot",system:{venue:"loot",wallet:wallet(1)},getFlag:batchFlag,
    items:[{id:id(17),type:"gear",system:{quantity:1,identified:false,seal:id(18)}}],delete:vi.fn()});
  const hero=game.actors.add({id:heroId,type:"character",system:{wallet:wallet(10)},getFlag:()=>undefined,
    items:[{id:id(19),type:"gear",system:{quantity:1,identified:false,seal:id(20)}}],delete:vi.fn()});
  const foreign={id:foreignId,actorId:heroId,getFlag:()=>undefined};
  const token={id:tokenId,actorId:chestId,actorLink:true,getFlag:batchFlag};
  const scene=game.scenes.add({id:sceneId,grid:{type:1,units:"ft",size:50,distance:5},folder:null,
    getFlag:()=>undefined,regions:new Collection(),tokens:new Collection([[tokenId,token],[foreignId,foreign]])});
  scene.deleteEmbeddedDocuments=vi.fn(async (kind,ids)=>{
    for (const key of ids) (kind==="Token"?scene.tokens:scene.regions).delete(key);
  });
  const combat=game.combats.add({id:combatId,scene,combatants:[],getFlag:batchFlag,
    delete:vi.fn(async()=>game.combats.delete(combatId))});
  const b={kind:"encounter",id:batchId,title:"Looted",phase:"done",scene:sceneId,chest:chestId,
    actors:[chestId],tokens:[tokenId],tokenActors:{[tokenId]:{actor:chestId,linked:true}},regions:[],combat:combatId};
  const spare=full?Array.from({length:49},(_,i)=>({id:id(100+i),kind:"pair",title:"Other",scene:id(60),
    phase:"done",actors:[],tokens:[],regions:[]})):[];
  w.data.prepV1=JSON.stringify({version:1,presets:{party:[],rows:[]},batches:[b,...spare]});
  w.data.economyV1=[{id:id(22),version:1,phase:"done",...(quarter && {purpose:"quarter"}),steps:[
    {kind:"wallet",actor:chestId,before:wallet(11),after:wallet(1)},
    {kind:"wallet",actor:heroId,before:wallet(0),after:wallet(10)}
  ]}];
  return {...w,b,box,hero,scene,combat,foreign,token};
}

it.each([true,false])("retires settled loot (quarter=%s), without losing the account, goods or a full prep slot",async quarter=>{
  const {b,box,hero,scene,combat,foreign,doc,data,confirm}=encounter({full:true,quarter});
  const ledger=structuredClone(data.economyV1),sealed=structuredClone([box.items,hero.items]);
  expect(await canCloseLootEncounter(box.id)).toBe(true);
  expect(doc.update).not.toHaveBeenCalled();
  const next=start("encounter",scene.id,"Next");
  await expect(commitPrep(start("pair",id(90),"Overflow"),vi.fn(),vi.fn())).rejects.toThrow();
  await expect(commitPrep(next,vi.fn(),vi.fn())).rejects.toThrow("Conflict");
  await closeLootEncounter(box.id);
  expect(confirm).toHaveBeenCalledOnce();
  expect(data.economyV1).toEqual(ledger);
  expect([box.items,hero.items]).toEqual(sealed);
  expect([box.system.wallet,hero.system.wallet]).toEqual([wallet(1),wallet(10)]);
  expect(game.actors.get(box.id)).toBe(box);
  expect(box.delete).not.toHaveBeenCalled();
  expect(game.combats.get(combat.id)).toBeUndefined();
  expect([...scene.tokens]).toEqual([foreign]);
  expect((await readPrep()).batches.some(row=>row.id===b.id)).toBe(false);
  const run=vi.fn(async()=>{});
  await commitPrep(next,run,vi.fn());
  expect(run).toHaveBeenCalledOnce();
  expect((await readPrep()).batches).toHaveLength(50);
  expect(await canCloseLootEncounter(box.id)).toBe(false);
});

it.each(["pending","combat","repurposed","not distributed","wrong GM"])("refuses an unsafe closure: %s",async problem=>{
  const {box,combat,token,data,doc,confirm,scene,player}=encounter();
  if (problem==="pending") data.economyV1[0].phase="applying";
  if (problem==="combat") combat.started=true;
  if (problem==="repurposed") token.actorId=id(102);
  if (problem==="not distributed") data.economyV1[0].phase="undone";
  if (problem==="wrong GM") game.user=player;
  expect(await canCloseLootEncounter(box.id)).toBe(false);
  await expect(closeLootEncounter(box.id)).rejects.toThrow();
  expect(scene.tokens.get(token.id)).toBe(token);
  expect(doc.update).not.toHaveBeenCalled();
  expect(confirm).not.toHaveBeenCalled();
});

it("rechecks under the writer after confirmation and makes a separate retirement retryable",async()=>{
  const {box,scene,combat,confirm,token,doc}=encounter();
  confirm.mockResolvedValueOnce(false);
  await closeLootEncounter(box.id);
  expect(doc.update).not.toHaveBeenCalled();
  confirm.mockImplementationOnce(async()=>{combat.started=true;return true;});
  await expect(closeLootEncounter(box.id)).rejects.toThrow("Pending");
  expect(doc.update).not.toHaveBeenCalled();
  combat.started=false;
  scene.deleteEmbeddedDocuments.mockImplementationOnce(async()=>{
    scene.tokens.delete(token.id);
    throw Error("acknowledgement lost");
  });
  await expect(closeLootEncounter(box.id)).rejects.toThrow("acknowledgement lost");
  const [pending]=(await readPrep()).batches;
  expect(pending.phase).toBe("retiring");
  await expect(undoPrep(pending,clearEncounter,checkClear)).rejects.toThrow("Pending");
  await closeLootEncounter(box.id);
  expect((await readPrep()).batches).toEqual([]);
  expect(game.actors.get(box.id)).toBe(box);
});

function actorPack(name,start) {
  const docs=new Map([0,1].map(n=>{
    const key=id(start+n),contentId=`test-${start+n}`,name=`Test beast ${start+n}`;
    const mechanics={...examples[0],contentId,name};
    return [key,{id:key,name,type:"npc",uuid:`Compendium.world.PACK.Actor.${key}`,
      visible:true,testUserPermission:()=>true,prototypeToken:{hidden:false},
      system:{secret:false,venue:"none",creature:{contentId,challengeRating:1}},
      getFlag:()=>mechanics,mechanics}];
  }));
  const index=new Map([...docs].map(([key,a])=>{
    a.uuid=a.uuid.replace(".PACK.",`.${name}.`);
    return [key,{_id:key,type:a.type,name:a.name,system:{creature:{...a.system.creature}}}];
  }));
  const pack={collection:`world.${name}`,documentName:"Actor",visible:true,index,
    testUserPermission:()=>true,getIndex:vi.fn(async()=>index.values()),
    getDocuments:vi.fn(async({_id__in})=>_id__in.map(key=>docs.get(key)).filter(Boolean))};
  game.packs.set(pack.collection,pack);
  return {pack,docs};
}

it("caches form candidates per readable pack and refreshes only the submitted original on a warm cache",async()=>{
  const {player,fire,policy}=world();
  const {pack,docs}=actorPack("beasts",101),other=actorPack("others",201).pack;
  const entry=`${pack.collection}:${id(101)}`;
  const {verify}=await sourceSnapshot(player);
  expect((await sourceSnapshot(player)).rows.find(r=>r.id===entry)?.c.hp).toBe(6);
  expect(pack.getDocuments).toHaveBeenCalledTimes(1);
  expect(other.getDocuments).toHaveBeenCalledTimes(1);
  const live=docs.get(id(101));
  live.mechanics.hp=12;
  await withLiveFormSource(player,entry,async check=>{
    expect((await sources(player)).find(r=>r.id===entry)?.c.hp).toBe(12);
    check();
    live.testUserPermission=user=>user!==player;
    expect(check).toThrow("Conflict");
  });
  expect(pack.getDocuments).toHaveBeenLastCalledWith({_id__in:[id(101)]});
  await expect(withLiveFormSource(player,entry,()=>sources(player))).rejects.toThrow("Blocked");
  const invalidated=vi.fn(),lifetime=new AbortController();
  watchCandidates(invalidated,lifetime.signal);
  fire("closeApplicationV2",{collection:pack});
  expect(invalidated).toHaveBeenCalledOnce();
  expect(verify).toThrow("Conflict");
  expect((await sourceSnapshot(player)).rows.some(r=>r.id===entry)).toBe(false);
  expect(pack.getDocuments).toHaveBeenLastCalledWith({_id__in:[id(101),id(102)]});
  expect(other.getDocuments).toHaveBeenCalledTimes(1);
  policy.bans.push({kind:"content",id:"test-102",reason:"No longer available"});
  expect((await sourceSnapshot(player)).rows.find(r=>r.id===`${pack.collection}:${id(102)}`).reason).toBeTruthy();
  pack.testUserPermission=user=>user!==player;
  expect((await sourceSnapshot(player)).rows.some(r=>r.id.startsWith(`${pack.collection}:`))).toBe(false);
  lifetime.abort();
});

it("invalidates warmed candidates on module configuration changes even when the pack object survives",async()=>{
  const {fire,player}=world(),{pack}=actorPack("beasts",101);
  const before=await sourceSnapshot(player);
  fire("updateSetting",{key:"core.moduleConfiguration"});
  expect(before.verify).toThrow("Conflict");
  await sourceSnapshot(player);
  expect(pack.getDocuments).toHaveBeenCalledTimes(2);
});
it("reuses prep indexes but does not generate from a changed original or a newly unreadable pack",async()=>{
  const {fire}=world(),{pack,docs}=actorPack("prep",101);
  const scene=game.scenes.add({id:id(80),name:"Test scene",grid:{type:1,units:"ft",size:50,distance:5},getFlag:()=>undefined});
  const menu=await menuData();
  expect((await menuData()).npcs).toEqual(menu.npcs);
  expect(pack.getIndex).toHaveBeenCalledOnce();
  expect(pack.getDocuments).not.toHaveBeenCalled();
  const draft={scene:scene.id,folders:[],clone:false,party:[],bring:false,initiative:false,activate:false,playlist:"",
    environment:[],roster:[{uuid:menu.npcs[0].uuid,count:"1"}],target:1,filter:"",budget:0,pace:"medium",loot:[]};
  const api=tools(menu),p=api.preview(draft);
  docs.get(id(101)).system.creature.challengeRating=3;
  await expect(api.generate(p)).rejects.toThrow("Blocked");
  expect(pack.getDocuments).toHaveBeenCalledExactlyOnceWith({_id__in:[id(101)]});
  pack.visible=false;
  expect(()=>api.preview(draft)).toThrow("Conflict");
  expect((await menuData()).npcs).toEqual([]);
  pack.visible=true;
  fire("updateCompendium",pack);
  await menuData();
  expect(pack.getIndex).toHaveBeenCalledTimes(2);
});
