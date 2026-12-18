import { sha256 } from "@noble/hashes/sha2.js";
import { bytesToHex } from "@noble/hashes/utils.js";
import type { LegacyActor, Row } from "./contract";
import { legacyItemSchema, type LegacyItemData } from "./legacy-items";
import { attackScheme, strengthDamage, type Scheme } from "../rules/loadout";
import { itemType, technique, type Technique } from "../rules/technique";
import { resizeDice, sizes } from "../rules/size";

type Mode="fixed"|"build";
type Result={type:"gear"|"feat"|"buff";system:Record<string,unknown>};
type Action=NonNullable<LegacyItemData["actions"]>[number];
type Key=Exclude<Scheme["ability"],"manual">;
type Draft=Pick<Technique,"template"> & Partial<Technique>;
const normalize=(s:string)=>s.normalize("NFKC").toLowerCase().trim().replace(/[\s_-]+/g," ");
const slug=(s:string)=>normalize(s).replace(/ /g,"-");
const bounded=(n:unknown,min:number,max:number):n is number=>typeof n==="number" && Number.isSafeInteger(n) && n>=min && n<=max;
const mod=(a:LegacyActor|undefined,key:Key)=>{
  const score=a?.attributes[key];
  return bounded(score,0,100)?Math.floor((score-10)/2):undefined;
};
const review=(row:Row,notes:string[],message:string)=>notes.push(`${row.name.slice(0,120)}：${message}`);
const legacy=(row:Row)=>{
  if (row.kind!=="Item" || row.unidentified || row.foreignItem) return;
  const parsed=legacyItemSchema.safeParse(row.item?.legacy);
  return parsed.success?parsed.data:undefined;
};

function packId(reference:string|undefined,pack:string) {
  const parts=reference?.split(".");
  if (parts?.[0]==="Compendium" && parts[1]==="pf1" && parts[2]===pack &&
      (parts.length===4 || parts.length===5 && parts[3]==="Item")) return parts.at(-1);
}
const magicFamilies=[
  ["ring-of-protection","防护戒指",[1,2,3,4,5],"iCuo14damYkdjuD5 0AIz2Gk74uaiLQIh w1SJ6hJYFwN8Pept C8PhETwQQHuDKUkm KgDc9RWXqD5kjKvV"],
  ["amulet-of-natural-armor","(?:天生防御|天生护甲|自然护甲)护符",[1,2,3,4,5],"9Uxwqax0pLPyT2j7 5F06HJzeAlqTOot1 dSU0Qz05SN6KRBEK RCfZR9SG7jgJXfRl 9KkspSc1gaif4kzP"],
  ["cloak-of-resistance","抗力披风",[1,2,3,4,5],"MrxwYWWezbJTZLog PIbBQB3Ijy20VkcZ 2rDdqODASJmbq7WP sXdgwJBAyNAGaYZy wU8UByas24WFXOMn"],
  ["belt-of-giant-strength","(?:巨力|巨人力量)腰带",[2,4,6],"eIxzoEGDNZXWgnKk ddolY7D1xWkCT3q9 fgf3caghH3ca4edJ"],
  ["belt-of-incredible-dexterity","(?:惊人敏捷|惊异敏捷|超凡敏捷|极限敏捷)腰带",[2,4,6],"PC3K6eeXRdUwJxLA 6JNWUofyniDkjhjk zn5a55rPoW9DSJOc"],
  ["belt-of-mighty-constitution","(?:强健体质|强壮体质|强大体质)腰带",[2,4,6],"5ZivT8vBANjQLueE SSgdlwKyAPjYQ8ak T42Wv6W7rnwfobSt"],
  ["belt-of-physical-perfection","(?:完美肉体|完美体魄|肉体完善)腰带",[2,4,6],"gTcqkPOYxuBehsPW MvIylLVVvfr3kcW2 ZeDy7NvpSS77XYpa"],
  ["headband-of-vast-intelligence","(?:非凡智力|高等智力|浩瀚智力|无匹智力)头带",[2,4,6],"lrKImXw2wiv8DCD1 FIMH8jUpVdQXyMBj WWej7rMLpLLCHtJv"],
  ["headband-of-inspired-wisdom","(?:启迪感知|感知启迪|启迪智慧|启发感知)头带",[2,4,6],"lIPJinb2J7sEB0Ng d8dNMmffPaYxrxMM mZMk47yWUob6w0j1"],
  ["headband-of-alluring-charisma","(?:诱人魅力|迷人魅力)头带",[2,4,6],"sv1iKPTOpaiZMOWk Xovy8oxmRxth4EVY 3jgVeXbVIQdRutRM"],
  ["headband-of-mental-superiority","(?:精神超凡|精神优越|超凡心灵)头带",[2,4,6],"crea6OdTB5SvkjjL RTqAMP4th4qhWIQu wYR4nVNl60tQjfHn"]
] as const;
function magicId(data:LegacyItemData,row:Row) {
  const id=packId(data.compendiumSource,"items")??packId(row.uuid,"items");
  const names=[data.canonicalName,row.name].map(s=>normalize(s??"").replace(/\(\s*(\+?\d)\s*\)$/,"$1"));
  const byName=new Set<string>();
  let byId:string|undefined;
  for (const [family,zh,ranks,ids] of magicFamilies) {
    const english=family.replaceAll("-"," ");
    const re=new RegExp(`^(?:(?:${english}|${zh})\\s*\\+?\\s*(\\d)|\\+\\s*(\\d)\\s*(?:${english}|${zh}))$`);
    for (const n of names) {
      const m=re.exec(n);
      if (!m) continue;
      const fromName=Number(m[1]??m[2]);
      if (!ranks.some(k=>k===fromName)) return;
      byName.add(`magic-${family}-${fromName}`);
    }
    const fromId=ranks[ids.split(" ").indexOf(id??"")];
    if (fromId) byId=`magic-${family}-${fromId}`;
  }
  if (byId) byName.add(byId);
  if (byName.size===1) return byName.values().next().value;
}

