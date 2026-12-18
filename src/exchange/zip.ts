import { deflateSync, zipSync, type Zippable } from "fflate";

export const ARCHIVE_LIMIT = 128 * 1024 * 1024;
const FILE_LIMIT = 32 * 1024 * 1024;
export const ENTRY_LIMIT = 4096;
const SOURCE_ARCHIVE_LIMIT = 512 * 1024 * 1024;
const SOURCE_FILE_LIMIT = 128 * 1024 * 1024;
const SOURCE_FILE_COUNT = 20_000;
const SOURCE_RATIO_LIMIT = 200;
const LOCAL_SIZE = 30;
const CENTRAL_SIZE = 46;
export const END_SIZE = 22;
const MANIFEST = "manifest.json";
const RECORDS = "records.json";
export const BUNDLE_VOLUME = "bundle-volume.json";
export const BUNDLE_CHECKSUM = "bundle-sha256.txt";

function check(condition: unknown, reason: string): asserts condition {
  if (!condition) throw new Error(`Invalid ZIP: ${reason}`);
}

function metadata(path: string): boolean {
  return path === MANIFEST || path === RECORDS;
}

function allowed(path: string, bundle = false): boolean {
  return metadata(path) ||
    (path.length === 70 && /^media\/[0-9a-f]{64}$/.test(path)) ||
    (bundle && (path === BUNDLE_VOLUME || path === BUNDLE_CHECKSUM));
}

export async function encodeZip(files: Record<string, Uint8Array>): Promise<Uint8Array> {
  const paths = Object.keys(files);
  check(paths.length <= ENTRY_LIMIT, "more than 4096 entries");
  check(paths.includes(MANIFEST) && paths.includes(RECORDS), "missing manifest.json or records.json");

  const entries: Zippable = Object.create(null);
  let total = 0;
  let minimumArchive = END_SIZE;
  for (const path of paths) {
    check(allowed(path), "unexpected path");
    const data: unknown = Object.getOwnPropertyDescriptor(files, path)?.value;
    check(data instanceof Uint8Array, "expected file bytes");
    check(data.length <= FILE_LIMIT, "file exceeds 32 MiB");
    total += data.length;
    check(total <= ARCHIVE_LIMIT, "uncompressed total exceeds 128 MiB");
    const level = metadata(path) ? 6 : 0;
    minimumArchive += LOCAL_SIZE + CENTRAL_SIZE + 2 * path.length + (level === 0 ? data.length : 0);
    entries[path] = [data, { level }];
  }
  check(minimumArchive <= ARCHIVE_LIMIT, "archive exceeds 128 MiB");

  const bytes = zipSync(entries, { mtime: new Date(2000, 0, 1) });
  check(bytes.length <= ARCHIVE_LIMIT, "archive exceeds 128 MiB");
  return bytes;
}

export type ZipEntry = {
  path: string;
  local: number;
  start: number;
  end: number;
  method: number;
  size: number;
  crc: number;
};

function zipReader(bytes: Uint8Array) {
  check(bytes.length >= END_SIZE, "missing end of central directory");
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  return {
    u16: (p: number) => view.getUint16(p, true),
    u32: (p: number) => view.getUint32(p, true)
  };
}

function directoryBounds({ u16, u32 }: ReturnType<typeof zipReader>, end: number) {
  check(u32(end) === 0x06054b50, "invalid end of central directory");
  const count = u16(end + 10);
  check(u32(end + 4) === 0 && u16(end + 8) === count, "split ZIP is not supported");
  const central = u32(end + 16);
  check(central + u32(end + 12) === end, "invalid central directory bounds");
  return { central, count };
}

