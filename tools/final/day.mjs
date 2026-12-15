/**
 * 剧本 3（开发临时世界；两端保持同一 import URL，逐条 await，勿重放失败的写操作）。
 * GM: splitLoot() → preparePurchase()
 * PC: preparePurchase() → requestPurchase()
 * GM: reviewPurchase() → settleRace()
 * PC: verifyPurchase(赢家名字)（来自 GM settleRace() 的 winner）
 * GM: prepareCraft() → scheduleCraft() → jumpEffects() → jumpCraft() → jumpRest() → retryRest()
 *
 * 资产见同目录 assets.mjs。造物缺项是 GM 模拟裁定（missing=1），
 * 焰织保有 craftArms 与羽落术记录；只有界面显示理由框才填写。
 */

const SYSTEM = "pf1-reborn";
const WIZARD = "焰织", OTHER = "铁誓", CHEST = "宝箱", SHOP = "商店";
const GEM = "宝石", STOCK = "月石", ARMOR = "精制布甲 +1", SUMMON = "风灵剑士";
const PRODUCT = "精制布甲 +2（Cushioned）";
const REASON = "焰织有羽落术记录；本次回放由 GM 模拟缺少 feather fall（羽落术）一项前置，按 +5 DC 处理。";
const TIDE_WELL = "封板 · 潮井";
const PRICE = 1234, COST = 200000, DAY = 86400;
const e = key => game.i18n.localize(`Reborn.Economy.${key}`);
const t = key => game.i18n.localize(`Reborn.Time.${key}`);
const text = el => (el?.textContent ?? "").trim();
const copy = value => JSON.parse(JSON.stringify(value));
const canonical = value => Array.isArray(value) ? value.map(canonical) :
  value && typeof value === "object" ?
    Object.fromEntries(Object.keys(value).sort().map(key => [key, canonical(value[key])])) : value;
const same = (a, b) => JSON.stringify(canonical(a)) === JSON.stringify(canonical(b));

export async function coldAudit(save=false) {
  const key=`final-replay:${game.world.id}:${game.user.id}`;
  const scenes=game.scenes.filter(s=>s.name.startsWith("封板 · "));
  assert(game.world.id==="reborn-lab" && scenes.length===2,"只核对回放世界");
  const actors=[...new Set([...scenes.flatMap(s=>s.tokens.map(t=>t.actor)),...[WIZARD,OTHER,CHEST,SHOP].map(actor)])];
  const data=canonical({
    time:game.time.worldTime,
    party:Object.fromEntries(actors.map(a=>[a.uuid,{hp:{...a.system.hp},wallet:a.system.wallet,books:a.system.spellSlots,
      inventory:Object.fromEntries(a.items.map(i=>[i.id,[i.name,i.system.quantity,i.system.product?.charges,i.system.reserved]]))}])),
    log:Object.fromEntries(game.combats.filter(c=>scenes.includes(c.scene)).map(c=>[c.id,c.getFlag(SYSTEM,"events")])),
    reports:Object.fromEntries(game.journal.filter(j=>j.visible && j.name.startsWith("遭遇战报")).map(j=>
      [j.id,Object.fromEntries(j.pages.map(p=>[p.id,p.text.content]))]))
  });
  const digest=async value=>[...new Uint8Array(await crypto.subtle.digest("SHA-256",new TextEncoder().encode(JSON.stringify(value))))]
    .map(n=>n.toString(16).padStart(2,"0")).join("");
  const hash=await digest(data);
  if(save)sessionStorage.setItem(key,hash);
  else {
    expect(hash,sessionStorage.getItem(key),"冷重载前后数据摘要");
    sessionStorage.removeItem(key);
  }
  return {hash,party:await digest(data.party),actors:actors.length,clock:data.time,reports:Object.keys(data.reports).length};
}

function assert(ok, message) {
  if (!ok) throw new Error(message);
}

function expect(actual, expected, message) {
  assert(same(actual, expected), `${message}：预期 ${JSON.stringify(expected)}，读到 ${JSON.stringify(actual)}`);
}

function one(list, message) {
  assert(list.length === 1, `${message}（找到 ${list.length} 条，须恰好一条）`);
  return list[0];
}

function actor(name) {
  const a = game.actors.getName(name);
  assert(a && !a.isToken && [...game.actors].filter(v => v.name === name).length === 1, `缺少唯一世界角色「${name}」`);
  return a;
}

function session(role) {
  assert(game.ready && game.system.id === SYSTEM && game.socket.connected, "须在已连接的 PF1 Reborn 世界内运行");
  const gm = game.users.get(game.settings.get(SYSTEM, "labGM"));
  assert(gm?.active && gm.isGM, "指定 GM 未上线");
  if (role === "gm") {
    assert(game.user.id === gm.id && game.i18n.lang === "cn", "须由指定的中文 GM 执行");
  } else {
    assert(!game.user.isGM && game.i18n.lang === "en" && actor(WIZARD).testUserPermission(game.user, "OWNER"),
      "须由持有焰织 OWNER 权限的英文 PC 执行");
  }
  return gm;
}

