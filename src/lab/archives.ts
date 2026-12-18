import { z } from "zod";
import { chronicleReview } from "../chronicle/service";
import { cardRecords, combatPrivate, ledger, opsRecord, pruneCombatPrivate, type Entry } from "../economy/ledger";
import { requireDirector, report, scope, writerEpoch } from "./authority";
import type { Combat, Event } from "./battle-state";
import { cardRecordKeys, progress, readRecord, terminalRecord, type CardEvent } from "./card-record";
import { closeCardDraft, pendingCards } from "./cards";
import { privateReceiptSnapshot, projectedLog, receiptEvent } from "./private-events";
import { LabError } from "./settlement";
import { digest } from "./stamp";
import { turnWrite } from "./turn";

const limit=20;
const id=z.string().regex(/^[A-Za-z0-9]{16}$/);
const phase=z.enum(["applying","done","undoing","undone","manual"]);
const terminalPhase=z.enum(["done","undone","manual"]);
const reportSchema=z.strictObject({
  combatId:id,gm:z.string().min(1),epoch:z.string().min(1),at:z.int().nonnegative(),resources:z.array(z.string()),
  events:z.array(z.strictObject({id,gm:z.string().min(1),round:z.int(),kind:z.string(),phase,summary:z.string()}))
});
const sealSchema=z.strictObject({
  combatId:id,receiptDigest:z.string().regex(/^[a-f0-9]{64}$/),
  finalPhases:z.array(z.tuple([id,terminalPhase])).optional()
});
const schema=z.strictObject({version:z.literal(1),reports:z.array(reportSchema).max(limit),seals:z.array(sealSchema)});
type ArchiveState=z.infer<typeof schema>;
type FinalPhase=z.infer<typeof terminalPhase>;
type Receipt=Awaited<ReturnType<typeof privateReceiptSnapshot>>[number];
const unresolved=(state:Event["phase"])=>state==="applying" || state==="undoing";
const say=(zh:string,en:string)=>/^(cn|zh)([-_]|$)/i.test(game.i18n.lang)?zh:en;

function guardWriter() {
  requireDirector();
  const epoch=writerEpoch();
  return ()=>{
    requireDirector();
    if (writerEpoch()!==epoch) throw new LabError("Conflict");
    return epoch;
  };
}
async function archiveRecord(guard:()=>string) {
  guard();
  const raw=await opsRecord("archives");
  guard();
  const state=schema.parse(raw===null?{version:1,reports:[],seals:[]}:JSON.parse(raw));
  if ([state.reports,state.seals].some(rows=>new Set(rows.map(r=>r.combatId)).size!==rows.length) ||
      state.seals.some(s=>s.finalPhases && new Set(s.finalPhases.map(([id])=>id)).size!==s.finalPhases.length))
    throw new LabError("Conflict");
  return {raw,state};
}
function matchEvents(c:Combat,receipts:Receipt[]) {
  const byId=new Map(receipts.map(r=>[r.id,r]));
  const log=projectedLog(c);
  if (new Set(log.map(e=>e.id)).size!==log.length) throw new LabError("Conflict");
  const events=log.map(e=>{
    if (!e.private) return e;
    const r=byId.get(e.id);
    if (!r) throw new LabError("Unavailable");
    byId.delete(e.id);
    const stored=receiptEvent(r);
    if (stored.gm && e.gm && stored.gm!==e.gm) throw new LabError("Conflict");
    return {...stored,phase:e.phase};
  });
  if (byId.size || events.some(e=>unresolved(phase.parse(e.phase)))) throw new LabError("Pending");
  return events;
}
function verifiedSeal(combatId:string,receipts:Receipt[],state:ArchiveState) {
  return receipts.length?state.seals.find(s=>s.combatId===combatId && s.receiptDigest===digest(receipts)):undefined;
}
function reportPhases(report:z.infer<typeof reportSchema>|undefined) {
  const phases=new Map<string,FinalPhase>();
  for (const e of report?.events??[]) {
    const phase=terminalPhase.safeParse(e.phase);
    if (phase.success) phases.set(e.id,phase.data);
  }
  return phases;
}
function recordedPhases(combatId:string,state:ArchiveState,seal:ReturnType<typeof verifiedSeal>) {
  const phases=reportPhases(seal?state.reports.find(r=>r.combatId===combatId):undefined);
  for (const [id,phase] of seal?.finalPhases??[]) phases.set(id,phase);
  return phases;
}
function cardEvents(combatId:string,receipts:Receipt[],state:ArchiveState,c=liveCombat(combatId)):CardEvent[] {
  const seal=c?undefined:verifiedSeal(combatId,receipts,state);
  const phases=c?new Map(projectedLog(c).map(e=>[e.id,e.phase])):recordedPhases(combatId,state,seal);
  return receipts.flatMap(r=>{
    const event=receiptEvent(r);
    if (!event.card) return [];
    // A private reservation alone is not evidence that Combat.update succeeded.
    const phase=phases.get(r.id)??(seal?"unknown":"applying");
    return [{...event,phase}];
  });
}
function draftStatus(combatId:string,id:string,raw:string,log:CardEvent[],epoch:string,canClose:boolean) {
  const r=readRecord(raw);
  if (!r) throw new LabError("Uncertain");
  if (r.state!=="review") return;
  const related=log.filter(e=>e.card?.id===id);
  const audit=progress(r,related);
  if (!audit.remaining.length && !audit.unresolved && !audit.unknown) return;
  return {id,gm:r.gm,epoch:r.epoch,written:audit.written,remaining:audit.remaining.length,uncertain:audit.uncertain,
    closeToken:canClose?digest([epoch,combatId,id,raw,related]):undefined};
}
const canCloseDraft=(log:CardEvent[],c:Combat|undefined)=>
  !log.some(e=>e.phase!=="unknown" && unresolved(e.phase)) && !(c && projectedLog(c).some(e=>unresolved(e.phase)));
