import {afterEach,expect,it,vi} from "vitest";
import {readFileSync} from "node:fs";
import {validatedCore,verifyCore,checkCoreDocument,checkCoreLicense,dataHash} from "../tools/validate-creatures.mjs";
import {nativeActor} from "../integrations/pf1-reborn-creatures-core/actors";
import {roles} from "../src/forms/statblock";
import {icon} from "../src/forms/contract";
import {routes,readTemplate,summonProfile} from "../src/forms/bestiary";
import {shapeFor} from "../src/forms/shapes";
import {naturalProfiles,summonStats} from "../src/forms/mechanics";
import {artwork,createMenu,evaluate,sources} from "../src/forms/catalog";
import {registerContentPack} from "../src/governance/registry";
import {registerArtMap} from "../src/sdk/display";
import {emptyPolicy} from "../src/governance/policy";

const root="integrations/pf1-reborn-creatures-core/",scope="pf1-reborn";
const read=name=>JSON.parse(readFileSync(root+name+".json","utf8"));
const input={creatures:read("creatures"),links:read("mappings"),hashes:read("hashes"),notices:readFileSync(root+"section15.txt","utf8")};
const {templates,manifest,license,credits}=await validatedCore();
const pack=manifest.flags[scope].contentPack;
const choices=templates.flatMap(routes).map(v=>v.c);
const stop=[];
afterEach(()=>{while(stop.length)stop.pop()();vi.unstubAllGlobals();});

it("P16.8A-H5 versions the Core Creatures module for the new statblock annotations",()=>{
  const system=manifest.relationships.systems.find(s=>s.id===scope);
  expect({version:manifest.version,minimum:system?.compatibility?.minimum}).toEqual({version:"1.1.0",minimum:"1.4.30"});
});

it("P16.8A-H5 leaves the independent sample module at 1.0.0",()=>{
  const sample=JSON.parse(readFileSync(new URL("../integrations/pf1-reborn-sample-pack/module.json",import.meta.url),"utf8"));
  expect(sample.version).toBe("1.0.0");
});

it("P16.5B-R1 distributes the complete Section 15 and both independent designations",()=>{
  const [before,after]=license.split("\n15. COPYRIGHT NOTICE\n\n");
  expect(before).toContain("14. Reformation");
  const [section,designations]=after.split("\n\nDesignation of Open Game Content");
  expect(section+"\n").toBe(input.notices);
  expect(designations).toContain("Designation of Product Identity");
  for (const line of ["Open Game License v 1.0a","System Reference Document.","PF1 Reborn for Foundry VTT.",
    "PF1 Reborn Core Creatures.","Basidirond from","Mite from","Shadow Demon from","Vegepygmy from"])
    expect(input.notices).toContain(line);
  expect(()=>checkCoreLicense(license.replace("Designation of Product Identity",""),credits)).toThrow();
  expect(()=>checkCoreLicense(license.replace("PF1 Reborn Core Creatures.",""),credits)).toThrow();
});

