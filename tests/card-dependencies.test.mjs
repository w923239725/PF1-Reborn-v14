import { afterEach, expect, it, vi } from "vitest";
import { disabled, tactics } from "../src/lab/battle-state";
import { compare, snapshot } from "../src/lab/card-snapshot";
import { activeHold } from "../src/lab/relations";
import { activeTurn } from "../src/lab/turn";
import { initialSurvival } from "../src/depth/rules";
import { attackScheme, defaultLoadout } from "../src/rules/loadout";

afterEach(()=>vi.unstubAllGlobals());

function fixture() {
  const scene={id:"arena",grid:{type:1,size:100,distance:5,units:"ft"},levels:{size:1},
    tokens:new Map(),walls:new Map(),regions:new Map()};
  const turns=[],log=[];
  function add(id,x,y,disposition) {
    const actor={id,uuid:`Actor.${id}`,type:"npc",items:[],system:{
      hp:{value:10,max:20,temp:0},nonlethal:0,survival:structuredClone(initialSurvival),
      battle:{threatens:true,reach:5,minimum:5,level:5,dc:15},
      spellSlots:{"cleric-1":{capacity:1,prepared:["cure-light-wounds"],spent:[]}}
    }};
    const token={id:`token-${id}`,name:id,actor,actorId:id,actorLink:true,parent:scene,
      x,y,disposition,width:1,height:1,elevation:0,level:"base"};
    const p={id,actor,token};
    scene.tokens.set(token.id,token);
    turns.push(p);
    return p;
  }
  const source=add("caster",0,0,1),a=add("A",100,0,-1),b=add("B",0,100,-1);
  const combat={id:"combat",round:2,turn:0,active:true,started:true,combatant:source,turns,
    getFlag:(_,key)=>key==="turnTracker"?"running":key==="events"?log:undefined};
  const time={worldTime:100};
  const settings={settlement:"chat",messageMode:"blind",labGM:"gm"};
  vi.stubGlobal("CONST",{GRID_TYPES:{SQUARE:1}});
  vi.stubGlobal("game",{combat,time,user:{id:"gm",isGM:true},scenes:{active:scene},
    settings:{get:(_,key)=>settings[key]},i18n:{lang:"en",localize:key=>key}});
  const stamp=targets=>snapshot(activeTurn(),{source:source.id,targets});
  return {source,a,b,combat,add,log,time,stamp};
}

it("H2 compares the A B A B strike allocation with the card's unique targets without altering hit order",()=>{
  const {a,b,stamp}=fixture();
  const hits=[a.id,b.id,a.id,b.id];
  const before=stamp(hits),card=stamp([a.id,b.id]);
  expect(compare(before,card)).toBe("ready");
  expect(hits).toEqual(["A","B","A","B"]);
  expect(compare(before,stamp([a.id]))).toBe("expired");
});

it("H3 notices when a third-party ally switches which target is flanked",()=>{
  const {source,a,b,combat,add,stamp}=fixture();
  const ally=add("ally",200,0,1);
  const flanks=()=>[a,b].map(target=>tactics(combat,source,target,50).flank);
  const subjects=[a.id,b.id];
  expect(flanks()).toEqual([true,false]);
  const before=stamp(subjects);
  Object.assign(ally.token,{x:0,y:200});
  expect(flanks()).toEqual([false,true]);
  expect(compare(before,stamp(subjects))).toBe("changed");
});

it("H3 notices when a flanking ally becomes unable to threaten without moving",()=>{
  const {source,a,combat,add,stamp}=fixture();
  const ally=add("ally",200,0,1);
  expect(tactics(combat,source,a,50).flank).toBe(true);
  const before=stamp([a.id]);
  ally.actor.system.nonlethal=11;
  expect(tactics(combat,source,a,50).flank).toBe(false);
  expect(compare(before,stamp([a.id]))).toBe("changed");
});

