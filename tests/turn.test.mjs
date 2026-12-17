import { afterEach, expect, it, vi } from "vitest";
import { budget, initiativeOrder, readTurn, spend } from "../src/rules/turn";
import { canTravel, distance, leavingThreat } from "../src/rules/movement";
import { activeTurn, record, reviewIntent } from "../src/lab/turn";
import { candidates, routeLabel, travel, validateTravel } from "../src/lab/movement";
import { evidence, rangedAttack, threat } from "../src/lab/space";

afterEach(() => vi.unstubAllGlobals());

it("breaks initiative ties by total modifier, never moving an unrolled actor ahead of a negative total", () => {
  expect(initiativeOrder(12, 12, 5, 1)).toBeLessThan(0);
  expect(initiativeOrder(null, -2, 8, 0)).toBeGreaterThan(0);
  expect(initiativeOrder(12, 12, 1, 1)).toBe(0);
});

it("converts a standard into a second move but never a move into a second standard", () => {
  const first = spend(readTurn(null), "move");
  expect(budget(first.entries)).toMatchObject({ standard: true, moveSlot: false, move: true, full: false });
  expect(budget(spend(first, "walk").entries)).toMatchObject({ standard: false, move: false, step: false });
  expect(() => spend(spend(readTurn(null), "standard"), "standard")).toThrow();
});

it("allows a stationary full round and swift with a step but disallows actual travel", () => {
  const step = spend(readTurn(null), "step");
  expect(budget(step.entries)).toMatchObject({ move: true, step: false, walk: false, full: true });
  expect(() => spend(step, "walk")).toThrow();
  const full = spend(step, "full");
  expect(budget(full.entries)).toMatchObject({ standard: false, move: false, swift: true });
  expect(() => spend(spend(full, "swift"), "swift")).toThrow();
  expect(() => readTurn({ revision: 2, entries: [...step.entries, ...step.entries] })).toThrow();
});

const east = { x: 0, y: 0, dx: 1, dy: 0, cells: 1 };
it("respects PF1 alternating diagonal costs and the slow creature step restriction", () => {
  const diagonal = { ...east, dy: 1 };
  expect(distance({ ...diagonal, cells: 3 }, 0)).toBe(20);
  expect(distance(diagonal, 1)).toBe(10);
  expect(canTravel("walk", diagonal, 5, 1)).toBe(false);
  expect(canTravel("step", east, 5, 0)).toBe(false);
  expect(canTravel("step", { ...east, cells: 2 }, 30, 0)).toBe(false);
  expect(canTravel("walk", { ...east, cells: 7 }, 30, 0)).toBe(false);
  expect(leavingThreat(east, { x: 100, y: 100 }, 100)).toBe(true);
});

function encounter() {
  const gm = { id: "gm", role:4, isGM: true, active: true };
  const pc = { id: "pc", isGM: false };
  const scene = {
    grid: { type: 1, size: 100, distance: 5, units: "ft" },
    levels: { size: 1 }, walls: { size: 0 }, regions: { size: 0 },
    dimensions: { sceneRect: { contains: () => true } }
  };
  const actor = { id: "actor", system: { speed: 30, hp: { value: 10 },
    battle: { threatens: true, opportunities: 1, reflexes: true } }, testUserPermission: user => user === pc };
  const token = {
    id: "hero", actor, parent: scene, x: 0, y: 0, width: 1, height: 1, elevation: 0, disposition: 1,
    move: vi.fn(async point => {
      token.movement = { id: String(point.x), animation: {
        ended: new Promise(resolve => setTimeout(() => { Object.assign(token, point); resolve(); }, 1))
      } };
      return true;
    })
  };
  const enemy = { ...token, id: "enemy", name: "NPC", x: 200, y: 100, disposition: -1 };
  scene.tokens = [token, enemy];
  scene.tokens.get = id => scene.tokens.find(t => t.id === id);
  const entries = new Map([["turnTracker", "activation"]]);
  const combat = {
    id: "combat", active: true, started: true, round: 1, turn: 0, combatant: { id: "player", token },
    turns: [{ id: "player", actor, token }, { id: "enemy", actor, token: enemy }],
    getFlag: (_, key) => entries.get(key),
    update: vi.fn(async patch => {
      for (const [path, value] of Object.entries(patch)) entries.set(path.slice("flags.pf1-reborn.".length), structuredClone(value));
      return combat;
    })
  };
  const confirm = vi.fn(async () => true);
  vi.stubGlobal("CONST", { USER_ROLES:{GAMEMASTER:4}, GRID_TYPES: { SQUARE: 1 } });
  vi.stubGlobal("foundry", { applications: { api: { DialogV2: { confirm } } }, utils: { escapeHTML: v => v } });
  vi.stubGlobal("ui", { notifications: { warn: vi.fn(), info: vi.fn() } });
  vi.stubGlobal("game", {
    user: gm, combat, socket: { connected: true }, scenes: { active: scene },
    settings: { get: () => gm.id }, users: new Map([["gm", gm], ["pc", pc]]),
    i18n: { localize: v => v, format: v => v }, messages: new Map()
  });
  return { combat, token, actor, pc, enemy, confirm };
}

