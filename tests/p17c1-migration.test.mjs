import { afterEach, expect, it, vi } from "vitest";
import { strToU8, zipSync } from "fflate";
import { makeZip, onlineExporter, readZip } from "../src/exchange/contract";
import { readImport } from "../src/exchange/offline/convert";
import { actorData, tokenActor } from "../src/exchange/offline/fields";
import { differences, mapDocument, planRows } from "../src/exchange/mapping";
import { manualHD } from "../src/character/daily";
import { manualSkillsSchema } from "../src/exchange/pf1-actor";
import { snapshot as vitals, zeros } from "../src/depth/rules";
import { profile } from "../src/depth/health";
import { actual, signature, removeIfUntouched } from "../src/exchange/native";
import { migrate, prepare, redact } from "../src/exchange/importer";
import { manualSkillTotal } from "../src/character/manual";
import { training } from "./fixtures/offline-world.mjs";

afterEach(()=>vi.unstubAllGlobals());
const header={format:"pf1-reborn",version:1,core:"13.351",system:"pf1",systemVersion:"11.11",world:"migration",
  sourceFormat:"v13-exporter",sourceSystem:"pf1",importMode:"pf1-native",created:"now",exporter:onlineExporter,
  groups:["actors","scenes","journals","tables"],modules:[],media:[],whispers:false};
