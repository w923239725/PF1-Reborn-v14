import { cn, designated } from "../character/actor";
import { cardMode } from "../chronicle/record";
import { authorityDie } from "../defense/resolution";
import { button, confirm, input } from "../spells/display";
import { checkGM, report, scope } from "./authority";
import { finish, signature } from "./battle";
import { reverse } from "./battle-ledger";
import { events, member, pending, undoCandidate, type Event } from "./battle-state";
import { readyForPrivate } from "./private-events";
import { LabError } from "./settlement";
import { spatialStamp } from "./stamp";
import { activeTurn, requireTurn, turnWrite, type ActiveTurn } from "./turn";
import type { Turn } from "../rules/turn";
import type { Result } from "../lifecycle";

export const say=(zh:string,en:string)=>cn()?zh:en;
export function mode() {
  const value=game.settings.get(scope,"settlement");
  return value==="auto" || value==="chat"?value:undefined;
}
export interface Edit {
  damage?:number;die?:number;confirm?:number;skip?:boolean;noEffect?:boolean;
  adjustment?:number;morale?:number;precisionImmune?:boolean;criticalImmune?:boolean;
  tripDie?:number;tripChance?:number;omitTrip?:boolean;
}
export interface Line {
  target:string;label:string;detail:string;damage:number;effect?:string;success?:boolean;
  precisionImmune?:boolean;criticalImmune?:boolean;trip?:boolean;tripConceal?:boolean;
}
export interface Batch {event:Event;lines:Line[]}
export interface Proposal {
  title:string;size:number;attack?:boolean;
  requireApproval?:boolean;
  cost?:{key:string;state:Turn};
  build:(first:number,count:number,edits:Edit[])=>Batch;
}
interface Card {
  plan:Proposal;stamp:string;mode:ReturnType<typeof mode>;fingerprint:string;visibility:string;
  gm:string;message:LabMessage;first:number;edits:Edit[];lines:Line[];busy:boolean;
}
// Untrusted chat HTML/flags never carry an executable plan or secret dice.
const cards=new Map<string,Card>();
const fingerprint=(turn:ActiveTurn)=>spatialStamp(signature(turn));
const targetResults=new WeakMap<Line,Result>();

