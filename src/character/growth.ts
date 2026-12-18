import { report } from "../lab/authority";
import { LabError } from "../lab/settlement";
import { confirm, esc, tr } from "../spells/display";
import { catalogById } from "../content/catalog";
import { specialties } from "../content/character";
import { growthLabel, skillLabel } from "../content/view";
import { applyAppearance } from "../sdk/skin";
import { cn, label as t, type Actor } from "./actor";
import { abilities, allowance, dice, featSlots, type Build, type Derived, type Level } from "./rules";
import { branchSkill, buildSkills, hasBranch, isGroup } from "./branches";
import { branchButtons, pickBranch } from "./branches-ui";
import type { Skill } from "./skills";

export const say=(zh:string,en:string)=>cn()?zh:en;
export const writerHint=(upgrade=false)=>game.user.isGM?say("仅指定且在线的 GM 可写入；向导中的选择直到确认才保存。",
  "Only the online designated GM can write. Choices here are not saved until confirmed."):
  upgrade?say("提交升级草稿供指定 GM 核验；批准前不修改角色。","Submit a level-up draft for the designated GM. Your character stays unchanged until approval."):
  say("确认后发送给在线指定 GM 核验。合规建卡默认自动分配给你；特批或开启手审时须等 GM 确认。",
    "Submit to the designated online GM. Valid heroes are assigned to you automatically unless an exception or manual review is required.");
const steps=()=>[say("角色与职业","Hero & class"),say("生命值与属性","HP & abilities"),say("技能","Skills"),
  say("专长与职业","Feats & class"),say("新法术","New spells")];
type Field=HTMLInputElement|HTMLSelectElement;
export function fields(root:HTMLElement) {
  return Object.fromEntries([...root.querySelectorAll<Field>("input[name], select[name]")].filter(field=>!field.disabled)
    .map(field=>[field.name,field.type==="checkbox"?(field as HTMLInputElement).checked:field.value]));
}

export const heading=(n:number)=>`${n || ""}${n?" · ":""}${steps()[n]}`;
export function stage(n:number,body:string) {
  return `<section data-growth-stage="${n}"${n?" hidden":""}><h3>${heading(n)}</h3>${body}</section>`;
}

const signed=(n:number)=>`${n>=0?"+":""}${n}`;
export function skillParts(hero:Derived,skill:Derived["ranks"][number]) {
  const bonus=skill.classSkill && skill.rank>0?3:0,ability=hero.mods[skill.ability],acp=-(hero.enc.penalty*skill.penalty)||0;
  return {bonus,ability,acp,misc:skill.total-skill.rank-bonus-ability-acp,total:skill.total};
}

function skillRow(build:Build,job:Level["job"],s:Skill,branch?:string) {
  const old=build.steps.reduce((sum,step)=>sum+(step.ranks[s.id]??0),0);
  const classSkill=s.classes.includes(job) || build.steps.some(step=>s.classes.includes(step.job));
  const name=esc(skillLabel(s)),id=esc(s.id);
  return `<tr data-growth-skill="${id}" data-class-skill="${classSkill}" data-prior-rank="${old}">
    <th scope="row">${name}${branch?` <button type="button" data-remove-branch aria-label="${say("移除","Remove")} ${name}">×</button>`:""}</th>
    <td>${classSkill?"★ ":""}<span data-part="bonus"></span></td><td>${s.trained?"RT":"—"}</td>
    <td>${esc(t(s.ability))} <span data-part="ability"></span></td><td data-part="acp"></td><td data-part="misc"></td>
    <td>${old}</td><td><div class="growth-adjust">
    <button type="button" data-rank-delta="-1" aria-label="${name} −">−</button>
    <input type="number" name="r${id}" value="0" min="0" max="${build.steps.length+1-old}" step="1" required
      aria-label="${name} · ${say("新增阶数","Added ranks")}">${branch?
      `<input type="hidden" name="branch:${id}" value="${esc(branch)}">`:""}
    <button type="button" data-rank-delta="1" aria-label="${name} +">+</button></div></td><td data-part="total"></td></tr>`;
}