const byName=name=>choices.find(c=>c.name===name && (c.monster || c.ally));
it("P16.5B-R1 treats four identical tentacles as primary attacks in Plant Shape I",()=>{
  const c=choices.find(v=>v.name==="Violet Fungus" && v.entry.mode==="plant");
  const form=shapeFor(c,"plant",1);
  expect(naturalProfiles(form.attacks,4)[0]).toMatchObject({style:"natural",bonus:0,flat:4,routine:[0,0,0,0]});
});
it.each(["Dolphin","Orca"])("P16.5B-R1 requires water confirmation for swim-only %s",name=>{
  vi.stubGlobal("game",{i18n:{lang:"en"}});
  const c=byName(name),cast={mode:"monster",tier:9,book:"wizard"},p={alignment:"n"};
  expect(evaluate(c,cast,p,{template:"auto",water:false}).reason).toMatch(/aquatic/i);
  expect(evaluate(c,cast,p,{template:"auto",water:true}).reason).toBeUndefined();
});
it("P16.5B-R1 adjusts only the augmented instance's CON-based DCs, including its preview",()=>{
  vi.stubGlobal("game",{i18n:{lang:"en"}});
  const mephit=choices.find(c=>c.entry.variant?.key==="fire");
  const drone=choices.find(c=>c.entry.variant?.key==="drone");
  for (const [c,normal,augmented] of [[mephit,"Ref 13","Ref 15"],[drone,"Fort 16","Fort 18"]]) {
    const cast={mode:c.entry.mode,tier:5,book:"wizard"};
    expect(evaluate(c,cast,{alignment:"n",augment:true},{augment:true,template:"auto"}).detail).toContain(augmented);
    expect(summonStats(c,true).summary).toContain(augmented);
    expect(summonStats(c,false).summary).toContain(normal);
  }
  expect(summonStats(mephit,true).summary).toContain("heat metal CL 6 1/day DC 14");
  expect(summonProfile(mephit.entry,true).variant.breath.dc).toBe(15);
  expect(summonProfile(drone.entry,true).variant.poison.dc).toBe(18);
});
it("P16.5B-R1 applies two-handed damage without boosting a separate slam or double counting enhancement",()=>{
  const fire=summonStats(byName("Fire Giant"),true);
  expect(fire.loadout.profiles.map(p=>[p.name,p.flat])).toEqual([["greatsword",18],["slam",12]]);
  expect(summonStats(byName("Astral Deva"),true).loadout.profiles[0]).toMatchObject({flat:15,enhancement:2});
  expect(summonStats(byName("Ettin"),true).loadout.profiles[0].flat).toBe(8);
});
it.each([
  ["Wolf","bite",[["str",2],["str",4]]],
  ["Cheetah","bite",[["dex",6],["str",7]]],
  ["Succubus","claw",[["dex",11],["dex",11]]],
  ["Satyr","horn",[["manual",1],["manual",3]]],
  ["Astral Deva","warhammer",[["manual",26],["manual",28]]]
])("P16.8A-M2 keeps the printed hit and uses the annotated ability for %s %s",async(name,attack,expected)=>{
  vi.stubGlobal("foundry",{abstract:{TypeDataModel:class{}},data:{fields:{}}});
  vi.stubGlobal("game",{i18n:{lang:"en"}});
  const {CreatureData}=await import("../src/models");
  const c=byName(name);
  for (const [index,[ability,hit]] of expected.entries()) {
    const stats=summonStats(c,index===1);
    const p=stats.loadout.profiles.find(p=>p.name===attack);
    expect(p).toMatchObject({ability});
    const raw={...stats,loadout:{...stats.loadout,active:p.id},damage:{},magic:{bow:false}};
    const actor={uuid:`Actor.${c.contentId}`,items:[],system:structuredClone(raw)};
    const prepare=()=>CreatureData.prototype.prepareDerivedData.call({parent:actor,_source:raw});
    prepare();
    expect(actor.system.attack.base).toBe(hit);
    if (attack==="warhammer") {
      expect(p).toMatchObject({enhancement:2,routine:[0,-5,-10]});
      expect(actor.system.damage.flat).toBe(index===1?17:14);
    }
    actor.system=structuredClone({...raw,abilityDamage:{str:2,dex:4}});
    prepare();
    expect(actor.system.attack.base).toBe(hit-({str:1,dex:2,manual:0}[ability]));
  }
});
it.each([["Cheetah",1],["Leopard",1],["Dolphin",1],["Satyr",2],["Small Fire Elemental",1],
  ["Greater Fire Elemental",1],["Elder Fire Elemental",1]])("P16.5B-R1 recalculates finesse crossover for %s",(name,delta)=>{
  const c=byName(name),base=summonStats(c,false),next=summonStats(c,true);
  expect(next.attack.base-base.attack.base).toBe(delta);
});
it("P16.5B-R1 keeps agile CMB when enhanced STR only ties DEX",()=>{
  const c=byName("Succubus");
  expect(summonStats(c,true)).toMatchObject({attack:{cmb:11},defenses:{maneuver:24}});
});
it.each([["Glabrezu","teleport greater"],["Glabrezu","wish"],["Mephit","monster summon"],
  ["Satyr","summon natures ally iii"],["Astral Deva","plane shift"]])("P16.5B-R1 keeps %s %s on the original card only",(name,ability)=>{
  const base=templates.find(t=>t.record.name===name);
  expect(nativeActor(base).system.summary).toContain(ability);
  const summary=summonStats(byName(name),false).summary;
  expect(summary).not.toContain(ability);
  if(name==="Glabrezu") expect(summary).toContain("chaos hammer");
});
it("P16.5B-R1 reserves 120 ft flight for the Huge air form",()=>{
  const air=choices.filter(c=>c.entry.mode==="elemental"&&c.subtypes.includes("air"));
  expect(Object.fromEntries(air.map(c=>[c.size,shapeFor(c,"elemental",c.entry.level).speed])))
    .toEqual({small:60,medium:60,large:60,huge:120});
});

