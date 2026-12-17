import { checkGM } from "../lab/authority";
import { pending } from "../lab/battle-state";
import { LabError } from "../lab/settlement";
import { turnWrite } from "../lab/turn";
import { derive, feats, type Derived, type Inventory } from "./rules";
import { actorRules } from "./house";
import { selected } from "../rules/loadout";
import { stature } from "./stature";
import { applySpecialties, specialties, traitRules } from "../content/character";
import { orderedGear } from "../content/crb2/gear";
import { visibleTimers } from "../time/effects";
import { levelPenalty } from "../depth/rules";
import { authorityPath } from "../forms/authority";

export type Actor = foundry.documents.Actor;
export const label = (key:string) => game.i18n.localize(`Reborn.Hero.${key}`);
export const cn = () => game.i18n.lang==="cn";
export const designated = () => game.user.isGM && game.settings.get("pf1-reborn","labGM")===game.user.id;

const cached=new WeakMap<Actor,{key:string;value:Derived}>();
function immutable<T>(value:T):T {
  if (value && typeof value==="object") {
    for (const v of Object.values(value)) immutable(v);
    Object.freeze(value);
  }
  return value;
}
const naked=new WeakMap<Actor,{key:string;max:number}>();
function baseMax(actor:Actor,extra:string[]) {
  const build=actor.system.build;
  if (!build) return actor.system.hp.max;
  const gear=orderedGear(actor).filter(g=>g.identified!==false && g.equipped && g.carried && !g.reserved && g.quantity>0);
  const {abilityDamage,abilityDrain}=actor.system;
  const key=JSON.stringify([build,extra,abilityDamage,abilityDrain,gear.map(g=>[g.contentId,g.kind,g.identified])]);
  const hit=naked.get(actor);
  if (hit?.key===key) return hit.max;
  const max=derive(build,{wallet:actor.system.wallet,gear,feats:extra,abilityDamage,abilityDrain}).values.hp;
  naked.set(actor,{key,max});
  return max;
}
function itemFeats(actor:Actor) {
  const extra:string[]=[];
  for (const item of actor.items??[]) if (item.type==="feat" && item.system.enabled!==false) {
    const key=feats.find(k=>k===item.system.contentId);
    if (key) extra.push(key);
  }
  return extra;
}
export function activeRules(actor:Actor,extra?:string[]) {
  if (!actor.system.house) return [];
  const rules=actorRules(actor,()=>baseMax(actor,extra??itemFeats(actor)));
  return actor.system.build?rules.concat(traitRules(actor)):rules;
}
export function inventory(actor:Actor,body=stature(actor)):Inventory {
  const {wallet,magic} = actor.system;
  const extra=itemFeats(actor);
  const boosts={str:0,dex:0};
  if (actor.system.timed?.entries?.length) for (const timer of visibleTimers(actor)) {
    if (timer.key==="bulls-strength") boosts.str=4;
    if (timer.key==="cats-grace") boosts.dex=4;
  }
  const {abilityDamage,abilityDrain,negativeLevels}=actor.system;
  return {wallet,boosts,abilityDamage,abilityDrain,negativeLevels,penalty:levelPenalty(actor),
    bow:magic.bow,enhancement:magic.enhancement,scheme:selected(actor),rules:activeRules(actor,extra),feats:extra,ruling:actor.system.rulings??undefined,
    body,form:actor.system.activePolymorph?.mechanics,gear:orderedGear(actor)};
}

