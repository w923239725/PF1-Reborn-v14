import { afterEach, beforeAll, expect, it, vi } from "vitest";
import { initBirth, wizard } from "../src/character/wizard";
import { planBirth } from "../src/character/birth";
import { branchBudget, addBranch } from "../src/character/branches-card";
import { skillsForm } from "../src/character/growth";
import { spellPicker } from "../src/character/growth-spells";
import { derive, planLevel } from "../src/character/rules";
import { applySpecialties, branchId } from "../src/content/character";
import { rollSkill } from "../src/content/panel";
import { visibleRanks } from "../src/content/view";
import { review } from "../src/ux/requests";
import { additions, buildRefs } from "../src/governance/changes";
import * as exploration from "../src/ux/exploration";

beforeAll(()=>initBirth());
afterEach(()=>{vi.restoreAllMocks();vi.unstubAllGlobals();});
const scores={str:13,dex:13,con:12,int:12,wis:10,cha:10};
const base={version:1,race:"human",flexible:"str",scores,steps:[]};
const choices=()=>({name:"My hero",race:"human",flexible:"str",job:"fighter",scores:{...scores},
  choice:"",options:[],variants:[],feats:["toughness"],spells:[],ranks:[{key:"craft",branch:"炼金",rank:1}]});
function fixture() {
  const gm={id:"gm",name:"GM",role:4,isGM:true,active:true};
  const owner={id:"player",name:"Player",role:1,isGM:false,active:true};
  const settings={labGM:gm.id,house:{entries:[]},creationApproval:false,prerequisiteMode:"warn",
    governance:{bans:[],disabledBooks:[],disabledPacks:[]}};
  const actors=[];
  actors.get=id=>actors.find(a=>a.id===id);
  vi.stubGlobal("game",{user:gm,users:new Map([[gm.id,gm],[owner.id,owner]]),actors,combats:[],scenes:[],
    messages:new Map(),packs:new Map(),socket:{connected:true},i18n:{lang:"en",localize:k=>k},
    settings:{settings:new Map([["pf1-reborn.governance",{}]]),get:(_,key)=>settings[key]}});
  vi.stubGlobal("CONST",{USER_ROLES:{GAMEMASTER:4}});
  vi.stubGlobal("ui",{notifications:{info:vi.fn(),warn:vi.fn()}});
  const input=vi.fn(),confirm=vi.fn(async()=>true);
  const create=vi.fn(async data=>{
    const system={...structuredClone(data.system),wallet:{gp:0,sp:0,cp:0,pp:0},magic:{}};
    system.hp.max=derive(system.build).values.hp;
    const actor={id:data._id,uuid:`Actor.${data._id}`,type:data.type,name:data.name,system,items:[],
      toObject:()=>({system:structuredClone(system)}),testUserPermission:u=>data.ownership[u.id]===3,
      update:vi.fn(async patch=>{system.build.steps=structuredClone(patch["system.build.steps"]);return actor;})};
    actors.push(actor);
    return actor;
  });
  const chat=vi.fn(async data=>{
    const m={...data,id:"BirthRequest0001",author:game.user,timestamp:Date.now(),blind:false,isContentVisible:true,
      getFlag:(scope,key)=>data.flags[scope][key]};
    game.messages.set(m.id,m);
    return m;
  });
  vi.stubGlobal("foundry",{utils:{escapeHTML:s=>s},applications:{api:{DialogV2:{input,confirm}}},
    documents:{Actor:{create},ChatMessage:{create:chat}}});
  const receive=async data=>{
    game.user=owner;
    const message=await chat({whisper:[gm.id,owner.id],flags:{"pf1-reborn":{writerEpoch:"gm::0",uxRequest:{kind:"birth",data}}}});
    game.user=gm;
    return message;
  };
  return {gm,owner,actors,settings,input,confirm,chat,create,receive};
}

it("sends choices, not an actor, and creates exactly once with the author as OWNER and GM-derived HP",async()=>{
  const {gm,owner,input,confirm,create,chat}=fixture();
  game.user=owner;
  input.mockResolvedValueOnce({name:"My hero",race:"human",flexible:"str",job:"fighter",...scores})
    .mockResolvedValueOnce({feat0:"toughness","rcraft:alchemy":1,"branch:craft:alchemy":"Alchemy"});
  await wizard();
  expect(create).not.toHaveBeenCalled();
  const message=game.messages.get("BirthRequest0001");
  expect(chat.mock.calls[0][0].whisper).toEqual([gm.id,owner.id]);
  expect(message.getFlag("pf1-reborn","uxRequest").data).toEqual({...choices(),ranks:[{key:"craft",branch:"Alchemy",rank:1}]});
  game.user=gm;
  await review(message,false);
  expect(confirm).toHaveBeenCalledOnce();
  expect(create).toHaveBeenCalledWith(expect.objectContaining({_id:message.id,ownership:{default:0,[owner.id]:3},
    system:expect.objectContaining({hp:{value:14},build:expect.objectContaining({steps:[expect.objectContaining({
      die:10,job:"fighter",ranks:{"craft:alchemy":1}})]})})}),expect.objectContaining({keepId:true}));
  await expect(review(message,true)).rejects.toThrow("Duplicate");
  expect(create).toHaveBeenCalledOnce();
});

