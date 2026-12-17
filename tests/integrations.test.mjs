import { afterEach, expect, it, vi } from "vitest";
import { emit, localDice, stages } from "../src/lifecycle";

afterEach(()=>{vi.useRealTimers();vi.restoreAllMocks();vi.unstubAllGlobals();});

async function fixture() {
  vi.useFakeTimers();
  const events={};
  const user={id:"gm",isGM:true,active:true};
  const settings={labGM:"gm",lifecycle:true,fx:true,camera:true,externalHUD:true,nativeHUD:true,portraitBridge:true,diceBridge:true};
  const scene={id:"scene",tokens:[]};
  const actor={id:"actor",type:"character",name:"A",isOwner:true,visible:true,img:"portrait.png",
    prototypeToken:{texture:{src:"original.webp"}},testUserPermission:()=>true,system:{hp:{value:10},battle:{}},getFlag:()=>null};
  const token={id:"t",actor,parent:scene,object:{isVisible:true}};
  scene.tokens.push(token);
  scene.tokens.get=id=>scene.tokens.find(t=>t.id===id);
  const p={id:"combatant",actor,token},combat={id:"battle",started:true,active:true,round:1,turn:0,turns:[p],
    combatant:p,getFlag:(_,k)=>k==="turnTracker"?"open":undefined,update:vi.fn()};
  const game={user,users:new Map([[user.id,user]]),ready:true,system:{},scenes:Object.assign([scene],{active:scene}),
    actors:new Map([[actor.id,actor]]),socket:{connected:true},combat,combats:[combat],
    settings:{get:(_,k)=>settings[k],register:vi.fn()},modules:new Map([["dice-so-nice",{active:true}]]),
    i18n:{localize:k=>k},dice3d:{showForRoll:vi.fn(async()=>{throw Error("provider unavailable")})}};
  vi.stubGlobal("game",game);
  vi.stubGlobal("Hooks",{events,on:(key,fn)=>{(events[key]??=[]).push({fn});}});
  vi.stubGlobal("foundry",{documents:{Combat:class{}},applications:{api:{DialogV2:{confirm:vi.fn(async()=>false)}}},
    utils:{escapeHTML:k=>k},dice:{Roll:{fromData:vi.fn(data=>({toJSON:()=>data,total:data.total}))}}});
  const {initIntegrations}=await import("../src/integrations");
  initIntegrations();
  return {game,api:game.system.api.v1,token,settings,actor,combat};
}

async function dockFixture(player=false) {
  const f=await fixture();
  const {actor,token,combat,game,settings}=f;
  if (player) game.user={id:"owner",active:true,isGM:false};
  game.time={worldTime:10};
  game.i18n.format=k=>k;
  game.i18n.lang="en";
  game.user.targets=new Set();
  actor.items=[];
  Object.assign(actor.system,{spellSlots:{},damage:{count:1,faces:6,flat:2,threshold:20,multiplier:2},
    ac:18,attack:{base:5},magic:{bow:false},loadout:{active:"",profiles:[],bab:2,bypass:"none"},
    battle:{opportunities:3,reflexes:true,threatens:true,level:5,dc:17},extensions:{pools:{}}});
  Object.assign(token,{actorId:actor.id,name:"<b>owner</b>",actorLink:true});
  const entries=[],log=[];
  combat.getFlag=(_,key)=>key==="turnTracker"?settings.tracker??"enabled":key==="events"?log:
    key.startsWith("turns.")?{revision:entries.length,entries}:undefined;
  combat.nextTurn=vi.fn();
  const turn=await import("../src/hud/turn");
  const actions=await import("../src/hud/actions");
  return {...f,...turn,...actions,entries,log};
}

