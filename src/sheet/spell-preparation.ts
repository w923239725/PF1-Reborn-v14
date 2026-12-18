import { z } from "zod";
import { character, guard, stamp, write, type Actor } from "../character/actor";
import { casting, validateList } from "../character/daily";
import { sealedLocaleItem } from "../content/actor-locale";
import { commit } from "../economy/ledger";
import { decision } from "../governance/policy";
import { currentEntry, extension, visibleSource } from "../governance/registry";
import { extensionId } from "../governance/sources";
import { requireDirector } from "../lab/authority";
import { LabError } from "../lab/settlement";
import { digest } from "../lab/stamp";
import { disclosed } from "../library";
import { slot, slotKey, spontaneous, type Slot } from "../spells/books";
import { byId, liveSpells } from "../spells/catalog";
import { authorizePreparation, canReprepare } from "../spells/configure";
import { confirm, text, tr } from "../spells/display";
import { classes, type Book } from "../spells/schema";
import { playMode } from "../ux/exploration";
import { encounterEpoch, registerRequest, sendRequest } from "../ux/requests";
import { say } from "../ux/settings";
import type { SheetContext } from "./contract";

type Check=ReturnType<typeof decision>;
export function spellReference(a:Actor,i:foundry.documents.Item,user:LabUser,check:Check) {
  return i.type==="spell" && i.parent===a && a.items.get(i.id)===i && i.visible && i.testUserPermission(user,"OBSERVER") &&
    i.system.enabled!==false && !sealedLocaleItem(i) && !Reflect.get(i.system,"private") && !Reflect.get(i.system,"secret") &&
    !check(i.system).reason && visibleSource(i.system,check,user) ? i.system.contentId : undefined;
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
  const name=extensionId(id)?say("扩展法术","Extension spell"):byId.get(id)?.name??"—";
  if (!await confirm(title,`${tr(book)} ${level} · ${name} · `+say(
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

const change=z.strictObject({
  actor:z.string().regex(/^[a-zA-Z0-9]{16}$/),book:z.enum(classes),level:z.int().min(0).max(9),
  spell:z.string().min(1).max(128),delta:z.union([z.literal(-1),z.literal(1)]),revision:z.string().length(64)
});
type Change=z.infer<typeof change>;
function revision(a:Actor,key:string) {
  return digest([a.uuid,a._stats?.modifiedTime,a.system.spellSlots[key],a.system.lastRest,encounterEpoch()]);
}

function plan(a:Actor,request:Change,user:LabUser) {
  const {book,level,spell,delta}=request,key=slotKey(book,level);
  const row=a.system.spellSlots[key],s=byId.get(spell);
  if (a.isToken || a.visible===false || game.actors.get(request.actor)!==a || !["character","npc"].includes(a.type) ||
      a.system.venue && a.system.venue!=="none" || !a.testUserPermission(user,"OWNER") ||
      !user.isGM && (!disclosed(a,user) || a.system.masterLink || a.system.bond) ||
      playMode(a)!=="free" || spontaneous(book) || !row || !canReprepare(a,key,row) || !s ||
      !s.bindings.some(b=>b.book===book && b.level===level) || !liveSpells().includes(s)) throw new LabError("Blocked");
  if (revision(a,key)!==request.revision) throw new LabError("Conflict");
  const check=decision(undefined,undefined,user);
  if (check({contentId:`class-${book}`}).reason || check({contentId:spell}).reason) throw new LabError("Blocked");
  if (extensionId(spell)) {
    const ext=extension(spell);
    if (!ext || !currentEntry(ext,check,user) || ext.docId!==s.docId) throw new LabError("Blocked");
  }
  const prepared=row.prepared.slice(),index=prepared.lastIndexOf(spell);
  if (delta===1) {
    if (room(row)<1 || book==="wizard" && row.known && !row.known.includes(spell) ||
        index<0 && row.special!==spell && !row.known?.includes(spell) &&
        ![...a.items].some(i=>spellReference(a,i,user,check)===spell)) throw new LabError("Blocked");
    prepared.push(spell);
  } else {
    if (index<0) throw new LabError("Blocked");
    prepared.splice(index,1);
  }
  slot(row.capacity,prepared,book,level,row.metamagic);
  if (a.system.build) {
    const rule=casting(character(a),book,level);
    if (!rule.unlocked || rule.capacity!==row.capacity || row.special && !rule.restricted) throw new LabError("Blocked");
    validateList(book,level,rule.capacity,rule.limit,row.known??[],prepared,"review");
  }
  return {key,row,s,next:{...row,prepared},summary:`${a.name} · ${tr(book)} ${level} · ${text(s).name} ${delta===1?"+1":"−1"}`};
}

async function save(a:Actor,request:Change,user:LabUser,verify:()=>void,messageId?:string) {
  requireDirector();
  verify();
  const expected=stamp(a),{key,row,s,next,summary}=plan(a,request,user);
  if (!user.isGM && !await confirm(say("批准准备变动","Approve preparation"),`${user.name} · ${summary}`)) return;
  const validate=()=>{
    requireDirector();
    verify();
    guard(a,expected);
    const live=plan(a,request,user);
    if (live.s!==s || live.summary!==summary) throw new LabError("Conflict");
  };
  await authorizePreparation(a,key,row,next,async options=>{
    if (messageId) await commit("routine",messageId,()=>{
      validate();
      return {summary,steps:[],validateStep:validate};
    });
    await write(a,expected,()=>{
      validate();
      const path=`system.spellSlots.${key}`;
      // Only the ordinary list changes. Never rewrite receipts or special slots.
      return {[`${path}.prepared`]:next.prepared,...(a.system.build && {[`${path}.preparedAt`]:row.capacity})};
    },()=>JSON.stringify(a.system.spellSlots[key].prepared)===JSON.stringify(next.prepared),options);
  });
}

registerRequest("spell-preparation",async(data,review)=>{
  const request=change.parse(data),a=game.actors.get(request.actor);
  if (!a) throw new LabError("Blocked");
  await save(a,request,review.user,review.verify,review.message.id);
},false);

export function prepare(ctx:SheetContext,book:Book,level:number,spell:string,delta:-1|1,verify:()=>void) {
  const {actor,viewer}=ctx;
  verify();
  const request=change.parse({actor:actor.id,book,level,spell,delta,revision:revision(actor,slotKey(book,level))});
  if (ctx.gm) return save(actor,request,viewer,verify);
  return sendRequest("spell-preparation",request,plan(actor,request,viewer).summary);
}