it.each([
  {actor:{name:"forged"}},{ownership:{default:3}},{level:2},{die:99},{steps:[]},{undo:{}},{exception:{}},
  {scores:{...scores,con:19}},{scores:{...scores,dex:1.5}},{scores:{...scores,ac:30}},
  {variants:["natureFang"]},{choice:"animal"},{options:["unknown--path"]},{options:[{grants:["rage"]}]},
  {specialist:true},{feats:["toughness","toughness"]},{feats:["nonexistent"]},
  {spells:[{key:"wizard-1",id:"shield"}]},{spells:[{key:"fighter-0",id:"light",spell:{}}]},
  {ranks:[{key:"craft",branch:"<tag>",rank:1}]},{ranks:[{key:"craft",branch:"foo.bar",rank:1}]},
  {ranks:[{key:"craft",branch:"Alchemy",rank:1},{key:"craft",branch:"工艺（炼金）",rank:1}]},
  {ranks:[{key:"perception",rank:2}]},{ranks:[{key:"constructor",rank:1}]},
  {ranks:["climb","swim","perception","stealth","bluff"].map(key=>({key,rank:1}))}
])("rejects forged or illegal birth choices even on manual review: %o",async patch=>{
  const {receive,create,confirm}=fixture();
  const m=await receive({...choices(),...patch});
  await expect(review(m,true)).rejects.toThrow();
  expect(create).not.toHaveBeenCalled();
  expect(confirm).not.toHaveBeenCalled();
});

it("defers banned specialties for GM exception and revalidates the original message before writing",async()=>{
  const {settings,receive,input,confirm,create}=fixture();
  settings.governance.bans.push({kind:"content",id:"skill-craft-alchemy",reason:"campaign"});
  const m=await receive(choices());
  await review(m,false);
  expect(confirm).not.toHaveBeenCalled();
  expect(create).not.toHaveBeenCalled();
  input.mockImplementationOnce(async()=>{m.whisper.pop();return {reason:"allowed once"};});
  await expect(review(m,true)).rejects.toThrow("Conflict");
  expect(create).not.toHaveBeenCalled();
  m.whisper.push("player");
  input.mockResolvedValueOnce({reason:"allowed once"});
  await review(m,true);
  expect(create.mock.calls[0][1].rebornReason).toBe("allowed once");
});

it.each(["setting","prerequisite","variant","rolled scores"])("does not auto-create when review is required: %s",async kind=>{
  const {settings,receive,confirm,create}=fixture(),data=choices();
  if (kind==="setting") settings.creationApproval=true;
  if (kind==="prerequisite") {data.scores.dex=10;data.feats=["dodge"];}
  if (kind==="variant") data.fcb="variant";
  if (kind==="rolled scores") data.scores.str=data.scores.dex=18;
  const m=await receive(data);
  await review(m,false);
  expect(create).not.toHaveBeenCalled();
  expect(confirm).not.toHaveBeenCalled();
  confirm.mockResolvedValueOnce(false);
  await review(m,true);
  expect(create).not.toHaveBeenCalled();
  await review(m,true);
  expect(create).toHaveBeenCalledOnce();
});

it("rebuilds the wizard book and rejects stale review or a non-director",async()=>{
  const {gm,owner,receive,settings,create,confirm}=fixture();
  const data={...choices(),job:"wizard",choice:"object",spells:[{key:"wizard-1",id:"shield"}]};
  const m=await receive(data);
  expect(planBirth(data,owner).book["wizard-1"].known).toEqual(["shield"]);
  gm.role=3;
  await expect(review(m,false)).rejects.toThrow("Unavailable");
  gm.role=4;
  confirm.mockImplementationOnce(async()=>{
    settings.governance.bans.push({kind:"content",id:"light",reason:"campaign"});return true;
  });

  await expect(review(m,true)).rejects.toThrow("Conflict");
  expect(create).not.toHaveBeenCalled();
});

it("orders wizard offers by the English original even with a different display locale",()=>{
  fixture();
  game.i18n.lang="cn";
  const output={addEventListener(){}},query={value:"",addEventListener(){}};
  const root={querySelector:key=>key==="[data-growth-spell-list]"?output:query};
  const wizard=planLevel(base,{job:"wizard",die:6,ranks:{},choice:"object",feats:[],variants:[]});
  spellPicker(root,{},()=>{}).refresh(derive(base),derive(wizard));
  const before=output.innerHTML.indexOf('data-growth-learn="wizard-1:magic-missile"');
  expect(before).toBeGreaterThanOrEqual(0);
  expect(output.innerHTML.indexOf('data-growth-learn="wizard-1:shield"')).toBeGreaterThan(before);
});

