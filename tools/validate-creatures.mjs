import { constants, readFileSync } from "node:fs";
import { lstat, open, readdir } from "node:fs/promises";
import { pathToFileURL } from "node:url";
import { z } from "zod";
import { categories, creature } from "../src/forms/contract.ts";

const JSON_BYTES = 1024 * 1024;
const SVG_BYTES = 16 * 1024;
const DEFAULT_PACK = new URL("../src/forms/samples.json", import.meta.url);
const ICON_DIR = new URL("../public/creatures/", import.meta.url);
const iconFiles = new Set(categories.map(category => `${category}.svg`));

export const requiredSection15 = Object.freeze([
  "Open Game License v 1.0a Copyright 2000, Wizards of the Coast, Inc.",
  "System Reference Document. Copyright 2000, Wizards of the Coast, Inc.; Authors Jonathan Tweet, Monte Cook, Skip Williams, based on material by E. Gary Gygax and Dave Arneson.",
  "Pathfinder Roleplaying Game Core Rulebook. Copyright 2009, Paizo Publishing, LLC; Author: Jason Bulmahn, based on material by Jonathan Tweet, Monte Cook, and Skip Williams.",
  "Pathfinder RPG Bestiary. Copyright 2009, Paizo Publishing, LLC; Author: Jason Bulmahn, based on material by Jonathan Tweet, Monte Cook, and Skip Williams.",
  "PF1 Reborn for Foundry VTT. Copyright 2026, PF1 Reborn Contributors."
]);

const ogl = readFileSync(new URL("../OGL-1.0a.txt", import.meta.url), "utf8").replaceAll("\r\n", "\n");
export function validateSection15(text) {
  const notices = text.split("\n15. COPYRIGHT NOTICE\n")[1]?.split(/\n={4,}\n/)[0]?.split("\n").filter(Boolean) ?? [];
  if (requiredSection15.some(line => notices.filter(v=>v===line).length!==1))
    throw new Error("OGL-1.0a.txt: section15 missing or duplicated copyright notice");
  return new Set(notices);
}
const allowedSection15 = validateSection15(ogl);

