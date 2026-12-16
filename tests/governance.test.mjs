import { afterEach, expect, it, vi } from "vitest";
import sample from "../integrations/pf1-reborn-sample-pack/module.json";
import { catalog, catalogById, packItem } from "../src/content/catalog";
import { searchCatalog } from "../src/content/search";
import { creatureTags } from "../src/content/character";
import { additions, actorRefs, itemRefs, restricted, spellRefs } from "../src/governance/changes";
import { decision, emptyPolicy, policySchema, readPolicy, savePolicy } from "../src/governance/policy";
import { extension, registerContentPack, resources } from "../src/governance/registry";
import { initGuards } from "../src/governance/guards";
import { byId } from "../src/spells/catalog";
import { available, slot } from "../src/spells/books";
import { deriveBooks, validateList } from "../src/character/daily";
import { derive } from "../src/character/rules";
import { search } from "../src/library";
import { writeHealth } from "../src/lab/health-write";

const scope="pf1-reborn",sourcePack=sample.id;
const manifest=sample.flags[scope].contentPack;
const spell=`${sourcePack}--motes`;
const cleanup=[];
afterEach(()=>{while(cleanup.length) cleanup.pop()();vi.unstubAllGlobals();});
const register=(data=manifest)=>{
  const remove=registerContentPack(data);cleanup.push(remove);return remove;
};
const ban=(kind,id,reason="table rule")=>({kind,id,reason});
function fixture(policy=emptyPolicy()) {
  const gm={id:"gm",active:true,isGM:true},player={id:"p",active:true,isGM:false};
  const packs=sample.packs.map(p=>{
    const collection=`${sourcePack}.${p.name}`;
    const index=manifest.entries.filter(e=>e.pack===p.name).map(e=>{
      const tags={contentId:e.contentId,sourceBook:manifest.sourceBook,sourcePack,sourcePage:e.sourcePage};
      return {_id:e.docId,name:e.en.name,type:e.type,prototypeToken:{hidden:false},
        system:p.type==="Actor"?{secret:false,creature:tags}:tags};
    });
    return {collection,documentName:p.type,visible:true,testUserPermission:()=>true,getIndex:async()=>index,
      getDocument:async id=>({...index.find(e=>e._id===id),id,uuid:`Compendium.${collection}.${p.type}.${id}`,
        visible:true,testUserPermission:()=>true,items:[]})};
  });
  packs.get=id=>packs.find(p=>p.collection===id);
  const settings={settings:new Map([[`${scope}.governance`,{}]]),get:(_,k)=>k==="governance"?policy:k==="labGM"?"gm":undefined,
    set:vi.fn(async(_,k,v)=>{expect(k).toBe("governance");policy=v;})};
  vi.stubGlobal("game",{user:gm,ready:true,users:new Map([["gm",gm]]),socket:{connected:true},packs,
    actors:[],items:[],scenes:[],combats:[],i18n:{lang:"en",localize:k=>k},settings,
    modules:new Map([[sourcePack,{...sample,active:true}]])});
  vi.stubGlobal("ui",{notifications:{warn:vi.fn()}});
  return {gm,player,packs,settings};
}

it("retains bilingual sources through the one native pack projection and separates all 33 non-core spells",()=>{
  const counts={};
  for (const e of catalog) {
    const {sourceBook:b,sourcePack:p,sourcePage}=packItem(e).system;
    expect([b.id,b.en,b.cn].every(Boolean)).toBe(true);
    expect(p).toBe("pf1-reborn-core");
    if (e.type!=="spell") continue;
    counts[b.id]=(counts[b.id]??0)+1;
    if (b.id!=="crb") expect(sourcePage).toMatch(/^p\. \d+$/);
  }
  expect(counts).toEqual({crb:623,apg:20,uc:5,um:3,acg:1,cop:3,"pc-eod":1});
  expect(catalogById.get("trait-metamagic-master").sourceBook.id).toBe("dep");
  expect(catalogById.get("trait-omen").sourceBook.id).toBe("ucam");
  expect(catalogById.get("class-magus").sourceBook.id).toBe("um");
});

