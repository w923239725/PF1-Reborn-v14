import { z } from "zod";
import { samplePack, sampleRefs } from "../forms/library";
import { catalog, catalogByDoc, catalogById, normalize, publicName, safeContentText } from "../content/catalog";
import { archetype, classOption } from "../character/specialization";
import { decision } from "./policy";
import { subtypes } from "../content/crb2/gear";
import { scope } from "../lab/authority";
import { byDoc, optionalSpell } from "../spells/catalog";
import { classes, type SpellDefinition } from "../spells/schema";
import { sizeBuffs } from "../spells/size";
import { prerequisites, validateDependencies, type RequirementRow } from "../prereq/schema";
import { books, bookSchema, corePack, extensionId, plain, resourceId, sourceId, type Identity } from "./sources";

const label=z.strictObject({name:plain,description:z.string().trim().min(1).max(8000).refine(safeContentText)});
const manifest=z.strictObject({
  version:z.literal(1),sourcePack:sourceId,sourceBook:bookSchema,
  priority:z.int().min(-10000).max(10000).default(0),
  replacesPacks:z.array(sourceId).max(128).refine(a=>new Set(a).size===a.length).default([]),
  entries:z.array(z.strictObject({
    pack:sourceId,type:z.enum(["race","class","skill","trait","feat","gear","spell","npc","character"]),sourceBook:bookSchema.optional(),
    contentId:resourceId,docId:z.string().regex(/^[a-zA-Z0-9]{16}$/),sourcePage:plain.optional(),en:label,cn:label,
    subtype:z.enum(subtypes).optional(),cl:z.int().min(1).max(20).optional(),prerequisites:prerequisites.optional(),
    archetype:archetype.optional(),classOption:classOption.optional(),
    action:z.enum(["standard","swift","immediate","full","manual"]).optional(),
    bindings:z.array(z.strictObject({book:z.enum(classes),level:z.int().min(0).max(9)})).min(1).max(7).optional()
  }).refine(e=>(e.type==="gear" || e.subtype===undefined && e.cl===undefined) &&
    (e.type==="spell" || e.action===undefined))).min(1).max(5000)
});
type Manifest=z.infer<typeof manifest>;
export type Extension=Manifest["entries"][number] & Pick<Manifest,"sourceBook"|"sourcePack"|"priority"|"replacesPacks">;
const registered=new Map<string,Extension[]>(),documents=new Map<string,Extension>();
const installed=new Map<string,Extension[]>();
// A module may unregister its manifest while Foundry still holds its packs.
// Those documents must not reappear as unmanaged rows until the pack is replaced.
const managedCollections=new WeakSet<LabPack>();
const classesById=new Map<string,Set<Extension>>();
const classSpec=(row:Extension)=>!!(row.archetype || row.classOption);
const displayOrigins=new WeakMap<Extension,Extension>();
const classViews=new WeakMap<Extension,WeakMap<Extension,Extension>>();
const shadows=new Map<string,Extension[]>();
const nameKey=(row:{type:string;en:{name:string}})=>`${row.type}:${normalize(row.en.name)}`;
const coreSpells=new Map(catalog.filter(e=>e.type==="spell").map(e=>[nameKey(e),e.contentId]));
const order=(a:Extension,b:Extension)=>b.priority-a.priority || (a.sourcePack<b.sourcePack?-1:1);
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
function active(row:Extension) {return game.modules.get(row.sourcePack)?.active===true;}
function readable(row:Extension,user:LabUser) {
  const p=game.packs.get(`${row.sourcePack}.${row.pack}`);
  if (!active(row) || !p?.visible || !p.testUserPermission(game.user,"OBSERVER") || !p.testUserPermission(user,"OBSERVER")) return false;
  const record=p.index?.get(row.docId);
  if (p.indexed && !record) return false;
  if (record && (record.type && record.type!==row.type || record.system?.identified===false)) return false;
  return true;
}
export function extension(id:string) {
  const rows=registered.get(id);
  if (!rows) return;
  if (rows.length===1 && !catalogById.has(id)) return rows.find(active);
  const check=decision(),display=selectedEntry(id,check);
  if (!display || classSpec(display)) return display;
  // A label-only override must not erase the prerequisites seen by P13.
  const ownerId=extensionId(id);
  const owner=rows.find(r=>(classSpec(r) || display.prerequisites===undefined && r.sourcePack===ownerId) &&
    readable(r,game.user) && !check(r).reason);
  if (!owner || owner.prerequisites===display.prerequisites) return display;
  const view=Object.freeze({...display,prerequisites:owner.prerequisites});
  displayOrigins.set(view,display);
  return view;
}
type Check=ReturnType<typeof decision>;
type Eligibility=(entry:Extension)=>boolean;
export function selectedEntry(id:string,check:Check,user=game.user,eligible?:Eligibility) {
  const rows=registered.get(id);
  if (!rows) return;
  const core=catalogById.get(id);
  return rows.find(r=>readable(r,user) && (!eligible || eligible(r)) && !check(r).reason &&
    (!core || r.priority>0 || !!check(core).reason));
}
export function currentEntry(row:Extension|typeof catalog[number],check:Check,user=game.user,eligible?:Eligibility) {
  if ("pack" in row) {
    const origin=displayOrigins.get(row);
    if (origin && classSpec(origin)) {
      const display=selectedEntry(row.contentId,check,user);
      if (!display || classViews.get(origin)?.get(display)!==row || check(origin).reason) return false;
      eligible??=classSpec;
    }
    row=origin??row;
    if (!registered.get(row.contentId)?.includes(row) || !readable(row,user) || eligible && !eligible(row)) return false;
  }
  const group=registered.get(row.contentId);
  if (group && (group.length>1 || catalogById.has(row.contentId))) {
    const fallback=catalogById.get(row.contentId)??group.find(r=>extensionId(row.contentId)===r.sourcePack);
    if ((selectedEntry(row.contentId,check,user,eligible)??fallback)!==row) return false;
  }
  // A same-ID overlay still represents the core spell, even if a third
  // module targets the overlay by name rather than the core pack.
  if (!shadows.size || row.type==="spell" && catalogById.has(row.contentId)) return true;
  const priority="priority" in row?row.priority:0;
  return !shadows.get(nameKey(row))?.some(other=>other.priority>priority &&
    !(other.type==="spell" && !byDoc.has(other.docId)) &&
    other.replacesPacks.includes(row.sourcePack) && readable(other,user) && !check(other).reason &&
    selectedEntry(other.contentId,check,user,eligible)===other);
}
export function visibleSource(identity:Identity|undefined|null,check:Check,user=game.user) {
  if (!identity?.contentId || !identity.sourcePack) return true;
  const row=identity.sourcePack===corePack?catalogById.get(identity.contentId):
    registered.get(identity.contentId)?.find(r=>r.sourcePack===identity.sourcePack);
  return !row || currentEntry(row,check,user);
}
export function classEntries(job:string,rank:number) {
  const group=classesById.get(`class-${job}`);
  if (!group) return [];
  const check=decision();
  return [...group].filter(r=>(r.archetype?rank===1:r.classOption?.levels.includes(rank)) &&
    readable(r,game.user) && !check(r).reason && currentEntry(r,check,game.user,classSpec)).map(owner=>{
    const display=selectedEntry(owner.contentId,check,game.user);
    if (!display || display===owner || classSpec(display)) return owner;
    // The wizard uses object identity to reject selections invalidated while open.
    let views=classViews.get(owner);
    if (!views) classViews.set(owner,views=new WeakMap());
    let view=views.get(display);
    if (!view) {
      view=Object.freeze({...owner,en:display.en,cn:display.cn});
      views.set(display,view);
      displayOrigins.set(view,owner);
    }
    return view;
  });
}
export function packEntry(pack:string,docId:string) {return documents.get(`${pack}.${docId}`);}
export function mounted(pack:string) {return pack===corePack || pack===samplePack || installed.has(pack) && !!game.modules.get(pack)?.active;}
export function ownsEntry(pack:string,id:string) {
  if (pack===samplePack) return sampleRefs.some(r=>r.contentId===id);
  return pack===corePack?catalogById.has(id):registered.get(id)?.some(r=>r.sourcePack===pack && active(r));
}
export function managedPack(pack:string) {
  if (!pack) return false;
  const module=pack.split(".")[0];
  const live=game.packs?.get?.(pack);
  return installed.has(module) || !!live && managedCollections.has(live) || !!game.modules?.get?.(module)?.flags?.[scope]?.contentPack;
}
export function listed(pack:string,docId:string,identity?:Identity,check?:Check,user=game.user,eligible?:Eligibility) {
  const row=packEntry(pack,docId);
  if (row) return row.contentId===identity?.contentId && (!identity.sourcePack || identity.sourcePack===row.sourcePack) &&
    currentEntry(row,check??decision(),user,eligible);
  if (pack.startsWith(`${scope}.`)) {
    const standard=catalogByDoc.get(docId);
    if (standard && (shadows.size || registered.has(standard.contentId))) return currentEntry(standard,check??decision(),user,eligible);
  }
  return !managedPack(pack) && (!identity?.contentId || extensionId(identity.contentId)!==pack.split(".")[0]);
}
export function resources() {
  return [...catalog,...documents.values()];
}
// A quote can be the GM's first lookup. Load both the same-ID candidates
// and the packs whose named replacements could hide any of those candidates.
export function offerSources(id:string) {
  const base=catalogById.get(id);
  const direct=registered.get(id)??[];
  const sources=new Set(direct);
  for (const row of base?[base,...direct]:direct) {
    for (const other of shadows.get(nameKey(row))??[]) {
      if (!other.replacesPacks.includes(row.sourcePack) || other.priority<=("priority" in row?row.priority:0)) continue;
      for (const candidate of registered.get(other.contentId)??[]) sources.add(candidate);
    }
  }
  return sources;
}
export function sourceOf(input:Identity,check?:Check,user?:LabUser):Identity {
  const id=input.contentId;
  const rows=id?registered.get(id):undefined;
  // A stored source is historical evidence. An unqualified spell slot is
  // instead resolved using the caller's policy, not the original namespace.
  const row=id && (input.sourcePack
    ?input.sourcePack===corePack?catalogById.get(id):rows?.find(r=>r.sourcePack===input.sourcePack)
    :(rows && selectedEntry(id,check??decision(),user))??catalogById.get(id)??rows?.find(r=>extensionId(id)===r.sourcePack));
  if (row) return {contentId:row.contentId,sourceBook:row.sourceBook,sourcePack:row.sourcePack,
    ...(row.sourcePage && {sourcePage:row.sourcePage})};
  const book=input.sourceBook && bookSchema.safeParse(input.sourceBook);
  const sourcePack=input.sourcePack || (id && extensionId(id));
  return {...(id && resourceId.safeParse(id).success && {contentId:id}),
    ...(book && book.success && {sourceBook:book.data}),
    ...(sourcePack && sourceId.safeParse(sourcePack).success && {sourcePack}),
    ...(input.sourcePage && plain.safeParse(input.sourcePage).success && {sourcePage:input.sourcePage})};
}

