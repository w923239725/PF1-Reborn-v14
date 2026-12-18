import { label } from "../character/actor";
import { rolls } from "../character/house";
import { abilities } from "../character/rules";
import { buffSpells } from "../item/buff";
import { baseDetails } from "../item/details";
import { changeTypes } from "../item/contract";
import { report } from "../lab/authority";
import { LabError } from "../lab/settlement";
import { bindPicker, entryRow, mountPicker, type PickRow } from "../picker";
import { context, requirement } from "../prereq/context";
import { applyAppearance } from "../sdk/skin";
import { esc } from "../spells/display";
import { say } from "../ux/settings";
import { buffGroups, buffPreset, durationUnits } from "./buff-duration";
import { createOnSheet, creationCatalog, featureSection, sections, type Creation, type Section } from "./feature-creation";
import type { SheetContext } from "./contract";

type Feature=Extract<Creation,{kind:"feature"}>;
type Buff=Extract<Creation,{kind:"buff"}>;
type Choice={mode:"direct"|"base";id:string}|{mode:"blank"};
type Resource=ReturnType<typeof creationCatalog>[number];
const checked=(value:unknown)=>value===true || value==="on";
const option=(value:string,title:string,selected?:string)=>`<option value="${esc(value)}"${value===selected?" selected":""}>${esc(title)}</option>`;
const number=(key:string,value:number,max:number,min=0)=>
  `<input name="${key}" type="number" min="${min}" max="${max}" step="1" value="${value}" required>`;
const toggle=(key:string,title:string,on=false)=>`<label><input name="${key}" type="checkbox"${on?" checked":""}> ${title}</label>`;
const nameInput=(name:string)=>`<label>${say("名称","Name")}<input name="name" maxlength="160" value="${esc(name)}" required></label>`;

function resourceRow(e:Resource):PickRow {
  if (!("pack" in e)) return entryRow(e);
  return {id:e.contentId,label:say(e.cn.name,e.en.name),detail:say(e.cn.description,e.en.description),
    aliases:[e.en.name,e.cn.name],source:e.sourcePack};
}
export function featureRows(ctx:SheetContext,section:Section) {
  const facts=context(ctx.actor);
  return creationCatalog(ctx.viewer,e=>featureSection(e)===section).map((e):PickRow & {description?:string}=>{
    const row=resourceRow(e),{missing,manual}=requirement(e.contentId,facts);
    const group="category" in e?e.category:e.type;
    return {...row,group,description:row.detail,state:missing.length?"missing":manual.length?"review":"met",
      detail:[...missing,...manual,row.detail].filter(Boolean).join("\n")};
  });
}
export function buffRows(ctx:SheetContext) {
  return creationCatalog(ctx.viewer,e=>e.type==="spell" && buffSpells.has(e.contentId)).map(e=>{
    const row=resourceRow(e),p=buffPreset(e.contentId);
    const aliases=e.contentId==="bulls-strength"?["公牛之力","牛之力量"]:e.contentId==="cats-grace"?["猫之优雅"]:[];
    return {...row,aliases:[...row.aliases??[],...aliases],group:p.unit,description:row.detail,
      detail:`CL ${p.level} · ${p.duration}\n${p.summary}\n${row.detail??""}`};
  });
}

async function choose(title:string,rows:PickRow[]):Promise<Choice|undefined> {
  const dialog=new foundry.applications.api.DialogV2({
    window:{title,resizable:true},position:{width:Math.min(740,window.innerWidth-32)},modal:true,
    content:`<section data-feature-picker><nav>
      <button type="button" data-create-mode="direct" aria-pressed="true">${say("搜库直加","Add directly")}</button>
      <button type="button" data-create-mode="base" aria-pressed="false">${say("选基底定制","Customize a base")}</button>
      <button type="button" data-create-mode="blank">${say("空白自定义","Create blank")}</button>
    </nav></section>`,buttons:[{action:"close",type:"button",label:say("取消","Cancel")}]
  });
  const closed=new Promise<void>(resolve=>dialog.addEventListener("close",()=>resolve(),{once:true}));
  await dialog.render({force:true});
  const host=dialog.element.querySelector<HTMLElement>("[data-feature-picker]");
  if (!host) {await dialog.close({animate:false});return;}
  applyAppearance(host);
  let mode:"direct"|"base"="direct",result:Choice|undefined;
  const done=(choice:Choice)=>{
    if (result) return;
    result=choice;
    void dialog.close({animate:false}).catch(error=>{result=undefined;report(error);});
  };
  const buttons=host.querySelectorAll<HTMLButtonElement>("[data-create-mode]");
  for (const btn of buttons) btn.addEventListener("click",()=>{
    if (btn.dataset.createMode==="blank") return done({mode:"blank"});
    mode=btn.dataset.createMode==="base"?"base":"direct";
    for (const b of buttons) b.setAttribute("aria-pressed",String(b===btn));
    host.querySelector<HTMLInputElement>("[data-pick-query]")?.focus();
  });
  const dispose=mountPicker(host,{title,rows},({id})=>done({mode,id}));
  host.querySelector<HTMLInputElement>("[data-pick-query]")?.focus();
  await closed;
  dispose();
  return result;
}

