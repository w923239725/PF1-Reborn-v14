import { afterEach, expect, it, vi } from "vitest";
import { character, stamp } from "../src/character/actor";
import { restPatch, restored } from "../src/character/sheet";
import { itemView, skillLabels } from "../src/content/view";
import { configurePaths, initPoolRequests, rollSkill, spendFreePool, spendResource } from "../src/content/panel";
import { review } from "../src/ux/requests";
import { wizard, revert } from "../src/character/wizard";
import { catalogById, packItem } from "../src/content/catalog";
import { registerRuleProvider } from "../src/providers";
import { energyTypes } from "../src/rules/mitigation";
import { getActorSummary } from "../src/summaries";
import { defenseModifier } from "../src/spells/profile";
import { timedBonuses } from "../src/time/effects";

afterEach(()=>vi.unstubAllGlobals());
const key="crb-performance";
const rawPool=`system.extensions.pools.${key}`;
const scope="pf1-reborn";

// Only Foundry's storage, Roll and ChatMessage are replaced. Reprepare from saved fields on every update.
async function fixture(pet=false) {
  const messages=[];
  vi.stubGlobal("foundry",{abstract:{TypeDataModel:class{}},data:{fields:{}},utils:{escapeHTML:s=>s},
    dice:{Roll:class {async evaluate(){return {total:11}}}},
    documents:{ChatMessage:{create:async data=>{messages.push(data);return data}}}});
  const {CreatureData}=await import("../src/models");
  const gm={id:"gm",active:true,isGM:true};
  const build={version:1,race:"human",flexible:"cha",scores:{str:12,dex:14,con:12,int:14,wis:12,cha:16},
    steps:Array.from({length:7},()=>({job:"bard",die:5,variants:[],choice:"",ranks:{},feats:[]}))};
  const source={system:{
    build:pet?null:build,bond:pet?{rank:6,master:"other"}:null,lastRest:null,
    hp:{value:30,temp:0,max:30},damage:{count:0,faces:6,flat:0},defenses:{},battle:{reach:5,minimum:5},
    attack:{},magic:{bow:false,enhancement:0},house:{entries:[]},timed:{entries:[]},
    loadout:{active:"",profiles:[],bypass:"none",bab:0},energy:Object.fromEntries(energyTypes.map(k=>[k,{}])),
    extensions:{tracks:{},pools:{}},wallet:{gp:0,pp:0,cp:0,sp:0},spellSlots:{}
  },flags:{[scope]:{classUsage:{}}}};
  const item=id=>({...packItem(catalogById.get(id)),id,visible:true,testUserPermission:()=>true});
  const items=[item("class-bard"),item("skill-perform-dance"),item("trait-metamagic-master")];
  items[1].system.rank=3;
  const actor={id:"AbCdEfGh12345678",uuid:"Actor.AbCdEfGh12345678",name:"Sample",type:pet?"npc":"character",
    isOwner:true,visible:true,testUserPermission:()=>true,items,system:null,
    getFlag:(ns,path)=>path.split(".").reduce((o,k)=>o?.[k],source.flags[ns]),
    toObject:()=>structuredClone(source),
    reset(){
      actor.system=structuredClone(source.system);
      CreatureData.prototype.prepareDerivedData.call({parent:actor,_source:source.system});
    },
    async update(patch){
      for(const [path,v] of Object.entries(patch)) {
        const parts=path.split("."),k=parts.pop();
        const o=parts.reduce((p,field)=>p[field]??={},source);
        if (k.startsWith("-=")) delete o[k.slice(2)];
        else o[k]=structuredClone(v);
      }
      actor.reset();
      return actor;
    }};
  const combat={id:"encounter",active:true,started:true,round:1,turns:[{actor}],getFlag:()=>undefined};
  vi.stubGlobal("game",{ready:true,user:gm,users:new Map([[gm.id,gm]]),socket:{connected:true},
    actors:new Map([[actor.id,actor]]),combat,combats:[combat],scenes:[],i18n:{lang:"en",localize:k=>k},
    settings:{get:(_,k)=>k==="labGM"?gm.id:k==="house"?{entries:[]}:undefined}});
  actor.reset();
  const spend=(undo=false,proof=stamp(actor))=>spendResource(actor,key,undo,proof);
  const spent=()=>actor.system.extensions.pools[key].spent;
  return {actor,source,combat,spend,spent,messages};
}

