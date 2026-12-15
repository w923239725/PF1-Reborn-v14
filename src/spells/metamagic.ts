import type { Books, Slot } from "./books";
import { adjustments } from "./meta-contract";
import type { CastPlan, Meta } from "./meta-contract";
import { binding, rounds } from "./schema";
import type { Book, SpellDefinition } from "./schema";

const order = Object.keys(adjustments) as Meta[];
const combinations = order.reduce<Meta[][]>((sets,key) => [...sets,...sets.map(set => [...set,key])], [[]]).slice(1);

export function canonicalMeta(meta: Meta[]): Meta[] {
  if (!Array.isArray(meta) || !meta.length) throw new RangeError("Invalid metamagic");
  const sorted = order.filter(key => meta.includes(key));
  if (sorted.length !== meta.length) throw new RangeError("Invalid metamagic");
  return sorted;
}

export function sameMeta(a?: Meta[], b?: Meta[]) {
  return a === undefined || b === undefined ? a === b :
    a.length === b.length && b.every(key => a.includes(key));
}

export function planSpell(spell: SpellDefinition, book: Book, cl: number, meta: Meta[]): CastPlan {
  const selected = canonicalMeta(meta);
  const { level:base } = binding(spell,book);
  const level = selected.reduce((n,key) => n + adjustments[key],base);
  const rule = spell.rule;
  if (level > 9 || !Number.isInteger(cl) || cl < 1 || cl > 20 || rule.kind !== "auto" ||
      (rule.action && rule.action !== "standard")) throw new RangeError("Unsupported metamagic");
  const normal = rounds(rule.duration,cl);
  const extend = selected.includes("extend");
  const duration = normal === null ? null : normal * (extend ? 2 : 1);
  if (duration === null || !Number.isSafeInteger(duration) || duration < 0 ||
      (extend && (!duration || rule.damage || rule.healing)) ||
      ((selected.includes("empower") || selected.includes("maximize")) &&
        (!rule.dice || rule.missiles || rule.successDice || rule.damage === "negative" ||
         (!rule.damage && rule.healing !== "dice")))) throw new RangeError("Unsupported metamagic");
  return {meta:selected,base,level,action:selected.includes("quicken") ? "swift" :
    book === "bard" || book === "sorcerer" ? "full" : "standard",duration};
}

export function variableTotal(rolled: number, maximum: number, meta: Meta[]): number {
  const empowered = meta.includes("empower");
  if (meta.includes("maximize")) return maximum + (empowered ? Math.floor(rolled / 2) : 0);
  return rolled + (empowered ? Math.floor(rolled / 2) : 0);
}

export function restrictedUsed(row: Slot) {
  return !!row.special && row.spent.some(s => s.meta === undefined && s.spell === row.special);
}

function eligible(spell: SpellDefinition, book: Book, meta: Meta[]) {
  // Eligibility does not depend on the caster's level; the actual cast supplies it.
  try { return planSpell(spell,book,1,meta); }
  catch (error) {
    if (!(error instanceof RangeError)) throw error;
    return null;
  }
}

export function metaPlans(spell: SpellDefinition, book: Book): CastPlan[] {
  return combinations.flatMap(meta => eligible(spell,book,meta) ?? []);
}

export function metaAvailable(books: Books, book: Book, spell: SpellDefinition, meta: Meta[]): number {
  const plan = eligible(spell,book,meta);
  if (!plan) return 0;
  const row = books[`${book}-${plan.level}`];
  if (!row?.capacity) return 0;
  const known = books[`${book}-${plan.base}`]?.known;
  if (book === "bard" || book === "sorcerer") {
    return known?.includes(spell.id) ? Math.max(0,row.capacity - row.spent.length) : 0;
  }
  if (book === "wizard" && known && !known.includes(spell.id)) return 0;
  const prepared = row.metamagic?.filter(p => p.spell === spell.id && sameMeta(p.meta,plan.meta)).length ?? 0;
  const used = row.spent.filter(s => s.spell === spell.id && sameMeta(s.meta,plan.meta)).length;
  const ordinary = row.capacity - row.spent.length + Number(restrictedUsed(row));
  return Math.max(0,Math.min(prepared - used,ordinary));
}

export function metaChoices(books: Books, book: Book, spell: SpellDefinition): Meta[][] {
  return combinations.flatMap(meta => metaAvailable(books,book,spell,meta) > 0 ? [[...meta]] : []);
}
