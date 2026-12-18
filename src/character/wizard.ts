import { checkGM, scope } from "../lab/authority";
import { LabError } from "../lab/settlement";
import { turnWrite } from "../lab/turn";
import { commitInTurn } from "../economy/ledger";
import { confirm, esc, input, text, tr } from "../spells/display";
import { character, cn, inventory, label as t, projectSystem, stamp, write } from "./actor";
import type { Actor } from "./actor";
import { abilities, planLevel, choiceList, derive, dice, featSlots, jobs,
  mod, races, replacements, totals } from "./rules";
import type { Build, Job, Level, Overrides, Scores } from "./rules";
import { isGroup } from "./branches";
import { applySpecialties, specialties } from "../content/character";
import { growthLabel, skillLabel } from "../content/view";
import { adjustHero, wounds } from "../depth/wounds";
import { fight, modifiers } from "../depth/service";
import { bonuses } from "../spells/effects";
import { statuses } from "../lab/battle-state";
import { readyForPrivate } from "../lab/private-events";
import { skillModifier } from "../spells/cast";
import { followerPreview, occupied } from "../core/followers";
import { profile } from "../depth/health";
import { damagePenalty, snapshot } from "../depth/rules";
import { drainedLevels } from "./stature";
import type { Ruling } from "./house";
import { classes } from "../spells/schema";
import { approval, buildRefs, hint, restricted } from "../governance/changes";
import { decision } from "../governance/policy";
import { catalog } from "../content/catalog";
import { liveInput } from "../flow";
import { facts } from "../prereq/check";
import { context, selections, requirement } from "../prereq/context";
import { classEntries, type Extension } from "../governance/registry";
import { selection, usesChoice } from "./specialization";
import { filterChoices, filterControl } from "../prereq/selector";
import { admit, notice, strict } from "../prereq/admission";
import { admissions } from "../prereq/records";
import { advancementMax, bindBranches, fields, openGrowth, refreshSkills, refreshSummary, say, skillsForm, stage } from "./growth";
import { planBooks, rawBooks, spellPicker, WizardScribingLimit, type Learn } from "./growth-spells";
import type { Books } from "../spells/books";
import { manualReview } from "./loadout";
import { canUpgrade, initBirth as initCreation, planUpgrade, playerSourcesFor, pointCost, requestBirth, requestUpgrade, startingBag } from "./birth";
import { registerRequest, type Review } from "../ux/requests";
import { favored, racialReward, rewardReview } from "./fcb";
import { mountPicker } from "../picker";
import { bindBonuses, bindChoices, bindIdentity, extensionRow } from "./growth-pickers";
export { canUpgrade } from "./birth";

const featEntries=catalog.filter(r=>r.type==="feat");
const feats=featEntries.map(r=>r.contentId);
const combatFeats=featEntries.filter(e=>e.category==="combat").map(e=>e.contentId);

export function select(name:string,values:readonly string[],optional=false) {
  const check=decision();
  const kind=name==="race"?"race":name==="job"?"class":/^(feat\d+|bonusFeat)$/.test(name)?"feat":undefined;
  const inspect=kind==="feat" || name==="choice";
  return `<label>${t(name)}<select name="${name}"${inspect?" data-prereq":""}>${optional ? '<option value="">—</option>' : ""}
    ${values.map(v=>{
      const e=kind && catalog.find(r=>r.type===kind && r.key===v);
      const status=e && check(e);
      return `<option value="${esc(v)}"${inspect?` data-content-id="${esc(v)}"`:""}${status?.reason?` ${hint(status)}`:""}>${esc(kind==="feat"?growthLabel(v):t(v))}${status?.reason?" ⚠":""}</option>`;
    }).join("")}</select></label>`;
}

export function numeric(name:string,value:number|string,min=0,max=1000000,required=true) {
  return `<input type="number" name="${name}" min="${min}" max="${max}" value="${value}" ${required?"required":""}>`;
}

export function integer(value:unknown,min:number,max:number) {
  const n = Number(value);
  if ((typeof value!=="number" && typeof value!=="string") || !String(value).trim() ||
      !Number.isSafeInteger(n) || n<min || n>max) throw new LabError("InvalidNumber");
  return n;
}

function pick<T extends string>(list:readonly T[],v:unknown) {
  const chosen = list.find(k=>k===v);
  if (!chosen) throw new LabError("Invalid");
  return chosen;
}

const fcbKinds=["hp","skill","variant"] as const;
const interactive=()=>typeof foundry.applications.api.DialogV2==="function" && typeof window!=="undefined";
const boostHint=()=>say("请返回生命值与属性步骤，用「+」选择一项永久属性加值。",
  "Return to HP & abilities and choose one permanent ability increase with +.");
const woundHint=()=>say("仅受伤时生效的生命修正与升级后上限冲突。请 GM 先核定该修正，再升级；未改变生命值。",
  "A wounded-only HP change conflicts with the new maximum. Ask the GM to resolve it before advancing. HP is unchanged.");
