import { equal } from "../economy/ledger";
import { report } from "../lab/authority";
import { pending } from "../lab/battle-state";
import { LabError } from "../lab/settlement";
import { turnWrite } from "../lab/turn";
import { filterChoices } from "../picker";
import {
  ages, alignments, armor, languageView, languages, lowLight, maneuverability, profileFields, profileKeys,
  profileLabel, profileSchema, profileView, rangedSenses, senseFlags, speeds, splitTags, weapons, type Label
} from "./profile";

type Actor = foundry.documents.Actor;
type Sheet = foundry.applications.sheets.ActorSheetV2 & {isEditable?:boolean};
const say = (cn:string,en:string) => profileLabel({cn,en});
const title = () => say("角色档案","Character profile");
const editors = new Map<Sheet,foundry.applications.api.DialogV2>();
const writes = new WeakMap<Actor,Record<string,unknown>>();

export function canEditProfile(a:Actor) {
  const hidden=(p:LabCombatant)=>(p.actor===a || !!a.id && (p.actorId===a.id || p.token?.actorId===a.id)) &&
    (p.hidden || p.token?.hidden);
  return (a.type==="character" || a.type==="npc") && !a.isToken && game.actors.get(a.id)===a &&
    a.visible && a.isOwner && a.testUserPermission(game.user,"OWNER") && (!a.system.venue || a.system.venue==="none") &&
    (game.user.isGM || (!a.system.secret && !a.prototypeToken?.hidden && !a.token?.hidden &&
      ![...game.combats??[]].some(c=>c.started && c.turns.some(hidden)) && !game.combat?.turns.some(hidden)));
}

function version(a:Actor) {
  const {profile,biography,notes,survival,build,npcScores,manualSkills} = a.system;
  return JSON.stringify([profile,biography,notes,profile==null && [survival?.languages,survival?.senses],
    build?.race,build?.flexible,build?.scores.int,build?.steps.map(step=>[step.job,step.boost,step.ranks.linguistics]),
    npcScores?.int,manualSkills?.find(r=>r.key==="linguistics")?.rank]);
}

// Foundry may reduce an update to a nested diff. Only the submitted profile leaves are admissible.
export function isProfileUpdate(a:Actor,changes:object) {
  const allowed = writes.get(a);
  if (!allowed || !canEditProfile(a)) return false;
  const {_id,...diff} = foundry.utils.flattenObject(changes);
  if (_id!==undefined && _id!==a.id) return false;
  const fields = Object.entries(diff);
  return fields.length>0 && fields.every(([key,value])=>Object.hasOwn(allowed,key) && equal(value,allowed[key]));
}
const touchesProfile = (changes:object) => Object.keys(foundry.utils.flattenObject(changes)).some(path =>
  /^(?:delta\.)?system\.(?:profile|biography|notes)(?:\.|$)/.test(path.replace(/(^|\.)(?:==|-=)/g,"$1")));

async function save(sheet:Sheet,a:Actor,expected:string,draft:unknown) {
  const parsed = profileFields.safeParse(draft);
  if (!parsed.success) throw new LabError("Invalid");
  const data = parsed.data;
  await turnWrite(async()=>{
    if (sheet.actor!==a || sheet.isEditable===false || !canEditProfile(a) || version(a)!==expected)
      throw new LabError("Conflict");
    if ([...game.combats].some(c=>c.turns.some(p=>p.actor===a) && pending(c))) throw new LabError("Pending");
    const unchanged = () => equal(a.system.profile,data.profile) && a.system.biography===data.biography && a.system.notes===data.notes;
    if (unchanged()) return;
    writes.set(a,foundry.utils.flattenObject({system:data}));
    try {
      // The profile schema emits every leaf. A normal diff keeps v14 replacement
      // operators out of the player write allowlist, including on first adoption.
      const saved = await a.update({"system.profile":data.profile,"system.biography":data.biography,"system.notes":data.notes});
      if (!saved || !unchanged()) throw new LabError("Uncertain");
    } finally { writes.delete(a); }
  });
}

