import type { Entry } from "../content/catalog";
import { catalogById } from "../content/catalog";
import { displayLabel, names, searchKey } from "../content/view";
import { localizeEntry } from "../content/locale";
import { naturalName } from "../content/natural";
import { report } from "../lab/authority";
import { applyAppearance } from "../sdk/skin";
import { say } from "../ux/settings";
import type { Eligibility, PickerOptions, PickResult, PickRow } from "./contract";

export type { Eligibility, PickerOptions, PickResult, PickRow } from "./contract";
const status=():Record<Eligibility,string>=>({
  met:say("✓ 满足","✓ Met"),missing:say("✗ 缺前置","✗ Missing"),review:say("? 需核对","? Review")
});
export function entryRow(entry:Entry):PickRow {
  return {id:entry.contentId,label:displayLabel(entry),aliases:[entry.en.name,entry.cn.name,...names(entry)],
    detail:localizeEntry(entry).description,source:entry.source};
}

const key=(value:string)=>searchKey(value.normalize("NFKC"));
export function pickerIndex(rows:readonly PickRow[]) {
  const index=rows.map(row=>({row,terms:[row.label,...row.aliases??[],row.group??"",...row.tags??[]].map(key)}));
  index.sort((a,b)=>naturalName(a.row.aliases?.find(v=>/^[a-z]/i.test(v))??a.row.label,
    b.row.aliases?.find(v=>/^[a-z]/i.test(v))??b.row.label) || naturalName(a.row.id,b.row.id));
  return (query:string,group="",state="")=>{
    const tokens=(query.normalize("NFKC").match(/\p{Script=Han}+|[^\p{Script=Han}\s]+/gu)??[]).map(key).filter(Boolean);
    return index.filter(({row,terms})=>(!group || row.group===group || row.tags?.includes(group)) &&
      (!state || row.state===state) && tokens.every(t=>terms.some(name=>name.includes(t)))).map(x=>x.row);
  };
}

