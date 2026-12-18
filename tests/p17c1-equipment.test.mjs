import { expect, it } from "vitest";
import { legacyItem, legacyItemSchema } from "../src/exchange/legacy-items";
import { migratedItem, migratedProfiles } from "../src/exchange/equipment";
import { attackScheme, loadout } from "../src/rules/loadout";
import { compatible, technique } from "../src/rules/technique";
import { wornBonuses } from "../src/content/crb2/gear";

const owner={stats:{bab:0},attributes:{str:14,dex:10,con:12,int:14,wis:12,cha:10},
  classes:[{name:"Alchemist",level:5}],offline:{attack:16}};
const sword={equipped:true,carried:true,weaponSubtype:"1h",enh:2,masterwork:true,actions:[{
  actionType:"mwak",ability:{attack:"_default",damage:"str",critRange:19},attackBonus:"0",
  damage:{parts:[{formula:"sizeRoll(1, 8, @size)",types:["slashing"]}]},extraAttacks:{type:"standard"}
}]};
function fixture(name,subtype,system,options={}) {
  const notes=[];
  return {kind:"Item",group:"actors",uuid:`Actor.hero.Item.${options.id??"item"}`,name,subtype,notes,links:[],
    item:{count:options.count??1,weight:options.weight??0,equipped:system.equipped===true,book:"",
      level:null,prepared:null,remaining:null,legacy:legacyItem({name,type:subtype,...options.raw},system,notes)}};
}

it("preserves zeros and provenance without storing formulas or arbitrary system fields",()=>{
  const row=fixture("  旧式匕首  ","weapon",{...sword,enh:0,tag:"source_dagger",baseTypes:["Dagger"],
    uses:{max:0,value:0,per:"day"},actions:[{...sword.actions[0],range:{units:"ft",value:"0"},
      ability:{...sword.actions[0].ability,max:0},save:{type:"ref",dc:"0"}}],unsafeExtras:{value:1}},
  {raw:{_stats:{compendiumSource:"Compendium.pf1.weapons-and-ammo.Item.fOSuWwRSZLTrROch"}}});
  const data=legacyItemSchema.parse(row.item.legacy);
  expect(data).toMatchObject({canonicalName:"旧式匕首",baseName:"Dagger",tag:"source_dagger",
    compendiumSource:"Compendium.pf1.weapons-and-ammo.Item.fOSuWwRSZLTrROch",weapon:{enhancement:0},
    uses:{max:0,remaining:0,daily:true},actions:[{bonus:0,range:0,dc:0,strengthCap:0,
      parts:[{count:1,faces:8,flat:0,types:["slashing"]}]}]});
  expect(JSON.stringify(data)).not.toMatch(/formula|unsafeExtras|@size/);
});

it("discards unsafe action fields and expressions but retains independent safe parts without enabling the effect",()=>{
  const payload="globalThis.postMessage('not-a-roll')";
  const row=fixture("Unknown action","feat",{actions:[{
    actionType:"rsak",attackBonus:payload,scriptCalls:[{value:payload}],command:payload,touch:true,
    save:{dc:"20 + @abilities.int.mod",type:"ref"},
    damage:{parts:[{formula:"2d6 + 0",types:["fire"]},{formula:payload,types:["fire"]},
      {formula:"1d8r<3",types:["cold"]},{formula:"1d6",types:["made-up"]}]}
  }]});
  const value=row.item.legacy;
  expect(value.actions[0]).toMatchObject({attack:"rsak",touch:true,save:"ref",review:true,
    parts:[{count:2,faces:6,flat:0,types:["fire"]}]});
  expect(value.actions[0].bonus).toBeUndefined();
  expect(value.actions[0].dc).toBeUndefined();
  expect(JSON.stringify([value,row.notes])).not.toContain("globalThis");
  expect(legacyItemSchema.safeParse({...value,actions:[{...value.actions[0],command:payload}]}).success).toBe(false);
  expect(legacyItemSchema.safeParse({...value,actions:[{parts:[{count:2,faces:6,flat:0,types:["fire"],formula:payload}]}]}).success).toBe(false);
  const item=migratedItem(row,owner,"fixed",row.notes);
  expect(technique.parse(item.system.technique)).toMatchObject({manual:expect.any(String),parts:[{count:2,flat:0}]});
  expect(row.notes.some(x=>x.includes("手裁"))).toBe(true);
});

