import type { Data, LegacyActor, Snapshot } from "../contract";
import { energyTypes } from "../../rules/mitigation";
import { actorExtras, readNonlethal } from "../pf1-actor";
import { legacyItem } from "../legacy-items";
import { dict, int, list, number, object, string, type Raw } from "./primitives";
export { dict, int, list, number, object, string, type Raw } from "./primitives";

export const title=(v:unknown)=>string(v).slice(0,256)||"—";
export const system=(doc:Raw)=>dict(doc.system??doc.data);
const total=(v:unknown)=>int(object(v)?v.total??v.value:v);
const bounded=(v:unknown,max=10000)=>int(total(v),0,max);

export function unidentifiedShell(row:Data,sourceSystem:string,doc:Raw,live?:Raw) {
  const flags=dict(doc.flags),pile=dict(flags["item-piles"]);
  const sources=[doc,system(doc),live,dict(flags[sourceSystem]),dict(flags.loot),pile,dict(pile.data),dict(pile.item)];
  if (!sources.some(source=>{
    const data=dict(source),identity=dict(data.identification);
    const status=string(identity.status).toLowerCase();
    return data.identified===false || dict(data.identified).value===false || identity.identified===false ||
      data.unidentified===true || status==="unidentified" || status==="misidentified";
  })) return false;
  row.name="未鉴定物品";
  row.subtype=undefined;
  row.unidentified=true;
  row.notes.push("未鉴定物品：只保留通用外壳，待 GM 核对；不进入库存、分配或交易");
  if (sourceSystem==="pf1") row.item={count:null,weight:null,equipped:false,book:"",level:null,prepared:null,remaining:null};
  else row.foreignItem=true;
  return true;
}

export function spellResistanceSource(s:Raw) {
  return dict(s.attributes).sr??s.sr??dict(s.battle).sr??dict(s.traits).sr??dict(s.defenses).sr;
}

export function spellResistance(raw:unknown) {
  const entry=dict(raw),formula=string(entry.formula),literal=int(formula,0,100);
  const prepared=int(entry.total,0,100);
  // Old saves may carry a default total of zero even when they have an SR formula.
  const value=formula?(prepared && prepared>0?prepared:literal):prepared??int(entry.value??raw,0,100);
  return {value,disagrees:literal!==null && prepared!==null && prepared>0 && literal!==prepared};
}

// Token overrides are data, not a second document constructor. Never merge arbitrary paths into Foundry.
function merge(base:Raw,patch:Raw,depth=0):Raw {
  if (depth>32) throw new Error("Token override nesting limit");
  const result={...base};
  for (const [key,value] of Object.entries(patch)) {
    if (["__proto__","constructor","prototype"].includes(key)) throw new Error("Invalid override key");
    if (key.startsWith("-=")) delete result[key.slice(2)];
    else result[key]=object(value)?merge(dict(result[key]),value,depth+1):value;
  }
  return result;
}
function clearSkillTotals(target:Raw,patch:Raw) {
  for (const [id,raw] of Object.entries(patch)) {
    const fields=dict(raw),skill=dict(target[id]);
    if (["rank","ranks","cs","ability","total","mod"].some(k=>Object.hasOwn(fields,k))) {
      if (!Object.hasOwn(fields,"mod")) delete skill.mod;
      if (!Object.hasOwn(fields,"total")) delete skill.total;
    }
    for (const key of ["subSkills","subskills"]) if (object(fields[key]))
      clearSkillTotals(dict(skill[key]),fields[key]);
  }
}
export function tokenActor(base:Raw,delta:Raw,notes:string[]) {
  const items=new Map(list(base.items).map(i=>[i._id,i]));
  for (const item of list(delta.items)) {
    if (item._deleted===true || item._tombstone===true || item._t==="d") items.delete(item._id);
    else items.set(item._id,merge(items.get(item._id)??{},item));
  }
  if (list(delta.items).length || list(delta.effects).length) notes.push("独立物品与效果差异仅供核对，未改动原型或启用旧效果");
  const override=system(delta),merged=merge(system(base),override);
  clearSkillTotals(dict(merged.skills),dict(override.skills));
  // A token changing a stored score does not inherit the prototype's prepared total.
  for (const group of ["abilities","attributes"]) {
    const patch=dict(override[group]);
    for (const key of group==="abilities"?["str","dex","con","int","wis","cha"]:["bab","cmb","hd"]) {
      const value=dict(patch[key]);
      if (Object.hasOwn(value,"value") && !Object.hasOwn(value,"total")) delete dict(dict(merged[group])[key]).total;
    }
  }
  // A prepared SR total is not evidence for a new formula/value in a token.
  for (const [s,d] of [[merged,override],...["attributes","battle","traits","defenses"].map(k=>[dict(merged[k]),dict(override[k])])]) {
    const sr=dict(d.sr);
    if ((Object.hasOwn(sr,"formula") || Object.hasOwn(sr,"value")) && !Object.hasOwn(sr,"total")) {
      delete dict(s.sr).total;
      if (Object.hasOwn(sr,"value") && !Object.hasOwn(sr,"formula")) delete dict(s.sr).formula;
    }
  }
  return {...base,system:merged,items:[...items.values()]};
}

