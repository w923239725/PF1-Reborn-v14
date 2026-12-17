import {expect, it, vi} from "vitest";
import {derive, emptyBag} from "../src/character/rules";
import {stature} from "../src/character/stature";
import {catalogById, packItem} from "../src/content/catalog";
import {emptyDefense} from "../src/defense/model";
import {evaluate} from "../src/forms/catalog";
import {creature, formData, icon} from "../src/forms/contract";
import {formLoadout, summonStats} from "../src/forms/mechanics";
import samples from "../src/forms/samples.json";
import {shapeFor} from "../src/forms/shapes";
import {changeForm} from "../src/core/forms";
import {LabError} from "../src/lab/settlement";
import {defaultLoadout, loadout} from "../src/rules/loadout";

const rows = new Map(samples.creatures.map(raw => {
  const row = creature.parse(raw);
  return [row.contentId, row];
}));
const dog = rows.get("dog");
const wolf = rows.get("wolf");
const aurochs = rows.get("aurochs");
const earth = rows.get("small-earth-elemental");
const fixture = (base, {name, category, ...fields}) =>
  creature.parse({...base, ...fields, name, category, img: icon(category)});
const build = {version: 1, race: "human", flexible: "wis",
  scores: {str: 14, dex: 12, con: 12, int: 12, wis: 12, cha: 12},
  steps: Array.from({length: 8}, () => ({job: "druid", die: 5, ranks: {}, choice: "", variants: [], feats: []}))};
const equip = id => ({...packItem(catalogById.get(id)).system, equipped: true});
const plant = fixture(wolf, {name: "Plant Form", category: "plant"});

it("keeps the two Core summoning lists independent", () => {
  expect(rows.size).toBe(samples.creatures.length);
  expect([...rows.values()].map(({contentId, monster, ally}) => [contentId, monster, ally])).toEqual([
    ["dog", 1, 1], ["wolf", 2, 2], ["aurochs", 3, 3], ["giant-crab", undefined, 3],
    ["lemure", 2, undefined], ["small-earth-elemental", 2, 2]
  ]);
  expect([dog.template, wolf.template, aurochs.template]).toEqual([true, true, true]);
  expect(rows.get("lemure")).toMatchObject({subtypes: ["evil", "lawful"], attacks: [{number: 2, faces: 4}]});
  expect(rows.get("giant-crab")).toMatchObject({aquatic: true, speed: 30});
});

it("uses druid levels and Beast Shape size modifiers, not summon tiers or monster scores", () => {
  expect(shapeFor(dog, "wild", 3)).toBeUndefined();
  expect(formData.parse(shapeFor(dog, "wild", 4))).toEqual({
    str: 0, dex: 2, con: 0, armor: 1, speed: 40, shape:"long", senses: ["low-light vision", "scent"],
    attacks: [{name: "bite", count: 1, faces: 4, type: "piercing", number: 1, secondary: false}], meld: true
  });
  expect(shapeFor(wolf, "beast", 1)).toMatchObject({str: 2, dex: 0, armor: 2, speed: 50});
  expect(shapeFor(aurochs, "beast", 1)).toBeUndefined();
  expect(shapeFor(aurochs, "wild", 5)).toBeUndefined();
  expect(shapeFor(aurochs, "wild", 6)).toMatchObject({str: 4, dex: -2, armor: 4, attacks: aurochs.attacks});
});

it("grants only eligible senses and caps them without inflating a lesser range", () => {
  const bat = fixture(aurochs, {name: "Dire Bat", category: "animal", speed: 20,
    senses: ["blindsense 40 ft"], attacks: [{...dog.attacks[0], faces: 8}]});
  expect(shapeFor(bat, "beast", 2)).toMatchObject({speed: 20, senses: []});
  expect(shapeFor(bat, "beast", 3)?.senses).toEqual(["blindsense 30 ft"]);
  expect(shapeFor(bat, "beast", 4)?.senses).toEqual(["blindsense 40 ft"]);
  expect(shapeFor(bat, "wild", 20)?.senses).toEqual(["blindsense 30 ft"]);
});

it("does not make magical beasts eligible for the druid's Wild Shape", () => {
  const griffon = fixture(aurochs, {name: "Griffon", category: "magical-beast", speed: 30,
    senses: ["darkvision 60 ft", "low-light vision", "scent"],
    attacks: [wolf.attacks[0], {name: "talon", count: 1, faces: 6, type: "slashing", number: 2}]});
  expect(shapeFor(griffon, "beast", 3)).toBeUndefined();
  expect(shapeFor(griffon, "beast", 4)).toMatchObject({str: 6, dex: -2, con: 2, armor: 6});
  expect(shapeFor(griffon, "wild", 20)).toBeUndefined();
});

