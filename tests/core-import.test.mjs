import { strToU8, zipSync } from "fflate";
import { afterEach, expect, it, vi } from "vitest";
import { makeZip, onlineExporter } from "../src/exchange/contract";
import { readImport } from "../src/exchange/offline/convert";
import { mapDocument, planRows } from "../src/exchange/mapping";

afterEach(()=>vi.unstubAllGlobals());

const encode=v=>strToU8(JSON.stringify(v));
const sentinel="NOT_FOR_EXECUTION";
const hp={value:21,max:24,temp:2};
const actor=(id,name,system={},extras={})=>({_id:id,name,type:"npc",system,items:[],...extras});
const token=(id,actorId,delta={},actorLink=false)=>({_id:id,actorId,actorLink,name:id,x:100,y:100,
  width:1,height:1,elevation:0,disposition:0,delta});
const scene=tokens=>({_id:"CoreTestScene001",name:"Chamber",width:800,height:600,padding:0,
  grid:{type:1,size:100,distance:5,units:"ft"},tokens});
const database=(system,docs,extras={})=>zipSync({
  "world.json":encode({id:"core-import",system,coreVersion:"10.291",systemVersion:"10.8"}),
  "data/actors.db":strToU8(docs.map(x=>JSON.stringify(x)).join("\n")),...extras
});
const findings=async (t,choices=new Map())=>{
  const plans=await planRows(t.manifest.world,t.rows,choices,t.manifest.system);
  const links=new Map(plans.map(p=>[p.row.uuid,p.dest]));
  return {plans,links,plan:name=>plans.find(p=>p.row.name===name),
    mapped:name=>mapDocument(plans.find(p=>p.row.name===name),links,new Map())};
};
const poison={kind:"poison",name:"Glass nettle",onset:1,unit:"minute",interval:2,save:"fort",dc:16,cures:2,target:"con",amount:1};
const disease="Ash fever (Fort DC 14, onset 1 day, frequency every day, effect 2 Str damage, cure 2 consecutive saves)";
const defenses={
  dr:"5/magic, 10/silver and good, 8/cold iron or slashing",
  eres:{value:{acid:2,cold:3,electric:4,fire:5,sonic:6}},
  di:{value:["electric","fire"]},dv:{value:["cold","sonic"]}
};

it("round-trips explicit PF1 core fields outside the legacy actor and keeps effective flat HP",async()=>{
  const doc=actor("Guard","Ember guard",{attributes:{hp,sr:{formula:"17",total:0}},
    traits:defenses,negativeLevels:{temporary:1,permanent:2},afflictions:[{...poison,next:432,successes:1,combat:"old"}],disease});
  const t=await readImport(database("pf1",[doc]));
  const row=t.rows.find(r=>r.kind==="Actor");
  expect(row.actor).not.toHaveProperty("core");
  expect(row.core).toMatchObject({sr:17,negativeLevels:{temp:1,permanent:2},
    afflictions:[poison,{kind:"disease",name:"Ash fever",onset:1,unit:"day",amount:2,target:"str"}],
    defenseArray:{dr:[{amount:5,requires:["magic"],match:"all"},{amount:10,requires:["silver","good"],match:"all"},
      {amount:8,requires:["coldIron","slashing"],match:"any"}],energy:[
      {type:"acid",resistance:2,immune:false,vulnerable:false},{type:"cold",resistance:3,immune:false,vulnerable:true},
      {type:"electricity",resistance:4,immune:true,vulnerable:false},{type:"fire",resistance:5,immune:true,vulnerable:false},
      {type:"sonic",resistance:6,immune:false,vulnerable:true}]}});
  expect(row.core.afflictions[0]).toEqual(poison);
  const f=await findings(t);
  expect(f.mapped("Ember guard")).toMatchObject({system:{hp:{value:21,max:39,temp:2},
    negativeLevels:{temp:1,permanent:2},battle:{sr:17},defenseArray:row.core.defenseArray,
    survival:{afflictions:[{...poison,successes:0,combat:"",next:60},{name:"Ash fever",next:86400}]}}});
  expect(f.plan("Ember guard").notes.join(" ")).toContain("当前 HP 不重复扣减");
});

