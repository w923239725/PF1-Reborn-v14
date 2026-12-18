import { afterEach, expect, it, vi } from "vitest";
import { canAutoTrack, changedFields, scaleValue, shortcutBlocked } from "../src/ux/policy";
import { glossaryEntry } from "../src/ux/glossary";
import { initKeys, resetKeys } from "../src/ux/keys";
import { initPreferences } from "../src/ux/settings";
import { guardStoryDrafts, initDraftGuards } from "../src/ux/drafts";
import { bindQuickSearch } from "../src/content/quick-key";

vi.mock("../src/hud/turn", () => ({
  endCurrentTurn: () => false,
  openCurrentCard: () => false
}));

afterEach(() => vi.unstubAllGlobals());

it("only enables a fresh unconfigured encounter for the designated full GM", () => {
  const fresh = {enabled: true, designated: true, active: true, started: true,
    initialRound: true, tracker: undefined, ready: true};
  expect(canAutoTrack(fresh)).toBe(true);
  for (const tracker of [false, null, "existing-tracker"])
    expect(canAutoTrack({...fresh, tracker})).toBe(false);
  for (const key of ["enabled", "designated", "active", "started", "initialRound", "ready"])
    expect(canAutoTrack({...fresh, [key]: false})).toBe(false);
});

it("registers opt-in client effects and default-on tracker at the correct settings scope", () => {
  const rows = new Map(), listeners = new Map(), applied = new Map();
  vi.stubGlobal("game", {i18n: {lang: "en"}, settings: {
    register: (_, key, config) => rows.set(key, config), get: (_, key) => rows.get(key).default
  }});
  vi.stubGlobal("Hooks", {on: (event, listener) => listeners.set(event, listener)});
  vi.stubGlobal("foundry", {applications: {}});
  vi.stubGlobal("document", {documentElement: {
    style: {setProperty: (key, value) => applied.set(key, value)},
    toggleAttribute: (key, value) => applied.set(key, value)
  }});
  initPreferences();
  listeners.get("ready")();
  expect(rows.get("autoTracker")).toMatchObject({scope: "world", type: Boolean, default: true});
  expect(rows.get("uiScale")).toMatchObject({scope: "client", type: String, default: "100"});
  expect(applied.get("--reborn-ui-scale")).toBe("1");
  expect(applied.get("data-reborn-high-contrast")).toBe(false);
  expect(applied.get("data-reborn-glossary")).toBe(true);
  const scale = rows.get("uiScale");
  scale.default = "130";
  scale.onChange();
  expect(applied.get("--reborn-ui-scale")).toBe("1.3");
  expect(["90", "100", "115", "130", "130%", 1.3].map(scaleValue)).toEqual([0.9, 1, 1.15, 1.3, 1, 1]);
});

it("routes Alt+B to Quartermaster and Ctrl+Space to search only outside editing and IME", () => {
  const bindings = new Map(), party = vi.fn(), lock = vi.fn(), search = vi.fn();
  vi.stubGlobal("game", {ready: true, i18n: {lang: "en"}, keybindings: {
    register: (_, id, config) => bindings.set(id, config)
  }});
  const doc={activeElement: null};
  vi.stubGlobal("document", doc);
  bindQuickSearch(search);
  initKeys({openParty: party, toggleBarsLock: lock});
  expect(bindings.size).toBe(5);
  const library = bindings.get("publicLibrary"), reserved = bindings.get("reservedSearch");
  expect(library.editable).toEqual([{key: "KeyB", modifiers: ["Alt"]}]);
  expect(library.onDown({event: {}})).toBe(true);
  expect(party).toHaveBeenCalledOnce();
  expect(library.onDown({event: {isComposing: true}})).toBe(false);
  expect(library.onDown({event: {keyCode: 229}})).toBe(false);
  expect(reserved.editable).toEqual([{key:"Space",modifiers:["Control"]}]);
  expect(reserved.onDown({event:{code:"Space",ctrlKey:true}})).toBe(true);
  for (const event of [{isComposing:true},{keyCode:229},{key:"Process"}])
    expect(reserved.onDown({event})).toBe(false);
  const edit={closest:()=>({})};
  doc.activeElement={shadowRoot:{activeElement:edit}};
  expect(reserved.onDown({event:{code:"Space",ctrlKey:true}})).toBe(false);
  doc.activeElement=null;
  expect(reserved.onDown({event:{target:edit}})).toBe(false);
  expect(search).toHaveBeenCalledOnce();
  expect(party).toHaveBeenCalledOnce();
});
it("resets only changed hotkeys when Foundry reports normalized modifiers", async () => {
  const bindings = new Map(), set = vi.fn();
  vi.stubGlobal("game", {i18n: {lang:"en"}, keybindings: {
    register: (_, id, config) => bindings.set(id, config.editable.map(b=>({...b,modifiers:[id==="reservedSearch"?"Control":"Alt"]}))),
    get: (_, id) => bindings.get(id), set
  }});
  initKeys({openParty:vi.fn(),toggleBarsLock:vi.fn()});
  bindings.set("endCurrentTurn",[]);
  await resetKeys();
  expect(set).toHaveBeenCalledExactlyOnceWith("pf1-reborn","endCurrentTurn",[{key:"KeyE",modifiers:["Alt"]}]);
});

