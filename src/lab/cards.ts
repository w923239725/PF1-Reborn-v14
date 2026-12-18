import { cn, designated } from "../character/actor";
import { cardMode } from "../chronicle/record";
import { authorityDie } from "../defense/resolution";
import { button, confirm, esc, input } from "../spells/display";
import { cardRecords, combatPrivate, ensureSettled } from "../economy/ledger";
import { checkGM, report, requireDirector, scope, writerEpoch } from "./authority";
import { finish, signature } from "./battle";
import { reverse } from "./battle-ledger";
import { combatLabel, events, member, participants, pending, undoCandidate, type Combat, type Event } from "./battle-state";
import { cachedRecord, cardRecordKeys, loadRecords, persist, persistRecord, progress, readRecord, resetRecords, terminalRecord, type CardRecord } from "./card-record";
import { boundary, compare, snapshot, type CardSnapshot, type Subjects } from "./card-snapshot";
import { projectedLog, readyForPrivate } from "./private-events";
import { LabError } from "./settlement";
import { activeTurn, requireTurn, turnWrite, type ActiveTurn } from "./turn";
import { digest } from "./stamp";
import type { Turn } from "../rules/turn";
import type { Result } from "../lifecycle";
import { requireAmmo } from "./ammunition";

export const say=(zh:string,en:string)=>cn()?zh:en;
export function mode() {
  const value=game.settings.get(scope,"settlement");
  return value==="auto" || value==="chat"?value:undefined;
}
export interface Edit {
  damage?:number;die?:number;confirm?:number;skip?:boolean;noEffect?:boolean;
  adjustment?:number;morale?:number;precisionImmune?:boolean;criticalImmune?:boolean;
  tripDie?:number;tripChance?:number;omitTrip?:boolean;
  healing?:number;saved?:boolean;reason?:string;
}
export interface Line {
  target:string;label:string;detail:string;damage:number;effect?:string;success?:boolean;
  precisionImmune?:boolean;criticalImmune?:boolean;trip?:boolean;tripConceal?:boolean;
  healing?:number;saved?:boolean;canChangeSave?:boolean;reason?:string;
  rolls?:string;manual?:boolean;
}
export interface Batch {event:Event;lines:Line[]}
export interface Proposal {
  title:string;size:number;attack?:boolean;
  requireApproval?:boolean;
  manualDamage?:boolean;
  verify?:(turn:ActiveTurn)=>void;
  request?:string;
  refresh?:(turn:ActiveTurn)=>Proposal;
  cost?:{key:string;state:Turn};
  build:(first:number,count:number,edits:Edit[])=>Batch;
}
interface Card {
  plan:Proposal; stamp:string; before:CardSnapshot; subjects:Subjects; visibility:string;
  policy:ReturnType<typeof mode>;
  combat:Combat; message:LabMessage; edits:Edit[]; record:CardRecord; busy:boolean; revision:number;
  saveSubject?:string; intent?:ActiveTurn["intent"]; stale:boolean;
}
// Untrusted chat HTML/flags never carry an executable plan or secret dice.
const cards=new Map<string,Card>();
const targetResults=new WeakMap<Line,Result>();
let generation=0;

export interface Declaration {
  combat:Combat;identity:string;message:LabMessage;record:CardRecord;generation:number;
}

async function createMessage(record:CardRecord) {
  const message=await foundry.documents.ChatMessage.create({
    whisper:[record.gm],content:`<strong>${say("战斗结算","Combat resolution")}</strong>`,
    flags:{[scope]:{settlement:record.nonce}}
  });
  if (!message) throw new LabError("Uncertain");
  if (!matchesRecord(message,record) || record.epoch!==writerEpoch()) throw new LabError("StaleTurn");
  return message;
}

// Reserve irreversible movement or a specific opening before moving or rolling.
// The durable placeholder cannot execute and blocks re-declaration after reload.
export async function declareCard(turn:ActiveTurn,key:unknown[],title:string):Promise<Declaration> {
  requireDirector();
  const c=turn.combat,epoch=writerEpoch(),session=generation,declaration=digest(key);
  const records=await cardRecords(c.id);
  const check=()=>{
    requireDirector();
    const live=requireTurn(turn.stamp);
    if (live.combat!==c || !mode() || pending(c) || session!==generation || epoch!==writerEpoch())
      throw new LabError("StaleTurn");
    return live;
  };
  const live=check();
  if (Object.values(records).some(raw=>readRecord(raw)?.declaration===declaration)) throw new LabError("Conflict");
  const record:CardRecord={version:1,nonce:foundry.utils.randomID(),gm:game.user.id,epoch,boundary:boundary(live),
    title,state:"manual",first:0,original:[],lines:[],declaration};
  const message=await createMessage(record);
  check();
  await persist(c,message.id,record);
  await checkDeclarationRecord(c,message.id,record);
  check();
  return {combat:c,identity:turn.identity,message,record,generation:session};
}
async function checkDeclarationRecord(c:Combat,id:string,record:CardRecord) {
  const records=await cardRecords(c.id);
  requireDirector();
  if (record.epoch!==writerEpoch() || records[id]!==JSON.stringify(record) ||
      Object.entries(records).some(([other,raw])=>other!==id && readRecord(raw)?.declaration===record.declaration))
    throw new LabError("Conflict");
}
export function verifyDeclaration(turn:ActiveTurn,draft:Declaration) {
  requireDirector();
  if (draft.combat!==turn.combat || draft.identity!==turn.identity || draft.generation!==generation ||
      draft.record.epoch!==writerEpoch() || !matchesRecord(draft.message,draft.record) ||
      JSON.stringify(cachedRecord(turn.combat,draft.message.id))!==JSON.stringify(draft.record)) throw new LabError("StaleTurn");
}
export async function auditDeclaration(turn:ActiveTurn,draft:Declaration,line:Line) {
  verifyDeclaration(turn,draft);
  const record={...draft.record,original:[line],lines:[line]};
  await persist(turn.combat,draft.message.id,record);
  draft.record=record;
  verifyDeclaration(turn,draft);
  refresh(draft.message);
}

