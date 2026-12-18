import {afterEach,expect,it,vi} from "vitest";
import {arraySchema,emptyDefense} from "../src/defense/model";
import {energyPacket,penetrationBonus,protection,unprofiledDR} from "../src/defense/guards";
import {applyMagic} from "../src/spells/profile";
import {images,obscurity,smiteDefense,targetBonuses} from "../src/defense/state";
import {attackDefense,authorityDie,effectAttack,intercept} from "../src/defense/resolution";
import {defenseView,setCombat} from "../src/defense/service";
import {rollImage} from "../src/defense/roll";
import {projected} from "../src/lab/private-events";
import {volleyRows} from "../src/lab/volley";
import {breakdown} from "../src/lab/attack";
import {resolveAttack} from "../src/rules/attack";
import {physicalDR,reduceHit} from "../src/rules/components";
import {energyTypes,mitigate} from "../src/rules/mitigation";
import {character,protectedPath} from "../src/character/actor";
import {ruleValue} from "../src/character/house";
import {bonuses} from "../src/spells/effects";
import {preview} from "../src/sheet/combat-attacks";

afterEach(()=>vi.unstubAllGlobals());
const dr=[{amount:5,requires:["coldIron"],match:"any"},{amount:10,requires:["adamantine","good"],match:"all"}];
const scheme={type:"slashing",tags:[],name:"Example",parts:[]};
const profile={...scheme,id:"a".repeat(16),style:"main",ability:"manual",bonus:3,count:1,faces:6,flat:0,
  threshold:20,multiplier:2,reach:5,minimum:5,range:0,enhancement:0};
const loadout={active:profile.id,profiles:[profile],bypass:"none",bab:5};
const guard=(type,resistance=0,vulnerable=false,immune=false)=>({type,resistance,vulnerable,immune});
it.each([[[],0,10],[["adamantine"],0,10],[["adamantine","good"],0,5],[["good"],4,3],[[],5,3]])(
  "takes the strongest remaining DR with tags %j and enhancement %d",(tags,n,amount)=>{
    expect(physicalDR(3,dr,{...scheme,tags},n).amount).toBe(amount);
  });
