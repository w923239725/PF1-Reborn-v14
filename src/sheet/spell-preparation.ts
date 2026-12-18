import { z } from "zod";
import { character, guard, stamp, write, type Actor } from "../character/actor";
import { casting, validateList } from "../character/daily";
import { sealedLocaleItem } from "../content/actor-locale";
import { commit } from "../economy/ledger";
import { decision, readPolicy } from "../governance/policy";
import { currentEntry, extension, visibleSource } from "../governance/registry";
import { extensionId } from "../governance/sources";
import { requireDirector, scope } from "../lab/authority";
import { LabError } from "../lab/settlement";
import { digest } from "../lab/stamp";
import { turnWrite } from "../lab/turn";
import { disclosed } from "../library";
import { slot, slotKey, spontaneous, type Slot } from "../spells/books";
import { byId, liveSpells } from "../spells/catalog";
import { authorizePreparation, canReprepare } from "../spells/configure";
import { confirm, text, tr } from "../spells/display";
import { adjustments, type Meta } from "../spells/meta-contract";
import { planSpell, sameMeta } from "../spells/metamagic";
import { classes, type Book, type SpellDefinition } from "../spells/schema";
import { playMode } from "../ux/exploration";
import { encounterEpoch, registerRequest, sendRequest } from "../ux/requests";
import { say } from "../ux/settings";
import type { SheetContext } from "./contract";
import { bookRuling, recordData, rulingKey, spellRecord } from "./spell-record";

type Check=ReturnType<typeof decision>;
export function readableSpell(a:Actor,i:foundry.documents.Item,user:LabUser,check:Check) {
  if (i.type!=="spell" || i.parent!==a || a.items.get(i.id)!==i || !i.visible || !i.testUserPermission(user,"OBSERVER") ||
      sealedLocaleItem(i) || [i.system,i.system._source].some(v=>v && (Reflect.get(v,"private") || Reflect.get(v,"secret"))) ||
      check(i.system).reason || !visibleSource(i.system,check,user)) return false;
  const origin=i.getFlag?.(scope,"bookOrigin");
  if (origin==null) return true;
  const s=typeof origin==="string"?byId.get(origin):undefined;
  return !!s && offeredSpell(s,user,check) && liveSpells().includes(s);
}
export function spellReference(a:Actor,i:foundry.documents.Item,user:LabUser,check:Check) {
  return i.system.enabled!==false && readableSpell(a,i,user,check) ? i.system.contentId : undefined;
}
export function offeredSpell(s:SpellDefinition,user:LabUser,check:Check) {
  if (check({contentId:s.id}).reason) return false;
  if (!extensionId(s.id)) return true;
  const ext=extension(s.id);
  return !!ext && ext.type==="spell" && ext.docId===s.docId && currentEntry(ext,check,user);
}

export function room(row:Slot) {
  return row.capacity-row.prepared.length-(row.metamagic?.length??0);
}

// Restricted history is not an acquisition. Remove only the selected identity
// in this circle; never restore capacity, clear receipts or rebuild a spellbook.
export async function removeRestricted(a:Actor,book:Book,level:number,id:string,verify:()=>void) {
  const key=slotKey(book,level),expected=stamp(a);
  const row=a.system.spellSlots[key];
  const check=()=>{
    requireDirector();
    verify();
    guard(a,expected);
    const policy=decision();
    if (!a.isOwner || playMode(a)!=="free" || !row || a.system.spellSlots[key]!==row || !canReprepare(a,key,row) ||
        !policy({contentId:`class-${book}`}).reason && !policy({contentId:id}).reason && liveSpells().some(s=>s.id===id))
      throw new LabError("Blocked");
  };
  check();
  const path=`system.spellSlots.${key}`;
  const patch:Record<string,unknown>={};
  const next={...row};
  if (row.known?.includes(id)) patch[`${path}.known`]=next.known=row.known.filter(v=>v!==id);
  if (row.prepared.includes(id)) patch[`${path}.prepared`]=next.prepared=row.prepared.filter(v=>v!==id);
  if (row.special===id) patch[`${path}.special`]=next.special="";
  if (row.metamagic?.some(m=>m.spell===id)) patch[`${path}.metamagic`]=next.metamagic=row.metamagic.filter(m=>m.spell!==id);
  if (!Object.keys(patch).length) throw new LabError("Conflict");
  const title=say("清除此受限记录","Remove restricted record");
  if (!await confirm(title,`${tr(book)} ${level} · `+say(
    "移除此法术在本环的已知、准备、专用与超魔记录；不退还消耗。",
    "Remove this spell's known, prepared, restricted and metamagic entries here. No refund."))) return;
  await authorizePreparation(a,key,row,next,options=>write(a,expected,()=>{
    check();
    return patch;
  },()=>{
    const saved=a.system.spellSlots[key];
    return !!saved && JSON.stringify(saved.spent)===JSON.stringify(row.spent) && !saved.known?.includes(id) &&
      !saved.prepared.includes(id) && saved.special!==id && !saved.metamagic?.some(m=>m.spell===id);
  },options));
}