function form(ctx:SheetContext,title:string,html:string,ready?:(root:HTMLElement)=>void) {
  return foundry.applications.api.DialogV2.input({
    window:{title},rejectClose:false,ok:{label:ctx.gm?say("添加","Add"):say("提交 GM 核准","Send for GM approval")},
    content:`<section data-feature-form>${html}</section>`,
    render:(_,dialog)=>{
      const root=dialog.element.querySelector<HTMLElement>("[data-feature-form]")!;
      applyAppearance(root);
      ready?.(root);
    }
  });
}
function changeControls(root:HTMLElement) {
  const button=root.querySelector<HTMLButtonElement>("[data-change-add]")!;
  const slots=new Set(Array.from({length:8},(_,i)=>i));
  button.addEventListener("click",()=>{
    const i=slots.values().next().value;
    if (i===undefined) return;
    slots.delete(i);
    const row=root.ownerDocument.createElement("div");
    row.dataset.featureChange=String(i);
    const names=say("攻击 伤害 防御 豁免 技能","Attack Damage AC Save Skill").split(" ");
    row.innerHTML=`<label>${say("目标","Target")}<select name="target${i}">${
      rolls.map((key,index)=>option(key,names[index])).join("")}</select></label>
      <label>${say("类型","Type")}<select name="type${i}">${changeTypes.map(key=>option(key,key)).join("")}</select></label>
      <label>${say("加值","Bonus")}${number(`amount${i}`,1,999,-999)}</label>
      <button type="button" data-remove-change aria-label="${say("移除修正","Remove change")}">−</button>`;
    button.before(row);
    bindPicker(row.querySelector<HTMLSelectElement>(`select[name=type${i}]`)!,undefined,say("加值类型","Bonus type"));
    row.querySelector("[data-remove-change]")!.addEventListener("click",()=>{
      row.remove();slots.add(i);button.disabled=false;
    });
    button.disabled=!slots.size;
  });
}
const changesHtml=()=>`<button type="button" data-change-add>+ ${say("附加数值修正","Additional change")} · Changes</button>`;
function custom(data:Record<string,unknown>) {
  const changes:NonNullable<Feature["edit"]>["changes"]=[];
  for (let i=0;i<8;i++) {
    const key=data[`target${i}`];
    if (key==null) continue;
    const target=rolls.find(k=>k===key),type=changeTypes.find(k=>k===data[`type${i}`]);
    if (!target || !type) throw new LabError("Invalid");
    changes.push({target,type,amount:Number(data[`amount${i}`])});
  }
  return {name:String(data.name??""),summary:String(data.summary??""),changes};
}
const description=(s?:string)=>`<label>${say("说明","Description")}<textarea name="summary" maxlength="8000">${esc(s??"")}</textarea></label>`;
const manualPresets=()=>[
  {id:"manual:advanced",section:"template",label:say("进阶生物","Advanced creature"),aliases:["进阶生物","Advanced creature"],
    detail:say("模板记录；属性与 CR 在物品卡及角色卡核定。","Template record; review abilities and CR on the item and actor sheets."),maximum:0},
  {id:"manual:daily",section:"other",label:say("每日能力","Daily power"),aliases:["每日能力","Daily power"],
    detail:say("手裁能力；消耗 1 次，次数手动恢复。","Manual ability; spend one use, restore manually."),maximum:1}
];

export async function addFeature(ctx:SheetContext,section:Section) {
  ctx.verify();
  const [,cn,en]=sections.find(([key])=>key===section)!;
  const title=`${say("添加","Add")} · ${say(cn,en)}`,rows=featureRows(ctx,section);
  const kits=manualPresets().filter(p=>p.section===section);
  const choice=await choose(title,[...rows,...kits.map(p=>({...p,state:"review" as const}))]);
  if (!choice) return;
  ctx.verify();
  const id=choice.mode==="blank"?"":choice.id,kit=kits.find(r=>r.id===id);
  const row=rows.find(r=>r.id===id),base=row?.id;
  if (id && !row && !kit) throw new LabError("Conflict");
  const create:Feature={kind:"feature",section,...(base && {base})};
  if (choice.mode==="direct" && !kit) return createOnSheet(ctx,create);
  const original=baseDetails(base??"",section==="trait"?"trait":"feat");
  const name=row?.label??kit?.label??"",summary=row?.description??kit?.detail??"";
  const maximum=original.maximum??kit?.maximum??0,prerequisites=original.prerequisites??"";
  if (choice.mode==="direct") create.edit={name,summary,maximum,prerequisites,changes:[]};
  else {
    const data=await form(ctx,title,`${nameInput(name)}${description(summary)}
      <label>${say("前置条件","Prerequisites")}<input name="prerequisites" maxlength="500" value="${esc(prerequisites)}"></label>
      <label>${say("次数上限（0 为随意）","Maximum uses (0 for at will)")}${number("maximum",maximum,999)}</label>
      ${changesHtml()}`,changeControls);
    if (!data) return;
    create.edit={...custom(data),maximum:Number(data.maximum),prerequisites:String(data.prerequisites??"")};
  }
  return createOnSheet(ctx,create);
}

