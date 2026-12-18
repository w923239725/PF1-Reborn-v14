import { afterEach, beforeAll, expect, it, vi } from "vitest";
import { character } from "../src/character/actor";
import { deriveBooks } from "../src/character/daily";
import { initDrops } from "../src/character/drop";
import { revert } from "../src/character/wizard";
import { byId } from "../src/spells/catalog";
import { catalogById, packItem } from "../src/content/catalog";
import { registerContentPack } from "../src/governance/registry";

const scope = "pf1-reborn";
const flush = () => new Promise(resolve=>setImmediate(resolve));
let render;
beforeAll(()=>{
  const on = vi.fn((_,callback)=>{render=callback;});
  vi.stubGlobal("Hooks",{on});
  initDrops();
  initDrops();
  expect(on).toHaveBeenCalledExactlyOnceWith("renderCreatureSheet",expect.any(Function));
  vi.unstubAllGlobals();
});
afterEach(()=>vi.unstubAllGlobals());

const step = job => ({job,die:6,choice:"",ranks:{},variants:[],feats:[]});
const build = (...jobs) => ({
  version:1,race:"human",flexible:"con",scores:{str:10,dex:10,con:10,int:16,wis:16,cha:16},
  steps:jobs.map(step)
});
const rule = {kind:"bonus",when:"always",target:"attack",amount:2,type:"morale",ability:"str",reason:"Table bonus"};

function fixture(hero=null,spellSlots={}) {
  const gm={id:"gm",isGM:true,active:true};
  const player={id:"player",isGM:false,active:true};
  const other={id:"other",isGM:false,active:true};
  const notices={info:vi.fn(),warn:vi.fn(),error:vi.fn()};
  const whisper=vi.fn(async()=>({id:"message"}));
  const world = new Map(), packs = new Map(), docs=new Map();
  const fromUuid=vi.fn(async uuid=>docs.get(uuid));
  const source = (type,name,system={},options={})=>{
    const id=options.id??String(docs.size+1).padStart(16,"0");
    const uuid=options.pack ? `Compendium.${options.pack}.Item.${id}` : `Item.${id}`;
    const flags=options.flags??{};
    const item={documentName:"Item",id,uuid,type,name,system,visible:true,parent:null,flags,
      effects:[{changes:[{key:"system.hp.value",value:"999"}]}],img:"https://private.invalid/item.png",
      testUserPermission:vi.fn(user=>user.isGM || options.readable!==false),
      getFlag:(namespace,k)=>flags[namespace]?.[k]};
    docs.set(uuid,item);
    if (!options.pack) world.set(id,item);
    return item;
  };
  const pack = (id,readable=true,docType="Item") => {
    const data={documentName:docType,visible:true,locked:true,testUserPermission:vi.fn(u=>u.isGM || readable)};
    packs.set(id,data);
    return data;
  };
  const embedded = new Map();
  const raw={build:hero,spellSlots,hp:{value:12,max:12},extensions:{tracks:{},pools:{}},
    house:{entries:[]},wallet:{cp:0,sp:0,gp:0,pp:0},lastRest:null,rulings:null,magic:{bow:false,enhancement:0}};
  let deriving=false;
  const a={id:"MyActor000000001",type:"character",name:"PC & ally",isOwner:true,isToken:false,
    testUserPermission:vi.fn(u=>u===gm || u===player),items:{[Symbol.iterator]:()=>embedded.values(),get:id=>embedded.get(id)},
    get system(){
      if (deriving || !hero) return raw;
      deriving=true;
      try { return {...raw,spellSlots:deriveBooks(character(a),raw.spellSlots)}; }
      finally { deriving=false; }
    },
    toObject:()=>({system:structuredClone(raw)}),
    createEmbeddedDocuments:vi.fn(async (_,arr)=>arr.map(d=>{
      const id=`${embedded.size+1}`.padStart(16,"0");
      const item={...structuredClone(d),id,parent:a,getFlag:(s,k)=>d.flags?.[s]?.[k]};
      embedded.set(id,item);
      return item;
    })),
    update:vi.fn(async patch=>{
      for (const [key,value] of Object.entries(patch)) {
        if (key==="system.build.steps") { raw.build.steps=structuredClone(value); continue; }
        if (key==="system.hp.value") { raw.hp.value=value; continue; }
        if (key.startsWith(`flags.${scope}.`) && value===null) continue;
        const [,book]=/^system\.spellSlots\.([a-z]+-\d)\.known$/.exec(key)??[];
        if (!book) throw Error(`Unexpected update: ${key}`);
        (raw.spellSlots[book]??={}).known=structuredClone(value);
      }
      return a;
    })
  };
  a.uuid=`Actor.${a.id}`;
  vi.stubGlobal("game",{user:gm,users:new Map([gm,player,other].map(u=>[u.id,u])),packs,items:world,
    actors:Object.assign([a],{get:id=>id===a.id?a:undefined}),combats:[],socket:{connected:true},i18n:{lang:"en",localize:k=>k},
    settings:{get:(_,key)=>key==="labGM"?gm.id:key==="house"?{entries:[]}:undefined}});
  vi.stubGlobal("ui",{notifications:notices});
  vi.stubGlobal("foundry",{utils:{fromUuid,escapeHTML:s=>s.replaceAll("&","&amp;").replaceAll("<","&lt;")},
    documents:{ChatMessage:{create:whisper}},applications:{api:{DialogV2:{confirm:async()=>true}}}});
  const card={dataset:{pf1Theme:"legacy"},hasAttribute:key=>key==="data-reborn-restricted" && card.restricted};
  const html=new EventTarget();
  html.contains=el=>el===card;
  const listen=vi.spyOn(html,"addEventListener");
  render({actor:a},html);
  render({actor:a},html);
  const native=vi.fn();
  html.addEventListener("drop",native);
  const dispatch = (data,onCard=true) => {
    const event=new Event("drop",{bubbles:true,cancelable:true});
    Object.defineProperties(event,{
      target:{value:{closest:selector=>onCard && selector===".reborn-card"?card:null}},
      dataTransfer:{value:{getData:mime=>mime==="text/plain"?JSON.stringify(data):""}}
    });
    html.dispatchEvent(event);
    return event;
  };
  const drag = item=>dispatch({type:"Item",uuid:item.uuid});
  return {a,raw,gm,player,other,pack,source,notices,whisper,fromUuid,embedded,dispatch,drag,native,listen,packs,card};
}