it("mounts data on both clients; stale handles cannot unregister a replacement or destroy book history",()=>{
  const {player}=fixture();game.user=player;
  const remove=register();
  expect(resources()).toHaveLength(catalog.length+8);
  expect(()=>register()).toThrow();
  expect(byId.get(spell).rule.kind).toBe("manual");
  const book={...slot(2,[spell,"shield"],"wizard",1),known:[spell,"shield"],spent:[{id:"read",spell}]};
  const hero=derive({version:1,race:"human",flexible:"int",scores:{str:10,dex:10,con:10,int:16,wis:10,cha:10},
    steps:[{job:"wizard",die:6,feats:[],ranks:{},variants:[],choice:"object"}]});
  const old=extension(spell);
  remove();remove();
  expect(resources()).toHaveLength(catalog.length);
  expect(byId.has(spell)).toBe(false);
  expect(decision()(old)).toMatchObject({missingSource:true,availability:"book_disabled"});
  expect(deriveBooks(hero,{"wizard-1":book})["wizard-1"]).toMatchObject({prepared:book.prepared,known:book.known,spent:book.spent});
  expect(available(book,"wizard",byId.get("shield"))).toBe(1);
  expect(()=>validateList("wizard",1,2,3,[spell],[spell])).toThrow();
  register();remove();
  expect(extension(spell)).toBeDefined();
  expect(()=>validateList("wizard",1,2,3,[spell],[spell])).not.toThrow();
});

