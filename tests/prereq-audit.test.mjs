import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { catalog } from "../src/content/catalog";
import { advance, derive, planLevel } from "../src/character/rules";
import { revert, wizard } from "../src/character/wizard";
import { protectedPath } from "../src/character/actor";
import { emptyPolicy } from "../src/governance/policy";
import { initGuards } from "../src/governance/guards";
import { emptyDefense } from "../src/defense/model";
import { prerequisites, validateDependencies } from "../src/prereq/schema";
import { evaluate, facts } from "../src/prereq/check";
import { chain, context, requirement } from "../src/prereq/context";
import { admit, guardAddition } from "../src/prereq/admission";
import { audit, canAudit, markFinding, party } from "../src/prereq/audit";
import { auditButton } from "../src/prereq/panel";
import { readReceipt } from "../src/prereq/records";
import { filterChoices } from "../src/prereq/selector";
import { turnWrite } from "../src/lab/turn";
import * as economy from "../src/economy/ledger";

const ledger={value:null};
// Install the two test ports after the ledger → load visibility → prerequisites cycle has initialized.
beforeEach(()=>{
  vi.spyOn(economy,"ensureSettled").mockResolvedValue(undefined);
  vi.spyOn(economy,"auditRecord").mockImplementation(async value=>{
    if(value!==undefined) ledger.value=value;
    return ledger.value;
  });
});
afterEach(()=>{ledger.value=null;vi.unstubAllGlobals();vi.restoreAllMocks();});
const step=(job="fighter")=>({job,die:10,ranks:{},choice:"",variants:[],feats:[]});
const build=(n=4,job="fighter")=>({version:1,race:"human",flexible:"wis",
  scores:{str:12,dex:13,con:12,int:13,wis:12,cha:12},steps:Array.from({length:n},()=>step(job))});
