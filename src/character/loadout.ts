import { liveInput } from "../flow";
import { commitInTurn, ensureSettled } from "../economy/ledger";
import { checkGM } from "../lab/authority";
import { LabError } from "../lab/settlement";
import { turnWrite } from "../lab/turn";
import { fxFields, parseFxFields } from "../qol/fx-panel";
import { attackScheme, attributes, bowPenalty, bypasses, defaultLoadout, loadout, materials, physicalTypes, solePrimary, strengthDamage, styles } from "../rules/loadout";
import type { Loadout, Scheme } from "../rules/loadout";
import { energyTypes } from "../rules/mitigation";
import { labels, sizes } from "../rules/size";
import { button, confirm, esc, input } from "../spells/display";
import { character, cn, designated, guard, stamp } from "./actor";
import { derive, type Build } from "./rules";
import type { Actor } from "./actor";
import { integer, numeric } from "./wizard";
import { canReadLoadout } from "./stature";
import { bindPicker } from "../picker";
import { initAttackAmmo } from "../sheet/attack-ammo";

const text = (zh:string,en:string) => cn()?zh:en;
const manageTitle = () => text("管理攻击方案","Manage attack schemes");
const switchTitle = () => text("切换攻击方案","Switch attack scheme");
const inactive = () => text("停用（无当前方案）","Inactive (no active scheme)");
const saveLabel = () => text("保存","Save");
const partTypes = ["physical","precision",...energyTypes] as const;
const names = {
  main:["主手","Main hand"],twoHanded:["双手","Two-handed"],offHand:["副手","Off hand"],
  bow:["弓","Bow"],natural:["主要天生攻击","Primary natural"],secondary:["次要天生攻击","Secondary natural"],
  str:["力量","Strength"],dex:["敏捷","Dexterity"],con:["体质","Constitution"],int:["智力","Intelligence"],
  wis:["感知","Wisdom"],cha:["魅力","Charisma"],manual:["手填","Manual"],
  bludgeoning:["钝击","Bludgeoning"],piercing:["穿刺","Piercing"],slashing:["挥砍","Slashing"],
  magic:["魔法","Magic"],silver:["银质","Silver"],coldIron:["寒铁","Cold iron"],adamantine:["精金","Adamantine"],
  good:["善良","Good"],evil:["邪恶","Evil"],lawful:["守序","Lawful"],chaotic:["混乱","Chaotic"],
  physical:["物理","Physical"],precision:["精确","Precision"],acid:["强酸","Acid"],cold:["寒冷","Cold"],
  electricity:["电击","Electricity"],fire:["火焰","Fire"],sonic:["音波","Sonic"],none:["无（DR/—）","None (DR/—)"]
} as const;
export const nameOf = (key:keyof typeof names) => {
  const [zh,en] = names[key];
  return text(zh,en);
};
const field = (label:string,control:string) => `<label>${esc(label)}${control}</label>`;
const hint = (label:string) => `<p>${esc(label)}</p>`;
const option = (value:string,label:string,current:string) =>
  `<option value="${esc(value)}"${value===current?" selected":""}>${esc(label)}</option>`;
const select = (name:string,options:string) => `<select name="${name}">${options}</select>`;
const choices = (name:string,values:readonly (keyof typeof names)[],value:string) =>
  select(name,values.map(v=>option(v,nameOf(v),value)).join(""));
const numberField = (name:string,label:string,value:number,min:number,max:number) =>
  field(label,numeric(name,value,min,max));

function read(a:Actor) {
  return loadout.safeParse(a.system.loadout ?? defaultLoadout);
}

function editableActor(a:Actor) {
  return a.isOwner && a.visible!==false && !a.isToken && (!a.token || a.token.actorLink) && game.actors.get(a.id)===a;
}

