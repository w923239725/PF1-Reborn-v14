import { afterEach, expect, it, vi } from "vitest";
import { emit, localDice, stages } from "../src/lifecycle";

afterEach(()=>{vi.useRealTimers();vi.restoreAllMocks();vi.unstubAllGlobals();});

async function fixture() {
  vi.useFakeTimers();
  const events={};
  const user={id:"gm",isGM:true,active:true};
  const settings={labGM:"gm",lifecycle:true,fx:true,camera:true,externalHUD:true,portraitBridge:true,diceBridge:true};
  const scene={id:"scene",tokens:[]};
  const actor={id:"actor",type:"character",name:"A",isOwner:true,visible:true,img:"portrait.png",
    prototypeToken:{texture:{src:"original.webp"}},testUserPermission:()=>true,system:{hp:{value:10},battle:{}},getFlag:()=>null};
  const token={id:"t",actor,parent:scene,object:{isVisible:true}};
  scene.tokens.push(token);
  const p={id:"combatant",actor,token},combat={id:"battle",started:true,active:true,round:1,turn:0,turns:[p],
    combatant:p,getFlag:(_,k)=>k==="turnTracker"?"open":undefined,update:vi.fn()};
  const game={user,users:new Map([[user.id,user]]),ready:true,system:{},scenes:Object.assign([scene],{active:scene}),
    actors:new Map([[actor.id,actor]]),socket:{connected:true},combat,combats:[combat],
    settings:{get:(_,k)=>settings[k],register:vi.fn()},modules:new Map([["dice-so-nice",{active:true}]]),
    i18n:{localize:k=>k},dice3d:{showForRoll:vi.fn(async()=>{throw Error("provider unavailable")})}};
  vi.stubGlobal("game",game);
  vi.stubGlobal("Hooks",{events,on:(key,fn)=>{(events[key]??=[]).push({fn});}});
  vi.stubGlobal("foundry",{documents:{Combat:class{}},applications:{api:{DialogV2:{confirm:vi.fn(async()=>false)}}},
    utils:{escapeHTML:k=>k},dice:{Roll:{fromData:vi.fn(data=>({toJSON:()=>data,total:data.total}))}}});
  const {initIntegrations}=await import("../src/integrations");
  initIntegrations();
  return {game,api:game.system.api.v1,token,settings,actor,combat};
}

it("uses the same HUD permission checks at preview and confirmation without exposing mutable state",async()=>{
  const {api,token,settings,actor,combat}=await fixture();
  const row=api.previewAction("t","standard");
  expect(row.enabled).toBe(true);
  expect(Object.isFrozen(row)).toBe(true);
  expect(api.queryModifiers("t")).toEqual([]);
  expect(api.portrait("actor").prototypeToken.texture.src).toBe("original.webp");
  await api.requestAction("t","standard",row.stamp);
  expect(foundry.applications.api.DialogV2.confirm).toHaveBeenCalledOnce();
  expect(combat.update).not.toHaveBeenCalled();
  combat.round++;
  await expect(api.requestAction("t","standard",row.stamp)).rejects.toThrow("StaleTurn");
  token.hidden=true;
  expect(()=>api.queryModifiers("t")).toThrow();
  token.hidden=false;
  actor.isOwner=false;
  expect(()=>api.portrait("actor")).toThrow();
  actor.isOwner=true;
  settings.externalHUD=false;
  expect(()=>api.listActions("t")).toThrow("Blocked");
  settings.portraitBridge=false;
  expect(()=>api.portrait("actor")).toThrow();
  expect(api.preferences.find(r=>r.key==="externalTrade").scope).toBe("world");
  expect(api.preferences.find(r=>r.key==="camera").scope).toBe("client");
});

it("isolates provider data, filters conditions and removes dependent modifiers on unload",async()=>{
  const {api,actor,game}=await fixture();
  const {stacked}=await import("../src/spells/engine");
  actor.system.hp.max=12;
  const {provided}=await import("../src/providers");
  const read=()=>stacked(provided(actor),"attack");
  const type=api.registerBonusType("lab:stance","highest");
  const data={modifiers:[{type:"lab:stance",stat:"attack",value:3},{type:"lab:stance",stat:"attack",value:6,when:"wounded"}]};
  const dispose=api.registerRuleProvider("lab:stance-a",data);
  try {
    data.modifiers[1].value=100;
    expect(read()).toBe(6);
    actor.system.hp.value=12;
    expect(read()).toBe(3);
    const getter=vi.fn();
    for (const invalid of [async()=>[],{modifiers:[{stat:"hp",type:"lab:stance",value:99}]},
      Object.defineProperty({},"modifiers",{get:getter}),{modifiers:[],script:"untrusted"}]) {
      expect(()=>api.registerRuleProvider("lab:bad",invalid)).toThrow();
    }
    expect(getter).not.toHaveBeenCalled();
    expect(read()).toBe(3);
    type();
    expect(read()).toBe(0);
    const sum=api.registerBonusType("lab:stance","sum");
    const replacement=api.registerRuleProvider("lab:stance-a",{modifiers:[
      {type:"lab:stance",stat:"attack",value:1},{type:"lab:stance",stat:"attack",value:3}
    ]});
    try {
      dispose();
      expect(read()).toBe(4);
      game.user.isGM=false;
      expect(()=>api.registerBonusType("lab:unapproved")).toThrow();
      expect(read()).toBe(0);
    } finally {replacement();sum();}
  } finally {dispose();type();}
});

