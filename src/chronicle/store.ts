import { checkGM, scope, writerEpoch } from "../lab/authority";
import { LabError } from "../lab/settlement";
import { digest } from "../lab/stamp";
import { row, type Row } from "./model";

const name="rebornchronicle",collection=`world.${name}`,key="chronicleV1";
const reviewId="ChronicleReview1",reviewKey="reviewV1";
const ownership={PLAYER:"NONE",TRUSTED:"NONE",ASSISTANT:"NONE"};
const capacity=128;
interface Page {
  id:string;
  getFlag(namespace:string,key:string):unknown;
  update(changes:object):Promise<unknown>;
  delete():Promise<unknown>;
}
interface Pack {
  collection:string;documentName:string;metadata:{packageType:string};locked:boolean;
  ownership:Record<string,string>;index:{keys():IterableIterator<string>;size:number;has(id:string):boolean};
  folders:{size:number};
  deleteCompendium():Promise<unknown>;
  getIndex():Promise<unknown>;
  testUserPermission(user:LabUser,permission:"LIMITED"):boolean;
  configure(options:object):Promise<unknown>;
  getDocument(id:string):Promise<Page|undefined>;
}
declare const foundry:{documents:{
  collections:{CompendiumCollection:{createCompendium(options:object):Promise<Pack>}};
  JournalEntry:{create(data:object,options:object):Promise<Page|undefined>};
}};
declare const game:{
  packs:{get(id:string):Pack|undefined};user:LabUser;users:Map<string,LabUser>;
  data:{users:{_id:string;role:number}[]};
};

