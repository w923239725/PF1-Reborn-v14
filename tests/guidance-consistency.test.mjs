import { afterEach, expect, it, vi } from "vitest";
import { character } from "../src/character/actor";
import { callParty } from "../src/depth/party";
import { initialSurvival, zeros } from "../src/depth/rules";
import { modifiers, readOnlyModifiers, treat, view, undoDepth } from "../src/depth/service";
import { events } from "../src/lab/battle-state";
import { careChange, commit, reverse } from "../src/lab/battle-ledger";
import { start } from "../src/lab/battle";
import { activeTurn } from "../src/lab/turn";
import { snapshot } from "../src/depth/rules";
import { defaultLoadout } from "../src/rules/loadout";
import { liveGrants, pool } from "../src/spells/effects";
import * as chronicle from "../src/chronicle/service";
import { select } from "../src/chronicle/export";

const scope="pf1-reborn",id=n=>String(n).padStart(16,"0");
afterEach(()=>vi.unstubAllGlobals());

function fixture() {
  let serial=100;
  const gm={id:id(1),isGM:true,active:true,role:4},player={id:id(2),isGM:false,active:true,role:1};
  const doc=()=>({flags:{[scope]:{}},getFlag(ns,key){
    return key.split(".").reduce((v,k)=>v?.[k],this.flags[ns]);
  },async update(patch) {
    for (const [path,value] of Object.entries(patch)) {
      const keys=path.split("."),key=keys.pop().replace(/^==/,"");
      const parent=keys.reduce((v,k)=>v[k]??={},this);
      parent[key]=structuredClone(value);
    }
    return this;
  }});
  const a={...doc(),id:id(3),uuid:`Actor.${id(3)}`,name:"Scout",type:"character",isOwner:true,isToken:false,hasPlayerOwner:true,
    items:[],prototypeToken:{hidden:false},ownership:{default:2},testUserPermission:()=>true,
    toObject(){return {system:structuredClone(this.system)}},
    system:{build:{version:1,race:"human",flexible:"int",scores:{str:14,dex:14,con:12,int:16,wis:12,cha:12},
      steps:Array.from({length:5},()=>({job:"wizard",die:6,ranks:{perception:1},feats:[],choice:"",variants:[]}))},
      abilityDamage:{...zeros},abilityDrain:{...zeros},nonlethal:0,negativeLevels:{temp:0,permanent:0},
      survival:structuredClone(initialSurvival),venue:"none",hp:{value:9,max:35,temp:0},ac:12,initiative:2,
      battle:{fort:2,ref:3,will:5,level:5},magic:{bow:false},loadout:structuredClone(defaultLoadout),
      wallet:{gp:0,cp:0,sp:0,pp:0},spellSlots:{},timed:{entries:[]}}};
  const actors=[a];actors.get=k=>actors.find(x=>x.id===k);
  const scene={id:id(4),tokens:[],walls:new Map(),regions:new Map(),levels:{size:1},
    grid:{size:100,type:1,distance:5,units:"ft"}};
  const p={id:id(5),actor:a,token:{id:id(6),name:"Visible Scout",actor:a,actorLink:true,parent:scene,
    x:0,y:0,width:1,height:1,elevation:0,level:"base",object:{isVisible:true}}};
  scene.tokens=[p.token];
  const c={...doc(),id:id(7),round:2,turn:0,turns:[p],combatant:p,started:true,active:true,scene};
  const clock={round:2,turn:0,anchor:p.id},cast=id(8);
  const log=[{id:cast,kind:"cast",phase:"done",source:p.id,targets:[p.id],clock,magic:{grants:[
    {spell:"guidance",caster:p.id,subject:p.id,rounds:10,bonuses:[{stat:"guidance",type:"competence",value:1,source:"guidance"}]},
    {spell:"lasting",caster:p.id,subject:p.id,rounds:null,bonuses:[
      {stat:"save",type:"resistance",value:2,source:"lasting"},{stat:"perception",type:"insight",value:2,source:"lasting"}]}
  ]}}];
  c.flags[scope]={turnTracker:"running",events:log};
  const book=doc();book.flags[scope].economyV1=[];
  const pack={documentName:"JournalEntry",metadata:{packageType:"world"},locked:false,
    ownership:{PLAYER:"NONE",TRUSTED:"NONE",ASSISTANT:"NONE"},testUserPermission:u=>u.isGM,
    getDocument:async()=>book};
  const create=vi.fn(async m=>m),confirm=vi.fn(async()=>true),roll=vi.fn(async()=>({total:10}));
  vi.stubGlobal("CONST",{USER_ROLES:{GAMEMASTER:4},GRID_TYPES:{SQUARE:1}});
  vi.stubGlobal("game",{ready:true,user:gm,users:new Map([[gm.id,gm],[player.id,player]]),actors,combat:c,combats:[c],
    scenes:{active:scene},socket:{connected:true},packs:new Map([["world.rebornledger",pack]]),
    settings:{get:(_,key)=>({labGM:gm.id,messageMode:"public"})[key]},time:{worldTime:100},
    i18n:{lang:"en",localize:key=>key}});
  vi.stubGlobal("foundry",{utils:{randomID:()=>id(serial++),escapeHTML:v=>v},documents:{ChatMessage:{create}},
    dice:{Roll:class {evaluate(){return roll()}}},applications:{api:{DialogV2:{confirm}}}});
  vi.stubGlobal("ui",{notifications:{info:vi.fn(),warn:vi.fn()}});
  return {a,c,p,clock,log,cast,player,create,confirm,roll};
}

