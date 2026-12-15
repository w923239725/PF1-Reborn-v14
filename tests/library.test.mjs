import { afterEach, expect, it, vi } from "vitest";
import { search } from "../src/library";
import { byId } from "../src/spells/catalog";
import { catalogById } from "../src/content/catalog";
import { growthLabel, itemView } from "../src/content/view";
import cn from "../public/lang/cn.json";

afterEach(() => vi.unstubAllGlobals());

it.each(["greatFortitude","craftArms","scribeScroll","brewPotion"])("finds both Chinese names for %s on the catalog and level history",async key=>{
  const entry=catalogById.get(key);
  const primary=entry.cn.name;
  const old=cn.Reborn.Hero.alias[key]??cn.Reborn.Hero.craftAlias[key];
  const actor={name:"PC",id:"test",visible:true,isOwner:true,testUserPermission:()=>true,
    system:{build:{steps:[{feats:[key]}]}},items:[]};
  const pack={collection:"pf1-reborn.content",visible:true,documentName:"Item",testUserPermission:()=>true,
    getIndex:async()=>[{_id:entry.docId,name:entry.en.name,type:"feat"}]};
  vi.stubGlobal("game",{user:{isGM:true},actors:[actor],packs:[pack],items:[],settings:{get:()=>undefined},
    i18n:{lang:"cn",localize:k=>k.split(".").reduce((o,p)=>o?.[p],cn)??k}});
  expect(old).not.toBe(primary);
  expect(cn.Reborn.Hero[key]).toBe(primary);
  if(key!=="greatFortitude") expect(cn.Reborn.Economy[key]).toBe(primary);
  expect(growthLabel(key)).toBe(primary);
  expect(itemView({type:"feat",name:old,system:{contentId:key}}).name).toBe(primary);
  for(const query of [primary,old]) {
    const results=await search(query);
    expect(results.map(r=>r.name)).toEqual([expect.stringContaining(primary),`PC · ${primary}`]);
  }
});

it("excludes secret, hidden-token and hidden-combatant actors including their inventory and granted feats", async()=>{
  const actor = {name:"Rowan",id:"x",visible:true,isOwner:true,testUserPermission:()=>true,
    system:{secret:false,build:{steps:[{feats:["dodge"]}]}},
    items:[{type:"gear",name:"Seal",visible:true,testUserPermission:()=>true}]};
  const token = {actorId:"x",hidden:false};
  const combatant = {actor,token,hidden:false};
  const actors = [actor];
  actors.get = ()=>actor;
  vi.stubGlobal("game",{user:{isGM:false},actors,items:[],packs:[],scenes:[{tokens:[token]}],
    combats:[{turns:[combatant]}],i18n:{localize:k=>k},settings:{get:()=>undefined}});
  const rows = await search("Rowan");
  expect(rows).toHaveLength(1);
  expect(await search("Seal")).toHaveLength(1);
  for (const [obj,k] of [[actor.system,"secret"],[token,"hidden"],[combatant,"hidden"]]) {
    obj[k]=true;
    expect((await search("")).some(r=>r.name.includes("Rowan"))).toBe(false);
    await expect(rows[0].open()).rejects.toThrow("Permission changed");
    obj[k]=false;
  }
});

it("checks access before fetching an index, after it returns and before opening results", async () => {
  const spell = byId.get("cure-light-wounds");
  const pack = {collection:"pf1-reborn.spells",documentName:"Item",visible:true,testUserPermission:()=>true,
    getIndex:vi.fn(async()=>[{_id:spell.docId,name:spell.name}]),getDocument:vi.fn()};
  const denied = {...pack,collection:"private",testUserPermission:()=>false,getIndex:vi.fn()};
  const secret = {visible:true,testUserPermission:()=>false,get name(){ throw Error("Read before permission"); }};
  vi.stubGlobal("game",{user:{id:"pc"},i18n:{lang:"en",localize:k=>k},settings:{get:()=>({})},
    actors:[secret],items:[],packs:[denied,pack]});
  const rows = await search("治疗轻伤");
  expect(rows.map(r=>r.name)).toEqual([expect.stringContaining("Cure Light Wounds")]);
  expect(denied.getIndex).not.toHaveBeenCalled();
  pack.visible = false;
  await expect(rows[0].open()).rejects.toThrow("Permission changed");
  expect(pack.getDocument).not.toHaveBeenCalled();
  pack.visible = true;
  pack.getDocument.mockResolvedValueOnce({visible:true,testUserPermission:()=>false});
  await expect(rows[0].open()).rejects.toThrow("Unavailable");
  pack.getIndex.mockImplementationOnce(async()=>{pack.visible=false;return [{_id:spell.docId,name:spell.name}];});
  expect(await search("cure")).toEqual([]);
});

it("checks hidden prototypes, unresolved combatant ids, and a companion's hidden master",async()=>{
  const visible = {visible:true,testUserPermission:()=>true};
  const master = {...visible,id:"m",name:"Fen",prototypeToken:{hidden:true},system:{}};
  const pet = {...visible,id:"p",name:"Fen · Wolf",system:{bond:{master:"m"}}};
  const actors = [master,pet];
  actors.get=id=>actors.find(a=>a.id===id);
  const combatants=[];
  vi.stubGlobal("game",{user:{isGM:false},actors,items:[],packs:[],scenes:[],
    combats:[{turns:[],combatants}],i18n:{localize:k=>k}});
  expect(await search("Fen")).toEqual([]);
  master.prototypeToken.hidden=false;
  expect(await search("Fen")).toHaveLength(2);
  combatants.push({actorId:"m",hidden:true});
  expect(await search("Fen")).toEqual([]);
  combatants.length=0;
  master.system.secret=true;
  expect(await search("Fen")).toEqual([]);
});

it("skips a failed third-party index without losing authorized world results", async () => {
  const error = vi.spyOn(console,"warn").mockImplementation(()=>{});
  const warn = vi.fn();
  vi.stubGlobal("ui",{notifications:{warn}});
  vi.stubGlobal("game",{user:{id:"pc"},i18n:{localize:k=>k},settings:{get:()=>({})},
    actors:[{visible:true,testUserPermission:()=>true,name:"Wisp",system:{}}],items:[],scenes:[],combats:[],
    packs:[{documentName:"Item",visible:true,testUserPermission:()=>true,getIndex:async()=>{throw Error("Unavailable")}}]});
  expect((await search("wisp")).map(r=>r.name)).toEqual([expect.stringContaining("Wisp")]);
  expect(warn).toHaveBeenCalledOnce();
  error.mockRestore();
});
