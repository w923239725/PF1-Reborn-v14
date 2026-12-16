import { report, scope } from "../lab/authority";
import { LabError } from "../lab/settlement";
import { themes } from "../preferences";
import { syncParchment } from "../character/parchment";
import { circles, tabs, tiles, type Tab } from "./actions";
import { glyph } from "./icons";
import { badges, controls, dispatch, economy, focus, label, recheck, type Focus, type Tile } from "./turn";

const surfaces=".reborn-card,.reborn-resolution,.reborn-breakdown,.reborn-owner-result,.reborn-review,.pf1-reborn-dock,.reborn-shop,.reborn-chronicle";
function theme() {
  const value=game.settings.get(scope,"theme");
  return themes.find(v=>v===value)??themes[0];
}
export function skin(parent:ParentNode) {
  const value=theme();
  for (const el of parent.querySelectorAll<HTMLElement>(surfaces)) {
    try {
      syncParchment(el,value==="legacy",badges);
      el.dataset.pf1Theme=value;
    } catch (error) {
      console.warn("Reborn | Skipped a card during theme change",error);
    }
  }
}

function updateTheme() {
  const documents=new Set([document]);
  for (const app of foundry.applications.instances.values()) {
    try {
      const doc=app.element?.ownerDocument;
      if (typeof doc?.querySelectorAll==="function" && !doc.defaultView?.closed) documents.add(doc);
    } catch (error) {
      console.warn("Reborn | Cannot inspect application window",error);
    }
  }
  for (const doc of documents) {
    try {skin(doc);}
    catch (error) {console.warn("Reborn | Cannot update window theme",error);}
  }
}

let root:HTMLElement|undefined,previous:Focus|null=null;
let folded=false,busy=false,tab:Tab="attacks",circle="",page=0,slots=5,selection="";
let scheduled:false|(()=>void)=false,frame:number|undefined,deadline:number|undefined;
let observer:ResizeObserver|undefined,restoring=false;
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
  root?.remove();
  root=undefined;previous=null;
  observer?.disconnect();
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
function hint(view:Focus,el:HTMLElement,title:string,detail:Tile["hint"]) {
  const show=()=>{
    if (restoring || !root?.contains(el)) return;
    const tip=root.querySelector<HTMLElement>(".pf1-tip")!;
    try {
      recheck(view);
      tip.replaceChildren();
      node(tip,"strong","",title);
      node(tip,"span","",hintText(detail));
    } catch (error) {
      tip.hidden=true;
      if (error instanceof LabError && error.code==="StaleTurn") {remove();refreshHud();}
      else report(error);
      return;
    }
    tip.hidden=false;
    const bounds=root.getBoundingClientRect(),r=el.getBoundingClientRect();
    tip.style.left=`${Math.max(0,Math.min(bounds.width-tip.offsetWidth,r.left-bounds.left+r.width/2-tip.offsetWidth/2))}px`;
  };
  const hide=()=>{const tip=root?.querySelector<HTMLElement>(".pf1-tip");if(tip) tip.hidden=true;};
  el.addEventListener("mouseenter",show);el.addEventListener("focus",show);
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
    if (busy || event.detail>1 || !b.isConnected || !root?.contains(b)) return;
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
  hint(view,b,tile.name,tile.hint);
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
  for (const tile of economy(view)) action(lights,view,tile,economy);
  const group=node(center,"nav","pf1-tabs");
  for (const key of tabs) {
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
  const rows=source(view);
  const bar=node(center,"div","pf1-bar");
  const size=slots;
  const pages=Math.ceil(rows.length/size);
  page=Math.min(page,Math.max(0,pages-1));
  const arrow=(back:boolean)=>{
    const k=back?"previous":"next";
    const b=button(bar,k,label(k),()=>{page=(page+(back?-1:1)+pages)%pages;});
    b.append(glyph(back?k:"nextPage"));
    b.className="pf1-page";
    node(b,"small","",back?String(page+1):`/${pages}`);
  };
  if (pages>1) arrow(true);
  for (const tile of rows.slice(page*size,page*size+size)) action(bar,view,tile,source);
  if (pages>1) arrow(false);
  if (!rows.length) node(bar,"small","",label("empty"));
}

export function renderHud() {
  const view=focus();
  if (!view) {remove();return;}
  const selected=`${view.user.id}:${view.token.parent.id}:${view.token.id}:${view.actor.id}`;
  if (selection!==selected) {selection=selected;page=0;tab="attacks";circle="";}
  if (!root) {
    root=node(document.body,"aside","pf1-reborn-dock");
    root.setAttribute("aria-label",label("name"));
    watchLayout(false);
  }
  const dock=root;
  const focused=previous?.token===view.token && dock.contains(document.activeElement) && document.activeElement instanceof HTMLElement?
    document.activeElement.dataset.dock:undefined;
  previous=view;
  dock.dataset.pf1Theme=theme();
  dock.dataset.folded=String(folded);
  dock.dataset.idle=String(!view.turn);
  dock.dataset.writer=String(view.gm);
  dock.replaceChildren();
  const tip=node(dock,"div","pf1-tip");
  tip.hidden=true;tip.setAttribute("role","tooltip");
  const fold=button(dock,"fold",label(folded?"expand":"fold"),()=>{folded=!folded;});
  fold.setAttribute("aria-expanded",String(!folded));fold.append(glyph(folded?"expand":"fold"));
  if (folded) node(fold,"span","",`${view.token.name} · HP ${view.actor.system.hp.value}`);
  else {
    identity(dock,view);
    if (view.turn) {
      toolbar(dock,view);
      if (view.gm) {
        const right=node(dock,"section","pf1-controls");
        for (const tile of controls(view)) action(right,view,tile,controls);
      }
    } else node(dock,"strong","pf1-wait",label("offTurn"));
  }
  if (focused) {
    restoring=true;
    try {[...dock.querySelectorAll<HTMLElement>("[data-dock]")].find(b=>b.dataset.dock===focused)?.focus({preventScroll:true});}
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
  game.settings.register(scope,"theme",{name:"Reborn.Dock.theme",hint:"Reborn.Dock.themeHint",scope:"client",type:String,default:themes[0],config:true,
    choices:Object.fromEntries(themes.map(t=>[t,`Reborn.Dock.${t}`])),onChange:updateTheme});
  Hooks.on("renderCreatureSheet",(_,html)=>skin(html));
  Hooks.on("renderChatMessageHTML",(_,html)=>skin(html));
  for (const name of ["ready","canvasReady","updateCombat","deleteCombat",
    "createCombatant","updateCombatant","deleteCombatant","updateUser","updateScene",
    "updateLevel","deleteToken","deleteActor","createWall","deleteWall","updateWall","updateRegion","deleteRegion"] as const)
    Hooks.on(name,refreshHud);
  Hooks.on("renderCombatTracker",refreshHud);
  for (const name of ["controlToken","userConnected","createCombat"] as const) Hooks.on(name,refreshHud);
  Hooks.on("canvasTearDown",remove);
  Hooks.on("sightRefresh",()=>{
    if (previous?!previous.token.object?.isVisible:game.combat?.combatant?.token?.object?.isVisible &&
        game.combat.combatant.actor?.isOwner) refreshHud();
  });
  Hooks.on("updateWorldTime",()=>{if (previous?.actor.system.timed?.entries.length) refreshHud();});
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
  Hooks.on("updateSetting",s=>{if (s.key.startsWith(`${scope}.`)) refreshHud();});
  for (const name of ["collapseSidebar","renderSidebar","renderHotbar"] as const) Hooks.on(name,()=>watchLayout());
  window.addEventListener("resize",()=>place());
}
