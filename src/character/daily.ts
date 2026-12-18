import { baseSlots, knownLimit } from "./progression";
import { classes } from "../spells/schema";
import { byId } from "../spells/catalog";
import { extensionId } from "../governance/sources";
import { decision } from "../governance/policy";
import type { Book } from "../spells/schema";
import { slot, slotKey, spontaneous } from "../spells/books";
import type { Books, Slot } from "../spells/books";
import type { Ability, Derived, Extensions } from "./rules";
import { ruleValue } from "./house";
import type { Actor } from "./actor";
import { drainedLevels } from "./stature";
import { levelPenalty, warded } from "../depth/rules";
import { injuredCL, wounds } from "../depth/wounds";

export const castingAbility:Record<Book,Extract<Ability,"int"|"wis"|"cha">> = {
  bard:"cha",cleric:"wis",druid:"wis",paladin:"cha",ranger:"wis",sorcerer:"cha",wizard:"int"
};

export function spellAllowanceMod(d:Derived,book:Book) {
  const ability=castingAbility[book];
  return Math.floor((d.score[ability]-(d.temporaryMental?.[ability]??0)-10)/2);
}

export function casting(d:Derived & {woundPenalty?:number},book:Book,level:number,combatDrain=0) {
  const rank = d.levels[book];
  const cl = rank - (book==="paladin" || book==="ranger" ? 3 : 0);
  const score = d.score[castingAbility[book]];
  const modifier = d.mods[castingAbility[book]];
  const base = baseSlots(book,rank)[level];
  const slotsMod=spellAllowanceMod(d,book);
  const extra = level>0 && slotsMod>=level ? 1+Math.floor((slotsMod-level)/4) : 0;
  const unlocked = cl>0 && base>=0 && base+extra>0 && score>=10+level;
  const capacity = Math.max(0,Math.min(99,ruleValue(base+extra,slotKey(book,level),d.rules,d.ruling)));
  const restricted = unlocked && capacity>0 && level>0 && (book==="cleric" ||
    (book==="druid" && d.features.includes("domain")) || (book==="wizard" && d.features.includes("specialist")));
  return {cl:injuredCL(cl-(d.negativePenalty??0)-combatDrain,d.woundPenalty),dc:10+level+modifier,unlocked,restricted,baseCapacity:unlocked ? base+extra : 0,capacity:unlocked ? capacity : 0,
    limit:knownLimit(book,rank)[level],ability:castingAbility[book]};
}

export function manualHD(s:Actor["system"]) {
  const hd=s.manualHD,imported=s.creature?.level;
  if (typeof hd==="number" && Number.isSafeInteger(hd) && hd>=1 && hd<=100) return hd;
  return typeof imported==="number" && Number.isSafeInteger(imported) && imported>0?imported:null;
}

export function manualRestActor(a:Actor) {
  const s=a.system;
  return a.type==="character" && !a.isToken && !s.build && !s.bond && !s.masterLink && (!s.venue || s.venue==="none");
}

export function manualCastingLevel(a:Actor,book:Book) {
  if (!manualRestActor(a) ||
      !Array.from({length:10},(_,i)=>a.system.spellSlots[slotKey(book,i)]).some(row=>row && row.capacity>0)) return null;
  // The hand-entered spellbook certifies the class; the battle field is CL, not HD.
  const cl=injuredCL(a.system.battle.level-levelPenalty(a)-(warded(a)?0:drainedLevels(a)),wounds(a).penalty);
  return Number.isSafeInteger(cl) && cl>=1 && cl<=20?cl:null;
}

export function validateList(book:Book,level:number,capacity:number,limit:number,known:string[],prepared:string[],
  mode:"new"|"review"|"stored"="new") {
  const free = spontaneous(book);
  // Editors compare the complete before/after row (including special and metamagic) before committing.
  const check=mode==="new"?decision():undefined;
  const offered=(id:string)=>byId.get(id)?.bindings.some(b=>b.book===book && b.level===level) ??
    (mode==="stored" && !!extensionId(id));
  if (new Set(known).size!==known.length || (free && (prepared.length || known.length>limit)) ||
      prepared.length>capacity || [...known,...prepared].some(id=>!offered(id) || check?.({contentId:id}).reason) ||
      (book==="wizard" && prepared.some(id=>!known.includes(id)))) throw new RangeError("spellList");
}

export function deriveBooks(d:Derived,stored:Books):Books {
  const books:Books = {};
  for (const book of classes) {
    if (!d.levels[book]) continue;
    for (let level=0;level<=9;level++) {
      const {capacity,baseCapacity,unlocked,restricted,limit} = casting(d,book,level);
      if (!unlocked) continue;
      const key = slotKey(book,level);
      const row = stored[key];
      const known = row?.known ?? [];
      const prepared = row?.prepared ?? [];
      const special = restricted ? row?.special : undefined;
      const preparedAt = row?.preparedAt ?? baseCapacity;
      if (!Number.isInteger(preparedAt) || preparedAt<0 || preparedAt>99) throw new RangeError("spellList");
      const allowed = Math.max(preparedAt,capacity);
      validateList(book,level,allowed+Number(!!special),limit,known,special ? [...prepared,special] : prepared,"stored");
      const metamagic = row?.metamagic === undefined ? undefined : slot(allowed,prepared,book,level,row.metamagic,true).metamagic;
      books[key] = {capacity,prepared:prepared.slice(0,capacity),spent:row?.spent ?? [],known,...(restricted && {special:special??""}),
        ...(row?.preparedAt!==undefined && {preparedAt}),
        ...(metamagic !== undefined && {metamagic:metamagic.slice(0,Math.max(0,capacity-prepared.length))})};
    }
  }
  return books;
}

export function recoveryMax(d:Derived,combatDrain:number) {
  return Math.max(1,(d.restedMax??d.values.hp)-5*Math.max(0,combatDrain));
}

type ManualDay={manualHD:number|null;max:number;care:boolean};
export function dailyReset(time:number,last:number|null,hp:number,d:Derived|ManualDay,books:Books,extensions:Pick<Extensions,"pools">,combatDrain=0) {
  if (!Number.isFinite(time) || (last!==null && (!Number.isFinite(last) || time-last<86400))) throw new RangeError("tooSoon");
  const slots:Books = {};
  for (const [key,row] of Object.entries(books)) slots[key] = {...row,spent:[]};
  const pools:Extensions["pools"] = {};
  for (const [key,pool] of Object.entries(extensions.pools)) {
    pools[key] = {...pool,spent:pool.refresh==="rest" ? 0 : pool.spent};
  }
  const manual="manualHD" in d;
  const hd=manual?d.manualHD:d.level;
  if (hd===null || !Number.isSafeInteger(hd) || hd<1 || hd>100) throw new RangeError("HD");
  const cap=manual?d.max:recoveryMax(d,combatDrain);
  return {time,hp:hp>=cap ? hp : Math.min(cap,hp+hd*(manual && d.care?2:1)),slots,pools};
}

// The prepared capacity belongs to the class table, never to the saved source.
export function storedSlot(row:Slot) {
  return {prepared:row.prepared,spent:row.spent,known:row.known ?? [],
    ...(row.preparedAt!==undefined && {preparedAt:row.preparedAt}),
    ...(row.special!==undefined && {special:row.special}),
    ...(row.metamagic!==undefined && {metamagic:row.metamagic})};
}