function levelForm(b:Build,job:Job,options:Extension[]) {
  const next = b.steps.length+1;
  const rank = b.steps.filter(s=>s.job===job).length+1;
  const slots = featSlots(b,job);
  const choice = choiceList(job,rank).filter(id=>!b.steps.some(s=>s.choice===id));
  const bonus=job==="fighter" && (rank===1 || rank%2===0);
  const count = slots.general+Number(bonus);
  const favored=[...new Set(b.steps.filter(s=>s.fcb).map(s=>s.job))];
  const canFavor=favored.includes(job) || favored.length<(b.race==="halfElf"?2:1);
  const reward=racialReward(b.race,job);
  return stage(1,`<p><b>${t(job)} ${rank} · ${t("level")} ${next} · d${dice[job]}</b></p>
    ${next===1 ? `<p>${say("首级自动取满生命骰。","The first hit die is maximized automatically.")}</p>` :
    `<div class="growth-hp"><label>${say("生命骰方式","Hit die method")}<select name="dieMode">
      <option value="half">${say("取半 +1","Half +1")}</option><option value="roll">${say("投骰","Roll")}</option>
      <option value="manual">${say("手动填入","Manual")}</option></select></label>
      <label>${t("die")}${numeric("die",dice[job]/2+1,1,dice[job])}</label>
      <button type="button" data-growth-roll hidden>${say("投","Roll")} d${dice[job]}</button></div>`}
    <label>${say("天赋职业奖励（可选）","Favored class bonus (optional)")}<select name="fcb"${canFavor?"":" disabled"}>
      <option value="">${say("不选","None")}</option>
      <option value="hp">+1 HP</option><option value="skill">${say("+1 技能点","+1 skill rank")}</option>
      ${reward?`<option value="${reward.id}">APG · ${esc(say(reward.cn,reward.en))}</option>`:""}
      <option value="variant">${say("房规手填（GM 手裁）","House rule (GM adjudicates)")}</option></select></label>
    <small data-growth-reward hidden>${say("记录种族奖励，不自动应用；请 GM 核对选择及累积。","Racial reward recorded only; GM verifies targets and accumulated picks.")}</small>
    <p>${canFavor?say(`首次选奖励将锁定天赋职业${b.race==="halfElf"?"之一（半精灵可选两个）":""}；不选不锁定。`,
      `The first bonus sets ${b.race==="halfElf"?"one of your two half-elf favored classes":"your favored class"}; choosing none does not lock a class.`):
      say(`本次兼职无奖励；已选天赋职业：${favored.map(t).join("、")}。`,
        `No favored class bonus for this multiclass level. Already chosen: ${favored.map(t).join(", ")}.`)}</p>
    <label data-growth-note hidden>${say("变体备注（不自动应用规则）","Variant note (no automatic effects)")}
      <input name="fcbNote" maxlength="200"></label>
    ${next%4===0 ? `<div class="growth-boost"><span>${t("boost")} · ${say("用「+」选一项","Choose one with +")}</span><input type="hidden" name="boost" value="">
      <div class="growth-abilities" data-growth-abilities>${abilities.map(key=>
        `<div><span>${t(key)}</span><strong data-growth-score="${key}"></strong>
          <button type="button" data-growth-minus="${key}" aria-label="${t(key)} −">−</button>
          <button type="button" data-growth-plus="${key}" aria-label="${t(key)} +">+</button></div>`).join("")}</div></div>`:""}`)+
    stage(2,skillsForm(b,job))+stage(3,`${count || choice.length || options.length?filterControl():""}
    ${options.length?`<fieldset data-specializations><legend>${say("变体与职业选项","Archetypes & options")}</legend>
      <input type="hidden" name="specializations"><div data-picked-options></div>
      ${interactive()?"":`<input type="search" data-class-query placeholder="${say("搜索","Search")}">`}
      <div data-class-options></div>
      ${interactive()?"":`<button type="button" data-class-prev>‹</button><span data-class-count></span><button type="button" data-class-next>›</button>`}</fieldset>`:""}
    ${choice.length ? select("choice",choice) : ""}
    ${job==="wizard" && rank===1 ? `<label><input type="checkbox" name="specialist">${t("specialist")}</label>` : ""}
    ${job==="druid" && rank===1 ? `<label>${say("德鲁伊变体","Druid archetype")}<select name="archetype">
      <option value="">—</option>${Object.keys(replacements).map(k=>`<option value="${k}">${t(k)}</option>`).join("")}</select></label>` : ""}
    <p>${t("featAllowance")} ${slots.general} · ${t("fighterBonus")} <span data-fighter-count>${Number(slots.fighter)}</span></p>
    ${Array.from({length:slots.general},(_,i)=>select(`feat${i}`,feats,true)).join("")}
    ${bonus && (slots.fighter || options.length)?`<div data-fighter-feat>${select(`feat${slots.general}`,combatFeats,true)}</div>`:""}
    ${choice.includes("combatTrick") ? select("bonusFeat",combatFeats,true) : ""}
    ${count || choice.length || options.length || (job==="druid" && rank===1) || (job==="wizard" && rank===1)?"":`<p>${
      say("本级没有额外的专长或职业选项。","There are no extra feat or class choices at this level.")}</p>`}`)+
    stage(4,`<p>${say("点击法术可将其加入本次草稿，再点一次取消。不会自动预备或消耗法术位。",
      "Click a spell to queue it for this advancement; click again to remove it. Nothing is prepared and no slots are spent.")}</p>
      <div class="growth-spell-controls"><input type="search" data-growth-spell-query placeholder="${say("搜索法术","Search spells")}"
        aria-label="${say("搜索法术","Search spells")}">
        <select data-growth-school aria-label="${say("学派","School")}"></select>
        <select data-growth-circle aria-label="${say("环级","Spell level")}"></select>
        <button type="button" data-growth-clear-spells>${say("清空待加入法术","Clear queued spells")}</button></div>
      <div data-growth-spell-list aria-live="polite"></div>`);
}

function summary(b:Build,actor?:Actor) {
  const d = derive(b,actor ? inventory(actor,undefined,b) : startingBag(),actor?.system.rulings?.values);
  const step = b.steps.at(-1)!;
  const v = d.values;
  return [`${t(b.race)} · ${t(step.job)} ${d.levels[step.job]} · ${t("level")} ${d.level}`,
    abilities.map(k=>`${t(k)} ${d.score[k]}`).join(" · "),
    `HP ${advancementMax(d,actor?drainedLevels(actor):0)} · AC ${v.ac}/${v.touch}/${v.flat} · BAB ${v.bab} · CMB ${v.cmb} · CMD ${v.cmd}`,
    `${t("fort")} ${v.fort} · ${t("ref")} ${v.ref} · ${t("will")} ${v.will}`,
    [...d.taken,...d.features].map(growthLabel).join(" · "),step.exception?.reason ?? ""].join("\n");
}

function projected(b:Build,a?:Actor) {
  return a?context(a,b):facts(b,derive(b,startingBag()));
}

