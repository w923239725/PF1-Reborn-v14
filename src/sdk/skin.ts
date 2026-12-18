import { scope } from "../lab/authority";
import { cursorDefault, defaultPalette, sheetDensities, sheetShapes, themes } from "../preferences";
import { read } from "../ux/settings";

export const themeTokens = Object.freeze([
  "background", "surface", "control", "text", "muted", "border", "accent", "accent-text", "focus", "success", "danger"
] as const);

type ThemeToken = typeof themeTokens[number];
type Entry = { moduleId: string; id: string; name: string };
type Theme = Entry & { tokens: ReadonlyArray<readonly [ThemeToken, string]> };
type Cursor = Entry & { size: 32 | 64; priority: number; abort: AbortController; image?: string };
type CursorStyle = Cursor | "fantasy" | undefined;
type Choices = Record<string, string>;
type Preference = "theme" | "cursorPack";

const registeredThemes = new Map<string, Theme>();
const registeredCursors = new Map<string, Cursor>();
const paintedThemes = new WeakMap<HTMLElement, Theme>();
const paintedCursors = new WeakMap<HTMLElement, Cursor>();
const paintedSurfaces = new Set<WeakRef<HTMLElement>>();
const references = new WeakMap<HTMLElement, WeakRef<HTMLElement>>();
const moduleIdPattern = /^[a-z0-9][a-z0-9_-]{0,79}$/;
const slugPattern = /^[a-z0-9]+(?:[-_][a-z0-9]+)*$/;
const palette = new Map(Object.entries({
  transparent:"#00000000",black:"#000000",silver:"#c0c0c0",gray:"#808080",white:"#ffffff",maroon:"#800000",
  red:"#ff0000",purple:"#800080",fuchsia:"#ff00ff",green:"#008000",lime:"#00ff00",olive:"#808000",
  yellow:"#ffff00",navy:"#000080",blue:"#0000ff",teal:"#008080",aqua:"#00ffff",orange:"#ffa500",rebeccapurple:"#663399"
}));
const hexColor = /^#(?:[0-9a-f]{3,4}|[0-9a-f]{6}|[0-9a-f]{8})$/i;
const numeric = String.raw`[+-]?(?:\d+(?:\.\d+)?|\.\d+)`;
const alpha = `${numeric}%?`;
const channels = (a: string, b: string) =>
  `(?:${a}\\s*,\\s*${b}\\s*,\\s*${b}(?:\\s*,\\s*${alpha})?|${a}\\s+${b}\\s+${b}(?:\\s*/\\s*${alpha})?)`;
const functionColor = new RegExp(
  `^(?:rgba?\\(\\s*${channels(alpha, alpha)}\\s*\\)|hsla?\\(\\s*${channels(`${numeric}(?:deg|grad|rad|turn)?`, `${numeric}%`)}\\s*\\))$`, "i"
);
const pngLimit = 256 * 1024;
const pngData = /^data:image\/png;base64,([A-Za-z0-9+/]+={0,2})$/;
const pngPath = /^(?:[a-zA-Z0-9_-][a-zA-Z0-9._-]*\/)*[a-zA-Z0-9_-][a-zA-Z0-9._-]*\.png$/i;

function active({moduleId}: Entry) {
  return game.modules?.get(moduleId)?.active === true;
}

function data(manifest: unknown, keys: readonly string[]) {
  if (!manifest || typeof manifest !== "object") throw Error("Expected an appearance manifest");
  const proto = Object.getPrototypeOf(manifest);
  if (proto !== Object.prototype && proto !== null) throw Error("Expected plain appearance data");
  const result: Record<string, unknown> = Object.create(null);
  for (const key of Reflect.ownKeys(manifest)) {
    const d = Object.getOwnPropertyDescriptor(manifest, key);
    if (typeof key !== "string" || !keys.includes(key) || !d?.enumerable || !("value" in d))
      throw Error("Unsupported appearance property");
    result[key] = d.value;
  }
  return result;
}

export function extensionSkinId(value: unknown): value is string {
  if (typeof value !== "string" || value.length > 162 || value.trim() !== value) return false;
  const separator = value.lastIndexOf("--");
  return separator > 0 && value.length - separator <= 82 &&
    moduleIdPattern.test(value.slice(0, separator)) && slugPattern.test(value.slice(separator + 2));
}

function identity({moduleId, id, name}: Record<string, unknown>): Entry {
  if (typeof moduleId !== "string" || !moduleIdPattern.test(moduleId) ||
      !extensionSkinId(id) || id.slice(0, id.lastIndexOf("--")) !== moduleId ||
      typeof name !== "string" || !name.trim() || name.length > 120 || /[<>\x00-\x1f\x7f]/.test(name))
    throw Error("Invalid appearance identity");
  const entry = {moduleId, id, name: name.trim()};
  if (!active(entry)) throw Error("Inactive appearance module");
  return entry;
}