it("gates core elementals by size and druid level", () => {
  expect(shapeFor(earth, "wild", 5)).toBeUndefined();
  expect(shapeFor(earth, "wild", 6)).toEqual(shapeFor(earth, "elemental", 1));
  expect(shapeFor(earth, "elemental", 1)).toMatchObject({
    str: 2, armor: 4, speed: 20, senses: ["darkvision 60 ft"], attacks: earth.attacks, meld: true
  });
  expect(shapeFor(earth, "elemental", 2)).toEqual(shapeFor(earth,"elemental",1));
  const medium = fixture(earth, {name: "Medium Earth Elemental", category: "elemental", size: "medium",
    attacks: [{...earth.attacks[0], faces: 8}]});
  expect(shapeFor(medium, "wild", 7)).toBeUndefined();
  expect(shapeFor(medium, "wild", 8)).toMatchObject({str: 4, armor: 5, attacks: medium.attacks});
  expect(shapeFor({...earth, name: "Unverified Elemental"}, "elemental", 1)).toBeUndefined();
});

it.each([
  [2, "medium", {str: 4, dex: 0, con: 0, armor: 5}],
  [3, "large", {str: 6, dex: -2, con: 2, armor: 6}],
  [4, "huge", {str: 8, dex: -2, con: 4, armor: 6}]
])("scales direct Elemental Body rank %i by the chosen size, up to %s", (rank, size, mods) => {
  for (const candidate of ["small", "medium", "large", "huge"]) {
    const elemental = fixture(earth, {name: `${candidate} earth elemental`, category: "elemental", size: candidate});
    const form = shapeFor(elemental, "elemental", rank);
    if (candidate === size) expect(form, candidate).toMatchObject({...mods, attacks: elemental.attacks});
    else {
      const minimum=["small","medium","large","huge"].indexOf(candidate)+1;
      expect(form,candidate).toEqual(minimum>rank?undefined:shapeFor(elemental,"elemental",minimum));
    }
  }
});

it.each([8, 10, 12])("keeps the Small Elemental Body benefits in Wild Shape at level %i", level => {
  expect(shapeFor(earth, "wild", level)).toMatchObject({
    str: 2, dex: 0, con: 0, armor: 4, attacks: earth.attacks
  });
});

it("uses Alter Self I without gear meld and keeps Huge plants behind Plant Shape III", () => {
  const goblin = fixture(dog, {name: "Goblin", category: "humanoid", speed: 30,
    senses: ["darkvision 60 ft"], attacks: []});
  expect(shapeFor(goblin, "alter", 1)).toEqual({
    str: 0, dex: 2, con: 0, armor: 0, shape:"tall", speed: 30, senses: ["darkvision 60 ft"], attacks: [], meld: false
  });
  expect(shapeFor(goblin, "alter", 2)).toBeUndefined();
  const treant = fixture(aurochs, {name: "Treant", category: "plant", size: "huge", speed: 30,
    senses: ["low-light vision"], attacks: [{...earth.attacks[0], count: 2, number: 2}]});
  expect(shapeFor(treant, "wild", 11)).toBeUndefined();
  expect(shapeFor(treant, "wild", 12)).toMatchObject({str: 8, dex: -2, con: 4, armor: 6, meld: true});
  expect(shapeFor(treant, "plant", 4)).toBeUndefined();
});

it("suppresses Bracers of Armor but keeps a Ring of Protection while gear is melded", () => {
  const gear = ["gear-leather", "magic-bracers-of-armor-4", "magic-ring-of-protection-2"].map(equip);
  const bag = {...emptyBag(), gear};
  expect(derive(build, bag)).toMatchObject({worn: {armor: 4, deflection: 2}, values: {ac: 17, touch: 13}});
  const form = shapeFor(wolf, "beast", 1);
  expect(form?.meld).toBe(true);
  expect(derive(build, {...bag, form})).toMatchObject({
    worn: {armor: 0, deflection: 2}, enc: {armor: 0}, values: {ac: 15, touch: 13}
  });
});

it.each([[0, 14], [2, 14], [4, 16]])("uses the higher CON enhancement in a Medium plant form with belt +%i", (belt, con) => {
  const gear = belt ? [equip(`magic-belt-of-mighty-constitution-${belt}`)] : [];
  const form = shapeFor(plant, "plant", 1);
  expect(form?.con).toBe(2);
  expect(derive(build, {...emptyBag(), gear, form}).score.con).toBe(con);
});