function choicesFrom(value:unknown,rows:Extension[]) {
  if (!value) return {};
  const ids=String(value).split(",");
  const choices=rows.filter(r=>ids.includes(r.contentId));
  if (choices.length!==ids.length) throw new LabError("Conflict");
  return {specializations:choices.map(selection)};
}
const featFields=["feat0","feat1","feat2","bonusFeat"] as const;
function skillFields(form:Record<string,unknown>,preview=false) {
  const branches:Record<string,string>={},ranks:Record<string,number>={};
  for (const [key,value] of Object.entries(form)) {
    if (!key.startsWith("r") || key==="race" || value==null || value==="") continue;
    const id=key.slice(1),label=form[`branch:${id}`];
    if (id in Object.prototype) throw new LabError("Invalid");
    if (Number(value)===0 && !label) continue;
    if (typeof label==="string" && isGroup(id.split(":")[0])) branches[id]=label;
    ranks[id]=preview?Number(value)||0:integer(value,0,20);
  }
  return {ranks,...(Object.keys(branches).length && {branches})};
}
function previewStep(root:HTMLElement,b:Build,job:Job,options:Extension[]) {
  const field=(name:string)=>root.querySelector<HTMLInputElement|HTMLSelectElement>(`[name="${name}"]`)?.value;
  const boost=abilities.find(key=>key===field("boost"));
  const value=field("fcb");
  const fcb=value?.startsWith("fcb-")?"variant":fcbKinds.find(key=>key===value);
  const paths=choicesFrom(field("specializations"),options);
  const {general,fighter}=featSlots(b,job,paths.specializations);
  const die=Number(field("die"));
  const pendingDie=b.steps.length>0 && (!Number.isInteger(die) || die<1 || die>dice[job]);
  const occupied=usesChoice(paths.specializations);
  const step:Level={job,die:pendingDie?dice[job]/2+1:b.steps.length?die:dice[job],choice:occupied?"":field("choice")??"",boost,fcb,...paths,
    specialist:root.querySelector<HTMLInputElement>("[name=specialist]")?.checked,
    variants:Object.keys(replacements).filter(k=>field("archetype")===k),
    ...skillFields(root.querySelector(".growth-skill-table")?fields(root):{},true),
    feats:featFields.flatMap(k=>(!fighter && k===`feat${general}` || k==="bonusFeat" && (occupied || field("choice")!=="combatTrick"))?[]:field(k)?[field(k)!]:[])};
  return {step,fighter,pendingDie};
}

function preview(root:HTMLElement,build:()=>Build,job:Job,options:Extension[],actor?:Actor) {
  const bonus=root.querySelector<HTMLElement>("[data-fighter-feat]");
  const slot=bonus?.querySelector<HTMLSelectElement>("select");
  const current=()=>{
    const b=build();
    const {step,fighter}=previewStep(root,b,job,options);
    try {
      const result=projected({...b,steps:[...b.steps,step]},actor);
      // Only change live fields after the tentative choices passed conflict checks.
      for (const name of ["choice","bonusFeat"]) {
        const field=root.querySelector<HTMLSelectElement>(`select[name="${name}"]`);
        if (!field) continue;
        field.disabled=usesChoice(step.specializations) || name==="bonusFeat" && step.choice!=="combatTrick";
        if (field.parentElement) field.parentElement.hidden=field.disabled;
      }
      if (bonus && slot) {
        bonus.hidden=slot.disabled=!fighter;
        if (fighter) {
          if (!slot.parentElement) bonus.querySelector("label")!.append(slot);
        } else {
          slot.value="";
          if (!interactive()) slot.remove();
        }
        root.querySelector("[data-fighter-count]")!.textContent=String(Number(fighter));
      }
      return result;
    }
    catch (error) {
      if (error instanceof LabError && error.code==="Manual") return null;
      if (!(error instanceof RangeError)) throw error;
      ui.notifications.warn(t(error.message));
      return null;
    }
  };
  filterChoices(root,current);
  if (interactive()) bindChoices(root,current,build());
  if (!options.length) return;
  const input=root.querySelector<HTMLInputElement>("[name=specializations]")!;
  const query=root.querySelector<HTMLInputElement>("[data-class-query]");
  const selected=new Set<string>(),size=12;
  const prev=root.querySelector<HTMLButtonElement>("[data-class-prev]")!,next=root.querySelector<HTMLButtonElement>("[data-class-next]")!;
  const list=root.querySelector<HTMLElement>("[data-class-options]")!,picked=root.querySelector<HTMLElement>("[data-picked-options]")!;
  const label=(r:Extension)=>`${r.classOption?.pool??"◆"} · ${(game.i18n.lang==="cn"?r.cn:r.en).name}`+
    (r.classOption?.slot==="choice"?say("（占用本级职业选择）"," (uses this level’s class choice)"):"");
  let page=0;
  let unmount:(()=>void)|undefined;
  const toggle=(id:string,on:boolean)=>{
    if (on) selected.delete(id);else selected.add(id);
    const old=input.value;
    input.value=[...selected].join(",");
    if (!on && !current()) {selected.delete(id);input.value=old;return;}
    input.dispatchEvent(new Event("change",{bubbles:true}));
  };
  const draw=()=>{
    const f=current(),qualified=root.querySelector<HTMLInputElement>("[data-qualified]")?.checked;
    const q=query?.value.trim().toLowerCase()??"";
    const rows=options.filter(r=>!selected.has(r.contentId) &&
      [r.contentId,r.en.name,r.cn.name,r.classOption?.pool].some(s=>s?.toLowerCase().includes(q)) &&
      (!qualified || Object.values(requirement(r.contentId,f)).every(notes=>!notes.length)));
    page=Math.max(0,Math.min(page,Math.ceil(rows.length/size)-1));
    const button=(r:Extension,on:boolean)=>{
      const el=root.ownerDocument.createElement("button");
      el.type="button";el.dataset.classOption=r.contentId;
      const status=requirement(r.contentId,f);
      el.textContent=`${on?"−":"+"} ${label(r)}${status.missing.length || status.manual.length?" ⚠":""}`;
      el.title=[...status.missing,...status.manual,...r.archetype?.replaces??[],(game.i18n.lang==="cn"?r.cn:r.en).description].join("\n");
      el.onclick=()=>toggle(r.contentId,on);
      return el;
    };
    picked.replaceChildren(...options.filter(r=>selected.has(r.contentId)).map(r=>button(r,true)));
    if (!query) {
      unmount?.();
      unmount=mountPicker(list,{title:say("变体和职业子项","Archetypes and class options"),rows:rows.map(r=>extensionRow(r,f))},
        value=>toggle(value.id,false));
      return;
    }
    list.replaceChildren(...rows.slice(page*size,page*size+size).map(r=>button(r,false)));
    prev.disabled=!page;next.disabled=(page+1)*size>=rows.length;
    root.querySelector("[data-class-count]")!.textContent=` ${page+1} / ${Math.max(1,Math.ceil(rows.length/size))} · ${rows.length} ${game.i18n.lang==="cn"?"项":"results"} `;
  };
  if (query) {
    prev.onclick=()=>{page--;draw();};next.onclick=()=>{page++;draw();};
    query.oninput=()=>{page=0;draw();};
  }
  root.addEventListener("change",draw);
  draw();
}