function fixture(b=build()){
  const gm={isGM:true,id:"gm",active:true},player={id:"pc",isGM:false,active:true},items=new Map();
  items[Symbol.iterator]=items.values;
  const flags={},policy=emptyPolicy(),values={labGM:"gm",governance:policy,house:{entries:[]},prerequisiteMode:"soft"};
  const system={build:b,wallet:{pp:0,gp:0,sp:0,cp:0},house:{entries:[]},hp:{value:8,max:10},
    extensions:{pools:{}},magic:{},spellSlots:{}};
  const actor={id:"subject",uuid:"Actor.subject",name:"Test",type:"character",hasPlayerOwner:true,visible:true,
    prototypeToken:{hidden:false},isOwner:true,testUserPermission:()=>true,system,items,
    getFlag:(_,k)=>flags[k],toObject:()=>({system:structuredClone(system)}),
    update:vi.fn(async patch=>{
      for(const [key,value] of Object.entries(patch)){
        const [,,kind,hash]=key.split(".");
        if (key==="system.build.steps") system.build.steps=value;
        else if (key==="system.hp.value") system.hp.value=value;
        else if (kind==="==prereqApproval") flags.prereqApproval=structuredClone(value);
        else if (kind==="-=prereqApproval") delete flags.prereqApproval;
        else if (hash?.startsWith("-=")) delete flags[kind][hash.slice(2)];
        else if (hash) (flags[kind]??={})[hash]=value;
      }
      return actor;
    })};
  const actors=new Map([[actor.id,actor]]);actors[Symbol.iterator]=actors.values;
  vi.stubGlobal("game",{user:gm,users:new Map([["gm",gm],["pc",player]]),socket:{connected:true},actors,scenes:[],
    combats:[],packs:new Map(),settings:{settings:new Map([["pf1-reborn.governance",{}]]),get:(_,k)=>values[k]},
    i18n:{lang:"en",localize:k=>k}});
  vi.stubGlobal("ui",{notifications:{warn:vi.fn(),error:vi.fn()}});
  const input=vi.fn(async()=>({reason:"PRIVATE-REASON"}));
  vi.stubGlobal("foundry",{utils:{escapeHTML:s=>s},applications:{api:{DialogV2:{input}}}});
  function add(contentId,type="feat",fields={}){
    const id=`i${items.size}`;
    const item={id,name:contentId,type,parent:actor,visible:true,testUserPermission:()=>true,getFlag:()=>undefined,
      system:{contentId,enabled:true,quantity:1,kind:"gear",weight:0,carried:true,equipped:true,...fields}};
    items.set(id,item);return item;
  }
  return {actor,flags,values,add,gm,player,policy,input};
}
it("separates an injured actor's temporary prerequisite warning from an illegal base build",()=>{
  const {actor,add}=fixture();add("powerAttack");
  actor.system.build.scores.str=14;
  actor.system.abilityDamage={str:2};
  const findings=()=>audit(actor).rows.filter(r=>r.target==="powerAttack");
  expect(findings()).toMatchObject([{severity:"yellow",code:"injured"}]);
  actor.system.build.scores.str=12;
  expect(findings()).toMatchObject([{severity:"red",code:"missing"}]);
});
it("validates all 176 CRB declarations and rejects dangling, wrong-type and alternative-cycle edges",()=>{
  const feats=catalog.filter(x=>x.type==="feat");
  expect(feats).toHaveLength(176);
  for(const feat of feats) expect(prerequisites.safeParse(feat.prerequisites).success).toBe(true);
  validateDependencies(catalog);
  for(const target of ["bogus","class-bard","springAttack","dodge"]){
    const copy=catalog.map(e=>e.key==="dodge"?{...e,prerequisites:{feats:{anyOf:[target]}}}:e);
    expect(()=>validateDependencies(copy)).toThrow();
  }
  for(const p of [{bab:0},{abilities:{luck:1}},{classLevel:{rogue:21}},{skillRank:{foo:1}},
    {features:["unlisted"]},{manualNote:"<b>demo</b>"},{script:"no"},{feats:{anyOf:[]}}])
    expect(prerequisites.safeParse(p).success).toBe(false);
});
it("evaluates linked feats, projected same-level grants, skill ranks, alternatives and class features",()=>{
  const {actor,add}=fixture();
  const ids=id=>chain(id,context(actor)).map(x=>x.id);
  expect(ids("springAttack")).toEqual(["dodge","mobility","springAttack"]);
  expect(ids("greatCleave")).toEqual(["powerAttack","cleave","greatCleave"]);
  expect(requirement("greatCleave",context(actor)).missing.join(" ")).toContain("STR 13");
  add("dodge");add("mobility");
  expect(requirement("springAttack",context(actor)).missing).toEqual([]);
  actor.system.build.steps.pop();
  expect(requirement("springAttack",context(actor)).missing).toEqual(["BAB 4 (now 3)"]);
  add("combatExpertise");
  for(const id of ["improvedTrip","improvedDisarm"]) expect(requirement(id,context(actor)).missing).toEqual([]);
  actor.system.build.scores.int=12;
  expect(requirement("improvedTrip",context(actor)).missing[0]).toContain("INT 13");
  expect(requirement("mountedCombat",context(actor)).missing).toHaveLength(1);
  actor.system.build.steps[0].ranks.ride=1;
  expect(requirement("mountedCombat",context(actor)).missing).toEqual([]);
  const b=build(8,"wizard"),f=facts(b,derive(b),["throwAnything"]);
  expect(requirement("improvisedWeaponMastery",f).missing).toEqual(["BAB 8 (now 4)"]);
  expect(evaluate({casterLevel:9,level:9,classLevel:{fighter:1},race:["elf"],features:["wildShape"]},f).missing).toHaveLength(5);
  const start=build(0);start.scores.str=13;
  expect(advance(start,{...step(),feats:["greatFortitude","cleave","powerAttack"]}).steps).toHaveLength(1);
  expect(()=>planLevel(start,{...step(),feats:["greatFortitude","leadership","toughness"]})).toThrow("feats");
});
it("warns in soft mode, rejects stale or unauthorized strict permits and never passes a private reason to a document",async()=>{
  const {actor,values,player,input}=fixture();
  const ids=["powerAttack"],f=context(actor),add=vi.fn(async()=>{});
  await admit(actor,ids,f,add);
  expect(add).toHaveBeenCalledOnce();expect(ui.notifications.warn).toHaveBeenCalled();
  values.prerequisiteMode="strict";
  const item={updateSource:vi.fn()};
  const guard=options=>guardAddition(actor,item,{},true,ids,options,game.user.id);
  expect(guard({})).toBe(false);
  let saved;
  await admit(actor,ids,f,async options=>{
    saved=options;
    expect(guard(options)).toBeUndefined();
    expect(JSON.stringify(options)).not.toContain("PRIVATE-REASON");
  });
  expect(item.updateSource).toHaveBeenCalledOnce();
  expect(JSON.stringify(item.updateSource.mock.calls)).not.toContain("PRIVATE-REASON");
  expect(guard(saved)).toBe(false);
  expect(ledger.value).toContain("PRIVATE-REASON");
  expect(input).toHaveBeenCalledOnce();
  game.user=player;
  await expect(admit(actor,ids,f,add)).rejects.toThrow();
  expect(add).toHaveBeenCalledOnce();
});
it("reports raw overspending, suppressed equipment, bans, source loss, manual checks and overload",()=>{
  const {actor,policy,add}=fixture(build(2,"wizard"));
  actor.system.build.steps[0].ranks={ride:12,stealth:9};
  const row={prepared:["shield","shield","shield","shield"],spent:[],known:["shield"],capacity:1};
  actor.system.spellSlots={"wizard-1":{...row,prepared:["shield"]}};
  actor.toObject=()=>({system:{...actor.system,spellSlots:{"wizard-1":row}}});
  policy.bans.push({kind:"content",id:"weaponFocus",reason:"Not here"});
  policy.disabledBooks.push("apg");
  add("weaponFocus");add("trait-reactionary","trait");add("absent--entry");
  add("magic-belt-of-giant-strength-4","gear",{weight:990});
  add("magic-belt-of-giant-strength-4","gear");
  add("greatCleave");
  const result=audit(actor);
  expect(result.rows.filter(r=>r.code==="disabled")).toHaveLength(2);
  for(const code of ["slot","overprepared","overloaded","rank","excess","missing","manual","missingPack","free"])
    expect(result.rows.some(r=>r.code===code),code).toBe(true);
  expect(result.green).toEqual(["exceptions"]);
});
it("includes the combat trick slot in the rogue's total feat allowance",()=>{
  const {actor}=fixture(build(2,"rogue"));
  actor.system.build.steps[0].feats=["ironWill","toughness"];
  actor.system.build.steps[1].choice="combatTrick";
  actor.system.build.steps[1].feats=["dodge"];
  expect(audit(actor).rows.some(r=>r.category==="featCount")).toBe(false);
});
it("checks raw specialty investments once and never counts spontaneous capacity as unprepared",()=>{
  const {actor,add}=fixture(build(3,"sorcerer"));
  add("skill-perform-dance","skill",{rank:7,branch:"Stage"});
  add("skill-perform-dance","skill",{rank:7,branch:"Stage"});
  actor.system.spellSlots={"sorcerer-1":{capacity:4,prepared:[],spent:[]}};
  const rows=audit(actor).rows;
  expect(rows.filter(r=>r.code==="rank")).toHaveLength(1);
  expect(rows.some(r=>r.code==="free")).toBe(false);
  expect(rows.some(r=>r.code==="unused")).toBe(true);
});
it("allows visible owners only; private sources, reasons and GM controls never enter player results",async()=>{
  const {actor,player,add}=fixture();
  actor.system.rulings={reason:"PRIVATE-REASON",gm:"Only GM",values:{}};
  add("hidden--entry").visible=false;
  game.user=player;
  const result=audit(actor);
  expect(result.rows.some(r=>r.code==="override")).toBe(true);
  expect(JSON.stringify(result)).not.toMatch(/PRIVATE-REASON|Only GM|hidden--entry/);
  expect(()=>party()).toThrow();
  await expect(markFinding(actor,result.rows[0],"waive","no")).rejects.toThrow();
  game.scenes=[{tokens:[{actorId:actor.id,hidden:true}]}];
  expect(canAudit(actor)).toBe(false);game.scenes=[];
  actor.isOwner=false;expect(()=>audit(actor)).toThrow();actor.isOwner=true;
  actor.system.secret=true;expect(()=>audit(actor)).toThrow();actor.system.secret=false;
  actor.testUserPermission=()=>false;expect(()=>audit(actor)).toThrow();
  expect(protectedPath("flags.pf1-reborn.auditMarks.id")).toBe(true);
});
it("persists only opaque decisions; rescans before writing and distinguishes reversal from new evidence",async()=>{
  const {actor,add,player}=fixture();
  add("powerAttack");
  const issue=()=>audit(actor).rows.find(r=>r.code==="missing");
  const original=issue();
  await expect(markFinding(actor,original,"waive"," ")).rejects.toThrow();
  await markFinding(actor,original,"waive","PRIVATE-REASON");
  const ref=issue().ref;
  expect((await readReceipt(ref,actor.uuid)).reason).toBe("PRIVATE-REASON");
  expect(audit(actor).red).toBe(0);
  expect(ledger.value).toContain("PRIVATE-REASON");
  expect(JSON.stringify(actor.update.mock.calls)).not.toContain("PRIVATE-REASON");
  await expect(markFinding(actor,original,"review","old")).rejects.toThrow();
  expect(party()).toHaveLength(1);
  await markFinding(actor,issue(),"revoke","reopen");
  expect(audit(actor).red).toBe(1);
  await markFinding(actor,issue(),"review","read");
  game.user=player;expect(audit(actor)).toMatchObject({waived:0,reviewed:1,red:1});
  await expect(readReceipt(ref,actor.uuid)).rejects.toThrow();
  actor.system.build.scores.str=11;
  expect(audit(actor).red).toBe(1);
});
it("keeps pre-drain INT and favored ranks, and audits enabled feats and spontaneous spells separately",()=>{
  const {actor,add}=fixture(build(1,"sorcerer"));
  const step=actor.system.build.steps[0];
  step.fcb="skill";step.ranks={a:1,b:1,c:1,d:1,e:1};
  actor.system.abilityDrain={int:4};
  step.feats=["ironWill","dodge"];
  const extra=add("improvedInitiative","feat",{enabled:false});
  const codes=()=>audit(actor).rows.map(r=>r.code);
  expect(codes()).not.toContain("excess");
  expect(codes()).not.toContain("excessFeats");
  extra.system.enabled=true;
  actor.system.spellSlots["sorcerer-1"]={known:["a","b","c"]};
  expect(codes()).toEqual(expect.arrayContaining(["excessFeats","excessKnown"]));
  expect(codes()).not.toContain("free");
});
it("does not inspect requirements or fetch the ledger while installing a sheet button",()=>{
  const {actor}=fixture();
  const head={querySelector:()=>null,append:vi.fn(el=>head.lastElementChild=el),
    ownerDocument:{createElement:()=>({dataset:{},addEventListener:vi.fn()})}};
  Object.defineProperty(actor,"system",{get(){throw Error("hot path inspected actor");}});
  auditButton(actor,{querySelector:()=>head});
  expect(head.append).toHaveBeenCalledOnce();
  expect(ledger.value).toBeNull();
});

