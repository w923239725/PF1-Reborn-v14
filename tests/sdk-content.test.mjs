import {afterEach,beforeEach,expect,it,vi} from "vitest";
import {registerContentPack} from "../src/governance/registry";
import {searchCatalog} from "../src/content/search";
import {registerArtMap,lookupArt,initPanels,registerPanel} from "../src/sdk/display";
import {classEntries,currentEntry,extension,listed,sourceOf} from "../src/governance/registry";
import {initGuards} from "../src/governance/guards";
import {restricted,spellRefs} from "../src/governance/changes";
import {corePack} from "../src/governance/sources";
import {qualification,schedule} from "../src/economy/crafting";
import {basic} from "../src/economy/pricing";
import {search} from "../src/library";
import {decision,emptyPolicy} from "../src/governance/policy";
import {selection} from "../src/character/specialization";
import {derive,planLevel,featSlots} from "../src/character/rules";
import {wizard} from "../src/character/wizard";
import {facts} from "../src/prereq/check";
import {requirement,selections,title} from "../src/prereq/context";
import {allSpells,byId,byDoc,liveSpells} from "../src/spells/catalog";
import {audit} from "../src/prereq/audit";
import {classPools} from "../src/content/character";
import {loadGearIndexes,offer} from "../src/economy/shop/catalog";
import {menuData} from "../src/prep/encounter";
import {catalogById} from "../src/content/catalog";
import {sources as formSources,abilities} from "../src/forms/catalog";
import {examples} from "../src/forms/library";

const api={registerContentPack,searchCatalog,registerArtMap,lookupArt};
let policy,serial;
const stops=[],scope="pf1-reborn";
const label=name=>({name,description:`${name} summary`});
const hero={version:1,race:"human",scores:{str:12,dex:12,con:12,int:12,wis:12,cha:12},flexible:"str",steps:[]};
const level={job:"barbarian",die:12,choice:"",feats:[],variants:[],ranks:{}};
beforeEach(()=>{
  policy=emptyPolicy();serial=0;
  const gm={id:"gm",isGM:true,active:true,role:4};
  const packs=[],actors=[];
  packs.get=k=>packs.find(p=>p.collection===k);
  actors.get=k=>actors.find(a=>a.id===k);
  vi.stubGlobal("game",{ready:true,time:{worldTime:0},packs,actors,items:[],modules:new Map(),scenes:[],folders:[],playlists:[],combats:[],
    user:gm,users:new Map([[gm.id,gm]]),socket:{connected:true},i18n:{lang:"en",localize:k=>k},
    settings:{settings:new Map([[`${scope}.governance`,{}]]),get:(_,k)=>({labGM:"gm",governance:policy,gmPrep:true})[k]}});
  vi.stubGlobal("CONST",{USER_ROLES:{GAMEMASTER:4}});
});
afterEach(()=>{while(stops.length)stops.pop()();vi.restoreAllMocks();vi.unstubAllGlobals();});
function install(sourcePack,definition,extra={}) {
  const sourceBook={id:sourcePack,en:sourcePack,cn:sourcePack};
  const entries=definition.map(({slug,name,...e})=>({type:"feat",pack:"index",docId:String(++serial).padStart(16,"0"),
    contentId:`${sourcePack}--${slug}`,en:label(name),cn:label(name),...e}));
  const actor=entries[0].type==="npc",collection=sourcePack+".index";
  const index=new Map(entries.map(e=>{
    const identity={contentId:e.contentId,sourcePack,sourceBook};
    const system=actor?{creature:{...identity,challengeRating:1},secret:false}:{...identity,price:150,weight:2};
    return [e.docId,{_id:e.docId,id:e.docId,name:e.en.name,system,type:e.type,items:[],uuid:`Compendium.${collection}.Actor.${e.docId}`,
      prototypeToken:{hidden:false},visible:true,testUserPermission:()=>true}];
  }));
  const pack={collection,index,visible:true,documentName:actor?"Actor":"Item",testUserPermission:()=>true,
    getIndex:vi.fn(async()=>index.values()),getDocument:vi.fn(async k=>index.get(k))};
  game.packs.push(pack);
  const mod={active:true,id:sourcePack};
  game.modules.set(sourcePack,mod);
  const dispose=api.registerContentPack({version:1,sourcePack,sourceBook,entries,...extra});
  stops.push(dispose);
  return {pack,mod,dispose,entries};
}
it("uses only visible active form templates and restores replaced packs without copying their actors",async()=>{
  const player={id:"p",isGM:false,active:true};
  const add=(name,extra)=>{
    const {pack,entries,dispose}=install(name,[{type:"npc",name:"Dog",slug:"dog"}],extra);
    const row=pack.index.get(entries[0].docId);
    row.system.venue="none";
    row.flags={[scope]:{formTemplate:{...examples.find(c=>c.contentId==="dog"),contentId:entries[0].contentId}}};
    row.getFlag=(s,k)=>row.flags[s][k];
    return {row,pack,dispose};
  };
  const old=add("oldpack",{priority:1,replacesPacks:["pf1-reborn-forms"]});
  const next=add("newpack",{priority:2,replacesPacks:["oldpack"]});
  const dogs=async()=> (await formSources(player)).filter(r=>r.c.name==="Dog"&&!r.reason).map(r=>r.c.contentId);
  expect(await dogs()).toEqual(["newpack--dog"]);
  const full={...next.row};
  delete next.row.prototypeToken;
  next.pack.getDocument=async()=>full;
  expect(await dogs()).toEqual(["newpack--dog"]);
  full.prototypeToken={hidden:undefined,schema:{has:()=>false}};
  expect(await dogs()).toEqual(["newpack--dog"]);
  full.prototypeToken.hidden=true;
  expect(await dogs()).not.toContain("newpack--dog");
  full.prototypeToken.hidden=false;
  policy.disabledBooks.push("newpack");
  expect(await dogs()).toEqual(["oldpack--dog"]);
  next.dispose();
  old.pack.testUserPermission=u=>u!==player;
  expect(await dogs()).toEqual(["dog"]);
  old.pack.testUserPermission=()=>true;
  old.row.system.secret=true;
  expect(await dogs()).toEqual(["dog"]);
  policy.disabledPacks.push("pf1-reborn-forms");
  expect(await dogs()).toEqual([]);
  expect(game.actors).toHaveLength(0);
});

