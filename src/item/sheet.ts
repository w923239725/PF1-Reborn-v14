import { sealedLocaleItem } from "../content/actor-locale";
import { readableItem } from "../content/view";
import { report } from "../lab/authority";
import { LabError } from "../lab/settlement";
import { pick } from "../picker";
import { appearance } from "../qol/appearance";
import { addAttack } from "../sheet/attack-create";
import { buildActorViewModel } from "../sheet/actor";
import type { SheetRow } from "../sheet/contract";
import { say } from "../ux/settings";
import { buildItemViewModel, containerRows, tabs, type ItemViewModel, type Tab } from "./editor";
import { button, categories, detailFields, field, node, tagOptions } from "./editor-fields";
import { actionsPanel, changesPanel } from "./editor-rules";
import { itemEditor } from "./service";

type Sheet=foundry.applications.sheets.ItemSheetV2 & {
  isEditable?:boolean;
  close(...args:unknown[]):Promise<unknown>;
  render(...args:unknown[]):Promise<unknown>;
  _processSubmitData?(...args:unknown[]):Promise<unknown>;
};
type Item=foundry.documents.Item;
type State={dirty:()=>boolean;busy:()=>boolean;changed:()=>boolean;conflict:()=>void;current:()=>boolean};
const drafts=new WeakMap<Sheet,State>();
const bound=new WeakSet<Sheet>(),forms=new WeakSet<HTMLFormElement>(),mounted=new WeakSet<HTMLElement>();
const activeTabs=new WeakMap<Sheet,Tab>();
const views=new Map<Sheet,{html:HTMLElement;card:HTMLElement}>();

// The native draft guard only sees named document controls. The item editor
// instead owns a detached, typed draft (including rows that aren't in the DOM).
function guard(app:Sheet,card:HTMLElement) {
  const form=card.closest("form");
  if (form && !forms.has(form)) {
    forms.add(form);
    form.addEventListener("submit",event=>{event.preventDefault();event.stopImmediatePropagation();},true);
  }
  if (bound.has(app)) return;
  bound.add(app);
  app._processSubmitData=async()=>{};
  const draw=app.render,close=app.close;
  let asking=false;
  app.render=async(...args)=>{
    const draft=drafts.get(app);
    if (draft?.current() && (draft.busy() || draft.dirty())) {
      if (!draft.busy() && draft.changed()) draft.conflict();
      return app;
    }
    drafts.delete(app);
    return draw.apply(app,args);
  };
  app.close=async(...args)=>{
    const draft=drafts.get(app);
    if (draft?.current() && (asking || draft.busy())) return app;
    if (draft?.current() && draft.dirty()) {
      asking=true;
      try {
        if (!await foundry.applications.api.DialogV2.confirm({window:{title:say("未保存的修改","Unsaved changes")},
          content:`<p>${say("放弃这张物品卡的草稿并关闭？","Discard this item draft and close?")}</p>`,rejectClose:false})) return app;
      } finally {asking=false;}
    }
    drafts.delete(app);
    return close.apply(app,args);
  };
}

function mask(html:HTMLElement,card:HTMLElement,item:Item) {
  const label=appearance(item.system);
  const native=[...card.querySelectorAll<HTMLButtonElement>(":scope > button[data-reborn=identify],:scope > button[data-reborn=reveal]")];
  card.replaceChildren();
  node(card,"h3",label);
  node(card,"p",`${say("未鉴定","Unidentified")}${item.type==="gear"?` · ${item.system.weight} lb`:""}`);
  card.append(...native);
  const title=html.querySelector(".window-title");
  if (title) {
    title.textContent=label;
    title.removeAttribute("title");
    title.removeAttribute("data-tooltip");
  }
  html.querySelector("[data-original-page]")?.remove();
  html.querySelector("[data-page-language]")?.remove();
  const body=card.closest<HTMLElement>(".window-content");
  if (body) {body.hidden=false;body.style.removeProperty("display");}
}