it("keeps reviews stable across stock changes but reopens them on new governance approvals",async()=>{
  const {actor,add,gm,player,flags}=fixture();
  actor.system.rulings={values:{ac:15},reason:"PRIVATE-REASON",gm:gm.id};
  const row=()=>audit(actor).rows.find(r=>r.code==="override");
  await markFinding(actor,row(),"review","Initial");
  add("gear-backpack","gear");
  add("gear-leather","gear").visible=false;
  expect(row().mark).toBe("review");
  game.user=player;
  expect(row().mark).toBe("review");
  flags.governanceApproval=[{reason:"PRIVATE-POLICY",gm:gm.id,at:2}];
  expect(row().mark).toBeUndefined();
  expect(JSON.stringify(row())).not.toContain("PRIVATE");
});

function hooks() {
  const handlers={};
  vi.stubGlobal("Hooks",{on:(key,fn)=>{handlers[key]=fn;}});
  const object=v=>v!==null && typeof v==="object" && !Array.isArray(v);
  function expandObject(data) {
    const out={};
    for (const [path,value] of Object.entries(data)) {
      const keys=path.split("."),last=keys.pop();
      const target=keys.reduce((o,k)=>o[k]??={},out);
      target[last]=Array.isArray(value)?value.map(row=>object(row)?expandObject(row):row):
        object(value)?expandObject(value):value;
    }
    return out;
  }
  function flattenObject(data,prefix="",out={}) {
    for (const [k,v] of Object.entries(data)) {
      if (object(v) && Object.keys(v).length) flattenObject(v,`${prefix}${k}.`,out);
      else out[prefix+k]=v;
    }
    return out;
  }
  function mergeObject(base,patch,options) {
    const result=structuredClone(base);
    for (const [key,v] of Object.entries(patch)) {
      if (options.applyOperators && key.startsWith("-=")) delete result[key.slice(2)];
      else if (Array.isArray(v)) result[key.replace(/^==/,"")]=v.map(row=>object(row)?mergeObject({},row,options):row);
      else if (options.applyOperators && key.startsWith("==")) result[key.slice(2)]=structuredClone(v);
      else result[key]=object(v)?mergeObject(result[key]??{},v,options):structuredClone(v);
    }
    return result;
  }
  Object.assign(foundry.utils,{flattenObject,expandObject,mergeObject,setProperty:vi.fn()});
  initGuards();
  return handlers;
}
it.each(["relink","relink-operator","delete-array","delete-delta","replace-delta","delta-doc","delta-replace",
  "token-null","token-replace-null","doc-null","doc-replace-null"])(
  "checks the actual inherited defense after a synthetic %s",route=>{
    const {gm,actor,player}=fixture(),h=hooks();
    vi.stubGlobal("CONST",{USER_ROLES:{GAMEMASTER:4}});
    vi.spyOn(console,"warn").mockImplementation(()=>{});
    const delta={system:{defenseArray:{...emptyDefense,conceal:route.endsWith("-null")?0:50}}};
    actor.system.defenseArray={...emptyDefense,conceal:20};
    const synthetic={toObject:()=>({...actor.toObject(),system:{...actor.system,...delta.system}})};
    const t={actorId:actor.id,actorLink:false,actor:synthetic,baseActor:actor,toObject:()=>({delta})};
    const doc={syntheticActor:synthetic,parent:t,toObject:()=>structuredClone(delta)};
    const run=()=>{
      const uid=game.user.id;
      if(route==="doc-null" || route==="doc-replace-null")
        return h.preUpdateActorDelta(doc,route==="doc-null"?{system:null}:{"==system":null},{},uid);
      if (route==="delta-doc" || route==="delta-replace") return h.preUpdateActorDelta(doc,
        route==="delta-doc"?{"system.-=defenseArray":null}:{"==system":{}},{},uid);
      const patch={relink:{actorLink:true},"relink-operator":{"==actorLink":true},
        "token-null":{"delta.system":null},"token-replace-null":{"==delta":{system:null}},
        "delete-array":{"delta.system.-=defenseArray":null},"delete-delta":{"-=delta":null},"replace-delta":{"==delta":{}}}[route];
      return h.preUpdateToken(t,patch,{},uid);
    };
    game.user=player;expect(run()).toBe(false);
    game.user=gm;gm.role=3;expect(run()).toBe(false);
    expect(h.preUpdateActorDelta(doc,{"system.hp.value":8},{},gm.id)).toBeUndefined();
    gm.role=4;expect(run()).toBeUndefined();
  });
