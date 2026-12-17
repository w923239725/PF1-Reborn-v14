import { readFileSync } from "node:fs";
import { compileFunction } from "node:vm";
import ts from "typescript";
import { afterEach, expect, it, vi } from "vitest";
import * as healthWrite from "../src/lab/health-write";
import * as settlement from "../src/lab/settlement";
import * as encounter from "../src/rules/encounter";
import * as loadout from "../src/rules/loadout";
import * as mitigation from "../src/rules/mitigation";
import * as technique from "../src/rules/technique";
import * as drafts from "../src/ux/drafts";

const api = {
  toggleCondition: vi.fn(async (actor, condition) => {
    if (!actor.statuses.delete(condition)) actor.statuses.add(condition);
  }),
  useScheme: vi.fn(), useTechnique: vi.fn(), usesLeft: vi.fn((_actor, item) => item.left),
  workbench: vi.fn(), report: vi.fn(), statuses: vi.fn(() => new Set())
};

// The integration modules need not exist in this isolated UI checkout.
const imports = {
  "../ux/drafts": drafts,
  "../lab/actions": api, "./workbench": api, "../lab/authority": { report: api.report },
  "../lab/battle-state": { pending: c => c.pending, statuses: api.statuses },
  "../lab/health-write": healthWrite, "../lab/settlement": settlement,
  "../lab/turn": { turnWrite: task => task() },
  "../rules/encounter": encounter, "../rules/loadout": loadout,
  "../rules/mitigation": mitigation, "../rules/technique": technique
};
const source = readFileSync(new URL("../src/character/compact.ts", import.meta.url), "utf8");
const { outputText } = ts.transpileModule(source, {
  compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 }
});
const exports = {};
compileFunction(outputText, ["exports", "require"], { filename: "src/character/compact.ts" })(exports, id => {
  if (!Object.hasOwn(imports, id)) throw new Error(`Missing compact test import: ${id}`);
  return imports[id];
});
const { initCompact } = exports;

class Element {
  constructor(tag, ownerDocument) {
    Object.assign(this, { tag, ownerDocument, childNodes: [], dataset: {}, attrs: {}, listeners: {},
      value: "", defaultValue: "", text: "" });
  }
  get textContent() { return this.text + this.childNodes.map(n => n.textContent).join(""); }
  set textContent(text) { this.text = text; }
  get isConnected() { return this.tag === "form" || !!this.parentNode?.isConnected; }
  get valueAsNumber() { return this.value === "" ? NaN : Number(this.value); }
  hasChildNodes() { return !!this.childNodes.length; }
  remove() {
    if (!this.parentNode) return;
    this.parentNode.childNodes.splice(this.parentNode.childNodes.indexOf(this), 1);
    this.parentNode = null;
  }
  append(...nodes) {
    for (const n of nodes) {
      if (n.tag === "#fragment") this.append(...n.childNodes);
      else {
        n.remove();
        n.parentNode = this;
        this.childNodes.push(n);
      }
    }
  }
  prepend(...nodes) {
    const rest = [...this.childNodes];
    this.append(...nodes, ...rest);
  }
  replaceChildren(...nodes) {
    this.childNodes.slice().forEach(n => n.remove());
    this.append(...nodes);
  }
  contains(n) { return n === this || this.childNodes.some(child => child.contains(n)); }
  matches(selector) {
    const [left, right] = selector.split(" > ");
    if (right) return this.matches(right) && !!this.parentNode?.matches(left);
    if (selector.startsWith(".")) return this.className?.split(" ").includes(selector.slice(1));
    const attr = /^\[([\w-]+)(?:="([^"]+)")?\]$/.exec(selector);
    if (attr) {
      const key = attr[1];
      const value = key.startsWith("data-")
        ? this.dataset[key.slice(5).replace(/-([a-z])/g, (_, c) => c.toUpperCase())]
        : this[key];
      return attr[2] == null ? value != null : value === attr[2];
    }
    return this.tag === selector;
  }
  querySelector(selector) {
    for (const child of this.childNodes) {
      if (child.matches(selector)) return child;
      const hit = child.querySelector(selector);
      if (hit) return hit;
    }
    }
    querySelectorAll(selector) {
      if(!selector.startsWith("input[name]"))return [];
      return this.childNodes.flatMap(n=>[...(n.tag==="input"&&n.name?[n]:[]),...n.querySelectorAll(selector)]);
    }
  closest(selector) { return this.matches(selector) ? this : this.parentNode?.closest(selector); }
  setAttribute(key, value) { this.attrs[key] = value; }
  focus() {}
  addEventListener(event, listener, capture = false) {
    (this.listeners[event] ??= []).push({ listener, capture });
  }
  async fire(type, data) {
    const event = { preventDefault() { this.prevented = true; }, stopPropagation() { this.stopped = true; },
      stopImmediatePropagation() { this.stopped = true; }, ...data };
    for (const { listener } of (this.listeners[type] ?? []).slice().sort((a, b) => b.capture - a.capture)) {
      await listener(event);
      if (event.stopped) break;
    }
    return event;
  }
}

