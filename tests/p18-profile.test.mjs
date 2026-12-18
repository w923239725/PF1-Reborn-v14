import {afterEach, expect, it, vi} from "vitest";
import {
  languages, languageView, matchLanguage, profileFields, profileSchema, profileView
} from "../src/character/profile";
import {canEditProfile, initProfile} from "../src/character/profile-panel";

afterEach(()=>vi.unstubAllGlobals());

it("round trips optional situational notes and quadruped records without changing legacy defaults",()=>{
  const notes={ac:"Cover",saves:"Poison +2",cmd:"Trip",sr:"Voluntary"};
  const value=profileSchema.parse({quadruped:true,defenseNotes:notes});
  expect(profileView({system:{profile:value}}).profile).toMatchObject({quadruped:true,defenseNotes:notes});
  expect(profileSchema.parse({})).not.toHaveProperty("defenseNotes");
  expect(profileSchema.safeParse({defenseNotes:{...notes,cmd:"<b>Trip</b>"}}).success).toBe(false);
});

const hero = (race,int=10) => ({
  version:1,race,flexible:"wis",scores:{str:10,dex:12,con:12,int,wis:14,cha:10},
  steps:[{job:"druid",die:8,ranks:{linguistics:1},choice:"animal",variants:[],feats:[]}]
});

it("resolves all preset labels in both languages and charges only distinct choices",()=>{
  expect(Object.keys(languages)).toHaveLength(68);
  for (const [id,row] of Object.entries(languages)) {
    expect(matchLanguage(` ${row.en.toUpperCase()} `)).toBe(id);
    expect(matchLanguage(row.cn)).toBe(id);
  }
  const build = hero("elf",12);
  const actor = {system:{build,abilityDamage:{int:8},abilityDrain:{int:2},profile:{
    languages:["elven","draconic"],customLanguages:["COMMON","龙语","Trade Cant","trade cant"]
  }}};
  const view = profileView(actor);
  expect(view.budget).toMatchObject({
    racial:["common","elven"],free:["druidic"],permanentInt:14,intelligence:2,linguistics:1,
    used:5,total:6,remaining:1
  });
  expect(view.senses.lowLight).toBe(true);
  const edited = profileSchema.parse({languages:["sylvan","gnome","orc","ignan"]});
  expect(languageView(edited,view.budget)).toMatchObject({used:7,remaining:-1});
  expect(profileView({system:{build:hero("dwarf",8)}}).budget).toMatchObject({
    racial:["common","dwarven"],intelligence:0,total:4
  });
  expect(profileView({system:{build:hero("gnome")}}).budget.racial).toEqual(["common","gnome","sylvan"]);
  const human = profileView({system:{build:hero("human")}}).budget;
  expect(languageView(profileSchema.parse({ethnicLanguage:"通用语"}),human).initial).toBe(1);
  expect(languageView(profileSchema.parse({ethnicLanguage:"Trade Cant",customLanguages:["Trade Cant"]}),human))
    .toMatchObject({initial:2,used:3,total:4});
});

it("adopts old text without mutating survival or reviving cleared choices",()=>{
  const survival = {languages:"通用语，Aquan; Trade Cant",senses:"Echo sense 30 ft"};
  const system = {build:hero("halfOrc"),survival};
  const view = profileView({system});
  expect(view.languagesText).toBe("Common, Orc, Druidic, Aquan, Trade Cant");
  expect(view.sensesText).toBe("Darkvision 60 ft, Echo sense 30 ft");
  expect(system.profile).toBeUndefined();
  system.profile = profileSchema.parse({senses:{inherit:false}});
  expect(profileView({system})).toMatchObject({languagesText:"Common, Orc, Druidic",sensesText:""});
  expect(survival.languages).toBe("通用语，Aquan; Trade Cant");
});

it("keeps movement and proficiencies descriptive, and never treats a manual check total as ranks",()=>{
  const profile = {
    speeds:{fly:80,swim:20,climb:15,burrow:5,maneuverability:"good"},
    weapons:["simple"],customWeapons:["Whip"],armor:["light","shields"],customArmor:["Bone suit"],
    senses:{lowLight:true,bright:2,dim:3,blindsense:30,seeInDarkness:true,custom:["Echo"]},
    alignment:"NG",ageCategory:"middle",faith:"Moon",height:"170 cm",weight:"70 kg",gender:"X"
  };
  const system = {profile,biography:"First line\nSecond line",notes:"<b>plain</b>",speed:40,
    npcScores:{int:12},manualSkills:[{key:"linguistics",rank:2,total:18}]};
  expect(profileView({system})).toMatchObject({
    speeds:{land:40,...profile.speeds},weaponsText:"Simple weapons, Whip",armorText:"Light armor, Shields, Bone suit",
    budget:{manual:true,total:3},sensesText:"Low-light vision ×2/×3, Blindsense 30 ft, See in darkness, Echo",
    biography:system.biography,notes:system.notes
  });
  system.speed = 20;
  expect(profileView({system}).speeds.land).toBe(20);
  for (const patch of [{speeds:{land:30}},{senses:{scent:-1}},{languages:["unknown"]},{alignment:"?"},{secret:true}])
    expect(profileSchema.safeParse(patch).success).toBe(false);
  expect(profileFields.safeParse({profile,biography:"",notes:"",speed:100}).success).toBe(false);
  expect(profileFields.safeParse({profile,biography:"",notes:"a".repeat(32001)}).success).toBe(false);
});