export function cardStamp(turn:ActiveTurn,source:string,targets:string[],request=turn.intent?.id) {
  return snapshot(turn,{source,targets,request});
}

function preview(plan:Proposal,first:number,count:number,edits:Edit[]):Batch {
  const {event,lines}=plan.build(first,count,edits.map(edit=>({...edit})));
  if (lines.length!==count) throw new LabError("Conflict");
  return {event,lines:lines.map((row,i)=>{
    const result=plan.attack?undefined:event.results?.[row.target];
    const line={...row};
    if (line.healing===undefined && result?.healing) line.healing=result.healing;
    if (line.saved===undefined && result?.saved!==undefined) line.saved=result.saved;
    if (edits[first+i].reason) line.reason=edits[first+i].reason;
    if (result) targetResults.set(line,result);
    return line;
  })};
}

function meleeTargets(plan:Proposal,{event,lines}:Batch,first:number,edits:Edit[]) {
  const melee=new Set<string>();
  if (!plan.attack || event.ranged===undefined) return melee;
  // Each slice of a mixed routine reports the mode of its first strike.
  for (const [index,line] of lines.entries()) {
    if (melee.has(line.target)) continue;
    const hit=index===0?event:plan.build(first+index,1,edits.map(()=>({}))).event;
    if (hit.ranged===false) melee.add(line.target);
  }
  return melee;
}

function allowsAuto() {
  // Foundry throws for an unregistered key; older integrations did not install flow.
  const registry=game.settings.settings;
  if (registry && !registry.has(`${scope}.flow`)) return true;
  const preference=game.settings.get(scope,"flow");
  return preference==="auto" || !registry && preference===undefined;
}

function cardLog(c:Combat,id:string) {
  return readyForPrivate(c)?events(c).filter(e=>e.card?.id===id):[];
}

export async function pendingCards(combatId:string):Promise<number> {
  checkGM();
  const turn=activeTurn();
  if (!turn || turn.combat.id!==combatId || !readyForPrivate(turn.combat)) return 0;
  const rows=await cardRecords(combatId);
  checkGM();
  const live=activeTurn();
  if (!live || live.combat!==turn.combat || live.stamp!==turn.stamp) return 0;
  return Object.entries(rows).filter(([id,raw])=>{
    const r=readRecord(raw),message=game.messages.get(id);
    return r?.state==="review" && r.epoch===writerEpoch() && message && matchesRecord(message,r) &&
      r.boundary===boundary(live,r.request) &&
      progress(r,cardLog(live.combat,id)).remaining.length;
  }).length;
}

function matchesRecord(message:LabMessage,r:CardRecord) {
  return authorizedCard(message) && (!r.declaration || fullGM()) &&
    r.gm===message.author?.id && r.nonce===message.getFlag(scope,"settlement");
}

function liveContext(card:Card) {
  checkGM();
  if (cards.get(card.message.id)!==card || !matchesRecord(card.message,card.record) || card.record.epoch!==writerEpoch() ||
      card.record.state!=="review" || card.record.first>=card.plan.size) throw new LabError("StaleTurn");
  const turn=requireTurn(card.stamp,card.saveSubject);
  if (turn.combat!==card.combat || pending(turn.combat)) throw new LabError("StaleTurn");
  card.intent?.verify();
  const now=snapshot(turn,card.subjects);
  const raw=compare(card.before,now,!!card.record.declaration);
  card.plan.verify?.(turn);
  return {turn:{...turn,intent:card.intent},now,state:raw==="ready" && card.stale?"changed" as const:raw};
}

function validate(card:Card) {
  const {turn,state}=liveContext(card);
  if (state!=="ready") throw new LabError("StaleTurn");
  return turn;
}

function refresh(message:LabMessage) {
  void ui.chat.updateMessage(message).catch(report);
}

function results(lines:Line[]) {
  return lines.map(v=>`${v.label} · ${v.damage}${v.healing?` · +${v.healing} HP`:""}${v.effect?` · ${v.effect}`:""}\n${v.detail}`+
    `${v.reason?`\n${say("GM 理由","GM reason")}: ${v.reason}`:""}`).join("\n");
}

function put(card:Card,record:CardRecord) {
  return persist(card.combat,card.message.id,record);
}

// Call under the combat writer, after checking the current durable record.
export async function closeCardDraft(combatId:string,id:string,record:CardRecord,state:"manual"|"discarded",c?:Combat) {
  requireDirector();
  if (cards.get(id)?.combat.id===combatId) cards.delete(id);
  await persistRecord(combatId,id,{...record,state},c);
}

function canDetach(combatId:string,c:Combat|undefined,store:Record<string,string>) {
  if (c && !readyForPrivate(c)) return false;
  const log=c?projectedLog(c):[];
  const settled=new Set<string>();
  for (const event of log) {
    if (!["done","undone","manual"].includes(event.phase)) return false;
    if (event.private) settled.add(combatId+event.id);
  }
  // A receipt is reserved before its combat projection. Its own phase is not proof of completion.
  return Object.keys(store).every(key=>!key.startsWith(combatId) || !/^[A-Za-z0-9]{32}$/.test(key) || settled.has(key));
}

