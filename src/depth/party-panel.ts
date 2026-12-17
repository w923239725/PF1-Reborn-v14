import { skills } from "../character/skills";
import { checkGM, scope } from "../lab/authority";
import { LabError } from "../lab/settlement";
import { applyAppearance } from "../sdk/skin";
import type { CampChoice, PartyRow } from "./contract";
import { callParty, camp, party, undoCamp } from "./party";
import { inviteParty } from "./party-invites";
import { roster } from "../quarter/state";
import { openDepth } from "./panel";
import { oneShotRollHint } from "./service";

type Session = { close: () => void; focus?: () => void };
type Pick = "call" | "camp";
let active: Session | undefined;

const chinese = () => /^(cn|zh)([-_]|$)/i.test(game.i18n.lang);
const say = (zh: string, en: string) => chinese() ? zh : en;

function authorized() {
  try {
    checkGM();
    const user = game.user;
    return game.ready &&
      (user.role ?? game.data.users.find(entry => entry._id === user.id)?.role) === CONST.USER_ROLES.GAMEMASTER;
  } catch {
    return false;
  }
}

export async function openParty(): Promise<void> {
  if (!authorized()) {
    active?.close();
    ui.notifications.warn(say("只有当前指定的在线正式 GM 可以打开队伍面板。", "Only the designated, connected full GM can open the party panel."));
    return;
  }
  if (active) {
    active.focus?.();
    return;
  }

  const session: Session = active = { close: () => close() };
  const { id: user } = game.user, { id: world } = game.world;
  const lifetime = new AbortController(), { signal } = lifetime;
  let dialog: foundry.applications.api.DialogV2 | undefined;
  let root: HTMLElement | undefined;
  let opening = true, closing = false, busy = false;
  const release = () => {
    if (active === session && signal.aborted && !opening && !closing && !busy) active = undefined;
  };
  const dispose = () => {
    if (root) {
      root.hidden = true;
      root.replaceChildren();
    }
    session.focus = undefined;
    lifetime.abort();
    release();
  };
  const closeNative = async () => {
    try { await dialog?.close({ animate: false }); }
    catch { /* The private contents have already been removed. */ }
    finally { closing = false; release(); }
  };
  const close = () => {
    if (signal.aborted) return;
    closing = true;
    dispose();
    if (!opening) void closeNative();
  };
  const guard = () => {
    if (signal.aborted) return false;
    if (authorized() && game.user.id === user && game.world.id === world) return true;
    close();
    return false;
  };
  const theme = () => {
    if (!guard() || !root) return;
    applyAppearance(root);
  };
  try {
    const setting = ({ key }: { key: string }) => {
      if (key === `${scope}.labGM`) guard();
      if (key === `${scope}.theme`) theme();
    };
    const userChanged = () => { guard(); };
    const hooks: [string, unknown][] = [
      ["createSetting", Hooks.on("createSetting", setting)],
      ["updateSetting", Hooks.on("updateSetting", setting)],
      ["deleteSetting", Hooks.on("deleteSetting", setting)],
      ["updateUser", Hooks.on("updateUser", userChanged)],
      ["userConnected", Hooks.on("userConnected", userChanged)]
    ];
    const socket = game.socket as typeof game.socket & {
      on?(event: "disconnect", listener: () => void): void;
      off?(event: "disconnect", listener: () => void): void;
    };
    signal.addEventListener("abort", () => {
      for (const [event, id] of hooks) if (typeof id === "number") Hooks.off(event, id);
      if (socket.on && socket.off) socket.off("disconnect", close);
    }, { once: true });
    if (socket.on && socket.off) socket.on("disconnect", close);
    window.addEventListener("focus", theme, { signal });
    document.addEventListener("visibilitychange", theme, { signal });
    dialog = new foundry.applications.api.DialogV2({
      window: { title: say("队伍面板", "Party panel"), resizable: true },
      position: { width: Math.min(1150, Math.floor(window.innerWidth * .95)) },
      content: '<section class="reborn-party" data-party-panel data-pf1-theme></section>',
      modal: false,
      buttons: [{ action: "close", label: say("关闭", "Close"), type: "button" }]
    });
    dialog.addEventListener("close", dispose, { signal, once: true });
    await dialog.render({ force: true });
    if (!guard()) return;
    const panel = dialog.element.querySelector<HTMLElement>("[data-party-panel]");
    if (!panel) throw new Error("Missing party panel");
    root = panel;
    theme();
    const focus = mount(panel, signal, guard, theme, () => busy, value => { busy = value; release(); });
    if (guard()) {
      const native = dialog as typeof dialog & { bringToFront?: () => void };
      session.focus = () => {
        if (!guard()) return;
        native.bringToFront?.();
        focus();
      };
      dialog.setPosition({ left: null, top: null });
      focus();
    }
  } catch {
    if (!signal.aborted) {
      close();
      ui.notifications.error(say("无法打开队伍面板。", "Could not open the party panel."));
    }
  } finally {
    opening = false;
    if (closing) await closeNative();
    release();
  }
}