// ZIP32, single disk, ASCII paths, stored/deflated entries, no optional records or metadata.
function readEntries(bytes: Uint8Array, bundle = false): ZipEntry[] {
  check(bytes.length <= ARCHIVE_LIMIT, "archive exceeds 128 MiB");
  const reader = zipReader(bytes);
  const { u16, u32 } = reader;
  const name = (p: number, n: number) => String.fromCharCode(...bytes.subarray(p, p + n));

  const end = bytes.length - END_SIZE;
  check(u16(end + 20) === 0, "invalid end of central directory");
  const { central, count } = directoryBounds(reader, end);
  check(count <= ENTRY_LIMIT, "more than 4096 entries");

  const entries: ZipEntry[] = [];
  const seen = new Set<string>();
  let p = central;
  let total = 0;
  for (let i = 0; i < count; i++) {
    check(p + CENTRAL_SIZE <= end && u32(p) === 0x02014b50, "invalid central directory entry");
    const length = u16(p + 28);
    const next = p + CENTRAL_SIZE + length;
    check(length <= 70 && next <= end, "invalid path length");
    check(u32(p + 30) === 0 && u16(p + 34) === 0, "unsupported extra field, comment or disk");
    const path = name(p + CENTRAL_SIZE, length);
    check(allowed(path, bundle), "unexpected path");
    check(!seen.has(path), "duplicate path");
    seen.add(path);

    const version = u16(p + 6);
    const flags = u16(p + 8);
    const method = u16(p + 10);
    check((method === 0 || method === 8) && version >= (method === 0 ? 10 : 20) && version <= 20 &&
      (flags & ~(method === 8 ? 0x0806 : 0x0800)) === 0, "unsupported ZIP feature");
    const attrs = u32(p + 38);
    const type = (attrs >>> 16) & 0xf000;
    check((attrs & 0x18) === 0 && (type === 0 || type === 0x8000), "not a regular file");

    const crc = u32(p + 16);
    const compressed = u32(p + 20);
    const size = u32(p + 24);
    check(size <= FILE_LIMIT, "file exceeds 32 MiB");
    total += size;
    check(total <= ARCHIVE_LIMIT, "uncompressed total exceeds 128 MiB");
    check(method !== 0 || compressed === size, "stored file size mismatch");

    const local = u32(p + 42);
    const start = local + LOCAL_SIZE + length;
    check(start + compressed <= central && u32(local) === 0x04034b50, "invalid local entry bounds");
    check(u16(local + 4) === version && u16(local + 6) === flags && u16(local + 8) === method &&
      u32(local + 10) === u32(p + 12) && u32(local + 14) === crc && u32(local + 18) === compressed &&
      u32(local + 22) === size && u16(local + 26) === length && u16(local + 28) === 0 &&
      name(local + LOCAL_SIZE, length) === path, "local and central entries disagree");
    entries.push({ path, local, start, end: start + compressed, method, size, crc });
    p = next;
  }
  check(p === end, "invalid central directory length");
  if (bundle) check(seen.has(BUNDLE_VOLUME), "missing bundle volume");
  else check(seen.has(MANIFEST) && seen.has(RECORDS), "missing manifest.json or records.json");

  let offset = 0;
  if (!bundle) entries.sort((a, b) => a.local - b.local);
  for (const entry of entries) {
    check(entry.local === offset, "overlapping entries or unexpected local data");
    offset = entry.end;
  }
  check(offset === central, "unexpected local data");
  return entries;
}

const CRC_TABLE = Uint32Array.from({ length: 256 }, (_, i) => {
  for (let bit = 0; bit < 8; bit++) i = (i >>> 1) ^ ((i & 1) ? 0xedb88320 : 0);
  return i;
});

function crc32(data: Uint8Array): number {
  let crc = -1;
  for (let i = 0; i < data.length; i++) crc = (crc >>> 8) ^ CRC_TABLE[(crc ^ data[i]) & 0xff];
  return (crc ^ -1) >>> 0;
}

export type ZipMember = {
  path: string;
  size: number;
  packed?: { bytes: Uint8Array; crc: number };
};

export function prepareZipMember(path: string, data: Uint8Array): ZipMember {
  check(data.length <= FILE_LIMIT, "file exceeds 32 MiB");
  return { path, size: data.length, packed: { bytes: metadata(path) ? deflateSync(data, { level: 6 }) : data, crc: crc32(data) } };
}

export function zipMemberLength({ path, size, packed }: ZipMember): number {
  return LOCAL_SIZE + CENTRAL_SIZE + 2 * path.length + (packed?.bytes.length ?? size);
}

