import { afterEach, expect, it, vi } from "vitest";
import { character } from "../src/character/actor";
import { newRings, planBooks } from "../src/character/growth-spells";
import { allowance, derive, planLevel, rankBudget } from "../src/character/rules";
import { revert, wizard } from "../src/character/wizard";
import { initialSurvival } from "../src/depth/rules";
import { byId, liveSpells } from "../src/spells/catalog";
import { drainedLevels, replaceCombatSizes } from "../src/character/stature";

const step=(job,die,extra={})=>({job,die,ranks:{},feats:[],choice:"",variants:[],...extra});
const build=(...steps)=>({version:1,race:"human",flexible:"str",
  scores:{str:11,dex:12,con:12,int:14,wis:12,cha:14},steps});
const emptyRow={known:[],prepared:[],spent:[]};
afterEach(()=>{replaceCombatSizes(new Map());vi.unstubAllGlobals();});

it("keeps past favored bonuses when multiclassing but grants the current level only one reward",()=>{
  const first=planLevel(build(),step("fighter",10,{fcb:"hp"}));
  expect(derive(first).values.hp).toBe(12);
  expect(allowance(first,"fighter",undefined,"skill")).toBe(6);
  const second=planLevel(first,step("fighter",6,{fcb:"skill",ranks:{climb:2,swim:2,perception:2}}));
  expect(derive(second).values.hp).toBe(19);
  expect(rankBudget(derive(second),true)).toBe(11);
  expect(()=>planLevel(second,step("wizard",4,{choice:"familiar",fcb:"hp"}))).toThrow("step");
  const variant=step("wizard",4,{choice:"familiar",fcb:"variant",fcbNote:"GM review"});
  const third=planLevel({...second,race:"halfElf"},variant);
  expect(derive(third).values.hp).toBe(24);
  expect(()=>planLevel(third,step("barbarian",7,{boost:"dex",fcb:"skill"}))).toThrow("step");
});

it("queues legal wizard circles without mutating prepared, spent or historical rows",()=>{
  const first=step("wizard",6,{choice:"familiar"});
  const middle=step("wizard",4);
  const before=derive(build(first,middle)), after=derive(build(first,middle,step("wizard",4)));
  const low={...emptyRow,known:["magic-missile"],prepared:["magic-missile"],spent:[{id:"old",spell:"magic-missile"}]};
  const books={"wizard-1":low};
  expect(newRings(before,after,books).map(row=>row.key)).toEqual(["wizard-0","wizard-1","wizard-2"]);
  const invisibility=byId.get("invisibility");
  const result=planBooks(before,after,books,[{key:"wizard-2",spell:invisibility}]);
  expect(result.book).toEqual({"wizard-1":low,"wizard-2":{known:["invisibility"]}});
  expect(result.refs).toEqual([{use:"wizard-2:known",contentId:"invisibility"}]);
  expect(books).toEqual({"wizard-1":low});
  for (const offer of [{key:"wizard-1",spell:byId.get("magic-missile")},
    {key:"wizard-2",spell:{...invisibility}},{key:"wizard-2",spell:byId.get("magic-missile")}]) {
    expect(()=>planBooks(before,after,books,[offer])).toThrow("Conflict");
  }
  const lower=planBooks(before,after,books,[{key:"wizard-1",spell:byId.get("shield")}]);
  expect(lower.book["wizard-1"]).toEqual({...low,known:["magic-missile","shield"]});
  expect(books["wizard-1"]).toEqual(low);
});

it("uses the current spontaneous known limit, not the number of daily slots",()=>{
  const before=derive(build()), after=derive(build(step("bard",8)));
  const offered=liveSpells().filter(spell=>spell.bindings.some(b=>b.book==="bard" && b.level===1))
    .slice(0,3).map(spell=>({key:"bard-1",spell}));
  expect(offered).toHaveLength(3);
  const known=planBooks(before,after,{},offered.slice(0,2)).book["bard-1"].known;
  expect(known).toEqual(offered.slice(0,2).map(p=>p.spell.id));
  expect(()=>planBooks(before,after,{},offered)).toThrow("spellList");
});