function begin(a:Actor) {
  if (!editableActor(a)) throw new LabError("Conflict");
  checkGM();
  const expected = stamp(a);
  guard(a,expected);
  const parsed = read(a);
  if (!parsed.success) throw new LabError("Invalid");
  return {expected,prior:parsed.data};
}

async function save(a:Actor,expected:string,draft:unknown,verifySheet?:()=>void,claim?:string) {
  if (a.system.activePolymorph?.mechanics) throw new LabError("Blocked");
  const parsed = loadout.safeParse(draft);
  if (!parsed.success) throw new LabError("Invalid");
  const next = parsed.data;
  const expectedLoadout = JSON.stringify(next);
  await turnWrite(async()=>{
    const verify=()=>{
      verifySheet?.();
      if (!editableActor(a)) throw new LabError("Conflict");
      guard(a,expected);
    };
    verify();
    const current=read(a);
    if (!current.success) throw new LabError("Invalid");
    const bindings=(bag:Loadout)=>JSON.stringify(bag.profiles.flatMap(p=>p.fxPreset?[[p.id,p.fxPreset]]:[]));
    if (bindings(current.data)!==bindings(next)) {
      await ensureSettled();
      verify();
    }
    if (claim) {
      await commitInTurn("routine",claim,()=>({summary:manageTitle(),steps:[],validateStep:verify}));
      verify();
    }
    if (!await a.update({"system.loadout":next}) || !editableActor(a)) throw new LabError("Uncertain");
    checkGM();
    const live = loadout.safeParse(a.system.loadout);
    if (!live.success || JSON.stringify(live.data)!==expectedLoadout) throw new LabError("Uncertain");
  });
}

export function appendAttack(a:Actor,expected:string,scheme:Scheme,verify:()=>void,claim?:string) {
  const prior=loadout.parse(a.system.loadout??defaultLoadout);
  return save(a,expected,{...prior,active:prior.active||scheme.id,profiles:[...prior.profiles,scheme]},verify,claim);
}

function profileInput(title:string,html:string,label=saveLabel()) {
  return liveInput(title,html,label,node=>{
    const select=node.querySelector<HTMLSelectElement>("select[name=profile],select[name=active]");
    if (select) bindPicker(select,undefined,switchTitle());
  });
}

function profiles(bag:Loadout,current:string) {
  return bag.profiles.map(p=>option(p.id,p.id===bag.active ?
    `${p.name} · ${text("当前","Active")}` : p.name,current)).join("");
}

export async function switchLoadout(a:Actor,id?:string,verifySheet?:()=>void):Promise<void> {
  const {expected,prior} = begin(a);
  if (a.system.activePolymorph?.mechanics) {
    const choice=id??(await profileInput(switchTitle(),select("active",profiles(prior,prior.active))))?.active;
    if (!choice) return;
    await turnWrite(async()=>{
      verifySheet?.();
      guard(a,expected);
      if (!prior.profiles.some(p=>p.id===choice) || !await a.update({"flags.pf1-reborn.formAttack":choice}) ||
          a.system.loadout.active!==choice) throw new LabError("Conflict");
    });
    return;
  }
  if (id!==undefined) {
    if (!prior.profiles.some(p=>p.id===id)) throw new LabError("Invalid");
    if (prior.active!==id) await save(a,expected,{...prior,active:id},verifySheet);
    return;
  }
  const choice = await profileInput(switchTitle(),hint(a.name)+field(text("当前攻击方案","Active attack scheme"),
    select("active",option("",inactive(),prior.active)+profiles(prior,prior.active))),saveLabel());
  if (!choice || choice.active===prior.active) return;
  await save(a,expected,{...prior,active:choice.active},verifySheet);
}

const blank:Omit<Scheme,"id"> = {name:"",style:"main",ability:"str",bonus:0,
  count:1,faces:6,flat:0,threshold:20,multiplier:2,reach:5,minimum:5,range:0,
  type:"slashing",enhancement:0,tags:[],parts:[]};

