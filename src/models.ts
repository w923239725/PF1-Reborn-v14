import { energyTypes } from "./rules/mitigation";
import { coins, loadEffects, mod, type Derived, type LoadBand } from "./character/rules";
import { character } from "./character/actor";
import { drainedLevels, prepareProfile, stature } from "./character/stature";
import { deriveBooks } from "./character/daily";
import { animal, animalStats, companionHP } from "./character/companion";
import { bowPenalty, defaultLoadout, selected, solePrimary, strengthDamage } from "./rules/loadout";
import { derivedPools } from "./content/character";
import { emptyDefense } from "./defense/model";
import { damagePenalty, initialSurvival, levelPenalty, zeros } from "./depth/rules";
import { manualMax } from "./depth/health";
import { finishDefense } from "./depth/wounds";
import { sealHazard } from "./core/hazard-store";
import { fitsForm, formLoadout } from "./forms/mechanics";
import { paceAt } from "./content/crb2/gear";
import { followerLoad } from "./quarter/load";
import { timedAbilityBoosts } from "./time/effects";

const { NumberField, SchemaField } = foundry.data.fields;
const house = () => new foundry.data.fields.ObjectField({required:true,nullable:false,initial:{entries:[]}});
type Model=foundry.documents.Actor["system"];
const books=new WeakMap<foundry.documents.Actor,{key:string;value:Model["spellSlots"]}>();
function spellbooks(a:foundry.documents.Actor,d:Derived,stored:Model["spellSlots"]) {
  const key=JSON.stringify([d.levels,d.score,d.temporaryMental,d.features,d.rules,d.ruling,stored]);
  const old=books.get(a);
  if (old?.key===key) return structuredClone(old.value);
  const value=structuredClone(deriveBooks(d,stored));
  books.set(a,{key,value});
  return structuredClone(value);
}

function optionalScore() {
  return new NumberField({ required: true, nullable: true, integer: true, initial: null });
}

function bounded(initial: number, min: number, max: number) {
  return new NumberField({ required: true, nullable: false, integer: true, initial, min, max });
}

function carrierSpeed(speed:number,band:LoadBand) {
  return band==="over"?0:paceAt({base:speed,enhancement:0,slowed:band!=="light"});
}

const wallet=()=>new SchemaField(Object.fromEntries(coins.map(k=>[k,bounded(0,0,100000000)])));
const optional=()=>new foundry.data.fields.ObjectField({required:true,nullable:true,initial:null});
export class LootData extends foundry.abstract.TypeDataModel {
  static override defineSchema() {
    return {wallet:wallet(),venue:new foundry.data.fields.StringField({required:true,initial:"loot"}),
      secret:new foundry.data.fields.BooleanField({initial:false}),creature:optional()};
  }
}
export class HazardData extends foundry.abstract.TypeDataModel {
  declare parent:foundry.documents.Actor;
  static override defineSchema() {
    return {hazard:optional(),hazardKey:new foundry.data.fields.StringField({required:true,initial:""}),
      secret:new foundry.data.fields.BooleanField({initial:true}),creature:optional()};
  }
  override async _preCreate(data:object,options:object,user:LabUser) {
    if (await super._preCreate(data,options,user)===false) return false;
    await sealHazard(this.parent);
  }
}
export class CreatureData extends foundry.abstract.TypeDataModel {
  declare parent:foundry.documents.Actor;
  declare _source:Model;

