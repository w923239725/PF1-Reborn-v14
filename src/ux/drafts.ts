import { report, scope } from "../lab/authority";
import { changedFields } from "./policy";
import { fullGM, say } from "./settings";

type Source = {
  id: string; type: string; isOwner: boolean; toObject(): object; system: object;
};
type Sheet = {
  isEditable?: boolean; isVisible?: boolean;
  close(...args: unknown[]): Promise<unknown>;
  render(...args: unknown[]): Promise<unknown>;
  _processSubmitData?(...args: unknown[]): Promise<unknown>;
};
type Control = HTMLInputElement | HTMLSelectElement | HTMLTextAreaElement;
const values = (controls: ReadonlyMap<string, Control>) =>
  new Map([...controls].map(([key, el]) => [key, controlValue(el)]));
const controlValue = (el: Control) => JSON.stringify(el.type === "checkbox" || el.type === "radio"
  ? (el as HTMLInputElement).checked : el.tagName === "SELECT" && (el as HTMLSelectElement).multiple
    ? [...(el as HTMLSelectElement).selectedOptions].map(option => option.value) : el.value);
const controlsOf = (root: HTMLElement, core = false) => {
  const out = new Map<string, Control>();
  for (const el of root.querySelectorAll<Control>(core
    ? "input[data-core-field], select[data-core-field], textarea[data-core-field]" : "input[name], select[name], textarea[name]")) {
    if (el.matches(":disabled, [readonly]") || ["button", "reset", "submit", "file", "hidden"].includes(el.type)) continue;
    if (!core && !["name", "img"].includes(el.name) && !el.name.startsWith("system.")) continue;
    const key = core ? el.dataset.coreField! : el.type === "radio" ? `${el.name}\0${el.value}` : el.name;
    if (key) out.set(key, el);
  }
  return out;
};
const dataValues = (doc: Source, keys: Iterable<string>) => {
  const source = doc.toObject();
  return new Map([...keys].map(key => [key, JSON.stringify(key.split("\0", 1)[0].split(".").reduce<unknown>(
    (value, part) => value && typeof value === "object" && Object.hasOwn(value, part)
      ? (value as Record<string, unknown>)[part] : undefined, source)) ?? ""]));
};
const authorized = (sheet: Sheet, doc: Source) => sheet.isEditable !== false && sheet.isVisible !== false &&
  doc.isOwner && !(doc.type === "gear" && "identified" in doc.system && doc.system.identified === false);
const discard = () => foundry.applications.api.DialogV2.confirm({
  window: {title: say("有未保存的修改", "Unsaved changes")}, rejectClose: false,
  content: `<p>${say("关闭将丢弃这张表单上的未保存修改。要继续吗？",
    "Closing will discard the unsaved changes on this form. Continue?")}</p>`
});

function notice(root: HTMLElement, reload: () => void) {
  if (root.querySelector(".reborn-ux-conflict")) return;
  const bar = root.ownerDocument.createElement("div");
  bar.className = "reborn-ux-conflict";
  const text = root.ownerDocument.createElement("span");
  text.setAttribute("role", "alert");
  text.textContent = say("表单打开后已收到更新。草稿仍在；请先复制需要的内容，再重新载入。",
    "This form was updated elsewhere. Your draft is still here; copy what you need, then reload.");
  const button = root.ownerDocument.createElement("button");
  button.type = "button";
  button.textContent = say("放弃草稿并重载", "Discard draft and reload");
  button.addEventListener("click", reload);
  bar.append(text, button);
  root.prepend(bar);
}

type Draft = {dirty: () => boolean; dispose?: () => void};
const current = new WeakMap<Sheet, Draft>();
const storyDrafts=new WeakMap<object,()=>boolean>();
const guarded=new WeakSet<object>();

export function guardStoryDrafts(sheet:foundry.applications.sheets.ActorSheetV2,dirty:()=>boolean) {
  const app=sheet as typeof sheet & Sheet;
  storyDrafts.set(app,dirty);
  guardClose(app,()=>authorized(app,app.actor));
}

function guardClose(sheet: Sheet, mayPrompt: () => boolean) {
  if (guarded.has(sheet)) return;
  guarded.add(sheet);
  const close = sheet.close;
  let asking = false;
  sheet.close = async (...args) => {
    const draft = current.get(sheet);
    if (mayPrompt() && (draft?.dirty() || storyDrafts.get(sheet)?.())) {
      if (asking) return sheet;
      asking = true;
      try { if (await discard() !== true) return sheet; }
      finally { asking = false; }
    }
    const result = await close.apply(sheet, args);
    storyDrafts.delete(sheet);
    draft?.dispose?.();
    if (current.get(sheet) === draft) current.delete(sheet);
    return result;
  };
}

