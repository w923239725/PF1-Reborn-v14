import { coreImportSchema, type CoreImport } from "../core/types";
import { emptyDefense, energyGuard, reduction } from "../defense/model";
import { affliction } from "../depth/rules";
import { energyTypes, type EnergyType } from "../rules/mitigation";
import { afflictionLabel } from "../sbc/afflictions";
import { parseCoreText } from "../sbc/core";
import { dict, int, number, object, spellResistance, spellResistanceSource, string, system, type Raw } from "./offline/fields";

type Defense = NonNullable<CoreImport["defenseArray"]>;
type DefensePart="dr"|"energy"|EnergyType;
const drKey=(row:Defense["dr"][number])=>`${row.requires.length>1?row.match:""}:${[...row.requires].sort().join(",")}`;
type Changed = "defenseArray"|"sr"|"negativeLevels"|"afflictions";
const keys=["defenseArray","sr","negativeLevels","afflictions"] as const;
const hazardFields=coreImportSchema.shape.hazard.unwrap().shape;
const unbox=(v:unknown)=>object(v) && Object.hasOwn(v,"value")?v.value:v;
const energyType=(v:unknown)=>energyTypes.find(k=>k===v || k==="electricity" && v==="electric");
const same=(a:unknown,b:unknown)=>JSON.stringify(a)===JSON.stringify(b);
const typeOf=(v:unknown)=>string(v).toLowerCase();
const srDisagreement="SR 公式字面值与总值不一致；保留总值，需 GM 核对";
const activeHeading=new RegExp(`^${afflictionLabel}\\s*:`,"i");

function actorKind(doc:Raw,s:Raw,notes:string[]):CoreImport["kind"] {
  const flag=dict(dict(doc.flags)["item-piles"]),pile=dict(flag.data);
  const type=typeOf(doc.type),venue=typeOf(s.venue);
  const declared=typeOf(pile.type??flag.type);
  const shop=(v:string)=>["merchant","shop","vendor","auctioneer"].includes(v);
  if (shop(declared) || shop(type) || shop(venue)) {
    notes.push("检测到商店；仅保留参考，不作为战利品容器、不恢复价格或交易设置");
    return;
  }
  const enabled=pile.enabled??flag.enabled;
  if ((enabled===undefined || enabled===true) && ["pile","container","vault"].includes(declared)) return "loot";
  if (type==="trap" || type==="hazard") return "hazard";
  if (type==="loot" || type==="container" || venue==="loot") return "loot";
}

export const isSpecialActor=(doc:Raw)=>!!actorKind(doc,system(doc),[]);

function hazard(s:Raw,notes:string[]):CoreImport["hazard"] {
  const source=dict(s.hazard??s.trap??s);
  const damage=dict(source.damage),save=dict(source.save);
  const dice=/^(\d+)d(\d+)(?:\+(\d+))?$/i.exec(string(damage.formula).replace(/\s/g,""));
  const mapped:Raw={...source,cr:unbox(source.cr??dict(s.details).cr),
    perception:dict(source.perception).dc??source.perception,disable:dict(source.disable).dc??source.disable,
    save:save.type??source.save,dc:source.dc??save.dc,half:source.half??save.half,
    attack:dict(source.attack).bonus??source.attack,touch:source.touch??dict(source.attack).touch,
    damage:damage.type??source.damage,count:source.count??damage.count??dice?.[1],
    faces:source.faces??damage.faces??dice?.[2],flat:source.flat??damage.flat??(dice?dice[3]??0:undefined)};
  const result:Raw={};
  for (const [key,field] of Object.entries(hazardFields)) {
    const raw=mapped[key];
    if (raw===undefined) continue;
    const parsed=field.safeParse(raw===null?null:typeof raw==="string"?number(raw)??raw:raw);
    if (parsed.success) result[key]=parsed.data;
    else notes.push("部分陷阱字段缺少可靠定值，需 GM 核对");
  }
  notes.push("陷阱/危害仅按禁用、手动触发导入；不恢复区域、脚本或自动行为");
  return result as CoreImport["hazard"];
}

