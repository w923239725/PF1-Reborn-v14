import { afterEach, beforeAll, it, expect, vi } from "vitest";
import { character, protectedPath } from "../src/character/actor";
import { casting, dailyReset, recoveryMax } from "../src/character/daily";
import { advance as advanceTime, plan as planTime } from "../src/time/panel";
import { applyTreatment, day, due, initialSurvival, recover, restore, snapshot, state, zeros } from "../src/depth/rules";
import { callParty, camp, campPlan, party, partyCheck, undoCamp } from "../src/depth/party";
import { dueLabels, treat, undoDepth, view } from "../src/depth/service";
import { concentration, focusForm, resolveFocus } from "../src/depth/concentration";
import { healthState, highlight, manualMax, profile, restRisk, restVitals, syncCon } from "../src/depth/health";
import { restPatch } from "../src/character/sheet";
import { difficulty } from "../src/lab/actions";
import { writerEpoch } from "../src/lab/authority";
import { LabError } from "../src/lab/settlement";
import { activeHold, recordedHold } from "../src/lab/relations";
import { ledger, undo } from "../src/economy/ledger";
import { canSpend, activeTurn } from "../src/lab/turn";
import { events, statuses } from "../src/lab/battle-state";
import { change, commit, hitChange, reverse } from "../src/lab/battle-ledger";
import { start as eventFor } from "../src/lab/battle";
import { castMenu, manageEffects, spellStats } from "../src/spells/cast";
import { byId } from "../src/spells/catalog";
import { energyTypes } from "../src/rules/mitigation";
import { bonuses } from "../src/spells/effects";
import { replaceCombatSizes } from "../src/character/stature";
import { wolf } from "../src/character/companion";
import { emptyPolicy } from "../src/governance/policy";
import { defaultLoadout } from "../src/rules/loadout";
import { emptyHazard } from "../src/core/types";
import { initHazards,readHazard,saveHazard,triggerHazard,undoHazard } from "../src/core/hazard";
import { initHazardIndex,saveSecret } from "../src/core/hazard-store";
import { issuedSummon,trust } from "../src/forms/batches";
import { deriveLink,setMaster,syncFollower } from "../src/core/followers";
import { familiarSkills } from "../src/character/companion";
import { stamp } from "../src/character/actor";
import { bind,initDaily } from "../src/character/lifecycle";
import { animal } from "../src/core/types";
import { explore, playMode, initExploration } from "../src/ux/exploration";
import { encounterEpoch, initRequests, review } from "../src/ux/requests";
import { healthControl, healthValue, initVitals, settleHealth, tokenHealthControl } from "../src/ux/vitals";
import { digest } from "../src/lab/stamp";
import { narrative } from "../src/time/narrative";
import { assertNative, ensureSettled } from "../src/economy/ledger";
import { basic } from "../src/economy/pricing";
import { finishDefense, woundLevel, wounds } from "../src/depth/wounds";

