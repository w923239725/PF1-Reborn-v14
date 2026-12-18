import {
  config, environments, kinds, type Candidate, type Draft, type Menu, type Presets, type Preview, type Tools
} from "./model";
import { LabError, type Failure } from "../lab/settlement";
import { ratings } from "./rating";
import { paintPanel, panelPages } from "../ux/tool-panel";

type Preset = Presets["rows"][number];
type Check = { id: string; input: HTMLInputElement };

const text = (zh: string, en: string) => `${zh} / ${en}`;
const sceneId = /^[A-Za-z0-9]{16}$/;
const encounterTitle = text("随机遭遇", "Random encounter");
const pageSize = 24;
const environmentNames: Record<Draft["environment"][number], string> = {
  dim: text("微光", "Dim"), dark: text("黑暗", "Dark"), fog: text("雾", "Fog"),
  rain: text("雨", "Rain"), mud: text("泥地", "Mud"), snow: text("雪", "Snow")
};
const lootNames: Record<Draft["loot"][number], string> = {
  coins: text("钱币", "Coins"), gems: text("宝石", "Gems"), gear: text("装备", "Gear"),
  curios: text("奇物", "Curios"), consumables: text("消耗品", "Consumables"), magic: text("魔法物品", "Magic items")
};
const difficultyNames = [
  ["简单", "Easy"], ["标准", "Average"], ["挑战", "Challenging"], ["困难", "Hard"], ["史诗", "Epic"],
  ["超出史诗", "Beyond epic"]
] as const;
const fractions = new Map([2, 3, 4, 6, 8].map(n => [1 / n, `1/${n}`]));
const shown = (n: number | null | undefined) =>
  n == null ? "—" : n.toLocaleString(undefined, { maximumFractionDigits: 3 });
const crText = (n: number | null | undefined) => fractions.get(n ?? 0) ?? shown(n);
const gp = (amount: number) => `${amount.toLocaleString(undefined, { maximumFractionDigits: 2 })} gp`;
const normalize = (s: string) => s.normalize("NFKC").toLowerCase();
const parseTarget = (s: string) => {
  const value = s.trim();
  const fraction = /^1\s*\/\s*([2-8])$/.exec(value);
  return fraction ? 1 / Number(fraction[1]) : /^(?:\d+(?:\.\d*)?|\.\d+)$/.test(value) ? Number(value) : NaN;
};
const parseCount = (s: string) => {
  const value = s.trim().toLowerCase();
  return /^[1-9]\d?(?:d[1-9]\d?(?:[+-]\d{1,2})?)?$/.test(value) ? value : "";
};

