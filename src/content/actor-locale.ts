import { checkGM } from "../lab/authority";
import { turnWrite } from "../lab/turn";
import { LabError } from "../lab/settlement";
import {
  actorLocaleKey, actorLocaleTarget, actorPackKey, canonicalLanguage, language, localeFields, localeScope, own,
  publicLocaleText, validLocales, type Locales, type LocaleText
} from "./locale";

type Actor = foundry.documents.Actor;
type Item = foundry.documents.Item;

export function readableActorPack(pack?: LabPack): pack is LabPack {
  return typeof game !== "undefined" && !!game.user && !!pack && pack.documentName === "Actor" &&
    actorPackKey(pack.collection) && pack.visible && pack.testUserPermission(game.user, "OBSERVER") &&
    ["OBSERVER","OWNER"].includes(pack.ownership?.PLAYER??"") &&
    ["OBSERVER","OWNER"].includes(pack.ownership?.TRUSTED??pack.ownership?.PLAYER??"") &&
    [...game.users.values()].every(user=>user.isGM || pack.testUserPermission(user,"OBSERVER"));
}

function packOf(actor: Actor): string | undefined {
  // Embedded item UUIDs and imported world documents are not Actor pack identities.
  return "pack" in actor && typeof actor.pack === "string" ? actor.pack : undefined;
}

export function readableLocaleActor(actor: Actor) {
  return actor.type !== "hazard" && !actor.system.secret && !actor.system.bond && !actor.system.masterLink &&
    !actor.prototypeToken?.hidden && actor.visible && actor.testUserPermission(game.user, "OBSERVER") &&
    [...game.users.values()].every(user=>user.isGM || actor.testUserPermission(user,"OBSERVER"));
}

export async function getLocaleActor(pack: LabPack, id: string): Promise<Actor | undefined> {
  if (!readableActorPack(pack)) return;
  const doc = await pack.getDocument(id);
  if (doc && "prototypeToken" in doc && doc.id === id && readableActorPack(pack) && readableLocaleActor(doc) &&
      (packOf(doc) ?? pack.collection) === pack.collection) return doc;
}

export function sealedLocaleItem(item: Item): boolean {
  const masked = (data: unknown) => {
    if (!data || typeof data !== "object") return false;
    const identified: unknown = Reflect.get(data, "identified");
    const identity: unknown = Reflect.get(data, "identification");
    const rawStatus = own(identity, "status");
    const status = typeof rawStatus === "string" ? rawStatus.trim().toLowerCase() : undefined;
    return identified === false || own(identified, "value") === false || own(identity, "identified") === false ||
      status === "unidentified" || status === "misidentified" || Reflect.get(data, "unidentified") === true ||
      !!Reflect.get(data, "seal");
  };
  return masked(item.system) || masked(item.system?._source);
}

export function readableLocaleItem(actor: Actor, item: Item): boolean {
  return !sealedLocaleItem(item) && item.parent === actor && actor.items.get(item.id) === item &&
    item.visible && item.testUserPermission(game.user, "OBSERVER") &&
    [...game.users.values()].every(user=>user.isGM || item.testUserPermission(user,"OBSERVER"));
}

// An absent module can return in another session. An installed but private
// document must not leave a readable copy in the shared world setting.
export function localeAccess(pack:LabPack|undefined,actor:Actor|undefined,itemId?:string) {
  if (!pack || game.packs.get(pack.collection)!==pack) return;
  if (!readableActorPack(pack) || !actor || !readableLocaleActor(actor)) return "sealed";
  if (!itemId) return "visible";
  const item=actor.items.get(itemId);
  return item && readableLocaleItem(actor,item)?"visible":"sealed";
}

let observeSettings = false;
let localeSnapshot: { settings: typeof game.settings; value: unknown } | undefined;

