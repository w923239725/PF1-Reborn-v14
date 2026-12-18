import { afterEach, expect, it, vi } from "vitest";
import { catalog, catalogById, packItem } from "../src/content/catalog";
import { featureGroup, naturalName } from "../src/content/ordering";
import { searchCatalog } from "../src/content/search";
import { bilingualName } from "../src/content/view";
import { itemLines, pageLanguages } from "../src/content/page-language";
import { beginQuickDrag, initQuickDrops, mapQuick, nativeRow } from "../src/content/quick-actions";
import { orderLibrary, quickFilters, quickLimit } from "../src/content/quick";
import { search } from "../src/library";
import { registerContentPack } from "../src/governance/registry";
import archetypes from "../integrations/pf1-reborn-apg/archetypes.json";
import options from "../integrations/pf1-reborn-apg/options.json";
import { dropTemplate } from "../src/character/drop";
import { decodeBarDrag } from "../src/hud/bars-state";

afterEach(()=>{vi.restoreAllMocks();vi.unstubAllGlobals();});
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
it("orders all circles from zero, reserving favorites for the two explicit ranking modes",async()=>{
  fixture({packs:collection([spellPack("fireball","magic-missile","light")])});
  const rows=await searchCatalog("",{type:"spell",book:"sorcerer",source:"pack"},{labels:true});
  expect(orderLibrary(rows,"sorcerer",3).map(r=>r.contentId)).toEqual(["light","magic-missile","fireball"]);
  expect(orderLibrary(rows,"sorcerer",3,"circle").map(r=>r.contentId)).toEqual(["fireball"]);
  const cross=orderLibrary(rows,"sorcerer",3,"popular").map(r=>r.contentId);
  expect(cross).toContain("fireball");
  expect(cross).toContain("magic-missile");
  expect([quickLimit(1),quickLimit(18),quickLimit(100)]).toEqual([5,18,30]);
});

it("drops stale casting filters on restore as well as when changing category or source",async()=>{
  const saved={source:"pack",book:"wizard",level:"3",mode:"popular"};
  const content={...spellPack(),collection:"pf1-reborn.content",getIndex:async()=>[
    packItem(catalogById.get("dodge")),packItem(catalogById.get("gear-club"))
  ]};
  fixture({packs:collection([spellPack("fireball"),content])});
  for (const kind of ["","feat","weapon","gear","class","race","trait","racial","classFeat","npc"]) {
    const state=quickFilters({...saved,kind},false);
    expect(state).toMatchObject({book:undefined,level:undefined,mode:"all",spell:false});
    const results=await searchCatalog("",state.args);
    const expected=kind==="feat"?["dodge"]:kind==="gear" || kind==="weapon"?["gear-club"]:
      !kind?["dodge","gear-club","fireball"]:[];
    expect(results.map(r=>r.contentId)).toEqual(expected);
  }
  const market=quickFilters({...saved,kind:"magic",source:"market"},false);
  expect(market.args).toEqual({source:"world",group:"magic"});
  expect(market.compatible).toBe(true);
  expect(quickFilters({...saved,kind:"spell",mode:"all",level:"0"},false).args)
    .toEqual({type:"spell",book:"wizard",level:0,source:"pack"});
  expect(quickFilters({...saved,kind:"spell"},true)).toMatchObject({mode:"popular",book:"wizard",level:undefined});
});

it("R2-L1 ignores lower unranked circles when breaking a favorite rank tie",async()=>{
  fixture({packs:collection([spellPack("darkvision","confusion")])});
  const rows=await search("",undefined,undefined,true);
  expect(rows.map(r=>r.rank)).toEqual([24,24]);
  expect(rows.map(r=>r.contentId)).toEqual(["confusion","darkvision"]);
});
it("M8 legacy level-only lookup sorts on matching bindings, not other classes' lower levels",async()=>{
  fixture({packs:collection([spellPack("resist-energy","barkskin","delay-poison")])});
  expect((await search("",undefined,2)).map(r=>r.contentId)).toEqual(["barkskin","delay-poison","resist-energy"]);
});
it("sorts numeric and Roman suffixes naturally and uses original spell names before limiting localized results",async()=>{
  expect(["IV","III","II","I","VII","10","V","VI","IX","VIII"].map(s=>`Spell ${s}`).sort(naturalName))
    .toEqual(["I","II","III","IV","V","VI","VII","VIII","IX","10"].map(s=>`Spell ${s}`));
  expect(naturalName("Bag (Type IX)","Bag (Type V)")).toBeGreaterThan(0);
  expect(naturalName("Charm 10","Charm 2")).toBeGreaterThan(0);
  const locales={ja:{light:{name:"AAA"}, "acid-splash":{name:"ZZZ"}}};
  fixture({packs:collection([spellPack("fireball","light","magic-missile","acid-splash")]),
    settings:{get:(_,key)=>({contentLanguage:"ja",locales})[key]}});
  const rows=await searchCatalog("",{book:"sorcerer",source:"pack",limit:2},{labels:true});
  expect(rows.map(r=>r.contentId)).toEqual(["acid-splash","light"]);
  expect(orderLibrary([...rows].reverse(),"sorcerer").map(r=>r.name)).toEqual(["ZZZ","AAA"]);
  const legacy=await search("","sorcerer");
  expect(legacy.map(r=>r.contentId)).toEqual(["acid-splash","light","magic-missile","fireball"]);
  expect(legacy.every(r=>!r.name.includes("#"))).toBe(true);
  expect((await search("","sorcerer",undefined,true)).map(r=>r.rank)).toEqual([8,15]);
});

