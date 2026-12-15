import { afterEach, expect, it, vi } from "vitest";
import { emit, initLifecycle, project } from "../src/lifecycle";

afterEach(() => { vi.useRealTimers(); vi.restoreAllMocks(); vi.unstubAllGlobals(); });

function fixture() {
  const parent = {id:"scene"};
  const token = id => ({id,parent,object:{isVisible:true},actor:{testUserPermission:()=>true}});
  const targets = [token("a"),token("b")].map(t => ({token:t,result:{
    hit:true,saved:false,ac:15,die:14,damage:[{type:"fire",amount:4,secret:8}]
  }}));
  vi.stubGlobal("game",{ready:true,user:{id:"pc",isGM:false},settings:{get:()=>true},scenes:{active:parent}});
  return {actionId:"one",contentId:"fireball",visibility:"public",source:token("caster"),targets};
}

it("projects only visible tokens, not raw rolls, documents, blind results or other recipients", () => {
  const s = fixture();
  s.targets[1].token.hidden = true;
  const p = project("actionResolved",s);
  expect(p.targets.map(t => t.token)).toEqual(["a"]);
  expect(JSON.stringify(p)).not.toMatch(/secret|"ac"|die|parent/);
  expect(Object.isFrozen(p.targets[0].damage[0])).toBe(true);
  expect(Object.isFrozen(s.targets[0].result.damage[0])).toBe(false);
  s.targets[0].token.actor.testUserPermission=()=>false;
  expect(project("actionResolved",s).targets).toEqual([{token:"a"}]);
  expect(project("actionResolved",{...s,visibility:"invalid"})).toBeNull();
  expect(project("actionResolved",{...s,visibility:"whisper",recipients:["gm"]})).toBeNull();
  expect(project("actionResolved",{...s,blind:true})).toBeNull();
  game.user.isGM = true;
  expect(project("actionResolved",{...s,blind:true}).targets).toEqual([{token:"a"}]);
  s.source.hidden = true;
  expect(project("actionResolved",s)).toBeNull();
});

it("does not await, propagate or allow vetoes, and rechecks exact recipients before delivery", async () => {
  const s = fixture();
  vi.useFakeTimers();
  const warn = vi.spyOn(console,"warn").mockImplementation(()=>{});
  const seen = vi.fn();
  const listeners = [()=>false,()=>{throw Error("sync")},async()=>{throw Error("async")},p=>p.targets.pop(),seen];
  vi.stubGlobal("Hooks",{events:{"pf1-reborn.actionResolved":listeners.map(fn=>({fn}))}});
  expect(emit("actionResolved",s)).toBeUndefined();
  expect(seen).not.toHaveBeenCalled();
  await vi.runAllTimersAsync();
  expect(warn).toHaveBeenCalledTimes(3);
  expect(seen).toHaveBeenCalledTimes(1);
  s.targets[0].token.hidden=true;
  emit("actionResolved",s);
  s.targets[0].token.hidden=false;
  s.targets[1].token.hidden=true;
  await vi.runAllTimersAsync();
  game.settings.get=()=>false;
  emit("actionResolved",s);
  await vi.runAllTimersAsync();
  expect(seen).toHaveBeenCalledTimes(1);
});

it("does not disclose a hidden turn while still notifying visible targets about expiry", async () => {
  vi.useFakeTimers();
  const s = fixture();
  game.user.isGM = true;
  game.settings.register = vi.fn();
  const seen = vi.fn();
  let turnChanged;
  vi.stubGlobal("Hooks",{on:(_,fn)=>{turnChanged=fn;},events:{
    "pf1-reborn.turnChanged":[{fn:seen}],"pf1-reborn.effectChanged":[{fn:seen}]
  }});
  initLifecycle();
  const subject = {id:"subject",token:s.targets[0].token};
  const hidden = {id:"hidden",hidden:true,token:s.source};
  const now = {round:2,turn:0};
  const c = {started:true,combatant:hidden,turns:[hidden,subject],getFlag:()=>[null,{
    id:"aid",kind:"status",phase:"done",source:"hidden",targets:["subject"],effect:{end:now}
  }]};
  game.combat = c;
  turnChanged(c,{round:1,turn:1},now);
  await vi.runAllTimersAsync();
  expect(seen).toHaveBeenCalledTimes(1);
  expect(seen.mock.calls[0][0]).toMatchObject({stage:"effectChanged",source:undefined,targets:[{token:"a"}]});
});