const json=v=>strToU8(JSON.stringify(v));
async function fixture(online,nonlethal=9,override,hd,configure) {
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
  configure?.(hero,mark);
  if (!online) return readImport(zipSync({"world.json":json(world),"data/actors.db":json(hero),"data/scenes.db":json(scene)}));
  vi.stubGlobal("Hooks",{on:vi.fn()});
  const {snapshot}=await import("../src/exchange/exporter");
  const wrap=(raw,kind,prefix="")=>({...raw,documentName:kind,uuid:`${prefix}${kind}.${raw._id}`,toObject:()=>raw});
  const base=wrap(hero,"Actor");
  base.items=hero.items.map(item=>wrap(item,"Item",`${base.uuid}.`));
  const map=wrap(scene,"Scene"),actor={...base,system:tokenActor(hero,mark.delta,[]).system};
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
    expect(s).toMatchObject({hp:{value:8,max:12},nonlethal:9,creature:{level:4},npcScores:{str:16,dex:13},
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
  const recent=await readImport(await makeZip({...header,exporter:"1.4.49"},[row],{}));
  expect(recent.rows[0].actor.stats.attack).toBe(10);
  await expect(makeZip(legacy,[row],{})).rejects.toThrow("Invalid migration fields");
  delete row.actor.stats.attack;
  const prior=await readImport(await makeZip({...header,exporter:"1.4.48"},[row],{}));
  expect(prior.rows[0].actor.skills).toEqual(row.actor.skills);
  delete row.actor.stats.cmb;
  for (const key of ["skills","hd","baseAttributes"]) delete row.actor[key];
  const restored=await readImport(await makeZip(legacy,[row],{}));
  const {get,doc}=await mapping(restored);
  expect(doc(get("Actor")).system).toMatchObject({hp:{value:8,max:12},nonlethal:9,loadout:{bab:4},npcScores:{str:16}});
});
it.each(["1.4.50","1.4.51","1.4.52","1.5.0","1.5.1","1.5.2","1.5.3","1.5.4","1.5.5","1.5.6","1.5.7"])("keeps %s unresolved limits manual without accepting that field from a pre-cap exporter",async exporter=>{
  const t=await fixture(true,0,undefined,undefined,a=>{
    a.items.find(i=>i.name==="Bomb").system.uses={maxFormula:"4+4",value:4,per:"day"};
  });
  const rows=t.rows.map(({hash,...row})=>row);
  const old=await readImport(await makeZip({...header,exporter},rows,{}));
  const {plans,doc}=await mapping(old);
  expect(doc(plans.find(p=>p.row.name==="Bomb")).system.technique.manual).toBeTruthy();
  await expect(makeZip({...header,exporter:"1.4.49"},rows,{})).rejects.toThrow("Invalid migration fields");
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
  expect(doc(get("Token")).delta.system).toMatchObject({creature:{level:8}});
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
  const source={...row,uuid:"JournalEntry.A",name:"A",links:[b,page],pages:[
    {uuid:"JournalEntry.A.JournalEntryPage.Page000000000002",name:"A",text:`@UUID[${b}]{B} · @UUID[${page}]{page}`}]};
  const table={uuid:"RollTable.T",kind:"RollTable",name:"T",group:"tables",links:[b],notes:[],
    results:[{name:"B",ref:b,low:1,high:1,weight:1}]};
  const result=await run([source,{...row,name:"changed B"},table]);
  expect(docs.get(old.entries[0].target).raw.name).toBe("B");
  expect(result.created).toBe(2);
  expect(result.entries.map(e=>e.status)).toEqual(["review","review","review"]);
  expect(redact(result).linksNeedingReview).toBe(3);
  const dest=old.entries[0].target;
  expect.soft(docs.get(result.entries[0].target).raw.pages[0]?.text.content)
    .toBe(`<p>@UUID[${dest}]{B} · @UUID[${dest}.JournalEntryPage.Page000000000001]{page}</p>`);
  expect(docs.get(result.entries[2].target).raw.results[0]).toMatchObject({type:"document",documentUuid:dest});
});

async function derived(system,patch={},items=[]) {
  vi.stubGlobal("foundry",{abstract:{TypeDataModel:class{}},data:{fields:{}}});
  const {CreatureData}=await import("../src/models");
  const raw=structuredClone({build:null,bond:null,magic:{},wallet:{gp:0,cp:0,pp:0,sp:0},
    extensions:{tracks:{},pools:{}},timed:{entries:[]},negativeLevels:{temp:0,permanent:0},
    abilityDamage:{...zeros},abilityDrain:{...zeros},spellSlots:{},...system,...patch,
    hp:{value:8,max:12,temp:0,...system.hp,...patch.hp},
    loadout:{active:"",profiles:[],bab:0,bypass:"none",...system.loadout,...patch.loadout},
    attack:{base:0,...system.attack,...patch.attack},
    damage:{count:0,faces:6,flat:0,extraD6:0,threshold:20,multiplier:2,...system.damage,...patch.damage},
    battle:{level:1,reach:5,minimum:5,...system.battle,...patch.battle},defenses:{...system.defenses,...patch.defenses}});
  const actor={type:"character",items,system:structuredClone(raw),id:"Sample",uuid:"Actor.Sample",documentName:"Actor",getFlag:()=>null};
  vi.stubGlobal("game",{actors:new Map([[actor.id,actor]]),settings:{get:(_,k)=>k==="loadMode"?"off":{entries:[]}},time:{worldTime:10}});
  CreatureData.prototype.prepareDerivedData.call({parent:actor,_source:raw});
  return actor;
}
it("H1: an offline synthetic actor with its own defenses and max survives native derivation on a rebuilt PC",async()=>{
  const t=await fixture(false,0,0,undefined,(_,token)=>{
    token.delta.system.attributes={hp:{max:29,value:17},ac:{normal:{total:24}},savingThrows:{fort:{total:11}},cmb:{total:13}};
  });
  const base=t.rows.find(r=>r.kind==="Actor");
  const {get,doc}=await mapping(t,new Map([[base.uuid,{action:"build",race:"human",flexible:"int",jobs:["bard"]}]]));
  const system=doc(get("Actor")).system,delta=doc(get("Token")).delta.system;
  const live=await derived(system,delta);
  expect(live.system).toMatchObject({build:null,bond:null,rulings:null,hp:{value:17,max:29},ac:24,
    battle:{fort:11,ref:3,will:2},attack:{cmb:13},npcScores:{str:16}});
  expect(system.build.steps).toHaveLength(4);
});
it("H1: a nonlethal-only offline override still inherits the rebuilt PC",async()=>{
  const t=await fixture(false,9,0);
  const base=t.rows.find(r=>r.kind==="Actor");
  const {get,doc}=await mapping(t,new Map([[base.uuid,{action:"build",race:"human",flexible:"int",jobs:["bard"]}]]));
  expect(doc(get("Token")).delta.system).toEqual({nonlethal:0});
  expect(get("Token").notes.join("")).not.toMatch(/手填卡|占位/);
});
it("R2-L1: a token with approved HP receives just one approval note, not actor placeholders",async()=>{
  const t=await fixture(false,0,0);
  const token=t.rows.find(r=>r.kind==="Token");
  const {get,doc}=await mapping(t,new Map([[token.uuid,{action:"create",health:{value:8,max:15}}]]));
  const plan=get("Token");
  expect(doc(plan).delta.system.hp).toMatchObject({value:8,max:15});
  expect(plan.notes.filter(note=>note.includes("按 GM"))).toHaveLength(1);
  expect(plan.notes.join("")).not.toMatch(/手填卡|占位/);
});
it.each(["build","online","use","missing"])("R2-H1: detaching %s without BAB clears inherited weapon and preserves combat fields",async mode=>{
  const t=await fixture(mode!=="build",0,0,undefined,(a,token)=>{
    delete a.system.attributes.bab;
    token.delta.system.attributes={attack:{total:13},damage:"2d6+5",ac:{normal:{total:24}},cmb:{total:7}};
  });
  const base=t.rows.find(r=>r.kind==="Actor");
  const choices=new Map([[base.uuid,{action:"build",race:"human",flexible:"int",jobs:["bard"]}]]);
  const {get,doc}=await mapping(t,choices);
  const system=doc(get("Actor")).system;
  expect(system.loadout.active).toBeTruthy();
  let token=doc(get("Token"));
  if(mode==="use" || mode==="missing"){
    const target="Actor.Existing00000001";
    if(mode==="missing") t.rows=t.rows.filter(r=>r.kind!=="Actor");
    const plans=await planRows(t.manifest.world,t.rows,new Map([[base.uuid,{action:"use",target}]]));
    token=mapDocument(plans.find(p=>p.type==="Token"),new Map([[base.uuid,target]]),new Map());
  }
  const live=await derived(system,token.delta.system);
  expect.soft(live.system.loadout).toEqual({active:"",profiles:[],bypass:"none",bab:0});
  expect(live.system.attack.base).toBe(13);
  if(mode==="build")expect(live.system.damage).toMatchObject({count:2,faces:6,flat:5});
});
it.each([["inherit","npc",4],["own","character",4],["own","npc",0],["online","npc",4]])(
  "R2-M1/L1: detached %s %s uses HD %i, not the default caster level",async (mode,type,hd)=>{
    const t=await fixture(mode==="online",0,0,undefined,(a,token)=>{
      a.type=type;
      delete a.system.attributes.hd;
      if(!hd) token.delta.items=[{_id:"Career",_deleted:true}];
      const levels={temp:1,permanent:0};
      if(mode==="own") token.delta.system.negativeLevels=levels;
      else a.system.negativeLevels=levels;
      token.delta.system.attributes.cmb={total:10};
    });
    const base=t.rows.find(r=>r.kind==="Actor");
    const {get,doc}=await mapping(t,new Map([[base.uuid,{action:"build",race:"human",flexible:"int",jobs:["bard"]}]]));
    const system=doc(get("Actor")).system;
    expect(system.build.steps).toHaveLength(4);
    const p=get("Token"),delta=doc(p).delta.system;
    expect(delta.build).toBeNull();
    expect.soft(delta.creature?.level).toBe(hd);
    const a=await derived(system,delta);
    expect(a.system.negativeLevels).toEqual({temp:1,permanent:0});
    a.type=type;
    const state=profile(a,vitals(a));
    expect.soft(state.hd).toBe(hd);
    expect.soft(state.status).not.toBe("dead");
    if(!hd)expect.soft(p.notes.join("")).toContain("没有可靠生命骰");
    if(mode!=="online")expect(p.notes.join("")).toMatch(/离线攻击.*是否已扣负向等级.*核对/);
  });
it.each([
  [false,{attack:{total:13},bab:{total:6}},13,1,6,3],
  [false,{damage:"2d6+5"},7,2,6,5],
  [true,{attack:{total:0},bab:{total:0}},0,1,8,3]
])("R3-M1: independent combat values win over an active fixed weapon (online %s, %j)",async(online,change,hit,count,faces,flat)=>{
  const t=await fixture(online,0,undefined,undefined,(a,token)=>{
    a.system.attributes.attack.total=7;
    token.delta.system.attributes=change;
  });
  const {get,doc}=await mapping(t);
  const base=doc(get("Actor")).system,plan=get("Token"),delta=doc(plan).delta.system;
  expect(base.loadout.active).toBeTruthy();
  expect.soft(delta.loadout?.active).toBe("");
  if(change.bab)expect(delta.loadout.bab).toBe(change.bab.total);
  const live=await derived(base,delta);
  expect.soft(live.system.attack.base).toBe(hit);
  expect(live.system.damage).toMatchObject({count,faces,flat});
  expect(live.system.loadout.profiles).toHaveLength(1);
  expect(plan.notes.join("")).toMatch(/武器.*核对/);
});
it("R4-H1: an online hit-only override keeps enhanced damage and critical fields without double counting",async()=>{
  const t=await fixture(true,0,undefined,undefined,(actor,token)=>{
    actor.system.attributes.attack.total=9;
    const weapon=actor.items.find(i=>i.type==="weapon").system;
    weapon.enh=2;
    Object.assign(weapon.actions[0].ability,{critRange:19,critMult:3});
    token.delta.system.attributes={attack:{total:13}};
  });
  const {get,doc}=await mapping(t);
  const base=doc(get("Actor")).system,delta=doc(get("Token")).delta.system;
  expect(base.damage).toBeUndefined();
  expect(base.loadout.active).toBeTruthy();
  expect(delta.loadout).toEqual({active:""});
  const live=await derived(base,delta);
  expect(live.system.attack.base).toBe(13);
  expect(live.system.damage).toMatchObject({count:1,faces:8,flat:5,threshold:19,multiplier:3,extraD6:0});
  expect(delta.damage).toEqual({count:1,faces:8,flat:5,threshold:19,multiplier:3,extraD6:0});
});
it.each([false,true])("R4-H1: offline damage-only changes retain weapon accuracy (also overrides CMB: %s)",async cmb=>{
  const t=await fixture(false,0,undefined,undefined,(actor,token)=>{
    delete actor.system.attributes.attack;
    actor.items.find(i=>i.type==="weapon").system.enh=2;
    token.delta.system.attributes={damage:"2d6+5",...(cmb && {cmb:{total:12}})};
  });
  const {get,doc}=await mapping(t);
  const base=doc(get("Actor")).system,delta=doc(get("Token")).delta.system;
  expect(base.attack.base).toBeUndefined();
  expect((await derived(base)).system.attack.base).toBe(9);
  expect(delta.loadout).toEqual({active:""});
  const live=await derived(base,delta);
  expect(live.system.attack).toMatchObject({base:9,cmb:cmb?12:7});
  expect(live.system.damage).toMatchObject({count:2,faces:6,flat:5});
});
it("R4-H1: simultaneous attack and damage changes win without replacing persisted zeros or BAB",async()=>{
  const t=await fixture(false,0,undefined,undefined,(actor,token)=>{
    delete actor.system.attributes.attack;
    delete actor.system.attributes.damage;
    token.delta.system.attributes={attack:{total:0},damage:"2d4+0",bab:{total:0}};
  });
  const {get,doc}=await mapping(t);
  const base=doc(get("Actor")).system,delta=doc(get("Token")).delta.system;
  expect(delta.loadout).toEqual({active:"",bab:0});
  const live=await derived(base,delta);
  expect(live.system.attack.base).toBe(0);
  expect(live.system.damage).toMatchObject({count:2,faces:4,flat:0});
});
it("R3-M1: leaves a matching weapon active for HP, CMB and matching damage changes",async()=>{
  const t=await fixture(false,0,0,undefined,(a,token)=>{
    a.system.attributes.attack.total=7;
    token.delta.system.attributes={hp:{value:5},cmb:{total:12},damage:"1d8+3"};
  });
  const {get,doc}=await mapping(t);
  const base=doc(get("Actor")).system,delta=doc(get("Token")).delta.system;
  expect(base.loadout.active).toBeTruthy();
  expect(delta.loadout?.active).toBeUndefined();
  expect((await derived(base,delta)).system.loadout.active).toBe(base.loadout.active);
});
it("R3-M1: an offline relinked token does not borrow another actor's build, weapon, defenses or HP",async()=>{
  const t=await fixture(false,0,0,undefined,(a,token)=>{
    delete a.system.attributes.bab;
    token.delta.system.attributes.attack={total:13};
  });
  const target="Actor.Existing00000001",origin=t.rows.find(r=>r.kind==="Actor");
  const built=await mapping(t,new Map([[origin.uuid,{action:"build",race:"human",flexible:"int",jobs:["bard"]}]]));
  const external=built.doc(built.get("Actor")).system;
  external.hp.value=2;external.ac=11;
  expect(external.loadout.active).toBeTruthy();
  const {get,doc}=await mapping(t,new Map([[origin.uuid,{action:"use",target}]]));
  const plan=get("Token"),token=doc(plan);
  expect(token.actorId).toBe(target.slice(6));
  const live=await derived(external,token.delta.system);
  expect(live.system).toMatchObject({build:null,bond:null,rulings:null,loadout:{active:"",profiles:[]},
    hp:{value:8,max:12},ac:16,attack:{base:13,cmb:7},damage:{count:1,faces:6,flat:3}});
  expect(plan.notes.join("")).toContain("另行关联");
});
it("R3-L1: nonlethal-only inheritance has no irrelevant offline level penalty warning",async()=>{
  const t=await fixture(false,9,0,undefined,a=>{a.system.negativeLevels={temp:1,permanent:0}});
  const origin=t.rows.find(r=>r.kind==="Actor");
  const {get,doc}=await mapping(t,new Map([[origin.uuid,{action:"build",race:"human",flexible:"int",jobs:["bard"]}]]));
  expect(doc(get("Actor")).system.build.steps).toHaveLength(4);
  const p=get("Token");
  expect(doc(p).delta.system).toEqual({nonlethal:0});
  expect(p.notes.join("")).not.toMatch(/离线攻击.*是否已扣负向等级/);
});
it.each([false,true])("R4-M1: external relinking isolates the complete injury, familiar, form and timer state (online: %s)",async online=>{
  const t=await fixture(online,0,0);
  const target="Actor.Existing00000001",origin=t.rows.find(r=>r.kind==="Actor");
  const {get,doc}=await mapping(t,new Map([[origin.uuid,{action:"use",target}]]));
  const delta=doc(get("Token")).delta.system;
  const external={negativeLevels:{temp:1,permanent:1},abilityDamage:{...zeros,con:2,str:2,dex:2},
    abilityDrain:{...zeros,con:3,wis:2},masterLink:{kind:"familiar",halfHP:7},activePolymorph:{size:"large"},
    timed:{entries:[{kind:"spell",key:"cats-grace",id:"0000000000000001",level:3,end:190}]}};
  const before=structuredClone(external);
  const live=await derived(external,delta);
  expect.soft(live.system).toMatchObject({hp:{value:8,max:12},ac:16,attack:{base:10,cmb:7},
    battle:{fort:5,ref:3,will:2},initiative:4});
  expect(delta).toMatchObject({negativeLevels:{temp:0,permanent:0},abilityDamage:zeros,abilityDrain:zeros,
    masterLink:null,activePolymorph:null,timed:{entries:[]}});
  expect(external).toEqual(before);
});
it.each([false,true])("R4-M1: same-source tokens still inherit negative levels and other parent state (online: %s)",async online=>{
  const t=await fixture(online,9,0,undefined,a=>{a.system.negativeLevels={temp:1,permanent:0}});
  const {get,doc}=await mapping(t);
  const base=doc(get("Actor")).system,delta=doc(get("Token")).delta.system;
  expect(delta).toEqual({nonlethal:0});
  const live=await derived(base,delta);
  expect(live.system.negativeLevels).toEqual({temp:1,permanent:0});
  expect(live.system.hp.max).toBe(12);
});
it("R4-L1: a new negative level alone warns on fixed offline totals",async()=>{
  const t=await fixture(false,0,undefined,undefined,(_,token)=>{
    token.delta.system.negativeLevels={temp:1,permanent:0};
  });
  const {get,doc}=await mapping(t),plan=get("Token");
  expect(doc(plan).delta.system.negativeLevels).toEqual({temp:1,permanent:0});
  expect(plan.notes.filter(n=>n.includes("是否已扣负向等级"))).toHaveLength(1);
});
it.each([{}, {value:0}, {temp:2}])("R4-L2: relinking a partial offline HP record %j never claims a placeholder was installed",async hp=>{
  const t=await fixture(false,0,0,undefined,actor=>{actor.system.attributes.hp=hp});
  const origin=t.rows.find(r=>r.kind==="Actor");
  const {get,doc}=await mapping(t,new Map([[origin.uuid,{action:"use",target:"Actor.Existing00000001"}]]));
  const p=get("Token"),delta=doc(p).delta.system;
  expect(delta.hp??{}).toEqual(hp);
  if (!Object.keys(hp).length) expect(delta).not.toHaveProperty("hp");
  expect(p.notes.join("")).not.toContain("占位");
  expect(p.notes.join("")).toContain("另行关联");
});
it.each([12,null])("H1: never promotes placeholder HP into a separate token when the original maximum is %s",async max=>{
  const t=await fixture(false,0,0,undefined,(a,token)=>{
    a.system.attributes.hp={value:8,max};
    token.delta.system.attributes={hp:{max:null},ac:{normal:{total:24}}};
  });
  const base=t.rows.find(r=>r.kind==="Actor");
  const {get,doc}=await mapping(t,new Map([[base.uuid,{action:"build",race:"human",flexible:"int",jobs:["bard"]}]]));
  if (max===null) expect(()=>doc(get("Token"))).toThrow(/生命上限/);
  else expect(doc(get("Token")).delta.system).toMatchObject({hp:{max},ac:24,build:null});
});
it("H2: restores the basis of real online totals exactly once; removing both negative levels recovers each value",async()=>{
  const t=await fixture(true,0,undefined,undefined,hero=>{
    hero.system.negativeLevels={temp:1,permanent:1};
    hero.system.attributes.attack={total:9};
    hero.system.attributes.savingThrows.ref.total=0;
  });
  const {get,doc}=await mapping(t),plan=get("Actor"),s=doc(plan).system;
  const live=await derived(s);
  expect.soft(s.loadout.profiles).toHaveLength(1);
  expect.soft(s.loadout.active).toBe("");
  expect.soft(plan.notes.join("")).toMatch(/命中.*切换/);
  expect.soft(actual(live,plan)).toMatchObject({max:12,fort:5,ref:0,will:2,cmb:7,cmd:17,init:4,bab:4});
  expect.soft(live.system.attack.base).toBe(9);
  expect.soft(manualSkillTotal(live,"perception")).toBe(8);
  expect.soft(manualSkillTotal(live,"perform:song")).toBe(6);
  expect(manualSkillTotal(live,"craft")).toBeNull();
  const healed=await derived(s,{negativeLevels:{temp:0,permanent:0}});
  expect.soft(actual(healed,plan)).toMatchObject({max:22,fort:7,ref:2,will:4,cmb:9,cmd:19,init:6,bab:4});
  expect(healed.system.attack.base).toBe(11);
  expect(manualSkillTotal(healed,"perception")).toBe(10);
});
it("R2-M2: a matching weapon with enhancement and level loss remains active",async()=>{
  const t=await fixture(true,0,undefined,undefined,a=>{
    a.system.attributes.attack.total=8;
    a.system.negativeLevels={temp:1,permanent:0};
    a.items.find(i=>i.type==="weapon").system.enh=2;
  });
  const {get,doc}=await mapping(t),s=doc(get("Actor")).system;
  expect(s.loadout.active).toBe(s.loadout.profiles[0].id);
  expect((await derived(s)).system.attack.base).toBe(8);
});
it.each([[4,3,3,5,4],[3,5,3,5,3]])("R2-M3: a fixed composite bow of rating %i uses only the STR delta",async(cap,attack,flat,boostHit,boostFlat)=>{
  const t=await fixture(true,0,undefined,undefined,a=>{
    delete a.system.attributes.attack;
    const weapon=a.items.find(i=>i.type==="weapon");
    weapon.name="Composite Longbow";
    Object.assign(weapon.system,{weaponSubtype:"ranged",tags:["Composite"],actions:[{
      actionType:"rwak",ability:{attack:"dex",damage:"str",max:cap},range:{value:110,units:"ft"},
      damage:{parts:[["1d8","piercing"]]}}]});
  });
  const {get,doc}=await mapping(t),s=doc(get("Actor")).system;
  const read=async patch=>{
    const live=await derived(s,patch);
    return [live.system.attack.base,live.system.damage.flat];
  };
  const timer={kind:"spell",key:"bulls-strength",id:"0000000000000001",level:3,end:190};
  expect(await read({})).toEqual([attack,flat]);
  expect.soft(await read({timed:{entries:[timer]}})).toEqual([boostHit,boostFlat]);
  expect.soft(await read({abilityDamage:{...zeros,str:2}})).toEqual([3,2]);
  expect.soft(await read({abilityDrain:{...zeros,str:8}})).toEqual([3,-1]);
  expect(await read({timed:{entries:[]}})).toEqual([attack,flat]);
  expect(s.loadout.profiles[0]).toMatchObject({strengthDamage:true,composite:true,compositeCap:cap});
});
it("R2-M5: only the skill outside the post-drain range is deferred; other totals remain usable",async()=>{
  const t=await fixture(true,0,undefined,undefined,a=>{
    a.system.negativeLevels={temp:1,permanent:0};
    a.system.skills.per.mod=10000;
    a.system.skills.prf.subSkills.song.mod=9999;
  });
  const {get,doc}=await mapping(t),p=get("Actor"),s=doc(p).system;
  expect.soft(manualSkillsSchema.safeParse(s.manualSkills).success).toBe(true);
  expect.soft(s.manualSkills.find(r=>r.id==="perception").total).toBeNull();
  expect(manualSkillTotal({system:s},"perform:song")).toBe(9999);
  expect(p.notes.join("")).toMatch(/perception.*核对/);
});
it("H2: does not reverse uncertain offline attack and check totals",async()=>{
  const t=await fixture(false,0,undefined,undefined,hero=>{hero.system.negativeLevels={temp:1,permanent:1}});
  const {get,doc}=await mapping(t),plan=get("Actor"),s=doc(plan).system;
  expect(s).toMatchObject({attack:{base:10,cmb:7},battle:{fort:5},initiative:4});
  expect(plan.notes.join("")).toMatch(/离线.*负向等级.*核对/);
});
it.each([["str","bulls-strength"],["dex","cats-grace"]])("M3: fixed %s attacks track only current changes, not a second base ability",async(key,buff)=>{
  const t=await fixture(true,0,undefined,undefined,hero=>{
    delete hero.system.attributes.attack;
    hero.items.find(i=>i.type==="weapon").system.actions[0].ability.attack=key;
  });
  const {get,doc}=await mapping(t),s=doc(get("Actor")).system,base=key==="str"?7:5;
  const timer={kind:"spell",key:buff,id:"0000000000000001",level:3,end:190};
  expect((await derived(s)).system.attack.base).toBe(base);
  const active=await derived(s,{timed:{entries:[timer]}});
  expect.soft(active.system.attack.base).toBe(base+2);
  expect(active.system.damage.flat).toBe(key==="str"?5:3);
  expect((await derived(s,{timed:{entries:[]}})).system.attack.base).toBe(base);
  expect.soft((await derived(s,{abilityDamage:{...zeros,[key]:2}})).system.attack.base).toBe(base-1);
  expect.soft((await derived(s,{abilityDrain:{...zeros,[key]:2}})).system.attack.base).toBe(base-1);
  expect((await derived(s,{},[{type:"buff",system:{enabled:true,sizeChange:{kind:"actual",steps:1,person:true}}}])).system.attack.base)
    .toBe(base+(key==="str"?0:-2));
});
it("M4: audits all six scores, including changed, zero and unknown values on an independent actor",async()=>{
  const {get,doc}=await mapping(await fixture(true)),p=get("Actor"),s=doc(p).system;
  const live=await derived(s,{npcScores:{...s.npcScores,str:0,dex:18,cha:undefined}});
  const target=actual({documentName:"Token",actor:live,getFlag:()=>null},p);
  const values=differences({...p.row.actor.stats,attributes:p.row.actor.attributes},target,"fixed").values;
  expect(values.filter(v=>["str","dex","con","int","wis","cha"].includes(v.field)).map(v=>[v.field,v.source,v.target]))
    .toEqual([["str",16,0],["dex",13,18],["con",12,12],["int",11,11],["wis",10,10],["cha",9,null]]);
});
it("M5: clearing a GM HD override falls back to the imported PC value without relying on negative levels",async()=>{
  const {get,doc}=await mapping(await fixture(true));
  const s=doc(get("Actor")).system;
  expect(manualHD(s)).toBe(4);
  s.manualHD=7;
  expect(manualHD(s)).toBe(7);
  s.manualHD=null;
  expect(manualHD(s)).toBe(4);
});
it.each([["perception:fake",undefined],["perception","Fake"]])("L2: rejects inconsistent skill identity %s",(id,branch)=>{
  const row={id:"perception",key:"perception",rank:1,total:6,ability:"wis",cs:true};
  expect(manualSkillsSchema.safeParse([{...row,id,branch}]).success).toBe(false);
});
