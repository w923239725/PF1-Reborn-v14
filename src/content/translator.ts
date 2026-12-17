import { zipSync } from "fflate";
import { download } from "../exchange/contract";
import { checkGM } from "../lab/authority";
import { turnWrite } from "../lab/turn";
import { equal } from "../economy/ledger";
import { babeleIdentityFields, babeleMatcher, safeBabeleIdentity } from "../legacy/babele";
import { esc } from "../spells/display";
import {
  getLocaleActor, readableActorPack, readableLocaleActor, readableLocaleItem, refreshActorLocales, sealedLocaleItem
} from "./actor-locale";
import { catalog, nameHash, normalize, publicName, type Entry } from "./catalog";
import {
  actorLocaleKey, actorLocaleTarget, canonicalLanguage, isActorLocaleKey, language, localeFields, localeFileLimit,
  localeLanguageLimit, localeRecord, localeRowLimit, localeScope, publicLocaleText, own, safeKey, validLocales,
  type Locales, type LocaleText
} from "./locale";

type Field = typeof localeFields[number];
type Source = { path: string; value: unknown; archive?: string };
type IssueKind = "ambiguous" | "unknown" | "missing" | "cleaned" | "conflict" | "ignored";
type Change = { code: string; id: string; field: Field; before?: string; after: string };
const issueLabels: Record<IssueKind, string> = {
  ambiguous: "歧义 / Ambiguous", unknown: "目录外新增 / Unknown to catalog",
  missing: "缺译 / Missing text", cleaned: "清洗 / Sanitized",
  conflict: "冲突 / Conflict", ignored: "忽略 / Ignored"
};
const format = "pf1-reborn-locales";
const archiveLimit = 32 * 1024 * 1024;
const archiveFileLimit = 512;
const totalLimit = 32 * 1024 * 1024;
const reportLimit = 100;
const decoder = new TextDecoder("utf-8", { fatal: true });

function assert(condition: unknown, message: string): asserts condition {
  if (!condition) throw new Error(message);
}

function copy(value: Locales): Locales {
  return Object.assign(Object.create(null), Object.fromEntries(Object.entries(value).map(([code, entries]) =>
    [code, Object.assign(Object.create(null), Object.fromEntries(Object.entries(entries).map(([id, text]) => [id, { ...text }])))])));
}

function world(): Locales {
  const value = game.settings.get(localeScope, "locales");
  assert(validLocales(value), "现有译文设置无效 / Invalid existing locales setting");
  return value;
}

function lookup(rows: readonly Entry[]) {
  const indexes = Array.from({ length: 4 }, () => new Map<string, Set<Entry>>());
  for (const row of rows) {
    const english = row.originalHash?[]:[row.original,row.en.name];
    if (row.originalHash) {
      const ids=indexes[2].get(row.originalHash)??new Set<Entry>();
      ids.add(row);
      indexes[2].set(row.originalHash,ids);
    }
    const groups = [[row.contentId], [row.docId, ...row.legacyIds], english, row.aliases];
    groups.forEach((keys, tier) => {
      for (const raw of keys) {
        const key = tier < 2 ? raw : tier===2?nameHash(raw):normalize(raw);
        if (!key || !safeKey(key)) continue;
        const ids = indexes[tier].get(key) ?? new Set<Entry>();
        ids.add(row);
        indexes[tier].set(key, ids);
      }
    });
  }
  return (identity: string[], names: string[], type?: Entry["type"]) => {
    for (const [tier, index] of indexes.entries()) {
      const candidates = new Set((tier < 2 ? identity : [...identity, ...names])
        .flatMap(key => [...(index.get(tier < 2 ? key : tier===2?nameHash(key):normalize(key)) ?? [])])
        .filter(row => !type || row.type === type));
      if (candidates.size) return [...candidates].map(row => row.contentId);
    }
    return [];
  };
}

function contentType(value: unknown): Entry["type"] | undefined {
  if (typeof value !== "string") return;
  const key = value.trim().toLowerCase();
  if (key === "class" || key === "classes") return "class";
  if (/^(armor|armors|equipment|weapon|weapons|gear|shields?|wondrous|rings?|rods?|magicitem|accessor(?:y|ies))$/.test(key)) return "gear";
  return (["race", "skill", "trait", "feat", "spell"] as const).find(type => key === type || key === `${type}s`);
}

function label(value: string) {
  return JSON.stringify(publicName(value).slice(0, 120));
}

