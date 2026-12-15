import { afterEach, expect, it, vi } from "vitest";
import samples from "../src/content/samples.json";
import frozen from "../src/spells/frozen.json";
import { catalogById, packItem, validateContent } from "../src/content/catalog";
import { applySpecialties, branchId, capacity, classPools, derivedPools, traitRules } from "../src/content/character";
import { derive, emptyBag } from "../src/character/rules";
import { character } from "../src/character/actor";
import { restPatch } from "../src/character/sheet";
import { searchCatalog } from "../src/content/search";
import { getTokenSummary } from "../src/summaries";
import { requestItemUse } from "../src/content/requests";
import { energyTypes } from "../src/rules/mitigation";

afterEach(()=>vi.unstubAllGlobals());
const entry=(data,type)=>data.entries.find(row=>row.type===type);
it.each([
  ["duplicate ID",d=>d.entries.push({...d.entries[0],docId:"DuplicateDoc0001"})],
  ["unknown reference",d=>d.entries[0].refs=["not-registered"]],
  ["missing Chinese key",d=>delete d.entries[0].cn.description],
  ["bad alias",d=>entry(d,"race").aliases=["Duplicate"]],
  ["alias bridge collision",d=>d.entries.find(e=>e.aliases).aliases.push("Bard")],
  ["duplicate legacy id",d=>d.legacy["race-elf"]=d.legacy["race-human"]],
  ["unsafe script",d=>entry(d,"class").pools[0].script="foo()"],
  ["illegal level",(_d,f)=>f[0].bindings[0].level=10],
  ["bad tier",(_d,f)=>f[0].tier="L0"],
  ["third-party mechanics",d=>d.entries[0].source="https://www.d20pfsrd.com/races/"],
  ["wrong host",d=>d.entries[0].source="https://aonprd.com.example/path"],
  ["wrong terminology",d=>d.terminology="https://www.d20pfsrd.com/"],
  ["unsafe branch",d=>entry(d,"skill").branch="[[1d20]]"],
  ["duplicate built-in branch",d=>entry(d,"skill").branch="Pottery"],
  ["a web alias as a source book",(_d,f)=>f[0].source="https://www.d20pfsrd.com/"],
  ["empty control",d=>entry(d,"gear").en.name="bad\nname"]
])("refuses %s before packing",(_,mutate)=>{
  const data=structuredClone(samples),spells=structuredClone(frozen);
  mutate(data,spells);
  expect(()=>validateContent(data,spells)).toThrow();
});
const build={version:1,race:"human",flexible:"cha",scores:{str:12,dex:14,con:12,int:14,wis:12,cha:16},
  steps:Array.from({length:7},()=>({job:"bard",die:5,variants:[],choice:"",ranks:{},feats:[]}))};
