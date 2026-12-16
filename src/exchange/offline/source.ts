import { dict, list, object, string, type Raw } from "./fields";
import { safeSourcePath } from "../zip";
import { adaptDocument, detectCore, type Generation } from "./generations";

const types={
  actors:"Actor",items:"Item",scenes:"Scene",journal:"JournalEntry",tables:"RollTable",
  playlists:"Playlist",folders:"Folder",macros:"Macro",adventures:"Adventure"
} as const;
type Collection=keyof typeof types;
export type DocumentType=typeof types[Collection];
export type Source={kind:DocumentType;doc:Raw;pack?:string};
export type LevelReader=(files:Map<string,Uint8Array>)=>Promise<{collection:string;document:Raw}[]>;
export const levelHint="检测到 LevelDB 数据库，请先在项目目录运行：npm run convert:world -- \"输入.zip\" -o \"迁移.zip\" --media，再导入生成的迁移包。";
export class NeedsCli extends Error {
  constructor(message=levelHint) {super(message);}
}
const decoder=new TextDecoder("utf-8",{fatal:true});
export function parseSourceObject(raw:string) {
  let value:unknown;
  try {
    value=JSON.parse(raw,(key,v)=>{
      if (key==="__proto__" || key==="prototype" || key==="constructor") throw new Error("Forbidden property");
      return v;
    });
  }
  catch {throw new Error("Invalid JSON in source package");}
  if (!object(value)) throw new Error("Invalid source document");
  return value;
}
export function id(value:unknown) {
  if (typeof value!=="string" || !/^[\w-]{1,128}$/.test(value) || ["__proto__","prototype","constructor"].includes(value))
    throw new Error("Invalid or missing source identifier");
  return value;
}
function nedb(bytes:Uint8Array) {
  const docs=new Map<string,Raw>();
  for (const line of decoder.decode(bytes).split(/\r?\n/)) {
    if (!line.trim()) continue;
    const doc=parseSourceObject(line);
    if (doc.$$indexCreated || doc.$$indexRemoved) continue;
    const key=id(doc._id);
    if (doc.$$deleted===true) docs.delete(key);
    else docs.set(key,doc);
  }
  return [...docs.values()];
}
function collection(key:string):DocumentType|undefined {
  return Object.hasOwn(types,key)?types[key as Collection]:undefined;
}
function kind(value:unknown) {
  return Object.values(types).find(k=>k===value);
}
function version(value:unknown) {
  return typeof value==="number" && Number.isInteger(value)?String(value):string(value);
}
export function selectedSystem(info:Raw) {
  const declarations=[dict(info.relationships).systems,info.systems].filter(Array.isArray)
    .filter(values=>values.length).map(values=>new Set(values.map(v=>id(object(v)?v.id??v.name:v))));
  const declared=info.system?new Set([id(info.system)]):
    declarations[0]??new Set(list(info.packs).map(p=>p.system).filter(Boolean).map(id));
  for (const group of declarations) {
    for (const key of declared) if (!group.has(key)) declared.delete(key);
    if (!declared.size) throw new Error("Conflicting system declarations");
  }
  if (declared.has("pf1")) return "pf1";
  if (declared.size>1) throw new Error("Ambiguous source systems");
  return declared.values().next().value;
}
export async function readSource(input:Map<string,Uint8Array>,readLevel?:LevelReader,override?:Generation) {
  const headers=[...input.keys()].filter(k=>/(?:^|\/)(?:world|module)\.json$/i.test(k));
  if (headers.length!==1) throw new Error("Expected a single world.json or module.json");
  const header=headers[0],root=header.slice(0,header.lastIndexOf("/")+1);
  const files=new Map<string,Uint8Array>();
  for (const [key,bytes] of input) {
    if (!safeSourcePath(key)) throw new Error("Unsafe source path");
    if (key.startsWith(root)) files.set(key.slice(root.length),bytes);
  }
  const info=parseSourceObject(decoder.decode(input.get(header)!));
  const module=header.toLowerCase().endsWith("module.json"),world=id(info.id??info.name);
  const packs=list(info.packs);
  const selected=selectedSystem(info);
  const modules=new Map<string,string>();
  const dependencies=[...list(info.dependencies),...list(dict(info.relationships).requires)];
  for (const dep of dependencies) {
    const key=string(dep.id??dep.name);
    if (/^[\w-]{1,128}$/.test(key) && key!=="pf1") modules.set(key,version(dep.version??dict(dep.compatibility).minimum).slice(0,64));
  }
  const sources:Source[]=[],adventures:Raw[]=[],catalog:{uuid:string;type:DocumentType;name:string}[]=[];
  const versions=new Set<string>(),systems=new Set<string>();
  let modern=false,legacy=false;
  const embedded:Raw[]=[];
  function checkStats(doc:Raw,rule:boolean) {
    const stats=dict(doc._stats);
    if (stats.systemId) systems.add(id(stats.systemId));
    if ((!selected || stats.systemId===selected) && version(stats.systemVersion)) versions.add(version(stats.systemVersion));
    if (rule && selected && stats.systemId && stats.systemId!==selected)
      throw new Error("Mixed adventure or rule systems");
  }
  function checkEmbedded(doc:Raw,depth=0) {
    if (depth>24) throw new Error("Nested rule document limit");
    if (doc._stats) {checkStats(doc,true);embedded.push(doc);}
    for (const item of list(doc.items)) checkEmbedded(item,depth+1);
    for (const field of ["delta","actorData","actorDelta"]) {
      const change=doc[field];
      if (object(change)) checkEmbedded(change,depth+1);
    }
  }
  function collect(doc:Raw,kind:DocumentType,pack?:string) {
    checkStats(doc,kind==="Actor" || kind==="Item" || kind==="Adventure");
    for (const field of ["pages","walls","results","levels","lights","tiles","regions","sounds"]) {
      for (const child of list(doc[field])) if (child._stats) embedded.push({_stats:child._stats});
    }
    if (kind==="Actor") for (const item of list(doc.items)) checkEmbedded(item);
    if (kind==="Scene") for (const token of list(doc.tokens)) checkEmbedded(token);
    if (kind==="Adventure") adventures.push(doc);
    else sources.push({kind,doc,pack});
  }
  async function read(path:string,type:DocumentType,pack?:string) {
    if (!safeSourcePath(path)) throw new Error("Invalid database path");
    const file=files.get(path.endsWith(".db")?path:`${path}.db`);
    const db=new Map<string,Uint8Array>();
    const dir=path.replace(/\.db$/i,"")+"/";
    for (const [key,value] of files) if (key.startsWith(dir) && !key.slice(dir.length).includes("/")) db.set(key.slice(dir.length),value);
    if (db.has("CURRENT") || [...db.keys()].some(k=>/^\d+\.(ldb|log|sst)$/.test(k))) {
      if (!readLevel) throw new NeedsCli();
      if (file) throw new Error("Ambiguous database formats");
      modern=true;
      for (const {collection:key,document} of await readLevel(db)) {
        const actual=collection(key);
        if (!actual || actual!==type && actual!=="Folder") throw new Error("Unexpected LevelDB document type");
        if (type==="Adventure" && actual==="Folder") continue;
        collect(document,actual,pack);
      }
    } else if (file) {
      legacy=true;
      for (const doc of nedb(file)) collect(doc,type,pack);
    } else return false;
    return true;
  }
  if (!module) for (const [key,type] of Object.entries(types)) await read(`data/${key}`,type);
  for (const p of packs.sort((a,b)=>Number(b.system===selected)-Number(a.system===selected))) {
    const type=kind(p.type??p.entity),path=string(p.path).replace(/^\.\//,"").replace(/\/$/,"");
    if (!type || p.system && p.system!==selected) continue;
    if (!path.startsWith("packs/")) throw new Error("Invalid pack path");
    const name=id(p.name??path.split("/").at(-1)?.replace(/\.db$/i,""));
    const uuid=`Compendium.${module?world:"world"}.${name}`;
    if (!await read(path,type,type==="Adventure"?undefined:uuid)) throw new Error("Declared pack database not found");
    if (type!=="Adventure") catalog.push({uuid,type,name:string(p.label)||name});
  }
  // A world can ship an Adventure snapshot of itself. Live world documents win;
  // a PF1 Adventure wins over a system-neutral map edition with the same IDs.
  const identities=new Map<string,Source>();
  const collisions=new Set<Raw>();
  for (const s of sources) identities.set(`${s.pack??""}:${s.kind}:${id(s.doc._id)}`,s);
  if (identities.size!==sources.length) throw new Error("Duplicate identity in source database");
  for (const adventure of adventures) {
    for (const [key,type] of Object.entries(types)) {
      if (type==="Adventure") continue;
      for (const doc of list(adventure[key])) {
        const address=`:${type}:${id(doc._id)}`,prior=identities.get(address);
        if (prior) {collisions.add(prior.doc);continue;}
        collect(doc,type);
        identities.set(address,{kind:type,doc});
      }
    }
  }
  if (!modern && !legacy || !sources.length && !catalog.length) throw new Error("No supported databases found");
  if (modern && legacy) throw new Error("Mixed database formats");
  if (!selected && systems.size>1) throw new Error("Ambiguous source systems");
  const sourceSystem=selected??[...systems][0]??"unknown";
  const {core,generation}=detectCore(info,[...adventures,...sources.map(s=>s.doc),...embedded],modern?"leveldb":"nedb",override);
  for (const s of sources) {
    const raw=s.doc;
    s.doc=adaptDocument(generation,s.kind,raw);
    if (collisions.has(raw)) collisions.add(s.doc);
  }
  const latest=(values:Set<string>)=>[...values].sort((a,b)=>b.localeCompare(a,"en",{numeric:true}))[0];
  const rawVersion=version(info.systemVersion)||latest(versions)||"unknown";
  const systemVersion=/^[\w.+-]{1,64}$/.test(rawVersion)?rawVersion:"unknown";
  const sourceFormat=modern?(module?"adventure-pack":"offline-world"):"nedb-world";
  return {world,module,files,modules,catalog,sources,collisions,adventures,core,generation,sourceSystem,systemVersion,sourceFormat} as const;
}
