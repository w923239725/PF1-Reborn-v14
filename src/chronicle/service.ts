import { scope, writerEpoch } from "../lab/authority";
import { LabError } from "../lab/settlement";
import { digest } from "../lab/stamp";
import { opsRecord } from "../economy/ledger";
import { chronicleSettings } from "../preferences";
import { z } from "zod";
import { channels, row, type Channel, type Draft, type Options, type Row } from "./model";
import { append, authorize, erase, guardWriter, readAll, readReview, writeReview } from "./store";

const keys={
  chronicle:"chronicle",battle:"chronicleBattle",travel:"chronicleTravel",time:"chronicleTime",loot:"chronicleLoot",
  trade:"chronicleTrade",craft:"chronicleCraft",gm:"chronicleGM",ic:"chronicleIC"
} as const;
export function options():Options {
  authorize();
  const get=(k:keyof Options)=>game.settings.get(scope,keys[k])===true;
  return {chronicle:get("chronicle"),battle:get("battle"),travel:get("travel"),time:get("time"),
    loot:get("loot"),trade:get("trade"),craft:get("craft"),gm:get("gm"),ic:get("ic")};
}

// Never borrow the combat or economy lock. A failed entry must not poison later work.
let tail=Promise.resolve();
const owner={gm:z.string().min(1),epoch:z.string().min(1)};
const correction=z.strictObject({...owner,ref:z.string().min(1)});
const batch=z.strictObject({...owner,id:z.string().min(1),rows:z.array(row).min(1)});
const correctionRecord=z.strictObject({version:z.literal(1),withdrawn:z.array(correction)});
const reviewRecord=z.strictObject({version:z.literal(1),pending:z.array(batch),withdrawn:z.array(correction)});
type Correction=z.infer<typeof correction>;
type Batch=z.infer<typeof batch>;
const retries=new WeakMap<typeof game.packs,Map<string,Correction>>();
const unstaged=new WeakMap<typeof game.packs,Map<string,Batch>>();
const origin=()=>({gm:game.user.id,epoch:writerEpoch()});

