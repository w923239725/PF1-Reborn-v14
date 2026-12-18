import { designated } from "../character/actor";
import { commitInTurn, ledger, quantityStep, refundAmmoInTurn } from "../economy/ledger";
import { ammunition, remainingStock, weaponStock } from "../lab/ammunition";
import { report, requireDirector, scope, writerEpoch } from "../lab/authority";
import { events, pending, type Combat, type Event } from "../lab/battle-state";
import { cachedRecord, loadRecords } from "../lab/card-record";
import { afterPrivateRefresh, readyForPrivate } from "../lab/private-events";
import { LabError } from "../lab/settlement";
import { digest } from "../lab/stamp";
import { turnWrite } from "../lab/turn";
import { say } from "../ux/settings";
export { ammoKey, ammunition, ammoType, equippedWeapon, remainingStock, weaponStock } from "../lab/ammunition";

const conflict=()=>new LabError("Conflict");
function owner(c:Combat,e:Event) {
  const p=c.turns.find(v=>v.id===e.source),a=p?.actor;
  if (!a || a.isToken || !a.isOwner || !p?.token?.actorLink || p.token.actor!==a || game.actors.get(a.id)!==a)
    throw conflict();
  return a;
}
function receipt(c:Combat,e:Event) {
  const ref=e.card,card=ref && cachedRecord(c,ref.id);
  const m=ref && game.messages.get(ref.id);
  if (!ref || !card || !m || m.blind || !m.isContentVisible || m.whisper.length!==1 || m.whisper[0]!==game.user.id ||
      card.gm!==game.user.id || card.epoch!==writerEpoch() || card.request!==e.request ||
      m.author!==game.user || m.getFlag(scope,"settlement")!==card.nonce || ref.total!==card.original.length ||
      !Number.isSafeInteger(ref.first) || !Number.isSafeInteger(ref.count) ||
      ref.first<0 || ref.count<1 || ref.first+ref.count>ref.total) throw conflict();
  return ref;
}

// Only a settled slice with a matching private card can authorize a debit.
async function reconcile(c:Combat,e:Event,epoch:string,dispatch:()=>void,recovery:boolean) {
  const verify=()=>{
    requireDirector();
    if (game.combat!==c || !c.started || !c.active || writerEpoch()!==epoch || !readyForPrivate(c) ||
        pending(c) || !events(c).some(v=>v.id===e.id && digest(v)===digest(e))) throw conflict();
  };
  verify();
  if (!e.card) throw conflict();
  if (e.phase==="undone") return refundAmmoInTurn(e.id,()=>{
    verify();
    return owner(c,e).id;
  },dispatch,e.card);
  // A fully spent stack may no longer be selectable. Check the durable receipt
  // before resolving a historical card; commitInTurn also guards new writes.
  if (recovery && (await ledger()).some(row=>row.request===e.id)) return;
  verify();
  const a=owner(c,e),scheme=a.system.loadout?.profiles.find(p=>p.id===e.schemeId);
  if (!scheme || scheme.group!==`weapon_${scheme.id}`) throw new LabError("Blocked");
  const author=e.request?game.messages.get(e.request)?.author:game.user;
  if (!author || !a.testUserPermission(author,"OWNER")) throw conflict();
  const ref=receipt(c,e);
  const locate=()=>weaponStock(a,scheme,ammunition(a,[...a.items],author),author).rows.find(row=>row.id===ref.itemId);
  const selected=locate();
  if (!selected || !selected.item.isOwner) throw new LabError("Blocked");
  const {item,total,bundle}=selected,after=remainingStock(total,bundle,ref.count);
  const before=digest([item._stats?.modifiedTime,item.system._source??item.system]);
  dispatch();
  return commitInTurn("depth",e.id,()=>{
    const validateStep=(cursor=0)=>{
      verify();
      if (owner(c,e)!==a || a.items.get(item.id)!==item || !a.testUserPermission(author,"OWNER") ||
          !cursor && (locate()?.item!==item || digest([item._stats?.modifiedTime,item.system._source??item.system])!==before))
        throw conflict();
    };
    validateStep();
    const step=quantityStep(a,item.id,after.quantity-item.system.quantity);
    if (bundle>1 && step.after) step.after.system.details={...item.system.details,category:"loot",maximum:bundle,charges:after.open};
    return {steps:[step],ammo:{itemId:item.id,count:ref.count},validateStep,
      summary:`${a.name} · ${item.name} −${ref.count} · ${say("弹药","Ammunition")}`};
  });
}

export function initAttackAmmo() {
  let observed=new WeakMap<Combat,Map<string,Event["phase"]>>();
  let queue=Promise.resolve();
  const scan=(c=game.combat)=>{
    if (!c?.started || !c.active || game.combat!==c || !designated() || !game.socket.connected || !readyForPrivate(c)) return;
    const log=events(c),seen=observed.get(c)??new Map<string,Event["phase"]>();
    observed.set(c,seen);
    // Refund in reverse order, including a non-tail undo after reconnect.
    const changed=[...log.filter(e=>e.phase==="undone").reverse(),...log.filter(e=>e.phase==="done")];
    let missing=false;
    for (const e of changed) {
      if (!e.private || !e.card || !e.schemeId || e.gm!==game.user.id || !["strike","series"].includes(e.kind) ||
          seen.get(e.id)===e.phase) continue;
      if (e.phase==="done") {
        if (!e.card.itemId) continue;
        if (!cachedRecord(c,e.card.id)) {missing=true;continue;}
      }
      const recovery=!seen.has(e.id);
      seen.set(e.id,e.phase);
      const epoch=writerEpoch();
      queue=queue.then(async()=>{
        // Retry a busy writer or a transitioning event, never a dispatched debit.
        for (let attempt=0;;attempt++) {
          await new Promise(resolve=>setTimeout(resolve,100));
          if (observed.get(c)!==seen || seen.get(e.id)!==e.phase) return;
          let entered=false;
          try {
            await turnWrite(()=>reconcile(c,e,epoch,()=>{entered=true;},recovery));
            return;
          } catch (error) {
            if (error instanceof LabError && error.code==="Duplicate") return;
            if (!entered && attempt<20 && error instanceof LabError && ["Conflict","Pending"].includes(error.code)) continue;
            if (!entered && observed.get(c)===seen && seen.get(e.id)===e.phase) seen.delete(e.id);
            throw error;
          }
        }
      }).catch(error=>{
        report(error);
        ui.notifications.warn(e.phase==="undone"?say(
          `退弹未确认（${e.id}）。请先核对后续同堆流水，再从经济账本撤回对应扣弹，勿重复补发。`,
          `Ammo refund unconfirmed (${e.id}). Check later changes to that stack before reversing the debit in the ledger. Do not issue twice.`):
          say("请 GM 核对战斗弹药账本，勿重复扣减。","GM: reconcile combat ammunition; do not debit twice."));
      });
    }
    for (const e of log) if (e.phase==="applying" || e.phase==="undoing") seen.set(e.id,e.phase);
    if (missing) loadRecords(c,resume);
  };
  const resume=()=>scan();
  afterPrivateRefresh(resume,false);
  Hooks.on("ready",()=>{
    const socket=game.socket as typeof game.socket & {on?(event:string,listener:()=>void):void};
    socket.on?.("disconnect",()=>{observed=new WeakMap();});
    resume();
  });
  Hooks.on("updateCombat",(c:Combat,changes:object)=>{
    if (Object.hasOwn(changes,`flags.${scope}.events`) || Reflect.get(changes,"flags")?.[scope]?.events) scan(c);
  });
}
