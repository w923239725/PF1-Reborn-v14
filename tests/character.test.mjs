import { describe, expect, it } from "vitest";
import { advance, allowance, derive, emptyBag, featureChain, load, mod, Prerequisite } from "../src/character/rules";
import { touchModifier } from "../src/spells/profile";
import { protectedPath } from "../src/character/actor";
import { casting, dailyReset, deriveBooks, storedSlot, validateList } from "../src/character/daily";
import { companionHP, wolf } from "../src/character/companion";
import { due } from "../src/character/lifecycle";
import { available, spendSlot } from "../src/spells/books";
import { byId } from "../src/spells/catalog";
import { sizeStats } from "../src/rules/size";

const base = {version:1,race:"human",flexible:"wis",scores:{str:10,dex:14,con:14,int:12,wis:16,cha:12},steps:[]};
const level = (job,other={}) => ({job,die:5,choice:"",ranks:{},variants:[],feats:[],...other});
const first = advance(base,level("druid",{die:8,choice:"animal",variants:["menhir"],
  feats:["improvedInitiative","dodge"],ranks:{perception:1,stealth:1}}));
const second = advance(first,level("druid",{ranks:{perception:1}}));
const third = advance(second,level("sorcerer",{die:4,feats:["ironWill"]}));

describe("level choices and derived totals",()=>{
  it("matches the Druid 2 / Sorcerer 1 native fixture without changing its source",()=>{
    const before = JSON.stringify(third);
    const d = derive(third);
    expect(d.score).toEqual({...base.scores,wis:18});
    expect(d.values).toEqual({hp:23,bab:1,attack:1,cmb:1,cmd:14,initiative:6,ac:13,touch:13,
      flat:10,flatTouch:10,speed:30,fort:5,ref:2,will:11});
    expect(d.ranks.find(s=>s.id==="perception")).toMatchObject({classSkill:true,rank:2,total:9});
    expect(d.ranks.find(s=>s.id==="stealth")).toMatchObject({classSkill:false,rank:1,total:3});
    expect(d.features).toEqual(["spiritSense","placeMagic","animal"]);
    expect(d.companion).toBe(2);
    expect(derive(third,emptyBag(),{ac:27,bab:6}).values).toMatchObject({ac:27,attack:6,cmb:6,cmd:19});
    expect(JSON.stringify(third)).toBe(before);
  });
  it("retains negative Dex in flat AC and applies ancestry, size and Con changes",()=>{
    const b = advance({...base,race:"gnome",scores:{...base.scores,dex:9}},level("fighter",{die:10}));
    expect(mod(9)).toBe(-1);
    expect(derive(b).values).toMatchObject({hp:13,ac:10,flat:10,attack:1,cmb:-1,cmd:8,speed:20});
    const four = advance({...third,scores:{...third.scores,con:15}},level("druid",{boost:"con"}));
    expect(derive(four).values.hp).toBe(34);
  });
  it("validates replacement conflicts, bonuses, rank caps, feature and feat dependencies",()=>{
    expect(()=>featureChain(1,["menhir","natureFang"])).toThrow("conflict");
    expect(featureChain(4,["natureFang"])).not.toContain("wildShape");
    expect(()=>advance(first,level("druid",{ranks:{perception:2}}))).toThrow("ranks");
    expect(()=>advance(first,level("druid",{feats:["ironWill"]}))).toThrow("feats");
    const rogue = advance(base,level("rogue",{die:8}));
    expect(()=>advance(rogue,level("rogue",{choice:"majorMagic"}))).toThrow(Prerequisite);
    const r2 = advance(rogue,level("rogue",{choice:"minorMagic"}));
    const r3 = advance(r2,level("rogue"));
    expect(advance(r3,level("rogue",{boost:"dex",choice:"majorMagic"})).steps).toHaveLength(4);
  });
  it("keeps exceptions in exactly one level and refuses an empty reason",()=>{
    const invalid = level("druid",{feats:["powerAttack"]});
    expect(()=>advance(second,invalid)).toThrow(Prerequisite);
    expect(()=>advance(second,invalid,{gm:"gm",reason:"  "})).toThrow(Prerequisite);
    const approved = advance(second,invalid,{gm:"gm",reason:"story"});
    expect(approved.steps.at(-1).exception).toMatchObject({gm:"gm",reason:"story"});
    expect(approved.steps.slice(0,-1)).toEqual(second.steps);
    expect(invalid).not.toHaveProperty("exception");
  });
});

