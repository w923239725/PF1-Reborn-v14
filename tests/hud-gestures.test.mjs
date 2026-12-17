import { afterEach, expect, it, vi } from "vitest";
import { moveTile, orderKey, readOrder, sortRows, spellRange, weaponRange, writeOrder } from "../src/hud/gestures";

const state=vi.hoisted(()=>({view:null,run:vi.fn()}));
vi.mock("../src/hud/turn",async original=>({...await original(),
  focus:()=>state.view,recheck:()=>state.view,badges:()=>[],economy:()=>[],controls:()=>[],dispatch:state.run}));
vi.mock("../src/hud/actions",async original=>({...await original(),tiles:()=>Array.from({length:5},(_,i)=>({
  key:`action-${i}`,name:`Action ${i}`,icon:"strike",hint:"Inspect",range:()=>weaponRange(10,10),
  run:()=>Promise.resolve()
}))}));
vi.mock("../src/lab/battle-state",async original=>({...await original(),disabled:()=>false}));
vi.mock("../src/lab/turn",async original=>({...await original(),canSpend:()=>true}));

afterEach(()=>{vi.useRealTimers();vi.unstubAllGlobals();});

function storage() {
  const data=new Map();
  vi.stubGlobal("localStorage",{
    getItem:key=>data.get(key),setItem:(key,value)=>data.set(key,value),removeItem:key=>data.delete(key)
  });
  return data;
}

it("keeps unavailable and other-circle keys, appends new keys, and resets only one local scope",()=>{
  const data=storage(),key=orderKey("world","user","actor","spells");
  const others=[["world2","user","actor","spells"],["world","user2","actor","spells"],
    ["world","user","actor2","spells"],["world","user","actor","attacks"]].map(args=>orderKey(...args));
  const stored=["other-circle","a","b","retired","c"];
  writeOrder(key,moveTile(["a","b","c","new"],stored,"a","c",true));
  for (const other of others) writeOrder(other,["unrelated"]);
  const named=(...keys)=>keys.map(key=>({key,name:"same translated name"}));
  expect(readOrder(key)).toEqual(["other-circle","b","c","retired","a","new"]);
  expect(sortRows(named("c","a","new","b","newer"),readOrder(key)).map(t=>t.key)).toEqual(["b","c","a","new","newer"]);
  writeOrder(key);
  expect([...data.keys()]).toEqual(others);
  data.set(key,'["a",3,"a","b"]');
  expect(readOrder(key)).toEqual(["a","b"]);
});

it("separates weapon minimum and first increment from confirmed and reference spell ranges",()=>{
  expect(weaponRange(5,5).rings).toEqual([{feet:5,kind:"melee"}]);
  expect(weaponRange(10,10).rings).toEqual([{feet:10,kind:"melee"},{feet:5,kind:"dead"}]);
  expect(weaponRange(0,0,110).rings).toEqual([{feet:110,kind:"increment"}]);
  expect(spellRange("burning-hands","",3).rings).toEqual([{feet:15,kind:"spell"}]);
  expect(spellRange("magic-missile","",7).rings).toEqual([{feet:170,kind:"medium"}]);
  expect(spellRange("feather-fall","Immediate action; close range; targets up to 20 ft apart.",7).rings)
    .toEqual([{feet:40,kind:"close"}]);
  expect(spellRange("unknown","20-ft radius, ranged touch or special conditions.",7)).toEqual({
    reference:true,rings:[{feet:40,kind:"close"},{feet:170,kind:"medium"},{feet:680,kind:"long"}]
  });
  expect(spellRange("unknown","3-round cast; touch 1 creature; instant.",7)).toBeUndefined();
  expect(spellRange("unknown","",0)).toBeUndefined();
});

class Element {
  constructor(tag,doc) {Object.assign(this,{tag,ownerDocument:doc,children:[],dataset:{},attrs:{},style:{},listeners:{}});}
  append(el) {el.parent=this;this.children.push(el);}
  remove() {if (this.parent) this.parent.children=this.parent.children.filter(n=>n!==this);this.parent=null;}
  replaceChildren() {for (const el of [...this.children]) el.remove();}
  get lastElementChild() {return this.children.at(-1);}
  get isConnected() {return this.tag==="body" || !!this.parent?.isConnected;}
  contains(el) {return this===el || this.children.some(n=>n.contains(el));}
  setAttribute(name,value) {this.attrs[name]=value;}
  removeAttribute(name) {delete this.attrs[name];}
  matches(selector) {
    return selector.split(",").some(s=>s[0]==="."?this.className===s.slice(1):s===this.tag);
  }
  querySelectorAll(s) {return this.children.flatMap(n=>[...(n.matches(s)?[n]:[]),...n.querySelectorAll(s)]);}
  querySelector(s) {return this.querySelectorAll(s)[0];}
  getBoundingClientRect() {return {left:0,width:100};}
  addEventListener(name,cb) {(this.listeners[name]??=[]).push(cb);}
  async fire(name,data={}) {
    for (const cb of this.listeners[name]??[]) await cb({
      preventDefault(){},stopPropagation(){},clientX:70,...data
    });
  }
}