it("distinguishes an OR, a second damage type and unbypassable DR",()=>{
  const rows=[{amount:12,match:"any",requires:["magic","piercing"]},{amount:4,match:"all",requires:[]}];
  expect(physicalDR(0,rows,{...scheme,also:"piercing"}).amount).toBe(4);
  expect(physicalDR(0,rows,scheme,5).amount).toBe(4);
  expect(physicalDR(0,rows,scheme,0,true).amount).toBe(0);
});
it.each(energyTypes)("applies %s vulnerability before one resistance, immunity before any pool",type=>{
  vi.stubGlobal("game",{i18n:{localize:key=>key}});
  const actor={system:{energy:{[type]:{resistance:4,immune:false}},
    defenseArray:{...emptyDefense,energy:[guard(type,2,true),guard(type,5)]}}};
  const uses=[],pool={key:"spell",stat:"absorb",amount:2};
  expect(protection(actor,type)).toMatchObject({resistance:5,vulnerable:true});
  expect(energyPacket(actor,type,9,3,uses,pool).net).toBe(6);
  expect(uses).toEqual([pool]);
  actor.system.energy[type].immune=true;
  expect(energyPacket(actor,type,9,0,uses,pool).net).toBe(0);
  expect(uses).toEqual([pool]);
  expect(mitigate(9,{type,amount:5,immune:false,vulnerable:true},false)).toBe(8);
});
it("resolves a physical, fire and cold hit without applying DR to energy or touch",()=>{
  const f={scheme:{...scheme,parts:["fire","cold"].map(type=>({type,faces:12,count:1,flat:0}))},
    bypass:"none",enhancement:0,dr:3,reductions:dr.slice(0,1),energy:{fire:guard("fire",10),cold:guard("cold",0,true)}};
  const hit=touch=>reduceHit(12,[[11],[7]],f,[],false,touch);
  expect(Object.fromEntries(hit(false).packets.map(p=>[p.type,p.amount]))).toEqual({physical:7,fire:1,cold:10});
  expect(hit(true).total).toBe(23);
  expect(hit(false).energy.find(p=>p.type==="cold")).toMatchObject({raw:7,adjusted:10,net:10});
});
it("rejects malformed arrays and protects replacement, delta and delete paths",()=>{
  for (const bad of [{dr:Array(17).fill(dr[0])},{dr:[{...dr[0],requires:["magic","magic"]}]},{conceal:60},
    {energy:[guard("force",0)]},{energy:[guard("acid",-1)]},{script:"ignored"}])
    expect(arraySchema.safeParse({...emptyDefense,...bad}).success).toBe(false);
  for (const key of ["system.==defenseArray","system.-=defenseArray","delta.system.defenseArray.dr"])
    expect(protectedPath(key)).toBe(true);
});
function fight(){
  const gm={id:"GM",active:true,role:4,isGM:true},log=[];
  const turns=["A","B","C"].map(id=>({id,token:{actorLink:true,name:id},actor:{uuid:`Actor.${id}`,system:{
    battle:{level:5},npcScores:{cha:18},hp:{value:100,temp:0},dr:0,magic:{},defenseArray:structuredClone(emptyDefense)
  }}}));
  const c={id:"scene",turns,round:2,turn:0,getFlag:(_,k)=>k==="events"?log:undefined};
  vi.stubGlobal("game",{user:gm,users:new Map([[gm.id,gm]]),i18n:{lang:"en",localize:k=>k},
    socket:{connected:true},settings:{get:(_,k)=>k==="labGM"?"GM":false},combat:c});
  vi.stubGlobal("CONST",{USER_ROLES:{GAMEMASTER:4}});
  vi.stubGlobal("document",{createElement:()=>({children:[],append(n){this.children.push(n)}})});
  const add=(e)=>{const row={phase:"done",source:"A",targets:["B"],clock:{round:2,turn:0},id:`event${log.length}`,...e};log.push(row);return row};
  const mark=(kind,opts={})=>add({binding:{owner:"Actor.A",recipient:"Actor.B",scheme:"",
    slot:{kind,enabled:true,target:"B",type:"",special:false,attack:0,damage:0,...opts}}});
  const [a,b,d]=turns;
  const mirror=()=>add({source:"B",images:{count:2,owner:"Actor.B",end:{round:4,turn:0}}});
  return {a,b,d,c,add,mirror,mark};
}
const facts=()=>({die:12,base:3,ac:15,marked:false,morale:0,markedMorale:0,mode:"normal",
  pool:{profile:{count:1,faces:6,flat:0,extraD6:0,threshold:20,multiplier:2},confirmation:20,groups:[[6],[4]],extra:[]},
  guard:{type:"physical",immune:false,amount:0}});
const ruling={die:12,adjustment:0,damage:null};
function trained(a,target,type,formula) {
  Object.assign(a.actor.system,{house:{entries:[]},wallet:{cp:0,sp:0,gp:0,pp:0},build:{version:1,race:"human",flexible:"str",
    scores:{str:10,dex:10,con:10,int:10,wis:10,cha:18},steps:[{job:"paladin",die:10,choice:"",ranks:{},feats:[],variants:[]}]}});
  a.actor.items=[{id:"feat",type:"feat",system:{details:{category:"feat",changes:[
    {kind:"adjust",type,target,formula,reason:"Training",when:"always"}]}}}];
}
it.each([0,1,2,4])("applies temporary enhancement over a permanent +%i only once for attacks and damage",permanent=>{
  for(const fixed of [0,1,2,4]) for(const temporary of [0,1,2,4]) {
    const {a,b,c,add}=fight();
    trained(a,"attack","enhancement",String(fixed));
    a.actor.system.magic.enhancement=permanent;
    a.actor.system.attack={morale:0};
    const list=["attack","damage"].map(stat=>({source:"greater-magic-weapon",stat,type:"enhancement",value:temporary}));
    add({magic:{grants:[{subject:"A",caster:"A",spell:"greater-magic-weapon",rounds:10,bonuses:list}]}});
    const d=character(a.actor),f=facts(),expected=Math.max(fixed,permanent,temporary);
    f.base=d.values.attack;f.pool.profile.flat=permanent;
    applyMagic(c,a,b,f);
    const state={ctx:{actor:a.actor,hero:d},mods:{list:bonuses(c,a),conditions:new Set()},bab:1,keys:[]};
    const test=preview(state,a.actor,"main");
    const label=JSON.stringify({fixed,permanent,temporary});
    expect(d.values.attack,label).toBe(2+Math.max(fixed,permanent));
    expect([f.base,d.values.attack+test.attack],label).toEqual([2+expected,2+expected]);
    expect([f.pool.profile.flat,permanent+test.damage],label).toEqual(Array(2).fill(Math.max(permanent,temporary)));
    for (const [style,key] of [["main","str"],["bow","dex"]]) {
      const base=state.bab+d.mods[key];
      const adjusted=ruleValue(base,"attack",d.rules,d.ruling,d.mods,key);
      expect(adjusted,label).toBe(base+fixed);
      expect(adjusted+preview(state,a.actor,style,false,true).attack,label).toBe(base+Math.max(fixed,temporary));
    }
  }
});

