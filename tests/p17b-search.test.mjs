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
    ready:true,user:gm,actors:collection([]),items:[],packs:collection([]),scenes:collection([]),combats:[],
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

it("rechecks a revoked pack and suppresses a hidden identity before search, actions, and chat",async()=>{
  const hidden=item({identified:false,unidentifiedName:"Cloudy glass",contentId:"gear-backpack",
    price:12345,product:{recipe:{spell:"fireball"}}});
  const pack=spellPack("fireball");
  fixture({items:[hidden],packs:collection([pack])});
  expect(await searchCatalog("Hidden Flames",{source:"world"},{labels:true})).toEqual([]);
  const [row]=await searchCatalog("Cloudy glass",{source:"world"},{labels:true});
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