const doc = {
  createElement: tag => new Element(tag, doc),
  createDocumentFragment: () => doc.createElement("#fragment")
};
const scheme = (id, name, extra = {}) => ({ id, name, style: "natural", ability: "manual", bonus: 7,
  count: 1, faces: 6, flat: 2, threshold: 20, multiplier: 2, reach: 5, minimum: 5, range: 0,
  type: "slashing", enhancement: 0, tags: [], parts: [], ...extra });
const claws = scheme("0000000000000001", "Claws <demo>", { group: "natural", routine: [0, -5] });
const bite = scheme("0000000000000002", "Bite", { group: "natural" });
const bow = scheme("0000000000000003", "Bow", { style: "bow", range: 80 });

function fixture() {
  const user = { id: "gm", isGM: true };
  const game = { user, combat: null, combats: [], labGM: user.id,
    settings: { get: () => game.labGM }, i18n: { lang: "en", localize: key => key.split(".").at(-1) } };
  const callbacks = new Map();
  vi.stubGlobal("game", game);
  vi.stubGlobal("Hooks", { on: (hook, call) => callbacks.set(hook, call) });
  initCompact();
  function npc(id = "shared") {
    const actor = {
      id, type: "npc", name: `Ogre ${id}`, items: new Map(), statuses: new Set(), isToken: false,
      visible: true, isOwner: true, testUserPermission: (_user, level) => level === "OWNER",
      system: {
        hp: { value: 12, max: 22, temp: 4 }, ac: 18, initiative: 0, speed: 30, dr: 5,
        defenses: { touch: 0, flat: null, maneuver: 19 }, attack: { cmb: 8 },
        battle: { fort: 4, ref: -1, will: 0, sr: 12 },
        energy: { acid: {}, cold: { immune: true }, electricity: {}, fire: { resistance: 10 }, sonic: {} },
        loadout: { active: claws.id, profiles: [claws, bite, bow], bab: 4, bypass: "coldIron" }
      },
      update: vi.fn(async patch => {
        for (const key of ["value", "temp"]) if (`system.hp.${key}` in patch) actor.system.hp[key] = patch[`system.hp.${key}`];
        return actor;
      })
    };
    actor.items = {
      records: new Map(),
      get(id) { return this.records.get(id); },
      [Symbol.iterator]() { return this.records.values(); }
    };
    return actor;
  }
  function put(actor, id, fields = {}, { visible = true, left = Infinity } = {}) {
    const item = { id, name: id, isOwner: true, visible, parent: actor, left,
      testUserPermission: () => visible,
      system: { technique: { template: "sla", spell: "light", ...fields } } };
    actor.items.records.set(id, item);
    return item;
  }
  function open(actor, sheet = { actor }) {
    const form = doc.createElement("form");
    const card = doc.createElement("section");
    card.className = "reborn-card";
    form.append(card);
    const field = doc.createElement("input");
    field.name = "system.hp.value";
    field.value = field.defaultValue = String(actor.system.hp.value);
    const save = doc.createElement("button");
    save.type = "submit";
    const submit = vi.fn();
    form.addEventListener("submit", submit);
    const temp=doc.createElement("input"),name=doc.createElement("input");
    temp.name="system.hp.temp";temp.value=temp.defaultValue=String(actor.system.hp.temp);
    name.name="name";name.value=name.defaultValue=actor.name;
    card.append(field,temp,name,save);
    callbacks.get("renderCreatureSheet")(sheet, form);
    return { form, card, field, temp, name, save, submit, sheet,
      find: (key, value, root = card) => root.querySelector(`[data-compact-${key}="${value}"]`) };
  }
  return { npc, open, put, game, user, emit: (hook, ...args) => callbacks.get(hook)(...args) };
}

