import { afterEach, expect, it, vi } from "vitest";
import { initDashboard, toggleBuff } from "../src/character/dashboard";
import { initCharacter } from "../src/character/sheet";
import * as contentPanel from "../src/content/panel";
import * as exploration from "../src/ux/exploration";
import { advance } from "../src/character/rules";
import { castMenu } from "../src/spells/cast";
import { useScheme } from "../src/lab/actions";
import { syncParchment } from "../src/character/parchment";
import { initIntents } from "../src/lab/intents";

const runtime = vi.hoisted(()=>({turn:null}));
vi.mock("../src/lab/actions",()=>({useScheme:vi.fn(),useTechnique:vi.fn(),usesLeft:()=>2}));
vi.mock("../src/spells/cast",()=>({castMenu:vi.fn()}));
vi.mock("../src/lab/turn",async importOriginal=>({...await importOriginal(),activeTurn:()=>runtime.turn}));

const dataKey = key => key.slice(5).replace(/-([a-z])/g,(_,letter)=>letter.toUpperCase());
const split = selector => selector.split(/,(?![^()]*\))/);
class Element {
  constructor(tag,doc) {
    Object.assign(this,{tagName:tag.toUpperCase(),ownerDocument:doc,children:[],dataset:{},
      attrs:{},listeners:{},style:{},className:"",value:"",defaultValue:"",open:false,disabled:false,text:""});
    this.type = tag==="input"?"text":"";
  }
  get textContent() {return this.text+this.children.map(n=>n.textContent).join("");}
  get lastElementChild() {return this.children.at(-1);}
  get parentNode() {return this.parentElement;}
  get isConnected() {return ["BODY","FORM"].includes(this.tagName) || !!this.parentElement?.isConnected;}
  get nextSibling() {return this.parentElement?.children[this.parentElement.children.indexOf(this)+1];}
  after(el) {this.parentElement.insertBefore(el,this.nextSibling);}
  insertBefore(el,next) {
    if (!next) return this.append(el);
    el.remove();
    el.parentElement=this;
    this.children.splice(this.children.indexOf(next),0,el);
  }
  set textContent(value) {this.text=value;this.replaceChildren();}
  get innerHTML() {return this.markup??"";}
  set innerHTML(markup) {
    this.markup=markup;
    this.replaceChildren();
    if (markup.includes("data-controls")) {
      const controls=this.ownerDocument.createElement("div");
      controls.dataset.controls="";
      this.append(controls);
    }
  }
  remove() {
    if (!this.parentElement) return;
    this.parentElement.children.splice(this.parentElement.children.indexOf(this),1);
    this.parentElement=null;
  }
  append(...nodes) {
    for (const n of nodes) {
      if (typeof n==="string") {this.text+=n;continue;}
      n.remove();
      n.parentElement=this;
      this.children.push(n);
    }
  }
  prepend(...nodes) {
    for (const n of nodes) {
      n.remove();
      n.parentElement=this;
    }
    this.children.unshift(...nodes);
  }
  replaceChildren(...nodes) {
    for (const child of [...this.children]) child.remove();
    this.append(...nodes);
  }
  setAttribute(key,value) {
    if (key.startsWith("data-")) this.dataset[dataKey(key)]=value;
    else this.attrs[key]=value;
  }
  removeAttribute(key) {delete this.attrs[key];delete this[key];}
  getAttribute(key) {
    if (key.startsWith("data-")) return this.dataset[dataKey(key)];
    return this.attrs[key]??this[key];
  }
  matches(selector) {
    if (selector==="[name^='system.']") return !!this.name?.startsWith("system.");
    return split(selector).some(s=>{
      if (s.includes(" ")) {
        const [ancestor,leaf]=s.split(" ",2);
        return !!this.parentElement?.closest(ancestor) && this.matches(leaf);
      }
      if (s===":disabled") return this.disabled;
      let ok=true;
      s=s.replace(/:(not|is)\(([^()]*)\)/g,(_,kind,inner)=>{
        ok&&=this.matches(inner)===(kind==="is");
        return "";
      }).replace(/\[([\w-]+)(?:(\$?=)"?([^"\]]*)"?\s*)?\]/g,(_,key,op,value)=>{
        const actual=this.getAttribute(key);
        ok&&=op==="$="?typeof actual==="string"&&actual.endsWith(value):op==="="?actual===value:
          actual!==undefined&&(key!=="type"||actual!=="");
        return "";
      }).replace(/\.([\w-]+)/g,(_,clazz)=>{
        ok&&=this.className.split(" ").includes(clazz);
        return "";
      });
      return ok && (!s||this.tagName===s.toUpperCase());
    });
  }
  childrenMatching(selector) {
    return this.children.flatMap(n=>[...(n.matches(selector)?[n]:[]),...n.childrenMatching(selector)]);
  }
  querySelectorAll(selector) {return this.childrenMatching(selector);}
  querySelector(selector) {return this.querySelectorAll(selector)[0]??null;}
  closest(selector) {return this.matches(selector)?this:this.parentElement?.closest(selector)??null;}
  contains(child) {return child===this || this.children.some(n=>n.contains(child));}
  addEventListener(type,listener) {(this.listeners[type]??=[]).push(listener);}
  removeEventListener(type,listener) {this.listeners[type]=this.listeners[type].filter(fn=>fn!==listener);}
  async fire(type,data={}) {
    const event={target:this,defaultPrevented:false,preventDefault(){this.defaultPrevented=true;},...data};
    for (const listener of this.listeners[type]??[]) await listener(event);
    return event;
  }
}

