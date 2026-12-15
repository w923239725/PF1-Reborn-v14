import { describe, expect, it } from "vitest";
import { copper, exchange, gold, price, quote, total } from "../src/economy/pricing";

// PF1 Core Rulebook pp. 548–553; all monetary fixtures and expectations are in cp.
const armor = overrides => ({
  kind: "armor", slot: "armor", cl: 3, base: 35_000, enhancement: 1,
  equivalent: 0, fixed: 0, additional: 0, component: 0, spell: "", book: "cleric",
  custom: 0, missing: 0, ...overrides,
});
const spellItem = (kind, spell, overrides) => armor({
  kind, slot: "none", cl: 1, base: 0, enhancement: 0, spell, ...overrides,
});
const qualified = {
  level: 20, feats: ["craftArms", "scribeScroll", "brewPotion", "craftWand", "craftWondrous"],
  spellReady: true, eligibleTarget: true, masterwork: true,
};

describe("arms and armor", () => {
  it("distinguishes the basic +2 upgrade from a 32-hour Cushioned armor job",()=>{
    const existing=armor({base:15500});
    const target={...existing,cl:6,enhancement:2};
    expect(quote(target,qualified,existing)).toMatchObject({delta:300000,cost:150000,hours:24});
    expect(quote({...target,fixed:100000,missing:1},qualified,existing))
      .toMatchObject({prior:115500,market:515500,delta:400000,cost:200000,hours:32,dc:16});
  });
  it.each([
    { name: "+1 flaming longsword", input: { kind: "weapon", slot: "hand", base: 31_500, equivalent: 1, cl: 10 },
      expected: { market: 831_500, magic: 800_000, supplies: 400_000, cost: 431_500, hours: 64 } },
    { name: "+2 glamered breastplate", input: { enhancement: 2, fixed: 270_000, cl: 10 },
      expected: { market: 705_000, magic: 670_000, supplies: 335_000, cost: 370_000, hours: 56 } },
    { name: "+1 heavy steel shield", input: { kind: "shield", slot: "shield", base: 17_000 },
      expected: { market: 117_000, magic: 100_000, supplies: 50_000, cost: 67_000, hours: 8 } },
  ])("prices a new $name", ({ input, expected }) => {
    expect(quote(armor(input), qualified)).toMatchObject({ ...expected, prior: 0, exceptions: [] });
  });

  it("charges half the upgrade difference without buying the masterwork base again", () => {
    const existing = armor();
    const target = armor({ enhancement: 2, fixed: 270_000, cl: 10 });
    expect(quote(target, qualified, existing)).toMatchObject({
      prior: 135_000, market: 705_000, delta: 570_000, magic: 570_000,
      base: 0, supplies: 285_000, cost: 285_000, hours: 48,
    });
    expect(() => quote(target, qualified, armor({ base: 20_000 }))).toThrow("upgrade");
    expect(() => quote(existing, qualified, target)).toThrow("upgrade");
    expect(() => quote(existing, qualified, existing)).toThrow("difference");
  });

  it("allows +5 actual and +10 effective, but not higher or qualities on a +0 item", () => {
    const top = armor({ kind: "weapon", slot: "hand", cl: 15, base: 31_500, enhancement: 5, equivalent: 5 });
    expect(price(top)).toMatchObject({ market: 20_031_500, magic: 20_000_000, minimum: 15 });
    expect(() => price({ ...top, equivalent: 6 })).toThrow("cap");
    expect(() => price({ ...top, enhancement: 6, equivalent: 0 })).toThrow();
    expect(() => price(armor({ enhancement: 0, equivalent: 1 }))).toThrow("cap");
    expect(() => price(armor({ enhancement: 0, fixed: 270_000 }))).toThrow("cap");
  });

  it.each([
    ["armor in a ring slot", { slot: "ring" }],
    ["shield in an armor slot", { kind: "shield" }],
    ["weapon in a shield slot", { kind: "weapon", slot: "shield" }],
  ])("rejects %s", (_, input) => {
    expect(() => price(armor(input))).toThrow("slot");
  });

  it("does not allow a crafter to lower the caster level of plain +2 armor below 6", () => {
    expect(quote(armor({ enhancement: 2, cl: 6 }), qualified)).toMatchObject({ minimum: 6, dc: 11 });
    expect(() => quote(armor({ enhancement: 2, cl: 5 }), qualified)).toThrow(RangeError);
  });
});

