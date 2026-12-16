import { execFileSync } from "node:child_process";
import { randomUUID } from "node:crypto";
import { readdir, readFile, rm } from "node:fs/promises";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { ClassicLevel } from "classic-level";
import { unzipSync } from "fflate";
import { describe, expect, it } from "vitest";

const source = fileURLToPath(new URL("../integrations/pf1-reborn-sample-pack/", import.meta.url));
const id = "pf1-reborn-sample-pack";
const manifest = JSON.parse(await readFile(join(source, "module.json"), "utf8"));
const content = manifest.flags["pf1-reborn"].contentPack;

describe("standalone Field Notes module", () => {
  it("exposes only the bilingual content contract, with one entry per document type", () => {
    expect(manifest).not.toHaveProperty("esmodules");
    expect(manifest).not.toHaveProperty("scripts");
    expect(manifest.packs.map(({ name, type, system, ownership }) => ({ name, type, system, ownership }))).toEqual([
      { name: "items", type: "Item", system: "pf1-reborn", ownership: { PLAYER: "OBSERVER" } },
      { name: "actors", type: "Actor", system: "pf1-reborn", ownership: { PLAYER: "OBSERVER" } }
    ]);
    expect(content).toEqual({
      version: 1, sourcePack: id, sourceBook: { id: "sample", en: "Field Notes", cn: "野外笔记" },
      entries: expect.any(Array)
    });
    expect(content.entries.map(({ type }) => type).sort()).toEqual(["class", "feat", "gear", "npc", "race", "skill", "spell", "trait"]);
    for (const { type, ...entry } of content.entries) {
      expect(entry).toEqual({
        pack: type === "npc" ? "actors" : "items",
        docId: expect.stringMatching(/^[A-Za-z0-9]{16}$/),
        contentId: expect.stringMatching(/^pf1-reborn-sample-pack--[a-z]+$/),
        sourcePage: "p. 1",
        ...(type === "gear" ? { subtype: "gear" } : {}),
        en: { name: expect.stringMatching(/\S/), description: expect.stringMatching(/^[^<>]+$/) },
        cn: { name: expect.stringMatching(/\p{Script=Han}/u), description: expect.stringMatching(/^[^<>]+$/) },
        ...(type === "spell" ? { bindings: [{ book: "wizard", level: 1 }] } : {})
      });
    }
    expect(new Set(content.entries.map(({ docId }) => docId)).size).toBe(8);
    expect(new Set(content.entries.map(({ contentId }) => contentId)).size).toBe(8);
    for (const [type, slug] of Object.entries({ gear: "satchel", feat: "stride", spell: "motes", npc: "wisp" })) {
      expect(content.entries.find(entry => entry.type === type).contentId).toBe(`${id}--${slug}`);
    }
  });

  it("builds a script-free ZIP and native LevelDB documents with matching provenance and stored stats", async () => {
    const output = join(source, `.test-${randomUUID()}`);
    const moduleDir = join(output, id);
    try {
      execFileSync(process.execPath, [join(source, "build.mjs"), output], { cwd: source });
      expect((await readdir(output)).sort()).toEqual([id, `${id}.zip`]);
      const zipped = unzipSync(await readFile(join(output, `${id}.zip`)));
      expect(Object.keys(zipped)).toEqual(expect.arrayContaining([
        `${id}/module.json`, `${id}/packs/items/CURRENT`, `${id}/packs/actors/CURRENT`
      ]));
      for (const [path, bytes] of Object.entries(zipped)) {
        expect(path).toMatch(/^pf1-reborn-sample-pack\/(?:module\.json|README\.md|packs\/(?:items|actors)\/[^/]+)$/);
        expect(Buffer.from(bytes)).toEqual(await readFile(join(output, path)));
      }
      expect(JSON.parse(await readFile(join(moduleDir, "module.json"), "utf8"))).toEqual(manifest);

      for (const { name, path } of manifest.packs) {
        const db = new ClassicLevel(join(moduleDir, path), { valueEncoding: "json", createIfMissing: false });
        const entries = content.entries.filter(entry => entry.pack === name);
        try {
          await db.open();
          expect((await db.keys().all()).sort()).toEqual(entries.map(({ docId }) => `!${name}!${docId}`).sort());
          for (const entry of entries) {
            const doc = await db.get(`!${name}!${entry.docId}`);
            expect(doc).toMatchObject({ _id: entry.docId, name: entry.en.name, type: entry.type, effects: [] });
            expect(doc.system.summary).toBe(entry.en.description);
            expect(doc.system).not.toHaveProperty("house");
            expect(entry.type === "npc" ? doc.system.creature : doc.system).toMatchObject({
              contentId: entry.contentId, sourcePack: content.sourcePack, sourceBook: content.sourceBook, sourcePage: entry.sourcePage
            });
            if (entry.type === "gear") {
              expect(doc.system.price).toBeGreaterThan(0);
              expect(doc.system.weight).toBeGreaterThan(0);
            }
            if (entry.type === "npc") {
              expect(doc.system).toMatchObject({
                hp: { value: 7, max: 7 }, ac: 12, speed: 15,
                creature: { level: 1, creatureType: "construct", challengeRating: 0.5, traits: ["training", "chalklight"] }
              });
            }
          }
        } finally {
          await db.close();
        }
      }
    } finally {
      await rm(output, { recursive: true, force: true });
    }
  });
});
