import { afterEach, expect, it, vi } from "vitest";
import { character } from "../src/character/actor";
import { companionHP } from "../src/character/companion";
import { initDaily } from "../src/character/lifecycle";
import { revert } from "../src/character/wizard";
import { deriveLink, syncFollower } from "../src/core/followers";
import { healthState } from "../src/depth/health";
import { initialSurvival } from "../src/depth/rules";

const id=n=>String(n).padStart(16,"0"),copy=structuredClone;
afterEach(()=>vi.unstubAllGlobals());
function fixture(){
  const gm={id:id(1),isGM:true,role:4,active:true};
  const confirm=vi.fn(async()=>true);
  const actors=new Map();
  vi.stubGlobal("game",{ready:true,user:gm,users:new Map([[gm.id,gm]]),actors:{
    get:key=>actors.get(key),[Symbol.iterator]:()=>actors.values()
  },combats:[],socket:{connected:true},settings:{register:vi.fn(),get:(_,k)=>k==="labGM"?gm.id:k==="summons"?[]:{entries:[]}},
  i18n:{lang:"en",localize:k=>k}});
  vi.stubGlobal("CONST",{USER_ROLES:{GAMEMASTER:4}});
  vi.stubGlobal("foundry",{utils:{escapeHTML:s=>s},applications:{api:{DialogV2:{confirm}}}});
  function actor(n,name,type,system){
    const a={id:id(n),uuid:`Actor.${id(n)}`,name,type,items:[],isOwner:true,isToken:false,visible:true,testUserPermission:()=>true,
      system:{venue:"none",hp:{value:0,max:1,temp:0},npcScores:{con:12},survival:copy(initialSurvival),nonlethal:0,
        battle:{level:1},wallet:{gp:0,sp:0,pp:0,cp:0},magic:{},spellSlots:{},lastRest:null,extensions:{pools:{},tracks:{}},
        rulings:null,...system},
      toObject(){return {system:copy(this.system)}},
      update:vi.fn(async patch=>{
        if ("system.build.steps" in patch) a.system.build.steps=copy(patch["system.build.steps"]);
        if ("system.==masterLink" in patch) a.system.masterLink=copy(patch["system.==masterLink"]);
        if ("system.bond.rank" in patch) a.system.bond.rank=patch["system.bond.rank"];
        if ("system.hp.value" in patch) a.system.hp.value=patch["system.hp.value"];
        if ("system.survival.dead" in patch) a.system.survival.dead=patch["system.survival.dead"];
        if (a.system.build) a.system.hp.max=character(a).values.hp;
        if (a.system.masterLink?.kind==="familiar") a.system.hp.max=a.system.masterLink.halfHP;
        return a;
      })};
    actors.set(a.id,a);
    return a;
  }
  const master=actor(2,"Master","character",{hp:{value:20,max:36,temp:0},build:{
    version:1,race:"human",flexible:"wis",scores:{str:12,dex:12,con:12,int:12,wis:16,cha:12},
    steps:Array.from({length:4},(_,i)=>({job:"druid",die:8,ranks:{},feats:[],choice:i?"":"animal",variants:[]}))
  }});
  const {spellSlots,lastRest,extensions,rulings}=master.system;
  master.system.build.steps.at(-1).undo={hp:11,after:20,daily:JSON.stringify([spellSlots,lastRest,extensions,rulings])};
  const familiar=(n,name,value)=>actor(n,name,"npc",{hp:{value,max:18,temp:0},
    masterLink:deriveLink(master,{master:master.id,kind:"familiar",offset:0,growth:7,evolutionPoints:0})});
  const legacy=(n,name,{value,max,damage=4,drain=4,levels=1})=>actor(n,name,"npc",{
    bond:{master:master.id,rank:4},hp:{value,max,temp:0},abilityDamage:{con:damage},abilityDrain:{con:drain},
    negativeLevels:{temp:0,permanent:levels}
  });
  return {actor,master,familiar,legacy,confirm};
}

it("keeps a dead familiar's HP on master growth while preserving living injuries",async()=>{
  const {master,familiar,confirm}=fixture();
  const dead=familiar(3,"Dead",-12),injured=familiar(4,"Injured",-11);
  expect(healthState(dead)).toBe("dead");
  expect(healthState(injured)).toBe("dying");
  master.system.hp.max=44;
  for (const pet of [dead,injured]) await syncFollower(pet);
  expect(dead.system.masterLink.halfHP).toBe(22);
  expect(dead.system.hp.value).toBe(-12);
  expect(healthState(dead)).toBe("dead");
  expect(injured.system.hp.value).toBe(-7);
  expect(injured.system.hp.max-injured.system.hp.value).toBe(29);
  expect(confirm).not.toHaveBeenCalled();
});

