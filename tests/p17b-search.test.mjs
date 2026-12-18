import { afterEach, expect, it, vi } from "vitest";
import { catalogById } from "../src/content/catalog";
import { searchCatalog } from "../src/content/search";
import { bilingualName } from "../src/content/view";
import { itemLines, pageLanguages } from "../src/content/page-language";
import { beginQuickDrag, nativeRow } from "../src/content/quick-actions";
import { orderLibrary, quickLimit } from "../src/content/quick";
import { dropTemplate } from "../src/character/drop";
import { decodeBarDrag } from "../src/hud/bars-state";

afterEach(()=>vi.unstubAllGlobals());
const collection=rows=>Object.assign(rows,{get:id=>rows.find(row=>row.id===id || row.collection===id)});
function fixture(options={}) {
  const gm={id:"gm",isGM:true,role:4},player={id:"player",isGM:false,role:1};
  vi.stubGlobal("CONST",{USER_ROLES:{GAMEMASTER:4}});
  vi.stubGlobal("game",{
    ready:true,user:gm,users:new Map([[gm.id,gm],[player.id,player]]),
    actors:collection([]),items:[],packs:collection([]),scenes:collection([]),combats:[],
    i18n:{lang:"en",localize:key=>key},settings:{get:(_,key)=>key==="labGM"?gm.id:undefined},
    ...options
  });
  return {gm,player};
}
const spellPack=(...ids)=>{
  const rows=ids.map(id=>catalogById.get(id)).map(e=>({_id:e.docId,name:e.en.name,type:"spell"}));
  return {collection:"pf1-reborn.spells",documentName:"Item",visible:true,testUserPermission:()=>true,getIndex:async()=>rows};
};
const item=(system={},extra={})=>{
  const id="ItemMock00000001";
  return {id,uuid:`Item.${id}`,name:"Hidden Flames",type:"gear",visible:true,parent:null,
    system:{summary:"Private lore",...system},testUserPermission:()=>true,getFlag:()=>undefined,...extra};
};
const npcRow=(_id,name,extra={})=>({_id,type:"npc",name,...extra});
const actorPack=(collection,rows,overrides={})=>({
  collection,documentName:"Actor",visible:true,ownership:{PLAYER:"OBSERVER"},
  testUserPermission:()=>true,getIndex:async()=>rows,getDocument:vi.fn(async id=>({
    id,uuid:`Compendium.${collection}.Actor.${id}`,type:"npc",name:rows.find(row=>row._id===id).name,
    visible:true,testUserPermission:()=>true,prototypeToken:{hidden:false},items:[],system:{secret:false},
    ...overrides[id]
  }))
});

it.each(["火球术 (Fireball)","火球术（fireball）","ＦＩＲＥＢＡＬＬ 火球术","火球术 Fireball"])(
  "matches %s through the actual catalog with a single bilingual label",async query=>{
    fixture({packs:collection([spellPack("fireball","light")])});
    const hits=await searchCatalog(query,{type:"spell",source:"pack"},{labels:true});
    expect(hits).toMatchObject([{contentId:"fireball",label:"火球术 (Fireball)"}]);
    expect(bilingualName(" 火球术（fireball） ","Fireball")).toBe("火球术 (Fireball)");
  });

it("switches the whole reference view to the original despite an en override, without mutating the item or language",()=>{
  const locales={en:{fireball:{description:"not the original"}},ja:{fireball:{description:"訳文"}}};
  fixture({settings:{get:(_,key)=>({contentLanguage:"cn",locales})[key]}});
  const e=catalogById.get("fireball"),s=item({contentId:e.contentId,summary:e.en.description},{type:"spell",name:e.en.name});
  const before=JSON.stringify(s);
  expect(pageLanguages("cn",Object.keys(locales))).toEqual(["cn","en","ja"]);
  const lines=itemLines(s,"en");
  expect(lines[0]).toBe("火球术 (Fireball)");
  expect(lines.join(" ")).toContain("Class / level:").toContain("wizard 3").toContain(e.en.description).not.toContain("not the original");
  expect(itemLines(s,"ja")).toContain("訳文");
  expect(JSON.stringify(s)).toBe(before);
  expect(game.settings.get("pf1-reborn","contentLanguage")).toBe("cn");
});
it("keeps the selected profession's circle before other circles and the popular view across them",async()=>{
  fixture({packs:collection([spellPack("fireball","magic-missile","light")])});
  const rows=await searchCatalog("",{type:"spell",book:"sorcerer",source:"pack"},{labels:true});
  expect(orderLibrary(rows,"sorcerer",3)[0].contentId).toBe("fireball");
  expect(orderLibrary(rows,"sorcerer",3,"circle").map(r=>r.contentId)).toEqual(["fireball"]);
  const cross=orderLibrary(rows,"sorcerer",3,"popular").map(r=>r.contentId);
  expect(cross).toContain("fireball");
  expect(cross).toContain("magic-missile");
  expect([quickLimit(1),quickLimit(18),quickLimit(100)]).toEqual([5,18,30]);
});