function dailyState(actor:Actor,books?:Books) {
  const raw = actor.toObject().system;
  return JSON.stringify([books??raw.spellSlots,raw.lastRest,raw.extensions,raw.rulings]);
}

function identityForm(prior:Build|undefined,actor?:Actor,preferred?:Job) {
  return (prior ? `<strong>${esc(actor!.name)} · ${t("level")} ${prior.steps.length}</strong>` :
    `<label>${t("name")}<input name="name" maxlength="100" required></label>${select("race",races)}
    ${select("flexible",abilities)}<small>${t("baseHint")}</small>
    ${game.user.isGM?"":`<small>${say("基础属性 3–18；超出 25 点购点范围需 GM 核对。",
      "Base scores 3–18. Rolls outside a 25-point buy require GM review.")}</small>`}
    <div class="growth-abilities">${abilities.map(k=>`<label>${t(k)}${game.user.isGM?numeric(k,10,1,50):numeric(k,10,3,18)}</label>`).join("")}</div>
    ${interactive()?`<div class="growth-score-tools"><output data-growth-cost></output>
      <button type="button" data-growth-roll-scores>${say("投六项 · 4d6 取高三","Roll all · 4d6 keep highest 3")}</button></div>`:""}`)+
    select("job",preferred?[preferred,...jobs.filter(job=>job!==preferred)]:jobs);
}

function bindScores(root:HTMLElement) {
  const roll=root.querySelector<HTMLButtonElement>("[data-growth-roll-scores]");
  if (!roll) return;
  const scores=abilities.map(k=>root.querySelector<HTMLInputElement>(`[name="${k}"]`)!);
  const cost=root.querySelector<HTMLOutputElement>("[data-growth-cost]")!;
  const refresh=()=>{
    const amount=pointCost(Object.fromEntries(abilities.map((k,i)=>[k,scores[i].valueAsNumber])) as Scores);
    cost.value=`${say("购点","Point buy")}: ${Number.isFinite(amount)?`${amount} / 25`:say("范围外","Out of range")}`;
  };
  root.addEventListener("input",refresh);
  refresh();
  roll.onclick=async()=>{
    if (roll.disabled) return;
    roll.disabled=true;
    try {
      const prior=scores.map(s=>s.value);
      const results=await Promise.all(scores.map(async()=>{
        const dice=await new foundry.dice.Roll("4d6kh3").evaluate({allowInteractive:false});
        return integer(dice.total,3,18);
      }));
      if (!root.isConnected || scores.some((s,i)=>s.value!==prior[i])) return;
      scores.forEach((s,i)=>{s.value=String(results[i]);});
      scores[0].dispatchEvent(new Event("input",{bubbles:true}));
    } catch {
      ui.notifications.warn(say("投骰失败，可重试或手动输入。","Roll failed. Try again or enter scores manually."));
    } finally {roll.disabled=false;}
  };
}

function identity(first:Record<string,unknown>,prior:Build|undefined,actor?:Actor,draft=false) {
  const job = pick(jobs,first.job);
  const name = actor?.name ?? String(first.name??"").trim();
  if (!draft && (!name || name.length>100)) throw new LabError("Invalid");
  const score=(k:string)=>{
    if (draft && (!first[k] || Number(first[k])<1 || Number(first[k])>50 || !Number.isInteger(Number(first[k])))) return 10;
    return integer(first[k],1,50);
  };
  const build:Build = prior ?? {version:1,race:pick(races,first.race),flexible:pick(abilities,first.flexible),
    scores:Object.fromEntries(abilities.map(k=>[k,score(k)])) as Scores,steps:[]};
  return {name,job,build};
}

const classRank=(build:Build,job:Job)=>build.steps.filter(s=>s.job===job).length+1;
function classOptions(build:Build,job:Job) {
  return classEntries(job,classRank(build,job)).filter(r=>!build.steps.some(s=>
    s.specializations?.some(v=>v.contentId===r.contentId)));
}
function levelStep(build:Build,job:Job,form:Record<string,unknown>,options:Extension[]):Level {
  const rank=classRank(build,job);
  const live=new Set(classEntries(job,rank));
  const standard=typeof form.fcb==="string" && form.fcb.startsWith("fcb-")?form.fcb:undefined;
  const fcbId=standard??(form.fcbId?String(form.fcbId):undefined);
  const fcb=standard?"variant":form.fcb?pick(fcbKinds,form.fcb):undefined;
  const fcbNote=form.fcb==="variant"?String(form.fcbNote??"").trim():"";
  const paths=choicesFrom(form.specializations,options.filter(r=>live.has(r)));
  const occupied=usesChoice(paths.specializations);
  return {
    ...paths,
    job,die:build.steps.length ? integer(form.die,1,dice[job]) : dice[job],
    ...skillFields(form),
    variants:Object.keys(replacements).filter(k=>form.archetype===k || form[k]===true),
    feats:featFields.flatMap(k=>form[k] && !(occupied && k==="bonusFeat") ? [pick(feats,form[k])] : []),
    choice:occupied?"":String(form.choice??""),...(form.boost ? {boost:pick(abilities,form.boost)} : {}),
    ...favored(build.race,job,{fcb,fcbId,fcbNote:fcbNote||undefined}),
    ...(form.specialist===true ? {specialist:true} : {})
  };
}