it("maps armored inventory and leaves fixed totals isolated from equipped effects",()=>{
  const row=fixture("Chainmail +2","equipment",{slot:"armor",equipmentSubtype:"mediumArmor",equipped:true,
    armor:{value:6,total:8,enh:2,dex:0,acp:5},masterwork:true});
  const shield=fixture("Buckler","equipment",{slot:"shield",equipped:true,armor:{value:1,enh:0,acp:0}});
  const notes=[];
  expect(migratedItem(row,owner,"build",notes)).toMatchObject({type:"gear",system:{
    kind:"armor",equipped:true,defense:8,dexCap:0,penalty:4,restrictive:true,heavy:false}});
  expect(migratedItem(row,owner,"fixed",notes).system).toMatchObject({equipped:false,defense:8});
  expect(migratedItem(shield,owner,"build",notes).system).toMatchObject({equipped:true,kind:"shield",defense:1,dexCap:-1,penalty:0});
  expect(notes.join()).toContain("不再装备叠加");
});

it.each([
  ["Ring of Protection (+2)",undefined,"ring-of-protection-2"],
  ["翻译后名称", "9Uxwqax0pLPyT2j7","amulet-of-natural-armor-1"],
  ["抗力披风 +3",undefined,"cloak-of-resistance-3"],
  ["巨人力量腰带＋４",undefined,"belt-of-giant-strength-4"],
  ["无匹智力头带 +6",undefined,"headband-of-vast-intelligence-6"]
])("registers trusted worn magic gear: %s", (title,id,key)=>{
  const row=fixture(title,"equipment",{equipped:true},id?{raw:{flags:{core:{sourceId:`Compendium.pf1.items.${id}`}}}}:{});
  expect(migratedItem(row,owner,"build",[]).system).toMatchObject({contentId:`magic-${key}`,equipped:true});
  expect(migratedItem(row,owner,"fixed",[]).system).toMatchObject({contentId:`magic-${key}`,equipped:false});
});

it("leaves unknown or conflicting magic items inert and hides unidentified inputs",()=>{
  const unknown=fixture("Ring of Protectionary +3","equipment",{equipped:true});
  expect(migratedItem(unknown,owner,"build",[]).system).toMatchObject({equipped:false});
  const conflicting=fixture("Ring of Protection +2","equipment",{equipped:true},{
    raw:{_stats:{compendiumSource:"Compendium.pf1.items.Item.MrxwYWWezbJTZLog"}}});
  expect(migratedItem(conflicting,owner,"build",[]).system.contentId).toBeUndefined();
  expect(legacyItem({type:"equipment",name:"Ring of Protection +3"},{identification:{status:"unidentified"}},[])).toBeUndefined();
  const inert=fixture("Unknown passive","feat",{bonuses:[{value:99}]});
  expect(migratedItem(inert,owner,"build",[])).toBeUndefined();
});

it("uses native stacking for build gear but adds no worn bonuses to fixed gear",()=>{
  const rows=["Ring of Protection +1","Ring of Protection +3","Cloak of Resistance +2","巨人力量腰带 +4"]
    .map(name=>fixture(name,"equipment",{equipped:true}));
  const mapped=mode=>rows.map((row,i)=>({...migratedItem(row,owner,mode,[]).system,id:String(i),sort:i}));
  expect(wornBonuses(mapped("build"))).toMatchObject({deflection:3,save:2,str:4});
  expect(wornBonuses(mapped("fixed"))).toMatchObject({deflection:0,save:0,str:0});
});

