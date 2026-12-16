import { compilePack } from "@foundryvtt/foundryvtt-cli";
import { zipSync } from "fflate";
import { randomUUID } from "node:crypto";
import { copyFile, mkdir, readdir, readFile, rename, rm, writeFile } from "node:fs/promises";
import { join, relative, resolve, sep } from "node:path";
import { fileURLToPath } from "node:url";

const source = fileURLToPath(new URL(".", import.meta.url));
const dist = process.argv[2] ? resolve(process.argv[2]) : resolve(source, "../../dist");
const manifest = JSON.parse(await readFile(join(source, "module.json"), "utf8"));
const { id } = manifest;
const { sourcePack, sourceBook, entries } = manifest.flags["pf1-reborn"].contentPack;
const stage = join(dist, `.${id}-${randomUUID()}`);
const moduleDir = join(stage, id);
const archive = `${id}.zip`;

function nativeDocument({ pack, type, docId, contentId, sourcePage, en }) {
  const provenance = { contentId, sourceBook, sourcePack, sourcePage };
  const system = type === "npc" ? {
    summary: en.description,
    creature: { ...provenance, level: 1, creatureType: "construct", challengeRating: 0.5, traits: ["training", "chalklight"] },
    hp: { value: 7, max: 7 }, ac: 12, speed: 15, initiative: 1,
    battle: { level: 1, fort: 1, ref: 2, will: 1 }
  } : {
    ...provenance, summary: en.description,
    ...(type === "gear" && { kind: "gear", quantity: 1, price: 125, weight: 1.5 })
  };
  return {
    _key: `!${pack}!${docId}`, _id: docId, type, name: en.name,
    img: type === "npc" ? "icons/svg/mystery-man.svg" : "icons/svg/book.svg",
    system, effects: [], flags: {}, folder: null, sort: 0,
    ...(type === "npc" && { items: [] })
  };
}

try {
  await mkdir(moduleDir, { recursive: true });
  for (const file of ["module.json", "README.md"]) {
    await copyFile(join(source, file), join(moduleDir, file));
  }
  for (const { name, path } of manifest.packs) {
    const documents = join(stage, name);
    await mkdir(documents);
    for (const entry of entries.filter(entry => entry.pack === name)) {
      if (!/^[a-zA-Z0-9]{16}$/.test(entry.docId)) throw new Error(`Invalid document ID: ${entry.docId}`);
      await writeFile(join(documents, `${entry.docId}.json`), JSON.stringify(nativeDocument(entry)), { flag: "wx" });
    }
    await compilePack(documents, join(moduleDir, path));
  }

  const files = await readdir(moduleDir, { recursive: true, withFileTypes: true });
  const archiveEntries = {};
  for (const file of files.filter(file => file.isFile())) {
    const path = join(file.parentPath, file.name);
    archiveEntries[relative(stage, path).split(sep).join("/")] = await readFile(path);
  }
  await writeFile(join(stage, archive), zipSync(archiveEntries));

  await rm(join(dist, id), { recursive: true, force: true });
  await rename(moduleDir, join(dist, id));
  await rename(join(stage, archive), join(dist, archive));
  console.log(`Built ${join(dist, id)} and ${join(dist, archive)}`);
} finally {
  await rm(stage, { recursive: true, force: true });
}
