import { afterEach, expect, it, vi } from "vitest";
import { cardStamp, initCards, pendingCards, submit } from "../src/lab/cards";
import { localReport, publishAttack } from "../src/lab/attack";
import { turnWrite } from "../src/lab/turn";
import { finish, signature } from "../src/lab/battle";
import { activeTurn } from "../src/lab/turn";
import { resolveAttack } from "../src/rules/attack";
import { volleyRows } from "../src/lab/volley";
import { projected } from "../src/lab/private-events";
import * as ledger from "../src/economy/ledger";
import { LabError } from "../src/lab/settlement";

vi.mock("../src/lab/battle",()=>({
  finish:vi.fn(),
  signature:turn=>JSON.stringify([turn.stamp,turn.actor.system.hp])
}));
const privateCards=new Map();
vi.mock("../src/economy/ledger",async importOriginal=>({
  ...await importOriginal(),
  combatPrivate:async()=>Object.fromEntries([...privateCards].flatMap(([combatId,records])=>
    Object.entries(records).map(([id,raw])=>[`card_${combatId}_${id}`,raw]))),
  cardRecords:async combatId=>({...privateCards.get(combatId)}),
  saveCardRecord:async (combatId,id,value)=>{
    const records=privateCards.get(combatId)??{};
    if (value===null) delete records[id];
    else records[id]=value;
    privateCards.set(combatId,records);
  }
}));
afterEach(()=>{vi.unstubAllGlobals();vi.restoreAllMocks();vi.clearAllMocks();privateCards.clear()});

function fixture(policy="chat",{combatId="combat",messageId=n=>`m${n}`}={}){
  const hooks={},gm={id:"writer",role:4,isGM:true,active:true},messages=new Map();
  const scene={},actor={id:"f",system:{hp:{value:10}},isOwner:true,prototypeToken:{hidden:false},
    testUserPermission:(_user,level)=>level==="OWNER"};
  const token={id:"t",actor,parent:scene};
  const p={id:"p",token,actor};
  const combat={id:combatId,turn:0,round:1,active:true,started:true,combatant:p,turns:[p],
    getFlag:(_,k)=>k==="turnTracker"?"tag":undefined};
  const settings={settlement:policy,labGM:gm.id,messageMode:"blind"};
  vi.stubGlobal("CONST",{USER_ROLES:{GAMEMASTER:4}});
  vi.stubGlobal("game",{user:gm,users:new Map([[gm.id,gm]]),messages,combat,scenes:{active:scene},
    settings:{register:vi.fn(),get:(_,k)=>settings[k]},socket:{connected:true},i18n:{lang:"en",localize:k=>k}});
  vi.stubGlobal("Hooks",{on:(k,callback)=>{hooks[k]=callback}});
  const controls={};
  const doc={createElement:tag=>({tag,ownerDocument:doc,style:{},dataset:{},children:[],
    get lastElementChild(){return this.children.at(-1)},
    addEventListener(_,fn){controls[this.dataset.reborn]=fn},
    append(n){this.children.push(n)}})};
  const render=async m=>{
    const root=doc.createElement("article");
    hooks.renderChatMessageHTML(m,root);
    return root;
  };
  vi.stubGlobal("ui",{notifications:{error:vi.fn()},chat:{updateMessage:render},combat:{render:vi.fn()}});
  const create=vi.fn(async data=>{
    const msg={...data,id:messageId(messages.size),author:gm,isContentVisible:true,getFlag:(s,k)=>data.flags[s]?.[k]};
    messages.set(msg.id,msg);
    return msg;
  });
  vi.stubGlobal("document",doc);
  vi.stubGlobal("foundry",{documents:{ChatMessage:{create}},
    utils:{randomID:()=>"opaque",escapeHTML:s=>s.replaceAll("&","&amp;").replaceAll("<","&lt;").replaceAll(">","&gt;")}});
  initCards();
  const turn=activeTurn();
  const plan={title:"Secret SR 22",size:1,build:()=>({event:{id:"secret"},lines:[
    {target:"p",label:"Secret roll",detail:"1d20",damage:4}
  ]})};
  const propose=(attack=false,options={})=>submit(turn,signature(turn),{...plan,attack,...options});
  return {actor,controls,create,hooks,settings,propose,render,combat,turn,p};
}
it.each(["chat","auto"])("projects only a public reaction cue for ranged and spell cards in %s mode",async policy=>{
  const {propose,controls,settings,actor}=fixture(policy);
  for(const kind of ["strike","cast"])for(const mode of ["public","blind"]){
    settings.messageMode=mode;
    await propose(kind==="strike",{build:()=>({event:{id:"action",phase:"done",kind,ranged:kind==="strike",clock:{round:1,turn:0},
      source:"p",targets:["p"],results:{p:{damage:20}}},lines:[{target:"p",label:"hidden",detail:"1d20 vs AC",damage:20}]})});
    if(policy==="chat")await controls.applyCard();
    const event=finish.mock.calls.at(-1)[2],safe=projected(event,game.combat);
    expect(safe.reactionSource).toBe(mode==="public"?"p":undefined);
    expect(JSON.stringify(safe)).not.toMatch(/damage|hidden|1d20|AC/);
    actor.system.secret=true;
    expect(projected(event,game.combat).reactionSource).toBeUndefined();
    actor.system.secret=false;
  }
});
it("rolls the trip and its GM-only concealment check under one lock, then replays both",async()=>{
  const {propose,controls}=fixture();
  const attempts=[],dice=[];
  foundry.dice={Roll:class {
    constructor(formula){this.formula=formula}
    async evaluate(opts){
      dice.push([this.formula,opts.allowInteractive]);
      attempts.push(await turnWrite(async()=>{}).then(()=>"entered",e=>e.code));
      return {total:this.formula==="1d20"?12:73};
    }
  }};
  const build=vi.fn((_first,_count,[edit])=>({event:{id:"trip"},lines:[
    {target:"p",label:"Trip",success:true,trip:true,tripConceal:true,damage:1,detail:JSON.stringify(edit)}
  ]}));
  await propose(true,{build});
  await controls.trip();
  expect(attempts).toEqual(["Conflict","Conflict"]);
  expect(dice).toEqual([["1d20",true],["1d100",false]]);
  await controls.applyCard();
  expect(build.mock.calls.at(-1)[2][0]).toMatchObject({tripDie:12,tripChance:73});
  expect(dice).toHaveLength(2);
});
function opposedTarget(f,distance=100) {
  const {p,actor,combat}=f,scene=p.token.parent;
  CONST.GRID_TYPES={SQUARE:1};
  Object.assign(scene,{grid:{type:1,size:100,distance:5,units:"ft"},levels:{size:1},walls:new Set(),regions:new Set(),tokens:new Map()});
  actor.system.battle={threatens:true};
  Object.assign(p.token,{x:0,y:0,elevation:0,width:1,height:1,level:"floor",disposition:1,actorLink:true});
  const add=(id,x,disposition)=>{
    const a={...actor,id,uuid:id,system:{hp:{value:10},battle:{threatens:true}}};
    const token={...p.token,id,actor:a,x,disposition};
    const row={id,token,actor:a};
    combat.turns.push(row);
    return row;
  };
  const target=add("enemy",distance,-1),ally=add("friend",distance+300,1);
  for(const row of combat.turns)scene.tokens.set(row.token.id,row.token);
  Object.assign(f.turn,activeTurn());
  return {target,ally};
}

