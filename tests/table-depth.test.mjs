import { afterEach, it, expect, vi } from "vitest";
import { character, protectedPath } from "../src/character/actor";
import { casting } from "../src/character/daily";
import { applyTreatment, day, due, initialSurvival, recover, restore, snapshot, state, zeros } from "../src/depth/rules";
import { callParty, camp, campPlan, party, undoCamp } from "../src/depth/party";
import { treat, undoDepth, view } from "../src/depth/service";
import { concentration, resolveFocus } from "../src/depth/concentration";
import { ledger, undo } from "../src/economy/ledger";
import { canSpend, activeTurn } from "../src/lab/turn";
import { events, statuses } from "../src/lab/battle-state";
import { reverse } from "../src/lab/battle-ledger";
import { castMenu, spellStats } from "../src/spells/cast";
import { byId } from "../src/spells/catalog";
import { energyTypes } from "../src/rules/mitigation";
import { bonuses } from "../src/spells/effects";
import { replaceCombatSizes } from "../src/character/stature";
import { wolf } from "../src/character/companion";
import { emptyPolicy } from "../src/governance/policy";
import { defaultLoadout } from "../src/rules/loadout";

const scope="pf1-reborn",copy=structuredClone,id=n=>String(n).padStart(16,"0");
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
  vi.stubGlobal("game",{ready:true,user:gm,users:new Map([[pc.id,pc],[gm.id,gm]]),actors,combats:[],scenes:{active:scene},
    socket:{connected:true},messages:new Map(),packs:new Map([["world.rebornledger",pack]]),modules:new Map(),
    settings:{settings:new Map(),get:(_,k)=>settings[k]},i18n:{lang:"en",localize:k=>k},
    time:{worldTime:100,advance:vi.fn(async delta=>game.time.worldTime+=delta)}});
  vi.stubGlobal("CONST",{USER_ROLES:{GAMEMASTER:4},GRID_TYPES:{SQUARE:1}});
  vi.stubGlobal("ui",{notifications:{info:vi.fn(),warn:vi.fn(),error:vi.fn()}});
  vi.stubGlobal("foundry",{utils:{randomID:()=>id(serial++),escapeHTML:v=>v},documents:{ChatMessage:{create}},
    dice:{Roll:class{async evaluate(){return {total:rolls.shift()??10}}}},applications:{api:{DialogV2:{confirm,input:async()=>({choice:"lose"})}}}});
  const start=()=>{game.combat=c;game.combats=[c]};
  const choice={ids:actors.map(a=>a.id),care:true,watch:"A / B"};
  return {gm,pc,actors,a:actors[0],b:actors[1],rolls,create,c,turns,start,choice,confirm,pack};
}
const adjust=(target,amount,drain=false)=>({kind:"adjust",target,amount,drain,dc:17});
const affliction=(unit="day")=>({kind:"afflict",entry:{kind:"disease",name:"Fever",interval:1,unit,onset:1,save:"fort",dc:15,cures:2,target:"str",amount:2}});
const clock={now:100,combat:"fight",round:2,turn:"2:0"};
const opts={max:35,canStabilize:true,canBleed:true,ward:false};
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
  a.system.hp.value=34;a.system.nonlethal=12;a.system.survival.bleed=3;
  await treat(view(a),adjust("hp",10));
  expect([a.system.hp.value,a.system.nonlethal,a.system.survival.bleed]).toEqual([35,2,0]);
});
it("handles zero, dying, Diehard, stable, death and nonlethal thresholds without changing the base build",()=>{
  const {a}=fixture(),v=snapshot(a),life=()=>state(v,12,5,false);
  v.hp=0;expect(life()).toBe("disabled");v.hp=-1;expect(life()).toBe("dying");
  expect(state(v,12,5,true)).toBe("diehard");v.survival.stable=true;expect(life()).toBe("stable");
  v.hp=-12;expect(life()).toBe("dead");v.hp=6;v.nonlethal=6;expect(life()).toBe("disabled");
  v.nonlethal++;expect(life()).toBe("unconscious");v.negativeLevels.temp=5;expect(life()).toBe("dead");
  v.abilityDamage.str=3;v.abilityDrain.str=2;recover(v,7);
  expect([v.abilityDamage.str,v.abilityDrain.str,v.nonlethal]).toEqual([2,2,0]);
});
it("commits bleed, healing and stabilization as private reversible combat changes",async()=>{
  const {a,c,start,rolls,turns}=fixture();start();
  a.system.hp.value=-2;a.system.survival.bleed=2;a.system.nonlethal=6;
  expect(statuses(c,turns[0].id).has("unconscious")).toBe(true);
  expect(canSpend(activeTurn(),"standard")).toBe(false);
  await treat(view(a),{kind:"bleed"});expect(a.system.hp.value).toBe(-4);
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
it("loses just the cast on failed concentration, with ordinary combat reversal for the slot and action",async()=>{
  const {c,rolls,spent}=spellFixture("shield",{focusMode:"defensive",focusMod:2},{choice:"lose"});
  rolls.push(1);
  await castMenu(activeTurn());
  const [event]=events(c);
  expect(event.private).toBe(true);expect(event.magic.grants).toEqual([]);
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
  expect(a.system).toMatchObject({hp:{value:19},nonlethal:0,abilityDamage:{dex:1},timed:{entries:[]},
    extensions:{pools:{daily:{spent:0},other:{spent:1}}},spellSlots:{"wizard-1":{spent:[]}}});
  expect(a.getFlag(scope,"classUsage")).toBeUndefined();expect(()=>campPlan(choice)).toThrow("Blocked");
  await undoCamp();expect(game.time.worldTime).toBe(100);expect([a.system,b.system]).toEqual(before);
  expect(a.getFlag(scope,"classUsage")).toEqual({daily:[{day:null}]});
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
