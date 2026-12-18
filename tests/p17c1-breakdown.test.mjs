import { afterEach, expect, it, vi } from "vitest";
import { character } from "../src/character/actor";
import { defenseBadges, dismissSheetBreakdown, renderBreakdown, sheetBreakdowns } from "../src/character/breakdown";
import { initialSurvival } from "../src/depth/rules";
import { defaultLoadout } from "../src/rules/loadout";
import { energyTypes } from "../src/rules/mitigation";

afterEach(()=>vi.unstubAllGlobals());

function fixture() {
  const game={user:{id:"player",isGM:false},time:{worldTime:0},combat:null,
    i18n:{lang:"en",localize:key=>key.split(".").at(-1)},
    settings:{get:(_scope,key)=>key==="loadMode"?"off":{entries:[]}}};
  vi.stubGlobal("game",game);
  const scores={str:12,dex:14,con:12,int:10,wis:10,cha:10};
  const raw={ac:18,battle:{fort:5,ref:4,will:2,level:6},defenses:{touch:11,flat:16,maneuver:19},
    attack:{cmb:8},initiative:3};
  const system={...structuredClone(raw),_source:raw,npcScores:scores,magic:{},
    loadout:{...defaultLoadout},stature:{base:"auto",shape:"tall"},timed:{entries:[]},
    house:{entries:[]},hp:{value:10,max:10,temp:0},nonlethal:0,
    survival:structuredClone(initialSurvival),negativeLevels:{temp:0,permanent:0},
    energy:Object.fromEntries(energyTypes.map(key=>[key,{resistance:0,immune:false}]))};
  const actor={id:"sheet",uuid:"Actor.sheet",type:"npc",system,items:new Map()};
  actor.items[Symbol.iterator]=actor.items.values;
  const item=(id,type,extra={},visible=true)=>{
    const doc={id,name:`Private ${id}`,type,parent:actor,testUserPermission:()=>visible,visible,
      system:{enabled:true,...extra}};
    actor.items.set(id,doc);
    return doc;
  };
  function prepareHero() {
    const d=character(actor),v=d.values;
    Object.assign(system,{ac:v.ac,initiative:v.initiative,defenses:{touch:v.touch,flat:v.flat,maneuver:v.cmd},
      battle:{...system.battle,fort:v.fort,ref:v.ref,will:v.will},attack:{cmb:v.cmb}});
    return sheetBreakdowns(actor,d);
  }
  return {actor,system,item,prepareHero,game};
}

it("rechecks wounded rules when a temporary CON increase starts or expires",()=>{
  const {actor,system}=fixture();
  actor.type="character";
  system.wallet={pp:0,gp:0,sp:0,cp:0};
  system.build={version:1,race:"human",flexible:"wis",scores:system.npcScores,steps:[
    {job:"fighter",die:10,feats:[],variants:[],ranks:{},choice:""}
  ]};
  system.house.entries=[{kind:"adjust",target:"ac",type:"luck",amount:2,ability:"str",reason:"Reaction",when:"wounded"}];
  system.hp.value=12;
  const base=character(actor).values.ac;
  system.timed.entries=[{id:"0000000000000001",end:60,level:1,kind:"spell",key:"bears-endurance"}];
  expect(character(actor).values.ac).toBe(base+2);
  system.timed.entries=[];
  expect(character(actor).values.ac).toBe(base);
});

it("reconciles applied armor, capped Dexterity, saves, and privacy without exposing hidden or sealed names",()=>{
  const {system,item,prepareHero,game}=fixture();
  system.build={version:1,race:"human",flexible:"wis",scores:system.npcScores,steps:[
    {job:"fighter",die:10,feats:["dodge"],variants:[],ranks:{},choice:""}
  ]};
  item("armor","gear",{kind:"armor",defense:6,dexCap:1,penalty:0,carried:true,equipped:true,quantity:1,weight:0});
  const rule={target:"ac",kind:"adjust",when:"always",amount:2,type:"untyped",ability:"str",reason:"Secret reason"};
  item("secret","buff",{house:{entries:[rule]}},false);
  const sealed=item("sealed","feat",{identified:false,contentId:"improvedInitiative"},false);
  item("disabled","buff",{enabled:false,house:{entries:[{...rule,amount:90}]}});
  const stats=prepareHero();
  expect(stats.get("ac")).toMatchObject({total:20,base:12,adjustment:8});
  expect(stats.get("touch")).toMatchObject({total:12,base:12,adjustment:0});
  expect(stats.get("flat")).toMatchObject({total:16,base:10,adjustment:6});
  expect(stats.get("fort")).toMatchObject({total:3,base:3,adjustment:0});
  expect(stats.get("initiative")).toMatchObject({total:2,base:2,adjustment:0,rows:[{value:2}]});
  sealed.system.identified=true;
  expect(prepareHero().get("initiative")).toMatchObject({total:6,base:2,adjustment:4,
    rows:[{value:2},{name:"Undisclosed source",value:4}]});
  const output=JSON.stringify([...stats]);
  expect(output).toContain("Undisclosed source");
  expect(output).not.toMatch(/Private secret|Private sealed|Private disabled|Secret reason|Unreconciled/);

  game.user.isGM=true;
  system.rulings={values:{ac:30},adjustments:{ac:7},gm:"gm",reason:"Secret ruling"};
  const fixed=prepareHero().get("ac");
  expect(fixed).toMatchObject({total:30,base:30,adjustment:0,
    rows:[{name:"Set value · GM ruling",value:30}]});
});

