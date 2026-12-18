import { bonusValue, stacked } from "./engine";
import type { Bonus, Context } from "./engine";
import type { DamageProfile, AttackFacts } from "../rules/attack";
import { LabError } from "../lab/settlement";
import { bonuses, liveGrants, pool, pools } from "./effects";
import type { Combat, Participant } from "../lab/battle-state";
import { character } from "../character/actor";
import { rangedAttack } from "../lab/space";
import { participants, statuses } from "../lab/battle-state";
import { combatAdjustments, unseen } from "../lab/relations";
import { selected } from "../rules/loadout";
import { scaledProfile, stature } from "../character/stature";
import { unprofiledDR } from "../defense/guards";

function filters(actor: foundry.documents.Actor, ranged: boolean): Context {
  const gear = actor.system.magic;
  return { filters: ["marked", ranged || gear.bow ? "ranged" : "melee",
    gear.bow ? "bow" : undefined, gear.natural ? "natural" : undefined] };
}

export function damageProfile(source: foundry.documents.Actor, list: Bonus[], ranged: boolean): DamageProfile {
  const context = filters(source, ranged);
  const extra=Math.max(0,...list.filter(b=>b.stat==="size" && (!b.filter ||
    (context.filters?.includes(b.filter) && !(b.filter==="melee" && source.system.magic.natural)))).map(b=>b.value));
  const profile=scaledProfile(source,ranged,extra);
  profile.ranged=ranged;
  profile.effectiveSteps=extra;
  const scheme=selected(source);
  if (scheme) profile.parts=scheme.parts;
  if (stacked(list, "critical", context)) {
    profile.threshold = 19;
    profile.multiplier = 3;
  }
  return profile;
}

export function profileFor(actor: foundry.documents.Actor, target?: LabToken) {
  const c = target && game.combat;
  const base=()=>{
    const scheme=selected(actor);
    const bow=scheme?scheme.style==="bow":!!actor.system.magic?.bow;
    const profile=(ranged:boolean)=>scheme?damageProfile(actor,[],ranged):{...scaledProfile(actor,ranged),ranged};
    if (!target || bow || (scheme && !scheme.range)) return profile(bow);
    const origins=[...target.parent.tokens].filter(t=>!t.hidden && t.actor===actor);
    if (origins.length!==1) throw new LabError("Manual");
    return profile(rangedAttack(origins[0],target,scheme));
  };
  if (!c?.started || !target) return base();
  const origins=participants(c).filter(p=>p.actor===actor);
  if (!origins.length) return base();
  if (origins.length!==1) throw new LabError("Manual");
  const from=origins[0];
  return damageProfile(actor,bonuses(c,from),rangedAttack(from.token,target));
}

export function defenseModifier(list: Bonus[], actor: foundry.documents.Actor, touch: boolean, flat: boolean, maneuver=false) {
  const target=maneuver?"cmd":touch?(flat?"flatTouch":"touch"):flat?"flat":"ac";
  const protection=["armor","shield","armorEnhancement"];
  const other=stacked(list.filter(b=>!(flat && b.type==="dodge") &&
    !(touch && b.type==="naturalEnhancement") && !(protection.includes(b.type) && (touch || b.value>0))),"ac",{target});
  if (touch || !list.some(b=>b.stat==="ac" && b.value>0 && protection.includes(b.type))) return other;
  const bonus=(type:string)=>stacked(list.filter(b=>b.type===type && b.value>0),"ac");
  const hero=actor.system.build?character(actor):undefined;
  const armor=Math.max(actor.system.magic.armor??0,hero?.bonusFloors[`${target}:armor`]??0);
  const shield=Math.max(actor.system.magic.shield??0,hero?.bonusFloors[`${target}:shield`]??0);
  const vestment=bonus("armorEnhancement");
  const enc=hero?.enc;
  const suit=enc?.suit,guard=enc?.guard;
  const armorAC=Math.max(armor,bonus("armor")),shieldAC=Math.max(shield,bonus("shield"));
  // One untargeted vestment goes to the better eligible item, never to both.
  const hasShield=guard?.present??(shield>0);
  // Ordinary clothing counts as +0 armor even when a shield is equipped.
  const suitGain=(suit?.base??armor)+Math.max(suit?.permanent??0,vestment)-armorAC;
  const shieldGain=hasShield?(guard?.base??shield)+Math.max(guard?.permanent??0,vestment)-shieldAC:0;
  return other+armorAC-armor+shieldAC-shield+Math.max(0,suitGain,shieldGain);
}

export function touchModifier(source: foundry.documents.Actor, target: foundry.documents.Actor, list: Bonus[], ranged: boolean) {
  if (stature(source).conflict || (target.system && stature(target).conflict)) throw new LabError("Manual");
  const { attack, magic } = source.system;
  const marked = source.getFlag("pf1-reborn","attackMark") === target.uuid;
  const morale = Math.max(attack.morale,marked ? attack.markedMorale : 0,
    stacked(list.filter(b => b.type === "morale" && bonusValue(b,"touchAttack")>0),"attack",{target:"touchAttack"}));
  const eligible = list.filter(b => b.value<0 || (b.type!=="enhancement" && b.type!=="morale"));
  const d = source.system.build && character(source);
  const base = d ? d.values.bab - d.negativePenalty - d.woundPenalty + (ranged ? d.mods.dex : d.mods.str) +
    stature(source).current.attack : attack.base - magic.enhancement;
  return base + morale +
    stacked(eligible,["attack","guidance"],{filters:["marked",ranged ? "ranged" : "melee"],target:"touchAttack"}) -
    stacked(list,"negativeLevels");
}

