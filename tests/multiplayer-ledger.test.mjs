import { afterEach, expect, it, vi } from "vitest";
import { useTechnique, usesLeft } from "../src/lab/actions";
import { reverse } from "../src/lab/battle-ledger";
import { events, statuses } from "../src/lab/battle-state";
import { authorizeIntent, sendIntent, settleIntent } from "../src/lab/intents";
import { travel } from "../src/lab/movement";
import { afterPrivateRefresh, initPrivateEvents, privateReceiptSnapshot, projectedLog,
  readyForPrivate, receiptEvent } from "../src/lab/private-events";
import { activeStances } from "../src/lab/relations";
import { activeTurn, canSpend } from "../src/lab/turn";
import { energyTypes } from "../src/rules/mitigation";

const scope = "pf1-reborn";
const id = n => String(n).padStart(16, "0");

afterEach(async () => {
  await new Promise(resolve => setTimeout(resolve, 0));
  vi.unstubAllGlobals();
});

class Collection extends Map {
  [Symbol.iterator]() { return this.values(); }
}

function documentData(data, flags = {}) {
  return {
    ...data, flags: { [scope]: flags },
    getFlag(namespace, path) {
      return path.split(".").reduce((node, key) => node?.[key], this.flags[namespace]);
    },
    async update(patch) {
      for (const [path, value] of Object.entries(patch)) {
        const keys = path.split("."), key = keys.pop();
        const parent = keys.reduce((node, name) => node[name] ??= {}, this);
        parent[key] = structuredClone(value);
      }
      return this;
    }
  };
}

