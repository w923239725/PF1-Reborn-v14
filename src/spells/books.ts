import { byId } from "./catalog";
import { extensionId } from "../governance/sources";
import { metaAvailable, planSpell, restrictedUsed, sameMeta } from "./metamagic";
import type { Meta, Preparation } from "./meta-contract";
import { binding, isBook } from "./schema";
import type { Book, CatalogRow } from "./schema";

export interface Slot {
  capacity: number;
  preparedAt?: number;
  known?: string[];
  special?: string;
  prepared: string[];
  spent: { id: string; spell: string; meta?: Meta[] }[];
  metamagic?: Preparation[];
}
export type Books = Record<string, Slot>;
export type Debit = { id: string; book: Book; spell: string; level: number; meta?: Meta[] };
export const spontaneous = (book: Book) => book === "bard" || book === "sorcerer";
export const slotKey = (book: Book, level: number) => `${book}-${level}`;

export function slot(capacity: number, prepared: string[], book: Book, level: number, metamagic?: Preparation[],historical=false): Slot {
  const variants = metamagic === undefined ? [] : metamagic;
  if (!isBook(book) || !Number.isInteger(level) || level < 0 || level > 9 ||
      !Number.isInteger(capacity) || capacity < 0 || capacity > 99 || !Array.isArray(prepared) || !Array.isArray(variants) ||
      prepared.length + variants.length > capacity || (spontaneous(book) && (prepared.length || variants.length)) ||
      prepared.some(id => !(byId.get(id)?.bindings.some(b => b.book === book && b.level === level) ??
        (historical && !!extensionId(id))))) {
    throw new RangeError("Invalid preparation");
  }
  const normalized = variants.map(p => {
    const spell = byId.get(p?.spell);
    if (!spell) throw new RangeError("Invalid preparation");
    const plan = planSpell(spell,book,1,p.meta);
    if (plan.level !== level) throw new RangeError("Invalid preparation");
    return {spell:spell.id,meta:plan.meta};
  });
  return {capacity,prepared,spent:[],...(metamagic !== undefined && {metamagic:normalized})};
}

function checkedRow(row: Slot, book: Book, level: number) {
  slot(row.capacity,row.prepared,book,level,row.metamagic,true);
  if (!Array.isArray(row.spent) || new Set(row.spent.map(s => s.id)).size !== row.spent.length ||
      row.spent.some(s => {
        const spell = byId.get(s.spell);
        if (!spell && s.id && !s.meta && extensionId(s.spell)) return false;
        return !s.id || !spell || (s.meta === undefined ?
          !spell.bindings.some(b => b.book === book && b.level === level) :
          planSpell(spell,book,1,s.meta).level !== level);
      })) throw new RangeError("Invalid slot receipt");
}

export function available(row: Slot | undefined, book: Book, spell: CatalogRow) {
  const { level } = binding(spell, book);
  if (!row) return 0;
  checkedRow(row,book,level);
  if (row.known && (spontaneous(book) || book==="wizard") && !row.known.includes(spell.id)) return 0;
  const count = spontaneous(book) ? row.capacity :
    row.prepared.filter(id => id === spell.id).length+Number(row.special===spell.id);
  if (!level) return count ? Infinity : 0;
  const remaining = count - row.spent.filter(s => spontaneous(book) || (s.meta === undefined && s.spell === spell.id)).length;
  const specialUsed = restrictedUsed(row);
  const ordinary = Math.max(0,row.capacity - (row.spent.length-Number(specialUsed)));
  return Math.max(0,Math.min(remaining,ordinary+Number(row.special===spell.id && !specialUsed)));
}

export function spendSlot(row: Slot | undefined, debit: Debit, restore = false, books?: Books): Slot {
  const {book,level,id} = debit;
  const spell = byId.get(debit.spell);
  if (!row || !spell || !id) throw new RangeError("Invalid spell slot");
  const plan = debit.meta === undefined ? undefined : planSpell(spell,book,1,debit.meta);
  if ((plan?.level ?? binding(spell,book).level) !== level) throw new RangeError("Invalid spell slot");
  checkedRow(row,book,level);
  const old = row.spent.find(s => s.id === id);
  if (restore) {
    if (!old || old.spell !== spell.id || !sameMeta(old.meta,plan?.meta)) throw new RangeError("Slot already restored or changed");
    return {...row,spent:row.spent.filter(s => s.id !== id)};
  }
  if (old || (plan ? metaAvailable({...books,[slotKey(book,level)]:row},book,spell,plan.meta) :
    available(row,book,spell)) <= 0) throw new RangeError("Unavailable slot");
  return {...row,spent:[...row.spent,{id,spell:spell.id,...(plan && {meta:plan.meta})}]};
}