function dictionaries(value: unknown, defaultCode: string): [string, unknown][] | undefined {
  if (Array.isArray(value)) return [[defaultCode, value]];
  if (!localeRecord(value)) return;
  const locales = own(value, "locales");
  const bundled = Object.hasOwn(value, "locales") || own(value, "format") === format;
  if (bundled) {
    assert(localeRecord(locales) && (!Object.hasOwn(value, "format") || own(value, "format") === format) &&
      (!Object.hasOwn(value, "version") || own(value, "version") === 1), "不支持的语言包版本 / Unsupported locale bundle");
    const codes = Object.keys(locales);
    assert(codes.length <= localeLanguageLimit, "语言数量超限 / Too many languages");
    return codes.map(code => [code, own(locales, code)]);
  }
  if (!Object.hasOwn(value, "entries")) return;
  const code = own(value, "language") ?? own(value, "lang") ?? defaultCode;
  assert(typeof code === "string", "无效语言代码 / Invalid locale code");
  return [[code, own(value, "entries")]];
}

type ActorImportRow = { code: string; id: string; value: Record<string, unknown>; source: string };
const hiddenItem = "已跳过不可公开的内嵌条目 / Non-disclosable embedded entry skipped";
const noActor = "Actor 合集或条目不可用 / Actor pack or entry unavailable";
const invalidActorTarget = "Actor 合集未匹配或存在歧义 / Unmatched or ambiguous Actor pack";
const actorFields = new Set<string>([...localeFields, ...babeleIdentityFields, "items", "type"]);

function actorPackRoute({ path, value, archive }: Source, packs: ReadonlyMap<string, LabPack>, selected?: string) {
  if (localeRecord(value) && Object.hasOwn(value, "locales")) return;
  const types = ["documentName", "type"].map(field => own(value, field));
  const item = types.some(type => (typeof type === "string" && type.toLowerCase() === "item") || !!contentType(type));
  const match = (key: string) => !safeBabeleIdentity(key) || !key ? [] : packs.has(key) ? [key] :
    key.includes(".") ? [] : [...packs.keys()].filter(id => id.split(".").at(-1) === key);
  const filename = path.split("/").at(-1)?.replace(/\.json$/i, "") ?? "";
  const fileItem = contentType(filename.split(".").at(-1));
  const metadata = localeRecord(value) ? ["collection", "pack"].filter(field => Object.hasOwn(value, field)) : [];
  const fromPath = match(filename);
  if (!fromPath.length && !metadata.length && !item && !fileItem && archive)
    fromPath.push(...match(archive.split("/").at(-1)?.replace(/\.zip$/i, "") ?? ""));
  const fromMeta = metadata.map(field => {
    const raw = own(value, field);
    return typeof raw === "string" && raw.length <= 512 ? match(raw.trim()) : [];
  });
  const matchesActor = [fromPath, ...fromMeta].some(matches =>
    matches.some(id => packs.get(id)?.documentName === "Actor"));
  const entries = own(value, "entries");
  const actor = types.some(type => typeof type === "string" && type.toLowerCase() === "actor") ||
    !item && !fileItem && (Array.isArray(entries) || localeRecord(entries)) &&
      Object.keys(entries).some(key => own(own(entries, key), "items") !== undefined);
  if (!selected && !actor && !matchesActor) return;
  if ((item || fileItem && !metadata.length) && !actor && !matchesActor) return;
  const evidence = [...fromMeta, ...(fromPath.length ? [fromPath] : [])];
  if (!selected && !evidence.length) return { pack: undefined };
  const candidates = (selected ? [selected] : evidence[0] ?? []).filter(id => evidence.every(set => set.includes(id)));
  const pack = candidates.length === 1 ? packs.get(candidates[0]) : undefined;
  return { pack: !item && readableActorPack(pack) ? pack : undefined };
}

function babeleRow(value: unknown): value is Record<string, unknown> {
  return localeRecord(value) && Reflect.ownKeys(value).every(key => typeof key === "string" && safeKey(key));
}