it("filters logical feature groups without changing native Item types or classifying sealed identities",async()=>{
  const rows=[["race",""],["class",""],["feat",""],["trait",""],["trait","racial"],["feat","classFeat"],["feat","other"]]
    .map(([type,featureKind],i)=>item({featureKind},{type,id:`${i}`,uuid:`Item.${i}`,name:`Entry ${i}`}));
  rows.push(item({identified:false,featureKind:"racial"},{type:"trait"}));
  fixture({items:rows});
  for (const [i,group] of ["race","class","feat","trait","racial","classFeat","other"].entries()) {
    const hits=await searchCatalog("",{source:"world",group});
    expect(hits.map(r=>[r.id,r.type])).toEqual([[`${i}`,rows[i].type]]);
    expect(featureGroup(rows[i])).toBe(i<2?"other":group);
  }
});

it("classifies registered APG options and archetypes separately from base classes without changing their raw SDK type",async()=>{
  const sourcePack="pf1-reborn-apg";
  const entries=[archetypes[0],options[0],{type:"class",name:"Class",slug:"base"}].map((row,i)=>({
    pack:"items",contentId:`${sourcePack}--${row.slug}`,docId:`TestClassOption${i}`,type:row.type,
    en:{name:row.name,description:"Choice"},cn:{name:`选项${i}`,description:"资料"},
    ...(row.archetype && {archetype:row.archetype}),...(row.classOption && {classOption:row.classOption})
  }));
  const docs=entries.map(e=>({_id:e.docId,name:e.en.name,type:e.type,system:{contentId:e.contentId,sourcePack}}));
  const pack={...spellPack(),collection:`${sourcePack}.items`,getIndex:async()=>docs};
  fixture({packs:collection([pack]),modules:new Map([[sourcePack,{active:true}]])});
  const stop=registerContentPack({version:1,sourcePack,sourceBook:{id:"choices",en:"Choices",cn:"选项"},entries});
  try {
    const results=group=>searchCatalog("",{source:"pack",group});
    expect((await results("class")).map(h=>h.name)).toEqual(["Class"]);
    expect((await results("classFeat")).map(h=>h.name)).toEqual([archetypes[0].name,options[0].name]);
    expect(docs.map(featureGroup)).toEqual(["classFeat","classFeat","other"]);
    expect(await searchCatalog("",{source:"pack",type:"class"})).toHaveLength(3);
    pack.visible=false;
    expect(await results("classFeat")).toEqual([]);
  } finally {stop();}
});

it("separates every core equipment group before applying limits and keeps the raw gear subtype compatible",async()=>{
  const goods=catalog.filter(e=>e.type==="gear").map(packItem).reverse();
  const pack={...spellPack(),collection:"pf1-reborn.content",getIndex:async()=>goods};
  fixture({packs:collection([pack])});
  const seen=new Set();
  for (const [group,count] of Object.entries({weapon:82,armor:12,shield:6,accessory:3,magic:93,consumable:9,supply:115})) {
    const args={group,source:"pack",limit:200};
    const hits=await searchCatalog("",args);
    expect(hits).toHaveLength(count);
    hits.forEach(r=>seen.add(r.id));
    expect((await searchCatalog("",{...args,limit:1}))[0].id).toBe(hits[0].id);
  }
  expect(seen.size).toBe(320);
  expect(await searchCatalog("",{source:"pack",subtype:"gear",limit:200})).toHaveLength(124);
});

it("sorts the complete Actor index by fractional CR and natural English name before bounded permission checks",async()=>{
  const rows=[["hidden","Ant",0],["giant","Giant",9],["old","Moth IX",0.5],["new","Moth II",0.5],["rat","Rat",0.25]]
    .map(([id,name,challengeRating])=>npcRow(id,name,{system:{secret:false,creature:{challengeRating}}}));
  const docs=Object.fromEntries(rows.map(row=>[row._id,{system:row.system}]));
  docs.hidden.prototypeToken={hidden:true};
  const pack=actorPack("world.bestiary",rows,docs);
  const {player}=fixture({packs:collection([pack])});
  game.user=player;
  const hits=await searchCatalog("",{source:"pack",type:"npc",limit:2},{labels:true,rankNames:true});
  expect(hits.map(h=>h.id)).toEqual(["rat","new"]);
  expect(pack.getDocument.mock.calls.flat()).toEqual(["hidden","rat","new"]);
});