it("counts all four coins by weight and combines armor, shield and load by the worse restriction",()=>{
  const armor = {quantity:1,weight:32,kind:"armor",defense:4,dexCap:2,penalty:2,carried:true,equipped:true};
  const bag = {gear:[armor],wallet:{pp:1,gp:2,sp:3,cp:44}};
  const mediumSize=sizeStats(4);
  expect(load(10,mediumSize,bag)).toMatchObject({category:"light",weight:33,money:1274,limits:[33,66,100]});
  bag.wallet.cp++;
  const medium = derive(third,bag);
  expect(medium.enc).toMatchObject({category:"medium",cap:2,penalty:3});
  expect(medium.values).toMatchObject({ac:17,flat:14,touch:13,speed:20});
  expect(medium.ranks.find(s=>s.id==="stealth").total).toBe(0);
  bag.gear.push({...armor,kind:"shield",weight:35,defense:1,dexCap:-1,penalty:1});
  expect(derive(third,bag).values).toMatchObject({ac:17,flat:15,touch:12,speed:20});
  expect(load(10,mediumSize,bag)).toMatchObject({category:"heavy",cap:1,penalty:6});
  bag.gear.push({...armor,kind:"gear",equipped:false,weight:40});
  expect(derive(third,bag).values.speed).toBe(0);
  bag.gear[2].carried=false;
  expect(load(10,mediumSize,bag).category).toBe("heavy");
  expect(load(30,mediumSize,bag).limits).toEqual([532,1064,1600]);
});

it("derives slots by individual class and applies ability bonuses only to unlocked levels",()=>{
  const d = derive(third);
  expect(casting(d,"druid",1)).toMatchObject({cl:2,capacity:3,dc:15});
  expect(casting(d,"sorcerer",1)).toMatchObject({cl:1,capacity:4,dc:12,limit:2});
  expect(casting(d,"druid",2).capacity).toBe(0);
  expect(casting(d,"druid",0).capacity).toBe(4);
  expect(casting({...d,levels:{...d.levels,ranger:4}},"ranger",1)).toMatchObject({cl:1,capacity:1});
  expect(casting({...d,levels:{...d.levels,ranger:3}},"ranger",1).unlocked).toBe(false);
  expect(casting({...d,mods:{...d.mods,wis:5},score:{...d.score,wis:20}},"druid",1).capacity).toBe(4);
  expect(casting(derive(third,{...emptyBag(),boosts:{wis:4}}),"druid",1)).toMatchObject({dc:17,capacity:3});
  expect(casting(derive({...third,scores:{...base.scores,cha:10}}),"sorcerer",1).unlocked).toBe(false);
});

it("enforces wizard book membership, known limits and actual spontaneous expenditure",()=>{
  expect(()=>validateList("wizard",1,2,-1,[],["magic-missile"])).toThrow();
  expect(()=>validateList("sorcerer",1,4,2,["grease","magic-missile","shield"],[])).toThrow();
  expect(()=>validateList("druid",1,3,-1,[],["magic-missile"])).toThrow();
  const stored = {"sorcerer-1":{known:["magic-missile"],spent:[],prepared:[]}};
  const books = deriveBooks(derive(third),stored);
  const row = books["sorcerer-1"];
  expect(available(row,"sorcerer",byId.get("grease"))).toBe(0);
  const debit = {book:"sorcerer",level:1,spell:"magic-missile",id:"e"};
  expect(()=>spendSlot(row,{...debit,spell:"grease"})).toThrow();
  const spent = spendSlot(row,debit);
  expect(available(spent,"sorcerer",byId.get("magic-missile"))).toBe(3);
  expect(storedSlot(spendSlot(spent,debit,true))).toEqual(stored["sorcerer-1"]);
  expect(stored["sorcerer-1"].spent).toEqual([]);
});

