import { afterEach, expect, it, vi } from "vitest";
import { afflictionStatus, applyTreatment, initialSurvival, resolveNonlethalDamage, snapshot, zeros } from "../src/depth/rules";
import { expiredLabels, treat, undoDepth, view } from "../src/depth/service";
import { restRisk } from "../src/depth/health";
import { initPartyInvites, inviteParty, rollPartyInvite, settlePartyReceipt } from "../src/depth/party-invites";

const scope="pf1-reborn", id=n=>String(n).padStart(16,"0");
const clock={now:100,combat:"fight",round:3,turn:""};
const options={max:10,ward:false,canBleed:false,canStabilize:false};
const baseline=()=>({hp:3,nonlethal:9,abilityDamage:{...zeros},abilityDrain:{...zeros},
  negativeLevels:{temp:0,permanent:0},survival:structuredClone(initialSurvival)});
const poison={name:"Venom",kind:"poison",unit:"minute",onset:1,interval:1,save:"fort",dc:15,cures:2,target:"str",amount:2};
const row=v=>v.survival.afflictions[0];
afterEach(()=>{vi.unstubAllGlobals();vi.restoreAllMocks();});

it("caps incoming nonlethal at maximum HP, not current HP; does not convert an older tally",()=>{
  expect(resolveNonlethalDamage(9,1,10,"unknown")).toEqual({nonlethal:10,lethal:0});
  expect(resolveNonlethalDamage(9,4,10,"absent")).toEqual({nonlethal:10,lethal:3});
  expect(resolveNonlethalDamage(12,2,10,"absent")).toEqual({nonlethal:12,lethal:2});
  expect(resolveNonlethalDamage(9,4,10,"applies")).toEqual({nonlethal:13,lethal:0});
  expect(()=>resolveNonlethalDamage(9,4,10,"unknown")).toThrow("Manual");
  const before=baseline();
  const command={kind:"nonlethal",amount:4,regeneration:"absent"};
  expect(applyTreatment(before,command,clock,options)).toMatchObject({hp:0,nonlethal:10});
  expect(()=>applyTreatment(before,command,clock,{...options,temporaryHP:2})).toThrow("Manual");
  const correction={kind:"adjust",target:"nonlethal",amount:4,drain:false,dc:10};
  expect(applyTreatment(before,correction,clock,options)).toMatchObject({hp:3,nonlethal:13});
  expect(before).toMatchObject({hp:3,nonlethal:9});
});

it("counts failed and successful saves toward the limit, applies the last failure, and leaves an inactive row",()=>{
  fixture();
  const create={kind:"afflict",entry:{...poison,maxSaves:2,expiresAt:300}};
  const a=applyTreatment(baseline(),create,clock,options);
  const save={kind:"save",id:row(a).id};
  const at=(now)=>({...clock,now});
  expect(afflictionStatus(row(a),at(159))).toBe("waiting");
  const b=applyTreatment(a,save,at(160),{...options,passed:true});
  const c=applyTreatment(b,save,at(220),{...options,passed:false});
  expect(row(c)).toMatchObject({attempts:2,successes:0});
  expect(c.abilityDamage.str).toBe(2);
  expect(afflictionStatus(row(c),at(220))).toBe("expired");
  expect(()=>applyTreatment(c,save,at(280),{...options,passed:false})).toThrow("Blocked");
  expect(applyTreatment(c,{kind:"remove",id:row(c).id},at(280),options).survival.afflictions).toEqual([]);
});