it("separates rounds and rejects a stale approval even after GM undo restores the same budget", async () => {
  const { combat, pc, actor } = encounter();
  const current = activeTurn();
  const msg = { id: "msg", author: pc, whisper: ["gm"], isContentVisible: true,
    getFlag: () => ({ stamp: current.stamp, kind: "swift" }) };
  game.messages.set(msg.id, msg);
  expect(reviewIntent(msg).kind).toBe("swift");
  await record(current, "swift");
  expect(() => reviewIntent(msg)).toThrow("StaleTurn");
  combat.round = 2;
  expect(activeTurn().state.entries).toEqual([]);
  combat.round = 1;
  expect(budget(activeTurn().state.entries).swift).toBe(false);
  await record(activeTurn(), "undo");
  expect(() => reviewIntent(msg)).toThrow("StaleTurn");
  actor.testUserPermission = () => false;
  msg.getFlag = () => ({ stamp: activeTurn().stamp, kind: "standard" });
  expect(() => reviewIntent(msg)).toThrow("StaleTurn");
});

it.each(["secret","prototype"])("keeps %s opponents out of shared movement flags",async kind=>{
  const {combat,enemy,actor}=encounter();
  enemy.actor=combat.turns[1].actor={...actor,system:{...actor.system,secret:kind==="secret"},prototypeToken:{hidden:kind==="prototype"}};
  await travel(activeTurn(),"walk",{...east,cells:3});
  expect(activeTurn().state.entries.flatMap(e=>e.seen)).toEqual([]);
  expect(JSON.stringify(combat.update.mock.calls)).not.toContain(enemy.id);
});
it("waits for each arrival but never for a reaction dialog, recording each opponent once", async () => {
  const { token, confirm } = encounter();
  await travel(activeTurn(), "walk", { ...east, cells: 3 });
  await travel(activeTurn(), "walk", { ...east, x: 300 });
  expect(confirm).not.toHaveBeenCalled();
  expect(activeTurn().state.entries.flatMap(e=>e.seen)).toEqual(["enemy"]);
  expect(token.x).toBe(400);
  expect(activeTurn().state.entries).toHaveLength(2);
});

it("charges a walk even when leaving a threat on the first cell and does not alert on a step", async () => {
  const { token, enemy, confirm } = encounter();
  enemy.x = 100;
  await travel(activeTurn(), "walk", east);
  expect(activeTurn().state.entries[0].seen).toEqual(["enemy"]);
  expect(token.x).toBe(100);
  const fresh=encounter();
  fresh.enemy.x=100;
  await travel(activeTurn(), "step", east);
  expect(activeTurn().state.entries[0].seen).toEqual([]);
  expect(fresh.token.x).toBe(100);
  expect(confirm).not.toHaveBeenCalled();
  expect(fresh.confirm).not.toHaveBeenCalled();
});

it("never moves another cell after the round changes during arrival", async () => {
  const { token, combat } = encounter();
  const move=token.move.getMockImplementation();
  token.move.mockImplementationOnce(async point=>{await move(point);combat.round++;return true;});
  await expect(travel(activeTurn(), "walk", { ...east, cells: 3 })).rejects.toThrow("StaleTurn");
  expect(token.x).toBe(100);
  expect(activeTurn().state.entries).toEqual([]);
});

it("leaves hidden movers and complex terrain for GM adjudication without spending anything", async () => {
  const { combat, token } = encounter();
  token.hidden = true;
  await expect(travel(activeTurn(), "walk", east)).rejects.toThrow("Manual");
  token.hidden = false;
  token.parent.walls.size = 1;
  await expect(travel(activeTurn(), "walk", east)).rejects.toThrow("Terrain");
  expect(combat.update).not.toHaveBeenCalled();
  expect(token.move).not.toHaveBeenCalled();
});

it("rejects a late obstacle or map edge before charging or moving the first cell", async () => {
  const { token, enemy, combat } = encounter();
  enemy.y = 0;
  const route = { ...east, cells: 3 };
  await expect(travel(activeTurn(), "walk", route)).rejects.toThrow("Terrain");
  enemy.y = 100;
  token.parent.dimensions.sceneRect.contains = x => x < 350;
  await expect(travel(activeTurn(), "walk", route)).rejects.toThrow("Terrain");
  expect(token.move).not.toHaveBeenCalled();
  expect(combat.update).not.toHaveBeenCalled();
});