async function detachDeletedCard(message:LabMessage,nonce:string,gm:string,epoch:string) {
  const guard=()=>{
    requireDirector();
    if (writerEpoch()!==epoch || game.messages.has(message.id)) throw new LabError("Conflict");
  };
  for (let attempt=0;;attempt++) {
    let entered=false;
    guard();
    try {
      await turnWrite(async()=>{
        entered=true;
        const store=await combatPrivate();
        guard();
        const matches=cardRecordKeys(store).filter(ref=>ref.messageId===message.id).flatMap(({combatId})=>{
          const record=readRecord(store[`card_${combatId}_${message.id}`]);
          return record?.gm===gm && record.nonce===nonce?[{combatId,record}]:[];
        });
        if (matches.length>1) throw new LabError("Conflict");
        const match=matches[0];
        if (match?.record.state!=="review") return;
        const {combatId,record}=match;
        const c=game.combat?.id===combatId?game.combat:[...game.combats].find(c=>c.id===combatId);
        if (!canDetach(combatId,c,store)) return;
        const audit=progress(record,c?cardLog(c,message.id):[]);
        await persistRecord(combatId,message.id,terminalRecord(record,audit),c);
        guard();
      });
      return;
    } catch (error) {
      if (attempt>=20 || !(error instanceof LabError && (!entered && error.code==="Conflict" || error.code==="Pending"))) throw error;
      await new Promise(resolve=>setTimeout(resolve,100));
    }
  }
}

// A draft is durable before the card can be approved. A failed delivery never replays a write.
async function apply(card:Card,count:number,automatic=false) {
  const turn=validate(card);
  const {plan,record,message}=card,{first}=record;
  if (automatic && (!allowsAuto() || mode()!=="auto" || plan.requireApproval)) return;
  if (record.declaration) {
    await checkDeclarationRecord(turn.combat,message.id,record);
    validate(card);
  }
  const limit=record.lines.findIndex((r,i)=>i>=first && r.manual);
  if (!Number.isInteger(count) || count<1 || first+count>(limit<0?plan.size:limit) ||
      (!plan.attack && count!==plan.size)) throw new LabError("Invalid");
  if (plan.manualDamage && record.lines.slice(first,first+count)
    .some((row,i)=>row.success && card.edits[first+i].damage===undefined)) throw new LabError("Manual");
  const {event,lines}=preview(plan,first,count,card.edits);
  if (event.source!==undefined && event.source!==card.subjects.source ||
      event.targets?.some(id=>!card.subjects.targets.includes(id)) ||
      event.request!==undefined && event.request!==card.subjects.request ||
      JSON.stringify(lines)!==JSON.stringify(record.lines.slice(first,first+count))) throw new LabError("Conflict");
  if (event.magic) {
    try {await ensureSettled();}
    catch (error) {
      if (!automatic || !(error instanceof LabError && error.code==="Pending")) throw error;
      report(error);
      return;
    }
    if (automatic) {
      const {state}=liveContext(card);
      if (state==="expired") cards.delete(message.id);
      if (state!=="ready" || !allowsAuto() || mode()!=="auto" || plan.requireApproval) return;
    } else validate(card);
  }
  const publiclyDeclared=card.visibility==="public" && !event.private && !event.request && !card.subjects.request;
  cardMode(event,card.visibility);
  if (publiclyDeclared && !event.defensive && !first && (event.kind==="cast" || event.ranged)) event.publicReaction=true;
  event.private=true;
  if (card.subjects.request) event.request=card.subjects.request;
  event.card={id:message.id,first,count,total:plan.size};
  event.summary=`${plan.title}\n${results(lines)}`;
  if (first) {
    delete event.cost;
    event.id=foundry.utils.randomID();
    const past=cardLog(turn.combat,message.id).filter(e=>e.phase==="done");
    if (past.reduce((n,e)=>n+e.card!.count,0)!==first) throw new LabError("Conflict");
    for (const d of event.changes) {
      const head=member(turn.combat,d.id).actor.getFlag(scope,"m1Head");
      if (typeof head==="string" && past.some(e=>e.id===head)) d.previous=head;
    }
  }
  const expected=signature(turn);
  validate(card);
  if (plan.attack && event.schemeId) {
    const itemId=requireAmmo(member(turn.combat,event.source).actor,event.schemeId,count,event.request);
    if (itemId) event.card.itemId=itemId;
  }
  card.revision++;
  cards.delete(message.id);
  try {await finish(turn,expected,event,first?undefined:plan.cost);}
  catch (error) {refresh(message);throw error;}

  const next=first+count;
  let updated:CardRecord={...record,first:next,state:next===plan.size?"closed":"review"};
  try {
    const live=activeTurn(card.saveSubject);
    if (next<plan.size && live?.identity===turn.identity && card.record.epoch===writerEpoch() &&
        matchesRecord(message,record) && card.policy===mode() && card.visibility===game.settings.get("core","messageMode")) {
      // Rebase only over this write. A target/source refresh is still a separate GM decision.
      const log=cardLog(live.combat,message.id);
      if (log.at(-1)?.id!==event.id || log.at(-1)?.phase!=="done" || events(live.combat).at(-1)?.id!==event.id)
        throw new LabError("Conflict");
      const continuation=next===limit?plan:plan.refresh?.({...live,intent:card.intent})??plan;
      const batch=next===limit?undefined:preview(continuation,next,plan.size-next,card.edits);
      const following=batch?.lines??record.lines.slice(next);
      const subjects={...card.subjects,melee:batch?meleeTargets(continuation,batch,next,card.edits):card.subjects.melee};
      const now=snapshot(live,subjects);
      updated={...updated,boundary:now.boundary,lines:[...record.lines.slice(0,next),...following]};
      await put(card,updated);
      Object.assign(card,{plan:continuation,stamp:live.stamp,before:now,record:updated,subjects});
      if (matchesRecord(card.message,card.record) && card.record.epoch===writerEpoch() &&
          compare(now,snapshot(requireTurn(live.stamp,card.saveSubject),card.subjects))==="ready") cards.set(message.id,card);
    } else await put(card,updated);
  } catch (error) {report(error);}
  if (publiclyDeclared) void projectOwners(turn,lines.filter((_,i)=>!card.edits[first+i].skip)).catch(report);
  refresh(message);
}

