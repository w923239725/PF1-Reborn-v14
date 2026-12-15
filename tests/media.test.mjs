import { afterEach, describe, expect, it, vi } from "vitest";
import { collectMedia, restoreMedia, safePath } from "../src/exchange/media";

const MiB = 1024 * 1024;
const png = Uint8Array.of(137, 80, 78, 71, 13, 10, 26, 10, 1);
const jpeg = Uint8Array.of(255, 216, 255, 224, 1);
const digestOf = async bytes => Array.from(new Uint8Array(await crypto.subtle.digest("SHA-256", bytes)),
  byte => byte.toString(16).padStart(2, "0")).join("");
const row = (path, size = null, sha256 = null, included = false) => ({ path, size, sha256, included, issue: "" });

function mockFetch(routes, prefix = "") {
  vi.stubGlobal("ROUTE_PREFIX", prefix);
  const fetch = vi.fn(async (url, options) => {
    const fixture = routes.get(url);
    if (!fixture) return new Response(null, { status: 404 });
    if (fixture.redirect) return new Response(null, { status: 302, headers: { location: fixture.redirect } });
    const headers = {};
    if (fixture.type) headers["content-type"] = fixture.type;
    const size = options.method === "HEAD" ? (fixture.size ?? fixture.bytes?.length) : fixture.getSize;
    if (size !== undefined) headers["content-length"] = String(size);
    return new Response(options.method === "GET" ? fixture.bytes : null, { headers });
  });
  vi.stubGlobal("fetch", fetch);
  return fetch;
}

function mockPicker(routes, onUpload = bytes => bytes) {
  const directories = new Set();
  const history = [];
  const picker = {
    browse: vi.fn(async (source, target) => {
      expect(source).toBe("data");
      if (!directories.has(target)) throw new Error("not found");
      const files = [...routes.keys()].filter(path => path.slice(1, path.lastIndexOf("/")) === target);
      return { target, files: files.map(path => path.slice(1)) };
    }),
    createDirectory: vi.fn(async (source, target) => {
      expect(source).toBe("data");
      history.push("mkdir");
      if (directories.has(target)) throw new Error("already exists");
      const slash = target.lastIndexOf("/");
      if (slash !== -1 && !directories.has(target.slice(0, slash))) throw new Error("missing parent");
      directories.add(target);
    }),
    upload: vi.fn(async (source, target, file) => {
      expect(source).toBe("data");
      expect(directories.has(target)).toBe(true);
      history.push("upload");
      const path = `${target}/${file.name}`;
      const bytes = new Uint8Array(await file.arrayBuffer());
      routes.set(`/${path}`, { bytes: onUpload(bytes), type: file.type });
      return { path };
    })
  };
  vi.stubGlobal("CONFIG", { ux: { FilePicker: picker } });
  return { picker, directories, history };
}

afterEach(() => vi.unstubAllGlobals());

describe("media path policy", () => {
  it("accepts local names and reference paths, but rejects external, active, sensitive and ambiguous paths", () => {
    for (const path of ["art/龙 %26 月亮.PNG", "art/%E9%BE%99.jpg", "music/theme.ogg",
      "icons/svg/mystery-man.svg", "modules/paid/maps/tavern.webp"]) {
      expect(safePath(path), path).toBe(true);
    }
    for (const path of ["https://example.test/a.png", "//example.test/a.png", "data:image/png,a", "/a.png",
      "art\\a.png", "art//a.png", "art/./a.png", "art/%2e%2e/a.png", "art%2fa.png", "art%5ca.png",
      "art/%252e%252e/a.png", "art/%00a.png", "art/a.png\n", "art/a.png?name=x", "art/a.png%23x",
      "art/a.svg", "art/a.js", "art/a.exe", "worlds/demo/data/actors.png", "Config/options.png",
      "data/.env.png", "data/users.db", "modules/tools/script.js"]) {
      expect(safePath(path), path).toBe(false);
    }
  });
});

