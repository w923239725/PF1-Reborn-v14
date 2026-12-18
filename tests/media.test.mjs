import { afterEach, describe, expect, it, vi } from "vitest";
import { createHash } from "node:crypto";
import { collectMedia, normalizeMedia, passiveSVG, restoreMedia, safePath } from "../src/exchange/media";
import { makeZip, onlineExporter, readZip } from "../src/exchange/contract";
import { prepare, migrate } from "../src/exchange/importer";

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

it.each(["createDirectory","upload"])("H3: failing %s cannot sign an empty playlist; a repaired same-package retry installs it once",async failurePoint=>{
  const user={id:"gm",active:true,isGM:true},docs=new Map(),routes=new Map();
  vi.stubGlobal("game",{user,users:new Map([[user.id,user]]),socket:{connected:true},settings:{get:(_,k)=>k==="labGM"?user.id:undefined}});
  vi.stubGlobal("foundry",{utils:{fromUuid:async id=>docs.get(id)}});
  mockFetch(routes);
  const {picker}=mockPicker(routes);
  const create=vi.fn(async raw=>{
    const uuid=`Playlist.${raw._id}`,doc={uuid,raw,documentName:"Playlist",toObject:()=>structuredClone(raw),
      getFlag:(ns,k)=>raw.flags[ns][k],setFlag:async(ns,k,v)=>{raw.flags[ns][k]=v}};
    docs.set(uuid,doc);return doc;
  });
  CONFIG.Playlist={documentClass:{create}};
  const bytes=new TextEncoder().encode("OggS0000000000000000"),hash=await digestOf(bytes),path="audio/test.ogg";
  const transfer=await readZip(await makeZip({format:"pf1-reborn",version:1,core:"13.351",system:"pf1",systemVersion:"11.11",
    sourceSystem:"pf1",importMode:"pf1-native",world:"media",created:"now",exporter:onlineExporter,
    groups:["playlists"],modules:[],whispers:false,media:[row(path,bytes.length,hash,true)]},
    [{uuid:"Playlist.demo",name:"Music",kind:"Playlist",group:"playlists",links:[],notes:[],
      sounds:[{name:"March",volume:1,repeat:false,path}]}],{[`media/${hash}`]:bytes}));
  const run=async()=>migrate(transfer,await prepare(transfer,new Map(),new Map()),{
    stop:()=>false,progress:()=>{},limit:5,media:true,secret:""});
  const log=vi.spyOn(console,"error").mockImplementation(()=>{});
  try {
    const original=picker[failurePoint].getMockImplementation();
    picker[failurePoint].mockRejectedValue(new Error("storage offline"));
    const failure=await run();
    expect(failure).toMatchObject({created:0,entries:[{status:"failed"}]});
    expect(create).not.toHaveBeenCalled();
    expect(docs.size).toBe(0);
    picker[failurePoint].mockImplementation(original);
    picker.upload.mockClear();
    const repaired=await run();
    expect(repaired.created).toBe(1);
    const doc=docs.get(repaired.entries[0].target);
    expect(doc.raw.sounds[0].path).toContain(hash);
    expect(doc.getFlag("pf1-reborn","receipt").hash).toBeTruthy();
    expect((await run()).created).toBe(0);
    expect(create).toHaveBeenCalledTimes(1);
    expect(picker.upload).toHaveBeenCalledTimes(1);
  } finally {log.mockRestore();}
});

