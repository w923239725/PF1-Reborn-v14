import { checkGM, requireDirector, scope, writerEpoch } from "../lab/authority";
import { issuedSummon } from "../forms/batches";
import { LabError } from "../lab/settlement";
import { digest } from "../lab/stamp";
import { pending } from "../lab/battle-state";
import { turnWrite } from "../lab/turn";
import { total } from "./pricing";
import { loadMode, walletAfter } from "../quarter/load";
import { chest, dropped, enabled, packing, readPacking, roster, weights } from "../quarter/state";
import type { Recipe, Quote } from "./pricing";
import type { Wallet, Gear } from "../character/rules";
import type { Actor } from "../character/actor";
import type { Slot } from "../spells/books";
import { additions, itemRefs, restricted } from "../governance/changes";
import { sku } from "./shop/config";
import { needsReversal, notifyReversal, type MarketReceipt } from "./shop/receipt";
import { economy, type Deal } from "../chronicle/record";
import { conTimer, timers, type Timed } from "../time/effects";
import { carePatch, image, type Care } from "../depth/receipt";
import { timerUpdate } from "../depth/health";
import { changeTrap, trapActor, type TrapStep } from "../core/hazard-store";
import { writeHealth } from "../lab/health-write";
import { inventoryUses, physicalUses, requireWholeGear, type PhysicalUses } from "../lab/capacity";

export type Product = {recipe:Recipe;charges:number;dc?:number};
export type Goods = {name:string;img:string;system:Record<string,unknown>;flags?:{tradeGood?:true;techniqueUses?:PhysicalUses}};
export interface Job {
  funding?:string;recipient?:string;
  id:string;actor:string;name:string;recipe:Recipe;quote:Quote;reason:string;
  state:"queued"|"working"|"paused"|"complete"|"cancelled"|"failed";
  start:number;hours:number;day:number|null;material?:{id:string;quantity:number};
  original?:{id:string;goods:Goods};result?:string;check?:number;
  properties?:Partial<Gear>;materialImage?:Goods;
}
export type Step = {actor:string} & (
  {kind:"ability";key:string;rest:number|null;before:unknown;after:{rest:number|null;ids:string[]};stamp:string} |
  {kind:"xp";before:number;after:number} |
  ({kind:"trap"} & TrapStep) |
  {kind:"impact";scene:string;token:string;uuid:string;linked:boolean;before:Impact;after:Impact;
    inheritHP?:boolean;inheritTemp?:boolean} |
  {kind:"care";before:Care;after:Care} |
  {kind:"clock";before:number;after:number;proof?:{marker:string;revision:string}} |
  {kind:"wallet";before:Wallet;after:Wallet} |
  {kind:"packing";before:string|null;after:string} |
  {kind:"packDrops";before:string|null;after:string} |
  {kind:"timed";before:[];after:Timed[];stableHP?:number;stableRevision?:string} |
  {kind:"stock";key:string;before:number;after:number} |
  {kind:"item";id:string;before:Goods|null;after:Goods|null} |
  {kind:"spell";key:string;before:Slot["spent"];after:Slot["spent"]}
);
export type Impact={hp:number;temp:number;stable:boolean;dead?:true};
export type Identification={request:string;user:string;day:number;die:number;total:number} &
  ({appraiserActorId:string;containerId:string;itemId:string}|{appraiserActorId?:never;containerId?:never;itemId?:never});
export interface Entry {
  ammo?:{itemId:string;count:number};
  market?:MarketReceipt;
  reversalSent?:true;
  purpose?:"routine"|"identify"|"depth"|"camp"|"hazard"|"quarter"|"xp";
  mask?:{key:string;dc:number;skill:"spellcraft"|"appraise";original:Goods;checks?:Identification[]};
  reveal?:string;
  id:string;gm:string;time:number;summary:string;steps:Step[];job?:Job;request?:string;
  version?:1;
  phase:"applying"|"done"|"undoing"|"undone";cursor:number;rollbackLimit?:number;uncertainStep?:number;
}
export type Draft = Pick<Entry,"summary"|"steps"|"job"|"request"|"mask"|"reveal"|"market"|"ammo"> & {deal?:Deal;validateStep?:(cursor?:number)=>void};
type Domain="craft"|"trade"|NonNullable<Entry["purpose"]>;
interface Book {
  getFlag(scope:string,key:"economyV1"):Entry[]|undefined;
  getFlag(scope:string,key:"routineClaims"):Record<string,number>|undefined;
  getFlag(scope:string,key:"passageV1"|"prepV1"|"auditV1"|"formsV1"|"archives"|"corrections"):string|null|undefined;
  getFlag(scope:string,key:"combatPrivate"|"hazards"):Record<string,string>|undefined;
  update(data:Record<string,unknown>,options:{broadcast:false}):Promise<unknown>;
}
export interface Register {
  locked:boolean; documentName:string;ownership:Record<string,string>;metadata:{packageType:string};
  index:{size:number};folders:{size:number};
  configure(data:object):Promise<unknown>;
  deleteCompendium():Promise<unknown>;
  testUserPermission(user:LabUser,level:"LIMITED"):boolean;
  get(id:string):Book|undefined;
  set(id:string,document:Book):unknown;
  getDocument(id:string):Promise<Book|undefined>;
  getDocuments(query:{_id:string}):Promise<Book[]>;
}
declare const foundry:{
  documents:{
    collections:{CompendiumCollection:{createCompendium(data:object):Promise<Register>}};
    JournalEntry:{create(data:object,options:object):Promise<Book|undefined>};
  };
  utils:{
    randomID():string;
    flattenObject(data:object):Record<string,unknown>;
    setProperty(data:object,path:string,value:unknown):boolean;
  };
};
const collection="world.rebornledger";
const bookId="RebornLedger0001";
const key="economyV1";
// Pre-document hooks cannot await a compendium read. Keep the last loaded book
// across Foundry's cache eviction and close the gap while persisting a new phase.
const loaded=new WeakMap<Register,Book|null>();
const writing=new WeakSet<Register>();
const uncertain=new WeakSet<Register>();
const revisions=new WeakMap<Register,number>();
function beginWrite(pack:Register) {
  writing.add(pack);
  revisions.set(pack,(revisions.get(pack)??0)+1);
}
let applying:Step|undefined;
let walletWrite:{actor:Actor;proof:string}|undefined;
let packWrite:{actor:Actor;path:string;value:string|null;proof?:string}|undefined;
export function internalPackWrite(actor:Actor,fields:Record<string,unknown>) {
  const p=packWrite;
  return !!p && p.actor===actor && fields[p.path]===p.value && fields[`flags.${scope}.financeStep`]===p.proof &&
    Object.keys(fields).every(k=>!k.startsWith("flags") || k===p.path || k===`flags.${scope}.financeStep`);
}
async function writePack(actor:Actor,key:"packing"|"packDrops",value:string|null,proof?:string) {
  requireDirector();
  if (packWrite || !chest(actor) || actor.type!=="loot") throw new LabError("Blocked");
  const path=`flags.${scope}.${key}`;
  packWrite={actor,path,value,proof};
  try {
    return await actor.update({[path]:value,...(proof && {[`flags.${scope}.financeStep`]:proof})});
  } finally {packWrite=undefined;}
}
export function savePackDrops(actor:Actor,value:string) {
  if (inventoryBlocked(actor)) throw new LabError("Pending");
  return writePack(actor,"packDrops",value);
}
let stockWrite:{actor:Actor;proof:string;path:string;value:number}|undefined;
export function internalWalletWrite(actor:Actor,proof:unknown) {
  return walletWrite?.actor===actor && walletWrite.proof===proof;
}
export function internalStockWrite(actor:Actor,fields:Record<string,unknown>) {
  const pending=stockWrite;
  return pending?.actor===actor && fields[`flags.${scope}.financeStep`]===pending.proof &&
    fields[pending.path]===pending.value &&
    Object.keys(fields).every(k=>!/^(?:==|-=)?flags(?:\.|$)/.test(k) || k===pending.path || k===`flags.${scope}.financeStep`);
}
export function internalItemWrite(item:foundry.documents.Item,options?:{rebornLedger?:boolean}) {
  return !!options?.rebornLedger && applying?.kind==="item" &&
    applying.actor===item.parent?.id && applying.id===item.id;
}
// P11 reads the restricted book before preflight under the shared turn writer.
export function hasLiveReference(id:string) {
  const pack=existing();
  if (!pack) return false;
  const doc=pack.get?.(bookId)??loaded.get(pack);
  if (!doc || writing.has(pack) || uncertain.has(pack)) throw new LabError("Pending");
  const rows=doc.getFlag(scope,key);
  if (!Array.isArray(rows)) throw new LabError("Uncertain");
  return rows.some(e=>e.phase!=="undone" && e.steps.some(s=>s.actor===id));
}
export function inventoryBlocked(actor:Actor) {
  const pack=game.packs?.get(collection);
  if (!pack) return false;
  if (writing.has(pack) || uncertain.has(pack) || !validPack(pack)) return true;
  const doc=pack.get?.(bookId)??loaded.get(pack);
  if (!doc) return doc!==null;
  const rows=doc.getFlag(scope,key);
  return !Array.isArray(rows) || rows.some(e=>(e.phase==="applying" || e.phase==="undoing") &&
    e.steps.some(s=>s.actor===actor.id));
}
const fail=()=>new LabError("Conflict");
const sensitiveRoutine=(steps:Step[])=>steps.some(s=>s.kind==="care" || s.kind==="ability");
export function assertNative(domain:Domain,steps:Step[]=[]):void {
  if (domain==="quarter") {
    requireDirector();
    if (!enabled()) throw new LabError("Blocked");
    return assertNative("trade");
  }
  if ((domain==="camp" || domain==="hazard" || domain==="routine") &&
      (game.combat?.started || [...game.combats].some(c=>c.started))) throw new LabError("Blocked");
  if (domain==="camp" || domain==="depth" || domain==="hazard" || domain==="xp" ||
      domain==="routine" && sensitiveRoutine(steps)) return requireDirector();
  if (domain!=="trade" && domain!=="craft") {checkGM();return;}
  if (domain==="craft" ? !game.settings.get(scope,"crafting") :
    !game.settings.get(scope,"economy") || game.settings.get(scope,"externalTrade")) throw new LabError("Blocked");
}
function stable(x:unknown):unknown {
  if (Array.isArray(x)) return x.map(stable);
  if (x && typeof x==="object") return Object.fromEntries(Object.entries(x).sort(([a],[b])=>a.localeCompare(b))
    .map(([k,v])=>[k,stable(v)]));
  return x;
}
export const equal=(a:unknown,b:unknown)=>JSON.stringify(stable(a))===JSON.stringify(stable(b));
const stableGuard="stableGuard";
function guardedVitals(actor:Actor) {
  const {hp,nonlethal,survival,abilityDamage,abilityDrain,negativeLevels}=actor.system;
  const {stable,dead,bleed}=survival;
  return {hp:{value:hp.value,temp:hp.temp},nonlethal,survival:{stable,dead,bleed},abilityDamage,abilityDrain,negativeLevels};
}
function vitalsStamp(actor:Actor) {
  const con=timers(actor).filter(conTimer).sort((a,b)=>a.id.localeCompare(b.id));
  return digest(stable([actor.uuid,guardedVitals(actor),con,actor.getFlag(scope,stableGuard)]));
}

