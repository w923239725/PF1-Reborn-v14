import { liveInput } from "../flow";
import { checkGM, scope } from "../lab/authority";
import { pending } from "../lab/battle-state";
import { LabError } from "../lab/settlement";
import { turnWrite } from "../lab/turn";
import { compatible, deviceOnly, itemType, technique, templates, type Branch, type Technique } from "../rules/technique";
import { conditions } from "../rules/encounter";
import { energyTypes } from "../rules/mitigation";
import { esc } from "../spells/display";
import { cn, stamp } from "./actor";
import { abilityKeys, validRule, type Rule } from "./house";
import { additions, approval, itemRefs } from "../governance/changes";

type Actor = foundry.documents.Actor;
type Item = foundry.documents.Item;
type Template = Technique["template"];
type Data = Record<string, unknown>;
type Draft = Omit<Technique, "fail" | "success"> & {fail?: Partial<Branch>; success?: Partial<Branch>};

const words = {
  weapon:["武器","Weapon"], wondrous:["奇物","Wondrous item"], armor:["防具","Armor"],
  sla:["类法术","Spell-like ability"], special:["特技","Special ability"], breath:["吐息","Breath"],
  gaze:["凝视","Gaze"], buff:["增益","Buff"], standard:["标准","Standard"], move:["移动","Move"],
  swift:["迅捷","Swift"], full:["整轮","Full-round"], none:["无","None"], normal:["普通","Normal"],
  touch:["接触","Touch"], rangedTouch:["远程接触","Ranged touch"], fort:["强韧","Fortitude"],
  ref:["反射","Reflex"], will:["意志","Will"], half:["减半","Half"], negate:["无伤害","Negates"],
  all:["全额","Full"], str:["力量","Strength"], dex:["敏捷","Dexterity"], con:["体质","Constitution"],
  int:["智力","Intelligence"], wis:["感知","Wisdom"], cha:["魅力","Charisma"], physical:["物理","Physical"],
  untyped:["无类型","Untyped"], force:["力场","Force"], acid:["酸蚀","Acid"], cold:["寒冷","Cold"],
  electricity:["电击","Electricity"], fire:["火焰","Fire"], sonic:["音波","Sonic"], prone:["倒地","Prone"],
  shaken:["战栗","Shaken"], sickened:["恶心","Sickened"], stunned:["震慑","Stunned"], blind:["目盲","Blind"],
  unconscious:["昏迷","Unconscious"], attack:["攻击","Attack"], damage:["伤害","Damage"],
  ac:["防御等级","AC"], save:["豁免","Save"], skill:["技能","Skill"], morale:["士气","Morale"],
  luck:["幸运","Luck"], competence:["表现","Competence"], dodge:["闪避","Dodge"]
} as const;
const t = (zh:string,en:string) => cn()?zh:en;
const word = (key:keyof typeof words) => t(words[key][0],words[key][1]);
const actions = ["standard","move","swift","full"] as const;
const attacks = ["none","normal","touch","rangedTouch"] as const;
const saves = ["none","fort","ref","will"] as const;
const outcomes = ["negate","half","full"] as const;
const damage = ["physical","untyped","force",...energyTypes] as const;
const branches = ["fail","success"] as const;
const formFields = new Set(["source","mode","template","name","action","attack","bonus","save","check","dc","ability",
  "sr","cl","uses","spell","manual","partsCount","defense",...branches.flatMap(k=>[k,`${k}Condition`,`${k}Rounds`]),
  ...Array.from({length:6},(_,i)=>["Type","Count","Faces","Flat"].map(k=>`part${i}${k}`)).flat()]);
const typeOfGear = (i:Item) => ["armor","shield"].includes(i.system.kind);
const canEdit = (i:Item) => !i.system.reserved && !i.system.contentId && !deviceOnly(i) &&
  (i.type!=="gear" || ["gear","armor","shield"].includes(i.system.kind));
const initialTemplate = (i:Item):Template => i.type==="gear" ? typeOfGear(i) ? "armor" : "wondrous" :
  i.type==="buff" ? "buff" : "special";
const defaultPart = {type:"physical",count:1,faces:6,flat:0} as const;