it("builds stable, directly usable profiles for carried wielded weapons and does not add a generic attack total",()=>{
  const main=fixture("Longsword","weapon",sword,{id:"sword"});
  const reach=fixture("Longspear","weapon",{...sword,held:"2h",enh:0,actions:[{
    ...sword.actions[0],range:{units:"reach"},damage:{parts:[["1d8","piercing"]]}
  }]},{id:"spear"});
  const bow=fixture("Composite Longbow","weapon",{...sword,enh:0,weaponSubtype:"ranged",tags:["Composite"],
    actions:[{...sword.actions[0],actionType:"rwak",ability:{damage:"str",max:0,critMult:3},range:{units:"ft",value:"110"},
      attackBonus:"(lt(@abilities.str.mod, @action.ability.max) * -2)[Required Strength]",
      damage:{parts:[{formula:"sizeRoll(1, 8, @size)",types:["piercing"]}]}}]},{id:"bow"});
  const stowed=fixture("Stowed blade","weapon",{...sword,equipped:false},{id:"stowed"});
  const empty=fixture("Zero stock","weapon",sword,{id:"empty",count:0});
  const items=[main,reach,bow,stowed,empty];
  const built=migratedProfiles(items,owner,"build",[]),fixed=migratedProfiles(items,owner,"fixed",[]);
  expect(loadout.safeParse({active:built[0]?.id,profiles:built,bab:0,bypass:"none"}).success).toBe(true);
  expect(fixed.map(p=>attackScheme.parse(p).id)).toEqual(built.map(p=>p.id));
  expect(built).toMatchObject([{style:"main",ability:"str",bonus:0,flat:0,strengthDamage:true,enhancement:2,threshold:19},
    {style:"twoHanded",reach:10,minimum:10,ability:"str",bonus:1},
    {style:"bow",ability:"dex",range:110,composite:true,compositeCap:0}]);
  expect(fixed).toMatchObject([{ability:"str",bonus:2,flat:2,enhancement:2},
    {ability:"str",bonus:3,flat:3,enhancement:0}, {ability:"dex",flat:0,range:110}]);
});

it("skips a malformed weapon without blocking its neighbor",()=>{
  const bad=fixture("Unusable","weapon",{...sword,actions:[{actionType:"mwak",
    damage:{parts:[{formula:"2d6+@notNumeric",types:["slashing"]}]}}]},{id:"bad"});
  const good=fixture("Longsword","weapon",sword,{id:"good"});
  const notes=[];
  expect(migratedProfiles([bad,good],owner,"build",notes).map(p=>p.name)).toEqual(["Longsword"]);
  expect(notes.some(n=>n.includes("Unusable") && n.includes("手裁"))).toBe(true);
});

it("converts standard scaled dice to the explicitly recorded weapon size once",()=>{
  const small=fixture("Small longsword","weapon",{...sword,size:"sm"});
  const [profile]=migratedProfiles([small],owner,"build",[]);
  expect(attackScheme.parse(profile)).toMatchObject({weaponSize:"small",count:1,faces:6});
});

it("recognizes standard bomb parameters by compendium ID, without granting depleted uses",()=>{
  const row=fixture("本地化能力名","feat",{},{
    raw:{_stats:{compendiumSource:"Compendium.pf1.class-abilities.Item.7gHiZBNHjwefbBLI"}}});
  expect(migratedItem(row,owner,"fixed",[]).system.technique.manual).toBeTruthy();
  row.item.legacy.uses={remaining:7,daily:true};
  const item=migratedItem(row,owner,"fixed",[]);
  expect(compatible(item,item.system.technique.template)).toBe(true);
  expect(technique.parse(item.system.technique)).toMatchObject({attack:"rangedTouch",bonus:0,uses:7,
    save:"none",parts:[{type:"fire",count:3,faces:6,flat:2}]});
  row.item.legacy.uses={max:7,remaining:0,daily:true};
  expect(technique.parse(migratedItem(row,owner,"fixed",[]).system.technique).manual).toBeTruthy();
});

it.each([
  ["Channel Energy","special"],["Rage","buff"],["Inspire Courage","buff"],["Smite Evil","special"],
  ["Lay on Hands","special"],["Flurry of Blows","special"]
])("keeps unsupported semantics explicit in the %s template", (title,template)=>{
  const item=migratedItem(fixture(title,"feat",{}),owner,"build",[]);
  const t=technique.parse(item.system.technique);
  expect(compatible(item,t.template)).toBe(true);
  expect(t).toMatchObject({template,manual:expect.any(String)});
});

