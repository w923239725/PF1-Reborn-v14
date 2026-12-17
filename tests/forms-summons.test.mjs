import { afterEach, expect, it, vi } from "vitest";
import { abilities, eligibleOrigin, evaluate, family, fingerprint, sources } from "../src/forms/catalog";
import { batches, clearBatch, expired, issuedSummon } from "../src/forms/batches";
import { execute, legal, position, range } from "../src/forms/execute";
import { examples } from "../src/forms/library";
import { formLoadout, opposed, quantity, summonStats, total } from "../src/forms/mechanics";
import { shapeFor } from "../src/forms/shapes";
import { derive, emptyBag } from "../src/character/rules";
import { defaultLoadout, loadout } from "../src/rules/loadout";
import { body } from "../src/rules/size";
import { emptyPolicy } from "../src/governance/policy";
import { slot } from "../src/spells/books";

const find=key=>examples.find(c=>c.contentId===key);
const id=n=>String(n).padStart(16,"0");
const opts={augment:true,template:"auto",water:false};
afterEach(()=>{vi.unstubAllGlobals();vi.restoreAllMocks();});

it("recognizes both catalogs, including the historical numeric ID, and rejects unrelated suffixes",()=>{
  expect(family("summon-monster-3")).toEqual({mode:"monster",tier:3});
  expect(family("summon-natures-ally-ix")).toEqual({mode:"ally",tier:9});
  expect(family("not-summon-monster-ii")).toBeUndefined();
  expect([5,4,3,1,6,0].map(n=>quantity(5,n))).toEqual(["1","1d3","1d4+1","1d4+1",undefined,undefined]);
  expect([1,2,3].map(n=>total("1d3",n,true))).toEqual([1,3,4]);
  expect(total("1d4+1",5,true)).toBe(6);
  expect(()=>total("1d4+1",1,true)).toThrow();
  expect(range(9)).toBe(45);
});

it("separates cleric subtypes, water, templates and the wild shape ladder",()=>{
  vi.stubGlobal("game",{i18n:{lang:"en"}});
  const powers={alignment:"lg",augment:true},cast={tier:3,book:"cleric",mode:"monster"};
  expect(opposed("cn",["lawful"])).toBe(true);
  expect(evaluate(find("lemure"),cast,powers,opts).reason).toMatch(/opposed/i);
  expect(evaluate(find("dog"),cast,powers,{...opts,template:"fiendish"}).reason).toMatch(/template/i);
  const crab=find("giant-crab"),ally={...cast,book:"druid",mode:"ally"};
  expect(evaluate(crab,ally,powers,opts).reason).toMatch(/aquatic/i);
  expect(evaluate(crab,ally,powers,{...opts,water:true}).reason).toBeUndefined();
  expect(evaluate(find("aurochs"),{mode:"wild",tier:5},powers,opts).reason).toBeTruthy();
  expect(evaluate(find("aurochs"),{mode:"wild",tier:6},powers,opts).warning).toMatch(/Natural Spell/);
});

it("augments derived STR, CON, Fort, HP, attack and applies HD thresholds without changing the template",()=>{
  const dog=find("dog"),before=structuredClone(dog);
  const s=summonStats(dog,true,"celestial");
  expect(s).toMatchObject({hp:{value:8},npcScores:{str:17,con:19},attack:{base:4},battle:{fort:6,sr:5}});
  expect(s.defenseArray.energy.map(g=>g.type).sort()).toEqual(["acid","cold","electricity"]);
  expect(loadout.parse(s.loadout).profiles[0].flat).toBe(4);
  expect(summonStats({...dog,hd:5},false,"fiendish").defenseArray.dr[0]).toMatchObject({amount:5,requires:["good"]});
  expect(summonStats({...dog,hd:11},false,"celestial").defenseArray.dr[0]).toMatchObject({amount:10,requires:["evil"]});
  expect(dog).toEqual(before);
});

it("melds physical gear without replacing BAB, hit points, ranks, mental scores or permanent equipment",()=>{
  const build={version:1,flexible:"wis",race:"human",scores:{str:12,dex:12,con:12,int:12,wis:12,cha:12},
    steps:[{job:"druid",die:7,ranks:{perception:1},choice:"animal",variants:[],feats:[]}]};
  const gear={quantity:1,equipped:true,carried:true,weight:1,kind:"armor",defense:6,dexCap:2,penalty:4};
  const bag={...emptyBag(),gear:[gear]},before=derive(build,bag);
  const form=shapeFor(find("aurochs"),"wild",6),b=body("large","long",[]);
  const hero=derive(build,{...bag,form:{...form,con:4},body:{...b,str:form.str,dex:form.dex}});
  expect(hero.values).toMatchObject({bab:before.values.bab,hp:before.values.hp,speed:40,ac:13});
  expect(hero.score).toMatchObject({str:16,dex:10,con:16,wis:before.score.wis});
  expect(hero.ranks.find(v=>v.id==="perception").rank).toBe(1);
  expect(hero.enc.armor).toBe(0);
  expect(formLoadout(defaultLoadout,form,hero.mods.str).profiles[0]).toMatchObject({name:"gore",flat:4});
  expect(derive(build,bag)).toEqual(before);
});

