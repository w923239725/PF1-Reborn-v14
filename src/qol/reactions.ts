import { scope } from "../lab/authority";
import { canReact, disabled, flatFooted, participants, turnState, type Combat, type Participant } from "../lab/battle-state";
import { dueSwift, turnKey } from "../lab/clock";
import { unseen } from "../lab/relations";
import { threat } from "../lab/space";
import { budget, readTurn } from "../rules/turn";
import { reactionModes } from "../preferences";

let clear:(()=>void)|undefined;
let recheck:(()=>void)|undefined;
const label=(key:string)=>game.i18n.localize(`Reborn.Economy.${key}`);
const mode=()=>game.settings.get(scope,"reactionAlert");
export function eligible(c:Combat,source:Participant,reactor:Participant,opportunity:boolean,origin=source.token) {
  if (game.combat!==c || !c.active || !c.started || source===reactor ||
      source.token.disposition*reactor.token.disposition!==-1 ||
      (game.user.isGM?game.settings.get(scope,"labGM")!==game.user.id:!reactor.actor.testUserPermission(game.user,"OWNER"))) return false;
  for (const p of [source,reactor]) {
    if (p.hidden || p.defeated || p.actor.system.secret || p.actor.prototypeToken?.hidden ||
        p.token.hidden || p.token.parent!==game.scenes.active || !p.token.object?.isVisible) return false;
  }
  if (unseen(c,source.id,reactor.id)) return false;
  if (opportunity) return canReact(c,reactor) && threat(reactor.token,origin);
  return !flatFooted(c,reactor) && !disabled(c,reactor) && budget(turnState(c,reactor,dueSwift(c,reactor.id)).state.entries).swift;
}
function show(c:Combat,source:Participant,actors:Participant[],aoo:boolean,origin=source.token) {
  const style=mode();
  if (style!=="highlight" && style!=="banner") return;
  const visible=actors.filter(p=>eligible(c,source,p,aoo,origin));
  if (!visible.length) return;
  clear?.();
  const node=document.createElement("aside");
  node.className="reborn-reaction";
  node.setAttribute("role","status");
  node.dataset.reaction=style;
  node.textContent=`${game.i18n.localize(`Reborn.Battle.${aoo?"aoo":"immediate"}`)} · ${visible.map(p=>p.token.name).join(", ")} ← ${source.token.name}`;
  const dismiss=document.createElement("button");
  dismiss.type="button";dismiss.textContent="×";dismiss.setAttribute("aria-label",game.i18n.lang==="cn"?"关闭":"Dismiss");
  const dock=style==="highlight"?document.querySelector(".pf1-reborn-dock"):null;
  dock?.classList.add("reborn-pulse");
  const chat=style==="highlight"?document.querySelector("#chat-log,.chat-log"):null;
  node.append(dismiss);
  if (chat) node.dataset.chat="1";
  (chat??document.body).append(node);
  const timer=setTimeout(()=>close(),8000);
  function close() {
    clearTimeout(timer);node.remove();dock?.classList.remove("reborn-pulse");
    if (clear===close) {clear=undefined;recheck=undefined;}
  }
  clear=close;
  recheck=()=>{
    if (game.combat!==c || [source,...visible].some(p=>p.hidden || p.token.hidden ||
        !p.token.object?.isVisible || p.actor.system.secret || p.actor.prototypeToken?.hidden)) close();
  };
  dismiss.addEventListener("click",close,{once:true});
}
const seen=new WeakMap<Combat,Set<string>>();
function changed(c:Combat,data:object) {
  if (!game.ready || game.combat!==c || !c.started || mode()==="off" || !c.combatant) return;
  const flags=Object.keys(foundry.utils.flattenObject(data));
  const key=turnKey(c,c.combatant.id);
  const moved=flags.some(k=>k===`flags.${scope}.${key}.entries`);
  const acted=flags.includes(`flags.${scope}.events`);
  if (!moved && !acted) return;
  const roster=participants(c),known=seen.get(c)??new Set<string>();
  seen.set(c,known);
  if (moved) {
    const source=roster.find(p=>p.id===c.combatant?.id);
    const entry=readTurn(c.getFlag(scope,key)).entries.at(-1);
    if (source && entry && (entry.kind==="walk" || entry.kind==="charge")) {
      const fresh=roster.filter(p=>entry.seen.includes(p.token.id) && !known.has(`${key}:${p.token.id}`));
      for (const p of fresh) known.add(`${key}:${p.token.id}`);
      if (fresh.length) show(c,source,fresh,true);
    }
  }
  if (!acted) return;
  const events=c.getFlag(scope,"events");
  const last=Array.isArray(events) && events.at(-1);
  if (!last || last.private || last.phase!=="done" || known.has(last.id) ||
      !["strike","rush","series","cast"].includes(last.kind)) return;
  known.add(last.id);
  const source=roster.find(p=>p.id===last.source);
  if (!source) return;
  const provokes=last.kind==="cast" || last.ranged;
  if (provokes && roster.some(p=>eligible(c,source,p,true))) show(c,source,roster,true);
  else show(c,source,roster.filter(p=>last.targets.includes(p.id)),false);
}
export function initReactions() {
  game.settings.register(scope,"reactionAlert",{name:"Reborn.Economy.reactionAlert",type:String,scope:"client",
    config:true,default:"highlight",choices:Object.fromEntries(reactionModes.map(k=>[k,label(k)])),onChange:()=>clear?.()});
  Hooks.on("updateCombat",(c,data)=>{
    try {changed(c,data);} catch (error) {console.warn("Reborn | Reaction notice skipped",error);}
  });
  Hooks.on("moveToken",(token,move,options)=>{
    const c=game.combat;
    if (!c?.started || mode()==="off" || !c.getFlag(scope,"turnTracker") || options.isUndo ||
        options.rebornPassage || !["dragging","keyboard"].includes(move.method) ||
        move.pending.waypoints.length || c.combatant?.token!==token || token.hidden || !token.object?.isVisible) return;
    try {
      const roster=participants(c),source=roster.find(p=>p.token===token);
      // During an animated drag the live document can still be at the origin.
      const {x,y,level,elevation}=move.origin,end=move.destination;
      if (!source || level!==end.level || elevation!==end.elevation || x===end.x && y===end.y) return;
      const start:LabToken=Object.create(token,{x:{value:x},y:{value:y}});
      show(c,source,roster,true,start);
    } catch (error) {console.warn("Reborn | Manual move notice skipped",error);}
  });
  for (const hook of ["deleteCombat","updateUser","deleteToken"] as const)
    Hooks.on(hook,()=>clear?.());
  Hooks.on("canvasTearDown",()=>clear?.());
  Hooks.on("sightRefresh",()=>recheck?.());
  Hooks.on("updateToken",()=>recheck?.());
  Hooks.on("updateCombatant",()=>recheck?.());
  Hooks.on("updateActor",()=>recheck?.());
}