function forecast(build:Build,next:Build,actor?:Actor) {
  const bag=actor?inventory(actor,undefined,next):startingBag(), overrides=actor?.system.rulings?.values;
  const after=derive(next,bag,overrides);
  const shift=bag.form?.conType==="enhancement"?Math.max(0,bag.form.con-Math.max(after.worn.con,bag.boosts?.con??0)):bag.form?.con??0;
  const conScore=shift && after.baseScore.con===1
    ?derive(next,{...bag,form:{...bag.form!,con:0}},overrides).baseScore.con:after.baseScore.con-shift;
  const con=mod(Math.max(0,conScore-(bag.abilityDrain?.con??0)))-damagePenalty(bag,"con");
  return {before:derive(build,actor?inventory(actor):bag,overrides),after,con};
}

function bindHealth(root:HTMLElement,job:Job) {
  const mode=root.querySelector<HTMLSelectElement>("[name=dieMode]");
  const die=root.querySelector<HTMLInputElement>("[name=die]");
  const roll=root.querySelector<HTMLButtonElement>("[data-growth-roll]");
  if (mode && die && roll) {
    const half=String(dice[job]/2+1);
    let manual=half,rolled="",pending=false;
    const set=()=>{
      roll.hidden=mode.value!=="roll";
      roll.disabled=pending;
      die.readOnly=mode.value!=="manual";
      die.value=mode.value==="manual"?manual:mode.value==="roll"?rolled:half;
    };
    mode.addEventListener("change",set);
    die.addEventListener("input",()=>{if (mode.value==="manual") manual=die.value;});
    roll.onclick=async()=>{
      if (pending) return;
      pending=true;rolled="";set();
      die.dispatchEvent(new Event("change",{bubbles:true}));
      try {
        const result=await new foundry.dice.Roll(`1d${dice[job]}`).evaluate({allowInteractive:false});
        rolled=String(integer(result.total,1,dice[job]));
      } catch {
        ui.notifications.warn(say("投骰失败，可重试或手动输入。","Roll failed. Try again or enter a result manually."));
      } finally {
        pending=false;set();
        die.dispatchEvent(new Event("change",{bubbles:true}));
      }
    };
    set();
  }
  const boost=root.querySelector<HTMLInputElement>("[name=boost]");
  const fcb=root.querySelector<HTMLSelectElement>("[name=fcb]")!;
  const note=root.querySelector<HTMLElement>("[data-growth-note]")!;
  const reward=root.querySelector<HTMLElement>("[data-growth-reward]");
  const refresh=()=>{
    note.hidden=fcb.value!=="variant";
    if (reward) reward.hidden=!fcb.value.startsWith("fcb-");
    for (const button of root.querySelectorAll<HTMLButtonElement>("[data-growth-plus],[data-growth-minus]")) {
      const isPlus=button.dataset.growthPlus!==undefined;
      const selected=boost?.value===(button.dataset.growthPlus??button.dataset.growthMinus);
      button.disabled=isPlus?selected:!selected;
      if (isPlus) button.setAttribute("aria-pressed",String(selected));
    }
  };
  for (const button of root.querySelectorAll<HTMLButtonElement>("[data-growth-plus],[data-growth-minus]")) {
    button.onclick=()=>{
      boost!.value=button.dataset.growthPlus??"";
      refresh();
      boost!.dispatchEvent(new Event("change",{bubbles:true}));
    };
  }
  fcb.onchange=refresh;
  refresh();
}

export async function wizard(actor?:Actor) {
  return openWizard(actor,actor?.system.build?.steps.at(-1)?.job);
}

export async function wizardForClass(actor:Actor,job:Job) {
  return openWizard(actor,pick(jobs,job));
}