it("ranks all visible sources before the quick limit without changing SDK traversal order",async()=>{
  const pack=(collection,rows,allowed=true)=>({
    collection,documentName:"Item",visible:true,testUserPermission:()=>allowed,getIndex:async()=>rows
  });
  const row=(_id,name,system)=>({_id,name,type:"gear",system});
  const prefix=row("prefix","Prism Fragments");
  const early=Array.from({length:12},(_,i)=>row(`early${i}`,`Broken Prism ${i}`));
  const late=row("late","Prism");
  const {player}=fixture({packs:collection([
    pack("world.early",[...early,prefix,row("sealed","Prism",{identified:false})]),
    pack("world.private",[row("unreadable","Prism")],false),
    pack("world.late",[late])
  ])});
  game.user=player;
  const gear=(id,name,system={},extra={})=>item(system,{id,uuid:`Item.${id}`,name,...extra});
  const holder={id:"holder",uuid:"Actor.holder",type:"loot",name:"Display case",visible:true,
    system:{},items:[],testUserPermission:()=>true};
  holder.items=[gear("stock","Prism",{}, {parent:holder,uuid:`${holder.uuid}.Item.stock`})];
  const scene={id:"scene",tokens:collection([]),testUserPermission:()=>true};
  scene.tokens.push({id:"token",name:"Prism",actor:holder,actorId:holder.id,parent:scene,object:{isVisible:true}},
    {id:"hidden",name:"Prism",actor:holder,actorId:holder.id,parent:scene,object:{isVisible:false}});
  game.scenes=Object.assign(collection([scene]),{active:scene});
  game.actors=collection([holder]);
  game.items=[gear("secret","Prism",{identified:false,unidentifiedName:"Cloudy glass"}),
    gear("no-observer","Prism",{}, {testUserPermission:()=>false}),gear("world","Prism")];

  const filters={limit:5};
  const hits=await searchCatalog("Prism",filters,{labels:true,inventory:true,rankNames:true});
  expect(hits.map(({id,source,parentId})=>[id,source,parentId])).toEqual([
    ["late","pack",undefined],["world","world",undefined],["stock","world","holder"],["token","token",undefined],
    ["prefix","pack",undefined]
  ]);
  expect((await searchCatalog("Prism",filters)).map(h=>h.id)).toEqual(early.slice(0,5).map(r=>r._id));
});

it.each(["ＰＥＲＣＥＰＴＩＯＮ","察觉","察觉（Perception）","知覚"])(
  "prefers an exact skill name or locale alias for %s to an earlier partial match",async query=>{
    const skill=catalogById.get("skill-perception");
    const rows=Array.from({length:11},(_,i)=>({_id:`partial${i}`,name:`Greater ${query} ${i}`,type:"skill"}));
    const pack=(collection,rows)=>({collection,documentName:"Item",visible:true,testUserPermission:()=>true,getIndex:async()=>rows});
    const locales={ja:{[skill.contentId]:{name:"知覚",displayName:"知覚・試験"}}};
    fixture({settings:{get:(_,key)=>({contentLanguage:"ja",locales})[key]},packs:collection([
      pack("world.skills",rows),pack("pf1-reborn.content",[{_id:skill.docId,name:skill.en.name,type:"skill"}])
    ])});
    const hits=await searchCatalog(query,{type:"skill",limit:5},{labels:true,rankNames:true});
    expect(hits).toHaveLength(5);
    expect(hits[0]).toMatchObject({contentId:skill.contentId,name:"知覚・試験",label:"察觉 (Perception)"});
  });