// Called under the same single-writer lock as the original declaration.
export async function submit(turn:ActiveTurn,expected:string|CardSnapshot,plan:Proposal,draft?:Declaration) {
  checkGM();
  turn.intent?.verify();
  const live=requireTurn(turn.stamp,turn.untrackedSave);
  const policy=mode(),visibility=game.settings.get("core","messageMode");
  if (!policy || !Number.isInteger(plan.size) || plan.size<1 || plan.size>100 || pending(live.combat) ||
      typeof expected==="string" && signature(live)!==expected) throw new LabError("StaleTurn");
  if (draft) {
    verifyDeclaration(live,draft);
    if (!plan.attack || plan.size!==1) throw new LabError("StaleTurn");
  }
  plan.verify?.(live);
  const edits:Edit[]=Array.from({length:plan.size},()=>({}));
  const {event,lines}=preview(plan,0,plan.size,edits);
  const request=turn.intent?.id??plan.request??event.request;
  if ([plan.request,event.request].some(id=>id!==undefined && id!==request)) throw new LabError("Conflict");
  const melee=meleeTargets(plan,{event,lines},0,edits);
  const subjects={source:event.source??live.combat.combatant?.id??"",
    targets:[...(event.targets??new Set(lines.map(r=>r.target)))],request,melee};
  const now=snapshot(live,subjects), epoch=writerEpoch();
  const before=typeof expected==="string"?now:{...expected,flanks:expected.flanks.map((v,i)=>
    v && melee.has(expected.refs[i+1].id))};
  const initialState=compare(before,now,!!draft);
  if (initialState==="expired") throw new LabError("StaleTurn");
  let settleState:ReturnType<typeof compare>="ready";
  let postState:ReturnType<typeof compare>="ready";
  // Only a complete, validated proposal may consume the request. The turn writer is still held.
  if (turn.intent) {
    if (event.magic) {
      await ensureSettled();
      const checked=requireTurn(turn.stamp);
      settleState=compare(now,snapshot(checked,subjects));
      if (pending(checked.combat) || settleState==="expired") throw new LabError("StaleTurn");
      turn.intent.verify();
    }
    await turn.intent.claim();
    postState=compare(now,snapshot(requireTurn(turn.stamp),subjects));
    if (postState==="expired") throw new LabError("StaleTurn");
  }
  const record:CardRecord={version:1,nonce:draft?.record.nonce??foundry.utils.randomID(),gm:game.user.id,epoch,boundary:now.boundary,
    title:plan.title,state:"review",first:0,original:lines,lines,request,declaration:draft?.record.declaration};
  const message=draft?.message??await createMessage(record);
  if (!matchesRecord(message,record) || epoch!==writerEpoch()) throw new LabError("StaleTurn");
  // A plan may already contain pre-roll defenses. Returning to the preview snapshot cannot validate those facts.
  const stale=initialState==="changed" || settleState==="changed" || postState==="changed";
  const card:Card={plan,edits,record,message,before:now,stale,subjects,visibility,policy,stamp:turn.stamp,combat:live.combat,
    saveSubject:turn.untrackedSave,intent:turn.intent,busy:false,revision:0};
  await put(card,record);
  if (cards.size>=60) cards.delete(cards.keys().next().value!);
  cards.set(message.id,card);
  try {
    if (draft && draft.generation!==generation) throw new LabError("StaleTurn");
    const {state}=liveContext(card);
    if (state==="expired") cards.delete(message.id);
    if (state==="ready" && policy==="auto" && allowsAuto() && !plan.requireApproval && !plan.manualDamage &&
        !lines.some(line=>line.trip || line.manual)) {
      await apply(card,plan.size,true);
    }
  } catch (error) {
    cards.delete(message.id);
    throw error;
  } finally {refresh(message);}
}

type Badge=[kind:string,label:string];
function outcomes(result:Result):Badge[] {
  const tags:Badge[]=[];
  if (result.hit!==undefined) tags.push(result.hit?["hit",say("命中","Hit")]:["miss",say("未命中","Miss")]);
  if (result.critical) tags.push(["critical",say("重击","Critical")]);
  if (result.resisted!==undefined) tags.push(result.resisted?["sr-blocked",say("SR 阻挡","SR blocked")]:["sr-passed",say("通过 SR","SR passed")]);
  if (result.saved!==undefined) tags.push(result.saved?["save-passed",say("豁免成功","Saved")]:["save-failed",say("豁免失败","Failed save")]);
  return tags;
}