it.each([{seal:"reserved"},{_source:{identified:false}},{_source:{identification:{status:"misidentified"}}}])(
  "removes sealed class and specialty contributions on reprepare: %j",async mask=>{
    const {actor}=await fixture();
    const ranks=()=>character(actor).ranks.map(r=>r.id);
    expect(actor.system.extensions.pools[key].max).toBeGreaterThan(0);
    expect(ranks()).toContain("perform:dance");
    for (const i of actor.items.slice(0,2)) Object.assign(i.system,mask);
    actor.reset();
    expect(actor.system.extensions.pools[key]).toBeUndefined();
    expect(ranks()).not.toContain("perform:dance");
  });

it("spends a player-requested class pool outside combat once and preserves the existing GM refund",async()=>{
  const {actor,combat,spend,spent,messages}=await fixture();
  const gm=game.user,pc={id:"owner",isGM:false,active:true};
  gm.role=4;
  game.users.set(pc.id,pc);
  game.messages=new Map();
  game.user=pc;
  combat.started=false;
  actor.items.get=id=>actor.items.find(i=>i.id===id);
  vi.stubGlobal("CONST",{USER_ROLES:{GAMEMASTER:4}});
  vi.stubGlobal("ui",{notifications:{info:vi.fn()}});
  foundry.applications={api:{DialogV2:{confirm:async()=>true}}};
  initPoolRequests();
  await spendFreePool(actor,key,1);
  expect(spent()).toBe(0);
  const m={...messages[0],id:"PoolMessage00001",author:pc,isContentVisible:true,timestamp:Date.now(),
    getFlag(ns,k){return this.flags[ns][k]}};
  game.messages.set(m.id,m);
  game.user=gm;
  combat.started=true;
  await expect(review(m,true)).rejects.toThrow("Blocked");
  combat.started=false;
  actor.system.hp.value=-1;
  await expect(review(m,true)).rejects.toThrow("Blocked");
  actor.system.hp.value=30;
  const previous=game.settings.get;
  game.settings.get=(ns,k)=>k==="encounterEpoch"?2:previous(ns,k);
  await expect(review(m,true)).rejects.toThrow("Conflict");
  game.settings.get=previous;
  await review(m,true);
  expect(spent()).toBe(1);
  await expect(review(m,true)).rejects.toThrow("Conflict");
  await spend(true);
  expect(spent()).toBe(0);
});