const step=z.union([z.literal(-1),z.literal(1)]);
const edit=z.discriminatedUnion("kind",[
  z.strictObject({kind:z.enum(["learn","forget","prepare","special","release"])}),
  z.strictObject({kind:z.literal("meta"),meta:z.array(z.enum(Object.keys(adjustments) as Meta[])).min(1).max(4),delta:step}),
  z.strictObject({kind:z.literal("ruling"),fields:bookRuling}),
  z.strictObject({kind:z.literal("record"),fields:spellRecord})
]);
type Edit=z.infer<typeof edit>;
const address={actor:z.string().regex(/^[a-zA-Z0-9]{16}$/),book:z.enum(classes),level:z.int().min(0).max(9),
  spell:z.string().max(128),revision:z.string().length(64)};
const change=z.union([z.strictObject({...address,delta:step}),z.strictObject({...address,edit})]);
type Change=z.infer<typeof change>;
function dataOnly(value:unknown,depth=0):void {
  if (value===null || typeof value!=="object") return;
  const proto=Object.getPrototypeOf(value),array=Array.isArray(value),keys=Reflect.ownKeys(value);
  if (depth>3 || keys.length>24 || (array?proto!==Array.prototype:proto!==Object.prototype && proto!==null))
    throw new LabError("Invalid");
  for (const key of keys) {
    if (array && key==="length") continue;
    const field=Object.getOwnPropertyDescriptor(value,key);
    if (typeof key!=="string" || key in Object.prototype || key==="prototype" || !field?.enumerable || !("value" in field))
      throw new LabError("Invalid");
    dataOnly(field.value,depth+1);
  }
}
function revision(a:Actor,book:Book,spell:string) {
  return digest([a.uuid,a._stats?.modifiedTime,a.system.spellSlots,a.system.lastRest,encounterEpoch(),readPolicy(),
    a.getFlag?.(scope,rulingKey(book)),spell && byId.get(spell)]);
}