export function authorizedCard(message:LabMessage) {
  return designated() && message.isContentVisible && !message.blind && message.author?.id===game.user.id &&
    message.whisper.length===1 && message.whisper[0]===game.user.id && game.messages.get(message.id)===message;
}
function fullGM() {
  return (game.user.role??game.data?.users.find(u=>u._id===game.user.id)?.role)===CONST.USER_ROLES.GAMEMASTER;
}
function authorizedHistory(message:LabMessage,record?:CardRecord) {
  return designated() && message.isContentVisible && !message.blind && message.whisper.length===1 &&
    message.author?.isGM && message.whisper[0]===message.author.id && game.messages.get(message.id)===message &&
    (!record || (!record.declaration || fullGM()) &&
      record.gm===message.author.id && record.nonce===message.getFlag(scope,"settlement"));
}
async function projectOwners(turn:ActiveTurn,lines:Line[]) {
  const epoch=writerEpoch();
  if (!designated() || game.settings.get("core","messageMode")!=="public") return;
  for (const u of game.users.values()) {
    if (!designated() || epoch!==writerEpoch() || game.settings.get("core","messageMode")!=="public") return;
    if (u.isGM || !u.active) continue;
    const own=lines.filter(row=>{
      const p=turn.combat.turns.find(p=>p.id===row.target);
      return p?.actor && p.token && !p.hidden && !p.token.hidden && !p.actor.system.secret &&
        !p.actor.prototypeToken?.hidden && p.actor.testUserPermission(u,"OWNER");
    });
    if (!own.length) continue;
    const damage=own.filter(r=>r.damage || !r.healing);
    const healing=own.filter(r=>r.healing);
    const totals=[damage.length && `${say("伤害","damage")}: ${damage.map(r=>r.damage).join(" / ")}`,
      healing.length && `${say("治疗","healing")}: ${healing.map(r=>`+${r.healing} HP`).join(" / ")}`].filter(Boolean).join(" · ");
    await foundry.documents.ChatMessage.create({whisper:[u.id],flags:{},content:
      `<p class="reborn-owner-result">${say("己方目标已结算，","Your target resolved, ")}${totals}</p>`});
  }
}

async function recalculate(card:Card) {
  const {turn,now,state}=liveContext(card),old=card.plan;
  if (state!=="changed" || !old.refresh) throw new LabError("StaleTurn");
  const r=card.record;
  let plan:Proposal,lines:Line[],subjects:Subjects;
  try {
    plan=old.refresh(turn);
    if (plan.size!==old.size || plan.attack!==old.attack || plan.request!==old.request ||
        JSON.stringify(plan.cost)!==JSON.stringify(old.cost)) throw new LabError("Conflict");
    const batch=preview(plan,r.first,plan.size-r.first,card.edits);
    if (batch.event.source!==card.subjects.source || batch.lines.some((row,i)=>row.target!==r.original[r.first+i].target))
      throw new LabError("Conflict");
    lines=batch.lines;
    subjects={...card.subjects,melee:meleeTargets(plan,batch,r.first,card.edits)};
  } catch (error) {
    // Missing dice or a changed strike routine must be resolved from the original audit, never rolled again.
    cards.delete(card.message.id);
    throw error;
  }
  if (compare(now,liveContext(card).now)!=="ready") throw new LabError("StaleTurn");
  const before=snapshot(turn,subjects);
  const record={...r,lines:[...r.lines.slice(0,r.first),...lines]};
  await put(card,record);
  const after=liveContext(card);
  Object.assign(card,{plan,record,before,subjects,stale:false,revision:card.revision+1});
  if (compare(before,snapshot(after.turn,subjects))==="expired") cards.delete(card.message.id);
}

async function changeEdits(card:Card,index:number,edit:Edit) {
  validate(card);
  const edits=card.edits.slice(),r=card.record;
  edits[index]=edit;
  const {lines}=preview(card.plan,r.first,card.plan.size-r.first,edits);
  const original=r.original.slice();
  if (edit.tripDie!==undefined && card.edits[index].tripDie===undefined) {
    const row=original[index];
    original[index]={...row,rolls:[row.rolls??row.detail,`Trip d20 ${edit.tripDie}`,
      ...(edit.tripChance===undefined?[]:[`d100 ${edit.tripChance}`])].join(" · ")};
  }
  const record={...r,original,lines:[...r.lines.slice(0,r.first),...lines]};
  await put(card,record);
  card.edits=edits;
  card.record=record;
  card.revision++;
  validate(card);
}

