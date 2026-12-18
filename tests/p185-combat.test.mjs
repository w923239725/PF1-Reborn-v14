import { afterEach, expect, it, vi } from "vitest";
import { initialSurvival } from "../src/depth/rules";
import { defaultLoadout } from "../src/rules/loadout";
import * as requests from "../src/ux/requests";
import * as intents from "../src/lab/intents";
import * as ledger from "../src/economy/ledger";

afterEach(()=>{vi.restoreAllMocks();vi.unstubAllGlobals();});

async function fixture(gm=false) {
  vi.stubGlobal("foundry",{documents:{Combat:class{}},utils:{randomID:()=>"Timer00000000001"}});
  vi.stubGlobal("CONST",{USER_ROLES:{GAMEMASTER:4}});
  const user={id:gm?"gm":"player",isGM:gm,active:true,role:gm?4:1,targets:new Set()};
  const profile={id:"Weapon0000000001",name:"Broadsword",style:"main",ability:"manual",bonus:9,
    count:1,faces:8,flat:4,threshold:19,multiplier:2,reach:5,minimum:5,range:0,type:"slashing",enhancement:0,tags:[],parts:[]};
  const items=new Map();
  items[Symbol.iterator]=items.values;
  const system={hp:{value:30,max:30,temp:0},nonlethal:0,survival:structuredClone(initialSurvival),
    battle:{strikes:2,reach:5,minimum:5},magic:{enhancement:0},attack:{base:9,cmb:8,morale:0},initiative:3,
    defenses:{},timed:{entries:[]},house:{entries:[]},damage:{count:1,faces:8,flat:4,extraD6:0,threshold:19,multiplier:2},
    loadout:{...defaultLoadout,bab:6,active:profile.id,profiles:[profile]}};
  const actor={id:"Actor00000000001",uuid:"Actor.Actor00000000001",name:"A",type:"character",visible:true,isOwner:true,
    testUserPermission:()=>true,items,system,update:vi.fn(),getFlag:()=>undefined,toObject:()=>({system})};
  const scene={id:"scene",tokens:[]},token={id:"Token00000000001",actor,actorId:actor.id,actorLink:true,parent:scene,object:{isVisible:true}};
  scene.tokens.push(token);
  scene.tokens.get=id=>scene.tokens.find(t=>t.id===id);
  const game={user,users:new Map([[user.id,user]]),actors:new Map([[actor.id,actor]]),socket:{connected:true},
    scenes:Object.assign([scene],{active:scene}),combats:[],time:{worldTime:10},i18n:{lang:"en",localize:k=>k.split(".").at(-1)},
    settings:{get:(_,key)=>({labGM:"gm",house:{entries:[]},loadMode:"off",encounterEpoch:1})[key]}};
  vi.stubGlobal("game",game);
  const {combatWidgets}=await import("../src/sheet/combat");
  const ctx={actor,viewer:user,gm,editable:true,mode:"free",say:(_,en)=>en,verify:vi.fn(),refresh:vi.fn(),roll:vi.fn(),browse:vi.fn()};
  function add(id,type,system) {
    const item={id,type,parent:actor,name:id,visible:true,isOwner:true,system,_stats:{modifiedTime:1},getFlag:()=>undefined,
      testUserPermission:()=>true,update:vi.fn()};
    items.set(id,item);
    return item;
  }
  function start() {
    const own={id:"Player0000000001",actor,token};
    const combat=game.combat={id:"battle",started:true,active:true,round:1,turn:0,combatant:own,
      turns:[own],getFlag:(_,key)=>key==="turnTracker"?"enabled":undefined};
    game.combats.push(combat);
    ctx.mode="turn";
    return combat;
  }
  const view=()=>combatWidgets({...ctx,items:[...items]});
  return {actor,system,ctx,view,add,start,profile};
}
const weapon=view=>view["attacks-table"].groups.find(g=>g.id==="weapon").rows[0].cells;

it("previews stance bonuses and iteratives without spending or accepting stale rolls",async()=>{
  const {view,ctx,actor,system}=await fixture();
  const initial=view();
  expect(initial["combat-core"].fields.babIteratives.text).toBe("+6 / +1");
  expect(weapon(initial).sequence.text).toBe("+9 / +4");
  await initial.stances.fields.power.run();
  await expect(weapon(initial).single.run()).rejects.toThrow("Conflict");
  const row=weapon(view());
  expect(row.sequence.text).toBe("+7 / +2");
  expect(row.damage.text).toBe("1d8+8");
  await row.full.run();
  expect(ctx.roll.mock.calls.map(([,bonus])=>bonus)).toEqual([7,2]);
  expect(actor.update).not.toHaveBeenCalled();
  system.attack.base++;
  await expect(row.single.run()).rejects.toThrow("Conflict");
});