it.each(["stale actor","new round","empty pool","already used this round"])("does not claim a rejected resource request: %s",async why=>{
  const {actor,combat,source,spend}=await fixture();
  const claim=vi.fn(async()=>{});
  if(why==="empty pool")actor.system.extensions.pools[key].spent=actor.system.extensions.pools[key].max;
  if(why==="already used this round")await spend();
  const proof=stamp(actor);
  if(why==="stale actor")source.system.hp.value--;
  if(why==="new round")combat.round++;
  await expect(spendResource(actor,key,false,proof,"encounter:1",1,claim)).rejects.toThrow();
  expect(claim).not.toHaveBeenCalled();
});
it("rechecks resources after the asynchronous claim without touching the actor on conflict",async()=>{
  const {actor,combat,spent}=await fixture();
  const claim=vi.fn(async()=>{combat.round++});
  await expect(spendResource(actor,key,false,stamp(actor),"encounter:1",1,claim)).rejects.toThrow("StaleTurn");
  expect(claim).toHaveBeenCalledOnce();
  expect(spent()).toBe(0);
});
it("isolates a malformed class receipt and keeps readable resource units localized",async()=>{
  const {actor,source,combat}=await fixture();
  foundry.documents.Combat=class{};
  const {tiles}=await import("../src/hud/actions");
  const {poolUnit}=await import("../src/content/panel");
  game.i18n.lang="cn";
  const token={actor,actorLink:true,parent:{}};
  game.scenes.active=token.parent;
  const p={id:"bard",actor,token};
  combat.combatant=p;combat.turns=[p];combat.turn=0;
  actor.items.get=id=>actor.items.find(i=>i.id===id);
  const view={actor,token,gm:true,turn:{actor,token,combat,state:{entries:[]}}};
  const resources=()=>tiles(view,"powers","");
  const pool=()=>resources().find(t=>t.key===`pool:${key}`);
  expect(pool().hint).toContain("1 轮");
  expect(pool().run).toBeTypeOf("function");
  expect(poolUnit("foot")).toBe("尺");
  expect(poolUnit("use")).toBe("次");
  source.flags[scope].classUsage[key]={before:"invalid"};
  const warn=vi.spyOn(console,"warn").mockImplementation(()=>{});
  try {
    const rows=resources();
    const bad=rows.find(t=>t.key===`pool:${key}`);
    expect(bad).toMatchObject({hint:"Reborn.Dock.manual",count:"?"});
    expect(bad.run).toBeUndefined();
    expect(rows.some(t=>t.key.startsWith("refund:"))).toBe(false);
    expect(rows.find(t=>t.key==="power").run).toBeTypeOf("function");
    expect(warn).toHaveBeenCalledOnce();
  } finally {warn.mockRestore();}
});
it.each([
  ["armor-breastplate",1,0,"magic-vestment",8,1],
  ["armor-breastplate",3,0,"magic-vestment",9,0],
  ["gear-leather",0,8,"magic-vestment",8,0],
  ["shield-heavy-steel",1,0,"magic-vestment",5,2],
  ["shield-heavy-steel",2,0,"magic-vestment",6,2],
  ["shield-heavy-steel",2,8,"magic-vestment",12,0],
  ["armor-breastplate",1,0,"mage-armor",7,0],
  ["gear-leather",0,8,"mage-armor",8,0],
  ["gear-leather",0,0,"mage-armor",4,2]
])("takes the net AC for %s +%i with bracers %i and %s in combat and API",async (id,enhancement,bracers,spell,total,net)=>{
  const {actor,source}=await fixture();
  const before=actor.system.defenses.flat;
  const wear=id=>{
    const row=packItem(catalogById.get(id));
    row.system.equipped=true;
    actor.items.push({...row,id,visible:true,testUserPermission:()=>true});
    return row.system;
  };
  const gear=wear(id);
  gear.defense+=enhancement;
  gear.product={recipe:{kind:gear.kind,enhancement}};
  if (bracers) wear(`magic-bracers-of-armor-${bracers}`);
  source.system.timed.entries=[{id:"AbCdEfGh12345678",kind:"spell",key:spell,level:8,end:10000}];
  actor.reset();
  const list=timedBonuses(actor);
  expect(defenseModifier(list,actor,true,false)).toBe(0);
  expect(defenseModifier(list,actor,false,false)).toBe(net);
  expect(actor.system.defenses.flat-before+defenseModifier(list,actor,false,true)).toBe(total);
  expect(getActorSummary(actor.id).modifiers.ac).toBe(net);
  if (enhancement===1 && spell==="magic-vestment") {
    gear.product.recipe.enhancement=0;
    actor.reset();
    expect(getActorSummary(actor.id).modifiers.ac).toBe(2);
  }
});

