import { z } from "zod";
import { designated, type Actor } from "../character/actor";
import { FormSceneConflict, squares } from "../core/forms";
import { report, requireDirector, scope, writer, writerEpoch } from "../lab/authority";
import { LabError } from "../lab/settlement";
import { turnWrite } from "../lab/turn";
import { button, confirm, input } from "../spells/display";
import { verifyFormEpoch } from "./authority";
import { abilities, createMenu, eligibleOrigin, enabled, fingerprint, say, sourceSnapshot, summoning, withLiveFormSource } from "./catalog";
import { watchCandidates } from "./candidates";
import { alignments } from "./contract";
import { id, initExpiry } from "./batches";
import { execute, inspectSummon, legal, position, range, request, type Reply, type Request, type StatusRequest } from "./execute";
import { chooseCreature, formRequestNotice, rememberChoice } from "./panel";
import { locateSummon, pickCell, pickFormAnchor } from "./placement";
import { fitsForm } from "./mechanics";
import { expandsAnchor, viewToken } from "./anchors";
import { batchCode, summonRows } from "./summon-display";

const counts={count:z.int().min(0).max(6),placed:z.int().min(0).max(6)};
const outcome=z.discriminatedUnion("state",[
  z.strictObject({state:z.literal("applied"),id,...counts,code:z.string().regex(/^[A-Za-z0-9]{6,16}$/).optional()}),
  z.strictObject({state:z.literal("rejected"),multiple:z.literal(true).optional()}),
  z.strictObject({state:z.literal("unknown")}),
  z.strictObject({state:z.literal("status"),...counts,closed:z.literal(true).optional()})
]);
type Outcome=z.infer<typeof outcome>;
const epoch=z.string().min(1).max(256);
const response=z.strictObject({nonce:id,epoch,outcome});
const envelope=z.strictObject({nonce:id,epoch,action:request});
const legacyEnvelope=z.strictObject({nonce:id,action:request});
const legacyResponse=z.strictObject({nonce:id,result:z.strictObject({id,...counts}).optional()});
const waiting=new Map<string,{epoch:string;gm:LabUser;status:boolean;resolve:(value:Outcome)=>void}>();
const seen=new WeakSet<LabMessage>();
const claimed=new Set<string>();
const changes=new EventTarget();
const unresolved=new Map<string,StatusRequest>();
const submitting=new Set<string>();
const statusKey=(actor:string)=>`pf1-reborn.forms.pending:${JSON.stringify([game.world?.id,game.user.id,actor])}`;
const unknown={state:"unknown"} as const;
function pendingSummon(actor:string) {
  const key=statusKey(actor),current=unresolved.get(key);
  if (current) return current;
  try {
    const raw=globalThis.localStorage.getItem(key);
    if (!raw || raw.length>250) return;
    const parsed=request.safeParse(JSON.parse(raw));
    if (parsed.success && parsed.data.kind==="status" && parsed.data.actor===actor) {
      unresolved.set(key,parsed.data);
      return parsed.data;
    }
  } catch { /* Local recovery reminders are optional. */ }
}
function rememberPending(actor:string,value?:StatusRequest) {
  const key=statusKey(actor);
  if (value) unresolved.set(key,value);
  else unresolved.delete(key);
  try {
    if (value) globalThis.localStorage.setItem(key,JSON.stringify(value));
    else globalThis.localStorage.removeItem(key);
  } catch { /* Local recovery reminders are optional. */ }
}
function pair(message:LabMessage,a:string,b:string) {
  return a!==b && message.whisper.length===2 && message.whisper.includes(a) && message.whisper.includes(b);
}
function retire(message:LabMessage,sent:LabMessage) {
  // v14 posts the client notification after rendering the whisper.
  setTimeout(()=>{
    if (!designated() || game.user.role!==CONST.USER_ROLES.GAMEMASTER) return;
    for (const m of [message,sent]) if (game.messages.get(m.id)===m) void m.delete().catch(report);
  },6000);
}
function retireInterrupted() {
  if (!designated() || game.user.role!==CONST.USER_ROLES.GAMEMASTER) return;
  const requests=new Map<string,LabMessage>();
  for (const m of game.messages.values()) {
    if (m.blind || !m.author || !m.isContentVisible || m.whisper.length!==2 || !m.whisper.includes(game.user.id)) continue;
    if (!m.author.isGM && m.whisper.includes(m.author.id)) {
      const raw=m.getFlag(scope,"formRequest");
      if (!raw) continue;
      // A paired legacy whisper can be retired, but can never authorize execution.
      const parsed=z.union([envelope,legacyEnvelope]).safeParse(raw);
      if (parsed.success) requests.set(`${m.author.id}:${"epoch" in parsed.data?parsed.data.epoch:"legacy"}:${parsed.data.nonce}`,m);
    } else if (m.author===game.user) {
      const raw=m.getFlag(scope,"formResult");
      if (!raw) continue;
      const parsed=z.union([response,legacyResponse]).safeParse(raw);
      if (!parsed.success) continue;
      const key=`${m.whisper.find(v=>v!==game.user.id)}:${"epoch" in parsed.data?parsed.data.epoch:"legacy"}:${parsed.data.nonce}`;
      const original=requests.get(key);
      if (original) {retire(original,m);requests.delete(key);}
    }
  }
}
async function receive(message:LabMessage,sender:string) {
  const user=message.author;
  if (!user || sender!==user.id || message.blind || !message.isContentVisible || !message.whisper.includes(game.user.id) ||
      game.messages.get(message.id)!==message || seen.has(message)) return;
  if (user.isGM) {
    const reply=response.safeParse(message.getFlag(scope,"formResult"));
    if (!reply.success) return;
    const waiter=waiting.get(reply.data.nonce),state=reply.data.outcome.state;
    if (waiter?.gm===user && pair(message,user.id,game.user.id) && user===writer() &&
        reply.data.epoch===waiter.epoch && writerEpoch()===waiter.epoch &&
        !(waiter.status?state==="applied":state==="status")) {
      seen.add(message);
      waiter.resolve(reply.data.outcome);
    }
    return;
  }
  if (!designated()) return;
  const data=envelope.safeParse(message.getFlag(scope,"formRequest"));
  if (!data.success || !pair(message,user.id,game.user.id) || data.data.epoch!==writerEpoch()) return;
  seen.add(message);
  const {action,nonce,epoch}=data.data,key=`${epoch}:${user.id}:${nonce}`;
  if (claimed.has(key)) return;
  claimed.add(key);
  const original=JSON.stringify(message.getFlag(scope,"formRequest"));
  const verify=()=>{
    verifyFormEpoch(epoch);
    if (game.messages.get(message.id)!==message || message.author!==user ||
        !pair(message,user.id,game.user.id) || message.blind || !message.isContentVisible ||
        game.users.get(user.id)!==user || !user.active || user.isGM ||
        JSON.stringify(message.getFlag(scope,"formRequest"))!==original) throw new LabError("Conflict");
  };
  const result=await adjudicate(action,user,nonce,verify);
  verify();
  const sent=await foundry.documents.ChatMessage.create({whisper:[game.user.id,user.id],
    flags:{[scope]:{formResult:{nonce,epoch,outcome:result}}},
    content:say("召唤与变形回执","Summons and forms response")});
  if (!sent) throw new LabError("Uncertain");
  retire(message,sent);
}
async function adjudicate(action:Request|StatusRequest,user:LabUser,nonce:string,verify:()=>void):Promise<Outcome> {
  let writing=false;
  try {
    if (action.kind==="status") {
      const result=await inspectSummon(action,user,verify);
      return result?{state:"status",...result}:unknown;
    }
    const apply=(source?:()=>void)=>execute(action,user,()=>{verify();source?.();},nonce,()=>{writing=true;});
    return {state:"applied",...await (action.kind==="release"?withLiveFormSource(user,action.entry,apply):apply())};
  } catch (error) {
    if (action.kind==="status" || writing || !(error instanceof LabError) || error.code==="Duplicate") {
      report(error);
      return unknown;
    }
    return {state:"rejected",...(user.isGM && error instanceof FormSceneConflict && {multiple:true})};
  }
}
async function send(action:Request|StatusRequest,nonce:string):Promise<Outcome> {
  const at=writerEpoch();
  if (designated()) return adjudicate(action,game.user,nonce,()=>verifyFormEpoch(at));
  const gm=writer();
  if (game.user.isGM) throw new LabError("Blocked");
  let timeout:ReturnType<typeof setTimeout>;
  const result=new Promise<Outcome>(resolve=>{
    waiting.set(nonce,{epoch:at,gm,status:action.kind==="status",resolve});
    timeout=setTimeout(()=>resolve(unknown),30000);
  });
  try {
    void foundry.documents.ChatMessage.create({whisper:[game.user.id,gm.id],
      content:action.kind==="status"?say("召唤进度查询","Summon progress check"):say("召唤与变形申请","Summons and forms request"),
      flags:{[scope]:{formRequest:{nonce,epoch:at,action}}}})
      .then(sent=>{if (!sent) waiting.get(nonce)?.resolve(unknown);},()=>waiting.get(nonce)?.resolve(unknown));
    return await result;
  } catch {return unknown;}
  finally {clearTimeout(timeout!);waiting.delete(nonce);}
}
async function submit(action:Request,onRejected?:()=>void) {
  const nonce=foundry.utils.randomID(),key=statusKey(action.actor);
  const check:StatusRequest|undefined=action.kind==="finish"?{kind:"status",actor:action.actor,key:{batch:action.batch}}:
    action.kind==="release" && action.cell?{kind:"status",actor:action.actor,
    key:action.next?{batch:action.next.id}:{request:nonce}}:undefined;
  if (check) {
    if (pendingSummon(action.actor)) {
      formRequestNotice(submitting.has(key)?"pending":"unknown");
      return;
    }
    submitting.add(key);
    rememberPending(action.actor,check);
  }
  if (!designated()) formRequestNotice("pending");
  let value:Outcome;
  try {value=await send(action,nonce);}
  catch (error) {
    if (check) rememberPending(action.actor);
    throw error;
  } finally {if (check) submitting.delete(key);}
  if (check && value.state!=="unknown") rememberPending(action.actor);
  if (value.state==="applied") return value;
  if (value.state==="rejected") {
    formRequestNotice("rejected",value.multiple?game.scenes.get(action.scene)?.name:undefined);
    onRejected?.();
  } else {
    if (check) game.actors.get(action.actor)?.render(false);
    formRequestNotice("unknown");
  }
}
function placementNotice(reply:Reply,reason?:"empty"|"unavailable") {
  const code=reply.code??batchCode(reply.id), remaining=reply.count-reply.placed;
  const prefix=reason==="empty"?say("没有可用落点。","No legal placement squares found."):
    reason==="unavailable"?say("当前画布不可用。","Placement canvas unavailable."):"";
  ui.notifications.info([prefix,say(`批次 ${code}：已落 ${reply.placed}/${reply.count}。`,
    `Batch ${code}: ${reply.placed}/${reply.count} placed.`),remaining?say(
    `落放已结束：保留已召唤单位，余下 ${remaining} 个放弃，不退还施法消耗。`,
    `Placement ended: placed units stay, ${remaining} unplaced forfeited; the cast is not refunded.`):""].filter(Boolean).join(" "));
}
function origin(a:Actor) {
  const scene=game.scenes.active,candidates=[...scene?.tokens??[]].filter(t=>eligibleOrigin(a,t));
  const selected=candidates.filter(t=>t.object?.controlled);
  if (scene && candidates.length>1 && selected.length!==1 && a.isOwner && !a.system.secret)
    throw new FormSceneConflict(scene);
  if (!a.isOwner || a.system.secret || candidates.length!==1 && selected.length!==1) throw new LabError("Manual");
  return selected[0]??candidates[0];
}
export async function workbench(a:Actor,only?:string,from?:LabToken) {
  if (!enabled()) throw new LabError("Blocked");
  if (pendingSummon(a.id)) {
    formRequestNotice(submitting.has(statusKey(a.id))?"pending":"unknown");
    return;
  }
  let t:LabToken;
  try {t=from??origin(a);} catch (error) {
    if (!(error instanceof FormSceneConflict)) throw error;
    formRequestNotice("rejected",game.scenes.active?.name);
    return;
  }
  const location=position(t);
  if (!eligibleOrigin(a,t) || !a.isOwner) throw new LabError("Blocked");
  const {rows,verify}=await sourceSnapshot(game.user),p=abilities(a,game.user);
  if (only) p.casts=p.casts.filter(c=>c.id===only);
  if (!p.casts.length) throw new LabError("NoSlots");
  const choice=await chooseCreature({...createMenu(p,rows),watch:(close,signal)=>{
    watchCandidates(close,signal);
    changes.addEventListener("policy",close,{signal});
    changes.addEventListener(a.uuid,close,{signal});
  }});
  if (!choice) return;
  verify();
  const row=rows.find(r=>r.id===choice.entry),cast=p.casts.find(c=>c.id===choice.cast);
  if (!row || !cast || row.reason || cast.reason) throw new LabError("Blocked");
  const base={...choice,actor:a.id,scene:t.parent.id,origin:t.id,key:fingerprint(row.c,cast,p),position:location};
  const summon=summoning(cast),feet=range(cast.cl),width=Math.ceil(squares(row.c.size));
  const anchor=!summon && expandsAnchor(t,width);
  const minimize=(summon || anchor) && a.sheet.rendered && !a.sheet.minimized;
  if (minimize) await a.sheet.minimize();
  try {
    const validate=()=>{
      verify();
      if (!eligibleOrigin(a,t) || t.parent.tokens.get(t.id)!==t || !a.isOwner || position(t)!==location)
        throw new LabError("Conflict");
    };
    validate();
    if (!summon) {
      const selected=anchor?await pickFormAnchor(t,width,say("选择变形占格（保留原格）","Choose a form footprint containing the original square")):undefined;
      if (selected && selected.state!=="chosen") {
        if (selected.state==="empty") ui.notifications.warn(say("没有可用的变形占格；未施法。","No legal form footprint; no cast applied."));
        if (selected.state==="unavailable") ui.notifications.warn(say("当前画布不可用；未施法。","Placement canvas unavailable; no cast applied."));
        return;
      }
      validate();
      if (await submit({...base,kind:"release",...(selected && {anchor:selected.cell})})) {
        rememberChoice(choice.entry);
        if (selected?.direction) ui.notifications.info(say(`已自动向${selected.direction}扩展占格。`,
          `Footprint automatically expanded ${selected.direction}.`));
      }
      return;
    }
    let placed:Reply|undefined;
    const finish=async(reason?:"empty"|"unavailable")=>{
      if (!placed) {
        const text=reason==="empty"?say("没有可用落点。","No legal placement squares found."):
          reason==="unavailable"?say("当前画布不可用。","Placement canvas unavailable."):"";
        ui.notifications.info([text,say("未确认首个落点，未消耗法术或动作。","No first square confirmed; no spell or action spent.")].filter(Boolean).join(" "));
        return;
      }
      const reply=await submit({kind:"finish",actor:a.id,scene:base.scene,origin:t.id,batch:placed.id,placed:placed.placed});
      if (reply) placementNotice(reply,reason);
    };
    for (;;) {
      try { validate(); }
      catch (error) { if (!placed) throw error; await finish("unavailable"); return; }
      const stage=placed?say(`批次 ${placed.code??batchCode(placed.id)} · 第 ${placed.placed+1}/${placed.count} 只；结束时放弃余量。`,
        `Batch ${placed.code??batchCode(placed.id)} · unit ${placed.placed+1}/${placed.count}; finishing forfeits unplaced units.`):
        say("确认首个落点前取消不消耗法术或动作。","Cancel before the first square to spend no spell or action.");
      const stop:{reason?:"empty"|"unavailable"}={};
      const cell=await pickCell(t,feet,width,p=>legal(t,width,feet,p),`${row.c.name} · ${feet} ft · ${stage}`,{
        cancel:placed?say("结束落放","Finish placement"):say("取消（未消耗）","Cancel (no cost)"),
        stopped:reason=>{stop.reason=reason;}
      });
      if (!cell) {await finish(stop.reason);return;}
      try { validate(); }
      catch (error) { if (!placed) throw error; await finish("unavailable"); return; }
      let rejected=false;
      const reply=await submit({...base,kind:"release",cell,...(placed && {next:{id:placed.id,index:placed.placed}})},
        ()=>{rejected=true;});
      if (!reply) {
        if (rejected && placed) await finish();
        return;
      }
      if (!placed) rememberChoice(choice.entry);
      placed=reply;
      if (placed.placed>=placed.count) {placementNotice(placed);return;}
    }
  } finally {
    if (minimize && a.sheet.rendered && a.sheet.minimized) await a.sheet.maximize();
  }
}
async function alignment(a:Actor) {
  requireDirector();
  const old=a.getFlag(scope,"alignment");
  const answer=await input(say("召唤阵营","Summoner alignment"),`<select name="alignment">${alignments.map(k=>
    `<option value="${k}" ${old===k?"selected":""}>${k.toUpperCase()}</option>`).join("")}</select>`);
  if (!answer) return;
  const key=alignments.find(v=>v===answer.alignment);
  await turnWrite(async()=>{
    requireDirector();
    if (!key || game.actors.get(a.id)!==a || old!==a.getFlag(scope,"alignment") ||
      !await a.setFlag(scope,"alignment",key) || a.getFlag(scope,"alignment")!==key) throw new LabError("Conflict");
  });
}
const summonPanels=new Map<Actor,HTMLElement>();
function renderSummons(a:Actor,panel:HTMLElement) {
  const groups=summonRows(a), signature=JSON.stringify([...groups].map(([id,row])=>[id,row.code,row.origin.id,row.dismiss,
    row.units.map(({token,code,rounds,total})=>[token.id,token.name,code,rounds,total])]));
  if (panel.dataset.formsSummons===signature) return;
  panel.dataset.formsSummons=signature;
  panel.replaceChildren();
  panel.hidden=!groups.size;
  const doc=panel.ownerDocument;
  const line=(parent:HTMLElement,tag:string,text:string)=>{
    const node=doc.createElement(tag);node.textContent=text;parent.append(node);
  };
  if (groups.size) line(panel,"p",say("只显示当前可见的自有召唤物。棋子按 Foundry 所有权操作；原申请人或指定 GM 可请求整批遣返，由指定 GM 执行。定位只移动视角。",
    "Only currently visible summons you own are listed. Foundry ownership governs token control. The requester or designated GM may request dismissal; the designated GM applies it. Locate only pans the view."));
  for (const [batch,row] of groups) {
    const group=doc.createElement("section");
    panel.append(group);
    line(group,"h4",say(`召唤批次 ${row.code}`,`Summon batch ${row.code}`));
    const units=doc.createElement("ul");group.append(units);
    for (const {token,code,rounds,total} of row.units) {
      const item=doc.createElement("li");units.append(item);
      const name=token.name?.endsWith(` · ${code}`)?token.name:`${token.name} · ${code}`;
      const duration=rounds===undefined?(total===undefined?say("旧批次：轮数未记录","Legacy batch: rounds not recorded"):
        say(`初始 ${total} 轮`,`${total} initial rounds`)):rounds===0?say("本轮到期","Expires this round"):
        say(`剩余约 ${rounds}/${total} 轮`,`~${rounds}/${total} rounds left`);
      line(item,"span",`${name} · ${duration} `);
      button(item,"locateSummon",async()=>{
        const fresh=summonRows(a).get(batch)?.units.find(v=>v.token===token);
        if (!fresh || !await locateSummon(token)) ui.notifications.warn(say("当前画布无法定位该单位。","This unit cannot be located on the current canvas."));
      },true);
      item.lastElementChild!.textContent=say("定位","Locate");
    }
    if (!row.dismiss) continue;
    button(group,"dismissBatch",async()=>{
      const current=summonRows(a).get(batch);
      if (!current?.dismiss || !eligibleOrigin(a,current.origin)) throw new LabError("Blocked");
      if (await confirm(say("整批遣返","Dismiss batch"),say(`遣返批次 ${current.code} 的所有单位？不退还施法消耗。`,
        `Dismiss all units in batch ${current.code}? The cast is not refunded.`)))
        return submit({kind:"dismiss",actor:a.id,origin:current.origin.id,scene:current.origin.parent.id,batch});
    },true);
    group.lastElementChild!.textContent=say(`整批遣返 · ${row.code}`,`Dismiss batch · ${row.code}`);
  }
}
function controls(a:Actor,bar:HTMLElement) {
  if (a.type!=="character" || !a.isOwner || a.isToken || a.system.secret || game.user.isGM && !designated() ||
      bar.querySelector("[data-reborn=workbench]")) return;
  function add(key:string,title:string,run:()=>Promise<unknown>) {
    button(bar,key,run,true);bar.lastElementChild!.textContent=title;
  }
  const check=!submitting.has(statusKey(a.id)) && pendingSummon(a.id);
  if (check) {
    const clear=()=>{
      if (pendingSummon(a.id)===check) rememberPending(a.id);
      a.render(false);
    };
    add("checkSummon",say("查原召唤批次","Check original summon batch"),async()=>{
      formRequestNotice("pending");
      const result=await send(check,foundry.utils.randomID());
      if (result.state!=="status") {
        formRequestNotice("unknown");
        return;
      }
      formRequestNotice(result);
      clear();
    });
    add("clearSummonNotice",say("GM 已查账","GM has checked the ledger"),async()=>{
      if (await confirm(say("清除查账提醒","Clear ledger reminder"),
        say("仅在 GM 核对原申请后清除。此操作不改变批次，也不会再次发出申请。",
          "Clear only after the GM verifies the original request. This does not change the batch or reissue the request."))) clear();
    });
  }
  if (enabled()) {
    add("workbench",say("召唤与变形","Summons & forms"),()=>workbench(a));
    const note=bar.ownerDocument.createElement("p");
    note.textContent=say("场上自有棋子可选点并申请；只有指定 GM 写入。未确认首个落点可无消耗取消。",
      "Choose for your token and request placement; only the designated GM writes. Cancel before the first square at no cost.");
    bar.append(note);
    if (designated()) add("formAlignment",`${say("召唤阵营","Alignment")} · ${String(a.getFlag(scope,"alignment")??"—").toUpperCase()}`,()=>alignment(a));
  }
  const form=a.system.activePolymorph;
  if (form?.mechanics && !form.mechanics.meld && !fitsForm(a.system._source.loadout,form.mechanics)) {
    const note=bar.ownerDocument.createElement("strong");
    note.textContent=say("攻击方案过多或编号冲突，天生攻击暂不可用。请由 GM 恢复原形并整理方案。",
      "Too many or conflicting profiles. Natural attacks unavailable until the GM restores the form and edits the loadout.");
    bar.append(note);
  }
  if (form?.mechanics && (designated() || form.issuer===game.user.id)) {
    const b=form.source.split(":").at(-1)!;
    const text=[form.name,...form.mechanics.senses,...form.mechanics.attacks.map(v=>v.name),
      form.mechanics.meld?say("武器与护甲融合","Arms and armor melded"):""].filter(Boolean).join(" · ");
    add("restoreShape",`${say("恢复原形","Restore form")} · ${text}`,()=>{
      const scene=game.scenes.active;
      if (scene && [...scene.tokens].filter(t=>t.actorLink && t.actor===a && (game.user.isGM || viewToken(t))).length>1) {
        formRequestNotice("rejected",scene.name);
        return Promise.resolve();
      }
      const t=origin(a);
      return submit({kind:"dismiss",actor:a.id,origin:t.id,scene:t.parent.id,batch:b});
    });
  }
  const summons=bar.ownerDocument.createElement("section");
  bar.append(summons);
  summonPanels.set(a,summons);
  renderSummons(a,summons);
}
export function initWorkbench() {
  initExpiry();
  Hooks.on("ready",retireInterrupted);
  for (const name of ["createSetting","updateSetting","deleteSetting"] as const)
    Hooks.on(name,s=>{
      if ([`${scope}.governance`,`${scope}.formsSummons`,`${scope}.labGM`].includes(s.key)) changes.dispatchEvent(new Event("policy"));
    });
  Hooks.on("updateActor",a=>changes.dispatchEvent(new Event(a.uuid)));
  for (const name of ["createItem","updateItem","deleteItem"] as const)
    Hooks.on(name,item=>{if (item.parent) changes.dispatchEvent(new Event(item.parent.uuid));});
  Hooks.on("createChatMessage",(m,_,sender)=>void receive(m,sender).catch(report));
  Hooks.on("renderCreatureSheet",({actor},html)=>{
    const root=html.querySelector<HTMLElement>(".reborn-card");
    if (root) controls(actor,root.querySelector<HTMLElement>("[data-dashboard-overview]")??root);
  });
  const refresh=()=>{
    for (const [a,panel] of summonPanels) {
      if (!panel.isConnected) summonPanels.delete(a);
      else renderSummons(a,panel);
    }
  };
  Hooks.on("createToken",refresh);
  Hooks.on("deleteToken",refresh);
  Hooks.on("sightRefresh",refresh);
  for (const event of ["updateCombat","deleteCombat","updateWorldTime","canvasReady"] as const)
    Hooks.on(event,refresh);
  Hooks.on("updateToken",refresh);
}
