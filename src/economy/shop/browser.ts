import { cn } from "../../character/actor";
import { scope } from "../../lab/authority";
import { LabError } from "../../lab/settlement";
import { AmbiguousGear } from "../../lab/capacity";
import { paintPanel } from "../../ux/tool-panel";
import { watchContentPacks } from "../../governance/registry";
import { copper, gold } from "../pricing";
import { categories, filterShelf, quantity, type Category, type Intent, type Listing, type Shelf } from "./config";
import { request, shelf } from "./orders";
import { orderLabel, pendingMarket } from "./pending";

type Tab = "buy" | "sell";
const tabs = ["buy", "sell"] as const;
const pageSize = 12;
const active = new Set<string>();
type Filters = { search: string; category: string; price: string };
type FilterMemory = { tab: Tab; buy: Filters; sell: Filters };
const remembered = new Map<string,FilterMemory>();
const emptyFilters = (): Filters => ({ search: "", category: "", price: "" });
const say = (zh: string, en: string) => cn() ? zh : en;
const tabText = (tab: Tab) => tab === "buy" ? say("购买", "Buy") : say("回收", "Sell");
export const categoryText = (category: Category) => ({
  weapon: say("武器", "Weapons"), armor: say("护甲", "Armor"), supply: say("用品", "Supplies"),
  magic: say("魔法物品", "Magic items"), potion: say("药水", "Potions"),
  scroll: say("卷轴", "Scrolls"), wand: say("魔杖", "Wands")
})[category];
const unitText = (row: Listing) => row.state === "unpriced" ? say("无标价", "Unpriced") : gold(row.price);
const inquiryMode = (sheet: Shelf) => sheet.mode === "gm" ? say("GM 手动裁决", "GM ruling") :
  say(`原生 d100 · ${sheet.chance}% 有货`, `Native d100 · ${sheet.chance}% availability`);

function availability(row: Listing, sheet: Shelf, tab: Tab) {
  const state = {
    buy: say("有货", "In stock"), sell: say("可回收", "Eligible for buyback"),
    probe: say("可询货", "Ask for stock"), pending: say("询货中", "Inquiry pending"),
    absent: say("本周期缺货", "Unavailable this cycle"), sold: say("限量售罄", "Sold out"),
    unpriced: say("无标价 · 仅供查看", "Unpriced · view only")
  }[row.state];
  const facts = [state];
  if (row.state === "probe" || row.state === "pending") facts.push(inquiryMode(sheet));
  if (row.remaining !== undefined && tab === "sell") {
    facts.push(say(`持有 ${row.remaining} 件`, `${row.remaining} owned`));
  } else if (row.remaining !== undefined) {
    facts.push(say(`特殊库存 · 余 ${row.remaining} 件`, `Special stock · ${row.remaining} left`));
    if (row.remaining === 1) facts.push(say("单件限量", "Limited to one"));
  }
  if (row.roll !== undefined) facts.push(`d100: ${row.roll}`);
  if (row.tradeGood) facts.push(say("贸易品", "Trade good"));
  return facts.join(" · ");
}

function reason(error: unknown) {
  if (error instanceof AmbiguousGear) return error.message;
  if (error instanceof LabError) {
    switch (error.code) {
      case "Conflict": return say("报价或库存已变化，请查看刷新后的货架。", "Price or stock changed. Check the refreshed shelf.");
      case "Duplicate": return say("此请求已处理，请先检查货架或私聊。", "This request was already processed. Check the shelf or your whispers.");
      case "Unavailable": return say("商店、角色或负责裁决的 GM 当前不可用。", "The shop, character, or adjudicating GM is unavailable.");
      case "Uncertain": return say("结果未确认，请先检查私聊与库存，不要立即重试。", "The result is uncertain. Check whispers and inventory before retrying.");
      default: return game.i18n.localize(`Reborn.Lab.${error.code}`);
    }
  }
  return error instanceof Error ? error.message : typeof error === "string" ? error : "";
}