it("P16.5A-R1 reads both indices before checking replacements, then trusts only permitted documents",async()=>{
  const player={id:"player",isGM:false},order=[];
  const attach=(name,opts)=>{
    const {pack,entries}=install(name,[{type:"npc",name:"Wolf",slug:"wolf"}],opts);
    const row=pack.index.get(entries[0].docId);
    row.system.venue="none";
    row.flags={[scope]:{formTemplate:{...examples.find(c=>c.contentId==="wolf"),contentId:entries[0].contentId}}};
    const doc=structuredClone({...row,testUserPermission:undefined});
    doc.testUserPermission=()=>true;
    doc.getFlag=(s,k)=>doc.flags[s][k];
    pack.getIndex=async()=>{order.push(`index:${name}`);return [row];};
    pack.getDocument=async()=>{order.push(`doc:${name}`);return doc;};
    return {pack,row,doc};
  };
  const old=attach("wolfbase"),overlay=attach("wolfover",{priority:5,replacesPacks:["wolfbase"]});
  const wolves=async()=> (await formSources(player)).filter(v=>v.c.contentId.endsWith("--wolf")).map(v=>v.c.hp);
  overlay.pack.testUserPermission=u=>u!==player;
  old.doc.flags[scope].formTemplate.hp=21;
  expect(await wolves()).toEqual([21]);
  old.doc.testUserPermission=u=>u!==player;
  expect(await wolves()).toEqual([]);
  old.doc.testUserPermission=()=>true;
  delete old.row.system;delete old.row.flags;
  expect(await wolves()).toEqual([21]);
  overlay.pack.testUserPermission=()=>true;
  order.length=0;
  expect(await wolves()).toEqual([13]);
  expect(order.slice(0,2)).toEqual(["index:wolfbase","index:wolfover"]);
  overlay.doc.testUserPermission=u=>u!==player;
  expect(await wolves()).toEqual([21]);
});
it("P16.5A-R1 uses the requester, not the reviewing GM, for feat shadowing",()=>{
  const player={id:"player",isGM:false},feat={type:"feat",slug:"superior-summoning",name:"Superior Summoning"};
  const base=install("featbase",[feat]);
  const next=install("featnext",[feat],{priority:20,replacesPacks:["featbase"]});
  next.pack.testUserPermission=u=>u!==player;
  const actor={getFlag:()=>undefined,system:{spellSlots:{}},items:[{type:"feat",visible:true,testUserPermission:()=>true,
    system:{sourcePack:"featbase",contentId:base.entries[0].contentId}}]};
  expect(abilities(actor,player).superior).toBe(true);
  expect(abilities(actor,game.user).superior).toBe(false);
});

it("resolves overlapping NPC names only for explicitly replaced packs, restores on bans, visibility loss and unload",async()=>{
  const npc={slug:"moth",type:"npc",name:"Dust Moth"};
  install("original",[npc,{...npc,slug:"ant",name:"Ant"}]);
  const next=install("updated",[npc],{priority:20,replacesPacks:["original"]});
  const rows=()=>api.searchCatalog("Moth",{type:"npc",source:"pack"});
  expect((await rows()).map(r=>r.sourcePack)).toEqual(["updated"]);
  expect((await menuData()).npcs.map(r=>r.name).sort()).toEqual(["Ant","Dust Moth"]);
  policy.disabledBooks=["updated"];
  expect((await rows()).filter(r=>!r.reason).map(r=>r.sourcePack)).toEqual(["original"]);
  policy.disabledBooks=[];policy.bans=[{kind:"pack",id:"updated",reason:"Review"}];
  expect((await menuData()).npcs.find(r=>r.name==="Dust Moth").uuid).toContain("original.");
  policy.bans=[];next.pack.visible=false;
  expect((await rows()).map(r=>r.sourcePack)).toEqual(["original"]);
  next.pack.visible=true;next.mod.active=false;
  expect((await rows()).map(r=>r.sourcePack)).toEqual(["original"]);
  next.mod.active=true;next.dispose();next.dispose();
  expect((await rows()).map(r=>r.sourcePack)).toEqual(["original"]);
});
it("uses the same winner at shop display and quote time; a core identity is not permanently overwritten",()=>{
  const key="gear-backpack",base=catalogById.get(key);
  game.packs.push({collection:`${scope}.content`,visible:true,documentName:"Item",testUserPermission:()=>true});
  const read=()=>offer(key,game.user,decision());
  const original=read();
  const next=install("newgear",[{type:"gear",contentId:key,name:"Updated bag"}],{priority:12});
  expect(read()).toMatchObject({name:"Updated bag",value:150});
  expect(listed(`${scope}.content`,base.docId,base)).toBe(false);
  policy.disabledPacks=["newgear"];
  expect(read()).toEqual(original);
  policy.disabledPacks=[];next.dispose();
  expect(read()).toEqual(original);
});
it("rejects a cycle through an overridden core feat before publishing the registration",()=>{
  const row={type:"feat",contentId:"powerAttack",name:"Loop",prerequisites:{feats:{all:["cleave"]}}};
  expect(()=>install("cyclic",[row],{priority:4})).toThrow(/Cyclic prerequisites/);
  expect(title("powerAttack")).toBe("Power Attack");
});
it("P18A-R2 rejects a caster alternative → feature → feat cycle before publishing the pack",()=>{
  const original=classEntries("barbarian",1);
  expect(()=>install("loops",[
    {contentId:"masterCraftsman",name:"Alternate master",prerequisites:{features:["loops--path"]}},
    {slug:"path",name:"Path",classOption:{classId:"class-barbarian",pool:"path",levels:[1]},
      prerequisites:{feats:{all:["craftArms"]}}}
  ],{priority:4})).toThrow(/Cyclic prerequisites/);
  expect(classEntries("barbarian",1)).toEqual(original);
  expect(title("masterCraftsman")).toBe("Master Craftsman");
});

