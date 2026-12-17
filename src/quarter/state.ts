import { z } from "zod";
import { requireDirector, scope } from "../lab/authority";
import type { Job } from "../economy/ledger";
import { LabError } from "../lab/settlement";
import { disclosed } from "../library";
import type { Actor } from "../character/actor";

export const id=z.string().regex(/^[A-Za-z0-9]{16}$/);
const list=z.array(id).max(64).refine(ids=>new Set(ids).size===ids.length);
export const rosterSchema=z.strictObject({version:z.int().nonnegative(),members:list,stewards:list,vault:id.or(z.literal(""))})
  .refine(v=>v.stewards.every(k=>v.members.includes(k)));
export type Roster=z.infer<typeof rosterSchema>;
export const emptyRoster:Roster={version:0,members:[],stewards:[],vault:""};
const slot=z.union([id,z.literal("coins")]);
const destination=z.union([id,z.literal("bag"),z.literal("base")]);
export const assignment=z.record(slot,destination.nullable());
export const allocation=z.record(slot,destination);
export type Allocation=z.infer<typeof allocation>;
const commission=z.strictObject({maker:id,to:id,cost:z.int().nonnegative(),saving:z.int().nonnegative(),
  hours:z.int().nonnegative(),duration:z.int().positive(),state:z.enum(["queued","working","paused"])});
