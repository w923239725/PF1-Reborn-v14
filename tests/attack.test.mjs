import { describe, expect, it } from "vitest";
import { resolveAttack } from "../src/rules/attack";
import { plan, undoValue } from "../src/lab/settlement";
import { attackFacts } from "../src/lab/attack";
import { readMode, readRolls } from "../src/lab/rolls";

const facts = { die: 11, base: 5, ac: 18, morale: 1, markedMorale: 2, marked: true };
const ruling = { die: 11, adjustment: 0, damage: 4 };
const profile = { count: 1, faces: 8, flat: 3, extraD6: 1, threshold: 19, multiplier: 3 };
const pool = { profile, confirmation: 11, groups: [[2], [5], [3]], extra: [6] };
const automatic = { die: 19, adjustment: 0, damage: null };

it("spends barriers before resistance and temp HP but never makes a shared receipt for pool-only use undoable", () => {
  const barrier = { key:"ward:target",stat:"absorb",amount:5 };
  const temporary = [{ key:"hope:target",stat:"temp",amount:8 }];
  const guard = { type:"fire",amount:3,immune:false };
  const result = resolveAttack({...facts,pool,barrier,temporary,guard},{...automatic,die:18});
  expect(result.beforeMitigation).toBe(11);
  expect(result.loss).toBe(0);
  expect(result.uses).toEqual([barrier,{...temporary[0],amount:3}]);
  const hp = {target:"target",hp:12,temp:2,inherited:true,tempInherited:true,head:null};
  const receipt = plan("fully-absorbed","gm","pc",hp,hp,result);
  expect(receipt.status).toBe("resolved");
  expect(receipt).not.toHaveProperty("uses");
  expect(receipt.attack).not.toHaveProperty("uses");
  expect(()=>undoValue(receipt,"gm",{...hp,head:receipt.id})).toThrow("Conflict");
  expect(resolveAttack({...facts,pool,barrier,temporary,guard:{...guard,immune:true}},automatic).uses).toEqual([]);
});

function roll(faces, ...values) {
  return {
    formula: `${values.length}d${faces}`, total: values.reduce((a, b) => a + b),
    dice: [{ faces, values }]
  };
}

const recorded = [roll(20, 19), roll(20, 11), roll(8, 2), roll(8, 5), roll(8, 3), roll(6, 6)];
const source = {
  system: { attack: { base: 5, cmb: 2, morale: 1, markedMorale: 2 }, damage: profile },
  getFlag: () => "token.one"
};
const target = { uuid: "token.one", system: {
  ac: 18, dr: 0, defenses: { touch: 12, flat: 16, flatTouch: 10, maneuver: 15 }
} };

it.each([["normal", 18], ["touch", 12], ["flat", 16], ["flatTouch", 10]])(
  "uses the declared %s defense and does not disclose it in the result", (mode, expected) => {
    const parsed = attackFacts({ rolls: recorded }, source, target, mode, "physical");
    expect(parsed.ac).toBe(expected);
    expect(resolveAttack(parsed, automatic)).not.toHaveProperty("ac");
  }
);

it("uses CMB vs CMD without a confirmation roll, damage or manual loss even on a 20", () => {
  const maneuver = attackFacts({ rolls: [roll(20, 11)] }, source, target, "maneuver");
  expect(resolveAttack(maneuver, ruling)).toMatchObject({ base: 2, total: 15, hit: true, loss: 0 });
  expect(resolveAttack(maneuver, { ...ruling, die: 20 })).toMatchObject({ confirmation: null, loss: 0 });
  expect(() => attackFacts({ rolls: recorded }, source, target, "maneuver")).toThrow("RollMismatch");
});

it("never substitutes normal AC for missing fields or guesses an unknown mode", () => {
  expect(() => readMode("typo")).toThrow("InvalidRoll");
  expect(() => attackFacts({ rolls: recorded }, source, { system: { ac: 18, defenses: { touch: null } } }, "touch"))
    .toThrow("MissingDefense");
  expect(() => attackFacts({ rolls: [] }, { system: { attack: { cmb: null } } }, target, "maneuver"))
    .toThrow("MissingCMB");
});

