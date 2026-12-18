import { checkGM } from "../lab/authority";
import { pending } from "../lab/battle-state";
import { LabError } from "../lab/settlement";
import { turnWrite } from "../lab/turn";
import { derive, feats, type Derived, type Inventory } from "./rules";
import { actorRules } from "./house";
import { stackChanges } from "../item/changes";
import { sealedLocaleItem } from "../content/sealed";
import { selected } from "../rules/loadout";
import { drainedLevels, stature } from "./stature";
import { adjustHero, woundMode, wounds } from "../depth/wounds";
import { applySpecialties, specialties, traitRules, traits } from "../content/character";
import { orderedGear } from "../content/crb2/gear";
import { levelPenalty } from "../depth/rules";
import { authorityPath } from "../forms/authority";
import { carriedInventory } from "../quarter/load";
import { timedAbilityBoosts } from "../time/effects";

export type Actor = foundry.documents.Actor;
export const label = (key:string) => game.i18n.localize(`Reborn.Hero.${key}`);
export const cn = () => game.i18n.lang==="cn";
export const designated = () => game.user.isGM && game.settings.get("pf1-reborn","labGM")===game.user.id;

const cached=new WeakMap<Actor,{key:string;value:ReturnType<typeof adjustHero>}>();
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
  const gear=orderedGear(actor).filter(g=>!sealedLocaleItem({system:g}) && g.equipped && g.carried && !g.reserved && g.quantity>0);
  const {abilityDamage,abilityDrain}=actor.system;
  const boosts=timedAbilityBoosts(actor);
  const key=JSON.stringify([build,extra,abilityDamage,abilityDrain,boosts,gear.map(g=>[g.contentId,g.kind,g.identified,g.details?.category,g.details?.slot])]);
  const hit=naked.get(actor);
  if (hit?.key===key) return hit.max;
  const max=derive(build,{wallet:actor.system.wallet,gear,feats:extra,abilityDamage,abilityDrain,boosts}).values.hp;
  naked.set(actor,{key,max});
  return max;
}
function itemFeats(actor:Actor) {
  const extra:string[]=[];
  for (const item of actor.items??[]) if (item.type==="feat" && item.system.enabled!==false && !sealedLocaleItem(item)) {
    const key=feats.find(k=>k===item.system.contentId);
    if (key) extra.push(key);
  }
  return extra;
}
export function activeRules(actor:Actor,extra?:string[],projectedWound?:boolean) {
  if (!actor.system.house) return [];
  const chosen=traits(actor);
  const rules=actorRules(actor,()=>baseMax(actor,extra??itemFeats(actor)),new Set(chosen.filter(t=>!t.active).map(t=>t.item)),projectedWound);
  return actor.system.build && chosen.length?stackChanges(rules.concat(traitRules(actor,chosen))):rules;
}
export function projectSystem(a:Actor,changes:Partial<Actor["system"]>,items=a.items):Actor {
  // Read projected fields without mutating the Foundry document or its source.
  const system=new Proxy(Object.create(a.system) as Actor["system"],{get(_,key) {
    return Object.hasOwn(changes,key)?Reflect.get(changes,key):Reflect.get(a.system,key,a.system);
  }});
  return new Proxy(Object.create(a) as Actor,{get(_,key) {
    if (key==="system") return system;
    if (key==="items") return items;
    const value=Reflect.get(a,key,a);
    return typeof value==="function"?value.bind(a):value;
  }});
}

export function inventory(actor:Actor,body=stature(actor),build=actor.system.build):Inventory {
  const {magic} = actor.system;
  const extra=itemFeats(actor);
  const {abilityDamage,abilityDrain,negativeLevels}=actor.system;
  const bag={...carriedInventory(actor),abilityDamage,abilityDrain,negativeLevels,penalty:levelPenalty(actor),
    bow:magic.bow,enhancement:magic.enhancement,scheme:selected(actor),
    feats:extra,ruling:actor.system.rulings??undefined,
    body,form:actor.system.activePolymorph?.mechanics};
  if (!build || build===actor.system.build) return {...bag,rules:activeRules(actor,extra)};
  const {hp}=actor.system,missing=hp.max-hp.value;
  const future=projectSystem(actor,{build});
  // An injury penalty can lower the displayed cap below current HP.
  const wounded=missing>0 || activeRules(actor,extra).some(r=>r.when==="wounded");
  const rules=activeRules(future,extra,wounded);
  if (!rules.some(r=>r.when==="wounded")) return {...bag,rules};
  // A conditional maximum can switch off at its own projected current HP.
  // Require a fixed point before requesting approval, never heal the gap silently.
  const cap=(entries:typeof rules)=>Math.max(1,derive(build,{...bag,rules:entries},bag.ruling?.values).values.hp-5*drainedLevels(actor));
  const max=cap(rules);
  const checked=activeRules(projectSystem(actor,{build,hp:{...hp,max,value:max-missing}}),extra);
  const alternate=cap(checked);
  if (alternate!==max) {
    // A penalty can become a bonus on level-up. At zero missing HP the
    // uninjured branch may still reproduce its own cap.
    if (missing===0) {
      const stable=activeRules(projectSystem(actor,{build,hp:{...hp,max:alternate,value:alternate}}),extra);
      if (cap(stable)===alternate) return {...bag,rules:stable};
    }
    throw new LabError("Manual");
  }
  return {...bag,rules:checked};
}