it.each([["melee",0],["bow",10]])("keeps only applicable temporary %s magic for DR even at zero net attack", (filter,drLeft)=>{
  const {a,b,c,add}=fight();
  trained(a,"attack","enhancement","4");
  a.actor.system.magic.enhancement=0;
  b.actor.system.dr=10;b.actor.system.loadout={bypass:"magic"};
  add({magic:{grants:[{subject:"A",caster:"A",spell:"magic-weapon",rounds:10,
    bonuses:[{stat:"attack",source:"magic-weapon",filter,type:"enhancement",value:1}]}]}});
  const f=facts();
  applyMagic(c,a,b,f);
  expect(f.base).toBe(3);
  expect(f.guard.amount).toBe(drLeft);
});

it.each(["attack","cmb"])("does not stack guidance with a static competence bonus on %s",target=>{
  const {a,b,c,add}=fight();
  trained(a,target,"competence","2");
  a.actor.system.magic.enhancement=0;
  add({magic:{grants:[{subject:"A",caster:"A",spell:"guidance",rounds:10,
    bonuses:[{source:"guidance",stat:"guidance",type:"competence",value:1}]}]}});
  const f=facts(),maneuver={mode:"maneuver",base:8,ac:15,morale:0};
  applyMagic(c,a,b,f);applyMagic(c,a,b,maneuver);
  expect(f.base).toBe(target==="attack"?3:4);
  expect(maneuver.base).toBe(target==="cmb"?8:9);
  expect(f.guidanceBonus).toBe(target==="attack"?0:1);
});

it.each(["attack","cmb"])("nets combat morale for %s separately from the other attack roll",target=>{
  const {a,b,c,add}=fight();
  trained(a,target,"morale","2");
  a.actor.system.magic.enhancement=0;
  add({magic:{grants:[{subject:"A",caster:"A",spell:"heroism",rounds:10,
    bonuses:[{source:"heroism",type:"morale",stat:"attack",value:2}]}]}});
  const attack=facts(),maneuver={mode:"maneuver",base:8,ac:15,morale:0};
  applyMagic(c,a,b,attack);
  applyMagic(c,a,b,maneuver);
  expect(attack.morale).toBe(target==="attack"?0:2);
  expect(maneuver.morale).toBe(target==="cmb"?0:2);
});
it.each(["ac","touch","flat","flatTouch","cmd"])("nets smite against the matching %s deflection only",async target=>{
  const {a,b,c,mark}=fight();
  mark("smite");
  trained(a,target,"deflection","4");
  for(const [mode,key] of [["normal","ac"],["touch","touch"],["flat","flat"],["flatTouch","flatTouch"],["maneuver","cmd"]]) {
    const f={mode,base:8,ac:17};
    await attackDefense(c,b,a,f);
    expect(f.ac).toBe(key===target?17:21);
  }
});