it.each([
  d=>d.entries.push(d.entries[0]),d=>d.entries[0].contentId="dodge",d=>d.entries[0].docId=catalog[0].docId,
  d=>d.entries[0].pack="actors",d=>d.entries[0].en.name="<b>Bad</b>",d=>d.entries[0].house={},
  d=>d.entries[0].callback=()=>{},d=>d.entries.find(e=>e.bindings).bindings[0].level=10,
  d=>d.sourceBook.id="crb",d=>d.entries[0].type="macro",d=>d.entries[0].sourcePack="other",
  d=>Object.setPrototypeOf(d.entries[0],{name:"not data"})
])("rejects invalid module descriptor %# atomically",change=>{
  fixture();const data=structuredClone(manifest);change(data);
  expect(()=>register(data)).toThrow();expect(extension(spell)).toBeUndefined();
});
it("does not invoke accessors, rejects inactive modules and isolates the caller's copy",()=>{
  fixture();const data=structuredClone(manifest),get=vi.fn();
  Object.defineProperty(data,"version",{get});
  expect(()=>register(data)).toThrow();expect(get).not.toHaveBeenCalled();
  const owner=game.modules.get(sourcePack);owner.active=false;expect(()=>register()).toThrow();
  owner.active=true;
  const copy=structuredClone(manifest);
  register(copy);copy.sourceBook.id="other";copy.entries[0].en.name="mutated";
  expect(extension(spell).sourceBook.id).toBe("sample");
  expect(Object.isFrozen(extension(spell).en)).toBe(true);
});
it("keeps disabled rows searchable in native and API views; rows still require document permission",async()=>{
  const {player,packs}=fixture({...emptyPolicy(),disabledBooks:["sample"],bans:[ban("content",spell,"no motes")]});
  game.user=player;
  const remove=register();
  const rows=await searchCatalog("",{sourceBook:"sample",sourcePack,source:"pack"});
  expect(rows).toHaveLength(8);
  const npc=rows.find(r=>r.type==="npc");
  expect(npc).toMatchObject({availability:"book_disabled",sourceBook:{id:"sample"},reason:expect.stringContaining("Field Notes")});
  const only=await searchCatalog("",{book:"wizard",level:1,sourceBook:"sample",source:"pack"});
  expect(only).toMatchObject([{contentId:spell,availability:"banned",reason:expect.stringContaining("no motes")}]);
  expect(Object.isFrozen(only[0].sourceBook)).toBe(true);
  expect((await search("","wizard",1))[0].availability).toBe("banned");
  expect(await searchCatalog("",{sourceBook:"apg",source:"pack"})).toEqual([]);
  packs[1].visible=false;
  expect(await searchCatalog("",{packType:"Actor"})).toEqual([]);
  remove();
  expect(await searchCatalog("",{source:"pack"})).toEqual([]);
  expect(await search("")).toEqual([]);
});
it("uses the actual v14 template, not a missing index field, to verify actor visibility",async()=>{
  const {player,packs}=fixture();game.user=player;register();
  const pack=packs[1],npc=await pack.getDocument(manifest.entries.find(e=>e.type==="npc").docId);
  pack.getIndex=async()=>[{_id:npc.id,type:"npc",name:npc.name}];
  pack.getDocument=async()=>npc;
  npc.prototypeToken={schema:{has:k=>k!=="hidden"}};
  const lookup=()=>searchCatalog("",{packType:"Actor",sourceBook:"sample"});
  expect(await lookup()).toHaveLength(1);
  expect(await search(npc.name)).toHaveLength(1);
  npc.system.secret=true;
  expect(await lookup()).toEqual([]);expect(await search(npc.name)).toEqual([]);
  delete npc.system.secret;
  expect(await lookup()).toEqual([]);
  npc.system.secret=false;npc.prototypeToken.hidden=true;
  expect(await lookup()).toEqual([]);
});
it("preserves a later actor hit under a source filter, including creature metadata without a registered index",async()=>{
  const {packs}=fixture();
  const tags={sourceBook:catalog[0].sourceBook,contentId:"training-creature",level:3};
  const rows=[{},tags].map((creature,n)=>({_id:String(n),type:"npc",name:"Training",system:{creature}}));
  packs.splice(0,2,{collection:"world.training",documentName:"Actor",visible:true,testUserPermission:()=>true,
    getIndex:async()=>rows,getDocument:async id=>({...rows[id],id,visible:true,items:[],prototypeToken:{},testUserPermission:()=>true})});
  expect(creatureTags(rows[1])).toEqual(tags);
  expect(await searchCatalog("",{sourceBook:tags.sourceBook.id,packType:"Actor",limit:1})).toMatchObject([{id:"1",level:3}]);
});
it("prefers content over pack over book bans and pins trusted book labels on old or relabelled items",()=>{
  const p={...emptyPolicy(),disabledBooks:["crb"],bans:[ban("book","crb","book"),ban("pack","pf1-reborn-core","pack"),ban("content","leadership","one")]};
  const status=decision(p,true);
  expect(status({contentId:"leadership",sourceBook:manifest.sourceBook}).reason).toContain("one");
  expect(status({contentId:"dodge"}).reason).toContain("pack");
  p.bans.splice(1);
  expect(decision(p,true)({contentId:"dodge"}).reason).toContain("book");
  expect(decision({...emptyPolicy(),disabledPacks:["pf1-reborn-core"]},true)({contentId:"dodge"}).reason).toContain("GM 未启用此资源");
});
it("distinguishes acquisitions from existing references, duplicate preparations, build progress and embedded spells",()=>{
  const ids=["haste","dodge","class-wizard","race-half-elf","skill-swim"];
  fixture({...emptyPolicy(),bans:ids.map(id=>ban("content",id))});
  const old=spellRefs({"wizard-3":{known:["haste"],prepared:["haste"]}});
  expect(restricted(additions(old,old))).toEqual([]);
  const more=spellRefs({"wizard-3":{known:["haste"],prepared:["haste","haste"],special:"haste"},
    "wizard-4":{metamagic:[{spell:"haste",meta:["extend"]}]}});
  expect(restricted(additions(old,more))).toHaveLength(3);
  expect(()=>validateList("wizard",3,1,1,["haste"],["haste"])).toThrow("spellList");
  expect(()=>validateList("wizard",3,1,1,["haste"],["haste"],"stored")).not.toThrow();
  const refs=actorRefs({build:{race:"halfElf",steps:[{job:"wizard",feats:["dodge"],ranks:{swim:1}}]}});
  expect(restricted(refs)).toHaveLength(4);
  expect(restricted(itemRefs({technique:{spell:"haste"}}))).toHaveLength(1);
  expect(restricted(itemRefs({product:{recipe:{spell:"haste"}}}))).toHaveLength(1);
});
it("checks current writer, fresh policy and reads the committed world setting back",async()=>{
  const {player,settings}=fixture(),prior=readPolicy(),next={...prior,disabledBooks:["apg"]};
  await savePolicy(next,prior);
  await expect(savePolicy(prior,prior)).rejects.toThrow("Conflict");
  game.user=player;
  await expect(savePolicy(prior,next)).rejects.toThrow();
  expect(settings.set).toHaveBeenCalledTimes(1);
});
it("checks creation, item retargeting, spellbooks and existing characters without accepting a player's approval",()=>{
  const {player,gm}=fixture({...emptyPolicy(),bans:[ban("content","haste")]});
  const handlers={};
  vi.stubGlobal("Hooks",{on:(k,cb)=>{handlers[k]=cb;}});
  vi.stubGlobal("foundry",{utils:{flattenObject:v=>v,expandObject:v=>v,mergeObject:(a,b)=>({...a,...b}),
    setProperty:(v,k,val)=>{v[k]=val;}}});
  initGuards();
  const system={contentId:"haste"},doc={toObject:()=>({system}),updateSource:vi.fn(),getFlag:()=>undefined};
  const options={rebornReason:"Table exception"};
  game.user=player;
  expect(handlers.preCreateItem(doc,{},options,"p")).toBe(false);
  expect(handlers.preCreateActor({toObject:()=>({items:[{system}]})},{},options,"p")).toBe(false);
  game.user=gm;
  expect(handlers.preCreateItem(doc,{},{},"gm")).toBe(false);
  expect(handlers.preCreateItem(doc,{},options,"gm")).toBeUndefined();
  expect(doc.updateSource).toHaveBeenCalledWith({"flags.pf1-reborn.governanceApproval":[expect.objectContaining({gm:"gm",reason:"Table exception"})]});
  const initial={...doc,toObject:()=>({system:{contentId:"shield"}})};
  expect(handlers.preUpdateItem(initial,{system},{},"gm")).toBe(false);
  expect(handlers.preUpdateItem(doc,{name:"note"},{},"gm")).toBeUndefined();
  const patch={system:{spellSlots:{"wizard-3":{known:["haste"],prepared:[]}}}};
  expect(handlers.preUpdateActor(initial,patch,{},"gm")).toBe(false);
  expect(handlers.preUpdateActor(initial,patch,options,"gm")).toBeUndefined();
  expect(patch["flags.pf1-reborn.governanceApproval"][0].resources[0].contentId).toBe("haste");
});
it("compares sparse deltas against inherited lists and carries GM review through both synthetic write routes",async()=>{
  fixture({...emptyPolicy(),bans:[ban("content","shield"),ban("content","grease")]});
  const handlers={};
  vi.stubGlobal("Hooks",{on:(k,cb)=>{handlers[k]=cb;}});
  vi.stubGlobal("foundry",{utils:{flattenObject:v=>v,expandObject:v=>v,mergeObject:(a,b)=>({...a,...b}),
    setProperty:(v,k,val)=>{v[k]=val;}}});
  initGuards();
  game.actors=new Map();
  const row={known:["shield","magic-missile"],prepared:["shield","magic-missile"],spent:[]};
  const image=r=>({system:{spellSlots:{"wizard-1":r}}});
  const a={isToken:true,toObject:()=>image(row),getFlag:()=>undefined,update:vi.fn()};
  const t={actorId:"base",actor:a,actorLink:false,toObject:()=>({delta:{}}),update:vi.fn(),getFlag:()=>undefined};
  a.token=t;
  const spent=image({...row,spent:[{id:"cast",spell:"magic-missile"}]});
  expect(handlers.preUpdateToken(t,{delta:spent},{},"gm")).toBeUndefined();
  const changed=image({...row,prepared:[...row.prepared,"grease"]});
  expect(handlers.preUpdateToken(t,{delta:changed},{},"gm")).toBe(false);
  const doc={syntheticActor:a};
  expect(handlers.preUpdateActorDelta(doc,changed,{},"gm")).toBe(false);
  const options={rebornReason:"Table ruling"};
  expect(handlers.preUpdateActorDelta(doc,changed,options,"gm")).toBeUndefined();
  expect(changed["flags.pf1-reborn.governanceApproval"][0].resources.map(r=>r.contentId)).toEqual(["grease"]);
  const patch={"system.spellSlots.wizard-1":row};
  await writeHealth(t,a,patch,options);
  expect(t.update).toHaveBeenCalledWith({"delta.system.spellSlots.wizard-1":row},options);
  t.toObject=()=>({delta:null});
  await writeHealth(t,a,patch,options);
  expect(a.update).toHaveBeenCalledWith(patch,options);
});
it.each(["Actor.abcdefgh12345678","private@example.org","<tag>","@UUID[Item.x]","[[2d4]]","https://example.org","x".repeat(161)])(
  "rejects non-portable public ban reason %#",reason=>{
    expect(policySchema.safeParse({...emptyPolicy(),bans:[ban("content","dodge",reason)]}).success).toBe(false);
  });