export async function openShop(shop: string, buyer: string): Promise<void> {
  const windowKey = `${game.user.id}:${shop}:${buyer}`;
  if (active.has(windowKey)) return;
  const filters:FilterMemory=remembered.get(windowKey)??{tab:"buy",buy:emptyFilters(),sell:emptyFilters()};
  remembered.set(windowKey,filters);
  const lifetime = new AbortController();
  const session = { ordering: false };
  const release = () => { if (!session.ordering) active.delete(windowKey); };
  const dispose = () => { lifetime.abort(); release(); };
  const title = say("商店", "Shop");
  active.add(windowKey);
  let dialog: foundry.applications.api.DialogV2 | undefined;
  try {
    dialog = new foundry.applications.api.DialogV2({
      window: { title, resizable: true },
      position: { width: Math.min(780, Math.floor(window.innerWidth * 0.94)) },
      content: '<section class="reborn-shop" data-shop-browser data-pf1-panel="shop"></section>',
      modal: false,
      buttons: [{ action: "close", label: say("关闭", "Close"), type: "button" }]
    });
    dialog.addEventListener("close", dispose, { once: true });
    await dialog.render({ force: true });
    if (lifetime.signal.aborted) return;
    const root = dialog.element.querySelector<HTMLElement>("[data-shop-browser]");
    if (!root) throw new Error("Missing shop browser root");
    paintPanel(root);
    await mount(root, shop, buyer, filters, session, lifetime.signal, release);
    if (!lifetime.signal.aborted) dialog.setPosition?.({ left: null, top: null });
  } catch (error) {
    dispose();
    console.warn("PF1 Reborn | Shop browser", error);
    await dialog?.close({ animate: false });
    ui.notifications.error(say("无法打开商店窗口。", "Could not open the shop window."));
  }
}

