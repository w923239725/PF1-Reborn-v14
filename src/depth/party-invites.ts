import { z } from "zod";
import type { Actor } from "../character/actor";
import { report, requireDirector, scope, writer, writerEpoch } from "../lab/authority";
import { LabError } from "../lab/settlement";
import { turnWrite } from "../lab/turn";
import { checkRoster, id, roster } from "../quarter/state";
import { button } from "../spells/display";
import { canShare, partyChatText, partyCheck, partyMember, partyPublicName } from "./party";
import { readOnlyModifiers, savingThrow, say } from "./service";

const inviteFlag="partySelfInvite", replyFlag="partySelfReply", claimFlag="partySelfClaim", dcFlag="partySelfDc";
const lifetime=10*60*1000;
const epoch=z.string().min(1).max(128);
const invite=z.strictObject({actor:id,owner:id,epoch,version:z.int().nonnegative(),
  key:z.string().min(1).max(64),until:z.int().positive(),difficulty:id.optional()});
const reply=z.strictObject({invitation:id});
const difficulty=z.strictObject({epoch,dc:z.int().min(1).max(99)});
type Invitation=z.infer<typeof invite>;
type MutableMessage=LabMessage & {update?: (data:Record<string,unknown>)=>Promise<unknown>};

const blocked=()=>new LabError("Blocked");
const fullGM=(u:LabUser)=>u.isGM &&
  (u.role??game.data.users.find(entry=>entry._id===u.id)?.role)===CONST.USER_ROLES.GAMEMASTER;
const recipient=(a:Actor,u:LabUser|undefined):u is LabUser=>!!u && u.active && !u.isGM && a.testUserPermission(u,"OWNER");
const ownerFor=(a:Actor)=>[...game.users.values()].filter(u=>recipient(a,u)).sort((a,b)=>a.id.localeCompare(b.id))[0];
function envelope(m:LabMessage,author:LabUser,whisper:string[],rollCount=0) {
  return game.messages.get(m.id)===m && m.author===author && id.safeParse(m.id).success && !m.blind &&
    m.isContentVisible && m.whisper.length===whisper.length && whisper.every(u=>m.whisper.includes(u)) &&
    (m.rolls?.length??0)===rollCount;
}
function subject(actorId:string,ownerId:string) {
  const a=game.actors.get(actorId),owner=game.users.get(ownerId);
  if (!a || !partyMember(a) || !canShare(a) || !recipient(a,owner)) throw blocked();
  return {a,owner};
}
function readInvite(m:LabMessage) {
  const gm=writer(),parsed=invite.safeParse(m.getFlag(scope,inviteFlag));
  if (!game.ready || !fullGM(gm) || !parsed.success) throw blocked();
  const data=parsed.data;
  if (game.user.id!==gm.id && game.user.id!==data.owner || !envelope(m,gm,[gm.id,data.owner])) throw blocked();
  if (data.epoch!==writerEpoch() || Date.now()>=data.until) throw new LabError("StaleTurn");
  checkRoster(data.version);
  const {a,owner}=subject(data.actor,data.owner);
  return {data,a,owner,gm,check:partyCheck(data.key,null)};
}
function pending(m:LabMessage) {
  if (m.getFlag(scope,claimFlag)!=null) throw new LabError("Duplicate");
}
function privateDC(data:Invitation,gm:LabUser) {
  if (!data.difficulty) return null;
  const doc=game.messages.get(data.difficulty);
  const parsed=difficulty.safeParse(doc?.getFlag(scope,dcFlag));
  if (!doc || !envelope(doc,gm,[gm.id]) || !parsed.success || parsed.data.epoch!==data.epoch) throw blocked();
  return parsed.data.dc;
}
export async function inviteParty(ids:string[],key:string,dc:number|null,version=roster().version) {
  requireDirector();
  const who=game.user,revision=writerEpoch(),until=Date.now()+lifetime;
  const check=partyCheck(key,dc);
  if (!Array.isArray(ids) || !ids.length || ids.length>64 || new Set(ids).size!==ids.length || !ids.every(k=>id.safeParse(k).success))
    throw new LabError("Invalid");
  await turnWrite(async()=>{
    const prepare=()=>{
      requireDirector();
      checkRoster(version);
      if (writerEpoch()!==revision || Date.now()>=until) throw new LabError("StaleTurn");
      return ids.map(actor=>{
        const a=game.actors.get(actor),owner=a && ownerFor(a);
        if (!a?.isOwner || !owner) throw blocked();
        subject(actor,owner.id);
        if (!Number.isSafeInteger(check.bonus(a,readOnlyModifiers(a)))) throw new LabError("Manual");
        return {actor,owner:owner.id,name:partyPublicName(a)};
      });
    };
    const rows=prepare(),expected=JSON.stringify(rows);
    const verify=()=>{if (JSON.stringify(prepare())!==expected) throw new LabError("Conflict");};
    let ref:string|undefined;
    if (dc!==null) {
      const doc=await foundry.documents.ChatMessage.create({whisper:[who.id],content:partyChatText(say(
        "点名邀请 · GM 私密难度记录", "Roll invitations · private GM difficulty record")),flags:{[scope]:{[dcFlag]:{epoch:revision,dc}}}});
      if (!doc || !envelope(doc,who,[who.id])) throw new LabError("Uncertain");
      ref=doc.id;
    }
    for (const row of rows) {
      verify();
      const data=invite.parse({actor:row.actor,owner:row.owner,epoch:revision,version,key,until,...(ref && {difficulty:ref})});
      const text=say(`${row.name} · ${check.title} · 请自行掷骰；GM 核准后总值公开。`,
        `${row.name} · ${check.title} · Roll yourself; the total is public after GM approval.`);
      const doc=await foundry.documents.ChatMessage.create({whisper:[who.id,row.owner],content:partyChatText(text),
        flags:{[scope]:{[inviteFlag]:data}}});
      if (!doc || !envelope(doc,who,[who.id,row.owner])) throw new LabError("Uncertain");
    }
  });
  return ids.length;
}

