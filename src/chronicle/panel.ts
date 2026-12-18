import { scope, writerEpoch } from "../lab/authority";
import { paintPanel, panelPages } from "../ux/tool-panel";
import { projection } from "./export";
import { channels, type Filter, type Format, type Options, type Row, type View } from "./model";
import { chronicleReview, finishChronicleBatch, insert, load, options, remove, saveOptions } from "./service";
import { authorize } from "./store";

type Say = (zh: string, en: string) => string;
type Query = { filter: Filter; view: View; format: Format };
type Preview = { key: string; format: Format; gm: boolean; count: number; revision: string; signature: string };
const day = 86_400;
const formats: Record<Format, string> = {
  md: "text/markdown", txt: "text/plain", json: "application/json", csv: "text/csv"
};
let active: AbortController | undefined;

function download(doc: Document, content: string, format: Format, name: string) {
  const url = URL.createObjectURL(new Blob([content], { type: `${formats[format]};charset=utf-8` }));
  const anchor = doc.createElement("a");
  anchor.href = url;
  anchor.download = `${name}-${new Date().toISOString().replaceAll(":", "-")}.${format}`;
  try {
    // Foundry handles clicks on attached links as navigation, cancelling text downloads.
    anchor.click();
  } finally {
    window.setTimeout(() => URL.revokeObjectURL(url), 30000);
  }
}

