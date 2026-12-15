import { afterEach, expect, it, vi } from "vitest";
import { initCards, submit } from "../src/lab/cards";
import { finish, signature } from "../src/lab/battle";
import { activeTurn } from "../src/lab/turn";

vi.mock("../src/lab/battle",()=>({
  finish:vi.fn(),
  signature:turn=>JSON.stringify([turn.stamp,turn.actor.system.hp])
}));
afterEach(()=>{vi.unstubAllGlobals();vi.clearAllMocks()});

function fixture(policy="chat"){
  const hooks={},gm={id:"writer",isGM:true,active:true},messages=new Map();
  const scene={},actor={id:"f",system:{hp:{value:10}},isOwner:true};
  const token={id:"t",actor,parent:scene};
  const p={id:"p",token,actor};
  const combat={id:"combat",turn:0,round:1,active:true,started:true,combatant:p,turns:[p],
    getFlag:(_,k)=>k==="turnTracker"?"tag":undefined};
  const settings={settlement:policy,labGM:gm.id,messageMode:"blind"};
  vi.stubGlobal("game",{user:gm,users:new Map([[gm.id,gm]]),messages,combat,scenes:{active:scene},
    settings:{register:vi.fn(),get:(_,k)=>settings[k]},socket:{connected:true},i18n:{lang:"en",localize:k=>k}});
  vi.stubGlobal("Hooks",{on:(k,callback)=>{hooks[k]=callback}});
  const controls={};
  const doc={createElement:()=>({ownerDocument:doc,style:{},dataset:{},addEventListener(_,fn){controls[this.dataset.reborn]=fn},
    append(n){this.lastElementChild=n}})};
  const render=async m=>hooks.renderChatMessageHTML(m,doc.createElement());
  vi.stubGlobal("ui",{notifications:{error:vi.fn()},chat:{updateMessage:render},combat:{render:vi.fn()}});
  const create=vi.fn(async data=>{
    const msg={...data,id:"m"+messages.size,author:gm,isContentVisible:true,getFlag:(s,k)=>data.flags[s][k]};
    messages.set(msg.id,msg);
    return msg;
  });
  vi.stubGlobal("foundry",{documents:{ChatMessage:{create}},utils:{randomID:()=>"opaque"}});
  initCards();
  const turn=activeTurn();
  const plan={title:"Secret SR 22",size:1,build:()=>({event:{id:"secret"},lines:[
    {target:"p",label:"Secret roll",detail:"1d20",damage:4}
  ]})};
  const propose=(attack=false)=>submit(turn,signature(turn),{...plan,attack});
  return {actor,controls,create,hooks,settings,propose};
}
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
