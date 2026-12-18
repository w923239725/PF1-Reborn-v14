import { afterEach, expect, it, vi } from "vitest";
import { actorRules, ruleValue } from "../src/character/house";
import { activeRules, character, protectedPath } from "../src/character/actor";
import { derive, emptyBag } from "../src/character/rules";
import { aboveWorn, canEquip, wornGear } from "../src/content/crb2/gear";
import { passiveBonuses, saveBonus } from "../src/spells/effects";
import { defenseModifier, touchModifier } from "../src/spells/profile";
import { skillModifier } from "../src/spells/cast";
import { preview } from "../src/sheet/combat-attacks";
import { timedAbilityBoosts, timedBonuses } from "../src/time/effects";
import { previewLoad } from "../src/quarter/load";
import { applySpecialties } from "../src/content/character";
import { emptyPolicy } from "../src/governance/policy";
import { catalog } from "../src/content/catalog";
import { itemRefs } from "../src/governance/changes";
import { buffSources } from "../src/item/buff";
import { formula } from "../src/item/changes";
import { baseDetails, validateDetails } from "../src/item/details";
import { itemEditor } from "../src/item/service";
import { pickerIndex } from "../src/picker";
import { packing } from "../src/sheet/inventory-packing";

afterEach(()=>vi.unstubAllGlobals());
const change={kind:"adjust",target:"ac",type:"morale",when:"always",formula:"2",reason:"Practice"};
const build={version:1,race:"human",flexible:"wis",scores:{str:10,dex:16,con:10,int:10,wis:10,cha:10},
  steps:[{job:"fighter",die:10,feats:[],choice:"",variants:[],ranks:{climb:1}}]};
const gear=(id,fields={})=>({kind:"gear",contentId:id,carried:true,equipped:true,quantity:1,weight:0,...fields});
function hero(...items) {
  const policy=emptyPolicy(),actor={type:"character",id:"hero",items,system:{build,magic:{},house:{entries:[]},
    hp:{value:10,max:10},wallet:emptyBag().wallet,loadout:{active:"",profiles:[],bab:0,bypass:"none"}},getFlag:()=>undefined};
  vi.stubGlobal("game",{time:{worldTime:0},modules:new Map(),actors:new Map([[actor.id,actor]]),
    settings:{settings:new Map([["pf1-reborn.governance",{}]]),get:(_,k)=>k==="governance"?policy:undefined}});
  return {actor,policy};
}

it("stops existing changes and timed presets when a book, pack or either ID becomes restricted",()=>{
  const item={id:"buff",type:"buff",system:{contentId:"bless",details:{category:"buff",spell:"heroism",changes:[change]}}};
  const {actor,policy}=hero(item);
  expect(activeRules(actor)).toHaveLength(1);
  expect(timedBonuses(actor).length).toBeGreaterThan(0);
  for (const restrictions of [{disabledBooks:["crb"]},{disabledPacks:["pf1-reborn-core"]},
    ...["bless","heroism"].map(id=>({bans:[{kind:"content",id,reason:""}]}))]) {
    Object.assign(policy,emptyPolicy(),restrictions);
    expect(activeRules(actor)).toEqual([]);
    expect(timedBonuses(actor)).toEqual([]);
  }
  item.system.details.spell="bulls-strength";
  Object.assign(policy,emptyPolicy());
  expect(timedAbilityBoosts(actor).str).toBe(4);
  policy.bans.push({kind:"content",id:"bulls-strength",reason:""});
  expect(timedAbilityBoosts(actor).str).toBe(0);
});

it.each([{seal:"hidden"},{_source:{identification:{status:"misidentified"}}},{_source:{identified:false}}])(
  "ignores masked gear, feats and buff presets in the derived view: %j",mask=>{
    const ring=gear("magic-ring-of-protection-2",{details:{category:"magic",changes:[change]}});
    const {actor}=hero({id:"ring",type:"gear",system:ring},{type:"feat",system:{...mask,details:{changes:[change]}}},
      {type:"buff",system:{...mask,details:{category:"buff",spell:"heroism"}}});
    expect(character(actor).values.ac).toBe(17);
    Object.assign(ring,mask);
    expect(character(actor).values.ac).toBe(13);
    expect(activeRules(actor)).toEqual([]);
    expect(buffSources(actor)).toEqual([]);
    expect(wornGear([ring])).toEqual([]);
    expect(canEquip(actor,"ring",ring)).toBe(false);
  });

