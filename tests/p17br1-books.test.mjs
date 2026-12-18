import { afterEach, expect, it, vi } from "vitest";
import { initDrops } from "../src/character/drop";
import { planBooks } from "../src/character/growth-spells";
import { derive } from "../src/character/rules";
import { catalogById } from "../src/content/catalog";
import { acquireQuick, currentQuickBook, nativeRow } from "../src/content/quick-actions";
import { emptyPolicy } from "../src/governance/policy";
import { registerContentPack } from "../src/governance/registry";
import { byId, liveSpells } from "../src/spells/catalog";

const scope="pf1-reborn";
const known=(key,...ids)=>ids.map(id=>({key,spell:byId.get(id)}));
const collection=rows=>Object.assign(rows,{get:id=>rows.find(r=>r.id===id || r.collection===id)});
const step=job=>({job,die:6,choice:job==="wizard"?"familiar":"",ranks:{},variants:[],feats:[]});
const build=(jobs,int=16)=>({version:1,race:"human",flexible:"str",
  scores:{str:10,dex:10,con:10,int,wis:16,cha:16},steps:jobs.map(step)});
afterEach(()=>vi.unstubAllGlobals());

function fixture(jobs=[],policy=emptyPolicy()) {
  const gm={id:"gm",isGM:true,active:true,role:4}, info=vi.fn(), warn=vi.fn();
  const actor={id:"Hero",uuid:"Actor.Hero",type:"character",name:"Hero",visible:true,isOwner:true,isToken:false,
    items:collection([]),testUserPermission:()=>true,getFlag:()=>undefined,
    system:{build:build(jobs),spellSlots:{},magic:{},hp:{value:10,max:10},wallet:{gp:0,sp:0,cp:0,pp:0}},
    toObject(){return {system:structuredClone(this.system)}},
    update:vi.fn(async patch=>{
      for (const [path,ids] of Object.entries(patch)) {
        const [,key]=/^system\.spellSlots\.([\w-]+)\.known$/.exec(path);
        (actor.system.spellSlots[key]??={}).known=ids;
      }
      return actor;
    }),
    createEmbeddedDocuments:vi.fn()
  };
  const items=collection([]),input=vi.fn();
  vi.stubGlobal("game",{ready:true,user:gm,users:new Map([[gm.id,gm]]),actors:collection([actor]),items,packs:collection([]),
    scenes:collection([]),combats:[],modules:new Map(),socket:{connected:true},i18n:{lang:"en",localize:k=>k},
    settings:{settings:new Map([[`${scope}.governance`,{}]]),
      get:(_,key)=>key==="labGM"?gm.id:key==="governance"?policy:undefined}});
  vi.stubGlobal("foundry",{utils:{escapeHTML:String,fromUuid:async uuid=>items.find(i=>i.uuid===uuid)},
    applications:{api:{DialogV2:{input}}}});
  vi.stubGlobal("ui",{notifications:{info,warn,error:vi.fn()}});
  const spell=contentId=>{
    const id=String(items.length+1).padStart(16,"0");
    const item={documentName:"Item",type:"spell",id,uuid:`Item.${id}`,name:byId.get(contentId).name,
      system:{contentId},visible:true,parent:null,testUserPermission:()=>true,getFlag:()=>undefined};
    items.push(item);
    return item;
  };
  return {actor,info,warn,input,spell};
}

it.each([
  [{book:"sorcerer",level:3},"locked explicit class"],
  [{book:"wizard",level:2},"wrong explicit circle"],
  [{level:2},"wrong circle without a class"]
])("one-click refuses %j (%s) rather than writing to the only unlocked class",async selection=>{
  const {actor,info,input,spell}=fixture(["wizard","wizard","wizard","wizard","wizard","sorcerer"]);
  const hit=await nativeRow(spell("fireball").uuid,"world");
  await acquireQuick(hit,"book",{actor,...selection});
  expect(actor.update).not.toHaveBeenCalled();
  expect(input).not.toHaveBeenCalled();
  expect(info).toHaveBeenCalledWith(expect.stringContaining("No eligible class spellbook"));
  await acquireQuick(hit,"book",{actor,book:"wizard",level:3});
  expect(actor.update).toHaveBeenCalledExactlyOnceWith({"system.spellSlots.wizard-3.known":["fireball"]});
});