it.each([
  ["feat","shadowed"],["gear","shadowed"],["feat","old source"],["feat","private"],["spell","private"],
  ["feat","GM exception"]
])("P16BR3 checks a world %s against its registered pack and all sheet readers: %s",async(type,mode)=>{
  const f=fixture(build("wizard")),stops=[];
  game.modules=new Map();
  const contentId="original--sample";
  const install=(sourcePack,id,priority)=>{
    const collection=`${sourcePack}.items`;
    f.pack(collection,mode!=="private").collection=collection;
    game.modules.set(sourcePack,{active:true});
    const label={name:"Example",description:"Private pack description"};
    stops.push(registerContentPack({version:1,sourcePack,priority,replacesPacks:priority?["original"]:[],
      sourceBook:{id:sourcePack,en:sourcePack,cn:sourcePack},entries:[{type,contentId:id,pack:"items",
        docId:sourcePack.padEnd(16,"x"),en:label,cn:label,...(type==="spell"&&{bindings:[{book:"wizard",level:1}]})}]}));
  };
  try {
    install("original",contentId,0);
    if(mode==="shadowed")install("other","other--sample",2);
    if(mode==="old source")install("other",contentId,2);
    const input=foundry.applications.api.DialogV2.input=vi.fn(async()=>({reason:"Approved at table"}));
    if(mode==="GM exception"){
      const get=game.settings.get;
      game.settings.settings=new Map([[`${scope}.governance`,{}]]);
      game.settings.get=(s,k)=>k==="governance"?{disabledPacks:["original"],disabledBooks:[],bans:[]}:get(s,k);
    }
    f.drag(f.source(type,"Example",{contentId,...(mode==="old source"&&{sourcePack:"original"})}));
    await flush();
    if(mode==="GM exception"){
      expect(input).toHaveBeenCalledOnce();
      expect(f.a.createEmbeddedDocuments).toHaveBeenCalledWith("Item",expect.any(Array),{rebornReason:"Approved at table"});
      expect([...f.embedded.values()][0].system.sourcePack).toBe("original");
    } else {
      expect(f.a.createEmbeddedDocuments).not.toHaveBeenCalled();
      expect(f.a.update).not.toHaveBeenCalled();
      expect(input).not.toHaveBeenCalled();
      expect(f.notices.warn).toHaveBeenCalledOnce();
      expect(JSON.stringify([f.notices.warn.mock.calls,f.whisper.mock.calls])).not.toContain("Private pack description");
    }
  } finally {for(const stop of stops.reverse())stop();}
});

