import type { MediaCategory as Category } from "./visual";
import {browseKey, configuredDirectories, configuredDirectory, defaultDirectory, legacyMediaRoot} from "./directories";
import {browsePicker, canBrowse, canCreate, closestDirectory, discoverBuckets, field, nativePicker,
  type Directory, type FileType, type Picker, type PickerOptions} from "./directories-native";

const tokenPlaceholder = "icons/svg/mystery-man.svg";
const itemPlaceholder = "icons/svg/item-bag.svg";

type NativeField = HTMLElement & {
  button?: HTMLButtonElement;
  value: string;
  type: FileType;
  noupload: boolean;
  picker?: Picker;
};
type ArtworkSource = {
  _source: object;
  constructor: {getDefaultArtwork?(source: object): {img?: string; texture?: {src?: string}}};
};
type ArtDocument = ArtworkSource & {
  img: string | null;
  update(changes: {img: string}, options: {render: false}): Promise<ArtDocument | undefined>;
};
type ArtSheet = {isEditable: boolean; document: ArtDocument};
type NativeSheet = {constructor: object; isEditable?: boolean; actor?: ArtworkSource};

const coreFields = {
  PrototypeTokenConfig: ["tokens", ["texture.src", "ring.subject.texture"]],
  TokenConfig: ["tokens", ["texture.src", "ring.subject.texture"]],
  SceneConfig: ["scenes", ["background.src", "fog.overlay"]],
  LevelConfig: ["scenes", ["background.src", "foreground.src", "fog.src"]],
  JournalEntryPageImageSheet: ["journals", ["src"]],
  JournalEntryPageVideoSheet: ["journals", ["src"]],
  PlaylistSoundConfig: ["audio", ["path"]],
  AmbientSoundConfig: ["audio", ["path"]]
} as const satisfies Record<string, readonly [Category, readonly string[]]>;
type CoreSheet = keyof typeof coreFields;
type JournalSheet = Extract<CoreSheet, `Journal${string}`>;
declare const Hooks: {
  on(event: `render${CoreSheet}`, callback: (app: NativeSheet, html: HTMLElement) => void): void;
  on(event: `render${"CreatureSheet" | "GearSheet" | "SpellSheet"}`, callback: (app: ArtSheet, html: HTMLElement) => void): void;
};
type HostApplications = {
  sheets: Partial<Record<Exclude<CoreSheet, JournalSheet>, object>> & {
    journal?: Partial<Record<JournalSheet, object>>;
  };
};