it.each([["spell",false,false,100],["distant spell",false,false,1200],["bow",true,true,100],
  ["distant bow",true,true,1200],["outside melee reach",true,false,1200]])(
  "keeps unrelated ally movement out of the %s preview",async(_,attack,ranged,distance)=>{
    const f=fixture(),{target,ally}=opposedTarget(f,distance);
    const before=cardStamp(f.turn,f.p.id,[target.id]);
    await submit(f.turn,before,{title:"Test",size:1,attack,build:()=>({
      event:{source:f.p.id,targets:[target.id],kind:attack?"strike":"cast",ranged},
      lines:[{target:target.id,label:"Test",detail:"original",damage:4}]
    })});
    ally.token.x=distance+100;
    await f.render(game.messages.get("m0"));
    await f.controls.applyCard();
    expect(finish).toHaveBeenCalledOnce();
  });
it("requires fresh adjudication if a reachable melee strike gains an opposing ally",async()=>{
  const f=fixture(),{target,ally}=opposedTarget(f);
  const plan={title:"Melee",size:1,attack:true,refresh:()=>plan,build:()=>({
    event:{source:f.p.id,targets:[target.id],ranged:false,kind:"strike"},
    lines:[{target:target.id,label:"Strike",detail:"original",damage:4}]
  })};
  await submit(f.turn,cardStamp(f.turn,f.p.id,[target.id]),plan);
  ally.token.x=200;
  delete f.controls.applyCard;
  await f.render(game.messages.get("m0"));
  expect(f.controls.applyCard).toBeUndefined();
  expect(f.controls.refreshCard).toBeTypeOf("function");
});
it.each([false,true])("preserves melee flank drift while dice are being rolled (deferred line: %s)",async manual=>{
  const f=fixture("auto"),{target,ally}=opposedTarget(f);
  const before=cardStamp(f.turn,f.p.id,[target.id]);
  ally.token.x=200;
  const plan={title:"Melee",size:1,attack:true,refresh:()=>plan,build:()=>({
    event:{source:f.p.id,targets:[target.id],ranged:false,kind:"strike"},
    lines:[{target:target.id,label:"Strike",detail:"d20 12",damage:4,manual}]
  })};
  await submit(f.turn,before,plan);
  expect(finish).not.toHaveBeenCalled();
  expect(f.controls.refreshCard).toBeTypeOf("function");
});
it("refreshes flank dependencies when a thrown strike becomes melee on recalculation",async()=>{
  const f=fixture(),{target,ally}=opposedTarget(f,300);
  const plan=()=>({title:"Thrown",attack:true,size:1,refresh:plan,build:()=>({
    event:{source:"p",targets:[target.id],ranged:target.token.x>100},
    lines:[{target:target.id,label:"Strike",detail:"d20 14",damage:6}]
  })});
  await submit(f.turn,cardStamp(f.turn,"p",[target.id]),plan());
  target.token.x=100;
  await f.render(game.messages.get("m0"));
  await f.controls.refreshCard();
  const apply=f.controls.applyCard;
  expect(apply).toBeTypeOf("function");
  ally.token.x=200;
  delete f.controls.applyCard;
  await f.render(game.messages.get("m0"));
  expect(f.controls.applyCard).toBeUndefined();
});
it("only tracks support on melee targets in a mixed attack",async()=>{
  const f=fixture(),{target,ally}=opposedTarget(f);
  const second={...target,id:"other",actor:{...target.actor,id:"otherActor",uuid:"otherActor"},
    token:{...target.token,id:"otherToken",x:0,y:100}};
  second.token.actor=second.actor;
  f.combat.turns.push(second);
  second.token.parent.tokens.set(second.token.id,second.token);
  const ids=[target.id,second.id],plan={title:"Mixed",size:2,attack:true,refresh:()=>plan,
    build:(first,count)=>({event:{source:"p",targets:ids.slice(first,first+count),ranged:first===0},
      lines:ids.slice(first,first+count).map(target=>({target,label:"Strike",detail:"d20 14",damage:6}))})};
  await submit(f.turn,cardStamp(f.turn,"p",ids),plan);
  ally.token.x=200;
  delete f.controls.applyCard;
  await f.render(game.messages.get("m0"));
  expect(f.controls.applyCard).toBeTypeOf("function");
  Object.assign(ally.token,{x:0,y:200});
  delete f.controls.applyCard;
  await f.render(game.messages.get("m0"));
  expect(f.controls.applyCard).toBeUndefined();
});
it.each(["chat","auto"])("blocks a pending magic ledger before claiming or creating a %s card",async policy=>{
  const f=fixture(policy);
  const claim=vi.fn(async()=>{});
  f.turn.intent={id:"player",claim,verify:vi.fn()};
  vi.spyOn(ledger,"ensureSettled").mockRejectedValue(new LabError("Pending"));
  await expect(f.propose(false,{build:()=>({event:{source:"p",targets:["p"],magic:{grants:[]}},
    lines:[{target:"p",label:"Spell",damage:1,detail:"1d6"}]})})).rejects.toThrow("Pending");
  expect(claim).not.toHaveBeenCalled();
  expect(f.create).not.toHaveBeenCalled();
  expect(privateCards.size).toBe(0);
  expect(finish).not.toHaveBeenCalled();
});
it("rechecks the turn after the economy preflight before taking a claim",async()=>{
  const f=fixture("auto"),claim=vi.fn(async()=>{});
  f.turn.intent={id:"player",claim,verify:vi.fn()};
  vi.spyOn(ledger,"ensureSettled").mockImplementationOnce(async()=>{f.combat.round++});
  await expect(f.propose(false,{build:()=>({event:{source:"p",targets:["p"],magic:{grants:[]}},
    lines:[{target:"p",label:"Spell",damage:1,detail:"1d6"}]})})).rejects.toThrow("StaleTurn");
  expect(claim).not.toHaveBeenCalled();
  expect(f.create).not.toHaveBeenCalled();
});
it("keeps an auto proposal reviewable when the ledger becomes pending after the claim",async()=>{
  const f=fixture("auto"),claim=vi.fn(async()=>{});
  f.turn.intent={id:"player",claim,verify:vi.fn()};
  const check=vi.spyOn(ledger,"ensureSettled").mockResolvedValueOnce(undefined).mockRejectedValueOnce(new LabError("Pending"));
  await f.propose(false,{build:()=>({event:{source:"p",targets:["p"],magic:{grants:[]}},
    lines:[{target:"p",label:"Spell",damage:1,detail:"1d6"}]})});
  expect(claim).toHaveBeenCalledOnce();
  expect(finish).not.toHaveBeenCalled();
  expect(f.controls.applyCard).toBeTypeOf("function");
  check.mockResolvedValue(undefined);
  await f.controls.applyCard();
  expect(finish).toHaveBeenCalledOnce();
  expect(claim).toHaveBeenCalledOnce();
});
it.each(["recalculate","split"])("keeps a later damage ruling after an earlier mirror hit during %s",async step=>{
  const f=fixture(),{target}=opposedTarget(f);
  target.actor.getFlag=()=>undefined;
  target.actor.system.hp.temp=0;
  const read=f.combat.getFlag;
  f.combat.getFlag=(s,k)=>k==="events"?finish.mock.calls.map(call=>({...call[2],private:false,phase:"done"})):read(s,k);
  const rows=[1,14,15].map(die=>({p:target,offset:0,facts:{
    die,ac:10,base:5,morale:0,marked:false,markedMorale:0,mirror:{key:"mirror",count:1,rolls:{1:2}},
    pool:{profile:{count:1,faces:6,flat:0,threshold:20,multiplier:2,extraD6:0},groups:[[3],[2]],confirmation:10,extra:[]}
  }}));
  const plan={title:"Three strikes",size:3,attack:true,refresh:()=>plan,build:(first,count,edits)=>{
    const {lines,changes,imageHits}=volleyRows(rows.slice(first,first+count),edits.slice(first,first+count));
    return {event:{id:"series",clock:{round:1,turn:0},source:"p",targets:[target.id],ranged:true,changes,imageHits},lines};
  }};
  const record=()=>JSON.parse(privateCards.get(f.combat.id).m0);
  foundry.applications={api:{DialogV2:{input:async()=>({damage:6,reason:"GM correction"})}}};
  await f.propose(true,plan);
  expect(record().original.map(r=>r.damage)).toEqual([0,0,3]);
  await f.controls.adjust();
  expect(record().lines[2]).toMatchObject({damage:6,reason:"GM correction"});
  if (step==="recalculate") {
    target.actor.system.hp.value=9;
    await f.render(game.messages.get("m0"));
    await f.controls.refreshCard();
    expect(record().lines[2].detail).toContain("HP → 3");
  } else {
    await f.controls.applyNext();
    expect(record()).toMatchObject({first:1,state:"review"});
  }
  expect(ui.notifications.error).not.toHaveBeenCalled();
  await f.controls.applyCard();
  expect(record()).toMatchObject({first:3,state:"closed"});
  expect(record().lines[2].damage).toBe(6);
  expect(finish.mock.calls.at(-1)[2]).toMatchObject({imageHits:["mirror"],changes:[{hp:-6}]});
});

