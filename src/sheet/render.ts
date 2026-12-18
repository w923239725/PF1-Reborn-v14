import { report } from "../lab/authority";
import { applyAppearance } from "../sdk/skin";
import { openStyle } from "../sdk/style";
import { say } from "../ux/settings";
import type { Model } from "./actor";
import type { Cell, Cells, SheetGroup, SheetRow, SlotDef, WidgetData, WidgetDef } from "./contract";
import { arrange, openCustomization, orderSlots, preferencesFor, widgetRegistry, type Blueprint, type Zone } from "./layout";

export interface DisplayState {
  tab?:string;book?:string;full?:boolean;native?:boolean;
  expanded:Map<string,boolean>;
  drafts:Map<string,{base:string;value:string}>;
}
export function renderSheet(root:HTMLElement,model:Model,b:Blueprint,state:DisplayState,remount:()=>void,npc:boolean) {
  const prefs=preferencesFor(b);
  root.replaceChildren();
  applyAppearance(root);
  root.dataset.pf1Layout=b.id;
  root.dataset.sheetMode=b.mode;
  function el<K extends keyof HTMLElementTagNameMap>(parent:HTMLElement,tag:K,value?:string) {
    const child=parent.ownerDocument.createElement(tag);
    if (value!==undefined) child.textContent=value;
    parent.append(child);
    return child;
  }
  function button(parent:HTMLElement,value:string,action:()=>unknown,quick?:()=>unknown) {
    const node=el(parent,"button",value);
    node.type="button";
    node.addEventListener("click",event=>{
      event.preventDefault();event.stopPropagation();
      if (node.disabled || !node.isConnected) return;
      node.disabled=true;
      void Promise.resolve().then(event.shiftKey && quick?quick:action).catch(report).finally(()=>{node.disabled=false;});
    });
    return node;
  }
  function input(box:HTMLElement,c:Cell,name:string,path:string) {
    const initial=c.value??c.text;
    const control=c.input==="notes"?el(box,"textarea"):c.input==="select"?el(box,"select"):el(box,"input");
    control.setAttribute("aria-label",name);
    control.setAttribute("form","");
    if (c.input==="select") for (const opt of c.options??[]) el(control,"option",opt.label).value=opt.value;
    control.value=initial;
    control.disabled=c.disabled || !c.run;
    let typed=false;
    const commit=async()=>{
      if (control.disabled || !control.isConnected || !c.run) return;
      const value=control.value;
      if (value===initial && !(typed && /^[+-]/.test(value))) return;
      typed=false;
      control.disabled=true;
      try {
        await c.run(value);
        if (c.input==="notes") state.drafts.delete(path);
        else if (control.isConnected) control.value=initial;
      } catch (error) {if (c.input!=="notes") control.value=initial;report(error);}
      finally {control.disabled=false;}
    };
    if (c.input==="notes") {
      const draft=state.drafts.get(path);
      if (draft && draft.value!==initial) {
        control.value=draft.value;
        if (draft.base!==initial) el(box,"p",say("原文已更新，请先核对草稿。","Source changed; review your draft before saving."));
      } else state.drafts.delete(path);
      control.addEventListener("input",()=>{
        if (control.value===initial) state.drafts.delete(path);
        else state.drafts.set(path,{base:initial,value:control.value});
      });
      if (!control.disabled) {
        button(box,say("保存","Save"),commit);
        button(box,say("放弃草稿","Discard draft"),()=>{state.drafts.delete(path);control.value=initial;});
      }
    } else {
      if (c.input==="number") {
        control.inputMode="text";
        control.addEventListener("input",()=>{typed=true;});
        (control as HTMLElement).addEventListener("wheel",event=>{
          if (control.ownerDocument.activeElement!==control || !event.deltaY || control.disabled) return;
          event.preventDefault();
          const v=control.value.trim();
          if (!/^(?:[+-]|=-?)?\d+$/.test(v)) return;
          const base=/^[+-]/.test(v) && (typed || v!==initial)?Number(initial):0;
          const n=Math.max(c.min??-Infinity,base+Number(v.replace(/^=/,""))-Math.sign(event.deltaY));
          typed=false;
          control.value=n===Number(initial)?initial:n<0?`=${n}`:String(n);
        },{passive:false});
        control.addEventListener("blur",()=>void commit());
      }
      control.addEventListener("change",()=>void commit());
    }
    (control as HTMLElement).addEventListener("keydown",event=>{
      event.stopPropagation();
      if (event.isComposing) return;
      if (event.key==="Escape" && c.input!=="notes") {control.value=initial;typed=false;}
      if (event.key==="Enter" && (c.input!=="notes" || event.ctrlKey || event.metaKey)) {event.preventDefault();void commit();}
    });
  }
  function paint(box:HTMLElement,c:Cell,name:string,path:string) {
    if (c.detail) {
      box.title=c.detail;
      box.dataset.detail="";
      box.setAttribute("aria-description",c.detail);
      box.tabIndex=0;
    }
    if (c.tone) box.dataset.tone=c.tone;
    if (c.input) input(box,c,name,path);
    else {
      const out=c.run || c.disabled?button(box,c.text,()=>c.run?.(),c.quick):el(box,"strong",c.text);
      if (out.tagName==="BUTTON") {
        (out as HTMLButtonElement).disabled=!!c.disabled || !c.run;
        out.setAttribute("aria-label",`${name} · ${c.text}`);
        if (c.active!==undefined) out.setAttribute("aria-pressed",String(c.active));
      }
      if (c.image) {
        const image=el(out,"img");
        image.alt="";image.loading="lazy";image.src=c.image;
        out.prepend(image);
      }
    }
    if (c.progress && c.progress.max>0) {
      const bar=el(box,"progress");
      bar.max=c.progress.max;bar.value=c.progress.value;bar.setAttribute("aria-label",name);
    }
  }
  function fields(parent:HTMLElement,id:string,defs:readonly SlotDef[]|undefined,cells?:Cells) {
    if (!cells) return;
    const grid=el(parent,"div");
    grid.dataset.slots="";
    for (const [key,cn,en] of orderSlots(defs,b,prefs,id)) {
      const cell=cells[key];
      if (!cell) continue;
      const box=el(grid,"div"),name=say(cn,en);
      box.dataset.slot=key;
      if (defs!==widgetRegistry.get(id)?.tools) el(box,"small",name);
      paint(box,cell,name,`${id}/${key}`);
    }
    if (!grid.childElementCount) grid.remove();
  }
  function fold(parent:HTMLElement,path:string,title:string,open:boolean) {
    const details=el(parent,"details");
    details.open=state.expanded.get(path)??open;
    const heading=el(details,"summary",title);
    details.addEventListener("toggle",()=>{if (details.isConnected) state.expanded.set(path,details.open);});
    return {details,heading};
  }
  function group(parent:HTMLElement,def:WidgetDef,g:SheetGroup) {
    const path=`${def.id}/${g.id}`;
    const {details,heading}=fold(parent,path,`${g.title} · ${g.rows.length}`,g.open??!!g.rows.length);
    details.dataset.group=g.id;
    if (g.book) details.dataset.quickBook=g.id;
    if (g.summary) el(heading,"small",g.summary);
    fields(heading,def.id,def.tools,g.tools);
    const columns=orderSlots(def.columns,b,prefs,def.id);
    if (!columns.length || !g.rows.length) return;
    const wrap=el(details,"div"),table=el(wrap,"table");
    wrap.dataset.tableScroll="";
    const head=el(el(table,"thead"),"tr");
    for (const [key,cn,en] of columns) el(head,"th",say(cn,en)).dataset.column=key;
    const body=el(table,"tbody");
    function rows(list:SheetRow[],level:number) {
      for (const row of list) {
        const tr=el(body,"tr");
        tr.dataset.row=row.id;
        const key=`${path}/${row.id}`,open=state.expanded.get(key)??true;
        for (const [idx,[k,cn,en]] of columns.entries()) {
          const td=el(tr,"td"),c=row.cells[k];
          td.dataset.slot=k;
          if (!idx) {
            td.style.paddingInlineStart=`${level+0.4}em`;
            if (row.children?.length) button(td,open?"▾":"▸",()=>{
              state.expanded.set(key,!open);body.replaceChildren();rows(g.rows,0);
            }).setAttribute("aria-expanded",String(open));
          }
          if (c) paint(td,c,say(cn,en),`${key}/${k}`);
        }
        if (open && row.children) rows(row.children,level+1);
      }
    }
    rows(g.rows,0);
  }
  function widget(parent:HTMLElement,def:WidgetDef,data:WidgetData) {
    fields(parent,def.id,def.fields,data.fields);
    const books=data.books;
    if (books?.length) {
      const tabs=el(parent,"nav"),panel=el(parent,"div");
      function select(book:typeof list[number]) {
        state.book=book.id;
        for (const btn of tabs.querySelectorAll("button")) btn.setAttribute("aria-pressed",String(btn.dataset.book===book.id));
        panel.replaceChildren();
        fields(panel,def.id,def.fields,book.fields);
        for (const g of data.groups??[]) if (g.book===book.id) group(panel,def,g);
      }
      const list=books;
      for (const book of list) button(tabs,book.title,()=>select(book)).dataset.book=book.id;
      select(list.find(v=>v.id===state.book)??list[0]);
    } else {
      if (books) el(parent,"p",say("没有已启用的法术书。","No active spellbooks."));
      for (const g of data.groups??[]) group(parent,def,g);
    }
  }
  function zone(parent:HTMLElement,z:Zone) {
    const grid=el(parent,"section");
    grid.dataset.zone=z.id;
    grid.style.setProperty("--columns",String(z.columns));
    for (const w of arrange(z.widgets,x=>x.id,prefs.zones[z.id])) {
      const def=widgetRegistry.get(w.id)!,data=model[w.id];
      if (!data) continue;
      const {details}=fold(grid,`${z.id}/${w.id}`,say(def.cn,def.en),!w.collapsed);
      details.dataset.widget=w.id;
      details.style.setProperty("--span",String(w.colSpan));
      widget(details,def,data);
    }
  }
  const tools=el(root,"header");
  el(tools,"b",b.name);
  button(tools,say("外观","Appearance"),openStyle).dataset.stylePicker="";
  button(tools,say("自定义格子与元素","Customize widgets & fields"),()=>openCustomization(b)).dataset.customize="";
  if (npc) button(tools,state.full?say("精简卡","Compact"):say("完整卡","Full sheet"),()=>{state.full=!state.full;remount();});
  const native=root.parentElement!.querySelector<HTMLElement>("[data-native-sheet]")!;
  const content=el(root,"div");
  const toggle=button(tools,"",()=>{state.native=!state.native;sync();});
  function sync() {
    native.hidden=!state.native;content.hidden=!!state.native;
    toggle.textContent=state.native?say("返回卡面","Back to sheet"):say("完整表单与工具","Forms & tools");
  }
  sync();
  zone(content,b.header);
  if (b.tabs) {
    const nav=el(content,"nav"),page=el(content,"main");
    nav.dataset.sheetTabs="";
    function select(tab:Zone) {
      state.tab=tab.id;
      for (const btn of nav.querySelectorAll("button")) btn.setAttribute("aria-pressed",String(btn.dataset.tab===tab.id));
      page.replaceChildren();zone(page,tab);
    }
    const tabs=b.tabs;
    tabs.forEach((tab,i)=>{
      const target=button(nav,tab.name,()=>select(tab));
      target.dataset.tab=tab.id;
      target.addEventListener("keydown",event=>{
        const index=event.key==="Home"?0:event.key==="End"?tabs.length-1:event.key==="ArrowLeft"?
          (i+tabs.length-1)%tabs.length:event.key==="ArrowRight"?(i+1)%tabs.length:-1;
        if (index<0) return;
        event.preventDefault();event.stopPropagation();
        select(tabs[index]);
        nav.querySelectorAll("button")[index].focus();
      });
    });
    select(b.tabs.find(z=>z.id===state.tab)??b.tabs[0]);
  } else for (const z of b.zones??[]) zone(content,z);
}
