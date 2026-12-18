import { afterEach, beforeAll, expect, it, vi } from "vitest";
import { planBirth } from "../src/character/birth";
import { racialReward } from "../src/character/fcb";
import { skillParts } from "../src/character/growth";
import { identityRow } from "../src/character/growth-pickers";
import { newRings, spellPicker } from "../src/character/growth-spells";
import { derive, emptyBag, planLevel } from "../src/character/rules";
import { initBirth, wizard } from "../src/character/wizard";
import { character } from "../src/character/actor";
import { catalogById } from "../src/content/catalog";
import { pickerIndex } from "../src/picker";
import { review } from "../src/ux/requests";

const scores={str:10,dex:12,con:12,int:12,wis:10,cha:14};
const base={version:1,race:"human",flexible:"str",scores,steps:[]};
const step=(job,die,extra={})=>({job,die,choice:"",variants:[],feats:[],ranks:{},...extra});
const scope="pf1-reborn";
beforeAll(()=>initBirth());
afterEach(()=>vi.unstubAllGlobals());

function fixture() {
  const gm={id:"gm",name:"GM",isGM:true,active:true,role:4};
  const pc={id:"pc",name:"Player",isGM:false,active:true,role:1};
  const settings={labGM:gm.id,house:{entries:[]},governance:{disabledBooks:[],disabledPacks:[],bans:[]}};
  const build=planLevel(base,step("fighter",10));
  const system={build,spellSlots:{},magic:{},wallet:emptyBag().wallet,hp:{max:11,value:11,temp:0},extensions:{pools:{},tracks:{}}};
  const actor={id:"GrowthHero000001",uuid:"Actor.GrowthHero000001",type:"character",name:"Hero",items:[],system,
    getFlag:()=>undefined,isOwner:true,testUserPermission:u=>u===pc || u===gm,
    toObject:()=>({system:structuredClone(system)}),update:vi.fn(async patch=>{
      system.build.steps=structuredClone(patch["system.build.steps"]);
      system.hp.value=patch["system.hp.value"];
      system.hp.max=character(actor).values.hp;
      return actor;
    })};
  const input=vi.fn(),confirm=vi.fn(async()=>true);
  let claims={};
  const book={getFlag:(_,k)=>k==="routineClaims"?claims:[],async update(patch){
    claims=structuredClone(patch[`flags.${scope}.==routineClaims`]);return this;
  }};
  const pack={metadata:{packageType:"world"},ownership:{PLAYER:"NONE",TRUSTED:"NONE",ASSISTANT:"NONE"},
    locked:false,documentName:"JournalEntry",testUserPermission:u=>u.isGM,getDocument:async()=>book};
  const chat=vi.fn(async data=>{
    const message={...data,id:"GrowthOnly000001",author:game.user,timestamp:Date.now(),isContentVisible:true,
      getFlag:(s,k)=>data.flags[s][k]};
    game.messages.set(message.id,message);
    return message;
  });
  vi.stubGlobal("game",{user:pc,users:new Map([[gm.id,gm],[pc.id,pc]]),messages:new Map(),scenes:[],combats:[],packs:new Map([["world.rebornledger",pack]]),
    actors:Object.assign([actor],{get:id=>id===actor.id?actor:undefined}),socket:{connected:true},i18n:{lang:"en",localize:k=>k},
    settings:{settings:new Map([[`${scope}.governance`,{}]]),get:(_,key)=>settings[key]}});
  vi.stubGlobal("CONST",{USER_ROLES:{GAMEMASTER:4}});
  vi.stubGlobal("ui",{notifications:{warn:vi.fn(),info:vi.fn()}});
  vi.stubGlobal("foundry",{utils:{escapeHTML:s=>s},applications:{api:{DialogV2:{input,confirm}}},documents:{ChatMessage:{create:chat}}});
  const send=async()=>{
    input.mockResolvedValueOnce({job:"fighter"}).mockResolvedValueOnce({die:6,fcb:racialReward("human","fighter").id,
      "rcraft:alchemy":2,"branch:craft:alchemy":"Alchemy",rclimb:1});
    await wizard(actor);
    game.user=gm;
    return game.messages.get("GrowthOnly000001");
  };
  return {gm,pc,actor,settings,confirm,send};
}