it("applies only verified unlinked core deltas, clears explicit afflictions, and does not invent an inherited HP override",async()=>{
  const guard=actor("Guard","Guard",{attributes:{hp},traits:{dr:3},negativeLevels:{temp:1,permanent:0},afflictions:[poison]});
  const changed=token("GuardDelta","Guard",{system:{negativeLevels:{temp:2},afflictions:[],traits:{dr:"7/silver"}},
    items:[{_id:"OldGear",system:{script:sentinel}}],effects:[{_id:"OldEffect",flags:{command:sentinel}}]});
  const max=token("ExplicitMax","Guard",{system:{attributes:{hp:{max:13}},negativeLevels:{temp:2}}});
  const linked=token("Linked","Guard",changed.delta,true);
  const uncertain=token("Uncertain","Guard",{system:{traits:{dr:"7/when surprised"}}});
  const inherited=token("Inherited","Guard",{system:{attributes:{hp:{value:9}}}});
  const t=await readImport(database("pf1",[guard],{"data/scenes.db":encode(scene([changed,max,linked,uncertain,inherited]))}));
  const {plan,mapped}=await findings(t);
  expect(plan("GuardDelta").row.core).toMatchObject({negativeLevels:{temp:2,permanent:0},afflictions:[],
    defenseArray:{dr:[{amount:7,requires:["silver"]}]}});
  expect(mapped("GuardDelta").delta.system).toEqual({dr:0,negativeLevels:{temp:2,permanent:0},
    survival:{afflictions:[]},defenseArray:plan("GuardDelta").row.core.defenseArray});
  expect(mapped("ExplicitMax").delta.system).toEqual({hp:{max:23},negativeLevels:{temp:2,permanent:0}});
  expect(mapped("Inherited").delta.system).toEqual({hp:{value:9}});
  expect(plan("Linked").row.core).toBeUndefined();
  expect(mapped("Linked").delta).toBeUndefined();
  expect(plan("Uncertain").row.core).toBeUndefined();
  expect(mapped("Uncertain").delta).toBeUndefined();
  expect(plan("Uncertain").notes.join(" ")).toContain("无法确认");
  expect(JSON.stringify(t.rows)).not.toContain(sentinel);
});

it("retains custom DR from PF1 traits and identifies a custom-only token override",async()=>{
  const base=actor("Guard","Guard",{attributes:{hp},traits:{dr:{value:[],custom:"10/silver or magic"}}});
  const delta=token("GuardDelta","Guard",{system:{traits:{dr:{custom:"5/cold iron"}}}});
  const t=await readImport(database("pf1",[base],{"data/scenes.db":encode(scene([delta]))}));
  const {plan}=await findings(t);
  expect(plan("Guard").row.core.defenseArray.dr).toEqual([{amount:10,match:"any",requires:["silver","magic"]}]);
  expect(plan("GuardDelta").row.core.defenseArray.dr).toMatchObject([{amount:5,requires:["coldIron"]}]);
  const foreign=await readImport(database("dnd5e",[base]));
  expect(foreign.rows[0].notes.join(" ")).toContain("DR");
});
it("keeps qualified and untyped values manual instead of turning them into unconditional rules",async()=>{
  const doc=actor("Ambiguous","Ambiguous",{attributes:{hp,sr:{total:0,value:16,formula:"@attributes.hd.total + 8"},energyDrain:3},
    traits:{dr:{value:5,bypass:"when prone"},eres:{value:{fire:{resistance:8,exceptions:["magic"]}}}},
    poison:{name:"No reliable timing",dc:18}});
  const t=await readImport(database("pf1",[doc]));
  const row=t.rows[0];
  const {mapped}=await findings(t);
  expect(row.core?.sr).toBeUndefined();
  expect(row.core?.negativeLevels).toBeUndefined();
  expect(row.core?.afflictions).toBeUndefined();
  expect(row.core?.defenseArray?.energy??[]).toEqual([]);
  expect(row.actor.offline).toMatchObject({dr:null,sr:null,energy:{}});
  expect(mapped("Ambiguous").system.hp).toEqual(hp);
  expect(row.notes.join(" ")).toMatch(/SR.*负向等级.*毒病/);
});