const itemState=(row:Row,data:LegacyItemData)=>{
  const count=row.item?.count,weight=row.item?.weight;
  return {quantity:bounded(count,0,1000000)?count:0,
    weight:typeof weight==="number" && Number.isFinite(weight) && weight>=0 && weight<=1000000?weight:0,
    carried:data.carried!==false,
    equipped:data.equipped??(row.item?.equipped===true)};
};
function gear(row:Row,data:LegacyItemData,mode:Mode,notes:string[]):Result {
  const inventory=itemState(row,data);
  const worn=inventory.carried && inventory.equipped && inventory.quantity>0;
  if (row.item?.count==null || row.item?.weight==null) review(row,notes,"数量或重量不明，须核对库存。");
  if (data.weapon) return {type:"gear",system:{...inventory,kind:"weapon",equipped:worn}};
  if (data.armor) {
    const a=data.armor;
    const combined=a.base!==undefined?a.base+(a.enhancement??0):a.total;
    const known=bounded(combined,0,99);
    const conflict=a.total!==undefined && a.total!==combined;
    if (!known || conflict || a.kind==="armor" && !a.category)
      review(row,notes,"护甲基础值、增强或分类不完整/不一致，须 GM 核对。");
    if (a.enhancement)
      review(row,notes,"防护值已含旧护甲增强；临时同类增强的叠加与特殊材质须手裁。");
    if (worn && mode==="fixed") review(row,notes,"库存保留防护值，固定卡使用原防御总值，不再装备叠加。");
    return {type:"gear",system:{...inventory,kind:a.kind,equipped:worn && mode==="build" && known && !conflict,
      defense:known?combined:0,dexCap:a.dexCap??-1,penalty:Math.max(0,(a.acp??0)-Number(a.masterwork===true || (a.enhancement??0)>0)),
      restrictive:a.kind==="armor" && (a.category==="medium" || a.category==="heavy"),heavy:a.kind==="armor" && a.category==="heavy"}};
  }
  const contentId=magicId(data,row);
  if (contentId && worn && mode==="fixed") review(row,notes,"固定卡沿用原总值，此常驻装备不再装备叠加。");
  if (!contentId && worn) review(row,notes,"未确认穿戴装备的效果，未启用；须 GM 手裁。");
  if (contentId?.startsWith("magic-headband-of-")) review(row,notes,"头带关联技能与佩戴时间须 GM 核对。");
  return {type:"gear",system:{...inventory,kind:"gear",...(contentId && {contentId}),
    equipped:!!contentId && worn && mode==="build"}};
}