function add<K extends keyof HTMLElementTagNameMap>(parent:HTMLElement,tag:K,text?:string) {
  const el = parent.ownerDocument.createElement(tag);
  if (text!==undefined) el.textContent = text;
  parent.append(el);
  return el;
}
function section(parent:HTMLElement,label:string,preview="") {
  const el = add(parent,"details");
  add(el,"summary",preview ? `${label} · ${preview}` : label);
  const body = add(el,"div");
  body.style.display = "grid";
  body.style.gridTemplateColumns = "repeat(auto-fit,minmax(min(100%, 13rem),1fr))";
  body.style.gap = ".4rem";
  return body;
}
function input(parent:HTMLElement,label:string,value:string|number) {
  const el = add(add(parent,"label",label),"input");
  el.value = String(value);
  if (typeof value==="number") {
    el.type = "number";
    el.min = "0";
    el.max = "100000";
    el.required = true;
  } else el.maxLength = 120;
  return el;
}
function area(parent:HTMLElement,label:string,value:string,rows=2) {
  const holder = add(parent,"label",label);
  holder.style.gridColumn = "1 / -1";
  const el = add(holder,"textarea");
  el.rows = rows;
  el.value = value;
  el.maxLength = 32000;
  return el;
}
function check(parent:HTMLElement,label:string,value:boolean) {
  const holder = add(parent,"label");
  const el = add(holder,"input");
  el.type = "checkbox";
  el.checked = value;
  holder.append(label);
  return el;
}
function select<K extends string>(parent:HTMLElement,label:string,choices:Record<K,Label>,value:K|null,optional=true) {
  const el = add(add(parent,"label",label),"select");
  if (optional) add(el,"option","—").value = "";
  for (const key of profileKeys(choices)) add(el,"option",profileLabel(choices[key])).value = key;
  el.value = value??"";
  return el;
}
function choices<K extends string>(parent:HTMLElement,rows:Record<K,Label>,selected:K[],custom:string[],free:K[]=[]) {
  const boxes = profileKeys(rows).map(key=>{
    const field = check(parent,profileLabel(rows[key]),selected.includes(key) || free.includes(key));
    field.disabled = free.includes(key);
    return {key,field};
  });
  const more = area(parent,say("自定义（逗号或换行分隔）","Custom (commas or new lines)"),custom.join("\n"));
  filterChoices(parent,boxes.map(({key,field})=>({field,row:{id:key,label:profileLabel(rows[key]),aliases:[key,rows[key].cn,rows[key].en]}})),more);
  return () => ({
    selected:boxes.filter(b=>b.field.checked && !b.field.disabled).map(b=>b.key), custom:splitTags(more.value)
  });
}