it("prioritizes Item Piles roles and creates only inert, GM-owned containers and hazards",async()=>{
  const flag=type=>({"item-piles":{data:{enabled:true,type,macro:sentinel}}});
  const gear={_id:"Keg",name:"Keg",type:"loot",system:{quantity:3,weight:12,equipped:true,actions:[{script:sentinel}]}};
  const stash=actor("Stash","Stash",{currency:{pp:0,gp:11,sp:2,cp:5}},
    {flags:flag("container"),items:[gear]});
  const shop=actor("Merchant","Merchant",{attributes:{hp}},{type:"loot",flags:flag("merchant")});
  const trap=actor("Trap","Tripwire",{hazard:{cr:2,perception:{dc:18},disable:{dc:21},attack:{bonus:6,touch:true},
    save:{type:"ref",dc:17,half:true},damage:{formula:"2d4+1",type:"fire"},trigger:"entry",disabled:false,region:{id:"Old"},script:sentinel}},
  {type:"trap",ownership:{player:3},items:[{...gear,_id:"Trigger",name:"Trigger"}]});
  const t=await readImport(database("pf1",[stash,shop,trap],{"data/scenes.db":encode(scene([token("TrapMark","Trap")]))}));
  const {plan,mapped}=await findings(t);
  expect(mapped("Stash")).toMatchObject({type:"loot",ownership:{default:0},prototypeToken:{actorLink:true},
    system:{venue:"loot",wallet:{pp:0,gp:11,sp:2,cp:5}}});
  expect(mapped("Keg")).toMatchObject({type:"gear",system:{quantity:3,weight:12,equipped:false}});
  expect(mapped("Merchant").type).not.toBe("loot");
  expect(plan("Merchant").notes.join(" ")).toContain("商店");
  expect(mapped("Tripwire")).toMatchObject({type:"hazard",ownership:{default:0},system:{secret:true,hazard:{
    cr:2,perception:18,disable:21,attack:6,touch:true,save:"ref",dc:17,half:true,count:2,faces:4,flat:1,damage:"fire",
    trigger:"manual",disabled:true,region:null}}});
  expect(plan("Trigger").type).toBe("Archive");
  expect(mapped("TrapMark")).toMatchObject({hidden:true});
  expect(JSON.stringify(t.rows)).not.toContain(sentinel);
});

it("converts safe foreign cores without importing creature stats, foreign rule payloads or macros",async()=>{
  const guard=actor("Guard","Guard",{attributes:{hp:{value:800,max:999},resistances:[{type:"fire",value:5,exceptions:[]}],
    immunities:[{type:"acid"},{type:"cold",exceptions:["magic"]}],weaknesses:[{type:"sonic",value:9}]},afflictions:[poison]},
  {items:[{_id:"OldSpell",name:"Old spell",type:"spell",system:{level:9,actions:[{script:sentinel}]}}]});
  const hazard=actor("Hazard","Hazard",{details:{level:{value:8}},trap:{trigger:"entry",script:sentinel}}, {type:"hazard"});
  const loot=actor("Loot","Loot",{currency:{gp:999}},{flags:{"item-piles":{data:{type:"pile"}}}});
  const scoped=token("Scoped","Guard",{system:{attributes:{hp:{value:777},resistances:[{type:"fire",value:7}]}}});
  const clear=token("Clear","Guard",{system:{afflictions:[]}});
  const t=await readImport(database("pf2e",[guard,hazard,loot],{"data/scenes.db":encode(scene([scoped,clear])),
    "data/macros.db":encode({_id:"LegacyMacro",type:"script",name:"Legacy macro",command:sentinel})}));
  const {plan,mapped,plans}=await findings(t);
  expect(plan("Guard").row).not.toHaveProperty("actor");
  expect(plan("Guard").row.foreign).not.toHaveProperty("core");
  expect(mapped("Guard").system).not.toHaveProperty("hp");
  expect(mapped("Guard").system.defenseArray.energy).toEqual([
    {type:"acid",resistance:0,immune:true,vulnerable:false},{type:"fire",resistance:5,immune:false,vulnerable:false}]);
  // The token inherits an unresolved qualified immunity. Do not silently drop it on a whole-array replacement.
  expect(mapped("Scoped").delta).toBeUndefined();
  expect(mapped("Clear").delta.system).toEqual({survival:{afflictions:[]}});
  expect(mapped("Hazard")).toMatchObject({type:"hazard",system:{hazard:{cr:1,trigger:"manual",disabled:true}}});
  expect(mapped("Loot")).toMatchObject({type:"loot",system:{wallet:{}}});
  expect(mapped("Old spell")).toMatchObject({type:"feat",system:{contentId:"",enabled:false}});
  expect(plans.find(p=>p.row.kind==="Macro").type).toBe("Archive");
  expect(JSON.stringify(t.rows)).not.toContain(sentinel);
  const native=await readImport(database("pf1",[actor("Valid","Valid",{attributes:{hp}})]));
  const {hash,...foreign}=plan("Guard").row;
  const bad={...foreign,actor:native.rows[0].actor};
  await expect(makeZip(t.manifest,[bad],{})).rejects.toThrow("Foreign rule payload");
  await expect(planRows(t.manifest.world,t.rows,new Map([["Actor.Hazard",{action:"create",template:"Compendium.pf1.actors.Actor.Target"}]]),
    t.manifest.system)).rejects.toThrow("Invalid adventure mapping");
});