const money = ({ pp, gp, sp, cp }) => pp * 1000 + gp * 100 + sp * 10 + cp;
const coins = a => money(a.system.wallet);
const gear = (a, name) => [...a.items].filter(i => i.type === "gear" && (name === undefined || i.name === name));
const qty = (a, name) => gear(a, name).reduce((sum, i) => sum + i.system.quantity, 0);
const available = a => gear(a).filter(i => i.system.quantity > 0 && !i.system.reserved && !i.system.equipped);
const balances = () => Object.fromEntries([WIZARD, OTHER, CHEST, SHOP].map(name => [name, coins(actor(name))]));
const total = values => Object.values(values).reduce((sum, cp) => sum + cp, 0);
const isVisible = el => el?.isConnected && el.getClientRects().length > 0;
const ready = el => isVisible(el) && !el.matches(":disabled,[aria-disabled=true]");
const find = (root, selector) => [...(root?.querySelectorAll(selector) ?? [])].find(isVisible);
const noticeNodes = () => document.querySelectorAll(
  "#notifications .notification, #ui-notifications .notification, .notification[data-type]");
let running = false, purchase, approval, crafting;

async function step(label, role, perform, allowed = []) {
  assert(!running, "此页的上一项回放尚未结束");
  running = true;
  const end = performance.now() + 9500;
  const notices = [];
  const seen = new WeakMap([...noticeNodes()].map(node => [node, text(node)]));
  const scan = () => {
    for (const node of noticeNodes()) {
      const message = text(node);
      if (!message || seen.get(node) === message) continue;
      seen.set(node, message);
      notices.push({ message, error: node.matches(".error,[data-type=error],[data-level=error]") });
    }
  };
  const observer = new MutationObserver(scan);
  observer.observe(document.body, { childList: true, subtree: true, characterData: true, attributes: true });
  const checkUI = () => {
    scan();
    const failure = notices.find(n => n.error && !allowed.some(v => n.message.includes(v)));
    assert(!failure, failure?.message);
  };
  const until = async (why, probe) => {
    while (performance.now() < end) {
      checkUI();
      const found = await probe();
      checkUI();
      if (found) return found;
      await new Promise(resolve => setTimeout(resolve, 45));
    }
    throw new Error(`超时：${why}${notices.length ? `；通知：${notices.map(n => n.message).join(" / ")}` : ""}`);
  };
  const read = async (why, promise) => {
    let timer;
    try {
      return await Promise.race([promise, new Promise((_, reject) => {
        timer = setTimeout(() => reject(new Error(`超时：${why}`)), Math.max(0, end - performance.now()));
      })]);
    } finally {
      clearTimeout(timer);
    }
  };
  try {
    const gm = session(role);
    const result = await perform({ until, read, gm, notice: (message, error = false) =>
      notices.some(n => (!error || n.error) && n.message.includes(message)) });
    checkUI();
    return result;
  } catch (error) {
    throw new Error(`${label}：${error.message}`, { cause: error });
  } finally {
    observer.disconnect();
    running = false;
  }
}

function click(node, label = text(node)) {
  assert(ready(node), `不能点击「${label}」：控件未显示或被禁用`);
  node.click();
}

function dialogs() {
  return [...new Set([...document.querySelectorAll(".reborn-battle,.reborn-route")]
    .map(node => node.closest("dialog,.dialog-v2")).filter(isVisible))];
}

async function nextDialog(ctx, trigger, title, action = "ok") {
  const previous = dialogs();
  click(trigger);
  return ctx.until(`等待 DialogV2「${title}」`, () => dialogs().find(node =>
    !previous.includes(node) && text(node.querySelector(".window-title")) === title &&
    node.querySelector(`button[data-action="${action}"]`)));
}

const submit = (dialog, action = "ok") => dialog.querySelector(`button[data-action="${action}"]`);
const quoteText = dialog => text(dialog.querySelector("[data-quote],.reborn-route"));

function form(dialog) {
  const f = submit(dialog)?.form;
  assert(f instanceof HTMLFormElement, "DialogV2 的 OK 按钮未关联原生表单");
  return f;
}

function fill(dialog, name, value) {
  const field = form(dialog).elements.namedItem(name);
  assert((field instanceof HTMLInputElement || field instanceof HTMLSelectElement) && !field.disabled, `缺少可写字段 ${name}`);
  if (field.type === "checkbox") {
    if (field.checked !== value) click(field, name);
    expect(field.checked, value, name);
  } else {
    field.value = String(value);
    field.dispatchEvent(new Event("input", { bubbles: true }));
    field.dispatchEvent(new Event("change", { bubbles: true }));
    expect(field.value, String(value), name);
  }
}

function button(dialog, action = "ok") {
  if (action === "ok") assert(form(dialog).checkValidity(), "DialogV2 表单未通过原生校验");
  const b = submit(dialog, action);
  assert(ready(b), "确认已关闭或不可提交");
  return b;
}

function includesAll(value, parts, label) {
  for (const part of parts) assert(value.includes(part), `${label}缺少「${part}」，实际：${value}`);
}

async function sidebar(ctx, tab, selector) {
  const panel = () => find(document, selector);
  if (panel()) return panel();
  const nav = await ctx.until(`等待侧栏 ${tab} 页签`, () => find(document,
    `#sidebar-tabs [data-tab="${tab}"], #sidebar [data-action="tab"][data-tab="${tab}"], #sidebar [data-action="activateTab"][data-tab="${tab}"]`));
  click(nav, tab);
  return ctx.until(`等待侧栏 ${tab}`, panel);
}

const actorDirectory = ctx => sidebar(ctx, "actors", "#actors, #actor-directory, .actor-directory");

