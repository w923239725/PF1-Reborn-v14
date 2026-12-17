import { afterEach, expect, it, vi } from "vitest";
import { initLab, request } from "../src/lab/foundry";
import * as attackUI from "../src/lab/attack";
import { writerEpoch } from "../src/lab/authority";
import { spatialStamp } from "../src/lab/stamp";
import { mapStamp } from "../src/lab/space";
import { emptyDefense } from "../src/defense/model";
import { initialSurvival } from "../src/depth/rules";
import { liveGrants, pool } from "../src/spells/effects";

afterEach(() => {
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

function roll(faces, total) {
  return { formula: `1d${faces}`, dice: [{ faces, values: [total] }], total };
}

function setup() {
  const hooks = {};
  const gm = { id: "G".repeat(16), name: "GM", isGM: true, active: true };
  const pc = { id: "P".repeat(16), name: "PC", isGM: false };
  const source = {
    id: "A".repeat(16), type: "character", name: "Test", isOwner: true, getFlag: () => undefined,
    testUserPermission: u => u === pc,
    system: {
      attack: { base: 5, morale: 0, markedMorale: 0 },
      damage: { count: 1, faces: 6, flat: -2, extraD6: 0, threshold: 20, multiplier: 2 }
    }
  };
  const scene = { id: "S".repeat(16), tokens: [],levels:{size:1},walls:{size:0},regions:{size:0},
    grid:{size:100,distance:5,type:1,units:"ft"} };
  scene.tokens.get = id => scene.tokens.find(t => t.id === id);
  const actor = {
    id: "N".repeat(16), type: "npc", uuid: "token.actor", isOwner: true, isToken: true,
    system: { hp: { value: 10, temp: 0 }, ac: 12, dr: 0 }, flags: {},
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
    id: "T".repeat(16), name: "Target", actorId: actor.id, actor, parent: scene, x:100,y:0,width:1,height:1,elevation:0,
    toObject: () => ({ delta: {} }),
    delta: { toObject: () => actor },
    update: changes => actor.update(Object.fromEntries(
      Object.entries(changes).map(([key, value]) => [key.replace(/^delta\./, "").replace(".==","."), value])
    ))
  };
  actor.token = token;
  const origin={id:"O".repeat(16),actor:source,parent:scene,actorLink:true,x:0,y:0,width:1,height:1,elevation:0};
  scene.tokens.push(token,origin);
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
  vi.stubGlobal("document", { createElement: () => ({
    dataset: {}, append() {}, addEventListener(_, cb) { this.click = cb; }
  }) });
  const adjudicate = vi.spyOn(attackUI, "adjudicate").mockImplementation(async facts => ({
    die: facts.die, adjustment: 0, damage: facts.pool ? null : 2
  }));
  initLab();
  const render = (id, { die = 14, oldRoll = false, unrolled = false } = {}) => {
    if (!messages.has(id)) {
      const combat = game.combat;
      const spatial = JSON.stringify([combat?.id,combat?.round,combat?.turn,
        ...[origin,token].map(t=>[t.id,t.level,t.elevation,t.x,t.y,t.width,t.height]),
        undefined,combat?.getFlag("pf1-reborn","orderRevision"),mapStamp(scene)]);
      const data = { source: source.id, token: token.id, scene: scene.id, base: actor.id, epoch: writerEpoch(),
        ...(!unrolled && { kind: "attack" }),
        ...(!unrolled && !oldRoll && { mode: "normal", damageType: "physical", spatial: spatialStamp(spatial) })
      };
      messages.set(id, {
        id, author: pc, whisper: [gm.id], isContentVisible: true,
        rolls: unrolled ? [] : oldRoll ? [roll(20,die)] : [roll(20,die),roll(20,11),roll(6,4),roll(6,3)],
        getFlag: (_, key) => key === "labRequest" ? data : undefined
      });
    }
    let button;
    hooks.renderChatMessageHTML(messages.get(id), { append: el => {
      if (el?.className === "reborn-review") button = el;
    } });
    return button;
  };
  return { hooks, actor, token, source, pc, render, confirm, adjudicate, announcements, error };
}

function playerAttack({ started = false, hp = 10, temp = 0, flat = -4, ownHP = false,stable=false,energy="physical" } = {}) {
  const { hooks, actor: originalActor, token: originalToken, source, error } = setup();
  const { parent: scene } = originalToken;
  const origin = scene.tokens[1];
  const baseSystem = {
    hp: { value: hp, temp }, nonlethal: 2, survival: {...structuredClone(initialSurvival),stable},
    magic:{armor:0,shield:0},energy:{fire:{resistance:0,immune:false}},
    ac: 12, npcScores: { con: 10 }, battle: { level: 2 }, dr: 0
  };
  const baseActor = { id: originalActor.id, type: "npc", system: baseSystem };
  const gm = game.user;
  gm.role = CONST.USER_ROLES.GAMEMASTER;
  const pc = [...game.users.values()].find(u => !u.isGM);
  Object.assign(source, {
    uuid: `Actor.${source.id}`, isOwner: true, getFlag: () => undefined,
    system: {
      hp:{value:15,temp:0,max:15},battle:{threatens:false},magic:{bow:false,enhancement:0},
      attack: { base: 5, morale: 0, markedMorale: 0 },
      damage: { count: 1, faces: 6, flat, extraD6: 0, threshold: 20, multiplier: 2 }
    }
  });
  if (started) {
    const turns = [origin, originalToken].map((token, i) => ({ id: `combatant${i}`, token, actor: token.actor }));
    game.combat = { id: "c".repeat(16), round: 1, turn: 0, active: true, started: true, turns,
      combatant: turns[0], getFlag: (_, key) => key === "turnTracker" ? null : undefined, update: vi.fn() };
    game.combats = [game.combat];
  }
  function load(overrides = {}, flags = {}) {
    const actor = { ...originalActor, flags, getFlag: (_, key) => key==="labReceipts"?
      Object.fromEntries(Object.entries(flags).filter(([k])=>k.startsWith("labReceipts."))):flags[key] };
    const reset = () => {
      actor.system = {
        ...baseSystem, ...overrides,
        hp: { ...baseSystem.hp, ...overrides.hp },
        survival: { ...baseSystem.survival, ...overrides.survival }
      };
    };
    reset();
    const token = {
      ...originalToken, actor, actorId: baseActor.id, actorLink: false, baseActor,
      delta: { toObject: () => ({ system: structuredClone(overrides) }) },
      update: vi.fn(async changes => {
        for (const [path, value] of Object.entries(changes)) {
          const prefix = "delta.flags.pf1-reborn.";
          if (path.startsWith(prefix)) flags[path.slice(prefix.length)] = structuredClone(value);
          if (!path.startsWith("delta.system.")) continue;
          const fields = path.slice("delta.system.".length).split(".");
          const key = fields.pop();
          const parent = fields.reduce((obj, part) => obj[part] ??= {}, overrides);
          if (key.startsWith("-=")) delete parent[key.slice(2)];
          else parent[key.replace(/^==/, "")] = structuredClone(value);
        }
        reset();
        return token;
      })
    };
    actor.token = token;
    scene.tokens[0] = token;
    if (started) Object.assign(game.combat.turns[1], { token, actor });
    return { actor, token };
  }
  let target = load(ownHP ? { hp: { value: hp, temp } } : {});
  const id = "H4".repeat(8);
  const receiptKey = `labReceipts.${id}`;
  const dice = [14, 11, 4, 3];
  foundry.dice = { Roll: class {
    constructor(formula) { this.formula = formula; }
    async evaluate() {
      this.total = dice.shift();
      this.dice = [{ faces: Number(this.formula.split("d")[1]), values: [this.total] }];
      return this;
    }
  } };
  foundry.documents = { ChatMessage: { create: async data => {
    const message = { ...data, id, author: game.user, isContentVisible: true,
      getFlag: (scope, key) => data.flags[scope]?.[key] };
    game.messages.set(id, message);
    return message;
  } } };
  vi.spyOn(console, "error").mockImplementation(() => {});
  function reviewButton() {
    let button;
    hooks.renderChatMessageHTML(game.messages.get(id), { append: el => {
      if (el?.className === "reborn-review") button = el;
    } });
    return button;
  }
  return {
    id, receiptKey, error, reviewButton,
    get actor() { return target.actor; },
    get token() { return target.token; },
    async approve() {
      game.user = pc;
      pc.targets = new Set([{ document: target.token, isVisible: true }]);
      await request(source, "normal", energy);
      game.user = gm;
      await reviewButton().click();
    },
    reload() {
      // Reconstruct both documents from persisted data, without a live preview or an update hook.
      target = load(target.token.delta.toObject().system, structuredClone(target.actor.flags));
      initLab();
    },
    async undo() {
      let button;
      hooks.renderCreatureSheet({ actor: target.actor }, { querySelector: () => ({
        querySelector: () => null, querySelectorAll: () => [], append: el => { button = el; }
      }) });
      await button.click({ detail: 1 });
    }
  };
}

function untrackedEffects(bonuses,offense=[],condition){
  const c=game.combat,[from,to]=c.turns;
  const grant=(subject,bonuses,condition)=>({caster:from.id,subject,spell:"test",rounds:null,bonuses,condition});
  const events=[{id:"ward",source:from.id,clock:{round:1,turn:0},phase:"done",kind:"cast",targets:[to.id],
    magic:{grants:[grant(to.id,bonuses),grant(from.id,offense,condition)]}}];
  c.getFlag=(_,key)=>key==="events"?events:undefined;
  return events;
}
it("uses shield, offense and prone tactics on the same attack with tracking disabled",async()=>{
  const lab=playerAttack({started:true,hp:2,flat:10});
  lab.actor.system.ac=15;
  untrackedEffects([{source:"shield",stat:"ac",type:"shield",value:4}],
    [{source:"bless",stat:"attack",type:"morale",value:1}],"prone");
  await lab.approve();
  expect(lab.error).not.toHaveBeenCalled();
  expect(attackUI.adjudicate.mock.calls[0][0]).toMatchObject({ac:19,morale:1,tactics:{sourceProne:true}});
  expect(lab.actor.system.hp.value).toBe(2);
  expect(lab.actor.system.survival.dead).toBeUndefined();
});
it("stops before GM approval rather than consuming an absorption pool with tracking off",async()=>{
  const lab=playerAttack({started:true,hp:2,flat:10,energy:"fire"});
  untrackedEffects([{source:"guard",stat:"absorb",type:"untyped",energy:"fire",value:8},
    {source:"resist",stat:"resist",type:"resistance",energy:"fire",value:5}]);
  const left=()=>pool(liveGrants(game.combat,"combatant1"),"absorb","fire")?.amount??0;
  await lab.approve();
  expect(lab.error).toHaveBeenCalledWith("Reborn.Lab.Manual");
  expect(attackUI.adjudicate).not.toHaveBeenCalled();
  expect(lab.token.update).not.toHaveBeenCalled();
  expect(lab.actor.system.hp.value).toBe(2);expect(left()).toBe(8);
});
it.each(["guidance","temp"])("never writes a shared %s debit on an independent target",async stat=>{
  const lab=playerAttack({started:true,flat:4});
  const bonuses=[{source:"private",stat,type:"competence",value:1}];
  untrackedEffects(stat==="temp"?bonuses:[],stat==="guidance"?bonuses:[]);
  await lab.approve();
  expect(lab.error).toHaveBeenCalledWith("Reborn.Lab.Manual");
  expect(attackUI.adjudicate).not.toHaveBeenCalled();
  expect(lab.token.update).not.toHaveBeenCalled();
  expect(lab.actor.flags[lab.receiptKey]).toBeUndefined();
});
it("rejects a consumption source discovered only during resolution",async()=>{
  const lab=playerAttack({started:true,flat:0});
  attackUI.adjudicate.mockImplementationOnce(async facts=>{
    facts.guidance={key:"private-event:origin",amount:1,stat:"guidance"};
    return {die:facts.die,adjustment:0,damage:null};
  });
  await lab.approve();
  expect(lab.error).toHaveBeenCalledWith("Reborn.Lab.Manual");
  expect(lab.token.update).not.toHaveBeenCalled();
});
it("replaces a legacy receipt on undo so recursive document merging cannot retain its private keys",async()=>{
  const lab=playerAttack({flat:0});
  await lab.approve();
  const old=lab.actor.flags[lab.receiptKey];
  old.uses=[{key:"prior-private:target",stat:"temp",amount:1}];
  old.attack.uses=old.uses;
  old.attack.tactics={space:"private position"};
  lab.reload();
  const update=lab.token.update,field=`delta.flags.pf1-reborn.labReceipts.${lab.id}`;
  lab.token.update=async changes=>{
    const values={...changes},replace=field.replace(`.${lab.id}`,`.==${lab.id}`);
    if (replace in values) {
      values[field]=values[replace];delete values[replace];
    } else if(field in values) {
      const prior=lab.actor.flags[lab.receiptKey],next=values[field];
      values[field]={...prior,...next,attack:{...prior.attack,...next.attack}};
    }
    return update(values);
  };
  await lab.undo();expect(lab.error).not.toHaveBeenCalled();
  expect(lab.actor.flags[lab.receiptKey].status).toBe("undone");
  expect(JSON.stringify(lab.actor.flags[lab.receiptKey])).not.toMatch(/uses|tactics|prior-private/);
});

it("reverses a reloaded two-HP legacy receipt without its original request or attack data", async () => {
  const lab = playerAttack({ temp: 1 });
  const receipt = {
    id: lab.id, gm: game.user.id, player: [...game.users.values()].find(u => !u.isGM).id,
    target: lab.actor.uuid, status: "applied", loss: 2, absorbed: 1, inherited: true, tempInherited: true
  };
  await lab.token.update({
    "delta.system.hp.==value": 9,
    "delta.system.hp.==temp": 0,
    "delta.flags.pf1-reborn.labHead": lab.id,
    [`delta.flags.pf1-reborn.${lab.receiptKey}`]: receipt
  });
  lab.reload();
  await lab.undo();

  expect(lab.error).not.toHaveBeenCalled();
  expect(lab.token.update).toHaveBeenCalledOnce();
  expect(lab.actor.system.hp).toMatchObject({ value: 10, temp: 1 });
  expect(lab.actor.flags.labHead).toBeNull();
  expect(lab.actor.flags[lab.receiptKey]).toEqual({ ...receipt, status: "undone" });
});

it.each(["defensive","expertise"])("checks %s on an attacker who is not the current combatant",async key=>{
  const lab=playerAttack({started:true,flat:5}),c=game.combat;
  const log=untrackedEffects([]);
  c.combatant=c.turns[1];c.turn=1;
  log.push({id:"off-turn",phase:"done",kind:"stance",clock:log[0].clock,source:c.turns[0].id,targets:[],stance:{key,enabled:true}});
  await lab.approve();
  expect(lab.error).toHaveBeenCalledWith("Reborn.Lab.Manual");
  expect(lab.token.update).not.toHaveBeenCalled();
});
it.each(["target","limb"])("does not invalidate a grapple when the recipient is its %s",async role=>{
  const lab=playerAttack({started:true,flat:12}),[from,to]=game.combat.turns;
  const log=untrackedEffects([]);
  const limb=role==="limb";
  log.push({id:"pair",kind:"grapple",phase:"done",clock:log[0].clock,source:limb?to.id:from.id,
    targets:[limb?from.id:to.id],limb});
  await lab.approve();
  expect(lab.error).toHaveBeenCalledWith("Reborn.Lab.Manual");
  expect(attackUI.adjudicate).not.toHaveBeenCalled();
  expect(lab.token.update).not.toHaveBeenCalled();
});
it.each(["creatureType","traits","undead"])("rejects a change to %s during approval without rerolling",async field=>{
  const lab=playerAttack({started:true,flat:2}),[from,to]=game.combat.turns;
  const log=untrackedEffects([]);
  lab.actor.system.creature={creatureType:"outsider",traits:["evil"]};
  const slot={kind:"favored",enabled:true,attack:2,damage:2,type:field==="traits"?"evil":"outsider",target:""};
  log.push({id:"mark",phase:"done",kind:"ruling",clock:log[0].clock,source:from.id,targets:[to.id],
    binding:{owner:from.actor.uuid,recipient:to.actor.uuid,slot}});
  attackUI.adjudicate.mockImplementationOnce(async facts=>{
    if(field==="undead")lab.actor.system.magic.undead=true;
    else lab.actor.system.creature[field]=field==="traits"?[]:"animal";
    return {die:facts.die,adjustment:0,damage:null};
  });
  await lab.approve();
  expect(attackUI.adjudicate).toHaveBeenCalledOnce();
  expect(lab.error).toHaveBeenCalledWith("Reborn.Lab.Conflict");
  expect(lab.token.update).not.toHaveBeenCalled();
});
it("seals an already lethal target on a zero-damage hit and restores only the new seal on undo",async()=>{
  const lab=playerAttack({hp:-10,flat:0});
  lab.actor.system.dr=10;
  await lab.approve();expect(lab.error).not.toHaveBeenCalled();
  expect(lab.actor.flags[lab.receiptKey]).toMatchObject({loss:0,status:"applied"});
  expect(lab.actor.system.survival.dead).toBe(true);
  lab.reload();await lab.undo();
  expect(lab.actor.system.survival.dead).toBeUndefined();
  expect(lab.actor.system.hp.value).toBe(-10);
});
it.each(["defensive","expertise"])("never charges the hit penalty for an uncommitted %s stance without its AC benefit",async key=>{
  const lab=playerAttack({started:true,flat:5});
  const log=untrackedEffects([]);
  log.push({id:"defend",phase:"done",kind:"stance",clock:log[0].clock,source:game.combat.turns[0].id,targets:[],
    stance:{key,enabled:true}});
  await lab.approve();
  expect(lab.error).toHaveBeenCalledWith("Reborn.Lab.Manual");
  expect(lab.token.update).not.toHaveBeenCalled();
});
it("rejects an untracked approval if a target binding changed while the GM was deciding",async()=>{
  const lab=playerAttack({started:true,flat:2});
  const [from,to]=game.combat.turns;
  const log=untrackedEffects([]);
  const slot={kind:"favored",enabled:true,attack:2,damage:2,type:"",target:to.id};
  log.push({id:"mark",phase:"done",kind:"ruling",clock:log[0].clock,source:from.id,targets:[to.id],
    binding:{owner:from.actor.uuid,recipient:to.actor.uuid,slot}});
  let adjusted;
  attackUI.adjudicate.mockImplementationOnce(async facts=>{
    adjusted=[facts.base,facts.pool.profile.flat];
    slot.enabled=false;
    return {die:facts.die,adjustment:0,damage:null};
  });
  await lab.approve();
  expect(adjusted).toEqual([7,4]);
  expect(lab.error).toHaveBeenCalledWith("Reborn.Lab.Conflict");
  expect(lab.token.update).not.toHaveBeenCalled();
});
it("keeps stability through temp-only damage and restores a local stability override after a real hit",async()=>{
  for(const temp of [4,0]){
    const lab=playerAttack({hp:-1,temp,flat:0});
    await lab.token.update({"delta.system.survival.stable":true});
    await lab.approve();expect(lab.error).not.toHaveBeenCalled();
    expect(lab.actor.system.survival.stable).toBe(temp===4);
    lab.reload();await lab.undo();
    expect(lab.token.delta.toObject().system.survival.stable).toBe(true);
    expect(lab.actor.system.hp).toMatchObject({value:-1,temp});
  }
});
it("invalidates an older combat receipt even for a zero-loss minimum hit",async()=>{
  const lab=playerAttack();lab.actor.flags.m1Head="old";
  await lab.approve();
  expect(lab.actor.flags.m1Head).toBeNull();expect(lab.actor.flags.labHead).toBe(lab.id);
});
it.each(["system.nonlethal","system.survival.dead","system.survival.-=dead","system.==survival.stable"])(
  "revokes both heads when %s changes on either update path",key=>{
    const {hooks,token,actor}=setup();
    Object.assign(actor.flags,{m1Head:"combat",labHead:"lab"});
    actor.system.survival={stable:true,...(key.includes("-=")&&{dead:true})};
    const patch={[key]:key.endsWith("stable")?false:key.includes("-=")?null:key==="system.nonlethal"?1:true};
    const delta={[`delta.${key}`]:patch[key]};
    hooks.preUpdateActor(actor,patch);hooks.preUpdateToken(token,delta);
    for(const field of ["m1Head","labHead"]){
      expect(patch[`flags.pf1-reborn.${field}`]).toBeNull();
      expect(delta[`delta.flags.pf1-reborn.${field}`]).toBeNull();
    }
  });
it.each([false,true])("real HP damage ends stability on a negative HP NPC and undo restores inheritance (started %s)",async started=>{
  const lab=playerAttack({started,hp:-1,temp:1,flat:0,stable:true});
  await lab.approve();expect(lab.error).not.toHaveBeenCalled();
  expect(lab.actor.system).toMatchObject({hp:{value:-4,temp:0},survival:{stable:false}});
  lab.reload();await lab.undo();
  expect(lab.actor.system).toMatchObject({hp:{value:-1,temp:1},survival:{stable:true}});
  expect(lab.token.delta.toObject().system.survival?.stable).toBeUndefined();
});
it("does not restore stability over an intervening treatment after reload",async()=>{
  const lab=playerAttack({hp:-1,flat:0,stable:true});
  await lab.approve();await lab.token.update({"delta.system.survival.stable":true});
  lab.reload();await lab.undo();
  expect(lab.error).toHaveBeenCalledWith("Reborn.Lab.Conflict");expect(lab.token.update).not.toHaveBeenCalled();
});
it.each([false, true])("persists and reverses a player's minimum nonlethal hit (started combat: %s)", async started => {
  const lab = playerAttack({ started, temp: 2 });
  await lab.approve();
  expect(lab.error).not.toHaveBeenCalled();
  expect(lab.token.update).toHaveBeenCalledTimes(1);
  expect(lab.actor.system).toMatchObject({ hp: { value: 10, temp: 2 }, nonlethal: 3 });
  expect(lab.actor.flags.labHead).toBe(lab.id);
  expect(lab.actor.flags[lab.receiptKey]).toMatchObject({
    status: "applied", loss: 0, attack: { hit: true, minimumNonlethal: true }
  });
  if (started) expect(game.combat.update).not.toHaveBeenCalled();

  lab.reload();
  expect(lab.reviewButton().disabled).toBe(true);
  await lab.undo();
  expect(lab.error).not.toHaveBeenCalled();
  expect(lab.token.update).toHaveBeenCalledTimes(1);
  expect(lab.actor.system).toMatchObject({ hp: { value: 10, temp: 2 }, nonlethal: 2 });
  expect(lab.token.delta.toObject().system.nonlethal).toBeUndefined();
  expect(lab.actor.flags.labHead).toBeNull();
  expect(lab.actor.flags[lab.receiptKey].status).toBe("undone");
});

it.each([false, true])("seals and reverses death at negative CON on a player's hit (started combat: %s)", async started => {
  const lab = playerAttack({ started, hp: 2, temp: 1, flat: 9 });
  await lab.approve();
  expect(lab.error).not.toHaveBeenCalled();
  expect(lab.token.update).toHaveBeenCalledTimes(1);
  expect(lab.actor.system).toMatchObject({ hp: { value: -10, temp: 0 }, survival: { dead: true } });
  expect(lab.actor.flags[lab.receiptKey]).toMatchObject({ status: "applied", loss: 13, absorbed: 1 });
  if (started) expect(game.combat.update).not.toHaveBeenCalled();

  lab.reload();
  await lab.undo();
  expect(lab.error).not.toHaveBeenCalled();
  expect(lab.token.update).toHaveBeenCalledTimes(1);
  expect(lab.actor.system).toMatchObject({ hp: { value: 2, temp: 1 }, nonlethal: 2, survival: initialSurvival });
  expect(lab.actor.system.survival.dead).toBeUndefined();
  const delta = lab.token.delta.toObject().system;
  expect(delta.hp?.value).toBeUndefined();
  expect(delta.hp?.temp).toBeUndefined();
  expect(delta.survival?.dead).toBeUndefined();
  expect(lab.actor.flags.labHead).toBeNull();
  expect(lab.actor.flags[lab.receiptKey].status).toBe("undone");
});

it.each([
  ["HP", { hp: 2, temp: 1, flat: 9, ownHP: true }, "hp.value", -9],
  ["temporary HP", { hp: 2, temp: 1, flat: 9, ownHP: true }, "hp.temp", 3],
  ["nonlethal damage", {}, "nonlethal", 4],
  ["the death seal", { hp: 2, temp: 1, flat: 9 }, "survival.-=dead", null]
])("will not undo a player receipt over another update to %s after reload", async (_field, fixture, key, value) => {
  const lab = playerAttack(fixture);
  await lab.approve();
  expect(lab.error).not.toHaveBeenCalled();
  expect(lab.actor.flags.labHead).toBe(lab.id);
  // A persisted edit from another writer need not have cleared this receipt's head.
  await lab.token.update({ [`delta.system.${key}`]: value });
  lab.reload();
  const before = structuredClone(lab.actor.system);
  await lab.undo();
  expect(lab.error).toHaveBeenCalledWith("Reborn.Lab.Conflict");
  expect(lab.token.update).not.toHaveBeenCalled();
  expect(lab.actor.system).toEqual(before);
  expect(lab.actor.flags[lab.receiptKey].status).toBe("applied");
});

it.each([false, true])("never approves an old request without a kind or rolls (world storage: %s)", async storage => {
  const { actor, render, confirm, adjudicate } = setup();
  vi.spyOn(console, "error").mockImplementation(() => {});
  if (storage) game.settings.storage = new Map([
    ["world", { getSetting: key => key === "pf1-reborn.labGM" ? { id: "writer", _stats: { modifiedTime: 123 } } : undefined }]
  ]);
  const id = "L".repeat(16);
  const button = render(id, { unrolled: true });
  if (button && !button.disabled) await button.click();

  expect(confirm).not.toHaveBeenCalled();
  expect(adjudicate).not.toHaveBeenCalled();
  expect(actor.update).not.toHaveBeenCalled();
  expect(actor.system.hp.value).toBe(10);
  expect(actor.flags[`labReceipts.${id}`]).toBeUndefined();
});

it("does not post an unrolled player request when no attack mode is supplied", async () => {
  const { pc, source, token } = setup();
  const create = vi.fn(async () => ({ id: "L".repeat(16) }));
  foundry.documents = { ChatMessage: { create } };
  game.user = pc;
  pc.targets = new Set([{ document: token, isVisible: true }]);

  await expect(request(source)).rejects.toThrow();
  expect(create).not.toHaveBeenCalled();
});

it("records misses without overwriting HP or the last reversible damage", async () => {
  const { actor, source, render } = setup();
  source.system.attack = { base: 5, morale: 1, markedMorale: 2 };
  source.getFlag = () => "other-token";
  actor.system.ac = 18;
  await render("a".repeat(16)).click();
  await render("b".repeat(16), { die: 11, oldRoll: true }).click();
  expect(actor.flags.labHead).toBe("a".repeat(16));
  expect(actor.system.hp.value).toBe(8);
  expect(actor.update.mock.calls[1][0]).not.toHaveProperty("system.hp.value");
  expect(actor.flags[`labReceipts.${"b".repeat(16)}`]).toMatchObject({
    status: "resolved", loss: 0, attack: { total: 17, hit: false }
  });
});

it.each([true,false])("uses the GM's hidden roll for a player request, even with a supplied d100: %s",async forged=>{
  const {actor,source,token,render,error,adjudicate}=setup();
  const origin=token.parent.tokens[1];
  Object.assign(origin,{disposition:1});token.disposition=-1;
  source.uuid=`Actor.${source.id}`;source.getFlag=()=>null;
  source.system={attack:{base:5,morale:0,markedMorale:0},damage:{count:1,faces:6,flat:2,extraD6:0,threshold:20,multiplier:2},
    hp:{value:20,temp:0},battle:{level:5},magic:{enhancement:0}};
  Object.assign(actor.system,{ac:12,defenses:{flat:12},battle:{},magic:{},dr:0,defenseArray:{...emptyDefense,conceal:20}});
  const turns=[origin,token].map((token,i)=>({id:`p${i}`,token,actor:token.actor}));
  const c=game.combat={id:"test",round:2,turn:0,started:true,active:true,turns,combatant:turns[0],
    getFlag:(_,k)=>k==="turnTracker"?"enabled":undefined};
  game.combats=[c];
  const id="z".repeat(16),button=render(id);
  if (forged) game.messages.get(id).rolls.push(roll(100,100));
  const evaluate=vi.fn(async()=>({total:13}));
  foundry.dice={Roll:class {constructor(formula){expect(formula).toBe("1d100")} evaluate=evaluate}};
  adjudicate.mockResolvedValue(null);
  await button.click();
  expect(error).not.toHaveBeenCalled();
  expect(evaluate).toHaveBeenCalledWith({allowInteractive:false});
  expect(adjudicate.mock.calls[0][0].tactics).toMatchObject({conceal:20,percentile:13});
  expect(actor.update).not.toHaveBeenCalled();
});

it("refuses to apply the preview when AC changes during review", async () => {
  const { actor, source, render, error, adjudicate } = setup();
  source.system.attack = { base: 5, morale: 1, markedMorale: 2 };
  source.getFlag = () => actor.uuid;
  actor.system.ac = 18;
  vi.spyOn(console, "error").mockImplementation(() => {});
  adjudicate.mockImplementation(async () => {
    actor.system.ac = 19;
    return { die: 11, adjustment: 0, damage: 4 };
  });
  await render("c".repeat(16), { die: 11 }).click();
  expect(error).toHaveBeenCalledWith("Reborn.Lab.Conflict");
  expect(actor.update).not.toHaveBeenCalled();
});

it("keeps a second request reviewable across rerender and reverses a committed change without browser storage", async () => {
  const { render, hooks, actor, token, adjudicate } = setup();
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
  expect(adjudicate).toHaveBeenCalledTimes(2);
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
  const { render, source, actor, adjudicate, announcements, error } = setup();
  const log = vi.spyOn(console, "error").mockImplementation(() => {});
  try {
    adjudicate.mockImplementationOnce(async facts => {
      source.testUserPermission = () => false;
      return { die: facts.die, adjustment: 0, damage: null };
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
