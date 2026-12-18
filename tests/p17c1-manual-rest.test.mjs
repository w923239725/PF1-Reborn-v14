import { afterEach, expect, it, vi } from "vitest";
import { initCharacter, undoManualRest } from "../src/character/sheet";
import { healthState, linkConHP, manualMax, profile, restRisk, sealDeath, timerUpdate } from "../src/depth/health";
import { callParty, camp, campPlan, party, undoCamp } from "../src/depth/party";
import { initialSurvival, snapshot, zeros } from "../src/depth/rules";
import { ledger } from "../src/economy/ledger";
import { emptyPolicy } from "../src/governance/policy";
import { planRoutine, settleRoutine, undoRoutine } from "../src/qol/routine";
import { advance, plan } from "../src/time/panel";
import { undoDepth } from "../src/depth/service";
import { renderManualSkills } from "../src/character/manual";

const scope="pf1-reborn",copy=structuredClone,id=n=>String(n).padStart(16,"0");
const bear={id:id(78),end:160,level:3,kind:"spell",key:"bears-endurance"};
const selection=a=>({rest:[a.id],effects:false,craft:false,summons:false});
afterEach(()=>vi.unstubAllGlobals());

function fixture() {
  let serial=100,log=[];
  const gm={id:id(1),isGM:true,role:4,active:true},player={id:id(2),isGM:false,role:1,active:true};
  const settings={labGM:gm.id,house:{entries:[]},governance:emptyPolicy()};
  const book={getFlag:(_,key)=>key==="economyV1"?copy(log):undefined,
    async update(patch){log=copy(patch[`flags.${scope}.economyV1`]);return this}};
  const pack={locked:false,documentName:"JournalEntry",metadata:{packageType:"world"},ownership:{PLAYER:"NONE",TRUSTED:"NONE",ASSISTANT:"NONE"},
    testUserPermission:u=>u.isGM,getDocument:async()=>book,getDocuments:async()=>[book],set(){}};
  const a={id:id(3),uuid:`Actor.${id(3)}`,name:"Manual PC",type:"character",isOwner:true,isToken:false,
    hasPlayerOwner:true,visible:true,prototypeToken:{hidden:false},ownership:{default:2},items:[],
    testUserPermission:u=>u===gm || u===player,
    flags:{[scope]:{classUsage:{daily:[{day:null}]}}},
    getFlag(ns,key){return this.flags[ns]?.[key]},
    toObject(){return {system:copy(this.system)}},
    update:vi.fn(async function(patch) {
      for (const [path,value] of Object.entries(patch)) {
        const keys=path.split("."),field=keys.pop();
        let target=this;
        for (const k of keys) target=target[k]??={};
        if (field.startsWith("-=")) delete target[field.slice(2)];
        else target[field.replace(/^==/,"")]=copy(value);
      }
      return this;
    }),
    system:{build:null,manualHD:5,manualSkills:[],npcScores:{con:12,wis:12},venue:"none",
      hp:{value:9,max:30,temp:4},abilityDamage:{...zeros,con:2},abilityDrain:{...zeros},
      nonlethal:43,negativeLevels:{temp:1,permanent:0},survival:{...copy(initialSurvival),saves:[{at:86500,dc:15}]},
      timed:{entries:[]},lastRest:null,battle:{level:1,fort:3,ref:2,will:5},ac:13,initiative:1,magic:{},
      spellSlots:{"wizard-2":{capacity:1,known:["bears-endurance"],prepared:["bears-endurance"],spent:[{id:id(79),spell:"bears-endurance"}]}},
      extensions:{pools:{daily:{max:2,spent:1,refresh:"rest"},other:{max:2,spent:1,refresh:"manual"}},tracks:{}}}};
  const hooks=new Map(),clockConfig={id:id(4),_stats:{modifiedTime:1}};
  const time={worldTime:100,advance:vi.fn(async(amount,opts)=>{
    time.worldTime+=amount;
    clockConfig._stats.modifiedTime++;
    hooks.get("updateWorldTime")?.(time.worldTime,amount,opts,game.user.id);
  })};
  vi.stubGlobal("Hooks",{on:(name,fn)=>{hooks.set(name,fn);return name},off:name=>hooks.delete(name)});
  vi.stubGlobal("CONST",{USER_ROLES:{GAMEMASTER:4}});
  vi.stubGlobal("game",{user:gm,users:new Map([[gm.id,gm],[player.id,player]]),world:{id:"p17c1"},
    time,actors:Object.assign([a],{get:key=>key===a.id?a:undefined}),packs:new Map([["world.rebornledger",pack]]),
    ready:true,socket:{connected:true},combats:[],scenes:[],i18n:{lang:"en",localize:k=>k},
    messages:new Map(),modules:new Map(),settings:{get:(_,key)=>settings[key],settings:new Map(),
      storage:new Map([["world",{getSetting:()=>clockConfig}]])}});
  vi.stubGlobal("localStorage",{getItem:()=>null,setItem(){}});
  vi.stubGlobal("ui",{notifications:{info:vi.fn(),warn:vi.fn(),error:vi.fn()}});
  vi.stubGlobal("foundry",{utils:{randomID:()=>id(serial++),escapeHTML:s=>s,flattenObject:x=>x},
    documents:{ChatMessage:{create:vi.fn(async data=>data)}},dice:{Roll:class {async evaluate(){return {total:10}}}},
    applications:{api:{DialogV2:{confirm:vi.fn(async()=>true),input:vi.fn(async()=>null)}}}});
  const choice={ids:[a.id],care:false,watch:"Watch"};
  const sheet=()=>{
    const buttons=[];
    const doc={createElement:()=>({dataset:{},addEventListener(_,fn){this.click=fn},setAttribute(key){this[key]=true}})};
    const card={ownerDocument:doc,append(el){buttons.push(el)},get lastElementChild(){return buttons.at(-1)},
      querySelector:selector=>buttons.find(b=>selector===`[data-reborn=${b.dataset.reborn}]`)??null};
    initCharacter();
    hooks.get("renderCreatureSheet")({actor:a},{querySelector:()=>card});
    return key=>card.querySelector(`[data-reborn=${key}]`);
  };
  return {a,gm,player,time,choice,sheet,hooks};
}