async function checkCards(combatId:string,guard:()=>string,log:CardEvent[],c=liveCombat(combatId)) {
  guard();
  const count=await pendingCards(combatId);
  guard();
  if (!Number.isSafeInteger(count) || count<0) throw new LabError("Uncertain");
  // A frozen review draft may no longer be actionable, but still needs a GM disposition.
  const records=await cardRecords(combatId);
  const epoch=guard(),canClose=canCloseDraft(log,c);
  const drafts=Object.entries(records).flatMap(([id,raw])=>{
    const status=draftStatus(combatId,id,raw,log,epoch,canClose);
    return status?[status]:[];
  });
  return {open:Math.max(count,drafts.length),drafts};
}

export async function closeArchiveDraft(combatId:string,messageId:string,token:string) {
  const guard=guardWriter();
  id.parse(combatId);
  id.parse(messageId);
  await turnWrite(async()=>{
    const {state}=await archiveRecord(guard);
    const raw=(await cardRecords(combatId))[messageId];
    const receipts=forCombat(await privateReceiptSnapshot(),combatId);
    const epoch=guard(),c=liveCombat(combatId);
    const log=cardEvents(combatId,receipts,state,c);
    if (!canCloseDraft(log,c)) throw new LabError("Pending");
    if (!raw) throw new LabError("Conflict");
    const record=readRecord(raw);
    const latest=record && draftStatus(combatId,messageId,raw,log,epoch,true)?.closeToken;
    if (!record || !latest || latest!==token) throw new LabError("Conflict");
    await closeCardDraft(combatId,messageId,record,"discarded",c);
    guard();
    const message=game.messages.get(messageId);
    if (message?.isContentVisible) void ui.chat.updateMessage(message).catch(report);
  });
}
async function noOpenCards(combatId:string,guard:()=>string) {
  const {state}=await archiveRecord(guard);
  const receipts=forCombat(await privateReceiptSnapshot(),combatId);
  const log=cardEvents(combatId,receipts,state);
  if ((await checkCards(combatId,guard,log)).open) throw new LabError("Pending");
  guard();
  return log;
}
const liveCombat=(combatId:string)=>[...game.combats].find(c=>c.id===combatId) ??
  (game.combat?.id===combatId?game.combat:undefined);
function cleanupGuard(combatId:string) {
  const c=liveCombat(combatId);
  // Even an inactive combat may still reference receipts or be running on another scene.
  if (c && (c.started || projectedLog(c).some(e=>e.private || unresolved(e.phase)))) throw new LabError("Blocked");
}
const forCombat=(receipts:Receipt[],combatId:string)=>receipts.filter(r=>r.combatId===combatId);

