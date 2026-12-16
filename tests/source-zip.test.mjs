import { deflateRawSync } from "node:zlib";
import { describe, expect, it } from "vitest";
import { decodeSourceZip, decodeZip, encodeZip, safeSourcePath, sourceZipKind } from "../src/exchange/zip";

const MiB = 1024 * 1024;
const text = value => new TextEncoder().encode(value);
const empty = new Uint8Array();

function crc32(bytes) {
  let crc = ~0;
  for (const byte of bytes) {
    crc ^= byte;
    for (let bit = 0; bit < 8; bit++) crc = (crc >>> 1) ^ (crc & 1 ? 0xedb88320 : 0);
  }
  return ~crc >>> 0;
}

function join(parts) {
  const bytes = new Uint8Array(parts.reduce((size, part) => size + part.length, 0));
  let offset = 0;
  for (const part of parts) {
    bytes.set(part, offset);
    offset += part.length;
  }
  return bytes;
}

function fields(length, words = {}, dwords = {}) {
  const bytes = new Uint8Array(length);
  const view = new DataView(bytes.buffer);
  for (const [offset, value] of Object.entries(words)) view.setUint16(Number(offset), value, true);
  for (const [offset, value] of Object.entries(dwords)) view.setUint32(Number(offset), value, true);
  return bytes;
}

function extra(id, body) {
  return join([fields(4, { 0: id, 2: body.length }), body]);
}

function unicodePath(raw, path, crc = crc32(raw)) {
  return extra(0x7075, join([Uint8Array.of(1), fields(4, {}, { 0: crc }), text(path)]));
}

// Original synthetic ZIP32 headers, with offsets exposed for structural corruption cases.
function sourceZip(specs, archiveComment = empty) {
  const localParts = [];
  const centralParts = [];
  const headers = [];
  let local = 0;
  let central = 0;
  for (const spec of specs) {
    const raw = typeof spec.name === "string" ? text(spec.name) : spec.name;
    const localExtra = spec.localExtra ?? empty;
    const centralExtra = spec.centralExtra ?? empty;
    const comment = spec.comment ?? empty;
    const data = spec.data ?? empty;
    const method = spec.method ?? 0;
    const flags = (spec.flags ?? 0) | (spec.descriptor ? 8 : 0);
    const size = spec.size ?? data.length;
    const crc = spec.crc ?? crc32(data);
    const compressed = spec.compressed ?? (method === 8 ? deflateRawSync(data) : data);
    const lengths = { 0: crc, 4: compressed.length, 8: size };
    const descriptor = !spec.descriptor ? empty : spec.descriptor === "signed"
      ? join([fields(4, {}, { 0: 0x08074b50 }), fields(12, {}, lengths)])
      : fields(12, {}, lengths);
    const dataOffset = local + 30 + raw.length + localExtra.length;
    headers.push({ local, central, dataOffset, descriptor: dataOffset + compressed.length });
    localParts.push(fields(30, {
      4: 20, 6: flags, 8: method, 26: raw.length, 28: localExtra.length
    }, {
      0: 0x04034b50, ...(spec.descriptor ? {} : { 14: crc, 18: compressed.length, 22: size })
    }), raw, localExtra, compressed, descriptor);
    centralParts.push(fields(46, {
      6: 20, 8: flags, 10: method, 28: raw.length, 30: centralExtra.length, 32: comment.length
    }, {
      0: 0x02014b50, 16: crc, 20: compressed.length, 24: size, 38: spec.attrs ?? 0, 42: local
    }), raw, centralExtra, comment);
    local = dataOffset + compressed.length + descriptor.length;
    central += 46 + raw.length + centralExtra.length + comment.length;
  }
  const bytes = join([...localParts, ...centralParts, fields(22, {
    8: specs.length, 10: specs.length, 20: archiveComment.length
  }, { 0: 0x06054b50, 12: central, 16: local }), archiveComment]);
  for (const header of headers) header.central += local;
  return { bytes, headers, view: new DataView(bytes.buffer) };
}