it("suppresses carried weapon changes when a form melds the weapon slot",()=>{
  const {actor}=hero({type:"gear",system:gear("weapon-longsword",{details:{category:"weapon",changes:[change]}})});
  expect(activeRules(actor)).toHaveLength(1);
  actor.system.activePolymorph={mechanics:{meld:true}};
  expect(activeRules(actor)).toEqual([]);
});

it.each(["4","-4"])("uses the card's effective strength for load checks (%s)",formula=>{
  const {actor}=hero({id:"strength",type:"feat",system:{details:{changes:[{...change,target:"str",formula}]}}});
  const {enc}=character(actor);
  expect(previewLoad(actor,0).light).toBe(enc.limits[0]);
  expect(previewLoad(actor,enc.limits[2]+1).band).toBe("over");
  expect(previewLoad(actor,enc.limits[2]).band).toBe("heavy");
});

it("compares a catalog trait and typed changes in the same stack",()=>{
  const {actor}=hero({id:"one",type:"trait",system:{contentId:"trait-reactionary"}},
    {id:"two",type:"feat",system:{details:{changes:[{...change,type:"trait",target:"initiative",formula:"1"}]}}});
  expect(character(actor).values.initiative).toBe(5);
  actor.items[1].system.details.changes[0].formula="3";
  expect(character(actor).values.initiative).toBe(6);
});

it.each([1,3])("takes only the stronger typed worn or declared bonus (%i)",amount=>{
  const bag=emptyBag();
  bag.gear=["ring-of-protection-2","amulet-of-natural-armor-2","cloak-of-resistance-2","boots-of-striding-and-springing"]
    .map(id=>gear(`magic-${id}`));
  const base=derive(build,bag).values;
  bag.rules=[["ac","deflection"],["ac","naturalEnhancement"],["fort","resistance"],["ref","resistance"],
    ["will","resistance"],["speed","enhancement"]].map(([target,type])=>({kind:"adjust",target,type,typed:true,
      amount:target==="speed"?amount*5:amount}));
  const actual=derive(build,bag).values,extra=Math.max(0,amount-2);
  for(const k of ["fort","ref","will","ac","speed"]) expect(actual[k]-base[k]).toBe(extra*(k==="ac"?2:k==="speed"?5:1));
});

it.each([["armor",gear("magic-bracers-of-armor-2"),4],["armor",gear("",{kind:"armor",defense:6,dexCap:-1,penalty:0}),6],
  ["shield",gear("",{kind:"shield",defense:2,dexCap:-1,penalty:0}),4]])("deduplicates %s on normal and flat AC", (type,item,best)=>{
  const rules=["ac","flat"].map(target=>({target,type,kind:"adjust",amount:4,typed:true}));
  expect(derive(build,{...emptyBag(),gear:[item],rules}).values).toMatchObject({ac:13+best,flat:10+best});
});

it.each(["override","rule","ruling","slot"])("does not charge inactive static bonuses against buffs after %s fixes Fortitude",mode=>{
  const bag=emptyBag(),fixed={fort:5};
  bag.rules=[{target:"fort",kind:"adjust",type:"resistance",typed:true,amount:4}];
  if(mode==="rule")bag.rules.push({target:"fort",kind:"set",amount:5});
  if(mode==="ruling")bag.ruling={values:fixed};
  if(mode==="slot")bag.ruling={values:{},slots:{fort:{mode:"set",amount:5}}};
  const d=derive(build,bag,mode==="override"?fixed:{});
  const list=aboveWorn([{source:"spell",stat:"save",type:"resistance",value:1}],d);
  expect(d.values.fort).toBe(5);
  expect(d.values.fort+saveBonus(list,"fort")).toBe(6);
});

it("nets one-use guidance only on its matching skill and save",()=>{
  const {actor}=hero({id:"feat",type:"feat",system:{details:{changes:["skill:climb","fort"].map(target=>
    ({...change,target,type:"competence"}))}}});
  const list=aboveWorn([{source:"guidance",stat:"guidance",type:"competence",value:1}],character(actor));
  expect(skillModifier({id:"climb",ability:"str"},list,new Set())).toBe(0);
  expect(skillModifier({id:"swim",ability:"str"},list,new Set())).toBe(1);
  expect(saveBonus(list,"fort")).toBe(0);
  expect(saveBonus(list,"ref")).toBe(1);
});

