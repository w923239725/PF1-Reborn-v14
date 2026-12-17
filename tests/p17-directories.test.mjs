import { createHash } from "node:crypto";
import { afterEach, expect, it, vi } from "vitest";
import { defaultDirectories, initDirectories, validDirectories } from "../src/exchange/directories";
import { discoverBuckets, hostBuckets } from "../src/exchange/directories-native";
import { collectMedia, restoreMedia } from "../src/exchange/media";
import { initMediaPicker } from "../src/exchange/picker";

const png = Uint8Array.of(137, 80, 78, 71, 13, 10, 26, 10, 1);
const digest = createHash("sha256").update(png).digest("hex");
const filename = `${digest}.png`;
const cloudURL = path => `https://objects.example.test/bucket-cos/${path}`;
const included = path => ({path, size: png.length, sha256: digest, included: true, issue: ""});
const zip = {[`media/${digest}`]: png};
afterEach(() => vi.unstubAllGlobals());

function host(config = defaultDirectories(), buckets = ["bucket-cos"]) {
  const dirs = new Set(["data::", "s3:bucket-cos:"]);
  const files = new Map(), hooks = new Map(), opened = [];
  const user = {isGM: true, can: vi.fn(() => true)};
  const settings = {get: vi.fn(() => config), set: vi.fn(), register: vi.fn(), registerMenu: vi.fn()};
  const id = (source, bucket, path) => `${source}:${bucket ?? ""}:${path}`;
  const keyOf = (source, bucket, path) => source === "s3" ? `https://objects.example.test/${bucket}/${path}` : path;
  const parentOf = path => path.slice(0, Math.max(0, path.lastIndexOf("/")));
  class Picker {
    static S3_BUCKETS = ["stale-bucket"];
    static browse = vi.fn(async (source, target, {bucket} = {}) => {
      if (source === "data" && !dirs.has(id(source, bucket, target))) throw new Error("Missing");
      const prefix = id(source, bucket, "");
      const listing = [...dirs].filter(key => key.startsWith(prefix)).map(key => key.slice(prefix.length));
      return {target, bucket,
        dirs: listing.filter(path => path && parentOf(path) === target),
        files: [...files].filter(([, file]) =>
          file.source === source && file.bucket === bucket && parentOf(file.path) === target).map(([url]) => url)
      };
    });
    static createDirectory = vi.fn(async (source, target, {bucket} = {}) => {
      const key = id(source, bucket, target);
      if (!dirs.has(id(source, bucket, parentOf(target))) || dirs.has(key)) throw new Error("Cannot create");
      dirs.add(key);
    });
    static upload = vi.fn(async (source, target, file, {bucket}) => {
      if (!dirs.has(id(source, bucket, target))) throw new Error("Missing");
      const path = `${target}/${file.name}`, url = keyOf(source, bucket, path);
      files.set(url, {source, bucket, path, bytes: new Uint8Array(await file.arrayBuffer())});
      return {path: url};
    });
    activeSource = "data";
    sources = {s3: {target: ""}};
    tabGroups = {sources: "data"};
    browse = vi.fn(async () => this);
    render = vi.fn(async () => this);
    constructor(options) { this.options = options; this.request = options.current; opened.push(this); }
  }
  const renderDialog = vi.fn();
  class Dialog { render(options) { return renderDialog(options); } }
  const fetch = vi.fn(async (url, {method}) => {
    const file = files.get(url.startsWith("/") ? url.slice(1) : url);
    if (!file) return new Response(null, {status: 404});
    return new Response(method === "GET" ? file.bytes : null, {headers: {
      "content-type": "image/png", "content-length": String(file.bytes.length)
    }});
  });
  vi.stubGlobal("game", {user, settings, i18n: {lang: "en"}, data: {files: {s3: {buckets}}}});
  vi.stubGlobal("foundry", {applications: {apps: {FilePicker: {implementation: Picker}}, api: {DialogV2: Dialog}}});
  vi.stubGlobal("Hooks", {on: (name, handler) => hooks.set(name, handler)});
  vi.stubGlobal("fetch", fetch);
  vi.stubGlobal("ui", {notifications: {warn: vi.fn()}});
  return {dirs, files, hooks, opened, Picker, settings, user, fetch, renderDialog};
}