it("uses the tracked turn for PC declarations and closes actions when the turn changes",async()=>{
  const {view,start,ctx,actor,profile}=await fixture();
  const send=vi.spyOn(intents,"sendIntent").mockResolvedValue(undefined);
  const combat=start(),on=view();
  await on.stances.fields.defensive.run();
  await weapon(on).full.run();
  expect(send.mock.calls).toEqual([[actor,{kind:"stance",key:"defensive",enabled:true}],[actor,{kind:"full",scheme:profile.id}]]);
  combat.combatant=null;
  ctx.mode="waiting";
  await expect(weapon(on).single.run()).rejects.toThrow("StaleTurn");
  const off=view();
  expect(weapon(off).single.run).toBeUndefined();
  expect(off.conditions.fields.prone.run).toBeUndefined();
  expect(off.stances.fields.power.run).toBeUndefined();
});

it("preserves natural routines and reports only identified carried ammunition and live uses",async()=>{
  const {view,add,profile,system,actor}=await fixture();
  Object.assign(profile,{style:"natural",routine:[0,0,-5]});
  expect(view()["attacks-table"].groups.find(g=>g.id==="natural").rows[0].cells.sequence.text).toBe("+9 / +9 / +4");
  Object.assign(profile,{style:"bow",range:80});
  system.magic.bow=true;
  add("Ammo000000000001","gear",{kind:"weapon",contentId:"weapon-arrows",quantity:2,carried:true});
  add("Ammo000000000002","gear",{kind:"weapon",contentId:"weapon-arrows",quantity:3,carried:true,identified:false});
  const buff=add("Aura000000000001","buff",{enabled:true,technique:{template:"buff",uses:3,cl:4,fail:{rounds:5,condition:"shaken"}}});
  actor.getFlag=(_,key)=>key===`techniqueUses.${buff.id}`?{ids:["spent"],rest:null}:undefined;
  const result=view(),row=result["buffs-grouped"].groups.find(g=>g.id==="temp").rows[0].cells;
  expect(weapon(result).ammo.text).toContain("(40)");
  expect(weapon(result).ammo.text).not.toContain("(60)");
  expect(row.uses.text).toBe("2 / 3");
  expect(row.level.text).toBe("CL 4");
  expect(row.duration.text).toBe("5 rounds");
  buff.system.identified=false;
  await expect(row.trigger.run()).rejects.toThrow();
});

it("keeps unmodeled markers separate from approved conditions, immunity and hidden items",async()=>{
  const {view,add,system}=await fixture();
  const send=vi.spyOn(requests,"sendRequest").mockResolvedValue(undefined);
  system.house.entries.push({kind:"suppress",when:"always",target:"shaken",amount:0,type:"luck",ability:"str",reason:"Ward"});
  add("Hidden0000000001","buff",{enabled:true}).visible=false;
  add("Sealed0000000001","buff",{enabled:true,identified:false});
  const buff=add("Bless00000000001","buff",{enabled:false});
  const initial=view();
  expect(JSON.stringify(initial)).not.toMatch(/Hidden000|Sealed000/);
  expect(initial.conditions.fields.shaken).toMatchObject({text:"Immune",disabled:true});
  await initial.conditions.fields.confused.run();
  expect(view().conditions.fields.confused.active).toBe(true);
  expect(send).not.toHaveBeenCalled();
  await view().conditions.fields.prone.run();
  expect(send.mock.calls[0][1]).toMatchObject({enabled:true,edit:{kind:"condition",key:"prone"}});
  const toggle=view()["buffs-grouped"].groups.flatMap(g=>g.rows)[0].cells.enabled;
  await toggle.run();
  expect(send.mock.calls[1][1]).toMatchObject({enabled:true,edit:{kind:"buff",key:buff.id}});
  buff.visible=false;
  await expect(toggle.run()).rejects.toThrow();
  expect(send).toHaveBeenCalledTimes(2);
  expect(buff.update).not.toHaveBeenCalled();
});

it("settles free conditions through a reversible timer before-image and preserves unrelated timers",async()=>{
  const {view,system}=await fixture(true);
  const existing={id:"Timer00000000002",kind:"condition",key:"blind",level:1,end:120};
  system.timed.entries.push(existing);
  vi.spyOn(ledger,"commit").mockImplementation(async(domain,_,build)=>{
    expect(domain).toBe("routine");
    const {steps,validateStep}=build([]);
    expect(steps[0].before.timers).toEqual(system.timed.entries);
    validateStep(0);
    system.timed.entries=steps[0].after.timers;
    validateStep(1);
  });
  await view().conditions.fields.prone.run();
  expect(system.timed.entries).toEqual([existing,expect.objectContaining({kind:"condition",key:"prone",end:16})]);
  await view().conditions.fields.prone.run();
  expect(system.timed.entries).toEqual([existing]);
});
