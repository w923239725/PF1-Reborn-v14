import { bytesToHex } from "@noble/hashes/utils.js";
import { readTransferFiles, sha, transferFiles, type Data, type Manifest, type Transfer } from "./contract";
import {
  ARCHIVE_LIMIT, BUNDLE_CHECKSUM, BUNDLE_VOLUME, END_SIZE, ENTRY_LIMIT, openZipVolume,
  prepareZipMember, readZipVolumeMember, writeZipMembers, zipMemberLength, type ZipEntry, type ZipMember
} from "./zip";

export const VOLUME_LIMIT = 85 * 1024 * 1024;
const MEDIA_LIMIT = 30 * 1024 * 1024;
const MAX_VOLUMES = 50_001;
const MANIFEST = "manifest.json";
const RECORDS = "records.json";
const FORMAT = "pf1-reborn-bundle";
const REPORT = "pf1-reborn-bundle-sha256-v1\n";
const HASH = /^[0-9a-f]{64}$/;
const ZERO_HASH = "0".repeat(64);
const encoder = new TextEncoder();
const decoder = new TextDecoder("utf-8", { fatal: true });

function check(condition: unknown, reason: string): asserts condition {
  if (!condition) throw new Error(`Invalid bundle: ${reason}`);
}

function isHash(value: unknown): value is string {
  return typeof value === "string" && value.length === 64 && HASH.test(value);
}

function mediaMembers(manifest: Manifest): Map<string, ZipMember> {
  const paths = new Set<string>();
  const members = new Map<string, ZipMember>();
  for (const media of manifest.media) {
    check(!paths.has(media.path), "duplicate media path");
    paths.add(media.path);
    if (!media.included) continue;
    check(isHash(media.sha256) && media.size !== null && Number.isSafeInteger(media.size) && media.size >= 0,
      "invalid media declaration");
    check(media.size <= MEDIA_LIMIT, "media file exceeds 30 MiB");
    const path = `media/${media.sha256}`;
    const previous = members.get(path);
    check(!previous || previous.size === media.size, "conflicting media sizes");
    if (!previous) members.set(path, { path, size: media.size });
  }
  return members;
}

const ordinal = (index: number) => index.toString().padStart(5, "0");

function identityBytes(id: string, index: number, count: number): Uint8Array {
  return encoder.encode(JSON.stringify({ format: FORMAT, version: 1, id, index: ordinal(index), count: ordinal(count) }));
}

function checksumLine(hash: string, path: string): string {
  return `${hash}  ${path}\n`;
}

function reportLength(count: number, members: readonly { path: string }[]): number {
  const lineOverhead = 67;
  return REPORT.length + (count - 1) * (lineOverhead + "volume/00000".length) +
    members.reduce((size, { path }) => size + lineOverhead + path.length, 0);
}

function checksumBytes(previous: readonly string[], members: readonly { path: string; hash: string }[]): Uint8Array {
  return encoder.encode(REPORT + previous.map((hash, i) => checksumLine(hash, `volume/${ordinal(i + 1)}`)).join("") +
    members.map(({ path, hash }) => checksumLine(hash, path)).join(""));
}

type Volume = { members: ZipMember[]; length: number; expanded: number };

function add(volume: Volume, member: ZipMember): void {
  volume.members.push(member);
  volume.length += zipMemberLength(member);
  volume.expanded += member.size;
}

function volumeWith(members: readonly ZipMember[]): Volume {
  const volume: Volume = { members: [], length: END_SIZE, expanded: 0 };
  for (const member of members) add(volume, member);
  return volume;
}

function fits(volume: Volume, member: ZipMember): boolean {
  return volume.members.length < ENTRY_LIMIT && volume.length + zipMemberLength(member) <= VOLUME_LIMIT &&
    volume.expanded + member.size <= ARCHIVE_LIMIT;
}

