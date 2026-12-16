import { readFileSync } from "node:fs";
import Handlebars from "handlebars";
import { afterEach, expect, it, vi } from "vitest";
import { initMediaPicker } from "../src/exchange/picker";

const root = "pf1-reborn-media";
const mystery = "icons/svg/mystery-man.svg";
const bag = "icons/svg/item-bag.svg";
const idle = () => new Promise(resolve => setImmediate(resolve));
afterEach(() => vi.unstubAllGlobals());

function button() {
  const listeners = [];
  return {
    hidden: true, disabled: false, isConnected: true, ownerDocument: {defaultView: {id: "detached"}},
    setAttribute: vi.fn(),
    addEventListener(_type, listener, options) { listeners.push({listener, capture: !!options?.capture}); },
    async click() {
      let stopped = false;
      const event = {preventDefault: vi.fn(), stopImmediatePropagation() { stopped = true; }};
      for (const capture of [true, false]) {
        for (const entry of listeners) {
          if (!stopped && capture === entry.capture) entry.listener(event);
        }
      }
      await idle();
      return stopped;
    }
  };
}

function field(name, value = "", {type = "imagevideo", noupload = false} = {}) {
  const browse = button();
  const nativeClick = vi.fn();
  browse.addEventListener("click", nativeClick); // The host handler is already attached at render time.
  const changed = vi.fn();
  return {
    name, button: browse, nativeClick, type, noupload, isConnected: true, changed,
    get value() { return value; },
    set value(path) { value = path; changed(path); }
  };
}

function host({gm = true, browse = true, upload = true, lang = "en", dirs = [], browseTarget} = {}) {
  const directories = new Set(dirs);
  const opened = [];
  const hooks = new Map();
  const user = {isGM: gm, can: vi.fn(permission => permission === "FILES_BROWSE" ? browse : upload)};
  class Picker {
    constructor(options) { this.options = options; this.request = options.current; opened.push(this); }
    browse = vi.fn(browseTarget ?? (async () => this));
    render = vi.fn(async () => this);
    static browse = vi.fn(async (_source, parent) => ({
      dirs: [...directories].filter(path => path.startsWith(parent ? `${parent}/` : "") &&
        path.split("/").length === (parent ? 2 : 1))
    }));
    static createDirectory = vi.fn(async (_source, dir) => {
      if (directories.has(dir)) throw new Error("already exists");
      directories.add(dir);
    });
  }
  const sheets = Object.fromEntries([
    "PrototypeTokenConfig", "TokenConfig", "SceneConfig", "LevelConfig", "PlaylistSoundConfig", "AmbientSoundConfig"
  ].map(name => [name, class {}]));
  sheets.journal = {JournalEntryPageImageSheet: class {}, JournalEntryPageVideoSheet: class {}};
  vi.stubGlobal("foundry", {applications: {apps: {FilePicker: {implementation: Picker}}, sheets}});
  vi.stubGlobal("Hooks", {on: (name, callback) => hooks.set(name, callback)});
  vi.stubGlobal("game", {user, i18n: {lang}});
  vi.stubGlobal("ui", {notifications: {warn: vi.fn()}});
  initMediaPicker();

  function core(name, fields, app) {
    const Sheet = sheets[name] ?? sheets.journal[name];
    hooks.get(`render${name}`)(app ?? new Sheet(), {querySelectorAll: selector =>
      fields.filter(control => selector === `file-picker[name="${control.name}"]`)});
  }
  function art(name, category, doc, {editable = true, hasButton = true} = {}) {
    const browse = button();
    const img = {src: doc.img};
    const art = {querySelector: selector => selector === "img" ? img : hasButton ? browse : null};
    hooks.get(`render${name}`)({document: doc, isEditable: editable}, {querySelector: selector =>
      selector === `[data-reborn-media="${category}"]` ? art : null});
    return {browse, img};
  }
  return {Picker, directories, opened, hooks, user, sheets, core, art};
}

function artDoc(img, defaultImg) {
  return {
    img, _source: {}, constructor: {getDefaultArtwork: () => ({img: defaultImg})},
    update: vi.fn(async function({img}) { this.img = img; return this; })
  };
}

it("lazily opens the PC/NPC portrait directory and writes only the selected image", async () => {
  const {art, Picker, opened} = host({lang: "zh-CN"});
  const doc = artDoc(`/${mystery}`);
  const {browse, img} = art("CreatureSheet", "actors", doc);
  expect(browse.hidden).toBe(false);
  expect(browse.setAttribute).toHaveBeenCalledWith("aria-label", "选择角色立绘");
  expect(Picker.browse).not.toHaveBeenCalled();
  expect(Picker.createDirectory).not.toHaveBeenCalled();

  await browse.click();
  expect(Picker.createDirectory.mock.calls).toEqual([["data", root], ["data", `${root}/actors`]]);
  expect(opened[0].options).toMatchObject({current: "/", type: "image", allowUpload: true});
  expect(opened[0].browse).toHaveBeenCalledWith(`${root}/actors`, {render: false});
  expect(opened[0].request).toBe("");
  expect(opened[0].render).toHaveBeenCalledWith({force: true, window: {windowId: "detached"}});
  expect(doc.update).not.toHaveBeenCalled();
  await opened[0].options.callback(`${root}/actors/portrait.png`);
  expect(doc.update).toHaveBeenCalledExactlyOnceWith({img: `${root}/actors/portrait.png`}, {render: false});
  expect(img.src).toBe(`${root}/actors/portrait.png`);

  await browse.click();
  expect(opened[1].options.current).toBe(`${root}/actors/portrait.png`);
  expect(Picker.createDirectory).toHaveBeenCalledTimes(2);
});

