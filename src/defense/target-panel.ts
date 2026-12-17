import { requireDirector, scope } from "../lab/authority";
import { LabError } from "../lab/settlement";
import { themes } from "../preferences";
import { slotKinds, slotSchema, type CombatChoice, type CombatView, type TargetSlot } from "./model";
import { combatView, setCombat } from "./service";

type SlotKind = TargetSlot["kind"];
type Session = { close: () => void; focus?: () => void };
let active: Session | undefined;

const say = (zh: string, en: string) => /^(cn|zh)([-_]|$)/i.test(game.i18n.lang) ? zh : en;
const slotName = (kind: SlotKind) => ({
  smite: say("制裁邪恶", "Smite evil"), favored: say("宿敌", "Favored enemy"),
  bane: say("破敌", "Bane"), custom: say("自定义", "Custom")
})[kind];
const favoredBonuses = [2, 4, 6, 8, 10] as const;
const isDirector = () => {
  try { requireDirector(); return game.ready; }
  catch { return false; }
};

export async function openTargets(): Promise<void> {
  if (!isDirector()) {
    active?.close();
    ui.notifications.warn(say("只有指定的在线正式 GM 才能打开目标面板。", "Only the designated, connected full GM can open the targets panel."));
    return;
  }
  if (active) {
    active.focus?.();
    return;
  }

  const session: Session = active = { close };
  const user = game.user.id, world = game.world.id;
  const lifetime = new AbortController(), { signal } = lifetime;
  let dialog: foundry.applications.api.DialogV2 | undefined;
  let root: HTMLElement | undefined;
  let opening = true, closing = false, saving = false;
  const release = () => {
    if (active === session && signal.aborted && !opening && !closing && !saving) active = undefined;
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
    catch { /* Private content was already removed. */ }
    finally { closing = false; release(); }
  };
  function close() {
    if (signal.aborted) return;
    closing = true;
    dispose();
    if (!opening) void closeNative();
  }
  const guard = () => {
    if (signal.aborted) return false;
    if (isDirector() && game.user.id === user && game.world.id === world) return true;
    close();
    return false;
  };
  const theme = () => {
    if (!guard() || !root) return;
    const value = game.settings.get(scope, "theme");
    root.dataset.pf1Theme = themes.find(name => name === value) ?? themes[0];
  };
  const hookIds: [string, unknown][] = [];
  const socket = game.socket as typeof game.socket & {
    on?(event: "disconnect", listener: () => void): void;
    off?(event: "disconnect", listener: () => void): void;
  };
  signal.addEventListener("abort", () => {
    for (const [event, id] of hookIds) if (typeof id === "number") Hooks.off(event, id);
    if (socket.on && socket.off) socket.off("disconnect", close);
  }, { once: true });

  try {
    const setting = ({ key }: { key: string }) => {
      if (key === `${scope}.labGM`) guard();
      if (key === `${scope}.theme`) theme();
    };
    const userChanged = () => { guard(); };
    hookIds.push(
      ["createSetting", Hooks.on("createSetting", setting)],
      ["updateSetting", Hooks.on("updateSetting", setting)],
      ["deleteSetting", Hooks.on("deleteSetting", setting)],
      ["updateUser", Hooks.on("updateUser", userChanged)],
      ["userConnected", Hooks.on("userConnected", userChanged)]
    );
    if (socket.on && socket.off) socket.on("disconnect", close);
    window.addEventListener("focus", theme, { signal });
    document.addEventListener("visibilitychange", theme, { signal });

    dialog = new foundry.applications.api.DialogV2({
      window: { title: say("战斗目标", "Combat targets"), resizable: true },
      position: { width: Math.min(570, Math.floor(window.innerWidth * .94)) },
      content: '<section data-targets-panel data-pf1-theme></section>',
      modal: false,
      buttons: [{ action: "close", label: say("关闭", "Close"), type: "button" }]
    });
    dialog.addEventListener("close", dispose, { signal, once: true });
    await dialog.render({ force: true });
    if (!guard()) return;
    const panel = dialog.element.querySelector<HTMLElement>("[data-targets-panel]");
    if (!panel) throw new Error("Missing targets panel");
    root = panel;
    theme();
    const controls = mount(panel, signal, guard, value => { saving = value; release(); });
    const native = dialog as typeof dialog & { bringToFront?: () => void };
    session.focus = () => {
      if (!guard()) return;
      native.bringToFront?.();
      controls.refresh();
      controls.focus();
    };

    let queued = false;
    const changed = () => {
      if (queued || !guard()) return;
      queued = true;
      queueMicrotask(() => { queued = false; controls.refresh(); });
    };
    for (const event of ["updateCombat", "deleteCombat", "canvasReady",
      "createCombatant", "updateCombatant", "deleteCombatant", "deleteToken", "deleteActor"] as const) {
      hookIds.push([event, Hooks.on(event, changed)]);
    }
    hookIds.push(
      ["createCombat", Hooks.on("createCombat", changed)],
      ["combatTurnChange", Hooks.on("combatTurnChange", changed)],
      ["updateActor", Hooks.on("updateActor", changed)],
      ["updateToken", Hooks.on("updateToken", changed)],
      ["createItem", Hooks.on("createItem", changed)],
      ["updateItem", Hooks.on("updateItem", changed)],
      ["deleteItem", Hooks.on("deleteItem", changed)]
    );
    window.addEventListener("focus", changed, { signal });
    controls.refresh();
    controls.focus();
  } catch {
    if (!signal.aborted) {
      close();
      ui.notifications.error(say("无法打开战斗目标面板。", "Could not open the combat targets panel."));
    }
  } finally {
    opening = false;
    if (closing) await closeNative();
    release();
  }
}

