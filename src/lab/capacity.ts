import { issuedSummon } from "../forms/batches";
import { compatible, deviceOnly, technique } from "../rules/technique";
import { checkGM, scope } from "./authority";
import { LabError } from "./settlement";
import { writeHealth } from "./health-write";
import { digest, spatialStamp } from "./stamp";
import type { Actor, Combat, Event } from "./battle-state";

interface Counter {rest:number|null;ids:string[]}
export interface PhysicalUses extends Counter {instance:string;owner:string}
export interface Charge {item:string;stamp:string;before:Counter}
const key=(id:string)=>`techniqueUses.${id}`;
const id=/^[a-zA-Z0-9]{16}$/;
const restOf=(actor:Actor)=>actor.system.lastRest??null;
const instanceOf=(owner:string,item:string)=>digest(["physical-gear",owner,item]).slice(0,32);
function readCounter(raw:unknown):Counter {
  if (!raw || typeof raw!=="object" || !("ids" in raw) || !Array.isArray(raw.ids) ||
      !raw.ids.every(v=>typeof v==="string") || !("rest" in raw) ||
      raw.rest!==null && (typeof raw.rest!=="number" || !Number.isSafeInteger(raw.rest))) throw new LabError("Conflict");
  return {rest:raw.rest,ids:[...raw.ids]};
}
export function physicalUses(raw:unknown):PhysicalUses|undefined {
  if (raw==null) return;
  if (typeof raw!=="object" || !("instance" in raw) || typeof raw.instance!=="string" ||
      !/^[a-zA-Z0-9]{32}$/.test(raw.instance) || !("owner" in raw) ||
      typeof raw.owner!=="string" || !id.test(raw.owner) || Object.keys(raw).length!==4) throw new LabError("Conflict");
  return {instance:raw.instance,owner:raw.owner,...readCounter(raw)};
}
export function limitedGear(item:foundry.documents.Item) {
  return item.type==="gear" && limitedSystem(item.system);
}
export function limitedSystem(system:{technique?:unknown;identified?:boolean;product?:{recipe?:{kind?:string}}|null}) {
  if (system.identified===false || ["potion","scroll","wand"].includes(system.product?.recipe?.kind??"")) return false;
  const parsed=technique.safeParse(system.technique);
  return parsed.success && parsed.data.uses>0;
}
export function requireWholeGear(item:foundry.documents.Item,quantity:number) {
  if (limitedGear(item) && (item.system.quantity!==1 || quantity!==1)) throw new AmbiguousGear();
}
export class AmbiguousGear extends LabError {
  constructor() {
    super("Manual");
    this.message=game.i18n?.lang==="cn"
      ? "限次物品的堆叠无法确定每件用量；请先由 GM 核对单件及其剩余次数。"
      : "This limited-use stack has no per-item usage record. The GM must reconcile the individual items and remaining uses first.";
  }
}
function itemUses(item:foundry.documents.Item) {
  return physicalUses(item.getFlag?.(scope,"techniqueUses"));
}
function counter(actor:Actor,item:foundry.documents.Item,physical?:PhysicalUses):Counter {
  const raw=actor.getFlag(scope,key(item.id)),rest=restOf(actor);
  if (raw!=null) {
    const saved=readCounter(raw);
    if (saved.rest===rest) return saved;
  }
  // A new document has no local combat debits; use the transferred baseline.
  return {rest,ids:physical && (physical.owner!==actor.id || physical.rest===rest)?physical.ids:[]};
}
export function inventoryUses(item:foundry.documents.Item):PhysicalUses|undefined {
  if (!limitedGear(item)) return;
  const saved=itemUses(item),actor=item.parent;
  if (!actor || item.system.quantity>1 || !id.test(actor.id) || !id.test(item.id)) return;
  const current=counter(actor,item,saved);
  if (saved || current.ids.length) return {instance:saved?.instance??instanceOf(actor.id,item.id),owner:actor.id,...current};
}
export function movedUses(item:foundry.documents.Item,actor:Actor) {
  if (!limitedGear(item)) return;
  requireWholeGear(item,1);
  const source=item.parent;
  if (!source || !id.test(source.id) || !id.test(item.id)) throw new LabError("Conflict");
  return rehomeUses(inventoryUses(item)??{instance:instanceOf(source.id,item.id),owner:source.id,...counter(source,item)},actor);
}
export function rehomeUses(state:PhysicalUses|undefined,actor:Actor):PhysicalUses|undefined {
  return state && {...state,owner:actor.id,rest:restOf(actor)};
}
export function legacyUses(actor:Actor,itemId:string):PhysicalUses {
  const raw=actor.getFlag(scope,key(itemId));
  return {instance:instanceOf(actor.id,itemId),owner:actor.id,...(raw==null?{rest:restOf(actor),ids:[]}:readCounter(raw))};
}
function usable(actor:Actor,item:foundry.documents.Item) {
  const s=technique.safeParse(item.system.technique);
  if (item.system.identified===false || item.parent!==actor || !s.success || !compatible(item,s.data.template) ||
      (item.type==="gear" && (!item.system.carried || !(item.system.quantity>0) || item.system.reserved ||
        deviceOnly(item) || s.data.uses && item.system.quantity!==1))) return;
  return s.data;
}
export function usesLeft(actor:Actor,item:foundry.documents.Item) {
  const t=usable(actor,item);
  if (!t) return 0;
  return t.uses?Math.max(0,t.uses-counter(actor,item,item.type==="gear"?itemUses(item):undefined).ids.length):Infinity;
}
export function charge(actor:Actor,item:foundry.documents.Item):Charge {
  if (!usable(actor,item) || !/^[a-zA-Z0-9]{16}$/.test(item.id)) throw new LabError("Blocked");
  return {item:item.id,stamp:spatialStamp(JSON.stringify([item.name,item.system.technique])),
    before:counter(actor,item,item.type==="gear"?itemUses(item):undefined)};
}
export function chargeState(c:Combat,e:Event,undo:boolean) {
  const r=e.technique;
  if (!r) return;
  checkGM();
  const p=c.turns.find(t=>t.id===e.source),actor=p?.actor;
  const item=actor?.items.get(r.item);
  if (!p?.token || !actor || actor.uuid!==e.magic?.owner || p.token.actor!==actor || !item ||
      p.token.parent!==game.scenes.active || (!p.token.actorLink && actor.hasPlayerOwner && !issuedSummon(p.token)) ||
      (!undo && (p.hidden || p.token.hidden || c.round!==e.clock.round || c.turn!==e.clock.turn))) throw new LabError("Conflict");
  const current=charge(actor,item);
  if (current.stamp!==r.stamp || current.before.rest!==r.before.rest) throw new LabError("Conflict");
  if (!technique.parse(item.system.technique).uses) return;
  const after={rest:r.before.rest,ids:[...r.before.ids,e.id]};
  const same=JSON.stringify(current.before)===JSON.stringify(r.before);
  if (undo && e.phase!=="done" && same) return;
  if (undo?JSON.stringify(current.before)!==JSON.stringify(after):!same || !usesLeft(actor,item)) throw new LabError("Conflict");
  return {token:p.token,actor,field:key(item.id),next:undo?r.before:after};
}
export async function writeCharge(c:Combat,e:Event,undo:boolean) {
  const row=chargeState(c,e,undo);
  if (!row) return;
  const {token,actor,field,next}=row;
  const saved=await writeHealth(token,actor,{[`flags.${scope}.${field}`]:next});
  if (!saved || JSON.stringify(token.actor?.getFlag(scope,field))!==JSON.stringify(next)) throw new LabError("Uncertain");
}
