import { readFileSync } from "node:fs";
import { afterEach, expect, it, vi } from "vitest";
import { licenseFor, matchNames, projectBook, readBook } from "../tools/expansion.mjs";
import { contentIcon } from "../tools/content-icons.mjs";
import { catalog } from "../src/content/catalog";
import { builtinIcon, catalogArt } from "../src/content/art";
import { registerArtMap } from "../src/sdk/display";
import { classEntries, registerContentPack } from "../src/governance/registry";
import { decision, emptyPolicy } from "../src/governance/policy";
import { byId } from "../src/spells/catalog";
import { requirement } from "../src/prereq/context";
import { facts } from "../src/prereq/check";
import { derive, planLevel } from "../src/character/rules";
import sample from "../integrations/pf1-reborn-sample-pack/module.json";
import { selection } from "../src/character/specialization";

const {book,rows}=await readBook("apg");
const names=JSON.parse(readFileSync("integrations/pf1-reborn-apg/cn.json","utf8"));
const {manifest,documents}=projectBook({book,rows},names,catalog);
const {contentPack}=manifest.flags["pf1-reborn"],id=manifest.id;
const stops=[];
afterEach(()=>{
  while (stops.length) stops.pop()();
  vi.unstubAllGlobals();
});
function world() {
  const policy=emptyPolicy();
  const pack={collection:`${id}.items`,visible:true,documentName:"Item",testUserPermission:()=>true,
    index:new Map(documents.map(row=>[row._id,row]))};
  vi.stubGlobal("game",{ready:true,modules:new Map([[id,{...manifest,active:true}]]),
    packs:new Map([[pack.collection,pack]]),i18n:{lang:"en",localize:k=>k},user:{isGM:true,id:"gm"},
    settings:{settings:new Map([["pf1-reborn.governance",{}]]),get:(_,k)=>k==="governance"?policy:"gm"}});
  return {pack,policy};
}

it("registers native options and prerequisites, respects bans, then removes the catalog but not earned choices",()=>{
  const {policy}=world();
  const stop=registerContentPack(contentPack);
  stops.push(stop);
  const mounted=classEntries("barbarian",1).find(e=>e.en.name==="Mounted Fury");
  expect(classEntries("barbarian",2).some(e=>e.classOption?.pool==="barbarian-rage-power")).toBe(true);
  const build={version:1,race:"human",scores:{str:12,dex:12,con:12,int:12,wis:12,cha:12},flexible:"str",
    steps:[{job:"barbarian",die:12,choice:"",feats:[],variants:[],ranks:{},specializations:[selection(mounted)]}]};
  expect(derive(build).values.speed).toBe(30);
  expect(requirement(`${id}--feat-bodyguard`,{feats:new Set()}).missing).toHaveLength(1);
  expect(requirement(`${id}--feat-bodyguard`,{feats:new Set(["combatReflexes"])}).missing).toEqual([]);
  const spell=`${id}--spell-acid-pit`;
  expect(byId.get(spell)).toMatchObject({tier:"L4",rule:{kind:"manual"}});
  policy.disabledBooks=["apg"];
  expect(classEntries("barbarian",1)).toEqual([]);
  expect(decision()({contentId:spell}).availability).toBe("book_disabled");
  policy.disabledBooks=[];
  policy.bans.push({kind:"content",id:mounted.contentId,reason:"test"});
  expect(classEntries("barbarian",1)).not.toContain(mounted);
  expect(classEntries("barbarian",1).length).toBeGreaterThan(0);
  stop();
  expect(byId.get(spell)).toBeUndefined();
  expect(classEntries("barbarian",1)).toEqual([]);
  expect(derive(build).values.speed).toBe(30);
});

