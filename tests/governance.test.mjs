import { afterEach, expect, it, vi } from "vitest";
import sample from "../integrations/pf1-reborn-sample-pack/module.json";
import { catalog, catalogById, packItem } from "../src/content/catalog";
import { searchCatalog } from "../src/content/search";
import { creatureTags } from "../src/content/character";
import { additions, actorRefs, itemRefs, restricted, spellRefs } from "../src/governance/changes";
import { decision, emptyPolicy, policySchema, readPolicy, savePolicy } from "../src/governance/policy";
import { extension, registerContentPack, resources } from "../src/governance/registry";
import { initGuards } from "../src/governance/guards";
import { protectedPath } from "../src/character/actor";
import { authorityPath, guardFormFlags, issue } from "../src/forms/authority";
import { byId } from "../src/spells/catalog";
import { available, slot } from "../src/spells/books";
import { deriveBooks, validateList } from "../src/character/daily";
import { derive } from "../src/character/rules";
import { search } from "../src/library";
import { writeHealth } from "../src/lab/health-write";
import { configure } from "../src/spells/configure";
import { initGovernancePanel } from "../src/governance/panel";
import { routePf1 } from "../integrations/foundry-mcp-bridge/adapter.mjs";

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
    return {collection,documentName:p.type,visible:true,testUserPermission:()=>true,index:new Map(index.map(r=>[r._id,r])),getIndex:async()=>index,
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

it("limits hazard search to the designated director and keeps loot subject to existing visibility and P10",async()=>{
  const {gm,player}=fixture({...emptyPolicy(),disabledBooks:["sample"]});
  vi.stubGlobal("CONST",{USER_ROLES:{GAMEMASTER:4}});
  gm.role=4;
  const actor=type=>({id:type,uuid:`Actor.${type}`,name:`QA ${type}`,type,items:[],visible:true,
    testUserPermission:()=>true,system:{secret:type==="hazard",creature:{sourceBook:manifest.sourceBook},
      hazard:{perception:87,disable:94},hazardKey:"private"}});
  game.actors=[actor("hazard"),actor("loot")];
  const search=type=>searchCatalog("QA",{type,source:"world"});
  const result=await search("hazard");
  expect(result).toMatchObject([{type:"hazard",availability:"book_disabled"}]);
  expect(JSON.stringify(result)).not.toMatch(/private|perception|disable":94/);
  gm.role=3;
  expect(await search("hazard")).toEqual([]);
  game.user=player;
  expect(await search("hazard")).toEqual([]);
  expect(await search("loot")).toMatchObject([{type:"loot",availability:"book_disabled"}]);
  game.actors[1].visible=false;
  expect(await search("loot")).toEqual([]);
});
it("P16R1 filters follower pack rows before requesting private actor details",async()=>{
  const {player,packs}=fixture();game.user=player;
  const pack=packs.find(p=>p.documentName==="Actor");
  pack.getIndex=async({fields})=>[{_id:"x",type:"npc",name:"Pet",system:{
    ...(fields.includes("system.masterLink.master") && {masterLink:{master:"private"}})}}];
  const get=vi.spyOn(pack,"getDocument");
  expect(await searchCatalog("Pet",{type:"npc",source:"pack"})).toEqual([]);
  expect(await search("Pet")).toEqual([]);
  expect(get).not.toHaveBeenCalled();
});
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
  expect(["enlarge-person","reduce-person"].map(id=>packItem(catalogById.get(id)).system.sourcePage))
    .toEqual(["p. 277","p. 330"]);
});