const scope="pf1-reborn",copy=structuredClone,id=n=>String(n).padStart(16,"0");
beforeAll(()=>initExploration());
afterEach(async()=>{await new Promise(resolve=>setTimeout(resolve,0));replaceCombatSizes(new Map());vi.unstubAllGlobals();vi.restoreAllMocks()});
function fixture() {
  let serial=100;
  const gm={id:id(1),isGM:true,active:true,role:4},pc={id:id(2),isGM:false,active:true,role:1};
  const settings={labGM:gm.id,house:{entries:[]},governance:emptyPolicy(),messageMode:"public"};
  const rolls=[],create=vi.fn(async m=>m),confirm=vi.fn(async()=>true);
  const update=function(patch){
    for(const [path,value] of Object.entries(patch)){
      const keys=path.split("."),key=keys.pop();let target=this;
      for(const k of keys)target=target[k]??={};
      if(key.startsWith("-="))delete target[key.slice(2)];
      else target[key.replace(/^==/,"")]=copy(value);
    }
    if (this._stats) this._stats.modifiedTime++;
    return Promise.resolve(this);
  };
  const doc=()=>({flags:{[scope]:{}},update:vi.fn(update),getFlag(ns,key){
    return key.split(".").reduce((v,k)=>v?.[k],this.flags[ns]);
  }});
  const book=doc();book.flags[scope].economyV1=[];
  const pack={documentName:"JournalEntry",metadata:{packageType:"world"},locked:false,
    ownership:{PLAYER:"NONE",TRUSTED:"NONE",ASSISTANT:"NONE"},testUserPermission:u=>u.isGM,
    getDocument:async()=>book,getDocuments:async()=>[book],set(){}};
  const actors=[3,4].map(n=>({...doc(),id:id(n),uuid:`Actor.${id(n)}`,isOwner:true,isToken:false,hasPlayerOwner:true,
    name:`Member ${n}`,type:"character",items:[],prototypeToken:{hidden:false},ownership:{default:2},testUserPermission:()=>true,
    toObject(){return {system:copy(this.system)}},
    system:{build:{version:1,race:"human",flexible:"int",scores:{str:14,dex:14,con:12,int:16,wis:12,cha:12},
      steps:Array.from({length:5},()=>({job:"wizard",die:6,ranks:{perception:1},feats:[],choice:"",variants:[]}))},
      abilityDamage:{...zeros},abilityDrain:{...zeros},nonlethal:0,negativeLevels:{temp:0,permanent:0},survival:copy(initialSurvival),
      venue:"none",house:{entries:[]},wallet:{gp:0,cp:0,sp:0,pp:0},hp:{value:9,max:35,temp:0},ac:12,initiative:2,
      battle:{fort:2,ref:3,will:5,level:5,sr:0,threatens:true,opportunities:1},attack:{cmb:4},magic:{bow:false,favored:0},
      timed:{entries:[]},loadout:copy(defaultLoadout),lastRest:null,
      spellSlots:{"wizard-1":{spent:[{id:"used"}],known:["shield"],prepared:["shield"]}},
      extensions:{pools:{daily:{spent:1,max:3,refresh:"rest"},other:{spent:1,max:3,refresh:"manual"}},tracks:{}}}
  }));
  actors.get=k=>actors.find(a=>a.id===k);
  const scene={id:id(5),active:true,tokens:[],walls:new Map(),regions:new Map(),levels:{size:1},grid:{size:100,type:1,distance:5,units:"ft"}};
  const turns=actors.map((actor,i)=>{
    const token={id:id(i+6),actor,actorLink:true,x:100*i,y:0,elevation:0,width:1,height:1,disposition:i?1:-1,
      level:"base",name:actor.name,parent:scene,object:{isVisible:true}};
    scene.tokens.push(token);return {actor,token,id:id(10+i)};
  });
  const c={...doc(),id:id(9),round:2,turn:0,turns,combatant:turns[0],started:true,active:true,scene};
  c.flags[scope].turnTracker="running";
  const callbacks=new Map(),timeSetting={id:id(21),_stats:{modifiedTime:10}};
  vi.stubGlobal("Hooks",{on:(name,cb)=>{callbacks.set(name,cb);return 1},off:name=>callbacks.delete(name)});
  const advance=vi.fn(async(delta,options)=>{
    game.time.worldTime+=delta;
    timeSetting._stats.modifiedTime++;
    callbacks.get("updateWorldTime")?.(game.time.worldTime,delta,options,game.user.id);
    return game.time.worldTime;
  });
  vi.stubGlobal("game",{ready:true,user:gm,users:new Map([[pc.id,pc],[gm.id,gm]]),actors,combats:[],scenes:{active:scene},
    socket:{connected:true},messages:new Map(),packs:new Map([["world.rebornledger",pack]]),modules:new Map(),
    settings:{storage:new Map([["world",{getSetting:()=>timeSetting}]]),settings:new Map(),get:(_,k)=>settings[k]},i18n:{lang:"en",localize:k=>k},
    time:{serverTime:569050,worldTime:100,advance}});
  vi.stubGlobal("CONST",{USER_ROLES:{GAMEMASTER:4},GRID_TYPES:{SQUARE:1}});
  vi.stubGlobal("ui",{notifications:{info:vi.fn(),warn:vi.fn(),error:vi.fn()}});
  vi.stubGlobal("foundry",{utils:{randomID:()=>id(serial++),escapeHTML:v=>v},documents:{ChatMessage:{create}},
    dice:{Roll:class{async evaluate(){return {total:rolls.shift()??10}}}},applications:{api:{DialogV2:{confirm,input:async()=>({choice:"lose"})}}}});
  const start=()=>{game.combat=c;game.combats=[c]};
  const choice={ids:actors.map(a=>a.id),care:true,watch:"A / B"};
  return {gm,pc,actors,a:actors[0],b:actors[1],rolls,create,c,turns,start,choice,confirm,pack,book,callbacks,settings};
}
it("projects one permission-checked sheet without a DOM, and invalidates callbacks on revocation or redraw",async()=>{
  const {a,pc,settings,create}=fixture();
  const {buildActorViewModel}=await import("../src/sheet/actor");
  game.user=pc;
  game.scenes=Object.assign([game.scenes.active],game.scenes);
  a.visible=true;
  a.items.get=id=>a.items.find(i=>i.id===id);
  Object.assign(a.system,{defenses:{touch:11,flat:10,maneuver:17,flatManeuver:15},experience:12500,
    spellSlots:{"wizard-1":{capacity:3,known:["shield"],prepared:["shield"],spent:[]}},
    profile:{defenseNotes:{ac:"Cover",cmd:"Trip",saves:"Poison",sr:""}},woundOverride:-1});
  const hidden={parent:a,id:id(88),name:"Hidden feature",type:"feat",system:{},visible:false,testUserPermission:()=>false};
  const masked={parent:a,id:id(89),name:"Hidden necklace",type:"gear",visible:true,testUserPermission:()=>true,
    system:{identified:false,unidentifiedName:"Pendant",kind:"magic",quantity:184,weight:3,price:987654}};
  const cloak={...masked,id:id(90),name:"Cloak",system:{identified:true,kind:"gear",contentId:"magic-cloak-of-resistance-1",quantity:1,weight:1,price:100000}};
  a.items.push(hidden,masked,cloak);
  let active=true;
  const model=()=>buildActorViewModel({actor:a},vi.fn(),()=>active);
  settings.hpPermission="gm";
  expect(model()["vitals-hp"].fields.hpCurrent.run).toBeUndefined();
  settings.hpPermission="approval";
  const vm=model();
  expect(JSON.stringify(vm)).not.toMatch(/Hidden necklace|Hidden feature|987654/);
  expect(vm.notes.fields.magic.text).toContain("Cloak");
  expect(vm["skills-table"].groups[0].rows.find(s=>s.id==="perception").cells.rank.text).toBe("5");
  expect(vm["defenses-table"].fields.flatCmd.text).toBe("15");
  expect(vm["defenses-table"].fields.fort.detail).toContain("Poison");
  expect(vm["spellbook-rings"].groups).toHaveLength(10);
  const effects=await import("../src/spells/effects");
  vi.spyOn(effects,"passiveBonuses").mockReturnValue([{stat:"guidance",type:"competence",value:1}]);
  const guidance=model();
  expect(guidance["defenses-table"].fields.fort.text).toBe(vm["defenses-table"].fields.fort.text);
  expect(guidance["skills-table"].groups[0].rows[0].cells.total).toEqual(vm["skills-table"].groups[0].rows[0].cells.total);
  const command=vm["vitals-hp"].fields.hpCurrent.run;
  a.system.secret=true;
  expect(model).toThrow("Blocked");
  expect(()=>command("-1")).toThrow("Conflict");
  a.system.secret=false;
  active=false;
  expect(()=>command("-1")).toThrow("Conflict");
  expect(create).not.toHaveBeenCalled();
  expect(a.update).not.toHaveBeenCalled();
});
it.each([
  [2,"-2",false,0,0,false,false],
  [2,"-5",false,0,-3,false,false],
  [-3,"-3",true,0,-6,false,false],
  [-5,"+2",false,0,-3,true,false],
  [-5,"+2",false,1,-3,false,false],
  [-3,"+3",true,0,0,false,false],
  [-11,"-1",true,0,-12,false,true],
  [3,"-16",false,0,-13,false,true]
])("R1-H1 applies token HP %i %s and the stable/death transition in one delta",async(hp,amount,stable,bleed,next,expectedStable,dead)=>{
  const {a,turns}=fixture(),token=turns[0].token;
  const npc={...a,type:"npc",isToken:true,token,system:copy(a.system)};
  npc.system.hp.value=hp;
  Object.assign(npc.system.survival,{stable,bleed});
  token.parent.tokens.get=k=>token.parent.tokens.find(t=>t.id===k);
  Object.assign(token,{actorLink:false,actor:npc,toObject:()=>({delta:{}}),update:vi.fn(async patch=>{
    npc.system.hp.value=patch["delta.system.hp.==value"];
    for (const [k,v] of Object.entries(patch)) if (k.includes("survival")) {
      if (k.endsWith("survival")) npc.system.survival=copy(v);
      else npc.system.survival[k.split(".").at(-1).replace("==","")]=v;
    }
    return token;
  })});
  await tokenHealthControl(npc,()=>{}).submit("hp",amount);
  expect(token.update).toHaveBeenCalledTimes(1);
  expect(npc.system.hp.value).toBe(next);
  expect(npc.system.survival).toMatchObject({stable:expectedStable,bleed});
  expect(!!npc.system.survival.dead).toBe(dead);
  if (dead) {
    npc.system.build.scores.con=18;
    expect(healthState(npc)).toBe("dead");
  }
  expect(a.system.hp.value).toBe(9);
});
it("R1-H1 rejects a partial token acknowledgement when the survival change did not land",async()=>{
  const {a,turns}=fixture(),token=turns[0].token;
  Object.assign(a,{type:"npc",isToken:true,token});
  token.parent.tokens.get=k=>token.parent.tokens.find(t=>t.id===k);
  Object.assign(token,{actorLink:false,toObject:()=>({delta:{}}),update:async()=>{a.system.hp.value=-12;return token;}});
  await expect(tokenHealthControl(a,()=>{}).submit("hp","=-12")).rejects.toThrow("Uncertain");
});
it.each(["temp","nonlethal"])("R1-H1 clears stable on a bleeding token while changing %s",async key=>{
  const {a,turns}=fixture(),token=turns[0].token;
  Object.assign(a,{type:"npc",isToken:true,token});
  Object.assign(a.system.survival,{stable:true,bleed:1});
  token.parent.tokens.get=k=>token.parent.tokens.find(t=>t.id===k);
  Object.assign(token,{actorLink:false,toObject:()=>({delta:null})});
  await tokenHealthControl(a,()=>{}).submit(key,"+1");
  expect(a.system.survival.stable).toBe(false);
  expect(a.update).toHaveBeenCalledOnce();
});
it("R1-M3 invalidates a health command when an intervening encounter leaves HP and turn unchanged",async()=>{
  const {a,settings}=fixture();
  settings.encounterEpoch=10;
  const prior=healthControl(a);
  settings.encounterEpoch++;
  await expect(prior.submit("hp","-1")).rejects.toThrow("Conflict");
  expect(a.update).not.toHaveBeenCalled();
});
it("R2-M2 refreshes the open GM health control after a failed epoch write, including consecutive edits",async()=>{
  const {a,c,callbacks,settings,start}=fixture();
  const {initSheetBlueprints}=await import("../src/sheet/index");
  const renderer=await import("../src/sheet/render");
  const render=vi.spyOn(renderer,"renderSheet").mockImplementation(()=>{});
  vi.spyOn(console,"error").mockImplementation(()=>{});
  vi.stubGlobal("document",{});
  game.settings.register=(_,k,config)=>{settings[k]??=config.default;};
  game.settings.set=vi.fn().mockRejectedValueOnce(Error("write rejected")).mockResolvedValueOnce(undefined);
  a.visible=true;
  Object.assign(a.system,{defenses:{},spellSlots:{},experience:0,woundOverride:-1});
  const sheet={actor:a,close:vi.fn()},root={parentElement:{querySelector:()=>({})},ownerDocument:document,dataset:{},isConnected:true};
  initRequests();
  start();callbacks.get("ready")();
  const observe=callbacks.get("deleteCombat");
  initSheetBlueprints();
  const mount=()=>callbacks.get("renderCreatureSheet")(sheet,{querySelector:()=>root});
  const hp=()=>render.mock.lastCall[1]["vitals-hp"].fields.hpCurrent;
  try {
    game.combat=null;game.combats=[];
    mount();
    for (const expected of [8,7]) {
      const saving=observe(c);
      callbacks.get(expected===8?"deleteCombat":"updateCombat")(c);
      expect(encounterEpoch()).toBeGreaterThan(0);
      await saving;
      expect(encounterEpoch()).toBe(0);
      await hp().run("-1");
      expect(a.system.hp.value).toBe(expected);
      mount();
      if (expected===8) start();
    }
    expect(ui.notifications.error).toHaveBeenCalledTimes(2);
  } finally {callbacks.get("closeCreatureSheet")(sheet);}
},15000);
it("R1-M3 expires a health whisper even if the encounter epoch cannot be saved",async()=>{
  const {a,gm,pc,settings,create,start,callbacks,c}=fixture();
  vi.resetModules();
  const requests=await import("../src/ux/requests");
  const vitals=await import("../src/ux/vitals");
  game.settings.register=(_,key,cfg)=>{settings[key]=cfg.default;};
  game.settings.set=vi.fn(async()=>{throw Error("offline");});
  vi.spyOn(console,"error").mockImplementation(()=>{});
  requests.initRequests();vitals.initVitals();
  game.scenes=Object.assign([game.scenes.active],game.scenes);
  settings.hpPermission="approval";game.user=pc;
  await vitals.healthControl(a).submit("hp","-1");
  const raw=create.mock.calls.at(-1)[0];
  const message={...raw,id:id(72),author:pc,timestamp:Date.now(),isContentVisible:true,getFlag:(ns,k)=>raw.flags[ns][k]};
  game.messages.set(message.id,message);game.user=gm;
  start();await callbacks.get("updateCombat")(c,{round:1});
  game.combats=[];game.combat=null;await callbacks.get("deleteCombat")(c);
  expect(requests.encounterEpoch()).toBe(0);
  await expect(requests.review(message,true)).rejects.toThrow("Conflict");
  expect(a.update).not.toHaveBeenCalled();
});
it("R1-M7 distinguishes manual HD, imported creature levels and casting level",async()=>{
  const {a}=fixture();
  const {buildActorViewModel}=await import("../src/sheet/actor");
  a.visible=true;
  Object.assign(a.system,{build:null,defenses:{},spellSlots:{},manualSkills:[],npcScores:{con:12},creature:{level:7}});
  const level=()=>buildActorViewModel({actor:a},vi.fn(),()=>true)["header-identity"].fields.level.text;
  expect(level()).toBe("7");
  a.system.manualHD=4;
  expect(level()).toBe("4");
  a.system.manualHD=null;a.system.creature=null;
  expect(level()).not.toBe("5");
});
it("R1-M5 conceals sealed features and their resource pools, retaining ordinary features",async()=>{
  const {a}=fixture();
  const {featuresWidget}=await import("../src/sheet/progression");
  a.system.build.steps.forEach(s=>s.job="barbarian");
  for (const type of ["class","feat","trait","race"]) a.items.push({id:`hidden-${type}`,name:`secret-${type}`,type,parent:a,
    system:{contentId:type==="class"?"class-barbarian":"",seal:"sealed",enabled:true}});
  a.items.push({id:"visible",type:"feat",name:"Visible feat",parent:a,system:{}});
  const view=featuresWidget({items:a.items,actor:a,viewer:game.user,hero:character(a),say:(_,en)=>en});
  expect(JSON.stringify(view)).toContain("Visible feat");
  expect(JSON.stringify(view)).not.toMatch(/hidden-|secret-|crb-rage/);
});
it("enables independent token controls only for the designated GM and writes through the token, not its prototype",async()=>{
  const {a,turns}=fixture();
  const {buildActorViewModel}=await import("../src/sheet/actor");
  const token=turns[0].token;
  const npc={...a,type:"npc",visible:true,isToken:true,token,system:copy(a.system)};
  Object.assign(npc.system,{defenses:{touch:10,flat:10,maneuver:10},spellSlots:{}});
  Object.assign(token,{actorLink:false,actor:npc,toObject:()=>({delta:{}}),update:vi.fn(async patch=>{
    npc.system.hp.value=patch["delta.system.hp.==value"];return token;
  })});
  token.parent.tokens.get=k=>token.parent.tokens.find(t=>t.id===k);
  const refresh=vi.fn();
  const vm=buildActorViewModel({actor:npc},refresh,()=>true);
  expect(vm["header-identity"].fields.advance).toBeUndefined();
  expect(vm["skills-table"].fields.craft).toBeUndefined();
  expect(vm["combat-core"].fields.babIteratives.run).toBeTypeOf("function");
  await vm["vitals-hp"].fields.hpCurrent.run("-2");
  expect(refresh).toHaveBeenCalledOnce();
  expect(token.update).toHaveBeenCalledWith({"delta.system.hp.==value":7});
  expect(npc.system.hp.value).toBe(7);
  expect(a.system.hp.value).toBe(9);
  expect(a.update).not.toHaveBeenCalled();
});
it("distinguishes the active combatant from an unlinked copy and blocks free play even off scene",()=>{
  const {a,b,start}=fixture();
  expect(playMode(a)).toBe("free");
  start();
  expect(playMode(a)).toBe("turn");
  expect(playMode(b)).toBe("waiting");
  expect(playMode({...a,isToken:true})).toBe("waiting");
  game.combat=null;
  expect(playMode(a)).toBe("waiting");
});
it("wound tiers use effective HP, invalidate derived skills and spells and never reduce HD or BAB",()=>{
  const {settings,a}=fixture();
  expect([76,75,51,50,26,25,-5].map(n=>woundLevel(n,0,100))).toEqual([0,1,1,2,2,3,3]);
  game.settings.settings.set(`${scope}.woundsPC`,{});
  const initial=character(a),raw=copy(a.system);
  settings.woundsPC="double";
  const wounded=character(a);
  expect(wounded.values).toMatchObject({hp:35,bab:initial.values.bab,attack:initial.values.attack-4,ac:initial.values.ac-4,
    initiative:initial.values.initiative-4,cmd:initial.values.cmd-4,will:initial.values.will-4});
  expect(wounded.ranks[0].total).toBe(initial.ranks[0].total-4);
  expect(casting(wounded,"wizard",1).cl).toBe(1);
  expect(a.system).toEqual(raw);
  a.system.hp.temp=18;
  expect(character(a).values).toEqual(initial.values);
  a.system.woundOverride=3;a.system.woundMod=-1;
  expect(wounds(a).penalty).toBe(5);
  expect(casting(character(a),"wizard",1).cl).toBe(1);
  settings.woundsPC="off";
  expect(character(a).values).toEqual(initial.values);
  a.system.defenses={maneuver:18,flat:11};
  finishDefense(a,{score:{dex:20},taken:["dodge"]});
  expect(a.system.defenses.flatManeuver).toBe(12);
});
it("applies encounter drain before the wound CL floor, without reviving a fully drained caster",()=>{
  const {a,settings,turns}=fixture();
  game.settings.settings.set(`${scope}.woundsPC`,{});
  settings.woundsPC="standard";
  a.system.hp.value=1;
  const cl=()=>spellStats({source:turns[0],book:"wizard",level:1}).cl;
  replaceCombatSizes(new Map(),new Map([[a.uuid,2]]));
  expect(cl()).toBe(1);
  a.system.build=null;
  expect(cl()).toBe(1);
  replaceCombatSizes(new Map(),new Map([[a.uuid,5]]));
  expect(cl()).toBe(0);
  expect(partyCheck("initiative",null).bonus(a,{conditions:new Set(["shaken"]),
    list:[{stat:"negativeLevels",source:"enervation",type:"drain",value:2}]})).toBe(-2);
});
it("records actual free spell debits with timers and reverses both, not the turn budget",async()=>{
  const {a,gm,start}=fixture();
  gm.targets=new Set();
  a.system.spellSlots["wizard-1"]={known:["shield"],prepared:["shield"],capacity:1,spent:[]};
  const cast=()=>explore(a,{kind:"spell",book:"wizard",level:1,spell:"shield"});
  await cast();
  expect(a.system.timed.entries).toMatchObject([{key:"shield",level:5}]);
  expect(a.system.spellSlots["wizard-1"].spent).toHaveLength(1);
  await expect(cast()).rejects.toThrow();
  start();
  await expect(undo((await ledger()).at(-1).id)).rejects.toThrow("Blocked");
  game.combat=null;game.combats=[];
  await undo((await ledger()).at(-1).id);
  expect(a.system.spellSlots["wizard-1"].spent).toEqual([]);
  expect(a.system.timed.entries).toEqual([]);
  start();
  await expect(cast()).rejects.toThrow();
});
it("shares limited-use counters with combat, refuses a second use, and restores the prior counter on undo",async()=>{
  const {a}=fixture();
  const item={id:id(70),parent:a,type:"feat",visible:true,name:"Signal",testUserPermission:()=>true,
    getFlag:()=>undefined,system:{technique:{template:"special",uses:1,manual:"Signal to allies"}}};
  a.items.push(item);
  a.items.get=k=>a.items.find(i=>i.id===k);
  const use=()=>explore(a,{kind:"technique",item:item.id});
  await use();
  expect(a.getFlag(scope,`techniqueUses.${item.id}`).ids).toHaveLength(1);
  await expect(use()).rejects.toThrow();
  const entry=(await ledger()).at(-1);
  a.system.lastRest=200;
  await expect(undo(entry.id)).rejects.toThrow();
  a.system.lastRest=null;
  await undo(entry.id);
  expect(a.getFlag(scope,`techniqueUses.${item.id}`)).toBeUndefined();
});
it("cannot carry a free exploration approval into combat or apply a stale target's healing",async()=>{
  const {a,b,gm,start,confirm}=fixture();
  gm.targets=new Set([{document:{actor:b},isVisible:true}]);
  a.system.build.steps[0].job="cleric";
  a.system.spellSlots["cleric-1"]={prepared:["cure-light-wounds"],capacity:1,spent:[]};
  const cast=()=>explore(a,{kind:"spell",book:"cleric",level:1,spell:"cure-light-wounds"});
  confirm.mockImplementationOnce(async()=>{b.system.hp.value++;return true;});
  await expect(cast()).rejects.toThrow("Conflict");
  confirm.mockImplementationOnce(async()=>{start();return true;});
  await expect(cast()).rejects.toThrow("Blocked");
  expect(a.system.spellSlots["cleric-1"].spent).toEqual([]);
  expect(b.system.hp.value).toBe(10);
});
it("verifies HP request author, expiry, policy, ownership, one-use receipt and undo including temporary HP",async()=>{
  const {a,pc,gm,settings,callbacks,create}=fixture();
  game.scenes=Object.assign([],{active:game.scenes.active});
  initVitals();
  const buttons=[],node={dataset:{},append:b=>buttons.push(b),ownerDocument:{createElement:()=>({dataset:{},addEventListener:(_,fn)=>buttons.push(fn)})},
    get lastElementChild(){return buttons.at(-1)}};
  const root={ownerDocument:{createElement:()=>node},querySelector:()=>null,querySelectorAll:()=>[],prepend:()=>{}};
  a.system.defenses={};
  settings.hpPermission="approval";game.user=pc;
  foundry.applications.api.DialogV2.input=async()=>({key:"temp",amount:"+7"});
  callbacks.get("renderCreatureSheet")({actor:a},{querySelector:()=>root});
  await buttons.find(x=>typeof x==="function")({});
  const raw=create.mock.calls[0][0];
  const message={...raw,id:id(79),author:pc,timestamp:Date.now(),isContentVisible:true,getFlag:(ns,k)=>raw.flags[ns][k]};
  game.messages.set(message.id,message);game.user=gm;
  await review(message,false);
  expect(a.system.hp.temp).toBe(0);
  settings.hpPermission="gm";
  await expect(review(message,true)).rejects.toThrow();
  settings.hpPermission="approval";
  const owns=a.testUserPermission;a.testUserPermission=()=>false;
  await expect(review(message,true)).rejects.toThrow();
  a.testUserPermission=owns;
  message.timestamp-=310000;
  await expect(review(message,true)).rejects.toThrow();
  message.timestamp=Date.now();
  await review(message,true);
  expect(a.system.hp.temp).toBe(7);
  await undo((await ledger()).at(-1).id);
  expect(a.system.hp.temp).toBe(0);
  await expect(review(message,true)).rejects.toThrow();
  expect(healthValue("hp",4,"-8",20)).toBe(-4);
  expect(healthValue("hp",4,"=-2",20)).toBe(-2);
  expect(()=>healthValue("nonlethal",2,"-3",20)).toThrow();
});
const adjust=(target,amount,drain=false)=>({kind:"adjust",target,amount,drain,dc:17});
const affliction=(unit="day")=>({kind:"afflict",entry:{kind:"disease",name:"Fever",interval:1,unit,onset:1,save:"fort",dc:15,cures:2,target:"str",amount:2}});
const clock={now:100,combat:"fight",round:2,turn:"2:0"};
const opts={max:35,canStabilize:true,canBleed:true,ward:false};
function healthEdit(a,key,amount) {
  const s=a.system;
  return settleHealth({actor:a.id,key,amount,revision:digest([a.uuid,s.hp.value,s.hp.temp,s.hp.max,s.nonlethal,
    a._stats?.modifiedTime,game.settings.get(scope,"hpPermission"),game.combat?.id,game.combat?.round,game.combat?.turn,encounterEpoch()])});
}
it.each(["hp","temp","nonlethal"])("H1 rejects direct %s changes after death, even by the writer",async key=>{
  const {a}=fixture();
  a.system.survival.dead=true;
  await expect(healthEdit(a,key,"+5")).rejects.toThrow("Blocked");
  expect(a.update).not.toHaveBeenCalled();
  a.system.survival.dead=undefined;
  a.system.hp.value=-20;
  await expect(healthEdit(a,key,"+1")).rejects.toThrow("Blocked");
});
it.each([[false,true],[true,false]])("H1 healing stabilizes only living non-bleeding characters (bleed %s)",async(bleeding,stable)=>{
  const {a}=fixture();
  a.system.hp.value=-5;a.system.survival.bleed=Number(bleeding);
  await healthEdit(a,"hp","+2");
  expect(a.system.survival.stable).toBe(stable);
  await healthEdit(a,"hp","-30");
  expect(a.system.survival).toMatchObject({dead:true,stable:false});
});
it("H1 allows only reductions above cap",()=>{
  expect(healthValue("hp",55,"-5",35)).toBe(50);
  expect(()=>healthValue("hp",55,"56",35)).toThrow();
});
it.each(["value","temp"])("R2-H1 releases a reservation without touching concurrently edited HP %s",async key=>{
  const {a,book}=fixture();
  const save=book.update.getMockImplementation();
  book.update.mockImplementationOnce(async function(patch){
    await save.call(this,patch);
    a.system.hp[key]=16;
    return this;
  });
  await expect(healthEdit(a,"hp","+3")).rejects.toThrow("Conflict");
  expect(a.update).not.toHaveBeenCalled();
  expect(a.system.hp[key]).toBe(16);
  expect((await ledger()).at(-1)).toMatchObject({phase:"undone",cursor:0});
  await ensureSettled();
  await healthEdit(a,"hp","+2");
  expect(a.system.hp.value).toBe(key==="value"?18:11);
});
it.each([false,true])("R2-H1 refunds only the committed spell, including interrupted compensation: %s",async interrupted=>{
  const {a,b,book,gm}=fixture();
  gm.targets=new Set([{document:{actor:b},isVisible:true}]);
  a.system.build.steps[0].job="cleric";
  a.system.spellSlots["cleric-1"]={prepared:["cure-light-wounds"],capacity:1,spent:[]};
  const save=book.update.getMockImplementation();
  book.update.mockImplementation(async function(patch){
    await save.call(this,patch);
    const row=this.flags[scope].economyV1.at(-1);
    if(row.phase==="applying" && row.cursor===1)b.system.hp.value=17;
    return this;
  });
  if(interrupted){
    vi.spyOn(console,"warn").mockImplementation(()=>{});
    a.update.mockImplementationOnce(a.update.getMockImplementation()).mockResolvedValueOnce(undefined);
  }
  await expect(explore(a,{kind:"spell",book:"cleric",level:1,spell:"cure-light-wounds"}))
    .rejects.toThrow(interrupted?"Uncertain":"Conflict");
  if(interrupted){
    const pending=(await ledger()).at(-1);
    expect(pending).toMatchObject({phase:"undoing",cursor:1});
    b.system.hp.temp=6;
    await undo(pending.id);
    expect(b.system.hp.temp).toBe(6);
  }
  expect(a.system.spellSlots["cleric-1"].spent).toEqual([]);
  expect(b.system.hp.value).toBe(17);
  expect(b.update).not.toHaveBeenCalled();
  expect((await ledger()).at(-1)).toMatchObject({phase:"undone",cursor:0});
  await ensureSettled();
});
it.each([true,false])("R3-M1 refunds only the spell after a lost acknowledgement, cursor saved: %s",async saved=>{
  const {a,b,book,gm}=fixture();
  gm.targets=new Set([{document:{actor:b},isVisible:true}]);
  a.system.build.steps[0].job="cleric";
  a.system.spellSlots["cleric-1"]={prepared:["cure-light-wounds"],capacity:1,spent:[]};
  const save=book.update.getMockImplementation();
  book.update.mockImplementationOnce(save).mockImplementationOnce(async function(patch){
    if (saved) await save.call(this,patch);
    b.system.hp.value=17;
    throw Error("cursor acknowledgement lost");
  });
  await expect(explore(a,{kind:"spell",book:"cleric",level:1,spell:"cure-light-wounds"}))
    .rejects.toThrow("cursor acknowledgement lost");
  expect(a.system.spellSlots["cleric-1"].spent).toEqual([]);
  expect(b.system.hp.value).toBe(17);
  expect(b.update).not.toHaveBeenCalled();
  expect((await ledger()).at(-1)).toMatchObject({phase:"undone",cursor:0,rollbackLimit:1});
  await ensureSettled();
});
it("R2-L2 successful health writes and undo accept only their own increasing modification stamps",async()=>{
  const {a}=fixture();a._stats={modifiedTime:41};
  await healthEdit(a,"hp","+3");
  expect([a._stats.modifiedTime,a.system.hp.value]).toEqual([42,12]);
  await undo((await ledger()).at(-1).id);
  expect([a._stats.modifiedTime,a.system.hp.value]).toEqual([43,9]);
});
it.each(["hp","temp","nonlethal"])("R2-M4 clears legacy bleeding/stable on a %s edit",async key=>{
  const {a}=fixture();
  a.system.hp.value=-5;
  Object.assign(a.system.survival,{stable:true,bleed:1});
  await healthEdit(a,key,"+1");
  expect(a.system.survival).toMatchObject({stable:false,bleed:1});
});
it.each([0,2])("R2-M4 adding bleed to %i removes stability in survival treatment",prior=>{
  const {a}=fixture(),v=snapshot(a);v.hp=-2;
  Object.assign(v.survival,{bleed:prior,stable:true});
  const after=applyTreatment(v,adjust("bleed",1),clock,opts);
  expect(after.survival).toMatchObject({bleed:prior+1,stable:false});
});
it.each(["max","document","turn"])("M5 rechecks %s after reserving the HP edit, before touching the actor",async field=>{
  const {a,book,c,start}=fixture();start();
  const update=book.update.getMockImplementation();
  book.update.mockImplementationOnce(async function(patch){
    await update.call(this,patch);
    if(field==="max")a.system.hp.max=10;
    if(field==="document")a._stats={modifiedTime:5};
    if(field==="turn")c.turn++;
    return this;
  });
  await expect(healthEdit(a,"hp","+4")).rejects.toThrow("Conflict");
  expect(a.update).not.toHaveBeenCalled();
  expect(a.system.hp.value).toBe(9);
});
it("M5 compensates an HP edit when the writer receives a turn change during the actor write",async()=>{
  const {a,start,c}=fixture();start();
  const update=a.update.getMockImplementation();
  a.update.mockImplementationOnce(async function(patch){
    await update.call(this,patch);
    c.turn++;
    return this;
  });
  await expect(healthEdit(a,"hp","+4")).rejects.toThrow("Conflict");
  expect(a.system.hp.value).toBe(9);
  expect((await ledger()).at(-1).phase).toBe("undone");
});
it.each(["loot","hazard"])("M3 never derives wounds for %s",type=>{
  const {a,settings}=fixture();
  a.type=type;
  game.settings.settings.set(`${scope}.woundsPC`,{});
  settings.woundsPC="double";
  expect(wounds(a)).toMatchObject({multiplier:0,penalty:0});
});
it("H2 at-will abilities and cantrips leave camp as the last undoable action",async()=>{
  const {a,gm,choice}=fixture();gm.targets=new Set();
  a.system.spellSlots["wizard-0"]={capacity:1,known:["detect-magic"],prepared:["detect-magic"],spent:[]};
  const item={id:id(70),parent:a,type:"feat",visible:true,name:"Signal",testUserPermission:()=>true,
    getFlag:()=>undefined,system:{technique:{template:"special",uses:0,manual:"Signal"}}};
  a.items.push(item);a.items.get=k=>a.items.find(i=>i.id===k);
  await camp(choice);
  const prior=await ledger();
  await explore(a,{kind:"spell",book:"wizard",level:0,spell:"detect-magic"});
  await explore(a,{kind:"technique",item:item.id});
  expect(await ledger()).toEqual(prior);
  await undoCamp();
  expect(game.time.worldTime).toBe(100);
});
it("H2 skips a historical 1.5.5 no-op on undo without dropping its duplicate guard",async()=>{
  const {book,choice}=fixture();
  await camp(choice);
  book.flags[scope].economyV1.push({version:1,id:id(97),request:id(98),phase:"done",purpose:"routine",steps:[],cursor:0});
  await undoCamp();
  expect(game.time.worldTime).toBe(100);
  expect((await ledger()).at(-1)).toMatchObject({request:id(98),phase:"undone"});
});
it.each(["success","rejected","unconfirmed"])("H2/M4 fresh approvals still work after %s epoch writes, not old requests",async result=>{
  const {a,gm,pc,callbacks,settings,create,start,c}=fixture();
  game.scenes=Object.assign([],{active:game.scenes.active});
  game.settings.register=(_,key,cfg)=>{settings[key]=cfg.default;};
  game.settings.set=vi.fn(async(_,key,v)=>{
    if(result==="rejected")throw Error("write denied");
    if(result==="success")settings[key]=v;
  });
  vi.spyOn(console,"error").mockImplementation(()=>{});
  initRequests();
  a.system.spellSlots["wizard-0"]={capacity:1,known:["detect-magic"],prepared:["detect-magic"],spent:[]};
  pc.targets=new Set();
  const send=async n=>{
    game.user=pc;
    await explore(a,{kind:"spell",book:"wizard",level:0,spell:"detect-magic"});
    const raw=create.mock.calls.at(-1)[0];
    const m={...raw,id:id(n),author:pc,timestamp:Date.now(),isContentVisible:true,getFlag:(ns,k)=>raw.flags[ns][k]};
    game.messages.set(m.id,m);game.user=gm;
    return m;
  };
  const first=await send(80);
  await review(first,true);
  await expect(review(first,true)).rejects.toThrow("Duplicate");
  expect(await ledger()).toEqual([]);
  const old=await send(81);
  start();await callbacks.get("updateCombat")(c,{round:1});
  game.combats=[];game.combat=null;
  await callbacks.get("deleteCombat")(c);
  expect(encounterEpoch()).toBe(settings.encounterEpoch);
  expect(ui.notifications.error).toHaveBeenCalledTimes(result==="success"?0:2);
  await expect(review(old,true)).rejects.toThrow("Conflict");
  await review(await send(82),true);
  expect(await ledger()).toEqual([]);
});
it.each(["assistant","disconnected"])("M4 ignores encounter writes by GM: %s",async mode=>{
  const {gm,start,callbacks,settings,c}=fixture();
  game.settings.register=(_,key,cfg)=>{settings[key]=cfg.default;};
  game.settings.set=vi.fn();
  initRequests();
  vi.spyOn(console,"error").mockImplementation(()=>{});
  if(mode==="assistant")gm.role=3;else game.socket.connected=false;
  start();await callbacks.get("updateCombat")(c,{round:1});
  expect(game.settings.set).not.toHaveBeenCalled();
  expect(ui.notifications.error).not.toHaveBeenCalled();
  expect(encounterEpoch()).toBe(0);
});
it("R2-M3 failed writes invalidate only prior messages, including after a GM reload",async()=>{
  const {a,gm,pc,callbacks,settings,create,start,c}=fixture();
  game.world={id:"epoch-world"};
  game.scenes=Object.assign([],{active:game.scenes.active});
  const store=new Map();
  vi.stubGlobal("localStorage",{getItem:k=>store.get(k)??null,setItem:(k,v)=>store.set(k,v),removeItem:k=>store.delete(k)});
  game.settings.register=(_,key,cfg)=>{settings[key]??=cfg.default;};
  const gate=Promise.withResolvers(),entered=Promise.withResolvers();
  game.settings.set=vi.fn().mockRejectedValueOnce(Error("start failed")).mockImplementationOnce(()=>{
    entered.resolve();return gate.promise;
  });
  vi.spyOn(console,"error").mockImplementation(()=>{});
  initRequests();
  pc.targets=new Set();
  a.system.spellSlots["wizard-0"]={capacity:1,known:["detect-magic"],prepared:["detect-magic"],spent:[]};
  const send=async n=>{
    game.user=pc;
    await explore(a,{kind:"spell",book:"wizard",level:0,spell:"detect-magic"});
    const raw=create.mock.calls.at(-1)[0];
    const m={...raw,id:id(n),author:pc,timestamp:Date.now(),isContentVisible:true,getFlag:(ns,k)=>raw.flags[ns][k]};
    game.messages.set(m.id,m);game.user=gm;
    return m;
  };
  const old=await send(80);
  start();await callbacks.get("updateCombat")(c,{round:1});
  game.combats=[];game.combat=null;
  const saving=callbacks.get("deleteCombat")(c);
  await entered.promise;
  const fresh=await send(81);
  gate.reject(Error("end failed"));await saving;
  await expect.soft(review(fresh,true)).resolves.toBeUndefined();
  expect(store.size).toBeGreaterThan(0);
  const restored={...old};game.messages.set(old.id,restored);
  vi.resetModules();
  const requests=await import("../src/ux/requests");
  const accepted=vi.fn();
  requests.registerRequest("exploration",accepted,false);
  requests.initRequests();
  game.socket.connected=false;
  await callbacks.get("ready")();
  game.socket.connected=true;
  await expect(requests.review(restored,true)).rejects.toThrow("Conflict");
  expect(accepted).not.toHaveBeenCalled();
  await requests.review(fresh,true);
  expect(accepted).toHaveBeenCalledOnce();
  game.settings.set.mockImplementation(async(_,key,value)=>{settings[key]=value;});
  start();await callbacks.get("updateCombat")(c,{round:1});
  expect(settings.encounterEpoch).toBe(3);
  expect(store.size).toBe(0);
});
it("H3 cleanses injuries and specific timers in the same reversible exploration debit",async()=>{
  const {a,b,gm}=fixture();
  gm.targets=new Set([{document:{actor:b},isVisible:true}]);
  a.system.build.flexible="wis";a.system.build.scores.wis=16;
  a.system.build.steps=Array.from({length:11},()=>({job:"cleric",die:5,feats:[],choice:"",variants:[],ranks:{}}));
  a.system.spellSlots["cleric-6"]={prepared:["heal"],capacity:1,spent:[]};
  b.system.abilityDamage.con=2;b.system.abilityDamage.str=3;b.system.abilityDrain.dex=1;
  b.system.negativeLevels.permanent=1;b.system.survival.bleed=1;b.system.nonlethal=5;
  b.system.survival.afflictions=[{...affliction().entry,id:id(91),next:900,successes:0,combat:""}];
  b.system.timed.entries=["blind","prone","sickened","stunned"].map((key,i)=>({key,id:id(70+i),level:1,end:900,kind:"condition"}));
  const prior=copy(b.system);
  await explore(a,{kind:"spell",book:"cleric",level:6,spell:"heal"});
  expect(b.system).toMatchObject({hp:{value:30},abilityDamage:zeros,abilityDrain:{dex:1},negativeLevels:{permanent:1},
    survival:{afflictions:[],bleed:0},nonlethal:0,timed:{entries:[{key:"prone"}]}});
  const log=await ledger();expect(log).toHaveLength(1);
  await undo(log[0].id);
  expect(b.system).toEqual(prior);
  expect(a.system.spellSlots["cleric-6"].spent).toEqual([]);
});
it("H3 a self-targeted Heal restores its own slot and rejects undo over a changed timer list",async()=>{
  const {a,gm}=fixture();gm.targets=new Set();
  a.system.build=null;a.system.battle.level=a.system.manualHD=11;
  a.system.spellSlots["cleric-6"]={prepared:["heal"],capacity:1,spent:[]};
  const blind={key:"blind",id:id(90),level:1,end:900,kind:"condition"};
  a.system.timed.entries=[blind];
  await explore(a,{kind:"spell",book:"cleric",level:6,spell:"heal"});
  expect(a.system.timed.entries).toEqual([]);
  const entry=(await ledger()).at(-1);
  a.system.timed.entries.push({...blind,key:"prone"});
  await expect(undo(entry.id)).rejects.toThrow("Conflict");
  expect(a.system.spellSlots["cleric-6"].spent).toHaveLength(1);
  a.system.timed.entries=[];
  await undo(entry.id);
  expect(a.system.timed.entries).toEqual([blind]);
  expect(a.system.spellSlots["cleric-6"].spent).toEqual([]);
});
it("H4 projects unselected characters' CON timer risk and discloses actual HP changes to the GM",()=>{
  const {a,b,choice}=fixture();
  choice.ids=[a.id];
  b.system.timed.entries=[{id:id(90),key:"bears-endurance",kind:"spell",level:5,end:160,conHP:10}];
  expect(()=>campPlan(choice)).toThrow("Blocked");
  expect(ui.notifications.warn).toHaveBeenCalledWith(expect.stringMatching(/not resting|nonparticipant/i));
  b.system.hp.value=30;
  expect(campPlan(choice).summary).toContain(`${b.name} · HP 30 → 20`);
});
function worldClock() {
  const f=fixture();
  const storage=game.settings.storage.get("world"),clock=storage.getSetting("core.time");
  storage.getSetting=key=>key==="core.time"?clock:undefined;
  game.scenes.active.getFlag=()=>undefined;
  return f;
}
it.each(["active","other"])("R2-H2 checks unlinked NPCs on the %s scene, not just their prototype",async which=>{
  const {a}=worldClock();
  const npc={...a,uuid:`Scene.${which}.Token.T.Actor.${a.id}`,isToken:true,type:"npc",system:copy(a.system)};
  const scene=which==="active"?game.scenes.active:{tokens:[]};
  scene.tokens.push({actorLink:false,actor:npc});
  game.scenes=Object.assign([scene],{active:game.scenes.active});
  npc.system.survival.saves=[{at:700,dc:12}];
  await expect(narrative("explore")).rejects.toThrow("Blocked");
  npc.system.survival.saves=[];
  npc.system.survival.afflictions=[{...affliction("minute").entry,id:id(91),next:120,successes:0,combat:"",expiresAt:500}];
  await expect(narrative("explore")).rejects.toThrow("Blocked");
  expect(game.time.worldTime).toBe(100);
  npc.system.survival.dead=true;
  await narrative("explore");
  expect(game.time.worldTime).toBe(700);
});
it("R2-M1 dead nonparticipants do not veto skips or camp; clean only expired timers and restore them on undo",async()=>{
  const {a,b,choice}=worldClock();
  choice.ids=[a.id];
  b.system.survival.dead=true;
  b.system.survival.saves=[{at:150,dc:12}];
  b.system.survival.afflictions=[{...affliction("minute").entry,id:id(91),next:120,successes:0,combat:"",expiresAt:500}];
  b.system.timed.entries=[{id:id(92),key:"bears-endurance",kind:"spell",level:5,end:160,conHP:10},
    {id:id(93),key:"shield",kind:"spell",level:5,end:50000}];
  const before=copy(b.system);
  await narrative("explore");
  await camp(choice);
  expect(b.system).toEqual({...before,timed:{entries:before.timed.entries.slice(1)}});
  await undoCamp();expect(b.system).toEqual(before);
});
it.each(["CON","save","poison","deadline"])("H5 stops a narrative skip before a %s event including the end boundary",async kind=>{
  const {a}=fixture();
  game.scenes.active.getFlag=()=>undefined;
  if(kind==="CON")a.system.timed.entries=[{id:id(90),key:"bears-endurance",kind:"spell",level:5,end:700,conHP:10}];
  if(kind==="save")a.system.survival.saves=[{at:700,dc:15}];
  if(kind==="poison")a.system.survival.afflictions=[{...affliction("minute").entry,id:id(91),next:700,successes:0,combat:"",expiresAt:701}];
  if(kind==="deadline")a.system.survival.afflictions=[{...affliction("minute").entry,id:id(91),next:80,successes:0,combat:"",expiresAt:700}];
  await expect(narrative("explore")).rejects.toThrow("Blocked");
  expect(game.time.advance).not.toHaveBeenCalled();
  expect(ui.notifications.warn).toHaveBeenCalledWith(expect.stringMatching(/strict/i));
});
it("H5 leaves paused, completed and future-only events outside the skip guard",async()=>{
  const {a}=fixture();
  game.scenes.active.getFlag=()=>undefined;
  const storage=game.settings.storage.get("world"),clock=storage.getSetting("core.time");
  storage.getSetting=key=>key==="core.time"?clock:undefined;
  a.system.survival.afflictions=[{pausedAt:60},{attempts:2,maxSaves:2},{next:701}].map((extra,i)=>({
    ...affliction("minute").entry,id:id(87+i),next:110,successes:0,combat:"",...extra}));
  a.system.survival.saves=[{at:701,dc:15}];
  await narrative("explore");
  expect(game.time.worldTime).toBe(700);
});
it.each(["care","ability"])("M2 rejects assistant reads and writes for routine %s",async kind=>{
  const {book,gm,pack}=fixture();
  book.flags[scope].economyV1=[{version:1,purpose:"routine",steps:[{kind}]}];
  gm.role=3;
  await expect(ledger()).rejects.toThrow("Unavailable");
  expect(()=>assertNative("routine",[{kind}])).toThrow("Unavailable");
  gm.role=4;pack.ownership.ASSISTANT="OBSERVER";
  pack.configure=vi.fn(async({ownership})=>{pack.ownership=ownership;});
  await ledger();
  expect(pack.ownership.ASSISTANT).toBe("NONE");
});
it.each(["potion","scroll","wand"])("L5 exploration spends a real %s and restores both the item and HP",async kind=>{
  const {a,gm}=fixture();gm.targets=new Set();
  a.system.build.steps[0].job="cleric";
  const item={id:id(77),parent:a,type:"gear",name:"Cure",img:"",visible:true,testUserPermission:()=>true,
    _stats:{modifiedTime:1},flags:{[scope]:{}},getFlag:a.getFlag,update:a.update,toObject(){return {system:copy(this.system)}},
    system:{identified:true,reserved:"",carried:true,equipped:false,weight:.5,kind:"gear",quantity:kind==="wand"?1:2,
      product:{recipe:{...basic,kind,slot:"none",enhancement:0,cl:1,spell:"cure-light-wounds"},charges:kind==="wand"?5:1}}};
  a.items.push(item);a.items.get=k=>a.items.find(i=>i.id===k);
  const before=copy(item.system);
  await explore(a,{kind:"device",item:item.id});
  expect(kind==="wand"?item.system.product.charges:item.system.quantity).toBe(kind==="wand"?4:1);
  expect(a.system.hp.value).toBeGreaterThan(9);
  await undo((await ledger()).at(-1).id);
  expect(item.system).toEqual(before);expect(a.system.hp.value).toBe(9);
});
async function trapFixture(combat=false) {
  const f=fixture(),{a,c,actors,turns,gm,b}=f;
  a.system.dr=0;
  const t=turns[0].token;
  t.actorId=a.id;t.object.document=t;
  c.scene.tokens.get=k=>c.scene.tokens.find(t=>t.id===k);
  c.scene.regions[Symbol.iterator]=c.scene.regions.values;
  game.scenes.get=k=>k===c.scene.id?c.scene:undefined;
  gm.targets=new Set([t.object]);
  const h={...b,id:id(45),uuid:`Actor.${id(45)}`,hasPlayerOwner:false,type:"hazard",
    system:{secret:true,hazardKey:await saveSecret({...emptyHazard,dc:25,half:true,count:0,flat:8})}};
  actors.push(h);
  if(combat)f.start();
  return {...f,h};
}
const entryTrap=(scene,region)=>({...emptyHazard,trigger:"entry",region:{scene,id:region},
  count:0,flat:2,save:"none"});