it("confirms only after a hit, repeats independent base rolls and adds extra dice just once", () => {
  const input = attackFacts({ rolls: recorded }, source, target, "normal", "physical");
  expect(resolveAttack(input, automatic)).toMatchObject({
    confirmation: { die: 11, total: 18, hit: true }, automatic: 25, loss: 25
  });
  expect(resolveAttack({ ...input, ac: 30 }, automatic)).toMatchObject({ hit: false, confirmation: null, loss: 0 });
  expect(resolveAttack(input, { ...automatic, confirmation: 1 })).toMatchObject({
    confirmation: { rolled: 11, hit: false }, automatic: 11, loss: 11
  });
  expect(resolveAttack(input, { ...automatic, die: 18 })).toMatchObject({ confirmation: null, loss: 11 });
  expect(resolveAttack(input, { ...automatic, damage: 0 })).toMatchObject({ automatic: 25, loss: 0 });
  expect(resolveAttack(input, automatic).loss).toBe(25);
});

describe("single-type damage", () => {
  it("applies DR once per hit after a confirmed critical, not once per group or extra die", () => {
    const npc = { ...target, system: { ...target.system, dr: 7 } };
    const check = mode => attackFacts({ rolls: recorded }, source, npc, mode, "physical");
    expect(resolveAttack(check("normal"), automatic)).toMatchObject({ beforeMitigation: 25, loss: 18 });
    expect(resolveAttack(check("flat"), automatic).loss).toBe(18);
    expect(resolveAttack(check("touch"), automatic).loss).toBe(25);
    expect(resolveAttack(check("flatTouch"), automatic).loss).toBe(25);
  });

  it("checks both legacy DR alternatives and new requirements against a hand-entered enhancement",()=>{
    const attacker={...source,system:{...source.system,magic:{enhancement:3}}};
    const npc={...target,system:{...target.system,dr:15,loadout:{bypass:"adamantine",bypassOr:"silver"},
      defenseArray:{dr:[{amount:9,match:"all",requires:["coldIron","good"]}],energy:[],conceal:0,trueSight:false,seeInvisible:false}}};
    const strike=()=>resolveAttack(attackFacts({rolls:recorded},attacker,npc,"normal","physical"),automatic);
    expect(strike().loss).toBe(16);
    attacker.system.magic.enhancement=5;
    expect(strike().loss).toBe(25);
  });
  it("applies only matching energy resistance or immunity, and never reduces a manual override twice", () => {
    const energy = {
      fire: { resistance: 7, immune: false }, acid: { resistance: 100, immune: false },
      cold: { resistance: 1, immune: true }
    };
    const npc = { ...target, system: { ...target.system, dr: 15, energy } };
    const check = type => attackFacts({ rolls: recorded }, source, npc, "touch", type);
    const fire = resolveAttack(check("fire"), { ...automatic, damage: 4 });
    expect(fire).toMatchObject({ beforeMitigation: 25, automatic: 18, loss: 4 });
    expect(fire).not.toHaveProperty("guard");
    expect(resolveAttack(check("acid"), automatic).loss).toBe(0);
    expect(resolveAttack(check("cold"), automatic).loss).toBe(0);
    expect(() => check("other")).toThrow("InvalidRoll");
  });

  it("keeps GM defense information for manual damage without applying it twice", () => {
    const pc = { ...source, system: { ...source.system, damage: { ...profile, count: 0 } } };
    const npc = { ...target, system: { ...target.system, dr: 5 } };
    const manual = attackFacts({ rolls: recorded.slice(0, 2) }, pc, npc, "normal", "physical");
    expect(manual.guard.amount).toBe(5);
    expect(resolveAttack(manual, ruling).loss).toBe(4);
  });
});

it("uses the same adjustment and natural-roll rules on confirmation; no recursive criticals", () => {
  const highAC = { ...facts, pool, ac: 50 };
  const threat = { ...automatic, die: 20 };
  expect(resolveAttack(highAC, threat).loss).toBe(11);
  expect(resolveAttack(highAC, { ...threat, confirmation: 20 }).loss).toBe(25);
  expect(resolveAttack(highAC, { ...threat, adjustment: 32 }).loss).toBe(25);
  expect(resolveAttack(highAC, { ...threat, adjustment: 60, confirmation: 1 }).loss).toBe(11);
});

