import { designated } from "../character/actor";
import { LabError, type Failure } from "../lab/settlement";
import { applyAppearance } from "../sdk/skin";
import { energyTypes } from "../rules/mitigation";
import { roster, routineCasterIssue, RoutineCasterError, runRoutine, undoRoutine } from "./routine";
import { routine, type Cast, type Choice, type Roster, type Routine } from "./routine-model";

type Entry = Partial<Omit<Cast, "targets">> & Pick<Cast, "targets">;
type Draft = { name: string; entries: Entry[] };
type Session = { busy: boolean; closed: boolean; focus?: () => void };
type Prompt = { kind: "switch"; index: number } | { kind: "delete" };
const maxPresets = 12, maxEntries = 24, maxTargets = 16, maxStorage = 256 * 1024;
export const fitsStorage = (value: string) => value.length <= maxStorage && new TextEncoder().encode(value).byteLength <= maxStorage;
const sources = ["slot", "wand", "scroll"] as const;
const scope = "pf1-reborn";
const emptyRoster: Roster = { casters: [], targets: [] };
const say = (zh: string, en: string) => /^(cn|zh)([-_]|$)/i.test(game.i18n.lang) ? zh : en;
const storageKey = () => `${scope}.routines.v1:${encodeURIComponent(game.world.id)}:${encodeURIComponent(game.user.id)}`;
let active: Session | undefined;

const sourceName = (source: Cast["source"]) => ({
  slot: say("法术位", "Spell slot"), wand: say("魔杖", "Wand"), scroll: say("卷轴", "Scroll")
})[source];
const cost = (source: Cast["source"]) => ({
  slot: say("每个目标施放一次，按法术消耗法术位", "One cast per target; spell slots charged as applicable"),
  wand: say("每个目标消耗 1 发充能", "One wand charge per target"),
  scroll: say("每个目标消耗 1 张卷轴", "One scroll per target")
})[source];
const energyName = (energy: typeof energyTypes[number]) => game.i18n.localize(`Reborn.Attack.Type.${energy}`);
const choiceKey = ({ book, spell, item }: Pick<Entry, "book" | "spell" | "item">) =>
  book && spell ? `${book}:${spell}:${item ?? ""}` : "";
const findCaster = (list: Roster, entry: Entry) => list.casters.find(actor => actor.id === entry.caster);
const findChoice = (list: Roster, entry: Entry) => findCaster(list, entry)?.choices.find(choice =>
  choice.cast.source === entry.source && choiceKey(choice.cast) === choiceKey(entry));
const targetAllowed = (list: Roster, choice: Choice, id: string) =>
  !choice.excludedTargets?.includes(id) && list.targets.some(actor => actor.id === id);
const permitted = (list: Roster, entry: Cast) => {
  const choice = findChoice(list, entry);
  return !!choice && choice.energy === !!entry.energy &&
    (!choice.self || entry.targets.length === 1 && entry.targets[0] === entry.caster) &&
    entry.targets.every(id => targetAllowed(list, choice, id));
};

function readPresets(key: string) {
  let raw: string | null | undefined;
  const values: Routine[] = [];
  let warning = "";
  try { raw = localStorage.getItem(key); }
  catch { warning = say("无法读取本地预设。", "Local presets could not be read."); }
  if (raw != null) {
    try {
      if (!fitsStorage(raw)) throw new Error();
      const rows: unknown = JSON.parse(raw);
      if (!Array.isArray(rows) || rows.length > maxPresets) throw new Error();
      for (const row of rows) {
        const parsed = routine.safeParse(row);
        if (parsed.success) values.push(parsed.data);
      }
      if (values.length !== rows.length) throw new Error();
    } catch { warning = say("已忽略无效的本地预设数据。", "Invalid local preset data was ignored."); }
  }
  return { raw, values, warning };
}

