import { casting } from "../character/daily";
import { decision } from "../governance/policy";
import { drawRange, spellRange } from "../hud/gestures";
import { report } from "../lab/authority";
import { LabError } from "../lab/settlement";
import { mountPicker, type PickRow } from "../picker";
import { applyAppearance } from "../sdk/skin";
import { slotKey, spontaneous } from "../spells/books";
import { liveSpells } from "../spells/catalog";
import { canReprepare } from "../spells/configure";
import { esc, text, tr } from "../spells/display";
import { adjustments, type CastPlan, type Meta } from "../spells/meta-contract";
import { metaPlans, sameMeta } from "../spells/metamagic";
import type { Book, SpellDefinition } from "../spells/schema";
import { say } from "../ux/settings";
import type { SheetContext } from "./contract";
import { details, spellTerms } from "./spell-details";
import { offeredSpell, prepare, room } from "./spell-preparation";
import { bookRuling, readRuling, recordDefaults, recordFields, rulingFields, spellRecord } from "./spell-record";

type Mode="learn"|"prepare"|"special"|"base"|"blank"|"browse";
type Verify=(book:Book,spell?:SpellDefinition)=>void;
export async function editRuling(ctx:SheetContext,book:Book,level:number,verify:()=>void) {
  verify();
  const saved=readRuling(ctx.actor,book);
  const form=await foundry.applications.api.DialogV2.input({
    window:{title:`${tr(book)} · ${say("手裁设置","Manual settings")}`},rejectClose:false,
    content:`<section data-book-record data-book-ruling>
      <p>${say("仅供本书手裁参考，不执行公式、不覆盖成长、次数或扣位。","For reference only. Does not evaluate formulas, override progression or modify slots.")}</p>
      <div>${rulingFields.map(([key,cn,en])=>`<label>${say(cn,en)}<input name="${key}" maxlength="128" value="${esc(saved[key]??"")}"></label>`).join("")}</div>
      <label><input name="points" type="checkbox" ${saved.points?"checked":""}>${say("法术点（手裁）","Spell points (manual)")}</label>
      <label>${say("备注","Notes")}<textarea name="notes" maxlength="2000">${esc(saved.notes)}</textarea></label>
    </section>`,ok:{label:ctx.gm?tr("save"):say("提交 GM","Request approval")},render:(_,d)=>applyAppearance(d.element)});
  if (!form) return;
  const fields=bookRuling.parse({...form,points:form.points===true});
  await prepare(ctx,book,level,"",{kind:"ruling",fields},verify);
  ctx.refresh();
}

export function spellRow(s:SpellDefinition,known:boolean,cl:number|null):PickRow {
  const cells=details(s,say,cl),display=text(s);
  const facts=["school","time","components","range","save","sr"].map(key=>cells[key]?.text);
  return {id:s.id,label:display.name,aliases:[s.name,s.cn,...spellTerms(s)],group:cells.school?.text,source:s.source,
    tags:known?[say("仅书内","In book")]:[],
    detail:`${s.name} · ${s.cn} · ${s.tier}\n${facts.join(" · ")}\n${display.summary}`};
}

async function customForm(title:string,s?:SpellDefinition) {
  const value=recordDefaults(s);
  const form=await foundry.applications.api.DialogV2.input({window:{title},rejectClose:false,
    content:`<section data-book-record>
      <p>${say("仅存手裁资料，不继承来源的规则、动作或法术位。","Reference only. No inherited rules, actions or slots.")}</p>
      <label>${say("名称","Name")}<input name="name" required maxlength="120" value="${esc(value.name)}"></label>
      <div>${recordFields.map(([key,cn,en])=>`<label>${say(cn,en)}<input name="${key}" maxlength="128" value="${esc(value[key]??"")}"></label>`).join("")}</div>
      <label>${say("摘要 / 手裁备注","Summary / manual notes")}<textarea name="summary" maxlength="8000">${esc(value.summary)}</textarea></label>
    </section>`,ok:{label:say("保存记录","Save record")},render:(_,d)=>applyAppearance(d.element)});
  return form && spellRecord.parse(form);
}

