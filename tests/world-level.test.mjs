import { mkdtemp, readdir, readFile, rm, stat } from "node:fs/promises";
import { tmpdir } from "node:os";
import { basename, join } from "node:path";
import { ClassicLevel } from "classic-level";
import { expect, it, vi } from "vitest";
import { readLevel } from "../tools/world-level.mjs";

const copies = vi.hoisted(() => []);
vi.mock("node:fs/promises", async (importOriginal) => {
  const fs = await importOriginal();
  return {
    ...fs,
    async mkdtemp(prefix) {
      const reader = prefix.endsWith("foundry-level-");
      const directory = await fs.mkdtemp(process.env.WORLD_LEVEL_TEST_LOCAL ? basename(prefix) : prefix);
      if (reader) copies.push(directory);
      return directory;
    }
  };
});

async function fixture(rows, { compact = false, afterCompact } = {}) {
  const directory = await mkdtemp(join(tmpdir(), "foundry-fixture-"));
  try {
    const db = new ClassicLevel(directory);
    try {
      const write = entries => db.batch(entries.map(([key, value]) => value === undefined
        ? { type: "del", key }
        : { type: "put", key, value: typeof value === "string" ? value : JSON.stringify(value) }));
      await write(rows);
      if (compact) await db.compactRange("!", "~");
      if (afterCompact) await write(afterCompact);
    } finally {
      await db.close();
    }
    return new Map(await Promise.all((await readdir(directory)).map(async name => [
      name, await readFile(join(directory, name))
    ])));
  } finally {
    await rm(directory, { recursive: true, force: true });
  }
}

it("ignores only detached measured templates on an existing scene with a valid template list",async()=>{
  const entry=["!scenes.templates!S.Old",{_id:"Old"}];
  const warn=vi.spyOn(console,"warn").mockImplementation(()=>{});
  try {
    const scene=["!scenes!S",{_id:"S",templates:[]}];
    expect(await readLevel(await fixture([scene,entry]))).toEqual([{collection:"scenes",document:scene[1]}]);
    expect(warn).toHaveBeenCalledWith(expect.stringContaining("detached"),1);
    for(const rows of [[entry],[scene,["!scenes.tiles!S.Old",{_id:"Old"}]],[["!scenes!S",{_id:"S",templates:["Live"]}],entry]]) {
      await expect(readLevel(await fixture(rows))).rejects.toThrow();
    }
  } finally {warn.mockRestore();}
});