function serial<T>(operation:(guard:()=>void)=>Promise<T>) {
  let guard:()=>void;
  try {guard=guardWriter();} catch (error) {return Promise.reject(error);}
  const task=tail.then(()=>{guard();return operation(guard);});
  tail=task.then(()=>{},()=>{});
  return task;
}
async function reviewState(guard:()=>void) {
  guard();
  const raw=await readReview();
  guard();
  const value=raw===null?reviewRecord.parse({version:1,pending:[],withdrawn:[]}):reviewRecord.parse(JSON.parse(raw));
  if (new Set(value.pending.flatMap(b=>b.rows.map(r=>r.id))).size!==value.pending.reduce((n,b)=>n+b.rows.length,0) ||
      value.pending.some(b=>b.id!==b.rows[0].id)) throw new LabError("Conflict");
  return {raw,value};
}
async function corrections(guard:()=>void) {
  guard();
  const raw=await opsRecord("corrections");
  guard();
  return raw===null?[]:correctionRecord.parse(JSON.parse(raw)).withdrawn;
}
async function persistCorrection(marker:Correction,guard:()=>void) {
  try {
    const list=await corrections(guard);
    if (list.some(m=>m.ref===marker.ref)) return;
    const data=JSON.stringify({version:1,withdrawn:[...list,marker]});
    guard();
    if (await opsRecord("corrections",data)!==data) throw new LabError("Uncertain");
    guard();
  } catch {
    guard();
    const state=await reviewState(guard);
    if (!state.value.withdrawn.some(m=>m.ref===marker.ref))
      await writeReview(JSON.stringify({...state.value,withdrawn:[...state.value.withdrawn,marker]}),state.raw,guard);
    failed();
  }
}
async function reconcile(guard:()=>void) {
  const local=retries.get(game.packs);
  for (const [ref,marker] of local??[]) {
    await persistCorrection(marker,guard);
    local!.delete(ref);
  }
}
async function snapshot(guard:()=>void) {
  await reconcile(guard);
  const state=await reviewState(guard);
  const primary=await corrections(guard);
  const withdrawn=new Map([...primary,...state.value.withdrawn].map(m=>[m.ref,m]));
  const rows=await readAll();
  guard();
  if (new Set(rows.map(r=>r.id)).size!==rows.length) throw new LabError("Conflict");
  if ([...(retries.get(game.packs)?.keys()??[])].some(ref=>!withdrawn.has(ref))) throw new LabError("Pending");
  return {state,withdrawn,rows};
}
function visible(rows:Row[],pending:Batch[],withdrawn:Map<string,Correction>) {
  const ids=new Set(pending.flatMap(b=>b.rows.map(r=>r.id)));
  return rows.filter(r=>!ids.has(r.id) && (!r.ref || !withdrawn.has(r.ref)));
}
export function load() {
  return serial(async guard=>{
    const {state,withdrawn,rows}=await snapshot(guard);
    const stale=rows.filter(r=>r.ref && withdrawn.has(r.ref));
    if (stale.length) {
      try {await erase({rows:stale,revision:digest(rows)},guard);} catch {guard();failed();}
    }
    if ([...(retries.get(game.packs)?.keys()??[])].some(ref=>!withdrawn.has(ref))) throw new LabError("Pending");
    return visible(rows,state.value.pending,withdrawn);
  });
}
export function remove(rows:readonly Row[],revision:string) {
  const selected=structuredClone(rows);
  return serial(async guard=>{
    const live=await snapshot(guard);
    const allowed=visible(live.rows,live.state.value.pending,live.withdrawn);
    const ids=new Set(allowed.map(r=>r.id));
    if (digest(allowed)!==revision || selected.some(r=>!ids.has(r.id))) throw new LabError("Conflict");
    await erase({rows:selected,revision:digest(live.rows)},guard);
  });
}
export function saveOptions(value:Options) {
  const next={...value};
  return serial(async guard=>{
    const current=options();
    const order:(keyof Options)[]=next.chronicle?[...channels,"chronicle"]:["chronicle",...channels];
    if (order.some(k=>typeof next[k]!=="boolean")) throw new LabError("Invalid");
    for (const k of order) {
      if (current[k]===next[k]) continue;
      guard();
      await game.settings.set(scope,keys[k],next[k]);
      guard();
      if (options()[k]!==next[k]) throw new LabError("Uncertain");
    }
    sync();
  });
}
export function plain(value:string) {
  return value.replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f\u202a-\u202e\u2066-\u2069]/g,"")
    .replace(/\r\n?/g,"\n").trim();
}
function stamp(d:Draft):Row {
  return {...d,id:foundry.utils.randomID(),time:game.time.worldTime,at:Date.now()};
}
function commitRows(rows:Row[]) {
  const entry=batch.parse({...origin(),id:rows[0].id,rows});
  const pack=game.packs;
  const local=unstaged.get(pack)??new Map<string,Batch>();
  local.set(entry.id,entry);
  unstaged.set(pack,local);
  return serial(async guard=>{
    const state=await reviewState(guard);
    const raw=JSON.stringify({...state.value,pending:[...state.value.pending,entry]});
    await writeReview(raw,state.raw,guard);
    local.delete(entry.id);
    const withdrawn=new Set([...await corrections(guard),...state.value.withdrawn,...(retries.get(pack)?.values()??[])]
      .map(m=>m.ref));
    const wanted=entry.rows.filter(r=>!r.ref || !withdrawn.has(r.ref));
    await append(wanted,guard);
    await writeReview(JSON.stringify(state.value),raw,guard);
  });
}
export function chronicleReview() {
  return serial(async guard=>{
    const {state,withdrawn,rows}=await snapshot(guard);
    const written=new Map(rows.map(r=>[r.id,r]));
    const pending=new Map([...(unstaged.get(game.packs)?.values()??[]),...state.value.pending].map(b=>[b.id,b]));
    return {
      pending:[...pending.values()].map(({id,gm,epoch,rows})=>({id,gm,epoch,durable:state.value.pending.some(b=>b.id===id),
        entries:rows.map(r=>({id:r.id,ref:r.ref,status:r.ref && withdrawn.has(r.ref)?"withdrawn":
          !written.has(r.id)?"unwritten":digest(written.get(r.id))===digest(r)?"written":"conflict"}))})),
      withdrawals:[...withdrawn.values()].filter(m=>rows.some(r=>r.ref===m.ref))
    };
  });
}
export function finishChronicleBatch(id:string) {
  return serial(async guard=>{
    const {state,withdrawn,rows}=await snapshot(guard);
    const local=unstaged.get(game.packs);
    const pending=state.value.pending.find(b=>b.id===id)??local?.get(id);
    if (!pending) throw new LabError("Conflict");
    const raw=state.value.pending.includes(pending)?state.raw!:JSON.stringify({...state.value,pending:[...state.value.pending,pending]});
    if (raw!==state.raw) await writeReview(raw,state.raw,guard);
    local?.delete(id);
    const existing=new Map(rows.map(r=>[r.id,r]));
    const missing=pending.rows.filter(r=>{
      if (r.ref && withdrawn.has(r.ref)) return false;
      const saved=existing.get(r.id);
      if (saved && digest(saved)!==digest(r)) throw new LabError("Conflict");
      return !saved;
    });
    await append(missing,guard);
    await writeReview(JSON.stringify({...state.value,pending:state.value.pending.filter(b=>b.id!==id)}),raw,guard);
  });
}
export async function insert(kind:"chapter"|"note",text:string,secret:boolean) {
  authorize();
  const value=plain(text);
  if (!value || typeof secret!=="boolean" || !["chapter","note"].includes(kind)) throw new LabError("Invalid");
  await commitRows([stamp({kind,text:value,secret})]);
}
let active:Options|undefined;
export const recording=()=>!!active;
function failed() {
  console.warn("PF1 Reborn | Chronicle write unavailable");
  ui.notifications.warn(game.i18n.lang==="cn"?"编年史记录未确认，请核对。":"Chronicle update unconfirmed. Check the timeline.");
}
export function sync() {
  active=undefined;
  if (!game.ready || !game.user?.isGM || game.settings.get(scope,"labGM")!==game.user.id || !game.socket.connected) return;
  if (retries.get(game.packs)?.size) void serial(reconcile).catch(failed);
  if (game.settings.get(scope,"chronicle")!==true) return;
  try {active=options();} catch {failed();}
}
export function registerChronicleSettings() {
  for (const [key,initial] of Object.entries(chronicleSettings)) {
    const setting=key as keyof typeof chronicleSettings;
    game.settings.register(scope,setting,{name:`Reborn.Economy.${key}`,scope:"world",config:setting==="chronicle",
      type:Boolean,default:initial,onChange:sync});
  }
  Hooks.on("ready",()=>{
    const socket=game.socket as typeof game.socket & {on?(event:string,listener:()=>void):void};
    socket.on?.("connect",sync);
    socket.on?.("disconnect",sync);
    sync();
  });
  Hooks.on("updateUser",sync);
  Hooks.on("userConnected",sync);
  for (const event of ["createSetting","updateSetting","deleteSetting"] as const)
    Hooks.on(event,s=>{if (s.key===`${scope}.labGM`) sync();});
}
export function capture(kind:Channel,source:()=>Draft[]) {
  if (!active?.[kind]) return;
  try {
    authorize();
    const rows=source().map(stamp);
    if (rows.length) void commitRows(rows).catch(failed);
  } catch {failed();}
}
export function forget(ref:string) {
  try {
    if (!game.ready || !game.user?.isGM || game.settings.get(scope,"labGM")!==game.user.id) return;
    // Stopping new capture must not resurrect earlier entries on a later undo.
    if (!active && !game.packs?.get?.("world.rebornchronicle") && !unstaged.get(game.packs)?.size) return;
    const pending=retries.get(game.packs)??new Map<string,Correction>();
    pending.set(ref,correction.parse({...origin(),ref}));
    retries.set(game.packs,pending);
    void serial(async guard=>{
      await reconcile(guard);
      await erase(ref,guard);
    }).catch(failed);
  } catch {failed();}
}