export async function openChronicle(): Promise<void> {
  const zh = /^(cn|zh)([-_]|$)/i.test(game.i18n.lang);
  const say: Say = (cn, en) => zh ? cn : en;
  const denied = say("只有当前指定的在线正式 GM（非助理）可以管理编年史。", "Only the designated, connected full GM (not an assistant) can manage the chronicle.");
  try {
    authorize();
  } catch {
    ui.notifications.warn(denied);
    return;
  }
  if (active) return;
  const epoch=writerEpoch();
  const lifetime = active = new AbortController();
  const { signal } = lifetime;
  let dialog: foundry.applications.api.DialogV2 | undefined;
  let root: HTMLElement | undefined;
  let opening = true;
  let closing = false;
  let working = false;
  const release = () => {
    if (active === lifetime && signal.aborted && !opening && !closing && !working) active = undefined;
  };
  const busy = (value: boolean) => { working = value; release(); };
  const closeNative = async () => {
    try { await dialog?.close({ animate: false }); }
    catch { root?.replaceChildren(); }
    finally { closing = false; release(); }
  };
  const close = () => {
    if (signal.aborted) return;
    closing = true;
    lifetime.abort();
    if (!opening) void closeNative();
  };
  const guard = () => {
    if (signal.aborted) return false;
    try { authorize(); if (writerEpoch()===epoch) return true; }
    catch { close(); ui.notifications.warn(denied); return false; }
    close();
    ui.notifications.warn(denied);
    return false;
  };
  const theme = () => {
    if (!root || signal.aborted) return;
    paintPanel(root);
  };
  try {
    const setting = ({ key }: { key: string }) => {
      if (key === `${scope}.labGM`) guard();
      if (key === `${scope}.theme`) theme();
    };
    const hooks: [string, unknown][] = [
      ["createSetting", Hooks.on("createSetting", setting)],
      ["updateSetting", Hooks.on("updateSetting", setting)],
      ["deleteSetting", Hooks.on("deleteSetting", setting)],
      ["updateUser", Hooks.on("updateUser", () => { guard(); })],
      ["userConnected", Hooks.on("userConnected", () => { guard(); })]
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
    dialog = new foundry.applications.api.DialogV2({
      window: { title: say("编年史", "Chronicle"), resizable: true },
      position: { width: Math.min(780, Math.floor(window.innerWidth * .94)) },
      content: '<section class="reborn-chronicle" data-chronicle data-pf1-panel="chronicle" data-pf1-theme></section>',
      modal: false,
      buttons: [{ action: "close", label: say("关闭", "Close"), type: "button" }]
    });
    dialog.addEventListener("close", () => { lifetime.abort(); release(); }, { signal, once: true });
    await dialog.render({ force: true });
    if (!guard()) return;
    root = dialog.element.querySelector<HTMLElement>("[data-chronicle]") ?? undefined;
    if (!root) throw new Error("Missing chronicle root");
    theme();
    mount(root, say, zh, signal, guard, busy);
    dialog.setPosition({left:null,top:null});
  } catch {
    if (!signal.aborted) {
      close();
      ui.notifications.error(say("无法打开编年史。", "Could not open the chronicle."));
    }
  } finally {
    opening = false;
    if (closing) await closeNative();
    release();
  }
}

function mount(
  root: HTMLElement, say: Say, zh: boolean, signal: AbortSignal, guard: () => boolean, busy: (value: boolean) => void
) {
  const doc = root.ownerDocument;
  const el = <K extends keyof HTMLElementTagNameMap>(tag: K, text = "") => {
    const node = doc.createElement(tag);
    node.textContent = text;
    return node;
  };
  const mark = <T extends HTMLElement>(node: T, key: string, value = "") => {
    node.setAttribute(`data-chronicle-${key}`, value);
    return node;
  };
  const listen = <K extends keyof HTMLElementEventMap>(
    node: HTMLElement, event: K, callback: (event: HTMLElementEventMap[K]) => void
  ) => node.addEventListener(event, callback, { signal });
  const button = (action: string, label: string, click: () => void) => {
    const node = mark(el("button", label), "action", action);
    node.type = "button";
    listen(node, "click", click);
    return node;
  };
  const field = (label: string, input: HTMLElement) => {
    const node = el("label");
    node.append(el("span", label), input);
    return node;
  };
  const group = (title: string) => {
    const node = el("fieldset");
    node.append(el("legend", title));
    return node;
  };
  const layout = (className: string, ...children: Node[]) => {
    const node = el("div");
    node.className = className;
    node.append(...children);
    return node;
  };
  const hint = (text: string) => {
    const node = el("p", text);
    node.className = "chronicle-hint";
    return node;
  };
  const input = (key: string, type: string, step?: string) => {
    const node = mark(el("input"), key);
    node.type = type;
    if (step) node.step = step;
    return node;
  };
  const option = (value: string, label: string) => {
    const node = el("option", label);
    node.value = value;
    return node;
  };
  const choice = (key: string, values: readonly (readonly [string, string])[]) => {
    const node = mark(el("select"), key);
    for (const [value, label] of values) node.append(option(value, label));
    return node;
  };

  const status = mark(el("p"), "status");
  status.setAttribute("role", "status");
  const feedback = (message: string, error = false) => {
    status.textContent = message;
    status.classList.toggle("chronicle-error", error);
  };
  let working = false;
  let saved: Options | undefined;
  let preview: Preview | undefined;
  let chapters: Pick<Row, "id" | "text" | "secret">[] = [];

  const capture = group(say("自动采集", "Automatic capture"));
  const switches = layout("chronicle-switches");
  const labels: Record<keyof Options, string> = {
    chronicle: say("启用自动采集", "Enable automatic capture"),
    battle: say("战斗", "Combat"), travel: say("旅行", "Travel"), time: say("时间", "Time"),
    loot: say("战利品", "Loot"), trade: say("交易", "Trade"), craft: say("制作", "Crafting"),
    gm: say("自动全量录入 GM 发言", "Automatically record all GM messages"),
    ic: say("录入角色发言（IC）", "Record in-character (IC) chat")
  };
  const toggles = (["chronicle", ...channels] as const).map(key => {
    const node = mark(el("input"), "option", key);
    node.type = "checkbox";
    const label = field(labels[key], node);
    if (key === "chronicle" || key === "gm" || key === "ic") label.classList.add("chronicle-wide");
    switches.append(label);
    if (key === "gm") {
      const notice = mark(hint(say(
        "开启 GM 发言全量录入时，私聊也会作为私密记录收录；GM 导出和完整备份会包含这些内容。",
        "Recording all GM messages also captures whispers as private entries. GM exports and complete backups include them."
      )), "whisper-warning");
      notice.id = "reborn-chronicle-whisper-warning";
      node.setAttribute("aria-describedby", notice.id);
      notice.classList.add("chronicle-wide");
      switches.append(notice);
    }
    listen(node, "change", () => { if (guard()) sync(); });
    return { key, node };
  });
  const save = button("save-options", say("保存采集设置", "Save capture settings"), () => void run(
    say("未能保存采集设置。", "Could not save capture settings."), async () => {
      if (!saved) return;
      const latest = { ...options() };
      for (const { key, node } of toggles) if (node.checked !== saved[key]) latest[key] = node.checked;
      if (!guard()) return;
      await saveOptions(latest);
      if (!guard()) return;
      readOptions();
      feedback(say("已保存采集设置。", "Capture settings saved."));
    }
  ));
  capture.append(hint(say("关闭采集不影响手动记录、查阅、导出或删除。", "Turning capture off does not affect manual entries, browsing, export, or deletion.")), switches, save);

  const manual = group(say("手动记录", "Manual entry"));
  const kind = choice("entry-kind", [["chapter", say("章标", "Chapter marker")], ["note", say("便签", "Note")]]);
  const secret = input("entry-secret", "checkbox");
  const text = mark(el("textarea"), "entry-text");
  text.rows = 2;
  const add = button("insert", say("添加记录", "Add entry"), () => void run(
    say("未能添加记录。", "Could not add the entry."), async () => {
      const entry = text.value.trim();
      if (!entry || !guard()) return;
      clearPreview();
      const entryKind = kind.value === "chapter" ? "chapter" : "note";
      await insert(entryKind, entry, secret.checked);
      if (!guard()) return;
      text.value = "";
      if (entryKind === "chapter") {
        try {
          const rows = await load();
          if (!guard()) return;
          updateChapters(rows);
        } catch {
          if (guard()) feedback(say("章标已添加；章节列表暂未刷新，请重新预览。", "Chapter saved, but the chapter list could not refresh. Preview again."), true);
          return;
        }
      }
      feedback(say("已添加记录。", "Entry added."));
    }
  ));
  listen(text, "input", () => { if (guard()) sync(); });
  manual.append(layout("chronicle-grid", field(say("类型", "Kind"), kind), field(say("私密（仅 GM）", "Private (GM only)"), secret)),
    field(say("内容", "Text"), text), add);

  const slicing = group(say("筛选与导出", "Filters & export"));
  const unit = choice("world-unit", [["seconds", say("秒", "Seconds")], ["days", say("天", "Days")]]);
  const from = input("from", "number", "any"), to = input("to", "number", "any");
  const since = input("since", "datetime-local", "1"), until = input("until", "datetime-local", "1");
  const chapter = mark(el("select"), "chapters");
  chapter.multiple = true;
  chapter.size = 4;
  const audience = choice("view", [["public", say("公开", "Public")], ["gm", say("GM（含私密）", "GM (includes private)")]]);
  const detail = choice("detail", [["full", say("逐动作", "Action by action")], ["brief", say("梗概", "Summary")]]);
  const format = choice("format", [["md", "Markdown (.md)"], ["txt", say("纯文本 (.txt)", "Plain text (.txt)")], ["json", "JSON (.json)"], ["csv", "CSV (.csv)"]]);
  const clearChapters = button("clear-chapters", say("清空章节选择", "Clear chapter selection"), () => {
    if (!guard()) return;
    for (const item of Array.from(chapter.selectedOptions)) item.selected = false;
    changed();
    showChapters();
  });
  const show = button("preview", say("读取并预览", "Load & preview"), () => void run(
    say("未能生成预览。", "Could not generate the preview."), makePreview
  ));
  const exportPreview = button("download", say("下载当前预览", "Download this preview"), () => void run(
    say("未能下载预览。", "Could not download the preview."), async () => {
      const snapshot = currentPreview(), criteria = query();
      if (!snapshot || !criteria) return;
      const rows = await load();
      if (!guard() || snapshot !== currentPreview()) return;
      const current = projection(rows, criteria.filter, criteria.view, criteria.format);
      if (current.revision !== snapshot.revision || current.signature !== snapshot.signature) {
        clearPreview();
        feedback(say("记录已变化，请重新预览。", "Entries changed. Preview again."), true);
        return;
      }
      download(doc, current.file, snapshot.format, snapshot.gm ? "chronicle-gm" : "chronicle-public");
      feedback(say("已请求下载预览文件。", "Preview download requested."));
    }
  ));
  const begin = button("delete", say("删除预览所选记录…", "Delete previewed entries…"), () => {
    if (!guard() || working) return;
    const snapshot = currentPreview();
    if (!snapshot?.count) return;
    confirmationText.textContent = say(
      `将永久删除这次预览选中的 ${snapshot.count} 条原始记录。建议先下载完整备份并确认文件已保存。`,
      `This permanently deletes the ${snapshot.count} source entries selected by this preview. Download the complete backup first and verify it was saved.`
    );
    confirmation.hidden = false;
    sync();
    confirmBackup.focus();
  });
  const count = mark(el("p"), "count");
  count.setAttribute("role", "status");
  const output = mark(el("pre"), "preview");
  output.tabIndex = 0;
  output.hidden = true;
  output.setAttribute("aria-label", say("文件预览", "File preview"));
  const backup = (action: string) => button(action, say("下载完整 GM 备份（原始 JSON）", "Download complete GM backup (raw JSON)"), () => void run(
    say("未能下载完整备份。", "Could not download the complete backup."), async () => {
      const rows = await load();
      if (!guard()) return;
      const content = JSON.stringify(rows, null, 2).replace(/[<>&\u2028\u2029]/g,
        char => `\\u${char.charCodeAt(0).toString(16).padStart(4, "0")}`);
      if (!guard()) return;
      download(doc, content, "json", "chronicle-complete-gm-backup");
      feedback(say("已请求下载完整备份；请确认文件已保存。", "Complete backup download requested. Verify it was saved."));
    }
  ));
  const backupAll = backup("backup");
  const confirmation = mark(el("section"), "confirmation");
  confirmation.setAttribute("aria-label", say("确认删除", "Confirm deletion"));
  confirmation.hidden = true;
  const confirmationText = el("p");
  const confirmBackup = backup("confirm-backup");
  const cancel = button("cancel-delete", say("取消删除", "Cancel deletion"), () => {
    if (!guard()) return;
    closeConfirmation();
    begin.focus();
  });
  const confirm = button("confirm-delete", say("确认永久删除", "Confirm permanent deletion"), () =>
    void run(say("未能确认删除结果；请重新预览后核对。", "Deletion could not be verified. Preview again to check the result."), deletePreview)
  );
  confirmation.append(confirmationText, layout("chronicle-actions", confirmBackup, cancel, confirm));
  slicing.append(
    hint(say("时间边界包含端点；现实时间按本地时区。游戏时间、现实时间和章节取交集，留空不限。", "Limits are inclusive; real dates use your local time zone. Game time, real time, and chapters intersect. Leave fields blank for no limit.")),
    layout("chronicle-grid", field(say("游戏时间单位", "Game time unit"), unit), field(say("游戏起点", "Game time from"), from),
      field(say("游戏终点", "Game time to"), to), field(say("现实起点", "Local start"), since), field(say("现实终点", "Local end"), until)),
    field(say("章节（可多选）", "Chapters (multiple allowed)"), chapter),
    layout("chronicle-actions", clearChapters, hint(say("未选章节表示全部；读取预览时同步章节列表。", "No chapters selected means all chapters. Loading a preview refreshes the chapter list."))),
    layout("chronicle-grid", field(say("视角", "Audience"), audience), field(say("明细", "Detail"), detail), field(say("格式", "Format"), format)),
    layout("chronicle-actions", show, exportPreview), count, output,
    layout("chronicle-actions", backupAll, begin),
    hint(say("完整备份忽略筛选，包含私密内容，请妥善保管。公开预览不会删除私密记录；梗概仍按所选原始记录计数和删除。",
      "The complete backup ignores filters and includes private content. Store it securely. Public previews never delete private entries; summaries count and delete their selected source entries.")),
    confirmation
  );
  const review = group(say("待核对与撤回", "Pending review & withdrawals"));
  const reviewRows = el("div");
  reviewRows.setAttribute("data-chronicle-review", "");
  const reviewFailure = say("待核对状态不可读；请刷新核对，不要重复录入。", "Review status unavailable. Refresh before entering anything again.");
  review.append(hint(say(
    "未确认批次暂不导出。核对原 GM、代际及写入状态后，可补记缺失行；已撤回的记录不会补记。",
    "Unconfirmed batches are excluded from exports. After checking the original GM, epoch, and write statuses, confirm the missing entries. Withdrawn entries will not be restored."
  )), button("review", say("刷新待核对", "Refresh review"), () => void run(reviewFailure, refreshReview)), reviewRows);
  const title = say("编年史", "Chronicle");
  root.append(el("h2", title));
  panelPages(root, title, [
    { key: "capture", label: say("采集", "Capture"), content: capture },
    { key: "manual", label: say("记录", "Entry"), content: manual },
    { key: "review", label: say("核对", "Review"), content: review },
    { key: "export", label: say("筛选与导出", "Filter & export"), content: slicing }
  ]);
  root.append(status);
  signal.addEventListener("abort", () => {
    preview = undefined;
    chapters = [];
    text.value = "";
    chapter.replaceChildren();
    output.textContent = "";
    root.replaceChildren();
  }, { once: true });
  listen(root, "keydown", event => {
    if (event.key !== "Enter" || event.isComposing) return;
    const tag = (event.target as HTMLElement | null)?.tagName;
    if (tag === "INPUT" || tag === "SELECT" || tag === "TEXTAREA") {
      event.stopPropagation();
      if (tag === "INPUT") event.preventDefault();
    }
  });

  function readOptions() {
    saved = { ...options() };
    for (const { key, node } of toggles) node.checked = saved[key];
  }

  function sync() {
    root.setAttribute("aria-busy", String(working));
    capture.disabled = working || !saved;
    manual.disabled = slicing.disabled = review.disabled = working;
    save.disabled = !saved || !toggles.some(({ key, node }) => node.checked !== saved?.[key]);
    add.disabled = !text.value.trim();
    clearChapters.disabled = !chapter.selectedOptions.length;
    exportPreview.disabled = !preview;
    begin.disabled = !preview?.count;
    confirm.disabled = Boolean(confirmation.hidden) || !preview?.count;
  }

  async function run(error: string, task: () => Promise<void>) {
    if (!guard() || working) return;
    working = true;
    busy(true);
    feedback("");
    sync();
    try { await task(); }
    catch { if (guard()) feedback(error, true); }
    finally {
      working = false;
      busy(false);
      if (!signal.aborted) sync();
    }
  }

  async function refreshReview() {
    reviewRows.replaceChildren();
    const data=await chronicleReview();
    if (!guard()) return;
    const states:Record<string,string>={
      written:say("已写","Written"),unwritten:say("未写","Unwritten"),
      withdrawn:say("已撤回","Withdrawn"),conflict:say("冲突","Conflict")
    };
    if (!data.pending.length && !data.withdrawals.length)
      reviewRows.append(hint(say("暂无待核对项。","Nothing pending review.")));
    for (const batch of data.pending) {
      const box=el("details");
      box.append(el("summary", `${batch.id} · GM ${batch.gm} · ${batch.epoch}${batch.durable?"":` · ${say("仅本窗口","This window only")}`}`));
      const list=el("ul");
      for (const r of batch.entries) list.append(el("li",`${r.id}${r.ref?` · ${r.ref}`:""} · ${states[r.status]}`));
      const confirmWrite=button("verify-batch",say("确认并补记缺失行", "Confirm & write missing entries"),()=>void run(
        reviewFailure, async()=>{
          clearPreview();
          await finishChronicleBatch(batch.id);
          if (!guard()) return;
          await refreshReview();
          if (guard()) feedback(say("该批次已核对。","Batch reconciled."));
        }
      ));
      confirmWrite.disabled=batch.entries.some(r=>r.status==="conflict");
      box.append(list,confirmWrite);
      reviewRows.append(box);
    }
    for (const r of data.withdrawals) reviewRows.append(hint(`${r.ref} · GM ${r.gm} · ${r.epoch} · ${say(
      "已停止导出，旧行尚待清除。","Suppressed from export; stale rows still need removal."
    )}`));
  }

  function showChapters(keepMissing = true) {
    const selected = new Set(Array.from(chapter.selectedOptions, node => node.value));
    chapter.replaceChildren();
    for (const row of chapters) {
      if (row.secret && audience.value !== "gm") continue;
      const node = option(row.id, row.text);
      node.selected = selected.delete(row.id);
      chapter.append(node);
    }
    if (keepMissing) for (const id of selected) {
      const missing = option(id, say("所选章节已不可用", "Selected chapter unavailable"));
      missing.selected = true;
      chapter.append(missing);
    }
  }

  function updateChapters(rows: readonly Row[]) {
    chapters = rows.filter(row => row.kind === "chapter").map(({ id, text, secret }) => ({ id, text, secret }));
    showChapters();
  }

  function closeConfirmation() {
    confirmation.hidden = true;
    confirmationText.textContent = "";
    sync();
  }

  function clearPreview() {
    preview = undefined;
    output.textContent = "";
    output.hidden = true;
    count.textContent = say("尚无当前预览。", "No current preview.");
    count.dataset.chronicleCount = "";
    closeConfirmation();
  }

  function changed() {
    if (!guard()) return;
    feedback("");
    clearPreview();
  }

  const converted = new Map<HTMLInputElement, { display: string; seconds: number }>();
  const world = (node: HTMLInputElement, factor: number) => {
    if (node.validity.badInput) return NaN;
    if (!node.value) return undefined;
    const last = converted.get(node);
    return last?.display === node.value ? last.seconds : node.valueAsNumber * factor;
  };
  const factor = () => unit.value === "days" ? day : 1;
  let previousFactor = factor();
  listen(unit, "change", () => {
    if (!guard()) return;
    const next = factor();
    for (const node of [from, to]) {
      const seconds = world(node, previousFactor);
      if (seconds === undefined || !Number.isFinite(seconds)) continue;
      node.value = String(seconds / next);
      converted.set(node, { display: node.value, seconds });
    }
    previousFactor = next;
    changed();
  });
  for (const node of [from, to, since, until]) listen(node, "input", () => { converted.delete(node); changed(); });
  for (const node of [chapter, detail, format]) listen(node, "change", changed);
  listen(audience, "change", () => {
    if (!guard()) return;
    showChapters(false);
    changed();
  });

  function local(node: HTMLInputElement) {
    if (node.validity.badInput) return NaN;
    if (!node.value) return undefined;
    const date = new Date(node.value);
    const stamp = date.getTime();
    return stamp >= 0 && stamp - date.getTimezoneOffset() * 60_000 === node.valueAsNumber ? stamp : NaN;
  }

  function query(): Query | undefined {
    const a = world(from, factor()), b = world(to, factor()), c = local(since), d = local(until);
    const valid = (first?: number, last?: number) =>
      (first === undefined || Number.isFinite(first)) && (last === undefined || Number.isFinite(last)) &&
      (first === undefined || last === undefined || first <= last);
    if (!valid(a, b) || !valid(c, d)) return undefined;
    return {
      filter: { from: a, to: b, since: c, until: d, chapters: Array.from(chapter.selectedOptions, node => node.value).sort() },
      view: { gm: audience.value === "gm", brief: detail.value === "brief", zh },
      format: format.value as Format
    };
  }

  function currentPreview() {
    if (preview && preview.key !== JSON.stringify(query())) clearPreview();
    return preview;
  }

  async function makePreview() {
    clearPreview();
    const criteria = query();
    if (!criteria) {
      feedback(say("请输入有效的时间范围，起点不能晚于终点。", "Enter valid time ranges with each start at or before its end."), true);
      return;
    }
    const key = JSON.stringify(criteria);
    const rows = await load();
    if (!guard() || key !== JSON.stringify(query())) return;
    updateChapters(rows);
    const {selected:visible, file, revision, signature} = projection(rows, criteria.filter, criteria.view, criteria.format);
    if (!guard()) return;
    preview = { key, format: criteria.format, gm: criteria.view.gm, count: visible.length, revision, signature };
    count.dataset.chronicleCount = String(visible.length);
    count.textContent = say(`所选原始记录：${visible.length} 条`, `Selected source entries: ${visible.length}`);
    output.textContent = file;
    output.hidden = false;
  }

  async function deletePreview() {
    const expected = currentPreview(), criteria = query();
    if (!expected?.count || !criteria || confirmation.hidden) return;
    closeConfirmation();
    const rows = await load().catch(error => { if (!signal.aborted) clearPreview(); throw error; });
    if (!guard()) return;
    if (expected !== currentPreview()) return;
    const {selected, revision, signature} = projection(rows, criteria.filter, criteria.view, criteria.format);
    const ids = new Set(selected.map(row => row.id));
    // Revalidate the exact source rows and refuse IDs that could also address an unselected row.
    const stale = revision !== expected.revision || signature !== expected.signature || ids.size !== selected.length ||
      rows.filter(row => ids.has(row.id)).length !== selected.length;
    clearPreview();
    updateChapters(rows);
    if (stale) {
      feedback(say("记录已变化，未删除任何内容。请重新预览并确认。", "The entries changed. Nothing was deleted; preview again and reconfirm."), true);
      return;
    }
    if (!guard()) return;
    await remove(selected, expected.revision);
    if (!guard()) return;
    updateChapters(rows.filter(row => !ids.has(row.id)));
    feedback(say(`已删除 ${selected.length} 条原始记录。`, `Deleted ${selected.length} source entries.`));
  }

  if (!guard()) return;
  readOptions();
  clearPreview();
  void run(say("未能读取章节列表；请重试预览。", "Could not load chapters. Try previewing again."), async () => {
    const rows = await load();
    if (guard()) updateChapters(rows);
  });
}
