import {afterEach,expect,it,vi} from "vitest";
import {catalog,catalogById,packItem,validateContent} from "../src/content/catalog";
import {contentSource} from "../src/content/source";
import {aboveWorn,canEquip,wornBonuses} from "../src/content/crb2/gear";
import {searchCatalog} from "../src/content/search";
import {derive,emptyBag,rankBudget} from "../src/character/rules";
import {character} from "../src/character/actor";
import {initRules} from "../src/character/editor";
import {provided,registerRuleProvider} from "../src/providers";
import {casting} from "../src/character/daily";
import {defenseModifier} from "../src/spells/profile";
import {saveBonus} from "../src/spells/effects";
import {speed} from "../src/spells/engine";
import {body,sizeStats} from "../src/rules/size";
import {checkEquipment,checkPublicData} from "../tools/validate-content.mjs";

afterEach(()=>vi.unstubAllGlobals());
const lookup=id=>catalogById.get(id);
const equip=id=>({...packItem(lookup(id)).system,equipped:true});
const build={version:1,race:"human",flexible:"int",scores:{str:14,dex:18,con:12,int:14,wis:12,cha:10},
  steps:Array.from({length:5},()=>({job:"wizard",die:4,variants:[],choice:"",feats:[],ranks:{}}))};
const hero=(...ids)=>derive(build,{...emptyBag(),gear:ids.map(equip)});
const ring=n=>`magic-ring-of-protection-${n}`;
const cloak=n=>`magic-cloak-of-resistance-${n}`;
const amulet=n=>`magic-amulet-of-natural-armor-${n}`;
const belt=n=>`magic-belt-of-giant-strength-${n}`;