it("keeps an entered NPC baseline intact, separates applied attribute changes, and flags unexplained totals",()=>{
  const {actor,system}=fixture();
  system.timed.entries=[{id:"0000000000000001",end:60,level:1,kind:"spell",key:"cats-grace"}];
  system.negativeLevels.temp=1;
  system.ac=20;
  system.defenses={touch:13,flat:null,maneuver:20};
  system.battle={...system.battle,ref:5,fort:4,will:40};
  system.attack.cmb=7;
  system.initiative=4;
  const stats=sheetBreakdowns(actor);
  expect(stats.get("dex")).toMatchObject({total:18,base:14,adjustment:4,modifier:4});
  expect(stats.get("ac")).toMatchObject({total:20,base:20,adjustment:0});
  expect(stats.get("ref")).toMatchObject({total:5,base:6,adjustment:-1});
  expect(stats.get("cmb")).toMatchObject({total:7,base:8,adjustment:-1});
  expect(stats.get("cmd")).toMatchObject({total:20,base:21,adjustment:-1});
  expect(stats.get("flat")).toMatchObject({total:null,base:null,adjustment:null});
  expect(stats.get("will")).toMatchObject({total:40,adjustment:null});
  expect(stats.get("will").rows.at(-1)).toEqual({name:"Unreconciled difference: review",value:39});
});

it("shows compound DR and five energy types using strongest resistance, immunity precedence, and injury badges",()=>{
  const {actor,system}=fixture();
  system.dr=5;
  system.loadout={...defaultLoadout,bypass:"coldIron",bypassOr:"silver"};
  system.energy.fire.resistance=5;
  system.energy.cold.immune=true;
  system.defenseArray={dr:[{amount:10,requires:["magic","silver"],match:"all"}],conceal:0,
    trueSight:false,seeInvisible:false,energy:[
      {type:"fire",resistance:10,immune:false,vulnerable:true},
      {type:"fire",resistance:3,immune:false,vulnerable:false},
      {type:"cold",resistance:9,immune:false,vulnerable:true},
      {type:"acid",resistance:7,immune:false,vulnerable:false},
      {type:"electricity",resistance:0,immune:true,vulnerable:false},
      {type:"sonic",resistance:0,immune:false,vulnerable:true}
    ]};
  system.nonlethal=11;
  system.survival.bleed=2;
  system.negativeLevels={temp:1,permanent:2};
  const rows=defenseBadges(actor);
  expect(rows.filter(r=>r.key==="dr").map(r=>r.value)).toEqual(["5/cold iron or silver","10/magic and silver"]);
  expect(rows.filter(r=>r.key==="resistance").map(r=>[r.name,r.value])).toEqual([["acid","Resistance 7"],["fire","Resistance 10"]]);
  expect(rows.filter(r=>r.key==="immunity").map(r=>r.name)).toEqual(["cold","electricity"]);
  expect(rows.filter(r=>r.key==="vulnerability").map(r=>[r.name,r.value])).toEqual([
    ["fire","Vulnerability ×1.5"],["sonic","Vulnerability ×1.5"]
  ]);
  expect(rows.slice(-4).map(r=>[r.key,r.value])).toEqual([
    ["nonlethal","11"],["bleed","2"],["negative-levels","3"],["health","Unconscious"]
  ]);
});

it("provides an accessible description on keyboard focus and hover and closes with Escape",()=>{
  fixture();
  const listeners=new Map();
  const doc={defaultView:{innerWidth:640,innerHeight:480},
    addEventListener:(name,fn)=>listeners.set(name,fn),removeEventListener:name=>listeners.delete(name),
    createElement(tag) {
      return {tag,ownerDocument:doc,dataset:{},attrs:{},style:{},children:[],isConnected:true,events:{},
        append(el){this.children.push(el);},setAttribute(key,value){this.attrs[key]=value;},
        addEventListener(key,fn){this.events[key]=fn;},showPopover(){this.open=true;},hidePopover(){this.open=false;},
        getBoundingClientRect:()=>({top:10,left:10,bottom:40,width:100,height:30})};
    }};
  const root=doc.createElement("section"),parent=doc.createElement("span");
  const trigger=renderBreakdown(parent,root,"ac","AC",{total:14,base:16,adjustment:-2,
    rows:[{name:"Armor cap",value:-2}],notes:[]});
  const [tip]=root.children;
  expect(trigger.type).toBe("button");
  expect(trigger.attrs["aria-describedby"]).toBe(tip.id);
  expect(tip.attrs.role).toBe("tooltip");
  expect(trigger.children[0].children[1].dataset.breakdownSign).toBe("negative");
  trigger.events.focus();
  expect(tip.open).toBe(true);
  listeners.get("keydown")({key:"Escape",stopPropagation(){}});
  expect(tip.open).toBe(false);
  trigger.events.pointerenter();
  expect(tip.open).toBe(true);
  trigger.isConnected=false;
  dismissSheetBreakdown(root);
  expect(listeners.size).toBe(0);
});