it("preserves the death of a companion even when its new form has higher CON",async()=>{
  const {actor,master}=fixture();
  const pet=actor(4,"Wolf","npc",{hp:{value:-15,max:companionHP(4),temp:0},
    masterLink:deriveLink(master,{master:master.id,kind:"companion",offset:0,growth:7,evolutionPoints:0})});
  expect(healthState(pet)).toBe("dead");
  master.system.build.steps.push(...Array.from({length:3},()=>({job:"druid",die:8,ranks:{},feats:[],variants:[]})));
  await syncFollower(pet);
  expect(pet.system).toMatchObject({masterLink:{rank:7},hp:{value:-15},survival:{dead:true}});
  expect(healthState(pet)).toBe("dead");
});
it("warns about zero and death before reverting, and includes old bond companions",async()=>{
  const {actor,master,familiar,confirm}=fixture();
  const zero=familiar(3,"Zero",5),lethal=familiar(4,"Lethal",-7);
  actor(5,"Legacy","npc",{bond:{master:master.id,rank:4},hp:{value:4,max:companionHP(4),temp:0}});
  confirm.mockImplementationOnce(async ({content})=>{
    expect(content).toContain("Zero · HP 5 → 0 · Warning: reaches or drops below 0 HP");
    expect(content).toContain("Lethal · HP -7 → -12 · Warning: reaches the death threshold");
    expect(content).toContain("Legacy · HP 4 → -3 · Warning: reaches or drops below 0 HP");
    expect(master.update).not.toHaveBeenCalled();
    return false;
  });
  await revert(master);
  expect(master.system.build.steps).toHaveLength(4);
  expect(zero.system.hp.value).toBe(5);
  await revert(master);
  expect(master.system.build.steps).toHaveLength(3);
  for (const pet of [zero,lethal]) await syncFollower(pet);
  expect([zero.system.hp.value,lethal.system.hp.value]).toEqual([0,-12]);
  expect(confirm).toHaveBeenCalledTimes(2);
});

it("P16.8A M6 previews legacy companion rollback from the injured maximum, including the HP floor and death",async()=>{
  const {master,legacy,confirm}=fixture();
  legacy(3,"Wounded",{value:4,max:5});
  legacy(4,"At floor",{value:1,max:1,levels:2});
  legacy(5,"At risk",{value:-8,max:5});
  confirm.mockResolvedValueOnce(false);

  await revert(master);

  const {content}=confirm.mock.calls[0][0];
  // Rank 4 → 3 with 4 CON damage, 4 drain and one negative level: max 5 → 2.
  expect(content).toContain("Wounded · HP 4 → 1\n");
  expect(content).toContain("At floor · HP 1 → 1\n");
  expect(content).toContain("At risk · HP -8 → -11 · Warning: reaches the death threshold");
  expect(master.update).not.toHaveBeenCalled();
});

it("P16.8A M6 preserves legacy companion wounds, the HP floor and death when synchronizing growth",async()=>{
  const {master,legacy}=fixture();
  const wounded=legacy(3,"Wounded",{value:4,max:5});
  const floor=legacy(4,"At floor",{value:1,max:1,damage:6,drain:8,levels:2});
  const dead=legacy(5,"Dead",{value:-11,max:5});
  expect([healthState(wounded),healthState(floor),healthState(dead)]).toEqual(["well","well","dead"]);
  const on=vi.fn();
  vi.stubGlobal("Hooks",{on});
  vi.useFakeTimers();
  try {
    initDaily();
    master.system.build.steps.push(...Array.from({length:3},()=>({job:"druid",die:8,ranks:{},feats:[],variants:[]})));
    on.mock.calls.find(([event])=>event==="updateActor")[1](master);
    await vi.advanceTimersByTimeAsync(120);
  } finally {vi.useRealTimers()}

  // At rank 7 the wounded companion's effective max is 22 and it is still missing 1 HP.
  expect(wounded.system).toMatchObject({bond:{rank:7},hp:{value:21}});
  expect(floor.system).toMatchObject({bond:{rank:7},hp:{value:1}});
  expect(dead.system).toMatchObject({bond:{rank:7},hp:{value:-11},survival:{dead:true}});
  expect(healthState(dead)).toBe("dead");
});

it("refuses a rollback if a masterLink follower joins during confirmation",async()=>{
  const {master,familiar,confirm}=fixture();
  confirm.mockImplementationOnce(async()=>{familiar(3,"New",5);return true});
  await expect(revert(master)).rejects.toThrow("Conflict");
  expect(master.update).not.toHaveBeenCalled();
});