it("validates complete relative directories and only accepts buckets currently advertised by Foundry", () => {
  host();
  const use = (source, path, extra = {}) => ({...defaultDirectories(), maps: {source, path, ...extra}});
  expect(validDirectories(defaultDirectories())).toBe(true);
  expect(validDirectories(use("data", "media/地图 图库"))).toBe(true);
  expect(validDirectories(use("s3", "worlds/legitimate-prefix", {bucket: "bucket-cos"}))).toBe(true);
  for (const path of ["", "/", "/mnt/cosfs", "C:/images", "C:\\images", "//server/share", "s3://bucket-cos/maps",
    "https://example.test/maps", "a//b", "a/../b", "a/./b", "a/", "a/%2e%2E/b", "a/%252e%252e",
    "a%2fb", "a/%5Celsewhere", "a/%00", "a／b", "ｓｙｓｔｅｍｓ/kit", "Systems/kit", "worlds/kit",
    "MODULES/kit", "Config", "Logs/a", "Backups/a", "Data/media", "storage/system", "icons/svg", "canvas/a",
    "a/CON.png", "a/ bad", "a/hidden\u0000"]) {
    expect(validDirectories(use("data", path)), path).toBe(false);
  }
  expect(validDirectories(use("data", "media/maps", {bucket: "bucket-cos"}))).toBe(false);
  expect(validDirectories(use("s3", "media/maps", {bucket: "stale-bucket"}))).toBe(false);
  expect(validDirectories(use("s3", "media/maps", {bucket: "bucket-cos", secret: "not allowed"}))).toBe(false);
  expect(validDirectories({maps: {source: "data", path: "media/maps"}})).toBe(false);
  const configured = use("s3", "media/maps", {bucket: "bucket-cos"});
  game.data.files.s3.buckets = [];
  expect(validDirectories(configured)).toBe(false);
  game.data.files.s3.buckets = null;
  expect(validDirectories(use("s3", "media/maps", {bucket: "stale-bucket"}))).toBe(true);
});

it("uses the native root listing for a lazy bucket list, but never overrides an explicit empty list",async()=>{
  const {Picker}=host();
  Picker.S3_BUCKETS=null;
  game.data.files.s3.buckets=null;
  Picker.browse.mockResolvedValueOnce({dirs:["example-bucket","invalid/bucket"]});
  await discoverBuckets();
  expect(hostBuckets()).toEqual(["example-bucket"]);
  game.data.files.s3.buckets=[];
  await discoverBuckets();
  expect(hostBuckets()).toEqual([]);
  expect(Picker.browse).toHaveBeenCalledExactlyOnceWith("s3","");
});

it("registers a world Object setting and blocks a non-GM invoking the menu directly", async () => {
  const {settings, user, renderDialog} = host();
  initDirectories();
  expect(settings.register).toHaveBeenCalledExactlyOnceWith("pf1-reborn", "mediaDirectories", expect.objectContaining({
    scope: "world", config: false, type: Object, default: defaultDirectories()
  }));
  const [scope, key, menu] = settings.registerMenu.mock.calls[0];
  expect([scope, key, menu.restricted]).toEqual(["pf1-reborn", "mediaDirectoriesMenu", true]);
  const entry = new menu.type();
  user.isGM = false;
  await entry.render({force: true});
  expect(renderDialog).not.toHaveBeenCalled();
  user.isGM = true;
  await entry.render({force: true});
  expect(renderDialog).toHaveBeenCalledOnce();
});

it("shares one cold bucket browse on ready and rechecks browse permission after it resolves",async()=>{
  const {Picker,hooks,user}=host();
  user.isGM=false;
  game.data.files.s3.buckets=null;
  Picker.S3_BUCKETS=null;
  let finish;
  Picker.browse.mockImplementationOnce(()=>new Promise(resolve=>{finish=resolve;}));
  initDirectories();hooks.get("ready")();
  const same=discoverBuckets();
  expect(Picker.browse).toHaveBeenCalledTimes(1);
  user.can.mockReturnValue(false);
  finish({dirs:["bucket-cos"]});await same;
  expect(hostBuckets()).toEqual([]);
  user.can.mockReturnValue(true);
  Picker.browse.mockResolvedValueOnce({dirs:["bucket-cos"]});
  await discoverBuckets();
  expect(hostBuckets()).toEqual(["bucket-cos"]);
});
it("points the native portrait picker at the configured S3 bucket and leaves selected artwork alone", async () => {
  const config = defaultDirectories();
  config.actors = {source: "s3", bucket: "bucket-cos", path: "crew/portraits"};
  const {dirs, hooks, opened, Picker,user} = host(config);
  user.isGM=false;
  game.data.files.s3.buckets=null;
  Picker.S3_BUCKETS=null;
  Picker.browse.mockResolvedValueOnce({dirs:["bucket-cos"]});
  dirs.add("s3:bucket-cos:crew");
  dirs.add("s3:bucket-cos:crew/portraits");
  initMediaPicker();
  let click;
  const button = {isConnected: true, addEventListener(_type, listener) { click = listener; },
    setAttribute() {}, ownerDocument: {defaultView: {id: "detached"}}};
  const document = {img: "", constructor: {}, update: vi.fn()};
  hooks.get("renderCreatureSheet")({isEditable: true, document}, {
    querySelector: () => ({querySelector: selector => selector === "img" ? {} : button})
  });
  click();
  await new Promise(resolve => setImmediate(resolve));
  expect(Picker.browse).toHaveBeenCalledWith("s3", "crew", {bucket: "bucket-cos"});
  expect(opened[0].activeSource).toBe("s3");
  expect(opened[0].sources.s3.bucket).toBe("bucket-cos");
  expect(opened[0].browse).toHaveBeenCalledExactlyOnceWith("crew/portraits", {render: false, bucket: "bucket-cos"});
  expect(opened[0].request).toBe("");
  expect(document.update).not.toHaveBeenCalled();
  document.img = "user-art/other.png";
  click();
  await new Promise(resolve => setImmediate(resolve));
  expect(opened[1].options.current).toBe("user-art/other.png");
  expect(opened[1].browse).toHaveBeenCalledExactlyOnceWith(undefined, {render: false});
});

