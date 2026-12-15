import { unzipSync, zipSync } from "fflate";
import { describe, expect, it } from "vitest";
import { decodeZip, encodeZip } from "../src/exchange/zip";

const MiB = 1024 * 1024;
const media = i => `media/${i.toString(16).padStart(64, "0")}`;
const required = () => ({
  "manifest.json": new TextEncoder().encode("{}"),
  "records.json": new TextEncoder().encode("[]")
});

function headers(zip) {
  const view = new DataView(zip.buffer, zip.byteOffset, zip.byteLength);
  const end = zip.length - 22;
  let central = view.getUint32(end + 16, true);
  return Array.from({ length: view.getUint16(end + 10, true) }, () => {
    const local = view.getUint32(central + 42, true);
    const data = local + 30 + view.getUint16(local + 26, true);
    const header = { view, central, local, data };
    central += 46 + view.getUint16(central + 28, true);
    return header;
  });
}

describe("exchange ZIP", () => {
  it("round-trips compressed JSON and binary media in standard ZIP", async () => {
    const files = {
      ...required(),
      "records.json": new TextEncoder().encode(JSON.stringify(Array(2000).fill("角色"))),
      [media(1)]: Uint8Array.of(0, 255, 2),
      [media(2)]: new Uint8Array()
    };
    const zip = await encodeZip(files);
    const [manifest, records, image] = headers(zip);
    expect(manifest.view.getUint16(manifest.local + 8, true)).toBe(8);
    expect(records.view.getUint32(records.local + 18, true)).toBeLessThan(files["records.json"].length);
    expect(image.view.getUint16(image.local + 8, true)).toBe(0);
    expect(unzipSync(zip)).toEqual(files);

    const padded = new Uint8Array(zip.length + 2);
    padded.set(zip, 1);
    expect(await decodeZip(padded.subarray(1, -1))).toEqual(files);
    expect(await decodeZip(zipSync(files, { level: 0 }))).toEqual(files);
  });

  it.each([
    "../manifest.json", "media/", "/records.json", "other.json",
    `media/${"A".repeat(64)}`, `media/${"a".repeat(63)}`, `${media(1)}\n`
  ])("rejects unexpected path %j", async path => {
    const files = { ...required(), [path]: new Uint8Array() };
    await expect(encodeZip(files)).rejects.toThrow(/path/);
    await expect(decodeZip(zipSync(files))).rejects.toThrow(/path/);
  });

  it.each(["manifest.json", "records.json"])("requires %s", async path => {
    const files = required();
    delete files[path];
    await expect(encodeZip(files)).rejects.toThrow(/missing/);
    await expect(decodeZip(zipSync(files))).rejects.toThrow(/missing/);
  });

  it("accepts 4096 entries and rejects one more", async () => {
    const empty = new Uint8Array();
    const files = required();
    for (let i = 0; i < 4094; i++) files[media(i)] = empty;
    expect(Object.keys(await decodeZip(await encodeZip(files)))).toHaveLength(4096);

    files[media(4094)] = empty;
    await expect(encodeZip(files)).rejects.toThrow(/4096/);
    await expect(decodeZip(zipSync(files, { level: 0 }))).rejects.toThrow(/4096/);
  });

  it("accepts 32 MiB per file and rejects larger input and declared output", async () => {
    const max = new Uint8Array(32 * MiB + 1);
    max[32 * MiB - 1] = 42;
    const zip = await encodeZip({ ...required(), "records.json": max.subarray(0, -1) });
    const decoded = (await decodeZip(zip))["records.json"];
    expect(decoded.length).toBe(32 * MiB);
    expect(decoded.at(-1)).toBe(42);

    await expect(encodeZip({ ...required(), "records.json": max })).rejects.toThrow(/32 MiB/);
    const { view, central } = headers(zip)[1];
    view.setUint32(central + 24, max.length, true);
    await expect(decodeZip(zip)).rejects.toThrow(/32 MiB/);
  });

  it("caps cumulative output and archive bytes separately at 128 MiB", async () => {
    const max = new Uint8Array(32 * MiB);
    const files = { "manifest.json": max, "records.json": max, [media(1)]: max, [media(2)]: max };
    await expect(encodeZip({ ...files, [media(3)]: Uint8Array.of(0) })).rejects.toThrow(/uncompressed total/);

    const zip = zipSync({ ...required(), [media(1)]: new Uint8Array(), [media(2)]: new Uint8Array(), [media(3)]: new Uint8Array() });
    for (const { view, central, local } of headers(zip)) {
      view.setUint32(central + 24, max.length, true);
      view.setUint32(local + 22, max.length, true);
    }
    await expect(decodeZip(zip)).rejects.toThrow(/uncompressed total/);

    const archiveTooLarge = { "manifest.json": max.subarray(0, 0), "records.json": max.subarray(0, 0) };
    for (let i = 0; i < 4; i++) archiveTooLarge[media(i)] = max;
    await expect(encodeZip(archiveTooLarge)).rejects.toThrow(/archive exceeds 128 MiB/);
    await expect(decodeZip(new Uint8Array(128 * MiB + 1))).rejects.toThrow(/archive exceeds 128 MiB/);
  });

  it("rejects duplicate paths even if their local and central headers agree", async () => {
    const zip = zipSync({ ...required(), [media(1)]: Uint8Array.of(11), [media(2)]: Uint8Array.of(22) });
    const { data, central } = headers(zip)[3];
    zip[data - 1] = zip[central + 46 + 69] = "1".charCodeAt(0);
    await expect(decodeZip(zip)).rejects.toThrow(/duplicate/);
  });

  it("rejects a local file omitted from the central directory", async () => {
    const zip = zipSync({ ...required(), "other.json": Uint8Array.of(0) }, { level: 0 });
    const [first, , extra] = headers(zip);
    const withoutExtra = new Uint8Array(extra.central + 22);
    withoutExtra.set(zip.subarray(0, extra.central));
    withoutExtra.set(zip.subarray(-22), extra.central);
    const view = new DataView(withoutExtra.buffer);
    view.setUint16(extra.central + 8, 2, true);
    view.setUint16(extra.central + 10, 2, true);
    view.setUint32(extra.central + 12, extra.central - first.central, true);
    await expect(decodeZip(withoutExtra)).rejects.toThrow(/unexpected local data/);
  });

  it("rejects truncation, conflicting headers, and CRC corruption", async () => {
    const zip = zipSync(required(), { level: 0 });
    await expect(decodeZip(zip.subarray(0, -1))).rejects.toThrow(/central directory/);

    const conflicting = zip.slice();
    const { view, local } = headers(conflicting)[0];
    view.setUint32(local + 22, 1, true);
    await expect(decodeZip(conflicting)).rejects.toThrow(/disagree/);

    zip[headers(zip)[0].data] ^= 1;
    await expect(decodeZip(zip)).rejects.toThrow(/CRC/);
  });

  it.each([1, 256 * 1024 + 1])("rejects actual expanded size differing from declared %s", async size => {
    const zip = zipSync({ ...required(), "records.json": new Uint8Array(256 * 1024) });
    const { view, central, local } = headers(zip)[1];
    view.setUint32(central + 24, size, true);
    view.setUint32(local + 22, size, true);
    await expect(decodeZip(zip)).rejects.toThrow(/size mismatch/);
  });

  it("rejects malformed DEFLATE framing even with matching uncompressed CRC and size", async () => {
    const zip = zipSync({ ...required(), "records.json": Uint8Array.of(1, 1, 0, 0, 0, 65) }, { level: 0 });
    const { view, central, local } = headers(zip)[1];
    // Final stored DEFLATE block for "A", with an invalid complement of LEN.
    view.setUint16(central + 10, 8, true);
    view.setUint16(local + 8, 8, true);
    view.setUint32(central + 16, 0xd3d99e8b, true);
    view.setUint32(local + 14, 0xd3d99e8b, true);
    view.setUint32(central + 24, 1, true);
    view.setUint32(local + 22, 1, true);
    await expect(decodeZip(zip)).rejects.toThrow(/corrupt DEFLATE/);
  });
});