it("joins only supported roots and keeps child order, nested token deltas and inert payloads", async () => {
  const command = "throw new Error('inert synthetic macro');";
  const files = await fixture([
    ["!actors!A", { _id: "A", items: ["I2", "I1"], effects: ["E"], system: { ids: ["keep"] } }],
    ["!actors.items!A.I1", { _id: "I1", effects: ["E"] }],
    ["!actors.items!A.I2", { _id: "I2" }],
    ["!actors.effects!A.E", { _id: "E", marker: "actor" }],
    ["!actors.items.effects!A.I1.E", { _id: "E", marker: "item" }],
    ["!journal!J", { _id: "J", pages: ["P"] }],
    ["!journal.pages!J.P", { _id: "P", text: { content: "Synthetic journal" } }],
    ["!scenes!S", { _id: "S", tokens: ["T1", "T2"], sounds: ["Z"], lights: ["L"], walls: ["W"] }],
    ["!scenes.tokens!S.T1", { _id: "T1", delta: "D" }],
    ["!scenes.tokens!S.T2", { _id: "T2", delta: { items: [{ _id: "override", _t: "d" }] } }],
    ["!scenes.tokens.delta!S.T1.D", { _id: "D", items: ["I"], effects: ["E"] }],
    ["!scenes.tokens.delta.items!S.T1.D.I", { _id: "I", effects: ["E"] }],
    ["!scenes.tokens.delta.items.effects!S.T1.D.I.E", { _id: "E", marker: "delta item" }],
    ["!scenes.tokens.delta.effects!S.T1.D.E", { _id: "E", marker: "delta" }],
    ["!scenes.sounds!S.Z", { _id: "Z" }],
    ["!scenes.lights!S.L", { _id: "L" }],
    ["!scenes.walls!S.W", { _id: "W" }],
    ["!tables!R", { _id: "R", results: ["Q"] }],
    ["!tables.results!R.Q", { _id: "Q" }],
    ["!playlists!M", { _id: "M", sounds: ["N"] }],
    ["!playlists.sounds!M.N", { _id: "N" }],
    ["!folders!F", { _id: "F", folder: null }],
    ["!items!I", { _id: "I", effects: [] }],
    ["!macros!C", { _id: "C", command }],
    ["!settings!synthetic", "not even JSON; must be ignored"]
  ]);
  files.set("LOG.old", Buffer.from("not part of the database"));
  files.set("000001.dbtmp", Buffer.from("uncommitted data"));

  const before = Buffer.from(files.get("CURRENT"));
  const result = await readLevel(files);
  expect(files.get("CURRENT")).toEqual(before);
  expect(result).toEqual([
    { collection: "actors", document: {
      _id: "A",
      items: [{ _id: "I2" }, { _id: "I1", effects: [{ _id: "E", marker: "item" }] }],
      effects: [{ _id: "E", marker: "actor" }],
      system: { ids: ["keep"] }
    } },
    { collection: "folders", document: { _id: "F", folder: null } },
    { collection: "items", document: { _id: "I", effects: [] } },
    { collection: "journal", document: { _id: "J", pages: [{ _id: "P", text: { content: "Synthetic journal" } }] } },
    { collection: "macros", document: { _id: "C", command } },
    { collection: "playlists", document: { _id: "M", sounds: [{ _id: "N" }] } },
    { collection: "scenes", document: {
      _id: "S",
      tokens: [
        { _id: "T1", delta: { _id: "D", items: [{ _id: "I", effects: [{ _id: "E", marker: "delta item" }] }],
          effects: [{ _id: "E", marker: "delta" }] } },
        { _id: "T2", delta: { items: [{ _id: "override", _t: "d" }] } }
      ],
      sounds: [{ _id: "Z" }], lights: [{ _id: "L" }], walls: [{ _id: "W" }]
    } },
    { collection: "tables", document: { _id: "R", results: [{ _id: "Q" }] } }
  ]);
  await expect(stat(copies.at(-1))).rejects.toHaveProperty("code", "ENOENT");
});

it("reads a large inert string from a fragmented write batch", async () => {
  const text = "a".repeat(8 * 1024 * 1024);
  const files = await fixture([["!journal!A", { _id: "A", text }]]);
  const [entry] = await readLevel(files);
  expect(entry.document.text.length).toBe(text.length);
});

it("reads compressed SSTables and preserves inline and split adventures", async () => {
  const text = "original synthetic fixture\n".repeat(9000);
  const embedded = {
    _id: "inline", actors: [{ _id: "A", items: [{ _id: "I", effects: [{ _id: "E" }] }] }],
    journal: [{ _id: "J", pages: [{ _id: "P", text: { content: text } }] }]
  };
  const files = await fixture([
    ["!adventures!inline", embedded],
    ["!adventures!split", { _id: "split", actors: ["A"], journal: [{ _id: "J", pages: ["P"] }] }],
    ["!adventures.actors!split.A", { _id: "A", items: ["I"] }],
    ["!adventures.actors.items!split.A.I", { _id: "I", effects: ["E"] }],
    ["!adventures.actors.items.effects!split.A.I.E", { _id: "E" }],
    ["!adventures.journal.pages!split.J.P", { _id: "P" }],
    ["!macros!retired", { _id: "retired" }]
  ], { compact: true, afterCompact: [["!macros!retired", undefined]] });
  expect([...files.keys()].some(name => name.endsWith(".ldb"))).toBe(true);
  expect(await readLevel(files)).toEqual([
    { collection: "adventures", document: embedded },
    { collection: "adventures", document: {
      _id: "split", actors: embedded.actors, journal: [{ _id: "J", pages: [{ _id: "P" }] }]
    } }
  ]);
});

