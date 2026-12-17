import { z } from "zod";
import { designated, type Actor } from "../character/actor";
import { squares } from "../core/forms";
import { watchContentPacks } from "../governance/registry";
import { report, requireDirector, scope, writer } from "../lab/authority";
import { LabError } from "../lab/settlement";
import { turnWrite } from "../lab/turn";
import { button, input } from "../spells/display";
import { abilities, createMenu, eligibleOrigin, enabled, fingerprint, say, sources, summoning } from "./catalog";
import { alignments } from "./contract";
import { id, initExpiry } from "./batches";
import { execute, legal, position, range, request, type Reply, type Request } from "./execute";
import { chooseCreature, rememberChoice } from "./panel";
import { pickCell } from "./placement";
import { fitsForm } from "./mechanics";

const response=z.strictObject({nonce:id,result:z.strictObject({id,count:z.int().min(0).max(6),placed:z.int().min(0).max(6)}).optional()});
const envelope=z.strictObject({nonce:id,action:request});
const waiting=new Map<string,(value?:Reply)=>void>();
const seen=new WeakSet<LabMessage>();
const changes=new EventTarget();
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
      const parsed=envelope.safeParse(raw);
      if (parsed.success) requests.set(`${m.author.id}:${parsed.data.nonce}`,m);
    } else if (m.author===game.user) {
      const raw=m.getFlag(scope,"formResult");
      if (!raw) continue;
      const parsed=response.safeParse(raw);
      if (!parsed.success) continue;
      const key=`${m.whisper.find(v=>v!==game.user.id)}:${parsed.data.nonce}`;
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
    if (reply.success && user===writer()) {
      seen.add(message);
      waiting.get(reply.data.nonce)?.(reply.data.result);
    }
    return;
  }
  if (!designated()) return;
  const data=envelope.safeParse(message.getFlag(scope,"formRequest"));
  if (!data.success) return;
  seen.add(message);
  const {action,nonce}=data.data;
  const original=JSON.stringify(message.getFlag(scope,"formRequest"));
  const verify=()=>{
    if (game.messages.get(message.id)!==message || message.author!==user ||
        !message.whisper.includes(game.user.id) || message.blind || !message.isContentVisible ||
        JSON.stringify(message.getFlag(scope,"formRequest"))!==original) throw new LabError("Conflict");
  };
  const result=await execute(action,user,verify).catch(report);
  requireDirector();
  const sent=await foundry.documents.ChatMessage.create({whisper:[game.user.id,user.id],
    flags:{[scope]:{formResult:{nonce,...(result && {result})}}},
    content:result?`${say("已处理","Resolved")} · ${result.placed}/${result.count}`:say("未执行，请核对资格与位置","Not applied; check eligibility and placement")});
  if (!sent) throw new LabError("Uncertain");
  retire(message,sent);
}
async function submit(action:Request) {
  if (designated()) return execute(action,game.user);
  const gm=writer(),nonce=foundry.utils.randomID();
  if (game.user.isGM) throw new LabError("Blocked");
  const result=new Promise<Reply|undefined>(resolve=>waiting.set(nonce,resolve));
  const timeout=setTimeout(()=>waiting.get(nonce)?.(),30000);
  try {
    if (!await foundry.documents.ChatMessage.create({whisper:[game.user.id,gm.id],
      content:say("召唤与变形申请","Summons and forms request"),flags:{[scope]:{formRequest:{nonce,action}}}}))
      throw new LabError("Uncertain");
    const value=await result;
    if (!value) throw new LabError("Blocked");
    return value;
  } finally {clearTimeout(timeout);waiting.delete(nonce);}
}
function origin(a:Actor) {
  const candidates=[...game.scenes.active?.tokens??[]].filter(t=>eligibleOrigin(a,t));
  const selected=candidates.filter(t=>t.object?.controlled);
  if (!a.isOwner || a.system.secret || candidates.length!==1 && selected.length!==1) throw new LabError("Manual");
  return selected[0]??candidates[0];
}
export async function workbench(a:Actor,only?:string,from?:LabToken) {
  if (!enabled()) throw new LabError("Blocked");
  const t=from??origin(a),location=position(t);
  if (!eligibleOrigin(a,t) || !a.isOwner) throw new LabError("Blocked");
  const rows=await sources(game.user),p=abilities(a,game.user);
  if (only) p.casts=p.casts.filter(c=>c.id===only);
  if (!p.casts.length) throw new LabError("NoSlots");
  const choice=await chooseCreature({...createMenu(p,rows),watch:(close,signal)=>{
    watchContentPacks(close,signal);
    changes.addEventListener("policy",close,{signal});
    changes.addEventListener(a.uuid,close,{signal});
  }});
  if (!choice) return;
  const row=rows.find(r=>r.id===choice.entry),cast=p.casts.find(c=>c.id===choice.cast);
  if (!row || !cast || row.reason || cast.reason) throw new LabError("Blocked");
  const base={...choice,actor:a.id,scene:t.parent.id,origin:t.id,key:fingerprint(row.c,cast,p),position:location};
  const feet=range(cast.cl),width=Math.ceil(squares(row.c.size));
  const minimize=summoning(cast) && a.sheet.rendered && !a.sheet.minimized;
  if (minimize) await a.sheet.minimize();
  try {
    let next:{id:string;index:number}|undefined,hint=`${row.c.name} · ${feet} ft`;
    do {
      const cell=summoning(cast)?await pickCell(t,feet,width,p=>legal(t,width,feet,p),hint):undefined;
      if (summoning(cast) && !cell) return;
      if (position(t)!==location) throw new LabError("Conflict");
      const reply=await submit({...base,kind:"release",...(cell && {cell}),...(next && {next})});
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