// Keep the fixed ZIP headers identical to encodeZip (including its DOS timestamp).
function zipHeader(entry: ZipEntry, central = false): Uint8Array {
  const size = central ? CENTRAL_SIZE : LOCAL_SIZE;
  const header = new Uint8Array(size + entry.path.length);
  const view = new DataView(header.buffer);
  const version = central ? 6 : 4;
  view.setUint32(0, central ? 0x02014b50 : 0x04034b50, true);
  if (central) {
    view.setUint16(4, 20, true);
    view.setUint32(42, entry.local, true);
  }
  view.setUint16(version, 20, true);
  view.setUint16(version + 4, entry.method, true);
  view.setUint32(version + 6, (20 << 25) | (1 << 21) | (1 << 16), true);
  view.setUint32(version + 10, entry.crc, true);
  view.setUint32(version + 14, entry.end - entry.start, true);
  view.setUint32(version + 18, entry.size, true);
  view.setUint16(version + 22, entry.path.length, true);
  for (let i = 0; i < entry.path.length; i++) header[size + i] = entry.path.charCodeAt(i);
  return header;
}

function zipEnd(count: number, central: number, end: number): Uint8Array {
  const footer = new Uint8Array(END_SIZE);
  const view = new DataView(footer.buffer);
  view.setUint32(0, 0x06054b50, true);
  view.setUint16(8, count, true);
  view.setUint16(10, count, true);
  view.setUint32(12, end - central, true);
  view.setUint32(16, central, true);
  return footer;
}

/** Writes a measured ZIP without retaining the media separately from the output buffer. */
export async function writeZipMembers(members: readonly ZipMember[],
  read: (path: string) => Promise<Uint8Array>, bundle = false): Promise<Uint8Array> {
  check(members.length <= ENTRY_LIMIT, "more than 4096 entries");
  const paths = new Set<string>();
  let total = 0, length = END_SIZE, central = 0;
  for (const member of members) {
    check(allowed(member.path, bundle) && !paths.has(member.path), "unexpected or duplicate path");
    check(Number.isSafeInteger(member.size) && member.size >= 0 && member.size <= FILE_LIMIT, "invalid file size");
    check(!metadata(member.path) || member.packed, "missing compressed metadata");
    paths.add(member.path);
    total += member.size;
    length += zipMemberLength(member);
    central += LOCAL_SIZE + member.path.length + (member.packed?.bytes.length ?? member.size);
  }
  if (bundle) check(paths.has(BUNDLE_VOLUME), "missing bundle volume");
  else check(paths.has(MANIFEST) && paths.has(RECORDS), "missing manifest.json or records.json");
  check(total <= ARCHIVE_LIMIT, "uncompressed total exceeds 128 MiB");
  check(length <= ARCHIVE_LIMIT, "archive exceeds 128 MiB");

  const bytes = new Uint8Array(length);
  let local = 0, end = central;
  for (const { path, size, packed } of members) {
    const data = packed?.bytes ?? await read(path);
    check(data instanceof Uint8Array && (metadata(path) || data.length === size), "file size mismatch");
    const start = local + LOCAL_SIZE + path.length;
    const entry = { path, size, local, start, end: start + data.length, method: metadata(path) ? 8 : 0,
      crc: packed?.crc ?? crc32(data) };
    bytes.set(zipHeader(entry), local);
    bytes.set(data, start);
    bytes.set(zipHeader(entry, true), end);
    local = entry.end;
    end += CENTRAL_SIZE + path.length;
  }
  bytes.set(zipEnd(members.length, central, end), end);
  return bytes;
}

async function inflate(data: Uint8Array, size: number): Promise<Uint8Array> {
  const decompressor = new DecompressionStream("deflate-raw");
  const result = new Uint8Array(size);
  let input = 0;
  // Limit work and queued output per push; the raw stream also checks DEFLATE framing.
  const source = new ReadableStream<Uint8Array<ArrayBuffer>>({
    pull(controller) {
      const next = Math.min(input + 4096, data.length);
      if (next > input) controller.enqueue(new Uint8Array(data.subarray(input, next)));
      input = next;
      if (input === data.length) controller.close();
    }
  });
  const reader = source.pipeThrough(decompressor).getReader();
  let output = 0;
  try {
    while (true) {
      const { done, value } = await reader.read();
      if (done) break;
      if (output + value.length > size) {
        await reader.cancel().catch(() => undefined);
        throw new Error("uncompressed file size mismatch");
      }
      result.set(value, output);
      output += value.length;
    }
  } catch (cause) {
    throw new Error("Invalid ZIP: corrupt DEFLATE data or size mismatch", { cause });
  } finally {
    reader.releaseLock();
  }
  check(output === size, "uncompressed file size mismatch");
  return result;
}