function color(value: unknown) {
  if (typeof value !== "string" || value.length > 100 || /[\x00-\x1f\x7f]/.test(value))
    throw Error("Unsupported theme color");
  const text = value.trim();
  if (!hexColor.test(text) && !palette.has(text.toLowerCase()) &&
      !(functionColor.test(text) && (typeof CSS === "undefined" || CSS.supports("color", text))))
    throw Error("Unsupported theme color");
  return text;
}

export type CustomPalette = Record<keyof typeof defaultPalette, string>;
export const paletteKeys = Object.freeze(Object.keys(defaultPalette) as (keyof CustomPalette)[]);
const rgb = /^#[0-9a-f]{6}$/i;

export function validPalette(value: unknown): value is CustomPalette {
  try {
    const input = data(value, paletteKeys);
    return paletteKeys.every(key => {
      const channel = color(input[key]);
      return input[key] === channel && rgb.test(channel);
    });
  } catch { return false; }
}

const hexChannels=(hex:string)=>[1,3,5].map(i=>parseInt(hex.slice(i,i+2),16));
const clamp=(n:number)=>Math.min(1,Math.max(0,n));

function transparentBackground(color:string) {
  const value=palette.get(color.toLowerCase())??color;
  if (value.startsWith("#")) return value.length===5 && value.endsWith("0") || value.length===9 && value.endsWith("00");
  const opacity=value.slice(value.indexOf("(")+1,-1).trim().split(/[\s,/]+/)[3];
  return opacity!==undefined && parseFloat(opacity)<=0;
}

// The registration whitelist admits hex, named colors and RGB/HSL functions.
// As with six-digit colors, use the foreground channels, not the host backdrop.
function channelsOf(color:string) {
  const value=palette.get(color.toLowerCase())??color;
  if (value.startsWith("#")) return hexChannels(value.length<=5?value.replace(/[\da-f]/gi,"$&$&"):value);
  const parts=value.slice(value.indexOf("(")+1,-1).trim().split(/[\s,/]+/).slice(0,3);
  if (/^rgb/i.test(value)) return parts.map(v=>255*clamp(parseFloat(v)/(v.endsWith("%")?100:255)));
  const [angle,saturation,lightness]=parts;
  const full=/turn$/i.test(angle)?1:/grad$/i.test(angle)?400:/rad$/i.test(angle)?2*Math.PI:360;
  const hue=((parseFloat(angle)%full)/full+1)%1;
  const l=clamp(parseFloat(lightness)/100),a=clamp(parseFloat(saturation)/100)*Math.min(l,1-l);
  return [0,8,4].map(n=>{
    const k=(n+hue*12)%12;
    return 255*(l-a*Math.max(-1,Math.min(k-3,9-k,1)));
  });
}

function luminance(color:string) {
  const [r, g, b] = channelsOf(color).map(channel => {
    const x = channel / 255;
    return x <= .04045 ? x / 12.92 : ((x + .055) / 1.055) ** 2.4;
  });
  return .2126 * r + .7152 * g + .0722 * b;
}

export function mutedColor({text,surface}:CustomPalette) {
  const base=hexChannels(surface);
  return "#"+hexChannels(text).map((v,i)=>Math.round(v*.82+base[i]*.18).toString(16).padStart(2,"0")).join("");
}

export function contrast(a: string, b: string) {
  const x = luminance(a), y = luminance(b);
  return (Math.max(x, y) + .05) / (Math.min(x, y) + .05);
}

export function currentPalette(): CustomPalette {
  const value = setting("customPalette");
  return validPalette(value) ? value : defaultPalette;
}

let cachedCustom: Theme | undefined;
function customTheme(): Theme {
  const palette = currentPalette();
  const key = paletteKeys.map(k => palette[k]).join("");
  if (cachedCustom?.name === key) return cachedCustom;
  const {surface, background, accent} = palette;
  const light = luminance(background) > .179;
  const tokens: Record<ThemeToken, string> = {
    ...palette, control: surface, focus: accent,
    "accent-text": contrast(accent, "#000000") >= 4.5 ? "#000000" : "#ffffff",
    border: "color-mix(in srgb, var(--pf1-theme-text) 55%, var(--pf1-theme-surface))",
    muted: mutedColor(palette),
    success: light ? "#265635" : "#a4e1ad",
    danger: light ? "#8a252a" : "#ffad9f"
  };
  return cachedCustom = {moduleId:scope, id:"custom", name:key, tokens:themeTokens.map(token => [token, tokens[token]] as const)};
}

