import { combatPrivate } from "../economy/ledger";
import { requireDirector, scope, report, writerEpoch } from "./authority";
import { LabError } from "./settlement";
import type { Combat, Event } from "./battle-state";
import { syncSizes } from "../character/size-panel";

// Combat flags replicate to everyone. Expose only anonymous state needed by the HUD.
let cache:Record<string,string>={};
let loading=false;
let generation=0, cacheEpoch:string|undefined;
const refreshed=new EventTarget();
export function afterPrivateRefresh(resume:()=>void,once=true) {
  refreshed.addEventListener("ready",resume,{once});
}
const authorized=()=>typeof game!=="undefined" && game.user?.isGM && game.settings.get(scope,"labGM")===game.user.id;
const eventKey=/^[A-Za-z0-9]{32}$/;
const current=()=>authorized() && cacheEpoch===writerEpoch()?cache:{};

function decode(raw:string,id:string):Event {
  const record=JSON.parse(raw) as Event;
  if (!record || record.id!==id || record.private!==true) throw new LabError("Conflict");
  return record;
}

export async function privateReceiptSnapshot() {
  requireDirector();
  const epoch=writerEpoch();
  const snapshot=await combatPrivate();
  requireDirector();
  if (epoch!==writerEpoch()) throw new LabError("Conflict");
  return Object.entries(snapshot).filter(([key])=>eventKey.test(key)).sort(([a],[b])=>a<b?-1:a>b?1:0)
    .map(([key,raw])=>({combatId:key.slice(0,16),id:key.slice(16),raw}));
}

export function receiptEvent(receipt:{id:string;raw:string}) {
  return decode(receipt.raw,receipt.id);
}