// Called inside the combat writer, before invoking Foundry's native end confirmation.
export async function saveBattleArchive(c:Combat,resources:()=>string[],expectedEpoch=writerEpoch()) {
  const authority=guardWriter();
  const guard=()=>{
    const epoch=authority();
    if (epoch!==expectedEpoch || c!==game.combat || !c.started) throw new LabError("StaleTurn");
    return epoch;
  };
  await noOpenCards(c.id,guard);
  const {raw,state}=await archiveRecord(guard);
  const all=await privateReceiptSnapshot();
  guard();
  const receipts=forCombat(all,c.id);
  const encounter=()=>matchEvents(c,receipts).map(e=>({
    id:e.id,gm:e.gm??"?",round:e.clock.round,kind:e.kind,phase:e.phase,summary:e.summary??""
  }));
  const next=reportSchema.parse({combatId:c.id,gm:game.user.id,epoch:guard(),at:Date.now(),resources:resources(),events:encounter()});
  const unchanged=()=>digest([encounter(),resources()])===digest([next.events,next.resources]);
  const liveReceiptIds=new Set(all.map(r=>r.combatId));
  const reports=[next,...state.reports.filter(r=>r.combatId!==c.id)].slice(0,limit);
  const phasesFor=(rows:Receipt[],report:z.infer<typeof reportSchema>)=>{
    const phases=reportPhases(report);
    return rows.flatMap(({id}):[string,FinalPhase][]=>{
      const phase=phases.get(id);
      return phase?[[id,phase]]:[];
    });
  };
  const seals=state.seals.filter(s=>s.combatId!==c.id && liveReceiptIds.has(s.combatId)).map(s=>{
    if (s.finalPhases) return s;
    const report=state.reports.find(r=>r.combatId===s.combatId);
    if (!report) return s;
    const rows=forCombat(all,s.combatId);
    return s.receiptDigest===digest(rows)?{...s,finalPhases:phasesFor(rows,report)}:s;
  });
  if (receipts.length) seals.push({combatId:c.id,receiptDigest:digest(receipts),finalPhases:phasesFor(receipts,next)});
  await noOpenCards(c.id,guard);
  if ((await archiveRecord(guard)).raw!==raw) throw new LabError("Conflict");
  if (!unchanged()) throw new LabError("Conflict");
  const value=JSON.stringify({version:1,reports,seals});
  if (await opsRecord("archives",value)!==value) throw new LabError("Uncertain");
  guard();
  const savedReceipts=forCombat(await privateReceiptSnapshot(),c.id);
  await noOpenCards(c.id,guard);
  if (digest(savedReceipts)!==digest(receipts) || !unchanged()) throw new LabError("Conflict");
}

async function exportSnapshot(combatId:string,guard:()=>string) {
  id.parse(combatId);
  const {state}=await archiveRecord(guard);
  const receipts=forCombat(await privateReceiptSnapshot(),combatId);
  const epoch=guard();
  const report=state.reports.find(r=>r.combatId===combatId)??null;
  const seal=state.seals.find(s=>s.combatId===combatId);
  if (!report && !receipts.length) throw new LabError("Unavailable");
  const verified=!!verifiedSeal(combatId,receipts,state);
  const c=liveCombat(combatId);
  const phases=c?new Map(projectedLog(c).filter(e=>e.private).map(e=>[e.id,e.phase])):
    recordedPhases(combatId,state,verified?seal:undefined);
  const finalPhases=receipts.map(r=>phases.get(r.id)??"unknown");
  return {report,receipts,finalPhases,token:digest([epoch,combatId,report,receipts,seal,finalPhases]),verified};
}

export async function archiveExport(combatId:string) {
  const {report,receipts,finalPhases,token,verified}=await exportSnapshot(combatId,guardWriter());
  return {token,verified,file:JSON.stringify({
    version:1,private:true,combatId,report,verified,
    receipts:receipts.map((r,i)=>({id:r.id,finalPhase:finalPhases[i],event:receiptEvent(r)}))
  },null,2)};
}