it("routes gear and spell/skill sheets to items only for default art, never changing a custom current path", async () => {
  const {art, Picker, opened} = host({gm: false, dirs: [root, `${root}/items`]});
  for (const [hook, img, defaultImg] of [
    ["GearSheet", bag], ["SpellSheet", "  "], ["SpellSheet", "systems/reborn/default.png", "systems/reborn/default.png"]
  ]) {
    const {browse} = art(hook, "items", artDoc(img, defaultImg));
    expect(browse.setAttribute).toHaveBeenCalledWith("aria-label", "Choose item icon");
    await browse.click();
    expect(opened.at(-1).browse).toHaveBeenCalledWith(`${root}/items`, {render: false});
  }
  Picker.browse.mockClear();
  for (const current of ["https://cdn.invalid/mystery-man.svg", "modules/pack/icons/custom.svg", "art/item-bag.svg"]) {
    const doc = artDoc(current);
    const {browse} = art("SpellSheet", "items", doc);
    await browse.click();
    expect(opened.at(-1).options.current).toBe(current);
    expect(opened.at(-1).request).toBe(current);
    expect(doc.update).not.toHaveBeenCalled();
  }
  expect(Picker.browse).not.toHaveBeenCalled();
  expect(Picker.createDirectory).not.toHaveBeenCalled();
});

it("does not offer browsing without permission or save to read-only or stale sheets", async () => {
  const {art, opened, Picker, user} = host({browse: false});
  const doc = artDoc(null);
  const denied = art("CreatureSheet", "actors", doc);
  expect(denied.browse.hidden).toBe(true);
  await denied.browse.click();
  expect(Picker.browse).not.toHaveBeenCalled();
  user.can.mockReturnValue(true);
  const readonly = art("CreatureSheet", "actors", doc, {editable: false});
  expect(readonly.browse.hidden).toBe(true);
  await readonly.browse.click();
  expect(opened).toHaveLength(0);

  const live = art("CreatureSheet", "actors", doc);
  await live.browse.click();
  live.browse.isConnected = false;
  await opened[0].options.callback("portrait.png");
  expect(doc.update).not.toHaveBeenCalled();
});

it("keeps the existing image when normal document guards reject a change", async () => {
  const {art, opened} = host();
  const doc = artDoc("art/original.png");
  doc.update.mockResolvedValue(undefined);
  const {browse, img} = art("CreatureSheet", "actors", doc);
  await browse.click();
  await opened[0].options.callback("art/rejected.png");
  expect(img.src).toBe("art/original.png");
  expect(ui.notifications.warn).toHaveBeenCalledExactlyOnceWith("Could not save the image.");
});

it.each([
  ["PrototypeTokenConfig", "texture.src", "tokens", mystery],
  ["PrototypeTokenConfig", "ring.subject.texture", "tokens"],
  ["TokenConfig", "texture.src", "tokens"],
  ["SceneConfig", "background.src", "scenes"],
  ["SceneConfig", "fog.overlay", "scenes"],
  ["LevelConfig", "background.src", "scenes"],
  ["LevelConfig", "foreground.src", "scenes"],
  ["LevelConfig", "fog.src", "scenes"],
  ["JournalEntryPageImageSheet", "src", "journals"],
  ["JournalEntryPageVideoSheet", "src", "journals"],
  ["PlaylistSoundConfig", "path", "audio"],
  ["AmbientSoundConfig", "path", "audio"]
])("redirects only the native %s %s default and changes the native field on selection", async (name, key, category, value) => {
  const {core, Picker, opened} = host({gm: false, dirs: [root, `${root}/${category}`]});
  const control = field(key, value, {type: category === "audio" ? "audio" : "imagevideo"});
  core(name, [control]);
  core(name, [control]); // Foundry may re-render only one part; other controls keep their listeners.
  expect(await control.button.click()).toBe(true);
  expect(control.nativeClick).not.toHaveBeenCalled();
  expect(opened).toHaveLength(1);
  expect(control.picker).toBe(opened[0]);
  expect(control.picker.options.type).toBe(control.type);
  expect(control.picker.browse).toHaveBeenCalledWith(`${root}/${category}`, {render: false});
  expect(control.picker.request).toBe("");
  expect(control.changed).not.toHaveBeenCalled();
  control.picker.options.callback("custom/example.ext");
  expect(control.changed).toHaveBeenCalledExactlyOnceWith("custom/example.ext");
  expect(await control.button.click()).toBe(false);
  expect(control.nativeClick).toHaveBeenCalledOnce();
  expect(opened).toHaveLength(1);
  expect(Picker.createDirectory).not.toHaveBeenCalled();
});

