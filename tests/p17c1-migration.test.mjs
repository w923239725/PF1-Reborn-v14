import { afterEach, expect, it, vi } from "vitest";
import { strToU8, zipSync } from "fflate";
import { makeZip, onlineExporter, readZip } from "../src/exchange/contract";
import { readImport } from "../src/exchange/offline/convert";
import { actorData, tokenActor } from "../src/exchange/offline/fields";
import { mapDocument, planRows } from "../src/exchange/mapping";
import { actual, signature, removeIfUntouched } from "../src/exchange/native";
import { migrate, prepare, redact } from "../src/exchange/importer";
import { manualSkillTotal } from "../src/character/manual";
import { training } from "./fixtures/offline-world.mjs";

afterEach(()=>vi.unstubAllGlobals());
const header={format:"pf1-reborn",version:1,core:"13.351",system:"pf1",systemVersion:"11.11",world:"migration",
  sourceFormat:"v13-exporter",sourceSystem:"pf1",importMode:"pf1-native",created:"now",exporter:onlineExporter,
  groups:["actors","scenes","journals","tables"],modules:[],media:[],whispers:false};
const json=v=>strToU8(JSON.stringify(v));
async function fixture(online,nonlethal=9,override,hd) {
  const {header:world,actors:[hero],scenes:[scene]}=training(10);
  hero.type="character";
  const s=hero.system;
  Object.assign(s.attributes,{hd:{total:4},bab:{total:4},cmb:{total:7},hp:{value:8,max:12,temp:0,nonlethal}});
  if (nonlethal===null) delete s.attributes.hp.nonlethal;
  s.abilities.str.total=16;
  s.skills={per:{rank:4,cs:true,mod:8},kar:{rank:0,cs:false,mod:0},prf:{rank:0,cs:true,mod:1,
    subSkills:{song:{name:"Song",rank:2,mod:6}}},crf:{ability:"int",rank:0}};
  hero.items=[{_id:"Career",type:"class",name:"Alchemist",system:{level:4,hp:18}},
    {_id:"Bomb",type:"feat",name:"Bomb",system:{tag:"bomb"}},
    {_id:"Sword",type:"weapon",name:"Sword",system:{quantity:1,equipped:true,carried:true,weight:4,
      actions:[{actionType:"mwak",attackBonus:0,ability:{attack:"str",damage:"str"},damage:{parts:[{formula:"1d8",types:["slashing"]}]}}]}}];
  const [mark]=scene.tokens;
  mark.elevation=0;
  mark.delta={system:override===undefined && !hd?{}:{attributes:{
    ...(hd && {hd:{total:hd}}),...(override!==undefined && {hp:{nonlethal:override}})}}};
  scene.tokens=[mark];
  if (!online) return readImport(zipSync({"world.json":json(world),"data/actors.db":json(hero),"data/scenes.db":json(scene)}));
  vi.stubGlobal("Hooks",{on:vi.fn()});
  const {snapshot}=await import("../src/exchange/exporter");
  const wrap=(raw,kind,prefix="")=>({...raw,documentName:kind,uuid:`${prefix}${kind}.${raw._id}`,toObject:()=>raw});
  const base=wrap(hero,"Actor");
  base.items=hero.items.map(item=>wrap(item,"Item",`${base.uuid}.`));
  const map=wrap(scene,"Scene"),actor={...base,system:structuredClone(s)};
  if (override!==undefined) actor.system.attributes.hp.nonlethal=override;
  if (hd) actor.system.attributes.hd.total=hd;
  map.tokens=[{...wrap(mark,"Token",`${map.uuid}.`),actor}];
  vi.stubGlobal("game",{actors:new Map([[hero._id,base]])});
  return readZip(await makeZip(header,[...snapshot(base,"actors",new Set()),...snapshot(map,"scenes",new Set())],{}));
}
async function mapping(t,choices=new Map()) {
  const plans=await planRows(t.manifest.world,t.rows,choices);
  const links=new Map(plans.map(p=>[p.row.uuid,p.dest]));
  const get=type=>plans.find(p=>p.type===type);
  return {get,doc:p=>mapDocument(p,links,new Map()),plans};
}