function preset(template:Template):Draft {
  const draft:Draft = {template,action:"standard",attack:"none",bonus:0,save:"none",check:"negate",
    dc:10,sr:false,cl:1,uses:0,parts:[]};
  switch (template) {
    case "weapon": return {...draft,attack:"normal",parts:[defaultPart]};
    case "armor": return {...draft,manual:t("通过物品栏装备以提供防御。","Equip through inventory to apply the armor defense.")};
    case "sla": return {...draft,sr:true};
    case "breath": return {...draft,save:"ref",check:"half",parts:[{...defaultPart,type:"fire",count:2}]};
    case "gaze": return {...draft,save:"will",fail:{condition:"shaken",rounds:1,rules:[]}};
    case "buff": return {...draft,fail:{rounds:1,rules:[]}};
    default: return draft;
  }
}

function guard(actor:Actor, token = actor.token) {
  checkGM();
  if (!actor.isOwner || !["character","npc"].includes(actor.type)) throw new LabError("Invalid");
  if (actor.isToken) {
    if (!token || actor.token!==token || token.actorLink || actor.type!=="npc" || actor.hasPlayerOwner ||
        token.actor!==actor || !token.baseActor || game.actors.get(token.actorId)!==token.baseActor ||
        game.scenes.get(token.parent.id)?.tokens.get(token.id)!==token) throw new LabError("Conflict");
  } else if (game.actors.get(actor.id)!==actor) throw new LabError("Conflict");
  if ([...game.combats].some(c=>pending(c) && c.turns.some(p=>p.actor?.uuid===actor.uuid))) throw new LabError("Pending");
}

const owned = (actor:Actor,i:Item) => i.isOwner && i.parent===actor && actor.items.get(i.id)===i;
const worldItem = (i:Item) => i.isOwner && !i.parent && [...game.items].some(doc=>doc===i);
const itemStamp = (i:Item) => JSON.stringify([i.name,i.type,i._stats.modifiedTime,i.toObject().system]);

type Source = {key:string; item:Item; own:boolean; prior?:Technique; edit:boolean; baseline:string};
function sources(actor:Actor) {
  const list:Source[] = [];
  for (const [own,items] of [[true,actor.items],[false,game.items]] as const) {
    for (const item of items) {
      if (!["gear","feat","buff"].includes(item.type) || !(own ? owned(actor,item) : item.isOwner && !item.parent)) continue;
      const read = technique.safeParse(item.system.technique);
      if (item.system.technique != null && (!read.success || !compatible(item,read.data.template))) continue;
      const edit = own && canEdit(item);
      if (read.success || edit) list.push({key:`${own?"owned":"world"}-${item.id}`,item,own,
        prior:read.data,edit,baseline:itemStamp(item)});
    }
  }
  return list;
}

const permittedRule = (v:unknown):v is Rule => validRule(v) && v.kind==="bonus" && v.when==="always";
const ruleKey = (r:Rule) => JSON.stringify([r.kind,r.when,r.target,r.amount,r.type,r.ability,r.reason]);
type RuleChoice = {label:string; value:Rule; live:()=>unknown};

function bonusChoices(actor:Actor) {
  const choices:RuleChoice[] = [];
  const add = (label:string,read:()=>unknown,live:()=>boolean) => {
    const entries = read();
    if (!Array.isArray(entries) || entries.length>64) return;
    entries.forEach((value,i)=>{
      if (permittedRule(value)) choices.push({label,value:{...value},live:()=>{
        const current = live() && read();
        return Array.isArray(current) ? current[i] : undefined;
      }});
    });
  };
  add(t("角色","Actor"),()=>actor.system.house?.entries,()=>true);
  add(t("世界","World"),()=>game.settings.get(scope,"house")?.entries,()=>true);
  for (const item of actor.items) if (owned(actor,item)) {
    add(`${t("持有物品","Owned item")}: ${item.name}`,()=>item.system.house?.entries,()=>owned(actor,item));
  }
  for (const item of game.items) if (!item.parent && item.isOwner) {
    add(`${t("世界物品","World item")}: ${item.name}`,()=>item.system.house?.entries,()=>worldItem(item));
  }
  return choices;
}