// A policy change can expose any fallback. Check the union of possible
// dependencies once per identity, even when several packs supply that identity.
function checkDependencies(rows:Extension[],retained:Extension[]) {
  const graph=new Map<string,RequirementRow>();
  for (const row of [...catalog,...retained,...rows]) {
    const prior=graph.get(row.contentId);
    if (!prior) {graph.set(row.contentId,row);continue;}
    const refs=new Set([prior,row].flatMap(r=>[...r.prerequisites?.feats?.all??[],...r.prerequisites?.feats?.anyOf??[]]));
    const features=new Set([prior,row].flatMap(r=>r.prerequisites?.features??[]));
    const current:RequirementRow=row;
    graph.set(row.contentId,{
      contentId:row.contentId,type:row.type,
      archetype:prior.archetype??current.archetype,classOption:prior.classOption??current.classOption,
      prerequisites:{...prior.prerequisites,...row.prerequisites,
        ...(refs.size && {feats:{all:[...refs]}}),...(features.size && {features:[...features]})}
    });
  }
  validateDependencies([...graph.values()]);
}
function resolveSpell(id:string) {
  const rows=registered.get(id);
  if (!rows) return;
  const original=rows.find(r=>extensionId(id)===r.sourcePack);
  const row=rows.length===1 && original?original:selectedEntry(id,decision())??original;
  return row && readable(row,game.user)?byDoc.get(row.docId):undefined;
}
function spellCandidates(includeRestricted:boolean) {
  const check=decision();
  return (id:string)=>{
    const row=selectedEntry(id,check)??(includeRestricted?
      registered.get(id)?.find(r=>extensionId(id)===r.sourcePack && readable(r,game.user)):undefined);
    return !!row && currentEntry(row,check);
  };
}

