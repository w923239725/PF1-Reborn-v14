import type { Derived, Extensions } from "../character/rules";
import { z } from "zod";
import { mod, rankBudget } from "../character/rules";
import { ruleValue, type Source } from "../character/house";
import { byOrder } from "./order";
import { sealedLocaleItem } from "./sealed";
import { branchId, catalogByBranch, catalogById, family, type ClassEntry, type Pool } from "./catalog";
import { sourceFields } from "../governance/sources";
export {branchId,family} from "./catalog";

type Actor=foundry.documents.Actor;
type Item=foundry.documents.Item;
export const creatureSchema=z.strictObject({
  ...sourceFields,
  level:z.int().min(0).max(30).optional(),challengeRating:z.number().min(0).max(100).optional(),
  creatureType:z.string().regex(/^[a-z][a-z -]{0,59}$/i).optional(),
  traits:z.array(z.string().regex(/^[\p{L}\p{N} _-]{1,60}$/u)).max(40).optional()
});
export function creatureTags(a:Actor) {
  const parsed=creatureSchema.safeParse(a.system.creature??{});
  if (!parsed.success) {
    console.warn("PF1 Reborn | Invalid creature tags",a.uuid);
    return {};
  }
  return parsed.data;
}
export function definition(i:Item) {
  const e=catalogById.get(i.system.contentId??"");
  return e?.type===i.type?e:undefined;
}

export function traits(a:Actor) {
  const seen=new Set<string>();
  return [...(a.items??[])].flatMap(i=>{
    if (i.type!=="trait" || sealedLocaleItem(i)) return [];
    const entry=definition(i);
    return entry?.type==="trait"?[{item:i,entry}]:[];
  }).sort((a,b)=>byOrder(a.item,b.item)).map(row=>{
    const active=row.item.system.enabled!==false && !seen.has(row.entry.category);
    if (active) seen.add(row.entry.category);
    return {...row,active};
  });
}

export function traitRules(a:Actor,chosen=traits(a)) {
  const best=new Map<string,Source>();
  for (const {entry,active} of chosen) if (active) for (const {target,amount} of entry.bonuses) {
    if ((best.get(target)?.amount??0)>=amount) continue;
    best.set(target,{target,amount,kind:"adjust",when:"always",type:"trait",typed:true,ability:"str",
      reason:entry.en.name,source:`trait:${entry.contentId}`});
  }
  return [...best.values()];
}

export function capacity(p:Pool,level:number,modifier:number,otherLevels=0) {
  if (level<p.start || level>(p.end??20) || level>=(p.unlimitedAt??21)) return 0;
  return Math.max(0,p.base+Math.max(p.minimum,Math.floor((level-p.offset)*p.growth/p.divisor))+
    (p.ability?modifier:0)+Number(level>=(p.stepAt??21))+(p.otherLevels?Math.floor(otherLevels/4):0));
}
export function pathsFor(e:ClassEntry,d:Derived) {
  if (e.key==="druid" && !d.features.includes("domain")) return [];
  if (e.key==="wizard") return e.options.filter(o=>(o.id!=="universalist")===d.features.includes("specialist"));
  return e.options;
}
const activeClass=(i:Item)=>i.type==="class" && i.system.enabled!==false && !sealedLocaleItem(i);
export function sharedDomain(a:Actor,d:Derived,override?:{job:string;path:string;second:string}) {
  if (!d.levels.cleric || !d.levels.druid || !d.features.includes("domain")) return;
  const path=(job:string)=>{
    if (override?.job===job) return [override.path,override.second];
    const item=[...a.items].filter(i=>activeClass(i) && i.system.contentId===`class-${job}`).sort(byOrder)[0];
    return [item?.system.path,item?.system.secondPath];
  };
  const [nature]=path("druid");
  return nature && path("cleric").includes(nature)?nature:undefined;
}
export function bondSource(a:Actor,d:Derived) {
  if (d.features.includes("familiar")) return "familiar";
  if (d.levels.wizard && d.features.includes("object") && [...a.items].some(i=>
    activeClass(i) && i.system.contentId==="class-wizard")) return "wizard";
  return "sorcerer";
}
const poolFeature=new Map(Object.entries({performance:"bardicPerformance",channel:"channelEnergy",ki:"kiPool",
  "lay-on-hands":"layOnHands","stunning-fist":"stunningFist",smite:"smiteEvil","divine-bond":"divineBond"}));