function setup({gm=true,lang="en",hero=false,content=false}={}) {
  vi.stubGlobal("foundry",{utils:{escapeHTML:s=>s.replaceAll("<","&lt;")}});
  const doc={createElement:tag=>new Element(tag,doc)};
  doc.head=doc.createElement("head");
  const calls=new Map();
  vi.stubGlobal("Hooks",{on:(hook,fn)=>{
    if (!calls.has(hook)) calls.set(hook,[]);
    calls.get(hook).push(fn);
  }});
  const user={id:gm?"gm":"player",isGM:gm,active:true};
  const game={
    user,users:new Map([["gm",{id:"gm",isGM:true,active:true}]]),socket:{connected:true},
    authority:"gm",settings:{get:(_scope,key)=>key==="labGM"?game.authority:{entries:[]}},
    actors:new Map(),combats:[],time:{worldTime:0},i18n:{lang,localize:key=>key.split(".").at(-1)}
  };
  vi.stubGlobal("game",game);
  const error=vi.fn();
  vi.stubGlobal("ui",{notifications:{error}});
  const first=advance({version:1,race:"human",flexible:"wis",scores:{str:10,dex:14,con:14,int:12,wis:16,cha:12},steps:[]},
    {job:"druid",die:8,choice:"animal",variants:["menhir"],feats:["improvedInitiative","dodge"],ranks:{perception:1,stealth:1}});
  const build=advance(first,{job:"druid",die:5,choice:"",variants:[],feats:[],ranks:{perception:1}});
  const actor={id:"hero",uuid:"Actor.hero",name:"Rin <demo>",type:"character",isOwner:true,isToken:false,
    system:{hp:{value:-2,max:12,temp:4},ac:20,initiative:2,speed:30,battle:{fort:5,ref:0,will:-1},build:hero?build:null,magic:{},
      defenses:{touch:12,flat:10,maneuver:15},attack:{cmb:2},energy:{fire:{resistance:5}},dr:1,
      damage:{flat:0},_source:{damage:{flat:0}},
      house:{entries:[]},wallet:{cp:0,sp:0,gp:0,pp:0},extensions:{pools:{}},spellSlots:{},
      rulings:{gm:"gm",reason:"Testing <override>",values:{ac:20},adjustments:{speed:5}}},
    items:new Map(),toObject:()=>({system:structuredClone(actor.system)})
  };
  actor.items[Symbol.iterator]=actor.items.values;
  game.actors.set(actor.id,actor);
  if (hero) initCharacter({deferGrowth:content!==true});
  if (content!==true) initDashboard();
  if (content) contentPanel.initContentPanel();
  const add=(parent,tag)=>{const el=doc.createElement(tag);parent.append(el);return el;};
  function item(type,id,data={}) {
    const i={id,name:`${type} ${id}`,type,parent:actor,visible:true,isOwner:true,
      testUserPermission:()=>true,_stats:{modifiedTime:1},system:{quantity:1,weight:1,kind:"gear",
        carried:true,equipped:false,enabled:true,...data},sheet:{render:vi.fn()}};
    i.update=vi.fn(async patch=>{i.system.enabled=patch["system.enabled"];i._stats.modifiedTime++;return i;});
    actor.items.set(id,i);
    return i;
  }
  function render(sheet={actor},withVitals=false) {
    const form=doc.createElement("form");
    const card=add(form,"section");
    card.className="reborn-card";
    if (withVitals) {
      add(card,"section").dataset.vitals="";
      add(card,"button").dataset.reborn="camp";
    }
    const field=add(add(card,"label"),"input");
    field.name="system.hp.value";
    field.value=field.defaultValue="-2";
    const flat=add(add(card,"label"),"input");
    flat.name="system.damage.flat";
    flat.value=flat.defaultValue=String(actor.system.damage?.flat??0);
    const derived=add(add(card,"details"),"input");
    derived.disabled=true;
    const save=add(card,"button");
    save.type="submit";
    const approve=add(card,"button");
    approve.dataset.actionName="Attack";
    approve.className="reborn-lab";
    const hit=vi.fn();
    approve.addEventListener("click",hit);
    const stature=add(card,"div");
    stature.dataset.stature="";
    const stance=add(card,"div");
    stance.dataset.stances="";
    const rule=add(card,"button");
    rule.dataset.reborn="itemRules";
    for (const key of ["device","search"]) add(card,"button").dataset.reborn=key;
    const book=add(card,"button");
    book.dataset.reborn="book";
    for (const hook of calls.get("renderCreatureSheet")) hook(sheet,form);
    const query=(selector)=>card.querySelector(selector);
    const panel=(name)=>query(`[data-dashboard-panel="${name}"]`);
    const toggle=async(name,open=true)=>{
      const detail=panel(name);
      detail.open=open;
      await detail.fire("toggle");
      return detail;
    };
    return {card,form,field,flat,derived,save,stature,stance,approve,hit,rule,book,query,panel,toggle};
  }
  return {actor,game,item,render,error,calls};
}

it("keeps player actions in the dashboard combat section and updates an already open sheet on turn changes",()=>{
  const {actor,game,render,calls}=setup({gm:false});
  actor.system.loadout={active:"",profiles:[]};
  actor.testUserPermission=()=>true;
  const scene={tokens:new Map()};
  const token={actor,id:"source",actorLink:true,parent:scene,object:{isVisible:true}};
  scene.tokens.set(token.id,token);
  game.scenes={active:scene};
  const p={id:"one",token,actor};
  game.combat={turns:[p],combatant:p,getFlag:()=>undefined};
  initIntents();
  const {query}=render();
  const update=()=>calls.get("updateCombat").forEach(f=>f(game.combat,{}));
  expect(query("[data-intent-bar]")).toBeNull();
  runtime.turn={combat:game.combat,actor,token};
  update();update();
  expect(query("[data-dashboard-combat]").querySelectorAll("[data-intent-bar]")).toHaveLength(1);
  runtime.turn=null;
  update();
  expect(query("[data-intent-bar]")).toBeNull();
});

afterEach(()=>{
  runtime.turn=null;
  vi.restoreAllMocks();
  vi.clearAllMocks();
  vi.unstubAllGlobals();
});