export async function cleanArchive(combatId:string,exportToken:string) {
  const guard=guardWriter();
  await turnWrite(async()=>{
    id.parse(combatId);
    guard();
    cleanupGuard(combatId);
    await noOpenCards(combatId,guard);
    const snap=await exportSnapshot(combatId,guard);
    if (!snap.verified || snap.token!==exportToken) throw new LabError("Conflict");
    const latest=await exportSnapshot(combatId,guard);
    if (!latest.verified || latest.token!==exportToken) throw new LabError("Conflict");
    const log=await noOpenCards(combatId,guard);
    const records=await cardRecords(combatId);
    const finalized=new Map<string,{before:string;after:string}>();
    for (const [id,raw] of Object.entries(records)) {
      const record=readRecord(raw);
      if (!record) throw new LabError("Uncertain");
      if (record.state!=="review") continue;
      const audit=progress(record,log.filter(e=>e.card?.id===id));
      if (audit.remaining.length) throw new LabError("Pending");
      finalized.set(id,{before:raw,after:JSON.stringify(terminalRecord(record,audit))});
    }
    guard();
    cleanupGuard(combatId);
    await pruneCombatPrivate(combatId,finalized,latest.receipts);
    guard();
    if (forCombat(await privateReceiptSnapshot(),combatId).length) throw new LabError("Uncertain");
    guard();
  });
}

export async function archiveInventory() {
  const guard=guardWriter();
  const {state}=await archiveRecord(guard);
  const all=await privateReceiptSnapshot();
  guard();
  const ids=new Set([...state.reports.map(r=>r.combatId),...all.map(r=>r.combatId)]);
  const inventory=[];
  for (const combatId of ids) {
    const report=state.reports.find(r=>r.combatId===combatId);
    const receipts=forCombat(all,combatId);
    const seal=state.seals.find(s=>s.combatId===combatId);
    let blocked=false;
    try {cleanupGuard(combatId);} catch (error) {
      if (!(error instanceof LabError && error.code==="Blocked")) throw error;
      blocked=true;
    }
    if (!blocked) blocked=(await checkCards(combatId,guard,cardEvents(combatId,receipts,state))).open>0;
    inventory.push({combatId,report,receiptCount:receipts.length,verified:seal?.receiptDigest===digest(receipts),blocked});
  }
  return inventory;
}

export async function handoffCombat() {
  const guard=guardWriter();
  const {state}=await archiveRecord(guard);
  const all=await privateReceiptSnapshot();
  const store=await combatPrivate();
  const draftCombats=cardRecordKeys(store).flatMap(({combatId,messageId})=>
    readRecord(store[`card_${combatId}_${messageId}`])?.state==="review"?[combatId]:[]);
  guard();
  const combats:Combat[]=[...game.combats];
  if (game.combat && !combats.includes(game.combat)) combats.push(game.combat);
  const result=[];
  for (const combatId of new Set([...combats.map(c=>c.id),...all.map(r=>r.combatId),...draftCombats])) {
    const c=combats.find(c=>c.id===combatId);
    const flags=c?projectedLog(c):[];
    const receipts=forCombat(all,combatId);
    const seal=c?undefined:verifiedSeal(combatId,receipts,state);
    const recorded=recordedPhases(combatId,state,seal);
    const privateRows=new Map(receipts.map(r=>[r.id,r]));
    const rows=[...new Set([...flags.map(e=>e.id),...privateRows.keys()])].map(id=>{
      const projection=flags.find(e=>e.id===id);
      const raw=privateRows.get(id);
      const e=raw?receiptEvent(raw):projection?.private?undefined:projection;
      const health=e?.changes?.map(change=>{
        const actor=c?.turns.find(t=>t.id===change.id)?.actor;
        const mark=actor?.uuid===change.uuid?actor?.getFlag(scope,`m1Writes.${id}`):undefined;
        return {id:change.id,status:!actor || actor.uuid!==change.uuid?"unknown":
          mark==="done"?"written":mark==="undone"?"reversed":mark==null?"unwritten":"unknown"};
      })??[];
      return {id,gm:e?.gm??projection?.gm,phase:projection?.phase??recorded.get(id)??(seal?"unknown":undefined),
        projection:projection?"written":seal?"archived":c?"unwritten":"unknown",
        privateReceipt:raw?"written":projection?.private?"unwritten":"n/a",health,
        other:!!(e?.magic || e?.trap || e?.formBatch || e?.cost || e?.technique || e?.order || e?.uses?.length)};
    });
    const cards=await checkCards(combatId,guard,cardEvents(combatId,receipts,state));
    result.push({combatId,active:c?.started===true,...cards,rows});
  }
  return result;
}

