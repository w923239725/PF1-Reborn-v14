import { afterEach, expect, it, vi } from "vitest";
import { requestItemUse } from "../src/content/requests";
import { combatPrivate } from "../src/economy/ledger";
import { actionBar, useTechnique } from "../src/lab/actions";
import { reverse } from "../src/lab/battle-ledger";
import { replaceCombatSizes } from "../src/character/stature";
import { targetBonuses } from "../src/defense/state";
import { events, statuses } from "../src/lab/battle-state";
import { initCards } from "../src/lab/cards";
import { activeTurn } from "../src/lab/turn";
import { energyTypes } from "../src/rules/mitigation";

const scope = "pf1-reborn";
let combatNumber = 0;
const nextTick = () => new Promise(resolve => setImmediate(resolve));

afterEach(async () => {
  await new Promise(resolve => setTimeout(resolve, 0));
  vi.unstubAllGlobals();
});

class Collection extends Map {
  [Symbol.iterator]() { return this.values(); }
}

function documentData(data, flags = {}) {
  return {
    ...data, flags: { [scope]: flags }, writes: [],
    getFlag(namespace, path) {
      return path.split(".").reduce((node, key) => node?.[key], this.flags[namespace]);
    },
    async update(patch) {
      this.writes.push(structuredClone(patch));
      for (const [path, value] of Object.entries(patch)) {
        const keys = path.split(".");
        const key = keys.pop();
        const parent = keys.reduce((node, name) => node[name] ??= {}, this);
        parent[key] = structuredClone(value);
      }
      return this;
    }
  };
}

const dom = {
  createElement() {
    const listeners = new Map(), children = [];
    return {
      ownerDocument: this, children, dataset: {}, style: {},
      get lastElementChild() { return children.at(-1); },
      append(...nodes) { children.push(...nodes); },
      addEventListener(type, listener) { listeners.set(type, listener); },
      async click() { await listeners.get("click")?.(); }
    };
  }
};
const descendants = root => [root, ...root.children.flatMap(descendants)];
const control = (root, key) => descendants(root).find(node => node.dataset.reborn === key);