async function sheetButton(ctx, a, key) {
  const control = () => find(a.sheet?.element, `[data-economy="${key}"]`);
  if (!isVisible(a.sheet?.element)) {
    const dir = await actorDirectory(ctx);
    const id = CSS.escape(a.id);
    const name = await ctx.until(`等待角色目录「${a.name}」条目（如在文件夹中，请先展开）`, () => {
      const row = find(dir, `:is([data-entry-id="${id}"],[data-document-id="${id}"],[data-uuid="Actor.${id}"])`);
      return find(row, "[data-action=activateEntry],[data-action=renderDocument],a.entry-name,.entry-name :is(a,button),.document-name :is(a,button)") ??
        find(row, ".entry-name,.document-name") ?? row;
    });
    click(name, a.name);
  }
  const sheet=await ctx.until(`等待「${a.name}」打开`,()=>isVisible(a.sheet?.element) && a.sheet.element);
  sheet.querySelector('[data-compact-action="show-full"]')?.click();
  const tools=sheet.querySelector('[data-dashboard-panel="tools"]');
  if(tools)tools.open=true;
  return ctx.until(`等待「${a.name}」的 ${key} 按钮`, () => ready(control()) && control());
}

async function ledger(ctx) {
  const pack = game.packs.get("world.rebornledger");
  if (!pack) return [];
  const doc = await ctx.read("读取 GM 流水文档", pack.getDocument("RebornLedger0001"));
  if (!doc) return [];
  const entries = doc.getFlag(SYSTEM, "economyV1");
  assert(Array.isArray(entries), "受限流水旗标缺失");
  return copy(entries);
}

async function baseline(ctx) {
  const log = await ledger(ctx);
  assert(log.every(row => ["done", "undone"].includes(row.phase)), "流水已有未完成交易，须先人工核对");
  return log;
}

async function booked(ctx, before, count) {
  return ctx.until(`等待 ${count} 笔已完成、完整回读的流水`, async () => {
    const log = await ledger(ctx);
    expect(log.slice(0, before.length), before, "既有流水");
    const added = log.slice(before.length);
    assert(added.length <= count, `流水意外新增 ${added.length} 笔`);
    return added.length === count && added.every(row => row.phase === "done" && row.gm === ctx.gm.id &&
      row.cursor === row.steps.length) && added;
  });
}

function walletSteps(row, expected) {
  const steps = row.steps.filter(v => v.kind === "wallet");
  expect(steps.length, Object.keys(expected).length, "流水钱包笔数");
  expect(Object.fromEntries(steps.map(v => [v.actor, money(v.after) - money(v.before)])), expected, "流水钱包变化（cp）");
  for (const v of steps) expect(coins(game.actors.get(v.actor)), money(v.after), "流水钱包与角色文档");
}

function itemSteps(row, name, expected) {
  const steps = row.steps.filter(v => v.kind === "item");
  expect(steps.length, Object.keys(expected).length, "流水物品笔数");
  for (const v of steps) {
    const doc = game.actors.get(v.actor)?.items.get(v.id);
    expect(doc?.name, name, "流水物品名称");
    expect({ name: doc?.name, img: doc?.img, system: doc?.toObject().system }, v.after, "流水物品与嵌入文档");
    expect(v.after.system.quantity - (v.before?.system.quantity ?? 0), expected[v.actor], "流水物品数量变化");
  }
  expect(new Set(steps.map(v => v.actor)).size, steps.length, "流水物品涉及角色数");
}

/** GM：通过宝箱的平均分赃界面，核对 561cp、2 颗/人，余 1cp、1 颗。 */
export async function splitLoot() {
  return step("平均分赃", "gm", async ctx => {
    const chest = actor(CHEST), wizard = actor(WIZARD), other = actor(OTHER);
    assert(chest.type === "npc" && !chest.hasPlayerOwner && chest.system.venue === "loot" &&
      wizard.type === "character" && other.type === "character", "宝箱/分赃角色类型或权限不符");
    const gem = one(available(chest), "宝箱可分物品");
    expect([coins(chest), gem.name, gem.system.quantity], [1123, GEM, 5], "初始宝箱");
    const before = balances(), gems = [qty(wizard, GEM), qty(other, GEM)], log = await baseline(ctx);
    const dlg = await nextDialog(ctx, await sheetButton(ctx, chest, "split"), e("split"));
    for (const field of form(dlg).querySelectorAll('input[type="checkbox"][name^="p"]')) {
      fill(dlg, field.name, [`p${wizard.id}`, `p${other.id}`].includes(field.name));
    }
    expect([...form(dlg).querySelectorAll('input[name^="p"]:checked')].map(f => f.name).sort(),
      [`p${wizard.id}`, `p${other.id}`].sort(), "分赃选择");
    const terms = [CHEST, WIZARD, OTHER, GEM, "5.61 gp", `${e("each")} 2`, `${e("remainder")} 1 cp`, `${e("remainder")} 1`];
    if (dlg.querySelector("[data-quote]")) {
      includesAll(quoteText(dlg), terms, "分赃预览");
      click(button(dlg));
    } else {
      const review = await nextDialog(ctx, button(dlg), e("confirm"), "yes");
      includesAll(quoteText(review), terms, "分赃确认");
      click(button(review, "yes"));
    }
    const [row] = await booked(ctx, log, 1);
    walletSteps(row, { [chest.id]: -1122, [wizard.id]: 561, [other.id]: 561 });
    itemSteps(row, GEM, { [chest.id]: -4, [wizard.id]: 2, [other.id]: 2 });
    const after = balances();
    expect(after, { ...before, [CHEST]: 1, [WIZARD]: before[WIZARD] + 561, [OTHER]: before[OTHER] + 561 }, "分赃后余额");
    expect([qty(chest, GEM), qty(wizard, GEM), qty(other, GEM)], [1, gems[0] + 2, gems[1] + 2], "分赃后宝石");
    return { ledger: row.id, before, after };
  });
}

