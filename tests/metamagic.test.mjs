import {afterEach, expect, it, vi} from "vitest";
import {available, slot, spendSlot} from "../src/spells/books";
import {byId} from "../src/spells/catalog";
import {configure} from "../src/spells/configure";
import {metaAvailable, metaChoices, planSpell, variableTotal} from "../src/spells/metamagic";
import {reservation, updateSlot} from "../src/spells/resources";
import {casting, dailyReset, deriveBooks, storedSlot} from "../src/character/daily";

const fireball = byId.get("fireball");
const cure = byId.get("cure-light-wounds");
const longstrider = byId.get("longstrider");
const guidance = byId.get("guidance");
const prayer = byId.get("prayer");
const empowered = ["empower"];

afterEach(() => vi.unstubAllGlobals());

it("plans each feat and supported combinations at the original spell level without mutation", () => {
  const selected = Object.freeze(["quicken","extend"]);
  const original = JSON.stringify(longstrider);
  expect(planSpell(longstrider,"druid",3,selected)).toEqual({
    meta:["extend","quicken"],base:1,level:6,action:"swift",duration:3600
  });
  expect(planSpell(longstrider,"ranger",2,["extend"])).toMatchObject({
    base:1,level:2,action:"standard",duration:2400
  });
  expect(planSpell(cure,"ranger",4,empowered)).toMatchObject({base:2,level:4,action:"standard",duration:0});
  expect(planSpell(fireball,"wizard",10,["maximize"])).toMatchObject({base:3,level:6,action:"standard"});
  expect(planSpell(fireball,"sorcerer",10,["maximize","empower"])).toEqual({
    meta:["empower","maximize"],base:3,level:8,action:"full",duration:0
  });
  expect(planSpell(fireball,"sorcerer",10,["quicken","empower"])).toMatchObject({base:3,level:9,action:"swift"});
  expect(selected).toEqual(["quicken","extend"]);
  expect(JSON.stringify(longstrider)).toBe(original);
});

it("empowers the complete ordinary total, including the bonus, and adds only half when also maximized", () => {
  // Cure light wounds at CL 3: an ordinary roll of 4+3 and a maximum of 8+3.
  expect(variableTotal(7,11,empowered)).toBe(10);
  expect(variableTotal(7,11,["maximize"])).toBe(11);
  expect(variableTotal(7,11,["maximize","empower"])).toBe(14);
  expect(variableTotal(7,11,["quicken"])).toBe(7);
});

it.each([
  [fireball,"wizard",[]],
  [fireball,"wizard",["empower","empower"]],
  [fireball,"wizard",["heighten"]],
  [fireball,"wizard",["extend"]],
  [fireball,"wizard",["maximize","quicken"]],
  [longstrider,"druid",["maximize"]],
  [byId.get("detect-magic"),"druid",["extend"]],
  [byId.get("enervation"),"wizard",["maximize"]],
  [byId.get("magic-missile"),"wizard",["empower"]]
])("rejects an unsupported plan for $0.id", (spell,book,meta) => {
  expect(() => planSpell(spell,book,10,meta)).toThrow(RangeError);
  expect(metaAvailable({},book,spell,meta)).toBe(0);
});

it("shares ordinary preparation capacity while protecting the restricted slot and exact receipts", () => {
  const preparation = {spell:cure.id,meta:empowered};
  const book = "cleric", level = 3, key = `${book}-${level}`;
  expect(() => slot(1,[prayer.id],book,level,[preparation])).toThrow(RangeError);
  const original = {...slot(2,[prayer.id],book,level,[preparation]),special:prayer.id};
  const meta = {id:"empowered",book,level,...preparation};
  const normal = {id:"restricted",book,level,spell:prayer.id};
  const first = spendSlot(original,normal);
  const used = spendSlot(first,meta);
  expect(used.spent).toEqual([{id:normal.id,spell:prayer.id},{id:meta.id,...preparation}]);
  expect(available(used,book,prayer)).toBe(1);
  expect(metaChoices({[key]:used},book,cure)).toEqual([]);
  expect(() => spendSlot(used,{...meta,id:"another"})).toThrow(RangeError);
  expect(() => spendSlot(used,{...meta,meta:undefined},true)).toThrow(RangeError);
  expect(spendSlot(used,meta,true)).toEqual(first);
  expect(spendSlot(spendSlot(used,normal,true),meta,true)).toEqual(original);
  expect(metaChoices({[key]:first},book,cure)).toEqual([empowered]);
  const restrictedOnly = {...slot(0,[],book,level),special:prayer.id};
  expect(metaAvailable({[key]:restrictedOnly},book,cure,empowered)).toBe(0);
});

