import { strToU8, unzipSync, zipSync } from "fflate";
import { afterEach, expect, it, vi } from "vitest";
import { actorLocale, embeddedLocale, initActorLocales } from "../src/content/actor-locale";
import { actorLocaleKey, validLocales } from "../src/content/locale";
import { turnWrite } from "../src/lab/turn";
import { exportLocales, prepareActorLocales, previewLocales, readLocaleFile, translate } from "../src/content/translator";

const collection = "creatures.bestiary";
const actorKey = (id, item) => actorLocaleKey(collection, id, item);
const source = (entries, metadata = {}, path = "input.json") => ({ path, value: { ...metadata, entries } });

function setup() {
  const allowed = () => true;
  const actor = (id, name) => ({ id, name, pack: collection, type: "npc", system: {}, prototypeToken: {},
    visible: true, testUserPermission: allowed, items: null });
  const wolf = actor("wolf", "Dire Wolf");
  const add = (id, name, system = {}) => ({ id, name, system, parent: wolf, visible: true, testUserPermission: allowed });
  const bite = add("bite", "Bite");
  const otherBite = add("other", "Bite");
  const secret = add("hidden", "Sword of Secrets", { identified: false });
  const howl = add("howl", "Howl");
  wolf.items = new Map([bite, otherBite, secret, howl].map(item => [item.id, item]));
  wolf.items[Symbol.iterator] = wolf.items.values;
  const bear = actor("bear", "Grizzly Bear");
  bear.items = new Map();
  const docs = new Map([[wolf.id, wolf], [bear.id, bear]]);
  const pack = { collection, visible: true, documentName: "Actor", ownership:{PLAYER:"OBSERVER"}, testUserPermission: allowed,
    getDocument: vi.fn(async id => docs.get(id)),
    getIndex: vi.fn(async () => [...docs.values()].map(({ id, name }) => ({ _id: id, name }))) };
  const packs = new Map([[collection, pack]]);
  packs[Symbol.iterator] = packs.values;
  const user = { id: "gm", isGM: true, active: true };
  const state = { locales: {}, translations: {}, contentLanguage: "cn", labGM: user.id };
  const set = vi.fn(async (_scope, key, value) => { state[key] = value; });
  const dialogs = { input: vi.fn(), confirm: vi.fn() };
  vi.stubGlobal("game", { packs, user, users: new Map([[user.id, user]]), socket: { connected: true },
    i18n: { lang: "en" }, settings: { get: (_scope, key) => state[key], set } });
  vi.stubGlobal("foundry", { applications: { api: { DialogV2: dialogs } },
    utils: { escapeHTML: str => str.replaceAll("&", "&amp;").replaceAll("<", "&lt;").replaceAll('"', "&quot;") } });
  const notifications = { info: vi.fn(), error: vi.fn() };
  vi.stubGlobal("ui", { notifications });
  return { pack, packs, state, set, dialogs, user, wolf, bite, secret, howl, bear, notifications };
}

async function preview(sources, value = {}, pick) {
  const actors = await prepareActorLocales(sources, value, "cn", pick);
  return previewLocales(sources, value, "cn", [], [], undefined, actors);
}

afterEach(() => vi.unstubAllGlobals());

it("P16BR3 skips one unreadable document without losing its rows or blocking the next cleanup",async()=>{
  const {state,pack,bear}=setup();
  const hooks=new Map();
  vi.stubGlobal("Hooks",{on:(key,fn)=>hooks.set(key,fn)});
  initActorLocales();
  const retained={[actorKey("wolf")]:{name:"Wolf"},[actorKey("wolf","howl")]:{name:"Howl"}};
  state.locales={cn:{...retained,[actorKey("bear")]:{name:"Bear"}}};
  bear.system.secret=true;
  pack.getDocument.mockImplementation(async id=>{
    if(id==="wolf")throw Error("Read failed");
    return bear;
  });
  const warn=vi.spyOn(console,"warn").mockImplementation(()=>{});
  try {
    hooks.get("ready")();
    await vi.waitFor(()=>expect(state.locales).toEqual({cn:retained}));
    expect(pack.getDocument.mock.calls.map(([id])=>id)).toEqual(["wolf","bear"]);
    expect(warn).toHaveBeenCalledOnce();
  } finally {warn.mockRestore();}
});