function table() {
  const gm = { id: id(1), role: 4, isGM: true, active: true };
  const player = { id: id(2), isGM: false, active: true };
  const scene = {
    id: id(3), tokens: new Collection(), walls: new Collection(), regions: new Collection(),
    grid: { size: 100, distance: 5, type: 1, units: "ft" }, levels: { size: 1 },
    dimensions: { sceneRect: { contains: (x, y) => x >= 0 && x < 600 && y >= 0 && y < 600 } }
  };
  const profiles = [
    { id: id(4), name: "A", style: "main", bonus: 9, faces: 8, flat: 5, range: 0 },
    { id: id(5), name: "B", style: "main", bonus: 8, faces: 8, flat: 4, range: 0 },
    { id: id(6), name: "C", style: "bow", bonus: 6, faces: 6, flat: 0, range: 60 }
  ].map(p => ({
    ability: "manual", count: 1, threshold: 19, multiplier: 2, reach: 5, minimum: 5,
    type: "piercing", enhancement: 0, tags: [], parts: [], ...p
  }));
  const [a, b, c] = profiles;
  const turns = [true, false].map((owned, i) => {
    const hp = owned ? 36 : 100, actorId = id(7 + i), name = owned ? "Fighter" : "Boss";
    const equipped = () => profiles.find(p => p.id === system.loadout.active);
    // Foundry fixtures supply the prepared sheet statistics; switching still writes the active loadout.
    const system = {
      hp: { value: hp, max: hp, temp: 0 }, ac: 18, defenses: { flat: 18 }, dr: 0, speed: 30,
      battle: { ref: 3, sr: 0, level: 4, reach: 5, minimum: 5 }, spellSlots: {},
      energy: Object.fromEntries(energyTypes.map(key => [key, { resistance: 0, immune: false }])),
      loadout: { active: owned ? a.id : "", profiles: owned ? profiles : [], bab: 4, bypass: "none" },
      get attack() { return { base: equipped()?.bonus ?? 0, morale: 0, markedMorale: 0 }; },
      get damage() {
        const { count = 0, faces = 6, flat = 0, threshold = 19, multiplier = 2 } = equipped() ?? {};
        return { count, faces, flat, threshold, multiplier, extraD6: 0 };
      },
      get magic() { return { bow: equipped()?.style === "bow", enhancement: 0 }; }
    };
    const actor = documentData({
      id: actorId, uuid: `Actor.${actorId}`, name, type: owned ? "character" : "npc", system,
      isOwner: owned, hasPlayerOwner: owned, isToken: false, prototypeToken: { hidden: false },
      items: new Collection(), render() {}, testUserPermission: user => user.isGM || owned && user === player
    });
    const token = {
      id: id(9 + i), actorId, actor, actorLink: true, parent: scene, name, disposition: owned ? 1 : -1,
      x: i * 100, y: 0, elevation: 0, width: 1, height: 1,
      async move(point) { Object.assign(this, point); return this; },
      movement: { id: "step", animation: { ended: Promise.resolve() } }
    };
    token.object = { document: token, isVisible: true };
    scene.tokens.set(token.id, token);
    return { id: id(11 + i), actor, token, initiative: 20 - i * 10 };
  });
  const [fighter, boss] = turns;
  const item = { id: id(13), parent: boss.actor, type: "feat", name: "Frightful display",
    system: { technique: { template: "special", action: "standard", uses: 2, save: "ref", dc: 14,
      fail: { condition: "shaken", rounds: 1 } } } };
  boss.actor.items.set(item.id, item);
  const combat = documentData({
    id: id(14), scene, started: true, active: true, round: 1, turn: 0, combatant: fighter, turns,
    async nextTurn() {
      this.turn = (this.turn + 1) % this.turns.length;
      if (this.turn === 0) this.round++;
      this.combatant = this.turns[this.turn];
    }
  }, { turnTracker: "test" });
  const journal = { id: "RebornLedger0001", pack: "world.rebornledger" };
  let vault = documentData(journal, { economyV1: [], combatPrivate: {} });
  const pack = {
    documentName: "JournalEntry", locked: false, metadata: { packageType: "world" },
    ownership: { PLAYER: "NONE", TRUSTED: "NONE", ASSISTANT: "NONE" },
    testUserPermission: () => false, getDocument: async key => key === vault.id ? vault : undefined
  };
  const messages = new Collection(), hooks = new Map(), dice = [];
  let nextId = 100;
  const randomID = () => id(nextId++);
  gm.targets = new Set([fighter.token.object]);
  player.targets = new Set([boss.token.object]);
  const settings = { labGM: gm.id, settlement: "auto", flow: "auto", house: { entries: [] } };
  vi.stubGlobal("CONST", { USER_ROLES: { GAMEMASTER: 4 }, GRID_TYPES: { SQUARE: 1 } });
  vi.stubGlobal("game", {
    ready: true, user: gm, users: new Collection([[gm.id, gm], [player.id, player]]),
    actors: new Collection(turns.map(p => [p.actor.id, p.actor])), scenes: { active: scene },
    combat, combats: [combat], messages, socket: { connected: true },
    packs: new Collection([[journal.pack, pack]]),
    settings: { get: (namespace, key) => namespace === scope ? settings[key] : key === "messageMode" ? "blind" : undefined },
    i18n: { lang: "en", localize: key => key }
  });
  const errors = vi.fn();
  vi.stubGlobal("ui", { notifications: { info() {}, error: errors }, chat: { async updateMessage() {} } });
  vi.stubGlobal("Hooks", { on: (name, listener) => hooks.set(name, listener) });
  vi.stubGlobal("document", { createElement: () => ({ children: [], append(node) { this.children.push(node); } }) });
  vi.stubGlobal("foundry", {
    utils: { randomID, escapeHTML: String },
    applications: { api: { DialogV2: { confirm: async () => true } } },
    dice: { Roll: class {
      constructor(formula) { this.formula = formula; }
      async evaluate() {
        const roll = dice.shift();
        expect(roll?.[0]).toBe(this.formula);
        this.total = roll[1];
        this.dice = [{ faces: Number(this.formula.slice(2)), values: [this.total] }];
        return this;
      }
    } },
    documents: { ChatMessage: { async create(data) {
      const message = {
        ...data, id: randomID(), author: game.user, rolls: [],
        get isContentVisible() { return this.whisper.includes(game.user.id); },
        getFlag: (namespace, key) => data.flags[namespace]?.[key]
      };
      messages.set(message.id, message);
      return message;
    } } }
  });
  initPrivateEvents();
  async function request(action) {
    game.user = player;
    try { await sendIntent(fighter.actor, action); }
    finally { game.user = gm; }
    const message = [...messages.values()].at(-1);
    await settleIntent(message);
    return message.id;
  }
  async function reloadPrivate() {
    vault = documentData(journal, structuredClone(vault.flags[scope]));
    const ready = new Promise(resolve => afterPrivateRefresh(resolve));
    hooks.get("ready")();
    expect(readyForPrivate(combat)).toBe(false);
    await ready;
    expect(readyForPrivate(combat)).toBe(true);
  }
  return { combat, fighter, boss, item, gm, player, a, b, c, dice, errors, request, reloadPrivate };
}