const featureTemplates=[
  ["bomb","7gHiZBNHjwefbBLI","bomb",["bomb","alchemist bomb","炼金炸弹","炸弹"]],
  ["channel","kXXz1lO4i7CibHJ9 tHObxrPeyhimmz9V","channelEnergy channelPositiveEnergy channelNegativeEnergy",
    ["channel energy","channel positive energy","channel negative energy","引导能量","引导正能量","引导负能量"]],
  ["rage","WSqWT9ZIshtC5vlV","rage",["rage","barbarian rage","狂暴"]],
  ["performance","ZfCUTi1MiLgR4T7I h56K6HEBOItImPPL","bardicPerformance inspireCourage",
    ["bardic performance","inspire courage","吟游表演","吟游演艺","激发勇气","鼓舞勇气"]],
  ["smite","2TsDfK0SKC8IGVx4","smiteEvil",["smite evil","制裁邪恶","破邪斩"]],
  ["lay","WhE4j0Jc82npdMCP","layOnHands",["lay on hands","圣疗","圣疗术"]],
  ["flurry","JKJoHy5NveXGaZqv","flurryOfBlows",["flurry of blows","疾风连击"]],
  ["schoolAcid","biOw5dSbJGsGVFwN","acidDartWiz",["acid dart (wiz)","acid dart (wizard)","酸液飞镖（法师）","酸镖（法师）"]],
  ["domainAcid","L5jrgNDA43dMH1wm","acidDart",["acid dart","酸液飞镖","酸镖"]],
  ["force","OZ1vgybloYDVfWff","forceMissile",["force missile","力场飞弹","力场导弹"]],
  ["fist","x48O0CAEs10yL68R","telekineticFist",["telekinetic fist","念动力拳","心灵遥控拳"]],
  ["elemental","zcFwzE3jAqNKY9Xn","elementalRay",["elemental ray","元素射线"]]
] as const;
type Feature=typeof featureTemplates[number][0];
function feature(row:Row,data:LegacyItemData):Feature|undefined {
  const id=packId(data.compendiumSource,"class-abilities")??packId(row.uuid,"class-abilities");
  const tag=data.tag?.toLowerCase().replace(/^classfeat[_-]/,"");
  const keys=[data.canonicalName,row.name].map(s=>normalize(s??""));
  for (const [key,ids,tags] of featureTemplates)
    if (ids.split(" ").includes(id??"") || tags.toLowerCase().split(" ").includes(tag??"")) return key;
  for (const [key,,,names] of featureTemplates)
    if (names.some(n=>keys.includes(normalize(n)))) return key;
}
function rank(owner:LegacyActor|undefined,names:string[]) {
  const matches=owner?.classes.filter(c=>names.includes(normalize(c.name)));
  if (matches?.length!==1) return;
  const n=matches[0].level;
  return bounded(n,1,20)?n:undefined;
}
function uses(data:LegacyItemData,maximum?:number) {
  const u=data.uses,max=u?.max??maximum;
  return !u?.unresolvedMax && u?.daily!==false && bounded(max,1,999) && u?.remaining===max?max:undefined;
}
function baseAttack(owner:LegacyActor|undefined,key:Key,adjustment=0) {
  const bab=owner?.stats.bab,m=mod(owner,key);
  return bounded(bab,0,50) && m!==undefined?bab+m+adjustment:undefined;
}
function featureDraft(key:Feature,row:Row,data:LegacyItemData,owner:LegacyActor|undefined,notes:string[]):Draft {
  switch (key) {
    case "rage":return {template:"buff",manual:"启动/结束狂暴、剩余轮数、类型及疲乏由狂暴资源与 GM 裁定；不重复赋予常驻加值。"};
    case "performance":return {template:"buff",manual:"按吟游表演资源选择曲目并核对启动动作、维持、范围及目标；未自动施加光环。"};
    case "channel": {
      const level=rank(owner,["cleric","牧师"]),cha=mod(owner,"cha");
      const dc=level!==undefined && cha!==undefined?10+Math.floor(level/2)+cha:undefined;
      const cleric=level && dc!==undefined?`牧师标准值 ${Math.ceil(level/2)}d6／DC ${dc}；`:"";
      return {template:"special",save:"will",check:"half",dc,
        manual:`${cleric}核对能力来源、正/负能量、伤害或治疗模式、目标资格、30 尺范围与剩余次数；伤害模式才进行意志减半。`};
    }
    case "smite":return {template:"special",action:"swift",
      manual:"在原生目标标记选「制裁邪恶」；核对目标阵营、资源、首击伤害及结束条件。"};
    case "lay":return {template:"special",
      manual:"使用圣疗职业资源；核对等级、剩余次数、自疗迅捷/他疗标准、慈悲及对不死生物的效果。"};
    case "flurry":return {template:"special",action:"full",
      manual:"核对职业版本、武器资格、疾风连击 BAB 与额外攻击；选择持用武器方案后按 GM 确认的序列结算。"};
    case "bomb": {
      const level=rank(owner,["alchemist","炼金术士","炼金师"]),int=mod(owner,"int");
      const bonus=baseAttack(owner,"dex",data.actions?.[0]?.bonus);
      const limit=uses(data,level!==undefined && int!==undefined?level+int:undefined);
      const variant=data.actions?.some(a=>a.parts?.some(p=>p.types.some(t=>t!=="fire")));
      if (level && int!==undefined && bonus!==undefined && limit!==undefined && !variant) {
        review(row,notes,"只自动结算标准火焰炸弹的直接命中；射程增量、溅射、重击、发现、特殊调整及资源关联须 GM 核对。");
        return {template:"special",attack:"rangedTouch",bonus,uses:limit,parts:[{type:"fire",count:Math.ceil(level/2),faces:6,flat:int}]};
      }
      return {template:"special",attack:"rangedTouch",manual:"标准火焰炸弹：核对炼金等级、智力、攻击、次数及炸弹种类；溅射由 GM 手裁。"};
    }
    default: {
      const a=data.actions?.[0];
      const domain=key==="domainAcid";
      const jobs=domain?["cleric","牧师","druid","德鲁伊","inquisitor","审判者"]:
        key==="elemental"?["sorcerer","术士"]:["wizard","法师"];
      const level=rank(owner,jobs),ability=domain?"wis":key==="elemental"?"cha":"int",modifier=mod(owner,ability);
      const bonus=key==="force"?0:baseAttack(owner,"dex",a?.bonus);
      const limit=uses(data,modifier===undefined?undefined:3+modifier);
      const element=a?.parts?.[0]?.types[0];
      const energy=element==="acid" || element==="cold" || element==="electricity" || element==="fire"?element:undefined;
      const type=key==="force"?"force":key==="fist"?"physical":key==="elemental"?energy:"acid";
      if (level && bonus!==undefined && limit!==undefined && type && key!=="fist") {
        review(row,notes,"命中与伤害按旧卡等级/属性快照；距离、重击、共享次数及后续等级变化须 GM 核对。");
        if (key==="force") review(row,notes,"护盾术阻挡及强效塑能的特殊抗法检定须手裁。");
        const flat=Math.floor(level/2);
        return {template:"sla",attack:key==="force"?"none":"rangedTouch",bonus,uses:limit,cl:level,sr:key!=="schoolAcid",
          parts:[{type,count:1,faces:key==="force"?4:6,flat:key==="force"?Math.max(1,flat):flat}]};
      }
      return {template:"sla",attack:key==="force"?"none":"rangedTouch",
        manual:"核对学派/领域/血脉、等级、能量或伤害类型、抗性、射程和剩余次数后手裁。"};
    }
  }
}

