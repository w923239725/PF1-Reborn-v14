import {expect, it} from "vitest";
import {creature, formData, icon} from "../src/forms/contract";
import samples from "../src/forms/samples.json";
import {shapeFor} from "../src/forms/shapes";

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
    str: 0, dex: 2, con: 0, armor: 1, speed: 40, senses: ["low-light vision", "scent"],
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

it("gates core elementals by size and uses the cast's rank for the granted benefits", () => {
  expect(shapeFor(earth, "wild", 5)).toBeUndefined();
  expect(shapeFor(earth, "wild", 6)).toEqual(shapeFor(earth, "elemental", 1));
  expect(shapeFor(earth, "elemental", 1)).toMatchObject({
    str: 2, armor: 4, speed: 20, senses: ["darkvision 60 ft"], attacks: earth.attacks, meld: true
  });
  expect(shapeFor(earth, "elemental", 2)).toMatchObject({str: 4, armor: 5});
  const medium = fixture(earth, {name: "Medium Earth Elemental", category: "elemental", size: "medium",
    attacks: [{...earth.attacks[0], faces: 8}]});
  expect(shapeFor(medium, "wild", 7)).toBeUndefined();
  expect(shapeFor(medium, "wild", 8)).toMatchObject({str: 4, armor: 5, attacks: medium.attacks});
  expect(shapeFor({...earth, name: "Unverified Elemental"}, "elemental", 1)).toBeUndefined();
});

it("uses Alter Self I without gear meld and keeps Huge plants behind Plant Shape III", () => {
  const goblin = fixture(dog, {name: "Goblin", category: "humanoid", speed: 30,
    senses: ["darkvision 60 ft"], attacks: []});
  expect(shapeFor(goblin, "alter", 1)).toEqual({
    str: 0, dex: 2, con: 0, armor: 0, speed: 30, senses: ["darkvision 60 ft"], attacks: [], meld: false
  });
  expect(shapeFor(goblin, "alter", 2)).toBeUndefined();
  const treant = fixture(aurochs, {name: "Treant", category: "plant", size: "huge", speed: 30,
    senses: ["low-light vision"], attacks: [{...earth.attacks[0], count: 2, number: 2}]});
  expect(shapeFor(treant, "wild", 11)).toBeUndefined();
  expect(shapeFor(treant, "wild", 12)).toMatchObject({str: 8, dex: -2, con: 4, armor: 6, meld: true});
  expect(shapeFor(treant, "plant", 4)).toBeUndefined();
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