const applications = () => foundry.applications as typeof foundry.applications & HostApplications;
const text = (zh: string, en: string) => /^(cn|zh)(-|$)/i.test(game.i18n.lang) ? zh : en;
const artwork = (doc?: ArtworkSource) => doc?.constructor.getDefaultArtwork?.(doc._source);
const normalized = (path: string) => path.trim().replace(/^\.?\//, "");
const needsDefault = (current: string, ...placeholders: (string | undefined)[]) => {
  const value = normalized(current);
  return !current.trim() || placeholders.some(path => path && normalized(path) === value);
};

export function initMediaPicker() {
  const bound = new WeakSet<HTMLButtonElement>();
  const opening = new WeakSet<HTMLButtonElement>();

  async function open(button: HTMLButtonElement, category: Category, options: PickerOptions, useDefault: boolean,
    setPicker?: (picker: Picker) => void) {
    const active = () => button.isConnected && !button.disabled && canBrowse();
    if (!active() || opening.has(button)) return;
    opening.add(button);
    try {
      const Picker = nativePicker();
      if (!Picker) throw new Error("FilePicker unavailable.");
      let target: Directory = {source: "data", path: ""};
      if (useDefault) {
        const id = browseKey(category);
        if (field(field(configuredDirectories(),id),"source")==="s3") await discoverBuckets();
        if (!active()) return;
        const config = configuredDirectories();
        const legacy: Directory = {source: "data", path: `${legacyMediaRoot}/${category}`};
        const preferred = config === undefined ? legacy : configuredDirectory(config, id);
        if (!preferred) throw new Error("Configured directory unavailable.");
        target = await closestDirectory(Picker, preferred, () => active() && options.allowUpload && canCreate());
        if (config !== undefined && preferred.source === "data" && preferred.path === defaultDirectory(id).path &&
          target.path !== preferred.path) {
          const existing = await closestDirectory(Picker, legacy, () => false);
          if (existing.path === legacy.path || (!target.path && existing.path)) target = existing;
        }
      }
      if (!active()) return;
      const picker = new Picker({...options, current: useDefault ? "/" : options.current});
      setPicker?.(picker);
      try {
        if (useDefault) await browsePicker(picker, target);
        else await picker.browse(undefined, {render: false});
      } catch (error) {
        if (!useDefault || target.source === "s3" || !target.path) throw error;
        if (!active()) return;
        await browsePicker(picker, {source: "data", path: ""});
      }
      if (!active()) return;
      const window = button.ownerDocument.defaultView as (Window & {id?: string}) | null;
      await picker.render({force: true, window: {windowId: window?.id}});
    } catch {
      ui.notifications.warn(text("无法打开文件选择器。", "Could not open the file picker."));
    } finally { opening.delete(button); }
  }

  function bindArt(sheet: ArtSheet, html: HTMLElement, category: "actors" | "items") {
    const art = html.querySelector<HTMLElement>(`[data-reborn-media="${category}"]`);
    const button = art?.querySelector<HTMLButtonElement>("button[data-reborn-media-browse]");
    const img = art?.querySelector<HTMLImageElement>("img");
    if (!button || !img) return;
    button.hidden = !sheet.isEditable || !canBrowse();
    const label = category === "actors" ? text("选择角色立绘", "Choose actor portrait") : text("选择物品图标", "Choose item icon");
    button.setAttribute("aria-label", label);
    button.title = label;
    if (bound.has(button)) return;
    bound.add(button);
    const doc = sheet.document;
    button.addEventListener("click", () => {
      if (button.disabled || !sheet.isEditable || !canBrowse()) return;
      const current = doc.img ?? "";
      const placeholder = category === "actors" ? tokenPlaceholder : itemPlaceholder;
      void open(button, category, {current, type: "image", allowUpload: true, callback: async path => {
        if (!path || path === doc.img || !button.isConnected || !sheet.isEditable || !canBrowse()) return;
        try {
          // Update only the image without resetting unrelated unsaved fields on the current sheet.
          const updated = await doc.update({img: path}, {render: false});
          if (!updated) throw new Error("Image update rejected");
          if (updated.img) img.src = updated.img;
        } catch { ui.notifications.warn(text("无法保存图片。", "Could not save the image.")); }
      }}, needsDefault(current, placeholder, artwork(doc)?.img));
    });
  }

  function bindCore(sheet: NativeSheet, html: HTMLElement, name: CoreSheet) {
    const host = applications().sheets;
    const constructor = name === "JournalEntryPageImageSheet" || name === "JournalEntryPageVideoSheet"
      ? host.journal?.[name] : host[name];
    if (sheet.constructor !== constructor) return; // Don't change module subclasses via inherited render hooks.
    const [category, names] = coreFields[name];
    for (const fieldName of names) {
      for (const field of html.querySelectorAll<NativeField>(`file-picker[name="${fieldName}"]`)) {
        const button = field.button;
        if (!button || bound.has(button)) continue;
        bound.add(button);
        // The native custom element owns its click callback; intercept only its allowlisted default cases.
        button.addEventListener("click", event => {
          if (button.disabled || sheet.isEditable === false || !canBrowse()) return;
          const current = field.value;
          const tokenArt = category === "tokens" && fieldName === "texture.src";
          if (!needsDefault(current, tokenArt ? tokenPlaceholder : undefined,
            tokenArt ? artwork(sheet.actor)?.texture?.src : undefined)) return;
          event.preventDefault();
          event.stopImmediatePropagation();
          void open(button, category, {current, type: field.type, allowUpload: !field.noupload, callback: path => {
            if (path && field.isConnected && !button.disabled && sheet.isEditable !== false && canBrowse()) {
              field.value = path; // The native setter emits input/change for validation and previews.
            }
          }}, true, picker => { field.picker = picker; });
        }, {capture: true});
      }
    }
  }

  Hooks.on("renderCreatureSheet", (sheet, html) => bindArt(sheet, html, "actors"));
  Hooks.on("renderGearSheet", (sheet, html) => bindArt(sheet, html, "items"));
  Hooks.on("renderSpellSheet", (sheet, html) => bindArt(sheet, html, "items"));
  for (const name of Object.keys(coreFields) as CoreSheet[]) {
    Hooks.on(`render${name}`, (sheet, html) => bindCore(sheet, html, name));
  }
}