it.each(["shadowed","unreadable","deleted"])("P16BR2 refuses a %s world spell before copying or adding to a book",async mode=>{
  const f=fixture(build("wizard"));
  game.modules=new Map();
  const stops=[];
  function install(sourcePack,priority) {
    const collection=sourcePack+".items",pack=f.pack(collection);
    pack.collection=collection;
    game.modules.set(sourcePack,{active:true});
    const label={name:"Moon mist",description:"Mist"};
    stops.push(registerContentPack({version:1,sourcePack,priority,replacesPacks:priority?["primary"]:[],
      sourceBook:{id:sourcePack,en:sourcePack,cn:sourcePack},entries:[{pack:"items",type:"spell",
        contentId:`${sourcePack}--mist`,docId:sourcePack.padEnd(16,"x"),en:label,cn:label,bindings:[{book:"wizard",level:1}]}]}));
    return pack;
  }
  try {
    const base=install("primary",0);
    if(mode==="shadowed")install("higher",2);
    if(mode==="unreadable")base.visible=false;
    if(mode==="deleted"){base.indexed=true;base.index=new Map();}
    f.drag(f.source("spell","Moon mist",{contentId:"primary--mist"}));
    await flush();
    expect(f.a.createEmbeddedDocuments).not.toHaveBeenCalled();
    expect(f.a.update).not.toHaveBeenCalled();
    expect(f.notices.warn).toHaveBeenCalled();
  } finally {for(const stop of stops.reverse())stop();}
});
it("accepts gear and feat drops from a parchment page but never from a restricted sheet",async()=>{
  const f=fixture();
  for(const type of ["gear","feat"]) {
    f.drag(f.source(type,`Sample ${type}`));
    await flush();
  }
  expect([...f.embedded.values()].map(i=>i.type)).toEqual(["gear","feat"]);
  f.card.restricted=true;
  f.fromUuid.mockClear();
  f.drag(f.source("feat","No access"));
  await flush();
  expect(f.fromUuid).not.toHaveBeenCalled();
  expect(f.native).not.toHaveBeenCalled();
});

it.each(["greatFortitude","craftArms","scribeScroll","brewPotion"])("maps unkeyed Chinese %s when the interface is English",async id=>{
  const f=fixture();
  f.drag(f.source("feat",catalogById.get(id).cn.name));
  await flush();
  expect([...f.embedded.values()][0].system.contentId).toBe(id);
});

it("captures only card Item drops once and lets unrelated or native same-sheet sorting pass",async()=>{
  const f=fixture();
  const feat=f.source("feat","Toughness");
  expect(f.listen.mock.calls.filter(([name,,capture])=>name==="drop" && capture===true)).toHaveLength(1);
  f.dispatch({type:"ActiveEffect",uuid:"Actor.any.ActiveEffect.any"});
  f.dispatch({type:"Macro",uuid:"Macro.any"});
  expect(f.dispatch({type:"Item",uuid:feat.uuid},false).defaultPrevented).toBe(true);
  expect(f.drag(feat).defaultPrevented).toBe(true);
  await flush();
  const [owned]=f.embedded.values();
  f.drag({uuid:`${f.a.uuid}.Item.${owned.id}`});
  expect(f.native).toHaveBeenCalledTimes(3);
  expect(f.a.createEmbeddedDocuments).toHaveBeenCalledTimes(1);
});

