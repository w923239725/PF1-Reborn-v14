import { afterEach, describe, expect, it, vi } from "vitest";
import { resolveAttack } from "../src/rules/attack";
import { active, chargePath, heal, opposed, penalty, reactionAllowed, spellDamage,
  swiftRound, tacticalModifiers } from "../src/rules/encounter";
import { canReact, events, participants, pending, slots, statuses, tactics } from "../src/lab/battle-state";
import { change, closeManually, commit, reverse } from "../src/lab/battle-ledger";
import { activeTurn } from "../src/lab/turn";
import { remaining } from "../src/lab/settlement";
import { runCommand, signature } from "../src/lab/battle";
import * as attackUI from "../src/lab/attack";
import { stamp } from "../src/character/actor";
import { writeHealth } from "../src/lab/health-write";
import { castMenu, checkMenu } from "../src/spells/cast";
import { byId, spells } from "../src/spells/catalog";
import { registerContentPack } from "../src/governance/registry";
import { supplements } from "../src/spells/schema";
import { energyTypes } from "../src/rules/mitigation";
import { liveGrants, bonuses, pools, pool } from "../src/spells/effects";
import { afterTemporary, consume } from "../src/rules/pools";
import { touchModifier } from "../src/spells/profile";
import { stacked } from "../src/spells/engine";
import { slot, spontaneous } from "../src/spells/books";
import { useDevice } from "../src/spells/cast";
import { deviceAction, devices } from "../src/spells/consumable";
import { basic } from "../src/economy/pricing";
import { initGuards } from "../src/governance/guards";
import { images, targetBonuses } from "../src/defense/state";
import { combatView, setCombat } from "../src/defense/service";

afterEach(() => vi.unstubAllGlobals());

it("materializes a new synthetic actor once and uses token deltas after an inherited HP rollback", async () => {
  const token = { actorLink: false, toObject: () => ({ delta: null }), update: vi.fn() };
  token.id="token";token.parent={tokens:new Map([[token.id,token]])};
  const actor = { token, isToken: true, update: vi.fn() };
  token.actor = actor;
  const damage = { "system.hp.value": 7, "flags.pf1-reborn.m1Head": "first" };
  await writeHealth(token, actor, damage);
  expect(actor.update).toHaveBeenCalledWith(damage);
  token.toObject = () => ({ delta: { system: { hp: {} } } });
  await writeHealth(token, actor, { "system.hp.-=value": null });
  await writeHealth(token, actor, damage);
  expect(actor.update).toHaveBeenCalledTimes(1);
  expect(token.update.mock.calls).toEqual([[{ "delta.system.hp.-=value": null }],
    [{ "delta.system.hp.==value": 7, "delta.flags.pf1-reborn.m1Head": "first" }]]);
  expect(() => writeHealth(token, { ...actor }, damage)).toThrow("Conflict");
  actor.isToken = false;
  expect(() => writeHealth(token, actor, damage)).toThrow("Conflict");
  actor.isToken = true;
  actor.token = {};
  expect(() => writeHealth(token, actor, damage)).toThrow("Conflict");
  actor.token = token;
  token.toObject = () => ({ delta: null });
  expect(() => writeHealth(token, actor, { "system.hp.-=value": null })).toThrow("Conflict");
  expect(actor.update).toHaveBeenCalledTimes(1);
  expect(token.update).toHaveBeenCalledTimes(2);
});

function encounter(n = 3) {
  const gm = { id: "gm", active: true, isGM: true };
  const scene = { grid: { size: 100, distance: 5, type: 1 }, walls: { size: 0 }, regions: new Map(), levels: { size: 1 } };
  const storage = { turnTracker: "test" };
  function doc(flags) {
    return {
      getFlag: (_, key) => flags[key],
      update: vi.fn(async function(patch) {
        for (const [key, value] of Object.entries(patch)) {
          if (key.startsWith("system.hp.")) this.system.hp[key.slice(10)] = value;
          else if (key.startsWith("system.spellSlots.")) this.system.spellSlots[key.split(".").at(-1)] = structuredClone(value);
          else flags[key.slice("flags.pf1-reborn.".length)] = structuredClone(value);
        }
        return this;
      })
    };
  }
  const turns = Array.from({ length: n }, (_, i) => {
    const actor = { ...doc({}), id: String(i), uuid: `Actor.${i}`, system: {
      hp: { value: 10, temp: i === 1 ? 3 : 0, max: 12 }, spellSlots: {},
      battle: { level: 6, dc: 17, sr: 0, ref: 7, slots: 2, reflexes: false, opportunities: 1, threatens: true }
    } };
    const token = { id: `T${i}`, actor, parent: scene, actorLink: true, x: i * 100, y: 0,
      disposition: i % 2 ? -1 : 1, width: 1, height: 1, elevation: 0 };
    return { id: `C${i}`, actor, token };
  });
  const combat = { ...doc(storage), id: "encounter", round: 1, turn: 0, started: true, active: true,
    combatant: turns[0], turns };
  scene.tokens=new Map(turns.map(p=>[p.token.id,p.token]));
  vi.stubGlobal("game", { combat, user: gm, socket: { connected: true }, settings: { get: () => gm.id },
    users: new Map([[gm.id, gm]]), scenes: { active: scene }, i18n: { localize: k => k } });
  vi.stubGlobal("CONST", { GRID_TYPES: { SQUARE: 1 } });
  vi.stubGlobal("foundry", { utils: { randomID: () => "unique" } });
  return { c: combat, turns, storage };
}

it.each(["deleted","replaced"])("rejects %s synthetic tokens at preview and write time",kind=>{
  const {c,turns}=encounter();
  const p=turns[1],{token,actor}=p;
  actor.isToken=true;actor.token=token;token.actorLink=false;
  const initial=signature(activeTurn());
  const replacement={...token};
  if(kind==="deleted")token.parent.tokens.delete(token.id);
  else token.parent.tokens.set(token.id,replacement);
  expect(participants(c)).not.toContain(p);
  expect(()=>writeHealth(token,actor,{"system.hp.value":0})).toThrow("Conflict");
  expect(actor.update).not.toHaveBeenCalled();
  if(kind==="replaced")p.token=actor.token=replacement;
  expect(signature(activeTurn())).not.toBe(initial);
});
it("does not apply reserved damage to a replacement with the same ID, UUID and HP",async()=>{
  const {c,turns}=encounter();
  const p=turns[1],{token,actor}=p;
  actor.isToken=true;actor.token=token;token.actorLink=false;
  token.delta={toObject:()=>({system:actor.system})};
  const e={id:"swap",phase:"done",kind:"strike",gm:"gm",source:"C0",targets:[p.id],clock:{round:1,turn:0},
    changes:[change(p,{value:6,temp:3})],summary:"test"};
  const update=c.update;
  c.update=async patch=>{
    const result=await update.call(c,patch);
    p.token=actor.token={...token,toObject:()=>({delta:null})};
    token.parent.tokens.set(token.id,p.token);
    return result;
  };
  await expect(commit(activeTurn(),e)).rejects.toThrow("Pending");
  expect(actor.update).not.toHaveBeenCalled();
  expect(pending(c)).toBe(true);
});