  static override defineSchema() {
    const { ObjectField, BooleanField, StringField } = foundry.data.fields;
    const injury=()=>new SchemaField(Object.fromEntries(Object.keys(zeros).map(k=>[k,bounded(0,0,999)])));
    return {
      experience:bounded(0,0,1_000_000_000),
      profile:optional(),biography:new StringField({required:true,initial:""}),notes:new StringField({required:true,initial:""}),
      woundOverride:bounded(-1,-1,3),woundMod:bounded(0,-6,6),
      abilityDamage:injury(),abilityDrain:injury(),nonlethal:bounded(0,0,1000000),
      negativeLevels:new SchemaField({temp:bounded(0,0,999),permanent:bounded(0,0,999)}),
      survival:new ObjectField({required:true,nullable:false,initial:initialSurvival}),
      build:optional(), bond:optional(), rulings:optional(), creature:optional(), house:house(),
      masterLink:optional(),activePolymorph:optional(),
      summary:new foundry.data.fields.StringField({required:false,initial:""}),
      npcScores:new ObjectField({required:true,nullable:false,initial:{}}),
      manualHD:new NumberField({required:true,nullable:true,integer:true,initial:null,min:1,max:100}),
      manualSkills:new foundry.data.fields.ArrayField(new ObjectField({required:true,nullable:false,initial:{}}),
        {required:true,nullable:false,initial:[]}),
      stature:new ObjectField({required:true,nullable:false,initial:{base:"auto",shape:"tall"}}),
      loadout:new ObjectField({required:true,nullable:false,initial:defaultLoadout}),
      spellFx:new ObjectField({required:true,nullable:false,initial:{}}),
      defenseArray:new ObjectField({required:true,nullable:false,initial:emptyDefense}),
      timed:new ObjectField({required:true,nullable:false,initial:{entries:[]}}),
      venue:new foundry.data.fields.StringField({required:true,initial:"none"}),
      secret:new BooleanField({initial:false}),
      wallet:wallet(),
      extensions:new ObjectField({required:true,nullable:false,initial:{tracks:{},pools:{}}}),
      lastRest:optionalScore(),
      initiative: new NumberField({ required: true, nullable: false, integer: true, initial: 0 }),
      speed: optionalScore(),
      spellSlots: new foundry.data.fields.ObjectField({ required: true, nullable: false, initial: {} }),
      magic: new SchemaField({
        undead: new foundry.data.fields.BooleanField({ initial: false }),
        favored: bounded(0, 0, 30),
        natural: new foundry.data.fields.BooleanField({ initial: false }),
        bow: new foundry.data.fields.BooleanField({ initial: false }),
        armor: bounded(0, 0, 99), shield: bounded(0, 0, 99), enhancement: bounded(0, 0, 99)
      }),
      battle: new SchemaField({
        reach:bounded(5,5,10),minimum:bounded(5,5,10),
        threatens: new foundry.data.fields.BooleanField({ initial: false }),
        reflexes: new foundry.data.fields.BooleanField({ initial: false }),
        opportunities: bounded(1, 0, 20),
        strikes: bounded(1, 1, 4),
        level: bounded(1, 1, 20),
        slots: bounded(0, 0, 99),
        dc: bounded(15, 1, 100),
        sr: bounded(0, 0, 100),
        fort: optionalScore(), ref: optionalScore(), will: optionalScore()
      }),
      ac: new NumberField({ required: true, nullable: false, integer: true, initial: 10 }),
      defenses: new SchemaField({
        touch: optionalScore(), flat: optionalScore(), flatTouch: optionalScore(), maneuver: optionalScore(),flatManeuver:optionalScore()
      }),
      dr: bounded(0, 0, 10000),
      energy: new SchemaField(Object.fromEntries(energyTypes.map(key => [key, new SchemaField({
        resistance: bounded(0, 0, 10000),
        immune: new foundry.data.fields.BooleanField({ initial: false })
      })]))),
      damage: new SchemaField({
        count: bounded(0, 0, 10), faces: bounded(6, 2, 100), flat: bounded(0, -10000, 10000),
        extraD6: bounded(0, 0, 10), threshold: bounded(20, 2, 20), multiplier: bounded(2, 2, 4)
      }),
      attack: new SchemaField({
        cmb: optionalScore(),
        base: new NumberField({ required: true, nullable: false, integer: true, initial: 0 }),
        morale: new NumberField({ required: true, nullable: false, integer: true, initial: 0, min: 0 }),
        markedMorale: new NumberField({ required: true, nullable: false, integer: true, initial: 0, min: 0 })
      }),
      hp: new SchemaField({
        value: new NumberField({ required: true, nullable: false, integer: true, initial: 10 }),
        temp: new NumberField({ required: true, nullable: false, integer: true, initial: 0, min: 0 }),
        max: new NumberField({ required: true, nullable: false, integer: true, initial: 10, min: 1 })
      })
    };
  }