it.each(["strike","full"])("rejects a dry %s intent both before whisper and at GM approval",async kind=>{
  const {fighter,a,gm,player}=table(),actor=fighter.actor;
  a.group=`weapon_${a.id}`;
  actor.system.battle.strikes=2;
  const gear=(key,fields)=>({id:key,name:key,type:"gear",parent:actor,isOwner:true,visible:true,
    testUserPermission:()=>true,getFlag:()=>undefined,system:{kind:"gear",carried:true,quantity:1,...fields}});
  actor.items.set(a.id,gear(a.id,{equipped:true,details:{category:"weapon",ammo:"arrows"}}));
  const ammo=gear(id(45),{contentId:"weapon-arrows",details:{category:"loot",maximum:20,charges:1}});
  if(kind==="full")actor.items.set(ammo.id,ammo);
  game.user=player;
  await expect(sendIntent(actor,{kind,scheme:a.id})).rejects.toThrow("Blocked");
  expect(game.messages.size).toBe(0);
  ammo.system.details.charges=2;
  actor.items.set(ammo.id,ammo);
  await sendIntent(actor,{kind,scheme:a.id});
  game.user=gm;
  const msg=[...game.messages.values()].at(-1);
  expect(()=>authorizeIntent(msg)).not.toThrow();
  actor.items.delete(ammo.id);
  expect(()=>authorizeIntent(msg)).toThrow("Blocked");
});

it("pins the authorized ammunition stack on the private attack receipt only",async()=>{
  const {fighter,combat,a,dice,request}=table(),actor=fighter.actor;
  a.group=`weapon_${a.id}`;
  const gear=(key,fields)=>({id:key,name:key,type:"gear",parent:actor,isOwner:true,visible:true,
    testUserPermission:()=>true,getFlag:()=>undefined,system:{kind:"gear",carried:true,quantity:1,...fields}});
  actor.items.set(a.id,gear(a.id,{equipped:true,details:{category:"weapon",ammo:"arrows"}}));
  actor.items.set(id(45),gear(id(45),{contentId:"weapon-arrows"}));
  dice.push(["1d20",10],["1d20",10],[`1d${a.faces}`,3],[`1d${a.faces}`,2],["1d100",100]);
  await request({kind:"strike",scheme:a.id});
  expect(events(combat).at(-1).card.itemId).toBe(id(45));
  expect(JSON.stringify(projectedLog(combat))).not.toContain(id(45));
});