export async function openRoutines(): Promise<void> {
  if (active) {
    if (active.closed) ui.notifications.info(say("上一项早操操作尚未结束。", "The previous routine action is still in progress."));
    else active.focus?.();
    return;
  }
  const lifetime = new AbortController();
  const session: Session = { busy: false, closed: false };
  active = session;
  const release = () => {
    if (session.closed && !session.busy && active === session) active = undefined;
  };
  const dispose = () => {
    session.closed = true;
    session.focus = undefined;
    lifetime.abort();
    release();
  };
  let dialog: foundry.applications.api.DialogV2 | undefined;
  try {
    dialog = new foundry.applications.api.DialogV2({
      window: { title: say("一键早操", "Daily buffs"), resizable: true },
      position: { width: Math.min(780, Math.floor(window.innerWidth * .94)) },
      content: '<section class="reborn-routine" data-routine-panel data-pf1-theme></section>',
      modal: false,
      buttons: [{ action: "close", label: say("关闭", "Close"), type: "button" }]
    });
    dialog.addEventListener("close", dispose, { once: true, signal: lifetime.signal });
    await dialog.render({ force: true });
    if (session.closed) return;
    const root = dialog.element.querySelector<HTMLElement>("[data-routine-panel]");
    if (!root) throw new Error("Missing routine panel");
    const native = dialog;
    const refresh = mount(root, session, lifetime.signal, release, () => {
      dispose();
      void native.close({ animate: false }).catch(() => undefined);
    });
    session.focus = () => {
      refresh();
      if (session.closed) return;
      (native as typeof native & { bringToFront?: () => void }).bringToFront?.();
      root.querySelector<HTMLSelectElement>("[data-routine-field=preset]")?.focus();
    };
  } catch {
    dispose();
    await dialog?.close({ animate: false }).catch(() => undefined);
    ui.notifications.error(say("无法打开早操面板。", "Could not open the daily buffs panel."));
  }
}