const template=(id,sort=0)=>({...packItem(catalogById.get(id)),id,sort});
it.each([["bard",1,8],["bard",7,20],["barbarian",5,16],["cleric",1,7],["monk",3,0],
  ["monk",5,6],["paladin",2,5],["magus",1,5]])("scales %s at %i without mutating a pool", (job,level,max)=>{
  expect(capacity(catalogById.get("class-"+job).pools[0],level,4)).toBe(max);
});
it("applies one trait per category, combines with a feat, and leaves build slots alone",()=>{
  const a={items:[template("trait-deft-dodger",2),template("trait-reactionary",1)]};
  const derived=()=>derive(build,{...emptyBag(),rules:traitRules(a),feats:["improvedInitiative"]});
  expect(derived().values).toMatchObject({ref:7,initiative:8});
  a.items[1].system.enabled=false;
  expect(derived().values).toMatchObject({ref:8,initiative:6});
});
it("preserves spent uses across a class toggle, clears inactive sources on rest and never doubles a class",()=>{
  const d=derive(build),item=template("class-bard"),a={items:[item,item],system:{spellSlots:{}},
    toObject:()=>({system:{extensions:{pools:raw}}})};
  const raw={"crb-performance":{max:0,spent:2,refresh:"rest"}};
  expect(classPools(a,d)).toHaveLength(1);
  item.system.enabled=false;
  a.system.extensions={pools:derivedPools(a,raw,d)};
  expect(a.system.extensions.pools).toEqual({});
  expect(restPatch(a,10,20)["system.extensions.pools.crb-performance.spent"]).toBe(0);
  item.system.enabled=true;
  expect(derivedPools(a,raw,d)["crb-performance"]).toEqual({max:20,spent:2,refresh:"rest"});
});
it("uses the target knowledge specialty, consolidates native names and caps extra skill points",()=>{
  expect(branchId("knowledgeDungeoneering","奥秘")).toBe("knowledgeArcana");
  expect(branchId("perform","Sing")).toBe("perform");
  const d=derive({...build,race:"elf",steps:[{...build.steps[0],job:"fighter",die:10,ranks:{climb:1}}]});
  const rows=[{id:"knowledgeArcana",key:"knowledgeDungeoneering",rank:1},
    ...Array.from({length:6},(_,n)=>({id:`craft:${n}`,key:"craft",rank:1,branch:String(n)}))];
  applySpecialties(d,rows,false);
  expect(d.ranks.find(r=>r.id==="knowledgeArcana")).toMatchObject({rank:1,classSkill:false,total:4});
  expect(d.ranks.reduce((n,r)=>n+r.rank,0)).toBe(5);
});
it("invalidates the derived cache after rank changes and does not share ranks between branches",()=>{
  const item=template("skill-perform-dance");
  const a={items:[item],system:{build,magic:{},wallet:emptyBag().wallet}};
  const first=character(a);
  item.system.rank=3;
  const next=character(a);
  expect(next).not.toBe(first);
  expect(next.ranks.find(s=>s.id==="perform:dance").total).toBe(10);
  expect(next.ranks.find(s=>s.id==="perform").total).toBe(4);
});
it("combines book and level on the same binding, and checks pack rights after asynchronous reads",async()=>{
  const s=catalogById.get("cure-light-wounds");
  const pack={visible:true,testUserPermission:()=>true,collection:"pf1-reborn.spells",documentName:"Item",
    getIndex:async()=>[{_id:s.docId,type:"spell",name:s.en.name}]};
  vi.stubGlobal("game",{ready:true,user:{},settings:{get:()=>({})},i18n:{lang:"en"},
    packs:Object.assign([pack],{get:()=>pack})});
  const f={source:"pack",type:"spell",book:"ranger"};
  expect(await searchCatalog("治疗轻伤",{...f,level:1})).toEqual([]);
  const list=await searchCatalog("治疗轻伤",{...f,level:2});
  expect(list[0].bindings).toEqual([{book:"ranger",level:2}]);
  expect(Object.isFrozen(list[0].bindings[0])).toBe(true);
  pack.getIndex=async()=>{pack.visible=false;return [{_id:s.docId,name:s.en.name}]};
  expect(await searchCatalog("",f)).toEqual([]);
});
it("reads the independent token, refuses obscured tokens and rejects a player action before any prompt",async()=>{
  const actor={id:"base",type:"npc",visible:true,testUserPermission:()=>true,items:[],system:{
    hp:{max:30,value:30,temp:0},magic:{},spellSlots:{},defenses:{},battle:{},attack:{},damage:{},
    loadout:{profiles:[],active:"",bab:0,bypass:"none"},energy:Object.fromEntries(energyTypes.map(e=>[e,{}]))}};
  const clone={...actor,isToken:true,system:{...actor.system,hp:{...actor.system.hp,value:11}}};
  const scene={id:"s",testUserPermission:()=>true},token={id:"t",parent:scene,actor:clone,actorId:"base",name:"Copy",
    actorLink:false,hidden:false,object:{isVisible:true}};
  scene.tokens=Object.assign([token],{get:()=>token});
  vi.stubGlobal("game",{user:{id:"pc",isGM:false},ready:true,combats:[],actors:new Map([["base",actor]]),
    scenes:Object.assign([scene],{active:scene,get:()=>scene}),settings:{get:()=>"gm"},users:new Map(),socket:{connected:true}});
  const copy=getTokenSummary("s","t");
  expect(copy.hp.value).toBe(11);
  clone.system.hp.value=16;
  expect(copy.hp.value).toBe(11);
  expect(Object.isFrozen(copy.hp)).toBe(true);
  token.object.isVisible=false;
  expect(()=>getTokenSummary("s","t")).toThrow("Unavailable");
  token.object.isVisible=true;actor.system.secret=true;
  expect(()=>getTokenSummary("s","t")).toThrow("Unavailable");
  await expect(requestItemUse("base","x")).rejects.toThrow("Unavailable");
});
