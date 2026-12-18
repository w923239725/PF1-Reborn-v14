import { z } from "zod";
import { resourceId } from "../governance/sources";
import { choiceList, jobs } from "./keys";
import type { Job, Level } from "./rules";

const classId=z.string().refine(id=>jobs.some(job=>id===`class-${job}`));
const rank=z.int().min(1).max(20);
const distinct=(v:string[])=>new Set(v).size===v.length;
const grants=z.array(z.strictObject({id:resourceId,level:rank})).max(32)
  .refine(rows=>distinct(rows.map(r=>r.id))).default([]);
export const archetype=z.strictObject({classId,replaces:z.array(resourceId).min(1).max(32).refine(distinct),grants});
export const classOption=z.strictObject({classId,pool:resourceId,slot:z.literal("choice").optional(),
  levels:z.array(rank).min(1).max(20).refine(rows=>new Set(rows).size===rows.length),grants})
  .refine(o=>!o.slot || jobs.some(job=>o.classId===`class-${job}` && o.levels.every(n=>choiceList(job,n).length)));
export type Selection={contentId:string;sourcePack:string;archetype?:z.infer<typeof archetype>;classOption?:z.infer<typeof classOption>};
export const usesChoice=(entries:Level["specializations"])=>entries?.some(s=>s.classOption?.slot==="choice")??false;
export function selection({contentId,sourcePack,archetype,classOption}:Selection):Selection {
  // Foundry reconstructs operators in-place when creating or updating a document.
  return structuredClone({contentId,sourcePack,...(archetype?{archetype}:{classOption})});
}

// Store the chosen deltas, never a second copy of a class. Already earned
// features must not depend on client module loading or a later policy edit.
export function specialize(steps:Level[],levels:Record<Job,number>,legacy:readonly string[]) {
  const removed=new Set(legacy.map(id=>`druid:${id}`)),added:string[]=[];
  const ids=new Set<string>(),ranks=new Map<Job,number>(),granted=new Set<string>();
  for (const step of steps) {
    const job=step.job,rank=(ranks.get(job)??0)+1,pools=new Set<string>();
    ranks.set(job,rank);
    if (step.specializations===undefined) continue;
    if (!Array.isArray(step.specializations) || step.specializations.length>32) throw new RangeError("step");
    let occupied=!!step.choice;
    for (const {contentId,archetype:a,classOption:o} of step.specializations) {
      const data=a??o;
      if (!data || a && o || data.classId!==`class-${job}` || ids.has(contentId) ||
          a && rank!==1 || o && (!o.levels.includes(rank) || pools.has(o.pool))) throw new RangeError("conflict");
      ids.add(contentId);
      if (o?.slot==="choice") {
        if (occupied || !choiceList(job,rank).length) throw new RangeError("conflict");
        occupied=true;
      }
      if (o) pools.add(o.pool);
      for (const id of a?.replaces??[]) {
        const key=`${job}:${id}`;
        if (removed.has(key)) throw new RangeError("conflict");
        removed.add(key);
      }
      added.push(contentId);
      for (const grant of data.grants) if (grant.level<=levels[job]) {
        granted.add(`${job}:${grant.id}`);
        added.push(grant.id);
      }
    }
  }
  // Resolve grants after every claim so selection order cannot mask conflicts.
  for (const key of granted) removed.delete(key);
  return {removed,added:[...new Set(added)]};
}