it("coalesces dock updates, displays names as text, preserves the sheet and releases the dock on opt-out",async()=>{
  const {actor,game,item,render}=setup();
  const {form,card}=render(),doc=form.ownerDocument;
  const frames=[];
  vi.stubGlobal("document",doc);
  vi.stubGlobal("innerWidth",1200);
  vi.stubGlobal("innerHeight",800);
  vi.stubGlobal("location",new URL("http://localhost/game"));
  const cancel=vi.fn(id=>frames.splice(id-1,1));
  vi.stubGlobal("requestAnimationFrame",fn=>frames.push(fn));
  vi.stubGlobal("cancelAnimationFrame",cancel);
  const disconnect=vi.fn(),observe=vi.fn();
  vi.stubGlobal("ResizeObserver",class{disconnect=disconnect;observe=observe;});
  foundry.documents={Combat:class{}};
  const {renderHud,refreshHud,skin,initHud}=await import("../src/hud/dock");
  doc.body=doc.createElement("body");
  doc.body.append(form);
  doc.baseURI=location.href;doc.querySelector=()=>null;
  doc.getElementById=id=>({getBoundingClientRect:()=>({
    "scene-controls":{height:0,right:33554424},"hotbar":{height:128,top:16},
    "sidebar":{width:300,height:800,left:900,bottom:800}
  })[id]});
  doc.createElementNS=(_,tag)=>doc.createElement(tag);
  const scene={tokens:[]};
  const token={id:"t",actorId:actor.id,actor,parent:scene,name:"<em>Actor & ally</em>",object:{controlled:true,isVisible:true}};
  scene.tokens.push(token);scene.tokens.get=()=>token;
  game.scenes=Object.assign([scene],{active:scene});game.ready=true;
  Object.assign(actor,{visible:true,testUserPermission:()=>true,img:"https://example.invalid/other.jpg"});
  item("buff","sample").name="<i>Frost</i>";
  const settings={theme:"fantasy",nativeHUD:true,labGM:"gm"};
  game.settings.get=(_,k)=>settings[k];
  const hooks={};
  vi.stubGlobal("window",{addEventListener:vi.fn()});
  Hooks.on=(name,fn)=>hooks[name]=fn;
  game.settings.register=vi.fn();
  initHud();
  const query=s=>doc.body.querySelector(s);
  refreshHud();refreshHud();refreshHud();
  expect(frames).toHaveLength(1);
  frames.shift()();
  expect(frames).toHaveLength(0);
  expect(observe).toHaveBeenCalledTimes(5);
  renderHud();
  expect(doc.body.querySelectorAll(".pf1-reborn-dock")).toHaveLength(1);
  const dock=query(".pf1-reborn-dock");
  expect(dock.dataset.mode).toBe("free");
  expect(dock.querySelector(".pf1-wait")).toBeNull();
  expect(dock.querySelector("[data-dock=check]")).not.toBeNull();
  expect(dock.querySelector("[data-dock=standard]")).toBeNull();
  expect(dock.style).toMatchObject({left:"8px",width:"884px",bottom:"12px"});
  expect(dock.textContent).toContain(token.name);
  expect(dock.textContent).toContain("<i>Frost</i>");
  expect(dock.querySelector("em,i")).toBeNull();
  expect(dock.querySelector("img").src).toBe("icons/svg/mystery-man.svg");
  const fold=query("[data-dock=fold]");
  await fold.fire("click",{detail:1});
  frames.shift()();
  expect(dock.querySelectorAll("button")).toHaveLength(1);
  expect(dock.dataset.folded).toBe("true");
  settings.theme="classic";skin(doc.body);
  expect(card.dataset.pf1Theme).toBe("classic");
  expect(dock.dataset.pf1Theme).toBe("classic");
  const surfaces=["reborn-card","reborn-review","reborn-breakdown","reborn-resolution","reborn-owner-result","other"];
  const roots=surfaces.map(name=>{const el=doc.createElement("section");el.className=name;doc.body.append(el);return el});
  roots[0].append(Object.assign(doc.createElement("section"),{className:"reborn-compact"}));
  settings.theme="legacy";skin(doc.body);
  expect(roots.map(el=>el.dataset.pf1Theme)).toEqual(["legacy","legacy","legacy","legacy","legacy",undefined]);
  expect(dock.dataset.pf1Theme).toBe("legacy");
  settings.theme="classic";skin(doc.body);
  vi.useFakeTimers({toFake:["setTimeout","clearTimeout"]});
  try {
    actor.system.hp.value=11;
    refreshHud();refreshHud();
    vi.advanceTimersByTime(120);
    expect(dock.textContent).toContain("HP 11");
    expect(cancel).toHaveBeenCalledOnce();
    expect(frames).toHaveLength(0);
    const caster={id:"caster"};
    game.combat={turns:[{actor:caster}]};
    hooks.updateActor(caster);
    expect(frames).toHaveLength(1);
    const stale=frames[0];
    disconnect.mockClear();
    hooks.canvasTearDown();
    expect(disconnect).toHaveBeenCalledOnce();
    expect(frames).toHaveLength(0);
    expect(vi.getTimerCount()).toBe(0);
    const observed=observe.mock.calls.length;
    hooks.renderHotbar();hooks.collapseSidebar();hooks.renderSidebar();
    expect(observe).toHaveBeenCalledTimes(observed);
    expect(query(".pf1-reborn-dock")).toBeNull();
    game.combat=null;
    hooks.canvasReady();
    stale();
    expect(query(".pf1-reborn-dock")).toBeNull();
    expect(frames).toHaveLength(1);
    frames.shift()();
    expect(query(".pf1-reborn-dock")).not.toBeNull();
    refreshHud();
    settings.nativeHUD=false;refreshHud();
    hooks.renderSidebar();hooks.renderHotbar();
    expect(observe).toHaveBeenCalledTimes(observed+5);
    expect(frames).toHaveLength(0);
    expect(vi.getTimerCount()).toBe(0);
    settings.nativeHUD=true;refreshHud();
    expect(frames).toHaveLength(1);
    vi.advanceTimersByTime(110);
    expect(doc.body.querySelectorAll(".pf1-reborn-dock")).toHaveLength(1);
  } finally {vi.useRealTimers();}
  settings.nativeHUD=false;refreshHud();
  expect(query(".pf1-reborn-dock")).toBeNull();
  expect(query(".reborn-card")).toBe(card);
});
it("reskins a detached sheet once per document, including changes made from its own picker",async()=>{
  const {game,render}=setup({hero:true});
  const v=render(),popup=v.card.ownerDocument;
  popup.querySelectorAll=vi.fn(selector=>v.form.querySelectorAll(selector));
  const main={querySelectorAll:vi.fn(()=>[])};
  vi.stubGlobal("document",main);
  vi.stubGlobal("window",{addEventListener:vi.fn()});
  foundry.documents={Combat:class{}};
  foundry.applications={instances:new Map([["first",{element:v.form}],["second",{element:v.card}],["closed",{element:null}]])};
  const {initHud}=await import("../src/hud/dock");
  const get=game.settings.get;
  let theme="classic";
  game.settings.get=(k,name)=>name==="theme"?theme:get(k,name);
  game.settings.register=vi.fn();
  initHud();
  const change=game.settings.register.mock.calls.find(([,key])=>key==="theme")[2].onChange;
  game.settings.set=async(_,key,value)=>{expect(key).toBe("theme");theme=value;change();};
  v.field.value="6";
  await game.settings.set("pf1-reborn","theme","legacy");
  expect(v.card.querySelectorAll("[data-legacy-tab]")).toHaveLength(7);
  const picker=v.query("[data-legacy-theme]");
  picker.value="fantasy";
  await picker.fire("change");
  expect(v.card.dataset.pf1Theme).toBe("fantasy");
  expect(v.query("[data-legacy-tabs]")).toBeNull();
  expect(v.field.value).toBe("6");
  expect(main.querySelectorAll).toHaveBeenCalledTimes(2);
  expect(popup.querySelectorAll).toHaveBeenCalledTimes(2);
});