afterEach(() => {
  vi.clearAllMocks();
  vi.unstubAllGlobals();
});

it("parks the original form, keeps the full-mode draft and save handler, and isolates each window", async () => {
  const { npc, open } = fixture();
  const actor = npc();
  const one = open(actor), two = open(actor);
  expect(one.card.contains(one.field)).toBe(false);
  expect(one.find("hp", "value").name).toBeUndefined();
  expect((await one.form.fire("submit")).prevented).toBe(true);
  expect(one.submit).not.toHaveBeenCalled();
  await one.find("action", "show-full").fire("click");
  expect(one.card.contains(one.save)).toBe(true);
  one.field.value = "19";
  await one.form.fire("submit");
  expect(one.submit).toHaveBeenCalledTimes(1);
  await one.find("action", "show-compact").fire("click");
  await one.find("action", "show-full").fire("click");
  expect(one.field.value).toBe("19");
  expect(two.form.querySelector(".reborn-compact")).toBeTruthy();
  expect(open(actor, one.sheet).find("action", "show-compact")).toBeTruthy();
  expect(open({ ...actor, type: "character" }).form.querySelector(".reborn-compact")).toBeUndefined();
});

function guardedNPC(){
  const {npc,open}=fixture(),actor=npc();
  actor.toObject=()=>({name:actor.name,system:{hp:{...actor.system.hp}}});
  const confirm=vi.fn(async()=>false);
  vi.stubGlobal("foundry",{applications:{api:{DialogV2:{confirm}}}});
  const close=vi.fn(),submit=vi.fn(),draw=vi.fn();
  const sheet={actor,render:draw,close,_processSubmitData:submit};
  const view=open(actor,sheet);
  // The host invokes the ordinary draft hook with the full controls already parked.
  drafts.bindNPCDraft(sheet,view.card);
  const toggle=mode=>view.find("action",`show-${mode}`).fire("click");
  return {actor,view,sheet,confirm,close,submit,draw,toggle};
}
it.each(["value","temp"])("advances the parked baseline on a compact %s write without reporting a conflict",async key=>{
  const {actor,view,sheet,confirm,submit,toggle}=guardedNPC();
  await toggle("full");await toggle("compact");
  const field=view.find("hp",key);field.value="7";await field.fire("change");
  expect(actor.system.hp[key]).toBe(7);
  await toggle("full");
  expect(view.card.querySelector(".reborn-ux-conflict")).toBeUndefined();
  await sheet._processSubmitData();
  expect(submit).toHaveBeenCalledOnce();
  await sheet.close();expect(confirm).not.toHaveBeenCalled();
});
it("does not warn when closing after a compact-only HP update",async()=>{
  const {view,sheet,confirm,close,toggle}=guardedNPC();
  await toggle("full");await toggle("compact");
  const hp=view.find("hp","value");hp.value="6";await hp.fire("change");
  await toggle("full");await sheet.close();
  expect(confirm).not.toHaveBeenCalled();
  expect(close).toHaveBeenCalledOnce();
});
it("does not adopt a remote name edit as the baseline on a clean-looking same-DOM view switch",async()=>{
  const {actor,view,sheet,submit,draw,toggle}=guardedNPC();
  await toggle("full");
  view.field.value="16";actor.name="Remote";
  await sheet.render();expect(draw).not.toHaveBeenCalled();
  view.field.value=view.field.defaultValue;
  await toggle("compact");await toggle("full");
  expect(view.name.value).not.toBe(actor.name);
  expect(view.card.querySelector(".reborn-ux-conflict")).toBeTruthy();
  await sheet._processSubmitData();
  expect(submit).not.toHaveBeenCalled();
});
it("protects the restored NPC form after parking it twice, including unsaved close and a remote change",async()=>{
  const {npc,open}=fixture(),actor=npc();
  actor.toObject=()=>({system:{hp:{...actor.system.hp}}});
  const confirm=vi.fn(async()=>false);
  vi.stubGlobal("foundry",{applications:{api:{DialogV2:{confirm}}}});
  const original=vi.fn(),submit=vi.fn();
  const sheet={actor,render:vi.fn(),close:original,_processSubmitData:submit};
  const view=open(actor,sheet);
  await view.find("action","show-full").fire("click");
  view.field.value="19";
  await view.find("action","show-compact").fire("click");
  await sheet.close();
  expect(confirm).toHaveBeenCalledOnce();
  expect(original).not.toHaveBeenCalled();
  actor.system.hp.value=8;
  await view.find("action","show-full").fire("click");
  await sheet._processSubmitData();
  expect(submit).not.toHaveBeenCalled();
  expect(view.card.querySelector(".reborn-ux-conflict")).toBeTruthy();
  expect(view.field.value).toBe("19");
});
it("saves only the edited HP leaf, guards invalid or stale input, and keeps unlinked writes local", async () => {
  const { npc, open, emit } = fixture();
  const linked = npc();
  const synthetic = npc();
  synthetic.isToken = true;
  synthetic.token = {
    id: "synthetic", parent: { tokens: { get: id => id === "synthetic" ? synthetic.token : undefined } },
    actor: synthetic, baseActor: linked, actorLink: false, toObject: () => ({ delta: {} }),
    update: vi.fn(async patch => { synthetic.system.hp.temp = patch["delta.system.hp.==temp"]; return synthetic.token; })
  };
  const a = open(linked), b = open(linked), c = open(synthetic);
  const hp = a.find("hp", "value");
  hp.value = "-3";
  expect((await hp.fire("keydown", { key: "Enter" })).prevented).toBe(true);
  expect(linked.update).toHaveBeenCalledExactlyOnceWith({ "system.hp.value": -3 });
  expect(b.find("hp", "value").value).toBe("-3");
  expect(c.find("hp", "value").value).toBe("12");
  await a.find("action", "show-full").fire("click");
  expect(a.field.value).toBe("-3");
  const temp = c.find("hp", "temp");
  temp.value = "0";
  await temp.fire("change");
  expect(synthetic.token.update).toHaveBeenCalledExactlyOnceWith({ "delta.system.hp.==temp": 0 });
  expect(synthetic.update).not.toHaveBeenCalled();
  expect(linked.system.hp.temp).toBe(4);
  const invalid = c.find("hp", "temp");
  invalid.value = "-1";
  await invalid.fire("change");
  expect(api.report.mock.lastCall[0].code).toBe("InvalidNumber");
  expect(synthetic.token.update).toHaveBeenCalledTimes(1);
  const stale = b.find("hp", "value");
  linked.system.hp.value = 6;
  stale.value = "11";
  await stale.fire("change");
  expect(api.report.mock.lastCall[0].code).toBe("Conflict");
  expect(b.find("hp", "value").value).toBe("6");
  synthetic.system.hp.temp = 9;
  emit("updateToken", synthetic.token);
  expect(c.find("hp", "temp").value).toBe("9");
});

