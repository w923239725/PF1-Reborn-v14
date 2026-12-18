import {afterEach,expect,it,vi} from "vitest";

afterEach(()=>{vi.restoreAllMocks();vi.unstubAllGlobals();});

async function fixture(gm=false) {
  const chat=vi.fn().mockResolvedValue({});
  vi.stubGlobal("foundry",{documents:{Combat:class{},ChatMessage:{create:chat}},utils:{escapeHTML:s=>s}});
  vi.stubGlobal("CONST",{USER_ROLES:{GAMEMASTER:4}});
  const viewer={id:gm?"gm":"pc",isGM:gm,active:true,role:gm?4:1};
  const items=new Map();
  items[Symbol.iterator]=items.values;
  const system={timed:{entries:[]},hp:{value:12,max:12,temp:0},house:{entries:[]},magic:{}};
  const actor={id:"Actor00000000001",uuid:"Actor.Actor00000000001",type:"character",name:"Alice",visible:true,
    items,system,isOwner:true,testUserPermission:()=>true,toObject:()=>({system}),getFlag:()=>undefined,
    createEmbeddedDocuments:vi.fn(async(_,[doc])=>{
      const item={...doc,id:"Item000000000001",parent:actor,visible:true,testUserPermission:()=>true};
      items.set(item.id,item);
      return [item];
    })};
  vi.stubGlobal("game",{user:viewer,socket:{connected:true},actors:new Map([[actor.id,actor]]),users:new Map([[viewer.id,viewer]]),
    packs:new Map([["pf1-reborn.spells",{documentName:"Item",visible:true,testUserPermission:()=>true}]]),
    scenes:[],combats:[],time:{worldTime:101.5},i18n:{lang:"en",localize:k=>k.split(".").at(-1)},
    settings:{get:(_,key)=>({labGM:"gm",encounterEpoch:1,house:{entries:[]}})[key]}});
  const ctx={gm,actor,items:[],viewer,say:(_,en)=>en,mode:"free",editable:true,refresh:vi.fn(),roll:vi.fn(),verify:vi.fn()};
  const {createOnSheet}=await import("../src/sheet/feature-creation");
  return {ctx,chat,actor,create:c=>createOnSheet(ctx,c)};
}

it("applies preset changes once, expires at the world-clock boundary and survives rewind",async()=>{
  const {actor,create}=await fixture(true);
  const {timedBonuses,timedAbilityBoosts}=await import("../src/time/effects");
  const {buffEnd,buffPreset}=await import("../src/sheet/buff-duration");
  expect(buffPreset("heroism",7).duration).toBe("70 minutes");
  expect(buffEnd("1 hour")).toBe(3701);
  expect(buffEnd("permanent")).toBeUndefined();
  expect(()=>buffEnd("0 rounds")).toThrow();
  await create({kind:"buff",base:"haste"});
  const haste=[...actor.items][0];
  expect(haste.system.details).toMatchObject({level:5,spell:"haste",duration:"5 rounds",expiresAt:131,changes:[]});
  expect(timedBonuses(actor).filter(b=>b.stat==="attack")).toHaveLength(1);
  game.time.worldTime=131;
  expect(timedBonuses(actor)).toEqual([]);
  game.time.worldTime=130;
  expect(timedBonuses(actor).some(b=>b.stat==="extraAttack")).toBe(true);
  await create({kind:"buff",base:"bulls-strength"});
  expect(timedAbilityBoosts(actor).str).toBe(4);
  [...actor.items][0].system.enabled=false;
  expect(timedAbilityBoosts(actor).str).toBe(0);
});

it("sends only bounded choices from an owner; rejects injected data and wrong-section sources",async()=>{
  const {create,actor}=await fixture();
  const requests=await import("../src/ux/requests");
  const send=vi.spyOn(requests,"sendRequest").mockResolvedValue(undefined);
  const choice={kind:"buff",base:"mage-armor"};
  await create(choice);
  expect(send.mock.calls[0][1].create).toEqual(choice);
  await expect(create({...choice,expiresAt:99999})).rejects.toThrow();
  await expect(create({kind:"feature",section:"trait",base:"mage-armor"})).rejects.toThrow();
  const pack=game.packs.get("pf1-reborn.spells");
  pack.testUserPermission=()=>false;
  await expect(create(choice)).rejects.toThrow("Blocked");
  pack.testUserPermission=()=>true;
  actor.testUserPermission=()=>false;
  await expect(create(choice)).rejects.toThrow();
  expect(send).toHaveBeenCalledTimes(1);
  expect(actor.createEmbeddedDocuments).not.toHaveBeenCalled();
});

it("rolls the displayed ranks, class bonus, ACP and penalties and blocks untrained attempts",async()=>{
  const {create,ctx,actor}=await fixture(true);
  const {skillParents,customSkills}=await import("../src/sheet/skill-rows");
  const skill={rank:2,ability:"dex",trained:true,classSkill:true,acp:true,background:true};
  await create({kind:"skill",name:"Balance",skill});
  ctx.items=[...actor.items];
  ctx.hero={level:4,levels:{bard:4},mods:{dex:3},enc:{penalty:2},negativePenalty:1,woundPenalty:1};
  const parents=skillParents(ctx);
  expect(parents.get("perform").cells.classSkill.text).toBe("✓");
  const [row]=customSkills(ctx,true,parents);
  expect(row.cells.total.text).toBe("+4");
  await row.cells.roll.run();
  expect(ctx.roll).toHaveBeenCalledWith("Balance · Background",4,expect.any(String));
  ctx.items[0].system.details.skill.rank=0;
  expect(customSkills(ctx,true,parents)[0].cells.roll.run).toBeUndefined();
});

it("debits a limited feature once, posts its card and rejects stale replay",async()=>{
  const {create,ctx,actor,chat}=await fixture(true);
  const {featureControls,useAmount}=await import("../src/sheet/feature-actions");
  expect(useAmount("-1",3,5)).toBe(2);
  expect(()=>useAmount("+3",3,5)).toThrow();
  await create({kind:"feature",section:"other",edit:{name:"Inspire",summary:"Inspire ally",maximum:1,
    prerequisites:"",changes:[]}});
  const item=[...actor.items][0];
  Object.assign(item,{isOwner:true,getFlag:()=>undefined,update:vi.fn(async patch=>{
    item.system.details.charges=patch["system.details.charges"];return item;
  })});
  const state={ctx,action:fn=>async()=>fn(),verify:ctx.verify,access:()=>({availability:"allowed"}),ability:()=>undefined,
    canAct:true,visible:[item]};
  const controls=featureControls(state,item,false);
  expect(controls.maximum.input).toBe("number");
  await controls.trigger.run();
  expect(chat.mock.calls[0][0].content).toContain("Inspire ally");
  expect(item.system.details.charges).toBe(0);
  expect(featureControls(state,item,false).trigger.disabled).toBe(true);
  await expect(controls.trigger.run()).rejects.toThrow("NoSlots");
  expect(item.update).toHaveBeenCalledTimes(1);
});