const transferHeader={format:"pf1-reborn",version:1,core:"13.351",system:"pf1",systemVersion:"11.11",
  exporter:onlineExporter,sourceFormat:"v13-exporter",sourceSystem:"pf1",importMode:"pf1-native",
  world:"core-test",created:"now",groups:["actors","scenes"],modules:[],media:[],whispers:false};

it("uses the GM's v13 actor prototype to export safe online delta provenance without offline fields",async()=>{
  vi.stubGlobal("Hooks",{on:()=>{}});
  const {snapshot}=await import("../src/exchange/exporter");
  const stored={traits:defenses,negativeLevels:{temp:1,permanent:0},attributes:{hp,sr:{formula:"18"}}};
  const live={...stored,traits:{...defenses,di:{value:new Set(["fire","electric"])}}};
  const base={id:"Guard",uuid:"Actor.Guard",documentName:"Actor",type:"npc",name:"Live guard",system:live,
    toObject:()=>actor("Guard","Live guard",stored)};
  const raw={actorId:"Guard",actorLink:false,x:0,y:0,width:1,height:1,elevation:0,disposition:0,
    delta:{system:{negativeLevels:{temp:2},attributes:{hp:{max:14}}}}};
  const mark={uuid:"Scene.Live.Token.Mark",documentName:"Token",name:"Online mark",actor:{...base,system:{
    ...live,attributes:{...live.attributes,hp:{...hp,max:14}},negativeLevels:{temp:2,permanent:0}}},
  toObject:()=>raw};
  const sceneDoc={uuid:"Scene.Live",name:"Online scene",documentName:"Scene",tokens:[mark],toObject:()=>scene([])};
  vi.stubGlobal("game",{actors:new Map([["Guard",base]])});
  const rows=[...snapshot(base,"actors",new Set()),...snapshot(sceneDoc,"scenes",new Set())];
  const t=await readImport(await makeZip(transferHeader,rows,{}));
  const {plan,mapped}=await findings(t);
  expect(plan("Live guard").row.core).toMatchObject({sr:18,defenseArray:{energy:expect.arrayContaining([
    expect.objectContaining({type:"fire",immune:true})])}});
  expect(plan("Online mark").row.actor).not.toHaveProperty("offline");
  expect(plan("Online mark").row.token).not.toHaveProperty("hpFields");
  expect(mapped("Online mark").delta.system).toEqual({hp:{max:24},negativeLevels:{temp:2,permanent:0}});
  const older={...transferHeader,exporter:"1.4.17"};
  await expect(makeZip(older,rows,{})).rejects.toThrow("Unsupported actor data");
  const withoutCore=rows.map(({core,...row})=>row);
  expect((await readImport(await makeZip(older,withoutCore,{}))).rows.every(row=>!row.core)).toBe(true);
});