export function applyMagic(c: Combat, from: Participant, target: Participant, facts: AttackFacts,revealed=false) {
  if (stature(from.actor).conflict || stature(target.actor).conflict) throw new LabError("Manual");
  const hidden=!revealed && unseen(c,from.id,target.id);
  const state=statuses(c,target.id);
  facts.lostDex=hidden || state.has("stunned") || state.has("blind") || state.has("unconscious");
  if (facts.lostDex && facts.mode==="maneuver") {
    const cmd=target.actor.system.defenses?.flatManeuver;
    if (cmd==null) throw new LabError("MissingDefense");
    facts.ac=cmd;
  }
  if (hidden) {
    facts.base+=2;
    if (!facts.mode || facts.mode==="normal" || facts.mode==="touch") {
      const touch=facts.mode==="touch";
      const defense=touch?target.actor.system.defenses.flatTouch:target.actor.system.defenses.flat;
      if (defense==null) throw new LabError("MissingDefense");
      facts.ac=defense;
      facts.mode=touch?"flatTouch":"flat";
    }
  }
  combatAdjustments(c,from,target,facts,revealed);
  const offense = bonuses(c, from, target);
  const defense = bonuses(c, target);
  const context = filters(from.actor, facts.tactics?.ranged ?? false);
  context.target=facts.mode==="maneuver"?"cmb":"attack";
  const existing = facts.mode==="maneuver"?0:from.actor.system.magic.enhancement;
  const nonMorale = offense.filter(b => b.type !== "morale" || b.value<0);
  const enhancement = offense.filter(b => b.type === "enhancement" && bonusValue(b,context.target)>0);
  const penalty = stacked(offense, "negativeLevels");
  const attackNotes=offense.filter(b=>b.stat==="attack" && (!b.filter || context.filters?.includes(b.filter)));
  if (penalty || attackNotes.length) {
    const notes=facts.notes??=[];
    if (penalty) notes.push(`${game.i18n.lang==="cn"?"负向等级":"Negative levels"} −${penalty}`);
    for (const type of new Set(attackNotes.map(b=>b.type))) {
      const rows=attackNotes.filter(b=>b.type===type);
      notes.push(`${type} · ${rows.map(b=>bonusValue(b,context.target)).join(" / ")} → ${stacked(rows,"attack",context)}`);
    }
  }
  facts.base += stacked(nonMorale, ["attack", "guidance"], context) -
    Math.min(existing, stacked(enhancement, "attack", context)) - penalty;
  facts.morale = Math.max(facts.morale, stacked(offense.filter(b => b.type === "morale" && bonusValue(b,context.target)>0), "attack", context));
  if (facts.pool) facts.pool.profile.flat += stacked(offense, "damage", context) -
    Math.min(existing, stacked(enhancement, "damage", context));
  const touch = facts.mode === "touch" || facts.mode === "flatTouch";
  const flat = facts.mode === "flat" || facts.mode === "flatTouch" || facts.mode==="maneuver" && facts.lostDex;
  facts.ac += defenseModifier(defense, target.actor, touch || facts.mode === "maneuver", flat,facts.mode==="maneuver");
  if (facts.mode==="maneuver") facts.ac-=stacked(defense,"negativeLevels");
  const grants = liveGrants(c, target.id);
  // Temporary magic weapon effects qualify for magic DR, not higher material thresholds.
  const magic=stacked(offense.filter(b=>b.type==="enhancement" && bonusValue(b,"weaponMagic")>0),
    "attack",{...context,target:"weaponMagic"})>0?1:0;
  if (facts.guard?.type==="physical") facts.guard.amount=unprofiledDR(target.actor,Math.max(existing,magic));
  if (facts.components) {
    const mix=facts.components;
    mix.enhancement=Math.max(mix.enhancement,magic);
    mix.barriers={};
    for (const b of defense) if (b.energy && b.stat==="resist") {
      mix.energy[b.energy].resistance=Math.max(mix.energy[b.energy].resistance,b.value);
    }
    for (const g of grants) for (const b of g.bonuses) if (b.stat==="absorb" && b.energy) {
      mix.barriers[b.energy]=pool(grants,"absorb",b.energy);
    }
  }
  if (facts.guard && facts.guard.type !== "physical") {
    const energy = facts.guard.type;
    facts.guard.amount = Math.max(facts.guard.amount, stacked(defense, "resist", { energy }));
    facts.barrier = pool(grants, "absorb", energy);
  }
  facts.temporary = pools(grants, "temp");
  facts.sheetTemp = target.actor.system.hp.temp;
  facts.guidance = pool(liveGrants(c, from.id), "guidance");
  if (facts.guidance) facts.guidanceBonus=stacked(nonMorale,["attack","guidance"],context)-stacked(nonMorale,"attack",context);
}