it("limits the entry to visible world owners and rejects unsolicited player changes, including token deltas",()=>{
  const actor = {type:"character",system:{},visible:true,isOwner:true,testUserPermission:()=>true};
  const hooks = {};
  vi.stubGlobal("game",{user:{isGM:false},actors:{get:()=>actor}});
  vi.stubGlobal("foundry",{utils:{flattenObject:data=>data}});
  vi.stubGlobal("Hooks",{on:(event,fn)=>{hooks[event]=fn;}});
  initProfile();
  expect(canEditProfile(actor)).toBe(true);
  game.combats=[{started:true,turns:[{actor,token:{hidden:true}}]}];
  expect(canEditProfile(actor)).toBe(false);
  actor.id="owner";
  game.combats=[{started:true,turns:[{actorId:actor.id,actor:{isToken:true},token:{hidden:true}}]}];
  expect(canEditProfile(actor)).toBe(false);
  game.combats=[];
  expect(hooks.preUpdateActor(actor,{"system.notes":"x"})).toBe(false);
  expect(hooks.preUpdateActor(actor,{"system.==profile.speeds.fly":10,"system.ac":99})).toBe(false);
  expect(hooks.preUpdateActorDelta({},{"system.-=biography":null})).toBe(false);
  expect(hooks.preUpdateToken({},{"delta.system.==profile":{}})).toBe(false);
  expect(hooks.preUpdateActor(actor,{"system.summary":"unchanged path"})).toBeUndefined();
  actor.system.secret = true;
  expect(canEditProfile(actor)).toBe(false);
  actor.system.secret = false;
  actor.testUserPermission = ()=>false;
  expect(canEditProfile(actor)).toBe(false);
});

it("saves literal text via the native profile button without authorizing other fields in the same update",async()=>{
  const hooks = {}, elements = [];
  const doc = {createElement(tag) {
    const el = {tag,ownerDocument:doc,dataset:{},style:{},append(){},setAttribute(){},
      get valueAsNumber(){return Number(this.value);},addEventListener(event,fn){this[event]=fn;}};
    elements.push(el);
    return el;
  }};
  const shell = doc.createElement("section");
  class Dialog extends EventTarget {
    element = {querySelector:()=>shell};
    async render() {}
    async close(){this.dispatchEvent(new Event("close"));}
    setPosition() {}
  }
  function flattenObject(data,prefix="") {
    return Object.fromEntries(Object.entries(data).flatMap(([k,v])=>
      v && typeof v==="object" && !Array.isArray(v) ? Object.entries(flattenObject(v,`${prefix}${k}.`)) : [[prefix+k,v]]));
  }
  const system = {profile:null,biography:"",notes:"</textarea><b>text</b>",speed:30};
  const actor = {id:"hero",type:"character",system,visible:true,isOwner:true,testUserPermission:()=>true,
    async update(changes) {
      expect(hooks.preUpdateActor(actor,changes)).toBeUndefined();
      expect(hooks.preUpdateActor(actor,{...changes,"system.speed":200})).toBe(false);
      expect(hooks.preUpdateActor(actor,{"system.==profile":changes["system.profile"]})).toBe(false);
      Object.assign(system,{profile:changes["system.profile"],biography:changes["system.biography"],notes:changes["system.notes"]});
      return actor;
    }};
  vi.stubGlobal("game",{user:{isGM:false},actors:{get:()=>actor},combats:[]});
  vi.stubGlobal("window",{innerWidth:1024});
  vi.stubGlobal("foundry",{applications:{api:{DialogV2:Dialog}},utils:{flattenObject}});
  vi.stubGlobal("Hooks",{on:(event,fn)=>{hooks[event]=fn;}});
  initProfile();
  hooks.renderCreatureSheet({actor},{querySelector:key=>key===".reborn-card"?shell:null});
  await elements.find(el=>"rebornProfile" in el.dataset).click();
  const field = elements.find(el=>el.dataset.profileField==="notes");
  expect(field.value).toBe(system.notes);
  field.value += "\nNext line";
  await elements.find(el=>"profileSave" in el.dataset).click();
  expect(system.notes).toBe("</textarea><b>text</b>\nNext line");
  expect(system.speed).toBe(30);
  expect(hooks.preUpdateActor(actor,{"system.notes":system.notes})).toBe(false);
});