it("freezes the next save when paused but never extends the exclusive deadline",()=>{
  fixture();
  const add=expiresAt=>({kind:"afflict",entry:{...poison,expiresAt}});
  const at=now=>({...clock,now});
  expect(()=>applyTreatment(baseline(),add(160),clock,options)).toThrow("Invalid");
  const a=applyTreatment(baseline(),add(250),clock,options);
  const action=kind=>({kind,id:row(a).id});
  const b=applyTreatment(a,action("pause"),at(130),options);
  expect(afflictionStatus(row(b),at(200))).toBe("paused");
  expect(()=>applyTreatment(b,action("save"),at(200),{...options,passed:false})).toThrow("Blocked");
  const c=applyTreatment(b,action("resume"),at(200),options);
  expect(row(c)).toMatchObject({next:230,expiresAt:250});
  expect(row(c)).not.toHaveProperty("pausedAt");
  expect(afflictionStatus(row(c),at(230))).toBe("due");
  expect(afflictionStatus(row(c),at(250))).toBe("expired");
  expect(()=>applyTreatment(b,action("resume"),at(250),options)).toThrow("Blocked");
  const round=applyTreatment(baseline(),{kind:"afflict",entry:{...poison,unit:"round",expiresAt:6}},clock,options);
  expect(afflictionStatus(row(round),{...clock,round:6})).toBe("expired");
  expect(afflictionStatus(row(round),{...clock,combat:"other",round:20})).toBe("combat");
});

it("uses the existing reversible care ledger for damage, pause and resume; ignores paused/expired rest risks",async()=>{
  const {a,book}=fixture();
  game.time.worldTime=100;
  const initial=snapshot(a);
  await treat(view(a),{kind:"nonlethal",amount:4,regeneration:"absent"});
  expect(snapshot(a)).toMatchObject({nonlethal:10,hp:0});
  expect(book.getFlag(scope,"economyV1").at(-1)).toMatchObject({purpose:"depth",phase:"done"});
  await undoDepth(a);
  expect(snapshot(a)).toEqual(initial);
  await treat(view(a),{kind:"afflict",entry:{...poison,expiresAt:300}});
  const pending=snapshot(a);
  const action=kind=>({kind,id:row(pending).id});
  expect(restRisk(a,260)).toMatchObject({at:160});
  await treat(view(a),action("pause"));
  const paused=snapshot(a);
  expect(restRisk(a,260)).toBeUndefined();
  game.time.worldTime=140;
  await treat(view(a),action("resume"));
  expect(row(snapshot(a)).next).toBe(200);
  await undoDepth(a);
  expect(snapshot(a)).toEqual(paused);
  await undoDepth(a);
  expect(snapshot(a)).toEqual(pending);
  game.time.worldTime=300;
  expect(expiredLabels(view(a),{now:299})).toContain("Venom · Affliction deadline reached");
  expect(expiredLabels(view(a),{now:300})).toEqual([]);
  expect(restRisk(a,400)).toBeUndefined();
});

it("whispers a real self-roll to the online owner and accepts just one GM-approved public total",async()=>{
  const {a,gm,owner,visitor,create}=fixture();
  await inviteParty([a.id],"fort",18);
  const [privateDC,invite]=[...game.messages.values()];
  expect(privateDC.whisper).toEqual([gm.id]);
  expect(invite.whisper).toEqual([gm.id,owner.id]);
  expect(invite.getFlag(scope,"partySelfInvite")).not.toHaveProperty("dc");
  game.user=visitor;
  await expect(rollPartyInvite(invite)).rejects.toThrow("Blocked");
  game.user=owner;
  const receipt=await rollPartyInvite(invite);
  expect(receipt.whisper).toEqual([gm.id,owner.id]);
  expect(receipt.rolls[0]).toMatchObject({formula:"1d20",total:14});
  await expect(rollPartyInvite(invite)).rejects.toThrow("Duplicate");
  await expect(settlePartyReceipt(receipt)).rejects.toThrow();
  game.user=gm;
  await settlePartyReceipt(receipt);
  await expect(settlePartyReceipt(receipt)).rejects.toThrow("Duplicate");
  const publicPosts=create.mock.calls.map(([post])=>post).filter(post=>!post.whisper.length);
  expect(publicPosts).toHaveLength(1);
  expect(publicPosts[0].content).toContain('data-party-check-mode="player-self"');
  expect(publicPosts[0].content).toContain("Public hero · 18");
  expect(publicPosts[0].content).not.toMatch(/DC|14|HP/);
  expect(invite.getFlag(scope,"partySelfClaim")).toBe(receipt.id);
  expect(a.update).not.toHaveBeenCalled();
});

