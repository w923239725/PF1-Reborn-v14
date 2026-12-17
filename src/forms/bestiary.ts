import { creature, icon, type Creature, type Mode } from "./contract";
import { coreTemplate, typeRules, type CoreTemplate, type RecordData } from "./statblock";
import { adjustedVariant, variantFor, type Variant } from "./variants";
import type { Scheme } from "../rules/loadout";

export type FormEntry={record:RecordData;mode:Mode;level:number;variant?:Variant};
// Both summoning lists prohibit further summons, planar travel and costly-component spells.
const unavailable=new Set(["summon","monster-summon","teleport","greater-teleport","teleport-greater","plane-shift",
  "planewalk","ethereal-jaunt","dimension-door","wish","true-seeing","continual-flame","commune","augury"]);
export function summonProfile(entry:FormEntry,augment:boolean):FormEntry {
  const {record,variant}=entry;
  const allowed=(ref:string)=>!unavailable.has(ref) && !ref.startsWith("summon-");
  return {...entry,record:{...record,spellLike:record.spellLike.filter(s=>allowed(s.ref)),special:record.special.filter(allowed)},
    ...(variant && {variant:adjustedVariant(variant,augment)})};
}
const subtypes=["good","evil","lawful","chaotic","earth","fire","water","air"];
const secondary=new Set(["arm","hoof","tail","tail-slap","tentacle","wing"]);
const physical=(name:string)=>["claw","foreclaws","talon","greatsword","greataxe","glaive","scimitar","longsword"].includes(name)?"slashing":
  ["tail","slam","wing","arm","tentacle","hoof","tail-slap","rock","warhammer","flail","greatclub"].includes(name)?"bludgeoning":"piercing";
const label=(key:string)=>key.replaceAll("-"," ");
const shape=(r:RecordData)=>r.reach<r.space && r.size!=="tiny" && r.size!=="diminutive"?"long":"tall";

export function baseCreature(r:RecordData,contentId:string) {
  const a=r.abilities;
  const attacks=r.attacks.filter(g=>g.mode==="melee").slice(0,1).flatMap(g=>g.actions.flatMap(v=>{
    const d=v.damage[0];
    if (!v.natural || !d?.dice || d.energy) return [];
    return [{name:label(v.kind),type:physical(v.kind),count:d.dice,faces:d.faces,number:v.count,
      secondary:secondary.has(v.kind) && g.actions.length>1,...((v.trip??v.effects.includes("trip")) && {trip:true}),
      ...(v.ability && {ability:v.ability})}];
  }));
  const senses=r.senses.map(s=>`${s.type==="low-light-vision"?"low-light vision":label(s.type)}${s.feet?` ${s.feet} ft`:""}`);
  return creature.parse({contentId,name:r.name,cn:r.name,img:icon(r.category),size:r.size,category:r.category,shape:shape(r),
    str:a.str??1,dex:a.dex,con:a.con,hd:r.hd,cr:r.cr,hp:r.hp,bab:r.bab,ac:r.ac,touch:r.touch,flat:r.flat,
    fort:r.saves.fort,ref:r.saves.ref,will:r.saves.will,speed:r.speed.land??0,senses,attacks,
    defenseArray:r.defenseArray,sr:r.sr??0,criticalImmune:r.criticalImmune??false,speeds:r.speeds??{},
    aquatic:r.subtypes.includes("aquatic") && !r.special.includes("amphibious") ||
      (!r.speed.land && !r.speed.fly && !r.speed.burrow && !!r.speed.swim),
    subtypes:r.subtypes.filter(s=>subtypes.includes(s))});
}

export function routes(t:CoreTemplate) {
  const out:{key:string;c:Creature;suffix:string}[]=[];
  const {uses,registration:{coreId}}=t,record=typeRules(t.record);
  for (const mode of ["monster","ally"] as const) {
    for (const use of mode==="monster"?uses.summonMonster:uses.summonNaturesAlly) {
      const v=variantFor(record,use);
      const c:Creature=baseCreature(v.record,coreId);
      c[mode]=use.level;
      c.template=mode==="monster" && "alignmentTemplate" in use && use.alignmentTemplate===true;
      c.subtypes=[...new Set([...c.subtypes,...use.subtypes.filter((s):s is Creature["subtypes"][number]=>subtypes.includes(s))])];
      const suffix=v.variant?.label??(use.variant==="soldier"?"soldier":"");
      c.entry={...v,mode,level:use.level};
      out.push({key:`${mode}:${use.level}:${use.option}:${use.variant?.replace("+","-")??"base"}`,c,suffix});
    }
  }
  for (const [mode,list] of [["beast",uses.beastShape],["elemental",uses.elementalBody],
    ["plant",uses.plantShape],["dragon",uses.formOfTheDragon]] as const) for (const use of list) {
    const c:Creature=baseCreature(record,coreId);
    c.size=use.size;
    c.entry={record,mode,level:use.level};
    out.push({key:`${mode}:${use.level}`,c,suffix:mode==="dragon"?use.size:""});
  }
  return out;
}

export function readTemplate(raw:unknown,contentId:string) {
  const simple=creature.safeParse(raw);
  if (simple.success) return simple.data.contentId===contentId?
    {name:simple.data.name,rows:[{key:"",c:simple.data as Creature,suffix:""}]}:undefined;
  const core=coreTemplate.safeParse(raw);
  if (!core.success || core.data.registration.coreId!==contentId) return;
  return {name:core.data.record.name,rows:routes(core.data)};
}