describe("collectMedia", () => {
  it("only sends HEAD in the default mode and reports missing or disallowed paths", async () => {
    const fetch = mockFetch(new Map([
      ["/table/art/moon%20%E6%9C%88.png", { bytes: png, type: "image/png" }],
      ["/table/icons/svg/mystery-man.svg", { type: "image/svg+xml", size: 99 }],
      ["/table/art/fallback.png", { type: "text/html", size: 321 }],
      ["/table/art/redirect.png", { redirect: "https://example.test/asset.png" }]
    ]), "/table/");
    const confirm = vi.fn();
    const names = ["art/moon 月.png", "icons/svg/mystery-man.svg", "art/missing.png",
      "art/fallback.png", "art/redirect.png", "https://example.test/a.png"];
    const { media, files } = await collectMedia([...names, names[0]], false, confirm);
    expect(media.map(m => m.path)).toEqual(names);
    expect(media[0]).toEqual(row(names[0], png.length));
    expect(media[1]).toMatchObject({ size: 99, included: false, issue: expect.stringContaining("仅保留路径") });
    expect(media.slice(2).every(m => !m.included && m.issue.length > 0)).toBe(true);
    expect(files).toEqual({});
    expect(confirm).not.toHaveBeenCalled();
    expect(fetch.mock.calls.map(([url, options]) => [url, options.method, options.mode, options.redirect]))
      .toEqual([
        "/table/art/moon%20%E6%9C%88.png", "/table/icons/svg/mystery-man.svg",
        "/table/art/missing.png", "/table/art/fallback.png", "/table/art/redirect.png"
      ].map(url => [url, "HEAD", "same-origin", "error"]));
  });

  it("waits for consent, hashes only matching bytes, deduplicates and never downloads reference-only assets", async () => {
    const routes = new Map([
      ["/art/a.jpg", { bytes: jpeg, type: "image/jpeg" }],
      ["/art/b.jpeg", { bytes: jpeg, type: "image/jpeg" }],
      ["/art/script.png", { bytes: new TextEncoder().encode("<script>"), type: "image/png" }],
      ["/art/changed.png", { bytes: png, size: png.length - 1, type: "image/png" }],
      ...["icons", "systems", "modules", "cards", "paid-content"].map(dir => [`/${dir}/map.png`, { bytes: png }])
    ]);
    const fetch = mockFetch(routes);
    const paths = [...routes.keys()].map(path => path.slice(1));
    const estimate = jpeg.length * 2 + 8 + png.length - 1;
    const denied = await collectMedia(paths, true, async size => {
      expect(size).toBe(estimate);
      expect(fetch.mock.calls.every(([, options]) => options.method === "HEAD")).toBe(true);
      return false;
    });
    expect(denied.files).toEqual({});
    expect(denied.media[0].issue).toContain("未确认");
    expect(fetch).toHaveBeenCalledTimes(paths.length);
    fetch.mockClear();

    const allowed = await collectMedia(paths, true, async size => {
      expect(size).toBe(estimate);
      expect(fetch).toHaveBeenCalledTimes(paths.length);
      expect(fetch.mock.calls.every(([, options]) => options.method === "HEAD")).toBe(true);
      return true;
    });
    const hash = await digestOf(jpeg);
    expect(allowed.files).toEqual({ [`media/${hash}`]: jpeg });
    expect(allowed.media.slice(0, 2)).toEqual(paths.slice(0, 2).map(path => row(path, jpeg.length, hash, true)));
    expect(allowed.media[2].issue).toContain("魔数");
    expect(allowed.media[3].issue).toContain("超过预估");
    expect(fetch.mock.calls.filter(([, options]) => options.method === "GET").map(([url]) => url))
      .toEqual([...routes.keys()].slice(0, 4));
  });

  it("reports unknown or oversized media without fetching bytes and enforces the combined and item caps", async () => {
    const fetch = mockFetch(new Map([
      ["/a.png", { size: 30 * MiB }], ["/b.png", { size: 30 * MiB }], ["/c.png", { size: 30 * MiB }],
      ["/big.png", { size: 30 * MiB + 1 }], ["/unknown.png", {}]
    ]));
    const confirm = vi.fn();
    const result = await collectMedia(["a.png", "b.png", "c.png", "big.png", "unknown.png"], true, confirm);
    expect(result.media.map(({ issue }) => issue)).toEqual([
      expect.stringContaining("85 MiB"), expect.stringContaining("85 MiB"), expect.stringContaining("85 MiB"),
      expect.stringContaining("30 MiB"), expect.stringContaining("无法估算")
    ]);
    expect(result.files).toEqual({});
    expect(confirm).not.toHaveBeenCalled();
    expect(fetch.mock.calls.every(([, options]) => options.method === "HEAD")).toBe(true);

    fetch.mockClear();
    const tooMany = await collectMedia(Array.from({ length: 4091 }, (_, i) => `art/a-${i}.png`), true, confirm);
    expect(tooMany.media.at(-1).issue).toContain("4090");
    expect(fetch).not.toHaveBeenCalled();
  });

  it("recognizes the supported binary container signatures without trusting the response MIME type alone", async () => {
    const ascii = text => new TextEncoder().encode(text);
    const routes = new Map([
      ["/a.webp", { bytes: ascii("RIFF\0\0\0\0WEBP") }],
      ["/a.wav", { bytes: ascii("RIFF\0\0\0\0WAVE") }],
      ["/a.ogg", { bytes: ascii("OggS") }],
      ["/a.mp3", { bytes: Uint8Array.of(0xff, 0xfb, 0x90, 0x64) }],
      ["/a.webm", { bytes: Uint8Array.of(0x1a, 0x45, 0xdf, 0xa3) }],
      ["/bad.webp", { bytes: ascii("RIFF\0\0\0\0WAVE"), type: "image/webp" }],
      ["/bad.mp3", { bytes: Uint8Array.of(0xff, 0xff, 0xff, 0xff), type: "audio/mpeg" }]
    ]);
    mockFetch(routes);
    const result = await collectMedia([...routes.keys()].map(path => path.slice(1)), true, async () => true);
    expect(result.media.map(({ included }) => included)).toEqual([true, true, true, true, true, false, false]);
    expect(new Set(Object.keys(result.files))).toEqual(new Set(await Promise.all(
      Array.from(routes.values()).slice(0, 5).map(async ({ bytes }) => `media/${await digestOf(bytes)}`)
    )));
  });
});