it("rejects aliases and incomplete or corrupt snapshots, without printing private details", async () => {
  const wal = await fixture([["!items!sample", { _id: "sample", name: "private-name" }]]);
  const manifest = wal.get("CURRENT").toString().trimEnd();
  const log = [...wal.keys()].find(name => /^\d+\.log$/u.test(name));
  const tables = await fixture([["!items!sample", { _id: "sample", name: "private-name" }]], { compact: true });
  const table = [...tables.keys()].find(name => name.endsWith(".ldb"));
  const corrupt = (source, name, offset) => {
    const bytes = Buffer.from(source.get(name));
    bytes[offset] ^= 0x10;
    return new Map(source).set(name, bytes);
  };
  const without = (source, name) => {
    const copy = new Map(source);
    copy.delete(name);
    return copy;
  };
  for (const invalid of [
    new Map(),
    new Map(wal).set("../private-name", new Uint8Array()),
    new Map(wal).set("other\\private-name", new Uint8Array()),
    new Map(wal).set("current", wal.get("CURRENT")),
    new Map(wal).set(`0${log}`, wal.get(log)),
    new Map(wal).set("CURRENT", Buffer.from(`./${manifest}\n`)),
    new Map(wal).set("CURRENT", Buffer.from(`${manifest}\n\n`)),
    new Map(wal).set("CURRENT", Buffer.from(`${manifest}\r\n`)),
    without(wal, manifest),
    without(wal, log),
    corrupt(wal, manifest, 8),
    corrupt(wal, log, wal.get(log).length - 1),
    new Map(wal).set(log, wal.get(log).subarray(0, -1)),
    without(tables, table),
    corrupt(tables, table, 0)
  ]) {
    await expect(readLevel(invalid)).rejects.toThrow(/^Invalid or incomplete LevelDB snapshot\.$/u);
  }
  expect(await readLevel(await fixture([]))).toEqual([]);
});

it("bounds the snapshot before copying any file", async () => {
  const start = copies.length;
  const files = new Map(Array.from({ length: 4097 }, (_, i) => [`extra-${i}`, new Uint8Array()]));
  await expect(readLevel(files)).rejects.toThrow("LevelDB import limit exceeded.");
  expect(copies).toHaveLength(start);
});

it("refuses a configured scratch root inside the workspace", async () => {
  const files = await fixture([]);
  const start = copies.length;
  for (const variable of ["TMPDIR", "TMP", "TEMP"]) vi.stubEnv(variable, process.cwd());
  try {
    await expect(readLevel(files)).rejects.toThrow("System temporary directory must be outside the workspace.");
    expect(copies).toHaveLength(start);
  } finally {
    vi.unstubAllEnvs();
  }
});

it.each([
  ["missing child", [["!actors!A", { _id: "A", items: ["lost"] }]]],
  ["unreferenced child", [["!actors!A", { _id: "A" }], ["!actors.items!A.I", { _id: "I" }]]],
  ["missing parent", [["!actors.items!A.I", { _id: "I" }]]],
  ["wrong ID", [["!items!I", { _id: "private-id" }]]],
  ["duplicate reference", [["!actors!A", { _id: "A", items: ["I", "I"] }], ["!actors.items!A.I", { _id: "I" }]]],
  ["conflicting inline and split records", [
    ["!actors!A", { _id: "A", items: [{ _id: "I" }] }], ["!actors.items!A.I", { _id: "I" }]
  ]],
  ["invalid JSON", [["!items!I", '{"_id":"I","name":"private name",}']]],
  ["duplicate JSON property", [["!items!I", '{"_id":"I","name":0,"\\u006eame":1}']]],
  ["prototype pollution", [["!items!I", '{"_id":"I","system":{"\\u005f_proto__":{"syntheticPollution":true}}}']]],
  ["over-deep JSON", [["!items!I", '{"_id":"I","data":' + "[".repeat(65) + "0" + "]".repeat(65) + "}"]]],
  ["over-deep embedded data", [["!adventures!A", {
    _id: "A", cards: [Array.from({ length: 8 }).reduce(cards => ({ _id: "C", cards: [cards] }), { _id: "C" })]
  }]]],
  ["unknown embedded row", [["!actors!A", { _id: "A" }], ["!actors.widgets!A.I", { _id: "I" }]]]
])("rejects %s and cleans the copy after closing", async (_, rows) => {
  const files = await fixture(rows);
  const start = copies.length;
  await expect(readLevel(files)).rejects.toThrow(
    /^(Invalid Foundry document data|LevelDB import limit exceeded|Unable to read the LevelDB snapshot)\.$/u
  );
  expect(Object.hasOwn(Object.prototype, "syntheticPollution")).toBe(false);
  expect(copies.slice(start)).toHaveLength(1);
  await expect(stat(copies[start])).rejects.toHaveProperty("code", "ENOENT");
});