it.each(["before preview","back during claim","back during persistence","back after ledger check"])(
  "requires recalculation of a prebuilt attack after target drift: %s",async step=>{
    const f=fixture("auto"),{target}=opposedTarget(f);
    const hp=target.actor.system.hp;
    const claim=vi.fn(async()=>{hp.value=step==="back during claim" || step==="back after ledger check"?10:7});
    f.turn.intent={id:"player",claim,verify:vi.fn()};
    const before=cardStamp(f.turn,"p",[target.id]);
    const make=amount=>({title:"Fixed roll",attack:true,size:2,refresh:()=>make(hp.value),build:(first,count)=>({
      event:{source:"p",targets:[target.id],changes:[{id:target.id,hp:-amount}],
        ...(step==="back after ledger check" && {magic:{grants:[]}})},
      lines:Array.from({length:count},(_,i)=>({target:target.id,label:"Strike",rolls:"d20 17",
        detail:`HP ${amount}`,damage:first+i===0?amount:0}))
    })});
    // The attack captures its inputs before the asynchronous roll, not at submission.
    const plan=make(hp.value);
    if (step==="back after ledger check") {
      vi.spyOn(ledger,"ensureSettled").mockImplementationOnce(async()=>{hp.value=7});
    } else if (step==="back during persistence") {
      const save=ledger.saveCardRecord;
      vi.spyOn(ledger,"saveCardRecord").mockImplementationOnce(async(...args)=>{await save(...args);hp.value=10;});
    } else hp.value=7;
    await submit(f.turn,before,plan);
    expect(finish).not.toHaveBeenCalled();
    const record=()=>JSON.parse(privateCards.get(f.combat.id).m0);
    expect(record().original[0]).toMatchObject({rolls:"d20 17",damage:10});
    const html=await f.render(game.messages.get("m0"));
    expect(html.children[0].children.some(n=>n.textContent?.includes("Targets changed"))).toBe(true);
    expect(f.controls.applyCard).toBeUndefined();
    expect(f.controls.applyNext).toBeUndefined();
    expect(f.controls.adjust).toBeUndefined();
    const refresh=f.controls.refreshCard;
    delete f.controls.refreshCard;
    await refresh();
    expect(f.controls.refreshCard).toBeUndefined();
    expect(finish).not.toHaveBeenCalled();
    expect(record().lines[0]).toMatchObject({rolls:"d20 17",damage:hp.value});
    expect(record().original[0].damage).toBe(10);
    expect(f.controls.applyCard).toBeTypeOf("function");
    expect(f.controls.applyNext).toBeTypeOf("function");
    await f.controls.applyCard();
    expect(finish).toHaveBeenCalledOnce();
    expect(finish.mock.calls[0][2].changes[0].hp).toBe(-hp.value);
    expect(claim).toHaveBeenCalledOnce();
  });

