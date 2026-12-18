import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { available, slot, spendSlot } from "../src/spells/books";
import { byId, spells } from "../src/spells/catalog";
import { supplements } from "../src/spells/schema";
import { resolveSpell, scale, stacked } from "../src/spells/engine";
import { binding } from "../src/spells/schema";

const books = ["bard", "cleric", "druid", "paladin", "ranger", "sorcerer", "wizard"];
const spontaneous = new Set(["bard", "sorcerer"]);
const approved = readFileSync(new URL("../docs/archive/m2-spell-candidates.md", import.meta.url), "utf8")
  .split(/\r?\n/)
  .filter(line => line.startsWith("| `"))
  .map(line => {
    const [slug, , , ...columns] = line.split("|").slice(1, -1).map(cell => cell.trim());
    const id = slug.slice(1, -1);
    return {
      id, tier: columns[8].slice(0, 2),
      bindings: books.flatMap((book, i) => {
        if (columns[i] === "-") return [];
        const [rank, level] = columns[i].split("/").map(Number);
        return [{ id, book, level, rank }];
      })
    };
  });

// Frozen legal bindings outside the ranked list; column letters identify the class.
const unranked = `
resist-energy s2 w2
detect-magic d0
protection-from-evil s1
wall-of-stone d6
heightened-awareness s1 w1
liberating-command c1 d1 s1 w1
sleet-storm s3
delay-poison b2 c2 d2
silent-image s1
burst-of-radiance s2 w2
true-seeing d7 s6
shadow-conjuration w4
break-enchantment c5 s5 w5
remove-curse b3 s4 w4
grace c2
gravity-bow s1 w1
fireball w3
heroism s3 w3
flame-strike c5
obscuring-mist c1 s1 w1
protection-from-energy c3 d3 s3 w3
greater-angelic-aspect c8 s8 w8
aspect-of-the-falcon d1
magic-missile w1
greater-magic-weapon c4 s3 w3
strong-jaw d4
shield-other c2
abundant-ammunition b1 c1 s1 w1
color-spray s1
feather-step b1 d1
create-pit w2
aqueous-orb s3 w3
endure-elements c1 d1 p1 s1 w1
vanish s1 w1
feather-fall s1 w1
pass-without-trace d1
shield w1
wind-wall c3 d3 s3 w3
enervation w4
plane-shift s7 w7
stone-call d2 s2 w2
archons-aura c3
stone-shape c3 s4 w4
confusion s4 w4
darkvision s2 w2
magic-circle-against-evil c3 s3 w3
contingency s6
ear-piercing-scream s1 w1
rope-trick s2
fickle-winds c5 d5 s5 w5
see-invisibility s2 w2
sirocco s6 w6
angelic-aspect c5 s5 w5
life-bubble c5 d4 s5 w5
summon-monster-3 b3 c3 s3
disintegrate w6
remove-paralysis c2
aspect-of-the-wolf d5
baleful-polymorph s5 w5
greater-heroism s6 w6
limited-wish w7
tree-stride d5
commune-with-nature d5
irresistible-dance s8 w8
shapechange s9 w9
`.trim().split("\n").flatMap(line => {
  const [id, ...entries] = line.split(" ");
  return entries.map(([code, level]) => ({ id, book: books["bcdprsw".indexOf(code)], level: Number(level) }));
});

const legalBindings = [...approved.flatMap(row => row.bindings), ...unranked];
const spell = id => {
  const result = byId.get(id);
  expect(result, id).toBeDefined();
  return result;
};