for (const online of [true,false]) {
  const mode=online?"online":"offline";
  it(`${mode}: maps real fields, primary and child skills, equipment, and reads actual values`,async()=>{
    const {get,doc,plans}=await mapping(await fixture(online));
    const p=get("Actor"),data=doc(p),s=data.system;
    expect(s).toMatchObject({hp:{value:8,max:12},nonlethal:9,manualHD:4,npcScores:{str:16,dex:13},
      loadout:{bab:4,profiles:[{bonus:7,count:1,faces:8,flat:3}]},attack:{cmb:7},battle:{fort:5,ref:3,will:2}});
    expect(doc(plans.find(p=>p.row.name==="Bomb")).system.technique).toMatchObject({attack:"rangedTouch"});
    expect(s.manualSkills).toContainEqual({id:"perform:song",key:"perform",branch:"Song",rank:2,cs:true,total:6,ability:"cha"});
    expect(manualSkillTotal({system:s},"perception")).toBe(8);
    expect(manualSkillTotal({system:s},"knowledgeArcana")).toBe(0);
    expect(manualSkillTotal({system:s},"craft")).toBeNull();
    const live={id:data._id,uuid:p.dest,documentName:"Actor",system:{...s,spellSlots:{}},getFlag:()=>null};
    vi.stubGlobal("game",{actors:new Map([[live.id,live]])});
    expect(actual(live,p)).toMatchObject({nonlethal:9,bab:4,cmb:7});
    live.system.nonlethal=0;live.system.attack.cmb=11;
    expect(actual(live,p)).toMatchObject({nonlethal:0,cmb:11});
    expect(doc(get("Token")).delta?.system??{}).not.toHaveProperty("nonlethal");
  });
  it.each([[9,0],[0,0],[0,9]])(`${mode}: preserves explicit token nonlethal %i → %i without freezing inherited totals`,async(from,to)=>{
    const {get,doc}=await mapping(await fixture(online,from,to));
    expect(doc(get("Token")).delta.system).toEqual({nonlethal:to});
  });
  it(`${mode}: reports missing nonlethal separately from a native zero and fills build ranks`,async()=>{
    const t=await fixture(online,null);
    const {get,doc}=await mapping(t),p=get("Actor"),data=doc(p);
    expect(data.system).not.toHaveProperty("nonlethal");
    const live={id:data._id,uuid:p.dest,documentName:"Actor",system:{...data.system,nonlethal:0,spellSlots:{}},getFlag:()=>null};
    vi.stubGlobal("game",{actors:new Map([[live.id,live]])});
    expect(actual(live,p).nonlethal).toBeNull();
    const rebuilt=await mapping(t,new Map([[p.row.uuid,{action:"build",race:"human",flexible:"int",jobs:["bard"]}]]));
    const card=rebuilt.doc(rebuilt.get("Actor")),{build}=card.system;
    expect(build.scores.str).toBe(14);
    expect(build.steps.map(s=>s.ranks.perception)).toEqual([1,1,1,1]);
    expect(card.items).toMatchObject([{type:"skill",system:{branch:"Song",rank:2}}]);
  });
}

