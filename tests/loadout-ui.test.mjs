import { afterEach, expect, it, vi } from "vitest";
import { initLoadouts, switchLoadout } from "../src/character/loadout";
import { defaultLoadout } from "../src/rules/loadout";
import { migratedProfiles } from "../src/exchange/equipment";
import { legacyItem } from "../src/exchange/legacy-items";

afterEach(()=>vi.unstubAllGlobals());

const id = "FixtureAttack001";
const scheme = {name:"Bow <demo>",style:"bow",ability:"manual",bonus:"9",type:"piercing",
  enhancement:"2",tag_magic:true,tag_silver:true,count:"2",faces:"6",flat:"-1",threshold:"19",
  multiplier:"3",reach:"10",minimum:"5",range:"100",partsCount:"6"};
const parts = ["physical","precision","acid","cold","electricity","sonic"].map((type,i)=>
  ({type,count:i+1,faces:6,flat:i}));
const partInputs = Object.fromEntries(parts.flatMap((p,i)=>Object.entries(p).map(([field,value])=>
  [`part${i+1}${field[0].toUpperCase()+field.slice(1)}`,String(value)])));
const savedScheme = {id,name:"Bow <demo>",style:"bow",ability:"manual",bonus:9,type:"piercing",enhancement:2,
  tags:["magic","silver"],count:2,faces:6,flat:-1,threshold:19,multiplier:3,reach:10,minimum:5,range:100,parts};

function fixture(initial = defaultLoadout) {
  const a = {id:"actor",uuid:"Actor.actor",name:"Rin",items:[],isOwner:true,isToken:false,token:null,
    system:{loadout:structuredClone(initial)},toObject:()=>({system:a.system}),
    update:vi.fn(async patch=>{a.system.loadout=structuredClone(patch["system.loadout"]);return a;})};
  const gm = {id:"gm",isGM:true,active:true};
  const input = vi.fn(), confirm = vi.fn();
  const notifications = {error:vi.fn()};
  const hook = vi.fn();
  vi.stubGlobal("game",{user:gm,users:new Map([[gm.id,gm]]),actors:new Map([[a.id,a]]),
    combats:[],socket:{connected:true},settings:{get:(_scope,key)=>key==="labGM"?gm.id:{}},
    i18n:{lang:"en",localize:key=>key}});
  vi.stubGlobal("Hooks",{on:hook});
  vi.stubGlobal("ui",{notifications});
  vi.stubGlobal("foundry",{applications:{api:{DialogV2:{input,confirm}}},
    utils:{randomID:()=>id,escapeHTML:s=>s.replaceAll("&","&amp;").replaceAll("<","&lt;")
      .replaceAll(">","&gt;").replaceAll('"',"&quot;")}});
  initLoadouts();
  function render(actor=a) {
    const ownerDocument = {createElement:()=>({
      ownerDocument,children:[],dataset:{},append(el){this.children.push(el);},
      get lastElementChild(){return this.children.at(-1);},
      addEventListener(_type,listener){this.click=listener;}
    })};
    const card = ownerDocument.createElement("section");
    card.querySelector = ()=>card.children.find(el=>"rebornLoadouts" in el.dataset);
    const html = {ownerDocument,querySelector:selector=>selector===".reborn-card"?card:undefined};
    hook.mock.calls.find(([event])=>event==="renderCreatureSheet")[1]({actor},html);
    return card.children[0]?.children??[];
  }
  return {a,gm,input,confirm,render};
}

it("adds and edits a scheme, saves actor settings, switches, and clears the active ID on deletion",async()=>{
  const {a,input,confirm,render} = fixture();
  const [status,manage,switcher] = render();
  expect(status.textContent).toContain("Inactive");
  expect([manage.dataset.reborn,switcher.dataset.reborn]).toEqual(["loadout","switchLoadout"]);

  input.mockResolvedValueOnce({action:"add"}).mockResolvedValueOnce({...scheme,...partInputs});
  await manage.click();
  expect(a.system.loadout).toEqual({...defaultLoadout,profiles:[savedScheme]});
  expect(input.mock.calls[1][0].content).toContain('name="part6Flat"');

  input.mockResolvedValueOnce({active:id});
  await switcher.click();
  expect(input.mock.calls[2][0].content).toContain("Bow &lt;demo&gt;");
  expect(render()[0].textContent).toContain("Bow <demo>");

  input.mockResolvedValueOnce({action:"edit",profile:id})
    .mockResolvedValueOnce({...scheme,...partInputs,name:"Edited bow",partsCount:"0"});
  await manage.click();
  expect(a.system.loadout).toEqual({...defaultLoadout,active:id,profiles:[{...savedScheme,name:"Edited bow",parts:[]}]});

  input.mockResolvedValueOnce({action:"settings"}).mockResolvedValueOnce({bab:"7",bypass:"coldIron"});
  await manage.click();
  expect(a.system.loadout).toMatchObject({active:id,bab:7,bypass:"coldIron"});

  input.mockResolvedValueOnce({action:"delete",profile:id});
  confirm.mockResolvedValueOnce(true);
  await manage.click();
  expect(a.system.loadout).toEqual({active:"",profiles:[],bab:7,bypass:"coldIron",bypassOr:"none",
    criticalImmune:false,precisionImmune:false});
  expect(a.update).toHaveBeenCalledTimes(5);
});