export function skillsForm(build:Build,job:Level["job"]) {
  const rows=buildSkills(build.steps).filter(s=>!isGroup(s.id) || build.steps.some(step=>hasBranch(step,s.id)))
    .map(s=>skillRow(build,job,s));
  return `<p>${say("★ 本职有阶 +3；RT 仅受训；ACP 护甲检定罚值。只分配本级新增，阶数上限为角色等级。",
    "★ Ranked class skill +3 · RT requires training · ACP armor check penalty. Add only new ranks; capped at character level.")}</p>
    <div class="reborn-actions" data-growth-branches>${branchButtons()}</div>
    <div class="growth-skill-bar"><strong data-growth-budget aria-live="polite"></strong>
      <label><input type="checkbox" data-growth-class-only>${say("仅本职","Class skills only")}</label>
      <label><input type="checkbox" data-growth-ranked-only>${say("已点（含旧阶数）","Ranked (incl. prior ranks)")}</label>
    </div><div class="growth-table-scroll"><table class="growth-skill-table"><thead><tr>
      ${[say("技能","Skill"),say("本职","Class"),"RT",say("属性","Ability"),"ACP",say("杂项","Misc"),say("原阶","Prior"),
        say("新增","Add"),say("总值","Total")].map(key=>`<th scope="col">${key}</th>`).join("")}
    </tr></thead><tbody>${rows.join("")}</tbody></table></div>`;
}

export function bindBranches(root:HTMLElement,build:Build,job:Level["job"],actor?:Actor) {
  const table=root.querySelector<HTMLElement>(".growth-skill-table tbody");
  if (!table) return;
  table.addEventListener("click",event=>{
    const button=(event.target as Element).closest<HTMLButtonElement>("[data-rank-delta],[data-remove-branch]");
    const row=button?.closest<HTMLElement>("[data-growth-skill]");
    if (!button || button.disabled || !row) return;
    const field=row.querySelector<HTMLInputElement>('input[type="number"]')!;
    if (button.hasAttribute("data-remove-branch")) {
      row.remove();
      table.dispatchEvent(new Event("change",{bubbles:true}));
      return;
    }
    if (button.dataset.rankDelta==="1") field.stepUp();else field.stepDown();
    field.dispatchEvent(new Event("change",{bubbles:true}));
  });
  for (const button of root.querySelectorAll<HTMLButtonElement>("[data-growth-branch]")) {
    button.onclick=async()=>{
      const group=button.dataset.growthBranch!;
      if (!isGroup(group)) return;
      try {
        const pick=await pickBranch(group);
        if (!pick) return;
        if (actor && specialties(actor).some(row=>row.id===pick.id) ||
            [...table.querySelectorAll<HTMLElement>("[data-growth-skill]")].some(row=>row.dataset.growthSkill===pick.id))
          throw new LabError("Duplicate");
        table.insertAdjacentHTML("afterbegin",skillRow(build,job,branchSkill(pick.id,pick.name),pick.name));
        const field=table.querySelector<HTMLInputElement>('input[type="number"]')!;
        for (const filter of root.querySelectorAll<HTMLInputElement>("[data-growth-class-only],[data-growth-ranked-only]"))
          filter.checked=false;
        field.dispatchEvent(new Event("change",{bubbles:true}));
        field.focus();
      } catch (error) {
        report(error instanceof RangeError?new LabError("Invalid"):error);
      }
    };
  }
}

export function refreshSkills(root:HTMLElement,cap:number,hero:Derived) {
  const ranks=new Map(hero.ranks.map(s=>[s.id,s]));
  const budget=root.querySelector<HTMLElement>("[data-growth-budget]")!;
  const classOnly=root.querySelector<HTMLInputElement>("[data-growth-class-only]")!.checked;
  const rankedOnly=root.querySelector<HTMLInputElement>("[data-growth-ranked-only]")!.checked;
  let used=0,invalid=false;
  for (const row of root.querySelectorAll<HTMLElement>("[data-growth-skill]")) {
    const field=row.querySelector<HTMLInputElement>("input")!;
    const rank=Number(field.value);
    row.hidden=(classOnly && row.dataset.classSkill!=="true") ||
      (rankedOnly && !rank && !Number(row.dataset.priorRank) && field.validity.valid);
    row.dataset.invalid=String(!field.validity.valid);
    const skill=ranks.get(row.dataset.growthSkill!);
    if (skill) {
      const parts=skillParts(hero,skill);
      for (const [part,value] of Object.entries(parts)) {
        row.querySelector<HTMLElement>(`[data-part="${part}"]`)!.textContent=part==="bonus" && !value?"—":signed(value);
      }
    }
    for (const button of row.querySelectorAll<HTMLButtonElement>("[data-rank-delta]"))
      button.disabled=button.dataset.rankDelta==="1"?rank>=Number(field.max):rank<=0;
    invalid ||= !field.validity.valid;
    used+=rank;
  }
  const left=cap-used;
  budget.textContent=`${say("已用","Used")} ${used} / ${say("总额","Total")} ${cap} · ${say("剩余","Left")} ${left}`;
  budget.dataset.state=left<0 || invalid?"bad":"ok";
}

