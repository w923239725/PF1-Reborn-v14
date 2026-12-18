import { afterEach, expect, it, vi } from "vitest";
import { clockText, dayNumber, jumpTo, periodAt } from "../src/time/plan";
import { narrative, setTimeMode, timeLabel, timeMode } from "../src/time/narrative";
import { initClock } from "../src/time/panel";

afterEach(()=>{vi.useRealTimers();vi.unstubAllGlobals();});

function fixture() {
  const gm={id:"director",isGM:true,role:4,active:true};
  const settings={labGM:gm.id},clock={id:"clock",_stats:{modifiedTime:1}};
  const hooks=new Map();let serial=0;
  vi.stubGlobal("Hooks",{on:(event,fn)=>{
    if(!hooks.has(event))hooks.set(event,new Map());
    hooks.get(event).set(++serial,fn);return serial;
  },off:(event,id)=>hooks.get(event)?.delete(id)});
  vi.stubGlobal("CONST",{USER_ROLES:{GAMEMASTER:4}});
  vi.stubGlobal("CONFIG",{time:{turnTime:3,roundTime:0}});
  vi.stubGlobal("foundry",{utils:{randomID:()=>"marker"}});
  const time={worldTime:17*3600,advance:vi.fn(async (delta,options)=>{
    time.worldTime+=delta;
    clock._stats.modifiedTime++;
    for(const cb of hooks.get("updateWorldTime")?.values()??[])cb(time.worldTime,delta,options,gm.id);
  })};
  let phase;
  const scene={tokens:[],environment:{darknessLevel:.25,darknessLock:false},getFlag:()=>phase,
    update:vi.fn(async patch=>{
      scene.environment.darknessLevel=patch["environment.darknessLevel"];
      phase=patch["flags.pf1-reborn.narrativePhase"];
      return scene;
    })};
  vi.stubGlobal("game",{ready:true,user:gm,users:new Map([[gm.id,gm]]),combats:[],actors:[],time,
    socket:{connected:true},scenes:{active:scene},i18n:{lang:"en"},settings:{
      get:(_,key)=>settings[key],set:async(_,key,v)=>{settings[key]=v;},
      storage:new Map([["world",{getSetting:key=>key==="core.time"?clock:undefined}]])
    }});
  return {clock,gm,settings,time,scene};
}

it("uses future boundaries and next-day dawn, including midnight and exact transitions",()=>{
  expect(jumpTo(18*3600,"dusk")).toBe(42*3600);
  expect(jumpTo(20*3600-1,"night")).toBe(20*3600);
  expect(jumpTo(3600,"dawn")).toBe(30*3600);
  expect(periodAt(0).key).toBe("night");
  expect(periodAt(30*3600).key).toBe("dawn");
  expect(dayNumber(86400)).toBe(2);
  expect(clockText(86400+61)).toBe("00:01:01");
});