export function receiptFace(roll:foundry.dice.Roll|undefined) {
  if (!roll || roll.formula!=="1d20") throw new LabError("InvalidRoll");
  let evaluated=false;
  try { evaluated=roll.toJSON().evaluated===true; }
  catch { throw new LabError("InvalidRoll"); }
  const die=roll.dice?.[0],face=roll.total;
  if (!evaluated || roll.dice?.length!==1 || die?.faces!==20 ||
      die.values?.length!==1 || die.values[0]!==face || !Number.isSafeInteger(face) || face<1 || face>20)
    throw new LabError("InvalidRoll");
  return face;
}

const replyTo=(m:LabMessage)=>reply.safeParse(m.getFlag(scope,replyFlag)).data?.invitation;
function messageTime(m:LabMessage) {
  // Prefer Foundry's creation metadata over the message's editable display timestamp.
  const time=(m as LabMessage & {_stats?:{createdTime?:number|null}})._stats?.createdTime??m.timestamp;
  return typeof time==="number" && Number.isSafeInteger(time) && time>0?time:undefined;
}
function receiptRoll(m:LabMessage,invitation:LabMessage,gm:LabUser,owner:LabUser) {
  if (!envelope(m,owner,[gm.id,owner.id],1)) throw blocked();
  const sent=messageTime(m),issued=messageTime(invitation);
  if (sent!==undefined && issued!==undefined && sent<issued) throw blocked();
  return receiptFace(m.rolls[0]);
}
function firstReceipt(invitation:LabMessage,gm:LabUser,owner:LabUser) {
  let first:LabMessage|undefined,time=Infinity;
  for (const m of game.messages.values()) {
    if (replyTo(m)!==invitation.id) continue;
    const at=messageTime(m)??Infinity;
    if (first && (at>time || at===time && m.id>=first.id)) continue;
    try { receiptRoll(m,invitation,gm,owner); }
    catch (error) {
      if (!(error instanceof LabError)) throw error;
      continue;
    }
    first=m;time=at;
  }
  return first;
}

const sending=new Set<string>();
export async function rollPartyInvite(m:LabMessage) {
  const check=()=>{
    const live=readInvite(m);
    if (game.user!==live.owner || !live.a.testUserPermission(game.user,"OWNER")) throw blocked();
    pending(m);
    if (firstReceipt(m,live.gm,live.owner)) throw new LabError("Duplicate");
    return live;
  };
  if (sending.has(m.id)) throw new LabError("Duplicate");
  sending.add(m.id);
  try {
    const before=check();
    const roll=await new foundry.dice.Roll("1d20").evaluate({allowInteractive:false});
    receiptFace(roll);
    const {gm,owner,data}=check();
    if (JSON.stringify(data)!==JSON.stringify(before.data)) throw new LabError("Conflict");
    const doc=await foundry.documents.ChatMessage.create({whisper:[gm.id,owner.id],rolls:[roll],
      content:partyChatText(say("点名回执 · 等待 GM 核准", "Roll receipt · awaiting GM approval")),
      flags:{[scope]:{[replyFlag]:{invitation:m.id}}}});
    if (!doc || !envelope(doc,owner,[gm.id,owner.id],1)) throw new LabError("Uncertain");
    return doc;
  } finally {sending.delete(m.id);}
}

