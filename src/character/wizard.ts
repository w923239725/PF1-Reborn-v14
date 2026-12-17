import { checkGM, scope } from "../lab/authority";
import { LabError } from "../lab/settlement";
import { turnWrite } from "../lab/turn";
import { confirm, esc, input } from "../spells/display";
import { character, cn, inventory, label as t, stamp, write } from "./actor";
import type { Actor } from "./actor";
import { abilities, planLevel, allowance, choiceList, derive, dice, featSlots, jobs,
  races, replacements, totals } from "./rules";
import type { Build, Job, Level, Overrides, Scores } from "./rules";
import { skills } from "./skills";
import { growthLabel, skillLabel } from "../content/view";
import { followerPreview, occupied } from "../core/followers";
import { profile } from "../depth/health";
import { snapshot } from "../depth/rules";
import { drainedLevels } from "./stature";
import type { Ruling } from "./house";
import { sourceRules } from "./house";
import { emptyBag } from "./rules";
import { classes } from "../spells/schema";
import { tr } from "../spells/display";
import { approval, buildRefs, hint } from "../governance/changes";
import { decision } from "../governance/policy";
import { catalog } from "../content/catalog";
import { liveInput } from "../flow";
import { facts } from "../prereq/check";
import { context, selections, requirement } from "../prereq/context";
import { classEntries, type Extension } from "../governance/registry";
import { selection } from "./specialization";
import { filterChoices, filterControl } from "../prereq/selector";
import { admit } from "../prereq/admission";
import { admissions } from "../prereq/records";

const feats=catalog.filter(r=>r.type==="feat").map(r=>r.contentId);

