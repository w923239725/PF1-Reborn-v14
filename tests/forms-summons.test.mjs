import { afterEach, expect, it, vi } from "vitest";
import { abilities, eligibleOrigin, evaluate, family, fingerprint, sources } from "../src/forms/catalog";
import { batches, clearBatch, expired, initExpiry, issuedSummon, save, reverseBatch } from "../src/forms/batches";
import { initPrivateEvents, projected, readyForPrivate } from "../src/lab/private-events";
import * as ledger from "../src/economy/ledger";
import {reverse} from "../src/lab/battle-ledger";
import {initWorkbench,workbench} from "../src/forms";
import * as formPanel from "../src/forms/panel";
import * as placement from "../src/forms/placement";
import { execute, inspectSummon, legal, position, range } from "../src/forms/execute";
import { writerEpoch } from "../src/lab/authority";
import { charge, writeCharge } from "../src/lab/capacity";
import { LabError } from "../src/lab/settlement";
import { examples } from "../src/forms/library";
import { formLoadout, opposed, quantity, summonStats, total } from "../src/forms/mechanics";
import { shapeFor } from "../src/forms/shapes";
import { derive, emptyBag } from "../src/character/rules";
import { defaultLoadout, loadout } from "../src/rules/loadout";
import { body } from "../src/rules/size";
import { emptyPolicy } from "../src/governance/policy";
import { slot } from "../src/spells/books";
import { updateSlot } from "../src/spells/resources";
import { advance, plan, tick } from "../src/time/panel";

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

