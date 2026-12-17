import { afterEach, expect, it, vi } from "vitest";
import {
  decodeBarDrag, defaultBars, editableCell, moveSlot, newBar, ownsSlot, pinDragType,
  portableBars, putSlot, readBars, slotAt, validBars
} from "../src/hud/bars-state";
import { clampBar, snapBar } from "../src/hud/gestures";

const mocks=vi.hoisted(()=>({actors:new Map(),pinnedTile:vi.fn(),spellPins:vi.fn()}));
vi.mock("../src/hud/actions",()=>({
  barActor:uuid=>mocks.actors.get(uuid),barSpellPins:mocks.spellPins,barAttackPins:()=>[],pinnedTile:mocks.pinnedTile
}));
vi.mock("../src/hud/turn",()=>({hudItem:doc=>doc.visible && doc.testUserPermission()}));
vi.mock("../src/content/view",()=>({itemView:doc=>({name:doc.name,description:"Item reference"})}));
vi.mock("../src/rules/technique",()=>({deviceOnly:()=>false,technique:{safeParse:data=>({success:!!data})}}));

afterEach(()=>{
  vi.unstubAllGlobals();
  vi.clearAllMocks();
  mocks.actors.clear();
});

const world="world-a",user="user-a",actor="Actor.Actor0123456789A",macro="Macro.Macro0123456789A";
const item=`${actor}.Item.Item0123456789AB`;
const attack={kind:"attack",actor,scheme:"Sword0123456789A",full:false};
const cell=(id,row,column)=>({id,row,column});
const binding=ref=>({world,user,ref});

it("exports only layouts, including independent scales and zero coordinates, without touching the exact local snapshot",()=>{
  const state=defaultBars();
  Object.assign(state.bars[0],{x:0,y:0,scale:.75});
  state.bars.push({...newBar(2),scale:1.5,locked:true,enabled:false});
  putSlot(state.bars[0],cell(1,0,0),binding(attack));
  putSlot(state.bars[0],cell(1,0,1),binding({kind:"item",uuid:item}));
  putSlot(state.bars[1],cell(2,0,0),binding({kind:"macro",uuid:macro}));
  const before=JSON.stringify(state);
  const value=portableBars(state);
  expect(validBars(state,true)).toBe(true);
  expect(validBars(state,false)).toBe(false);
  expect(validBars(value,false)).toBe(true);
  expect(validBars(value,true)).toBe(true);
  expect(value.bars).toEqual([
    {...newBar(1),x:0,y:0,scale:.75},
    {...newBar(2),scale:1.5,locked:true,enabled:false}
  ]);
  expect(JSON.stringify(value)).not.toMatch(/Actor\.|Item\.|Macro\.|world-a|user-a|slots/);
  expect(JSON.stringify(state)).toBe(before);
  expect(readBars(JSON.parse(before))).toEqual(state);
  for (const extra of [{slots:[]},{name:actor},{scale:Infinity},{x:-1}])
    expect(validBars({...value,bars:[{...value.bars[0],...extra}]},false)).toBe(false);
  expect(validBars({...value,bars:[value.bars[0],value.bars[0]]},false)).toBe(false);
});

it("retains grid coordinates when shrinking, and swaps only live slots between enabled, unlocked bars",()=>{
  const state=defaultBars(),one=state.bars[0],two={...newBar(2),rows:2};
  state.bars.push(two);
  const from=cell(1,0,4),to=cell(2,1,1);
  putSlot(one,from,binding(attack));
  putSlot(two,to,binding({kind:"macro",uuid:macro}));
  const initial=slotAt(one,from);
  expect(ownsSlot(initial,"world-b",user)).toBe(false);
  expect(ownsSlot(initial,world,"user-b")).toBe(false);
  one.columns=2;
  expect(editableCell(state,from)).toBeUndefined();
  expect(slotAt(one,from)).toEqual(initial);
  expect(validBars(state,true)).toBe(true);
  one.columns=6;
  two.locked=true;
  expect(moveSlot(state,from,to,initial,world,user)).toBe(false);
  two.locked=false;two.enabled=false;
  expect(moveSlot(state,from,to,initial,world,user)).toBe(false);
  two.enabled=true;state.locked=true;
  expect(moveSlot(state,from,to,initial,world,user)).toBe(false);
  state.locked=false;
  expect(moveSlot(state,from,to,initial,"world-b",user)).toBe(false);
  expect(moveSlot(state,from,to,{...initial,ref:{...attack,full:true}},world,user)).toBe(false);
  expect(moveSlot(state,from,to,initial,world,user)).toBe(true);
  expect(slotAt(one,from).ref).toEqual({kind:"macro",uuid:macro});
  expect(slotAt(two,to).ref).toEqual(attack);
});