async function openWizard(actor?:Actor,preferred?:Job) {
  if (game.user.isGM) checkGM();
  else if (actor && !canUpgrade(actor)) throw new LabError("Blocked");
  const prior = actor?.system.build??undefined;
  if (actor && !prior) throw new LabError("Invalid");
  const before = actor && stamp(actor);
  const title = t(prior?"upgrade":"create"), intro=identityForm(prior,actor,preferred);
  const submit=(who:ReturnType<typeof identity>,form:Record<string,unknown>,options:Extension[],picked:Learn[]=[])=>
    submitLevel(title,who,form,options,picked,actor,before);
  if (!interactive()) {
    const first=await input(title,intro);
    if (!first) return;
    const who=identity(first,prior,actor), {build,job}=who, options=classOptions(build,job);
    const form=await liveInput(title,levelForm(build,job,options).replaceAll(/(<section data-growth-stage="\d") hidden/g,"$1"),
      tr("next"),root=>{
        bindBranches(root,build,job,actor);
        preview(root,()=>build,job,options,actor);
        if ((build.steps.length+1)%4===0) bindHealth(root,job);
      });
    if (form) await submit(who,form,options);
    return;
  }
  await openGrowth(title,intro,(root,dirty)=>{
    const first=root.querySelector<HTMLElement>("[data-growth-stage='0']")!;
    bindIdentity(first,prior);
    bindScores(first);
    const left=root.querySelector<HTMLElement>("[data-growth-summary]")!;
    const body=root.querySelector<HTMLElement>("[data-growth-body]")!;
    const status=root.querySelector<HTMLElement>("[data-growth-message]")!;
    const stored=rawBooks(actor);
    const drafts=new Map<string,{node:HTMLElement;build:Build;options:Extension[];spells:ReturnType<typeof spellPicker>}>();
    let current:ReturnType<typeof drafts.get>;
    const message=(value:string)=>{status.textContent=value;status.hidden=!value;};
    const update=(page:number,force=false)=>{
      const {build,job}=identity(fields(first),prior,actor,true);
      const key=`${build.race}:${job}`;
      let draft=drafts.get(key);
      if (!draft) {
        const node=root.ownerDocument.createElement("div");
        node.dataset.growthLevel="";
        const options=classOptions(build,job);
        node.innerHTML=levelForm(build,job,options);
        const spells=spellPicker(node,stored,dirty);
        node.querySelector<HTMLButtonElement>("[data-growth-clear-spells]")!.onclick=()=>spells.clear();
        draft={node,build,options,spells};drafts.set(key,draft);
        const state=draft;
        bindBranches(node,build,job,actor);
        bindBonuses(node,build,job);
        preview(node,()=>state.build,job,options,actor);
        bindHealth(node,job);
      }
      const eligibilityChanged=build.flexible!==draft.build.flexible ||
        abilities.some(key=>build.scores[key]!==draft.build.scores[key]);
      draft.build=build;
      if (eligibilityChanged) draft.node.dispatchEvent(new Event("change"));
      if (current!==draft) {
        current=draft;
        body.replaceChildren(draft.node);
        for (const panel of draft.node.querySelectorAll<HTMLElement>("[data-growth-stage]"))
          panel.hidden=Number(panel.dataset.growthStage)!==page;
      }
      const {step,pendingDie}=previewStep(draft.node,build,job,draft.options);
      try {
        const next={...build,steps:[...build.steps,step]};
        const {before,after,con}=forecast(build,next,actor);
        const cap=refreshSummary(left,build,step,before,after,con,pendingDie,actor?drainedLevels(actor):0);
        if (actor) {
          const max=advancementMax(after,drainedLevels(actor));
          const hp={...actor.system.hp,value:actor.system.hp.value+max-actor.system.hp.max,max};
          applySpecialties(after,specialties(actor),build.race==="human");
          const future=projectSystem(actor,{build:next,hp});
          adjustHero(after,wounds(future,max).penalty);
          if (page===2 && (!game.combat?.started || readyForPrivate(game.combat))) {
            // The projected actor has a different identity. Keep the original
            // combatant for grants, but net them against the proposed build.
            const battle=fight(actor);
            const effects=battle?{
              list:bonuses(battle.c,{...battle.p,id:battle.p.id,token:battle.p.token,actor:future}).filter(b=>b.stat!=="guidance"),
              conditions:statuses(battle.c,battle.p.id)
            }:modifiers(future,true);
            for (const skill of after.ranks) skill.total+=skillModifier(skill,effects.list,effects.conditions);
          }
        }
        refreshSkills(draft.node,cap,after);
        if (page===4) draft.spells.refresh(before,after,force);
      } catch (error) {
        if (error instanceof LabError && error.code==="Manual") {left.textContent=woundHint();return;}
        if (!(error instanceof RangeError)) throw error;
        left.textContent=say("请修正当前成长选项以显示概要。","Fix the current advancement choices to see the preview.");
      }
      return draft;
    };
    const prepare=()=>{
      if (first.querySelector<HTMLButtonElement>("[data-growth-roll-scores]")?.disabled) return false;
      const data=fields(first);
      const invalid=[...first.querySelectorAll<HTMLInputElement|HTMLSelectElement>("input, select")].find(el=>!el.validity.valid);
      if (invalid) {invalid.reportValidity();return false;}
      try {identity(data,prior,actor);return true;}
      catch {
        message(say("请填写角色名和合法的起始属性。","Enter a character name and valid starting ability scores."));
        return false;
      }
    };
    return {prepare,refresh:update,save:async()=>{
      const who=identity(fields(first),prior,actor);
      const draft=update(4,true);
      if (!draft) {message(woundHint());return false;}
      if (!draft.spells.valid()) {
        message(say("可选法术已变。请清空后重新选择。","Spell choices have changed. Clear the queue and choose again."));
        return false;
      }
      const form=fields(draft.node);
      if (form.dieMode==="roll" && !form.die || form.die!==undefined &&
          (!Number.isInteger(Number(form.die)) || Number(form.die)<1 || Number(form.die)>dice[who.job])) {
        message(say("请返回生命值步骤投骰或填写合法的骰值。","Return to HP and roll or enter a valid hit die result."));
        return false;
      }
      if (form.fcb==="variant" && /[\p{C}<>]/u.test(String(form.fcbNote??""))) {
        message(say("请返回生命值步骤检查变体备注；不能包含控制字符或尖括号。",
          "Return to HP and check the variant note; control characters and angle brackets are not allowed."));
        return false;
      }
      if ((who.build.steps.length+1)%4===0 && !form.boost) {
        message(boostHint());
        return false;
      }
      for (const field of draft.node.querySelectorAll<HTMLInputElement>("[data-growth-skill] input")) {
        if (!field.validity.valid) {
          message(say("请返回技能步骤，修正超过上限或不是整数的阶数。",
            "Return to Skills and correct any over-cap or non-integer ranks."));
          return false;
        }
      }
      return submit(who,form,draft.options,draft.spells.selected());
    }};
  },!!actor);
}

async function submitLevel(title:string,{name,job,build}:ReturnType<typeof identity>,form:Record<string,unknown>,
  options:Extension[],picked:Learn[],actor?:Actor,expected?:string) {
  if (game.user.isGM) checkGM();
  else if (actor && !canUpgrade(actor)) throw new LabError("Blocked");
  if ((build.steps.length+1)%4===0 && !form.boost) {
    ui.notifications.warn(boostHint());
    return false;
  }
  const step=levelStep(build,job,form,options);
  return submitStep(title,name,build,step,picked,actor,expected);
}

export function initBirth() {
  initCreation();
  registerRequest("upgrade",async (data,review)=>{
    if (!review.manual) return;
    const {actor,build,step,picked}=planUpgrade(data,review.user);
    await submitStep(`${t("upgrade")} · ${review.user.name}`,actor.name,build,step,picked,actor,stamp(actor),{...review,data});
  },false);
}