it("keeps a prebuilt attack locked until its recalculation is saved, then rejects a stale retained button",async()=>{
  const f=fixture(),{target}=opposedTarget(f),hp=target.actor.system.hp;
  const before=cardStamp(f.turn,"p",[target.id]);
  const make=amount=>({title:"Hit",size:1,refresh:()=>make(hp.value),build:()=>({
    event:{source:"p",targets:[target.id]},lines:[{target:target.id,label:"Hit",damage:amount,detail:"d20 17"}]
  })});
  const plan=make(hp.value);
  hp.value=7;
  await submit(f.turn,before,plan);
  vi.spyOn(ledger,"saveCardRecord").mockRejectedValueOnce(new LabError("Uncertain"));
  vi.spyOn(console,"error").mockImplementation(()=>{});
  await f.controls.refreshCard();
  expect(ui.notifications.error).toHaveBeenCalledWith("Reborn.Lab.Uncertain");
  expect(f.controls.applyCard).toBeUndefined();
  await f.controls.refreshCard();
  const apply=f.controls.applyCard;
  expect(apply).toBeTypeOf("function");
  hp.value=6;
  await apply();
  expect(ui.notifications.error).toHaveBeenLastCalledWith("Reborn.Lab.StaleTurn");
  expect(finish).not.toHaveBeenCalled();
});

it.each(["chat","auto"])("leaves a stale non-refreshable %s spell for handoff or discard only",async policy=>{
  const f=fixture(policy),{target}=opposedTarget(f);
  const claim=vi.fn(async()=>{});
  f.turn.intent={id:"player",claim,verify:vi.fn()};
  const before=cardStamp(f.turn,"p",[target.id]),amount=target.actor.system.hp.value;
  const plan={title:"Spell",size:1,build:()=>({
    event:{source:"p",targets:[target.id],magic:{grants:[]},changes:[{id:target.id,hp:-amount}]},
    lines:[{target:target.id,label:"Hit",damage:amount,detail:"Original d20 16"}]
  })};
  target.actor.system.hp.value=7;
  await submit(f.turn,before,plan);
  await f.render(game.messages.get("m0"));
  await f.controls.applyCard?.();
  expect(finish).not.toHaveBeenCalled();
  expect(Object.keys(f.controls).sort()).toEqual(["discardCard","manualCard"]);
  foundry.applications={api:{DialogV2:{confirm:async()=>true}}};
  await f.controls.manualCard();
  expect(JSON.parse(privateCards.get(f.combat.id).m0)).toMatchObject({state:"manual",first:0,original:[{damage:10}]});
  expect(claim).toHaveBeenCalledOnce();
  expect(finish).not.toHaveBeenCalled();
});

