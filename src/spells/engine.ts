import { heal, validDie } from "../rules/encounter";
import type { Condition } from "../rules/encounter";
import { energyTypes, mitigate } from "../rules/mitigation";
import type { EnergyType } from "../rules/mitigation";
import { rounds } from "./schema";
import { stacksBySource } from "../providers";
import type { Assisted, Modifier, Scale, SpellDefinition, Stat } from "./schema";

export interface SpellInput {
  penetrationBonus?:number;
  attackDamage?:number;
  cl: number; dc: number; caster: string; subject: string; allied: boolean;
  hp: number; max: number; undead: boolean; sr: number; save: number | null; touch: number | null;
  attack: number; penetration: number; saveDie: number; attackDie: number;
  amount: number; partial: number; energy: EnergyType; resist: number; immune: boolean;
  missileImmune: boolean; favored: number;
}
export interface Bonus {
  source: string; stat: Stat; type: string; value: number; filter?: Modifier["filter"]; energy?: EnergyType;
}
export interface Grant {
  body?:1|-1;
  recipient?: string;
  condition?: Condition;
  caster: string; subject: string; spell: string; rounds: number | null; bonuses: Bonus[];
}
export interface Outcome {
  subject: string; hit?: boolean; resisted?: boolean; saved?: boolean;
  damage: { type: string; amount: number }[];
  healing: number; grant?: Grant; cleanse?: boolean; counter?: string;
}

export function scale(v: Scale, cl: number) {
  if (!Number.isInteger(cl) || cl < 1 || cl > 20) throw new RangeError("Caster level");
  if (typeof v === "number") return v;
  if ("steps" in v) {
    const step = v.steps.filter(([level]) => cl >= level).at(-1);
    if (!step) throw new RangeError("Missing level");
    return step[1];
  }
  const value = (v.base ?? 0) + Math.floor((cl + (v.offset ?? 0)) / v.per) * (v.factor ?? 1);
  return Math.max(v.min ?? 0, Math.min(value, v.cap));
}

export function assistedFormula(roll:NonNullable<Assisted["roll"]>,cl:number) {
  if (typeof roll==="string") return roll.replaceAll("@cl",String(cl));
  const extra=scale(roll.bonus??0,cl);
  return `${scale(roll.count,cl)}d${roll.faces}${extra?` + ${extra}`:""}`;
}