async function submitStep(title:string,name:string,build:Build,step:Level,picked:Learn[],actor?:Actor,expected?:string,
                          review?:Review & {data:unknown}) {
  if (actor && step.branches && specialties(actor).some(r=>Object.hasOwn(step.branches!,r.id)))
    throw new LabError("Duplicate");
  let next:Build;
  const books=rawBooks(actor);
  const plan=()=>{
    const {before,after}=forecast(build,next,actor);
    return planBooks(before,after,books,picked);
  };
  let spellPlan:ReturnType<typeof plan>;
  try {next=planLevel(build,step);spellPlan=plan();}
  catch (error) {
    if (error instanceof LabError && error.code==="Manual" && !review) {
      ui.notifications.warn(woundHint());
      return false;
    }
    if (error instanceof RangeError) {
      if (review) throw new LabError("Invalid");
      ui.notifications.warn(error instanceof WizardScribingLimit?error.message:t(error.message));return false;
    }
    throw error;
  }
  const worldRules=JSON.stringify(startingBag().rules);
  if (!game.user.isGM && !actor) {
    if (build.steps.length) throw new LabError("Blocked");
    return requestBirth(name,build,step,picked);
  }
  const learned=spellPlan?.learned??[];
  const manual=actor?manualReview(actor,build,next):[];
  const ids=[...selections(next),...learned.map(p=>p.spell.id)];
  const {after}=forecast(build,next,actor);
  const detail=[name,summary(next,actor),
    `d${dice[step.job]}: ${step.die}${step.boost?` · ${t(step.boost)} +1`:""}`,
    rewardReview(build,step),
    step.variants.map(t).join(" · "),
    after.ranks.filter(s=>Object.hasOwn(step.ranks,s.id)).map(s=>`${skillLabel(s)} +${step.ranks[s.id]}`).join(" · "),
    learned.length && `${say("加入法术书","Add to spellbooks")}: ${learned.map(p=>`${text(p.spell).name} (${p.key})`).join(" · ")}`,
    manual.length && `${say("力量修正值跨档；这些手填旧方案需要人工复核","Strength modifier changed; review these manual attack schemes")}: ${manual.join(" · ")}`];
  if (!game.user.isGM) {
    if (!actor || !expected || review) throw new LabError("Blocked");
    return requestUpgrade(actor,expected,step,picked,detail.filter(Boolean).join("\n"));
  }
  checkGM();
  const sources=()=>{
    const refs=[...buildRefs({...next,steps:[step]}).filter(r=>!actor || r.use!=="race"),...(spellPlan?.refs??[])];
    const player=review && playerSourcesFor(refs,review.user);
    const notes=review?notice(ids,projected(next,actor)):[];
    return {refs,notes,key:JSON.stringify([restricted(refs),player,notes,review && strict()])};
  };
  const initial=sources();
  const policy=await approval(initial.refs);
  if (!policy) return false;
  if (!await confirm(title,[...detail,...initial.notes].filter(Boolean).join("\n"))) return false;
  const verify=()=>{
    if (review) {
      review.verify();
      const live=planUpgrade(review.data,review.user);
      if (live.actor!==actor || JSON.stringify(live.step)!==JSON.stringify(step) ||
          live.picked.some((p,i)=>picked[i]?.spell!==p.spell)) throw new LabError("Conflict");
    }
    if (sources().key!==initial.key || JSON.stringify(plan()?.book)!==JSON.stringify(spellPlan?.book))
      throw new LabError("Conflict");
  };
  if (review) verify();
  let saved=false;
  await admit(actor,ids,projected(next,actor),async permit=>{
    const options={...policy,...permit};
    await saveLevel(next,actor,expected,name,worldRules,options,spellPlan?.book,verify,review?.message.id);
    saved=true;
  });
  return saved;
}

function bookPatch(before:Books,after:Books) {
  const patch:Record<string,unknown>={};
  for (const key of new Set([...Object.keys(before),...Object.keys(after)])) {
    const row=after[key];
    if (!row) {
      patch[`system.spellSlots.-=${key}`]=null;
    } else {
      // Growth only changes known spells; retain exact snapshot restoration for older undo entries.
      if (JSON.stringify({...before[key],known:row.known})!==JSON.stringify(row)) return {"system.==spellSlots":after};
      if (JSON.stringify(before[key]?.known)!==JSON.stringify(row.known))
        patch[`system.spellSlots.${key}.${row.known===undefined?"-=known":"known"}`]=row.known??null;
    }
  }
  return patch;
}

async function saveLevel(next:Build,actor:Actor|undefined,before:string|undefined,name:string,
                         worldRules:string,options:import("../prereq/admission").Approval,book:Books|undefined,validateBooks:()=>void,request?:string) {
  const bookAfter=book && JSON.stringify(book);
  if (!actor || !before) {
    await turnWrite(async()=>{
      checkGM();
      if (worldRules!==JSON.stringify(startingBag().rules)) throw new LabError("Conflict");
      validateBooks();
      const {rebornActorId,...permit}=options;
      const created = await foundry.documents.Actor.create({name,type:"character",ownership:{default:0},
        ...(rebornActorId && {_id:rebornActorId}),prototypeToken:{actorLink:true},
        system:{build:next,hp:{value:derive(next,startingBag()).values.hp},...(book && {spellSlots:book})}},
        rebornActorId?{...permit,keepId:true}:permit);
      if (!created || rebornActorId && created.id!==rebornActorId || created.system.build?.steps.length!==1 ||
          created.system.hp.max!==created.system.hp.value || bookAfter!==undefined && JSON.stringify(rawBooks(created))!==bookAfter) {
        throw new LabError("Uncertain");
      }
      await created.sheet.render({force:true});
    });
    return;
  }
  const expectedMax=advancementMax(forecast(actor.system.build!,next,actor).after,drainedLevels(actor));
  await write(actor,before,()=>{
    validateBooks();
    const hp=actor.system.hp.value;
    const cap=advancementMax(forecast(actor.system.build!,next,actor).after,drainedLevels(actor));
    if (cap!==expectedMax) throw new LabError("Conflict");
    const after=hp+cap-actor.system.hp.max;
    const prior=actor.getFlag(scope,"prereqApproval");
    const bookBefore=book===undefined?undefined:rawBooks(actor);
    next.steps.at(-1)!.undo = {hp,after,daily:dailyState(actor,book),approvals:prior==null?null:admissions.parse(prior),
      ...(bookBefore && {bookBefore,bookAfter}),
      ...(options.rebornPrereq && {grantRef:options.rebornPrereq})};
    return {"system.build.steps":next.steps,"system.hp.value":after,...(book && bookBefore && bookPatch(bookBefore,book))};
  },()=>actor.system.hp.max===expectedMax && actor.system.hp.value===next.steps.at(-1)?.undo?.after && JSON.stringify(actor.system.build?.steps)===JSON.stringify(next.steps) &&
      (bookAfter===undefined || JSON.stringify(rawBooks(actor))===bookAfter),options,
    request?()=>commitInTurn("routine",request,()=>({summary:name,steps:[],validateStep:validateBooks})):undefined);
}

function hpNotice(a:Actor,after:Actor) {
  const before=snapshot(a), next=snapshot(after);
  const initial=profile(a,before).status,final=profile(after,next).status;
  const warnings:string[]=[];
  if (initial!=="dead") {
    if (before.hp>0 && next.hp<=0 || before.hp===0 && next.hp<0)
      warnings.push(cn()?"警告：达到或跌破 0 HP":"Warning: reaches or drops below 0 HP");
    if (final==="dead") warnings.push(cn()?"警告：达到死亡线":"Warning: reaches the death threshold");
  }
  return `${a.name} · HP ${before.hp} → ${next.hp}${warnings.map(w=>` · ${w}`).join("")}`;
}