// Damage followed by equal healing can recreate the exact same snapshot.
// Clear the marker in the same write as a vital change, not on unrelated timer edits.
export function invalidateStableGuard(actor:Actor,changes:object) {
  const guard=actor.getFlag(scope,stableGuard);
  if (!guard && game.user.isGM) return;
  const fields=foundry.utils.flattenObject(changes);
  if (!game.user.isGM && Object.keys(fields).some(path=>
    path.replace(/(?:==|-=)/g,"")===`flags.${scope}.${stableGuard}`)) return false;
  if (!guard) return;
  const before=foundry.utils.flattenObject({system:guardedVitals(actor)});
  if (Object.entries(fields).some(([path,value])=>{
    const key=path.replace(/(?:==|-=)/g,"");
    return Object.hasOwn(before,key) && value!==before[key];
  })) foundry.utils.setProperty(changes,`flags.${scope}.-=${stableGuard}`,null);
}
export function account(id:string) {
  const a=game.actors.get(id);
  if (!a || a.isToken) throw fail();
  return a;
}
export function assertInventory(actor:Actor) {
  if (actor.type==="hazard" || actor.system.venue==="market") throw new LabError("Blocked");
}
function normalized(system:object) {
  const values:Record<string,unknown>={...system};
  delete values.identifySkill;
  return values;
}
export function goods(item:foundry.documents.Item):Goods {
  if (item.type!=="gear") throw fail();
  const system=normalized(item.toObject().system);
  const flags=goodsFlags({
    tradeGood:item.getFlag?.(scope,"tradeGood")===true?true:undefined,
    techniqueUses:inventoryUses(item)
  });
  return {name:item.name,img:item.img,system,...(flags && {flags})};
}
function goodsFlags(raw:Goods["flags"]):Goods["flags"] {
  const tradeGood=raw?.tradeGood===true?true:undefined,techniqueUses=physicalUses(raw?.techniqueUses);
  return tradeGood || techniqueUses?{...(tradeGood && {tradeGood}),...(techniqueUses && {techniqueUses})}:undefined;
}
// Earlier receipts predate the optional display fields. Never ignore a populated field.
export function sameGoods(a:Goods|null,b:Goods|null) {
  const image=(g:Goods|null)=>g && {name:g.name,img:g.img,flags:goodsFlags(g.flags),system:{contentId:"",summary:"",technique:null,details:null,
    identified:true,unidentifiedName:"",identifyDC:null,seal:"",fxPreset:null,
    sourceBook:null,sourcePack:"",sourcePage:"",...normalized(g.system)}};
  return equal(image(a),image(b));
}
export function walletStep(a:Actor,delta:number):Step {
  const before={...a.system.wallet};
  return {kind:"wallet",actor:a.id,before,after:walletAfter(before,delta)};
}
export function quantityStep(a:Actor,id:string,delta:number,reserve="",release=""):Extract<Step,{kind:"item"}> {
  const item=a.items.get(id);
  if (!item || item.system.identified===false || item.system.equipped || (item.system.reserved??"")!==release) throw fail();
  const quantity=item.system.quantity+delta;
  if (!Number.isSafeInteger(quantity) || quantity<0 || quantity>1_000_000) throw fail();
  if (delta<0) requireWholeGear(item,-delta);
  const before=goods(item);
  return {kind:"item",actor:a.id,id,before,after:{...before,system:{...before.system,quantity,reserved:reserve}}};
}
export function addGoods(actor:Actor,product:Goods):Step {
  return {kind:"item",actor:actor.id,id:foundry.utils.randomID(),before:null,after:product};
}
type ItemStep=Extract<Step,{kind:"item"}>;
export function sealRoute(from:Actor,to:Actor) {
  const loot=(a:Actor)=>(a.type==="loot" || a.type==="npc") && a.system.venue==="loot" && !a.hasPlayerOwner;
  const pc=(a:Actor)=>a.type==="character" && a.system.venue!=="market" && !a.system.bond && !a.system.masterLink;
  return !from.isToken && !to.isToken && (loot(from) && pc(to) || pc(from) && loot(to) ||
    loot(from) && loot(to) && to.type==="loot" && enabled() && roster().vault===to.id);
}
function sealOf(g:Goods|null) {
  return g?.system.identified===false?g.system.seal:undefined;
}
function sealMove(steps:Step[],key:string,prior:ItemStep) {
  const relevant=steps.filter((s):s is ItemStep=>s.kind==="item" && (sealOf(s.before)===key || sealOf(s.after)===key));
  const [out,incoming]=relevant;
  if (relevant.length!==2 || out.actor!==prior.actor || out.id!==prior.id || out.after!==null ||
      incoming.before!==null || incoming.actor===out.actor || !sameGoods(out.before,prior.after) ||
      !sameGoods(out.before,incoming.after)) throw fail();
  return incoming;
}
export function sealCustody(log:Entry[],key:string) {
  const index=log.findIndex(e=>e.phase==="done" && e.mask?.key===key);
  const entry=log[index],initial=entry?.steps[0];
  if (!entry?.mask || initial?.kind!=="item" || sealOf(initial.after)!==key) throw fail();
  let step=initial;
  for (const e of log.slice(index+1)) {
    if (e.phase!=="done") continue;
    if (e.reveal===key) throw fail();
    if (e.steps.some(s=>s.kind==="item" && (sealOf(s.before)===key || sealOf(s.after)===key)))
      step=sealMove(e.steps,key,step);
  }
  return {record:entry.mask,initial,step};
}
export function sold(actor:Actor,key:string) {
  const value=actor.getFlag(scope,`virtualSold.${sku.parse(key)}`)??0;
  if (typeof value!=="number" || !Number.isSafeInteger(value) || value<0 || value>1000000) throw fail();
  return value;
}
function clockRevision() {
  const setting=game.settings.storage.get("world")?.getSetting("core.time");
  if (!setting?.id || setting._stats.modifiedTime==null) throw new LabError("Uncertain");
  return `${setting.id}:${setting._stats.modifiedTime}`;
}
function impactToken(s:Extract<Step,{kind:"impact"}>) {
  requireDirector();
  const token=game.scenes.get(s.scene)?.tokens.get(s.token),actor=token?.actor;
  if (!token || !actor || actor.uuid!==s.uuid || token.actorId!==s.actor || token.actorLink!==s.linked ||
      !token.actorLink && actor.hasPlayerOwner && !issuedSummon(token) ||
      [...game.combats].some(c=>c.started && c.turns.some(p=>p.actor===actor))) throw fail();
  return {token,actor};
}
function matches(s:Step,after:boolean) {
  const a=account(s.actor);
  if (s.kind==="ability") {
    const item=a.items.get(s.key);
    return !!item && (a.system.lastRest??null)===s.rest &&
      digest([item.name,item.system.technique,item.getFlag(scope,"techniqueUses")])===s.stamp &&
      equal(a.getFlag(scope,`techniqueUses.${s.key}`)??null,after?s.after:s.before);
  }
  if (s.kind==="xp") return a.type==="character" && a.system.experience===(after?s.after:s.before);
  if (s.kind==="packing" || s.kind==="packDrops") return (a.getFlag(scope,s.kind)??null)===(after?s.after:s.before);
  if (s.kind==="trap") return trapActor(s).system.hazardKey===(after?s.after:s.before);
  if (s.kind==="impact") {
    const {token,actor}=impactToken(s),{hp,survival}=actor.system;
    if (!s.linked && s.inheritHP!==undefined) {
      const own=token.delta.toObject().system?.hp;
      if (s.inheritHP && token.baseActor?.system.hp.value!==s.before.hp ||
          s.inheritTemp && token.baseActor?.system.hp.temp!==s.before.temp ||
          (own?.value===undefined)!==(s.inheritHP && (!after || s.before.hp===s.after.hp)) ||
          (own?.temp===undefined)!==(s.inheritTemp && (!after || s.before.temp===s.after.temp))) return false;
    }
    return equal({hp:hp.value,temp:hp.temp,stable:survival.stable,...(survival.dead && {dead:true})},after?s.after:s.before);
  }
  if (s.kind==="clock") {
    if (game.time.worldTime!==(after?s.after:s.before)) return false;
    return s.proof?s.proof.revision===clockRevision():!after;
  }
  if (s.kind==="care") return equal(image(a,!!s.before.daily,s.before.tempHP!==undefined,!!s.before.timers),after?s.after:s.before);
  if (s.kind==="timed") {
    const current=timers(a);
    return s.after.every(t=>{
      const actual=current.find(v=>v.id===t.id);
      return after?(actual?equal(actual,t):t.end<=game.time.worldTime):!actual;
    });
  }
  if (s.kind==="item") {
    const item=a.items.get(s.id);
    return sameGoods(item?goods(item):null,after?s.after:s.before);
  }
  const current=s.kind==="stock"?sold(a,s.key):s.kind==="wallet"?{...a.system.wallet}:a.system.spellSlots[s.key]?.spent;
  return equal(current,after?s.after:s.before);
}
function verify(s:Step,after:boolean) {
  if (!matches(s,after)) throw fail();
}
function stepKey(s:Step) {
  return `${s.actor}:${s.kind}:${s.kind==="item"?s.id:"key" in s?s.key:""}`;
}
// Work from final ledger images, not individual order lines: a sale can coalesce rows.
function clearEmptyLoads(steps:Step[]) {
  const affected=new Set(steps.filter(s=>s.kind==="wallet" || s.kind==="item").map(s=>s.actor));
  for (const actor of affected) {
    const a=account(actor);
    if (a.type!=="loot" || typeof a.getFlag?.(scope,"packing")!=="string" || actor!==roster().vault) continue;
    const existing=steps.find(s=>s.actor===actor && s.kind==="packing");
    const before=String(a.getFlag(scope,"packing"));
    const pack=readPacking(existing?.kind==="packing"?existing.after:before);
    const empty=new Set<string>();
    for (const s of steps) if (s.actor===actor) {
      if (s.kind==="wallet" && (!total(s.before) || !total(s.after))) empty.add("coins");
      if (s.kind==="item" && !s.after?.system.quantity) empty.add(s.id);
    }
    if (![...empty].some(k=>pack.places[k] || pack.origins[k])) continue;
    for (const key of empty) {delete pack.places[key];delete pack.origins[key];}
    if (existing?.kind==="packing") existing.after=JSON.stringify(pack);
    else {
      pack.revision=foundry.utils.randomID();
      steps.push({actor,kind:"packing",before,after:JSON.stringify(pack)});
    }
  }
}
function checkDropped({steps,purpose}:Entry) {
  if (loadMode()==="off") return;
  // Only the explicit GM recovery pairs the drop marker and its allocations without moving inventory.
  if (purpose==="quarter" && steps.length===2 && steps[0].kind==="packDrops" &&
      steps[1].kind==="packing" && steps[0].actor===steps[1].actor) return;
  const affected=new Set(steps.filter(s=>s.kind==="packing" || s.kind==="wallet" || s.kind==="item").map(s=>s.actor));
  for (const actor of affected) {
    const a=account(actor);
    if (a.type!=="loot" || typeof a.getFlag?.(scope,"packDrops")!=="string") continue;
    const down=new Set(Object.keys(dropped(a).actors));
    if (!down.size) continue;
    const change=steps.find(s=>s.actor===actor && s.kind==="packing");
    const x=change?.kind==="packing"?readPacking(change.before).places:packing(a).places;
    const y=change?.kind==="packing"?readPacking(change.after).places:x;
    // Compare each assignment with the inventory on its own side, including during undo.
    const unchanged=weights(a);
    for (const s of steps) {
      if (s.actor!==actor || s.kind!=="wallet" && s.kind!=="item") continue;
      const key=s.kind==="wallet"?"coins":s.id;
      unchanged.delete(key);
      const carried=(g:Goods|null)=>!!g?.system.quantity && Math.round(Number(g.system.weight)*100)>0;
      if (down.has(x[key]) && (s.kind==="wallet"?total(s.before)>0:carried(s.before)) ||
          down.has(y[key]) && (s.kind==="wallet"?total(s.after)>0:carried(s.after))) throw new LabError("Blocked");
    }
    for (const [k,n] of unchanged) if (n>0 && x[k]!==y[k] && (down.has(x[k]) || down.has(y[k])))
      throw new LabError("Blocked");
  }
}
function safeActors(steps:Step[]) {
  if (new Set(steps.map(stepKey)).size!==steps.length) throw fail();
  for (const s of steps) {
    account(s.actor);
    if ([...game.combats].some(c=>pending(c) && c.turns.some(t=>t.actor?.id===s.actor))) throw new LabError("Pending");
    if (s.kind==="wallet") {total(s.before);total(s.after);}
    if (s.kind==="xp" && (!Number.isInteger(s.before) || !Number.isInteger(s.after) ||
      s.before<0 || s.after<=s.before || s.after>1_000_000_000)) throw fail();
    if (s.kind==="timed" && (!s.after.length || new Set(s.after.map(t=>t.id)).size!==s.after.length)) throw fail();
    if (s.kind==="stock" && (!sku.safeParse(s.key).success || !Number.isSafeInteger(s.before) ||
        !Number.isSafeInteger(s.after) || s.before<0 || s.after<=s.before || s.after>1000000)) throw fail();
    if (s.kind==="spell" && !/^(bard|cleric|druid|paladin|ranger|sorcerer|wizard)-[0-9]$/.test(s.key)) throw fail();
    if (s.kind==="item") {
      if (!/^[a-zA-Z0-9]{16}$/.test(s.id)) throw fail();
      for (const g of [s.before,s.after]) if (g?.flags && !equal(g.flags,goodsFlags(g.flags)??{})) throw fail();
    }
  }
}
function marker(e:Entry,index:number,reverse:boolean) {
  return `${e.id}:${index}:${reverse?"undo":"apply"}`;
}
function landed(e:Entry,index:number,reverse:boolean) {
  const s=e.steps[index];
  const value=reverse?s.before:s.after;
  if (!matches(s,!reverse)) return false;
  if (s.kind==="clock") return s.proof?.marker===marker(e,index,reverse);
  if (value===null) return true;
  const a=account(s.actor);
  const owner=s.kind==="item"?a.items.get(s.id):s.kind==="impact"?impactToken(s).actor:a;
  return owner?.getFlag(scope,"financeStep")===marker(e,index,reverse);
}
async function apply(e:Entry,index:number,reverse:boolean) {
  const s=e.steps[index];
  checkGM();
  if (reverse) verify(s,true);
  const actor=account(s.actor);
  const proof=marker(e,index,reverse);
  const mark={[`flags.${scope}.financeStep`]:proof};
  let saved;
  if (s.kind==="clock") {
    if (reverse && s.proof?.marker!==marker(e,index,false)) throw fail();
    const delta=(reverse?-1:1)*(s.after-s.before),target=reverse?s.before:s.after;
    const nonce=foundry.utils.randomID();
    let revision:string|undefined;
    // Matching seconds alone do not prove the camp owns this clock change.
    const hook=Hooks.on("updateWorldTime",(time:number,amount:number,options:{campMarker?:string},user:string)=>{
      if (user===game.user.id && time===target && amount===delta && options?.campMarker===nonce)
        revision=clockRevision();
    });
    try {await game.time.advance(delta,{rebornClock:true,campMarker:nonce});}
    finally {Hooks.off("updateWorldTime",hook);}
    assertNative("camp");
    if (!revision || revision!==clockRevision() || game.time.worldTime!==target) throw new LabError("Uncertain");
    s.proof={marker:proof,revision};
    return;
  }
  if (s.kind==="trap") saved=await changeTrap(s,reverse,proof);
  else if (s.kind==="xp") saved=await actor.update({...mark,"system.experience":reverse?s.before:s.after});
  else if (s.kind==="impact") {
    const {token,actor:recipient}=impactToken(s),v=reverse?s.before:s.after;
    const patch:Record<string,unknown>={...mark,[`flags.${scope}.labHead`]:null,[`flags.${scope}.m1Head`]:null};
    if (s.before.stable!==s.after.stable) patch["system.survival.stable"]=v.stable;
    if (s.before.dead!==s.after.dead) patch[v.dead?"system.survival.dead":"system.survival.-=dead"]=v.dead??null;
    for (const field of ["value","temp"] as const) {
      const k=field==="value"?"hp":"temp";
      if (s.before[k]===s.after[k]) continue;
      const inherit=reverse && !s.linked && (field==="value"?s.inheritHP:s.inheritTemp);
      patch[`system.hp.${inherit?"-=":""}${field}`]=inherit?null:v[k];
    }
    saved=await writeHealth(token,recipient,patch);
  }
  else if (s.kind==="ability") {
    const value=reverse?s.before:s.after;
    saved=await actor.update({...mark,[`flags.${scope}.techniqueUses.${value===null?"-=":"=="}${s.key}`]:value});
  }
  else if (s.kind==="care") {
    saved=await actor.update({...mark,...carePatch(reverse?s.before:s.after),
      [`flags.${scope}.labHead`]:null,[`flags.${scope}.m1Head`]:null});
  }
  else if (s.kind==="packing" || s.kind==="packDrops") saved=await writePack(actor,s.kind,reverse?s.before:s.after,proof);
  else if (s.kind==="wallet") {
    walletWrite={actor,proof};
    try { saved=await actor.update({...mark,"system.wallet":reverse?s.before:s.after}); }
    finally { walletWrite=undefined; }
  }
  else if (s.kind==="spell") saved=await actor.update({...mark,[`system.spellSlots.${s.key}.spent`]:reverse?s.before:s.after});
  else if (s.kind==="timed") {
    const current=timers(actor);
    const ids=new Set(s.after.map(t=>t.id));
    const entries=reverse?current.filter(t=>!ids.has(t.id)):current.concat(s.after);
    if (entries.length>100) throw fail();
    const restore=reverse && typeof s.stableRevision==="string" && s.stableRevision.length>0 &&
      vitalsStamp(actor)===s.stableRevision;
    const update=timerUpdate(actor,entries,restore?s.stableHP:undefined);
    const lifted=update.patch["system.hp.value"];
    const guard=!reverse && s.stableHP!==undefined && typeof lifted==="number" && lifted>=0?
      foundry.utils.randomID():undefined;
    if (guard) update.patch[`flags.${scope}.${stableGuard}`]=guard;
    saved=await actor.update({...mark,...update.patch});
    if (!update.verified(actor) || guard && actor.getFlag(scope,stableGuard)!==guard) throw new LabError("Uncertain");
    if (!reverse && s.stableHP!==undefined) s.stableRevision=vitalsStamp(actor);
  }
  else if (s.kind==="stock") {
    const path=`flags.${scope}.virtualSold.${s.key}`,value=reverse?s.before:s.after;
    stockWrite={actor,proof,path,value};
    try { saved=await actor.update({...mark,[path]:value}); }
    finally { stockWrite=undefined; }
  }
  else {
    const value=reverse?s.before:s.after;
    const flags=goodsFlags(value?.flags);
    applying=s;
    try {
      if (!value) saved=(await actor.deleteEmbeddedDocuments("Item",[s.id],{rebornLedger:true}))[0];
      else if (!actor.items.get(s.id)) saved=(await actor.createEmbeddedDocuments("Item",
        [{name:value.name,img:value.img,system:normalized(value.system),_id:s.id,type:"gear",
          flags:{[scope]:{...flags,financeStep:proof}}}],{keepId:true,rebornLedger:true}))[0];
      else {
        const item=actor.items.get(s.id)!;
        const prior=goodsFlags((reverse?s.after:s.before)?.flags);
        const patch:Record<string,unknown>={...mark,name:value.name,img:value.img,"==system":normalized(value.system)};
        for (const k of ["tradeGood","techniqueUses"] as const) {
          if (equal(item.getFlag?.(scope,k),flags?.[k]) ||
              !prior?.[k] && !flags?.[k] && value.system.identified!==false) continue;
          patch[`flags.${scope}.${flags?.[k]===undefined?"-=":""}${k}`]=flags?.[k]??null;
        }
        saved=await item.update(patch,{rebornLedger:true});
      }
    } finally { applying=undefined; }
  }
  if (!saved || !landed(e,index,reverse)) throw new LabError("Uncertain");
}