it("shows compact bilingual battle stats, group full attacks, techniques, and condition feedback", async () => {
  const { npc, open, put, game } = fixture();
  const actor = npc();
  const infinite = put(actor, "Light");
  put(actor, "Empty", {}, { left: 0 });
  put(actor, "Gaze", { template: "gaze", manual: "<check gaze manually>" });
  for (const template of ["weapon", "armor", "wondrous"]) put(actor, template, { template });
  put(actor, "Broken", { template: "invalid" });
  const view = open(actor);
  const { find } = view;
  expect(["ac", "fort", "ref", "will", "initiative"].map(key => find("stat", key).querySelector("dd").textContent))
    .toEqual(["18", "+4", "-1", "+0", "+0"]);
  expect(find("health", "value").querySelector("input").value).toBe("12");
  expect(find("health", "value").querySelector(".reborn-compact-health-max").textContent).toBe("/ 22");
  expect(find("health", "temp").querySelector("input").value).toBe("4");
  expect(find("stat", "touch").textContent).toBe("Touch AC0");
  expect(find("stat", "flat").textContent).toBe("Flat AC—");
  expect(find("stat", "dr").textContent).toBe("DR5/cold iron");
  expect(find("stat", "resistance").textContent).toContain("fire 10");
  expect(find("stat", "immunity").textContent).toContain("cold");
  expect(find("scheme", claws.id).textContent).toContain("Claws <demo> ×2");
  expect(find("action", "full-attack", find("scheme", bite.id))).toBeUndefined();
  await find("action", "attack", find("scheme", bite.id)).fire("click");
  await find("action", "full-attack", find("group", "natural")).fire("click");
  expect(api.useScheme.mock.calls).toEqual([[actor, bite.id, false], [actor, claws.id, true]]);
  expect(find("item", "Light").textContent).toContain("∞");
  await find("action", "technique", find("item", "Light")).fire("click");
  expect(api.useTechnique).toHaveBeenCalledExactlyOnceWith(actor, infinite.id);
  expect(find("action", "technique", find("item", "Empty")).disabled).toBe(true);
  await find("action", "manual", find("item", "Gaze")).fire("click");
  expect(view.card.querySelector(".reborn-compact-manual").hidden).toBe(false);
  expect(view.card.querySelector(".reborn-compact-manual").textContent).toBe("<check gaze manually>");
  expect(api.useTechnique).toHaveBeenCalledTimes(1);
  await find("condition", "prone").fire("click");
  expect(api.toggleCondition).toHaveBeenCalledExactlyOnceWith(actor, "prone");
  expect(find("condition", "prone").attrs["aria-pressed"]).toBe("true");
  await find("action", "workbench").fire("click");
  expect(api.workbench).toHaveBeenCalledExactlyOnceWith(actor);
  for (const template of ["weapon", "armor", "wondrous"]) {
    await find("action", "technique", find("item", template)).fire("click");
    expect(api.useTechnique.mock.lastCall).toEqual([actor, template]);
  }
  expect(find("item", "Broken")).toBeUndefined();
  game.i18n.lang = "cn";
  expect(open(actor).find("stat", "touch").textContent).toBe("接触 AC0");
});