const packed=z.strictObject({revision:id,places:allocation,origins:z.record(id,id),work:z.record(id,commission).optional()});
export type Packed=z.infer<typeof packed>;
const drops=z.strictObject({revision:id,actors:z.record(id,id.or(z.literal("camp")))});
export const enabled=()=>typeof game!=="undefined" && game.settings?.get?.(scope,"quartermaster")===true;
export function roster():Roster {
  return rosterSchema.parse(game.settings?.get?.(scope,"partyRoster")??emptyRoster);
}
export function checkRoster(version:number) {
  if (roster().version!==version) throw new LabError("Conflict");
}
export function attends(a:Actor) {
  const r=game.settings?.get?.(scope,"partyRoster");
  // Disabling the panel must not silently re-enrol previously excluded PCs.
  return !enabled() && !r?.version || !!r && r.members.includes(a.id) && pc(a);
}
export function pc(a:Actor|undefined):a is Actor {
  return !!a && a.type==="character" && a.hasPlayerOwner && !a.isToken && !a.system.bond &&
    !a.system.masterLink && !a.system.secret && (!a.system.venue || a.system.venue==="none");
}
export function chest(a:Actor|undefined):a is Actor {
  return !!a && (a.type==="loot" || a.type==="npc") && !a.isToken && !a.hasPlayerOwner && a.system.venue==="loot";
}
export function vaultFor(r:Roster) {
  const a=r.vault && game.actors.get(r.vault);
  if (!a || !chest(a) || a.type!=="loot" || a.system.secret || a.getFlag(scope,"prepBatch")) throw new LabError("Unavailable");
  return a;
}
export function carrier(a:Actor|undefined,r:Roster):a is Actor {
  if (!a || a.isToken || a.system.secret) return false;
  const link=a.system.masterLink??a.system.bond;
  if (!link) return pc(a) && r.members.includes(a.id);
  return !link.suspended && (!("kind" in link) || link.kind==="mount" || link.kind==="companion") &&
    r.members.includes(link.master) && pc(game.actors.get(link.master));
}
export function currentPlace(key:string|undefined,r:Roster,down:Record<string,string>) {
  if (!key || key==="base" || key==="bag" || down[key]) return key;
  const a=game.actors.get(key);
  // An observer cannot infer that an unreadable carrier has left the party.
  if (!game.user.isGM && (!a?.visible || !a.testUserPermission(game.user,"OBSERVER"))) return key;
  return carrier(a,r)?key:undefined;
}
export function validateRoster(r:Roster) {
  requireDirector();
  if (!enabled() || !r.members.every(k=>pc(game.actors.get(k)))) throw new LabError("Invalid");
  if (r.vault) {
    const vault=vaultFor(r);
    for (const u of game.users.values()) if (!u.isGM && r.members.some(k=>game.actors.get(k)!.testUserPermission(u,"OWNER")) &&
        !vault.testUserPermission(u,"OBSERVER")) throw new LabError("Unavailable");
  }
}
export function readPacking(raw:unknown):Packed {
  return raw==null?{revision:"0000000000000000",places:{},origins:{}}:packed.parse(JSON.parse(String(raw)));
}
export const packing=(a:Actor)=>readPacking(a.getFlag(scope,"packing"));
export function projectJob(pack:Packed,job:Job) {
  if (!job.recipient) throw new LabError("Invalid");
  const work=pack.work??={};
  const state=job.state;
  if (state==="working" || state==="queued" || state==="paused") {
    work[job.id]={maker:job.actor,to:job.recipient,cost:job.quote.cost,saving:job.quote.market-job.quote.cost,
      hours:job.hours,duration:job.quote.hours,state};
  } else delete work[job.id];
}
export function dropped(a:Actor) {
  const raw=a.getFlag(scope,"packDrops");
  return raw==null?{revision:"0000000000000000",actors:{} as Record<string,string>}:drops.parse(JSON.parse(String(raw)));
}
export function canRecover(a:Actor,r:Roster,key:string) {
  if (!game.user.isGM || !dropped(a).actors[key]) return false;
  return game.settings.get(scope,"loadMode")==="off" || !carrier(game.actors.get(key),r) ||
    !shares(a,r,packing(a).places).loads.get(key);
}
const coinWeight=(a:Actor)=>Object.values(a.system.wallet).reduce((sum,count)=>sum+count*2,0);
const itemWeight=(i:foundry.documents.Item)=>Math.round(i.system.weight*100)*i.system.quantity;
export function weights(a:Actor,user=game.user) {
  const rows=new Map<string,number>();
  for (const i of a.items) if (i.type==="gear" && i.system.quantity>0 &&
      (user.isGM || i.visible && i.testUserPermission(user,"OBSERVER")))
    rows.set(i.id,itemWeight(i));
  const coins=coinWeight(a);
  if (coins) rows.set("coins",coins);
  return rows;
}
// Shared mechanics may only use rows readable by the carrier's owners, including a mount's master.
export function readableLoad(vault:Actor,actor:Actor,key:string) {
  const item=key==="coins"?undefined:vault.items.get(key);
  if (key!=="coins" && !item) return false;
  const link=actor.system.masterLink??actor.system.bond;
  const master=link && game.actors.get(link.master);
  for (const u of game.users.values()) {
    if (u.isGM || !actor.testUserPermission(u,"OWNER") && !master?.testUserPermission(u,"OWNER")) continue;
    if (!disclosed(vault,u) || item && !item.testUserPermission(u,"OBSERVER")) return false;
  }
  return true;
}
export function shares(vault:Actor,r:Roster,places:Allocation,user=game.user) {
  const loads=new Map<string,number>();
  let total=0,free=0,exempt=0;
  for (const [key,n] of weights(vault,user)) {
    const dest=places[key];
    if (dest==="bag" || dest==="base") {exempt+=n;continue;}
    total+=n;
    const a=game.actors.get(dest);
    if (!dest || !carrier(a,r) || !readableLoad(vault,a,key)) free+=n;
    else loads.set(dest,(loads.get(dest)??0)+n);
  }
  return {loads,total,free,exempt};
}
export function burden(actorId:string) {
  if (typeof game==="undefined" || !game.settings?.settings?.has(`${scope}.partyRoster`) ||
      !game.actors || !enabled() || game.settings.get(scope,"loadMode")==="off") return 0;
  const r=roster(),vault=game.actors.get(r.vault),actor=game.actors.get(actorId);
  if (!chest(vault) || vault.type!=="loot" || !carrier(actor,r) || dropped(vault).actors[actorId]) return 0;
  const {places}=packing(vault);
  let n=0;
  for (const [key,dest] of Object.entries(places)) {
    if (dest!==actorId || !readableLoad(vault,actor,key)) continue;
    if (key==="coins") n+=coinWeight(vault);
    else {
      const row=vault.items.get(key);
      if (row?.type==="gear" && row.system.quantity>0) n+=itemWeight(row);
    }
  }
  return n/100;
}