export function variantSummary(v:Variant) {
  const b=v.breath,h=v.healing,a=v.arrows,p=v.power;
  return [v.label,h && `Fast healing ${h.amount}: ${label(h.condition)}`,
    b && `Breath ${b.cone} ft cone 1d${b.faces} ${b.damage}, Ref ${b.dc} half, every ${b.cooldown} rounds`+
      (b.sickened?`, living: sickened ${b.sickened} rounds on failure`:""),
    p && `${label(p.id)} ${p.uses}/${p.period}: ${p.detail}`,
    v.poison && `Sting: Fort ${v.poison.dc}, 1d${v.poison.faces} STR/round for ${v.poison.rounds} rounds, 1 save ends`,
    a && `Dance: touch, SR, Will 21 partial (1 round instead of 1d4+1); sleep arrows: ${a.pool}/day shared dust, free action, lasts 1 round, hit deals ${a.damage} damage, Will ${a.dc} or sleep ${a.minutes} min`]
    .filter(Boolean).join(" · ");
}

export function recordSummary(r:RecordData,v?:Variant) {
  const movement=Object.entries(r.speed).map(([key,n])=>`${key} ${n}`).join(", ");
  const spells=r.spellLike.map(s=>`${label(s.ref)} CL ${s.cl} ${s.uses?`${s.uses}/`:""}${s.frequency}${s.dc?` DC ${s.dc}`:""}`);
  const manual=r.attacks.flatMap(g=>g.actions.flatMap(a=>{
    const dice=a.damage.map(d=>`${d.dice?`${d.dice}d${d.faces}`:""}${d.flat>=0?"+":""}${d.flat} ${d.energy??""}`).join(" + ");
    return g.mode==="ranged" || a.touch || !a.damage[0]?.dice?
      [`Manual: ${a.count}× ${label(a.kind)} ${g.mode}${a.touch?" touch":""} ${a.hits.join("/")} ${dice} ${a.effects.join(", ")}`.trim()]:[];
  }));
  return [v && variantSummary(v),movement,`Reach ${r.reach} ft`,...manual,...r.special.map(label),...r.immunities.map(k=>`Immune: ${label(k)}`),
    ...r.feats.map(f=>`${f.ref}${f.focus?` (${f.focus})`:""}`),...r.skills.map(s=>`${label(s.ref)} ${s.bonus}`),
    ...spells].filter(Boolean).join(" · ");
}

const mod=(n:number)=>Math.floor((n-10)/2);
export function strengthGain(r:RecordData,feat:"weaponFinesse"|"agileManeuvers") {
  const {str,dex}=r.abilities;
  if (str===null) return 0;
  if (!r.feats.some(f=>f.ref===feat)) return 2;
  return Math.max(mod(str+4),mod(dex))-Math.max(mod(str),mod(dex));
}
const twoHanded=new Set(["longspear","spear","glaive","greatclub","greataxe","greatsword"]);

// Printed totals already include size, feats, enhancement and ability modifiers.
export function printedProfiles(r:RecordData,augment:boolean) {
  const profiles:Scheme[]=[];
  const {str,dex}=r.abilities;
  const attackUp=augment?strengthGain(r,"weaponFinesse"):0;
  const finesseCrossover=augment && str!==null && mod(str)<=mod(dex) && mod(str+4)>mod(dex) &&
    r.feats.some(f=>f.ref==="weaponFinesse");
  for (const [group,g] of r.attacks.entries()) for (const [i,a] of g.actions.entries()) {
    const [d,...extra]=a.damage;
    if (g.mode!=="melee" || a.touch || !d?.dice || !d.faces || d.energy) continue;
    const weak=a.natural && secondary.has(a.kind) && g.actions.length>1;
    const annotated=a.natural && (a.ability==="str" || a.ability==="dex")?a.ability:"manual";
    const ability=annotated==="dex" && finesseCrossover?"str":annotated;
    const boost=augment && str!==null;
    const enhance=a.enhancement??0;
    // A one-handed weapon can be wielded with two hands; use the printed pre-enhancement bonus.
    const both=!a.natural && (twoHanded.has(a.kind) || a.count===1 && str!==null && mod(str)>1 &&
      d.flat-enhance===Math.floor(1.5*mod(str)));
    const factor=weak?0.5:both || a.natural && g.actions.length===1 && a.count===1?1.5:1;
    const damage=(n:number)=>Math.floor(mod(n)*(mod(n)<0?1:factor));
    const routine=Array.from({length:a.count},()=>a.hits.map(n=>n-a.hits[0])).flat();
    profiles.push({id:`creatureHit${group}${String(i).padStart(4,"0")}`,name:label(a.kind),style:a.natural?weak?"secondary":"natural":"main",
      ability,type:physical(a.kind),bonus:a.hits[0]+attackUp-enhance,count:d.dice,faces:d.faces,
      flat:d.flat+(boost?damage(str+4)-damage(str):0)-enhance,threshold:a.threshold??20,multiplier:a.multiplier??2,
      reach:5,minimum:5,range:0,enhancement:enhance,tags:[],group:`routine${group}`,routine,
      parts:extra.flatMap(p=>p.energy && p.dice && p.faces?[{type:p.energy,count:p.dice,faces:p.faces,flat:p.flat}]:[]),
      ...((a.trip??a.effects.includes("trip")) && {trip:true})});
  }
  return profiles;
}