it("B05 commits five rounds, reverses and replays round four, and reloads the private ledger", async () => {
  const { combat, fighter, boss, item, gm, player, a, b, c, dice, errors, request, reloadPrivate } = table();
  const hp = () => boss.actor.system.hp.value;
  const left = () => usesLeft(boss.actor, item);
  const counter = () => boss.actor.getFlag(scope, `techniqueUses.${item.id}`);
  const tail = () => events(combat).at(-1);
  const standard = { kind: "standard", diagonals: 0, seen: [], committed: true };
  function expectStandard(event) {
    const turn = activeTurn();
    expect(event.cost).toMatchObject({ key: turn.key, before: { entries: [] }, after: [standard] });
    expect(combat.getFlag(scope, turn.key)).toEqual(turn.state);
    expect(turn.state.entries).toEqual([standard]);
    expect(canSpend(turn, "standard")).toBe(false);
  }
  function expectFear(shaken) {
    for (const user of [gm, player]) {
      game.user = user;
      try { expect([...statuses(combat, fighter.id)]).toEqual(shaken ? ["shaken"] : []); }
      finally { game.user = gm; }
    }
  }
  async function attack(scheme, die, damageDie, total, loss, expectedHP) {
    const before = events(combat).length;
    const damage = `1d${scheme.faces}`;
    dice.push(["1d20", die], ["1d20", 10], [damage, damageDie], [damage, 2], ["1d100", 100]);
    const requestId = await request({ kind: "strike", scheme: scheme.id });
    expect(dice).toEqual([]);
    expect(events(combat)).toHaveLength(before + 1);
    const event = tail();
    expect(event).toMatchObject({
      kind: "strike", private: true, phase: "done", request: requestId, schemeId: scheme.id,
      source: fighter.id, targets: [boss.id], clock: { round: combat.round, turn: 0, anchor: fighter.id },
      results: { [boss.id]: { hit: loss > 0, damage: [{ type: "physical", amount: loss }] } }
    });
    expect(event.summary).toMatch(new RegExp(`^${die} [^\\n]+ = ${total}$`, "m"));
    expect(event.changes.map(({ id, hp }) => [id, hp])).toEqual(loss ? [[boss.id, -loss]] : []);
    expect(boss.actor.getFlag(scope, `m1Writes.${event.id}`)).toBe(loss ? "done" : undefined);
    expect(hp()).toBe(expectedHP);
    expectStandard(event);
    return event;
  }
  async function display(saveDie, saved, priorIds) {
    dice.push(["1d20", saveDie]);
    await useTechnique(boss.actor, item.id);
    expect(dice).toEqual([]);
    const event = tail();
    expect(event).toMatchObject({
      kind: "cast", private: true, phase: "done", source: boss.id, targets: [fighter.id], changes: [],
      clock: { round: combat.round, turn: 1, anchor: boss.id },
      results: { [fighter.id]: { saved, damage: [] } },
      technique: { item: item.id, before: { rest: null, ids: priorIds } }
    });
    expect(event.summary).toContain(`${saveDie} + 3 / DC 14`);
    expectStandard(event);
    expect(counter()).toEqual({ rest: null, ids: [...priorIds, event.id] });
    expect(left()).toBe(1 - priorIds.length);
    return event;
  }

  expect([hp(), left()]).toEqual([100, 2]);
  await attack(a, 10, 4, 19, 9, 91);
  await request({ kind: "end" });
  expect(combat.combatant).toBe(boss);
  const failed = await display(5, false, []);
  expect(failed.magic.grants).toMatchObject([{ subject: fighter.id, condition: "shaken", rounds: 1 }]);
  expectFear(true);

  await combat.nextTurn();
  expectFear(true);
  await attack(a, 10, 4, 17, 0, 91);
  await request({ kind: "end" });
  expect([combat.round, combat.turn]).toEqual([2, 1]);
  expectFear(false);

  await combat.nextTurn();
  await request({ kind: "stance", key: "power", enabled: true });
  expect(activeStances(combat, fighter.id)).toEqual(["power"]);
  const powerHit = await attack(a, 11, 3, 18, 12, 79);
  expect(powerHit.committedStances).toEqual(["power"]);
  await request({ kind: "end" });
  const saved = await display(12, true, [failed.id]);
  expect(saved.magic.grants).toEqual([]);
  await reloadPrivate();
  expect(tail()).toEqual(saved);
  expect(left()).toBe(0);
  expectFear(false);

  await combat.nextTurn();
  expect(activeStances(combat, fighter.id)).toEqual([]);
  await request({ kind: "switch", scheme: b.id });
  const original = await attack(b, 10, 4, 18, 8, 71);
  await reverse(combat, original.id);
  expect(hp()).toBe(79);
  expect(tail()).toMatchObject({ id: original.id, phase: "undone" });
  expect(boss.actor.getFlag(scope, `m1Writes.${original.id}`)).toBe("undone");
  expect(activeTurn().state).toEqual({ revision: original.cost.revision + 1, entries: [] });
  expect(canSpend(activeTurn(), "standard")).toBe(true);
  expect(left()).toBe(0);
  const replay = await attack(b, 10, 4, 18, 8, 71);
  expect(replay.id).not.toBe(original.id);
  expect(replay.request).not.toBe(original.request);
  expect(replay.card.id).not.toBe(original.card.id);
  await request({ kind: "end" });
  await travel(activeTurn(), "step", { x: 100, y: 0, dx: 1, dy: 0, cells: 1 });
  expect(boss.token.x).toBe(200);
  expect(activeTurn().state.entries.map(entry => entry.kind)).toEqual(["step"]);

  await combat.nextTurn();
  await request({ kind: "switch", scheme: c.id });
  const ranged = await attack(c, 12, 5, 18, 5, 66);
  expect(ranged.ranged).toBe(true);
  await request({ kind: "end" });
  const log = events(combat);
  await expect(useTechnique(boss.actor, item.id)).rejects.toMatchObject({ code: "NoSlots" });
  expect(events(combat)).toEqual(log);
  expect(activeTurn().state.entries).toEqual([]);
  await combat.nextTurn();

  await reloadPrivate();
  const receipts = (await privateReceiptSnapshot()).map(receiptEvent);
  expect(receipts).toHaveLength(log.length);
  expect(receipts.find(e => e.id === original.id)).toEqual(original);
  expect(events(combat).find(e => e.id === original.id)).toEqual({ ...original, phase: "undone" });
  expect(tail()).toEqual(ranged);
  expect(counter()).toEqual({ rest: null, ids: [failed.id, saved.id] });
  expect(left()).toBe(0);
  expectFear(false);
  for (const user of [gm, player]) {
    game.user = user;
    expect([hp(), fighter.actor.system.hp.value, activeTurn().combat.round]).toEqual([66, 36, 6]);
    expect(activeTurn().state.entries).toEqual([]);
  }
  const shared = events(combat);
  expect(shared).toEqual(projectedLog(combat));
  expect(shared.find(e => e.id === failed.id)).toMatchObject({
    kind: "ruling", source: "", targets: [], changes: [], summary: "GM",
    clock: { round: 1, turn: 1, anchor: boss.id },
    playerEffects: [{ subject: fighter.id, condition: "shaken", rounds: 1, bonuses: [] }]
  });
  expect(shared.find(e => e.id === original.id)?.phase).toBe("undone");
  for (const event of shared) {
    for (const field of ["results", "magic", "technique", "cost", "card", "request"]) {
      expect(event).not.toHaveProperty(field);
    }
    expect(event.changes).toEqual([]);
  }
  game.user = gm;
  expect(errors).not.toHaveBeenCalled();
});