function validPack(p:Register) {
  return p.documentName==="JournalEntry" && p.metadata.packageType==="world" && !p.locked &&
    p.ownership?.PLAYER==="NONE" && p.ownership.TRUSTED==="NONE" &&
    ![...game.users.values()].some(u=>!u.isGM && p.testUserPermission(u,"LIMITED"));
}
function existing() {
  const p=game.packs.get(collection);
  if (!p) return;
  if (!validPack(p)) throw new LabError("Unavailable");
  return p;
}
async function book(create:boolean):Promise<Book|undefined> {
  checkGM();
  let pack:Register|undefined=existing();
  if (!pack && create) {
    const ownership={PLAYER:"NONE",TRUSTED:"NONE",ASSISTANT:"NONE"};
    pack=await foundry.documents.collections.CompendiumCollection.createCompendium({
      name:"rebornledger",label:"Reborn · GM ledger",type:"JournalEntry",ownership
    });
    try {
      if (!validPack(pack)) {checkGM();await pack.configure({ownership,locked:false});}
      if (!validPack(pack) || existing()!==pack) throw new LabError("Unavailable");
    } catch (error) {
      if (!pack.index.size && !pack.folders.size && game.packs.get(collection)===pack) {
        checkGM();await pack.deleteCompendium();
      }
      throw error;
    }
  }
  if (!pack) return;
  if (writing.has(pack)) throw new LabError("Pending");
  let doc:Book|undefined;
  if (uncertain.has(pack)) {
    // Only one reconciliation may replace the cached image after a lost acknowledgement.
    beginWrite(pack);
    try {
      const epoch=writerEpoch(),[fresh]=await pack.getDocuments({_id:bookId});
      checkGM();
      if (epoch!==writerEpoch() || existing()!==pack || (!fresh && loaded.get(pack))) throw new LabError("Uncertain");
      if (fresh) {
        records(fresh);
        pack.set(bookId,fresh);
      }
      doc=fresh;
      uncertain.delete(pack);
    } finally { writing.delete(pack); }
  } else {
    const revision=revisions.get(pack);
    try {
      doc=await pack.getDocument(bookId);
    } catch (error) {
      uncertain.add(pack);
      console.error("PF1 Reborn | Ledger read failed",error);
      throw new LabError("Uncertain");
    }
    // A delayed read must not replace a newer receipt, even after the write finished.
    if (revisions.get(pack)!==revision) {
      if ((pack.get?.(bookId)??null)!==(loaded.get(pack)??null)) uncertain.add(pack);
      throw new LabError("Pending");
    }
    if (writing.has(pack) || uncertain.has(pack)) throw new LabError("Pending");
    if (existing()!==pack || (!doc && loaded.get(pack))) {
      uncertain.add(pack);
      throw new LabError("Uncertain");
    }
  }
  loaded.set(pack,doc??null);
  if (doc || !create) return doc;
  checkGM();
  beginWrite(pack);
  try {
    const created=await foundry.documents.JournalEntry.create({_id:bookId,name:"P4 · Ledger v1",ownership:{default:0},flags:{[scope]:{[key]:[]}}},
      {pack:collection,keepId:true});
    if (!created) throw new LabError("Uncertain");
    loaded.set(pack,created);
    return created;
  } catch (error) {
    uncertain.add(pack);
    throw error;
  } finally { writing.delete(pack); }
}
function records(doc:Book) {
  const rows=doc.getFlag(scope,key);
  if (!Array.isArray(rows)) throw new LabError("Uncertain");
  const log=structuredClone(rows);
  // A 1.5.5 no-cost exploration receipt is still a replay guard, not an undo target.
  for (const e of log) if (e.purpose==="routine" && e.phase==="done" && !e.steps.length) e.phase="undone";
  for (const e of log) if (!e.version) {
    for (const s of e.steps) if (s.kind==="item") {
      if (s.before) s.before.system.reserved??="";
      if (s.after) s.after.system.reserved??="";
    }
  }
  return log;
}
async function ledgerBook(create:boolean) {
  const doc=await book(create);
  const rows=doc?.getFlag(scope,key);
  const director=rows?.some(e=>e.purpose==="xp" || e.purpose==="camp" || e.purpose==="depth" || e.purpose==="hazard" ||
    e.purpose==="quarter" || e.purpose==="routine" && sensitiveRoutine(e.steps));
  if (director || rows?.some(e=>e.mask)) {
    if (director) requireDirector();
    await restrictAssistant();
    if (director) requireDirector();
    if (existing()?.ownership.ASSISTANT!=="NONE") throw new LabError("Unavailable");
  }
  return doc;
}
export async function ledger() {
  const doc=await ledgerBook(false);
  checkGM();
  return doc?records(doc):[];
}
export async function passageReceipt(value?:string|null) {
  return privateRecord("passageV1",value);
}
export async function prepRecord(value?:string) {
  return privateRecord("prepV1",value);
}
export function auditRecord(value?:string) {
  return privateRecord("auditV1",value);
}
export async function formRecord(value?:string|null) {
  requireDirector();
  return privateRecord("formsV1",value);
}
async function privateRecord(field:"passageV1"|"prepV1"|"auditV1"|"formsV1"|"archives"|"corrections",value?:string|null) {
  const epoch=writerEpoch();
  const doc=field==="passageV1" || field==="prepV1"?await book(value!==undefined):await restrictedBook(value!==undefined);
  checkGM();
  if (epoch!==writerEpoch()) throw new LabError("Conflict");
  const current=doc?.getFlag(scope,field)??null;
  if (value===undefined || value===current) return current;
  if (!doc) throw new LabError("Uncertain");
  await writeBook(doc,{[`flags.${scope}.${field}`]:value},()=>(doc.getFlag(scope,field)??null)===value);
  return value;
}
async function restrictAssistant() {
  checkGM();
  const pack=existing();
  if (pack && pack.ownership.ASSISTANT!=="NONE") {
    await pack.configure({ownership:{PLAYER:"NONE",TRUSTED:"NONE",ASSISTANT:"NONE"},locked:false});
    checkGM();
    if (existing()?.ownership.ASSISTANT!=="NONE") throw new LabError("Unavailable");
  }
}
async function restrictedBook(create:boolean) {
  await restrictAssistant();
  const doc=await book(create);
  if (create) await restrictAssistant();
  return doc;
}
export async function hazardRecord(id:string,value?:string) {
  requireDirector();
  if (!/^[a-zA-Z0-9]{32}$/.test(id)) throw fail();
  // A hazard snapshot is immutable. Sheet redraws can coincide with the next
  // P4 cursor write; reading this key must not replace the mutable ledger.
  const pack=existing();
  if (value===undefined && pack?.ownership.ASSISTANT==="NONE" && !uncertain.has(pack)) {
    const saved=loaded.get(pack)?.getFlag(scope,"hazards")?.[id];
    if (saved) return saved;
  }
  const doc=await restrictedBook(value!==undefined);
  requireDirector();
  if (!doc || existing()?.ownership.ASSISTANT!=="NONE") throw fail();
  const read=()=>doc.getFlag(scope,"hazards")?.[id];
  if (value!==undefined) {
    if (read()!==undefined) throw fail();
    await writeBook(doc,{[`flags.${scope}.hazards.${id}`]:value},()=>read()===value);
  }
  requireDirector();
  const raw=read();
  if (!raw) throw new LabError("Unavailable");
  return raw;
}
export async function combatPrivate(id?:string,value?:string) {
  const doc=await restrictedBook(id!==undefined);
  checkGM();
  if (id!==undefined) {
    if (!/^[a-zA-Z0-9]{32}$/.test(id) || !doc || !value || !existing()) throw new LabError("Conflict");
    const old=doc.getFlag(scope,"combatPrivate")?.[id];
    if (old!==undefined && old!==value) throw new LabError("Conflict");
    if (!old) await writeBook(doc,{[`flags.${scope}.combatPrivate.${id}`]:value},
      ()=>doc.getFlag(scope,"combatPrivate")?.[id]===value);
    checkGM();
    if (existing()?.ownership.ASSISTANT!=="NONE") throw new LabError("Unavailable");
  }
  return doc?.getFlag(scope,"combatPrivate")??{};
}

