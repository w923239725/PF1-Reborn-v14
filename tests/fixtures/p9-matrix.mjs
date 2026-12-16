import { mkdir, writeFile } from "node:fs/promises";
import { dirname, join } from "node:path";
import { ClassicLevel } from "classic-level";
import { training } from "./offline-world.mjs";
import { adventure } from "./universal.mjs";

const releases = {
  9: ["9.280", "0.81.2", "dnd5e", "1.6.3"],
  10: ["10.291", "9.4", "D35E", "3.4.0"],
  11: ["11.315", "9.6", "pf2e", "5.16.1"],
  12: ["12.331", "10.5", "pf2e", "6.12.4"],
  13: ["13.351", "11.11", "dnd5e", "5.2.1"],
  14: ["14.360", "12.0.0", "pf2e", "8.0.0"]
};

const embeddedFields = {
  actors: ["items", "effects"],
  items: ["effects"],
  scenes: ["tokens", "walls", "lights", "tiles", "regions", "levels"],
  regions: ["behaviors"],
  delta: ["items", "effects"],
  journal: ["pages"],
  playlists: ["sounds"],
  tables: ["results"]
};

function levelRecords(collection, documents) {
  const rows = [];
  function add(path, id, doc) {
    const field = path.split(".").at(-1);
    const value = { ...doc };
    for (const key of embeddedFields[field] ?? []) {
      if (doc[key]) value[key] = doc[key].map(child => {
        add(`${path}.${key}`, `${id}.${child._id}`, child);
        return child._id;
      });
    }
    if (field === "tokens" && doc.delta) {
      const { delta } = doc;
      add(`${path}.delta`, `${id}.${delta._id}`, delta);
      value.delta = delta._id;
    }
    rows.push({ type: "put", key: `!${path}!${id}`, value });
  }
  for (const doc of documents) add(collection, doc._id, doc);
  return rows;
}

function nedbRecords(collection, documents) {
  if (collection !== "actors") return documents;
  const [actor] = documents;
  const retired = { ...actor, _id: "MatrixGone000001", name: "Retired rehearsal" };
  return [
    { $$indexCreated: { fieldName: "name", unique: false, sparse: false } },
    { ...actor, name: "Superseded rehearsal" },
    retired,
    { _id: retired._id, $$deleted: true },
    actor
  ];
}

function score(wav) {
  // The original fixture is one second of 8-bit, 8 kHz mono PCM; add a quiet four-note phrase.
  const phrase = [262, 330, 294, 392];
  for (let i = 0; i < 8000; i++) {
    const time = i % 2000;
    const envelope = Math.min(1, time / 80, (1999 - time) / 300);
    wav[44 + i] = 128 + Math.round(42 * envelope * Math.sin(2 * Math.PI * phrase[Math.floor(i / 2000)] * time / 8000));
  }
}

