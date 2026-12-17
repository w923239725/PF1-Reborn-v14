import {afterEach,expect,it,vi} from "vitest";
import {activeTurn} from "../src/lab/turn";
import {authorizeIntent,sendIntent,settleIntent} from "../src/lab/intents";
import {adjustOutcome} from "../src/lab/outcomes";
import {initialSurvival} from "../src/depth/rules";
import {technique,resolveTechnique} from "../src/rules/technique";
import {combatAdjustments} from "../src/lab/relations";
import {resolveAttack} from "../src/rules/attack";
import {penalty} from "../src/rules/encounter";
import {statuses} from "../src/lab/battle-state";
import {after} from "../src/lab/clock";
import {costFor} from "../src/lab/battle";
import {currentRequest,writerEpoch} from "../src/lab/authority";

afterEach(()=>vi.unstubAllGlobals());
const id=n=>String(n).padStart(16,"0"),scope="pf1-reborn";
function table() {
  const gm={id:id(1),role:4,isGM:true,active:true},pc={id:id(2),role:1,isGM:false,active:true};
  const revision={id:id(3),_stats:{modifiedTime:123}};
  const scene={id:id(4),tokens:new Map(),regions:new Map()},actors=new Map(),flags=new Map([["turnTracker",true]]);
  const turns=[0,1].map(i=>{
    const actor={id:id(5+i),uuid:`Actor.${id(5+i)}`,type:i?"npc":"character",isOwner:!i,
      testUserPermission:u=>!i && u===pc,items:[],getFlag(){},prototypeToken:{hidden:false},
      system:{hp:{value:i?100:36,max:100,temp:0},loadout:{active:"",profiles:[],bab:4,bypass:"none"},battle:{sr:0},
        energy:{fire:{resistance:5,immune:false}},magic:{},timed:{entries:[]}}};
    actors.set(actor.id,actor);
    const token={id:id(7+i),actor,name:`Actor ${i}`,parent:scene,actorLink:true,object:{isVisible:true},getFlag(){}};
    scene.tokens.set(token.id,token);
    return {id:id(9+i),actor,token};
  });
  const [source,target]=turns;
  const combat={id:id(11),started:true,active:true,turn:0,round:1,combatant:source,turns,
    getFlag:(_,key)=>flags.get(key),async update(patch){
      for(const [k,v] of Object.entries(patch))flags.set(k.slice(`flags.${scope}.`.length),v);
      return this;
    },nextTurn:vi.fn(async()=>{combat.combatant=target;combat.turn=1;})};
  const settings={labGM:gm.id,settlement:"auto",flow:"auto",house:{entries:[]}};
  vi.stubGlobal("CONST",{USER_ROLES:{GAMEMASTER:4}});
  vi.stubGlobal("game",{user:pc,users:new Map([[pc.id,pc],[gm.id,gm]]),socket:{connected:true},
    scenes:Object.assign([scene],{active:scene}),actors,combat,combats:[combat],messages:new Map(),i18n:{lang:"en",localize:k=>k},
    settings:{storage:new Map([["world",{getSetting:()=>revision}]]),get:(_,k)=>settings[k]}});
  vi.stubGlobal("ui",{notifications:{info:vi.fn()}});
  vi.stubGlobal("foundry",{utils:{escapeHTML:s=>s},documents:{ChatMessage:{async create(data) {
    const m={...data,id:id(12+game.messages.size),author:game.user,isContentVisible:true,rolls:[],
      getFlag:(s,k)=>data.flags[s][k]};
    game.messages.set(m.id,m);
    return m;
  }}}});
  pc.targets=new Set([{document:target.token,isVisible:true}]);
  async function send(choice={kind:"strike",scheme:""}) {
    game.user=pc;
    await sendIntent(source.actor,choice);
    game.user=gm;
    return [...game.messages.values()].at(-1);
  }
  return {gm,pc,revision,combat,source,target,settings,send};
}