function textFor(code: string): ((key: string) => LocaleText | undefined) | undefined {
  const lang = canonicalLanguage(code);
  if (!lang) return;
  const settings = game.settings;
  const value = localeSnapshot && localeSnapshot.settings === settings ? localeSnapshot.value :
    game.settings?.get(localeScope, "locales");
  // Only keep the world snapshot when hooks are installed to invalidate it.
  if (observeSettings && settings && localeSnapshot?.settings !== settings) localeSnapshot = { settings, value };
  const dictionary = own(value, lang);
  if (!dictionary) return;
  return key => {
    const row = own(dictionary, key);
    if (!row) return;
    const text: LocaleText = {};
    for (const field of localeFields) {
      const value = publicLocaleText(own(row, field), field);
      if (value) text[field] = value;
    }
    if (Object.keys(text).length) return text;
  };
}

/** Call after the consumer's normal document/policy visibility checks. */
export function actorLocale(pack: string, id: string, code = language()): LocaleText | undefined {
  const key = actorLocaleKey(pack, id);
  if (key && typeof game !== "undefined" && readableActorPack(game.packs?.get(pack))) return textFor(code)?.(key);
}

export function embeddedLocale(item: Item, code = language()): LocaleText | undefined {
  const actor = item.parent;
  const pack = actor && packOf(actor);
  if (!actor || !pack || typeof game === "undefined" || !readableActorPack(game.packs?.get(pack)) ||
      !readableLocaleActor(actor) || !readableLocaleItem(actor, item)) return;
  const key = actorLocaleKey(pack, actor.id, item.id);
  if (key) return textFor(code)?.(key);
}

const views = new Map<object, { root: HTMLElement; refresh: () => void; document?: Actor | Item; collection?:string }>();
const passes = new WeakMap<HTMLElement, object>();

function remember(app: object, root: HTMLElement, refresh: () => void, document?: Actor | Item, collection?:string) {
  for (const [view, value] of views) if (!value.root.isConnected) views.delete(view);
  views.set(app, { root, refresh, document, collection });
  refresh();
}

export function refreshActorLocales() {
  localeSnapshot = undefined;
  for (const [app, view] of views) {
    if (view.root.isConnected) view.refresh();
    else views.delete(app);
  }
}

const listLabels = new WeakMap<HTMLElement, { node: Text; original: string; replacement: string }>();

async function localizeCompendium(pack: LabPack, root: HTMLElement) {
  const pass = {};
  passes.set(root, pass);
  for (const row of root.querySelectorAll<HTMLElement>("[data-entry-id]")) {
    const prior = listLabels.get(row);
    if (prior && prior.node.data === prior.replacement) prior.node.data = prior.original;
    listLabels.delete(row);
  }
  if (!readableActorPack(pack)) return;
  const lookup = textFor(language());
  if (!lookup) return;
  const targets = [...root.querySelectorAll<HTMLElement>("[data-entry-id]")].flatMap(row => {
    const id = row.dataset.entryId;
    const key = id && actorLocaleKey(pack.collection, id);
    const text = key && lookup(key);
    const replacement = text ? text.displayName ?? text.name : undefined;
    return id && replacement ? [{ row, id, replacement }] : [];
  });
  for (const { row, id, replacement } of targets) {
    if (passes.get(root) !== pass) return;
    const doc = await getLocaleActor(pack, id);
    if (!doc || passes.get(root) !== pass || !root.contains(row) || row.dataset.entryId !== id) continue;
    const el = row.querySelector(".entry-name a, .entry-name .name") ??
      row.querySelector(".entry-name, .document-name, a.name");
    const node = el && [...el.childNodes].find((child): child is Text => child.nodeType === 3 && !!child.textContent?.trim());
    if (node && replacement) {
      listLabels.set(row, { node, original: node.data, replacement });
      node.data = replacement;
    }
  }
}

function panel(root: HTMLElement, kind: string) {
  const box = root.ownerDocument.createElement("section");
  box.dataset.actorLocale = kind;
  box.style.whiteSpace = "pre-line";
  return box;
}

function writeText(root: HTMLElement, text: LocaleText, fallback: string, heading: "h3" | "h4") {
  const title = root.ownerDocument.createElement(heading);
  title.textContent = text.displayName ?? text.name ?? fallback;
  root.append(title);
  if (text.description) {
    const paragraph = root.ownerDocument.createElement("p");
    paragraph.textContent = text.description;
    root.append(paragraph);
  }
}