it("links every mechanical record to the canonical and registered IDs and a usable native NPC",()=>{
  const totals=new Map();
  for (const [i,t] of templates.entries()) {
    const a=nativeActor(t),id=t.registration.coreId;
    checkCoreDocument(a,t);
    expect(a.img).toBe(icon(t.record.category));
    expect(pack.entries[i]).toMatchObject({type:"npc",contentId:id,docId:a._id,en:{name:t.record.name},sourceBook:t.record.sourceBook});
    expect(a.system).toMatchObject({hp:{value:t.record.hp},attack:{cmb:t.record.cmb},defenses:{maneuver:t.record.cmd},
      initiative:t.record.initiative,battle:{sr:t.record.sr??0}});
    expect(a.system.defenseArray.energy).toEqual(expect.arrayContaining(t.record.defenseArray.energy));
    expect(a.system.defenseArray.dr).toEqual(t.record.defenseArray.dr);
    if (t.record.category==="plant") expect(a.system.summary).toContain("Immune: plant traits");
    if (t.record.subtypes.includes("fire")) expect(a.system.defenseArray.energy.find(v=>v.type==="cold")?.vulnerable).toBe(true);
    expect(input.hashes[t.record.contentId]).toBe(dataHash(t.record));
    for (const role of roles) if (t.uses[role].length) {
      expect(a.system.creature.traits).toContain(role);
      totals.set(role,(totals.get(role)??0)+t.uses[role].length);
    }
    expect(readTemplate(a.flags[scope].formTemplate,id).rows).toEqual(routes(t));
  }
  expect([...roles.map(k=>totals.get(k))]).toEqual([122,117,17,16,6,30,31,20]);
  expect(license.match(/Pathfinder Roleplaying Game Bestiary(?: [2-4])?\./g)).toHaveLength(4);
  expect(()=>checkCoreLicense(license.replace("Bestiary 3","Bestiary 5"),credits)).toThrow(/section15/);
  expect(()=>checkCoreLicense(license.replace("market or advertise","omit"),credits)).toThrow(/license/);
});

