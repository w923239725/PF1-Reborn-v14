import { afterEach, expect, it, vi } from "vitest";
import { strToU8, zipSync } from "fflate";
import { makeZip, onlineExporter, readZip } from "../src/exchange/contract";
import { readImport } from "../src/exchange/offline/convert";
import { actorData, tokenActor } from "../src/exchange/offline/fields";
import { differences, mapDocument, planRows } from "../src/exchange/mapping";
import { manualHD } from "../src/character/daily";
import { manualSkillsSchema } from "../src/exchange/pf1-actor";
import { zeros } from "../src/depth/rules";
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
  const raw=structuredClone({build:null,bond:null,magic:{},hp:{value:8,max:12,temp:0},wallet:{gp:0,cp:0,pp:0,sp:0},
    extensions:{tracks:{},pools:{}},loadout:{active:"",profiles:[],bab:0,bypass:"none"},timed:{entries:[]},negativeLevels:{temp:0,permanent:0},
    abilityDamage:{...zeros},abilityDrain:{...zeros},spellSlots:{},...system,...patch,
    attack:{base:0,...system.attack,...patch.attack},damage:{flat:0,count:1,faces:6,...system.damage,...patch.damage},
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
    hero.items=hero.items.filter(i=>i.type!=="weapon");
  });
  const {get,doc}=await mapping(t),plan=get("Actor"),s=doc(plan).system;
  const live=await derived(s);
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
it("H2: does not reverse uncertain offline attack and check totals",async()=>{
  const t=await fixture(false,0,undefined,undefined,hero=>{hero.system.negativeLevels={temp:1,permanent:1}});
  const {get,doc}=await mapping(t),plan=get("Actor"),s=doc(plan).system;
  expect(s).toMatchObject({attack:{base:10,cmb:7},battle:{fort:5},initiative:4});
  expect(plan.notes.join("")).toMatch(/离线.*负向等级.*核对/);
});
it.each([["str","bulls-strength"],["dex","cats-grace"]])("M3: fixed %s attacks track only current changes, not a second base ability",async(key,buff)=>{
  const t=await fixture(true,0,undefined,undefined,hero=>{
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