it.each(["actor","owner","token","sight","secret","combatant","setting","paused","writer","unsettled"])(
  "removes the dock and rejects stale control after %s changes",async kind=>{
    const f=await dockFixture(kind==="secret");
    const {actor,combat,focus,token,settings}=f,view=focus();
    expect(view.actor).toBe(actor);
    const action=f.economy(view)[0];
    if(kind==="actor") token.actor=null;
    if(kind==="owner") actor.testUserPermission=()=>false;
    if(kind==="token") token.hidden=true;
    if(kind==="sight") token.object.isVisible=false;
    if(kind==="secret") actor.system.secret=true;
    if(kind==="combatant") combat.combatant.hidden=true;
    if(kind==="setting") settings.nativeHUD=false;
    if(kind==="paused") settings.tracker=false;
    if(kind==="writer") settings.labGM="other";
    if(kind==="unsettled") f.log.push({phase:"undoing"});
    expect(focus()).toBeNull();
    await expect(f.dispatch(view,action,f.economy)).rejects.toThrow("StaleTurn");
    expect(combat.update).not.toHaveBeenCalled();
  });

it("keeps the physical move light separate from conversion, immediate debt and AoO cycles",async()=>{
  const f=await dockFixture();
  const lamps=()=>Object.fromEntries(f.economy(f.focus()).map(t=>[t.key,t.count]));
  expect(lamps()).toEqual({standard:"1",move:"1",step:"1",swift:"1",aoo:"3"});
  f.entries.push(...["walk","immediate"].map(kind=>({kind,diagonals:0,seen:[]})));
  f.log.push({phase:"done",source:"combatant",kind:"aoo",cycle:1,clock:{round:1,turn:0}});
  expect(lamps()).toEqual({standard:"1",move:"0",step:"0",swift:"0",aoo:"2"});
  f.entries.length=0;f.combat.round=2;
  expect(lamps().aoo).toBe("3");
});
it("rechecks the current turn after the end-turn dialog, including loss of writer",async()=>{
  const f=await dockFixture();
  const end=()=>f.controls(f.focus()).find(t=>t.key==="end");
  const ask=foundry.applications.api.DialogV2.confirm;
  ask.mockImplementationOnce(async()=>{f.combat.round++;return true;});
  await expect(end().run()).rejects.toThrow("StaleTurn");
  ask.mockImplementationOnce(async()=>{f.settings.labGM="other";return true;});
  await expect(end().run()).rejects.toThrow();
  expect(f.combat.nextTurn).not.toHaveBeenCalled();
  f.settings.labGM="gm";
  ask.mockResolvedValueOnce(true);
  await end().run();
  expect(f.combat.nextTurn).toHaveBeenCalledOnce();
});
it("player lights only whisper to the designated GM; no direct writes, targets or private details",async()=>{
  const f=await dockFixture(true);
  const view=f.focus();
  expect(f.controls(view).map(t=>t.key)).toEqual(["end","delay","ready"]);
  const create=vi.fn(async()=>({}));
  foundry.documents.ChatMessage={create};
  vi.stubGlobal("ui",{notifications:{info:vi.fn()}});
  f.log.push({id:"secret",private:true,phase:"done",summary:"Hidden DC 97",source:"",targets:[],kind:"ruling",
    clock:{turn:0,round:1},playerEffects:[{subject:"combatant",bonuses:[],rounds:3,condition:"prone"}]});
  const target={get document(){throw Error("Read a target while previewing");}};
  game.user.targets.add(target);
  const entries=f.tiles(view,"attacks","");
  expect(entries.map(t=>t.key)).toEqual(["strike","full"]);
  expect(entries.find(t=>t.key==="full").run).toBeTypeOf("function");
  expect(entries[0].hint()).toContain("1d6+2");
  expect(JSON.stringify(f.badges(view))).not.toMatch(/Hidden|secret|97/);
  const action=f.economy(view)[0];
  await f.dispatch(view,action,f.economy);
  expect(create).toHaveBeenCalledWith(expect.objectContaining({whisper:["gm","owner"]}));
  expect(f.combat.update).not.toHaveBeenCalled();
});
it("shows only readable, active badges, using remaining clock time rather than full duration",async()=>{
  const f=await dockFixture();
  const buff={name:"Live",type:"buff",system:{enabled:true},visible:true,testUserPermission:()=>true};
  f.actor.items.push(buff,{...buff,name:"Secret",visible:false},{...buff,name:"Off",system:{enabled:false}});
  f.actor.system.timed={entries:[{id:"1234567812345678",level:1,end:19,kind:"condition",key:"prone"}]};
  const badges=f.badges(f.focus());
  expect(badges.map(b=>b.name)).toEqual(["Live","Reborn.Battle.prone"]);
  expect(badges[1].detail).toContain("9 ");
});
it("only offers player attacks on linked NPCs with a companion bond",async()=>{
  const f=await dockFixture(true);
  expect(f.tiles(f.focus(),"attacks","")[0].run).toBeTypeOf("function");
  f.actor.type="npc";
  expect(f.tiles(f.focus(),"attacks","")[0].run).toBeUndefined();
  f.actor.system.masterLink={master:"hero"};
  game.actors.set("hero",{...f.actor,id:"hero",type:"character",system:{...f.actor.system,masterLink:null}});
  expect(f.tiles(f.focus(),"attacks","")[0].run).toBeTypeOf("function");
});
it("does not requeue rendering or issue notifications for a preview needing a GM ruling",async()=>{
  await dockFixture();
  const {LabError}=await import("../src/lab/settlement");
  const {hintText}=await import("../src/hud/dock");
  const raf=vi.fn();
  vi.stubGlobal("requestAnimationFrame",raf);
  expect(hintText(()=>{throw new LabError("Manual")})).toBe("Reborn.Dock.manual");
  expect(raf).not.toHaveBeenCalled();
  expect(()=>hintText(()=>{throw new LabError("Conflict")})).toThrow("Conflict");
});
it("offers an owned selection as read-only when the active combatant is hidden",async()=>{
  const f=await dockFixture(true),scene=f.token.parent;
  f.token.hidden=true;
  f.token.object.controlled=true;
  const secret={...f.actor,id:"secret",system:{...f.actor.system,secret:true}};
  game.actors.set(secret.id,secret);
  scene.tokens.push({id:"skip",parent:scene,actor:secret,actorId:secret.id,object:{isVisible:true,controlled:true}});
  const own={...f.actor,id:"ally",name:"Open"};
  game.actors.set(own.id,own);
  scene.tokens.push({id:"other",parent:scene,actor:own,actorId:own.id,object:{isVisible:true,controlled:true}});
  const view=f.focus();
  expect(view.actor).toBe(own);
  expect(view.turn).toBeNull();
  expect(f.controls(view)).toEqual([]);
  expect(f.economy(view)).toEqual([]);
});
it.each([false,true])("counts down a granted condition, capped by spell expiry (anonymous: %s)",async player=>{
  const f=await dockFixture(player);
  const grant={subject:"combatant",condition:"blind",rounds:6,bonuses:[]};
  const end={round:4,turn:0};
  f.log.push({id:"effect",phase:"done",clock:{round:1,turn:0},kind:"cast",source:"",targets:[],
    ...(player?{private:true,playerEffects:[grant],expiry:end}:
      {magic:{grants:[{...grant,spell:"glitterdust",caster:"combatant"}],end}})});
  const badge=()=>f.badges(f.focus()).find(b=>b.name==="Reborn.Battle.blind");
  expect(badge().detail).toContain("3 Reborn.Dock.turns");
  f.combat.round=3;
  expect(badge().detail).toContain("1 Reborn.Dock.oneRound");
  f.combat.round=4;
  expect(badge()).toBeUndefined();
});
it("retains the longest active grant when an ordinary effect with the same condition ends earlier",async()=>{
  const f=await dockFixture(),clock={round:1,turn:0};
  f.log.push({id:"short",phase:"done",clock,effect:{subject:"combatant",kind:"stunned",end:{round:2,turn:0}}},
    {id:"long",phase:"done",clock,magic:{grants:[{subject:"combatant",condition:"stunned",rounds:4,bonuses:[],spell:"shout"}]}});
  const badge=()=>f.badges(f.focus()).find(b=>b.name==="Reborn.Battle.stunned");
  expect(badge().detail).toContain("4 Reborn.Dock.turns");
  f.combat.round=3;
  expect(badge().detail).toContain("2 Reborn.Dock.turns");
});
it("isolates a damaged ability counter without disabling healthy actions or inventing a remaining use",async()=>{
  const f=await dockFixture();
  const ability=id=>({id,name:id,parent:f.actor,type:"feat",visible:true,testUserPermission:()=>true,_stats:{modifiedTime:1},
    system:{technique:{template:"special",uses:2,parts:[{type:"fire",count:1,faces:6,flat:0}]}}});
  f.actor.items.push(ability("bad"),ability("good"));
  f.actor.getFlag=(_,k)=>k==="techniqueUses.bad"?{ids:"broken"}:undefined;
  const warn=vi.spyOn(console,"warn").mockImplementation(()=>{});
  const [bad,good]=f.tiles(f.focus(),"items","");
  expect(bad).toMatchObject({count:"?",hint:"Reborn.Dock.manual"});
  expect(bad.run).toBeUndefined();
  expect(good.count).toBe("2");
  expect(good.run).toBeTypeOf("function");
  expect(warn).toHaveBeenCalledOnce();
});
it.each(["wizard","sorcerer"])("disables metamagic until a matching %s variant has an unspent slot",async book=>{
  const f=await dockFixture(),slots=f.actor.system.spellSlots;
  const tile=()=>f.tiles(f.focus(),"powers","").find(t=>t.key==="meta");
  slots[`${book}-1`]={capacity:1,known:["burning-hands"],prepared:[],spent:[]};
  expect(tile().run).toBeUndefined();
  expect(tile().hint).toBe("Reborn.Dock.noMeta");
  const variant={spell:"burning-hands",meta:["empower"]};
  const row=slots[`${book}-3`]={capacity:1,prepared:[],spent:[],metamagic:book==="wizard"?[variant]:[]};
  expect(tile().run).toBeTypeOf("function");
  row.spent.push({id:"use",...variant});
  expect(tile().run).toBeUndefined();
});
it("P16BR1 offers only the new spontaneous candidate but keeps explicit old spells in the HUD and cast menu",async()=>{
  const f=await dockFixture(),{castMenu}=await import("../src/spells/cast");
  Object.assign(f.token.parent,{grid:{type:1,size:100,distance:5,units:"ft"},levels:new Map(),walls:new Map(),regions:new Map()});
  const stops=[];
  game.packs=new Map();
  const keys=()=>f.tiles(f.focus(),"spells","sorcerer-1").map(row=>row.key);
  const input=foundry.applications.api.DialogV2.input=vi.fn(async()=>null);
  try {
    for (const sourcePack of ["primary","upgrade"]) {
      const label={name:"Test Pulse",description:"Pulse"},collection=`${sourcePack}.items`;
      const docId=sourcePack.padEnd(16,"x");
      game.modules.set(sourcePack,{active:true});
      game.packs.set(collection,{collection,documentName:"Item",visible:true,testUserPermission:()=>true});
      stops.push(f.api.registerContentPack({version:1,sourcePack,sourceBook:{id:sourcePack,en:sourcePack,cn:sourcePack},
        ...(sourcePack==="upgrade" && {priority:2,replacesPacks:["primary"]}),
        entries:[{pack:"items",type:"spell",docId,contentId:`${sourcePack}--pulse`,en:label,cn:label,
          bindings:[{book:"sorcerer",level:1}]}]}));
    }
    const row=f.actor.system.spellSlots["sorcerer-1"]={capacity:1,prepared:[],spent:[]};
    expect(keys().filter(k=>k.includes("--pulse"))).toEqual(["spell:sorcerer-1:upgrade--pulse:"]);
    await expect(castMenu(f.focus().turn,"manual","primary--pulse")).rejects.toThrow("NoSlots");
    row.known=["primary--pulse"];
    expect(keys()).toEqual(["spell:sorcerer-1:primary--pulse:"]);
    await castMenu(f.focus().turn,"manual","primary--pulse");
    expect(input.mock.calls[0][0].content).toContain("Test Pulse");
  } finally {for (const stop of stops.reverse())stop();}
});
it("presents unlimited, prepared, specialist, spontaneous and spent spell variants without rolling",async()=>{
  const f=await dockFixture();
  f.actor.system.spellSlots={
    "wizard-0":{capacity:1,prepared:["ray-of-frost"],spent:[]},
    "wizard-1":{capacity:2,prepared:["magic-missile","magic-missile"],special:"shield",spent:[{id:"a",spell:"shield"}]},
    "sorcerer-1":{capacity:1,prepared:[],known:["magic-missile"],spent:[{id:"b",spell:"magic-missile"}]},
    "wizard-3":{capacity:1,prepared:[],metamagic:[{spell:"burning-hands",meta:["empower"]}],spent:[]}
  };
  const rows=circle=>f.tiles(f.focus(),"spells",circle);
  expect(rows("wizard-0")[0].count).toBe("∞");
  expect(rows("wizard-1").map(v=>v.count)).toEqual(["2","0"]);
  expect(rows("sorcerer-1")[0].run).toBeUndefined();
  expect(rows("wizard-3")[0].hint()).toContain("DC 17");
  expect(rows("wizard-3")[0].key).toContain("empower");
});

