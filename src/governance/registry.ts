import { z } from "zod";
import { catalog, catalogById, publicName, safeContentText } from "../content/catalog";
import { subtypes } from "../content/crb2/gear";
import { scope } from "../lab/authority";
import { allSpells, byDoc, byId } from "../spells/catalog";
import { classes, type SpellDefinition } from "../spells/schema";
import { sizeBuffs } from "../spells/size";
import { prerequisites, validateDependencies } from "../prereq/schema";
import { books, bookSchema, corePack, extensionId, plain, resourceId, sourceId, type Identity } from "./sources";

const label=z.strictObject({name:plain,description:z.string().trim().min(1).max(8000).refine(safeContentText)});
const manifest=z.strictObject({
  version:z.literal(1),sourcePack:sourceId,sourceBook:bookSchema,
  entries:z.array(z.strictObject({
    pack:sourceId,type:z.enum(["race","class","skill","trait","feat","gear","spell","npc","character"]),
    contentId:resourceId,docId:z.string().regex(/^[a-zA-Z0-9]{16}$/),sourcePage:plain.optional(),en:label,cn:label,
    subtype:z.enum(subtypes).optional(),cl:z.int().min(1).max(20).optional(),prerequisites:prerequisites.optional(),
    bindings:z.array(z.strictObject({book:z.enum(classes),level:z.int().min(0).max(9)})).min(1).max(7).optional()
  }).refine(e=>e.type==="gear" || e.subtype===undefined && e.cl===undefined)).min(1).max(5000)
});
type Manifest=z.infer<typeof manifest>;
type Extension=Manifest["entries"][number] & Pick<Manifest,"sourceBook"|"sourcePack">;
const registered=new Map<string,Extension>(),documents=new Map<string,Extension>();
const installed=new Map<string,Extension[]>();
const reserved=new Set(catalog.map(r=>r.contentId.toLowerCase()));
const reservedDocs=new Set([...catalog.flatMap(e=>[e.docId,...e.legacyIds]),...sizeBuffs.map(b=>b.id)]);
let refresh=()=>{};
const changes=new EventTarget();
export function watchContentPacks(listener:()=>void,signal:AbortSignal) {
  changes.addEventListener("change",listener,{signal});
}

// Inspect property descriptors before schema parsing: getters are not declarative data.
function dataOnly(value:unknown,depth=0,budget={nodes:200000}) {
  if (--budget.nodes<0 || depth>8) throw Error("Content manifest limit");
  if (typeof value==="string" && value.length<=8000 || typeof value==="number" && Number.isFinite(value)) return;
  if (!value || typeof value!=="object") throw Error("Expected plain content data");
  const array=Array.isArray(value),proto=Object.getPrototypeOf(value);
  if (array?proto!==Array.prototype || value.length>5000:proto!==Object.prototype && proto!==null)
    throw Error("Invalid content object");
  for (const key of Reflect.ownKeys(value)) {
    if (array && key==="length") continue;
    const d=Object.getOwnPropertyDescriptor(value,key);
    if (typeof key!=="string" || key in Object.prototype || !d?.enumerable || !("value" in d) ||
        array && !/^(0|[1-9]\d*)$/.test(key)) throw Error("Invalid content property");
    dataOnly(d.value,depth+1,budget);
  }
}
function lock<T>(v:T):T {
  if (v && typeof v==="object") {
    for (const child of Object.values(v)) lock(child);
    Object.freeze(v);
  }
  return v;
}
export function extension(id:string) {return registered.get(id);}
export function packEntry(pack:string,docId:string) {return documents.get(`${pack}.${docId}`);}
export function mounted(pack:string) {return pack===corePack || installed.has(pack);}
export function managedPack(pack:string) {
  if (!pack) return false;
  const module=pack.split(".")[0];
  return installed.has(module) || !!game.modules?.get?.(module)?.flags?.[scope]?.contentPack;
}
export function listed(pack:string,docId:string,identity?:Identity) {
  const row=packEntry(pack,docId);
  if (row) return row.contentId===identity?.contentId;
  return !managedPack(pack) && (!identity?.contentId || extensionId(identity.contentId)!==pack.split(".")[0]);
}
export function resources() {
  return [...catalog,...registered.values()];
}
export function sourceOf(input:Identity):Identity {
  const id=input.contentId;
  const row=id && (catalogById.get(id)??extension(id));
  if (row) return {contentId:row.contentId,sourceBook:row.sourceBook,sourcePack:row.sourcePack,
    ...(row.sourcePage && {sourcePage:row.sourcePage})};
  const book=input.sourceBook && bookSchema.safeParse(input.sourceBook);
  const sourcePack=(id && extensionId(id)) || input.sourcePack;
  return {...(id && resourceId.safeParse(id).success && {contentId:id}),
    ...(book && book.success && {sourceBook:book.data}),
    ...(sourcePack && sourceId.safeParse(sourcePack).success && {sourcePack}),
    ...(input.sourcePage && plain.safeParse(input.sourcePage).success && {sourcePage:input.sourcePage})};
}

