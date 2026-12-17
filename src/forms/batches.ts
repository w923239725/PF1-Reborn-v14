import { z } from "zod";
import { type Actor, designated } from "../character/actor";
import { changeForm, formProjection, preflightRestore, recoverForm, restoreDetached, type FormBackup } from "../core/forms";
import { ensureSettled, formRecord } from "../economy/ledger";
import { report, requireDirector, scope } from "../lab/authority";
import { events, pending, undoCandidate, type Combat } from "../lab/battle-state";
import { reached } from "../lab/clock";
import { afterPrivateRefresh, readyForPrivate } from "../lab/private-events";
import { LabError } from "../lab/settlement";
import { turnWrite } from "../lab/turn";
import { slotKey, spendSlot } from "../spells/books";
import { classes } from "../spells/schema";

export const id=z.string().regex(/^[a-zA-Z0-9]{16}$/);
export const wildKey="crb-wild-shape";
const batch=z.strictObject({
  id,scene:id,origin:id,actor:id,user:id,phase:z.enum(["building","committing","active","clearing","reversing","released","refunded"]),
  placing:id.optional(),
  code:z.string().regex(/^[A-Za-z0-9]{6,16}$/).optional(),closed:z.literal(true).optional(),
  request:id.optional(),
  combat:id.optional(),anchor:id.optional(),round:z.int().optional(),turn:z.int().optional(),time:z.number(),
  debit:z.strictObject({id,book:z.enum(classes),level:z.int().min(1).max(9),spell:z.string()}).optional(),
  wild:z.strictObject({day:z.number().nullable(),before:z.int().nonnegative(),existed:z.boolean()}).optional(),
  template:id.optional(),tokens:z.array(id).max(6),count:z.int().min(1).max(6),signature:z.string()
}).refine(b=>(!b.debit || b.debit.id===b.id) && (!b.template || b.debit) && b.tokens.length<=b.count);
export type Batch=z.infer<typeof batch>;
const log=z.array(batch).max(128).refine(list=>new Set(list.map(b=>b.id)).size===list.length);
// Player ownership alone never authorizes writes to an unlinked actor.
// Bind the exception to the exact GM-recorded documents, not just copied flags.
const issued=new WeakMap<LabToken,{template:Actor;batch:string;gm:string}>();
export function trust(b:Batch) {
  requireDirector();
  if (!b.template || b.phase!=="active") return;
  const template=game.actors.get(b.template),scene=game.scenes.get(b.scene);
  if (!template || !scene || template.getFlag(scope,"summonBatchId")!==b.id) return;
  for (const key of b.tokens) {
    const t=scene.tokens.get(key);
    if (t && ownedToken(b,t)) issued.set(t,{template,batch:b.id,gm:game.user.id});
  }
}
export function issuedSummon(t:LabToken) {
  const receipt=issued.get(t);
  return !!receipt && designated() && receipt.gm===game.user.id && t.parent.tokens.get(t.id)===t &&
    !t.actorLink && t.actor?.type==="npc" && t.baseActor===receipt.template &&
    t.actorId===receipt.template.id && game.actors.get(t.actorId)===receipt.template &&
    t.getFlag(scope,"summonBatchId")===receipt.batch && receipt.template.getFlag(scope,"summonBatchId")===receipt.batch;
}
async function readRows():Promise<Batch[]> {
  const data=await formRecord();
  return data?log.parse(JSON.parse(data)):[];
}
export async function batches():Promise<Batch[]> {
  const rows=await readRows();
  for (const b of rows) trust(b);
  return rows;
}
export async function save(rows:Batch[]) {
  requireDirector();
  await formRecord(rows.length?JSON.stringify(log.parse(rows)):null);
  for (const b of rows) trust(b);
}
export async function summonProgress(actor:string,user:LabUser,key:{batch:string}|{request:string},verify:()=>void) {
  requireDirector();
  // formRecord can repair legacy assistant permissions. A status request must never trigger that repair.
  const pack=game.packs.get("world.rebornledger");
  if (!pack) return;
  if (pack.ownership?.ASSISTANT!=="NONE") throw new LabError("Unavailable");
  const rows=await readRows();
  verify();
  const a=game.actors.get(actor);
  if (!a || a.system.secret || a.prototypeToken.hidden || game.users.get(user.id)!==user ||
      !user.active || !a.testUserPermission(user,"OWNER")) throw new LabError("Blocked");
  const b=rows.find(b=>b.actor===actor && b.user===user.id && ("batch" in key?b.id===key.batch:b.request===key.request));
  const scene=b && game.scenes.get(b.scene);
  if (!b?.template || !scene || b.phase!=="active" || (!user.isGM && !scene.testUserPermission(user,"OBSERVER"))) return;
  if (!b.tokens.every(k=>{
    const t=scene.tokens.get(k);
    return t && ownedToken(b,t) && !t.hidden && !t.actor?.system.secret && t.actor?.testUserPermission(user,"OWNER");
  })) return;
  return {count:b.count,placed:b.tokens.length,...(b.closed && {closed:b.closed})};
}
export async function moveFormBatch(actor:string,form:FormBackup,from:LabToken,to:{scene:string;token:string},checkOnly=false) {
  requireDirector();
  const key=form.form.source.split(":").at(-1)!;
  if (!form.form.mechanics && !id.safeParse(key).success) return;
  const rows=await batches(),b=rows.find(b=>b.id===key && b.actor===actor);
  if (!b || b.phase!=="active" || b.template || b.placing || b.round!==undefined ||
      !(b.scene===from.parent.id && b.origin===from.id || b.scene===to.scene && b.origin===to.token))
    throw new LabError("Conflict");
  if (checkOnly && (b.scene!==from.parent.id || b.origin!==from.id)) throw new LabError("Conflict");
  if (checkOnly || b.scene===to.scene && b.origin===to.token) return;
  // The absolute deadline, debit and original combat/event identity are unchanged.
  b.scene=to.scene;
  b.origin=to.token;
  await save(rows);
}
export function expired(b:Batch) {
  if (b.round===undefined) return game.time.worldTime>=b.time;
  const c=[...game.combats].find(v=>v.id===b.combat);
  if (!c?.started) return true;
  return reached(c,{round:b.round,anchor:b.anchor,turn:b.turn??0});
}
function canResume(b:Batch) {
  const expiredOwner=b.round!==undefined && expired(b)?b.combat:undefined;
  return !b.placing && ![...game.combats].some(c=>(!expiredOwner || c.id!==expiredOwner) &&
    c.turns.some(p=>b.template
      ? (p.token?.parent.id??p.sceneId)===b.scene && b.tokens.includes(p.token?.id??p.tokenId??"")
      : (p.actor?.id??p.actorId)===b.actor && (p.token?.parent.id??p.sceneId??c.scene?.id??b.scene)===b.scene));
}
// A combat ID records where the cast was made, not how its duration is measured.
function canSettle(b:Batch) {
  return !!game.scenes.get(b.scene) && canResume(b);
}
export async function timedBatches(to:number,from:number,selection:{summons:boolean;effects:boolean}) {
  const role=game.user.role??game.data?.users.find(u=>u._id===game.user.id)?.role;
  if (role==null || role!==CONST.USER_ROLES.GAMEMASTER) return {ready:[],blocked:0};
  const due=(await batches()).filter(b=>b.phase==="active" && b.round===undefined && (b.template?selection.summons:selection.effects)
    && b.time>from && b.time<=to);
  const ready=due.filter(canSettle);
  // A planned jump must be preflighted as a whole. A native tick has already
  // advanced and must isolate a disputed batch from other due sources.
  if (from===-Infinity && ready.length) {
    await ensureSettled();
    for (const b of ready) if (b.template) removals(b);
  }
  return {ready,blocked:due.length-ready.length};
}
export async function settleBatches(expected:Batch[]) {
  if (!expected.length) return;
  const rows=await batches();
  for (const prior of expected) {
    const b=rows.find(r=>r.id===prior.id);
    if (!b) continue;
    if (b.round!==undefined || b.phase!=="active" || !expired(b) || !canSettle(b) ||
        JSON.stringify(b)!==JSON.stringify(prior)) throw new LabError("Conflict");
    await clearBatch(rows,b,false,"clock");
  }
}
export async function charge(a:Actor,b:Batch,reverse:boolean) {
  requireDirector();
  if (game.actors.get(b.actor)!==a) throw new LabError("Conflict");
  if (b.debit) {
    const key=slotKey(b.debit.book,b.debit.level);
    const row=a.system.spellSlots[key];
    // Rest can already have released the exact reservation. Never refund a different cast.
    if (reverse && !row?.spent.some(v=>v.id===b.id)) return;
    const {spent}=spendSlot(row,b.debit,reverse);
    if (!await a.update({[`system.spellSlots.${key}.spent`]:spent}) ||
        JSON.stringify(a.system.spellSlots[key]?.spent)!==JSON.stringify(spent)) throw new LabError("Uncertain");
  } else if (b.wild) {
    const {day,before,existed}=b.wild;
    const pool=a.system.extensions.pools[wildKey];
    if (reverse && (a.system.lastRest!==day || pool?.spent===before)) return;
    if (!pool || day!==a.system.lastRest || pool.spent!==before+Number(reverse) ||
        !reverse && pool.spent>=pool.max) throw new LabError("Conflict");
    const spent=before+Number(!reverse);
    const path=`system.extensions.pools`;
    const patch=existed?{[`${path}.${wildKey}.spent`]:spent}:reverse?{[`${path}.-=${wildKey}`]:null}:
      {[`${path}.${wildKey}`]:{spent,max:0,refresh:"rest"}};
    if (!await a.update(patch) || a.system.extensions.pools[wildKey]?.spent!==spent) throw new LabError("Uncertain");
  }
}
export function ownedToken(b:Batch,t:LabToken) {
  return t.parent.id===b.scene && b.tokens.includes(t.id) && t.actorId===b.template && !t.actorLink &&
    t.getFlag(scope,"summonBatchId")===b.id;
}
function restoreBatchProjection(b:Batch) {
  const a=game.actors.get(b.actor);
  if (!a || a.system.activePolymorph?.source.split(":").at(-1)!==b.id) return;
  const t=formProjection(a)??(!a.getFlag(scope,"formBackup")?game.scenes.get(b.scene)?.tokens.get(b.origin):undefined);
  return t?.actor===a && t.actorLink?t:undefined;
}
// The next cell is reserved before creation, but is not a trusted member until acknowledged.
export async function cancelPlacement(rows:Batch[],b:Batch) {
  const key=b.placing;
  if (!key) return;
  requireDirector();
  const scene=game.scenes.get(b.scene),t=scene?.tokens.get(key);
  if (scene && t) {
    if (!ownedToken({...b,tokens:[key]},t) || b.tokens.includes(key)) throw new LabError("Conflict");
    await scene.deleteEmbeddedDocuments("Token",[key]);
    if (scene.tokens.get(key)) throw new LabError("Uncertain");
  }
  delete b.placing;
  await save(rows);
}
function currentEvent(b:Batch) {
  const combat=b.combat && [...game.combats].find(c=>c.id===b.combat);
  if (!combat || !combat.started) return;
  const event=undoCandidate(combat);
  return event?.id===b.id && event.formBatch?event:undefined;
}
function reversing(c:Combat,b:Batch) {
  const event=undoCandidate(c);
  return c.id===b.combat && event?.id===b.id && event.formBatch && event.phase==="undoing";
}
function removals(b:Batch) {
  const scene=game.scenes.get(b.scene);
  const tokens=b.tokens.flatMap(key=>scene?.tokens.get(key)??[]);
  const template=b.template && game.actors.get(b.template);
  if (tokens.some(t=>!ownedToken(b,t)) || template && (template.type!=="npc" || template.getFlag(scope,"summonBatchId")!==b.id ||
    [...game.scenes].some(s=>[...s.tokens].some(t=>t.actorId===b.template && !ownedToken(b,t)))) ||
    [...game.combats].some(c=>pending(c) && !reversing(c,b) && c.turns.some(p=>p.token && tokens.includes(p.token)))) throw new LabError("Conflict");
  return {scene,tokens,template};
}
export async function clearBatch(rows:Batch[],b:Batch,undo=false,mode:"clock"|"background"|"dismiss"="dismiss") {
  requireDirector();
  await ensureSettled();
  const clock=mode==="clock";
  const dismiss=mode==="dismiss" && !undo && b.phase==="active";
  const protectCombat=!undo && (b.phase==="clearing" || b.phase==="active" && b.round!==undefined && expired(b));
  if (protectCombat && !canResume(b)) {
    if (dismiss) throw new LabError("Conflict");
    return;
  }
  if (clock && (!canSettle(b) || !expired(b))) throw new LabError("Conflict");
  if (b.placing) await cancelPlacement(rows,b);
  if (b.phase==="refunded") return;
  const released=b.phase==="released";
  const reverse=undo || b.phase==="building" || b.phase==="reversing";
  if (b.template && !released) removals(b);
  if (!b.template && !released) {
    const t=restoreBatchProjection(b);
    if (t && !t.getFlag(scope,"formPending")) preflightRestore(t,reverse?b:undefined);
  }
  b.phase=reverse?"reversing":"clearing";
  await save(rows);
  const a=game.actors.get(b.actor);
  const protectedNow=protectCombat && !canResume(b);
  if (protectedNow && !dismiss) return;
  if (protectedNow || clock && (!canSettle(b) || !expired(b))) {
    b.phase="active";
    await save(rows);
    throw new LabError("Conflict");
  }
  if (b.template && !released) {
    const {scene,tokens}=removals(b);
    if (scene && tokens.length) {
      requireDirector();
      for (const t of tokens) issued.delete(t);
      await scene.deleteEmbeddedDocuments("Token",tokens.map(t=>t.id));
      if (tokens.some(t=>scene.tokens.get(t.id))) throw new LabError("Uncertain");
    }
    const {template}=removals(b);
    if (template) {
      requireDirector();
      await template.delete();
      if (game.actors.get(template.id)) throw new LabError("Uncertain");
    }
  } else if (!released && a) {
    const t=formProjection(a)??(!a.getFlag(scope,"formBackup")?game.scenes.get(b.scene)?.tokens.get(b.origin):undefined);
    if (t?.actor===a && t.getFlag(scope,"formPending")) await recoverForm(t);
    if (a.system.activePolymorph?.source.split(":").at(-1)===b.id) {
      if (t?.actor===a && t.actorLink) await changeForm(t,null,reverse?b:undefined);
      else await restoreDetached(a,reverse?b:undefined);
      if (a.system.activePolymorph) throw new LabError("Uncertain");
    }
  }
  if (!a && reverse && currentEvent(b)) throw new LabError("Conflict");
  if (a && reverse) await charge(a,b,true);
  // Keep the resource receipt across voluntary reversion, and across a failed final combat write.
  if (currentEvent(b)) {
    b.phase=reverse?"refunded":"released";
    b.tokens=[];
    delete b.template;
    await save(rows);
    return;
  }
  const rest=rows.filter(r=>r.id!==b.id);
  await save(rest);
  rows.splice(rows.indexOf(b),1);
}
export async function reverseBatch(event:string,combat:string) {
  const rows=await batches(),b=rows.find(row=>row.id===event && row.combat===combat);
  if (!b) throw new LabError("Conflict");
  await clearBatch(rows,b,true);
}
export function initExpiry() {
  let timer:ReturnType<typeof setTimeout>,tries=0;
  const resume=()=>queue();
  const run=async()=>{
    let rows:Batch[];
    try {rows=await batches();}
    catch (error) {
      // A concurrent private journal write can delay this read. Never retry a partially executed cleanup.
      if (error instanceof LabError && error.code==="Pending" && ++tries<8) return queue(true);
      throw error;
    }
    for (const b of [...rows]) {
      const combat=b.combat && [...game.combats].find(c=>c.id===b.combat);
      // A public projection cannot establish whether a private form committed.
      if (combat && !readyForPrivate(combat)) {
        afterPrivateRefresh(resume);
        continue;
      }
      if (b.phase==="released" || b.phase==="refunded") {
        if (!currentEvent(b)) {
          rows.splice(rows.indexOf(b),1);
          await save(rows);
        }
        continue;
      }
      if (b.placing) {
        try {await cancelPlacement(rows,b);} catch (error) {report(error);continue;}
      }
      if ((b.phase==="building" || b.phase==="committing") && combat) {
        const record=events(combat).find(e=>e.id===b.id && e.formBatch);
        if (record?.phase==="done") {
          b.phase="active";
          await save(rows);
        } else if (record && record.phase!=="undone") continue;
        else b.phase="building";
      }
      const scene=game.scenes.get(b.scene);
      if (b.phase==="active" && (b.round===undefined || !expired(b)) && game.actors.get(b.actor) && scene?.tokens.get(b.origin)?.actorId===b.actor &&
          (b.template?b.tokens.some(key=>scene?.tokens.get(key)):scene?.tokens.get(b.origin)?.actorId===b.actor)) continue;
      try {await clearBatch(rows,b,false,"background");} catch (error) {report(error);}
    }
  };
  function queue(retry=false) {
    if (!game.ready || !designated() || game.user.role!==CONST.USER_ROLES.GAMEMASTER) return;
    if (!retry) tries=0;
    clearTimeout(timer);
    timer=setTimeout(()=>void turnWrite(run).catch(error=>{
      if (error instanceof LabError && error.code==="Conflict" && ++tries<8) queue(true);
      else report(error);
    }),80*2**tries);
  }
  for (const event of ["ready","deleteToken","deleteActor","deleteScene","updateWorldTime","updateCombat","deleteCombat","updateUser"] as const)
    Hooks.on(event,()=>queue());
  Hooks.on("updateSetting",s=>{if (s.key===`${scope}.labGM`) queue();});
}
