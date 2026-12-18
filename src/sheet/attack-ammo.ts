import { designated, type Actor } from "../character/actor";
import { catalogById } from "../content/catalog";
import { itemView } from "../content/view";
import { commitInTurn, ledger, quantityStep, undo } from "../economy/ledger";
import { decision } from "../governance/policy";
import type { ItemDetails } from "../item/contract";
import { itemDetails } from "../item/details";
import { report, requireDirector, scope, writerEpoch } from "../lab/authority";
import { events, pending, type Combat, type Event } from "../lab/battle-state";
import { cachedRecord } from "../lab/card-record";
import { readyForPrivate } from "../lab/private-events";
import { LabError } from "../lab/settlement";
import { digest } from "../lab/stamp";
import { turnWrite } from "../lab/turn";
import type { Scheme } from "../rules/loadout";
import { say } from "../ux/settings";
import { readable } from "./combat-state";

type Item=foundry.documents.Item;
export const ammoKey="attackAmmo";
const conflict=()=>new LabError("Conflict");
function carried(a:Actor,i:Item,user:LabUser,policy=decision(undefined,undefined,user)) {
  const s=i.system;
  if (i.type!=="gear" || !s.carried || !Number.isSafeInteger(s.quantity) || s.quantity<1 ||
      s.reserved || s.identified===false || i.getFlag?.(scope,"locked")) return false;
  return readable(a,i,user,policy) && policy(s).availability==="allowed";
}

export function equippedWeapon(a:Actor,i:Item,user:LabUser) {
  if (!i.system.equipped || !carried(a,i,user)) return;
  try {
    const d=itemDetails(i);
    if (d.category==="weapon") return d;
  } catch {return;}
}

export function ammoType(item:Item,d:ItemDetails) {
  const key=d.ammo?.normalize("NFKC").trim().toLowerCase().replace(/^weapon-/,"");
  if (key) {
    if (["arrow","arrows","箭","箭矢"].includes(key)) return "arrows";
    if (["bolt","bolts","弩矢","弩箭"].includes(key)) return "crossbow-bolts";
    if (["bullet","bullets","弹丸","投石索弹丸"].includes(key)) return "sling-bullets";
    return key;
  }
  const content=item.system.contentId??"";
  if (/^weapon-(composite-)?(long|short)bow$/.test(content)) return "arrows";
  if (/^weapon-(repeating-)?(heavy|light|hand)-crossbow$/.test(content))
    return content.includes("repeating")?"repeating-crossbow-bolts":"crossbow-bolts";
  if (content==="weapon-blowgun") return "blowgun-darts";
  if (content==="weapon-sling" || content==="weapon-halfling-sling-staff") return "sling-bullets";
  const entry=catalogById.get(content);
  if (entry?.type==="gear" && entry.weapon?.mode==="ammunition") return content.slice("weapon-".length);
  return "";
}

export function ammunition(a:Actor,items:readonly Item[],user:LabUser) {
  const policy=decision(undefined,undefined,user);
  return items.flatMap(item=>{
    const s=item.system;
    if (s.equipped || s.technique || s.product || !carried(a,item,user,policy)) return [];
    let d:ItemDetails;
    try {d=itemDetails(item);} catch {return [];}
    const kind=ammoType(item,d);
    if (d.category!=="loot" || !kind) return [];
    const entry=catalogById.get(s.contentId??"");
    const bundle=entry?.type==="gear" && entry.weapon?.mode==="ammunition"?entry.bundle??1:1;
    // Quantity is the number of packs. Charges describe only the open pack;
    // unopened packs stay intact and fractional quantities never enter inventory.
    const open=d.charges??bundle;
    if (open<1 || open>bundle || d.maximum!=null && d.maximum!==bundle) return [];
    const total=(s.quantity-1)*bundle+open;
    const view=itemView(item);
    return [{item,kind,bundle,total,id:item.id,aliases:view.aliases,label:`${view.name} × ${s.quantity} (${total})`}];
  }).sort((a,b)=>a.id<b.id?-1:a.id>b.id?1:0);
}
export type Stock=ReturnType<typeof ammunition>;