function receiptData(invitation,gm,owner,roll) {
  return {whisper:[gm.id,owner.id],rolls:[roll],flags:{[scope]:{partySelfReply:{invitation:invitation.id}}}};
}

function partyChat() {
  const hooks={},shown=new Map();
  vi.stubGlobal("Hooks",{on:(name,fn)=>{hooks[name]=fn;}});
  initPartyInvites();
  const render=message=>{
    const children=[];
    const root={ownerDocument:{createElement:()=>({dataset:{},addEventListener(){}})},
      querySelectorAll:()=>[],append:el=>children.push(el),get lastElementChild(){return children.at(-1);}};
    hooks.renderChatMessageHTML(message,root);
    const actions=children.map(el=>el.dataset.partyChatAction);
    shown.set(message.id,actions);
    return actions;
  };
  ui.chat={updateMessage:async message=>{render(message);}};
  return Object.assign(render,{shown,receive:message=>hooks.createChatMessage?.(message)});
}

it("skips invalid earlier receipts, offers approval only for the first valid one, and preserves the claim on reload",async()=>{
  const {a,gm,owner,visitor,create}=fixture();
  await inviteParty([a.id],"fort",null);
  const [invitation]=game.messages.values();
  const roll=await new foundry.dice.Roll("1d20").evaluate();
  game.user=visitor;
  const forged=await create(receiptData(invitation,gm,owner,roll));
  game.user=owner;
  const badRoll=Object.assign(new foundry.dice.Roll("1d20"),{total:20,dice:[{faces:20,values:[14]}]});
  const bad=await create(receiptData(invitation,gm,owner,badRoll));
  const predates=await create(receiptData(invitation,gm,owner,roll));
  predates.timestamp=predates._stats.createdTime=invitation._stats.createdTime-1;
  const render=partyChat();
  expect(render(invitation)).toEqual(["self-roll"]);
  const first=await rollPartyInvite(invitation);
  const laterRoll=Object.assign(new foundry.dice.Roll("1d20"),{total:19,dice:[{faces:20,values:[19]}]});
  const later=await create(receiptData(invitation,gm,owner,laterRoll));
  later.timestamp=first.timestamp-1;
  game.user=gm;
  game.messages.delete(first.id);
  expect(render(later)).toEqual(["approve-receipt"]);
  game.messages.set(first.id,first);
  render.receive(first);
  expect(render.shown.get(later.id)).toEqual([]);
  game.messages=new Map([...game.messages].reverse());
  for (const m of [forged,bad,predates,later]) expect(render(m)).toEqual([]);
  expect(render(first)).toEqual(["approve-receipt"]);
  await expect(settlePartyReceipt(later)).rejects.toThrow("Duplicate");
  expect(invitation.getFlag(scope,"partySelfClaim")).toBeUndefined();
  await settlePartyReceipt(first);

  game.messages=new Map([...game.messages].map(([key,m])=>[key,{...m,flags:structuredClone(m.flags)}]));
  const reloadedFirst=game.messages.get(first.id),reloadedLater=game.messages.get(later.id);
  expect(render(reloadedFirst)).toEqual([]);
  expect(render(reloadedLater)).toEqual([]);
  await expect(settlePartyReceipt(reloadedFirst)).rejects.toThrow("Duplicate");
  await expect(settlePartyReceipt(reloadedLater)).rejects.toThrow("Duplicate");
  const publicPosts=create.mock.calls.map(([data])=>data).filter(data=>!data.whisper.length);
  expect(publicPosts).toHaveLength(1);
  expect(publicPosts[0].content).toContain("Public hero · 18");
});

