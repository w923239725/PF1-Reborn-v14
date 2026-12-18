import { z } from "zod";
import { abilityKeys, ruleBonuses, validRule, type Rule } from "../character/house";
import { conditions, validDie } from "./encounter";
import { energyTypes } from "./mitigation";
import type { Outcome } from "../spells/engine";

export const templates=["weapon","wondrous","armor","sla","special","breath","gaze","buff"] as const;
export const packet=z.strictObject({
  type:z.enum(["physical","untyped","force",...energyTypes]),count:z.int().min(0).max(40),
  faces:z.int().min(2).max(100),flat:z.int().min(-999).max(10000)
});
export const branch=z.strictObject({
  condition:z.enum(conditions).optional(),rounds:z.int().min(1).max(999999),
  rules:z.array(z.custom<Rule>(v=>validRule(v) && v.kind==="bonus" && v.when==="always")).max(16).default([])
}).refine(v=>v.condition || v.rules.length);
export const technique=z.strictObject({
  template:z.enum(templates),action:z.enum(["standard","move","swift","full"]).default("standard"),
  attack:z.enum(["none","normal","touch","rangedTouch"]).default("none"),
  bonus:z.int().min(-999).max(999).default(0),
  save:z.enum(["none","fort","ref","will"]).default("none"),
  check:z.enum(["half","negate","full"]).default("negate"),
  dc:z.int().min(0).max(100).default(10),ability:z.enum(abilityKeys).optional(),
  sr:z.boolean().default(false),cl:z.int().min(1).max(20).default(1),
  uses:z.int().min(0).max(999).default(0),
  parts:z.array(packet).max(6).default([]),fail:branch.optional(),success:branch.optional(),
  spell:z.string().regex(/^[a-z0-9-]+$/).max(80).optional(),
  manual:z.string().trim().min(1).max(500).optional()
}).refine(v=>!!(v.manual || v.spell || v.parts.length || v.fail || v.success) &&
  (v.save!=="none" || !v.success) && (!v.spell || !v.parts.length));
export type Technique=z.infer<typeof technique>;
export type Branch=z.infer<typeof branch>;
export const itemType=(key:Technique["template"])=>key==="buff"?"buff":["weapon","wondrous","armor"].includes(key)?"gear":"feat";
export function compatible(item:{type:string;system:{kind?:string}},key:Technique["template"]) {
  if (item.type!==itemType(key)) return false;
  if (item.type!=="gear") return true;
  return key==="armor"?item.system.kind==="armor" || item.system.kind==="shield":item.system.kind==="gear";
}
export function deviceOnly(item:foundry.documents.Item) {
  return ["potion","scroll","wand"].includes(item.system.product?.recipe?.kind??"");
}

export function branchGrant(key:string,caster:string,subject:string,b:Branch) {
  return {caster,subject,spell:key,rounds:b.rounds,condition:b.condition,
    bonuses:ruleBonuses(b.rules.map(r=>({...r,source:key})))};
}

export interface Checks {
  penetrationBonus?:number;
  caster:string;subject:string;key:string;amounts:number[];
  dc:number;sr:number;penetration:number;save:number|null;saveDie:number;
  attack:number;attackDie:number;ac:number|null;miss:boolean;
}
export function resolveTechnique(t:Technique,x:Checks,saveRuling?:boolean):Outcome {
  const out:Outcome={subject:x.subject,healing:0,damage:[]};
  if (t.manual || t.spell || x.amounts.length!==t.parts.length ||
      !x.amounts.every(v=>Number.isSafeInteger(v) && v>=0) || !Number.isInteger(x.dc) || x.dc<1 ||
      ![x.attackDie,x.penetration,x.saveDie].every(validDie)) throw new RangeError("Invalid technique input");
  if (t.attack!=="none") {
    if (x.ac===null || !Number.isInteger(x.ac)) throw new RangeError("Missing AC");
    out.hit=!x.miss && (x.attackDie===20 || x.attackDie!==1 && x.attackDie+x.attack>=x.ac);
    if (!out.hit) return out;
  }
  if (t.sr && x.caster!==x.subject && x.sr>0) {
    out.resisted=x.penetration+t.cl+(x.penetrationBonus??0)<x.sr;
    if (out.resisted) return out;
  }
  if (t.save!=="none") {
    if (x.save===null || !Number.isInteger(x.save)) throw new RangeError("Missing save");
    out.saved=saveRuling??(x.saveDie===20 || x.saveDie!==1 && x.saveDie+x.save>=x.dc);
  }
  const grouped=new Map<string,number>();
  for (const [i,p] of t.parts.entries()) grouped.set(p.type,(grouped.get(p.type)??0)+x.amounts[i]);
  for (const [type,n] of grouped) out.damage.push({type,amount:!out.saved || t.check==="full"?n:
    t.check==="half"?Math.floor(n/2):0});
  const grant=out.saved?t.success:t.fail;
  if (grant) out.grant=branchGrant(x.key,x.caster,x.subject,grant);
  return out;
}
