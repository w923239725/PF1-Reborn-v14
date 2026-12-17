import { z } from "zod";

// Mechanical records are data, not Actor patches. No arbitrary paths, markup or callbacks.
const n=z.int().min(0).max(999),bonus=z.int().min(-100).max(200);
const key=z.string().regex(/^[a-z][a-zA-Z0-9-]{0,55}$/);
const keys=z.array(key).max(32);
const score=z.int().min(1).max(99);
const feet=z.int().min(0).max(300);
const movement=z.strictObject({climb:feet.optional(),swim:feet.optional(),fly:feet.optional(),burrow:feet.optional()});
const tier=z.int().min(1).max(9);
const size=z.enum(["diminutive","tiny","small","medium","large","huge","gargantuan"]);
const energy=z.enum(["acid","cold","electricity","fire","sonic"]);
export const canonical=z.string().regex(/^bestiary-[1-4]--m[a-f0-9]{16}$/);
export const registration=z.strictObject({
  contentId:canonical,coreId:z.string().regex(/^pf1-reborn-creatures-core--m[a-f0-9]{16}$/),
  volumeId:z.string().regex(/^pf1-reborn-bestiary-[1-4]--m[a-f0-9]{16}$/)
});
const damage=z.strictObject({
  dice:z.int().min(0).max(10),faces:z.literal([2,3,4,6,8,10,12]).optional(),flat:bonus,energy:energy.optional()
}).refine(d=>!!d.dice===!!d.faces);
const action=z.strictObject({
  kind:key,natural:z.boolean(),touch:z.boolean(),count:z.int().min(1).max(8),
  hits:z.array(bonus).min(1).max(6),effects:keys,damage:z.array(damage).max(6),
  reach:feet.optional(),enhancement:z.int().min(1).max(5).optional(),
  property:z.enum(["flaming","holy","frost","mwk","disrupting"]).optional(),
  threshold:z.int().min(2).max(20).optional(),multiplier:z.int().min(2).max(4).optional(),
  trip:z.boolean().optional(),ability:z.enum(["str","dex"]).optional()
}).refine(a=>a.natural || (a.trip===undefined && a.ability===undefined),"Only natural attacks may specify trip or ability");
const choice=z.strictObject({contentId:canonical,count:score,chance:z.int().min(1).max(100),
  faces:z.literal([2,3,4,6]).optional(),sameType:z.literal(true).optional()});