export async function decodeZip(bytes: Uint8Array): Promise<Record<string, Uint8Array>> {
  const entries = readEntries(bytes);
  const files: Record<string, Uint8Array> = Object.create(null);
  for (const entry of entries) files[entry.path] = await decodeEntry(bytes, entry);
  return files;
}

async function decodeEntry(bytes: Uint8Array, entry: ZipEntry): Promise<Uint8Array> {
  const compressed = bytes.subarray(entry.start, entry.end);
  return decodePayload(entry.method === 0 ? new Uint8Array(compressed) : compressed, entry);
}

async function decodePayload(compressed: Uint8Array, entry: ZipEntry): Promise<Uint8Array> {
  const data = entry.method === 0 ? compressed : await inflate(compressed, entry.size);
  check(crc32(data) === entry.crc, "CRC mismatch");
  return data;
}

export function openZipVolume(bytes: Uint8Array, bundle: boolean) {
  const entries = readEntries(bytes, bundle);
  if (bundle) {
    const matches = (at: number, expected: Uint8Array) =>
      expected.every((byte, i) => byte === bytes[at + i]);
    const central = entries.at(-1)?.end ?? 0;
    let end = central;
    for (const entry of entries) {
      check(entry.method === (metadata(entry.path) ? 8 : 0) &&
        matches(entry.local, zipHeader(entry)) && matches(end, zipHeader(entry, true)), "noncanonical bundle header");
      end += CENTRAL_SIZE + entry.path.length;
    }
    check(matches(end, zipEnd(entries.length, central, end)), "noncanonical bundle footer");
  }
  return {
    entries,
    read: (entry: ZipEntry, retain = false) => decodePayload(
      retain && entry.method === 0 ? bytes.slice(entry.start, entry.end) : bytes.subarray(entry.start, entry.end),
      entry
    )
  };
}

export async function readZipVolumeMember(blob: Blob, entry: ZipEntry): Promise<Uint8Array> {
  return decodePayload(new Uint8Array(await blob.slice(entry.start, entry.end).arrayBuffer()), entry);
}

/** Validates a virtual source path, not a filesystem extraction destination. */
export function safeSourcePath(path: string): boolean {
  // Windows treats trailing periods/spaces and device names specially.
  return !/[\\:\p{Cc}\p{Cf}\p{Cs}]/u.test(path) && path.split("/").every(part =>
    part !== "" && !/[. ]$/.test(part) &&
    !/^(?:con|prn|aux|nul|com[1-9¹²³]|lpt[1-9¹²³]) *(?:\.|$)/i.test(part));
}

type SourceEntry = ZipEntry & { directory: boolean; descriptor: boolean };
type SourceKind = "transfer" | "nedb" | "leveldb";

const UTF8_PATH = new TextDecoder("utf-8", { fatal: true, ignoreBOM: true });

function levelDbPath(path: string): boolean {
  const name = path.slice(path.lastIndexOf("/") + 1);
  return /(?:^|\/)(?:packs|data)\//i.test(path) && /^(?:.+\.(?:ldb|sst|log)|LOG(?:\.old)?)$/i.test(name);
}