function element<K extends keyof HTMLElementTagNameMap>(parent:HTMLElement,tag:K,text?:string) {
  const child=parent.ownerDocument.createElement(tag);
  if (text!==undefined) child.textContent=text;
  parent.append(child);
  return child;
}
function button(parent:HTMLElement,title:string,run:()=>void) {
  const el=element(parent,"button",title);
  el.type="button";
  el.addEventListener("click",event=>{event.stopPropagation();event.preventDefault();if (!el.disabled) run();});
  return el;
}
const width=40;
let serial=0;
export function mountPicker(parent:HTMLElement,options:PickerOptions,onSelect:(value:PickResult)=>void):()=>void {
  const root=element(parent,"section");
  root.dataset.pf1Picker="";
  applyAppearance(root);
  const index=pickerIndex(options.rows),badges=status();
  const bar=element(root,"header"),search=element(bar,"input"),count=element(bar,"output");
  search.type="search";search.autocomplete="off";search.maxLength=160;search.dataset.pickQuery="";
  search.placeholder=options.placeholder??say("按中文、英文或别名搜索…","Search names and aliases…");
  search.setAttribute("aria-label",options.title);
  search.setAttribute("role","combobox");search.setAttribute("aria-expanded","true");
  const chips=element(root,"nav");
  chips.setAttribute("aria-label",say("分类","Categories"));
  const groups=[...new Set(options.rows.flatMap(r=>[r.group,...r.tags??[]]).filter((s):s is string=>!!s))];
  let group=options.group??"",state="",matches:PickRow[]=[],cursor=0,page=0;
  for (const name of ["",...groups]) {
    const chip=button(chips,name||say("全部","All"),()=>{group=name;filter();});
    chip.dataset.pickGroup=name;
  }
  chips.hidden=!groups.length;
  const states=element(root,"nav");
  states.hidden=!options.rows.some(r=>r.state);
  for (const [k,label] of [["",say("不限前置","All prerequisites")],...Object.entries(badges)]) {
    const chip=button(states,label,()=>{state=k;filter();});
    chip.dataset.pickState=k;
  }
  const body=element(root,"div");
  body.dataset.pickBody="";
  const list=element(body,"div"),preview=element(body,"aside");
  list.dataset.pickResults="";list.id=`pf1-picker-${++serial}`;list.setAttribute("role","listbox");
  search.setAttribute("aria-controls",list.id);
  preview.dataset.pickPreview="";
  const footer=element(root,"footer");
  const prev=button(footer,say("上一页","Previous"),()=>highlight((page-1)*width,true));
  const next=button(footer,say("下一页","Next"),()=>highlight((page+1)*width,true));
  const choose=button(footer,say("选择","Select"),()=>select(matches[cursor]));
  choose.dataset.pickConfirm="";
  const custom=options.custom?button(footer,say("使用自定义名称","Use custom name"),()=>{
    const value=search.value.trim();
    if (value) onSelect({id:"",custom:value});
  }):null;
  if (custom) custom.dataset.pickCustom="";
  function select(row?:PickRow) {if (row && !row.disabled) onSelect({id:row.id});}
  function draw() {
    list.replaceChildren();
    prev.disabled=page===0;next.disabled=(page+1)*width>=matches.length;
    count.textContent=`${matches.length} · ${page+1} / ${Math.max(1,Math.ceil(matches.length/width))}`;
    for (const [k,row] of matches.slice(page*width,(page+1)*width).entries()) {
      const pos=page*width+k;
      const btn=button(list,row.label,()=>select(row));
      btn.id=`${list.id}-${pos}`;btn.dataset.pickId=row.id;btn.setAttribute("role","option");
      btn.setAttribute("aria-disabled",String(!!row.disabled));
      if (row.state) element(btn,"small",badges[row.state]).dataset.eligibility=row.state;
      btn.addEventListener("pointerenter",()=>highlight(pos));
      btn.addEventListener("focus",()=>highlight(pos));
    }
  }
  function highlight(i:number,scroll=false) {
    cursor=Math.max(0,Math.min(matches.length-1,i));
    const n=Math.floor(cursor/width);
    if (page!==n) {page=n;draw();}
    const row=matches[cursor];
    choose.disabled=!row || !!row.disabled;
    preview.replaceChildren();
    if (!row) {
      search.removeAttribute("aria-activedescendant");
      element(preview,"p",say("没有匹配项","No matches"));return;
    }
    for (const [k,node] of [...list.children].entries()) node.setAttribute("aria-selected",String(k===cursor%width));
    const target=list.children[cursor%width];
    search.setAttribute("aria-activedescendant",target.id);
    if (scroll) target.scrollIntoView?.({block:"nearest"});
    element(preview,"strong",row.label);
    if (row.state) element(preview,"small",badges[row.state]).dataset.eligibility=row.state;
    if (row.detail) element(preview,"p",row.detail);
    if (row.source) element(preview,"small",row.source);
  }
  function filter(initial=false) {
    matches=index(search.value,group,state);
    if (custom) custom.disabled=!search.value.trim();
    for (const el of chips.querySelectorAll<HTMLElement>("button")) el.setAttribute("aria-pressed",String(el.dataset.pickGroup===group));
    for (const el of states.querySelectorAll<HTMLElement>("button")) el.setAttribute("aria-pressed",String(el.dataset.pickState===state));
    const pos=initial?matches.findIndex(r=>r.id===options.selected):-1;
    page=Math.floor(Math.max(pos,0)/width);draw();highlight(pos,initial && pos>=0);
  }
  search.addEventListener("input",event=>{event.stopPropagation();if (!(event as InputEvent).isComposing) filter();});
  search.addEventListener("compositionend",()=>filter());
  search.addEventListener("change",event=>event.stopPropagation());
  root.addEventListener("keydown",event=>{
    if (event.isComposing || event.keyCode===229) return;
    if (event.key==="ArrowDown" || event.key==="ArrowUp") {
      event.preventDefault();event.stopPropagation();
      highlight(cursor+(event.key==="ArrowDown"?1:-1),true);search.focus();
    } else if (event.key==="Enter" && event.target===search) {
      event.preventDefault();event.stopPropagation();select(matches[cursor]);
    }
  });
  filter(true);
  return ()=>root.remove();
}