const trapRegion=(n,x=100)=>({id:id(n),levels:new Set(),tokens:new Set(),testPoint:vi.fn(p=>p.x>=x && p.x<x+100)});
const leg=(key,x=0,y=100)=>({id:key,origin:{level:"base",x,y:0},destination:{level:"base",x:y,y:0}});
const flushMoves=()=>new Promise(resolve=>setTimeout(resolve,0));
function autoTraps() {
  const get=game.settings.get;
  game.settings.get=(s,k)=>k==="settlement"?"auto":get(s,k);
}
async function summonedTrap(combat) {
  const f=await trapFixture(combat),{a,actors,c,gm,h,pc,turns}=f;
  const batch=id(71),template={...a,type:"npc",system:copy(a.system),flags:{[scope]:{summonBatchId:batch}}};
  template.update=vi.fn(a.update.getMockImplementation());
  actors[0]=template;
  const attach=(t,actor)=>{
    const local={system:{}},update=actor.update.getMockImplementation();
    Object.assign(actor,{isToken:true,type:"npc",token:t,uuid:`Scene.${c.scene.id}.Token.${t.id}.Actor.${template.id}`,
      system:copy(template.system),flags:{[scope]:{}}});
    Object.assign(t,{actor,actorId:template.id,baseActor:template,actorLink:false,
      getFlag:(ns,key)=>ns===scope && key==="summonBatchId"?batch:undefined,
      delta:{toObject:()=>copy(local)},toObject:()=>({delta:copy(local)}),
      update:vi.fn(async patch=>{
        for(const [path,value] of Object.entries(patch)) {
          const field=path.slice("delta.".length);
          await update.call(field.startsWith("system.")?local:actor,{[field]:value});
        }
        actor.system={...copy(template.system),...copy(local.system),
          hp:{...template.system.hp,...local.system.hp},survival:{...template.system.survival,...local.system.survival}};
        return t;
      })});
    t.object={isVisible:true,document:t};
    return t;
  };
  const t=attach(turns[0].token,a);
  const sibling=attach({...t,id:id(72)},{...a,update:vi.fn(a.update.getMockImplementation())});
  const forged=attach({...t,id:id(73)},{...a,update:vi.fn(a.update.getMockImplementation())});
  c.scene.tokens.push(sibling,forged);
  turns.push({id:id(74),token:sibling,actor:sibling.actor},{id:id(75),token:forged,actor:forged.actor});
  trust({id:batch,scene:c.scene.id,origin:turns[1].token.id,actor:f.b.id,user:pc.id,phase:"active",
    time:200,template:template.id,tokens:[t.id,sibling.id],count:2,signature:""});
  const region=trapRegion(76);
  c.scene.regions.set(region.id,region);
  h.system.hazardKey=await saveSecret(entryTrap(c.scene.id,region.id));
  gm.targets=new Set([t.object]);
  return {...f,t,sibling,forged,template};
}
it.each([false,true])("records a trap save, temp HP and reset state in one reversible operation (combat %s)",async combat=>{
  const {a,h,rolls,c,create}=await trapFixture(combat);
  a.system.hp.temp=2;rolls.push(20);
  const before=h.system.hazardKey;
  await triggerHazard(h);
  expect(a.system.hp).toMatchObject({value:7,temp:0});
  expect((await readHazard(h)).disabled).toBe(true);
  expect(create).not.toHaveBeenCalled();
  await expect(triggerHazard(h)).rejects.toThrow("Blocked");
  if(combat) {
    const e=events(c).at(-1);
    expect(e.results[c.turns[0].id].saved).toBe(true);
    expect(JSON.stringify(c.getFlag(scope,"events"))).not.toMatch(/DC 25|hazardKey|trap/);
    await reverse(c,e.id);
  } else await undoHazard(h);
  expect(h.system.hazardKey).toBe(before);
  expect(a.system.hp).toMatchObject({value:9,temp:2});
});
it.each([false,true])("seals and reverses a fatal hazard with the trap reset (combat %s)",async combat=>{
  const {a,h,rolls,c}=await trapFixture(combat);
  a.system.hp.value=-2;a.system.abilityDrain.con=2;rolls.push(1);
  await triggerHazard(h);
  expect(a.system.hp.value).toBe(-10);expect(a.system.survival.dead).toBe(true);
  a.system.abilityDrain.con=0;expect(healthState(a)).toBe("dead");
  a.system.abilityDrain.con=2;
  if(combat)await reverse(c,events(c).at(-1).id);else await undoHazard(h);
  expect(a.system.survival.dead).toBeUndefined();expect(a.system.hp.value).toBe(-2);
});
it.each([true,false])("P16R1 restores a synthetic hazard target's inherited HP, inherited temp=%s",async inheritTemp=>{
  const {a,h,turns,rolls}=await trapFixture();
  const t=turns[0].token;
  a.system.hp.temp=2;a.hasPlayerOwner=false;a.isToken=true;a.token=t;t.actorLink=false;
  const hp=inheritTemp?{}:{temp:2};
  t.baseActor={...a,isToken:false,system:copy(a.system)};
  game.actors[0]=t.baseActor;
  t.delta={toObject:()=>({system:{hp}})};t.toObject=()=>({delta:t.delta.toObject()});
  t.update=async patch=>{
    for(const [k,v] of Object.entries(patch)) {
      const path=k.slice(6);
      if(path.startsWith("system.hp.")) {
        const key=path.split(".").at(-1).replace(/^(==|-=)/,"");
        if(path.includes("-="))delete hp[key];else hp[key]=v;
        a.system.hp[key]=hp[key]??t.baseActor.system.hp[key];
      } else await a.update({[path]:v});
    }
    return t;
  };
  rolls.push(1);
  await triggerHazard(h);expect(hp).toEqual({value:3,temp:0});
  t.baseActor.system.hp.value++;
  await expect(undoHazard(h)).rejects.toThrow("Conflict");
  expect((await ledger()).at(-1).phase).toBe("done");
  t.baseActor.system.hp.value--;
  await undoHazard(h);
  expect(hp).toEqual(inheritTemp?{}:{temp:2});
});
it.each([false,true])("P16R1 preserves HP at zero effective rank, previously eligible=%s",async eligible=>{
  const {a,b}=fixture();
  a.visible=b.visible=true;b.type="npc";b.system.build=null;
  const choice={master:a.id,kind:"companion",offset:7,growth:7,evolutionPoints:0};
  if (eligible) b.system.masterLink=deriveLink(a,choice);
  b.system.hp={max:60,value:51,temp:0};
  await setMaster(b,stamp(b),{...choice,offset:0});
  expect(b.system.masterLink).toMatchObject({suspended:true,rank:0});
  if (eligible) expect(animal(b.system)).toMatchObject({rank:7,suspended:true});
  else expect(animal(b.system)).toBeUndefined();
  expect(b.system.hp.value).toBe(51);
  expect(manualMax(b.system,b.system,0)).toBe(60);
  expect(manualMax(b.system,b.system,1)).toBe(55);
});
it("P16R1 retains the last eligible animal's HD, attacks and saves during suspension, not a default level one",async()=>{
  const {a,b}=fixture();
  a.visible=b.visible=true;b.type="npc";b.system.build=null;b.system.battle.level=1;
  b.system.negativeLevels.temp=1;
  const choice={master:a.id,kind:"companion",offset:7,growth:7,evolutionPoints:0};
  b.system.masterLink=deriveLink(a,choice);
  const original=wolf(7,undefined,b.system);
  b.system.hp={value:original.values.hp,max:original.values.hp,temp:0};
  await setMaster(b,stamp(b),{...choice,offset:0});
  expect(profile(b,snapshot(b))).toMatchObject({hd:original.hd,status:"well"});
  expect(animal(b.system)).toMatchObject({rank:7,growth:7,suspended:true});
  expect(b.system.hp.value).toBe(original.values.hp);
  await syncFollower(b);
  expect(animal(b.system)).toMatchObject({rank:7,suspended:true});
  await setMaster(b,stamp(b),choice);
  expect(animal(b.system)).toMatchObject({rank:7,suspended:false});
  expect(b.system.hp.value).toBe(original.values.hp);
});
it("P16R1 rejects quick binding before the prompt during combat",async()=>{
  const {a,start}=fixture();start();
  const input=foundry.applications.api.DialogV2.input=vi.fn(async()=>null);
  await expect(bind(a)).rejects.toThrow("Blocked");
  expect(input).not.toHaveBeenCalled();
});
it("P16R1 freezes old bond updates during combat",async()=>{
  const {a,b,start}=fixture();start();b.type="npc";b.system.build=null;b.system.bond={master:a.id,rank:7};
  game.settings.register=vi.fn();
  const get=game.settings.get;
  game.settings.get=(s,k)=>k==="summons"?[]:get(s,k);
  const on=vi.spyOn(Hooks,"on");
  vi.useFakeTimers();
  try {
    initDaily();on.mock.calls.find(([k])=>k==="updateActor")[1](a);
    await vi.advanceTimersByTimeAsync(120);
    expect(b.update).not.toHaveBeenCalled();
  } finally {vi.useRealTimers()}
});
it("compensates the trap state when the target vetoes a world HP update",async()=>{
  const {a,h,rolls}=await trapFixture();
  const before=h.system.hazardKey;
  a.update.mockResolvedValueOnce(undefined);
  rolls.push(1);
  await expect(triggerHazard(h)).rejects.toThrow("Uncertain");
  expect(h.system.hazardKey).toBe(before);
  expect((await ledger()).at(-1).phase).toBe("undone");
  expect(a.system.hp.value).toBe(9);
});
it("rejects hazard access by assistants and ordinary players before rolling",async()=>{
  const {gm,pc,h,rolls}=await trapFixture();
  gm.role=3;
  for(const user of [gm,pc]) {
    game.user=user;
    await expect(readHazard(h)).rejects.toThrow("Unavailable");
    await expect(triggerHazard(h)).rejects.toThrow("Unavailable");
  }
  expect(rolls).toEqual([]);
});
it("keeps a crossed region even when the next leg arrives first and ignores a duplicate segment",async()=>{
  const {gm,c,h,turns,a,rolls}=await trapFixture();
  const region={id:id(99),levels:new Set(),testPoint:p=>p.x>=100&&p.x<200};
  c.scene.regions.set(region.id,region);
  h.system.hazardKey=await saveSecret({...emptyHazard,trigger:"entry",reset:"auto",
    region:{scene:c.scene.id,id:region.id},count:0,flat:2,save:"none"});
  const setting=game.settings.get;
  game.settings.get=(s,k)=>k==="settlement"?"auto":setting(s,k);
  const handler=vi.spyOn(Hooks,"on");initHazards();
  const move=handler.mock.calls.find(([name])=>name==="moveToken")[1];
  const leg=(x,y)=>({id:"walk",origin:{level:"base",x,y:0},destination:{level:"base",x:y,y:0}});
  const t=turns[0].token;
  move(t,leg(0,100),{},gm);move(t,leg(0,100),{},gm);move(t,leg(100,200),{},gm);
  await vi.waitFor(()=>expect(a.system.hp.value).toBe(7));
  expect(await ledger()).toHaveLength(1);
  expect(rolls).toEqual([]);
});
it("reads no ledger on an untrapped scene with 50 hazards on other scenes, and loads only crossed hazards",async()=>{
  const {a,h,c,actors,turns,gm,book,callbacks}=await trapFixture();
  const t=turns[0].token,region=trapRegion(99),other=trapRegion(98,300),unbound=trapRegion(97);
  for(const r of [region,other,unbound])c.scene.regions.set(r.id,r);
  const keys=[];
  for(let i=0;i<50;i++){
    const hazardKey=await saveSecret(entryTrap(id(500+i),region.id));
    keys.push(hazardKey);
    actors.push({...h,id:id(600+i),system:{secret:true,hazardKey}});
  }
  const accesses=vi.fn(),get=book.getFlag;
  const reads=vi.spyOn(book,"getFlag").mockImplementation(function(ns,k){
    const value=get.call(this,ns,k);
    return k==="hazards" && value?new Proxy(value,{get(row,key){accesses(key);return row[key]}}):value;
  });
  autoTraps();initHazards();await flushMoves();
  const move=callbacks.get("moveToken");
  reads.mockClear();
  move(t,leg("empty"),{},gm);await flushMoves();
  expect(reads).not.toHaveBeenCalled();
  expect(region.testPoint).not.toHaveBeenCalled();
  await saveHazard(h,stamp(h),entryTrap(c.scene.id,region.id));
  const otherKey=await saveSecret(entryTrap(c.scene.id,other.id));
  const otherHazard={...h,id:id(700),system:{secret:true,hazardKey:otherKey}};
  actors.push(otherHazard);callbacks.get("createActor")(otherHazard);
  await flushMoves();
  accesses.mockClear();
  move(t,leg("crossed"),{},gm);
  await vi.waitFor(()=>expect(a.system.hp.value).toBe(7));
  const accessed=accesses.mock.calls.map(([k])=>k);
  expect(accessed).not.toContain(otherKey);
  expect(accessed.some(k=>keys.includes(k))).toBe(false);
  expect(unbound.testPoint).not.toHaveBeenCalled();
  expect(other.testPoint).toHaveBeenCalled();
});
it("P16.8B-M5 rebuilds an entry hazard after the private read retry budget is exhausted",async()=>{
  const {h,c,book}=await trapFixture();
  const region=trapRegion(99),other=trapRegion(98);
  const untrapped={id:id(500),regions:new Map([[other.id,other]])};
  c.scene.regions.set(region.id,region);
  h.system.hazardKey=await saveSecret(entryTrap(c.scene.id,region.id));
  const get=book.getFlag;
  let busy=true,failures=0;
  const reads=vi.spyOn(book,"getFlag").mockImplementation(function(ns,key){
    if (key==="hazards" && busy && ++failures<=200) throw new LabError("Pending");
    return get.call(this,ns,key);
  });
  vi.spyOn(console,"error").mockImplementation(()=>{});
  vi.useFakeTimers();
  try {
    const candidates=initHazardIndex(),epoch=writerEpoch(),duringOutage=vi.fn();
    void candidates(untrapped,epoch,()=>true).then(duringOutage);
    await vi.advanceTimersByTimeAsync(5500);
    expect(duringOutage).toHaveBeenCalledWith([]);
    expect(failures).toBeGreaterThan(0);
    expect(failures).toBeLessThan(200);

    busy=false;
    reads.mockClear();
    await vi.advanceTimersByTimeAsync(30_000);
    expect(reads).toHaveBeenCalledWith(scope,"hazards");
    reads.mockClear();
    expect(await candidates(c.scene,epoch,()=>true)).toEqual([{id:h.id,region}]);
    expect(await candidates(untrapped,epoch,()=>true)).toEqual([]);
    expect(reads).not.toHaveBeenCalled();
  } finally {vi.useRealTimers();}
});
it("keeps the first movement across handoff while an older key is being loaded, and refreshes reset, undo and deletion",async()=>{
  const {a,h,c,actors,turns,gm,book,pack,callbacks}=await trapFixture();
  const t=turns[0].token,old=trapRegion(97,300),region=trapRegion(99);
  for(const r of [old,region])c.scene.regions.set(r.id,r);
  h.system.hazardKey=await saveSecret(entryTrap(c.scene.id,old.id));
  const rebound=await saveSecret(entryTrap(c.scene.id,region.id));
  const next={...gm,id:id(98)};
  game.users.set(next.id,next);
  game.user=next;
  let owner=gm.id,release;
  const gate=new Promise(resolve=>{release=resolve});
  const get=game.settings.get;
  game.settings.get=(s,k)=>k==="labGM"?owner:get(s,k);
  const getDocument=vi.fn(async()=>{await gate;return book;});
  game.packs.set("world.rebornledger",{...pack,getDocument});
  autoTraps();initHazards();await flushMoves();
  expect(getDocument).not.toHaveBeenCalled();
  owner=next.id;
  callbacks.get("updateSetting")({key:`${scope}.labGM`});
  await vi.waitFor(()=>expect(getDocument).toHaveBeenCalledOnce());
  const move=callbacks.get("moveToken");
  move(t,leg("handoff"),{},next);move(t,leg("handoff",100,200),{},next);
  h.system.hazardKey=rebound;
  callbacks.get("updateActor")(h,{"system.hazardKey":rebound});
  release();
  await vi.waitFor(()=>expect(a.system.hp.value).toBe(7));
  const reads=vi.spyOn(book,"getFlag");
  move(t,leg("disabled"),{},next);await flushMoves();
  expect(reads).not.toHaveBeenCalled();
  await undoHazard(h);await flushMoves();
  move(t,leg("undone"),{},next);
  await vi.waitFor(()=>expect(a.system.hp.value).toBe(7));
  await undoHazard(h);await flushMoves();
  actors.splice(actors.indexOf(h),1);
  callbacks.get("deleteActor")(h);
  reads.mockClear();
  move(t,leg("deleted"),{},next);await flushMoves();
  expect(a.system.hp.value).toBe(9);
  expect(reads).not.toHaveBeenCalled();
});
it.each([false,true])("triggers and reverses hazards only for issued player summons (combat %s)",async combat=>{
  const {a,c,h,gm,pc,t,sibling,forged,template,callbacks}=await summonedTrap(combat);
  expect([t,sibling,forged].map(issuedSummon)).toEqual([true,true,false]);
  gm.targets=new Set([forged.object]);
  await expect(triggerHazard(h)).rejects.toThrow("Conflict");
  autoTraps();initHazards();
  const move=callbacks.get("moveToken");
  move(forged,leg("forged"),{},pc);
  move(t,leg("issued"),{},pc);
  await vi.waitFor(()=>expect(a.system.hp.value).toBe(7));
  expect(t.delta.toObject().system.hp).toEqual({value:7});
  if(combat)await reverse(c,events(c).at(-1).id);else await undoHazard(h);
  expect([a,sibling.actor,forged.actor,template].map(actor=>actor.system.hp.value)).toEqual([9,9,9,9]);
  expect(t.delta.toObject().system.hp?.value).toBeUndefined();
  expect(sibling.update).not.toHaveBeenCalled();expect(forged.update).not.toHaveBeenCalled();
  expect(template.update).not.toHaveBeenCalled();
});
it("rejects unissued injury edits and undo, skips a dead summon and explicitly revives only the selected token",async()=>{
  const {a,h,gm,pc,t,sibling,forged,template,callbacks}=await summonedTrap(true);
  expect(()=>view(forged.actor)).toThrow("Blocked");
  await expect(undoDepth(forged.actor)).rejects.toThrow("Blocked");
  await treat(view(a),adjust("nonlethal",2));
  expect(a.system.nonlethal).toBe(2);
  await expect(undoDepth(sibling.actor)).rejects.toThrow("Conflict");
  await undoDepth(a);
  expect(a.system.nonlethal).toBe(0);
  expect(t.delta.toObject().system.nonlethal).toBeUndefined();
  await t.update({"delta.system.hp.value":-12,"delta.system.survival.dead":true});
  const key=h.system.hazardKey;
  autoTraps();initHazards();
  callbacks.get("moveToken")(t,leg("corpse"),{},pc);
  await flushMoves();
  expect(h.system.hazardKey).toBe(key);
  gm.targets=new Set([t.object]);
  await expect(triggerHazard(h)).rejects.toThrow("Blocked");
  await treat(view(a),{kind:"revive"});
  expect(view(a).dead).toBe(false);
  expect(a.system.hp.value).toBe(1);
  await undoDepth(a);
  expect(view(a).dead).toBe(true);
  expect(a.system.hp.value).toBe(-12);
  expect([sibling.actor,forged.actor,template].map(actor=>actor.system.hp.value)).toEqual([9,9,9]);
  expect(sibling.update).not.toHaveBeenCalled();expect(forged.update).not.toHaveBeenCalled();
  expect(template.update).not.toHaveBeenCalled();
});
it("synchronizes half maximum HP and ranks without copying the master's ability score",async()=>{
  const {a,b,pc,start}=fixture();
  a.visible=b.visible=true;
  b.type="npc";b.system.build=null;b.system.npcScores={wis:16};
  const choice={master:a.id,kind:"familiar",offset:-1,growth:7,evolutionPoints:0};
  expect(deriveLink(a,choice)).toMatchObject({rank:4,halfHP:17,ranks:{perception:5}});
  b.system.hp.value=35;
  await setMaster(b,stamp(b),choice);
  expect(familiarSkills(b.system)).toContainEqual(expect.objectContaining({id:"perception",rank:5,total:8}));
  b.system.hp.max=17;b.system.hp.value=15;
  a.system.hp.max=40;
  await syncFollower(b);
  expect(b.system.hp.value).toBe(18);
  expect(b.system.masterLink.halfHP).toBe(20);
  expect(deriveLink(a,{...choice,kind:"companion",offset:0})).toMatchObject({suspended:true});
  start();
  b.flags[scope].m1Head="prior";
  a.system.hp.max=70;
  await syncFollower(b);
  expect(b.system.masterLink.halfHP).toBe(20);
  await expect(setMaster(b,stamp(b),null)).rejects.toThrow("Blocked");
  expect(b.flags[scope].m1Head).toBe("prior");
  game.combats=[];game.combat=null;
  game.user=pc;
  await expect(setMaster(b,stamp(b),{...choice,offset:20})).rejects.toThrow("Unavailable");
  a.isOwner=false;
  await expect(setMaster(b,stamp(b),null)).rejects.toThrow("Unavailable");
});
it("rechecks the requesting player's rights on both sides at GM approval",async()=>{
  const {a,b,gm,pc}=fixture();
  a.visible=b.visible=true;b.type="npc";b.system.build=null;
  const choice={master:a.id,kind:"eidolon",growth:7,offset:1,evolutionPoints:6};
  const epoch=writerEpoch();
  const request={id:"review",author:pc,isContentVisible:true,whisper:[gm.id,pc.id],
    getFlag:(_,key)=>key==="writerEpoch"?epoch:key==="linkRequest"?b.id:undefined};
  game.messages.set(request.id,request);
  a.testUserPermission=u=>u===gm;
  await expect(setMaster(b,stamp(b),choice,request)).rejects.toThrow("Blocked");
  a.testUserPermission=()=>true;
  b.testUserPermission=u=>u===gm;
  await expect(setMaster(b,stamp(b),choice,request)).rejects.toThrow("Blocked");
  b.testUserPermission=()=>true;
  await setMaster(b,stamp(b),choice,request);
  expect(b.system.masterLink).toMatchObject({kind:"eidolon",evolutionPoints:6,rank:6});
});
it.each(["call","camp"])("rejects an unchanged member set when the roster version changes during %s",async kind=>{
  const {choice,confirm,create}=fixture(),base=game.settings.get;
  const value={version:1,members:choice.ids,stewards:[],vault:""};
  game.settings.get=(s,k)=>k==="partyRoster"?value:base(s,k);
  confirm.mockImplementationOnce(async()=>{value.version++;return true;});
  foundry.dice.Roll=class {async evaluate(){value.version++;return {total:10}}};
  await expect(kind==="call"?callParty(choice.ids,"fort",null,false):camp(choice)).rejects.toThrow("Conflict");
  expect(create).not.toHaveBeenCalled();expect(game.time.worldTime).toBe(100);
});
it("only the designated full GM sees the matrix; blind calls create no chat and public calls recheck every member",async()=>{
  const {gm,pc,create,choice,a}=fixture();
  expect(party()[0]).toMatchObject({hp:"9/35",ac:12,saves:{fort:2,will:5},initiative:2,public:true});
  expect(await callParty(choice.ids,"fort",12,true)).toContain("12 ✓");
  expect(create).not.toHaveBeenCalled();
  await callParty(choice.ids,"perception",null,false);
  expect(create).toHaveBeenCalledOnce();
  expect(create.mock.calls[0][0].content).not.toMatch(/9\/35|DC|initiative/);
  a.system.secret=true;await expect(callParty(choice.ids,"will",9,false)).rejects.toThrow("Blocked");
  game.user=pc;expect(party).toThrow("Unavailable");expect(()=>view(a)).toThrow("Unavailable");
  await expect(callParty(choice.ids,"will",9,true)).rejects.toThrow("Unavailable");
  game.user=gm;gm.role=3;expect(party).toThrow("Unavailable");
  for(const k of ["survival","abilityDrain","abilityDamage","nonlethal","negativeLevels"])
    expect(protectedPath(`system.==${k}`)).toBe(true);
});
it("applies damage by pairs, drain to the score and persistent negative levels once across checks, HP and CL",()=>{
  const {a,turns}=fixture(),base=character(a);
  a.system.abilityDamage.dex=1;expect(character(a).values.ac).toBe(base.values.ac);
  a.system.abilityDamage.dex=2;a.system.abilityDamage.int=2;a.system.abilityDrain.str=2;
  a.system.negativeLevels.temp=1;
  const d=character(a);
  expect(d.score.str).toBe(12);expect(d.score.dex).toBe(14);
  expect(d.values).toMatchObject({ac:base.values.ac-1,hp:30,ref:base.values.ref-2,attack:base.values.attack-2,cmb:base.values.cmb-2});
  expect(d.ranks.find(s=>s.id==="perception").total).toBe(base.ranks.find(s=>s.id==="perception").total-1);
  expect(spellStats({source:turns[0],book:"wizard",level:1})).toEqual({cl:4,dc:14});
  a.system.timed.entries=[{id:id(73),key:"death-ward",kind:"spell",level:5,end:300}];
  expect(casting(character(a),"wizard",1).cl).toBe(5);
  expect(()=>applyTreatment(snapshot(a),adjust("temp",1),clock,{...opts,ward:true})).toThrow("Blocked");
});
it("tracks distinct 24-hour saves, failed conversion, restoration and the weekly limit",()=>{
  const {a}=fixture();
  let v=applyTreatment(snapshot(a),adjust("temp",2),clock,opts);
  expect(v.hp).toBe(-1);
  expect(()=>applyTreatment(v,{kind:"negativeSave"},clock,{...opts,passed:true})).toThrow("Blocked");
  for(const passed of [false,true])v=applyTreatment(v,{kind:"negativeSave"},{...clock,now:100+day},{...opts,passed});
  expect(v.negativeLevels).toEqual({temp:0,permanent:1});expect(v.hp).toBe(4);
  restore(v,"restorePermanent","con",0,day);expect(v.hp).toBe(9);
  v.negativeLevels.permanent=1;
  expect(()=>restore(v,"restorePermanent","con",0,day+1)).toThrow("Blocked");
  v.abilityDamage.int=3;v.abilityDrain.int=2;
  restore(v,"lesser","int",2,day);expect(v.abilityDamage.int).toBe(1);expect(v.abilityDrain.int).toBe(2);
  restore(v,"restore","int",0,day);expect(v.abilityDrain.int).toBe(0);
});
it("keeps odd manual NPC drain integral and applies injury and negative level penalties to companions",async()=>{
  const {a}=fixture();
  a.type="npc";
  Object.assign(foundry,{abstract:{TypeDataModel:class{}},data:{fields:{}}});
  const {CreatureData}=await import("../src/models");
  const s=a.system;
  Object.assign(s,{build:null,npcScores:{},damage:{count:1,faces:6,flat:1},defenses:{touch:12,maneuver:14},attack:{base:4,cmb:5}});
  s.abilityDrain={...zeros,str:3,dex:3,con:3};
  CreatureData.prototype.prepareDerivedData.call({parent:a,_source:copy(s)});
  expect([s.hp.max,s.ac,s.defenses.touch,s.attack.base,s.battle.fort]).toEqual([30,11,11,3,1]);
  const base=wolf(5);
  const injured=wolf(5,undefined,{abilityDamage:{...zeros,dex:2},abilityDrain:{...zeros,str:2},negativeLevels:{temp:1,permanent:0}});
  expect(injured.values).toMatchObject({attack:base.values.attack-2,ref:base.values.ref-2,
    ac:base.values.ac-1,hp:base.values.hp-5,cmd:base.values.cmd-3});
});
it.each(["npc","familiar","companion"])("P16.8A M4 keeps DEX damage in flat and flat-touch AC for a high-DEX %s",async kind=>{
  const {a,b}=fixture();
  Object.assign(foundry,{abstract:{TypeDataModel:class{}},data:{fields:{}}});
  const {CreatureData}=await import("../src/models");
  b.type="npc";
  const raw={...copy(b.system),build:null,npcScores:{con:12,dex:20},damage:{count:1,faces:6,flat:1},
    defenses:{touch:15,flat:12,flatTouch:10},attack:{base:4,cmb:5},ac:17};
  if(kind!=="npc") raw.masterLink=deriveLink(a,{master:a.id,kind,offset:4,growth:7,evolutionPoints:0});
  const prepare=(damage,drain)=>{
    const source=copy(raw);
    source.abilityDamage.dex=damage;
    source.abilityDrain.dex=drain;
    b.system=copy(source);
    CreatureData.prototype.prepareDerivedData.call({parent:b,_source:source});
    const {ac,defenses:{touch,flat,flatTouch}}=b.system;
    return [ac,touch,flat,flatTouch];
  };
  const clean=prepare(0,0);
  const shift=(normal,denied)=>clean.map((value,i)=>value-(i<2?normal:denied));
  expect(prepare(3,0)).toEqual(shift(1,1));
  expect(prepare(0,4)).toEqual(shift(2,0));
  expect(prepare(3,4)).toEqual(shift(3,1));
  const dex=kind==="companion"?16:20;
  expect(prepare(3,dex-8)).toEqual(shift(kind==="companion"?5:7,2));
});
it("floors Dexterity once after combined enlargement and drain, retaining the damage penalty",async()=>{
  const {b}=fixture();
  Object.assign(foundry,{abstract:{TypeDataModel:class{}},data:{fields:{}}});
  const {CreatureData}=await import("../src/models");
  b.type="npc";
  const raw={...copy(b.system),build:null,npcScores:{dex:12,con:12},damage:{count:1,faces:6,flat:1},
    defenses:{touch:11,flat:10,flatTouch:10},attack:{base:4,cmb:5},ac:11};
  raw.abilityDrain.dex=12;raw.abilityDamage.dex=2;
  b.system=copy(raw);
  b.items.push({type:"buff",system:{enabled:true,sizeChange:{kind:"actual",steps:1,person:true}}});
  CreatureData.prototype.prepareDerivedData.call({parent:b,_source:raw});
  expect(b.system).toMatchObject({ac:3,defenses:{touch:3,flat:3,flatTouch:3}});
});
it.each([[-1,12],[1,14]])("floors STR after combining drain with size %i",async(steps,drain)=>{
  const {b}=fixture();
  Object.assign(foundry,{abstract:{TypeDataModel:class{}},data:{fields:{}}});
  const {CreatureData}=await import("../src/models");
  b.type="npc";
  const raw={...copy(b.system),build:null,npcScores:{str:12,dex:12,con:12},damage:{count:1,faces:6,flat:1},
    defenses:{touch:11,flat:10,flatTouch:10},attack:{base:4,cmb:5},ac:11};
  raw.abilityDrain.str=drain;
  b.system=copy(raw);
  b.items.push({type:"buff",system:{enabled:true,sizeChange:{kind:"actual",steps,person:true}}});
  CreatureData.prototype.prepareDerivedData.call({parent:b,_source:raw});
  expect(b.system.attack).toMatchObject({base:4-6-steps,cmb:5-6+steps});
  expect(b.system.damage.flat).toBe(-5);
});
it("suppresses existing combat drain only during the originating ward and never revives it in a different fight",()=>{
  const {start,c,turns,a}=fixture();start();
  const p=turns[0];
  c.flags[scope].events=[{kind:"cast",id:id(55),phase:"done",clock:{round:1,turn:0},magic:{grants:[
    {subject:p.id,spell:"enervation",rounds:null,bonuses:[{stat:"negativeLevels",source:"enervation",type:"drain",value:2}]}
  ]}}];
  replaceCombatSizes(new Map(),new Map([[a.uuid,2]]));
  const cl=()=>spellStats({source:p,book:"wizard",level:1}).cl;
  expect(cl()).toBe(3);
  a.system.survival.ward={combat:c.id,round:3,end:9999};
  expect(bonuses(c,p)).toEqual([]);expect(cl()).toBe(5);
  c.round=3;expect(cl()).toBe(3);expect(bonuses(c,p)).toHaveLength(1);
  game.combat=null;expect(view(a).ward).toBe(false);
  game.combat={...c,id:id(56),round:1};expect(view(a).ward).toBe(false);
});
it("restores a chosen non-CON drain and uses full healing for nonlethal damage even when HP is capped",async()=>{
  const {a}=fixture();
  a.system.abilityDrain.dex=2;a.system.abilityDrain.con=2;
  await treat(view(a),{kind:"restore",ability:"dex"});
  expect([a.system.abilityDrain.dex,a.system.abilityDrain.con]).toEqual([0,2]);
  // The remaining two points of CON drain lower this five-HD hero's cap to 30.
  a.system.hp.max=character(a).values.hp;
  expect(a.system.hp.max).toBe(30);
  a.system.hp.value=29;a.system.nonlethal=12;a.system.survival.bleed=3;
  await treat(view(a),adjust("hp",10));
  expect([a.system.hp.value,a.system.nonlethal,a.system.survival.bleed]).toEqual([30,2,0]);
});
it("handles zero, dying, Diehard, stable, death and nonlethal thresholds without changing the base build",()=>{
  const {a}=fixture(),v=snapshot(a),life=()=>state(v,12,5,false);
  v.hp=0;expect(life()).toBe("disabled");v.hp=-1;expect(life()).toBe("dying");
  expect(state(v,12,5,true)).toBe("diehard");v.survival.stable=true;expect(life()).toBe("stable");
  v.hp=-12;expect(life()).toBe("dead");v.hp=6;v.nonlethal=6;expect(life()).toBe("disabled");
  v.nonlethal++;expect(life()).toBe("unconscious");v.negativeLevels.temp=5;expect(life()).toBe("dead");
  v.abilityDamage.str=3;v.abilityDrain.str=2;recover(v,7,5);
  expect([v.abilityDamage.str,v.abilityDrain.str,v.nonlethal]).toEqual([2,2,0]);
});
it("commits bleed, healing and stabilization as private reversible combat changes",async()=>{
  const {a,c,start,rolls,turns}=fixture();start();
  a.system.hp.value=-2;a.system.survival.bleed=2;a.system.nonlethal=6;
  expect(statuses(c,turns[0].id).has("unconscious")).toBe(true);
  expect(canSpend(activeTurn(),"standard")).toBe(false);
  await treat(view(a),{kind:"bleed"});expect(a.system.hp.value).toBe(-5);
  expect(a.system.survival.lastCheck).toBe(a.system.survival.lastBleed);
  expect(JSON.stringify(c.getFlag(scope,"events"))).not.toMatch(/bleed|survival|nonlethal|HP/);
  await expect(treat(view(a),{kind:"bleed"})).rejects.toThrow("Blocked");
  await undoDepth(a);expect(a.system.hp.value).toBe(-2);
  await treat(view(a),adjust("hp",3));
  expect([a.system.nonlethal,a.system.survival.bleed]).toEqual([3,0]);
  await undoDepth(a);expect([a.system.nonlethal,a.system.survival.bleed]).toEqual([6,2]);
  a.system.survival.bleed=0;rolls.push(2,20);
  await treat(view(a),{kind:"stabilize"});expect(a.system.hp.value).toBe(-3);
  expect(view(a).canStabilize).toBe(false);
  c.round++;await treat(view(a),{kind:"stabilize"});expect(a.system.survival.stable).toBe(true);
  await undoDepth(a);expect(a.system.survival.stable).toBe(false);
});
it.each(["round","minute","day"])("advances a %s affliction only when due, resets streaks and cures on consecutive success",unit=>{
  const {a}=fixture();let v=applyTreatment(snapshot(a),affliction(unit),clock,opts);
  const row=v.survival.afflictions[0],action={kind:"save",id:row.id};
  expect(due(row,clock)).toBe(false);
  const at={...clock};
  for(const passed of [true,false,true,true]){
    expect(()=>applyTreatment(v,action,at,{...opts,passed})).toThrow("Blocked");
    at.round++;at.now+=unit==="minute"?60:day;
    v=applyTreatment(v,action,at,{...opts,passed});
  }
  expect(v.survival.afflictions).toHaveLength(0);expect(v.abilityDamage.str).toBe(2);
});
it("only recommends defensive casting against visible threats and computes the three DCs",async()=>{
  const {c,start,turns,rolls}=fixture();start();const [p,q]=turns;
  p.actor.system.survival.bleed=7;
  const cue=()=>concentration(c,p,3);
  expect(cue()).toMatchObject({threatened:true,defensive:21,continuous:16});
  q.actor.system.secret=true;expect(cue().threatened).toBe(false);q.actor.system.secret=false;
  q.token.hidden=true;expect(cue().threatened).toBe(false);q.token.hidden=false;
  q.actor.prototypeToken.hidden=true;expect(cue().threatened).toBe(false);q.actor.prototypeToken.hidden=false;
  p.token.parent.tokenVision=true;expect(cue().threatened).toBe(false);
  p.token.object.vision={active:false,fov:{contains:()=>true}};q.token.object.center={x:150,y:50};
  expect(cue().threatened).toBe(true);
  p.token.object.vision.fov.contains=()=>false;expect(cue().threatened).toBe(false);
  p.token.parent.tokenVision=false;
  const event={id:id(75),clock:{round:1,turn:0},phase:"done",source:q.id,targets:[p.id]};
  c.flags[scope].events=[{...event,veil:{subjects:[q.id],kind:"greater"}}];
  expect(cue().threatened).toBe(false);
  c.flags[scope].events=[{...event,kind:"grapple"}];expect(cue().grapple).toBe(17);
  rolls.push(1,20);
  for(const expected of ["lost","defensive"])expect(await resolveFocus(c,p,3,5,{focusMode:"defensive",focusMod:4})).toBe(expected);
});
function spellFixture(key,params,edits={}){
  const f=fixture(),{a,b,start,turns}=f;start();
  const book=key==="shield"?"wizard":"cleric",level=byId.get(key).bindings.find(r=>r.book===book).level;
  a.system.build.steps.forEach(s=>s.job=book);
  const slot={capacity:1,known:[key],prepared:[key],spent:[]};
  a.system.spellSlots={[`${book}-${level}`]:slot};
  b.system.spellSlots={};
  b.system.energy=Object.fromEntries(energyTypes.map(k=>[k,{resistance:0,immune:false}]));
  b.system.defenses={touch:12,flatTouch:10};
  game.user.targets=new Set();
  const replies=[{choice:0},{cl:5,dc:14,[`t${turns[1].id}`]:true,...params},edits];
  foundry.applications.api.DialogV2.input=async()=>replies.shift();
  return {...f,spent:()=>a.system.spellSlots[`${book}-${level}`].spent.length};
}
it.each([0,9])("charges a completed standard spell at disabled zero HP only (%i)",async hp=>{
  const {a,b,c,spent}=spellFixture("shield",{});
  a.system.defenses=b.system.defenses;a.system.energy=b.system.energy;
  a.system.hp.value=hp;a.system.nonlethal=hp;
  expect(canSpend(activeTurn(),"full")).toBe(false);
  await castMenu(activeTurn());
  const [event]=events(c);
  expect([spent(),activeTurn().state.entries.length,a.system.hp.value]).toEqual([1,1,hp||-1]);
  expect(healthState(a)).toBe(hp?"disabled":"dying");
  await reverse(c,event.id);
  expect([spent(),activeTurn().state.entries.length,a.system.hp.value]).toEqual([0,0,hp]);
});
it.each(["heal","heal-mass"])("applies %s to structured injuries and restores only its own sources on undo",async key=>{
  const {a,b,c,spent,confirm}=spellFixture(key,{cl:11,...(key==="heal-mass" && {[`t${id(10)}`]:true})});
  a.system.energy=b.system.energy;a.system.defenses=b.system.defenses;
  a.system.abilityDamage.str=2;
  b.system.abilityDrain.dex=1;b.system.abilityDamage.con=2;b.system.abilityDamage.str=2;
  b.system.negativeLevels.permanent=1;
  b.system.survival.afflictions=["poison","disease"].map((kind,i)=>({...affliction().entry,kind,id:id(76+i),next:900,successes:0,combat:""}));
  b.system.timed.entries=["blind","prone"].map((key,i)=>({key,id:id(70+i),level:1,end:900,kind:"condition"}));
  const prior=copy(b.system);
  await castMenu(activeTurn());
  expect(spent()).toBe(1);
  expect(b.system).toMatchObject({hp:{value:30},abilityDamage:zeros,abilityDrain:{dex:1},negativeLevels:{permanent:1},
    survival:{afflictions:[]},timed:{entries:[{key:"prone"}]}});
  expect(a.system.abilityDamage.str).toBe(key==="heal"?2:0);
  expect(confirm.mock.calls.at(-1)[0].content).toContain("retained drain");
  expect(JSON.stringify(c.getFlag(scope,"events"))).not.toMatch(/Fever|poison|blind/);
  await reverse(c,events(c)[0].id);
  expect(b.system).toEqual(prior);expect(spent()).toBe(0);expect(a.system.abilityDamage.str).toBe(2);
});
it.each([2,4])("keeps only lethal energy drain (%i) after the combat cache is discarded",async levels=>{
  const {a,b,c,turns,start,choice}=fixture();start();
  b.system.negativeLevels.permanent=1;b.system.hp.value=30;
  const e=eventFor(activeTurn(),turns[0],[turns[1]],"cast");
  e.changes=[change(turns[1],{value:30-5*levels,temp:0})];
  a.system.spellSlots["wizard-4"]={capacity:1,known:["enervation"],prepared:["enervation"],spent:[]};
  e.magic={spell:"enervation",owner:a.uuid,debit:{id:e.id,book:"wizard",level:4,spell:"enervation"},grants:[{caster:e.source,subject:turns[1].id,spell:"enervation",rounds:10,
    bonuses:[{stat:"negativeLevels",source:"enervation",type:"drain",value:levels}]}]};
  await commit(activeTurn(),e);
  game.combats=[];game.combat=null;replaceCombatSizes(new Map());
  b.system=copy(b.system);
  expect(healthState(b)).toBe(levels===4?"dead":"well");
  if(levels===4){
    expect(()=>campPlan(choice)).toThrow("Blocked");
    await expect(treat(view(b),adjust("hp",10))).rejects.toThrow("Blocked");
  }else expect(()=>campPlan(choice)).not.toThrow();
  start();await reverse(c,e.id);
  expect(healthState(b)).toBe("well");expect(b.system.hp.value).toBe(30);
});
it("writes nonlethal damage in a reversible private receipt without consuming temporary HP",async()=>{
  const {b,c,turns,start}=fixture();start();b.system.hp.temp=3;
  const e=eventFor(activeTurn(),turns[0],[turns[1]],"strike");
  e.changes=[hitChange(turns[1],b.system.hp,1)];
  await commit(activeTurn(),e);
  expect(b.system).toMatchObject({hp:{value:9,temp:3},nonlethal:1});
  await reverse(c,e.id);expect(b.system.nonlethal).toBe(0);
});
it.each(["dying","bleeding","save","affliction"])("stops the clock before an unsafe rest: %s",async kind=>{
  const {a,choice}=fixture();
  if(kind==="dying")a.system.hp.value=-1;
  if(kind==="bleeding")a.system.survival.bleed=1;
  if(kind==="save"){a.system.negativeLevels.temp=1;a.system.survival.saves=[{at:28900,dc:16}]}
  if(kind==="affliction")await treat(view(a),affliction("minute"));
  await expect(camp(choice)).rejects.toThrow("Blocked");
  await expect(planTime(100,28900,{rest:[a.id],effects:false,summons:false,craft:false})).rejects.toThrow("Blocked");
  expect(game.time.advance).not.toHaveBeenCalled();
  expect(()=>campPlan({...choice,ids:choice.ids.slice(1)})).not.toThrow();
});
it("P16.8A M3 blocks long rest and camp on a round-based poison still present after combat",async()=>{
  const {a,c,choice,confirm,start}=fixture();start();
  const now=game.time.worldTime,until=now+28800;
  const poison=affliction("round");
  Object.assign(poison.entry,{kind:"poison",name:"Venom"});
  c.round=1000;
  a.system.survival=applyTreatment(snapshot(a),poison,{now,combat:c.id,round:c.round,turn:"1000:0"},opts).survival;
  game.combats=[];game.combat=null;

  expect.soft(restRisk(a,until)).toEqual({at:now,reason:"Venom"});
  expect.soft(()=>restPatch(a,until,a.system.hp.value)).toThrow("Blocked");
  await expect.soft(planTime(now,until,{rest:[a.id],effects:false,summons:false,craft:false})).rejects.toThrow("Blocked");
  expect.soft(()=>campPlan(choice)).toThrow("Blocked");
  expect(confirm).not.toHaveBeenCalled();
  expect(game.time.advance).not.toHaveBeenCalled();
  expect(a.update).not.toHaveBeenCalled();

  a.system.survival.afflictions=[];
  expect(restRisk(a,until)).toBeUndefined();
  expect(()=>campPlan(choice)).not.toThrow();
});
it("identifies the first rest interruption independently of selection order",async()=>{
  const {a,b,choice}=fixture();
  a.system.negativeLevels.temp=1;a.system.survival.saves=[{at:2000,dc:12}];
  b.system.survival.bleed=1;
  expect(()=>campPlan(choice)).toThrow("Blocked");
  await expect(planTime(100,28900,{rest:choice.ids,effects:false,summons:false,craft:false})).rejects.toThrow("Blocked");
  expect(ui.notifications.warn.mock.calls.map(([note])=>note.includes(b.name))).toEqual([true,true]);
});
it("does not double charge when bleed first crosses zero; nonlethal defeats Diehard",()=>{
  const {a}=fixture(),v=snapshot(a);
  v.hp=2;v.survival.bleed=3;
  const next=applyTreatment(v,{kind:"bleed"},clock,{...opts,con:12});
  expect(next.hp).toBe(-1);expect(next.survival.lastCheck).toBe("");
  expect(state(next,12,5,true)).toBe("diehard");
  next.nonlethal=1;expect(state(next,12,5,true)).toBe("unconscious");
});
it("loses just the cast on failed concentration, with ordinary combat reversal for the slot and action",async()=>{
  const {c,rolls,spent}=spellFixture("shield",{focusMode:"defensive",focusMod:2},{choice:"lose"});
  rolls.push(1);
  await castMenu(activeTurn());
  const [event]=events(c);
  expect(event.private).toBe(true);expect(event.concentrationLost).toBe(true);expect(event.magic.grants).toEqual([]);
  expect(spent()).toBe(1);expect(activeTurn().state.entries.length).toBe(1);
  await reverse(c,event.id);
  expect(spent()).toBe(0);expect(activeTurn().state.entries).toEqual([]);
});
it.each(["lesser-restoration","restoration","death-ward","cure-light-wounds"])("applies %s to the selected actor and reverses the spell and health state together",async key=>{
  const {c,b,turns,spent}=spellFixture(key,{recovery:key==="cure-light-wounds"?"":key==="death-ward"?"ward":"str"},
    {amount:3,[`die${id(11)}`]:1});
  b.system.abilityDamage.str=4;b.system.abilityDrain.str=2;b.system.nonlethal=8;b.system.survival.bleed=2;
  b.system.hp.value=b.system.hp.max;
  const before=snapshot(b);
  await castMenu(activeTurn());
  const [event]=events(c);expect(event.changes[0].id).toBe(turns[1].id);
  expect(c.flags[scope].events[0]).toMatchObject({reactionSource:turns[0].id,private:true,changes:[],targets:[]});
  expect(spent()).toBe(1);
  if(key==="cure-light-wounds")expect([b.system.nonlethal,b.system.survival.bleed]).toEqual([5,0]);
  if(key==="lesser-restoration")expect([b.system.abilityDamage.str,b.system.abilityDrain.str]).toEqual([1,2]);
  if(key==="restoration")expect([b.system.abilityDamage.str,b.system.abilityDrain.str]).toEqual([0,0]);
  if(key==="death-ward")expect(view(b).ward).toBe(true);
  await reverse(c,event.id);expect(snapshot(b)).toEqual(before);expect(spent()).toBe(0);
});
it("camps for eight hours, expires timers, refreshes daily resources and restores all fields and clock on undo",async()=>{
  const {a,b,choice}=fixture();
  a.flags[scope].classUsage={daily:[{day:null}]};
  a.system.timed.entries=[{id:id(73),key:"resistance",kind:"spell",level:1,end:120}];
  a.system.nonlethal=8;a.system.abilityDamage.dex=2;
  const before=copy([a.system,b.system]);
  await camp(choice);
  expect(game.time.worldTime).toBe(28900);
  expect(a.system).toMatchObject({hp:{value:19},nonlethal:0,abilityDamage:{dex:0},timed:{entries:[]},
    extensions:{pools:{daily:{spent:0},other:{spent:1}}},spellSlots:{"wizard-1":{spent:[]}}});
  expect(a.getFlag(scope,"classUsage")).toBeUndefined();expect(()=>campPlan(choice)).toThrow("Blocked");
  await undoCamp();expect(game.time.worldTime).toBe(100);expect([a.system,b.system]).toEqual(before);
  expect(a.getFlag(scope,"classUsage")).toEqual({daily:[{day:null}]});
});
it.each([
  ["strength alone",-3,[],160],
  ["CON then strength",7,[120],160],
  ["strength then CON",7,[180],180],
  ["overdue strength",-3,[],80]
])("preflights the first unsafe ability expiration: %s",async(_,hp,conEnds,end)=>{
  const {a,choice}=fixture();
  a.system.survival.diehard=true;a.system.abilityDamage.str=14;a.system.hp.value=hp;
  a.system.timed.entries=[
    {id:id(90),key:"bulls-strength",kind:"spell",level:5,end:end===180?160:end},
    {id:id(91),key:"cats-grace",kind:"spell",level:5,end:110},
    ...conEnds.map(at=>({id:id(92),key:"bears-endurance",kind:"spell",level:5,end:at,conHP:10}))
  ];
  const at=Math.max(100,end);
  if(at>100)expect(restRisk(a,at-1)).toBeUndefined();
  expect(restRisk(a,28900)).toEqual({at,reason:"Dying"});
  expect(()=>campPlan(choice)).toThrow("Blocked");
  await expect(planTime(100,28900,{rest:[a.id],effects:true,summons:false,craft:false})).rejects.toThrow("Blocked");
  expect(game.time.advance).not.toHaveBeenCalled();
});
it.each([80,100])("does not rest against an unsettled CON bonus ending at %i when the clock starts at 100",async end=>{
  const {a}=fixture();
  a.system.timed.entries=[{id:id(90),key:"bears-endurance",kind:"spell",level:5,end,conHP:10}];
  a.system.hp.value=30;
  const selection={rest:[a.id],effects:false,summons:false,craft:false};
  await expect(planTime(100,28900,selection)).rejects.toThrow("Blocked");
  const result=await planTime(100,28900,{...selection,effects:true});
  expect(result.rests[0]).toMatchObject({hp:25,entries:[]});
});
it.each(["bulls-strength","bears-endurance"])("requires effects for a resting actor's expiring %s but not unrelated timers",async key=>{
  const {a,b}=fixture();
  const timer={id:id(90),key,kind:"spell",level:5,end:160};
  a.system.timed.entries=[timer];
  const selection={rest:[a.id],effects:false,summons:false,craft:false};
  await expect(planTime(100,160,selection)).rejects.toThrow("Blocked");
  expect(ui.notifications.warn).toHaveBeenCalledWith(expect.stringContaining("effects"));
  await expect(planTime(100,159,selection)).resolves.toBeDefined();
  await expect(planTime(100,160,{...selection,rest:[b.id]})).resolves.toBeDefined();
  const result=await planTime(100,160,{...selection,effects:true});
  expect(result.rests[0].entries).toEqual([]);
  a.system.timed.entries=[{...timer,key:"resistance"}];
  await expect(planTime(100,160,selection)).resolves.toBeDefined();
});
it.each([[1,"Dead"],[7,"Dying"]])("stops rest before the last overlapping CON timer causes %s HP to collapse",async(hp,label)=>{
  const {a,choice}=fixture();
  a.system.build.scores.con=8;a.system.hp.value=hp;
  a.system.timed.entries=[150,160].map((end,i)=>({id:id(90+i),key:"bears-endurance",kind:"spell",level:5,end,conHP:true}));
  expect(restRisk(a,159)).toBeUndefined();
  expect.soft(restRisk(a,160)).toEqual({at:160,reason:label});
  expect.soft(()=>campPlan(choice)).toThrow("Blocked");
  for(const effects of [false,true])
    await expect.soft(planTime(100,28900,{rest:[a.id],effects,summons:false,craft:false})).rejects.toThrow("Blocked");
  expect(a.update).not.toHaveBeenCalled();expect(game.time.worldTime).toBe(100);
});
it.each(["nonlethal","helpless","expiring strength"])("checks actual Diehard eligibility after CON expiry: %s",async reason=>{
  const {a,choice}=fixture();
  a.system.hp.value=7;
  a.system.survival.diehard=true;
  a.system.timed.entries=[{id:id(91),key:"bears-endurance",kind:"spell",level:5,end:160,conHP:10}];
  expect(restRisk(a,160)).toBeUndefined();
  if(reason==="nonlethal")a.system.nonlethal=1;
  else a.system.abilityDamage.str=14;
  if(reason==="expiring strength"){
    a.system.timed.entries.push({id:id(92),key:"bulls-strength",kind:"spell",level:5,end:160});
    expect(healthState(a)).toBe("well");
  }
  expect(restRisk(a,160)).toEqual({at:160,reason:reason==="nonlethal"?"Unconscious":"Dying"});
  expect(()=>campPlan(choice)).toThrow("Blocked");
  await expect(planTime(100,28900,{rest:[a.id],effects:true,summons:false,craft:false})).rejects.toThrow("Blocked");
  expect(a.update).not.toHaveBeenCalled();
});
it("resolves expiry before calculating the recovery ceiling in camp and clock, including old cap-only timers",async()=>{
  const {a,choice}=fixture();
  vi.stubGlobal("localStorage",{getItem:()=>null,setItem:vi.fn()});
  game.world={id:"clock"};
  a.system.hp.value=33;
  a.system.timed.entries=[{id:id(93),key:"bears-endurance",kind:"spell",level:5,end:120}];
  const initial=copy(a.system);
  await camp({...choice,ids:[a.id],care:false});
  expect(a.system.hp.value).toBe(35);
  await undoCamp();expect(a.system).toEqual(initial);
  const plan=await planTime(100,28900,{rest:[a.id],effects:true,summons:false,craft:false});
  expect(plan.rests[0].hp).toBe(35);
  await advanceTime(plan);
  expect(a.system.hp.value).toBe(35);expect(a.system.timed.entries).toEqual([]);
});
it("removes CON HP once for resting and non-resting members, and restores both with camp undo",async()=>{
  const {a,b,choice}=fixture();
  for(const actor of [a,b]){
    actor.system.hp.value=24;
    actor.system.timed.entries=[{id:id(93),key:"bears-endurance",kind:"spell",level:5,end:120,conHP:true}];
  }
  const before=copy([a.system,b.system]);
  await camp({...choice,ids:[a.id],care:false});
  expect([a.system.hp.value,b.system.hp.value]).toEqual([19,14]);
  await undoCamp();expect([a.system,b.system]).toEqual(before);
});
it("compensates interrupted camp and rejects a stale plan, external clock edits or a non-private ledger",async()=>{
  const {a,b,confirm,choice,pack}=fixture();
  confirm.mockImplementationOnce(async()=>{a.system.hp.value--;return true});
  await expect(camp(choice)).rejects.toThrow("Conflict");
  b.update.mockResolvedValueOnce(undefined);await expect(camp(choice)).rejects.toThrow("Uncertain");
  expect((await ledger()).at(-1).phase).toBe("undone");
  expect([a.system.hp.value,b.system.hp.value,game.time.worldTime]).toEqual([8,9,100]);
  pack.ownership.PLAYER="OBSERVER";await expect(camp(choice)).rejects.toThrow("Unavailable");
  pack.ownership.PLAYER="NONE";await camp(choice);game.time.worldTime++;
  await expect(undoCamp()).rejects.toThrow("Conflict");
  expect(a.system.hp.value).toBe(18);
});
it("rechecks full GM and the restricted pack for history and generic undo, not just camp UI",async()=>{
  const {choice,gm,pack}=fixture();
  await camp(choice);const entry=(await ledger()).at(-1);
  gm.role=3;
  await expect(ledger()).rejects.toThrow("Unavailable");
  await expect(undo(entry.id)).rejects.toThrow("Unavailable");
  gm.role=4;pack.ownership.ASSISTANT="OWNER";
  pack.configure=vi.fn(async()=>{});
  await expect(undo(entry.id)).rejects.toThrow("Unavailable");
  expect(game.time.worldTime).toBe(28900);
  pack.configure=vi.fn(async data=>Object.assign(pack,data));
  await undo(entry.id);expect(pack.ownership.ASSISTANT).toBe("NONE");
  expect(game.time.worldTime).toBe(100);
});