describe("frozen catalog", () => {
  it("exposes all 128 spell IDs and tiers through both catalog lookups", () => {
    expect(spells).toHaveLength(128);
    const added=new Set(supplements.map(s=>s.id));
    expect([...byId.keys()].filter(id=>!added.has(id) && !spells.some(s=>s.id===id)).sort()).toEqual(["enlarge-person","reduce-person"]);
    const publicIds = rows => rows.map(({ id, tier }) => `${id}:${tier}`).sort();
    expect(publicIds(spells)).toStrictEqual(publicIds(approved));
    for (const { id, tier } of approved) expect(spell(id)).toMatchObject({ id, tier });
    for (const [tier, count] of [["L1", 33], ["L2", 62], ["L3", 19], ["L4", 14]]) {
      expect(spells.filter(row => row.tier === tier)).toHaveLength(count);
    }
  });

  it("has 339 legal bindings and 210 ranked seats, with ranks 1–30 for each class", () => {
    const actual = spells.flatMap(({ id, bindings }) => bindings.map(b => ({ id, ...b })));
    expect(actual).toHaveLength(339);
    expect(legalBindings).toHaveLength(339);
    expect(new Set(actual.map(({ id, book }) => `${id}:${book}`)).size).toBe(339);
    const ranked = actual.filter(b => b.rank !== undefined);
    expect(ranked).toHaveLength(210);
    for (const book of books) {
      const ranks = ranked.filter(b => b.book === book).map(b => b.rank).sort((a, b) => a - b);
      expect(ranks).toStrictEqual(Array.from({ length: 30 }, (_, i) => i + 1));
    }
  });
});

describe("class bindings and debits", () => {
  it.each(legalBindings)("$id: $book level $level can spend and restore exactly once per cast", ({ id, ...expected }) => {
    const { book, level } = expected;
    const row = spell(id);
    expect(binding(row, book)).toStrictEqual(expected);

    const open = slot(1, spontaneous.has(book) ? [] : [id], book, level);
    const debit = { id: "cast-1", book, spell: id, level };
    const next = { ...debit, id: "cast-2" };
    const capacity = level === 0 ? Infinity : 1;
    expect(available(open, book, row)).toBe(capacity);
    const used = spendSlot(open, debit);
    expect(available(used, book, row)).toBe(level === 0 ? Infinity : 0);
    expect(() => spendSlot(used, debit)).toThrow(RangeError);
    expect(() => spendSlot(used, next, true)).toThrow(RangeError);

    if (level === 0) {
      const twice = spendSlot(used, next);
      expect(available(twice, book, row)).toBe(Infinity);
      const once = spendSlot(twice, debit, true);
      expect(() => spendSlot(once, next)).toThrow(RangeError);
      expect(spendSlot(once, next, true)).toStrictEqual(open);
    } else {
      expect(() => spendSlot(used, next)).toThrow(RangeError);
    }

    const restored = spendSlot(used, debit, true);
    expect(restored).toStrictEqual(open);
    expect(available(restored, book, row)).toBe(capacity);
    expect(() => spendSlot(restored, debit, true)).toThrow(RangeError);
    expect(spendSlot(restored, next)).toStrictEqual(spendSlot(open, next));
  });

  it.each([
    ["bard", [], 1, 2],
    ["sorcerer", [], 1, 2],
    ["wizard", ["haste", "slow"], 0, 1]
  ])("%s spends the right pool and restores only the matching cast", (book, prepared, slowRemaining, restoredCount) => {
    const open = slot(2, prepared, book, 3);
    const haste = { id: "a", book, spell: "haste", level: 3 };
    const slow = { ...haste, id: "b", spell: "slow" };
    const first = spendSlot(open, haste);
    expect(available(first, book, spell("slow"))).toBe(1);
    expect(() => spendSlot(first, { ...haste, spell: "slow" }, true)).toThrow(RangeError);
    const both = spendSlot(first, slow);
    expect(available(both, book, spell("haste"))).toBe(0);
    const second = spendSlot(both, haste, true);
    expect(available(second, book, spell("haste"))).toBe(1);
    expect(available(second, book, spell("slow"))).toBe(slowRemaining);
    expect(() => spendSlot(second, slow)).toThrow(RangeError);
    expect(available(spendSlot(second, slow, true), book, spell("haste"))).toBe(restoredCount);
  });

  it("spends and restores only one of two prepared copies", () => {
    const open = slot(2, ["haste", "haste"], "wizard", 3);
    const first = { id: "cast-1", book: "wizard", spell: "haste", level: 3 };
    const second = { ...first, id: "cast-2" };
    const used = spendSlot(open, first);
    expect(available(used, first.book, spell(first.spell))).toBe(1);
    const exhausted = spendSlot(used, second);
    expect(available(exhausted, first.book, spell(first.spell))).toBe(0);
    expect(spendSlot(exhausted, second, true)).toStrictEqual(used);
  });

  it("rejects a nonbinding, the wrong class-specific ring, and an unprepared spell", () => {
    const cure = spell("cure-light-wounds");
    expect(() => binding(cure, "wizard")).toThrow(RangeError);
    const ranger = slot(1, [cure.id], "ranger", 2);
    const debit = { id: "cast", book: "ranger", spell: cure.id, level: 2 };
    expect(() => spendSlot(ranger, { ...debit, level: 1 })).toThrow(RangeError);
    expect(() => spendSlot(ranger, { ...debit, book: "wizard" })).toThrow(RangeError);
    const wizard = slot(2, ["slow"], "wizard", 3);
    const unprepared = { ...debit, book: "wizard", spell: "haste", level: 3 };
    expect(available(wizard, "wizard", spell("haste"))).toBe(0);
    expect(() => spendSlot(wizard, unprepared)).toThrow(RangeError);
  });

  it.each(["bard", "cleric"])("%s still needs a configured 0-level slot", book => {
    const row = spell("detect-magic");
    const empty = slot(0, [], book, 0);
    expect(available(empty, book, row)).toBe(0);
    expect(() => spendSlot(empty, { id: "cast", book, spell: row.id, level: 0 })).toThrow(RangeError);
  });
});

