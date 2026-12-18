import { barActor, barAttackPins, barCheckPins, barSpellPins, type BarTile } from "./actions";
import { resolveBarReference } from "./bars-actions";
import {
  barAt, barLimit, barScales, columnLimit, coordinateLimit, decodeBarDrag, defaultBars, editableCell, moveSlot,
  newBar, ownsSlot, pinDragType, putSlot, readBars, rowLimit, slotAt, validBars,
  type ActionBar, type BarCell, type BarReference, type BarsState, type BarSlot
} from "./bars-state";
import { clampBar, drawRange, snapBar, type BarBox } from "./gestures";
import { glyph } from "./icons";
import { report, scope } from "../lab/authority";

export { portableBars, validBars } from "./bars-state";

const key="actionBars";
const cellDrag="application/x-pf1-reborn-bar-cell";
type ClientSettings={
  get(namespace:string,key:string):unknown;
  set(namespace:string,key:string,value:BarsState):Promise<unknown>;
  register(namespace:string,key:string,options:{name:string;scope:"client";type:ObjectConstructor;config:false;
    default:BarsState;onChange:()=>void}):void;
};
const settings=()=>game.settings as unknown as ClientSettings;
const say=(zh:string,en:string)=>game.i18n.lang==="cn"?zh:en;
const liveState=()=>readBars(settings().get(scope,key));
const world=()=>game.world.id,user=()=>game.user.id;
const identity=()=>JSON.stringify([world(),user()]);
const currentSlot=(slot:BarSlot|undefined):slot is BarSlot=>!!slot && ownsSlot(slot,world(),user());
const viewport=()=>({width:window.innerWidth,height:window.innerHeight});
const signature=(value:unknown)=>JSON.stringify(value);
const unavailable=()=>say("快捷引用已失效或无权访问","Shortcut missing or no longer accessible");
const barName=(id:number)=>`${say("动作条","Action bar")} ${id}`;
const lockedText=(locked:boolean)=>locked?say("解锁","Unlock"):say("锁定","Lock");
const kindName=(kind:BarReference["kind"])=>({
  attack:say("攻击","Attack"),spell:say("法术","Spell"),ability:say("能力","Ability"),device:say("法术物品","Spell item"),
  check:say("检定","Check"),item:say("物品卡","Item sheet"),macro:"Macro"
})[kind];

interface SlotView {cell:BarCell;host:HTMLElement;button:HTMLButtonElement;slot?:BarSlot;tile?:BarTile;paint?:string}
interface BarView {bar:ActionBar;el:HTMLElement;cells:SlotView[]}
const bars=new Map<number,BarView>();
let initialized=false,launcher:HTMLButtonElement|undefined,panel:HTMLElement|undefined,open=false;
let rendered="",layout=defaultBars(),observer:ResizeObserver|undefined;
let layoutGeneration=0;
const cellRevisions=new Map<string,number>();
const cellKey=({id,row,column}:BarCell)=>`${id}:${row}:${column}`;
function revise(cell:BarCell) {
  const key=cellKey(cell),next=(cellRevisions.get(key)??0)+1;
  cellRevisions.set(key,next);
  return next;
}
let slotWrite:string|undefined;
let refreshQueued=false,refreshVersion=0,executing=false;
let dragging:{cell:BarCell;slot:BarSlot;button:HTMLButtonElement}|undefined;
let pointer:{id:number;cancel:()=>void}|undefined;
let hovering:SlotView|undefined,clearGraphic:(()=>void)|undefined;
let saves:Promise<void>=Promise.resolve();

function node<K extends keyof HTMLElementTagNameMap>(parent:HTMLElement,tag:K,cls="",value="") {
  const el=parent.ownerDocument.createElement(tag);
  if (cls) el.className=cls;
  if (value) el.textContent=value;
  parent.append(el);
  return el;
}

function button(parent:HTMLElement,value:string,fn?:()=>void,title=value) {
  const b=node(parent,"button","",value);
  b.type="button";b.title=title;b.setAttribute("aria-label",title);
  if (fn) b.addEventListener("click",fn);
  return b;
}

