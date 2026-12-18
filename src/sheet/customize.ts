import { report, scope } from "../lab/authority";
import { applyAppearance } from "../sdk/skin";
import { say } from "../ux/settings";
import { arrange, preferencesFor, slotsOf, widgetRegistry, zonesOf, type Blueprint, type Customization } from "./layout";

export async function customize(b:Blueprint) {
  const draft=preferencesFor(b);
  const dialog=new foundry.applications.api.DialogV2({
    window:{title:`${say("自定义格子与元素","Customize widgets & fields")} · ${b.name}`,resizable:true},
    content:'<section data-widget-options></section>',modal:true,position:{width:540},
    buttons:[{action:"close",type:"button",label:say("取消","Cancel")}]
  });
  await dialog.render({force:true});
  const root=dialog.element.querySelector<HTMLElement>("[data-widget-options]")!;
  applyAppearance(root);
  function node<K extends keyof HTMLElementTagNameMap>(parent:HTMLElement,tag:K,value?:string) {
    const el=root.ownerDocument.createElement(tag);
    if (value!==undefined) el.textContent=value;
    parent.append(el);
    return el;
  }
  function button(parent:HTMLElement,label:string,fn:()=>void) {
    const el=node(parent,"button",label);
    el.type="button";
    el.addEventListener("click",fn);
    return el;
  }
  function list(kind:keyof Customization,id:string,title:string,items:[string,string][]) {
    if (!items.length) return;
    const group=node(root,"details");
    group.dataset[kind]=id;
    node(group,"summary",title);
    const box=node(group,"div");
    const prefs={...kind==="widgets"?b.defaults?.[id]:undefined,...draft[kind][id]};
    const hidden=new Set(prefs.hidden),ordered=arrange(items,i=>i[0],prefs,true);
    function save() {draft[kind][id]={order:ordered.map(i=>i[0]),hidden:[...hidden]};}
    function draw() {
      box.replaceChildren();
      ordered.forEach(([key,label],idx)=>{
        const row=node(box,"div"),holder=node(row,"label"),check=node(holder,"input");
        row.dataset.option=key;
        check.type="checkbox";check.checked=!hidden.has(key);holder.append(label);
        check.addEventListener("change",()=>{if (check.checked) hidden.delete(key);else hidden.add(key);save();});
        for (const step of [-1,1]) {
          const n=idx+step;
          const action=button(row,step<0?"↑":"↓",()=>{
            [ordered[n],ordered[idx]]=[ordered[idx],ordered[n]];
            save();draw();
            box.children[n]?.querySelector("input")?.focus();
          });
          action.disabled=n<0 || n>=items.length;
          action.setAttribute("aria-label",`${label} ${step<0?say("上移","Move up"):say("下移","Move down")}`);
        }
      });
    }
    draw();
  }
  const bar=node(root,"header");
  let saving=false;
  async function commit(reset:boolean) {
    if (saving) return;
    saving=true;
    try {
      const all={...game.settings.get(scope,"sheetWidgets")};
      if (reset) delete all[b.id];else all[b.id]=draft;
      await game.settings.set(scope,"sheetWidgets",all);
      await dialog.close({animate:false});
    } catch (error) {saving=false;report(error);}
  }
  button(bar,say("应用","Apply"),()=>void commit(false)).dataset.apply="";
  button(bar,say("恢复此布局默认值","Reset this layout"),()=>void commit(true)).dataset.reset="";
  node(root,"h3",say("分区内的格子","Widgets by section"));
  const used=new Set<string>();
  for (const zone of zonesOf(b)) list("zones",zone.id,zone.name,zone.widgets.map(({id})=>{
    used.add(id);const def=widgetRegistry.get(id)!;return [id,say(def.cn,def.en)];
  }));
  node(root,"h3",say("格子内的字段、列与操作","Fields, columns and actions"));
  for (const id of used) {
    const def=widgetRegistry.get(id)!;
    list("widgets",id,say(def.cn,def.en),slotsOf(def).map(([key,cn,en])=>[key,say(cn,en)]));
  }
}
