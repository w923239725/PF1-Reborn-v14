import { cn, designated } from "../character/actor";
import { button } from "../spells/display";
import { openGuard } from "./guard-panel";
import { openTargets } from "./target-panel";

function control(root:HTMLElement,key:string,label:string,run:()=>Promise<void>) {
  root.querySelector(`[data-reborn="${key}"]`)?.remove();
  if (!game.ready || !designated() || !game.socket.connected || game.user.role!==CONST.USER_ROLES.GAMEMASTER) return;
  button(root,key,run);
  root.lastElementChild!.textContent=label;
}
export function initDefense() {
  Hooks.on("renderCreatureSheet",({actor},html)=>{
    const root=html.querySelector<HTMLElement>(".reborn-card");
    if (!root || root.hasAttribute("data-reborn-restricted") || actor.system.venue!=="none" || actor.isToken && actor.hasPlayerOwner) return;
    control(root.querySelector<HTMLElement>("[data-dashboard-overview],.reborn-compact-toolbar")??root,
      "guard",cn()?"复合防御":"Defenses",()=>openGuard(actor));
  });
  Hooks.on("renderCombatTracker",(_,html)=>{
    if (game.combat?.started) control(html.querySelector<HTMLElement>(".reborn-turn")??html,
      "targets",cn()?"目标与镜影":"Marks & images",openTargets);
  });
}