function editor(root:HTMLElement,view:ReturnType<typeof profileView>) {
  const p = view.profile;
  root.style.maxHeight = "65vh";
  root.style.overflow = "auto";
  root.style.overflowWrap = "anywhere";
  add(root,"p",say("仅记录档案，不改派生数值、战斗效果或视野。年龄修正、熟练来源、种族选语限制与例外由 GM 核对。",
    "Records only; no change to derived stats, combat or vision. The GM checks aging, proficiency sources, language restrictions and exceptions."));
  const identity = section(root,say("身份","Identity"),[p.alignment && profileLabel(alignments[p.alignment]),p.faith,p.gender,p.age,
    p.ageCategory && profileLabel(ages[p.ageCategory]),p.height,p.weight].filter(Boolean).join(" · "));
  const alignment = select(identity,say("阵营","Alignment"),alignments,p.alignment);
  const ageCategory = select(identity,say("年龄档","Age category"),ages,p.ageCategory);
  const faith = input(identity,say("信仰","Faith"),p.faith);
  const gender = input(identity,say("性别","Gender"),p.gender);
  const age = input(identity,say("年龄","Age"),p.age);
  const height = input(identity,say("身高","Height"),p.height);
  const weight = input(identity,say("体重","Weight"),p.weight);
  const quadruped=check(identity,say("四足（档案记录）","Quadruped (record only)"),p.quadruped===true);
  const defense=section(root,say("防御情境备注","Situational defense notes"));
  const remarks={
    ac:input(defense,"AC",p.defenseNotes?.ac??""),cmd:input(defense,"CMD",p.defenseNotes?.cmd??""),
    saves:input(defense,say("豁免","Saves"),p.defenseNotes?.saves??""),sr:input(defense,"SR",p.defenseNotes?.sr??"")
  };

  const movement = section(root,say("移动（尺）","Movement (ft)"),[
    `${say("陆地","Land")} ${view.speeds.land??"—"}`,
    ...profileKeys(speeds).filter(k=>p.speeds[k]).map(k=>`${profileLabel(speeds[k])} ${p.speeds[k]}`)
  ].join(" · "));
  add(movement,"span",`${say("陆地（只读）","Land (read only)")} ${view.speeds.land??"—"} ft`);
  const move = profileKeys(speeds).map(k=>({k,field:input(movement,profileLabel(speeds[k]),p.speeds[k])}));
  const flight = select(movement,say("飞行机动性","Maneuverability"),maneuverability,p.speeds.maneuverability,false);

  const b = view.budget;
  const summary = add(root,"p");
  summary.setAttribute("aria-live","polite");
  const spoken = section(root,say("语言","Languages"),view.languagesText);
  const ethnic = b.human ? input(spoken,say("人类族语（异于通用语）","Human ethnic tongue (if distinct)"),p.ethnicLanguage) : null;
  const readLanguages = choices(spoken,languages,p.languages,p.customLanguages,[...b.racial,...b.free]);
  const refresh = () => {
    const langs = readLanguages();
    const parsed = profileSchema.safeParse({languages:langs.selected,customLanguages:langs.custom,ethnicLanguage:ethnic?.value});
    if (!parsed.success) {summary.textContent = say("请检查语言条目","Check language entries");return;}
    const {initial,used,total,remaining} = languageView(parsed.data,b);
    summary.textContent = [
      `${say("语言","Languages")} ${used}/${total}`,`${say("种族","Race")} ${initial}`,
      `${say("职业","Class")} ${b.free.length}`,`${say("永久智力奖励","Permanent INT bonus")} ${b.intelligence}`,
      `${say("语言学阶数","Linguistics ranks")} ${b.linguistics}`,
      b.manual?say("需手裁","Manual ruling"):remaining<0?say("超额，须核对","Over budget; verify"):null
    ].filter(Boolean).join(" · ");
  };
  spoken.addEventListener("input",refresh);
  refresh();
  const readWeapons = choices(section(root,say("武器熟练","Weapon proficiency"),view.weaponsText),weapons,p.weapons,p.customWeapons);
  const readArmor = choices(section(root,say("防具熟练","Armor proficiency"),view.armorText),armor,p.armor,p.customArmor);
  const senses = section(root,say("感官（尺）","Senses (ft)"),view.sensesText);
  const inherit = check(senses,say("继承种族视觉","Inherit racial vision"),p.senses.inherit);
  const low = check(senses,profileLabel(lowLight),p.senses.lowLight);
  const bright = input(senses,say("明亮倍率","Bright multiplier"),p.senses.bright);
  const dim = input(senses,say("昏暗倍率","Dim multiplier"),p.senses.dim);
  for (const el of [bright,dim]) {el.min="1";el.max="100";}
  const ranges = profileKeys(rangedSenses).map(k=>({k,field:input(senses,profileLabel(rangedSenses[k]),p.senses[k])}));
  const flags = profileKeys(senseFlags).map(k=>({k,field:check(senses,profileLabel(senseFlags[k]),p.senses[k])}));
  const other = area(senses,say("自定义感官（逗号或换行分隔）","Other senses (commas or new lines)"),p.senses.custom.join("\n"));
  const senseLabels={...rangedSenses,...senseFlags,lowLight};
  filterChoices(senses,[...ranges,...flags,{k:"lowLight" as const,field:low}].map(({k,field})=>
    ({field,row:{id:k,label:profileLabel(senseLabels[k]),aliases:[k,senseLabels[k].cn,senseLabels[k].en]}})),other);
  const history = section(root,say("背景与笔记（角色资料，勿填秘密）","Biography & notes (actor data; not private)"));
  const biography = area(history,say("背景","Biography"),view.biography,6);
  const notes = area(history,say("笔记","Notes"),view.notes,6);
  biography.dataset.profileField = "biography";
  notes.dataset.profileField = "notes";

  return () => {
    const langs = readLanguages(), w = readWeapons(), ar = readArmor();
    return {profile:{
      quadruped:quadruped.checked,defenseNotes:Object.fromEntries(Object.entries(remarks).map(([key,el])=>[key,el.value])),
      alignment:alignment.value||null, ageCategory:ageCategory.value||null, faith:faith.value, gender:gender.value,
      age:age.value, height:height.value, weight:weight.value, languages:langs.selected, customLanguages:langs.custom,
      ethnicLanguage:ethnic?.value??p.ethnicLanguage,
      weapons:w.selected, customWeapons:w.custom, armor:ar.selected, customArmor:ar.custom,
      speeds:{...Object.fromEntries(move.map(({k,field})=>[k,field.valueAsNumber])),maneuverability:flight.value},
      senses:{inherit:inherit.checked,lowLight:low.checked,bright:bright.valueAsNumber,dim:dim.valueAsNumber,
        ...Object.fromEntries(ranges.map(({k,field})=>[k,field.valueAsNumber])),
        ...Object.fromEntries(flags.map(({k,field})=>[k,field.checked])),custom:splitTags(other.value)}
    },biography:biography.value.trim(),notes:notes.value.trim()};
  };
}