it("pins all four legacy document keys and checks the complete AoN rosters even for a same-size substitution",()=>{
  checkEquipment(catalog);
  const changed=structuredClone(catalog);
  const row=changed.find(e=>e.contentId==="gear-club");
  row.docId="DifferentDoc0001";
  expect(()=>checkEquipment(changed)).toThrow("legacy");
  row.docId="GearClub00000001";
  row.source=lookup("weapon-longsword").source;
  expect(()=>checkEquipment(changed)).toThrow("roster");
  expect(()=>checkPublicData({source:"https://aonprd.com/EquipmentMiscDisplay.aspx?ItemName=%43heliax"})).toThrow("Private");
});
it("retains medium damage alternatives, combined types, independent ends, increments and whole packs",()=>{
  expect(lookup("weapon-dagger").weapon).toMatchObject({types:["P","S"],combine:"or",threshold:19,range:10});
  expect(lookup("weapon-morningstar").weapon).toMatchObject({types:["B","P"],combine:"and"});
  expect(lookup("weapon-gnome-hooked-hammer").weapon).toMatchObject({count:1,faces:8,multiplier:3,
    second:{count:1,faces:6,multiplier:4,types:["P"]}});
  expect(lookup("weapon-crossbow-bolts")).toMatchObject({bundle:10,price:100,weight:1,weapon:{count:0,multiplier:0}});
  expect(lookup("weapon-net").weapon).toMatchObject({range:0,maximumRange:10});
  expect(lookup("weapon-spiked-armor")).toMatchObject({weight:0,price:0,refs:["accessory-armor-spikes"]});
});
it("counts kit uses as one purchased pack, and uses the original goods table for variant units",()=>{
  const kit=lookup("supply-healers-kit");
  expect(kit.bundle).toBe(10);
  const goods=[packItem(kit).system,packItem(lookup("gear-backpack")).system,
    {...packItem(lookup("supply-trail-rations")).system,quantity:3}];
  expect(goods.reduce((n,g)=>n+g.price*g.quantity,0)).toBe(5350);
  expect(derive(build,{...emptyBag(),gear:goods}).enc.weight).toBe(6);
  expect(lookup("supply-shovel-common")).toMatchObject({price:200,weight:8});
  expect(lookup("supply-soap")).toMatchObject({price:50,weight:1});
});
it.each([
  ["gear-backpack","fractional cp",r=>r.price=1.5],
  ["gear-club","negative weight",r=>r.weight=-1],
  ["weapon-dagger","unknown physical type",r=>r.weapon.types=["X"]],
  ["weapon-dagger","inconsistent operator",r=>r.weapon.combine="single"],
  ["weapon-longsword","invalid critical",r=>r.weapon.threshold=17],
  ["weapon-longsword","invalid die",r=>r.weapon.faces=7],
  ["weapon-longsword","zero multiplier on damage",r=>r.weapon.multiplier=0],
  ["weapon-gnome-hooked-hammer","missing second end",r=>delete r.weapon.second],
  ["weapon-arrows","no pack count",r=>delete r.bundle],
  ["armor-full-plate","excess defense",r=>r.defense=10],
  ["shield-tower","positive penalty magnitude required",r=>r.penalty=-1],
  ["gear-leather","invalid Dex cap",r=>r.dexCap=-2],
  ["armor-breastplate","impossible speed",r=>r.armor.speed20=20],
  ["armor-breastplate","invalid failure chance",r=>r.armor.failure=110],
  ["shield-buckler","wrong subtype",r=>r.subtype="armor"],
  [ring(1),"invalid modifier type",r=>r.magic.effects[0].type="luck"],
  [cloak(2),"scripted modifier",r=>r.magic.effects[0].script="no"],
  [belt(2),"wrong slot",r=>r.magic.slot="ring"]
])("rejects %s: %s", (id,_,change)=>{
  const raw=structuredClone(contentSource);
  change(raw.entries.find(e=>e.contentId===id));
  expect(()=>validateContent(raw)).toThrow();
});
it("keeps armor, shield, load and magic armor typed, including touch and flat defenses",()=>{
  const a=hero("armor-chainmail","shield-heavy-steel");
  expect(a.enc).toMatchObject({weight:55,category:"light",cap:2,penalty:7,armor:6,shield:2});
  expect(hero("armor-chainmail","shield-heavy-steel","weapon-longsword").enc).toMatchObject({weight:59,category:"medium"});
  expect(hero("armor-chainmail","shield-heavy-steel","weapon-longsword",belt(4)).enc.category).toBe("light");
  expect(a.values).toMatchObject({ac:20,touch:12,flat:18,flatTouch:10,speed:20});
  const b=hero("armor-chainmail","shield-heavy-steel","magic-bracers-of-armor-7",ring(1),ring(3),amulet(2));
  expect(b.values).toMatchObject({ac:26,touch:15,flat:24,flatTouch:13,cmd:a.values.cmd+3});
  expect(hero("gear-leather","magic-bracers-of-armor-1").enc.armor).toBe(2);
});
it("uses the largest matching bonus, keeps unrelated types and never mutates the base character or temporary list",()=>{
  const before=structuredClone(build),d=hero(ring(3),amulet(2),cloak(2),cloak(1),"magic-boots-of-striding-and-springing");
  const b=hero();
  expect([d.values.fort-b.values.fort,d.values.will-b.values.will,d.values.ref-b.values.ref]).toEqual([2,2,2]);
  const list=[["ac","deflection",2],["ac","naturalEnhancement",4],["ac","dodge",1],
    ["save","resistance",3],["save","morale",2],["speed","enhancement",30]].map(([stat,type,value])=>({stat,type,value,source:type}));
  const copy=structuredClone(list),delta=aboveWorn(list,d);
  const actor={system:{magic:{armor:0,shield:0}}};
  expect(d.values.ac+defenseModifier(delta,actor,false,false)).toBe(b.values.ac+3+4+1);
  expect(d.values.touch+defenseModifier(delta,actor,true,false)).toBe(b.values.touch+3+1);
  expect(d.values.will+saveBonus(delta,"will")).toBe(b.values.will+5);
  expect(speed(d.values.speed,delta)).toBe(60);
  expect(list).toEqual(copy);
  expect(build).toEqual(before);
});
it("uses one speed enhancement before load, including the monk bonus and the unenhanced haste ceiling",()=>{
  const boots="magic-boots-of-striding-and-springing";
  function move(race,job,bonus,...ids) {
    const d=derive({...build,race,steps:build.steps.map(s=>({...s,job}))},{...emptyBag(),gear:ids.map(equip)});
    return speed(d.values.speed,aboveWorn([{stat:"speed",type:"enhancement",value:bonus,source:"test"}],d));
  }
  expect(move("human","monk",0,boots)).toBe(40);
  expect(move("human","monk",30,boots)).toBe(60);
  expect(move("halfling","fighter",30,boots)).toBe(40);
  expect(move("human","fighter",30,boots,"armor-chainmail")).toBe(40);
  expect(move("halfling","fighter",10,"armor-chainmail")).toBe(20);
  expect(move("halfling","fighter",10,boots,"armor-chainmail")).toBe(20);
});
it("does not trigger armored providers for bracers alone",()=>{
  const user={id:"gm",isGM:true,active:true};
  vi.stubGlobal("game",{user,users:new Map([[user.id,user]]),socket:{connected:true},settings:{get:()=>user.id}});
  const a={system:{build,magic:{armor:4},wallet:emptyBag().wallet},items:[{type:"gear",system:equip("magic-bracers-of-armor-4")}]};
  const remove=registerRuleProvider("test:armored",{modifiers:[{when:"armored",stat:"attack",type:"luck",value:1}]});
  try {
    expect(provided(a)).toEqual([]);
    a.items.push({type:"gear",system:equip("gear-leather")});
    expect(provided(a)).toMatchObject([{value:1}]);
  } finally {remove()}
});
it("checks new equipped gear and disallows replacing or reserving it outside the ledger",()=>{
  const hooks={},user={id:"gm",isGM:true};
  vi.stubGlobal("game",{user,settings:{get:()=>user.id,register(){}},i18n:{localize:k=>k}});
  vi.stubGlobal("Hooks",{on:(key,fn)=>hooks[key]=fn});
  vi.stubGlobal("foundry",{utils:{flattenObject:o=>o}});
  vi.stubGlobal("ui",{notifications:{warn:vi.fn()}});
  initRules();
  const parent={items:[{type:"gear",id:"one",system:equip(cloak(1))}]};
  const item={type:"gear",id:"other",system:equip(cloak(2)),parent};
  expect(hooks.preCreateItem(item)).toBe(false);
  item.system.equipped=false;
  expect(hooks.preCreateItem(item)).toBeUndefined();
  for (const patch of [{"system.equipped":true},{"system.equipped":1},{"system.equipped":"true"},{"system.==equipped":true},{"system.reserved":"bad"},
    {"==system.equipped":true},{"system.-=contentId":null}]) expect(hooks.preUpdateItem(item,patch,{})).toBe(false);
  expect(hooks.preUpdateItem(item,{"==system.quantity":0},{rebornLedger:true})).toBe(false);
  item.system.reserved="job";
  expect(hooks.preCreateItem(item)).toBe(false);
});
it("uses sort then id for overfilled slots, invalidating derived data when priority changes",()=>{
  const gear=(id,sort,key)=>({type:"gear",id,sort,system:equip(key)});
  const items=[gear("b",1,belt(6)),gear("a",1,"magic-belt-of-incredible-dexterity-2"),
    gear("x",2,ring(5)),gear("y",0,ring(1)),gear("z",1,ring(2))];
  const a={items,system:{build,magic:{},wallet:emptyBag().wallet}};
  expect(character(a).worn).toMatchObject({str:0,dex:2,deflection:2});
  items[0].sort=0;
  items[3].system.equipped=false;
  expect(character(a).worn).toMatchObject({str:6,dex:0,deflection:5});
  expect(wornBonuses([{...equip(belt(6)),sort:5},{...equip(belt(2)),sort:1}]).str).toBe(2);
});
it("applies actual biped size to capacity after strength and ignores effective-only size",()=>{
  const limits=(...changes)=>derive(build,{...emptyBag(),body:body("medium","tall",changes)}).enc.limits;
  expect(limits({kind:"actual",person:true,steps:1})).toEqual([152,306,460]);
  expect(limits({kind:"actual",person:true,steps:-1})).toEqual([32.25,64.5,97.5]);
  expect(limits({kind:"effective",filter:"all",steps:2})).toEqual([58,116,175]);
  expect(Array.from({length:9},(_,i)=>limits({kind:"actual",steps:sizeStats(i).index-4})[2]))
    .toEqual([21.875,43.75,87.5,131.25,175,350,700,1400,2800]);
});
it("distinguishes the armor attachment and links shield profiles to compatible stock",()=>{
  expect(lookup("weapon-spiked-armor").cn.name).not.toBe(lookup("accessory-armor-spikes").cn.name);
  for (const size of ["heavy","light"]) for (const spiked of [true,false]) {
    expect(lookup(`weapon-${spiked?"spiked-":""}${size}-shield`).refs).toEqual([
      `shield-${size}-wooden`,`shield-${size}-steel`,...(spiked?["accessory-shield-spikes"]:[])]);
  }
});
it("allows fractional pounds at cent precision but rejects finer units and swapped effect targets",()=>{
  const rows=structuredClone(catalog);
  const good=rows.find(r=>r.contentId==="gear-backpack");
  good.weight=0.29;
  checkEquipment(rows);
  good.weight=0.291;
  expect(()=>checkEquipment(rows)).toThrow("weight");
  good.weight=0.29;
  rows.find(r=>r.contentId===belt(2)).magic.effects[0].target="dex";
  expect(()=>checkEquipment(rows)).toThrow("target");
});
it("does not advertise the armor defaults of world supplies",async()=>{
  const row=packItem(lookup("gear-backpack"));
  vi.stubGlobal("game",{user:{},ready:true,actors:[],items:[{...row,visible:true,testUserPermission:()=>true}],
    settings:{get:()=>undefined},i18n:{lang:"cn"}});
  const [hit]=await searchCatalog("",{source:"world",subtype:"gear"});
  expect(hit.price).toBe(200);
  for (const key of ["defense","dexCap","penalty"]) expect(hit).not.toHaveProperty(key);
});
it("reports an upgraded world item rather than the base item's price and AC",async()=>{
  const row=packItem(lookup("armor-breastplate"));
  Object.assign(row.system,{price:135000,defense:7,penalty:3});
  vi.stubGlobal("game",{user:{},ready:true,actors:[],items:[{...row,visible:true,testUserPermission:()=>true}],
    settings:{get:()=>undefined},i18n:{lang:"cn"}});
  expect(await searchCatalog("",{source:"world",subtype:"armor"})).toMatchObject([
    {price:135000,defense:7,penalty:3,description:expect.stringMatching(/^原型说明：/)}]);
});
it("refreshes derived values on a same-weight equipment swap and never trusts unregistered or reserved effects",()=>{
  const item={type:"gear",system:equip(belt(2))};
  const a={items:[item],system:{build,magic:{},wallet:emptyBag().wallet}};
  const d=character(a);
  expect(d.score.str).toBe(16);
  item.system.contentId=belt(6);
  expect(character(a).score.str).toBe(20);
  expect(character(a).values.cmb).toBe(d.values.cmb+2);
  for(const off of [{equipped:false},{carried:false},{quantity:0},{reserved:"job"},
    {contentId:"unmapped",magic:{effects:[{target:"str",value:99}]}}]) {
    item.system={...equip(belt(6)),...off};
    expect(character(a).score.str).toBe(14);
  }
  expect(wornBonuses([equip(belt(6)),equip(belt(2))]).str).toBe(6);
});
it("updates all six scores and dependent defenses, casting and HP without granting free skill ranks",()=>{
  const d=hero("magic-belt-of-physical-perfection-4","magic-headband-of-mental-superiority-4");
  const base=hero();
  for(const k of Object.keys(d.score))expect(d.score[k]-base.score[k]).toBe(4);
  expect(d.values.hp-base.values.hp).toBe(10);
  expect(d.values.initiative-base.values.initiative).toBe(2);
  expect(casting(d,"wizard",1).dc-casting(base,"wizard",1).dc).toBe(2);
  expect(rankBudget(d,true)).toBe(rankBudget(base,true));
});
it("reserves one wearable per slot and two rings, not one slot for every magic item",()=>{
  const a={items:[{id:"one",type:"gear",system:equip(ring(1))},{id:"belt",type:"gear",system:equip(belt(2))}]};
  expect(canEquip(a,"two",equip(ring(2)))).toBe(true);
  expect(canEquip(a,"cape",equip(cloak(3)))).toBe(true);
  expect(canEquip(a,"other",equip(belt(4)))).toBe(false);
  a.items.push({id:"two",type:"gear",system:equip(ring(2))});
  expect(canEquip(a,"third",equip(ring(4)))).toBe(false);
  expect(canEquip(a,"bag",equip("gear-backpack"))).toBe(false);
});
it("filters by gear subtype before limiting, returning frozen detached mechanical data",async()=>{
  const rows=["gear-backpack","gear-leather",ring(2)].map(id=>packItem(lookup(id)));
  const p={documentName:"Item",visible:true,collection:"pf1-reborn.content",
    testUserPermission:()=>true,getIndex:async()=>rows};
  vi.stubGlobal("game",{user:{},ready:true,packs:Object.assign([p],{get:()=>p}),
    settings:{get:()=>undefined},i18n:{lang:"cn"}});
  const filter={source:"pack",type:"gear",subtype:"magic",limit:1};
  const hits=await searchCatalog("",filter);
  expect(hits).toMatchObject([{price:800000,weight:0,subtype:"magic",contentId:ring(2)}]);
  expect(Object.isFrozen(hits[0].magic.effects[0])).toBe(true);
  expect(hits[0].magic).not.toBe(lookup(ring(2)).magic);
  await expect(searchCatalog("",{...filter,type:"feat"})).rejects.toThrow("Invalid");
  p.visible=false;
  expect(await searchCatalog("",filter)).toEqual([]);
});