function fallback(data:LegacyItemData,owner:LegacyActor|undefined,template:Technique["template"]):Draft|undefined {
  const [a]=data.actions??[];
  if (!a) return data.review?{template,manual:"旧效果未启用；请 GM 手裁。"}:undefined;
  const attack=a.attack==="mwak" || a.attack==="msak"?a.touch?"touch":"normal":
    a.attack==="rwak" || a.attack==="twak" || a.attack==="rsak"?a.touch?"rangedTouch":"normal":"none";
  const bonus=attack==="none"?a.bonus:baseAttack(owner,a.attackAbility??
    (a.attack==="mwak" || a.attack==="msak"?"str":"dex"),a.bonus);
  const timing=a.timing;
  const action=timing==="move" || timing==="swift" || timing==="full"?timing:"standard";
  const parts:Technique["parts"]=[];
  for (const p of a.parts??[]) {
    const [type]=p.types;
    if (p.types.length!==1 || !type || type==="precision" || type==="positive" || type==="negative") continue;
    parts.push({type:physical(type)?"physical":type,
      count:p.count,faces:p.faces,flat:p.flat});
  }
  const limit=uses(data);
  const save=a.save??"none";
  const draft:Draft={template,action,attack,bonus,save,dc:a.dc,parts};
  // The generic action does not establish save outcomes, targeting, area, healing or resource semantics.
  if (data.review || a.review || data.actions!.length!==1 || !parts.length || parts.length!==a.parts?.length ||
      save!=="none" || a.dc!==undefined || a.damageAbility || a.damageMultiplier!==undefined || a.sr ||
      !["mwak","msak"].some(k=>k===a.attack) || attack!=="touch" || bonus===undefined ||
      a.parts?.some(p=>p.sized) ||
      a.enhancement!==undefined || a.bab!==undefined || a.rangeUnit!==undefined ||
      a.critRange!==undefined || a.critMult!==undefined || a.iterative!==undefined ||
      a.increments!==undefined || a.hold!==undefined || (a.range??0)>0 ||
      (timing && timing!=="attack" && timing!==action) || limit===undefined || template==="buff")
    return {...draft,manual:"只保留可核验数值；旧动作、射程、目标、豁免、效果或用途不能等价结算，须 GM 手裁。"};
  return {...draft,uses:limit};
}

