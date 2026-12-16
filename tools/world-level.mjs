import { mkdtemp, realpath, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { isAbsolute, join, relative, sep } from "node:path";
import { ClassicLevel } from "classic-level";

const MiB = 1024 * 1024;
const MAX_FILES = 4096;
const MAX_INPUT = 512 * MiB;
const MAX_BLOCK = 32 * MiB;
const MAX_HISTORY_ENTRIES = 1_000_000;
const MAX_ROWS = 200_000;
const MAX_JSON = 16 * MiB;
const MAX_JSON_TOTAL = 128 * MiB;
const MAX_JSON_TOKENS = 4_000_000;
const MAX_JSON_DEPTH = 64;
const MAX_KEY = 2048;
const MAX_KEY_DEPTH = 8;

const ROOTS = new Set([
  "actors", "items", "scenes", "folders", "journal", "tables", "playlists", "macros", "adventures"
]);
const ARRAYS = new Map(Object.entries({
  actors: ["items", "effects"],
  items: ["effects"],
  journal: ["pages", "categories"],
  tables: ["results"],
  playlists: ["sounds"],
  scenes: ["drawings", "lights", "notes", "regions", "sounds", "templates", "tiles", "tokens", "walls", "levels"],
  regions: ["behaviors"],
  delta: ["items", "effects"],
  actorDelta: ["items", "effects"],
  adventures: ["actors", "cards", "combats", "folders", "items", "journal", "macros", "playlists", "scenes", "tables"],
  cards: ["cards"],
  combats: ["combatants", "groups"]
}));
const TOKEN_SINGLETONS = ["delta", "actorDelta"];
const NO_FIELDS = [];
const ID = /^[A-Za-z0-9_-]{1,128}$/u;
const FORBIDDEN_PROPERTIES = new Set(["__proto__", "prototype", "constructor"]);
const UTF8 = new TextDecoder("utf-8", { fatal: true, ignoreBOM: true });

class LevelReadError extends Error {}

function storage(condition) {
  if (!condition) throw new LevelReadError("Invalid or incomplete LevelDB snapshot.");
}

function documents(condition) {
  if (!condition) throw new LevelReadError("Invalid Foundry document data.");
}

function limit(condition) {
  if (!condition) throw new LevelReadError("LevelDB import limit exceeded.");
}

const CRC32C = Uint32Array.from({ length: 256 }, (_, i) => {
  for (let bit = 0; bit < 8; bit++) i = (i >>> 1) ^ ((i & 1) ? 0x82f63b78 : 0);
  return i;
});

function maskedChecksum(bytes) {
  let crc = 0xffffffff;
  for (const byte of bytes) crc = CRC32C[(crc ^ byte) & 255] ^ (crc >>> 8);
  crc ^= 0xffffffff;
  return (((crc >>> 15) | (crc << 17)) + 0xa282ead8) >>> 0;
}

class Bytes {
  constructor(bytes) {
    this.bytes = bytes;
    this.pos = 0;
  }

  get remaining() { return this.bytes.length - this.pos; }

  take(length) {
    storage(length <= this.remaining);
    this.pos += length;
    return this.bytes.subarray(this.pos - length, this.pos);
  }

  number() {
    let value = 0;
    for (let shift = 0; shift <= 49; shift += 7) {
      storage(this.remaining > 0);
      const byte = this.bytes[this.pos++];
      value += (byte & 127) * 2 ** shift;
      if (byte < 128) {
        storage(Number.isSafeInteger(value));
        return value;
      }
    }
    storage(false);
  }

  slice() { return this.take(this.number()); }
}

// classic-level does not expose paranoid_checks: recovery can otherwise skip a bad WAL record.
function* records(bytes) {
  const blockSize = 32768;
  let chunks = [];
  let length = 0;
  for (let pos = 0; pos < bytes.length;) {
    const start = pos;
    const blockRemaining = blockSize - (pos % blockSize);
    if (blockRemaining < 7) {
      pos += blockRemaining;
      storage(pos <= bytes.length && bytes.subarray(start, pos).every(byte => byte === 0));
      continue;
    }
    storage(bytes.length - pos >= 7);
    const size = bytes.readUInt16LE(pos + 4);
    const type = bytes[pos + 6];
    pos += 7 + size;
    storage(pos <= bytes.length && pos - start <= blockRemaining);
    storage(bytes.readUInt32LE(start) === maskedChecksum(bytes.subarray(start + 6, pos)));
    storage(type >= 1 && type <= 4 && (type <= 2) === (chunks.length === 0));

    const payload = bytes.subarray(start + 7, pos);
    if (type === 1) {
      yield payload;
    } else {
      length += size;
      limit(length <= MAX_BLOCK);
      chunks.push(payload);
      if (type === 4) {
        yield Buffer.concat(chunks, length);
        chunks = [];
        length = 0;
      }
    }
  }
  storage(!chunks.length);
}

function activeFiles(manifest) {
  let log, next, sequence;
  let previous = 0;
  let comparator = false;
  let entries = 0;
  const tables = new Map();
  for (const record of records(manifest)) {
    storage(record.length > 0);
    const fields = new Bytes(record);
    while (fields.remaining) {
      limit(++entries <= MAX_HISTORY_ENTRIES);
      switch (fields.number()) {
        case 1:
          storage(fields.slice().equals(Buffer.from("leveldb.BytewiseComparator")));
          comparator = true;
          break;
        case 2: log = fields.number(); break;
        case 3: next = fields.number(); break;
        case 4: sequence = fields.number(); break;
        case 5:
          storage(fields.number() < 7 && fields.slice().length >= 8);
          break;
        case 6: {
          const level = fields.number();
          const number = fields.number();
          storage(level < 7);
          if (tables.get(number)?.level === level) tables.delete(number);
          break;
        }
        case 7: {
          const level = fields.number();
          const number = fields.number();
          const size = fields.number();
          const first = fields.slice();
          const last = fields.slice();
          storage(level < 7 && number > 0 && first.length >= 8 && last.length >= 8 && !tables.has(number));
          tables.set(number, { level, size });
          limit(tables.size <= MAX_FILES);
          break;
        }
        case 9: previous = fields.number(); break;
        default: storage(false);
      }
    }
  }
  // A fresh database may have a zero-byte WAL, but a missing active WAL is not a snapshot.
  storage(comparator && log > 0 && next > log && previous < next && sequence !== undefined);
  return { log, previous, tables };
}

function validateLog(bytes, budget) {
  for (const record of records(bytes)) {
    storage(record.length >= 12);
    const count = record.readUInt32LE(8);
    storage(record.readBigUInt64LE() + BigInt(count) <= (1n << 56n));
    budget.remaining -= count;
    limit(budget.remaining >= 0);
    const entries = new Bytes(record.subarray(12));
    for (let i = 0; i < count; i++) {
      const type = entries.take(1)[0];
      storage(type === 0 || type === 1);
      entries.slice();
      if (type === 1) entries.slice();
    }
    storage(!entries.remaining);
  }
}

function snappyBlock(input, size) {
  const output = Buffer.allocUnsafe(size);
  let pos = 0;
  while (input.remaining) {
    const tag = input.take(1)[0];
    const type = tag & 3;
    let length = tag >>> 2;
    if (type === 0) {
      if (length >= 60) length = input.take(length - 59).readUIntLE(0, length - 59);
      length++;
      storage(length <= size - pos);
      input.take(length).copy(output, pos);
    } else {
      let offset;
      if (type === 1) {
        offset = ((tag & 0xe0) << 3) | input.take(1)[0];
        length = ((tag >>> 2) & 7) + 4;
      } else {
        const width = type === 2 ? 2 : 4;
        offset = input.take(width).readUIntLE(0, width);
        length++;
      }
      storage(offset > 0 && offset <= pos && length <= size - pos);
      for (let i = 0; i < length; i++) output[pos + i] = output[pos + i - offset];
    }
    pos += length;
  }
  storage(pos === size);
  return output;
}

function handle(input) {
  return { offset: input.number(), size: input.number() };
}

function* indexedBlocks(block) {
  storage(block.length >= 8);
  const count = block.readUInt32LE(block.length - 4);
  const dataEnd = block.length - 4 - 4 * count;
  storage(count > 0 && dataEnd >= 0 && block.readUInt32LE(dataEnd) === 0);
  const entries = new Bytes(block.subarray(0, dataEnd));
  let keyLength = 0;
  let restart = 0;
  while (entries.remaining) {
    const start = entries.pos;
    const shared = entries.number();
    const unshared = entries.number();
    const valueLength = entries.number();
    storage(shared <= keyLength);
    if (restart < count && start === block.readUInt32LE(dataEnd + 4 * restart)) {
      storage(shared === 0);
      restart++;
    }
    entries.take(unshared);
    keyLength = shared + unshared;
    const value = new Bytes(entries.take(valueLength));
    const ref = handle(value);
    storage(!value.remaining);
    yield ref;
  }
  storage(restart === count || (!dataEnd && count === 1));
}

// Validate the blocks named by the table footer/index: native iterators don't verify their CRCs.
function validateTable(bytes, budget) {
  const end = bytes.length - 48;
  storage(end >= 0 && bytes.readBigUInt64LE(bytes.length - 8) === 0xdb4775248b80fb57n);
  const footer = new Bytes(bytes.subarray(end, bytes.length - 8));
  const meta = handle(footer);
  const index = handle(footer);
  storage(footer.take(footer.remaining).every(byte => byte === 0));
  storage(meta.offset + meta.size + 5 === index.offset && index.offset + index.size + 5 === end);

  function verifyBlock(ref, decode) {
    const { offset, size } = ref;
    storage(offset <= end && size <= end - offset - 5);
    const type = bytes[offset + size];
    const block = bytes.subarray(offset, offset + size);
    storage(type <= 1 && bytes.readUInt32LE(offset + size + 1) === maskedChecksum(bytes.subarray(offset, offset + size + 1)));
    const compressed = type ? new Bytes(block) : null;
    const length = compressed ? compressed.number() : size;
    budget.remaining -= length;
    limit(length <= MAX_BLOCK && budget.remaining >= 0);
    if (decode) return compressed ? snappyBlock(compressed, length) : block;
  }

  let offset = 0;
  for (const ref of indexedBlocks(verifyBlock(index, true))) {
    storage(ref.offset === offset && ref.size <= meta.offset - offset - 5);
    verifyBlock(ref, false);
    offset += ref.size + 5;
  }
  for (const ref of indexedBlocks(verifyBlock(meta, true))) {
    storage(ref.offset === offset && ref.size <= meta.offset - offset - 5);
    verifyBlock(ref, false);
    offset += ref.size + 5;
  }
  storage(offset === meta.offset);
}

function snapshotFiles(files) {
  storage(files instanceof Map);
  limit(files.size <= MAX_FILES);
  let total = 0;
  const data = new Map();
  const logs = new Map();
  const tables = new Map();
  for (const [name, source] of files) {
    storage(typeof name === "string" && /^[A-Za-z0-9_][A-Za-z0-9_.-]{0,254}$/u.test(name)
      && name.trimEnd() === name && !name.endsWith(".") && source instanceof Uint8Array);
    total += source.byteLength;
    limit(total <= MAX_INPUT);
    const numbered = /^(?:MANIFEST-(\d+)|(\d+)\.(log|ldb|sst))$/iu.exec(name);
    if (numbered) {
      const number = Number(numbered[1] ?? numbered[2]);
      storage(Number.isSafeInteger(number) && number > 0);
      const digits = String(number).padStart(6, "0");
      if (numbered[1]) {
        storage(name === `MANIFEST-${digits}`);
      } else {
        const ext = numbered[3].toLowerCase();
        storage(name === `${digits}.${ext}`);
        const index = ext === "log" ? logs : tables;
        storage(!index.has(number));
        index.set(number, name);
      }
    } else if (name.toUpperCase() === "CURRENT") {
      storage(name === "CURRENT");
    } else {
      continue;
    }
    data.set(name, Buffer.from(source));
  }

  const current = data.get("CURRENT");
  storage(current && current.length <= 26);
  const pointer = current.toString("latin1");
  const manifest = pointer.slice(0, -1);
  storage(pointer.endsWith("\n") && /^MANIFEST-[0-9]+$/u.test(manifest) && data.has(manifest));
  const active = activeFiles(data.get(manifest));
  storage(logs.has(active.log) && (!active.previous || logs.has(active.previous)));
  const snapshot = new Map([["CURRENT", current], [manifest, data.get(manifest)]]);
  const logBudget = { remaining: MAX_HISTORY_ENTRIES };
  for (const [number, name] of logs) {
    if (number < active.log && number !== active.previous) continue;
    const bytes = data.get(name);
    validateLog(bytes, logBudget);
    snapshot.set(name, bytes);
  }
  const tableBudget = { remaining: MAX_INPUT };
  for (const [number, { size }] of active.tables) {
    const name = tables.get(number);
    const bytes = data.get(name);
    storage(bytes && bytes.length === size);
    validateTable(bytes, tableBudget);
    snapshot.set(name, bytes);
  }
  return snapshot;
}

function parseDocument(bytes, budget) {
  budget.bytes -= bytes.length;
  limit(bytes.length <= MAX_JSON && budget.bytes >= 0);
  const text = UTF8.decode(bytes);
  const token = /[ \t\r\n]+|["{}\[\]:,]|true|false|null|-?(?:0|[1-9]\d*)(?:\.\d+)?(?:[eE][+-]?\d+)?/yu;
  const stringText = /[^"\\\u0000-\u001f]*/uy;
  const escape = /\\(?:["\\/bfnrt]|u[0-9a-fA-F]{4})/uy;
  const stack = [];
  let previousString;
  while (token.lastIndex < text.length) {
    const match = token.exec(text);
    documents(match);
    const part = match[0];
    if (/^[ \t\r\n]/u.test(part)) continue;
    limit(--budget.tokens >= 0);
    switch (part[0]) {
      case "{": stack.push(new Set()); limit(stack.length <= MAX_JSON_DEPTH); break;
      case "[": stack.push(null); limit(stack.length <= MAX_JSON_DEPTH); break;
      case "}": documents(stack.pop() instanceof Set); break;
      case "]": documents(stack.pop() === null); break;
      case '"': {
        let pos = token.lastIndex;
        // Consume unescaped spans at once, including large inline text/media strings.
        while (true) {
          stringText.lastIndex = pos;
          stringText.test(text);
          pos = stringText.lastIndex;
          if (text[pos] === '"') break;
          escape.lastIndex = pos;
          documents(escape.test(text));
          pos = escape.lastIndex;
        }
        token.lastIndex = pos + 1;
        previousString = [match.index, pos + 1];
        continue;
      }
      case ":": {
        const keys = stack.at(-1);
        documents(keys && previousString);
        const key = JSON.parse(text.slice(...previousString));
        documents(!FORBIDDEN_PROPERTIES.has(key) && !keys.has(key));
        keys.add(key);
        break;
      }
      default:
        if (/^[-0-9]/u.test(part)) documents(Number.isFinite(Number(part)));
    }
    previousString = undefined;
  }
  return JSON.parse(text);
}

function validId(id) { return typeof id === "string" && ID.test(id); }

function object(value) { return value !== null && typeof value === "object" && !Array.isArray(value); }

async function readDocuments(db) {
  const rows = new Map();
  const roots = [];
  const budget = { bytes: MAX_JSON_TOTAL, tokens: MAX_JSON_TOKENS };
  let count = 0;
  for await (const [rawKey, value] of db.iterator({ fillCache: false })) {
    limit(++count <= MAX_ROWS && rawKey.length <= MAX_KEY);
    const root = /^!([a-z]+)(?:[.!]|$)/u.exec(rawKey.toString("latin1"))?.[1];
    if (!ROOTS.has(root)) continue;
    const key = UTF8.decode(rawKey);
    const match = /^!([a-zA-Z.]+)!([A-Za-z0-9_.-]+)$/u.exec(key);
    documents(match);
    const path = match[1].split(".");
    const ids = match[2].split(".");
    limit(path.length <= MAX_KEY_DEPTH);
    documents(path.length === ids.length && ids.every(validId));
    for (let i = 1; i < path.length; i++) {
      const parent = path[i - 1];
      documents(ARRAYS.get(parent)?.includes(path[i]) || (parent === "tokens" && TOKEN_SINGLETONS.includes(path[i])));
    }
    const document = parseDocument(value, budget);
    documents(object(document) && Object.hasOwn(document, "_id") && document._id === ids.at(-1));
    rows.set(key, document);
    if (path.length === 1) roots.push([root, ids[0]]);
  }

  function dereference(collectionPath, idPath) {
    documents(idPath !== null);
    const key = `!${collectionPath}!${idPath}`;
    const document = rows.get(key);
    documents(rows.delete(key));
    return expand(document, collectionPath, idPath);
  }

  function expand(document, path, idPath) {
    limit(path.split(".").length <= MAX_KEY_DEPTH);
    const collection = path.slice(path.lastIndexOf(".") + 1);
    function child(entry, field, singleton = false) {
      const childPath = `${path}.${field}`;
      if (validId(entry)) return dereference(childPath, idPath === null ? null : `${idPath}.${entry}`);
      documents(object(entry));
      const id = Object.hasOwn(entry, "_id") ? entry._id : undefined;
      documents(validId(id) || (singleton && id == null));
      return expand(entry, childPath, idPath === null || id == null ? null : `${idPath}.${id}`);
    }

    for (const field of ARRAYS.get(collection) ?? NO_FIELDS) {
      if (!Object.hasOwn(document, field)) continue;
      const entries = document[field];
      documents(Array.isArray(entries));
      const seen = new Set();
      const references = typeof entries[0] === "string";
      document[field] = entries.map(entry => {
        documents((typeof entry === "string") === references);
        const expanded = child(entry, field);
        documents(!seen.has(expanded._id));
        seen.add(expanded._id);
        return expanded;
      });
    }
    if (collection === "tokens") {
      for (const field of TOKEN_SINGLETONS) {
        if (Object.hasOwn(document, field) && document[field] !== null) {
          document[field] = child(document[field], field, true);
        }
      }
    }
    return document;
  }

  const result = roots.map(([collection, id]) => ({ collection, document: dereference(collection, id) }));
  // v13 can leave detached measured templates after removal. Never resurrect them or
  // relax the integrity check for a missing scene, referenced child, or any other collection.
  const scenes = new Map(result.filter(r => r.collection === "scenes").map(r => [r.document._id, r.document]));
  let detached = 0;
  for (const key of rows.keys()) {
    const match = /^!scenes\.templates!([A-Za-z0-9_-]+)\.([A-Za-z0-9_-]+)$/u.exec(key);
    if (!match) continue;
    const parent = scenes.get(match[1]);
    if (!Array.isArray(parent?.templates) || parent.templates.some(t => t._id === match[2])) continue;
    rows.delete(key);
    detached++;
  }
  if (detached) console.warn("PF1 Reborn | Ignored detached measured templates:", detached);
  documents(rows.size === 0);
  return result;
}

/**
 * Read a complete, stable snapshot of one Foundry v11–v13 LevelDB directory.
 * Only supported document roots and their registered embedded fields are assembled.
 * Cross-document links, unknown payload fields, and macro source remain untouched.
 * @param {Map<string, Uint8Array>} files
 * @returns {Promise<Array<{collection: string, document: Record<string, unknown>}>>}
 */
export async function readLevel(files) {
  try {
    const snapshot = snapshotFiles(files);
    const root = await realpath(tmpdir());
    const workspace = await realpath(new URL("..", import.meta.url));
    const fromWorkspace = relative(workspace, root);
    if (fromWorkspace !== ".." && !fromWorkspace.startsWith(`..${sep}`) && !isAbsolute(fromWorkspace)) {
      throw new LevelReadError("System temporary directory must be outside the workspace.");
    }
    const directory = await mkdtemp(join(root, "foundry-level-"));
    try {
      for (const [name, bytes] of snapshot) {
        await writeFile(join(directory, name), bytes, { flag: "wx", mode: 0o600 });
      }
      const db = new ClassicLevel(directory, { keyEncoding: "buffer", valueEncoding: "buffer", createIfMissing: false });
      try {
        await db.open();
        return await readDocuments(db);
      } finally {
        await db.close();
      }
    } finally {
      await rm(directory, { recursive: true, force: true });
    }
  } catch (error) {
    if (error instanceof LevelReadError) throw error;
    // Native, decoder, and filesystem errors can contain private payloads or filenames.
    throw new LevelReadError("Unable to read the LevelDB snapshot.");
  }
}