export async function opsRecord(field:"archives"|"corrections",value?:string|null) {
  requireDirector();
  return privateRecord(field,value);
}

const recordId=/^[A-Za-z0-9]{16}$/;
async function combatStore(combatId:string,create=false) {
  requireDirector();
  if (!recordId.test(combatId)) throw new LabError("Invalid");
  const epoch=writerEpoch(),doc=await restrictedBook(create);
  requireDirector();
  if (epoch!==writerEpoch() || doc && existing()?.ownership.ASSISTANT!=="NONE") throw new LabError("Unavailable");
  return doc;
}

// Card keys deliberately cannot be mistaken for immutable 32-character receipts.
export async function cardRecords(combatId:string) {
  const doc=await combatStore(combatId),prefix=`card_${combatId}_`;
  const records:Record<string,string>={};
  for (const [key,value] of Object.entries(doc?.getFlag(scope,"combatPrivate")??{})) {
    if (!key.startsWith(prefix)) continue;
    const id=key.slice(prefix.length);
    if (!recordId.test(id) || typeof value!=="string") throw new LabError("Uncertain");
    records[id]=value;
  }
  return records;
}
export async function saveCardRecord(combatId:string,messageId:string,value:string|null) {
  if (!recordId.test(messageId)) throw new LabError("Invalid");
  const doc=await combatStore(combatId,true),key=`card_${combatId}_${messageId}`;
  if (!doc) throw new LabError("Uncertain");
  const matches=()=>(doc.getFlag(scope,"combatPrivate")?.[key]??null)===value;
  // New target facts can yield identical preview text. Foundry returns no document for an empty diff.
  if (!matches()) await writeBook(doc,{[`flags.${scope}.combatPrivate.${value===null?"-=":""}${key}`]:value},matches);
}
export async function pruneCombatPrivate(combatId:string,finalized:ReadonlyMap<string,{before:string;after:string}>,
                                         expected:readonly {id:string;raw:string}[]) {
  const doc=await combatStore(combatId);
  if (!doc) throw new LabError("Uncertain");
  const current=doc.getFlag(scope,"combatPrivate")??{};
  const keys=Object.keys(current)
    .filter(k=>k.startsWith(combatId) && recordId.test(k.slice(16)));
  if (!keys.length || keys.length!==expected.length || expected.some(r=>current[combatId+r.id]!==r.raw))
    throw new LabError("Conflict");
  // Commit terminal cursors and remove the supporting receipts in the same journal update.
  const patch:Record<string,unknown>=Object.fromEntries(keys.map(k=>[`flags.${scope}.combatPrivate.-=${k}`,null]));
  for (const [id,{before,after}] of finalized) {
    const key=`card_${combatId}_${id}`;
    if (!recordId.test(id) || current[key]!==before) throw new LabError("Conflict");
    patch[`flags.${scope}.combatPrivate.${key}`]=after;
  }
  await writeBook(doc,patch,()=>{
    const saved=doc.getFlag(scope,"combatPrivate")??{};
    return keys.every(k=>saved[k]===undefined) &&
      [...finalized].every(([id,r])=>saved[`card_${combatId}_${id}`]===r.after);
  });
}
export function jobs(log:Entry[]) {
  const list=new Map<string,Job>();
  for (const e of log) if (e.phase==="done" && e.job) list.set(e.job.id,e.job);
  return [...list.values()];
}
export function interrupted(log:Entry[]) {
  return log.some(e=>e.phase==="applying" || e.phase==="undoing");
}
// Foundry pre-Setting hooks are synchronous. An unread or uncertain ledger is not evidence of a clean handoff.
export function allowHandoff() {
  const pack=existing();
  if (!pack) return true;
  if (writing.has(pack) || uncertain.has(pack) || !loaded.has(pack)) return false;
  const doc=pack.get?.(bookId)??loaded.get(pack);
  return !doc || !interrupted(records(doc));
}
export function invalidateHandoff() {
  const pack=game.packs.get(collection);
  if (!pack) return;
  revisions.set(pack,(revisions.get(pack)??0)+1);
  uncertain.add(pack);
}
export async function ensureSettled() {
  checkGM();
  if (game.packs?.get(collection) && interrupted(await ledger())) throw new LabError("Pending");
  checkGM();
}
async function writeBook(doc:Book,patch:Record<string,unknown>,verified:()=>boolean) {
  checkGM();
  const pack=existing();
  if (!pack || uncertain.has(pack) || loaded.get(pack)!==doc) throw new LabError("Uncertain");
  if (writing.has(pack)) throw new LabError("Pending");
  beginWrite(pack);
  try {
    // Clients without the GM pack cannot resolve its documents. A new writer
    // already reloads the authoritative book through invalidateHandoff().
    if (!await doc.update(patch,{broadcast:false}) || !verified()) throw new LabError("Uncertain");
  } catch (error) {
    uncertain.add(pack);
    throw error;
  } finally { writing.delete(pack); }
}
function persist(doc:Book,log:Entry[]) {
  return writeBook(doc,{[`flags.${scope}.${key}`]:log},()=>equal(records(doc),log));
}