it("maps a known school power with class scaling and accepts an unknown literal touch attack",()=>{
  const wizard={...owner,classes:[{name:"Wizard",level:6}]};
  const power=fixture("Unrecognized display name","feat",{tag:"classFeat_acidDartWiz",uses:{value:5,per:"day"}});
  expect(technique.parse(migratedItem(power,wizard,"build",[]).system.technique)).toMatchObject({
    template:"sla",attack:"rangedTouch",sr:false,bonus:0,uses:5,parts:[{type:"acid",count:1,faces:6,flat:3}]});
  const custom=fixture("Frost touch","attack",{uses:{value:3,max:3,per:"day"},actions:[{actionType:"msak",touch:true,ability:{attack:"dex"},attackBonus:0,
    activation:{type:"standard"},damage:{parts:[["1d4","cold"]]}}]});
  const t=technique.parse(migratedItem(custom,wizard,"build",[]).system.technique);
  expect(t).toMatchObject({attack:"touch",bonus:0,parts:[{type:"cold",count:1,faces:4,flat:0}]});
  expect(t.manual).toBeUndefined();
});

const touch={actionType:"msak",touch:true,attackBonus:0,damage:{parts:[["1d4","cold"]]}};
const fireBomb={actionType:"rwak",touch:true,attackBonus:0,damage:{parts:[["3d6","fire"]]}};
it.each([[7,"4+4"],[7,"8"],[7,1000],[7,-1],["bad",7],[0,7]])(
  "R3-H1: conflicting or invalid caps %j and %j never grant standard charges",(max,maxFormula)=>{
    const row=fixture("Bomb","feat",{uses:{max,maxFormula,value:7,per:"day"},actions:[fireBomb]});
    const copy=JSON.parse(JSON.stringify(row));
    expect.soft(copy.item.legacy.uses.unresolvedMax).toBe(true);
    expect.soft(copy.item.legacy.uses.max).toBeUndefined();
    expect(migratedItem(copy,owner,"fixed",[]).system.technique).toMatchObject({uses:0,manual:expect.any(String)});
  });
it.each([[7,"7"],["",7],[7,""],[null,undefined]])(
  "R3-H1: consistent or omitted caps %j and %j keep the confirmed full amount",(max,maxFormula)=>{
    const row=fixture("Bomb","feat",{uses:{max,maxFormula,value:7,per:"day"},actions:[fireBomb]});
    expect(migratedItem(row,owner,"fixed",[]).system.technique).toMatchObject({uses:7,parts:[{type:"fire"}]});
  });