function distance(name:string,label:string,value:number) {
  return field(label,select(name,[5,10].map(n=>option(String(n),String(n),String(value))).join("")));
}

function partFields(parts:Scheme["parts"]) {
  return Array.from({length:6},(_,i)=>{
    const part = parts[i] ?? {type:"physical",count:1,faces:6,flat:0};
    const key = `part${i+1}`;
    return `<fieldset data-loadout-part${i<parts.length?"":" hidden disabled"}>
      <legend>${text("额外伤害","Extra damage")} ${i+1}</legend>
      ${field(text("伤害类别","Damage category"),choices(`${key}Type`,partTypes,part.type))}
      ${numberField(`${key}Count`,text("骰数","Dice"),part.count,1,10)}
      ${numberField(`${key}Faces`,text("骰面","Sides per die"),part.faces,2,100)}
      ${numberField(`${key}Flat`,text("额外固定伤害","Extra flat damage"),part.flat,0,999)}
    </fieldset>`;
  }).join("");
}

function liveFields(node:HTMLElement) {
  const count = node.querySelector<HTMLSelectElement>("[name=partsCount]")!;
  const parts = node.querySelectorAll<HTMLFieldSetElement>("[data-loadout-part]");
  const style = node.querySelector<HTMLSelectElement>("[name=style]")!;
  const range = node.querySelector<HTMLInputElement>("[name=range]")!;
  const reach = node.querySelector<HTMLSelectElement>("[name=reach]")!;
  const minimum = node.querySelector<HTMLSelectElement>("[name=minimum]")!;
  const update = () => {
    parts.forEach((row,i)=>{ row.disabled = row.hidden = i>=Number(count.value); });
    range.min = style.value==="bow" ? "1" : "0";
    minimum.options[1].disabled = reach.value==="5";
    if (reach.value==="5") minimum.value = "5";
  };
  for (const control of [count,style,reach]) control.addEventListener("change",update);
  update();
}

export function manualReview(a:Actor,before:Build,after:Build) {
  if (!canReadLoadout(a) || derive(before).originalStrength===derive(after).originalStrength) return [];
  const bag=loadout.safeParse(a.toObject().system.loadout??defaultLoadout);
  return bag.success?bag.data.profiles.filter(p=>!p.strengthDamage).map(p=>p.name):[];
}