function contentsPanel(parent:HTMLElement,item:Item,canMove:boolean,current:()=>boolean,reload:()=>void) {
  const actor=item.parent,rows=containerRows(item);
  const sum=(key:"weight"|"carried"|"price")=>Number(rows.reduce((n,row)=>n+row[key],0).toFixed(2));
  node(parent,"h4",`${rows.length} · ${sum("weight")} lb → ${sum("carried")} lb · ${sum("price")} cp`);
  if (!actor || !actor.isOwner) return;
  const search=node(parent,"input");
  search.type="search";search.dataset.itemSearch="";
  search.placeholder=say("搜索容器中的物品","Search contents");
  search.setAttribute("aria-label",search.placeholder);
  // Reuse the inventory's permission-, revision- and capacity-checked commands.
  function moves() {
    if (!current()) throw new LabError("Conflict");
    const model=buildActorViewModel({actor:item.parent!,isEditable:true},reload,current);
    const flatten=(list:SheetRow[]):SheetRow[]=>list.flatMap(row=>[row,...flatten(row.children??[])]);
    return (model["inventory-grouped"]?.groups??[]).flatMap(group=>flatten(group.rows));
  }
  if (canMove) button(parent,"pack",say("＋ 放入物品","＋ Pack item"),async()=>{
    const candidates=moves().filter(r=>r.id!==item.id && r.cells.container?.run && r.cells.container.value!==item.id &&
      r.cells.container.options?.some(opt=>opt.value===item.id));
    const result=await pick({title:say("放入物品","Pack item"),rows:candidates.map(r=>({id:r.id,label:r.cells.name!.text}))});
    if (result) await candidates.find(r=>r.id===result.id)?.cells.container?.run?.(item.id);
  });
  const list=node(parent,"div");
  for (const row of rows) {
    const line=node(list,"footer");
    line.dataset.itemContent=row.id;
    button(line,"open-content",row.label,row.open);
    node(line,"span",`×${row.quantity} · ${row.weight} lb · ${row.price} cp`);
    if (canMove) button(line,"unpack",say("移出","Unpack"),async()=>{
      const run=moves().find(r=>r.id===row.id)?.cells.container?.run;
      if (!run) throw new LabError("Blocked");
      await run("");
    });
    search.addEventListener("input",()=>{line.hidden=!row.label.toLowerCase().includes(search.value.trim().toLowerCase());});
  }
}

function sidebar(parent:HTMLElement,vm:ItemViewModel,redraw:()=>void) {
  const v=vm.value,d=v.details,g=v.gear;
  const category={category:d.category};
  if (g) {
    const rows=categories();
    field(parent,category,"category",say("品类","Category"),{required:true,rows,locked:!!vm.product,change:()=>{
      if (rows.some(r=>r.id===category.category)) {vm.changeCategory(category.category);redraw();}
    }});
    const locked=!!vm.product;
    field(parent,g,"quantity",say("数量","Quantity"),{num:[0,1000000],required:true,locked});
    field(parent,g,"weight",say("重量 lb","Weight lb"),{num:[0,1000000,0.01],required:true,locked});
    field(parent,g,"price",say("单价 cp","Price cp"),{num:[0,1e11],required:true,locked});
    field(parent,g,"carried",say("随身携带","Carried"),{bool:true});
    field(parent,g,"equipped",say("已装备","Equipped"),{bool:true});
    node(parent,"small",say("已鉴定 · 使用原生密封工具更改外观","Identified · use the seal controls to change appearance"));
  } else {
    node(parent,"b",game.i18n.localize(`TYPES.Item.${d.category}`));
    if (d.category!=="buff") field(parent,v,"enabled",say("启用","Active"),{bool:true});
  }
  const summary=node(parent,"output");
  summary.dataset.itemSummary="";
  function update() {
    const badges=[d.subType,d.slot,d.school,d.components,d.duration,
      d.level!=null?`${d.category==="spell"?say("环级","Level"):"CL"} ${d.level}`:"",
      d.charges!=null?`${d.charges}/${d.maximum??"—"}`:"",d.enhancement?`+${d.enhancement}`:"",
      d.category==="weapon" && d.count?`${d.count}d${d.faces??"?"} · ${d.threshold??20}–20/×${d.multiplier??2}`:"",
      g && (d.category==="armor" || d.category==="shield")?
        `AC +${g.defense+(d.enhancement??0)} · ACP −${g.penalty} · DEX ${g.dexCap<0?"—":g.dexCap} · ASF ${d.failure??0}%`:"",
      g?`${Number((g.quantity*g.weight).toFixed(2))} lb · ${g.quantity*g.price} cp`:""];
    summary.textContent=badges.filter(Boolean).join(" · ");
  }
  update();
  return update;
}