it.each(["foreign--path","paths--other","paths--variant"])("P18A-R2 rejects a grant impersonating %s",id=>{
  const classId="class-barbarian";
  install("foreign",[{slug:"path",name:"Foreign",classOption:{classId,pool:"foreign",levels:[1]}}]);
  expect(()=>install("paths",[
    {slug:"claim",name:"Claim",classOption:{classId,pool:"local",levels:[1],grants:[{id,level:1}]}},
    {slug:"other",name:"Option",classOption:{classId,pool:"second",levels:[1]}},
    {slug:"variant",name:"Variant",archetype:{classId,replaces:["rage"]}}
  ])).toThrow(/grant/i);
  expect(classEntries("barbarian",1).map(r=>r.contentId)).toEqual(["foreign--path"]);
});

it.each([true,false])("P18A-R2 keeps class option requirements under a live presentation overlay (overlay first: %s)",first=>{
  const contentId="base--discipline";
  const base=()=>install("base",[{contentId,name:"Discipline",classOption:{classId:"class-barbarian",pool:"path",levels:[1]},
    prerequisites:{abilities:{str:17}}}]);
  const overlay=()=>install("display",[{contentId,name:"New label"}],{priority:8,replacesPacks:["base"]});
  const [owner,label]=first?[overlay(),base()].reverse():[base(),overlay()];
  const f=facts(hero,derive(hero));
  expect(title(contentId)).toBe("New label");
  expect(currentEntry(extension(contentId),decision())).toBe(true);
  expect(classEntries("barbarian",1)).toMatchObject([{contentId,sourcePack:"base",classOption:{pool:"path"}}]);
  expect(requirement(contentId,f).missing).toEqual(["STR 17 (now 14)"]);
  owner.pack.visible=false;
  expect(classEntries("barbarian",1)).toEqual([]);
  owner.pack.visible=true;
  policy.disabledPacks=["base"];
  expect(classEntries("barbarian",1)).toEqual([]);
  policy.disabledPacks=[];
  label.dispose();
  expect(classEntries("barbarian",1)).toHaveLength(1);
  expect(requirement(contentId,f).missing).toEqual(["STR 17 (now 14)"]);
});

it("P18A-R3 invalidates detached display views even with the same pack and document still visible",()=>{
  const contentId="base--path";
  const owner=install("base",[{contentId,name:"Path",archetype:{classId:"class-barbarian",replaces:["fastMovement"]},
    prerequisites:{level:1}}]);
  const display=install("display",[{contentId,name:"Label"}],{priority:4,replacesPacks:["base"]});
  const view=extension(contentId);
  expect(currentEntry(view,decision())).toBe(true);
  display.dispose();
  expect(currentEntry(view,decision())).toBe(false);
  const remaining=extension(contentId);
  owner.dispose();
  expect(currentEntry(view,decision())).toBe(false);
  expect(currentEntry(remaining,decision())).toBe(false);
  expect(display.pack.visible && owner.pack.visible).toBe(true);
});

it.each([true,false])("P18A-R3 inherits only accessible feat prerequisites when omitted (overlay first: %s)",first=>{
  const contentId="base--training",f=facts(hero,derive(hero));
  const base=()=>install("base",[{contentId,name:"Training",prerequisites:{level:7}}]);
  const label=()=>install("display",[{contentId,name:"New training"}],{priority:5,replacesPacks:["base"]});
  const [owner,display]=first?[label(),base()].reverse():[base(),label()];
  const missing=()=>requirement(contentId,f).missing;
  expect(title(contentId)).toBe("New training");
  expect(missing()).toEqual(["Level 7 (now 0)"]);
  owner.pack.visible=false;
  expect(missing()).toEqual([]);
  owner.pack.visible=true;
  policy.disabledPacks=["base"];
  expect(missing()).toEqual([]);
  policy.disabledPacks=[];
  const explicit=install("explicit",[{contentId,name:"New rule",prerequisites:{level:3}}],{priority:10,replacesPacks:["base"]});
  expect(missing()).toEqual(["Level 3 (now 0)"]);
  explicit.dispose();
  expect(missing()).toEqual(["Level 7 (now 0)"]);
  display.dispose();
  expect(title(contentId)).toBe("Training");
  expect(missing()).toEqual(["Level 7 (now 0)"]);
});
it("uses the active override in P13 without changing core feat requirements after unload",()=>{
  const row={type:"feat",contentId:"powerAttack",name:"Alternate",prerequisites:{level:8}};
  const f=facts(hero,derive(hero));
  const original=requirement(row.contentId,f);
  const higher=install("updated",[row],{priority:4});
  expect(title(row.contentId)).toBe("Alternate");
  expect(requirement(row.contentId,f).missing).toEqual(["Level 8 (now 0)"]);
  higher.dispose();expect(requirement(row.contentId,f)).toEqual(original);
});
it.each([true,false])("refreshes extension spell choices and direct lookups together, higher first=%s",first=>{
  const id="original--spell",row={type:"spell",contentId:id,name:"Original",bindings:[{book:"wizard",level:1}]};
  const base=()=>install("original",[row]);
  if(!first)base();
  const higher=install("updated",[{...row,name:"Alternate"}],{priority:8,replacesPacks:["original"]});
  if(first)base();
  const expectName=name=>{
    expect(byId.get(id)?.name).toBe(name);
    expect(allSpells.filter(s=>s.id===id).map(s=>s.name)).toEqual([name]);
  };
  expectName("Alternate");
  policy.disabledPacks=["updated"];expectName("Original");
  policy.disabledPacks=[];higher.mod.active=false;expectName("Original");
  higher.mod.active=true;expectName("Alternate");
  higher.pack.visible=false;expectName("Original");
  higher.pack.visible=true;higher.dispose();expectName("Original");
});

