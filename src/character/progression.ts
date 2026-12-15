import type { Book } from "../spells/schema";

type Progression = readonly (readonly number[])[];

// Core Rulebook class tables (daily slots and spells known):
// https://aonprd.com/ClassDisplay.aspx?ItemName=Bard
// https://aonprd.com/ClassDisplay.aspx?ItemName=Cleric
// https://aonprd.com/ClassDisplay.aspx?ItemName=Druid
// https://aonprd.com/ClassDisplay.aspx?ItemName=Paladin
// https://aonprd.com/ClassDisplay.aspx?ItemName=Ranger
// https://aonprd.com/ClassDisplay.aspx?ItemName=Sorcerer
// https://aonprd.com/ClassDisplay.aspx?ItemName=Wizard
//
// Rows run from class level 1 to 20. Missing ranks are locked; zero is not.
// Cleric, druid and wizard share this table once domain and school slots are omitted.
const prepared: Progression = [
  [3, 1],
  [4, 2],
  [4, 2, 1],
  [4, 3, 2],
  [4, 3, 2, 1],
  [4, 3, 3, 2],
  [4, 4, 3, 2, 1],
  [4, 4, 3, 3, 2],
  [4, 4, 4, 3, 2, 1],
  [4, 4, 4, 3, 3, 2],
  [4, 4, 4, 4, 3, 2, 1],
  [4, 4, 4, 4, 3, 3, 2],
  [4, 4, 4, 4, 4, 3, 2, 1],
  [4, 4, 4, 4, 4, 3, 3, 2],
  [4, 4, 4, 4, 4, 4, 3, 2, 1],
  [4, 4, 4, 4, 4, 4, 3, 3, 2],
  [4, 4, 4, 4, 4, 4, 4, 3, 2, 1],
  [4, 4, 4, 4, 4, 4, 4, 3, 3, 2],
  [4, 4, 4, 4, 4, 4, 4, 4, 3, 3],
  [4, 4, 4, 4, 4, 4, 4, 4, 4, 4],
];

const paladinRanger: Progression = [
  [],
  [],
  [],
  [-1, 0],
  [-1, 1],
  [-1, 1],
  [-1, 1, 0],
  [-1, 1, 1],
  [-1, 2, 1],
  [-1, 2, 1, 0],
  [-1, 2, 1, 1],
  [-1, 2, 2, 1],
  [-1, 3, 2, 1, 0],
  [-1, 3, 2, 1, 1],
  [-1, 3, 2, 2, 1],
  [-1, 3, 3, 2, 1],
  [-1, 4, 3, 2, 1],
  [-1, 4, 3, 2, 2],
  [-1, 4, 3, 3, 2],
  [-1, 4, 4, 3, 3],
];

// Bard and sorcerer daily rows start at rank 1; rank 0 comes from spells known.
const dailySlots: Record<Book, Progression> = {
  bard: [
    [1],
    [2],
    [3],
    [3, 1],
    [4, 2],
    [4, 3],
    [4, 3, 1],
    [4, 4, 2],
    [5, 4, 3],
    [5, 4, 3, 1],
    [5, 4, 4, 2],
    [5, 5, 4, 3],
    [5, 5, 4, 3, 1],
    [5, 5, 4, 4, 2],
    [5, 5, 5, 4, 3],
    [5, 5, 5, 4, 3, 1],
    [5, 5, 5, 4, 4, 2],
    [5, 5, 5, 5, 4, 3],
    [5, 5, 5, 5, 5, 4],
    [5, 5, 5, 5, 5, 5],
  ],
  cleric: prepared,
  druid: prepared,
  paladin: paladinRanger,
  ranger: paladinRanger,
  sorcerer: [
    [3],
    [4],
    [5],
    [6, 3],
    [6, 4],
    [6, 5, 3],
    [6, 6, 4],
    [6, 6, 5, 3],
    [6, 6, 6, 4],
    [6, 6, 6, 5, 3],
    [6, 6, 6, 6, 4],
    [6, 6, 6, 6, 5, 3],
    [6, 6, 6, 6, 6, 4],
    [6, 6, 6, 6, 6, 5, 3],
    [6, 6, 6, 6, 6, 6, 4],
    [6, 6, 6, 6, 6, 6, 5, 3],
    [6, 6, 6, 6, 6, 6, 6, 4],
    [6, 6, 6, 6, 6, 6, 6, 5, 3],
    [6, 6, 6, 6, 6, 6, 6, 6, 4],
    [6, 6, 6, 6, 6, 6, 6, 6, 6],
  ],
  wizard: prepared,
};

// Base class-table limits, excluding extra spells such as sorcerer bloodline grants.
const spellsKnown: Partial<Record<Book, Progression>> = {
  bard: [
    [4, 2],
    [5, 3],
    [6, 4],
    [6, 4, 2],
    [6, 4, 3],
    [6, 4, 4],
    [6, 5, 4, 2],
    [6, 5, 4, 3],
    [6, 5, 4, 4],
    [6, 5, 5, 4, 2],
    [6, 6, 5, 4, 3],
    [6, 6, 5, 4, 4],
    [6, 6, 5, 5, 4, 2],
    [6, 6, 6, 5, 4, 3],
    [6, 6, 6, 5, 4, 4],
    [6, 6, 6, 5, 5, 4, 2],
    [6, 6, 6, 6, 5, 4, 3],
    [6, 6, 6, 6, 5, 4, 4],
    [6, 6, 6, 6, 5, 5, 4],
    [6, 6, 6, 6, 6, 5, 5],
  ],
  sorcerer: [
    [4, 2],
    [5, 2],
    [5, 3],
    [6, 3, 1],
    [6, 4, 2],
    [7, 4, 2, 1],
    [7, 5, 3, 2],
    [8, 5, 3, 2, 1],
    [8, 5, 4, 3, 2],
    [9, 5, 4, 3, 2, 1],
    [9, 5, 5, 4, 3, 2],
    [9, 5, 5, 4, 3, 2, 1],
    [9, 5, 5, 4, 4, 3, 2],
    [9, 5, 5, 4, 4, 3, 2, 1],
    [9, 5, 5, 4, 4, 4, 3, 2],
    [9, 5, 5, 4, 4, 4, 3, 2, 1],
    [9, 5, 5, 4, 4, 4, 3, 3, 2],
    [9, 5, 5, 4, 4, 4, 3, 3, 2, 1],
    [9, 5, 5, 4, 4, 4, 3, 3, 3, 2],
    [9, 5, 5, 4, 4, 4, 3, 3, 3, 3],
  ],
};

function validate(book: Book, level: number) {
  if (typeof book !== "string" || !Object.hasOwn(dailySlots, book))
    throw new RangeError("Invalid spellbook");
  if (!Number.isInteger(level) || level < 0 || level > 20)
    throw new RangeError("Class level must be an integer from 0 to 20");
}

function padRanks(row: readonly number[] = []): number[] {
  return Array.from({ length: 10 }, (_, rank) => row[rank] ?? -1);
}

export function baseSlots(book: Book, level: number): number[] {
  validate(book, level);
  const row = dailySlots[book][level - 1] ?? [];
  const cantrips = spellsKnown[book]?.[level - 1]?.[0];
  return padRanks(cantrips === undefined ? row : [cantrips, ...row]);
}

export function knownLimit(book: Book, level: number): number[] {
  validate(book, level);
  return padRanks(spellsKnown[book]?.[level - 1]);
}