it("uses the same HUD permission checks at preview and confirmation without exposing mutable state",async()=>{
  const {api,token,settings,actor,combat}=await fixture();
  const row=api.previewAction("t","standard");
  expect(row.enabled).toBe(true);
  expect(Object.isFrozen(row)).toBe(true);
  expect(api.queryModifiers("t")).toEqual([]);
  expect(api.portrait("actor").prototypeToken.texture.src).toBe("original.webp");
  await api.requestAction("t","standard",row.stamp);
  expect(foundry.applications.api.DialogV2.confirm).toHaveBeenCalledOnce();
  expect(combat.update).not.toHaveBeenCalled();
  combat.round++;
  await expect(api.requestAction("t","standard",row.stamp)).rejects.toThrow("StaleTurn");
  token.hidden=true;
  expect(()=>api.queryModifiers("t")).toThrow();
  token.hidden=false;
  actor.isOwner=false;
  expect(()=>api.portrait("actor")).toThrow();
  actor.isOwner=true;
  settings.externalHUD=false;
  expect(()=>api.listActions("t")).toThrow("Blocked");
  settings.portraitBridge=false;
  expect(()=>api.portrait("actor")).toThrow();
  expect(api.preferences.find(r=>r.key==="externalTrade").scope).toBe("world");
  expect(api.preferences.find(r=>r.key==="camera").scope).toBe("client");
});

