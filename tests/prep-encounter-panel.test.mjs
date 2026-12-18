import { afterEach, expect, it, vi } from "vitest";
import { encounterPanel } from "../src/prep/encounter-panel";

const id = n => String(n).padStart(16, "0");
const worldNpc = `Actor.${id(5)}`;
const packNpc = `Compendium.sample.beasts.Actor.${id(6)}`;

class Element {
  constructor(tag) {
    this.tagName = tag.toUpperCase();
    this.ownerDocument = { createElement: name => new Element(name) };
    this.dataset = {};
    this.children = [];
    this.handlers = {};
    this.disabled = this.checked = false;
    this.value = "";
  }
  get valueAsNumber() { return this.value === "" ? NaN : Number(this.value); }
  append(...nodes) { this.children.push(...nodes); }
  replaceChildren(...nodes) { this.children = nodes; }
  setAttribute() {}
  focus() {}
  addEventListener(type, handler) { this.handlers[type] = handler; }
  *descendants() {
    for (const child of this.children) {
      yield child;
      yield* child.descendants();
    }
  }
}

function fixture(options = {}) {
  const root = new Element("section");
  const rendered = vi.fn();
  const dismissed = vi.fn();
  class Dialog {
    element = { querySelector: () => root };
    addEventListener(_, fn) { this.onClose = fn; }
    async render() { rendered(); }
    async close() { dismissed(); this.onClose(); }
  }
  vi.stubGlobal("window", { innerWidth: 1200 });
  const randomID = vi.fn(() => id(10));
  vi.stubGlobal("foundry", { applications: { api: { DialogV2: Dialog } }, utils: { randomID } });
  const menu = {
    scenes: [{ id: id(1), name: "Cave", folder: id(3) }, { id: id(2), name: "Bridge", folder: id(4) }],
    folders: [{ id: id(3), name: "Deep" }, { id: id(4), name: "High" }],
    pcs: [{ id: id(7), name: "Scout", level: 3 }, { id: id(8), name: "Witch", level: 2 }],
    playlists: [{ id: id(9), name: "Ambience" }],
    npcs: [{ uuid: worldNpc, name: "Cave bat", cr: 1 / 8, tags: ["animal"] },
      { uuid: packNpc, name: "Mist spirit", cr: 2, tags: ["undead", "fog"] }],
    presets: { party: [id(7)], rows: [] }
  };
  const tools = {
    guard: vi.fn(),
    preview: vi.fn((draft, prior) => ({
      draft, roster: draft.roster.map(({ uuid, count }) => ({ uuid, count: Number(count) || 3 })),
      apl: 2, xp: 150, cr: 1 / 2, exact: false, difficulty: "challenging",
      budget: 5.5, treasure: { wallet: { gp: 2, sp: 0, cp: 0, pp: 0 }, total: 250, items: [] },
      warnings: ["<unknown source>"], proof: prior?.proof ?? String(tools.preview.mock.calls.length)
    })),
    random: vi.fn(() => [{ uuid: packNpc, count: "2" }]),
    save: vi.fn(async next => next),
    generate: vi.fn(async () => {}),
    ...options
  };
  const done = encounterPanel(menu, tools);
  const find = (key, attr) => [...root.descendants()].find(node => node.dataset.encounter === key &&
    (attr === undefined || [node.dataset.id, node.dataset.uuid, node.dataset.index].includes(attr)));
  const click = (key, attr, detail = 1) => find(key, attr).handlers.click({ detail });
  const field = (key, value, event = "change", attr) => {
    const node = find(key, attr);
    if (typeof value === "boolean") node.checked = value;
    else node.value = value;
    root.handlers[event]({ target: node });
  };
  return { done, menu, tools, find, click, field, randomID, rendered, dismissed,
    last: () => tools.preview.mock.results.at(-1).value, keydown: (key, target) => {
      const event = { key, target: find(target), preventDefault: vi.fn(), stopPropagation: vi.fn() };
      root.handlers.keydown(event);
      return event;
    } };
}

afterEach(() => vi.unstubAllGlobals());

it("forces a new scene for a backdrop, but permits reuse after returning to a world map",async()=>{
  const f=fixture();
  f.menu.scenes[1].backdrop=true;
  await Promise.resolve();
  f.field("scene",id(1));
  f.field("scene-mode","reuse");
  f.field("scene",id(2));
  expect(f.find("scene-mode").disabled).toBe(true);
  expect(f.last().draft.clone).toBe(true);
  f.field("scene",id(1));
  expect(f.find("scene-mode").disabled).toBe(false);
  f.field("scene-mode","reuse");
  expect(f.last().draft.clone).toBe(false);
});

