import { combatPrivate } from "../economy/ledger";
import { scope, report } from "./authority";
import { LabError } from "./settlement";
import type { Combat, Event } from "./battle-state";
import { syncSizes } from "../character/size-panel";

// Combat flags replicate to everyone. Expose only anonymous state needed by the HUD.
let cache:Record<string,string>={};
let loading=false;
const refreshed=new EventTarget();
export function afterPrivateRefresh(resume:()=>void) {
  refreshed.addEventListener("ready",resume,{once:true});
}
const authorized=()=>typeof game!=="undefined" && game.user?.isGM && game.settings.get(scope,"labGM")===game.user.id;
export function publicParticipant(p:LabCombatant|undefined|null) {
  return !!p?.actor && !!p.token && !p.hidden && !p.token.hidden && !p.actor.system.secret && !p.actor.prototypeToken?.hidden;
}
export function handledRequest(id:string) {
  return authorized() && Object.values(cache).some(raw=>(JSON.parse(raw) as Event).request===id);
}
export function readyForPrivate(c:Combat) {
  if (!authorized()) return true;
  const log=c.getFlag(scope,"events");
  return !Array.isArray(log) || !log.some(e=>e.private && !cache[c.id+e.id]);
}
export function openEvents(c:Combat):Event[] {
  const log=c.getFlag(scope,"events");
  if (log==null) return [];
  if (!Array.isArray(log)) throw new LabError("InvalidTurn");
  return log.map((e:Event)=>{
    if (!e.private || !authorized()) return e;
    const raw=cache[c.id+e.id];
    if (!raw && (loading || !game.ready)) return e;
    if (!raw) throw new LabError("Unavailable");
    const record:Event=JSON.parse(raw);
    if (record.id!==e.id || !record.private) throw new LabError("Conflict");
    return {...record,phase:e.phase};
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
  return {id:e.id,private:true,gm:e.gm,source:"",targets:[],clock:{round:e.clock.round,turn:e.clock.turn},
    kind:"ruling",changes:[],summary:"GM",phase:e.phase,
    ...(prompt && {reactionSource:e.source}),
    ...(e.kind==="aoo" && owned(e.source) && {spentReaction:e.source,cycle:e.cycle}),
    ...(playerEffects?.length && {playerEffects,clock:e.clock,expiry:e.magic?.end,area}),
    ...(cancel?.length && {cancel}),...(window && {window}),
    ...(e.releasedHolds?.length && {releasedHolds:e.releasedHolds}),
    ...(e.kind==="delay" && {delayed:e.source}),
    ...(e.kind==="grapple" && {held:affected}),...(e.freed && {freed:e.freed.filter(owned)})};
}
export async function secure(c:Combat,e:Event) {
  if (e.private) cache=await combatPrivate(c.id+e.id,JSON.stringify(e));
}
export function initPrivateEvents() {
  const restoreCards=(previous:Record<string,string>)=>{
    const ids=new Set<string>();
    for (const [key,raw] of Object.entries(cache)) {
      if (previous[key]===raw) continue;
      const event=JSON.parse(raw) as Event;
      if (event.request) ids.add(event.request);
      if (event.card) ids.add(event.card.id);
    }
    for (const id of ids) {
      const message=game.messages.get(id);
      if (message?.isContentVisible) void ui.chat.updateMessage(message).catch(report);
    }
  };
  const refresh=async()=>{
    if (!authorized() || !game.packs.get("world.rebornledger")) {cache={};return;}
    loading=true;
    try {
      cache=await combatPrivate();
      refreshed.dispatchEvent(new globalThis.Event("ready"));
      ui.combat?.render();
      if (game.ready) syncSizes();
      restoreCards({});
    } finally {loading=false;}
  };
  Hooks.on("ready",()=>void refresh().catch(report));
  Hooks.on("updateSetting",s=>{if(s.key===`${scope}.labGM`) void refresh().catch(report);});
  Hooks.on("updateJournalEntry",j=>{
    if (j.id==="RebornLedger0001" && j.pack==="world.rebornledger" && authorized()) {
      const previous=cache;
      cache=j.getFlag(scope,"combatPrivate")??{};
      refreshed.dispatchEvent(new globalThis.Event("ready"));
      restoreCards(previous);
      ui.combat?.render();
    }
  });
}
