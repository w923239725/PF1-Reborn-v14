import { searchable } from "./library";
import { wounds } from "./depth/wounds";
import { character } from "./character/actor";
import { needsRuling, stature } from "./character/stature";
import { participants, statuses } from "./lab/battle-state";
import { activeStances, grapple, veil } from "./lab/relations";
import { readyForPrivate } from "./lab/private-events";
import { LabError } from "./lab/settlement";
import { bonuses, liveGrants, passiveBonuses, passiveConditions } from "./spells/effects";
import { stacked } from "./spells/engine";
import { defenseModifier } from "./spells/profile";
import { loadout } from "./rules/loadout";
import { isBook } from "./spells/schema";
import { spontaneous } from "./spells/books";
import { restrictedUsed } from "./spells/metamagic";
import { energyTypes } from "./rules/mitigation";
import { animal, animalStats, familiarSkills } from "./character/companion";
import { classPools, creatureTags, definition, specialties, traits } from "./content/character";
import { itemView } from "./content/view";
import { gearFacts } from "./content/crb2/gear";
import { publicLocaleText } from "./content/locale";
import { abilities, jobs, mod } from "./character/rules";
import { decision } from "./governance/policy";

function observe(id:string) {
  const a=typeof id==="string" && game.actors.get(id);
  if (!game.ready || !a || a.isToken || a.id!==id || !searchable(a)) throw new LabError("Unavailable");
  return a;
}
export function freeze<T>(value:T):Readonly<T> {
  if (value && typeof value==="object") {
    for (const v of Object.values(value)) freeze(v);
    Object.freeze(value);
  }
  return value;
}
export function getActorSummary(actorId:string) {
  return summarize(observe(actorId));
}
export function visibleToken(scene:LabScene,t:LabToken) {
  if (!game.ready || scene!==game.scenes.active || scene.tokens.get(t.id)!==t || t.parent!==scene || !t.actor ||
      t.hidden || !t.object?.isVisible || (!game.user.isGM && !scene.testUserPermission(game.user,"OBSERVER"))) return false;
  const base=game.actors.get(t.actorId);
  return !!base && searchable(base) && searchable(t.actor) && ![...game.combats].some(c=>
    [...(c.combatants??c.turns)].some(p=>p.token===t && p.hidden));
}
export function getTokenSummary(sceneId:string,tokenId:string) {
  const scene=typeof sceneId==="string"?game.scenes.get(sceneId):undefined;
  const t=typeof tokenId==="string" && scene?.tokens.get(tokenId);
  if (!scene || !t || !t.actor || !visibleToken(scene,t)) throw new LabError("Unavailable");
  return summarize(t.actor,t);
}
function summarize(a:foundry.documents.Actor,token?:LabToken) {
  if (a.type==="loot" || a.type==="hazard") throw new LabError("Unavailable");
  const s=a.system,b=stature(a),c=game.combat;
  const candidates=c?.started && c.active?participants(c).filter(p=>p.actor===a && (token?p.token===token:p.token.actorLink)):[];
  if (c && candidates.length && (!readyForPrivate(c) || candidates.length>1)) throw new LabError("Unavailable");
  const p=candidates.length===1?candidates[0]:undefined;
  const hero=s.build && character(a);
  const list=c && p?bonuses(c,p):passiveBonuses(a);
  const effects=new Set<string>();
  if (c && p) {
    for (const k of statuses(c,p.id)) effects.add(k);
    if (grapple(c,p.id)) effects.add("grappled");
    if (game.user.isGM) {
      const hidden=veil(c,p.id);
      if (hidden) effects.add(hidden);
      for (const key of activeStances(c,p.id)) effects.add(key);
    }
    for (const g of liveGrants(c,p.id)) for (const x of g.bonuses) {
      if (["dazed","staggered"].includes(x.stat) && x.value) effects.add(x.stat);
    }
  } else {
    for (const condition of passiveConditions(a)) effects.add(condition);
  }
  const parsed=loadout.safeParse(s.loadout);
  if (!parsed.success) throw new LabError("Invalid");
  const bag=parsed.data;
  const readable=[...(a.items??[])].filter(i=>i.visible && i.testUserPermission(game.user,"OBSERVER"));
  const visible=new Set(readable.map(i=>i.id));
  const classes=hero?jobs.flatMap(key=>hero.levels[key]?[{key,level:hero.levels[key]}]:[]):[];
  const status=decision();
  const items=readable.map(i=>{
    if (i.type==="gear" && i.system.identified===false)
      return {id:i.id,type:i.type,identified:false,name:itemView(i).name,weight:i.system.weight};
    const view=itemView(i),e=definition(i);
    const bindings=e?.type==="spell"?e.bindings.map(({book,level})=>({book,level})):undefined;
    const levels=new Set(bindings?.filter(b=>!hero || hero.levels[b.book]).map(b=>b.level));
    return {id:i.id,type:i.type,name:view.name,contentId:i.system.contentId??"",aliases:view.aliases,
      ...status(i.system),description:publicLocaleText(view.description,"description")??"",enabled:i.system.enabled!==false,
      ...(e?.type==="gear" && gearFacts(e)),
      ...(e?.type==="feat" && {tier:e.tier,category:e.category}),
      ...(e?.type==="class" && {features:e.features.filter(f=>hero && e.key!=="magus" && f.level<=hero.levels[e.key])}),
      ...(bindings && {bindings,tier:e?.type==="spell"?e.tier:undefined,...(levels.size===1 && {level:[...levels][0]})}),
      ...(i.type==="gear" && {equipped:i.system.equipped,carried:i.system.carried,quantity:i.system.quantity,
        weight:i.system.weight,price:i.system.price,...(i.system.kind!=="gear" &&
          {defense:i.system.defense,dexCap:i.system.dexCap,penalty:i.system.penalty}),
        charges:i.system.product?.charges}),...(i.system.technique && {action:i.system.technique.action})};
  });
  const pools=classPools(a,hero??undefined).filter(p=>visible.has(p.itemId)).map(p=>{
    const v=s.extensions?.pools?.[p.key];
    if (!v) return {...p,available:p.atWill && p.available,max:0,spent:0,remaining:0,refresh:"rest"};
    return {...p,max:v.max,spent:v.spent,remaining:Math.max(0,v.max-v.spent),refresh:v.refresh};
  });
  const branches=specialties(a).filter(r=>visible.has(r.itemId)).map(r=>{
    const skill=hero?.ranks.find(k=>k.id===r.id);
    return {...r,rank:skill?.rank??r.rank,total:skill && (!skill.trained || skill.rank)?skill.total:null};
  });
  const chosen=new Set(s.build?.steps.flatMap(step=>Object.keys(step.ranks)));
  const meta=creatureTags(a);
  const pet=animal(s);
  const result={version:1,id:a.id,type:a.type,name:token?.name??a.name,level:hero?.level??meta.level??null,
    ...status(meta),
    ...(token && {sceneId:token.parent.id,tokenId:token.id,actorLink:token.actorLink,uuid:`Scene.${token.parent.id}.Token.${token.id}`}),
    race:s.build?.race??null,classes,resources:pools,items,branches,
    ...(a.type==="npc" && {challengeRating:meta.challengeRating,creatureType:meta.creatureType,creatureTraits:meta.traits??[]}),
    abilities:Object.fromEntries(abilities.flatMap(k=>{
      const value=hero?.score[k]??s.npcScores?.[k];
      return Number.isSafeInteger(value)?[[k,{value,mod:mod(value!)}]]:[];
    })),
    traits:traits(a).filter(t=>visible.has(t.item.id)).map(t=>({id:t.entry.contentId,category:t.entry.category,active:t.active})),
    spellbook:summaryBook(a),
    hp:{value:s.hp.value,max:s.hp.max,temp:s.hp.temp},
    ac:{normal:s.ac,touch:s.defenses.touch,flat:s.defenses.flat,flatTouch:s.defenses.flatTouch},
    saves:{fort:s.battle.fort,ref:s.battle.ref,will:s.battle.will},speed:s.speed,initiative:s.initiative,
    attack:s.attack.base,bab:hero?.values.bab??(pet?animalStats(pet,b).values.bab:bag.bab),cmb:s.attack.cmb,cmd:s.defenses.maneuver,
    flatCmd:s.defenses.flatManeuver??null,wounds:wounds(a),
    ...(game.user.isGM || a.isOwner?{dr:s.dr,bypass:bag.bypass,bypassOr:bag.bypassOr??"none",precisionImmune:!!bag.precisionImmune,criticalImmune:!!bag.criticalImmune,
    sr:s.battle.sr,energy:Object.fromEntries(energyTypes.map(k=>
      [k,{resistance:s.energy[k].resistance,immune:s.energy[k].immune}]))}:{}),
    size:{base:b.original.name,actual:b.current.name,space:b.current.space,reach:s.battle.reach,manual:needsRuling(a)},
    skills:hero?Object.fromEntries(hero.ranks.filter(r=>!r.id.includes(":") || chosen.has(r.id) || branches.some(b=>b.id===r.id))
      .map(r=>[r.id,r.trained && !r.rank?null:r.total])):{stealth:null,fly:null,...Object.fromEntries(familiarSkills(s,wounds(a).penalty).map(r=>[r.id,r.total]))},
    damage:{count:s.damage.count,faces:s.damage.faces,flat:s.damage.flat},
    profiles:bag.profiles.map(v=>({...v,active:v.id===bag.active})),
    conditions:[...effects].sort(),inCombat:!!p,
    modifiers:Object.fromEntries((["attack","damage","ac","save","ref","skill","speed","perception"] as const).map(k=>
      [k,k==="ac"?defenseModifier(list,a,false,false):
        stacked(list,k,{target:k==="perception"?"skill:perception":k,filters:s.magic.bow?["ranged","bow"]:["melee",s.magic.natural?"natural":undefined]})]))};
  return freeze(structuredClone(result));
}
export function getSpellbookSummary(actorId:string) {
  return spellbook(observe(actorId));
}
function summaryBook(a:foundry.documents.Actor) {
  try {return spellbook(a);}
  catch (error) {
    if (!(error instanceof LabError) || error.code!=="Invalid") throw error;
    return {error:error.code};
  }
}
function spellbook(a:foundry.documents.Actor) {
  if (!a.system.spellSlots || typeof a.system.spellSlots!=="object" || Array.isArray(a.system.spellSlots)) {
    throw new LabError("Invalid");
  }
  const slots=Object.entries(a.system.spellSlots).flatMap(([key,row])=>{
    const m=/^([a-z]+)-([0-9])$/.exec(key);
    if (!m || !isBook(m[1]) || !row || !Number.isSafeInteger(row.capacity) || row.capacity<0 || row.capacity>99 ||
        !Array.isArray(row.prepared) || !Array.isArray(row.spent) ||
        !row.spent.every(v=>v && typeof v==="object" && typeof v.spell==="string") ||
        (row.known!==undefined && !Array.isArray(row.known)) ||
        (row.metamagic!==undefined && !Array.isArray(row.metamagic))) throw new LabError("Invalid");
    const level=Number(m[2]),special=restrictedUsed(row);
    const atWill=!level && row.capacity>0 && (spontaneous(m[1])?!row.known || row.known.length>0:!!(row.prepared.length || row.special));
    return [{book:m[1],level,capacity:row.capacity,atWill,
      remaining:level?Math.max(0,row.capacity-row.spent.length+Number(special)):null,
      restrictedRemaining:Number(!!row.special && !special),
      known:row.known?.length??0,prepared:row.prepared.length+(row.metamagic?.length??0)}];
  });
  return freeze({version:1,id:a.id,slots});
}
