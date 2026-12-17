import {afterEach, expect, it, vi} from "vitest";
import {body, resizeDice, sizeChange, sizeStats, sizes, weaponSize} from "../src/rules/size";
import {derive, emptyBag} from "../src/character/rules";
import {character} from "../src/character/actor";
import {linkedReach,needsRuling,replaceCombatSizes,sizeExplanation,stature} from "../src/character/stature";
import {wolf} from "../src/character/companion";
import {damageProfile,profileFor,touchModifier} from "../src/spells/profile";
import {resolveSpell} from "../src/spells/engine";
import {byId} from "../src/spells/catalog";

const human={version:1,race:"human",flexible:"int",scores:{str:16,dex:14,con:14,int:16,wis:10,cha:10},
  steps:[{job:"fighter",die:10,feats:["dodge"],variants:[],choice:"",ranks:{fly:1,stealth:1}}]};
const grow={kind:"actual",steps:1,person:true},shrink={...grow,steps:-1};
const lead={kind:"effective",steps:1,filter:"melee"};
const values=(...changes)=>derive(human,{...emptyBag(),body:body("medium","tall",changes)});
afterEach(()=>{replaceCombatSizes(new Map());vi.unstubAllGlobals()});

const buff=(name,change)=>({name,type:"buff",isOwner:true,visible:true,system:{enabled:true,sizeChange:change}});
async function sizeActor(options={}) {
  vi.stubGlobal("foundry",{abstract:{TypeDataModel:class{}},data:{fields:{}}});
  vi.stubGlobal("game",{i18n:{lang:"en"}});
  const {CreatureData}=await import("../src/models");
  const scheme={id:"sizeWeaponPlan01",name:"Sized weapon",style:"twoHanded",ability:"manual",bonus:9,count:1,faces:8,
    flat:3,threshold:20,multiplier:2,reach:5,minimum:5,range:0,type:"slashing",enhancement:0,tags:[],parts:[],...options.scheme};
  const raw={extensions:{pools:{}},magic:{bow:false},ac:14,defenses:{touch:9,flat:14,flatTouch:9,maneuver:19},battle:{reach:5,minimum:5,ref:0},
    attack:{base:9,cmb:7},damage:{count:1,faces:6,flat:3},npcScores:{str:16,dex:8},
    stature:{base:options.base??"medium",shape:"tall"},
    loadout:{active:scheme.id,profiles:[scheme],bab:6,bypass:"none"}};
  const actor={uuid:"sized",isOwner:true,items:options.items??[],system:structuredClone(raw)};
  const prepare=()=>CreatureData.prototype.prepareDerivedData.call({parent:actor,_source:raw});
  prepare();
  return {actor,prepare};
}

it("counts natural attacks, not equipped weapon alternatives, for the lone primary multiplier",async()=>{
  const {actor,prepare}=await sizeActor({scheme:{style:"natural",ability:"str",flat:0,strengthDamage:true}});
  Object.assign(actor.system,{build:human,hp:{value:11,max:11},wallet:emptyBag().wallet,spellSlots:{}});
  const profiles=actor.system.loadout.profiles;
  const read=()=>{prepare();return actor.system.damage.flat};
  profiles.push({...profiles[0],id:"otherAttack00001",style:"main"});
  expect(read()).toBe(4);
  profiles[1].style="secondary";expect(read()).toBe(3);
  profiles[0].soleNatural=true;expect(read()).toBe(4);
  profiles[0].group=profiles[1].group="sameRoutine";expect(read()).toBe(3);
  profiles.pop();profiles[0].routine=[0,0];expect(read()).toBe(3);
  delete profiles[0].routine;profiles[0].soleNatural=false;expect(read()).toBe(3);
  profiles[0].soleNatural=true;expect(read()).toBe(4);
});
it("applies the composite bow rating to attack and caps only positive damage",async()=>{
  const {actor,prepare}=await sizeActor({scheme:{style:"bow",ability:"dex",range:100,bonus:0,flat:0,strengthDamage:true,compositeCap:4}});
  Object.assign(actor.system,{build:structuredClone(human),hp:{value:11,max:11},wallet:emptyBag().wallet,spellSlots:{}});
  const read=str=>{actor.system.build.scores.str=str;prepare();return [actor.system.attack.base,actor.system.damage.flat]};
  expect(read(14)).toEqual([1,2]);
  expect(read(18)).toEqual([3,4]);
  expect(read(22)).toEqual([3,4]);
  const p=actor.system.loadout.profiles[0];
  p.compositeCap=0;expect(read(8)).toEqual([3,-1]);
  p.composite=true;expect(read(8)).toEqual([1,-1]);
  delete p.composite;delete p.strengthDamage;delete p.compositeCap;p.flat=7;
  expect(read(8)).toEqual([3,7]);
});
it.each([["main",3,4],["twoHanded",4,6],["offHand",1,2],["natural",4,6],["secondary",1,2],["bow",3,4]])(
  "derives %s damage on permanent advancement and reversal without compounding",async(style,before,after)=>{
    const {actor,prepare}=await sizeActor({scheme:{style,flat:0,strengthDamage:true,enhancement:1,
      ...(style==="bow"?{range:100,compositeCap:4}:{})}});
    Object.assign(actor.system,{build:{...human,scores:{...human.scores,str:17},steps:Array(3).fill(human.steps[0])},
      hp:{value:10,max:10},wallet:emptyBag().wallet,extensions:{pools:{}},spellSlots:{}});
    const read=()=>{prepare();prepare();return actor.system.damage.flat;};
    expect(read()).toBe(before+1);
    actor.system.build.steps.push({...human.steps[0],boost:"str"});
    expect(read()).toBe(after+1);
    actor.system.build.steps.pop();
    expect(read()).toBe(before+1);
    const p=actor.system.loadout.profiles[0];
    delete p.strengthDamage;delete p.compositeCap;p.flat=9;
    actor.system.build.steps.push({...human.steps[0],boost:"str"});
    expect(read()).toBe(10);
  });
