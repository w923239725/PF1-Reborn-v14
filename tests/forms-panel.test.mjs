import { afterEach, expect, it, vi } from "vitest";
import { chooseCreature, formRequestNotice, rememberChoice } from "../src/forms/panel";
import { pickCell } from "../src/forms/placement";

const dataKey = name => name.slice(5).replace(/-([a-z])/g, (_, letter) => letter.toUpperCase());

class Node extends EventTarget {
  constructor(tag, doc) {
    super();
    Object.assign(this, { tag, ownerDocument: doc, children: [], dataset: {}, attributes: new Map(),
      classList: new Set(), value: "", textContent: "", disabled: false, hidden: false, checked: false });
    this.classList.remove = this.classList.delete;
    this.classList.contains = this.classList.has;
  }
  setAttribute(name, value) {
    if (name.startsWith("data-")) this.dataset[dataKey(name)] = value;
    this.attributes.set(name, value);
  }
  append(...nodes) {
    for (const node of nodes) node.parent = this;
    this.children.push(...nodes);
  }
  replaceChildren(...nodes) {
    for (const node of this.children) node.parent = undefined;
    this.children = [];
    this.append(...nodes);
  }
  remove() {
    this.parent.children = this.parent.children.filter(node => node !== this);
    this.parent = undefined;
  }
  closest(tag) {
    return this.tag === tag ? this : this.parent?.closest(tag);
  }
  focus() { this.ownerDocument.activeElement = this; }
  *descendants() {
    for (const child of this.children) {
      yield child;
      yield* child.descendants();
    }
  }
  querySelector(selector) {
    if (selector === "#board") return [...this.descendants()].find(node => node.tag === "canvas");
    const [, name, value] = /^(?:link)?\[([^=\]]+)(?:="([^"]+)")?\]$/.exec(selector);
    return [...this.descendants()].find(node => {
      const current = name.startsWith("data-") ? node.dataset[dataKey(name)] : node[name];
      return current !== undefined && (value === undefined || current === value);
    });
  }
}

function event(target, type, fields = {}) {
  const emitted = Object.assign(new Event(type, { cancelable: true }), fields);
  target.dispatchEvent(emitted);
  return emitted;
}

function environment(lang = "en") {
  const win = new EventTarget();
  win.innerWidth = 1200;
  const doc = {
    defaultView: win, createElement: tag => new Node(tag, doc),
    querySelector: selector => doc.body.querySelector(selector)
  };
  doc.body = doc.createElement("body");
  doc.head = doc.createElement("head");
  const storage = new Map();
  const getItem = vi.fn(key => storage.get(key) ?? null);
  const setItem = vi.fn((key, value) => storage.set(key, value));
  vi.stubGlobal("window", win);
  vi.stubGlobal("document", doc);
  vi.stubGlobal("HTMLElement", Node);
  vi.stubGlobal("localStorage", { getItem, setItem });
  vi.stubGlobal("game", { world: { id: "world-a" }, user: { id: "user-a" },
    i18n: { lang }, settings: { get: (_, key) => key === "theme" ? "legacy" : undefined } });
  return { win, doc, storage, setItem };
}

