import { paintPanel, panelPages } from "../ux/tool-panel";
import { esc } from "../spells/display";
import type { Choice, Entry, Menu, Options } from "./contract";

type NativeDialog = foundry.applications.api.DialogV2;
type Text = (en: string, zh: string) => string;
type Frequency = [id: string, count: number];
const pageSize = 12, quickSize = 5, favoriteLimit = 32, useLimit = 64, countLimit = 9999;
const validId = (id: unknown): id is string => typeof id === "string" && /^[a-z0-9][a-z0-9_.:-]{0,159}$/i.test(id);
const stylesheets = ["visual-tokens.css", "forms.css", "panels-classic.css"];

export function formRequestNotice(state:"pending"|"rejected"|"unknown"|{placed:number;count:number;closed?:true},scene?:string) {
  const zh=/^(cn|zh)([-_]|$)/i.test(game.i18n.lang);
  if (state==="pending") ui.notifications.info(zh?"申请中，等待 GM 回执。":"Request pending; waiting for the GM.");
  else if (state==="rejected") ui.notifications.warn(scene
    ?(zh?`申请被拒绝：场景「${esc(scene)}」有多枚同角色棋子。`:`Request denied: multiple tokens for this actor in scene “${esc(scene)}”.`)
    :(zh?"GM 已明确拒绝，未执行。":"The GM denied the request; it was not applied."));
  else if (state==="unknown") ui.notifications.warn(zh?"结果未知，请查原批次或请 GM 查账，勿重新申请。"
    :"Outcome unknown. Check the original batch or ask the GM to check the ledger; do not resubmit.");
  else ui.notifications.info(zh?`原批已落 ${state.placed}/${state.count}。${state.closed?"落放已结束，余量已放弃。":""}`:
    `Original batch: ${state.placed}/${state.count} placed.${state.closed?" Placement closed; remaining units forfeited.":""}`);
}

function storageKey(kind: "favorites" | "uses") {
  const world = typeof game === "undefined" ? undefined : game.world?.id;
  const user = typeof game === "undefined" ? undefined : game.user?.id;
  return world && user ? `pf1-reborn.forms.v1:${JSON.stringify([world, user, kind])}` : undefined;
}

function read(key: string | undefined): unknown[] {
  if (!key) return [];
  try {
    const raw = globalThis.localStorage.getItem(key);
    if (!raw || raw.length > 12000) return [];
    const value: unknown = JSON.parse(raw);
    return Array.isArray(value) ? value : [];
  } catch { return []; }
}

function write(key: string | undefined, data: string[] | Frequency[]) {
  if (!key) return;
  try { globalThis.localStorage.setItem(key, JSON.stringify(data)); }
  catch { /* Local preferences are optional. */ }
}

function usage(key: string | undefined) {
  const counts = new Map<string, number>();
  for (const item of read(key).slice(0, useLimit)) {
    if (!Array.isArray(item)) continue;
    const [id, count] = item;
    if (validId(id) && typeof count === "number" && Number.isSafeInteger(count) &&
        count > 0 && count <= countLimit && !counts.has(id)) counts.set(id, count);
  }
  return counts;
}

export function rememberChoice(id: string): void {
  if (!validId(id)) return;
  const key = storageKey("uses"), counts = usage(key);
  const count = Math.min((counts.get(id) ?? 0) + 1, countLimit);
  counts.delete(id);
  write(key, ([[id, count] as Frequency, ...counts]).slice(0, useLimit));
}

export async function chooseCreature(menu: Menu): Promise<Choice | undefined> {
  let dialog: NativeDialog | undefined;
  const lifetime = new AbortController();
  try {
    const zh = /^(cn|zh)([-_]|$)/i.test(game.i18n.lang);
    const text: Text = (en, cn) => zh ? cn : en;
    const native = dialog = new foundry.applications.api.DialogV2({
      classes: ["pf1-reborn-forms-window"], modal: true,
      window: { title: text("Summons and forms", "召唤与变形"), resizable: true },
      position: { width: Math.min(800, Math.floor(window.innerWidth * .94)) },
      content: '<section class="pf1-reborn-forms" data-forms-panel data-pf1-panel="forms"></section>',
      buttons: [
        { action: "forms-cancel", label: text("Cancel", "取消"), type: "button" },
        { action: "forms-confirm", label: text("Confirm selection", "确认选择"), type: "button", disabled: true }
      ]
    });
    let resolve!: (choice?: Choice) => void;
    const result = new Promise<Choice | undefined>(done => { resolve = done; });
    native.addEventListener("close", () => {
      if (lifetime.signal.aborted) return;
      lifetime.abort();
      resolve();
    }, { once: true });
    const finish = (choice?: Choice) => {
      if (lifetime.signal.aborted) return;
      lifetime.abort();
      void native.close({ animate: false }).then(() => resolve(choice), () => resolve());
    };
    menu.watch?.(()=>{
      ui.notifications.warn(text("Eligibility changed. Reopen the workbench.", "资格或书目已变，请重新打开工作台。"));
      finish();
    },lifetime.signal);
    await native.render({ force: true });
    if (!lifetime.signal.aborted) {
      mount(native, menu, text, finish, lifetime.signal);
      native.setPosition?.({ left: null, top: null });
    }
    return await result;
  } catch (error) {
    lifetime.abort();
    await dialog?.close({ animate: false });
    throw error;
  } finally { lifetime.abort(); }
}