it("refuses undo on a same-ID replacement that copied the synthetic actor and all write receipts",async()=>{
  const {c,turns}=encounter();
  const p=turns[1],{token,actor}=p;
  actor.isToken=true;actor.token=token;token.actorLink=false;
  token.delta={toObject:()=>({system:actor.system})};
  token.toObject=()=>({delta:null});
  const e={id:"copy",phase:"done",kind:"strike",gm:"gm",source:"C0",targets:[p.id],clock:{round:1,turn:0},
    changes:[change(p,{value:6,temp:3})],summary:"test"};
  await commit(activeTurn(),e);
  expect(actor.getFlag("pf1-reborn","m1Head")).toBe(e.id);
  expect(actor.getFlag("pf1-reborn",`m1Writes.${e.id}`)).toBe("done");
  const copy={...actor,system:structuredClone(actor.system),update:vi.fn()};
  p.actor=copy;
  p.token=copy.token={...token,actor:copy};
  token.parent.tokens.set(token.id,p.token);
  const writes=c.update.mock.calls.length;
  await expect(reverse(c,e.id)).rejects.toThrow("Conflict");
  expect(copy.update).not.toHaveBeenCalled();
  expect(c.update).toHaveBeenCalledTimes(writes);
  expect(events(c)[0].phase).toBe("done");
  p.token=token;p.actor=actor;token.parent.tokens.set(token.id,token);
  await reverse(c,e.id);
  expect(actor.system.hp.value).toBe(10);
  expect(copy.system.hp.value).toBe(6);
});
it("keeps complete v14 source and embedded spell changes in both preview and sheet guards",()=>{
  const {turns}=encounter();
  const actor=turns[0].actor;
  const raw=structuredClone(actor.system);
  const spell={contentId:"lightning-bolt",summary:"Spell",house:{entries:[]}};
  actor.items=[{id:"s",name:"Spell",type:"spell",system:spell}];
  actor.toObject=()=>({system:structuredClone(raw)});
  const read=()=>[signature(activeTurn()),stamp(actor)];
  const plain=read();
  actor.system._source=raw;
  actor.items[0].system={_source:spell};
  expect(read()).toEqual(plain);
  spell.house.entries.push({amount:1});
  const next=read();
  raw.spellSlots["wizard-3"]={capacity:1};
  const last=read();
  for(const i of [0,1]){
    expect(next[i]).not.toBe(plain[i]);
    expect(last[i]).not.toBe(next[i]);
  }
});

function spellFixture(s) {
  const battle = encounter();
  {
    battle.c.id="privateCombat001";
    foundry.utils.randomID=()=>"privateAction001";
    const vault={};
    const doc={getFlag:(_,k)=>k==="combatPrivate"?vault:[],update:async data=>{
      for (const [key,v] of Object.entries(data)) vault[key.split(".").at(-1)]=v;
      return doc;
    }};
    game.packs=new Map([["world.rebornledger",{metadata:{packageType:"world"},ownership:{PLAYER:"NONE",TRUSTED:"NONE",ASSISTANT:"NONE"},
      documentName:"JournalEntry",locked:false,testUserPermission:()=>false,getDocument:async()=>doc}]]);
  }
  const { turns } = battle;
  const source = turns[0];
  const target = s.rule.target === "self" ? source : turns[1];
  const { book, level } = s.bindings[0];
  const key = `${book}-${level}`;
  source.actor.system.spellSlots[key] = slot(1,spontaneous(book) ? [] : [s.id],book,level);
  for (const p of turns) {
    Object.assign(p.actor.system, { attack:{base:5,morale:0,markedMorale:0}, defenses:{touch:10}, magic:{favored:4,armor:0,shield:0,enhancement:0},
      energy:Object.fromEntries(energyTypes.map(type=>[type,{resistance:0,immune:false}])) });
    Object.assign(p.actor.system.battle,{will:0,fort:0});
    p.token.name = p.token.id;
  }
  game.user.targets = new Set();
  game.i18n.lang = "en";
  const data = { cl:9,dc:17,energy:"fire",[`t${target.id}`]:true,[`a${target.id}`]:true,[`m${target.id}`]:5 };
  const input = vi.fn().mockImplementationOnce(async ({content}) => {
    const opt = content.split("<option ").find(x => x.includes(` · ${s.name} · `));
    return {choice: Number(opt.match(/value="(\d+)"/)[1])};
  }).mockResolvedValueOnce(data).mockResolvedValue({
    amount:12,partial:10,amountC1:12,attackC1:18,dieC1:1,srC1:20
  });
  foundry.applications = { api:{ DialogV2:{input,confirm:vi.fn(async () => true)} } };
  foundry.utils.escapeHTML = s => s;
  foundry.dice = { Roll:class {
    constructor(formula){this.formula=formula}
    async evaluate(){return {total:this.formula==="1d4"?3:10}}
  } };
  vi.stubGlobal("ui",{notifications:{info:vi.fn()}});
  return {...battle,source,target,key,data};
}

it.each(["standard","swift","immediate","full","manual"])("P18A-R1 charges and reverses an extension %s spell through the GM menu",async action=>{
  const {c,turns,source,data}=spellFixture(spells.find(s=>s.id==="shield"));
  const contentId="timing--spell",label={name:"Timing",description:"Resolve by hand."};
  game.modules=new Map([["timing",{active:true}]]);
  game.packs.set("timing.items",{collection:"timing.items",documentName:"Item",visible:true,testUserPermission:()=>true});
  const stop=registerContentPack({version:1,sourcePack:"timing",sourceBook:{id:"timing",en:"Timing",cn:"动作"},
    entries:[{pack:"items",type:"spell",contentId,docId:"TimingSpell00001",en:label,cn:label,bindings:[{book:"wizard",level:1}],
      ...(action!=="standard" && {action})}]});
  try {
    expect(byId.get(contentId).rule.action).toBe(action);
    source.actor.system.spellSlots={"wizard-1":slot(1,[contentId],"wizard",1)};
    const input=foundry.applications.api.DialogV2.input.mockReset().mockResolvedValueOnce({choice:0}).mockResolvedValueOnce(data);
    c.turn=1;c.combatant=turns[1];
    if (action!=="immediate") {
      await expect(castMenu(activeTurn())).rejects.toThrow("NoSlots");
      expect(input).not.toHaveBeenCalled();
      c.turn=0;c.combatant=source;
    }
    await castMenu(activeTurn());
    const [event]=events(c);
    expect(event.magic.spell).toBe(contentId);
    expect(source.actor.system.spellSlots["wizard-1"].spent).toHaveLength(1);
    if (action==="manual") expect(event.cost).toBeUndefined();
    else expect(event.cost).toMatchObject({key:`turns.r${action==="immediate"?2:1}.C0`,after:[{kind:action,committed:true}]});
    await reverse(c,event.id);
    expect(source.actor.system.spellSlots["wizard-1"].spent).toEqual([]);
    if (event.cost) expect(c.getFlag("pf1-reborn",event.cost.key).entries).toEqual([]);
  } finally {stop();}
});

