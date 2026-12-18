import { designated } from "../character/actor";
import { commitInTurn, quantityStep, refundAmmoInTurn } from "../economy/ledger";
import { ammunition, remainingStock, weaponStock } from "../lab/ammunition";
import { report, requireDirector, scope, writerEpoch } from "../lab/authority";
import { events, pending, type Combat, type Event } from "../lab/battle-state";
import { cachedRecord } from "../lab/card-record";
import { readyForPrivate } from "../lab/private-events";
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
function reconcile(c:Combat,e:Event,epoch:string,dispatch:()=>void) {
  const verify=()=>{
    requireDirector();
    if (game.combat!==c || !c.started || !c.active || writerEpoch()!==epoch || !readyForPrivate(c) ||
        pending(c) || !events(c).some(v=>v.id===e.id && digest(v)===digest(e))) throw conflict();
  };
  verify();
  if (e.phase==="undone") return refundAmmoInTurn(e.id,()=>{
    verify();
    return owner(c,e).id;
  },dispatch);
  const a=owner(c,e),scheme=a.system.loadout?.profiles.find(p=>p.id===e.schemeId);
  if (!scheme || scheme.group!==`weapon_${scheme.id}`) return;
  const author=e.request?game.messages.get(e.request)?.author:game.user;
  if (!author || !a.testUserPermission(author,"OWNER")) throw conflict();
  const locate=()=>weaponStock(a,scheme,ammunition(a,[...a.items],author),author);
  const {kind,selected}=locate();
  if (!kind) return;
  const ref=receipt(c,e);
  if (!selected || !selected.item.isOwner) throw conflict();
  const {item,total,bundle}=selected,after=remainingStock(total,bundle,ref.count);
  const before=digest([item._stats?.modifiedTime,item.system._source??item.system]);
  dispatch();
  return commitInTurn("depth",e.id,()=>{
    const validateStep=(cursor=0)=>{
      verify();
      if (owner(c,e)!==a || a.items.get(item.id)!==item || !a.testUserPermission(author,"OWNER") ||
          !cursor && (locate().selected?.item!==item || digest([item._stats?.modifiedTime,item.system._source??item.system])!==before))
        throw conflict();
    };
    validateStep();
    const step=quantityStep(a,item.id,after.quantity-item.system.quantity);
    if (bundle>1 && step.after) step.after.system.details={...item.system.details,category:"loot",maximum:bundle,charges:after.open};
    return {steps:[step],validateStep,summary:`${a.name} · ${item.name} −${ref.count} · ${say("弹药","Ammunition")}`};
  });
}

export function initAttackAmmo() {
  const observed=new WeakMap<Combat,Map<string,Event["phase"]>>();
  let queue=Promise.resolve();
  Hooks.on("updateCombat",(c:Combat,changes:object)=>{
    if (!designated() || game.combat!==c || !c.started || !readyForPrivate(c) ||
        !(Object.hasOwn(changes,`flags.${scope}.events`) || Reflect.get(changes,"flags")?.[scope]?.events)) return;
    const log=events(c),prior=observed.get(c);
    observed.set(c,new Map(log.map(e=>[e.id,e.phase])));
    // Refund in reverse order, including a non-tail undo after reconnect.
    const changed=[...log.filter(e=>e.phase==="undone").reverse(),
      ...log.filter((e,i)=>e.phase==="done" && (prior || i===log.length-1))];
    for (const e of changed) {
      if (!e.private || !e.card || !e.schemeId || e.gm!==game.user.id || !["strike","series"].includes(e.kind) ||
          prior?.get(e.id)===e.phase) continue;
      const actor=c.turns.find(t=>t.id===e.source)?.actor;
      if (e.phase!=="undone" && !actor?.system.loadout?.profiles.some(p=>p.id===e.schemeId && p.group===`weapon_${p.id}`)) continue;
      const epoch=writerEpoch();
      queue=queue.then(async()=>{
        // Retry a busy writer or a transitioning event, never a dispatched debit.
        for (let attempt=0;;attempt++) {
          await new Promise(resolve=>setTimeout(resolve,100));
          let entered=false;
          try {
            await turnWrite(async()=>{await reconcile(c,e,epoch,()=>{entered=true;});});
            return;
          } catch (error) {
            if (error instanceof LabError && error.code==="Duplicate") return;
            if (entered || attempt>=20 || !(error instanceof LabError && ["Conflict","Pending"].includes(error.code))) throw error;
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
  });
}