export function economicStepState(row:Pick<Entry,"phase"|"cursor"|"rollbackLimit"|"uncertainStep">,index:number) {
  const reversing=row.phase==="undoing";
  if (index===row.uncertainStep || index===(reversing?row.cursor-1:row.cursor)) return "unknown";
  if (index<row.cursor) return "written";
  return reversing && (row.rollbackLimit===undefined || index<row.rollbackLimit)?"reversed":"unwritten";
}

let openWindow:{check:()=>boolean;close:()=>void}|undefined;
let installed=false;

async function showArchives() {
  const authorize=guardWriter();
  if (openWindow) return;
  const life=new AbortController();
  let root:HTMLElement|undefined;
  let dialog:foundry.applications.api.DialogV2|undefined;
  const close=()=>{
    if (life.signal.aborted) return;
    life.abort();
    root?.replaceChildren();
    if (openWindow===handle) openWindow=undefined;
    void dialog?.close({animate:false}).catch(report);
  };
  const check=()=>{
    if (life.signal.aborted) return false;
    try {authorize();return true;} catch {close();return false;}
  };
  const handle={check,close};
  openWindow=handle;
  try {
    dialog=new foundry.applications.api.DialogV2({
      window:{title:say("战报与 GM 交接","Archives & GM handoff"),resizable:true},
      position:{width:Math.min(800,Math.floor(window.innerWidth*.94))},
      content:"<section data-reborn-archive-ops></section>",modal:false,
      buttons:[{action:"close",label:say("关闭","Close"),type:"button"}]
    });
    dialog.addEventListener("close",()=>{
      life.abort();
      root?.replaceChildren();
      if (openWindow===handle) openWindow=undefined;
    },{once:true,signal:life.signal});
    await dialog.render({force:true});
    if (!check()) {await dialog.close({animate:false});return;}
    root=dialog.element.querySelector<HTMLElement>("[data-reborn-archive-ops]")??undefined;
    if (!root) throw new LabError("Unavailable");
    mount(root,life.signal,check,authorize);
  } catch (error) {close();throw error;}
}