export async function planBundle(input: Omit<Manifest, "count" | "recordsHash">, data: Data[],
  read: (key: string) => Promise<Uint8Array>): Promise<{ count: number; size: number; parts: () => AsyncGenerator<Uint8Array> }> {
  const files = await transferFiles(input, data);
  const manifest: Manifest = JSON.parse(decoder.decode(files[MANIFEST]));
  const metadata = [prepareZipMember(MANIFEST, files[MANIFEST]), prepareZipMember(RECORDS, files[RECORDS])];
  const media = mediaMembers(manifest);
  async function checkedRead(path: string): Promise<Uint8Array> {
    const bytes = await read(path);
    check(bytes instanceof Uint8Array && bytes.length === media.get(path)?.size &&
      await sha(bytes) === path.slice(6), "media checksum or size mismatch");
    return bytes;
  }

  // Only JSON is compressed, so the declared media lengths are exact once verified at emission.
  const single = volumeWith([...media.values(), ...metadata]);
  if (single.length <= VOLUME_LIMIT && single.members.length <= ENTRY_LIMIT && single.expanded <= ARCHIVE_LIMIT) {
    return {
      count: 1,
      size: single.length,
      async *parts() { yield await writeZipMembers(single.members, checkedRead); }
    };
  }

  const marker = { path: BUNDLE_VOLUME, size: identityBytes(ZERO_HASH, 1, 1).length };
  let current = volumeWith([marker, ...metadata]);
  const volumes = [current];
  check(current.length <= VOLUME_LIMIT && current.expanded <= ARCHIVE_LIMIT, "metadata exceeds volume limits");
  for (const member of media.values()) {
    if (!fits(current, member)) {
      current = volumeWith([marker]);
      volumes.push(current);
    }
    check(fits(current, member), "media does not fit in a volume");
    add(current, member);
  }

  const report: ZipMember = { path: BUNDLE_CHECKSUM, size: reportLength(volumes.length, current.members) };
  if (!fits(current, report)) {
    // Keep at least one media member in the new tail; the report grows by one archive hash.
    const member = current.members.pop()!;
    check(member.path.startsWith("media/") && current.members.length > 1, "invalid final volume");
    current.length -= zipMemberLength(member);
    current.expanded -= member.size;
    current = volumeWith([marker, member]);
    volumes.push(current);
    report.size = reportLength(volumes.length, current.members);
    check(fits(current, report), "bundle checksums exceed volume limits");
  }
  add(current, report);
  const count = volumes.length;
  check(count > 1 && count <= MAX_VOLUMES, "invalid volume count");
  const id = bytesToHex(crypto.getRandomValues(new Uint8Array(32)));
  return {
    count,
    size: volumes.reduce((size, volume) => size + volume.length, 0),
    async *parts() {
      const previous: string[] = [];
      for (const [i, volume] of volumes.entries()) {
        const identity = identityBytes(id, i + 1, count);
        const [marker, ...members] = volume.members;
        const packed = [prepareZipMember(marker.path, identity), ...members];
        if (i + 1 === count) {
          packed.pop();
          const hashes = [{ path: BUNDLE_VOLUME, hash: await sha(identity) },
            ...members.slice(0, -1).map(({ path }) => ({ path, hash: path.slice(6) }))];
          packed.push(prepareZipMember(BUNDLE_CHECKSUM, checksumBytes(previous, hashes)));
        }
        const bytes = await writeZipMembers(packed, checkedRead, true);
        check(bytes.length === volume.length, "volume size changed");
        if (i + 1 < count) previous.push(await sha(bytes));
        yield bytes;
      }
    }
  };
}

function equal(a: Uint8Array, b: Uint8Array): boolean {
  return a.length === b.length && a.every((byte, i) => byte === b[i]);
}

function readIdentity(bytes: Uint8Array, index: number, count: number): string {
  const identity: unknown = JSON.parse(decoder.decode(bytes));
  const id = identity && typeof identity === "object" && "id" in identity ? identity.id : undefined;
  check(isHash(id) && equal(bytes, identityBytes(id, index, count)), "wrong volume order, count or metadata");
  return id;
}

function readReport(bytes: Uint8Array, count: number): string[] {
  const prefix = decoder.decode(bytes).split("\n", count);
  check(prefix.length === count && `${prefix[0]}\n` === REPORT, "missing or invalid bundle checksums");
  return prefix.slice(1).map((line, i) => {
    const hash = line.slice(0, 64);
    check(isHash(hash) && `${line}\n` === checksumLine(hash, `volume/${ordinal(i + 1)}`), "invalid volume checksum");
    return hash;
  });
}

type OpenVolume = ReturnType<typeof openZipVolume>;
type Located = { entry: ZipEntry; blob: Blob };

async function readMetadata(zip: OpenVolume, manifest: ZipEntry, records: ZipEntry) {
  return { [MANIFEST]: await zip.read(manifest, true), [RECORDS]: await zip.read(records, true) };
}

async function verifyMedia(zip: OpenVolume, entry: ZipEntry): Promise<string> {
  check(entry.size <= MEDIA_LIMIT, "media file exceeds 30 MiB");
  const hash = await sha(await zip.read(entry));
  check(entry.path === `media/${hash}`, "media checksum mismatch");
  return hash;
}