function actorCard(actor: Actor, root: HTMLElement) {
  root.querySelector("[data-actor-locale=actor]")?.remove();
  const pack = packOf(actor);
  const card = root.querySelector<HTMLElement>(".reborn-card, [data-core-actor]");
  if (!card || !pack || !readableActorPack(game.packs?.get(pack)) || !readableLocaleActor(actor)) return;
  const lookup = textFor(language());
  if (!lookup) return;
  const box = panel(root, "actor");
  const key = actorLocaleKey(pack, actor.id);
  const text = key && lookup(key);
  if (text) writeText(box, text, actor.name, "h3");
  for (const item of actor.items) {
    if (!readableLocaleItem(actor, item)) continue;
    const key = actorLocaleKey(pack, actor.id, item.id);
    const translation = key && lookup(key);
    if (translation) writeText(box, translation, item.name, "h4");
  }
  if (box.childElementCount) card.prepend(box);
}

function itemCard(item: Item, root: HTMLElement) {
  const prior = root.querySelector("[data-actor-locale=item]");
  prior?.remove();
  const card = root.querySelector(".reborn-card");
  const current = item.parent?.items.get(item.id);
  if (card && prior && (!current || sealedLocaleItem(current))) {
    // The host may not have re-rendered its editable controls or title yet.
    const mask = /^(?:cn|zh)(?:-|$)/.test(language()) ? "未鉴定的物品" : "Unidentified Item";
    card.replaceChildren();
    const title = root.querySelector(".window-title");
    if (title) title.textContent = mask;
    const box = panel(root, "masked");
    writeText(box, {}, mask, "h3");
    card.prepend(box);
    return;
  }
  const translation = embeddedLocale(item);
  if (!translation || !card) return;
  const box = panel(root, "item");
  writeText(box, translation, item.name, "h3");
  card.prepend(box);
}