export async function addSpell(ctx:SheetContext,book:Book,level:number,cl:number|null,verify:Verify) {
  const {actor,viewer,hero,gm}=ctx,key=slotKey(book,level),row=actor.system.spellSlots[key];
  verify(book);
  const check=decision(undefined,undefined,viewer);
  const list=liveSpells().filter(s=>s.bindings.some(b=>b.book===book && b.level===level) && offeredSpell(s,viewer,check));
  const known=new Set(row?.known??[]),free=spontaneous(book);
  const inBook=new Set([...known,...row?.prepared??[],row?.special]);
  const rows=list.map(s=>spellRow(s,inBook.has(s.id),cl));
  const rule=hero && casting(hero,book,level);
  const writable=ctx.mode==="free" && !actor.isToken && (gm || !viewer.isGM && !actor.system.bond && !actor.system.masterLink) &&
    row && (!rule || rule.unlocked);
  const change=writable && !!row.capacity && canReprepare(actor,key,row);
  const modes=new Map<Mode,string>();
  if (change && (free || book==="wizard") && (!free || !rule || known.size<rule.limit)) modes.set("learn",say("加入已知","Learn"));
  if (change && !free && room(row)>0) modes.set("prepare",say("准备 +1","Prepare +1"));
  if (change && rule?.restricted && !row.special) modes.set("special",say("专用位（资格手裁）","Restricted (review eligibility)"));
  if (!modes.size) modes.set("browse",say("仅浏览","Browse only"));
  if (writable) {
    modes.set("base",say("用作定制基底","Customize a spell"));
    modes.set("blank",say("空白自定义","Blank spell"));
  }
  const title=`${tr(book)} · ${level} · ${say("添加法术","Add spell")}`;
  const dialog=new foundry.applications.api.DialogV2({
    window:{title,resizable:true},position:{width:Math.min(760,window.innerWidth-32)},modal:true,
    buttons:[{action:"close",label:tr("close"),type:"button"}],
    content:`<section data-book-picker="${key}"><header>${[...modes].map(([key,label])=>
      `<button type="button" data-book-mode="${key}">${label}</button>`).join("")}</header>
      <small>${!gm && writable?say("申请须经 GM 核准。","Edits require GM approval. "):""}
      ${free && !row?.known?say("首次加入将启用明确已知列表。","Learning enables an explicit known list."):""}
      ${say("选中即执行当前操作。","Selecting applies the active action.")}</small><div data-book-list></div></section>`
  });
  let selected:{mode:Mode;spell?:SpellDefinition}|undefined,dispose:(()=>void)|undefined;
  const closed=new Promise<void>(resolve=>dialog.addEventListener("close",()=>resolve(),{once:true}));
  await dialog.render({force:true});
  const host=dialog.element.querySelector<HTMLElement>("[data-book-list]");
  if (!host) {await dialog.close({animate:false});return;}
  applyAppearance(dialog.element);
  const controls=dialog.element.querySelectorAll<HTMLButtonElement>("[data-book-mode]");
  function choose(mode:Mode,spell?:SpellDefinition) {
    if (selected || mode==="browse" || !spell && mode!=="blank") return;
    selected={mode,spell};
    void dialog.close({animate:false}).catch(error=>{selected=undefined;report(error);});
  }
  function activate(mode:Mode) {
    if (mode==="blank") return choose(mode);
    for (const button of controls) button.setAttribute("aria-pressed",String(button.dataset.bookMode===mode));
    dispose?.();
    const options=rows.map(r=>({...r,disabled:mode==="browse" || mode==="learn" && known.has(r.id) ||
      (mode==="prepare" || mode==="special") && book==="wizard" && !!row.known && !known.has(r.id)}));
    dispose=mountPicker(host!,{title,rows:options,placeholder:say("中英文、别名、学派、描述符","Names, aliases, school, descriptors")},
      ({id})=>choose(mode,list.find(s=>s.id===id)));
    host!.querySelector<HTMLInputElement>("[data-pick-query]")?.focus();
  }
  for (const [mode] of modes) dialog.element.querySelector(`[data-book-mode="${mode}"]`)?.addEventListener("click",()=>activate(mode));
  activate([...modes.keys()][0]);
  await closed;
  dispose?.();
  if (!selected || selected.mode==="browse") return;
  const {mode,spell}=selected,guard=()=>verify(book,spell);
  guard();
  if (mode==="base" || mode==="blank") {
    const fields=await customForm(title,spell);
    if (fields) await prepare(ctx,book,level,spell?.id??"",{kind:"record",fields},guard);
  } else if (spell) await prepare(ctx,book,level,spell.id,{kind:mode},guard);
}

export function possibleMeta(ctx:SheetContext,book:Book,s:SpellDefinition) {
  return metaPlans(s,book).filter(p=>{
    const key=slotKey(book,p.level),slot=ctx.actor.system.spellSlots[key];
    return slot && room(slot)>0 && canReprepare(ctx.actor,key,slot) && (!ctx.hero || casting(ctx.hero,book,p.level).unlocked);
  });
}