it("gives a landless plant form a 5-foot land speed", () => {
  expect(shapeFor({...plant, speed: 0}, "plant", 1)?.speed).toBe(5);
});

it("uses the spell's attack and sense profile for verified chromatic or metallic dragons", () => {
  const dragon = fixture(aurochs, {name: "Young Red Dragon", category: "dragon",
    senses: ["dragon senses", "smoke vision"], subtypes: ["fire"]});
  expect(shapeFor(dragon, "dragon", 1)).toBeUndefined();
  expect(shapeFor({...dragon, name: "Unverified Dragon"}, "dragon", 2)).toBeUndefined();
  const form = formData.parse(shapeFor(dragon, "dragon", 2));
  expect(form).toMatchObject({str: 6, dex: 0, con: 4, armor: 6, speed: 40, meld: true, senses: ["darkvision 60 ft"]});
  expect(form.attacks.map(({name, count, faces, number, secondary}) => [name, count, faces, number, secondary]))
    .toEqual([["bite", 2, 6, 1, false], ["claw", 1, 8, 2, false], ["wing", 1, 6, 2, true], ["tail slap", 1, 8, 1, true]]);
  expect(shapeFor(dragon, "dragon", 4)).toBeUndefined();
});

it("uses the selected dragon size for ability changes and dice within the cast tier", () => {
  const medium = fixture(wolf, {name: "Young Copper Dragon", category: "dragon"});
  const large = fixture(aurochs, {name: "Young Red Dragon", category: "dragon"});
  const huge = fixture(aurochs, {name: "Adult Red Dragon", category: "dragon", size: "huge"});
  expect(shapeFor(medium, "dragon", 2)).toMatchObject({str:4,con:2,armor:4});
  expect(shapeFor(huge, "dragon", 2)).toBeUndefined();
  expect(shapeFor(medium, "dragon", 3)).toEqual(shapeFor(medium,"dragon",1));
  expect(shapeFor(large, "dragon", 3)).toEqual(shapeFor(large,"dragon",2));
  const form = shapeFor(huge, "dragon", 3);
  expect(form).toMatchObject({str: 10, dex: 0, con: 8, armor: 8});
  expect(form.attacks.map(({name, count, faces}) => [name, count, faces]))
    .toEqual([["bite", 2, 8], ["claw", 2, 6], ["wing", 1, 8], ["tail slap", 2, 6]]);
});

it("uses the Large aurochs form's 5-foot reach instead of the caster's tall stature", () => {
  const mechanics = shapeFor(aurochs, "wild", 6);
  expect(mechanics).toBeDefined();
  const actor = {uuid: "Actor.druid", items: [], system: {
    build, stature: {base: "medium", shape: "tall"},
    activePolymorph: {source: "wild:aurochs", name: aurochs.name, size: aurochs.size, mechanics}
  }};
  expect(stature(actor).current).toMatchObject({name: "large", reach: 5});
});

it.each([["tiny", 5], ["diminutive", 3]])("uses Dexterity for a %s summon's CMB", (size, cmb) => {
  expect(summonStats({...dog, size, bab: 3, str: 6, dex: 18}, false).attack.cmb).toBe(cmb);
});

const summonWithDR = (dr, hd = 5) => creature.parse({...dog, hd, defenseArray: {...emptyDefense, dr}});
function summonPreview(c, template, lang = "en") {
  vi.stubGlobal("game", {i18n: {lang}});
  try {
    return evaluate(c, {mode: "monster", tier: c.monster, book: "wizard"},
      {alignment: "n"}, {template, augment: false, water: false});
  } finally {vi.unstubAllGlobals();}
}

it.each([["celestial", "evil"], ["fiendish", "good"]])(
  "P16.8A-M5 merges 16 duplicate DR entries before adding the %s template",
  (template, bypass) => {
    const dr = Array.from({length: 16}, (_, i) => ({amount: i + 1, requires: ["magic"], match: "any"}));
    const c = summonWithDR(dr);
    const stats = summonStats(c, false, template);
    expect(summonPreview(c, template).reason).toBeUndefined();
    expect(stats.defenseArray.dr).toHaveLength(2);
    expect(stats.defenseArray.dr).toEqual(expect.arrayContaining([
      expect.objectContaining({amount: 16, requires: ["magic"]}),
      expect.objectContaining({amount: 5, requires: [bypass]})
    ]));
    expect(c.defenseArray.dr).toEqual(dr);
  }
);

