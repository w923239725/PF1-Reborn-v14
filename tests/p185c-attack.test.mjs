import { afterEach, expect, it, vi } from "vitest";
import { defaultLoadout } from "../src/rules/loadout";
import { addAttack } from "../src/sheet/attack-create";
import { ammoType, ammunition, initAttackAmmo, remainingStock, weaponStock } from "../src/sheet/attack-ammo";
import { confirmAttack, testModifiers } from "../src/sheet/attack-confirm";
import * as ledger from "../src/economy/ledger";
import * as cards from "../src/lab/card-record";
import * as battle from "../src/lab/battle-state";
import { writerEpoch } from "../src/lab/authority";
import { useScheme } from "../src/lab/actions";
import * as effects from "../src/spells/effects";
import * as turn from "../src/lab/turn";
import * as battleCommands from "../src/lab/battle";
import { volley } from "../src/lab/volley";
import * as intents from "../src/lab/intents";
import * as requests from "../src/ux/requests";
import * as picker from "../src/picker";

afterEach(()=>{vi.useRealTimers();vi.restoreAllMocks();vi.unstubAllGlobals();});

function setup(isGM=true) {
  const user={id:isGM?"gm":"player",role:isGM?4:1,active:true,isGM,targets:new Set()};
  const items=new Map();
  items[Symbol.iterator]=items.values;
  const system={loadout:structuredClone(defaultLoadout),build:{race:"human"},battle:{strikes:2}};
  const actor={id:"Actor00000000001",uuid:"Actor.Actor00000000001",name:"Rin",type:"character",items,system,
    isOwner:true,visible:true,toObject:()=>({system}),testUserPermission:()=>true,
    update:vi.fn(async patch=>{system.loadout=structuredClone(patch["system.loadout"]);return actor;})};
  vi.stubGlobal("game",{user,users:new Map([[user.id,user]]),actors:new Map([[actor.id,actor]]),combats:[],scenes:[],packs:new Map(),
    socket:{connected:true},i18n:{lang:"en",localize:key=>key},settings:{get:(_,key)=>key==="labGM"?"gm":undefined}});
  vi.stubGlobal("CONST",{USER_ROLES:{GAMEMASTER:4}});
  vi.stubGlobal("foundry",{utils:{randomID:()=>"Attack0000000001"}});
  vi.spyOn(ledger,"ensureSettled").mockResolvedValue(undefined);
  function gear(id,fields) {
    const item={id,type:"gear",name:"Test "+id,visible:true,isOwner:true,parent:actor,testUserPermission:()=>true,toObject:()=>({system:item.system}),
      getFlag:()=>undefined,system:{kind:"gear",quantity:1,carried:true,...fields}};
    items.set(id,item);
    return item;
  }
  const weapon=gear("Weapon0000000001",{equipped:true,details:{category:"weapon",count:2,faces:6,flat:1,threshold:19,
    multiplier:3,grip:"bow",physical:"piercing",range:80,material:"cold iron",enhancement:2,masterwork:true,ammo:"arrow"}});
  return {actor,system,user,items,gear,weapon};
}

it("generates a linked equipped weapon without double-counting masterwork or freezing the BAB routine",async()=>{
  const {actor,weapon,system}=setup();
  await addAttack(actor,weapon);
  expect(system.loadout.active).toBe(weapon.id);
  expect(system.loadout.profiles).toEqual([expect.objectContaining({id:weapon.id,ability:"dex",style:"bow",bonus:0,
    count:2,faces:6,flat:1,enhancement:2,threshold:19,multiplier:3,tags:["coldIron"],range:80,type:"piercing"})]);
  expect(system.loadout.profiles[0].routine).toBeUndefined();
  await expect(addAttack(actor,weapon)).rejects.toThrow();
  expect(actor.update).toHaveBeenCalledOnce();
});

it("sends only the weapon ID and revision for PC approval and rejects a stale picker",async()=>{
  const {actor,weapon}=setup(false);
  const send=vi.spyOn(requests,"sendRequest").mockResolvedValue(undefined);
  await addAttack(actor,weapon);
  expect(send.mock.calls[0][1]).toEqual({actor:actor.id,revision:expect.any(String),choice:{kind:"weapon",item:weapon.id}});
  vi.spyOn(picker,"pick").mockImplementationOnce(async()=>{weapon.system.equipped=false;return {id:weapon.id};});
  await expect(addAttack(actor)).rejects.toThrow("Conflict");
  await expect(addAttack(actor,weapon)).rejects.toThrow();
  expect(send).toHaveBeenCalledOnce();
  expect(actor.update).not.toHaveBeenCalled();
});