function mount(app:Sheet,root:HTMLElement,card:HTMLElement) {
  const item=app.item,user=game.user;
  const vm=buildItemViewModel(item),v=vm.value,d=v.details;
  const mayEdit=()=>app.isEditable!==false;
  const editor=itemEditor(item,mayEdit()),editable=editor.mode!=="read";
  root.dataset.itemMode=editor.mode;
  const snapshot=()=>JSON.stringify([item.name,item.toObject().system]);
  const before=snapshot(),image=item.img;
  const draft=()=>JSON.stringify([v,vm.record]);
  const baseline=draft();
  const dirty=()=>editable && draft()!==baseline;
  const current=()=>root.isConnected && user===game.user && app.item===item && !sealedLocaleItem(item) &&
    readableItem(item) && (!editable || mayEdit() && item.isOwner) &&
    (user.isGM || !Reflect.get(item.system,"private") && !Reflect.get(item.system,"secret"));
  const reload=()=>{drafts.delete(app);void app.render({force:true}).catch(report);};
  const art=card.querySelector<HTMLElement>("[data-reborn-media=items]");
  const img=art?.querySelector("img");
  if (img) {if (item.img) img.src=item.img;img.alt=item.name;}
  const group=card.querySelector<HTMLElement>("[data-item-group]");
  const reference=card.querySelector<HTMLElement>("[data-item-reference]");
  const translated=card.querySelector<HTMLElement>("[data-translated]");
  let saving=false,selected=activeTabs.get(app)??"description";
  let refreshSummary=()=>{};
  root.addEventListener("input",()=>refreshSummary());
  root.addEventListener("change",()=>refreshSummary());
  function draw() {
    root.replaceChildren();
    root.dataset.itemCategory=d.category;
    const header=node(root,"header");
    field(header,v,"name",say("名称","Name"),{required:true,max:256});
    if (d.category==="buff") {
      field(header,v,"enabled",say("启用","Active"),{bool:true});
      field(header,d,"level",say("等级 / CL","Level / CL"),{num:[1,20]});
    }
    if (group) {group.textContent=d.subType??"";header.append(group);}
    const layout=node(root,"div");
    layout.className="item-layout";
    const aside=node(layout,"aside");
    if (art) aside.append(art);
    refreshSummary=sidebar(aside,vm,draw);
    const body=node(layout,"section"),nav=node(body,"nav");
    const panels=new Map<Tab,HTMLElement>();
    const visible=tabs.filter(([id])=>id!=="contents" || d.category==="container");
    if (!visible.some(([id])=>id===selected)) selected="details";
    const show=(id:Tab)=>{
      selected=id;activeTabs.set(app,id);
      for (const [name,el] of panels) el.hidden=name!==id;
      for (const btn of nav.querySelectorAll<HTMLButtonElement>("[data-item-tab]"))
        btn.setAttribute("aria-pressed",String(btn.dataset.itemTab===id));
    };
    for (const [id,cn,en] of visible) {
      button(nav,"tab",say(cn,en),()=>show(id)).dataset.itemTab=id;
      const panel=node(body,"section");
      panel.dataset.itemPanel=id;
      panels.set(id,panel);
    }
    const description=panels.get("description")!;
    field(description,v,"summary",say("描述","Description"),{area:true,max:8000});
    if (reference) {
      if (!reference.textContent?.trim()) reference.hidden=true;
      description.append(reference);
    }
    if (translated) description.append(translated);
    const details=panels.get("details")!;
    detailFields(details,vm);
    const redrawChanges=changesPanel(panels.get("changes")!,vm,editable,item.parent?.system.build?.steps);
    root.querySelector("[data-item-field=level]")?.addEventListener("change",redrawChanges);
    const actions=panels.get("actions")!;
    actionsPanel(actions,vm,editable);
    if (v.gear && d.category==="weapon" && editable) {
      const actor=item.parent;
      const attack=button(aside,"create-attack",say("生成攻击动作","Create attack"),async()=>{
        const verify=()=>{if (!current() || dirty() || saving || snapshot()!==before) throw new LabError("Conflict");};
        verify();
        if (actor) await addAttack(actor,item,verify);
      });
      attack.disabled=!actor || !item.system.equipped || !item.system.carried;
      node(aside,"small",say("请先保存并装备该武器。","Save and equip the weapon first."));
    }
    if (d.category==="container") contentsPanel(panels.get("contents")!,item,editor.mode==="direct",
      ()=>current() && !dirty() && !saving && before===snapshot(),reload);
    const links=panels.get("links")!;
    if (vm.contentId) node(links,"code",vm.contentId);
    field(links,d,"prerequisites",say("先决条件 / 关联特性","Prerequisites / linked features"),{area:true,max:2000});
    if (vm.product) {
      const {recipe,charges}=vm.product;
      node(links,"p",`${recipe.kind} · CL ${recipe.cl} · ${recipe.slot} · ${say("充能","Charges")} ${charges}`);
    }
    const advanced=panels.get("advanced")!;
    field(advanced,d,"tags",say("标签 / 特性（逗号分隔）","Tags / properties (comma separated)"),{wide:true,max:512,...tagOptions(d.category)});
    field(advanced,vm.record,"notes",say("备注","Notes"),{area:true,max:8000});
    if (d.expiresAt!=null) node(advanced,"small",`${say("到期世界时间（秒）","Expires at (world seconds)")} ${d.expiresAt}`);
    show(selected);
    const footer=node(root,"footer"),status=node(footer,"output");
    status.setAttribute("role","status");
    if (!editable) {status.textContent=say("只读","Read only");return;}
    button(footer,"reset",say("放弃草稿并重载","Discard & reload"),reload);
    const save=button(footer,"save",editor.mode==="review"?say("提交 GM 审批","Request GM approval"):say("保存","Save"),async()=>{
      if (saving || !current()) return;
      if (before!==snapshot()) {conflict();return;}
      const invalid=root.querySelector<HTMLInputElement>("[data-item-field]:invalid");
      if (invalid) {
        const panel=invalid.closest<HTMLElement>("[data-item-panel]");
        if (panel) show(panel.dataset.itemPanel as Tab);
        invalid.reportValidity();return;
      }
      let result;
      try {result=vm.result();}
      catch {
        status.textContent=say("请检查字段、修正公式和动作（至少含伤害、分支、法术或手动说明）。",
          "Check fields, formulas and actions. Each action needs damage, a branch, a spell or manual instructions.");
        return;
      }
      saving=true;root.inert=true;
      try {
        // The native media picker updates only img without rerendering the card.
        const service=image===item.img?editor:itemEditor(item,mayEdit());
        if (service.mode!==editor.mode) throw new LabError("Conflict");
        await service.save(result);
        if (!current()) return;
        if (editor.mode==="direct" && dirty() && snapshot()===before) {
          status.textContent=say("修改未写入，草稿已保留。","No update confirmed. Draft retained.");return;
        }
        reload();
      } finally {saving=false;root.inert=false;}
    });
    function conflict() {
      save.disabled=true;
      status.textContent=say("物品已更新。请复制草稿并重载。","Item changed. Copy your draft, then reload.");
    }
    drafts.set(app,{current,dirty,busy:()=>saving,changed:()=>snapshot()!==before,conflict});
  }
  draw();
}