function mount(root: HTMLElement, menu: Menu, tools: Tools, authorized: () => boolean, dismiss: () => void) {
  paintPanel(root);
  const doc = root.ownerDocument;
  const el = <K extends keyof HTMLElementTagNameMap>(tag: K, value = "", key?: string) => {
    const node = doc.createElement(tag);
    node.textContent = value;
    if (key) node.dataset.encounter = key;
    return node;
  };
  const cls = <T extends HTMLElement>(node: T, name: string) => {
    node.className = `pf1-reborn-prep-${name}`;
    return node;
  };
  const label = (name: string, field: HTMLElement) => {
    const node = cls(el("label"), "field");
    node.append(el("span", name), field);
    return node;
  };
  const fieldset = (name: string) => {
    const node = el("fieldset");
    node.append(el("legend", name));
    return node;
  };
  const row = (...children: HTMLElement[]) => {
    const node = cls(el("div"), "row");
    node.append(...children);
    return node;
  };
  const input = (key: string, type = "text", value = "") => {
    const node = el("input", "", key);
    node.type = type;
    node.value = value;
    node.autocomplete = "off";
    return node;
  };
  const option = (value: string, name: string) => {
    const node = el("option", name);
    node.value = value;
    return node;
  };
  const select = (key: string, choices: ReadonlyArray<readonly [string, string]> = [], value?: string) => {
    const node = el("select", "", key);
    node.append(...choices.map(([id, name]) => option(id, name)));
    node.value = value ?? choices[0]?.[0] ?? "";
    return node;
  };
  const check = (key: string, name: string, id?: string, initial = false) => {
    const node = input(key, "checkbox");
    node.checked = initial;
    if (id !== undefined) node.dataset.id = id;
    const wrapper = cls(el("label"), "check");
    wrapper.append(node, el("span", name));
    return { input: node, label: wrapper };
  };
  const list = (key: string) => cls(el("ul", "", key), "list");
  const picked = (nodes: Check[]) => nodes.filter(({input}) => input.checked).map(({id}) => id);
  const status = el("p", "", "status");
  status.setAttribute("role", "status");
  const feedback = (error: unknown) => {
    const messages:Partial<Record<Failure,string>>={
      Pending:text("有未完成操作，请先检查清场与恢复记录。","Check pending batches before continuing."),
      Conflict:text("配置或场景已变化，请关闭后重新预览。","Scene or choices changed. Reopen the preview."),
      Blocked:text("来源或分赃功能不可用，请核对书目和经济设置。","Review the source and native loot settings."),
      Terrain:text("没有足够的安全空格，请换图或减少数量。","Not enough safe cells. Choose another map or fewer creatures."),
      Uncertain:text("未确认保存结果，请先核对批次，不要重复提交。","Save not verified. Check batches before retrying.")
    };
    status.textContent = error instanceof LabError ? messages[error.code] ?? game.i18n.localize(`Reborn.Lab.${error.code}`)
      : error instanceof Error ? error.message : text("操作失败。", "The operation failed.");
  };
  let busy = false;
  let presets = structuredClone(menu.presets);
  let previous: Preview | undefined;
  let current: { preview: Preview; signature: string } | undefined;
  const button = (key: string, name: string, run: (event: MouseEvent) => void) => {
    const node = el("button", name, key);
    node.type = "button";
    node.addEventListener("click", event => {
      if (busy || node.disabled || !authorized()) return;
      status.textContent = "";
      try { run(event); }
      catch (error) { if (authorized()) feedback(error); }
    });
    return node;
  };

  const summary = cls(el("div", "", "summary"), "summary");
  summary.setAttribute("aria-live", "polite");
  const metrics = cls(el("dl"), "metrics");
  const stat = (key: string, name: string) => {
    const node = el("dd", "—", key);
    const group = el("div");
    group.append(el("dt", name), node);
    metrics.append(group);
    return node;
  };
  const apl = stat("apl", text("队伍均级", "APL"));
  const xp = stat("xp", text("总 XP", "Total XP"));
  const cr = stat("cr", text("总 CR", "Total CR"));
  const difficulty = stat("difficulty", text("难度", "Difficulty"));
  const estimate = el("p", "", "estimate");
  const warnings = list("warnings");
  summary.append(metrics, estimate, warnings);

  const body = cls(el("fieldset"), "body");
  body.setAttribute("aria-label", text("遭遇设置", "Encounter settings"));
  const columns = cls(el("div"), "columns");
  const main = cls(el("div"), "column");
  const side = cls(el("div"), "column");
  columns.append(main, side);
  body.append(columns);

  const map = fieldset(text("地图", "Map"));
  const folders = cls(el("div"), "choices");
  const folderOptions = menu.folders.map(({ id, name }) => {
    const field = check("folder", name, id);
    folders.append(field.label);
    return { id, input: field.input };
  });
  const scene = select("scene");
  const sceneMode = select("scene-mode", [
    ["clone", text("克隆地图", "Clone map")], ["reuse", text("复用原地图", "Reuse original map")]
  ]);
  const randomScene = button("random-scene", text("随机抽图", "Random map"), () => {
    const choices = sceneChoices();
    const chosen = choices[Math.floor(Math.random() * choices.length)];
    if (chosen) scene.value = chosen.id;
    refresh();
  });
  map.append(el("p", text("勾选目录可缩小范围；不勾选则包含全部地图。", "Check folders to narrow the list; none checked means all maps.")),
    folders, label(text("选定地图（必选）", "Selected map (required)"), scene),
    row(label(text("地图处理", "Map handling"), sceneMode), randomScene),
    el("small", text("底图只新建场景（80 像素一格，5 尺）；复用仅限已有场景。预览不会写入。",
      "Backdrops create scenes only (80 px per 5 ft). Reuse is for existing scenes. Preview writes nothing.")));
  function sceneChoices() {
    const ids = new Set(picked(folderOptions));
    return menu.scenes.filter(entry => sceneId.test(entry.id) && (!ids.size || ids.has(entry.folder)));
  }
  function drawScenes(selection = scene.value) {
    const choices = sceneChoices();
    scene.replaceChildren(option("", text("请选择地图", "Choose a map")), ...choices.map(({id, name}) => option(id, name)));
    scene.value = choices.some(({id}) => id === selection) ? selection : "";
    randomScene.disabled = !choices.length;
  }

  const encounters = fieldset(text("生物与挑战", "Creatures and challenge"));
  const target = input("target", "text", "1");
  target.inputMode = "decimal";
  const filter = input("filter");
  filter.maxLength = 80;
  const randomRoster = button("random-roster", text("随机抽怪／换一批", "Randomize / replace roster"), () => {
    drawRoster(tools.random(readDraft(true)));
    drawCandidates();
    refresh();
  });
  const reroll = button("reroll-preview", text("重掷数量和战利品", "Reroll quantities and loot"), () => {
    previous = undefined;
    refresh();
  });
  const rosterList = list("roster");
  const search = input("npc-search", "search");
  const candidates = list("candidates");
  const candidateCount = el("span", "", "candidate-count");
  candidateCount.setAttribute("aria-live", "polite");
  let page = 0;
  const prevPage = button("candidate-prev", text("上一页", "Previous"), () => { page--; drawCandidates(); });
  const nextPage = button("candidate-next", text("下一页", "Next"), () => { page++; drawCandidates(); });
  const byUuid = new Map(menu.npcs.map(npc => [npc.uuid, npc]));
  const indexed = menu.npcs.map(npc => ({ npc, terms: normalize(`${npc.name} ${npc.uuid} CR ${crText(npc.cr)} ${npc.tags.join(" ")}`) }));
  let roster: { uuid: string; count: HTMLInputElement; resolved: HTMLElement }[] = [];
  function creatureLabel(npc: Candidate) {
    const pack = npc.uuid.startsWith("Compendium.") ? npc.uuid.split(".").slice(1, 3).join(".") : "";
    const info = el("div");
    const source = pack ? `${text("合集", "Compendium")}: ${pack}` : text("世界", "World");
    info.append(el("strong", npc.name), el("small", [source, `CR ${crText(npc.cr)}`, ...npc.tags].join(" · ")));
    return info;
  }
  const rawRoster = () => roster.map(({ uuid, count }) => ({ uuid, count: count.value }));
  function drawRoster(entries: Draft["roster"]) {
    roster = [];
    rosterList.replaceChildren();
    entries.forEach(({uuid, count: value}, index) => {
      const npc = byUuid.get(uuid);
      const item = cls(el("li", "", "roster-row"), "list-row");
      item.dataset.index = String(index);
      if (npc) item.dataset.uuid = uuid;
      const count = input("count", "text", value);
      count.maxLength = 12;
      count.spellcheck = false;
      count.dataset.index = String(index);
      const resolved = el("small", "", "rolled-count");
      const remove = button("remove-npc", text("移除", "Remove"), () => {
        drawRoster(rawRoster().filter((_, i) => i !== index));
        drawCandidates();
        refresh();
        (roster[Math.min(index, roster.length - 1)]?.count ?? search).focus();
      });
      remove.dataset.index = String(index);
      if (npc) remove.setAttribute("aria-label", `${text("移除", "Remove")} ${npc.name}`);
      item.append(npc ? creatureLabel(npc) : el("strong", text("当前不可用的生物", "Currently unavailable creature")),
        label(text("数量", "Quantity"), count), resolved, remove);
      roster.push({ uuid, count, resolved });
      rosterList.append(item);
    });
    if (!entries.length) rosterList.append(el("li", text("名单为空。", "Roster is empty.")));
  }
  function drawCandidates() {
    const terms = normalize(search.value).split(/[\s,，]+/).filter(Boolean);
    const matches = indexed.filter(entry => terms.every(term => entry.terms.includes(term)));
    const pages = Math.max(1, Math.ceil(matches.length / pageSize));
    page = Math.max(0, Math.min(page, pages - 1));
    candidateCount.textContent = `${matches.length} · ${page + 1}/${pages}`;
    prevPage.disabled = page === 0;
    nextPage.disabled = page === pages - 1;
    const added = new Set(roster.map(entry => entry.uuid));
    candidates.replaceChildren(...matches.slice(page * pageSize, (page + 1) * pageSize).map(({npc}) => {
      const item = cls(el("li", "", "candidate"), "list-row");
      item.dataset.uuid = npc.uuid;
      const add = button("add-npc", added.has(npc.uuid) ? text("已加入", "Added") : text("加入", "Add"), () => {
        drawRoster([...rawRoster(), { uuid: npc.uuid, count: "1" }]);
        drawCandidates();
        refresh();
        roster.at(-1)?.count.focus();
      });
      add.dataset.uuid = npc.uuid;
      add.disabled = added.has(npc.uuid) || roster.length >= 32;
      add.setAttribute("aria-label", `${add.textContent} ${npc.name}`);
      item.append(creatureLabel(npc), add);
      return item;
    }));
    if (!matches.length) candidates.append(el("li", text("未找到生物。", "No matching creatures.")));
  }
  encounters.append(row(label(text("目标 CR（可填 1/2 等分数）", "Target CR (e.g. 1/2)"), target),
    label(text("随机类型或标签", "Random type or tag"), filter)), row(randomRoster, reroll),
    el("p", text("数量可填正整数或 1d4+1。", "Use a positive integer or 1d4+1 for quantity.")),
    rosterList, label(text("按名称、类型或标签搜索世界与合集生物", "Search world and compendium creatures by name, type, or tag"), search),
    row(prevPage, candidateCount, nextPage), candidates);

  const environment = fieldset(text("环境", "Environment"));
  const environmentChoices = cls(el("div"), "choices");
  const environmentOptions = environments.map(id => ({ id, ...check("environment", environmentNames[id], id) }));
  environmentChoices.append(...environmentOptions.map(field => field.label));
  environment.append(environmentChoices);
  const departure = fieldset(text("小队与开场", "Party and start"));
  const party = cls(el("div"), "choices");
  const partyOptions = menu.pcs.map(({id, name, level}) => ({ id,
    ...check("pc", `${name} · ${text("等级", "Level")} ${shown(level)}`, id, presets.party.includes(id)) }));
  party.append(...partyOptions.map(field => field.label));
  if (!partyOptions.length) party.append(el("span", text("没有可选 PC。", "No PCs available.")));
  const bring = check("bring", text("将小队放入场景", "Bring party into scene"));
  const initiative = check("initiative", text("掷先攻", "Roll initiative"));
  const activate = check("activate", text("激活场景", "Activate scene"));
  const playlist = select("playlist", [
    ["", text("不选择 BGM", "No BGM")], ...menu.playlists.map(({id, name}) => [id, name] as const)
  ]);
  const rememberParty = button("remember-party", text("记住默认小队", "Remember default party"), () => {
    const ids = picked(partyOptions);
    if (ids.length > 24) throw new Error(text("小队最多选择 24 人。", "Choose at most 24 party members."));
    void persist({ ...presets, party: ids });
  });
  departure.append(el("p", text("勾选的 PC 用于 APL；只有开启放入场景才会带入。", "Selected PCs count toward APL; they are only placed if ‘Bring party’ is on.")),
    party, rememberParty, row(bring.label, initiative.label, activate.label), label(text("背景音乐", "BGM"), playlist));

  const loot = fieldset(text("战利品", "Loot"));
  const lootChoices = cls(el("div"), "choices");
  const lootOptions = kinds.map(id => ({ id, ...check("loot-kind", lootNames[id], id, true) }));
  lootChoices.append(...lootOptions.map(field => field.label));
  const budgetMode = select("budget-mode", [["auto", text("自动按进度表", "Automatic by progression")], ["manual", text("手填 gp", "Manual gp")]]);
  const budget = input("budget", "number");
  budget.min = "0";
  budget.max = "1000000";
  budget.step = "any";
  const budgetField = label(text("金额（gp；0 不生成宝箱）", "Amount (gp; 0 means no chest)"), budget);
  const pace = select("pace", [
    ["slow", text("慢速", "Slow")], ["medium", text("中速", "Medium")], ["fast", text("快速", "Fast")]
  ], "medium");
  const paceField = label(text("进度表", "Progression"), pace);
  const treasure = el("div", "", "loot-preview");
  loot.append(row(label(text("预算模式", "Budget mode"), budgetMode), paceField, budgetField), lootChoices, treasure);
  function syncBudget() {
    const manual = budgetMode.value === "manual";
    budgetField.hidden = budget.disabled = !manual;
    paceField.hidden = pace.disabled = manual;
  }

  const saved = fieldset(text("预设", "Presets"));
  const presetList = select("preset");
  const presetName = input("preset-name");
  presetName.maxLength = 60;
  const selected = () => presets.rows.find(entry => entry.id === presetList.value);
  const load = button("load-preset", text("读取预设", "Load preset"), () => {
    const entry = selected();
    if (!entry) return;
    applyPreset(entry);
    status.textContent = text("预设已读取，尚未生成。", "Preset loaded; nothing generated.");
  });
  const save = button("save-preset", text("另存新预设", "Save new preset"), () => {
    if (presets.rows.length >= 30) throw new Error(text("最多可保存 30 个预设。", "You can save up to 30 presets."));
    const name = checkedName();
    const draft = readDraft();
    const id = foundry.utils.randomID();
    void persist({ ...presets, rows: [...presets.rows, {id, name, draft}] }, id);
  });
  const rename = button("rename-preset", text("重命名所选", "Rename selected"), () => {
    const entry = selected();
    if (!entry) return;
    const name = checkedName();
    void persist({ ...presets, rows: presets.rows.map(row => row.id === entry.id ? { ...row, name } : row) }, entry.id);
  });
  const remove = button("delete-preset", text("删除所选", "Delete selected"), () => {
    const entry = selected();
    if (entry) void persist({ ...presets, rows: presets.rows.filter(row => row.id !== entry.id) }, "");
  });
  saved.append(label(text("已保存预设", "Saved preset"), presetList), label(text("预设名称", "Preset name"), presetName),
    row(load, save, rename, remove));

  const generate = button("generate", text("生成此预览的遭遇", "Generate this previewed encounter"), event => {
    if (!current || event.detail > 1) return;
    let signature: string;
    try { signature = JSON.stringify(readDraft()); }
    catch { refresh(); return; }
    if (signature !== current.signature) {
      refresh();
      if (current) {
        throw new Error(text("设置已变动，请检查新预览再生成。", "Settings changed. Review the new preview before generating."));
      }
      return;
    }
    void commit(current.preview);
  });
  const footer = row(el("small", text("仅此按钮会生成。键盘可用空格触发。", "Only this button generates. Press Space to activate it.")), generate);
  const closeLoot = tools.retire && button("retire-loot", text("保留收益并结案", "Close encounter, keep loot"),
    () => { void retire(); });
  if (closeLoot) footer.append(closeLoot);
  main.append(map, encounters);
  const journey = cls(el("div"), "column");
  journey.append(departure, environment);
  panelPages(side, text("遭遇选项", "Encounter options"), [
    { key: "party", label: text("出发", "Party"), content: journey },
    { key: "loot", label: text("战利品", "Loot"), content: loot },
    { key: "presets", label: text("预设", "Presets"), content: saved }
  ]);
  root.replaceChildren(el("h2", encounterTitle), summary, body, status, footer);

  function checkedName() {
    const name = presetName.value.trim();
    if (!name || name.length > 60 || /[<>\p{C}]/u.test(name)) {
      presetName.focus();
      throw new Error(text("预设名称须为 1–60 字的纯文本。", "Enter a plain-text preset name (1–60 characters)."));
    }
    return name;
  }
  function drawPresets(selection: string) {
    presetList.replaceChildren(option("", text("未选择预设", "No preset selected")),
      ...presets.rows.map(({id, name}) => option(id, name)));
    presetList.value = presets.rows.some(row => row.id === selection) ? selection : "";
    selectPreset();
  }
  function selectPreset() {
    const entry = selected();
    presetName.value = entry?.name ?? "";
    load.disabled = rename.disabled = remove.disabled = !entry;
    save.disabled = presets.rows.length >= 30;
  }
  function applyPreset({draft}: Preset) {
    const setChecks = (nodes: Check[], ids: string[]) => {
      for (const {id, input} of nodes) input.checked = ids.includes(id);
    };
    setChecks(folderOptions, draft.folders);
    drawScenes(draft.scene);
    sceneMode.value = draft.clone ? "clone" : "reuse";
    setChecks(partyOptions, draft.party);
    bring.input.checked = draft.bring;
    initiative.input.checked = draft.initiative;
    activate.input.checked = draft.activate;
    playlist.value = menu.playlists.some(({id}) => id === draft.playlist) ? draft.playlist : "";
    setChecks(environmentOptions, draft.environment);
    drawRoster(draft.roster);
    drawCandidates();
    target.value = fractions.get(draft.target) ?? String(draft.target);
    filter.value = draft.filter;
    budgetMode.value = draft.budget === null ? "auto" : "manual";
    budget.value = draft.budget === null ? "" : String(draft.budget);
    pace.value = draft.pace;
    setChecks(lootOptions, draft.loot);
    syncBudget();
    refresh();
  }

  function readDraft(allowInvalidRoster = false): Draft {
    if (!sceneChoices().some(({id}) => id === scene.value)) {
      throw new Error(text("请先选定一张地图。", "Select a map first."));
    }
    const targetValue = parseTarget(target.value);
    if (!ratings.includes(targetValue)) {
      throw new Error(text("目标 CR 仅限 1/8、1/6、1/4、1/3、1/2 或整数 1–25。", "Use CR 1/8, 1/6, 1/4, 1/3, 1/2 or an integer from 1 to 25."));
    }
    const budgetValue = budgetMode.value === "auto" ? null : budget.valueAsNumber;
    if (budgetValue !== null && !(budgetValue >= 0 && budgetValue <= 1000000)) {
      throw new Error(text("手填预算必须介于 0 和 1,000,000 gp 之间。", "Manual budget must be between 0 and 1,000,000 gp."));
    }
    const entries = rawRoster().map(entry => ({...entry, count: parseCount(entry.count)}));
    const invalidCounts = entries.some(entry => !entry.count);
    if (invalidCounts && !allowInvalidRoster) {
      throw new Error(text("请填写正整数或简单骰式，例如 1d4+1。", "Use a positive integer or a dice expression such as 1d4+1."));
    }
    const parsed = config.safeParse({
      scene: scene.value, folders: picked(folderOptions), clone: sceneMode.value === "clone", party: picked(partyOptions),
      bring: bring.input.checked, initiative: initiative.input.checked, activate: activate.input.checked, playlist: playlist.value,
      environment: picked(environmentOptions), roster: invalidCounts ? [] : entries, target: targetValue, filter: filter.value,
      budget: budgetValue, pace: pace.value, loot: picked(lootOptions)
    });
    if (!parsed.success) {
      throw new Error(text("设置无效：请检查所选目录、队伍人数或筛选文字。", "Invalid settings: check the selected folders, party size, or filter text."));
    }
    return parsed.data;
  }
  function renderPreview(preview?: Preview) {
    apl.textContent = shown(preview?.apl);
    xp.textContent = shown(preview?.xp);
    cr.textContent = crText(preview?.cr);
    const tier = preview?.difficulty;
    const name = difficultyNames.find(([zh, en]) => zh === tier || en.toLowerCase() === tier?.toLowerCase());
    difficulty.textContent = name ? text(name[0], name[1]) : tier || "—";
    estimate.textContent = !preview ? ""
      : preview.cr === null || preview.apl === null
        ? text("资料不足时无法显示 CR 或难度。", "CR or difficulty is unavailable without enough information.")
        : preview.exact ? text("难度仅供参考。", "Difficulty is a guideline.")
          : text("合计 XP 介于两档，CR 与难度为估算。", "Total XP falls between tiers; CR and difficulty are estimates.");
    warnings.replaceChildren(...(preview?.warnings ?? []).map(note => el("li", note)));
    for (const [index, entry] of roster.entries()) {
      const rolled = preview?.roster[index];
      entry.resolved.textContent = rolled?.uuid === entry.uuid ? `${text("结果", "Rolled")}: ${shown(rolled.count)}` : "";
    }
    treasure.replaceChildren();
    if (!preview) return;
    const {wallet, items, total} = preview.treasure;
    treasure.append(el("p", `${text("预算", "Budget")} ${gp(preview.budget)} · ${text("合计", "Total")} ${gp(total / 100)}`));
    const coins = (["pp", "gp", "sp", "cp"] as const).filter(coin => wallet[coin] > 0);
    if (coins.length) treasure.append(el("p", coins.map(coin => `${shown(wallet[coin])} ${coin}`).join(" · ")));
    if (items.length) {
      const itemList = list("loot-items");
      itemList.append(...items.map(item => {
        const {quantity,price}=item.system;
        return el("li",typeof quantity==="number" && typeof price==="number"
          ? `${item.name} × ${quantity} · ${gp(quantity*price/100)}`:item.name);
      }));
      treasure.append(itemList);
    }
  }
  function refresh() {
    sceneMode.disabled = !!menu.scenes.find(entry => entry.id === scene.value)?.backdrop;
    if (sceneMode.disabled) sceneMode.value = "clone";
    if (!authorized()) return;
    current = undefined;
    status.textContent = "";
    for (const {count} of roster) count.setAttribute("aria-invalid", String(!parseCount(count.value)));
    try {
      const draft = readDraft();
      const signature = JSON.stringify(draft);
      const preview = previous ? tools.preview(draft, previous) : tools.preview(draft);
      current = { preview, signature };
      previous = preview;
    } catch (error) {
      feedback(error);
    }
    renderPreview(current?.preview);
    syncBusy();
  }
  function syncBusy() {
    body.disabled = busy;
    generate.disabled = busy || !current?.preview.roster.length;
    reroll.disabled = busy || !current;
    if (closeLoot) closeLoot.disabled = busy;
    root.setAttribute("aria-busy", String(busy));
  }
  async function retire() {
    if (!authorized() || !tools.retire) return;
    busy=true;
    syncBusy();
    try { await tools.retire(); }
    catch (error) { if (authorized()) feedback(error); }
    finally { busy=false;if (authorized()) syncBusy(); }
  }
  async function persist(next: Presets, selection?: string) {
    if (!authorized()) return;
    busy = true;
    syncBusy();
    try {
      const result = await tools.save(structuredClone(next), structuredClone(presets));
      if (!authorized()) return;
      presets = structuredClone(result);
      if (selection !== undefined) drawPresets(selection);
      status.textContent = text("已保存；未生成遭遇。", "Saved; no encounter was generated.");
    } catch (error) {
      if (!authorized()) return;
      feedback(error);
    }
    busy = false;
    syncBusy();
  }
  async function commit(preview: Preview) {
    if (!authorized()) return;
    busy = true;
    syncBusy();
    try {
      await tools.generate(preview);
      if (authorized()) dismiss();
    } catch (error) {
      if (!authorized()) return;
      busy = false;
      // A failed generation may already have consumed this proof.
      previous = undefined;
      refresh();
      if (authorized()) feedback(error);
    }
  }

  root.addEventListener("keydown", event => {
    if (event.key !== "Enter") return;
    event.stopPropagation();
    if (!authorized() || event.target === generate ||
      (!event.isComposing && (event.target as HTMLElement).tagName === "INPUT")) event.preventDefault();
  });
  root.addEventListener("input", event => {
    if (busy || !authorized()) return;
    const node = event.target as HTMLInputElement;
    switch (node.dataset.encounter) {
      case "npc-search": page = 0; drawCandidates(); break;
      case "target": case "filter": case "budget": case "count": refresh();
    }
  });
  root.addEventListener("change", event => {
    if (busy || !authorized()) return;
    const node = event.target as HTMLInputElement;
    switch (node.dataset.encounter) {
      case "preset": selectPreset(); return;
      case "folder": drawScenes(); break;
      case "budget-mode": syncBudget(); break;
      case "environment":
        if (node.checked && (node.dataset.id === "dim" || node.dataset.id === "dark")) {
          const other = environmentOptions.find(({id}) => id === (node.dataset.id === "dim" ? "dark" : "dim"));
          if (other) other.input.checked = false;
        }
        break;
      case "scene": case "scene-mode": case "pc": case "bring": case "initiative": case "activate":
      case "playlist": case "pace": case "loot-kind": break;
      default: return;
    }
    refresh();
  });
  drawScenes();
  drawRoster([]);
  drawCandidates();
  drawPresets("");
  syncBudget();
  refresh();
  if (authorized()) scene.focus();
}

