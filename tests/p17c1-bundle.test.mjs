import { createHash } from "node:crypto";
import { unzipSync, zipSync } from "fflate";
import { describe, expect, it, vi } from "vitest";
import { planBundle, readBundle, VOLUME_LIMIT } from "../src/exchange/bundle";
import { makeZip, readZip, transferFiles } from "../src/exchange/contract";
import { BUNDLE_CHECKSUM, BUNDLE_VOLUME, prepareZipMember, writeZipMembers } from "../src/exchange/zip";

const MiB = 1024 * 1024;
const TIMEOUT = 90_000;
const header = {
  format: "pf1-reborn", version: 1, world: "bundle", core: "13.351", system: "pf1", systemVersion: "11.11",
  created: "2026-12-18", exporter: "0.7.0", groups: ["journals"], modules: [], media: [], whispers: false
};
const row = { uuid: "JournalEntry.bundle", name: "Bundle", group: "journals", kind: "JournalEntry", links: [], notes: [] };
const encoder = new TextEncoder();
const decoder = new TextDecoder();
const asBlob = bytes => new Blob([bytes]);
const text = value => encoder.encode(value);
const digest = value => createHash("sha256").update(value).digest("hex");
const storedZip = files => zipSync(files, { level: 0, mtime: new Date(2000, 0, 1) });

function asset(size, tag) {
  const produce = () => {
    const bytes = new Uint8Array(size);
    if (size) bytes[0] = tag;
    return bytes;
  };
  const sha256 = digest(produce());
  return { key: `media/${sha256}`, produce, media: { path: `art/${tag}.webp`, size, sha256, included: true, issue: "" } };
}

function fixture(assets, created = header.created) {
  const byKey = new Map(assets.map(({ key, produce }) => [key, produce]));
  const media = assets.map(item => item.media);
  media.splice(1, 0, { ...media[0], path: "art/first-alias.webp" });
  return {
    input: { ...header, created, media },
    read: vi.fn(async key => byKey.get(key)()),
    keys: [...byKey.keys()]
  };
}

async function boundary(target, fixedSizes) {
  const fixed = fixedSizes.map((size, index) => asset(size, index + 1));
  const bytes = fixedSizes.reduce((sum, size) => sum + size, 0);
  // Measure only the metadata ZIP while tuning a small stored member to the exact byte.
  const overhead = (30 + 46 + 2 * 70) * (fixed.length + 1);
  async function measure(size, nonce) {
    const sample = fixture([...fixed, asset(size, fixed.length + 1)], `${header.created}-${nonce}`);
    const metadata = zipSync(await transferFiles(sample.input, [row]), { level: 6 });
    return { sample, actual: metadata.length + bytes + size + overhead };
  }
  for (let nonce = 0; nonce < 16; nonce++) {
    const probe = await measure(1024, nonce);
    const estimate = 1024 + target - probe.actual;
    for (let delta = -24; delta <= 24; delta++) {
      const { sample, actual } = await measure(estimate + delta, nonce);
      if (actual === target) return sample;
    }
  }
  throw new Error(`Could not tune fixture to ${target} actual ZIP bytes`);
}

async function blobs(plan) {
  const result = [];
  for await (const bytes of plan.parts()) result.push(asBlob(bytes));
  return result;
}

async function collectTail(plan) {
  let index = 0;
  for await (const bytes of plan.parts()) if (++index === plan.count) return asBlob(bytes);
  throw new Error("Missing final volume");
}

function changedByte(blob, offset, byte) {
  return new Blob([blob.slice(0, offset), Uint8Array.of(byte), blob.slice(offset + 1)]);
}

function headers(bytes, name) {
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  const end = bytes.length - 22;
  for (let cursor = view.getUint32(end + 16, true); cursor < end;) {
    const length = view.getUint16(cursor + 28, true);
    if (decoder.decode(bytes.subarray(cursor + 46, cursor + 46 + length)) === name) {
      const local = view.getUint32(cursor + 42, true);
      return { central: cursor, payload: local + 30 + length };
    }
    cursor += 46 + length;
  }
  throw new Error(`Cannot find ZIP member ${name}`);
}