function fixture(initial,books={}) {
  const gm={id:"gm",isGM:true,active:true};
  const confirm=vi.fn(async()=>true), input=vi.fn();
  const actor={id:"pc",uuid:"Actor.pc",type:"character",name:"Test",isOwner:true,isToken:false,items:[],
    getFlag:()=>undefined,
    system:{build:initial,spellSlots:structuredClone(books),hp:{value:10,max:10,temp:0},
      magic:{},wallet:{gp:0,sp:0,pp:0,cp:0},battle:{level:1},survival:structuredClone(initialSurvival),
      extensions:{pools:{},tracks:{}},lastRest:null,rulings:null},
    toObject(){return {system:structuredClone(this.system)}}
  };
  vi.stubGlobal("game",{user:gm,users:new Map([[gm.id,gm]]),actors:new Map([[actor.id,actor]]),combats:[],packs:new Map(),
    settings:{get:(_,key)=>key==="labGM"?gm.id:key==="house"?{entries:[]}:undefined},socket:{connected:true},
    i18n:{lang:"en",localize:key=>key}});
  vi.stubGlobal("foundry",{utils:{escapeHTML:s=>s.replaceAll("<","&lt;").replaceAll(">","&gt;")},
    applications:{api:{DialogV2:{confirm,input}}}});
  vi.stubGlobal("ui",{notifications:{warn:vi.fn()}});
  const refreshMax=()=>{actor.system.hp.max=Math.max(1,character(actor).values.hp-5*drainedLevels(actor));};
  refreshMax();
  actor.update=vi.fn(async patch=>{
    actor.system.build.steps=structuredClone(patch["system.build.steps"]);
    actor.system.hp.value=patch["system.hp.value"];
    for (const [path,value] of Object.entries(patch)) {
      if (path==="system.==spellSlots") actor.system.spellSlots=structuredClone(value);
      if (!path.startsWith("system.spellSlots.")) continue;
      const [key,field]=path.split(".").slice(2);
      if (key.startsWith("-=")) delete actor.system.spellSlots[key.slice(2)];
      else if (field==="-=known") delete actor.system.spellSlots[key].known;
      else (actor.system.spellSlots[key]??={}).known=structuredClone(value);
    }
    refreshMax();
    return actor;
  });
  return {actor,input,confirm,gm,refreshMax};
}

it("restores the original book in the same revert patch and refuses to overwrite a subsequent edit",async()=>{
  const first=step("wizard",6,{choice:"familiar"}), rest=step("wizard",4);
  const before={"wizard-1":{known:["magic-missile"]}};
  const after={...before,"wizard-2":{known:["invisibility"]}};
  const {actor,confirm}=fixture(build(first,rest,step("wizard",4)),after);
  const sys=actor.system;
  sys.build.steps.at(-1).undo={hp:6,after:10,bookBefore:before,bookAfter:JSON.stringify(after),
    daily:JSON.stringify([sys.spellSlots,sys.lastRest,sys.extensions,sys.rulings])};
  confirm.mockImplementationOnce(async()=>{
    sys.spellSlots["wizard-2"].known.push("scorching-ray");
    return true;
  });
  await expect(revert(actor)).rejects.toThrow("Conflict");
  expect(actor.update).not.toHaveBeenCalled();
  expect(sys.spellSlots["wizard-2"].known).toEqual(["invisibility","scorching-ray"]);
  sys.spellSlots=structuredClone(after);
  await revert(actor);
  expect(actor.update).toHaveBeenCalledOnce();
  const patch=actor.update.mock.calls[0][0];
  expect(patch["system.hp.value"]).toBe(6);
  // Accept the older whole-book patch and the targeted deletion used by the current writer.
  if ("system.==spellSlots" in patch) expect(patch["system.==spellSlots"]).toEqual(before);
  else expect(patch["system.spellSlots.-=wizard-2"]).toBeNull();
  expect(sys.spellSlots).toEqual(before);
  expect(sys.build.steps).toHaveLength(2);
});

it("hints when a multiclass level cannot receive the bonus and preserves the existing wizard entry and authority",async()=>{
  const {actor,input,confirm,gm}=fixture(build(step("fighter",10,{fcb:"hp"})));
  input.mockResolvedValueOnce({job:"rogue"}).mockResolvedValueOnce({die:5});
  await wizard(actor);
  expect(input.mock.calls[1][0].content).toContain("No favored class bonus for this multiclass level");
  expect(actor.system.build.steps[0].fcb).toBe("hp");
  expect(actor.system.build.steps[1]).not.toHaveProperty("fcb");
  expect(confirm).toHaveBeenCalledOnce();
  gm.isGM=false;
  await expect(wizard(actor)).rejects.toThrow();
  expect(input).toHaveBeenCalledTimes(2);
});