it("adds a distinct restricted spell without allowing an extra ordinary preparation",()=>{
  const d = derive(advance(base,level("cleric",{die:8})));
  const daily = casting(d,"cleric",1);
  expect(daily).toMatchObject({capacity:2,restricted:true});
  const book = {prepared:["cure-light-wounds","cure-light-wounds"],known:[],spent:[],special:"bless"};
  const row = deriveBooks(d,{"cleric-1":book})["cleric-1"];
  expect(available(row,"cleric",byId.get("bless"))).toBe(1);
  expect(available(row,"cleric",byId.get("cure-light-wounds"))).toBe(2);
  const debit = {book:"cleric",level:1,spell:"bless",id:"domain"};
  const used = spendSlot(row,debit);
  expect(available(used,"cleric",byId.get("bless"))).toBe(0);
  expect(storedSlot(spendSlot(used,debit,true))).toEqual(book);
  expect(()=>deriveBooks(d,{"cleric-1":{...book,prepared:[...book.prepared,"bless"]}})).toThrow("spellList");
  expect(casting(d,"cleric",0).restricted).toBe(false);
  const wizard = derive(advance(base,level("wizard",{die:6,choice:"object",specialist:true})));
  expect(()=>deriveBooks(wizard,{"wizard-1":{known:[],prepared:[],special:"shield"}})).toThrow("spellList");
});

it("keeps an extension track independent and never treats midnight as a second rest",()=>{
  const ext = {tracks:{test:3},pools:{test:{max:4,spent:2,refresh:"rest"},manual:{max:5,spent:4,refresh:"manual"}}};
  const books = {"druid-1":{capacity:3,prepared:["cure-light-wounds"],spent:[{id:"x",spell:"cure-light-wounds"}]}};
  const d = derive(third);
  const result = dailyReset(259199,null,18,d,books,ext);
  expect(result.hp).toBe(21);
  expect(result.slots["druid-1"]).toMatchObject({prepared:["cure-light-wounds"],spent:[]});
  expect(result.pools.test.spent).toBe(0);
  expect(result.pools.manual.spent).toBe(4);
  expect(d.level).toBe(3);
  expect(ext.tracks.test).toBe(3);
  expect(ext.pools.test.spent).toBe(2);
  expect(()=>dailyReset(259201,result.time,21,d,books,ext)).toThrow("tooSoon");
  expect(()=>dailyReset(60,result.time,21,d,books,ext)).toThrow("tooSoon");
  expect(dailyReset(result.time+86400,result.time,21,d,books,ext).hp).toBe(23);
});

it("scales a bonded wolf and separates summon rounds from world time",()=>{
  const fixed={values:{hp:37},reason:"Approved block",gm:"GM"};
  expect([6,7].map(rank=>companionHP(rank,fixed))).toEqual([37,37]);
  expect(companionHP(7,{...fixed,values:{},adjustments:{hp:3}})).toBe(wolf(7).values.hp+3);
  expect(wolf(1)).toMatchObject({hd:2,values:{hp:13,bab:1,ac:14}});
  expect(wolf(2)).toMatchObject({hd:3,values:{hp:19,bab:2}});
  expect(wolf(7)).toMatchObject({hd:6,large:1,score:{str:24,dex:15,con:19}});
  expect(wolf(20).hd).toBe(16);
  const c = {started:true,turns:[{id:"first"},{id:"caster"}],round:2,turn:0};
  const round = {expiry:{mode:"rounds",round:2,turn:1,anchor:"caster"}};
  const seconds = {expiry:{mode:"seconds",time:60}};
  expect(due(round,99999,c)).toBe(false);
  c.turn=1;
  expect(due(round,0,c)).toBe(true);
  expect(due(seconds,59,c)).toBe(false);
  expect(due(seconds,60,c)).toBe(true);
  c.turns[1].id="replacement";
  c.turn=0;
  expect(due(round,60,c)).toBe(false);
  c.turn=1;
  expect(due(round,60,c)).toBe(true);
  expect([wolf(8).strikes,wolf(9).strikes]).toEqual([1,2]);
});