it.each([["celestial", "evil", 7, 10], ["fiendish", "good", 12, 12]])(
  "P16.8A-M5 merges equivalent %s DR predicates without merging distinct equal-value predicates",
  (template, bypass, native, strongest) => {
    const row = (amount, match, ...requires) => ({amount, match, requires});
    const first = row(2, "any", bypass);
    const dr = [first, row(native, "all", bypass), row(3, "any", "silver", "magic"),
      row(8, "any", "magic", "silver"), row(8, "all", "silver", "magic"),
      row(8, "any", "coldIron", "magic"), ...Array(10).fill(first)];
    const c = summonWithDR(dr, 11);
    const stats = summonStats(c, false, template);
    const merged = stats.defenseArray.dr.map(r => ({...r, requires: [...r.requires].sort()}));
    expect(merged).toHaveLength(4);
    expect(merged).toEqual(expect.arrayContaining([
      expect.objectContaining({amount: strongest, requires: [bypass]}),
      row(8, "any", "magic", "silver"), row(8, "all", "magic", "silver"),
      row(8, "any", "coldIron", "magic")
    ]));
    expect(c.defenseArray.dr).toEqual(dr);
  }
);

it.each([["celestial", "evil"], ["fiendish", "good"]])(
  "P16.8A-M5 requires manual adjudication only when a %s summon would have 17 distinct DR predicates",
  (template, bypass) => {
    const keys = ["magic", "silver", "coldIron", "adamantine", "lawful", "chaotic", "slashing", "piercing"];
    const dr = [...keys.map(k => [k]), ...keys.map(k => [k, "bludgeoning"])]
      .map(requires => ({amount: 6, requires, match: "all"}));
    const c = summonWithDR(dr);
    expect(summonPreview(c, template).reason).toMatch(/16 distinct DR.*manual/i);
    expect(summonPreview(c, template, "cn").reason).toMatch(/伤害减免超过 16 种.*手裁/u);
    const summon = () => summonStats(c, false, template);
    expect(summon).toThrow(LabError);
    expect(summon).toThrow(/^Manual$/);
    expect(c.defenseArray.dr).toEqual(dr);
    expect(summonStats(c, false).defenseArray.dr).toEqual(dr);

    const fitting = [{...dr[0], requires: [bypass]}, ...dr.slice(1)];
    const eligible = summonWithDR(fitting);
    expect(summonPreview(eligible, template).reason).toBeUndefined();
    expect(summonStats(eligible, false, template).defenseArray.dr).toEqual(fitting);
  }
);

it("blocks a new over-capacity form but can still prepare and restore a legacy one", async () => {
  const humanoid = fixture(wolf, {name: "Lizardfolk", category: "humanoid", attacks: [dog.attacks[0]]});
  const form = shapeFor(humanoid, "alter", 1);
  expect(form).toMatchObject({meld: false, attacks: [{name: "bite"}]});
  const profiles = Array.from({length: 20}, (_, i) => ({
    id: `weapon${String(i).padStart(10, "0")}`, name: `Weapon ${i + 1}`,
    style: "main", ability: "str", count: 1, faces: 6, type: "slashing", flat: 0, bonus: 0,
    threshold: 20, multiplier: 2, reach: 5, minimum: 5, range: 0, enhancement: 0, tags: [], parts: []
  }));
  const full = loadout.parse({...defaultLoadout, active: profiles[0].id, profiles});
  const withRoom = {...full, profiles: full.profiles.slice(0, -1)};
  const kept = loadout.parse(formLoadout(withRoom, form, 0, full.active));
  expect(kept.active).toBe(full.active);
  expect(kept.profiles.slice(0, -1)).toEqual(withRoom.profiles);
  expect(kept.profiles.at(-1)).toMatchObject({name: "bite", style: "natural"});
  const overflow = () => formLoadout(full, form, 0, full.active);
  expect(overflow).toThrow(LabError);
  expect(overflow).toThrow(/^Blocked$/);
  vi.stubGlobal("foundry",{abstract:{TypeDataModel:class{}},data:{fields:{}}});
  vi.stubGlobal("game",{i18n:{lang:"en"}});
  try {
    const {CreatureData}=await import("../src/models");
    const raw={build,loadout:full,activePolymorph:{source:"alter:legacy",size:"medium",mechanics:form},
      wallet:emptyBag().wallet,extensions:{pools:{}},spellSlots:{},hp:{value:10},attack:{},damage:{},
      battle:{reach:5,minimum:5},defenses:{},magic:{bow:false,enhancement:0}};
    const actor={items:[],getFlag:()=>undefined};
    for (const active of [raw.activePolymorph,null]) {
      actor.system=structuredClone({...raw,activePolymorph:active});
      CreatureData.prototype.prepareDerivedData.call({parent:actor,_source:raw});
      expect(actor.system.loadout).toEqual(full);
    }
  } finally {vi.unstubAllGlobals();}
});