export function select(name:string,values:readonly string[],optional=false) {
  const check=decision();
  const kind=name==="race"?"race":name==="job"?"class":/^(feat\d+|bonusFeat)$/.test(name)?"feat":undefined;
  const inspect=kind==="feat" || name==="choice";
  return `<label>${t(name)}<select name="${name}"${inspect?" data-prereq":""}>${optional ? '<option value="">—</option>' : ""}
    ${values.map(v=>{
      const e=kind && catalog.find(r=>r.type===kind && r.key===v);
      const status=e && check(e);
      return `<option value="${esc(v)}"${inspect?` data-content-id="${esc(v)}"`:""}${status?.reason?` ${hint(status)} ${game.user.isGM?"":"disabled"}`:""}>${esc(kind==="feat"?growthLabel(v):t(v))}</option>`;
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

function levelForm(b:Build,job:Job,options:Extension[]) {
  const next = b.steps.length+1;
  const rank = b.steps.filter(s=>s.job===job).length+1;
  const slots = featSlots(b,job);
  const choice = choiceList(job,rank);
  const bonus=job==="fighter" && (rank===1 || rank%2===0);
  const count = slots.general+Number(bonus);
  return `<b>${t(job)} ${rank} · ${t("level")} ${next} · d${dice[job]}</b>
    ${next===1 ? "" : `<label>${t("die")}${numeric("die",dice[job]/2+1,1,dice[job])}</label>`}
    ${next%4===0 ? select("boost",abilities) : ""}
    ${count || choice.length || options.length?filterControl():""}
    ${options.length?`<fieldset data-specializations><legend>变体与职业选项 / Archetypes & options</legend>
      <input type="search" data-class-query placeholder="搜索 / Search"><input type="hidden" name="specializations">
      <div data-picked-options></div><div data-class-options></div>
      <button type="button" data-class-prev>‹</button><span data-class-count></span><button type="button" data-class-next>›</button></fieldset>`:""}
    ${choice.length ? select("choice",choice) : ""}
    ${job==="wizard" && rank===1 ? `<label><input type="checkbox" name="specialist">${t("specialist")}</label>` : ""}
    ${job==="druid" && rank===1 ? Object.keys(replacements).map(k=>
      `<label><input type="checkbox" name="${k}">${t(k)}</label>`).join("") : ""}
    <p>${t("featAllowance")} ${slots.general} · ${t("fighterBonus")} <span data-fighter-count>${Number(slots.fighter)}</span></p>
    ${Array.from({length:slots.general},(_,i)=>select(`feat${i}`,feats,true)).join("")}
    ${bonus && (slots.fighter || options.length)?`<div data-fighter-feat>${select(`feat${slots.general}`,feats,true)}</div>`:""}
    ${choice.includes("combatTrick") ? select("bonusFeat",feats,true) : ""}
    <details><summary>${t("ranks")} · ${allowance(b,job)} ${t("rankHint")}
    ${next%4===0 ? ` · ${t("int")} +1: ${allowance(b,job,"int")}` : ""}</summary>
    ${skills.map(s=>`<label>${esc(skillLabel(s))} ${s.classes.includes(job)?"★":""}${numeric(`r${s.id}`,0,0,next)}</label>`).join("")}</details>`;
}

function startingBag() {
  return {...emptyBag(),rules:sourceRules(game.settings.get("pf1-reborn","house"),"world",{armored:false,bow:false,wounded:false})};
}
function summary(b:Build,actor?:Actor) {
  const d = derive(b,actor ? inventory(actor) : startingBag(),actor?.system.rulings?.values);
  const step = b.steps.at(-1)!;
  const v = d.values;
  return [`${t(b.race)} · ${t(step.job)} ${d.levels[step.job]} · ${t("level")} ${d.level}`,
    abilities.map(k=>`${t(k)} ${d.score[k]}`).join(" · "),
    `HP ${v.hp} · AC ${v.ac}/${v.touch}/${v.flat} · BAB ${v.bab} · CMB ${v.cmb} · CMD ${v.cmd}`,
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
function preview(root:HTMLElement,b:Build,job:Job,options:Extension[],actor?:Actor) {
  const bonus=root.querySelector<HTMLElement>("[data-fighter-feat]");
  const slot=bonus?.querySelector<HTMLSelectElement>("select");
  const current=()=>{
    const field=(name:string)=>root.querySelector<HTMLInputElement|HTMLSelectElement>(`[name="${name}"]`)?.value;
    const boost=abilities.find(key=>key===field("boost"));
    const paths=choicesFrom(field("specializations"),options);
    const {fighter}=featSlots(b,job,paths.specializations);
    const step:Level={job,die:dice[job],choice:field("choice")??"",boost,...paths,
      specialist:root.querySelector<HTMLInputElement>("[name=specialist]")?.checked,
      variants:Object.keys(replacements).filter(k=>root.querySelector<HTMLInputElement>(`[name="${k}"]`)?.checked),
      ranks:Object.fromEntries(skills.map(s=>[s.id,Number(field(`r${s.id}`))||0])),
      feats:["feat0","feat1","feat2","bonusFeat"].flatMap(k=>!fighter && k===slot?.name?[]:field(k)?[field(k)!]:[])};
    try {
      const result=projected({...b,steps:[...b.steps,step]},actor);
      // Only change live fields after the tentative choices passed conflict checks.
      if (bonus && slot) {
        bonus.hidden=slot.disabled=!fighter;
        if (fighter) {
          if (!slot.parentElement) bonus.querySelector("label")!.append(slot);
        } else {
          slot.value="";
          slot.remove();
        }
        root.querySelector("[data-fighter-count]")!.textContent=String(Number(fighter));
      }
      return result;
    }
    catch (error) {
      if (!(error instanceof RangeError)) throw error;
      ui.notifications.warn(t(error.message));
      return null;
    }
  };
  filterChoices(root,current);
  if (!options.length) return;
  const input=root.querySelector<HTMLInputElement>("[name=specializations]")!;
  const query=root.querySelector<HTMLInputElement>("[data-class-query]")!;
  const selected=new Set<string>(),size=12;
  const prev=root.querySelector<HTMLButtonElement>("[data-class-prev]")!,next=root.querySelector<HTMLButtonElement>("[data-class-next]")!;
  const list=root.querySelector<HTMLElement>("[data-class-options]")!,picked=root.querySelector<HTMLElement>("[data-picked-options]")!;
  const label=(r:Extension)=>`${r.classOption?.pool??"◆"} · ${(game.i18n.lang==="cn"?r.cn:r.en).name}`;
  let page=0;
  const draw=()=>{
    const f=current(),qualified=root.querySelector<HTMLInputElement>("[data-qualified]")?.checked;
    const q=query.value.trim().toLowerCase();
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
      el.onclick=()=>{
        if (on) selected.delete(r.contentId);else selected.add(r.contentId);
        const old=input.value;
        input.value=[...selected].join(",");
        if (!on && !current()) {selected.delete(r.contentId);input.value=old;return;}
        input.dispatchEvent(new Event("change",{bubbles:true}));
      };
      return el;
    };
    picked.replaceChildren(...options.filter(r=>selected.has(r.contentId)).map(r=>button(r,true)));
    list.replaceChildren(...rows.slice(page*size,page*size+size).map(r=>button(r,false)));
    prev.disabled=!page;next.disabled=(page+1)*size>=rows.length;
    root.querySelector("[data-class-count]")!.textContent=` ${page+1} / ${Math.max(1,Math.ceil(rows.length/size))} · ${rows.length} ${game.i18n.lang==="cn"?"项":"results"} `;
  };
  prev.onclick=()=>{page--;draw();};next.onclick=()=>{page++;draw();};
  query.oninput=()=>{page=0;draw();};
  root.addEventListener("change",draw);
  draw();
}

function dailyState(actor:Actor) {
  const raw = actor.toObject().system;
  return JSON.stringify([raw.spellSlots,raw.lastRest,raw.extensions,raw.rulings]);
}

export async function wizard(actor?:Actor) {
  checkGM();
  const prior = actor?.system.build;
  if (actor && !prior) throw new LabError("Invalid");
  const before = actor && stamp(actor);
  const title = t(prior?"upgrade":"create");
  const first = await input(title, (prior ? `<strong>${esc(actor!.name)} · ${t("level")} ${prior.steps.length}</strong>` :
    `<label>${t("name")}<input name="name" maxlength="100" required></label>${select("race",races)}
    ${select("flexible",abilities)}<small>${t("baseHint")}</small>
    ${abilities.map(k=>`<label>${t(k)}${numeric(k,10,1,50)}</label>`).join("")}`)+select("job",jobs));
  if (!first) return;
  const job = pick(jobs,first.job);
  const name = actor?.name ?? String(first.name??"").trim();
  if (!name || name.length>100) throw new LabError("Invalid");
  const build:Build = prior ?? {version:1,race:pick(races,first.race),flexible:pick(abilities,first.flexible),
    scores:Object.fromEntries(abilities.map(k=>[k,integer(first[k],1,50)])) as Scores,steps:[]};
  const rank=build.steps.filter(s=>s.job===job).length+1;
  const options=classEntries(job,rank).filter(r=>!build.steps.some(s=>s.specializations?.some(v=>v.contentId===r.contentId)));
  const form = await liveInput(title,levelForm(build,job,options),tr("next"),root=>preview(root,build,job,options,actor));
  if (!form) return;
  const live=new Set(classEntries(job,rank));
  const step:Level = {
    ...choicesFrom(form.specializations,options.filter(r=>live.has(r))),
    job,die:build.steps.length ? integer(form.die,1,dice[job]) : dice[job],
    ranks:Object.fromEntries(skills.filter(s=>Number(form[`r${s.id}`])>0).map(s=>[s.id,integer(form[`r${s.id}`],0,20)])),
    variants:Object.keys(replacements).filter(k=>form[k]===true),
    feats:["feat0","feat1","feat2","bonusFeat"].flatMap(k=>form[k] ? [pick(feats,form[k])] : []),
    choice:String(form.choice??""),...(form.boost ? {boost:pick(abilities,form.boost)} : {}),
    ...(form.specialist===true ? {specialist:true} : {})
  };
  let next:Build;
  try { next = planLevel(build,step); }
  catch (error) {
    if (error instanceof RangeError) return ui.notifications.warn(t(error.message));
    throw error;
  }
  const worldRules=JSON.stringify(startingBag().rules);
  const policy=await approval(buildRefs({...next,steps:[step]}).filter(r=>!prior || r.use!=="race"));
  if (!policy) return;
  if (!await confirm(title,`${name}\n${summary(next,actor)}`)) return;
  await admit(actor,selections(next),projected(next,actor),async permit=>{
    const options={...policy,...permit};
    await saveLevel(next,actor,before,name,worldRules,options);
  });
}

async function saveLevel(next:Build,actor:Actor|undefined,before:string|undefined,name:string,
                         worldRules:string,options:import("../prereq/admission").Approval) {
  if (!actor || !before) {
    await turnWrite(async()=>{
      checkGM();
      if (worldRules!==JSON.stringify(startingBag().rules)) throw new LabError("Conflict");
      const {rebornActorId,...permit}=options;
      const created = await foundry.documents.Actor.create({name,type:"character",ownership:{default:0},
        ...(rebornActorId && {_id:rebornActorId}),prototypeToken:{actorLink:true},system:{build:next,hp:{value:derive(next,startingBag()).values.hp}}},
        rebornActorId?{...permit,keepId:true}:permit);
      if (!created || rebornActorId && created.id!==rebornActorId || created.system.build?.steps.length!==1 || created.system.hp.max!==created.system.hp.value) {
        throw new LabError("Uncertain");
      }
      await created.sheet.render({force:true});
    });
    return;
  }
  const hp = actor.system.hp.value;
  const after = hp+derive(next,inventory(actor),actor.system.rulings?.values).values.hp-actor.system.hp.max;
  const prior=actor.getFlag(scope,"prereqApproval");
  next.steps.at(-1)!.undo = {hp,after,daily:dailyState(actor),approvals:prior==null?null:admissions.parse(prior),
    ...(options.rebornPrereq && {grantRef:options.rebornPrereq})};
  await write(actor,before,{"system.build.steps":next.steps,"system.hp.value":after},
    ()=>actor.system.hp.value===after && JSON.stringify(actor.system.build?.steps)===JSON.stringify(next.steps),options);
}

function projectSystem(a:Actor,changes:Partial<Actor["system"]>):Actor {
  // Read projected fields without mutating the Foundry document or its source.
  const system=new Proxy(Object.create(a.system) as Actor["system"],{get(_,key) {
    return Object.hasOwn(changes,key)?Reflect.get(changes,key):Reflect.get(a.system,key,a.system);
  }});
  return new Proxy(Object.create(a) as Actor,{get(_,key) {
    if (key==="system") return system;
    const value=Reflect.get(a,key,a);
    return typeof value==="function"?value.bind(a):value;
  }});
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
      saved.daily!==dailyState(actor)) throw new LabError("Conflict");
  const before = stamp(actor);
  const steps=b.steps.slice(0,-1),next={...b,steps};
  const followers=()=>[...game.actors].filter(a=>a.type==="npc" && !a.isToken && !a.system.build &&
    (a.system.masterLink??a.system.bond)?.master===actor.id);
  const pets=followers();
  const prior = pets.map(p=>stamp(p));
  const notice=()=>{
    const future=projectSystem(actor,{build:next,hp:{...actor.system.hp,value:saved.hp}});
    const max=Math.max(1,character(future).values.hp-5*drainedLevels(actor));
    return [hpNotice(actor,future),...pets.map(p=>{
      const {value,masterLink,bond,suspended}=followerPreview(p,future,max);
      const preview=projectSystem(p,{masterLink,bond,hp:{...p.system.hp,value}});
      return hpNotice(p,preview)+(suspended?` · ${t("suspended")}`:"")+
        (occupied(p,actor)?(cn()?" · 战斗结束后同步":" · Sync deferred until after combat"):"");
    })].join("\n");
  };
  const expectedNotice=notice();
  if (!await confirm(t("revert"),`${summary(next,actor)}\n${expectedNotice}`)) return;
  let approvals:typeof saved.approvals;
  await write(actor,before,()=>{
    const live=followers();
    if (live.length!==pets.length || live.some((p,i)=>p!==pets[i] || stamp(p)!==prior[i]) ||
        notice()!==expectedNotice) throw new LabError("Conflict");
    const patch:Record<string,unknown>={"system.build.steps":steps,"system.hp.value":saved.hp};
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