const invalid = ():never => { throw new LabError("Invalid"); };
const choose = <T>(value:unknown,keys:readonly T[]) => keys.find(k=>k===value) ?? invalid();
function number(value:unknown,min:number,max:number) {
  if (typeof value!=="number" && (typeof value!=="string" || !/^-?\d+$/.test(value))) return invalid();
  const n = Number(value);
  if (!Number.isSafeInteger(n) || n<min || n>max) return invalid();
  return n;
}
function checked(value:unknown) {
  if (value!==undefined && typeof value!=="boolean") return invalid();
  return value===true;
}
function plain(value:unknown,max:number) {
  if (typeof value!=="string") return invalid();
  const s = value.trim();
  if (s.length>max || /<\/?[a-z!][^>]*>|\[\[|@[a-z][\w-]*\[|[\u0000-\u0008\u000b\u000c\u000e-\u001f]/i.test(s)) return invalid();
  return s;
}

function submitted(data:Data, list:Source[], choices:RuleChoice[]) {
  if (Object.keys(data).some(k=>!formFields.has(k) && !/^(?:fail|success)(?:Rule|Stored)(?:0|[1-9]\d*)$/.test(k))) return invalid();
  const source = data.source==="" ? undefined : list.find(s=>s.key===data.source) ?? invalid();
  const mode = source ? choose(data.mode,["edit","copy"]) : "create";
  const item = mode==="edit" ? source?.item : undefined;
  const name = plain(data.name,100);
  const template = choose(data.template,templates);
  if (!name || (mode==="edit" && (!source?.edit || !item || !compatible(item,template))) ||
      (mode==="copy" && !source?.prior)) return invalid();
  const attack = choose(data.attack,attacks), save = choose(data.save,saves);
  const spell = plain(data.spell,80), manual = plain(data.manual,500);
  const hasDC = save!=="none" || !!spell;
  const partsCount = spell && data.partsCount===undefined ? 0 : number(data.partsCount,0,6);
  const selected = new Set<number>();
  const branch = (key:typeof branches[number]) => {
    const prior = source?.prior?.template===template ? source.prior[key] : undefined;
    const rules:Rule[] = [];
    for (const [name,value] of Object.entries(data)) {
      const currentPrefix = `${key}Rule`, savedPrefix = `${key}Stored`;
      const stored = name.startsWith(savedPrefix);
      if (!stored && !name.startsWith(currentPrefix)) continue;
      const index = number(name.slice((stored?savedPrefix:currentPrefix).length),0,Number.MAX_SAFE_INTEGER);
      const rule = stored ? prior?.rules[index] : choices[index]?.value;
      if (!rule) return invalid();
      if (!checked(value)) continue;
      if (!stored) selected.add(index);
      rules.push(rule);
    }
    if (!checked(data[key])) return rules.length ? invalid() : undefined;
    const condition = data[`${key}Condition`];
    return {...(condition!=="" && {condition:choose(condition,conditions)}),
      rounds:number(data[`${key}Rounds`],1,999999),rules};
  };
  const fail = branch("fail"), success = branch("success");
  const draft = {
    template,action:data.action,attack,bonus:attack==="none" ? 0 : number(data.bonus,-999,999),
    save,check:save==="none" ? "negate" : data.check,
    dc:hasDC ? number(data.dc,0,100) : 10,
    ...(hasDC && data.ability!=="" && {ability:choose(data.ability,abilityKeys)}),
    sr:checked(data.sr),cl:number(data.cl,1,20),uses:number(data.uses,0,999),
    ...(spell && {spell}),...(manual && {manual}),
    parts:Array.from({length:partsCount},(_,i)=>({type:data[`part${i}Type`],count:number(data[`part${i}Count`],0,40),
      faces:number(data[`part${i}Faces`],2,100),flat:number(data[`part${i}Flat`],-999,10000)})),
    ...(fail && {fail}),...(success && {success})
  };
  const defense = template==="armor" ? number(data.defense,0,99) : undefined;
  let value:Technique;
  try { value = technique.parse(draft); }
  catch { return invalid(); }
  return {source,item,name,value,defense,selected};
}

const option = (value:string,label:string,current="") =>
  `<option value="${esc(value)}"${value===current?" selected":""}>${esc(label)}</option>`;
const select = (name:string,opts:string) => `<select name="${name}">${opts}</select>`;
const options = (keys:readonly (keyof typeof words)[],current:string) =>
  keys.map(k=>option(k,word(k==="full" && keys===outcomes?"all":k),current)).join("");
const label = (title:string,html:string) => `<label>${esc(title)}${html}</label>`;
const field = (name:string,title:string,value:string,max:number,required=false) =>
  label(title,`<input name="${name}" value="${esc(value)}" maxlength="${max}"${required?" required":""}>`);
const num = (name:string,title:string,n:number,min:number,max:number) =>
  label(title,`<input name="${name}" type="number" value="${n}" min="${min}" max="${max}" step="1" required>`);
const box = (name:string,title:string,on=false) => label(title,`<input name="${name}" type="checkbox"${on?" checked":""}>`);
const group = (name:string,html:string) => `<fieldset data-wb-group="${name}">${html}</fieldset>`;

function ruleText(r:Rule) {
  return `${r.amount>0?"+":""}${r.amount} ${word(r.type)} · ${word(r.target as keyof typeof words)} · ${r.reason}`;
}
function branchFields(key:typeof branches[number], draft:Draft, choices:RuleChoice[]) {
  const branch = draft[key];
  const title = key==="fail" ? t("生效／豁免失败","Effect / failed save") : t("豁免成功","Successful save");
  const rules = (branch?.rules??[]).map((r,i)=>box(`${key}Stored${i}`,`${t("已保存","Saved")}: ${ruleText(r)}`,true)).join("")+
    choices.map((c,i)=>box(`${key}Rule${i}`,`${c.label} · ${ruleText(c.value)}`)).join("");
  return `<section data-wb-branch="${key}">${box(key,title,!!branch)}${group(key,`
    ${label(t("状态","Condition"),select(`${key}Condition`,option("",word("none"),branch?.condition)+options(conditions,branch?.condition??"")))}
    ${num(`${key}Rounds`,t("轮数","Rounds"),branch?.rounds??1,1,999999)}
    <details><summary>${t("临时加值（每分支最多 16 条）","Temporary bonuses (up to 16 per branch)")}</summary>
    ${rules||`<p>${t("无可用加值规则","No eligible bonus rules")}</p>`}</details>`)}</section>`;
}
function fields(d:Draft,defense:number,choices:RuleChoice[]) {
  return `<div class="wb-grid">
    ${label(t("动作","Action"),select("action",options(actions,d.action)))}
    ${label(t("攻击","Attack"),select("attack",options(attacks,d.attack)))}
    ${group("attack",num("bonus",t("固定总命中","Fixed total to-hit"),d.bonus,-999,999))}
    ${label(t("豁免","Save"),select("save",options(saves,d.save)))}
    ${num("uses",t("次数（0 不限）","Uses (0 = unlimited)"),d.uses,0,999)}
    ${num("cl",t("施法者等级","Caster level"),d.cl,1,20)}
    ${box("sr",t("适用法术抗力","Spell resistance applies"),d.sr)}
    ${group("armor",num("defense",t("防具防御","Armor defense"),defense,0,99))}
  </div>${group("dc",`<div class="wb-grid">
    ${group("save",label(t("成功时伤害","Damage on success"),select("check",options(outcomes,d.check))))}
    ${num("dc",t("固定／基础 DC","Fixed / base DC"),d.dc,0,100)}
    ${label(t("加属性调整值","Add ability modifier"),select("ability",
      option("",t("无（固定 DC）","None (fixed DC)"),d.ability)+options(abilityKeys,d.ability??"")))}
  </div>`)}
  <div class="wb-grid">${field("spell",t("法术 ID（SBC）","Spell ID (SBC)"),d.spell??"",80)}
    ${label(t("人工裁决（纯文本）","Manual adjudication (plain text)"),
      `<textarea name="manual" rows="2" maxlength="500">${esc(d.manual??"")}</textarea>`)}
  </div>${group("parts",`
    ${label(t("伤害分量","Damage components"),select("partsCount",
      Array.from({length:7},(_,i)=>option(String(i),String(i),String(d.parts.length))).join("")))}
    ${Array.from({length:6},(_,i)=>{
      const p = d.parts[i]??defaultPart;
      return group(`part${i}`,`<div class="wb-grid">
        ${label(`${i+1}. ${t("类型","Type")}`,select(`part${i}Type`,options(damage,p.type)))}
        ${num(`part${i}Count`,t("骰数","Dice"),p.count,0,40)}
        ${num(`part${i}Faces`,t("骰面","Sides"),p.faces,2,100)}
        ${num(`part${i}Flat`,t("固定值","Flat"),p.flat,-999,10000)}</div>`);
    }).join("")}`)}
  <div class="wb-branches">${branches.map(k=>branchFields(k,d,choices)).join("")}</div>`;
}

const style = `<style>
  [data-reborn-workbench]{width:min(48rem,80vw);max-width:100%;display:grid;gap:.3rem}
  [data-reborn-workbench] .wb-grid,[data-reborn-workbench] .wb-branches{
    display:grid;grid-template-columns:repeat(auto-fit,minmax(min(100%,10.5rem),1fr));gap:.3rem .6rem}
  [data-reborn-workbench] .wb-branches{grid-template-columns:repeat(auto-fit,minmax(min(100%,15rem),1fr))}
  [data-reborn-workbench] fieldset{margin:.16rem 0;padding:.22rem;border:0;min-width:0}
  [data-reborn-workbench] :is(input:not([type=checkbox]),select,textarea){min-width:0;width:100%}
  [data-reborn-workbench] textarea{min-height:2.5rem;resize:vertical}
  [data-reborn-workbench] label:has(input:not([type=checkbox]),select,textarea){display:grid;gap:.1rem}
  [data-reborn-workbench] details[open]{max-height:9rem;overflow:auto}
  [data-reborn-workbench] p{margin:0}
  [data-reborn-workbench] [hidden]{display:none!important}
</style>`;

function connect(node:HTMLElement,list:Source[],choices:RuleChoice[]) {
  const root = node.querySelector<HTMLElement>("[data-reborn-workbench]")!;
  const editor = root.querySelector<HTMLElement>("[data-wb-fields]")!;
  const status = root.querySelector<HTMLElement>("[data-wb-status]")!;
  type Control = HTMLInputElement | HTMLSelectElement | HTMLTextAreaElement;
  const control = <T extends Control = HTMLInputElement>(key:string) => root.querySelector<T>(`[name="${key}"]`)!;
  const source = control<HTMLSelectElement>("source"), mode = control<HTMLSelectElement>("mode");
  const template = control<HTMLSelectElement>("template"), name = control("name");
  const current = () => list.find(s=>s.key===source.value);
  const visible = (el:HTMLElement,yes:boolean) => {
    el.hidden = !yes;
    if (el.tagName==="FIELDSET") (el as HTMLFieldSetElement).disabled = !yes;
  };
  const show = (key:string,yes:boolean) => visible(editor.querySelector<HTMLElement>(`[data-wb-group="${key}"]`)!,yes);
  const update = () => {
    const hasSave = control("save").value!=="none";
    const hasSpell = !!control("spell").value.trim();
    show("dc",hasSave || hasSpell);
    show("save",hasSave);
    show("attack",control("attack").value!=="none");
    show("armor",template.value==="armor");
    show("parts",!hasSpell);
    for (let i=0;i<6;i++) show(`part${i}`,!hasSpell && i<Number(control("partsCount").value));
    const success = editor.querySelector<HTMLElement>('[data-wb-branch="success"]')!;
    visible(success,hasSave);
    control("success").disabled = !hasSave;
    for (const key of branches) show(key,(key==="fail" || hasSave) && control(key).checked);
    const form = Object.fromEntries([...root.querySelectorAll<Control>("input,select,textarea")]
      .filter(el=>!el.matches(":disabled"))
      .map(el=>[el.name,el.type==="checkbox" ? (el as HTMLInputElement).checked : el.value]));
    let message = "";
    if (name.value.trim()) {
      try { submitted(form,list,choices); }
      catch { message = t("请核对参数：须有伤害、状态、临时加值、法术 ID 或人工说明；启用的分支须有状态或加值。",
        "Check the fields: supply damage, a condition, a temporary bonus, a spell ID or manual text. Enabled branches need a condition or bonus."); }
    } else if (name.value) message = t("请输入名称。","Enter a name.");
    status.textContent = message;
    name.setCustomValidity(message);
  };
  const redraw = () => {
    const s = current();
    const key = choose(template.value,templates);
    const prior = s?.prior?.template===key ? s.prior : undefined;
    const armor = s && s.item.type==="gear" && typeOfGear(s.item);
    editor.innerHTML = fields(prior??preset(key),armor ? s.item.system.defense : 0,choices);
    update();
  };
  const allowed = () => {
    const s = current();
    for (const opt of template.options) opt.disabled = !!s && mode.value==="edit" &&
      !compatible(s.item,choose(opt.value,templates));
    if (template.selectedOptions[0]?.disabled && s) template.value = s.prior?.template??initialTemplate(s.item);
  };
  const load = () => {
    const s = current();
    mode.options[0].disabled = !s?.edit;
    mode.options[1].disabled = !s?.prior;
    mode.disabled = !s;
    mode.value = s?.edit?"edit":s?.prior?"copy":"";
    name.value = s?.item.name??"";
    template.value = s ? s.prior?.template??initialTemplate(s.item) : "weapon";
    allowed();
    redraw();
  };
  source.addEventListener("change",load);
  mode.addEventListener("change",()=>{const key=template.value; allowed(); if (key!==template.value) redraw(); else update();});
  template.addEventListener("change",redraw);
  editor.addEventListener("input",update);
  editor.addEventListener("change",update);
  name.addEventListener("input",update);
  load();
}

export async function workbench(actor:foundry.documents.Actor,item?:foundry.documents.Item):Promise<void> {
  const token = actor.token;
  guard(actor,token);
  const user = game.user, uuid = actor.uuid;
  const snapshot = () => JSON.stringify([actor.name,stamp(actor)]);
  const expected = snapshot();
  const list = sources(actor), choices = bonusChoices(actor);
  const source = item && list.find(s=>s.item===item);
  if (item && !source) throw new LabError("Invalid");
  const data = await liveInput(t("原创工作台","Original item & ability workbench"),`${style}
    <section data-reborn-workbench>
      <div class="wb-grid">
        ${label(t("来源","Source"),select("source",option("",t("新建空白","Create from template"),source?.key)+list.map(s=>
          option(s.key,`${s.own?t("持有","Owned"):t("世界","World")} · ${s.item.name}`,source?.key)).join("")))}
        ${label(t("复用方式","Reuse mode"),select("mode",option("edit",t("编辑原件","Edit original"))+
          option("copy",t("新建副本","Create a copy"))))}
        ${field("name",t("名称","Name"),source?.item.name??"",100,true)}
        ${label(t("模板","Template"),select("template",options(templates,source?.prior?.template??"weapon")))}
      </div>
      <p>${t("切换模板会加载预设。法术 ID 与自定义伤害二选一；填写人工裁决则不自动结算。分支加值只在持续期间生效。",
        "Switching templates loads a preset. Spell ID and custom damage are alternatives. Manual text disables automated resolution; branch bonuses are temporary only.")}</p>
      <div data-wb-fields></div><p data-wb-status aria-live="polite"></p>
    </section>`,t("保存","Save"),node=>connect(node,list,choices));
  if (!data) return;
  const draft=submitted(data,list,choices);
  const optionsForWrite=await approval(additions(draft.item?itemRefs(draft.item.system):[],
    itemRefs({...draft.item?.system,technique:draft.value})));
  if (!optionsForWrite) return;
  await turnWrite(async()=>{
    guard(actor,token);
    if (game.user!==user || actor.uuid!==uuid || snapshot()!==expected) throw new LabError("Conflict");
    const {source,item,name,value,defense,selected} = draft;
    if (source && (!(source.own ? owned(actor,source.item) : worldItem(source.item)) ||
        itemStamp(source.item)!==source.baseline)) throw new LabError("Conflict");
    if (item && !canEdit(item)) throw new LabError("Blocked");
    for (const index of selected) {
      const choice = choices[index], live = choice.live();
      if (!permittedRule(live) || ruleKey(live)!==ruleKey(choice.value)) throw new LabError("Conflict");
    }
    const type = itemType(value.template);
    const saved = item
      ? await item.update({name,"system.==technique":value,...(defense!==undefined && {"system.defense":defense})},optionsForWrite)
      : (await actor.createEmbeddedDocuments("Item",[{name,type,system:{technique:value,
        ...(type==="gear" && {kind:defense===undefined?"gear":"armor"}),
        ...(defense!==undefined && {defense})}}],optionsForWrite))[0];
    const live = saved && actor.items.get(saved.id);
    const parsed = technique.safeParse(live?.system.technique);
    if (!live || !owned(actor,live) || (item && live.id!==item.id) || live.name!==name || live.type!==type ||
        !parsed.success || JSON.stringify(parsed.data)!==JSON.stringify(value) ||
        (defense!==undefined && live.system.defense!==defense)) throw new LabError("Uncertain");
  });
}