/** Resolve only referenced Actor documents; never expose embedded source names in diagnostics. */
export async function prepareActorLocales(sources: readonly Source[], current: Locales, defaultCode = "cn",
  selected?: string) {
  const packs = new Map(Array.from(typeof game === "undefined" ? [] : game.packs ?? [],
    (pack): [string, LabPack] => [pack.collection, pack]));
  if (selected) assert(readableActorPack(packs.get(selected)), invalidActorTarget);
  const handled = new Set<Source>();
  const rows: ActorImportRow[] = [];
  const issues: { kind: IssueKind; detail: string }[] = [];
  const documents = new Map<string, foundry.documents.Actor | undefined>();
  const indexes = new Map<string, ReturnType<typeof babeleMatcher> | undefined>();
  let scanned = 0;
  const issue = (kind: IssueKind, detail: string) => { issues.push({ kind, detail }); };
  const count = (n: number) => {
    scanned += n;
    assert(scanned <= localeRowLimit, "条目数量超限 / Too many translation rows");
  };
  const document = async (pack: LabPack, id: string) => {
    const key = actorLocaleKey(pack.collection, id);
    if (!key) return;
    if (!documents.has(key)) documents.set(key, await getLocaleActor(pack, id));
    return documents.get(key);
  };
  const targetState = (key: string) => {
    const target = actorLocaleTarget(key);
    const pack = target && packs.get(target.pack);
    if (!target || !readableActorPack(pack) || game.packs?.get(target.pack) !== pack) return;
    const actor = documents.get(actorLocaleKey(target.pack, target.id)!);
    if (!actor || !readableLocaleActor(actor)) return;
    if (target.item === undefined) return "visible";
    const item = actor.items.get(target.item);
    if (item && sealedLocaleItem(item)) return "sealed";
    if (item && readableLocaleItem(actor, item)) return "visible";
  };
  const admit = (code: string, key: string, value: Record<string, unknown>, at: string) => {
    if (targetState(key) === "visible") rows.push({ code, id: key, value, source: at });
    else issue("ignored", `${at}: ${actorLocaleTarget(key)?.item ? hiddenItem : noActor}`);
  };
  for (const [file, source] of sources.entries()) {
    const route = actorPackRoute(source, packs, selected);
    const at = `Actor JSON #${file + 1}`;
    if (route) {
      handled.add(source);
      if (!route.pack) {
        issue("ambiguous", `${at}: ${invalidActorTarget}`);
        continue;
      }
    } else if (!localeRecord(source.value) || !Object.hasOwn(source.value, "locales")) continue;
    const collections = dictionaries(source.value, defaultCode);
    if (!collections) {
      if (route) issue("ignored", `${at}: ${noActor}`);
      continue;
    }
    for (const [rawCode, entries] of collections) {
      const code = canonicalLanguage(rawCode);
      const array = Array.isArray(entries);
      if (!code || !array && !localeRecord(entries)) {
        if (route) issue("ignored", at);
        continue;
      }
      const keys = Object.keys(entries).filter(key => route || !array && isActorLocaleKey(key));
      count(keys.length);
      for (const [i, key] of keys.entries()) {
        const row = own(entries, key);
        const label = `${at}:${i + 1}`;
        if (!safeBabeleIdentity(key) || !babeleRow(row)) {
          issue("ignored", label);
          continue;
        }
        if (!route) {
          const target = actorLocaleTarget(key);
          const pack = target && packs.get(target.pack);
          if (!target || !readableActorPack(pack) || !await document(pack, target.id)) issue("unknown", `${label}: ${noActor}`);
          else admit(code, key, row, label);
          continue;
        }
        const pack = route.pack;
        if (!pack) continue;
        if (!indexes.has(pack.collection)) {
          const index = await pack.getIndex().catch(() => undefined);
          indexes.set(pack.collection, index && babeleMatcher(Array.from(index, row => ({ id: row._id, name: row.name }))));
        }
        const candidates = indexes.get(pack.collection)?.(key, row, array) ?? [];
        if (candidates.length !== 1) {
          issue(candidates.length ? "ambiguous" : "unknown", label);
          continue;
        }
        const [id] = candidates;
        const actor = await document(pack, id);
        const storage = actorLocaleKey(pack.collection, id);
        if (!actor || !storage) {
          issue("unknown", `${label}: ${noActor}`);
          continue;
        }
        const items = own(row, "items");
        if (babeleIdentityFields.some(field => Object.hasOwn(row, field) && typeof own(row, field) !== "string")) {
          issue("ignored", label);
          continue;
        }
        if (Object.keys(row).some(key => !actorFields.has(key))) issue("ignored", label);
        if (items === undefined || localeFields.some(field => Object.hasOwn(row, field))) admit(code, storage, row, label);
        if (items === undefined) continue;
        const itemArray = Array.isArray(items);
        if (!itemArray && !localeRecord(items)) {
          issue("ignored", label);
          continue;
        }
        const embeddedKeys = Object.keys(items);
        count(embeddedKeys.length);
        const match = babeleMatcher(actor.items);
        for (const [n, itemKey] of embeddedKeys.entries()) {
          const value = own(items, itemKey);
          const at = `${label}.items[${n + 1}]`;
          if (!safeBabeleIdentity(itemKey) || !babeleRow(value) ||
              babeleIdentityFields.some(field => Object.hasOwn(value, field) && typeof own(value, field) !== "string")) {
            issue("ignored", at);
            continue;
          }
          const candidates = match(itemKey, value, itemArray);
          const target = candidates.length === 1 && actorLocaleKey(pack.collection, id, candidates[0]);
          if (!target) issue(candidates.length > 1 ? "ambiguous" : "unknown", at);
          else admit(code, target, value, at);
        }
      }
    }
  }
  const stored = new Set(Object.values(current).flatMap(rows => Object.keys(rows).filter(isActorLocaleKey)));
  for (const key of stored) {
    const target = actorLocaleTarget(key);
    const pack = target && packs.get(target.pack);
    if (target && readableActorPack(pack)) await document(pack, target.id);
  }
  return { handled, rows, issues, targetState, scanned };
}

