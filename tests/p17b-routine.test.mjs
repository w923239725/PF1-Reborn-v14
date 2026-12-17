import { afterEach, expect, it, vi } from "vitest";
import { character } from "../src/character/actor";
import { bind } from "../src/character/lifecycle";
import { followerPreview, legacyCompanionVitals } from "../src/core/followers";
import { initialSurvival } from "../src/depth/rules";
import { emptyPolicy } from "../src/governance/policy";
import { planRoutine, roster, settleRoutine } from "../src/qol/routine";
import { carriedInventory } from "../src/quarter/load";
import { durationSeconds, timedSpells } from "../src/time/effects";

const id=n=>String(n).padStart(16,"0"),scope="pf1-reborn";
const collection=()=>Object.assign([],{get(key){return this.find(a=>a.id===key)}});
const timer=(n,key,end=1,level=3)=>({id:id(n),kind:"spell",key,end,level});
const slot=(...spells)=>({capacity:spells.length,known:[...new Set(spells)],prepared:spells,spent:[]});
afterEach(()=>vi.unstubAllGlobals());

function fixture() {
  const gm={id:id(1),active:true,isGM:true,role:4};
  const owner={id:id(2),active:true,isGM:false},observer={id:id(3),active:true,isGM:false};
  const outsider={id:id(4),active:true,isGM:false};
  const actors=collection(),users=new Map([gm,owner,observer,outsider].map(u=>[u.id,u]));
  const create=vi.fn(async data=>({...data,sheet:{render:vi.fn()}}));
  const input=vi.fn(async()=>({kind:"companion",growth:"7"}));
  let log=[],seq=100;
  const doc={getFlag:(_,key)=>key==="economyV1"?structuredClone(log):undefined,
    update:async data=>{log=structuredClone(data[`flags.${scope}.economyV1`]);return doc}};
  const pack={locked:false,documentName:"JournalEntry",metadata:{packageType:"world"},ownership:{PLAYER:"NONE",TRUSTED:"NONE",ASSISTANT:"NONE"},
    testUserPermission:u=>u.isGM,getDocument:async()=>doc,getDocuments:async()=>[doc],set(){}};
  const settings={labGM:gm.id,governance:emptyPolicy(),quartermaster:true,settlement:"chat",
    partyRoster:{version:1,members:[],stewards:[],vault:""}};
  vi.stubGlobal("CONST",{USER_ROLES:{GAMEMASTER:4}});
  vi.stubGlobal("game",{user:gm,users,actors,world:{id:"p17b"},ready:true,socket:{connected:true},combats:[],scenes:[],
    modules:new Map(),messages:new Map(),packs:new Map([["world.rebornledger",pack]]),time:{worldTime:1000},
    settings:{get:(_,key)=>settings[key],settings:new Map()},i18n:{lang:"en",localize:k=>k}});
  vi.stubGlobal("foundry",{documents:{Actor:{create}},
    utils:{escapeHTML:s=>s,randomID:()=>id(seq++)},applications:{api:{DialogV2:{input}}}});
  vi.stubGlobal("ui",{notifications:{info:vi.fn(),warn:vi.fn(),error:vi.fn()}});
  const owned=new Map([[owner.id,3],[observer.id,2]]);
  const actor=(key,type="character",system={},permissions=new Map(owned))=>{
    const a={id:key,uuid:`Actor.${key}`,name:"Ash",type,permissions,
      visible:true,isToken:false,isOwner:true,hasPlayerOwner:type==="character",prototypeToken:{hidden:false},items:collection(),
      system:{venue:"none",hp:{value:8,max:20,temp:0},nonlethal:0,survival:structuredClone(initialSurvival),
        wallet:{pp:0,gp:0,sp:0,cp:0},magic:{},spellSlots:{},timed:{entries:[]},battle:{level:5},...system},
      testUserPermission:(u,p)=>u.isGM||(permissions.get(u.id)??0)>=(p==="OWNER"?3:2),
      getFlag:(_,k)=>k==="financeStep"?a.financeStep:undefined,
      toObject:()=>({system:structuredClone(a.system)}),
      async update(data){
        a.financeStep=data[`flags.${scope}.financeStep`];
        if (data["system.timed.entries"]) a.system.timed.entries=structuredClone(data["system.timed.entries"]);
        for (const [k,v] of Object.entries(data)) if (k.startsWith("system.spellSlots."))
          a.system.spellSlots[k.split(".")[2]].spent=structuredClone(v);
        return a;
      }};
    actors.push(a);
    return a;
  };
  const scores={str:12,dex:12,con:12,int:18,wis:12,cha:12};
  const build=(job="wizard",choice="familiar")=>({version:1,race:"human",flexible:"int",scores:{...scores},
    steps:Array.from({length:5},(_,i)=>({job,die:job==="druid"?8:6,ranks:{},feats:[],variants:[],choice:i?"":choice}))});
  const caster=actor(id(11),"character",{build:build(),spellSlots:{"wizard-1":slot("mage-armor","mage-armor")}});
  const request=(target,spell="mage-armor")=>({name:"Dawn",entries:[{caster:caster.id,book:"wizard",spell,source:"slot",targets:[target.id]}]});
  const message=(queue,revision)=>{
    const m={id:id(99),author:owner,isContentVisible:true,whisper:[gm.id,owner.id],
      getFlag:(_,key)=>key==="routine"?{queue,revision}:undefined};
    game.messages.set(m.id,m);
    return m;
  };
  return {gm,owner,observer,outsider,actors,settings,caster,actor,build,request,message,input,create,doc,readLog:()=>log};
}

