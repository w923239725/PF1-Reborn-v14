import { expect, it } from "vitest";
import { baseSlots, knownLimit } from "../src/character/progression";
import { classes } from "../src/spells/schema";

// Independent PFSRD fixtures: https://rules.moddable.games/pathfinder-1e/rules/
// Each string is one spell rank, with one cell for each class level from 1 to 20.
const prepared = [
  "34444444444444444444",
  "12233344444444444444",
  "--122333444444444444",
  "----1223334444444444",
  "------12233344444444",
  "--------122333444444",
  "----------1223334444",
  "------------12233344",
  "--------------122334",
  "----------------1234",
];
const paladinRanger = [
  "--------------------",
  "---01111222233334444",
  "------01111222233334",
  "---------01111222233",
  "------------01111223",
];
const daily = {
  bard: [
    "45666666666666666666",
    "12334444555555555555",
    "---12334444555555555",
    "------12334444555555",
    "---------12334444555",
    "------------12334455",
    "---------------12345",
  ],
  cleric: prepared,
  druid: prepared,
  paladin: paladinRanger,
  ranger: paladinRanger,
  sorcerer: [
    "45566778899999999999",
    "34566666666666666666",
    "---34566666666666666",
    "-----345666666666666",
    "-------3456666666666",
    "---------34566666666",
    "-----------345666666",
    "-------------3456666",
    "---------------34566",
    "-----------------346",
  ],
  wizard: prepared,
};
const known = {
  bard: [
    "45666666666666666666",
    "23444455556666666666",
    "---23444455556666666",
    "------23444455556666",
    "---------23444455556",
    "------------23444455",
    "---------------23445",
  ],
  sorcerer: [
    "45566778899999999999",
    "22334455555555555555",
    "---12233445555555555",
    "-----122334444444444",
    "-------1223344444444",
    "---------12233444444",
    "-----------122333333",
    "-------------1223333",
    "---------------12233",
    "-----------------123",
  ],
};

function expected(columns, level) {
  return Array.from({ length: 10 }, (_, rank) => {
    if (level === 0 || !columns?.[rank]) return -1;
    const cell = columns[rank][level - 1];
    return cell === "-" ? -1 : Number(cell);
  });
}

it.each(classes)("%s matches both reference progressions at every level", book => {
  for (let level = 0; level <= 20; level++) {
    expect(baseSlots(book, level), `daily slots at level ${level}`).toEqual(expected(daily[book], level));
    expect(knownLimit(book, level), `spells known at level ${level}`).toEqual(expected(known[book], level));
  }
});

it.each(["paladin", "ranger"])("%s unlocks each rank before gaining a base slot", book => {
  for (const [rank, level] of [[1, 4], [2, 7], [3, 10], [4, 13]]) {
    expect(baseSlots(book, level - 1)[rank]).toBe(-1);
    expect(baseSlots(book, level)[rank]).toBe(0);
    expect(baseSlots(book, level + 1)[rank]).toBe(1);
  }
});

it.each([
  ["bard", 6, 16, 1, 2],
  ["cleric", 9, 17, 1, -1],
  ["druid", 9, 17, 1, -1],
  ["sorcerer", 9, 18, 3, 1],
  ["wizard", 9, 17, 1, -1],
])("%s first unlocks its highest rank (%i) at class level %i", (book, rank, level, slots, spells) => {
  expect(baseSlots(book, level - 1)[rank]).toBe(-1);
  expect(knownLimit(book, level - 1)[rank]).toBe(-1);
  expect(baseSlots(book, level)[rank]).toBe(slots);
  expect(knownLimit(book, level)[rank]).toBe(spells);
});

const progressions = Object.entries({ baseSlots, knownLimit });

it.each(progressions)("%s rejects invalid class names and levels", (_name, progression) => {
  for (const book of ["", "Bard", "fighter", "__proto__", "constructor", null, undefined, 1, ["bard"]]) {
    expect(() => progression(book, 1)).toThrow(RangeError);
  }
  for (const level of [-1, 21, 1.5, NaN, Infinity, "1", null, undefined]) {
    expect(() => progression("bard", level)).toThrow(RangeError);
  }
});

it.each(progressions)("%s returns independently mutable results", (_name, progression) => {
  for (const [book, level, cantrips] of [["sorcerer", 1, 4], ["ranger", 0, -1]]) {
    progression(book, level)[0] = 99;
    expect(progression(book, level)[0]).toBe(cantrips);
  }
});