function panel(env, overrides = {}) {
  const form = env.doc.createElement("form"), root = env.doc.createElement("section");
  root.dataset.formsPanel = "";
  form.append(root);
  let native;
  class Dialog extends EventTarget {
    element = form;
    constructor(config) {
      super();
      native = this;
      this.config = config;
      for (const {action, disabled} of config.buttons) {
        const button = env.doc.createElement("button");
        button.dataset.action = action;
        button.disabled = !!disabled;
        form.append(button);
      }
    }
    async render() {}
    async close() { event(this, "close"); }
  }
  vi.stubGlobal("foundry", { applications: { api: { DialogV2: Dialog } } });
  const items = Array.from({ length: 31 }, (_, i) => ({
    id: `pet-${i}`, label: `Creature ${i}`, terms: i === 0 ? "大猫 Big Cat" : "pet",
    detail: "<careful>", img: "systems/pf1-reborn/creatures/animal.svg",
    ...(i === 1 ? { reason: "Not eligible", warning: "Ask the GM about the environment" } : {})
  }));
  const menu = {
    casts: [{ id: "call", label: "Summon Monster" }, { id: "other", label: "Summon Nature's Ally" },
      { id: "blocked", label: "Wild Shape", reason: "No uses left" }],
    augment: true, natural: true, superior: true,
    rows: vi.fn(() => items), ...overrides
  };
  const done = chooseCreature(menu);
  const get = (name, value, scope = form) => scope.querySelector(`[data-forms-${name}${value === undefined ? "" : `="${value}"`}]`);
  const field = (name, value, type = "change") => {
    const node = get(name);
    if (typeof value === "boolean") node.checked = value;
    else node.value = value;
    return event(node, type);
  };
  const click = (name, value, scope) => event(get(name, value, scope), "click");
  return { native, get, field, click, done, menu, close: () => native.close() };
}

afterEach(() => vi.unstubAllGlobals());

it("distinguishes a pending request, a named explicit denial, and an unknown outcome from checked progress",()=>{
  environment("zh");
  const info=vi.fn(),warn=vi.fn();
  vi.stubGlobal("ui",{notifications:{info,warn}});
  vi.stubGlobal("foundry",{utils:{escapeHTML:s=>s.replaceAll("<","&lt;")}});
  formRequestNotice("pending");
  formRequestNotice("rejected","<北门>");
  formRequestNotice("unknown");
  formRequestNotice({placed:1,count:3});
  expect(info.mock.calls.flat()).toEqual([expect.stringContaining("申请中"),expect.stringContaining("原批已落 1/3")]);
  expect(warn.mock.calls.flat()).toEqual([expect.stringContaining("申请被拒绝：场景「&lt;北门>」"),
    expect.stringContaining("结果未知，请查原批次")]);
});

it("renders bounded pages, filters only the supplied rows, and confirms the refreshed options without recording usage", async () => {
  const env = environment("zh-CN");
  const f = panel(env);
  await Promise.resolve();
  expect(f.native.config).toMatchObject({ modal: true, window: { title: "召唤与变形" } });
  expect(f.get("panel").dataset.pf1Theme).toBe("legacy");
  expect(f.get("natural").textContent).toContain("自然施法");
  expect(f.get("superior").textContent).toContain("高等召唤");
  expect(f.get("augment").checked).toBe(true);
  expect(f.get("water").checked).toBe(false);
  expect(f.get("rows").children.length).toBeLessThan(31);
  const unavailable = f.get("row", "pet-1");
  expect(f.get("choose", "pet-1", unavailable).disabled).toBe(true);
  expect(f.get("reason", undefined, unavailable).textContent).toBe("Not eligible");
  expect(f.get("warning", undefined, unavailable).textContent).toContain("environment");
  const detail = f.get("detail", undefined, unavailable);
  expect(detail.hidden).toBe(true);
  event(unavailable, "pointerenter");
  expect(detail.hidden).toBe(false);
  expect(detail.textContent).toBe("<careful>");
  event(unavailable, "pointerleave");
  expect(detail.hidden).toBe(true);
  f.click("next");
  expect(f.get("row", "pet-0")).toBeUndefined();
  f.field("filter", "大猫 ＣＡＴ", "input");
  expect(f.get("rows").children.map(node => node.dataset.formsRow)).toEqual(["pet-0"]);
  expect(f.menu.rows).toHaveBeenCalledExactlyOnceWith("call", { augment: true, template: "auto", water: false });
  f.field("cast", "blocked");
  expect(f.get("cast-reason").textContent).toBe("No uses left");
  expect(f.get("confirm").disabled).toBe(true);
  expect(f.menu.rows).toHaveBeenCalledTimes(1);
  f.field("cast", "other");
  f.field("augment", false);
  f.field("template", "fiendish");
  f.field("water", true);
  f.field("water", true);
  expect(f.menu.rows).toHaveBeenCalledTimes(5);
  f.click("choose", "pet-0");
  f.click("confirm");
  await expect(f.done).resolves.toEqual({ cast: "other", entry: "pet-0",
    options: { augment: false, template: "fiendish", water: true } });
  expect(env.setItem).not.toHaveBeenCalled();
});

