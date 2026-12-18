import { z } from "zod";
import type { Wallet } from "../character/rules";
import { quantity } from "./rating";

const id=z.string().regex(/^[a-zA-Z0-9]{16}$/);
const ids=z.array(id).max(24).refine(a=>new Set(a).size===a.length);
export const kinds=["coins","gems","gear","curios","consumables","magic"] as const;
export type LootKind=typeof kinds[number];
export type Treasure={wallet:Wallet;items:{type:"gear";name:string;system:Record<string,unknown>}[];total:number};
export const environments=["dim","dark","fog","rain","mud","snow"] as const;
export const config=z.strictObject({
  scene:id,folders:ids,clone:z.boolean(),party:ids,bring:z.boolean(),initiative:z.boolean(),activate:z.boolean(),
  playlist:z.union([id,z.literal("")]),environment:z.array(z.enum(environments)).max(6),
  roster:z.array(z.strictObject({uuid:z.string().regex(/^(?:Compendium\.[\w-]+\.[\w-]+\.)?Actor\.[A-Za-z0-9]{16}$/),
    count:z.string().max(12).refine(s=>{
      try {quantity(s,()=>0);return true;} catch (error) {if (error instanceof RangeError) return false;throw error;}
    })})).max(32),
  target:z.number().min(0.125).max(25),filter:z.string().max(80).regex(/^[^<>\p{C}]*$/u),
  budget:z.number().min(0).max(1000000).nullable(),pace:z.enum(["slow","medium","fast"]),
  loot:z.array(z.enum(kinds)).max(6)
}).refine(d=>!d.environment.includes("dark") || !d.environment.includes("dim"));
export type Draft=z.infer<typeof config>;
export type Candidate={uuid:string;name:string;cr:number|null;tags:string[]};
export type Choice={id:string;name:string};
export type Presets={party:string[];rows:{id:string;name:string;draft:Draft}[]};
export type Menu={scenes:(Choice & {folder:string;backdrop?:boolean})[];folders:Choice[];playlists:Choice[];
  pcs:(Choice & {level:number|null})[];npcs:Candidate[];presets:Presets};
export type Preview={draft:Draft;roster:{uuid:string;count:number}[];apl:number|null;xp:number|null;
  cr:number|null;exact:boolean;difficulty:string;budget:number;treasure:Treasure;warnings:string[];proof:string};
export type Tools={
  guard:()=>void;
  watch?:(invalidate:()=>void,signal:AbortSignal)=>void;
  retire?:()=>Promise<void>;
  preview:(draft:Draft,previous?:Preview)=>Preview;
  random:(draft:Draft)=>Draft["roster"];
  save:(presets:Presets,prior:Presets)=>Promise<Presets>;
  generate:(preview:Preview)=>Promise<void>;
};
export type GridInput={name:string;src:string;width:number;height:number;size:number;shiftX:number;shiftY:number;padding:number};
export type GridResult={size:number;shiftX:number;shiftY:number;width:number;height:number;translate:boolean};