it("does not deduct lethal HP for minimum nonlethal damage", () => {
  const reduced = { ...pool, profile: { ...profile, flat: -8 } };
  expect(resolveAttack({ ...facts, pool: reduced }, { ...automatic, die: 18 }))
    .toMatchObject({ minimumNonlethal: true, loss: 0 });
  for (const guard of [
    { type: "fire", amount: 0, immune: true }, { type: "cold", amount: 3, immune: false },
    { type: "physical", amount: 1, immune: false }
  ]) {
    expect(resolveAttack({ ...facts, pool: reduced, guard }, { ...automatic, die: 18 }))
      .toMatchObject({ minimumNonlethal: false, loss: 0 });
  }
});

it("rejects missing, altered or out-of-range dice instead of rerolling", () => {
  expect(() => readRolls(recorded.slice(0, -1), "normal", profile)).toThrow("RollMismatch");
  expect(() => readRolls([roll(20, 21), ...recorded.slice(1)], "normal", profile)).toThrow("InvalidRoll");
  expect(() => readRolls([{ ...recorded[0], total: 20 }, ...recorded.slice(1)], "normal", profile))
    .toThrow("InvalidRoll");
  expect(() => readRolls(recorded, "normal", { ...profile, faces: 6 })).toThrow("RollMismatch");
});

it("counts the strongest applicable morale bonus and shows why the other did not apply", () => {
  const marked = resolveAttack(facts, ruling);
  expect(marked).toMatchObject({ total: 18, hit: true, loss: 4, generalReason: "suppressed" });
  expect(marked).not.toHaveProperty("ac");
  const other = { ...facts, marked: false };
  expect(resolveAttack(other, ruling)).toMatchObject({
    total: 17, hit: false, loss: 0, markedReason: "otherTarget", generalReason: "applied"
  });
  expect(resolveAttack(other, { ...ruling, adjustment: 1 })).toMatchObject({ rolled: 11, total: 18, hit: true });
  expect(resolveAttack({ ...facts, markedMorale: 0 }, ruling)).toMatchObject({ total: 17, generalReason: "applied" });
  expect(resolveAttack({ ...facts, morale: 2 }, ruling)).toMatchObject({ total: 18, markedReason: "suppressed" });
});

it("uses the adjudicated face for natural rolls without changing the original or doubling damage", () => {
  expect(resolveAttack(facts, { ...ruling, die: 1, adjustment: 30 })).toMatchObject({ rolled: 11, hit: false, loss: 0 });
  expect(resolveAttack(facts, { ...ruling, die: 20, adjustment: -30 })).toMatchObject({ rolled: 11, hit: true, loss: 4 });
});

it("rejects invalid input rather than changing HP with a guessed value", () => {
  for (const patch of [{ die: 21 }, { adjustment: 0.5 }, { damage: -1 }, { damage: NaN }]) {
    expect(() => resolveAttack(facts, { ...ruling, ...patch })).toThrow(RangeError);
  }
  expect(() => resolveAttack({ ...facts, ac: undefined }, ruling)).toThrow(RangeError);
  expect(() => resolveAttack(facts, { ...ruling, adjustment: Number.MAX_SAFE_INTEGER })).toThrow(RangeError);
  expect(() => attackFacts(
    { rolls: [{ formula: "1d20", total: 11 }] },
    { system: { attack: { ...facts, base: 1e20 } }, getFlag: () => null },
    { system: { ac: 18 } }
  )).toThrow("InvalidNumber");
});

it("reverses the GM-approved amount rather than the fixed lab loss", () => {
  const state = { target: "token.one", hp: 3, temp: 0, tempInherited: true, inherited: true, head: null };
  const receipt = plan("attack", "gm", "pc", state, state, resolveAttack(facts, ruling));
  const current = { ...state, hp: -1, inherited: false, head: receipt.id };
  expect(undoValue(receipt, "gm", current)).toEqual({ value: 3, temp: 0 });
  expect(() => undoValue({ ...receipt, loss: 5 }, "gm", current)).toThrow("Conflict");
});