function nativeTechnique(draft:Draft|undefined) {
  if (!draft) return;
  const parsed=technique.safeParse(draft);
  return parsed.success?parsed.data:technique.parse({template:draft.template,manual:"参数超出原生范围，须 GM 手裁。"});
}

export function migratedItem(row:Row,owner:LegacyActor|undefined,mode:Mode,notes:string[]):Result|undefined {
  const data=legacy(row);
  if (!data) return;
  if (["weapon","equipment","consumable","loot","container","tool","gear"].includes(row.subtype??"")) {
    const g=gear(row,data,mode,notes);
    if (!data.weapon && !data.armor && !g.system.contentId) {
      const native=nativeTechnique(fallback(data,owner,"wondrous"));
      if (native) {
        if (native.manual) review(row,notes,native.manual);
        g.system.technique=native;
      }
    }
    return g;
  }
  if (!["feat","buff","attack"].includes(row.subtype??"")) return;
  const key=row.subtype==="attack"?undefined:feature(row,data);
  const native=nativeTechnique(key?featureDraft(key,row,data,owner,notes):fallback(data,owner,row.subtype==="buff"?"buff":"special"));
  if (!native) return;
  if (native.manual) review(row,notes,native.manual);
  return {type:itemType(native.template),system:{contentId:"",technique:native}};
}