export async function editScheme(actor:Actor,old?:Scheme) {
  const p = old ?? blank;
  const data = await liveInput(text("编辑攻击方案","Edit attack scheme"),`
    ${hint(text(
      "正式角色命中 = 职业 BAB + 所选属性调整值 + 体型调整值 + 命中微调 + 增强。手填角色请选择「手填」，在命中加值栏直接填总基础命中（不含增强）。",
      "Built character attack = class BAB + chosen ability modifier + size modifier + attack adjustment + enhancement. For a manually entered actor, choose Manual and enter the full base to-hit modifier before enhancement."
    ))}
    ${field(text("方案名称","Scheme name"),`<input name="name" required maxlength="60" value="${esc(p.name)}">`)}
    ${field(text("攻击方式","Attack style"),choices("style",styles,p.style))}
    ${field(text("攻击属性（调整值）或手填","Attack ability (modifier) or Manual"),choices("ability",attributes,p.ability))}
    ${numberField("bonus",text("命中微调／手填总基础命中","Attack adjustment / manual base to-hit modifier"),p.bonus,-999,999)}
    ${field(text("基础伤害物理类型","Base physical damage type"),choices("type",physicalTypes,p.type))}
    ${field(text("同时造成的另一物理类型","Additional physical type"),select("also",option("","—",p.also??"")+
      physicalTypes.map(k=>option(k,nameOf(k),p.also??"")).join("")))}
    ${field(text("武器自身基础体型（骰已按此档填写）","Weapon base size (enter its own dice)"),select("weaponSize",
      option("",text("随原体型","Match base wielder"),p.weaponSize??"")+sizes.map((k,i)=>option(k,cn()?labels[i]:k,p.weaponSize??"")).join("")))}
    ${hint(text("跨体型持用资格和命中减值由 GM 核准。","GM verifies eligibility and any size mismatch penalty."))}
    ${field(text("命中附带免费摔绊","Free trip on hit"),`<input type="checkbox" name="trip"${p.trip?" checked":""}>`)}
    ${numberField("enhancement",text("增强加值（命中与伤害）","Enhancement bonus (attack and damage)"),p.enhancement,0,5)}
    <fieldset><legend>${text("攻击材质／阵营／魔法标签（可多选，用于 DR 绕过）",
      "Attack material / alignment / magic tags (select all that apply; used to bypass DR)")}</legend>
    ${materials.map(tag=>field(nameOf(tag),`<input type="checkbox" name="tag_${tag}"${p.tags.includes(tag)?" checked":""}>`)).join("")}
    </fieldset>
    ${numberField("count",text("基础伤害骰数","Base damage dice"),p.count,1,10)}
    ${numberField("faces",text("基础伤害骰面","Sides per base damage die"),p.faces,2,100)}
    ${actor.system.build?field(text("伤害计算","Damage"),select("damageMode",
      option("manual",text("手填总值（含力量）","Manual total (includes STR)"),p.strengthDamage?"str":"manual")+
      option("str",text("随属性推导（另加力量）","Derive from STR"),p.strengthDamage?"str":"manual")))+
      field(text("主要天生攻击","Primary natural attack"),select("soleNatural",
        option("auto",text("按方案数量判断","Count natural attacks"),String(p.soleNatural??"auto"))+
        option("true",text("唯一天生攻击（单次 ×1.5）","Sole attack (single ×1.5)"),String(p.soleNatural))+
        option("false",text("另有天生攻击（×1）","Other natural attacks (×1)"),String(p.soleNatural))))+
      numberField("compositeCap",text("复合弓力量评级（普通弓填 0）","Composite rating (ordinary bow 0)"),p.compositeCap??0,0,99)+
      field(text("评级为 0 时仍是复合弓","Composite even at rating 0"),`<input type="checkbox" name="composite"${p.composite?" checked":""}>`)+
      hint(text("主手 ×1，双手 ×1.5，副手/次要天生 ×0.5。复合弓力量加值不超过评级，力量不足命中 −2。负值全计。",
        "Main ×1, two-handed ×1.5, off-hand/secondary ×0.5. Composite STR bonus is capped at rating; below rating: −2 attack. Count full penalties.")):""}
    ${numberField("flat",text("固定伤害（推导时只填额外值）","Flat damage (only extras if derived)"),p.flat,-999,999)}
    ${hint(text("不含增强与战斗开关。切换为推导时请先减去原已计入的力量。",
      "Exclude enhancement and toggles. Remove any included STR before switching to derived damage."))}
    ${numberField("threshold",text("重击威胁骰面下限","Minimum die result for a critical threat"),p.threshold,2,20)}
    ${numberField("multiplier",text("重击伤害倍率","Critical damage multiplier"),p.multiplier,2,4)}
    ${distance("reach",text("最大近战触及（尺）","Maximum melee reach (ft.)"),p.reach)}
    ${distance("minimum",text("最小近战距离（尺，不得大于触及）","Minimum melee distance (ft.; cannot exceed reach)"),p.minimum)}
    ${numberField("range",text("远程射程（尺；0 表示无；弓必须大于 0）","Ranged distance (ft.; 0 means none; bows require a positive value)"),p.range,0,10000)}
    ${field(text("额外伤害组数（0–6）","Extra damage groups (0–6)"),select("partsCount",
      Array.from({length:7},(_,i)=>option(String(i),String(i),String(p.parts.length))).join("")))}
    ${partFields(p.parts)}
    ${game.user.isGM?fxFields(p.fxPreset):""}`,saveLabel(),liveFields);
  if (!data) return;
  const binding=Object.keys(data).some(key=>key==="fxStyle" || key==="fxColor" || key==="fxAsset")?
    parseFxFields(data):p.fxPreset;
  const parsed = attackScheme.safeParse({
    id:old?.id ?? foundry.utils.randomID(),name:data.name,style:data.style,ability:data.ability,
    ...(actor.system.build && data.damageMode==="str" && {strengthDamage:true,
      ...(data.style==="bow" && {compositeCap:integer(data.compositeCap,0,99),...(data.composite===true && {composite:true})}),
      ...(data.style==="natural" && (data.soleNatural==="true" || data.soleNatural==="false") && {soleNatural:data.soleNatural==="true"})}),
    ...(!actor.system.build && data.style==="bow" && old?.style==="bow" && old.strengthDamage &&
      old.compositeCap!==undefined && {strengthDamage:true,compositeCap:old.compositeCap,...(old.composite && {composite:true})}),
    ...(old?.routine && {routine:old.routine}),...(old?.group && {group:old.group}),
    ...(binding && {fxPreset:binding}),
    bonus:integer(data.bonus,-999,999),type:data.type,enhancement:integer(data.enhancement,0,5),
    ...(!!data.weaponSize && {weaponSize:data.weaponSize}),...(!!data.also && {also:data.also}),...(data.trip===true && {trip:true}),
    tags:materials.filter(tag=>data[`tag_${tag}`]===true),
    count:integer(data.count,1,10),faces:integer(data.faces,2,100),flat:integer(data.flat,-999,999),
    threshold:integer(data.threshold,2,20),multiplier:integer(data.multiplier,2,4),
    reach:integer(data.reach,5,10),minimum:integer(data.minimum,5,10),range:integer(data.range,0,10000),
    parts:Array.from({length:integer(data.partsCount,0,6)},(_,i)=>{
      const key = `part${i+1}`;
      return {type:data[`${key}Type`],count:integer(data[`${key}Count`],1,10),
        faces:integer(data[`${key}Faces`],2,100),flat:integer(data[`${key}Flat`],0,999)};
    })
  });
  if (!parsed.success) throw new LabError("Invalid");
  return parsed.data;
}