function fixture(settlement = "auto") {
  const scene = {
    id: "scene", tokens: new Collection(), grid: { type: 1, distance: 5, size: 100, units: "ft" },
    walls: new Collection(), regions: new Collection(),
    levels: new Collection([["floor", { id: "floor", elevation: { bottom: 0, top: 20 } }]])
  };
  const permission = user => user.isGM;
  const actors = new Collection();
  function participant(id, name, x) {
    const actor = documentData({
      id, name, uuid: `Actor.${id}`, type: "npc", visible: true, isOwner: true, isToken: false,
      prototypeToken: { hidden: false }, testUserPermission: permission, items: new Collection(),
      system: {
        hp: { max: 20, value: 20, temp: 0 }, lastRest: null, ac: 10, defenses: {},
        battle: { sr: 0, level: 7, dc: 17 }, magic: { armor: 0, shield: 0, favored: 0 }, spellSlots: {},
        energy: Object.fromEntries(energyTypes.map(key => [key, {resistance:0,immune:false}]))
      }
    });
    const token = {
      id: `${id}Token`, name, parent: scene, actor, actorId: id, actorLink: true,
      x, y: 0, width: 1, height: 1, elevation: 0, level: "floor"
    };
    token.object = { document: token, isVisible: true };
    scene.tokens.set(token.id, token);
    actors.set(id, actor);
    return { id: `${id}Combatant`, actor, token, initiative: x ? 10 : 20 };
  }
  const source = participant("source", "Invoker", 0), target = participant("target", "Defender", 100);
  const item = {
    id: "customTechnique1", name: "Test technique", parent: source.actor, type: "feat",
    visible: true, testUserPermission: permission,
    system: { technique: {
      template: "special", uses: 2, parts: [{ type: "untyped", count: 1, faces: 6, flat: 2 }],
      fail: { condition: "shaken", rounds: 1 }
    } }
  };
  source.actor.items.set(item.id, item);
  const combat = documentData({
    id: String(++combatNumber).padStart(16, "0"), active: true, started: true, round: 1,
    turn: 0, combatant: source, turns: [source, target]
  }, { turnTracker: "test", events: [] });
  const gm = { id: "gm", role:4, isGM: true, active: true, targets: new Set([target.token.object]) };
  const player = { id: "player", isGM: false, active: true, targets: new Set() };
  const vault = documentData({ id: "RebornLedger0001" }, { economyV1: [], combatPrivate: {} });
  const pack = {
    documentName: "JournalEntry", locked: false, metadata: { packageType: "world" },
    ownership: { PLAYER: "NONE", TRUSTED: "NONE", ASSISTANT: "NONE" },
    testUserPermission: () => false, getDocument: async id => id === vault.id ? vault : undefined
  };
  const settings = { "core.messageMode": "blind", [`${scope}.labGM`]: gm.id, [`${scope}.settlement`]: settlement };
  const messages = new Collection(), hooks = new Map(), rendered = new Map();
  const dialogs = [], errors = [], rolls = [];
  vi.stubGlobal("game", {
    ready: true, user: gm, users: new Collection([[gm.id, gm], [player.id, player]]),
    actors, messages, combat, combats: [combat], scenes: { active: scene }, socket: { connected: true },
    packs: new Collection([["world.rebornledger", pack]]),
    settings: { register() {}, get: (namespace, key) => settings[`${namespace}.${key}`] },
    i18n: { lang: "en", localize: key => key }
  });
  vi.stubGlobal("CONST", { USER_ROLES:{GAMEMASTER:4}, GRID_TYPES: { SQUARE: 1 } });
  vi.stubGlobal("Hooks", { on: (name, listener) => hooks.set(name, listener) });
  function render(message) {
    const html = dom.createElement();
    hooks.get("renderChatMessageHTML")(message, html);
    return html;
  }
  vi.stubGlobal("ui", {
    notifications: { error: text => errors.push(text), info() {} },
    chat: { async updateMessage(message) { rendered.set(message.id, render(message)); } }
  });
  let id = 0;
  vi.stubGlobal("foundry", {
    utils: { escapeHTML: String, randomID: () => String(++id).padStart(16, "0") },
    applications: { api: { DialogV2: {
      confirm: options => new Promise(answer => dialogs.push({ options, answer })),
      input: options => new Promise(answer => dialogs.push({ options, answer }))
    } } },
    dice: { Roll: class {
      constructor(formula) { this.formula = formula; }
      async evaluate() {
        rolls.push(this.formula);
        this.total = 4;
        return this;
      }
    } },
    documents: { ChatMessage: {
      async create(data) {
        const message = {
          ...data, id: foundry.utils.randomID(), author: game.user,
          get isContentVisible() { return this.whisper.includes(game.user.id); },
          getFlag(namespace, key) { return this.flags[namespace]?.[key]; }
        };
        messages.set(message.id, message);
        return message;
      }
    } }
  });
  initCards();
  return {
    source, target, item, gm, player, combat, vault, settings, dialogs, errors, messages, rolls, rendered, render,
    request: () => requestItemUse(source.actor.id, item.id, [target.token.id]),
    async answer(value) {
      dialogs.at(-1).answer(value);
      // requestItemUse only returns an acknowledgement; drain the asynchronous review.
      await nextTick();
    }
  };
}

function expectUnwritten(f) {
  for (const doc of [f.combat, f.source.actor, f.target.actor]) expect(doc.writes).toEqual([]);
  for (const patch of f.vault.writes) for (const [key,raw] of Object.entries(patch)) {
    expect(key).toMatch(/^flags\.pf1-reborn\.combatPrivate\.card_[a-zA-Z0-9]{16}_[a-zA-Z0-9]{16}$/);
    expect(JSON.parse(raw)).toMatchObject({state:"review",first:0});
  }
  expect(events(f.combat)).toEqual([]);
  expect(f.target.actor.system.hp.value).toBe(20);
}

function expectNoProposal(f) {
  expectUnwritten(f);
  expect(f.rolls).toEqual([]);
  expect(f.messages.size).toBe(0);
}

async function expectCommitted(f, message) {
  const log = events(f.combat);
  expect(log).toHaveLength(1);
  const [event] = log;
  expect(event).toMatchObject({
    kind: "cast", private: true, phase: "done", gm: f.gm.id,
    source: f.source.id, targets: [f.target.id], card: { id: message.id, first: 0, count: 1, total: 1 },
    changes: [{ id: f.target.id, hp: -6 }]
  });
  const stored = await combatPrivate();
  expect(JSON.parse(stored[f.combat.id + event.id])).toEqual(event);
  expect(f.target.actor.system.hp.value).toBe(14);
  expect(statuses(f.combat, f.target.id).has("shaken")).toBe(true);
  expect(f.source.actor.getFlag(scope, `techniqueUses.${f.item.id}`)).toEqual({ rest: null, ids: [event.id] });
  expect(activeTurn().state).toMatchObject({ revision: 1, entries: [{ kind: "standard", committed: true }] });
  expect(control(f.render(message), "applyCard")).toBeUndefined();
}