export async function addBuff(ctx:SheetContext) {
  ctx.verify();
  const title=say("添加增益","Add buff"),rows=buffRows(ctx),choice=await choose(title,rows);
  if (!choice) return;
  ctx.verify();
  const base=choice.mode==="blank"?undefined:choice.id;
  const create:Buff={kind:"buff",...(base && {base})};
  if (choice.mode==="direct") return createOnSheet(ctx,create);
  const row=rows.find(r=>r.id===base),preset=base?buffPreset(base):undefined;
  const data=await form(ctx,title,`${nameInput(row?.label??"")}
    <div><label>${say("分类","Category")}<select name="group">
      ${buffGroups.map(([key,cn,en])=>option(key,say(cn,en),base?"spell":"temp")).join("")}</select></label>
      <label>CL ${number("level",preset?.level??1,20,1)}</label>
      ${toggle("enabled",say("立即启用","Enable now"),true)}</div>
    <div><label>${say("持续","Duration")}${number("duration",preset?.amount??1,999999,1)}</label>
      <label>${say("单位","Unit")}<select name="unit">${durationUnits.map(([key,cn])=>option(key,say(cn,key),preset?.unit)).join("")}</select></label></div>
    <small>${say("按世界时间到期；重新启用重新计时。","Expires on world time. Re-enabling restarts the duration.")}</small>
    ${preset?`<output data-buff-summary>${esc(preset.summary)}</output>`:""}
    ${description(row?.description)}${changesHtml()}`,root=>{
      changeControls(root);
      const level=root.querySelector<HTMLInputElement>("[name=level]")!,duration=root.querySelector<HTMLInputElement>("[name=duration]")!;
      const unit=root.querySelector<HTMLSelectElement>("[name=unit]")!;
      let overridden=false;
      duration.addEventListener("input",()=>{overridden=true;});
      unit.addEventListener("change",()=>{overridden=true;duration.disabled=unit.value==="permanent";});
      level.addEventListener("input",()=>{
        if (!base || !level.validity.valid) return;
        const next=buffPreset(base,level.valueAsNumber);
        if (!overridden) duration.value=String(next.amount);
        root.querySelector("output")!.textContent=next.summary;
      });
    });
  if (!data) return;
  const group=buffGroups.find(([key])=>key===data.group)?.[0],unit=durationUnits.find(([key])=>key===data.unit)?.[0];
  if (!group || !unit) throw new LabError("Invalid");
  create.edit={...custom(data),level:Number(data.level),enabled:checked(data.enabled),group,
    duration:unit==="permanent"?unit:`${Number(data.duration)} ${unit}`};
  return createOnSheet(ctx,create);
}

export async function addSkill(ctx:SheetContext) {
  ctx.verify();
  const data=await form(ctx,say("添加自定义技能","Add custom skill"),`${nameInput("")}
    <div><label>${say("关联属性","Ability")}<select name="ability">${abilities.map(k=>option(k,label(k))).join("")}</select></label>
    <label>${say("初始阶数","Starting ranks")}${number("rank",0,ctx.hero?.level??20)}</label></div>
    <div>${toggle("acp","ACP")}${toggle("trained",say("受训限定","Trained only"))}
    ${toggle("classSkill",say("本职","Class skill"))}${toggle("background",say("背景技能","Background skill"))}</div>
    <small>${say("独立记录，不占用升级向导技能点；由 GM 核定。","Separate from advancement ranks; GM adjudicates the budget.")}</small>`);
  if (!data) return;
  const ability=abilities.find(k=>k===data.ability);
  if (!ability) throw new LabError("Invalid");
  return createOnSheet(ctx,{kind:"skill",name:String(data.name??""),skill:{ability,rank:Number(data.rank),
    trained:checked(data.trained),acp:checked(data.acp),classSkill:checked(data.classSkill),background:checked(data.background)}});
}