describe.sequential("P17C-1 transfer bundles", () => {
  it("uses the legacy ZIP for small transfers and reads aliased media once, on demand", async () => {
    const first = asset(3, 11);
    const second = asset(9, 12);
    const { input, read, keys } = fixture([first, second]);
    const plan = await planBundle(input, [row], read);
    expect(read).not.toHaveBeenCalled();
    const [file] = await blobs(plan);
    const zip = new Uint8Array(await file.arrayBuffer());
    expect(plan).toMatchObject({ count: 1, size: zip.length });
    const legacy = await makeZip(input, [row], { [first.key]: first.produce(), [second.key]: second.produce() });
    expect(zip).toEqual(legacy);
    expect(read.mock.calls.map(([key]) => key)).toEqual(keys);
    const transfer = await readBundle([file]);
    expect(transfer.rows).toMatchObject([row]);
    expect(Object.keys(transfer.files)).toEqual(["manifest.json", "records.json"]);
    const readWhole = vi.spyOn(file, "arrayBuffer");
    const bytes = await transfer.loadMedia(second.key);
    bytes[0] = 99;
    expect(await transfer.loadMedia(second.key)).toEqual(second.produce());
    await expect(transfer.loadMedia("media/unknown")).rejects.toThrow(/unlisted/);
    expect(readWhole).not.toHaveBeenCalled();
  });

  it.each([-1, 0])("keeps the actual 85 MiB boundary plus %i bytes in one legacy ZIP", async delta => {
    expect(VOLUME_LIMIT).toBe(85 * MiB);
    const target = 85 * MiB + delta;
    const { input, read, keys } = await boundary(target, [30 * MiB, 30 * MiB, 25 * MiB - 4096]);
    const plan = await planBundle(input, [row], read);
    expect(plan).toMatchObject({ count: 1, size: target });
    for await (const bytes of plan.parts()) expect(bytes.length).toBe(target);
    expect(read.mock.calls.map(([key]) => key)).toEqual(keys);
  }, TIMEOUT);

  it("splits at actual 85 MiB + 1, verifies the tail first, and rejects missing, extra, wrong or changed volumes", async () => {
    const { input, read, keys } = await boundary(85 * MiB + 1, [30 * MiB, 30 * MiB, 25 * MiB - 4096]);
    const plan = await planBundle(input, [row], read);
    const parts = await blobs(plan);
    const [main, tail] = parts;
    expect(plan.count).toBe(2);
    expect(parts.every(part => part.size <= VOLUME_LIMIT)).toBe(true);
    expect(plan.size).toBe(main.size + tail.size);
    expect(read.mock.calls.map(([key]) => key)).toEqual(keys);

    const transfer = await readBundle(parts);
    expect(transfer.rows).toMatchObject([row]);
    expect(Object.keys(transfer.files)).toEqual(["manifest.json", "records.json"]);
    const lastKey = keys.at(-1);
    const lastMedia = await transfer.loadMedia(lastKey);
    expect(lastMedia.length).toBe(input.media.at(-1).size);
    expect(lastMedia[0]).toBe(4);
    await expect(readBundle([main])).rejects.toThrow();
    await expect(readBundle([tail])).rejects.toThrow();
    await expect(readBundle([tail, main])).rejects.toThrow();
    await expect(readBundle([main, main])).rejects.toThrow();
    await expect(readBundle([main, tail, tail])).rejects.toThrow();
    await expect(readBundle([main, tail.slice(0, -1)])).rejects.toThrow();
    async function checkMain() {
      const bytes = new Uint8Array(await main.arrayBuffer());
      await expect(readZip(bytes)).rejects.toThrow(/unexpected path/);
      return digest(bytes);
    }
    const mainHash = await checkMain();

    const otherTail = await collectTail(await planBundle(input, [row], read));
    await expect(readBundle([main, otherTail])).rejects.toThrow(/volume checksum/);
    // Flip a byte in the first archive without copying the whole main volume.
    await expect(readBundle([changedByte(main, 0, 0), tail])).rejects.toThrow(/volume checksum/);

    const tailBytes = new Uint8Array(await tail.arrayBuffer());
    const marker = headers(tailBytes, BUNDLE_VOLUME);
    const last = headers(tailBytes, lastKey);
    const files = unzipSync(tailBytes);
    expect(decoder.decode(files[BUNDLE_CHECKSUM]).trimEnd().split("\n").slice(1)).toEqual([
      `${mainHash}  volume/00001`,
      `${digest(files[BUNDLE_VOLUME])}  ${BUNDLE_VOLUME}`,
      `${digest(lastMedia)}  ${lastKey}`
    ]);
    const mainRead = vi.spyOn(main, "arrayBuffer");
    await expect(readBundle([main, changedByte(tail, last.payload, lastMedia[0] ^ 1)])).rejects.toThrow(/CRC/);
    await expect(readBundle([main, changedByte(tail, marker.central + 5, 3)])).rejects.toThrow(/noncanonical/);
    await expect(readBundle([main, asBlob(storedZip({ ...files, "media/": new Uint8Array() }))])).rejects.toThrow();
    const extra = asset(2, 99);
    await expect(readBundle([main, asBlob(storedZip({ ...files, [extra.key]: extra.produce() }))])).rejects.toThrow();
    const changedReport = decoder.decode(files[BUNDLE_CHECKSUM]).replace(/([a-f0-9])(?=[a-f0-9]{63} {2}bundle-volume\.json)/,
      (hex) => hex === "0" ? "1" : "0");
    await expect(readBundle([main, asBlob(storedZip({ ...files, [BUNDLE_CHECKSUM]: text(changedReport) }))]))
      .rejects.toThrow(/final volume member checksum/);
    expect(mainRead).not.toHaveBeenCalled();
  }, TIMEOUT);

  it("uses a supplemental volume rather than exceeding the ZIP member limit", async () => {
    const assets = Array.from({ length: 8190 }, (_, i) => {
      const produce = () => Uint8Array.of(i & 255, i >>> 8);
      const sha256 = digest(produce());
      return { key: `media/${sha256}`, produce, media: { path: `art/${i}.webp`, sha256, size: 2, included: true, issue: "" } };
    });
    const { input, read } = fixture(assets);
    const plan = await planBundle(input, [row], read);
    expect(plan.count).toBe(3);
    expect(plan.size).toBeLessThan(VOLUME_LIMIT);
    const parts = await blobs(plan);
    const transfer = await readBundle(parts);
    expect(await transfer.loadMedia(assets.at(-1).key)).toEqual(assets.at(-1).produce());
    await expect(readBundle([parts[0], parts[2]])).rejects.toThrow();
    await expect(readBundle([parts[0], parts[0], parts[2]])).rejects.toThrow(/volume checksum/);
  }, TIMEOUT);

  it("checks media declarations before export and rejects bytes that change before emission", async () => {
    const item = asset(1, 1);
    const { input, read } = fixture([item]);
    await expect(planBundle({ ...input, media: [{ ...item.media, size: 30 * MiB + 1 }] }, [row], read))
      .rejects.toThrow(/30 MiB/);
    await expect(planBundle({ ...input, media: [item.media, { ...item.media, path: "alias.webp", size: 2 }] }, [row], read))
      .rejects.toThrow();
    const plan = await planBundle(input, [row], async () => Uint8Array.of(2));
    await expect(plan.parts().next()).rejects.toThrow(/media checksum/);
  });

  it("imports a legacy single archive at 128 MiB but rejects one byte more", async () => {
    const { input, read } = await boundary(128 * MiB, [
      30 * MiB, 30 * MiB, 30 * MiB, 30 * MiB, 8 * MiB - 4096
    ]);
    async function legacyBlob() {
      const deduped = new Map(input.media.map(({ sha256, size }) => {
        const path = `media/${sha256}`;
        return [path, { path, size }];
      }));
      const metadata = Object.entries(await transferFiles(input, [row])).map(([path, bytes]) => prepareZipMember(path, bytes));
      return asBlob(await writeZipMembers([...deduped.values(), ...metadata], read));
    }
    const legacy = await legacyBlob();
    expect(legacy.size).toBe(128 * MiB);
    expect((await readBundle([legacy])).rows).toMatchObject([row]);
    await expect(readBundle([new Blob([legacy, Uint8Array.of(0)])])).rejects.toThrow(/128 MiB/);
  }, TIMEOUT);
});