it.each(["actor","delta","token"])("checks nonempty whole-system changes before flattening away operators on %s",route=>{
  const {actor,gm,player}=fixture(),h=hooks();
  vi.stubGlobal("CONST",{USER_ROLES:{GAMEMASTER:4}});
  vi.spyOn(console,"warn").mockImplementation(()=>{});
  const delta={system:{defenseArray:{...emptyDefense,conceal:50}}};
  const synthetic={toObject:()=>({system:{...actor.system,...delta.system}})};
  const t={actorId:actor.id,actorLink:false,baseActor:actor,actor:synthetic,toObject:()=>({delta})};
  const doc={parent:t,syntheticActor:synthetic,toObject:()=>delta};
  const apply=patch=>{
    const id=game.user.id;
    if(route==="actor")return h.preUpdateActor(synthetic,patch,{},id);
    if(route==="delta")return h.preUpdateActorDelta(doc,patch,{},id);
    return h.preUpdateToken(t,Object.fromEntries(Object.entries(patch).map(([k,v])=>[`delta.${k}`,v])),{},id);
  };
  for(const patch of [{"==system":{hp:{value:8}}},{"==system.hp.value":8},{"-=system":{hp:1}}]){
    game.user=player;expect(apply(patch)).toBe(false);
    game.user=gm;gm.role=3;expect(apply(patch)).toBe(false);
    gm.role=4;expect(apply(patch)).toBeUndefined();
  }
  expect(apply({"system.defenseArray":null})).toBe(false);
  expect(apply({"system.hp.value":8})).toBeUndefined();
});
it.each(["createActor","actor","createToken","token","delta"])("validates embedded item details on %s",route=>{
  const {actor,gm,player}=fixture(),h=hooks();
  vi.stubGlobal("CONST",{USER_ROLES:{GAMEMASTER:4}});
  vi.spyOn(console,"warn").mockImplementation(()=>{});
  const run=details=>{
    const id=game.user.id,patch={items:[{_id:"new",type:"feat",system:{details}}]};
    const t={actorId:actor.id,actorLink:false,actor,baseActor:actor,toObject:()=>({delta:route==="createToken"?patch:{}})};
    if (route==="createActor") return h.preCreateActor({type:"character",toObject:()=>patch},patch,{},id);
    if (route==="actor") return h.preUpdateActor(actor,patch,{},id);
    if (route==="createToken") return h.preCreateToken(t,{delta:patch},{},id);
    if (route==="token") return h.preUpdateToken(t,{delta:patch},{},id);
    return h.preUpdateActorDelta({parent:t,syntheticActor:actor,toObject:()=>({})},patch,{},id);
  };
  const valid={category:"feat",changes:[{kind:"adjust",target:"ac",type:"dodge",formula:"2",when:"always",reason:"Training"}]};
  game.user=player;expect(run(valid)).toBe(false);
  game.user=gm;gm.role=3;expect(run(valid)).toBe(false);
  gm.role=4;
  expect(run({category:"weapon"})).toBe(false);
  expect(run({...valid,script:"invalid"})).toBe(false);
  expect(run(valid)).toBeUndefined();
});
it("keeps hazard configuration sealed across secret, ownership and whole-system edits",()=>{
  const {gm,player}=fixture(),h=hooks();
  vi.stubGlobal("CONST",{USER_ROLES:{GAMEMASTER:4}});
  vi.spyOn(console,"warn").mockImplementation(()=>{});
  gm.role=4;player.role=1;
  const a={type:"hazard",toObject:()=>({system:{secret:true,hazard:null,hazardKey:"a".repeat(32)},ownership:{default:0}})};
  for(const patch of [{"system.secret":false},{"ownership.default":2},{[`ownership.${player.id}`]:3},
    {"==ownership":{default:1}},{"==system":{secret:true}},{"system.hazard":{dc:47}}])
    expect(h.preUpdateActor(a,patch,{},gm.id)).toBe(false);
  expect(h.preUpdateActor(a,{name:"Changed"},{},gm.id)).toBeUndefined();
  gm.role=3;
  expect(h.preUpdateActor(a,{name:"Changed"},{},gm.id)).toBe(false);
});
it.each(["hazard","loot"])("P16R1 guards %s on token creation, delta edits and dormant overrides",type=>{
  const {actor,gm}=fixture(),h=hooks();
  vi.stubGlobal("CONST",{USER_ROLES:{GAMEMASTER:4}});gm.role=3;
  vi.spyOn(console,"warn").mockImplementation(()=>{});
  actor.type=type;
  const hazard=type==="hazard";
  actor.system=hazard?{secret:true,hazard:null,hazardKey:"a".repeat(32)}:{venue:"loot"};
  actor.toObject=()=>({system:actor.system,ownership:{default:0}});
  const system=hazard?{secret:false,hazard:{dc:72}}:{venue:"market"};
  const t={actorId:actor.id,actorLink:false,hidden:hazard,baseActor:actor,actor,toObject:()=>({delta:{system},hidden:hazard})};
  expect(h.preCreateToken(t,{}, {},gm.id)).toBe(false);
  t.toObject=()=>({delta:{},hidden:hazard});
  expect(h.preUpdateToken(t,{delta:{system}},{},gm.id)).toBe(false);
  expect(h.preUpdateActorDelta({parent:t,syntheticActor:actor,toObject:()=>({})},{system},{},gm.id)).toBe(false);
  t.actorLink=true;
  expect(h.preUpdateToken(t,{delta:{system}},{},gm.id)).toBe(false);
  if (hazard) {
    expect(h.preUpdateToken(t,{hidden:false},{},gm.id)).toBe(false);
    gm.role=4;
    expect(h.preCreateToken(t,{hidden:true},{},gm.id)).toBeUndefined();
    t.hidden=false;t.toObject=()=>({delta:{},hidden:t.hidden});
    t.updateSource=patch=>Object.assign(t,patch);
    expect(h.preCreateToken(t,{}, {},gm.id)).toBeUndefined();
    expect(t.hidden).toBe(true);
  }
});
it.each([{"flags.pf1-reborn":null},{flags:{"pf1-reborn":null}},{flags:null},{"-=flags":null},{"==flags":{}}])(
  "P16R2 protects both form receipt owners from assistant flag reset %#",patch=>{
    const {actor,gm}=fixture(),h=hooks();
    vi.stubGlobal("CONST",{USER_ROLES:{GAMEMASTER:4}});gm.role=3;
    vi.spyOn(console,"warn").mockImplementation(()=>{});
    const t={actorId:actor.id,actor,actorLink:true,toObject:()=>({flags:{"pf1-reborn":{polymorph:{}}},delta:null})};
    actor.toObject=()=>({flags:{"pf1-reborn":{formBackup:{}}},system:actor.system});
    expect([h.preUpdateToken(t,patch,{},gm.id),h.preUpdateActor(actor,patch,{},gm.id)]).toEqual([false,false]);
    actor.toObject=()=>({flags:{},system:{}});
    t.toObject=()=>({flags:{},delta:null});
    expect(h.preCreateActor(actor,{flags:{}},{},gm.id)).toBeUndefined();
    expect(h.preCreateToken(t,{flags:{}},{},gm.id)).toBeUndefined();
  });