let refresh: (() => void) | undefined;
let monitor: ReturnType<typeof setInterval> | undefined;
let resolveLayout: (() => string) | undefined;

// The sheet engine owns layout validity and extension availability. Skin-only callers
// (including older dashboards) can still operate before that engine has initialized.
export function bindSheetLayout(resolver: () => string) {
  resolveLayout = resolver;
}

export function refreshStyle() {
  refresh?.();
}

function watch() {
  if (refresh && (registeredThemes.size || registeredCursors.size)) {
    // Foundry normally reloads after module configuration changes; watch in-place deactivation too.
    monitor ??= setInterval(checkSkinModules, 250);
  } else if (monitor !== undefined) {
    clearInterval(monitor);
    monitor = undefined;
  }
}

function changed() {
  watch();
  // Pop-outs and detached cards can outlive the window that received their appearance.
  for (const ref of paintedSurfaces) {
    const el = ref.deref();
    if (!el) {paintedSurfaces.delete(ref);continue;}
    const theme = paintedThemes.get(el), cursor = paintedCursors.get(el);
    if (theme && availableTheme(theme.id) !== theme) applyTheme(el);
    if (cursor && availableCursor(cursor.id) !== cursor) applyCursor(el, currentCursor());
  }
  refresh?.();
}

export function watchSkin(refreshAppearance: () => void) {
  refresh = refreshAppearance;
  watch();
}

export function checkSkinModules() {
  let removed = false;
  for (const [id, entry] of registeredThemes) if (!active(entry)) {
    registeredThemes.delete(id);
    removed = true;
  }
  for (const [id, entry] of registeredCursors) if (!active(entry)) {
    registeredCursors.delete(id);
    entry.abort.abort();
    removed = true;
  }
  if (removed) changed();
}

export function registerTheme(manifest: unknown): () => void {
  const input = data(manifest, ["moduleId", "id", "name", "tokens"]);
  const entry = identity(input);
  const tokens = Object.entries(data(input.tokens, themeTokens)).map(([key, value]) => [key as ThemeToken, color(value)] as const);
  if (!tokens.length || registeredThemes.has(entry.id) || registeredThemes.size >= 128)
    throw Error("Empty, duplicate or excessive theme registration");
  const theme = {...entry, tokens};
  registeredThemes.set(entry.id, theme);
  changed();
  return () => {
    if (registeredThemes.get(entry.id) !== theme) return;
    registeredThemes.delete(entry.id);
    changed();
  };
}

async function loadPng(src: string, signal: AbortSignal) {
  const embedded = pngData.exec(src);
  if (embedded) return Uint8Array.from(atob(embedded[1]), c => c.charCodeAt(0));
  const url = new URL(src, document.baseURI);
  if (url.origin !== location.origin || !/^https?:$/.test(url.protocol) || url.username || url.password)
    throw Error("Cursor is not local");
  const response = await fetch(url.href, {mode: "same-origin", redirect: "error", signal});
  const reader = response.ok && response.body?.getReader();
  if (!reader) throw Error("Cursor could not be read");
  const buffer = new Uint8Array(pngLimit);
  let size = 0;
  try {
    for (;;) {
      const {done, value} = await reader.read();
      if (done) return buffer.subarray(0, size);
      if (size + value.length > pngLimit) throw Error("Cursor is too large");
      buffer.set(value, size);
      size += value.length;
    }
  } finally {
    void reader.cancel().catch(() => undefined);
  }
}

async function verifyPng(src: string, size: Cursor["size"], signal: AbortSignal) {
  const bytes = await loadPng(src, signal);
  const signature = [137, 80, 78, 71, 13, 10, 26, 10, 0, 0, 0, 13, 73, 72, 68, 82];
  if (bytes.length < 45 || bytes.length > pngLimit || !signature.every((byte, i) => bytes[i] === byte))
    throw Error("Invalid PNG cursor");
  const header = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  if (header.getUint32(16) !== size || header.getUint32(20) !== size)
    throw Error("Invalid PNG cursor dimensions");
  signal.throwIfAborted();
  // Use exactly the verified bytes, not a second request to an asset that might have changed.
  let binary = "";
  for (let i = 0; i < bytes.length; i += 8192) binary += String.fromCharCode(...bytes.subarray(i, i + 8192));
  const uri = `data:image/png;base64,${btoa(binary)}`;
  if (typeof createImageBitmap === "function") {
    const image = await createImageBitmap(new Blob([bytes], {type: "image/png"}));
    try {
      if (image.width !== size || image.height !== size) throw Error("Invalid decoded cursor dimensions");
    } finally { image.close(); }
  } else {
    const image = new Image();
    image.src = uri;
    await image.decode();
    if (image.naturalWidth !== size || image.naturalHeight !== size) throw Error("Invalid decoded cursor dimensions");
  }
  return uri;
}

