import { conditions } from "../rules/encounter";
import { classes } from "../spells/schema";
import type { Bonus } from "../spells/engine";
import type { Ability, Overrides, Scores } from "./rules";
import { gearSlot, orderedGear, wornGear } from "../content/crb2/gear";
import { itemChanges, stackChanges } from "../item/changes";
import { allowedChanges, buffActive } from "../item/buff";
import { sealedLocaleItem } from "../content/sealed";
import { decision } from "../governance/policy";
import type { ItemChange } from "../item/contract";
import { drainedLevels } from "./stature";
import { levelCount } from "../depth/rules";

export const stats = ["hp","ac","touch","flat","flatTouch","bab","cmb","cmd","fort","ref","will",
  "initiative","attack","speed"] as const;
export const ruleKinds = ["adjust","set","substitute","bonus","grant","suppress"] as const;
export const predicates = ["always","armored","wounded","bow"] as const;
export const bonusTypes = ["morale","luck","competence","dodge","untyped"] as const;
export const rolls = ["attack","damage","ac","save","skill"] as const;
export const replacements = ["fort","ref","will","initiative","attack","cmb"] as const;
export const abilityKeys = ["str","dex","con","int","wis","cha"] as const;
export const circles = classes.flatMap(k=>Array.from({length:10},(_,l)=>`${k}-${l}`));
export type Rule = {
  kind:typeof ruleKinds[number]; when:typeof predicates[number]; target:string;
  amount:number; type:typeof bonusTypes[number]; ability:Ability; reason:string;
};
export interface Rules {entries:Rule[]; previous?:Rule[]; gm?:string}
export type Source = Omit<Rule,"type"> & {type:ItemChange["type"];source:string;typed?:boolean};
export type Ruling = {values:Overrides; adjustments?:Overrides; slots?:Record<string,{mode:"set"|"adjust";amount:number}>;
  reason:string;gm:string};
export type Facts = {armored:boolean;wounded:boolean;bow:boolean};

export function validRule(v:unknown):v is Rule {
  if (!v || typeof v!=="object" || Array.isArray(v)) return false;
  const o = Object.fromEntries(Object.entries(v));
  if (Object.keys(o).sort().join()!=="ability,amount,kind,reason,target,type,when" ||
      !ruleKinds.includes(o.kind) || !predicates.includes(o.when) || !bonusTypes.includes(o.type) ||
      !abilityKeys.includes(o.ability) || typeof o.reason!=="string" || !o.reason.trim() || o.reason.length>120 ||
      !Number.isSafeInteger(o.amount) || Math.abs(o.amount)>999 || typeof o.target!=="string") return false;
  if (o.kind==="bonus") return rolls.some(k=>k===o.target);
  if (o.kind==="substitute") return replacements.some(k=>k===o.target);
  if (o.kind==="grant" || o.kind==="suppress") return conditions.some(k=>k===o.target);
  return stats.some(k=>k===o.target) || circles.includes(o.target) ||
    (/^pool:[a-z][a-z0-9_-]{0,31}$/.test(o.target) && !(o.target.slice(5) in Object.prototype));
}

export function sourceRules(rules:Rules|undefined,source:string,facts:Facts):Source[] {
  if (!rules) return [];
  if (!Array.isArray(rules.entries) || rules.entries.length>64 || !rules.entries.every(validRule)) {
    console.warn("PF1 Reborn | Invalid rules ignored",source);
    return [];
  }
  return rules.entries.filter(r=>r.when==="always" || facts[r.when]).map(r=>({...r,source}));
}

export function ruleValue(base:number,key:string,rules:Source[],ruling?:Ruling,mods?:Scores,ability?:Ability) {
  const matching = rules.filter(r=>r.target===key);
  const fixed = matching.filter(r=>r.kind==="set").at(-1);
  const sub = matching.filter(r=>r.kind==="substitute").at(-1);
  const substitute = sub && mods && ability ? mods[sub.ability]-mods[ability] : 0;
  const total = fixed?.amount ?? (base+substitute+matching.reduce((n,r)=>n+(r.kind==="adjust"?r.amount:0),0));
  const slot = ruling?.slots?.[key];
  const k = stats.find(k=>k===key);
  if (slot) return slot.mode==="set" ? slot.amount : total+slot.amount;
  return k ? ruling?.values[k] ?? (total+(ruling?.adjustments?.[k]??0)) : total;
}

export function ruleBonuses(rules:Source[]):Bonus[] {
  return rules.flatMap((r,index)=>{
    const stat = rolls.find(k=>k===r.target);
    return r.kind==="bonus" && stat ? [{source:`${r.source}#${index}`,stat,type:r.type,value:r.amount}] : [];
  });
}

export function actorRules(a:foundry.documents.Actor,baseMax:number|(()=>number),suppressed?:ReadonlySet<foundry.documents.Item>,
                           projectedWound?:boolean):Source[] {
  if (!a.system.house) return [];
  const facts:Facts = {bow:a.system.magic.bow,wounded:projectedWound??true,armored:false};
  let worn:Set<foundry.documents.Item["system"]>|undefined;
  const items=[];
  let check:ReturnType<typeof decision>|undefined;
  for (const i of a.items) {
    const s=i.system;
    if (sealedLocaleItem(i)) continue;
    if (i.type==="gear") {
      const slot=gearSlot(s);
      if (a.system.activePolymorph?.mechanics?.meld && ["armor","shield","weapon"].includes(slot??s.kind)) continue;
      if (!s.carried || !s.quantity || s.reserved) continue;
      if (s.kind!=="gear" || slot && slot!=="none") {
        if (!s.equipped) continue;
        worn??=new Set(wornGear(orderedGear(a)));
        if (!worn.has(s)) continue;
      }
      if (s.equipped && (s.kind==="armor" || s.kind==="shield")) facts.armored=true;
    } else if (i.type==="spell" || s.enabled===false ||
        i.type==="buff" && !buffActive(i)) continue;
    if (suppressed?.has(i)) continue;
    if (s.details?.changes?.length || ["gear","feat","buff"].includes(i.type) && s.house?.entries?.length) items.push(i);
  }
  const world = game.settings.get("pf1-reborn","house");
  const all=[
    ...sourceRules(world,"world",facts),
    ...items.flatMap(i=>[
      ...(["gear","feat","buff"].includes(i.type)?sourceRules(i.system.house,`item:${i.id}`,facts):[]),
      ...(i.system.details?.changes?.length && allowedChanges(i,check??=decision())?itemChanges(a,i,facts):[])
    ]),
    ...sourceRules(a.system.house,"actor",facts)
  ];
  let active=all;
  if (projectedWound===undefined && all.some(r=>r.when==="wounded")) {
    const initial=all.filter(r=>r.when!=="wounded");
    const base=typeof baseMax==="function"?baseMax():baseMax;
    const max=a.system.build?Math.max(1,ruleValue(base,"hp",stackChanges(initial),a.system.rulings??undefined)-
      5*(levelCount(a.system)+drainedLevels(a))):base;
    if (a.system.hp.value>=max) active=initial;
  }
  return a.system.build ? stackChanges(active) : active.filter(r=>["bonus","grant","suppress"].includes(r.kind));
}