it("omits Guidance from a blind party save and public party skill without writing or leaking the omission",async()=>{
  const {a,c,p,create,log}=fixture(),onOmitted=vi.fn(),ids=[a.id];
  delete c.flags[scope].turnTracker;
  const before=structuredClone(log);
  a.system.secret=true;
  expect(modifiers(a).save("fort")).toBe(5);
  const blind=await callParty(ids,"fort",15,true,onOmitted);
  expect(blind).toContain("Scout · 14 ✗");
  expect(blind).not.toMatch(/guidance|individually/i);
  expect(onOmitted).toHaveBeenCalledOnce();
  expect(create).not.toHaveBeenCalled();

  a.system.secret=false;
  onOmitted.mockClear();
  const base=character(a).ranks.find(s=>s.id==="perception").total;
  const skill=await callParty(ids,"perception",base+13,false,onOmitted);
  expect(skill).toContain(`Visible Scout · ${base+12} ✗`);
  expect(onOmitted).toHaveBeenCalledOnce();
  expect(create).toHaveBeenCalledExactlyOnceWith(expect.objectContaining({whisper:[],
    content:expect.stringContaining(`Visible Scout · ${base+12} ✗`)}));
  expect(JSON.stringify(create.mock.calls)).not.toMatch(/guidance|individually|omittedOneShot/i);
  expect(c.getFlag(scope,"events")).toEqual(before);
  expect(pool(liveGrants(c,p.id),"guidance")?.amount).toBe(1);
});

it("does not report spent Guidance or expose the omission channel to a player",async()=>{
  const {a,c,p,clock,log,cast,player,roll}=fixture(),onOmitted=vi.fn();
  log.push({id:id(9),kind:"check",phase:"done",source:p.id,targets:[],clock,
    uses:[{key:`${cast}:${p.id}`,stat:"guidance",amount:1}]});
  expect(readOnlyModifiers(a).omittedOneShot).toBe(false);
  expect(await callParty([a.id],"fort",15,true,onOmitted)).toContain("14 ✗");
  expect(onOmitted).not.toHaveBeenCalled();
  game.user=player;
  expect(()=>readOnlyModifiers(a)).toThrow("Unavailable");
  await expect(callParty([a.id],"fort",15,true,onOmitted)).rejects.toThrow("Unavailable");
  expect(onOmitted).not.toHaveBeenCalled();
  expect(roll).toHaveBeenCalledOnce();
  expect(pool(liveGrants(c,p.id),"guidance")).toBeUndefined();
});