// Attempts belong to the seal, not a document or an undoable transaction.
export async function identifyInTurn(adjudicate:(log:Entry[])=>Promise<void>) {
  const doc=await restrictedBook(false);
  if (!doc) throw fail();
  const log=records(doc);
  if (interrupted(log)) throw new LabError("Pending");
  await adjudicate(log);
  checkGM();
  await persist(doc,log);
}

// One designated writer. Reserve before touching inventory; a failed or
// uncertain write must be reconciled against both images, never replayed.
export async function commit(domain:Domain,request:string|undefined,build:(log:Entry[])=>Draft) {
  await turnWrite(()=>commitInTurn(domain,request,build));
}

// The world clock already holds the same single-writer lock across all domains.
export async function commitInTurn(domain:Domain,request:string|undefined,build:(log:Entry[])=>Draft) {
    checkGM(); assertNative(domain);
    const extra=domain!=="trade" && domain!=="craft";
    const doc=await (extra?restrictedBook(true):ledgerBook(true));
    if (!doc) throw fail();
    const log=records(doc);
    if (interrupted(log)) throw new LabError("Pending");
    const claims=doc.getFlag(scope,"routineClaims")??{};
    if (request && (Object.hasOwn(claims,request) || log.some(e=>e.request===request))) throw new LabError("Duplicate");
    checkGM(); assertNative(domain);
    const {deal,validateStep,...draft}=build(log);
    if (draft.ammo && (domain!=="depth" || !request || draft.steps.length!==1 || draft.steps[0].kind!=="item" ||
        draft.steps[0].id!==draft.ammo.itemId || !Number.isInteger(draft.ammo.count) ||
        draft.ammo.count<1 || draft.ammo.count>24)) throw new LabError("Invalid");
    assertNative(domain,draft.steps);
    if (domain==="routine" && !draft.steps.length) {
      validateStep?.(0);
      if (request) {
        requireDirector();
        if (!/^[a-zA-Z0-9]{16}$/.test(request)) throw fail();
        // Keep only opaque IDs, beyond the five-minute lifetime of a request.
        const now=Date.now();
        const next=Object.fromEntries(Object.entries(claims).filter(([,t])=>t>=now-600000));
        next[request]=now;
        await writeBook(doc,{[`flags.${scope}.==routineClaims`]:next},()=>equal(doc.getFlag(scope,"routineClaims"),next));
      }
      return;
    }
    const e:Entry={...draft,...(extra && {purpose:domain}),version:1,id:foundry.utils.randomID(),gm:game.user.id,time:game.time.worldTime,
      ...(request && {request}),phase:draft.steps.length?"applying":"done",cursor:0};
    if (domain==="trade" || domain==="quarter" || domain==="craft") clearEmptyLoads(e.steps);
    safeActors(e.steps);
    checkDropped(e);
    if (e.steps.some(s=>(s.kind==="trap" || s.kind==="impact")!==(domain==="hazard") ||
        (s.kind==="xp")!==(domain==="xp") ||
        s.kind==="packDrops" && (domain!=="quarter" || s.actor!==roster().vault) ||
        s.kind==="packing" && (!chest(account(s.actor)) || !(domain==="trade" ||
          domain==="quarter" && s.actor===roster().vault ||
          domain==="craft" && e.job?.funding===s.actor)) ||
        s.kind==="timed" && domain!=="routine" ||
        s.kind==="ability" && (domain!=="routine" || !/^[a-zA-Z0-9]{16}$/.test(s.key)) ||
        s.kind==="clock" && (domain!=="camp" || s.after-s.before!==28800 || !Number.isFinite(s.before)) ||
        s.kind==="care" && (domain!=="camp" && domain!=="depth" && (domain!=="routine" || !!s.before.daily) ||
          !!s.before.daily!==!!s.after.daily || !!s.before.timers!==!!s.after.timers || s.before.timers && domain!=="routine" ||
          (s.before.tempHP===undefined)!==(s.after.tempHP===undefined))) ||
        (e.mask || e.reveal) && domain!=="identify") throw fail();
    for (const s of e.steps) if (s.kind!=="stock" && s.kind!=="trap") assertInventory(account(s.actor));
    if (domain!=="identify" || !e.mask && !e.reveal) {
      const keys=new Set(e.steps.flatMap(s=>s.kind==="item"
        ?[s.before,s.after].filter(g=>g?.system.identified===false).map(sealOf):[]));
      for (const k of keys) {
        if (typeof k!=="string" || !/^[a-zA-Z0-9]{16}$/.test(k) ||
            domain!=="quarter" && (domain!=="trade" || e.steps.filter(s=>s.kind!=="packing").length!==2)) throw new LabError("Blocked");
        const {step}=sealCustody(log,k),next=sealMove(e.steps,k,step);
        if (!sealRoute(account(step.actor),account(next.actor))) throw new LabError("Blocked");
      }
    }
    for (const s of e.steps) if (s.kind==="item" && s.after) {
      const j=e.job;
      if (domain==="craft" && j?.state==="cancelled" && !j.hours && j.actor===s.actor &&
          j.material?.id===s.id && s.before?.system.reserved===j.id && j.materialImage &&
          sameGoods(s.after,j.materialImage)) continue;
      // A reserved base is stored at quantity zero. Releasing it restores existing ownership.
      const prior=domain==="craft" && j?.actor===s.actor && j.original?.id===s.id &&
        s.before?.system.reserved===j.id && !s.after.system.reserved ? j.original.goods : s.before;
      if (restricted(additions(prior?itemRefs(prior.system):[],itemRefs(s.after.system))).length)
        throw new LabError("Blocked");
    }
    for (const s of e.steps) {
      verify(s,false);
      if (s.kind==="timed" && s.after.some(t=>t.conHP!==undefined)) {
        const {hp,survival}=account(s.actor).system;
        if (hp.value<0 && survival.stable) s.stableHP=hp.value;
      }
    }
    log.push(e);
    await persist(doc,log);
    if (!e.steps.length) {economy(e,deal);return;}
    const completed:Entry={...e,phase:"done",cursor:e.steps.length};
    let confirmedPrefix:number|undefined;
    let splitConflict=false;
    const validate=()=>{
      try {validateStep?.(e.cursor);}
      catch (error) {
        splitConflict=domain==="trade" && deal==="split" && error instanceof LabError && error.code==="Conflict";
        throw error;
      }
    };
    try {
      for (const [index,step] of e.steps.entries()) {
        // Until dispatch, neither a rejected guard nor a changed before-image
        // can have written this step. A lost acknowledgement is different.
        confirmedPrefix=index;
        assertNative(domain,e.steps);
        validate();
        verify(step,false);
        confirmedPrefix=undefined;
        await apply(e,index,false);
        e.cursor++;
        confirmedPrefix=e.cursor;
        await persist(doc,log);
      }
      validate();
      for (const s of e.steps) verify(s,true);
      await persist(doc,[...log.slice(0,-1),completed]);
    } catch (error) {
      // Compensate only a verified prefix. Lost authority or conflicting images require GM recovery.
      const compensate=domain==="xp" || domain==="routine" || domain==="camp" || domain==="depth" || domain==="hazard" ||
        domain==="quarter" || splitConflict || e.job?.funding || e.steps.some(s=>s.kind==="packing");
      if (confirmedPrefix!==undefined || compensate) {
        try {
          // A rejected final write and a lost acknowledgement have different outcomes.
          const stored=(await ledger()).find(row=>row.id===e.id);
          if (stored?.phase==="done" && equal(stored,completed)) return;
          if (stored?.phase!=="applying") throw fail();
          // If the cursor itself was never saved, reconcile the dispatched step
          // at the stored cursor, not the untouched step after it.
          const behind=compensate && stored.cursor+1===confirmedPrefix && stored.gm===game.user.id;
          await undoInTurn(e.id,behind?undefined:confirmedPrefix);
        }
        catch (recovery) {
          console.warn("Reborn | Batch recovery required",recovery);
          throw new LabError("Uncertain");
        }
      }
      throw error;
    }
    economy(completed,deal);
}