it("keeps favorites and recommendation counts local, bounded, and joined only to the current visible rows", async () => {
  const env = environment();
  rememberChoice("private-creature");
  rememberChoice("private-creature");
  rememberChoice("pet-1");
  rememberChoice("pet-2");
  rememberChoice("pet-3");
  rememberChoice("pet-3");
  const first = panel(env);
  await Promise.resolve();
  expect(first.get("recommended").children.map(node => node.dataset.formsRow)).toEqual(["pet-3", "pet-2"]);
  first.click("favorite", "pet-0");
  expect(first.get("favorites").children.map(node => node.dataset.formsRow)).toEqual(["pet-0"]);
  first.click("cancel");
  await expect(first.done).resolves.toBeUndefined();
  const use = [...env.storage.keys()].find(key => key.endsWith('"uses"]'));
  expect(JSON.parse(env.storage.get(use)).slice(0, 2)).toEqual([["pet-3", 2], ["pet-2", 1]]);
  for (let i = 0; i < 100; i++) rememberChoice(`more-${i}`);
  expect(JSON.parse(env.storage.get(use)).length).toBeLessThan(100);
  for (const [world, user] of [["world-a", "user-b"], ["world-b", "user-a"]]) {
    game.world.id = world;
    game.user.id = user;
    const other = panel(env);
    await Promise.resolve();
    expect(other.get("favorites").children[0].dataset.formsRow).toBeUndefined();
    expect(other.get("recommended").children[0].dataset.formsRow).toBeUndefined();
    await other.close();
    await expect(other.done).resolves.toBeUndefined();
  }
});

function placement({ caster = {}, footprint = 2 } = {}) {
  const env = environment();
  const view = env.doc.createElement("canvas");
  env.doc.body.append(view);
  const graphics = [], callbacks = new Map();
  let sequence = 0;
  const off = vi.fn((_, id) => callbacks.delete(id));
  vi.stubGlobal("Hooks", { off, on: (name, handler) => {
    callbacks.set(++sequence, { name, handler });
    return sequence;
  } });
  const scene = {
    width: 400, height: 400, grid: {type: 1, size: 100, distance: 5, units: "ft"},
    dimensions: {sceneX: 100, sceneY: 100, sceneRect: { contains: (x, y) => x >= 100 && x < 500 && y >= 100 && y < 500 }}
  };
  vi.stubGlobal("CONST", { GRID_TYPES: { SQUARE: 1 } });
  vi.stubGlobal("PIXI", { Graphics: class {
    rectangles = [];
    rect(...box) { this.rectangles.push(box); return this; }
    fill() {}
    destroy = vi.fn();
  } });
  const layer = { addChild: graphic => { graphics.push(graphic); graphic.parent = layer; },
    removeChild: vi.fn() };
  const canvas = { ready: true, scene, level: { id: "ground" }, interface: layer,
    app: { canvas: view, renderer: { events: { mapPositionToPoint: (point, x, y) => Object.assign(point, {x: x * 2, y: y * 2}) } } },
    stage: { toLocal: point => ({ x: point.x - 20, y: point.y - 40 }) } };
  vi.stubGlobal("canvas", canvas);
  const origin = { parent: scene, x: 200, y: 200, width: 1, height: 1, level: "ground", object: { isVisible: true }, ...caster };
  const legal = vi.fn(({x, y}) => !(x === 300 && y === 200));
  const done = pickCell(origin, 5, footprint, legal, "<pick one>");
  const element = name => env.doc.body.querySelector(`[data-forms-placement${name ? `-${name}` : ""}]`);
  const pointer = (type, x, y, button = 0) => event(env.win, type, { clientX: x, clientY: y, button, pointerId: 1,
    isPrimary: true, composedPath: () => [view, env.doc.body, env.win] });
  const click = (x, y) => ["pointerdown", "pointerup", "click"].map(name => pointer(name, x, y));
  const hook = key => [...callbacks.values()].find(({name}) => name === key).handler();
  return { ...env, done, element, pointer, click, hook, callbacks, graphics, layer, view, legal };
}