describe("scrolls, potions, and wands", () => {
  it.each([["cure-moderate-wounds",2],["cure-serious-wounds",3],["resistance",0],["virtue",0]])(
    "allows a cleric's %s potion at its actual circle", (spell,circle)=>{
      expect(price(spellItem("potion",spell,{book:"cleric",cl:5})).circle).toBe(circle);
    });
  it("does not use another class's lower circle to allow an illegal potion",()=>{
    expect(()=>price(spellItem("potion","cure-serious-wounds",{book:"druid",cl:9}))).toThrow("circle");
  });
  it.each([
    ["scroll", 1_250, 625, 1, 2],
    ["potion", 2_500, 1_250, 1, 2],
    ["wand", 37_500, 18_750, 50, 8],
  ])("prices a level-zero guidance %s as half a spell level", (kind, market, cost, charges, hours) => {
    expect(quote(spellItem(kind, "guidance"), qualified)).toMatchObject({
      circle: 0, minimum: 1, market, magic: market, material: 0, charges, cost, hours, dc: 6, exceptions: [],
    });
  });

  it.each([
    ["scroll", 80_000, 70_000, 10_000, 1, 35_000, 45_000, 8],
    ["wand", 2_600_000, 2_100_000, 500_000, 50, 1_050_000, 1_550_000, 168],
  ])("adds standard restoration's 100 gp component at full price per charge of a %s",
    (kind, market, magic, material, charges, supplies, cost, hours) => {
      expect(quote(spellItem(kind, "restoration", { cl: 7, component: 10_000 }), qualified)).toMatchObject({
        circle: 4, minimum: 7, market, magic, material, charges, supplies, cost, hours,
      });
    });

  it.each([
    ["wizard", "resist-energy", 3, 15_000],
    ["sorcerer", "resist-energy", 4, 20_000],
    ["bard", "invisibility", 4, 20_000],
    ["paladin", "resist-energy", 4, 20_000],
  ])("uses the %s spell list and minimum caster level", (book, spell, cl, market) => {
    expect(price(spellItem("scroll", spell, { book, cl }))).toMatchObject({ circle: 2, minimum: cl, market });
    expect(() => price(spellItem("scroll", spell, { book, cl: cl - 1 }))).toThrow("minimum");
  });

  it("prices resist energy as a first-level spell for a ranger at class level 4 (CL 1)", () => {
    expect(price(spellItem("scroll", "resist-energy", { book: "ranger" }))).toMatchObject({
      circle: 1, minimum: 1, market: 2_500,
    });
  });

  it.each([
    ["scroll", "resist-energy"],
    ["potion", "cure-light-wounds"],
  ])("uses 2 hours at 250 gp and 8 above it for a %s", (kind, spell) => {
    expect(quote(spellItem(kind, spell, { cl: 5 }), qualified)).toMatchObject({ market: 25_000, hours: 2 });
    expect(quote(spellItem(kind, spell, { cl: 6 }), qualified)).toMatchObject({ market: 30_000, hours: 8 });
  });

  it("allows third-level potions but not fourth-level potions or fifth-level wands", () => {
    expect(quote(spellItem("potion", "haste", { book: "wizard", cl: 5 }), qualified)).toMatchObject({
      circle: 3, minimum: 5, market: 75_000, cost: 37_500, hours: 8,
    });
    expect(() => price(spellItem("potion", "air-walk", { cl: 7 }))).toThrow("circle");
    expect(() => price(spellItem("wand", "raise-dead", { cl: 9 }))).toThrow("circle");
  });

  it.each([
    ["shield", "wizard", 1],
    ["mirror-image", "wizard", 3],
    ["bless", "cleric", 1],
  ])("cannot brew %s (personal range or area rather than targets)", (spell, book, cl) => {
    expect(() => price(spellItem("potion", spell, { book, cl }))).toThrow(RangeError);
  });

  it("rejects absent spells, missing class bindings, and slotted spell items", () => {
    expect(() => price(spellItem("scroll", ""))).toThrow("spell");
    expect(() => price(spellItem("wand", "restoration", { book: "wizard", cl: 7 }))).toThrow("spell");
    expect(() => price(spellItem("potion", "guidance", { slot: "ring" }))).toThrow("slot");
  });
});