function fullGM(user:LabUser) {
  return (user.role??game.data.users.find(u=>u._id===user.id)?.role)===CONST.USER_ROLES.GAMEMASTER;
}
export function authorize() {
  checkGM();
  if (!fullGM(game.user)) throw new LabError("Unavailable");
}
export function guardWriter() {
  authorize();
  const epoch=writerEpoch();
  return ()=>{
    authorize();
    if (writerEpoch()!==epoch) throw new LabError("Conflict");
  };
}
function verify(p:Pack) {
  authorize();
  if (game.packs.get(collection)!==p || p.collection!==collection || p.locked ||
      p.documentName!=="JournalEntry" || p.metadata.packageType!=="world" ||
      Object.keys(ownership).some(r=>p.ownership[r]!=="NONE") ||
      [...game.users.values()].some(u=>!fullGM(u) && p.testUserPermission(u,"LIMITED")))
    throw new LabError("Unavailable");
}
async function open(create:boolean) {
  authorize();
  const existing=game.packs.get(collection);
  if (!existing && !create) return;
  const p=existing??await foundry.documents.collections.CompendiumCollection.createCompendium({
    name,label:"Reborn · Chronicle (GM)",type:"JournalEntry",ownership
  });
  try {
    if (!existing) {
      authorize();
      if (p.collection!==collection || p!==game.packs.get(collection)) throw new LabError("Conflict");
      if (p.locked || Object.keys(ownership).some(r=>p.ownership[r]!=="NONE"))
        await p.configure({ownership,locked:false});
    }
    verify(p);
    await p.getIndex();
    verify(p);
    return p;
  } catch (error) {
    if (!existing && p.collection===collection && p===game.packs.get(collection) && !p.index.size && !p.folders.size) {
      authorize();
      await p.getIndex();
      authorize();
      if (p===game.packs.get(collection) && !p.index.size && !p.folders.size) await p.deleteCompendium();
    }
    throw error;
  }
}
function ids(pack:Pack) {
  const ids=[...pack.index.keys()].filter(id=>id!==reviewId).sort();
  if (ids.some(id=>!/^Chronicle\d{7}$/.test(id))) throw new LabError("Conflict");
  return ids;
}
// Only the tail page is touched on append. Store plain tuples, not documents or chat cards.
function encode(rows:Row[]) {
  return JSON.stringify(rows.map(({id,at,time,kind,secret,text,ref,fight,place,who,target,outcome})=>
    [id,at,time,kind,secret,text,ref,fight,place,who,target,outcome,2]));
}
function decode(data:unknown):Row[] {
  if (typeof data!=="string") throw new LabError("Uncertain");
  const contents:unknown=JSON.parse(data);
  if (!Array.isArray(contents) || contents.length>capacity) throw new LabError("Uncertain");
  return contents.map(values=>{
    if (!Array.isArray(values) || !(values.length===12 || values.length===13 && values[12]===2))
      throw new LabError("Uncertain");
    const [id,at,time,kind,visibility,text,ref,fight,place,who,target,outcome]=values.map(v=>v??undefined);
    // 1.4.5 discarded the visibility markup. Never infer that an old automatic entry was public.
    const secret=values.length===12 && kind!=="chapter" && kind!=="note"?true:visibility;
    return row.parse({id,at,time,kind,secret,text,ref,fight,place,who,target,outcome});
  });
}
async function read(p:Pack,id:string) {
  verify(p);
  const doc=await p.getDocument(id);
  verify(p);
  if (!doc || doc.id!==id) throw new LabError("Uncertain");
  const raw=doc.getFlag(scope,key);
  return {doc,raw,rows:decode(raw)};
}
async function write(p:Pack,id:string,rows:Row[],existing?:Page) {
  verify(p);
  const data=encode(rows);
  const doc=existing??await foundry.documents.JournalEntry.create({
    _id:id,name:id,ownership:{default:0},flags:{[scope]:{[key]:data}}
  },{pack:collection,keepId:true});
  if (existing && !await existing.update({[`flags.${scope}.${key}`]:data})) throw new LabError("Uncertain");
  verify(p);
  if (!doc || doc.id!==id || doc.getFlag(scope,key)!==data) throw new LabError("Uncertain");
}
export async function append(rows:Row[],guard=guardWriter()) {
  guard();
  if (!rows.length) return;
  const pending=rows.map(r=>row.parse(r));
  const pack=await open(true);
  guard();
  if (!pack) throw new LabError("Unavailable");
  const tail=ids(pack).at(-1);
  let n=tail?Number(tail.slice(9)):0;
  if (tail) {
    const current=await read(pack,tail);
    guard();
    if (current.rows.length<capacity) await write(pack,tail,
      current.rows.concat(pending.splice(0,capacity-current.rows.length)),current.doc);
  }
  while (pending.length) {
    guard();
    const id=`Chronicle${String(++n).padStart(7,"0")}`;
    await write(pack,id,pending.splice(0,capacity));
  }
  guard();
}
async function pages() {
  const pack=await open(false);
  const pages:Awaited<ReturnType<typeof read>>[]=[];
  if (pack) for (const id of ids(pack)) pages.push(await read(pack,id));
  authorize();
  return {pack,pages};
}
export async function readAll() {
  return (await pages()).pages.flatMap(p=>p.rows);
}
export async function readReview() {
  const guard=guardWriter();
  const pack=await open(false);
  guard();
  if (!pack?.index.has(reviewId)) return null;
  const doc=await pack.getDocument(reviewId);
  guard();
  verify(pack);
  const raw=doc?.id===reviewId && doc.getFlag(scope,reviewKey);
  if (typeof raw!=="string") throw new LabError("Uncertain");
  return raw;
}
export async function writeReview(raw:string,expected:string|null,guard:()=>void) {
  guard();
  const pack=await open(true);
  guard();
  if (!pack) throw new LabError("Unavailable");
  const doc=pack.index.has(reviewId)?await pack.getDocument(reviewId):undefined;
  guard();
  verify(pack);
  if (doc ? doc.id!==reviewId || doc.getFlag(scope,reviewKey)!==expected : expected!==null || pack.index.has(reviewId))
    throw new LabError("Conflict");
  const saved=doc?await doc.update({[`flags.${scope}.${reviewKey}`]:raw}):
    await foundry.documents.JournalEntry.create({
      _id:reviewId,name:reviewId,ownership:{default:0},flags:{[scope]:{[reviewKey]:raw}}
    },{pack:collection,keepId:true});
  guard();
  verify(pack);
  const stored=doc??saved as Page|undefined;
  if (!saved || !stored || stored.id!==reviewId || stored.getFlag(scope,reviewKey)!==raw)
    throw new LabError("Uncertain");
}
export async function erase(selection:{rows:readonly Row[];revision:string}|string,guard=guardWriter()) {
  guard();
  const {pack,pages:all}=await pages();
  guard();
  const rows=all.flatMap(p=>p.rows);
  if (typeof selection!=="string" && selection.revision!==digest(rows)) throw new LabError("Conflict");
  const selected=typeof selection==="string"?rows.filter(r=>r.ref===selection):selection.rows;
  if (!selected.length) return;
  const ids=new Set(selected.map(r=>r.id));
  if (!pack || ids.size!==selected.length || encode(rows.filter(r=>ids.has(r.id)))!==encode([...selected]))
    throw new LabError("Conflict");
  for (const page of all) {
    guard();
    const keep=page.rows.filter(r=>!ids.has(r.id));
    if (keep.length===page.rows.length) continue;
    if (page.doc.getFlag(scope,key)!==page.raw) throw new LabError("Conflict");
    if (keep.length) await write(pack,page.doc.id,keep,page.doc);
    else {
      verify(pack);
      if (!await page.doc.delete()) throw new LabError("Uncertain");
      verify(pack);
      if (pack.index.has(page.doc.id)) throw new LabError("Uncertain");
    }
  }
  guard();
}