it("defaults to frozen narrative time, leaves rounds to Foundry and reverses only the latest acknowledged jump",async()=>{
  vi.useFakeTimers();
  const {time}=fixture();
  initClock();
  expect(timeMode()).toBe("narrative");
  await vi.advanceTimersByTimeAsync(3600000);
  expect(time.advance).not.toHaveBeenCalled();
  expect(CONFIG.time).toEqual({roundTime:6,turnTime:0});
  const from=time.worldTime;
  const observer=vi.fn();Hooks.on("updateWorldTime",observer);
  await narrative("explore");
  await narrative("travel");
  expect(time.worldTime).toBe(from+4200);
  expect(time.advance).toHaveBeenCalledWith(600,expect.objectContaining({rebornClock:true}));
  await narrative("undo");
  expect(time.worldTime).toBe(from+600);
  expect(observer).toHaveBeenCalledTimes(3);
  await expect(narrative("undo")).rejects.toThrow("Conflict");
});
it.each(["combat","strict"])("R3-M2 trusts a proved advance and its undo when %s starts just after either commit",async kind=>{
  const {time,scene,settings}=fixture(),from=time.worldTime;
  await narrative({phase:"night"});
  const advance=time.advance.getMockImplementation();
  time.advance.mockImplementation(async(...args)=>{
    await advance(...args);
    if(kind==="combat")game.combats=[{started:true}];
    else settings.timeMode="strict";
  });
  const resume=()=>{game.combats=[];settings.timeMode="narrative";};
  await narrative("explore");
  expect(time.worldTime).toBe(from+600);
  expect(scene.environment.darknessLevel).toBe(.05);
  await expect(narrative("undo")).rejects.toThrow("Blocked");
  resume();
  await narrative("undo");
  expect(time.worldTime).toBe(from);
  expect(scene.environment.darknessLevel).toBe(.9);
  expect(scene.getFlag()?.key).toBe("night");
  resume();
  await expect(narrative("undo")).rejects.toThrow("Conflict");
  expect(time.advance).toHaveBeenCalledTimes(2);
});
it("R3-M2 still rejects a clock write without the matching proof",async()=>{
  const {time}=fixture(),advance=time.advance.getMockImplementation();
  time.advance.mockImplementationOnce(delta=>advance(delta,{campMarker:"different"}));
  await expect(narrative("explore")).rejects.toThrow("Uncertain");
});
it("M7 clears an expired period override on skip and restores the exact light and label on undo",async()=>{
  const {time,scene}=fixture();
  await narrative({phase:"night"});
  const phase=structuredClone(scene.getFlag());
  await narrative("explore");
  expect(timeLabel()).toContain("Afternoon");
  expect(scene.environment.darknessLevel).toBe(.05);
  expect(scene.getFlag()).toBeFalsy();
  await narrative("undo");
  expect(time.worldTime).toBe(17*3600);
  expect(scene.getFlag()).toEqual(phase);
  expect(timeLabel()).toContain("Night");
  expect(scene.environment.darknessLevel).toBe(.9);
  await narrative("dawn");
  scene.environment.darknessLevel=.27;
  await expect(narrative("undo")).rejects.toThrow("Conflict");
  expect(time.worldTime).toBe(30*3600);
});
it("M7 preserves the previous light receipt on failed clock writes",async()=>{
  const {time,scene}=fixture();
  await narrative({phase:"night"});
  time.advance.mockRejectedValueOnce(Error("clock write failed"));
  await expect(narrative("explore")).rejects.toThrow("clock write failed");
  expect(scene.environment.darknessLevel).toBe(.9);
  expect(timeLabel()).toContain("Night");
  await narrative("undo");
  expect(scene.environment.darknessLevel).toBe(.25);
});
it("R2-M2 expires a system-owned noon override after external time changes and reverses the jump",async()=>{
  const {scene,time}=fixture();
  await narrative({phase:"noon"});
  const marker=scene.getFlag();
  await time.advance(4*3600);
  await narrative("explore");
  expect(scene.environment.darknessLevel).toBe(.9);
  expect(scene.getFlag()).toBeFalsy();
  await narrative("undo");
  expect(scene.environment.darknessLevel).toBe(0);
  expect(scene.getFlag()).toEqual(marker);
  scene.environment.darknessLevel=.78;
  await expect(narrative("explore")).rejects.toThrow("Conflict");
  expect(scene.environment.darknessLevel).toBe(.78);
  scene.environment.darknessLevel=0;scene.environment.darknessLock=true;
  await expect(narrative("explore")).rejects.toThrow("Blocked");
  expect(time.worldTime).toBe(21*3600);
});
it.each(["explore","phase","undo"])("R2-M2 compensates an interrupted %s and preserves the previous undo receipt",async action=>{
  const {scene,time,settings}=fixture();
  await narrative({phase:"night"});
  const prior=scene.getFlag(),update=scene.update.getMockImplementation();
  scene.update.mockImplementationOnce(async patch=>{
    const result=await update(patch);
    if(action==="undo")settings.timeMode="strict";
    else game.combats=[{started:true}];
    return result;
  });
  await expect(narrative(action==="phase"?{phase:"noon"}:action)).rejects.toThrow("Blocked");
  expect(time.advance).not.toHaveBeenCalled();
  expect(scene.environment.darknessLevel).toBe(.9);
  expect(scene.getFlag()).toEqual(prior);
  game.combats=[];settings.timeMode="narrative";
  await narrative("undo");
  expect(scene.environment.darknessLevel).toBe(.25);
});

it("changes the scene period and lighting without moving time, and refuses to overwrite an external edit",async()=>{
  const {time,scene}=fixture();
  await narrative({phase:"night"});
  expect(timeLabel()).toContain("Night");
  expect(scene.environment.darknessLevel).toBeGreaterThan(.25);
  await narrative("undo");
  expect(timeLabel()).toContain("Afternoon");
  expect(scene.environment.darknessLevel).toBe(.25);
  await narrative({phase:"dawn"});
  scene.environment.darknessLevel=.77;
  await expect(narrative("undo")).rejects.toThrow("Conflict");
  scene.environment.darknessLock=true;
  await expect(narrative({phase:"noon"})).rejects.toThrow("Blocked");
  expect(time.advance).not.toHaveBeenCalled();
});

it("rejects stale clocks, started combats, strict mode and assistant-GM writes",async()=>{
  const {time,clock,gm}=fixture();
  await narrative("dusk");
  clock._stats.modifiedTime++;
  await expect(narrative("undo")).rejects.toThrow("Conflict");
  game.combats=[{started:true}];
  await expect(narrative("travel")).rejects.toThrow("Blocked");
  game.combats=[];
  await setTimeMode("strict");
  await expect(narrative("travel")).rejects.toThrow("Blocked");
  await setTimeMode("narrative");
  gm.role=3;
  await expect(narrative("dawn")).rejects.toThrow("Unavailable");
  await expect(setTimeMode("strict")).rejects.toThrow("Unavailable");
  expect(time.advance).toHaveBeenCalledOnce();
});