function change(edit:(state:BarsState)=>boolean,slotsOnly=false):Promise<void> {
  if (!game.ready) return Promise.resolve();
  const context=identity();
  const save=saves.then(async()=>{
    if (!game.ready || identity()!==context) return;
    const state=liveState();
    if (!edit(state) || !validBars(state,true)) return;
    if (slotsOnly) slotWrite=signature(readBars(state));
    try {await settings().set(scope,key,state);}
    finally {slotWrite=undefined;}
    render();
  });
  saves=save.catch(()=>{});
  return save;
}

export const toggleBarsLock=():Promise<void>=>change(state=>{state.locked=!state.locked;return true;});
export function resetBars():Promise<void> {
  layoutGeneration++;
  return change(state=>{Object.assign(state,defaultBars());return true;});
}
const submit=(edit:(state:BarsState)=>boolean)=>void change(edit).catch(report);
const editSlots=(edit:(state:BarsState)=>boolean)=>void change(edit,true).catch(report);

function clearRing() {
  if (hovering) delete hovering.host.dataset.range;
  clearGraphic?.();
  clearGraphic=undefined;
}

function clearHover() {clearRing();hovering=undefined;}

function clearDrag() {
  if (dragging) delete dragging.button.dataset.dragging;
  dragging=undefined;
  for (const {cells} of bars.values()) for (const {host} of cells) delete host.dataset.drop;
}

function box(el:HTMLElement):BarBox {
  const {left,top,width,height}=el.getBoundingClientRect();
  return {x:left,y:top,width,height};
}

function place(el:HTMLElement,x:number,y:number) {
  el.style.left=`${x}px`;el.style.top=`${y}px`;
}

function fit(view:BarView) {
  const pos=clampBar({...box(view.el),x:view.bar.x,y:view.bar.y},viewport());
  place(view.el,pos.x,pos.y);
}

function dimensions(view:BarView,rows:number,columns:number) {
  view.el.style.setProperty("--pf1-ab-rows",String(rows));
  view.el.style.setProperty("--pf1-ab-columns",String(columns));
  for (const v of view.cells) v.host.hidden=v.cell.row>=rows || v.cell.column>=columns;
}

function gesture(view:BarView,handle:HTMLButtonElement,resize:boolean) {
  handle.addEventListener("pointerdown",start=>{
    if (pointer || start.button!==0 || !start.isPrimary || layout.locked || view.bar.locked) return;
    start.preventDefault();
    clearHover();clearDrag();
    handle.focus({preventScroll:true});
    const {bar,el}=view,initial=box(el),context=identity();
    const {x,y}=initial;
    const scale=Number.parseFloat(getComputedStyle(el).getPropertyValue("--reborn-ui-scale")) || 1;
    const stride=48*scale*bar.scale;
    let rows=bar.rows,columns=bar.columns,pos={x,y},moved=false;
    const move=(event:PointerEvent)=>{
      if (event.pointerId!==start.pointerId) return;
      const dx=event.clientX-start.clientX,dy=event.clientY-start.clientY;
      if (!moved && Math.abs(dx)+Math.abs(dy)<3) return;
      moved=true;
      if (resize) {
        rows=Math.max(1,Math.min(rowLimit,bar.rows+Math.round(dy/stride)));
        columns=Math.max(1,Math.min(columnLimit,bar.columns+Math.round(dx/stride)));
        dimensions(view,rows,columns);
        const bounds=box(el);
        pos=clampBar({...bounds,x,y},viewport());
      } else {
        const neighbors=[...bars.values()].filter(b=>b!==view).map(b=>box(b.el));
        pos=snapBar({...initial,x:x+dx,y:y+dy},viewport(),neighbors,10*scale);
      }
      place(el,pos.x,pos.y);
    };
    const finish=(commit:boolean)=>{
      if (pointer?.id!==start.pointerId) return;
      pointer=undefined;
      handle.removeEventListener("pointermove",move);
      handle.removeEventListener("pointerup",up);
      handle.removeEventListener("pointercancel",cancel);
      handle.removeEventListener("lostpointercapture",cancel);
      if (handle.hasPointerCapture(start.pointerId)) handle.releasePointerCapture(start.pointerId);
      delete el.dataset.moving;
      if (resize) dimensions(view,bar.rows,bar.columns);
      fit(view);
      if (commit && moved && identity()===context) submit(state=>{
        const next=state.bars.find(b=>b.id===bar.id);
        if (!next?.enabled || next.locked || state.locked || signature(next)!==signature(bar)) return false;
        if (resize) {next.rows=rows;next.columns=columns;}
        else Object.assign(next,{x:Math.min(coordinateLimit,pos.x),y:Math.min(coordinateLimit,pos.y)});
        return true;
      });
    };
    const up=(event:PointerEvent)=>{if (event.pointerId===start.pointerId) {move(event);finish(true);}};
    const cancel=(event:PointerEvent)=>{if (event.pointerId===start.pointerId) finish(false);};
    pointer={id:start.pointerId,cancel:()=>finish(false)};
    el.dataset.moving="";
    try {handle.setPointerCapture(start.pointerId);}
    catch {finish(false);return;}
    handle.addEventListener("pointermove",move);
    handle.addEventListener("pointerup",up);
    handle.addEventListener("pointercancel",cancel);
    handle.addEventListener("lostpointercapture",cancel);
  });
}

