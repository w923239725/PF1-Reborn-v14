import { afterEach, expect, it, vi } from "vitest";
import { emptyPolicy } from "../src/governance/policy";
import * as exploration from "../src/ux/exploration";
import * as requests from "../src/ux/requests";
import * as intents from "../src/lab/intents";
import * as casting from "../src/spells/cast";

afterEach(()=>{vi.restoreAllMocks();vi.unstubAllGlobals();});

async function fixture(gm=true) {
  const director={id:"gm",active:true,role:4,isGM:true},player={id:"pc",active:true,role:1,isGM:false};
  const user=gm?director:player,policy=emptyPolicy();
  const items=Object.assign([],{get:id=>items.find(i=>i.id===id)});
  const slots={
    "wizard-3":{capacity:3,known:["haste","fireball"],prepared:["haste","fireball"],spent:[]},
    "cleric-1":{capacity:2,prepared:["bless"],special:"bless",spent:[]}
  };
  const actor={id:"Actor12345678901",uuid:"Actor.Actor12345678901",type:"character",visible:true,isOwner:true,items,
    name:"Caster",testUserPermission:()=>true,getFlag:()=>undefined,
    system:{battle:{level:7,dc:17},npcScores:{int:18,wis:14},spellSlots:slots,hp:{value:20,max:20}},
    toObject(){return {system:structuredClone(this.system)};},
    update:vi.fn(async patch=>{
      for (const [path,list] of Object.entries(patch)) {
        const [,key,field]=/^system\.spellSlots\.([\w-]+)\.(prepared|known|special|metamagic)$/.exec(path);
        slots[key][field]=list;
      }
      return actor;
    })};
  const scene={id:"scene",tokens:[]};
  scene.tokens.get=id=>scene.tokens.find(t=>t.id===id);
  const token={id:"token",actor,actorId:actor.id,actorLink:true,parent:scene,object:{isVisible:true}};
  scene.tokens.push(token);
  vi.stubGlobal("CONST",{USER_ROLES:{GAMEMASTER:4}});
  vi.stubGlobal("foundry",{documents:{Combat:class{}},utils:{escapeHTML:String}});
  vi.stubGlobal("game",{ready:true,user,users:new Map([["gm",director],["pc",player]]),socket:{connected:true},
    scenes:Object.assign([scene],{active:scene}),actors:new Map([[actor.id,actor]]),combats:[],packs:new Map(),
    time:{worldTime:0},i18n:{lang:"en",localize:key=>key.split(".").at(-1)},
    settings:{settings:new Map([["pf1-reborn.governance",true]]),get:(_,key)=>({labGM:"gm",governance:policy})[key]}});
  const {spellWidgets}=await import("../src/sheet/spells");
  const ctx={actor,items,gm,viewer:user,editable:true,mode:"free",verify:vi.fn(),say:(_,en)=>en,refresh:vi.fn(),
    roll:vi.fn(),browse:vi.fn()};
  const view=()=>spellWidgets(ctx)["spellbook-rings"];
  const ring=id=>view().groups.find(g=>g.id===id);
  return {ctx,view,ring,slots,policy,actor,token};
}

it("separates caster progressions, keeps locked circles and rolls the matching book's CL and focus",async()=>{
  const {ctx,view,ring}=await fixture();
  ctx.hero={levels:{cleric:1,wizard:5},mods:{wis:2,int:4},score:{wis:14,int:18},rules:[],features:[]};
  const {groups,books}=view();
  expect(groups).toHaveLength(20);
  expect(groups.filter(g=>g.book==="cleric").map(g=>g.id)).toEqual(Array.from({length:10},(_,i)=>`cleric-${i}`));
  expect(ring("cleric-9").summary).toMatch(/Low ability.*Class level too low/);
  const wizard=books.find(b=>b.id==="wizard");
  expect([wizard.fields.close.text,wizard.fields.medium.text,wizard.fields.long.text]).toEqual(["35 ft","150 ft","600 ft"]);
  await wizard.fields.concentration.run();
  await books.find(b=>b.id==="cleric").fields.cl.run();
  expect(ctx.roll.mock.calls.map(([,bonus])=>bonus)).toEqual([9,1]);
  const group=ring("wizard-3");
  expect(group.summary).toContain("DC 17");
  expect(group.rows.map(r=>r.cells.name.text)).toEqual(["Fireball","Haste"]);
  const fields=group.rows[0].cells;
  expect(fields.range.text).toContain("600 ft");
  expect(fields.components.text).toContain("V, S, M");
  expect(fields.school.text).toBe("evocation");
  group.tools.add.run();
  expect(ctx.browse).toHaveBeenCalledWith("spell","wizard",3);
});