it.each([...spells,...supplements].filter(s => s.tier === "L1"))("casts and reverses $id through the GM workflow", async s => {
  const {c,turns,source,target,key} = spellFixture(s);
  const before = JSON.stringify(turns.map(p => p.actor.system));
  await castMenu(activeTurn());
  const [event] = events(c);
  expect(event).toMatchObject({phase:"done",magic:{spell:s.id}});
  expect(source.actor.system.spellSlots[key].spent).toEqual([{id:event.id,spell:s.id}]);
  expect(activeTurn().state.entries).toHaveLength(1);
  if (s.rule.duration) expect(liveGrants(c,target.id)[0]?.spell).toBe(s.id);
  if (s.rule.damage) expect(target.actor.system.hp.value).toBeLessThan(10);
  if (s.rule.healing) expect(target.actor.system.hp.value).toBe(12);
  await reverse(c,event.id);
  expect(JSON.stringify(turns.map(p => p.actor.system))).toBe(before);
  expect(activeTurn().state.entries).toEqual([]);
  expect(liveGrants(c,target.id)).toEqual([]);
  await expect(reverse(c,event.id)).rejects.toThrow("Conflict");
});

it.each([
  ["fire-trap",false],["sepia-snake-sigil",false],["symbol-of-stunning",false],
  ["shout",true],["shout-greater",true]
])("offers creature defenses only at the correct time for %s",async(id,immediate)=>{
  const {c,target}=spellFixture(supplements.find(s=>s.id===id));
  target.actor.system.battle.sr=15;
  await castMenu(activeTurn());
  const review=foundry.applications.api.DialogV2.input.mock.calls[2][0].content;
  expect(review.includes(`name="sr${target.id}"`)).toBe(immediate);
  expect(review.includes(`name="die${target.id}"`)).toBe(immediate);
  const [event]=events(c);
  expect(event.results[target.id].saved).toBe(immediate?false:undefined);
  expect(event.results[target.id].resisted).toBe(immediate?false:undefined);
  expect(event.changes).toEqual([]);
  await reverse(c,event.id);
});

it("resolves one mass cure on living and undead targets, then reverses both and one slot",async()=>{
  const spell=supplements.find(s=>s.id==="cure-serious-wounds-mass");
  const {c,turns,source,key,data}=spellFixture(spell);
  const living=turns[1].actor,undead=turns[2].actor;
  living.system.hp.max=80;
  undead.system.magic.undead=true;
  undead.system.defenses.touch=null;
  undead.system.battle.sr=12;
  undead.system.hp.value=40;
  undead.system.hp.max=40;
  data.tC2=true;
  foundry.applications.api.DialogV2.input.mockResolvedValue({amount:23,dieC2:20,srC2:15});
  const before=structuredClone(turns.map(p=>p.actor.system));
  await castMenu(activeTurn());
  const [event]=events(c);
  expect(living.system.hp.value).toBe(33);
  expect(undead.system.hp.value).toBe(29);
  expect(source.actor.system.spellSlots[key].spent).toHaveLength(1);
  await reverse(c,event.id);
  expect(turns.map(p=>p.actor.system)).toEqual(before);
  expect(activeTurn().state.entries).toEqual([]);
});

it("rolls back an interrupted spell including the actual slot but not an unrelated spellbook", async () => {
  const {c,turns,source,key} = spellFixture(spells.find(s => s.id === "fireball"));
  const {next,event} = reservation(turns);
  const {book,level} = spells.find(s => s.id === "fireball").bindings[0];
  event.magic = { owner:source.actor.uuid,spell:"fireball",grants:[],debit:{id:event.id,spell:"fireball",book,level} };
  source.actor.system.spellSlots["ranger-2"] = slot(1,["cure-light-wounds"],"ranger",2);
  const before = JSON.stringify(turns.map(p => p.actor.system));
  turns[2].actor.update.mockResolvedValueOnce(undefined);
  await expect(commit(activeTurn(),event,next)).rejects.toThrow("Uncertain");
  expect(source.actor.system.spellSlots[key].spent).toHaveLength(1);
  expect(turns[1].actor.system.hp.value).toBe(8);
  await reverse(c,event.id);
  expect(JSON.stringify(turns.map(p => p.actor.system))).toBe(before);
});

it.each([...spells,...supplements].filter(s => s.tier !== "L1"))("keeps $id under GM control and refunds its exact receipt", async s => {
  const {c,turns,source,key} = spellFixture(s);
  const before = JSON.stringify(turns.map(p => p.actor.system));
  await castMenu(activeTurn());
  const [event] = events(c);
  expect(event.phase).toBe("done");
  expect(event.summary).toContain(s.rule.en);
  expect(event.changes).toEqual([]);
  expect(event.magic.grants.every(g => !g.condition && !g.bonuses.length)).toBe(true);
  expect(source.actor.system.spellSlots[key].spent[0].spell).toBe(s.id);
  if (s.tier !== "L2") expect(foundry.applications.api.DialogV2.input).toHaveBeenCalledTimes(2);
  await reverse(c,event.id);
  expect(JSON.stringify(turns.map(p => p.actor.system))).toBe(before);
});