it("keeps the first real smite hit and deflection bound to one target and restores them after undo",async()=>{
  const {a,b,d,c,add,mark}=fight();
  b.actor.system.creature={creatureType:"Dragon"};
  const key=mark("smite").id;
  expect(targetBonuses(c,a,b)).toMatchObject({attack:4,damage:5,first:5});
  expect(targetBonuses(c,a,d)).toMatchObject({attack:0,damage:0,first:0});
  expect(smiteDefense(c,b,a)).toBe(4);
  expect(smiteDefense(c,d,a)).toBe(0);
  const f=facts();f.guard.amount=50;
  await attackDefense(c,a,b,f);
  expect(resolveAttack(f,ruling)).toMatchObject({smiteHit:key,loss:16});
  const hit=add({smites:[key]});
  expect(targetBonuses(c,a,b).first).toBe(0);
  hit.phase="undone";
  expect(targetBonuses(c,a,b).first).toBe(5);
  const off=mark("smite",{enabled:false});
  expect(targetBonuses(c,a,b).smite).toBe("");
  off.phase="undone";b.actor.uuid="Actor.replaced";
  expect(targetBonuses(c,a,b).attack).toBe(0);
});
it("matches traits exactly, binds bane to a profile, and never multiplies the additional dice",async()=>{
  const {a,b,d,c,mark}=fight();
  b.actor.system.creature={traits:["Evil"]};
  d.actor.system.creature={traits:["not evil"]};
  a.actor.system.loadout=loadout;
  mark("favored",{attack:4,damage:4,type:"evil"});mark("bane").binding.scheme=profile.id;mark("custom",{attack:1,damage:-2});
  expect(effectAttack(c,a,b,[])).toMatchObject({bane:false,attack:5,damage:2});
  const f=facts();
  vi.stubGlobal("foundry",{dice:{Roll:class{async evaluate(){return {total:3}}}}});
  await attackDefense(c,a,b,f);
  expect(f.base).toBe(10);
  expect(resolveAttack(f,{...ruling,die:20}).loss).toBe(24);
  expect(targetBonuses(c,a,d).attack).toBe(0);
  d.actor.system.creature.traits=["evil"];
  expect(targetBonuses(c,a,d)).toMatchObject({attack:4,damage:4,bane:false});
  mark("bane").binding.scheme="other";
  expect(targetBonuses(c,a,b).bane).toBe(false);
});
it("ignores legacy empty bane bindings and does not apply a bound bane after deselection",()=>{
  const {c,a,b,mark}=fight();
  const e=mark("bane");
  expect(targetBonuses(c,a,b).bane).toBe(false);
  e.binding.scheme=profile.id;
  expect(targetBonuses(c,a,b).bane).toBe(false);
});
it.each([[2,6],[6,6],[8,8]])("combines favored %i with instant enemy +6 once",async(value,total)=>{
  const {a,b,c,mark,add}=fight();
  a.actor.system.magic.enhancement=0;
  mark("favored",{attack:value,damage:value});
  const bonuses=["attack","damage"].map(stat=>({source:"instant-enemy",type:"favored",stat,value:6,filter:"marked"}));
  add({magic:{grants:[{subject:"B",caster:"A",spell:"instant-enemy",rounds:10,bonuses}]}});
  const f=facts();applyMagic(c,a,b,f);await attackDefense(c,a,b,f);
  expect(f.base).toBe(3+total);
  expect(resolveAttack(f,ruling).loss).toBe(6+total);
  expect(effectAttack(c,a,b,bonuses).damage).toBe(total);
});
it("uses enhancement against legacy and composite DR even without a profile",()=>{
  const {a,b,c,add}=fight();
  Object.assign(b.actor.system,{dr:10,loadout:{bypass:"silver",bypassOr:"magic"},
    defenseArray:{...emptyDefense,dr:[{amount:5,requires:["magic"],match:"any"},...dr.slice(0,1)]}});
  expect(unprofiledDR(b.actor,0)).toBe(10);
  expect(unprofiledDR(b.actor,1)).toBe(5);
  expect(unprofiledDR(b.actor,3)).toBe(0);
  a.actor.system.magic.enhancement=0;
  add({magic:{grants:[{subject:"A",caster:"A",spell:"greater-magic-weapon",rounds:10,
    bonuses:[{source:"greater-magic-weapon",type:"enhancement",stat:"attack",value:3}]}]}});
  const f=facts();f.guard.amount=10;
  applyMagic(c,a,b,f);
  expect(f.guard.amount).toBe(5);
});
it("M6 never falls back to ordinary CMD when Dexterity is denied",()=>{
  const {c,a,b,add}=fight();
  b.actor.system.defenses={maneuver:20,flatManeuver:null};
  add({magic:{grants:[{subject:"B",caster:"A",spell:"blindness",rounds:10,condition:"blind",bonuses:[]}]}});
  const f={mode:"maneuver",base:8,ac:20};
  expect(()=>applyMagic(c,a,b,f)).toThrow("MissingDefense");
  b.actor.system.defenses.flatManeuver=17;
  applyMagic(c,a,b,f);
  expect(f.ac).toBe(17);
});
it("counts smite deflection against the marked attacker's CMD check only",async()=>{
  const {c,a,b,d,mark}=fight();mark("smite");
  const f={mode:"maneuver",base:8,ac:17};
  await attackDefense(c,d,a,f);expect(f.ac).toBe(17);
  await attackDefense(c,b,a,f);expect(f.ac).toBe(21);
  expect(f.base).toBe(8);
});
it("does not break images on a natural one within five points, including a GM die override",async()=>{
  const {c,a,b,mirror}=fight();mirror();
  const f={...facts(),ac:8,mirror:{key:"event0",count:2,rolls:{2:2}}};
  expect(resolveAttack(f,{...ruling,die:1}).imageHit).toBeUndefined();
  expect(resolveAttack(f,{...ruling,die:2}).imageHit).toBe("event0");
  expect(await intercept(c,a,b,false,-4,false,1)).toBeUndefined();
  expect(await intercept(c,a,b,false,-4,false,2)).toBe("event0");
});
it("tracks recasts, cancellation, expiry and undo by origin, not by combatant alone",()=>{
  const {c,b,mirror,add}=fight(),first=mirror();
  const hit=add({imageHits:[first.id]});
  expect(images(c,b).count).toBe(1);
  const second=mirror();expect(images(c,b).count).toBe(2);
  const stop=add({cancel:[`${second.id}:B`]});
  expect(images(c,b)).toBeUndefined();
  stop.phase=second.phase="undone";
  expect(images(c,b).count).toBe(1);
  hit.phase="undone";expect(images(c,b).count).toBe(2);
  c.round=4;expect(images(c,b)).toBeUndefined();
});
it.each([[-6,false],[-5,true],[-1,true],[0,false]])("tests a miss by %d against the five-point margin",(margin,expected)=>{
  expect(rollImage(false,margin,8)).toBe(expected);
  expect(()=>rollImage(true,0,8,10)).toThrow();
});
it("replays split attacks and ignored shots against exactly the remaining images and first hit",async()=>{
  const {a,b,c,mirror,mark}=fight();mirror();mark("smite",{special:true});
  const dice=[];
  vi.stubGlobal("foundry",{dice:{Roll:class{constructor(s){this.s=s} async evaluate(options){
    expect(options.allowInteractive).toBe(false);dice.push(this.s);return {total:2};
  }}}});
  const rows=[];
  for(let i=0;i<4;i++){
    const f=facts();await attackDefense(c,a,b,f,i);rows.push({p:b,offset:0,facts:f});
  }
  expect(dice).toEqual(["1d3","1d3","1d2","1d3","1d2","1d3","1d2"]);
  const all=volleyRows(rows,[{},{},{},{}]);
  expect(all.lines.map(l=>l.damage)).toEqual([0,0,16,11]);
  expect(all.imageHits).toEqual(["event0","event0"]);expect(all.smites).toEqual(["event1"]);
  const edits=[{skip:true},{},{},{}];
  expect(volleyRows(rows,edits).lines.map(l=>l.damage)).toEqual([0,0,0,16]);
  const first=volleyRows(rows.slice(0,3),[{},{},{}]);
  const last=volleyRows(rows.slice(3),[{}],[],new Set(),[first]);
  expect(last.lines[0].damage).toBe(11);
  expect(last.smites).toBeUndefined();expect(dice).toHaveLength(7);
});
it.each([20,50])("uses %d%% concealment once and does not spend an image on a concealed hit",async chance=>{
  const {a,b,c,mirror}=fight();mirror();b.actor.system.defenseArray.conceal=chance;
  const f=facts();f.tactics={index:0,attackPenalty:0,defensePenalty:0,percentile:chance};
  vi.stubGlobal("foundry",{dice:{Roll:class{async evaluate(){return {total:1}}}}});
  await attackDefense(c,a,b,f);
  expect(resolveAttack(f,ruling)).toMatchObject({concealed:true,loss:0});
  expect(resolveAttack(f,ruling).imageHit).toBeUndefined();
  f.tactics.percentile++;
  expect(resolveAttack(f,ruling).hit).toBe(true);
  a.actor.system.defenseArray.trueSight=true;
  expect(obscurity(c,a,b,false)).toEqual({conceal:0,mirror:undefined});
  expect(obscurity(c,a,b,true).conceal).toBe(50);
});
it("distinguishes seeing invisibility from defeating blur, displacement and images",()=>{
  const {c,a,b,add,mirror}=fight();mirror();
  add({veil:{subjects:["B"],kind:"greater"}});
  const spell=spell=>add({magic:{grants:[{subject:"B",spell,bonuses:[],rounds:10}]}});
  spell("blur");expect(obscurity(c,a,b,false)).toEqual({conceal:50,mirror:undefined});
  a.actor.system.defenseArray.seeInvisible=true;
  expect(obscurity(c,a,b,false)).toMatchObject({conceal:20,mirror:{count:2}});
  spell("displacement");expect(obscurity(c,a,b,false).conceal).toBe(50);
});
it("does not project target IDs, dice or defense matches to other players",()=>{
  const {c,mark}=fight();
  const e={...mark("smite"),private:true,images:{count:7},imageHits:["private"],smites:["private"],summary:"SR 49"};
  const visible=projected(e,c);
  expect(visible).toMatchObject({source:"",targets:[],summary:"GM"});
  expect(JSON.stringify(visible)).not.toMatch(/Actor\.|smite|images|imageHits|binding|SR 49/);
  const r=resolveAttack({...facts(),notes:["secret"],mirror:{key:"private",count:3,rolls:{3:3}}},ruling);
  expect(breakdown(r,false,false).children).toHaveLength(1);
});
it("rejects non-writers before drawing or changing combat state",async()=>{
  const {a}=fight();
  game.user={id:"player",isGM:false};
  expect(()=>defenseView(a.actor)).toThrow("Unavailable");
  await expect(setCombat({},{})).rejects.toThrow("Unavailable");
  await expect(authorityDie(20)).rejects.toThrow("Unavailable");
});
it("invalidates a detached synthetic actor even if the deleted token retains its parent",()=>{
  const {b:{actor,token}}=fight();
  token.actorLink=false;token.actor=actor;token.id="token";
  token.parent={tokens:new Map([[token.id,token]])};
  game.scenes={active:token.parent};
  Object.assign(actor,{isToken:true,token,isOwner:true,items:[],toObject:()=>({system:actor.system})});
  expect(defenseView(actor).actor).toBe(actor);
  token.parent.tokens.delete(token.id);
  expect(()=>defenseView(actor)).toThrow("Blocked");
  token.parent.tokens.set(token.id,{...token});
  expect(()=>defenseView(actor)).toThrow("Blocked");
});
it("counts each enabled penetration feat once from advancement or items",()=>{
  const feat=(contentId,enabled=true)=>({type:"feat",system:{contentId,enabled}});
  const a={system:{build:{steps:[{feats:["spellPenetration"]}]}},items:[feat("spellPenetration"),feat("greaterSpellPenetration",false)]};
  expect(penetrationBonus(a)).toBe(2);
  a.items[1].system.enabled=true;expect(penetrationBonus(a)).toBe(4);
});