it("keeps manual CRB feats addressable, deduplicates repeat drops and never doubles level grants",async()=>{
  const b=build("fighter");
  b.steps[0].feats=["improvedInitiative"];
  const f=fixture(b);
  const before=character(f.a).values.initiative;
  const pack=`${scope}.content`;
  f.pack(pack);
  for (const id of ["acrobatic","improvedInitiative"]) {
    const row=packItem(catalogById.get(id));
    const source=f.source(row.type,row.name,row.system,{pack,id:row._id});
    f.drag(source);await flush();f.drag(source);await flush();
  }
  expect([...f.embedded.values()].map(i=>i.system.contentId)).toEqual(["acrobatic","improvedInitiative"]);
  expect(character(f.a).values.initiative).toBe(before);
  expect(character(f.a).taken).toEqual(["improvedInitiative"]);
});
it("allows separate deliberate drops of catalog gear but still rejects rapid duplicate events",async()=>{
  const f=fixture(),item=f.source("gear","Backpack",{contentId:"gear-backpack",quantity:1});
  f.drag(item);f.drag(item);await flush();
  expect(f.embedded.size).toBe(1);
  f.drag(item);await flush();
  expect([...f.embedded.values()].map(i=>i.system.contentId)).toEqual(["gear-backpack","gear-backpack"]);
});

it("P18A-R1 keeps repeatable feats single on drop and directs additional selections to a manual record",async()=>{
  const f=fixture();
  const sourcePack="example",contentId="example--repeatable",collection=`${sourcePack}.items`;
  f.pack(collection).collection=collection;
  game.modules=new Map([[sourcePack,{active:true}]]);
  const label={name:"Repeatable",description:"For additional selections, create a separate manual feat record."};
  const stop=registerContentPack({version:1,sourcePack,sourceBook:{id:"example",en:"Example",cn:"示例"},
    entries:[{pack:"items",type:"feat",contentId,docId:"Repeatable000001",en:label,cn:label}]});
  try {
    const item=f.source("feat",label.name,{contentId,sourcePack},{pack:collection,id:"Repeatable000001"});
    f.drag(item);await flush();f.drag(item);await flush();
    expect(f.a.createEmbeddedDocuments).toHaveBeenCalledOnce();
    expect(f.notices.info).toHaveBeenLastCalledWith(expect.stringMatching(/manual feat/i));
  } finally {stop();}
});
it.each(["\u000b","\u001b","\u202e","\u2068"])("rejects unsafe template controls before creating items",async c=>{
  const f=fixture();f.drag(f.source("feat","Feat",{summary:`Unsafe${c}text`}));
  await flush();
  expect(f.a.createEmbeddedDocuments).not.toHaveBeenCalled();
  expect(f.notices.warn).toHaveBeenCalled();
});
it("copies one clean equipment template and rejects embedded, malformed, reserved and transaction-managed sources",async()=>{
  const f=fixture();
  const gear=f.source("gear","Template Shield",{
    quantity:30,kind:"shield",equipped:true,weight:6,price:200,defense:2,
    technique:{template:"armor",manual:"Use inventory."},macro:"run code"
  },{flags:{untrusted:{macro:"run code"}}});
  f.dispatch({type:"Item",uuid:gear.uuid,data:{type:"buff",system:{enabled:true}},flags:{arbitrary:true}});
  f.drag(gear);
  await flush();
  f.drag(gear);
  await flush();
  expect(f.a.createEmbeddedDocuments).toHaveBeenCalledTimes(1);
  const data=f.a.createEmbeddedDocuments.mock.calls[0][1][0];
  expect(data).toMatchObject({name:"Template Shield",type:"gear",system:{kind:"shield",quantity:1,weight:6,price:200,defense:2,
    equipped:false,technique:{template:"armor",manual:"Use inventory."}},flags:{[scope]:{dropSource:gear.uuid}}});
  expect(data).not.toHaveProperty("effects");
  expect(data).not.toHaveProperty("img");
  expect(data.system).not.toHaveProperty("macro");
  expect(Object.keys(data.flags)).toEqual([scope]);
  expect(f.a.update).not.toHaveBeenCalled();
  expect(f.raw.wallet).toEqual({cp:0,sp:0,gp:0,pp:0});
  f.fromUuid.mockClear();
  for (const uuid of ["Actor.OtherActor000001.Item.0000000000000001",`Scene.${f.a.id}.Token.${f.a.id}.${gear.uuid}`,
    "Compendium.world.actors.Actor.0000000000000001.Item.0000000000000001",`${gear.uuid}\n`,"Macro.0000000000000001",undefined]) {
    expect(f.dispatch({type:"Item",uuid}).defaultPrevented).toBe(true);
  }
  expect(f.fromUuid).not.toHaveBeenCalled();
  for (const item of [f.source("gear","Reserved",{reserved:"job"}),f.source("gear","Potion",{product:{charges:2}}),
    f.source("gear","Accounted",{}, {flags:{[scope]:{financeStep:"transaction-proof"}}})]) {
    f.drag(item);
    await flush();
  }
  expect(f.a.createEmbeddedDocuments).toHaveBeenCalledTimes(1);
  expect(f.native).not.toHaveBeenCalled();
});