it("isolates provider data, filters conditions and removes dependent modifiers on unload",async()=>{
  const {api,actor,game}=await fixture();
  const {stacked}=await import("../src/spells/engine");
  actor.system.hp.max=12;
  const {provided}=await import("../src/providers");
  const read=()=>stacked(provided(actor),"attack");
  const type=api.registerBonusType("lab:stance","highest");
  const data={modifiers:[{type:"lab:stance",stat:"attack",value:3},{type:"lab:stance",stat:"attack",value:6,when:"wounded"}]};
  const dispose=api.registerRuleProvider("lab:stance-a",data);
  try {
    data.modifiers[1].value=100;
    expect(read()).toBe(6);
    actor.system.hp.value=12;
    expect(read()).toBe(3);
    const getter=vi.fn();
    for (const invalid of [async()=>[],{modifiers:[{stat:"hp",type:"lab:stance",value:99}]},
      Object.defineProperty({},"modifiers",{get:getter}),{modifiers:[],script:"untrusted"}]) {
      expect(()=>api.registerRuleProvider("lab:bad",invalid)).toThrow();
    }
    expect(getter).not.toHaveBeenCalled();
    expect(read()).toBe(3);
    type();
    expect(read()).toBe(0);
    const sum=api.registerBonusType("lab:stance","sum");
    const replacement=api.registerRuleProvider("lab:stance-a",{modifiers:[
      {type:"lab:stance",stat:"attack",value:1},{type:"lab:stance",stat:"attack",value:3}
    ]});
    try {
      dispose();
      expect(read()).toBe(4);
      game.user.isGM=false;
      expect(()=>api.registerBonusType("lab:unapproved")).toThrow();
      expect(read()).toBe(0);
    } finally {replacement();sum();}
  } finally {dispose();type();}
});

