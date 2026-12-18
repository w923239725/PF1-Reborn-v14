import { z } from "zod";

const integer=(min:number,max:number)=>z.int().min(min).max(max);
const token=z.string().regex(/^[A-Za-z0-9_-]{1,128}$/);
const name=z.string().regex(/^[\p{L}\p{M}\p{N} .,'’+()（）/＋_-]{1,128}$/u);
const source=z.string().regex(/^Compendium\.[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+(?:\.Item)?\.[A-Za-z0-9_-]{1,128}$/).max(400);
const armorKind=z.enum(["armor","shield"]);
const armorCategory=z.enum(["light","medium","heavy"]);
const hold=z.enum(["1h","2h","oh"]);
const weaponKind=z.enum(["light","1h","2h","ranged"]);
const attribute=z.enum(["str","dex","con","int","wis","cha"]);
const multiplier=z.literal([0,.5,1,1.5,2]);
const size=z.enum(["fine","diminutive","tiny","small","medium","large","huge","gargantuan","colossal"]);
const attack=z.enum(["mwak","rwak","twak","msak","rsak","save","heal","other","util","mcman","rcman"]);
const save=z.enum(["none","fort","ref","will"]);
const timing=z.enum(["standard","move","swift","full","attack","free","immediate","round","minute","hour","special"]);
const rangeUnit=z.enum(["ft","melee","reach","touch","personal","spec","close","medium","long"]);
const damageType=z.enum(["bludgeoning","piercing","slashing","physical","precision","acid","cold","electricity",
  "fire","sonic","force","positive","negative","untyped"]);
const part=z.strictObject({count:integer(0,40),faces:integer(2,100),flat:integer(-999,999),sized:z.literal(true).optional(),
  types:z.array(damageType).max(4)}).refine(p=>new Set(p.types).size===p.types.length);
const action=z.strictObject({
  attack:attack.optional(),timing:timing.optional(),attackAbility:attribute.optional(),damageAbility:attribute.optional(),
  damageMultiplier:multiplier.optional(),strengthCap:integer(0,99).optional(),hold:hold.optional(),
  bonus:integer(-999,999).optional(),enhancement:integer(0,5).optional(),bab:integer(0,50).optional(),
  critRange:integer(0,20).optional(),critMult:integer(1,4).optional(),
  range:integer(0,10000).optional(),rangeUnit:rangeUnit.optional(),increments:integer(1,10).optional(),
  save:save.optional(),dc:integer(0,100).optional(),touch:z.literal(true).optional(),sr:z.boolean().optional(),
  iterative:z.boolean().optional(),parts:z.array(part).max(6).optional(),review:z.literal(true).optional()
});
export const legacyItemSchema=z.strictObject({
  canonicalName:name.optional(),baseName:name.optional(),tag:token.optional(),compendiumSource:source.optional(),
  carried:z.boolean().optional(),equipped:z.boolean().optional(),
  armor:z.strictObject({kind:armorKind,category:armorCategory.optional(),base:integer(0,99).optional(),
    total:integer(0,99).optional(),enhancement:integer(0,5).optional(),dexCap:integer(-1,99).optional(),
    acp:integer(0,99).optional(),masterwork:z.boolean().optional()}).optional(),
  weapon:z.strictObject({kind:weaponKind.optional(),hold:hold.optional(),size:size.optional(),
    enhancement:integer(0,5).optional(),masterwork:z.boolean().optional(),proficient:z.boolean().optional(),
    reach:z.literal(true).optional(),trip:z.literal(true).optional(),composite:z.literal(true).optional(),
    material:z.enum(["silver","coldIron","adamantine"]).optional()}).optional(),
  uses:z.strictObject({max:integer(0,999).optional(),remaining:integer(0,999).optional(),daily:z.boolean().optional(),
    unresolvedMax:z.literal(true).optional()}).optional(),
  actions:z.array(action).max(20).optional(),review:z.literal(true).optional()
});
export type LegacyItemData=z.infer<typeof legacyItemSchema>;
type LegacyAction=z.infer<typeof action>;
type Raw=Record<string,unknown>;
const object=(value:unknown):Raw=>value!==null && typeof value==="object" && !Array.isArray(value)?value as Raw:{};
const text=(value:unknown)=>typeof value==="string"?value.trim():"";
const boolean=(value:unknown)=>typeof value==="boolean"?value:undefined;
function read<T>(schema:z.ZodType<T>,value:unknown) {
  const parsed=schema.safeParse(value);
  return parsed.success?parsed.data:undefined;
}
function number(value:unknown,min:number,max:number) {
  const n=typeof value==="string" && /^[+-]?\d{1,8}$/.test(value.trim())?Number(value):value;
  return typeof n==="number" && Number.isSafeInteger(n) && n>=min && n<=max?n:undefined;
}
const present=(v:unknown)=>v!=null && v!=="";
function pairedNumber(first:unknown,second:unknown,min:number,max:number) {
  const a=number(first,min,max),b=number(second,min,max);
  const unresolved=present(first) && a===undefined || present(second) && b===undefined ||
    a!==undefined && b!==undefined && a!==b;
  return {value:unresolved?undefined:present(first)?a:b,unresolved};
}
function hasEntries(v:unknown) {
  return typeof v==="string"?!!v.trim():Array.isArray(v)?v.length>0:Object.keys(object(v)).length>0;
}
function types(input:unknown) {
  const v=Array.isArray(input)?input:text(input).split(/[;,/]/).map(s=>s.trim()).filter(Boolean);
  return v.length<=4?v.map(t=>read(damageType,t==="electric"?"electricity":t)):undefined;
}
function damage(value:unknown) {
  const p=object(value),old=Array.isArray(value)?value:undefined;
  const type=p.type;
  if (present(object(type).custom)) return;
  const list=types(old?.[1]??p.types??object(type).values??type);
  if (!list || list.some(t=>t===undefined)) return;
  const literal=old?.[0]??p.formula,formula=typeof literal==="number"?String(literal):text(literal);
  if (formula.length>100) return;
  const die=/^(\d{1,2})d(\d{1,3})(?:\s*([+-])\s*(\d{1,3}))?$/i.exec(formula);
  // Recognize only PF1's standard weapon dice notation; never evaluate the function.
  const sized=/^sizeRoll\(\s*(\d{1,2})\s*,\s*(\d{1,3})\s*,\s*@size\s*\)$/.exec(formula);
  const match=die??sized;
  const flat=match?Number((match[3]??"")+(match[4]??"0")):number(formula,-999,999);
  return read(part,{count:match?Number(match[1]):0,faces:match?Number(match[2]):2,flat,
    sized:sized?true:undefined,types:[...new Set(list)]});
}
function readAction(a:Raw,composite:boolean):LegacyAction|undefined {
  const ability=object(a.ability),saveData=object(a.save),range=object(a.range),attacks=object(a.extraAttacks);
  const damageData=object(a.damage),input=damageData.parts;
  const parts=Array.isArray(input)?input.slice(0,6).map(damage):[];
  const enh=a.enh && typeof a.enh==="object" && !Array.isArray(a.enh) &&
    (Object.hasOwn(a.enh,"value") || !Object.keys(a.enh).length)?object(a.enh).value:a.enh;
  const bonus=number(a.attackBonus,-999,999);
  const critRange=pairedNumber(ability.critRange,a.critRange,0,20);
  const critMult=pairedNumber(ability.critMult,a.critMult,1,4);
  const distance=pairedNumber(a.range===range?range.value:a.range,a["range.value"],0,10000);
  const dc=number(saveData.dc,0,100),strengthCap=number(ability.max,0,99);
  const activation=object(a.activation).type,actionTiming=read(timing,activation);
  const enhancement=number(enh,0,5),bab=number(a.bab,0,50);
  const units=read(rangeUnit,range.units),increments=number(range.maxIncrements,1,10);
  const held=read(hold,a.held==="normal"?"1h":a.held);
  const iterative=attacks.type==="standard"?true:attacks.type==="none"?false:undefined;
  const lost=(raw:unknown,value:unknown)=>present(raw) && value===undefined;
  const duration=object(a.duration).units;
  const standardComposite=composite && /^\(lt\(@abilities\.str\.mod,\s*@action\.ability\.max\)\s*\*\s*-2\)\[Required Strength\]$/
    .test(text(a.attackBonus));
  const review=([a.script,a.scriptCalls,a.command,a.macro,a.conditionals,a.formula,
    a.effect,a.area,object(a.measureTemplate).type,object(a.target).value,
    damageData.critParts,damageData.nonCritParts,attacks.manual,attacks.formula].some(hasEntries) ||
    (present(input) && (!Array.isArray(input) || input.length>6 || parts.some(p=>!p))) ||
    (present(a.attackBonus) && bonus===undefined && !standardComposite) ||
    (present(duration) && duration!=="inst") ||
    critRange.unresolved || critMult.unresolved || distance.unresolved ||
    lost(saveData.dc,dc) || lost(ability.max,strengthCap) || lost(activation,actionTiming) ||
    lost(enh,enhancement) || lost(a.bab,bab) ||
    (range.units!=="none" && lost(range.units,units)) || lost(range.maxIncrements,increments) ||
    lost(a.held,held) || lost(attacks.type,iterative) ||
    (present(a.critConfirmBonus) && number(a.critConfirmBonus,-999,999)!==0) ||
    boolean(a.splash)===true || boolean(a.nonlethal)===true || boolean(saveData.harmless)===true ||
    (present(ability.damageMult) && read(multiplier,ability.damageMult)===undefined) ||
    (present(ability.attack) && ability.attack!=="_default" && !read(attribute,ability.attack)) ||
    (present(ability.damage) && ability.damage!=="_default" && !read(attribute,ability.damage))) || undefined;
  const sr=object(a.sr).value??a.sr;
  const knownAttack=read(attack,a.actionType);
  const result:LegacyAction={
    attack:knownAttack,timing:actionTiming,
    attackAbility:read(attribute,ability.attack),damageAbility:read(attribute,ability.damage),
    damageMultiplier:read(multiplier,ability.damageMult),
    strengthCap,hold:held,
    bonus,enhancement,bab,
    critRange:critRange.value,critMult:critMult.value,
    range:distance.value,rangeUnit:units,increments,
    save:read(save,saveData.type),dc,touch:a.touch===true?true:undefined,sr:boolean(sr),
    iterative,
    parts:parts.some(Boolean)?parts.filter((p):p is NonNullable<typeof p>=>!!p):undefined,
    review:review || (present(a.actionType) && !knownAttack) || (present(saveData.type) && !read(save,saveData.type)) || undefined
  };
  return Object.values(result).some(v=>v!==undefined)?result:undefined;
}

export function legacyItem(raw:Raw,s:Raw,notes:string[]):LegacyItemData|undefined {
  const type=raw.type;
  const identity=object(s.identification);
  if (!["weapon","equipment","attack","feat","buff","consumable","loot","gear","tool"].some(k=>k===type) ||
      s.identified===false || raw.identified===false || object(s.identified).value===false || identity.identified===false ||
      s.unidentified===true || ["unidentified","misidentified"].some(k=>k===identity.status)) return;
  const sArmor=object(s.armor),props=object(s.properties),uses=object(s.uses);
  const armorLabel=text(s.equipmentSubtype??s.equipmentSubType??s.subType);
  const category=read(armorCategory,armorLabel.replace(/Armor$/,""));
  const guard=s.slot==="shield" || s.equipmentType==="shield" || s.subType==="shield" || /shield$/i.test(armorLabel);
  const suit=s.slot==="armor" || s.equipmentType==="armor" || s.subType==="armor" || category!==undefined;
  const kind=guard?"shield":suit?"armor":undefined;
  const composite=Array.isArray(s.tags) && s.tags.slice(0,64).includes("Composite") || /^composite\b/i.test(text(raw.name));
  const input=Array.isArray(s.actions)?s.actions:present(s.actionType)?[s]:[];
  const actions=input.slice(0,20).map(a=>readAction(object(a),composite))
    .filter((a):a is LegacyAction=>!!a);
  const unsafe=hasEntries(raw.effects) || [s.script,s.scriptCalls,s.macro,s.command,s.conditionals,s.changes].some(hasEntries);
  if (unsafe || input.length>20 || actions.some(a=>a.review))
    notes.push("旧物品动作含表达式、脚本或非白名单效果；仅提取明确参数，剩余效果须 GM 手裁。");
  const material=object(object(s.material).base).value;
  const weaponSize=text(s.size);
  const sizes:Readonly<Record<string,z.infer<typeof size>>>={fine:"fine",dim:"diminutive",tiny:"tiny",sm:"small",
    med:"medium",lg:"large",huge:"huge",grg:"gargantuan",col:"colossal"};
  const hasMax=present(uses.max),hasFormula=present(uses.maxFormula);
  const {value:max,unresolved:unresolvedMax}=pairedNumber(uses.max,uses.maxFormula,0,999);
  const remaining=number(uses.value,0,999);
  if (unresolvedMax) notes.push("旧次数上限无法核实或两处记录不一致，未按职业公式补足，请 GM 核对。");
  const parsed=legacyItemSchema.safeParse({
    canonicalName:read(name,text(s.identifiedName).normalize("NFKC"))??read(name,text(raw.name).normalize("NFKC")),
    baseName:Array.isArray(s.baseTypes)?read(name,text(s.baseTypes[0])):undefined,
    tag:read(token,s.tag),
    compendiumSource:read(source,object(raw._stats).compendiumSource)??read(source,object(object(raw.flags).core).sourceId),
    carried:boolean(s.carried),equipped:boolean(s.equipped),
    armor:kind&&{kind,category,base:number(sArmor.value,0,99),total:number(sArmor.total,0,99),
      enhancement:number(sArmor.enh??s.enh,0,5),dexCap:number(sArmor.dex,-1,99),
      acp:number(sArmor.acp,0,99)??(number(sArmor.acp,-99,-1)===undefined?undefined:-Number(sArmor.acp)),
      masterwork:boolean(s.masterwork)},
    weapon:type==="weapon"?{
      kind:read(weaponKind,s.weaponSubtype??s.weaponSubType),hold:read(hold,s.held==="normal"?"1h":s.held),
      size:read(size,weaponSize)??(Object.hasOwn(sizes,weaponSize)?sizes[weaponSize]:undefined),
      enhancement:number(s.enh,0,5),masterwork:boolean(s.masterwork),proficient:boolean(s.proficient),
      reach:props.rch===true?true:undefined,trip:props.trp===true?true:undefined,composite:composite?true:undefined,
      material:material==="silver" || material==="alchemicalSilver"?"silver":material==="coldIron"?"coldIron":
        material==="adamantine"?"adamantine":undefined
    }:undefined,
    uses:hasMax || hasFormula || remaining!==undefined || present(uses.per)?
      {max,remaining,daily:present(uses.per)?uses.per==="day":undefined,...(unresolvedMax && {unresolvedMax})}:undefined,
    actions:actions.length?actions:undefined,review:unsafe || input.length>20 || undefined
  });
  if (!parsed.success) {
    notes.push("旧物品参数无效，未转换；须 GM 手裁。");
    return;
  }
  return Object.values(parsed.data).some(v=>v!==undefined)?parsed.data:undefined;
}