it.each(["sheet","clock","camp"])("uses verified HD and restores the daily snapshot on %s undo",async route=>{
  const {a,time,choice,sheet}=fixture(),before=copy(a.system),flags=copy(a.flags[scope].classUsage);
  let undo;
  if (route==="sheet") {
    const controls=sheet();
    await controls("rest").click({detail:1});
    undo=()=>controls("undoManualRest").click({detail:1});
  } else if (route==="clock") {
    const p=await plan(100,28900,selection(a));
    expect(p.rests[0].hp).toBe(19);
    await advance(p);
    undo=()=>undoManualRest();
  } else {
    expect(party()[0].canCamp).toBe(true);
    await camp(choice);
    undo=undoCamp;
  }
  expect(ui.notifications.error).not.toHaveBeenCalled();
  expect(a.system).toMatchObject({hp:{value:19,temp:4},nonlethal:3,abilityDamage:{con:1},
    negativeLevels:{temp:1},lastRest:route==="sheet"?100:28900,
    spellSlots:{"wizard-2":{capacity:1,spent:[],prepared:["bears-endurance"]}},
    extensions:{pools:{daily:{spent:0},other:{spent:1}}}});
  expect(a.getFlag(scope,"classUsage")).toBeUndefined();
  expect((await ledger()).at(-1).phase).toBe("done");
  if (route!=="camp") {
    await expect(undoDepth(a)).rejects.toThrow("Conflict");
    expect(a.system.hp.value).toBe(19);
  }
  expect(party()[0].canCamp).toBe(false);
  const tooSoon=await plan(time.worldTime,time.worldTime+28800,selection(a));
  expect(tooSoon.rests[0]).toMatchObject({tooSoon:true,hp:19});
  expect(tooSoon.rests[0].manual).toBeUndefined();
  await undo();
  expect(a.system).toEqual(before);
  expect(a.getFlag(scope,"classUsage")).toEqual(flags);
  expect(time.worldTime).toBe(route==="clock"?28900:100);
});