it("checks observation before resolution and again after it, including every current player reader",async()=>{
  const f=fixture();
  f.pack("world.private",false);
  const hidden=f.source("feat","Hidden",{}, {pack:"world.private"});
  const limited=f.source("feat","Private world feat",{}, {readable:false});
  const visible=f.source("feat","Visible first");
  const removed=f.source("feat","Permission changes");
  for (const item of [hidden,limited]) {f.drag(item);await flush();}
  expect(f.fromUuid).not.toHaveBeenCalled();
  f.fromUuid.mockImplementationOnce(async()=>{
    visible.visible=false;
    return visible;
  });
  f.drag(visible);
  await flush();
  f.fromUuid.mockImplementationOnce(async()=>{
    removed.testUserPermission.mockImplementation(user=>user.isGM);
    return removed;
  });
  f.drag(removed);
  await flush();
  expect(f.a.createEmbeddedDocuments).not.toHaveBeenCalled();
  expect(f.notices.warn.mock.calls.flat().join(" ")).not.toMatch(/Hidden|Private world feat|Permission changes/);
});

it("whispers legal requests only to the designated GM and requester, without executable or copied data",async()=>{
  const f=fixture();
  game.user=f.player;
  game.i18n.lang="cn";
  const item=f.source("buff","Growth & balance",{enabled:false});
  f.drag(item);
  await flush();
  expect(f.whisper).toHaveBeenCalledOnce();
  expect(f.whisper.mock.calls[0][0]).toMatchObject({whisper:[f.gm.id,f.player.id],flags:{},
    content:expect.stringContaining(`Growth &amp; balance</p><p>${f.a.uuid} · ${item.uuid}`)});
  expect(f.notices.info).toHaveBeenCalledWith(expect.stringContaining("已私聊"));
  f.gm.active=false;
  f.drag(item);
  await flush();
  expect(f.notices.warn).toHaveBeenCalledWith(expect.stringContaining("请指定 GM"));
  f.gm.active=true;
  game.user=f.other;
  f.other.isGM=true;
  f.a.testUserPermission.mockReturnValue(true);
  f.drag(item);
  await flush();
  expect(f.whisper).toHaveBeenCalledOnce();
  expect(f.a.createEmbeddedDocuments).not.toHaveBeenCalled();
  expect(f.a.update).not.toHaveBeenCalled();
});

it("stores a feat with a light unmet-prerequisite warning, allowed house rules, and no build changes",async()=>{
  const f=fixture(build("fighter"));
  const before=structuredClone(f.raw.build);
  const feat=f.source("feat","Power Attack",{house:{entries:[rule],previous:[rule],gm:"source-user"},
    technique:{template:"special",manual:"GM adjudication"}});
  f.drag(feat);
  await flush();
  expect(f.notices.warn).toHaveBeenCalledWith(expect.stringContaining("STR 13 / BAB 1"));
  expect([...f.embedded.values()][0].system).toMatchObject({contentId:"powerAttack",house:{entries:[rule]},
    technique:{template:"special",manual:"GM adjudication"}});
  expect([...f.embedded.values()][0].system.house).toEqual({entries:[rule]});
  expect(f.raw.build).toEqual(before);
  expect(f.a.update).not.toHaveBeenCalled();
});

