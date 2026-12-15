import { z } from "zod";
import { decodeZip, encodeZip } from "./zip";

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
  slots:z.array(z.strictObject({book:str,job:str,level:integer,min:score,max:score,cl:score})).max(200)
});
const image = z.string().max(2048);
const attributes = z.strictObject({str:score,dex:score,con:score,int:score,wis:score,cha:score});
const wallet = z.strictObject({pp:score,gp:score,sp:score,cp:score});
const actor = z.strictObject({
  stats:metrics,attributes,wallet,race:str,
  classes:z.array(z.strictObject({name:str,level:score,hp:score})).max(100)
});
const datum = z.strictObject({
  uuid:ref,kind:z.enum(kinds),group:z.enum(groups),name:title,parent:ref.optional(),pack:ref.optional(),
  subtype:str.optional(),img:image.optional(),body:text.optional(),links:z.array(ref),notes:z.array(str),
  actor:actor.optional(),
  item:z.strictObject({count:score,weight:amount.nullable(),equipped:z.boolean(),book:str,level:score,prepared:score,remaining:score}).optional(),
  scene:z.strictObject({width:integer,height:integer,padding:z.number().min(0).max(.5),grid:integer,distance:amount,units:str,
    gridType:integer,walls:z.array(z.tuple([integer,integer,integer,integer]))}).optional(),
  token:z.strictObject({actor:ref.nullable(),linked:z.boolean(),hidden:z.boolean(),x:z.number(),y:z.number(),
    width:amount,height:amount,elevation:z.number(),disposition:integer,changed:z.array(str)}).optional(),
  pages:z.array(z.strictObject({uuid:ref,name:title,text,img:image.optional()})).optional(),
  results:z.array(z.strictObject({name:text,description:text.optional(),low:integer,high:integer,weight:amount,ref:ref.optional()})).optional(),
  sounds:z.array(z.strictObject({name:title,path:image,volume:z.number().min(0).max(1),repeat:z.boolean()})).optional(),
  message:z.strictObject({private:z.boolean(),author:str,at:z.int().nonnegative().max(8640000000000000),rolls:z.array(str)}).optional()
});
export type Data = z.infer<typeof datum>;
export type Snapshot = z.infer<typeof metrics>;
export type LegacyActor = z.infer<typeof actor>;
export type Row = Data & {hash:string};
const media = z.strictObject({path:image,size:z.int().nonnegative().nullable(),sha256:hash.nullable(),included:z.boolean(),issue:str});
const manifest = z.strictObject({
  format:z.literal("pf1-reborn"),version:z.literal(1),core:z.literal("13.351"),system:z.literal("pf1"),
  systemVersion:z.literal("11.11"),exporter:z.literal("0.7.0"),world:ref,created:str,
  modules:z.array(z.strictObject({id:str,version:str})),groups:z.array(z.enum(groups)),whispers:z.boolean(),
  count:z.int().nonnegative().max(100000),recordsHash:hash,media:z.array(media).max(50000)
});
export type Manifest = z.infer<typeof manifest>;
export type Transfer = {manifest:Manifest; rows:Row[]; files:Record<string,Uint8Array>};
const encoder = new TextEncoder();
const bytes = (obj:unknown)=>encoder.encode(JSON.stringify(obj));
export async function sha(data:Uint8Array) {
  const digest = await crypto.subtle.digest("SHA-256",new Uint8Array(data));
  return Array.from(new Uint8Array(digest),n=>n.toString(16).padStart(2,"0")).join("");
}
export const digest = (obj:unknown)=>sha(bytes(obj));
export function validate(data:unknown) {
  const row = datum.parse(data);
  if (["Macro","Module","Unsupported"].includes(row.kind) &&
      (row.body!==undefined || row.img!==undefined || row.links.length || row.pages || row.actor || row.item ||
        row.token || row.scene || row.results || row.sounds)) throw new Error("Archive metadata only");
  if (row.kind==="ChatMessage" && (row.notes.length || row.actor || row.item || row.scene || row.token ||
      row.pages || row.results || row.sounds || !/^ChatMessage\.[A-Za-z0-9]{16}$/.test(row.uuid))) throw new Error("Invalid history");
  if (row.kind==="Actor" && !row.actor || row.kind==="Scene" && !row.scene ||
      row.kind==="Token" && (!row.token || !row.parent) || row.kind==="Item" && !row.item ||
      row.kind==="ChatMessage" && (!row.message || row.group!=="chat" || row.pack || row.parent || row.img || row.links.length) ||
      row.kind!=="ChatMessage" && row.message) throw new Error("Invalid document payload");
  return row;
}

export async function makeZip(input:Omit<Manifest,"count"|"recordsHash">,data:Data[],files:Record<string,Uint8Array>) {
  const rows = [];
  const seen = new Set<string>();
  for (const value of data) {
    const record = validate(JSON.parse(JSON.stringify(value)));
    if (seen.has(record.uuid) || (record.message?.private && !input.whispers)) throw new Error("Duplicate or private record");
    seen.add(record.uuid);
    rows.push({...record,hash:await digest(record)});
  }
  const records = bytes(rows);
  const header = manifest.parse({...input,count:rows.length,recordsHash:await sha(records)});
  return encodeZip({...files,"manifest.json":bytes(header),"records.json":records});
}

export async function readZip(raw:Uint8Array):Promise<Transfer> {
  const files = await decodeZip(raw);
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
    if (!files[key] || files[key].length!==m.size || await sha(files[key])!==m.sha256) throw new Error("Media checksum mismatch");
    allowed.add(key);
  }
  if (Object.keys(files).some(k=>!allowed.has(k))) throw new Error("Unlisted file");
  return {manifest:head,rows,files};
}

export function download(name:string,data:Uint8Array|string) {
  const file = new Blob([typeof data==="string"?data:new Uint8Array(data)],{type:typeof data==="string"?"application/json":"application/zip"});
  const a = document.createElement("a");
  a.href = URL.createObjectURL(file);
  a.download = name;
  a.click();
  setTimeout(()=>URL.revokeObjectURL(a.href),30000);
}