function stockQuote() {
  const shop = actor(SHOP);
  assert(shop.type === "npc" && !shop.hasPlayerOwner && shop.system.venue === "shop" &&
    shop.testUserPermission(game.user, "OBSERVER"), "商店类型、用途或观察权不符");
  const item = one(available(shop), "商店可购库存");
  expect([item.name, item.system.price, item.system.quantity], [STOCK, PRICE, 1], "最后一件月石");
  assert(item.testUserPermission(game.user, "OBSERVER"), "当前用户无月石观察权");
  return { shop: shop.id, item: item.id, name: item.name, stock: 1, quantity: 1, price: PRICE,
    revision: item._stats.modifiedTime ?? 0 };
}

function buyerState(name) {
  const a = actor(name);
  return { cp: coins(a), quantity: qty(a, STOCK) };
}

function orderText(value, buyer) {
  includesAll(value, [`${buyer} ← ${SHOP}`, `${STOCK} × 1 · 12.34 gp`], "购买确认");
}

const orderOf = m => m.getFlag(SYSTEM, "purchase");

function newRequests(prior, gm, stock) {
  return [...game.messages].filter(m => {
    const order = orderOf(m), author = m.author;
    return !prior.has(m.id) && order?.shop === stock.shop && order.item === stock.item &&
      order.buyer === actor(WIZARD).id && author && !author.isGM && !m.blind &&
      m.whisper.includes(gm.id) && m.whisper.includes(author.id);
  });
}

function verifyQuote(pending) {
  expect(stockQuote(), pending.stock, "库存确认快照");
  expect(buyerState(pending.buyer), pending.before, "待确认购买者余额及背包");
  orderText(quoteText(pending.dialog), pending.buyer);
}

/** 双端各调用：打开并停在未提交的同一件月石报价，兼容手动/内联流程。 */
export async function preparePurchase() {
  const gmSide = game.user.isGM;
  return step("准备购买确认", gmSide ? "gm" : "pc", async ctx => {
    assert(!purchase, "此页已有购买回放状态");
    const buyer = gmSide ? OTHER : WIZARD;
    const a = actor(buyer), stock = stockQuote(), before = buyerState(buyer);
    assert(a.type === "character" && before.cp >= PRICE, `${buyer} 须是有足额余额的角色`);
    if (gmSide) assert(!a.system.build && !a.hasPlayerOwner, "铁誓须为 GM 控制的手填角色");
    const prior = new Set([...game.messages].map(m => m.id));
    let dialog = await nextDialog(ctx, await sheetButton(ctx, a, "shop"), e("shop"));
    const option = one([...form(dialog).elements.namedItem("stock").options].filter(o =>
      text(o) === `${SHOP} · ${STOCK} × 1 · 12.34 gp`), "月石 UI 报价");
    fill(dialog, "stock", option.value);
    fill(dialog, "quantity", 1);
    const action = dialog.querySelector("[data-quote]") ? "ok" : "yes";
    if (action === "yes") dialog = await nextDialog(ctx, button(dialog), e("order"), "yes");
    const pending = { buyer, stock, before, prior, dialog, action };
    verifyQuote(pending);
    button(dialog, action);
    purchase = pending;
    return { buyer, stock, confirmation: action };
  });
}

/** PC：提交申请，验证私聊原始报价，且未扣款、未出库。 */
export async function requestPurchase() {
  return step("PC 申请购买", "pc", async ctx => {
    assert(purchase?.buyer === WIZARD && !purchase.request, "PC 须先 preparePurchase，且只申请一次");
    verifyQuote(purchase);
    click(button(purchase.dialog, purchase.action));
    const message = await ctx.until("等待购买私聊申请文档", () => {
      const matches = newRequests(purchase.prior, ctx.gm, purchase.stock).filter(m => m.author.id === game.user.id);
      assert(matches.length <= 1, "PC 创建了重复申请");
      return matches[0];
    });
    expect(orderOf(message), { ...purchase.stock, buyer: actor(WIZARD).id }, "PC 聊天原始报价");
    expect(stockQuote(), purchase.stock, "仅申请不出库");
    expect(buyerState(WIZARD), purchase.before, "仅申请不扣款");
    purchase.request = message.id;
    return { request: message.id, stock: purchase.stock };
  });
}

/** GM：打开 PC 聊天审批，证明原始申请与仍开着的 GM 确认来自同一库存快照。 */
export async function reviewPurchase() {
  return step("GM 打开聊天审批", "gm", async ctx => {
    assert(purchase?.buyer === OTHER && !approval, "GM 须先 preparePurchase，且审批不能已经打开");
    verifyQuote(purchase);
    const message = await ctx.until("等待 PC 新申请同步到 GM", () => {
      const matches = newRequests(purchase.prior, ctx.gm, purchase.stock);
      assert(matches.length <= 1, "有多个并发 PC 申请，无法认定唯一对手");
      return matches[0];
    });
    expect(orderOf(message), { ...purchase.stock, buyer: actor(WIZARD).id }, "两端库存 ID、数量、单价与 modifiedTime");
    assert(actor(WIZARD).testUserPermission(message.author, "OWNER"), "申请人不再拥有焰织 OWNER 权限");
    await sidebar(ctx, "chat", "#chat, #chat-log, .chat-sidebar");
    const trigger = await ctx.until("等待指定私聊卡的审核按钮", () => find(document,
      `[data-message-id="${CSS.escape(message.id)}"] [data-economy="approve"]`));
    const dialog = await nextDialog(ctx, trigger, e("approve"), "yes");
    orderText(quoteText(dialog), WIZARD);
    verifyQuote(purchase);
    button(dialog, "yes");
    approval = { dialog, message: message.id };
    return { request: message.id, stock: purchase.stock };
  });
}