it("keeps original dice for manual refresh when the target changes during an auto claim",async()=>{
  const f=fixture("auto"),{target}=opposedTarget(f);
  const claim=vi.fn(async()=>{target.actor.system.hp.value=7});
  f.turn.intent={id:"player",claim,verify:vi.fn()};
  const plan={title:"Attack",size:1,attack:true,refresh:()=>plan,build:()=>({
    event:{source:"p",targets:[target.id],ranged:false},lines:[{target:target.id,label:"Strike",damage:2,detail:"d20 14"}]
  })};
  await submit(f.turn,cardStamp(f.turn,"p",[target.id]),plan);
  expect(finish).not.toHaveBeenCalled();
  expect(JSON.parse(privateCards.get(f.combat.id).m0).original[0].detail).toBe("d20 14");
  expect(f.controls.applyCard).toBeUndefined();
  await f.controls.refreshCard();
  await f.controls.applyCard();
  expect(finish).toHaveBeenCalledOnce();
  expect(claim).toHaveBeenCalledOnce();
});
it("retains an editable draft when the target changes during the final auto ledger read",async()=>{
  const f=fixture("auto"),{target}=opposedTarget(f);
  vi.spyOn(ledger,"ensureSettled").mockImplementationOnce(async()=>{target.actor.system.hp.value=7});
  const plan={title:"Spell",size:1,refresh:()=>plan,build:()=>({
    event:{source:"p",targets:[target.id],magic:{grants:[]}},lines:[{target:target.id,label:"Spell",damage:2,detail:"d20 14"}]
  })};
  await submit(f.turn,cardStamp(f.turn,"p",[target.id]),plan);
  expect(finish).not.toHaveBeenCalled();
  expect(f.controls.refreshCard).toBeTypeOf("function");
  await f.controls.refreshCard();
  await f.controls.applyCard();
  expect(finish).toHaveBeenCalledOnce();
});
it("does not reinsert the live split card when its private chat message vanishes during persistence",async()=>{
  const f=fixture(),read=f.combat.getFlag;
  f.combat.getFlag=(s,k)=>k==="events"?finish.mock.calls.map(call=>({...call[2],private:false,phase:"done"})):read(s,k);
  await f.propose(true,{size:2,build:(first,count)=>({event:{id:"strike",changes:[],clock:{round:1,turn:0}},
    lines:Array.from({length:count},(_,i)=>({target:"p",label:`Hit ${first+i}`,damage:3,detail:"d20 18"}))})});
  const m=game.messages.get("m0"),save=ledger.saveCardRecord;
  vi.spyOn(ledger,"saveCardRecord").mockImplementationOnce(async(...args)=>{
    await save(...args);
    game.messages.delete(m.id);
    f.hooks.deleteChatMessage(m);
  });
  await f.controls.applyNext();
  expect(finish).toHaveBeenCalledOnce();
  ui.chat.updateMessage=vi.fn(async()=>{});
  f.hooks.updateSetting({key:"pf1-reborn.settlement"});
  expect(ui.chat.updateMessage).not.toHaveBeenCalledWith(m);
});
it("keeps previews unposted until authorized confirmation and rejects replay from retained controls",async()=>{
  const {propose,controls,create}=fixture();
  await propose();
  expect(finish).not.toHaveBeenCalled();
  expect(JSON.stringify(create.mock.calls)).not.toMatch(/Secret|1d20/);
  const apply=controls.applyCard;
  const log=vi.spyOn(console,"error").mockImplementation(()=>{});
  await Promise.all([apply(),apply()]);
  await apply();
  log.mockRestore();
  expect(finish).toHaveBeenCalledOnce();
  expect(finish.mock.calls[0][2]).toMatchObject({private:true,card:{first:0,count:1,total:1}});
});
it.each([false,true])("ignores stale/double discards and honors the remaining-strike confirmation (%s)",async accepted=>{
  const {propose,controls,render}=fixture();
  const confirm=vi.fn(async()=>accepted);
  foundry.applications={api:{DialogV2:{confirm}}};
  const read=game.combat.getFlag;
  game.combat.getFlag=(s,k)=>k==="events"?finish.mock.calls.map(call=>({...call[2],private:false,phase:"done"})):read(s,k);
  await propose(true,{size:2,build:(first,count)=>({event:{id:"attack",clock:{round:1,turn:0},changes:[]},lines:Array.from({length:count},(_,i)=>
    ({target:"p",label:`Strike ${first+i}`,detail:"roll",damage:1,success:true}))})});
  const stale=controls.discardCard;
  await controls.applyNext();
  const log=vi.spyOn(console,"error").mockImplementation(()=>{});
  try {await stale();} finally {log.mockRestore();}
  await controls.discardCard({detail:2});
  expect(confirm).not.toHaveBeenCalled();
  await controls.discardCard({detail:1});
  expect(confirm).toHaveBeenCalledOnce();
  if (accepted) {
    const root=await render(game.messages.get("m0"));
    expect(root.children[0].children.some(n=>n.dataset.reborn==="applyCard")).toBe(false);
    expect(root.children[0].children.some(n=>n.dataset.reborn==="undoCard")).toBe(true);
    expect(finish).toHaveBeenCalledOnce();
    return;
  }
  await controls.applyCard();
  expect(finish).toHaveBeenCalledTimes(2);
  expect(finish.mock.calls[1][2].card).toMatchObject({first:1,count:1});
});
it.each(["writer","mode","health","message","connection"])("rejects old buttons after %s changes",async what=>{
  const {propose,controls,hooks,settings,actor}=fixture();
  await propose();
  if (what==="writer") settings.labGM="other";
  if (what==="health") actor.system.hp.value--;
  if (what==="mode") {hooks.updateSetting({key:"pf1-reborn.settlement"});}
  if (what==="message") game.messages.clear();
  if (what==="connection") game.socket.connected=false;
  const log=vi.spyOn(console,"error").mockImplementation(()=>{});
  await controls.applyCard();
  log.mockRestore();
  expect(finish).not.toHaveBeenCalled();
});
it("submits a deterministic automatic plan once without publishing blind results to owners",async()=>{
  const {propose,create}=fixture("auto");
  game.users.set("player",{id:"player",active:true,isGM:false});
  await propose();
  expect(finish).toHaveBeenCalledOnce();
  expect(create).toHaveBeenCalledOnce();
  expect(create.mock.calls[0][0].whisper).toEqual(["writer"]);
});
it.each(["manual","assisted","auto"])("respects personal %s when the world permits auto",async flow=>{
  const {propose,controls,settings}=fixture("auto");
  settings.flow=flow;
  game.settings.settings=new Map([["pf1-reborn.flow",{}]]);
  await propose();
  if (flow!=="auto") {
    expect(finish).not.toHaveBeenCalled();
    await controls.applyCard();
  }
  expect(finish).toHaveBeenCalledOnce();
});
it("rechecks the original player authorization immediately before any mechanical write",async()=>{
  const {controls,turn}=fixture("auto");
  let authorized=true;
  turn.intent={id:"playerIntent",claim:vi.fn(async()=>{}),verify:vi.fn(()=>{
    if (!authorized) throw new Error("Permission revoked");
  })};
  await submit(turn,signature(turn),{title:"Private",size:1,requireApproval:true,request:turn.intent.id,
    build:()=>({event:{source:"p",targets:["p"]},lines:[{target:"p",label:"Attack",detail:"Original d20: 13",damage:3}]})});
  expect(turn.intent.verify).toHaveBeenCalled();
  expect(turn.intent.claim).toHaveBeenCalledOnce();
  expect(finish).not.toHaveBeenCalled();
  authorized=false;
  const log=vi.spyOn(console,"error").mockImplementation(()=>{});
  try {await controls.applyCard();} finally {log.mockRestore();}
  expect(finish).not.toHaveBeenCalled();
  expect(privateCards.get(game.combat.id).m0).not.toMatch(/verify|Permission revoked/);
});
it("ignores an unrelated spectator, but stops a changed target until explicitly refreshed without dice",async()=>{
  const {actor,combat,turn,p,controls,render}=fixture();
  const target={...p,id:"target",actor:{...actor,id:"targetActor",system:{hp:{value:12},ac:11}},
    token:{...p.token,id:"targetToken",x:100}};
  const observer={...p,id:"observer",actor:{...actor,id:"onlooker",items:[]},
    token:{...p.token,id:"observerToken",x:300}};
  target.token.actor=target.actor;
  observer.token.actor=observer.actor;
  combat.turns.push(target,observer);
  const make=ac=>({title:"Strike",size:1,attack:true,refresh:refreshPlan,
    build:()=>({event:{source:p.id,targets:[target.id]},lines:[
      {target:target.id,label:"Strike",detail:`AC ${ac}`,rolls:"d20 13",damage:ac<=13?4:0}
    ]})});
  const refreshPlan=vi.fn(()=>make(target.actor.system.ac));
  const before=cardStamp(turn,p.id,[target.id]);
  observer.token.x=400;
  observer.actor.items.push({id:"unrelated",name:"Inventory",system:{}});
  await submit(turn,before,make(11));
  const apply=controls.applyCard;
  target.actor.system.ac=18;
  const log=vi.spyOn(console,"error").mockImplementation(()=>{});
  try {await apply();} finally {log.mockRestore();}
  expect(finish).not.toHaveBeenCalled();
  expect(refreshPlan).not.toHaveBeenCalled();
  await controls.refreshCard();
  expect(refreshPlan).toHaveBeenCalledOnce();
  const html=await render(game.messages.get("m0"));
  const text=JSON.stringify(html,(key,value)=>key==="ownerDocument"?undefined:value);
  expect(text).toContain("d20 13");
  expect(text).toContain("AC 18");
  observer.token.x=500;
  await controls.applyCard();
  expect(finish).toHaveBeenCalledOnce();
});
it("keeps healing, save facts, and reasons separate and private",async()=>{
  const {controls,create,propose,render}=fixture();
  const change={saved:"yes",healing:"7"};
  foundry.applications={api:{DialogV2:{input:vi.fn(async()=>change)}}};
  await propose(false,{build:(_a,_b,[edit])=>({event:{source:"p",targets:["p"]},
    lines:[{target:"p",label:"Healing",detail:"Original save d20 11",canChangeSave:true,
      saved:edit.saved??false,damage:0,healing:edit.healing??4}]})});
  const log=vi.spyOn(console,"error").mockImplementation(()=>{});
  try {await controls.adjust();} finally {log.mockRestore();}
  expect(JSON.parse(privateCards.get(game.combat.id).m0).lines[0].healing).toBe(4);
  change.reason="Corrected target save";
  await controls.adjust();
  expect(JSON.parse(privateCards.get(game.combat.id).m0).lines[0]).toMatchObject({
    damage:0,healing:7,saved:true,reason:change.reason
  });
  const root=await render(game.messages.get("m0"));
  const nodes=n=>[n,...n.children.flatMap(nodes)];
  expect(nodes(root).find(n=>n.className==="reborn-resolution-healing")).toMatchObject({textContent:"+7 HP"});
  expect(JSON.stringify(create.mock.calls)).not.toMatch(/Original save|Corrected target save|\+7 HP/);
});
it("retains a partial audit when the live plan is lost, and can hand off the remaining strike without replaying it",async()=>{
  const {combat,hooks,propose,controls,render}=fixture();
  const read=combat.getFlag;
  combat.getFlag=(s,k)=>k==="events"?finish.mock.calls.map(call=>({...call[2],private:false,phase:"done"})):read(s,k);
  foundry.applications={api:{DialogV2:{confirm:vi.fn(async()=>true)}}};
  await propose(true,{size:2,build:(first,count)=>({event:{id:"volley",clock:{round:1,turn:0},changes:[]},
    lines:Array.from({length:count},(_,i)=>({target:"p",label:`Strike ${first+i+1}`,detail:`d20 ${first+i+12}`,damage:1}))
  })});
  expect(await pendingCards(combat.id)).toBe(1);
  await controls.applyNext();
  const old=controls.applyCard;
  hooks.updateSetting({key:"pf1-reborn.labGM"});
  await render(game.messages.get("m0"));
  await new Promise(resolve=>setImmediate(resolve));
  const html=await render(game.messages.get("m0"));
  const nodes=n=>[n,...n.children.flatMap(nodes)];
  expect(nodes(html).some(n=>n.dataset.reborn==="applyCard")).toBe(false);
  expect(nodes(html).map(n=>n.textContent)).toEqual(expect.arrayContaining([
    "Applied 1 · Not applied 1 · Uncertain 0","Remaining strikes / rows: #2","d20 12","d20 13"
  ]));
  const log=vi.spyOn(console,"error").mockImplementation(()=>{});
  try {await old();} finally {log.mockRestore();}
  await controls.manualCard();
  expect(JSON.parse(privateCards.get(combat.id).m0)).toMatchObject({first:1,state:"manual"});
  expect(await pendingCards(combat.id)).toBe(0);
  expect(finish).toHaveBeenCalledOnce();
});
it.each(["applying","undoing","private not loaded","unprojected receipt"])("keeps deleted drafts for review during %s",async state=>{
  const {combat,hooks,propose}=fixture("chat",{combatId:"abcdefghijklmnop",messageId:()=>"qrstuvwxyzABCDEF"});
  game.ready=true;
  game.combats=[combat];
  await propose();
  const [message]=game.messages.values(),before=privateCards.get(combat.id)[message.id];
  const event={id:"E".repeat(16),private:state==="private not loaded",phase:state==="private not loaded"?"done":state};
  if(state==="unprojected receipt") {
    const ledger=await import("../src/economy/ledger");
    const read=ledger.combatPrivate;
    vi.spyOn(ledger,"combatPrivate").mockImplementation(async()=>({...await read(),
      [combat.id+event.id]:JSON.stringify({...event,private:true,phase:"done",card:{id:message.id,first:0,count:1,total:1}})}));
  } else combat.getFlag=(_,k)=>k==="events"?[event]:undefined;
  try {
    game.messages.delete(message.id);
    hooks.deleteChatMessage(message);
    await new Promise(resolve=>setImmediate(resolve));
    expect(privateCards.get(combat.id)[message.id]).toBe(before);
    ui.chat.updateMessage=vi.fn(async()=>{});
    hooks.updateSetting({key:"pf1-reborn.settlement"});
    expect(ui.chat.updateMessage).not.toHaveBeenCalledWith(message);
  } finally {vi.restoreAllMocks();}
});
it.each([["done","closed",1],["manual","manual",0],["undone","closed",0]])(
  "preserves the %s outcome on deletion after a failed cursor update",async(phase,state,first)=>{
    const {combat,hooks,propose}=fixture("chat",{combatId:"abcdefghijklmnop",messageId:()=>"qrstuvwxyzABCDEF"});
    game.ready=true;
    game.combats=[combat];
    await propose();
    const [message]=game.messages.values();
    const event={id:"E".repeat(16),phase,card:{id:message.id,first:0,count:1,total:1}};
    combat.getFlag=(_,key)=>key==="events"?[event]:undefined;
    game.messages.delete(message.id);
    hooks.deleteChatMessage(message);
    await new Promise(resolve=>setImmediate(resolve));
    expect(JSON.parse(privateCards.get(combat.id)[message.id])).toMatchObject({state,first});
  });
