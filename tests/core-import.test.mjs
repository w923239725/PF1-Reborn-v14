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

it("P16R2 converts safe foreign cores without importing creature stats, foreign rule payloads or macros",async()=>{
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
  // A qualified cold immunity stays manual without suppressing the verified fire change.
  expect(mapped("Scoped").delta.system).toEqual({defenseArray:{...mapped("Guard").system.defenseArray,energy:[
    {type:"acid",resistance:0,immune:true,vulnerable:false},{type:"fire",resistance:7,immune:false,vulnerable:false}]}});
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
  for (const row of withoutCore) {
    if (row.scene) for (const key of ["wallData","lights","sceneX","sceneY","offsetX","offsetY"]) delete row.scene[key];
    if (row.token) delete row.token.overrides;
    if (row.actor) delete row.actor.stats.cmb;
  }
  expect((await readImport(await makeZip(older,withoutCore,{}))).rows.every(row=>!row.core)).toBe(true);
});

it.each(["pf1","pf2e"])("P16R1 H2 marks unknown HD on %s NPCs and on tokens that first acquire negative levels",async source=>{
  const negativeLevels={temp:1,permanent:0};
  const drained=actor("Drained","Drained",{attributes:{hp},negativeLevels});
  const base=actor("Base","Undrained",{attributes:{hp}});
  const override=token("DrainedToken","Base",{system:{negativeLevels}});
  const linked=token("LinkedToken","Base",override.delta,true);
  const t=await readImport(database(source,[drained,base],{"data/scenes.db":encode(scene([override,linked]))}));
  const {mapped}=await findings(t);
  expect(mapped("Drained")).toMatchObject({type:"npc",system:{creature:{level:0},negativeLevels}});
  expect(mapped("Undrained").system.creature?.level).not.toBe(0);
  expect(mapped("DrainedToken").delta.system).toMatchObject({creature:{level:0},negativeLevels});
  expect(mapped("LinkedToken").delta).toBeUndefined();
});