describe("media path policy", () => {
  it("accepts local names and reference paths, but rejects external, active, sensitive and ambiguous paths", () => {
    for (const path of ["art/龙 %26 月亮.PNG", "art/%E9%BE%99.jpg", "music/theme.ogg",
      "icons/svg/mystery-man.svg", "modules/paid/maps/tavern.webp", "/a.png","art/a.svg",
      "worlds/test/packs/users/图 #1's (二).webp?173456789","users/packs/art.mp3"]) {
      expect(safePath(path), path).toBe(true);
    }
    for (const path of ["https://example.test/a.png", "//example.test/a.png", "data:image/png,a", "/%2fhost/a.png",
      "art\\a.png", "art//a.png", "art/./a.png", "art/%2e%2e/a.png", "art%2fa.png", "art%5ca.png",
      "art/%252e%252e/a.png", "art/%00a.png", "art/a.png\n", "art/a.png?name=x", "art/a.png%23x",
      "art/a.js", "art/a.exe", "worlds/demo/data/actors.png", "Config/options.png", "/Data/worlds/lab/data/users.png",
      "data/.env.png", "data/users.db", "modules/tools/script.js"]) {
      expect(safePath(path), path).toBe(false);
    }
  });
  it("normalizes a route prefix and cache revision exactly once without accepting arbitrary query keys",()=>{
    vi.stubGlobal("ROUTE_PREFIX","/table/");
    const url=normalizeMedia("/table/Data/worlds/example/图 #1's%20(二).png?1234567");
    expect(url).toBe("worlds/example/%E5%9B%BE%20%231's%20(%E4%BA%8C).png");
    expect(normalizeMedia(url)).toBe(url);
    expect(normalizeMedia("uploads/test.png?key=123")).toBeUndefined();
    for(const xml of ['<svg onload="x"/>','<svg><script/></svg>','<svg><use href="external"/></svg>']) {
      expect(passiveSVG(new TextEncoder().encode(xml))).toBe(false);
    }
  });
  it("keeps literal percentages and spaces but rejects nested traversal and control characters",()=>{
    for(const raw of ["art/100%beige.png","art/100%25beige.png"])
      expect(normalizeMedia(raw)).toBe("art/100%25beige.png");
    expect(normalizeMedia("art/100%beige%20%E6%9C%88.png")).toBe("art/100%25beige%20%E6%9C%88.png");
    for(const raw of ["%252e%252e","a%252fb","a%255cb","a%2500","a%250D","a%25C2%2580","%25252e."])
      expect(normalizeMedia(`art/${raw}/file.png`)).toBeUndefined();
  });
  it("accepts only standalone drawing elements with complete names and quoted passive attributes",()=>{
    const verify=xml=>passiveSVG(new TextEncoder().encode(xml));
    expect(verify('<svg xmlns="http://www.w3.org/2000/svg"><!-- layer --><g><path fill="url(#tone)" d="M1 1"/></g></svg>')).toBe(true);
    for(const node of ["<svg:script/>","<g:script/>","<g:foreignObject/>","<svg:use/>","<path-other/>",
      '<g xmlns:g="urn:example"/>','<g title="<rect/>"/>',"<!-- <rect/> -->","<g></g:extra>",
      '<path style=""/>','<path href=""/>','<g title="ok"onfocus=""/>','<g on.test=""/>',
      '<g XMLNS="urn:example"/>','<path fill="image-set( )"/>','<rect fill="cross-fade ( )"/>']) {
      expect(verify(`<svg>${node}</svg>`),node).toBe(false);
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
      ...["systems", "modules", "paid-content", "icons", "cards"].map(dir => [`/${dir}/map.png`, { bytes: png }])
    ]);
    const fetch = mockFetch(routes);
    const paths = [...routes.keys()].map(path => path.slice(1));
    const estimate = jpeg.length * 2 + 8 + png.length - 1 + 3*png.length;
    const denied = await collectMedia(paths, true, async size => {
      expect(size).toBe(estimate);
      expect(fetch.mock.calls.every(([, options]) => options.method === "HEAD")).toBe(true);
      return false;
    });
    expect(denied.files).toEqual({});
    expect(denied.media[0].issue).toContain("未确认");
    expect(fetch).toHaveBeenCalledTimes(paths.length);
    fetch.mockClear();

    const hash = await digestOf(jpeg),pngHash=await digestOf(png);
    vi.stubGlobal("crypto",{});
    const allowed = await collectMedia(paths, true, async size => {
      expect(size).toBe(estimate);
      expect(fetch).toHaveBeenCalledTimes(paths.length);
      expect(fetch.mock.calls.every(([, options]) => options.method === "HEAD")).toBe(true);
      return true;
    });
    expect(allowed.files).toEqual({ [`media/${hash}`]: jpeg,[`media/${pngHash}`]:png });
    expect(allowed.media.slice(0, 2)).toEqual(paths.slice(0, 2).map(path => row(path, jpeg.length, hash, true)));
    expect(allowed.media[2].issue).toContain("魔数");
    expect(allowed.media[3].issue).toContain("超过预估");
    expect(fetch.mock.calls.filter(([, options]) => options.method === "GET").map(([url]) => url))
      .toEqual([...routes.keys()].slice(0, 7));
  });

  it("reports unknown or oversized media without fetching bytes and enforces the combined and item caps", async () => {
    const fetch = mockFetch(new Map([
      ["/a.png", { size: 30 * MiB }], ["/b.png", { size: 30 * MiB }], ["/c.png", { size: 30 * MiB }],
      ["/big.png", { size: 30 * MiB + 1 }], ["/unknown.png", {}]
    ]));
    const confirm = vi.fn();
    const result = await collectMedia(["a.png", "b.png", "c.png", "big.png", "unknown.png"], true, confirm);
    expect(result.media.map(({ issue }) => issue)).toEqual([
      expect.stringContaining("未确认"), expect.stringContaining("未确认"), expect.stringContaining("85 MiB"),
      expect.stringContaining("30 MiB"), expect.stringContaining("无法估算")
    ]);
    expect(result.files).toEqual({});
    expect(confirm).toHaveBeenCalledWith(60*MiB);
    expect(fetch.mock.calls.every(([, options]) => options.method === "HEAD")).toBe(true);

    fetch.mockClear();
    fetch.mockImplementation(async()=>new Response(null,{headers:{"content-length":"10"}}));
    const tooMany = await collectMedia(Array.from({ length: 4091 }, (_, i) => `art/a-${i}.png`), true, confirm);
    expect(tooMany.media.at(-1).issue).toContain("4090");
    expect(fetch).toHaveBeenCalledTimes(4091);
    expect(confirm).toHaveBeenCalledWith(40900);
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
  it("does not grant the large-file exception to unrelated digest-shaped directories",async()=>{
    const hash="b".repeat(64),size=31*MiB,path=`elsewhere/${hash}/${hash}.png`;
    const fetch=mockFetch(new Map([[`/${path}`,{size}]]));
    const result=await restoreMedia([row(path,size,hash)],{},vi.fn());
    expect(result.paths.size).toBe(0);
    expect(result.issues.join()).toContain("30 MiB");
    expect(fetch).toHaveBeenCalledOnce();
  });
  it("retains deferred local references, but never retries failed or unknown source checks",async()=>{
    const fetch=mockFetch(new Map());
    const valid=["未选择随包媒体，请按清单复制","媒体合计超过 85 MiB，请单独复制部分文件。","未确认打包媒体，已保留路径。"];
    const invalid=["文件魔数与媒体格式不符。","无法确认打包：出错","unknown"];
    const result=await restoreMedia([...valid,...invalid].map((issue,i)=>({...row(`art/${i}.png`),issue})),{},vi.fn());
    expect([...result.paths.keys()]).toEqual(["art/0.png","art/1.png","art/2.png"]);
    expect(fetch).toHaveBeenCalledTimes(valid.length);
    for(const issue of invalid) expect(result.issues.join()).toContain(issue);
  });
  it("streams a CLI file larger than the ZIP per-file cap and rejects a changed checksum",async()=>{
    const chunk=new Uint8Array(MiB);
    chunk.set(png);
    const hash=createHash("sha256");
    for(let i=0;i<31;i++) hash.update(chunk);
    const digest=hash.digest("hex"),path=`pf1-reborn-media/scenes/${digest}/${digest}.png`;
    vi.stubGlobal("fetch",vi.fn(async(_,options)=>{
      let remaining=31;
      return new Response(options.method==="HEAD"?null:new ReadableStream({
        pull(controller){if(remaining-->0)controller.enqueue(chunk);else controller.close();}
      }),{headers:{"content-length":String(31*MiB)}});
    }));
    const manifest=[row(path,31*MiB,digest)];
    expect((await restoreMedia(manifest,{},vi.fn())).paths.get(path)).toBe(path);
    chunk[100]=1;
    const corrupt=await restoreMedia(manifest,{},vi.fn());
    expect(corrupt.paths.size).toBe(0);
    expect(corrupt.issues.join()).toContain("SHA-256");
  });
  it("checks reference paths and reports unavailable or changed media without writing anything", async () => {
    const routes = new Map([
      ["/art/local.png", { bytes: png }], ["/art/wrong-size.png", { bytes: png }],
      ["/icons/mystery.svg", { type: "image/svg+xml" }]
    ]);
    const fetch = mockFetch(routes);
    const checkGM = vi.fn();
    const { paths, issues } = await restoreMedia([
      row("art/local.png", png.length), row("icons/mystery.svg"), row("art/missing.png"), row("/worlds/../a.png"),
      row("art/local.png", png.length - 1), row("art/wrong-size.png", 1)
    ], {}, checkGM);
    expect([...paths]).toEqual([["icons/mystery.svg", "icons/mystery.svg"],["art/missing.png","art/missing.png"]]);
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

    const first = await restoreMedia(manifest, files, checkGM,new Map([["art/a.jpeg","actors"]]));
    expect(first.issues).toEqual([]);
    const path = first.paths.get("art/a.jpeg");
    expect(path).toBe(`pf1-reborn-media/actors/${hash}/${hash}.jpg`);
    expect(first.paths.get("art/b.jpg")).toBe(path);
    expect(history).toEqual(["gm", "mkdir", "gm", "mkdir", "gm", "mkdir", "gm", "upload"]);
    expect(fetch.mock.calls.some(([url, options]) => url === `/${path}` && options.method === "GET")).toBe(true);

    const repeated = await restoreMedia(manifest, files, checkGM);
    expect(repeated).toEqual(first);
    expect(picker.upload).toHaveBeenCalledTimes(1);
    expect(picker.createDirectory).toHaveBeenCalledTimes(3);
  });

  it("continues to reuse a verified legacy digest directory without copying again",async()=>{
    const hash=await digestOf(png),dir=`pf1-reborn-media/${hash}`,path=`${dir}/${hash}.png`;
    const routes=new Map([[`/${path}`,{bytes:png}]]);
    mockFetch(routes);
    const {directories,picker}=mockPicker(routes);
    directories.add(dir);
    const result=await restoreMedia([row("custom/a.png",png.length,hash,true)],{[`media/${hash}`]:png},vi.fn());
    expect(result.paths.get("custom/a.png")).toBe(path);
    expect(picker.upload).not.toHaveBeenCalled();
  });

  it("does not overwrite a conflicting file and does not map an upload whose readback changes", async () => {
    const routes = new Map();
    mockFetch(routes);
    const hash = await digestOf(png);
    const dir = `pf1-reborn-media/journals/${hash}`;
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
    expect(checkGM).toHaveBeenCalledTimes(4);
  });

  it("stops uploads after GM rights change, and rejects corrupted and protected entries without touching Data", async () => {
    const routes = new Map();
    mockFetch(routes);
    const { picker } = mockPicker(routes);
    const hash = await digestOf(png);
    const differentHash = "b".repeat(64);
    const manifest = [
      row("art/tampered.png", png.length, differentHash, true),
      row("icons/kit/map.png", png.length, hash, true),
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
