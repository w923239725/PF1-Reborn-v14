import { z } from "zod";
import { sha256 } from "@noble/hashes/sha2.js";
import { bytesToHex } from "@noble/hashes/utils.js";
import { abilities, jobs, races } from "../character/rules";
import { skills } from "../character/skills";
import { classes, spellIndexName } from "../spells/schema";
import { allSpells, byId } from "../spells/catalog";
export { allSpells as spellDefinitions } from "../spells/catalog";
import frozen from "../spells/frozen.json";
import { contentSource } from "./source";
import { equipmentFields, validEquipment } from "./crb2/gear";
import { coreSource, type Source } from "../governance/sources";
import { prerequisites, validateDependencies } from "../prereq/schema";

export const safeContentText=(s:string)=>!/<[!/?a-z]|\[\[|@[\w-]+\[|[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f-\u009f\p{Bidi_Control}]/iu.test(s);
const text=z.string().max(8000).refine(safeContentText).trim().min(1);
const key=z.string().regex(/^[a-zA-Z][a-zA-Z0-9_-]{0,95}$/).refine(v=>!(v in Object.prototype));
const docId=z.string().regex(/^[a-zA-Z0-9]{16}$/);
const title=z.string().refine(s=>!/\p{C}/u.test(s)).pipe(text).refine(s=>s.length<=160);
const label=z.strictObject({name:title,description:text});
const origin=(host:string)=>z.string().regex(/^https:\/\/[^@/\\?#\s\p{C}]+\/[^\s\p{C}]*$/iu).pipe(z.url()).refine(raw=>{
  const u=new URL(raw);
  return u.origin===`https://${host}` && !u.username && !u.password && u.pathname!=="/";
},`expected https://${host}/`);
const fields={contentId:key,docId,source:origin("aonprd.com"),en:label,cn:label,original:title.optional(),
  originalHash:z.string().regex(/^[0-9a-f]{64}$/).optional(),
  legacyIds:z.array(docId).default([]),aliases:z.array(title).default([]),aliasSource:origin("www.d20pfsrd.com").optional(),
  refs:z.array(key).default([]),prerequisites:prerequisites.optional()};
const level=z.int().min(1).max(20);
const pool=z.strictObject({id:key,en:title.optional(),cn:title.optional(),unit:z.enum(["round","point","use","foot","minute"]),start:level,
  base:z.int().min(0).max(99),ability:z.enum(abilities).optional(),growth:z.int().min(0).max(30),
  divisor:level,offset:z.int().min(0).max(20),minimum:z.int().min(0).max(20).default(0),
  unlimitedAt:level.optional(),stepAt:level.optional(),end:level.optional(),oncePerRound:z.boolean().optional(),
  otherLevels:z.boolean().optional(),source:origin("aonprd.com").optional(),
  feature:z.enum(["object","wildShape","minorMagic","majorMagic","resiliency","defensiveRoll","bloodObject"]).optional()
}).refine(p=>(p.end??20)>=p.start && (p.unlimitedAt??21)>p.start && (p.stepAt??21)>p.start);
const option=z.strictObject({id:key,en:title,cn:title,source:origin("aonprd.com"),pools:z.array(pool).min(1).max(8)});
const growth=z.strictObject({level,en:text,cn:text});
const targets=new Set(["initiative","fort","ref","will","ac","cmd","cmb",...skills.map(s=>`skill:${s.id}`)]);
const binding=z.strictObject({book:z.enum(classes),level:z.int().min(0).max(9),rank:z.int().min(1).max(30).optional()});
const tier=z.enum(["L1","L2","L3","L4"]);
const entry=z.discriminatedUnion("type",[
  z.strictObject({...fields,type:z.literal("race"),key:z.enum(races),
    modifiers:z.partialRecord(z.enum(abilities),z.int().min(-2).max(2)),flexible:z.boolean(),
    size:z.enum(["medium","small"]),speed:z.union([z.literal(20),z.literal(30)]),
    senses:z.array(z.enum(["lowLight","darkvision60"])).max(2)}),
  z.strictObject({...fields,type:z.literal("class"),key:z.enum([...jobs,"magus"]),pools:z.array(pool).max(16),
    features:z.array(growth).max(20).default([]),options:z.array(option).max(40).default([])}),
  z.strictObject({...fields,type:z.literal("trait"),category:key.refine(k=>k===k.toLowerCase()),bonuses:z.array(z.strictObject({
    target:z.string().refine(k=>targets.has(k)),amount:z.int().min(1).max(20)
  })).refine(rows=>new Set(rows.map(v=>v.target)).size===rows.length)}),
  z.strictObject({...fields,type:z.literal("skill"),key:key.refine(k=>skills.some(s=>s.id===k)),
    branch:z.string().regex(/^[^<>[\]@\p{C}]+$/u).trim().min(1).max(48).optional()}),
  z.strictObject({...fields,type:z.literal("feat"),key,category:z.enum(["general","combat","metamagic","creation"]),tier}),
  z.strictObject({...fields,type:z.literal("gear"),...equipmentFields}),
  z.strictObject({...fields,type:z.literal("spell"),tier,bindings:z.array(binding).min(1)})
]).transform(r=>({...r,original:r.original??r.en.name}));
type ParsedEntry=z.infer<typeof entry>;
export type Entry=ParsedEntry & Source;
export type ClassEntry=Extract<Entry,{type:"class"}>;
export type Pool=z.infer<typeof pool>;
export const normalize=(value:string)=>value.normalize("NFKC").replace(/[‘’]/g,"'").trim().replace(/\s+/g," ").toLowerCase();
export const nameHash=(s:string)=>bytesToHex(sha256(new TextEncoder().encode(normalize(s))));
const manifest=z.strictObject({version:z.literal(1),rules:z.literal("https://aonprd.com/"),
  naming:z.literal("https://www.d20pfsrd.com/"),terminology:z.literal("https://chm.zhtrpg.com/"),
  legacy:z.record(key,docId),entries:z.array(entry)});
const frozenRows=z.array(z.strictObject({id:key,docId,name:text,cn:text,legacyId:docId,legacyName:text,
  source:z.string().regex(/^(?:CRB|APG|ACG|UC|UM|CoP|Player Companion)(?: p\.\d+)?$/),tier,bindings:z.array(binding).min(1)}));

export function family(key:string) {
  return key.startsWith("knowledge")?"knowledge":["craft","perform","profession"].includes(key)?key:undefined;
}
const legacySkills=new Map(Object.entries({acrobatics:"杂技",craft:"手艺（制陶）",disableDevice:"拆解机关",
  escapeArtist:"脱逃",handleAnimal:"驯兽",perform:"表演（歌唱）",useMagicDevice:"操控魔法物品"}));
export function oldSkillName(e:ParsedEntry) {
  if (e.type!=="skill") return;
  return e.branch?(e.key==="craft"?e.cn.name.replace(/^工艺/,"手艺"):undefined):legacySkills.get(e.key);
}
function branchIndex(rows:readonly ParsedEntry[]) {
  const index=new Map<string,string>();
  const register=(group:string,id:string,aliases:string[])=>{
    for(const value of aliases) {
      const k=`${group}:${normalize(value)}`;
      if (index.has(k) && index.get(k)!==id) throw Error(`Duplicate skill branch ${k}`);
      index.set(k,id);
    }
  };
  const suffix=(s:string)=>normalize(s).match(/\(([^()]+)\)$/)?.[1];
  for (const r of rows) if (r.type==="skill") {
    const group=family(r.key);
    if (!group) continue;
    const legacy=oldSkillName(r);
    const labels=[r.en.name,r.cn.name,...(legacy?[legacy]:[])];
    register(group,r.branch?`${group}:${normalize(r.branch)}`:r.key,
      [...(r.branch?[r.branch]:[]),...labels,...labels.flatMap(s=>suffix(s)??[])]);
  }
  return index;
}
export function branchId(key:string,branch:string,index=branches) {
  const group=family(key);
  if (!branch || !group) return key;
  const name=normalize(branch);
  return index.get(`${group}:${name}`)??`${group}:${name}`;
}

// The spell engine remains the sole owner of recipes and class bindings.
export function validateContent(raw:unknown,legacy:unknown=frozen) {
  const {entries:rows,legacy:links}=manifest.parse(raw);
  for (const [id,old] of Object.entries(links)) {
    const e=rows.find(r=>r.contentId===id);
    if (!e) throw Error(`Unresolved legacy target ${id}`);
    e.legacyIds.push(old);
  }
  const old=frozenRows.parse(legacy);
  if (old.length!==frozen.length || new Set(old.map(r=>r.id)).size!==old.length ||
      new Set(old.map(r=>r.legacyId)).size!==old.length) throw Error("Duplicate or incomplete frozen spell input");
  for (const r of old) {
    const s=byId.get(r.id);
    if (!s || s.docId!==r.docId || s.tier!==r.tier || JSON.stringify(s.bindings)!==JSON.stringify(r.bindings))
      throw Error(`Spell registry mismatch: ${r.id}`);
  }
  for (const s of allSpells) {
    const title=spellIndexName(s);
    rows.push(entry.parse({type:"spell",contentId:s.id,docId:s.docId,original:title,
      legacyIds:s.legacyId?[s.legacyId]:[],source:s.source.startsWith("https://")?s.source:
        `https://aonprd.com/SpellDisplay.aspx?ItemName=${encodeURIComponent(title)}`,
      en:{name:s.name,description:s.rule.en},cn:{name:s.cn,description:s.rule.zh},tier:s.tier,bindings:s.bindings}));
  }
  for (const s of skills) {
    const contentId=`skill-${s.id}`;
    const docId=bytesToHex(sha256(new TextEncoder().encode(contentId))).slice(0,16);
    const base=s.en.split(" (")[0];
    rows.push(entry.parse({type:"skill",key:s.id,contentId,docId,source:`https://aonprd.com/Skills.aspx?ItemName=${encodeURIComponent(base)}`,
      en:{name:s.en,description:`${s.ability.toUpperCase()} · ${s.trained?"Trained":"Untrained checks allowed"}; check penalty ×${s.penalty}.`},
      cn:{name:s.cn,description:`${s.ability.toUpperCase()} · ${s.trained?"需受训":"允许未受训检定"}；检定罚值 ×${s.penalty}。`}}));
  }
  const index=branchIndex(rows);
  const ids=new Set<string>(),docs=new Set<string>(),bridge=new Map<string,string>(),pools=new Set<string>();
  const names=new Map<string,string>(),aliases=new Set<string>(),keys=new Set<string>();
  for (const r of rows) {
    if (ids.has(r.contentId) || docs.has(r.docId)) throw Error(`Duplicate contentId/docId: ${r.contentId}`);
    ids.add(r.contentId);docs.add(r.docId);
    if (r.type==="class" || r.type==="race" || r.type==="skill") {
      const branch=r.type==="skill" && r.branch;
      if (branch && !family(r.key))
        throw Error(`Invalid branch: ${r.contentId}`);
      const k=`${r.type}:${branch?branchId(r.key,branch,index):r.key}`;
      if (keys.has(k)) throw Error(`Duplicate rules key ${k}`);
      keys.add(k);
    }
    if (new Set(r.legacyIds).size!==r.legacyIds.length || new Set(r.aliases.map(normalize)).size!==r.aliases.length)
      throw Error(`Duplicate bridge ${r.contentId}`);
    if ((r.aliases.length>0)!==!!r.aliasSource || (r.type!=="spell" && r.original!==r.en.name) ||
        (r.originalHash && (!r.aliases.includes(r.en.name) || bridge.has(r.originalHash))))
      throw Error(`Missing naming bridge: ${r.contentId}`);
    if (r.originalHash) bridge.set(r.originalHash,r.contentId);
    // Natural names may coincide across types (Fly is both a skill and a spell).
    for(const name of [r.contentId,r.docId,...r.legacyIds]) {
      const k=normalize(name);
      if (bridge.has(k) && bridge.get(k)!==r.contentId) throw Error(`Conflicting Babele key ${k}: ${bridge.get(k)} / ${r.contentId}`);
      bridge.set(k,r.contentId);
    }
    for(const name of [r.en.name,r.original,...r.aliases]) {
      const k=normalize(name),typed=`${r.type}:${k}`;
      const alias=r.aliases.some(a=>normalize(a)===k);
      if (names.has(typed) && names.get(typed)!==r.contentId ||
          (alias || aliases.has(k)) && names.has(k) && names.get(k)!==r.contentId)
        throw Error(`Conflicting Babele name ${name}`);
      names.set(typed,r.contentId);names.set(k,r.contentId);
      if (alias) aliases.add(k);
    }
    if (r.type==="class") {
      if ((r.key!=="magus" && (r.features.length!==20 || r.features.some((v,i)=>v.level!==i+1))) ||
          new Set(r.options.map(o=>o.id)).size!==r.options.length) throw Error(`Invalid class progression: ${r.key}`);
      for (const p of [...r.pools,...r.options.flatMap(o=>o.pools)]) {
        if (pools.has(p.id) || !/^[a-z][a-z0-9-]{0,26}$/.test(p.id)) throw Error(`Invalid or duplicate pool ${p.id}`);
        pools.add(p.id);
      }
    }
    if (r.type==="feat" && r.contentId!==r.key) throw Error(`Unknown feat mapping ${r.contentId}`);
    if (r.type==="gear" && !validEquipment(r)) throw Error(`Gear subtype mismatch ${r.contentId}`);
    if (r.type==="spell" && (!byId.has(r.contentId) || new Set(r.bindings.map(b=>b.book)).size!==r.bindings.length ||
        byId.get(r.contentId)?.tier!==r.tier)) throw Error(`Invalid spell template ${r.contentId}`);
  }
  for(const k of aliases) if (bridge.has(k) && bridge.get(k)!==names.get(k)) throw Error(`Conflicting alias ${k}`);
  for (const k of names.keys()) if (bridge.has(nameHash(k))) throw Error("Private match key in public names");
  for (const r of rows) for (const ref of r.refs) if (!ids.has(ref) || ref===r.contentId)
    throw Error(`Broken reference: ${r.contentId} → ${ref}`);
  if (new Set(rows.map(r=>r.type)).size!==7) throw Error("Missing content type");
  validateDependencies(rows);
  return rows.map(row=>({...row,...coreSource(row.contentId,row.type)}));
}
export const catalog:readonly Entry[]=validateContent(contentSource);
const branches=branchIndex(catalog);
export const catalogByBranch=new Map(catalog.flatMap(e=>e.type==="skill"?
  [[branchId(e.key,e.branch??""),e] as const]:[]));
const privateNames=new Map(catalog.flatMap(e=>e.originalHash?[[e.originalHash,e.en.name] as const]:[]));
export function publicName(value:string) {
  return privateNames.get(nameHash(value))??value;
}
export const catalogById=new Map(catalog.map(e=>[e.contentId,e]));
export const catalogByDoc=new Map(catalog.map(e=>[e.docId,e]));
export function packItem(e:Entry) {
  const system={contentId:e.contentId,summary:e.en.description,sourceBook:e.sourceBook,sourcePack:e.sourcePack,
    ...(e.sourcePage && {sourcePage:e.sourcePage}),...(e.type==="gear" && {
    kind:e.subtype==="armor" || e.subtype==="shield"?e.subtype:"gear",quantity:1,price:e.price,weight:e.weight,
    carried:true,equipped:false,defense:e.defense??0,dexCap:e.dexCap??-1,penalty:e.penalty??0,
    restrictive:e.armor?.category==="medium" || e.armor?.category==="heavy",heavy:e.armor?.category==="heavy"
  }),...(e.type==="skill" && {branch:e.branch??"",rank:0})};
  return {_id:e.docId,name:e.en.name,type:e.type,system};
}