/** GM：同一 JS 轮次点击两份确认，核对真冲突、唯一成交、库存与双方金钱守恒。 */
export async function settleRace() {
  return step("同轮竞争成交", "gm", async ctx => {
    assert(purchase?.buyer === OTHER && approval && !purchase.request, "须先在 GM 端打开两份确认");
    const log = await baseline(ctx), before = balances(), pc = buyerState(WIZARD);
    assert(pc.cp >= PRICE, "焰织现在无足额余额，不能构成有效竞争");
    verifyQuote(purchase);
    const message = game.messages.get(approval.message);
    assert(message, "原审批消息不存在");
    expect(orderOf(message), { ...purchase.stock, buyer: actor(WIZARD).id }, "点击前两端快照");
    orderText(quoteText(approval.dialog), WIZARD);
    const own = button(purchase.dialog, purchase.action), chat = button(approval.dialog, "yes");
    own.click();
    chat.click();
    const [row] = await booked(ctx, log, 1);
    await ctx.until("等待两份确认关闭及落败交易的真实冲突通知",
      () => !isVisible(purchase.dialog) && !isVisible(approval.dialog) && ctx.notice(e("Conflict"), true));
    assert(!row.request || row.request === message.id, "成交对应了无关申请");
    const winner = row.request ? WIZARD : OTHER, loser = winner === WIZARD ? OTHER : WIZARD;
    const shop = actor(SHOP), winnerActor = actor(winner), loserActor = actor(loser);
    walletSteps(row, { [shop.id]: PRICE, [winnerActor.id]: -PRICE });
    itemSteps(row, STOCK, { [shop.id]: -1, [winnerActor.id]: 1 });
    expect(qty(winnerActor, STOCK), (winner === WIZARD ? pc : purchase.before).quantity + 1, "赢家月石");
    expect(qty(loserActor, STOCK), (loser === WIZARD ? pc : purchase.before).quantity, "输家月石");
    expect(shop.items.get(purchase.stock.item)?.system.quantity, 0, "原库存归零");
    const after = balances();
    expect(after, { ...before, [SHOP]: before[SHOP] + PRICE, [winner]: before[winner] - PRICE }, "并发购买后余额");
    expect(total(after), total(before), "买卖铜币守恒");
    const result = { request: message.id, receipt: row.id, winner, before, after };
    purchase = undefined;
    approval = undefined;
    return result;
  }, [e("Conflict")]);
}

/** PC：传入 GM 读到的赢家名字，回读自己的钱包、月石和商店零库存。 */
export async function verifyPurchase(winner) {
  return step("PC 回读成交结果", "pc", async ctx => {
    assert(purchase?.request && purchase.buyer === WIZARD, "PC 须先完成 requestPurchase");
    assert([WIZARD, OTHER].includes(winner), "须传入 settleRace() 返回的 winner");
    const message = game.messages.get(purchase.request);
    assert(message, "找不到原 PC 申请");
    expect(orderOf(message), { ...purchase.stock, buyer: actor(WIZARD).id }, "结果回读时的原申请");
    await ctx.until("等 PC 收到商店原月石库存归零", () =>
      actor(SHOP).items.get(purchase.stock.item)?.system.quantity === 0);
    const expected = winner === WIZARD ?
      { cp: purchase.before.cp - PRICE, quantity: purchase.before.quantity + 1 } : purchase.before;
    const state = await ctx.until("等 PC 钱包与月石读数配对", () => {
      const present = buyerState(WIZARD);
      return same(present, expected) && present;
    });
    const receipt = { request: purchase.request, before: purchase.before, after: state, won: winner === WIZARD };
    purchase = undefined;
    return receipt;
  });
}

function wizard() {
  const a = actor(WIZARD), levels = a.system.build?.steps;
  assert(a.type === "character" && a.hasPlayerOwner && levels?.length === 10 && levels.every(v => v.job === "wizard"),
    "焰织须为有玩家 OWNER 的 10 级正式法师");
  return a;
}

function currentJobs(log, id) {
  return [...new Map(log.filter(r => r.phase === "done" && r.job?.actor === id).map(r => [r.job.id, r.job])).values()];
}

function verifyDesign(dialog, fields) {
  for (const [name, value] of Object.entries(fields)) {
    expect(form(dialog).elements.namedItem(name)?.value, String(value), `造物表单 ${name}`);
  }
}

function verifyCraftQuote(value, terms) {
  includesAll(value, terms, "Cushioned 升级报价");
  assert(!["craftArms", "casterLevel", "masterwork"].some(key => value.includes(e(key))),
    "造物报价出现专长、施法等级或基底例外；不得特批");
}