function mount(root: HTMLElement, signal: AbortSignal, guard: () => boolean, setSaving: (value: boolean) => void) {
  const el = <K extends keyof HTMLElementTagNameMap>(tag: K, text = "") => {
    const node = root.ownerDocument.createElement(tag);
    node.textContent = text;
    return node;
  };
  const part = <T extends HTMLElement>(node: T, key: string, value = "") => {
    node.setAttribute(`data-targets-${key}`, value);
    return node;
  };
  const field = (name: string, input: HTMLElement) => {
    const label = el("label"), text = el("span", name);
    if (input.matches('[type="checkbox"]')) part(label, "check").append(input, text);
    else label.append(text, input);
    return label;
  };
  const input = (key: string, type: string) => {
    const node = part(el("input"), "field", key);
    node.type = type;
    node.autocomplete = "off";
    return node;
  };
  const number = (key: string, min: number, max: number, value: number) => {
    const node = input(key, "number");
    Object.assign(node, { min: String(min), max: String(max), step: "1", value: String(value) });
    return node;
  };
  const option = (value: string, name: string) => {
    const node = el("option", name);
    node.value = value;
    return node;
  };
  const button = (action: string, text: string) => {
    const node = part(el("button", text), "action", action);
    node.type = "button";
    return node;
  };
  const group = (name: string) => {
    const node = part(el("fieldset"), "group");
    node.append(el("legend", name));
    return node;
  };
  const row = (...nodes: HTMLElement[]) => {
    const node = part(el("div"), "row");
    node.append(...nodes);
    return node;
  };
  const hint = (text: string) => part(el("p", text), "hint");

  const source = part(el("strong"), "source");
  const heading = el("p", `${say("当前回合来源", "Current turn source")}: `);
  heading.append(source);
  const status = part(el("p"), "status");
  status.setAttribute("role", "status");
  const message = (text: string, error = false) => {
    status.dataset.targetsState = error ? "error" : "info";
    status.textContent = text;
  };
  const refreshButton = button("refresh", say("刷新", "Refresh"));
  const editor = part(el("fieldset"), "editor");
  editor.setAttribute("aria-label", say("战斗目标设置", "Combat target settings"));
  const imageGroup = group(say("镜像", "Mirror images"));
  const count = number("images", 0, 8, 0), rounds = number("rounds", 1, 9999, 1);
  const saveImages = button("save-images", say("设置镜像", "Set images"));
  imageGroup.append(row(field(say("数量（0–8）", "Count (0–8)"), count),
    field(say("持续轮数（1–9999）", "Rounds (1–9999)"), rounds)),
    hint(say("0 清空当前回合来源的镜像。", "0 clears all images on the current turn source.")), saveImages);

  const slotGroup = group(say("目标与标记槽", "Target and mark slot"));
  const target = part(el("select"), "field", "target");
  const preview = part(el("p"), "preview");
  const tags = part(el("ul"), "tags");
  tags.setAttribute("aria-label", say("目标标签", "Target tags"));
  const kind = part(el("select"), "field", "kind");
  kind.append(...slotKinds.map(value => option(value, slotName(value))));
  const evil = input("evil", "checkbox"), special = input("special", "checkbox");
  const smiteFields = row(field(say("GM 确认该目标为邪恶", "GM confirms this target is evil"), evil),
    field(say("钦定特殊首击", "Designate a special first hit"), special));

  const type = input("type", "text");
  type.maxLength = 60;
  const typeFields = part(el("div"), "details");
  typeFields.append(field(say("类型或亚种标签（可选）", "Type or subtype tag (optional)"), type),
    hint(say("精确匹配标签；留空只标记所选目标。", "Matches the exact tag; leave blank to mark only the selected target.")));
  const favored = part(el("select"), "field", "favored");
  favored.append(...favoredBonuses.map(value => option(String(value), `+${value}`)));
  const favoredField = field(say("攻击及伤害加值", "Attack and damage bonus"), favored);
  const baneHint = hint(say("请先选中攻击方案。破敌只绑定该方案。", "Select an attack profile first. Bane binds only to that profile."));
  const attack = number("attack", -100, 100, 0), damage = number("damage", -100, 100, 0);
  const customFields = row(field(say("攻击修正", "Attack modifier"), attack), field(say("伤害修正", "Damage modifier"), damage));
  const enable = button("enable-slot", say("启用／替换本种", "Enable / replace this kind"));
  const clear = button("clear-slot", say("清除本种", "Clear this kind"));
  slotGroup.append(field(say("目标", "Target"), target), preview, tags, field(say("标记种类", "Mark kind"), kind),
    smiteFields, typeFields, favoredField, baneHint, customFields, row(enable, clear));

  const markGroup = group(say("已有标记", "Existing marks"));
  const marks = part(el("ul"), "marks");
  const noMarks = hint(say("暂无标记。", "No marks."));
  markGroup.append(marks, noMarks);
  editor.append(imageGroup, slotGroup);
  root.append(row(heading, refreshButton), editor, markGroup, status);

  let view: CombatView | undefined, busy = false;
  let targets: CombatView["targets"] = [];
  const picked = () => targets.find(entry => entry.id === target.value);
  const kindValue = () => slotKinds.find(value => value === kind.value);
  const resetSlot = () => {
    evil.checked = special.checked = false;
    type.value = "";
    favored.value = String(favoredBonuses[0]);
    attack.value = damage.value = "0";
  };
  const updateControls = () => {
    const slot = kindValue(), hasTarget = !!picked();
    editor.disabled = busy || !view;
    editor.setAttribute("aria-busy", String(busy));
    refreshButton.disabled = busy;
    rounds.disabled = count.valueAsNumber === 0;
    target.disabled = !targets.length;
    smiteFields.hidden = slot !== "smite";
    typeFields.hidden = slot !== "favored" && slot !== "bane";
    favoredField.hidden = slot !== "favored";
    baneHint.hidden = slot !== "bane";
    customFields.hidden = slot !== "custom";
    special.disabled = !evil.checked;
    enable.disabled = !hasTarget || !slot || (slot === "smite" && !evil.checked) || (slot === "bane" && !view?.hasScheme);
    clear.disabled = !view?.marks.some(({ slot: mark }) => mark.enabled && mark.kind === slot);
  };
  const drawTarget = () => {
    const selected = picked();
    preview.textContent = selected?.preview ?? "";
    tags.replaceChildren(...(selected?.tags.map(tag => el("li", tag)) ?? []));
    updateControls();
  };
  const draw = (selection: string) => {
    source.textContent = view?.sourceName ?? "—";
    count.value = String(view?.images ?? 0);
    rounds.value = "1";
    targets = view?.targets.filter(entry => slotSchema.shape.target.safeParse(entry.id).success) ?? [];
    target.replaceChildren(option("", targets.length ? say("请选择目标", "Choose a target") : say("没有可用目标", "No available targets")),
      ...targets.map(entry => option(entry.id, entry.name)));
    target.value = targets.some(entry => entry.id === selection) ? selection : "";
    marks.replaceChildren(...(view?.marks.map(({ slot, label }) => {
      const prefix = `${slot.kind} · `;
      const text = label.startsWith(prefix) ? `${slotName(slot.kind)} · ${label.slice(prefix.length)}` : label;
      return part(el("li", text), "mark", slot.kind);
    }) ?? []));
    noMarks.hidden = !view || !!view.marks.length;
    resetSlot();
    drawTarget();
  };
  const failure = (error: unknown, fallback: string) =>
    error instanceof LabError ? game.i18n.localize(`Reborn.Lab.${error.code}`) : fallback;
  const refresh = (force = false) => {
    if (!guard() || busy) return false;
    try {
      const next = combatView();
      if (!guard()) return false;
      const sameSource = next.source === view?.source;
      if (force || JSON.stringify(next) !== JSON.stringify(view)) {
        const selection = sameSource ? target.value : "";
        view = next;
        draw(selection);
        message("");
      } else updateControls();
      return true;
    } catch (error) {
      if (guard()) {
        view = undefined;
        draw("");
        message(failure(error, say("无法读取当前战斗。", "Could not read the current combat.")), true);
      }
      return false;
    }
  };
  const submit = async (choice: CombatChoice) => {
    if (!guard() || busy || !view) return;
    busy = true;
    setSaving(true);
    updateControls();
    message(say("正在保存…", "Saving…"));
    let failed = false, error: unknown;
    try { await setCombat(view, choice); }
    catch (cause) { failed = true; error = cause; }
    finally {
      busy = false;
      setSaving(false);
    }
    if (!guard()) return;
    const refreshed = refresh(!failed);
    if (!guard()) return;
    if (failed) message(failure(error, say("保存未确认，请核对后再试。", "Save not confirmed. Verify before retrying.")), true);
    else if (refreshed) message(say("已保存。", "Saved."));
    else message(say("已保存，但未能重新读取战斗。", "Saved, but the combat view could not be reloaded."), true);
  };
  const inRange = (value: number, min: number, max: number) => Number.isInteger(value) && value >= min && value <= max;
  const applySlot = (enabled: boolean) => {
    const selected = picked(), slot = kindValue();
    if (!slot) return;
    if (!enabled) {
      const prior = view?.marks.find(m => m.slot.kind === slot);
      if (prior) void submit({ ...prior.slot, enabled: false });
      return;
    }
    if (!selected || (slot === "smite" && !evil.checked)) return;
    const bonus = Number(favored.value);
    if (enabled && slot === "favored" && !favoredBonuses.some(value => value === bonus)) return;
    const choice = slotSchema.safeParse({
      kind: slot, target: selected.id, enabled,
      type: enabled && (slot === "favored" || slot === "bane") ? type.value : "",
      special: enabled && slot === "smite" && special.checked,
      attack: enabled && slot === "custom" ? attack.valueAsNumber : enabled && slot === "favored" ? bonus : 0,
      damage: enabled && slot === "custom" ? damage.valueAsNumber : 0
    });
    if (choice.success) void submit(choice.data);
    else message(say("请输入合法标签或 −100 至 100 的整数修正。", "Enter a valid tag or integer modifiers from −100 to 100."), true);
  };
  const click = (node: HTMLButtonElement, run: () => void) => {
    node.addEventListener("click", event => {
      if (guard() && !busy && !node.disabled && event.detail <= 1) run();
    }, { signal });
  };
  click(refreshButton, () => { refresh(true); });
  click(enable, () => applySlot(true));
  click(clear, () => applySlot(false));
  click(saveImages, () => {
    const value = count.valueAsNumber, duration = value === 0 ? 1 : rounds.valueAsNumber;
    if (inRange(value, 0, 8) && inRange(duration, 1, 9999)) void submit({ kind: "images", count: value, rounds: duration });
    else message(say("数量须为 0–8，持续轮数须为 1–9999（整数）。", "Use an integer count from 0 to 8 and duration from 1 to 9999 rounds."), true);
  });
  target.addEventListener("change", () => { if (guard()) { resetSlot(); drawTarget(); } }, { signal });
  kind.addEventListener("change", () => { if (guard()) { resetSlot(); updateControls(); } }, { signal });
  evil.addEventListener("change", () => {
    if (!guard()) return;
    if (!evil.checked) special.checked = false;
    updateControls();
  }, { signal });
  count.addEventListener("input", () => { if (guard()) updateControls(); }, { signal });
  root.addEventListener("keydown", event => {
    if (event.key === "Enter" && !event.isComposing && event.target instanceof HTMLInputElement) event.preventDefault();
  }, { signal });

  return {
    refresh,
    focus: () => { if (guard()) (target.disabled || !view ? refreshButton : target).focus(); }
  };
}