it("rechecks a revoked pack and suppresses a hidden identity before search, actions, and chat",async()=>{
  const hidden=item({identified:false,unidentifiedName:"Cloudy glass",contentId:"gear-backpack",
    price:12345,product:{recipe:{spell:"fireball"}}});
  const pack=spellPack("fireball");
  fixture({items:[hidden],packs:collection([pack])});
  expect(await searchCatalog("Hidden Flames",{source:"world"},{labels:true,rankNames:true})).toEqual([]);
  const [row]=await searchCatalog("Cloudy glass",{source:"world"},{labels:true,rankNames:true});
  expect(row).toMatchObject({name:"Cloudy glass",unidentified:true});
  expect(JSON.stringify(row)).not.toMatch(/Hidden Flames|Private lore|gear-backpack|12345|fireball/);
  expect(dropTemplate(hidden)).toBe(false);
  const [spell]=await searchCatalog("fireball",{source:"pack"});
  pack.visible=false;
  await expect(nativeRow(spell.uuid,"pack")).resolves.toBeUndefined();
});

it("keeps hazard authority separate from visible loot and finds a late NPC without hydrating every row",async()=>{
  const {gm,player}=fixture();
  const actor=(id,type,name)=>({id,type,name,uuid:`Actor.${id}`,prototypeToken:{hidden:false},system:{secret:false},
    items:[],visible:true,testUserPermission:()=>true});
  game.actors=collection([actor("hazard","hazard","Clockwork trap"),actor("loot","loot","Supply crate")]);
  const rows=Array.from({length:173},(_,i)=>({_id:String(i+1).padStart(16,"0"),type:"npc",name:`Bestiary NPC ${i+1}`}));
  const pack={collection:"world.bestiary",documentName:"Actor",visible:true,testUserPermission:()=>true,
    getIndex:async()=>rows,getDocument:vi.fn(async id=>{
      const doc=actor(id,"npc",rows.find(row=>row._id===id).name);
      return {...doc,uuid:`Compendium.world.bestiary.Actor.${id}`};
    })};
  game.packs=collection([pack]);
  game.user=player;
  expect(await searchCatalog("",{type:"hazard",source:"world"})).toEqual([]);
  expect(await searchCatalog("",{type:"loot",source:"world"})).toMatchObject([{name:"Supply crate"}]);
  expect(await searchCatalog("Bestiary NPC 173",{type:"npc",source:"pack",limit:5})).toMatchObject([{name:"Bestiary NPC 173"}]);
  expect(pack.getDocument).toHaveBeenCalledExactlyOnceWith(rows[172]._id);
  game.user=gm;
  expect(await searchCatalog("",{type:"hazard",source:"world"})).toMatchObject([{name:"Clockwork trap"}]);
});

it("hydrates only the ranked page when one letter matches all 173 Actor rows",async()=>{
  const rows=Array.from({length:173},(_,i)=>npcRow(`moth${i}`,`Moth ${i}`));
  const pack=actorPack("world.bestiary",rows);
  fixture({packs:collection([pack])});
  const hits=await searchCatalog("m",{limit:5},{labels:true,rankNames:true});
  expect(hits.map(h=>h.id)).toEqual(rows.slice(0,5).map(r=>r._id));
  expect(pack.getDocument).toHaveBeenCalledTimes(5);
});

it("counts only confirmed matches toward the ranked page when CR is not in the index",async()=>{
  const rows=Array.from({length:25},(_,i)=>npcRow(`dragon${i}`,`Dragon ${i}`));
  const details=Object.fromEntries(rows.map((r,i)=>[r._id,{system:{creature:{challengeRating:i<12?1:10}}}]));
  const pack=actorPack("world.dragons",rows,details);
  fixture({packs:collection([pack])});
  const hits=await searchCatalog("Dragon",{type:"npc",challengeRating:10,limit:5},{rankNames:true});
  expect(hits.map(h=>h.id)).toEqual(rows.slice(12,17).map(r=>r._id));
  expect(pack.getDocument).toHaveBeenCalledTimes(17);
});