it("never mounts the original form or unauthorized abilities for players and rechecks access on clicks", async () => {
  const { npc, open, put, game, user, emit } = fixture();
  const actor = npc();
  user.isGM = false;
  put(actor, "Public power");
  put(actor, "Secret power", {}, { visible: false });
  put(actor, "GM ruling", { manual: "Secret GM instructions" });
  const player = open(actor);
  expect(player.find("item", "Public power")).toBeTruthy();
  expect(player.card.textContent).not.toMatch(/Secret power|Secret GM instructions/);
  expect(player.find("hp", "value")).toBeUndefined();
  expect(player.find("health", "value").querySelector(".reborn-compact-health-value").textContent).toBe("12");
  expect(player.find("action", "show-full")).toBeUndefined();
  expect(player.find("action", "workbench")).toBeUndefined();
  expect(player.find("action", "attack")).toBeUndefined();
  expect(player.find("action", "technique")).toBeUndefined();
  expect(player.find("action", "condition")).toBeUndefined();
  expect(player.find("action", "manual")).toBeUndefined();
  expect(player.card.contains(player.field)).toBe(false);
  actor.system.secret = true;
  emit("updateActor", actor);
  expect(api.useScheme).not.toHaveBeenCalled();
  expect(player.card.textContent).not.toMatch(/Claws|Ogre|Public power/);
  actor.system.secret = false;
  game.combat = { started: true, turns: [{ id: "hidden", actor, hidden: true }] };
  emit("updateCombatant");
  expect(player.find("stat", "ac")).toBeUndefined();
  game.combat = null;
  actor.testUserPermission = (_user, level) => level === "OBSERVER";
  emit("updateActor", actor);
  expect(player.find("stat", "ac")).toBeUndefined();
});

it("keeps all quick writes exclusive to the designated GM and rejects a stale button after reassignment", async () => {
  const { npc, open, put, game, emit } = fixture();
  const actor = npc();
  put(actor, "Light");
  const view = open(actor);
  const stale = view.find("action", "attack");
  game.labGM = "other-gm";
  await stale.fire("click");
  expect(api.useScheme).not.toHaveBeenCalled();
  expect(view.find("hp", "value")).toBeUndefined();
  for (const action of ["attack", "full-attack", "technique", "condition", "workbench"]) {
    expect(view.find("action", action)).toBeUndefined();
  }
  expect(view.find("action", "show-full")).toBeTruthy();
  expect(view.find("item", "Light")).toBeTruthy();
  game.labGM = game.user.id;
  emit("updateSetting", { key: "pf1-reborn.labGM" });
  expect(view.find("action", "attack")).toBeTruthy();
});

it("offers the base attack when an NPC has no configured scheme", async () => {
  const { npc, open } = fixture();
  const actor = npc();
  actor.system.loadout.profiles = [];
  actor.system.loadout.active = "";
  const view = open(actor);
  expect(view.card.textContent).toContain("Base attack");
  await view.find("action", "full-attack").fire("click");
  expect(api.useScheme).toHaveBeenCalledExactlyOnceWith(actor, "", true);
});