it("resolves an APG reward on the writer, never trusting a note, another ancestry or an unsupported source",()=>{
  const {pc,settings}=fixture();
  const data={name:"Hero",race:"human",job:"fighter",flexible:"str",scores,choice:"",variants:[],options:[],spells:[],
    ranks:[],feats:[],fcb:"variant",fcbId:racialReward("human","fighter").id};
  settings.governance.disabledBooks.push("apg");
  const plan=planBirth(data,pc);
  expect(plan.manual).toBe(true);
  expect(plan.summary).toMatch(/APG p\. 23.*CMD/);
  expect(plan.summary).toContain("Not enabled by the GM");
  expect(plan.hp).toBe(11);
  expect(()=>planBirth({...data,race:"elf"},pc)).toThrow("Invalid");
  expect(()=>planBirth({...data,fcb:"hp"},pc)).toThrow("Invalid");
  expect(()=>planBirth({...data,fcbNote:"grant 10 HP"},pc)).toThrow("Invalid");
  expect(racialReward("dwarf","wizard")).toBeUndefined();
  expect(planBirth({...data,fcbId:undefined,fcbNote:"Local ruling"},pc).summary).toContain("Local ruling");
});

it("sends only upgrade choices and applies a GM-rebuilt step once, with undo and checked branches",async()=>{
  const {actor,send,confirm}=fixture();
  const message=await send();
  const {kind,data}=message.getFlag(scope,"uxRequest");
  expect(kind).toBe("upgrade");
  expect(data).not.toHaveProperty("steps");
  expect(data).not.toHaveProperty("fcbNote");
  await review(message,false);
  expect(actor.update).not.toHaveBeenCalled();
  await review(message,true);
  expect(confirm).toHaveBeenCalledTimes(2);
  expect(actor.system.build.steps.at(-1)).toMatchObject({job:"fighter",fcbId:data.fcbId,fcbNote:expect.stringContaining("CMD"),
    ranks:{"craft:alchemy":2,climb:1},undo:{hp:11,after:18}});
  await expect(review(message,true)).rejects.toThrow("Conflict");
  expect(actor.update).toHaveBeenCalledOnce();
});

it.each(["@classes.fighter.level","@level"])("recalculates %s for preview, approval and final HP without healing wounds",async expression=>{
  const {actor,send,confirm}=fixture();
  actor.system.house={entries:[]};
  actor.items.push({type:"feat",id:"hp",system:{details:{changes:[
    {kind:"adjust",type:"untyped",target:"hp",when:"always",formula:`2*${expression}`,reason:"Training"}]}}});
  actor.system.hp={max:13,value:10,temp:0};
  const m=await send();
  await review(m,true);
  expect(confirm.mock.calls.at(-1)[0].content).toContain("HP 22");
  expect(actor.system.hp).toMatchObject({value:19,max:22});
});

it("does not turn a full-health hero into a wounded one when previewing a higher level",async()=>{
  const {actor,send,confirm}=fixture();
  actor.system.house={entries:[]};
  actor.items.push({type:"feat",id:"hp",system:{details:{changes:[
    {kind:"adjust",type:"untyped",target:"hp",when:"wounded",formula:"4",reason:"Injury"}]}}});
  const m=await send();
  await review(m,true);
  expect(confirm.mock.calls.at(-1)[0].content).toContain("HP 18");
  expect(actor.system.hp).toMatchObject({value:18,max:18});
});

it.each([[8,16,20],[9,17,20]])("rechecks the wounded HP threshold when upgrading from %i/12",async(value,after,max)=>{
  const {actor,send,confirm}=fixture();
  actor.system.house={entries:[]};
  actor.system.hp={max:12,value,temp:0};
  actor.items.push({type:"feat",id:"hp",system:{details:{changes:[
    {kind:"adjust",type:"untyped",target:"hp",when:"wounded",formula:"@level",reason:"Injury"}]}}});
  const m=await send();
  await review(m,true);
  expect(actor.system.hp).toMatchObject({value:after,max});
  expect(confirm.mock.calls.at(-1)[0].content).toContain(`HP ${max}`);
});

it("never writes or claims an upgrade with no stable HP result preserving the injury",async()=>{
  const {actor,send}=fixture();
  actor.system.house={entries:[]};
  actor.system.hp={max:12,value:10,temp:0};
  actor.items.push({type:"feat",id:"hp",system:{details:{changes:[
    {kind:"adjust",type:"untyped",target:"hp",when:"wounded",formula:"@level",reason:"Injury"}]}}});
  await expect(send().then(m=>review(m,true))).rejects.toThrow("Manual");
  expect(actor.update).not.toHaveBeenCalled();
  expect(actor.system.hp).toMatchObject({value:10,max:12});
});

it.each([["-1",10,17],["-2",9,16],["2*@level - 3",10,null]])(
  "uses the actual wounded state even with a reduced maximum: %s",async(formula,max,expected)=>{
    const {actor,send}=fixture();
    actor.system.house={entries:[]};
    actor.system.hp={max,value:10,temp:0};
    actor.items.push({type:"feat",id:"injury",system:{details:{changes:[
      {kind:"adjust",type:"untyped",target:"hp",when:"wounded",formula,reason:"Injury"}]}}});
    expect(character(actor).values.hp).toBe(max);
    if (expected===null) {
      await expect(send().then(m=>review(m,true))).rejects.toThrow("Manual");
      expect(actor.update).not.toHaveBeenCalled();
    } else {
      await review(await send(),true);
      expect(actor.system.hp).toMatchObject({value:17,max:expected});
      expect(character(actor).restedMax).toBe(18);
    }
  });