it.each([99,160,28900])("does not heal a stable manual PC before an unsettled CON timer at %i",async end=>{
  const {a,sheet}=fixture();
  Object.assign(a.system,{manualHD:4,nonlethal:0,negativeLevels:{temp:0,permanent:0},abilityDamage:{...zeros}});
  a.system.hp.value=-1;
  a.system.survival.stable=true;
  a.system.timed.entries=[{...bear,end,conHP:8}];
  vi.spyOn(console,"error").mockImplementation(()=>{});
  await sheet()("rest").click({detail:1});
  expect(foundry.applications.api.DialogV2.confirm).not.toHaveBeenCalled();
  expect(ui.notifications.warn).toHaveBeenCalledWith(expect.stringContaining("effects settlement"));
  expect(a.update).not.toHaveBeenCalled();
  expect(a.system.survival.stable).toBe(true);
});

function manualLines(a) {
  const doc={createElement:()=>({ownerDocument:doc,dataset:{},children:[],style:{},
    append(el){this.children.push(el)},get lastElementChild(){return this.children.at(-1)},
    addEventListener(_,fn){this.click=fn}})};
  const root=doc.createElement();
  renderManualSkills(a,root);
  return id=>root.children.find(e=>e.dataset.manualSkill===id);
}
it("M1 manual skill rolls are hidden and refused when another combatant is acting",async()=>{
  const {a}=fixture();
  a.system.manualSkills=[{id:"perception",key:"perception",ability:"wis",rank:1,cs:true,total:6}];
  game.combats=[{started:true,active:true,turns:[],combatant:{actor:{}}}];
  const btn=manualLines(a)("perception").children.find(e=>e.dataset.reborn==="manualRoll");
  expect.soft(btn.hidden).toBe(true);
  const log=vi.spyOn(console,"error").mockImplementation(()=>{});
  try {await btn.click({detail:1});} finally {log.mockRestore();}
  expect(foundry.documents.ChatMessage.create).not.toHaveBeenCalled();
});
it("M1/L2 player manual rolls use the exploration modifier and translated branch label",async()=>{
  const {a}=fixture();
  game.user=game.users.get(id(2));
  a.system.nonlethal=0;a.system.negativeLevels.temp=0;
  a.system.manualSkills=[{id:"perform:stage",key:"perform",branch:"Stage",ability:"cha",rank:1,cs:true,total:6}];
  a.system.timed.entries=[{id:id(99),end:900,kind:"condition",key:"shaken",level:1}];
  await manualLines(a)("perform:stage").children.find(e=>e.dataset.reborn==="manualRoll").click({detail:1});
  expect(foundry.documents.ChatMessage.create.mock.calls[0][0].content).toMatch(/Perform \(Stage\).* = 14/);
});
it.each([0,null,1])("M2: trained-only skills show the recorded value but require a rank to roll (%s)",async rank=>{
  const {a}=fixture();
  a.system.negativeLevels.temp=0;
  a.system.manualSkills=[{id:"spellcraft",key:"spellcraft",ability:"int",rank,cs:true,total:6}];
  const line=manualLines(a)("spellcraft");
  expect(line.children[0].textContent).toContain("→ 6");
  expect.soft(line.children.some(e=>e.dataset.reborn==="manualRoll")).toBe(rank===1);
  const result=await callParty([a.id],"spellcraft",null,true);
  expect(result).toContain(`Manual PC · ${rank===1?"16":"Manual"}`);
});
it.each(["en","cn"])("L1: names Knowledge branches once and offers add on every main Knowledge skill (%s)",lang=>{
  const {a}=fixture();
  game.i18n.lang=lang;
  a.system.manualSkills=[{id:"knowledgeHistory:coin",key:"knowledgeHistory",branch:"Coin",ability:"int",rank:1,cs:true,total:6}];
  const lines=manualLines(a);
  expect.soft(lines("knowledgeHistory:coin").children[0].textContent).toContain(lang==="en"?"Knowledge (Coin)":"知识（Coin）");
  expect(lines("knowledgeHistory").children.some(e=>e.dataset.reborn==="manualBranch")).toBe(true);
  expect(lines("knowledgeHistory:coin").children.some(e=>e.dataset.reborn==="manualBranch")).toBe(false);
});
it.each([["lore","en","lore (Coins)"],["artistry","cn","artistry（Coins）"]])(
  "R2-L2: %s retains the subskill name for display and editing",(key,lang,expected)=>{
    const {a}=fixture();
    game.i18n.lang=lang;
    a.system.manualSkills=["Coins","Ink"].map(branch=>({id:`${key}:${branch}`,key,branch,ability:"int",rank:1,cs:true,total:6}));
    const lines=manualLines(a);
    expect(lines(`${key}:Coins`).children[0].textContent).toContain(expected);
    expect(lines(`${key}:Ink`).children[0].textContent).toContain("Ink");
  });
