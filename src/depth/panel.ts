import type { Actor } from "../character/actor";
import { abilities } from "../character/keys";
import type { Ability } from "../character/rules";
import { checkGM, scope } from "../lab/authority";
import { LabError } from "../lab/settlement";
import { paintPanel } from "../ux/tool-panel";
import type { AfflictionInput, DepthView, Save, Treatment } from "./contract";
import { eligibleDepthActor, reviveHint, treat, undoDepth, view } from "./service";
import { day } from "./rules";

type Adjust = Extract<Treatment, { kind: "adjust" }>;
type Action = Treatment | { kind: "undo" };
type Editor = "adjust" | "nonlethal" | "lesser" | "restore" | "profile" | "afflict";
type Session = {
  actor: Actor; opening: boolean; busy: boolean; closed: boolean; close: () => void; focus?: () => void;
};
const say = (zh: string, en: string) => /^(cn|zh)([-_]|$)/i.test(game.i18n.lang) ? zh : en;
const denied = () => say("此角色的生存面板仅限指定的在线正式 GM 使用。",
  "Only the designated, connected full GM can use this actor’s survival panel.");
let active: Session | undefined;

function permitted(actor: Actor) {
  try {
    checkGM();
    const role = game.user.role ?? game.data.users.find(user => user._id === game.user.id)?.role;
    return game.ready && role === CONST.USER_ROLES.GAMEMASTER && eligibleDepthActor(actor);
  } catch { return false; }
}