it("can advance a rogue to 20 with ten distinct talents even without qualifying for magic",()=>{
  const choices = ["fastStealth","surpriseAttack","resiliency","bleedingAttack","slowReactions",
    "finesseRogue","ledgeWalker","quickDisable","standUp","trapSpotter"];
  let b = {...base,scores:{...base.scores,int:8}};
  for(let i=1;i<=20;i++) b=advance(b,level("rogue",{die:i===1?8:5,
    choice:i%2===0?choices[i/2-1]:"",...(i%4===0 && {boost:"dex"})}));
  expect(derive(b).features).toEqual(choices);
  expect(derive(b).values.bab).toBe(15);
  expect(derive(b,emptyBag(),{bab:99}).strikes).toBe(4);
});

it("checks same-level feats independently of order and applies retroactive INT ranks once",()=>{
  let fighter = advance({...base,scores:{...base.scores,str:14,int:11}},level("fighter",{
    die:10,feats:["cleave","powerAttack"]}));
  fighter=advance(advance(fighter,level("fighter")),level("fighter"));
  expect(allowance(fighter,"fighter","int")).toBe(7);
  const four=advance(fighter,level("fighter",{boost:"int",ranks:{swim:4,climb:3}}));
  expect(allowance(four,"fighter")).toBe(4);
  expect(()=>advance(fighter,level("fighter",{boost:"int",ranks:{swim:4,climb:4}}))).toThrow("ranks");
});

it("uses spell range rather than equipped attack type for spell touch attacks",()=>{
  const actor={system:{build:third,wallet:emptyBag().wallet,magic:{bow:false,enhancement:3},
    attack:{base:4,morale:0,markedMorale:0}},items:[],getFlag:()=>null};
  expect(touchModifier(actor,{uuid:"x"},[],true)).toBe(3);
  actor.system.magic.bow=true;
  actor.system.attack.base=6;
  expect(touchModifier(actor,{uuid:"x"},[],false)).toBe(1);
});

it("applies fast movement before slowdown and suppresses it only under heavy armor or load",()=>{
  const b=advance(base,level("barbarian",{die:12}));
  const bag=emptyBag();
  expect(derive(b,bag).values.speed).toBe(40);
  bag.wallet.cp=2000;
  expect(derive(b,bag).values.speed).toBe(30);
  bag.gear.push({kind:"armor",quantity:1,defense:3,weight:5,dexCap:3,penalty:2,equipped:true,carried:true,restrictive:true});
  expect(derive(b,bag).values.speed).toBe(30);
  bag.gear[0].heavy=true;
  expect(derive(b,bag).values.speed).toBe(20);
  bag.wallet.cp=5000;
  expect(derive(b,bag).enc.cap).toBe(0);
});

it("keeps advancement, daily and override fields GM-only across update forms",()=>{
  for(const path of ["system.build.steps","system.==secret","==system.hp.value","-=system","delta.==system",
    "==delta.system.hp","delta.system.-=bond","system.spellSlots","system.lastRest","system.==rulings",
    "==flags","==flags.other","delta.==flags.other","flags.-=pf1-reborn","flags.==pf1-reborn","delta.flags.-=pf1-reborn",
    "flags.pf1-reborn.-=techniqueUses","system.==sizeChange","system.enabled","system.contentId"]) {
    expect(protectedPath(path)).toBe(true);
  }
  for(const path of ["system.hp.value","delta.system.hp.temp","system.hp.max","system.==woundOverride","system.woundMod"]) {
    expect(protectedPath(path)).toBe(true);
  }
  for(const path of ["name","x","system.damage.count"]) {
    expect(protectedPath(path)).toBe(false);
  }
});