function bind(sheet:foundry.applications.sheets.ItemSheetV2,html:HTMLElement) {
  const app=sheet as Sheet,item=sheet.item;
  const card=html.querySelector<HTMLElement>("[data-item-card]");
  if (!card?.ownerDocument?.createElement || !card.matches?.("[data-item-card]")) return;
  guard(app,card);
  views.set(app,{html,card});
  if (sealedLocaleItem(item)) {drafts.delete(app);mask(html,card,item);return;}
  const root=card.querySelector<HTMLElement>("[data-item-editor]");
  if (!root || mounted.has(root)) return;
  mounted.add(root);
  if (!readableItem(item) || !game.user.isGM && (Reflect.get(item.system,"private") || Reflect.get(item.system,"secret"))) {
    card.replaceChildren();return;
  }
  try {mount(app,root,card);}
  catch (error) {root.replaceChildren();node(root,"p",say("物品数据无效","Invalid item data"));report(error);}
}

export function initItemSheets() {
  for (const hook of ["renderGearSheet","renderSpellSheet"] as const) Hooks.on(hook,bind);
  Hooks.on("closeApplicationV2",app=>views.delete(app as Sheet));
  // Sealing can deliberately suppress rerendering. Never leave an old name,
  // draft or a container's cached totals visible until the next paint.
  Hooks.on("updateItem",item=>{
    if (!sealedLocaleItem(item)) return;
    for (const [app,{html,card}] of views) {
      if (app.item===item || item.uuid && app.item.uuid===item.uuid) {
        drafts.delete(app);mask(html,card,item);
      } else if (item.parent && app.item.parent===item.parent) {
        const panel=card.querySelector<HTMLElement>("[data-item-panel=contents]");
        if (panel && [...panel.querySelectorAll<HTMLElement>("[data-item-content]")].some(row=>row.dataset.itemContent===item.id))
          panel.replaceChildren();
      }
    }
  });
}