function damage(v:unknown) {
  const d=dict(v);
  const match=/^(\d+)d(\d+)([+-]\d+)?$/i.exec(string(d.formula??v).replace(/\s/g,""));
  const count=int(d.count??match?.[1],1,10),faces=int(d.faces??match?.[2],2,100);
  const flat=int(d.flat??(match?Number(match[3]??0):null),-10000,10000);
  return count!==null && faces!==null && flat!==null?{count,faces,flat}:null;
}
function defenses(s:Raw,att:Raw,notes:string[]) {
  const traits=dict(s.traits),reduction=traits.dr??att.dr??s.dr;
  const dr=Object.keys(dict(reduction)).every(k=>["value","total"].includes(k))?bounded(reduction):null;
  const resist=dict(traits.eres??s.energy??att.energyResistance);
  const values=dict(resist.value??resist);
  const immunity=dict(traits.di).value;
  const energy:NonNullable<LegacyActor["offline"]>["energy"]={};
  for (const k of energyTypes) {
    const data=values[k]??(k==="electricity"?values.electric:undefined),entry=dict(data);
    const plain=Object.keys(entry).every(key=>["resistance","immune","vulnerable","value","total"].includes(key));
    const n=plain?bounded(entry.resistance??data):null;
    const immune=plain && entry.immune===true || Array.isArray(immunity) &&
      (immunity.includes(k) || k==="electricity" && immunity.includes("electric"));
    if (n!==null || immune) energy[k]={...(n!==null && {resistance:n}),...(immune && {immune})};
  }
  const sr=spellResistance(spellResistanceSource(s)).value;
  if (dr===null || sr===null || Object.keys(energy).length!==energyTypes.length)
    notes.push("DR / SR / 能量防护不全；条件减免、绕过方式、表达式与缺值需核对");
  return {dr,sr,energy};
}
const health=(s:Raw)=>dict(dict(s.attributes).hp??s.hp);
function currentHP(hp:Raw) {
  const value=int(hp.value);
  return value===0 && !int(hp.max,1) && int(hp.offset)!==null?null:value;
}
export function tokenHealthFields(change:Raw) {
  const hp=health(system(change));
  return (["value","max","temp"] as const).filter(k=>Object.hasOwn(hp,k));
}
export function actorData(doc:Raw,notes:string[],delta?:{base:Raw;change:Raw}):LegacyActor {
  const s=system(doc),att=dict(s.attributes),ac=dict(att.ac??s.ac);
  const inherited=health(delta?system(delta.base):s);
  const override=delta?health(system(delta.change)):{};
  const hp=delta?{...inherited,...override}:inherited;
  const saves=dict(att.savingThrows??att.saves??s.saves),ab=dict(s.abilities),money=dict(s.currency??s.wallet);
  const ability=(key:string)=>total(ab[key]);
  const attributes={str:ability("str"),dex:ability("dex"),con:ability("con"),int:ability("int"),wis:ability("wis"),cha:ability("cha")};
  const coin=(key:string)=>int(money[key],0);
  const pp=coin("pp"),gp=coin("gp"),sp=coin("sp"),cp=coin("cp");
  const items=list(doc.items),classes=items.filter(i=>i.type==="class").map(i=>{
    const data=system(i);
    return {name:title(i.name),level:int(data.level??data.levels),hp:int(data.hp)};
  });
  const slots:Snapshot["slots"]=[];
  for (const [book,value] of Object.entries(dict(dict(att.spells).spellbooks??s.spellbooks))) {
    const b=dict(value);
    for (const [key,raw] of Object.entries(dict(b.spells??b.slots))) {
      const m=/^(?:spell)?(\d)$/.exec(key),row=dict(raw);
      const job=string(b.class),min=int(row.remaining??row.value),max=int(row.max);
      if (m && (job || min || max)) slots.push({book,job,level:Number(m[1]),min,max,cl:total(b.cl)});
    }
  }
  const value=int(hp.value),max=int(hp.max),offset=int(hp.offset),base=int(hp.base);
  // A token's new maximum says nothing about the prototype's stored zero.
  const current=Object.hasOwn(override,"value")?currentHP({...override,max:hp.max}):currentHP(inherited);
  const speed=dict(att.speed).land??att.speed??s.speed;
  const stats:Snapshot={
    hp:current,max:max!==null && max>0?max:null,temp:int(hp.temp,0),nonlethal:delta?
      readNonlethal(system(delta.change))??readNonlethal(system(delta.base)):readNonlethal(s),
    ac:total(ac.normal??att.ac??s.ac),touch:total(ac.touch),flat:total(ac.flatFooted??ac.flat),
    cmd:total(att.cmd??s.cmd),cmb:total(att.cmb??s.cmb),fort:total(saves.fort??saves.fortitude),ref:total(saves.ref??saves.reflex),
    will:total(saves.will),bab:total(att.bab??s.bab),init:total(att.init??att.initiative??s.initiative),
    speed:total(speed)??int(dict(speed).base,0),slots,
    wealth:pp===null||gp===null||sp===null||cp===null?null:int(pp*1000+gp*100+sp*10+cp)
  };
  const attack=total(att.attack??s.attack)??int(dict(s.attack).base);
  const offline={value,max,offset,base,attack,cmb:total(att.cmb??s.cmb),damage:damage(att.damage??s.damage),
    ...defenses(s,att,notes)};
  const missing=Object.entries({...stats,...attributes,attack,damage:offline.damage,cmb:offline.cmb}).filter(([,v])=>v===null).map(([k])=>k);
  if (missing.length) notes.push(`无可靠定值：${missing.join(", ")}。新卡默认值不是旧版总值`);
  if (current===null || stats.max===null) notes.push(`生命待审：存储值 ${value??"?"}，上限 ${max??"?"}，基础 ${base??"?"}，偏移 ${offset??"?"}；不把偏移当生命`);
  if (dict(speed).base!=null && dict(speed).total==null) notes.push("速度仅有基础值，未计装备等修正");
  if (object(att.init) && att.init.total==null) notes.push("先攻仅有存储字段，可能不含敏捷和专长，需核对");
  if (items.some(i=>i.type==="attack")) notes.push("仅转换可核实的攻击参数；物品加值不代表总命中");
  return {attributes,wallet:{pp,gp,sp,cp},stats,classes,offline,...actorExtras(s,notes),
    race:string(items.find(i=>i.type==="race")?.name??dict(s.details).race).slice(0,512)};
}

export function itemData(doc:Raw,notes:string[]):NonNullable<Data["item"]> {
  const s=system(doc),prep=dict(s.preparation);
  const weight=number(dict(s.weight).value??s.weight);
  const legacy=legacyItem(doc,s,notes);
  if (list(s.scriptCalls).length) notes.push("物品脚本已隔离");
  return {...(legacy && {legacy}),count:int(s.quantity,0),weight:weight!==null && weight>=0 && weight<=1000000?weight:null,
    equipped:s.equipped===true,book:string(s.spellbook),level:int(s.level),prepared:int(prep.maxAmount),remaining:int(prep.preparedAmount)};
}