it("keeps a last-minute concealment ruling and its d100 off public combat flags",async()=>{
  const {c,source,target,storage}=spellFixture(spells.find(s=>s.id==="fireball"));
  source.actor.system.damage={count:1,faces:6,flat:0,extraD6:0,threshold:20,multiplier:2};
  Object.assign(target.actor.system,{ac:10,dr:0});
  vi.stubGlobal("document",{createElement:()=>({children:[],append(n){this.children.push(n)}})});
  foundry.dice.Roll=class {
    constructor(formula){this.formula=formula}
    async evaluate(){
      const faces=Number(this.formula.slice(2)),total=faces===100?19:Math.min(faces,12);
      return {formula:this.formula,total,dice:[{faces,values:[total]}]};
    }
  };
  const review=vi.spyOn(attackUI,"adjudicate").mockImplementation(async f=>{
    expect(f.tactics.conceal).toBe(0);
    return {die:f.die,adjustment:0,damage:null,tactics:{...f.tactics,conceal:20}};
  });
  try {
    await runCommand(activeTurn(),"strike",source.id,[target.id],"prone",1);
    expect(events(c)[0].summary).toContain("20% · d100 19");
    expect(storage.events[0]).toMatchObject({private:true,summary:"GM",targets:[]});
    expect(JSON.stringify(storage)).not.toContain("d100");
  } finally {review.mockRestore()}
});

it("clears an existing mark by kind when no target remains and refuses unbound bane",async()=>{
  const {target,source,storage,c}=spellFixture(spells.find(s=>s.id==="fireball"));
  CONST.USER_ROLES={GAMEMASTER:4};game.user.role=4;
  target.id="t".repeat(16);target.token.object={isVisible:true};
  const slot={target:target.id,enabled:true,kind:"bane",type:"",special:false,attack:0,damage:0};
  await expect(setCombat(combatView(),slot)).rejects.toThrow("Blocked");
  expect(events(c)).toHaveLength(0);
  slot.kind="custom";
  storage.events=[{id:"prior",phase:"done",kind:"ruling",clock:{round:1,turn:0},source:source.id,targets:[target.id],
    binding:{owner:source.actor.uuid,recipient:target.actor.uuid,scheme:"",slot}}];
  target.token.object.isVisible=false;
  const v=combatView();
  expect(v.targets).toEqual([]);
  await setCombat(v,{...slot,enabled:false});
  expect(combatView().marks).toEqual([]);
  await reverse(c,events(c).at(-1).id);
  expect(combatView().marks[0].slot.kind).toBe("custom");
});
it("does not draw or apply spell resistance to a caster included in Prayer",async()=>{
  const {source,c,data}=spellFixture(spells.find(s=>s.id==="prayer"));
  source.actor.system.battle.sr=99;
  Object.assign(data,{tC0:true,aC0:true});
  const roll=vi.spyOn(foundry.dice.Roll.prototype,"evaluate");
  await castMenu(activeTurn());
  expect(roll).not.toHaveBeenCalled();
  expect(events(c)[0].results[source.id].resisted).toBeUndefined();
  expect(liveGrants(c,source.id).some(g=>g.spell==="prayer")).toBe(true);
});
it.each(["hit","natural-one","resisted","image"])("resolves bound attack spells with a %s and undoes only real first hits",async branch=>{
  const {source,target,c,storage}=spellFixture(supplements.find(s=>s.id==="ray-of-frost"));
  const prior={phase:"done",kind:"ruling",clock:{round:1,turn:0},source:source.id,targets:[target.id]};
  source.actor.system.npcScores={cha:18};
  target.actor.system.defenses.touch=branch==="natural-one"?15:25;
  target.actor.system.battle.sr=branch==="resisted"?99:0;
  target.actor.system.hp={value:50,max:50,temp:0};
  storage.events=["smite","favored","custom"].map(kind=>({...prior,id:kind,binding:{
    owner:source.actor.uuid,recipient:target.actor.uuid,scheme:"",
    slot:{kind,enabled:true,target:target.id,type:"",special:true,attack:2,damage:2}}}));
  if(["image","natural-one"].includes(branch))storage.events.push({...prior,id:"images",source:target.id,
    images:{owner:target.actor.uuid,count:2,end:{round:5,turn:0}}});
  foundry.applications.api.DialogV2.input.mockResolvedValue({attackC1:branch==="natural-one"?1:12,amount:3});
  foundry.dice.Roll.prototype.evaluate=async function(){return {total:this.formula==="1d3"?2:10}};
  await castMenu(activeTurn());
  const e=events(c).at(-1);
  expect(e.smites).toEqual(branch==="hit"?["smite"]:undefined);
  expect(e.imageHits).toEqual(branch==="image"?["images"]:undefined);
  expect(target.actor.system.hp.value).toBe(branch==="hit"?31:50);
  expect(targetBonuses(c,source,target).first).toBe(branch==="hit"?0:6);
  await reverse(c,e.id);
  expect(target.actor.system.hp.value).toBe(50);
  expect(targetBonuses(c,source,target).first).toBe(6);
});
it("applies the actual GM draw and piercing feats, not a supplied SR edit, then refunds the slot",async()=>{
  const {c,target,source,key,storage}=spellFixture(spells.find(s=>s.id==="fireball"));
  target.actor.system.battle.sr=24;
  source.actor.items=["spellPenetration","greaterSpellPenetration"].map(contentId=>({type:"feat",system:{contentId}}));
  await castMenu(activeTurn());
  const [e]=events(c);
  expect(e.summary).toContain("SR 10 + 9 + 4 / 24");
  expect(e.results[target.id].resisted).toBe(true);
  expect(JSON.stringify(storage)).not.toContain("SR 10");
  expect(target.actor.system.hp.value).toBe(10);
  await reverse(c,e.id);
  expect(source.actor.system.spellSlots[key].spent).toEqual([]);
});
it("binds mirror image to the caster and restores its slot and count on reversal",async()=>{
  const {c,source,target,key,storage}=spellFixture(spells.find(s=>s.id==="mirror-image"));
  await castMenu(activeTurn());
  const [e]=events(c);
  expect(images(c,source)).toEqual({key:e.id,count:6});
  expect(images(c,target)).toBeUndefined();
  expect(storage.events[0]).not.toHaveProperty("images");
  await reverse(c,e.id);
  expect(images(c,source)).toBeUndefined();
  expect(source.actor.system.spellSlots[key].spent).toEqual([]);
});
it("does not change slots, actions or HP when the GM declines a preview", async () => {
  const {c,turns} = spellFixture(spells.find(s => s.id === "fireball"));
  const before = JSON.stringify(turns.map(p => p.actor.system));
  foundry.applications.api.DialogV2.confirm.mockResolvedValueOnce(false);
  await castMenu(activeTurn());
  expect(c.update).not.toHaveBeenCalled();
  expect(JSON.stringify(turns.map(p => p.actor.system))).toBe(before);
});