it("rejects cyclic feat prerequisites, duplicate identities, invalid mechanics, scripts and restricted labels",()=>{
  world();
  const altered=structuredClone(contentPack);
  const a=altered.entries.find(e=>e.en.name==="Bodyguard");
  const b=altered.entries.find(e=>e.en.name==="In Harm's Way");
  a.prerequisites={feats:{all:[b.contentId]}};
  expect(()=>registerContentPack(altered)).toThrow(/Cyclic/);
  const gear=rows.find(r=>r.type==="gear");
  const check=rows=>projectBook({book,rows},{},catalog);
  for (const patch of [{price:-1},{weight:-1},{script:"bad"},{name:"Forgotten Realms"},{name:"Longsword"},
    {source:"https://example.org/Item.aspx?ItemName=Bag"}])
    expect(()=>check([{...gear,...patch}])).toThrow();
  expect(()=>check([gear,{...gear,slug:"other"}])).toThrow(/Duplicate/);
  expect(()=>check([{...gear,tier:"L1"}])).toThrow();
  expect(()=>projectBook({book:{...book,cn:"夺心魔"},rows:[gear]}, {},catalog)).toThrow(/Product Identity/);
  const option=rows.find(r=>r.classOption);
  expect(()=>check([{...option,classOption:{...option.classOption,pool:"waterdeep"}}])).toThrow(/Product Identity/);
  expect(()=>check([{...option,prerequisites:{features:[`${id}--internal-grant`]}}])).toThrow(/registered option/);
});

it("keeps Hospitaler channel eligibility from paladin level four and delays Archer grants to their class rank",()=>{
  world();
  stops.push(registerContentPack(contentPack));
  function at(job, name, rank) {
    const path=classEntries(job,1).find(e=>e.en.name===name);
    const build={version:1,race:"human",scores:{str:12,dex:12,con:12,int:12,wis:14,cha:16},flexible:"str",
      steps:Array.from({length:rank},(_,i)=>({job,die:10,choice:"",feats:[],variants:[],ranks:{},
        specializations:i===0?[selection(path)]:[]}))};
    return facts(build,derive(build));
  }
  expect(requirement("selectiveChanneling",at("paladin","Hospitaler",3)).missing).toContain("Channel energy");
  expect(requirement("selectiveChanneling",at("paladin","Hospitaler",4)).missing).toEqual([]);
  expect(at("fighter","Archer",2).features.has(`${id}--archer-trick-shot`)).toBe(false);
  expect(at("fighter","Archer",3).features.has(`${id}--archer-trick-shot`)).toBe(true);
  expect(at("monk","Zen Archer",11).features.has(`${id}--zen-trick-shot`)).toBe(true);
});

const hero={version:1,race:"human",scores:{str:12,dex:12,con:12,int:12,wis:14,cha:16},flexible:"str",steps:[]};
const level=job=>({job,die:job==="ranger"?10:8,choice:"",feats:[],variants:[],ranks:{}});

it("P18A-R1 spends a native choice on an expansion talent, not a second talent or a bonus feat",()=>{
  world();
  stops.push(registerContentPack(contentPack));
  const talents=contentPack.entries.filter(r=>r.classOption?.pool==="rogue-talent");
  expect(talents).toHaveLength(6);
  expect(talents.every(t=>t.classOption.slot==="choice")).toBe(true);
  const first=planLevel(hero,level("rogue"));
  const option=classEntries("rogue",2).find(r=>r.en.name==="Canny Observer");
  const step={...level("rogue"),specializations:[selection(option)]};
  const next=planLevel(first,step);
  expect(derive(next).features).toContain(option.contentId);
  expect(derive(next).features).not.toContain("combatTrick");
  for (const choice of ["combatTrick","minorMagic"]) {
    expect(()=>planLevel(first,{...step,choice})).toThrow();
    expect(()=>derive({...first,steps:[...first.steps,{...step,choice}]})).toThrow();
  }
  expect(()=>planLevel(first,{...step,feats:["dodge"]})).toThrow();
  expect(()=>planLevel(first,level("rogue"))).toThrow();
  expect(derive(planLevel(first,{...level("rogue"),choice:"combatTrick",feats:["dodge"]})).taken).toContain("dodge");
});