type ActorImports = Awaited<ReturnType<typeof prepareActorLocales>>;

export function previewLocales(sources: readonly Source[], current: Locales, defaultCode = "cn",
  rows: readonly Entry[] = catalog, ignored: readonly string[] = [], legacy?: unknown, actors?: ActorImports) {
  assert(validLocales(current), "现有译文设置无效 / Invalid existing locales setting");
  const match = lookup(rows);
  const counts: Record<IssueKind, number> = { ambiguous: 0, unknown: 0, missing: 0, cleaned: 0, conflict: 0, ignored: 0 };
  const issues: { kind: IssueKind; detail: string }[] = [];
  const issue = (kind: IssueKind, detail: string) => {
    if (counts[kind]++ < reportLimit) issues.push({ kind, detail });
  };
  ignored.forEach(path => issue("ignored", label(path)));
  actors?.issues.forEach(({ kind, detail }) => issue(kind, detail));
  const incoming = new Map<string, Map<string, Map<Field, string | null>>>();
  const aliases = ["contentId", "docId", "legacyId", "id", "_id", "original", "originalName"];
  const allowed = new Set<string>([...localeFields, ...aliases, "type"]);
  const known = new Map(rows.map(row => [row.contentId, row]));
  const oldText = (code: string, id: string, field: Field) => code === "cn" && field !== "displayName"
    ? publicLocaleText(own(own(legacy, known.get(id)?.docId ?? ""), field), field) : undefined;
  let scanned = actors?.scanned ?? 0;
  function collect(code: string, id: string, value: Record<string, unknown>, source: string) {
    const byId = incoming.get(code) ?? new Map<string, Map<Field, string | null>>();
    incoming.set(code, byId);
    assert(incoming.size <= localeLanguageLimit, "语言数量超限 / Too many languages");
    const fields = byId.get(id) ?? new Map<Field, string | null>();
    let found = false;
    for (const field of localeFields) {
      if (!Object.hasOwn(value, field)) continue;
      const raw = own(value, field);
      const text = publicLocaleText(raw, field);
      if (typeof raw === "string" && raw !== (text ?? "")) issue("cleaned", `${source} · ${field}`);
      if (!text) {
        issue("missing", `${source} · ${field}`);
        continue;
      }
      found = true;
      const prior = fields.get(field);
      if (prior === undefined) fields.set(field, text);
      else if (prior !== null && prior !== text) {
        fields.set(field, null);
        issue("conflict", `${source} → ${id}.${field}: 包内不一致，已跳过 / Disagreement within import; skipped`);
      }
    }
    if (found) byId.set(id, fields);
    else if (!localeFields.some(field => Object.hasOwn(value, field))) issue("missing", source);
  }
  const identifier = (value: unknown) => typeof value === "string" && value.length <= 512 ? value.trim() : "";
  for (const source of sources) {
    if (actors?.handled.has(source)) continue;
    const { path, value } = source;
    const rawType=own(value,"type");
    if (rawType!=null && rawType!=="" && rawType!=="Item" && !contentType(rawType)) {
      issue("ignored",label(path));continue;
    }
    const fileType = localeRecord(value) && Object.hasOwn(value, "locales") ? undefined :
      contentType(own(value, "type")) ?? contentType(path.split("/").at(-1)?.replace(/\.json$/i, "").split(".").at(-1));
    const collections = dictionaries(value, defaultCode);
    if (!collections) {
      issue("ignored", label(path));
      continue;
    }
    for (const [rawCode, entries] of collections) {
      const code = canonicalLanguage(rawCode);
      if (!code || (!Array.isArray(entries) && !localeRecord(entries))) {
        issue("ignored", `${label(path)}: ${label(rawCode)}`);
        continue;
      }
      const isArray = Array.isArray(entries);
      const bundle = localeRecord(value) && Object.hasOwn(value, "locales");
      const keys = Object.keys(entries).filter(key => !actors || !bundle || isArray || !isActorLocaleKey(key));
      scanned += keys.length;
      assert(scanned <= localeRowLimit, "条目数量超限 / Too many translation rows");
      if (!incoming.has(code)) incoming.set(code, new Map());
      assert(incoming.size <= localeLanguageLimit, "语言数量超限 / Too many languages");
      for (const key of keys) {
        if (bundle && !isArray && isActorLocaleKey(key)) {
          issue("ignored", noActor);
          continue;
        }
        const source = `${label(path)} ${code}:${label(key)}`;
        const value = own(entries, key);
        if (!safeKey(key) || !localeRecord(value) || Object.keys(value).some(k => !safeKey(k))) {
          issue("ignored", source);
          continue;
        }
        const identity = [isArray ? "" : identifier(key), ...aliases.slice(0, 5).map(k => identifier(own(value, k)))].filter(Boolean);
        const names = aliases.slice(5).map(k => identifier(own(value, k))).filter(Boolean);
        if ([...identity, ...names].some(k => !safeKey(k))) {
          issue("ignored", source);
          continue;
        }
        const type=own(value,"type");
        if (type!=null && type!=="" && !contentType(type)) {
          issue("ignored",source);continue;
        }
        const hint = contentType(type) ?? fileType;
        const candidates = match(identity, names, hint);
        if (candidates.length !== 1) {
          issue(candidates.length ? "ambiguous" : "unknown",
            `${source}: ${[...identity, ...names, ...candidates].slice(0, 10).map(label).join(" / ")}`);
          continue;
        }
        const [id] = candidates;
        if (Object.keys(value).some(k => !allowed.has(k))) {
          issue("ignored", `${source}: 非展示字段 / Non-display fields`);
        }
        collect(code, id, value, source);
      }
    }
  }

  for (const row of actors?.rows ?? []) if (actors?.targetState(row.id) === "visible") {
    collect(row.code, row.id, row.value, row.source);
  }
  const next = copy(current);
  const changes: Change[] = [];
  let removed = 0;
  for (const [code, dictionary] of Object.entries(next)) {
    for (const id of Object.keys(dictionary)) if (actors?.targetState(id) === "sealed") {
      delete dictionary[id];
      removed++;
    }
    if (!Object.keys(dictionary).length && Object.keys(current[code]).length) delete next[code];
  }
  let added = 0;
  const coverage: { code: string; missingNames: number; missingDescriptions: number;
    entries: { id: string; name: string; fields: Field[] }[] }[] = [];
  for (const [code, entries] of incoming) {
    for (const [id, fields] of entries) {
      const previous = Object.hasOwn(current[code] ?? {}, id) ? current[code][id] : undefined;
      let changed = false;
      for (const [field, after] of fields) {
        if (after === null) continue;
        const before = publicLocaleText(previous?.[field],field) ?? oldText(code, id, field);
        if (after===before) continue;
        if (before !== undefined && before !== after) {
          issue("conflict", `${code}:${id}.${field}: 将覆盖已有译文 / Replaces existing text`);
        }
        const output = next[code] ??= Object.create(null);
        (output[id] ??= {})[field] = after;
        changes.push({ code, id, field, before, after });
        changed = true;
      }
      if (!previous && changed) added++;
    }
    const gaps = rows.flatMap(row => {
      const fields = (["name", "description"] as const).filter(field =>
        !next[code]?.[row.contentId]?.[field] && !oldText(code, row.contentId, field));
      return fields.length ? [{ id: row.contentId, name: row.en.name, fields }] : [];
    });
    coverage.push({ code, missingNames: gaps.filter(row => row.fields.includes("name")).length,
      missingDescriptions: gaps.filter(row => row.fields.includes("description")).length, entries: gaps });
  }
  assert(validLocales(next), "合并后的译文超限或格式无效 / Merged locales exceed limits or are invalid");
  return { next, changes, counts, issues, added, coverage, removed };
}