it("fails closed on summon modes, unsupported mobility, and invalid tiers without mutating data", () => {
  expect(shapeFor(dog, "monster", 1)).toBeUndefined();
  expect(shapeFor(dog, "ally", 1)).toBeUndefined();
  expect(shapeFor({...dog, aquatic: true}, "beast", 1)).toBeUndefined();
  expect(shapeFor({...dog, speed: 0}, "beast", 1)).toBeUndefined();
  for (const tier of [0, 1.5, 5, NaN]) expect(shapeFor(dog, "beast", tier)).toBeUndefined();
  const form = shapeFor(dog, "beast", 1);
  form.attacks[0].faces = 12;
  form.senses.length = 0;
  expect(shapeFor(dog, "beast", 1)).toMatchObject({senses: ["low-light vision", "scent"], attacks: [{faces: 4}]});
});

it("uses the world actor's backup and only rejects duplicate projections in the active scene",async()=>{
  const gm={id:"gm",role:4,isGM:true,active:true};
  const flags={},aFlags={},a={id:"hero",uuid:"Actor.hero",type:"character",img:"icons/hero.svg",
    system:{activePolymorph:null},getFlag:(_,k)=>aFlags[k]};
  const scene={id:"battle",name:"North Gate",tokens:new Map()},town={id:"town",name:"Town",tokens:new Map()};
  const t={id:"body",parent:scene,actor:a,actorId:a.id,actorLink:true,width:1,height:1,texture:{src:"icons/token.svg"},getFlag:(_,k)=>flags[k]};
  const copy={...t,id:"town-body",parent:town,texture:{...t.texture}};
  scene.tokens.set(t.id,t);town.tokens.set(copy.id,copy);
  scene.tokens[Symbol.iterator]=scene.tokens.values;town.tokens[Symbol.iterator]=town.tokens.values;
  const form={source:"gm",size:"large",name:"Aurochs",texture:"icons/horns.svg"};
  const apply=(patch,bag)=>{
    for (const [k,v] of Object.entries(patch)) {
      const leaf=k.split(".").at(-1).slice(2);
      if (k.startsWith("flags.pf1-reborn.==")) bag[leaf]=v;
      if (k.startsWith("flags.pf1-reborn.-=")) delete bag[leaf];
    }
  };
  a.update=vi.fn(async patch=>{
    a.img=patch.img;a.system.activePolymorph=patch["system.==activePolymorph"];apply(patch,aFlags);return a;
  });
  t.update=vi.fn(async patch=>{
    if ("width" in patch) {t.width=patch.width;t.height=patch.height;t.texture.src=patch["texture.src"];}
    apply(patch,flags);return t;
  });
  vi.stubGlobal("CONST",{USER_ROLES:{GAMEMASTER:4}});
  vi.stubGlobal("game",{user:gm,users:new Map([[gm.id,gm]]),combats:[],settings:{get:()=>gm.id},i18n:{lang:"en"},socket:{connected:true},
    actors:new Map([[a.id,a]]),scenes:Object.assign(new Map([[scene.id,scene],[town.id,town]]),{active:scene})});
  try {
    scene.tokens.set("extra",{...t,id:"extra"});
    await expect(changeForm(t,form)).rejects.toThrow("North Gate");
    expect(t.update).not.toHaveBeenCalled();expect(a.update).not.toHaveBeenCalled();
    scene.tokens.delete("extra");
    await changeForm(t,form);
    expect(aFlags.formBackup).toMatchObject({scene:scene.id,token:t.id,form});
    expect(t.width).toBe(2);expect(copy).toMatchObject({width:1,texture:{src:"icons/token.svg"}});
    delete flags.polymorph;
    await changeForm(t,null);
    expect(t).toMatchObject({width:1,texture:{src:"icons/token.svg"}});
    expect(a.system.activePolymorph).toBeNull();expect(aFlags).toEqual({});
  } finally {vi.unstubAllGlobals();}
});