export async function manage(a:Actor,verifySheet?:()=>void) {
  const {expected,prior} = begin(a);
  const current = prior.profiles.length ? "edit" : "add";
  const choice = await profileInput(manageTitle(),hint(a.name)+field(text("操作","Action"),select("action",
    (prior.profiles.length<20?option("add",text("新增方案","Add scheme"),current):"")+
    (prior.profiles.length?option("edit",text("编辑方案","Edit scheme"),current)+
      option("delete",text("删除方案","Delete scheme"),current):"")+
    option("settings",text("手填 BAB 与 DR 绕过","Manual BAB and DR bypass"),current)))+
    (prior.profiles.length?field(text("要编辑或删除的方案","Scheme to edit or delete"),
      select("profile",profiles(prior,prior.active || prior.profiles[0].id))):""),
    text("继续","Continue"));
  if (!choice) return;
  verifySheet?.();
  if (!editableActor(a)) throw new LabError("Conflict");
  guard(a,expected);
  if (choice.action==="settings") {
    const data = await input(text("手填 BAB 与 DR 绕过","Manual BAB and DR bypass"),
      numberField("bab",text("手填角色的 BAB（正式角色使用职业 BAB）","Manual actor BAB (built characters use class BAB)"),prior.bab,0,50)+
      hint(text("BAB 不等于手填方案的总基础命中。","BAB is separate from the manual scheme's full base to-hit modifier."))+
      field(text("此角色作为目标时的 DR 绕过条件","Condition that bypasses this actor's DR when targeted"),
        choices("bypass",bypasses,prior.bypass))+
      field(text("或满足以下任一条件","Or bypass with"),choices("bypassOr",bypasses,prior.bypassOr??"none"))+
      field(text("免疫精确伤害","Precision immunity"),`<input type="checkbox" name="precisionImmune" ${prior.precisionImmune?"checked":""}>`)+
      field(text("免疫重击","Critical immunity"),`<input type="checkbox" name="criticalImmune" ${prior.criticalImmune?"checked":""}>`),saveLabel());
    if (data) {
      const alt=data.bypass!=="none" && data.bypassOr!==data.bypass && data.bypassOr!=="none" && data.bypassOr;
      await save(a,expected,{active:prior.active,profiles:prior.profiles,bab:integer(data.bab,0,50),bypass:data.bypass,
        bypassOr:alt||"none",precisionImmune:data.precisionImmune===true,criticalImmune:data.criticalImmune===true},verifySheet);
    }
    return;
  }
  const old = prior.profiles.find(p=>p.id===choice.profile);
  if (choice.action==="delete" && old) {
    const detail = old.id===prior.active ? `${old.name}\n${text("删除当前方案后将停用。","Deleting the active scheme leaves no scheme active.")}` : old.name;
    if (await confirm(text("删除攻击方案","Delete attack scheme"),detail)) {
      await save(a,expected,{...prior,active:prior.active===old.id?"":prior.active,profiles:prior.profiles.filter(p=>p.id!==old.id)},verifySheet);
    }
    return;
  }
  const adding = choice.action==="add" && prior.profiles.length<20;
  if (!adding && (choice.action!=="edit" || !old)) throw new LabError("Invalid");
  const scheme = await editScheme(a,adding?undefined:old);
  if (!scheme) return;
  await save(a,expected,{...prior,profiles:adding?[...prior.profiles,scheme]:
    prior.profiles.map(p=>p.id===scheme.id?scheme:p)},verifySheet);
}