class Collection extends Map {
  [Symbol.iterator](){return this.values();}
  add(v){this.set(v.id,v);return v;}
}
function fixture(){
  let seq=100;
  const gm={id:id(1),active:true,isGM:true,role:4},user={id:id(2),active:true,isGM:false,role:1};
  const policy=emptyPolicy(),storage={economyV1:[]};
  const doc={getFlag:(_,key)=>storage[key],update:async patch=>{
    for (const [key,value] of Object.entries(patch))storage[key.split(".").at(-1)]=value;
    return doc;
  }};
  const vault={metadata:{packageType:"world"},ownership:{PLAYER:"NONE",TRUSTED:"NONE",ASSISTANT:"NONE"},
    locked:false,documentName:"JournalEntry",getDocument:async()=>doc,getDocuments:async()=>[doc],testUserPermission:()=>false,set(){}};
  const actors=new Collection(),tokens=new Collection(),packs=new Collection([["world.rebornledger",vault]]);
  const data=d=>({...d,id:d._id,getFlag:(s,k)=>d.flags?.[s]?.[k]});
  const template=async d=>actors.add({...data(d),testUserPermission:u=>d.ownership[u.id]===3,
    getTokenDocument:async v=>({toObject:()=>({...v,actorId:d._id})}),delete:async()=>actors.delete(d._id)});
  const scene={id:id(3),grid:{size:100,type:1,distance:5,units:"ft"},levels:new Map([["one",{id:"one",elevation:{}}]]),
    walls:[],tokens,dimensions:{sceneRect:{contains:(x,y)=>x>=0&&y>=0&&x<5000&&y<5000}},
    createEmbeddedDocuments:async(_,arr)=>arr.map(v=>tokens.add({...data(v),actor:actors.get(v.actorId),baseActor:actors.get(v.actorId),parent:scene})),
    deleteEmbeddedDocuments:async(_,keys)=>keys.forEach(k=>tokens.delete(k))};
  const spell="summon-monster-3",row=slot(1,[spell],"cleric",3);
  const actor=actors.add({id:id(4),type:"character",prototypeToken:{hidden:false},system:{venue:"none",battle:{level:6},
    spellSlots:{"cleric-3":row}},items:["augmentSummoning","superiorSummoning"].map(contentId=>
      ({type:"feat",visible:true,testUserPermission:()=>true,system:{contentId}})),
    getFlag:(_,key)=>key==="alignment"?"lg":undefined,testUserPermission:u=>u===gm||u===user,
    update:async patch=>{row.spent=patch["system.spellSlots.cleric-3.spent"];return actor;}});
  const t=tokens.add({actor,actorId:actor.id,id:id(5),actorLink:true,x:500,y:500,width:1,height:1,level:"one",elevation:0,parent:scene});
  const roll=vi.fn(async()=>({total:2}));
  vi.stubGlobal("CONST",{USER_ROLES:{GAMEMASTER:4},GRID_TYPES:{SQUARE:1}});
  vi.stubGlobal("foundry",{utils:{randomID:()=>id(++seq)},documents:{Actor:{create:template}},dice:{Roll:class{evaluate=roll;}}});
  vi.stubGlobal("game",{user:gm,users:new Map([[gm.id,gm],[user.id,user]]),socket:{connected:true},actors,
    scenes:Object.assign(new Collection([[scene.id,scene]]),{active:scene}),combats:[],modules:new Map(),packs,time:{worldTime:0},
    i18n:{lang:"en",localize:k=>k},settings:{settings:new Map([["pf1-reborn.governance",{}]]),
      get:(_,k)=>({labGM:gm.id,governance:policy,formsSummons:true})[k]}});
  const p=abilities(actor,user),cast=p.casts.find(c=>c.spell===spell);
  const action={actor:actor.id,scene:scene.id,origin:t.id,kind:"release",entry:"pf1-reborn-forms:dog",cast:cast.id,
    options:opts,cell:{x:600,y:500},position:position(t),key:fingerprint(find("dog"),cast,p)};
  return {user,actor,scene,t,action,row,roll,policy,tokens,actors,packs};
}
it("keeps the original cast path for NPC, unlinked, hidden and secret sources",()=>{
  const {actor,t}=fixture();
  expect(eligibleOrigin(actor,t)).toBe(true);
  expect(eligibleOrigin(actor,{...t,actorLink:false})).toBe(false);
  expect(eligibleOrigin(actor,{...t,hidden:true})).toBe(false);
  actor.system.secret=true;
  expect(eligibleOrigin(actor,t)).toBe(false);
  actor.system.secret=false;actor.type="npc";
  expect(eligibleOrigin(actor,t)).toBe(false);
});
it("rechecks scene, authorization and P10 before rolling, even after a valid preview",async()=>{
  const f=fixture();
  expect(legal(f.t,2,30,{x:500,y:500})).toBe(false);
  await expect(execute(f.action,{...f.user})).rejects.toMatchObject({code:"Blocked"});
  await expect(execute({...f.action,cell:{x:2200,y:500}},f.user)).rejects.toMatchObject({code:"Terrain"});
  f.policy.bans.push({kind:"content",id:"dog",reason:"test"});
  expect((await sources(f.user)).find(x=>x.c.contentId==="dog").reason).toBeTruthy();
  await expect(execute(f.action,f.user)).rejects.toMatchObject({code:"Blocked"});
  expect(f.roll).not.toHaveBeenCalled();
  expect(f.row.spent).toEqual([]);
});
it("places under one reservation, rejects repeated indices and refunds only its own slot",async()=>{
  const f=fixture(),first=await execute(f.action,f.user);
  expect(first).toMatchObject({count:3,placed:1});
  const more={...f.action,cell:{x:700,y:500},next:{id:first.id,index:1}};
  expect(await execute(more,f.user)).toMatchObject({count:3,placed:2});
  await expect(execute({...more,cell:{x:800,y:500}},f.user)).rejects.toMatchObject({code:"Conflict"});
  expect(f.roll).toHaveBeenCalledTimes(1);
  expect(f.row.spent).toHaveLength(1);
  expect(f.tokens.size).toBe(3);
  const rows=await batches(),b=rows[0];
  const live=f.tokens.get(b.tokens[1]);
  expect(issuedSummon(live)).toBe(true);
  expect(issuedSummon({...live})).toBe(false);
  game.time.worldTime=36;
  expect(expired(b)).toBe(true);
  await clearBatch(rows,b);
  expect(issuedSummon(live)).toBe(false);
  expect([f.tokens.size,f.actors.size,f.row.spent.length]).toEqual([1,1,0]);
  expect(await batches()).toEqual([]);
});
it("compensates a refused first placement and never deletes a foreign replacement",async()=>{
  const f=fixture(),create=f.scene.createEmbeddedDocuments;
  f.scene.createEmbeddedDocuments=async()=>[];
  await expect(execute(f.action,f.user)).rejects.toMatchObject({code:"Uncertain"});
  expect([f.actors.size,f.row.spent.length]).toEqual([1,0]);
  f.scene.createEmbeddedDocuments=create;
  await execute(f.action,f.user);
  const rows=await batches(),b=rows[0];
  f.tokens.get(b.tokens[0]).actorId=f.actor.id;
  await expect(clearBatch(rows,b)).rejects.toMatchObject({code:"Conflict"});
  expect([f.tokens.size,f.row.spent.length]).toEqual([2,1]);
});