it("requires a spontaneous spell known at its base ring but spends only the shared high ring", () => {
  const book = "sorcerer";
  const base = {id:"plain",book,level:3,spell:fireball.id};
  const low = spendSlot({...slot(1,[],book,3),known:[fireball.id]},base);
  const high = {...slot(1,[],book,5),known:["baleful-polymorph"]};
  const books = {"sorcerer-3":low,"sorcerer-5":high,"sorcerer-9":slot(1,[],book,9)};
  const debit = {...base,id:"meta",level:5,meta:empowered};
  expect(available(low,book,fireball)).toBe(0);
  expect(metaChoices(books,book,fireball)).toEqual([["empower"],["empower","quicken"]]);
  expect(metaAvailable({"sorcerer-5":high},book,fireball,empowered)).toBe(0);
  expect(metaAvailable({...books,"sorcerer-3":{...low,known:[]}},book,fireball,empowered)).toBe(0);
  expect(() => spendSlot(high,debit)).toThrow(RangeError);
  const used = spendSlot(high,debit,false,books);
  expect(available(used,book,byId.get("baleful-polymorph"))).toBe(0);
  expect(metaChoices({...books,"sorcerer-5":used},book,fireball)).toEqual([["empower","quicken"]]);
  expect(spendSlot(used,debit,true)).toEqual(high);
});

it("retains wizard metamagic preparation through derivation and rest, separately from ordinary known spells", () => {
  const wizard = {levels:{wizard:13},level:13,score:{int:18},mods:{int:4},rules:[],features:["specialist"],values:{hp:30}};
  const book = "wizard", level = 5, key = `${book}-${level}`;
  const debit = {id:"empowered",book,spell:fireball.id,level,meta:empowered};
  const preparation = {spell:fireball.id,meta:empowered};
  const ordinary = "baleful-polymorph";
  const stored = {"wizard-3":{known:[fireball.id],prepared:[],spent:[]},
    [key]:{known:[ordinary],prepared:[ordinary],metamagic:[preparation],spent:[]}};
  const books = deriveBooks(wizard,stored);
  expect(casting(wizard,book,planSpell(fireball,book,13,empowered).base).dc).toBe(17);
  expect(metaAvailable(books,book,fireball,empowered)).toBe(1);
  const missing = deriveBooks(wizard,{...stored,"wizard-3":{...stored["wizard-3"],known:[]}});
  expect(metaAvailable(missing,book,fireball,empowered)).toBe(0);
  expect(storedSlot(missing[key]).metamagic).toEqual([preparation]);
  const used = spendSlot(books[key],debit,false,books);
  const roundTrip = deriveBooks(wizard,{...stored,[key]:storedSlot(used)});
  expect(roundTrip[key]).toEqual(used);
  expect(metaAvailable(roundTrip,book,fireball,empowered)).toBe(0);
  const reset = dailyReset(86400,null,17,wizard,roundTrip,{tracks:{},pools:{}}).slots;
  expect(metaAvailable(reset,book,fireball,empowered)).toBe(1);
  expect(available(reset[key],book,byId.get(ordinary))).toBe(1);
  expect(reset[key].metamagic).toEqual([preparation]);
  expect(roundTrip[key].spent).toHaveLength(1);
  expect(() => spendSlot(reset[key],debit,true)).toThrow(RangeError);
});

it("keeps ordinary cantrips unlimited, but elevated cantrips consume real slots", () => {
  const book = "druid", meta = ["extend"], spell = guidance.id;
  const low = slot(1,[spell],book,0);
  const high = slot(1,[],book,1,[{spell,meta}]);
  const debit = {id:"extended",book,level:1,spell,meta};
  expect(planSpell(guidance,book,3,meta)).toMatchObject({base:0,level:1,duration:20});
  expect(available(spendSlot(low,{...debit,level:0,meta:undefined}),book,guidance)).toBe(Infinity);
  expect(metaAvailable({"druid-1":high},book,guidance,meta)).toBe(1);
  expect(() => spendSlot(low,{...debit,level:0})).toThrow(RangeError);
  expect(metaAvailable({"druid-1":spendSlot(high,debit)},book,guidance,meta)).toBe(0);
});