const sla=z.strictObject({
  ref:key,cl:score,frequency:z.enum(["at-will","hour","day","week","month","constant"]),uses:score.optional(),
  dc:score.optional(),limit:key.optional(),level:tier.optional(),quickened:z.literal(true).optional(),
  choices:z.array(choice).min(1).max(10).optional()
});
const dr=z.strictObject({amount:n,requires:z.array(z.enum(["good","evil","silver","magic","coldIron","slashing","bludgeoning","piercing","adamantine"])).max(8),match:z.enum(["all","any"])});
const resistance=z.strictObject({type:energy,resistance:n,immune:z.boolean(),vulnerable:z.boolean()});
export const roles=["summonMonster","summonNaturesAlly","beastShape","elementalBody","plantShape","formOfTheDragon","companion","familiar"] as const;
export const statblock=z.strictObject({
  contentId:canonical,name:z.string().min(1).max(60).regex(/^[A-Za-z][A-Za-z '-]*(?:\([A-Za-z '-]+\))?$/),
  sourceBook:z.strictObject({id:z.string().regex(/^bestiary-[1-4]$/),en:z.string().regex(/^Bestiary [1-4]$/),cn:z.string().regex(/^怪物图鉴 [1-4]$/)}),
  creatureType:z.enum(["animal","plant","outsider","magical beast","humanoid","vermin","fey","dragon"]),
  category:z.enum(["animal","plant","outsider","magical-beast","giant","elemental","vermin","fey","dragon"]),
  subtypes:keys,size,space:z.number().positive().max(30),reach:feet,cr:z.number().positive().max(30),
  hd:z.int().min(1).max(30),hitDie:z.literal([6,8,10,12]),hp:n.min(1),ac:score,touch:score,flat:score,flatTouch:score,initiative:bonus,
  saves:z.strictObject({fort:bonus,ref:bonus,will:bonus,vsPoison:bonus.optional(),resistanceVsEvil:bonus.optional()}),
  abilities:z.strictObject({str:score.nullable(),dex:score,con:score,int:score.nullable(),wis:score,cha:score}),
  bab:n.max(50),cmb:bonus,cmd:n,deflectionVsEvil:bonus.optional(),
  maneuvers:z.strictObject({tripDefense:n.optional(),grapple:bonus.optional(),attachedGrapple:bonus.optional(),tripImmune:z.literal(true).optional()}),
  speed:z.strictObject({land:feet.optional(),...movement.shape,
    armoredLand:feet.optional(),armoredSwim:feet.optional(),jet:feet.optional(),maneuverability:z.enum(["perfect","good","average","poor","clumsy"]).optional()}),
  speeds:movement.optional(),
  senses:z.array(z.strictObject({type:key,feet:feet.optional()})).max(8),
  defenseArray:z.strictObject({dr:z.array(dr).max(12),energy:z.array(resistance).max(10),conceal:z.literal([0,20,50]),trueSight:z.boolean(),seeInvisible:z.boolean()}),
  immunities:keys,sr:score.nullable(),criticalImmune:z.boolean().optional(),
  attacks:z.array(z.strictObject({mode:z.enum(["melee","ranged"]),actions:z.array(action).min(1).max(6)})).max(4),
  skills:z.array(z.strictObject({ref:key,bonus,condition:key.optional(),conditionalBonus:bonus.optional()})).max(40),
  feats:z.array(z.strictObject({ref:key,focus:key.optional()})).max(32),
  spellLike:z.array(sla).max(40),special:keys,capabilities:z.record(z.enum(roles),z.boolean())
});
const summon=z.strictObject({contentId:canonical,level:tier,option:score,subtypes:keys,
  variant:z.enum(["worker","soldier","drone","air","dust","earth","fire","ice","magma","ooze","salt","steam","water","irresistible-dance+sleep-arrows"]).optional(),
  requiresVariant:z.boolean().optional()});
const form=z.strictObject({contentId:canonical,formOnly:z.literal(true),size,level:tier.max(4)});
const pet=z.strictObject({contentId:canonical,tier:z.enum(["base","unusual","improved"]),progression:z.literal(true)});
export const uses=z.strictObject({
  summonMonster:z.array(summon.extend({alignmentTemplate:z.literal(true).optional()})),
  summonNaturesAlly:z.array(summon),beastShape:z.array(form),
  elementalBody:z.array(form.extend({element:z.enum(["air","earth","fire","water"])})),
  plantShape:z.array(form),formOfTheDragon:z.array(form.extend({color:z.enum(["black","blue","green","red","white","brass","bronze","copper","gold","silver"])})),
  companion:z.array(pet),familiar:z.array(pet)
});
export const mappings=uses.extend({registration:z.array(registration)});
export type RecordData=z.infer<typeof statblock>;
export type Uses=z.infer<typeof uses>;
export const coreTemplate=z.strictObject({version:z.literal(1),record:statblock,registration,uses})
  .refine(t=>t.registration.contentId===t.record.contentId &&
    t.registration.coreId===`pf1-reborn-creatures-core--${t.record.contentId.split("--")[1]}` &&
    t.registration.volumeId===`pf1-reborn-${t.record.contentId}` &&
    roles.every(k=>t.uses[k].length<=10 && !!t.uses[k].length===t.record.capabilities[k] &&
      t.uses[k].every(r=>r.contentId===t.record.contentId)));
export type CoreTemplate=z.infer<typeof coreTemplate>;

// Apply type rules to play data without changing the canonical record or its digest.
export function typeRules(base:RecordData):RecordData {
  if (base.category==="plant" && base.special.includes("plant-traits"))
    return {...base,special:base.special.filter(s=>s!=="plant-traits"),
      immunities:[...new Set([...base.immunities,"plant-traits"])]};
  if (base.subtypes.includes("fire") && !base.defenseArray.energy.some(v=>v.type==="cold"))
    return {...base,defenseArray:{...base.defenseArray,energy:[...base.defenseArray.energy,
      {type:"cold",vulnerable:true,immune:false,resistance:0}]}};
  return base;
}