const crcTable = Uint32Array.from({ length: 256 }, (_, i) => {
  for (let bit = 0; bit < 8; bit++) i = (i >>> 1) ^ (i & 1 ? 0xedb88320 : 0);
  return i;
});

function crc32(bytes: Uint8Array) {
  let crc = -1;
  for (const byte of bytes) crc = (crc >>> 8) ^ crcTable[(crc ^ byte) & 255];
  return (crc ^ -1) >>> 0;
}

async function inflate(bytes: Uint8Array, size: number): Promise<Uint8Array> {
  let input = 0;
  const source = new ReadableStream<Uint8Array<ArrayBuffer>>({
    pull(controller) {
      const end = Math.min(input + 4096, bytes.length);
      if (end > input) controller.enqueue(new Uint8Array(bytes.subarray(input, end)));
      input = end;
      if (input === bytes.length) controller.close();
    }
  });
  const reader = source.pipeThrough(new DecompressionStream("deflate-raw")).getReader();
  const output = new Uint8Array(size);
  let offset = 0;
  try {
    while (true) {
      const chunk = await reader.read();
      if (chunk.done) break;
      if (offset + chunk.value.length > size) {
        await reader.cancel().catch(() => undefined);
        throw new Error("ZIP 解压大小不符 / Expanded ZIP size mismatch");
      }
      output.set(chunk.value, offset);
      offset += chunk.value.length;
    }
  } finally { reader.releaseLock(); }
  assert(offset === size, "ZIP 解压大小不符 / Expanded ZIP size mismatch");
  return output;
}

const invalidZip = "ZIP 结构无效或包含不支持的特性 / Invalid or unsupported ZIP";
const metadata = /^(?:manifest|module|system|package(?:-lock)?)\.json$/i;