type NativeDraft = Draft & {
  root: HTMLElement; source: Map<string, string>; baseline: Map<string, string>; live: () => Map<string, string>;
};
const native = new WeakMap<Sheet, NativeDraft>();
const nativeBound = new WeakSet<Sheet>();

export function bindNPCDraft(sheet:foundry.applications.sheets.ActorSheetV2,card:HTMLElement) {
  bindNative(sheet as unknown as Sheet,sheet.actor,card);
}

export function syncNPCDraft(sheet:foundry.applications.sheets.ActorSheetV2,keys:readonly ("value"|"temp")[],doc:foundry.documents.Actor) {
  const draft=native.get(sheet as unknown as Sheet);
  if (!draft || sheet.actor!==doc || !keys.length) return;
  const paths=keys.map(k=>`system.hp.${k}`);
  const source=dataValues(doc,paths);
  for (const key of keys) {
    const path=`system.hp.${key}`;
    if (!draft.baseline.has(path)) continue;
    draft.baseline.set(path,JSON.stringify(String(doc.system.hp[key])));
    draft.source.set(path,source.get(path)!);
  }
}

function bindNative(sheet: Sheet, doc: Source, html: HTMLElement) {
  if (!sheet._processSubmitData || !authorized(sheet, doc)) return;
  const root = html.matches(".reborn-card") ? html : html.querySelector<HTMLElement>(".reborn-card");
  if (!root || !root.closest("form")) return;
  // The initial compact render has parked the full form. Bind only once the controls are restored.
  if (doc.type==="npc" && root.querySelector(".reborn-compact")) return;
  const conflicts = (draft: NativeDraft) =>
    changedFields(draft.source, dataValues(doc, draft.live().keys())).length > 0;
  const showConflict = (draft: NativeDraft) => notice(draft.root, () => {
    native.delete(sheet);
    current.delete(sheet);
    void sheet.render({force:true}).catch(report);
  });
  const prior = native.get(sheet);
  if (prior?.root===root) {
    if (conflicts(prior)) showConflict(prior);
    return;
  }
  const controls = controlsOf(root), baseline = values(controls), source = dataValues(doc, baseline.keys());
  const live = () => {
    const controlsNow = controlsOf(root);
    for (const [key, el] of controls) {
      if (!controlsNow.has(key) && (root.contains(el) || doc.type==="npc" && root.querySelector(".reborn-compact"))) controlsNow.set(key, el);
    }
    return values(controlsNow);
  };
  const state: NativeDraft = {root, source, baseline, live, dirty: () => changedFields(baseline, live()).length > 0};
  native.set(sheet, state);
  current.set(sheet, state);
  if (nativeBound.has(sheet)) return;
  nativeBound.add(sheet);
  guardClose(sheet, () => authorized(sheet, doc));
  const draw = sheet.render;
  const submit = sheet._processSubmitData;
  let submitting = false;
  sheet.render = async (...args) => {
    const draft = native.get(sheet);
    if (!draft?.root.isConnected || !authorized(sheet, doc)) {
      native.delete(sheet);
      current.delete(sheet);
      return draw.apply(sheet, args);
    }
    if (submitting || draft.dirty()) {
      if (!submitting && conflicts(draft)) showConflict(draft);
      return sheet;
    }
    return draw.apply(sheet, args);
  };
  sheet._processSubmitData = async (...args) => {
    const draft = native.get(sheet);
    if (submitting) return;
    if (!draft || !authorized(sheet, doc)) return submit.apply(sheet, args);
    if (conflicts(draft)) {showConflict(draft); return;}
    submitting = true;
    const submitted = draft.live();
    try {
      const result = await submit.apply(sheet, args);
      const editedDuringSave = changedFields(submitted, draft.live()).length > 0;
      // v14 resolves with void even for a vetoed update. Advance only edits confirmed by readback.
      const sent=changedFields(draft.baseline,submitted);
      const now=dataValues(doc,sent);
      let saved=true;
      for (const key of sent) {
        const value=submitted.get(key)!,raw=now.get(key)!;
        const control=JSON.parse(value),recorded=raw?JSON.parse(raw):undefined;
        const cleared=control==="" && recorded==null;
        const normalized=typeof control==="string" && control.trim()!=="" && typeof recorded==="number" && Number(control)===recorded;
        if (value!==raw && !cleared && !normalized) {
          saved=false;
          continue;
        }
        draft.source.set(key,raw);
        draft.baseline.set(key,value);
      }
      if (conflicts(draft)) showConflict(draft);
      else if (saved && !editedDuringSave) {
        native.delete(sheet);
        current.delete(sheet);
        await draw.apply(sheet, [{force: true}]);
      }
      return result;
    } finally { submitting = false; }
  };
}