it("lets an assistant roll the owner's manual value privately without full-GM modifiers",async()=>{
  const {a,gm}=fixture();
  gm.role=3;
  a.system.negativeLevels.temp=0;
  a.system.manualSkills=[{id:"perception",key:"perception",ability:"wis",rank:1,cs:true,total:6}];
  const line=manualLines(a)("perception");
  await line.children.find(e=>e.dataset.reborn==="manualRoll").click({detail:1});
  expect(foundry.documents.ChatMessage.create).toHaveBeenCalledWith(expect.objectContaining({
    whisper:[gm.id],content:expect.stringContaining("= 16")}));
  expect(a.update).not.toHaveBeenCalled();
});

it("labels unknown HD, pauses HD-dependent actions and accepts only verified or reliable imported HD",async()=>{
  const {a,choice,sheet,hooks,player,gm}=fixture();
  Object.assign(a.system,{manualHD:null,creature:{level:0},nonlethal:0});
  const controls=sheet();
  expect(controls("rest")).toMatchObject({disabled:true,textContent:expect.stringContaining("verify Hit Dice")});
  expect(party()[0]).toMatchObject({canCamp:false,state:expect.stringContaining("verify Hit Dice")});
  expect(profile(a,snapshot(a))).toMatchObject({hd:0,status:"well"});
  a.system.creature=null;
  expect(manualMax(a.system,a.system,0,4,"character")).toBe(25);
  expect(manualMax(a.system,a.system,0,4,"npc")).toBe(26);
  expect(()=>campPlan(choice)).toThrow("Blocked");
  await expect(plan(100,28900,selection(a))).rejects.toThrow("Manual");
  expect(()=>linkConHP(a,bear,[])).toThrow("Manual");
  const before=snapshot(a),next=copy(before);
  next.negativeLevels.temp++;
  expect(()=>sealDeath(a,before,next)).toThrow("Manual");
  expect(ui.notifications.warn).toHaveBeenCalledWith(expect.stringContaining("verify Hit Dice"));
  expect(a.update).not.toHaveBeenCalled();

  game.user=player;
  expect(hooks.get("preUpdateActor")(a,{"system.manualHD":5})).toBe(false);
  expect(hooks.get("preUpdateActorDelta")(null,{"system.manualSkills":[]})).toBe(false);
  expect(sheet()("manualHD")).toBeNull();
  game.user=gm;
  a.system.creature={level:4};
  expect(profile(a,snapshot(a)).hd).toBe(4);
  expect(party()[0].canCamp).toBe(true);
  foundry.applications.api.DialogV2.input.mockResolvedValueOnce({hd:"6"});
  await controls("manualHD").click({detail:1});
  expect(profile(a,snapshot(a)).hd).toBe(6);
  expect(manualMax(a.system,a.system,0,4,"character")).toBe(31);
  foundry.applications.api.DialogV2.input.mockResolvedValueOnce({hd:""});
  await controls("manualHD").click({detail:1});
  expect(profile(a,snapshot(a)).hd).toBe(4);
});

