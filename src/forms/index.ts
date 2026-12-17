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
import { pickCell } from "./placement";
import { fitsForm } from "./mechanics";

const counts={count:z.int().min(0).max(6),placed:z.int().min(0).max(6)};
const outcome=z.discriminatedUnion("state",[
  z.strictObject({state:z.literal("applied"),id,...counts}),
  z.strictObject({state:z.literal("rejected"),multiple:z.literal(true).optional()}),
  z.strictObject({state:z.literal("unknown")}),
  z.strictObject({state:z.literal("status"),...counts})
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
    return {state:"rejected",...(error instanceof FormSceneConflict && {multiple:true})};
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
async function submit(action:Request):Promise<Reply|undefined> {
  const nonce=foundry.utils.randomID(),key=statusKey(action.actor);
  const check:StatusRequest|undefined=action.kind==="release" && action.cell?{kind:"status",actor:action.actor,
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
  } else {
    if (check) game.actors.get(action.actor)?.render(false);
    formRequestNotice("unknown");
  }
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
  const feet=range(cast.cl),width=Math.ceil(squares(row.c.size));
  const minimize=summoning(cast) && a.sheet.rendered && !a.sheet.minimized;
  if (minimize) await a.sheet.minimize();
  try {
    let next:{id:string;index:number}|undefined,hint=`${row.c.name} · ${feet} ft`;
    do {
      verify();
      const cell=summoning(cast)?await pickCell(t,feet,width,p=>legal(t,width,feet,p),hint):undefined;
      if (summoning(cast) && !cell) return;
      verify();
      if (position(t)!==location) throw new LabError("Conflict");
      const reply=await submit({...base,kind:"release",...(cell && {cell}),...(next && {next})});
      if (!reply) return;
      if (!next) rememberChoice(choice.entry);
      if (!summoning(cast) || reply.placed>=reply.count) break;
      hint=`${row.c.name} · ${reply.placed+1}/${reply.count} · Esc ${say("结束落放","finish")}`;
      next={id:reply.id,index:reply.placed};
    } while (true);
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
      if (scene && [...scene.tokens].filter(t=>t.actorLink && t.actor===a).length>1) {
        formRequestNotice("rejected",scene.name);
        return Promise.resolve();
      }
      const t=origin(a);
      return submit({kind:"dismiss",actor:a.id,origin:t.id,scene:t.parent.id,batch:b});
    });
  }
  const batches=new Set<string>();
  for (const token of game.scenes.active?.tokens??[]) {
    const batch=token.getFlag(scope,"summonBatchId"),source=token.getFlag(scope,"summoner");
    if (token.hidden || typeof batch!=="string" || typeof source!=="string" || batches.has(batch) ||
        token.parent.tokens.get(source)?.actor!==a || !token.actor?.isOwner) continue;
    batches.add(batch);
    add("dismissBatch",`${say("整批遣返","Dismiss batch")} · ${token.name}`,()=>
      submit({kind:"dismiss",actor:a.id,origin:source,scene:token.parent.id,batch}));
  }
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
  for (const event of ["createToken","deleteToken"] as const) Hooks.on(event,(token:LabToken)=>{
    const source=token.getFlag(scope,"summoner");
    if (typeof source==="string") token.parent.tokens.get(source)?.actor?.render(false);
  });
}