function indexSpell(id:string) {
  const group=registered.get(id)??[],base=catalogById.get(id);
  const core=base && byDoc.get(base.docId);
  const owner=group.find(row=>row.sourcePack===extensionId(id));
  // An overlay can load first. Do not expose a castable spell until its action is known.
  for (const row of group) {
    if (!core && !owner) {byDoc.delete(row.docId);continue;}
    if (byDoc.has(row.docId)) continue;
    const spell:SpellDefinition=lock({id,docId:row.docId,name:row.en.name,cn:row.cn.name,legacyName:row.en.name,
      legacyId:"",source:row.sourceBook.en,tier:core?.tier??"L4",bindings:structuredClone(core?.bindings??row.bindings!),
      rule:core?structuredClone(core.rule):{kind:"manual",duration:"manual",action:owner?.action??"standard",
        en:row.en.description,zh:row.cn.description}});
    byDoc.set(row.docId,spell);
  }
  if (!base) optionalSpell(id,owner?()=>resolveSpell(id):undefined,spellCandidates);
}

function removePack(sourcePack:string,rows:Extension[]) {
  installed.delete(sourcePack);
  for (const r of rows) {
    const remaining=registered.get(r.contentId)!.filter(e=>e!==r);
    if (remaining.length) registered.set(r.contentId,remaining);
    else registered.delete(r.contentId);
    const job=(r.archetype??r.classOption)?.classId;
    if (job) {
      const pool=classesById.get(job)!;
      pool.delete(r);
      if (!pool.size) classesById.delete(job);
    }
    if (r.replacesPacks.length) {
      const key=nameKey(r),others=shadows.get(key)!.filter(e=>e!==r);
      if (others.length) shadows.set(key,others);
      else shadows.delete(key);
    }
    documents.delete(`${sourcePack}.${r.pack}.${r.docId}`);
    if (r.type!=="spell") continue;
    byDoc.delete(r.docId);
    indexSpell(r.contentId);
  }
}