const defaults = {
  caster: "caster", subject: "target", allied: true, cl: 7, dc: 17,
  hp: 32, max: 100, undead: false, sr: 17, save: 7, touch: 12, attack: 3,
  penetration: 10, saveDie: 9, attackDie: 9, amount: 21, partial: 13,
  energy: "cold", resist: 0, immune: false, missileImmune: false, favored: 6
};
const personal = { subject: defaults.caster };
const resolve = (id, input = {}) => resolveSpell(spell(id), { ...defaults, ...input });
const packets = (...entries) => entries.map(([type, amount]) => ({ type, amount }));
const emptyOutcome = subject => ({ subject, damage: [], healing: 0 });
const expectedGrant = (id, subject, rounds, groups) => ({
  caster: defaults.caster, subject, spell: id, rounds,
  bonuses: groups.flatMap(([stats, type, value, context]) =>
    stats.split(" ").map(stat => ({ source: id, stat, type, value, ...context })))
});

// Pre-rolled amounts and durations are literals, not calculated from catalog recipes.
const grants = [
  ["resist-energy", "CL 6", { cl: 6 }, 600, [["resist", "resistance", 10, { energy: "cold" }]]],
  ["resist-energy", "CL 7", {}, 700, [["resist", "resistance", 20, { energy: "cold" }]]],
  ["resist-energy", "CL 10", { cl: 10 }, 1000, [["resist", "resistance", 20, { energy: "cold" }]]],
  ["resist-energy", "CL 11 with a different element", { cl: 11, energy: "acid" }, 1100,
    [["resist", "resistance", 30, { energy: "acid" }]]],
  ["haste", "speed, extra attack and counter", {}, 7,
    [["attack", "haste", 1], ["ac ref", "dodge", 1], ["speed", "enhancement", 30], ["extraAttack", "extra", 1]],
    { counter: "slow" }],
  ["slow", "failed Will save, penalties, restrictions and counter", { allied: false }, 7,
    [["ac attack ref", "slow", -1], ["staggered halfSpeed", "slow", 1]],
    { resisted: false, saved: false, counter: "haste" }],
  ["barkskin", "before first increase", { cl: 5 }, 500, [["ac", "naturalEnhancement", 2]]],
  ["barkskin", "first increase", { cl: 6 }, 600, [["ac", "naturalEnhancement", 3]]],
  ["barkskin", "high-CL cap", { cl: 20 }, 2000, [["ac", "naturalEnhancement", 5]]],
  ["divine-favor", "minimum", { ...personal, cl: 1 }, 10, [["attack damage", "luck", 1]]],
  ["divine-favor", "CL 6", { ...personal, cl: 6 }, 10, [["attack damage", "luck", 2]]],
  ["divine-favor", "cap", { ...personal, cl: 18 }, 10, [["attack damage", "luck", 3]]],
  ["bless", "allied attack and fear saves", {}, 70, [["attack fearSave", "morale", 1]]],
  ["longstrider", "hour per level", personal, 4200, [["speed", "enhancement", 10]]],
  ["mage-armor", "armor AC", {}, 4200, [["ac", "armor", 4]]],
  ["greater-magic-fang", "only natural attacks", { cl: 8 }, 4800,
    [["attack damage", "enhancement", 2, { filter: "natural" }]]],
  ["guidance", "one eligible check", {}, 10, [["guidance", "competence", 1]]],
  ["prayer", "ally luck bonus without a save", { saveDie: 20 }, 7,
    [["attack save skill damage", "luck", 1]], { resisted: false }],
  ["prayer", "enemy penalty without a save", { allied: false, saveDie: 20 }, 7,
    [["attack save skill damage", "luck", -1]], { resisted: false }],
  ["instant-enemy", "uses configured favored enemy value", { allied: false }, 70,
    [["attack damage skill", "favored", 6, { filter: "marked" }]]],
  ["gravity-bow", "effective size for bows", personal, 70, [["size", "effectiveSize", 1, { filter: "bow" }]]],
  ["lead-blades", "effective size for melee", personal, 70, [["size", "effectiveSize", 1, { filter: "melee" }]]],
  ["good-hope", "group morale", {}, 70, [["attack save skill damage", "morale", 2]]],
  ["heroism", "longer morale with no damage bonus", {}, 700, [["attack save skill", "morale", 2]]],
  ["shield-of-faith", "before CL 6", { cl: 5 }, 50, [["ac", "deflection", 2]]],
  ["shield-of-faith", "at CL 6", { cl: 6 }, 60, [["ac", "deflection", 3]]],
  ["shield-of-faith", "high-CL deflection", { cl: 20 }, 200, [["ac", "deflection", 5]]],
  ["protection-from-energy", "12 points per level", {}, 700, [["absorb", "absorption", 84, { energy: "cold" }]]],
  ["protection-from-energy", "120-point cap", { cl: 15, energy: "fire" }, 1500,
    [["absorb", "absorption", 120, { energy: "fire" }]]],
  ["aspect-of-the-falcon", "Perception, ranged accuracy and bow critical profile", personal, 70,
    [["perception", "competence", 3], ["attack", "competence", 1, { filter: "ranged" }],
      ["critical", "aspect", 1, { filter: "bow" }]]],
  ["greater-magic-weapon", "two points at CL 11", { cl: 11 }, 6600, [["attack damage", "enhancement", 2]]],
  ["greater-magic-weapon", "third point at CL 12", { cl: 12 }, 7200, [["attack damage", "enhancement", 3]]],
  ["strong-jaw", "two effective size steps for natural weapons", {}, 70,
    [["size", "effectiveSize", 2, { filter: "natural" }]]],
  ["divine-power", "luck, temporary HP and an extra attack", personal, 7,
    [["attack damage strength", "luck", 2], ["temp", "divine", 7], ["extraAttack", "extra", 1]]],
  ["divine-power", "luck cap", { ...personal, cl: 20 }, 20,
    [["attack damage strength", "luck", 6], ["temp", "divine", 20], ["extraAttack", "extra", 1]]],
  ["magic-vestment", "armor enhancement at CL 20", { cl: 20 }, 12000, [["ac", "armorEnhancement", 5]]],
  ["shield", "shield AC and missile immunity", personal, 70,
    [["ac", "shield", 4], ["missileImmunity", "immunity", 1]]],
  ["enervation", "living target loses two levels and 10 HP", { amount: 2 }, 4200,
    [["negativeLevels", "drain", 2]], { hit: true, resisted: false, damage: packets(["drain", 10]) }],
  ["enervation", "living negative levels expire after at most 15 hours", { amount: 2, cl: 20 }, 9000,
    [["negativeLevels", "drain", 2]], { hit: true, resisted: false, damage: packets(["drain", 10]) }],
  ["enervation", "undead gain temporary HP for one hour", { amount: 3, undead: true }, 600,
    [["temp", "negative", 15]], { hit: true, resisted: false }],
  ["ear-piercing-scream", "failed Fortitude deals damage and dazes for one round", { resist: 4 }, 1,
    [["dazed", "condition", 1]], { resisted: false, saved: false, damage: packets(["sonic", 17]) }],
  ["greater-heroism", "morale, fear immunity and temporary HP", {}, 70,
    [["attack save skill", "morale", 4], ["fearImmunity", "immunity", 1], ["temp", "heroic", 7]]]
];

