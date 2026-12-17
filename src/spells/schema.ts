import frozen from "./frozen.json";
import { sizeSpells } from "./size";
import { parseCoreSpells } from "../content/crb3";
import type { EnergyType } from "../rules/mitigation";

export const classes = ["bard", "cleric", "druid", "paladin", "ranger", "sorcerer", "wizard"] as const;
export type Book = typeof classes[number];
export type Save = "fort" | "ref" | "will";
export type Tier = "L1" | "L2" | "L3" | "L4";
export type ClassSpellBinding = { book: Book; level: number; rank?: number };
export interface CatalogRow {
  id: string; docId: string; name: string; cn: string; source: string; tier: Tier;
  legacyId: string; legacyName: string; bindings: ClassSpellBinding[];
}

export function isBook(v: unknown): v is Book { return classes.some(k => k === v); }
function checkRow(row: typeof frozen[number]): row is CatalogRow {
  return ["L1", "L2", "L3", "L4"].includes(row.tier) && row.bindings.every(b =>
    isBook(b.book) && Number.isInteger(b.level) && b.level >= 0 && b.level <= 9 &&
    (b.rank === undefined || (Number.isInteger(b.rank) && b.rank >= 1 && b.rank <= 30)));
}
export const baseline: CatalogRow[] = frozen.map(row => {
  if (!checkRow(row)) throw new Error(`Invalid spell: ${row.id}`);
  return row;
});
export const supplements=parseCoreSpells(classes);
export const availableSpells:CatalogRow[]=[...baseline,...sizeSpells,...supplements];
export type Duration = number | "round/level" | "minute/level" | "10min/level" | "hour/level" |
  "day/level" | "manual" | "concentration";
export type Stat = "attack" | "damage" | "ac" | "save" | "ref" | "skill" | "fearSave" |
  "speed" | "halfSpeed" | "extraAttack" | "staggered" | "resist" | "absorb" | "missileImmunity" |
  "fearImmunity" | "perception" | "strength" | "size" | "critical" | "temp" | "negativeLevels" | "dazed" | "guidance";
export type Scale = number | { per: number; cap: number; min?: number; base?: number; factor?: number; offset?: number } |
  { steps: [number, number][] };
export interface Modifier {
  stats: Stat[];
  type: string;
  value: Scale;
  filter?: "natural" | "melee" | "bow" | "ranged" | "enemy" | "ally" | "marked";
}
type Common = {
  en: string; zh: string; duration: Duration;
  action?: "standard" | "swift" | "immediate" | "full" | "manual";
};
export type Automatic = Common & {
  body?:1|-1;
  kind: "auto"; target: "self" | "one" | "many";
  save?: Save; sr?: boolean; touch?: boolean;
  check?: "half" | "negate" | "partial";
  dice?: { count: Scale; faces: number; bonus?: Scale };
  damage?: EnergyType | "split" | "force" | "untyped" | "negative";
  missiles?: boolean;
  successDice?: { count: Scale; faces: number };
  healing?: Scale | "dice";
  cleanse?: boolean;
  undead?: boolean;
  chooseEnergy?: boolean;
  modifiers?: Modifier[];
  counter?: string;
  region?: boolean;
};
export type Assisted = Common & {
  onFailedSave?:import("../rules/encounter").Condition;
  kind: "assist";
  aid: "save" | "check" | "region" | "condition" | "roll" | "choice";
  save?: Save; sr?: boolean; radius?: number;
  roll?: string | Automatic["dice"]; condition?: string;
};
export type Recipe = Automatic | Assisted | (Common & { kind: "record" | "manual" });
export type Recipes = Record<string, Recipe>;
export type SpellDefinition = CatalogRow & { rule: Recipe };

export function supportsInnate(rule:Recipe):rule is Automatic|Assisted {
  if (rule.action==="manual" || rule.action==="immediate") return false;
  return rule.kind==="auto" ? !rule.body && !rule.chooseEnergy : rule.kind==="assist" && !!rule.onFailedSave;
}

export function spellIndexName(spell:CatalogRow) {
  // Only this frozen entry predates the numeric AoN summoning keys.
  return spell.id==="summon-monster-3"?"Summon Monster 3":spell.legacyName;
}

export function checkedDefinition(spell:SpellDefinition) {
  const {id,tier,rule}=spell;
  if (({auto:"L1",assist:"L2",record:"L3",manual:"L4"})[rule.kind]!==tier ||
      !rule.zh.trim() || !rule.en.trim()) throw new Error(`Recipe mismatch: ${id}`);
  return spell;
}
export function definitions(recipes: Recipes) {
  return Object.entries(recipes).map(([id, rule]): SpellDefinition => {
    const row = baseline.find(r => r.id === id);
    if (!row) throw new Error(`Recipe mismatch: ${id}`);
    return checkedDefinition({...row,rule});
  });
}

export function binding(spell: CatalogRow, book: Book) {
  const match = spell.bindings.find(b => b.book === book);
  if (!match) throw new RangeError("Spell not available to this class");
  return match;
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

export function rounds(duration: Duration, cl: number) {
  if (typeof duration === "number") return duration;
  if (duration === "manual" || duration === "concentration") return null;
  return cl * ({ "round/level": 1, "minute/level": 10, "10min/level": 100, "hour/level": 600, "day/level": 14400 })[duration];
}