it("highlights legal anchor cells for the full footprint and swallows input while returning a world-pixel grid corner", async () => {
  const f = placement();
  expect(f.element("hint").textContent).toBe("<pick one>");
  expect(f.graphics[0].rectangles.map(([x, y]) => [x - 2, y - 2])).toEqual([
    [100, 100], [200, 100], [300, 100], [100, 200], [200, 200], [100, 300], [200, 300], [300, 300]
  ]);
  expect(f.legal).not.toHaveBeenCalledWith({ x: 400, y: 300 });
  expect(f.click(175, 125).every(e => e.defaultPrevented)).toBe(true);
  expect(f.element("status").textContent).toContain("cannot be used");
  expect(f.click(175, 175).every(e => e.defaultPrevented)).toBe(true);
  await expect(f.done).resolves.toEqual({ x: 300, y: 300 });
  expect(f.layer.removeChild).toHaveBeenCalledOnce();
  expect(f.graphics[0].destroy).toHaveBeenCalledOnce();
  expect(f.element()).toBeUndefined();
  expect(f.click(175, 175).some(e => e.defaultPrevented)).toBe(false);
});

it("allows a Huge caster to reach the next square from its occupied edge",async()=>{
  const f=placement({caster:{width:3,height:3},footprint:1});
  expect(f.graphics[0].rectangles.map(([x,y])=>[x-2,y-2])).toContainEqual([100,300]);
  f.click(75,175);
  await expect(f.done).resolves.toEqual({x:100,y:300});
});
it.each([
  { size: 0.5, start: 280 },
  { size: 0.2, start: 295 }
])("measures placement range from the center cell of a $size × $size caster", async ({ size, start }) => {
  const f = placement({ caster: { x: start, y: start, width: size, height: size }, footprint: 1 });
  const highlighted = f.graphics[0].rectangles.map(([x, y]) => [x - 2, y - 2]);
  // Both centers lie in the cell at (300, 300), not the anchor cell.
  expect(highlighted).toContainEqual([400, 300]);
  expect(highlighted).not.toContainEqual([100, 300]);
  expect(highlighted).not.toContainEqual([300, 200]);
  expect(f.legal).toHaveBeenCalledWith({ x: 300, y: 200 });

  for (const [x, y] of [[75, 175], [175, 125]]) {
    expect(f.click(x, y).every(e => e.defaultPrevented)).toBe(true);
    expect(f.element("status").textContent).toContain("cannot be used");
  }
  expect(f.click(225, 175).every(e => e.defaultPrevented)).toBe(true);
  await expect(f.done).resolves.toEqual({ x: 400, y: 300 });
});

it.each(["escape", "right click", "cancel button", "canvasTearDown", "canvasReady"])("cleans up on %s", async method => {
  const f = placement();
  if (method === "escape") expect(event(f.win, "keydown", { key: "Escape" }).defaultPrevented).toBe(true);
  else if (method === "right click") expect(f.pointer("contextmenu", 175, 175, 2).defaultPrevented).toBe(true);
  else if (method === "cancel button") event(f.element("cancel"), "click");
  else f.hook(method);
  await expect(f.done).resolves.toBeUndefined();
  expect(f.callbacks.size).toBe(0);
  expect(f.view.classList.size).toBe(0);
  expect(f.graphics[0].destroy).toHaveBeenCalledOnce();
});