it("cuts off both summaries when permission or visibility changes and never returns private receipt data",async()=>{
  const {api,game,token,actor,combat}=await fixture();
  const {energyTypes}=await import("../src/rules/mitigation");
  Object.assign(actor.system,{magic:{bow:false,natural:false},hp:{value:8,max:10,temp:0},ac:14,defenses:{touch:12,flat:12,flatTouch:10,maneuver:16},
    spellSlots:{"wizard-1":{capacity:3,known:["a"],prepared:["a","a"],spent:[{id:"secret-roll",spell:"a"}]}},
    attack:{base:5,cmb:3},battle:{fort:4,ref:3,will:2,reach:5},damage:{count:1,faces:8,flat:2},
    loadout:{profiles:[],active:"",bab:2,bypass:"none"},
    energy:Object.fromEntries(energyTypes.map(k=>[k,{immune:false,resistance:0}]))});
  actor.items=[];token.actorId=actor.id;
  game.user.isGM=false;
  const panel=api.getActorSummary(actor.id),book=api.getSpellbookSummary(actor.id);
  expect(Object.isFrozen(panel.hp)).toBe(true);
  expect(Object.isFrozen(book.slots[0])).toBe(true);
  expect(book.slots[0].remaining).toBe(2);
  expect(JSON.stringify([panel,book])).not.toContain("secret-roll");
  actor.system.hp.value=7;
  expect(panel.hp.value).toBe(8);
  const denied=()=>{
    for (const read of [api.getActorSummary,api.getSpellbookSummary]) {
      expect(()=>read(actor.id)).toThrow("Unavailable");
      expect(()=>read("unknown")).toThrow("Unavailable");
    }
  };
  actor.system.secret=true;denied();actor.system.secret=false;
  token.hidden=true;denied();token.hidden=false;
  combat.combatant.hidden=true;denied();combat.combatant.hidden=false;
  actor.testUserPermission=()=>false;denied();
});

