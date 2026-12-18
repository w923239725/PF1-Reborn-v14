import { canonicalLanguage, localeRecord } from "../content/locale";
import { refreshHud } from "../hud/dock";
import { report, scope } from "../lab/authority";
import { preferences } from "../preferences";
import { appearanceChoices, extensionSkinId } from "../sdk/skin";
import { openStyle, savePalette } from "../sdk/style";
import { resetKeys } from "./keys";
import { clientUX, fullGM, read, say, setupState, write } from "./settings";

const esc = (s: string) => foundry.utils.escapeHTML(s);
const allowed = () => game.ready && game.socket.connected && fullGM();
let busy = false;
let resetBusy = false;

function newWorld() {
  const world = game as typeof game & {journal?: Iterable<unknown>};
  return ![...game.actors, ...game.items, ...game.combats].length && !game.messages.size &&
    !Array.from(world.journal ?? []).length && !Array.from(game.scenes).some(scene => Array.from(scene.tokens).length > 0);
}

function firstGM() {
  const nominated = game.users.get(game.settings.get(scope, "labGM"));
  if (nominated?.active && fullGM(nominated)) return nominated.id;
  return [...game.users.values()].filter(user => user.active && fullGM(user)).map(user => user.id).sort()[0];
}

const pane = (contents: string) => `<div class="reborn-ux-pane">${contents}</div>`;
const choice = (key: string, title: string, values: Record<string, string>, selected: unknown) =>
  `<label>${title}<select name="${key}">${Object.entries(values).map(([value, name]) =>
    `<option value="${esc(value)}"${value === selected ? " selected" : ""}>${esc(name)}</option>`).join("")}</select></label>`;

async function wizard(auto = false) {
  if (busy || !allowed() || auto && (read(setupState) !== "" || firstGM() !== game.user.id || !newWorld())) return;
  busy = true;
  const title = say("PF1 Reborn · 快速配置", "PF1 Reborn · Quick setup");
  try {
    const codes = new Map([["", say("跟随 Foundry", "Follow Foundry")], ["cn", "简体中文"], ["en", "English"],
      ["zh-TW", "繁體中文"], ["ja", "日本語"]]);
    const locales = game.settings.get(scope, "locales");
    const priorLanguage = canonicalLanguage(read("contentLanguage"));
    for (const raw of [...(localeRecord(locales) ? Object.keys(locales) : []), priorLanguage]) {
      const code = canonicalLanguage(raw);
      if (code && !codes.has(code)) codes.set(code, code);
    }
    const names = {
      theme: Object.fromEntries(Object.entries(appearanceChoices("theme")).map(([id, name]) =>
        [id, extensionSkinId(id) ? name : game.i18n.localize(name)])),
      contentLanguage: Object.fromEntries(codes),
      settlement: {chat: say("聊天卡复核后结算", "Review in chat before applying"), auto: say("自动结算", "Automatic settlement")},
      loadMode: {off: say("关闭", "Off"), light: say("轻量", "Light"), strict: say("严格", "Strict")},
      timeMode: {narrative:say("轻量叙事","Narrative"),strict:say("严格模拟","Strict simulation")},
      autoTracker: {on: say("开启", "On"), off: say("关闭", "Off")}
    };
    const keys = Object.keys(names) as (keyof typeof names)[];
    const before = new Map(keys.map(key => [key, read(key)]));
    // An unavailable module may register again later.
    const originalTheme = before.get("theme");
    if (extensionSkinId(originalTheme) && !Object.hasOwn(names.theme, originalTheme)) {
      Object.defineProperty(names.theme, originalTheme, {value: say("保留当前主题", "Keep current theme"), enumerable: true});
    }
    const decision: {dismiss: boolean} = {dismiss: false};
    const result = await foundry.applications.api.DialogV2.input({
      window: {title}, rejectClose: false, ok: {label: say("应用配置", "Apply setup")},
      content: pane(`
        <p>${say("主题和内容语言仅影响本客户端；其余设置影响本世界。",
          "Theme and content language affect this client; the other settings affect this world.")}</p>
        <div class="reborn-ux-actions"><button type="button" data-table="light">${say("轻量团规","Light preset")}</button>
        <button type="button" data-table="strict">${say("严格团规","Strict preset")}</button></div>
        ${choice("theme", say("配色", "Color scheme"), names.theme, originalTheme === "legacy" ? "parchment" : originalTheme)}
        ${choice("contentLanguage", say("内容语言", "Content language"), names.contentLanguage, priorLanguage ?? "")}
        ${choice("settlement", say("结算", "Settlement"), names.settlement, before.get("settlement"))}
        ${choice("loadMode", say("负重", "Encumbrance"), names.loadMode, before.get("loadMode"))}
        ${choice("timeMode", say("时间", "Time"), names.timeMode, before.get("timeMode"))}
        ${choice("autoTracker", say("新遭遇自动追踪", "Automatically track new encounters"), names.autoTracker,
          before.get("autoTracker") === true ? "on" : "off")}
        <div class="reborn-ux-actions">
          <button type="button" data-ux-skip>${say("暂时跳过", "Skip for now")}</button>
          <button type="button" data-ux-dismiss>${say("不再提示", "Don’t ask again")}</button>
        </div>`),
      render: (_, dialog) => {
        for (const mode of ["light","strict"]) dialog.element.querySelector(`[data-table="${mode}"]`)?.addEventListener("click",()=>{
          dialog.element.querySelector<HTMLSelectElement>("[name=loadMode]")!.value=mode;
          dialog.element.querySelector<HTMLSelectElement>("[name=timeMode]")!.value=mode==="light"?"narrative":"strict";
        });
        const native = dialog as typeof dialog & {close(options: {animate: false}): Promise<unknown>};
        for (const [selector, dismiss] of [["[data-ux-skip]", false], ["[data-ux-dismiss]", true]] as const) {
          dialog.element.querySelector(selector)?.addEventListener("click", () => {
            decision.dismiss = dismiss;
            void native.close({animate: false}).catch(report);
          });
        }
      }
    });
    if (!allowed()) return;
    if (decision.dismiss) { await write(setupState, "dismissed"); return; }
    if (!result) return;
    const values = keys.map(key => {
      const choice = result[key];
      if (typeof choice !== "string" || !Object.hasOwn(names[key], choice)) throw new Error("Invalid setup choice");
      return [key, key === "autoTracker" ? choice === "on" : choice] as const;
    });
    const unchanged = () => values.every(([key]) => Object.is(read(key), before.get(key)));
    if (!unchanged()) {
      ui.notifications.warn(say("设置已变动，请重开向导后再应用。", "Settings changed. Reopen setup before applying."));
      return;
    }
    for (const [key, value] of values) {
      if (!allowed() || !Object.is(read(key), before.get(key))) throw new Error("Setup changed while saving");
      if (!Object.is(before.get(key), value)) await write(key, value);
    }
    if (allowed()) await write(setupState, "complete");
  } finally { busy = false; }
}