it("names an old manual attack scheme as escaped text during strength-increase review",async()=>{
  const {actor,input,confirm}=fixture(build(step("fighter",10),step("fighter",6),step("fighter",6)));
  actor.system.loadout={active:"",bab:0,bypass:"none",profiles:[
    {id:"FixtureAttack001",name:"Sword <old>",style:"main",ability:"manual",bonus:2,type:"slashing",
      enhancement:0,tags:[],count:1,faces:8,flat:1,threshold:19,multiplier:2,reach:5,minimum:5,range:0,parts:[]}
  ]};
  const stored=actor.toObject();
  actor.toObject=()=>structuredClone(stored);
  actor.system.loadout={active:"",bab:0,bypass:"none",profiles:[]};
  input.mockResolvedValueOnce({job:"fighter"}).mockResolvedValueOnce({die:6,boost:"str"});
  confirm.mockResolvedValueOnce(false);
  await wizard(actor);
  const [{content}]=confirm.mock.calls[0];
  expect(content).toContain("review these manual attack schemes");
  expect(content).toContain("Sword &lt;old&gt;");
  expect(content).not.toContain("Sword <old>");
  expect(actor.update).not.toHaveBeenCalled();
});

it.each([[1,7,14,20],[4,1,5,5]])("levels up and reverts with %i active combat negative levels",async(count,hp,expected,max)=>{
  const {actor,input,confirm,refreshMax}=fixture(build(step("fighter",10),step("fighter",6)));
  replaceCombatSizes(new Map(),new Map([[actor.uuid,count]]));
  actor.system.hp.value=hp;refreshMax();
  const initialMax=actor.system.hp.max;
  input.mockResolvedValueOnce({job:"fighter"}).mockResolvedValueOnce({die:6});
  await wizard(actor);
  expect(actor.system.hp.value).toBe(expected);
  expect(actor.system.hp.max).toBe(max);
  expect.soft(confirm.mock.calls[0][0].content).toContain(`HP ${max} · AC`);
  await revert(actor);
  expect(confirm.mock.calls.at(-1)[0].content).toContain(`HP ${initialMax} · AC`);
  expect(actor.system.hp.value).toBe(hp);
  expect(actor.system.build.steps).toHaveLength(2);
});

it("starts the fourth-level ability control blank and does not save without a choice",async()=>{
  const {actor,input,confirm}=fixture(build(step("fighter",10),step("fighter",6),step("fighter",6)));
  input.mockResolvedValueOnce({job:"fighter"}).mockResolvedValueOnce({die:6});
  await wizard(actor);
  expect(input.mock.calls[1][0].content).toContain('name="boost" value=""');
  expect(confirm).not.toHaveBeenCalled();
  expect(actor.update).not.toHaveBeenCalled();
  expect(ui.notifications.warn).toHaveBeenCalledWith(expect.stringContaining("choose one permanent ability increase with +"));
});

it("adds first wizard cantrips on saving even with an empty draft, and reverts the book atomically",async()=>{
  const {actor,input}=fixture(build(step("fighter",10)));
  input.mockResolvedValueOnce({job:"wizard"}).mockResolvedValueOnce({die:4,choice:"familiar"});
  await wizard(actor);
  expect(actor.system.spellSlots["wizard-0"].known).toContain("light");
  expect(actor.system.spellSlots["wizard-0"]).not.toHaveProperty("prepared");
  await revert(actor);
  expect(actor.system.spellSlots).toEqual({});
});

it("does not save first-level cantrips after a source ban changes the reviewed book",async()=>{
  const {actor,input,confirm}=fixture(build(step("fighter",10)));
  const policy={disabledPacks:[],disabledBooks:[],bans:[]};
  const get=game.settings.get;
  game.settings.settings=new Map([["pf1-reborn.governance",{}]]);
  game.settings.get=(scope,key)=>key==="governance"?policy:get(scope,key);
  input.mockResolvedValueOnce({job:"wizard"}).mockResolvedValueOnce({die:4,choice:"familiar"});
  confirm.mockImplementationOnce(async()=>{
    policy.bans.push({kind:"content",id:"light",reason:"Campaign rule"});
    return true;
  });
  await expect(wizard(actor)).rejects.toThrow("Conflict");
  expect(actor.update).not.toHaveBeenCalled();
  expect(actor.system.spellSlots).toEqual({});
});