export function registerContentPack(value:unknown) {
  dataOnly(value);
  const {sourcePack,sourceBook,entries}=manifest.parse(value);
  const owner=game.modules.get(sourcePack);
  if (!owner?.active || sourcePack===corePack || sourcePack===scope || installed.has(sourcePack) ||
      installed.size>=128 || registered.size+entries.length>20000) throw Error("Inactive or duplicate content pack");
  const declared=owner.flags?.[scope]?.contentPack;
  if (declared!==value && (!game.user?.isGM || game.settings.get(scope,"labGM")!==game.user.id))
    throw Error("Only the declared content manifest is accepted");
  const previous=books.find(b=>b.id===sourceBook.id)??[...installed.values()].find(rows=>rows[0].sourceBook.id===sourceBook.id)?.[0].sourceBook;
  if (previous && (previous.en!==sourceBook.en || previous.cn!==sourceBook.cn)) throw Error("Conflicting book labels");
  const ids=new Set<string>(),docs=new Set([...registered.values()].map(e=>e.docId));
  const rows=entries.map(entry=>{
    const {contentId:id,docId,bindings}=entry;
    const pack=game.packs.get(`${sourcePack}.${entry.pack}`);
    const family=entry.type==="npc" || entry.type==="character"?"Actor":"Item";
    if (!pack || pack.documentName!==family || extensionId(id)!==sourcePack || reserved.has(id.toLowerCase()) ||
        ids.has(id) || registered.has(id) || docs.has(docId) || reservedDocs.has(docId) ||
        documents.has(`${pack.collection}.${docId}`) || (entry.type==="spell")!==!!bindings ||
        bindings && (new Set(bindings.map(b=>b.book)).size!==bindings.length || bindings.some(b=>
          b.level>({paladin:4,ranger:4,bard:6,cleric:9,druid:9,sorcerer:9,wizard:9})[b.book] ||
          !b.level && (b.book==="paladin" || b.book==="ranger"))) ||
        [entry.en.name,entry.cn.name,entry.en.description,entry.cn.description].some(s=>s!==publicName(s)))
      throw Error("Invalid module ownership, identity or binding");
    ids.add(id);docs.add(docId);
    return lock({...entry,sourcePack,sourceBook,...(entry.type==="gear" && {subtype:entry.subtype??"gear"})});
  });
  // A module can be unloaded independently: do not introduce dependencies on another optional pack.
  validateDependencies([...catalog,...rows]);
  installed.set(sourcePack,rows);
  for (const r of rows) {
    registered.set(r.contentId,r);
    documents.set(`${sourcePack}.${r.pack}.${r.docId}`,r);
    if (r.type==="spell" && r.bindings) {
      const s:SpellDefinition=lock({id:r.contentId,docId:r.docId,name:r.en.name,cn:r.cn.name,legacyName:r.en.name,
        legacyId:"",source:r.sourceBook.en,tier:"L4",bindings:r.bindings,
        rule:{kind:"manual",duration:"manual",action:"standard",en:r.en.description,zh:r.cn.description}});
      allSpells.push(s);byId.set(s.id,s);byDoc.set(s.docId,s);
    }
  }
  changes.dispatchEvent(new Event("change"));
  refresh();
  return ()=>{
    if (installed.get(sourcePack)!==rows) return;
    installed.delete(sourcePack);
    for (const r of rows) {
      registered.delete(r.contentId);documents.delete(`${sourcePack}.${r.pack}.${r.docId}`);
      if (r.type!=="spell") continue;
      const s=byId.get(r.contentId);
      if (s && allSpells.includes(s)) allSpells.splice(allSpells.indexOf(s),1);
      byId.delete(r.contentId);byDoc.delete(r.docId);
    }
    changes.dispatchEvent(new Event("change"));
    refresh();
  };
}

export function initRegistry(onChange:()=>void) {
  refresh=onChange;
  Hooks.on("setup",()=>{
    for (const mod of game.modules.values()) {
      const data=mod.active && mod.flags?.[scope]?.contentPack;
      if (!data || installed.has(mod.id)) continue;
      try {
        if (Object.getOwnPropertyDescriptor(data,"sourcePack")?.value!==mod.id) throw Error("Content pack owner mismatch");
        registerContentPack(data);
      } catch (error) {
        console.warn("PF1 Reborn | Content module rejected",mod.id,error);
        ui.notifications.warn(`PF1 Reborn · ${mod.id}: ${game.i18n.lang==="cn"?"内容包未通过校验":"Invalid content manifest"}`);
      }
    }
  });
}
