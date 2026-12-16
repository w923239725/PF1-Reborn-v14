import { itemDC, price, recipe } from "../economy/pricing";
import { checkGM, scope } from "../lab/authority";
import { LabError } from "../lab/settlement";
import type { Actor, Combat, Event } from "../lab/battle-state";
import { byId } from "./catalog";
import { binding } from "./schema";

export type DeviceKind="scroll"|"potion"|"wand";
export interface ItemUse {
  id:string;kind:DeviceKind;cl:number;dc:number;quantity:number;charges:number;
  revision:number;finance:string|null;prior:string|null;
}
function flag(item:foundry.documents.Item,key:string) {
  const value=item.getFlag(scope,key);
  if (value!=null && typeof value!=="string") throw new LabError("Conflict");
  return value??null;
}
export function device(item:foundry.documents.Item) {
  const s=item.system;
  if (item.type!=="gear" || s.identified===false || !s.product || !s.carried || s.reserved || s.equipped) return;
  if (!["wand","potion","scroll"].includes(s.product.recipe.kind)) return;
  const r=recipe.parse(s.product.recipe);
  if (r.kind!=="wand" && r.kind!=="potion" && r.kind!=="scroll") return;
  const spell=byId.get(r.spell);
  if (!spell) throw new LabError("Invalid");
  const level=binding(spell,r.book).level;
  const {charges}=price(r);
  const dc=s.product.dc??itemDC(level);
  if (!Number.isSafeInteger(dc) || dc<1 || dc>100 || !Number.isSafeInteger(s.product.charges) ||
      s.product.charges<0 || s.product.charges>charges || !Number.isSafeInteger(s.quantity) ||
      s.quantity<0 || (r.kind==="wand" && s.quantity!==1)) throw new LabError("Invalid");
  const use:ItemUse={id:item.id,kind:r.kind,cl:r.cl,dc,quantity:s.quantity,charges:s.product.charges,
    revision:item._stats.modifiedTime??0,finance:flag(item,"financeStep"),prior:flag(item,"itemUse")};
  const left=r.kind==="wand"?use.charges:s.quantity;
  return {use,spell,level,book:r.book,left};
}
export function devices(actor:Actor) {
  return [...actor.items].flatMap(item=>{
    let value;
    try { value=device(item); }
    catch (error) {
      console.warn("Reborn | Invalid consumable",item.id,error);
      return [];
    }
    return value && value.left>0 && value.use.charges>0?[{...value,name:item.name}]:[];
  });
}
export type Device=ReturnType<typeof devices>[number];
export function deviceAction(d:Device) {
  if (d.use.kind==="potion") return "standard";
  const action=d.spell.rule.action;
  return action==="full" || action==="manual"?action:"standard";
}
export function checkUse(c:Combat,e:Event,undo:boolean,verify=false) {
  const m=e.magic;
  if (!m?.item) return;
  checkGM();
  const r=m.item;
  const p=c.turns.find(p=>p.id===e.source);
  if (!p?.actor || !p.token?.actorLink || p.token.actor!==p.actor || p.actor.isToken || p.actor.uuid!==m.owner ||
      p.token.parent!==game.scenes.active || game.actors.get(p.actor.id)!==p.actor ||
      (!undo && (p.token.hidden || p.hidden || c.round!==e.clock.round || c.turn!==e.clock.turn))) throw new LabError("Conflict");
  const item=p.actor.items.get(r.id);
  const live=item && device(item);
  if (!item || !m.debit || item.parent!==p.actor || !live || live.spell.id!==m.spell || live.book!==m.debit.book ||
      live.level!==m.debit.level || m.debit.id!==e.id || m.debit.spell!==m.spell ||
      r.kind!==live.use.kind || r.cl!==live.use.cl || r.dc!==live.use.dc || r.finance!==live.use.finance ||
      r.quantity<1 || r.charges<1) throw new LabError("Conflict");
  const spent=live.use.prior===e.id;
  const wand=r.kind==="wand";
  if ((!spent && live.use.prior!==r.prior) || live.use.quantity!==r.quantity-Number(spent && !wand) ||
      live.use.charges!==r.charges-Number(spent && wand)) throw new LabError("Conflict");
  if (verify) {
    if (spent===undo) throw new LabError("Uncertain");
    return;
  }
  if (undo && !spent && e.phase!=="done") return;
  if (spent!==undo || (!undo && live.use.revision!==r.revision)) throw new LabError("Conflict");
  return {item,patch:{[`flags.${scope}.itemUse`]:undo?r.prior:e.id,
    [wand?"system.product.charges":"system.quantity"]:(wand?r.charges:r.quantity)-Number(!undo)}};
}
// A verified refund restores a prior debit, not a new acquisition. Never trust an update option alone.
const refunds=new WeakMap<foundry.documents.Item,{combat:Combat;event:Event}>();
export function internalRefund(item:foundry.documents.Item,data:object,eventId:string|undefined,userId:string) {
  const refund=refunds.get(item);
  if (!refund || refund.event.id!==eventId || userId!==game.user.id || refund.combat!==game.combat) return false;
  const expected=checkUse(refund.combat,refund.event,true);
  if (expected?.item!==item) return false;
  const fields=foundry.utils.flattenObject(data);
  return Object.keys(fields).every(k=>k==="_id" || Object.hasOwn(expected.patch,k)) &&
    Object.entries(expected.patch).every(([k,v])=>fields[k]===v);
}
export async function debitItem(c:Combat,e:Event,undo:boolean) {
  const change=checkUse(c,e,undo);
  if (!change) return;
  const {item,patch}=change;
  if (undo && "system.quantity" in patch) {
    if (refunds.has(item)) throw new LabError("Pending");
    refunds.set(item,{combat:c,event:e});
    try {
      if (!await item.update(patch,{rebornRefund:e.id})) throw new LabError("Uncertain");
    } finally {refunds.delete(item);}
  } else if (!await item.update(patch)) throw new LabError("Uncertain");
  checkUse(c,e,undo,true);
}