function dockFixture() {
  const doc={createElement:tag=>new Element(tag,doc),createElementNS:(_,tag)=>new Element(tag,doc),getElementById:()=>null,
    querySelector:s=>doc.body.querySelector(s),querySelectorAll:s=>doc.body.querySelectorAll(s),baseURI:"https://table.local/"};
  doc.body=doc.createElement("body");
  const scene={id:"scene",grid:{distance:5,size:100,units:"ft"},get tokens(){throw Error("Must not scan targets");}};
  const actor={id:"actor",uuid:"Actor.actor",system:{hp:{value:8,max:10,temp:0},ac:15,initiative:1}};
  const token={id:"token",parent:scene,name:"Caster",width:1,height:1,x:0,y:0,object:{isVisible:true,center:{x:50,y:50}}};
  const user={id:"user",get targets(){throw Error("Must not read targets");}};
  state.view={actor,token,user,gm:false,turn:{combat:{}}};
  const settings={nativeHUD:true,hudRangeRing:true,fantasyCursor:false,theme:"fantasy"},hooks={};
  const game={ready:true,world:{id:"world"},i18n:{lang:"en",localize:k=>k},
    settings:{get:(_,key)=>settings[key],register:(_,key,value)=>{if (key==="theme") hooks.theme=value.onChange;}}};
  const rings=[],active=new Set(),layer={
    addChild(g){g.parent=this;active.add(g);rings.push(g);},removeChild(g){active.delete(g);g.parent=null;}
  };
  class Graphics {
    circles=[];
    destroy=vi.fn();
    circle(...args) {this.circles.push(args);return this;}
    stroke() {}
  }
  let frame;
  const win=new EventTarget();
  vi.stubGlobal("document",doc);vi.stubGlobal("window",win);vi.stubGlobal("HTMLElement",Element);
  vi.stubGlobal("innerWidth",280);vi.stubGlobal("innerHeight",900);
  vi.stubGlobal("requestAnimationFrame",fn=>{frame=fn;return 1;});
  vi.stubGlobal("cancelAnimationFrame",()=>{frame=undefined;});
  vi.stubGlobal("ResizeObserver",class {disconnect() {}});
  vi.stubGlobal("Hooks",{on:(key,cb)=>{hooks[key]=cb;}});
  vi.stubGlobal("foundry",{documents:{Combat:class{}},applications:{instances:new Map()}});
  vi.stubGlobal("game",game);vi.stubGlobal("canvas",{ready:true,scene,interface:layer});vi.stubGlobal("PIXI",{Graphics});
  return {doc,settings,hooks,active,rings,win,flush:()=>frame?.()};
}

it("keeps the native drag source connected across pagination, stores the drop, and restores defaults",async()=>{
  vi.useFakeTimers();
  const memory=storage(),f=dockFixture();
  const {renderHud,initHud}=await import("../src/hud/dock");
  initHud();renderHud();
  const all=()=>f.doc.querySelectorAll("button");
  const tile=i=>all().find(b=>b.dataset.pf1SortKey===`action-${i}`);
  const position=()=>all().filter(b=>b.dataset.pf1SortKey && !b.hidden).map(b=>b.dataset.pf1SortKey);
  expect(position()).toEqual(["action-0","action-1"]);
  const source=tile(0),dataTransfer={setData:vi.fn()};
  await source.fire("dragstart",{dataTransfer});
  await all().find(b=>b.dataset.dock==="next").fire("dragover",{dataTransfer});
  vi.advanceTimersByTime(450);
  expect(source.isConnected).toBe(true);
  expect(source.dataset.pf1DragCarried).toBe("");
  expect(tile(2).hidden).toBe(false);
  await tile(2).fire("drop",{dataTransfer});
  f.flush();
  expect(position()).toEqual(["action-0","action-3"]);
  expect(dataTransfer.setData.mock.calls).toEqual([["text/plain","PF1 HUD"]]);
  expect(state.run).not.toHaveBeenCalled();
  expect(memory.size).toBe(1);
  await all().find(b=>b.dataset.dock==="reset-order").fire("click",{detail:1});
  f.flush();
  expect(position()).toEqual(["action-0","action-1"]);
  expect(memory.size).toBe(0);
  f.hooks.canvasTearDown();
});