const pulse={type:"spell",name:"Pulse",contentId:"base--pulse",bindings:[{book:"bard",level:1}]};
const overlayTerms={priority:5,replacesPacks:["base"]};
it("P18A-R3 does not shadow a usable namesake while a third pack's spell definition is pending",()=>{
  const other={...pulse,contentId:"other--pulse"};
  const base=install("base",[pulse]);
  const overlay=install("display",[other],{priority:5,replacesPacks:["base","other"]});
  const available=()=>liveSpells().filter(s=>s.name==="Pulse").map(s=>s.id);
  const visible=()=>listed(base.pack.collection,base.entries[0].docId,base.entries[0]);
  expect(available()).toEqual([pulse.contentId]);
  expect(visible()).toBe(true);
  const owner=install("other",[{...other,action:"immediate"}]);
  expect(available()).toEqual([other.contentId]);
  expect(visible()).toBe(false);
  owner.dispose();
  expect(available()).toEqual([pulse.contentId]);
  expect(visible()).toBe(true);
  install("other",[{...other,action:"swift"}]);
  expect(available()).toEqual([other.contentId]);
  expect(byDoc.get(overlay.entries[0].docId).rule.action).toBe("swift");
  policy.disabledPacks=["display"];
  expect(available().sort()).toEqual([pulse.contentId,other.contentId]);
  policy.disabledPacks=[];
  expect(available()).toEqual([other.contentId]);
  overlay.dispose();
  expect(visible()).toBe(true);
});

it.each([
  ["non-spell type",{contentId:pulse.contentId,name:"Owner feat"},pulse],
  ["spell type",pulse,{contentId:pulse.contentId,name:"Early feat"}],
  ["bindings",pulse,{...pulse,bindings:[{book:"bard",level:2}]}]
])("P18A-R3 removes only an early overlay with conflicting %s after owner validation",(_,row,bad)=>{
  const warn=vi.spyOn(console,"warn").mockImplementation(()=>{});
  const overlay=install("display",[bad,{slug:"extra",name:"Other entry"}],overlayTerms);
  expect(()=>install("base",[row,{slug:"bad",name:"Invalid",prerequisites:{features:["base--absent"]}}])).toThrow();
  expect(extension("display--extra")).toBeDefined();
  const owner=install("base",[row]);
  expect(warn).toHaveBeenCalledOnce();
  expect(extension("display--extra")).toBeUndefined();
  expect(extension(pulse.contentId)).toMatchObject({sourcePack:"base",docId:owner.entries[0].docId});
  expect(byDoc.has(overlay.entries[0].docId)).toBe(false);
  expect(byId.has(pulse.contentId)).toBe(row.type==="spell");
  if (row.type==="spell") expect(byId.get(pulse.contentId).bindings).toEqual(row.bindings);
  overlay.dispose();
  expect(title(pulse.contentId)).toBe(row.name);
  expect(()=>install("late",[bad],overlayTerms)).toThrow();
});
it.each([true,false])("P18A-R2 inherits nonstandard actions in both spell indexes (overlay first: %s)",first=>{
  const owner=()=>install("base",[{...pulse,action:"immediate"}]);
  const overlay=()=>install("display",[{...pulse,name:"New pulse"}],overlayTerms);
  const [base,display]=first?[overlay(),owner()].reverse():[owner(),overlay()];
  const altId=display.entries[0].docId;
  expect(byDoc.get(altId).rule.action).toBe("immediate");
  expect(byId.get(pulse.contentId)).toBe(byDoc.get(altId));
  expect(liveSpells().filter(s=>s.id===pulse.contentId)).toEqual([byDoc.get(altId)]);
  policy.disabledPacks=["display"];
  expect(byId.get(pulse.contentId)).toBe(byDoc.get(base.entries[0].docId));
  policy.disabledPacks=[];
  display.dispose();
  expect(byDoc.has(altId)).toBe(false);
  expect(byId.get(pulse.contentId)).toMatchObject({name:"Pulse",rule:{action:"immediate"}});
});