it("recovers a lost debit acknowledgement without a free summon or stale reservation",async()=>{
  const f=fixture(),update=f.actor.update;
  f.actor.update=async patch=>{
    const saved=await update(patch);
    if (f.row.spent.length) throw Error("acknowledgement lost");
    return saved;
  };
  await expect(execute(f.action,f.user)).rejects.toThrow("acknowledgement lost");
  expect(await batches()).toEqual([]);
  expect([f.tokens.size,f.actors.size,f.row.spent.length]).toEqual([1,1,0]);
});
it("retains a retryable cleanup after partial deletion, without refunding a later preparation",async()=>{
  const f=fixture();
  await execute(f.action,f.user);
  const rows=await batches(),b=rows[0],remove=f.scene.deleteEmbeddedDocuments;
  f.scene.deleteEmbeddedDocuments=async()=>[];
  await expect(clearBatch(rows,b)).rejects.toMatchObject({code:"Uncertain"});
  expect(f.row.spent).toHaveLength(1);
  f.scene.deleteEmbeddedDocuments=remove;
  const retry=await batches();
  expect(retry[0].phase).toBe("clearing");
  f.row.spent=[{id:id(99),spell:"summon-monster-3"}];
  await clearBatch(retry,retry[0]);
  expect(f.row.spent[0].id).toBe(id(99));
  expect(await batches()).toEqual([]);
});