function readReceipt(m:LabMessage) {
  requireDirector();
  const ref=replyTo(m),invitation=ref && game.messages.get(ref);
  if (!invitation) throw blocked();
  const {data,a,owner,gm,check}=readInvite(invitation);
  const face=receiptRoll(m,invitation,gm,owner);
  const bonus=check.bonus(a,readOnlyModifiers(a));
  if (bonus===null || !Number.isSafeInteger(bonus)) throw new LabError("Manual");
  return {invitation,gm,owner,result:{data,face,bonus,title:check.title,name:partyPublicName(a),save:!!check.save,dc:privateDC(data,gm)}};
}
function approvableReceipt(m:LabMessage) {
  const live=readReceipt(m);
  pending(live.invitation);
  if (firstReceipt(live.invitation,live.gm,live.owner)!==m) throw new LabError("Duplicate");
  return live;
}
export async function settlePartyReceipt(m:LabMessage) {
  await turnWrite(async()=>{
    const {invitation,result}=approvableReceipt(m);
    // Persist the claim on the GM-authored invitation, not on the player's receipt.
    const doc:MutableMessage=invitation;
    if (!doc.update) throw new LabError("Uncertain");
    try {
      if (!await doc.update({[`flags.${scope}.${claimFlag}`]:m.id}) ||
          doc.getFlag(scope,claimFlag)!==m.id) throw new LabError("Uncertain");
      const {invitation:live,gm,owner,result:current}=readReceipt(m);
      if (live!==doc || JSON.stringify(current)!==JSON.stringify(result) || firstReceipt(live,gm,owner)!==m)
        throw new LabError("Conflict");
    } catch (error) {
      // Only a pre-publication failure is retryable. Never unlock a possibly delivered result.
      if (game.messages.get(doc.id)===doc && doc.author===game.user && doc.getFlag(scope,claimFlag)===m.id) {
        if (!await doc.update({[`flags.${scope}.-=${claimFlag}`]:null}) ||
            doc.getFlag(scope,claimFlag)!=null) throw new LabError("Uncertain");
      }
      throw error;
    }
    const {title,name,face,bonus,dc,save}=result,total=face+bonus;
    const line=`${title} · ${name} · ${total}`;
    const body=partyChatText(`${say("玩家自投","Player-rolled")} · ${line}`);
    if (!await foundry.documents.ChatMessage.create({whisper:[],content:`<section class="reborn-party-check" data-party-check-mode="player-self">${body}</section>`,
      flags:{[scope]:{partyCheck:true}}})) throw new LabError("Uncertain");
    requireDirector();
    if (dc!==null) {
      const passed=save?savingThrow(face,bonus,dc):total>=dc;
      ui.notifications.info(partyChatText(`${line} · DC ${dc} · ${passed?say("成功","Success"):say("失败","Failure")}`));
    }
  });
}

export function initPartyInvites() {
  const references=new WeakMap<LabMessage,string>();
  const remember=(m:LabMessage)=>{
    const ref=replyTo(m)??(m.getFlag(scope,inviteFlag)!=null?m.id:undefined);
    if (ref) references.set(m,ref);
    else references.delete(m);
    return ref;
  };
  const refresh=(m:LabMessage)=>{
    const previous=references.get(m),current=remember(m);
    if (!game.ready || !ui.chat || !previous && !current) return;
    const refs=new Set([previous,current].filter((ref):ref is string=>!!ref));
    for (const doc of game.messages.values()) {
      const ref=game.user.isGM?replyTo(doc):doc.id;
      if (doc!==m && ref && refs.has(ref) && doc.isContentVisible) void ui.chat.updateMessage(doc).catch(report);
    }
  };
  Hooks.on("createChatMessage",refresh);
  Hooks.on("deleteChatMessage",refresh);
  (Hooks as typeof Hooks & {on(event:"updateChatMessage",callback:(m:LabMessage)=>void):void}).on("updateChatMessage",refresh);
  Hooks.on("renderChatMessageHTML",(m,html)=>{
    const add=(action:string,label:string,work:()=>Promise<unknown>)=>{
      button(html,action,work,true);
      const control=html.lastElementChild as HTMLButtonElement;
      control.dataset.partyChatAction=action;
      control.textContent=label;
    };
    html.querySelectorAll("[data-party-chat-action]").forEach(node=>node.remove());
    remember(m);
    try {
      if (!game.user.isGM && m.getFlag(scope,inviteFlag)) {
        const {owner,gm}=readInvite(m);
        pending(m);
        if (game.user===owner && !firstReceipt(m,gm,owner)) add("self-roll",say("自行掷骰并提交", "Roll and submit"),async()=>{
          await rollPartyInvite(m);
          await ui.chat.updateMessage(m);
        });
      } else if (game.user.isGM && m.getFlag(scope,replyFlag)) {
        const {result:{name,title,face,bonus}}=approvableReceipt(m);
        add("approve-receipt",`${say("核准并公开总值", "Approve and publish total")} · ${name} · ${title} · ${face+bonus}`,async()=>{
          await settlePartyReceipt(m);
          await ui.chat.updateMessage(m);
        });
      }
    } catch (error) {
      if (!(error instanceof LabError)) console.error("PF1 Reborn | Party roll",error);
    }
  });
}