it("spends Guidance once in blind calls and keeps the debit and totals off the public log",async()=>{
  const {a,c,p,create}=fixture();
  a.system.secret=true;
  expect(await callParty([a.id],"fort",15,true)).toContain("15 ✓");
  expect(pool(liveGrants(c,p.id),"guidance")).toBeUndefined();
  expect(await callParty([a.id],"fort",15,true)).toContain("14 ✗");
  expect(create).not.toHaveBeenCalled();
  expect(c.getFlag(scope,"events").at(-1)).toMatchObject({private:true,source:"",targets:[],summary:"GM"});
  expect(c.getFlag(scope,"events").at(-1).uses).toBeUndefined();
  await reverse(c,events(c).at(-1).id);
  expect(pool(liveGrants(c,p.id),"guidance").amount).toBe(1);
});
it.each(["save","negativeSave"])("treatment %s debits and restores Guidance with the save",async kind=>{
  const {a,c,p,create,confirm}=fixture();
  const idOfAffliction=id(10);
  if (kind==="save") {
    a.system.survival.afflictions=[{id:idOfAffliction,kind:"poison",name:"Poison",onset:0,unit:"minute",interval:1,
      save:"ref",dc:16,cures:1,target:"hp",amount:3,next:100,successes:0,combat:""}];
  } else {
    a.system.negativeLevels.temp=1;
    a.system.survival.saves=[{at:100,dc:15}];
  }
  await treat(view(a),kind==="save"?{kind,id:idOfAffliction}:{kind});
  expect(confirm).toHaveBeenCalledOnce();
  if (kind==="save") expect(a.system.hp.value).toBe(9);
  else expect(a.system.negativeLevels).toEqual({temp:0,permanent:0});
  const result=events(c).at(-1);
  expect(result.summary).toContain("Success");
  expect(result.summary).not.toMatch(/guidance|individually/i);
  expect(result.uses).toMatchObject([{stat:"guidance",amount:1}]);
  expect(pool(liveGrants(c,p.id),"guidance")).toBeUndefined();
  expect(c.getFlag(scope,"events").at(-1)).toMatchObject({private:true,summary:"GM",changes:[]});
  expect(create).not.toHaveBeenCalled();
  await reverse(c,result.id);
  expect(pool(liveGrants(c,p.id),"guidance")?.amount).toBe(1);
});

it("keeps the death of a visible NPC from a private GM treatment out of player exports",async()=>{
  const {a,c}=fixture(),rows=[];
  a.type="npc";a.hasPlayerOwner=false;
  Object.assign(c.scene,{active:true,navigation:true,testUserPermission:()=>true});
  vi.spyOn(chronicle,"recording").mockReturnValue(true);
  vi.spyOn(chronicle,"capture").mockImplementation((kind,source)=>rows.push(...source()));
  try {
    await treat(view(a),{kind:"adjust",target:"hp",amount:-23,drain:false,dc:10});
    expect(rows.some(r=>r.text==="Dead")).toBe(true);
    expect(select(rows,{},false)).toEqual([]);
  }finally{vi.restoreAllMocks()}
});
it("can resolve and undo the other participant's save when the current actor is defeated and tracking is off",async()=>{
  const {a,p,c,clock,confirm}=fixture();
  delete c.flags[scope].turnTracker;
  const fallen={...p,id:id(22),defeated:true,actor:null,token:null};
  clock.round=1;
  c.turns.unshift(fallen);c.combatant=fallen;
  expect(pool(liveGrants(c,p.id),"guidance").amount).toBe(1);
  a.system.negativeLevels.temp=1;a.system.survival.saves=[{at:100,dc:15}];
  await treat(view(a),{kind:"negativeSave"});
  expect(confirm.mock.calls[0][0].content).toMatch(/omits one-use/i);
  expect(a.system.negativeLevels).toEqual({temp:0,permanent:1});
  expect(pool(liveGrants(c,p.id),"guidance").amount).toBe(1);
  expect(activeTurn()).toBeNull();
  await undoDepth(a);expect(a.system.negativeLevels).toEqual({temp:1,permanent:0});
});
it("lets a GM cancel a read-only save at the omission warning before rolling",async()=>{
  const {a,c,confirm,roll}=fixture();
  delete c.flags[scope].turnTracker;
  a.system.negativeLevels.temp=1;
  a.system.survival.saves=[{at:100,dc:15}];
  confirm.mockResolvedValueOnce(false);
  await treat(view(a),{kind:"negativeSave"});
  expect(confirm.mock.calls[0][0].content).toMatch(/resolve the roll individually/i);
  expect(roll).not.toHaveBeenCalled();
  expect(c.getFlag(scope,"events")).toHaveLength(1);
  expect(a.system.negativeLevels).toEqual({temp:1,permanent:0});
});
it.each(["save","negativeSave"])("resolves %s after confirming omission with the tracker off and can undo",async kind=>{
  const {a,c,p,confirm,roll}=fixture();
  delete c.flags[scope].turnTracker;
  if(kind==="save")a.system.survival.afflictions=[{id:id(10),kind:"poison",name:"Poison",onset:0,unit:"round",interval:1,
    save:"ref",dc:16,cures:1,target:"hp",amount:3,next:2,successes:0,combat:c.id}];
  else {a.system.negativeLevels.temp=1;a.system.survival.saves=[{at:100,dc:15}]}
  const before=structuredClone(a.system);
  await treat(view(a),kind==="save"?{kind,id:id(10)}:{kind});
  expect(confirm.mock.calls[0][0].content).toMatch(/omits one-use/i);
  expect(roll).toHaveBeenCalledOnce();expect(pool(liveGrants(c,p.id),"guidance").amount).toBe(1);
  if(kind==="save")expect(a.system.hp.value).toBe(6);
  else expect(a.system.negativeLevels.permanent).toBe(1);
  await undoDepth(a);expect(a.system).toEqual(before);
  expect(c.getFlag(scope,"turnTracker")).toBeUndefined();
});
it("allows the GM's hidden disabled combatant to spend a standard action privately and undo",async()=>{
  const {a,c,p,player}=fixture();
  a.system.hp.value=0;p.token.hidden=true;p.hidden=true;
  foundry.documents.Combat=class {};
  const {declare}=await import("../src/lab/combat");
  const {activeTurn}=await import("../src/lab/turn");
  await declare(activeTurn(),"standard");
  expect(a.system.hp.value).toBe(-1);
  expect(c.getFlag(scope,"events").at(-1)).toMatchObject({private:true,targets:[],source:"",changes:[]});
  await reverse(c,events(c).at(-1).id);
  expect(a.system.hp.value).toBe(0);
  game.user=player;expect(activeTurn()).toBeNull();
});