function preview(plan:Proposal,first:number,count:number,edits:Edit[]) {
  const {event,lines}=plan.build(first,count,edits);
  if (!plan.attack) for (const row of lines) {
    const result=event.results?.[row.target];
    if (result) targetResults.set(row,result);
  }
  return lines;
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
function validate(card:Card) {
  checkGM();
  if (cards.get(card.message.id)!==card || !authorizedCard(card.message) || game.user.id!==card.gm ||
      mode()!==card.mode || game.settings.get("core","messageMode")!==card.visibility || card.first>=card.plan.size) throw new LabError("StaleTurn");
  const turn=requireTurn(card.stamp);
  if (pending(turn.combat) || fingerprint(turn)!==card.fingerprint) throw new LabError("StaleTurn");
  return turn;
}
function refresh(message:LabMessage) {
  void ui.chat.updateMessage(message).catch(report);
}
function results(lines:Line[]) {
  return lines.map(v=>`${v.label} · ${v.damage}${v.effect?` · ${v.effect}`:""}\n${v.detail}`).join("\n");
}
async function projectOwners(turn:ActiveTurn,lines:Line[]) {
  if (game.settings.get("core","messageMode")!=="public") return;
  for (const u of game.users.values()) {
    if (u.isGM || !u.active || game.settings.get("core","messageMode")!=="public") continue;
    const own=lines.filter(row=>{
      const p=turn.combat.turns.find(p=>p.id===row.target);
      return p?.actor && p.token && !p.hidden && !p.token.hidden && !p.actor.system.secret &&
        !p.actor.prototypeToken.hidden && p.actor.testUserPermission(u,"OWNER");
    });
    if (!own.length) continue;
    await foundry.documents.ChatMessage.create({whisper:[u.id],flags:{},content:
      `<p class="reborn-owner-result">${say("己方目标已结算，伤害","Your target resolved, damage")}: ${own.map(r=>r.damage).join(" / ")}</p>`});
  }
}
async function apply(card:Card,count:number) {
  const turn=validate(card);
  const {plan,first,message}=card;
  if (!Number.isInteger(count) || count<1 || first+count>plan.size || (!plan.attack && count!==plan.size)) throw new LabError("Invalid");
  const {event,lines}=plan.build(first,count,card.edits);
  if (lines.length!==count || JSON.stringify(lines)!==JSON.stringify(card.lines.slice(first,first+count))) throw new LabError("Conflict");
  cardMode(event,card.visibility);
  if (card.visibility==="public" && !event.private && !event.defensive && !first && (event.kind==="cast" || event.ranged))
    event.publicReaction=true;
  event.private=true;
  event.card={id:message.id,first,count,total:plan.size};
  event.summary=`${plan.title}\n${results(lines)}`;
  if (first) {
    delete event.cost;
    event.id=foundry.utils.randomID();
    const past=events(turn.combat).filter(e=>e.card?.id===message.id && e.phase==="done");
    if (past.reduce((n,e)=>n+e.card!.count,0)!==first) throw new LabError("Conflict");
    for (const d of event.changes) {
      const head=member(turn.combat,d.id).actor.getFlag(scope,"m1Head");
      if (typeof head==="string" && past.some(e=>e.id===head)) d.previous=head;
    }
  }
  // Invalidate before the first await. Neither a failed nor a recovered write is replayable.
  cards.delete(message.id);
  try {await finish(turn,signature(turn),event,first?undefined:plan.cost);}
  catch (error) {refresh(message);throw error;}
  card.first+=count;
  if (card.first<plan.size) {
    const live=activeTurn();
    if (live && live.identity===turn.identity && card.mode===mode() && authorizedCard(message) &&
        card.visibility===game.settings.get("core","messageMode")) {
      card.stamp=live.stamp;
      card.fingerprint=fingerprint(live);
      card.lines.splice(card.first,plan.size,...preview(plan,card.first,plan.size-card.first,card.edits));
      cards.set(message.id,card);
    }
  }
  if (card.visibility==="public") void projectOwners(turn,lines.filter((_,i)=>!card.edits[first+i].skip)).catch(report);
  refresh(message);
}

// Called under the same single-writer lock as the original declaration.
export async function submit(turn:ActiveTurn,expected:string,plan:Proposal) {
  checkGM();
  if (!mode() || !plan.size || plan.size>100 || signature(requireTurn(turn.stamp))!==expected) throw new LabError("StaleTurn");
  const id=foundry.utils.randomID();
  const edits:Edit[]=Array.from({length:plan.size},()=>({}));
  const lines=preview(plan,0,plan.size,edits);
  const before=spatialStamp(expected),policy=mode(),visibility=game.settings.get("core","messageMode");
  const message=await foundry.documents.ChatMessage.create({
    whisper:[game.user.id],content:`<strong>${say("战斗结算","Combat resolution")}</strong>`,
    flags:{[scope]:{settlement:id}}
  });
  if (!message) throw new LabError("Uncertain");
  const card:Card={plan,edits,lines,first:0,message,gm:game.user.id,mode:policy,visibility,stamp:turn.stamp,fingerprint:before,busy:false};
  if (cards.size>=60) cards.delete(cards.keys().next().value!);
  cards.set(message.id,card);
  if (policy==="auto" && !plan.requireApproval && !lines.some(line=>line.trip)) {
    try {await apply(card,plan.size);}
    finally {cards.delete(message.id);}
  }
  else refresh(message);
}

function render(message:LabMessage,html:HTMLElement) {
  if (!message.getFlag(scope,"settlement") || !authorizedCard(message)) return;
  const c=game.combat;
  const log=c && readyForPrivate(c)?events(c).filter(e=>e.card?.id===message.id):[];
  if (log.some(e=>e.phase!=="done")) cards.delete(message.id);
  const card=cards.get(message.id);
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
  const top=c && readyForPrivate(c)?undoCandidate(c):undefined;
  if (c && top?.phase==="done" && top.card?.id===message.id) {
    add(panel,"undoCard",say("撤回本次应用","Undo application"),async()=>{
      checkGM();
      if (!authorizedCard(message)) throw new LabError("Unavailable");
      cards.delete(message.id);
      await turnWrite(()=>reverse(c,top.id));
      refresh(message);
    });
  }
  const sum=(e:Event)=>Object.values(e.results??{}).flatMap(r=>r.damage??[]).reduce((n,p)=>n+p.amount,0);
  if (log.length>1) {
    line(panel,`${say("已应用合计","Applied total")} ${log.filter(e=>e.phase==="done").reduce((n,e)=>n+sum(e),0)}`,"strong")
      .className="reborn-resolution-total";
  }
  for (const e of log) {
    const d=doc.createElement("details");panel.append(d);
    d.open=log.length===1;
    d.dataset.rebornPhase=e.phase;
    const total=sum(e);
    line(d,`${e.phase==="undone"?say("已撤回","Undone"):e.phase==="done"?say("已应用","Applied"):e.phase} · ${e.card!.count}/${e.card!.total} · ${say("合计","Total")} ${total}`,"summary");
    const tags=[...new Map(Object.values(e.results??{}).flatMap(outcomes).map(tag=>[tag[0],tag])).values()];
    if (tags.length) badges(line(d,""),tags);
    formula(d,e.summary);
  }
  if (!card) {
    if (!log.length) line(panel,say("无有效待审操作。请核对战斗记录。","No active proposal. Check combat history."));
    return;
  }
  const cursor=card.first;
  const remaining=card.plan.size-cursor;
  const run=async(fn:()=>Promise<void>)=>{
    if (card.busy || cursor!==card.first) throw new LabError("Conflict");
    card.busy=true;
    try {validate(card);await fn();}
    catch (error) {
      if (error instanceof LabError && error.code==="StaleTurn") {
        cards.delete(message.id);
        refresh(message);
      }
      throw error;
    } finally {card.busy=false;}
  };
  line(panel,card.plan.title,"strong").className="reborn-resolution-title";
  const lines=card.lines.slice(cursor);
  for (const [i,r] of lines.entries()) {
    const d=doc.createElement("details");panel.append(d);
    const edit=card.edits[cursor+i];
    // Volley events aggregate attacks by target; only the row's generated verdict describes this strike.
    const critical=card.plan.attack && r.success===true &&
      r.label.endsWith(` · ${say("命中","Hit")} · ${say("重击","Critical")}`);
    const tags:Badge[]=edit.skip?[["ignored",card.plan.attack?say("无效","Ignored"):say("改判无效","Ignored")]]:
      outcomes(card.plan.attack?{hit:r.success,critical}:targetResults.get(r)??{});
    const suffix=tags.map(([,text])=>` · ${text}`).join("");
    const gm=r.label.endsWith(" · GM")?" · GM":"";
    const headline=r.label.slice(0,r.label.length-gm.length);
    const split=!!suffix && headline.endsWith(suffix);
    const label=line(d,"","summary");
    line(label,`${cursor+i+1}. ${split?headline.slice(0,-suffix.length):r.label} · `,"span");
    if (split) {
      badges(label,tags);
      line(label,`${gm} · `,"span");
    }
    line(label,String(r.damage),"span").className="reborn-resolution-damage";
    if (r.effect) line(label,` ${r.effect}`,"span");
    label.className=r.success===undefined?"":r.success?"passed":"failed";
    formula(d,r.detail);
    if (r.trip && r.success && !card.edits[cursor+i].tripDie) {
      add(d,"trip",say("命中附带免费摔绊（GM 核准资格）","Free trip on hit (GM verifies eligibility)"),()=>run(()=>turnWrite(async()=>{
        const roll=await new foundry.dice.Roll("1d20").evaluate({allowInteractive:true});
        const chance=r.tripConceal?await authorityDie(100):undefined;
        validate(card);
        const edits=card.edits.slice();
        edits[cursor+i]={...edits[cursor+i],tripDie:roll.total,tripChance:chance};
        const next=preview(card.plan,cursor,remaining,edits);
        card.edits=edits;
        card.lines.splice(cursor,remaining,...next);
        refresh(message);
      })));
    }
    add(d,"adjust",say("单独改判","Override"),()=>run(async()=>{
      const edit=card.edits[cursor+i];
      const data=await input(say("改判此项","Override this result"),
        `${card.plan.attack?`<label>${say("攻击骰，空白按原骰","Override attack die")}<input name="die" type="number" min="1" max="20" value="${edit.die??""}"></label>
        <label>${say("确认骰，空白按原骰","Override confirmation die")}<input name="confirm" type="number" min="1" max="20" value="${edit.confirm??""}"></label>
        <label>${say("本击临时命中修正（含确认）","Hit adjustment including confirmation")}<input name="adjustment" type="number" min="-999" max="999" value="${edit.adjustment??0}"></label>
        <label>${say("补记士气（同类取高）","Additional morale source (highest only)")}<input name="morale" type="number" min="0" max="999" value="${edit.morale??0}"></label>
        ${edit.tripDie?`<label><input type="checkbox" name="omitTrip" ${edit.omitTrip?"checked":""}>${say("放弃摔绊（保留原骰）","Omit trip (keep roll)")}</label>`:""}
        <label><input type="checkbox" name="precisionImmune" ${r.precisionImmune?"checked":""}>${say("目标免疫精确伤害","Precision immunity")}</label>
        <label><input type="checkbox" name="criticalImmune" ${r.criticalImmune?"checked":""}>${say("目标免疫重击","Critical immunity")}</label>`:""}
        <label>${say("减免后伤害，空白按原骰","Net damage, blank for rolled")}<input name="damage" type="number" min="0" max="100000" value="${edit.damage??""}"></label>
        ${card.plan.attack?"":`<label><input type="checkbox" name="noEffect" ${edit.noEffect?"checked":""}>${say("不挂效果","Omit effect")}</label>`}
        <label><input type="checkbox" name="skip" ${edit.skip?"checked":""}>${say("此项无效，仍花动作","Ignore this result, still spend action")}</label>`);
      if (!data) return;
      validate(card);
      const damage=data.damage==="" || data.damage==null?undefined:Number(data.damage);
      if (damage!==undefined && (!Number.isSafeInteger(damage)||damage<0||damage>100000)) throw new LabError("InvalidNumber");
      const die=(v:unknown)=>{
        if (v==null || v==="") return;
        const n=Number(v);
        if (!Number.isInteger(n) || n<1 || n>20) throw new LabError("InvalidRoll");
        return n;
      };
      const edits=card.edits.slice();
      edits[cursor+i]={damage,die:die(data.die),confirm:die(data.confirm),skip:data.skip===true,noEffect:data.noEffect===true};
      if (card.plan.attack) {
        const adjustment=Number(data.adjustment??0),morale=Number(data.morale??0);
        if (![adjustment,morale].every(n=>Number.isSafeInteger(n) && Math.abs(n)<=999) || morale<0) throw new LabError("InvalidNumber");
        Object.assign(edits[cursor+i],{adjustment,morale,precisionImmune:data.precisionImmune===true,
          criticalImmune:data.criticalImmune===true,tripDie:edit.tripDie,tripChance:edit.tripChance,omitTrip:data.omitTrip===true});
      }
      const next=preview(card.plan,cursor,remaining,edits);
      card.edits=edits;
      card.lines.splice(cursor,remaining,...next);
      refresh(message);
    }));
  }
  line(panel,`${say("待应用伤害","Pending damage")} ${lines.reduce((n,r)=>n+r.damage,0)}`,"strong")
    .className="reborn-resolution-total";
  const send=(n:number)=>run(()=>turnWrite(()=>apply(card,n)));
  add(panel,"applyCard",say("应用伤害 / 挂载状态","Apply damage / effects"),()=>send(remaining));
  if (card.plan.attack && remaining>1) add(panel,"applyNext",say("只应用下一击","Apply next strike"),()=>send(1));
  add(panel,"discardCard",say("放弃未应用项","Discard remaining"),()=>run(async()=>{
    if (card.plan.size>1 && !await confirm(say("放弃未应用项","Discard remaining"),
      say(`确定放弃剩余 ${remaining} 项？已投骰不会保留。`,`Discard ${remaining} remaining results? These rolls will be lost.`))) return;
    validate(card);
    cards.delete(message.id);
    refresh(message);
  }));
}
export function initCards() {
  game.settings.register(scope,"settlement",{name:"Reborn.Turn.settlement",scope:"world",config:true,
    type:String,default:"chat",choices:{chat:"Reborn.Turn.chatResolve",auto:"Reborn.Turn.autoResolve"}});
  Hooks.on("renderChatMessageHTML",render);
  Hooks.on("updateSetting",s=>{
    if ([`${scope}.labGM`,`${scope}.settlement`,"core.messageMode"].includes(s.key)) {
      const stale=[...cards.values()];
      cards.clear();
      for (const card of stale) refresh(card.message);
      ui.combat?.render();
    }
  });
}