function readSourceEntries(bytes: Uint8Array): { entries: SourceEntry[]; kind: SourceKind } {
  check(bytes.length <= SOURCE_ARCHIVE_LIMIT, "source archive exceeds 512 MiB");
  const reader = zipReader(bytes);
  const { u16, u32 } = reader;
  const lastEnd = bytes.length - END_SIZE;
  const firstEnd = Math.max(0, lastEnd - 0xffff);
  let end = lastEnd;
  while (end >= firstEnd) {
    if (u32(end) === 0x06054b50 && u16(end + 20) === lastEnd - end &&
        u32(end + 16) + u32(end + 12) === end) break;
    end--;
  }
  check(end >= firstEnd, "invalid end of central directory");
  const { central, count } = directoryBounds(reader, end);
  check(count !== 0xffff, "ZIP64 is not supported");

  function unicodeExtra(start: number, limit: number, raw: Uint8Array): string | undefined {
    let path: string | undefined;
    for (let p = start; p < limit;) {
      check(p + 4 <= limit, "truncated extra field");
      const id = u16(p);
      const length = u16(p + 2);
      p += 4;
      check(p + length <= limit, "invalid extra field bounds");
      check(id !== 0x0001, "ZIP64 is not supported");
      check(id !== 0x9901 && id !== 0x0017, "encrypted ZIP is not supported");
      if (id === 0x756e) {
        const type = raw.at(-1) === 0x2f ? 0x4000 : 0x8000;
        check(length === 14 && (u16(p + 4) & 0xf000) === type, "unsupported Unix file metadata");
      }
      check(id !== 0x000d || length <= 12, "unsupported Unix file metadata");
      if (id === 0x7075) {
        check(path === undefined && length >= 5 && bytes[p] === 1 && u32(p + 1) === crc32(raw),
          "invalid Unicode Path extra field");
        try {
          path = UTF8_PATH.decode(bytes.subarray(p + 5, p + length));
        } catch {
          check(false, "invalid UTF-8 Unicode Path extra field");
        }
      }
      p += length;
    }
    return path;
  }

  const entries: SourceEntry[] = [];
  const seen = new Set<string>();
  const rawSeen = new Set<string>();
  let kind: SourceKind = "nedb";
  let p = central;
  for (let i = 0; i < count; i++) {
    check(p + CENTRAL_SIZE <= end && u32(p) === 0x02014b50, "invalid central directory entry");
    const length = u16(p + 28);
    const nameStart = p + CENTRAL_SIZE;
    const extraStart = nameStart + length;
    const extraEnd = extraStart + u16(p + 30);
    const next = extraEnd + u16(p + 32);
    check(length > 0 && next <= end && u16(p + 34) === 0, "invalid central entry bounds or disk");

    const version = u16(p + 6);
    const flags = u16(p + 8);
    const method = u16(p + 10);
    const descriptor = (flags & 8) !== 0;
    check((method === 0 || method === 8) && version >= (method === 0 ? 10 : 20) && version <= 20 &&
      (flags & ~(method === 8 ? 0x080e : 0x0808)) === 0, "unsupported ZIP feature");
    const crc = u32(p + 16);
    const compressed = u32(p + 20);
    const size = u32(p + 24);
    const local = u32(p + 42);
    check(compressed !== 0xffffffff && size !== 0xffffffff && local !== 0xffffffff, "ZIP64 is not supported");
    check(method !== 0 || compressed === size, "stored file size mismatch");
    check(local + LOCAL_SIZE <= central && u32(local) === 0x04034b50, "invalid local entry bounds");
    const localName = local + LOCAL_SIZE;
    const localExtra = localName + length;
    const start = localExtra + u16(local + 28);
    const dataEnd = start + compressed;
    check(dataEnd <= central, "invalid local entry bounds");
    const raw = bytes.subarray(nameStart, extraStart);
    check(u16(local + 4) === version && u16(local + 6) === flags && u16(local + 8) === method &&
      u16(local + 26) === length && raw.every((byte, j) => byte === bytes[localName + j]) &&
      [[14, crc], [18, compressed], [22, size]].every(([offset, value]) => {
        const field = u32(local + offset);
        return field === value || (descriptor && field === 0);
      }), "local and central entries disagree");

    const centralUnicode = unicodeExtra(extraStart, extraEnd, raw);
    const localUnicode = unicodeExtra(localExtra, start, raw);
    check(centralUnicode === undefined || localUnicode === undefined || centralUnicode === localUnicode,
      "local and central Unicode paths disagree");
    const unicode = centralUnicode ?? localUnicode;
    let rawPath: string;
    try {
      rawPath = UTF8_PATH.decode(raw);
    } catch {
      check(unicode !== undefined && (flags & 0x0800) === 0, "invalid UTF-8 path");
      try {
        rawPath = new TextDecoder("gbk", { fatal: true }).decode(raw);
      } catch {
        check(false, "invalid legacy path");
      }
    }
    check((flags & 0x0800) === 0 || unicode === undefined || rawPath === unicode, "UTF-8 and Unicode paths disagree");
    const fullPath = unicode ?? rawPath;
    const directory = fullPath.endsWith("/");
    const path = directory ? fullPath.slice(0, -1) : fullPath;
    const legacy = directory ? rawPath.slice(0, -1) : rawPath;
    check(rawPath.endsWith("/") === directory && safeSourcePath(path) && safeSourcePath(legacy), "unsafe source path");
    check(!seen.has(path) && !rawSeen.has(legacy), "duplicate path");
    seen.add(path);
    rawSeen.add(legacy);

    const attrs = u32(p + 38);
    const type = (attrs >>> 16) & 0xf000;
    check((attrs & 0x0448) === 0 && (directory || (attrs & 0x10) === 0) &&
      (type === 0 || type === (directory ? 0x4000 : 0x8000)), "not a regular file or directory");
    check(!directory || (size === 0 && crc === 0), "directory contains file data");

    if (path === MANIFEST || path === RECORDS || legacy === MANIFEST || legacy === RECORDS) kind = "transfer";
    else if (kind === "nedb" && !directory && levelDbPath(path)) kind = "leveldb";
    entries.push({ path, local, start, end: dataEnd, method, size, crc, directory, descriptor });
    p = next;
  }
  check(p === end, "invalid central directory length");

  const pathOrder = entries.map(({ path, directory }) => ({ prefix: `${path}/`, directory }));
  pathOrder.sort((a, b) => a.prefix < b.prefix ? -1 : a.prefix === b.prefix ? 0 : 1);
  for (let i = 0; i + 1 < pathOrder.length; i++) {
    const { prefix, directory } = pathOrder[i];
    check(directory || !pathOrder[i + 1].prefix.startsWith(prefix), "file used as a directory");
  }

  entries.sort((a, b) => a.local - b.local);
  check((entries[0]?.local ?? central) === 0, "unexpected local data");
  for (let i = 0; i < entries.length; i++) {
    const entry = entries[i];
    const next = entries[i + 1]?.local ?? central;
    const length = next - entry.end;
    if (!entry.descriptor) {
      check(length === 0, "overlapping entries or unexpected local data");
    } else {
      // The next offset disambiguates a signature from a CRC equal to that signature.
      check(length === 12 || (length === 16 && u32(entry.end) === 0x08074b50), "invalid data descriptor bounds");
      const descriptor = next - 12;
      check(u32(descriptor) === entry.crc && u32(descriptor + 4) === entry.end - entry.start &&
        u32(descriptor + 8) === entry.size, "data descriptor disagrees with central entry");
    }
  }
  return { entries, kind };
}

