import { itemView } from "../content/view";
import { report } from "../lab/authority";
import { LabError } from "../lab/settlement";
import { bindPicker, mountPicker } from "../picker";
import { physicalTypes } from "../rules/loadout";
import { applyAppearance } from "../sdk/skin";
import type { SheetContext } from "./contract";
import { catalogRows, categoryNames, creation, gearCategories, slots, standardPreview,
  type Creation, type GearCategory } from "./inventory-create-data";
import { capacity, movable } from "./inventory-packing";
import { canTransact, transact } from "./inventory-transfer";
export { initInventoryCreation } from "./inventory-transfer";

function element<K extends keyof HTMLElementTagNameMap>(parent:HTMLElement,key:K,text?:string) {
  const child=parent.ownerDocument.createElement(key);
  if (text!==undefined) child.textContent=text;
  parent.append(child);
  return child;
}
function number(parent:HTMLElement,name:string,label:string,initial:number,min:number,max:number,step=1) {
  const node=element(element(parent,"label",label),"input");
  Object.assign(node,{type:"number",name,value:String(initial),min:String(min),max:String(max),step:String(step),required:true});
  return node;
}
function choice(parent:HTMLElement,name:string,label:string,keys:readonly string[],translate=(key:string)=>key) {
  const select=element(element(parent,"label",label),"select");
  select.name=name;
  for (const k of keys) element(select,"option",translate(k)).value=k;
  return select;
}
function check(parent:HTMLElement,name:string,label:string) {
  const node=element(element(parent,"label",label),"input");
  node.type="checkbox";node.name=name;
  return node;
}
function blankFields(parent:HTMLElement,key:GearCategory,say:SheetContext["say"]) {
  parent.replaceChildren();
  number(parent,"price",say("单价 (铜币)","Unit price (cp)"),0,0,1e11);
  number(parent,"weight",say("单重 (磅)","Unit weight (lb)"),0,0,1e6,0.01);
  if (key==="weapon") {
    number(parent,"count",say("伤害骰数","Dice"),1,1,10);
    number(parent,"faces",say("骰面","Faces"),6,2,100);
    number(parent,"threshold",say("重击下限","Threat"),20,2,20);
    number(parent,"multiplier",say("重击倍率","Multiplier"),2,2,4);
    choice(parent,"physical",say("伤害类型","Damage type"),physicalTypes,
      k=>say(k==="slashing"?"挥砍":k==="piercing"?"穿刺":"钝击",k));
    choice(parent,"grip",say("持握","Grip"),["main","twoHanded","offHand","bow"],
      k=>say(k==="main"?"主手":k==="twoHanded"?"双手":k==="offHand"?"副手":"远程",k));
    number(parent,"range",say("射程 (尺)","Range (ft)"),0,0,10000);
    number(parent,"reach",say("触及 (尺)","Reach (ft)"),5,5,10,5);
  } else if (key==="armor" || key==="shield") {
    number(parent,"defense",say("基础防御","Base AC"),0,0,99);
    number(parent,"dexCap",say("最大敏捷 (-1 不限)","Max Dex (-1 unlimited)"),-1,-1,99);
    number(parent,"penalty",say("检定减值 (正数)","ACP (positive)"),0,0,99);
    number(parent,"failure",say("奥术失败率 %","ASF %"),0,0,100);
    check(parent,"restrictive",say("减速","Slows movement"));
    check(parent,"heavy",say("重甲","Heavy"));
  } else if (key==="magic") {
    bindPicker(choice(parent,"slot",say("装备槽位","Equipment slot"),slots));
  } else if (key==="container") {
    number(parent,"capacity",say("容量 (磅)","Capacity (lb)"),50,0,1e6,0.01);
    number(parent,"weightPercent",say("内容物计重 %","Contents weight %"),100,0,100);
  } else if (key==="consumable") number(parent,"charges",say("初始充能","Charges"),0,0,10000);
}

