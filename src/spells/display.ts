import { report } from "../lab/authority";
import { catalogById } from "../content/catalog";
import { localizeEntry } from "../content/locale";
import { LabError } from "../lab/settlement";
import type { SpellDefinition } from "./schema";

export const tr = (key: string) => game.i18n.localize(`Reborn.Magic.${key}`);
export const esc = (s: string) => foundry.utils.escapeHTML(s);
export function text(s: SpellDefinition, cn?:boolean) {
  const entry=catalogById.get(s.id);
  const t=entry && localizeEntry(entry,cn===undefined?undefined:cn?"cn":"en");
  const chinese=cn??(typeof game!=="undefined" && game.i18n?.lang==="cn");
  return {
    name:t?.displayName??t?.name??(chinese?s.cn:s.name),
    summary:t?.description??(chinese?s.rule.zh:s.rule.en),
    bindings: s.bindings.map(b => `${tr(b.book)} ${b.level}${b.rank ? ` (#${b.rank})` : ""}`).join(" · ")
  };
}

export function input(title: string, content: string, label = tr("next"),render?:(root:HTMLElement)=>void) {
  return foundry.applications.api.DialogV2.input({
    window: {title}, content: `<div class="reborn-battle">${content}</div>`, rejectClose: false, ok: {label},
    ...(render && {render:(_event:Event,dialog:{element:HTMLElement})=>render(dialog.element)})
  });
}

export function confirm(title: string, detail: string) {
  return foundry.applications.api.DialogV2.confirm({
    window: { title }, content: `<div class="reborn-route">${esc(detail)}</div>`, rejectClose: false
  });
}

export function button(parent: HTMLElement, key: string, run: () => Promise<unknown>, singleClick=false) {
  const b = parent.ownerDocument.createElement("button");
  b.type = "button";
  b.dataset.reborn = key;
  b.textContent = tr(key);
  b.addEventListener("click", async event => {
    if (b.disabled || singleClick && event?.detail>1) return;
    b.disabled = true;
    try { await run(); }
    catch (error) {
      if (error instanceof LabError) return report(error);
      console.error("PF1 Reborn", error);
      ui.notifications.error(tr("invalid"));
    } finally { b.disabled = false; }
  });
  parent.append(b);
}
