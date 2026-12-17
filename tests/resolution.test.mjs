import { afterEach, expect, it, vi } from "vitest";
import { technique, resolveTechnique } from "../src/rules/technique";
import { difficulty } from "../src/lab/actions";
import { routine, volleyRows } from "../src/lab/volley";
import { charge, usesLeft, writeCharge } from "../src/lab/capacity";
import { authorizedCard } from "../src/lab/cards";
import { adjustOutcome } from "../src/lab/outcomes";

afterEach(()=>vi.unstubAllGlobals());
const power=technique.parse({template:"breath",save:"ref",dc:17,check:"half",uses:3,cl:8,sr:true,
  attack:"rangedTouch",parts:[{count:2,faces:6,type:"fire",flat:0},{count:1,faces:4,type:"fire",flat:0}],
  fail:{condition:"shaken",rounds:2},success:{condition:"prone",rounds:1}});
const checks={caster:"one",subject:"two",key:"flare",amounts:[11,3],attackDie:11,attack:4,ac:15,
  dc:17,save:6,saveDie:10,sr:19,penetration:11,miss:false};
it("resolves attack, SR, and independent branches in order; halves the combined energy only once",()=>{
  const run=data=>resolveTechnique(power,{...checks,...data});
  expect(run({attackDie:1})).toEqual({subject:"two",hit:false,damage:[],healing:0});
  expect(run({miss:true})).not.toHaveProperty("saved");
  expect(run({penetration:10})).toEqual({subject:"two",hit:true,resisted:true,damage:[],healing:0});
  expect(run({})).toMatchObject({saved:false,damage:[{type:"fire",amount:14}],grant:{condition:"shaken",rounds:2}});
  expect(run({subject:"three",saveDie:11})).toMatchObject({saved:true,damage:[{type:"fire",amount:7}],
    grant:{condition:"prone",rounds:1,subject:"three"}});
  expect(run({saveDie:20,save:-30}).saved).toBe(true);
  expect(run({saveDie:1,save:50}).saved).toBe(false);
  expect(()=>run({save:null})).toThrow();
});
it("skipping a marked effect keeps another target's first hit and rolls back only this row",()=>{
  const {p,combat}=lab();
  const event={magic:{grants:[]},changes:[],results:{two:{hit:true,damage:[{type:"cold",amount:8}]}},
    smites:["other","marked"],uses:[]};
  const row={p,detail:"spell",uses:[],smiteHit:"marked"};
  adjustOutcome({combat},event,row,{skip:true});
  expect(event.smites).toEqual(["other"]);
  expect(event.results.two).toEqual({});
});
it("rejects scripts, derives a DC from the printed score and refuses missing attributes",()=>{
  const t={...power,dc:12,ability:"cha"};
  expect(difficulty({system:{npcScores:{cha:18}}},t)).toBe(16);
  expect(()=>difficulty({system:{npcScores:{}}},t)).toThrow("Manual");
  expect(technique.safeParse({...t,script:"1"}).success).toBe(false);
  expect(technique.safeParse({...t,fail:{condition:"prone",rules:[{kind:"set"}],rounds:1}}).success).toBe(false);
});
const gm={id:"writer",active:true,isGM:true};
function lab(){
  const flags={};
  const actor={uuid:"Actor.npc",system:{lastRest:null,hp:{value:80,temp:2}},items:new Map(),
    getFlag:(_,k)=>flags[k],update:async patch=>{
      for(const [k,v] of Object.entries(patch))flags[k.substring("flags.pf1-reborn.".length)]=structuredClone(v);
      return actor;
    }};
  const item={id:"a".repeat(16),system:{technique:power},name:"Gale",parent:actor,type:"feat"};
  actor.items.set(item.id,item);
  const scene={};
  const p={actor,id:"two",token:{actor,actorLink:true,parent:scene,name:"Two"}};
  const combat={round:1,turn:0,turns:[p],getFlag:()=>[]};
  vi.stubGlobal("game",{user:gm,users:new Map([[gm.id,gm]]),settings:{get:()=>gm.id},messages:new Map(),
    scenes:{active:scene},socket:{connected:true},i18n:{lang:"en",localize:k=>k}});
  return {actor,item,p,combat};
}
it("does not debit a technique twice, tolerates interrupted compensation, and does not refund across a rest",async()=>{
  const {actor,item,p,combat}=lab();
  const e={source:p.id,id:"cast",clock:{round:1,turn:0},magic:{owner:actor.uuid},technique:charge(actor,item),phase:"applying"};
  await writeCharge(combat,e,true);
  expect(usesLeft(actor,item)).toBe(3);
  await writeCharge(combat,e,false);
  expect(usesLeft(actor,item)).toBe(2);
  await expect(writeCharge(combat,e,false)).rejects.toThrow("Conflict");
  await writeCharge(combat,e,true);
  await writeCharge(combat,e,true);
  expect(usesLeft(actor,item)).toBe(3);
  await writeCharge(combat,e,false);
  actor.system.lastRest=86400;
  expect(usesLeft(actor,item)).toBe(3);
  await expect(writeCharge(combat,{...e,phase:"done"},true)).rejects.toThrow("Conflict");
});
it("refuses a mismatched item template, unavailable gear, an unlinked PC and a stale round",async()=>{
  const {actor,item,p,combat}=lab();
  const e={source:p.id,id:"cast",clock:{round:1,turn:0},magic:{owner:actor.uuid},technique:charge(actor,item),phase:"applying"};
  item.type="gear";
  Object.assign(item.system,{kind:"gear",carried:true,quantity:1});
  expect(usesLeft(actor,item)).toBe(0);
  item.system.technique={...power,template:"wondrous"};
  expect(usesLeft(actor,item)).toBe(3);
  item.system.carried=false;
  expect(usesLeft(actor,item)).toBe(0);
  item.type="feat";item.system.technique=power;
  actor.hasPlayerOwner=true;p.token.actorLink=false;
  await expect(writeCharge(combat,e,false)).rejects.toThrow("Conflict");
  p.token.actorLink=true;combat.round++;
  await expect(writeCharge(combat,e,false)).rejects.toThrow("Conflict");
  expect(usesLeft(actor,item)).toBe(3);
});
it("requires the original GM-only card, its live author, and the designated writer",()=>{
  lab();
  const msg={id:"card",whisper:[gm.id],author:gm,isContentVisible:true};
  game.messages.set(msg.id,msg);
  expect(authorizedCard(msg)).toBe(true);
  expect(authorizedCard({...msg})).toBe(false);
  for(const patch of [{author:{id:"other"}},{whisper:[]},{whisper:[gm.id,"player"]},{blind:true},{isContentVisible:false}]){
    const forged={...msg,...patch};game.messages.set(msg.id,forged);
    expect(authorizedCard(forged)).toBe(false);
  }
  game.messages.set(msg.id,msg);
  game.user={...gm,isGM:false};
  expect(authorizedCard(msg)).toBe(false);
});
it("keeps GM overrides local to a target, consuming only the actual pools and leaving the original outcome intact",()=>{
  const {p,combat}=lab();
  const base={results:{two:{damage:[{type:"fire",amount:14}]}},magic:{grants:[{subject:"two"},{subject:"other"}]},
    cancel:["key:two","key:other"],changes:[],uses:[]};
  const e=structuredClone(base);
  adjustOutcome({combat},e,{p,detail:"detail",uses:[{stat:"absorb",amount:4}]},{damage:3,noEffect:true});
  expect(e.changes).toMatchObject([{hp:-1,temp:-2}]);
  expect(e.uses).toEqual([]);
  expect(e.magic.grants).toEqual([{subject:"other"}]);
  expect(e.cancel).toEqual(["key:other"]);
  expect(base.results.two.damage[0].amount).toBe(14);
});
it("accumulates the minimum nonlethal point per hit, not per skipped or overridden strike",()=>{
  const {p}=lab();
  p.actor.system.hp.max=2;
  vi.stubGlobal("document",{createElement:()=>({children:[],append(el){this.children.push(el)}})});
  const row={p,offset:0,facts:{die:15,base:9,ac:12,morale:0,marked:false,markedMorale:0,
    pool:{profile:{count:1,faces:6,flat:-3,threshold:20,multiplier:2,extraD6:0},groups:[[1],[2]],confirmation:13,extra:[]}}};
  const result=volleyRows([row,row,row,row],[{},{skip:true},{damage:0},{}]);
  expect(result.changes).toMatchObject([{hp:0,temp:0,care:{before:{nonlethal:0},after:{nonlethal:2}}}]);
  expect(()=>volleyRows([row,row,row],[{},{},{}])).toThrow("Manual");
});
it("replays the same attack and confirmation with local corrections and suppresses duplicate morale",()=>{
  const {p}=lab();
  vi.stubGlobal("document",{createElement:()=>({children:[],append(el){this.children.push(el)}})});
  const facts={die:19,base:9,ac:27,morale:0,marked:false,markedMorale:0,
    pool:{profile:{count:2,faces:6,flat:11,threshold:19,multiplier:2,extraD6:0},groups:[[3,4],[2,5]],confirmation:13,extra:[]}};
  const row={p,facts,offset:-5};
  expect(volleyRows([row],[{}]).lines[0].damage).toBe(18);
  expect(volleyRows([row],[{adjustment:5}]).lines[0].damage).toBe(36);
  expect(facts.pool.confirmation).toBe(13);
  Object.assign(facts,{die:6,base:10,ac:17});
  expect(volleyRows([row],[{}]).results.two.hit).toBe(false);
  expect(volleyRows([row],[{morale:1}]).results.two.hit).toBe(true);
  Object.assign(facts,{ac:19,morale:2});
  expect(volleyRows([row],[{morale:1}]).results.two.hit).toBe(false);
});
it("leaves ordered original dice for manual adjudication once a volley drops its target",()=>{
  const {p}=lab();
  p.actor.system.hp={value:2,temp:0};
  vi.stubGlobal("document",{createElement:()=>({children:[],append(el){this.children.push(el)}})});
  const facts={die:18,base:8,ac:14,morale:0,marked:false,markedMorale:0,percentile:75,
    pool:{profile:{count:1,faces:6,flat:2,threshold:20,multiplier:2,extraD6:0},groups:[[4],[3]],confirmation:13,extra:[]}};
  const rows=[{p,offset:0,facts},{p,offset:-5,facts:{...facts,die:17}}];
  const {lines,changes}=volleyRows(rows,[{},{}]);
  expect(lines.map(r=>[r.damage,r.manual])).toEqual([[6,undefined],[0,true]]);
  expect(lines[1].rolls).toContain("d20 17");
  expect(lines[1].rolls).toContain("Confirm d20 13");
  expect(changes).toMatchObject([{hp:-6}]);
});
it("gates free trips on the hit, applies concealment to a separate check and accounts for prone on subsequent attacks",()=>{
  const {p}=lab();
  vi.stubGlobal("document",{createElement:()=>({children:[],append(el){this.children.push(el)}})});
  const tactics={index:0,percentile:85,conceal:0,attackPenalty:0,defensePenalty:0};
  const facts={die:10,base:11,ac:17,morale:0,marked:false,markedMorale:0,tactics};
  const trip={...facts,mode:"maneuver",base:6,tactics:{...tactics,conceal:50}};
  const row={p,facts,trip,offset:0};
  const run=edit=>volleyRows([row,{...row,facts:{...facts,die:3}}],[{tripDie:10,tripChance:75,...edit},{}]);
  for(const edit of [{},{die:1,morale:1},{morale:1,tripChance:40},{morale:1,omitTrip:true},{skip:true,morale:1}]) {
    expect(run(edit).trips.size).toBe(0);
  }
  const r=run({morale:1});
  expect([...r.trips]).toEqual(["two"]);
  expect(r.lines[1].success).toBe(true);
  expect(r.lines[1].trip).toBeUndefined();
  expect(r.changes).toHaveLength(0);
  expect(run({}).lines[1].success).toBe(false);
});
it.each(["natural","secondary"])("does not turn one %s attack into BAB iteratives",style=>{
  const {p}=lab();
  const scheme={id:"n".repeat(16),name:"Bite",style,ability:"str",bonus:0,count:1,faces:6,
    flat:0,threshold:20,multiplier:2,reach:5,minimum:5,range:0,type:"piercing",enhancement:0,tags:[],parts:[]};
  p.actor.system.loadout={active:scheme.id,bab:11,bypass:"none",profiles:[scheme]};
  p.actor.system.battle={strikes:3};
  expect(routine(p,scheme.id,true,false).map(s=>s.offset)).toEqual([0]);
  expect(routine(p,scheme.id,true,true).map(s=>s.offset)).toEqual([0,0]);
});
it("keeps natural attack groups separate from iteratives and consumes temporary HP once across all hits",()=>{
  const {p}=lab();
  const scheme={id:"a".repeat(16),name:"Claw",style:"natural",ability:"manual",bonus:8,count:1,faces:6,
    flat:0,threshold:20,multiplier:2,reach:5,minimum:5,range:0,type:"slashing",enhancement:0,tags:[],parts:[],routine:[0,0],group:"A"};
  p.actor.system.loadout={active:scheme.id,bab:8,bypass:"none",profiles:[scheme,
    {...scheme,id:"b".repeat(16),routine:[0]},{...scheme,id:"c".repeat(16),routine:[0,-5],group:"B"}]};
  expect(routine(p,scheme.id,true,false).map(s=>s.offset)).toEqual([0,0,0]);
  expect(routine(p,"c".repeat(16),true,true).map(s=>s.offset)).toEqual([0,0,-5]);
  expect(routine(p,"c".repeat(16),true,true).map(s=>!!s.extra)).toEqual([false,true,false]);
  const facts={die:12,base:10,ac:15,morale:0,markedMorale:0,marked:false,
    pool:{profile:{count:1,faces:6,flat:0,threshold:20,multiplier:2,extraD6:0},groups:[[6],[1]],confirmation:9,extra:[]},
    temporary:[{key:"pool",stat:"temp",amount:5}],guidance:{key:"guide",stat:"guidance",amount:1}};
  vi.stubGlobal("document",{createElement:()=>({children:[],append(el){this.children.push(el)}})});
  const rows=[{p,facts,offset:0},{p,facts,offset:-5}];
  const r=volleyRows(rows,[{},{}]);
  expect(r.changes).toMatchObject([{hp:-5,temp:-2}]);
  expect(r.uses.filter(v=>v.stat==="temp").reduce((n,v)=>n+v.amount,0)).toBe(5);
  expect(r.uses.filter(v=>v.stat==="guidance")).toHaveLength(1);
  expect(facts.temporary[0].amount).toBe(5);
  const first=volleyRows(rows.slice(0,1),[{}]);
  p.actor.system.hp.temp=0;
  const rest=volleyRows(rows.slice(1),[{}],first.uses);
  expect(rest.uses).toEqual([{key:"pool",stat:"temp",amount:1}]);
  expect(rest.changes).toMatchObject([{hp:-5,temp:0}]);
  expect(volleyRows([{p,offset:0,facts:{...facts,ac:22,guidanceBonus:1}}],[{}],first.uses).results.two.hit).toBe(false);
});