  override prepareDerivedData() {
    const actor = this.parent;
    const s = actor.system;
    const raw=this._source;
    const body=stature(actor);
    const drain=5*drainedLevels(actor);
    const form=s.activePolymorph?.mechanics;
    // Pre-1.4.26 humanoid saves may already have too many profiles. Keep them restorable.
    if (form && s.build && fitsForm(raw.loadout,form)) {
      const base=raw.loadout;
      s.loadout=formLoadout(base,form,0,actor.getFlag("pf1-reborn","formAttack"));
      const str=character(actor,body).mods.str;
      s.loadout=formLoadout(base,form,str,s.loadout.active);
    }
    const scheme=selected(actor);
    if (raw) {
      Object.assign(s.damage,raw.damage);
      Object.assign(s.magic,raw.magic);
      Object.assign(s.battle,{reach:raw.battle.reach,minimum:raw.battle.minimum,threatens:raw.battle.threatens});
    }
    if (form?.meld && !scheme) {
      s.damage.count=0;
      Object.assign(s.magic,{bow:false,natural:true,enhancement:0});
    }
    if (scheme) {
      Object.assign(s.magic,{bow:scheme.style==="bow",natural:["natural","secondary"].includes(scheme.style),enhancement:scheme.enhancement});
      Object.assign(s.battle,{reach:scheme.reach,minimum:scheme.minimum});
      Object.assign(s.damage,{count:scheme.count,faces:scheme.faces,flat:scheme.flat+scheme.enhancement,
        threshold:scheme.threshold,multiplier:scheme.multiplier,extraD6:0});
      s.attack.base=scheme.bonus+scheme.enhancement;
    }
    const oldStr=s.npcScores?.str,oldDex=s.npcScores?.dex;
    const delta=(n:number|undefined,amount:number)=>n==null?Math.trunc(amount/2):mod(Math.max(0,n+amount))-mod(n);
    const boosts=s.build?zeros:timedAbilityBoosts(actor);
    const loss=(k:keyof typeof zeros)=>damagePenalty(s,k)-delta(s.npcScores?.[k],boosts[k]-(s.abilityDrain?.[k]??0));
    const shifted=(k:"str"|"dex")=>delta(s.npcScores?.[k],body[k]+boosts[k]-(s.abilityDrain?.[k]??0))-damagePenalty(s,k);
    const str=shifted("str"),dex=shifted("dex");
    const sole=!!scheme?.strengthDamage && solePrimary(scheme,s.loadout.profiles);
    const flat=(n:number)=>strengthDamage(scheme?.style??"main",n,scheme?.compositeCap,sole);
    if (!s.build && (raw??s).extensions) {
      const base=(raw??s).extensions;
      s.extensions={...base,pools:derivedPools(actor,base.pools)};
    }
    const pet=animal(s);
    if (!s.build && !pet) {
      const base=raw??s;
      const neg=levelPenalty(actor);
      const enc=followerLoad(actor,body);
      const band=enc?.category??"light";
      if (base.hp) s.hp.max=manualMax(base,s,drainedLevels(actor),boosts.con,actor.type);
      const size=body.current.attack-body.original.attack;
      const beforeDex=oldDex==null?base.ac-(base.defenses?.flat??base.ac):mod(oldDex);
      const beforeStr=oldStr==null?0:mod(oldStr);
      const injury=damagePenalty(s,"dex");
      const deny=Math.min(0,beforeDex+dex+injury)-Math.min(0,beforeDex)-injury;
      const acDex=Math.min(loadEffects(band).cap,beforeDex+dex+injury)-beforeDex-injury;
      // Fixed profiles already include the original Strength contribution and rating penalty.
      const bowDelta=bowPenalty(scheme,beforeStr+str)-bowPenalty(scheme,beforeStr);
      s.attack.base=(scheme?scheme.bonus+scheme.enhancement:base.attack.base)+size-neg+bowDelta+
        (scheme?scheme.ability==="dex"?dex:scheme.ability==="str"?str:0:s.magic?.bow?dex:str);
      if (base.attack.cmb!=null) s.attack.cmb=base.attack.cmb-size-neg+
        (body.current.index<=2?beforeDex+dex:beforeStr+str)-(body.original.index<=2?beforeDex:beforeStr);
      if (base.defenses?.maneuver!=null) s.defenses.maneuver=base.defenses.maneuver-size+str+dex-neg;
      if (base.defenses?.touch!=null) s.defenses.touch=base.defenses.touch+size+acDex;
      if (base.defenses?.flat!=null) s.defenses.flat=base.defenses.flat+size+deny;
      if (base.defenses?.flatTouch!=null) s.defenses.flatTouch=base.defenses.flatTouch+size+deny;
      if (base.battle?.ref!=null) s.battle.ref=base.battle.ref+dex-neg;
      if (base.battle?.fort!=null) s.battle.fort=base.battle.fort-loss("con")-neg;
      if (base.battle?.will!=null) s.battle.will=base.battle.will-loss("wis")-neg;
      if (base.ac!=null) s.ac=base.ac+size+acDex;
      if (s.masterLink?.kind==="mount") {
        if (band==="over") s.speed=0;
        else if (base.speed!==undefined) s.speed=base.speed===null?null:carrierSpeed(base.speed,band);
      }
      if (base.initiative!=null) s.initiative=base.initiative+dex-neg;
      finishDefense(actor);
      if (s.damage && s.battle && s.magic)
        prepareProfile(actor,body,s.magic.bow && !scheme?.strengthDamage?0:flat(beforeStr+str)-flat(beforeStr));
      return;
    }
    const companion = pet && animalStats(pet,body,s,levelPenalty(actor),boosts);
    const hero = s.build && character(actor,body);
    if (companion && !hero) {
      const enc=followerLoad(actor,body,animalStats(pet!,body,s).score.str);
      if (enc) {
        const {category}=enc;
        const delta=Math.min(0,loadEffects(category).cap-mod(companion.score.dex));
        companion.values.ac+=delta;
        companion.values.touch+=delta;
        companion.values.speed=carrierSpeed(companion.values.speed,category);
      }
    }
    const values = hero?.values ?? (companion && {...companion.values,...s.rulings?.values});
    if (!values) return;
    const maximum=companion && pet?companionHP(pet.rank,s.rulings,companion.values.hp):values.hp;
    s.hp.max = Math.max(1,maximum-drain);
    s.ac = values.ac;
    s.speed = values.speed;
    s.initiative = values.initiative;
    Object.assign(s.defenses,{touch:values.touch,flat:values.flat,flatTouch:values.flatTouch,maneuver:values.cmd});
    Object.assign(s.attack,{base:scheme && !hero?s.attack.base+body.current.attack-body.original.attack-levelPenalty(actor)+
      (scheme.ability==="dex" || s.magic.bow?dex:str):values.attack,cmb:values.cmb});
    Object.assign(s.battle,{fort:values.fort,ref:values.ref,will:values.will,threatens:true,
      strikes:hero?.strikes ?? companion?.strikes ?? 1,
      reflexes:hero?.reflexes ?? false,opportunities:1+(hero?.reflexes ? Math.max(0,hero.mods.dex) : 0)});
    finishDefense(actor,hero??undefined,companion?.score.dex);
    if (hero) {
      Object.assign(s.magic,{armor:hero.enc.armor,shield:hero.enc.shield});
      s.spellSlots = spellbooks(actor,hero,raw?.spellSlots??s.spellSlots);
      const pools = derivedPools(actor,(raw??s).extensions.pools,hero);
      s.extensions = {...s.extensions,pools};
    }
    if (companion && !scheme) {
      Object.assign(s.damage,companion.damage);
      s.magic.natural = true;
    }
    const before=hero?.originalStrength??companion?.originalStrength??0;
    const change=hero && scheme?.strengthDamage?flat(hero.mods.str):
      s.magic.bow || form && scheme?.id.startsWith("naturalAttack")?0:
      hero?flat(hero.mods.str)-flat(before):scheme?flat(before+str)-flat(before):0;
    prepareProfile(actor,body,change);
  }
}