it.each(["Moth","飞蛾","飞蛾（Moth）","Moth 飞蛾"])(
  "hydrates a late exact Actor match for %s before earlier prefixes and substrings",async query=>{
    const partials=Array.from({length:8},(_,i)=>npcRow(`partial${i}`,`Spotted Moth ${i}`));
    const early=actorPack("world.early",[...partials,npcRow("prefix","Moth swarm")]);
    const late=actorPack("world.late",[
      ...partials.map(row=>npcRow(`${row._id}-late`,row.name)),npcRow("unrelated","Butterfly"),npcRow("exact","Moth")
    ]);
    const cn=Object.fromEntries([
      ...partials.map((row,i)=>[`actor:world.early:${row._id}`,{name:`斑点飞蛾 ${i}`}]),
      ...partials.map((row,i)=>[`actor:world.late:${row._id}-late`,{name:`斑点飞蛾 ${i}`}]),
      ["actor:world.early:prefix",{name:"飞蛾群"}],["actor:world.late:exact",{name:"飞蛾",displayName:"飞蛾・档案"}]
    ]);
    const {player}=fixture({packs:collection([early,late]),
      settings:{get:(_,key)=>key==="locales"?{cn}:undefined}});
    game.user=player;
    const hits=await searchCatalog(query,{limit:5},{labels:true,rankNames:true});
    expect(hits.map(h=>h.id)).toEqual(["exact","prefix",...partials.slice(0,3).map(r=>r._id)]);
    expect(late.getDocument).toHaveBeenCalledExactlyOnceWith("exact");
    expect(early.getDocument.mock.calls.flat()).toEqual(["prefix",...partials.slice(0,3).map(r=>r._id)]);
    expect(late.getDocument.mock.invocationCallOrder[0]).toBeLessThan(early.getDocument.mock.invocationCallOrder[0]);
  });

it("rechecks Actor documents, fills filtered slots, and bounds reads even when no document is public",async()=>{
  const rows=[npcRow("index-secret","Moth",{system:{secret:true}}),npcRow("hidden","Moth"),npcRow("stale","Moth"),
    ...Array.from({length:30},(_,i)=>npcRow(`visible${i}`,`Moth ${i}`))];
  const pack=actorPack("world.bestiary",rows,{hidden:{prototypeToken:{hidden:true}},stale:{name:"Butterfly"}});
  const {player}=fixture({packs:collection([pack])});
  game.user=player;
  const filters={limit:5},options={labels:true,rankNames:true};
  const hits=await searchCatalog("Moth",filters,options);
  const visible=rows.slice(3,8).map(r=>r._id);
  expect(hits.map(h=>h.id)).toEqual(visible);
  expect(pack.getDocument.mock.calls.flat()).toEqual(["hidden","stale",...visible]);

  pack.getDocument.mockClear();
  pack.getDocument.mockImplementation(async id=>({
    id,type:"npc",name:"Moth",visible:true,testUserPermission:()=>false,prototypeToken:{hidden:false},
    items:[],system:{secret:false}
  }));
  expect(await searchCatalog("Moth",filters,options)).toEqual([]);
  expect(pack.getDocument.mock.calls.length).toBeLessThanOrEqual(filters.limit+5);
});

it("encodes a shelf entry or actor as a routing-only drag, not a copyable native Item",()=>{
  fixture();
  vi.stubGlobal("foundry",{utils:{randomID:()=>"QuickDrag0000001"}});
  const transfers=new Map(),preventDefault=vi.fn();
  const event={dataTransfer:{setData:(type,value)=>transfers.set(type,value)},preventDefault};
  const source={id:"ItemMock00000001",name:"Goods",type:"gear",source:"world",uuid:"Item.ItemMock00000001"};
  beginQuickDrag(event,source);
  expect(decodeBarDrag(transfers.get("text/plain"),"world","gm")).toMatchObject({kind:"item",uuid:source.uuid});
  for (const row of [{...source,stock:true,parentId:"shop"},{...source,type:"npc",uuid:"Actor.A"}]) {
    beginQuickDrag(event,row);
    expect(JSON.parse(transfers.get("text/plain"))).toEqual({type:"PF1RebornQuickResult",pf1Quick:"QuickDrag0000001"});
    expect(decodeBarDrag(transfers.get("text/plain"),"world","gm")).toBeUndefined();
  }
  transfers.clear();
  beginQuickDrag(event,{...source,unidentified:true});
  expect(preventDefault).toHaveBeenCalledOnce();
  expect(transfers.size).toBe(0);
  expect(dropTemplate(item({identified:true}))).toBe(true);
  expect(dropTemplate(item({product:{recipe:{spell:"fireball"}}}))).toBe(false);
  expect(dropTemplate(item({}, {parent:{type:"loot"}}))).toBe(false);
  expect(dropTemplate(item({}, {getFlag:(_,flag)=>flag==="tradeGood"}))).toBe(false);
});