it("P16BR3 backs off on a busy writer, stops after eight conflicts and resumes on a new event",async()=>{
  const {state,pack,wolf,bear,set}=setup();
  const hooks=new Map();
  vi.stubGlobal("Hooks",{on:(key,fn)=>hooks.set(key,fn)});
  initActorLocales();
  state.locales={cn:{[actorKey("wolf")]:{name:"Wolf"}}};
  wolf.system.secret=true;
  vi.useFakeTimers();
  const warn=vi.spyOn(console,"warn").mockImplementation(()=>{});
  try {
    await turnWrite(async()=>{
      hooks.get("ready")();
      await vi.advanceTimersByTimeAsync(0);
      let reads=1;
      for(const wait of [50,100,200,400,800,1600,3200]) {
        hooks.get("updateActor")(wolf);
        hooks.get("updateActor")(bear);
        expect(vi.getTimerCount()).toBe(1);
        await vi.advanceTimersByTimeAsync(wait-1);
        expect(pack.getDocument).toHaveBeenCalledTimes(reads);
        await vi.advanceTimersByTimeAsync(1);
        expect(pack.getDocument).toHaveBeenCalledTimes(++reads);
      }
      expect(warn).toHaveBeenCalledOnce();
      expect(vi.getTimerCount()).toBe(0);
      await vi.advanceTimersByTimeAsync(60000);
      expect(pack.getDocument).toHaveBeenCalledTimes(8);
      expect(set).not.toHaveBeenCalled();
      hooks.get("updateActor")(bear);
      await vi.advanceTimersByTimeAsync(0);
      expect(vi.getTimerCount()).toBe(1);
    });
    await vi.advanceTimersByTimeAsync(50);
    expect(state.locales).toEqual({});
    expect(vi.getTimerCount()).toBe(0);
    expect(warn).toHaveBeenCalledOnce();
  } finally {warn.mockRestore();vi.useRealTimers();}
});

it.each(["private","trusted","secret","item"])("P16BR1 purges stored %s translations in preview and on cold start",async mode=>{
  const {state,pack,wolf,howl,set}=setup();
  const actor=actorKey("wolf"),item=actorKey("wolf","howl");
  state.locales={cn:{[actor]:{name:"Wolf"},[item]:{name:"Howl"},haste:{name:"Fast"}}};
  if(mode==="private")pack.ownership.PLAYER="NONE";
  if(mode==="trusted")pack.ownership.TRUSTED="LIMITED";
  if(mode==="secret")wolf.system.secret=true;
  if(mode==="item")howl.testUserPermission=()=>false;
  const expected={cn:{...(mode==="item"&&{[actor]:{name:"Wolf"}}),haste:{name:"Fast"}}};
  expect((await preview([],state.locales)).next).toEqual(expected);
  const hooks=new Map();
  vi.stubGlobal("Hooks",{on:(key,fn)=>hooks.set(key,fn)});
  initActorLocales();hooks.get("ready")();
  await vi.waitFor(()=>expect(set).toHaveBeenCalledWith("pf1-reborn","locales",expected));
});
it.each(["createUser","updateUser"])("P16BR1 rechecks current users on %s and removes stale embedded text",async hook=>{
  const {state,howl,set}=setup();
  state.locales={cn:{[actorKey("wolf","howl")]:{name:"Howl"}}};
  howl.testUserPermission=u=>u.isGM;
  const hooks=new Map();
  vi.stubGlobal("Hooks",{on:(key,fn)=>hooks.set(key,fn)});
  initActorLocales();
  game.users.set("p",{id:"p",isGM:false});
  hooks.get(hook)();
  await vi.waitFor(()=>expect(set).toHaveBeenCalledWith("pf1-reborn","locales",{}));
});