it("accepts an owned turn against a linked boss but never accepts submitted totals or private targets",async()=>{
  const {send,source,target}=table(),m=await send();
  expect(m.flags[scope].combatIntent.action).toEqual({kind:"strike",scheme:""});
  const auth=authorizeIntent(m);
  expect(auth.targets).toEqual([target]);
  target.token.hidden=true;
  expect(auth.turn.intent.verify).toThrow();
  target.token.hidden=false;
  source.actor.testUserPermission=()=>false;
  expect(auth.turn.intent.verify).toThrow();
  source.actor.testUserPermission=()=>true;
  m.flags[scope].combatIntent.action.damage=999;
  expect(()=>authorizeIntent(m)).toThrow();
});
it("requires current ownership and a real follower or a GM-issued summon, not a copied token flag",async()=>{
  const {send,source}=table();
  source.actor.type="npc";source.actor.system.masterLink={master:id(17)};
  game.actors.set(id(17),{id:id(17),system:{},testUserPermission:()=>true});
  const m=await send();
  expect(authorizeIntent(m).source).toBe(source);
  source.actor.system.masterLink.suspended=true;
  expect(()=>authorizeIntent(m)).toThrow();
  source.actor.system.masterLink=null;
  source.token.actorLink=false;source.token.getFlag=()=>id(18);
  expect(()=>authorizeIntent(m)).toThrow();
});
it.each(["manual","assisted","auto"])("uses the stricter personal review policy (%s)",async mode=>{
  const {send,settings}=table();settings.flow=mode;
  const m=await send();
  settings.flow="auto";
  expect(authorizeIntent(m).approval).toBe(mode!=="auto");
  settings.flow="assisted";
  expect(authorizeIntent(m).approval).toBe(true);
});
it("freezes open approvals and turn stamps even when the original director returns",async()=>{
  const {send,revision}=table(),m=await send({kind:"end"});
  const stamp=activeTurn().stamp;
  m.flags[scope].writerEpoch=writerEpoch();
  currentRequest(m);
  revision._stats.modifiedTime++;
  expect(activeTurn().stamp).not.toBe(stamp);
  expect(()=>currentRequest(m)).toThrow("StaleTurn");
  await expect(settleIntent(m)).rejects.toThrow("StaleTurn");
});
it("claims a request before advancing and rejects retained buttons even after a turn rewind",async()=>{
  const {send,combat,source}=table(),m=await send({kind:"end"});
  await settleIntent(m);
  combat.combatant=source;combat.turn=0;
  await expect(settleIntent(m)).rejects.toThrow("Duplicate");
  expect(combat.nextTurn).toHaveBeenCalledOnce();
});
it("SPL-14 overrides healing as healing, stops bleed, reduces nonlethal, and caps HP",()=>{
  const {target:p,combat}=table(),s=p.actor.system;
  s.hp={value:9,max:24,temp:2};s.nonlethal=17;s.survival={...initialSurvival,bleed:2};
  const base={magic:{grants:[]},changes:[],uses:[],results:{[p.id]:{healing:11,damage:[]}}};
  const row={p,detail:"1d8 + 3",healingRoll:11,uses:[]};
  for(const [healing,expected] of [[13,22],[42,24]]) {
    const event=structuredClone(base);
    const line=adjustOutcome({combat},event,row,{healing,reason:"GM"});
    expect(line).toMatchObject({healing:expected-9,damage:0});
    expect(event.changes[0].care).toMatchObject({before:{hp:9,nonlethal:17,survival:{bleed:2}},
      after:{hp:expected,nonlethal:Math.max(0,17-healing),survival:{bleed:0}}});
  }
  expect(()=>adjustOutcome({combat},base,row,{damage:13})).toThrow("Invalid");
});
it("B04 replays the original 21, including resistance, temporary HP and the failed-save grant",()=>{
  const {target:p,source,combat}=table();
  p.actor.system.hp.temp=3;
  const t=technique.parse({template:"breath",save:"ref",check:"half",dc:14,parts:[{type:"fire",count:6,faces:6,flat:0}],
    fail:{condition:"shaken",rounds:1}});
  const facts={caster:source.id,subject:p.id,key:"breath",amounts:[21],dc:14,attackDie:1,saveDie:15,save:3,sr:0,penetration:1};
  const row={p,uses:[],detail:"21",replaySave:saved=>resolveTechnique(t,facts,saved)};
  const event={results:{[p.id]:{saved:true}},magic:{grants:[]},uses:[],changes:[]};
  for(const [saved,damage,hp] of [[true,5,-2],[false,16,-13]]) {
    expect(adjustOutcome({combat},event,row,{saved,reason:"ruling"})).toMatchObject({saved,damage,reason:"ruling"});
    expect(event.changes).toMatchObject([{hp,temp:-3}]);
    expect(event.magic.grants.map(g=>g.condition)).toEqual(saved?[]:["shaken"]);
  }
  expect(facts.amounts).toEqual([21]);
});