export function character(actor:Actor,body=stature(actor)) {
  if (!actor.system.build) throw new RangeError("build");
  const bag=inventory(actor,body);
  const branches=specialties(actor);
  // Only values used by derive belong in the cache. HP-dependent rules have
  // already been selected, so a routine wound need not rebuild every skill.
  const mode=woundMode(actor);
  const key=JSON.stringify([mode && [mode,actor.system.hp.value,actor.system.hp.temp,actor.system.woundOverride,actor.system.woundMod,drainedLevels(actor)],
    actor.system.build,branches,bag.wallet,bag.loadMode,bag.extraWeight,bag.scheme,bag.bow,bag.enhancement,
    bag.abilityDamage,bag.abilityDrain,bag.negativeLevels,bag.penalty,
    bag.ruling,bag.rules,bag.body,bag.form,bag.feats,bag.boosts,bag.gear.map(g=>[g.contentId,sealedLocaleItem({system:g}),g.reserved,g.quantity,g.weight,g.carried,g.equipped,g.kind,
      g.defense,g.dexCap,g.penalty,g.restrictive,g.heavy,g.product?.recipe?.kind,g.product?.recipe?.enhancement,
      g.details?.category,g.details?.slot,g.details?.enhancement])]);
  const hit=cached.get(actor);
  if (hit?.key===key) return hit.value;
  const base=structuredClone(applySpecialties(derive(actor.system.build,bag,actor.system.rulings?.values),
    branches,actor.system.build.race==="human"));
  const value=immutable(adjustHero(base,wounds(actor,Math.max(1,base.values.hp-5*drainedLevels(actor))).penalty));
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

export async function write(a:Actor,expected:string,patch:Record<string,unknown>|(()=>Record<string,unknown>),verify:()=>boolean,
                            options?:import("../prereq/admission").Approval,claim?:()=>Promise<void>) {
  await turnWrite(async()=>{
    guard(a,expected);
    if (claim) {
      await claim();
      guard(a,expected);
    }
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
      (parts.length===2 || parts[1]!==namespace || key==="attackAmmo" || key==="bookOrigin" || /^bookRuling-/.test(key) ||
       ["bodyReceipt","polymorph","formPending","formBackup","financeStep","itemUse","techniqueUses","labHead","labReceipts","m1Head","m1Writes","dropSource","classUsage","governanceApproval","prereqApproval","auditMarks","virtualShop","virtualSold","tradeGood","packing","packDrops","personalPacking"].includes(key))))) return true;
  if (!parts.length || ["items","==items","-=items","==delta","-=delta","==system","-=system"].includes(parts[0])) return true;
  if (parts[0]!=="system") return false;
  if (["hp","woundMod","woundOverride","featureKind","details"].includes(namespace)) return true;
  if (["sourceBook","sourcePack","sourcePage","identified","unidentifiedName","identifyDC","identifySkill","seal","fxPreset","spellFx","defenseArray","masterLink","activePolymorph","hazard","hazardKey"].includes(parts[1]?.replace(/^(?:==|-=)/,""))) return true;
  return parts.length===1 || ["manualSkills","manualHD","experience","abilityDamage","abilityDrain","nonlethal","negativeLevels","survival","build","bond","secret","extensions","lastRest","rulings","spellSlots","house","venue","wallet","price","product","quantity","timed","loadout","technique","npcScores","stature","sizeChange","enabled","contentId","rank","branch","path","secondPath","creature"]
    .includes(parts[1].replace(/^(?:==|-=)/,""));
}
