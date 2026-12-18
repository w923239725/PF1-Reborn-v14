import { report } from "../lab/authority";
import { trackQuickCard } from "../content/quick-key";
import { initStyle } from "../sdk/style";
import { say } from "../ux/settings";
import { buildActorViewModel, hasAccess, type Source } from "./actor";
import { combatDefs } from "./combat";
import { characterDefs } from "./definitions";
import { inventoryDefs } from "./inventory";
import { initLayouts, installWidgets, layoutFor, onLayoutChange } from "./layout";
import { renderSheet, type DisplayState } from "./render";
import { spellDefs } from "./spells";

type View={root:HTMLElement;actor:Source["actor"];state:DisplayState;generation:number};
const views=new Map<Source,View>();

function draw(sheet:Source,view:View) {
  const {root,actor,state}=view,token=++view.generation;
  const current=()=>views.get(sheet)===view && view.generation===token && root.isConnected;
  const refresh=()=>{if (current()) draw(sheet,view);};
  const native=root.parentElement?.querySelector<HTMLElement>("[data-native-sheet]");
  if (!native) return;
  if (sheet.actor!==actor || !hasAccess(actor)) {
    state.drafts.clear();
    root.dataset.rebornRestricted="";
    root.textContent=say("无权查看此卡。","Sheet unavailable.");
    native.hidden=true;
    native.replaceChildren();
    return;
  }
  delete root.dataset.rebornRestricted;
  const npc=actor.type==="npc";
  try {
    const layout=layoutFor(actor.type,npc && !state.full);
    const top=root.parentElement!.scrollTop;
    renderSheet(root,buildActorViewModel(sheet,refresh,current),layout,state,refresh,npc);
    root.parentElement!.scrollTop=top;
  } catch (error) {
    root.textContent=say("卡面加载失败，请核对数据。","Sheet unavailable; check actor data.");
    native.hidden=false;
    report(error);
  }
}
function mount(sheet:Source,html:HTMLElement) {
  const root=html.querySelector<HTMLElement>("[data-sheet-root]");
  if (!root) return;
  const previous=views.get(sheet);
  const state=previous?.actor===sheet.actor?previous.state:{expanded:new Map(),drafts:new Map()};
  const view={root,actor:sheet.actor,state,generation:0};
  views.set(sheet,view);
  if (sheet.actor.type==="character") trackQuickCard(root,sheet.actor);
  if (root.ownerDocument!==document) for (const name of ["visual-tokens","layout-classic"]) {
    const href=`systems/pf1-reborn/${name}.css`;
    if (root.ownerDocument.head.querySelector(`link[href="${href}"]`)) continue;
    const style=root.ownerDocument.createElement("link");
    style.rel="stylesheet";style.href=href;root.ownerDocument.head.append(style);
  }
  draw(sheet,view);
}
function redraw() {
  for (const [sheet,view] of views) {
    if (view.root.isConnected) draw(sheet,view);
    else views.delete(sheet);
  }
}
export function initSheetBlueprints() {
  installWidgets([...characterDefs,...combatDefs,...inventoryDefs,...spellDefs]);
  initLayouts();
  initStyle();
  onLayoutChange(redraw);
  Hooks.on("renderCreatureSheet",mount);
  Hooks.on("renderCoreActorSheet",mount);
  Hooks.on("closeCreatureSheet",sheet=>views.delete(sheet));
  (Hooks as typeof Hooks & {on(event:"closeCoreActorSheet",fn:(s:Source)=>void):void})
    .on("closeCoreActorSheet",sheet=>views.delete(sheet));
  for (const event of ["updateCombat","deleteCombat","updateCombatant","createCombatant","deleteCombatant",
    "updateWorldTime","createToken","deleteToken","deleteScene","updateScene","updateUser","deleteActor"] as const)
    Hooks.on(event,redraw);
  Hooks.on("createCombat",redraw);
  Hooks.on("updateToken",(_,changes)=>{if ("hidden" in changes || "actorLink" in changes || "actorId" in changes) redraw();});
  Hooks.on("updateActor",(_,changes)=>{if ("ownership" in changes || "prototypeToken" in changes || "system" in changes) redraw();});
  Hooks.on("updateJournalEntry",entry=>{if (entry.pack==="world.rebornledger") redraw();});
  Hooks.on("userConnected",redraw);
  for (const event of ["createSetting","updateSetting","deleteSetting"] as const)
    Hooks.on(event,({key})=>{if (/^pf1-reborn\.(labGM|house|xpMode|governance|loadMode|partyRoster)$/.test(key)) redraw();});
}