function put(el: Control, raw: string) {
  const value: unknown = JSON.parse(raw);
  if (typeof value === "boolean") (el as HTMLInputElement).checked = value;
  else if (typeof value === "string") el.value = value;
  else if (Array.isArray(value))
    for (const opt of (el as HTMLSelectElement).options) opt.selected = value.includes(opt.value);
}

type CoreDraft = Draft & {
  bind: (root: HTMLElement) => void;
};
const coreDrafts = new WeakMap<Sheet, CoreDraft>();
function bindCore(sheet: Sheet, doc: Source, html: HTMLElement) {
  const root = html.matches("[data-core-actor]") ? html : html.querySelector<HTMLElement>("[data-core-actor]");
  if (!root) return;
  const prior = coreDrafts.get(sheet);
  if (prior && current.get(sheet) === prior) { prior.bind(root); return; }
  const mayEdit = () => authorized(sheet, doc) && fullGM() && game.settings.get(scope, "labGM") === game.user.id
    && game.actors.get(doc.id) === (doc as unknown);
  if (!prior) guardClose(sheet, mayEdit);
  let panel = root;
  let controls = new Map<string, Control>();
  let base = new Map<string, string>();
  let unsaved = new Map<string, string>();
  let blocked = false;
  let signal: AbortController | undefined;
  const observer = new MutationObserver(sync);
  function sync() {
    if (!mayEdit()) {unsaved.clear(); return;}
    const next = controlsOf(panel, true);
    if (!next.size) return; // The restricted hazard editor may still be loading.
    if (next.size === controls.size && [...next].every(([key, el]) => controls.get(key) === el)) return;
    const server = values(next);
    for (const [key, value] of unsaved) {
      const el = next.get(key);
      if (!el) {unsaved.delete(key); continue;}
      if (server.get(key) === value) {unsaved.delete(key); continue;}
      if (server.get(key) !== base.get(key)) blocked = true;
      put(el, value);
    }
    controls = next;
    base = server;
    if (!unsaved.size) blocked = false;
    if (blocked && unsaved.size) notice(panel, () => {
      for (const [key, el] of controls) {
        put(el, base.get(key)!);
        notify(el);
      }
      unsaved.clear();
      blocked = false;
      panel.querySelector(".reborn-ux-conflict")?.remove();
    });
    for (const [key, el] of controls) if (unsaved.has(key)) notify(el);
  }
  function notify(el: Control) {
    const EventClass = el.ownerDocument.defaultView?.Event ?? Event;
    el.dispatchEvent(new EventClass("input", {bubbles: true}));
  }
  const capture = (e: Event) => {
    const el = e.target as Control;
    const key = el.dataset?.coreField;
    if (key && controls.get(key) === el) {
      const value = controlValue(el);
      if (base.get(key) !== value) unsaved.set(key, value);
      else unsaved.delete(key);
    }
    if (!unsaved.size) {
      blocked = false;
      panel.querySelector(".reborn-ux-conflict")?.remove();
    }
  };
  const state: CoreDraft = {
    dirty: () => unsaved.size > 0,
    dispose: () => {observer.disconnect(); signal?.abort();},
    bind(next) {
      if (signal && panel === next) {sync(); return;}
      state.dispose?.();
      panel = next;
      signal = new AbortController();
      panel.addEventListener("input", capture, {signal: signal.signal});
      panel.addEventListener("change", capture, {signal: signal.signal});
      panel.addEventListener("click", e => {
        const save = (e.target as Element)?.closest?.("[data-core-action='save-hazard'], [data-core-action='save-wallet']");
        if (save && blocked && unsaved.size) {
          e.preventDefault();
          e.stopImmediatePropagation();
          ui.notifications.warn(say("请先处理远端冲突。", "Resolve the remote conflict before saving."));
        }
      }, {capture: true, signal: signal.signal});
      observer.observe(panel, {childList: true, subtree: true});
      sync();
    }
  };
  coreDrafts.set(sheet, state);
  current.set(sheet, state);
  state.bind(root);
}

export function initDraftGuards() {
  const asSheet = (app: object) => app as unknown as Sheet;
  Hooks.on("renderCreatureSheet", (app, html) => bindNative(asSheet(app), app.actor as Source, html));
  Hooks.on("renderGearSheet", (app, html) => bindNative(asSheet(app), app.item, html));
  Hooks.on("renderSpellSheet", (app, html) => bindNative(asSheet(app), app.item, html));
  Hooks.on("renderCoreActorSheet", (app, html) => bindCore(asSheet(app), app.actor as Source, html));
}