/** GM：通过制作与升级入口填写工作台，停在设计表单，不发生扣款。 */
export async function prepareCraft() {
  return step("准备 Cushioned 升级", "gm", async ctx => {
    assert(!crafting, "此页已有未提交排程");
    const a = wizard(), old = one(gear(a, ARMOR), "待升级精制布甲"), s = old.system, r = s.product?.recipe;
    assert(s.kind === "armor" && !s.equipped && !s.reserved && r, "布甲必须未穿戴、未预留且带已有配方");
    expect([s.price, s.quantity, r.kind, r.base, r.cl, r.enhancement, r.equivalent, r.fixed, r.component],
      [115500, 1, "armor", 15500, 3, 1, 0, 0, 0], "旧布甲和配方");
    assert(a.system.build.steps.some(v => v.feats.includes("craftArms")) ||
      [...a.items].some(i => i.type === "feat" && i.system.contentId === "craftArms"), "焰织资产缺少 craftArms");
    const levelOne = a.system.spellSlots["wizard-1"];
    assert(levelOne?.known?.includes("feather-fall") ||
      [...a.items].some(i => i.type === "spell" && i.system.contentId === "feather-fall"),
    "焰织资产缺少羽落术记录；缺一前置只能由 GM 模拟");
    const log = await baseline(ctx), before = balances(), start = Math.floor(game.time.worldTime / DAY);
    assert(before[WIZARD] >= COST, "造物余额不足 2000gp");
    assert(!currentJobs(log, a.id).some(j => ["queued", "working", "paused"].includes(j.state) || j.day >= start),
      "焰织已有会干扰此排程的制作记录");
    const first = await nextDialog(ctx, await sheetButton(ctx, a, "craft"), e("craft"));
    fill(first, "kind", "armor");
    fill(first, "original", old.id);
    fill(first, "book", "wizard");
    const design = await nextDialog(ctx, button(first), `${e("craft")} · ${e("armor")}`);
    const fields = { name: PRODUCT, cl: 6, enhancement: 2, equivalent: 0,
      fixed: 1000, missing: 1, component: 0, material: "none", units: 1, start };
    for (const [name, value] of Object.entries(fields)) fill(design, name, value);
    const terms = [PRODUCT, `${e("market")} 5155.00 gp`, `${e("prior")} 1155.00 gp`,
      `${e("difference")} 4000.00 gp`, `${e("cost")} 2000.00 gp`, "32 h · DC 16", `${e("start")} ${start}`];
    const inline = !!design.querySelector("[data-quote]");
    if (inline) verifyCraftQuote(quoteText(design), terms);
    verifyDesign(design, fields);
    button(design);
    expect(balances(), before, "未排程前余额");
    expect(old.system.quantity, 1, "未排程前布甲");
    crafting = { design, inline, old: old.id, before, log, start, terms, fields };
    return { original: old.id, start, deltaCp: 400000, costCp: COST, hours: 32, dc: 16 };
  });
}

function verifyJob(job, hours, reason = job.reason) {
  const a = wizard(), old = a.items.get(job.original?.id), r = job.recipe, q = job.quote;
  assert(reason === "" || reason === REASON, "造物流水裁定理由不是空值或本次羽落术模拟");
  assert(Array.isArray(q.exceptions) && !["craftArms", "casterLevel", "masterwork"].some(key => q.exceptions.includes(key)),
    "造物流水含专长、施法等级或基底特批");
  expect([job.actor, job.name, job.hours, job.state, job.check, job.result, r.kind, r.book, r.base, r.cl,
    r.enhancement, r.equivalent, r.fixed, r.missing, r.spell, q.market, q.prior, q.delta, q.cost, q.hours, q.dc, job.reason],
  [a.id, PRODUCT, hours, hours ? "working" : "queued", undefined, undefined, "armor", "wizard", 15500, 6,
    2, 0, 100000, 1, "", 515500, 115500, 400000, COST, 32, 16, reason], "造物流水");
  expect([old?.name, old?.system.price, old?.system.quantity, old?.system.reserved, old?.system.equipped,
    old?.system.product?.recipe?.enhancement], [ARMOR, 115500, 0, job.id, false, 1], "已预留、尚未升级的原布甲");
  expect(qty(a, PRODUCT), 0, "不得提前生成升级成品");
}

async function submitCraftDesign(ctx, c) {
  const previous = dialogs();
  click(button(c.design));
  return ctx.until("等待造物理由框、预付确认或内联排程流水", async () => {
    const fresh = dialogs().filter(dialog => !previous.includes(dialog));
    if (fresh.length) {
      const dialog = one(fresh, "造物下一界面");
      const title = text(dialog.querySelector(".window-title"));
      if (!title) return false;
      if (title === e("exception")) return submit(dialog)?.form ? { exception: dialog } : false;
      if (title === e("schedule") && !c.inline) return submit(dialog, "yes") ? { review: dialog } : false;
      throw new Error(`非预期造物界面「${title}」，未确认预付`);
    }
    if (c.inline && !isVisible(c.design)) {
      const live = await ledger(ctx);
      if (live.length > c.log.length) return { direct: true };
    }
    return false;
  });
}

/** GM：按实际界面提交；理由框若出现才填写，核对 0/32h、预留和 2000gp。 */
export async function scheduleCraft() {
  return step("排程并预付", "gm", async ctx => {
    assert(crafting, "须先 prepareCraft");
    const c = crafting, a = wizard();
    expect(Math.floor(game.time.worldTime / DAY), c.start, "排程仍在当日");
    expect(balances(), c.before, "确认前未扣款");
    expect(await baseline(ctx), c.log, "确认前流水");
    verifyDesign(c.design, c.fields);
    if (c.inline) verifyCraftQuote(quoteText(c.design), c.terms);
    const outcome = await submitCraftDesign(ctx, c);
    let reason = "", review = outcome.review;
    if (outcome.exception) {
      verifyCraftQuote(text(outcome.exception.querySelector(".reborn-battle p")), c.terms);
      fill(outcome.exception, "reason", REASON);
      reason = REASON;
      if (c.inline) click(button(outcome.exception));
      else review = await nextDialog(ctx, button(outcome.exception), e("schedule"), "yes");
    }
    if (review) {
      verifyCraftQuote(quoteText(review), c.terms);
      if (reason) includesAll(quoteText(review), [reason], "预付确认");
      click(button(review, "yes"));
    }
    const [row] = await booked(ctx, c.log, 1);
    assert(row.job && row.steps.length === 2, "排程须只含一次预付和一次原件预留");
    expect(row.job.original?.id, c.old, "预留物品 ID");
    expect([row.job.start, row.job.day], [c.start, null], "起始日及未开工");
    verifyJob(row.job, 0, reason);
    walletSteps(row, { [a.id]: -COST });
    itemSteps(row, ARMOR, { [a.id]: -1 });
    const after = balances();
    expect(after, { ...c.before, [WIZARD]: c.before[WIZARD] - COST }, "预付后余额");
    crafting = undefined;
    return { job: row.job.id, receipt: row.id, before: c.before, after, hours: row.job.hours, reason: row.job.reason };
  });
}

