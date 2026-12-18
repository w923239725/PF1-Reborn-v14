import {afterEach, expect, it, vi} from "vitest";
import {character} from "../src/character/actor";
import {derive} from "../src/character/rules";
import {total} from "../src/economy/pricing";
import {loadMode, payCoins, previewLoad, walletAfter} from "../src/quarter/load";
import {burden} from "../src/quarter/state";

vi.mock("../src/quarter/state",async actual=>({...await actual(),burden:vi.fn(()=>0)}));
afterEach(()=>{
  vi.unstubAllGlobals();
  vi.mocked(burden).mockReset().mockReturnValue(0);
});

const wallet=(cp=0,gp=0,sp=0,pp=0)=>({pp,gp,sp,cp});
const setting=mode=>vi.stubGlobal("game",{settings:{get:(_scope,key)=>key==="loadMode"?mode:undefined}});

it("defaults safely and makes automatic change outside strict mode",()=>{
  vi.stubGlobal("game",{settings:{get:()=>{throw new Error("Unregistered");}}});
  expect(loadMode()).toBe("light");
  expect(walletAfter(wallet(2000),-1)).toEqual(wallet(9,9,9,1));
  setting("off");
  expect(payCoins(wallet(2000),wallet(99),1)).toEqual([wallet(9,9,9,1),wallet(0,1)]);
});

it("keeps physical coins in strict mode, breaking one coin only if an exact payment is unavailable",()=>{
  setting("strict");
  const coppers=wallet(2000);
  expect(walletAfter(coppers,-1)).toEqual(wallet(1999));
  expect(walletAfter(coppers,100)).toEqual(wallet(2000,1));
  expect(walletAfter(wallet(80,1,0,1),-1095)).toEqual(wallet(85));
  const sender=wallet(60,2),recipient=wallet(98);
  const [left,received]=payCoins(sender,recipient,150);
  expect(left).toEqual(wallet(10,1));
  expect(received).toEqual(wallet(148,1));
  expect(total(left)+total(received)).toBe(total(sender)+total(recipient));
  expect(payCoins(wallet(0,0,1),wallet(98),1)).toEqual([wallet(9),wallet(99)]);
  expect(coppers).toEqual(wallet(2000));
  expect(sender).toEqual(wallet(60,2));
  expect(recipient).toEqual(wallet(98));
  expect(()=>payCoins(sender,recipient,261)).toThrow("funds");
  expect(()=>payCoins(sender,recipient,-1)).toThrow("amount");
});

const build={version:1,race:"human",flexible:"int",scores:{str:10,dex:20,con:10,int:10,wis:10,cha:10},
  steps:[{job:"fighter",die:10,ranks:{},feats:[],variants:[],choice:""}]};
const gear=(weight,quantity,carried=true)=>({type:"gear",system:{kind:"gear",weight,quantity,carried,equipped:false}});
it("preserves the light-load boundary when public coins contribute 32.02 pounds",()=>{
  const enc=derive(build,{wallet:wallet(49),gear:[],extraWeight:32.02}).enc;
  expect(enc).toMatchObject({weight:33,category:"light"});
});
async function carrier(system,items) {
  vi.stubGlobal("foundry",{abstract:{TypeDataModel:class{}},data:{fields:{}}});
  const {CreatureData}=await import("../src/models");
  const raw={wallet:wallet(50),magic:{bow:false,enhancement:0},hp:{value:10,max:10},speed:30,
    ac:15,defenses:{touch:15,flat:10},attack:{base:0},battle:{reach:5,minimum:5},
    damage:{count:1,faces:6,flat:0},extensions:{tracks:{},pools:{}},spellSlots:{},...system};
  const actor={id:"carrier",uuid:"Actor.carrier",type:system.build?"character":"npc",items,system:structuredClone(raw)};
  game.actors=new Map([[actor.id,actor]]);
  return {actor,prepare:()=>CreatureData.prototype.prepareDerivedData.call({parent:actor,_source:raw})};
}

it("uses the same current weight in PC model and cache, while a preview replaces the public share",async()=>{
  setting("light");
  const items=[gear(16,2),gear(100,1,false)];
  const {actor,prepare}=await carrier({build},items);
  const initial=character(actor);
  expect(initial.enc).toMatchObject({weight:33,category:"light"});
  expect(character(actor)).toBe(initial);
  vi.mocked(burden).mockReturnValue(1);
  prepare();
  const medium=character(actor);
  expect(medium.enc).toMatchObject({weight:34,category:"medium",penalty:3,cap:3});
  expect(actor.system).toMatchObject({speed:20,ac:13});
  expect(character(actor)).toBe(medium);
  vi.mocked(burden).mockClear();
  expect(previewLoad(actor,0)).toEqual({weight:33,light:33,band:"light"});
  expect(previewLoad(actor,34)).toEqual({weight:67,light:33,band:"heavy"});
  expect(burden).not.toHaveBeenCalled();
  vi.mocked(burden).mockReturnValue(68);
  expect(character(actor).values.speed).toBe(0);
  setting("off");
  prepare();
  expect(character(actor).enc).toMatchObject({weight:0,category:"light",penalty:0,money:50});
  expect(actor.system).toMatchObject({speed:30,ac:15});
  expect(derive(build,{wallet:wallet(2000),gear:[]}).enc).toMatchObject({weight:40,category:"medium"});
});

it("calculates a bound mount from its own Strength, gear, coins and quadruped size",async()=>{
  setting("strict");
  const {actor,prepare}=await carrier({masterLink:{kind:"mount",master:"rider"},npcScores:{str:10,dex:20},
    stature:{base:"large",shape:"long"},speed:50},[gear(41,1)]);
  vi.mocked(burden).mockReturnValue(70);
  expect(previewLoad(actor,0)).toEqual({weight:42,light:99,band:"light"});
  expect(previewLoad(actor,70)).toEqual({weight:112,light:99,band:"medium"});
  prepare();
  expect(actor.system).toMatchObject({speed:35,ac:13,defenses:{touch:13,flat:10}});
  vi.mocked(burden).mockReturnValue(0);
  prepare();
  expect(actor.system).toMatchObject({speed:50,ac:15});
  actor.system.masterLink.suspended=true;
  expect(()=>previewLoad(actor,0)).toThrow("carrier");
});

it("uses the companion progression rather than an NPC's manual Strength for a bound pack animal",async()=>{
  setting("light");
  const {actor,prepare}=await carrier({masterLink:{kind:"companion",master:"rider",growth:4,rank:1},
    npcScores:{str:5}},[gear(42,1)]);
  expect(previewLoad(actor,0)).toEqual({weight:43,light:43,band:"light"});
  vi.mocked(burden).mockReturnValue(1);
  prepare();
  expect(actor.system.speed).toBe(35);
});
