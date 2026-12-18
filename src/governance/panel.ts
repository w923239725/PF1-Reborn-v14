import { cn, designated } from "../character/actor";
import { readPolicy, savePolicy, type Policy } from "./policy";
import { resources } from "./registry";
import { sampleRefs } from "../forms/library";
import { resourceId } from "./sources";
import { paintPanel } from "../ux/tool-panel";

type Ban = Policy["bans"][number];
type Kind = Ban["kind"];
type Scope = Exclude<Kind, "content">;
type View = Kind | "rules";
type Ref = Pick<Ban, "kind" | "id">;
type Target = Ref & { name: string; detail: string; terms: string; book?: string; pack?: string };
type Rule = Ref & { mode: "disabled" | "ban"; reason?: string };
type State = { view: View; query: string; page: number; manual: string; editing?: Ref };

const say = (zh: string, en: string) => cn() ? zh : en;
const title = () => say("书目与内容治理", "Content governance");
const kinds = ["book", "pack", "content"] as const;
const views = [...kinds, "rules"] as const;
const pageSize = 25;
const same = (a: Ref, b: Ref) => a.kind === b.kind && a.id === b.id;
const normalize = (s: string) => s.normalize("NFKC").toLowerCase();
const disabledKey = (kind: Scope) => kind === "book" ? "disabledBooks" : "disabledPacks";
const kindName = (kind: View): string => ({
  book: say("书籍", "Books"), pack: say("资料包", "Packs"),
  content: say("单条内容", "Content"), rules: say("已有限制", "Existing restrictions")
})[kind];
const noPermission = () => ui.notifications.warn(say("只有指定 GM 可以编辑内容治理。", "Only the designated GM can edit content governance."));

function bilingual(zh: string, en: string) {
  const names = cn() ? [zh, en] : [en, zh];
  return [...new Set(names.filter(Boolean))].join(" / ");
}

function target(kind: Kind, id: string, name: string, detail: string): Target {
  return { kind, id, name, detail, terms: normalize(`${name} ${id} ${detail}`) };
}

function catalog() {
  const groups = { book: new Map<string, Target>(), pack: new Map<string, Target>(), content: new Map<string, Target>() };
  const packs = new Map<string, Set<string>>();
  const typeNames: Readonly<Record<string, string>> = {
    npc: say("生物", "Creature"), character: say("角色", "Character"), race: say("种族", "Race"), class: say("职业", "Class"),
    gear: say("装备", "Gear"), feat: say("专长", "Feat"), spell: say("法术", "Spell"),
    trait: say("特性", "Trait"), skill: say("技能", "Skill")
  };
  for (const r of [...resources(),...sampleRefs]) {
    const book = bilingual(r.sourceBook.cn, r.sourceBook.en);
    if (!groups.book.has(r.sourceBook.id)) {
      groups.book.set(r.sourceBook.id, target("book", r.sourceBook.id, book, ""));
    }
    const packBooks = packs.get(r.sourcePack) ?? new Set<string>();
    packBooks.add(`${book} (${r.sourceBook.id})`);
    packs.set(r.sourcePack, packBooks);
    const detail = [Object.hasOwn(typeNames, r.type) ? typeNames[r.type] : r.type, book, r.sourceBook.id, r.sourcePack]
      .filter(Boolean).join(" · ");
    const row = target("content", r.contentId, bilingual(r.cn.name, r.en.name), detail);
    groups.content.set(r.contentId, { ...row, terms: `${row.terms} ${normalize(r.type)}`, book: r.sourceBook.id, pack: r.sourcePack });
  }
  for (const [id, books] of packs) groups.pack.set(id, target("pack", id, id, [...books].join(" · ")));
  const sorted = (kind: Kind) => [...groups[kind].values()]
    .sort((a, b) => a.name.localeCompare(b.name, cn() ? "zh" : "en") || a.id.localeCompare(b.id));
  return { groups, rows: { book: sorted("book"), pack: sorted("pack"), content: sorted("content") } };
}

