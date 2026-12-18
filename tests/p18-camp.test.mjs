import { afterEach, expect, it, vi } from "vitest";
import { campMember, campPreview, watches } from "../src/depth/camp";
import { approveCamp, interruptCamp, requestCamp } from "../src/depth/camp-requests";
import { camp, party, undoCamp } from "../src/depth/party";
import { initialSurvival, zeros } from "../src/depth/rules";
import { ledger } from "../src/economy/ledger";

const scope="pf1-reborn",id=n=>String(n).padStart(16,"0");
afterEach(()=>{vi.unstubAllGlobals();vi.restoreAllMocks();});

function fixture() {
  let serial=100,log=[];
  const gm={id:id(1),role:4,isGM:true,active:true},pc={id:id(2),isGM:false,active:true};
  const settings={labGM:gm.id,partyRoster:{version:1,members:[id(3),id(4),id(5)],stewards:[],vault:""}};
  const flags=()=>({flags:{[scope]:{}},getFlag(ns,key){return this.flags[ns]?.[key]}});
  const actors=[3,4,5].map(n=>({...flags(),id:id(n),uuid:`Actor.${id(n)}`,name:`Hero ${n}`,type:"character",
    hasPlayerOwner:true,isToken:false,isOwner:n!==5,items:[],testUserPermission:u=>u===gm || n!==5 && u===pc,
    system:{build:null,manualHD:3,venue:"none",hp:{value:4,max:20,temp:0},npcScores:{con:14},
      abilityDamage:{...zeros,dex:2},abilityDrain:{...zeros},nonlethal:5,negativeLevels:{temp:0,permanent:0},
      survival:structuredClone(initialSurvival),timed:{entries:[]},lastRest:null,
      spellSlots:{"wizard-1":{spent:[{id:id(20)}]}},extensions:{pools:{daily:{spent:1,max:3,refresh:"rest"}}}},
    toObject(){return {system:structuredClone(this.system)}},
    update:vi.fn(async function(patch){
      for(const [key,value] of Object.entries(patch)){
        const path=key.split("."),last=path.pop(),target=path.reduce((obj,k)=>obj[k]??={},this);
        if(last.startsWith("-="))delete target[last.slice(2)];
        else target[last.replace(/^==/,"")]=structuredClone(value);
      }
      return this;
    })
  }));
  actors.get=key=>actors.find(a=>a.id===key);
  const book={getFlag:(_,k)=>k==="economyV1"?structuredClone(log):undefined,
    async update(patch){log=structuredClone(patch[`flags.${scope}.economyV1`]);return this}};
  const pack={locked:false,documentName:"JournalEntry",metadata:{packageType:"world"},ownership:{PLAYER:"NONE",TRUSTED:"NONE",ASSISTANT:"NONE"},
    testUserPermission:u=>u.isGM,getDocument:async()=>book,getDocuments:async()=>[book],set(){}};
  const hooks=new Map(),clock={id:id(10),_stats:{modifiedTime:1}};
  const time={serverTime:569050,worldTime:79200,advance:vi.fn(async(delta,opts)=>{
    time.worldTime+=delta;clock._stats.modifiedTime++;
    hooks.get("updateWorldTime")?.(time.worldTime,delta,opts,game.user.id);
  })};
  vi.stubGlobal("CONST",{USER_ROLES:{GAMEMASTER:4}});
  vi.stubGlobal("Hooks",{on:(event,fn)=>{hooks.set(event,fn);return 1;},off:event=>hooks.delete(event)});
  vi.stubGlobal("game",{user:pc,users:new Map([[gm.id,gm],[pc.id,pc]]),ready:true,actors,combats:[],scenes:[],messages:new Map(),
    socket:{connected:true},time,packs:new Map([["world.rebornledger",pack]]),i18n:{lang:"en",localize:k=>k},
    settings:{get:(_,k)=>settings[k],storage:new Map([["world",{getSetting:k=>k==="core.time"?clock:undefined}]])}});
  const create=vi.fn(async data=>{
    const m={...flags(),...data,id:id(serial++),author:game.user,timestamp:Date.now(),blind:false,isContentVisible:true,rolls:[]};
    game.messages.set(m.id,m);
    return m;
  });
  const confirm=vi.fn(async()=>true);
  vi.stubGlobal("foundry",{utils:{randomID:()=>id(serial++),escapeHTML:s=>s},applications:{api:{DialogV2:{confirm}}},
    documents:{ChatMessage:{create}}});
  vi.stubGlobal("ui",{notifications:{warn:vi.fn(),info:vi.fn(),error:vi.fn()}});
  const choice={ids:[id(3),id(4)],care:false,careIds:[id(3)],watch:"",shifts:{size:1,ids:[id(4),id(3)]}};
  return {choice,actors,gm,pc,time,settings,create,confirm,clock};
}