it("summarizes perception with the matching competence floor instead of the generic skill modifier",async()=>{
  const {actor,source}=await fixture();
  source.system.timed.entries=[{id:"AbCdEfGh12345678",kind:"spell",key:"heightened-awareness",level:1,end:60}];
  actor.reset();
  expect(getActorSummary(actor.id).modifiers.perception).toBe(2);
  actor.items[0].system.details={category:"class",changes:[
    {target:"skill:perception",kind:"adjust",type:"competence",formula:"1",when:"always",reason:"Eyes"}]};
  actor.reset();
  expect(getActorSummary(actor.id).modifiers.perception).toBe(1);
});

it("assigns a single vestment to the better net gain, not always the suit or both items",async()=>{
  const {actor,source}=await fixture();
  const wear=(id,enhancement)=>{
    const row=packItem(catalogById.get(id));
    row.system.equipped=true;
    row.system.defense+=enhancement;
    row.system.product={recipe:{kind:row.system.kind,enhancement}};
    actor.items.push({...row,id,visible:true,testUserPermission:()=>true});
    return row.system;
  };
  const suit=wear("armor-full-plate",2);
  const shield=wear("shield-heavy-steel",0);
  source.system.timed.entries=[{id:"MagicVestment008",kind:"spell",key:"magic-vestment",level:8,end:10000}];
  const net=()=>{actor.reset();return getActorSummary(actor.id).modifiers.ac};
  expect(net()).toBe(2);
  suit.product.recipe.enhancement=0;
  suit.defense-=2;
  expect(net()).toBe(2);
  shield.product.recipe.enhancement=2;
  shield.defense+=2;
  expect(net()).toBe(2);
  wear("magic-bracers-of-armor-8",0);
  suit.defense=2;
  expect(net()).toBe(0);
});

it("rests spent slots hidden by removing a headband and verifies the saved receipt on readback",async()=>{
  const {actor,source}=await fixture();
  source.system.build.scores.cha=9;
  const band=packItem(catalogById.get("magic-headband-of-alluring-charisma-4"));
  band.system.equipped=true;
  actor.items.push(band);
  const key="bard-3";
  source.system.spellSlots[key]={known:[],prepared:[],spent:[{id:"spent",spell:"haste"}]};
  actor.reset();
  expect(actor.system.spellSlots[key].spent).toHaveLength(1);
  band.system.equipped=false;
  actor.reset();
  expect(actor.system.spellSlots[key]).toBeUndefined();
  const patch=restPatch(actor,86400,30);
  const clear=`system.spellSlots.${key}.spent`;
  await actor.update(Object.fromEntries(Object.entries(patch).filter(([k])=>k!==clear)));
  expect(restored(actor,86400,30)).toBe(false);
  await actor.update(patch);
  expect(restored(actor,86400,30)).toBe(true);
  band.system.equipped=true;
  actor.reset();
  expect(actor.system.spellSlots[key].spent).toEqual([]);
});

