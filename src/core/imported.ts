import { day, initialSurvival, type Vitals } from "../depth/rules";
import { digest } from "../lab/stamp";
import { coreImportSchema, type CoreImport } from "./types";

export function importedStats(input:CoreImport) {
  const {defenseArray,negativeLevels,afflictions}=coreImportSchema.parse(input);
  const survival:Vitals["survival"]=structuredClone(initialSurvival);
  // Relative timers are anchored once on document creation, not on each preview.
  survival.afflictions=(afflictions??[]).map((row,i)=>({...row,id:digest([i,row]).slice(0,16),
    successes:0,combat:"",next:row.onset*(row.unit==="day"?day:row.unit==="minute"?60:1)}));
  return {...(defenseArray && {defenseArray}),...(negativeLevels && {negativeLevels}),
    ...(survival.afflictions.length && {survival})};
}