export function projectedLog(c:Combat):Event[] {
  const log=c.getFlag(scope,"events");
  if (log==null) return [];
  if (!Array.isArray(log)) throw new LabError("InvalidTurn");
  return log;
}
export function publicParticipant(p:LabCombatant|undefined|null) {
  return !!p?.actor && !!p.token && !p.hidden && !p.token.hidden && !p.actor.system.secret && !p.actor.prototypeToken?.hidden;
}
export function handledRequest(id:string) {
  return Object.entries(current()).some(([key,raw])=>eventKey.test(key) && decode(raw,key.slice(16)).request===id);
}
export function readyForPrivate(c:Combat) {
  if (!authorized()) return true;
  const log=c.getFlag(scope,"events"), stored=current();
  return !Array.isArray(log) || !log.some(e=>e.private && !stored[c.id+e.id]);
}
export function openEvents(c:Combat):Event[] {
  const stored=current();
  return projectedLog(c).map(e=>{
    if (!e.private || !authorized()) return e;
    const raw=stored[c.id+e.id];
    if (!raw && (loading || !game.ready)) return e;
    if (!raw) throw new LabError("Unavailable");
    return {...decode(raw,e.id),phase:e.phase};
  });
}
export function projected(e:Event,c?:Combat):Event {
  if (!e.private) return e;
  const playerEffects=e.magic?.grants.flatMap(g=>{
    const p=c?.turns.find(p=>p.id===g.subject);
    if (!p?.actor?.hasPlayerOwner || p.hidden || p.token?.hidden || p.actor.system.secret || p.actor.prototypeToken.hidden) return [];
    const bonuses=g.bonuses.filter(b=>["size","critical","speed","halfSpeed","dazed","staggered","extraAttack","negativeLevels"].includes(b.stat))
      .map(b=>({...b,source:e.id}));
    return bonuses.length || g.body || g.condition?[{subject:g.subject,rounds:g.rounds,bonuses,
      ...(g.body && {body:g.body}),...(g.condition && {condition:g.condition})}]:[];
  });
  const owned=(id:string)=>c?.turns.some(p=>p.id===id && p.actor?.hasPlayerOwner && publicParticipant(p));
  const affected=(e.limb?e.targets:[e.source,...e.targets]).filter(owned);
  const cancel=e.cancel?.filter(k=>owned(k.split(":")[1]));
  const area=e.magic?.region && e.magic.plane?{region:e.magic.region,...e.magic.plane}:undefined;
  const window=e.kind==="trigger" && e.order?{id:e.source,prior:e.order.before.current}:undefined;
  const prompt=e.publicReaction && e.phase==="done" && !e.request && !e.veil && !e.reveal &&
    [e.source,...e.targets].every(id=>publicParticipant(c?.turns.find(p=>p.id===id)));
  const stance=e.request && owned(e.source) && (e.stance || e.committedStances?.length);
  return {id:e.id,private:true,gm:e.gm,source:"",targets:[],clock:{round:e.clock.round,turn:e.clock.turn},
    kind:"ruling",changes:[],summary:"GM",phase:e.phase,
    ...(prompt && {reactionSource:e.source}),
    ...(e.kind==="aoo" && owned(e.source) && {spentReaction:e.source,cycle:e.cycle}),
    ...(playerEffects?.length && {playerEffects,clock:e.clock,expiry:e.magic?.end,area}),
    ...(cancel?.length && {cancel}),...(window && {window}),
    ...(e.releasedHolds?.length && {releasedHolds:e.releasedHolds}),
    ...(e.kind==="delay" && {delayed:e.source}),
    ...(e.kind==="grapple" && {held:affected}),...(e.freed && {freed:e.freed.filter(owned)}),
    ...(stance && {source:e.source,clock:{round:e.clock.round,turn:e.clock.turn,
      ...(e.clock.anchor===e.source && {anchor:e.source})},
      ...(e.stance && {stance:{key:e.stance.key,enabled:e.stance.enabled}}),
      ...(e.committedStances?.length && {committedStances:[...e.committedStances]})})};
}
export async function secure(c:Combat,e:Event) {
  if (!e.private) return;
  const epoch=writerEpoch();
  const stored=await combatPrivate(c.id+e.id,JSON.stringify(e));
  if (!authorized() || epoch!==writerEpoch()) throw new LabError("Conflict");
  cache=stored;
  cacheEpoch=epoch;
}
export function initPrivateEvents() {
  const restoreCards=(previous:Record<string,string>)=>{
    const ids=new Set<string>();
    for (const [key,raw] of Object.entries(cache)) {
      if (!eventKey.test(key) || previous[key]===raw) continue;
      let event:Event;
      try {event=decode(raw,key.slice(16));} catch (error) {report(error);continue;}
      if (event.request) ids.add(event.request);
      if (event.card) ids.add(event.card.id);
    }
    for (const id of ids) {
      const message=game.messages.get(id);
      if (message?.isContentVisible) void ui.chat.updateMessage(message).catch(report);
    }
  };
  const clear=()=>{generation++;cache={};cacheEpoch=undefined;loading=false;};
  const refresh=async()=>{
    clear();
    if (!authorized() || !game.socket.connected || !game.packs.get("world.rebornledger")) return;
    const request=generation,epoch=writerEpoch();
    loading=true;
    try {
      const stored=await combatPrivate();
      if (request!==generation || !authorized() || !game.socket.connected || epoch!==writerEpoch()) return;
      cache=stored;
      cacheEpoch=epoch;
      refreshed.dispatchEvent(new globalThis.Event("ready"));
      ui.combat?.render();
      if (game.ready) syncSizes();
      restoreCards({});
    } finally {if (request===generation) loading=false;}
  };
  const run=()=>void refresh().catch(report);
  Hooks.on("ready",()=>{
    const socket=game.socket as typeof game.socket & {on?(event:string,listener:()=>void):void};
    socket.on?.("connect",run);
    socket.on?.("disconnect",clear);
    run();
  });
  for (const hook of ["createSetting","updateSetting","deleteSetting"] as const)
    Hooks.on(hook,s=>{if(s.key===`${scope}.labGM`) run();});
  Hooks.on("updateJournalEntry",j=>{
    if (j.id==="RebornLedger0001" && j.pack==="world.rebornledger" && authorized() && game.socket.connected) {
      const previous=current();
      generation++;
      loading=false;
      cache=j.getFlag(scope,"combatPrivate")??{};
      cacheEpoch=writerEpoch();
      refreshed.dispatchEvent(new globalThis.Event("ready"));
      restoreCards(previous);
      ui.combat?.render();
    }
  });
}