it("reports effective granted and suppressed states and refuses incomplete books or private receipts",async()=>{
  const {api,actor,game,combat,token}=await fixture();
  const source={kind:"suppress",target:"shaken",type:"luck",ability:"str",when:"always",amount:1,reason:"Test"};
  const {energyTypes}=await import("../src/rules/mitigation");
  actor.items=[];
  Object.assign(actor.system,{magic:{bow:false,natural:false},damage:{},defenses:{},attack:{},spellSlots:{"wizard-2":null},
    timed:{entries:[{id:"a".repeat(16),kind:"condition",key:"shaken",level:1,end:500}]},
    house:{entries:[source,{...source,kind:"grant",target:"prone"}]},
    loadout:{profiles:[],active:"",bab:0,bypass:"none"},energy:Object.fromEntries(energyTypes.map(k=>[k,{}]))});
  expect(api.getActorSummary(actor.id).conditions).toEqual(["prone"]);
  token.actorLink=true;
  expect(api.getActorSummary(actor.id).conditions).toEqual(["prone"]);
  combat.getFlag=(_,k)=>k==="events"?[{private:true,id:"missing"}]:undefined;
  expect(()=>api.getActorSummary(actor.id)).toThrow("Unavailable");
  expect(()=>api.getSpellbookSummary(actor.id)).toThrow("Invalid");
  game.combat=null;actor.system.loadout={};
  expect(()=>api.getActorSummary(actor.id)).toThrow("Invalid");
});