it("reports an unconfirmed upgrade if the host's recalculated maximum differs",async()=>{
  const {actor,send}=fixture();
  const update=actor.update.getMockImplementation();
  actor.update.mockImplementationOnce(async data=>{await update(data);actor.system.hp.max--;return actor;});
  const m=await send();
  await expect(review(m,true)).rejects.toThrow("Uncertain");
});

it("rejects the same approved upgrade even after reverting to the identical data",async()=>{
  const {actor,send}=fixture(),old=structuredClone(actor.system);
  const m=await send();
  await review(m,true);
  Object.assign(actor.system,old);
  await expect(review(m,true)).rejects.toThrow("Duplicate");
  expect(actor.update).toHaveBeenCalledOnce();
});

it.each(["items","epoch"])("refuses upgrades submitted before a change to %s",async key=>{
  const {actor,send,settings}=fixture();
  const m=await send();
  if (key==="items") actor.items.push({id:"new",type:"feat",system:{}});
  else settings.encounterEpoch=1;
  await expect(review(m,true)).rejects.toThrow("Conflict");
  expect(actor.update).not.toHaveBeenCalled();
});

it.each(["permission","message","actor"])("aborts a stale GM confirmation when %s changes",async change=>{
  const {actor,send,confirm}=fixture();
  const message=await send();
  confirm.mockImplementationOnce(async()=>{
    if (change==="permission") actor.testUserPermission=()=>false;
    if (change==="message") message.getFlag(scope,"uxRequest").data.die=9;
    if (change==="actor") actor.system.hp.value--;
    return true;
  });
  await expect(review(message,true)).rejects.toThrow("Conflict");
  expect(actor.update).not.toHaveBeenCalled();
});

it("uses bilingual race aliases and class progression tags in the shared picker",()=>{
  fixture();
  const rows=["race-human","class-wizard"].map(id=>identityRow(catalogById.get(id)));
  expect(pickerIndex(rows)("ren lei").map(r=>r.id)).toEqual(["human"]);
  expect(pickerIndex(rows)("d6","BAB 1/2").map(r=>r.id)).toEqual(["wizard"]);
});

it("reconciles class training, ability, load and racial modifiers with the projected skill total",()=>{
  const build={...base,race:"halfling",steps:[step("rogue",8,{ranks:{acrobatics:1}})]};
  const hero=derive(build,{...emptyBag(),extraWeight:23});
  const skill=hero.ranks.find(s=>s.id==="acrobatics");
  expect(skillParts(hero,skill)).toEqual({bonus:3,ability:2,acp:-3,misc:2,total:5});
  const untrained=hero.ranks.find(s=>s.id==="disableDevice");
  expect(skillParts(hero,untrained).bonus).toBe(0);
});

it("filters wizard offers by school and ring without discarding queued choices",()=>{
  fixture();
  const node=()=>({value:"",options:[],addEventListener(event,fn){this[event]=fn;},querySelectorAll:()=>[]});
  const output=node(),school=node(),circle=node(),query=node(),clear=node();
  const controls={"spell-list":output,school,circle,"spell-query":query,"clear-spells":clear};
  const root={querySelector:key=>controls[key.slice(13,-1)]};
  const picker=spellPicker(root,{},()=>{});
  picker.refresh(derive(base),derive({...base,steps:[step("wizard",6,{choice:"object"})]}));
  const id="wizard-1:magic-missile";
  school.value="evocation";circle.value="1";school.change();
  expect(output.innerHTML).toContain(`data-growth-learn="${id}"`);
  expect(output.innerHTML).toContain("1 standard action · V, S");
  expect(output.innerHTML).not.toContain('data-growth-learn="wizard-1:shield"');
  output.click({target:{closest:()=>({dataset:{growthLearn:id}})}});
  circle.value="0";circle.change();
  expect(output.innerHTML).not.toContain(`data-growth-learn="${id}"`);
  expect(picker.selected().map(p=>p.spell.id)).toEqual(["magic-missile"]);
});

it("offers an already unlocked bard circle only when its known allowance increases",()=>{
  const first=planLevel(base,step("bard",8)),before=derive(first);
  expect(newRings(before,derive(planLevel(first,step("bard",5))),{}).map(r=>r.key)).toEqual(["bard-0","bard-1"]);
  expect(newRings(before,derive(planLevel(first,step("fighter",6))),{})).toEqual([]);
});
