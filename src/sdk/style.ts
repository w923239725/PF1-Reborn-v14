import { report, scope } from "../lab/authority";
import { defaultPalette, sheetDensities, sheetShapes } from "../preferences";
import { currentLayoutId, layoutChoices, onLayoutChange, openCustomization } from "../sheet/layout";
import { read, settings, write } from "../ux/settings";
import { appearanceChoices, applyAppearance, bindSheetLayout, contrast, currentDensity, currentPalette,
  currentShape, mutedColor, paletteKeys, populateAppearanceSelect, refreshStyle, validPalette, type CustomPalette } from "./skin";

const text = (key: string) => game.i18n.localize(`Reborn.Style.${key}`);
const choices = (keys: readonly string[]) => Object.fromEntries(keys.map(key => [key, `Reborn.Style.${key}`]));
const shapes = choices(sheetShapes), densities = choices(sheetDensities);
const migrationKey = "sheetStyleMigrated";
type PaletteSettings = {
  register(namespace: string, key: "customPalette", config: {
    scope: "client"; config: false; type: ObjectConstructor; default: CustomPalette; onChange: () => void;
  }): void;
  set(namespace: string, key: "customPalette", palette: CustomPalette): Promise<unknown>;
};
const paletteSettings = () => game.settings as unknown as PaletteSettings;

export async function savePalette(value: unknown) {
  if (!validPalette(value)) throw Error(text("invalid"));
  await paletteSettings().set(scope, "customPalette", {...value});
}

// get() returns defaults as if they were saved. Only the underlying client store
// can distinguish an old, explicitly selected fantasy skin from a fresh install.
function stored(key: string) {
  const fullKey = `${scope}.${key}`;
  type Store = {
    getItem?(key: string): string | null;
    getSetting?(key: string): unknown;
    has?(key: string): boolean;
    get?(key: string): unknown;
  };
  const storage = game.settings.storage as unknown as {get(scope: "client"): Store | undefined} | undefined;
  const store = storage?.get("client") ?? globalThis.localStorage;
  if (store?.getItem) return store.getItem(fullKey) != null;
  if (store?.has) return store.has(fullKey);
  if (store?.getSetting) return store.getSetting(fullKey) != null;
  return store?.get?.(fullKey) != null;
}

export async function migrateStyle() {
  if (read(migrationKey) === true) return;
  const theme = read("theme");
  // A preset or a previous client may already have written independent choices.
  const axes = ["sheetLayout", "sheetShape", "sheetDensity", "customPalette"];
  if (theme === "fantasy" && stored("theme") && !axes.some(stored)) {
    const changes = [
      ["sheetLayout", "classic-pf1", "modern-dashboard"],
      ["sheetShape", "classic", "chamfered"],
      ["sheetDensity", "compact", "comfortable"]
    ] as const;
    for (const [key, initial, target] of changes) {
      if (read("theme") !== theme || stored(key) || read(key) !== initial) continue;
      await write(key, target);
    }
  }
  // The other three legacy values are the new defaults. Do not materialize
  // defaults over any newer layout, shape or density, including extension IDs.
  if (theme === "legacy") await write("theme", "parchment");
  await write(migrationKey, true);
}

export function initStyle() {
  bindSheetLayout(currentLayoutId);
  onLayoutChange(refreshStyle);
  game.settings.register(scope, "sheetShape", {name:"Reborn.Style.sheetShape", type:String, scope:"client",
    config:true, choices:shapes, default:sheetShapes[0], onChange:refreshStyle});
  game.settings.register(scope, "sheetDensity", {name:"Reborn.Style.sheetDensity", type:String, scope:"client",
    config:true, choices:densities, default:sheetDensities[0], onChange:refreshStyle});
  paletteSettings().register(scope, "customPalette", {scope:"client", type:Object, config:false,
    default:{...defaultPalette}, onChange:refreshStyle});
  settings().register(scope, migrationKey, {name:"PF1 Reborn · Style migration", type:Boolean,
    scope:"client", config:false, default:false});
  Hooks.on("setup", () => migrateStyle().catch(report));
}