function mount(native: NativeDialog, menu: Menu, text: Text, finish: (choice?: Choice) => void, signal: AbortSignal) {
  const root = native.element.querySelector<HTMLElement>("[data-forms-panel]")!;
  const doc = root.ownerDocument;
  for (const file of stylesheets) {
    const stylesheet = `systems/pf1-reborn/${file}`;
    if (doc.head.querySelector(`link[href="${stylesheet}"]`)) continue;
    const link = doc.createElement("link");
    link.rel = "stylesheet";
    link.href = stylesheet;
    doc.head.append(link);
  }
  paintPanel(root);
  const el = <K extends keyof HTMLElementTagNameMap>(tag: K, value = "", selector?: string) => {
    const node = doc.createElement(tag);
    if (selector) node.setAttribute(`data-forms-${selector}`, "");
    node.textContent = value;
    return node;
  };
  const button = (value: string, selector: string) => {
    const node = el("button", value, selector);
    node.type = "button";
    return node;
  };
  const field = (value: string, input: HTMLElement) => {
    const label = el("label");
    label.append(el("span", value), input);
    return label;
  };
  const option = (value: string, label: string) => {
    const node = el("option", label);
    node.value = value;
    return node;
  };
  const checkbox = (selector: string) => {
    const node = el("input", "", selector);
    node.type = "checkbox";
    return node;
  };
  const listen = <K extends keyof HTMLElementEventMap>(
    node: HTMLElement, name: K, fn: (event: HTMLElementEventMap[K]) => void, lifetime = signal
  ) => node.addEventListener(name, fn, { signal: lifetime });
  const normalize = (value: string) => value.normalize("NFKC").toLowerCase();

  const cast = el("select", "", "cast");
  for (const choice of menu.casts) {
    const node = option(choice.id, choice.reason ? `${choice.label} — ${text("Unavailable", "不可用")}` : choice.label);
    if (choice.reason) node.dataset.formsUnavailable = "";
    cast.append(node);
  }
  cast.value = (menu.casts.find(c => !c.reason) ?? menu.casts[0])?.id ?? "";
  cast.disabled = !menu.casts.length;
  const castReason = el("p", "", "cast-reason");
  castReason.setAttribute("role", "status");
  const augment = checkbox("augment");
  augment.checked = menu.augment;
  augment.disabled = !menu.augment;
  const water = checkbox("water");
  const template = el("select", "", "template");
  template.append(option("auto", text("Automatic", "自动")),
    option("celestial", text("Celestial", "天界")), option("fiendish", text("Fiendish", "炼狱")));
  template.value = "auto";
  const controls = el("div", "", "controls");
  controls.append(field(text("Spell or ability", "法术或能力"), cast), field(text("Template", "模板"), template),
    field(text("Augment Summoning", "强化召唤"), augment),
    field(text("Confirm aquatic environment", "确认水生环境"), water));
  const help = el("div", "", "hints");
  if (menu.natural) help.append(el("p", text("Natural Spell: you can cast while in wild shape.", "自然施法：你可在野性变身时施法。"), "natural"));
  if (menu.superior) help.append(el("p", text("Superior Summoning: one extra creature when you summon more than one.",
    "高等召唤：召唤多于一只生物时额外增加一只。"), "superior"));
  help.hidden = !menu.natural && !menu.superior;

  const favorites = el("ul", "", "favorites"), recommended = el("ul", "", "recommended");
  const quick = el("div", "", "quick");
  for (const [heading, list] of [[text("Favorites", "收藏"), favorites], [text("Frequently used", "常用推荐"), recommended]] as const) {
    const group = el("section");
    group.append(el("h3", heading), list);
    quick.append(group);
  }
  const query = el("input", "", "filter");
  query.type = "search";
  query.autocomplete = "off";
  const list = el("ul", "", "rows");
  const previous = button(text("Previous", "上一页"), "previous");
  const next = button(text("Next", "下一页"), "next");
  const pageStatus = el("span", "", "page");
  pageStatus.setAttribute("aria-live", "polite");
  const pager = el("div", "", "pager");
  pager.append(previous, pageStatus, next);
  const selection = el("p", "", "selection");
  selection.setAttribute("aria-live", "polite");
  const catalogue = el("section", "", "catalogue");
  catalogue.append(field(text("Filter creatures", "筛选生物"), query), list, pager);
  const heading = text("Summons and forms", "召唤与变形");
  root.append(el("h2", heading), controls, castReason, help);
  panelPages(root, heading, [
    { key: "catalogue", label: text("Creatures", "生物列表"), content: catalogue },
    { key: "quick", label: text("Favorites & frequent", "收藏与常用"), content: quick }
  ]);
  root.append(selection);

  const accept = native.element.querySelector<HTMLButtonElement>('[data-action="forms-confirm"]')!;
  const cancel = native.element.querySelector<HTMLButtonElement>('[data-action="forms-cancel"]')!;
  accept.dataset.formsConfirm = "";
  cancel.dataset.formsCancel = "";
  const prefKey = storageKey("favorites");
  let starred = [...new Set(read(prefKey).slice(0, favoriteLimit).filter(validId))];
  const counts = usage(storageKey("uses"));
  let rows: { entry: Entry; search: string }[] = [];
  let available = new Map<string, Entry>();
  let filtered = rows;
  let options: Options;
  let activeCast: string | undefined;
  let selected: string | undefined;
  let page = 0;
  let rowLifetime = new AbortController();
  signal.addEventListener("abort", () => rowLifetime.abort(), { once: true });
  let visibleChoiceButtons: HTMLButtonElement[] = [];
  const current = () => selected === undefined ? undefined : available.get(selected);
  const syncSelection = () => {
    const entry = current();
    accept.disabled = !entry || !!entry.reason;
    selection.textContent = entry ? `${text("Selected", "已选择")}: ${entry.label}` : text("No creature selected.", "尚未选择生物。");
    for (const control of visibleChoiceButtons) control.setAttribute("aria-pressed", String(control.dataset.formsChoose === selected));
  };

  function item(entry: Entry) {
    const rowSignal = rowLifetime.signal;
    const row = el("li", "", "row");
    row.dataset.formsRow = entry.id;
    if (entry.reason) row.dataset.formsUnavailable = "";
    const tools = el("div", "", "row-controls");
    const image = el("img");
    image.alt = "";
    image.loading = "lazy";
    if (/^systems\/pf1-reborn\/creatures\/[a-z-]+\.svg$/.test(entry.img) ||
        /^modules\/(?:[a-z0-9_-]+\/)+[a-z0-9_-]+\.(?:png|webp|jpe?g|avif)$/i.test(entry.img)) image.src = entry.img;
    const choose = button(entry.label, "choose");
    choose.dataset.formsChoose = entry.id;
    choose.disabled = !!entry.reason;
    visibleChoiceButtons.push(choose);
    listen(choose, "click", () => {
      if (choose.disabled) return;
      selected = entry.id;
      syncSelection();
    }, rowSignal);
    const favorite = button("☆", "favorite");
    favorite.dataset.formsFavorite = entry.id;
    favorite.disabled = !validId(entry.id);
    const syncFavorite = () => {
      const marked = starred.includes(entry.id);
      favorite.textContent = marked ? "★" : "☆";
      favorite.title = marked ? text("Remove favorite", "移除收藏") : text("Add favorite", "加入收藏");
      favorite.setAttribute("aria-label", `${favorite.title}: ${entry.label}`);
      favorite.setAttribute("aria-pressed", String(marked));
    };
    syncFavorite();
    listen(favorite, "click", () => {
      if (favorite.disabled) return;
      starred = starred.includes(entry.id) ? starred.filter(id => id !== entry.id) : [entry.id, ...starred].slice(0, favoriteLimit);
      write(prefKey, starred);
      const hadFocus = doc.activeElement === favorite;
      draw();
      if (hadFocus) visibleFavorites.find(control => control.dataset.formsFavorite === entry.id &&
        !control.closest("[hidden]"))?.focus();
    }, rowSignal);
    visibleFavorites.push(favorite);
    const peek = button(text("Details", "详情"), "preview");
    peek.dataset.formsPreview = entry.id;
    const detail = el("p", entry.detail, "detail");
    let hovered = false, pinned: boolean | undefined;
    const syncPreview = () => {
      const open = pinned ?? hovered;
      detail.hidden = !open;
      peek.setAttribute("aria-expanded", String(open));
    };
    syncPreview();
    listen(row, "pointerenter", () => { hovered = true; syncPreview(); }, rowSignal);
    listen(row, "pointerleave", () => { hovered = false; if (pinned === false) pinned = undefined; syncPreview(); }, rowSignal);
    listen(peek, "click", () => { pinned = detail.hidden === true; syncPreview(); }, rowSignal);
    tools.append(image, choose, peek, favorite);
    row.append(tools);
    if (entry.reason) row.append(el("p", entry.reason, "reason"));
    if (entry.warning) row.append(el("p", entry.warning, "warning"));
    row.append(detail);
    return row;
  }

  let visibleFavorites: HTMLButtonElement[] = [];
  function draw() {
    rowLifetime.abort();
    rowLifetime = new AbortController();
    visibleChoiceButtons = [];
    visibleFavorites = [];
    const favoriteRows = starred.flatMap(id => available.get(id) ?? []).slice(0, quickSize);
    const recommendedRows = [...counts].sort((a, b) => b[1] - a[1])
      .flatMap(([id]) => {
        const entry = available.get(id);
        return entry && !entry.reason && !starred.includes(id) ? [entry] : [];
      }).slice(0, quickSize);
    favorites.replaceChildren(...(favoriteRows.length ? favoriteRows.map(item) : [el("li", text("No favorites here.", "当前没有收藏。"))]));
    recommended.replaceChildren(...(recommendedRows.length ? recommendedRows.map(item) : [el("li", text("No recommendations yet.", "暂无常用推荐。"))]));
    const pages = Math.max(1, Math.ceil(filtered.length / pageSize));
    page = Math.min(page, pages - 1);
    const shown = filtered.slice(page * pageSize, (page + 1) * pageSize);
    list.replaceChildren(...(shown.length ? shown.map(({entry}) => item(entry)) : [el("li", text("No matching creatures.", "没有匹配的生物。"))]));
    pageStatus.textContent = text(`Page ${page + 1} / ${pages} · ${filtered.length} results`, `第 ${page + 1} / ${pages} 页 · ${filtered.length} 条`);
    previous.disabled = page === 0;
    next.disabled = page + 1 === pages;
    syncSelection();
  }

  function filter() {
    const terms = normalize(query.value).trim().split(/\s+/).filter(Boolean);
    filtered = terms.length ? rows.filter(row => terms.every(term => row.search.includes(term))) : rows;
    page = 0;
    draw();
  }

  function refresh() {
    const value = template.value;
    const draft: Options = { augment: menu.augment && augment.checked, water: water.checked,
      template: value === "celestial" || value === "fiendish" ? value : "auto" };
    if (activeCast === cast.value && options.augment === draft.augment &&
        options.water === draft.water && options.template === draft.template) return;
    if (activeCast !== cast.value) selected = undefined;
    activeCast = cast.value;
    options = draft;
    const casting = menu.casts.find(c => c.id === activeCast);
    const reason = casting ? casting.reason : text("No spells or abilities available.", "没有可用的法术或能力。");
    if (reason) cast.dataset.formsUnavailable = "";
    else delete cast.dataset.formsUnavailable;
    castReason.textContent = reason ?? "";
    castReason.hidden = !reason;
    let entries: Entry[] = [];
    if (casting && !reason) {
      try { entries = menu.rows(casting.id, { ...options }); }
      catch {
        castReason.textContent = text("Could not load creatures for this selection.", "无法读取当前选择的生物。");
        castReason.hidden = false;
      }
    }
    available = new Map(entries.map(entry => [entry.id, entry]));
    rows = [...available.values()].map(entry => ({ entry, search: normalize(`${entry.label} ${entry.terms}`) }));
    if (!current() || current()?.reason) selected = undefined;
    filter();
  }

  for (const control of [cast, augment, template, water]) listen(control, "change", refresh);
  listen(query, "input", filter);
  listen(previous, "click", () => { if (page > 0) { page--; draw(); } });
  listen(next, "click", () => { if ((page + 1) * pageSize < filtered.length) { page++; draw(); } });
  root.closest("form")?.addEventListener("submit", event => {
    event.preventDefault();
    event.stopImmediatePropagation();
  }, { capture: true, signal });
  listen(accept, "click", event => {
    event.preventDefault();
    event.stopPropagation();
    const entry = current();
    if (activeCast && entry && !entry.reason) finish({ cast: activeCast, entry: entry.id, options: { ...options } });
  });
  listen(cancel, "click", event => {
    event.preventDefault();
    event.stopPropagation();
    finish();
  });
  refresh();
}