it("isolates inaccessible windows, invalid documents and a failed card without losing unsaved controls",async()=>{
  const {game,render}=setup({hero:true});
  const bad=render(),good=render(),other=render();
  const order=[...bad.query("[data-dashboard]").children];
  bad.field.value="6";
  bad.card.dataset.pf1Theme="classic";
  const fail=vi.spyOn(bad.card,"addEventListener").mockImplementationOnce(()=>{throw Error("mount failed");});
  const denied=()=>{throw new DOMException("Not accessible","SecurityError");};
  const warn=vi.spyOn(console,"warn").mockImplementation(()=>{});
  vi.stubGlobal("document",{querySelectorAll:()=>[bad.card,good.card]});
  vi.stubGlobal("window",{addEventListener:vi.fn()});
  foundry.documents={Combat:class{}};
  foundry.applications={instances:new Map([
    ["throw",{get element(){return denied();}}],
    ["not-element",{element:17}],
    ["not-document",{element:{ownerDocument:{querySelectorAll:true}}}],
    ["foreign",{element:{ownerDocument:{querySelectorAll:vi.fn(),get defaultView(){return denied();}}}}],
    ["unreadable",{element:{ownerDocument:{querySelectorAll:denied}}}],
    ["accessible",{element:{ownerDocument:{querySelectorAll:()=>[other.card]}}}]
  ])};
  const {initHud}=await import("../src/hud/dock");
  game.settings.register=vi.fn();
  const get=game.settings.get;
  game.settings.get=(k,key)=>key==="theme"?"legacy":get(k,key);
  initHud();
  const change=game.settings.register.mock.calls.find(([,key])=>key==="theme")[2].onChange;
  change();
  expect(fail).toHaveBeenCalled();
  expect(warn).toHaveBeenCalledWith(expect.stringContaining("window"),expect.objectContaining({name:"SecurityError"}));
  expect(bad.card.dataset.pf1Theme).toBe("classic");
  expect(bad.query("[data-legacy-tabs],[data-legacy-identity],[data-legacy-theme],[data-legacy-page]")).toBeNull();
  expect(bad.query("[data-dashboard]").children).toEqual(order);
  expect(bad.query("[data-dashboard-edit]").contains(bad.field)).toBe(true);
  expect(bad.field.value).toBe("6");
  for (const v of [good,other]) expect(v.card.querySelectorAll("[data-legacy-tab]")).toHaveLength(7);
  change();
  expect(bad.card.querySelectorAll("[data-legacy-tab]")).toHaveLength(7);
  expect(bad.form.contains(bad.save)).toBe(true);
});

it("serializes theme changes and leaves a detached picker alone on a late failure",async()=>{
  const {game,render}=setup();
  const {card,query}=render();
  syncParchment(card,true,()=>[]);
  const picker=query("[data-legacy-theme]");
  const pending=Promise.withResolvers();
  game.settings.set=vi.fn(()=>pending.promise);
  vi.spyOn(console,"error").mockImplementation(()=>{});
  await picker.fire("change");
  expect(game.settings.set).not.toHaveBeenCalled();
  picker.value="classic";
  const first=picker.fire("change");
  expect(picker.disabled).toBe(true);
  await picker.fire("change");
  expect(game.settings.set).toHaveBeenCalledOnce();
  syncParchment(card,false,()=>[]);
  pending.reject(Error("setting unavailable"));
  await first;
  expect(picker.value).toBe("classic");
  expect(picker.isConnected).toBe(false);
});

it("rejects whitespace and page-relative portrait placeholders without loading the game document",async()=>{
  vi.stubGlobal("document",{baseURI:"http://localhost/game"});
  vi.stubGlobal("location",new URL(document.baseURI));
  const {portraitPath}=await import("../src/hud/dock");
  for (const value of ["  ","\t. ","./","  ?test=1"," #portrait"]) expect(portraitPath(value)).toBe("icons/svg/mystery-man.svg");
  expect(portraitPath("icons/hero.webp")).toBe("http://localhost/icons/hero.webp");
});