it("does not publish if an earlier valid receipt becomes visible during the GM's claim write",async()=>{
  const {a,gm,owner,create}=fixture();
  await inviteParty([a.id],"fort",null);
  const [invitation]=game.messages.values();
  game.user=owner;
  const earlier=await create(receiptData(invitation,gm,owner,await new foundry.dice.Roll("1d20").evaluate()));
  game.messages.delete(earlier.id);
  const current=await rollPartyInvite(invitation);
  game.user=gm;
  const update=invitation.update.getMockImplementation();
  invitation.update.mockImplementationOnce(async patch=>{
    const doc=await update.call(invitation,patch);
    game.messages.set(earlier.id,earlier);
    return doc;
  });

  await expect(settlePartyReceipt(current)).rejects.toThrow("Conflict");
  expect(create.mock.calls.every(([data])=>data.whisper.length)).toBe(true);
  expect(invitation.getFlag(scope,"partySelfClaim")).toBeUndefined();
  await settlePartyReceipt(earlier);
  expect(invitation.getFlag(scope,"partySelfClaim")).toBe(earlier.id);
  await expect(settlePartyReceipt(current)).rejects.toThrow("Duplicate");
  expect(create.mock.calls.filter(([data])=>!data.whisper.length)).toHaveLength(1);
});

it.each([false,true])("releases only our unpublished claim after a bonus change (replaced: %s)",async replaced=>{
  const {a,gm,owner,create}=fixture();
  await inviteParty([a.id],"fort",null);
  const [invitation]=game.messages.values();
  game.user=owner;const m=await rollPartyInvite(invitation);game.user=gm;
  const update=invitation.update.getMockImplementation();
  invitation.update.mockImplementationOnce(async patch=>{
    const doc=await update.call(invitation,patch);
    a.system.battle.fort++;
    if(replaced)invitation.flags[scope].partySelfClaim=id(999);
    return doc;
  });
  await expect(settlePartyReceipt(m)).rejects.toThrow(replaced?"Uncertain":"Conflict");
  expect(create.mock.calls.every(([data])=>data.whisper.length)).toBe(true);
  expect(invitation.getFlag(scope,"partySelfClaim")).toBe(replaced?id(999):undefined);
  if(!replaced)await settlePartyReceipt(m);
});

it("revalidates roster, visibility, ownership, the reply document and the underlying d20 on GM approval",async()=>{
  const {a,gm,owner,visitor,settings,create}=fixture();
  await inviteParty([a.id],"fort",null);
  const [invitation]=[...game.messages.values()];
  game.user=owner;
  const receipt=await rollPartyInvite(invitation);
  game.user=gm;
  receipt.author=visitor;
  await expect(settlePartyReceipt(receipt)).rejects.toThrow("Blocked");
  receipt.author=owner;
  receipt.whisper=[gm.id,owner.id,visitor.id];
  await expect(settlePartyReceipt(receipt)).rejects.toThrow("Blocked");
  receipt.whisper=[gm.id,owner.id];
  receipt.rolls[0].total=20;
  await expect(settlePartyReceipt(receipt)).rejects.toThrow("InvalidRoll");
  receipt.rolls[0].total=14;
  a.system.secret=true;
  await expect(settlePartyReceipt(receipt)).rejects.toThrow("Blocked");
  a.system.secret=false;
  a.testUserPermission=(_,level)=>level!=="OWNER";
  await expect(settlePartyReceipt(receipt)).rejects.toThrow("Blocked");
  settings.partyRoster.version++;
  await expect(settlePartyReceipt(receipt)).rejects.toThrow("Conflict");
  expect(create).toHaveBeenCalledTimes(2);
  expect(invitation.getFlag(scope,"partySelfClaim")).toBeUndefined();
});