it.each(["npc","character"])("P16R1 H2 keeps verified class HD on a manual %s and its drained token",async type=>{
  const negativeLevels={temp:1,permanent:0};
  const hd={_id:"RacialHD",name:"Racial HD",type:"class",system:{level:4,hp:24}};
  const base=actor("Known","Known HD",{attributes:{hp},negativeLevels},{type,items:[hd]});
  const mark=token("KnownToken","Known",{system:{negativeLevels:{temp:2}}});
  const t=await readImport(database("pf1",[base],{"data/scenes.db":encode(scene([mark]))}));
  const {mapped}=await findings(t);
  const system=mapped("Known HD").system,delta=mapped("KnownToken").delta.system;
  expect(system.creature?.level??system.battle?.level).toBe(4);
  expect(delta).toMatchObject({negativeLevels:{temp:2,permanent:0}});
  expect(delta.creature?.level??delta.battle?.level??system.creature?.level??system.battle?.level).toBe(4);
});
it("P16R1 marks unknown HD on fixed PCs and independent drained tokens",async()=>{
  const negativeLevels={temp:1,permanent:0};
  const docs=[actor("PC","PC",{attributes:{hp},negativeLevels},{type:"character"}),
    actor("Base","Base",{attributes:{hp}},{type:"character"})];
  const override=token("Independent","Base",{system:{negativeLevels}});
  const {mapped}=await findings(await readImport(database("pf1",docs,{"data/scenes.db":encode(scene([override]))})));
  expect(mapped("PC").system.creature?.level).toBe(0);
  expect(mapped("Independent").delta.system.creature?.level).toBe(0);
});
it.each([false,true])("P16R2 uses independent HD for a drained token, inherited drain=%s",async inherited=>{
  const negativeLevels={temp:1,permanent:0};
  const hd={_id:"HD",name:"HD",type:"class",system:{level:1,hp:10}};
  const base=actor("Base","Base",{attributes:{hp},...(inherited && {negativeLevels})},{items:[hd]});
  const changed=token("Changed","Base",{system:{negativeLevels},items:[{_id:"HD",system:{level:4}}]});
  const unknown=token("Unknown","Base",{system:{negativeLevels},items:[{_id:"HD",_deleted:true}]});
  const {mapped}=await findings(await readImport(database("pf1",[base],{"data/scenes.db":encode(scene([changed,unknown]))})));
  expect(mapped("Changed").delta?.system.creature?.level).toBe(4);
  expect(mapped("Unknown").delta?.system.creature?.level).toBe(0);
  expect(mapped("Base").system.creature?.level).toBe(inherited?1:undefined);
});
it.each(["",{}, {formula:""},{formula:"",total:0},null])("P16R2 fills empty SR slot %# without a conflict",async sr=>{
  const base=actor("Base","Base",{attributes:{hp,sr},traits:{defenses:"DR 5/magic; SR 18"}});
  const {plan,mapped}=await findings(await readImport(database("pf1",[base])));
  expect(mapped("Base").system.battle.sr).toBe(18);
  expect(plan("Base").notes.join(" ")).not.toMatch(/SR (?:结构字段|缺少可靠|公式字面值)/);
});
it("P16R2 merges independent energy and DR changes around unresolved source fields",async()=>{
  const base=actor("Base","Base",{attributes:{hp},traits:{dr:"5/magic",eres:{value:{acid:4,cold:3}},di:{value:["fire"]}}});
  const energy=token("Energy","Base",{system:{traits:{dr:"5/conditional",eres:{value:{cold:7,sonic:9}}}}});
  const physical=token("Physical","Base",{system:{traits:{dr:"8/silver",eres:{value:{cold:"special",electric:5}}}}});
  const {mapped,plan}=await findings(await readImport(database("pf1",[base],{"data/scenes.db":encode(scene([energy,physical]))})));
  for (const [name,amount,bypass,cold,type,n] of [["Energy",5,"magic",7,"sonic",9],["Physical",8,"silver",3,"electricity",5]]) {
    const d=mapped(name).delta.system.defenseArray;
    expect(d.dr).toMatchObject([{amount,requires:[bypass]}]);
    expect(d.energy).toEqual(expect.arrayContaining([expect.objectContaining({type:"acid",resistance:4}),
      expect.objectContaining({type:"fire",immune:true}),expect.objectContaining({type:"cold",resistance:cold}),
      expect.objectContaining({type,resistance:n})]));
    expect(plan(name).notes.join(" ")).toMatch(/核对/);
  }
});
it("P16R2 keeps verified native array rows when another inherited row is invalid",async()=>{
  const dr={amount:5,requires:["magic"],match:"all"};
  const fire={type:"fire",resistance:5,immune:false,vulnerable:false};
  const bad={type:"cold",resistance:"conditional",immune:false,vulnerable:false};
  const base=actor("Native","Native",{attributes:{hp},defenseArray:{dr:[dr],energy:[bad,fire],conceal:20}});
  const mark=token("Mark","Native",{system:{defenseArray:{energy:[bad,fire,{...fire,type:"sonic",resistance:8}]}}});
  const {mapped}=await findings(await readImport(database("pf1",[base],{"data/scenes.db":encode(scene([mark]))})));
  expect(mapped("Native").system.defenseArray).toMatchObject({dr:[dr],energy:[fire],conceal:20});
  expect(mapped("Mark").delta?.system.defenseArray).toMatchObject({dr:[dr],energy:[fire,{type:"sonic",resistance:8}],conceal:20});
});
it("P16R1 fills blank SR from defense text and flags conflicting explicit SR",async()=>{
  const docs=[{formula:"",total:0},{formula:"15",total:15}].map((sr,i)=>actor(`SR${i}`,`SR${i}`,
    {attributes:{hp,sr},traits:{defenses:"DR 5/magic; SR 18"}}));
  const {mapped,plan}=await findings(await readImport(database("pf1",docs)));
  expect(mapped("SR0").system.battle.sr).toBe(18);
  expect(mapped("SR1").system.battle.sr).toBe(15);
  expect(plan("SR1").notes.join(" ")).toMatch(/SR.*冲突/);
});

const hiddenLoot={
  _id:"Hidden",type:"loot",name:"P16SecretName",img:"worlds/core-import/P16SecretImage.png",
  _stats:{compendiumSource:"Compendium.pf1.items.Item.P16SecretLink"},
  system:{quantity:2,weight:1,description:{value:"P16SecretText @UUID[Item.P16SecretBodyLink]"}}
};
const hiddenPile=items=>actor("Pile","Test pile",{},{
  flags:{"item-piles":{data:{enabled:true,type:"pile"}}},items
});
const visibleLoot={_id:"Visible",name:"Visible gear",type:"loot",system:{quantity:2,weight:1,identified:true}};
function expectHiddenShell(row,uuid) {
  expect(row).toMatchObject({uuid,kind:"Item",unidentified:true,links:[]});
  expect(row.name).toMatch(/未鉴定|未辨识|未识别|unidentified/i);
  expect(row.body).toBeUndefined();
  expect(row.img).toBeUndefined();
  expect(row.notes.join(" ")).toMatch(/未鉴定|未辨识|未识别|unidentified/i);
  expect(JSON.stringify(row)).not.toMatch(/P16Secret|sealed/i);
}