it("P16R2 only accepts sealed hazard ownership and empty token deltas, including dormant ones",()=>{
  const {actor,gm,player}=fixture(),h=hooks();
  vi.stubGlobal("CONST",{USER_ROLES:{GAMEMASTER:4}});gm.role=4;
  vi.spyOn(console,"warn").mockImplementation(()=>{});
  actor.type="hazard";actor.system={secret:true,hazard:null,hazardKey:"z".repeat(32)};
  const ownership={default:0,[gm.id]:3};
  actor.toObject=()=>({system:actor.system,ownership});
  const empty={_id:"token",system:null,name:null,img:null,flags:{},items:[],effects:[]};
  const t={actorId:actor.id,actorLink:false,actor,baseActor:actor,hidden:true,toObject:()=>({hidden:true,delta:empty})};
  const d={parent:t,syntheticActor:actor,toObject:()=>empty};
  expect(h.preCreateToken(t,{}, {},gm.id)).toBeUndefined();
  expect(h.preUpdateToken(t,{x:50},{},gm.id)).toBeUndefined();
  for (const delta of [{ownership:{default:2}},{ownership:{[player.id]:3}},{system:{hp:{value:3}}},
    {name:"Other"},{items:[{_id:"i",system:{}}]},{flags:{extra:{a:1}}}]) {
    expect(h.preUpdateToken(t,{delta},{},gm.id)).toBe(false);
    expect(h.preUpdateActorDelta(d,delta,{},gm.id)).toBe(false);
    expect(h.preCreateToken({...t,actorLink:true,toObject:()=>({hidden:true,delta})},{}, {},gm.id)).toBe(false);
  }
  ownership[player.id]=2;
  expect(h.preCreateToken(t,{}, {},gm.id)).toBe(false);
});
it("P16R1 protects form receipts on entire flag replacement and on prototypes",()=>{
  const {actor,gm}=fixture(),h=hooks();
  vi.stubGlobal("CONST",{USER_ROLES:{GAMEMASTER:4}});gm.role=3;
  vi.spyOn(console,"warn").mockImplementation(()=>{});
  const flags={"pf1-reborn":{bodyReceipt:{token:"private"}}};
  const t={actorId:actor.id,actor,actorLink:true,toObject:()=>({flags,delta:null})};
  expect(h.preCreateToken(t,{}, {},gm.id)).toBe(false);
  for(const snapshot of [{flags},{prototypeToken:{flags}}])
    expect(h.preCreateActor({...actor,toObject:()=>snapshot},{}, {},gm.id)).toBe(false);
  for(const patch of [{"-=flags":null},{"==flags":{other:{x:1}}},{"flags.-=pf1-reborn":null},{"flags.==pf1-reborn":{other:true}}])
    expect(h.preUpdateToken(t,patch,{},gm.id)).toBe(false);
  for (const path of ["prototypeToken.flags.pf1-reborn.bodyReceipt.token","prototypeToken.flags.==pf1-reborn.polymorph",
    "prototypeToken.==flags.other","==prototypeToken.flags.pf1-reborn.formPending","prototypeToken.flags.-=pf1-reborn"])
    expect(protectedPath(path)).toBe(true);
  expect(protectedPath("prototypeToken.texture.src")).toBe(false);
});
it("P16R1 requires matching author, local artwork and an independent master",()=>{
  const {actor,gm}=fixture(),h=hooks();
  vi.stubGlobal("CONST",{USER_ROLES:{GAMEMASTER:4}});gm.role=4;
  vi.spyOn(console,"warn").mockImplementation(()=>{});
  const form={source:"gm",size:"large",name:"Test",portrait:"icons/a.svg"};
  expect(h.preUpdateActor(actor,{"system.activePolymorph":form},{},"other")).toBe(false);
  expect(h.preUpdateActor(actor,{"system.activePolymorph":{...form,portrait:"https://invalid.test/a.svg"}},{},gm.id)).toBe(false);
  expect(h.preUpdateActor(actor,{"system.activePolymorph":form},{},gm.id)).toBeUndefined();
  actor.id="a".repeat(16);game.actors.set(actor.id,actor);actor.system.bond={master:"other",rank:2};
  const masterLink={master:actor.id,kind:"mount",offset:0,growth:7,evolutionPoints:0,rank:4,suspended:false,halfHP:1,ranks:{}};
  const pet={type:"npc",toObject:()=>({system:{masterLink,venue:"none"}})};
  expect(h.preCreateActor(pet,{}, {},gm.id)).toBe(false);
});
it("keeps inherited defenses and advancement when a sparse delta only edits a name or items",()=>{
  const {actor,gm}=fixture(),h=hooks();
  vi.stubGlobal("CONST",{USER_ROLES:{GAMEMASTER:4}});gm.role=3;
  actor.system.defenseArray={...emptyDefense,conceal:50};
  const delta={system:null};
  const t={actorId:actor.id,actorLink:false,actor,baseActor:actor,toObject:()=>({delta})};
  const doc={syntheticActor:actor,parent:t,toObject:()=>delta};
  expect(h.preUpdateToken(t,{"delta.name":"Label"},{},gm.id)).toBeUndefined();
  expect(h.preUpdateActorDelta(doc,{items:[]},{},gm.id)).toBeUndefined();
  expect(delta.system).toBeNull();
});
it("rejects sealed copies even for the GM, including whole actors and unverified ledger options",()=>{
  const {gm}=fixture(),h=hooks();
  vi.spyOn(console,"warn").mockImplementation(()=>{});
  for(const system of [{identified:false},{seal:"copied-seal"}]){
    const item={type:"gear",system};
    expect(h.preCreateItem({toObject:()=>item},{},{rebornLedger:true},gm.id)).toBe(false);
    expect(h.preCreateActor({toObject:()=>({items:[item]})},{},{},gm.id)).toBe(false);
    expect(h.preCreateActor({toObject:()=>({})},{items:[item]},{},gm.id)).toBe(false);
    expect(h.preUpdateActor({toObject:()=>({items:[]})},{items:[item]},{},gm.id)).toBe(false);
  }
});
it("rejects injected marks at creation, including unlabelled items, nested actors and alternate GMs",()=>{
  const {player}=fixture(),h=hooks();
  vi.spyOn(console,"warn").mockImplementation(()=>{});
  for (const user of [player,{id:"another",isGM:true}]) {
    game.user=user;
    for (const key of ["prereqApproval","auditMarks","governanceApproval"]) {
      const doc={flags:{"pf1-reborn":{[key]:{}}},system:{}};
      expect(h.preCreateItem({toObject:()=>doc},{},{},user.id)).toBe(false);
      expect(h.preCreateActor({toObject:()=>({items:[doc]})},{},{},user.id)).toBe(false);
      expect(h.preCreateActor({toObject:()=>({})},{[`flags.pf1-reborn.${key}`]:{}},{},user.id)).toBe(false);
    }
  }
});
it("checks choice-only changes on both synthetic routes and never writes a world approval on the token",async()=>{
  const {actor,gm,values}=fixture(build(4,"rogue"));
  const h=hooks();
  values.prerequisiteMode="strict";
  const b=structuredClone(actor.system.build);
  b.steps.at(-1).choice="majorMagic";
  const patch={system:{...actor.system,build:b}};
  const token={actorId:actor.id,actor,toObject:()=>({delta:{}}),updateSource:vi.fn()};
  expect(h.preUpdateToken(token,{delta:patch},{},gm.id)).toBe(false);
  expect(h.preUpdateActorDelta({syntheticActor:actor,parent:{baseActor:actor},toObject:()=>({})},patch,{},gm.id)).toBe(false);
  token.toObject=()=>({delta:patch});
  await admit(actor,["majorMagic"],context(actor,b),async permit=>{
    expect(h.preCreateToken(token,{},permit,gm.id)).toBe(false);
  });
  expect(token.updateSource).not.toHaveBeenCalled();
  expect(foundry.utils.setProperty).not.toHaveBeenCalled();
});
it("does not add spurious manual checks for shield expertise or a first exotic proficiency",()=>{
  const {actor,add}=fixture(build(8));
  add("shieldFocus");
  for (const id of ["greaterShieldFocus","exoticWeaponProficiency","dodge"])
    expect(requirement(id,context(actor))).toEqual({missing:[],manual:[]});
});