export async function writeMatrixWorld(root, generation, system) {
  const release = releases[generation];
  if (!Number.isInteger(generation) || !release || (system !== "pf1" && system !== release[2]))
    throw new RangeError("Unsupported P9 matrix pair");
  const [coreVersion, pf1Version, , foreignVersion] = release;
  const id = `matrix${generation}-${system}`;
  const old = generation === 9, nedb = generation <= 10, multi = generation === 14;
  const key = old ? "data" : "system";
  const pf1 = system === "pf1";
  const systemVersion = pf1 ? pf1Version : foreignVersion;
  const media = path => `worlds/${id}/${path}`;
  const { content, files } = adventure(system, multi);
  score(files["sound/quiet.wav"]);
  const trained = training(generation);
  const [sourceScene] = content.scenes;
  const [sourceToken, scout] = sourceScene.tokens;
  const { _id: sceneId, name, width, height, padding, grid, tokenVision } = sourceScene;
  const [folder] = content.folders;
  const [actorSeed] = pf1 ? trained.actors : content.actors;
  const [gear] = trained.items;
  const portrait = media("art/portrait.png");
  const stand = media("art/stand.png");
  const tokenImage = { src: stand, scaleX: -0.75, scaleY: 0.75 };
  const details = {
    ...(system === "pf2e" ? { level: { value: 8 }, publicNotes: "Counts the stepping stones." } :
      { cr: 5, biography: { value: "<p>Counts the stepping stones.</p>" } })
  };
  const actor = {
    _id: actorSeed._id, name: actorSeed.name, type: "npc", img: portrait, effects: [],
    [old ? "token" : "prototypeToken"]: {
      name: actorSeed.name, width: 2, height: 2, actorLink: false,
      ...(old ? { img: stand, scale: 0.75, mirrorX: true } : { texture: tokenImage })
    },
    [key]: pf1 ? actorSeed[key] : {
      details, traits: { size: system === "pf2e" ? { value: "lg" } : "lg" },
      attributes: { hp: { value: 967, max: 999 }, ac: system === "pf2e" ? { value: 88 } : { flat: 88 } }
    },
    items: [{
      _id: gear._id, name: gear.name, type: system === "pf2e" ? "treasure" : "loot",
      img: media("art/charm.png"), effects: [],
      [key]: pf1 ? gear[key] : { quantity: 3, description: { value: "<p>A short length of rehearsal twine.</p>" } }
    }]
  };
  const token = {
    _id: sourceToken._id, name: sourceToken.name, actorId: actor._id, actorLink: false,
    x: sourceToken.x, y: sourceToken.y, width: sourceToken.width, height: sourceToken.height,
    rotation: sourceToken.rotation, elevation: sourceToken.elevation, hidden: sourceToken.hidden, disposition: -1,
    ...(old ? { img: stand, scale: 0.75, mirrorX: true, vision: true, dimSight: 30, sightAngle: 180 } :
      { texture: tokenImage, sight: sourceToken.sight }),
    ...(multi && { level: sourceToken.level })
  };
  const change = { [key]: { attributes: { hp: { value: pf1 ? 19 : 888, temp: 0 } } }, items: [], effects: [] };
  if (nedb) token.actorData = change;
  else token.delta = { _id: token._id, ...change };
  // Keep the first token playable even on a client that cannot resolve this legacy spelling.
  const scoutImage = nedb ? `/${stand.replaceAll("/", "\\")}` : stand;
  const linked = {
    ...token, _id: scout._id, name: scout.name, x: scout.x, hidden: false, actorLink: true,
    ...(old ? { img: scoutImage } : { texture: { ...tokenImage, src: scoutImage } })
  };
  delete linked.actorData;
  delete linked.delta;

  const [wall] = sourceScene.walls;
  const [lamp] = sourceScene.lights;
  const [{ texture: tileTexture, ...tile }] = sourceScene.tiles;
  const lower = sourceScene.levels?.[0]._id, upper = sourceScene.initialLevel;
  const scene = {
    _id: sceneId, name, width, height, padding, folder: folder._id, navigation: true, tokenVision: tokenVision ?? true,
    ...(old ? { img: media("maps/floor.png"), grid: grid.size, gridType: grid.type, gridDistance: grid.distance,
      gridUnits: grid.units, shiftX: 7, shiftY: -4 } : {
      grid, ...(multi ? { shiftX: 7, shiftY: -4 } : {
        background: { ...sourceScene.background, src: media(sourceScene.background.src) }
      })
    }),
    tokens: [token, linked],
    walls: [old ? { _id: wall._id, c: wall.c, door: wall.door, ds: wall.ds, dir: wall.dir, move: 1, sense: 2 } : wall],
    lights: [{
      _id: lamp._id, x: lamp.x, y: lamp.y, rotation: 35, hidden: false,
      ...(old ? { dim: lamp.config.dim, bright: lamp.config.bright, tintColor: lamp.config.color, angle: 120 } :
        { config: { ...lamp.config, angle: 120 } }),
      ...(multi && { levels: [lower], elevation: 3 })
    }],
    tiles: [{
      ...tile, rotation: 15, alpha: 0.75, locked: true,
      ...(old ? { img: media(tileTexture.src), z: 17 } : { texture: { src: media(tileTexture.src) }, sort: 17 }),
      ...(multi && { levels: [upper] })
    }],
    ...(generation >= 12 && { regions: sourceScene.regions.map(region => ({
      ...region, color: "#447799", elevation: { bottom: null, top: 10 },
      shapes: [...region.shapes, { type: "polygon", points: [500, 500, 580, 500, 560, 570] }],
      behaviors: region.behaviors.map(behavior => ({
        ...behavior, name: "Inert rehearsal", disabled: true, system: { events: [], source: "/* SECRET_SENTINEL */" }
      }))
    })) }),
    ...(multi && { initialLevel: upper, levels: sourceScene.levels.map((level, i) => ({
      ...level, sort: i * 10, background: { src: media(level.background.src) },
      ...(i === 1 && { textures: { scaleX: 1.25, offsetX: 7, offsetY: -4 } })
    })) })
  };

  const [journal] = content.journal;
  const photo = media("art/journal.png");
  const actorLink = old ? `@Actor[${actor._id}]{Watch}` : `@UUID[Actor.${actor._id}]{Watch}`;
  const text = `<p><strong>Visit</strong> @UUID[Scene.${sceneId}]{Map} ${actorLink} <img src="${photo}"></p>` +
    "<script>SECRET_SENTINEL</script><p class=\"secret\">SECRET_SENTINEL</p>";
  const note = {
    _id: journal._id, name: journal.name,
    ...(old ? { content: text, img: photo } : { pages: [
      { ...journal.pages[0], text: { content: text, format: 1 } },
      { ...journal.pages[1], src: photo }
    ] })
  };
  const [playlist] = content.playlists;
  const [table] = content.tables;
  const [{ documentUuid, name: resultName, ...result }] = table.results;
  const collections = {
    actors: [actor],
    scenes: [scene],
    folders: [folder],
    journal: [note],
    playlists: [{ ...playlist, mode: 0, sounds: playlist.sounds.map(sound => ({
      ...sound, path: media(sound.path), playing: false
    })) }],
    tables: [{ ...table, results: [{ ...result, ...(generation >= 13 ?
      { type: "document", name: resultName, description: "Follow the rehearsal log.", documentUuid } :
      { type: 1, text: resultName, ...(old ? { collection: "JournalEntry", resultId: journal._id } :
        { documentCollection: "JournalEntry", documentId: journal._id }) }) }] }],
    macros: content.macros.map(macro => ({ ...macro, scope: "global", command: "/* SECRET_SENTINEL */" }))
  };

  const data = join(root, "data");
  await mkdir(data, { recursive: true });
  await writeFile(join(root, "world.json"), JSON.stringify({
    id, title: `P9 Matrix v${generation} · ${system}`, system, coreVersion, systemVersion, version: "1.0.0", packs: [],
    ...(old ? { name: id, compatibleCoreVersion: coreVersion } : {
      compatibility: { minimum: String(generation), verified: coreVersion }
    })
  }));
  for (const [collection, docs] of Object.entries(collections)) {
    if (nedb) {
      const rows = nedbRecords(collection, docs);
      await writeFile(join(data, `${collection}.db`), rows.map(row => JSON.stringify(row)).join("\n") + "\n");
    } else {
      const path = join(data, collection);
      await mkdir(path);
      const db = new ClassicLevel(path, { valueEncoding: "json" });
      try {
        await db.batch(levelRecords(collection, docs));
      } finally {
        await db.close();
      }
    }
  }
  for (const [relative, bytes] of Object.entries(files)) {
    if (!multi && relative === "maps/loft.png") continue;
    const path = join(root, relative);
    await mkdir(dirname(path), { recursive: true });
    await writeFile(path, bytes);
  }
  return { id, storage: nedb ? "nedb" : "leveldb" };
}