export function registerContentPack(value:unknown) {
  dataOnly(value);
  const {sourcePack,sourceBook,entries,priority,replacesPacks}=manifest.parse(value);
  const owner=game.modules.get(sourcePack);
  if (!owner?.active || sourcePack===samplePack || sourcePack===corePack || sourcePack===scope || installed.has(sourcePack) ||
      replacesPacks.includes(sourcePack)) throw Error("Inactive or duplicate content pack");
  const declared=owner.flags?.[scope]?.contentPack;
  if (declared!==value && (!game.user?.isGM || game.settings.get(scope,"labGM")!==game.user.id))
    throw Error("Only the declared content manifest is accepted");
  // An earlier overlay cannot veto its owner. Stage whole-pack rejection until the new manifest passes.
  const conflicts=new Map<string,string>();
  for (const entry of entries) {
    if (extensionId(entry.contentId)!==sourcePack) continue;
    for (const other of registered.get(entry.contentId)??[]) {
      if (other.type!==entry.type) conflicts.set(other.sourcePack,"type");
      else if (entry.type==="spell") {
        if (JSON.stringify(other.bindings)!==JSON.stringify(entry.bindings)) conflicts.set(other.sourcePack,"spell bindings");
        else if (other.action!==undefined && other.action!==(entry.action??"standard")) conflicts.set(other.sourcePack,"spell action");
      }
    }
  }
  const retained=[...documents.values()].filter(r=>!conflicts.has(r.sourcePack));
  if (installed.size-conflicts.size>=128 || retained.length+entries.length>20000) throw Error("Content pack limit");
  const known=new Map([...books,...retained.map(r=>r.sourceBook)].map(b=>[b.id,b]));
  for (const book of [sourceBook,...entries.flatMap(e=>e.sourceBook??[])]) {
    const previous=known.get(book.id);
    if (previous && (previous.en!==book.en || previous.cn!==book.cn)) throw Error("Conflicting book labels");
    known.set(book.id,book);
  }
  const ids=new Set<string>(),docs=new Set(retained.map(e=>e.docId));
  const options=new Set(entries.filter(e=>e.classOption || e.archetype).map(e=>e.contentId));
  const rows=entries.map(entry=>{
    const {contentId:id,docId,bindings}=entry;
    const pack=game.packs.get(`${sourcePack}.${entry.pack}`);
    const family=entry.type==="npc" || entry.type==="character"?"Actor":"Item";
    const standard=catalogById.get(id),ownerId=extensionId(id);
    const override=priority>0 && (standard || ownerId && (replacesPacks.includes(ownerId) || game.modules.get(ownerId)?.active));
    const spec=entry.archetype??entry.classOption;
    if (spec?.grants.some(g=>options.has(g.id) || (g.id.includes("--") && extensionId(g.id)!==sourcePack)))
      throw Error("Invalid class grant identity");
    const coreSpell=coreSpells.get(nameKey(entry));
    if (coreSpell && coreSpell!==id && replacesPacks.includes(corePack)) throw Error("Core spell replacement requires its canonical ID");
    if (!pack || pack.documentName!==family || entry.sourceBook && entry.type!=="npc" ||
        !override && (ownerId!==sourcePack || reserved.has(id.toLowerCase())) ||
        standard && (entry.type!==standard.type || standard.type==="spell" && JSON.stringify(bindings)!==JSON.stringify(standard.bindings.map(({book,level})=>({book,level})))) ||
        standard && entry.action!==undefined && entry.action!==(byDoc.get(standard.docId)?.rule.action??"standard") ||
        registered.get(id)?.some(other=>!conflicts.has(other.sourcePack) && (other.type!==entry.type || entry.type==="spell" &&
          (JSON.stringify(other.bindings)!==JSON.stringify(bindings) || other.sourcePack===ownerId &&
            entry.action!==undefined && entry.action!==(other.action??"standard")))) ||
        spec && (entry.archetype && entry.classOption || !["class","feat"].includes(entry.type) || ownerId!==sourcePack ||
          spec.grants.some(g=>entry.archetype?.replaces.includes(g.id))) ||
        ids.has(id) || docs.has(docId) || reservedDocs.has(docId) ||
        documents.has(`${pack.collection}.${docId}`) || (entry.type==="spell")!==!!bindings ||
        bindings && (new Set(bindings.map(b=>b.book)).size!==bindings.length || bindings.some(b=>
          b.level>({paladin:4,ranger:4,bard:6,cleric:9,druid:9,sorcerer:9,wizard:9})[b.book] ||
          !b.level && (b.book==="paladin" || b.book==="ranger"))) ||
        [entry.en.name,entry.cn.name,entry.en.description,entry.cn.description].some(s=>s!==publicName(s)))
      throw Error("Invalid module ownership, identity or binding");
    ids.add(id);docs.add(docId);
    return lock({...entry,sourcePack,sourceBook:entry.sourceBook??sourceBook,priority,replacesPacks,...(entry.type==="gear" && {subtype:entry.subtype??"gear"})});
  });
  // A module can be unloaded independently: do not introduce dependencies on another optional pack.
  const local=new Map<string,string>(catalog.map(row=>[row.contentId,row.type]));
  for (const row of rows) local.set(row.contentId,row.type);
  for (const {prerequisites:p} of rows) {
    for (const ref of [...p?.feats?.all??[],...p?.feats?.anyOf??[]])
      if (local.get(ref)!=="feat") throw Error("Unknown prerequisite feat");
    for (const ref of p?.features??[]) if (ref.includes("--") && !options.has(ref))
      throw Error("Unknown prerequisite feature in this pack");
  }
  checkDependencies(rows,retained);
  for (const [conflicting,reason] of conflicts) {
    removePack(conflicting,installed.get(conflicting)!);
    console.warn(`PF1 Reborn | Rejected content overlay with conflicting ${reason}`,conflicting);
  }
  installed.set(sourcePack,rows);
  for (const r of rows) {
    managedCollections.add(game.packs.get(`${sourcePack}.${r.pack}`)!);
    const same=registered.get(r.contentId)??[];
    same.push(r);registered.set(r.contentId,same.sort(order));
    if (r.replacesPacks.length) shadows.set(nameKey(r),[...shadows.get(nameKey(r))??[],r]);
    const job=(r.archetype??r.classOption)?.classId;
    if (job) classesById.set(job,(classesById.get(job)??new Set()).add(r));
    documents.set(`${sourcePack}.${r.pack}.${r.docId}`,r);
    if (r.type==="spell") indexSpell(r.contentId);
  }
  changes.dispatchEvent(new Event("change"));
  refresh();
  return ()=>{
    if (installed.get(sourcePack)!==rows) return;
    removePack(sourcePack,rows);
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
