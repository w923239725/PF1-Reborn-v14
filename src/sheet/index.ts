import { report } from "../lab/authority";
import { trackQuickCard } from "../content/quick-key";
import { lootControls } from "../quarter";
import { initStyle } from "../sdk/style";
import { say } from "../ux/settings";
import { guardStoryDrafts } from "../ux/drafts";
import { onEpochRollback } from "../ux/requests";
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
  const extra=root.parentElement?.querySelector<HTMLElement>("[data-sheet-extensions]");
  const allowed=sheet.actor===actor && hasAccess(actor);
  if (extra) extra.hidden=!allowed;
  if (!allowed) {
    state.drafts.clear();
    root.dataset.rebornRestricted="";
    root.textContent=say("无权查看此卡。","Sheet unavailable.");
    native.hidden=true;
    native.replaceChildren();
    if (game.actors.get(actor.id)===actor && sheet.actor===actor && actor.type==="npc" && actor.system.venue==="loot" && !game.user.isGM)
      lootControls(actor,root);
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
  if (sheet.actor.type!=="loot") guardStoryDrafts(sheet,()=>state.drafts.size>0);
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
function redrawToken(token?:object) {
  if (!token) return;
  for (const [sheet,view] of views)
    if (view.actor.isToken && view.actor.token===token && view.root.isConnected) draw(sheet,view);
}
export function initSheetBlueprints() {
  installWidgets([...characterDefs,...combatDefs,...inventoryDefs,...spellDefs]);
  initLayouts();
  initStyle();
  onLayoutChange(redraw);
  onEpochRollback(redraw);
  Hooks.on("renderCreatureSheet",mount);
  Hooks.on("renderCoreActorSheet",mount);
  Hooks.on("closeCreatureSheet",sheet=>views.delete(sheet));
  (Hooks as typeof Hooks & {on(event:"closeCoreActorSheet",fn:(s:Source)=>void):void})
    .on("closeCoreActorSheet",sheet=>views.delete(sheet));
  for (const event of ["updateCombat","deleteCombat","updateCombatant","createCombatant","deleteCombatant",
    "updateWorldTime","createToken","deleteToken","deleteScene","updateScene","updateUser","deleteActor"] as const)
    Hooks.on(event,redraw);
  Hooks.on("createCombat",redraw);
  Hooks.on("updateToken",(token,changes)=>{
    if ("hidden" in changes || "actorLink" in changes || "actorId" in changes) return redraw();
    if ("delta" in changes || "-=delta" in changes) redrawToken(token);
  });
  Hooks.on("updateActorDelta",delta=>redrawToken(delta?.parent));
  Hooks.on("updateActor",(_,changes)=>{
    // Foundry redraws a changed Actor itself. Changes to another Actor can
    // revoke disclosure of a bound follower, but not ordinary inventory edits.
    if ("ownership" in changes || "prototypeToken" in changes || "system" in changes &&
      Object.keys(foundry.utils.flattenObject(changes)).some(k=>/^system\.(secret|masterLink|bond)\b/.test(k))) redraw();
  });
  Hooks.on("updateJournalEntry",entry=>{if (game.combat?.started && entry.pack==="world.rebornledger") redraw();});
  Hooks.on("userConnected",redraw);
  for (const event of ["createItem","updateItem","deleteItem"] as const) Hooks.on(event,item=>{
    for (const [sheet,view] of views) if (view.root.isConnected &&
      (view.actor===item.parent || view.actor.token?.baseActor===item.parent)) draw(sheet,view);
  });
  for (const event of ["createSetting","updateSetting","deleteSetting"] as const)
    Hooks.on(event,({key})=>{if (/^pf1-reborn\.(labGM|house|xpMode|governance|loadMode|partyRoster|economy|externalTrade|crafting|quartermaster|contentLanguage|locales|hpPermission|woundsPC|woundsNPC|encounterEpoch)$/.test(key)) redraw();});
}