it("audits a chosen zero-rank specialty but not a legacy unallocated parent",()=>{
  const refs=ranks=>buildRefs({...base,steps:[{job:"bard",feats:[],ranks}]});
  expect(additions(refs({}),refs({craft:0}))).toEqual([]);
  expect(additions(refs({craft:0}),refs({"craft:alchemy":0})).map(x=>x.contentId))
    .toEqual(["skill-craft","skill-craft-alchemy"]);
  expect(additions(refs({"craft:alchemy":0}),refs({"craft:alchemy":1}))).toHaveLength(2);
});
it("preserves old specialties and handles native, optional, multilingual and item branches without stacking",()=>{
  fixture();
  expect(skillsForm(base,"bard")).not.toMatch(/Pottery|Sailor|Sing\)/);
  expect(skillsForm({...base,steps:[{job:"bard",ranks:{craft:0,perform:0,profession:0}}]},"bard"))
    .not.toMatch(/Pottery|Sailor|Sing\)/);
  expect(skillsForm(base,"bard")).toContain("data-growth-branch=\"artistry\"");
  const first=planLevel(base,{job:"bard",die:8,choice:"",feats:[],variants:[],
    ranks:{craft:1,perform:1,profession:1,"craft:alchemy":1,"perform:dance":1,"artistry:poetry":1,"lore:toy trains":1},
    branches:{"lore:toy trains":"Toy Trains"}});
  const next=planLevel(first,{job:"bard",die:5,choice:"",feats:[],variants:[],ranks:{"craft:alchemy":1}});
  const d=applySpecialties(derive(next),[{id:"perform:dance",key:"perform",rank:1,branch:"Dance"}],true);
  const ranks=visibleRanks({items:[],system:{build:next}},d);
  const find=id=>ranks.find(s=>s.id===id);
  expect(find("craft")).toMatchObject({en:"Craft (Pottery)",rank:1,total:5});
  expect(find("craft:alchemy")).toMatchObject({rank:2,total:6});
  expect(find("perform")).toMatchObject({en:"Perform (Sing)",rank:1});
  expect(find("profession")).toMatchObject({en:"Profession (Sailor)",rank:1});
  expect(find("lore:toy trains")).toMatchObject({en:"Lore (Toy Trains)",ability:"int",trained:true});
  expect(find(branchId("artistry","诗歌")).rank).toBe(1);
  expect(ranks.filter(s=>s.id==="perform:dance")).toHaveLength(1);
  expect(()=>planLevel(first,{job:"bard",die:5,choice:"",feats:[],variants:[],ranks:{"craft:alchemy":2}})).toThrow("ranks");
  expect(()=>planLevel(first,{job:"bard",die:5,choice:"",feats:[],variants:[],ranks:{"craft:炼金":1}})).toThrow("ranks");
});

it("adds a branch from a bare owner's card only after GM confirmation, preserving the rank budget",async()=>{
  const {gm,owner,actors,input,receive}=fixture();
  await review(await receive(choices()),false);
  const a=actors[0];
  game.user=owner;
  input.mockResolvedValueOnce({branch:"Ice Carving",rank:1});
  await addBranch(a,"craft");
  const m=game.messages.get("BirthRequest0001");
  game.user=gm;
  await review(m,false);
  expect(a.update).not.toHaveBeenCalled();
  await review(m,true);
  expect(a.system.build.steps[0].ranks).toEqual({"craft:alchemy":1,"craft:ice carving":1});
  expect(branchBudget(a)).toMatchObject({total:4,used:2});
  input.mockResolvedValueOnce({branch:" ice  CARVING ",rank:0});
  await expect(addBranch(a,"craft")).rejects.toThrow("Duplicate");
  expect(a.update).toHaveBeenCalledOnce();
});

it("routes each visible PC specialty to its own exploration check, never during combat",async()=>{
  const {actors,receive,owner}=fixture();
  const data=choices();
  data.ranks.push({key:"craft",branch:"Ice Carving",rank:1});
  await review(await receive(data),false);
  const a=actors[0];
  a.isOwner=true;
  game.user=owner;
  const explore=vi.spyOn(exploration,"explore").mockResolvedValue(undefined);
  await rollSkill(a,"craft:alchemy");
  await rollSkill(a,"craft:ice carving");
  expect(explore.mock.calls.map(([,intent])=>intent)).toEqual([
    {kind:"check",key:"craft:alchemy"},{kind:"check",key:"craft:ice carving"}
  ]);
  await expect(rollSkill(a,"craft:unknown")).rejects.toThrow("Blocked");
  game.combat={started:true,active:true,turns:[{actor:a}]};
  await expect(rollSkill(a,"craft:alchemy")).rejects.toThrow();
  expect(explore).toHaveBeenCalledTimes(2);
});