it("preserves the same wounds when advancing a companion under Bear's Endurance",()=>{
  const {actor,build}=fixture();
  const master=actor(id(14),"character",{build:build("druid","animal")});
  const pet=actor(id(15),"npc",{timed:{entries:[timer(82,"bears-endurance")]},hp:{value:1,max:34,temp:0},
    masterLink:{kind:"companion",master:master.id,growth:7,rank:4,offset:0,evolutionPoints:0}});
  expect(followerPreview(pet,master,30).value).toBe(9);
  pet.system.bond={master:master.id,rank:4};
  delete pet.system.masterLink;
  expect(legacyCompanionVitals(pet,5).value).toBe(9);
});
it("offers attending manual PCs and both follower links only with disclosure and master ownership",()=>{
  const {caster,owner,observer,settings,actor,request}=fixture();
  const master=actor("AlphaZ0000000012"),manual=actor("BetaZY0000000012");
  const absent=actor(id(13)),bound=actor(id(14),"npc",{masterLink:{master:master.id,kind:"familiar",rank:3}});
  const legacy=actor(id(15),"npc",{bond:{master:master.id,rank:3}});
  const stale=actor(id(16),"npc",{bond:{master:absent.id,rank:3}});
  settings.partyRoster.members=[master.id,manual.id,caster.id];
  game.user=owner;
  const ids=()=>roster().targets.map(a=>a.id);
  expect(ids()).toEqual([caster.id,master.id,manual.id,bound.id,legacy.id]);
  const names=roster().targets.map(a=>a.name);
  expect(new Set(names).size).toBe(names.length);
  expect(names[1]).toMatch(/Ash · #[A-Za-z0-9]{5,16}$/);
  expect(roster().casters.map(a=>a.id)).toEqual([caster.id]);
  expect(planRoutine(request(bound)).summary).toContain(names[3]);
  expect(()=>planRoutine(request(stale))).toThrow("Blocked");
  bound.permissions.set(observer.id,3);
  game.user=observer;
  expect(ids()).not.toContain(bound.id);
  game.user=owner;
  bound.permissions.delete(owner.id);
  bound.permissions.set(owner.id,2);
  expect(ids()).toContain(bound.id);
  game.scenes=[{tokens:[{actorId:master.id,hidden:true}]}];
  expect(ids()).not.toContain(bound.id);
  expect(()=>planRoutine(request(bound))).toThrow("Blocked");
  game.scenes=[];
  legacy.system.bond.suspended=true;
  expect(ids()).not.toContain(legacy.id);
  game.combats=[{started:true,turns:[{token:{actorId:master.id}}]}];
  expect(ids()).not.toContain(bound.id);
});

it("settles a delayed player request at the GM clock and rejects a genuinely changed timer image",async()=>{
  const {caster,owner,actor,settings,request,message,readLog}=fixture();
  const manual=actor(id(21));
  settings.partyRoster.members=[manual.id];
  const queue=request(manual),{revision}=planRoutine(queue,owner);
  game.time.worldTime=1003;
  expect(planRoutine(queue,owner).revision).toBe(revision);
  manual.system.timed.entries.push(timer(50,"mage-armor",12000));
  await expect(settleRoutine(queue,revision,message(queue,revision))).rejects.toMatchObject({code:"Conflict"});
  expect(readLog()).toEqual([]);
  expect(caster.system.spellSlots["wizard-1"].spent).toEqual([]);
  const fresh=planRoutine(queue,owner).revision;
  game.time.worldTime=1006;
  await settleRoutine(queue,fresh,message(queue,fresh));
  expect(manual.system.timed.entries.map(t=>t.end)).toEqual([12000,19006]);
  expect(readLog().at(-1)).toMatchObject({time:1006,phase:"done"});
});

it("rechecks the player's master permission after staging the batch and does not debit on revocation",async()=>{
  const {caster,owner,actor,settings,request,message,doc,readLog}=fixture();
  const master=actor(id(21)),familiar=actor(id(22),"npc",{masterLink:{master:master.id,kind:"familiar",rank:5}});
  settings.partyRoster.members=[master.id];
  const queue=request(familiar),{revision}=planRoutine(queue,owner);
  const update=doc.update;
  doc.update=async data=>{
    const saved=await update(data),row=readLog().at(-1);
    if (row?.phase==="applying") master.permissions.set(owner.id,2);
    return saved;
  };
  await expect(settleRoutine(queue,revision,message(queue,revision))).rejects.toMatchObject({code:"Blocked"});
  expect(caster.system.spellSlots["wizard-1"].spent).toEqual([]);
  expect(familiar.system.timed.entries).toEqual([]);
  expect(readLog().at(-1)).toMatchObject({phase:"undone"});
});

it.each(["masterLink","bond"])("uses the requesting player, not the reviewing GM, for %s targets",async link=>{
  const {gm,caster,owner,actor,settings,request,message,doc,readLog}=fixture();
  const master=actor(id(21)),follower=actor(id(22),"npc",{[link]:{master:master.id,rank:5}});
  settings.partyRoster.members=[master.id];
  const queue=request(follower),{revision}=planRoutine(queue,owner);
  const m=message(queue,revision);
  master.permissions.set(owner.id,2);
  game.user=owner;
  expect(roster().targets.map(a=>a.id)).not.toContain(follower.id);
  expect(()=>planRoutine(queue)).toThrow("Blocked");
  game.user=gm;
  expect(roster().targets.map(a=>a.id)).toContain(follower.id);
  await expect(settleRoutine(queue,revision,m)).rejects.toMatchObject({code:"Blocked"});
  expect(readLog()).toEqual([]);

  master.permissions.set(owner.id,3);
  const update=doc.update;
  doc.update=async data=>{
    const saved=await update(data);
    if (readLog().at(-1)?.phase==="applying") {
      master.permissions.set(owner.id,2);
      owner.isGM=true;
    }
    return saved;
  };
  await expect(settleRoutine(queue,revision,m)).rejects.toMatchObject({code:"Blocked"});
  expect(caster.system.spellSlots["wizard-1"].spent).toEqual([]);
  expect(follower.system.timed.entries).toEqual([]);
  expect(readLog().at(-1)).toMatchObject({phase:"undone"});
});

it("uses the highest enhancement for all six abilities and restores derivation when the timers are removed",()=>{
  const {caster}=fixture();
  const belt={kind:"gear",contentId:"magic-belt-of-mighty-constitution-6",
    carried:true,equipped:true,quantity:1,identified:true,weight:1};
  const unbuffed=character(caster);
  caster.items.push({id:id(23),type:"gear",system:belt});
  const before=character(caster);
  const buffs=["bulls-strength","cats-grace","bears-endurance","foxs-cunning","owls-wisdom","eagles-splendor"];
  caster.system.timed.entries=buffs.concat("foxs-cunning").map((key,i)=>timer(30+i,key));
  expect(carriedInventory(caster).boosts).toEqual({str:4,dex:4,con:4,int:4,wis:4,cha:4});
  expect(character(caster).score).toEqual({str:16,dex:16,con:18,int:24,wis:16,cha:16});
  expect(character(caster).values.hp).toBe(before.values.hp);
  caster.items.length=0;
  expect(character(caster).score.con).toBe(16);
  expect(character(caster).values.hp).toBe(unbuffed.values.hp+10);
  caster.system.timed.entries=[];
  expect(character(caster).score).toEqual(unbuffed.score);
});

it("uses AoN durations without admitting non-timer pools or splitting personal buffs across targets",()=>{
  const {caster,actor,settings,request}=fixture();
  for (const [key,seconds] of Object.entries({"bears-endurance":180,"foxs-cunning":180,"owls-wisdom":180,"eagles-splendor":180,
    darkvision:10800,"delay-poison":10800,"endure-elements":86400,"comprehend-languages":1800,
    tongues:1800,"air-walk":1800,"overland-flight":10800,"water-walk":1800})) {
    const spell=timedSpells.find(s=>s.id===key);
    expect(spell,key).toBeDefined();
    expect(durationSeconds(spell,3),key).toBe(seconds);
  }
  expect(timedSpells.some(s=>["stoneskin","false-life","water-breathing"].includes(s.id))).toBe(false);
  const manual=actor(id(22));
  settings.partyRoster.members=[manual.id];
  caster.system.spellSlots["wizard-1"]=slot("comprehend-languages");
  expect(()=>planRoutine(request(manual,"comprehend-languages"))).toThrow("Blocked");
  expect(planRoutine(request(caster,"comprehend-languages")).summary).toContain("Timer only");
});

it.each(["companion","familiar"])("creates a private %s with only the master's player OWNERs",async kind=>{
  const {caster,owner,observer,outsider,input,create,build}=fixture();
  if (kind==="companion") caster.system.build=build("druid","animal");
  input.mockResolvedValue({kind,growth:"7"});
  await bind(caster);
  const [data]=create.mock.calls[0];
  expect(data.ownership).toEqual({default:0,[owner.id]:3});
  expect(data.ownership).not.toHaveProperty(observer.id);
  expect(data.ownership).not.toHaveProperty(outsider.id);
  expect(data.system.masterLink).toMatchObject({master:caster.id,kind});
  expect(data.prototypeToken.actorLink).toBe(true);
  if (kind==="familiar") expect(data.system.hp.value).toBe(10);
});