it("keeps the PC drop card, form nodes and listeners, places stature first and leaves NPCs alone",async()=>{
  const {actor,render}=setup({gm:false,lang:"cn"});
  const v=render();
  const editor=v.query("[data-dashboard-edit]");
  expect(editor.open).toBe(false);
  expect(editor.contains(v.field)&&editor.contains(v.derived)&&editor.contains(v.save)).toBe(true);
  expect(v.query("[data-dashboard-overview]").contains(v.stature)).toBe(true);
  expect(v.query("[data-dashboard-ruling]").textContent).toContain("GM 覆写");
  expect(v.query("[data-dashboard-combat]").contains(v.stance)).toBe(true);
  expect(v.query("[data-dashboard-action=cast]")).toBeNull();
  expect(v.approve.type).toBe("button");
  expect(v.save.type).toBe("submit");
  await v.approve.fire("click");
  expect(v.hit).toHaveBeenCalledOnce();
  await v.toggle("tools");
  await v.toggle("spell");
  expect(v.panel("tools").contains(v.rule)&&v.panel("spell").contains(v.book)).toBe(true);
  v.field.value="-9";
  expect((await v.card.fire("keydown",{key:"Enter",target:v.field})).defaultPrevented).toBe(true);
  expect((await v.card.fire("keydown",{key:"Enter",target:v.save})).defaultPrevented).toBe(false);
  await v.card.fire("invalid",{target:v.field});
  expect(editor.open).toBe(true);
  editor.open=false;
  expect(v.field.value).toBe("-9");
  expect(render({actor:{...actor,type:"npc"}}).query("[data-dashboard]")).toBeNull();
});

it("separates combat stat labels, signed values, and health details without replacing form inputs",()=>{
  const {render}=setup();
  const v=render();
  const value=key=>v.query(`[data-dashboard-stat="${key}"]`).querySelector("[data-dashboard-stat-value]").textContent;
  expect(["hp","ac","fort","ref","will","initiative"].map(value)).toEqual(["-2","20","+5","+0","-1","+2"]);
  expect(v.query("[data-dashboard-stat-detail]").textContent).toBe("/12 (+4)");
  expect(v.query('[data-dashboard-stat="ac"]').textContent).toBe("AC 20 *=");
  expect(v.query("[data-dashboard-edit]").contains(v.field)).toBe(true);
});

it.each(["classic","legacy"])("does not submit a strength belt's derived damage on a %s full form save",async theme=>{
  const {actor,item,render}=setup({hero:true});
  Object.assign(foundry,{abstract:{TypeDataModel:class{}},data:{fields:{}}});
  const {CreatureData}=await import("../src/models");
  const raw={...actor.system,damage:{count:1,faces:6,flat:3},magic:{bow:false},defenses:{},attack:{},
    battle:{reach:5,minimum:5},loadout:{active:"",profiles:[]}};
  const belt=item("gear","belt",{contentId:"magic-belt-of-giant-strength-4",equipped:true});
  const prepare=()=>{
    actor.system={...structuredClone(raw),_source:raw};
    CreatureData.prototype.prepareDerivedData.call({parent:actor,_source:raw});
  };
  prepare();
  const view=render();
  syncParchment(view.card,theme==="legacy",()=>[]);
  expect(view.flat.value).toBe("5");
  expect(view.flat.disabled).toBe(true);
  expect(view.flat.name).toBeFalsy();
  for(const el of view.form.querySelectorAll("[name^='system.']")) {
    if (!el.disabled && el.name==="system.damage.flat") raw.damage.flat=Number(el.value);
  }
  belt.system.equipped=false;
  prepare();
  const after=render();
  expect(after.flat.name).toBe("system.damage.flat");
  expect(after.flat.value).toBe("3");
});

it("keeps the original form, listeners, selected tab and unsaved data when changing layout",async()=>{
  const {actor,render}=setup({hero:true});
  const sheet={actor};
  const v=render(sheet),layout=enabled=>syncParchment(v.card,enabled,()=>[]);
  const original=v.form.querySelectorAll("[name]");
  const order=[...v.query("[data-dashboard]").children];
  v.field.value="7";
  layout(true);layout(true);
  const tabs=v.card.querySelectorAll("[data-legacy-tab]");
  expect(tabs.map(b=>b.dataset.legacyTab)).toEqual(["summary","combat","inventory","spellbook","features","skills","buffs"]);
  for (const b of tabs) {
    expect(b.type).toBe("button");
    await b.fire("click");
    const active=v.card.querySelectorAll("[data-legacy-page]").filter(el=>!el.hidden);
    expect(active.map(el=>el.dataset.legacyPage)).toEqual([b.dataset.legacyTab]);
  }
  expect(v.query("[data-legacy-page=combat]").contains(v.approve)).toBe(true);
  expect(v.query("[data-legacy-page=inventory]").contains(v.query("[data-reborn=money]"))).toBe(true);
  expect(v.query("[data-legacy-page=buffs]").contains(v.rule)).toBe(true);
  expect(v.card.querySelectorAll("[data-legacy-skill]")).toHaveLength(35);
  expect(v.query("[data-legacy-skill=perception]").textContent).toContain("★");
  expect(v.form.querySelectorAll("[name]")).toEqual(original);
  const next=render(sheet);
  syncParchment(next.card,true,()=>[]);
  expect(next.query("[data-legacy-page=buffs]").hidden).toBe(false);
  await v.card.fire("invalid",{target:v.field});
  expect(v.query("[data-legacy-page=summary]").hidden).toBe(false);
  expect(v.query("[data-dashboard-edit]").open).toBe(true);
  layout(false);
  expect(v.query("[data-dashboard]").children).toEqual(order);
  expect(v.query("[data-legacy-tabs]")).toBeNull();
  expect(v.field.value).toBe("7");
  expect(v.form.querySelectorAll("[name]")).toEqual(original);
  expect(v.form.contains(v.save)).toBe(true);
  await v.approve.fire("click");
  expect(v.hit).toHaveBeenCalledOnce();
});