function mount(root: HTMLElement, session: Session, signal: AbortSignal, release: () => void, close: () => void) {
  const doc = root.ownerDocument;
  const key = storageKey();
  let { raw, values: presets, warning } = readPresets(key);
  let selected = presets.length ? 0 : -1;
  const draftFor = (index: number): Draft => index < 0 ? { name: "", entries: [] } : structuredClone(presets[index]);
  let draft = draftFor(selected), dirty = false, prompt: Prompt | undefined;
  let list = emptyRoster, rosterRead = false;
  const busy = () => session.busy;
  const el = <K extends keyof HTMLElementTagNameMap>(tag: K, text = "") => {
    const node = doc.createElement(tag);
    node.textContent = text;
    return node;
  };
  const part = <T extends HTMLElement>(node: T, key: string) => {
    node.setAttribute(`data-routine-${key}`, "");
    return node;
  };
  const button = (action: string, text: string, disabled = false) => {
    const node = el("button", text);
    node.type = "button";
    node.dataset.routineAction = action;
    node.disabled = disabled;
    return node;
  };
  const setOptions = (node: HTMLSelectElement, items: ReadonlyArray<readonly [string, string]>, value: string) => {
    node.replaceChildren(...items.map(([id, text]) => {
      const option = el("option", text);
      option.value = id;
      return option;
    }));
    node.value = value;
  };
  const select = (field: string, items: ReadonlyArray<readonly [string, string]>, value: string, disabled = false) => {
    const node = el("select");
    node.dataset.routineField = field;
    setOptions(node, items, value);
    node.disabled = disabled;
    return node;
  };
  const label = (text: string, input: HTMLElement) => {
    const node = el("label");
    node.append(el("span", text), input);
    return node;
  };
  const preset = select("preset", [], "");
  const name = el("input");
  name.type = "text";
  name.autocomplete = "off";
  name.maxLength = 60;
  name.dataset.routineField = "name";
  const fresh = button("new", say("新建预设", "New preset"));
  const save = button("save", say("保存预设", "Save preset"));
  const remove = button("delete", say("删除预设", "Delete preset"));
  const refreshButton = button("refresh", say("刷新可用选项", "Refresh choices"));
  const add = button("add", say("添加施法项", "Add cast"));
  const run = button("run", say("执行早操…", "Run routine…"));
  const undo = button("undo", say("撤回最近一次早操…", "Undo last routine…"));
  const confirm = part(el("div"), "confirm");
  const status = part(el("p"), "status");
  status.setAttribute("role", "status");
  status.setAttribute("aria-atomic", "true");
  const storageNotice = part(el("p"), "warning");
  const rosterNotice = part(el("p"), "warning");
  const validation = part(el("p"), "validation");
  const entries = part(el("ol"), "entries");
  const actions = (...nodes: HTMLElement[]) => {
    const row = part(el("div"), "actions");
    row.append(...nodes);
    return row;
  };
  root.append(
    label(say("已保存预设", "Saved presets"), preset), actions(fresh, save, remove, refreshButton),
    confirm, storageNotice, rosterNotice, label(say("预设名称", "Preset name"), name),
    part(el("p", say(
      "每个目标分别施放并单独结算；单体法术添加多个目标也不会免除额外消耗。只有保存后的修改才会保留。",
      "Each target is cast and charged separately. Adding targets to a single-target spell does not waive extra costs. Only saved changes are kept."
    )), "hint"),
    entries, actions(add), validation, actions(run, undo), status
  );
  const message = (text: string, error = false) => {
    status.dataset.routineState = error ? "error" : "info";
    status.textContent = text;
  };
  const prepared = () => {
    const parsed = routine.safeParse(draft);
    return parsed.success && rosterRead && parsed.data.entries.every(entry => permitted(list, entry)) ? parsed.data : undefined;
  };
  const updateControls = () => {
    const ready = prepared();
    const disabled = busy() || !!prompt;
    preset.disabled = busy();
    name.disabled = disabled;
    fresh.disabled = disabled || presets.length >= maxPresets || selected < 0 && !dirty;
    save.disabled = disabled || !ready || !dirty || selected < 0 && presets.length >= maxPresets;
    remove.disabled = disabled || selected < 0;
    refreshButton.disabled = disabled;
    add.disabled = disabled || !rosterRead || !list.casters.length || draft.entries.length >= maxEntries;
    run.disabled = disabled || !ready;
    undo.hidden = !designated();
    undo.disabled = disabled;
    validation.textContent = ready ? dirty ? say("有未保存的修改。", "Unsaved changes.") : ""
      : !routine.shape.name.safeParse(draft.name).success
      ? say("请输入 1–60 个字符的名称，不含尖括号或控制字符。", "Enter a 1–60 character name without angle brackets or control characters.")
      : !draft.entries.length ? say("请至少添加一项施法。", "Add at least one cast.")
      : say("请完成施法项，或修复、移除不可用的选项。", "Complete the casts or repair or remove unavailable choices.");
    storageNotice.textContent = warning;
    rosterNotice.textContent = !rosterRead ? say("无法读取实时名单，请刷新。", "Current choices could not be loaded. Try refreshing.")
      : !list.casters.length ? say("目前没有带可用来源的施法者。", "No casters have eligible sources right now.") : "";
  };

  function drawEntry(entry: Entry, index: number) {
    const caster = findCaster(list, entry);
    const option = findChoice(list, entry);
    const locked = busy() || !!prompt;
    const li = el("li");
    li.dataset.routineEntry = String(index);
    const box = el("fieldset");
    box.append(el("legend", say(`施法 ${index + 1}`, `Cast ${index + 1}`)));
    const issue = rosterRead && entry.caster && routineCasterIssue(entry.caster);
    if (issue) box.append(part(el("p", issue), "warning"));
    const fields = part(el("div"), "fields");
    const presentSources = sources.filter(source => caster?.choices.some(choice => choice.cast.source === source));
    const options = caster?.choices.filter(choice => choice.cast.source === entry.source) ?? [];
    fields.append(
      label(say("施法者", "Caster"), select("caster", [
        ["", entry.caster && !caster ? say("施法者已不可用", "Caster unavailable") : say("选择施法者", "Choose a caster")],
        ...list.casters.map(actor => [actor.id, actor.name] as const)
      ], caster?.id ?? "", locked || !list.casters.length)),
      label(say("来源类型", "Source type"), select("source", [
        ["", entry.source && !presentSources.includes(entry.source) ? say("来源类型已不可用", "Source type unavailable") : say("选择来源类型", "Choose a source type")],
        ...presentSources.map(source => [source, sourceName(source)] as const)
      ], entry.source && presentSources.includes(entry.source) ? entry.source : "", locked || !presentSources.length)),
      label(say("法术与来源", "Spell and source"), select("choice", [
        ["", entry.spell && !option ? say("保存的来源已不可用", "Saved source unavailable") : say("选择法术与来源", "Choose a spell and source")],
        ...options.map(choice => [choiceKey(choice.cast), `${choice.label} — ${cost(choice.cast.source)}`] as const)
      ], option ? choiceKey(option.cast) : "", locked || !options.length))
    );
    if (option?.energy) fields.append(label(say("能量类型", "Energy type"), select("energy", [
      ["", say("选择能量类型", "Choose energy")], ...energyTypes.map(energy => [energy, energyName(energy)] as const)
    ], entry.energy ?? "", locked)));
    box.append(fields);
    if (option) {
      box.append(part(el("p", `${option.label} — ${cost(option.cast.source)}`), "hint"));
      const target = part(el("div"), "targets");
      const notAvailable = entry.targets.filter(id => !targetAllowed(list, option, id)).length;
      if (option.self) {
        target.append(el("p", say(`仅自身：${caster?.name ?? ""}`, `Self only: ${caster?.name ?? ""}`)));
      } else {
        const picked = part(el("ul"), "picked");
        for (const id of entry.targets) {
          const actor = list.targets.find(actor => actor.id === id);
          if (!actor || option.excludedTargets?.includes(id)) continue;
          const item = el("li");
          const forget = button("remove-target", "×", locked);
          forget.value = id;
          forget.setAttribute("aria-label", say(`移除目标：${actor.name}`, `Remove target: ${actor.name}`));
          item.append(el("span", actor.name), forget);
          picked.append(item);
        }
        const others = list.targets.filter(actor => !entry.targets.includes(actor.id) && !option.excludedTargets?.includes(actor.id));
        target.append(picked, label(say(`添加目标（${entry.targets.length}/${maxTargets}）`, `Add target (${entry.targets.length}/${maxTargets})`),
          select("target", [["", say("选择目标", "Choose a target")], ...others.map(actor => [actor.id, actor.name] as const)],
            "", locked || entry.targets.length >= maxTargets || !others.length)));
      }
      const needsReset = (option.self && (entry.targets.length !== 1 || entry.targets[0] !== entry.caster)) ||
        (!option.energy && !!entry.energy);
      if (notAvailable) target.append(part(el("p", say(
        `${notAvailable} 个已保存目标当前不可用。`, `${notAvailable} saved target(s) are unavailable.`
      )), "warning"));
      if (needsReset || notAvailable && !option.self) target.append(button("repair",
        say("清理无效目标或选项", "Clear unavailable targets or options"), locked));
      box.append(target);
    }
    box.append(actions(
      button("up", say("上移", "Move up"), locked || index === 0),
      button("down", say("下移", "Move down"), locked || index === draft.entries.length - 1),
      button("remove", say("移除施法项", "Remove cast"), locked)
    ));
    li.append(box);
    return li;
  }

  function draw(moved?: number) {
    const focused = doc.activeElement as HTMLElement | null;
    const priorRow = focused?.closest<HTMLElement>("[data-routine-entry]")?.dataset.routineEntry;
    const field = focused?.dataset.routineField, action = focused?.dataset.routineAction;
    const focusIndex = moved ?? (priorRow === undefined ? undefined : Number(priorRow));
    applyAppearance(root);
    root.setAttribute("aria-busy", String(busy()));
    setOptions(preset, [
      ["-1", say(`新预设（${presets.length}/${maxPresets} 已保存）`, `New preset (${presets.length}/${maxPresets} saved)`)],
      ...presets.map((value, i) => [String(i), `${i + 1}. ${value.name}`] as const)
    ], String(selected));
    if (name.value !== draft.name) name.value = draft.name;
    confirm.hidden = !prompt;
    confirm.replaceChildren();
    if (prompt) confirm.append(el("p", prompt.kind === "delete"
      ? say("删除已保存的预设？", "Delete this saved preset?")
      : say("放弃未保存的修改并切换预设？", "Discard unsaved changes and switch presets?")),
    actions(button("confirm", say("确认", "Confirm")), button("cancel", say("取消", "Cancel"))));
    entries.replaceChildren(...draft.entries.map(drawEntry));
    updateControls();
    if (focusIndex !== undefined) {
      const row = entries.children[focusIndex] ?? entries.lastElementChild;
      const next = Array.from(row?.querySelectorAll<HTMLElement>("button:enabled, select:enabled") ?? [])
        .find(node => field !== undefined ? node.dataset.routineField === field : node.dataset.routineAction === action);
      (next ?? row?.querySelector<HTMLElement>("select:enabled, button:enabled") ?? add).focus({ preventScroll: true });
    }
  }
  function refresh(redraw = true) {
    if (signal.aborted) return false;
    if (storageKey() !== key) { close(); return false; }
    try {
      list = roster();
      rosterRead = true;
    } catch {
      list = emptyRoster;
      rosterRead = false;
    }
    if (redraw) draw();
    return true;
  }
  const pick = (index: number) => {
    selected = index;
    draft = draftFor(index);
    dirty = false;
    prompt = undefined;
    draw();
  };
  const switchTo = (index: number) => {
    if (index === selected && (index >= 0 || !dirty)) { preset.value = String(selected); draw(); return; }
    if (!dirty) { pick(index); if (index < 0) name.focus(); return; }
    prompt = { kind: "switch", index };
    draw();
    confirm.querySelector<HTMLElement>("button")?.focus();
  };
  function store(next: Routine[]) {
    try {
      if (localStorage.getItem(key) !== raw) {
        message(say("本地预设已在别处更改，请重新打开面板。", "Local presets changed elsewhere. Reopen this panel."), true);
        return false;
      }
      const value = JSON.stringify(next);
      if (!fitsStorage(value)) throw new RangeError("Preset storage limit");
      localStorage.setItem(key, value);
      raw = value;
      presets = next;
      warning = "";
      return true;
    } catch {
      message(say("无法保存本地预设，修改未写入。", "Could not save local presets. Changes were not written."), true);
      return false;
    }
  }
  const withChoice = (choice: Choice, entry: Entry): Entry => ({
    ...choice.cast,
    targets: choice.self ? [choice.cast.caster] : entry.targets,
    ...(choice.energy && entry.energy ? { energy: entry.energy } : {})
  });
  const edit = (index: number, entry: Entry, field: string | undefined, value: string) => {
    const activeChoice = findChoice(list, entry);
    if (field === "caster") {
      const actor = list.casters.find(actor => actor.id === value);
      draft.entries[index] = actor ? { caster: actor.id, targets: [] } : { targets: [] };
    } else if (field === "source") {
      const source = findCaster(list, entry)?.choices.find(choice => choice.cast.source === value)?.cast.source;
      draft.entries[index] = { caster: entry.caster, source, targets: [] };
    } else if (field === "choice") {
      const choice = findCaster(list, entry)?.choices.find(choice => choice.cast.source === entry.source && choiceKey(choice.cast) === value);
      const targets = activeChoice?.self ? [] : entry.targets;
      draft.entries[index] = choice ? withChoice(choice, { ...entry, targets })
        : { caster: entry.caster, source: entry.source, targets: [] };
    } else if (field === "energy" && activeChoice?.energy) {
      entry.energy = energyTypes.find(energy => energy === value);
    } else if (field === "target" && value && activeChoice?.self === false &&
      entry.targets.length < maxTargets && !entry.targets.includes(value) && targetAllowed(list, activeChoice, value)) {
      entry.targets.push(value);
    } else { draw(); return; }
    dirty = true;
    draw();
  };
  async function execute(undoing: boolean) {
    const value = undoing ? undefined : prepared();
    if (undoing ? !designated() : !value) {
      draw();
      message(say("权限或可用选项已变化，请检查后再试。", "Permissions or available choices changed. Review them before trying again."), true);
      return;
    }
    session.busy = true;
    draw();
    message(say("正在处理，请查看确认窗口。", "Working. Check the confirmation window."));
    try {
      if (value) await runRoutine(value);
      else await undoRoutine();
      if (!signal.aborted) message("");
    } catch (error) {
      const reasons: Partial<Record<Failure, string>> = {
        Blocked: say("当前无法执行，请检查权限、来源和剩余次数。", "Cannot proceed. Check permissions, sources, and remaining uses."),
        Conflict: undoing ? say("没有可撤回的最新早操，或记录已变化。", "There is no latest routine to undo, or the record changed.")
          : say("预检数据已变化，请重新检查。", "The preview data changed. Review it and try again."),
        Uncertain: say("结果未确认，请核对记录后再重试。", "The outcome is uncertain. Check the records before retrying."),
        Unavailable: say("操作或负责审批的 GM 当前不可用。", "The action or approving GM is currently unavailable.")
      };
      const reason = error instanceof RoutineCasterError ? error.detail : error instanceof LabError ? reasons[error.code] : undefined;
      if (!signal.aborted) message(reason ?? say("操作失败，请检查当前状态。", "The action failed. Check the current state."), true);
    } finally {
      session.busy = false;
      release();
      refresh();
    }
  }

  root.addEventListener("input", event => {
    if (event.target !== name || busy() || prompt) return;
    draft.name = name.value;
    dirty = true;
    message("");
    updateControls();
  }, { signal });
  root.addEventListener("change", event => {
    const node = event.target as HTMLSelectElement;
    if (node.tagName !== "SELECT" || busy() || !refresh(false)) return;
    message("");
    if (node === preset) {
      const next = Number(preset.value);
      if (Number.isInteger(next) && next >= -1 && next < presets.length) switchTo(next);
      return;
    }
    const row = node.closest<HTMLElement>("[data-routine-entry]");
    const index = Number(row?.dataset.routineEntry);
    if (!prompt && draft.entries[index]) edit(index, draft.entries[index], node.dataset.routineField, node.value);
  }, { signal });
  root.addEventListener("click", event => {
    const node = (event.target as HTMLElement).closest<HTMLButtonElement>("[data-routine-action]");
    if (!node || node.disabled || busy() || !refresh(false)) return;
    const action = node.dataset.routineAction;
    if (prompt && action !== "confirm" && action !== "cancel") return;
    message("");
    if (action === "refresh") { draw(); return; }
    if (action === "cancel") { prompt = undefined; draw(); preset.focus(); return; }
    if (action === "new") { switchTo(-1); return; }
    if (action === "delete") { prompt = { kind: "delete" }; draw(); confirm.querySelector<HTMLElement>("button")?.focus(); return; }
    if (action === "confirm" && prompt?.kind === "switch") { pick(prompt.index); name.focus(); return; }
    if (action === "confirm" && prompt?.kind === "delete") {
      prompt = undefined;
      const next = presets.filter((_, i) => i !== selected);
      if (store(next)) {
        pick(Math.min(selected, presets.length - 1));
        message(say("预设已删除。", "Preset deleted."));
      } else draw();
      preset.focus();
      return;
    }
    if (action === "save") {
      const value = prepared();
      if (!value) {
        draw();
        message(say("选项已变化，无法保存。", "Choices changed. The preset was not saved."), true);
        return;
      }
      const index = selected < 0 ? presets.length : selected;
      const next = presets.slice();
      next[index] = value;
      if (next.length <= maxPresets && store(next)) {
        pick(index);
        message(say("预设已保存到此浏览器。", "Preset saved in this browser."));
      }
      return;
    }
    if (action === "run" || action === "undo") {
      if (event.detail <= 1) void execute(action === "undo");
      return;
    }
    if (action === "add" && draft.entries.length < maxEntries && list.casters.length) {
      draft.entries.push({ targets: [] });
      dirty = true;
      draw();
      entries.lastElementChild?.querySelector<HTMLSelectElement>("select")?.focus();
      return;
    }
    const index = Number(node.closest<HTMLElement>("[data-routine-entry]")?.dataset.routineEntry);
    const entry = draft.entries[index];
    if (!entry) { draw(); return; }
    let moved: number | undefined;
    if (action === "remove") draft.entries.splice(index, 1);
    else if (action === "remove-target") entry.targets = entry.targets.filter(id => id !== node.value);
    else if (action === "repair") {
      const choice = findChoice(list, entry);
      if (!choice) { draw(); return; }
      draft.entries[index] = withChoice(choice, { ...entry, targets: entry.targets.filter(id => targetAllowed(list, choice, id)) });
    } else if (action === "up" || action === "down") {
      moved = index + (action === "up" ? -1 : 1);
      if (!draft.entries[moved]) return;
      [draft.entries[index], draft.entries[moved]] = [draft.entries[moved], entry];
    } else return;
    dirty = true;
    draw(moved);
  }, { signal });
  root.addEventListener("keydown", event => {
    if (event.target === name && event.key === "Enter" && !event.isComposing) event.preventDefault();
  }, { signal });

  let queued = false;
  const schedule = () => {
    if (queued || signal.aborted) return;
    queued = true;
    queueMicrotask(() => { queued = false; refresh(); });
  };
  const hookIds: [string, number][] = [];
  signal.addEventListener("abort", () => {
    for (const [event, id] of hookIds) Hooks.off(event, id);
    root.replaceChildren();
  }, { once: true });
  if (typeof Hooks !== "undefined") {
    const on = (event: string) => (Hooks as unknown as { on(key: string, callback: () => void): number }).on(event, schedule);
    for (const event of ["createActor", "updateActor", "deleteActor", "createItem", "updateItem", "deleteItem",
      "updateUser", "userConnected", "updateSetting", "createSetting", "deleteSetting", "createCombat", "updateCombat",
      "deleteCombat", "createCombatant", "updateCombatant", "deleteCombatant", "createToken", "updateToken", "deleteToken"]) {
      const id = on(event);
      if (typeof id === "number") hookIds.push([event, id]);
    }
  }
  doc.defaultView?.addEventListener("focus", schedule, { signal });
  refresh();
  return refresh;
}