function mount(root: HTMLElement, shop: string, buyer: string, memory: FilterMemory,
  session: { ordering: boolean }, signal: AbortSignal, release: () => void) {
  const doc = root.ownerDocument;
  let rows = new AbortController();
  const el = <K extends keyof HTMLElementTagNameMap>(tag: K, text = "") => {
    const node = doc.createElement(tag);
    node.textContent = text;
    return node;
  };
  const listen = <K extends keyof HTMLElementEventMap>(
    node: HTMLElement, event: K, callback: (event: HTMLElementEventMap[K]) => void, lifetime = signal
  ) => node.addEventListener(event, callback, { signal: lifetime });
  const button = (text: string, click: () => void, lifetime = signal) => {
    const node = el("button", text);
    node.type = "button";
    listen(node, "click", click, lifetime);
    return node;
  };
  const field = (text: string, input: HTMLElement) => {
    const label = el("label");
    label.append(el("span", text), input);
    return label;
  };
  let current: Shelf | undefined;
  let tab: Tab = memory.tab;
  let page = 0;
  let detailKey: string | undefined;
  let dirty = false;
  let refreshing: Promise<void> | undefined;
  let syncRows: (() => void)[] = [];
  const counts = { buy: new Map<string, string>(), sell: new Map<string, string>() };

  const heading = el("h2", say("商店", "Shop"));
  const balance = el("p");
  balance.dataset.shopBalance = "";
  const limit = el("p");
  limit.dataset.shopPurchaseLimit = "";
  const method = el("p");
  method.dataset.shopInquiryMode = "";
  const readOnly = el("p", say("当前仅供查看，不能提交交易或询货。", "Read only: orders and stock inquiries are disabled."));
  readOnly.dataset.shopReadOnly = "";
  const refreshButton = button(say("刷新", "Refresh"), () => { feedback.textContent = ""; void refresh(); });
  refreshButton.dataset.shopRefresh = "";
  const toolbar = el("header");
  toolbar.className = "shop-toolbar";
  const lookup = el("section");
  lookup.hidden = true;
  lookup.dataset.shopPending = "";
  const lookupCode = el("input");
  lookupCode.type = "search";
  lookupCode.autocomplete = "off";
  const lookupResults = el("ul");
  lookupResults.setAttribute("aria-live","polite");
  let lookupVersion=0;
  const searchOrders = button(say("查询", "Look up"), () => { void lookupOrders(); });
  const pendingButton = button(say("待批订单", "Pending orders"), () => {
    lookup.hidden = !lookup.hidden;
    pendingButton.setAttribute("aria-expanded",String(!lookup.hidden));
    if (!lookup.hidden) void lookupOrders();
  });
  pendingButton.dataset.shopOrderLookup = "";
  pendingButton.setAttribute("aria-expanded","false");
  lookup.append(field(say("订单短号（留空列出待批）","Order number (blank lists pending)"),lookupCode),searchOrders,lookupResults);
  toolbar.append(heading, refreshButton, pendingButton);

  async function lookupOrders() {
    const version=++lookupVersion;
    const query=lookupCode.value;
    lookupResults.replaceChildren(el("li",say("正在查询…","Looking up orders…")));
    try {
      const orders=await pendingMarket(shop,buyer,query);
      if (signal.aborted || version!==lookupVersion) return;
      const numbers=new Set<string>(),duplicates=new Set<string>();
      for (const order of orders) {
        if (numbers.has(order.number)) duplicates.add(order.number);
        numbers.add(order.number);
      }
      lookupResults.replaceChildren(...(orders.length?orders.map(order=>el("li",orderLabel(order,duplicates.has(order.number))))
        :[el("li",say("没有匹配的订单。","No matching orders."))]));
    } catch (error) {
      if (!signal.aborted && version===lookupVersion)
        lookupResults.replaceChildren(el("li",reason(error) || say("无法查询订单。","Could not look up orders.")));
    }
  }

  const nav = el("nav");
  nav.className = "shop-tabs";
  nav.setAttribute("aria-label", say("交易方向", "Trade direction"));
  const tabButtons = tabs.map(value => {
    const control = button(tabText(value), () => {
      if (tab === value) return;
      tab = memory.tab = value;
      restoreFilters();
      page = 0;
      detailKey = undefined;
      draw();
    });
    control.dataset.shopTab = value;
    nav.append(control);
    return control;
  });
  const search = el("input");
  search.type = "search";
  search.autocomplete = "off";
  search.dataset.shopSearch = "";
  const category = el("select");
  category.dataset.shopCategory = "";
  const all = el("option", say("全部分类", "All categories"));
  all.value = "";
  category.append(all, ...categories.map(value => {
    const option = el("option", categoryText(value));
    option.value = value;
    return option;
  }));
  const price = el("input");
  price.type = "text";
  price.inputMode = "decimal";
  price.placeholder = "100.00";
  price.autocomplete = "off";
  price.dataset.shopMaxPrice = "";
  function restoreFilters() {
    search.value=memory[tab].search;
    category.value=memory[tab].category;
    price.value=memory[tab].price;
  }
  restoreFilters();
  const filters = el("div");
  filters.className = "shop-filters";
  filters.append(field(say("搜索名称", "Search names"), search), field(say("分类", "Category"), category),
    field(say("最高单价（gp）", "Max unit price (gp)"), price));
  const priceError = el("p", say("最高单价须为有效的非负 gp 金额，最多两位小数。", "Enter a valid non-negative gp amount with up to two decimals."));
  priceError.dataset.shopError = "";
  priceError.setAttribute("role", "status");
  const feedback = el("p");
  feedback.dataset.shopStatus = "";
  feedback.setAttribute("role", "status");
  const refreshError = el("p");
  refreshError.dataset.shopError = "";
  refreshError.setAttribute("role", "status");
  const loading = el("p", say("正在读取货架…", "Loading the shelf…"));
  loading.dataset.shopLoading = "";
  loading.hidden = true;
  const list = el("ul");
  list.dataset.shopList = "";
  const columns = el("div");
  columns.className = "shop-columns";
  columns.append(el("span", say("物品 / 库存", "Item / availability")), el("span", say("单价", "Unit price")),
    el("span", say("数量 / 总价 / 操作", "Qty / total / action")));
  const pager = el("div");
  pager.className = "shop-pager";
  const count = el("span");
  count.setAttribute("aria-live", "polite");
  const previous = button(say("上一页", "Previous"), () => { page--; draw(); });
  previous.dataset.shopPage = "previous";
  const next = button(say("下一页", "Next"), () => { page++; draw(); });
  next.dataset.shopPage = "next";
  pager.append(previous, count, next);
  root.append(toolbar, lookup, balance, limit, method, readOnly, nav, filters, priceError, feedback, refreshError, loading, columns, list, pager);
  listen(root, "keydown", event => {
    if (event.key !== "Enter" || event.isComposing) return;
    const tag = (event.target as HTMLElement | null)?.tagName;
    if (tag === "INPUT" || tag === "SELECT") {
      event.stopPropagation();
      if (tag === "INPUT") {
        event.preventDefault();
        if (event.target===lookupCode) void lookupOrders();
      }
    }
  });
  const applyFilter = () => {
    memory[tab]={search:search.value,category:category.value,price:price.value};
    page = 0;
    draw();
  };
  listen(search, "input", applyFilter);
  listen(category, "change", applyFilter);
  listen(price, "input", applyFilter);

  function syncLocks() {
    const reading = dirty || !!refreshing;
    root.setAttribute("aria-busy", String(reading));
    loading.hidden = !reading || !!current;
    refreshButton.disabled = reading || session.ordering;
    for (const sync of syncRows) sync();
  }

  function setFeedback(text: string, error = false) {
    feedback.textContent = text;
    feedback.classList.toggle("shop-failure", error);
  }

  function refresh() {
    if (signal.aborted) return;
    dirty = true;
    if (!refreshing && !session.ordering) refreshing = Promise.resolve().then(load);
    syncLocks();
    return refreshing;
  }

  async function load() {
    try {
      while (dirty && !signal.aborted) {
        dirty = false;
        try {
          const sheet = await shelf(shop, buyer);
          if (signal.aborted || dirty) continue;
          if (current?.cycle !== sheet.cycle) {
            counts.buy.clear();
            counts.sell.clear();
          }
          current = sheet;
          refreshError.textContent = "";
        } catch (error) {
          if (signal.aborted || dirty) continue;
          current = undefined;
          refreshError.textContent = [say("无法刷新货架。", "Could not refresh the shelf."), reason(error)].filter(Boolean).join(" ");
        }
        draw();
      }
    } finally {
      refreshing = undefined;
      if (!signal.aborted) syncLocks();
    }
  }

  async function submit(sheet: Shelf, row: Listing, action: Intent["action"], amount: number) {
    if (signal.aborted || session.ordering || dirty || refreshing || current !== sheet || sheet.readOnly) return;
    session.ordering = true;
    setFeedback(say("正在复核请求…", "Checking the request…"));
    syncLocks();
    try {
      const number=await request({ shop, buyer, key: row.key, action, quantity: amount }, { cycle: sheet.cycle, unit: row.price });
      if (!signal.aborted) {
        setFeedback(number?say(`待 GM 审批 ${number} · 可在「待批订单」查询。`,`Pending GM approval ${number} · Look it up under Pending orders.`)
          :say("请求流程已结束。请查看货架或私聊确认结果。", "Request finished. Check the shelf or your whispers for the result."));
        if (!lookup.hidden) void lookupOrders();
      }
    } catch (error) {
      if (!signal.aborted) {
        setFeedback([say("未能完成商店请求。", "Could not complete the shop request."), reason(error)].filter(Boolean).join(" "), true);
      }
    } finally {
      session.ordering = false;
      if (signal.aborted) release();
      else void refresh();
    }
  }

  function renderRow(sheet: Shelf, row: Listing) {
    const side = tab;
    const li = el("li");
    li.dataset.shopKey = row.key;
    li.dataset.shopState = row.state;
    const state = availability(row, sheet, side);
    const detail = el("div");
    detail.dataset.shopDetail = "";
    const name = button(row.name, () => {
      if (detailKey !== row.key) {
        const old = list.querySelector('[data-shop-action="detail"][aria-expanded="true"]');
        old?.setAttribute("aria-expanded", "false");
        const panel = old?.closest("[data-shop-key]")?.querySelector<HTMLElement>("[data-shop-detail]");
        if (panel) panel.hidden = true;
      }
      detailKey = detailKey === row.key ? undefined : row.key;
      detail.hidden = detailKey !== row.key;
      name.setAttribute("aria-expanded", String(!detail.hidden));
    }, rows.signal);
    name.dataset.shopAction = "detail";
    detail.hidden = detailKey !== row.key;
    name.setAttribute("aria-expanded", String(!detail.hidden));
    const summary = el("div");
    summary.className = "shop-row-summary";
    const unit = el("strong", unitText(row));
    unit.dataset.shopUnit = "";
    summary.append(name, unit);
    const meta = el("p", `${categoryText(row.category)} · ${state}`);
    meta.className = "shop-row-meta";
    const description = el("p", row.description || say("暂无描述。", "No description available."));
    description.className = "shop-description";
    const facts = el("dl");
    for (const [label, value] of [
      [say("分类", "Category"), categoryText(row.category)],
      [say("单价", "Unit price"), unitText(row)],
      [say("施法者等级（CL）", "Caster level (CL)"), row.cl > 0 ? String(row.cl) : "—"],
      [say("库存与状态", "Stock and status"), state]
    ]) facts.append(el("dt", label), el("dd", value));
    detail.append(facts, description);
    li.append(summary, meta);

    const action = side === "buy" && (row.state === "buy" || row.state === "probe") ? row.state :
      side === "sell" && row.state === "sell" ? row.state : undefined;
    if (action) {
      const actions = el("div");
      actions.className = "shop-row-actions";
      const input = el("input");
      const total = el("output");
      const parseAmount = () => quantity.safeParse(action === "probe" ? 1 : input.valueAsNumber);
      const allowed = (amount: number) => action === "probe" ||
        (row.remaining === undefined || amount <= row.remaining) && (row.category!=="wand" || amount===1) &&
        Number.isSafeInteger(row.price*amount) && row.price*amount<=Math.min(1e11,side==="sell"?sheet.purchaseLimit:sheet.balance);
      const probe=sheet.mode==="gm"?say("申请询货","Request stock"):say(`询货 (${sheet.chance}%)`,`Check (${sheet.chance}%)`);
      const send = button(action === "probe" ? probe : tabText(side), () => {
        const amount = parseAmount();
        if (!send.disabled && amount.success && allowed(amount.data)) void submit(sheet, row, action, amount.data);
      }, rows.signal);
      send.dataset.shopAction = action;
      const sync = () => {
        const amount = parseAmount();
        const locked = sheet.readOnly || (side === "sell" && !sheet.buyback) || session.ordering || dirty || !!refreshing;
        send.disabled = locked || !amount.success || !allowed(amount.data);
        input.disabled = locked;
        if (action === "probe") return;
        if (!amount.success) total.textContent = say("请输入有效的正整数数量。", "Enter a valid positive whole quantity.");
        else if (!allowed(amount.data)) total.textContent = say("请检查库存、余额或单笔上限。魔杖请逐件交易。", "Check stock, funds or transaction limit. Trade wands individually.");
        else total.textContent = say(`总价：${gold(row.price * amount.data)}`, `Total: ${gold(row.price * amount.data)}`);
      };
      if (action !== "probe") {
        input.type = "number";
        input.min = "1";
        input.step = "1";
        if (row.remaining !== undefined) input.max = String(row.remaining);
        input.value = counts[side].get(row.key) ?? "1";
        input.dataset.shopQuantity = "";
        total.dataset.shopTotal = "";
        listen(input, "input", () => { counts[side].set(row.key, input.value); sync(); }, rows.signal);
        actions.append(field(say("数量", "Qty"), input), total);
      }
      syncRows.push(sync);
      actions.append(send);
      li.append(actions);
    }
    li.append(detail);
    return li;
  }

  function draw() {
    tabButtons.forEach((control, index) => control.setAttribute("aria-pressed", String(tabs[index] === tab)));
    heading.textContent = current?.name || say("商店", "Shop");
    readOnly.hidden = !current?.readOnly;
    balance.textContent = current ? say(`角色余额：${gold(current.balance)}`, `Character balance: ${gold(current.balance)}`) : "";
    limit.textContent = current && tab === "sell" ? (current.buyback ?
      say(`单笔回收上限：${gold(current.purchaseLimit)}`, `Merchant purchase limit per order: ${gold(current.purchaseLimit)}`) :
      say("本店不回收物品。", "This shop does not buy back items.")) : "";
    method.textContent = current && tab === "buy" ?
      say(`询货方式：${inquiryMode(current)}`, `Stock inquiries: ${inquiryMode(current)}`) : "";
    let maxPrice = Infinity;
    let valid = true;
    if (price.value.trim()) {
      try { maxPrice = copper(price.value); }
      catch { valid = false; }
    }
    price.setAttribute("aria-invalid", String(!valid));
    priceError.hidden = valid;
    const sheet = current;
    const matches = sheet && valid ? filterShelf(sheet[tab], search.value, category.value as Category | "", maxPrice) : [];
    columns.hidden = !matches.length;
    page = Math.max(0, Math.min(page, Math.ceil(matches.length / pageSize) - 1));
    const start = page * pageSize;
    const end = Math.min(matches.length, start + pageSize);
    rows.abort();
    rows = new AbortController();
    syncRows = [];
    list.replaceChildren(...(sheet ? matches.slice(start, end).map(row => renderRow(sheet, row)) : []));
    pager.hidden = !current || !valid;
    count.textContent = matches.length ? `${start + 1}–${end} / ${matches.length}` : say("没有匹配的物品。", "No matching items.");
    previous.disabled = page === 0;
    next.disabled = end >= matches.length;
    syncLocks();
  }

  const relevant = (id: unknown) => id === shop || id === buyer;
  watchContentPacks(() => { void refresh(); }, signal);
  const actorChanged = (actor?: object) => { if (actor && "id" in actor && relevant(actor.id)) void refresh(); };
  const itemChanged = (item: foundry.documents.Item) => { if (!item.parent || relevant(item.parent.id)) void refresh(); };
  const settingChanged = (setting: {key: string}) => {
    if (setting.key.startsWith("pf1-reborn.")) void refresh();
  };
  const chatChanged = (m:LabMessage) => {
    if (!lookup.hidden && m.isContentVisible && m.whisper.includes(game.user.id) &&
        (m.getFlag(scope,"marketStanding")===true || m.getFlag(scope,"marketReceipt"))) void lookupOrders();
  };
  const hookIds: [string, unknown][] = [
    ["updateActor", Hooks.on("updateActor", actorChanged)], ["deleteActor", Hooks.on("deleteActor", actorChanged)],
    ["createItem", Hooks.on("createItem", itemChanged)], ["updateItem", Hooks.on("updateItem", itemChanged)],
    ["deleteItem", Hooks.on("deleteItem", itemChanged)],
    ["createSetting", Hooks.on("createSetting", settingChanged)],
    ["updateSetting", Hooks.on("updateSetting", settingChanged)],
    ["deleteSetting", Hooks.on("deleteSetting", settingChanged)],
    ["createChatMessage", Hooks.on("createChatMessage",chatChanged)], ["deleteChatMessage", Hooks.on("deleteChatMessage",chatChanged)],
    ["updateUser", Hooks.on("updateUser", () => { void refresh(); })]
  ];
  signal.addEventListener("abort", () => {
    for (const [event, id] of hookIds) if (typeof id === "number") Hooks.off(event, id);
    rows.abort();
    root.replaceChildren();
  }, { once: true });
  draw();
  return refresh();
}