it.each([false,true])("detaches a deleted settlement draft without dropping its audit (cold reload: %s)",async cold=>{
  const {combat,hooks,propose}=fixture("chat",{combatId:"abcdefghijklmnop",messageId:()=>"qrstuvwxyzABCDEF"});
  game.ready=true;
  game.combats=[combat];
  await propose();
  const [message]=game.messages.values();
  const before=JSON.parse(privateCards.get(combat.id)[message.id]);
  expect(before.state).toBe("review");
  if(cold) {
    ui.chat.updateMessage=vi.fn(async()=>{});
    hooks.updateSetting({key:"pf1-reborn.labGM"});
    game.combat=null;
    game.combats=[];
    message.isContentVisible=false;
  }
  game.messages.delete(message.id);
  await hooks.deleteChatMessage?.(message,{},game.user.id);
  await new Promise(resolve=>setImmediate(resolve));
  const saved=JSON.parse(privateCards.get(combat.id)[message.id]);
  expect(saved.state).not.toBe("review");
  expect(saved).toMatchObject({nonce:before.nonce,gm:before.gm,first:before.first,original:before.original,lines:before.lines});
  expect(finish).not.toHaveBeenCalled();
});
it("offers die overrides for a single attack without offering an extra strike or an effect toggle",async()=>{
  const {propose,controls}=fixture();
  const input=vi.fn(async()=>null);
  foundry.applications={api:{DialogV2:{input}}};
  await propose(true);
  await controls.adjust();
  const html=input.mock.calls[0][0].content;
  expect(html).toContain('name="die"');
  expect(html).toContain('name="confirm"');
  expect(html).not.toContain('name="noEffect"');
  expect(controls.applyNext).toBeUndefined();
});