it.each([true,false])("P18A-R2 rejects only an explicit conflicting overlay, never the owner (overlay first: %s)",first=>{
  const warn=vi.spyOn(console,"warn").mockImplementation(()=>{});
  const bad=()=>install("conflict",[{...pulse,action:"standard",name:"Conflicting pulse"},
    {slug:"extra",name:"Extra",classOption:{classId:"class-barbarian",pool:"extra",levels:[1]}}],overlayTerms);
  const early=first?bad():undefined;
  const base=install("base",[{...pulse,action:"swift"}]);
  if (!first) expect(bad).toThrow();
  expect(byId.get(pulse.contentId)).toBe(byDoc.get(base.entries[0].docId));
  expect(byId.get(pulse.contentId).rule.action).toBe("swift");
  expect(classEntries("barbarian",1)).toHaveLength(0);
  if (early) {
    expect(warn).toHaveBeenCalledWith(expect.stringContaining("conflicting spell action"),"conflict");
    expect(byDoc.has(early.entries[0].docId)).toBe(false);
    early.dispose();
    expect(byId.get(pulse.contentId).rule.action).toBe("swift");
  }
  const matching=install("matching",[{...pulse,action:"swift",name:"Valid pulse"}],overlayTerms);
  expect(byId.get(pulse.contentId).name).toBe("Valid pulse");
  matching.dispose();
  expect(byId.get(pulse.contentId).name).toBe("Pulse");
});
it("P18A-R2 waits for a valid owner, preserves compatible overlays and rebinds after an owner reload",()=>{
  const warn=vi.spyOn(console,"warn").mockImplementation(()=>{});
  const display=install("display",[{...pulse,name:"Display"}],overlayTerms);
  const matching=install("first",[{...pulse,action:"swift",name:"Swift"}],{...overlayTerms,priority:7});
  const doc=display.entries[0].docId;
  expect(byDoc.has(doc)).toBe(false);
  expect(byId.has(pulse.contentId)).toBe(false);
  expect(()=>install("base",[{...pulse,action:"full"},{slug:"bad",name:"Bad",prerequisites:{features:["base--missing"]}}])).toThrow();
  expect(warn).not.toHaveBeenCalled();
  const owner=install("base",[{...pulse,action:"swift"}]);
  expect(byId.get(pulse.contentId)).toMatchObject({name:"Swift",rule:{action:"swift"}});
  expect(byDoc.get(doc).rule.action).toBe("swift");
  owner.dispose();
  expect(byId.has(pulse.contentId)).toBe(false);
  expect(byDoc.has(doc)).toBe(false);
  install("base",[{...pulse,action:"full"}]);
  expect(byId.get(pulse.contentId)).toMatchObject({name:"Display",rule:{action:"full"}});
  expect(byDoc.has(matching.entries[0].docId)).toBe(false);
  expect(warn).toHaveBeenCalledOnce();
  matching.dispose();
  expect(byId.get(pulse.contentId)).toBe(byDoc.get(doc));
});
it.each([true,false])("resolves exact external IDs independent of registration order (overlay first: %s)",async first=>{
  const contentId="original--unique",row={contentId,type:"gear",name:"Original"};
  game.modules.set("original",{active:true});
  const base=()=>install("original",[row]),replace=()=>install("priority",[{...row,name:"Alternate"}],{priority:7});
  if (!first) base();
  const higher=replace();
  if (first) base();
  const names=async()=> (await searchCatalog("",{type:"gear",source:"pack"})).map(e=>e.name);
  expect(await names()).toEqual(["Alternate"]);
  policy.disabledPacks=["priority"];
  expect(await names()).toEqual(["Original"]);
  policy.disabledPacks=[];higher.dispose();
  expect(await names()).toEqual(["Original"]);
});
it("P16BR1 rejects a namesake manual spell replacing core magic without the canonical ID",()=>{
  const fire=byId.get("fireball");
  expect(()=>install("alias",[{slug:"fireball",type:"spell",name:"  FIREBALL ",bindings:[{book:"wizard",level:1}]}],
    {priority:10,replacesPacks:[corePack]})).toThrow();
  expect(byId.has("alias--fireball")).toBe(false);
  expect(listed(`${scope}.spells`,fire.docId)).toBe(true);
});
it("P16BR2 a same-ID core overlay cannot be hidden through a second named replacement",async()=>{
  const fire=byId.get("fireball");
  install("overlay",[{type:"spell",name:"Fireball",contentId:fire.id,
    bindings:fire.bindings.map(({book,level})=>({book,level}))}],{priority:4,replacesPacks:[corePack]});
  install("alias",[{type:"spell",slug:"fireball",name:"Fireball",bindings:[{book:"wizard",level:1}]}],
    {priority:8,replacesPacks:["overlay"]});
  expect(await searchCatalog("Fireball",{source:"pack",book:"sorcerer",level:3})).toMatchObject([
    {sourcePack:"overlay",contentId:"fireball",tier:"L1",bindings:[{level:3,rank:8}]}]);
  expect(await search("Fireball","sorcerer",3,true)).toMatchObject([{rank:8}]);
  expect(offer("scroll:wizard:fireball",game.user,decision())?.circle).toBe(3);
});
it("R2-L1 uses ranked core circles for a display overlay whose bindings omit rank",async()=>{
  const replacements=["invisibility","resist-energy"].map(contentId=>{
    const base=byId.get(contentId);
    return {contentId,type:"spell",name:base.name,bindings:base.bindings.map(({book,level})=>({book,level}))};
  });
  install("alt",replacements,{priority:4,replacesPacks:[corePack]});
  const hits=await search("",undefined,undefined,true);
  expect(hits.map(r=>[r.contentId,r.rank])).toEqual([["resist-energy",6],["invisibility",6]]);
});
it("P16BR1 preserves core rules, ranks and automation on same-ID spell overlays",async()=>{
  const base=byId.get("fireball");
  const {entries}=install("alt",[{contentId:base.id,type:"spell",name:"Fireball",
    bindings:base.bindings.map(({book,level})=>({book,level}))}],{priority:4,replacesPacks:[corePack]});
  const other=byDoc.get(entries[0].docId);
  expect(other.rule).toEqual(base.rule);
  expect(other.bindings).toEqual(base.bindings);
  expect(await searchCatalog("Fireball",{book:"sorcerer",source:"pack"})).toMatchObject([
    {tier:base.tier,bindings:[{level:3,rank:8}],sourcePack:"alt"}]);
  expect(await search("Fireball","sorcerer",3,true)).toMatchObject([{rank:8}]);
});
it("P16BR1 separates historical IDs from selectable spell and crafting candidates",()=>{
  const row={type:"spell",slug:"mist",name:"Mist",bindings:[{book:"sorcerer",level:1}]};
  install("base",[row]);const higher=install("other",[row],{priority:3,replacesPacks:["base"]});
  const ids=()=>liveSpells().filter(s=>s.name==="Mist").map(s=>s.id);
  expect(ids()).toEqual(["other--mist"]);
  expect(byId.get("base--mist").name).toBe("Mist");
  expect(offer("scroll:sorcerer:base--mist",game.user,decision())).toBeUndefined();
  higher.dispose();expect(ids()).toEqual(["base--mist"]);
});
it("P16BR1 rejects stale crafting selections while retaining the restricted GM spell list",()=>{
  const row={type:"spell",slug:"mist",name:"Mist",bindings:[{book:"sorcerer",level:1}]};
  install("base",[row]);
  const actor={name:"Tester",id:"hero",items:[],system:{battle:{level:4},spellSlots:{},wallet:{pp:100,gp:0,sp:0,cp:0}}};
  const design={name:"Scroll",start:1,reason:"GM",recipe:{...basic,kind:"scroll",book:"sorcerer",cl:4,spell:"base--mist",slot:"none",enhancement:0}};
  expect(schedule(actor,design,"test").job.recipe.spell).toBe("base--mist");
  const higher=install("other",[row],{priority:5,replacesPacks:["base"]});
  expect(()=>schedule(actor,design,"test")).toThrow("Blocked");
  higher.dispose();policy.disabledPacks=["base"];
  expect(liveSpells().some(s=>s.id==="base--mist")).toBe(false);
  expect(liveSpells({includeRestricted:true}).some(s=>s.id==="base--mist")).toBe(true);
});
it("P16BR1 resolves omitted sources by live policy, never relabels explicit historical sources",()=>{
  const id="base--mist",row={contentId:id,name:"Mist",type:"spell",bindings:[{book:"wizard",level:1}]};
  const base=install("base",[row]);
  const higher=install("other",[row],{priority:3,replacesPacks:["base"]});
  const refs=spellRefs({"wizard-1":{known:[id],prepared:[id]}});
  const alt={...emptyPolicy(),disabledPacks:["other"]};
  expect(sourceOf({contentId:id}).sourcePack).toBe("other");
  expect(decision(alt)({contentId:id}).sourcePack).toBe("base");
  policy.disabledPacks=["base"];
  expect(restricted(refs)).toEqual([]);
  base.dispose();
  expect(restricted(refs)).toEqual([]);
  expect(decision()({contentId:id,sourcePack:"base"})).toMatchObject({sourcePack:"base",missingSource:true});
  higher.dispose();
  expect(decision()({contentId:id,sourcePack:"other"})).toMatchObject({sourcePack:"other",missingSource:true});
});
it("P16BR1 falls back when a loaded replacement index loses its document",async()=>{
  const id="base--bag",row={contentId:id,name:"Bag",type:"gear"};
  install("base",[row]);const higher=install("other",[{...row,name:"New bag"}],{priority:3});
  higher.pack.indexed=true;
  expect(offer(id,game.user,decision()).name).toBe("New bag");
  higher.pack.index.clear();
  expect(offer(id,game.user,decision())?.name).toBe("Bag");
  expect((await searchCatalog("Bag",{source:"pack"})).map(r=>r.sourcePack)).toEqual(["base"]);
});
it.each([true,false])("P16BR1 loads the fallback pack when a replacement is missing on first quote, same ID=%s",async sameId=>{
  const id="base--bag",row={contentId:id,name:"Original",type:"gear"};
  const {pack}=install("base",[row]);
  const higher=install("other",[sameId?{...row,name:"New"}:{...row,contentId:"other--bag"}],
    {priority:4,replacesPacks:["base"]}).pack;
  for (const p of [pack,higher]) {
    p.indexed=false;
    const stored=p.index;
    p.index=new Map();
    p.getIndex=async()=>{
      p.indexed=true;
      if (p===pack)p.index=stored;
      return p.index.values();
    };
  }
  await loadGearIndexes(game.user,id);
  expect(offer(id,game.user,decision())?.name).toBe("Original");
});
it("P16BR1 regrants modeled movement and feat qualifications at the declared class rank",()=>{
  const classId="class-barbarian";
  install("paths",[{slug:"slow",name:"Slow",archetype:{classId,replaces:["fastMovement"]}},
    {slug:"gift",name:"Gift",classOption:{classId,pool:"power",levels:[1],grants:[
      {level:2,id:"fastMovement"},{level:2,id:"scribeScroll"}]}}]);
  const first=planLevel(hero,{...level,specializations:classEntries("barbarian",1).map(selection)});
  const second=planLevel(first,level);
  expect(derive(first).values.speed).toBe(30);
  expect(derive(second).values.speed).toBe(40);
  expect(facts(second,derive(second)).feats.has("scribeScroll")).toBe(true);
  const a={system:{build:second,spellSlots:{},wallet:{gp:0,pp:0,sp:0,cp:0},magic:{}},items:[]};
  expect(qualification(a,{recipe:{book:"wizard",spell:"shield"}}).feats).toContain("scribeScroll");
});
it("P16BR1 drops the fighter bonus slot for this and later levels, not general feats",()=>{
  const job="fighter";
  install("paths",[{slug:"alt",name:"Alternate",archetype:{classId:"class-fighter",replaces:["bonusFeat"]}}]);
  const specializations=classEntries(job,1).map(selection);
  expect(featSlots(hero,job,specializations)).toEqual({general:2,fighter:false});
  const next=planLevel(hero,{...level,job,die:10,specializations});
  expect(featSlots(next,job)).toEqual({general:0,fighter:false});
  expect(()=>planLevel(next,{...level,job,die:6,feats:["dodge"]})).toThrow("feats");
});
it("P16BR1 rejects a specialization granting itself",()=>{
  expect(()=>install("paths",[{slug:"alt",name:"Alt",classOption:{classId:"class-fighter",pool:"test",levels:[1],
    grants:[{level:1,id:"paths--alt"}]}}])).toThrow();
});
function wizardFields() {
  const changes=[],node=()=>({dataset:{},value:"",replaceChildren(...nodes){this.children=nodes;}});
  const label={append:el=>{el.parentElement=label;}};
  const bonus={name:"feat2",value:"dodge",parentElement:label,remove(){this.parentElement=null;}};
  const fields={"[data-fighter-feat]":{querySelector:s=>s==="select"?bonus:label},"[data-fighter-count]":node(),
    "[data-class-query]":node(),"[data-class-options]":node(),"[data-picked-options]":node(),
    "[data-class-prev]":node(),"[data-class-next]":node(),"[data-class-count]":node(),
    "[name=specializations]":{value:"",dispatchEvent:()=>changes.forEach(fn=>fn())}};
  const root={ownerDocument:{createElement:node},querySelector:s=>fields[s.replaceAll('"',"")],addEventListener:(_,fn)=>changes.push(fn)};
  return {root,fields,bonus,label};
}

