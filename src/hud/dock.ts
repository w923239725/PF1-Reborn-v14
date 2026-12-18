import { report, scope } from "../lab/authority";
import { LabError } from "../lab/settlement";
import { cursorDefault, themes } from "../preferences";
import { syncParchment, syncSheetThemePicker } from "../character/parchment";
import { appearanceChoices, applyCursor, applyTheme, checkSkinModules, currentCursor, currentTheme,
  populateAppearanceSelect, watchSkin } from "../sdk/skin";
import { syncStylePanel } from "../sdk/style";
import { circles, tabs, tiles, type Tab } from "./actions";
import { freeLabel, worldActor } from "./free";
import { drawRange, moveTile, orderKey, readOrder, sortRows, writeOrder, type RangePreview } from "./gestures";
import { glyph } from "./icons";
import { badges, controls, dispatch, economy, focus, label, reactions, recheck, type Focus, type Tile } from "./turn";

const floatingHud=".pf1-reborn-actionbar,.pf1-ab-launcher,.pf1-ab-panel,.reborn-tracker-guide-hud";
const panels="[data-pf1-panel],[data-style-panel].reborn-style,[data-guard-panel],[data-targets-panel],[data-forms-panel],"+
  "[data-depth-panel],[data-clock-panel],[data-camp-panel],[data-party-panel],[data-routine-panel],"+
  "[data-reborn-archive-ops],[data-reborn-directory-settings],[data-reborn-quick-search]";
const surfaces=`[data-pf1-theme],${floatingHud},${panels},[data-core-actor],.pf1-reborn-dock,`+
  ".reborn-card,.reborn-resolution,.reborn-breakdown,.reborn-owner-result,.reborn-review,.reborn-turn,"+
  ".reborn-shop,.reborn-chronicle,.reborn-routine,.reborn-depth,.reborn-party,.reborn-ux-settings";
const dialogs="dialog.application,.application.dialog";
// Only claim dialogs carrying a Reborn content marker, not host windows with
// an injected Settings button or a generic third-party data-*-panel attribute.
const dialogMarker=`${panels},[data-profile-editor],[data-widget-options],[data-pf1-theme]:not(.reborn-ux-settings),`+
  `:is([class^="reborn-"],[class*=" reborn-"],[class^="pf1-reborn-"],[class*=" pf1-reborn-"]):not(.reborn-ux-settings,.reborn-actions)`;
const themeSelect=`select[name="${scope}.theme"]`,cursorSelect=`select[name="${scope}.cursorPack"]`;
const wording=(zh:string,en:string)=>game.i18n.lang==="cn"?zh:en;
function rangeEnabled() {
  try {return game.settings.get(scope,"hudRangeRing")!==false;}
  catch {return true;}
}
export function skin(parent:ParentNode, preserveSettings=false) {
  const value=currentTheme(),cursor=currentCursor(value);
  const selector=`${surfaces},${dialogs},${themeSelect},${cursorSelect}`;
  const targets=parent.querySelectorAll<HTMLElement>(selector);
  const self=parent as HTMLElement;
  const roots=new Set(targets);
  if (self.matches?.(selector)) roots.add(self);
  const dialog=self.closest?.<HTMLElement>(dialogs);
  if (dialog) roots.add(dialog);
  for (const el of roots) {
    try {
      if (el.matches(themeSelect)) {populateAppearanceSelect(el as HTMLSelectElement,"theme",preserveSettings);continue;}
      if (el.matches(cursorSelect)) {populateAppearanceSelect(el as HTMLSelectElement,"cursorPack",preserveSettings);continue;}
      if (el.matches(dialogs)) {
        const marker=el.querySelector<HTMLElement>(dialogMarker);
        if (!marker && !el.matches(dialogMarker)) continue;
        el.dataset.pf1PanelWindow="";
        if (marker) roots.add(marker);
      }
      const oldCard=el.matches(".reborn-card") && !el.matches("[data-sheet-root]") && !el.closest?.("[data-sheet-frame]") &&
        !el.querySelector("[data-sheet-root]") && el.querySelector("[data-dashboard],.reborn-compact");
      if (oldCard) syncParchment(el,value==="legacy",badges);
      applyTheme(el,value);
      if (oldCard) syncSheetThemePicker(el,value);
      if (el.matches(".reborn-style[data-style-panel]")) syncStylePanel(el);
      applyCursor(el,cursor);
    } catch (error) {
      console.warn("Reborn | Skipped a card during theme change",error);
    }
  }
}