export async function pick(options:PickerOptions):Promise<PickResult|undefined> {
  const dialog=new foundry.applications.api.DialogV2({
    window:{title:options.title,resizable:true},position:{width:Math.min(700,window.innerWidth-32)},
    content:'<div data-picker-window></div>',modal:true,buttons:[{action:"close",label:say("取消","Cancel"),type:"button"}]
  });
  let result:PickResult|undefined;
  const closed=new Promise<void>(resolve=>dialog.addEventListener("close",()=>resolve(),{once:true}));
  await dialog.render({force:true});
  const host=dialog.element.querySelector<HTMLElement>("[data-picker-window]");
  if (!host) {await dialog.close({animate:false});return;}
  mountPicker(host,options,value=>{
    if (result) return;
    result=value;
    void dialog.close({animate:false}).catch(error=>{result=undefined;report(error);});
  });
  host.querySelector<HTMLInputElement>("[data-pick-query]")?.focus();
  await closed;
  return result;
}

const bindings=new WeakMap<HTMLSelectElement,{trigger:HTMLButtonElement;rows?:readonly PickRow[];title:string}>();
export function filterChoices(parent:HTMLElement,choices:readonly {field:HTMLInputElement;row:PickRow}[],custom?:HTMLTextAreaElement) {
  if (!parent.prepend || !choices.length) return;
  const toolbar=parent.ownerDocument.createElement("div");
  toolbar.dataset.pickMany="";
  parent.prepend(toolbar);
  const search=element(toolbar,"input");
  search.type="search";
  search.placeholder=say("筛选预设…","Filter presets…");
  search.setAttribute("aria-label",search.placeholder);
  const tags=element(toolbar,"div");
  const find=pickerIndex(choices.map(c=>c.row));
  function draw() {
    const visible=new Set(find(search.value).map(row=>row.id));
    tags.replaceChildren();
    for (const {field,row} of choices) {
      const label=field.closest("label");
      if (label) label.hidden=!visible.has(row.id);
      if (field.type==="checkbox"?field.checked:field.valueAsNumber>0) {
        const tag=button(tags,`${row.label}${field.disabled?"":" ×"}`,()=>{
          if (field.type==="checkbox") field.checked=false;else field.value="0";
          field.dispatchEvent(new (field.ownerDocument.defaultView?.Event??Event)("input",{bubbles:true}));
        });
        tag.disabled=field.disabled;
      }
    }
    if (!custom) return;
    const values=custom.value.split(/[,，;；、\r\n]+/).map(s=>s.trim()).filter(Boolean);
    for (const [i,v] of values.entries()) button(tags,`${v} ×`,()=>{
      custom!.value=values.filter((_,n)=>n!==i).join("\n");
      custom!.dispatchEvent(new (parent.ownerDocument.defaultView?.Event??Event)("input",{bubbles:true}));
    });
  }
  parent.addEventListener("input",draw);
  draw();
}
export function bindPicker(select:HTMLSelectElement,rows?:readonly PickRow[],title?:string) {
  if (!select?.ownerDocument?.createElement || !select.after || !select.options || select.multiple) return;
  const caption=title||select.getAttribute("aria-label")||select.labels?.[0]?.firstChild?.textContent?.trim()||select.name||say("选择","Select");
  const old=bindings.get(select);
  if (old && old.trigger.parentElement===select.parentElement) {
    old.rows=rows;old.title=caption;refreshSelect(select);return;
  }
  const trigger=select.ownerDocument.createElement("button");
  trigger.type="button";trigger.dataset.pickerFor=select.name;
  const binding={trigger,rows,title:caption};
  bindings.set(select,binding);
  select.hidden=true;select.after(trigger);
  trigger.addEventListener("click",async event=>{
    event.preventDefault();event.stopPropagation();
    if (select.matches(":disabled") || trigger.disabled) return;
    const source=new Map(binding.rows?.map(r=>[r.id,r]));
    const choices=[...select.options].filter(o=>!o.hidden).map(o=>{
      const entry=o.dataset.contentId===o.value?catalogById.get(o.value):undefined;
      const row=source.get(o.value)??(entry?entryRow(entry):undefined);
      return {...row,id:o.value,label:row?.label||o.label||o.textContent||"—",
        disabled:o.matches(":disabled") || row?.disabled};
    });
    trigger.disabled=true;
    try {
      const result=await pick({title:binding.title,rows:choices,selected:select.value});
      if (!result || !select.isConnected || select.matches(":disabled") || bindings.get(select)!==binding) return;
      const other=[...select.options].find(o=>o.value===result.id && !o.hidden && !o.matches(":disabled"));
      if (!other || binding.rows?.some(r=>r.id===result.id && r.disabled)) return;
      select.value=result.id;
      const NativeEvent=select.ownerDocument.defaultView?.Event??Event;
      for (const key of ["input","change"]) select.dispatchEvent(new NativeEvent(key,{bubbles:true}));
    } catch (error) {report(error);}
    finally {refreshSelect(select);}
  });
  select.addEventListener("change",()=>refreshSelect(select));
  refreshSelect(select);
}