it("nets timed saves against only the corresponding static adjustment and keeps penalties",()=>{
  const {actor}=hero({id:"ring",type:"gear",system:gear("magic-cloak-of-resistance-2")},
    {id:"feat",type:"feat",system:{details:{changes:[{...change,target:"fort",type:"resistance",formula:"4"}]}}},
    {id:"ward",type:"buff",system:{details:{spell:"resistance",category:"buff"}}});
  const d=character(actor);
  const list=aboveWorn([{source:"ward",stat:"save",type:"resistance",value:3},
    {source:"curse",stat:"save",type:"resistance",value:-1}],d);
  expect(saveBonus(list,"fort")).toBe(-1);
  expect(saveBonus(list,"ref")).toBe(0);
  expect(saveBonus(list,"will")).toBe(0);
  actor.items.shift();
  expect(saveBonus(passiveBonuses(actor),"fort")).toBe(0);
  expect(saveBonus(passiveBonuses(actor),"will")).toBe(1);
});

it("compares AC adjustments per defense, including armor and shield without double counting equipment",()=>{
  const {actor}=hero({id:"ring",type:"gear",system:gear("magic-ring-of-protection-2")},
    {id:"ward",type:"feat",system:{details:{changes:["deflection","naturalEnhancement","armor","shield"].map(type=>
      ({...change,type,formula:"4"}))}}});
  const list=aboveWorn(["deflection","naturalEnhancement","armor","shield"].map(type=>({stat:"ac",source:type,type,value:5})),character(actor));
  expect(defenseModifier(list,actor,false,false)).toBe(4);
  expect(defenseModifier(list,actor,true,false)).toBe(3);
  expect(defenseModifier(list,actor,false,true)).toBe(18);
});

it("nets general and perception-only bonuses for each skill, specialty and trained knowledge separately",()=>{
  const changes=[["climb","morale","2"],["craft","morale","1"],["perception","competence","5"],
    ["knowledgeArcana","competence","1"]].map(([id,type,formula])=>({...change,target:`skill:${id}`,type,formula}));
  const {actor}=hero({id:"skills",type:"feat",system:{details:{changes}}},
    {id:"morale",type:"buff",system:{details:{category:"buff",spell:"heroism"}}});
  actor.system.timed={entries:[{id:"0000000000000001",kind:"spell",key:"heightened-awareness",level:2,end:60}]};
  const list=passiveBonuses(actor);
  const extra=(id,rank=1)=>skillModifier({id,rank,ability:"int"},list,new Set());
  expect(extra("climb")).toBe(0);
  expect(extra("craft:glass")).toBe(1);
  expect(extra("perception")).toBe(2);
  expect(extra("knowledgeArcana")).toBe(3);
  expect(extra("knowledgeNature")).toBe(4);
  expect(extra("knowledgeNature",0)).toBe(2);
});

it.each(["attack","cmb"])("uses %s bonuses only on the displayed roll, not on spell touch attacks",target=>{
  const {actor}=hero({id:"training",type:"feat",system:{details:{changes:[{...change,target}]}}},
    {id:"morale",type:"buff",system:{details:{category:"buff",spell:"heroism"}}});
  actor.system.attack={morale:0,markedMorale:0};
  const list=passiveBonuses(actor),d=character(actor);
  const state={ctx:{actor,hero:d},mods:{list,conditions:new Set()},bab:1,keys:[]};
  expect(preview(state,actor,"main",true).attack).toBe(target==="cmb"?0:2);
  expect(preview(state,actor,"main").attack).toBe(target==="attack"?0:2);
  expect(touchModifier(actor,{uuid:"other"},list,false)).toBe(d.values.bab+d.mods.str+2);
});

it("sets the full skill total, not an extra bonus on top of class ranks",()=>{
  const total=kind=>derive(build,{...emptyBag(),rules:[{target:"skill:climb",kind,amount:10,typed:true}]})
    .ranks.find(r=>r.id==="climb").total;
  expect(total("adjust")).toBe(14);
  expect(total("set")).toBe(10);
});

it("keeps the fixed skill total when an item supplies ranks or a new branch",()=>{
  const rules=["perception","craft"].map(k=>({target:`skill:${k}`,kind:"set",amount:10,typed:true}));
  const d=derive(build,{...emptyBag(),rules});
  applySpecialties(d,[{key:"perception",id:"perception",rank:1},{key:"craft",id:"craft:glass",branch:"Glass",rank:1}],true);
  for(const id of ["perception","craft:glass"]) expect(d.ranks.find(s=>s.id===id)).toMatchObject({rank:1,total:10});
});