it("P18A-R1 recognizes ranger and druid wild empathy, but not replaced features",()=>{
  world();
  stops.push(registerContentPack(contentPack));
  const eligible=(job,option)=>{
    const build={...hero,steps:[{...level(job),choice:job==="druid"?"domain":"",
      ...(option && {specializations:[selection(option)]})}]};
    return requirement(`${id}--feat-vermin-heart`,facts(build,derive(build))).missing;
  };
  expect(eligible("ranger")).toEqual([]);
  expect(eligible("druid")).toEqual([]);
  expect(eligible("druid",classEntries("druid",1).find(r=>r.en.name==="Blight Druid"))).not.toEqual([]);
  expect(eligible("ranger",{contentId:"other--path",sourcePack:"other",archetype:{
    classId:"class-ranger",replaces:["wildEmpathy"],grants:[]}})).not.toEqual([]);
});

it("P18A-R1 rejects duplicate slugs and feature edges to unrelated or non-option records",()=>{
  const option=rows.find(r=>r.classOption);
  const check=rows=>projectBook({book,rows},{},catalog);
  expect(()=>check([option,{...option,name:"Duplicate slug"}])).toThrow(/slug/i);
  for (const type of ["gear","spell","class"]) {
    const other=rows.find(r=>r.type===type && !r.classOption && !r.archetype);
    expect(()=>check([{...option,prerequisites:{features:[`${id}--${other.slug}`]}},other])).toThrow(/feature/i);
  }
  expect(()=>check([{...option,prerequisites:{features:[`${id}--${option.slug}`]}}])).toThrow(/feature/i);
});

it.each(["self","pair","gear","spell","unregistered"])("P18A-R1 blocks a %s feature dependency before runtime registration",kind=>{
  world();
  const data=structuredClone(contentPack);
  const [a,b]=data.entries.filter(r=>r.classOption);
  const target=kind==="self"?a.contentId:kind==="pair"?b.contentId:kind==="unregistered"?"other--unknown":
    data.entries.find(r=>r.type===kind).contentId;
  a.prerequisites={features:[target]};
  if (kind==="pair") b.prerequisites={features:[a.contentId]};
  expect(()=>stops.push(registerContentPack(data))).toThrow(/feature|cyclic/i);
  expect(byId.has(`${id}--spell-acid-pit`)).toBe(false);
});

it.each([true,false])("P18A-R1 preserves feature prerequisites with overlay first: %s",overlayFirst=>{
  world();
  const target=contentPack.entries.find(r=>r.contentId===`${id}--option-powerful-sneak`);
  const overlay={version:1,sourcePack:"overlay",sourceBook:{id:"overlay",en:"Overlay",cn:"替代"},
    priority:5,replacesPacks:[id],entries:[{type:target.type,pack:"items",contentId:target.contentId,
      docId:"OverlaySneak0001",en:target.en,cn:target.cn}]};
  game.modules.set("overlay",{active:true});
  game.packs.set("overlay.items",{collection:"overlay.items",documentName:"Item",visible:true,testUserPermission:()=>true});
  const order=overlayFirst?[overlay,contentPack]:[contentPack,overlay];
  for (const data of order) stops.push(registerContentPack(data));
  expect(decision()({contentId:target.contentId}).sourcePack).toBe("overlay");
  const f={levels:{rogue:10},features:new Set()};
  expect(requirement(`${id}--option-deadly-sneak`,f).missing).toEqual(["Powerful Sneak"]);
  const option=classEntries("rogue",2).find(e=>e.contentId===target.contentId);
  expect(option).toMatchObject({sourcePack:id,classOption:{slot:"choice"}});
  f.features.add(selection(option).contentId);
  expect(requirement(`${id}--option-deadly-sneak`,f).missing).toEqual([]);
  stops[order.indexOf(overlay)]();
  expect(classEntries("rogue",2).some(e=>e.contentId===target.contentId)).toBe(true);
  expect(requirement(`${id}--option-deadly-sneak`,f).missing).toEqual([]);
});

