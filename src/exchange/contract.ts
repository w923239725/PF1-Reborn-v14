import { z } from "zod";
import { coreImportSchema } from "../core/types";
import { decodeZip, encodeZip } from "./zip";
import { sha256 } from "@noble/hashes/sha2.js";
import { bytesToHex } from "@noble/hashes/utils.js";
import { manualSkillsSchema } from "./pf1-actor";
import { legacyItemSchema } from "./legacy-items";

export const groups = ["folders","actors","items","scenes","journals","tables","playlists","packs","chat","archive"] as const;
export const kinds = ["Folder","Actor","Item","Scene","Token","JournalEntry","RollTable","Playlist","Pack","ChatMessage","Macro","Module","Unsupported"] as const;
export type Kind = typeof kinds[number];
const str = z.string().max(512);
const title = z.string().trim().min(1).max(256);
const ref = z.string().min(1).max(400).regex(/^[A-Za-z0-9_-]+(?:\.[A-Za-z0-9_-]+)*$/);
export const validReference=(value:unknown):value is string=>ref.safeParse(value).success;
const hash = z.string().regex(/^[a-f0-9]{64}$/);
const integer = z.int().min(-10000000).max(1000000000);
const score = integer.nullable();
const text = z.string().max(2_000_000);
const amount = z.number().min(0).max(1000000);
const metrics = z.strictObject({
  hp:score,max:score,temp:score,ac:score,touch:score,flat:score,cmd:score,fort:score,ref:score,will:score,
  bab:score,init:score,speed:score,nonlethal:score,wealth:score,
  slots:z.array(z.strictObject({book:str,job:str,level:integer,min:score,max:score,cl:score})).max(200),
  cmb:score.optional(),attack:score.optional()
});
const image = z.string().max(2048);
const systemId=z.string().regex(/^[a-zA-Z0-9_-]{1,128}$/);
const levelId=z.string().regex(/^[a-zA-Z0-9]{16}$/);
const levelRefs=z.array(levelId).max(256).optional();
const elevation=z.strictObject({bottom:z.number().nullable(),top:z.number().nullable()})
  .refine(e=>(e.bottom??-Infinity)<=(e.top??Infinity));
const scale={scaleX:z.number(),scaleY:z.number(),rotation:z.number().optional()};
const anchor={anchorX:z.number().optional(),anchorY:z.number().optional(),fit:z.enum(["fill","contain","cover","width","height"]).optional()};
const transform=z.strictObject({...scale,...anchor});
const levelTransform=z.strictObject({...scale,offsetX:integer.optional(),offsetY:integer.optional(),...anchor});
const level=z.strictObject({_id:levelId,name:title,elevation,background:image.optional(),foreground:image.optional(),
  fog:image.optional(),textures:levelTransform.optional(),visibleLevels:levelRefs,sort:integer.optional()});