it("does not add guidance to a manual Perception check that already has competence",async()=>{
  const {c,target}=spellFixture(spells.find(s=>s.id==="guidance"));
  await castMenu(activeTurn());
  Object.assign(target.actor.system,{house:{entries:[]},wallet:{gp:0,sp:0,cp:0,pp:0},
    build:{version:1,race:"human",flexible:"str",scores:{str:10,dex:10,con:10,int:10,wis:10,cha:10},
      steps:[{job:"fighter",die:10,choice:"",variants:[],ranks:{},feats:[]}]}});
  target.actor.items=[{type:"feat",id:"eyes",system:{details:{changes:[
    {target:"skill:perception",kind:"adjust",type:"competence",formula:"2",when:"always",reason:"Eyes"}]}}}];
  foundry.utils.randomID=()=>"skill";
  foundry.applications.api.DialogV2.input.mockReset().mockResolvedValue({kind:"perception",base:4,actor:target.id});
  await checkMenu(activeTurn());
  expect(events(c).at(-1).summary).toContain("10 + 4 + (0) = 14");
});

it("consumes guidance on one skill check and restores its source when that check is reversed", async () => {
  const {c,target} = spellFixture(spells.find(s => s.id === "guidance"));
  await castMenu(activeTurn());
  foundry.utils.randomID = () => "skill";
  foundry.applications.api.DialogV2.input.mockReset().mockResolvedValue({kind:"skill",base:4,actor:target.id});
  await checkMenu(activeTurn());
  expect(events(c).at(-1).summary).toContain("10 + 4 + (1) = 15");
  expect(stacked(bonuses(c,target),"guidance")).toBe(0);
  await reverse(c,"skill");
  expect(stacked(bonuses(c,target),"guidance")).toBe(1);
});

it("recomputes independent Region grants, including re-entry, expiry and recipient changes", () => {
  const {c,turns,storage} = encounter();
  const p = turns[1];
  const regions = p.token.parent.regions;
  const value = () => stacked(bonuses(c,p),"attack");
  storage.events = ["a","b"].map((id,i) => {
    regions.set(id,{tokens:new Set([p.token])});
    return { id,phase:"done",clock:{round:1,turn:0},magic:{region:id,grants:[{
      recipient:p.actor.uuid,subject:p.id,rounds:i+1,bonuses:[{stat:"attack",source:"bless",type:"morale",value:1}]
    }]} };
  });

  expect(liveGrants(c,p.id)).toHaveLength(2);
  expect(value()).toBe(1);
  regions.get("a").tokens.clear();
  expect(liveGrants(c,p.id).map(g=>g.key)).toEqual(["b:C1"]);
  regions.get("b").tokens.clear();
  expect(value()).toBe(0);
  regions.get("a").tokens.add(p.token);
  expect(value()).toBe(1);
  c.round = 2;
  expect(value()).toBe(0);
  regions.get("b").tokens.add(p.token);
  p.actor.uuid = "another";
  expect(value()).toBe(0);
});

describe("spell and receipt interactions", () => {
  it("does not refill overlapping pools when the strongest runs out, or charge later casts for old uses", () => {
    const {c,storage} = encounter();
    const grant = (id,spell,stat,value,energy) => ({id,phase:"done",clock:{round:1,turn:0},magic:{
      grants:[{subject:"C1",spell,rounds:10,bonuses:[{source:spell,stat,value,energy}]}]
    }});
    const log = storage.events = [
      grant("a","ward","absorb",6,"fire"),grant("b","ward","absorb",9,"fire"),grant("c","ward","absorb",10,"cold"),
      grant("d","guidance","guidance",1),grant("e","guidance","guidance",1),
      grant("f","heroism","temp",4),grant("g","heroism","temp",6),grant("h","power","temp",8)
    ];
    const grants = () => liveGrants(c,"C1");
    const uses = [];
    expect(consume(uses,pool(grants(),"absorb","fire"),12)).toBe(3);
    consume(uses,pool(grants(),"guidance"),1);
    expect(afterTemporary(uses,pools(grants(),"temp"),3,11)).toBe(3);
    const receipt = {id:"x",clock:{round:1,turn:0},phase:"done",uses};
    log.push(receipt);
    expect(pool(grants(),"absorb","fire")).toBeUndefined();
    expect(pool(grants(),"absorb","cold").amount).toBe(10);
    expect(pool(grants(),"guidance")).toBeUndefined();
    expect(pools(grants(),"temp").map(x=>x.amount)).toEqual([6]);
    log.push(grant("later","guidance","guidance",1));
    expect(pool(grants(),"guidance").key).toBe("later:C1");
    receipt.phase="undone";
    expect(pools(grants(),"temp").map(x=>x.amount)).toEqual([6,8]);
    expect(pool(grants(),"absorb","fire").amount).toBe(9);
  });

  it("uses actual region members with no checks and rejects a checked outsider before spending", async () => {
    for (const outside of [true,false]) {
      const {c,data,turns} = spellFixture(spells.find(s => s.id === "bless"));
      const region = {id:"r",name:"Aura",hidden:false,tokens:new Set([turns[0].token])};
      turns[0].token.parent.regions = Object.assign([region],{get:id=>id==="r"?region:undefined});
      Object.assign(data,{region:"r",tC1:outside,aC0:true});
      if (outside) {
        await expect(castMenu(activeTurn())).rejects.toThrow("Manual");
        expect(c.update).not.toHaveBeenCalled();
      } else {
        await castMenu(activeTurn());
        expect(events(c)[0].targets).toEqual(["C0"]);
        expect(stacked(bonuses(c,turns[0]),"attack")).toBe(1);
      }
    }
  });

  it("removes real HP on negative levels without spending temporary HP, then restores it", async () => {
    const {c,target} = spellFixture(spells.find(s => s.id === "enervation"));
    target.actor.system.hp = {value:80,temp:10,max:90};
    foundry.applications.api.DialogV2.input.mockResolvedValue({amount:2,attackC1:19});
    await castMenu(activeTurn());
    expect(target.actor.system.hp).toMatchObject({value:70,temp:10});
    await reverse(c,events(c)[0].id);
    expect(target.actor.system.hp).toMatchObject({value:80,temp:10});
  });

  it("excludes weapon enhancement from spell touch but applies the highest applicable morale bonus", () => {
    const {source,target} = spellFixture(spells.find(s => s.id === "disintegrate"));
    source.actor.system.magic.enhancement = 2;
    Object.assign(source.actor.system.attack,{morale:1,markedMorale:4});
    const list = [{stat:"attack",value:5,type:"enhancement"},{stat:"attack",value:2,type:"morale"}];
    expect(touchModifier(source.actor,target.actor,list,true)).toBe(5);
    source.actor.getFlag = () => target.actor.uuid;
    expect(touchModifier(source.actor,target.actor,list,true)).toBe(7);
  });

  it("requires a dependent player receipt to be undone before refunding its spell", async () => {
    const {c,turns,key,source} = spellFixture(spells.find(s=>s.id==="guidance"));
    await castMenu(activeTurn());
    const event = events(c)[0];
    const p = turns[2];
    p.token.actorLink = false;
    const receipt = {target:p.actor.uuid,status:"applied",uses:[{key:"other:C1",overlapping:[`${event.id}:C1`],stat:"guidance",amount:1}]};
    p.actor.getFlag = (_,name) => name==="labReceipts" ? {receipt} : undefined;
    await expect(reverse(c,event.id)).rejects.toThrow("Conflict");
    expect(source.actor.system.spellSlots[key].spent).toHaveLength(1);
    receipt.status = "undone";
    await reverse(c,event.id);
    expect(source.actor.system.spellSlots[key].spent).toEqual([]);
  });
});