function selectedPowers(e:ClassEntry,item:Item,d:Derived|undefined,bond:ReturnType<typeof bondSource>|undefined,conflict?:string) {
  if (!d) return e.pools.filter(p=>!p.feature);
  const paths=pathsFor(e,d);
  const selected=new Set([e.key==="wizard" && !d.features.includes("specialist")?"universalist":item.system.path]);
  if (e.key==="cleric") selected.add(item.system.secondPath);
  const extra=paths.filter(o=>selected.has(o.id) &&
    (!(e.key==="cleric" || e.key==="druid") || o.id!==conflict)).flatMap(o=>o.pools);
  return [...e.pools,...extra].filter(p=>{
    if (d.replaced?.includes(`${e.key}:${p.feature??poolFeature.get(p.id)??p.id}`)) return false;
    if (p.feature==="object") return bond==="wizard";
    if (p.feature==="bloodObject") return bond==="sorcerer" && item.system.secondPath==="object";
    return !p.feature || d.features.includes(p.feature);
  });
}
export function classPools(a:Actor,d?:Derived) {
  const ids=new Set<string>();
  const conflict=d && sharedDomain(a,d);
  const bond=d && bondSource(a,d);
  return [...(a.items??[])].filter(activeClass).sort(byOrder).flatMap(item=>{
    const e=definition(item);
    if (e?.type!=="class" || ids.has(e.key)) return [];
    ids.add(e.key);
    const level=d && e.key!=="magus"?d.levels[e.key]:item.system.rank??0;
    return selectedPowers(e,item,d,bond,conflict).filter(p=>level<=(p.end??20)).map(p=>{
      const ability=!p.ability?0:d?.mods[p.ability]??(a.system.npcScores?.[p.ability]!=null?mod(a.system.npcScores[p.ability]!):undefined);
      // A multiclass character never gains a second daily use by acquiring a wizard level.
      const key=p.feature==="bloodObject"?"crb-bonded-object":`crb-${p.id}`;
      const available=!!d && level>=p.start && ability!==undefined;
      return {key,itemId:item.id,job:e.key,level,unit:p.unit,en:p.en??"Arcane pool",cn:p.cn??"奥术池",
        start:p.start,atWill:available && level>=(p.unlimitedAt??21),oncePerRound:p.unit==="round" || !!p.oncePerRound,
        available,max:available?capacity(p,level,ability,d.level-level):0};
    });
  });
}
export function derivedPools(a:Actor,base:Extensions["pools"],d?:Derived) {
  const pools={...base};
  for(const k of ownedPools) delete pools[k];
  for (const p of classPools(a,d)) {
    if (p.atWill) continue;
    const max=p.available && d?Math.max(0,ruleValue(p.max,`pool:${p.key}`,d.rules)):p.max;
    pools[p.key]={max,spent:base[p.key]?.spent??0,refresh:"rest"};
  }
  if (d) for (const target of new Set(d.rules.map(r=>r.target))) if (target.startsWith("pool:")) {
    const key=target.slice(5);
    if (ownedPools.has(key)) continue;
    const pool=base[key]??{max:0,spent:0,refresh:"rest" as const};
    pools[key]={...pool,max:Math.max(0,ruleValue(pool.max,target,d.rules))};
  }
  return pools;
}

const ownedPools=new Set([...catalogById.values()].flatMap(e=>e.type==="class"?
  [...e.pools,...e.options.flatMap(o=>o.pools)].map(p=>`crb-${p.id}`):[]));
export function specialties(a:Actor) {
  return [...(a.items??[])].filter(item=>item.type==="skill" && item.system.enabled!==false && !sealedLocaleItem(item)).sort(byOrder).flatMap(item=>{
    const e=definition(item);
    if (e?.type!=="skill") return [];
    const branch=item.system.branch?.trim()||e.branch||"";
    const id=branchId(e.key,branch);
    return [{id,key:e.key,branch,rank:item.system.rank??0,itemId:item.id,contentId:e.contentId}];
  });
}
export function applySpecialties(d:Derived,list:ReturnType<typeof specialties>,human:boolean) {
  const base=new Map(d.ranks.map(r=>[r.id,r]));
  const seen=new Set<string>();
  let left=Math.max(0,rankBudget(d,human)-d.ranks.reduce((sum,s)=>sum+s.rank,0));
  for (const row of list) {
    const builtin=base.get(row.id);
    const skill=builtin??base.get(row.key);
    if (!skill || seen.has(row.id)) continue;
    seen.add(row.id);
    const old=builtin?.rank??0;
    const rank=Math.max(old,Math.min(d.level,row.rank,old+left));
    left-=rank-old;
    const target=`skill:${skill.id.split(":")[0]}`;
    if (builtin) {
      if (!d.rules.some(r=>r.kind==="set" && r.target===target))
        skill.total+=rank-skill.rank+Number(!skill.rank && !!rank && skill.classSkill)*3;
      skill.rank=rank;
    } else {
      const classSkill=family(skill.id)==="knowledge"?!!(d.levels.wizard || d.levels.bard):skill.classSkill;
      const baseTotal=d.mods[skill.ability]+rank+Number(classSkill && !!rank)*3-d.enc.penalty*skill.penalty-d.negativePenalty;
      const total=ruleValue(baseTotal,target,d.rules);
      // Cache only canonical fallbacks. The view resolves current client translations at display time.
      const mapped=catalogByBranch.get(row.id);
      d.ranks.push({...skill,classSkill,id:row.id,en:mapped?.en.name??`${skill.en.split(" (")[0]} (${row.branch})`,
        cn:mapped?.cn.name??`${skill.cn.split("（")[0]}（${row.branch}）`,rank,total});
    }
  }
  return d;
}
