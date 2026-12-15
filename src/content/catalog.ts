import { z } from "zod";
import { sha256 } from "@noble/hashes/sha2.js";
import { bytesToHex } from "@noble/hashes/utils.js";
import { abilities, feats, jobs, races } from "../character/rules";
import { skills } from "../character/skills";
import { classes } from "../spells/schema";
import { allSpells, byId } from "../spells/catalog";
import frozen from "../spells/frozen.json";
import samples from "./samples.json";

const text=z.string().trim().min(1).max(8000).refine(s=>!/<[!/?a-z]|\[\[|@[\w-]+\[|[\u0000-\u0008]/i.test(s));
const key=z.string().regex(/^[a-zA-Z][a-zA-Z0-9_-]{0,95}$/).refine(v=>!(v in Object.prototype));
const docId=z.string().regex(/^[a-zA-Z0-9]{16}$/);
const title=text.refine(s=>s.length<=160 && !/\p{C}/u.test(s));
const label=z.strictObject({name:title,description:text});
const origin=(host:string)=>z.url().refine(raw=>{
  const u=new URL(raw);
  return u.origin===`https://${host}` && !u.username && !u.password && u.pathname!=="/";
},`expected https://${host}/`);
const fields={contentId:key,docId,source:origin("aonprd.com"),en:label,cn:label,original:title.optional(),
  legacyIds:z.array(docId).default([]),aliases:z.array(title).default([]),aliasSource:origin("www.d20pfsrd.com").optional(),
  refs:z.array(key).default([])};
const pool=z.strictObject({id:key,unit:z.enum(["round","point","use"]),start:z.int().min(1).max(20),
  base:z.int().min(0).max(99),ability:z.enum(abilities),growth:z.int().min(0).max(20),
  divisor:z.int().min(1).max(20),offset:z.int().min(0).max(20),minimum:z.int().min(0).max(20).default(0)});
const binding=z.strictObject({book:z.enum(classes),level:z.int().min(0).max(9),rank:z.int().min(1).max(30).optional()});
const tier=z.enum(["L1","L2","L3","L4"]);
const entry=z.discriminatedUnion("type",[
  z.strictObject({...fields,type:z.literal("race"),key:z.enum(races)}),
  z.strictObject({...fields,type:z.literal("class"),key:z.enum([...jobs,"magus"]),pools:z.array(pool).max(16)}),
  z.strictObject({...fields,type:z.literal("trait"),category:key,bonuses:z.array(z.strictObject({
    target:z.enum(["initiative","fort","ref","will","ac","cmd","cmb"]),amount:z.int().min(1).max(20)
  }))}),
  z.strictObject({...fields,type:z.literal("skill"),key:key.refine(k=>skills.some(s=>s.id===k)),
    branch:z.string().trim().min(1).max(48).regex(/^[^<>[\]@\p{C}]+$/u).optional()}),
  z.strictObject({...fields,type:z.literal("feat"),key:z.enum(feats)}),
  z.strictObject({...fields,type:z.literal("gear"),subtype:z.enum(["gear","armor","weapon","magic"]),
    price:z.int().min(0).max(1e11),weight:z.number().min(0).max(1e6),defense:z.int().min(0).max(99).optional(),
    dexCap:z.int().min(-1).max(99).optional(),penalty:z.int().min(0).max(99).optional(),
    weapon:z.strictObject({count:z.int().min(1).max(10),faces:z.int().min(2).max(100),
      physical:z.enum(["bludgeoning","piercing","slashing"]),threshold:z.int().min(2).max(20),
      multiplier:z.int().min(2).max(4),range:z.int().min(0).max(10000)}).optional()}),
  z.strictObject({...fields,type:z.literal("spell"),tier,bindings:z.array(binding).min(1)})
]).transform(r=>({...r,original:r.original??r.en.name}));
export type Entry=z.infer<typeof entry>;
export type Pool=z.infer<typeof pool>;
export const normalize=(value:string)=>value.normalize("NFKC").replace(/[‘’]/g,"'").trim().replace(/\s+/g," ").toLowerCase();
const manifest=z.strictObject({version:z.literal(1),rules:z.literal("https://aonprd.com/"),
  naming:z.literal("https://www.d20pfsrd.com/"),terminology:z.literal("https://chm.zhtrpg.com/"),
  legacy:z.record(key,docId),entries:z.array(entry)});
const frozenRows=z.array(z.strictObject({id:key,docId,name:text,cn:text,legacyId:docId,legacyName:text,
  source:text.refine(v=>!/https?:|www\.|\.com\b/i.test(v)),tier,bindings:z.array(binding).min(1)}));

export function family(key:string) {
  return key.startsWith("knowledge")?"knowledge":["craft","perform","profession"].includes(key)?key:undefined;
}
export function branchId(key:string,branch:string) {
  const group=family(key);
  if (!branch || !group) return key;
  const name=normalize(branch);
  const match=skills.find(s=>family(s.id)===group && [s.en,s.cn].some(n=>normalize(n).split("(")[1]?.slice(0,-1)===name));
  return match?.id??`${group}:${name}`;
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
    rows.push(entry.parse({type:"spell",contentId:s.id,docId:s.docId,original:s.legacyName,
      legacyIds:s.legacyId?[s.legacyId]:[],source:`https://aonprd.com/SpellDisplay.aspx?ItemName=${encodeURIComponent(s.legacyName)}`,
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
  const ids=new Set<string>(),docs=new Set<string>(),bridge=new Map<string,string>(),pools=new Set<string>();
  const names=new Map<string,string>(),aliases=new Set<string>(),keys=new Set<string>();
  for (const r of rows) {
    if (ids.has(r.contentId) || docs.has(r.docId)) throw Error(`Duplicate contentId/docId: ${r.contentId}`);
    ids.add(r.contentId);docs.add(r.docId);
    if (r.type==="class" || r.type==="race" || r.type==="skill") {
      const branch=r.type==="skill" && r.branch;
      if (branch && !family(r.key))
        throw Error(`Invalid branch: ${r.contentId}`);
      const k=`${r.type}:${branch?branchId(r.key,branch):r.key}`;
      if (keys.has(k)) throw Error(`Duplicate rules key ${k}`);
      keys.add(k);
    }
    if (new Set(r.legacyIds).size!==r.legacyIds.length || new Set(r.aliases.map(normalize)).size!==r.aliases.length)
      throw Error(`Duplicate bridge ${r.contentId}`);
    if ((r.aliases.length>0)!==!!r.aliasSource || (r.type!=="spell" && r.original!==r.en.name && !r.aliases.includes(r.en.name)))
      throw Error(`Missing naming bridge: ${r.contentId}`);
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
    if (r.type==="class") for (const p of r.pools) {
      if (pools.has(p.id) || !/^[a-z][a-z0-9-]{0,26}$/.test(p.id)) throw Error(`Invalid or duplicate pool ${p.id}`);
      pools.add(p.id);
    }
    if (r.type==="feat" && r.contentId!==r.key) throw Error(`Unknown feat mapping ${r.contentId}`);
    if (r.type==="gear" && ((r.subtype==="weapon")!==!!r.weapon ||
        [r.defense,r.dexCap,r.penalty].some(v=>(r.subtype==="armor")!==(v!==undefined)))) throw Error(`Gear subtype mismatch ${r.contentId}`);
    if (r.type==="spell" && (!byId.has(r.contentId) || new Set(r.bindings.map(b=>b.book)).size!==r.bindings.length ||
        byId.get(r.contentId)?.tier!==r.tier)) throw Error(`Invalid spell template ${r.contentId}`);
  }
  for(const k of aliases) if (bridge.has(k) && bridge.get(k)!==names.get(k)) throw Error(`Conflicting alias ${k}`);
  for (const r of rows) for (const ref of r.refs) if (!ids.has(ref) || ref===r.contentId)
    throw Error(`Broken reference: ${r.contentId} → ${ref}`);
  if (new Set(rows.map(r=>r.type)).size!==7) throw Error("Missing content type");
  return rows;
}
export const catalog:readonly Entry[]=validateContent(samples);
export const catalogById=new Map(catalog.map(e=>[e.contentId,e]));
export const catalogByDoc=new Map(catalog.map(e=>[e.docId,e]));
export function packItem(e:Entry) {
  const system={contentId:e.contentId,summary:e.en.description,...(e.type==="gear" && {
    kind:e.subtype==="armor"?"armor":"gear",quantity:1,price:e.price,weight:e.weight,
    defense:e.defense??0,dexCap:e.dexCap??-1,penalty:e.penalty??0
  }),...(e.type==="skill" && {branch:e.branch??"",rank:0})};
  return {_id:e.docId,name:e.en.name,type:e.type,system};
}