it("cuts off both summaries when permission or visibility changes and never returns private receipt data",async()=>{
  const {api,game,token,actor,combat}=await fixture();
  const {energyTypes}=await import("../src/rules/mitigation");
  Object.assign(actor.system,{magic:{bow:false,natural:false},hp:{value:8,max:10,temp:0},ac:14,defenses:{touch:12,flat:12,flatTouch:10,maneuver:16},
    spellSlots:{"wizard-1":{capacity:3,known:["a"],prepared:["a","a"],spent:[{id:"secret-roll",spell:"a"}]}},
    attack:{base:5,cmb:3},battle:{fort:4,ref:3,will:2,reach:5},damage:{count:1,faces:8,flat:2},
    loadout:{profiles:[],active:"",bab:2,bypass:"none"},
    energy:Object.fromEntries(energyTypes.map(k=>[k,{immune:false,resistance:0}]))});
  actor.items=[];token.actorId=actor.id;
  game.user.isGM=false;
  const panel=api.getActorSummary(actor.id),book=api.getSpellbookSummary(actor.id);
  expect(Object.isFrozen(panel.hp)).toBe(true);
  expect(Object.isFrozen(book.slots[0])).toBe(true);
  expect(book.slots[0].remaining).toBe(2);
  expect(JSON.stringify([panel,book])).not.toContain("secret-roll");
  actor.system.hp.value=7;
  expect(panel.hp.value).toBe(8);
  const denied=()=>{
    for (const read of [api.getActorSummary,api.getSpellbookSummary]) {
      expect(()=>read(actor.id)).toThrow("Unavailable");
      expect(()=>read("unknown")).toThrow("Unavailable");
    }
  };
  actor.system.secret=true;denied();actor.system.secret=false;
  token.hidden=true;denied();token.hidden=false;
  combat.combatant.hidden=true;denied();combat.combatant.hidden=false;
  actor.testUserPermission=()=>false;denied();
});

it("reports effective granted and suppressed states and refuses incomplete books or private receipts",async()=>{
  const {api,actor,game,combat,token}=await fixture();
  const source={kind:"suppress",target:"shaken",type:"luck",ability:"str",when:"always",amount:1,reason:"Test"};
  const {energyTypes}=await import("../src/rules/mitigation");
  actor.items=[];
  Object.assign(actor.system,{magic:{bow:false,natural:false},damage:{},defenses:{},attack:{},spellSlots:{"wizard-2":null},
    timed:{entries:[{id:"a".repeat(16),kind:"condition",key:"shaken",level:1,end:500}]},
    house:{entries:[source,{...source,kind:"grant",target:"prone"}]},
    loadout:{profiles:[],active:"",bab:0,bypass:"none"},energy:Object.fromEntries(energyTypes.map(k=>[k,{}]))});
  expect(api.getActorSummary(actor.id).conditions).toEqual(["prone"]);
  token.actorLink=true;
  expect(api.getActorSummary(actor.id).conditions).toEqual(["prone"]);
  combat.getFlag=(_,k)=>k==="events"?[{private:true,id:"missing"}]:undefined;
  expect(()=>api.getActorSummary(actor.id)).toThrow("Unavailable");
  expect(()=>api.getSpellbookSummary(actor.id)).toThrow("Invalid");
  game.combat=null;actor.system.loadout={};
  expect(()=>api.getActorSummary(actor.id)).toThrow("Invalid");
});

it("routes all seven stages to independent local subscribers without forwarding blind events or awaiting providers",async()=>{
  const {api,token,settings}=await fixture();
  const signal={source:token,actionId:"intent",contentId:"combat.test",visibility:"gm",targets:[{token}]};
  const warn=vi.spyOn(console,"warn").mockImplementation(()=>{});
  const fx=vi.fn(),camera=vi.fn();
  const off=[api.subscribe("fx",()=>{throw Error("sync")}),api.subscribe("camera",async()=>{throw Error("async")}),
    api.subscribe("camera",camera),api.subscribe("fx",fx)];
  for (const k of stages) emit(k,signal);
  expect(fx).not.toHaveBeenCalled();
  await vi.runAllTimersAsync();
  expect(fx.mock.calls.map(([p])=>p.stage)).toEqual(stages);
  expect(camera).toHaveBeenCalledTimes(7);
  expect(warn).toHaveBeenCalledTimes(14);
  emit("actionRolled",{...signal,blind:true});
  await vi.runAllTimersAsync();
  settings.fx=false;settings.camera=false;
  emit("actionResolved",signal);
  await vi.runAllTimersAsync();
  expect(camera).toHaveBeenCalledTimes(7);
  expect(fx).toHaveBeenCalledTimes(7);
  off.forEach(stop=>stop());
});

it("copies one evaluated roll for local GM display with no reroll; blind, disabled and unready paths are silent",async()=>{
  const {game,settings}=await fixture();
  const warn=vi.spyOn(console,"warn").mockImplementation(()=>{});
  const roll={total:17,evaluate:vi.fn(),toJSON:()=>({evaluated:true,total:17})};
  localDice(roll);
  localDice(roll,true);
  localDice({...roll,toJSON:()=>({evaluated:false})});
  expect(game.dice3d.showForRoll).not.toHaveBeenCalled();
  await vi.runAllTimersAsync();
  expect(game.dice3d.showForRoll).toHaveBeenCalledWith(expect.objectContaining({total:17}),game.user,false,["gm"],false);
  expect(game.dice3d.showForRoll.mock.calls[0][0]).not.toBe(roll);
  settings.diceBridge=false;
  localDice(roll);
  await vi.runAllTimersAsync();
  expect(game.dice3d.showForRoll).toHaveBeenCalledOnce();
  expect(warn).toHaveBeenCalledOnce();
  expect(roll.evaluate).not.toHaveBeenCalled();
});