const packSchema = z.strictObject({
  version: z.literal(1),
  section15: z.array(z.string().min(1).max(512).regex(/^[\p{L}\p{M}\p{N} ,.;:'’()©–—-]+$/u))
    .min(requiredSection15.length).max(32),
  creatures: z.array(z.unknown()).min(1).max(1024)
});

// Keep this non-exhaustive PI filter in the release tool, not in runtime data or diagnostics.
const latinPI = [
  "Paizo", "Pathfinder", "Golarion", "Absalom", "Cheliax", "Varisia", "Andoran", "Belkzen",
  "Ustalav", "Nidal", "Osirion", "Taldor", "Thassilon", "Worldwound", "Sandpoint", "Korvosa",
  "Sarenrae", "Desna", "Iomedae", "Pharasma", "Gozreh", "Calistria", "Norgorber", "Rovagug",
  "Cayden Cailean", "Zon Kuthon", "Aroden", "Shelyn", "Urgathoa", "Abadar", "Gorum", "Torag",
  "Lamashtu", "Irori", "Wayang Spellhunter", "Shoanti", "Runelord", "Karzoug",
  "Wizards of the Coast", "WotC", "Dungeons and Dragons", "D D", "Faerun", "Forgotten Realms",
  "Waterdeep", "Baldurs Gate", "Neverwinter", "Eberron", "Greyhawk", "Ravenloft", "Strahd",
  "Dragonlance", "Planescape", "Spelljammer", "Drizzt", "Elminster", "Mordenkainen", "Vecna",
  "Beholder", "Gauth", "Mind Flayer", "Illithid", "Displacer Beast", "Carrion Crawler", "Umber Hulk",
  "Yuan Ti", "Githyanki", "Githzerai", "Kuo Toa", "Slaad", "Slaadi", "Baatezu", "Tanarri"
];
const hanPI = [
  "开拓者", "格拉利昂", "格拉里昂", "阿布萨罗姆", "切利亚克斯", "瓦里西亚", "莎伦莱", "莎伦瑞",
  "艾奥梅黛", "被遗忘的国度", "被遺忘的國度", "费伦", "費倫", "深水城", "博德之门", "柏德之門",
  "无冬城", "無冬城", "龙枪", "龍槍", "灰鹰", "灰鷹", "眼魔", "夺心魔", "奪心魔", "灵吸怪",
  "靈吸怪", "移位兽", "移位獸", "吉斯洋基", "吉斯瑟雷", "勾爪怪", "腐肉爬行者"
];
const joinedLatin = latinPI.map(term=>term.toLowerCase().replaceAll(" ","")).filter(term=>term.length>4);
const shortLatin = /(?<![a-z0-9])(?:w *o *t *c|d *d)(?![a-z0-9])/;

function checkText(value, location) {
  if (value.trim() !== value || !/[\p{L}\p{N}]/u.test(value))
    throw new Error(`${location}: expected a non-blank mechanical label`);
  const folded = value.normalize("NFKD").toLowerCase().replace(/\p{M}|['’]/gu, "");
  const words = folded.replace(/[^\p{L}\p{N}]+/gu, " ");
  const compact = words.replaceAll(" ", "");
  if (shortLatin.test(words) || joinedLatin.some(term=>compact.includes(term)) || hanPI.some(term => compact.includes(term)))
    throw new Error(`${location}: restricted Product Identity; use a generic public label`);
}

function validatePack(data, label, seen) {
  const parsed = packSchema.safeParse(data);
  if (!parsed.success) {
    const field = parsed.error.issues[0].path.join(".") || "pack";
    throw new Error(`${label}: invalid ${field}; expected version 1, section15 and creatures only`);
  }
  const { section15, creatures } = parsed.data;
  const supplied = new Set(section15);
  if (supplied.size !== section15.length || section15.some(line => !allowedSection15.has(line)) ||
      requiredSection15.some(line => !supplied.has(line)))
    throw new Error(`${label}: section15 must contain each required full copyright notice once; extra notices must match OGL-1.0a.txt`);

  creatures.forEach((value, index) => {
    const location = `${label}: creatures[${index}]`;
    const row = creature.safeParse(value);
    if (!row.success) {
      const { path, code } = row.error.issues[0];
      const field = path.join(".") || (code === "custom" ? "img" : "record");
      throw new Error(`${location}: invalid ${field} (${code}); expected only the mechanical contract and its category SVG`);
    }
    const entry = row.data;
    for (const key of ["contentId", "name", "cn"]) checkText(entry[key], `${location}.${key}`);
    entry.senses.forEach((sense, i) => checkText(sense, `${location}.senses[${i}]`));
    entry.attacks.forEach(({ name }, i) => checkText(name, `${location}.attacks[${i}].name`));
    if (seen.has(entry.contentId))
      throw new Error(`${location}: duplicate contentId (first at ${seen.get(entry.contentId)})`);
    seen.set(entry.contentId, location);
  });
  return creatures.length;
}

export function validateCreaturePacks(packs) {
  if (!packs.length) throw new Error("Expected at least one creature pack");
  const seen = new Map();
  return packs.reduce((count, { source, data }) => count + validatePack(data, JSON.stringify(source), seen), 0);
}

export function parseCreatureJson(text, label = "creature JSON") {
  if (Buffer.byteLength(text) > JSON_BYTES) throw new Error(`${label}: JSON exceeds ${JSON_BYTES} bytes`);
  let data;
  try {
    data = JSON.parse(text);
  } catch {
    throw new Error(`${label}: invalid JSON`);
  }

  // JSON.parse silently discards earlier keys, even when their raw strings differ by escapes.
  const stack = [];
  for (const [token, key, colon] of text.matchAll(/("(?:[^"\\]|\\.)*")([ \r\n\t]*:)?|[{}\[\]]/gs)) {
    if (token === "{" || token === "[") {
      stack.push(token === "{" ? new Set() : null);
      if (stack.length > 12) throw new Error(`${label}: JSON nesting exceeds 12 levels`);
    } else if (token === "}" || token === "]") {
      stack.pop();
    } else if (colon) {
      const keys = stack.at(-1), decoded = JSON.parse(key);
      if (keys.has(decoded)) throw new Error(`${label}: duplicate JSON object key`);
      keys.add(decoded);
    }
  }
  return data;
}

const numeric = /^-?(?:\d+(?:\.\d+)?|\.\d+)$/;
const coordinate = value => numeric.test(value) && Math.abs(Number(value)) <= 256;
const dimension = value => coordinate(value) && Number(value) > 0;
const paint = value => /^(?:#[0-9a-f]{6}|none)$/i.test(value);
const attrs = {
  svg: {
    required: ["xmlns", "viewBox"],
    values: { xmlns: value => value === "http://www.w3.org/2000/svg", viewBox: value => value === "0 0 128 128" }
  },
  circle: { required: ["cx", "cy", "r"], values: { cx: coordinate, cy: coordinate, r: dimension } },
  ellipse: { required: ["cx", "cy", "rx", "ry"], values: { cx: coordinate, cy: coordinate, rx: dimension, ry: dimension } },
  path: { required: ["d"], values: { d: value => /^[Mm][ \t\r\n]*[+-]?(?:\d|\.\d)/.test(value) &&
    /^[MmLlHhVvCcSsQqTtAaZz0-9.,+ \t\r\n-]+$/.test(value) } }
};
const inks = {
  fill: paint, stroke: paint, "stroke-width": dimension,
  "stroke-linecap": value => /^(?:butt|round|square)$/.test(value),
  "stroke-linejoin": value => /^(?:miter|round|bevel)$/.test(value)
};

function checkSvgAttrs(tag, source) {
  const { required, values } = attrs[tag];
  const allowed = tag === "svg" ? values : { ...values, ...inks };
  const attribute = /[ \t\r\n]+([A-Za-z][A-Za-z0-9-]*)[ \t\r\n]*=[ \t\r\n]*(?:"([^"<>&]*)"|'([^'<>&]*)')/y;
  const seen = new Set();
  let cursor = 0;
  while (!/^[ \t\r\n]*$/.test(source.slice(cursor))) {
    const match = attribute.exec(source);
    if (!match) return false;
    const [, key, doubleQuoted, singleQuoted] = match;
    if (seen.has(key) || !Object.hasOwn(allowed, key) || !allowed[key](doubleQuoted ?? singleQuoted)) return false;
    seen.add(key);
    cursor = attribute.lastIndex;
  }
  return required.every(key => seen.has(key));
}

export function validateCreatureSvg(text, label = "creature SVG") {
  const fail = () => { throw new Error(`${label}: expected a passive SVG badge (one svg root and only inline geometric shapes)`); };
  if (Buffer.byteLength(text) > SVG_BYTES) throw new Error(`${label}: SVG exceeds ${SVG_BYTES} bytes`);

  // Parse only this closed XML subset: no text, entities, declarations, CSS, references or namespaces beyond the root.
  const opening = /<([A-Za-z][A-Za-z0-9]*)([^<>]*?)(\/?)>/y;
  const space = /[ \t\r\n]*/y;
  const skipSpace = index => { space.lastIndex = index; space.exec(text); return space.lastIndex; };
  opening.lastIndex = skipSpace(0);
  const root = opening.exec(text);
  if (!root || root[1] !== "svg" || root[3] || !checkSvgAttrs("svg", root[2])) fail();
  let cursor = skipSpace(opening.lastIndex), shapes = 0;
  while (!text.startsWith("</svg>", cursor)) {
    opening.lastIndex = cursor;
    const shape = opening.exec(text);
    if (!shape || shape[1] === "svg" || !Object.hasOwn(attrs, shape[1]) || shape[3] !== "/" ||
        !checkSvgAttrs(shape[1], shape[2]) || ++shapes > 96) fail();
    cursor = skipSpace(opening.lastIndex);
  }
  if (!shapes || skipSpace(cursor + "</svg>".length) !== text.length) fail();
}

async function readBounded(file, maxBytes, label, noFollow = false) {
  const flags = constants.O_RDONLY | constants.O_NONBLOCK | (noFollow ? constants.O_NOFOLLOW : 0);
  let handle;
  try {
    handle = await open(file, flags);
  } catch (error) {
    throw new Error(`${label}: cannot open (${error.code ?? "I/O error"})`, { cause: error });
  }
  try {
    const stat = await handle.stat();
    if (!stat.isFile() || stat.size > maxBytes) throw new Error(`${label}: expected a regular file of at most ${maxBytes} bytes`);
    const buffer = Buffer.alloc(maxBytes + 1);
    let length = 0;
    while (length < buffer.length) {
      const { bytesRead } = await handle.read(buffer, length, buffer.length - length, length);
      if (!bytesRead) break;
      length += bytesRead;
    }
    if (length > maxBytes) throw new Error(`${label}: file exceeds ${maxBytes} bytes`);
    try {
      return new TextDecoder("utf-8", { fatal: true }).decode(buffer.subarray(0, length));
    } catch {
      throw new Error(`${label}: expected UTF-8`);
    }
  } finally {
    await handle.close();
  }
}

export async function validateCreatureIcons() {
  if (!(await lstat(ICON_DIR)).isDirectory()) throw new Error("public/creatures must be a regular directory");
  const entries = await readdir(ICON_DIR, { withFileTypes: true });
  if (entries.length !== iconFiles.size || entries.some(entry => !entry.isFile() || !iconFiles.has(entry.name)))
    throw new Error("public/creatures must contain exactly the category SVG allowlist");
  for (const name of iconFiles) {
    const label = `public/creatures/${name}`;
    validateCreatureSvg(await readBounded(new URL(name, ICON_DIR), SVG_BYTES, label, true), label);
  }
  return iconFiles.size;
}

export async function validateCreatureFiles(paths = []) {
  const seen = new Map();
  let count = 0;
  for (const path of paths.length ? paths : [DEFAULT_PACK]) {
    const label = path === DEFAULT_PACK ? "src/forms/samples.json" : JSON.stringify(path);
    const text = await readBounded(path, JSON_BYTES, label);
    count += validatePack(parseCreatureJson(text, label), label, seen);
  }
  const icons = await validateCreatureIcons();
  return { packs: paths.length || 1, creatures: count, icons };
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  try {
    const { packs, creatures, icons } = await validateCreatureFiles(process.argv.slice(2));
    console.log(`PF1 Reborn | verified ${creatures} creatures in ${packs} pack(s) and ${icons} category SVGs`);
  } catch (error) {
    console.error(`Creature gate: ${error.message}`);
    process.exitCode = 1;
  }
}