function updateWindows(update:(doc:Document)=>void) {
  const documents=new Set([document]);
  for (const app of foundry.applications?.instances?.values()??[]) {
    try {
      const doc=app.element?.ownerDocument;
      if (typeof doc?.querySelectorAll==="function" && !doc.defaultView?.closed) documents.add(doc);
    } catch (error) {
      console.warn("Reborn | Cannot inspect application window",error);
    }
  }
  for (const doc of documents) {
    try {update(doc);}
    catch (error) {console.warn("Reborn | Cannot update window theme",error);}
  }
}

function updateTheme(preserveSettings=false) {
  updateWindows(doc=>skin(doc,preserveSettings));
  hovered?.repaint();
}

export function refreshGestures():void {
  const cursor=currentCursor();
  updateWindows(doc=>{
    for (const el of doc.querySelectorAll<HTMLElement>(surfaces)) applyCursor(el,cursor);
  });
  if (root && !root.isConnected) applyCursor(root,cursor);
  hovered?.repaint();
}

let root:HTMLElement|undefined,previous:Focus|null=null;
let folded=false,busy=false,tab:Tab="attacks",circle="",page=0,slots=5,selection="";
let scheduled:false|(()=>void)=false,frame:number|undefined,deadline:number|undefined;
let observer:ResizeObserver|undefined,restoring=false;
let hovered:{el:HTMLElement;repaint:()=>void}|undefined,destroyRing:(()=>void)|undefined;
let rangeObserver:MutationObserver|undefined,cancelDrag:(()=>void)|undefined;
function node<K extends keyof HTMLElementTagNameMap>(parent:HTMLElement,tag:K,cls="",value="") {
  const el=document.createElement(tag);
  if (cls) el.className=cls;
  if (value) el.textContent=value;
  parent.append(el);
  return el;
}
function cancelPending() {
  scheduled=false;
  if (frame!==undefined) cancelAnimationFrame(frame);
  if (deadline!==undefined) clearTimeout(deadline);
  frame=deadline=undefined;
}
function remove() {
  cancelPending();
  clearHover();
  cancelDrag?.();
  root?.remove();
  root=undefined;previous=null;
  observer?.disconnect();
}
function clearRing() {
  rangeObserver?.disconnect();
  destroyRing?.();
  destroyRing=undefined;
  if (root) delete root.dataset.pf1RangePreview;
}
function clearHover() {
  hovered=undefined;
  clearRing();
  const tip=root?.querySelector<HTMLElement>(".pf1-tip");
  if (tip) tip.hidden=true;
}
function rangeText(preview:RangePreview) {
  const names={
    melee:wording("近战触及","Melee reach"),dead:wording("死区","Dead zone"),
    increment:wording("远程首档","First range increment"),spell:wording("施法距离","Spell range"),
    close:wording("近距","Close"),medium:wording("中距","Medium"),long:wording("远距","Long")
  };
  const distances=preview.rings.map(({kind,feet})=>`${names[kind]} ${feet} ${label("unit")}`).join(" · ");
  return `${preview.reference?wording("仅三档参考（非此法术距离）","Reference only (not this spell’s range)"):wording("距离预览","Distance preview")}: ${distances}`;
}
function place(redraw=true) {
  if (!root) return;
  const box=(id:string)=>document.getElementById(id)?.getBoundingClientRect();
  const hot=box("hotbar"),tools=box("scene-controls");
  // Ignore collapsed host columns (WebKit can report a zero-height, enormous box).
  const left=tools?.height && tools.right>0 && tools.right<innerWidth/2?tools.right+8:8;
  let right=innerWidth-8;
  const chatOpen=document.querySelector("#sidebar-content.expanded.active-chat");
  for (const id of chatOpen?["sidebar"]:["sidebar","chat-notifications","chat-message"]) {
    const r=box(id);
    if (r?.width && r.height && r.left>left && r.left<innerWidth && r.bottom>innerHeight/2)
      right=Math.min(right,r.left-8);
  }
  const width=Math.max(1,Math.min(right-left,1100));
  root.style.width=`${width}px`;
  root.style.left=`${left+(right-left-width)/2}px`;
  root.style.bottom=`${hot?.height && hot.top>innerHeight/2?Math.max(8,innerHeight-hot.top+8):12}px`;
  const edges=width<440?38:width<580?206:width<760?285:364;
  const count=Math.max(2,Math.min(8,Math.floor((width-edges-42)/78)));
  if (count!==slots) {slots=count;page=0;if (redraw) refreshHud();}
}
function watchLayout(redraw=true) {
  if (!root) return;
  if (!observer) observer=new ResizeObserver(()=>place());
  observer.disconnect();
  for (const id of ["sidebar","ui-right","chat-notifications","hotbar","scene-controls"]) {
    const target=document.getElementById(id);
    if (target) observer.observe(target);
  }
  place(redraw);
}
function hint(view:Focus,el:HTMLElement,title:string,detail:Tile["hint"],range?:Tile["range"]) {
  const show=()=>{
    if (restoring || cancelDrag || !root?.contains(el) || !el.isConnected) return;
    const tip=root.querySelector<HTMLElement>(".pf1-tip")!;
    try {
      recheck(view);
      tip.replaceChildren();
      node(tip,"strong","",title);
      node(tip,"span","",hintText(detail));
      if (range && hovered?.el===el) {
        clearRing();
        if (rangeEnabled()) try {
          const preview=range();
          if (preview && (destroyRing=drawRange(view.token,preview))) {
            root.dataset.pf1RangePreview=preview.reference?"reference":"distance";
            node(tip,"span","pf1-range-hint",rangeText(preview));
            if (typeof MutationObserver==="function") {
              rangeObserver??=new MutationObserver(()=>{
                if (hovered && !hovered.el.isConnected) clearHover();
              });
              rangeObserver.observe(document.body,{childList:true,subtree:true});
            }
          }
        } catch {clearRing();}
      }
    } catch (error) {
      if (hovered?.el===el) clearHover();
      tip.hidden=true;
      if (error instanceof LabError && error.code==="StaleTurn") {remove();refreshHud();}
      else report(error);
      return;
    }
    tip.hidden=false;
    const bounds=root.getBoundingClientRect(),r=el.getBoundingClientRect();
    tip.style.left=`${Math.max(0,Math.min(bounds.width-tip.offsetWidth,r.left-bounds.left+r.width/2-tip.offsetWidth/2))}px`;
  };
  const hide=()=>{
    if (hovered?.el===el) clearHover();
    else if (!hovered) {const tip=root?.querySelector<HTMLElement>(".pf1-tip");if(tip) tip.hidden=true;}
  };
  el.addEventListener("mouseenter",()=>{
    if (cancelDrag) return;
    clearHover();
    if (range) hovered={el,repaint:show};
    show();
  });
  el.addEventListener("focus",show);
  el.addEventListener("mouseleave",hide);el.addEventListener("blur",hide);
}
export function hintText(detail:Tile["hint"]) {
  try {return typeof detail==="function"?detail():detail;}
  catch(error) {
    if (error instanceof LabError && error.code==="Manual") return label("manual");
    throw error;
  }
}
function button(parent:HTMLElement,key:string,title:string,run?:()=>unknown) {
  const b=node(parent,"button");
  b.type="button";b.dataset.dock=key;
  b.setAttribute("aria-label",title);
  if (!run) b.setAttribute("aria-disabled","true");
  else b.addEventListener("click",async event=>{
    if (busy || cancelDrag || event.detail>1 || !b.isConnected || !root?.contains(b)) return;
    busy=true;root.setAttribute("aria-busy","true");
    try {await run();}
    catch(error) {report(error);}
    finally {busy=false;root?.removeAttribute("aria-busy");refreshHud();}
  });
  return b;
}
function action(parent:HTMLElement,view:Focus,tile:Tile,source:(v:Focus)=>Tile[]) {
  const b=button(parent,tile.key,tile.name,tile.run?()=>dispatch(view,tile,source):undefined);
  if (tile.pressed!==undefined) b.setAttribute("aria-pressed",String(tile.pressed));
  b.append(glyph(tile.icon));
  node(b,"span","",tile.name);
  if (tile.count!=null) node(b,"b","",tile.count);
  hint(view,b,tile.name,tile.hint,tile.range);
  return b;
}
function identity(parent:HTMLElement,view:Focus) {
  const {actor,token,turn}=view,{hp,ac,initiative}=actor.system;
  const card=node(parent,"section","pf1-identity");
  const portrait=button(card,"sheet",label("sheet"),()=>recheck(view).actor.sheet.render({force:true}));
  const image=node(portrait,"img");
  image.alt="";
  image.src=portraitPath(actor.img);
  const body=node(card,"div","pf1-vitals");
  node(body,"strong","",token.name);
  const readout=node(body,"div","pf1-hp");
  node(readout,"b","",`HP ${hp.value} / ${hp.max}`);
  node(readout,"span","",`+${hp.temp}`);
  for (const value of [hp.value,hp.temp]) {
    const bar=node(body,"progress");bar.max=Math.max(1,hp.max);bar.value=Math.max(0,value);
  }
  const stats=node(body,"div","pf1-stats");
  node(stats,"b","",`AC ${ac}`);
  node(stats,"b","",`◈ ${turn?.combat.combatant?.initiative??(initiative>=0?`+${initiative}`:initiative)}`);
  const buffs=node(card,"div","pf1-badges");
  for (const row of badges(view)) {
    const badge=node(buffs,"span","",row.name);
    badge.tabIndex=0;
    hint(view,badge,row.name,row.detail);
  }
}
function toolbar(parent:HTMLElement,view:Focus) {
  const center=node(parent,"section","pf1-center");
  const lights=node(center,"div","pf1-lights");
  lights.setAttribute("aria-label",label("actions"));
  const free=view.mode==="free";
  if (free) node(lights,"strong","",freeLabel());
  else for (const tile of economy(view)) action(lights,view,tile,economy);
  const group=node(center,"nav","pf1-tabs");
  const visible:readonly Tab[]=free?worldActor(view.actor)?["check","spells","items","powers"]:["check"]:tabs;
  if (!visible.includes(tab)) tab=visible[0];
  for (const key of visible) {
    const b=button(group,key,label(key),()=>{tab=key;page=0;});
    b.setAttribute("aria-pressed",String(key===tab));
    node(b,"span","",label(key));
  }
  if (tab==="spells") {
    const groups=circles(view.actor);
    if (!groups.some(g=>g.key===circle)) circle=groups[0]?.key??"";
    if (circle) {
      const picker=node(group,"select");
      picker.dataset.dock="circle";
      picker.setAttribute("aria-label",label("circle"));
      for (const g of groups) node(picker,"option","",g.label).value=g.key;
      picker.value=circle;
      picker.addEventListener("change",()=>{circle=picker.value;page=0;refreshHud();});
    }
  }
  const current=tab,level=circle;
  const source=(v:Focus)=>tiles(v,current,level);
  const key=orderKey(game.world?.id,view.user.id,view.actor.uuid??view.actor.id,current);
  const order=readOrder(key),rows=sortRows(source(view),order);
  if (key) {
    const reset=button(group,"reset-order",wording("恢复本页签默认顺序","Restore this tab’s default order"),
      order.length?()=>{if (writeOrder(key)) page=0;}:undefined);
    node(reset,"span","",wording("恢复默认","Reset order"));
  }
  const bar=node(center,"div","pf1-bar");
  bar.dataset.pf1ActionTab=current;
  const size=slots;
  const pages=Math.ceil(rows.length/size);
  page=Math.min(page,Math.max(0,pages-1));
  let dragged:HTMLButtonElement|undefined,marker:HTMLButtonElement|undefined;
  let pager:HTMLButtonElement|undefined,timer:ReturnType<typeof setTimeout>|undefined;
  const clearMarker=()=>{if (marker) delete marker.dataset.pf1Drop;marker=undefined;};
  const clearPager=()=>{
    clearTimeout(timer);
    timer=undefined;
    if (pager) delete pager.dataset.pf1Drop;
    pager=undefined;
  };
  const showPage=()=>{
    for (const [i,b] of buttons.entries()) {
      const visible=Math.floor(i/size)===page;
      b.hidden=!visible && b!==dragged;
      b.tabIndex=visible?0:-1;
      if (!visible && b===dragged) b.dataset.pf1DragCarried="";
      else delete b.dataset.pf1DragCarried;
    }
    if (previousPage) previousPage.lastElementChild!.textContent=String(page+1);
  };
  const finish=()=>{
    clearMarker();
    clearPager();
    if (!dragged) return;
    delete dragged.dataset.pf1Dragging;
    delete bar.dataset.pf1Sorting;
    dragged=undefined;
    if (cancelDrag===finish) cancelDrag=undefined;
    showPage();
  };
  const accepts=(event:DragEvent)=>{
    if (!dragged || !bar.isConnected || !root?.contains(bar) || cancelDrag!==finish) return false;
    event.preventDefault();
    event.stopPropagation();
    if (event.dataTransfer) event.dataTransfer.dropEffect="move";
    return true;
  };
  const arrow=(back:boolean)=>{
    const k=back?"previous":"next",step=back?-1:1;
    const turnPage=()=>{page=(page+step+pages)%pages;};
    const b=button(bar,k,label(k),turnPage);
    b.append(glyph(back?k:"nextPage"));
    b.className="pf1-page";
    node(b,"small","",back?String(page+1):`/${pages}`);
    b.addEventListener("dragover",event=>{
      if (!accepts(event)) return;
      clearMarker();
      if (pager===b) return;
      clearPager();
      pager=b;
      b.dataset.pf1Drop="page";
      timer=setTimeout(()=>{
        if (dragged && pager===b) {turnPage();showPage();}
      },450);
    });
    b.addEventListener("dragleave",event=>{
      if (pager===b && !(event.relatedTarget instanceof Node && b.contains(event.relatedTarget))) clearPager();
    });
    return b;
  };
  const previousPage=pages>1?arrow(true):undefined;
  const keys=rows.map(t=>t.key);
  const buttons=rows.map(tile=>{
    const b=action(bar,view,tile,source);
    if (!key || rows.length<2) return b;
    b.draggable=true;
    b.dataset.pf1SortKey=tile.key;
    b.addEventListener("dragstart",event=>{
      if (!event.dataTransfer || busy || b.hidden || !root?.contains(b)) {event.preventDefault();return;}
      clearHover();
      cancelDrag?.();
      dragged=b;
      cancelDrag=finish;
      b.dataset.pf1Dragging="";
      bar.dataset.pf1Sorting="";
      event.dataTransfer.effectAllowed="move";
      // The payload is only a browser drag marker. Keep item and actor keys in this closure.
      event.dataTransfer.setData("text/plain","PF1 HUD");
      event.stopPropagation();
    });
    b.addEventListener("dragend",finish);
    const after=(event:DragEvent)=>{
      const rect=b.getBoundingClientRect();
      return event.clientX>=rect.left+rect.width/2;
    };
    b.addEventListener("dragover",event=>{
      if (!accepts(event)) return;
      clearPager();
      clearMarker();
      if (b!==dragged) {
        marker=b;
        b.dataset.pf1Drop=after(event)?"after":"before";
      }
    });
    b.addEventListener("dragleave",event=>{
      if (marker===b && !(event.relatedTarget instanceof Node && b.contains(event.relatedTarget))) clearMarker();
    });
    b.addEventListener("drop",event=>{
      if (!accepts(event)) return;
      const from=dragged?.dataset.pf1SortKey,insertAfter=after(event);
      finish();
      if (!from) return;
      const next=moveTile(keys,readOrder(key),from,tile.key,insertAfter);
      if (next && writeOrder(key,next)) refreshHud();
    });
    return b;
  });
  if (pages>1) arrow(false);
  if (!rows.length) node(bar,"small","",label("empty"));
  showPage();
}