it("splits eight hours exactly and rotates odd paired watches without a solo shift",()=>{
  const slots=watches({size:2,ids:["a","b","c"]},100);
  expect(slots.map(w=>w.ids)).toEqual([["a","b"],["c","a"],["b","c"]]);
  expect(slots[0].start).toBe(100);
  expect(slots.at(-1).end).toBe(28900);
  expect(watches({size:0,ids:[]},0)).toEqual([]);
  expect(()=>watches({size:2,ids:["a"]},0)).toThrow("Invalid");
  expect(()=>watches({size:2,ids:["a","a"]},0)).toThrow("Invalid");
});

it("shows only owned recovery previews, whispers no stats and leaves the party matrix and writes to the GM",async()=>{
  const {choice,actors,gm,pc,time,create}=fixture();
  expect(actors.filter(a=>campMember(a))).toEqual(actors.slice(0,2));
  const plan=campPreview(choice);
  expect(plan.lines.join("\n")).toContain("22:00:00–02:00:00 · Hero 4");
  expect(plan.lines.join("\n")).not.toContain("Hero 5");
  expect(plan.steps.map(s=>s.after.vitals.hp)).toEqual([10,7]);
  expect(()=>party()).toThrow("Unavailable");
  await expect(camp(choice)).rejects.toThrow("Unavailable");
  await expect(requestCamp({...choice,ids:[...choice.ids,id(5)]})).rejects.toThrow("Blocked");
  await expect(requestCamp({...choice,careIds:[id(5)]})).rejects.toThrow("Blocked");
  await expect(requestCamp({...choice,shifts:{size:1,ids:[id(5)]}})).rejects.toThrow("Blocked");
  const message=await requestCamp(choice);
  expect(message.whisper).toEqual([gm.id,pc.id]);
  expect(JSON.stringify(create.mock.calls)).not.toMatch(/Hero|HP|wizard|nonlethal/);
  expect(create).toHaveBeenCalledOnce();
  expect(time.advance).not.toHaveBeenCalled();
  expect(actors.every(a=>!a.update.mock.calls.length)).toBe(true);
});

it("commits a private request once, undoes all care and time, and still rejects replay after undo",async()=>{
  const {choice,actors,gm,time}=fixture(),before=actors.map(a=>structuredClone(a.system));
  const message=await requestCamp(choice);
  game.user=gm;
  await approveCamp(message);
  expect(time.worldTime).toBe(108000);
  expect(actors.map(a=>a.system.hp.value)).toEqual([10,7,4]);
  expect(actors.map(a=>a.system.abilityDamage.dex)).toEqual([0,1,2]);
  expect((await ledger()).at(-1)).toMatchObject({purpose:"camp",phase:"done",request:message.id});
  await expect(approveCamp(message)).rejects.toThrow("Duplicate");
  await undoCamp();
  expect(time.worldTime).toBe(79200);
  expect(actors.map(a=>a.system)).toEqual(before);
  await expect(approveCamp(message)).rejects.toThrow("Duplicate");
});

it("lets the GM interrupt a request without advancing time or awarding recovery",async()=>{
  const {choice,gm,pc,time,actors}=fixture(),message=await requestCamp(choice);
  game.user=gm;
  await interruptCamp(message);
  expect([...game.messages.values()].at(-1).whisper).toEqual([gm.id,pc.id]);
  await expect(approveCamp(message)).rejects.toThrow("Duplicate");
  expect(time.advance).not.toHaveBeenCalled();
  expect(actors[0].update).not.toHaveBeenCalled();
});

it.each(["combat","author","whisper","expired","role","roster","health","clock","revoked","edited"])(
  "rejects a %s change before settlement",async kind=>{
    const {choice,actors,gm,settings,time,clock,confirm}=fixture(),message=await requestCamp(choice);
    game.user=gm;
    if(kind==="combat") game.combats=[{started:true}];
    if(kind==="author") message.author={...message.author};
    if(kind==="whisper") message.whisper.push(id(21));
    if(kind==="expired") message._stats={createdTime:Date.now()-610000};
    if(kind==="role") gm.role=3;
    if(kind==="roster") settings.partyRoster.version++;
    if(kind==="health") actors[0].system.hp.value++;
    if(kind==="clock") clock._stats.modifiedTime++;
    if(kind==="revoked") confirm.mockImplementationOnce(async()=>{actors[0].testUserPermission=()=>false;return true;});
    if(kind==="edited") confirm.mockImplementationOnce(async()=>{message.flags[scope].campRequest.choice.careIds=[];return true;});
    await expect(approveCamp(message)).rejects.toThrow();
    expect(time.advance).not.toHaveBeenCalled();
    expect(actors[0].update).not.toHaveBeenCalled();
  });