it("searches mixed scripts and alternatives, then orders Roman and decimal suffixes before paging",()=>{
  const rows=["X","II","3"].map((id,i)=>({id,label:`召唤 ${id}`,aliases:[`Summon ${id}`,"呼唤"],
    group:"spell",tags:["arcane"],state:i?"met":"missing"}));
  const search=pickerIndex(rows);
  expect(search("呼唤ＳＵＭＭＯＮ","arcane").map(r=>r.id)).toEqual(["II","3","X"]);
  expect(search("召唤","spell","missing")).toEqual([rows[0]]);
  expect(search("Summon","gear")).toEqual([]);
  expect(search("召唤　３")).toEqual([rows[2]]);
});

it("opens catalog defaults without allowing an invalid default to poison later edits",()=>{
  const invalid=[];
  for (const e of catalog) {
    try {validateDetails(baseDetails(e.contentId,e.type));}
    catch(error) {invalid.push([e.contentId,error.issues?.[0]]);}
  }
  expect(invalid.slice(0,5)).toEqual([]);
});

it("evaluates only bounded arithmetic and exact class counts",()=>{
  expect(formula("min(5, ceil(@item.level / 3) + @classes.fighter.level)",7,
    [{job:"fighter"},{job:"wizard"}])).toBe(4);
  for (const v of ["-1/0","@classes.fake.level","@item.level.foo","1;return 7","Math.max(1,2)",
    "1000","1".repeat(161),"(".repeat(30)+"3"+")".repeat(30),"floor(1,2)","min(2)","-2**3","1+2)"])
    expect(()=>formula(v)).toThrow(RangeError);
  const data={category:"feat",changes:[change]};
  for (const c of [{target:"system.hp"},{reason:"<img>"},{reason:"\u202e"},{script:"foo"},{formula:"@actor.hp"}])
    expect(()=>validateDetails({...data,changes:[{...change,...c}]})).toThrow();
  expect(()=>validateDetails({...data,actions:[{name:"A",technique:{template:"special",manual:"<img>"}}]})).toThrow();
  expect(()=>validateDetails({...data,activeAction:1,actions:[]})).toThrow();
});

it("keeps only active changes, re-evaluates injury and expires both the preset and its changes",()=>{
  vi.stubGlobal("game",{time:{worldTime:10},settings:{get:()=>({entries:[]})}});
  const item=(id,formula,patch={})=>({id,type:"buff",system:{enabled:true,details:{category:"buff",spell:"heroism",
    level:5,changes:[{...change,formula}],expiresAt:12},...patch}});
  const a={system:{house:{entries:[]},magic:{},hp:{value:9},build:{steps:[{job:"fighter"}]}},
    items:[item("A","3"),item("B","2"),item("C","7",{enabled:false}),item("D","8",{seal:"sealed"}),
      item("E","10",{identified:false})]};
  a.items[1].system.details.changes.push({...change,type:"untyped",when:"wounded",formula:"@classes.fighter.level"});
  expect(ruleValue(10,"ac",actorRules(a,10))).toBe(14);
  a.system.hp.value=10;
  expect(ruleValue(10,"ac",actorRules(a,10))).toBe(13);
  expect(buffSources(a)).toHaveLength(2);
  game.time.worldTime=12;
  expect(actorRules(a,10)).toEqual([]);
  expect(buffSources(a)).toEqual([]);
});

it("accounts for inactive spell actions, blocks direct replacements and never edits a sealed item",async()=>{
  const d=validateDetails({category:"feat",actions:["bless","haste"].map(spell=>({name:spell,technique:{template:"sla",spell}}))});
  expect(itemRefs({details:d}).filter(r=>r.use==="action").map(r=>r.contentId)).toEqual(["bless","haste"]);
  for (const path of ["system.details.changes","system.==details","system.-=details"]) expect(protectedPath(path)).toBe(true);
  vi.stubGlobal("game",{ready:true,user:{isGM:true}});
  const editor=itemEditor({system:{identified:false}},true);
  expect(editor.mode).toBe("read");
  await expect(editor.save({})).rejects.toThrow("Blocked");
});

it("discounts nested contents only within capacity, never through a second weight reduction",()=>{
  const gear=(id,weight,details)=>({id,type:"gear",system:{kind:"gear",weight,quantity:1,carried:true,details}});
  const bag=gear("bag",1,{category:"container",capacity:10,weightPercent:50});
  const box=gear("box",2,{category:"container"}),kit=gear("kit",8);
  const links=JSON.stringify([["box","bag"],["kit","box"]]);
  const pack=()=>packing([kit,bag,box],links);
  expect(pack().weights.get("kit")).toBe(4);
  kit.system.weight=9;
  expect(pack().weights.size).toBe(0);
  expect(pack().overloaded.has("bag")).toBe(true);
  box.system.details.weightPercent=0;
  expect(pack().parents.size).toBe(0);
});