it.each([false,true])("reservation and undo target only the elevated row (formal: %s)", async formal => {
  const book = "druid", level = 2, key = `${book}-${level}`, spell = longstrider.id, meta = ["extend"];
  const scene = {};
  const gm = {id:"gm",active:true,isGM:true};
  vi.stubGlobal("game",{user:gm,users:new Map([[gm.id,gm]]),settings:{get:() => gm.id},
    socket:{connected:true},scenes:{active:scene}});
  const low = slot(1,[spell],book,1);
  const high = slot(1,[],book,level,[{spell,meta}]);
  const books = {"druid-1":low,[key]:high};
  const actor = {uuid:"Actor.caster",system:{build:formal ? {} : null,spellSlots:books},update:vi.fn(async patch => {
    if (formal) books[key] = {...books[key],spent:patch[`system.spellSlots.${key}.spent`]};
    else books[key] = patch[`system.spellSlots.${key}`];
    return actor;
  })};
  const token = {actor,parent:scene,actorLink:true};
  const combat = {round:2,turn:0,turns:[{id:"caster",actor,token}]};
  const event = {id:"cast",source:"caster",clock:{round:2,turn:0},phase:"done",
    magic:{spell,owner:actor.uuid,debit:{id:"cast",book,level,spell,meta}}};
  expect(reservation(combat,event,false).key).toBe(key);
  await updateSlot(combat,event,false);
  expect(books["druid-1"]).toBe(low);
  expect(metaAvailable(books,book,longstrider,meta)).toBe(0);
  await updateSlot(combat,event,true);
  expect(books[key]).toEqual(high);
  expect(reservation(combat,{...event,magic:{...event.magic,item:{kind:"wand"}}},false)).toBeNull();
});

it("configures a visible elevated preparation without silently releasing a spent slot", async () => {
  const book = "druid", level = 2, key = `${book}-${level}`, spell = longstrider.id, meta = ["extend"];
  const gm = {id:"gm",active:true,isGM:true};
  const books = {[key]:slot(1,[],book,level)};
  const actor = {id:"caster",name:"Caster",isOwner:true,system:{spellSlots:books},update:vi.fn(async patch => {
    books[key] = patch[`system.spellSlots.${key}`];
    return actor;
  })};
  const confirm = vi.fn(async () => true);
  const input = vi.fn();
  vi.stubGlobal("foundry",{utils:{escapeHTML:s => s},applications:{api:{DialogV2:{input,confirm}}}});
  vi.stubGlobal("ui",{notifications:{info:vi.fn()}});
  vi.stubGlobal("game",{user:gm,users:new Map([[gm.id,gm]]),settings:{get:() => gm.id},combats:[],
    actors:new Map([[actor.id,actor]]),socket:{connected:true},i18n:{lang:"en",localize:k => k}});
  const edit = count => ({content}) => {
    expect(content).toContain("Metamagic preparation");
    const field = content.match(/Longstrider \(1 → 2\) · Extend\s+<input type="number" name="(meta\d+)"/)?.[1];
    expect(field).toBeDefined();
    return {...Object.fromEntries([...content.matchAll(/name="([^"]+)"[^>]*value="([^"]*)"/g)]
      .map(([,name,value]) => [name,value])),[field]:String(count)};
  };
  input.mockResolvedValueOnce({book,level}).mockImplementationOnce(edit(1));
  await configure(actor);
  expect(metaAvailable(books,book,longstrider,meta)).toBe(1);
  books[key] = spendSlot(books[key],{id:"cast",book,level,spell,meta});
  const spent = books[key];
  input.mockResolvedValueOnce({book,level}).mockImplementationOnce(edit(0));
  await configure(actor);
  expect(books[key]).toBe(spent);
  expect(confirm).not.toHaveBeenCalled();
  expect(actor.update).toHaveBeenCalledTimes(1);
});