it("accepts size-pack Buffs on hand-filled cards and reports invalid size, enabled, rules or technique fields",async()=>{
  const f=fixture();
  f.pack(`${scope}.sizes`);
  const buff=f.source("buff","Enlarge Person · Buff",{enabled:false,sizeChange:{kind:"actual",steps:1,person:true},
    technique:{template:"buff",manual:"Enlarge a humanoid."}}, {pack:`${scope}.sizes`,id:"BuffEnlarge00001"});
  f.drag(buff);
  await flush();
  expect([...f.embedded.values()][0].system).toMatchObject({enabled:false,sizeChange:{kind:"actual",steps:1,person:true},
    technique:{template:"buff",manual:"Enlarge a humanoid."}});
  for (const system of [{sizeChange:{kind:"actual",steps:0}}, {enabled:"false"}, {house:{entries:[{...rule,target:"any.path"}]}},
    {technique:{template:"weapon",manual:"wrong item type"}}, {technique:{template:"buff",manual:"Valid text",macro:"not allowed"}}]) {
    f.drag(f.source("buff","Invalid",system));
    await flush();
  }
  expect(f.notices.warn).toHaveBeenCalledTimes(5);
  expect(f.embedded.size).toBe(1);
});

it("learns the size-pack spell in the sole prepared book without touching existing preparations or receipts",async()=>{
  const original={"wizard-1":{known:["magic-missile"],prepared:["magic-missile"],special:"",
    preparedAt:2,spent:[{id:"receipt",spell:"magic-missile"}],metamagic:[]}};
  const before=structuredClone(original);
  const f=fixture(build("wizard"),original);
  f.pack(`${scope}.sizes`);
  const enlarge=byId.get("enlarge-person");
  const item=f.source("spell",enlarge.cn,{}, {pack:`${scope}.sizes`,id:enlarge.docId});
  f.drag(item);
  await flush();
  expect(f.raw.spellSlots).toEqual({"wizard-1":{...before["wizard-1"],known:["magic-missile","enlarge-person"]}});
  expect(f.a.update).toHaveBeenCalledExactlyOnceWith({"system.spellSlots.wizard-1.known":["magic-missile","enlarge-person"]});
  expect([...f.embedded.values()][0].system.contentId).toBe(enlarge.id);
  f.drag(item);
  await flush();
  expect(f.a.update).toHaveBeenCalledTimes(1);
  expect(f.a.createEmbeddedDocuments).toHaveBeenCalledTimes(1);
});

it("keeps legitimate high-rank catalog summaries and learns spontaneous spells without resetting uses",async()=>{
  const f=fixture(build("sorcerer"),{"sorcerer-1":{
    known:["magic-missile"],prepared:[],spent:[{id:"receipt",spell:"magic-missile"}]}});
  f.pack(`${scope}.spells`);
  const spell=byId.get("contingency");
  f.drag(f.source("spell",spell.name,{contentId:spell.id,summary:spell.rule.en}, {pack:`${scope}.spells`,id:spell.docId}));
  await flush();
  expect([...f.embedded.values()][0].system.summary).toContain(">=10 min");
  f.drag(f.source("spell","护盾术"));
  await flush();
  expect(f.raw.spellSlots["sorcerer-1"]).toEqual({
    known:["magic-missile","shield"],prepared:[],spent:[{id:"receipt",spell:"magic-missile"}]});
});
it("does not add divine preparations to known spells or confuse them with a wizard book",async()=>{
  const divine=fixture(build("cleric"));
  divine.drag(divine.source("spell","Bless"));
  await flush();
  expect(divine.embedded.size).toBe(1);
  expect(divine.a.update).not.toHaveBeenCalled();
  const mixed=fixture(build("cleric","wizard"));
  mixed.drag(mixed.source("spell","Protection from Evil"));
  await flush();
  expect(mixed.raw.spellSlots["wizard-1"]?.known).toEqual(["protection-from-evil"]);
  expect(mixed.raw.spellSlots["cleric-1"]).toBeUndefined();
});
it("does not update the known list after a concurrent actor edit while creating a reference",async()=>{
  const f=fixture(build("wizard"));
  const save=f.a.createEmbeddedDocuments.getMockImplementation();
  f.a.createEmbeddedDocuments.mockImplementationOnce(async(...args)=>{
    const docs=await save(...args);
    f.raw.hp.value=8;
    return docs;
  });
  f.drag(f.source("spell","Shield"));
  await flush();
  expect(f.a.update).not.toHaveBeenCalled();
  expect(f.raw.hp.value).toBe(8);
  expect(f.notices.error).toHaveBeenCalled();
});