it.each(["private","secret","hidden","hazard","masterLink","bond"])("excludes %s Actor data from shared translations even for a GM",async mode=>{
  const {pack,wolf}=setup();
  if(mode==="private")pack.ownership.PLAYER="NONE";
  else if(mode==="hidden")wolf.prototypeToken.hidden=true;
  else if(mode==="hazard")wolf.type="hazard";
  else wolf.system[mode]=true;
  const p=await preview([source({wolf:{name:"Secret NPC",items:{howl:{name:"Secret ability"}}}},{collection})]);
  expect(p.next).toEqual({});
  expect(JSON.stringify(p)).not.toContain("Secret");
});
it.each([false,true])("P16BR2 cleans a batch of secret actors after overlapping writes, external lock=%s",async locked=>{
  const {wolf,bear,state}=setup();
  const hooks=new Map();
  vi.stubGlobal("Hooks",{on:(key,fn)=>hooks.set(key,fn)});
  initActorLocales();
  state.locales={cn:{[actorKey("wolf")]:{name:"A"},[actorKey("wolf","howl")]:{name:"B"},
    [actorKey("bear")]:{name:"C"},haste:{name:"Safe"}}};
  const batch=()=>{
    for(const a of [wolf,bear]){a.system.secret=true;hooks.get("updateActor")(a);}
  };
  if(locked)await turnWrite(async()=>{batch();await new Promise(resolve=>setTimeout(resolve,65));});
  else batch();
  await vi.waitFor(()=>expect(state.locales).toEqual({cn:{haste:{name:"Safe"}}}));
});
it("P16BR2 rechecks existing actor translations even when importing only ordinary items",async()=>{
  const {state,wolf,dialogs,set,notifications}=setup();
  state.locales={cn:{[actorKey("wolf")]:{name:"Old"}}};
  dialogs.input.mockImplementation(async({render})=>{
    const file=new File([JSON.stringify({entries:{haste:{name:"Fast"}}})],"items.json");
    render(null,{element:{querySelector:s=>s==="[name=archive]"?{files:[file],addEventListener:(_,fn)=>fn()}:null}});
    return {language:"cn",actorPack:""};
  });
  dialogs.confirm.mockImplementation(async()=>{wolf.system.secret=true;return true;});
  await translate();
  expect(dialogs.confirm).toHaveBeenCalledOnce();
  expect(set).not.toHaveBeenCalled();
  expect(notifications.error).toHaveBeenCalledWith(expect.stringContaining("preview again"));
});
it("removes a newly secret Actor and its nested translations together",async()=>{
  const {state,wolf,set}=setup();
  const hooks=new Map();
  vi.stubGlobal("Hooks",{on:(hook,fn)=>hooks.set(hook,fn)});
  initActorLocales();
  state.locales={cn:{[actorKey("wolf")]:{name:"A"},[actorKey("wolf","howl")]:{name:"B"},haste:{name:"C"}}};
  wolf.system.secret=true;
  hooks.get("updateActor")(wolf);
  await vi.waitFor(()=>expect(set).toHaveBeenCalledWith("pf1-reborn","locales",{cn:{haste:{name:"C"}}}));
});
it.each(["pf1.items","pf1.weapons-and-armor","pf1.magic-items","pf1.class-abilities"])(
  "routes legacy %s metadata back to the Item importer",async pack=>{
    setup();
    const sources=[source({"gear-backpack":{name:"旅用包"}},{pack})];
    const actors=await prepareActorLocales(sources,{});
    expect(previewLocales(sources,{},"cn",undefined,[],undefined,actors).next.cn?.["gear-backpack"]?.name).toBe("旅用包");
  });

it("detects an Actor pack from JSON or a ZIP filename and resolves IDs and original names within the parent", async () => {
  const { state, bite, howl, wolf } = setup();
  const input = {
    entries: { "Dire Wolf": { name: "<b>恐狼</b>", description: "<p>狼群首领</p> @Macro[bad]",
      items: { howl: { name: "嚎叫", description: "<p>震耳欲聋</p>" }, Bite: { _id: "bite", name: "啮咬" } } } }
  };
  const zip = zipSync({ "locale/cn/translations.json": strToU8(JSON.stringify(input)) });
  const { sources } = await readLocaleFile(`${collection}.zip`, zip);
  const current = { cn: { [actorKey("wolf")]: { displayName: "恐狼首领" } } };
  const result = await preview([...sources, source([{ id: "Grizzly Bear", name: "灰熊",
    items: [] }], {}, `inside/${collection}.json`)], current);
  expect(result.next.cn).toEqual({ [actorKey("wolf")]: { displayName: "恐狼首领", name: "恐狼", description: "狼群首领" },
    [actorKey("wolf", "bite")]: { name: "啮咬" }, [actorKey("wolf", "howl")]: { name: "嚎叫", description: "震耳欲聋" },
    [actorKey("bear")]: { name: "灰熊" } });
  state.locales = result.next;
  expect(actorLocale(collection, wolf.id)).toEqual(result.next.cn[actorKey("wolf")]);
  expect(embeddedLocale(bite)).toEqual({ name: "啮咬" });
  expect(embeddedLocale(howl, "en")).toBeUndefined();
  expect([wolf.name, bite.name, howl.name]).toEqual(["Dire Wolf", "Bite", "Howl"]);
});