it.each([true,false])("restores device order and preserves separate form expansion (initial spell panel open: %s)",async open=>{
  const {actor,render}=setup();
  const sheet={actor},v=render(sheet);
  if (open) await v.toggle("spell");
  const editor=v.query("[data-dashboard-edit]");
  syncParchment(v.card,true,()=>[]);
  await v.query("[data-legacy-tab=spellbook]").fire("click");
  await v.panel("spell").fire("toggle");
  editor.open=true;
  await editor.fire("toggle");
  expect(v.query("[data-legacy-page=inventory]").querySelector("[data-reborn=device]")).not.toBeNull();
  syncParchment(v.card,false,()=>[]);
  expect(editor.open).toBe(false);
  expect(render(sheet).query("[data-dashboard-edit]").open).toBe(false);
  expect(v.query("[data-spell-controls]").children.map(el=>el.dataset.reborn)).toEqual(["device","search","book"]);
});

it("merges catalog branches by rank ID, blocks dirty rolls and restores every catalog control",async()=>{
  const {actor,item,render,error}=setup({hero:true,content:"both"});
  const roll=vi.spyOn(contentPanel,"rollSkill").mockResolvedValue(undefined);
  const explore=vi.spyOn(exploration,"explore").mockResolvedValue(undefined);
  vi.spyOn(console,"error").mockImplementation(()=>{});
  for (const branch of ["Stage","Stage","Ballad"]) {
    item("skill",`skill${actor.items.size}`,{contentId:"skill-perform-dance",branch,rank:1}).name="Perform (Dance)";
  }
  const v=render(),catalog=v.query("[data-catalog-panel]");
  const rows=catalog.querySelectorAll("[data-skill-id]");
  const children=rows.map(r=>[...r.children]);
  expect(rows).toHaveLength(3);
  const id=rows[0].dataset.skillId;
  syncParchment(v.card,true,()=>[]);
  await v.query("[data-legacy-tab=skills]").fire("click");
  const page=v.query("[data-legacy-page=skills]");
  expect(page.querySelectorAll("[data-legacy-skill]")).toHaveLength(37);
  expect(page.querySelectorAll("[data-content-type=skill]")).toHaveLength(0);
  const merged=page.querySelectorAll("[data-legacy-skill]").filter(el=>el.dataset.legacySkill===id);
  expect(merged).toHaveLength(1);
  expect(merged[0].querySelectorAll("[data-reborn=skillRank]")).toHaveLength(2);
  expect(merged[0].querySelectorAll("[data-reborn=addBranch]")).toHaveLength(2);
  const buttons=merged[0].querySelectorAll("[data-reborn=rollBranch]");
  expect(buttons).toHaveLength(1);
  v.field.value="6";
  await buttons[0].fire("click");
  expect(roll).not.toHaveBeenCalled();
  expect(explore).not.toHaveBeenCalled();
  expect(error).toHaveBeenCalledWith("Unsaved");
  v.field.value=v.field.defaultValue;
  await buttons[0].fire("click");
  expect(explore).toHaveBeenCalledExactlyOnceWith(actor,{kind:"check",key:id});
  game.combat={started:true,active:true,combatant:{actor},turns:[{actor}]};
  await buttons[0].fire("click");
  expect(roll).toHaveBeenCalledExactlyOnceWith(actor,id);
  syncParchment(v.card,false,()=>[]);
  expect(catalog.querySelectorAll("[data-skill-id]")).toEqual(rows);
  rows.forEach((row,i)=>expect(row.children).toEqual(children[i]));
});

it("keeps exploration controls and separate feature groups in both layouts, without stale casts",async()=>{
  const {actor,game,item,render,calls}=setup({gm:false,lang:"cn"});
  const explore=vi.spyOn(exploration,"explore").mockResolvedValue(undefined);
  for (const group of ["racial","classFeat","feat","trait"]) item(group==="trait"?"trait":"feat",group,{featureKind:group});
  item("feat","private",{featureKind:"racial"}).visible=false;
  actor.system.spellSlots={"cleric-1":{capacity:2,prepared:["cure-light-wounds","bless"],spent:[]},
    "cleric-0":{capacity:1,prepared:["detect-magic"],spent:[]}};
  const v=render({actor},true);
  const quick=v.query("[data-dashboard-actions]");
  expect(quick.querySelector("[data-vitals]")).not.toBeNull();
  expect(quick.querySelector("[data-reborn=camp]")).not.toBeNull();
  const features=await v.toggle("feat");
  expect(features.querySelectorAll("[data-feature-group]").map(e=>e.dataset.featureGroup)).toEqual(["feat","trait","classFeat","racial"]);
  expect(features.querySelectorAll("[data-dashboard-item]")).toHaveLength(4);
  const spells=await v.toggle("spell");
  const pick=spells.querySelector("[data-dashboard-circle]");
  expect(pick.value).toBe("cleric-0");
  pick.value="cleric-1";
  await pick.fire("change");
  const cast=spells.querySelector("[data-dashboard-action=explore-spell]");
  await cast.fire("click");
  expect(explore).toHaveBeenCalledExactlyOnceWith(actor,{kind:"spell",book:"cleric",level:1,spell:"bless"});
  syncParchment(v.card,true,()=>[]);
  expect(v.query("[data-legacy-page=summary]").contains(quick)).toBe(true);
  expect(v.query("[data-legacy-page=summary]").querySelector("[data-dashboard-action=explore-check]")).not.toBeNull();
  game.combats=[{started:true,turns:[]}];
  for (const fn of calls.get("updateCombat")) fn(game.combats[0]);
  expect(cast.hidden).toBe(true);
  expect(v.query("[data-play-status]").textContent).toBe("offTurn");
  expect(explore).toHaveBeenCalledTimes(1);
});