async function cleanLocales(actor?: Actor) {
  const collection = actor && packOf(actor);
  if (actor && !collection) return;
  if (!game.user.isGM || game.settings?.get(localeScope, "labGM") !== game.user.id) return;
  const entries=game.settings.get(localeScope,"locales");
  const docs=new Map<string,Actor|undefined>();
  const failed=new Set<string>();
  const keys=new Set(Object.values(entries).flatMap(rows=>Object.keys(rows)));
  for (const key of keys) {
    const target=actorLocaleTarget(key);
    if (!target || actor && (target.pack!==collection || target.id!==actor.id)) continue;
    const pack=game.packs.get(target.pack);
    if (!pack) continue;
    const id=actorLocaleKey(target.pack,target.id)!;
    if (docs.has(id) || failed.has(id)) continue;
    try {
      docs.set(id,actor??await getLocaleActor(pack,target.id));
    } catch (error) {
      // A failed read is not evidence that the document was removed.
      failed.add(id);
      console.warn("PF1 Reborn | Skipping unreadable Actor during locale cleanup",id,error);
    }
  }
  if (!docs.size) return;
  const remove=(key:string)=>{
    const target=actorLocaleTarget(key);
    if (!target) return false;
    const id=actorLocaleKey(target.pack,target.id)!;
    return docs.has(id) && localeAccess(game.packs.get(target.pack),docs.get(id),target.item)==="sealed";
  };
  if (![...keys].some(remove)) return;
  await turnWrite(async () => {
    checkGM();
    const value = game.settings.get(localeScope, "locales");
    if (!validLocales(value)) throw Error("Invalid locales");
    const sealed = new Set(Object.values(value).flatMap(rows=>Object.keys(rows).filter(remove)));
    if (!Object.values(value).some(rows => Object.keys(rows).some(key => sealed.has(key)))) return;
    const next: Locales = Object.create(null);
    for (const [code, rows] of Object.entries(value)) {
      const retained = Object.entries(rows).filter(([key]) => !sealed.has(key));
      if (retained.length || !Object.keys(rows).length) next[code] = Object.fromEntries(retained);
    }
    await game.settings.set(localeScope, "locales", next);
    const saved = game.settings.get(localeScope, "locales");
    if (!validLocales(saved) || Object.values(saved).some(rows => Object.keys(rows).some(key => sealed.has(key))))
      throw new Error("Sealed locale cleanup was not saved");
    refreshActorLocales();
  });
}
export function initActorLocales() {
  observeSettings = true;
  localeSnapshot = undefined;
  // Coalesce overlapping document hooks into a fresh scan. Never queue a
  // stale settings patch behind another writer.
  const maxConflicts=8;
  let cleaning=false,dirty=false,conflicts=0;
  let timer:ReturnType<typeof setTimeout>|undefined;
  const forgetSealed=async(actor?:Actor)=>{
    if (actor && !packOf(actor) || !game.user.isGM || game.settings.get(localeScope,"labGM")!==game.user.id) return;
    if (timer!==undefined) return; // The scheduled scan already covers every actor.
    if (cleaning) {dirty=true;return;}
    if (conflicts>=maxConflicts) {
      conflicts=0;
      actor=undefined;
    }
    cleaning=true;
    try {
      await cleanLocales(actor);
      conflicts=0;
    } catch (error) {
      if (error instanceof LabError && error.code==="Conflict") {
        conflicts++;
        dirty=conflicts<maxConflicts;
        if (!dirty) console.warn("PF1 Reborn | Locale cleanup paused after repeated write conflicts",conflicts);
      } else {
        conflicts=0;
        console.warn("PF1 Reborn | Could not remove sealed Actor translations",error);
      }
    } finally {
      cleaning=false;
      if (dirty) {
        dirty=false;
        timer=setTimeout(()=>{
          timer=undefined;
          void forgetSealed();
        },conflicts?Math.min(5000,50*2**(conflicts-1)):50);
      }
    }
  };
  Hooks.on("closeApplicationV2", app => {
    const view = views.get(app);
    if (view) passes.delete(view.root);
    views.delete(app);
  });
  Hooks.on("renderCompendium", (app, html) => {
    if (actorPackKey(app.collection.collection) && app.collection.documentName === "Actor")
      remember(app, html, () => {
        void localizeCompendium(app.collection, html).catch(error=>console.warn("PF1 Reborn | Cannot refresh Actor translations",error));
      },undefined,app.collection.collection);
  });
  const renderActor = (sheet: foundry.applications.sheets.ActorSheetV2, html: HTMLElement) => {
    if (packOf(sheet.actor)) remember(sheet, html, () => actorCard(sheet.actor, html), sheet.actor);
  };
  Hooks.on("renderCreatureSheet", renderActor);
  Hooks.on("renderCoreActorSheet", renderActor);
  for (const hook of ["renderGearSheet", "renderSpellSheet"] as const) Hooks.on(hook, (sheet, html) => {
    if (sheet.item.parent && packOf(sheet.item.parent)) remember(sheet, html, () => itemCard(sheet.item, html), sheet.item);
  });
  const refreshActor = (actor: Actor) => {
    if (!packOf(actor)) return;
    for (const [app, view] of views) {
      const doc = view.document;
      if (view.collection!==packOf(actor) && (!doc || doc !== actor && (!("parent" in doc) || doc.parent !== actor))) continue;
      if (view.root.isConnected) view.refresh();
      else views.delete(app);
    }
  };
  Hooks.on("updateActor", actor => { refreshActor(actor); forgetSealed(actor); });
  for (const hook of ["createItem", "updateItem", "deleteItem"] as const) Hooks.on(hook, item => {
    if (item.parent) {
      refreshActor(item.parent);
      if (hook !== "createItem") forgetSealed(item.parent);
    }
  });
  for (const hook of ["createSetting", "updateSetting", "deleteSetting"] as const) Hooks.on(hook, ({ key }) => {
    if (key === `${localeScope}.locales` || key === `${localeScope}.contentLanguage`) refreshActorLocales();
    if (key === "core.compendiumConfiguration") {refreshActorLocales();forgetSealed();}
  });
  for (const hook of ["ready","createUser","updateUser"] as const) Hooks.on(hook,()=>{
    refreshActorLocales();
    forgetSealed();
  });
}
