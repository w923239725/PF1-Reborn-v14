import { applyAppearance } from "../sdk/skin";
import { esc, tr } from "../spells/display";

/** Paint only the dialog that owns this tool, never a surrounding sheet or the Foundry HUD. */
export function paintPanel(root: HTMLElement) {
  applyAppearance(root);
  const frame = root.closest?.<HTMLElement>("dialog.application, .application.dialog");
  if (!frame) return;
  frame.dataset.pf1PanelWindow = "";
  frame.dataset.pf1ToolWindow = "";
  applyAppearance(frame);
}

type FormPanel = "economy" | "craft" | "market" | "quarter-form" | "strict-time";

/** Keep the native DialogV2 form, including checkbox/number conversion and validity checks. */
export function panelForm(panel: FormPanel) {
  function view(title: string, html: string, onRender?: (element: HTMLElement) => void) {
    return {
      window: { title, resizable: true },
      position: { width: Math.min(580, Math.floor((globalThis.innerWidth || 580) * .94)) },
      content: `<section data-pf1-panel="${panel}" data-pf1-form><h2>${esc(title)}</h2>${html}</section>`,
      rejectClose: false as const,
      render: (_: Event, dialog: { element: HTMLElement }) => {
        const root = dialog.element.querySelector<HTMLElement>("[data-pf1-panel]");
        if (root) paintPanel(root);
        onRender?.(dialog.element);
      }
    };
  }
  return {
    input: (title: string, html: string, label = tr("next"), render?: (element: HTMLElement) => void) =>
      foundry.applications.api.DialogV2.input({ ...view(title, html, render), ok: { label } }),
    confirm: (title: string, detail: string) =>
      foundry.applications.api.DialogV2.confirm(view(title, `<p>${esc(detail)}</p>`))
  };
}

type Page = { key: string; label: string; content: HTMLElement };

/** Switch visibility in place: pending edits, event bindings and disabled fieldsets survive. */
export function panelPages(root: HTMLElement, title: string, pages: readonly Page[], initial?: string) {
  const nav = root.ownerDocument.createElement("nav");
  nav.dataset.pf1Pages = "";
  nav.setAttribute("aria-label", title);
  const show = (selected: Page) => {
    root.dataset.pf1Page = selected.key;
    pages.forEach((page, i) => {
      page.content.hidden = page !== selected;
      buttons[i].setAttribute("aria-pressed", String(page === selected));
    });
  };
  const buttons = pages.map(page => {
    const button = root.ownerDocument.createElement("button");
    button.type = "button";
    button.dataset.pf1PageKey = page.key;
    button.textContent = page.label;
    button.addEventListener("click", () => show(page));
    nav.append(button);
    return button;
  });
  show(pages.find(page => page.key === initial) ?? pages[0]);
  root.append(nav, ...pages.map(page => page.content));
}