export function renderHud() {
  const view=focus();
  if (!view) {remove();return;}
  const selected=`${view.user.id}:${view.token.parent.id}:${view.token.id}:${view.actor.id}:${view.mode}`;
  if (selection!==selected) {selection=selected;page=0;tab="attacks";circle="";}
  if (!root?.isConnected) {
    root=node(document.body,"aside","pf1-reborn-dock");
    root.setAttribute("aria-label",label("name"));
    watchLayout(false);
  }
  const dock=root;
  const focused=previous?.token===view.token && dock.contains(document.activeElement) && document.activeElement instanceof HTMLElement?
    document.activeElement.dataset.dock:undefined;
  clearHover();
  cancelDrag?.();
  previous=view;
  const theme=currentTheme();
  applyTheme(dock,theme);
  applyCursor(dock,currentCursor(theme));
  dock.dataset.folded=String(folded);
  dock.dataset.mode=view.mode;
  dock.dataset.idle=String(view.mode==="waiting");
  dock.dataset.writer=String(view.gm);
  dock.replaceChildren();
  const tip=node(dock,"div","pf1-tip");
  tip.hidden=true;tip.setAttribute("role","tooltip");
  const fold=button(dock,"fold",label(folded?"expand":"fold"),()=>{folded=!folded;});
  fold.setAttribute("aria-expanded",String(!folded));fold.append(glyph(folded?"expand":"fold"));
  if (folded) node(fold,"span","",`${view.token.name} · HP ${view.actor.system.hp.value}`);
  else {
    identity(dock,view);
    if (view.mode!=="waiting") {
      toolbar(dock,view);
      if (view.turn) {
        const right=node(dock,"section","pf1-controls");
        for (const tile of controls(view)) action(right,view,tile,controls);
      }
    } else {
      const wait=node(dock,"strong","pf1-wait",label("offTurn"));
      const choices=reactions(view);
      if (choices.length) node(wait,"small","",`${choices.join(" / ")} · ${wording("请 GM 裁决","Ask GM")}`);
    }
  }
  if (focused) {
    restoring=true;
    try {[...dock.querySelectorAll<HTMLElement>("[data-dock]")].find(b=>!b.hidden && b.dataset.dock===focused)?.focus({preventScroll:true});}
    finally {restoring=false;}
  }
}
export function portraitPath(img:string) {
  const fallback="icons/svg/mystery-man.svg";
  img=img?.trim();
  if (!img || /^[.?#]/.test(img) || !URL.canParse(img,document.baseURI)) return fallback;
  const path=new URL(img,document.baseURI);
  return path.origin===location.origin && !path.username && !path.password && /^https?:$/.test(path.protocol)?path.href:fallback;
}
export function refreshHud() {
  if (!game.ready) return;
  if (!game.settings.get(scope,"nativeHUD")) {remove();return;}
  clearHover();
  if (scheduled) return;
  const draw=()=>{
    if (scheduled!==draw) return;
    cancelPending();
    try {renderHud();}
    catch (error) {remove();report(error);}
  };
  // Embedded WebKit can suspend frame callbacks while document hooks still run.
  // Race one timer per batch, never poll a hidden canvas or leave a stale frame queued.
  scheduled=draw;
  frame=requestAnimationFrame(()=>{
    if (scheduled!==draw) return;
    frame=undefined;
    draw();
  });
  deadline=setTimeout(draw,100);
}
export function initHud() {
  const themeChoices=appearanceChoices("theme"),cursorChoices=appearanceChoices("cursorPack");
  const updateChoices=(target:Record<string,string>,next:Record<string,string>)=>{
    for (const id of Object.keys(target)) if (!Object.hasOwn(next,id)) delete target[id];
    Object.assign(target,next);
  };
  const settingChoices=(key:"theme"|"cursorPack",target:Record<string,string>)=>{
    const choices=appearanceChoices(key);
    updateChoices(target,choices);
    const registered=game.settings.settings?.get(`${scope}.${key}`) as {choices?:Record<string,string>}|undefined;
    if (registered?.choices && registered.choices!==target && typeof registered.choices==="object" &&
        !Object.isFrozen(registered.choices)) updateChoices(registered.choices,choices);
  };
  game.settings.register(scope,"theme",{name:"Reborn.Dock.theme",hint:"Reborn.Dock.themeHint",scope:"client",type:String,default:themes[0],config:true,
    choices:themeChoices,onChange:()=>updateTheme(true)});
  game.settings.register(scope,"cursorPack",{name:"Reborn.Dock.cursorPack",hint:"Reborn.Dock.cursorPackHint",
    scope:"client",type:String,default:cursorDefault,config:true,choices:cursorChoices,onChange:()=>updateTheme(true)});
  watchSkin(()=>{
    settingChoices("theme",themeChoices);
    settingChoices("cursorPack",cursorChoices);
    updateTheme(true);
  });
  Hooks.on("renderCreatureSheet",(_,html)=>skin(html));
  Hooks.on("renderChatMessageHTML",(_,html)=>skin(html));
  const applySkin=(_:unknown,html:HTMLElement)=>{if (typeof html?.querySelectorAll==="function") skin(html);};
  Hooks.on("renderApplicationV2",applySkin);
  Hooks.on("renderDialogV2",applySkin);
  Hooks.on("ready",()=>{
    checkSkinModules();updateTheme();refreshHud();
    // The floating action bars are direct body children, not ApplicationV2 instances.
    if (typeof MutationObserver==="function" && document.body) new MutationObserver(records=>{
      for (const record of records) for (const node of record.addedNodes)
        if (node instanceof HTMLElement && node.matches(floatingHud)) skin(node);
    }).observe(document.body,{childList:true});
  });
  for (const name of ["canvasReady","updateCombat","deleteCombat",
    "createCombatant","updateCombatant","deleteCombatant","updateUser","updateScene",
    "updateLevel","deleteToken","deleteActor","createWall","deleteWall","updateWall","updateRegion","deleteRegion"] as const)
    Hooks.on(name,refreshHud);
  Hooks.on("renderCombatTracker",refreshHud);
  for (const name of ["controlToken","userConnected","createCombat"] as const) Hooks.on(name,refreshHud);
  Hooks.on("canvasTearDown",remove);
  Hooks.on("sightRefresh",()=>{
    if (previous?previous.mode==="waiting" || !previous.token.object?.isVisible:game.combat?.combatant?.token?.object?.isVisible &&
        game.combat.combatant.actor?.isOwner) refreshHud();
  });
  Hooks.on("updateWorldTime",()=>{
    const a=previous?.actor;
    if (a && (a.system.timed?.entries.length || [...a.items].some(i=>i.type==="buff" && i.system.details?.expiresAt))) refreshHud();
  });
  Hooks.on("updateActor",actor=>{
    if (!previous || actor===previous.actor || actor===previous.token.baseActor ||
        ("id" in actor && actor.id===previous.actor.system.bond?.master) ||
        game.combat?.turns.some(p=>p.actor===actor)) refreshHud();
  });
  Hooks.on("updateToken",(token,changes)=>{
    if (!previous || token===previous.token || "hidden" in changes || "actorId" in changes ||
        game.combat?.turns.some(p=>p.token===token)) refreshHud();
  });
  for (const name of ["createItem","deleteItem","updateItem"] as const) Hooks.on(name,item=>{
    if (previous && (item.parent===previous.actor || item.parent===previous.token.baseActor)) refreshHud();
  });
  Hooks.on("updateActorDelta",refreshHud);
  Hooks.on("updateSetting",s=>{
    if (s.key==="core.moduleConfiguration") checkSkinModules();
    else if (s.key===`${scope}.hudRangeRing` || s.key===`${scope}.fantasyCursor`) refreshGestures();
    else if (s.key!==`${scope}.theme` && s.key!==`${scope}.cursorPack` && s.key.startsWith(`${scope}.`)) refreshHud();
  });
  for (const name of ["collapseSidebar","renderSidebar","renderHotbar"] as const) Hooks.on(name,()=>watchLayout());
  window.addEventListener("resize",()=>place());
  window.addEventListener("focus",checkSkinModules);
  const blur=()=>{clearHover();cancelDrag?.();};
  window.addEventListener("blur",blur);
  document.addEventListener?.("visibilitychange",()=>{if (document.hidden) blur();else checkSkinModules();});
}
