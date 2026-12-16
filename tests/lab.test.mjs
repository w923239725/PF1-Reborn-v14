import { afterEach, expect, it, vi } from "vitest";
import { initLab } from "../src/lab/foundry";
import * as attackUI from "../src/lab/attack";
import { spatialStamp } from "../src/lab/stamp";
import { mapStamp } from "../src/lab/space";
import { emptyDefense } from "../src/defense/model";

afterEach(() => {
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

function setup() {
  const hooks = {};
  const gm = { id: "G".repeat(16), name: "GM", isGM: true, active: true };
  const pc = { id: "P".repeat(16), name: "PC", isGM: false };
  const source = { id: "A".repeat(16), type: "character", name: "Test", testUserPermission: u => u === pc };
  const scene = { id: "S".repeat(16), tokens: [],levels:{size:1},walls:{size:0},regions:{size:0},
    grid:{size:100,distance:5,type:1,units:"ft"} };
  scene.tokens.get = id => scene.tokens.find(t => t.id === id);
  const actor = {
    id: "N".repeat(16), type: "npc", uuid: "token.actor", isOwner: true, isToken: true,
    system: { hp: { value: 10, temp: 0 } }, flags: {},
    getFlag: (_, key) => actor.flags[key],
    update: vi.fn(async changes => {
      if ("system.hp.value" in changes) actor.system.hp.value = changes["system.hp.value"];
      if ("system.hp.temp" in changes) actor.system.hp.temp = changes["system.hp.temp"];
      for (const [key, value] of Object.entries(changes)) {
        if (key.startsWith("flags.")) actor.flags[key.slice("flags.pf1-reborn.".length)] = value;
      }
      return actor;
    })
  };
  const token = {
    id: "T".repeat(16), name: "Target", actor, parent: scene, x:100,y:0,width:1,height:1,elevation:0,
    toObject: () => ({ delta: {} }),
    delta: { toObject: () => actor },
    update: changes => actor.update(Object.fromEntries(
      Object.entries(changes).map(([key, value]) => [key.replace(/^delta\./, "").replace(".==","."), value])
    ))
  };
  actor.token = token;
  scene.tokens.push(token,{id:"O".repeat(16),actor:source,parent:scene,actorLink:true,x:0,y:0,width:1,height:1,elevation:0});
  const messages = new Map();
  const scenes = Object.assign([scene], { active: scene, get: id => id === scene.id ? scene : undefined });
  const confirm = vi.fn(async () => true);
  const error = vi.fn();
  const announcements = [];
  vi.stubGlobal("Hooks", { on: (name, handler) => { hooks[name] = handler; } });
  vi.stubGlobal("CONST", { USER_ROLES: { GAMEMASTER: 4 }, GRID_TYPES:{SQUARE:1} });
  vi.stubGlobal("game", {
    user: gm, users: new Map([[gm.id, gm], [pc.id, pc]]), data: { users: [] },
    actors: new Map([[source.id, source]]), messages, scenes, socket: { connected: true },
    settings: { register() {}, get: () => gm.id }, i18n: { localize: key => key, format: key => key }
  });
  vi.stubGlobal("foundry", {
    applications: { api: { DialogV2: { confirm } } },
    utils: { escapeHTML: s => s, flattenObject: obj => obj, setProperty: (obj, k, v) => { obj[k] = v; } }
  });
  vi.stubGlobal("ui", { notifications: { info: v => announcements.push(v), error } });
  vi.stubGlobal("document", { createElement: () => ({ dataset: {}, addEventListener(_, cb) { this.click = cb; } }) });
  initLab();
  const render = (id, kind) => {
    if (!messages.has(id)) messages.set(id, {
      id, author: pc, whisper: [gm.id], isContentVisible: true,
      rolls: kind === "attack" ? [{ formula: "1d20", total: 11 }] : [],
      getFlag: () => ({ kind, source: source.id, token: token.id, scene: scene.id, base: actor.id })
    });
    let button;
    hooks.renderChatMessageHTML(messages.get(id), { append: b => { button = b; } });
    return button;
  };
  return { hooks, actor, token, source, render, confirm, announcements, error };
}

it("records misses without overwriting HP or the last reversible damage", async () => {
  const { actor, source, render } = setup();
  source.system = { attack: { base: 5, morale: 1, markedMorale: 2 } };
  source.getFlag = () => "other-token";
  actor.system.ac = 18;
  vi.spyOn(attackUI, "adjudicate").mockResolvedValue({ die: 11, adjustment: 0, damage: 7 });
  await render("a".repeat(16)).click();
  await render("b".repeat(16), "attack").click();
  expect(actor.flags.labHead).toBe("a".repeat(16));
  expect(actor.system.hp.value).toBe(8);
  expect(actor.update.mock.calls[1][0]).not.toHaveProperty("system.hp.value");
  expect(actor.flags[`labReceipts.${"b".repeat(16)}`]).toMatchObject({
    status: "resolved", loss: 0, attack: { total: 17, hit: false }
  });
});

it.each([true,false])("uses the GM's hidden roll for a player request, even with a supplied d100: %s",async forged=>{
  const {actor,source,token,render,error}=setup();
  const origin=token.parent.tokens[1],scene=token.parent;
  Object.assign(origin,{disposition:1});token.disposition=-1;
  source.uuid=`Actor.${source.id}`;source.getFlag=()=>null;
  source.system={attack:{base:5,morale:0,markedMorale:0},damage:{count:1,faces:6,flat:2,extraD6:0,threshold:20,multiplier:2},
    hp:{value:20,temp:0},battle:{level:5},magic:{enhancement:0}};
  Object.assign(actor.system,{ac:12,defenses:{flat:12},battle:{},magic:{},dr:0,defenseArray:{...emptyDefense,conceal:20}});
  const turns=[origin,token].map((token,i)=>({id:`p${i}`,token,actor:token.actor}));
  const c=game.combat={id:"test",round:2,turn:0,started:true,active:true,turns,combatant:turns[0],
    getFlag:(_,k)=>k==="turnTracker"?"enabled":undefined};
  game.combats=[c];
  const button=render("z".repeat(16),"attack"),message=[...game.messages.values()][0];
  const data=message.getFlag();
  const spatial=JSON.stringify([c.id,c.round,c.turn,...[origin,token].map(t=>[t.id,t.level,t.elevation,t.x,t.y,t.width,t.height]),
    undefined,undefined,mapStamp(scene)]);
  message.getFlag=()=>({...data,mode:"normal",damageType:"physical",spatial:spatialStamp(spatial)});
  message.rolls=[20,20,6,6,...(forged?[100]:[])].map(faces=>{
    const total=faces===100?100:faces===6?4:14;
    return {formula:`1d${faces}`,dice:[{faces,values:[total]}],total};
  });
  const evaluate=vi.fn(async()=>({total:13}));
  foundry.dice={Roll:class {constructor(formula){expect(formula).toBe("1d100")} evaluate=evaluate}};
  const review=vi.spyOn(attackUI,"adjudicate").mockResolvedValue(null);
  await button.click();
  expect(error).not.toHaveBeenCalled();
  expect(evaluate).toHaveBeenCalledWith({allowInteractive:false});
  expect(review.mock.calls[0][0].tactics).toMatchObject({conceal:20,percentile:13});
  expect(actor.update).not.toHaveBeenCalled();
});

it("refuses to apply the preview when AC changes during review", async () => {
  const { actor, source, render, error } = setup();
  source.system = { attack: { base: 5, morale: 1, markedMorale: 2 } };
  source.getFlag = () => actor.uuid;
  actor.system.ac = 18;
  vi.spyOn(console, "error").mockImplementation(() => {});
  vi.spyOn(attackUI, "adjudicate").mockImplementation(async () => {
    actor.system.ac = 19;
    return { die: 11, adjustment: 0, damage: 4 };
  });
  await render("c".repeat(16), "attack").click();
  expect(error).toHaveBeenCalledWith("Reborn.Lab.Conflict");
  expect(actor.update).not.toHaveBeenCalled();
});

it("keeps a second request reviewable across rerender and reverses a committed change without browser storage", async () => {
  const { render, hooks, actor, token, confirm } = setup();
  const first = "1".repeat(16);
  const second = "2".repeat(16);
  const a = render(first);
  render(second);
  await a.click();
  expect(actor.system.hp.value).toBe(8);
  expect(render(first).disabled).toBe(true);
  initLab();
  await render(second).click();
  expect(actor.system.hp.value).toBe(6);
  expect(confirm).toHaveBeenCalledTimes(2);
  token.hidden = true;
  let undo;
  hooks.renderCreatureSheet({ actor }, { querySelector: () => ({
    querySelector: () => null, querySelectorAll: () => [], append: b => { undo = b; }
  }) });
  await undo.click({ detail: 1 });
  expect(actor.system.hp.value).toBe(8);
  expect(render(second).disabled).toBe(true);
  expect(actor.flags[`labReceipts.${second}`].status).toBe("undone");
});

it("revokes undo on edits to the actor or its token, but not on a name change", async () => {
  const { render, hooks, actor, token } = setup();
  await render("3".repeat(16)).click();
  const hp = { "system.hp.value": 9 };
  const change = { "delta.system.hp.value": 9 };
  const rename = { name: "Other" };
  hooks.preUpdateActor(actor, hp);
  hooks.preUpdateActor(actor, rename);
  hooks.preUpdateToken(token, change);
  expect(hp["flags.pf1-reborn.labHead"]).toBeNull();
  expect(change["delta.flags.pf1-reborn.labHead"]).toBeNull();
  const temp = { "system.hp.temp": 3 };
  hooks.preUpdateActor(actor, temp);
  expect(temp["flags.pf1-reborn.labHead"]).toBeNull();
  expect(rename).toEqual({ name: "Other" });
});

it("marks a GM report undone even if the original request was removed",()=>{
  const {actor,hooks}=setup();
  const id="y".repeat(16);
  actor.flags[`labReceipts.${id}`]={status:"undone"};
  game.combats=[];
  const append=vi.fn();
  hooks.renderChatMessageHTML({isContentVisible:true,whisper:[game.user.id],
    getFlag:(_,k)=>k==="attackReport"?id:undefined},{append});
  expect(append).toHaveBeenCalledWith("Reborn.Lab.Undone");
});

it("reverses mixed inherited HP and a private token pool in a single token update", async () => {
  const { render, hooks, actor, token } = setup();
  actor.system.hp.temp = 1;
  token.baseActor = { system: { hp: { value: 10, temp: 4 } } };
  token.delta.toObject = () => ({ system: { hp: { temp: 1 } } });
  const id = "8".repeat(16);
  await render(id).click();
  expect(actor.system.hp).toEqual({ value: 9, temp: 0 });
  token.delta.toObject = () => actor;
  token.update = vi.fn(async changes => {
    actor.system.hp = { value: token.baseActor.system.hp.value, temp: changes["delta.system.hp.==temp"] };
    token.delta.toObject = () => ({ system: { hp: { temp: actor.system.hp.temp } } });
    actor.flags.labHead = changes["delta.flags.pf1-reborn.labHead"];
    actor.flags[`labReceipts.${id}`] = changes[`delta.flags.pf1-reborn.labReceipts.${id}`];
    return token;
  });
  let undo;
  hooks.renderCreatureSheet({ actor }, { querySelector: () => ({
    querySelector: () => null, querySelectorAll: () => [], append: button => { undo = button; }
  }) });
  await undo.click({ detail: 1 });
  expect(token.update).toHaveBeenCalledTimes(1);
  expect(token.update.mock.calls[0][0]).toMatchObject({
    "delta.system.hp.-=value": null, "delta.system.hp.==temp": 1,
    [`delta.flags.pf1-reborn.labReceipts.${id}`]: { status: "undone", absorbed: 1 }
  });
  expect(actor.system.hp).toEqual({ value: 10, temp: 1 });
});

it("restores an inherited HP value by deleting only its override and persisting the reversal", async () => {
  const { render, hooks, actor, token } = setup();
  const id = "6".repeat(16);
  token.baseActor = { system: { hp: { value: 10, temp: 0 } } };
  token.delta.toObject = () => ({ system: {} });
  await render(id).click();
  token.delta.toObject = () => actor;
  token.update = vi.fn(async changes => {
    expect(changes["delta.system.hp.-=value"]).toBeNull();
    actor.system.hp.value = token.baseActor.system.hp.value;
    token.delta.toObject = () => ({ system: {} });
    actor.flags.labHead = changes["delta.flags.pf1-reborn.labHead"];
    actor.flags[`labReceipts.${id}`] = changes[`delta.flags.pf1-reborn.labReceipts.${id}`];
    return token;
  });
  let undo;
  hooks.renderCreatureSheet({ actor }, { querySelector: () => ({
    querySelector: () => null, querySelectorAll: () => [], append: b => { undo = b; }
  }) });
  await undo.click({ detail: 1 });
  expect(token.update).toHaveBeenCalledTimes(1);
  expect(actor.flags[`labReceipts.${id}`].status).toBe("undone");
  expect(actor.flags.labHead).toBeNull();
});

it("rechecks source ownership on approval and never reports a vetoed write as successful", async () => {
  const { render, source, actor, confirm, announcements, error } = setup();
  const log = vi.spyOn(console, "error").mockImplementation(() => {});
  try {
    confirm.mockImplementationOnce(async () => {
      source.testUserPermission = () => false;
      return true;
    });
    await render("4".repeat(16)).click();
    expect(actor.update).not.toHaveBeenCalled();
    expect(error).toHaveBeenCalledWith("Reborn.Lab.Invalid");
    source.testUserPermission = () => true;
    actor.update.mockResolvedValueOnce(undefined);
    await render("5".repeat(16)).click();
    expect(error).toHaveBeenCalledWith("Reborn.Lab.Uncertain");
    expect(announcements).toEqual([]);
  } finally {
    log.mockRestore();
  }
});