function setLabel(b:HTMLButtonElement,value:string) {
  b.title=value;
  b.setAttribute("aria-label",value);
}

function safeImage(path:string|undefined,doc:Document) {
  if (!path || !URL.canParse(path,doc.baseURI)) return;
  const url=new URL(path,doc.baseURI);
  if (url.origin===doc.location?.origin && /^https?:$/.test(url.protocol) && !url.username && !url.password) return url.href;
}

function paintSlot(v:SlotView,tile?:BarTile) {
  v.tile=tile;
  const image=safeImage(tile?.img,v.button.ownerDocument);
  const state=!v.slot?"empty":!tile?"invalid":tile.run?"ready":tile.mode==="waiting"?"waiting":"disabled";
  const kind=v.slot && currentSlot(v.slot)?v.slot.ref.kind:undefined;
  const name=tile?.name??(v.slot?unavailable():say("空位：拖入动作","Empty slot: drop a shortcut"));
  const paint=signature([state,tile?.mode,tile?.reason,tile?.icon,name,tile?.count,kind,image]);
  if (v.paint===paint) return;
  v.paint=paint;
  const b=v.button;
  b.replaceChildren();
  v.host.dataset.state=state;
  b.setAttribute("aria-disabled",String(state!=="ready"));
  const title=tile && kind?`${kindName(kind)} · ${name}`:name;
  setLabel(b,title);
  if (tile) {
    if (image) {
      const img=node(b,"img");
      img.src=image;img.alt="";img.draggable=false;
      img.addEventListener("error",()=>{img.replaceWith(glyph(tile.icon));},{once:true});
    } else if (tile.icon==="macro") node(b,"strong","pf1-ab-symbol","⌘");
    else b.append(glyph(tile.icon));
    if (kind) node(b,"small","pf1-ab-kind",kindName(kind));
    if (tile.count!=null) node(b,"small","pf1-ab-count",tile.count);
  } else node(b,"span","pf1-ab-symbol",v.slot?"!":"+");
}

function refreshEntries() {
  if (!game.ready || refreshQueued) return;
  refreshQueued=true;
  queueMicrotask(()=>{
    refreshQueued=false;
    const revision=++refreshVersion,context=identity();
    const read=new Map<string,ReturnType<typeof resolveBarReference>>();
    for (const {cells} of bars.values()) for (const v of cells) {
      if (!currentSlot(v.slot)) continue;
      const key=signature(v.slot.ref);
      const result=read.get(key)??resolveBarReference(v.slot.ref).catch(()=>undefined);
      read.set(key,result);
      void result.then(resolved=>{
        if (revision!==refreshVersion || identity()!==context || !v.button.isConnected) return;
        paintSlot(v,resolved?.tile);
        if (hovering===v) hover(v,true);
      });
    }
  });
}

function invalidate() {
  refreshVersion++;
  clearRing();
  refreshEntries();
}