const fire = { type: "fire", immune: false, amount: 5 };
const save = { die: 10, save: 7, sr: 0, penetration: 10, guard: fire };

it("10–12: accounts for turn order, flat-footed restrictions, reflexes and own-turn refresh", () => {
  const { c, turns, storage } = encounter();
  const p = turns[1];
  expect(swiftRound(c, 1)).toBe(1);
  expect(canReact(c, p)).toBe(false);
  expect(reactionAllowed("immediate", true, false, true, 0, 1)).toBe(false);
  p.actor.system.battle.reflexes = true;
  expect(canReact(c, p)).toBe(true);
  c.turn = 2;
  expect(swiftRound(c, 1)).toBe(2);
  storage.events = [{ source: p.id, phase: "done", kind: "aoo", clock: { round: 1, turn: 2 } }];
  c.round = 2;
  c.turn = 0;
  expect(canReact(c, p)).toBe(false);
  c.turn = 1;
  expect(canReact(c, p)).toBe(true);
});

it("keeps an aura and flank on their native level even when the Region contains both floors",async()=>{
  const {c,turns,data}=spellFixture(spells.find(s=>s.id==="bless"));
  const [a,target,ally]=turns;
  const scene=a.token.parent;
  const floors=new Map([["lo",{id:"lo",elevation:{bottom:0,top:20}}],["hi",{id:"hi",elevation:{bottom:20,top:40}}]]);
  scene.levels=Object.assign([...floors.values()],{size:floors.size,get:id=>floors.get(id)});
  for(const p of turns)p.token.level="lo";
  const r={name:"Both",id:"both",levels:new Set(["lo","hi"]),tokens:new Set(turns.map(p=>p.token))};
  scene.regions=Object.assign([r],{get:()=>r});
  Object.assign(data,{region:"both",tC1:false,aC0:true,aC2:true});
  expect(tactics(c,a,target,10).flank).toBe(true);
  await castMenu(activeTurn());
  expect(stacked(bonuses(c,ally),"attack")).toBe(1);
  Object.assign(ally.token,{level:"hi",elevation:20});
  expect(tactics(c,a,target,10).flank).toBe(false);
  expect(stacked(bonuses(c,ally),"attack")).toBe(0);
  expect(()=>tactics(c,a,ally,10)).toThrow("Manual");
  Object.assign(ally.token,{level:"lo",elevation:0});
  expect(stacked(bonuses(c,ally),"attack")).toBe(1);
  scene.walls=Object.assign([{levels:new Set(["lo"]),move:20,sight:20,dir:0,c:[100,-10,100,120]}],{size:1});
  expect(stacked(bonuses(c,ally),"attack")).toBe(0);
});