export async function addInventory(ctx:SheetContext,group:GearCategory|undefined,items:readonly foundry.documents.Item[]) {
  ctx.verify();
  if (!canTransact(ctx)) throw new LabError("Blocked");
  const {say}=ctx,title=say("添加物品","Add item"),labels=categoryNames();
  const rows=catalogRows();
  const dialog=new foundry.applications.api.DialogV2({
    window:{title,resizable:true},position:{width:Math.min(800,window.innerWidth-32)},modal:true,
    content:'<section data-inventory-create></section>',buttons:[{action:"close",label:say("取消","Cancel"),type:"button"}]
  });
  const closed=new Promise<void>(resolve=>dialog.addEventListener("close",()=>resolve(),{once:true}));
  await dialog.render({force:true});
  const root=dialog.element.querySelector<HTMLElement>("[data-inventory-create]");
  if (!root) {await dialog.close({animate:false});return;}
  applyAppearance(root);
  const tabs=element(root,"nav"),bar=element(root,"div");
  bar.dataset.inventoryFields="";
  const count=number(bar,"quantity",say("数量","Quantity"),1,1,1000000);
  const bags=new Map(items.filter(i=>i.isOwner && movable(i) && i.system.carried && i.system.quantity===1 && capacity(i)!=null)
    .map(i=>[i.id,itemView(i).name]));
  const container=choice(bar,"container",say("目标容器","Destination"),["",...bags.keys()],k=>bags.get(k)??say("背包顶层","Outside"));
  if (bags.size) bindPicker(container);else container.disabled=true;
  const search=element(root,"div"),preview=element(root,"output");
  preview.dataset.inventoryPreview="";
  const custom=element(root,"div"),fields=element(custom,"div"),blank=element(custom,"div");
  fields.dataset.inventoryFields="";blank.dataset.inventoryFields="";
  const category=choice(fields,"category",say("品类","Category"),gearCategories,k=>labels[k as GearCategory]);
  category.value=group??"loot";
  const name=element(element(fields,"label",say("名称","Name")),"input");
  name.name="name";name.maxLength=120;name.required=true;
  const material=element(element(fields,"label",say("材质","Material")),"input");
  material.name="material";material.placeholder=say("秘银、精金、寒铁…","Mithral, adamantine, cold iron…");material.maxLength=60;
  const enhancement=number(fields,"enhancement",say("增强加值","Enhancement"),0,0,5);
  const masterwork=check(fields,"masterwork",say("精工","Masterwork"));
  const notes=element(element(custom,"label",say("备注","Notes")),"textarea");
  notes.name="notes";notes.rows=2;notes.maxLength=2000;
  const save=element(root,"button",ctx.gm?say("加入背包","Add to inventory"):say("提交 GM 审批","Request GM approval"));
  save.type="button";save.dataset.inventorySubmit="";
  let mode:Creation["mode"]="direct",source="",result:Creation|undefined;
  function refresh() {
    root!.dataset.mode=mode;
    for (const el of tabs.querySelectorAll("button")) el.setAttribute("aria-pressed",String(el.dataset.inventoryMode===mode));
    search.hidden=preview.hidden=mode==="blank";
    custom.hidden=mode==="direct";
    category.parentElement!.hidden=blank.hidden=mode!=="blank";
    for (const field of custom.querySelectorAll<HTMLInputElement|HTMLSelectElement|HTMLTextAreaElement>("input,select,textarea"))
      field.disabled=!!field.closest("[hidden]:not(select)");
    save.disabled=mode!=="blank" && !source;
  }
  function select(key:string) {
    const selected=standardPreview(key),d=selected.details;
    source=key;
    preview.textContent=`${selected.name} · ${selected.summary}`;
    name.value=selected.name;enhancement.value=String(d.enhancement??0);
    masterwork.checked=!!d.masterwork;material.value=d.material??"";notes.value=d.notes??"";
    refresh();
  }
  for (const [key,label] of [["direct",say("搜库直加","Library")],["base",say("以此为基底定制","Customize base")],
    ["blank",say("空白自建","Custom item")]] as const) {
    const button=element(tabs,"button",label);
    button.type="button";button.dataset.inventoryMode=key;
    button.addEventListener("click",()=>{
      if (key===mode) return;
      const previous=mode;
      mode=key;
      if (mode==="blank") {
        name.value=material.value=notes.value="";enhancement.value="0";masterwork.checked=false;
        blankFields(blank,category.value as GearCategory,say);
      } else if (previous==="blank" && source) select(source);
      refresh();
    });
  }
  category.addEventListener("change",()=>blankFields(blank,category.value as GearCategory,say));
  const dispose=mountPicker(search,{title,rows,group:group?labels[group]:undefined},choice=>{
    try {select(choice.id);} catch (error) {report(error);}
  });
  function clear() {
    source="";preview.textContent=say("请选择标准物品。","Select a library item.");refresh();
  }
  search.addEventListener("input",clear,true);
  search.addEventListener("click",event=>{if ((event.target as Element).closest("[data-pick-group]")) clear();},true);
  save.addEventListener("click",()=>{
    if (save.disabled || result) return;
    try {
      for (const field of root.querySelectorAll<HTMLInputElement>("input:enabled,textarea:enabled,select:enabled"))
        if (!field.reportValidity()) return;
      const common={mode,quantity:count.valueAsNumber,container:container.value};
      const extra={name:name.value,enhancement:enhancement.valueAsNumber,masterwork:masterwork.checked,
        material:material.value,notes:notes.value};
      const {price,weight,...profile}=Object.fromEntries([...blank.querySelectorAll<HTMLInputElement>("input,select")]
        .map(el=>[el.name,el.type==="checkbox"?el.checked:el.type==="number"?el.valueAsNumber:el.value]));
      result=creation.parse(mode==="blank"?{...common,...extra,price,weight,profile:{category:category.value,...profile}}:
        mode==="base"?{...common,source,...extra}:{...common,source});
      save.disabled=true;
      void dialog.close({animate:false}).catch(error=>{result=undefined;refresh();report(error);});
    } catch {
      ui.notifications.warn(say("请核对名称、数量、价格与物品资料。","Check the name, quantity, price and item details."));
    }
  });
  clear();
  search.querySelector<HTMLInputElement>("[data-pick-query]")?.focus();
  await closed;
  dispose();
  if (result) await transact(ctx,{kind:"add",value:result});
}
