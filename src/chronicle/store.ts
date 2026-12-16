import { checkGM, scope } from "../lab/authority";
import { LabError } from "../lab/settlement";
import { row, type Row } from "./model";

const name="rebornchronicle",collection=`world.${name}`,key="chronicleV1";
const ownership={PLAYER:"NONE",TRUSTED:"NONE",ASSISTANT:"NONE"};
const capacity=128;
interface Page {
  id:string;
  getFlag(namespace:string,key:string):unknown;
  update(changes:object):Promise<unknown>;
}
interface Pack {
  collection:string;documentName:string;metadata:{packageType:string};locked:boolean;
  ownership:Record<string,string>;index:{keys():IterableIterator<string>};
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

export function authorize() {
  checkGM();
  if ((game.user.role??game.data.users.find(u=>u._id===game.user.id)?.role)!==CONST.USER_ROLES.GAMEMASTER)
    throw new LabError("Unavailable");
}
function verify(p:Pack) {
  authorize();
  if (game.packs.get(collection)!==p || p.collection!==collection || p.locked ||
      p.documentName!=="JournalEntry" || p.metadata.packageType!=="world" ||
      Object.keys(ownership).some(r=>p.ownership[r]!=="NONE") ||
      [...game.users.values()].some(u=>!u.isGM && p.testUserPermission(u,"LIMITED")))
    throw new LabError("Unavailable");
}
async function open(create:boolean) {
  authorize();
  let p=game.packs.get(collection);
  if (!p && create) {
    p=await foundry.documents.collections.CompendiumCollection.createCompendium({
      name,label:"Reborn · Chronicle (GM)",type:"JournalEntry",ownership
    });
    authorize();
    if (p.collection!==collection || p!==game.packs.get(collection)) throw new LabError("Conflict");
    if (p.locked || Object.keys(ownership).some(r=>p!.ownership[r]!=="NONE"))
      await p.configure({ownership,locked:false});
  }
  if (p) {
    verify(p);
    await p.getIndex();
    verify(p);
  }
  return p;
}
function ids(pack:Pack) {
  const ids=[...pack.index.keys()].sort();
  if (ids.some(id=>!/^Chronicle\d{7}$/.test(id))) throw new LabError("Conflict");
  return ids;
}
// Only the tail page is touched on append. Store plain tuples, not documents or chat cards.
function encode(rows:Row[]) {
  return JSON.stringify(rows.map(({id,at,time,kind,secret,text,ref,fight,place,who,target,outcome})=>
    [id,at,time,kind,secret,text,ref,fight,place,who,target,outcome]));
}
function decode(data:unknown):Row[] {
  if (typeof data!=="string") throw new LabError("Uncertain");
  const contents:unknown=JSON.parse(data);
  if (!Array.isArray(contents) || contents.length>capacity) throw new LabError("Uncertain");
  return contents.map(values=>{
    if (!Array.isArray(values) || values.length!==12) throw new LabError("Uncertain");
    const [id,at,time,kind,secret,text,ref,fight,place,who,target,outcome]=values.map(v=>v??undefined);
    return row.parse({id,at,time,kind,secret,text,ref,fight,place,who,target,outcome});
  });
}
async function read(p:Pack,id:string) {
  verify(p);
  const doc=await p.getDocument(id);
  verify(p);
  if (!doc || doc.id!==id) throw new LabError("Uncertain");
  return {doc,rows:decode(doc.getFlag(scope,key))};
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
export async function append(rows:Row[]) {
  if (!rows.length) return;
  const pending=rows.map(r=>row.parse(r));
  const pack=await open(true);
  if (!pack) throw new LabError("Unavailable");
  const tail=ids(pack).at(-1);
  let n=tail?Number(tail.slice(9)):0;
  if (tail) {
    const current=await read(pack,tail);
    if (current.rows.length<capacity) await write(pack,tail,
      current.rows.concat(pending.splice(0,capacity-current.rows.length)),current.doc);
  }
  while (pending.length) {
    const id=`Chronicle${String(++n).padStart(7,"0")}`;
    await write(pack,id,pending.splice(0,capacity));
  }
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
export async function erase(selection:readonly Row[]|string) {
  const {pack,pages:all}=await pages();
  const rows=all.flatMap(p=>p.rows);
  const selected=typeof selection==="string"?rows.filter(r=>r.ref===selection):selection;
  if (!selected.length) return;
  const ids=new Set(selected.map(r=>r.id));
  if (!pack || ids.size!==selected.length || encode(rows.filter(r=>ids.has(r.id)))!==encode([...selected]))
    throw new LabError("Conflict");
  for (const page of all) {
    const keep=page.rows.filter(r=>!ids.has(r.id));
    if (keep.length===page.rows.length) continue;
    if (page.doc.getFlag(scope,key)!==encode(page.rows)) throw new LabError("Conflict");
    await write(pack,page.doc.id,keep,page.doc);
  }
}
