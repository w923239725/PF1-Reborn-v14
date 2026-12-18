import type { Actor } from "../character/actor";
import { manualRestActor } from "../character/daily";
import { scope } from "../lab/authority";
import { LabError } from "../lab/settlement";
import { timers } from "../time/effects";
import { snapshot, vitalPatch, type Vitals } from "./rules";
import { restAfterExpiry } from "./health";

function daily(a:Actor) {
  const raw=a.toObject().system;
  return structuredClone({last:raw.lastRest??null,slots:raw.spellSlots??{},pools:raw.extensions?.pools??{},
    usage:a.getFlag(scope,"classUsage")??null,timed:timers(a)});
}
export type Care={vitals:Vitals;tempHP?:number;timers?:ReturnType<typeof timers>;daily?:ReturnType<typeof daily>};
export function image(a:Actor,rest:boolean,includeTemp=false,includeTimers=false):Care {
  return {vitals:snapshot(a),...(includeTemp && {tempHP:a.system.hp.temp}),...(includeTimers && {timers:timers(a)}),
    ...(rest && {daily:daily(a)})};
}
export function restedImage(a:Actor,before:Care,end:number,care:boolean,settleTimers=true) {
  const copy=structuredClone(before),resources=copy.daily;
  if (!resources) throw new LabError("Invalid");
  resources.usage=null;
  if (settleTimers) resources.timed=resources.timed.filter(t=>t.end>end);
  const {after,reset}=restAfterExpiry(a,resources.timed,care,manualRestActor(a)?{...resources,end}:undefined);
  copy.vitals=after;
  if (reset) {
    resources.slots=reset.slots;
    resources.pools=reset.pools;
  } else {
    for (const slot of Object.values(resources.slots)) if (slot.spent?.length) slot.spent=[];
    for (const pool of Object.values(resources.pools)) if (pool.refresh==="rest") pool.spent=0;
  }
  resources.last=end;
  return copy;
}
export function carePatch(care:Care) {
  const data=vitalPatch(care.vitals),d=care.daily;
  if (care.tempHP!==undefined) data["system.hp.temp"]=care.tempHP;
  if (care.timers) data["system.timed.entries"]=care.timers;
  if (d) {
    data["system.lastRest"]=d.last;
    data["system.timed.entries"]=d.timed;
    data["system.==spellSlots"]=d.slots;
    data["system.extensions.==pools"]=d.pools;
    data[`flags.${scope}.${d.usage===null?"-=":"=="}classUsage`]=d.usage;
  }
  return data;
}