function mount(root:HTMLElement,signal:AbortSignal,check:()=>boolean,authorize:()=>string) {
  const doc=root.ownerDocument;
  const el=<K extends keyof HTMLElementTagNameMap>(tag:K,text="")=>{
    const node=doc.createElement(tag);
    node.textContent=text;
    return node;
  };
  const fields=el("fieldset");
  const status=el("p");
  status.setAttribute("role","status");
  const inventory=el("section");
  inventory.dataset.archiveInventory="";
  const inspection=el("section");
  inspection.dataset.archiveHandoff="";
  const tokens=new Map<string,string>();
  const buttons=(label:string,action:string,run:()=>Promise<void>)=>{
    const b=el("button",label);
    b.type="button";
    b.dataset.archiveAction=action;
    b.addEventListener("click",()=>void work(run),{signal});
    return b;
  };
  const text=(node:HTMLElement,lines:string[])=>{
    const list=el("ul");
    for (const line of lines) list.append(el("li",line));
    node.append(lines.length?list:el("p",say("无记录。","No entries.")));
  };
  const heading=say("交接顺序","Handoff procedure");
  root.append(el("h3",heading),el("p",say(
    `指定 GM：${game.user.name || game.user.id}（${game.user.id}）。仅一名指定正式 GM、一个写入窗口；不要在另一标签页或设备同时裁决。`,
    `Designated GM: ${game.user.name || game.user.id} (${game.user.id}). Use one designated full GM and one writing window. Do not adjudicate from another tab or device.`
  )),el("p",say(
    "原 GM 停止接单并刷新检查，记录已写、未写及存疑项，关闭旧窗口后再改指定 GM。新 GM 单窗口打开并刷新，不要照抄重放旧请求；归属仍是原 GM 的条目先人工核对。",
    "The outgoing GM stops accepting requests, refreshes the inspection and notes written, unwritten, and uncertain steps. Close the old working window before changing the designated GM. The incoming GM refreshes in one window and checks original ownership; never replay an old request."
  )),el("small",`${say("写入代际","Writer epoch")}: ${authorize()}`),fields,status);
  fields.append(buttons(say("刷新战报与交接检查","Refresh archives and handoff"),"refresh",refresh),inventory,inspection);

  async function work(run:()=>Promise<void>) {
    if (!check() || fields.disabled) return;
    fields.disabled=true;
    status.textContent="";
    try {await run();}
    catch (error) {
      if (check()) {
        status.textContent=say("操作未获确认；请刷新核对，不要直接重试写入。","Operation unconfirmed. Refresh and verify before attempting another write.");
        report(error);
      }
    } finally {fields.disabled=false;}
  }
  async function refresh() {
    inventory.replaceChildren(el("h3",say("最近 20 场战报与私有收据","Last 20 reports and private receipts")));
    inspection.replaceChildren(el("h3",say("交接检查与待审处置","Handoff and pending review")));
    try {
      const entries=await archiveInventory();
      if (!check()) return;
      if (!entries.length) inventory.append(el("p",say("暂无战报或收据。","No reports or receipts.")));
      for (const row of entries) {
        const group=el("fieldset");
        const id=row.combatId;
        group.append(el("legend",id),el("p",`${row.report?
          `${new Date(row.report.at).toLocaleString()} · GM ${row.report.gm} · ${row.report.events.length} ${say("项裁决","resolutions")}`:
          say("无保留战报","No retained report")} · ${row.receiptCount} ${say("条私有收据","private receipts")}`));
        if (row.blocked || row.receiptCount && !row.verified) group.append(el("p",say(
          "战斗仍在使用收据，或缺少匹配的已核对战报；禁止清理。",
          "Combat still uses these receipts, or no verified matching report exists. Cleanup is blocked."
        )));
        const clean=buttons(say("确认备份已保存并清理收据…","Confirm saved backup and clean receipts…"),"clean",async()=>{
          const token=tokens.get(id);
          if (!token) throw new LabError("Conflict");
          const confirmed=await foundry.applications.api.DialogV2.confirm({
            window:{title:say("清理私有战斗收据","Clean private combat receipts")},
            content:`<p>${say("仅删除本场已归档的事件收据，不删除战报、待批草案、未鉴定真值或经济凭据。确认私有 JSON 已保存？",
              "Only archived event receipts for this combat are deleted. Reports, drafts, unidentified item truth and economic receipts are retained. Is the private JSON saved?")}</p>`,
            rejectClose:false
          });
          if (!confirmed || !check()) return;
          await cleanArchive(id,token);
          if (!check()) return;
          tokens.delete(id);
          await refresh();
          if (check()) status.textContent=say("收据清理已核实。","Receipt cleanup verified.");
        });
        const canClean=row.verified && !row.blocked && row.receiptCount>0;
        clean.disabled=!canClean || !tokens.has(id);
        group.append(buttons(say("下载 GM 私有 JSON","Download private GM JSON"),"export",async()=>{
          const bundle=await archiveExport(id);
          if (!check()) return;
          const url=URL.createObjectURL(new Blob([bundle.file],{type:"application/json;charset=utf-8"}));
          try {
            const link=el("a");
            link.href=url;
            link.download=`reborn-private-combat-${id}.json`;
            link.click();
          } finally {window.setTimeout(()=>URL.revokeObjectURL(url),30_000);}
          if (bundle.verified) tokens.set(id,bundle.token);
          clean.disabled=!canClean || !bundle.verified;
          status.textContent=say("已请求下载；请打开文件确认保存，再清理。","Download requested. Open the saved file to verify it before cleanup.");
        }),clean);
        inventory.append(group);
      }
    } catch (error) {unavailable(inventory,error);}
    if (!check()) return;
    const inspect=async(title:string,collect:(part:HTMLElement)=>Promise<string[]>)=>{
      const part=el("section");
      part.append(el("h4",title));
      inspection.append(part);
      try {
        const lines=await collect(part);
        if (check()) text(part,lines);
      } catch (error) {unavailable(part,error);}
    };
    const labels:Record<string,string>={
      written:say("已写","written"),unwritten:say("未写","unwritten"),unknown:say("未核实","unverified"),
      archived:say("已归档","archived"),
      reversed:say("已撤回","reversed"),conflict:say("冲突","conflict"),withdrawn:say("已隐藏撤回","withdrawn")
    };
    const state=(value:string)=>labels[value]??value;
    await inspect(say("战斗收据与目标写入标记","Battle receipts and target write markers"),async part=>{
      const battles=await handoffCombat();
      if (check()) for (const battle of battles) for (const draft of battle.drafts) {
        const token=draft.closeToken;
        if (!token) continue;
        part.append(buttons(`${say("结案待审卡","Close review draft")} ${draft.id} · ${battle.combatId}`,"close-draft",async()=>{
          const confirmed=await foundry.applications.api.DialogV2.confirm({
            window:{title:say("确认结案待审卡","Confirm closing review draft")},
            content:`<p>${say("仅关闭此待审卡，不应用任何剩余项目，也不更改战斗记录。原骰和裁决保留供查账。",
              "Close this review draft without applying any remaining results or changing the encounter. Original dice and rulings remain for audit.")}</p>`,
            rejectClose:false
          });
          if (!confirmed || !check()) return;
          await closeArchiveDraft(battle.combatId,draft.id,token);
          if (check()) await refresh();
        }));
      }
      return battles.flatMap(c=>[`${c.combatId} · ${c.active?say("进行中","in progress"):say("未运行","not running")} · ${c.open} ${say("张未结卡","open cards")}`,
        ...c.drafts.map(d=>`${say("待处置卡","Pending card")} ${d.id} · GM ${d.gm} · ${d.epoch??"?"} · ${
          d.written} ${say("已生效","applied")} / ${d.remaining} ${say("未应用","remaining")} / ${d.uncertain} ${say("待核对","uncertain")}`),
        ...c.rows.map(r=>`${r.id} · GM ${r.gm??"?"} · ${r.phase??"?"} · ${say("战斗文档","combat document")}: ${state(r.projection)} · `+
          `${say("私有收据","private receipt")}: ${state(r.privateReceipt)} · ${r.health.map(h=>`${h.id}: ${state(h.status)}`).join(", ")}`+
          (r.other?` · ${say("其他变更须人工核对","other writes require manual inspection")}`:""))]);
    });
    if (!check()) return;
    await inspect(say("未完成经济流水（游标不是下一步落盘证明）","Interrupted economic ledger (cursor does not prove the next step)"),async()=>{
      const rows=await ledger();
      return rows.filter(r=>r.phase==="applying" || r.phase==="undoing").map(r=>{
        return `${r.id} · GM ${r.gm} · ${r.phase} · ${r.steps.map((s,i)=>
          `#${i+1} ${s.kind}/${s.actor}: ${state(economicStepState(r,i))}`).join(", ")}`;
      });
    });
    if (!check()) return;
    await inspect(say("编年史待核对（在编年史面板解决）","Chronicle pending review (resolve in Chronicle)"),async()=>{
      const review=await chronicleReview();
      return [...review.pending.flatMap(b=>b.entries.map(r=>`${r.id} · GM ${b.gm} · ${b.epoch} · ${state(r.status)}${
        b.durable?"":` · ${say("仅本窗口","this window only")}`}`)),
        ...review.withdrawals.map(r=>`${r.ref} · GM ${r.gm} · ${r.epoch} · ${state("withdrawn")}`)];
    });
  }
  function unavailable(node:HTMLElement,error:unknown) {
    if (check()) {
      node.append(el("p",say("读取失败；该部分状态未知，不代表没有记录。","Read failed. This section is unknown, not empty.")));
      report(error);
    }
  }
  void work(refresh);
}

export function initArchives():void {
  if (installed) return;
  installed=true;
  Hooks.on("renderJournalDirectory",(_,html)=>{
    const existing=html.querySelector("[data-reborn-archives]");
    try {requireDirector();} catch {existing?.remove();return;}
    if (existing) return;
    const b=html.ownerDocument.createElement("button");
    b.type="button";
    b.dataset.rebornArchives="";
    b.textContent=say("战报与 GM 交接","Archives & GM handoff");
    b.addEventListener("click",()=>void showArchives().catch(report));
    (html.querySelector(".directory-header")??html).append(b);
  });
  const refresh=()=>{
    openWindow?.check();
    if (game.ready) ui.journal?.render();
  };
  for (const hook of ["createSetting","updateSetting","deleteSetting"] as const)
    Hooks.on(hook,s=>{if (s.key===`${scope}.labGM`) refresh();});
  Hooks.on("updateUser",refresh);
  Hooks.on("userConnected",refresh);
  Hooks.on("ready",()=>{
    const socket=game.socket as typeof game.socket & {on?(event:string,listener:()=>void):void};
    socket.on?.("disconnect",()=>{openWindow?.close();refresh();});
    socket.on?.("connect",refresh);
    refresh();
  });
}
