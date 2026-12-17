import { z } from "zod";
import { arraySchema } from "../defense/model.ts";
import type { FormEntry } from "./bestiary";

export const categories=["animal","magical-beast","elemental","dragon","outsider","plant","construct","undead","humanoid","vermin","ooze","fey","aberration","giant"] as const;
export const formSizes=["diminutive","tiny","small","medium","large","huge","gargantuan"] as const;
export const alignments=["lg","ng","cg","ln","n","cn","le","ne","ce"] as const;
export const icon=(kind:typeof categories[number])=>`systems/pf1-reborn/creatures/${kind}.svg`;
const score=z.int().min(1).max(99),bonus=z.int().min(-100).max(200);
const short=z.string().min(1).max(60).regex(/^[\p{L}\p{N} '()-]+$/u);
export const natural=z.strictObject({
  name:short,count:z.int().min(1).max(10),faces:z.literal([2,3,4,6,8,10,12]),type:z.enum(["bludgeoning","piercing","slashing"]),
  number:z.int().min(1).max(8).default(1),secondary:z.boolean().default(false),
  trip:z.boolean().optional(),ability:z.enum(["str","dex"]).optional()
});
export const formData=z.strictObject({
  shape:z.enum(["long","tall"]).optional(),conType:z.literal("enhancement").optional(),
  str:bonus,dex:bonus,con:bonus,armor:z.int().min(0).max(30),speed:z.int().min(0).max(300),
  senses:z.array(short).max(8),attacks:z.array(natural).max(8),meld:z.boolean()
});
const tier=z.int().min(1).max(9);
const feet=z.int().min(0).max(300).optional();
export const creature=z.strictObject({
  defenseArray:arraySchema.optional(),sr:z.int().min(0).max(99).optional(),criticalImmune:z.boolean().optional(),
  speeds:z.strictObject({fly:feet,swim:feet,climb:feet,burrow:feet}).optional(),
  shape:z.enum(["long","tall"]).optional(),
  contentId:z.string().regex(/^[a-z][a-z0-9-]{1,94}$/).refine(v=>!(v in Object.prototype)),
  name:short,cn:short,category:z.enum(categories),size:z.enum(formSizes),img:z.string().max(128),
  hd:z.int().min(1).max(30),cr:z.number().min(0).max(30),hp:z.int().min(1).max(9999),ac:score,touch:score,flat:score,
  fort:bonus,ref:bonus,will:bonus,bab:bonus,str:score,dex:score,con:score,speed:z.int().min(0).max(300),
  senses:z.array(short).max(8),attacks:z.array(natural).max(8),monster:tier.optional(),ally:tier.optional(),
  aquatic:z.boolean().optional(),template:z.boolean().optional(),subtypes:z.array(z.enum(["good","evil","lawful","chaotic","air","earth","fire","water"])).max(8).default([])
}).refine(c=>c.img===icon(c.category));
export type Creature=z.infer<typeof creature> & {entry?:FormEntry};
export type FormData=z.infer<typeof formData>;
export type Alignment=typeof alignments[number];
export type Mode="monster"|"ally"|"wild"|"beast"|"plant"|"elemental"|"alter"|"dragon";
export type Cast={id:string;label:string;mode:Mode;tier:number;cl:number;book:string;reason?:string};
export type Entry={id:string;label:string;terms:string;img:string;detail:string;reason?:string;warning?:string};
export type Options={augment:boolean;template:"auto"|"celestial"|"fiendish";water:boolean};
export type Choice={cast:string;entry:string;options:Options};
export type Menu={casts:Cast[];augment:boolean;superior:boolean;natural:boolean;
  watch?:(invalidate:()=>void,signal:AbortSignal)=>void;
  rows:(cast:string,options:Options)=>Entry[]};
export type Point={x:number;y:number};