function hover(v:SlotView,withRing:boolean) {
  if (pointer || dragging) return;
  if (withRing) {clearHover();hovering=v;}
  if (!v.tile) return;
  const {tile,button:b}=v;
  const title=b.getAttribute("aria-label")??tile.name;
  let detail="";
  try {detail=typeof tile.hint==="function"?tile.hint():tile.hint;}
  catch {detail="";}
  if (withRing) {
    try {
      if (tile.range && tile.token && game.settings.get(scope,"hudRangeRing")!==false) {
        const preview=tile.range();
        if (preview && (clearGraphic=drawRange(tile.token,preview))) {
          v.host.dataset.range=preview.reference?"reference":"distance";
          const distances=preview.rings.map(r=>`${r.feet} ft`).join(" / ");
          detail=[detail,`${preview.reference?say("仅为距离参考","Range reference only"):say("距离预览","Range preview")}: ${distances}`].filter(Boolean).join("\n");
        }
      }
    } catch {clearRing();}
  }
  b.title=[title,detail,!tile.run?tile.reason??say("当前无法执行","Not currently executable"):""].filter(Boolean).join("\n");
}

function addCell(view:BarView,grid:HTMLElement,row:number,column:number) {
  const {bar}=view,cell={id:bar.id,row,column};
  const host=node(grid,"div","pf1-ab-cell");
  host.style.gridRowStart=String(row+1);host.style.gridColumnStart=String(column+1);
  const b=button(host,"");
  const v:SlotView={cell,host,button:b,slot:slotAt(bar,cell)};
  view.cells.push(v);
  paintSlot(v);
  const editable=!!editableCell(layout,cell);
  const clear=()=>{
    const prior=signature(v.slot);
    editSlots(state=>{
      const target=editableCell(state,cell);
      if (!target || signature(slotAt(target,cell))!==prior) return false;
      revise(cell);
      putSlot(target,cell);return true;
    });
  };
  if (editable && v.slot) {
    const erase=button(host,"×",clear,say("清空此格","Clear this slot"));
    erase.className="pf1-ab-clear";
    b.addEventListener("keydown",event=>{if (event.key==="Delete") {event.preventDefault();clear();}});
  }
  b.draggable=editable && currentSlot(v.slot);
  b.addEventListener("mouseenter",()=>hover(v,true));
  b.addEventListener("focus",()=>hover(v,false));
  const leave=()=>{if (hovering===v) clearHover();};
  b.addEventListener("mouseleave",leave);b.addEventListener("blur",leave);
  b.addEventListener("click",event=>{
    if (!v.slot || !currentSlot(v.slot) || executing || dragging || pointer || event.detail>1) return;
    const context=identity(),expected=signature(v.slot),mode=v.tile?.mode;
    const same=()=>{
      const bar=barAt(liveState(),cell);
      return identity()===context && b.isConnected && bar?.enabled && cell.row<bar.rows && cell.column<bar.columns &&
        signature(slotAt(bar,cell))===expected;
    };
    if (!same()) return;
    clearHover();executing=true;
    b.setAttribute("aria-busy","true");
    void resolveBarReference(v.slot.ref).then(result=>{
      if (!same()) return;
      if (mode && mode!==result?.tile.mode) return;
      if (!result?.tile.run) {ui.notifications.warn(result?.tile.reason??unavailable());return;}
      return result.tile.run();
    }).catch(report).finally(()=>{
      executing=false;b.removeAttribute("aria-busy");invalidate();
    });
  });
  if (!editable) return;
  b.addEventListener("dragstart",event=>{
    const s=v.slot,transfer=event.dataTransfer;
    if (!currentSlot(s) || !transfer || executing || pointer) {event.preventDefault();return;}
    clearDrag();clearHover();
    dragging={cell,slot:s,button:b};
    b.dataset.dragging="";
    transfer.effectAllowed="move";
    transfer.setData(cellDrag,"move");
    transfer.setData("text/plain","PF1 Reborn Action Bar");
    event.stopPropagation();
  });
  b.addEventListener("dragend",clearDrag);
  host.addEventListener("dragover",event=>{
    const data=event.dataTransfer;
    if (!data || !dragging && !data.types.includes("text/plain")) return;
    event.preventDefault();event.stopPropagation();
    data.dropEffect=dragging?"move":"copy";
    host.dataset.drop="";
  });
  host.addEventListener("dragleave",event=>{
    if (!(event.relatedTarget instanceof Node) || !host.contains(event.relatedTarget)) delete host.dataset.drop;
  });
  host.addEventListener("drop",event=>{
    const data=event.dataTransfer;
    if (!data) return;
    const source=dragging,context=identity();
    event.preventDefault();event.stopPropagation();
    clearDrag();clearHover();
    if (source && data.getData(cellDrag)==="move") {
      editSlots(state=>{
        if (context!==identity() || !moveSlot(state,source.cell,cell,source.slot,world(),user())) return false;
        revise(source.cell);revise(cell);
        return true;
      });
      return;
    }
    const ref=decodeBarDrag(data.getData("text/plain"),world(),user());
    if (!ref) {ui.notifications.warn(unavailable());return;}
    const prior=signature(v.slot),generation=layoutGeneration,revision=revise(cell);
    const fresh=()=>generation===layoutGeneration && revision===cellRevisions.get(cellKey(cell)) && context===identity();
    void resolveBarReference(ref,ref.kind==="item").catch(()=>undefined).then(result=>{
      if (!fresh()) return;
      if (!result) {ui.notifications.warn(unavailable());return;}
      editSlots(state=>{
        const target=editableCell(state,cell);
        if (!target || !fresh() || signature(slotAt(target,cell))!==prior) return false;
        putSlot(target,cell,{world:world(),user:user(),ref:result.ref});return true;
      });
    });
  });
}

