import { actions, isAction } from "./rules/turn";
import { activeTurn, canSpend, requireTurn, turnText } from "./lab/turn";
import { declare } from "./lab/combat";
import { battleMenu } from "./lab/battle";
import { castMenu } from "./spells/cast";
import { bonuses } from "./spells/effects";
import { disabled, member, pending } from "./lab/battle-state";
import { report, scope, writer } from "./lab/authority";
import { LabError } from "./lab/settlement";
import { searchable } from "./library";
import { stages } from "./lifecycle";
import type { project } from "./lifecycle";
import { quoteTransfer, t } from "./economy/trade";
import { quoteVirtualShop } from "./economy/shop/orders";
import { designated } from "./character/actor";
import { registerBonusType, registerRuleProvider } from "./providers";
import { registerContentPack } from "./governance/registry";
import { registerTheme, registerCursorPack, themeTokens } from "./sdk/skin";
import { registerLayoutBlueprint } from "./sheet/layout";
import { registerImportAdapter } from "./sdk/import";
import { registerArtMap, lookupArt, registerPanel } from "./sdk/display";
import { getActorSummary, getSpellbookSummary, getTokenSummary } from "./summaries";
import { searchCatalog } from "./content/search";
import { requestItemUse } from "./content/requests";

import { preferences, switches } from "./preferences";
import { playPreset } from "./qol/presentation";
export { preferences };
type Payload=NonNullable<ReturnType<typeof project>>;
type Listener=(payload:Payload)=>unknown;
const sinks={fx:new Set<Listener>(),camera:new Set<Listener>()};

function subscribe(channel:"fx"|"camera",callback:Listener) {
  if (!Object.hasOwn(sinks,channel) || typeof callback!=="function") throw new LabError("Invalid");
  sinks[channel].add(callback);
  return ()=>sinks[channel].delete(callback);
}
function deliver(p:Payload) {
  if (p.version!==1 || p.blind || !Object.isFrozen(p)) return;
  for (const channel of ["fx","camera"] as const) {
    if (!game.settings.get(scope,channel)) continue;
    if (channel==="fx" && p.stage==="actionResolved" && p.fxPreset)
      void playPreset(p.source,p.targets.map(t=>t.token),p.fxPreset).catch(e=>console.warn("Reborn | Presentation",e));
    for (const fn of sinks[channel]) {
      // The lifecycle dispatcher already defers and reprojects before delivery.
      // Do not put a second permission-sensitive event in a later tick.
      try { Promise.resolve(fn(p)).catch(e=>console.warn("Reborn | Presentation",e)); }
      catch (error) { console.warn("Reborn | Presentation",error); }
    }
  }
}

function current(token:string) {
  const turn=activeTurn();
  if (!turn || token!==turn.token.id || turn.token.hidden || !turn.token.object?.isVisible ||
      !turn.actor.isOwner || !searchable(turn.actor) || !turn.combat.combatant || turn.combat.combatant.hidden ||
      (game.user.isGM && !designated())) throw new LabError("Invalid");
  return turn;
}
function list(token:string) {
  const turn=current(token);
  const p=member(turn.combat,turn.combat.combatant!.id);
  const blocked=pending(turn.combat) || disabled(turn.combat,p);
  const values=actions.filter(k=>k!=="charge" && k!=="immediate").map(kind=>({
    kind,label:turnText(kind),enabled:!blocked && canSpend(turn,kind),stamp:turn.stamp
  }));
  const extra=designated()?["battle","cast"].map(kind=>({kind,label:turnText(kind==="battle"?"Battle":"Cast"),
    enabled:!pending(turn.combat),stamp:turn.stamp})):[];
  return Object.freeze([...values,...extra].map(v=>Object.freeze(v)));
}
async function perform(token:string,kind:string,stamp:string,external=false) {
  const action=list(token).find(v=>v.kind===kind);
  if (!action?.enabled || action.stamp!==stamp) throw new LabError("StaleTurn");
  writer();
  const turn=requireTurn(stamp);
  if (isAction(kind)) return declare(turn,kind,external);
  if (kind==="battle" && designated()) return battleMenu(turn);
  if (kind==="cast" && designated()) return castMenu(turn);
  throw new LabError("Invalid");
}
function hud() {
  if (!game.settings.get(scope,"externalHUD")) throw new LabError("Blocked");
}
export const apiV1=Object.freeze({
  version:1,preferences,subscribe,quoteTransfer,quoteVirtualShop,
  registerLayoutBlueprint,registerTheme,registerCursorPack,themeTokens,registerImportAdapter,registerArtMap,lookupArt,registerPanel,
  registerBonusType,registerRuleProvider,registerContentPack,getActorSummary,getSpellbookSummary,
  getTokenSummary,searchCatalog,requestItemUse,
  listActions(token:string) {hud();return list(token);},
  previewAction(token:string,kind:string) {
    hud();
    const action=list(token).find(v=>v.kind===kind);
    if (!action) throw new LabError("Invalid");
    return action;
  },
  async requestAction(token:string,kind:string,stamp:string) {hud();await perform(token,kind,stamp,true);},
  queryModifiers(token:string) {
    hud();
    const turn=current(token);
    const list=bonuses(turn.combat,member(turn.combat,turn.combat.combatant!.id));
    return Object.freeze(list.map(({stat,type,value,energy,filter})=>Object.freeze({stat,type,value,energy,filter})));
  },
  portrait(actorId:string) {
    const a=game.actors.get(actorId);
    if (!game.settings.get(scope,"portraitBridge") || !a?.isOwner || !searchable(a)) throw new LabError("Invalid");
    return Object.freeze({img:a.img,prototypeToken:Object.freeze({texture:Object.freeze({src:a.prototypeToken.texture.src})})});
  }
});

export function initIntegrations(onHudChange?:()=>void,onGestures?:()=>void) {
  for (const [key,area,initial] of switches) game.settings.register(scope,key,{
    scope:area,config:true,name:key==="nativeHUD"?"Reborn.Dock.name":`Reborn.Economy.${key}`,default:initial,type:Boolean,
    requiresReload:["externalTrade","crafting","economy","sbc","gmPrep"].includes(key),
    ...(key==="nativeHUD" && {onChange:onHudChange}),
    ...((key==="hudRangeRing" || key==="fantasyCursor") && {onChange:onGestures})
  });
  game.system.api=Object.freeze({v1:apiV1});
  for (const stage of stages) Hooks.on(`pf1-reborn.${stage}`,deliver);
  Hooks.on("renderCreatureSheet",({actor},html)=>{
    if (!actor.isOwner) return;
    const root=html.querySelector<HTMLElement>(".reborn-card");
    if (!root || root.querySelector("[data-action-list]")) return;
    const b=html.ownerDocument.createElement("button");
    b.type="button";b.dataset.actionList="v1";b.textContent=t("actions");
    b.onclick=async()=>{
      try {
        const turn=activeTurn();
        if (!turn || actor!==turn.actor) throw new LabError("StaleTurn");
        const options=list(turn.token.id);
        const data=await foundry.applications.api.DialogV2.input({window:{title:t("actions")},rejectClose:false,
          content:`<div class="reborn-battle"><select name="choice">${options.map(o=>
            `<option value="${o.kind}" ${o.enabled?"":"disabled"}>${foundry.utils.escapeHTML(o.label)}</option>`).join("")}</select></div>`,
          ok:{label:t("confirm")}});
        if (data) await perform(turn.token.id,String(data.choice),turn.stamp);
      } catch (error) {report(error);}
    };
    root.append(b);
  });
}