it("P18A-R3 searches both displayed names during an upgrade and saves only the guarded owner selection",async()=>{
  const contentId="paths--path",classId="class-barbarian";
  const owner=install("paths",[{contentId,name:"Old path",classOption:{classId,pool:"way",levels:[2]},
    prerequisites:{level:2}}]);
  const original=classEntries("barbarian",2)[0];
  const display=install("display",[{contentId,name:"River Path",cn:label("河谷之路")}],{priority:5,replacesPacks:["paths"]});
  const read=()=>classEntries("barbarian",2)[0],view=read();
  expect(view.en).toEqual(label("River Path"));
  expect(view.cn).toEqual(label("河谷之路"));
  expect(Object.isFrozen(view)).toBe(true);
  expect(read()).toBe(view);
  expect(view.docId).toBe(owner.entries[0].docId);
  expect(view.prerequisites).toBe(original.prerequisites);
  expect(selection(view)).toEqual(selection(original));
  expect(currentEntry(view,decision())).toBe(true);
  const {fields,root}=wizardFields();
  const handlers={};
  vi.stubGlobal("Hooks",{on:(k,fn)=>{handlers[k]=fn;}});
  vi.stubGlobal("ui",{notifications:{warn:vi.fn()}});
  initGuards();
  const input=vi.fn().mockResolvedValueOnce({job:"barbarian"})
    .mockImplementationOnce(({render})=>{
      render(null,{element:root});
      const query=fields["[data-class-query]"],list=fields["[data-class-options]"];
      for (const term of ["river","河谷"]) {
        query.value=term;query.oninput();
        expect(list.children).toHaveLength(1);
        expect(list.children[0].textContent).toContain("River Path");
        expect(list.children[0].title).toContain("River Path summary");
      }
      list.children[0].onclick();
      return {die:7,specializations:fields["[name=specializations]"].value};
    });
  const initial={build:planLevel(hero,level),hp:{value:13,max:13},magic:{},spellSlots:{},wallet:{gp:0,sp:0,pp:0,cp:0}};
  const actor={id:"pc",uuid:"Actor.pc",name:"Hero",type:"character",isOwner:true,items:[],system:structuredClone(initial),
    getFlag:()=>undefined,toObject(){return {system:structuredClone(this.system)};}};
  game.actors.push(actor);
  const guard=steps=>handlers.preUpdateActor({...actor,toObject:()=>({system:initial})},
    {"system.build.steps":steps},{},game.user.id);
  actor.update=vi.fn(async patch=>{
    const steps=patch["system.build.steps"];
    expect(guard(steps)).toBeUndefined();
    actor.system.build.steps=steps;
    actor.system.hp.value=patch["system.hp.value"];
    actor.system.hp.max=derive(actor.system.build).values.hp;
    return actor;
  });
  vi.stubGlobal("foundry",{utils:{escapeHTML:s=>s,flattenObject:v=>v,
    expandObject:v=>({system:{build:{steps:v["system.build.steps"]}}}),
    mergeObject:(a,b)=>({system:{...a.system,build:{...a.system.build,...b.system.build}}})},
    applications:{api:{DialogV2:{input,confirm:async()=>true}}}});
  await wizard(actor);
  expect(actor.update).toHaveBeenCalledOnce();
  const saved=actor.system.build.steps;
  expect(saved[1].specializations).toEqual([selection(original)]);
  const forged=structuredClone(saved);
  forged[1].specializations[0].sourcePack="display";
  vi.spyOn(console,"warn").mockImplementation(()=>{});
  expect(guard(forged)).toBe(false);
  display.pack.visible=false;
  expect(read()).toBe(original);
  expect(currentEntry(view,decision())).toBe(false);
  display.pack.visible=true;
  expect(read()).toBe(view);
  display.dispose();
  expect(read()).toBe(original);
  expect(currentEntry(view,decision())).toBe(false);
  expect(guard(saved)).toBeUndefined();
});