describe("source ZIP", () => {
  it("accepts virtual Unicode paths without allowing traversal or ambiguous components", () => {
    for (const path of ["世界 (合成)/packs/王.db", "mod/media/café (1).png", ".hidden", "__proto__"]) {
      expect(safeSourcePath(path), path).toBe(true);
    }
    for (const path of [
      "", "/data", "../data", "data/..", "./data", "data//x", "data/", "data\\x", "C:data",
      "data/x:stream", "data/.. /x", "data/NUL.txt", "a\u0000b", "a\u0085b", "a\u202eb"
    ]) expect(safeSourcePath(path), path).toBe(false);
  });

  it("reads Win ZIP flag-zero UTF-8 and verified GBK Unicode Path, timestamps, comments and directories", async () => {
    const world = "世界 (合成)";
    const chinese = `${world}/packs/乗.db`;
    const gbk = Uint8Array.of(
      0xca, 0xc0, 0xbd, 0xe7, 0x20, 0x28, 0xba, 0xcf, 0xb3, 0xc9, 0x29, 0x2f,
      0x70, 0x61, 0x63, 0x6b, 0x73, 0x2f, 0x81, 0x5c, 0x2e, 0x64, 0x62
    );
    const timestamps = extra(0x000a, fields(32, { 4: 1, 6: 24 }));
    const unicode = unicodePath(gbk, chinese);
    const extended = join([timestamps, unicode, extra(0x5455, Uint8Array.of(1, 0, 0, 0, 0)),
      extra(0x7875, Uint8Array.of(1, 2, 0, 0, 2, 0, 0))]);
    const manifest = text('{"id":"synthetic"}');
    const records = text('{"_id":"original-synthetic-row"}\n');
    const { bytes } = sourceZip([
      { name: `${world}/`, attrs: 0x10 },
      { name: `${world}/world.json`, data: manifest, centralExtra: timestamps, comment: text("合成") },
      { name: gbk, data: records, centralExtra: extended },
      { name: `${world}/标记 (🧪).txt`, flags: 0x0800 }
    ], text("synthetic PK\u0005\u0006 archive comment"));
    const padded = join([Uint8Array.of(0), bytes, Uint8Array.of(0)]);
    const window = padded.subarray(1, -1);
    expect(sourceZipKind(window)).toBe("nedb");
    expect(await decodeSourceZip(window)).toEqual(new Map([
      [`${world}/world.json`, manifest], [chinese, records], [`${world}/标记 (🧪).txt`, empty]
    ]));
  });

  it("handles both data descriptor layouts and checks descriptor values", async () => {
    const data = text("synthetic compressed contents");
    const { bytes, headers, view } = sourceZip([
      { name: "wrap/module.json", data, method: 8, descriptor: "signed" },
      { name: "wrap/中文.txt", data, descriptor: "unsigned" }
    ]);
    expect(await decodeSourceZip(bytes)).toEqual(new Map([
      ["wrap/module.json", data], ["wrap/中文.txt", data]
    ]));
    view.setUint32(headers[1].descriptor + 4, 0, true);
    await expect(decodeSourceZip(bytes)).rejects.toThrow(/descriptor/);
  });

  it.each([
    ["world/packs/sample/000003.ldb", "leveldb"], ["data/actors/000003.sst", "leveldb"],
    ["world/data/actors/000003.log", "leveldb"], ["world/packs/sample/LOG", "leveldb"],
    ["packs/sample/LOG.old", "leveldb"], ["logs/000003.log", "nedb"], ["LOG.old", "nedb"],
    ["assets/000001.ldb", "nedb"], ["metadata/000003.log", "nedb"], ["packs/notes.db", "nedb"]
  ])("classifies %s from metadata even when the payload is not DEFLATE", (name, kind) => {
    const { bytes } = sourceZip([{ name, method: 8, size: 2, compressed: Uint8Array.of(255) }]);
    expect(sourceZipKind(bytes)).toBe(kind);
  });

  it.each(["manifest.json", "records.json"])("reserves root %s for the strict transfer decoder", async name => {
    const extraZip = sourceZip([
      { name: "wrap/packs/items/LOG" }, { name }, { name: "wrap/module.json" }
    ]).bytes;
    expect(sourceZipKind(extraZip)).toBe("transfer");
    await expect(decodeSourceZip(extraZip)).rejects.toThrow(/unexpected path/);
    const disguised = sourceZip([
      { name, centralExtra: unicodePath(text(name), "module.json") }
    ]).bytes;
    expect(sourceZipKind(disguised)).toBe("transfer");
    await expect(decodeSourceZip(disguised)).rejects.toThrow(/extra field/);
  });

  it("accepts an existing strict transfer ZIP via the original decoder", async () => {
    const files = { "manifest.json": text("{}"), "records.json": text("[]") };
    const bytes = await encodeZip(files);
    expect(sourceZipKind(bytes)).toBe("transfer");
    expect(await decodeSourceZip(bytes)).toEqual(new Map(Object.entries(files)));
    await expect(decodeZip(sourceZip([{ name: "wrap/world.json" }]).bytes)).rejects.toThrow(/path/);
  });

  it("rejects stale Unicode Path CRCs, unsafe aliases, and a conflicting local Unicode Path", async () => {
    const name = "world.db";
    const raw = text(name);
    for (const [spec, error] of [
      [{ name, centralExtra: unicodePath(raw, "世界.db", 0) }, /Unicode Path/],
      [{ name, centralExtra: unicodePath(raw, "../世界.db") }, /unsafe/],
      [{ name: "../world.db", centralExtra: unicodePath(text("../world.db"), "世界.db") }, /unsafe/],
      [{ name, centralExtra: unicodePath(raw, "世界.db"), localExtra: unicodePath(raw, "另一.db") }, /disagree/]
    ]) await expect(decodeSourceZip(sourceZip([spec]).bytes)).rejects.toThrow(error);
  });

  it.each([
    [[{ name: "a" }, { name: "a/" }], /duplicate/],
    [[{ name: "a" }, { name: "a-b" }, { name: "a/b" }], /file used as a directory/],
    [[{ name: "a", attrs: 0xa0000000 }], /regular file/],
    [[{ name: "a", attrs: 0x10000000 }], /regular file/],
    [[{ name: "a", attrs: 0x0400 }], /regular file/],
    [[{ name: "a/", data: text("not a directory") }], /directory contains/],
    [[{ name: "a", flags: 1 }], /unsupported ZIP feature/],
    [[{ name: "a", localExtra: extra(0x0001, fields(16)) }], /ZIP64/],
    [[{ name: "a", centralExtra: Uint8Array.of(10, 0, 4, 0) }], /extra field bounds/]
  ])("rejects unsafe ZIP structure %j", async (specs, error) => {
    await expect(decodeSourceZip(sourceZip(specs).bytes)).rejects.toThrow(error);
  });

  it("rejects overlapping or out-of-bounds local data and inconsistent raw names", async () => {
    const specs = [{ name: "first", data: text("one") }, { name: "other", data: text("two") }];
    const overlap = sourceZip(specs);
    const first = overlap.headers[0];
    for (const offset of [first.local + 18, first.local + 22, first.central + 20, first.central + 24]) {
      overlap.view.setUint32(offset, 4, true);
    }
    await expect(decodeSourceZip(overlap.bytes)).rejects.toThrow(/overlapping entries/);
    const outside = sourceZip(specs);
    outside.view.setUint32(outside.headers[0].central + 42, outside.bytes.length, true);
    await expect(decodeSourceZip(outside.bytes)).rejects.toThrow(/local entry bounds/);
    const differentName = sourceZip(specs);
    differentName.bytes[differentName.headers[0].local + 30] ^= 1;
    await expect(decodeSourceZip(differentName.bytes)).rejects.toThrow(/disagree/);
  });

  it("checks compressed size, actual output and CRC before returning data", async () => {
    const data = text("synthetic");
    for (const spec of [
      { name: "a", size: 1, data, method: 8 },
      { name: "a", size: data.length + 1, data, method: 8 }
    ]) await expect(decodeSourceZip(sourceZip([spec]).bytes)).rejects.toThrow(/size mismatch/);
    const badCrc = sourceZip([{ name: "a", data }]);
    badCrc.bytes[badCrc.headers[0].dataOffset] ^= 1;
    await expect(decodeSourceZip(badCrc.bytes)).rejects.toThrow(/CRC/);
    await expect(decodeSourceZip(sourceZip([{ name: "a", data, size: 2 }]).bytes)).rejects.toThrow(/stored file size/);
  });

  it("checks source size, declared output limits, and compression ratio before inflating", async () => {
    await expect(decodeSourceZip(new Uint8Array(512 * MiB + 1))).rejects.toThrow(/archive exceeds 512 MiB/);
    const compressed = Uint8Array.of(255);
    const single = sourceZip([{ name: "a", method: 8, size: 128 * MiB + 1, compressed }]).bytes;
    await expect(decodeSourceZip(single)).rejects.toThrow(/file exceeds 128 MiB/);
    const many = sourceZip(Array.from({ length: 5 }, (_, i) => ({
      name: `${i}`, method: 8, size: 128 * MiB, compressed: new Uint8Array(MiB)
    }))).bytes;
    await expect(decodeSourceZip(many)).rejects.toThrow(/total exceeds 512 MiB/);
    const ratio = sourceZip([{ name: "a", method: 8, size: MiB, compressed }]).bytes;
    await expect(decodeSourceZip(ratio)).rejects.toThrow(/compression ratio/);
  });

  it("permits directories in addition to the 20000-file limit", async () => {
    const specs = [{ name: "pack/" }, ...Array.from({ length: 20_000 }, (_, i) => ({ name: `pack/${i}` }))];
    expect(sourceZipKind(sourceZip(specs).bytes)).toBe("nedb");
    specs.push({ name: "one-too-many" });
    await expect(decodeSourceZip(sourceZip(specs).bytes)).rejects.toThrow(/20000 source files/);
  });
});