it("never retries an uncertain publish once the authoritative GM claim is committed",async()=>{
  const {a,gm,owner,create}=fixture();
  await inviteParty([a.id],"fort",null);
  const [invitation]=[...game.messages.values()];
  game.user=owner;
  const receipt=await rollPartyInvite(invitation);
  game.user=gm;
  create.mockResolvedValueOnce(undefined);
  await expect(settlePartyReceipt(receipt)).rejects.toThrow("Uncertain");
  await expect(settlePartyReceipt(receipt)).rejects.toThrow("Duplicate");
  expect(create).toHaveBeenCalledTimes(3);
});

function fixture() {
  let serial=100;
  const gm={id:id(1),isGM:true,role:4,active:true},owner={id:id(2),isGM:false,role:1,active:true};
  const visitor={id:id(3),isGM:false,role:1,active:true};
  const doc=()=>({flags:{[scope]:{}},getFlag(ns,key){return this.flags[ns]?.[key];},
    update:vi.fn(async function(patch) {
      for (const [path,value] of Object.entries(patch)) {
        const keys=path.split("."),field=keys.pop(),target=keys.reduce((data,key)=>data[key]??={},this);
        if (field.startsWith("-=")) delete target[field.slice(2)];
        else target[field.replace(/^==/,"")]=structuredClone(value);
      }
      return this;
    })});
  const book=doc();
  book.flags[scope].economyV1=[];
  const pack={documentName:"JournalEntry",metadata:{packageType:"world"},locked:false,
    ownership:{PLAYER:"NONE",TRUSTED:"NONE",ASSISTANT:"NONE"},testUserPermission:u=>u.isGM,
    getDocument:async()=>book,getDocuments:async()=>[book]};
  const {hp,...vitals}=baseline();
  const a={...doc(),id:id(4),uuid:`Actor.${id(4)}`,name:"Public hero",type:"character",isOwner:true,isToken:false,
    hasPlayerOwner:true,items:[],prototypeToken:{hidden:false},ownership:{default:2},
    testUserPermission:(u,level)=>level==="OBSERVER" || u===owner,
    toObject(){return {system:structuredClone(this.system)};},
    system:{...vitals,venue:"none",hp:{value:hp,max:10,temp:0},npcScores:{con:12},
      battle:{fort:4,ref:2,will:0,level:3},timed:{entries:[]}}};
  const actors=Object.assign([a],{get:key=>key===a.id?a:undefined});
  const settings={labGM:gm.id,quartermaster:true,partyRoster:{version:1,members:[a.id],stewards:[],vault:""}};
  vi.stubGlobal("CONST",{USER_ROLES:{GAMEMASTER:4}});
  vi.stubGlobal("ui",{notifications:{info:vi.fn(),warn:vi.fn(),error:vi.fn()}});
  vi.stubGlobal("game",{ready:true,user:gm,users:new Map([gm,owner,visitor].map(u=>[u.id,u])),actors,
    scenes:{},combats:[],socket:{connected:true},messages:new Map(),packs:new Map([["world.rebornledger",pack]]),
    modules:new Map(),settings:{get:(_,key)=>settings[key]},i18n:{lang:"en",localize:key=>key},time:{worldTime:100}});
  const create=vi.fn(async data=>{
    const timestamp=serial;
    const m={...doc(),...data,id:id(serial++),author:game.user,blind:false,isContentVisible:true,timestamp,
      _stats:{createdTime:timestamp}};
    game.messages.set(m.id,m);
    return m;
  });
  vi.stubGlobal("foundry",{utils:{randomID:()=>id(serial++),escapeHTML:s=>s},documents:{ChatMessage:{create}},
    applications:{api:{DialogV2:{confirm:async()=>true}}},
    dice:{Roll:class {
      constructor(formula) {this.formula=formula;}
      async evaluate() {this.total=14;this.dice=[{faces:20,values:[14]}];return this;}
      toJSON() {return {evaluated:true};}
    }}});
  return {a,gm,owner,visitor,create,settings,book};
}