it.each(["object","familiar"])("preserves the sorcerer's selection through a wizard %s level and its actual rollback",async choice=>{
  const {actor,source}=await fixture();
  const sorcerer=actor.items[0];
  Object.assign(sorcerer.system,{contentId:"class-sorcerer",path:"arcane",secondPath:"object"});
  sorcerer.update=vi.fn(async patch=>{
    for(const [path,value] of Object.entries(patch)) sorcerer.system[path.slice(7)]=value;
    actor.reset();
    return sorcerer;
  });
  actor.items.get=id=>actor.items.find(i=>i.id===id);
  source.system.build.steps=[{...source.system.build.steps[0],job:"sorcerer",die:6}];
  game.actors[Symbol.iterator]=game.actors.values;
  game.combat=null;
  game.combats=[];
  actor.reset();
  const read=()=>getActorSummary(actor.id).resources.filter(p=>p.key==="crb-bonded-object");
  const bond=(job,remaining)=>[{job,remaining,max:1}];
  expect(read()).toMatchObject(bond("sorcerer",1));
  await spendResource(actor,"crb-bonded-object",false,stamp(actor));
  const input=vi.fn().mockResolvedValueOnce({job:"wizard"}).mockResolvedValueOnce({die:4,choice})
    .mockResolvedValueOnce({path:"arcane"});
  foundry.applications={api:{DialogV2:{input,confirm:async()=>true}}};
  await wizard(actor);
  expect(source.system.build.steps).toHaveLength(2);
  const expected=job=>choice==="object"?bond(job,0):[];
  expect(read()).toMatchObject(expected("sorcerer"));
  await configurePaths(actor,sorcerer,catalogById.get("class-sorcerer"));
  expect(sorcerer.system.secondPath).toBe("object");
  expect(input.mock.calls.at(-1)[0].content).toContain("Sorcerer bond retained");
  input.mockResolvedValueOnce({path:"draconic"}).mockResolvedValueOnce({path:"arcane"});
  await configurePaths(actor,sorcerer,catalogById.get("class-sorcerer"));
  expect(read()).toEqual([]);
  await configurePaths(actor,sorcerer,catalogById.get("class-sorcerer"));
  expect(sorcerer.update.mock.calls.map(([data])=>data)).toEqual([{"system.path":"draconic"},{"system.path":"arcane"}]);
  expect(read()).toMatchObject(expected("sorcerer"));
  const template={id:"mage",name:"Wizard",type:"class",visible:true,testUserPermission:()=>true,system:{contentId:"class-wizard"}};
  actor.items.unshift(template);
  actor.reset();
  expect(read()).toMatchObject(expected("wizard"));
  template.system.enabled=false;
  actor.reset();
  expect(read()).toMatchObject(expected("sorcerer"));
  actor.items.shift();
  actor.reset();
  expect(read()).toMatchObject(expected("sorcerer"));
  await revert(actor);
  expect(source.system.build.steps).toHaveLength(1);
  expect(read()).toMatchObject(bond("sorcerer",0));
  await spendResource(actor,"crb-bonded-object",true,stamp(actor));
  expect(read()).toMatchObject(bond("sorcerer",1));
});