it.each([
  ["PF1 identified:false","pf1",{identified:false},{}],
  ["Item Piles unidentified flag","pf1",{},{"item-piles":{item:{identified:false}}}],
  ["PF2e unidentified status","pf2e",{identification:{status:"unidentified",unidentified:{name:"P16SecretAlias"}}},{}]
])("P16R1 M2 redacts offline loot (%s) and keeps its shell out of mapped inventory",async(_label,source,identification,flags)=>{
  const item={...hiddenLoot,flags,system:{...hiddenLoot.system,...identification}};
  const t=await readImport(database(source,[hiddenPile([item,visibleLoot])],{[hiddenLoot.img]:new Uint8Array([1,2,3])}));
  const {plans,plan,mapped}=await findings(t);
  const hidden=plans.find(p=>p.row.uuid==="Actor.Pile.Item.Hidden");
  expectHiddenShell(hidden.row,"Actor.Pile.Item.Hidden");
  expect(hidden.type).toBe("Archive");
  expect(t.manifest.media.map(m=>m.path)).not.toContain(hiddenLoot.img);
  expect(plan("Visible gear").type).toBe("Item");
  if (source==="pf1") expect(mapped("Visible gear")).toMatchObject({type:"gear",system:{quantity:2}});
});

it("P16R1 M2 redacts an online PF1 unidentified item before collecting text, references or media",async()=>{
  vi.stubGlobal("Hooks",{on:()=>{}});
  vi.stubGlobal("document",{createElement:()=>({
    set innerHTML(text) {this.content={textContent:text,querySelectorAll:()=>[]};}
  })});
  const {snapshot}=await import("../src/exchange/exporter");
  const raw={...hiddenLoot,system:{...hiddenLoot.system,identified:false}};
  const liveItem={...raw,uuid:"Actor.Pile.Item.Hidden",documentName:"Item",toObject:()=>raw};
  const pile=hiddenPile([raw]);
  const paths=new Set();
  const rows=snapshot({...pile,uuid:"Actor.Pile",documentName:"Actor",items:[liveItem],toObject:()=>pile},"actors",paths);
  const t=await readImport(await makeZip(transferHeader,rows,{}));
  const {plans}=await findings(t);
  const hidden=plans.find(p=>p.row.uuid===liveItem.uuid);
  expectHiddenShell(hidden.row,liveItem.uuid);
  expect(hidden.type).toBe("Archive");
  expect(paths.size).toBe(0);
  const older={...transferHeader,exporter:"1.4.18"};
  const previous=await readImport(await makeZip({...transferHeader,exporter:"1.4.19"},rows,{}));
  expectHiddenShell(previous.rows.find(r=>r.unidentified),liveItem.uuid);
  await expect(makeZip(older,rows,{})).rejects.toThrow("Invalid unidentified item");
  const prior=await readImport(await makeZip(older,rows.filter(r=>!r.unidentified),{}));
  expect(prior.rows[0].core).toEqual({kind:"loot"});

  const gm={id:"gm",isGM:true,active:true};
  vi.stubGlobal("game",{user:gm,users:new Map([[gm.id,gm]]),settings:{get:()=>gm.id},socket:{connected:true}});
  vi.stubGlobal("foundry",{utils:{fromUuid:async()=>null}});
  const create=vi.fn();
  vi.stubGlobal("CONFIG",{Item:{documentClass:{create}},JournalEntry:{documentClass:{create}}});
  const {prepare,migrate}=await import("../src/exchange/importer");
  const prepared=await prepare(t,new Map([["Actor.Pile",{action:"skip"}]]),new Map());
  const result=await migrate(t,prepared,{secret:"archive-test",limit:10,stop:()=>false,progress:()=>{},media:false});
  expect(prepared.links.has(liveItem.uuid)).toBe(false);
  expect(result.entries.find(e=>e.source===liveItem.uuid)).toMatchObject({status:"review"});
  expect(result.created).toBe(0);
  expect(create).not.toHaveBeenCalled();
});

it("P16R1 M7 combines DR-only native arrays, empty trait fields and per-energy text facets",async()=>{
  const nativeDR={amount:5,requires:["magic"],match:"all"};
  const doc=actor("Guards","Layered defenses",{
    attributes:{hp,resistances:[{type:"cold",value:7}]},
    defenseArray:{dr:[nativeDR],conceal:20},
    traits:{eres:{value:[]},di:{value:[]},defenses:"Immune cold; Resist fire 5; Vulnerability to fire"},
    immunities:[{type:"acid"}]
  });
  const t=await readImport(database("pf1",[doc]));
  expect(t.rows[0].core.defenseArray).toMatchObject({conceal:20,dr:[nativeDR],energy:expect.arrayContaining([
    {type:"acid",resistance:0,immune:true,vulnerable:false},
    {type:"cold",resistance:7,immune:true,vulnerable:false},
    {type:"fire",resistance:5,immune:false,vulnerable:true}
  ])});
});