it.each([
  {ability:{critRange:""},critRange:21},{ability:{critMult:""},critMult:5},
  {ability:{critRange:20},critRange:19},{ability:{critMult:2},critMult:3},
  {ability:{critMult:2},critMult:"bad"},{ability:{critRange:"bad"},critRange:20},
  {range:-1},{range:"bad"},{range:10001},{range:{value:-2}},{range:{value:10001}},
  {range:0,"range.value":30},{range:0,"range.value":"bad"},
  {save:{dc:-1}},{save:{dc:101}},{ability:{max:-1}},{ability:{max:100}},{activation:{type:"reaction"}}
])("R3-M3: flags unrepresentable or inconsistent action fields %j",extra=>{
  const row=fixture("Touch","feat",{uses:{max:3,value:3,per:"day"},actions:[{...touch,...extra}]});
  expect.soft(row.item.legacy.actions[0].review).toBe(true);
  expect(migratedItem(row,owner,"fixed",[]).system.technique.manual).toBeTruthy();
});
it.each([
  [{ability:{critRange:"",critMult:""},critRange:19,critMult:3},{critRange:19,critMult:3}],
  [{ability:{critRange:"20",critMult:2},critRange:20,critMult:"2"},{critRange:20,critMult:2}],
  [{range:0,"range.value":"0",save:{dc:0},ability:{max:0}},{range:0,dc:0,strengthCap:0}],
  [{range:{value:10000},save:{dc:100},ability:{max:99},activation:{type:"swift"}},{range:10000,dc:100,strengthCap:99,timing:"swift"}]
])("R3-M3: retains valid values and exact boundaries %j",(extra,expected)=>{
  const action=fixture("Touch","feat",{actions:[{...touch,...extra}]}).item.legacy.actions[0];
  expect(action).toMatchObject(expected);
  expect(action.review).toBeUndefined();
});
it.each(["Bomb","Force Missile","Frost touch"])("H4: %s cannot turn missing or depleted charges into a full daily budget",name=>{
  const caster={...owner,classes:[...owner.classes,{name:"Wizard",level:6}]};
  const max=name==="Bomb"?7:5;
  const run=uses=>migratedItem(fixture(name,"feat",{uses,actions:[name==="Bomb"?fireBomb:touch]}),caster,"fixed",[]).system.technique;
  const full=run({max,value:max,per:"day"});
  expect(full.uses).toBe(max);
  expect(full.manual).toBeUndefined();
  if (name==="Bomb") expect(full.parts[0].type).toBe("fire");
  for(const uses of [undefined,{max,per:"day"},{max,value:2,per:"day"},{max,value:0,per:"day"}]) {
    const result=run(uses);
    expect(result.manual).toBeTruthy();
    expect(result.uses??0).toBe(0);
  }
});
it.each([
  ["Bomb",{maxFormula:"4+4",value:7}],["Bomb",{max:"@classes.alchemist.level + @abilities.int.mod + 1",value:7}],
  ["Bomb",{max:"",maxFormula:"4+4",value:7}],["Force Missile",{maxFormula:"3+3",value:5}],
  ["Bomb",{max:1000,value:7}]
])("R2-H2: %s must not substitute a class limit for an unreadable cap %j",(name,uses)=>{
  const caster={...owner,classes:[...owner.classes,{name:"Wizard",level:6}]};
  const row=fixture(name,"feat",{uses:{...uses,per:"day"},actions:name==="Bomb"?[fireBomb]:[]});
  const copy=JSON.parse(JSON.stringify(row));
  const result=migratedItem(copy,caster,"fixed",[]).system.technique;
  expect(result.manual).toBeTruthy();
  expect(result.uses).toBe(0);
  expect(JSON.stringify(row)).not.toContain("@classes");
});
it.each([
  ["enhancement",{enh:{value:6}}],["bab",{bab:51}],["rangeUnit",{range:{units:"custom"}}],
  ["critRange",{ability:{critRange:21}}],["critMult",{critMult:5}],
  ["iterative",{extraAttacks:{type:"custom"}}],["increments",{range:{maxIncrements:0}}],["hold",{held:"custom"}]
])("R2-M4: out-of-domain %s cannot disappear from the manual-review decision",(field,extra)=>{
  const row=fixture("Unknown","attack",{uses:{value:3,max:3,per:"day"},actions:[{...touch,...extra}]});
  const a=row.item.legacy.actions[0];
  expect(a[field]).toBeUndefined();
  expect.soft(a.review).toBe(true);
  expect(migratedItem(row,owner,"fixed",[]).system.technique.manual).toBeTruthy();
});
it.each([undefined,{}, {value:null},{value:""}])("R2-M4: empty range and enhancement %j are allowed on a simple touch",enh=>{
  const row=fixture("Unknown","attack",{uses:{max:3,value:3,per:"day"},actions:[{...touch,enh,range:{units:"none"}}]});
  expect(migratedItem(row,owner,"fixed",[]).system.technique.manual).toBeUndefined();
});
it.each([
  ["enhancement",{enh:{value:1}}],["bab",{bab:0}],["rangeUnit",{range:{units:"close"}}],
  ["critRange",{ability:{critRange:19}}],["critMult",{ability:{critMult:3}}],
  ["iterative",{extraAttacks:{type:"none"}}],["increments",{range:{maxIncrements:2}}],["hold",{held:"oh"}]
])("M1: a touch fallback cannot silently discard %s",(field,extra)=>{
  const row=fixture("Frost touch","attack",{uses:{max:3,value:3,per:"day"},actions:[{...touch,...extra}]});
  expect(row.item.legacy.actions[0][field]).toBeDefined();
  const draft=migratedItem(row,owner,"fixed",[]).system.technique;
  expect(draft.manual).toBeTruthy();
  expect(draft.uses??0).toBe(0);
});