it("ignores shadow-contained typing targets and does not block canvas shortcuts", () => {
  const edit = {closest: () => ({})}, canvas = {closest: () => null};
  expect(shortcutBlocked({composedPath: () => [edit]}, canvas)).toBe(true);
  expect(shortcutBlocked({key: "Process"}, canvas)).toBe(true);
  expect(shortcutBlocked({repeat: true}, canvas)).toBe(true);
  expect(shortcutBlocked({composedPath: () => [canvas]}, canvas)).toBe(false);
});

it("explains whole core labels across locales without matching untrusted prose fragments", () => {
  expect(glossaryEntry(" 措手不及 AC： ")).toEqual(glossaryEntry("Flat-footed AC"));
  expect(glossaryEntry("Spell Resistance")[1]).toMatch(/caster level check/i);
  for (const label of ["BAB","CMB","CMD","ACP","DR","SR","CL","DC","FCB","WBL"]) {
    expect(glossaryEntry(label),label).toEqual([expect.any(String),expect.any(String)]);
  }
  expect(glossaryEntry("An unrelated AC reference")).toBeUndefined();
});

it("distinguishes saved or reverted controls from a conflicting form field", () => {
  const baseline = new Map([["name", "original"], ["system.hp.value", "10"]]);
  const local = new Map([["name", "draft"], ["system.hp.value", "10"]]);
  const remote = new Map([["name", "original"], ["system.hp.value", "3"], ["system.speed", "20"]]);
  expect(changedFields(baseline, local)).toEqual(["name"]);
  expect(changedFields(baseline, remote, baseline.keys())).toEqual(["system.hp.value"]);
  expect(changedFields(baseline, remote, ["name"])).toEqual([]);
  expect(changedFields(baseline, new Map(baseline))).toEqual([]);
});

function nativeForm() {
  const listeners = new Map(), confirm = vi.fn(async () => false);
  const name = {name: "name", type: "text", value: "Original", matches: () => false};
  const hp = {name: "system.hp.value", type: "number", value: "10", matches: () => false};
  const tags = () => ({append() {}, addEventListener() {}, setAttribute() {}});
  const root = {
    isConnected: true, matches: () => true, closest: () => ({}), contains: () => true, querySelectorAll: () => [name, hp],
    querySelector: () => undefined, ownerDocument: {createElement: tags}, prepend: vi.fn()
  };
  const data = {name: "Original", system: {hp: {value: 10}}};
  const actor = {id: "actor", type: "character", isOwner: true, system: data.system, toObject: () => data};
  const submit = vi.fn(async () => {
    data.name = name.value;
    return {updated: actor};
  });
  const draw = vi.fn(async () => undefined), close = vi.fn(async () => undefined);
  const app = {actor, render: draw, close, _processSubmitData: submit};
  vi.stubGlobal("Hooks", {on: (event, listener) => listeners.set(event, listener)});
  vi.stubGlobal("game", {i18n: {lang: "en"}});
  vi.stubGlobal("foundry", {applications: {api: {DialogV2: {confirm}}}});
  initDraftGuards();
  listeners.get("renderCreatureSheet")(app, root);
  return {app, name, hp, data, root, confirm, submit, draw, close};
}