describe("custom pricing and qualifications", () => {
  it("surcharges an independent extra ability only for an occupied slot", () => {
    const item = armor({
      kind: "custom", slot: "neck", enhancement: 0, cl: 5, base: 20_000, custom: 100_000, additional: 30_000,
    });
    expect(quote(item, qualified)).toMatchObject({
      market: 165_000, magic: 145_000, supplies: 72_500, cost: 92_500, hours: 16, dc: 10, exceptions: ["custom"],
    });
    expect(quote({ ...item, slot: "none", missing: 2 }, qualified)).toMatchObject({
      market: 150_000, magic: 130_000, supplies: 65_000, cost: 85_000, hours: 16, dc: 20, exceptions: ["custom"],
    });
    expect(() => price({ ...item, custom: 0 })).toThrow("custom");
  });

  it("adds +5 DC per missing permitted prerequisite and reports feat, caster, and masterwork separately", () => {
    const crafter = { ...qualified, level: 8, feats: [], masterwork: false };
    const result = quote(armor({ enhancement: 3, cl: 9, missing: 2 }), crafter);
    expect(result.dc).toBe(24);
    expect(result.exceptions).toHaveLength(3);
    expect(result.exceptions).toEqual(expect.arrayContaining(["craftArms", "casterLevel", "masterwork"]));
  });

  it.each([
    ["scroll", 1, "scribeScroll", ["scribeScroll", "spellReady"]],
    ["potion", 3, "brewPotion", ["brewPotion", "spellReady", "eligibleTarget"]],
    ["wand", 5, "craftWand", ["craftWand", "spellReady"]],
  ])("checks the feat and spell prerequisites of a %s without a DC workaround", (kind, level, feat, exceptions) => {
    const item = spellItem(kind, "guidance");
    const crafter = { ...qualified, level, feats: [], spellReady: false, eligibleTarget: false };
    const result = quote(item, crafter);
    expect(result.dc).toBe(6);
    expect(result.exceptions).toHaveLength(exceptions.length);
    expect(result.exceptions).toEqual(expect.arrayContaining(exceptions));
    expect(quote(item, { ...qualified, level, feats: [feat] }).exceptions).toEqual([]);
    expect(() => quote({ ...item, missing: 1 }, qualified)).toThrow();
  });

  it("still checks the feat's caster level when the wand's spell is only CL 1", () => {
    expect(quote(spellItem("wand", "guidance"), { ...qualified, level: 4 }).exceptions).toEqual(["casterLevel"]);
  });
});

describe("copper precision and change", () => {
  it("parses and formats exact copper amounts, including the price cap", () => {
    expect(copper(" 12.05 ")).toBe(1_205);
    expect(copper("0.1")).toBe(10);
    expect(copper("0.01")).toBe(1);
    expect(copper("999999999.99")).toBe(99_999_999_999);
    expect(copper("1000000000.00")).toBe(100_000_000_000);
    expect(gold(1_205)).toBe("12.05 gp");
    expect(gold(1)).toBe("0.01 gp");
    for (const bad of ["0.001", "-0.01", "1e2", "1000000000.01"]) expect(() => copper(bad)).toThrow();
  });

  it("makes change across all denominations without creating or losing copper", () => {
    const before = Object.freeze({ pp: 1, gp: 0, sp: 0, cp: 0 });
    expect(total(before)).toBe(1_000);
    const after = exchange(before, -1);
    expect(after).toEqual({ pp: 0, gp: 9, sp: 9, cp: 9 });
    expect(total(after)).toBe(999);
    expect(exchange(after, 1)).toEqual(before);
    expect(exchange(after, -999)).toEqual({ pp: 0, gp: 0, sp: 0, cp: 0 });
    expect(() => exchange(after, -1_000)).toThrow("funds");
    expect(() => exchange(after, 0.5)).toThrow("amount");
  });

  it("preserves representable change when both platinum and gold counts are capped", () => {
    const before = { pp: 100_000_000, gp: 100_000_000, sp: 0, cp: 99 };
    expect(total(before)).toBe(110_000_000_099);
    expect(total(exchange(before, 1))).toBe(110_000_000_100);
  });
});