it("applies target slots once to a custom attack, bypasses DR, and restores the first hit and charge",async()=>{
  const {source,target,item,combat}=fixture();
  Object.assign(source.actor.system,{npcScores:{cha:18}});
  Object.assign(target.actor.system,{dr:90,ac:11,hp:{value:60,max:60,temp:0}});
  Object.assign(item.system.technique,{attack:"normal",parts:[{type:"physical",count:1,faces:6,flat:2},{type:"cold",count:1,faces:4,flat:0}]});
  for (const [kind,attack,damage] of [["smite",0,0],["favored",2,2],["custom",1,3]]) {
    combat.flags[scope].events.push({id:kind,kind:"ruling",phase:"done",clock:{round:1,turn:0},source:source.id,targets:[target.id],
      binding:{owner:source.actor.uuid,recipient:target.actor.uuid,scheme:"",
        slot:{kind,target:target.id,enabled:true,type:"",special:true,attack,damage}}});
  }
  await useTechnique(source.actor,item.id);
  const e=events(combat).at(-1);
  expect(e.smites).toEqual(["smite"]);
  expect(e.results[target.id]).toMatchObject({hit:true,damage:[{type:"physical",amount:25},{type:"cold",amount:4}]});
  expect(target.actor.system.hp.value).toBe(31);
  expect(targetBonuses(combat,source,target).first).toBe(0);
  await reverse(combat,e.id);
  expect(target.actor.system.hp.value).toBe(60);
  expect(targetBonuses(combat,source,target).first).toBe(7);
  expect(source.actor.getFlag(scope,`techniqueUses.${item.id}`).ids).toEqual([]);
});
it.each([false,true])("applies combat drain to a custom SLA with ward=%s",async ward=>{
  const {source,target,item,combat}=fixture();
  item.system.technique={template:"sla",spell:"magic-missile",cl:5,dc:15,uses:1};
  target.actor.system.battle.sr=8;
  if(ward)source.actor.system.timed={entries:[{kind:"spell",key:"death-ward",id:"a".repeat(16),level:5,end:200}]};
  replaceCombatSizes(new Map(),new Map([[source.actor.uuid,2]]));
  try {
    await useTechnique(source.actor,item.id);
    expect(events(combat).at(-1).results[target.id].resisted).toBe(!ward);
  } finally {replaceCombatSizes(new Map())}
});
it("does not consume a mirror on a natural one with a custom attack",async()=>{
  const f=fixture();
  f.combat.flags[scope].events.push({id:"images",phase:"done",clock:{round:1,turn:0},source:f.target.id,targets:[f.target.id],
    images:{owner:f.target.actor.uuid,count:2,end:{round:3,turn:0}}});
  Object.assign(f.item.system.technique,{attack:"normal",bonus:7});
  foundry.dice.Roll.prototype.evaluate=async function(){this.total=1;return this};
  await useTechnique(f.source.actor,f.item.id);
  const event=events(f.combat).at(-1);
  expect(event.results[f.target.id].hit).toBe(false);
  expect(event.imageHits).toBeUndefined();
});
it("never rolls SR against the source of a custom ability",async()=>{
  const {source,item,combat,gm,rolls}=fixture();
  gm.targets=new Set([source.token.object]);
  source.actor.system.battle.sr=90;
  item.system.technique={template:"special",sr:true,cl:2,fail:{rounds:1,condition:"prone"}};
  await useTechnique(source.actor,item.id);
  expect(rolls).not.toContain("1d20");
  expect(events(combat).at(-1).results[source.id].resisted).toBeUndefined();
  expect(statuses(combat,source.id).has("prone")).toBe(true);
});
it.each([["declines", false], ["closes", null]])("does not roll or write when the GM %s the MCP prompt", async (_, decision) => {
  const f = fixture();
  await expect(requestItemUse(f.source.actor.id, f.item.id)).resolves.toEqual({
    status: "pending", requestId: expect.stringMatching(/\S/)
  });
  expect(f.dialogs).toHaveLength(1);
  await f.answer(decision);
  expectNoProposal(f);
  expect(f.errors).toEqual([]);
});