function renderBar(bar:ActionBar) {
  const el=node(document.body,"section","pf1-reborn-actionbar");
  el.dataset.pf1ActionBar=String(bar.id);
  el.setAttribute("aria-label",barName(bar.id));
  el.style.setProperty("--pf1-ab-zoom",String(bar.scale));
  const view:BarView={bar,el,cells:[]};
  bars.set(bar.id,view);
  const header=node(el,"header","pf1-ab-header");
  const locked=layout.locked || bar.locked;
  const title=button(header,barName(bar.id),undefined,locked?barName(bar.id):say("拖动动作条","Move action bar"));
  title.className="pf1-ab-handle";
  if (!locked) gesture(view,title,false);
  else title.disabled=true;
  const openButton=button(header,"⋯",()=>setOpen(true),say("管理动作条","Manage action bars"));
  openButton.className="pf1-ab-options";
  const grid=node(el,"div","pf1-ab-grid");
  for (let r=0;r<bar.rows;r++) for (let c=0;c<bar.columns;c++) addCell(view,grid,r,c);
  if (!locked) {
    const corner=button(el,"◢",undefined,say("拖动调整行列","Drag to resize rows and columns"));
    corner.className="pf1-ab-resize";
    gesture(view,corner,true);
  }
  dimensions(view,bar.rows,bar.columns);
  fit(view);observer?.observe(el);
}

function setOpen(value:boolean) {
  open=value;
  if (panel) panel.hidden=!value;
  launcher?.setAttribute("aria-expanded",String(value));
  if (value) panel?.querySelector<HTMLButtonElement>("button")?.focus({preventScroll:true});
  else launcher?.focus({preventScroll:true});
}