export function character(actor:Actor,body=stature(actor)) {
  if (!actor.system.build) throw new RangeError("build");
  const bag=inventory(actor,body);
  const branches=specialties(actor);
  // Only values used by derive belong in the cache. HP-dependent rules have
  // already been selected, so a routine wound need not rebuild every skill.
  const key=JSON.stringify([actor.system.build,branches,bag.wallet,bag.scheme,bag.bow,bag.enhancement,
    bag.abilityDamage,bag.abilityDrain,bag.negativeLevels,bag.penalty,
    bag.ruling,bag.rules,bag.body,bag.form,bag.feats,bag.boosts,bag.gear.map(g=>[g.contentId,g.identified,g.reserved,g.quantity,g.weight,g.carried,g.equipped,g.kind,
      g.defense,g.dexCap,g.penalty,g.restrictive,g.heavy,g.product?.recipe?.kind,g.product?.recipe?.enhancement])]);
  const hit=cached.get(actor);
  if (hit?.key===key) return hit.value;
  const value=immutable(structuredClone(applySpecialties(derive(actor.system.build,bag,actor.system.rulings?.values),
    branches,actor.system.build.race==="human")));
  cached.set(actor,{key,value});
  return value;
}

// v14 DataModel.toJSON() deep-clones _source. Both callers stringify immediately,
// so retain every field and avoid an extra copy of every embedded spell.
export function itemImage(i:foundry.documents.Item) {
  return [i.id,i.name,i.system?._source??i.system];
}
export function stamp(a:Actor,omit?:string) {
  return JSON.stringify([a.system._source??a.toObject().system,[...a.items].filter(i=>!omit || i.id!==omit).map(itemImage),game.settings.get("pf1-reborn","house")]);
}

export function guard(a:Actor,expected:string,omit?:string) {
  checkGM();
  if (a.isToken || game.actors.get(a.id)!==a || expected!==stamp(a,omit)) throw new LabError("Conflict");
  if ([...game.combats].some(c=>pending(c) && c.turns.some(p=>p.actor?.uuid===a.uuid))) throw new LabError("Pending");
}

export async function write(a:Actor,expected:string,patch:Record<string,unknown>|(()=>Record<string,unknown>),verify:()=>boolean,options?:import("../prereq/admission").Approval) {
  await turnWrite(async()=>{
    guard(a,expected);
    const changes=typeof patch==="function"?patch():patch;
    const data="system.hp.value" in changes ? {...changes,...invalidateHealth} : changes;
    const saved = options?.rebornReason || options?.rebornPrereq?await a.update(data,options):await a.update(data);
    if (!saved || !verify()) throw new LabError("Uncertain");
  });
}

export const invalidateHealth = {"flags.pf1-reborn.m1Head":null,"flags.pf1-reborn.labHead":null};

export function protectedPath(path:string) {
  if (authorityPath(path)) return true;
  const parts = path.split(".");
  if (parts[0]==="delta") parts.shift();
  if (parts[0]==="prototypeToken") parts.shift();
  else if (parts[0]==="==prototypeToken" || parts[0]==="-=prototypeToken") return true;
  const [root,namespace,key]=parts.map(k=>k.replace(/^(?:==|-=)/,""));
  if (root==="flags" && (parts.length===1 || parts[0]!=="flags" || (namespace==="pf1-reborn" &&
      (parts.length===2 || parts[1]!==namespace ||
       ["bodyReceipt","polymorph","formPending","formBackup","financeStep","itemUse","techniqueUses","labHead","labReceipts","m1Head","m1Writes","dropSource","classUsage","governanceApproval","prereqApproval","auditMarks","virtualShop","virtualSold","tradeGood"].includes(key))))) return true;
  if (!parts.length || ["items","==items","-=items","==delta","-=delta","==system","-=system"].includes(parts[0])) return true;
  if (parts[0]!=="system") return false;
  if (["sourceBook","sourcePack","sourcePage","identified","unidentifiedName","identifyDC","identifySkill","seal","fxPreset","spellFx","defenseArray","masterLink","activePolymorph","hazard","hazardKey"].includes(parts[1]?.replace(/^(?:==|-=)/,""))) return true;
  return parts.length===1 || ["abilityDamage","abilityDrain","nonlethal","negativeLevels","survival","build","bond","secret","extensions","lastRest","rulings","spellSlots","house","venue","wallet","price","product","quantity","timed","loadout","technique","npcScores","stature","sizeChange","enabled","contentId","rank","branch","path","secondPath","creature"]
    .includes(parts[1].replace(/^(?:==|-=)/,""));
}
