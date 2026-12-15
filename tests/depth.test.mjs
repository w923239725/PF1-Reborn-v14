import { afterEach, expect, it, vi } from "vitest";
import { resolveAttack } from "../src/rules/attack";
import { stanceValues } from "../src/rules/stances";
import { activeHold, activeStances, combatAdjustments, grapple, stance, unseen, veil } from "../src/lab/relations";
import { cycle, reached, turnKey } from "../src/lab/clock";
import { projected } from "../src/lab/private-events";
import { reconcileHolds } from "../src/lab/options";
import { orderPatch, reorder } from "../src/lab/sequence";
import { opportunities, statuses, undoCandidate } from "../src/lab/battle-state";
import { canSpend } from "../src/lab/turn";
import { liveGrants } from "../src/spells/effects";

afterEach(()=>vi.unstubAllGlobals());
function hit(bypass="magic") {
  const profile={count:1,faces:8,flat:6,extraD6:0,threshold:19,multiplier:2};
  const pool={profile,groups:[[3],[6]],extra:[],confirmation:20,components:[[6],[3]]};
  const scheme={name:"Sample",type:"slashing",tags:[],
    parts:[{type:"fire",count:1,faces:6,flat:0},{type:"precision",count:1,faces:6,flat:0}]};
  const components={scheme,bypass,dr:5,enhancement:2,energy:{fire:{resistance:5,immune:false}}};
  return {die:20,base:14,marked:false,morale:0,markedMorale:0,ac:18,pool,components};
}
const critical={die:20,adjustment:0,damage:null};
it("preserves confirmation and ordinary dice under independent immunities, with two alternative DR keys",()=>{
  const f=hit("bludgeoning");
  f.components.bypassOr="coldIron";
  f.components.scheme.tags=["coldIron"];
  const r=resolveAttack(f,{...critical,precisionImmune:true,criticalImmune:true});
  expect(r).toMatchObject({confirmed:true,confirmation:{hit:false},mixed:{bypass:true,physical:9,dr:0},loss:10});
  expect(r.mixed.rows.map(v=>v.amount)).toEqual([6,0]);
  expect(resolveAttack(f,critical).loss).toBe(25);
  f.components.scheme.tags=[];
  f.components.scheme.also="bludgeoning";
  expect(resolveAttack(f,critical).loss).toBe(25);
  f.components.bypass="none";
  f.components.scheme.tags=["coldIron"];
  expect(resolveAttack(f,critical).loss).toBe(20);
});
it("multiplies only the base and flat value, groups physical and precision, then bypasses DR",()=>{
  const result=resolveAttack(hit(),critical);
  expect(result.loss).toBe(25);
  expect(result.mixed).toMatchObject({physical:24,dr:0,bypass:true,energy:[{raw:6,resisted:5,net:1}]});
  expect(resolveAttack(hit("silver"),critical).loss).toBe(20);
  const f=hit("silver");
  f.components.enhancement=3;
  expect(resolveAttack(f,critical).loss).toBe(25);
  expect(resolveAttack(f,{...critical,confirmation:1}).loss).toBe(13);
});
it("deducts a matching resistance or pool only once and handles a separate immunity",()=>{
  const f=hit("none");
  f.components.scheme.parts.push({type:"fire",count:1,faces:6,flat:0},{type:"cold",count:1,faces:6,flat:0});
  f.pool.components.push([5],[4]);
  f.components.energy.cold={immune:true,resistance:0};
  f.components.barriers={fire:{stat:"absorb",key:"source",amount:3}};
  const r=resolveAttack(f,critical);
  expect(r.loss).toBe(22);
  expect(r.mixed.dr).toBe(5);
  expect(r.uses).toEqual([f.components.barriers.fire]);
  expect(resolveAttack(f,{...critical,damage:10})).toMatchObject({loss:10,uses:[]});
  f.pool.components[0][0]=7;
  expect(()=>resolveAttack(f,critical)).toThrow();
});
it("scales Power Attack and Deadly Aim without stacking melee and ranged options",()=>{
  expect(stanceValues(["power"],3,"main")).toMatchObject({attack:-1,damage:2});
  expect(stanceValues(["power"],4,"offHand")).toMatchObject({attack:-2,damage:2});
  expect(stanceValues(["power","aim","expertise"],8,"twoHanded")).toEqual({attack:-6,damage:9,dodge:3});
  expect(stanceValues(["power","aim","defensive"],8,"bow",false,3)).toEqual({attack:-7,damage:6,dodge:3});
  expect(stanceValues(["aim"],8,"bow",true).damage).toBe(0);
});
it("checks material thresholds, physical types and the nonlethal floor after mitigation",()=>{
  for(const [tag,n] of [["coldIron",3],["adamantine",4],["evil",5]]){
    const f=hit(tag);
    f.components.enhancement=n-1;
    expect(resolveAttack(f,critical).loss).toBe(20);
    f.components.enhancement=n;
    expect(resolveAttack(f,critical).loss).toBe(25);
  }
  const f=hit("slashing");
  expect(resolveAttack(f,critical).mixed.bypass).toBe(true);
  f.pool.profile.flat=-12;
  f.components.energy.fire.immune=true;
  expect(resolveAttack(f,critical)).toMatchObject({loss:0,minimumNonlethal:true});
  f.components.bypass="none";
  expect(resolveAttack(f,critical)).toMatchObject({loss:0,minimumNonlethal:false});
});
function battle(){
  vi.stubGlobal("CONST",{GRID_TYPES:{SQUARE:1}});
  const scene={grid:{size:100,type:1,distance:5,units:"ft"},levels:{size:1}};
  const list=["a","b","c"].map((id,i)=>({id,initiative:18-i*5,token:{actorLink:true,parent:scene,x:i*100,y:0,width:1,height:1,elevation:0},actor:{uuid:id,system:{hp:{value:10}}}}));
  const log=[];
  const c={id:"combat",turns:list,turn:0,round:2,combatant:list[0],getFlag:(_,k)=>k==="events"?log:undefined};
  const add=entry=>log.push({id:`e${log.length}`,phase:"done",source:"a",targets:["b"],clock:{round:2,turn:0,anchor:"a"},...entry});
  return {c,log,add};
}
it("keeps a limb grab bound without penalizing the grabber; penalizes trip and blocks two-handed attacks",()=>{
  const {c,add,log}=battle();
  const [a,b]=c.turns;
  vi.stubGlobal("game",{user:{isGM:false},settings:{get:()=>[]},i18n:{lang:"en"}});
  add({kind:"grapple",limb:true});
  expect(activeHold(c,"a")).toBe(grapple(c,"b"));
  expect(grapple(c,"a")).toBeUndefined();
  const f={mode:"maneuver",base:6,ac:17};
  combatAdjustments(c,b,a,f);
  expect(f.base).toBe(4);
  const check={...f,die:11,marked:false,morale:0,markedMorale:0};
  expect(resolveAttack(check,{die:11,adjustment:0,damage:null}).total).toBe(15);
  expect(resolveAttack(check,{die:11,adjustment:0,damage:null,grappleCheck:true}).total).toBe(17);
  expect(resolveAttack({...check,mode:"normal"},{die:11,adjustment:0,damage:null,grappleCheck:true}).total).toBe(15);
  b.actor.system.magic={bow:true};
  expect(()=>combatAdjustments(c,b,a,{mode:"normal",base:7,ac:17})).toThrow("Blocked");
  add({kind:"ruling",releasedHolds:["e0"]});
  expect(grapple(c,"b")).toBeUndefined();
  log.at(-1).phase="undone";
  expect(grapple(c,"b").id).toBe("e0");
});
it("projects owned status effects without secret rolls, supports clearing and undo, hides secret subjects",()=>{
  const {c,log,add}=battle();
  vi.stubGlobal("game",{user:{isGM:false},settings:{get:()=>[]}});
  const a=c.turns[1].actor;
  Object.assign(a,{isOwner:true,hasPlayerOwner:true,prototypeToken:{hidden:false}});
  add({kind:"cast",private:true,summary:"Secret DC",magic:{spell:"Secret name",grants:[
    {subject:"b",bonuses:[],rounds:2,condition:"shaken"},{subject:"c",bonuses:[],rounds:null,condition:"blind"}]}});
  const full=log[0];
  log[0]=projected(full,c);
  expect(JSON.stringify(log[0])).not.toMatch(/Secret|blind/);
  expect(statuses(c,"b").has("shaken")).toBe(true);
  add({kind:"clear",cancel:["e0:b"]});
  expect(statuses(c,"b").has("shaken")).toBe(false);
  log[1].phase="undone";
  expect(statuses(c,"b").has("shaken")).toBe(true);
  c.round+=2;
  expect(statuses(c,"b").has("shaken")).toBe(false);
  a.system.secret=true;
  expect(projected(full,c)).not.toHaveProperty("playerEffects");
});
it("binds both participants, releases both on prone and respects undo",()=>{
  const {c,add,log}=battle();
  add({kind:"grapple"});
  expect(grapple(c,"a")).toBe(grapple(c,"b"));
  expect(grapple(c,"b").id).toBe("e0");
  add({kind:"status",effect:{kind:"prone",subject:"b"}});
  expect(grapple(c,"a")).toBeUndefined();
  expect(grapple(c,"b")).toBeUndefined();
  log.at(-1).phase="undone";
  expect(grapple(c,"b").id).toBe("e0");
  add({kind:"release",source:"b"});
  expect(grapple(c,"a")).toBeUndefined();
});
it("earns dodge only from a committed attack and loses it on undo or the next personal turn",()=>{
  const {c,log,add}=battle();
  const [a]=c.turns;
  a.actor.system.loadout={bab:8};
  add({kind:"stance",stance:{key:"expertise",enabled:true}});
  expect(stance(c,a)).toMatchObject({attack:-3,dodge:0});
  add({kind:"strike",committedStances:["expertise"]});
  c.turn=1;
  expect(stance(c,a)).toMatchObject({attack:-3,dodge:3});
  log.at(-1).phase="undone";
  expect(stance(c,a).dodge).toBe(0);
  log.at(-1).phase="done";
  c.round++;
  c.turn=0;
  expect(stance(c,a).dodge).toBe(0);
});
it("releases an anonymized hold and cancels a private grant without exposing the caster",()=>{
  const {c,log,add}=battle();
  const p=c.turns[1];
  p.actor.hasPlayerOwner=p.actor.isOwner=true;
  p.actor.prototypeToken={hidden:false};
  vi.stubGlobal("game",{user:{isGM:false}});
  function send(e){
    add({...e,private:true,summary:"private"});
    log[log.length-1]=projected(log.at(-1),c);
  }
  send({kind:"grapple"});
  expect(grapple(c,"b")).toMatchObject({held:["b"],source:"",targets:[]});
  send({kind:"release",freed:["a","b"]});
  expect(grapple(c,"b")).toBeUndefined();
  send({kind:"cast",magic:{spell:"private",grants:[{subject:"b",rounds:null,
    bonuses:[{stat:"size",value:1,source:"private"}]}],end:{round:3,turn:0,anchor:"a"}}});
  expect(liveGrants(c,"b")).toHaveLength(1);
  expect(log.at(-1).playerEffects[0].bonuses[0].source).toBe("e2");
  expect(log.at(-1).magic).toBeUndefined();
  send({kind:"clear",cancel:["e2:b"]});
  expect(liveGrants(c,"b")).toHaveLength(0);
  log.at(-1).phase="undone";
  c.round=3;
  expect(liveGrants(c,"b")).toHaveLength(0);
});
it("severs both views of an anonymous hold after a native defeat, even if the grappler recovers",async()=>{
  const {c,log,add}=battle();
  const gm={id:"gm",isGM:true,active:true};
  const [a,b]=c.turns;
  b.actor.hasPlayerOwner=true;
  b.actor.prototypeToken={hidden:false};
  const flags={};
  const read=c.getFlag;
  Object.assign(c,{started:true,active:true,getFlag:(s,k)=>flags[k]??read(s,k),update:async patch=>{
    for (const [k,v] of Object.entries(patch)) flags[k.slice("flags.pf1-reborn.".length)]=v;
    return c;
  }});
  vi.stubGlobal("game",{combat:c,user:gm,settings:{get:()=>gm.id},users:new Map([[gm.id,gm]]),socket:{connected:true}});
  add({kind:"grapple"});
  const anonymous=projected({...log[0],private:true},c);
  a.defeated=true;
  await reconcileHolds();
  a.defeated=false;
  expect(grapple(c,"a")).toBeUndefined();
  game.user={isGM:false};
  log[0]=anonymous;
  expect(grapple(c,"b")).toBeUndefined();
});
it("keeps the interrupted turn's cycle and grants only one separate standard action on both clients",()=>{
  const {c,log,add}=battle();
  const [a,b,t]=c.turns;
  c.turn=2;c.combatant=t;
  const order=reorder(c,a.id,t.id,false);
  add({kind:"trigger",order,private:true,clock:{round:2,turn:2,anchor:t.id}});
  c.turns=[b,a,t];c.turn=1;c.combatant=a;
  a.initiative=order.after.list[1].initiative;
  const e=log[0];
  const turn={combat:c,token:a.token,state:{entries:[]}};
  vi.stubGlobal("game",{user:{isGM:false},settings:{get:()=>[]}});
  for(const entry of [e,projected(e,c)]){
    log[0]=entry;
    turn.state.entries=[];
    expect(turnKey(c,"a")).toBe("turns.r2.interrupte0");
    expect(cycle(c,"c")).toBe(2);
    expect(reached(c,e.clock)).toBe(true);
    expect(canSpend(turn,"standard")).toBe(true);
    for(const kind of ["swift","move","step","full","charge"])expect(canSpend(turn,kind)).toBe(false);
    turn.state.entries.push({kind:"standard"});
    expect(canSpend(turn,"standard")).toBe(false);
  }
  log[0]=e;
  add({kind:"strike",phase:"undone"});
  expect(undoCandidate(c)).toBe(e);
  c.turn=2;c.combatant=t;
  expect(()=>orderPatch(c,e,true)).toThrow("StaleTurn");
  const get=c.getFlag;
  c.getFlag=(s,k)=>k==="orderRevision"?"e0:resume":get(s,k);
  expect(orderPatch(c,e,true).turn).toBe(2);
});
it("breaks only ordinary invisibility, distinguishes observers and strips the player projection",()=>{
  const {c,add,log}=battle();
  add({private:true,kind:"ruling",summary:"private",veil:{subjects:["a"],kind:"invisible"}});
  expect(projected(log[0])).toMatchObject({source:"",targets:[],summary:"GM"});
  expect(projected(log[0])).not.toHaveProperty("veil");
  log[0].private=false;
  add({kind:"ruling",detect:{observer:"b",subject:"a",enabled:true}});
  expect(unseen(c,"a","b")).toBe(false);
  expect(unseen(c,"a","c")).toBe(true);
  add({kind:"strike",reveal:true});
  expect(veil(c,"a")).toBeUndefined();
  log.at(-1).phase="undone";
  expect(veil(c,"a")).toBe("invisible");
  add({kind:"ruling",veil:{subjects:["a"],kind:"greater"}});
  add({kind:"strike",reveal:true});
  expect(veil(c,"a")).toBe("greater");
});
it("moves initiative with the cursor, preserving spent reactions, stance and magic until the owner's start",()=>{
  const {c,log,add}=battle();
  const [a,b,t]=c.turns;
  const end={round:3,turn:0,anchor:"a"};
  add({kind:"cast",magic:{grants:[{subject:"b",bonuses:[],rounds:1}],end}});
  add({kind:"stance",stance:{key:"power",enabled:true}});
  add({kind:"aoo",cycle:2});
  const order=reorder(c,"a","b",true);
  expect(orderPatch(c,{order,id:"e3"},false).turn).toBe(0);
  add({kind:"delay",order});
  a.initiative=order.after.list[1].initiative;
  c.turns=[b,a,t];c.combatant=b;
  expect(cycle(c,"a")).toBe(2);
  expect(opportunities(c,a)).toHaveLength(1);
  expect(orderPatch(c,log[3],true).combatants[0].initiative).toBe(18);
  c.round=3;
  expect(reached(c,end)).toBe(false);
  expect(opportunities(c,a)).toHaveLength(1);
  expect(activeStances(c,"a")).toEqual(["power"]);
  expect(liveGrants(c,"b")).toHaveLength(1);
  c.turn=1;c.combatant=a;
  expect(opportunities(c,a)).toHaveLength(0);
  expect(activeStances(c,"a")).toEqual([]);
  expect(liveGrants(c,"b")).toHaveLength(0);
  expect(()=>orderPatch(c,log[3],true)).toThrow("StaleTurn");
});