it("inspects the actor's own origin for single sheets and party reports, including a missing pack",()=>{
  const {actor,policy}=fixture();
  actor.system.creature={contentId:"demo--sample",sourcePack:"demo",sourceBook:{id:"demo-book",en:"Book",cn:"书"}};
  expect(audit(actor).rows.some(r=>r.code==="missingPack")).toBe(true);
  expect(party()[0].result.green).not.toContain("sources");
  for(const [kind,id] of [["content","demo--sample"],["book","demo-book"],["pack","demo"]]){
    policy.bans=[{kind,id,reason:"unavailable"}];
    expect(audit(actor).rows.some(r=>r.code==="disabled" && r.severity==="red")).toBe(true);
  }
  policy.bans=[];policy.disabledBooks=["demo-book"];
  expect(party()[0].result.red).toBe(1);
});

it("reopens reviewed source findings when the structured policy cause changes",async()=>{
  const {add,policy}=fixture();
  add("dodge");
  const actor=game.actors.get("subject");
  const row=()=>audit(actor).rows.find(r=>r.code==="disabled" && r.item);
  policy.disabledBooks=["crb"];
  await markFinding(actor,row(),"waive","A");
  expect(row().mark).toBe("waive");
  policy.disabledBooks=[];policy.disabledPacks=["pf1-reborn-core"];
  expect(row().mark).toBeUndefined();
  policy.disabledPacks=[];policy.bans=[{kind:"book",id:"crb",reason:"table"}];
  await markFinding(actor,row(),"review","B");
  policy.bans=[{kind:"content",id:"dodge",reason:"table"}];
  expect(row().mark).toBeUndefined();
  await markFinding(actor,row(),"review","C");
  policy.bans[0].reason="new reason";
  expect(row().mark).toBeUndefined();
});

it("distinguishes unregistered feats from explicit empty requirements and non-feat references",()=>{
  const {actor,add}=fixture();
  add("toughness");add("custom-gear","gear");add("custom-spell","spell");
  expect(audit(actor).green).toContain("prerequisites");
  const blank=add("","feat");blank.name="Homebrew";
  const unknown=add("personal-feat");
  const result=audit(actor);
  expect(result.green).not.toContain("prerequisites");
  expect(result.rows.filter(r=>r.code==="manual" && r.severity==="yellow").map(r=>r.item)).toEqual([blank.id,unknown.id]);
});

it("binds a grant and its private receipt to the actor, and clears the embedded grant on revoke",async()=>{
  const {actor,values,gm,add}=fixture();
  values.prerequisiteMode="strict";
  const item=add("powerAttack");
  let stored;
  item.updateSource=patch=>{stored=patch["flags.pf1-reborn.prereqApproval"];};
  item.getFlag=(_,key)=>key==="prereqApproval"?stored:undefined;
  item.update=vi.fn(async patch=>{
    const key=Object.keys(patch)[0].split(".-=")[1];
    delete stored[key];
    return item;
  });
  await admit(actor,["powerAttack"],context(actor),async permit=>{
    guardAddition(actor,item,{},true,["powerAttack"],permit,gm.id);
  });
  const granted=audit(actor).rows.find(r=>r.mark==="admit");
  expect((await readReceipt(granted.ref,actor.uuid)).actor).toBe(actor.uuid);
  const copy={...actor,id:"copy",uuid:"Actor.copy"};
  game.actors.set(copy.id,copy);
  expect(audit(copy).red).toBe(1);
  expect(audit(copy).rows.some(r=>r.code==="override")).toBe(false);
  await expect(readReceipt(granted.ref,copy.uuid)).rejects.toThrow("Conflict");
  await markFinding(actor,granted,"revoke","expired");
  expect(stored).toEqual({});
  expect(audit(actor).red).toBe(1);
  expect(audit(actor).rows.some(r=>r.code==="override")).toBe(false);
});

