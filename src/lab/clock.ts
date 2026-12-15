import type { Clock } from "../rules/encounter";
import type { Combat, Event } from "./battle-state";
import { openEvents } from "./private-events";

export function acted(c:Combat,id:string) {
  const index=c.turns.findIndex(p=>p.id===id);
  return index>=0 && (index<=c.turn || openEvents(c).some(e=>e.phase==="done" && e.clock.round===c.round &&
    (e.window?.prior===id || e.kind==="trigger" && e.order?.before.current===id)));
}
export function started(c:Combat,id:string) {
  const i=c.turns.findIndex(p=>p.id===id);
  if (i<0) return false;
  if (i<=c.turn) return true;
  // Reordering can move a combatant behind the cursor without erasing their start.
  return openEvents(c).some(e=>e.phase==="done" && e.clock.round===c.round &&
    (e.delayed===id || e.window?.prior===id || e.kind==="delay" && e.source===id || e.kind==="trigger" && e.order?.before.current===id));
}
export function reached(c:Combat,point:Clock) {
  if (point.round!==c.round) return point.round<c.round;
  if (point.anchor) return !c.turns.some(p=>p.id===point.anchor) || started(c,point.anchor);
  return point.turn<=c.turn;
}
export function cycle(c:Combat,id:string) {
  // A delay moves the cursor, not the start that already refreshed reactions.
  return c.round-Number(!started(c,id));
}
export function after(c:Combat,n:number):Clock {
  return {round:c.round+n,turn:c.turn,anchor:c.turns[c.turn]?.id};
}
export function dueSwift(c:Combat,id:string) {
  return c.round+Number(c.turns[c.turn]?.id!==id && acted(c,id));
}
export function interrupt(c:Combat,id:string):Event|undefined {
  return openEvents(c).reverse().find(e=>e.phase==="done" &&
    (e.window?.id===id || e.kind==="trigger" && e.source===id) && e.clock.round===c.round && c.turns[c.turn]?.id===id);
}
export function turnKey(c:Combat,id:string,round=c.round) {
  const ready=round===c.round && interrupt(c,id);
  return ready?`turns.r${round}.interrupt${ready.id}`:`turns.r${round}.${id}`;
}