async function inspectVolume(blob: Blob, index: number, count: number, previous?: { id: string; hash: string }) {
  const bytes = new Uint8Array(await blob.arrayBuffer());
  if (previous) check(await sha(bytes) === previous.hash, "volume checksum mismatch");
  const zip = openZipVolume(bytes, true);
  const [marker, ...members] = zip.entries;
  check(marker?.path === BUNDLE_VOLUME && marker.size === identityBytes(ZERO_HASH, index, count).length,
    "invalid volume metadata");
  const identity = await zip.read(marker);
  const id = readIdentity(identity, index, count);
  if (previous) check(id === previous.id, "volume identity mismatch");
  let metadata: Record<string, Uint8Array> | undefined;
  if (index === 1) {
    const [manifest, records] = members.splice(0, 2);
    check(manifest?.path === MANIFEST && records?.path === RECORDS, "missing main volume metadata");
    metadata = await readMetadata(zip, manifest, records);
  }
  let checksums: string[] | undefined;
  if (index === count) {
    const report = members.pop();
    check(report?.path === BUNDLE_CHECKSUM && report.size === reportLength(count, [marker, ...members]),
      "missing or invalid bundle checksums");
    const bytes = await zip.read(report);
    checksums = readReport(bytes, count);
    const hashes = [{ path: marker.path, hash: await sha(identity) }];
    for (const entry of members) hashes.push({ path: entry.path, hash: await verifyMedia(zip, entry) });
    check(equal(bytes, checksumBytes(checksums, hashes)), "final volume member checksum mismatch");
  } else {
    for (const entry of members) await verifyMedia(zip, entry);
  }
  check(index === 1 || members.length > 0, "empty media volume");
  return { id, metadata, checksums, media: members };
}

function loader(locations: Map<string, Located>) {
  return async (key: string): Promise<Uint8Array> => {
    const hit = locations.get(key);
    check(hit, "unlisted media file");
    return readZipVolumeMember(hit.blob, hit.entry);
  };
}

async function readLegacy(blob: Blob): Promise<Transfer> {
  check(blob.size <= ARCHIVE_LIMIT, "old single archive exceeds 128 MiB");
  const zip = openZipVolume(new Uint8Array(await blob.arrayBuffer()), false);
  const metadata = await readMetadata(zip, zip.entries.find(entry => entry.path === MANIFEST)!,
    zip.entries.find(entry => entry.path === RECORDS)!);
  const locations = new Map<string, Located>();
  const loadMedia = loader(locations);
  const transfer = await readTransferFiles(metadata, loadMedia);
  const expected = mediaMembers(transfer.manifest);
  for (const entry of zip.entries) {
    if (entry.path === MANIFEST || entry.path === RECORDS) continue;
    check(expected.get(entry.path)?.size === entry.size, "unlisted media file or wrong size");
    await verifyMedia(zip, entry);
    locations.set(entry.path, { entry, blob });
  }
  check(expected.size === locations.size, "missing media file");
  return { ...transfer, loadMedia };
}

export async function readBundle(parts: readonly Blob[]): Promise<Transfer> {
  const count = parts.length;
  check(count > 0 && count <= MAX_VOLUMES, "invalid volume count");
  const blobs = Array.from(parts);
  check(blobs.every(blob => blob instanceof Blob), "missing volume");
  if (count === 1) return readLegacy(blobs[0]);
  check(blobs.every(blob => blob.size <= VOLUME_LIMIT), "volume exceeds 85 MiB");
  const tail = await inspectVolume(blobs[count - 1], count, count);
  const { checksums } = tail;
  check(checksums, "missing final volume checksums");
  const locations = new Map<string, Located>();
  const loadMedia = loader(locations);
  let transfer: Transfer | undefined;
  let expected: MapIterator<ZipMember> | undefined;
  function collect(entries: ZipEntry[], blob: Blob): void {
    check(expected, "missing main volume");
    for (const entry of entries) {
      const member = expected.next().value;
      check(member?.path === entry.path && member.size === entry.size, "unlisted, duplicate, or out-of-order media file");
      locations.set(entry.path, { entry, blob });
    }
  }
  for (let i = 0; i < count - 1; i++) {
    const volume = await inspectVolume(blobs[i], i + 1, count, { id: tail.id, hash: checksums[i] });
    if (i === 0) {
      check(volume.metadata, "missing main volume metadata");
      transfer = await readTransferFiles(volume.metadata, loadMedia);
      expected = mediaMembers(transfer.manifest).values();
    }
    collect(volume.media, blobs[i]);
  }
  collect(tail.media, blobs[count - 1]);
  check(transfer && expected?.next().done, "missing media file");
  return { ...transfer, loadMedia };
}