const outcomes = [
  ["cure-light-wounds", "living recipient ignores hostile checks", { save: null, touch: null, sr: 40 }, { healing: 21 }],
  ["cure-light-wounds", "living healing stops at maximum HP", { hp: 97 }, { healing: 3 }],
  ["cure-light-wounds", "undead failed Will takes full positive damage", { undead: true, amount: 11, resist: 20 },
    { hit: true, resisted: false, saved: false, damage: packets(["positive", 11]) }],
  ["cure-light-wounds", "undead successful Will rounds half down", { undead: true, amount: 11, saveDie: 10 },
    { hit: true, resisted: false, saved: true, damage: packets(["positive", 5]) }],
  ["cure-light-wounds", "failed touch stops before SR and Will", { undead: true, attackDie: 8, save: null },
    { hit: false }],
  ["heal", "CL 7 uses fixed healing, not the dice input", { hp: -5, save: null, touch: null, sr: 40 },
    { healing: 70, cleanse: true }],
  ["heal", "CL 20 heals at most 150", { cl: 20, max: 250 }, { healing: 150, cleanse: true }],
  ["heal", "healing stops at maximum HP", { hp: 80 }, { healing: 20, cleanse: true }],
  ["heal", "undead failed Will cannot drop below 1 HP", { undead: true },
    { hit: true, resisted: false, saved: false, damage: packets(["positive", 31]) }],
  ["heal", "undead successful Will takes half the scaled amount", { undead: true, hp: 90, saveDie: 10 },
    { hit: true, resisted: false, saved: true, damage: packets(["positive", 35]) }],
  ["bless", "enemies get no grant", { allied: false }, {}],
  ["slow", "successful Will negates the entire result", { allied: false, saveDie: 10 }, { resisted: false, saved: true }],
  ["slow", "SR stops the Will save", { allied: false, sr: 18, save: null }, { resisted: true }],
  ["prayer", "enemy SR blocks the penalty", { allied: false, sr: 18 }, { resisted: true }],
  ["fireball", "SR failure prevents a save", { sr: 18, save: null }, { resisted: true }],
  ["fireball", "failed Reflex, then resistance", { resist: 6 },
    { resisted: false, saved: false, damage: packets(["fire", 15]) }],
  ["fireball", "save tie halves 21 before 6 fire resistance", { saveDie: 10, resist: 6 },
    { resisted: false, saved: true, damage: packets(["fire", 4]) }],
  ["fireball", "natural 20 saves despite the modifier; fire immunity wins", { saveDie: 20, save: -20, immune: true },
    { resisted: false, saved: true, damage: packets(["fire", 0]) }],
  ["flame-strike", "save first, then only fire is resisted", { amount: 25, saveDie: 10, resist: 2 },
    { resisted: false, saved: true, damage: packets(["fire", 4], ["divine", 6]) }],
  ["flame-strike", "fire immunity does not prevent divine damage", { amount: 24, immune: true },
    { resisted: false, saved: false, damage: packets(["fire", 0], ["divine", 12]) }],
  ["magic-missile", "force ignores touch, saves and energy defenses",
    { amount: 9, attackDie: 1, touch: null, save: null, immune: true, resist: 40 },
    { resisted: false, damage: packets(["force", 9]) }],
  ["magic-missile", "shield blocks the missiles", { amount: 9, missileImmune: true },
    { resisted: false, damage: packets(["force", 0]) }],
  ["magic-missile", "SR can stop the missiles", { sr: 18 }, { resisted: true }],
  ["enervation", "natural 1 misses even with a high attack modifier", { amount: 2, attackDie: 1, attack: 30 }, { hit: false }],
  ["enervation", "natural 20 hits but SR still applies", { amount: 2, attackDie: 20, touch: 40, sr: 18 },
    { hit: true, resisted: true }],
  ["ear-piercing-scream", "successful Fortitude halves and avoids daze", { saveDie: 10, resist: 4 },
    { resisted: false, saved: true, damage: packets(["sonic", 6]) }],
  ["disintegrate", "touch miss does not check SR or Fortitude", { attackDie: 8, save: null }, { hit: false }],
  ["disintegrate", "SR stops a touch hit before Fortitude", { sr: 18, save: null }, { hit: true, resisted: true }],
  ["disintegrate", "natural 1 fails Fortitude even with a high modifier", { amount: 47, saveDie: 1, save: 30 },
    { hit: true, resisted: false, saved: false, damage: packets(["untyped", 47]) }],
  ["disintegrate", "successful Fortitude uses the separate damage roll, not half",
    { amount: 47, saveDie: 10, immune: true, resist: 40 },
    { hit: true, resisted: false, saved: true, damage: packets(["untyped", 13]) }]
];

