import { dict, list, object, string, type Raw } from "./fields";
import { safeSourcePath } from "../zip";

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
function parse(raw:string) {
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
    const doc=parse(line);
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
export async function readSource(input:Map<string,Uint8Array>,readLevel?:LevelReader) {
  const headers=[...input.keys()].filter(k=>/(?:^|\/)(?:world|module)\.json$/i.test(k));
  if (headers.length!==1) throw new Error("Expected a single world.json or module.json");
  const header=headers[0],root=header.slice(0,header.lastIndexOf("/")+1);
  const files=new Map<string,Uint8Array>();
  for (const [key,bytes] of input) {
    if (!safeSourcePath(key)) throw new Error("Unsafe source path");
    if (key.startsWith(root)) files.set(key.slice(root.length),bytes);
  }
  const info=parse(decoder.decode(input.get(header)!));
  const module=header.toLowerCase().endsWith("module.json"),world=id(info.id??info.name);
  const packs=list(info.packs);
  if (!module && info.system!=="pf1" || module && info.system && info.system!=="pf1") throw new Error("Expected a PF1 package");
  const modules=new Map<string,string>();
  const dependencies=[...list(info.dependencies),...list(dict(info.relationships).requires)];
  for (const dep of dependencies) {
    const key=string(dep.id??dep.name);
    if (/^[\w-]{1,128}$/.test(key) && key!=="pf1") modules.set(key,version(dep.version??dict(dep.compatibility).minimum).slice(0,64));
  }
  const sources:Source[]=[],adventures:Raw[]=[],catalog:{uuid:string;type:DocumentType;name:string}[]=[];
  const versions=new Set<string>(),cores=new Set<string>(),systems=new Set<string>();
  let modern=false,legacy=false;
  function collect(doc:Raw,kind:DocumentType,pack?:string) {
    const stats=dict(doc._stats);
    if (stats.systemId==="pf1") {
      if (version(stats.systemVersion)) versions.add(version(stats.systemVersion));
      if (version(stats.coreVersion)) cores.add(version(stats.coreVersion));
    }
    if (stats.systemId) systems.add(string(stats.systemId));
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
  for (const p of packs.sort((a,b)=>Number(b.system==="pf1")-Number(a.system==="pf1"))) {
    const type=kind(p.type??p.entity),path=string(p.path).replace(/^\.\//,"").replace(/\/$/,"");
    if (!type || p.system && p.system!=="pf1") continue;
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
  const pf1=info.system==="pf1" || packs.some(p=>p.system==="pf1") || systems.has("pf1") ||
    Array.isArray(info.systems) && info.systems.includes("pf1") ||
    list(dict(info.relationships).systems).some(s=>s.id==="pf1");
  if (!pf1) throw new Error("No PF1 system declaration");
  const compatibility=dict(info.compatibility);
  const latest=(values:Set<string>)=>[...values].sort((a,b)=>b.localeCompare(a,"en",{numeric:true}))[0];
  const declared=version(info.coreVersion)||version(compatibility.verified??info.compatibleCoreVersion??compatibility.minimum??info.minimumCoreVersion);
  const generation=declared.split(".")[0];
  const compatible=[...cores].filter(v=>(!generation || v.split(".")[0]===generation) &&
    (modern?/^1[1-3](\.|$)/.test(v):/^(9|10)(\.|$)/.test(v)));
  // Only refine a major-only declaration; an old document cannot downgrade a newer package.
  const core=declared.includes(".")?declared:latest(new Set(compatible))||declared;
  const systemVersion=version(info.systemVersion)||latest(versions)||"unknown";
  const sourceFormat=modern?(module?"adventure-pack":"offline-world"):"nedb-world";
  return {world,module,files,modules,catalog,sources,collisions,adventures,core,systemVersion,sourceFormat} as const;
}
