import type { Combat, Event } from "./battle-state";
import { LabError } from "./settlement";

type Rank={_id:string;initiative:number};
interface Sequence {list:Rank[];current:string;round:number}
export interface Reorder {before:Sequence;after:Sequence}
export function sequence(c:Combat):Sequence {
  if (!c.combatant || c.turns.some(t=>t.hidden || t.token?.hidden || !t.actor || !t.token || !Number.isFinite(t.initiative))) {
    throw new LabError("Manual");
  }
  return {list:c.turns.map(t=>({_id:t.id,initiative:t.initiative!})),current:c.combatant.id,round:c.round};
}
export function reorder(c:Combat,source:string,target:string,delay:boolean):Reorder {
  const before=sequence(c);
  const i=before.list.findIndex(t=>t._id===source),j=before.list.findIndex(t=>t._id===target);
  if (i<0 || j<0 || i===j || c.turns[i].defeated || c.turns[j].defeated ||
      (delay?(i!==c.turn || j<i):j!==c.turn)) throw new LabError("InvalidTurn");
  const list=before.list.filter(t=>t._id!==source);
  const k=list.findIndex(t=>t._id===target)+Number(delay);
  const above=list[k-1]?.initiative,below=list[k]?.initiative;
  const next=above===undefined?below+1:below===undefined?above-1:(above+below)/2;
  if (!Number.isFinite(next) || next===above || next===below) throw new LabError("Manual");
  list.splice(k,0,{_id:source,initiative:next});
  const current=delay?c.turns.slice(i+1).find(p=>!p.defeated)?.id:source;
  if (!current) throw new LabError("Blocked");
  return {before,after:{list,current,round:c.round}};
}
export function orderPatch(c:Combat,event:Event,undo:boolean) {
  if (!event.order) return {};
  const {before,after}=event.order;
  const prior=undo?after:before,next=undo?before:after;
  const live=sequence(c);
  const resumed=undo && event.kind==="trigger" && c.getFlag("pf1-reborn","orderRevision")===`${event.id}:resume` &&
    live.current===before.current;
  if (JSON.stringify(live)!==JSON.stringify(resumed?{...prior,current:before.current}:prior)) throw new LabError("StaleTurn");
  const turn=next.list.findIndex(t=>t._id===next.current);
  if (turn<0 || next.round!==prior.round || next.list.length!==prior.list.length ||
    new Set(next.list.map(t=>t._id)).size!==next.list.length ||
    next.list.some(t=>!prior.list.some(v=>v._id===t._id) || !Number.isFinite(t.initiative))) throw new LabError("Conflict");
  return {turn,combatants:next.list.map(({_id,initiative})=>({_id,initiative})),
    "flags.pf1-reborn.orderRevision":`${event.id}:${undo?"undo":"apply"}`};
}