export function registerCursorPack(manifest: unknown): () => void {
  const input = data(manifest, ["moduleId", "id", "name", "src", "size", "priority"]);
  const entry = identity(input);
  const {src, size} = input, priority = input.priority === undefined ? 0 : input.priority;
  if (typeof src !== "string" || (size !== 32 && size !== 64) || typeof priority !== "number" || !Number.isFinite(priority))
    throw Error("Invalid cursor manifest");
  const prefix = `modules/${entry.moduleId}/`;
  if (src.length > 22 + Math.ceil(pngLimit / 3) * 4 || src.trim() !== src ||
      !(src.length <= 512 && src.startsWith(prefix) && pngPath.test(src.slice(prefix.length))) && !pngData.test(src))
    throw Error("Cursor must be a local module PNG or PNG data");
  if (registeredCursors.has(entry.id) || registeredCursors.size >= 128) throw Error("Duplicate or excessive cursor registration");
  const cursor: Cursor = {...entry, size, priority, abort: new AbortController()};
  registeredCursors.set(entry.id, cursor);
  watch();
  const unregister = () => {
    if (registeredCursors.get(entry.id) !== cursor) return;
    registeredCursors.delete(entry.id);
    cursor.abort.abort();
    changed();
  };
  void verifyPng(src, size, cursor.abort.signal).then(image => {
    if (registeredCursors.get(entry.id) !== cursor) return;
    if (!active(cursor)) { unregister(); return; }
    cursor.image = image;
    changed();
  }, () => {
    if (registeredCursors.get(entry.id) !== cursor) return;
    unregister();
    if (active(cursor) && typeof ui !== "undefined") ui.notifications?.warn(/^(cn|zh)([-_]|$)/i.test(game.i18n.lang) ?
      `PF1 Reborn：无法加载光标包 ${entry.id}。请检查 PNG 格式和尺寸。` :
      `PF1 Reborn: Could not load cursor pack ${entry.id}. Check the PNG format and dimensions.`);
  });
  return unregister;
}

function setting(key: Preference | "fantasyCursor" | "sheetShape" | "sheetDensity" | "sheetLayout" | "customPalette") {
  try { return read(key); }
  catch {return undefined;}
}

function availableTheme(id: string) {
  if (id === "custom") return customTheme();
  const theme = registeredThemes.get(id);
  return theme && active(theme) ? theme : undefined;
}

function availableCursor(id: string) {
  const cursor = registeredCursors.get(id);
  return cursor?.image && active(cursor) ? cursor : undefined;
}

export function validTheme(value: string) {
  return value === "legacy" || themes.some(theme => theme === value) || !!availableTheme(value);
}

export function currentTheme() {
  const value = setting("theme");
  if (value === "legacy" && resolveLayout) return "parchment";
  if (typeof value === "string" && validTheme(value)) return value;
  // Preserve the SDK's documented fallback without changing an unavailable module ID.
  return extensionSkinId(value) ? "fantasy" : themes[0];
}

export function currentShape() {
  const value = setting("sheetShape");
  return sheetShapes.find(option => option === value) ?? sheetShapes[0];
}

export function currentDensity() {
  const value = setting("sheetDensity");
  return sheetDensities.find(option => option === value) ?? sheetDensities[0];
}

function layoutId() {
  const id = resolveLayout ? resolveLayout() : setting("sheetLayout");
  return typeof id === "string" && id ? id : "classic-pf1";
}

export function currentCursorPreference() {
  const value = setting("cursorPack");
  return typeof value === "string" && (value === "off" || !!availableCursor(value)) ? value : cursorDefault;
}

export function currentCursor(theme = currentTheme()): CursorStyle {
  const selected = currentCursorPreference();
  if (selected === "off") return;
  if (selected !== cursorDefault) return availableCursor(selected);
  let best: Cursor | undefined;
  for (const entry of registeredCursors.values()) if (entry.image && active(entry) &&
      (!best || entry.priority > best.priority || (entry.priority === best.priority && entry.id < best.id))) best = entry;
  return best ?? (theme === "fantasy" && setting("fantasyCursor") === true ? "fantasy" : undefined);
}