export async function revert(actor:Actor) {
  checkGM();
  const b = actor.system.build;
  const last = b?.steps.at(-1);
  const saved = last?.undo;
  if (!b || b.steps.length<2 || !saved || actor.system.hp.value!==saved.after ||
      saved.daily!==dailyState(actor) || (saved.bookAfter===undefined)!==(saved.bookBefore===undefined) ||
      saved.bookAfter!==undefined && JSON.stringify(rawBooks(actor))!==saved.bookAfter) throw new LabError("Conflict");
  const before = stamp(actor);
  const steps=b.steps.slice(0,-1),next={...b,steps};
  const followers=()=>[...game.actors].filter(a=>a.type==="npc" && !a.isToken && !a.system.build &&
    (a.system.masterLink??a.system.bond)?.master===actor.id);
  const pets=followers();
  const prior = pets.map(p=>stamp(p));
  const notice=()=>{
    const future=projectSystem(actor,{build:next,hp:{...actor.system.hp,value:saved.hp}});
    const max=advancementMax(character(future),drainedLevels(actor));
    return [hpNotice(actor,future),...pets.map(p=>{
      const {value,masterLink,bond,suspended}=followerPreview(p,future,max);
      const preview=projectSystem(p,{masterLink,bond,hp:{...p.system.hp,value}});
      return hpNotice(p,preview)+(suspended?` · ${t("suspended")}`:"")+
        (occupied(p,actor)?(cn()?" · 战斗结束后同步":" · Sync deferred until after combat"):"");
    })].join("\n");
  };
  const expectedNotice=notice();
  const bookNotice=saved.bookBefore===undefined?"":`\n${say("法术书将恢复到升级前。","Spellbooks will be restored to their pre-level state.")}`;
  if (!await confirm(t("revert"),`${summary(next,actor)}\n${expectedNotice}${bookNotice}`)) return;
  let approvals:typeof saved.approvals;
  await write(actor,before,()=>{
    const live=followers();
    if (live.length!==pets.length || live.some((p,i)=>p!==pets[i] || stamp(p)!==prior[i]) ||
        notice()!==expectedNotice) throw new LabError("Conflict");
    const patch:Record<string,unknown>={"system.build.steps":steps,"system.hp.value":saved.hp};
    if (saved.bookBefore!==undefined) Object.assign(patch,bookPatch(rawBooks(actor),saved.bookBefore));
    if (!saved.grantRef || saved.approvals===undefined) return patch;
    // Approval flags are not part of stamp(). Read them only after acquiring the writer lock.
    const current=admissions.parse(actor.getFlag(scope,"prereqApproval")??{});
    for (const [key,grant] of Object.entries(current)) {
      if (typeof grant==="string" || grant.actor!==actor.uuid || grant.ref!==saved.grantRef) continue;
      if (saved.approvals?.[key]) current[key]=saved.approvals[key];
      else delete current[key];
    }
    approvals=Object.keys(current).length?current:null;
    patch[`flags.${scope}.${approvals?"==":"-="}prereqApproval`]=approvals;
    return patch;
  },()=>actor.system.hp.value===saved.hp && JSON.stringify(actor.system.build?.steps)===JSON.stringify(steps) &&
      (saved.bookBefore===undefined || JSON.stringify(rawBooks(actor))===JSON.stringify(saved.bookBefore)) &&
      (approvals===undefined || JSON.stringify(actor.getFlag(scope,"prereqApproval")??null)===JSON.stringify(approvals)));
}

export async function overrideStats(actor:Actor) {
  checkGM();
  const before = stamp(actor);
  const d = character(actor);
  const prior = actor.system.rulings;
  const slots = Object.keys(actor.system.spellSlots);
  const row = (key:string,name:string,current:number,amount:number|undefined,adjust:boolean) =>
    `<label>${esc(name)} (${current})<select name="mode_${key}"><option value="set">${t("set")}</option>
      <option value="adjust" ${adjust?"selected":""}>${t("adjust")}</option></select>
      ${numeric(key,amount??"",-999,9999,false)}</label>`;
  const data = await input(t("override"),`<p>${t("overrideHint")}</p>`+totals.map(k=>
    row(k,t(k),d.values[k],prior?.values[k]??prior?.adjustments?.[k],prior?.adjustments?.[k]!=null)
  ).join("")+slots.map(k=>{
    const [book,level] = k.split("-");
    return row(k,`${tr(book)} ${level}`,actor.system.spellSlots[k].capacity,prior?.slots?.[k]?.amount,prior?.slots?.[k]?.mode==="adjust");
  }).join("")+`<label>${t("reason")}<input name="reason" value="${esc(prior?.reason??"")}" maxlength="250"></label>`);
  if (!data) return;
  const values:Overrides = {};
  const adjustments:Overrides = {};
  const capacities:NonNullable<Ruling["slots"]> = {};
  for (const k of totals) if (data[k]!=null && data[k]!=="") {
    if (data[`mode_${k}`]==="adjust") adjustments[k] = integer(data[k],-999,999);
    else values[k] = integer(data[k],k==="hp"?1:k==="speed"?0:-999,9999);
  }
  for (const k of slots) if (data[k]!=null && data[k]!=="") {
    if (!classes.some(c=>k.startsWith(`${c}-`))) throw new LabError("Invalid");
    const mode = data[`mode_${k}`]==="adjust"?"adjust":"set";
    capacities[k] = {mode,amount:integer(data[k],mode==="set"?0:-99,99)};
  }
  const reason = String(data.reason??"").trim();
  const active = [values,adjustments,capacities].some(group=>Object.keys(group).length);
  if (active && !reason) return ui.notifications.warn(t("reason"));
  const ruling = active ? {values,adjustments,slots:capacities,reason,gm:game.user.id} : null;
  await write(actor,before,{"system.==rulings":ruling},()=>JSON.stringify(actor.system.rulings)===JSON.stringify(ruling));
}