it("P18A-R1 lets an art provider replace the sample SVG without trusting the SVG as a fallback",()=>{
  world();
  const data=sample.flags["pf1-reborn"].contentPack;
  game.modules.set(sample.id,{...sample,active:true});
  const entry=data.entries.find(r=>r.type==="feat");
  for (const {name,type} of sample.packs) {
    const collection=`${sample.id}.${name}`;
    game.packs.set(collection,{collection,documentName:type,visible:true,testUserPermission:()=>true,
      index:new Map([[entry.docId,{type:entry.type,img:"icons/svg/book.svg",system:{contentId:entry.contentId}}]])});
  }
  stops.push(registerContentPack(data));
  const pack=game.packs.get(`${sample.id}.${entry.pack}`);
  const art=`modules/${id}/art/notes.webp`;
  const off=registerArtMap({moduleId:id,id:`${id}--notes`,lookup:()=>({portrait:art})});
  stops.push(off);
  expect(catalogArt(pack,entry.docId)).toBe(art);
  off();
  expect(catalogArt(pack,entry.docId)).toBeUndefined();
});

it("P18A-R1 honors spell action declarations and keeps the default for old manifests",()=>{
  world();
  stops.push(registerContentPack(contentPack));
  const expected={
    "blood-biography":"manual","cloak-of-dreams":"full","foe-to-friend":"immediate","nap-stack":"manual",
    "resounding-blow":"swift","rest-eternal":"full","sacred-bond":"full","timely-inspiration":"immediate"
  };
  for (const [key,action] of Object.entries(expected))
    expect(byId.get(`${id}--spell-${key}`).rule.action,key).toBe(action);
  expect(byId.get(`${id}--spell-acid-pit`).rule.action).toBe("standard");
  expect(byId.get(`${id}--spell-versatile-weapon`).rule.en).toMatch(/system applies no automatic enhancement bonus/i);
  expect(contentPack.entries.filter(r=>r.type==="spell" && byId.get(r.contentId).rule.action==="standard")).toHaveLength(75);
});

it("P18A-R1 rejects invalid casting times, non-spell action fields and choices on ranks without a slot",()=>{
  world();
  for (const [slug,patch] of [["spell-acid-pit",{action:"free"}],["feat-bodyguard",{action:"swift"}],
    ["option-canny-observer",{classOption:{classId:"class-rogue",levels:[1],pool:"talent",slot:"choice"}}]]) {
    const data=structuredClone(contentPack);
    Object.assign(data.entries.find(e=>e.contentId===`${id}--${slug}`),patch);
    expect(()=>stops.push(registerContentPack(data))).toThrow();
  }
});

it("P18A-R1 checks AoN feature replacements and direct versus inherited combat prerequisites",()=>{
  world();
  stops.push(registerContentPack(contentPack));
  const path=slug=>contentPack.entries.find(r=>r.contentId===`${id}--archetype-${slug}`).archetype;
  const guide=path("guide");
  expect(guide.grants.slice(-3).map(g=>g.level)).toEqual([9,11,16]);
  expect(guide.replaces).toEqual(expect.arrayContaining(["evasion","quarry","improvedQuarry","improvedEvasion"]));
  expect(path("urban-ranger").grants).toContainEqual({id:`${id}--invisibility-trick`,level:17});
  expect(path("mounted-fury").replaces).toEqual(expect.arrayContaining(["uncannyDodge","improvedUncannyDodge"]));
  expect(path("mounted-fury").grants).toContainEqual({id:`${id}--bestial-mount`,level:5});
  expect(contentPack.entries.find(r=>r.en.name==="Combat Patrol").prerequisites.feats.all).toEqual(["combatReflexes","mobility"]);
  expect(catalog.find(r=>r.contentId==="mobility").prerequisites.feats.all).toContain("dodge");
});