it("requires a unique pack and document mapping; an explicit choice cannot override conflicting metadata", async () => {
  const { pack, packs } = setup();
  packs.set("another.bestiary", { ...pack, collection: "another.bestiary" });
  const ambiguous = await preview([source({ "Dire Wolf": { name: "待核对" } }, { type: "Actor", pack: "bestiary" }),
    source([{ id: "wolf", originalName: "Grizzly Bear", name: "冲突",
      items: [{ id: "Bite", name: "歧义" }] }], { collection })]);
  expect(ambiguous.changes).toEqual([]);
  expect(ambiguous.counts.ambiguous).toBe(2);
  const selected = await preview([source({ wolf: { items: [
    { id: "Bite", name: "歧义" }, { originalName: "Howl", description: "长嚎" }
  ] } }), source({ wolf: { name: "错误目标" } }, { pack: "another.bestiary" })], {}, collection);
  expect(selected.next.cn).toEqual({ [actorKey("wolf", "howl")]: { description: "长嚎" } });
  expect(selected.counts.ambiguous).toBe(2);
});

it("does not store or echo secret rows and drops already stored sealed entries from preview and export", async () => {
  const { state, secret, pack } = setup();
  const key = actorKey("wolf", "hidden");
  const current = { cn: { [actorKey("wolf")]: { name: "恐狼" }, [key]: { name: "先前公开的真名" } } };
  const rows = JSON.parse(`{"Dire Wolf":{"items":{"Sword of Secrets":{"name":"秘密真名"},
    "hidden":{"name":"另一个秘密真名"},"__proto__":{"id":"howl","name":"不应保存"},
    "howl":{"description":"<b>嚎叫</b>&amp;lt;script&amp;gt;BAD&amp;lt;/script&amp;gt;\\u202e"}}}}`);
  const p = await preview([source(rows, { pack: collection })], current);
  expect(p.next.cn).toEqual({ [actorKey("wolf")]: { name: "恐狼" }, [actorKey("wolf", "howl")]: { description: "嚎叫" } });
  expect(p.removed).toBe(1);
  expect(JSON.stringify(p)).not.toMatch(/Sword of Secrets|真名|BAD|不应保存/);
  state.locales = current;
  expect(embeddedLocale(secret)).toBeUndefined();
  const archive = exportLocales(current, [], undefined, await prepareActorLocales([], current));
  const data = JSON.parse(new TextDecoder().decode(unzipSync(archive)["locales.json"]));
  expect(data.locales.cn).toEqual({ [actorKey("wolf")]: { name: "恐狼" } });
  expect(await preview((await readLocaleFile("copy.zip", archive)).sources)).toMatchObject({ next: data.locales });
  pack.visible = false;
  expect((await preview((await readLocaleFile("copy.zip", archive)).sources)).changes).toEqual([]);
  expect(actorLocale(collection, "wolf")).toBeUndefined();
  expect(validLocales({ cn: { "actor:creatures.bestiary:wolf:constructor": { name: "no" } } })).toBe(false);
});

it("revalidates a reseal between the designated GM's preview and settings write", async () => {
  const { dialogs, state, set, howl, notifications } = setup();
  dialogs.input.mockImplementation(async ({ render }) => {
    const data = { entries: [{ id: "wolf", items: [{ id: "howl", name: "要保密的译名" }] }] };
    const file = new File([JSON.stringify(data)], "manual.json");
    render(null, { element: { querySelector: selector => selector === "[name=archive]" ?
      { files: [file], addEventListener: (_event, select) => select() } : null } });
    return { language: "cn", actorPack: collection };
  });
  dialogs.confirm.mockImplementation(async ({ content }) => {
    expect(content).toContain("Embedded translation changed");
    expect(content).not.toContain("要保密的译名");
    howl.system.seal = "sealed";
    return true;
  });
  await translate();
  expect(set).not.toHaveBeenCalled();
  expect(notifications.error).toHaveBeenCalledWith(expect.stringContaining("preview again"));
  state.labGM = "other";
  await translate();
  expect(dialogs.input).toHaveBeenCalledTimes(1);
});

