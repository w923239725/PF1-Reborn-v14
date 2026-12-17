import { z } from "zod";
import { fxPreset } from "../qol/fx.ts";
import { energyTypes } from "./mitigation.ts";
import { sizes } from "./size.ts";

export const physicalTypes=["bludgeoning","piercing","slashing"] as const;
export const materials=["magic","silver","coldIron","adamantine","good","evil","lawful","chaotic"] as const;
export const bypasses=["none",...physicalTypes,...materials] as const;
export const styles=["main","twoHanded","offHand","bow","natural","secondary"] as const;
export const attributes=["str","dex","con","int","wis","cha","manual"] as const;
export const switches=["power","aim","expertise","defensive"] as const;
export type Switch=typeof switches[number];
export type Bypass=typeof bypasses[number];
const part=z.strictObject({type:z.enum(["physical","precision",...energyTypes]),count:z.int().min(1).max(10),
  faces:z.int().min(2).max(100),flat:z.int().min(0).max(999)});
export const attackScheme=z.strictObject({
  strengthDamage:z.literal(true).optional(),compositeCap:z.int().min(0).max(99).optional(),
  composite:z.literal(true).optional(),soleNatural:z.boolean().optional(),
  fxPreset:fxPreset.optional(),
  id:z.string().regex(/^[a-zA-Z0-9]{16}$/),name:z.string().trim().min(1).max(60),
  style:z.enum(styles),ability:z.enum(attributes),bonus:z.int().min(-999).max(999),
  count:z.int().min(1).max(10),faces:z.int().min(2).max(100),flat:z.int().min(-999).max(999),
  threshold:z.int().min(2).max(20),multiplier:z.int().min(2).max(4),
  reach:z.literal([5,10]),minimum:z.literal([5,10]),range:z.int().min(0).max(10000),
  type:z.enum(physicalTypes),enhancement:z.int().min(0).max(5),tags:z.array(z.enum(materials)).max(materials.length),
  parts:z.array(part).max(6),
  weaponSize:z.enum(sizes).optional(),trip:z.boolean().optional(),also:z.enum(physicalTypes).optional(),
  routine:z.array(z.int().min(-100).max(100)).min(1).max(12).optional(),
  group:z.string().regex(/^[A-Za-z0-9_-]{1,32}$/).optional()
}).refine(p=>p.minimum<=p.reach && (p.style!=="bow" || p.range>0) && new Set(p.tags).size===p.tags.length &&
  (p.style==="bow" && p.strengthDamage ? p.compositeCap!==undefined : p.compositeCap===undefined && !p.composite) &&
  (p.soleNatural===undefined || p.style==="natural" && p.strengthDamage));
export const loadout=z.strictObject({active:z.string(),profiles:z.array(attackScheme).max(20),
  bab:z.int().min(0).max(50),bypass:z.enum(bypasses),bypassOr:z.enum(bypasses).optional(),
  precisionImmune:z.boolean().optional(),criticalImmune:z.boolean().optional()})
  .refine(s=>new Set(s.profiles.map(p=>p.id)).size===s.profiles.length && (!s.active || s.profiles.some(p=>p.id===s.active)));
export type Scheme=z.infer<typeof attackScheme>;
export function solePrimary(s:Scheme,profiles:readonly Scheme[]) {
  if (s.style!=="natural" || s.soleNatural===false || (s.routine?.length??1)!==1) return false;
  // The GM can distinguish alternate profiles from attacks made in the same routine.
  return !profiles.some(p=>p.id!==s.id && (s.group && p.group===s.group ||
    !s.soleNatural && (p.style==="natural" || p.style==="secondary")));
}
export function bowPenalty(s:Scheme|undefined,str:number) {
  if (s?.style!=="bow" || !s.strengthDamage || s.compositeCap===undefined) return 0;
  // Older zero-cap profiles represented ordinary bows. Only an explicit zero-rated composite is penalized.
  return (s.composite || s.compositeCap>0) && str<s.compositeCap ? -2 : 0;
}
export function strengthDamage(style:Scheme["style"],modifier:number,cap?:number,sole=false) {
  if (modifier<=0) return modifier;
  if (style==="bow") return Math.min(modifier,cap??0);
  return Math.floor(modifier*(style==="twoHanded" || style==="natural" && sole?1.5:style==="offHand" || style==="secondary"?0.5:1));
}
export type Loadout=z.infer<typeof loadout>;
export const defaultLoadout:Loadout={active:"",profiles:[],bab:0,bypass:"none"};
export function selected(actor:foundry.documents.Actor) {
  const bag=actor.system.loadout;
  if (!bag?.active) return;
  const valid=loadout.safeParse(bag);
  if (!valid.success) {
    console.warn("Reborn | Invalid loadout ignored",actor.uuid);
    return;
  }
  return valid.data.profiles.find(p=>p.id===bag.active);
}
