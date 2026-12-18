import { mkdtemp, readdir, realpath, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { ClassicLevel } from "classic-level";
import {strToU8,zipSync} from "fflate";
import { describe, expect, it } from "vitest";
import { readDirectory } from "../tools/convert-world.mjs";
import { readLevel } from "../tools/world-level.mjs";
import { readZip } from "../src/exchange/contract";
import { mapDocument, planRows } from "../src/exchange/mapping";
import { convertSource, readImport } from "../src/exchange/offline/convert";
import { safeSourcePath } from "../src/exchange/zip";
import { writeMatrixWorld } from "./fixtures/p9-matrix.mjs";

const lines=rows=>strToU8(rows.map(row=>JSON.stringify(row)).join("\n"));
it("relinks v9 world names only after updates and tombstones, without guessing ambiguous or embedded items",async()=>{
  const t=await readImport(zipSync({
    "world.json":lines([{name:"old-room",system:"dnd5e",minimumCoreVersion:"0.7.10",compatibleCoreVersion:"9.269"}]),
    "data/actors.db":lines([{_id:"A",name:"Old"},{_id:"B",name:"Blue Finch"},{_id:"B",$$deleted:true},
      {_id:"A",name:"Blue Finch",items:[{_id:"I",name:"Amber Key",type:"loot"}]}]),
    "data/items.db":lines([{_id:"Key",name:"Amber Key"},{_id:"One",name:"Duplicate"},{_id:"Two",name:"Duplicate"}]),
    "data/journal.db":lines([{_id:"J",name:"Log",content:"@Actor[Blue Finch] @Item[Amber Key]{Inspect} @Item[Duplicate] @Actor[A]"}])
  }));
  const journal=t.rows.find(r=>r.kind==="JournalEntry");
  expect(t.manifest.core).toBe("9.269");
  expect(journal.links).toEqual(["Actor.A","Item.Key"]);
  expect(journal.pages[0].text).toBe("@UUID[Actor.A]{Blue Finch} @UUID[Item.Key]{Inspect} @Item[Duplicate] @UUID[Actor.A]");
});

it.each([["journal","pages"],["scenes","walls"],["tables","results"]])(
  "does not ignore a future version in %s.%s",async(collection,field)=>{
    const record={_id:"Doc",name:"Embedded",width:800,height:600,grid:50,
      [field]:[{_id:"Child",_stats:{coreVersion:"15.1"}}]};
    await expect(readImport(zipSync({"world.json":lines([{id:"old",system:"pf1",coreVersion:"10.291"}]),
      [`data/${collection}.db`]:lines([record])}))).rejects.toThrow(/Unsupported.*15/);
  });

const generations = [
  [9, "dnd5e", "9.280"],
  [10, "D35E", "10.291"],
  [11, "pf2e", "11.315"],
  [12, "pf2e", "12.331"],
  [13, "dnd5e", "13.351"],
  [14, "pf2e", "14.360"]
];
const cases = generations.flatMap(([generation, foreign, core]) =>
  [[generation, "pf1", core], [generation, foreign, core]]);
const sceneId = "Overland00000001";
const scoutId = "DemoToken0000002";
const ground = "FirstLevel000001";
const loft = "UpperLevel000001";

async function withWorld(generation, system, check) {
  const scratch = await mkdtemp(join(tmpdir(), "p9-matrix-"));
  const id = `matrix${generation}-${system}`;
  try {
    const root = await realpath(scratch);
    const world = join(root, id);
    await writeMatrixWorld(world, generation, system);
    await check(world, id);
    expect(await readdir(root)).toEqual([id]);
  } finally {
    await rm(scratch, { recursive: true, force: true });
  }
}

async function importWorld(world) {
  const source = await readDirectory(world, safeSourcePath);
  const { manifest, rows, files } = await readZip(await convertSource(source, true, readLevel));
  const plans = await planRows(manifest.world, rows, new Map(), manifest.sourceSystem);
  const links = new Map(plans.map(p => [p.row.uuid, p.dest]));
  const media = new Map(manifest.media.map(m => [
    m.path, `restored/${m.path.slice(`pf1-offline/src-${manifest.world}/`.length)}`
  ]));
  const native = plan => mapDocument(plan, links, media);
  const one = (type, name) => {
    const matches = plans.filter(p => p.type === type && (!name || p.row.name === name));
    expect(matches, `${type}${name ? `: ${name}` : ""}`).toHaveLength(1);
    return matches[0];
  };
  return { source, manifest, rows, files, native, one };
}

describe.sequential("P9 Matrix v1.3.2", () => {
  it.each(cases)("v%i %s converts, reads and maps its native world", async (generation, system, core) => {
    await withWorld(generation, system, async (world, id) => {
      const { source, manifest, rows, files, native, one } = await importWorld(world);
      const old = generation === 9, nedb = generation <= 10, multi = generation === 14;
      const same = system === "pf1";
      expect(source.has("data/actors.db")).toBe(nedb);
      expect(source.has("data/actors/CURRENT")).toBe(!nedb);
      expect(manifest).toMatchObject({
        world: id, core, system, sourceSystem: system, sourceFormat: nedb ? "nedb-world" : "offline-world",
        importMode: same ? "pf1-native" : "cross-system-adventure", count: 10
      });
      expect(JSON.stringify(rows)).not.toMatch(/SECRET_SENTINEL|executeScript|Superseded rehearsal|Retired rehearsal/);

      const paths = ["art/charm.png", "art/journal.png", "art/portrait.png", "art/stand.png",
        "maps/floor.png", "maps/marker.png", "sound/quiet.wav", ...(multi ? ["maps/loft.png"] : [])];
      const prefix = `pf1-offline/src-${id}/`;
      expect(manifest.media.map(m => m.path).sort()).toEqual(paths.map(path => prefix + path).sort());
      for (const entry of manifest.media) {
        expect(entry).toMatchObject({ included: true, issue: "" });
        expect(files[`media/${entry.sha256}`]).toEqual(Uint8Array.from(source.get(entry.path.slice(prefix.length))));
      }

      const actorPlan = one("Actor"), actor = native(actorPlan);
      const itemPlan = one("Item"), item = native(itemPlan);
      const watchPlan = one("Token", "Watch"), watch = native(watchPlan);
      const scout = one("Token", "Scout");
      expect(actor).toMatchObject({
        name: same ? "Tin runner" : "Blue Finch", type: "npc", img: "restored/art/portrait.png",
        prototypeToken: { width: 2, height: 2, actorLink: false,
          texture: { src: "restored/art/stand.png", scaleX: -0.75, scaleY: 0.75 } }
      });
      expect(itemPlan.parent).toBe(actorPlan);
      expect(item.img).toBe("restored/art/charm.png");
      if (same) {
        expect(actorPlan.row.foreign).toBeUndefined();
        expect(actorPlan.row.actor.stats).toMatchObject({ hp: 28, max: 32, ac: 16, bab: 3 });
        expect(actor.system).toMatchObject({ hp: { value: 28, max: 32, temp: 2 }, ac: 16, loadout: { bab: 3 } });
        expect(watchPlan.row.token.hpFields).toEqual(["value", "temp"]);
        expect(watch.delta.system).toEqual({ hp: { value: 19, temp: 0 } });
        expect(item).toMatchObject({ type: "gear", system: { quantity: 3, weight: 0.5 } });
      } else {
        expect(rows.some(row => row.actor || row.item || row.token?.linked)).toBe(false);
        expect(actor.flags["pf1-reborn"].adventureReference).toMatchObject({
          system, summary: "Counts the stepping stones.",
          ...(system === "pf2e" ? { level: "8" } : { cr: "5" })
        });
        expect(actor.system).toEqual({ stature: { base: "large", shape: "tall" } });
        expect(watchPlan.row.token.changed).toEqual([]);
        expect(watch.delta).toBeUndefined();
        expect(itemPlan.row.foreignItem).toBe(true);
        expect(item).toMatchObject({ type: "feat", system: { enabled: false, contentId: "" } });
      }
      expect(native(scout)).toMatchObject({ actorId: actor._id, actorLink: same });

      const scenePlan = one("Scene"), scene = native(scenePlan);
      // V9 had four whole rows of padding; v14 uses five staggered hex rows.
      const dx=old?30:0,dy=old?5*30*Math.sqrt(3)-240:0;
      expect(watchPlan.parent).toBe(scenePlan);
      expect(watch).toMatchObject({
        actorId: actor._id, actorLink: false, x: 300+dx, y: expect.closeTo(400+dy), width: 2, height: 1, hidden: true, disposition: -1,
        rotation: 75, elevation: 12, sight: { enabled: true, range: 30, angle: 180 },
        texture: { src: "restored/art/stand.png", scaleX: -0.75, scaleY: 0.75 }
      });
      expect(scene).toMatchObject({
        folder: one("Folder").id, width: 1200, height: 900, padding: 0.25, navigation: true, tokenVision: true,
        shiftX: multi ? 7 : 14, shiftY: multi ? -4 : -8, grid: { type: 2, size: 60, distance: 6, units: "mi" },
        walls: [{ c: [60+dx, expect.closeTo(60+dy), 120+dx, expect.closeTo(60+dy)], move: 20, sight: old ? 10 : 20, sound: 10, light: old ? 10 : 0,
          dir: 1, door: 1, ds: 2 }],
        lights: [{ x: 150+dx, y: expect.closeTo(200+dy), rotation: 35, hidden: false,
          config: { dim: 15, bright: 5, angle: 120, color: "#ffaa88" } }],
        tiles: [{ x: multi ? 220 : 280+dx, y: multi ? 260 : expect.closeTo(300+dy), width: 120, height: 80, rotation: 15, alpha: 0.75, sort: 17,
          locked: true, texture: { src: "restored/maps/marker.png" }, levels: [multi ? loft : "defaultLevel0000"] }]
      });
      if (!multi) expect(scene.levels[0].textures).toMatchObject({offsetX:7,offsetY:-4});
      if (generation >= 12) {
        expect(scene.regions).toMatchObject([{
          name: "Shallows", color: "#447799", elevation: { bottom: null, top: 10 },
          shapes: [
            { type: "rectangle", x: 440, y: 550, width: 100, height: 80, rotation: 0 },
            { type: "polygon", points: [500, 500, 580, 500, 560, 570] }
          ]
        }]);
        expect(scene.regions[0]).not.toHaveProperty("behaviors");
      } else {
        expect(scene.regions).toBeUndefined();
      }
      if (multi) {
        expect(scenePlan.row.img).toBe(prefix + "maps/loft.png");
        expect(scene.initialLevel).toBe(loft);
        expect(scene.levels).toMatchObject([
          { _id: ground, elevation: { bottom: 0, top: 10 }, background: { src: "restored/maps/floor.png" }, sort: 0 },
          { _id: loft, elevation: { bottom: 10, top: 30 }, background: { src: "restored/maps/loft.png" }, sort: 10,
            visibility: { levels: [ground] }, textures: { scaleX: 1.25, offsetX: 7, offsetY: -4 } }
        ]);
        expect(scene.walls[0].levels).toEqual([loft]);
        expect(scene.lights[0]).toMatchObject({ levels: [ground], elevation: 3 });
        expect(scene.regions[0].levels).toEqual([ground]);
        expect(watch.level).toBe(loft);
      } else {
        expect(scenePlan.row.scene.levels).toBeUndefined();
        expect(scene.levels).toMatchObject([{ _id: "defaultLevel0000", background: { src: "restored/maps/floor.png" } }]);
        expect(watch.level).toBeUndefined();
      }

      const journalPlan = one("JournalEntry"), journal = native(journalPlan);
      expect(journal.pages).toHaveLength(old ? 1 : 2);
      const html = journal.pages[0].text.content;
      expect(html).toContain("<strong>Visit</strong>");
      expect(html).toContain(`@UUID[${scenePlan.dest}]{Map}`);
      expect(html).toContain(`@UUID[${actorPlan.dest}]{Watch}`);
      expect(html).toContain('<img src="restored/art/journal.png">');
      if (!old) expect(journal.pages[1]).toMatchObject({ type: "image", src: "restored/art/journal.png" });
      expect(native(one("RollTable")).results[0]).toMatchObject({ type: "document", documentUuid: journalPlan.dest });
      expect(native(one("Playlist")).sounds).toEqual([{
        name: "Rest", path: "restored/sound/quiet.wav", volume: 0.25, repeat: true, playing: false
      }]);
    });
  });

  it.each([[9, "pf1"], [10, "D35E"], [11, "pf2e"], [14, "pf2e"]])(
    "v%i %s applies the storage-generation boundary to slash-prefixed Windows media", async (generation, system) => {
      await withWorld(generation, system, async (world, id) => {
        const legacyPath = `/worlds\\${id}\\art\\stand.png`;
        if (generation >= 11) {
          const db = new ClassicLevel(join(world, "data", "scenes"), { valueEncoding: "json", createIfMissing: false });
          try {
            const key = `!scenes.tokens!${sceneId}.${scoutId}`;
            const token = await db.get(key);
            await db.put(key, { ...token, texture: { ...token.texture, src: legacyPath } });
          } finally {
            await db.close();
          }
        }
        const { source, one, native } = await importWorld(world);
        if (generation <= 10) {
          const scene = JSON.parse(new TextDecoder().decode(source.get("data/scenes.db")));
          const scout = scene.tokens.find(token => token._id === scoutId);
          expect(generation === 9 ? scout.img : scout.texture.src).toBe(legacyPath);
          expect(native(one("Token", "Scout")).texture.src).toBe("restored/art/stand.png");
        } else {
          const scout = one("Token", "Scout");
          expect(scout.row.img).toBeUndefined();
          expect(native(scout).texture.src).toBeUndefined();
          expect(native(one("Token", "Watch")).texture.src).toBe("restored/art/stand.png");
        }
      });
    });
});