it("shows implicit map targets and refuses a changed selection before rolling", async () => {
  const f = fixture();
  await requestItemUse(f.source.actor.id, f.item.id);
  expect(f.dialogs[0].options.content).toContain(f.target.token.name);
  f.gm.targets.clear();
  await f.answer(true);
  expectNoProposal(f);
  expect(f.errors).toEqual(["Reborn.Lab.Manual"]);
});

it("does not queue exhausted, malformed or manual-only techniques", async () => {
  const f = fixture();
  f.source.actor.flags[scope].techniqueUses = { [f.item.id]: {rest:null,ids:["a","b"]} };
  await expect(f.request()).rejects.toThrow("Manual");
  f.item.system.technique = {template:"special",manual:"Ask the GM"};
  await expect(f.request()).rejects.toThrow("Manual");
  f.item.system.technique = {};
  await expect(f.request()).rejects.toThrow("Manual");
  expect(f.dialogs).toEqual([]);
  expectNoProposal(f);
});

it.each(["not-registered","silent-image","enlarge-person","resist-energy"])(
  "rejects an unsupported innate spell %s before acknowledging or prompting", async spell => {
    const f = fixture();
    f.item.system.technique = {template:"sla",spell,uses:2,cl:7,dc:17};
    await expect(f.request()).rejects.toThrow("Manual");
    expect(f.dialogs).toEqual([]);
    expectNoProposal(f);
  });

it.each([["fireball",0],["cure-light-wounds",2],["haste",1]])(
  "rejects impossible innate %s target counts or missing DC scores up front", async (spell,count) => {
    const f = fixture();
    f.item.system.technique = {template:"sla",spell,cl:7,dc:17,...(count===1 && {ability:"cha"})};
    f.gm.targets.clear();
    const ids=[f.target.token.id,f.source.token.id].slice(0,count);
    await expect(requestItemUse(f.source.actor.id,f.item.id,ids)).rejects.toThrow("Manual");
    expect(f.dialogs).toEqual([]);
    expectNoProposal(f);
  });
it("allows an innate self spell without a map selection",async()=>{
  const f=fixture();
  f.gm.targets.clear();
  f.item.system.technique={template:"sla",spell:"shield",cl:3,dc:12};
  await expect(requestItemUse(f.source.actor.id,f.item.id)).resolves.toMatchObject({status:"pending"});
  await f.answer(false);
  expectNoProposal(f);
});

it.each([false,true])("requires final device confirmation in an auto world (apply: %s)", async apply => {
  const f = fixture();
  const recipe = {kind:"potion",slot:"none",cl:5,book:"wizard",spell:"haste",base:0,
    enhancement:0,equivalent:0,fixed:0,additional:0,component:0,custom:0,missing:0};
  const potion = documentData({...f.item,type:"gear",name:"Haste potion",_stats:{modifiedTime:1},
    system:{quantity:2,carried:true,product:{recipe,charges:1}}});
  f.source.actor.items.set(potion.id,potion);
  f.gm.targets = new Set([f.source.token.object]);
  await requestItemUse(f.source.actor.id,potion.id,[f.source.token.id]);
  await f.answer(true);
  await f.answer({id:potion.id});
  await f.answer({});
  expect(f.errors).toEqual([]);
  expect(f.dialogs.at(-1).options.content).toContain("Reborn.Magic.commitDevice");
  expectNoProposal(f);
  expect(potion.writes).toEqual([]);
  await f.answer(apply);
  expect(f.errors).toEqual([]);
  expect(potion.system.quantity).toBe(apply?1:2);
  expect(potion.writes).toHaveLength(Number(apply));
  if (apply) expect(events(f.combat)).toMatchObject([{phase:"done",magic:{item:{id:potion.id}}}]);
  else expectNoProposal(f);
});