function plan(a:Actor,request:Change,user:LabUser) {
  const {book,level,spell}=request,slots=a.system.spellSlots;
  const source=slots[slotKey(book,level)],s=byId.get(spell);
  const op="edit" in request?request.edit:undefined;
  if (a.isToken || a.visible===false || game.actors.get(request.actor)!==a || !["character","npc"].includes(a.type) ||
      a.system.venue && a.system.venue!=="none" || !a.testUserPermission(user,"OWNER") ||
      !user.isGM && (!disclosed(a,user) || a.system.masterLink || a.system.bond) ||
      playMode(a)!=="free" || !source) throw new LabError("Blocked");
  if (revision(a,book,spell)!==request.revision) throw new LabError("Conflict");
  const check=decision(undefined,undefined,user);
  if (check({contentId:`class-${book}`}).reason || spell && (!s || !offeredSpell(s,user,check) ||
      !s.bindings.some(b=>b.book===book && b.level===level) || !liveSpells().includes(s))) throw new LabError("Blocked");
  if (s && extensionId(spell)) {
    for (const viewer of game.users.values()) if (a.testUserPermission(viewer,"OBSERVER") &&
        !offeredSpell(s,viewer,decision(undefined,undefined,viewer))) throw new LabError("Blocked");
  }
  const hero=a.system.build?character(a):undefined;
  if (hero && !casting(hero,book,level).unlocked) throw new LabError("Blocked");
  if (op?.kind==="ruling") {
    if (spell) throw new LabError("Blocked");
    const flag=rulingKey(book),value=JSON.stringify(op.fields);
    return {kind:"ruling" as const,flag,value,summary:`${a.name} · ${tr(book)} · ${say("手裁备注（不改变规则）","Manual notes (no rule changes)")}`};
  }
  const title=`${a.name} · ${tr(book)} ${level} · ${s?text(s).name:say("空白","Blank")}`;
  if (op?.kind==="record") {
    const item={...recordData(op.fields,book,level),...(spell && {flags:{[scope]:{bookOrigin:spell}}})};
    return {kind:"record" as const,s,item,summary:`${title} → ${item.name} · ${say("手裁记录，不占位","Manual record, no slots")}`};
  }
  if (!s) throw new LabError("Blocked");
  const variant=op?.kind==="meta"?planSpell(s,book,1,op.meta):undefined;
  const target=variant?.level??level,key=slotKey(book,target),row=slots[key];
  const rule=hero && casting(hero,book,target);
  if (!row || !row.capacity || !canReprepare(a,key,row) ||
      rule && (!rule.unlocked || rule.capacity!==row.capacity || row.special && !rule.restricted)) throw new LabError("Blocked");
  const free=spontaneous(book),learns=free || book==="wizard";
  const known=row.known??[],learned=known.includes(spell);
  const next={...row},patch:Record<string,unknown>={};
  let label:string;
  if (op?.kind==="learn" || op?.kind==="forget") {
    if (!learns || learned===(op.kind==="learn") || op.kind==="forget" && !free) throw new LabError("Blocked");
    if (!row.known && book==="wizard" && (row.prepared.some(v=>v!==spell) || row.special && row.special!==spell ||
        Object.entries(slots).some(([k,v])=>k.startsWith(`${book}-`) && v.metamagic?.some(p=>
          p.spell!==spell && byId.get(p.spell)?.bindings.some(b=>b.book===book && b.level===level))))) throw new LabError("Blocked");
    next.known=learned?known.filter(id=>id!==spell):[...known,spell];
    label=learned?say("移出已知","Forget"):say("加入已知","Learn");
  } else if (op?.kind==="special" || op?.kind==="release") {
    if (!rule?.restricted || (op.kind==="special"?!!row.special || book==="wizard" && !learned:row.special!==spell))
      throw new LabError("Blocked");
    next.special=op.kind==="special"?spell:"";
    label=next.special?say("专用位 +1（资格手裁）","Restricted +1 (verify eligibility)"):say("专用位 −1","Restricted −1");
  } else if (op?.kind==="meta" && variant) {
    if (free) throw new LabError("Blocked");
    const list=row.metamagic?.slice()??[];
    if (op.delta===1) {
      if (room(row)<1 || book==="wizard" && source.known && !source.known.includes(spell) ||
          !source.known?.includes(spell) && !source.prepared.includes(spell) && source.special!==spell &&
          ![...a.items].some(i=>spellReference(a,i,user,check)===spell)) throw new LabError("Blocked");
      list.push({spell,meta:variant.meta});
    } else {
      const index=list.findIndex(p=>p.spell===spell && sameMeta(p.meta,variant.meta));
      if (index<0) throw new LabError("Blocked");
      list.splice(index,1);
    }
    next.metamagic=list;
    label=`→ ${target} · ${variant.meta.map(tr).join(" + ")} ${op.delta===1?"+1":"−1"}`;
  } else {
    if (free) throw new LabError("Blocked");
    const prepared=row.prepared.slice(),index=prepared.lastIndexOf(spell);
    const delta="delta" in request?request.delta:1;
    if (delta===1) {
      if (room(row)<1 || book==="wizard" && row.known && !learned ||
          !op && index<0 && row.special!==spell && !learned &&
          ![...a.items].some(i=>spellReference(a,i,user,check)===spell)) throw new LabError("Blocked");
      prepared.push(spell);
    } else {
      if (index<0) throw new LabError("Blocked");
      prepared.splice(index,1);
    }
    next.prepared=prepared;
    label=delta===1?say("准备 +1","Prepare +1"):say("准备 −1","Prepare −1");
  }
  slot(row.capacity,next.prepared,book,target,next.metamagic);
  if (rule) {
    validateList(book,target,rule.capacity,rule.limit,next.known??[],next.prepared,"review");
    if (next.special) validateList(book,target,1,rule.limit,next.known??[],[next.special],"review");
    if (next.prepared!==row.prepared || next.metamagic!==row.metamagic) next.preparedAt=rule.capacity;
  }
  for (const field of ["known","prepared","metamagic","special","preparedAt"] as const)
    if (next[field]!==row[field]) patch[`system.spellSlots.${key}.${field}`]=next[field];
  return {kind:"slot" as const,key,row,s,next,patch,summary:`${title} · ${label}`};
}