const timerRows = a => a.system.timed.entries;
const summons = () => game.settings.get(SYSTEM, "summons");
const tokenOf = r => game.scenes.get(r.scene)?.tokens.get(r.token);

function daily(a) {
  const s = a.toObject().system;
  return copy({ lastRest: s.lastRest, hp: s.hp.value, temp: s.hp.temp, slots: s.spellSlots, pools: s.extensions.pools });
}

function clockState() {
  return copy({ timers: [...game.actors].map(a => [a.id, timerRows(a)]),
    summons: summons().map(row => [row, tokenOf(row)?.uuid ?? null]) });
}

async function clock(ctx, from, delta, selected, rest, verifyPreview) {
  assert(Number.isSafeInteger(from) && from >= 0, "世界时钟须为非负整数秒");
  const to = from + delta;
  const initiative = () => [...game.combats].map(c => [c.id, c.round, c.turn]);
  const turns = initiative();
  const dir = await actorDirectory(ctx);
  const trigger = await ctx.until("等待世界时间推进按钮", () => find(dir, "[data-reborn=clock]"));
  const dlg = await nextDialog(ctx, trigger, `${t("title")} · ${from}s`);
  if ([6, 60, 600, 3600, 28800, DAY].includes(delta)) fill(dlg, "jump", delta);
  else {
    fill(dlg, "jump", "set");
    fill(dlg, "absolute", to);
  }
  for (const key of ["effects", "summons", "craft", "rest"]) fill(dlg, key, selected.includes(key));
  if (rest) {
    const target = form(dlg).elements.namedItem(`a${rest.id}`);
    const details = target?.closest("details");
    assert(details, "世界时间面板未列出焰织休息选项");
    if (!details.open) click(details.querySelector("summary"));
    for (const field of details.querySelectorAll('input[type="checkbox"][name^="a"]')) {
      fill(dlg, field.name, field === target);
    }
    expect([...details.querySelectorAll('input:checked')].map(f => f.name), [`a${rest.id}`], "休息仅选焰织");
  }
  const review = await nextDialog(ctx, button(dlg), t("preview"), "yes");
  const summary = quoteText(review);
  includesAll(summary, [`${from}s → ${to}s`, ...["effects", "summons", "craft"].map(key =>
    `${selected.includes(key) ? "✓" : "—"} ${t(key)}`)], "跳时确认");
  expect(summary.split("\n").filter(line => line.startsWith(`${t("rest")} · `)).length, rest ? 1 : 0, "预览休息人数");
  verifyPreview(summary);
  expect(game.time.worldTime, from, "确认前世界时钟");
  click(button(review, "yes"));
  await ctx.until("世界时间确认关闭并同步目标秒数", () => !isVisible(review) && game.time.worldTime === to);
  expect(initiative(), turns, "世界时钟跳过不推进先攻");
  return to;
}

function replayJob(log, a, hours) {
  const job = one(currentJobs(log, a.id).filter(j => j.name === PRODUCT && ["queued", "working"].includes(j.state)), "当前升级工单");
  verifyJob(job, hours);
  return job;
}

/** GM：+600s，仅到期效果和按秒召唤，回读角色、场景棋子和登记。 */
export async function jumpEffects() {
  return step("十分钟：效果及召唤", "gm", async ctx => {
    const a = wizard(), other = actor(OTHER), from = game.time.worldTime;
    const log = await baseline(ctx), job = replayJob(log, a, 0), before = balances();
    expect(job.start, Math.floor(from / DAY), "待推进工单为当日排程");
    const timer = one(timerRows(a), "焰织预先登记的计时效果");
    assert(timer.kind === "spell" && timer.key === "heroism" && timer.end >= from && timer.end <= from + 600,
      "焰织须有剩余 0–600 秒的英雄气概计时记录");
    const scene = game.scenes.getName(TIDE_WELL), template = actor(SUMMON);
    assert(scene && [...game.scenes].filter(s => s.name === TIDE_WELL).length === 1, `缺少唯一场景「${TIDE_WELL}」`);
    const summon = one(summons().filter(r => r.owner === other.id && r.template === template.id && r.scene === scene.id),
      "潮井中铁誓登记的风灵剑士");
    const token = tokenOf(summon);
    const remaining = summon.expiry.time - from;
    assert(token && summon.expiry.mode === "seconds" && Number.isFinite(remaining) && remaining >= 0 && remaining <= 30 &&
      token.name === SUMMON && !token.actorLink &&
      token.actorId === summon.template && token.getFlag(SYSTEM, "summon") === summon.key &&
      ![...game.combats].some(c => c.turns.some(p => p.token?.uuid === token.uuid)),
    "风灵剑士须剩 0–30 秒、为登记的独立棋子且已退出先攻");
    const lower = [...scene.levels].sort((a, b) => a.elevation.bottom - b.elevation.bottom)[0];
    assert(lower, "潮井资产缺少下层");
    expect([token.x, token.y, token.elevation, token.level], [900, 700, 0, lower.id], "风灵剑士冲锋结束位置（潮井下层）");
    const ds = [daily(a), daily(other)];
    const to = await clock(ctx, from, 600, ["effects", "summons"], null, summary =>
      includesAll(summary, [`${WIZARD}:`, SUMMON], "效果与召唤预览"));
    await ctx.until("焰织效果、实际棋子与召唤登记全部消失", () =>
      timerRows(a).length === 0 && !tokenOf(summon) && !summons().some(r => r.key === summon.key));
    await ctx.until("跳时完成通知", () => ctx.notice(t("done")));
    expect(await baseline(ctx), log, "只结算效果与召唤不写制作流水");
    expect([daily(a), daily(other)], ds, "只结算效果与召唤不休息/不退法术位");
    expect(balances(), before, "十分钟跳时不动钱");
    verifyJob(job, 0);
    return { from, to, expired: timer.id, summon: summon.token, hours: 0, balances: before };
  });
}