it("tracks melee flank support even when the live source has a bow selected",()=>{
  const {source,a,add,stamp,combat}=fixture();
  const ally=add("ally",200,0,1);
  const bow=attackScheme.parse({id:"B".repeat(16),name:"Bow",style:"bow",ability:"dex",bonus:0,count:1,faces:6,
    flat:0,threshold:20,multiplier:3,reach:5,minimum:5,range:80,type:"piercing",enhancement:0,tags:[],parts:[]});
  const melee={...bow,id:"M".repeat(16),style:"main",ability:"str",range:0};
  source.actor.system.loadout={...defaultLoadout,active:bow.id,profiles:[bow,melee]};
  const from={...source,actor:{...source.actor,system:{...source.actor.system,loadout:{...source.actor.system.loadout,active:melee.id}}}};
  expect(tactics(combat,source,a,50).flank).toBe(false);
  expect(tactics(combat,from,a,50).flank).toBe(true);
  const initial=stamp([a.id]);
  ally.token.x=500;
  expect(tactics(combat,from,a,50).flank).toBe(false);
  expect(compare(initial,stamp([a.id]))).toBe("changed");
});

it.each([
  ["wand charges",{product:{recipe:{kind:"wand"},charges:3}},i=>i.system.product.charges--],
  ["scroll count",{product:{recipe:{kind:"scroll"}},quantity:2},i=>i.system.quantity--],
  ["equipped gear",{equipped:true,carried:true,defense:1},i=>i.system.defense++],
  ["equipping",{equipped:false,carried:true,defense:1},i=>i.system.equipped=true],
  ["active loadout",{},(_,s)=>{s.loadout={active:"other"}}]
])("expires self-target casts when %s changes",(_name,system,change)=>{
  const {source,stamp}=fixture();
  const item={id:"gear",type:"gear",system};
  source.actor.items.push(item);
  const before=stamp([source.id]);
  change(item,source.actor.system);
  expect(compare(before,stamp([source.id]))).toBe("expired");
});
it("H3 detects a third-party grappler breaking a hold, not movement that preserves it",()=>{
  const {a,combat,add,log,stamp}=fixture();
  const grappler=add("grappler",200,0,-1);
  const hold={id:"hold",kind:"grapple",phase:"done",source:grappler.id,targets:[a.id],clock:{round:2,turn:0}};
  log.push(hold);
  expect(activeHold(combat,a.id)).toBe(hold);
  const before=stamp([a.id]);
  grappler.token.y=100;
  expect(activeHold(combat,a.id)).toBe(hold);
  expect(compare(before,stamp([a.id]))).toBe("ready");
  grappler.token.x=300;
  expect(activeHold(combat,a.id)).toBeUndefined();
  expect(compare(before,stamp([a.id]))).toBe("changed");
});

it.each(["source","target"])("H3 notices when a %s timer becomes due, not spectator changes",who=>{
  const {source,a,add,time,stamp}=fixture();
  const observer=add("observer",500,500,1);
  const timer={id:"abcdefghijklmnop",kind:"spell",key:"resistance",level:1,end:106};
  const relevant=who==="source"?source:a;
  relevant.actor.system.timed={entries:[timer]};
  observer.actor.system.timed={entries:[{...timer,end:102}]};
  const before=stamp([a.id]);
  observer.token.x++;
  observer.actor.items.push({id:"rope",name:"Rope",type:"gear",system:{quantity:1}});
  time.worldTime=105;
  expect(compare(before,stamp([a.id]))).toBe("ready");
  time.worldTime=106;
  const result=compare(before,stamp([a.id]));
  if (who==="target") expect(result).toBe("changed");
  else expect(result).not.toBe("ready");
});

it.each([
  ["position",({token})=>{token.x+=100}],
  ["an exhausted spell slot",({actor})=>{
    actor.system.spellSlots["cleric-1"].spent.push({id:"other-cast",spell:"cure-light-wounds"});
  }],
  ["caster level",({actor})=>{actor.system.battle.level++}],
  ["spell DC",({actor})=>{actor.system.battle.dc++}]
])("H3 expires a self-targeted card after a change to %s",(_field,mutate)=>{
  const {source,stamp}=fixture();
  const before=stamp([source.id]);
  mutate(source);
  expect(compare(before,stamp([source.id]))).toBe("expired");
});

it("H3 keeps ordinary self-healing HP changes refreshable but expires the card if the caster falls unconscious",()=>{
  const {source,combat,stamp}=fixture();
  const targets=[source.id],before=stamp(targets);
  source.actor.system.hp.value--;
  expect(disabled(combat,source)).toBe(false);
  const wounded=stamp(targets);
  expect(compare(before,wounded)).toBe("changed");
  source.actor.system.nonlethal=10;
  expect(disabled(combat,source)).toBe(true);
  expect(compare(wounded,stamp(targets))).toBe("expired");
});