async function save(a:Actor,request:Change,user:LabUser,verify:()=>void,messageId?:string) {
  requireDirector();
  verify();
  const expected=stamp(a),preview=plan(a,request,user),{s,summary,item}=preview;
  const description=item?`\n${JSON.stringify(item.system.details)}\n${item.system.summary}`:preview.value?`\n${preview.value}`:"";
  if (!user.isGM && !await confirm(say("批准法术书变动","Approve spellbook edit"),`${user.name} · ${summary}${description}`)) return;
  const validate=()=>{
    requireDirector();
    verify();
    guard(a,expected);
    const live=plan(a,request,user);
    if (live.s!==s || live.summary!==summary || live.value!==preview.value || JSON.stringify(live.item)!==JSON.stringify(item) ||
        JSON.stringify(live.patch)!==JSON.stringify(preview.patch)) throw new LabError("Conflict");
  };
  const reserve=async()=>{
    if (messageId) await commit("routine",messageId,()=>{
      validate();
      return {summary,steps:[],validateStep:validate};
    });
  };
  validate();
  if (preview.kind==="ruling") {
    await reserve();
    return write(a,expected,()=>{
      validate();
      return {[`flags.${scope}.${preview.flag}`]:preview.value};
    },()=>a.getFlag(scope,preview.flag)===preview.value);
  }
  if (preview.kind==="record") {
    const {item}=preview;
    await reserve();
    return turnWrite(async()=>{
      validate();
      const [saved]=await a.createEmbeddedDocuments("Item",[item]);
      if (!saved || saved.parent!==a || a.items.get(saved.id)!==saved || saved.type!=="spell" || saved.name!==item.name ||
          saved.system.contentId || saved.system.enabled!==false || saved.system.summary!==item.system.summary ||
          JSON.stringify(saved.system.details)!==JSON.stringify(item.system.details)) throw new LabError("Uncertain");
    });
  }
  const {key,row,next,patch}=preview;
  await authorizePreparation(a,key,row,next,async options=>{
    await reserve();
    await write(a,expected,()=>{
      validate();
      return patch;
    },()=>{
      const saved=a.system.spellSlots[key];
      return !!saved && (["known","prepared","metamagic","special","preparedAt","spent","capacity"] as const)
        .every(field=>JSON.stringify(saved[field])===JSON.stringify(next[field]));
    },options);
  });
}

registerRequest("spell-preparation",async(data,review)=>{
  dataOnly(data);
  const request=change.parse(data),a=game.actors.get(request.actor);
  if (!a) throw new LabError("Blocked");
  await save(a,request,review.user,review.verify,review.message.id);
},false);

export function prepare(ctx:SheetContext,book:Book,level:number,spell:string,action:-1|1|Edit,verify:()=>void) {
  const {actor,viewer}=ctx;
  verify();
  const request=change.parse({actor:actor.id,book,level,spell,...(typeof action==="number"?{delta:action}:{edit:action}),
    revision:revision(actor,book,spell)});
  if (ctx.gm) return save(actor,request,viewer,verify);
  return sendRequest("spell-preparation",request,plan(actor,request,viewer).summary);
}