it("removes a rendered literal translation as soon as the live embedded item is resealed", async () => {
  const { state, set, user, wolf, howl } = setup();
  const key = actorKey("wolf", "howl");
  state.locales = { cn: { [actorKey("wolf")]: { name: "恐狼" }, [key]: { name: "长嚎", description: "动作说明" } } };
  const hooks = new Map();
  vi.stubGlobal("Hooks", { on: (hook, fn) => hooks.set(hook, fn) });
  const doc = { createElement: () => node() };
  const node = () => ({
    ownerDocument: doc, dataset: {}, style: {}, children: [], isConnected: true, textContent: "",
    get childElementCount() { return this.children.length; },
    prepend(child) { this.children.unshift(child); child.parent = this; },
    append(child) { this.children.push(child); child.parent = this; },
    remove() { this.parent.children = this.parent.children.filter(child => child !== this); }
  });
  const root = node(), card = node();
  root.querySelector = selector => selector.startsWith("[data-actor-locale=") ?
    card.children.find(child => selector === `[data-actor-locale=${child.dataset.actorLocale}]`) : card;
  const show = () => card.children.flatMap(box => box.children.map(child => child.textContent));
  initActorLocales();
  hooks.get("renderCreatureSheet")({ actor: wolf }, root);
  expect(show()).toEqual(["恐狼", "长嚎", "动作说明"]);
  howl.system.identified = false;
  // Every client removes the already-rendered text; only the designated GM purges the setting.
  user.isGM = false;
  hooks.get("updateItem")(howl);
  expect(embeddedLocale(howl)).toBeUndefined();
  expect(show()).toEqual(["恐狼"]);
  expect(set).not.toHaveBeenCalled();
  user.isGM = true;
  hooks.get("updateItem")(howl);
  await vi.waitFor(() => expect(set).toHaveBeenCalledExactlyOnceWith("pf1-reborn", "locales",
    { cn: { [actorKey("wolf")]: { name: "恐狼" } } }));
  root.isConnected = false;
  hooks.get("updateSetting")({ key: "pf1-reborn.locales" });
});

it("P16BR1 localizes native compendium labels and restores them on language and privacy changes", async () => {
  const { pack, state, wolf } = setup();
  state.locales = { cn: { [actorKey(wolf.id)]: { name: "恐狼" } } };
  const hooks = new Map();
  vi.stubGlobal("Hooks", { on: (hook, fn) => hooks.set(hook, fn) });
  const text = { nodeType: 3, textContent: wolf.name, data: wolf.name };
  const row = { dataset: { entryId: wolf.id }, querySelector: selector =>
    selector === ".entry-name a" ? null : { childNodes: [text] } };
  const root = { isConnected: true, querySelectorAll: () => [row], contains: child => child === row };
  const app = { collection: pack };
  initActorLocales();
  hooks.get("renderCompendium")(app, root);
  await vi.waitFor(() => expect(text.data).toBe("恐狼"));
  expect(wolf.name).toBe("Dire Wolf");
  state.contentLanguage = "en";
  hooks.get("updateSetting")({ key: "pf1-reborn.contentLanguage" });
  expect(text.data).toBe("Dire Wolf");
  state.contentLanguage="cn";hooks.get("updateSetting")({key:"pf1-reborn.contentLanguage"});
  await vi.waitFor(()=>expect(text.data).toBe("恐狼"));
  wolf.system.secret=true;hooks.get("updateActor")(wolf);
  expect(text.data).toBe("Dire Wolf");
  hooks.get("closeApplicationV2")(app);
});

it("allows settings-free callers and reads empty locales only once across a large Actor listing", () => {
  const { pack } = setup();
  const settings = game.settings;
  game.settings = undefined;
  expect(actorLocale(collection, "wolf")).toBeUndefined();
  game.settings = settings;
  const get = vi.spyOn(settings, "get");
  const hooks = new Map();
  vi.stubGlobal("Hooks", { on: (hook, fn) => hooks.set(hook, fn) });
  initActorLocales();
  const rows = Array.from({ length: 1_000 }, (_, i) => ({ dataset: { entryId: `npc${i}` } }));
  const app = { collection: pack };
  const root = { isConnected: true, querySelectorAll: () => rows };
  hooks.get("renderCompendium")(app, root);
  for (const row of rows) expect(actorLocale(collection, row.dataset.entryId)).toBeUndefined();
  expect(get.mock.calls.filter(([, key]) => key === "locales")).toHaveLength(1);
  expect(pack.getDocument).not.toHaveBeenCalled();
  hooks.get("closeApplicationV2")(app);
});