function mount(root: HTMLElement, draft: Policy, source: ReturnType<typeof catalog>, state: State) {
  paintPanel(root);
  const doc = root.ownerDocument;
  const el = <K extends keyof HTMLElementTagNameMap>(tag: K, text = "") => {
    const node = doc.createElement(tag);
    node.textContent = text;
    return node;
  };
  const control = (key: string, text: string, onClick: () => void) => {
    const node = el("button", text);
    node.type = "button";
    node.dataset.governance = key;
    node.addEventListener("click", onClick);
    return node;
  };
  const wrap = (text: string, field: HTMLElement) => {
    const label = el("label");
    label.append(el("span", text), field);
    return label;
  };
  const rowBox = (ref: Ref, mode?: Rule["mode"]) => {
    const row = el("li");
    row.dataset.governance = "row";
    row.dataset.kind = ref.kind;
    row.dataset.id = ref.id;
    if (mode) row.dataset.mode = mode;
    return row;
  };
  const description = (ref: Ref, row?: Target) => {
    const name = el("div");
    name.append(el("strong", row?.name || ref.id));
    if (row?.name && row.name !== ref.id) name.append(el("code", ref.id));
    if (row?.detail) name.append(el("small", row.detail));
    if (!row) name.append(el("small", say("未列入当前目录（手填或历史 ID）", "Not in the current catalog (manual or historical ID)")));
    return name;
  };
  const privacy = el("p", say(
    "禁用理由会向玩家公开。请勿填写私密信息、剧情剧透或玩家资料。所有改动仅在确认保存后生效。",
    "Ban reasons are public to players. Do not include private information, spoilers, or player details. Changes take effect only after you confirm and save."
  ));
  privacy.dataset.governance = "privacy";
  const tabs = el("nav");
  tabs.setAttribute("aria-label", title());
  tabs.dataset.governance = "views";
  const tabButtons = views.map(view => {
    const button = control("view", kindName(view), () => {
      state.view = view;
      state.page = 0;
      draw();
    });
    button.dataset.view = view;
    return button;
  });
  tabs.append(...tabButtons);
  const search = el("input");
  search.type = "search";
  search.autocomplete = "off";
  search.dataset.governance = "search";
  search.value = state.query;
  search.addEventListener("keydown", event => {
    if (event.key !== "Enter" || event.isComposing) return;
    event.preventDefault();
    event.stopPropagation();
  });
  search.addEventListener("input", () => {
    state.query = search.value;
    state.page = 0;
    draw();
  });
  const help = el("p");
  const feedback = el("p");
  feedback.setAttribute("role", "status");
  feedback.dataset.governance = "feedback";
  const manual = el("div");
  manual.dataset.governance = "manual";
  const manualId = el("input");
  manualId.type = "text";
  manualId.autocomplete = "off";
  manualId.spellcheck = false;
  manualId.dataset.governance = "manual-id";
  manualId.value = state.manual;
  manualId.addEventListener("input", () => { state.manual = manualId.value; feedback.textContent = ""; });
  const addManual = () => {
    const id = manualId.value.trim();
    if (!resourceId.safeParse(id).success) {
      feedback.textContent = say("请输入有效的 contentId。", "Enter a valid contentId.");
      manualId.focus();
      return;
    }
    state.manual = manualId.value = "";
    feedback.textContent = "";
    editBan({ kind: "content", id });
  };
  manualId.addEventListener("keydown", event => {
    if (event.key !== "Enter" || event.isComposing) return;
    event.preventDefault();
    event.stopPropagation();
    addManual();
  });
  manual.append(wrap(say("手填 contentId（含自建生物）", "Manual contentId (including world creatures)"), manualId),
    control("add-manual", say("添加／编辑禁令", "Add / edit ban"), addManual));
  const editor = el("section");
  editor.dataset.governance = "editor";
  const list = el("ul");
  list.dataset.governance = "list";
  const paging = el("div");
  paging.dataset.governance = "paging";
  const count = el("span");
  count.setAttribute("aria-live", "polite");
  count.dataset.governance = "count";
  const previous = control("previous", say("上一页", "Previous"), () => { state.page--; draw(); });
  const next = control("next", say("下一页", "Next"), () => { state.page++; draw(); });
  paging.append(previous, count, next);
  const columns = el("div");
  columns.dataset.governance = "columns";
  columns.append(el("span", say("名称 / ID / 限制", "Name / ID / restriction")), el("span", say("操作", "Actions")));
  root.replaceChildren(el("h2", say("规则治理 · 禁用清单", "Content governance · Ban list")), privacy, tabs,
    wrap(say("按中英文名称或 ID 搜索", "Search by Chinese or English name or ID"), search),
    help, manual, feedback, editor, columns, list, paging);

  function editBan(ref: Ref) {
    if (!draft.bans.some(ban => same(ban, ref))) draft.bans.push({ kind: ref.kind, id: ref.id, reason: "" });
    state.editing = ref;
    drawEditor();
    draw();
    editor.querySelector("textarea")?.focus();
  }

  function removeBan(ref: Ref) {
    draft.bans = draft.bans.filter(ban => !same(ban, ref));
    if (state.editing && same(state.editing, ref)) {
      state.editing = undefined;
      drawEditor();
    }
    draw();
    search.focus();
  }

  function drawEditor() {
    editor.replaceChildren();
    const ref = state.editing;
    const ban = ref && draft.bans.find(b => same(b, ref));
    editor.hidden = !ban;
    if (!ban) return;
    editor.dataset.kind = ban.kind;
    editor.dataset.id = ban.id;
    const reason = el("textarea");
    reason.maxLength = 160;
    reason.rows = 2;
    reason.dataset.governance = "reason";
    reason.value = ban.reason;
    reason.addEventListener("keydown", event => {
      if (event.key === "Enter") event.stopPropagation();
    });
    reason.addEventListener("input", () => {
      ban.reason = reason.value.replace(/[\t\r\n]+/g," ").trim();
      if (state.view === "rules") draw();
    });
    const actions = el("div");
    actions.append(control("remove-ban", say("移除禁令", "Remove ban"), () => removeBan(ban)),
      control("close-editor", say("结束编辑理由", "Finish editing reason"), () => {
        state.editing = undefined;
        drawEditor();
        search.focus();
      }));
    editor.append(el("strong", `${kindName(ban.kind)} · ${ban.id}`),
      wrap(say("公开理由（可留空）", "Public reason (optional)"), reason), actions);
  }

  function draw() {
    const { view, query } = state;
    tabButtons.forEach((button, i) => button.setAttribute("aria-pressed", String(views[i] === view)));
    manual.hidden = feedback.hidden = view !== "content";
    help.textContent = view === "rules"
      ? say("这里也可清理目录中已不存在的 ID。", "You can also clean up IDs that are no longer in the catalog.")
      : view === "content"
        ? say("这里添加单条禁令；书籍或资料包的限制仍会单独生效。", "Add bans for individual entries here; book and pack restrictions still apply independently.")
        : say("可直接禁用，也可以添加可附公开理由的禁令。两种限制独立生效。", "Disable directly or add a ban with an optional public reason. The restrictions apply independently.");
    const tokens = normalize(query).trim().split(/\s+/).filter(Boolean);
    const matches = (terms: string) => tokens.every(t => terms.includes(t));
    const banned = { book: new Set<string>(), pack: new Set<string>(), content: new Set<string>() };
    for (const ban of draft.bans) banned[ban.kind].add(ban.id);
    const disabledKeys = { book: new Set(draft.disabledBooks), pack: new Set(draft.disabledPacks) };
    const restrictions: Rule[] = view === "rules" ? [
      ...draft.disabledBooks.map(id => ({ kind: "book", id, mode: "disabled" } as const)),
      ...draft.disabledPacks.map(id => ({ kind: "pack", id, mode: "disabled" } as const)),
      ...draft.bans.map(ban => ({ ...ban, mode: "ban" } as const))
    ].filter(r => matches(normalize(`${kindName(r.kind)} ${r.id} ${"reason" in r?r.reason:""} ${source.groups[r.kind].get(r.id)?.terms ?? ""}`))) : [];
    const results = view === "rules" ? [] : source.rows[view].filter(r => matches(r.terms));
    const total = view === "rules" ? restrictions.length : results.length;
    const pages = Math.max(1, Math.ceil(total / pageSize));
    state.page = Math.min(Math.max(state.page, 0), pages - 1);
    const start = state.page * pageSize;
    const end = start + pageSize;
    count.textContent = say(`${total} 项 · 第 ${state.page + 1}/${pages} 页`, `${total} results · Page ${state.page + 1}/${pages}`);
    previous.disabled = state.page === 0;
    next.disabled = state.page + 1 >= pages;
    if (!total) {
      list.replaceChildren(el("li", say("没有匹配项。", "No matches.")));
    } else if (view === "rules") {
      list.replaceChildren(...restrictions.slice(start, end).map(r => {
        const row = rowBox(r, r.mode);
        const name = description(r, source.groups[r.kind].get(r.id));
        name.append(el("small", `${kindName(r.kind)} · ${r.mode === "ban" ? say("禁令", "Ban") : say("已禁用", "Disabled")}`));
        if (r.reason) name.append(el("small", r.reason));
        const actions = el("div");
        if (r.mode === "ban") {
          actions.append(control("edit-ban", say("编辑理由", "Edit reason"), () => editBan(r)),
            control("remove-ban", say("移除禁令", "Remove ban"), () => removeBan(r)));
        } else if (r.kind !== "content") {
          const key = disabledKey(r.kind);
          actions.append(control("clear-disabled", say("清除禁用", "Clear disabled"), () => {
            draft[key] = draft[key].filter(id => id !== r.id);
            draw();
            search.focus();
          }));
        }
        row.append(name, actions);
        return row;
      }));
    } else {
      list.replaceChildren(...results.slice(start, end).map(r => {
        const row = rowBox(r);
        const name = description(r, r);
        const actions = el("div");
        if (r.kind !== "content") {
          const kind = r.kind;
          const key = disabledKey(kind);
          const checkbox = el("input");
          checkbox.type = "checkbox";
          checkbox.checked = disabledKeys[kind].has(r.id);
          checkbox.dataset.governance = "disabled";
          checkbox.setAttribute("aria-label", `${say("禁用", "Disable")} ${r.name || r.id}`);
          checkbox.addEventListener("change", () => {
            const ids = draft[key];
            if (checkbox.checked && !ids.includes(r.id)) ids.push(r.id);
            if (!checkbox.checked) draft[key] = ids.filter(id => id !== r.id);
          });
          actions.append(wrap(say("禁用", "Disable"), checkbox));
        }
        const inherited = (r.book !== undefined && (disabledKeys.book.has(r.book) || banned.book.has(r.book))) ||
          (r.pack !== undefined && (disabledKeys.pack.has(r.pack) || banned.pack.has(r.pack)));
        if (inherited) name.append(el("small", say("书籍或资料包已限制", "Restricted by book or pack")));
        const hasBan = banned[r.kind].has(r.id);
        actions.append(control(hasBan ? "edit-ban" : "add-ban",
          hasBan ? say("编辑禁令", "Edit ban") : say("添加禁令", "Add ban"), () => editBan(r)));
        if (hasBan) actions.append(control("remove-ban", say("移除禁令", "Remove ban"), () => removeBan(r)));
        row.append(name, actions);
        return row;
      }));
    }
  }

  drawEditor();
  draw();
}

