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
}
export interface Roster {
  casters:{id:string;name:string;choices:Choice[]}[];
  targets:{id:string;name:string}[];
}