export async function openDepth(actor: Actor): Promise<void> {
  if (!permitted(actor)) {
    if (active && !permitted(active.actor)) active.close();
    ui.notifications.warn(denied());
    return;
  }
  if (active) {
    if (active.actor === actor && !active.closed) { active.focus?.(); return; }
    if (active.opening || active.busy) {
      ui.notifications.info(say("请等待当前生存面板操作完成。", "Wait for the current survival panel action to finish."));
      return;
    }
    active.close();
  }

  const lifetime = new AbortController();
  const { signal } = lifetime;
  let dialog: foundry.applications.api.DialogV2 | undefined;
  let root: HTMLElement | undefined;
  const session: Session = { actor, opening: true, busy: false, closed: false, close };
  active = session;
  const release = () => {
    if (active === session && session.closed && !session.busy && !session.opening) active = undefined;
  };
  const dispose = () => {
    session.closed = true;
    lifetime.abort();
    root?.replaceChildren();
    release();
  };
  const closeNative = () => { void dialog?.close({ animate: false }).catch(() => undefined); };
  function close() {
    if (session.closed) return;
    dispose();
    if (!session.opening) closeNative();
  }
  const guard = () => {
    if (signal.aborted) return false;
    if (permitted(actor)) return true;
    close();
    ui.notifications.warn(denied());
    return false;
  };

  try {
    let refresh: (() => void) | undefined;
    let scheduled = false;
    const theme = () => {
      if (root) paintPanel(root);
    };
    const changed = () => {
      if (!guard() || !refresh || scheduled) return;
      scheduled = true;
      queueMicrotask(() => { scheduled = false; if (guard()) refresh?.(); });
    };
    const setting = ({ key }: { key: string }) => {
      if (key.startsWith(`${scope}.`) && guard()) { theme(); changed(); }
    };
    const onActor = (doc: object) => { if (doc === actor) changed(); };
    const hooks: [string, unknown][] = [
      ["createSetting", Hooks.on("createSetting", setting)],
      ["updateSetting", Hooks.on("updateSetting", setting)],
      ["deleteSetting", Hooks.on("deleteSetting", setting)],
      ["updateActor", Hooks.on("updateActor", onActor)],
      ["userConnected",Hooks.on("userConnected",changed)],
      ["createCombat",Hooks.on("createCombat",changed)],
      ...(["updateUser", "deleteActor", "updateWorldTime", "updateCombat",
        "deleteCombat", "createCombatant", "updateCombatant", "deleteCombatant"] as const)
        .map((event): [string, unknown] => [event, Hooks.on(event, changed)])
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
    const recheck = () => { if (guard()) { theme(); changed(); } };
    window.addEventListener("focus", recheck, { signal });
    document.addEventListener("visibilitychange", recheck, { signal });

    dialog = new foundry.applications.api.DialogV2({
      window: { title: say("生存面板", "Survival panel"), resizable: true },
      position: { width: Math.min(740, Math.floor(window.innerWidth * .94)) },
      content: '<section class="reborn-depth" data-depth-panel data-pf1-panel="depth" data-pf1-theme></section>',
      modal: false,
      buttons: [{ action: "close", label: say("关闭", "Close"), type: "button" }]
    });
    dialog.addEventListener("close", dispose, { once: true, signal });
    await dialog.render({ force: true });
    if (!guard()) return;
    root = dialog.element.querySelector<HTMLElement>("[data-depth-panel]") ?? undefined;
    if (!root) throw new Error("Missing survival panel");
    theme();
    refresh = mount(root, session, guard, release);
    refresh();
    dialog.setPosition({ left: null, top: null });
    const native = dialog;
    session.focus = () => {
      if (!guard()) return;
      theme();
      refresh?.();
      (native as typeof native & { bringToFront?: () => void }).bringToFront?.();
      root?.querySelector<HTMLElement>("[data-depth-action=refresh]")?.focus();
    };
  } catch {
    if (!signal.aborted) {
      close();
      ui.notifications.error(say("无法打开生存面板。", "Could not open the survival panel."));
    }
  } finally {
    session.opening = false;
    if (session.closed) closeNative();
    release();
  }
}

const abilityName = (key: Ability) => game.i18n.localize(`Reborn.Hero.${key}`);
const saves = (): Record<Save, string> => ({
  fort: say("强韧", "Fortitude"), ref: say("反射", "Reflex"), will: say("意志", "Will")
});
const kindName = (kind: AfflictionInput["kind"]) => kind === "poison" ? say("毒素", "Poison") : say("疾病", "Disease");
const units = (): Record<AfflictionInput["unit"], string> => ({
  round: say("战斗轮", "Combat rounds"), minute: say("分钟", "Minutes"), day: say("天", "Days")
});
const worldSeconds = (time: number) => say(`世界秒 ${time}`, `World seconds: ${time}`);
const unsafeText = /[<>\p{C}]/u;

function mount(root: HTMLElement, session: Session, guard: () => boolean, release: () => void) {
  const { actor } = session;
  const doc = root.ownerDocument;
  const el = <K extends keyof HTMLElementTagNameMap>(tag: K, text = "") => {
    const node = doc.createElement(tag);
    node.textContent = text;
    return node;
  };
  const part = (css: string, ...children: Node[]) => {
    const node = el("div");
    node.className = `depth-${css}`;
    node.append(...children);
    return node;
  };
  const group = (title: string, ...children: Node[]) => {
    const node = el("fieldset");
    node.append(el("legend", title), ...children);
    return node;
  };
  const field = (text: string, input: HTMLElement) => {
    const node = el("label");
    node.append(el("span", text), input);
    return node;
  };
  const button = (key: string, text: string, click: () => void, disabled = false) => {
    const node = el("button", text);
    node.type = "button";
    node.dataset.depthAction = key;
    node.disabled = disabled;
    node.addEventListener("click", () => { if (guard() && !session.busy) click(); });
    return node;
  };
  const input = (key: string, type: string, value: string) => {
    const node = el("input");
    node.dataset.depthField = key;
    node.type = type;
    node.value = value;
    return node;
  };
  const number = (key: string, min: number, max: number, initial = min) => {
    const node = input(key, "number", String(initial));
    node.required = true;
    node.min = String(min);
    node.max = String(max);
    node.step = "1";
    return node;
  };
  const text = (key: string, max: number, value = "") => {
    const node = input(key, "text", value);
    node.maxLength = max;
    node.autocomplete = "off";
    return node;
  };
  const select = <T extends string>(key: string, choices: readonly (readonly [T, string])[], initial?: T) => {
    const node = el("select");
    node.dataset.depthField = key;
    for (const [value, label] of choices) {
      const option = el("option", label);
      option.value = value;
      node.append(option);
    }
    if (initial !== undefined) node.value = initial;
    return { node, value: () => choices[node.selectedIndex]?.[0] ?? choices[0][0] };
  };
  const abilityChoices = abilities.map(key => [key, abilityName(key)] as const);
  const hpName = say("生命值", "Hit points");
  const targets: readonly (readonly [Adjust["target"], string])[] = [
    ["hp", hpName], ["nonlethal", say("非致命计数（历史校正）", "Nonlethal tally (historical correction)")], ["bleed", say("流血", "Bleed")],
    ["temp", say("临时负向等级", "Temporary negative levels")], ["permanent", say("永久负向等级", "Permanent negative levels")],
    ...abilityChoices
  ];
  const targetName = (target: Adjust["target"]) => targets.find(([key]) => key === target)?.[1] ?? target;

  const actorName = el("h2");
  const clock = el("p");
  clock.className = "depth-muted";
  const summary = part("summary");
  const editor = part("editor");
  const controls = el("fieldset");
  controls.className = "depth-controls";
  const status = el("p");
  status.dataset.depthStatus = "";
  status.setAttribute("role", "status");
  status.setAttribute("aria-atomic", "true");
  const feedback = (message: string, error = false) => {
    status.textContent = message;
    status.classList.toggle("depth-error", error);
  };
  const errorText = (error: unknown) => error instanceof LabError ? game.i18n.localize(`Reborn.Lab.${error.code}`)
    : say("生存面板操作未能完成。", "The survival panel action could not be completed.");
  const reload = button("refresh", say("刷新", "Refresh"), () => { feedback(""); refresh(); });
  controls.append(part("header", part("identity", actorName, clock), reload), summary, editor);
  root.append(controls, status);

  let last = "";
  let editorAnchor: HTMLButtonElement | undefined;
  const cancelEditor = () => {
    editor.replaceChildren();
    if (editorAnchor?.isConnected) editorAnchor.focus();
    else if (editorAnchor) reload.focus();
    editorAnchor = undefined;
  };
  const eligibleNegative = (v: DepthView) => v.temp > 0 && v.negativeDue !== null && v.negativeDue <= game.time.worldTime;
  function refresh() {
    if (session.busy || !guard()) return;
    try {
      const current = view(actor);
      actorName.textContent = actor.name;
      clock.textContent = worldSeconds(game.time.worldTime);
      const { actor: _actor, ...details } = current;
      const { value, max, temp } = actor.system.hp;
      const key = JSON.stringify([details, value, max, temp, eligibleNegative(current)]);
      if (key !== last) { draw(current); last = key; }
    } catch (error) {
      last = "";
      summary.replaceChildren();
      cancelEditor();
      feedback(errorText(error), true);
    }
  }

  async function run(shown: DepthView, action: Action) {
    if (!guard() || session.busy) return;
    try {
      if (view(actor).revision !== shown.revision) {
        cancelEditor();
        refresh();
        feedback(say("数据已变化。请根据刷新后的状态重新操作。", "The state changed. Review the refreshed panel and try again."), true);
        return;
      }
    } catch (error) {
      feedback(errorText(error), true);
      return;
    }
    session.busy = controls.disabled = true;
    controls.setAttribute("aria-busy", "true");
    feedback(say("正在处理…", "Working…"));
    try {
      if (action.kind === "undo") await undoDepth(actor);
      else await treat(shown, action);
      if (guard()) { cancelEditor(); feedback(""); }
    } catch (error) {
      if (guard()) feedback(errorText(error), true);
    } finally {
      session.busy = controls.disabled = false;
      controls.removeAttribute("aria-busy");
      if (guard()) refresh();
      release();
    }
  }

  function openEditor(mode: Editor, shown: DepthView, anchor: HTMLButtonElement) {
    const fields = part("fields");
    let title: string;
    let read: () => Treatment | undefined;
    if (mode === "adjust") {
      title = say("调整伤情", "Adjust injuries");
      const target = select("adjust-target", targets);
      const amount = number("adjust-amount", -999, 999, 1);
      if (shown.dead) amount.value = "";
      const damage = select("adjust-type", [["damage", say("属性损伤", "Ability damage")], ["drain", say("属性吸取", "Ability drain")]]);
      const dc = number("adjust-dc", 1, 99, shown.dc >= 1 && shown.dc <= 99 ? shown.dc : 10);
      const damageField = field(say("属性影响", "Ability effect"), damage.node);
      const dcField = field(say("负向等级 DC", "Negative level DC"), dc);
      const hint = el("p");
      hint.className = "depth-wide depth-muted";
      const sync = () => {
        const key = target.value();
        damageField.hidden = !abilityChoices.some(([ability]) => ability === key);
        dcField.hidden = key !== "temp" && key !== "permanent";
        const deadHP = shown.dead && key === "hp";
        amount.max = deadHP ? "-1" : "999";
        hint.textContent = deadHP ? say("角色已死亡，普通治疗无效。请撤回误操作或使用显式复活。", "Dead: ordinary healing is unavailable. Undo an error or use Explicit revival.")
          : key === "hp" ? say("正值增加生命，负值扣除生命。", "Positive restores HP; negative reduces HP.")
          : key === "nonlethal" ? say("仅改已有计数；不会转换为致命伤害。", "Corrects the existing tally only; never converts to lethal damage.")
          : say("正值增加影响，负值减少影响。", "Positive adds to the effect; negative reduces it.");
      };
      target.node.addEventListener("change", sync);
      amount.addEventListener("input", () => amount.setCustomValidity(""));
      fields.append(field(say("目标", "Target"), target.node), field(say("调整量（非零）", "Nonzero adjustment"), amount), damageField, dcField, hint);
      sync();
      read = () => {
        amount.setCustomValidity(amount.valueAsNumber === 0 ? say("请输入非零调整量。", "Enter a nonzero adjustment.") : "");
        if (!amount.reportValidity() || !dcField.hidden && !dc.reportValidity()) return;
        return { kind: "adjust", target: target.value(), amount: amount.valueAsNumber,
          drain: !damageField.hidden && damage.value() === "drain", dc: dcField.hidden ? 10 : dc.valueAsNumber };
      };
    } else if (mode === "nonlethal") {
      title = say("结算本次非致命承伤", "Apply incoming nonlethal damage");
      const amount = number("nonlethal-amount", 1, 999);
      const regeneration = select("nonlethal-regeneration", [
        ["unknown", say("未知（溢出时须手裁）", "Unknown (rule manually if it overflows)")],
        ["absent", say("不适用再生特例", "Regeneration exception does not apply")],
        ["applies", say("适用再生特例", "Regeneration exception applies")]
      ] as const);
      const hint = el("p", say("以最大生命值（不含临时生命）封顶。适用再生特例则全部保持非致命；仍有临时生命时，致命溢出须手裁。",
        "The cap is maximum HP (excluding temporary HP). Regeneration can keep the entire hit nonlethal. Rule lethal overflow manually if temporary HP remains."));
      hint.className = "depth-wide depth-muted";
      fields.append(field(say("本次承伤量", "Damage taken"), amount), field(say("再生特例（GM 裁决）", "Regeneration exception (GM ruling)"), regeneration.node), hint);
      read = () => amount.reportValidity() ? { kind: "nonlethal", amount: amount.valueAsNumber, regeneration: regeneration.value() } : undefined;
    } else if (mode === "lesser" || mode === "restore") {
      title = mode==="lesser"?say("次等复原术", "Lesser Restoration"):say("复原术 · 清除一项吸取", "Restoration · clear one ability's drain");
      const ability = select(`${mode}-ability`, abilityChoices);
      fields.append(field(say("恢复的属性", "Ability to restore"), ability.node));
      read = () => ({ kind: mode, ability: ability.value() });
    } else if (mode === "profile") {
      title = say("语言、感官与顽强", "Languages, senses and Diehard");
      const languages = text("languages", 120, shown.languages);
      const senses = text("senses", 120, shown.senses);
      if (shown.actor.system.profile) {
        languages.disabled=senses.disabled=true;
        fields.append(say("语言和感官已由角色档案管理。","Edit languages and senses in the character profile."));
      }
      const diehard = input("diehard", "checkbox", "on");
      diehard.checked = shown.manualDiehard;
      fields.append(field(say("语言", "Languages"), languages), field(say("感官", "Senses"), senses),
        field(say("手动启用顽强特例（专长另计）", "Manual Diehard exception (separate from feat)"), diehard));
      read = () => {
        const words = languages.value.trim(), perception = senses.value.trim();
        if (languages.value.length > 120 || senses.value.length > 120 || unsafeText.test(words) || unsafeText.test(perception)) {
          feedback(say("语言和感官各最多 120 字符，不能含尖括号或控制字符。",
            "Languages and senses are limited to 120 characters each, without angle brackets or control characters."), true);
        } else return { kind: "profile", languages: words, senses: perception, diehard: diehard.checked };
      };
    } else {
      title = say("添加折磨", "Add affliction");
      const name = text("affliction-name", 60);
      name.required = true;
      const kind = select<AfflictionInput["kind"]>("affliction-kind", [["poison", kindName("poison")], ["disease", kindName("disease")]]);
      const unit = select("affliction-unit", Object.entries(units()) as [AfflictionInput["unit"], string][]);
      const onset = number("affliction-onset", 0, 999);
      const interval = number("affliction-interval", 1, 999);
      const save = select("affliction-save", Object.entries(saves()) as [Save, string][]);
      const dc = number("affliction-dc", 1, 99, 10);
      const cures = number("affliction-cures", 1, 999);
      const maxSaves = number("affliction-max-saves", 1, 999);
      const expiresAt = number("affliction-expires-at", 1, 1e12);
      for (const node of [maxSaves, expiresAt]) { node.required = false; node.value = ""; }
      const target = select<AfflictionInput["target"]>("affliction-target", [["hp", hpName], ...abilityChoices]);
      const amount = number("affliction-amount", 1, 999);
      const timing = el("p");
      timing.className = "depth-wide depth-muted";
      const syncTiming = () => {
        expiresAt.setCustomValidity("");
        const { now, round } = shown.afflictionClock;
        timing.textContent = unit.value() === "round"
          ? say(`截止填绝对战斗轮（当前：${round ?? "未参战"}）。到达截止时停止豁免，暂停也不延长截止。`,
            `Enter an absolute combat round (current: ${round ?? "not in combat"}). No saves at or after the deadline, even when paused.`)
          : say(`截止填绝对世界秒（当前：${now}）。到达截止时停止豁免，暂停也不延长截止。`,
            `Enter absolute world seconds (current: ${now}). No saves at or after the deadline, even when paused.`);
      };
      syncTiming();
      unit.node.addEventListener("change", syncTiming);
      expiresAt.addEventListener("input", () => expiresAt.setCustomValidity(""));
      fields.append(field(say("名称", "Name"), name), field(say("类型", "Type"), kind.node), field(say("时间单位", "Time unit"), unit.node),
        field(say("潜伏", "Onset"), onset), field(say("周期", "Interval"), interval), field(say("豁免", "Save"), save.node),
        field("DC", dc), field(say("所需连续成功次数", "Consecutive successes needed"), cures),
        field(say("最大豁免次数（可空）", "Maximum save attempts (optional)"), maxSaves),
        field(say("绝对截止（可空）", "Absolute deadline (optional)"), expiresAt),
        field(say("伤害目标（生命值或属性）", "Damage target (HP or ability)"), target.node),
        field(say("每次定额伤害", "Fixed damage per failed save"), amount), timing);
      name.addEventListener("input", () => name.setCustomValidity(""));
      read = () => {
        const label = name.value.trim();
        name.setCustomValidity(label && name.value.length <= 60 && !unsafeText.test(label) ? "" :
          say("请输入 1–60 字符的名称，不含尖括号或控制字符。", "Enter a 1–60 character name without angle brackets or control characters."));
        const cadence = unit.value(), { round, now } = shown.afflictionClock;
        const first = (cadence === "round" ? round ?? 0 : now) + onset.valueAsNumber * (cadence === "day" ? day : cadence === "minute" ? 60 : 1);
        expiresAt.setCustomValidity(expiresAt.value && expiresAt.valueAsNumber <= first
          ? say("截止必须晚于首个豁免。", "The deadline must be later than the first save.") : "");
        if (![name, onset, interval, dc, cures, amount, maxSaves, expiresAt].every(node => node.reportValidity())) return;
        return { kind: "afflict", entry: { name: label, kind: kind.value(), unit: unit.value(), onset: onset.valueAsNumber,
          interval: interval.valueAsNumber, save: save.value(), dc: dc.valueAsNumber, cures: cures.valueAsNumber,
          target: target.value(), amount: amount.valueAsNumber, ...(maxSaves.value && { maxSaves: maxSaves.valueAsNumber }),
          ...(expiresAt.value && { expiresAt: expiresAt.valueAsNumber }) } };
      };
    }
    const submit = button("apply", say("应用", "Apply"), () => {
      const action = read();
      if (action) void run(shown, action);
    });
    feedback("");
    editorAnchor = anchor;
    editor.replaceChildren(group(title, fields, part("actions", submit, button("cancel", say("取消", "Cancel"), cancelEditor))));
    fields.querySelector<HTMLElement>("input, select")?.focus();
  }

  function draw(shown: DepthView) {
    const doAction = (action: Action, text: string, disabled?: boolean) =>
      button(action.kind, text, () => void run(shown, action), disabled);
    const edit = (mode: Editor, text: string) => {
      const trigger: HTMLButtonElement = button(mode, text, () => openEditor(mode, shown, trigger),
        shown.dead && mode !== "profile" && mode !== "adjust");
      return trigger;
    };
    const stats = (...pairs: [string, string | number][]) => {
      const list = el("dl");
      list.className = "depth-stats";
      for (const [name, value] of pairs) list.append(part("stat", el("dt", name), el("dd", String(value))));
      return list;
    };
    const states: Record<string, string> = {
      well: say("健康", "Well"), disabled: say("失能", "Disabled"), dying: say("濒死", "Dying"),
      stable: say("稳定", "Stable"), dead: say("死亡", "Dead"), unconscious: say("昏迷", "Unconscious"),
      diehard: say("顽强 · GM 裁决", "Diehard · GM ruling")
    };
    const { hp } = actor.system;
    const negativeReady = eligibleNegative(shown);
    const hpText = `${hp.value} / ${hp.max}${hp.temp ? say(`（临时 ${hp.temp}）`, ` (${hp.temp} temporary)`) : ""}`;
    const health = group(say("当前伤情", "Current injuries"),
      stats([say("状态", "State"), Object.hasOwn(states, shown.state) ? states[shown.state] : shown.state],
        [hpName, hpText], [say("非致命伤害", "Nonlethal damage"), shown.nonlethal], [targetName("bleed"), shown.bleed],
        [abilityName("con"), shown.con ?? "—"], [say("生命骰", "Hit dice"), shown.hd]),
      part("actions", edit("adjust", say("调整伤情", "Adjust injuries")),
        edit("nonlethal", say("本次非致命承伤", "Incoming nonlethal damage")),
        doAction({ kind: "stabilize" }, say("本轮稳定检定", "Stabilization check"), !shown.canStabilize),
        doAction({ kind: "bleed" }, say("结算本轮流血", "Resolve bleed this round"), !shown.canBleed)));
    if (shown.dead) {
      const hint = el("p", reviveHint());
      hint.className = "depth-muted";
      health.append(part("actions", doAction({ kind: "revive" }, say("显式复活", "Explicit revival"))), hint);
    }
    const conditions = group(say("属性影响与负向等级", "Ability effects and negative levels"),
      stats(...abilities.map((ability): [string, string] => [abilityName(ability),
        say(`损伤 ${shown.damage[ability]} · 吸取 ${shown.drain[ability]}`, `Damage ${shown.damage[ability]} · Drain ${shown.drain[ability]}`)]),
        [targetName("temp"), shown.temp], [targetName("permanent"), shown.permanent], ["DC", shown.dc || "—"],
        [say("24 小时负向等级豁免", "24-hour negative level save"), shown.negativeDue === null ? "—"
          : `${worldSeconds(shown.negativeDue)}${negativeReady ? say(" · 已到期", " · Due") : ""}`],
        [say("负向等级防护", "Negative level ward"), shown.ward ? say("生效", "Active") : say("未生效", "Inactive")]),
      part("actions", doAction({ kind: "negativeSave" }, say("进行 24 小时豁免", "Roll 24-hour save"), !negativeReady),
        edit("lesser", say("次等复原术", "Lesser Restoration")),
        edit("restore", say("复原术（含清除临时负向等级）", "Restoration (includes removing temporary levels)")),
        doAction({ kind: "restorePermanent" }, say("复原术：移除一级永久负向等级", "Restoration: remove one permanent level"), shown.dead || !shown.permanent)));
    const profile = group(say("语言、感官与顽强", "Languages, senses and Diehard"),
      stats([say("语言", "Languages"), shown.languages || "—"], [say("感官", "Senses"), shown.senses || "—"],
        [say("顽强特例", "Diehard exception"), shown.diehard ? say("启用", "Enabled") : say("停用", "Disabled")]),
      part("actions", edit("profile", say("编辑档案", "Edit profile"))));

    const afflictions = group(say("折磨", "Afflictions"), part("actions", edit("afflict", say("添加折磨", "Add affliction"))));
    if (!shown.afflictions.length) afflictions.append(el("p", say("没有折磨条目。", "No afflictions.")));
    for (const entry of shown.afflictions) {
      const at = (value: number) => entry.unit === "round" ? say(`战斗第 ${value} 轮`, `Combat round ${value}`) : worldSeconds(value);
      const state = {
        waiting: say("待结算", "Waiting"), due: entry.due ? say("豁免到期", "Save due") : "—",
        expired: say("已结束", "Expired"), paused: say("已暂停", "Paused"),
        combat: say("需原战斗或 GM 手裁", "Original combat or GM ruling required")
      }[entry.status];
      const timing = units()[entry.unit];
      const name = el("h3", entry.name);
      const row = part("affliction", name,
        stats([say("类型", "Type"), kindName(entry.kind)], [say("时间单位", "Time unit"), timing],
          [say("潜伏", "Onset"), entry.onset], [say("周期", "Interval"), entry.interval],
          [say("状态", "Status"), state],
          [say("下次豁免", "Next save"), entry.status === "expired" || entry.status === "paused" ? "—" : at(entry.next)],
          [say("绝对截止", "Absolute deadline"), entry.expiresAt === undefined ? "—" : at(entry.expiresAt)],
          [say("已用／最大次数", "Attempts used / maximum"), entry.maxSaves === undefined ? "—" : `${entry.attempts ?? 0} / ${entry.maxSaves}`],
          [say("豁免", "Save"), `${saves()[entry.save]} DC ${entry.dc}`],
          [say("连续成功", "Consecutive successes"), `${entry.successes} / ${entry.cures}`],
          [say("每次伤害", "Damage per failure"), `${targetName(entry.target)}: ${entry.amount}`]),
        part("actions", doAction({ kind: "save", id: entry.id }, say("进行到期豁免", "Roll due save"), !entry.due),
          doAction({ kind: "pause", id: entry.id }, say("暂停豁免", "Pause saves"), !entry.canPause),
          doAction({ kind: "resume", id: entry.id }, say("恢复豁免", "Resume saves"), !entry.canResume),
          doAction({ kind: "remove", id: entry.id }, say("移除折磨", "Remove affliction"))));
      row.dataset.depthEntry = entry.id;
      row.dataset.depthAfflictionStatus = entry.status;
      afflictions.append(row);
    }
    summary.replaceChildren(health, conditions, profile, afflictions,
      part("actions", doAction({ kind: "undo" }, say("撤回最近的生存操作", "Undo last survival action"))));
  }
  return refresh;
}