it.each(["none","existing","revoked"])("restores the pre-level grants without undoing a later revocation (%s)",async previous=>{
  const {actor,gm,flags,values,input}=fixture();
  const before=previous!=="none"?{["a".repeat(64)]:{actor:actor.uuid,ref:"b".repeat(64)}}:null;
  if (before) flags.prereqApproval=structuredClone(before);
  foundry.applications.api.DialogV2.confirm=async()=>true;
  foundry.utils.setProperty=(patch,key,value)=>{patch[key]=value;};
  input.mockResolvedValueOnce({job:"fighter"}).mockResolvedValueOnce({die:5,feat0:"powerAttack",choice:""});
  values.prerequisiteMode="strict";
  actor.system.hp.max=derive(actor.system.build).values.hp;
  const update=actor.update;
  actor.update=async(patch,permit)=>{
    if (permit?.rebornPrereq) {
      const next={...actor.system.build,steps:patch["system.build.steps"]};
      guardAddition(actor,actor,patch,false,["powerAttack"],permit,gm.id,next);
      flags.prereqApproval=patch["flags.pf1-reborn.prereqApproval"];
    }
    const saved=await update(patch);
    actor.system.hp.max=derive(actor.system.build).values.hp;
    return saved;
  };
  await wizard(actor);
  const issue=audit(actor).rows.find(r=>r.mark==="admit");
  expect(issue).toBeDefined();
  if (previous==="revoked") {
    const read=vi.spyOn(actor,"getFlag");
    await turnWrite(async()=>{
      await expect(revert(actor)).rejects.toThrow("Conflict");
      expect(read).not.toHaveBeenCalledWith("pf1-reborn","prereqApproval");
    });
  }
  if (previous==="revoked") delete flags.prereqApproval["a".repeat(64)];
  await revert(actor);
  expect(flags.prereqApproval??null).toEqual(previous==="existing"?before:null);
  expect(actor.system.build.steps).toHaveLength(4);
  values.prerequisiteMode="soft";
  actor.system.build.steps.push({...step(),feats:["powerAttack"]});
  expect(audit(actor).red).toBe(1);
  expect(audit(actor).rows.some(r=>r.code==="override")).toBe(previous==="existing");
});

it("clears an actor-level admission without touching other approval keys",async()=>{
  const {actor,values,flags,gm}=fixture();
  actor.system.build.steps[0].feats=["powerAttack","greatCleave"];
  const ids=actor.system.build.steps[0].feats;
  actor.updateSource=patch=>{flags.prereqApproval=patch["flags.pf1-reborn.prereqApproval"];};
  values.prerequisiteMode="strict";
  await admit(actor,ids,context(actor),async permit=>guardAddition(actor,actor,{},true,ids,permit,gm.id));
  const first=audit(actor).rows.find(r=>r.target==="powerAttack");
  await markFinding(actor,first,"revoke","Reconsider");
  expect(Object.keys(flags.prereqApproval)).toHaveLength(1);
  expect(audit(actor).red).toBe(1);
  expect(audit(actor).rows.find(r=>r.target==="greatCleave").mark).toBe("admit");
});

it("rechecks reactivation in individual, bulk, token and delta updates, including sparse embedded rows",()=>{
  const {actor,gm,values,add}=fixture(),h=hooks();
  values.prerequisiteMode="strict";
  const i=add("powerAttack","feat",{enabled:false});
  i.toObject=()=>({_id:i.id,system:i.system});
  actor.toObject=()=>({system:actor.system,items:[i.toObject()]});
  const on={system:{enabled:true}},patch={items:[{_id:i.id,...on}]};
  const token={actorId:actor.id,actor,toObject:()=>({delta:{}})};
  expect(h.preUpdateItem(i,on,{},gm.id)).toBe(false);
  expect(h.preUpdateActor(actor,patch,{},gm.id)).toBe(false);
  expect(h.preUpdateToken(token,{delta:patch},{},gm.id)).toBe(false);
  expect(h.preUpdateActorDelta({syntheticActor:actor,parent:{baseActor:actor},toObject:()=>({})},patch,{},gm.id)).toBe(false);
  actor.system.build.scores.str=13;
  expect(h.preUpdateItem(i,on,{},gm.id)).toBeUndefined();
  expect(h.preUpdateActor(actor,patch,{},gm.id)).toBeUndefined();
  actor.system.build.scores.str=12;values.prerequisiteMode="soft";
  expect(h.preUpdateToken(token,{delta:patch},{},gm.id)).toBeUndefined();
});

