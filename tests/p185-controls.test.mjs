import {afterEach,beforeAll,expect,it,vi} from "vitest";

beforeAll(async()=>{
  vi.stubGlobal("foundry",{documents:{Combat:class{}}});
  await import("../src/sheet/index");
  await import("../src/content/quick");
},20000);

afterEach(()=>{vi.restoreAllMocks();vi.unstubAllGlobals();});

function client() {
  const elements=[],hooks={};
  const doc=Object.assign(new EventTarget(),{head:{querySelector:()=>true},createElement(tag){
    const el=Object.assign(new EventTarget(),{tagName:tag.toUpperCase(),dataset:{},children:[],isConnected:true,ownerDocument:doc,
      style:{setProperty(){}},setAttribute(){},removeAttribute(){},focus(){doc.activeElement=this;},select(){},remove(){},
      append(...nodes){this.children.push(...nodes);},replaceChildren(...nodes){this.children=nodes;},
      querySelectorAll(){return [];},querySelector(){return null;}});
    elements.push(el);
    return el;
  }});
  const root=doc.createElement("section");
  root.parentElement={querySelector:()=>({})};
  vi.stubGlobal("document",doc);
  vi.stubGlobal("window",{innerWidth:1200});
  vi.stubGlobal("Hooks",{on:(key,fn)=>{hooks[key]=fn;},off(){}});
  vi.stubGlobal("foundry",{documents:{Combat:class{}},utils:{randomID:()=>"random"},applications:{api:{DialogV2:class extends EventTarget {
    element={querySelector:()=>root};
    async render(){}
    async close(){this.dispatchEvent(new Event("close"));}
  }}}});
  const actor={id:"pc",name:"Hero",type:"character",visible:true,isOwner:true,testUserPermission:()=>true,system:{spellSlots:{}}};
  const actors=[actor];actors.get=id=>actors.find(a=>a.id===id);
  vi.stubGlobal("game",{ready:true,user:{id:"gm",isGM:true,character:actor},actors,packs:[],scenes:[],combats:[],items:[],
    modules:new Map(),settings:{settings:new Map(),register(){},get:(_,key)=>key==="labGM"?"gm":undefined},i18n:{lang:"en",localize:k=>k}});
  return {root,elements,hooks,actor};
}

it("never selects an assigned PC or a same-ID world prototype when browsing from an unsupported sheet",async()=>{
  const {actor,elements}=client();
  const {openQuickSearch}=await import("../src/content/quick");
  const actions=await import("../src/content/quick-actions");
  const drag=vi.spyOn(actions,"beginQuickDrag").mockImplementation(()=>{});
  const catalog=await import("../src/content/search");
  vi.spyOn(catalog,"searchCatalog").mockResolvedValue([{type:"gear",stock:true,source:"world",name:"Rope"}]);
  const info=vi.fn();
  vi.stubGlobal("ui",{notifications:{info}});
  for (const target of [{...actor,id:"chest",type:"loot"},{...actor,id:"npc",type:"npc"},{...actor,isToken:true},actor]) {
    await openQuickSearch(undefined,{type:"gear",target});
    const targetField=elements.findLast(e=>e.dataset.quickFilter==="actor");
    expect.soft(targetField.value).toBe(target===actor?actor.id:"");
  }
  const other={...actor,id:"other",name:"Other"};
  game.actors.push(other);
  const writes=vi.spyOn(Map.prototype,"set");
  const opening=openQuickSearch(undefined,{type:"gear",target:{...actor,id:"other-chest",type:"loot"}});
  const remembered=writes.mock.calls.some(([,v])=>v?.kind==="gear" && v.source==="pack" && v.page===0);
  writes.mockRestore();
  await opening;
  expect.soft(remembered).toBe(false);
  const target=elements.findLast(e=>e.dataset.quickFilter==="actor");
  const list=elements.findLast(e=>e.dataset.quickResults!==undefined);
  await vi.waitFor(()=>expect(list.children).toHaveLength(1));
  const row=list.children[0];
  row.dispatchEvent(new Event("dragstart"));
  expect.soft(drag.mock.lastCall[2]).toBeNull();
  target.value=other.id;
  target.dispatchEvent(new Event("change"));
  await vi.waitFor(()=>expect(list.children[0]).toBeDefined());
  list.children[0].dispatchEvent(new Event("dragstart"));
  expect.soft(drag.mock.lastCall[2]).toBe(other);
  await actions.acquireQuick({},"card",{actor:null});
  expect(info).toHaveBeenCalledWith(expect.stringContaining("Select an acting character"));
});

it("refreshes open sheets after HP policy, wounds and delayed encounter epoch updates and handles signed input only once",async()=>{
  const {root,elements,hooks,actor}=client();
  const projection=await import("../src/sheet/actor");
  const {initSheetBlueprints}=await import("../src/sheet/index");
  const submit=vi.fn();
  const build=vi.spyOn(projection,"buildActorViewModel").mockReturnValue({"vitals-hp":{fields:{
    hpCurrent:{text:"-3",input:"number",run:submit},hpTemp:{text:"0",input:"number",min:0,run:submit}
  }}});
  initSheetBlueprints();
  const sheet={actor,close:vi.fn()};
  hooks.renderCreatureSheet(sheet,{querySelector:()=>root});
  const [hp,temp]=elements.filter(el=>el.tagName==="INPUT");
  hp.dispatchEvent(new Event("blur"));
  expect(submit).not.toHaveBeenCalled();
  hp.value="-3";hp.dispatchEvent(new Event("input"));
  hp.dispatchEvent(new Event("change"));await Promise.resolve();hp.dispatchEvent(new Event("blur"));
  expect.soft(submit).toHaveBeenCalledExactlyOnceWith("-3");
  hp.focus();
  for (const deltaY of [1,-1]) hp.dispatchEvent(Object.assign(new Event("wheel"),{deltaY}));
  hp.dispatchEvent(new Event("blur"));
  expect(submit).toHaveBeenCalledOnce();
  temp.focus();
  temp.dispatchEvent(Object.assign(new Event("wheel"),{deltaY:1}));
  expect.soft(temp.value).toBe("0");
  for (const key of ["hpPermission","woundsPC","woundsNPC","encounterEpoch"]) {
    build.mockClear();
    hooks.updateSetting({key:`pf1-reborn.${key}`});
    expect.soft(build,key).toHaveBeenCalledOnce();
  }
  actor.isToken=true;
  actor.token={id:"synthetic",actor,parent:{tokens:new Map()}};
  actor.token.parent.tokens.set(actor.token.id,actor.token);
  build.mockClear();
  hooks.updateToken(actor.token,{delta:{system:{hp:{value:-6}}}});
  expect(build).toHaveBeenCalledOnce();
  build.mockClear();
  hooks.updateToken(actor.token,{"-=delta":null});
  expect.soft(build).toHaveBeenCalledOnce();
  build.mockClear();
  hooks.updateActorDelta?.({parent:{...actor.token}});
  hooks.updateActorDelta?.({});
  expect(build).not.toHaveBeenCalled();
  hooks.updateActorDelta?.({parent:actor.token});
  expect(build).toHaveBeenCalledOnce();
  hooks.closeCreatureSheet(sheet);
});