async function openPanel() {
  if (!designated()) return noPermission();
  const expected = readPolicy();
  const draft = structuredClone(expected);
  const source = catalog();
  const state: State = { view: "book", page: 0, query: "", manual: "" };
  const Dialog = foundry.applications.api.DialogV2;
  while (true) {
    if (!designated()) return noPermission();
    let mounted = false;
    const options: Parameters<typeof Dialog.confirm>[0] & { position: { width: number } } = {
      window: { title: title() },
      position: { width: Math.min(640, Math.round(window.innerWidth * 0.9)) },
      content: '<section class="pf1-reborn-governance" data-governance="panel" data-pf1-panel="governance"></section>',
      rejectClose: false,
      yes: { label: say("确认保存", "Confirm and save"), disabled: false },
      no: { label: say("取消", "Cancel") },
      render: (_, dialog) => {
        const root = dialog.element.querySelector<HTMLElement>('[data-governance="panel"]');
        if (!root || !designated()) return;
        for (const [action, key] of [["yes", "save"], ["no", "cancel"]]) {
          const button = dialog.element.querySelector<HTMLButtonElement>(`button[data-action="${action}"]`);
          if (button) button.dataset.governance = key;
        }
        mount(root, draft, source, state);
        mounted = true;
      }
    };
    if (!await Dialog.confirm(options)) return;
    if (!designated()) return noPermission();
    if (!mounted) return;
    try {
      await savePolicy(draft, expected);
      ui.notifications.info(say("内容治理已保存。", "Content governance saved."));
      return;
    } catch (error) {
      console.warn("PF1 Reborn | Governance save",error);
      ui.notifications.error(say(
        "未能确认保存。请检查 ID 和理由；若世界策略已变化，请取消并重新打开面板。",
        "Could not confirm the save. Check the IDs and reasons. If the world policy changed, cancel and reopen the panel."
      ));
    }
  }
}

let active = false;

export function initGovernancePanel(): void {
  Hooks.on("renderCompendiumDirectory", (_, html) => {
    const prior = html.querySelector('button[data-reborn="governance"]');
    if (!designated()) {
      prior?.remove();
      return;
    }
    if (prior) return;
    const button = html.ownerDocument.createElement("button");
    button.type = "button";
    button.dataset.reborn = "governance";
    button.textContent = title();
    button.addEventListener("click", async () => {
      if (active) return;
      active = button.disabled = true;
      try { await openPanel(); }
      catch (error) {
        console.warn("PF1 Reborn | Governance panel",error);
        ui.notifications.error(say("无法打开内容治理。", "Could not open content governance."));
      }
      finally { active = button.disabled = false; }
    });
    (html.querySelector(".directory-header") ?? html).append(button);
  });
}