it("uses registered option labels, not grant slugs, and redacts prerequisites when access is lost",()=>{
  const {pack}=world();
  stops.push(registerContentPack(contentPack));
  game.user.isGM=false;
  const f={levels:{barbarian:10,rogue:10},features:new Set()};
  for (const [key,required,label] of [["beast-totem","lesser-beast-totem","Beast Totem, Lesser"],
    ["greater-beast-totem","beast-totem","Beast Totem"],["deadly-sneak","powerful-sneak","Powerful Sneak"]]) {
    const content=`${id}--option-${key}`;
    expect(requirement(content,f).missing).toEqual([label]);
    pack.visible=false;
    expect(requirement(content,f).missing).toEqual(["Private entry"]);
    pack.visible=true;
    expect(requirement(content,{...f,features:new Set([`${id}--option-${required}`])}).missing).toEqual([]);
  }
});

it("imports only unambiguous Babele names in the correct family and falls back to English",()=>{
  const row=rows.find(r=>r.name==="Bodyguard");
  const input={kind:"feat",entries:{Bodyguard:{name:"保镖 (Bodyguard)",description:"not imported"}}};
  expect(matchNames(book,[row],[input,{kind:"spell",entries:{Bodyguard:{name:"别名"}}}])).toEqual({[row.slug]:"保镖"});
  const ambiguous=matchNames(book,[row],[input,{kind:"feat",entries:{Bodyguard:{name:"护卫"}}}]);
  expect(ambiguous).toEqual({});
  const projected=projectBook({book,rows:[row]},ambiguous,catalog);
  const entry=projected.manifest.flags["pf1-reborn"].contentPack.entries[0];
  expect(entry.cn).toEqual(entry.en);
});

it("retains book credits and emits native armor statistics without manufacturing class pools",async()=>{
  const license=await licenseFor(book);
  expect(license.split(book.section15)).toHaveLength(2);
  expect(readFileSync("OGL-1.0a.txt","utf8").split(/\r?\n/)).toContain(book.section15);
  await expect(licenseFor({...book,section15:book.section15.replace("Pathfinder Roleplaying Game ","")})).rejects.toThrow();
  await expect(licenseFor({...book,section15:"Unknown source"})).rejects.toThrow();
  expect(documents.find(d=>d.name==="Agile breastplate").system).toMatchObject({
    kind:"armor",restrictive:true,heavy:false,price:40000,weight:25,defense:6,dexCap:3,penalty:4});
  const classes=contentPack.entries.filter(r=>r.type==="class" && !r.classOption && !r.archetype);
  expect(classes.map(r=>r.en.name).sort()).toEqual(["Alchemist","Cavalier","Inquisitor","Oracle","Summoner","Witch"]);
  expect(classes.every(r=>!r.bindings && !r.pools)).toBe(true);
});

it("uses verified native icons, exposes only readable rows to art maps and restores defaults on disposal",()=>{
  const {pack}=world();
  stops.push(registerContentPack(contentPack));
  for (const row of catalog)
    expect(builtinIcon(contentIcon({type:row.type,name:row.en.name,subtype:row.subtype}))).toMatch(/^icons\/.*\.webp$/);
  for (const doc of documents) expect(builtinIcon(doc.img)).toBe(doc.img);
  const doc=documents.find(row=>row.name==="Acid Pit");
  const custom=`modules/${id}/art/acid.webp`;
  const lookup=vi.fn(()=>({portrait:custom}));
  const off=registerArtMap({moduleId:id,id:`${id}--example`,lookup});
  stops.push(off);
  pack.visible=false;
  expect(catalogArt(pack,doc._id)).toBeUndefined();
  pack.visible=true;
  pack.index.set(doc._id,{...doc,system:{...doc.system,identified:false}});
  expect(catalogArt(pack,doc._id)).toBeUndefined();
  expect(lookup).not.toHaveBeenCalled();
  pack.index.set(doc._id,doc);
  expect(catalogArt(pack,doc._id)).toBe(custom);
  off();
  expect(catalogArt(pack,doc._id)).toBe(doc.img);
});