it("filters the real sample gear through both the catalog and the MCP query parser before truncation",async()=>{
  const {settings}=fixture({...emptyPolicy(),disabledBooks:["sample"]});
  register();
  const expected={contentId:`${sourcePack}--satchel`,sourcePack,subtype:"gear",availability:"book_disabled"};
  const filter={subtype:"gear",sourceBook:"sample",sourcePack,source:"pack",limit:1};
  expect(await searchCatalog("挎包",filter)).toMatchObject([expected]);
  expect(await searchCatalog("",{...filter,subtype:"magic"})).toEqual([]);
  game.system={id:scope,api:{v1:{searchCatalog}}};
  const get=settings.get;
  settings.get=(m,k)=>m==="foundry-mcp-bridge" && k==="enabled" || get(m,k);
  const lookup=subtype=>routePf1(game,{},"searchCompendium",{packType:"Item",query:`gear:${subtype} sourcePack:${sourcePack}`});
  expect(await lookup("gear")).toMatchObject([expected]);
  expect(await lookup("armor")).toEqual([]);
});
it("defaults old gear manifests to gear, supports explicit subtypes, and clears them on removal",async()=>{
  fixture();
  const data=structuredClone(manifest),entry=data.entries.find(e=>e.type==="gear");
  delete entry.subtype;
  const remove=register(data);
  const query=subtype=>searchCatalog("",{source:"pack",sourcePack,subtype});
  expect(await query("gear")).toMatchObject([{subtype:"gear"}]);
  remove();
  entry.subtype="accessory";register(data);
  expect(await query("gear")).toEqual([]);
  expect(await query("accessory")).toMatchObject([{subtype:"accessory"}]);
});
it("admits a full 5,000-entry spell manifest with seven class bindings",()=>{
  fixture();
  const data=structuredClone(manifest),entry=data.entries.find(e=>e.type==="spell");
  const bindings=["bard","cleric","druid","paladin","ranger","sorcerer","wizard"].map(book=>({book,level:1}));
  data.entries=Array.from({length:5000},(_,n)=>({...entry,bindings,contentId:`${sourcePack}--spell-${n}`,
    docId:`Book${String(n).padStart(12,"0")}`}));
  const remove=register(data);
  expect(byId.get(data.entries.at(-1).contentId).bindings).toHaveLength(7);
  remove();
  expect(resources()).toHaveLength(catalog.length);
});
it("keeps a level read-only if its only missing reference is a receipt, without treating spending as learning",async()=>{
  fixture();
  const input=vi.fn(async()=>({book:"wizard",level:"1"}));
  vi.stubGlobal("foundry",{applications:{api:{DialogV2:{input}}}});
  const row={capacity:1,known:[],prepared:[],spent:[{id:"use",spell}]};
  const actor={isOwner:true,system:{spellSlots:{"wizard-1":row}},update:vi.fn()};
  expect(spellRefs(actor.system.spellSlots)).toEqual([]);
  await configure(actor);
  expect(input).toHaveBeenCalledTimes(1);
  expect(ui.notifications.warn).toHaveBeenCalledWith(expect.stringContaining("read-only"));
  expect(actor.update).not.toHaveBeenCalled();
  expect(row.spent).toEqual([{id:"use",spell}]);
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
  d=>d.entries.find(e=>e.type==="gear").subtype="unknown",d=>d.entries.find(e=>e.type==="feat").subtype="gear",
  d=>d.sourceBook.id="crb",d=>d.entries[0].type="macro",d=>d.entries[0].sourcePack="other",
  d=>Object.setPrototypeOf(d.entries[0],{name:"not data"})
])("rejects invalid module descriptor %# atomically",change=>{
  fixture();const data=structuredClone(manifest);change(data);
  expect(()=>register(data)).toThrow();expect(extension(spell)).toBeUndefined();
});
it("validates extension requirements against real feats before making any entry visible",()=>{
  fixture();
  const data=structuredClone(manifest),feat=data.entries.find(e=>e.type==="feat");
  for(const ref of [feat.contentId,"notFound","class-cleric"]) {
    feat.prerequisites={feats:{all:[ref]}};
    expect(()=>register(data)).toThrow();
    expect(extension(feat.contentId)).toBeUndefined();
  }
  feat.prerequisites={abilities:{str:13},feats:{anyOf:["dodge","mobility"]},manualNote:"Review"};
  register(data);
  expect(extension(feat.contentId).prerequisites).toEqual(feat.prerequisites);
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
it("requires the designated GM for dotted stack increases, including empty stacks and unlabelled consumables",()=>{
  const {gm}=fixture({...emptyPolicy(),disabledBooks:["crb"]});
  const handlers={};
  vi.stubGlobal("Hooks",{on:(k,cb)=>{handlers[k]=cb;}});
  vi.stubGlobal("foundry",{utils:{flattenObject:v=>v,expandObject:data=>{
    const out={};
    for(const [key,value] of Object.entries(data)) {
      const parts=key.split("."),last=parts.pop();
      parts.reduce((node,k)=>node[k]??={},out)[last]=value;
    }
    return out;
  },mergeObject:(a,b)=>({...a,system:{...a.system,...b.system}}),setProperty:(v,k,val)=>{v[k]=val;}}});
  const warn=vi.spyOn(console,"warn").mockImplementation(()=>{});
  const other={id:"other",isGM:true,active:true};game.users.set(other.id,other);
  initGuards();
  try {
    for(const [source,quantity] of [[{contentId:"gear-backpack"},0],[{product:{recipe:{spell:"haste"}}},0],
      [{product:{recipe:{spell:"haste"}}},2]]) {
      const doc={toObject:()=>({system:{...source,quantity}}),getFlag:()=>undefined};
      const patch={"system.quantity":quantity+1},options={rebornReason:"Allowed once"};
      expect(handlers.preUpdateItem(doc,{"system.quantity":quantity},{},gm.id)).toBeUndefined();
      expect(handlers.preUpdateItem(doc,patch,{},gm.id)).toBe(false);
      game.user=other;
      expect(handlers.preUpdateItem(doc,patch,options,other.id)).toBe(false);
      expect(patch).not.toHaveProperty("flags.pf1-reborn.governanceApproval");
      game.user=gm;
      expect(handlers.preUpdateItem(doc,patch,options,gm.id)).toBeUndefined();
      expect(patch["flags.pf1-reborn.governanceApproval"][0].resources[0].contentId).toBe(source.contentId??"haste");
    }
    const actor={toObject:()=>({system:{spellSlots:{}}})};
    expect(handlers.preUpdateActor(actor,{"system.spellSlots.wizard-3.known":["haste"]},{},gm.id)).toBe(false);
  } finally {warn.mockRestore();}
});
it("rejects invalid manual IDs in the actual panel and never writes unsafe reason text",async()=>{
  const {settings}=fixture();
  const nodes=[];
  function createElement(tag) {
    const events={};
    const el={tag,ownerDocument:{createElement},dataset:{},append(){},replaceChildren(){},focus(){},setAttribute(){},
      querySelector:()=>null,addEventListener:(name,fn)=>{events[name]=fn;},events};
    nodes.push(el);return el;
  }
  const find=key=>nodes.findLast(n=>n.dataset.governance===key);
  const root=createElement("section"),element={querySelector:s=>s.includes("panel")?root:null};
  const confirm=vi.fn().mockImplementationOnce(async opts=>{
    opts.render(null,{element});
    nodes.find(n=>n.dataset.view==="content").events.click();
    for(const id of ["__proto__","constructor","<tag>"]) {
      find("manual-id").value=id;find("add-manual").events.click();
      expect(find("feedback").textContent).toContain("valid contentId");
      expect(find("reason")).toBeUndefined();
    }
    find("manual-id").value="dodge";find("add-manual").events.click();
    find("reason").value="<b>not plain</b>";find("reason").events.input();
    return true;
  }).mockResolvedValueOnce(false);
  let render;
  vi.stubGlobal("window",{innerWidth:1024});
  vi.stubGlobal("foundry",{applications:{api:{DialogV2:{confirm}}}});
  vi.stubGlobal("Hooks",{on:(_,cb)=>{render=cb;}});
  ui.notifications.error=vi.fn();
  const warn=vi.spyOn(console,"warn").mockImplementation(()=>{});
  try {
    initGovernancePanel();render(null,root);
    await nodes.find(n=>n.dataset.reborn==="governance").events.click();
    expect(confirm).toHaveBeenCalledTimes(2);
    expect(settings.set).not.toHaveBeenCalled();
    expect(ui.notifications.error).toHaveBeenCalledOnce();
  } finally {warn.mockRestore();}
});
it("P16.5A-R1 protects form authority on actor, prototype, token and synthetic writes",()=>{
  const {gm,player}=fixture(),hooks={};
  gm.role=4;
  vi.stubGlobal("CONST",{USER_ROLES:{GAMEMASTER:4}});
  vi.stubGlobal("Hooks",{on:(name,fn)=>{hooks[name]=fn;}});
  vi.stubGlobal("foundry",{utils:{flattenObject:v=>v}});
  const warn=vi.spyOn(console,"warn").mockImplementation(()=>{});
  try {
    initGuards();
    for(const key of ["alignment","summonBatchId","summon","summoner","expires","formAttack","formTemplate"]) {
      const path=`flags.${scope}.${key}`;
      for(const prefix of ["","prototypeToken.","delta."])expect(protectedPath(prefix+path)).toBe(true);
      for(const u of [player,{...gm,role:3}]) {
        game.user=u;
        for(const [hook,prefix] of [["preUpdateActor",""],["preUpdateActor","prototypeToken."],
          ["preUpdateToken",""],["preUpdateToken","delta."],["preUpdateActorDelta",""]]) {
          expect(hooks[hook]({}, {[prefix+path]:true},{},u.id)).toBe(false);
        }
      }
    }
    game.user=gm;
    expect(hooks.preUpdateActor({},{"flags.pf1-reborn.alignment":"cg"},{},"p")).toBe(false);
    expect(hooks.preUpdateActor({},{"flags.pf1-reborn.alignment":"cg"},{},"gm")).toBeUndefined();
    expect(hooks.preUpdateToken({},{"delta.flags.pf1-reborn.-=expires":null},{},"p")).toBe(false);
    expect(hooks.preUpdateActor({},{"==prototypeToken.flags.x":true},{},"p")).toBe(false);
  } finally {warn.mockRestore();}
});

it("P16.5A-R2 rejects authority flags present only in creation snapshots and wholesale replacement paths",()=>{
  const {gm,player}=fixture(),hooks={};
  gm.role=4;
  vi.stubGlobal("CONST",{USER_ROLES:{GAMEMASTER:4}});
  vi.stubGlobal("Hooks",{on:(key,fn)=>{hooks[key]=fn;}});
  vi.stubGlobal("foundry",{utils:{flattenObject:v=>v}});
  const warn=vi.spyOn(console,"warn").mockImplementation(()=>{});
  try {
    initGuards();
    game.user=player;
    for(const [hook,prefix] of [["preCreateActor",""],["preCreateActor","prototypeToken."],["preCreateToken",""],["preCreateToken","delta."]]) {
      const doc={toObject:()=>({[`${prefix}flags.${scope}.summoner`]:"owner"})};
      expect(hooks[hook](doc,{}, {},player.id)).toBe(false);
    }
    for(const root of ["","prototypeToken.","delta."]) for(const key of [
      "flags",`flags.${scope}`,"==flags","-=flags",`flags.==${scope}`,`flags.-=${scope}`]) {
      const path=root+key;
      expect(authorityPath(path)).toBe(true);
      expect(protectedPath(path)).toBe(true);
      expect(()=>guardFormFlags([path],player.id)).toThrow();
    }
    expect(authorityPath("flags.some-module.note")).toBe(false);
    expect(authorityPath("flags",true)).toBe(false);
  } finally {warn.mockRestore();}
});
it("P16.5A-R2 scopes issue credentials to the exact actor or token and releases them on failure",async()=>{
  const {gm}=fixture();
  gm.role=4;
  vi.stubGlobal("CONST",{USER_ROLES:{GAMEMASTER:4}});
  const scene={},batch="batch",actor={id:"a",type:"npc",getFlag:()=>batch};
  const token={id:"t",actorLink:false,parent:scene,actorId:actor.id,getFlag:()=>batch};
  const check=(doc,user=gm.id)=>guardFormFlags([`flags.${scope}.summonBatchId`],user,doc);
  const grant={id:actor.id,batch};
  expect(()=>check(actor)).toThrow("Blocked");
  await issue(grant,async()=>{
    check(actor);
    for(const other of [{...actor,id:"b"},{...actor,type:"character"},{...actor,getFlag:()=>"other"},token])
      expect(()=>check(other)).toThrow("Blocked");
    expect(()=>check(actor,"p")).toThrow("Blocked");
    await expect(issue(grant,async()=>{})).rejects.toThrow("Conflict");
    check(actor);
  });
  expect(()=>check(actor)).toThrow("Blocked");
  const permit={id:token.id,batch,scene,actor:actor.id};
  await expect(issue(permit,async()=>{
    check(token);
    for(const patch of [{actorLink:true},{parent:{}},{actorId:"other"},{id:"other"}])
      expect(()=>check({...token,...patch})).toThrow("Blocked");
    throw Error("cancelled");
  })).rejects.toThrow("cancelled");
  expect(()=>check(token)).toThrow("Blocked");
  await issue(permit,async()=>check(token));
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
  t.id="token";t.parent={tokens:new Map([[t.id,t]])};
  t.baseActor={toObject:()=>image(row)};game.actors.set("base",t.baseActor);
  a.token=t;
  const spent=image({...row,spent:[{id:"cast",spell:"magic-missile"}]});
  expect(handlers.preUpdateToken(t,{delta:spent},{},"gm")).toBeUndefined();
  const changed=image({...row,prepared:[...row.prepared,"grease"]});
  expect(handlers.preUpdateToken(t,{delta:changed},{},"gm")).toBe(false);
  const doc={syntheticActor:a,parent:t,toObject:()=>({})};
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