it("includes the temporary extra footprint in a transformed creature's range ring",async()=>{
  const f=dockFixture();
  const {drawRange}=await import("../src/hud/gestures");
  const token={...state.view.token,width:2,height:2,actor:{system:{activePolymorph:{mechanics:{}}}}};
  const clear=drawRange(token,{rings:[{feet:5,kind:"melee"}]});
  expect(f.rings[0].circles[0][2]).toBe(150);
  clear();
  expect(f.active.size).toBe(0);
});

it("updates the open dock and only system cursors, and destroys the graphics on blur and on removal",async()=>{
  const f=dockFixture();
  const {renderHud,initHud,refreshGestures}=await import("../src/hud/dock");
  initHud();renderHud();
  const dock=f.doc.querySelector(".pf1-reborn-dock"),host=f.doc.createElement("section"),routine=f.doc.createElement("section");
  routine.className="reborn-routine";routine.dataset.pf1Theme="fantasy";
  f.doc.body.append(host);f.doc.body.append(routine);
  const tile=()=>f.doc.querySelectorAll("button").find(b=>b.dataset.dock==="action-0");
  await tile().fire("mouseenter");
  expect(f.rings[0].circles).toEqual([[50,50,200],[50,50,100]]);
  expect(f.rings[0]).toMatchObject({eventMode:"none",interactiveChildren:false});
  f.settings.fantasyCursor=true;f.settings.hudRangeRing=false;
  refreshGestures();
  expect(dock.dataset.pf1FantasyCursor).toBe("");
  expect(routine.dataset.pf1FantasyCursor).toBe("");
  expect(host.dataset.pf1FantasyCursor).toBeUndefined();
  expect(f.rings[0].destroy).toHaveBeenCalledOnce();
  expect(f.active.size).toBe(0);
  f.settings.hudRangeRing=true;
  refreshGestures();
  expect(f.active.size).toBe(1);
  f.win.dispatchEvent(new Event("blur"));
  expect(f.active.size).toBe(0);
  await tile().fire("mouseenter");
  f.settings.theme="classic";f.hooks.theme();
  expect(dock.dataset.pf1FantasyCursor).toBeUndefined();
  expect(routine.dataset.pf1FantasyCursor).toBeUndefined();
  f.hooks.canvasTearDown();
  expect(f.active.size).toBe(0);
  expect(f.rings.every(g=>g.destroy.mock.calls.length===1)).toBe(true);
});

it("does not even inspect device recipes, technique or names on unidentified gear",async()=>{
  vi.stubGlobal("foundry",{documents:{Combat:class{}}});
  const {tiles}=await vi.importActual("../src/hud/actions");
  const access=vi.fn();
  const hidden={type:"gear",system:new Proxy({identified:false},{get(target,key) {
    if (key!=="identified") access(key);
    return target[key];
  }}),get name(){access("name");}};
  const actor={items:[hidden]},token={actorLink:true},p={actor,token};
  const view={actor,gm:true,turn:{actor,token,combat:{combatant:p}}};
  expect(tiles(view,"items","")).toEqual([]);
  expect(access).not.toHaveBeenCalled();
});

it("keeps a concealed combatant’s documents out of attack hover rules",async()=>{
  vi.stubGlobal("foundry",{documents:{Combat:class{}}});
  vi.stubGlobal("game",{i18n:{localize:k=>k}});
  const {tiles}=await vi.importActual("../src/hud/actions");
  const actor={items:[],system:{magic:{bow:false},battle:{reach:5,minimum:5},loadout:{profiles:[]},
    attack:{base:3},damage:{count:1,faces:6,flat:1,threshold:20,multiplier:2}}};
  const token={actor,actorLink:true},p={id:"p",actor,token};
  const hidden={id:"secret",hidden:true,get actor(){throw Error("Caught a private actor read");},
    get token(){throw Error("Caught a private token read");}};
  const log=[{id:"old",phase:"done",kind:"attack",source:"secret",clock:{round:1,turn:0}}];
  const combat={combatant:p,turns:[hidden,p],round:1,turn:1,getFlag:(_,key)=>key==="events"?log:undefined};
  const view={actor,token,gm:true,turn:{actor,token,combat}};
  const strike=tiles(view,"attacks","")[0];
  expect(strike.range()).toEqual({rings:[{feet:5,kind:"melee"}]});
  expect(strike.hint()).toMatch(/1d6\+1/);
});