it("prepares unavailable companion pool rows from source without changing the persisted extension",async()=>{
  const {actor,source}=await fixture(true);
  game.combat=null;
  const expected={max:0,spent:0,refresh:"rest"};
  expect(actor.system.extensions.pools[key]).toEqual(expected);
  expect(getActorSummary(actor.id).resources[0]).toMatchObject({...expected,available:false,remaining:0});
  expect(source.system.extensions.pools).toEqual({});
  delete actor.system.extensions.pools[key];
  expect(getActorSummary(actor.id).resources[0].available).toBe(false);
});
it("returns a zero maximum when a normally available class has no derived pool",async()=>{
  const {actor}=await fixture();
  delete actor.system.extensions.pools[key];
  expect(getActorSummary(actor.id).resources[0]).toMatchObject({available:false,max:0,remaining:0,spent:0});
});
it("omits both the name and total of inaccessible custom specialties from the API",async()=>{
  const {actor}=await fixture();
  actor.items[1].system.branch="Secret Specialty";
  actor.items[1].testUserPermission=()=>false;
  const view=getActorSummary(actor.id);
  expect(view.branches).toEqual([]);
  expect(JSON.stringify(view)).not.toMatch(/secret specialty/i);
});
it("applies a pool rule once to an active class, never revives it and preserves unrelated pools",async()=>{
  const {actor,source,spend}=await fixture();
  source.system.house.entries=[key,"table"].map(name=>({kind:"adjust",target:`pool:${name}`,amount:3,
    when:"always",type:"untyped",ability:"cha",reason:"Extra uses"}));
  actor.reset();
  await spend();
  expect(actor.system.extensions.pools[key]).toMatchObject({max:23,spent:1});
  actor.items[0].system.enabled=false;
  actor.reset();
  expect(actor.system.extensions.pools).toEqual({table:{max:3,spent:0,refresh:"rest"}});
  expect(getActorSummary(actor.id).resources).toEqual([]);
  expect(source.system.extensions.pools[key].spent).toBe(1);
  actor.items[0].system.enabled=true;
  actor.reset();
  expect(actor.system.extensions.pools[key]).toMatchObject({max:23,spent:1});
  actor.items.shift();
  actor.reset();
  expect(actor.system.extensions.pools[key]).toBeUndefined();
});
it.each(["rejected","receipt","debit"])("does not report success on a %s write or incomplete readback",async part=>{
  const {actor,spend}=await fixture();
  const save=actor.update.bind(actor);
  actor.update=async patch=>{
    if (part==="rejected") return undefined;
    delete patch[part==="receipt"?`flags.${scope}.classUsage.${key}`:rawPool];
    return save(patch);
  };
  await expect(spend()).rejects.toThrow("Uncertain");
});
it("detects a partial rest that reset the pool but failed to delete its old receipts",async()=>{
  const {actor,spend}=await fixture();
  await spend();
  const patch=restPatch(actor,86400,30);
  delete patch[`flags.${scope}.-=classUsage`];
  await actor.update(patch);
  expect(restored(actor,86400,30)).toBe(false);
});
it("keeps all charged rounds across backward jumps, undo, reload and distinct encounters",async()=>{
  const {spend,combat,spent,source,actor}=await fixture();
  await spend();
  combat.round=2;await spend();
  actor.reset();
  combat.round=1;
  await expect(spend()).rejects.toThrow("Blocked");
  await expect(spend(true)).rejects.toThrow("Conflict");
  expect(spent()).toBe(2);
  combat.round=2;await spend(true);
  expect(spent()).toBe(1);
  combat.round=1;await expect(spend()).rejects.toThrow("Blocked");
  combat.id="elsewhere";await spend();await spend(true);
  combat.id="encounter";await expect(spend()).rejects.toThrow("Blocked");
  await spend(true);
  expect(source.system.extensions.pools).toEqual({});
  await expect(spend(true)).rejects.toThrow("Conflict");
  await spend();expect(spent()).toBe(1);
});
it("honors a legacy receipt, rejects stale forms, and prevents refunds across a rest",async()=>{
  const {actor,source,spend,spent,combat}=await fixture();
  const stale=stamp(actor);
  await spend();
  source.flags[scope].classUsage[key]=source.flags[scope].classUsage[key][0];
  await expect(spend()).rejects.toThrow("Blocked");
  combat.round=2;
  await expect(spend(false,stale)).rejects.toThrow("Conflict");
  await spend();
  combat.round=1;await expect(spend()).rejects.toThrow("Blocked");
  await actor.update(restPatch(actor,86400,30));
  expect(actor.getFlag(scope,"classUsage")).toBeUndefined();
  expect(restored(actor,86400,30)).toBe(true);
  expect(spent()).toBe(0);
  await expect(spend(true)).rejects.toThrow("Conflict");
  await spend();expect(spent()).toBe(1);
  await actor.update({[`${rawPool}.spent`]:20});
  await expect(spend()).rejects.toThrow("Blocked");
  await expect(spend(true)).rejects.toThrow("Conflict");
});
it("refuses non-GMs and concurrent spending, and does not charge a different round",async()=>{
  const {actor,spend,spent,combat}=await fixture();
  game.user.isGM=false;await expect(spend()).rejects.toThrow("Unavailable");
  game.user.isGM=true;
  const old=spend();combat.round=2;await expect(old).rejects.toThrow("StaleTurn");
  const results=await Promise.allSettled([spend(),spend()]);
  expect(results.filter(r=>r.status==="fulfilled")).toHaveLength(1);
  expect(spent()).toBe(1);
  expect(getActorSummary(actor.id).resources[0].remaining).toBe(19);
});
it("validates five-foot increments and restores the exact amount of a domain debit",async()=>{
  const {actor,source}=await fixture();
  source.system.build.steps=Array.from({length:8},()=>({...source.system.build.steps[0],job:"cleric"}));
  Object.assign(actor.items[0].system,{contentId:"class-cleric",path:"travel"});
  actor.reset();
  const spend=(qty,undo=false)=>spendResource(actor,"crb-hop",undo,stamp(actor),undefined,qty);
  await expect(spend(7)).rejects.toThrow("Blocked");
  await expect(spend(85)).rejects.toThrow("Blocked");
  await spend(15);await spend(10);
  expect(actor.system.extensions.pools["crb-hop"].spent).toBe(25);
  await spend(1,true);
  expect(actor.system.extensions.pools["crb-hop"].spent).toBe(15);
  await spend(1,true);
  expect(source.system.extensions.pools).toEqual({});
});
it("uses current display overrides for a cached specialty and sanitizes historic actor aliases",async()=>{
  const {actor,messages}=await fixture();
  game.combat=null;game.combats=[];
  const current=character(actor),rank=current.ranks.find(r=>r.id==="perform:dance");
  const original="Wayang Spellhunter";
  const settings={labGM:"gm",contentLanguage:"ja",locales:{
    ja:{"skill-perform-dance":{name:"舞踊",displayName:"演芸（舞踊）"},"trait-metamagic-master":{name:original},
      "skill-perception":{name:"知覚"}},
    cn:{"skill-perform-dance":{name:"舞技"}}}};
  game.settings.get=(_,k)=>settings[k];
  expect(JSON.stringify(getActorSummary(actor.id))).not.toContain(original);
  expect(skillLabels(actor)(current.ranks.find(r=>r.id==="perception"))).toBe("知覚");
  for(const [code,title] of [["ja","演芸（舞踊）"],["cn","舞技"]]) {
    settings.contentLanguage=code;
    expect(character(actor)).toBe(current);
    expect(itemView(actor.items[1]).name).toBe(title);
    expect(skillLabels(actor)(rank)).toBe(title);
    await rollSkill(actor,rank.id);
    expect(messages.at(-1).content).toContain(` · ${title} · `);
  }
});
it("does not treat an unready combat tracker as an out-of-combat skill check",async()=>{
  const {actor,messages}=await fixture();
  await expect(rollSkill(actor,"perform:dance")).rejects.toThrow("StaleTurn");
  game.combat=null;
  await expect(rollSkill(actor,"perform:dance")).rejects.toThrow("StaleTurn");
  expect(messages).toEqual([]);
});
it("leaves a conflicting size change to the GM before a specialty roll",async()=>{
  const {actor,messages}=await fixture();
  game.combat=null;game.combats=[];
  for(const steps of [1,-1]) actor.items.push({type:"buff",system:{sizeChange:{kind:"actual",steps,person:true}}});
  await expect(rollSkill(actor,"perform:dance")).rejects.toThrow("Manual");
  expect(messages).toEqual([]);
});
it("combines house, timer and provider modifiers once on an actual out-of-combat check",async()=>{
  const {actor,source,messages}=await fixture();
  game.combat=null;game.combats=[];
  source.system.house.entries=["morale","luck"].map((type,i)=>({kind:"bonus",target:"skill",type,
    when:"always",amount:i+1,ability:"str",reason:"Table"}));
  source.system.timed.entries=[{id:"T000000000000001",kind:"spell",key:"heroism",level:5,end:120},
    {id:"T000000000000002",kind:"condition",key:"shaken",level:1,end:120}];
  actor.reset();
  const remove=registerRuleProvider("test:skill",{actorId:actor.id,modifiers:[{type:"competence",stat:"skill",value:3}]});
  try {
    await rollSkill(actor,"perform:dance");
    expect(messages[0].content).toContain("Perform (Dance) · 11 + (10) + (5) = 26");
    expect(messages[0].whisper).toEqual(["gm"]);
  } finally {remove()}
  await rollSkill(actor,"perform:dance");
  expect(messages[1].content).toContain("11 + (10) + (2) = 23");
});