it("routes divine one-click and spell-zone drops to daily setup and refuses a stale circle selection",async()=>{
  const {actor,info,spell}=fixture(["cleric","wizard"]);
  actor.system.spellSlots={"cleric-1":{known:[],prepared:["bless"],spent:[{id:"use",spell:"bless"}]}};
  const item=spell("bless"),hit=await nativeRow(item.uuid,"world");
  await acquireQuick(hit,"book",{actor,book:"cleric",level:1});
  expect(info).toHaveBeenLastCalledWith(expect.stringContaining("daily spell setup"));
  let render;
  vi.stubGlobal("Hooks",{on:(_,callback)=>{render=callback;}});
  initDrops();
  const html=new EventTarget(),card={hasAttribute:()=>false};
  const circle={value:"cleric-1"},zone={querySelector:()=>({selectedOptions:[circle]})};
  html.contains=node=>node===card;
  render({actor},html);
  const drag=async item=>{
    const event=new Event("drop",{bubbles:true,cancelable:true});
    Object.defineProperties(event,{
      target:{value:{closest:selector=>selector===".reborn-card"?card:zone}},
      dataTransfer:{value:{getData:()=>JSON.stringify({type:"Item",uuid:item.uuid})}}
    });
    html.dispatchEvent(event);
    await new Promise(resolve=>setImmediate(resolve));
    expect(event.defaultPrevented).toBe(true);
  };
  await drag(item);
  expect(info).toHaveBeenCalledTimes(2);
  expect(info).toHaveBeenLastCalledWith(expect.stringContaining("daily spell setup"));
  actor.system.spellSlots={"wizard-1":{known:[],prepared:[],spent:[]},...actor.system.spellSlots};
  circle.value="wizard-1";
  await drag(spell("shield"));
  expect(actor.update).toHaveBeenCalledExactlyOnceWith({"system.spellSlots.wizard-1.known":["shield"]});
  actor.update.mockClear();
  delete actor.system.spellSlots["wizard-1"];
  await drag(spell("shield"));
  expect(info).toHaveBeenLastCalledWith(expect.stringContaining("No eligible class spellbook"));
  expect(actor.update).not.toHaveBeenCalled();
  expect(actor.createEmbeddedDocuments).not.toHaveBeenCalled();
  expect(actor.system.spellSlots["cleric-1"].prepared).toEqual(["bless"]);
});

it("keeps the selected spellbook when another class adds an earlier circle",()=>{
  const {actor}=fixture(["wizard","cleric"]);
  actor.system.spellSlots={"wizard-1":{known:["shield"],prepared:[],spent:[]}};
  actor.sheet={element:{querySelector:()=>({value:"wizard-1"})}};
  expect(currentQuickBook(actor)).toBe("wizard");
  actor.system.spellSlots["cleric-0"]={known:[],prepared:[],spent:[]};
  expect(currentQuickBook(actor)).toBe("wizard");
  delete actor.system.spellSlots["wizard-1"];
  expect(currentQuickBook(actor)).toBeUndefined();
  actor.sheet.element.querySelector=()=>({value:""});
  expect(currentQuickBook(actor)).toBeUndefined();
  actor.sheet.element.querySelector=()=>null;
  expect(currentQuickBook(actor)).toBe("cleric");
});