function translationPath(path: string) {
  const parts = path.split("/");
  return path.length <= 512 && parts.length <= 12 && !/[\\:\u0000-\u001f\u007f]/.test(path) &&
    parts.every(p => p && !p.startsWith(".") && p !== "__MACOSX" && p.trim() === p) &&
    /\.json$/i.test(path) && !metadata.test(parts.at(-1)!);
}

export async function readLocaleFile(name: string, bytes: Uint8Array) {
  const sources: Source[] = [];
  const ignored: string[] = [];
  const parse = (path: string, contents: Uint8Array, archive?: string) => {
    try { sources.push({ path, value: JSON.parse(decoder.decode(contents)), ...(archive && { archive }) }); }
    catch { throw new Error(`无效的 UTF-8 JSON / Invalid UTF-8 JSON: ${label(path)}`); }
  };
  if (/\.json$/i.test(name)) {
    assert(bytes.length <= localeFileLimit, "JSON 超过 8 MiB / JSON exceeds 8 MiB");
    parse(name, bytes);
    return { sources, ignored };
  }
  assert(/\.zip$/i.test(name) && bytes.length <= archiveLimit, "仅支持 JSON 或 32 MiB 内的 ZIP / Choose JSON or a ZIP up to 32 MiB");
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  const u16 = (p: number) => view.getUint16(p, true);
  const u32 = (p: number) => view.getUint32(p, true);
  let end = bytes.length - 22;
  for (; end >= Math.max(0, bytes.length - 22 - 65535); end--) {
    if (u32(end) === 0x06054b50 && end + 22 + u16(end + 20) === bytes.length) break;
  }
  assert(end >= Math.max(0, bytes.length - 22 - 65535), invalidZip);
  const count = u16(end + 10);
  const central = u32(end + 16);
  assert(count <= archiveFileLimit, "ZIP 文件数量超限 / Too many ZIP entries");
  assert(u32(end + 4) === 0 && u16(end + 8) === count && central + u32(end + 12) === end, invalidZip);
  const entries: { path: string; offset: number; size: number; compressed: number; method: number; crc: number }[] = [];
  const seen = new Set<string>();
  let total = 0;
  let p = central;
  for (let i = 0; i < count; i++) {
    assert(p + 46 <= end && u32(p) === 0x02014b50, invalidZip);
    const length = u16(p + 28);
    const start = p + 46;
    const next = start + length + u16(p + 30) + u16(p + 32);
    assert(length > 0 && next <= end && u16(p + 34) === 0, invalidZip);
    let path: string;
    try { path = length > 1024 ? "" : decoder.decode(bytes.subarray(start, start + length)); }
    catch { path = ""; }
    const flags = u16(p + 8), method = u16(p + 10), crc = u32(p + 16);
    const compressed = u32(p + 20), size = u32(p + 24), attrs = u32(p + 38), local = u32(p + 42);
    p = next;
    const type = (attrs >>> 16) & 0xf000;
    if (!translationPath(path) || (attrs & 0x18) !== 0 || (type !== 0 && type !== 0x8000)) {
      ignored.push(path || `ZIP #${i + 1}`);
      continue;
    }
    assert(!seen.has(path.toLowerCase()), "ZIP 路径重复 / Duplicate ZIP path");
    seen.add(path.toLowerCase());
    total += size;
    assert(size <= localeFileLimit && total <= totalLimit, "解压后 JSON 超限 / Expanded JSON exceeds limits");
    assert((method === 0 || method === 8) && (flags & ~(method === 8 ? 0x080e : 0x0808)) === 0 &&
      (method !== 0 || compressed === size), invalidZip);
    assert(local + 30 <= central && u32(local) === 0x04034b50, invalidZip);
    const offset = local + 30 + length + u16(local + 28);
    assert(u16(local + 6) === flags && u16(local + 8) === method && u16(local + 26) === length &&
      offset + compressed <= central && bytes.subarray(start, start + length)
        .every((byte, j) => bytes[local + 30 + j] === byte), invalidZip);
    const sizes = [u32(local + 14), u32(local + 18), u32(local + 22)];
    assert(sizes.every((value, j) => value === [crc, compressed, size][j] || ((flags & 8) !== 0 && value === 0)), invalidZip);
    entries.push({ path, offset, size, compressed, method, crc });
  }
  assert(p === end, invalidZip);
  for (const entry of entries) {
    const data = bytes.subarray(entry.offset, entry.offset + entry.compressed);
    const contents = entry.method === 0 ? data : await inflate(data, entry.size);
    assert(crc32(contents) === entry.crc, "ZIP 校验不符 / ZIP CRC mismatch");
    parse(entry.path, contents, name);
  }
  return { sources, ignored };
}

