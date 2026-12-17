import { z } from "zod";
import { bypasses } from "../rules/loadout.ts";
import { energyTypes } from "../rules/mitigation.ts";
import type { Actor } from "../character/actor";

const amount=z.int().min(0).max(10000);
const bypass=z.enum(bypasses).exclude(["none"]);
export const reduction=z.strictObject({
  amount,requires:z.array(bypass).max(bypasses.length-1).refine(v=>new Set(v).size===v.length),
  match:z.enum(["all","any"])
});
export const energyGuard=z.strictObject({
  type:z.enum(energyTypes),resistance:amount,immune:z.boolean(),vulnerable:z.boolean()
});
export const arraySchema=z.strictObject({
  dr:z.array(reduction).max(16),energy:z.array(energyGuard).max(16),
  conceal:z.union([z.literal(0),z.literal(20),z.literal(50)]),
  trueSight:z.boolean(),seeInvisible:z.boolean()
});
export type Reduction=z.infer<typeof reduction>;
export type DefenseArray=z.infer<typeof arraySchema>;
export const emptyDefense:DefenseArray={dr:[],energy:[],conceal:0,trueSight:false,seeInvisible:false};
export const slotKinds=["smite","favored","bane","custom"] as const;
const id=z.string().regex(/^[a-zA-Z0-9]{16}$/);
const text=z.string().trim().max(60).regex(/^[^<>\p{C}]*$/u);
export const slotSchema=z.strictObject({
  kind:z.enum(slotKinds),target:id,enabled:z.boolean(),type:text,
  special:z.boolean(),attack:z.int().min(-100).max(100),damage:z.int().min(-100).max(100)
});
export type TargetSlot=z.infer<typeof slotSchema>;
export type CombatChoice=TargetSlot|{kind:"images";count:number;rounds:number};
export interface GuardView {actor:Actor;revision:string;value:DefenseArray}
export interface CombatView {
  revision:string;source:string;sourceName:string;images:number;hasScheme:boolean;
  targets:{id:string;name:string;tags:string[];preview:string}[];
  marks:{slot:TargetSlot;label:string}[];
}