it("does not carry a prototype's prepared totals over explicit independent values",()=>{
  const base={system:{attributes:{hp:{nonlethal:4},bab:{total:9},cmb:{total:12}},abilities:{str:{value:14,total:16}}}};
  const change={system:{attributes:{bab:{value:0},cmb:{value:3}},abilities:{str:{value:11}},nonlethal:{value:0}}};
  const result=actorData(tokenActor(base,change,[]),[],{base,change});
  expect(result).toMatchObject({attributes:{str:11},stats:{bab:0,cmb:3,nonlethal:0}});
  expect(base.system.abilities.str.total).toBe(16);
});
it("accepts a 1.4.47 single ZIP without new fields, but not an old header on a new skill payload",async()=>{
  const legacy={...header,exporter:"1.4.47"};
  const {hash,...row}=(await fixture(true)).rows.find(r=>r.kind==="Actor");
  await expect(makeZip(legacy,[row],{})).rejects.toThrow("Invalid migration fields");
  delete row.actor.stats.cmb;
  for (const key of ["skills","hd","baseAttributes"]) delete row.actor[key];
  const restored=await readImport(await makeZip(legacy,[row],{}));
  const {get,doc}=await mapping(restored);
  expect(doc(get("Actor")).system).toMatchObject({hp:{value:8,max:12},nonlethal:9,loadout:{bab:4},npcScores:{str:16}});
});
it("clears stale main and branch skill totals without mutating the old prototype",()=>{
  const base={system:{skills:{per:{rank:2,cs:true,mod:6},crf:{subSkills:{wood:{rank:1,name:"Wood",total:4}}}}}};
  const change={system:{skills:{per:{rank:5},crf:{subSkills:{wood:{cs:true}}}}}};
  const data=actorData(tokenActor(base,change,[]),[]);
  expect(data.skills.find(s=>s.id==="perception")).toMatchObject({rank:5,total:null});
  expect(data.skills.find(s=>s.id==="craft:wood")).toMatchObject({cs:true,total:null});
  expect(base.system.skills.crf.subSkills.wood.total).toBe(4);
});
it.each(["missing","use","build"])("keeps an independent online snapshot when the prototype is %s",async mode=>{
  const t=await fixture(true,9,0);
  const base=t.rows.find(r=>r.kind==="Actor"),mark=t.rows.find(r=>r.kind==="Token");
  mark.actor.stats.cmb=10;mark.token.overrides.push("cmb");
  if (mode==="missing") t.rows=t.rows.filter(r=>r.kind!=="Actor");
  const target="Actor.Existing00000001";
  const plans=await planRows(t.manifest.world,t.rows,new Map([[base.uuid,mode==="use"?{action:"use",target}:{action:"build"}]]));
  const links=new Map(plans.map(p=>[p.row.uuid,p.dest]));
  if (mode==="missing") links.set(base.uuid,target);
  const token=mapDocument(plans.find(p=>p.type==="Token"),links,new Map());
  expect(token.delta.system).toMatchObject({nonlethal:0,build:null,hp:{max:12},attack:{cmb:10}});
});
it.each([true,false])("syncs a separate NPC Hit Dice override to the injury engine (online: %s)",async online=>{
  const t=await fixture(online,9,undefined,8);
  t.rows.find(r=>r.kind==="Actor").subtype="npc";
  const {get,doc}=await mapping(t);
  expect(doc(get("Token")).delta.system).toEqual({manualHD:8,creature:{level:8}});
});
it("allocates catch-up ranks in later classes and signs generated specialty items with the actor",async()=>{
  const t=await fixture(true);
  const base=t.rows.find(r=>r.kind==="Actor"),a=base.actor;
  a.classes=[{name:"Fighter",level:1,hp:10},{name:"Rogue",level:1,hp:6}];
  a.baseAttributes.int=10;
  a.skills=[...a.skills.filter(s=>s.branch),...["acrobatics","perception","stealth"].map(key=>
    ({key,id:key,ability:"dex",rank:2,cs:true,total:6}))];
  const {get,doc}=await mapping(t,new Map([[base.uuid,{action:"build",race:"dwarf",flexible:"str",jobs:["fighter","rogue"]}]]));
  const plan=get("Actor"),raw=doc(plan);
  expect(raw.system.build.steps[1].ranks).toMatchObject({stealth:2,acrobatics:1,perception:1});
  const user={id:"gm",active:true,isGM:true};
  vi.stubGlobal("game",{user,users:new Map([[user.id,user]]),socket:{connected:true},settings:{get:()=>user.id}});
  let exists=true;
  const live={uuid:plan.dest,documentName:"Actor",toObject:()=>structuredClone(raw),
    getFlag:(_,k)=>k==="source"?plan.id:undefined,delete:async()=>{exists=false}};
  vi.stubGlobal("foundry",{utils:{fromUuid:async()=>exists?live:undefined}});
  const original=await signature(live);
  raw.items[0].system.rank--;
  expect(await removeIfUntouched(plan,live,original)).toBe(false);
  raw.items[0].system.rank++;
  raw.items.push({type:"gear"});
  expect(await removeIfUntouched(plan,live,original)).toBe(false);
  raw.items.pop();
  expect(await removeIfUntouched(plan,live,original)).toBe(true);
});
it("F-11: preserves conflicting B and marks new journal and table references, including page links",async()=>{
  const user={id:"gm",isGM:true,active:true},docs=new Map();
  vi.stubGlobal("game",{user,users:new Map([[user.id,user]]),socket:{connected:true},settings:{get:()=>user.id}});
  vi.stubGlobal("foundry",{utils:{fromUuid:async id=>docs.get(id)}});
  const factory=kind=>({documentClass:{create:async raw=>{
    const uuid=`${kind}.${raw._id}`;
    const doc={uuid,documentName:kind,raw,getFlag:(ns,k)=>raw.flags[ns][k],
      setFlag:async(ns,k,v)=>{raw.flags[ns][k]=v;},toObject:()=>structuredClone(raw)};
    docs.set(uuid,doc);
    for (const page of raw.pages??[]) docs.set(`${uuid}.JournalEntryPage.${page._id}`,page);
    return doc;
  }}});
  vi.stubGlobal("CONFIG",{JournalEntry:factory("JournalEntry"),RollTable:factory("RollTable")});
  const b="JournalEntry.B",page=`${b}.JournalEntryPage.Page000000000001`;
  const row={uuid:b,kind:"JournalEntry",group:"journals",name:"B",links:[],notes:[],pages:[{uuid:page,name:"B",text:"v1"}]};
  async function run(rows) {
    const t=await readZip(await makeZip(header,rows,{}));
    return migrate(t,await prepare(t,new Map(),new Map()),{stop:()=>false,limit:100,media:false,progress:()=>{}});
  }
  const old=await run([row]);
  const result=await run([{...row,uuid:"JournalEntry.A",name:"A",links:[b,page],pages:[]},
    {...row,name:"changed B"},{uuid:"RollTable.T",kind:"RollTable",name:"T",group:"tables",links:[b],notes:[],results:[]}]);
  expect(docs.get(old.entries[0].target).raw.name).toBe("B");
  expect(result.created).toBe(2);
  expect(result.entries.map(e=>e.status)).toEqual(["review","review","review"]);
  expect(redact(result).linksNeedingReview).toBe(3);
});