export function exportLocales(value: Locales, rows: readonly Entry[] = catalog, legacy?: unknown, actors?: ActorImports): Uint8Array {
  assert(validLocales(value), "现有译文设置无效 / Invalid existing locales setting");
  const locales: Locales = Object.create(null);
  const ids = new Set(rows.map(row => row.contentId));
  for (const [code, dictionary] of Object.entries(value)) {
    for (const [id, text] of Object.entries(dictionary)) {
      if (ids.has(id) || actors?.targetState(id) === "visible") (locales[code] ??= Object.create(null))[id] = Object.fromEntries(
        Object.entries(text).map(([field,value])=>[field,publicName(value)]));
    }
  }
  for (const { contentId, docId } of rows) {
    const old = own(legacy, docId);
    const text: LocaleText = { ...locales.cn?.[contentId] };
    for (const field of ["name", "description"] as const) {
      const fallback = publicLocaleText(own(old, field), field);
      if (fallback && text[field] === undefined) text[field] = fallback;
    }
    if (Object.keys(text).length) (locales.cn ??= Object.create(null))[contentId] = text;
  }
  assert(validLocales(locales), "导出译文超限 / Locale export exceeds limits");
  const bytes = new TextEncoder().encode(JSON.stringify({ format, version: 1, locales }));
  return zipSync({ "locales.json": bytes }, { level: 6 });
}

const dialog = () => foundry.applications.api.DialogV2;
const title = "词条翻译 / Content translations";
const fail = (error: unknown) => {
  const reason = error instanceof Error ? `: ${error.message}` : "";
  ui.notifications.error(esc(`操作失败 / Operation failed${reason}`));
};

export async function chooseLanguage(): Promise<void> {
  const previous = game.settings.get(localeScope, "contentLanguage");
  const current = canonicalLanguage(previous);
  const titles = new Map([["en", "English"], ["cn", "简体中文"], ["zh-TW", "繁體中文"], ["ja", "日本語"]]);
  const settings = game.settings.get(localeScope, "locales");
  const codes = new Set([...titles.keys(), ...(localeRecord(settings) ? Object.keys(settings) : []), language()]);
  if (current) codes.add(current);
  const choices = [...codes].filter(code => canonicalLanguage(code) === code)
    .map(code => `<option value="${esc(code)}"${code === current ? " selected" : ""}>${esc(titles.get(code) ?? code)}</option>`);
  const result = await dialog().input({ window: { title: "内容语言 / Content language" }, rejectClose: false,
    content: `<label>内容语言 / Content language <select name="language"><option value="">跟随 Foundry / Follow Foundry</option>${choices.join("")}</select></label>`,
    ok: { label: "应用 / Apply" } });
  if (!result) return;
  const code = result.language;
  if (typeof code !== "string" || (code !== "" && (!codes.has(code) || canonicalLanguage(code) !== code)) || code === previous) return;
  await game.settings.set(localeScope, "contentLanguage", code);
  refreshActorLocales();
}