it("ranks visible sources before the quick limit without imposing relevance on SDK results",async()=>{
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
    expect(hits.map(h=>h.id)).toEqual(["exact","prefix","partial0","partial0-late","partial1"]);
    expect(late.getDocument.mock.calls.flat()).toEqual(["exact","partial0-late"]);
    expect(early.getDocument.mock.calls.flat()).toEqual(["prefix","partial0","partial1"]);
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

it("preserves the actor at drag start through both map drop routes, including browse-only and global fallback",async()=>{
  const {gm}=fixture({settings:{get:(_,key)=>key==="economy"}});
  const actor=id=>({id,type:"character",isOwner:true,visible:true,testUserPermission:()=>true,system:{}});
  const assigned=actor("assigned"),chosen=actor("chosen");
  game.actors.push(assigned,chosen);gm.character=assigned;
  const listeners={},info=vi.fn(),error=vi.fn();
  vi.stubGlobal("ui",{notifications:{info,error}});
  vi.stubGlobal("Hooks",{on:(key,fn)=>{listeners[key]=fn;}});
  vi.stubGlobal("document",{addEventListener:(key,fn)=>{listeners[key]=fn;}});
  vi.stubGlobal("canvas",{canvasCoordinatesFromClient:p=>p});
  vi.stubGlobal("foundry",{utils:{randomID:()=>"opaque",escapeHTML:String},applications:{api:{DialogV2:{input:async()=>null}}}});
  const orders=await import("../src/economy/shop/orders");
  const shelf=vi.spyOn(orders,"shelf").mockResolvedValue({name:"Shop",buy:[{key:"rope",name:"Rope",state:"buy",price:100}]});
  const row={type:"gear",stock:true,market:{shop:"shop",key:"rope"}};
  initQuickDrops();
  for (const route of ["hook","board"]) {
    for (const preferred of [null,chosen,undefined]) {
      info.mockClear();shelf.mockClear();
      const data=new Map(),transfer={setData:(k,v)=>data.set(k,v),getData:k=>data.get(k)};
      beginQuickDrag({dataTransfer:transfer},row,preferred);
      const text=transfer.getData("text/plain");
      expect(text).not.toMatch(/assigned|chosen/);
      if (route==="hook") listeners.dropCanvasData(canvas,{...JSON.parse(text),x:1,y:2});
      else listeners.drop({target:{closest:s=>s==="#board"},dataTransfer:transfer,clientX:1,clientY:2,
        preventDefault(){},stopImmediatePropagation(){}});
      await new Promise(resolve=>setImmediate(resolve));
      if (preferred===null) {
        expect.soft(info).toHaveBeenCalledOnce();
        expect.soft(shelf).not.toHaveBeenCalled();
      } else expect.soft(shelf).toHaveBeenCalledExactlyOnceWith("shop",preferred?.id??assigned.id);
    }
  }
  expect(error).not.toHaveBeenCalled();
});

it.each(["spell","template","gm-choice"])("keeps a browse-only %s map drop out of the assigned PC's summon workbench",async route=>{
  const scene={tokens:[],dimensions:{sceneRect:{contains:()=>true}}};
  const {gm,player}=fixture({scenes:Object.assign([scene],{active:scene})});
  const info=vi.fn();
  vi.stubGlobal("ui",{notifications:{info}});
  vi.stubGlobal("canvas",{scene});
  vi.stubGlobal("foundry",{utils:{escapeHTML:String},applications:{api:{DialogV2:{input:async()=>({placement:"summon"}),confirm:async()=>false}}}});
  const pc={id:"hero",type:"character",isOwner:true,visible:true,system:{spellSlots:{}},testUserPermission:()=>true,getFlag:()=>undefined};
  game.user=route==="gm-choice"?gm:player;
  game.user.character=pc;game.actors.push(pc);
  const source=route==="spell"?item({contentId:"summon-monster-i"},{type:"spell"}):
    {...pc,id:"creature",uuid:"Actor.creature",type:"npc",isOwner:false,getFlag:(_,key)=>key==="formTemplate"};
  if (route==="spell") game.items.push(source);else game.actors.push(source);
  const row={id:source.id,uuid:source.uuid,name:"Call",type:source.type,source:"world"};
  vi.spyOn(await import("../src/content/search"),"searchCatalog").mockResolvedValue([row]);
  await mapQuick(row,canvas,{x:10,y:20},null);
  expect(info).toHaveBeenCalledWith(expect.stringContaining("Select an acting character"));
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