function tower() {
  const f=encounter();
  const scene=f.token.parent;
  const levels=[{id:"lo",elevation:{bottom:0,top:20}},{id:"hi",elevation:{bottom:20,top:40}}];
  scene.levels=Object.assign(levels,{size:2,get:id=>levels.find(l=>l.id===id)});
  f.token.level="lo";
  Object.assign(f.enemy,{level:"lo",x:100,y:0});
  const door={id:"d",move:20,sight:20,dir:0,c:[100,-50,100,150],door:1,ds:0,levels:new Set(["lo"])};
  scene.walls=Object.assign([door],{size:1});
  return {...f,scene,door};
}

it("rejects a closed door, recomputes a locked door, and admits a clear open doorway",async()=>{
  const {token,enemy,door}=tower();
  enemy.x=300;
  const turn=activeTurn();
  expect(evidence(token,enemy).kind).toBe("blocked");
  expect(()=>validateTravel(turn,"walk",east)).toThrow("Terrain");
  door.ds=1;
  expect(evidence(token,enemy).kind).toBe("clear");
  validateTravel(turn,"walk",east);
  door.ds=2;
  await expect(travel(turn,"walk",east)).rejects.toThrow("Terrain");
  expect(token.move).not.toHaveBeenCalled();
  door.levels=new Set(["hi"]);
  expect(evidence(token,enemy).kind).toBe("clear");
});

it("never infers planar reach across levels, elevations or an unknown floor",()=>{
  const {token,enemy,door}=tower();
  door.ds=1;
  expect(candidates(activeTurn(),new Set())).toEqual([enemy]);
  Object.assign(enemy,{level:"hi",elevation:20});
  expect(evidence(token,enemy)).toMatchObject({kind:"vertical",distance:20.6,dz:20});
  expect(candidates(activeTurn(),new Set())).toEqual([]);
  Object.assign(enemy,{level:"lo",elevation:5});
  expect(threat(enemy,token)).toBe(false);
  Object.assign(enemy,{level:"missing",elevation:0});
  expect(evidence(token,enemy).kind).toBe("unknown");
  expect(threat(enemy,token)).toBe(false);
  Object.assign(enemy,{level:"lo",x:200});
  Object.assign(enemy.actor.system.battle,{minimum:10,reach:10});
  expect(threat(enemy,token)).toBe(true);
  enemy.x=100;
  expect(threat(enemy,token)).toBe(false);
  expect(()=>rangedAttack(enemy,token)).toThrow("Manual");
});

it("reads native walking multipliers and ignores unrelated levels, but never masks an overlapping unknown cost",()=>{
  const {scene,enemy,door}=tower();
  enemy.level="hi";
  enemy.elevation=20;
  door.ds=1;
  const native=walk=>({levels:new Set(["lo"]),hidden:false,behaviors:[{type:"modifyMovementCost",system:{difficulties:{walk}}}],
    getFlag:()=>false,testPoint:()=>true});
  const region=native(1);
  scene.regions=Object.assign([region,{...native(3),levels:new Set(["hi"]),hidden:true}],{size:2});
  const turn=activeTurn();
  expect(routeLabel(turn,east)).toContain("5 ft");
  validateTravel(turn,"step",east);
  region.behaviors[0].system.difficulties.walk=2;
  expect(routeLabel(turn,east)).toContain("10 ft");
  expect(()=>validateTravel(turn,"step",east)).toThrow("Terrain");
  scene.regions.push(native(3));
  expect(()=>validateTravel(turn,"walk",east)).toThrow("Manual");
});

it("charges difficult cells once on their own floor and refuses steps and charges before spending",async()=>{
  const {scene,enemy,token,door,actor,combat}=tower();
  Object.assign(enemy,{level:"hi",elevation:20});
  door.ds=1;
  const hard={id:"hard",levels:new Set(["lo"]),hidden:false,behaviors:[],getFlag:()=>true,
    testPoint:p=>p.x>=100 && p.x<200};
  scene.regions=Object.assign([hard,{...hard,id:"overlap"}],{size:2});
  actor.system.speed=10;
  const turn=activeTurn();
  expect(routeLabel(turn,east)).toContain("10 ft");
  expect(()=>validateTravel(turn,"step",east)).toThrow("Terrain");
  expect(()=>validateTravel(turn,"charge",{...east,cells:2})).toThrow("Terrain");
  expect(()=>validateTravel(turn,"walk",{...east,cells:2})).toThrow("Speed");
  expect(combat.update).not.toHaveBeenCalled();
  await travel(turn,"walk",east);
  expect(token.x).toBe(100);
});