describe("L1 resolved effects", () => {
  it("has explicit outcomes for all 33 automatic spells", () => {
    const ids = new Set([...grants, ...outcomes].map(([id]) => id));
    expect(ids.size).toBe(33);
    expect([...ids].sort()).toStrictEqual(approved.filter(row => row.tier === "L1").map(row => row.id).sort());
  });

  it.each(grants)("%s: %s", (id, _description, input, rounds, groups, effect = {}) => {
    const subject = input.subject ?? defaults.subject;
    const actual = resolve(id, input);
    const expected = { ...emptyOutcome(subject), ...effect, grant: expectedGrant(id, subject, rounds, groups) };
    const byStat = (a, b) => a.stat.localeCompare(b.stat);
    const sortGrant = grant => grant && { ...grant, bonuses: grant.bonuses.toSorted(byStat) };
    expect({ ...actual, grant: sortGrant(actual.grant) }).toStrictEqual({
      ...expected, grant: sortGrant(expected.grant)
    });
  });

  it.each(outcomes)("%s: %s", (id, _description, input, effect) => {
    expect(resolve(id, input)).toStrictEqual({ ...emptyOutcome(defaults.subject), ...effect });
  });

  it.each(["divine-favor", "longstrider", "gravity-bow", "lead-blades", "aspect-of-the-falcon", "divine-power", "shield"])(
    "%s cannot grant a personal buff to another subject", id => {
      expect(() => resolve(id)).toThrow(RangeError);
    }
  );
});