it("resolves both summon lists by tier and all 69 explicit shapes without inventing eligibility",()=>{
  vi.stubGlobal("game",{i18n:{lang:"en"}});
  const p={alignment:"n",augment:false,natural:true},options={template:"auto",water:true,augment:false};
  for (const mode of ["monster","ally"]) {
    const list=choices.filter(c=>c.entry.mode===mode);
    expect(new Set(list.map(c=>c.entry.record.contentId)).size).toBe(mode==="monster"?111:106);
    for(const c of list) {
      const cast={mode,tier:c.entry.level,book:mode==="monster"?"wizard":"druid"};
      expect(evaluate(c,cast,p,options)).toMatchObject({formula:"1",reason:undefined});
      expect(evaluate(c,{...cast,tier:cast.tier-1},p,options).reason).toBeTruthy();
      expect(shapeFor(c,"beast",4)).toBeUndefined();
    }
  }
  const forms=choices.filter(v=>!v.monster&&!v.ally);
  expect(forms).toHaveLength(69);
  for(const c of forms) {
    expect(shapeFor(c,c.entry.mode,c.entry.level),c.name).toBeDefined();
    expect(shapeFor(c,c.entry.mode,c.entry.level-1)).toBeUndefined();
    expect(evaluate(c,{mode:"monster",tier:9},p,options).reason).toBeTruthy();
  }
  const red=forms.filter(v=>v.name==="Young Red Dragon");
  expect(red.map(c=>[c.size,shapeFor(c,"dragon",3).armor])).toEqual([["medium",4],["large",6],["huge",8]]);
});

it("projects creature type and only statblock subtypes for all 239 summon mappings",()=>{
  const summons=choices.filter(c=>c.entry.mode==="monster" || c.entry.mode==="ally");
  expect(summons.filter(c=>c.entry.mode==="monster")).toHaveLength(122);
  expect(summons.filter(c=>c.entry.mode==="ally")).toHaveLength(117);
  for (const c of summons) {
    const {record,mode,level,variant}=c.entry;
    const label=`${mode} ${level}: ${record.name}${variant?` (${variant.key})`:""}`;
    const creature=summonStats(c,false).creature;
    expect(creature,label).toMatchObject({creatureType:record.creatureType,traits:expect.any(Array)});
    expect([...creature.traits].sort(),label).toEqual([...new Set(record.subtypes)].sort());
  }
});

it("ships confirmed trip, attack ability, movement and critical immunity annotations",()=>{
  const record=name=>input.creatures.find(c=>c.name===name);
  expect(record("Cheetah").attacks[0].actions[0]).toMatchObject({kind:"bite",trip:true,ability:"dex"});
  expect(record("Wolf").attacks[0].actions[0]).toMatchObject({kind:"bite",trip:true,ability:"str"});
  expect(record("Satyr").attacks[0].actions.find(a=>a.kind==="horn").ability).toBeUndefined();
  expect(record("Small Air Elemental")).toMatchObject({criticalImmune:true,speeds:{fly:100}});
  expect(record("Shadow Demon").criticalImmune).toBeUndefined();
});