export const advancementMax=(hero:Derived,combatDrain:number)=>Math.max(1,hero.values.hp-5*combatDrain);

export function refreshSummary(root:HTMLElement,build:Build,step:Level,before:Derived,after:Derived,con:number,pendingDie=false,combatDrain=0) {
  const rank=after.levels[step.job], total=after.level;
  const feats=featSlots(build,step.job,step.specializations);
  const bonus=Number(feats.fighter)+Number(step.choice==="combatTrick" && after.features.includes("combatTrick"));
  const points=allowance(build,step.job,step.boost,step.fcb);
  const features=[...new Set(after.features.filter(id=>!before.features.includes(id)))];
  const removed=[...new Set(before.features.filter(id=>!after.features.includes(id)))];
  const entry=catalogById.get(`class-${step.job}`);
  const reference=entry?.type==="class"?entry.features.find(f=>f.level===rank):undefined;
  const variants=[...build.steps,step].some(s=>s.job===step.job && (s.variants.length || s.specializations?.length));
  const diceTotal=Math.max(1,step.die+con)+Number(step.fcb==="hp");
  const max=advancementMax(after,combatDrain), oldMax=build.steps.length?advancementMax(before,combatDrain):0;
  root.innerHTML=`<h3>${say("实时升级概要","Live advancement")}</h3>
    <strong>${esc(t(step.job))} ${rank} · ${say("角色等级","Character level")} ${total}</strong>
    <dl>${["bab","fort","ref","will"].map(k=>{
      const key=k as "bab"|"fort"|"ref"|"will";
      return `<div><dt>${esc(k==="bab"?say("基础攻击加值","Base attack bonus"):t(k))}</dt><dd>${signed(after.values[key]-before.values[key])} → ${after.values[key]}</dd></div>`;
    }).join("")}
    <div><dt>${say("生命骰 + 体质","Hit die + Con")}</dt><dd>d${dice[step.job]} ${pendingDie?"(?)":`(${step.die})`} ${signed(con)}${step.fcb==="hp"?" + 1 FCB":""}${pendingDie?"":` → ${diceTotal}`}</dd></div>
    <div><dt>${say("最大生命值","Max HP")}</dt><dd>${pendingDie?say("待填骰值","Awaiting die"):`${signed(max-oldMax)} → ${max}`}</dd></div>
    <div><dt>${say("专长名额","Feat slots")}</dt><dd>${feats.general} + ${bonus} ${say("战斗","combat")}</dd></div>
    <div><dt>${say("技能点","Skill points")}</dt><dd>${Object.values(step.ranks).reduce((a,b)=>a+b,0)} / ${points}</dd></div></dl>
    <h4>${say("本级职业特性","Class features gained")}</h4>
    ${reference?`<p>${variants?`<small>${say("基础职业参考（变体可替换）","Base class reference (may be replaced)")}</small><br>`:""}${esc(say(reference.cn,reference.en))}</p>`:""}
    ${features.length?`<p>${features.map(id=>esc(growthLabel(id))).join(" · ")}</p>`:reference?"":`<p>${say("无新增","None")}</p>`}
    ${removed.length?`<p>${say("被替换","Replaced")}: ${removed.map(id=>esc(growthLabel(id))).join(" · ")}</p>`:""}`;
  const boost=root.closest("[data-reborn-growth]")?.querySelector("[data-growth-abilities]");
  for (const key of abilities) {
    const value=boost?.querySelector(`[data-growth-score="${key}"]`);
    if (value) value.textContent=String(after.score[key]);
  }
  return points;
}

