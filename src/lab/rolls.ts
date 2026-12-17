import { modes, validDie, validProfile } from "../rules/attack";
import type { AttackMode, AttackPool, DamageProfile } from "../rules/attack";
import { LabError } from "./settlement";
import { profileFor } from "../spells/profile";

export function readMode(value: unknown): AttackMode {
  const mode = modes.find(m => m === value);
  if (!mode) throw new LabError("InvalidRoll");
  return mode;
}

function formulas(mode: AttackMode, profile: DamageProfile) {
  if (mode === "maneuver") return ["1d20"];
  if (!validProfile(profile)) throw new LabError("InvalidNumber");
  const result = ["1d20", "1d20"];
  if (profile.count) {
    for (let i = 0; i < profile.multiplier; i++) result.push(`${profile.count}d${profile.faces}`);
    if (profile.extraD6) result.push(`${profile.extraD6}d6`);
    for (const p of profile.parts??[]) result.push(`${p.count}d${p.faces}`);
  }
  return result;
}

// Keep all possible branches on the original message so a GM edit or reload never rerolls.
export async function rollAttack(mode: AttackMode, source: foundry.documents.Actor, target?: LabToken,profile?:DamageProfile,interactive=true) {
  const rolls = [];
  for (const formula of formulas(mode, profile??profileFor(source, target))) {
    rolls.push(await new foundry.dice.Roll(formula).evaluate({ allowInteractive: interactive && rolls.length === 0 }));
  }
  if (mode !== "maneuver" && game.user.isGM) rolls.push(await new foundry.dice.Roll("1d100").evaluate({ allowInteractive: false }));
  return rolls;
}

export function readRolls(rolls: foundry.dice.Roll[], mode: AttackMode | undefined, damage: DamageProfile) {
  // 0.1.0 pending cards contain just the attack die and retain manual damage.
  const expected = mode ? formulas(mode, damage) : ["1d20"];
  const chance = mode && mode !== "maneuver" && rolls.at(-1)?.formula === "1d100";
  if (chance) expected.push("1d100");
  if (rolls.length !== expected.length) throw new LabError("RollMismatch");
  const values = rolls.map((roll, index) => {
    if (roll.formula !== expected[index]) throw new LabError("RollMismatch");
    if (!mode) return [roll.total];
    const [count, faces] = expected[index].split("d").map(Number);
    const [term] = roll.dice;
    if (roll.dice.length !== 1 || term.faces !== faces || term.values.length !== count ||
        term.values.some(n => !Number.isInteger(n) || n < 1 || n > faces) ||
        term.values.reduce((a, b) => a + b, 0) !== roll.total) throw new LabError("InvalidRoll");
    return term.values;
  });
  const die = values[0][0];
  if (!validDie(die)) throw new LabError("InvalidRoll");
  if (!mode || mode === "maneuver") return { die };
  const percentile = chance ? values.pop()![0] : undefined;
  const { count, faces, flat, extraD6, threshold, multiplier } = damage;
  const pool: AttackPool = {
    profile: { count, faces, flat, extraD6, threshold, multiplier },
    confirmation: values[1][0],
    groups: values.slice(2, 2 + multiplier),
    extra: damage.extraD6?values[2 + multiplier]??[]:[],
    ...(damage.parts?.length && {components:values.slice(2+multiplier+Number(!!damage.extraD6))})
  };
  return { die, pool, percentile };
}