function ratios(panel: HTMLElement, palette: CustomPalette) {
  const status = panel.querySelector<HTMLOutputElement>("output")!;
  const colors={...palette,muted:mutedColor(palette)};
  const rows = (["text", "accent","muted"] as const).flatMap(fg =>
    (["background", "surface"] as const).map(bg => ({
      name:`${text(fg)} / ${text(bg)}`, ratio:contrast(colors[fg], colors[bg])
    })));
  const low = rows.some(row => row.ratio < 4.5);
  status.dataset.low = String(low);
  status.textContent = rows.map(({name, ratio}) => `${name} ${ratio.toFixed(2)}:1`).join("\n") +
    `\nWCAG AA · ${text(low ? "warning" : "pass")}`;
}

const axes = ["sheetLayout", "theme", "sheetShape", "sheetDensity"] as const;
type Axis = typeof axes[number];
const options = (key: Axis) => key === "sheetLayout" ? layoutChoices() : key === "theme" ? appearanceChoices("theme") :
  key === "sheetShape" ? shapes : densities;

export function syncStylePanel(panel: HTMLElement) {
  for (const key of axes) {
    const select = panel.querySelector<HTMLSelectElement>(`select[name="${key}"]`);
    if (!select) return;
    if (key === "theme") {
      populateAppearanceSelect(select, "theme");
      panel.querySelector("fieldset")!.hidden = select.value !== "custom";
      continue;
    }
    const entries = Object.entries(options(key)).map(([id, label]) => {
      const option = panel.ownerDocument.createElement("option");
      option.textContent = key === "sheetLayout" ? label : game.i18n.localize(label);
      option.value = id;
      return option;
    });
    select.replaceChildren(...entries);
    select.value = key === "sheetLayout" ? currentLayoutId() : key === "sheetShape" ? currentShape() : currentDensity();
  }
  const palette = currentPalette();
  for (const key of paletteKeys) panel.querySelector<HTMLInputElement>(`input[name="${key}"]`)!.value = palette[key];
  ratios(panel, palette);
}

export async function openStyle(): Promise<void> {
  const esc = (key: string) => foundry.utils.escapeHTML(text(key));
  const dialog = new foundry.applications.api.DialogV2({
    window:{title:text("title"), resizable:true}, position:{width:440}, modal:false,
    content:`<section class="reborn-style" data-style-panel data-pf1-theme>
      ${axes.map(key => `<label>${esc(key)}<select name="${key}"></select></label>`).join("")}
      <fieldset hidden><legend>${esc("custom")}</legend>
        ${paletteKeys.map(key => `<label>${esc(key)}<input type="color" name="${key}"></label>`).join("")}
        <output aria-live="polite"></output>
        <button type="button" data-palette-reset>${esc("reset")}</button>
      </fieldset>
      <button type="button" data-style-customize>${esc("widgets")}</button></section>`,
    buttons:[{type:"button", action:"close", label:text("close")}]
  });
  await dialog.render({force:true});
  const panel = dialog.element.querySelector<HTMLElement>("[data-style-panel]")!;
  applyAppearance(panel);
  syncStylePanel(panel);
  const save = async (control: HTMLSelectElement | HTMLFieldSetElement, update: () => Promise<unknown>) => {
    if (control.disabled) return;
    control.disabled = true;
    try { await update(); }
    catch (error) { report(error); }
    finally {
      control.disabled = false;
      if (panel.isConnected) syncStylePanel(panel);
    }
  };
  for (const key of axes) {
    const select = panel.querySelector<HTMLSelectElement>(`select[name="${key}"]`)!;
    select.addEventListener("change", () => {
      const value = select.value;
      if (!Object.hasOwn(options(key), value)) return syncStylePanel(panel);
      void save(select, () => write(key, value));
    });
  }
  const fields = panel.querySelector("fieldset")!;
  const edited = () => Object.fromEntries(paletteKeys.map(key =>
    [key, fields.querySelector<HTMLInputElement>(`input[name="${key}"]`)!.value]));
  fields.addEventListener("input", () => {
    const palette = edited();
    if (validPalette(palette)) ratios(panel, palette);
  });
  fields.addEventListener("change", () => void save(fields, () => savePalette(edited())));
  fields.querySelector("[data-palette-reset]")!.addEventListener("click", () => void save(fields, () => savePalette(defaultPalette)));
  panel.querySelector("[data-style-customize]")!.addEventListener("click", () => void openCustomization().catch(report));
}