it.each([
  [true, [
    {target:"p",label:"Claw → <test> · Hit · Critical",success:true},
    {target:"p",label:"Claw → <test> · Miss",success:false},
    {target:"p",label:"Claw → <test> · Hit",success:true}
  ],{p:{hit:true,critical:true}},["hit","critical","miss","hit"]],
  [false,[
    {target:"p",label:"<test> · Hit · Saved",success:true},
    {target:"q",label:"<test> · Failed save · GM",success:false}
  ],{p:{hit:true,saved:true},q:{saved:false}},["hit","save-passed","save-failed"]]
])("renders structured result text and expandable formulas for attack=%s",async(attack,rows,results,expected)=>{
  const {propose,render}=fixture();
  await propose(attack,{size:rows.length,build:()=>({event:{results},
    lines:rows.map(row=>({...row,detail:"1d20 + 3 = 16",damage:4}))})});
  const html=await render(game.messages.get("m0"));
  const entries=html.children[0].children.filter(node=>node.tag==="details");
  const summaries=entries.map(node=>node.children[0]);
  expect(summaries.flatMap(node=>node.children.map(child=>child.dataset.rebornResult).filter(Boolean))).toEqual(expected);
  expect(summaries[0].children[0].textContent).toContain("<test>");
  expect(entries.map(node=>node.children[1].textContent)).toEqual(rows.map(()=>"1d20 + 3 = 16"));
});