it("merges intrinsic defenses without duplicating DR or passing the creature's feats to shape users",()=>{
  const wolf=find("wolf"),c={...wolf,hd:5,sr:17,criticalImmune:true,speeds:{swim:20},
    attacks:[{...wolf.attacks[0],ability:"dex"}],
    defenseArray:{...find("lemure").defenseArray,dr:[{amount:8,requires:["evil"],match:"any"}]}};
  const result=summonStats(c,false,"celestial");
  expect(result.creature).toMatchObject({creatureType:"animal",traits:[]});
  expect(result.loadout).toMatchObject({criticalImmune:true,profiles:[{ability:"dex",trip:true,bonus:3,flat:1}]});
  expect(result.battle.sr).toBe(17);expect(result.summary).toContain("swim 20");
  expect(result.defenseArray.dr).toEqual(c.defenseArray.dr);
  expect(result.defenseArray.energy.map(e=>e.type).sort()).toEqual(["acid","cold","electricity","fire"]);
  expect(result.defenseArray.energy.find(e=>e.type==="fire").immune).toBe(true);
  const [bite]=shapeFor(c,"beast",1).attacks;
  expect(bite.trip).toBeUndefined();expect(bite.ability).toBeUndefined();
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
it("reschedules a busy pre-cleanup ledger read without replaying a mutation",async()=>{
  fixture();
  game.ready=true;
  let schedule;
  vi.stubGlobal("Hooks",{on:(name,fn)=>{if(name==="deleteToken")schedule=fn;}});
  vi.stubGlobal("ui",{notifications:{error:vi.fn()}});
  const read=vi.spyOn(ledger,"formRecord").mockRejectedValueOnce(new LabError("Pending")).mockResolvedValue(null);
  vi.useFakeTimers();
  try {
    initExpiry();schedule();
    await vi.advanceTimersByTimeAsync(500);
    expect(read.mock.calls).toEqual([[],[]]);
    expect(ui.notifications.error).not.toHaveBeenCalled();
  } finally {vi.useRealTimers();read.mockRestore();}
});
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
  const scene={id:id(3),testUserPermission:()=>true,grid:{size:100,type:1,distance:5,units:"ft"},levels:new Map([["one",{id:"one",elevation:{}}]]),
    walls:[],tokens,dimensions:{sceneRect:{contains:(x,y)=>x>=0&&y>=0&&x<5000&&y<5000}},
    createEmbeddedDocuments:async(_,arr)=>arr.map(v=>tokens.add({...data(v),actor:actors.get(v.actorId),baseActor:actors.get(v.actorId),parent:scene})),
    deleteEmbeddedDocuments:async(_,keys)=>keys.forEach(k=>tokens.delete(k))};
  const spell="summon-monster-3",row=slot(1,[spell],"cleric",3);
  const actor=actors.add({id:id(4),type:"character",prototypeToken:{hidden:false},system:{venue:"none",battle:{level:6},
    spellSlots:{"cleric-3":row}},items:["augmentSummoning","superiorSummoning"].map(contentId=>
      ({type:"feat",visible:true,testUserPermission:()=>true,system:{contentId}})),
    getFlag:(_,key)=>key==="alignment"?"lg":undefined,testUserPermission:u=>u===gm||u===user,
    update:async patch=>{row.spent=patch["system.spellSlots.cleric-3.spent"];return actor;}});
  const t=tokens.add({actor,actorId:actor.id,id:id(5),actorLink:true,x:500,y:500,width:1,height:1,level:"one",elevation:0,parent:scene,getFlag:()=>undefined});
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
it("P16.5A-R1 preserves humanoid spellcasting and shows the template smite",()=>{
  const f=fixture();
  f.actor.system.activePolymorph={source:"alter:batch",mechanics:{meld:false}};
  const p=abilities(f.actor,f.user),cast=p.casts.find(c=>c.id===f.action.cast);
  expect(cast.reason).toBeFalsy();
  expect(evaluate(find("dog"),cast,p,opts).detail).toMatch(/smite evil.*1\/day/i);
  expect(summonStats(find("wolf"),false,"fiendish").summary).toMatch(/smite good.*1\/day/i);
});
it("P16.5A-R1 checks both line of sight and internal walls across a large footprint",()=>{
  const {t,scene}=fixture();
  const wall={move:0,sight:20,c:[600,500,600,600]};
  scene.walls=new Set([wall]);
  expect(legal(t,1,30,{x:600,y:500})).toBe(false);
  // The short wall crosses adjacent cell centers, but misses all four rays from the caster.
  wall.move=20;wall.sight=0;wall.c=[800,740,800,760];
  expect(legal(t,2,30,{x:700,y:700})).toBe(false);
});
it.each([0.2,0.5,3])("P16.5A-R1 measures range from the occupied cells of a %s-square caster",width=>{
  const {t}=fixture();
  t.width=t.height=width;
  if (width<1) t.x=t.y=550-width*50;
  const x=width===3?800:600;
  expect(legal(t,1,5,{x,y:500})).toBe(true);
  expect(legal(t,1,5,{x:x+100,y:500})).toBe(false);
});
it.each(["feat","health"])("P16.5A-R1 rechecks %s after asynchronous rolling",async key=>{
  const f=fixture();
  f.roll.mockImplementationOnce(async()=>{
    if(key==="feat") f.actor.items[0].system.enabled=false;
    else f.actor.system.hp={value:-1};
    return {total:2};
  });
  await expect(execute(f.action,f.user)).rejects.toThrow();
  expect([f.tokens.size,f.actors.size,f.row.spent.length]).toEqual([1,1,0]);
});
it.each(["origin","x","y","width","height","level","elevation"])("P16.5A-R2 compensates a second placement with changed %s",async field=>{
  const f=fixture(),first=await execute(f.action,f.user),create=f.scene.createEmbeddedDocuments;
  const [original]=await batches();
  f.scene.createEmbeddedDocuments=async(...args)=>{
    const tokens=await create(...args);
    if (field==="origin") f.t.x+=100;
    else if (field==="level") tokens[0].level="other";
    else tokens[0][field]++;
    return tokens;
  };
  await expect(execute({...f.action,cell:{x:700,y:500},next:{id:first.id,index:1}},f.user)).rejects.toThrow();
  expect(await batches()).toEqual([original]);
  expect(f.tokens.size).toBe(2);
  expect(issuedSummon(f.tokens.get(original.tokens[0]))).toBe(true);
  expect(f.row.spent).toEqual([{id:first.id,spell:"summon-monster-3"}]);
});
it("P16.5A-R1 compensates only the new token after the second placement loses acknowledgement",async()=>{
  const f=fixture(),first=await execute(f.action,f.user);
  const next={...f.action,cell:{x:700,y:500},next:{id:first.id,index:1}};
  const create=f.scene.createEmbeddedDocuments;
  f.scene.createEmbeddedDocuments=async(...args)=>{await create(...args);throw Error("late failure");};
  await expect(execute(next,f.user)).rejects.toThrow("late failure");
  expect(f.tokens.size).toBe(2);
  expect((await batches())[0].tokens).toHaveLength(1);
  f.scene.createEmbeddedDocuments=create;
  expect((await execute(next,f.user)).placed).toBe(2);
  expect(f.roll).toHaveBeenCalledOnce();
});
it("P16.5A-R1 rolls back an acknowledged second placement when the caster loses eligibility",async()=>{
  const f=fixture(),first=await execute(f.action,f.user);
  const create=f.scene.createEmbeddedDocuments;
  f.scene.createEmbeddedDocuments=async(...args)=>{
    const created=await create(...args);
    f.actor.items[1].system.enabled=false;
    return created;
  };
  await expect(execute({...f.action,cell:{x:700,y:500},next:{id:first.id,index:1}},f.user))
    .rejects.toMatchObject({code:"Blocked"});
  const [receipt]=await batches();
  expect(receipt.placing).toBeUndefined();
  expect(receipt.tokens).toHaveLength(1);
  expect(f.tokens.size).toBe(2);
  expect(issuedSummon(f.tokens.get(receipt.tokens[0]))).toBe(true);
  expect(f.row.spent).toHaveLength(1);
});
it("P16.5A-R1 refuses to restore the action budget if a legacy reversal has no private receipt",async()=>{
  const f=fixture(),{c,key,flags}=undoFixture(f);
  await expect(reverse(c,key)).rejects.toMatchObject({code:"Conflict"});
  expect(flags.budget.entries).toHaveLength(1);
  expect(f.row.spent).toHaveLength(1);
});
it.each(["health","turn"])("P16.5A-R1 blocks player dismissal on invalid %s but lets the GM clean up",async key=>{
  const f=fixture(),first=await execute(f.action,f.user);
  const r={kind:"dismiss",scene:f.scene.id,origin:f.t.id,actor:f.actor.id,batch:first.id};
  if (key==="turn") game.combat={scene:f.scene,started:true,active:true,getFlag:()=>undefined};
  else f.actor.system.hp={value:-1};
  await expect(execute(r,f.user)).rejects.toThrow();
  expect(f.row.spent).toHaveLength(1);
  await execute(r,game.user);
  expect(f.row.spent).toHaveLength(1);
});
function undoFixture(f) {
  const key=id(70),event={id:key,formBatch:true,phase:"done",gm:game.user.id,kind:"cast",source:id(71),changes:[],targets:[],
    cost:{key:"budget",revision:1,before:{revision:0,entries:[]},after:[{kind:"standard"}]}};
  const flags={events:[event],budget:{revision:1,entries:event.cost.after}};
  const c={id:id(72),active:true,started:true,turns:[],getFlag:(_,k)=>flags[k],
    update:async data=>{for(const [k,v] of Object.entries(data))flags[k.slice(17)]=v;return c;}};
  game.combat=c;game.combats=[c];game.messages=new Map();
  const row={id:key,actor:f.actor.id,scene:f.scene.id,origin:f.t.id,user:f.user.id,combat:c.id,phase:"active",
    time:600,count:1,signature:"sig",tokens:[],debit:{id:key,spell:"summon-monster-3",book:"cleric",level:3}};
  f.row.spent=[{id:key,spell:row.debit.spell}];
  return {row,c,key,flags};
}
it("P16.5A-R2 waits for private combat history before pruning receipts or rolling back a committed cast",async()=>{
  const f=fixture(),{row,c,flags}=undoFixture(f),hooks=[],cache={};
  const rows=["released","refunded","building"].map((phase,i)=>{
    const key=id(400+i),combat=id(500+i);
    const event={...flags.events[0],id:key,private:true,clock:{round:1,turn:0}};
    const view=projected(event);
    expect(view.formBatch).toBeUndefined();
    cache[combat+key]=JSON.stringify(event);
    game.combats.push({...c,id:combat,getFlag:(_,k)=>k==="events"?[view]:undefined});
    return {...row,phase,combat,id:key,debit:{...row.debit,id:key}};
  });
  game.combats.shift();
  game.combat=game.combats[0];
  game.ready=true;
  f.row.spent=[rows[0],rows[2]].map(b=>({id:b.id,spell:b.debit.spell}));
  await save(rows);
  let release;
  vi.spyOn(ledger,"combatPrivate").mockImplementationOnce(()=>new Promise(resolve=>{release=resolve;}));
  vi.stubGlobal("Hooks",{on:(name,fn)=>{if(name==="ready") hooks.push(fn);}});
  vi.stubGlobal("ui",{notifications:{error:vi.fn()}});
  vi.useFakeTimers();
  try {
    initPrivateEvents();initExpiry();
    hooks.forEach(fn=>fn());
    await vi.advanceTimersByTimeAsync(500);
    expect(readyForPrivate(game.combat)).toBe(false);
    const during=await batches();
    release(cache);
    await vi.advanceTimersByTimeAsync(1000);
    expect(during).toEqual(rows);
    expect(readyForPrivate(game.combat)).toBe(true);
    expect((await batches()).map(b=>b.phase)).toEqual(["released","refunded","active"]);
    await reverseBatch(rows[0].id,rows[0].combat);
    await reverseBatch(rows[1].id,rows[1].combat);
    expect(f.row.spent).toEqual([{id:rows[2].id,spell:rows[2].debit.spell}]);
  } finally {vi.useRealTimers();}
});
it("P16.5A-R2 forwards the undo identity when the linked token has already left the scene",async()=>{
  const f=fixture(),{row,c,key,flags}=undoFixture(f);
  const a=f.actor,form={name:"Wolf",size:"medium",portrait:"icons/wolf.svg",source:`beast:${key}`};
  a.uuid=`Actor.${a.id}`;a.img=form.portrait;a.system.activePolymorph=form;
  let backup={scene:f.scene.id,token:f.t.id,actor:a.uuid,linked:true,form,
    before:{width:1,height:1,portrait:"icons/hero.svg",texture:"icons/token.svg"}};
  a.getFlag=(_,k)=>k==="formBackup"?backup:undefined;
  const update=a.update;
  a.update=async patch=>{
    if (!patch.img) return update(patch);
    a.img=patch.img;a.system.activePolymorph=patch["system.==activePolymorph"];
    if ("flags.pf1-reborn.-=formBackup" in patch) backup=undefined;
    return a;
  };
  f.tokens.delete(f.t.id);
  c.turns=[{id:flags.events[0].source,actor:a,token:null}];
  await save([row]);
  await reverse(c,key);
  expect(a.img).toBe("icons/hero.svg");
  expect(a.system.activePolymorph).toBeNull();
  expect(f.row.spent).toHaveLength(0);
  expect(flags.events[0].phase).toBe("undone");
});
it("P16.5A-R1 restores the exact debit on combat undo after manual reversion",async()=>{
  const f=fixture(),{row,c,key}=undoFixture(f);
  await save([row]);
  await clearBatch([row],row);
  expect(f.row.spent).toHaveLength(1);
  await reverseBatch(key,c.id);
  expect(f.row.spent).toHaveLength(0);
});
it("P16.5A-R1 retains a wild shape use until reversal, including a repeated recovery",async()=>{
  const f=fixture(),{row,c,key}=undoFixture(f);
  delete row.debit;
  row.wild={day:10,before:1,existed:true};
  const pool={max:3,spent:2};
  f.actor.system.lastRest=10;
  f.actor.system.extensions={pools:{"crb-wild-shape":pool}};
  f.actor.update=vi.fn(async patch=>{
    pool.spent=patch["system.extensions.pools.crb-wild-shape.spent"];
    return f.actor;
  });
  await save([row]);await clearBatch([row],row);
  expect(pool.spent).toBe(2);
  await reverseBatch(key,c.id);await reverseBatch(key,c.id);
  expect(f.actor.update).toHaveBeenCalledOnce();
  expect(pool.spent).toBe(1);
});
it("P16.5A-R1 persists undoing before cleanup and recovers after an interrupted final log write",async()=>{
  const f=fixture(),{row,c,key,flags}=undoFixture(f);
  await save([row]);
  const update=c.update;
  c.update=async data=>{
    if(data["flags.pf1-reborn.events"][0].phase==="undone")throw Error("interrupted");
    return update(data);
  };
  await expect(reverse(c,key)).rejects.toThrow("interrupted");
  expect(flags.events[0].phase).toBe("undoing");
  expect(f.row.spent).toHaveLength(0);
  c.update=update;
  await reverse(c,key);
  expect(flags.events[0].phase).toBe("undone");
  expect(flags.budget.entries).toEqual([]);
});
it("P16.5A-R1 resumes only paired whisper cleanup after GM reload without replaying actions",async()=>{
  const f=fixture(),hooks=[];
  vi.stubGlobal("Hooks",{on:(event,fn)=>{if(event==="ready")hooks.push(fn);}});
  game.ready=true;
  game.messages=new Map();
  function message(n,author,field,value) {
    const m={id:id(n),author,isContentVisible:true,whisper:[game.user.id,f.user.id],
      getFlag:(_,k)=>field===k?value:undefined,delete:vi.fn(async()=>game.messages.delete(id(n)))};
    game.messages.set(m.id,m);
    return m;
  }
  const nonce=id(451);
  const request=message(201,f.user,"formRequest",{nonce,action:f.action});
  const reply=message(202,game.user,"formResult",{nonce,result:{id:id(301),count:2,placed:1}});
  const orphan=message(203,f.user,"formRequest",{nonce:id(452),action:f.action});
  vi.useFakeTimers();
  try {
    initWorkbench();
    for(const fn of hooks)fn();
    await vi.advanceTimersByTimeAsync(6500);
    expect(request.delete).toHaveBeenCalledOnce();expect(reply.delete).toHaveBeenCalledOnce();
    expect(orphan.delete).not.toHaveBeenCalled();expect(f.roll).not.toHaveBeenCalled();
  } finally {vi.useRealTimers();}
});
it("reports only the authorized original summon progress without writing, rolling or placing again",async()=>{
  const f=fixture(),nonce=id(486),reply=await execute(f.action,f.user,undefined,nonce);
  const pack=f.packs.get("world.rebornledger"),doc=await pack.getDocument();
  const write=vi.spyOn(doc,"update"),before=doc.getFlag("pf1-reborn","formsV1");
  const r={kind:"status",actor:f.actor.id,key:{request:nonce}};
  expect(await inspectSummon(r,f.user)).toEqual({count:reply.count,placed:1});
  expect(await inspectSummon({...r,key:{batch:reply.id}},f.user)).toEqual({count:reply.count,placed:1});
  expect(await inspectSummon(r,game.user)).toBeUndefined();
  expect(await inspectSummon({...r,key:{request:id(487)}},f.user)).toBeUndefined();
  f.tokens.get((await batches())[0].tokens[0]).hidden=true;
  expect(await inspectSummon(r,f.user)).toBeUndefined();
  pack.ownership.ASSISTANT="LIMITED";pack.configure=vi.fn();
  await expect(inspectSummon(r,f.user)).rejects.toMatchObject({code:"Unavailable"});
  expect(pack.configure).not.toHaveBeenCalled();expect(write).not.toHaveBeenCalled();
  expect(doc.getFlag("pf1-reborn","formsV1")).toBe(before);
  expect(f.roll).toHaveBeenCalledOnce();expect(f.tokens.size).toBe(2);expect(f.row.spent).toHaveLength(1);
});
it("does not execute a legacy whisper or a request whose writer epoch changed during execution",async()=>{
  const f=fixture(),hooks={};
  let version=1;
  game.settings.storage=new Map([["world",{getSetting:()=>({id:"gm-setting",_stats:{modifiedTime:version}})}]]);
  game.messages=new Map();
  vi.stubGlobal("Hooks",{on:(name,fn)=>{hooks[name]=fn;}});
  vi.stubGlobal("ui",{notifications:{error:vi.fn()}});
  foundry.documents.ChatMessage={create:vi.fn(async()=>({}))};
  const send=(n,data)=>{
    const m={id:id(n),author:f.user,isContentVisible:true,whisper:[game.user.id,f.user.id],
      getFlag:(_,k)=>k==="formRequest"?{nonce:id(n+50),action:f.action,...data}:undefined};
    game.messages.set(m.id,m);
    hooks.createChatMessage(m,{},f.user.id);
  };
  vi.useFakeTimers();
  try {
    initWorkbench();
    send(420,{});
    send(421,{epoch:"obsolete"});
    await vi.advanceTimersByTimeAsync(0);
    expect(f.roll).not.toHaveBeenCalled();
    f.roll.mockImplementationOnce(async()=>{version+=2;return {total:2};});
    send(422,{epoch:writerEpoch()});
    await vi.advanceTimersByTimeAsync(0);
    expect(f.roll).toHaveBeenCalledOnce();
    expect(foundry.documents.ChatMessage.create).not.toHaveBeenCalled();
    expect(await batches()).toEqual([]);
    expect(f.row.spent).toEqual([]);expect(f.tokens.size).toBe(1);
  } finally {vi.useRealTimers();}
});
it("times out even if sending never acknowledges and retains the original request for lookup instead of replaying",async()=>{
  const f=fixture(),gm=game.user,store=new Map();
  game.user=f.user;game.world={id:"form-timeout"};
  f.actor.isOwner=true;f.actor.sheet={rendered:false};f.actor.render=vi.fn();
  const {entry,cast,options}=f.action;
  vi.spyOn(formPanel,"chooseCreature").mockResolvedValue({entry,cast,options});
  vi.spyOn(placement,"pickCell").mockResolvedValue(f.action.cell);
  vi.stubGlobal("localStorage",{getItem:k=>store.get(k),setItem:(k,v)=>store.set(k,v),removeItem:k=>store.delete(k)});
  vi.stubGlobal("ui",{notifications:{info:vi.fn(),warn:vi.fn()}});
  const create=foundry.documents.ChatMessage={create:vi.fn(()=>new Promise(()=>{}))};
  vi.useFakeTimers();
  try {
    const pending=workbench(f.actor);
    await vi.advanceTimersByTimeAsync(0);
    expect(ui.notifications.info).toHaveBeenCalledWith(expect.stringContaining("Request pending"));
    expect(create.create).toHaveBeenCalledOnce();
    const [post]=create.create.mock.calls[0];
    const sent=post.flags["pf1-reborn"].formRequest;
    expect(post.whisper).toEqual([f.user.id,gm.id]);expect(sent.epoch).toBe(writerEpoch());
    await vi.advanceTimersByTimeAsync(30000);
    await pending;
    expect(ui.notifications.warn).toHaveBeenCalledWith(expect.stringContaining("Outcome unknown"));
    expect(JSON.parse([...store.values()][0])).toEqual({kind:"status",actor:f.actor.id,key:{request:sent.nonce}});
    await workbench(f.actor);
    expect(create.create).toHaveBeenCalledOnce();expect(f.row.spent).toEqual([]);
  } finally {vi.useRealTimers();}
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
it("places under one reservation, rejects repeated indices and retains the slot at expiry",async()=>{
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
  expect([f.tokens.size,f.actors.size,f.row.spent.length]).toEqual([1,1,1]);
  expect(await batches()).toEqual([]);
});
it.each(["skip","natural","death","end","undo"])("keeps summon cleanup and refunds independent: %s",async mode=>{
  const f=fixture(),hooks={},first=await execute(f.action,f.user);
  game.ready=true;game.world={id:"world"};
  vi.stubGlobal("Hooks",{on:(name,fn)=>{hooks[name]=fn}});
  vi.stubGlobal("localStorage",{getItem:()=>null,setItem:vi.fn()});
  const get=game.settings.get;
  game.settings.get=(s,k)=>k==="summons"?[]:get(s,k);
  game.time.advance=async(n,options)=>{game.time.worldTime+=n;tick(game.time.worldTime,n,options);hooks.updateWorldTime()};
  const at=async(to,summons)=>advance(await plan(game.time.worldTime,to,{effects:false,summons,rest:[],craft:false}));
  const counts=async()=>[f.tokens.size,f.actors.size,f.row.spent.length,(await batches()).length];
  initExpiry();
  vi.useFakeTimers();
  try {
    const [b]=await batches();
    if(mode==="skip"){
      await at(60,false);hooks.ready();hooks.updateCombat();
      await vi.advanceTimersByTimeAsync(500);
      await game.time.advance(1);
      await vi.advanceTimersByTimeAsync(500);
      expect(await counts()).toEqual([2,2,1,1]);
      await at(62,true);
    }else if(mode==="natural")await game.time.advance(60);
    else if(mode==="death"){f.tokens.delete(b.tokens[0]);hooks.deleteToken();}
    else {
      b.combat=id(85);b.round=6;
      await save([b]);
      if(mode==="undo")await reverseBatch(first.id,b.combat);
      else hooks.deleteCombat();
    }
    await vi.advanceTimersByTimeAsync(500);
    expect(await counts()).toEqual([1,1,mode==="undo"?0:1,0]);
  } finally {vi.useRealTimers();}
});
it.each(["active","pending","assistant"])("protects a seconds batch in the clock planner: %s",async mode=>{
  const f=fixture();
  await execute(f.action,f.user);
  const [b]=await batches(),get=game.settings.get;
  game.settings.get=(s,k)=>k==="summons"?[]:get(s,k);
  if(mode==="assistant") game.user.role=3;
  else game.combats.push({started:true,turns:[{token:f.tokens.get(b.tokens[0])}],
    getFlag:(_,k)=>k==="events"&&mode==="pending"?[{phase:"applying"}]:undefined});
  const preview=await plan(0,60,{effects:false,summons:true,craft:false,rest:[]});
  expect(preview.batches).toEqual([]);expect(preview.blocked).toBe(mode==="assistant"?0:1);
  expect(f.tokens.size).toBe(2);expect(f.row.spent).toHaveLength(1);
});
it("settles only the GM-issued player summon's ward and skips an untrusted player token",async()=>{
  const f=fixture();
  await execute(f.action,f.user);
  const [b]=await batches(),t=f.tokens.get(b.tokens[0]);
  const ward={end:5,round:3,combat:id(77)};
  const actor={...t.actor,isToken:true,token:t,hasPlayerOwner:true,system:{...t.actor.system,survival:{ward}}};
  t.actor=actor;t.toObject=()=>({delta:null});
  actor.update=async data=>{actor.system.survival.ward=data["system.survival.ward"];return actor};
  const other={...t,id:id(87)};
  other.actor={...actor,token:other,system:{...actor.system,survival:{ward}}};
  f.tokens.add(other);
  game.combat={id:id(77),started:true,turns:[t,other].map(token=>({token,actor:token.actor})),getFlag:()=>undefined};
  game.combats=[game.combat];game.world={id:"test"};game.time.advance=async n=>game.time.worldTime+=n;
  vi.stubGlobal("localStorage",{getItem:()=>null,setItem:vi.fn()});
  const p=await plan(0,6,{effects:true,summons:false,craft:false,rest:[]});
  expect(p.effects.map(e=>e.token)).toEqual([t.id]);
  await advance(p);
  expect(actor.system.survival.ward).toBeNull();expect(other.actor.system.survival.ward).toEqual(ward);
});
it.each(["technique","spell slot"])("P16.8B-M1 debits and refunds a %s only on an issued summon",async resource=>{
  const f=fixture();
  await execute(f.action,f.user);
  const [batch]=await batches(),issued=f.tokens.get(batch.tokens[0]);
  const forged=f.tokens.add({...issued,id:id(87)});
  const limited=resource==="technique",book="cleric",level=1,key="cleric-1",spell="shield-of-faith";
  const use=id(88),itemId=id(89),flag=`techniqueUses.${itemId}`;
  const resourceFor=token=>{
    let counter;
    const slots={[key]:slot(1,[spell],book,level)};
    const actor={...token.actor,isToken:true,token,hasPlayerOwner:true,
      uuid:`Scene.${f.scene.id}.Token.${token.id}.Actor.${token.actorId}`,
      items:new Map(),system:{...token.actor.system,build:null,lastRest:null,spellSlots:slots},
      getFlag:(ns,field)=>ns==="pf1-reborn" && field===flag?counter:undefined};
    token.actor=actor;
    token.toObject=()=>({delta:{}});
    token.update=vi.fn(async patch=>{
      if (limited) counter=structuredClone(patch[`delta.flags.pf1-reborn.${flag}`]);
      else slots[key]=structuredClone(patch[`delta.system.spellSlots.${key}`]);
      return token;
    });
    const item={id:itemId,parent:actor,type:"feat",name:"Breath",
      system:{technique:{template:"breath",uses:1,parts:[{type:"fire",count:0,faces:6,flat:1}]}}};
    actor.items.set(item.id,item);
    const clock={round:2,turn:0};
    const combat={...clock,turns:[{id:token.id,actor,token}]};
    const event={id:use,source:token.id,kind:"cast",clock,
      magic:{owner:actor.uuid,...(limited?{}:{spell,debit:{id:use,book,level,spell}})},
      ...(limited && {technique:charge(actor,item)})};
    const write=limited?writeCharge:updateSlot;
    return {
      settle:undo=>write(combat,{...event,phase:undo?"done":"applying"},undo),
      spent:()=>limited?counter?.ids??[]:slots[key].spent.map(s=>s.id)
    };
  };
  const live=resourceFor(issued),unissued=resourceFor(forged);
  expect([issued,forged].map(issuedSummon)).toEqual([true,false]);
  await expect(unissued.settle(false)).rejects.toMatchObject({code:"Conflict"});
  expect(unissued.spent()).toEqual([]);
  expect(forged.update).not.toHaveBeenCalled();

  await live.settle(false);
  expect(live.spent()).toEqual([use]);
  // Give the unissued token a matching debit so only the issuance check can reject the refund.
  await forged.update(issued.update.mock.calls[0][0]);
  forged.update.mockClear();
  await expect(unissued.settle(true)).rejects.toMatchObject({code:"Conflict"});
  expect(unissued.spent()).toEqual([use]);
  expect(forged.update).not.toHaveBeenCalled();
  await live.settle(true);
  expect(live.spent()).toEqual([]);
});
it.each([false,true])("retains a seconds form through a skipped clock or camp until effects are selected (cast in combat: %s)",async inCombat=>{
  const f=fixture(),{row}=undoFixture(f),hooks={};
  if(!inCombat)delete row.combat;
  game.combat=null;game.combats=[];game.ready=true;
  await save([row]);
  vi.stubGlobal("Hooks",{on:(k,fn)=>{hooks[k]=fn}});
  vi.useFakeTimers();
  try{
    initExpiry();game.time.worldTime=28800;
    hooks.updateWorldTime(28800,28800,{rebornClock:true,campMarker:"camp"});hooks.ready();
    await vi.advanceTimersByTimeAsync(500);
    expect(await batches()).toEqual([row]);
    game.combats=[{id:id(902),turns:[{actor:f.actor,token:f.t}],getFlag:()=>undefined}];
    expect(await plan(28800,28801,{effects:true,summons:false,rest:[],craft:false})).toMatchObject({batches:[],blocked:1});
    game.combats=[];
    const selected=await plan(28800,28801,{effects:true,summons:false,rest:[],craft:false});
    expect(selected.batches).toEqual([row]);
    game.world={id:"test"};game.time.advance=async n=>game.time.worldTime+=n;
    vi.stubGlobal("localStorage",{getItem:()=>null,setItem:vi.fn()});
    await advance(selected);expect(await batches()).toEqual([]);expect(f.row.spent).toHaveLength(1);
  }finally{vi.useRealTimers()}
});
it("finishes a pending cleanup even when the originating scene has disappeared",async()=>{
  const f=fixture();
  await execute(f.action,f.user);
  const rows=await batches(),b=rows[0];
  b.phase="clearing";await save(rows);
  game.scenes.delete(f.scene.id);
  await clearBatch(rows,b);
  expect(f.actors.has(b.template)).toBe(false);
  expect(await batches()).toEqual([]);expect(f.row.spent).toHaveLength(1);
});
it("rejects explicit dismissal instead of reporting success when another encounter owns the expired token",async()=>{
  const f=fixture(),first=await execute(f.action,f.user);
  const [b]=await batches(),token=f.tokens.get(b.tokens[0]);
  Object.assign(b,{combat:id(75),round:3,turn:0});await save([b]);
  game.combats=[{id:id(76),started:true,turns:[{token,actor:token.actor}],getFlag:()=>undefined}];
  const dismiss={kind:"dismiss",scene:f.scene.id,origin:f.t.id,actor:f.actor.id,batch:first.id};
  await expect(execute(dismiss,game.user)).rejects.toMatchObject({code:"Conflict"});
  expect(f.tokens.has(token.id)).toBe(true);expect(await batches()).toEqual([b]);
  expect(f.row.spent).toHaveLength(1);
});
it("restores the active receipt if a new encounter takes ownership during explicit dismissal",async()=>{
  const f=fixture(),first=await execute(f.action,f.user),[b]=await batches();
  Object.assign(b,{combat:id(75),round:3,turn:0});await save([b]);
  const token=f.tokens.get(b.tokens[0]),write=ledger.formRecord;
  vi.spyOn(ledger,"formRecord").mockImplementation(async value=>{
    const result=await write(value);
    if(value && JSON.parse(value)[0]?.phase==="clearing")
      game.combats=[{id:id(76),started:true,turns:[{token,actor:token.actor}],getFlag:()=>undefined}];
    return result;
  });
  await expect(execute({kind:"dismiss",scene:f.scene.id,origin:f.t.id,actor:f.actor.id,batch:first.id},game.user))
    .rejects.toMatchObject({code:"Conflict"});
  expect(await batches()).toEqual([b]);expect(f.tokens.get(token.id)).toBe(token);
});
it("continues a round expiry in its original encounter, but not while another encounter also owns the token",async()=>{
  const f=fixture();
  await execute(f.action,f.user);
  const rows=await batches(),b=rows[0],token=f.tokens.get(b.tokens[0]);
  Object.assign(b,{phase:"clearing",round:3,combat:id(75),turn:0});
  await save(rows);
  const original={id:b.combat,started:true,round:3,turn:0,turns:[{token,actor:token.actor}],getFlag:()=>undefined};
  game.combats=[original,{...original,id:id(76)}];
  await clearBatch(rows,b);expect(f.tokens.has(token.id)).toBe(true);
  game.combats=[original];
  await clearBatch(rows,b);
  expect(f.tokens.has(token.id)).toBe(false);
  expect(await batches()).toEqual([]);expect(f.row.spent).toHaveLength(1);
});
it.each(["seconds","rounds"])("rechecks new combat protection when resuming a partially cleared %s batch",async duration=>{
  const f=fixture(),hooks={};
  await execute(f.action,f.user);
  const [b]=await batches();b.phase="clearing";
  if(duration==="rounds")Object.assign(b,{combat:id(75),round:5});
  await save([b]);
  const token=f.tokens.get(b.tokens[0]);
  game.combats=[{id:id(77),started:true,turns:[{token,actor:token.actor}],getFlag:()=>undefined}];
  game.ready=true;vi.stubGlobal("Hooks",{on:(k,fn)=>{hooks[k]=fn}});
  vi.useFakeTimers();
  try{
    initExpiry();hooks.ready();await vi.advanceTimersByTimeAsync(500);
    expect(f.tokens.get(token.id)).toBe(token);expect((await batches())[0].phase).toBe("clearing");
    game.combats=[];hooks.deleteCombat();await vi.advanceTimersByTimeAsync(500);
    expect(f.tokens.has(token.id)).toBe(false);expect(await batches()).toEqual([]);
    expect(f.row.spent).toHaveLength(1);
  }finally{vi.useRealTimers()}
});
it("does not refund a committed placement after active storage fails and combat disappears",async()=>{
  const f=fixture(),{c,flags}=undoFixture(f),hooks={};
  f.row.spent=[];flags.events=[];flags.turnTracker="enabled";
  Object.assign(c,{scene:f.scene,round:1,turn:0,combatant:{id:id(71),token:f.t,actor:f.actor}});
  c.turns=[c.combatant];f.actor.system.hp={value:15,temp:0,max:15};
  f.action.position=position(f.t);
  const original=ledger.formRecord;
  vi.spyOn(ledger,"formRecord").mockImplementation(async value=>{
    if(value && JSON.parse(value)[0]?.phase==="active")throw Error("active write veto");
    return original(value);
  });
  await expect(execute(f.action,f.user)).rejects.toThrow("active write veto");
  expect(flags.events.at(-1)).toMatchObject({formBatch:true,phase:"done"});
  game.combat=null;game.combats=[];game.ready=true;
  vi.stubGlobal("Hooks",{on:(k,fn)=>{hooks[k]=fn}});
  vi.useFakeTimers();
  try{
    initExpiry();hooks.ready();await vi.advanceTimersByTimeAsync(500);
    expect(await batches()).toEqual([]);expect(f.row.spent).toHaveLength(1);
    expect(f.tokens.size).toBe(1);
  }finally{vi.useRealTimers()}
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