export async function undo(id:string) {
  await turnWrite(()=>undoInTurn(id));
}

// A combat reversal is not permission to undo a more recent purchase. Only
// commute a single verified ammunition debit across unrelated completed steps.
export function refundAmmoInTurn(event:string,verifyOwner:()=>string,dispatch:()=>void,receipt:{itemId?:string;count:number}) {
  return undoInTurn(event,undefined,{verifyOwner,dispatch,receipt});
}
async function deliverReversal(doc:Book,log:Entry[],entry:Entry) {
  if (!needsReversal(entry)) return;
  try {
    if (!await notifyReversal(entry)) return;
  } catch (error) {
    console.warn("PF1 Reborn | Reversal saved; private receipt pending",error);
    ui.notifications.warn(game.i18n.lang==="cn"?"已撤回，私密回执待补发。请由 GM 查询商店订单。":
      "Reversed. Check market orders as GM to retry the private receipt.");
    return;
  }
  entry.reversalSent=true;
  try {await persist(doc,log);}
  catch (error) {
    console.warn("PF1 Reborn | Reversal delivered; marker unconfirmed",error);
    ui.notifications.warn(game.i18n.lang==="cn"?"已撤回并送达私密回执，但送达标记未确认。请查询商店订单核对，无需再次撤回。":
      "Reversed and private receipt delivered. Delivery marker unconfirmed; check market orders instead of reversing again.");
    return false;
  }
}
export async function retryReversals(rows:Entry[]) {
  if (!rows.some(needsReversal)) return;
  await turnWrite(async()=>{
    checkGM();
    const doc=await ledgerBook(false);
    if (!doc) return;
    const log=records(doc);
    if (interrupted(log)) return;
    for (const entry of log) if (needsReversal(entry) && await deliverReversal(doc,log,entry)===false) break;
  });
}
async function undoInTurn(id:string,confirmedPrefix?:number,ammo?:{verifyOwner:()=>string;dispatch:()=>void;receipt:{itemId?:string;count:number}}) {
    const doc=await ledgerBook(false);
    if (!doc && ammo) return;
    if (!doc) throw fail();
    const log=records(doc);
    const top=log.filter(r=>r.phase!=="undone").at(-1);
    const e=ammo?log.find(r=>r.request===id && r.purpose==="depth" && r.steps.length===1 && r.steps[0].kind==="item"):top;
    if (ammo && (!e || e.phase==="undone")) return;
    if (!e || !ammo && e.id!==id) throw fail();
    if (ammo) {
      requireDirector();
      const actor=ammo.verifyOwner();
      const step=e.steps[0];
      if (e.gm!==game.user.id || e.phase!=="done" || step.kind!=="item" || step.actor!==actor || !step.before || !step.after ||
          interrupted(log)) throw new LabError("Blocked");
      // Legacy cards without a stack binding can only undo a legacy top entry.
      if (e.ammo ? e.ammo.itemId!==step.id || e.ammo.itemId!==ammo.receipt.itemId || e.ammo.count!==ammo.receipt.count :
          top!==e || ammo.receipt.itemId!==undefined) throw new LabError("Blocked");
      if (top!==e) {
        const index=log.indexOf(e);
        if (log.slice(index+1).some(r=>r.phase!=="undone" && r.steps.some(s=>s.actor===step.actor &&
            (s.kind==="item" && s.id===step.id || s.kind==="packing" || s.kind==="packDrops"))))
          throw new LabError("Blocked");
        // Keep recovery at the top even if an acknowledgement is lost mid-refund.
        log.push(...log.splice(index,1));
      }
    }
    if (confirmedPrefix!==undefined && (e.phase!=="applying" || e.cursor!==confirmedPrefix || e.gm!==game.user.id)) throw fail();
    if (confirmedPrefix===0) {
      e.phase="undone";
      await persist(doc,log);
      await deliverReversal(doc,log,e);
      return;
    }
    const domain=e.purpose??(e.job?"craft":"trade");
    assertNative(domain,e.steps);
    let n=e.cursor;
    if (e.phase==="applying" && confirmedPrefix===undefined && n<e.steps.length) {
      // Only the next step can be in flight. Do not guess if neither image matches.
      if (landed(e,n,false)) n++;
      else {
        verify(e.steps[n],false);
        // Keep the dispatch under observation even if the GM resumes this rollback later.
        e.uncertainStep=n;
      }
    }
    const limit=e.phase==="applying"?n:e.phase==="undoing"?e.rollbackLimit??e.steps.length:e.steps.length;
    if (!Number.isSafeInteger(n) || !Number.isSafeInteger(limit) || n<0 || n>limit || limit>e.steps.length) throw fail();
    const affected=e.steps.slice(0,limit);
    const recoveries=affected.filter(s=>s.kind==="packDrops");
    const requireActiveVault=()=>{
      if (recoveries.some(s=>s.actor!==roster().vault)) throw new LabError("Blocked");
    };
    requireActiveVault();
    safeActors(affected);
    if (e.phase==="done") checkDropped(e);
    if (e.phase==="undoing" && n && landed(e,n-1,true)) n--;
    for (const [i,s] of affected.entries()) verify(s,i<n);
    ammo?.dispatch();
    if (e.phase!=="undoing" || e.cursor!==n) {
      if (limit<e.steps.length) e.rollbackLimit=limit;
      e.cursor=n;e.phase="undoing";
      await persist(doc,log);
    }
    while (e.cursor>0) {
      assertNative(domain,e.steps);
      requireActiveVault();
      await apply(e,e.cursor-1,true);
      e.cursor--;
      await persist(doc,log);
    }
    for (const s of affected) verify(s,false);
    const {uncertainStep}=e;
    if (uncertainStep!==undefined) {
      if (uncertainStep!==limit || uncertainStep>=e.steps.length || landed(e,uncertainStep,false)) throw fail();
      verify(e.steps[uncertainStep],false);
      delete e.uncertainStep;
    }
    e.phase="undone";
    await persist(doc,log);
    economy(e);
    await deliverReversal(doc,log,e);
}