export async function translate(): Promise<void> {
  const owner = game.user.id;
  try {
    checkGM();
    let file: File | undefined;
    const options = Array.from(game.packs ?? []).filter(readableActorPack).sort((a, b) => a.collection.localeCompare(b.collection));
    const choice = await dialog().input({ window: { title }, rejectClose: false, ok: { label: "生成预览 / Preview" },
      content: `<div class="reborn-battle">
        <p>仅更改显示文本，不更新规则。/ Display text only; rules are unchanged.</p>
        <label>翻译包 / Translation pack <input type="file" name="archive" accept=".json,.zip"></label>
        <label>未标注语言时 / Default for untagged packs <input name="language" value="cn" maxlength="35"></label>
        <label>外部 Actor 合集 / External Actor pack <select name="actorPack">
          <option value="">自动匹配 / Auto-detect</option>${options.map(pack =>
            `<option value="${esc(pack.collection)}">${esc(pack.collection)}</option>`).join("")}</select></label>
        <button type="button" data-reborn="export-locales">导出当前译文 ZIP / Export current locales ZIP</button>
      </div>`,
      render: (_, app) => {
        const picker = app.element.querySelector<HTMLInputElement>("[name=archive]");
        picker?.addEventListener("change", () => { file = picker.files?.[0]; });
        app.element.querySelector("[data-reborn=export-locales]")?.addEventListener("click", async () => {
          try {
            checkGM();
            const current = world();
            const saved = JSON.stringify(current);
            const actors = await prepareActorLocales([], current);
            checkGM();
            assert(game.user.id === owner && saved === JSON.stringify(world()),
              "译文设置已变动，请重试 / Translations changed; try again");
            download("pf1-reborn-locales.zip", exportLocales(current, catalog, game.settings.get(localeScope, "translations"), actors));
          } catch (error) { fail(error); }
        });
      } });
    if (!choice) return;
    const code = canonicalLanguage(typeof choice.language === "string" && choice.language.trim() ? choice.language : "cn");
    assert(code, "无效语言代码 / Invalid locale code");
    const selected = choice.actorPack === "" || choice.actorPack === undefined ? undefined : choice.actorPack;
    assert(selected === undefined || typeof selected === "string" && options.some(pack => pack.collection === selected),
      invalidActorTarget);
    assert(file && (/\.(?:json|zip)$/i.test(file.name)) && file.size <= (/\.json$/i.test(file.name) ? localeFileLimit : archiveLimit),
      "请选择 JSON（8 MiB）或 ZIP（32 MiB）/ Choose a JSON (8 MiB) or ZIP (32 MiB)");
    const { sources, ignored } = await readLocaleFile(file.name, new Uint8Array(await file.arrayBuffer()));
    checkGM();
    const current = world();
    const snapshot = JSON.stringify(current);
    const old = game.settings.get(localeScope, "translations");
    const legacy = JSON.stringify(old);
    const actors = await prepareActorLocales(sources, current, code, selected);
    checkGM();
    assert(game.user.id === owner, "权限已变动 / Permission changed");
    const preview = previewLocales(sources, current, code, catalog, ignored, old, actors);
    const { changes, counts, issues, added, coverage, removed } = preview;
    const list = (items: string[]) => `<ul>${items.map(text => `<li>${esc(text)}</li>`).join("")}</ul>`;
    const show = (text?: string) => text === undefined ? "—" : text.length > 200 ? `${text.slice(0, 200)}…` : text;
    const approved = await dialog().confirm({ window: { title }, rejectClose: false,
      yes: { label: "确认合并 / Merge", disabled: !changes.length && !removed }, no: { label: "取消 / Cancel" },
      content: `<div class="reborn-battle" style="max-height:65vh;overflow:auto">
        <p>新增覆盖 / New entries: ${added} · 修改字段 / Changed fields: ${changes.length}</p>
        ${removed ? `<p>清除已密封译文 / Sealed entries to remove: ${removed}</p>` : ""}
        ${list(Object.entries(counts).map(([key, count]) => `${issueLabels[key as IssueKind]}: ${count}`))}
        <details><summary>待译词条（仍回退）/ Untranslated entries</summary>
          <label>语言 / Language <select name="coverage-language">${coverage.map(r =>
            `<option value="${esc(r.code)}">${esc(r.code)} · ${r.missingNames} 名称 / names · ${r.missingDescriptions} 说明 / descriptions</option>`).join("")}</select></label>
          <ul class="reborn-locale-gaps"></ul>
        </details><details open><summary>变更（前 ${reportLimit} 项）/ Changes (first ${reportLimit})</summary>
          ${list(changes.slice(0, reportLimit).map(change => actorLocaleTarget(change.id)?.item
            ? `${change.code}:${change.id}.${change.field}: 内嵌译文变更 / Embedded translation changed`
            : `${change.code}:${change.id}.${change.field}: ${show(change.before)} → ${show(change.after)}`))}
        </details><details><summary>问题明细（每类前 ${reportLimit} 项）/ Issues (first ${reportLimit} per kind)</summary>
          ${list(issues.map(({ kind, detail }) => `${issueLabels[kind]}: ${detail}`))}
        </details></div>`,
      render: (_, app) => {
        const select = app.element.querySelector<HTMLSelectElement>("[name=coverage-language]");
        const output = app.element.querySelector<HTMLUListElement>(".reborn-locale-gaps");
        if (!select || !output) return;
        const refresh = () => {
          const gaps = coverage.find(row => row.code === select.value)?.entries ?? [];
          output.replaceChildren(...gaps.map(({ id, name, fields }) => {
            const item = output.ownerDocument.createElement("li");
            item.textContent = `${name} (${id}) · ${fields.map(field => field === "name" ? "名称 / Name" : "说明 / Description").join(" · ")}`;
            return item;
          }));
        };
        select.addEventListener("change", refresh);
        refresh();
      } });
    if (!approved || !changes.length && !removed) return;
    await turnWrite(async () => {
      checkGM();
      const needsRecheck = actors.handled.size || actors.rows.length || removed;
      const latest = needsRecheck ? previewLocales(sources, current, code, catalog, ignored, old,
        await prepareActorLocales(sources, current, code, selected)) : preview;
      checkGM();
      assert(game.user.id === owner && snapshot === JSON.stringify(world()) &&
        legacy === JSON.stringify(game.settings.get(localeScope, "translations")) && equal(latest.next, preview.next),
      "译文设置已变动，请重新预览 / Translations changed; preview again");
      await game.settings.set(localeScope, "locales", latest.next);
      assert(equal(world(),latest.next),"译文写入后核对失败 / Locale write verification failed");
    });
    refreshActorLocales();
    ui.notifications.info(`已合并 / Merged: ${changes.length}${removed ? ` · 已清除 / Removed: ${removed}` : ""}`);
  } catch (error) { fail(error); }
}