it("first wizard level grants allowed core cantrips only and caps first-circle choices at 3 + INT modifier",()=>{
  const policy={...emptyPolicy(),bans:[{kind:"content",id:"light",reason:"Campaign rule"}]};
  fixture([],policy);
  const sourcePack="p17-test",contentId=`${sourcePack}--cantrip`,docId="P17Cantrip000001";
  game.modules.set(sourcePack,{active:true});
  game.packs.push({collection:`${sourcePack}.spells`,documentName:"Item",visible:true,testUserPermission:()=>true});
  const label={name:"Test cantrip",description:"Cantrip reference"};
  const remove=registerContentPack({version:1,sourcePack,sourceBook:{id:sourcePack,en:"Test source",cn:"Test source"},
    entries:[{contentId,docId,type:"spell",pack:"spells",en:label,cn:label,bindings:[{book:"wizard",level:0}]}]});
  try {
    const before=derive(build(["fighter"])),after=derive(build(["fighter","wizard"]));
    const all=liveSpells().filter(s=>s.bindings.some(b=>b.book==="wizard" && b.level===0));
    expect(all.map(s=>s.id)).toContain(contentId);
    const book=planBooks(before,after,{},[]);
    const expected=all.filter(s=>s.id!=="light" && s.id!==contentId && catalogById.get(s.id)?.sourceBook.id==="crb");
    expect(book.book["wizard-0"].known).toEqual(expected.map(s=>s.id));
    expect(book.refs).toEqual(expected.map(s=>({use:"wizard-0:known",contentId:s.id})));
    const picks=known("wizard-1","magic-missile","shield","mage-armor","grease","sleep","color-spray","burning-hands");
    expect(planBooks(before,after,{},picks.slice(0,6)).book["wizard-1"].known).toHaveLength(6);
    expect(()=>planBooks(before,after,{},picks)).toThrow("additional scribing");
    expect(planBooks(before,after,{},known("wizard-0","light",contentId)).refs).toEqual(expect.arrayContaining([
      {use:"wizard-0:known",contentId:"light"},{use:"wizard-0:known",contentId}
    ]));
  } finally {remove();}
});

it.each([[{boosts:{int:4}},12,4],[{abilityDamage:{int:4}},14,5],[{abilityDrain:{int:4}},16,6]])(
  "does not let temporary INT effects %o change the first wizard spell budget",(effect,int,cap)=>{
    fixture();
    const before=derive(build(["fighter"],int)),after=derive(build(["fighter","wizard"],int),{
      wallet:{pp:0,gp:0,sp:0,cp:0},gear:[],...effect});
    const picks=known("wizard-1","magic-missile","shield","mage-armor","grease","sleep","color-spray","burning-hands");
    expect(planBooks(before,after,{},picks.slice(0,cap)).book["wizard-1"].known).toHaveLength(cap);
    expect(()=>planBooks(before,after,{},picks.slice(0,cap+1))).toThrow(/scribing/);
  });
it("shares two free spells across castable circles even on a wizard level that unlocks no new circle",()=>{
  fixture();
  const before=derive(build(["wizard","wizard","wizard"])),after=derive(build(["wizard","wizard","wizard","wizard"]));
  const picks=[...known("wizard-1","shield","grease"),...known("wizard-2","invisibility")];
  const result=planBooks(before,after,{},[picks[0],picks[2]]);
  expect(result.book).toEqual({"wizard-1":{known:["shield"]},"wizard-2":{known:["invisibility"]}});
  expect(()=>planBooks(before,after,{},picks)).toThrow("additional scribing");
  expect(()=>planBooks(before,after,{},known("wizard-3","fireball"))).toThrow("Conflict");
  const multiclass=derive(build(["wizard","wizard","wizard","fighter"]));
  expect(()=>planBooks(before,multiclass,{},[picks[0]])).toThrow("Conflict");
});

it("does not grant free wizard spells when a non-wizard level raises INT enough to unlock a circle",()=>{
  const prior=build(["wizard","wizard","wizard"],11);
  const next={...prior,steps:[...prior.steps,{...step("fighter"),boost:"int"}]};
  expect(()=>planBooks(derive(prior),derive(next),{},known("wizard-2","invisibility"))).toThrow("Conflict");
});
