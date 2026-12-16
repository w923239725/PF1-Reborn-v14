import type { Raw } from "./fields";
import type { DocumentType } from "./source";

export type Generation = 9 | 10 | 11 | 12 | 13 | 14;
export const textResult=(type:unknown)=>type==="text" || type===0;

// Only legacy document references used Windows separators. ZIP entry names stay strict.
export function mediaReference(raw:string,generation?:Generation) {
  return generation===9 || generation===10?raw.replaceAll("\\","/"):raw;
}

// NeDB-era enrichers accepted @Actor[Name] as well as @Actor[id]. Never
// guess between duplicate names or point a world link into an embedded item.
export function legacyLinks(generation:Generation,sources:readonly {kind:DocumentType;doc:Raw;pack?:string}[]) {
  const ids=new Set<string>(),names=new Map<string,string|null>();
  if (generation<=10) for (const {kind,doc,pack} of sources) {
    if (pack || typeof doc._id!=="string") continue;
    const uuid=`${kind}.${doc._id}`;
    ids.add(uuid);
    if (typeof doc.name!=="string" || !doc.name.trim()) continue;
    const key=`${kind}.${doc.name.trim()}`;
    names.set(key,names.has(key)?null:uuid);
  }
  return (text:string,formatted:boolean)=>text.replace(
    /@(Actor|Item|JournalEntry|Scene|RollTable|Playlist)\[([^\]\r\n]{1,256})\](\{[^{}\n]*\})?/g,
    (whole,kind:string,raw:string,label?:string)=>{
      const name=(formatted?raw.replaceAll("&lt;","<").replaceAll("&amp;","&"):raw).trim();
      const key=`${kind}.${name}`;
      if (!ids.has(key) && names.has(key)) {
        const target=names.get(key);
        return target?`@UUID[${target}]${label??`{${raw.replace(/[{}]/g,"")}}`}`:whole;
      }
      return /^[\w-]+$/.test(raw)?`@UUID[${kind}.${raw}]${label??""}`:whole;
    });
}
type Storage = "nedb" | "leveldb";
type Core = {core:string;parts:number[]};

function record(value:unknown):Raw|undefined {
  return value!==null && typeof value==="object" && !Array.isArray(value)?value as Raw:undefined;
}

function version(value:unknown):Core|undefined {
  const text=typeof value==="string"?value.trim():typeof value==="number"?String(value):"";
  const core=/^v?((?:0|[1-9]\d*)(?:\.\d+){0,2})$/i.exec(text)?.[1];
  if (core) return {core,parts:core.split(".").map(Number)};
}

function newest(a:Core|undefined,b:Core) {
  if (!a) return b;
  for (let i=0;i<Math.max(a.parts.length,b.parts.length);i++) {
    const av=a.parts[i]??0,bv=b.parts[i]??0;
    if (av!==bv) return av>bv?a:b;
  }
  return a.parts.length>=b.parts.length?a:b;
}

function supported(major:number):major is Generation {
  return Number.isInteger(major) && major>=9 && major<=14;
}

function matches(major:Generation,storage:Storage) {
  return (major<=10)===(storage==="nedb");
}

function checked(major:number,storage:Storage):Generation {
  if (!supported(major)) throw new Error(`Unsupported Foundry core version ${major}`);
  if (!matches(major,storage))
    throw new Error(`Foundry core version ${major} conflicts with ${storage} storage; use --core-version with a matching generation`);
  return major;
}

function schemaGeneration(doc:Raw,storage:Storage):Generation|undefined {
  const tokens=Array.isArray(doc.tokens)?doc.tokens:[];
  const results=Array.isArray(doc.results)?doc.results:[];
  if (Array.isArray(doc.levels) || (typeof doc.level==="string" && Array.isArray(doc.tokens)) ||
      tokens.some(t=>typeof record(t)?.level==="string")) return 14;
  if (results.some(r=>!textResult(record(r)?.type) && typeof record(r)?.documentUuid==="string")) return 13;
  if (Array.isArray(doc.regions)) return 12;
  if (storage==="nedb") {
    if (record(doc.system) || record(doc.prototypeToken) || record(doc.background) ||
        Array.isArray(doc.pages) || tokens.some(t=>record(record(t)?.texture))) return 10;
    if (record(doc.data) || record(doc.token) || typeof doc.content==="string" ||
        (typeof doc.img==="string" && (typeof doc.grid==="number" || typeof doc.grid==="string")) ||
        tokens.some(t=>record(record(t)?.actorData))) return 9;
    return;
  }
  if (record(doc.grid)) return 12;
  if (tokens.some(t=>record(record(t)?.delta)) || doc.documentName==="Adventure" ||
      ["actors","scenes","journal","tables","playlists","macros"].some(key=>Array.isArray(doc[key]))) return 11;
}