it("applies all 25 variant rows to isolated data before augment and alignment templates",()=>{
  const variants=choices.filter(c=>c.entry.variant);
  expect(variants).toHaveLength(25);
  for(const mode of ["monster","ally"]) {
    const list=variants.filter(c=>c.entry.mode===mode);
    const variant=key=>list.find(c=>c.entry.variant.key===key);
    const worker=summonStats(variant("worker"),false);
    expect(worker.loadout.profiles).toMatchObject([{name:"bite",bonus:3,flat:3}]);
    expect(worker.summary).not.toMatch(/grab|poison/);
    const drone=variant("drone");
    expect(drone.entry.record).toMatchObject({cr:3,speed:{fly:30},ac:19,touch:12,flat:17,abilities:{int:null,str:18,con:21}});
    expect(summonStats(drone,true,"celestial")).toMatchObject({hp:{value:26},npcScores:{str:22,con:25},battle:{sr:8,fort:10}});
    const mephits=list.filter(c=>c.name==="Mephit");
    expect(new Set(mephits.map(c=>c.entry.variant.key)).size).toBe(10);
    for (const c of mephits) {
      const {breath,healing,key}=c.entry.variant;
      expect(breath).toMatchObject({cone:15,cooldown:4,dc:13});
      expect(breath.sickened).toBe(["dust","ice","ooze","salt","steam"].includes(key)?3:0);
      expect(healing.amount).toBe(2);
      expect(summonStats(c,false).summary).toContain(healing.condition.replaceAll("-"," "));
    }
    expect(variant("air").entry.record.speed).toMatchObject({fly:60,maneuverability:"perfect"});
    expect(variant("air").entry.record.skills.find(s=>s.ref==="skill-fly").bonus).toBe(18);
    expect(variant("air").entry.record.spellLike).toContainEqual({ref:"blur",frequency:"hour",uses:1,cl:6});
    expect(variant("ice").entry.record.subtypes).toContain("cold");
    expect(variant("water").entry.record.skills.find(s=>s.ref==="skill-swim").bonus).toBe(9);
    expect(variant("water").entry.record.speed.swim).toBe(30);
    expect(summonStats(variant("ice"),false).defenseArray.energy).toMatchObject([
      {type:"fire",vulnerable:true},{type:"cold",immune:true}]);
    expect(variant("magma").entry.variant.power.id).toBe("magma-form");
    expect(variant("steam").entry.variant.power.id).toBe("boiling-rain");
    expect(variant("salt").entry.variant.power.id).toBe("dehydrate");
  }
  const pixie=variants.find(c=>c.name==="Pixie");
  expect(pixie.entry.variant.arrows).toEqual({pool:16,dc:15,minutes:5,damage:0});
  expect(pixie.entry.record.spellLike.at(-1)).toMatchObject({ref:"irresistible-dance",uses:1,cl:8,dc:21});
  expect(input.creatures.find(c=>c.name==="Mephit").defenseArray.energy).toEqual([]);
});

it.each([
  ["unregistered field",v=>v.creatures[0].attacks[0].actions[0].script="invalid"],
  ["unsupported natural attack ability",v=>v.creatures[0].attacks[0].actions[0].ability="con"],
  ["natural annotation on a manufactured attack",v=>v.creatures[2].attacks[0].actions[0].ability="str"],
  ["unknown artwork",v=>v.creatures[0].img="other.svg"],
  ["lore",v=>v.creatures[0].name="n".repeat(100)],
  ["PI",v=>v.creatures[0].name="Gola\u0072ion"],
  ["duplicate ID",v=>v.creatures[0].contentId=v.creatures[1].contentId],
  ["missing target",v=>v.links.companion[0].contentId="bestiary-1--m0000000000000000"],
  ["wrong option",v=>v.links.summonMonster[0].option=42],
  ["missing variant",v=>v.links.summonMonster.find(r=>r.requiresVariant).requiresVariant=false],
  ["numeric drift",v=>v.creatures[0].ac++],
  ["missing notice",v=>v.notices=v.notices.replace("Bestiary 4","Bestiary")]
])("blocks %s in the data gate",(_,mutate)=>{
  const v=structuredClone(input);
  mutate(v);
  expect(()=>verifyCore(v)).toThrow();
});

it.each([
  ["movement annotation",r=>r.speeds={fly:30}],
  ["critical immunity annotation",r=>r.criticalImmune=true],
  ["trip annotation",r=>r.attacks[0].actions[0].trip=true],
  ["original mechanical baseline",r=>r.ac++]
])("rejects drift in the %s even if the record digest is recomputed",(reason,mutate)=>{
  const v=structuredClone(input),record=v.creatures[0];
  mutate(record);
  v.hashes[record.contentId]=dataHash(record);
  expect(()=>verifyCore(v)).toThrow(reason);
});