export async function encounterPanel(menu: Menu, tools: Tools): Promise<void> {
  try { tools.guard(); }
  catch { return; }
  const dialog = new foundry.applications.api.DialogV2({
    window: { title: encounterTitle, resizable: true },
    position: { width: Math.min(1040, Math.round(window.innerWidth * 0.94)) },
    content: '<section class="pf1-reborn-prep" data-encounter="panel" data-pf1-panel="encounter"></section>',
    modal: true,
    buttons: [{ action: "cancel", label: text("关闭", "Close"), type: "button" }]
  });
  let open = true;
  const lifetime = new AbortController();
  let root: HTMLElement | null = null;
  let finish!: () => void;
  const closed = new Promise<void>(resolve => {
    finish = resolve;
    dialog.addEventListener("close", () => { lifetime.abort(); open = false; finish(); });
  });
  const dismiss = () => {
    if (!open) return;
    open = false;
    lifetime.abort();
    root?.replaceChildren();
    void dialog.close({ animate: false }).then(finish, finish);
  };
  const authorized = () => {
    if (!open) return false;
    try { tools.guard(); return true; }
    catch { dismiss(); return false; }
  };
  try {
    tools.watch?.(dismiss,lifetime.signal);
    await dialog.render({ force: true });
    root = dialog.element?.querySelector<HTMLElement>('[data-encounter="panel"]') ?? null;
    if (authorized()) {
      if (root) {
        mount(root, menu, tools, authorized, dismiss);
        if (open) dialog.setPosition?.({ left: null, top: null });
      } else dismiss();
    }
  } catch (error) {
    const allowed = authorized();
    dismiss();
    await closed;
    if (allowed) throw error;
    return;
  }
  await closed;
}