describe("L2–L4 resolution", () => {
  it.each(approved.filter(row => row.tier !== "L1"))("$tier $id never applies numerical effects", ({ id }) => {
    const actual = resolve(id, { allied: false, undead: true, sr: 0, saveDie: 1 });
    const expected = emptyOutcome(defaults.subject);
    if (actual.grant !== undefined) expected.grant = expectedGrant(id, defaults.subject, actual.grant.rounds, []);
    expect(actual).toStrictEqual(expected);
  });

  it.each([
    ["grease", 70], ["dispel-magic", 0], ["detect-magic", null], ["goodberry", 100800],
    ["rope-trick", 4200], ["wish", null], ["stone-shape", 0]
  ])("%s may track duration but not apply mechanics", (id, rounds) => {
    const expected = emptyOutcome(defaults.subject);
    if (rounds !== 0) expected.grant = expectedGrant(id, defaults.subject, rounds, []);
    expect(resolve(id)).toStrictEqual(expected);
  });
});

describe("scaling", () => {
  it.each([
    ["constant", 4, [[1, 4], [20, 4]]],
    ["steps", { steps: [[1, 10], [7, 20], [11, 30]] }, [[6, 10], [7, 20], [10, 20], [11, 30], [20, 30]]],
    ["floor, minimum and cap", { per: 3, min: 1, cap: 3 }, [[1, 1], [5, 1], [6, 2], [8, 2], [9, 3], [20, 3]]],
    ["offset, base and factor", { per: 3, offset: -1, base: 2, factor: 2, cap: 7 },
      [[1, 2], [3, 2], [4, 4], [7, 6], [10, 7]]]
  ])("%s yields the expected values at boundaries", (_name, rule, cases) => {
    for (const [cl, expected] of cases) expect(scale(rule, cl), `CL ${cl}`).toBe(expected);
  });

  it.each([0, 1.5, 21])("rejects invalid CL %s", cl => {
    expect(() => scale(4, cl)).toThrow(RangeError);
  });
});