it("filters by document, book and active overlay; restores the underlying identity on unload",async()=>{
  const user={id:"pc",isGM:false},policy=emptyPolicy(),packs=[],modules=new Map();
  packs.get=k=>packs.find(p=>p.collection===k);
  vi.stubGlobal("game",{user,users:new Map([[user.id,user]]),packs,modules,i18n:{lang:"en"},
    settings:{settings:new Map([[`${scope}.governance`,{}]]),get:(_,k)=>k==="governance"?policy:undefined}});
  function install(data,rows) {
    const docs=new Map(rows.map(d=>[d._id,{...d,id:d._id,visible:true,testUserPermission:()=>true,
      prototypeToken:{...d.prototypeToken,hidden:false},getFlag:(s,k)=>d.flags[s]?.[k]}]));
    const collection=data.sourcePack+".actors";
    packs.push({collection,visible:true,index:docs,documentName:"Actor",testUserPermission:()=>true,
      getIndex:async()=>docs.values(),getDocument:async id=>docs.get(id),
      getDocuments:async({_id__in})=>_id__in.map(id=>docs.get(id))});
    modules.set(data.sourcePack,{id:data.sourcePack,active:true,flags:{[scope]:{contentPack:data}}});
    const dispose=registerContentPack(data);stop.push(dispose);
    return dispose;
  }
  const docs=templates.map(nativeActor);
  install(pack,docs);
  const wolf=docs.find(a=>a.name==="Wolf"),entry=pack.entries.find(e=>e.docId===wolf._id);
  const list=async()=>createMenu({casts:[{id:"cast",mode:"monster",book:"wizard",tier:9}],alignment:"n"},
    await sources(user)).rows("cast",{template:"auto",water:true,augment:false}).filter(e=>e.label==="Wolf");
  expect((await list()).map(v=>v.id)).toEqual([expect.stringContaining(manifest.id+".actors:")]);
  const active=async(mode,name)=>createMenu({casts:[{id:"cast",mode,book:"wizard",tier:mode==="wild"?6:3}],alignment:"n"},
    await sources(user)).rows("cast",{template:"auto",water:true,augment:false}).filter(e=>e.label===name&&!e.reason);
  expect(await active("beast","Aurochs")).toHaveLength(1);
  expect(await active("wild","Aurochs")).toHaveLength(1);
  expect(await active("monster","Aurochs")).toHaveLength(1);
  const ox=pack.entries.find(e=>e.en.name==="Aurochs");
  policy.bans=[{kind:"content",id:ox.contentId,reason:"table"}];
  expect(await active("wild","Aurochs")).toHaveLength(0);
  expect(await active("monster","Aurochs")).toHaveLength(0);
  policy.bans=[{kind:"pack",id:manifest.id,reason:"table"}];
  expect((await active("monster","Wolf")).map(v=>v.id)).toEqual(["pf1-reborn-forms:wolf"]);
  policy.bans=[];
  policy.disabledPacks=[manifest.id];
  expect((await sources(user)).filter(v=>v.id.startsWith("pf1-reborn-forms:"))).toHaveLength(6);
  policy.bans=[{kind:"content",id:ox.contentId,reason:"table"}];
  expect(await active("wild","Aurochs")).toHaveLength(0);
  policy.bans=[];
  policy.disabledPacks=[];
  policy.disabledBooks=["bestiary-1"];
  expect((await list())[0].reason).toBeTruthy();
  policy.disabledBooks=[];
  const newId="other-volume",docId="OtherVolumeWolf1";
  const next={...pack,sourcePack:newId,priority:200,replacesPacks:[manifest.id],entries:[{...entry,docId}]};
  const copy=structuredClone(wolf);
  copy._id=docId;copy.system.creature.sourcePack=newId;
  const unload=install(next,[copy]);
  expect((await list()).map(v=>v.id)).toEqual([expect.stringContaining("other-volume.actors:")]);
  unload();
  expect((await list()).map(v=>v.id)).toEqual([expect.stringContaining(manifest.id+".actors:")]);
  const c=choices.find(c=>c.name==="Wolf");
  const original=artwork(c);
  const off=registerArtMap({id:`${manifest.id}--art`,moduleId:manifest.id,priority:2,lookup:q=>q.contentId===c.contentId?{token:`modules/${manifest.id}/wolf.webp`}:null});
  stop.push(off);
  expect(artwork(c).texture).toMatch(/wolf\.webp$/);
  off();expect(artwork(c)).toEqual(original);
});