const encoder=new TextEncoder();
const profileId=(uuid:string,index:number)=>bytesToHex(sha256(encoder.encode(`${uuid}#${index}`))).slice(0,16);
const physical=(type:unknown):type is Scheme["type"]=>type==="bludgeoning" || type==="piercing" || type==="slashing";
function profile(row:Row,data:LegacyItemData,a:Action,index:number,owner:LegacyActor,mode:Mode):Scheme|undefined {
  const w=data.weapon;
  const [damage,...extra]=a.parts??[];
  if (!w || !damage || !damage.count || !damage.types.length || damage.types.length>2 || !damage.types.every(physical) ||
      !["mwak","rwak","twak"].some(k=>k===a.attack) || a.touch || a.save && a.save!=="none" ||
      a.critRange===0 || a.critMult===1 || a.bab!==undefined && a.bab!==owner.stats.bab ||
      a.damageAbility && a.damageAbility!=="str") return;
  const mainType=damage.types[0];
  if (!physical(mainType)) return;
  const parts:Scheme["parts"]=[];
  for (const p of extra) {
    const [type]=p.types;
    if (p.sized || p.types.length!==1 || !(type==="precision" || type==="acid" || type==="cold" || type==="electricity" ||
        type==="fire" || type==="sonic") || p.flat<0 || p.count<1) return;
    parts.push({type,count:p.count,faces:p.faces,flat:p.flat});
  }
  const ranged=a.attack!=="mwak";
  const hold=a.hold??w.hold??w.kind;
  const style:Scheme["style"]=ranged?"bow":hold==="2h"?"twoHanded":hold==="oh"?"offHand":"main";
  const distance=ranged && (a.rangeUnit==="ft" || a.rangeUnit===undefined)?a.range??0:0;
  if (ranged && !distance) return;
  const reach=!ranged && (w.reach || a.rangeUnit==="reach")?10:5;
  const ability=a.attackAbility??(ranged?"dex":"str");
  const strDamage=a.damageAbility==="str" || !a.damageAbility && !ranged;
  if (strDamage && a.damageMultiplier!==undefined && a.damageMultiplier!==
      (style==="twoHanded"?1.5:style==="offHand"?.5:1)) return;
  const composite=style==="bow" && w.composite===true && strDamage;
  const thrown=a.attack==="twak" && strDamage;
  if (strDamage && ranged && !thrown && !composite || composite && a.strengthCap===undefined ||
      thrown && mode==="build") return;
  const enhancement=a.enhancement??w.enhancement??0;
  const adjustment=(a.bonus??0)+Number(w.masterwork===true && enhancement===0)-(w.proficient===false?4:0);
  const str=mod(owner,"str");
  const fixed=mode==="fixed"?baseAttack(owner,ability,adjustment):undefined;
  if (mode==="fixed" && (fixed===undefined || strDamage && str===undefined)) return;
  const fixedDamage=mode==="fixed" && strDamage?strengthDamage(thrown?"main":style,str!,a.strengthCap):0;
  const fixedPenalty=mode==="fixed" && composite && (str??0)<(a.strengthCap??0)?-2:0;
  let dice={count:damage.count,faces:damage.faces};
  if (damage.sized && w.size) {
    try { dice=resizeDice(dice.count,dice.faces,sizes.indexOf("medium"),sizes.indexOf(w.size)); }
    catch (error) {
      if (!(error instanceof RangeError)) throw error;
      return;
    }
  }
  const draft=attackScheme.safeParse({
    id:profileId(row.uuid,index),name:row.name.trim().slice(0,60),style,
    ability:mode==="fixed" && ability!=="str" && ability!=="dex"?"manual":ability,
    bonus:(fixed??adjustment)+fixedPenalty,...dice,flat:damage.flat+fixedDamage,
    threshold:a.critRange??20,multiplier:a.critMult??2,reach,minimum:reach,range:distance,
    type:mainType,enhancement,tags:w.material?[w.material]:[],parts,
    ...(damage.types.length===2 && {also:damage.types[1]}),weaponSize:w.size,trip:w.trip,
    ...(mode==="build" && strDamage && {strengthDamage:true}),
    ...(composite && {strengthDamage:true,composite:true,compositeCap:a.strengthCap}),
    ...(a.iterative===false && {routine:[0]})
  });
  return draft.success?draft.data:undefined;
}

export function migratedProfiles(rows:Row[],owner:LegacyActor,mode:Mode,notes:string[]):Scheme[] {
  const out:Scheme[]=[],seen=new Set<string>();
  for (const row of rows) {
    const data=legacy(row);
    if (!data?.weapon || row.subtype!=="weapon") continue;
    const s=itemState(row,data);
    if (!s.equipped || !s.carried || !s.quantity) continue;
    let imported=false,omitted=false;
    for (const [i,a] of (data.actions??[]).entries()) {
      const p=profile(row,data,a,i,owner,mode);
      if (!p || out.length===20 || seen.has(p.id)) { omitted=true;continue; }
      seen.add(p.id);out.push(p);imported=true;
      if (a.review || data.review || a.increments && a.increments>1 || a.parts?.[0]?.types.length!==1 || p.style==="offHand")
        omitted=true;
    }
    if (omitted || !imported) review(row,notes,imported?"已建立基础攻击；其余动作、伤害类型、射程增量或特殊修正须 GM 手裁。":
      "未建立攻击方案：缺少可靠的命中、伤害骰或原生可表达的参数，须 GM 手裁。");
  }
  if (out.length) notes.push(mode==="fixed"?"武器按旧 BAB 与属性重组，不另叠加旧攻击总值；体型、熟练、双武器与临时修正须 GM 核对。":
    "武器从新卡 BAB、属性与穿戴重算；体型来源、熟练、双武器与临时修正须 GM 核对。");
  return out;
}
