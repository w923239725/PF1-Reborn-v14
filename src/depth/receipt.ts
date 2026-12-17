import type { Actor } from "../character/actor";
import { scope } from "../lab/authority";
import { LabError } from "../lab/settlement";
import { timers } from "../time/effects";
import { snapshot, vitalPatch, type Vitals } from "./rules";
import { restVitals, syncTimerCon } from "./health";

function daily(a:Actor) {
  const raw=a.toObject().system;
  return structuredClone({last:raw.lastRest??null,slots:raw.spellSlots??{},pools:raw.extensions.pools,
    usage:a.getFlag(scope,"classUsage")??null,timed:timers(a)});
}
export type Care={vitals:Vitals;daily?:ReturnType<typeof daily>};
export function image(a:Actor,rest:boolean):Care {
  return {vitals:snapshot(a),...(rest && {daily:daily(a)})};
}
export function restedImage(a:Actor,before:Care,end:number,hp:number,care:boolean) {
  const copy=structuredClone(before),resources=copy.daily;
  if (!resources) throw new LabError("Invalid");
  copy.vitals=restVitals(a,hp,care);
  resources.last=end;
  resources.usage=null;
  resources.timed=resources.timed.filter(t=>t.end>end);
  syncTimerCon(a,copy.vitals,resources.timed);
  for (const slot of Object.values(resources.slots)) if (slot.spent?.length) slot.spent=[];
  for (const pool of Object.values(resources.pools)) if (pool.refresh==="rest") pool.spent=0;
  return copy;
}
export function carePatch(care:Care) {
  const data=vitalPatch(care.vitals),d=care.daily;
  if (d) {
    data["system.lastRest"]=d.last;
    data["system.timed.entries"]=d.timed;
    data["system.==spellSlots"]=d.slots;
    data["system.extensions.==pools"]=d.pools;
    data[`flags.${scope}.${d.usage===null?"-=":"=="}classUsage`]=d.usage;
  }
  return data;
}