function renderPanel() {
  if (!panel) return;
  panel.replaceChildren();
  const header=node(panel,"header","pf1-ab-header");
  node(header,"strong","",say("动作条管理","Manage action bars"));
  button(header,"×",()=>setOpen(false),say("关闭","Close"));
  const controls=node(panel,"div","pf1-ab-controls");
  button(controls,lockedText(layout.locked)+say("全部"," all"),()=>void toggleBarsLock().catch(report));
  button(controls,say("新增","Add bar"),()=>submit(state=>{
    const id=Array.from({length:barLimit},(_,i)=>i+1).find(n=>!state.bars.some(b=>b.id===n));
    if (!id) return false;
    state.bars.push(newBar(id));return true;
  })).disabled=layout.bars.length>=barLimit;
  button(controls,say("恢复默认","Reset layout"),()=>{
    if (window.confirm(say("恢复默认布局并清空快捷项？","Restore the default layout and clear all shortcuts?")))
      void resetBars().catch(report);
  });
  node(panel,"p","",say("解锁后拖动标题、右下角或快捷格。可从角色卡「动作条拖放」、物品栏和 Foundry 宏栏拖入。",
    "Unlock to move, resize or edit. Drag from the character sheet’s Action bar shortcuts, item directory or Foundry macro bar."));
  for (const bar of layout.bars) {
    const edit=(apply:(b:ActionBar)=>void)=>submit(state=>{
      const live=state.bars.find(b=>b.id===bar.id);
      if (!live) return false;
      apply(live);return true;
    });
    const section=node(panel,"section","pf1-ab-settings-row");
    const actions=node(section,"div","pf1-ab-controls");
    node(actions,"strong","",barName(bar.id));
    const enabled=button(actions,bar.enabled?say("隐藏","Hide"):say("显示","Show"),()=>edit(b=>{b.enabled=!b.enabled;}));
    enabled.setAttribute("aria-pressed",String(bar.enabled));
    button(actions,lockedText(bar.locked),()=>edit(b=>{b.locked=!b.locked;}));
    button(actions,say("删除","Delete"),()=>{
      if (!window.confirm(`${say("删除","Delete")} ${barName(bar.id)}?`)) return;
      submit(state=>{
        const index=state.bars.findIndex(b=>b.id===bar.id);
        if (index<0) return false;
        state.bars.splice(index,1);return true;
      });
    });
    const form=node(section,"form","pf1-ab-controls");
    const locked=layout.locked || bar.locked;
    const fields=[
      ["rows",say("行","Rows"),1,rowLimit],["columns",say("列","Columns"),1,columnLimit],
      ["x","X",0,coordinateLimit],["y","Y",0,coordinateLimit]
    ] as const;
    const inputs=fields.map(([name,text,min,max])=>{
      const field=node(form,"label","",text);
      const input=node(field,"input");
      input.type="number";input.value=String(bar[name]);input.min=String(min);input.max=String(max);
      input.required=true;input.disabled=locked;input.name=name;
      return input;
    });
    const scaling=node(node(form,"label","",say("缩放","Scale")),"select");
    for (const scale of barScales) node(scaling,"option","",`${Math.round(scale*100)}%`).value=String(scale);
    scaling.value=String(bar.scale);scaling.disabled=locked;
    const apply=button(form,say("应用","Apply"));
    apply.type="submit";apply.disabled=locked;
    form.addEventListener("submit",event=>{
      event.preventDefault();
      const values=inputs.map(i=>i.valueAsNumber);
      const scale=barScales.find(s=>String(s)===scaling.value);
      if (!scale || inputs.some((input,i)=>!input.checkValidity() || !Number.isSafeInteger(values[i]))) return;
      submit(state=>{
        const b=state.bars.find(b=>b.id===bar.id);
        if (!b || state.locked || b.locked) return false;
        for (const [i,[name]] of fields.entries()) b[name]=values[i];
        b.scale=scale;
        return true;
      });
    });
    const hidden=bar.slots?.filter(s=>currentSlot(s) && (s.row>=bar.rows || s.column>=bar.columns)).length??0;
    if (hidden) node(section,"small","",`${say("缩小后保留的隐藏快捷项","Shortcuts retained outside the resized grid")}: ${hidden}`);
  }
}

function onResize() {
  pointer?.cancel();
  clearHover();
  for (const view of bars.values()) fit(view);
}

function render() {
  if (!game.ready || !document.body) return;
  if (!launcher?.isConnected || !panel?.isConnected) {
    launcher=button(document.body,say("动作条","Action bars"),()=>setOpen(!open));
    launcher.className="pf1-ab-launcher";
    launcher.setAttribute("aria-expanded","false");
    launcher.setAttribute("aria-controls","pf1-reborn-actionbar-manager");
    panel=node(document.body,"aside","pf1-ab-panel");
    panel.id="pf1-reborn-actionbar-manager";
    panel.hidden=!open;
    panel.addEventListener("keydown",event=>{if (event.key==="Escape") {event.stopPropagation();setOpen(false);}});
    observer??=typeof ResizeObserver==="function"?new ResizeObserver(()=>{if (!pointer) onResize();}):undefined;
    rendered="";
  }
  const state=liveState(),next=signature([identity(),state]);
  if (rendered===next) {invalidate();return;}
  clearHover();clearDrag();pointer?.cancel();
  observer?.disconnect();
  for (const {el} of bars.values()) el.remove();
  bars.clear();
  rendered=next;layout=state;
  for (const bar of state.bars) if (bar.enabled) renderBar(bar);
  renderPanel();
  invalidate();
}