export function detectCore(info:Raw,docs:readonly Raw[],storage:Storage,override?:Generation):{core:string;generation:Generation} {
  const compatibility=record(info.compatibility);
  const declared=[info.coreVersion,compatibility?.verified,info.compatibleCoreVersion,
    compatibility?.minimum,info.minimumCoreVersion].map(version).find(v=>v!==undefined);
  const versions=new Map<number,Core>();
  const collect=(doc:Raw)=>{
    const core=version(record(doc._stats)?.coreVersion);
    if (override===undefined && core && core.parts[0]>14) checked(core.parts[0],storage);
    if (core) versions.set(core.parts[0],newest(versions.get(core.parts[0]),core));
  };
  collect(info);
  for (const doc of docs) collect(doc);

  const chosen=override??declared?.parts[0];
  if (chosen!==undefined) {
    const generation=checked(chosen,storage);
    const exact=declared?.parts[0]===generation && declared.parts.length>1?declared:versions.get(generation);
    return {core:exact?.core??String(generation),generation};
  }

  let generation:Generation|undefined;
  let mismatch:number|undefined;
  for (const major of versions.keys()) {
    if (!supported(major) || !matches(major,storage)) {
      mismatch=Math.max(mismatch??major,major);
      continue;
    }
    if (generation===undefined || major>generation) generation=major;
  }
  if (generation!==undefined) return {core:versions.get(generation)!.core,generation};
  if (mismatch!==undefined) checked(mismatch,storage);

  // Schema features mark the earliest release with that shape; newer documents can retain it.
  for (const doc of docs) {
    const shape=schemaGeneration(doc,storage);
    if (shape===undefined) continue;
    checked(shape,storage);
    if (generation===undefined || shape>generation) generation=shape;
  }
  if (generation===undefined) throw new Error("Cannot determine Foundry core version; use --core-version");
  return {core:String(generation),generation};
}

function withDefaults(base:Raw|undefined,defaults:Raw):Raw|undefined {
  const entries=Object.entries(defaults).filter(([key,value])=>base?.[key]==null && value!=null);
  return entries.length?{...base,...Object.fromEntries(entries)}:base;
}

function withSystem(doc:Raw):Raw {
  const data=record(doc.data);
  return doc.system==null && data?{...doc,system:data}:doc;
}

function mapEmbedded(value:unknown,adapt:(doc:Raw)=>Raw):unknown {
  if (!Array.isArray(value)) return value;
  let changed=false;
  const docs=value.map(node=>{
    const doc=record(node);
    const next=doc?adapt(doc):node;
    if (next!==node) changed=true;
    return next;
  });
  return changed?docs:value;
}

function embedded(doc:Raw,key:string,adapt:(doc:Raw)=>Raw):Raw {
  const mapped=mapEmbedded(doc[key],adapt);
  return mapped!==doc[key]?{...doc,[key]:mapped}:doc;
}

function actorFields(doc:Raw):Raw {
  return embedded(withSystem(doc),"items",withSystem);
}

function tokenTexture(token:Raw,transform?:Raw):Raw {
  const texture=withDefaults(record(token.texture),{src:token.img,...transform});
  return texture && texture!==token.texture?{...token,texture}:token;
}

function v9Texture(token:Raw):Raw {
  const scale=typeof token.scale==="number" && Number.isFinite(token.scale) && token.scale>=0?token.scale:undefined;
  return tokenTexture(token,{
    scaleX:token.mirrorX===true?-(scale??1):scale,
    scaleY:token.mirrorY===true?-(scale??1):scale
  });
}

function prototypeTexture(actor:Raw,prototype:unknown,adapt:(token:Raw)=>Raw=tokenTexture):Raw {
  const token=record(prototype);
  if (!token) return actor;
  const prototypeToken=adapt(token);
  return prototypeToken!==actor.prototypeToken?{...actor,prototypeToken}:actor;
}

function tokenDelta(token:Raw,source:unknown):Raw {
  const change=record(source);
  if (!change) return token;
  const delta=actorFields(change);
  return delta!==token.delta?{...token,delta}:token;
}

function legacyActorData(token:Raw):Raw {
  if (token.delta!=null) return token;
  return tokenDelta(token,token.actorDelta??token.actorData);
}

function actorDeltaToken(doc:Raw):Raw {
  const token=tokenTexture(doc);
  return token.delta==null?legacyActorData(token):tokenDelta(token,token.delta);
}

function legacyGrid(doc:Raw):Raw {
  const size=typeof doc.grid==="number" || typeof doc.grid==="string"?doc.grid:undefined;
  const grid=withDefaults(record(doc.grid),{type:doc.gridType,size,distance:doc.gridDistance,units:doc.gridUnits});
  return grid && grid!==doc.grid?{...doc,grid}:doc;
}

function sceneMedia(doc:Raw):Raw {
  const background=withDefaults(record(doc.background),{src:doc.img,offsetX:doc.shiftX,offsetY:doc.shiftY});
  return background && background!==doc.background?{...doc,background}:doc;
}

function legacyJournal(doc:Raw):Raw {
  const content=typeof doc.content==="string" && doc.content;
  const src=typeof doc.img==="string" && doc.img;
  if (Array.isArray(doc.pages) && doc.pages.some(record) || !content && !src) return doc;
  return {...doc,pages:[{
    _id:"LegacyPage000001",name:doc.name,type:content?"text":"image",
    ...(content && {text:{content}}),...(src && {src})
  }]};
}