it("keeps independent pool amounts outside the actor form while hidden",async()=>{
  const {actor,item,render}=setup({hero:true,content:"both"});
  actor.system.build.steps=Array.from({length:8},(_,i)=>({job:"cleric",die:5,choice:"",variants:[],feats:[],ranks:{},
    ...((i+1)%4===0 && {boost:"wis"})}));
  item("class","cleric",{contentId:"class-cleric",path:"travel"});
  actor.getFlag=()=>undefined;
  actor.system.extensions.pools["crb-hop"]={max:80,spent:0};
  const v=render();
  syncParchment(v.card,true,()=>[]);
  await v.query("[data-legacy-tab=features]").fire("click");
  const amount=v.query("[data-pool=crb-hop] input");
  amount.value="85";
  await v.query("[data-legacy-tab=summary]").fire("click");
  expect(v.query("[data-legacy-page=features]").hidden).toBe(true);
  expect(amount.getAttribute("form")).toBe("");
  expect(v.query("[data-dashboard-edit]").contains(v.save)).toBe(true);
});

it("does not include private branches, override reasons, hidden sources or GM controls in player tabs",async()=>{
  const {actor,render,item}=setup({hero:true,gm:false});
  item("skill","private",{contentId:"skill-perform-dance",branch:"Private Branch",rank:1}).visible=false;
  item("gear","hidden-stock").testUserPermission=()=>false;
  item("feat","visible").name="<b>plain</b>";
  const v=render();
  syncParchment(v.card,true,()=>[]);
  await v.query("[data-legacy-tab=skills]").fire("click");
  await v.toggle("gear");await v.toggle("feat");
  expect(v.card.textContent).not.toMatch(/Private Branch|hidden-stock|Testing <override>/);
  expect(v.card.textContent).toContain("<b>plain</b>");
  expect(v.query("[data-dashboard-item=visible] b")).toBeNull();
  expect(v.query("[data-reborn=rollBranch],[data-reborn=override],[data-reborn=create]")).toBeNull();
  actor.system.secret=true;
  const hidden=render();
  syncParchment(hidden.card,true,()=>[]);
  expect(hidden.query("input,button,[data-dashboard]")).toBeNull();
});

it("omits hidden branch rows and counts, hidden pools and locked ranger allowances from the hero sheet",async()=>{
  const {actor,item,render}=setup({hero:true});
  actor.system.build.steps=[{job:"ranger",die:10,variants:[],choice:"",feats:[],ranks:{}},
    {job:"bard",die:6,variants:[],choice:"",feats:[],ranks:{}}];
  item("class","hunter",{contentId:"class-ranger"});
  item("class","hidden",{contentId:"class-bard"}).visible=false;
  item("skill","hidden-skill",{contentId:"skill-perform-dance",branch:"Quiet",rank:1}).testUserPermission=()=>false;
  item("skill","shown",{contentId:"skill-perform-dance",branch:"Stage",rank:1}).name="Perform (Dance)";
  actor.system.extensions.pools={"crb-hunter-1":{max:0,spent:0},"crb-performance":{max:4,spent:1},custom:{max:2,spent:1},empty:{max:0,spent:0}};
  const v=render(),hero=await v.toggle("hero");
  const top=hero.querySelector(".reborn-hero").innerHTML;
  expect(top).toContain("custom 1/2");
  expect(top).toContain("empty 0/0");
  expect(top).not.toMatch(/crb-hunter|crb-performance/);
  const detail=hero.querySelector('[data-hero-section="skills"]');
  expect(detail.textContent).toContain("(36)");
  detail.open=true;
  await detail.fire("toggle");
  const html=detail.querySelector(".reborn-disclosure-body").innerHTML;
  expect(html).toContain("Stage");
  expect(html).not.toMatch(/Quiet|Private specialty/);
});
it("filters unreadable stock when opening the native inventory without the dashboard",async()=>{
  const {item,render}=setup({hero:true,content:true});
  item("gear","secret-stock").testUserPermission=()=>false;
  item("gear","public-stock");
  const inventory=render().query('[data-hero-section="gear"]');
  inventory.open=true;
  await inventory.fire("toggle");
  expect(inventory.textContent).toContain("public-stock");
  expect(inventory.textContent).not.toContain("secret-stock");
});
it("does not reveal a panel for unobservable items, and stops offering five-foot debits below five",()=>{
  const {actor,item,render}=setup({hero:true,content:true});
  item("feat","hidden",{contentId:"dodge"}).visible=false;
  item("class","restricted",{contentId:"class-bard"}).testUserPermission=()=>false;
  expect(render().query("[data-catalog-panel]")).toBeNull();
  actor.system.build.steps=Array.from({length:8},(_,i)=>({job:"cleric",die:5,variants:[],choice:"",feats:[],ranks:{},
    ...((i+1)%4===0 && {boost:"wis"})}));
  item("class","cleric",{contentId:"class-cleric",path:"travel"});
  actor.getFlag=()=>undefined;
  const p=actor.system.extensions.pools["crb-hop"]={max:79,spent:75};
  const control='[data-pool="crb-hop"] [data-reborn="spendPool"]';
  expect(render().query(control)).toBeNull();
  p.max=80;
  expect(render().query(control)).not.toBeNull();
});
it("creates hero detail and high-volume item and spellbook rows only on demand",async()=>{
  const {actor,render,item}=setup({hero:true});
  for (let n=0;n<105;n++) item("gear",`gear-${n}`);
  for (let n=0;n<64;n++) item("feat",`feat-${n}`);
  for (let n=0;n<100;n++) item("spell",`spell-${n}`);
  actor.system.spellSlots["wizard-1"]={capacity:90,spent:[],prepared:Array.from({length:90},(_,n)=>`test-${n}`)};
  const v=render();
  expect(v.query("[data-dashboard-item]")).toBeNull();
  expect(v.query("[data-dashboard-circle]")).toBeNull();
  const hero=await v.toggle("hero");
  for (const name of ["features","history","skills"]) {
    const detail=hero.querySelector(`[data-hero-section="${name}"]`);
    expect(detail.children.map(n=>n.tagName)).toEqual(["SUMMARY"]);
    detail.open=true;
    await detail.fire("toggle");
    expect(detail.querySelector(".reborn-disclosure-body")).not.toBeNull();
    detail.open=false;
    await detail.fire("toggle");
    expect(detail.children).toHaveLength(1);
  }
  expect(hero.querySelector("[data-reborn=upgrade]")).not.toBeNull();
  expect(hero.querySelector("[data-reborn=revert]")).not.toBeNull();
  expect(hero.querySelector('[data-hero-section="gear"]')).toBeNull();
  await v.toggle("hero",false);
  const reopened=await v.toggle("hero");
  expect(reopened.querySelectorAll("[data-reborn=revert]")).toHaveLength(1);
  const gear=await v.toggle("gear");
  expect(gear.querySelectorAll("[data-dashboard-item]")).toHaveLength(20);
  await gear.querySelector("[data-dashboard-action=next]").fire("click");
  expect(gear.querySelector("[data-dashboard-item]").dataset.dashboardItem).toBe("gear-20");
  const search=gear.querySelector("input");
  search.value="gear-104";
  await search.fire("input");
  expect(gear.querySelectorAll("[data-dashboard-item]").map(n=>n.dataset.dashboardItem)).toEqual(["gear-104"]);
  await v.toggle("gear",false);
  expect(gear.querySelector("[data-dashboard-item]")).toBeNull();
  const spell=await v.toggle("spell");
  expect(spell.querySelector("[data-dashboard-circle]").children[0].value).toBe("wizard-1");
  expect(spell.querySelectorAll("li")).toHaveLength(40);
  expect(spell.querySelectorAll("[data-dashboard-item]")).toHaveLength(20);
  expect((await v.toggle("feat")).querySelectorAll("[data-dashboard-item]")).toHaveLength(20);
});