it("never reuses an obsolete touch attack or concealment result when a target changes",()=>{
  const {target:p,combat}=table();
  const event={results:{[p.id]:{hit:true,saved:true}},magic:{grants:[]},uses:[],changes:[]};
  const row={p,uses:[],manualRefresh:true,replaySave:vi.fn()};
  expect(()=>adjustOutcome({combat},event,row,{saved:false},true)).toThrow("Manual");
  expect(row.replaySave).not.toHaveBeenCalled();
  expect(event.changes).toEqual([]);
});

it("B05 reconciles five attacks, a missed action, the anchored fear expiry, and the round-four replay",async()=>{
  const {source,target,combat}=table(),log=[];
  const use=technique.parse({template:"special",uses:2,save:"ref",dc:14,fail:{condition:"shaken",rounds:1}});
  let hp=100,remaining=use.uses;
  for(const [round,die,base,damage,bonus,expected] of [[1,10,9,4,5,91],[2,10,9,4,5,91],[3,11,9,3,5,79],[4,10,8,4,4,71],[5,12,6,5,0,66]]) {
    combat.round=round;combat.turn=0;combat.combatant=source;
    if(round===3)log.push({source:source.id,phase:"done",clock:after(combat,0),stance:{key:"power",enabled:true}});
    const save=()=>combat.update({[`flags.${scope}.events`]:log});
    await save();
    const facts={die,base:base+penalty(statuses(combat,source.id)),ac:18,morale:0,marked:false,markedMorale:0,
      pool:{profile:{count:1,faces:round===5?6:8,flat:bonus,multiplier:2,threshold:19,extraD6:0},groups:[[damage],[2]],extra:[],confirmation:10}};
    combatAdjustments(combat,source,target,facts);
    const attack=()=>resolveAttack(facts,{die,adjustment:0,damage:null});
    const {key,state}=costFor(activeTurn(),source,{},"standard");
    await combat.update({[`flags.${scope}.${key}`]:state});
    expect(()=>costFor(activeTurn(),source,{},"standard")).toThrow("Blocked");
    hp-=attack().loss;
    if(round===4) {
      hp+=attack().loss;
      expect([hp,remaining]).toEqual([79,0]);
      hp-=attack().loss;
    }
    expect(hp).toBe(expected);
    combat.turn=1;combat.combatant=target;
    if(round===2)expect(statuses(combat,source.id).has("shaken")).toBe(false);
    if(round===1||round===3) {
      const outcome=resolveTechnique(use,{caster:target.id,subject:source.id,key:"fear",amounts:[],dc:14,
        attackDie:1,saveDie:round===1?5:12,save:3,sr:0,penetration:1});
      remaining--;
      expect(outcome.saved).toBe(round===3);
      if(outcome.grant)log.push({id:"fear",phase:"done",clock:after(combat,0),
        effect:{subject:source.id,kind:outcome.grant.condition,end:after(combat,outcome.grant.rounds)}});
    }
  }
  expect([hp,remaining,...statuses(combat,source.id)]).toEqual([66,0]);
});