it("adds only a theme hook to the owner-only damage receipt",async()=>{
  const {propose,create,settings}=fixture("auto");
  settings.messageMode="public";
  game.users.set("owner",{id:"owner",active:true,isGM:false});
  await propose();
  expect(create.mock.calls[1][0]).toEqual({whisper:["owner"],flags:{},
    content:'<p class="reborn-owner-result">Your target resolved, damage: 4</p>'});
});

it("keeps an unbypassed legacy requirement local when zero physical damage reaches DR",async()=>{
  const {create}=fixture();
  const result=resolveAttack({
    die:12,base:6,ac:15,morale:0,markedMorale:0,marked:false,
    pool:{profile:{count:1,faces:6,flat:-3,threshold:20,multiplier:2,extraD6:0},groups:[[3],[4]],confirmation:8,extra:[]},
    components:{scheme:{name:"Example",parts:[],tags:[]},dr:5,bypass:"silver",enhancement:0,energy:{}}
  },{die:12,adjustment:0,damage:null});
  expect(result.mixed).toMatchObject({physical:0,bypass:false,dr:0,required:"silver"});
  await publishAttack({id:"outside"},"source","target",result);
  expect(JSON.stringify(create.mock.calls[0])).not.toContain("silver");
  expect(localReport(await create.mock.results[0].value)).toContain("DR/silver");
});
it("keeps a marked attack breakdown private and escapes dynamic text in its saved HTML",async()=>{
  const {create}=fixture();
  const result=resolveAttack({
    die:20,base:3,ac:17,morale:0,markedMorale:0,marked:false,notes:["<formula>"],
    pool:{profile:{count:1,faces:6,flat:0,threshold:20,multiplier:2,extraD6:0},groups:[[6],[1]],confirmation:20,extra:[]},
    components:{scheme:{name:"<Claw>",parts:[]},dr:0,bypass:"none",enhancement:0,energy:{}}
  },{die:20,adjustment:0,damage:null});
  await publishAttack({id:"report"},"<attacker>","<target>",result);
  const [receipt]=create.mock.calls[0];
  expect(receipt.whisper).toEqual(["writer"]);
  expect(receipt.content).toContain('<summary class="reborn-result-critical">&lt;attacker&gt; → &lt;target&gt; · &lt;Claw&gt;');
  expect(receipt.content).toContain("<div>&lt;formula&gt;</div>");
  expect(receipt.content).not.toMatch(/<(attacker|target|Claw|formula)>/);
  await publishAttack({id:"private",private:true},"<attacker>","<target>",result);
  const [restricted]=create.mock.calls[1];
  expect(restricted.whisper).toEqual(["writer"]);
  expect(restricted.content).not.toMatch(/formula|attacker|target|Claw|DR/);
  expect(restricted.flags["pf1-reborn"]).toEqual({attackReport:"private"});
  result.mixed.bypass=true;
  result.mixed.required="coldIron";
  await publishAttack({id:"outside"},"source","target",result);
  expect(JSON.stringify(create.mock.calls[2])).not.toMatch(/coldIron|formula/);
  expect(localReport(await create.mock.results[2].value)).toContain("coldIron");
});