it.each([4,0])("R3-M2: editing a migrated rating %i bow keeps its linkage until changed to melee",async cap=>{
  const old={equipped:true,carried:true,weaponSubtype:"ranged",tags:["Composite"],actions:[{
    actionType:"rwak",ability:{attack:"dex",damage:"str",max:cap},range:{value:110,units:"ft"},
    damage:{parts:[["1d8","piercing"]]}}]};
  const row={uuid:"Actor.demo.Item.bow",kind:"Item",subtype:"weapon",name:"Composite Longbow",
    item:{count:1,weight:3,equipped:true,legacy:legacyItem({type:"weapon",name:"Composite Longbow"},old,[])}};
  const npcScores={str:16,dex:14};
  const [bow]=migratedProfiles([row],{stats:{bab:4},attributes:npcScores},"fixed",[]);
  const {a,input,render}=fixture({...defaultLoadout,active:bow.id,profiles:[bow],bab:4});
  const edit=async style=>{
    input.mockResolvedValueOnce({action:"edit",profile:bow.id}).mockResolvedValueOnce({
      ...bow,style,name:"Renamed",partsCount:"0",range:style==="bow"?110:0,
      strengthDamage:false,compositeCap:99,composite:false});
    await render()[1].click();
    return a.system.loadout.profiles[0];
  };
  const saved=await edit("bow");
  expect.soft(saved).toMatchObject({name:"Renamed",strengthDamage:true,composite:true,compositeCap:cap});
  Object.assign(foundry,{abstract:{TypeDataModel:class{}},data:{fields:{}}});
  const {CreatureData}=await import("../src/models");
  const raw={...a.system,npcScores,magic:{},attack:{base:0},damage:{count:1,faces:6,flat:0},
    defenses:{},battle:{reach:5,minimum:5},ac:10,initiative:0};
  const read=entries=>{
    const actor={...a,system:{...structuredClone(raw),timed:{entries}}};
    CreatureData.prototype.prepareDerivedData.call({parent:actor,_source:raw});
    return [actor.system.attack.base,actor.system.damage.flat];
  };
  const initial=cap===4?[4,3]:[6,0];
  expect(read([])).toEqual(initial);
  expect.soft(read([{kind:"spell",key:"bulls-strength",id:"0000000000000001",level:3,end:300}])).toEqual([6,cap]);
  expect(read([])).toEqual(initial);
  const melee=await edit("main");
  expect(melee.style).toBe("main");
  for(const k of ["strengthDamage","composite","compositeCap"])expect(melee).not.toHaveProperty(k);
});

it("clears stale DR alternatives and immunities when saving DR/—",async()=>{
  const {a,input,render}=fixture({...defaultLoadout,bypass:"bludgeoning",bypassOr:"coldIron",precisionImmune:true,criticalImmune:true});
  input.mockResolvedValueOnce({action:"settings"}).mockResolvedValueOnce({bab:"6",bypass:"none",bypassOr:"coldIron"});
  await render()[1].click();
  expect(a.system.loadout).toMatchObject({bypass:"none",bypassOr:"none",precisionImmune:false,criticalImmune:false});
});
it("deactivates without deleting schemes and ignores canceled dialogs",async()=>{
  const initial = {...defaultLoadout,active:id,profiles:[savedScheme]};
  const {a,input} = fixture(initial);
  input.mockResolvedValueOnce(null).mockResolvedValueOnce({active:""});
  await switchLoadout(a);
  expect(a.update).not.toHaveBeenCalled();
  await switchLoadout(a);
  expect(a.system.loadout).toEqual({...initial,active:""});
});

it("shows only the active scheme to non-writers and refuses writes to unlinked or detached actors",async()=>{
  const {a,gm,input,render} = fixture({...defaultLoadout,active:id,profiles:[savedScheme]});
  gm.isGM=false;
  expect(render().map(node=>node.textContent)).toEqual(["Active attack scheme: Bow <demo>"]);
  expect(render({...a,isOwner:false})).toEqual([]);
  expect(render({...a,system:{...a.system,secret:true}})).toEqual([]);
  expect(render({...a,prototypeToken:{hidden:true}})).toEqual([]);
  await expect(switchLoadout(a)).rejects.toThrow("Unavailable");
  gm.isGM=true;
  const synthetic = {...a,isToken:true,token:{actorLink:false}};
  expect(render(synthetic)).toHaveLength(1);
  await expect(switchLoadout(synthetic)).rejects.toThrow("Conflict");
  await expect(switchLoadout({...a})).rejects.toThrow("Conflict");
  expect(input).not.toHaveBeenCalled();
  expect(a.update).not.toHaveBeenCalled();
});

it("rejects stale selections and IDs not present in the actor loadout",async()=>{
  const {a,input} = fixture({...defaultLoadout,profiles:[savedScheme]});
  input.mockImplementationOnce(async()=>{
    a.system.loadout.bab=1;
    return {active:id};
  }).mockResolvedValueOnce({active:"UnknownAttack001"});
  await expect(switchLoadout(a)).rejects.toThrow("Conflict");
  await expect(switchLoadout(a)).rejects.toThrow("Invalid");
  expect(a.update).not.toHaveBeenCalled();
});

it("rejects a second activation while another loadout write is in flight",async()=>{
  const {a,input} = fixture({...defaultLoadout,profiles:[savedScheme]});
  const entered = Promise.withResolvers(), release = Promise.withResolvers();
  const update = a.update.getMockImplementation();
  a.update.mockImplementationOnce(async patch=>{
    entered.resolve();
    await release.promise;
    return update(patch);
  });
  input.mockResolvedValue({active:id});
  const first = switchLoadout(a);
  await entered.promise;
  try {
    await expect(switchLoadout(a)).rejects.toThrow("Conflict");
  } finally {
    release.resolve();
    await first;
  }
  expect(a.update).toHaveBeenCalledTimes(1);
  expect(a.system.loadout.active).toBe(id);
});
