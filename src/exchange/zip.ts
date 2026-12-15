import { zipSync, type Zippable } from "fflate";

const ARCHIVE_LIMIT = 128 * 1024 * 1024;
const FILE_LIMIT = 32 * 1024 * 1024;
const ENTRY_LIMIT = 4096;
const LOCAL_SIZE = 30;
const CENTRAL_SIZE = 46;
const END_SIZE = 22;
const MANIFEST = "manifest.json";
const RECORDS = "records.json";

function check(condition: unknown, reason: string): asserts condition {
  if (!condition) throw new Error(`Invalid ZIP: ${reason}`);
}

function allowed(path: string): boolean {
  return path === MANIFEST || path === RECORDS ||
    (path.length === 70 && /^media\/[0-9a-f]{64}$/.test(path));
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
    const level = path === MANIFEST || path === RECORDS ? 6 : 0;
    minimumArchive += LOCAL_SIZE + CENTRAL_SIZE + 2 * path.length + (level === 0 ? data.length : 0);
    entries[path] = [data, { level }];
  }
  check(minimumArchive <= ARCHIVE_LIMIT, "archive exceeds 128 MiB");

  const bytes = zipSync(entries, { mtime: new Date(2000, 0, 1) });
  check(bytes.length <= ARCHIVE_LIMIT, "archive exceeds 128 MiB");
  return bytes;
}

type Entry = {
  path: string;
  local: number;
  start: number;
  end: number;
  method: number;
  size: number;
  crc: number;
};

// ZIP32, single disk, ASCII paths, stored/deflated entries, no optional records or metadata.
function readEntries(bytes: Uint8Array): Entry[] {
  check(bytes.length <= ARCHIVE_LIMIT, "archive exceeds 128 MiB");
  check(bytes.length >= END_SIZE, "missing end of central directory");
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  const u16 = (p: number) => view.getUint16(p, true);
  const u32 = (p: number) => view.getUint32(p, true);
  const name = (p: number, n: number) => String.fromCharCode(...bytes.subarray(p, p + n));

  const end = bytes.length - END_SIZE;
  check(u32(end) === 0x06054b50 && u16(end + 20) === 0, "invalid end of central directory");
  const count = u16(end + 10);
  check(u32(end + 4) === 0 && u16(end + 8) === count, "split ZIP is not supported");
  check(count <= ENTRY_LIMIT, "more than 4096 entries");
  const central = u32(end + 16);
  check(central + u32(end + 12) === end, "invalid central directory bounds");

  const entries: Entry[] = [];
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
    check(allowed(path), "unexpected path");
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
  check(seen.has(MANIFEST) && seen.has(RECORDS), "missing manifest.json or records.json");

  let offset = 0;
  for (const entry of entries.sort((a, b) => a.local - b.local)) {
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
  for (const entry of entries) {
    const compressed = bytes.subarray(entry.start, entry.end);
    const data = entry.method === 0 ? new Uint8Array(compressed) : await inflate(compressed, entry.size);
    check(crc32(data) === entry.crc, "CRC mismatch");
    files[entry.path] = data;
  }
  return files;
}