it.each(["classic","legacy"])("routes %s GM shortcuts through existing handlers and keeps Buff state explicit",async theme=>{
  const {actor,item,render}=setup();
  actor.system.loadout={active:"1234567890123456",bab:1,bypass:"none",profiles:[{
    id:"1234567890123456",name:"Blade",style:"main",ability:"manual",bonus:2,count:1,faces:6,flat:1,
    threshold:20,multiplier:2,reach:5,minimum:5,range:0,type:"slashing",enhancement:0,tags:[],parts:[]
  }]};
  actor.system.spellSlots["wizard-1"]={capacity:1,spent:[],prepared:[]};
  const buff=item("buff","bless");
  runtime.turn={actor};
  const v=render();
  syncParchment(v.card,theme==="legacy",()=>[]);
  if(theme==="legacy") expect(v.query("[data-legacy-page=spellbook]").contains(v.query("[data-dashboard-action=cast]"))).toBe(true);
  await v.query("[data-dashboard-action=full-attack]").fire("click");
  await v.query("[data-dashboard-action=cast]").fire("click");
  expect(useScheme).toHaveBeenCalledWith(actor,actor.system.loadout.active,true);
  expect(castMenu).toHaveBeenCalledWith(runtime.turn);
  const buffs=await v.toggle("buff");
  const button=buffs.querySelector("[data-dashboard-action=toggle-buff]");
  expect(button.getAttribute("aria-pressed")).toBe("true");
  await button.fire("click");
  expect(buff.update).toHaveBeenCalledExactlyOnceWith({"system.enabled":false});
  expect(button.getAttribute("aria-pressed")).toBe("false");
  expect(v.query("[data-dashboard-buff-count]").textContent).toContain("0/1");
  await button.fire("click");
  expect(buff.update).toHaveBeenLastCalledWith({"system.enabled":true});
});

it("rejects unauthorized, replaced, pending, concurrent and unverified Buff writes",async()=>{
  const {actor,game,item,render}=setup({gm:false});
  const buff=item("buff","bless");
  const sheet={actor};
  const v=render();
  await v.toggle("buff");
  expect(v.query("[data-dashboard-action=toggle-buff]")).toBeNull();
  await expect(toggleBuff(sheet,buff,true,1)).rejects.toMatchObject({code:"Unavailable"});
  game.user=game.users.get("gm");
  game.authority="other";
  await expect(toggleBuff(sheet,buff,true,1)).rejects.toMatchObject({code:"Unavailable"});
  game.authority="gm";
  await expect(toggleBuff({...sheet,isEditable:false},buff,true,1)).rejects.toMatchObject({code:"Unavailable"});
  buff.isOwner=false;
  await expect(toggleBuff(sheet,buff,true,1)).rejects.toMatchObject({code:"Unavailable"});
  buff.isOwner=true;
  buff._stats.modifiedTime++;
  await expect(toggleBuff(sheet,buff,true,1)).rejects.toMatchObject({code:"Conflict"});
  game.combats.push({getFlag:()=>[{phase:"applying"}],turns:[{actor}]});
  await expect(toggleBuff(sheet,buff,true,2)).rejects.toMatchObject({code:"Pending"});
  game.combats.length=0;
  const other=item("buff","shield");
  let release;
  buff.update.mockImplementationOnce(()=>new Promise(resolve=>{release=resolve;}));
  const inFlight=toggleBuff(sheet,buff,true,2);
  await expect(toggleBuff(sheet,other,true,1)).rejects.toMatchObject({code:"Conflict"});
  release(buff);
  await expect(inFlight).rejects.toMatchObject({code:"Uncertain"});
  const replacement=item("buff","bless");
  await expect(toggleBuff(sheet,buff,true,2)).rejects.toMatchObject({code:"Conflict"});
  expect(replacement.update).not.toHaveBeenCalled();
  expect(other.update).not.toHaveBeenCalled();
});