it("leaves unlisted fields, inherited module sheets, and disabled native controls alone", async () => {
  const {core, sheets, Picker, opened} = host();
  const background = field("background.src", "https://cdn.invalid/custom-map.webp");
  const unrelated = field("flags.module.image");
  const disabled = field("fog.overlay");
  disabled.button.disabled = true;
  core("SceneConfig", [background, unrelated, disabled]);
  class ModuleScene extends sheets.SceneConfig {}
  const moduleField = field("background.src");
  core("SceneConfig", [moduleField], new ModuleScene());
  for (const control of [background, unrelated, disabled, moduleField]) expect(await control.button.click()).toBe(false);
  expect(opened).toHaveLength(0);
  expect(Picker.browse).not.toHaveBeenCalled();
});

it("falls back to known parents when a player, GM without upload, or no-upload field cannot create", async () => {
  for (const [permissions, noupload, dirs, expected] of [
    [{gm: false, upload: true}, false, [root], root],
    [{gm: false, upload: true}, false, [], undefined],
    [{gm: true, upload: false}, false, [root], root],
    [{gm: true, upload: true}, true, [root], root]
  ]) {
    const {core, Picker, opened} = host({...permissions, dirs});
    const control = field("background.src", "", {noupload});
    core("SceneConfig", [control]);
    await control.button.click();
    expect(opened[0].options.allowUpload).toBe(!noupload);
    expect(opened[0].browse).toHaveBeenCalledWith(expected, {render: false});
    expect(Picker.createDirectory).not.toHaveBeenCalled();
    expect(control.value).toBe("");
  }
});

it.each([false,true])("falls back if a listed directory cannot be opened (fallback fails: %s)",async fails=>{
  const {core,opened,Picker}=host({gm:false,dirs:[root,`${root}/scenes`],browseTarget:async function(target){
    if(target) {this.request="stale";throw new Error("folder unavailable");}
    if(fails) throw new Error("root unavailable");
  }});
  const control=field("background.src");
  core("SceneConfig",[control]);
  expect(await control.button.click()).toBe(true);
  expect(opened[0].browse.mock.calls).toEqual([[`${root}/scenes`,{render:false}],[undefined,{render:false}]]);
  expect(opened[0].request).toBe("");
  expect(opened[0].render).toHaveBeenCalledTimes(fails?0:1);
  expect(ui.notifications.warn).toHaveBeenCalledTimes(fails?1:0);
  expect(Picker.createDirectory).not.toHaveBeenCalled();
  expect(control.changed).not.toHaveBeenCalled();
});

it("coalesces concurrent GM creations and rechecks after an external creation race", async () => {
  const {core, Picker, directories, opened} = host();
  Picker.createDirectory.mockImplementation(async (_source, target) => {
    directories.add(target);
    if (target === `${root}/scenes`) throw new Error("created by another client");
  });
  const fields = [field("background.src"), field("fog.overlay")];
  core("SceneConfig", fields);
  await Promise.all(fields.map(control => control.button.click()));
  expect(opened.map(picker => picker.browse.mock.calls[0][0])).toEqual([`${root}/scenes`, `${root}/scenes`]);
  expect(Picker.createDirectory.mock.calls).toEqual([["data", root], ["data", `${root}/scenes`]]);
});

it("falls back after a denied directory write and can retry on a later click", async () => {
  const {core, Picker, opened} = host({dirs: [root]});
  const control = field("background.src");
  Picker.createDirectory.mockRejectedValueOnce(new Error("denied"));
  core("SceneConfig", [control]);
  await control.button.click();
  expect(opened[0].browse).toHaveBeenCalledWith(root, {render: false});
  await control.button.click();
  expect(opened[1].browse).toHaveBeenCalledWith(`${root}/scenes`, {render: false});
  expect(control.changed).not.toHaveBeenCalled();
});

it("supplies portrait and icon markup for custom sheet types without adding form fields", () => {
  const hbs = Handlebars.create();
  hbs.registerHelper("eq", (a, b) => a === b);
  hbs.registerHelper("localize", key => key);
  hbs.registerHelper("checked", () => "");
  hbs.registerHelper("concat", (a, b) => a + b);
  for (const [template, types, category] of [
    ["actor", ["character", "npc"], "actors"],
    ["item", ["gear"], "items"],
    ["spell", ["spell", "feat", "buff", "race", "class", "trait", "skill"], "items"]
  ]) {
    const render = hbs.compile(readFileSync(new URL(`../public/templates/${template}.hbs`, import.meta.url), "utf8"));
    for (const type of types) {
      const document = {type, name: "A & B", img: "icons/cover.png"};
      const html = render({document, editable: true});
      expect(html).toContain(`data-reborn-media="${category}"`);
      expect(html).toMatch(/<button type="button" [^>]*data-reborn-media-browse/);
      expect(html).toContain('alt="A &amp; B"');
      expect(html.includes('src="icons/cover.png"')).toBe(type !== "npc");
      expect(html).not.toContain('name="img"');
      expect(render({document, editable: false})).not.toContain("data-reborn-media-browse");
    }
  }
});