it.each(["book_disabled","banned","missingSource"])("blocks an owned %s resource before the real MCP request queue",async state=>{
  const f=fixture(),key=`${scope}.governance`;
  game.settings.settings=new Map([[key,{}]]);
  f.item.system.contentId=state==="missingSource"?"absent--stride":"leadership";
  f.settings[key]={disabledBooks:state==="book_disabled"?["crb"]:[],disabledPacks:[],
    bans:state==="banned"?[{kind:"content",id:"leadership",reason:"Not at this table"}]:[]};
  await expect(f.request()).rejects.toMatchObject({code:"Blocked"});
  expect(f.dialogs).toEqual([]);
  expect(f.source.actor.items.get(f.item.id)).toBe(f.item);
  expectNoProposal(f);
});
it("rechecks governance after the GM prompt, before rolling or consuming the already owned item",async()=>{
  const f=fixture(),key=`${scope}.governance`;
  game.settings.settings=new Map([[key,{}]]);
  f.settings[key]={disabledBooks:[],disabledPacks:[],bans:[]};
  f.item.system.contentId="leadership";
  await expect(f.request()).resolves.toMatchObject({status:"pending"});
  f.settings[key].disabledBooks.push("crb");
  const log=vi.spyOn(console,"error").mockImplementation(()=>{});
  try {await f.answer(true);} finally {log.mockRestore();}
  expect(f.errors).toEqual(["Reborn.Lab.Blocked"]);
  expectNoProposal(f);
});
it("only allows one outstanding MCP request per combat and releases the gate after cancellation", async () => {
  const f = fixture();
  const [first, second] = [f.request(), f.request()];
  const result = await first;
  expect(result).toEqual({ status: "pending", requestId: expect.any(String) });
  await expect(second).rejects.toMatchObject({ code: "Pending" });
  expect(f.dialogs).toHaveLength(1);
  expectNoProposal(f);
  await f.answer(false);

  const retry = await f.request();
  expect(retry).toEqual({ status: "pending", requestId: expect.any(String) });
  expect(retry.requestId).not.toBe(result.requestId);
  expect(f.dialogs).toHaveLength(2);
  await f.answer(false);
  expectNoProposal(f);
});

it("rejects a player before opening any review dialog", async () => {
  const f = fixture();
  game.user = f.player;
  await expect(f.request()).rejects.toMatchObject({ code: "Unavailable" });
  expect(f.dialogs).toEqual([]);
  expectNoProposal(f);
});

it.each([
  ["the turn advances", f => f.combat.round++, "StaleTurn"],
  ["the player takes over", f => { game.user = f.player; }, "Unavailable"],
  ["the GM untargets the requested token", f => f.gm.targets.clear(), "Manual"]
])("revalidates the MCP request if %s before approval", async (_, change, code) => {
  const f = fixture();
  await f.request();
  change(f);
  await f.answer(true);
  expect(f.errors).toEqual([`Reborn.Lab.${code}`]);
  expectNoProposal(f);
});

async function approve(f) {
  const result = await f.request();
  expect(result).toEqual({ status: "pending", requestId: expect.stringMatching(/\S/) });
  expect(f.dialogs).toHaveLength(1);
  for (const text of [result.requestId, f.source.token.name, f.item.name, f.target.token.name]) {
    expect(f.dialogs[0].options.content).toContain(text);
  }
  expectNoProposal(f);
  await f.answer(true);

  expect(f.errors).toEqual([]);
  expectUnwritten(f);
  expect(f.rolls).toEqual(["1d6"]);
  expect(f.messages.size).toBe(1);
  const [message] = f.messages.values();
  expect(message.author).toBe(f.gm);
  expect(message.whisper).toEqual([f.gm.id]);
  const html = f.rendered.get(message.id);
  expect(descendants(html).map(node => node.textContent)).toContain("Pending damage 6");
  const apply = control(html, "applyCard");
  expect(apply).toBeDefined();
  return { message, apply };
}

it("shows only the final capped healing in the current detail, preserving the original preview separately",async()=>{
  const f=fixture("chat");
  f.item.system.technique={template:"sla",spell:"cure-light-wounds",cl:3,uses:2};
  f.target.actor.system.hp.value=10;
  await useTechnique(f.source.actor,f.item.id);
  const m=f.messages.values().next().value;
  const edit=control(f.rendered.get(m.id),"adjust").click();
  await f.answer({healing:13,reason:"GM"});
  await edit;
  const card=JSON.parse(f.vault.getFlag(scope,`combatPrivate.card_${f.combat.id}_${m.id}`));
  expect(card.original[0].healing).toBe(4);
  expect(card.lines[0].detail).toContain("+10 HP");
  expect(card.lines[0].detail).not.toContain("+4");
});
it("keeps prone from a corrected Grease save until cleared instead of expiring with the spell",async()=>{
  const f=fixture("chat");
  f.item.system.technique={template:"sla",spell:"grease",cl:3,save:"ref",dc:12,uses:2};
  f.target.actor.system.battle.ref=12;
  await useTechnique(f.source.actor,f.item.id);
  const message=f.messages.values().next().value;
  const edit=control(f.rendered.get(message.id),"adjust").click();
  await f.answer({saved:"no",reason:"GM"});
  await edit;
  await control(f.rendered.get(message.id),"applyCard").click();
  const e=events(f.combat).at(-1);
  expect(e.magic.grants[0]).toMatchObject({condition:"prone",rounds:null});
  expect(e.magic.end).toBeUndefined();
  f.combat.round=40;
  expect(statuses(f.combat,f.target.id).has("prone")).toBe(true);
});

