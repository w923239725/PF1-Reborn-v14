import { z } from "zod";
import { classes } from "../spells/schema";
import { energyTypes } from "../rules/mitigation";

const id=z.string().regex(/^[A-Za-z0-9]{16}$/);
export const cast=z.strictObject({
  caster:id,source:z.enum(["slot","wand","scroll"]),book:z.enum(classes),spell:z.string().regex(/^[a-z][a-z0-9-]{0,95}$/),
  item:id.optional(),energy:z.enum(energyTypes).optional(),
  targets:z.array(id).min(1).max(16).refine(v=>new Set(v).size===v.length)
}).refine(v=>v.source==="slot"?!v.item:!!v.item);
export const routine=z.strictObject({
  name:z.string().trim().min(1).max(60).regex(/^[^<>\p{C}]+$/u),
  entries:z.array(cast).min(1).max(24)
});
export type Cast=z.infer<typeof cast>;
export type Routine=z.infer<typeof routine>;
export interface Choice {
  cast:Omit<Cast,"targets"|"energy">;
  label:string;
  energy:boolean;
  self:boolean;
  excludedTargets?:readonly string[];
}
export interface Roster {
  casters:{id:string;name:string;choices:Choice[]}[];
  targets:{id:string;name:string}[];
}

export function actorLabels(actors:ReadonlyArray<{id:string;name:string}>) {
  const groups=new Map<string,string[]>();
  const group=(name:string)=>name.trim().toLowerCase();
  for (const {id,name} of actors) {
    const key=group(name);
    if (!groups.has(key)) groups.set(key,[]);
    groups.get(key)!.push(id);
  }
  return new Map(actors.map(({id,name})=>{
    const matches=groups.get(group(name))!;
    let length=4;
    while (length<id.length && matches.some(other=>other!==id && other.slice(-length)===id.slice(-length))) length++;
    return [id,matches.length===1?name:`${name} · #${id.slice(-length)}`] as const;
  }));
}