export async function openGrowth(title:string,identity:string,mount:(root:HTMLElement,dirty:()=>void)=> {
  prepare:()=>boolean; refresh:(page:number,force?:boolean)=>void; save:()=>Promise<boolean>;
},upgrade=false) {
  const dialog=new foundry.applications.api.DialogV2({
    classes:["pf1-reborn-growth-window"],modal:false,window:{title,resizable:true},
    position:{width:Math.min(1100,Math.floor(window.innerWidth*.96))},
    content:`<div class="pf1-reborn-growth" data-reborn-growth>
      <aside data-growth-summary></aside><div class="growth-main">
        <p class="growth-authority">${writerHint(upgrade)}</p>
        <nav class="growth-steps" aria-label="${say("成长步骤","Advancement steps")}">${steps().map((name,i)=>
          `<button type="button" data-growth-go="${i}">${i?`${i} · `:""}${name}</button>`).join("")}</nav>
        <div class="growth-scroll" data-growth-scroll>${stage(0,identity)}<div data-growth-body></div></div>
        <p role="status" data-growth-message hidden></p>
        <div class="growth-actions"><button type="button" data-growth-prev>${say("上一步","Back")}</button>
          <button type="button" data-growth-next>${tr("next")}</button>
          <button type="button" data-growth-save>${game.user.isGM?say("检查并保存","Review & save"):say("检查并提交","Review & submit")}</button></div>
      </div></div>`,
    buttons:[{action:"growth-cancel",label:say("取消","Cancel"),type:"button"}]
  });
  let dirty=false,saving=false,committed=false,asking=false;
  const close=dialog.close.bind(dialog);
  dialog.close=async (...args)=>{
    if (!committed && (saving || asking)) return;
    if (!committed && dirty) {
      asking=true;
      try {
        if (await confirm(say("有未保存的成长选项","Unsaved advancement"),
          say("关闭将丢弃整个草稿（含已选法术）。继续吗？","Close and discard the whole draft, including queued spells?"))!==true) return;
      } finally {asking=false;}
    }
    return close(...args);
  };
  const closed=new Promise<void>(resolve=>dialog.addEventListener("close",()=>resolve(),{once:true}));
  try {
    await dialog.render({force:true});
    const root=dialog.element.querySelector<HTMLElement>("[data-reborn-growth]")!;
    applyAppearance(root);
    const doc=root.ownerDocument, href="systems/pf1-reborn/growth.css";
    if (!doc.head.querySelector(`link[href="${href}"]`)) {
      const link=doc.createElement("link");
      link.rel="stylesheet";link.href=href;doc.head.append(link);
    }
    const track=()=>{dirty=true;};
    const {prepare,refresh,save}=mount(root,track);
    const go=[...root.querySelectorAll<HTMLButtonElement>("[data-growth-go]")];
    const prev=root.querySelector<HTMLButtonElement>("[data-growth-prev]")!;
    const next=root.querySelector<HTMLButtonElement>("[data-growth-next]")!;
    const submit=root.querySelector<HTMLButtonElement>("[data-growth-save]")!;
    const scroll=root.querySelector<HTMLElement>("[data-growth-scroll]")!;
    let active=0;
    const message=root.querySelector<HTMLElement>("[data-growth-message]")!;
    const move=(page:number,focus=true)=>{
      if (saving || asking || page<0 || page>4 || page>0 && !prepare()) return;
      active=page;
      message.hidden=true;
      for (const panel of root.querySelectorAll<HTMLElement>("[data-growth-stage]"))
        panel.hidden=Number(panel.dataset.growthStage)!==page;
      go.forEach((button,i)=>i===page?button.setAttribute("aria-current","step"):button.removeAttribute("aria-current"));
      prev.disabled=!page;
      next.hidden=page===4;
      submit.hidden=page!==4;
      scroll.scrollTop=0;
      refresh(page,true);
      if (focus) go[page].focus({preventScroll:true});
    };
    for (const [i,button] of go.entries()) button.onclick=()=>move(i);
    prev.onclick=()=>move(active-1);next.onclick=()=>move(active+1);
    submit.onclick=async()=>{
      if (saving || asking) return;
      saving=true;submit.disabled=true;
      message.hidden=true;
      try {
        if (await save()) {committed=true;await dialog.close({animate:false});}
      } catch (error) {
        report(error);
      } finally {saving=false;submit.disabled=false;}
    };
    const onEdit=(event:Event)=>{
      if ((event.target as Element).matches("[name]")) {
        track();
        message.hidden=true;
      }
      refresh(active);
    };
    root.addEventListener("input",onEdit);
    root.addEventListener("change",onEdit);
    root.closest("form")?.addEventListener("submit",event=>event.preventDefault());
    dialog.element.querySelector<HTMLButtonElement>('[data-action="growth-cancel"]')?.addEventListener("click",event=>{
      event.preventDefault();event.stopPropagation();
      void dialog.close({animate:false}).catch(report);
    });
    move(0,false);
    await closed;
  } catch (error) {
    await close({animate:false});
    throw error;
  }
}