function resetOrders() {
  const prefix = `pf1-reborn.hud-order.v1:${JSON.stringify([game.world.id, game.user.id]).slice(0, -1)},`;
  for (let i = localStorage.length - 1; i >= 0; i--) {
    const key = localStorage.key(i);
    if (key?.startsWith(prefix)) localStorage.removeItem(key);
  }
}

async function reset(resetBars: () => Promise<void>) {
  if (resetBusy) return;
  resetBusy = true;
  try {
    if (!await foundry.applications.api.DialogV2.confirm({
      window: {title: say("重置客户端偏好", "Reset client preferences")}, rejectClose: false,
      content: pane(`<p>${say("恢复本系统的界面、内容语言、快捷键和动作条布局（含钉选项）。不会修改世界设置。",
        "Restore system display, content language, shortcuts, and action bar layouts (including pinned slots). World settings are unchanged.")}</p>`)
    })) return;
    const client = new Map<string, string | boolean | number>();
    for (const p of preferences) if (p.scope === "client") {
      if (p.key === "customPalette") {
        if (game.settings.settings.has(`${scope}.${p.key}`)) await savePalette(p.initial);
      } else client.set(p.key, p.initial);
    }
    for (const [key, value] of Object.entries({...clientUX, contentLanguage: ""})) client.set(key, value);
    for (const [key, value] of client) {
      if (game.settings.settings.has(`${scope}.${key}`) && !Object.is(read(key), value)) await write(key, value);
    }
    if (game.settings.settings.has(`${scope}.sheetWidgets`)) await game.settings.set(scope,"sheetWidgets",{});
    await resetKeys();
    resetOrders();
    await resetBars();
    refreshHud();
    ui.notifications.info(say("已重置客户端偏好和布局。", "Client preferences and layout reset."));
  } finally { resetBusy = false; }
}

export function initSetup(actions: {openParty: () => void; resetBars: () => Promise<void>}) {
  Hooks.on("ready", () => { void wizard(true).catch(report); });
  const hooks = Hooks as typeof Hooks & {
    on(event: "renderSettings" | "renderSettingsConfig", fn: (app: unknown, html: HTMLElement) => void): void;
  };
  hooks.on("renderSettings", (_, html) => install(html));
  hooks.on("renderSettingsConfig", (_, html) => install(html));
  function install(html: HTMLElement) {
    if (!html?.querySelector || html.querySelector(".reborn-ux-settings")) return;
    const area = html.ownerDocument.createElement("section");
    area.className = "reborn-ux-settings";
    area.setAttribute("aria-label", "PF1 Reborn");
    const add = (key: string, title: string, run: () => void | Promise<void>) => {
      const button = html.ownerDocument.createElement("button");
      button.type = "button"; button.dataset.rebornUx = key; button.textContent = title;
      button.addEventListener("click", () => { void Promise.resolve().then(run).catch(report); });
      area.append(button);
    };
    if (fullGM()) add("quick-setup", say("PF1 快速配置", "PF1 quick setup"), () => wizard());
    add("style", game.i18n.localize("Reborn.Style.title"), openStyle);
    add("reset", say("重置 PF1 客户端偏好", "Reset PF1 client preferences"), () => reset(actions.resetBars));
    add("party", say("团队经济管理面板", "Party Economy Manager"), actions.openParty);
    (html.querySelector(".settings-sidebar, .window-content") ?? html).append(area);
  }
}