function sourceButton(parent:HTMLElement,name:string,payload:()=>object|undefined) {
  const b=button(parent,name,undefined,`${say("拖到动作条","Drag to an action bar")}: ${name}`);
  b.draggable=true;
  b.addEventListener("dragstart",event=>{
    const data=payload();
    if (!data || !event.dataTransfer) {event.preventDefault();return;}
    event.dataTransfer.effectAllowed="copy";
    event.dataTransfer.setData("text/plain",JSON.stringify(data));
    event.stopPropagation();
  });
}

function sheetSources({actor}:foundry.applications.sheets.ActorSheetV2,html:HTMLElement) {
  const card=html.matches(".reborn-card,[data-core-actor]")?html:html.querySelector<HTMLElement>(".reborn-card,[data-core-actor]");
  if (!card || card.hasAttribute("data-reborn-restricted") || !barActor(actor.uuid) || card.querySelector(".pf1-ab-sources")) return;
  const group=node(card,"details","pf1-ab-sources");
  node(group,"summary","",say("动作条拖放","Action bar shortcuts"));
  const body=node(group,"div","pf1-ab-source-list");
  group.addEventListener("toggle",()=>{
    if (!group.open) {body.replaceChildren();return;}
    if (barActor(actor.uuid)!==actor) return;
    body.replaceChildren();
    node(body,"p","",say("解锁动作条，将下列按钮拖入快捷格。","Unlock an action bar, then drag these buttons into its slots."));
    for (const {ref,name} of [...barAttackPins(actor),...barSpellPins(actor),...barCheckPins(actor)]) {
      sourceButton(body,`${kindName(ref.kind)} · ${name}`,()=>
        barActor(actor.uuid)===actor?{type:pinDragType,world:world(),user:user(),ref}:undefined);
    }
    for (const item of actor.items) {
      if (item.type==="spell" || item.system.identified===false || !item.visible ||
          !item.testUserPermission(game.user,"OBSERVER")) continue;
      sourceButton(body,item.name,()=>
        barActor(actor.uuid)===actor && actor.items.get(item.id)===item &&
          item.system.identified!==false && item.visible && item.testUserPermission(game.user,"OBSERVER")?
          {type:"Item",uuid:item.uuid}:undefined);
    }
  });
}

export function initBars():void {
  if (initialized) return;
  settings().register(scope,key,{name:"Action bars",scope:"client",type:Object,config:false,default:defaultBars(),
    onChange:()=>{
      if (slotWrite!==signature(liveState())) layoutGeneration++;
      render();
    }});
  initialized=true;
  Hooks.on("ready",render);
  Hooks.on("renderCreatureSheet",sheetSources);
  Hooks.on("renderCoreActorSheet",sheetSources);
  for (const name of ["canvasReady","controlToken","sightRefresh","updateActorDelta","updateActor","deleteScene",
    "deleteActor","updateCombat","createCombat","deleteCombat","createCombatant","updateCombatant","deleteCombatant",
    "updateToken","deleteToken","updateUser","updateScene","updateLevel","updateWorldTime","createItem","updateItem","deleteItem"] as const) {
    const hooks=Hooks as unknown as {on(event:typeof name,callback:()=>void):void};
    hooks.on(name,invalidate);
  }
  const macroHooks=Hooks as unknown as {on(event:"createMacro"|"updateMacro"|"deleteMacro",callback:()=>void):void};
  for (const name of ["createMacro","updateMacro","deleteMacro"] as const) macroHooks.on(name,invalidate);
  Hooks.on("canvasTearDown",()=>{clearHover();invalidate();});
  Hooks.on("updateSetting",s=>{if (s.key.startsWith(`${scope}.`) || s.key==="core.moduleConfiguration") invalidate();});
  window.addEventListener("resize",onResize);
  window.addEventListener("blur",()=>{clearHover();clearDrag();pointer?.cancel();});
  document.addEventListener("visibilitychange",()=>{if (document.hidden) {clearHover();clearDrag();pointer?.cancel();}});
  if (game.ready) render();
}