it("uses the nine distinct physical scales, not the attack bonus for Fly or Stealth",()=>{
  const s=sizes.map((_,i)=>sizeStats(i));
  expect(s.map(v=>v.attack)).toEqual([8,4,2,1,0,-1,-2,-4,-8]);
  expect(s.map(v=>v.maneuver)).toEqual([-8,-4,-2,-1,0,1,2,4,8]);
  expect(s.map(v=>v.stealth)).toEqual([16,12,8,4,0,-4,-8,-12,-16]);
  expect(s.map(v=>v.fly)).toEqual([8,6,4,2,0,-2,-4,-6,-8]);
  expect(s.map(v=>v.space)).toEqual([.5,1,2.5,5,5,10,15,20,30]);
  expect(s.map(v=>v.reach)).toEqual([0,0,0,5,5,10,15,20,30]);
  expect(sizeStats(8,"long").reach).toBe(20);
  const tiny=derive(human,{...emptyBag(),body:body("tiny","tall",[])});
  expect(tiny.values.cmb).toBe(1);
});
it.each([
  [1,8,4,5,2,6],[1,8,4,3,1,6],[1,8,4,6,3,6],[1,8,3,4,1,10],[1,10,4,5,2,8],
  [1,6,4,5,1,8],[1,12,4,5,3,6],[1,12,4,3,1,10],[1,3,5,4,1,2],[1,2,3,2,1,1],
  [2,4,4,5,2,6],[2,10,4,5,4,8],[2,10,4,3,2,8],[3,4,4,5,3,6],[2,6,5,4,1,8],
  [10,6,6,7,12,8],[5,8,5,4,4,6],[12,6,6,7,16,6],[4,4,4,5,3,8]
])("shifts %id%i from %i to %i using the FAQ", (n,d,a,b,count,faces)=>{
  expect(resizeDice(n,d,a,b)).toEqual({count,faces});
});
it("combines the best effective gain with one actual gain and respects the projectile exceptions",()=>{
  const b=body("medium","tall",[grow,grow,lead,lead,{...lead,steps:2,filter:"natural"}]);
  expect(b.current.name).toBe("large");
  expect(weaponSize(b,false,false,false)).toBe(6);
  expect(weaponSize(b,false,true,false)).toBe(7);
  expect(weaponSize(b,true,false,true)).toBe(4);
  expect(weaponSize(b,false,false,true)).toBe(4);
  expect(weaponSize(body("medium","tall",[shrink]),true,false,true)).toBe(3);
  expect(weaponSize(body("medium","tall",[shrink]),false,false,true)).toBe(4);
  expect(body("medium","tall",[grow,shrink]).conflict).toBe(true);
  expect(()=>resizeDice(1,7,4,5)).toThrow();
  expect(()=>resizeDice(7,10,4,5)).toThrow();
  expect(sizeChange.safeParse({...grow,steps:3}).success).toBe(false);
});
it.each([
  ["medium","large",3,6,4,6],
  ["medium","huge",4,6,6,6],
  ["small","large",1,8,2,6]
])("resizes a %s wielder's %s weapon from its own %id%i and reverses the buff",async(base,weaponSize,count,faces,toCount,toFaces)=>{
  const enlarged=buff("Enlarge Person",grow);
  const {actor,prepare}=await sizeActor({base,scheme:{weaponSize,count,faces},items:[enlarged]});
  expect(actor.system.damage).toMatchObject({count:toCount,faces:toFaces});
  expect(damageProfile(actor,[],false)).toMatchObject({count:toCount,faces:toFaces});
  expect(actor.system.loadout.profiles[0]).toMatchObject({count,faces});
  enlarged.system.enabled=false;
  prepare();
  expect(damageProfile(actor,[],false)).toMatchObject({count,faces});
});
it("uses one effective buff after a physical increase and explains the winning and suppressed sources",async()=>{
  const {actor,prepare}=await sizeActor({items:[buff("变巨术",grow)]});
  expect(damageProfile(actor,[],false)).toMatchObject({count:2,faces:6});
  actor.items.push(buff("重铅刃 Lead Blades",lead));
  prepare();
  expect(damageProfile(actor,[],false)).toMatchObject({count:3,faces:6});
  actor.items.push(buff("冲击 Impact",lead));
  prepare();
  expect(damageProfile(actor,[],false)).toMatchObject({count:3,faces:6});
  expect(sizeExplanation(actor,false)).toMatch(/1d8 → 3d6.*Applied effective size increase \+1: .*Lead Blades.*Suppressed: .*Impact.*do not stack/);
  game.i18n.lang="cn";
  expect(sizeExplanation(actor,false)).toMatch(/生效的有效增档 \+1: 重铅刃.*被压制: 冲击.*同类有效增档不叠加/);
});
it("keeps combat labels GM-only, explains actual suppression and restores the drained HP ceiling",async()=>{
  const {actor}=await sizeActor({items:[buff("Enlarge",grow),buff("Second",grow)]});
  game.user={isGM:true};
  const raw=structuredClone({...actor.system,hp:{max:132,value:122}});
  actor.system.hp={...raw.hp};
  const {CreatureData}=await import("../src/models");
  const prepare=()=>CreatureData.prototype.prepareDerivedData.call({parent:actor,_source:raw});
  replaceCombatSizes(new Map([[actor.uuid,[{...lead,label:"Secret spell"}]]]),new Map([[actor.uuid,2]]));
  prepare();prepare();
  expect(actor.system.hp).toEqual({max:122,value:122});
  expect(sizeExplanation(actor,false)).toMatch(/Suppressed: Second.*Secret spell/);
  game.user.isGM=false;
  expect(sizeExplanation(actor,false)).not.toContain("Secret spell");
  actor.system.secret=true;
  expect(sizeExplanation(actor,false)).toBeUndefined();
  replaceCombatSizes(new Map());
  prepare();
  expect(actor.system.hp.max).toBe(132);
});
it("identifies the actual winner before the nine-size cap and does not scale thrown damage out of combat",async()=>{
  const a=await sizeActor({base:"gargantuan",items:[buff("Small shift",{kind:"actual",steps:1}),buff("Strong shift",{kind:"actual",steps:2})]});
  expect(sizeExplanation(a.actor,false)).toContain("Actual sizes do not stack: Strong shift · Suppressed: Small shift");
  const {actor}=await sizeActor({scheme:{range:60},items:[buff("Bigger",grow),buff("Lead",lead)]});
  vi.stubGlobal("CONST",{GRID_TYPES:{SQUARE:1}});
  const parent={grid:{type:1,size:100,distance:5,units:"ft"},levels:{size:1},tokens:[]};
  const token={x:0,y:0,width:1,height:1,elevation:0,actor,parent};
  parent.tokens=[token];
  expect(profileFor(actor,{...token,x:500})).toMatchObject({count:1,faces:8,ranged:true});
  expect(sizeExplanation(actor,true)).toContain("Thrown weapon");
});
it("does not name inaccessible, inactive or different actors' effects",async()=>{
  const hidden={...buff("Hidden Impact",{...lead,steps:2}),visible:false};
  const unowned={...buff("Unowned Impact",lead),isOwner:false};
  const inactive=buff("Inactive Impact",lead);
  inactive.system.enabled=false;
  const {actor}=await sizeActor({items:[buff("Visible Lead Blades",lead),hidden,unowned,inactive]});
  replaceCombatSizes(new Map([["different-actor",[{...lead,steps:8}]]]));
  const note=sizeExplanation(actor,false);
  expect(note).toMatch(/1d8 → 3d6.*\+2: Undisclosed effect.*Suppressed: Visible Lead Blades, Undisclosed effect/);
  expect(note).not.toMatch(/Hidden|Unowned|Inactive|different-actor/);
  actor.isOwner=false;
  expect(sizeExplanation(actor,false)).toBeUndefined();
});
it.each([
  ["twoHanded",grow,4,3],
  ["twoHanded",shrink,2,3],
  ["bow",grow,3,3],
  ["bow",shrink,2,2]
])("applies the %s rules for %j to an oversized weapon in melee and at range",async(style,change,close,far)=>{
  const {actor}=await sizeActor({scheme:{weaponSize:"large",count:3,faces:6,style,range:60},items:[buff("Size spell",change)]});
  expect(damageProfile(actor,[],false)).toMatchObject({count:close,faces:6});
  expect(damageProfile(actor,[],true)).toMatchObject({count:far,faces:6});
});
it("keeps natural attacks keyed to the wielder instead of a manufactured weapon size",async()=>{
  const {actor}=await sizeActor({scheme:{weaponSize:"huge",style:"natural"},items:[buff("Enlarge Person",grow)]});
  expect(damageProfile(actor,[],false)).toMatchObject({count:2,faces:6});
});
it.each([
  [{scheme:{weaponSize:"gargantuan"}}, /verify it can be wielded/],
  [{base:"gargantuan",scheme:{weaponSize:"colossal"},items:[buff("Enlarge Person",grow)]}, /Physical weapon size is outside/],
  [{base:"diminutive",scheme:{weaponSize:"fine"},items:[buff("Reduce Person",shrink)]}, /Physical weapon size is outside/],
  [{base:"gargantuan",scheme:{weaponSize:"colossal"},items:[buff("Impact",lead)]}, /Effective damage size is outside/],
  [{scheme:{count:8,faces:12},items:[buff("Enlarge Person",grow)]}, /Damage dice are outside the chart/]
])("routes %j to manual adjudication instead of rolling or capping",async(options,reason)=>{
  const {actor}=await sizeActor(options);
  expect(needsRuling(actor)).toBe(true);
  expect(()=>damageProfile(actor,[],false)).toThrow("Manual");
  expect(sizeExplanation(actor,false)).toMatch(reason);
});
it("uses long reach for a wolf and chooses only the highest applicable effective change",()=>{
  const actor={uuid:"wolf",system:{bond:{rank:7},stature:{shape:"tall",base:"auto"},magic:{natural:true},
    damage:{count:1,faces:8},loadout:{}},items:[]};
  expect(stature(actor).current.reach).toBe(5);
  const b=body("large","long",[shrink]);
  const old=wolf(7),small=wolf(7,b);
  expect(small.values.ac).toBe(old.values.ac+2);
  expect(small.values.cmb).toBe(old.values.cmb-2);
  expect(linkedReach(actor,10,body("large","tall",[shrink]))).toBe(5);
  expect(linkedReach(actor,10,body("medium","tall",[grow]))).toBe(20);
  expect(damageProfile(actor,[{stat:"size",filter:"melee",value:1}],false)).toMatchObject({count:1,faces:8});
  expect(damageProfile(actor,[{stat:"size",type:"A",value:1},{stat:"size",type:"B",value:1}],false))
    .toMatchObject({count:2,faces:6});
});
it("uses current size for spell attacks and does not grant a penalty below strength one",()=>{
  const actor={uuid:"caster",getFlag:()=>null,items:[],system:{build:human,magic:{bow:false},attack:{morale:0},
    wallet:emptyBag().wallet}};
  replaceCombatSizes(new Map([["caster",[grow]]]));
  expect(touchModifier(actor,{uuid:"other"},[],false)).toBe(4);
  expect(touchModifier(actor,{uuid:"other"},[],true)).toBe(1);
  const weak={...human,scores:{...human.scores,str:1}};
  const result=derive(weak,{...emptyBag(),body:body("medium","tall",[shrink])});
  expect(result.mods.str).toBe(result.originalStrength);
});
it("adjusts NPC negative Dexterity, CMB across Tiny, and refuses missing cross-boundary scores",async()=>{
  vi.stubGlobal("foundry",{abstract:{TypeDataModel:class{}},data:{fields:{}}});
  const {CreatureData}=await import("../src/models");
  const raw={magic:{bow:false},ac:14,defenses:{touch:9,flat:14,flatTouch:9,maneuver:19},battle:{reach:5,minimum:5,ref:0},
    attack:{base:9,cmb:7},damage:{count:1,faces:6,flat:3},npcScores:{str:16,dex:8},stature:{base:"small",shape:"tall"}};
  const actor={uuid:"npc",items:[],system:structuredClone(raw)};
  replaceCombatSizes(new Map([["npc",[shrink]]]));
  const prepare=()=>CreatureData.prototype.prepareDerivedData.call({parent:actor,_source:raw});
  prepare();
  expect(actor.system).toMatchObject({ac:16,defenses:{flat:16},attack:{base:9,cmb:3},battle:{reach:0}});
  expect(raw.attack.cmb).toBe(7);
  actor.system.npcScores={};
  prepare();
  expect(needsRuling(actor)).toBe(true);
});
it("derives both spell changes and restores the original, including fixed GM values",()=>{
  const orig=structuredClone(human);
  expect(values().values).toMatchObject({ac:13,attack:4,cmb:4,cmd:17});
  expect(values(grow).values).toMatchObject({ac:11,attack:4,cmb:6,cmd:18,ref:1});
  expect(values(shrink).values).toMatchObject({ac:15,attack:4,cmb:2,cmd:16,ref:3});
  expect(values(grow).ranks.find(r=>r.id==="stealth").total).toBe(-2);
  expect(derive(human,{...emptyBag(),body:body("medium","tall",[grow])},{ac:25}).values.ac).toBe(25);
  expect(values().values.ac).toBe(13);
  expect(human).toEqual(orig);
});
it.each([["enlarge-person",1],["reduce-person",-1]])("blocks %s on SR or save; 1 min/level otherwise",(id,shift)=>{
  const s=byId.get(id),x={caster:"A",subject:"B",cl:3,dc:15,hp:10,max:10,amount:0,attack:0,partial:0,
    favored:0,sr:10,penetration:7,save:4,saveDie:10,attackDie:10};
  expect(resolveSpell(s,x).grant).toMatchObject({body:shift,rounds:30});
  expect(resolveSpell(s,{...x,saveDie:11}).grant).toBeUndefined();
  expect(resolveSpell(s,{...x,penetration:6}).grant).toBeUndefined();
});
it("invalidates the derived cache on relevant data even if edited in place",()=>{
  const world={entries:[]};
  vi.stubGlobal("game",{settings:{get:()=>world}});
  const gear={type:"gear",system:{kind:"armor",defense:4,quantity:1,weight:10,carried:true,equipped:false,dexCap:2,penalty:2}};
  const rule={kind:"adjust",target:"ac",type:"luck",amount:2,ability:"str",reason:"Reaction",when:"wounded"};
  const actor={uuid:"a",items:[gear],system:{house:{entries:[]},build:structuredClone(human),
    hp:{value:12},wallet:emptyBag().wallet,magic:{bow:false,enhancement:0}}};
  const d=character(actor);
  expect(character(actor)).toBe(d);
  gear.system.equipped=true;
  expect(character(actor).values.ac).toBe(17);
  world.entries.push(rule);
  expect(character(actor).values.ac).toBe(17);
  actor.system.hp.value=4;
  expect(character(actor).values.ac).toBe(19);
  rule.amount=1;
  expect(character(actor).values.ac).toBe(18);
  replaceCombatSizes(new Map([["a",[grow]]]));
  expect(character(actor).values.ac).toBe(16);
  actor.items.push({id:"feat",type:"feat",system:{contentId:"improvedInitiative"}});
  expect(character(actor).values.initiative).toBe(5);
  actor.system.rulings={values:{ac:23},reason:"manual"};
  expect(character(actor).values.ac).toBe(23);
  actor.system.rulings=null;
  replaceCombatSizes(new Map());
  actor.system.build.scores.dex=12;
  expect(character(actor).values.ac).toBe(17);
});
