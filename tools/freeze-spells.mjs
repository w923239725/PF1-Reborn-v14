import { readFileSync, writeFileSync } from "node:fs";
import { createHash } from "node:crypto";
import assert from "node:assert/strict";

// One-time freeze from the approved table and a v11.11 ID/name/class index.
const index = JSON.parse(readFileSync(process.argv[2], "utf8"));
const classes = ["bard", "cleric", "druid", "paladin", "ranger", "sorcerer", "wizard"];
const rows = readFileSync("docs/archive/m2-spell-candidates.md", "utf8").split("\n").filter(s => s.startsWith("| `"));
const spells = rows.map(line => {
  const row = line.split("|").slice(1, -1).map(s => s.trim());
  const id = row[0].slice(1, -1);
  const legacy = index[id];
  assert.match(legacy.id, /^[a-zA-Z0-9]{16}$/);
  const bindings = classes.flatMap((book, i) => {
    if (row[3 + i] === "-") return Number.isInteger(legacy.classes[book]) ? [{ book, level: legacy.classes[book] }] : [];
    const [rank, level] = row[3 + i].split("/").map(Number);
    assert.equal(legacy.classes[book], level);
    return [{ book, level, rank }];
  });
  const docId = createHash("sha256").update(`pf1-reborn.spells.${id}`).digest("hex").slice(0, 16);
  return { id, docId, name: row[1], cn: row[2], source: row[10], tier: row[11].slice(0, 2),
    legacyId: legacy.id, legacyName: legacy.name, bindings };
});
assert.equal(new Set(spells.map(s => s.id)).size, 128);
assert.equal(spells.flatMap(s => s.bindings).filter(b => b.rank).length, 210);
writeFileSync("src/spells/frozen.json", `[\n${spells.map(row => "  " + JSON.stringify(row)).join(",\n")}\n]\n`);