async function editRow(card:Card,index:number,r:Line) {
  const edit=card.edits[index];
  const choice=(name:string,text:string,v?:boolean)=>`<label>${text}<select name="${name}">
    <option value="" ${v===undefined?"selected":""}>${say("按原事实","As rolled")}</option>
    <option value="yes" ${v===true?"selected":""}>${say("是","Yes")}</option>
    <option value="no" ${v===false?"selected":""}>${say("否","No")}</option></select></label>`;
  const facts=card.plan.attack?`
    <label>${say("攻击骰（空白保留原骰）","Attack die (blank keeps original)") }<input name="die" type="number" min="1" max="20" value="${edit.die??""}"></label>
    <label>${say("确认骰（空白保留原骰）","Confirmation die (blank keeps original)") }<input name="confirm" type="number" min="1" max="20" value="${edit.confirm??""}"></label>
    <label>${say("本击临时命中修正（含确认）","Hit adjustment including confirmation")}<input name="adjustment" type="number" min="-999" max="999" value="${edit.adjustment??0}"></label>
    <label>${say("补记士气（同类取高）","Additional morale (highest only)")}<input name="morale" type="number" min="0" max="999" value="${edit.morale??0}"></label>
    ${edit.tripDie?`<label><input type="checkbox" name="omitTrip" ${edit.omitTrip?"checked":""}>${say("放弃摔绊（保留原骰）","Omit trip (keep roll)")}</label>`:""}
    ${choice("precisionImmune",say("目标免疫精确伤害","Precision immunity"),edit.precisionImmune)}
    ${choice("criticalImmune",say("目标免疫重击","Critical immunity"),edit.criticalImmune)}`:
    r.canChangeSave?choice("saved",say("豁免成功","Successful save"),edit.saved):"";
  const data=await input(say("改判此项","Override this result"),
    `${facts?`<fieldset><legend>${say("改事实（按规则重算）","Change facts (recalculate)")}</legend>${facts}</fieldset>`:""}
    <fieldset><legend>${say("改最终结果","Override final result")}</legend>
    ${card.record.original[index].healing===undefined?
      `<label>${say("减免后伤害（空白按规则）","Net damage (blank uses rules)")}<input name="damage" type="number" min="0" max="100000" value="${edit.damage??""}"></label>`:
      `<label>${say("治疗 HP（空白按规则）","HP healing (blank uses rules)")}<input name="healing" type="number" min="0" max="100000" value="${edit.healing??""}"></label>`}
    ${card.plan.attack?"":`<label><input type="checkbox" name="noEffect" ${edit.noEffect?"checked":""}>${say("不挂效果","Omit effect")}</label>`}
    <label><input type="checkbox" name="skip" ${edit.skip?"checked":""}>${say("此项无效，仍花动作","Ignore this result, still spend action")}</label></fieldset>
    <label>${say("改判理由（有改判时必填）","Reason (required for changes)")}<input name="reason" maxlength="500" value="${esc(edit.reason??"")}"></label>`);
  if (!data) return;
  const n=(v:unknown,min:number,max:number,roll=false)=>{
    if (v==null || v==="") return;
    const value=Number(v);
    if (!Number.isSafeInteger(value) || value<min || value>max) throw new LabError(roll?"InvalidRoll":"InvalidNumber");
    return value;
  };
  const flag=(v:unknown)=>v==="yes"?true:v==="no"?false:undefined;
  const changed:Edit={damage:n(data.damage,0,100000),skip:data.skip===true||undefined};
  if (card.plan.attack) Object.assign(changed,{
    die:n(data.die,1,20,true),confirm:n(data.confirm,1,20,true),adjustment:n(data.adjustment,-999,999)||undefined,
    morale:n(data.morale,0,999)||undefined,precisionImmune:flag(data.precisionImmune),criticalImmune:flag(data.criticalImmune),
    omitTrip:edit.tripDie && data.omitTrip===true?true:undefined
  });
  else Object.assign(changed,{healing:n(data.healing,0,100000),saved:r.canChangeSave?flag(data.saved):undefined,
    noEffect:data.noEffect===true||undefined});
  if (Object.values(changed).some(v=>v!==undefined)) {
    const reason=typeof data.reason==="string"?data.reason.trim():"";
    if (!reason || reason.length>500) throw new LabError("Invalid");
    changed.reason=reason;
  }
  await turnWrite(()=>changeEdits(card,index,{...changed,tripDie:edit.tripDie,tripChance:edit.tripChance}));
}

