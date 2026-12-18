import { createHash } from "node:crypto";
import { mkdir, mkdtemp, readFile, readdir, rename, rm, writeFile } from "node:fs/promises";
import { join, resolve } from "node:path";
import { pathToFileURL } from "node:url";
import { compilePack } from "@foundryvtt/foundryvtt-cli";
import { zipSync } from "fflate";
import { runnerImport } from "vite";
import { z } from "zod";
import icons from "../src/content/icons.json" with {type:"json"};
import { contentIcon } from "./content-icons.mjs";
import { checkPublicData } from "./validate-content.mjs";
import { checkText, dataHash, requiredSection15, validateSection15 } from "./validate-creatures.mjs";

const hash = text => createHash("sha256").update(text).digest("hex");
const normalize = s => s.normalize("NFKC").replace(/[‘’]/g,"'").trim().replace(/\s+/g," ").toLowerCase();
const slug = z.string().regex(/^[a-z][a-z0-9]*(?:-[a-z0-9]+)*$/);
const version = z.string().regex(/^\d+\.\d+\.\d+$/);
const bookSchema = z.strictObject({
  id:slug, version, minimum:version, en:z.string(), cn:z.string(), section15:z.string().min(1).regex(/^[^\r\n]+$/),
  parts:z.array(slug).min(1), priority:z.int().min(-10000).max(10000).default(0),
  replacesPacks:z.array(slug).default([])
});
const common = {
  slug, name:z.string().min(1).max(160), description:z.string().min(1).max(8000),
  source:z.string().regex(/^https:\/\/aonprd\.com\/[a-zA-Z]+\.aspx[?#][^\s<>\\]+$/),
  page:z.int().positive(), tier:z.literal("L3"),
  originalHash:z.string().regex(/^[0-9a-f]{64}$/).optional(),
  aliasSource:z.string().regex(/^https:\/\/www\.d20pfsrd\.com\/[^\s<>]+$/).optional()
};
const binding = z.strictObject({book:slug,level:z.int().min(0).max(9)});
const object = z.record(z.string(),z.unknown());
const entrySchema = z.discriminatedUnion("type",[
  z.strictObject({...common,type:z.literal("class"),archetype:object.optional(),classOption:object.optional(),prerequisites:object.optional()}),
  z.strictObject({...common,type:z.literal("feat"),prerequisites:object}),
  z.strictObject({...common,type:z.literal("trait")}),
  z.strictObject({...common,type:z.literal("spell"),tier:z.literal("L4"),bindings:z.array(binding).min(1),
    action:z.enum(["standard","swift","immediate","full","manual"]).optional(),
    apgBindings:z.array(binding).optional()}),
  z.strictObject({...common,type:z.literal("gear"),subtype:z.enum(["gear","weapon","shield","armor","magic","accessory"]),
    price:z.int().min(0).max(100000000000),weight:z.number().min(0).max(1000000),cl:z.int().min(1).max(20).optional(),
    defense:z.int().min(0).max(99).optional(),dexCap:z.int().min(-1).max(99).optional(),penalty:z.int().min(0).max(99).optional(),
    armorCategory:z.enum(["light","medium","heavy"]).optional()})
]);
const json = async file => JSON.parse(await readFile(file,"utf8"));
const directory = key => `integrations/pf1-reborn-${slug.parse(key)}`;
const packId = book => `pf1-reborn-${book.id}`;
const identity = (book,row) => `${packId(book)}--${row.slug}`;
const docId = id => hash(`Item:${id}`).slice(0,16);

export async function readBook(key) {
  const dir=directory(key), book=bookSchema.parse(await json(join(dir,"book.json")));
  if (book.id!==key || new Set(book.parts).size!==book.parts.length) throw Error("Wrong book or duplicate part");
  const rows=[];
  for (const part of book.parts) {
    const data=z.array(entrySchema).min(1).parse(await json(join(dir,`${part}.json`)));
    rows.push(...data);
  }
  return {book,rows};
}

// A translation match never imports prose, actions or data from the source file.
export function matchNames(book, rows, sources) {
  const names=new Map();
  for (const {entries,kind=""} of sources) for (const [key,entry] of Object.entries(entries)) {
    if (typeof entry?.name!=="string") continue;
    const original=entry.id??key;
    if (typeof original!=="string") continue;
    const label=entry.name.replace(/\s*[(（][A-Za-z][^（）]*[)）]\s*$/u,"").trim();
    const value=kind==="archetype"?label.replace(/（[^（）]+）$/u,""):label;
    if (!/\p{Script=Han}/u.test(value) || /[<>\p{C}]|\[\[|@[\w-]+\[/u.test(value)) continue;
    const keys=[original];
    if (kind==="trait") keys.push(original.replace(/ \([^)]+\)$/,""));
    for (const name of keys) {
      const k=kind+":"+hash(normalize(name));
      if (!names.has(k)) names.set(k,new Set());
      names.get(k).add(value);
    }
  }
  return Object.fromEntries(rows.flatMap(row=>{
    const id=identity(book,row);
    const kind=row.archetype?"archetype":row.classOption?"option":row.type;
    const name=row.archetype?`${row.archetype.classId.slice(6)} (${row.name})`:
      row.classOption?.pool.endsWith("-bloodline")?`${row.name} Bloodline`:
      row.classOption?.pool.endsWith("-subdomain")?`${row.name} Subdomain`:
      row.classOption?.pool.endsWith("-school")?`${row.name} School`:row.name;
    for (const k of [hash(normalize(id)),hash(docId(id)),row.originalHash,hash(normalize(name))].filter(Boolean)) {
      const found=names.get(`${kind}:${k}`)??names.get(`:${k}`);
      if (found) return found.size===1 ? [[row.slug,[...found][0]]] : [];
    }
    return [];
  }));
}

export async function licenseFor(book) {
  const master=(await readFile("OGL-1.0a.txt","utf8")).replaceAll("\r\n","\n");
  const [terms,tail]=master.split("\n15. COPYRIGHT NOTICE\n");
  if (dataHash(terms)!=="cfdbabe2524fd9d182edcc34ed0b28bb1e29c03df7882f30a5318ab47edd7429")
    throw Error("OGL terms changed");
  const notice=tail.split("\n====")[0];
  if (notice.split("\n").filter(line=>line===book.section15).length!==1)
    throw Error(`Unverified Section 15 for ${book.id}`);
  const lines=[...requiredSection15.slice(0,-1),book.section15,requiredSection15.at(-1),
    `PF1 Reborn ${book.id.toUpperCase()} expansion. Copyright 2026, PF1 Reborn Contributors.`];
  const license=`${terms}\n15. COPYRIGHT NOTICE\n\n${lines.join("\n\n")}\n\n`+
    `================================================================================\n`+
    `The game mechanics in this module are Open Game Content. Product Identity, trademarks,\n`+
    `and artwork are excluded. Foundry icons are referenced by path only.\n`;
  const checked=validateSection15(license);
  if (checked.size!==lines.length || !checked.has(book.section15)) throw Error("Incomplete expansion credits");
  return license;
}

function scanPublic(value, location) {
  if (typeof value==="string" && value) checkText(/^https:\/\//.test(value)?decodeURIComponent(value):value,location);
  else if (value && typeof value==="object") {
    for (const [key,field] of Object.entries(value)) scanPublic(field,`${location}.${key}`);
  }
}

function checkRow(row) {
  const url=new URL(row.source);
  const pages={
    class:["ClassDisplay","ArchetypeDisplay","BloodlineDisplay","DomainDisplay","SchoolDisplay","BarbarianRagePowers","RogueTalents"],
    feat:["FeatDisplay"],trait:["TraitDisplay"],gear:["EquipmentArmorDisplay","EquipmentWeaponsDisplay","EquipmentMiscDisplay","MagicWondrousDisplay"],
    spell:["SpellDisplay"]
  };
  const anchored=url.pathname==="/RogueTalents.aspx" || url.pathname==="/BarbarianRagePowers.aspx";
  if (!pages[row.type].some(page=>url.pathname===`/${page}.aspx`) || !!row.originalHash!==!!row.aliasSource ||
      (anchored ? !/^#MainContent_DataList(?:Types|\d+)_LabelName_\d+$/.test(url.hash) :
        url.searchParams.size!==1 || !["ItemName","FixedName","FinalName"].some(k=>url.searchParams.get(k))))
    throw Error(`Invalid citation or alias: ${row.slug}`);
  checkPublicData(row);
  scanPublic(row,row.slug);
  if (row.type==="gear") {
    const armor=["armor","shield"].includes(row.subtype);
    if ([row.defense,row.dexCap,row.penalty].some(v=>(v!==undefined)!==armor) ||
        (row.subtype==="armor")!==!!row.armorCategory || row.subtype==="magic" && !row.cl)
      throw Error(`Incomplete equipment: ${row.slug}`);
  }
  const extra=row.apgBindings??[];
  const ranges=new Map([["alchemist",[1,6]],["inquisitor",[0,6]],["oracle",[0,9]],["summoner",[0,6]],["witch",[0,9]]]);
  if (new Set(extra.map(v=>v.book)).size!==extra.length || extra.some(({book,level})=>{
    const range=ranges.get(book);
    return !range || level<range[0] || level>range[1];
  })) throw Error(`Invalid reference-only binding: ${row.slug}`);
}

export function projectBook({book,rows}, names, existing) {
  const id=packId(book),sourceBook={id:book.id,en:book.en,cn:book.cn};
  scanPublic(sourceBook,"book");
  const reserved=new Map(),aliases=new Set();
  for (const e of existing) {
    for (const name of [e.en.name,...e.aliases??[]]) {
      const key=`${e.type}:${normalize(name)}`;
      if (!reserved.has(key)) reserved.set(key,[]);
      reserved.get(key).push(e);
      aliases.add(hash(normalize(name)));
    }
    if (e.originalHash) aliases.add(e.originalHash);
  }
  const own=new Set();
  const slugs=new Set(rows.map(r=>r.slug));
  if (slugs.size!==rows.length) throw Error("Duplicate expansion slug");
  const options=new Set(rows.filter(r=>r.classOption || r.archetype).map(r=>identity(book,r)));
  if (Object.keys(names).some(key=>!slugs.has(key))) throw Error("Orphan translation");
  const documents=[];
  const entries=rows.map(raw=>{
    const row=entrySchema.parse(raw);
    checkRow(row);
    const {type, name, slug, prerequisites, classOption, archetype, bindings, subtype, cl}=row;
    for (const ref of prerequisites?.features??[]) {
      if (ref.includes("--") && (!options.has(ref) || ref===identity(book,row)))
        throw Error(`Feature prerequisite must reference a registered option: ${slug}`);
    }
    const key=`${type}:${normalize(name)}`;
    const original=row.originalHash??hash(normalize(name));
    if (own.has(key) || reserved.get(key)?.some(e=>!book.replacesPacks.includes(e.sourcePack) ||
        book.priority<=(e.priority??0) || normalize(e.en.name)!==normalize(name)) ||
        row.originalHash && aliases.has(original)) throw Error(`Duplicate core or expansion name: ${name}`);
    own.add(key);aliases.add(original);
    const contentId=identity(book,row), _id=docId(contentId);
    const sourcePage=`p. ${row.page}`;
    const reference=row.apgBindings?.map(b=>`${b.book} ${b.level}`).join(", ");
    const description=`[${row.tier}] ${row.description}`+(reference?` Reference only: ${reference}.`:"");
    const translated=names[slug]??name;
    if (names[slug]!==undefined && !/\p{Script=Han}/u.test(translated)) throw Error(`Invalid translation: ${slug}`);
    checkText(translated,slug);
    const entry={pack:"items",type,docId:_id,contentId,sourcePage,en:{name,description},cn:{name:translated,description},
      ...(prerequisites && {prerequisites}),...(archetype && {archetype}),...(classOption && {classOption}),
      ...(bindings && {bindings}),...(row.action && {action:row.action}),...(subtype && {subtype}),...(cl && {cl})};
    const system={contentId,sourceBook,sourcePage,sourcePack:id,summary:description};
    if (type==="gear") Object.assign(system,{price:row.price,weight:row.weight,quantity:1,carried:true,equipped:false,
      kind:row.defense===undefined?"gear":subtype,...(row.defense!==undefined &&
        {defense:row.defense,dexCap:row.dexCap,penalty:row.penalty,
          restrictive:["medium","heavy"].includes(row.armorCategory),heavy:row.armorCategory==="heavy"})});
    documents.push({_id,_key:`!items!${_id}`,name,type,img:contentIcon(row),system,flags:{},effects:[],sort:0,folder:null});
    return entry;
  });
  const contentPack={version:1,sourcePack:id,sourceBook,priority:book.priority,replacesPacks:book.replacesPacks,entries};
  const title=`PF1 Reborn · ${book.en} / ${book.cn}`;
  const manifest={id,title,version:book.version,license:"OGL-1.0a.txt",compatibility:{minimum:"14",verified:"14.360",maximum:"14"},
    relationships:{systems:[{id:"pf1-reborn",type:"system",compatibility:{minimum:book.minimum}}]},
    packs:[{name:"items",label:title,path:"packs/items",type:"Item",system:"pf1-reborn",ownership:{PLAYER:"OBSERVER"}}],
    flags:{"pf1-reborn":{contentPack}}};
  checkPublicData({manifest,documents});
  scanPublic({manifest,documents},id);
  return {manifest,documents};
}

// Pin the reviewed mechanics and citations independently of translations and editorial summaries.
function verifyEdition({book,rows}) {
  if (book.id!=="apg") return;
  const mechanics=rows.map(({description,...fields})=>fields).sort((a,b)=>a.slug.localeCompare(b.slug,"en"));
  if (dataHash(mechanics)!=="80d5956c5fa5dcef8621e733f0cd57a1eead2d351be4b906bdd0d6a702ab6b65" ||
      book.section15!=="Pathfinder Roleplaying Game Advanced Player's Guide. Copyright 2010, Paizo Publishing, LLC; Author: Jason Bulmahn.")
    throw Error("APG mechanical data, citations or Section 15 differ from the reviewed edition");
}

async function build({manifest,documents,license}) {
  const dist=resolve("dist"),id=manifest.id;
  await mkdir(dist,{recursive:true});
  const stage=await mkdtemp(join(dist,`.${id}-`)),dir=join(stage,id),source=join(stage,"records");
  try {
    await mkdir(source);
    await mkdir(join(dir,"packs"),{recursive:true});
    for (const doc of documents) await writeFile(join(source,`${doc._id}.json`),JSON.stringify(doc),{flag:"wx"});
    await compilePack(source,join(dir,"packs/items"));
    await writeFile(join(dir,"module.json"),JSON.stringify(manifest,null,2)+"\n");
    await writeFile(join(dir,"OGL-1.0a.txt"),license);
    const files={};
    for (const file of await readdir(dir,{recursive:true,withFileTypes:true})) {
      if (!file.isFile()) continue;
      const path=join(file.parentPath,file.name);
      if (/^(LOG(\.old)?|LOCK)$/.test(file.name)) {await rm(path);continue;}
      files[path.slice(stage.length+1).replaceAll("\\","/")]=await readFile(path);
    }
    await writeFile(join(stage,`${id}.zip`),zipSync(files));
    await rm(join(dist,id),{recursive:true,force:true});
    await rename(dir,join(dist,id));
    await rename(join(stage,`${id}.zip`),join(dist,`${id}.zip`));
  } finally {await rm(stage,{recursive:true,force:true});}
}

async function run(command, key, translations) {
  if (command==="match") {
    const {book,rows}=await readBook(key);
    const sources=[];
    const kinds={classes:"class",archetypes:"archetype","class-abilities":"option",spells:"spell",traits:"trait",
      feats:"feat",items:"gear","magic-items":"gear",wondrous:"gear","goods-services":"gear",
      "weapons-and-ammo":"gear","armors-and-shields":"gear","ultimate-equipment":"gear"};
    for (const f of (await readdir(translations)).sort()) {
      const category=f.match(/^[^.]+\.(?:pf-)?([a-z-]+)\.json$/)?.[1];
      if (Object.hasOwn(kinds,category)) sources.push({kind:kinds[category],entries:(await json(join(translations,f))).entries});
    }
    const names=matchNames(book,rows,sources);
    await writeFile(join(directory(key),"cn.json"),JSON.stringify(names,null,2)+"\n");
    return;
  }
  if (!["build","validate"].includes(command)) throw Error("Expected validate, build <book> or match <book> <Babele directory>");
  if (hash(JSON.stringify(Object.values(icons).sort()))!=="1244f1d41c56bc1d0d527cc6d35b70f5cbe7ae9ae08c6519965277491a75f372")
    throw Error("Reverify icon allowlist against Foundry 14.360");
  const {module:registry}=await runnerImport("./src/governance/registry.ts",{configFile:false});
  const modules=new Map(),packs=new Map(),stops=[],books=[];
  // Exercise the actual setup contract, including cross-pack collisions, in this CLI process only.
  globalThis.game={modules,packs};
  try {
    const folders=await readdir("integrations",{withFileTypes:true});
    for (const folder of folders.sort((a,b)=>a.name.localeCompare(b.name,"en"))) {
      const k=folder.name;
      if (!folder.isDirectory() || !k.startsWith("pf1-reborn-") || !(await readdir(join("integrations",k))).includes("book.json")) continue;
      const data=await readBook(k.slice("pf1-reborn-".length));
      const names=await json(join(directory(data.book.id),"cn.json"));
      const projected=projectBook(data,names,registry.resources());
      const license=await licenseFor(data.book);
      const collection=`${k}.items`;
      modules.set(k,{...projected.manifest,active:true});
      packs.set(collection,{collection,documentName:"Item"});
      stops.push(registry.registerContentPack(projected.manifest.flags["pf1-reborn"].contentPack));
      verifyEdition(data);
      books.push({...projected,license});
      console.log(`Verified ${k}: ${data.rows.length} documents, ${Object.keys(names).length} translated names`);
    }
  } finally {
    for (const stop of stops.reverse()) stop();
    delete globalThis.game;
  }
  if (!books.some(b=>b.manifest.id==="pf1-reborn-apg")) throw Error("Missing APG");
  if (command==="build") {
    const selected=books.find(b=>b.manifest.id===`pf1-reborn-${key}`);
    if (!selected) throw Error("Unknown book");
    await build(selected);
  }
}
if (process.argv[1] && import.meta.url===pathToFileURL(process.argv[1]).href) await run(...process.argv.slice(2));
