import { expect, it } from "vitest";
import { binding, definitions } from "../src/spells/schema";
import { available, slot, spendSlot } from "../src/spells/books";
import { pilot } from "../src/spells/pilot";
import { byId } from "../src/spells/catalog";
import { resolveSpell, speed, stacked } from "../src/spells/engine";

const spells = definitions(pilot);
const get = id => spells.find(s => s.id === id);
const input = {
  cl: 7, dc: 17, caster: "a", subject: "b", allied: true, hp: 8, max: 12, undead: false, sr: 0,
  save: 7, touch: 12, attack: 3, penetration: 10, saveDie: 10, attackDie: 9,
  amount: 21, partial: 5, energy: "fire", resist: 5, immune: false, missileImmune: false, favored: 2
};
const resolve = (id, overrides = {}) => resolveSpell(get(id), { ...input, ...overrides });

it("binds the same cure to different spell levels and refuses an unrelated book", () => {
  const cure = get("cure-light-wounds");
  expect(binding(cure, "cleric").level).toBe(1);
  expect(binding(cure, "ranger").level).toBe(2);
  expect(() => binding(cure, "wizard")).toThrow();
  expect(binding(get("fireball"), "wizard")).toEqual({ book: "wizard", level: 3 });
  expect(resolve(cure.id).healing).toBe(4);
  expect(resolve(cure.id, { undead: true, amount: 9 }).damage).toEqual([{ type: "positive", amount: 4 }]);
});

it("applies SR, save, mitigation and negation in order", () => {
  expect(resolve("fireball", { sr: 18 }).damage).toEqual([]);
  expect(resolve("fireball").damage).toEqual([{ type: "fire", amount: 5 }]);
  expect(resolve("slow").grant).toBeUndefined();
  expect(resolve("slow", { saveDie: 1 }).grant.rounds).toBe(7);
});
it("adds targeted damage before the save, not to healing or negative levels",()=>{
  const cast=(id,overrides={})=>resolveSpell(byId.get(id),{...input,hp:100,max:200,attackDamage:8,...overrides});
  expect(cast("heal",{undead:true}).damage).toEqual([{type:"positive",amount:39}]);
  expect(cast("heal").healing).toBe(70);
  expect(cast("enervation",{amount:2}).damage).toEqual([{type:"drain",amount:10}]);
  expect(cast("disintegrate").damage).toEqual([{type:"untyped",amount:13}]);
});

it("tracks independent buff sources without summing the same bonus", () => {
  const bless = resolve("bless").grant;
  const haste = resolve("haste").grant;
  expect(stacked([...bless.bonuses, ...bless.bonuses, ...haste.bonuses], "attack")).toBe(2);
  expect(resolve("resist-energy").grant.bonuses[0]).toMatchObject({ value: 20, energy: "fire" });
  const resistance = resolve("resist-energy").grant.bonuses;
  expect(stacked(resistance, "resist", { energy: "cold" })).toBe(0);
  expect(stacked(resistance, "resist", { energy: "fire" })).toBe(20);
  expect(speed(20, haste.bonuses)).toBe(40);
  expect(speed(30, resolve("slow", { saveDie: 1 }).grant.bonuses)).toBe(15);
  const dodge = { source: "other", type: "dodge", stat: "ac", value: 2 };
  expect(stacked([...haste.bonuses, dodge, dodge], "ac")).toBe(3);
  expect(stacked([...bless.bonuses, { source: "hero", type: "morale", stat: "save", value: 2 }], ["save","fearSave"])).toBe(2);
});

it("never writes damage or mechanics for assisted, reference or subjective cards", () => {
  expect(spells).toHaveLength(12);
  for (const s of spells.filter(s => s.tier !== "L1")) {
    const result = resolve(s.id);
    expect(result.damage).toEqual([]);
    expect(result.healing).toBe(0);
    expect(result.grant?.bonuses ?? []).toEqual([]);
  }
});

it("limits prepared copies, shares spontaneous slots, refuses replay and reverses only the matching cast", () => {
  const debit = { id: "one", book: "wizard", spell: "haste", level: 3 };
  const prepared = slot(2, ["haste", "slow"], "wizard", 3);
  const used = spendSlot(prepared, debit);
  expect(() => spendSlot(used, { ...debit, id: "two" })).toThrow();
  expect(available(used, "wizard", get("slow"))).toBe(1);
  expect(spendSlot(used, debit, true)).toEqual(prepared);
  const spontaneous = spendSlot(slot(2, [], "sorcerer", 3), { ...debit, book: "sorcerer" });
  expect(available(spontaneous, "sorcerer", get("slow"))).toBe(1);
  expect(() => spendSlot(spontaneous, { ...debit, book: "sorcerer" })).toThrow();
  const cantrip = slot(1, ["detect-magic"], "wizard", 0);
  const zero = { ...debit, spell: "detect-magic", level: 0 };
  const fired = spendSlot(cantrip, zero);
  expect(available(fired, "wizard", get(zero.spell))).toBe(Infinity);
  expect(() => spendSlot(fired, zero)).toThrow();
  expect(spendSlot(fired, zero, true)).toEqual(cantrip);
});