it("snaps to viewport edges and nearby neighboring bars without mistaking zero for unset",()=>{
  const screen={width:400,height:300},size={width:80,height:40};
  expect(snapBar({...size,x:5,y:253},screen,[])).toEqual({x:0,y:260});
  const neighbor={x:125,y:110,width:90,height:50};
  expect(snapBar({...size,x:50,y:118},screen,[neighbor])).toEqual({x:45,y:118});
  expect(snapBar({...size,x:50,y:20},screen,[neighbor])).toEqual({x:50,y:20});
  expect(snapBar({...size,x:140,y:165},screen,[neighbor])).toEqual({x:140,y:160});
  expect(clampBar({...size,x:240,y:160},{width:190,height:120})).toEqual({x:110,y:80});
  expect(clampBar({...size,x:10,y:15},{width:34,height:30})).toEqual({x:0,y:0});
  expect(clampBar({...size,x:0,y:0},screen)).toEqual({x:0,y:0});
});

it("reads native UUID drags, never serialized document data or another world's pinned action",()=>{
  const decode=(payload,w=world,u=user)=>decodeBarDrag(JSON.stringify(payload),w,u);
  expect(decode({type:"Macro",uuid:macro,command:"not executable drag data"})).toEqual({kind:"macro",uuid:macro});
  expect(decode({type:"Item",uuid:item})).toEqual({kind:"item",uuid:item});
  expect(decode({type:"Item",uuid:"Compendium.pf1-reborn.spells.Item.Item0123456789AB"}))
    .toEqual({kind:"item",uuid:"Compendium.pf1-reborn.spells.Item.Item0123456789AB"});
  const payload={type:pinDragType,world,user,ref:attack};
  expect(decode(payload)).toEqual(attack);
  expect(decode(payload,"world-b")).toBeUndefined();
  expect(decode(payload,world,"user-b")).toBeUndefined();
  expect(decode({...payload,ref:{...attack,run:"not data"}})).toBeUndefined();
  expect(decode({type:"Macro",uuid:item})).toBeUndefined();
  expect(decode({type:"Item",uuid:`${item}.ActiveEffect.Effect0123456789`})).toBeUndefined();
  expect(decodeBarDrag("PF1 HUD",world,user)).toBeUndefined();
});

it("does not execute a macro after permission changes or when its live document was replaced",async()=>{
  const {resolveBarReference}=await import("../src/hud/bars-actions");
  const id=macro.split(".")[1],execute=vi.fn();
  const doc={documentName:"Macro",uuid:macro,id,name:"Local Macro",visible:true,canExecute:true,execute};
  const macros=new Map([[id,doc]]);
  vi.stubGlobal("game",{macros});
  const ref={kind:"macro",uuid:macro};
  const ready=await resolveBarReference(ref);
  await ready.tile.run();
  doc.canExecute=false;
  await ready.tile.run();
  expect(await resolveBarReference(ref)).toBeUndefined();
  doc.canExecute=true;
  macros.set(id,{...doc});
  await ready.tile.run();
  expect(execute).toHaveBeenCalledOnce();
});

it("requires a unique spellbook on native drop and rejects a replaced or unidentified embedded item",async()=>{
  const {resolveBarReference}=await import("../src/hud/bars-actions");
  const id=item.split(".").at(-1),owner={uuid:actor,items:new Map()};
  const doc={documentName:"Item",uuid:item,id,type:"spell",parent:owner,visible:true,
    testUserPermission:()=>true,system:{contentId:"magic-missile",identified:true}};
  owner.items.set(id,doc);mocks.actors.set(actor,owner);
  const spell={kind:"spell",actor,circle:"wizard-1",spell:"magic-missile"};
  const native={kind:"item",uuid:item},run=vi.fn();
  mocks.pinnedTile.mockReturnValue({name:"Magic Missile",run});
  mocks.spellPins.mockReturnValue([{ref:spell},{ref:{...spell,circle:"sorcerer-1"}}]);
  expect(await resolveBarReference(native,true)).toBeUndefined();
  mocks.spellPins.mockReturnValue([{ref:spell}]);
  const resolved=await resolveBarReference(native,true);
  expect(resolved.ref).toEqual({...spell,item});
  await resolved.tile.run();
  doc.system.identified=false;
  await resolved.tile.run();
  expect(await resolveBarReference(resolved.ref)).toBeUndefined();
  doc.system.identified=true;
  doc.system.contentId="shield";
  expect(await resolveBarReference(resolved.ref)).toBeUndefined();
  await resolved.tile.run();
  doc.system.contentId="magic-missile";
  owner.items.delete(id);
  await resolved.tile.run();
  expect(run).toHaveBeenCalledOnce();
});