it("filters maps and creatures, replaces the roster and only generates the approved preview once", async () => {
  let finish;
  const f = fixture({ generate: vi.fn(() => new Promise(resolve => { finish = resolve; })) });
  await Promise.resolve();
  expect(f.find("generate").disabled).toBe(true);
  f.field("folder", true, "change", id(4));
  expect(f.find("scene").children.map(option => option.value)).toEqual(["", id(2)]);
  f.click("random-scene");
  expect(f.last().draft).toMatchObject({ scene: id(2), folders: [id(4)], party: [id(7)], bring: false, clone: true });
  f.field("scene-mode", "reuse");
  f.click("add-npc", worldNpc);
  f.field("count", "1d4+1", "input", "0");
  f.field("npc-search", "undead fog", "input");
  expect(f.find("candidate", worldNpc)).toBeUndefined();
  expect(f.find("candidate", packNpc)).toBeDefined();
  for (const value of ["1/5","1/7","1.5"]) {
    f.field("target",value,"input");
    expect(f.find("generate").disabled).toBe(true);
    f.click("random-roster");
    expect(f.tools.random).not.toHaveBeenCalled();
  }
  f.field("target", "1/2", "input");
  f.field("filter", "undead", "input");
  f.click("random-roster");
  expect(f.tools.random).toHaveBeenCalledWith(expect.objectContaining({ target: 1 / 2, filter: "undead",
    roster: [{ uuid: worldNpc, count: "1d4+1" }] }));
  expect(f.last().draft).toMatchObject({ clone: false, roster: [{ uuid: packNpc, count: "2" }] });
  expect(f.find("difficulty").textContent).toBe("挑战 / Challenging");
  expect(f.find("loot-preview").children[0].textContent).toContain("5.5 gp");
  expect(f.find("loot-preview").children[0].textContent).toContain("2.5 gp");
  expect(f.find("warnings").children[0].textContent).toBe("<unknown source>");
  expect(f.keydown("Enter", "target").preventDefault).toHaveBeenCalledOnce();
  expect(f.keydown("Enter", "generate").preventDefault).toHaveBeenCalledOnce();
  expect(f.tools.generate).not.toHaveBeenCalled();
  f.click("generate");
  f.click("generate", undefined, 2);
  expect(f.tools.generate).toHaveBeenCalledExactlyOnceWith(f.last());
  expect(f.tools.generate.mock.calls[0][0]).toBe(f.last());
  expect(f.tools.save).not.toHaveBeenCalled();
  finish();
  await f.done;
});

it("invalidates an incomplete draft while retaining stable rolls until an explicit reroll", async () => {
  const f = fixture();
  await Promise.resolve();
  f.field("scene", id(1));
  f.click("add-npc", worldNpc);
  const previous = f.last();
  f.field("budget-mode", "manual");
  expect(f.find("generate").disabled).toBe(true);
  expect(f.find("xp").textContent).toBe("—");
  expect(f.last()).toBe(previous);
  f.field("budget", "0", "input");
  expect(f.tools.preview.mock.calls.at(-1)[1]).toBe(previous);
  expect(f.last().draft.budget).toBe(0);
  f.click("reroll-preview");
  expect(f.tools.preview.mock.calls.at(-1)).toEqual([f.last().draft]);
  f.find("count", "0").value = "";
  f.click("generate");
  expect(f.find("generate").disabled).toBe(true);
  expect(f.tools.generate).not.toHaveBeenCalled();
  f.click("random-roster");
  expect(f.find("generate").disabled).toBe(false);
  f.field("folder", true, "change", id(4));
  expect(f.find("scene").value).toBe("");
  expect(f.find("generate").disabled).toBe(true);
  f.click("random-scene");
  f.click("generate");
  await f.done;
});

it("refreshes a consumed proof on failure, without automatically submitting it", async () => {
  const f = fixture({ generate: vi.fn().mockRejectedValueOnce(new Error("Generation failed")).mockResolvedValueOnce() });
  await Promise.resolve();
  f.field("scene", id(1));
  f.click("add-npc", worldNpc);
  const original = f.last();
  f.click("generate");
  await Promise.resolve();
  expect(f.find("status").textContent).toBe("Generation failed");
  expect(f.tools.preview.mock.calls.at(-1)).toEqual([original.draft]);
  expect(f.tools.generate).toHaveBeenCalledOnce();
  f.click("generate", undefined, 2);
  expect(f.tools.generate).toHaveBeenCalledOnce();
  f.click("generate");
  expect(f.tools.generate.mock.calls[1][0]).not.toBe(original);
  await f.done;
});

it("persists only explicit preset operations and forgets in-flight feedback after permission is revoked", async () => {
  let finish;
  const f = fixture();
  await Promise.resolve();
  f.field("scene", id(1));
  f.field("pc", true, "change", id(8));
  f.field("preset-name", "<b>unsafe</b>", "input");
  f.click("save-preset");
  expect(f.tools.save).not.toHaveBeenCalled();
  f.field("preset-name", "Cave & Bridge", "input");
  f.click("save-preset");
  await Promise.resolve();
  const [newPresets, original] = f.tools.save.mock.calls[0];
  expect(original).toEqual(f.menu.presets);
  expect(newPresets).toMatchObject({ party: [id(7)], rows: [{ id: id(10), name: "Cave & Bridge", draft: { party: [id(7), id(8)] } }] });
  f.field("scene", id(2));
  f.click("load-preset");
  expect(f.find("scene").value).toBe(id(1));
  expect(f.tools.save).toHaveBeenCalledOnce();
  f.field("preset-name", "New name", "input");
  f.click("rename-preset");
  await Promise.resolve();
  expect(f.tools.save.mock.calls[1][0].rows[0].name).toBe("New name");
  f.click("remember-party");
  await Promise.resolve();
  expect(f.tools.save.mock.calls[2][0].party).toEqual([id(7), id(8)]);
  f.tools.save.mockImplementationOnce(() => new Promise(resolve => { finish = resolve; }));
  f.click("delete-preset");
  expect(f.tools.save.mock.calls[3][0].rows).toEqual([]);
  f.tools.guard.mockImplementation(() => { throw new Error("private denial"); });
  finish(f.tools.save.mock.calls[3][0]);
  await f.done;
  expect(f.find("status")).toBeUndefined();
  expect(f.dismissed).toHaveBeenCalledOnce();
  expect(f.tools.generate).not.toHaveBeenCalled();
});

it("never renders or previews for an unauthorized caller", async () => {
  const f = fixture({ guard: () => { throw new Error("private denial"); } });
  await f.done;
  expect(f.rendered).not.toHaveBeenCalled();
  expect(f.tools.preview).not.toHaveBeenCalled();
});