it("writes new maps to the selected Data directory but still reuses verified legacy deliveries under defaults", async () => {
  const config = defaultDirectories();
  const {dirs, files, Picker} = host(config);
  const old = `pf1-reborn-media/scenes/${digest}/${filename}`;
  dirs.add(`data::${old.slice(0, old.lastIndexOf("/"))}`);
  files.set(old, {source: "data", path: old, bytes: png});
  const manifest = [included("art/map.png")];
  const uses = new Map([["art/map.png", "scenes"]]);
  expect((await restoreMedia(manifest, zip, vi.fn(), uses)).paths.get("art/map.png")).toBe(old);
  expect(Picker.upload).not.toHaveBeenCalled();
  files.clear();
  dirs.delete(`data::${old.slice(0, old.lastIndexOf("/"))}`);
  const restored = await restoreMedia(manifest, zip, vi.fn(), uses);
  expect(restored.issues).toEqual([]);
  expect(restored.paths.get("art/map.png")).toBe(`pf1-media/maps/private/${digest}/${filename}`);
  config.mapsPrivate = {source: "data", path: "cosfs-mount/maps"};
  const mounted = await restoreMedia(manifest, zip, vi.fn(), uses);
  expect(mounted.issues).toEqual([]);
  expect(mounted.paths.get("art/map.png")).toBe(`cosfs-mount/maps/${digest}/${filename}`);
});

it("uploads to the chosen S3 prefix, verifies native readback, and never fetches a look-alike URL", async () => {
  const config = defaultDirectories();
  config.journals = {source: "s3", bucket: "bucket-cos", path: "journal/pictures"};
  const {Picker, fetch} = host(config);
  game.data.files.s3.buckets=null;
  Picker.S3_BUCKETS=null;
  Picker.browse.mockResolvedValueOnce({dirs:["bucket-cos"]});
  const dir = `journal/pictures/${digest}`, url = cloudURL(`${dir}/${filename}`);
  const checkGM = vi.fn();
  const result = await restoreMedia([included("art/page.png")], zip, checkGM);
  expect(result.issues).toEqual([]);
  expect(result.paths.get("art/page.png")).toBe(url);
  expect(Picker.createDirectory).toHaveBeenCalledWith("s3", dir, {bucket: "bucket-cos"});
  expect(checkGM).toHaveBeenCalledTimes(4);
  expect(Picker.upload).toHaveBeenCalledExactlyOnceWith("s3", dir, expect.any(File), {bucket: "bucket-cos"}, {notify: false});
  expect(fetch).toHaveBeenCalledWith(url, expect.objectContaining({method: "GET", credentials: "omit", redirect: "error"}));
  const foreign = url.replace("objects.example.test", "other.example.test");
  Picker.S3_BUCKETS=null;
  Picker.browse.mockResolvedValueOnce({dirs:["bucket-cos"]});
  const collected = await collectMedia([url, foreign], true, async () => true);
  expect(collected.media.map(row => row.included)).toEqual([true, false]);
  expect(fetch.mock.calls.some(([target]) => target === foreign)).toBe(false);

  const destination = host();
  const copied = await restoreMedia([included(url)], zip, vi.fn());
  expect(copied.paths.get(url)).toBe(`pf1-media/journals/${digest}/${filename}`);
  expect(destination.fetch.mock.calls.every(([target]) => !target.startsWith("https:"))).toBe(true);
});

it("does not silently write to Data if a configured S3 bucket is removed", async () => {
  const config = defaultDirectories();
  config.journals = {source: "s3", bucket: "bucket-cos", path: "journal/pictures"};
  const {Picker, fetch} = host(config, []);
  const result = await restoreMedia([included("art/page.png")], zip, vi.fn());
  expect(result.paths.size).toBe(0);
  expect(result.issues.join()).toContain("S3");
  expect(Picker.createDirectory).not.toHaveBeenCalled();
  expect(Picker.upload).not.toHaveBeenCalled();
  expect(fetch).not.toHaveBeenCalled();
});