export function weaponStock(a:Actor,scheme:Scheme|undefined,stock:Stock,user:LabUser) {
  if (!scheme || scheme.group!==`weapon_${scheme.id}`) return {rows:stock,kind:"",weapon:undefined,selected:undefined};
  const weapon=a.items.get(scheme.id),d=weapon && equippedWeapon(a,weapon,user);
  if (!weapon || !d) throw conflict();
  const kind=ammoType(weapon,d);
  const rows=stock.filter(r=>r.kind===kind);
  const preferred=weapon.getFlag?.(scope,ammoKey);
  const selected=preferred?rows.find(r=>r.id===preferred):rows[0];
  return {weapon,rows,kind,selected};
}

export function remainingStock(total:number,bundle:number,shots:number) {
  if (![total,bundle,shots].every(Number.isSafeInteger) || shots<1 || shots>24 || bundle<1 || total<shots)
    throw new LabError("Blocked");
  const remaining=total-shots;
  return {quantity:Math.ceil(remaining/bundle),open:remaining%bundle||bundle};
}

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

// Card creation, a PC whisper and even an "applying" event are NOT proof of use.
// Only the designated writer can open a private settled card. Each applied slice
// has a fresh event ID; the inventory journal reserves it once before any debit.
function reconcile(c:Combat,e:Event,epoch:string) {
  const verify=()=>{
    requireDirector();
    if (game.combat!==c || !c.started || !c.active || writerEpoch()!==epoch || !readyForPrivate(c) ||
        pending(c) || !events(c).some(v=>v.id===e.id && digest(v)===digest(e))) throw conflict();
  };
  verify();
  if (e.phase==="undone") return async()=>{
    const entry=(await ledger()).find(r=>r.request===e.id && r.purpose==="depth" && r.steps.length===1 && r.steps[0].kind==="item");
    if (!entry || entry.phase==="undone") return;
    verify();
    if (entry.phase!=="done" || entry.gm!==game.user.id || entry.steps[0].actor!==owner(c,e).id) throw conflict();
    return undo(entry.id);
  };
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
  return ()=>commitInTurn("depth",e.id,()=>{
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
  const failure=(error:unknown)=>{
    report(error);
    ui.notifications.warn(say("请 GM 核对战斗弹药账本，勿重复扣减。","GM: reconcile combat ammunition; do not debit twice."));
  };
  Hooks.on("updateCombat",(c:Combat,changes:object)=>{
    if (!designated() || game.combat!==c || !c.started || !readyForPrivate(c) ||
        !(Object.hasOwn(changes,`flags.${scope}.events`) || Reflect.get(changes,"flags")?.[scope]?.events)) return;
    const log=events(c),prior=observed.get(c);
    observed.set(c,new Map(log.map(e=>[e.id,e.phase])));
    // On reconnect the most recent undo can precede an already undone tail.
    const changed=prior?log:log.filter((e,i)=>e.phase==="undone" || i===log.length-1).reverse();
    for (const e of changed) {
      if (!e.private || !e.card || !e.schemeId || e.gm!==game.user.id || !["strike","series"].includes(e.kind) ||
          prior?.get(e.id)===e.phase || !["done","undone"].includes(e.phase)) continue;
      const actor=c.turns.find(t=>t.id===e.source)?.actor;
      if (!actor?.system.loadout?.profiles.some(p=>p.id===e.schemeId && p.group===`weapon_${p.id}`)) continue;
      try {
        const epoch=writerEpoch();
        queue=queue.then(async()=>{
          // Snapshot the stock after previous slices settle, under the writer lock.
          for (let attempt=0;;attempt++) {
            await new Promise(resolve=>setTimeout(resolve,100));
            let entered=false;
            try {
              if (e.phase==="undone") await reconcile(c,e,epoch)?.();
              else await turnWrite(async()=>{
                entered=true;
                await reconcile(c,e,epoch)?.();
              });
              return;
            } catch (error) {
              if (error instanceof LabError && error.code==="Duplicate") return;
              if (entered || attempt>=20 || !(error instanceof LabError && error.code==="Conflict")) throw error;
            }
          }
        }).catch(failure);
      } catch (error) {failure(error);}
    }
  });
}