describe("restoreMedia", () => {
  it("checks reference paths and reports unavailable or changed media without writing anything", async () => {
    const routes = new Map([
      ["/art/local.png", { bytes: png }], ["/art/wrong-size.png", { bytes: png }],
      ["/icons/mystery.svg", { type: "image/svg+xml" }]
    ]);
    const fetch = mockFetch(routes);
    const checkGM = vi.fn();
    const { paths, issues } = await restoreMedia([
      row("art/local.png", png.length), row("icons/mystery.svg"), row("art/missing.png"), row("/worlds/a.png"),
      row("art/local.png", png.length - 1), row("art/wrong-size.png", 1)
    ], {}, checkGM);
    expect([...paths]).toEqual([["icons/mystery.svg", "icons/mystery.svg"]]);
    expect(issues).toEqual(expect.arrayContaining([
      expect.stringContaining("路径重复"), expect.stringContaining("art/missing.png"),
      expect.stringContaining("不允许"), expect.stringContaining("大小与清单不符")
    ]));
    expect(fetch.mock.calls.every(([, options]) => options.method === "HEAD")).toBe(true);
    expect(checkGM).not.toHaveBeenCalled();

    expect(await restoreMedia([row("art/local.png", png.length)], {}, checkGM))
      .toEqual({ paths: new Map([["art/local.png", "art/local.png"]]), issues: [] });
  });

  it("creates only Data directories, checks GM immediately before every write, and reuses verified content", async () => {
    const routes = new Map();
    const fetch = mockFetch(routes);
    const { picker, history } = mockPicker(routes);
    const hash = await digestOf(jpeg);
    const manifest = ["art/a.jpeg", "art/b.jpg"].map(path => row(path, jpeg.length, hash, true));
    const files = { [`media/${hash}`]: jpeg };
    const checkGM = () => history.push("gm");

    const first = await restoreMedia(manifest, files, checkGM);
    expect(first.issues).toEqual([]);
    const path = first.paths.get("art/a.jpeg");
    expect(path).toMatch(new RegExp(`^pf1-reborn-media/${hash}/${hash}\\.jpg$`));
    expect(first.paths.get("art/b.jpg")).toBe(path);
    expect(history).toEqual(["gm", "mkdir", "gm", "mkdir", "gm", "upload"]);
    expect(fetch.mock.calls.some(([url, options]) => url === `/${path}` && options.method === "GET")).toBe(true);

    const repeated = await restoreMedia(manifest, files, checkGM);
    expect(repeated).toEqual(first);
    expect(picker.upload).toHaveBeenCalledTimes(1);
    expect(picker.createDirectory).toHaveBeenCalledTimes(2);
  });

  it("does not overwrite a conflicting file and does not map an upload whose readback changes", async () => {
    const routes = new Map();
    mockFetch(routes);
    const hash = await digestOf(png);
    const dir = `pf1-reborn-media/${hash}`;
    const path = `/${dir}/${hash}.png`;
    const changed = png.slice();
    changed[changed.length - 1] ^= 2;
    const { picker, directories } = mockPicker(routes, () => changed);
    const manifest = [row("art/a.png", png.length, hash, true)];
    const files = { [`media/${hash}`]: png };
    const checkGM = vi.fn();

    const badUpload = await restoreMedia(manifest, files, checkGM);
    expect(badUpload.paths.size).toBe(0);
    expect(badUpload.issues.join()).toContain("回读 SHA-256");
    expect(directories.has(dir)).toBe(true);

    const collision = await restoreMedia(manifest, files, checkGM);
    expect(collision.paths.size).toBe(0);
    expect(collision.issues.join()).toContain("回读 SHA-256");
    expect(picker.upload).toHaveBeenCalledTimes(1);
    expect(routes.get(path).bytes).toEqual(changed);
    expect(checkGM).toHaveBeenCalledTimes(3);
  });

  it("stops uploads after GM rights change, and rejects corrupted and protected entries without touching Data", async () => {
    const routes = new Map();
    mockFetch(routes);
    const { picker } = mockPicker(routes);
    const hash = await digestOf(png);
    const differentHash = "b".repeat(64);
    const manifest = [
      row("art/tampered.png", png.length, differentHash, true),
      row("modules/kit/map.png", png.length, hash, true),
      row("art/spoofed.wav", png.length, hash, true),
      row("art/not-permitted.png", png.length, hash, true)
    ];
    let checks = 0;
    const result = await restoreMedia(manifest, { [`media/${hash}`]: png, [`media/${differentHash}`]: png }, () => {
      if (++checks === 3) throw new Error("GM denied");
    });
    expect(result.paths.size).toBe(0);
    expect(result.issues).toEqual([
      expect.stringContaining("SHA-256"), expect.stringContaining("仅保留路径"),
      expect.stringContaining("魔数"), expect.stringContaining("GM denied")
    ]);
    expect(picker.upload).not.toHaveBeenCalled();
    expect(picker.createDirectory).toHaveBeenCalledTimes(2);
  });

  it("rejects oversized archives and malformed ZIP members before attempting writes", async () => {
    const hash = await digestOf(png);
    const payload = { [`media/${hash}`]: png };
    const manifest = [row("art/a.png", png.length, hash, true)];
    const checkGM = vi.fn();
    const { picker } = mockPicker(new Map());
    const oversized = new Uint8Array(30 * MiB + 1);
    const limit = oversized.subarray(0, -1);
    for (const [files, issue] of [
      [{ ...payload, [`media/${"c".repeat(64)}`]: oversized }, "30 MiB"],
      [{ ...payload, ...Object.fromEntries(["a", "b", "c"].map(key => [`media/${key.repeat(64)}`, limit])) }, "85 MiB"],
      [{ ...payload, "media/../../escape.png": jpeg }, "无效的媒体 ZIP 条目"]
    ]) {
      const result = await restoreMedia(manifest, files, checkGM);
      expect(result.paths.size).toBe(0);
      expect(result.issues.join()).toContain(issue);
    }
    expect(checkGM).not.toHaveBeenCalled();
    expect(picker.createDirectory).not.toHaveBeenCalled();
  });
});