it("sizes a secondary natural attack at the original size, without adding manufactured iteratives",async()=>{
  const {actor,system}=setup();
  system.stature={base:"small",shape:"tall"};
  vi.spyOn(picker,"pick").mockResolvedValue({id:"tail"});
  await addAttack(actor);
  expect(system.loadout.profiles[0]).toMatchObject({style:"secondary",count:1,faces:4,bonus:-5,strengthDamage:true});
});

it("matches compatible carried ammunition only and consumes individual arrows across the open pack",async()=>{
  const {actor,user,gear,items,weapon,system}=setup();
  const arrows=gear("Arrows0000000001",{contentId:"weapon-arrows",quantity:2,details:{category:"loot",charges:1,maximum:20}});
  gear("Bolts00000000001",{contentId:"weapon-crossbow-bolts"});
  gear("Arrows0000000002",{contentId:"weapon-arrows",reserved:"job"});
  gear("Arrows0000000003",{contentId:"weapon-arrows",identified:false});
  gear("Arrows0000000004",{contentId:"weapon-arrows",carried:false});
  await addAttack(actor,weapon);
  const stock=weaponStock(actor,system.loadout.profiles[0],ammunition(actor,[...items],user),user);
  expect(stock.rows.map(r=>r.id)).toEqual([arrows.id]);
  expect(stock.selected.total).toBe(21);
  expect(ammoType(weapon,{ammo:"箭矢"})).toBe(stock.kind);
  expect(remainingStock(21,20,3)).toEqual({quantity:1,open:18});
  expect(remainingStock(21,20,21).quantity).toBe(0);
  expect(()=>remainingStock(3,20,4)).toThrow();
  expect(()=>remainingStock(4,1,-1)).toThrow();
});

it("allows an empty-quiver quick test, but never writes inventory or treats test modifiers as combat facts",async()=>{
  const {actor,user,system,weapon}=setup();
  await addAttack(actor,weapon);
  const scheme=system.loadout.profiles[0],roll=vi.fn();
  const initial={style:"bow",total:9,name:"Bow",critical:"20/×3",damage:"1d6",automatic:true};
  const state={ctx:{actor,gm:true,viewer:user,mode:"free",roll,say:(_,en)=>en},canAct:true,verify:vi.fn(),mods:{list:[]},keys:[]};
  const stock=weaponStock(actor,scheme,[],user);
  const commit=vi.spyOn(ledger,"commitInTurn");
  const hits=[initial,{...initial,total:4}];
  await confirmAttack({state,initial,scheme,stock,hits:()=>hits},true,true);
  expect(roll.mock.calls.map(c=>c[1])).toEqual([9,4]);
  expect(commit).not.toHaveBeenCalled();
  const preview=testModifiers(hits,true,{rapid:true,haste:true,many:true},false);
  expect(preview.map(h=>h.total)).toEqual([8,8,3]);
  expect(hits.map(h=>h.total)).toEqual([9,4]);
});

it.each([false,true])("preflights linked ammo before forwarding a player shortcut (full: %s)",async full=>{
  const {actor,weapon,gear,user}=setup();
  await addAttack(actor,weapon);
  if(full)gear("Arrows0000000001",{contentId:"weapon-arrows",quantity:1,details:{category:"loot",maximum:20,charges:1}});
  user.isGM=false;
  const send=vi.spyOn(intents,"sendIntent").mockResolvedValue(undefined);
  await expect(useScheme(actor,weapon.id,full)).rejects.toThrow("Blocked");
  expect(send).not.toHaveBeenCalled();
});