it("delivers a frozen resolved effect to the FX bridge and drops it if a target becomes hidden",async()=>{
  const {api,token,settings}=await fixture();
  const fx=vi.fn(),off=api.subscribe("fx",fx);
  const target={...token,id:"target"};
  const signal={source:token,targets:[{token:target}],actionId:"action",contentId:"cast",visibility:"gm",
    fxPreset:{style:"beam",color:"azure",asset:"jb2a.local.test"}};
  game.modules.set("sequencer",{active:true});
  token.parent.tokens.get=id=>id===token.id?token:target;
  const failure=Error("provider unavailable");
  vi.stubGlobal("Sequence",class {effect(){throw failure}});
  const warn=vi.spyOn(console,"warn").mockImplementation(()=>{});
  emit("actionResolved",signal);expect(fx).not.toHaveBeenCalled();
  await vi.runAllTimersAsync();
  expect(warn).toHaveBeenCalledWith("Reborn | Presentation",failure);
  expect(fx.mock.calls[0][0].fxPreset).toEqual(signal.fxPreset);
  expect(Object.isFrozen(fx.mock.calls[0][0].fxPreset)).toBe(true);
  emit("actionResolved",signal);target.hidden=true;
  await vi.runAllTimersAsync();
  settings.fx=false;target.hidden=false;emit("actionResolved",signal);await vi.runAllTimersAsync();
  expect(fx).toHaveBeenCalledOnce();off();
});
it("routes all seven stages to independent local subscribers without forwarding blind events or awaiting providers",async()=>{
  const {api,token,settings}=await fixture();
  const signal={source:token,actionId:"intent",contentId:"combat.test",visibility:"gm",targets:[{token}]};
  const warn=vi.spyOn(console,"warn").mockImplementation(()=>{});
  const fx=vi.fn(),camera=vi.fn();
  const off=[api.subscribe("fx",()=>{throw Error("sync")}),api.subscribe("camera",async()=>{throw Error("async")}),
    api.subscribe("camera",camera),api.subscribe("fx",fx)];
  for (const k of stages) emit(k,signal);
  expect(fx).not.toHaveBeenCalled();
  await vi.runAllTimersAsync();
  expect(fx.mock.calls.map(([p])=>p.stage)).toEqual(stages);
  expect(camera).toHaveBeenCalledTimes(7);
  expect(warn).toHaveBeenCalledTimes(14);
  emit("actionRolled",{...signal,blind:true});
  await vi.runAllTimersAsync();
  settings.fx=false;settings.camera=false;
  emit("actionResolved",signal);
  await vi.runAllTimersAsync();
  expect(camera).toHaveBeenCalledTimes(7);
  expect(fx).toHaveBeenCalledTimes(7);
  off.forEach(stop=>stop());
});

it("copies one evaluated roll for local GM display with no reroll; blind, disabled and unready paths are silent",async()=>{
  const {game,settings}=await fixture();
  const warn=vi.spyOn(console,"warn").mockImplementation(()=>{});
  const roll={total:17,evaluate:vi.fn(),toJSON:()=>({evaluated:true,total:17})};
  localDice(roll);
  localDice(roll,true);
  localDice({...roll,toJSON:()=>({evaluated:false})});
  expect(game.dice3d.showForRoll).not.toHaveBeenCalled();
  await vi.runAllTimersAsync();
  expect(game.dice3d.showForRoll).toHaveBeenCalledWith(expect.objectContaining({total:17}),game.user,false,["gm"],false);
  expect(game.dice3d.showForRoll.mock.calls[0][0]).not.toBe(roll);
  settings.diceBridge=false;
  localDice(roll);
  await vi.runAllTimersAsync();
  expect(game.dice3d.showForRoll).toHaveBeenCalledOnce();
  expect(warn).toHaveBeenCalledOnce();
  expect(roll.evaluate).not.toHaveBeenCalled();
});