it("keeps CON award, injury hazards and long-term care in the existing settlement order",async()=>{
  const {a,choice}=fixture();
  a.system.timed.entries=[linkConHP(a,bear,[])];
  expect(a.system.timed.entries[0].conHP).toBe(10);
  a.system.hp.value=19;
  a.system.survival.bleed=1;
  expect(restRisk(a,28900)?.reason).toBe("Bleeding");
  expect(()=>campPlan(choice)).toThrow("Blocked");
  a.system.survival.bleed=0;
  a.system.survival.saves[0].at=28900;
  expect(()=>campPlan(choice)).toThrow("Blocked");
  a.system.survival.saves[0].at=86500;
  await expect(plan(100,28900,selection(a))).rejects.toThrow("Blocked");
  const [patient]=campPlan({...choice,care:true}).steps;
  expect(patient.after).toMatchObject({vitals:{hp:24,nonlethal:3,abilityDamage:{con:0}},daily:{timed:[]}});
  a.system.manualHD=null;
  expect(timerUpdate(a,[]).patch["system.hp.value"]).toBe(9);
  a.system.timed.entries[0].conHP=true;
  expect(()=>timerUpdate(a,[])).toThrow("Manual");
});

it("uses recorded manual totals for party checks and adds the timed skill rules once",async()=>{
  const {a}=fixture();
  a.system.negativeLevels.temp=0;
  a.system.manualSkills=[{id:"perception",key:"perception",ability:"wis",rank:2,cs:false,total:7}];
  a.system.timed.entries=[
    {...bear,key:"owls-wisdom"},
    {...bear,id:id(81),key:"heightened-awareness"},
  ];
  expect(party()[0]).toMatchObject({perception:11,senseMotive:null});
  const result=await callParty([a.id],"perception",21,true);
  expect(result).toContain("Manual PC · 21 ✓");
  expect(await callParty([a.id],"senseMotive",null,true)).toContain("Manual PC · Manual");
});

it("only casts a routine buff from a real owned manual slot and reverses the recorded cost",async()=>{
  const {a,player,gm}=fixture(),row=a.system.spellSlots["wizard-2"];
  a.system.battle.level=4;
  a.system.nonlethal=0;
  const queue={name:"Dawn",entries:[{caster:a.id,book:"wizard",spell:bear.key,source:"slot",targets:[a.id]}]};
  expect(()=>planRoutine(queue)).toThrow("Blocked");
  row.spent=[];
  a.system.manualHD=null;
  expect(()=>planRoutine(queue)).toThrow("Manual");
  a.system.manualHD=5;
  const permission=a.testUserPermission;
  a.testUserPermission=(user,level)=>permission(user) && (user!==player || level!=="OWNER");
  expect(()=>planRoutine(queue,player)).toThrow("Blocked");
  const preview=planRoutine(queue,gm);
  await settleRoutine(queue,preview.revision);
  expect(a.system.hp.value).toBe(19);
  expect(a.system.timed.entries[0]).toMatchObject({key:bear.key,conHP:10,level:3,end:280});
  expect(a.system.spellSlots["wizard-2"].spent).toHaveLength(1);
  await undoRoutine();
  expect(a.system.spellSlots["wizard-2"].spent).toEqual([]);
  expect(a.system.timed.entries).toEqual([]);
  expect(healthState(a)).toBe("well");
  expect(a.system.hp.value).toBe(9);
});