function journalPage(page:Raw):Raw {
  const text=withDefaults(record(page.text),{content:typeof page.content==="string"?page.content:undefined});
  const src=page.src??record(page.image)?.src??page.img;
  const addSrc=page.src==null && src!=null;
  return addSrc || (text && text!==page.text)?{...page,...(text && {text}),...(addSrc && {src})}:page;
}

function sceneRegion(region:Raw):Raw {
  const elevation=record(region.elevation);
  if (!elevation || (Object.hasOwn(elevation,"bottom") && Object.hasOwn(elevation,"top"))) return region;
  return {...region,elevation:{bottom:null,top:null,...elevation}};
}

const worldTypes=new Set<string>([
  "Actor","Item","Scene","JournalEntry","RollTable","Playlist","Folder","Macro","Adventure"
] satisfies DocumentType[]);
function tableResult(result:Raw):Raw {
  const description=!Object.hasOwn(result,"description") && typeof result.text==="string"?result.text:undefined;
  const collection=result.documentCollection??result.collection,id=result.documentId??result.resultId;
  // Resolving a compendium's document type requires the pack catalog.
  const documentUuid=!Object.hasOwn(result,"documentUuid") && !textResult(result.type) &&
    typeof collection==="string" && worldTypes.has(collection) &&
    typeof id==="string" && /^[A-Za-z0-9_-]{1,128}$/.test(id)?`${collection}.${id}`:undefined;
  return description!==undefined || documentUuid!==undefined?{...result,
    ...(description!==undefined && {description}),...(documentUuid!==undefined && {documentUuid})}:result;
}

function pixelPosition(doc:Raw) {
  const {x,y}=doc;
  if (typeof x!=="number" || typeof y!=="number" || !Number.isFinite(x) || !Number.isFinite(y)) return doc;
  if (Number.isInteger(x) && Number.isInteger(y)) return doc;
  return {...doc,x:Math.round(x),y:Math.round(y)};
}

export function v9(kind:DocumentType,doc:Raw):Raw {
  switch (kind) {
    case "Actor": return prototypeTexture(actorFields(doc),doc.prototypeToken??doc.token,v9Texture);
    case "Scene": {
      const scene=embedded(sceneMedia(legacyGrid(doc)),"lights",pixelPosition);
      return embedded(scene,"tokens",token=>legacyActorData(v9Texture(pixelPosition(token))));
    }
    case "JournalEntry": return legacyJournal(doc);
    default: return withSystem(doc);
  }
}

export function v10(kind:DocumentType,doc:Raw):Raw {
  switch (kind) {
    case "Actor": return record(doc.prototypeToken)?prototypeTexture(actorFields(doc),doc.prototypeToken):v9(kind,doc);
    case "Scene": return embedded(sceneMedia(legacyGrid(doc)),"tokens",token=>legacyActorData(tokenTexture(token)));
    case "JournalEntry": return embedded(legacyJournal(doc),"pages",journalPage);
    default: return withSystem(doc);
  }
}

export function v11(kind:DocumentType,doc:Raw):Raw {
  if (kind==="Adventure") return doc;
  if (kind==="Scene") return embedded(sceneMedia(legacyGrid(doc)),"tokens",actorDeltaToken);
  return v10(kind,doc);
}

export function v12(kind:DocumentType,doc:Raw):Raw {
  if (kind!=="Scene") return v11(kind,doc);
  const grid=record(doc.grid);
  let scene:Raw;
  if (grid) {
    const structured=withDefaults(grid,{type:doc.gridType,distance:doc.gridDistance,units:doc.gridUnits});
    scene=structured===grid?doc:{...doc,grid:structured};
  } else scene=legacyGrid(doc);
  scene=embedded(sceneMedia(scene),"tokens",actorDeltaToken);
  return embedded(scene,"regions",sceneRegion);
}

export function v13(kind:DocumentType,doc:Raw):Raw {
  if (kind==="RollTable") return embedded(doc,"results",tableResult);
  return v12(kind,doc);
}

export function v14(kind:DocumentType,doc:Raw):Raw {
  const adapted=v13(kind,doc);
  if (kind!=="Scene" || !Array.isArray(adapted.levels)) return adapted;
  const background=record(adapted.background);
  if (typeof background?.src==="string" && background.src.trim()) return adapted;
  const initial=adapted.initialLevel==null?undefined:adapted.levels.find(l=>{
    const key=record(l)?._id;
    return key!=null && String(key)===String(adapted.initialLevel);
  });
  const base=record(record(initial??adapted.levels[0])?.background);
  if (typeof base?.src!=="string" || !base.src.trim()) return adapted;
  return {...adapted,background:{...base,...background,src:base.src}};
}

const byGeneration={9:v9,10:v10,11:v11,12:v12,13:v13,14:v14};
export function adaptDocument(generation:Generation,kind:DocumentType,doc:Raw):Raw {
  return byGeneration[generation](kind,doc);
}