function mount(
  root: HTMLElement, signal: AbortSignal, guard: () => boolean, theme: () => void,
  busy: () => boolean, setBusy: (value: boolean) => void
) {
  const doc = root.ownerDocument;
  const el = <K extends keyof HTMLElementTagNameMap>(tag: K, text = "") => {
    const node = doc.createElement(tag);
    node.textContent = text;
    return node;
  };
  const mark = <T extends HTMLElement>(node: T, part: string, value = "") => {
    node.setAttribute(`data-party-${part}`, value);
    return node;
  };
  const button = (action: string, label: string) => {
    const node = mark(el("button", label), "action", action);
    node.type = "button";
    return node;
  };
  const field = (name: string, input: HTMLElement) => {
    const node = el("label");
    const label = el("span", name);
    if (input.matches('input[type="checkbox"]')) node.append(input, label);
    else node.append(label, input);
    return node;
  };
  const group = (title: string) => {
    const node = el("fieldset");
    node.append(el("legend", title));
    return node;
  };
  const checkbox = (part: string, value: string) => {
    const node = mark(el("input"), part, value);
    node.type = "checkbox";
    return node;
  };

  const refresh = button("refresh", say("刷新", "Refresh"));
  const toolbar = mark(el("div"), "actions");
  toolbar.append(refresh);
  const status = mark(el("p"), "status");
  status.setAttribute("role", "status");
  const matrix = mark(el("div"), "matrix");
  matrix.tabIndex = 0;
  matrix.setAttribute("role", "region");
  matrix.setAttribute("aria-label", say("队伍矩阵（可横向滚动）", "Party matrix (scrolls horizontally)"));
  const table = mark(el("table"), "table");
  const header = table.createTHead().insertRow();
  const picks = ["call", "camp"] as const;
  const pickNames = { call: say("点名", "Call"), camp: say("扎营", "Camp") };
  const excluded: Record<Pick, Set<string>> = { call: new Set(), camp: new Set() };
  const all = { call: checkbox("select-all", "call"), camp: checkbox("select-all", "camp") };
  for (const key of picks) {
    const th = el("th");
    th.scope = "col";
    all[key].setAttribute("aria-label", key === "call"
      ? say("选择所有可点名角色", "Select all eligible characters for the roll")
      : say("选择所有可扎营角色", "Select all camp-eligible characters"));
    th.append(field(pickNames[key], all[key]));
    header.append(th);
  }
  const saves = [
    ["fort", say("强韧", "Fortitude")], ["ref", say("反射", "Reflex")], ["will", say("意志", "Will")]
  ] as const;
  for (const label of [
    say("角色", "Character"), "HP", "AC", ...saves.map(([, label]) => label),
    say("察觉", "Perception"), say("察言观色", "Sense Motive"), say("先攻", "Initiative"),
    say("负重", "Load"), say("语言", "Languages"), say("感官", "Senses"), say("状态", "State"),
    say("生存", "Survival")
  ]) {
    const th = el("th", label);
    th.scope = "col";
    header.append(th);
  }
  const body = table.createTBody();
  matrix.append(table);
  const empty = mark(el("p", say("没有可用的玩家角色。", "No player characters available.")), "empty");

  const calls = group(say("队伍点名", "Party roll call"));
  const check = mark(el("select"), "field", "key");
  const keys = new Set<string>();
  const options = (label: string, values: ReadonlyArray<readonly [string, string]>) => {
    const group = el("optgroup");
    group.label = label;
    for (const [key, name] of values) {
      const option = el("option", name);
      option.value = key;
      keys.add(key);
      group.append(option);
    }
    check.append(group);
  };
  options(say("技能", "Skills"), skills.map(skill => [skill.id, chinese() ? skill.cn : skill.en] as const));
  options(say("豁免", "Saving throws"), saves);
  check.value = "perception";
  const dc = mark(el("input"), "field", "dc");
  dc.type = "number";
  dc.min = "1";
  dc.max = "99";
  dc.step = "1";
  const blind = checkbox("field", "blind");
  blind.checked = true;
  const roll = button("call", say("GM 代投（仅本机）", "GM rolls (local only)"));
  const invite = button("invite", say("邀请玩家自投", "Invite players to roll"));
  const callFields = mark(el("div"), "fields");
  callFields.append(field(say("技能或豁免", "Skill or save"), check),
    field(say("DC（1–99，可空）", "DC (1–99, optional)"), dc));
  const publicHint = mark(el("p", say(
    "GM 代投公开汇总；玩家自投只私聊一位在线角色持有者，待 GM 核准后才公开总值（DC 私密；不耗一次性加值）。非公开角色不可选。",
    "GM rolls publish a summary. Player rolls go by whisper to one online owner; only the total becomes public after GM approval. The DC stays private and one-use bonuses are not spent. Non-public characters cannot be selected."
  )), "public-warning");
  publicHint.id = "pf1-party-public-warning";
  blind.setAttribute("aria-describedby", publicHint.id);
  const callControls = mark(el("div"), "actions");
  callControls.append(field(say("暗骰（仅本机）", "Blind roll (local only)"), blind), roll, invite);
  calls.append(callFields, callControls, publicHint);

  const result = mark(el("div"), "result");
  result.setAttribute("role", "status");

  const camping = group(say("全队扎营 · 8 小时", "Party camp · 8 hours"));
  const care = checkbox("field", "care");
  const watch = mark(el("input"), "field", "watch");
  watch.type = "text";
  watch.maxLength = 200;
  const rest = button("camp", say("开始扎营", "Start camp"));
  const undo = button("undo-camp", say("撤回最近一次扎营", "Undo last camp"));
  const campControls = mark(el("div"), "actions");
  campControls.append(rest, undo);
  camping.append(field(say("长期照料", "Long-term care"), care),
    field(say("守夜排班（最多 200 字符）", "Watch schedule (up to 200 characters)"), watch), campControls);
  root.append(toolbar, status, matrix, empty, calls, result, camping);

  let rows: PartyRow[] = [];
  let version=0;
  let read = false;
  const controls = new Map<string, { call: HTMLInputElement; camp: HTMLInputElement; depth: HTMLButtonElement }>();
  const eligible = (row: PartyRow, key: Pick) => key === "call" ? blind.checked || row.public === true : row.canCamp === true;
  const selected = (row: PartyRow, key: Pick) => eligible(row, key) && !excluded[key].has(row.actor.id);

  function updateControls() {
    const locked = busy();
    root.dataset.partyBusy = String(locked);
    refresh.disabled = locked;
    calls.disabled = camping.disabled = locked;
    publicHint.hidden = blind.checked;
    roll.textContent = blind.checked ? say("GM 代投（仅本机）", "GM rolls (local only)") : say("GM 代投并公开", "GM rolls and posts publicly");
    roll.disabled = !rows.some(row => selected(row, "call"));
    invite.hidden = blind.checked;
    invite.disabled = blind.checked || roll.disabled;
    rest.disabled = !rows.some(row => selected(row, "camp"));
    for (const key of picks) {
      const count = rows.filter(row => eligible(row, key)).length;
      const checked = rows.filter(row => selected(row, key)).length;
      all[key].checked = count > 0 && checked === count;
      all[key].indeterminate = checked > 0 && checked < count;
      all[key].disabled = locked || !count;
    }
    for (const row of rows) {
      const inputs = controls.get(row.actor.id);
      if (!inputs) continue;
      for (const key of picks) {
        inputs[key].checked = selected(row, key);
        inputs[key].disabled = locked || !eligible(row, key);
      }
      inputs.call.title = eligible(row, "call") ? "" : say("非公开角色", "Non-public character");
      inputs.camp.title = eligible(row, "camp") ? "" : say("当前不可扎营", "Cannot camp right now");
      inputs.depth.disabled = locked;
    }
  }
  function drawRows() {
    const focused = doc.activeElement?.closest<HTMLElement>("[data-party-actor]");
    const previous = focused?.dataset.partyActor;
    const part = (doc.activeElement as HTMLElement | null)?.dataset.partyPick;
    controls.clear();
    body.replaceChildren(...rows.map(row => {
      const tr = mark(el("tr"), "actor", row.actor.id);
      const call = checkbox("pick", "call"), camp = checkbox("pick", "camp");
      for (const [key, input] of [["call", call], ["camp", camp]] as const) {
        input.setAttribute("aria-label", `${pickNames[key]}: ${row.name}`);
        tr.insertCell().append(input);
      }
      const name = el("th", row.name);
      name.scope = "row";
      tr.append(name);
      for (const value of [
        row.hp, row.ac, ...saves.map(([key]) => row.saves[key]), row.perception, row.senseMotive,
        row.initiative, row.load, row.languages, row.senses, row.state
      ]) tr.insertCell().textContent = value == null || value === "" ? "—" : String(value);
      const depth = button("depth", say("打开", "Open"));
      depth.setAttribute("aria-label", say(`打开 ${row.name} 的生存面板`, `Open survival panel for ${row.name}`));
      tr.insertCell().append(depth);
      controls.set(row.actor.id, { call, camp, depth });
      return tr;
    }));
    empty.hidden = !read || rows.length > 0;
    updateControls();
    if (previous !== undefined) {
      const inputs = controls.get(previous);
      const next = inputs?.[part === "call" || part === "camp" ? part : "depth"];
      (next && !next.disabled ? next : matrix).focus({ preventScroll: true });
    }
  }
  function message(text: string, error = false) {
    status.textContent = text;
    status.dataset.partyError = String(error);
  }
  function renderRoster() {
    if (!guard()) return;
    theme();
    try {
      rows = party();
      version=roster().version;
      read = true;
    } catch {
      rows = [];
      read = false;
      message(say("无法读取队伍名单，请刷新重试。", "Could not read the party roster. Try refreshing."), true);
    }
    if (guard()) drawRows();
  }
  function targets(key: Pick) {
    const ids = rows.filter(row => selected(row, key)).map(row => row.actor.id);
    if (!ids.length) return null;
    const latest = new Map(party().map(row => [row.actor.id, row]));
    if (!guard()) return null;
    if (version!==roster().version || ids.some(id => {
      const row = latest.get(id);
      return !row || !eligible(row, key);
    })) {
      message(say("队伍资格已更改，请核对名单后重试。", "Party eligibility changed. Review the roster and try again."), true);
      return null;
    }
    return ids;
  }
  async function run(work: () => Promise<void>, failure: string, reload = true) {
    if (!guard() || busy()) return;
    const pending = say("处理中…", "Working…");
    const focused = doc.activeElement as HTMLElement | null;
    setBusy(true);
    updateControls();
    message(pending);
    try {
      await work();
    } catch (error) {
      if (guard()) message(error instanceof LabError ? game.i18n.localize(`Reborn.Lab.${error.code}`) : failure, true);
    } finally {
      setBusy(false);
      if (guard()) {
        if (status.textContent === pending) message("");
        if (reload) {
          renderRoster();
          if (doc.activeElement === doc.body && focused && root.contains(focused)) {
            (focused.matches(":disabled") ? matrix : focused).focus({ preventScroll: true });
          }
        } else updateControls();
      }
    }
  }

  for (const key of picks) all[key].addEventListener("change", () => {
    if (!guard() || busy()) return;
    for (const row of rows) if (eligible(row, key)) {
      if (all[key].checked) excluded[key].delete(row.actor.id);
      else excluded[key].add(row.actor.id);
    }
    updateControls();
  }, { signal });
  body.addEventListener("change", event => {
    const input = event.target as HTMLInputElement;
    const key = input.dataset.partyPick;
    const id = input.closest<HTMLElement>("[data-party-actor]")?.dataset.partyActor;
    if (!guard() || busy() || (key !== "call" && key !== "camp") || !id || controls.get(id)?.[key] !== input || input.disabled) return;
    if (input.checked) excluded[key].delete(id);
    else excluded[key].add(id);
    updateControls();
  }, { signal });
  body.addEventListener("click", event => {
    const trigger = (event.target as HTMLElement).closest<HTMLButtonElement>("[data-party-action=depth]");
    const id = trigger?.closest<HTMLElement>("[data-party-actor]")?.dataset.partyActor;
    if (!id || controls.get(id)?.depth !== trigger) return;
    void run(async () => {
      const row = party().find(row => row.actor.id === id);
      if (!guard()) return;
      if (row) await openDepth(row.actor);
      else {
        message(say("此角色已不在队伍中。", "This character is no longer in the party."), true);
        renderRoster();
      }
    }, say("无法打开角色的生存面板。", "Could not open the character’s survival panel."), false);
  }, { signal });
  blind.addEventListener("change", () => {
    if (guard() && !busy()) renderRoster();
  }, { signal });
  refresh.addEventListener("click", () => {
    if (!guard() || busy()) return;
    renderRoster();
    if (read && guard()) message(say("队伍名单已刷新。", "Party roster refreshed."));
  }, { signal });
  roll.addEventListener("click", () => {
    if (!guard() || busy() || !dc.reportValidity()) return;
    const key = check.value, difficulty = dc.value === "" ? null : dc.valueAsNumber, secret = blind.checked;
    if (!keys.has(key) || difficulty !== null && (!Number.isInteger(difficulty) || difficulty < 1 || difficulty > 99)) return;
    void run(async () => {
      const ids = targets("call");
      if (!ids) return;
      result.replaceChildren();
      let omittedOneShot = false;
      const summary = await callParty(ids, key, difficulty, secret, () => { omittedOneShot = true; });
      if (!guard()) return;
      result.append(el("h3", say("点名汇总（仅 GM 本地）", "Roll summary (GM local only)")));
      if (omittedOneShot) result.append(mark(el("p", oneShotRollHint()), "roll-warning"));
      result.append(el("pre", summary));
    }, say("点名未获确认，请核对后再试。", "Roll call was not confirmed. Check before trying again."));
  }, { signal });
  invite.addEventListener("click", () => {
    if (!guard() || busy() || blind.checked || !dc.reportValidity()) return;
    const key = check.value, difficulty = dc.value === "" ? null : dc.valueAsNumber;
    if (!keys.has(key) || difficulty !== null && (!Number.isInteger(difficulty) || difficulty < 1 || difficulty > 99)) return;
    void run(async () => {
      const ids = targets("call");
      if (!ids) return;
      result.replaceChildren();
      const sent = await inviteParty(ids, key, difficulty, version);
      if (guard()) message(say(`已发出 ${sent} 条私聊邀请。请在聊天中核准回执（10 分钟内）。`,
        `${sent} private invitations sent. Approve replies in chat within 10 minutes.`));
    }, say("邀请未全部确认；重试前请检查聊天中的已发邀请。", "Not all invitations were confirmed. Check chat for invitations already sent before retrying."));
  }, { signal });
  rest.addEventListener("click", () => {
    if (!guard() || busy()) return;
    const schedule = watch.value;
    if (schedule.length > 200) {
      message(say("守夜排班不能超过 200 字符。", "The watch schedule cannot exceed 200 characters."), true);
      return;
    }
    const longTermCare = care.checked;
    void run(async () => {
      const ids = targets("camp");
      if (!ids) return;
      const choice: CampChoice = { ids, care: longTermCare, watch: schedule };
      await camp(choice);
    }, say("扎营未获确认，请核对后再试。", "Camping was not confirmed. Check before trying again."));
  }, { signal });
  undo.addEventListener("click", () => {
    void run(undoCamp, say("撤回扎营未获确认，请核对后再试。", "Camp undo was not confirmed. Check before trying again."));
  }, { signal });
  root.addEventListener("focusin", theme, { signal });
  renderRoster();
  return () => (busy() ? matrix : refresh).focus({ preventScroll: true });
}
