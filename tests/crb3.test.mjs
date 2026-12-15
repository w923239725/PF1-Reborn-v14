import {afterEach,expect,it,vi} from "vitest";
import {catalog,catalogById,packItem} from "../src/content/catalog";
import {fragments,parseCoreSpells} from "../src/content/crb3";
import {previewLocales} from "../src/content/translator";
import {searchCatalog} from "../src/content/search";
import {search} from "../src/library";
import {allSpells,byId,spells} from "../src/spells/catalog";
import {baseline,classes,supplements} from "../src/spells/schema";
import {available,slot,spendSlot,spontaneous} from "../src/spells/books";
import {assistedFormula,resolveSpell,scale} from "../src/spells/engine";
import {deriveBooks} from "../src/character/daily";
import {derive} from "../src/character/rules";
import {checkPublicData,checkSpells} from "../tools/validate-content.mjs";

afterEach(()=>vi.unstubAllGlobals());
const core=allSpells.filter(s=>s.source.startsWith("CRB") || s.source.startsWith("https://"));
const counts={bard:164,cleric:236,druid:169,paladin:45,ranger:51,sorcerer:394,wizard:396};
it("keeps the 130 established keys and the full AoN CRB roster without duplicating ranked spells",()=>{
  checkSpells(catalog,allSpells);
  expect(core).toHaveLength(623);
  expect(core.flatMap(s=>s.bindings)).toHaveLength(1455);
  expect(allSpells).toHaveLength(656);
  expect(new Map(spells.map(({rule,...row})=>[row.id,row]))).toEqual(new Map(baseline.map(row=>[row.id,row])));
  expect(byId.get("enlarge-person").docId).toBe("SizeEnlarge00001");
  expect(byId.get("reduce-person").docId).toBe("SizeReduce000001");
  expect(supplements.flatMap(s=>s.bindings).some(b=>b.rank!==undefined)).toBe(false);
  expect(catalogById.get("summon-monster-3").source).toMatch(/Summon%20Monster%203$/);
  expect(byId.get("mages-lucubration").bindings).toEqual([{book:"wizard",level:6}]);
  expect(byId.get("mnemonic-enhancer").bindings).toEqual([{book:"wizard",level:4}]);
});
it.each(classes)("validates every new %s binding and can spend and restore each legal slot",book=>{
  expect(core.filter(s=>s.bindings.some(b=>b.book===book))).toHaveLength(counts[book]);
  const d=derive({version:1,race:"human",flexible:"int",scores:{str:12,dex:14,con:12,int:20,wis:20,cha:20},
    steps:Array.from({length:20},()=>({job:book,die:5,variants:[],choice:"",feats:[],ranks:{}}))});
  const levels=new Set();
  for (const spell of supplements) for (const b of spell.bindings.filter(b=>b.book===book)) {
    const {level}=b,id=spell.id,key=`${book}-${level}`;
    levels.add(level);
    const source={...slot(1,spontaneous(book)?[]:[id],book,level),known:[id]};
    const row=deriveBooks(d,{[key]:source})[key];
    const n=available(row,book,spell);
    expect(n).toBeGreaterThan(0);
    const debit={id:`cast-${id}`,spell:id,book,level};
    const used=spendSlot(row,debit);
    expect(available(used,book,spell)).toBe(level?n-1:Infinity);
    expect(()=>spendSlot(used,debit)).toThrow();
    expect(spendSlot(used,debit,true)).toEqual(row);
  }
  expect(Math.max(...levels)).toBe(book==="bard"?6:["paladin","ranger"].includes(book)?4:9);
});
it.each([
  ["duplicate id",r=>r[0].id=r[1].id],["duplicate document",r=>r[0].docId=r[1].docId],
  ["wrong book",r=>r[0].bindings[0].book="oracle"],["out of range",r=>r[0].bindings[0].level=10],
  ["duplicate binding",r=>r[0].bindings.push(r[0].bindings[0])],
  ["unearned rank",r=>r[0].bindings[0].rank=1],["source mismatch",r=>r[0].source=r[1].source],
  ["invalid tier",r=>r[0].tier="L5"],["missing aid",r=>delete r.find(s=>s.tier==="L2").rule.aid],
  ["executable roll",r=>r.find(s=>s.tier==="L2").rule.roll="1d20 + @actor.hp"],
  ["arbitrary scaling",r=>r.find(s=>s.id==="aid").rule.roll.bonus.script="unsafe"],
  ["numerical record",r=>r.find(s=>s.tier==="L3").rule.damage="fire"],
  ["manual script",r=>r.find(s=>s.tier==="L4").rule.script="no"],
  ["auto injection",r=>r.find(s=>s.tier==="L1").rule.dice={count:99,faces:20}],
  ["unapproved promotion",r=>Object.assign(r[0],{tier:"L1",rule:r.find(s=>s.tier==="L1").rule})]
])("blocks %s before projection",(_,mutate)=>{
  const rows=structuredClone(fragments);
  mutate(rows);
  expect(()=>parseCoreSpells(classes,rows)).toThrow();
});
it("rejects plausible but wrong levels, lost entries and encoded proprietary names",()=>{
  const rows=structuredClone(catalog);
  const hit=rows.find(s=>s.contentId==="lightning-bolt");
  hit.bindings.find(b=>b.book==="wizard").level=4;
  expect(()=>checkSpells(rows,allSpells)).toThrow(/AoN/);
  expect(()=>checkSpells(rows.filter(s=>s!==hit),allSpells)).toThrow();
  expect(()=>checkPublicData({source:"https://aonprd.com/SpellDisplay.aspx?ItemName=%53arenrae"})).toThrow("Private");
});