export async function mountMeta(ctx:SheetContext,book:Book,s:SpellDefinition,plans:CastPlan[],verify:()=>void) {
  verify();
  const keys=(Object.keys(adjustments) as Meta[]).filter(k=>plans.some(p=>p.meta.includes(k)));
  const selected=(values:Meta[])=>plans.find(p=>sameMeta(p.meta,values));
  const data=await foundry.applications.api.DialogV2.input({
    window:{title:`${tr(book)} · ${text(s).name} · ${say("超魔","Metamagic")}`},rejectClose:false,
    content:`<section data-book-meta><p>${say("仅占高环通用位。专长与适用性手裁。","Uses one higher ordinary slot. Verify feats and eligibility.")}</p>
      ${keys.map(k=>`<label><input type="checkbox" name="${k}">${tr(k)} +${adjustments[k]}</label>`).join("")}
      <output></output></section>`,ok:{label:ctx.gm?say("准备","Prepare"):say("提交 GM","Request approval")},
    render:(_,d)=>{
      applyAppearance(d.element);
      const root=d.element.querySelector<HTMLElement>("[data-book-meta]")!;
      function update() {
        const plan=selected(keys.filter(k=>root.querySelector<HTMLInputElement>(`[name="${k}"]`)?.checked));
        root.querySelector("output")!.textContent=plan?`${plan.base} → ${plan.level} · ${say("待准备","Open")} ${
          room(ctx.actor.system.spellSlots[slotKey(book,plan.level)])} − 1`:say("请选择有空位的合法组合。","Select a legal combination with a free slot.");
        const ok=d.element.querySelector<HTMLButtonElement>('button[data-action="ok"]');
        if (ok) ok.disabled=!plan;
      }
      root.addEventListener("change",update);update();
    }});
  if (!data) return;
  const plan=selected(keys.filter(k=>data[k]===true));
  if (!plan) throw new LabError("NoSlots");
  return prepare(ctx,book,plan.base,s.id,{kind:"meta",meta:plan.meta,delta:1},verify);
}

export async function castPreview(ctx:SheetContext,book:Book,s:SpellDefinition,level:number,cl:number,dc:number|undefined,
  focus:string,verify:()=>void,token?:LabToken,plan?:CastPlan) {
  const range=spellRange(s.id,s.rule.en,cl),source=token??[...game.scenes.active?.tokens??[]]
    .find(t=>t.actor===ctx.actor && !t.hidden && t.object?.isVisible);
  const title=`${tr(book)} · ${text(s).name} · ${plan?`${plan.base} → `:""}${level}`;
  const cells=details(s,say,cl,plan);
  let clear:(()=>void)|undefined;
  try {
    const choice=await foundry.applications.api.DialogV2.input({window:{title},rejectClose:false,
      content:`<section data-book-cast><strong>${ctx.mode==="turn"?say("战斗回合","Combat turn"):say("脱战施法","Exploration")}
        · CL ${cl} · DC ${dc??"—"} · ${say("专注","Concentration")} ${esc(focus)}</strong>
        <p>${esc(`${cells.range?.text} · ${cells.save?.text} · SR ${cells.sr?.text}`)}</p>
        <p>${level?say("结算时自动扣位 −1","Automatic debit on settlement −1"):say("戏法不消耗次数","At will")}
        · ${say("目标与效果以下一步裁决为准。","Target and effect adjudicated in the next step.")}</p>
        ${!token || s.rule.kind!=="auto"?`<label><input type="checkbox" name="sr">${say("另掷过法抗（仅手裁）","Roll SR check separately (manual only)")}</label>`:""}
        ${source && range && !range.reference?`<label><input type="checkbox" data-book-range>${say("预览射程环（非区域模板）","Show range ring (not an area template)")}</label>`:""}
      </section>`,ok:{label:tr("next")},render:(_,d)=>{
        applyAppearance(d.element);
        const toggle=d.element.querySelector<HTMLInputElement>("[data-book-range]");
        if (source && range && toggle) toggle.addEventListener("change",()=>{
          clear?.();clear=undefined;
          if (!toggle.checked) return;
          try {verify();clear=drawRange(source,range);}
          catch (error) {report(error);}
          toggle.checked=!!clear;
        });
      }});
    if (!choice) return false;
    verify();
    if (choice.sr===true && (!token || s.rule.kind!=="auto")) await ctx.roll("SR",cl,title);
    return true;
  } finally {clear?.();}
}