it("registers the client Object setting once and persists lock/reset without changing other settings",async()=>{
  const {initBars,resetBars,toggleBarsLock}=await import("../src/hud/bars");
  let value;
  const settings={register:vi.fn((_,k,config)=>{value=config.default;}),get:vi.fn(()=>value),
    set:vi.fn(async(_,k,next)=>{value=next;})};
  const game={settings,ready:false,world:{id:world},user:{id:user}};
  vi.stubGlobal("game",game);
  vi.stubGlobal("Hooks",{on:vi.fn()});
  vi.stubGlobal("window",new EventTarget());
  vi.stubGlobal("document",new EventTarget());
  initBars();initBars();
  expect(settings.register).toHaveBeenCalledOnce();
  expect(settings.register).toHaveBeenCalledWith("pf1-reborn","actionBars",expect.objectContaining({scope:"client",type:Object}));
  value.bars[0].scale=1.5;
  putSlot(value.bars[0],cell(1,0,0),binding(attack));
  game.ready=true;
  await toggleBarsLock();
  expect(value.locked).toBe(true);
  expect(value.bars[0].scale).toBe(1.5);
  expect(value.bars[0].slots[0].ref).toEqual(attack);
  await resetBars();
  expect(value).toEqual(defaultBars());
  expect(settings.set.mock.calls.map(args=>args.slice(0,2))).toEqual([["pf1-reborn","actionBars"],["pf1-reborn","actionBars"]]);
});

it.each(["reset","other cell","import","same cell ABA"])("settles a slow compendium drop against the latest layout: %s",async branch=>{
  vi.resetModules();
  let value=defaultBars(),onChange,finish;
  const uuid="Compendium.world.test.Macro.Macro0123456789A";
  const pack={collection:"world.test",documentName:"Macro",visible:true,testUserPermission:()=>true};
  const elems=[];
  const createElement=()=>{
    const el=Object.assign(new EventTarget(),{style:{setProperty(){}},dataset:{},isConnected:true,
      append(){},replaceChildren(){},setAttribute(){},remove(){this.isConnected=false},
      getBoundingClientRect:()=>({left:0,top:0,width:250,height:75}),ownerDocument:document});
    elems.push(el);return el;
  };
  vi.stubGlobal("document",Object.assign(new EventTarget(),{createElement}));
  document.body=createElement();
  vi.stubGlobal("window",Object.assign(new EventTarget(),{innerWidth:1000,innerHeight:700}));
  vi.stubGlobal("Hooks",{on:vi.fn()});
  vi.stubGlobal("foundry",{utils:{fromUuid:()=>new Promise(resolve=>{finish=resolve})}});
  const settings={register:(_,k,c)=>{onChange=c.onChange},get:()=>value,set:async(_,k,state)=>{value=state;onChange()}};
  vi.stubGlobal("game",{ready:true,i18n:{lang:"en"},world:{id:world},user:{id:user},settings,packs:new Map([["world.test",pack]])});
  const {initBars,resetBars}=await import("../src/hud/bars");
  initBars();
  const cells=elems.filter(e=>e.className==="pf1-ab-cell");
  const drop=cell=>cell.dispatchEvent(Object.assign(new Event("drop"),{dataTransfer:{getData:()=>JSON.stringify({type:"Macro",uuid})}}));
  const resolved={documentName:"Macro",uuid,visible:true,canExecute:true,execute:vi.fn(),name:"Late"};
  drop(cells[0]);
  expect(finish).toBeTypeOf("function");
  const first=finish;
  if(branch==="reset")await resetBars();
  if(branch==="import")await settings.set("pf1-reborn","actionBars",defaultBars());
  if(branch==="other cell"){
    drop(cells[1]);finish(resolved);await new Promise(resolve=>setImmediate(resolve));
    cells[0].isConnected=false;
  }
  if(branch==="same cell ABA"){
    drop(cells[0]);finish(resolved);await new Promise(resolve=>setImmediate(resolve));
    expect(value.bars[0].slots).toHaveLength(1);
    elems.find(e=>e.className==="pf1-ab-clear").dispatchEvent(new Event("click"));
    await new Promise(resolve=>setImmediate(resolve));
    expect(value).toEqual(defaultBars());
  }
  first(resolved);
  await new Promise(resolve=>setImmediate(resolve));
  if(branch==="other cell")expect(value.bars[0].slots.map(s=>s.column)).toEqual([0,1]);
  else expect(value).toEqual(defaultBars());
});