function batchFixture() {
  const {actor,values,add,gm}=fixture(),h=hooks();
  values.prerequisiteMode="strict";
  const feat=(id,enabled=false)=>{
    const item=add(id,"feat",{enabled});
    item.toObject=()=>({_id:item.id,type:item.type,system:structuredClone(item.system)});
    return item;
  };
  actor.toObject=()=>({system:structuredClone(actor.system),items:[...actor.items].map(i=>i.toObject())});
  const token={actorId:actor.id,actor,toObject:()=>({delta:{}})};
  return {actor,feat,values,token,h,gm,
    item:(i,patch)=>h.preUpdateItem(i,patch,{},gm.id),
    update:(route,items,options={})=>{
      if (route==="actor") return h.preUpdateActor(actor,{items},options,gm.id);
      if (route==="token") return h.preUpdateToken(token,{"delta.items":items},options,gm.id);
      return h.preUpdateActorDelta({syntheticActor:actor,parent:{baseActor:actor},toObject:()=>({})},{items},options,gm.id);
    }};
}
it("rechecks single item enable defaults and operators, not renames or description edits",()=>{
  const f=batchFixture(),item=f.feat("powerAttack");
  for (const patch of [{"system.-=enabled":null},{"==system":{contentId:"powerAttack"}},
    {"system.enabled":null},{"system.enabled":1},{"system.==enabled":true}])
    expect(f.item(item,patch)).toBe(false);
  for (const patch of [{name:"New"},{"system.summary":"Revised"},{"system.enabled":false}])
    expect(f.item(item,patch)).toBeUndefined();
  expect(item.system.enabled).toBe(false);
});
it.each(["actor","token","delta"])("projects dotted and operator updates on the %s path",route=>{
  const f=batchFixture(),item=f.feat("powerAttack");
  const change=patch=>f.update(route,[{_id:item.id,...patch}]);
  for (const patch of [{"system.enabled":true},{"system.enabled":null},{"system.enabled":1},
    {"system.-=enabled":null},{system:{"-=enabled":null}},{"==system":{contentId:"powerAttack"}}])
    expect(change(patch)).toBe(false);
  for (const patch of [{name:"New"},{"system.summary":"Revised"},{system:{summary:"Revised"}},{"system.enabled":false},
    {system:{contentId:"powerAttack","==enabled":false}},{"==system":{contentId:"powerAttack",enabled:false}}])
    expect(change(patch)).toBeUndefined();
  const full=change({type:"feat",system:{contentId:"powerAttack"}});
  expect(full).toBe(route==="actor"?false:undefined);
  expect(change({"system.==contentId":"powerAttack"})).toBe(route==="actor"?false:undefined);
  expect(item.system.enabled).toBe(false);
});
it.each(["actor","token","delta"])("uses the final feat set for both directions of a %s batch",route=>{
  const f=batchFixture(),dodge=f.feat("dodge",true),mobility=f.feat("mobility");
  const change=enabled=>f.update(route,[
    {_id:mobility.id,"system.enabled":true},
    {_id:dodge.id,system:{enabled}}
  ]);
  for(const off of [false,0,"","false","0","1"]) expect(change(off)).toBe(false);
  dodge.system.enabled=false;
  expect(change(true)).toBeUndefined();
  for(const on of [null,1,"true"]) expect(change(on)).toBeUndefined();
  expect(dodge.system.enabled).toBe(false);
  expect(mobility.system.enabled).toBe(false);
  dodge.system.enabled=true;
  expect(f.update(route,[{_id:mobility.id,"system.enabled":true}])).toBe(route==="actor"?false:undefined);
  f.values.prerequisiteMode="soft";
  expect(change(false)).toBeUndefined();
});
it("rejects mixed collection operators and mutable embedded IDs before projecting prerequisites",()=>{
  const {actor,feat,h,gm,token,update}=batchFixture();
  const dodge=feat("dodge",true),mobility=feat("mobility");
  const on=[{_id:mobility.id,"system.enabled":true}],off=[{_id:mobility.id,"system.enabled":false}];
  const warn=vi.spyOn(console,"warn").mockImplementation(()=>{});
  for(const patch of [{"==items":off,items:on},{items:on,"==items":off},{"-=items":null,items:on}])
    expect(h.preUpdateActor(actor,patch,{},gm.id)).toBe(false);
  expect(h.preUpdateToken(token,{"==delta":{items:off},"delta.items":on},{},gm.id)).toBe(false);
  for(const route of ["actor","token","delta"]) {
    for(const key of ["==_id","-=_id"]) expect(update(route,[{[key]:dodge.id,"system.enabled":false},...on])).toBe(false);
  }
  expect(warn).toHaveBeenCalled();
});
it("never falls back to the old feat list when an actor clears its entire inventory",()=>{
  const {actor,feat,h,gm}=batchFixture();
  feat("dodge",true);
  const steps=structuredClone(actor.system.build.steps);
  steps[0].feats=["mobility"];
  expect(h.preUpdateActor(actor,{"system.build.steps":steps},{},gm.id)).toBeUndefined();
  for(const removal of [{"-=items":null},{"==items":[]},{items:[]}])
    expect(h.preUpdateActor(actor,{"system.build.steps":steps,...removal},{},gm.id)).toBe(false);
});
it("never records an embedded batch exception on the actor even with a valid single-item permit",async()=>{
  const f=batchFixture(),item=f.feat("powerAttack");
  await admit(f.actor,["powerAttack"],context(f.actor),async permit=>{
    expect(f.update("actor",[{_id:item.id,"system.enabled":true}],permit)).toBe(false);
    expect(foundry.utils.setProperty).not.toHaveBeenCalled();
    expect(ui.notifications.warn).toHaveBeenCalledWith(expect.stringContaining("separately"));
  });
});

it("rejects imported token-level receipts and normalized operator paths",()=>{
  const {actor,player}=fixture(),h=hooks();
  game.user=player;
  vi.spyOn(console,"warn").mockImplementation(()=>{});
  const token={actorId:actor.id,actor,toObject:()=>({delta:null,flags:{"pf1-reborn":{auditMarks:{}}}})};
  expect(h.preCreateToken(token,{},{},player.id)).toBe(false);
  token.toObject=()=>({delta:null});
  expect(h.preCreateToken(token,{"==flags.pf1-reborn.==prereqApproval":{}},{},player.id)).toBe(false);
  expect(h.preCreateToken(token,{},{},player.id)).toBeUndefined();
});

it("recognizes fixed grants at the right levels and treats mixed ancestry as equivalent only for eligibility",()=>{
  fixture();
  const ranger=n=>{const b=build(n,"ranger");return facts(b,derive(b));};
  expect(requirement("diehard",ranger(2)).missing).toHaveLength(1);
  expect(requirement("diehard",ranger(3)).missing).toEqual([]);
  expect(ranger(6).features.has("woodlandStride")).toBe(false);
  expect(ranger(7).features.has("woodlandStride")).toBe(true);
  const b=build(1,"sorcerer");
  for (const race of ["halfElf","halfOrc"]) {
    const f=facts({...b,race},derive({...b,race}));
    expect(f.feats.has("eschewMaterials")).toBe(true);
    expect(f.race).toBe(race);
    expect(evaluate({race:["human"]},f).missing).toEqual([]);
    expect(evaluate({race:["elf"]},f).missing).toHaveLength(race==="halfElf"?0:1);
  }
  for(const p of [{race:["human","human"]},{features:["rage","rage"]}])
    expect(prerequisites.safeParse(p).success).toBe(false);
});

it.each(["craft","profession"])("only treats qualified Master Craftsman %s ranks as an alternative for the two allowed feats",skill=>{
  const {actor,add}=fixture(build(5));
  const ids=["craftArms","craftWondrous"];
  actor.system.build.steps[0].ranks[skill]=5;
  expect(requirement("craftArms",context(actor)).missing).toHaveLength(1);
  add("masterCraftsman");
  for(const id of ids){
    expect(requirement(id,context(actor))).toMatchObject({missing:[],manual:[expect.stringContaining("Master Craftsman")]});
    add(id);
  }
  expect(audit(actor).red).toBe(0);
  expect(requirement("craftWand",context(actor)).missing).toHaveLength(1);
  actor.system.build.steps[0].ranks[skill]=4;
  expect(audit(actor).red).toBe(2);
});

it("recomputes the same-level draft after a banned selection disappears, regardless of slot order",()=>{
  const {actor}=fixture();
  const noop=()=>{};
  const doc={createElement:()=>({append:noop,querySelectorAll:()=>[],dataset:{}})};
  const option=(id,banned=false)=>({dataset:{contentId:id},classList:{contains:()=>banned,toggle:noop}});
  const select=(id,banned)=>({options:[option(""),option(id,banned)],selectedIndex:1,
    get selectedOptions(){return [this.options[this.selectedIndex]];},closest:()=>null,after:noop});
  const first=select("dodge",true),next=select("mobility",false);
  const root={querySelector:()=>({checked:true}),querySelectorAll:()=>[next,first],ownerDocument:doc,addEventListener:noop};
  const draft=vi.fn(()=>{
    const f=context(actor);
    if (first.selectedIndex===1) f.feats.add("dodge");
    return f;
  });
  filterChoices(root,draft);
  expect([first.selectedIndex,next.selectedIndex]).toEqual([0,0]);
  expect(draft).toHaveBeenCalledTimes(3);
});
