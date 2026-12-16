import { compatible, deviceOnly, technique } from "../rules/technique";
import { checkGM, scope } from "./authority";
import { LabError } from "./settlement";
import { writeHealth } from "./health-write";
import { spatialStamp } from "./stamp";
import type { Actor, Combat, Event } from "./battle-state";

interface Counter {rest:number|null;ids:string[]}
export interface Charge {item:string;stamp:string;before:Counter}
const key=(id:string)=>`techniqueUses.${id}`;
function counter(actor:Actor,id:string):Counter {
  const raw=actor.getFlag(scope,key(id));
  const rest=actor.system.lastRest;
  if (raw==null) return {rest,ids:[]};
  if (typeof raw!=="object" || !("ids" in raw) || !Array.isArray(raw.ids) ||
      !raw.ids.every(v=>typeof v==="string") || !("rest" in raw)) throw new LabError("Conflict");
  return {rest,ids:raw.rest===rest?[...raw.ids]:[]};
}
function usable(actor:Actor,item:foundry.documents.Item) {
  const s=technique.safeParse(item.system.technique);
  if (item.system.identified===false || item.parent!==actor || !s.success || !compatible(item,s.data.template) ||
      (item.type==="gear" && (!item.system.carried || !(item.system.quantity>0) || item.system.reserved || deviceOnly(item)))) return;
  return s.data;
}
export function usesLeft(actor:Actor,item:foundry.documents.Item) {
  const t=usable(actor,item);
  if (!t) return 0;
  return t.uses?Math.max(0,t.uses-counter(actor,item.id).ids.length):Infinity;
}
export function charge(actor:Actor,item:foundry.documents.Item):Charge {
  if (!usable(actor,item) || !/^[a-zA-Z0-9]{16}$/.test(item.id)) throw new LabError("Blocked");
  return {item:item.id,stamp:spatialStamp(JSON.stringify([item.name,item.system.technique])),before:counter(actor,item.id)};
}
export function chargeState(c:Combat,e:Event,undo:boolean) {
  const r=e.technique;
  if (!r) return;
  checkGM();
  const p=c.turns.find(t=>t.id===e.source),actor=p?.actor;
  const item=actor?.items.get(r.item);
  if (!p?.token || !actor || actor.uuid!==e.magic?.owner || p.token.actor!==actor || !item ||
      p.token.parent!==game.scenes.active || (!p.token.actorLink && actor.hasPlayerOwner) ||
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