function extract(s:Raw,pf1:boolean,notes:string[]) {
  const core:CoreImport={};
  const uncertain=new Set<Changed>();
  const issue=(field:Changed,message:string)=>{
    uncertain.add(field);
    if (!notes.includes(message)) notes.push(message);
  };
  const unresolved=new Set<DefensePart>();
  const defenseIssue=(part?:DefensePart)=>{
    if (part) unresolved.add(part);
    else unresolved.add("dr").add("energy");
    issue("defenseArray","部分 DR / 能量防护无法可靠转换；条件、非能量类型或异系统弱点需核对");
  };
  const defenseConflict=()=>{
    const message="DR / 能量抗性数值冲突；保留较低的明确值，需 GM 核对";
    if (!notes.includes(message)) notes.push(message);
  };
  const afflictionIssue=()=>issue("afflictions","部分毒病未确认当前已患或缺少可靠定值；未启用旧阶段、计时、脚本或不完整条目");
  const att=dict(s.attributes),traits=dict(s.traits),survival=dict(s.survival),defenses=dict(s.defenses);
  const dr:Defense["dr"]=[],energy=new Map<Defense["energy"][number]["type"],Defense["energy"][number]>();
  const afflictions:NonNullable<CoreImport["afflictions"]>=[];
  const conflictingAfflictions=new Set<string>();
  let hasDefense=false,hasAfflictions=false;
  function addDR(row:Defense["dr"][number]) {
    hasDefense=true;
    if (!row.amount) return;
    const prior=dr.findIndex(d=>drKey(d)===drKey(row));
    if (prior>=0) {
      if (dr[prior].amount!==row.amount) {
        defenseConflict();
        if (row.amount<dr[prior].amount) dr[prior]=row;
      }
      return;
    }
    if (dr.length===16) defenseIssue("dr");
    else dr.push(row);
  }
  function addEnergy(value:Defense["energy"][number]) {
    hasDefense=true;
    const prior=energy.get(value.type);
    if (prior) {
      const {resistance}=value;
      if (prior.resistance && resistance && prior.resistance!==resistance) defenseConflict();
      energy.set(value.type,{type:value.type,
        resistance:prior.resistance && resistance?Math.min(prior.resistance,resistance):prior.resistance||resistance,
        immune:prior.immune||value.immune,vulnerable:prior.vulnerable||value.vulnerable});
    }
    else if (value.resistance || value.immune || value.vulnerable) energy.set(value.type,value);
  }
  function addAffliction(value:unknown,kind?:"poison"|"disease") {
    const row=dict(value);
    // Project the definition only. Old scheduling, IDs and cure progress are not trusted.
    if (kind && row.kind!==undefined && row.kind!==kind) {afflictionIssue();return;}
    const parsed=affliction.safeParse({kind:row.kind??kind,name:row.name,onset:row.onset,unit:row.unit,
      interval:row.interval,save:row.save,dc:row.dc,cures:row.cures,target:row.target,amount:row.amount});
    if (!parsed.success) {afflictionIssue();return;}
    hasAfflictions=true;
    const id=`${parsed.data.kind}:${parsed.data.name.toLowerCase()}`;
    if (conflictingAfflictions.has(id)) return;
    const prior=afflictions.findIndex(a=>`${a.kind}:${a.name.toLowerCase()}`===id);
    if (prior>=0) {
      if (!same(afflictions[prior],parsed.data)) {
        afflictionIssue();
        conflictingAfflictions.add(id);
        afflictions.splice(prior,1);
      }
      return;
    }
    if (afflictions.length===32) afflictionIssue();
    else afflictions.push(parsed.data);
  }
  function text(value:unknown,label:string,category:"defenseArray"|"afflictions"|"sr") {
    const raw=string(value);
    if (!raw) return;
    if (raw.length>8192 || /[<>]/.test(raw)) {
      if (category==="defenseArray") defenseIssue(label==="DR"?"dr":"energy");
      else if (category==="afflictions") afflictionIssue();
      else issue("sr","SR 缺少可靠定值，未恢复公式");
      return;
    }
    const prefixes:Record<string,RegExp>={DR:/^(?:DR\b|Damage Reduction\b|伤害减免|伤害削减|减伤)/i,
      SR:/^(?:SR\b|Spell Resistance\b|法术抗力|法术抗性)/i,
      Resist:/^(?:Resist(?:ance[s]?)?\b|(?:能量)?(?:抗性|抗力))/i,
      Immune:/^(?:Immun(?:e|ities|ity)\b|免疫)/i,
      Vulnerable:/^(?:Vulnerab(?:le|ility|ilities)\b|易伤|弱点)/i};
    const input=category!=="afflictions" && label && !prefixes[label]?.test(raw)?`${label} ${raw}`:raw;
    const parsed=parseCoreText(input);
    if (category==="defenseArray") {
      if (parsed.core.defenseArray) {
        parsed.core.defenseArray.dr.forEach(addDR);
        parsed.core.defenseArray.energy.forEach(addEnergy);
      }
      if (!parsed.core.defenseArray || parsed.notes.length) defenseIssue(label==="DR"?"dr":"energy");
    } else if (category==="afflictions") {
      parsed.core.afflictions?.forEach(a=>addAffliction(a,label==="poison" || label==="disease"?label:undefined));
      if (!parsed.core.afflictions?.length || parsed.notes.length) afflictionIssue();
    } else if (parsed.core.sr!==undefined && !parsed.notes.length) {
      core.sr=parsed.core.sr;
    } else issue("sr","SR 缺少可靠定值，未恢复公式");
  }

  const native=s.defenseArray;
  const array=coreImportSchema.shape.defenseArray.safeParse(object(native)?{...emptyDefense,...native,dr:[],energy:[]}:native);
  if (native!==undefined && !array.success) defenseIssue();
  const normalized=array.success?array.data:undefined;
  if (normalized && object(native)) {
    hasDefense=true;
    for (const part of ["dr","energy"] as const) {
      const rows=native[part];
      if (rows===undefined) continue;
      if (!Array.isArray(rows) || rows.length>16) {defenseIssue(part);continue;}
      for (const row of rows) {
        if (part==="dr") {
          const parsed=reduction.safeParse(row);
          if (parsed.success) addDR(parsed.data);
          else defenseIssue("dr");
        } else {
          const parsed=energyGuard.safeParse(row);
          if (parsed.success) addEnergy(parsed.data);
          else defenseIssue(energyType(typeOf(dict(row).type))??"energy");
        }
      }
    }
  }

  function reductionEntry(value:unknown) {
    const entry=dict(value);
    if (Object.keys(entry).some(k=>!["amount","value","total","requires","match","bypass"].includes(k))) {
      defenseIssue("dr");return;
    }
    const flat=int(entry.amount??entry.total??entry.value??value,0,10000);
    const bypass=entry.bypass;
    if (typeof value==="string" && flat===null) text(value,"DR","defenseArray");
    else if (flat!==null && (entry.requires!==undefined || bypass!==undefined || entry.match!==undefined)) {
      const parsed=reduction.safeParse({amount:flat,requires:entry.requires,match:entry.match});
      if (parsed.success && bypass===undefined) addDR(parsed.data);
      else if (typeof bypass==="string" && entry.requires===undefined && entry.match===undefined)
        text(`${flat}/${bypass}`,"DR","defenseArray");
      else defenseIssue("dr");
    } else if (flat!==null) addDR({amount:flat,requires:[],match:"all"});
    else defenseIssue("dr");
  }
  for (const rawDR of [traits.dr,att.dr,s.dr,traits.damageReduction,s.damageReduction,defenses.dr]) {
    if (rawDR==null) continue;
    const {custom,...fields}=dict(rawDR);
    if (string(custom)) {
      if (pf1) text(custom,"DR","defenseArray");
      else defenseIssue("dr");
    }
    const value=fields.value;
    const entries=fields.entries??(Array.isArray(value) || typeof value==="string" && int(value)===null
      ?value:object(rawDR)?fields:rawDR);
    if (object(entries) && !Object.keys(entries).length) continue;
    if (!pf1) {
      const rows=Array.isArray(entries)?entries:[entries];
      if (!rows.length) hasDefense=true;
      for (const entry of rows) {
        const parsed=reduction.safeParse(entry);
        if (parsed.success) addDR(parsed.data);
        else defenseIssue("dr");
      }
    } else if (Array.isArray(entries)) {hasDefense=true;entries.forEach(reductionEntry);}
    else if (entries==="") hasDefense=true;
    else reductionEntry(entries);
  }
  function energyEntry(type:unknown,value:unknown,facet:"resistance"|"immune"|"vulnerable") {
    const k=energyType(typeOf(type)),entry=dict(value);
    if (Object.entries(entry).some(([key,v])=>!["type","value","resistance","immune","vulnerable"].includes(key) &&
        v!=null && v!==false && v!=="" && !(Array.isArray(v) && !v.length))) {defenseIssue(k??"energy");return;}
    const payload=entry[facet]??entry.value??value;
    const amount=facet==="resistance"?int(payload,0,10000):0;
    const on=facet==="resistance"?false:payload===true || payload===undefined;
    const parsed=energyGuard.safeParse({type:k,resistance:amount,
      immune:facet==="immune"?on:entry.immune??false,vulnerable:facet==="vulnerable"?on:entry.vulnerable??false});
    if (parsed.success && (facet==="resistance" || payload===undefined || typeof payload==="boolean")) addEnergy(parsed.data);
    else defenseIssue(k??"energy");
  }
  function energies(raw:unknown,facet:"resistance"|"immune"|"vulnerable",label:string) {
    if (raw==null) return;
    const v=unbox(raw),custom=dict(raw).custom;
    if (typeof v==="string") {
      if (!v.trim()) hasDefense=true;
      else if (facet!=="resistance" && energyType(typeOf(v))) energyEntry(v,true,facet);
      else text(v,label,"defenseArray");
    } else if (Array.isArray(v) || v instanceof Set) {
      hasDefense=true;
      for (const item of v) {
        if (typeof item==="string" && facet==="resistance" && !energyType(typeOf(item))) text(item,label,"defenseArray");
        else if (typeof item==="string") energyEntry(item,facet==="resistance"?null:true,facet);
        else if (object(item)) energyEntry(item.type,facet==="resistance"?item:{...item,[facet]:item[facet]??item.value??true},facet);
        else defenseIssue("energy");
      }
    } else if (object(v)) {
      hasDefense=true;
      for (const [k,value] of Object.entries(v)) {
        if (k==="custom") continue;
        if (facet==="resistance" && object(value) && value.resistance===undefined && value.value===undefined &&
            (typeof value.immune==="boolean" || typeof value.vulnerable==="boolean"))
          energyEntry(k,{...value,resistance:0},facet);
        else energyEntry(k,value,facet);
      }
    } else defenseIssue("energy");
    if (custom) text(custom,label,"defenseArray");
  }
  for (const raw of [traits.eres,s.energy,att.energyResistance,s.resistances,att.resistances,traits.energyResistance,defenses.resistances])
    energies(raw,"resistance","Resist");
  for (const raw of [traits.di,s.immunities,att.immunities,defenses.immunities])
    energies(raw,"immune","Immune");
  const vulnerabilities=[traits.dv,s.vulnerabilities,att.vulnerabilities,defenses.vulnerabilities];
  if (pf1) {
    for (const raw of vulnerabilities) energies(raw,"vulnerable","Vulnerable");
  } else if (vulnerabilities.some(v=>v!==undefined) || s.weaknesses!==undefined || att.weaknesses!==undefined)
    defenseIssue("energy"); // A PF2e flat weakness, for example, is not a PF1 ×1.5 vulnerability.

  const rawSR=spellResistanceSource(s);
  const blankSR=rawSR==null || typeof rawSR==="string" && !rawSR.trim() ||
    object(rawSR) && (rawSR.formula==null || typeof rawSR.formula==="string" && !rawSR.formula.trim()) && rawSR.value==null &&
      (rawSR.total==null || int(rawSR.total)===0) && Object.keys(rawSR).every(k=>["formula","total","value"].includes(k));
  if (!blankSR) {
    const {value,disagrees}=spellResistance(rawSR);
    if (value!==null) core.sr=value;
    else if (typeof rawSR==="string") text(rawSR,"SR","sr");
    else issue("sr","SR 缺少可靠定值，未恢复公式");
    if (disagrees) notes.push(srDisagreement);
  }
  if (pf1) {
    const textualSR=new Set<number>();
    for (const summary of new Set([traits.defenses,att.defenses,s.defenses].map(string).filter(Boolean))) {
      if (summary.length>8192 || /[<>]/.test(summary)) {defenseIssue();continue;}
      const parsed=parseCoreText(summary);
      parsed.core.defenseArray?.dr.forEach(addDR);
      parsed.core.defenseArray?.energy.forEach(addEnergy);
      if (parsed.notes.length) defenseIssue();
      if (parsed.core.sr!==undefined) textualSR.add(parsed.core.sr);
    }
    if (blankSR && textualSR.size===1) core.sr=[...textualSR][0];
    else if (textualSR.size>1 || [...textualSR].some(n=>n!==core.sr))
      notes.push("SR 结构字段与防御文本定值冲突，保留可靠结构值，需 GM 核对");
  }
  if (hasDefense) core.defenseArray={...emptyDefense,...normalized,dr,energy:energyTypes.flatMap(k=>energy.get(k)??[])};

  const levelSource=s.negativeLevels??att.negativeLevels??att.energyDrain??s.energyDrain;
  if (levelSource!==undefined) {
    const row=dict(levelSource),temp=int(unbox(row.temp??row.temporary),0,999),permanent=int(unbox(row.permanent),0,999);
    if (temp!==null && permanent!==null) core.negativeLevels={temp,permanent};
    else if (pf1 && !object(levelSource) && int(levelSource,0,999)===0) core.negativeLevels={temp:0,permanent:0};
    else {
      const source=string(unbox(levelSource));
      const parsed=source && source.length<=1500 && !/[<>]/.test(source)
        ?parseCoreText(/^(?:negative levels?|负向?等级)|^(?:\d+\s*)?(?:permanent|temporary|临时|永久)/i.test(source)
          ?source:`Negative levels: ${source}`):undefined;
      if (parsed?.core.negativeLevels && !parsed.notes.length) core.negativeLevels=parsed.core.negativeLevels;
      else issue("negativeLevels","负向等级的临时/永久分项不明，未从总量猜测");
    }
  }

  function conditions(raw:unknown,kind:"poison"|"disease"|undefined,confirmed:boolean,inherited=false) {
    if (raw==null) return;
    const flags=dict(raw),state=typeOf(flags.status);
    if (flags.active===false || flags.current===false || /^(?:inactive|cured|resolved)$/.test(state)) {
      if (confirmed) hasAfflictions=true;
      return;
    }
    const active=inherited || flags.active===true || flags.current===true || /^(?:active|current|afflicted)$/.test(state);
    if (state && !active) {afflictionIssue();return;}
    const v=unbox(raw);
    if (Array.isArray(v)) {
      if (!v.length && confirmed) hasAfflictions=true;
      v.forEach(item=>conditions(item,kind,confirmed,active));
    } else if (typeof v==="string") {
      const source=v.trim();
      if (!source) {
        if (confirmed) hasAfflictions=true;
        return;
      }
      const value=(confirmed || active) && kind && !activeHeading.test(source) && !/[\r\n]/.test(source)
        ?`Active ${kind}: ${source}`:source;
      text(value,kind??"","afflictions");
    } else if (confirmed || active) addAffliction(v,kind);
    else afflictionIssue();
  }
  conditions(s.afflictions??survival.afflictions??att.afflictions,undefined,true);
  conditions(traits.afflictions,undefined,false);
  for (const kind of ["poison","disease"] as const) {
    conditions(s[kind],kind,true);
    conditions(att[kind],kind,false);
    conditions(traits[kind],kind,false);
  }
  if (hasAfflictions) core.afflictions=afflictions;
  if (afflictions.some(a=>a.unit==="round")) notes.push("按轮毒病不绑定旧战斗；需 GM 按新战斗重新登记");
  return {core,uncertain,unresolved};
}