function render(message:LabMessage,html:HTMLElement) {
  if (!message.getFlag(scope,"settlement") || !authorizedHistory(message)) return;
  const liveCard=cards.get(message.id);
  const card=liveCard?.message===message?liveCard:undefined;
  const combats=[...new Set([card?.combat,game.combat,...(game.combats??[])])].filter((c):c is Combat=>!!c);
  const c=combats.find(c=>card?.combat===c || cachedRecord(c,message.id) || cardLog(c,message.id).length)??game.combat;
  const record=card?.record??(c && cachedRecord(c,message.id));
  if (record && !authorizedHistory(message,record)) return;
  if (!record && game.socket.connected) for (const battle of combats) loadRecords(battle,()=>refresh(message));
  const log=c?cardLog(c,message.id):[];
  if (log.some(e=>e.kind==="rush" || e.kind==="aoo") && !fullGM()) return;
  // An old writer's card only becomes visible to a new writer through a matching private record.
  if (!record && !authorizedCard(message)) return;
  if (log.some(e=>e.phase!=="done")) cards.delete(message.id);
  const doc=html.ownerDocument;
  const panel=doc.createElement("section");
  panel.className="reborn-resolution";
  html.append(panel);
  function line(parent:HTMLElement,value:string,tag="div") {
    const el=doc.createElement(tag);el.textContent=value;parent.append(el);return el;
  }
  function badges(parent:HTMLElement,tags:Badge[]) {
    for (const [i,[kind,text]] of tags.entries()) {
      if (i) line(parent," · ","span");
      line(parent,text,"span").dataset.rebornResult=kind;
    }
  }
  function formula(parent:HTMLElement,value:string) {
    const el=line(parent,value);
    el.className="reborn-resolution-formula";
    el.style.whiteSpace="pre-line";
  }
  function add(parent:HTMLElement,key:string,label:string,run:()=>Promise<void>) {
    button(parent,key,run,true);
    parent.lastElementChild!.textContent=label;
  }
  function healing(parent:HTMLElement,amount:number) {
    const el=line(parent,`+${amount} HP`,"span");
    el.className="reborn-resolution-healing";
    el.style.color="var(--color-level-success, #16813d)";
  }
  function totals(parent:HTMLElement,rows:Pick<Line,"damage"|"healing">[],prefix:string) {
    const damage=rows.reduce((n,r)=>n+r.damage,0),heal=rows.reduce((n,r)=>n+(r.healing??0),0);
    const el=line(parent,`${prefix} ${say("伤害","damage")} ${damage}`,"strong");
    el.className="reborn-resolution-total";
    if (heal) {line(el," · ","span");healing(el,heal);}
  }
  function groups(parent:HTMLElement,rows:Line[]) {
    const byTarget=new Map<string,Line[]>();
    for (const row of rows) byTarget.set(row.target,[...byTarget.get(row.target)??[],row]);
    if (byTarget.size>1) for (const [target,group] of byTarget) {
      const p=c && participants(c).find(p=>p.id===target);
      const name=p && c?combatLabel(c,p):group[0].label;
      totals(line(parent,""),group,`${name} ·`);
    }
  }
  const top=c && readyForPrivate(c)?undoCandidate(c):undefined;
  if (c && authorizedCard(message) && top?.phase==="done" && top.card?.id===message.id) {
    add(panel,"undoCard",say("撤回本次应用","Undo application"),async()=>{
      checkGM();
      if (!authorizedCard(message)) throw new LabError("Unavailable");
      cards.delete(message.id);
      await turnWrite(()=>reverse(c,top.id));
      refresh(message);
    });
  }
  const sums=(e:Event)=>Object.values(e.results??{}).map(r=>({
    damage:Array.isArray(r.damage)?r.damage.reduce((n,p)=>n+p.amount,0):0,healing:r.healing
  }));
  if (log.length>1) {
    totals(panel,log.filter(e=>e.phase==="done").flatMap(sums),say("已应用合计","Applied total"));
  }
  for (const e of log) {
    const d=doc.createElement("details");panel.append(d);
    d.open=log.length===1;
    d.dataset.rebornPhase=e.phase;
    const summary=line(d,`${e.phase==="undone"?say("已撤回","Undone"):e.phase==="done"?say("已应用","Applied"):e.phase} · ${e.card!.count}/${e.card!.total}`,"summary");
    totals(summary,sums(e),` · ${say("合计","Total")}`);
    const tags=[...new Map(Object.values(e.results??{}).flatMap(outcomes).map(tag=>[tag[0],tag])).values()];
    if (tags.length) badges(line(d,""),tags);
    formula(d,e.summary);
  }
  if (!record || !c) {
    if (!log.length) line(panel,say("无有效待审操作。请核对战斗记录。","No active proposal. Check combat history."));
    return;
  }
  const audit=progress(record,log), revision=card?.revision, cursor=record.first;
  let state:"ready"|"changed"|"expired"="expired";
  if (card && cards.get(message.id)===card) {
    try {state=liveContext(card).state;} catch (error) {
      if (!(error instanceof LabError)) throw error;
    }
  }
  const run=async(fn:()=>Promise<void>,requireReady=true)=>{
    if (!card || card.busy || revision!==card.revision) throw new LabError("Conflict");
    card.busy=true;
    try {if (requireReady) validate(card);await fn();}
    finally {card.busy=false;refresh(message);}
  };
  line(panel,record.title,"strong").className="reborn-resolution-title";
  const remaining=audit.remaining.map(i=>`#${i+1}`).join(", ");
  line(panel,say(`已生效 ${audit.written} · 未生效 ${record.lines.length-audit.written-audit.uncertain} · 待核实 ${audit.uncertain}`,
    `Applied ${audit.written} · Not applied ${record.lines.length-audit.written-audit.uncertain} · Uncertain ${audit.uncertain}`));
  if (remaining) line(panel,`${say("剩余击序／项目","Remaining strikes / rows")}: ${remaining}`);
  const limit=record.lines.findIndex((r,i)=>i>=cursor && r.manual);
  const count=(limit<0?record.lines.length:limit)-cursor;
  const editable=state==="ready" && record.state==="review";
  if (record.state==="manual" || record.state==="discarded") line(panel,record.state==="manual"?
    record.declaration && !card && !log.length?
      say("仅作手裁或查账。核对已耗移动与原骰，勿从本卡重投。","Manual adjudication or audit only. Check spent movement and original dice; do not reroll from this card."):
      say("剩余项已移交手裁；本卡不再写入。","Remaining results handed off; this card cannot write again."):
    say("剩余项已废弃；原骰仅供查账。","Remaining results discarded; original dice remain for audit."));
  else if (state==="expired" && audit.remaining.length)
    line(panel,say("卡片已冻结。仅供查账或手裁；勿重投。","Card frozen. Audit or hand off; do not reroll."));
  else if (state==="changed")
    line(panel,say("目标已变更。请用原骰重算、移交手裁或放弃。","Targets changed. Recalculate with original dice, hand off, or discard."));
  if (limit>=0) line(panel,say(`第 ${limit+1} 击起需手裁（目标倒下或条件不再适用）。`,
    `Manual adjudication from strike ${limit+1} (target down or no longer eligible).`));

  const history=editable || state==="changed"?line(panel,""):panel;
  for (const [index,r] of record.lines.entries()) {
    const canEdit=editable && !!card && index>=cursor && index<cursor+count;
    const d=doc.createElement("details");(index<cursor && history!==panel?history:panel).append(d);
    const edit=card?.edits[index], original=record.original[index];
    const critical=card?.plan.attack && r.success===true &&
      r.label.endsWith(` · ${say("命中","Hit")} · ${say("重击","Critical")}`);
    const tags:Badge[]=edit?.skip?[["ignored",card?.plan.attack?say("无效","Ignored"):say("改判无效","Ignored")]]:
      outcomes(card?.plan.attack?{hit:r.success,critical}:targetResults.get(r)??{saved:r.saved});
    const suffix=tags.map(([,text])=>` · ${text}`).join("");
    const gm=r.label.endsWith(" · GM")?" · GM":"";
    const headline=r.label.slice(0,r.label.length-gm.length);
    const split=!!suffix && headline.endsWith(suffix);
    const label=line(d,"","summary");
    line(label,`${index+1}. ${split?headline.slice(0,-suffix.length):r.label} · `,"span");
    if (split) {
      badges(label,tags);
      line(label,`${gm} · `,"span");
    }
    if (r.damage || !r.healing) line(label,String(r.damage),"span").className="reborn-resolution-damage";
    if (r.healing) {
      if (r.damage) line(label," · ","span");
      healing(label,r.healing);
    }
    if (r.effect) line(label,` ${r.effect}`,"span");
    label.className=r.success===undefined?"":r.success?"passed":"failed";
    formula(d,r.detail);
    if (r.rolls) formula(d,`${say("原骰","Original dice")}: ${r.rolls}`);
    if (original.detail!==r.detail || original.rolls!==r.rolls)
      formula(d,`${say("原始预览","Original preview")}\n${original.rolls??original.detail}`);
    if (r.reason) line(d,`${say("GM 理由","GM reason")}: ${r.reason}`);
    if (audit.rows[index]) d.dataset.rebornPhase=audit.rows[index];
    if (!canEdit) continue;
    if (r.trip && r.success && !edit?.tripDie) {
      add(d,"trip",say("命中附带免费摔绊（GM 核准资格）","Free trip on hit (GM verifies eligibility)"),()=>run(()=>turnWrite(async()=>{
        validate(card);
        try {
          const roll=await new foundry.dice.Roll("1d20").evaluate({allowInteractive:true});
          validate(card);
          const chance=r.tripConceal?await authorityDie(100):undefined;
          await changeEdits(card,index,{...edit,tripDie:roll.total,tripChance:chance});
        } catch(error) {
          cards.delete(message.id);
          throw error;
        }
      })));
    }
    add(d,"adjust",say("单独改判","Override"),()=>run(()=>editRow(card,index,r)));
  }
  if (editable && card && count>0) {
    const lines=record.lines.slice(cursor,cursor+count);
    totals(panel,lines,say("待应用","Pending"));
    groups(panel,lines);
    const needsDamage=card.plan.manualDamage && lines.some((row,i)=>row.success && card.edits[cursor+i].damage===undefined);
    if (needsDamage) line(panel,say("无伤害骰。请手填净伤害或移交手裁。","No damage dice. Enter net damage or hand off for manual adjudication."));
    const send=(n:number)=>run(()=>turnWrite(()=>apply(card,n)));
    if (!needsDamage) add(panel,"applyCard",limit>=0?say(`仅应用前 ${count} 击`,`Apply only the next ${count} strikes`):
      say("应用伤害／治疗／挂载状态","Apply damage / healing / effects"),()=>send(count));
    if (card.plan.attack && count>1) add(panel,"applyNext",say("只应用下一击","Apply next strike"),()=>send(1));
  }
  if (card && state==="changed" && card.plan.refresh)
    add(panel,"refreshCard",say("保留原骰重算","Recalculate with original dice"),()=>run(()=>turnWrite(()=>recalculate(card)),false));

  if (record.state==="review" && audit.remaining.length) {
    const close=(next:"manual"|"discarded",label:string)=>async()=>{
      if (card && (cards.get(message.id)!==card || card.revision!==revision || card.busy)) throw new LabError("Conflict");
      if ((next==="manual" || record.lines.length>1) && !await confirm(label,
        say(`剩余 ${remaining}；已生效 ${audit.written}。保留原骰供查账；不再由本卡写入。`,
          `Remaining ${remaining}; applied ${audit.written}. Keep the original dice for audit and stop this card from writing.`))) return;
      await turnWrite(async()=>{
        checkGM();
        if (!authorizedHistory(message,record) || card && (cards.get(message.id)!==card || card.revision!==revision || card.busy) ||
            !card && cards.has(message.id)) throw new LabError("Conflict");
        const stored=readRecord((await cardRecords(c.id))[message.id]);
        checkGM();
        if (!stored || !authorizedHistory(message,stored) || JSON.stringify(stored)!==JSON.stringify(record) ||
            !readyForPrivate(c) || pending(c)) throw new LabError("Conflict");
        const now=progress(stored,cardLog(c,message.id));
        if (!now.remaining.length || now.remaining.join()!==audit.remaining.join() || now.written!==audit.written)
          throw new LabError("Conflict");
        await closeCardDraft(c.id,message.id,stored,next,c);
      });
      refresh(message);
    };
    add(panel,"manualCard",say("移交剩余项手裁","Hand off remaining results"),close("manual",say("移交剩余项手裁","Hand off remaining results")));
    add(panel,"discardCard",say("放弃未应用项","Discard remaining"),close("discarded",say("放弃未应用项","Discard remaining")));
  }
}
export function initCards() {
  game.settings.register(scope,"settlement",{name:"Reborn.Turn.settlement",scope:"world",config:true,
    type:String,default:"chat",choices:{chat:"Reborn.Turn.chatResolve",auto:"Reborn.Turn.autoResolve"}});
  Hooks.on("renderChatMessageHTML",render);
  Hooks.on("ready",()=>{
    const socket=game.socket as typeof game.socket & {on?(event:string,listener:()=>void):void};
    socket.on?.("disconnect",()=>{generation++;cards.clear();resetRecords();});
  });
  Hooks.on("deleteChatMessage",message=>{
    if (cards.get(message.id)?.message===message) cards.delete(message.id);
    if (!game.ready || !designated() || !game.socket.connected || game.user.role!==CONST.USER_ROLES.GAMEMASTER) return;
    const nonce=message.getFlag(scope,"settlement"),gm=message.author?.id;
    if (typeof nonce==="string" && gm) void detachDeletedCard(message,nonce,gm,writerEpoch()).catch(report);
  });
  Hooks.on("updateSetting",s=>{
    if ([`${scope}.labGM`,`${scope}.settlement`,"core.messageMode"].includes(s.key)) {
      const stale=[...cards.values()];
      generation++;
      cards.clear();
      if (s.key===`${scope}.labGM`) resetRecords();
      for (const card of stale) refresh(card.message);
      ui.combat?.render();
    }
  });
}