export function resolveSpell(spell: SpellDefinition, t: SpellInput): Outcome {
  const r = spell.rule;
  const out: Outcome = { subject: t.subject, healing: 0, damage: [] };
  if (!t.subject || !t.caster || !Number.isInteger(t.cl) || t.cl < 1 || t.cl > 20) throw new RangeError("Invalid target");
  const duration = rounds(r.duration, t.cl);
  const grant: Grant = { caster: t.caster, subject: t.subject, spell: spell.id, rounds: duration, bonuses: [] };
  if (r.kind !== "auto") {
    if (duration !== 0) out.grant = grant;
    return out;
  }
  if (r.target === "self" && t.caster !== t.subject) throw new RangeError("Personal spell");
  if (![t.hp, t.max, t.dc, t.sr, t.amount, t.partial, t.attack, t.favored].every(Number.isSafeInteger) ||
      t.amount < 0 || t.partial < 0 || t.sr < 0 || t.dc < 1 || !validDie(t.saveDie) ||
      !validDie(t.penetration) || !validDie(t.attackDie)) throw new RangeError("Invalid spell input");
  const hostileHealing = r.undead && t.undead;
  if (r.touch || (hostileHealing && r.target==="one")) {
    if (t.touch === null || !Number.isSafeInteger(t.touch)) throw new RangeError("Missing touch AC");
    out.hit = t.attackDie === 20 || (t.attackDie !== 1 && t.attackDie + t.attack >= t.touch);
    if (!out.hit) return out;
  }
  if (t.caster!==t.subject && (r.sr || hostileHealing)) {
    out.resisted = t.penetration + t.cl + (t.penetrationBonus??0) < t.sr;
    if (out.resisted) return out;
  }
  if (r.save && (!r.healing || hostileHealing)) {
    if (t.save === null || !Number.isSafeInteger(t.save)) throw new RangeError("Missing save");
    out.saved = t.saveDie === 20 || (t.saveDie !== 1 && t.saveDie + t.save >= t.dc);
    if (out.saved && r.check === "negate") return out;
  }
  if (r.counter) out.counter = r.counter;
  const healing = r.healing === "dice" ? t.amount : r.healing ? scale(r.healing, t.cl) : 0;
  // An attack bonus modifies HP damage, not healing or the number of levels drained.
  const extra=out.hit && (hostileHealing || r.damage && r.damage!=="negative")?t.attackDamage??0:0;
  if (!Number.isSafeInteger(extra)) throw new RangeError("Invalid attack damage bonus");
  const raw = Math.max(0,(hostileHealing ? healing : t.amount)+extra);
  const amount = out.saved ? r.check === "partial" ? Math.max(0,t.partial+extra) : Math.floor(raw / 2) : raw;
  const energy = (type: EnergyType, n: number) => out.damage.push({
    type, amount: mitigate(n, { type, amount: t.resist, immune: t.immune }, false)
  });
  const element=energyTypes.find(type=>type===r.damage);
  if (hostileHealing) out.damage.push({ type: "positive", amount: r.cleanse ? Math.min(amount, Math.max(0, t.hp - 1)) : amount });
  else if (r.healing) {
    out.healing = heal(t.hp, t.max, healing) - t.hp;
    if (r.cleanse) out.cleanse = true;
  } else if (r.damage === "split") {
    energy("fire", Math.floor(amount / 2));
    out.damage.push({ type: "divine", amount: Math.ceil(amount / 2) });
  } else if (element) energy(element, amount);
  else if (r.damage === "negative") {
    grant.rounds = t.undead ? 600 : Math.min(15,t.cl) * 600;
    if (t.undead) grant.bonuses.push({ source: spell.id, stat: "temp", type: "negative", value: amount * 5 });
    else {
      grant.bonuses.push({ source: spell.id, stat: "negativeLevels", type: "drain", value: amount });
      out.damage.push({ type: "drain", amount: amount * 5 });
    }
  } else if (r.damage) out.damage.push({ type: r.damage, amount: r.missiles && t.missileImmune ? 0 : amount });
  for (const mod of r.modifiers ?? []) {
    if ((mod.filter === "ally" && !t.allied) || (mod.filter === "enemy" && t.allied)) continue;
    for (const stat of mod.stats) {
      if (stat === "dazed" && out.saved) continue;
      const bonus: Bonus = { source: spell.id, stat, type: mod.type, value: mod.filter === "marked" ? t.favored : scale(mod.value, t.cl) };
      if (mod.filter && !["ally", "enemy"].includes(mod.filter)) bonus.filter = mod.filter;
      if (r.chooseEnergy) bonus.energy = t.energy;
      grant.bonuses.push(bonus);
    }
  }
  if (r.body) grant.body=r.body;
  if (grant.bonuses.length || grant.body) out.grant = grant;
  return out;
}

export interface Context { filters?: Modifier["filter"][]; energy?: EnergyType }

export function stacked(bonuses: Bonus[], stat: Stat | Stat[], context: Context = {}) {
  const byType = new Map<string, number>();
  let drain = 0;
  for (const b of bonuses) {
    if (Array.isArray(stat) ? !stat.includes(b.stat) : b.stat !== stat) continue;
    if ((b.energy && b.energy !== context.energy) || (b.filter && !context.filters?.includes(b.filter))) continue;
    if (b.stat === "negativeLevels") { drain += b.value; continue; }
    const stacks = b.value < 0 || b.type === "dodge" || b.type === "untyped" || stacksBySource(b.type);
    const key = `${b.type}:${Math.sign(b.value)}:${stacks ? b.source : ""}`;
    if (Math.abs(b.value) > Math.abs(byType.get(key) ?? 0)) byType.set(key, b.value);
  }

  return [...byType.values()].reduce((a, b) => a + b, drain);
}

export function speed(base: number, bonuses: Bonus[]) {
  const increased = base + Math.min(base, stacked(bonuses, "speed"));
  return stacked(bonuses, "halfSpeed") ? Math.floor(increased / 10) * 5 : increased;
}