export function actorCore(doc:Raw,sourceSystem:string,notes:string[]):CoreImport|undefined {
  const s=system(doc),kind=actorKind(doc,s,notes);
  if (kind==="hazard") return {kind,hazard:hazard(s,notes)};
  if (kind==="loot") {
    if (sourceSystem!=="pf1" && (s.currency!==undefined || s.wallet!==undefined))
      notes.push("异系统货币无法可靠换算，战利品钱包留空供 GM 核对");
    return {kind};
  }
  const {core}=extract(s,sourceSystem==="pf1",notes);
  return Object.keys(core).length?core:undefined;
}

// ActorDelta replaces arrays wholesale. Keep the prototype's unresolved parts,
// without discarding an independent, verified change in another defense.
function tokenDefenses(old:Defense,next:Defense,unresolved:Set<DefensePart>):Defense {
  let dr=next.dr;
  if (unresolved.has("dr")) {
    const known=new Set(dr.map(drKey));
    const prior=old.dr.filter(d=>!known.has(drKey(d)));
    dr=dr.length+prior.length>16?old.dr:[...dr,...prior];
  }
  const energy=energyTypes.flatMap(type=>{
    const value=next.energy.find(e=>e.type===type);
    const prior=old.energy.find(e=>e.type===type);
    if (!prior || !unresolved.has(type) && !unresolved.has("energy")) return value?[value]:[];
    if (!value) return [prior];
    return [{type,resistance:value.resistance||prior.resistance,
      immune:value.immune||prior.immune,vulnerable:value.vulnerable||prior.vulnerable}];
  });
  return {...next,dr,energy};
}