it("checks the extra haste shot before opening a GM multi-target assignment",async()=>{
  const {actor,user,gear,weapon}=setup();
  await addAttack(actor,weapon);
  gear("Arrows0000000001",{contentId:"weapon-arrows",details:{category:"loot",charges:2,maximum:20}});
  const source={actor,id:"source",token:{actor,actorLink:true}};
  const targets=["t1","t2"].map(id=>({id,token:{name:id,id},actor:{uuid:id}}));
  const c=game.combat={combatant:source,turns:[source,...targets],getFlag:()=>undefined};
  user.targets=new Set(targets.map(t=>({isVisible:true,document:t.token})));
  vi.spyOn(turn,"activeTurn").mockReturnValue({actor,combat:c});
  vi.spyOn(battle,"member").mockReturnValue(source);
  vi.spyOn(battle,"participants").mockReturnValue(c.turns);
  vi.spyOn(battle,"disabled").mockReturnValue(false);
  vi.spyOn(battleCommands,"signature").mockReturnValue("before");
  vi.spyOn(effects,"bonuses").mockReturnValue([{stat:"extraAttack",value:1,type:"haste",source:"haste"}]);
  const input=vi.fn();
  foundry.applications={api:{DialogV2:{input}}};
  foundry.utils.escapeHTML=String;
  await expect(useScheme(actor,weapon.id,true)).rejects.toThrow("Blocked");
  expect(input).not.toHaveBeenCalled();
});

it("rechecks empty ammunition on the GM volley path before declaration or dice",async()=>{
  const {actor,weapon}=setup();
  await addAttack(actor,weapon);
  const source={actor,id:"archer",token:{actor,actorLink:true}};
  const c=game.combat={combatant:source,turns:[source],getFlag:()=>undefined};
  vi.spyOn(battle,"disabled").mockReturnValue(false);
  await expect(volley({combat:c},source,[{actor:{uuid:"other"}}],weapon.id,false)).rejects.toThrow("Blocked");
});

it("charges each applied GM card slice once, and reverses only its matching journal entry",async()=>{
  const {actor,user,gear,weapon}=setup();
  const ammo=gear("Arrows0000000001",{contentId:"weapon-arrows",quantity:1});
  await addAttack(actor,weapon);
  vi.useFakeTimers();
  const hook=vi.fn();
  vi.stubGlobal("Hooks",{on:hook});
  initAttackAmmo();
  const onUpdate=hook.mock.calls.find(([key])=>key==="updateCombat")[1];
  const c=game.combat={started:true,active:true,turns:[{id:"source",actor,token:{actor,actorLink:true}}],getFlag:()=>undefined};
  const e={source:"source",id:"Event00000000001",schemeId:weapon.id,kind:"series",private:true,
    phase:"applying",gm:user.id,card:{id:"message",first:0,count:2,total:3,itemId:ammo.id}};
  let log=[e];
  vi.spyOn(battle,"events").mockImplementation(()=>log);
  vi.spyOn(cards,"cachedRecord").mockReturnValue({nonce:"nonce",gm:user.id,epoch:writerEpoch(),original:[{},{},{}]});
  game.messages=new Map([["message",{author:user,isContentVisible:true,whisper:[user.id],getFlag:()=>"nonce"}]]);
  const debits=[];
  const write=vi.spyOn(ledger,"commitInTurn").mockImplementation(async(domain,id,build)=>{
    const draft=build([]);
    draft.validateStep(0);
    ammo.system=structuredClone(draft.steps[0].after.system);
    debits.push(ammo.system.details.charges);
  });
  const changed=()=>onUpdate(c,{"flags.pf1-reborn.events":[]});
  changed();
  await vi.advanceTimersByTimeAsync(200);
  expect(write).not.toHaveBeenCalled();
  log=[{...e,phase:"done"}];
  changed();changed();
  log=[...log,{...e,id:"Event00000000002",phase:"done",card:{...e.card,first:2,count:1}}];
  changed();
  await vi.advanceTimersByTimeAsync(350);
  expect(write).toHaveBeenCalledTimes(2);
  expect(debits).toEqual([18,17]);
  const [domain,request]=write.mock.calls[0];
  expect([domain,request]).toEqual(["depth",e.id]);
  const undo=vi.spyOn(ledger,"refundAmmoInTurn").mockResolvedValue(undefined);
  initAttackAmmo();
  log=log.map(row=>({...row,phase:"undone"}));
  hook.mock.calls.filter(([key])=>key==="updateCombat").at(-1)[1](c,{"flags.pf1-reborn.events":[]});
  await vi.advanceTimersByTimeAsync(350);
  expect(undo.mock.calls.map(([id])=>id)).toEqual(["Event00000000002",e.id]);
});