export function profileActions(sheet:Sheet) {
  const a=sheet.actor,expected=version(a);
  return {open:()=>open(sheet),saveText:async(key:"biography"|"notes",value:string)=>{
    const current=profileView(a);
    if (!current.valid) throw new LabError("Invalid");
    await save(sheet,a,expected,{profile:current.profile,biography:current.biography,notes:current.notes,[key]:value});
  }};
}
async function open(sheet:Sheet) {
  const a = sheet.actor;
  if (editors.has(sheet) || sheet.isEditable===false || !canEditProfile(a)) throw new LabError("Blocked");
  const expected = version(a), view = profileView(a);
  if (!view.valid) throw new LabError("Invalid");
  const dialog = new foundry.applications.api.DialogV2({
    window:{title:title(),resizable:true}, position:{width:Math.min(620,window.innerWidth-24)},
    content:'<section data-profile-editor></section>',modal:false,
    buttons:[{action:"close",type:"button",label:say("关闭","Close")}]
  });
  editors.set(sheet,dialog);
  dialog.addEventListener("close",()=>editors.delete(sheet),{once:true});
  try {
    await dialog.render({force:true});
    if (editors.get(sheet)!==dialog || !canEditProfile(a) || sheet.actor!==a) throw new LabError("Conflict");
    const root = dialog.element.querySelector<HTMLElement>("[data-profile-editor]")!;
    const read = editor(root,view);
    const submit = add(root,"button",say("保存档案","Save profile"));
    submit.dataset.profileSave = "";
    submit.type = "button";
    submit.addEventListener("click",async()=>{
      if (submit.disabled || editors.get(sheet)!==dialog) return;
      submit.disabled = true;
      try {
        await save(sheet,a,expected,read());
        await dialog.close({animate:false});
      } catch (error) { report(error); }
      finally { submit.disabled = false; }
    });
    dialog.setPosition({left:null,top:null});
  } catch (error) {
    editors.delete(sheet);
    await dialog.close({animate:false});
    throw error;
  }
}

export function initProfile():void {
  Hooks.on("preUpdateActor",(a,changes)=>{
    if (!game.user.isGM && touchesProfile(changes) && !isProfileUpdate(a,changes)) return false;
  });
  const guardDelta = (_:object,changes:object):false|void => {
    if (!game.user.isGM && touchesProfile(changes)) return false;
  };
  Hooks.on("preUpdateToken",guardDelta);
  Hooks.on("preUpdateActorDelta",guardDelta);
  const close = (sheet:Sheet) => { void editors.get(sheet)?.close({animate:false}).catch(report); };
  const recheck = () => { for (const sheet of editors.keys()) if (!canEditProfile(sheet.actor)) close(sheet); };
  Hooks.on("updateActor",recheck);
  Hooks.on("updateToken",recheck);
  for (const event of ["updateUser","deleteActor","updateCombatant","createCombatant","createCombat","updateCombat"] as const)
    Hooks.on(event,recheck);
  Hooks.on("closeCreatureSheet",close);
  Hooks.on("renderCreatureSheet",(sheet:Sheet,html)=>{
    html.querySelector("[data-reborn-profile]")?.remove();
    if (sheet.isEditable===false || !canEditProfile(sheet.actor)) return close(sheet);
    const header = html.querySelector<HTMLElement>(".window-header");
    const root = header ?? html.querySelector<HTMLElement>(".reborn-card");
    if (!root) return;
    const button = add(root,"button",say("档案","Profile"));
    button.type = "button";
    button.title = title();
    button.dataset.rebornProfile = "";
    if (header) {
      button.className = "header-control";
      header.insertBefore(button,header.querySelector(':scope > [data-action="close"]'));
    }
    button.addEventListener("click",()=>void open(sheet).catch(report));
  });
}