const builtinThemeChoices = Object.fromEntries(themes.map(key => [key, `Reborn.Dock.${key}`]));
const builtinCursorChoices = {auto: "Reborn.Dock.cursorAuto", off: "Reborn.Dock.cursorOff"};
const lastSelectValue = new WeakMap<HTMLSelectElement, string>();

export function appearanceChoices(key: Preference): Choices {
  const choices: Choices = {...(key === "theme" ? builtinThemeChoices : builtinCursorChoices)};
  const options = key === "theme" ? registeredThemes : registeredCursors;
  for (const id of [...options.keys()].sort()) {
    const option = key === "theme" ? availableTheme(id) : availableCursor(id);
    if (option) choices[id] = option.name;
  }
  return choices;
}

export function populateAppearanceSelect(select: HTMLSelectElement, key: Preference, preserve = false) {
  const options = Object.entries(appearanceChoices(key)).map(([id, name]) =>
    [id, extensionSkinId(id) ? name : game.i18n.localize(name)] as const);
  const previous = select.value;
  const effective = key === "theme" ? currentTheme() : currentCursorPreference();
  const unsaved = preserve && lastSelectValue.has(select) && lastSelectValue.get(select) !== previous;
  if (select.children.length !== options.length || options.some(([id, text], idx) => {
    const option = select.children[idx] as HTMLOptionElement | undefined;
    return option?.value !== id || option.textContent !== text;
  })) select.replaceChildren(...options.map(([id, text]) => {
    const option = select.ownerDocument.createElement("option");
    option.value = id;
    option.textContent = text;
    return option;
  }));
  select.value = unsaved && options.some(([id]) => id === previous) ? previous : effective;
  lastSelectValue.set(select, effective);
}

function track(el: HTMLElement) {
  const ref = references.get(el);
  if (paintedThemes.has(el) || paintedCursors.has(el)) {
    if (ref) return;
    const next = new WeakRef(el);
    paintedSurfaces.add(next);
    references.set(el, next);
  } else if (ref) {
    paintedSurfaces.delete(ref);
    references.delete(el);
  }
}

export function applyTheme(el: HTMLElement, value = currentTheme()) {
  const next = availableTheme(value);
  if (next && (paintedThemes.get(el) !== next || el.dataset.pf1CustomTheme === undefined)) {
    for (const token of themeTokens) el.style.removeProperty(`--pf1-theme-${token}`);
    for (const [token, color] of next.tokens) el.style.setProperty(`--pf1-theme-${token}`, color);
    el.dataset.pf1CustomTheme = "";
    paintedThemes.set(el, next);
    track(el);
  } else if (!next && (el.dataset.pf1CustomTheme !== undefined || paintedThemes.has(el))) {
    for (const token of themeTokens) el.style.removeProperty(`--pf1-theme-${token}`);
    delete el.dataset.pf1CustomTheme;
    paintedThemes.delete(el);
    track(el);
  }
  const id = value === "legacy" && resolveLayout ? "parchment" : value;
  const background = next?.tokens.find(([token]) => token === "background")?.[1];
  const effective = next || validTheme(id) ? id : themes[0];
  const light = background && !transparentBackground(background) ? luminance(background) > .179 :
    effective === "parchment" || effective === "legacy";
  el.dataset.pf1Theme = effective;
  el.dataset.pf1ColorMode = light ? "light" : "dark";
  el.dataset.pf1Shape = currentShape();
  el.dataset.pf1Density = currentDensity();
  // A mounted sheet can use a document-specific blueprint (loot, lite NPC).
  // Its renderer updates the effective ID when the blueprint itself changes.
  if (!el.dataset.sheetMode || !el.dataset.pf1Layout) el.dataset.pf1Layout = layoutId();
}

export function applyCursor(el: HTMLElement, cursor: CursorStyle) {
  if (cursor === "fantasy") el.dataset.pf1FantasyCursor = "";
  else delete el.dataset.pf1FantasyCursor;
  const pack = typeof cursor === "object" ? cursor : undefined;
  if (pack?.image) {
    if (paintedCursors.get(el) !== pack || el.dataset.pf1CursorPack !== pack.id) {
      el.style.setProperty("--pf1-cursor-image", `url("${pack.image}")`);
      el.dataset.pf1CursorPack = pack.id;
      paintedCursors.set(el, pack);
      track(el);
    }
  } else if (el.dataset.pf1CursorPack !== undefined || paintedCursors.has(el)) {
    el.style.removeProperty("--pf1-cursor-image");
    delete el.dataset.pf1CursorPack;
    paintedCursors.delete(el);
    track(el);
  }
}

export function applyAppearance(el: HTMLElement) {
  const theme = currentTheme();
  applyTheme(el, theme);
  applyCursor(el, currentCursor(theme));
}