it("P16BR1 counts filtered options and only removes a fighter bonus field after accepting the path",async()=>{
  const classId="class-fighter";
  install("paths",[{slug:"one",name:"First",archetype:{classId,replaces:["armorTraining"]}},
    {slug:"two",name:"Second",archetype:{classId,replaces:["armorTraining","bonusFeat"]}}]);
  const {fields,root,bonus,label}=wizardFields();
  const input=vi.fn().mockResolvedValueOnce({...hero.scores,name:"Test",race:"human",flexible:"str",job:"fighter"})
    .mockImplementationOnce(({render})=>{render(null,{element:root});return null;});
  vi.stubGlobal("foundry",{utils:{escapeHTML:s=>s},applications:{api:{DialogV2:{input}}}});
  vi.stubGlobal("ui",{notifications:{warn:vi.fn()}});
  await wizard();
  const query=fields["[data-class-query]"],list=fields["[data-class-options]"],picked=fields["[data-picked-options]"];
  expect(fields["[data-class-count]"].textContent).toContain("2 results");
  query.value="First";query.oninput();
  expect(fields["[data-class-count]"].textContent).toContain("1 results");
  list.children[0].onclick();query.value="";query.oninput();list.children[0].onclick();
  expect(bonus.parentElement).toBe(label);expect(bonus.value).toBe("dodge");
  picked.children[0].onclick();list.children[1].onclick();
  expect(bonus.parentElement).toBeNull();expect(fields["[data-fighter-count]"].textContent).toBe("0");
  picked.children[0].onclick();expect(bonus.parentElement).toBe(label);
});
it("P16BR1 isolates invalid panel callbacks and removes a disabled module from an open card",()=>{
  const hooks=new Map();
  vi.stubGlobal("Hooks",{on:(key,fn)=>hooks.set(key,fn)});
  vi.spyOn(console,"warn").mockImplementation(()=>{});
  initPanels();
  const moduleId="addon";
  game.modules.set(moduleId,{active:true});
  let mounted;
  const lines=[];
  const shadow={append:el=>lines.push(el.textContent),get childElementCount(){return lines.length;}};
  const root={isConnected:true,querySelector:()=>mounted,append:el=>{mounted=el;},
    ownerDocument:{createElement:()=>({dataset:{},attachShadow:({mode})=>mode==="closed"?shadow:null,remove:()=>{mounted=null;lines.length=0;}})}};
  const render=vi.fn(()=>({label:"Title",value:"Detail"}));
  const panel=(slug,fn)=>registerPanel({moduleId,id:`addon--${slug}`,render:fn});
  stops.push(panel("error",()=>{throw Error("no")}),panel("markup",()=>({label:"<img>",value:"ignored"})));
  const off=panel("safe",render);stops.push(off);
  const actor={type:"npc",visible:true,testUserPermission:()=>true,name:"Private"};
  const app={actor};
  hooks.get("renderCreatureSheet")(app,{querySelector:()=>root});
  expect(render.mock.calls[0][0]).toEqual({type:"npc",language:"en"});
  expect(Object.isFrozen(render.mock.calls[0][0])).toBe(true);
  expect(lines).toEqual(["Title: Detail"]);
  game.modules.get(moduleId).active=false;
  hooks.get("updateSetting")({key:"core.moduleConfiguration"});
  expect(mounted).toBeNull();
  game.modules.get(moduleId).active=true;
  hooks.get("updateSetting")({key:"core.moduleConfiguration"});
  expect(lines).toEqual(["Title: Detail"]);
  off();expect(mounted).toBeNull();
  hooks.get("closeApplicationV2")(app);
});
it("checks replacements, earned features, prerequisites and audit without reading any compendium documents",()=>{
  const a={classId:"class-barbarian",replaces:["rage","fastMovement"],grants:[{level:2,id:"paths--insight"}]};
  const {pack,dispose}=install("paths",[
    {slug:"first",name:"First",archetype:a},{slug:"other",name:"Other",archetype:a},
    {slug:"power",name:"Power",classOption:{classId:a.classId,pool:"ragePower",levels:[1,2]},prerequisites:{level:2}},
    {slug:"rival",name:"Rival",classOption:{classId:a.classId,pool:"ragePower",levels:[1]}}
  ]);
  const choices=()=>classEntries("barbarian",1);
  const [first,other,power,rival]=choices().map(selection);
  const editable=selection(choices()[0]);
  editable.archetype.replaces[0]="changed";
  expect(choices()[0].archetype.replaces[0]).toBe("rage");
  const choose=(...specializations)=>planLevel(hero,{...level,specializations});
  expect(()=>choose(first,other)).toThrow("conflict");
  expect(()=>choose(power,rival)).toThrow("conflict");
  const build=choose(first,power),d=derive(build),f=facts(build,d);
  expect(d.values.speed).toBe(30);expect(f.features.has("rage")).toBe(false);
  expect(d.features).not.toContain("paths--insight");
  expect(selections(build)).toContain(power.contentId);
  expect(requirement(power.contentId,f).missing).toHaveLength(1);
  const items=[{id:"c",type:"class",system:{contentId:a.classId},getFlag:()=>undefined}];
  const actor={uuid:"Actor.A",id:"A",type:"character",isOwner:true,items,getFlag:()=>undefined,
    toObject:()=>({system:{spellSlots:{}}}),system:{build,hp:{value:10,max:10},wallet:{cp:0,sp:0,gp:0,pp:0},
      magic:{},spellSlots:{},extensions:{pools:{}},house:{entries:[]}}};
  game.actors.push(actor);
  expect(classPools(actor,d)).toEqual([]);
  expect(audit(actor).rows.some(i=>i.code==="missing" && i.target===power.contentId)).toBe(true);
  expect(derive(planLevel(build,level)).features).toContain("paths--insight");
  policy.bans=[{kind:"content",id:power.contentId,reason:"Review"}];
  expect(choices().some(r=>r.contentId===power.contentId)).toBe(false);
  expect(pack.getIndex).not.toHaveBeenCalled();expect(pack.getDocument).not.toHaveBeenCalled();
  dispose();expect(choices()).toEqual([]);
  expect(derive(build).values.speed).toBe(30);
});
it("does not let an extension claim an existing druid variant's replacement",()=>{
  install("paths",[{slug:"oak",name:"Oak",archetype:{classId:"class-druid",replaces:["natureSense"]}}]);
  const step={...level,job:"druid",die:8,choice:"animal",variants:["menhir"],specializations:classEntries("druid",1).map(selection)};
  expect(()=>planLevel(hero,step)).toThrow("conflict");
});
it("returns only local art from current providers without exposing documents or touching the supplied query",()=>{
  const moduleId="maps";game.modules.set(moduleId,{active:true});
  const provider=(slug,priority,lookup)=>{const off=api.registerArtMap({moduleId,id:`maps--${slug}`,priority,lookup});stops.push(off);return off;};
  vi.spyOn(console,"warn").mockImplementation(()=>{});
  const lookup=vi.fn(q=>({portrait:`modules/maps/${q.name}.png`}));
  const off=provider("one",1,lookup);
  provider("bad",9,()=>({token:"https://invalid.test/x.png"}));
  provider("parent",7,()=>({portrait:"modules/maps/../x.png"}));
  provider("throw",6,()=>{throw Error("isolated")});
  const q={name:"Moth"},result=api.lookupArt(q);
  expect(result).toEqual({portrait:"modules/maps/moth.png"});
  expect(Object.isFrozen(result)).toBe(true);expect(Object.isFrozen(lookup.mock.calls[0][0])).toBe(true);
  expect(q.name).toBe("Moth");off();expect(api.lookupArt(q)).toBeNull();
  expect(()=>api.lookupArt({...q,actor:{}})).toThrow();
});