it("preserves note drafts across tab changes and uses just one prompt with the native form",async()=>{
  const {app,confirm,close}=nativeForm();
  let dirty=true;
  guardStoryDrafts(app,()=>dirty);
  guardStoryDrafts(app,()=>dirty);
  confirm.mockResolvedValueOnce(false);
  await app.close();
  expect(confirm).toHaveBeenCalledTimes(1);
  expect(close).not.toHaveBeenCalled();
  dirty=false;
  await app.close();
  expect(close).toHaveBeenCalledTimes(1);
});

it("prompts for unsaved close but does not warn after a successful native submit", async () => {
  const {app, name, data, confirm, close, submit} = nativeForm();
  name.value = "Draft";
  await app.close();
  expect(confirm).toHaveBeenCalledOnce();
  expect(close).not.toHaveBeenCalled();
  await app._processSubmitData();
  expect(submit).toHaveBeenCalledOnce();
  expect(data.name).toBe("Draft");
  await app.close();
  expect(confirm).toHaveBeenCalledOnce();
  expect(close).toHaveBeenCalledOnce();
});

it("keeps a dirty sheet open and refuses a stale full-form submit after a remote change", async () => {
  const {app, name, data, root, draw, submit} = nativeForm();
  name.value = "Draft";
  data.system.hp.value = 3;
  await app.render();
  await app._processSubmitData();
  expect(name.value).toBe("Draft");
  expect(root.prepend).toHaveBeenCalled();
  expect(draw).not.toHaveBeenCalled();
  expect(submit).not.toHaveBeenCalled();
  expect(data.system.hp.value).toBe(3);
});
it("does not overwrite a remote update after reverting all local edits",async()=>{
  const {app,name,data,submit,root}=nativeForm();
  name.value="Editing";data.system.hp.value=4;
  await app.render();name.value="Original";
  await app._processSubmitData();
  expect(submit).not.toHaveBeenCalled();
  expect(root.prepend).toHaveBeenCalled();
});
it.each([null,undefined])("accepts clearing an optional number saved as %s without consuming later typing",async empty=>{
  const {app,hp,name,data,submit,root}=nativeForm();
  hp.value="";
  submit.mockImplementationOnce(async()=>{data.system.hp.value=empty});
  const saving=app._processSubmitData();
  name.value="Next draft";await saving;
  expect(root.prepend).not.toHaveBeenCalled();
  await app._processSubmitData();
  expect(data.name).toBe("Next draft");
});
it("uses the live document when native v14 returns void, without accepting an unpersisted edit",async()=>{
  const {app,name,data,submit,root,confirm}=nativeForm();
  submit.mockImplementationOnce(async()=>{data.name=name.value;});
  name.value="Saved";
  const first=app._processSubmitData();
  name.value="Later";await first;
  expect(root.prepend).not.toHaveBeenCalled();
  submit.mockImplementationOnce(async()=>{});
  await app._processSubmitData();
  await app.close();
  expect(confirm).toHaveBeenCalledOnce();
  await app._processSubmitData();
  expect(data.name).toBe("Later");
});
it.each([false,true])("advances only saved fields while editing during save, remote change=%s",async remote=>{
  const {app,name,data,submit,root,confirm}=nativeForm();
  name.value="Submitted";
  const first=app._processSubmitData();
  name.value="Original";
  if(remote)data.system.hp.value=7;
  await first;
  expect(name.value).toBe("Original");
  expect(data.name).toBe("Submitted");
  await app.close();
  expect(confirm).toHaveBeenCalledOnce();
  await app._processSubmitData();
  expect(submit).toHaveBeenCalledTimes(remote?1:2);
  expect(root.prepend.mock.calls.length>0).toBe(remote);
});
