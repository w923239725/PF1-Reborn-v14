import { afterEach, expect, it, vi } from "vitest";
import { workPlan } from "../src/time/plan";
import { advance, plan, tick } from "../src/time/panel";
import { turnWrite } from "../src/lab/turn";
import { timedBonuses, timerLabel } from "../src/time/effects";
import { warded } from "../src/depth/rules";
import { sight } from "../src/defense/state";
import { defenseModifier } from "../src/spells/profile";
import * as actor from "../src/character/actor";

const job=(patch={})=>({id:"one",name:"Armor",actor:"maker",start:0,day:null,state:"queued",hours:0,
  recipe:{spell:""},quote:{hours:32},...patch});
const day=86400;
it("reports a final check only once the next workday starts, without advancing that day",()=>{
  expect(workPlan(601,3*day+601,[job()])).toMatchObject([{hours:24,days:[0,1,2],stop:"check"}]);
  const [late]=workPlan(64800,3*day+64800,[job()]);
  expect(late.days).toEqual([1,2,3]);
  expect(late.stop).toBeUndefined();
});
it("combines timed shield and mage armor against normal and flat AC but not touch",()=>{
  const {caster}=fixture();
  caster.system.magic={armor:0,shield:0};
  caster.system.timed.entries.forEach((r,i)=>Object.assign(r,{kind:"spell",key:i?"shield":"mage-armor"}));
  const list=timedBonuses(caster);
  expect(list.some(b=>b.stat==="missileImmunity")).toBe(true);
  expect([[false,false],[true,false],[false,true]].map(([t,f])=>11+defenseModifier(list,caster,t,f))).toEqual([19,11,19]);
});
it("advances only whole work blocks on distinct available days; never passes a required check",()=>{
  expect(workPlan(0,28799,[job()])).toEqual([]);
  expect(workPlan(0,day*5,[job()])).toMatchObject([{days:[0,1,2],hours:24,stop:"check"}]);
  expect(workPlan(0,day*5,[job({recipe:{spell:"haste"}})])).toMatchObject([{days:[],hours:0,stop:"spell"}]);
  expect(workPlan(day-600,day+28800,[job()])).toMatchObject([{days:[1],hours:8}]);
  expect(workPlan(0,3*day,[job({day:2,hours:8,state:"working"})])).toEqual([]);
  expect(workPlan(day*4,day*2,[job()])).toEqual([]);
});
it("does not start a second job, spend a paused day twice or work before the scheduled date",()=>{
  const queue=[job({state:"paused",day:1}),job({id:"two",start:3}),job({id:"three",start:2})];
  expect(workPlan(0,day*2,queue)).toEqual([]);
  expect(workPlan(0,day*3,queue)).toMatchObject([{id:"three",days:[2]}]);
  expect(workPlan(0,day*4,[...queue,job({id:"active",state:"working",hours:16,day:1})]))
    .toMatchObject([{id:"active",days:[2],stop:"check"}]);
});
afterEach(()=>{vi.useRealTimers();vi.unstubAllGlobals();});
function fixture(){
  const gm={id:"gm",isGM:true,active:true};
  const caster={id:"caster",name:"A",items:[],isToken:false,system:{timed:{entries:[
    {id:"T000000000000001",key:"heroism",kind:"spell",level:3,end:day},
    {id:"T000000000000002",key:"shaken",kind:"condition",level:1,end:day+10}
  ]}},toObject(){return {system:this.system}},async update(p){this.system.timed.entries=p["system.timed.entries"];return this}};
  const actors=Object.assign([caster],{get:id=>id===caster.id?caster:undefined});
  const time={worldTime:day-1,advance:vi.fn(async n=>{time.worldTime+=n})};
  const store=new Map();
  vi.stubGlobal("localStorage",{getItem:k=>store.get(k)??null,setItem:(k,v)=>store.set(k,v)});
  vi.stubGlobal("game",{time,ready:true,world:{id:"test"},actors,combats:[],user:gm,users:new Map([[gm.id,gm]]),
    socket:{connected:true},i18n:{localize:k=>k,lang:"en"},settings:{get:(_,k)=>k==="labGM"?gm.id:[]}});
  return {caster,gm,time,store};
}
const none={effects:false,rest:[],craft:false,summons:false};
it("settles a combat-bound ward only on a selected deadline, not on unchecked jumps or rewinds",async()=>{
  const {caster,time}=fixture();
  const ward={combat:"encounter",round:3,end:day,event:"source"};
  game.combat={id:"encounter",started:true,active:true,round:1,turns:[{actor:caster,id:"patient"}],
    getFlag:()=>[{id:"source",phase:"done"}]};
  caster.system.survival={ward};
  caster.update=async patch=>{
    if("system.survival.ward" in patch)caster.system.survival.ward=patch["system.survival.ward"];
    if("system.timed.entries" in patch)caster.system.timed.entries=patch["system.timed.entries"];
    return caster;
  };
  await advance(await plan(time.worldTime,day,none));expect(warded(caster)).toBe(true);
  await advance(await plan(day,day-1,none));expect(warded(caster)).toBe(true);
  await advance(await plan(day-1,day,{...none,effects:true}));
  await advance(await plan(day,day-1,none));expect(warded(caster)).toBe(false);
});
it.each(["during","panel"])("retains unfinished native intervals across a %s tick",async when=>{
  vi.useFakeTimers();
  const {caster,time}=fixture();
  const other={...caster,id:"other",system:structuredClone(caster.system)};
  game.actors.push(other);game.actors.get=id=>game.actors.find(a=>a.id===id);
  if(when==="during"){
    const save=caster.update;
    caster.update=async patch=>{time.worldTime=day+1;tick(day+1,1);return save.call(caster,patch)};
  }
  time.worldTime=day;tick(day,1);
  if(when==="panel"){
    time.worldTime=day+10;tick(day+10,10,{rebornClock:true});
    time.worldTime++;tick(day+11,1);
  }
  await vi.advanceTimersByTimeAsync(1000);
  expect([caster,other].map(a=>a.system.timed.entries.map(r=>r.key))).toEqual([["shaken"],["shaken"]]);
});
it("does not starve a native deadline under a steady stream of clock updates",async()=>{
  vi.useFakeTimers();
  const {caster,time}=fixture();
  for (let i=0;i<5;i++) {
    time.worldTime++;tick(time.worldTime,1);
    await vi.advanceTimersByTimeAsync(40);
  }
  expect(caster.system.timed.entries.map(r=>r.key)).toEqual(["shaken"]);
  await vi.advanceTimersByTimeAsync(200);
});
it("isolates a refused expiry, audits the others and retries the retained window without blocking later time",async()=>{
  vi.useFakeTimers();
  const {caster,time,store}=fixture(),save=caster.update;
  vi.stubGlobal("ui",{notifications:{error:vi.fn()}});
  const logged=vi.spyOn(console,"error").mockImplementation(()=>{});
  const other={...caster,id:"other",name:"B",system:structuredClone(caster.system)};
  game.actors.push(other);game.actors.get=id=>game.actors.find(a=>a.id===id);
  try {
    caster.update=async()=>undefined;
    time.worldTime=day;tick(day,1);await vi.advanceTimersByTimeAsync(100);
    expect(other.system.timed.entries.map(t=>t.key)).toEqual(["shaken"]);
    expect([...store.values()][0]).toContain("B:");
    time.worldTime+=10;tick(time.worldTime,10);await vi.advanceTimersByTimeAsync(150);
    expect(other.system.timed.entries).toEqual([]);
    caster.update=save;
    time.worldTime++;tick(time.worldTime,1);await vi.advanceTimersByTimeAsync(1000);
    expect(caster.system.timed.entries).toEqual([]);
    expect(ui.notifications.error).toHaveBeenCalled();
  }finally{logged.mockRestore()}
});
it("recomputes a clipped native interval when a rewind lands during the first actor write",async()=>{
  vi.useFakeTimers();
  const {caster,time}=fixture(),save=caster.update;
  const other={...caster,id:"other",system:structuredClone(caster.system)};
  game.actors.push(other);game.actors.get=id=>game.actors.find(a=>a.id===id);
  caster.system.timed.entries.length=1;
  caster.update=async patch=>{time.worldTime=day;tick(day,-10);return save.call(caster,patch)};
  time.worldTime=day+10;tick(time.worldTime,11);await vi.advanceTimersByTimeAsync(1000);
  expect(other.system.timed.entries.map(t=>t.key)).toEqual(["shaken"]);
});
it("clips a pending window to live time even when a rewind hook was missed",async()=>{
  vi.useFakeTimers();
  const {caster,time}=fixture();
  time.worldTime=day+10;tick(time.worldTime,11);
  game.socket.connected=false;time.worldTime=day;tick(day,-10);game.socket.connected=true;
  await vi.advanceTimersByTimeAsync(200);
  expect(caster.system.timed.entries.map(t=>t.key)).toEqual(["shaken"]);
});
it.each(["retry","rewind","clipped"])("does not strand a fresh deadline behind a failed native window: %s",async mode=>{
  vi.useFakeTimers();
  const {caster,time}=fixture(),save=caster.update;
  vi.stubGlobal("ui",{notifications:{error:vi.fn()}});
  const logged=vi.spyOn(console,"error").mockImplementation(()=>{});
  let reset=false;
  caster.update=async patch=>{
    const entries=patch["system.timed.entries"];
    if(!reset&&!entries.some(t=>t.key==="heroism"))return undefined;
    if(!reset&&mode==="rewind"){
      reset=true;
      time.worldTime=day-1;tick(time.worldTime,-12);
      time.worldTime=day;tick(day,1);
    }
    return save.call(caster,patch);
  };
  try {
    time.worldTime=mode==="clipped"?day+2:day;tick(time.worldTime,time.worldTime-day+1);await vi.advanceTimersByTimeAsync(150);
    if(mode==="clipped"){time.worldTime--;tick(time.worldTime,-1)}
    if(mode==="rewind"){time.worldTime++;tick(time.worldTime,1,{rebornClock:true})}
    time.worldTime+=10;tick(time.worldTime,10);await vi.advanceTimersByTimeAsync(1000);
    expect(caster.system.timed.entries.map(t=>t.key)).toEqual(mode==="rewind"?[]:["heroism"]);
  }finally{
    time.worldTime=0;tick(0,-day-11);await vi.advanceTimersByTimeAsync(200);logged.mockRestore();
  }
});
it("yields the writer between bounded batches even when every expiry triggers more native time",async()=>{
  vi.useFakeTimers();
  const {caster,time}=fixture(),save=caster.update;
  caster.system.timed.entries=Array.from({length:32},(_,i)=>({id:String(i).padStart(16,"0"),kind:"spell",level:2,key:"heroism",end:day+i}));
  let count=0;
  caster.update=async patch=>{
    await save.call(caster,patch);
    if(++count<32){time.worldTime++;tick(time.worldTime,1)}
    return caster;
  };
  time.worldTime=day;tick(day,1);
  await vi.advanceTimersByTimeAsync(80);
  const first=count;
  await turnWrite(async()=>{});
  await vi.advanceTimersByTimeAsync(5000);
  expect(count).toBe(32);expect(first).toBeGreaterThan(0);expect(first).toBeLessThan(32);
});
it("keeps unchecked timers through midnight and rewinds without resurrecting a settled source",async()=>{
  const {caster,time,store}=fixture();
  await advance(await plan(time.worldTime,day,none));
  expect(timedBonuses(caster).map(v=>v.value)).toEqual([2,2,2]);
  await advance(await plan(day,day+1,{...none,effects:true}));
  expect(timedBonuses(caster)).toHaveLength(0);
  await advance(await plan(day+1,0,{effects:true,rest:["missing"],craft:true,summons:true}));
  expect(caster.system.timed.entries.map(t=>t.key)).toEqual(["shaken"]);
  expect(JSON.parse([...store.values()][0])).toHaveLength(3);
  expect(time.worldTime).toBe(0);
});
it("settles heroism, ward and sight from the same list instead of the wall clock",async()=>{
  const {caster,time}=fixture();
  caster.system.timed.entries=["heroism","death-ward","see-invisibility"].map((key,i)=>({
    id:`T00000000000000${i}`,key,kind:"spell",level:5,end:day}));
  const p={actor:caster,id:"caster",token:{}},combat={turns:[p],getFlag:()=>[],round:1,turn:0};
  const state=()=>[timedBonuses(caster).length,warded(caster),sight(combat,p).seeInvisible];
  await advance(await plan(time.worldTime,day,none));
  expect(state()).toEqual([3,true,true]);
  expect(timerLabel(caster.system.timed.entries[1],"s")).toBe("Reborn.Time.awaiting");
  await advance(await plan(day,day-1,none));expect(state()).toEqual([3,true,true]);
  await advance(await plan(day-1,day,{...none,effects:true}));
  await advance(await plan(day,day-1,none));expect(state()).toEqual([0,false,false]);
});
it("does not change the clock after a stale preview, role change or unavailable audit storage",async()=>{
  const {gm,caster,time}=fixture();
  const preview=await plan(time.worldTime,day,{...none,effects:true});
  caster.system.timed.entries[0].end++;
  await expect(advance(preview)).rejects.toThrow("Conflict");
  gm.isGM=false;
  await expect(advance(preview)).rejects.toThrow("Unavailable");
  gm.isGM=true;
  localStorage.setItem=()=>{throw Error("storage")};
  await expect(advance(await plan(time.worldTime,day,none))).rejects.toThrow("storage");
  expect(time.advance).not.toHaveBeenCalled();
});
it("refuses a rest-only jump when an interrupted economic entry owns a spell debit",async()=>{
  const {caster,time}=fixture();
  caster.type="character";
  Object.assign(caster.system,{lastRest:null,build:{},hp:{value:8},spellSlots:{"wizard-1":{spent:[{id:"reserved"}]}},extensions:{pools:{}}});
  const stats=vi.spyOn(actor,"character").mockReturnValue({level:1,values:{hp:10}});
  game.packs=new Map([["world.rebornledger",{documentName:"JournalEntry",metadata:{packageType:"world"},
    ownership:{PLAYER:"NONE",TRUSTED:"NONE"},getDocument:async()=>({getFlag:()=>[{version:1,phase:"applying",steps:[{kind:"spell"}]}]})}]]);
  try {
    await expect(plan(time.worldTime,day,{...none,rest:["caster"]})).rejects.toThrow("Pending");
    expect(caster.system.spellSlots["wizard-1"].spent).toHaveLength(1);
    expect(time.advance).not.toHaveBeenCalled();
  } finally {stats.mockRestore()}
});
it("preflights interrupted combat and duplicate actors before moving any clock",async()=>{
  const {time,caster}=fixture();
  game.combats.push({getFlag:()=>[{phase:"applying"}],turns:[{actor:caster}]});
  await expect(plan(time.worldTime,day,{...none,effects:true})).rejects.toThrow("Pending");
  await expect(plan(time.worldTime,day,{...none,rest:["caster","caster"]})).rejects.toThrow("Invalid");
  expect(time.advance).not.toHaveBeenCalled();
});
it("defers positive native ticks during a write and ignores panel ticks and rewinds",async()=>{
  vi.useFakeTimers();
  const {time,caster}=fixture();
  time.worldTime=day;
  tick(day,1,{rebornClock:true});
  tick(day,-1);
  await vi.advanceTimersByTimeAsync(200);
  expect(timedBonuses(caster)).toHaveLength(3);
  await turnWrite(async()=>{
    tick(day,1);
    await vi.advanceTimersByTimeAsync(90);
    expect(timedBonuses(caster)).toHaveLength(3);
  });
  await vi.advanceTimersByTimeAsync(110);
  expect(timedBonuses(caster)).toHaveLength(0);
  expect(caster.system.timed.entries[0].key).toBe("shaken");
});