it("never reassigns restricted, expended or metamagic slots when adjusting an ordinary preparation",async()=>{
  const {ring,slots,actor}=await fixture();
  const row=slots["cleric-1"],cells=ring("cleric-1").rows[0].cells;
  await cells.increase.run();
  expect(actor.update).toHaveBeenCalledExactlyOnceWith({"system.spellSlots.cleric-1.prepared":["bless","bless"]});
  await expect(cells.increase.run()).rejects.toThrow("Conflict");
  const decrease=ring("cleric-1").rows[0].cells.decrease.run;
  row.spent.push({id:"cast",spell:"bless"});
  await expect(decrease()).rejects.toThrow("Conflict");
  const locked=ring("cleric-1");
  expect(locked.summary).toContain("Daily 2 / 2 · Restricted +0/1");
  expect(locked.rows[0].cells.decrease).toBeUndefined();
  expect(locked.tools.settings).toBeUndefined();
  slots["wizard-3"].metamagic=[{spell:"resist-energy",meta:["extend"]}];
  expect(ring("wizard-3").rows.every(r=>!r.cells.increase)).toBe(true);
  expect(actor.update).toHaveBeenCalledTimes(1);
});

it("keeps cantrip receipts and routes a player preparation through GM review without writing locally",async()=>{
  const {ring,slots,actor}=await fixture(false);
  slots["wizard-0"]={capacity:3,prepared:["detect-magic"],known:["detect-magic"],spent:[{id:"undo",spell:"detect-magic"}]};
  const send=vi.spyOn(requests,"sendRequest").mockResolvedValue(undefined);
  const row=ring("wizard-0").rows[0];
  expect(row.cells.count.text).toContain("∞");
  await row.cells.increase.run();
  expect(send).toHaveBeenCalledWith("spell-preparation",expect.objectContaining({book:"wizard",level:0,delta:1}),expect.any(String));
  expect(actor.update).not.toHaveBeenCalled();
  expect(slots["wizard-0"].spent).toHaveLength(1);
});

it("keeps restricted history anonymous and lets only a GM clear its unspent copies without changing other slots",async()=>{
  const {ring,policy,slots}=await fixture();
  foundry.applications={api:{DialogV2:{confirm:vi.fn(async()=>true)}}};
  policy.bans.push({kind:"content",id:"fireball",reason:""});
  const row=ring("wizard-3").rows[0];
  expect(row.cells.name.text).toContain("Restricted");
  expect(row.cells.cast).toBeUndefined();
  expect(row.cells.increase).toBeUndefined();
  await row.cells.decrease.run();
  expect(slots["wizard-3"]).toEqual({capacity:3,known:["haste"],prepared:["haste"],spent:[]});
  policy.bans.push({kind:"content",id:"class-cleric",reason:""});
  const locked=ring("cleric-1");
  expect(locked.summary).toContain("disabled");
  expect(locked.rows[0].cells.cast).toBeUndefined();
  await locked.rows[0].cells.decrease.run();
  expect(slots["cleric-1"]).toMatchObject({special:"",prepared:[]});
  const player=await fixture(false);
  player.policy.bans.push({kind:"content",id:"fireball",reason:""});
  expect(player.ring("wizard-3").rows[0].cells.decrease).toBeUndefined();
});

it("excludes sealed references and banned spell identities and rejects old commands after a policy change",async()=>{
  const {ring,policy,actor}=await fixture();
  actor.items.push({type:"spell",id:"sealed",parent:actor,visible:true,testUserPermission:()=>true,
    system:{identified:false,contentId:"grease"}});
  const old=ring("wizard-3").rows[0].cells.cast.run;
  policy.bans.push({kind:"content",id:"fireball",reason:""});
  expect(JSON.stringify(ring("wizard-3"))).not.toMatch(/fireball/i);
  await expect(old()).rejects.toThrow("Conflict");
  actor.system.spellSlots["wizard-1"]={capacity:1,prepared:[],spent:[]};
  expect(ring("wizard-1").rows).toEqual([]);
});

it.each([false,true])("uses exact spell and class for exploration, own turn and stale turn (GM %s)",async gm=>{
  const {ring,ctx,actor,token}=await fixture(gm);
  const outside=vi.spyOn(exploration,"explore").mockResolvedValue(undefined);
  const cast=vi.spyOn(casting,"castMenu").mockResolvedValue(undefined);
  const ask=vi.spyOn(intents,"sendIntent").mockResolvedValue(undefined);
  const command=()=>ring("wizard-3").rows[0].cells.cast.run;
  const choice={kind:"spell",book:"wizard",level:3,spell:"fireball"};
  const first=command();
  await first();
  expect(outside).toHaveBeenCalledWith(actor,choice);
  const combatant={id:"owner",actor,token};
  game.combat={id:"battle",started:true,active:true,round:1,turn:0,combatant,turns:[combatant],
    getFlag:(_,key)=>key==="turnTracker"?"enabled":undefined};
  game.combats.push(game.combat);
  await expect(first()).rejects.toThrow("StaleTurn");
  ctx.mode="turn";
  const current=command();
  await current();
  if (gm) expect(cast).toHaveBeenCalledWith(expect.objectContaining({actor}),"manual","fireball",false,{book:"wizard",variant:undefined});
  else expect(ask).toHaveBeenCalledWith(actor,expect.objectContaining(choice));
  game.combat.round++;
  await expect(current()).rejects.toThrow("StaleTurn");
  ctx.mode="waiting";
  expect(command()).toBeUndefined();
});