export function initLoadouts():void {
  initAttackAmmo();
  Hooks.on("renderCreatureSheet",({actor},html)=>{
    const root = html.querySelector<HTMLElement>(".reborn-card");
    if (!root || !canReadLoadout(actor) || root.querySelector("[data-reborn-loadouts]")) return;
    const row = html.ownerDocument.createElement("div");
    row.dataset.rebornLoadouts = "";
    row.className = "reborn-actions";
    const status = html.ownerDocument.createElement("span");
    const bag = read(actor);
    const active = bag.success ? bag.data.profiles.find(p=>p.id===bag.data.active) : undefined;
    status.textContent = `${text("当前攻击方案","Active attack scheme")}: ${bag.success ?
      active?.name ?? inactive() : text("方案数据无效","Invalid loadout")}`;
    row.append(status);
    const build=actor.system.build;
    if (build && active?.strengthDamage) {
      const mod=character(actor).mods.str;
      const sole=solePrimary(active,actor.system.loadout.profiles);
      status.textContent+=` · ${text("固定","Flat")} ${active.flat} + STR (${mod}${sole?" ×1.5":""}) → ${strengthDamage(active.style,mod,active.compositeCap,sole)} + ${text("增强","Enhancement")} ${active.enhancement} = ${actor.system.damage.flat}`;
      if (bowPenalty(active,mod)) status.textContent+=text(" · 低于复合弓评级，命中 −2"," · Below composite rating: −2 attack");
    }
    if (build?.steps.at(-1)?.boost==="str") {
      const names=manualReview(actor,{...build,steps:build.steps.slice(0,-1)},build);
      if (names.length) status.textContent+=` · ${text("力量跨档，手填伤害待核","STR changed; review manual damage")}: ${names.join(", ")}`;
    }
    if (designated() && editableActor(actor)) {
      button(row,"loadout",()=>manage(actor));
      row.lastElementChild!.textContent = manageTitle();
      button(row,"switchLoadout",()=>switchLoadout(actor));
      row.lastElementChild!.textContent = switchTitle();
    }
    root.append(row);
  });
}
