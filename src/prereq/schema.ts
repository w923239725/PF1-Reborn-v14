import { z } from "zod";
import { abilities, choices, jobs, races } from "../character/keys";
import { skills } from "../character/skills";
import { plain, resourceId } from "../governance/sources";

const level=z.int().min(1).max(20);
const group=z.array(resourceId).min(1).max(32).refine(ids=>new Set(ids).size===ids.length);
const prose=plain.refine(v=>!/(?:javascript|data|vbscript)\s*:/i.test(v));
const note=z.union([prose,z.strictObject({en:prose,cn:prose})]);
const features=z.enum([...choices,"specialist","natureSense","wildEmpathy","woodlandStride","tracklessStep",
  "resistLure","wildShape","venomImmunity","thousandFaces","timeless","spiritSense","placeMagic","walkLines",
  "emptyBody","study","slayerTalent","sneak","swiftStudy","channelEnergy","kiPool","layOnHands","mercy","bardicPerformance","rage"]);
const nonempty=(v:object)=>Object.keys(v).length>0;
const distinct=(ids:string[])=>new Set(ids).size===ids.length;
export const prerequisites=z.strictObject({
  abilities:z.partialRecord(z.enum(abilities),z.int().min(1).max(50)).refine(nonempty).optional(),
  bab:level.optional(),level:level.optional(),casterLevel:level.optional(),
  casterAlternative:z.literal("masterCraftsman").optional(),
  race:z.array(z.enum(races)).min(1).max(races.length).refine(distinct).optional(),
  classLevel:z.partialRecord(z.enum(jobs),level).refine(nonempty).optional(),
  skillRank:z.record(resourceId.refine(id=>skills.some(s=>s.id===id)),level).refine(nonempty).optional(),
  feats:z.strictObject({all:group.optional(),anyOf:group.optional()}).refine(nonempty).optional(),
  features:z.array(z.union([features,resourceId.regex(/^[a-z][a-z0-9-]*--[a-z][a-z0-9-]*$/)])).min(1).max(32).refine(distinct).optional(),proficiency:note.optional(),manualNote:note.optional()
});
export type Prerequisites=z.infer<typeof prerequisites>;
export type RequirementRow={contentId:string;type:string;prerequisites?:Prerequisites;archetype?:unknown;classOption?:unknown};

// Include alternatives in the graph. A cycle must not become legal by selecting a different branch.
export function validateDependencies(rows:readonly RequirementRow[]) {
  const byId=new Map(rows.map(e=>[e.contentId,e]));
  if (byId.size!==rows.length) throw Error("Duplicate prerequisite identity");
  const pending=new Map<string,number>(),dependents=new Map<string,string[]>(),ready:string[]=[];
  for (const {contentId:id,prerequisites:p} of rows) {
    if (p?.casterAlternative && (!["craftArms","craftWondrous"].includes(id) || !p.casterLevel ||
        byId.get(p.casterAlternative)?.type!=="feat")) throw Error(`Invalid caster alternative: ${id}`);
    const refs=new Set([...(p?.feats?.all??[]),...(p?.feats?.anyOf??[]),...(p?.casterAlternative?[p.casterAlternative]:[])]);
    for (const ref of refs) if (byId.get(ref)?.type!=="feat") throw Error(`Unknown prerequisite feat: ${id} → ${ref}`);
    for (const ref of p?.features??[]) {
      if (features.safeParse(ref).success) continue;
      const target=byId.get(ref);
      if (ref===id || !(target?.classOption || target?.archetype))
        throw Error(`Invalid prerequisite feature: ${id} → ${ref}`);
      refs.add(ref);
    }
    for (const ref of refs) {
      const list=dependents.get(ref)??[];
      list.push(id);
      dependents.set(ref,list);
    }
    if (refs.size) pending.set(id,refs.size);
    else ready.push(id);
  }
  for (const id of ready) for (const next of dependents.get(id)??[]) {
    const left=pending.get(next)!-1;
    if (left) pending.set(next,left);
    else {pending.delete(next);ready.push(next);}
  }
  if (pending.size) throw Error(`Cyclic prerequisites: ${pending.keys().next().value}`);
}