it.each([
  [build("sorcerer"),{"sorcerer-1":{known:["magic-missile","shield"],prepared:[],spent:[]}},"known list is full"],
  [build("sorcerer","wizard"),{},"Multiple eligible classes"],
  [null,{},"No eligible class spellbook"]
])("keeps a spell reference on full, ambiguous or hand-filled cards",async(hero,slots,hint)=>{
  const f=fixture(hero,slots);
  f.drag(f.source("spell","油腻术"));
  await flush();
  expect(f.notices.info).toHaveBeenCalledWith(expect.stringContaining(hint));
  expect([...f.embedded.values()][0].system.contentId).toBe("grease");
  expect(f.a.update).not.toHaveBeenCalled();
});

it("preserves actual level-up undo and can promote the reference after reverting",async()=>{
  const hero=build("wizard","wizard");
  const f=fixture(hero);
  hero.steps[1].undo={hp:6,after:12,daily:JSON.stringify([f.raw.spellSlots,f.raw.lastRest,f.raw.extensions,f.raw.rulings])};
  const before=structuredClone(hero.steps);
  const spell=f.source("spell","魔法飞弹");
  f.drag(spell);
  await flush();
  expect(f.raw.build.steps).toEqual(before);
  expect(f.raw.spellSlots).toEqual({});
  expect(f.embedded.size).toBe(1);
  expect(f.notices.info).toHaveBeenCalledWith(expect.stringContaining("Level-up undo preserved"));
  await revert(f.a);
  expect(f.raw.hp.value).toBe(6);
  expect(f.raw.build.steps).toEqual(before.slice(0,1));
  f.a.update.mockClear();
  f.drag(spell);
  await flush();
  expect(f.a.update).toHaveBeenCalledExactlyOnceWith({"system.spellSlots.wizard-1.known":["magic-missile"]});
  expect(f.embedded.size).toBe(1);
  expect(f.raw.build.steps).toEqual(before.slice(0,1));
});

it("honors unsettled inventory, reports write errors and releases the in-flight lock for retrying",async()=>{
  const f=fixture();
  const gear=f.source("gear","Ledger template");
  f.packs.set("world.rebornledger",{documentName:"JournalEntry",locked:false,metadata:{packageType:"world"},
    ownership:{PLAYER:"NONE",TRUSTED:"NONE"},testUserPermission:()=>false,
    getDocument:async()=>({getFlag:()=>[{version:1,phase:"applying"}]})});
  f.drag(gear);
  await flush();
  expect(f.a.createEmbeddedDocuments).not.toHaveBeenCalled();
  expect(f.notices.error).toHaveBeenCalled();
  f.packs.delete("world.rebornledger");
  f.a.createEmbeddedDocuments.mockRejectedValueOnce(Error("write failed"));
  f.drag(gear);
  f.drag(gear);
  await flush();
  expect(f.a.createEmbeddedDocuments).toHaveBeenCalledTimes(1);
  expect(f.notices.error).toHaveBeenCalledTimes(2);
  f.drag(gear);
  await flush();
  expect(f.embedded.size).toBe(1);
});