export function tokenCore(base:Raw,merged:Raw,sourceSystem:string,notes:string[]):CoreImport|undefined {
  const pf1=sourceSystem==="pf1";
  if (isSpecialActor(base)) return;
  const beforeNotes:string[]=[],afterNotes:string[]=[];
  const before=extract(system(base),pf1,beforeNotes);
  const after=extract(system(merged),pf1,afterNotes),patch:CoreImport={};
  const changed=<K extends Changed>(key:K)=>{
    if (same(before.core[key],after.core[key])) return;
    if (key==="defenseArray" && after.unresolved.size && after.core.defenseArray) {
      const prior=before.core.defenseArray??emptyDefense;
      const next=tokenDefenses(prior,after.core.defenseArray,after.unresolved);
      if (!same(prior,next)) patch.defenseArray=next;
      notes.push("部分独立防御无法确认，保留相应原型防御并待核对");
    } else if (after.uncertain.has(key) || after.core[key]===undefined) {
      notes.push("部分独立核心差异无法确认，继承原型并待核对");
    } else patch[key]=after.core[key];
  };
  for (const key of keys) changed(key);
  if ([...after.uncertain].some(key=>!before.uncertain.has(key))) notes.push(...afterNotes);
  else for (const note of afterNotes) if (!beforeNotes.includes(note)) notes.push(note);
  if (patch.afflictions?.some(a=>a.unit==="round")) notes.push("按轮毒病不绑定旧战斗；需 GM 按新战斗重新登记");
  return Object.keys(patch).length?patch:undefined;
}