const resolve=(id,fields={})=>resolveSpell(byId.get(id),{caster:"a",subject:"b",cl:10,dc:15,hp:8,max:60,
  touch:13,sr:0,save:0,attack:6,saveDie:3,attackDie:12,penetration:10,amount:23,partial:0,resist:4,
  immune:false,allied:true,undead:false,energy:"fire",favored:0,...fields});
it.each([["burning-hands","fire",5,4],["lightning-bolt","electricity",10,6],["cone-of-cold","cold",15,6]])(
  "%s shares the rolled packet but resolves each target independently",(id,type,cap,faces)=>{
    const r=byId.get(id).rule;
    expect([scale(r.dice.count,20),r.dice.faces]).toEqual([cap,faces]);
    expect(resolve(id).damage).toEqual([{type,amount:19}]);
    expect(resolve(id,{saveDie:20}).damage).toEqual([{type,amount:7}]);
    expect(resolve(id,{immune:true}).damage[0].amount).toBe(0);
    expect(resolve(id,{sr:21}).resisted).toBe(true);
  });
it("checks ranged touch and distinguishes a no-SR cantrip from a cold ray",()=>{
  expect(resolve("acid-splash",{sr:99,amount:3,resist:0}).damage).toEqual([{type:"acid",amount:3}]);
  expect(resolve("ray-of-frost",{sr:99}).resisted).toBe(true);
  expect(resolve("ray-of-frost",{attackDie:1}).hit).toBe(false);
});
it("does not require melee contact for mass cures against undead; single cures still require it",()=>{
  const hostile={undead:true,touch:null,saveDie:20};
  expect(()=>resolve("cure-moderate-wounds",hostile)).toThrow("touch");
  expect(resolve("cure-moderate-wounds-mass",hostile).damage).toEqual([{type:"positive",amount:11}]);
  expect(resolve("cure-critical-wounds-mass",{hp:53}).healing).toBe(7);
  expect(resolve("heal-mass",hostile).damage).toEqual([{type:"positive",amount:7}]);
  expect(resolve("heal-mass",{cl:20,hp:1,max:400}).healing).toBe(200);
});
it.each([
  ["cure-moderate-wounds",2,10],["cure-serious-wounds",3,15],["cure-critical-wounds",4,20],
  ["cure-light-wounds-mass",1,25],["cure-moderate-wounds-mass",2,30],
  ["cure-serious-wounds-mass",3,35],["cure-critical-wounds-mass",4,40]
])("checks %s dice and CL ceiling without overhealing hiding errors",(id,count,cap)=>{
  const {dice}=byId.get(id).rule;
  expect([scale(dice.count,9),dice.faces]).toEqual([count,8]);
  expect(dice.bonus.cap).toBe(cap);
  for (const cl of [9,20]) {
    const amount=count*6+scale(dice.bonus,cl);
    expect(resolve(id,{cl,amount,hp:10,max:150}).healing).toBe(count*6+Math.min(cl,cap));
  }
});
it("expands every caster-level token in permitted assisted expressions",()=>{
  expect(assistedFormula("1d20 + @cl + @cl",7)).toBe("1d20 + 7 + 7");
});
it("distinguishes a placement from a hostile creature check or a willing buff",()=>{
  const delayed=["fire-trap","sepia-snake-sigil","spike-stones","teleportation-circle",
    ...supplements.filter(s=>s.id.startsWith("symbol-of-")).map(s=>s.id)];
  for (const id of delayed) {
    const r=byId.get(id).rule;
    expect([r.save,r.sr,r.roll],id).toEqual([undefined,undefined,undefined]);
  }
  for (const [id,save] of [["shout","fort"],["shout-greater","fort"],["dimensional-anchor",undefined],
    ["telekinetic-sphere","ref"],["harm","will"]]) {
    const r=byId.get(id).rule;
    expect([r.save,r.sr],id).toEqual([save,true]);
  }
  for (const id of ["eagles-splendor","foxs-cunning"]) for(const suffix of ["","-mass"])
    expect(byId.get(id+suffix).rule.sr).toBeUndefined();
});
it("links numeric and Roman summoning titles to the same spell in both searches and Babele",async()=>{
  const rows=allSpells.filter(s=>/^Summon (Monster|Nature's Ally) /.test(s.name));
  expect(rows).toHaveLength(18);
  const pack={collection:"pf1-reborn.spells",documentName:"Item",visible:true,testUserPermission:()=>true,
    getIndex:async()=>rows.map(s=>packItem(catalogById.get(s.id)))};
  vi.stubGlobal("game",{ready:true,user:{isGM:false},packs:Object.assign([pack],{get:()=>pack}),actors:[],items:[],
    i18n:{lang:"en",localize:k=>k},settings:{get:()=>undefined}});
  for(const s of rows) {
    const entry=catalogById.get(s.id),numeric=new URL(entry.source).searchParams.get("ItemName");
    expect((await searchCatalog(numeric,{source:"pack"})).map(r=>r.id)).toEqual([s.docId]);
    expect(await search(numeric)).toHaveLength(1);
    for(const originalName of [numeric,s.name]) {
      const result=previewLocales([{path:"spells.json",value:{entries:[{originalName,name:"試譯"}]}}],{},"ja",[entry]);
      expect(result.next.ja[s.id].name).toBe("試譯");
    }
  }
  expect((await searchCatalog("Summon Monster 3",{source:"pack",book:"wizard",level:3}))[0])
    .toMatchObject({id:"d62c915d1c67c4c6",contentId:"summon-monster-3",name:"Summon Monster III"});
});
it("keeps all three non-automatic tiers free of hidden damage or modifiers",()=>{
  for(const s of supplements.filter(x=>x.tier!=="L1")) {
    const out=resolve(s.id);
    expect([out.damage,out.healing,out.grant?.bonuses??[]]).toEqual([[],0,[]]);
  }
});
it.each([
  ["aid",15,"1d8 + 10"],["false-life",4,"1d10 + 4"],["ray-of-enfeeblement",11,"1d6 + 5"],
  ["flame-blade",7,"1d8 + 3"],["polar-ray",18,"18d6"],["vampiric-touch",9,"4d6"],
  ["regenerate",13,"4d8 + 13"],["inflict-light-wounds",9,"1d8 + 5"],
  ["inflict-moderate-wounds-mass",17,"2d8 + 17"],["knock",9,"1d20 + 9 + 10"]
])("previews the bounded primary roll for %s at CL %i", (id,cl,expected)=>{
  expect(assistedFormula(byId.get(id).rule.roll,cl)).toBe(expected);
});
it("shares the bilingual index without caching permissions or stale Babele names",async()=>{
  const pack={collection:"pf1-reborn.spells",documentName:"Item",visible:true,testUserPermission:()=>true,
    getIndex:async()=>allSpells.map(s=>packItem(catalogById.get(s.id)))};
  const cfg={contentLanguage:"ja",locales:{}};
  vi.stubGlobal("game",{ready:true,user:{isGM:false},packs:Object.assign([pack],{get:()=>pack}),actors:[],items:[],
    i18n:{lang:"en",localize:k=>k},settings:{get:(_,k)=>cfg[k]}});
  const q=(s,level=3)=>searchCatalog(s,{source:"pack",book:"wizard",level});
  expect(await q("闪电束")).toMatchObject([{contentId:"lightning-bolt"}]);
  expect(await search("Lightning Bolt","wizard",3)).toHaveLength(1);
  expect(await search("Lightning Bolt","wizard",2)).toEqual([]);
  expect(await search("","wizard",undefined,true)).toHaveLength(30);
  expect((await q("",0)).length).toBeGreaterThanOrEqual(20);
  cfg.locales=previewLocales([{path:"spells.json",value:{entries:{"Lightning Bolt":{name:"試験雷光"}}}}],{},"ja").next;
  expect(await q("試験雷光")).toMatchObject([{name:"試験雷光"}]);
  cfg.locales={};
  expect(await q("試験雷光")).toEqual([]);
  pack.visible=false;
  expect(await q("闪电束")).toEqual([]);
  expect(await search("Lightning Bolt","wizard",3)).toEqual([]);
});
it("never matches a stale original in an official pack index",async()=>{
  const e=catalogById.get("trait-metamagic-master");
  const pack={collection:"pf1-reborn.content",documentName:"Item",visible:true,testUserPermission:()=>true,
    getIndex:async()=>[{_id:e.docId,name:"Wayang Spellhunter",type:"trait"}]};
  vi.stubGlobal("game",{ready:true,user:{isGM:true},packs:Object.assign([pack],{get:()=>pack}),actors:[],items:[],
    i18n:{lang:"en",localize:k=>k},settings:{get:()=>undefined}});
  expect(await searchCatalog("Wayang",{source:"pack"})).toEqual([]);
  expect(await search("Wayang")).toEqual([]);
  expect(await search("Metamagic Master")).toHaveLength(1);
});
