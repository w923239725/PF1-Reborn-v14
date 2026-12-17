import { afterEach, expect, it, vi } from "vitest";
import { initCards, submit } from "../src/lab/cards";
import { localReport, publishAttack } from "../src/lab/attack";
import { turnWrite } from "../src/lab/turn";
import { finish, signature } from "../src/lab/battle";
import { activeTurn } from "../src/lab/turn";
import { resolveAttack } from "../src/rules/attack";
import { projected } from "../src/lab/private-events";

vi.mock("../src/lab/battle",()=>({
  finish:vi.fn(),
  signature:turn=>JSON.stringify([turn.stamp,turn.actor.system.hp])
}));
afterEach(()=>{vi.unstubAllGlobals();vi.clearAllMocks()});

function fixture(policy="chat"){
  const hooks={},gm={id:"writer",isGM:true,active:true},messages=new Map();
  const scene={},actor={id:"f",system:{hp:{value:10}},isOwner:true,prototypeToken:{hidden:false},
    testUserPermission:(_user,level)=>level==="OWNER"};
  const token={id:"t",actor,parent:scene};
  const p={id:"p",token,actor};
  const combat={id:"combat",turn:0,round:1,active:true,started:true,combatant:p,turns:[p],
    getFlag:(_,k)=>k==="turnTracker"?"tag":undefined};
  const settings={settlement:policy,labGM:gm.id,messageMode:"blind"};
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
    const msg={...data,id:"m"+messages.size,author:gm,isContentVisible:true,getFlag:(s,k)=>data.flags[s]?.[k]};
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
  return {actor,controls,create,hooks,settings,propose,render};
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
  await propose(true,{size:2,build:(first,count)=>({event:{id:"attack",changes:[]},lines:Array.from({length:count},(_,i)=>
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