function refreshSelect(select:HTMLSelectElement) {
  const entry=bindings.get(select);
  if (!entry) return;
  const {trigger,rows,title}=entry;
  trigger.textContent=`⌕ ${rows?.find(r=>r.id===select.value)?.label||select.selectedOptions[0]?.label||say("搜索选择","Search")}`;
  trigger.title=title;trigger.setAttribute("aria-label",`${title} · ${trigger.textContent}`);
  trigger.disabled=select.disabled;
}

const surfaces="[data-sheet-root],[data-native-sheet],[data-pf1-panel],[data-profile-editor],[data-growth-stage],"+
  "[data-inventory-create],[data-feature-form],[data-book-record],[data-feature-picker],[data-attack-confirm],"+
  ".reborn-card,.reborn-battle,.reborn-quick-search,.reborn-core-actor,.reborn-party,.reborn-route,.reborn-shop";
export function initPickers() {
  const observers=new WeakMap<object,MutationObserver>();
  Hooks.on("renderApplicationV2",(app,html)=>{
    if (!app || typeof app!=="object") return;
    observers.get(app)?.disconnect();
    if (!html?.querySelector || !html.querySelector(surfaces) && !html.matches?.(surfaces)) return;
    const update=(select:HTMLSelectElement)=>{
      if (!select.closest(surfaces) || select.multiple) return;
      if (bindings.has(select)) refreshSelect(select);
      else if (!select.hidden && select.options.length>12) bindPicker(select);
    };
    for (const select of html.querySelectorAll<HTMLSelectElement>("select")) update(select);
    const observer=new MutationObserver(records=>{
      const touched=new Set<HTMLSelectElement>();
      for (const record of records) {
        const select=(record.target as Element).closest?.<HTMLSelectElement>("select");
        if (select) touched.add(select);
        for (const node of record.addedNodes) if (node.nodeType===1) {
          const el=node as Element;
          if (el.tagName==="SELECT") touched.add(el as HTMLSelectElement);
          else for (const child of el.querySelectorAll<HTMLSelectElement>("select")) touched.add(child);
        }
      }
      for (const select of touched) if (html.contains(select)) update(select);
    });
    observer.observe(html,{childList:true,subtree:true,attributes:true,attributeFilter:["disabled","selected"]});
    observers.set(app,observer);
  });
  Hooks.on("closeApplicationV2",app=>{observers.get(app)?.disconnect();observers.delete(app);});
}