function itemFixture(kind) {
  const f=spellFixture(spells.find(s=>s.id==="cure-light-wounds"));
  const {source,target}=f;
  const actor=source.actor;
  const flags=new Map();
  const item={id:"device",name:"Tonic",parent:actor,type:"gear",_stats:{modifiedTime:12},getFlag:(_,k)=>flags.get(k),
    system:{quantity:1,carried:true,product:{charges:kind==="wand"?2:1,dc:14,
      recipe:{...basic,kind,slot:"none",enhancement:0,cl:2,book:"cleric",spell:"cure-light-wounds"}}},
    update:vi.fn(async patch=>{
      for(const [k,v]of Object.entries(patch)){
        if(k==="system.product.charges")item.system.product.charges=v;
        else if(k==="system.quantity")item.system.quantity=v;
        else flags.set(k.split(".").at(-1),v);
      }
      item._stats.modifiedTime++;
      return item;
    })};
  actor.items=Object.assign([item],{get:id=>id===item.id?item:undefined});
  game.actors=new Map([[actor.id,actor]]);
  const patient=kind==="potion"?source:target;
  patient.actor.system.hp.value=4;
  actor.system.spellSlots={};
  foundry.applications.api.DialogV2.input=vi.fn().mockResolvedValueOnce({qualification:"UMD 25",tC1:true,dc:88,cl:19})
    .mockResolvedValue({amount:5});
  const cast=()=>useDevice(activeTurn(),devices(actor)[0],"GM",()=>{});
  return {...f,item,patient,cast,flags};
}
it("does not add the wielder's penetration feats to a wand's spell resistance check",async()=>{
  const {cast,source,patient,c}=itemFixture("wand");
  source.actor.items.push({type:"feat",system:{contentId:"spellPenetration",enabled:true}});
  patient.actor.system.magic.undead=true;
  patient.actor.system.battle.sr=13;
  foundry.applications.api.DialogV2.input.mockResolvedValue({amount:5,attackC1:18,dieC1:1});
  await cast();
  expect(events(c).at(-1).summary).toContain("SR 10 + 2 + 0 / 13");
  expect(events(c).at(-1).results[patient.id].resisted).toBe(true);
});
it.each(["potion","scroll","wand"])("resolves a %s through the spell event, debits only the item and reverses everything",async kind=>{
  const {cast,source,patient,item,c}=itemFixture(kind);
  await cast();
  const event=events(c).at(-1);
  expect(event.magic.item).toMatchObject({kind,cl:2,dc:14});
  expect(event.cost).toBeDefined();
  expect(source.actor.system.spellSlots).toEqual({});
  expect(patient.actor.system.hp.value).toBe(9);
  expect(item.system.quantity).toBe(kind==="wand"?1:0);
  expect(item.system.product.charges).toBe(1);
  await reverse(c,event.id);
  expect(patient.actor.system.hp.value).toBe(4);
  expect(item.system.quantity).toBe(1);
  expect(item.system.product.charges).toBe(kind==="wand"?2:1);
  expect(activeTurn().state.entries).toHaveLength(0);
});
it.each([["potion",1],["scroll",2]])("restores only the exact %s debit through governance after a ban",async(kind,quantity)=>{
  const {cast,item,patient,c}=itemFixture(kind);
  item.system.quantity=quantity;
  item.toObject=()=>({system:structuredClone(item.system)});
  const hooks={};
  vi.stubGlobal("Hooks",{on:(k,cb)=>{hooks[k]=cb;}});
  initGuards();
  const policy={disabledBooks:[],disabledPacks:[],bans:[]},get=game.settings.get;
  game.settings.settings=new Map([["pf1-reborn.governance",{}]]);
  game.settings.get=(scope,k)=>k==="governance"?policy:get(scope,k);
  ui.notifications.warn=vi.fn();
  Object.assign(foundry.utils,{flattenObject:v=>v,expandObject:v=>v,mergeObject:(a,b)=>({
    system:{...a.system,quantity:b["system.quantity"]}
  })});
  const write=item.update.getMockImplementation();
  const allowed=(patch,opts)=>hooks.preUpdateItem(item,patch,opts,game.user.id)!==false;
  item.update.mockImplementation(async(patch,opts={})=>{
    if (opts.rebornRefund) {
      expect(allowed({...patch,"system.quantity":quantity+1},opts)).toBe(false);
      expect(allowed({...patch,"system.contentId":"other"},opts)).toBe(false);
    }
    if (allowed(patch,opts)) return write(patch);
  });
  if (kind==="potion") policy.disabledBooks.push("crb");
  await cast();
  const event=events(c).at(-1);
  expect(item.system.quantity).toBe(quantity-1);
  policy.bans.push({kind:"content",id:"cure-light-wounds",reason:"Table vote"});
  const refund={"system.quantity":quantity,"flags.pf1-reborn.itemUse":null};
  expect(allowed(refund,{rebornRefund:event.id})).toBe(false);
  await reverse(c,event.id);
  expect(item.system.quantity).toBe(quantity);
  expect(patient.actor.system.hp.value).toBe(4);
  expect(events(c).at(-1).phase).toBe("undone");
  expect(pending(c)).toBe(false);
  expect(allowed({...refund,"system.quantity":quantity+1},{rebornRefund:event.id})).toBe(false);
});
it("does not shorten a full-round device or turn a manual long cast into a standard action",()=>{
  const make=(kind,action)=>deviceAction({use:{kind},spell:{rule:{action}}});
  expect(make("scroll","full")).toBe("full");
  expect(make("wand","manual")).toBe("manual");
  expect(make("wand","swift")).toBe("standard");
  expect(make("potion","full")).toBe("standard");
});
it("does not consume a transferred item or reverse one during pending economy recovery",async()=>{
  const {c,cast,item}=itemFixture("wand");
  let phase="applying";
  const pack={metadata:{packageType:"world"},ownership:{PLAYER:"NONE",TRUSTED:"NONE"},testUserPermission:()=>false,
    locked:false,documentName:"JournalEntry",getDocument:async()=>({getFlag:()=>[{phase,steps:[],version:1}]})};
  game.packs=new Map([["world.rebornledger",pack]]);
  await expect(cast()).rejects.toThrow("Pending");
  expect(item.system.product.charges).toBe(2);
  expect(c.update).not.toHaveBeenCalled();
  phase="undone";
  foundry.applications.api.DialogV2.input.mockResolvedValueOnce({qualification:"GM",tC1:true});
  await cast();
  phase="undoing";
  await expect(reverse(c,events(c).at(-1).id)).rejects.toThrow("Pending");
  expect(item.system.product.charges).toBe(1);
});
it("rejects an empty wand and refuses to undo if inventory ownership history changed",async()=>{
  const {cast,item,source,patient,flags,c}=itemFixture("wand");
  item.system.product.charges=0;
  expect(devices(source.actor)).toEqual([]);
  item.system.product.charges=1;
  await cast();
  expect(devices(source.actor)).toEqual([]);
  flags.set("financeStep","later");
  await expect(reverse(c,events(c).at(-1).id)).rejects.toThrow("Conflict");
  expect(patient.actor.system.hp.value).toBe(9);
  expect(item.system.product.charges).toBe(0);
});
it("recovers a debit applied before a vetoed target update without double credit",async()=>{
  const {cast,item,patient,c}=itemFixture("scroll");
  patient.actor.update.mockResolvedValueOnce(undefined);
  await expect(cast()).rejects.toThrow("Uncertain");
  expect(item.system.quantity).toBe(0);
  const e=events(c).at(-1);
  expect(e.phase).toBe("applying");
  await reverse(c,e.id);
  await expect(reverse(c,e.id)).rejects.toThrow("Conflict");
  expect(item.system.quantity).toBe(1);
  expect(patient.actor.system.hp.value).toBe(4);
});

it("13–16: charges stop adjacent; cover, flanking, miss chance and iterative penalty are independent", () => {
  const { c, turns } = encounter();
  const [a, b, f] = turns;
  expect(chargePath(a.token, { x: 400, y: 0 }, 100, 30)).toMatchObject({ cells: 3, dx: 1 });
  expect(chargePath(a.token, { x: 200, y: 0 }, 100, 30)).toBeNull();
  expect(chargePath(a.token, { x: 400, y: 100 }, 100, 30)).toBeNull();
  const t = tactics(c, a, b, 20, 0, true);
  expect(t.flank).toBe(true);
  expect(opposed(a.token, b.token, { x: 0, y: 100 }, 100)).toBe(false);
  expect(opposed({x:0,y:0},{x:200,y:0},{x:300,y:0},100)).toBe(true);
  expect(tacticalModifiers(t).attack).toBe(4);
  const facts = { die: 20, base: 8, ac: 12, morale: 0, markedMorale: 0, marked: false,
    tactics: { ...t, cover: true, conceal: 20 } };
  expect(resolveAttack(facts, { die: 20, adjustment: 0, damage: 9 })).toMatchObject({
    hit: false, concealed: true, loss: 0, mods: { defense: 4 }
  });
  f.actor.system.battle.threatens = false;
  expect(tacticalModifiers(tactics(c, a, b, 21, 1)).attack).toBe(-5);
  expect(tacticalModifiers({ ...t, ranged: true, charge: false, conceal: 20, percentile: 21 }).missed).toBe(false);
});

it("17–18: healing caps, prone defense changes, equal statuses do not stack and expiration is exclusive", () => {
  const { c, turns, storage } = encounter();
  expect(heal(8, 12, 7)).toBe(12);
  expect(heal(15, 12, 3)).toBe(15);
  const start = { round: 1, turn: 0 }, end = { round: 2, turn: 0 };
  storage.events = ["shaken", "shaken", "prone"].map((kind, i) => ({
    id: `${i}`, phase: "done", clock: start, effect: { subject: i === 2 ? "C1" : "C0", kind, start, end }
  }));
  const t = tactics(c, turns[0], turns[1], 50);
  expect(t.attackPenalty).toBe(-2);
  expect(penalty(statuses(c, "C0"))).toBe(-2);
  expect(tacticalModifiers(t).defense).toBe(-4);
  expect(tacticalModifiers({ ...t, ranged: true }).defense).toBe(4);
  c.round = 2;
  expect(active(storage.events[0].effect, c)).toBe(false);
  expect(statuses(c, "C0").size).toBe(0);
});