it("keeps a built hero's wounds when CON changes through damage, restoration and the per-die floor",async()=>{
  const {a}=fixture();
  a.system.hp.value=35;
  await treat(view(a),adjust("con",4));
  expect([a.system.hp.value,character(a).values.hp]).toEqual([25,25]);
  await treat(view(a),{kind:"restore",ability:"con"});
  expect(a.system.hp.value).toBe(35);
  a.system.hp.value=10;
  await treat(view(a),adjust("con",6));
  expect([a.system.hp.value,character(a).values.hp,healthState(a)]).toEqual([-5,20,"dying"]);
  await undoDepth(a);expect(a.system.hp.value).toBe(10);
  a.system.build.steps.forEach(s=>s.die=1);
  await treat(view(a),adjust("con",6,true));
  expect([a.system.hp.value,character(a).values.hp]).toEqual([5,5]);
  await treat(view(a),adjust("con",-6,true));
  expect(a.system.hp.value).toBe(10);
});
it("uses creature HD for manual CON loss, including the minimum HP and the animal companion's dice",async()=>{
  const {a,b}=fixture();
  a.system.build=null;a.system.npcScores={con:12};a.system.creature={level:3};a.system.hp={value:5,max:5,temp:0};
  await treat(view(a),adjust("con",2));
  expect(a.system.hp.value).toBe(2);
  await treat(view(a),adjust("con",2,true));expect(a.system.hp.value).toBe(1);
  await treat(view(a),{kind:"restore",ability:"con"});expect(a.system.hp.value).toBe(5);
  b.system.build=null;b.system.bond={rank:5};
  const pet=wolf(5);b.system.hp.value=b.system.hp.max=pet.values.hp;
  await treat(view(b),adjust("con",2,true));
  expect(b.system.hp.value).toBe(pet.values.hp-pet.hd);
  await treat(view(b),adjust("con",-2,true));expect(b.system.hp.value).toBe(pet.values.hp);
});
it("tracks CON on an affliction save, normal rest, long-term care, hourly nonlethal recovery and undo",async()=>{
  const {a,choice}=fixture(),poison=affliction("minute");
  Object.assign(poison.entry,{target:"con",onset:0});
  await treat(view(a),poison);
  await treat(view(a),{kind:"save",id:a.system.survival.afflictions[0].id});
  expect(a.system.hp.value).toBe(4);
  a.system.nonlethal=70;
  expect(restPatch(a,day,9)).toMatchObject({"system.hp.value":14,"system.nonlethal":30,"system.abilityDamage":{con:1}});
  await expect(camp(choice)).rejects.toThrow("Blocked");
  await treat(view(a),{kind:"remove",id:a.system.survival.afflictions[0].id});
  await camp(choice);
  expect([a.system.hp.value,a.system.nonlethal,a.system.abilityDamage.con]).toEqual([19,30,0]);
  await undoCamp();
  expect([a.system.hp.value,a.system.nonlethal,a.system.abilityDamage.con]).toEqual([4,70,2]);
});
it("does not reconstruct a fictitious base CON from excessive drain or lose the death highlight",()=>{
  const {a}=fixture();
  a.system.abilityDrain.con=16;
  const dead=snapshot(a),partial=copy(dead),cured=copy(dead);
  partial.abilityDrain.con=12;cured.abilityDrain.con=0;
  expect(character(a).baseScore.con).toBe(12);
  expect(profile(a,partial)).toMatchObject({con:0,status:"dead"});
  expect(highlight(a,cured,partial)).toBe("Dead");
  cured.hp=-13;expect(profile(a,cured).status).toBe("dead");
});
it.each(["str","dex","int","wis","cha"])("prevents actions if %s is exhausted by damage or drain",key=>{
  const {a,start}=fixture();start();
  const base=character(a).baseScore[key];
  for(const field of ["abilityDamage","abilityDrain"]){
    a.system[field][key]=base;
    expect(healthState(a)).toBe("unconscious");
    expect(canSpend(activeTurn(),"standard")).toBe(false);
    a.system[field][key]=0;
  }
  a.system.build=null;a.system.npcScores={};a.system.abilityDamage[key]=99;
  expect(healthState(a)).toBe("well");
});
it("does not revive dead recipients through healing, a cure spell, a time-panel rest or camp",async()=>{
  const {b,choice,spent}=spellFixture("cure-light-wounds",{},{amount:3});
  b.system.hp.value=-12;
  await expect(treat(view(b),adjust("hp",3))).rejects.toThrow("Blocked");
  await expect(castMenu(activeTurn())).rejects.toThrow("Blocked");
  expect(spent()).toBe(0);
  game.combat=null;game.combats=[];
  expect(()=>restVitals(b,1)).toThrow("Blocked");
  expect(()=>restPatch(b,day,3)).toThrow("Blocked");
  expect(()=>campPlan(choice)).toThrow("Blocked");expect(b.system.hp.value).toBe(-12);
});
it.each(["hp","con","levels"])("prevents recovery or delayed saves from reviving a character killed by %s",async cause=>{
  const {a,rolls}=fixture();
  a.system.hp.value=cause==="hp"?-12:5;
  a.system.abilityDamage.con=cause==="con"?12:2;
  a.system.negativeLevels={temp:1,permanent:cause==="levels"?4:1};
  a.system.survival.saves=[{at:50,dc:10}];
  rolls.push(20);
  const before=snapshot(a),shown=view(a);
  expect(shown.dead).toBe(true);expect(dueLabels(shown)).toEqual([]);
  for(const kind of ["negativeSave","restorePermanent","lesser","restore"]){
    const action=kind==="lesser" || kind==="restore"?{kind,ability:"con"}:{kind};
    await expect(treat(shown,action)).rejects.toThrow("Blocked");
    expect(()=>applyTreatment(before,action,clock,{...opts,dead:true,passed:true,amount:4})).toThrow("Blocked");
  }
  expect(rolls).toEqual([20]);expect(snapshot(a)).toEqual(before);expect(await ledger()).toEqual([]);
});
it.each(["lesser-restoration","restoration"])("returns actual CON HP via %s and preserves stability on reversal",async key=>{
  const {b,c,turns}=spellFixture(key,{recovery:"con"},{amount:2,[`die${id(11)}`]:1});
  b.system.hp.value=-3;b.system.abilityDamage.con=2;b.system.survival.stable=true;
  await castMenu(activeTurn());
  expect([b.system.hp.value,b.system.survival.stable]).toEqual([2,false]);
  await reverse(c,events(c)[0].id);
  expect([turns[1].actor.system.hp.value,b.system.survival.stable]).toEqual([-3,true]);
});
it("clears the linked death ward when its grant ends and restores the ward on reversal",async()=>{
  const {b,c}=spellFixture("death-ward",{recovery:"ward"});
  b.system.negativeLevels.temp=1;
  await castMenu(activeTurn());
  expect(b.system.survival.ward.event).toBe(events(c)[0].id);
  expect(character(b).negativePenalty).toBe(0);
  foundry.applications.api.DialogV2.input=async()=>({which:0});
  await manageEffects(activeTurn());
  expect(view(b).ward).toBe(false);expect(character(b).negativePenalty).toBe(1);
  await reverse(c,events(c).at(-1).id);
  expect(view(b).ward).toBe(true);expect(character(b).negativePenalty).toBe(0);
});
it("clears stability when restoration refunds an active energy drain and restores both on undo",async()=>{
  const {b,c,turns}=spellFixture("restoration",{recovery:"str"});
  b.system.hp.value=-2;b.system.survival.stable=true;
  const grant={subject:turns[1].id,spell:"enervation",rounds:null,bonuses:[
    {stat:"negativeLevels",source:"enervation",type:"drain",value:1}
  ]};
  c.flags[scope].events=[{id:id(88),phase:"done",kind:"cast",clock:{round:1,turn:0},magic:{grants:[grant]}}];
  await castMenu(activeTurn());
  expect([b.system.hp.value,b.system.survival.stable]).toEqual([3,false]);
  await reverse(c,events(c).at(-1).id);
  expect([b.system.hp.value,b.system.survival.stable]).toEqual([-2,true]);
});
it.each([[5,2,1,1,5],[10,0,2,1,10],[5,2,1,-4,4],[10,2,2,-4,9]])(
  "restores to a %i HP cap with CON damage %i, combat drain %i and starting HP %i",async(max,con,levels,hp,expected)=>{
  const {b,c,turns}=spellFixture("restoration",{recovery:"con"});
  const target=turns[1];
  Object.assign(b.system,{build:null,npcScores:{con:12},creature:{level:3},hp:{value:hp,max:1,temp:0}});
  b.system.abilityDamage.con=con;
  b.toObject=()=>({system:{...copy(b.system),hp:{...b.system.hp,max}}});
  replaceCombatSizes(new Map(),new Map([[b.uuid,levels]]));
  const grant={subject:target.id,spell:"enervation",rounds:null,
    bonuses:[{stat:"negativeLevels",source:"enervation",type:"drain",value:levels}]};
  c.flags[scope].events=[{id:id(88),phase:"done",kind:"cast",clock:{round:1,turn:0},magic:{grants:[grant]}}];
  await castMenu(activeTurn());
  const cast=events(c).at(-1);
  expect(cast.cancel).toContain(`${id(88)}:${target.id}`);
  expect([b.system.hp.value,b.system.abilityDamage.con]).toEqual([expected,0]);
  await reverse(c,cast.id);
  expect([b.system.hp.value,b.system.abilityDamage.con]).toEqual([hp,con]);
});
it.each([[5,1,-4,4],[10,2,-4,9],[5,1,1,5]])(
  "preserves prior wounds when clearing CON damage and persistent temporary drain at a %i HP cap",async(max,temp,hp,expected)=>{
  const {a}=fixture();
  Object.assign(a.system,{build:null,npcScores:{con:12},creature:{level:3},hp:{value:hp,max:1,temp:0}});
  a.system.abilityDamage.con=2;
  a.system.negativeLevels.temp=temp;
  a.toObject=()=>({system:{...copy(a.system),hp:{...a.system.hp,max}}});
  const before=snapshot(a);
  await treat(view(a),{kind:"restore",ability:"con"});
  expect([a.system.hp.value,a.system.abilityDamage.con,a.system.negativeLevels.temp]).toEqual([expected,0,0]);
  await undoDepth(a);expect(snapshot(a)).toEqual(before);
});
it("preserves the CON loss when a simultaneous new negative level would flatten both maxima",()=>{
  const {a}=fixture();
  Object.assign(a.system,{build:null,npcScores:{con:12},creature:{level:3},hp:{value:4,max:5,temp:0}});
  const before=snapshot(a),after=applyTreatment(before,adjust("temp",1),clock,opts);
  after.abilityDamage.con=2;
  syncCon(a,before,after);
  expect(after.hp).toBe(-4);
});
it.each(["restore","restorePermanent","negativeSave","adjust"])("caps HP at the real maximum on %s without a CON change",async kind=>{
  const {a,rolls}=fixture();
  Object.assign(a.system,{build:null,npcScores:{con:12},creature:{level:3},hp:{value:1,max:5,temp:0}});
  if(kind==="restorePermanent")a.system.negativeLevels.permanent=1;
  else {a.system.negativeLevels.temp=1;a.system.survival.saves=[{at:50,dc:10}];}
  rolls.push(20);
  await treat(view(a),kind==="adjust"?adjust("temp",-1):kind==="restore"?{kind,ability:"dex"}:{kind});
  expect(a.system.hp.value).toBe(5);
  await undoDepth(a);expect(a.system.hp.value).toBe(1);
});
function woundedBonus(actor,amount=5,hp=24) {
  actor.system.house.entries=[{kind:"adjust",target:"hp",amount,when:"wounded",ability:"con",type:"luck",reason:"Test"}];
  actor.system.hp.value=hp;
  actor.system.hp.max=character(actor).values.hp;
}
it("caps camp at the unwounded maximum for ordinary and long-term care",async()=>{
  const {a,choice}=fixture();
  woundedBonus(a,-5,25);
  expect(a.system.hp.max).toBe(30);
  await camp({...choice,care:false});
  expect(a.system.hp.value).toBe(30);
  await undoCamp();
  await camp({...choice,care:true});
  expect([a.system.hp.value,character(a).values.hp]).toEqual([35,35]);
  await undoCamp();
  replaceCombatSizes(new Map(),new Map([[a.uuid,1]]));
  a.system.hp.value=28;
  for(const care of [false,true])expect(campPlan({...choice,care}).steps[0].after.vitals.hp).toBe(30);
});
it("does not deduct the negative wounded adjustment again when CON damage reduces HP",async()=>{
  const {a}=fixture();
  woundedBonus(a,-5,34);
  await treat(view(a),adjust("con",2));
  expect(a.system.hp.value).toBe(29);
  await undoDepth(a);expect(a.system.hp.value).toBe(34);
});
it("keeps the negative-level HP debit when simultaneous CON damage does not change the modifier",()=>{
  const {a}=fixture();
  a.system.hp.value=35;
  const before=snapshot(a),after=applyTreatment(before,adjust("temp",1),clock,opts);
  after.abilityDamage.con=1;
  syncCon(a,before,after);
  expect(after.hp).toBe(30);
});
it("preserves four points of injury through both orders of CON damage and two negative levels",async()=>{
  for(const drainFirst of [false,true]){
    const {a}=fixture();
    Object.assign(a.system,{build:null,npcScores:{con:12},creature:{level:3},hp:{value:6,max:10,temp:0}});
    const actions=[adjust("con",2),adjust("temp",2)];
    for(const action of drainFirst?actions.reverse():actions)await treat(view(a),action);
    expect(a.system.hp.value).toBe(-7);
    await treat(view(a),{kind:"restore",ability:"con"});
    expect([a.system.hp.value,a.system.abilityDamage.con,a.system.negativeLevels.temp]).toEqual([6,0,0]);
    await undoDepth(a);expect(a.system.hp.value).toBe(-7);
  }
});
it("does not increase the recovery ceiling for a negative combat drain parameter",()=>{
  const {a}=fixture();
  expect(recoveryMax(character(a),-1)).toBe(35);
});
it.each([[0,28],[5,29],[-5,28]])("caps daily and clock-panel rest under one combat drain and wounded HP adjustment %i",async(amount,hp)=>{
  const {a,start}=fixture();start();
  replaceCombatSizes(new Map(),new Map([[a.uuid,1]]));
  if(amount)woundedBonus(a,amount,hp);
  else a.system.hp.value=hp;
  a.system.hp.max=character(a).values.hp-5;
  const {spellSlots,extensions}=a.system;
  const reset=dailyReset(day,null,hp,character(a),spellSlots,extensions,1);
  expect(reset.hp).toBe(30);
  expect(restPatch(a,day,reset.hp)["system.hp.value"]).toBe(30);
  const plan=await planTime(100,day,{rest:[a.id],effects:false,summons:false,craft:false});
  expect(plan.rests[0]).toMatchObject({natural:30,hp:30});
});
it.each([-5,5])("uses the unwounded threshold for healing, rest and CON recovery with a %i HP rule",async amount=>{
  const {a}=fixture();
  woundedBonus(a,amount,30);
  const {spellSlots,extensions}=a.system;
  expect(dailyReset(day,null,30,character(a),spellSlots,extensions).hp).toBe(35);
  await treat(view(a),adjust("hp",10));
  expect([a.system.hp.value,character(a).values.hp]).toEqual([35,35]);
  await undoDepth(a);
  a.system.hp.value=34;a.system.abilityDamage.con=1;
  expect(restVitals(a,34).hp).toBe(34);
  expect(restVitals(a,35).hp).toBe(35);
  await treat(view(a),adjust("con",-1));
  expect(a.system.hp.value).toBe(34);
});
it.each([-5,5])("heals past the wounded-only %i adjustment without exceeding the drained spell cap",async amount=>{
  const {b,c,turns}=spellFixture("cure-light-wounds",{},{amount:10});
  replaceCombatSizes(new Map(),new Map([[b.uuid,1]]));
  woundedBonus(b,amount);b.system.hp.max-=5;
  await castMenu(activeTurn());
  expect(b.system.hp.value).toBe(30);
  expect(events(c)[0].results[turns[1].id].healing).toBe(6);
  await reverse(c,events(c)[0].id);expect(b.system.hp.value).toBe(24);
});
it.each([0,1])("caps direct healing at the unwounded maximum with %i persistent levels and restores the wound on undo",async levels=>{
  const {a}=fixture();
  a.system.negativeLevels.temp=levels;
  woundedBonus(a);
  expect(a.system.hp.max).toBe(40-5*levels);
  await treat(view(a),adjust("hp",15-5*levels));
  expect(a.system.hp.value).toBe(35-5*levels);
  expect(character(a).values.hp).toBe(a.system.hp.value);
  await undoDepth(a);expect(a.system.hp.value).toBe(24);
  expect(character(a).values.hp).toBe(40-5*levels);
});
it.each([0,15])("uses the same unwounded cap for the spell preview and HP write with %i nonlethal damage",async nonlethal=>{
  const {b,c,confirm,turns}=spellFixture("cure-light-wounds",{},{amount:10});
  replaceCombatSizes(new Map(),new Map([[b.uuid,1]]));
  woundedBonus(b);b.system.hp.max-=5;b.system.nonlethal=nonlethal;
  expect(b.system.hp.max).toBe(35);
  await castMenu(activeTurn());
  const [e]=events(c);
  expect(confirm.mock.calls.at(-1)[0].content).toContain("HP 24 → 30");
  expect(e.results[turns[1].id].healing).toBe(6);
  expect([b.system.hp.value,b.system.nonlethal]).toEqual([30,Math.max(0,nonlethal-10)]);
  expect(character(b).values.hp-5).toBe(30);
  await reverse(c,e.id);
  expect([b.system.hp.value,b.system.nonlethal]).toEqual([24,nonlethal]);
});
it("removes wounded-only HP when a CON recovery reaches the uninjured threshold with negative levels",async()=>{
  const {a,choice}=fixture();
  a.system.abilityDamage.con=2;
  a.system.negativeLevels.temp=1;a.system.survival.saves=[{at:day,dc:10}];
  woundedBonus(a);
  expect(character(a).values.hp).toBe(30);
  expect(restVitals(a,29).hp).toBe(30);
  expect(character(a).restedMax).toBe(25);
  await camp({...choice,care:false});
  expect([a.system.hp.value,character(a).values.hp]).toEqual([30,30]);
  await undoCamp();expect(a.system.hp.value).toBe(24);
});
it("does not refund twice when restoration removes CON damage, persistent drain and a combat grant",async()=>{
  const {b,c,turns}=spellFixture("restoration",{recovery:"con"});
  b.system.hp.value=9;b.system.abilityDamage.con=2;b.system.negativeLevels.temp=1;
  replaceCombatSizes(new Map(),new Map([[b.uuid,1]]));
  const grant={subject:turns[1].id,spell:"enervation",rounds:null,bonuses:[
    {stat:"negativeLevels",source:"enervation",type:"drain",value:1}
  ]};
  c.flags[scope].events=[{id:id(88),phase:"done",kind:"cast",clock:{round:1,turn:0},magic:{grants:[grant]}}];
  await castMenu(activeTurn());
  expect(b.system.hp.value).toBe(24);
  await reverse(c,events(c).at(-1).id);expect(b.system.hp.value).toBe(9);
});
it("releases both sides of a grapple when a new combat grant reaches HD before the derived cache refreshes",async()=>{
  const {a,b,c,turns,start}=fixture();start();
  const [caster,target]=turns;
  b.system.build.steps.length=3;b.system.hp.value=20;b.system.negativeLevels.temp=1;
  replaceCombatSizes(new Map(),new Map([[b.uuid,1]]));
  a.system.spellSlots["wizard-4"]={capacity:1,known:["enervation"],prepared:["enervation"],spent:[]};
  const hold={id:id(80),kind:"grapple",phase:"done",source:target.id,targets:[caster.id],clock:{round:1,turn:0}};
  c.flags[scope].events=[hold];
  expect(activeHold(c,caster.id)?.id).toBe(hold.id);
  const grant={subject:target.id,caster:caster.id,spell:"enervation",rounds:10,bonuses:[
    {stat:"negativeLevels",source:"enervation",type:"drain",value:1}
  ]};
  const event={id:id(82),gm:game.user.id,kind:"cast",phase:"done",source:caster.id,targets:[target.id],clock:{round:2,turn:0},summary:"Enervation",
    changes:[change(target,{value:15,temp:0})],magic:{spell:"enervation",owner:a.uuid,grants:[grant],
      debit:{id:id(82),book:"wizard",level:4,spell:"enervation"}}};
  await commit(activeTurn(),event);
  expect(b.system.hp.value).toBe(15);
  expect(events(c).at(-1).freed).toEqual([target.id,caster.id]);
  expect(recordedHold(c,caster.id)).toBeUndefined();
  await reverse(c,event.id);
  expect(activeHold(c,caster.id)?.id).toBe(hold.id);
});
it.each([false,true])("rejects a stale grapple on death or nonlethal unconsciousness (projected: %s)",projected=>{
  const {b,c,turns,start}=fixture();start();
  const [other,p]=turns;
  const hold={id:id(80),phase:"done",clock:{round:1,turn:0},
    ...projected?{kind:"ruling",held:[p.id]}:{kind:"grapple",source:p.id,targets:[other.id]}};
  c.flags[scope].events=[hold];
  expect(activeHold(c,p.id)?.id).toBe(hold.id);
  b.system.nonlethal=10;expect(activeHold(c,p.id)).toBeUndefined();
  b.system.nonlethal=0;replaceCombatSizes(new Map(),new Map([[b.uuid,5]]));
  expect(activeHold(c,p.id)).toBeUndefined();
});
it("does not charge a second stability failure after death, Diehard or an earlier check in the turn",()=>{
  const {a}=fixture(),v=snapshot(a);
  v.hp=-10;v.survival.bleed=2;
  const bleed=(diehard=false)=>applyTreatment(v,{kind:"bleed"},clock,{...opts,diehard,con:12});
  expect(bleed().hp).toBe(-12);
  v.hp=-3;expect(bleed(true).hp).toBe(-5);
  v.survival.lastCheck=clock.turn;
  expect(bleed().hp).toBe(-5);
});
it("uses CHA for a manual paladin and clamps drained ability scores at zero in both DC helpers",()=>{
  const {a,start,c,turns}=fixture();start();
  a.system.build=null;a.system.npcScores={cha:16,wis:10};
  const form=()=>focusForm(c,turns[0],"paladin",1);
  expect(form()).toContain('CHA modifier<input type="number" name="focusMod" value="3"');
  a.system.abilityDrain.cha=40;
  expect(form()).toContain('name="focusMod" value="-5"');
  expect(difficulty(a,{save:"will",ability:"cha",dc:17})).toBe(12);
});
it("applies DEX damage after the armor cap and keeps derived Diehard out of profile edits",async()=>{
  const {a}=fixture();
  a.system.build.scores.dex=20;
  a.items.push({id:id(77),type:"gear",system:{kind:"armor",defense:4,dexCap:1,penalty:0,quantity:1,weight:1,carried:true,equipped:true}});
  const {ac,flat,flatTouch}=character(a).values;a.system.abilityDamage.dex=2;
  expect(character(a).values).toMatchObject({ac:ac-1,flat:flat-1,flatTouch:flatTouch-1});
  a.items.push({id:id(79),type:"feat",system:{contentId:"diehard",enabled:true}});
  const shown=view(a);expect(shown.diehard).toBe(true);expect(shown.manualDiehard).toBe(false);
  await treat(shown,{kind:"profile",diehard:shown.manualDiehard,languages:"Common",senses:""});
  a.items.pop();expect(view(a).diehard).toBe(false);
});
it.each(["nonlethal","temp","dex"])("releases a hold on incapacitation from %s and restores it on undo",async target=>{
  const {c,a,turns,start}=fixture();start();
  c.flags[scope].events=[{id:id(80),kind:"grapple",phase:"done",source:turns[1].id,targets:[turns[0].id],clock:{round:1,turn:0}}];
  const hold=()=>recordedHold(c,turns[0].id);
  expect(hold()).toBeTruthy();
  a.system.hp.value=35;
  await treat(view(a),adjust(target,target==="temp"?5:36));
  expect(hold()).toBeUndefined();
  await undoDepth(a);expect(hold()).toBeTruthy();
});
it("does not reverse an external same-value jump when the camp clock step was never acknowledged",async()=>{
  const {choice}=fixture();
  const warn=vi.spyOn(console,"warn").mockImplementation(()=>{});
  game.time.advance.mockImplementationOnce(async n=>{game.time.worldTime+=n;throw Error("external change")});
  await expect(camp(choice)).rejects.toThrow("Uncertain");
  expect(warn).toHaveBeenCalled();expect(game.time.advance).toHaveBeenCalledOnce();
  expect(game.time.worldTime).toBe(28900);expect((await ledger()).at(-1).phase).toBe("applying");
});
it("checks combat and the original clock revision even through generic history undo",async()=>{
  const {choice,start}=fixture();
  await camp(choice);const entry=(await ledger()).at(-1);
  start();
  await expect(undoCamp()).rejects.toThrow("Blocked");
  await expect(undo(entry.id)).rejects.toThrow("Blocked");
  game.combats=[];game.combat=null;
  await game.time.advance(5);await game.time.advance(-5);
  await expect(undo(entry.id)).rejects.toThrow("Conflict");
  expect(game.time.worldTime).toBe(28900);expect((await ledger()).at(-1).phase).toBe("done");
});