it.each(["auto","chat"])("in a %s world only a second GM action commits an MCP technique, exactly once", async mode => {
  const f = fixture(mode);
  const { message, apply } = await approve(f);

  game.user = f.player;
  expect(control(f.render(message), "applyCard")).toBeUndefined();
  await apply.click(); // A retained control still needs current GM authority.
  expect(f.errors).toEqual(["Reborn.Lab.Unavailable"]);
  expectUnwritten(f);

  game.user = f.gm;
  const second = control(f.render(message), "applyCard");
  await Promise.all([apply.click(), second.click()]);
  expect(f.errors).toEqual(["Reborn.Lab.Unavailable", "Reborn.Lab.Conflict"]);
  await expectCommitted(f, message);
  const writes = [f.combat, f.vault, f.source.actor, f.target.actor].map(doc => doc.writes.length);
  await apply.click();
  expect([f.combat, f.vault, f.source.actor, f.target.actor].map(doc => doc.writes.length)).toEqual(writes);
  await expectCommitted(f, message);
  expect(f.rolls).toEqual(["1d6"]);
});

it.each(["sla","spell"])("keeps MCP %s effects pending in auto mode", async kind => {
  const f = fixture();
  if (kind === "sla") {
    f.item.system.technique = {template:"sla",spell:"haste",uses:2,cl:7,dc:17};
  } else {
    f.item.type = "spell";
    f.item.system = {contentId:"haste"};
    f.source.actor.system.spellSlots["bard-3"] = {capacity:2,known:["haste"],prepared:[],spent:[]};
  }
  await f.request();
  await f.answer(true);
  if (kind === "spell") {
    expect(f.dialogs).toHaveLength(2);
    await f.answer({choice:"0",cl:7,dc:17,[`t${f.target.id}`]:true});
  }
  expect(f.errors).toEqual([]);
  expectUnwritten(f);
  expect(f.messages.size).toBe(1);
  expect(control([...f.rendered.values()][0], "applyCard")).toBeDefined();
});

it("rejects the original apply button after the reviewed turn expires", async () => {
  const f = fixture();
  const { message, apply } = await approve(f);
  f.combat.round++;
  await apply.click();
  expect(f.errors).toEqual(["Reborn.Lab.StaleTurn"]);
  expect(control(f.render(message), "applyCard")).toBeUndefined();
  expectUnwritten(f);
});

it("keeps the native tracker usable when the first ability has a broken receipt",()=>{
  const f=fixture(),actor=f.source.actor,html=dom.createElement();
  actor.flags[scope].techniqueUses={[f.item.id]:{ids:"bad"}};
  actor.items.set("other",{...f.item,id:"other",name:"Healthy"});
  const warn=vi.spyOn(console,"warn").mockImplementation(()=>{});
  try {
    actionBar(html,actor,true);
    expect(descendants(html).filter(n=>n.dataset.reborn==="technique").map(n=>n.textContent)).toEqual(["Healthy (2)"]);
    expect(control(html,"fullAttack")).toBeDefined();
    expect(warn).toHaveBeenCalledOnce();
    expectUnwritten(f);
  } finally {warn.mockRestore();}
});

it.each(["auto", "chat"])("preserves native technique controls in a %s world", async settlement => {
  const f = fixture(settlement);
  const html = dom.createElement();
  actionBar(html, f.source.actor);
  await control(html, "technique").click();
  expect(f.dialogs).toEqual([]);
  expect(f.errors).toEqual([]);
  expect(f.rolls).toEqual(["1d6"]);
  expect(f.messages.size).toBe(1);
  const [message] = f.messages.values();
  if (settlement === "chat") {
    expectUnwritten(f);
    await control(f.rendered.get(message.id), "applyCard").click();
  }
  await expectCommitted(f, message);
});