function provenance() {
  return {
    fxPreset:new foundry.data.fields.ObjectField({required:false,nullable:true,initial:null}),
    sourceBook:new foundry.data.fields.ObjectField({required:false,nullable:true,initial:null}),
    sourcePack:new foundry.data.fields.StringField({required:false,initial:""}),
    sourcePage:new foundry.data.fields.StringField({required:false,initial:""})
  };
}
export class GearData extends foundry.abstract.TypeDataModel {
  static override defineSchema() {
    return {
      ...provenance(),
      details:optional(),
      identified:new foundry.data.fields.BooleanField({initial:true}),
      unidentifiedName:new foundry.data.fields.StringField({required:false,initial:""}),
      identifyDC:optionalScore(),
      seal:new foundry.data.fields.StringField({required:false,initial:""}),
      contentId:new foundry.data.fields.StringField({required:false,initial:""}),
      summary:new foundry.data.fields.StringField({required:false,initial:""}),
      quantity: bounded(1,0,1000000),house:house(),
      technique:new foundry.data.fields.ObjectField({required:true,nullable:true,initial:null}),
      price:bounded(0,0,100000000000),
      reserved:new foundry.data.fields.StringField({required:true,initial:""}),
      product:new foundry.data.fields.ObjectField({required:true,nullable:true,initial:null}),
      weight:new NumberField({required:true,nullable:false,integer:false,initial:0,min:0,max:1000000}),
      kind:new foundry.data.fields.StringField({required:true,initial:"gear"}),
      carried:new foundry.data.fields.BooleanField({initial:true}),
      equipped:new foundry.data.fields.BooleanField({initial:false}),
      restrictive:new foundry.data.fields.BooleanField({initial:false}),
      heavy:new foundry.data.fields.BooleanField({initial:false}),
      defense:bounded(0,0,99),dexCap:bounded(-1,-1,99),penalty:bounded(0,0,99)
    };
  }

}

export class SpellData extends foundry.abstract.TypeDataModel {
  static override defineSchema() {
    const { StringField } = foundry.data.fields;
    return {
      ...provenance(),
      details:optional(),
      contentId: new StringField({ required: true, initial: "" }),house:house(),
      enabled:new foundry.data.fields.BooleanField({initial:true}),
      featureKind:new StringField({required:true,initial:""}),
      sizeChange:new foundry.data.fields.ObjectField({required:true,nullable:true,initial:null}),
      technique:new foundry.data.fields.ObjectField({required:true,nullable:true,initial:null}),
      summary: new StringField({ required: true, initial: "" })
    };
  }

}

export class SpecialtyData extends SpellData {
  static override defineSchema() {
    return {...super.defineSchema(),rank:bounded(0,0,20),
      branch:new foundry.data.fields.StringField({required:true,initial:""})};
  }

}

export class ClassData extends SpecialtyData {
  static override defineSchema() {
    const path=()=>new foundry.data.fields.StringField({required:true,initial:""});
    return {...super.defineSchema(),path:path(),secondPath:path()};
  }
}