/** GM：+259200s，仅造物；核对三笔进度、终检待定，无成品、扣款或自动休息。 */
export async function jumpCraft() {
  return step("三天：仅造物", "gm", async ctx => {
    const a = wizard(), other = actor(OTHER), from = game.time.worldTime;
    const log = await baseline(ctx), job = replayJob(log, a, 0), before = balances();
    const ds = [daily(a), daily(other)], world = clockState();
    const firstDay = Math.max(job.start, Math.floor(from / DAY) + Number(from % DAY > DAY - 8 * 3600));
    const to = await clock(ctx, from, 3 * DAY, ["craft"], null, summary => {
      const work = summary.split("\n").filter(line => /: \+\d+h(?: · |$)/.test(line));
      expect(work, [`${WIZARD} · ${PRODUCT}: +24h · ${t("check")}`], "仅目标造物推进并停在终检");
    });
    const added = await booked(ctx, log, 3);
    await ctx.until("等待终检移交提示", () => ctx.notice(t("hold")));
    for (const [index, row] of added.entries()) {
      expect([row.job?.id, row.job?.day, row.job?.hours, row.job?.check, row.steps.length],
        [job.id, firstDay + index, (index + 1) * 8, undefined, 0], "每日 8 小时进度（无写角色步骤）");
    }
    verifyJob(added.at(-1).job, 24, job.reason);
    expect([daily(a), daily(other)], ds, "跨三个午夜未恢复法术位、HP 或每日资源");
    expect(clockState(), world, "仅造物未动效果及召唤");
    expect(balances(), before, "造物推进不重复扣款");
    return { from, to, job: job.id, hours: 24, required: 32, finalCheck: "pending", balances: before };
  });
}

async function restJump(retry) {
  return step(retry ? "一小时：重复休息" : "显式休息", "gm", async ctx => {
    const a = wizard(), other = actor(OTHER), from = game.time.worldTime;
    const log = await baseline(ctx), job = replayJob(log, a, 24), before = balances();
    const d = daily(a), otherDaily = daily(other), world = clockState(), delta = retry ? 3600 : 6;
    const spent = Object.values(a.system.spellSlots).reduce((sum, row) => sum + row.spent.length, 0);
    if (retry) {
      assert(d.lastRest !== null && from === d.lastRest, "须紧接第一次显式休息再尝试");
    } else {
      assert(d.lastRest === null || from + delta - d.lastRest >= DAY, "焰织尚未满足每日休息间隔");
    }
    let recovery;
    const to = await clock(ctx, from, delta, ["rest"], a, summary => {
      const line = summary.split("\n").find(v => v.startsWith(`${t("rest")} · ${WIZARD}:`));
      assert(line, "休息确认缺少焰织");
      if (retry) includesAll(line, [t("early")], "24 小时防重复提示");
      else {
        includesAll(line, [`HP ${d.hp} →`, `${t("slots")} ${spent}`], "显式休息预览");
        const hp = line.match(/HP -?\d+ → (-?\d+)/);
        assert(hp, "休息预览缺少可核对的恢复后 HP");
        recovery = Number(hp[1]);
        assert(recovery >= d.hp && recovery <= d.hp + 10, "休息预览 HP 不符合 10 级自然治疗");
      }
    });
    await ctx.until("等待跳时完成通知", () => ctx.notice(t("done")));
    const expected = copy(d);
    if (!retry) {
      expected.lastRest = to;
      expected.hp = recovery;
      for (const row of Object.values(expected.slots)) row.spent = [];
      for (const pool of Object.values(expected.pools)) if (pool.refresh === "rest") pool.spent = 0;
    }
    expect(daily(a), expected, retry ? "重复休息未再次恢复，也未重置 lastRest" : "恢复后 HP、已用位、每日池及 lastRest");
    expect(daily(other), otherDaily, "未选择的铁誓不恢复");
    expect(await baseline(ctx), log, "两次休息尝试均不写造物流水");
    expect(clockState(), world, "休息不动效果及召唤");
    expect(balances(), before, "休息不动钱");
    verifyJob(job, 24);
    return { from, to, lastRest: expected.lastRest, hp: expected.hp, spentBefore: spent, skipped: retry, balances: before };
  });
}

/** GM：+6s 并明确只选择焰织休息，核对恢复。 */
export async function jumpRest() {
  return restJump(false);
}

/** GM：+3600s，再选焰织，验证 24 小时提示和无额外恢复。 */
export async function retryRest() {
  return restJump(true);
}
