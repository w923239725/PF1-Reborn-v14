import { afterEach, expect, it, vi } from "vitest";
import * as attack from "../src/lab/attack";
import * as lifecycle from "../src/lifecycle";
import { battleMenu, quickStrike } from "../src/lab/battle";
import { activeTurn } from "../src/lab/turn";
import { castMenu } from "../src/spells/cast";
import { slot } from "../src/spells/books";

afterEach(() => {
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

function fixture(spell = "shield") {
  const scene = { grid: { type: 1, distance: 5, units: "ft", size: 100 }, levels: new Set([1]),
    regions: new Map(), walls: new Map() };
  const rolls = [];
  function participant(name, x, disposition) {
    const flags = new Map();
    const system = {
      attack: { base: 6, morale: 0, markedMorale: 0 }, ac: 15, dr: 0, defenses: { touch: 12 },
      damage: { count: 1, faces: 6, flat: 0, extraD6: 0, threshold: 20, multiplier: 2 },
      battle: { dc: 15, level: 5, sr: 0, threatens: true }, energy: {},
      hp: { value: 20, max: 20, temp: 0 }, magic: { armor: 0, shield: 0, enhancement: 0, favored: 0 }, spellSlots: {}
    };
    const actor = {
      id: name, uuid: `Actor.${name}`, system, getFlag: (_, k) => flags.get(k),
      update: vi.fn(async patch => {
        for (const [k,v] of Object.entries(patch)) {
          if (k.startsWith("flags.pf1-reborn.")) flags.set(k.slice(17), v);
          if (k === "system.hp.value") system.hp.value = v;
          if (k === "system.spellSlots.wizard-1") system.spellSlots["wizard-1"] = v;
        }
        return actor;
      })
    };
    for (const k of ["fire", "sonic"]) system.energy[k] = { immune: false, resistance: 0 };
    const token = { id: name, name, x, y: 0, disposition, width: 1, height: 1, elevation: 0, actor,
      actorLink: true, parent: scene, object: { isVisible: true } };
    return { id: name, actor, token };
  }
  const source = participant("caster", 0, 1);
  const target = participant("opponent", 100, -1);
  source.actor.system.spellSlots["wizard-1"] = slot(1, [spell], "wizard", 1);
  const flags = new Map([["turnTracker", "enabled"]]);
  const combat = { id: "combat", combatant: source, turns: [source, target], started: true, active: true,
    round: 2, turn: 0, getFlag: (_, k) => flags.get(k),
    update: vi.fn(async patch => {
      for (const [k,v] of Object.entries(patch)) flags.set(k.slice(17), v);
      return combat;
    }) };
  const user = { id: "gm", isGM: true, active: true, targets: new Set() };
  vi.stubGlobal("game", { user, users: new Map([[user.id, user]]), socket: { connected: true },
    combat, scenes: { active: scene }, settings: { get: (_, k) => k === "labGM" ? user.id : k==="flow"?"auto":undefined },
    i18n: { localize: k => k } });
  vi.stubGlobal("CONST", { GRID_TYPES: { SQUARE: 1 } });
  vi.stubGlobal("ui", { notifications: { info: vi.fn() } });
  vi.stubGlobal("document", { createElement: () => ({ children: [], append(...els) { this.children.push(...els); } }) });
  const input = vi.fn(async () => null);
  const confirm = vi.fn(async () => false);
  let id = 0;
  vi.stubGlobal("foundry", {
    applications: { api: { DialogV2: { input, confirm } } },
    utils: { escapeHTML: String, randomID: () => `event${++id}` },
    dice: { Roll: class {
      constructor(formula) { this.formula = formula; }
      async evaluate() {
        rolls.push(this.formula);
        const [count, faces] = this.formula.split("d").map(Number);
        const values = Array(count).fill(faces === 20 ? 12 : 4);
        this.dice = [{ faces, values }];
        this.total = values.reduce((a,b) => a+b,0);
        return this;
      }
    } }
  });
  return { combat, confirm, flags, input, rolls, scene, source, target };
}

it("auto quick strike saves target selection only for an unambiguous ordinary target and never auto-applies", async () => {
  const { combat, flags, input, rolls, target } = fixture();
  const ruling = vi.spyOn(attack, "adjudicate").mockResolvedValueOnce(null)
    .mockResolvedValueOnce({ die: 12, adjustment: 0, damage: null });
  const turn = activeTurn();
  await expect(quickStrike(turn)).rejects.toThrow("Manual");
  await quickStrike(turn, "auto");
  expect(input).not.toHaveBeenCalled();
  expect(ruling).toHaveBeenLastCalledWith(expect.anything(), expect.anything(),
    expect.objectContaining({ target: expect.stringContaining(target.id) }), true);
  expect(combat.update).not.toHaveBeenCalled();
  expect(target.actor.system.hp.value).toBe(20);

  await quickStrike(turn, "auto");
  const pool = ["1d20", "1d20", "1d6", "1d6", "1d100"];
  expect(rolls).toEqual([...pool, ...pool]);
  expect(target.actor.system.hp.value).toBe(16);
  expect(flags.get("events")).toMatchObject([{ kind: "strike", targets: [target.id], phase: "done" }]);
  expect(flags.get("turns.r2.caster").entries).toMatchObject([{ kind: "standard", committed: true }]);
});

it("asks for the target in assisted mode and never infers one across risky terrain", async () => {
  const { input, rolls, scene } = fixture();
  await quickStrike(activeTurn(), "assisted");
  expect(input).toHaveBeenCalledOnce();
  scene.walls.set("wall", {});
  await quickStrike(activeTurn(), "auto");
  expect(input).toHaveBeenCalledTimes(2);
  expect(rolls).toEqual([]);
});

it("opens the condition fields on selection in the native battle form", async () => {
  const { input, flags, source, target } = fixture();
  foundry.applications.handlebars = { renderTemplate: async () => "<section></section>" };
  const command = { value: "strike", addEventListener: (_, refresh) => { command.refresh = refresh; } };
  const duration = {};
  const status = { querySelector: () => duration };
  input.mockImplementationOnce(async ({ render }) => {
    render(null, { element: { querySelector: key => key.includes("command") ? command : { closest: () => status } } });
    expect(status.hidden).toBe(true);
    command.value = "status";
    command.refresh();
    expect(status.open).toBe(true);
    expect(duration.disabled).toBe(false);
    return { command: "status", source: source.id, target: target.id, condition: "prone", duration: 2 };
  });
  await battleMenu(activeTurn(), "assisted");
  expect(input).toHaveBeenCalledOnce();
  expect(flags.get("events")).toMatchObject([{ kind: "status", effect: { kind: "prone", end: { round: 4 } } }]);
});

it("P16.5A-R1 enforces wild shape casting in the normal menu, including Natural Spell removal",async()=>{
  const {source,input}=fixture();
  const a=source.actor;
  a.items=[];
  a.system.activePolymorph={source:"wild:batch",mechanics:{meld:true}};
  await expect(castMenu(activeTurn(),"manual","shield")).rejects.toThrow();
  expect(input).not.toHaveBeenCalled();
  const feat={type:"feat",visible:true,testUserPermission:()=>true,system:{contentId:"naturalSpell"}};
  a.items.push(feat);
  input.mockResolvedValueOnce({choice:0}).mockImplementationOnce(async()=>{
    feat.system.enabled=false;
    return {cl:5,dc:15};
  });
  await expect(castMenu(activeTurn(),"manual","shield")).rejects.toThrow();
  expect(input).toHaveBeenCalledTimes(2);
  expect(a.update).not.toHaveBeenCalled();
});

it("keeps the public cast entry step-by-step and merges native assisted parameters into the spell picker", async () => {
  const { confirm, input, source } = fixture("magic-missile");
  source.actor.system.spellSlots["wizard-1"] = slot(2, ["shield", "magic-missile"], "wizard", 1);
  input.mockResolvedValueOnce({ choice: 0 }).mockResolvedValueOnce(null);
  await castMenu(activeTurn());
  expect(input).toHaveBeenCalledTimes(2);
  expect(input.mock.calls[0][0].content).not.toContain('name="cl"');
  expect(input.mock.calls[1][0].content).toContain('name="cl"');

  const choice = { value: "0", addEventListener: (_, refresh) => { choice.refresh = refresh; } };
  const params = {};
  input.mockImplementationOnce(async ({ content, render }) => {
    expect(content).toContain('name="choice"');
    const option = name => [...content.matchAll(/<option value="(\d+)">([^<]+)<\/option>/g)]
      .find(([, , label]) => label.includes(name))[1];
    render(null, { element: { querySelector: key => key.includes("choice") ? choice : params } });
    choice.value = option("Magic Missile");
    choice.refresh();
    expect(params.innerHTML).toContain('name="mopponent"');
    choice.value = option("Shield");
    choice.refresh();
    expect(params.innerHTML).toContain("Shield defense");
    expect(params.innerHTML).not.toContain('name="mopponent"');
    return { choice: choice.value, cl: 5, dc: 15 };
  });
  await castMenu(activeTurn(), "assisted");
  expect(input).toHaveBeenCalledTimes(3);
  expect(confirm).toHaveBeenCalledOnce();
});

it("auto casts a sole deterministic self-buff with one final preview and preserves the debit", async () => {
  const { combat, confirm, flags, input, rolls, source } = fixture();
  confirm.mockImplementationOnce(async ({ content }) => {
    expect(content).toContain("caster");
    expect(content).toContain("CL 5");
    expect(content).toContain("Reborn.Magic.commit");
    expect(combat.update).not.toHaveBeenCalled();
    return false;
  }).mockResolvedValueOnce(true);
  await castMenu(activeTurn(), "auto");
  expect(source.actor.system.spellSlots["wizard-1"].spent).toEqual([]);
  await castMenu(activeTurn(), "auto");
  expect(input).not.toHaveBeenCalled();
  expect(confirm).toHaveBeenCalledTimes(2);
  expect(rolls).toEqual([]);
  expect(flags.get("events")).toMatchObject([{ kind: "cast", targets: [source.id], phase: "done",
    magic: { spell: "shield", grants: [{ rounds: 50 }] } }]);
  expect(flags.get("turns.r2.caster").entries).toMatchObject([{ kind: "standard", committed: true }]);
  expect(source.actor.system.spellSlots["wizard-1"].spent).toMatchObject([{ spell: "shield" }]);
});

it("requires parameters for a sole auto spell that still needs a target and rolls", async () => {
  const { input, confirm, rolls } = fixture("magic-missile");
  await castMenu(activeTurn(), "auto");
  expect(input).toHaveBeenCalledOnce();
  expect(input.mock.calls[0][0].content).toContain('name="mopponent"');
  expect(confirm).not.toHaveBeenCalled();
  expect(rolls).toEqual([]);
});

it("rejects changed caster statistics at the sole auto spell's final confirmation", async () => {
  const { combat, confirm, source } = fixture();
  confirm.mockImplementationOnce(async () => {
    source.actor.system.battle.level++;
    return true;
  });

  await expect(castMenu(activeTurn(), "auto")).rejects.toThrow("StaleTurn");
  expect(combat.update).not.toHaveBeenCalled();
  expect(source.actor.system.spellSlots["wizard-1"].spent).toEqual([]);
});

it("does not announce or debit a quick cast when GM authority is lost during confirmation",async()=>{
  const {combat,confirm,source}=fixture();
  const signal=vi.spyOn(lifecycle,"battleSignal");
  confirm.mockImplementationOnce(async()=>{game.socket.connected=false;return true;});
  await expect(castMenu(activeTurn(),"auto")).rejects.toThrow("Unavailable");
  expect(signal).not.toHaveBeenCalled();
  expect(combat.update).not.toHaveBeenCalled();
  expect(source.actor.system.spellSlots["wizard-1"].spent).toEqual([]);
});