it("19–20: resolves fixture B in SR, save, immunity/resistance and temporary HP order", () => {
  const cast = t => spellDamage(21, 6, 17, { ...save, ...t });
  expect(cast({ sr: 22 }).loss).toBe(0);
  expect(cast({ sr: 16 })).toEqual({ resisted: false, saved: true, raw: 10, loss: 5 });
  expect(remaining({ hp: 80, temp: 3 }, cast({}).loss)).toEqual({ value: 78, temp: 0 });
  expect(cast({ guard: { ...fire, immune: true } }).loss).toBe(0);
  expect(cast({ die: 1, save: 99 }).saved).toBe(false);
  expect(cast({ die: 20, save: -99 }).saved).toBe(true);
  expect(cast({ penetration: 20, sr: 27 }).resisted).toBe(true);
});

function reservation(turns) {
  const before = { revision: 0, entries: [] };
  const key = "turns.r1.C0";
  const next = { key, state: { revision: 1, entries: [{ kind: "standard", diagonals: 0, seen: [], committed: true }] } };
  const event = { id: "cast", source: "C0", gm: "gm", kind: "pulse", slot: true, clock: { round: 1, turn: 0 },
    cost: { key, before, revision: 1 }, targets: ["C1", "C2"], changes: turns.slice(1).map(p => change(p, { value: 8, temp: 0 })) };
  return { next, event };
}

it("reserves once, compensates only written targets after a veto, including hidden tokens, and disallows replay", async () => {
  const { c, turns } = encounter();
  const { next, event } = reservation(turns);
  turns[2].actor.update.mockResolvedValueOnce(undefined);
  await expect(commit(activeTurn(), event, next)).rejects.toThrow("Uncertain");
  expect(pending(c)).toBe(true);
  expect(slots(c, turns[0])).toBe(1);
  expect(turns[1].actor.system.hp.value).toBe(8);
  expect(turns[2].actor.system.hp.value).toBe(10);
  turns[1].token.hidden = true;
  await reverse(c, event.id);
  expect(turns[1].actor.system.hp).toMatchObject({ value: 10, temp: 3 });
  expect(turns[2].actor.update).toHaveBeenCalledTimes(1);
  expect(slots(c, turns[0])).toBe(2);
  expect(activeTurn().state.entries).toEqual([]);
  await expect(reverse(c, event.id)).rejects.toThrow("Conflict");
  await expect(commit(activeTurn(), event, next)).rejects.toThrow("Pending");
});

it("preflights all inherited values before reversing even the first target", async () => {
  const { c, turns } = encounter();
  const { next, event } = reservation(turns);
  event.changes[1].inheritHP = true;
  turns[2].token.baseActor = { system: { hp: { value: 10 } } };
  await commit(activeTurn(), event, next);
  turns[2].token.baseActor.system.hp.value = 11;
  await expect(reverse(c, event.id)).rejects.toThrow("Conflict");
  expect(events(c)[0].phase).toBe("done");
  expect(turns[1].actor.system.hp.value).toBe(8);
  expect(turns[1].actor.update).toHaveBeenCalledTimes(1);
});

it("does not overwrite a manual edit during recovery and only the designated GM can close an incomplete entry", async () => {
  const { c, turns } = encounter();
  const { next, event } = reservation(turns);
  turns[2].actor.update.mockResolvedValueOnce(undefined);
  await expect(commit(activeTurn(), event, next)).rejects.toThrow("Uncertain");
  await turns[1].actor.update({ "system.hp.value": 7, "flags.pf1-reborn.m1Head": null });
  await expect(reverse(c, event.id)).rejects.toThrow("Conflict");
  const gm = game.user;
  game.user = { ...gm, id: "gm2" };
  await expect(closeManually(c, event.id)).rejects.toThrow("Unavailable");
  game.user = gm;
  await closeManually(c, event.id);
  expect(events(c)[0].phase).toBe("manual");
  expect(turns[1].actor.system.hp.value).toBe(7);
  expect(slots(c, turns[0])).toBe(1);
});

it("refuses missing saves and duplicate subjects before spending slots or starting writes", async () => {
  const fireball = spells.find(s => s.id === "fireball");
  const { c, turns } = spellFixture(fireball);
  turns[1].actor.system.battle.ref = null;
  await expect(castMenu(activeTurn())).rejects.toThrow("MissingSave");
  expect(c.update).not.toHaveBeenCalled();
  const duplicate = spellFixture(fireball);
  duplicate.turns[2].actor.uuid = duplicate.turns[1].actor.uuid;
  duplicate.data.tC2 = true;
  await expect(castMenu(activeTurn())).rejects.toThrow("Manual");
  expect(duplicate.c.update).not.toHaveBeenCalled();
  game.combat = c;
  game.scenes.active = turns[0].token.parent;
  turns[1].token.width = 2;
  await expect(runCommand(activeTurn(), "rush", "C0", ["C1"], "prone", 1)).rejects.toThrow("Manual");
  expect(c.update).not.toHaveBeenCalled();
});

it("benchmarks five previews with 20 actors and ten live sources each", () => {
  const { c, turns, storage } = encounter(20);
  storage.events = turns.flatMap(p => Array.from({ length: 10 }, (_, index) => ({
    id: `${p.id}-${index}`, phase: "done", clock: { round: 1, turn: 0 },
    effect: { subject: p.id, kind: index % 2 ? "shaken" : "sickened",
      start: { round: 1, turn: 0 }, end: { round: 3, turn: 0 } }
  })));
  const preview = () => turns.slice(1, 6).map(target => resolveAttack({
    die: 15, base: 7, ac: 16, morale: 1, marked: true, markedMorale: 2, tactics: tactics(c, turns[0], target, 51)
  }, { die: 15, damage: 3, adjustment: 0 }));
  for (let i = 0; i < 20; i++) preview();
  const times = Array.from({ length: 100 }, () => {
    const start = performance.now();
    const results = preview();
    const ms = performance.now() - start;
    expect(results.map(r => r.mods.attack)).toEqual([-2, -4, -4, -4, -4]);
    return ms;
  }).sort((a, b) => a - b);
  console.log(`20×10 → 5 targets, n=100, local p95=${times[94].toFixed(3)}ms`);
  expect(times[94]).toBeLessThan(150);
});
