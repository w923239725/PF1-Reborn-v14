import { scope } from "../lab/authority";
import { authorize } from "./store";
import { chat, sceneChange } from "./record";
import { registerChronicleSettings } from "./service";
import { openChronicle } from "./panel";

export function initChronicle() {
  registerChronicleSettings();
  Hooks.on("createChatMessage",chat);
  Hooks.on("updateScene",sceneChange);
  Hooks.on("renderJournalDirectory",(_,html)=>{
    const existing=html.querySelector("[data-open-chronicle]");
    try {authorize();} catch {existing?.remove();return;}
    if (existing) return;
    const button=html.ownerDocument.createElement("button");
    button.dataset.openChronicle="";
    button.type="button";
    button.textContent=game.i18n.localize("Reborn.Economy.chronicle");
    button.addEventListener("click",()=>void openChronicle().catch(()=>{
      ui.notifications.error(game.i18n.localize("Reborn.Lab.Unavailable"));
    }));
    (html.querySelector(".directory-header")??html).append(button);
  });
  const refresh=()=>{
    if (game.ready) ui.journal?.render();
  };
  for (const event of ["createSetting","updateSetting","deleteSetting"] as const)
    Hooks.on(event,s=>{if (s.key===`${scope}.labGM`) refresh();});
  Hooks.on("updateUser",refresh);
}