function checkSourceLimits(entries: SourceEntry[]): void {
  let count = 0;
  let total = 0;
  for (const entry of entries) {
    if (!entry.directory) check(++count <= SOURCE_FILE_COUNT, "more than 20000 source files");
    check(entry.size <= SOURCE_FILE_LIMIT, "source file exceeds 128 MiB");
    total += entry.size;
    check(total <= SOURCE_ARCHIVE_LIMIT, "source uncompressed total exceeds 512 MiB");
    check(entry.size <= (entry.end - entry.start) * SOURCE_RATIO_LIMIT, "source compression ratio exceeds limit");
  }
}

/** Checks ZIP metadata only; does not read or inflate entry payloads. */
export function sourceZipKind(bytes: Uint8Array): "transfer" | "nedb" | "leveldb" {
  const { entries, kind } = readSourceEntries(bytes);
  if (kind !== "transfer") checkSourceLimits(entries);
  return kind;
}

/** Returns file bytes under virtual paths. Source package/manifest validation belongs to the caller. */
export async function decodeSourceZip(bytes: Uint8Array): Promise<Map<string, Uint8Array>> {
  const { entries, kind } = readSourceEntries(bytes);
  if (kind === "transfer") return new Map(Object.entries(await decodeZip(bytes)));
  checkSourceLimits(entries);

  const files = new Map<string, Uint8Array>();
  for (const entry of entries) {
    const data = await decodeEntry(bytes, entry);
    if (!entry.directory) files.set(entry.path, data);
  }
  return files;
}