describe("stacking resolved bonuses", () => {
  const bonuses = (id, input) => resolve(id, input).grant.bonuses;

  it.each([
    ["same-type morale takes the highest", [["bless"], ["heroism"], ["greater-heroism"]], "attack", {}, 4],
    ["generic and fear-only morale do not add", [["bless"], ["heroism"]], ["save", "fearSave"], {}, 2],
    ["different bonus types add", [["heroism"], ["prayer"]], "attack", {}, 3],
    ["armor, shield and deflection add", [["mage-armor"], ["shield", personal], ["shield-of-faith"]], "ac", {}, 11],
    ["duplicate haste is not additive", [["haste"], ["haste"]], "ac", {}, 1],
    ["haste and divine power do not grant two extra strikes", [["haste"], ["divine-power", personal]], "extraAttack", {}, 1],
    ["same-source penalties do not add", [["slow"], ["slow"]], "attack", {}, -1],
    ["different-source penalties add", [["slow"], ["prayer", { allied: false }]], "attack", {}, -2],
    ["same-type luck penalties and bonuses offset", [["divine-favor", personal], ["prayer", { allied: false }]], "attack", {}, 1],
    ["weapon context gates natural-attack bonuses", [["greater-magic-fang", { cl: 8 }]], "attack", { filters: ["melee"] }, 0],
    ["natural attacks get the enhancement", [["greater-magic-fang", { cl: 8 }]], "attack", { filters: ["natural"] }, 2],
    ["effective size takes the better applicable bonus", [["lead-blades", personal], ["strong-jaw"]],
      "size", { filters: ["natural", "melee"] }, 2],
    ["only the marked enemy gets the configured modifier", [["instant-enemy"]], "attack", {}, 0],
    ["the marked enemy gets the configured modifier", [["instant-enemy"]], "attack", { filters: ["marked"] }, 6],
    ["resistance is keyed by energy", [["resist-energy"], ["resist-energy", { cl: 11, energy: "fire" }]],
      "resist", { energy: "cold" }, 20],
    ["an unmatched energy gets no resistance", [["resist-energy"]], "resist", { energy: "fire" }, 0],
    ["separate rays accumulate negative levels", [["enervation", { amount: 2 }], ["enervation", { amount: 3 }]],
      "negativeLevels", {}, 5]
  ])("%s", (_name, casts, stat, context, expected) => {
    expect(stacked(casts.flatMap(([id, input]) => bonuses(id, input)), stat, context)).toBe(expected);
  });

  it.each([["dodge", "ac"], ["untyped", "damage"]])("%s stacks across sources but not from the same source", (type, stat) => {
    const first = { source: "first", type, stat, value: 2 };
    const second = { source: "second", type, stat, value: 3 };
    expect(stacked([first, first, second], stat)).toBe(5);
  });
});