it("P16R1 M7 warns on conflicting resistance without taking the stronger value or losing other facets",async()=>{
  const doc=actor("Conflict","Defense conflict",{attributes:{hp},traits:{dr:"5/magic",
    eres:{value:{fire:12}},defenses:"Resist fire 4, cold 6; Immune fire"}});
  const t=await readImport(database("pf1",[doc]));
  const row=t.rows[0],{dr,energy}=row.core.defenseArray;
  expect(dr).toEqual([{amount:5,requires:["magic"],match:"all"}]);
  expect(energy).toEqual(expect.arrayContaining([
    expect.objectContaining({type:"cold",resistance:6}),expect.objectContaining({type:"fire",immune:true})
  ]));
  expect(energy.find(e=>e.type==="fire").resistance).toBeLessThanOrEqual(4);
  const {mapped}=await findings(t);
  expect(mapped("Defense conflict").system.energy?.fire?.resistance??0).toBeLessThanOrEqual(4);
  expect(row.notes.join(" ")).toMatch(/冲突|不一致|conflict|disagree/i);
});

it("P16R1 M8 prefers verified SR totals online and offline and flags a literal disagreement",async()=>{
  vi.stubGlobal("Hooks",{on:()=>{}});
  const {snapshot}=await import("../src/exchange/exporter");
  const stored=actor("Resistant","SR check",{attributes:{hp,sr:{formula:"17",total:19}}});
  const formula="@attributes.hd.total + 8";
  const expression=actor("Expression","Expression",{attributes:{hp,sr:{formula,total:22}}});
  const offline=await readImport(database("pf1",[stored,expression]));
  const live={...stored.system,attributes:{hp,sr:{formula:"17",total:23}}};
  const online={...stored,uuid:"Actor.Resistant",documentName:"Actor",system:live,toObject:()=>stored};
  const onlineExpression={...expression,uuid:"Actor.Expression",documentName:"Actor",toObject:()=>expression};
  const rows=[online,onlineExpression].flatMap(doc=>snapshot(doc,"actors",new Set()));
  const current=await readImport(await makeZip(transferHeader,rows,{}));
  for (const [t,sr] of [[offline,19],[current,23]]) {
    const row=t.rows.find(r=>r.name==="SR check");
    expect(row.core.sr).toBe(sr);
    if (row.actor.offline) expect(row.actor.offline.sr).toBe(sr);
    expect(row.notes.join(" ")).toMatch(/SR.*(?:不一致|不同|冲突|差异|disagree|mismatch)/i);
    expect((await findings(t)).mapped("SR check").system.battle.sr).toBe(sr);
    const opaque=t.rows.find(r=>r.name==="Expression");
    expect(opaque.core.sr).toBe(22);
    expect(JSON.stringify(opaque)).not.toContain(formula);
  }
});

it("P16R1 M9 imports explicitly current trait text and structured legacy injuries but not attack recipes",async()=>{
  const recipe="Adder venom (Fort DC 16, onset 1 minute, frequency every minute, effect 1 Con damage, cure 2 consecutive saves)";
  const base=actor("Exposed","Exposed",{attributes:{hp},afflictions:[poison],
    traits:{poison:recipe,disease:`Disease: ${disease}\nCurrent disease: ${disease.replace("Ash fever","Bog fever")}`}});
  const legacy=actor("LegacyPoison","Legacy poison",{attributes:{hp},poison});
  const clean=actor("Clean","Clean",{attributes:{hp}});
  const mark=token("RecipeOnly","Clean",{system:{traits:{poison:{...poison,name:"Passive venom"}}}});
  const t=await readImport(database("pf1",[base,legacy,clean],{"data/scenes.db":encode(scene([mark]))}));
  const {mapped,plan}=await findings(t);
  expect(mapped("Exposed").system.survival.afflictions.map(a=>a.name).sort()).toEqual(["Bog fever","Glass nettle"]);
  expect(mapped("Legacy poison").system.survival.afflictions).toEqual([expect.objectContaining(poison)]);
  expect(plan("Exposed").notes.join(" ")).toMatch(/毒病|affliction/i);
  expect(plan("RecipeOnly").row.core?.afflictions).toBeUndefined();
  expect(mapped("RecipeOnly").delta).toBeUndefined();
  expect(plan("RecipeOnly").notes.join(" ")).toMatch(/毒病|affliction/i);
});