it("restores the exact sparse non-HP token overrides after a cleansing spell",async()=>{
  const {a,c,p}=fixture(),t=p.token;
  a.isToken=true;a.hasPlayerOwner=false;a.token=t;t.actorLink=false;
  t.parent.tokens.get=k=>k===t.id?t:undefined;
  a.system.abilityDamage.str=3;a.system.abilityDamage.dex=2;a.system.survival.bleed=1;
  a.system.timed.entries=[{id:id(74),kind:"condition",key:"blind",level:1,end:200}];
  t.baseActor={...a,system:structuredClone(a.system)};t.baseActor.system.abilityDamage.dex=0;
  const raw={system:{abilityDamage:{dex:2}}},prior=structuredClone(raw.system);
  t.delta={toObject:()=>structuredClone(raw)};t.toObject=()=>({delta:t.delta.toObject()});
  t.update=async patch=>{
    for(const [path,v] of Object.entries(patch)){
      const key=path.slice(6);
      if(!key.startsWith("system.")){await a.update({[key]:v});continue}
      const parts=key.split(".").slice(1),field=parts.pop();
      const parent=parts.reduce((o,k)=>o[k]??={},raw.system);
      if(field.startsWith("-="))delete parent[field.slice(2)];
      else parent[field.replace(/^==/,"")]=structuredClone(v);
    }
    a.system=structuredClone(t.baseActor.system);
    for(const [key,v] of Object.entries(raw.system))a.system[key]=typeof v==="object"?{...a.system[key],...v}:v;
    return t;
  };
  const turn=activeTurn(),e=start(turn,p,[p],"ruling"),v=snapshot(a);
  v.abilityDamage={...zeros};v.survival.bleed=0;
  const d=careChange(p,v);d.timers={before:a.system.timed.entries,after:[]};e.changes=[d];
  await commit(turn,e);expect(a.system.timed.entries).toEqual([]);
  await reverse(c,e.id);
  expect(raw.system).toEqual(prior);
});
it("seals a non-combat death and requires explicit revival after the cause is gone",async()=>{
  const {a,confirm,roll}=fixture();
  game.combat=undefined;game.combats=[];
  await expect(treat(view(a),{kind:"revive"})).rejects.toThrow("Blocked");
  expect(confirm).not.toHaveBeenCalled();
  await treat(view(a),{kind:"adjust",target:"hp",amount:-22,drain:false,dc:10});
  expect(a.system.hp.value).toBe(-13);
  expect(a.system.survival.dead).toBe(true);

  a.system.hp.value=9;
  a.system.abilityDamage.str=2;
  expect(view(a).dead).toBe(true);
  await treat(view(a),{kind:"revive"});
  expect(confirm.mock.calls.at(-1)[0].content).toMatch(/underlying cause remains/i);
  expect(a.system.survival.dead).toBeUndefined();
  expect(view(a).dead).toBe(false);
  expect(a.system).toMatchObject({hp:{value:9},abilityDamage:{str:2}});
  expect(roll).not.toHaveBeenCalled();
});