// Keep the original field order: 1.3.0 checksums cover the serialized normalized record.
const dimension=z.number().nonnegative(),angle=z.number().min(0).max(360);
const hole=z.boolean().optional(),gridBased=z.boolean().optional();
const point={x:z.number(),y:z.number()},turned={hole,...point,rotation:angle.optional()};
const shape=z.discriminatedUnion("type",[
  z.strictObject({type:z.literal("rectangle"),...turned,width:dimension,height:dimension,
    anchorX:z.number().optional(),anchorY:z.number().optional(),gridBased}),
  z.strictObject({type:z.literal("ellipse"),...turned,radiusX:dimension,radiusY:dimension,gridBased}),
  z.strictObject({type:z.literal("circle"),hole,...point,radius:dimension,gridBased}),
  z.strictObject({type:z.literal("polygon"),hole,origin:z.strictObject(point).nullable().optional(),
    points:z.array(z.number()).min(4).max(100000).refine(v=>v.length%2===0)}),
  z.strictObject({type:z.literal("cone"),...turned,radius:dimension,angle,
    curvature:z.enum(["flat","semicircle","round"]).optional(),gridBased})
    .refine(s=>s.angle<=(s.curvature==="flat"?90:s.curvature==="semicircle"?180:360)),
  z.strictObject({type:z.literal("line"),...turned,width:dimension,length:dimension,gridBased})
]);
const region=z.strictObject({name:title,color:z.string().regex(/^#[a-f\d]{6}$/i).optional(),visibility:z.literal([0,1,2]).optional(),
  hidden:z.boolean().optional(),levels:levelRefs,elevation:elevation.optional(),shapes:z.array(shape).max(10000)});
const tile=z.strictObject({src:image,x:integer,y:integer,width:z.int().nonnegative(),height:z.int().nonnegative(),
  levels:levelRefs,
  elevation:z.number(),sort:integer,rotation:z.number(),alpha:z.number().min(0).max(1),hidden:z.boolean(),locked:z.boolean(),
  texture:transform});
const attributes = z.strictObject({str:score,dex:score,con:score,int:score,wis:score,cha:score});
const wallet = z.strictObject({pp:score,gp:score,sp:score,cp:score});
const combat = z.strictObject({
  value:score,max:score,base:score,offset:score,attack:score,cmb:score,
  sr:z.int().min(0).max(100).nullable(),dr:z.int().min(0).max(10000).nullable(),
  damage:z.strictObject({count:z.int().min(1).max(10),faces:z.int().min(2).max(100),flat:z.int().min(-10000).max(10000)}).nullable(),
  energy:z.partialRecord(z.enum(["acid","cold","electricity","fire","sonic"]),
    z.strictObject({resistance:z.int().min(0).max(10000).optional(),immune:z.boolean().optional()})),
  portrait:image.optional()
});
const prototype=z.strictObject({src:image.optional(),width:amount,height:amount,texture:transform,actorLink:z.boolean().optional()}).optional();
const foreign=z.strictObject({system:systemId,prototype,size:str,level:str,cr:str,summary:z.string().max(1000)});
const actor = z.strictObject({
  prototype,
  stats:metrics,attributes,wallet,race:str,
  classes:z.array(z.strictObject({name:str,level:score,hp:score})).max(100),
  offline:combat.optional(),hd:z.int().min(1).max(100).nullable().optional(),skills:manualSkillsSchema.optional(),
  baseAttributes:attributes.optional()
});
const sense=z.literal([0,10,20,30,40]).optional();
const threshold=z.number().positive().nullable().optional();
const wall=z.strictObject({
  move:z.literal([0,10,20]).optional(),sight:sense,sound:sense,light:sense,levels:levelRefs,
  threshold:z.strictObject({light:threshold,sight:threshold,sound:threshold,attenuation:z.boolean().optional()}).optional(),
  dir:z.literal([0,1,2]).optional(),door:z.literal([0,1,2]).optional(),ds:z.literal([0,1,2]).optional()
});
const light=z.strictObject({x:integer,y:integer,hidden:z.boolean(),rotation:z.number().min(0).max(360),
  levels:levelRefs,elevation:z.number().optional(),
  config:z.strictObject({dim:z.number().min(-100000).max(100000),bright:z.number().min(-100000).max(100000),
    angle:z.number().min(0).max(360),color:z.string().regex(/^#[\da-f]{6}$/i).optional(),alpha:z.number().min(0).max(1).optional()})});
const datum = z.strictObject({
  uuid:ref,kind:z.enum(kinds),group:z.enum(groups),name:title,parent:ref.optional(),pack:ref.optional(),
  subtype:str.optional(),img:image.optional(),body:text.optional(),links:z.array(ref),notes:z.array(str),
  actor:actor.optional(),foreign:foreign.optional(),foreignItem:z.literal(true).optional(),
  item:z.strictObject({count:score,weight:amount.nullable(),equipped:z.boolean(),book:str,level:score,prepared:score,remaining:score,
    legacy:legacyItemSchema.optional()}).optional(),
  scene:z.strictObject({width:integer,height:integer,padding:z.number().min(0).max(.5),grid:integer,distance:amount,units:str,
    navigation:z.boolean().optional(),shiftX:integer.optional(),shiftY:integer.optional(),textures:transform.optional(),
    sceneX:z.number().optional(),sceneY:z.number().optional(),offsetX:z.number().optional(),offsetY:z.number().optional(),
    foreground:image.optional(),tiles:z.array(tile).max(10000).optional(),
    levels:z.array(level).min(1).max(256).optional(),regions:z.array(region).max(10000).optional(),
    initialLevel:levelId.optional(),tokenVision:z.boolean().optional(),
    gridType:integer,walls:z.array(z.tuple([integer,integer,integer,integer])),
    wallData:z.array(wall).optional(),lights:z.array(light).optional()
  }).refine(s=>!s.wallData || s.wallData.length===s.walls.length).refine(s=>{
    const ids=new Set(s.levels?.map(l=>l._id)??["defaultLevel0000"]);
    return (!s.initialLevel || ids.has(s.initialLevel)) && ids.size===(s.levels?.length??1) &&
      s.levels?.every(l=>l.visibleLevels?.every(k=>ids.has(k))!==false)!==false &&
      [s.wallData,s.lights,s.tiles,s.regions].every(rows=>!rows || rows.every(r=>!r.levels || r.levels.every(k=>ids.has(k))));
  }).optional(),
  token:z.strictObject({actor:ref.nullable(),linked:z.boolean(),hidden:z.boolean(),x:z.number(),y:z.number(),
    level:levelId.optional(),rotation:angle.optional(),
    sight:z.strictObject({enabled:z.boolean(),range:amount.nullable().optional(),angle:z.number().min(0).max(360).optional()}).optional(),
    texture:transform.optional(),
    width:amount,height:amount,elevation:z.number(),disposition:integer,changed:z.array(str),
    hpFields:z.array(z.enum(["value","max","temp"])).max(3).optional(),
    overrides:z.array(z.enum(["nonlethal","cmb","bab","hd","str","dex","con","int","wis","cha","skills"])).max(11).optional()}).optional(),
  pages:z.array(z.strictObject({uuid:ref,name:title,text,img:image.optional(),formatted:z.literal(true).optional()})).optional(),
  results:z.array(z.strictObject({name:text,description:text.optional(),low:integer,high:integer,weight:amount,ref:ref.optional()})).optional(),
  sounds:z.array(z.strictObject({name:title,path:image,volume:z.number().min(0).max(1),repeat:z.boolean()})).optional(),
  message:z.strictObject({private:z.boolean(),author:str,at:z.int().nonnegative().max(8640000000000000),rolls:z.array(str)}).optional(),
  core:coreImportSchema.optional(),unidentified:z.literal(true).optional()
});
export type Data = z.infer<typeof datum>;
// The archive stores abilities beside stats. Join them only for audit, preserving historical record hashes.
export type Snapshot = z.infer<typeof metrics> & {attributes?:z.infer<typeof attributes>};
export type LegacyActor = z.infer<typeof actor>;
export type Row = Data & {hash:string};
const media = z.strictObject({path:image,size:z.int().nonnegative().nullable(),sha256:hash.nullable(),included:z.boolean(),issue:str});
export const onlineExporter="1.5.15";
export const offlineExporter=onlineExporter;
const capVersions=["1.4.50","1.4.51","1.4.52","1.5.0","1.5.1","1.5.2","1.5.3","1.5.4","1.5.5","1.5.6","1.5.7","1.5.8","1.5.9","1.5.10","1.5.11","1.5.12","1.5.13","1.5.14",onlineExporter] as const;
const attackVersions=["1.4.49",...capVersions] as const;
const migrationVersions=["1.4.48",...attackVersions] as const;
const maskVersions=["1.4.19","1.4.20","1.4.21","1.4.22","1.4.23","1.4.24","1.4.25","1.4.26","1.4.27","1.4.28","1.4.29","1.4.30","1.4.31","1.4.32","1.4.33","1.4.34","1.4.35","1.4.36","1.4.37","1.4.38","1.4.39","1.4.40","1.4.41","1.4.42","1.4.43","1.4.44","1.4.45","1.4.46","1.4.47",...migrationVersions] as const;
const coreVersions=["1.4.18",...maskVersions] as const;
const universalVersions=["1.3.0","1.3.1","1.3.2","1.3.3","1.3.4","1.4.0","1.4.1","1.4.2","1.4.3","1.4.4","1.4.5","1.4.6","1.4.7","1.4.8","1.4.9","1.4.10","1.4.11","1.4.12","1.4.13","1.4.14","1.4.15","1.4.16","1.4.17",...coreVersions] as const;
const visualVersions=["1.2.2","1.2.3","1.2.4",...universalVersions] as const;
const withHealthFields=["0.21.1","0.21.2",...visualVersions] as const;
const offlineVersions=["0.21.0",...withHealthFields] as const;
const manifest = z.strictObject({
  format:z.literal("pf1-reborn"),version:z.literal(1),core:z.string().regex(/^(?:9|1[0-4])(?:\.\d{1,5}){0,2}$/),system:systemId,
  sourceSystem:systemId.optional(),importMode:z.enum(["pf1-native","cross-system-adventure"]).optional(),
  systemVersion:z.string().regex(/^[a-zA-Z0-9_.+-]{1,64}$/),
  sourceFormat:z.enum(["v13-exporter","offline-world","adventure-pack","nedb-world"]).optional(),
  exporter:z.enum(["0.7.0","1.0.0",...offlineVersions]),world:ref,created:str,
  modules:z.array(z.strictObject({id:str,version:str})),groups:z.array(z.enum(groups)),whispers:z.boolean(),
  count:z.int().nonnegative().max(100000),recordsHash:hash,media:z.array(media).max(50000)
}).refine(m=>{
  const universal=universalVersions.some(v=>v===m.exporter);
  if (universal) {
    if (m.sourceSystem!==m.system || m.importMode!==(m.system==="pf1"?"pf1-native":"cross-system-adventure")) return false;
  } else if (m.system!=="pf1" || m.sourceSystem || m.importMode || m.core.startsWith("14") ||
    !/^(?:0\.8\d*|(?:9|10|11)\.\d+)(?:\.\d+){0,2}$|^unknown$/.test(m.systemVersion)) return false;
  if (!m.sourceFormat || m.sourceFormat==="v13-exporter")
    return m.system==="pf1" && m.core==="13.351" && m.systemVersion==="11.11" &&
      (m.exporter==="0.7.0" || m.exporter==="1.0.0" || visualVersions.some(v=>v===m.exporter));
  const generation=Number(m.core.split(".")[0]);
  return offlineVersions.some(v=>v===m.exporter) && !m.whispers && !m.groups.includes("chat") &&
    (m.sourceFormat==="nedb-world"?generation<=10:generation>=11);
},"Invalid source format or version");
export type Manifest = z.infer<typeof manifest>;
export type Transfer = {manifest:Manifest; rows:Row[]; files:Record<string,Uint8Array>;loadMedia?:(key:string)=>Promise<Uint8Array>};
export async function mediaBytes(transfer:Transfer,media:Manifest["media"][number]) {
  const key=`media/${media.sha256}`;
  const bytes=transfer.loadMedia?await transfer.loadMedia(key):transfer.files[key];
  if (!media.included || !bytes || bytes.length!==media.size || await sha(bytes)!==media.sha256)
    throw new Error("Media checksum mismatch");
  return bytes;
}
export class VisualVersionError extends Error {}
function checkSource(head:Pick<Manifest,"sourceFormat"|"exporter"|"importMode"|"sourceSystem">,row:Data) {
  if (row.unidentified && (!maskVersions.some(v=>v===head.exporter) || row.kind!=="Item" || row.body || row.img || row.links.length || row.item?.legacy))
    throw new Error("Invalid unidentified item");
  if (row.core && (!coreVersions.some(v=>v===head.exporter) || !["Actor","Token"].includes(row.kind) ||
      row.core.hazard && row.core.kind!=="hazard")) throw new Error("Unsupported actor data");
  const legacy=!head.sourceFormat || head.sourceFormat==="v13-exporter";
  const modern=migrationVersions.some(v=>v===head.exporter);
  const platform=modern || !legacy && universalVersions.some(v=>v===head.exporter);
  if (row.actor?.stats.attack!==undefined && (!legacy || !attackVersions.some(v=>v===head.exporter)) ||
      row.item?.legacy?.uses?.unresolvedMax && !capVersions.some(v=>v===head.exporter) ||
      row.item?.legacy && (!modern || row.kind!=="Item") ||
      row.token?.overrides && (!modern || row.token.linked || !row.actor || row.kind!=="Token") ||
      !modern && (row.actor?.skills || row.actor?.baseAttributes || row.actor?.hd!==undefined))
    throw new Error("Invalid migration fields");
  if (!platform && row.pages?.some(page=>page.formatted))
    throw new Error("Unsupported journal format");
  if (head.importMode==="cross-system-adventure") {
    if (row.actor || row.item || row.message || row.token?.linked || row.foreign && row.foreign.system!==head.sourceSystem ||
        row.kind==="Actor" && !row.foreign || row.kind==="Item" && !row.foreignItem) throw new Error("Foreign rule payload");
  } else if (row.foreign || row.foreignItem) throw new Error("Foreign reference in PF1 package");
  if (legacy && (row.actor?.offline || !modern && (row.scene?.wallData || row.scene?.lights) || row.token?.hpFields))
    throw new Error("Offline fields are not valid in an exporter record");
  const scene=row.scene;
  if (!modern && scene && [scene.sceneX,scene.sceneY,scene.offsetX,scene.offsetY].some(v=>v!==undefined))
    throw new VisualVersionError("Visual fields require a 1.4.48 or later exporter");
  if (!platform && (scene?.levels || scene?.initialLevel || scene?.tokenVision!==undefined || scene?.regions || row.token?.level ||
      row.token?.rotation!==undefined || row.token?.sight || scene?.tiles?.some(t=>t.levels) ||
      scene?.wallData?.some(w=>w.levels || w.threshold || [w.light,w.sound,w.sight].some(v=>(v??0)>20)) ||
      scene?.lights?.some(l=>l.levels || l.elevation!==undefined))) throw new Error("Unsupported platform fields");
  if (!visualVersions.some(v=>v===head.exporter) && (row.actor?.prototype || row.token?.texture ||
      scene && [scene.navigation,scene.shiftX,scene.shiftY,scene.textures,scene.foreground,scene.tiles].some(v=>v!==undefined)))
    throw new VisualVersionError("Visual fields require a 1.2.2 or later exporter");
  const masked=!legacy && withHealthFields.some(v=>v===head.exporter);
  if (row.token?.hpFields && (!masked || row.token.linked || !row.actor?.offline))
    throw new Error("Invalid token health provenance");
  if (masked && row.token && row.actor?.offline && !row.token.hpFields)
    throw new Error("Missing token health provenance");
}
const encoder = new TextEncoder();
const bytes = (obj:unknown)=>encoder.encode(JSON.stringify(obj));
export async function sha(data:Uint8Array) {
  return bytesToHex(sha256(data));
}
export const digest = (obj:unknown)=>sha(bytes(obj));
export function validate(data:unknown) {
  const row = datum.parse(data);
  if (["Macro","Module","Unsupported"].includes(row.kind) &&
      (row.body!==undefined || row.img!==undefined || row.links.length || row.pages || row.actor || row.item ||
        row.token || row.scene || row.results || row.sounds)) throw new Error("Archive metadata only");
  if (row.kind==="ChatMessage" && (row.notes.length || row.actor || row.item || row.scene || row.token ||
      row.pages || row.results || row.sounds || !/^ChatMessage\.[A-Za-z0-9]{16}$/.test(row.uuid))) throw new Error("Invalid history");
  if (row.foreign && row.kind!=="Actor" || row.foreignItem && row.kind!=="Item" ||
      row.kind==="Actor" && !row.actor && !row.foreign || row.kind==="Scene" && !row.scene ||
      row.kind==="Token" && (!row.token || !row.parent) || row.kind==="Item" && !row.item && !row.foreignItem ||
      row.kind==="ChatMessage" && (!row.message || row.group!=="chat" || row.pack || row.parent || row.img || row.links.length) ||
      row.kind!=="ChatMessage" && row.message) throw new Error("Invalid document payload");
  return row;
}

export async function transferFiles(input:Omit<Manifest,"count"|"recordsHash">,data:Data[]):Promise<Record<string,Uint8Array>> {
  const rows = [];
  const seen = new Set<string>();
  for (const value of data) {
    const record = validate(JSON.parse(JSON.stringify(value)));
    checkSource(input,record);
    if (seen.has(record.uuid) || (record.message?.private && !input.whispers)) throw new Error("Duplicate or private record");
    seen.add(record.uuid);
    rows.push({...record,hash:await digest(record)});
  }
  const records = bytes(rows);
  const header = manifest.parse({...input,count:rows.length,recordsHash:await sha(records)});
  return {"manifest.json":bytes(header),"records.json":records};
}

export async function makeZip(input:Omit<Manifest,"count"|"recordsHash">,data:Data[],files:Record<string,Uint8Array>) {
  return encodeZip({...files,...await transferFiles(input,data)});
}

export async function readZip(raw:Uint8Array):Promise<Transfer> {
  return readTransferFiles(await decodeZip(raw));
}
export async function readTransferFiles(files:Record<string,Uint8Array>,loadMedia?:Transfer["loadMedia"]):Promise<Transfer> {
  const parse = (file:string):unknown=>JSON.parse(new TextDecoder("utf-8",{fatal:true}).decode(files[file]));
  const head = manifest.parse(parse("manifest.json"));
  if (await sha(files["records.json"])!==head.recordsHash) throw new Error("Records checksum mismatch");
  const records = parse("records.json");
  if (!Array.isArray(records) || records.length!==head.count) throw new Error("Record count mismatch");
  const rows:Row[] = [];
  const ids = new Set<string>();
  for (const raw of records) {
    const {hash,...data} = raw;
    const row = validate(data);
    checkSource(head,row);
    if (ids.has(row.uuid) || !head.groups.includes(row.group) || (row.message?.private && !head.whispers) ||
        await digest(row)!==hash) throw new Error("Record identity or checksum mismatch");
    ids.add(row.uuid);
    rows.push({...row,hash});
  }
  const paths = new Set<string>();
  const allowed = new Set(["records.json","manifest.json"]);
  for (const m of head.media) {
    if (paths.has(m.path)) throw new Error("Duplicate media path");
    paths.add(m.path);
    if (!m.included) continue;
    const key = `media/${m.sha256}`;
    if (!m.sha256 || m.size===null || (!loadMedia && (!files[key] || files[key].length!==m.size ||
        await sha(files[key])!==m.sha256))) throw new Error("Media checksum mismatch");
    allowed.add(key);
  }
  if (Object.keys(files).some(k=>!allowed.has(k))) throw new Error("Unlisted file");
  return {manifest:head,rows,files,...(loadMedia && {loadMedia})};
}

export function download(name:string,data:Uint8Array|string) {
  const file = new Blob([typeof data==="string"?data:new Uint8Array(data)],{type:typeof data==="string"?
    name.endsWith(".txt")?"text/plain;charset=utf-8":"application/json":"application/zip"});
  const a = document.createElement("a");
  a.href = URL.createObjectURL(file);
  a.download = name;
  a.click();
  setTimeout(()=>URL.revokeObjectURL(a.href),30000);
}
