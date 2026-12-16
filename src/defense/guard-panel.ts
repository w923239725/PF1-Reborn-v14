import { cn, type Actor } from "../character/actor";
import { nameOf } from "../character/loadout";
import { requireDirector, scope } from "../lab/authority";
import { themes } from "../preferences";
import { bypasses } from "../rules/loadout";
import { energyTypes } from "../rules/mitigation";
import { arraySchema, type DefenseArray } from "./model";
import { defenseView, saveDefense } from "./service";

type NativeDialog = foundry.applications.api.DialogV2 & { bringToFront?: () => void };
type Session = { actor: Actor; focus: () => void; close: () => void };
let active: Session | undefined;
const limit = 16;
const requirements = bypasses.filter(key => key !== "none");
const say = (zh: string, en: string) => cn() ? zh : en;
const denied = () => say("防御面板仅限指定的在线正式 GM。", "Only the designated, connected full GM can use the defense panel.");

function permitted() {
  try { requireDirector(); return game.ready; }
  catch { return false; }
}

export async function openGuard(actor: Actor): Promise<void> {
  if (!permitted()) {
    active?.close();
    ui.notifications.warn(denied());
    return;
  }
  if (active) {
    if (active.actor === actor) active.focus();
    else ui.notifications.info(say("请先关闭当前角色的防御面板。", "Close the current actor’s defense panel first."));
    return;
  }

  const { id: user } = game.user, { id: world } = game.world;
  const lifetime = new AbortController(), { signal } = lifetime;
  let dialog: NativeDialog | undefined;
  let root: HTMLElement | undefined, refresh: (() => void) | undefined;
  let opening = true, closing = false, busy = false;
  const session: Session = active = { actor, close, focus };
  const release = () => {
    if (active === session && signal.aborted && !opening && !closing && !busy) active = undefined;
  };
  const dispose = () => {
    if (root) { root.hidden = true; root.replaceChildren(); }
    refresh = undefined;
    lifetime.abort();
    release();
  };
  const closeNative = async () => {
    try { await dialog?.close({ animate: false }); }
    catch { /* The private contents have already been cleared. */ }
    finally { closing = false; release(); }
  };
  function close() {
    if (signal.aborted) return;
    closing = true;
    dispose();
    if (!opening) void closeNative();
  }
  function guard() {
    if (signal.aborted) return false;
    if (permitted() && game.user.id === user && game.world.id === world) return true;
    close();
    return false;
  }
  function sync() {
    if (!guard() || !root) return;
    const theme = game.settings.get(scope, "theme");
    root.dataset.pf1Theme = themes.find(value => value === theme) ?? themes[0];
    if (!busy) refresh?.();
  }
  function focus() {
    sync();
    if (!signal.aborted && root) {
      dialog?.bringToFront?.();
      root.focus();
    }
  }

  try {
    const setting = ({ key }: { key: string }) => {
      if (key === `${scope}.labGM` || key === `${scope}.theme` || key === `${scope}.house`) sync();
    };
    const changed = (doc: object | null) => {
      if (doc === actor || doc === actor.token || doc === actor.token?.baseActor) sync();
    };
    const hooks: [string, unknown][] = [
      ...(["createSetting", "updateSetting", "deleteSetting"] as const)
        .map((event): [string, unknown] => [event, Hooks.on(event, setting)]),
      ...(["updateUser", "deleteActor", "deleteToken", "canvasReady"] as const)
        .map((event): [string, unknown] => [event, Hooks.on(event, sync)]),
      ...(["userConnected", "updateActorDelta", "canvasTearDown"] as const)
        .map((event): [string, unknown] => [event, Hooks.on(event, sync)]),
      ...(["createItem", "updateItem", "deleteItem"] as const)
        .map((event): [string, unknown] => [event, Hooks.on(event, item => { if (item.parent) changed(item.parent); })]),
      ["updateActor", Hooks.on("updateActor", changed)],
      ["updateToken", Hooks.on("updateToken", changed)]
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
    window.addEventListener("focus", sync, { signal });
    document.addEventListener("visibilitychange", sync, { signal });

    dialog = new foundry.applications.api.DialogV2({
      window: { title: say("防御面板", "Defense panel"), resizable: true },
      position: { width: Math.min(720, Math.floor(window.innerWidth * .94)) },
      content: '<section class="reborn-guard" data-guard-panel data-pf1-theme tabindex="-1"></section>',
      modal: false,
      buttons: [{ action: "close", label: say("关闭", "Close"), type: "button" }]
    });
    dialog.addEventListener("close", dispose, { once: true, signal });
    await dialog.render({ force: true });
    if (!guard()) return;
    root = dialog.element.querySelector<HTMLElement>("[data-guard-panel]") ?? undefined;
    if (!root) throw new Error("Missing defense panel");
    refresh = mount(root, actor, signal, guard, close, value => { busy = value; release(); });
    sync();
    dialog.setPosition({ left: null, top: null });
  } catch {
    if (guard()) {
      close();
      ui.notifications.error(say("无法打开防御面板。", "Could not open the defense panel."));
    }
  } finally {
    opening = false;
    if (closing) await closeNative();
    release();
  }
}

function mount(
  root: HTMLElement, actor: Actor, signal: AbortSignal, guard: () => boolean,
  close: () => void, setBusy: (busy: boolean) => void
) {
  const view = defenseView(actor);
  const { value } = view;
  const doc = root.ownerDocument;
  const el = <K extends keyof HTMLElementTagNameMap>(tag: K, text = "") => {
    const node = doc.createElement(tag);
    node.textContent = text;
    return node;
  };
  const field = (label: string, input: HTMLElement) => {
    const node = el("label"), text = el("span", label);
    if (input.matches('input[type="checkbox"]')) node.append(input, text);
    else node.append(text, input);
    return node;
  };
  const group = (title: string, section?: string) => {
    const node = el("fieldset");
    if (section) node.dataset.guardSection = section;
    node.append(el("legend", title));
    return node;
  };
  const select = (key: string, items: ReadonlyArray<readonly [string, string]>, initial: string) => {
    const node = el("select");
    node.dataset.guardField = key;
    for (const [id, label] of items) {
      const option = el("option", label);
      option.value = id;
      node.append(option);
    }
    node.value = initial;
    return node;
  };
  const input = (key: string, initial: number | boolean) => {
    const node = el("input");
    node.dataset.guardField = key;
    if (typeof initial === "boolean") {
      node.type = "checkbox";
      node.checked = initial;
    } else {
      node.type = "number";
      node.required = true;
      node.min = "0";
      node.max = "10000";
      node.step = "1";
      node.value = String(initial);
    }
    return node;
  };
  const editor = el("fieldset");
  editor.dataset.guardEditor = "";
  editor.addEventListener("input", guard, { signal });
  const button = (action: string, text: string, click: () => void) => {
    const node = el("button", text);
    node.type = "button";
    node.dataset.guardAction = action;
    node.addEventListener("click", () => { if (!editor.disabled && guard()) click(); }, { signal });
    return node;
  };
  const line = (...children: HTMLElement[]) => {
    const node = el("div");
    node.dataset.guardLine = "";
    node.append(...children);
    return node;
  };
  const resistanceLabel = say("抗力", "Resistance"), immuneLabel = say("免疫", "Immune");
  const legacy = group(say("旧版防御（只读）", "Legacy defenses (read-only)"), "legacy");
  legacy.append(el("p", say("这些字段与新增防御阵列共同生效；保存不会改写旧版字段。",
    "These fields remain in effect alongside the defense array. Saving does not change legacy fields.")));
  const legacyLine = (key: string) => {
    const node = el("p");
    node.dataset.guardLegacy = key;
    legacy.append(node);
    return node;
  };
  const legacyDR = legacyLine("dr"), legacyEnergy = legacyLine("energy"), legacySR = legacyLine("sr");
  const updateLegacy = () => {
    const { dr, loadout, energy, battle } = view.actor.system;
    const tags = [...new Set([loadout?.bypass, loadout?.bypassOr])]
      .filter((tag): tag is typeof requirements[number] => requirements.some(key => key === tag));
    legacyDR.textContent = `DR ${dr ?? "—"} / ${tags.length ? tags.map(nameOf).join(say(" 或 ", " or ")) : "—"}`;
    legacyEnergy.textContent = energyTypes.map(type => {
      const entry = energy?.[type];
      return `${nameOf(type)} ${entry ? `${resistanceLabel} ${entry.resistance}${entry.immune ? ` · ${immuneLabel}` : ""}` : "—"}`;
    }).join(say("；", "; "));
    legacySR.textContent = `${say("法术抗力", "Spell resistance")} (SR): ${battle?.sr ?? "—"}`;
  };
  updateLegacy();

  type Row = { node: HTMLFieldSetElement; read: () => unknown };
  function rows<T>(kind: "dr" | "energy", title: string, initial: T[], blank: T,
    build: (row: HTMLFieldSetElement, value: T, remove: HTMLButtonElement) => Row["read"]) {
    const section = group(title, kind), list: Row[] = [];
    const add = button(`add-${kind}`, say(`添加${title}行`, `Add ${title} row`), () => {
      if (list.length < limit) append(blank).querySelector<HTMLElement>("[data-guard-field]")?.focus();
    });
    function append(value: T) {
      const node = group(title);
      node.dataset.guardRow = kind;
      const remove = button(`remove-${kind}`, say("移除", "Remove"), () => {
        const index = list.findIndex(row => row.node === node);
        if (index < 0) return;
        list.splice(index, 1);
        node.remove();
        add.disabled = list.length >= limit;
        add.focus();
      });
      list.push({ node, read: build(node, value, remove) });
      add.before(node);
      add.disabled = list.length >= limit;
      return node;
    }
    section.append(add);
    initial.forEach(append);
    editor.append(section);
    return () => list.map(row => row.read());
  }
  const dr = rows<DefenseArray["dr"][number]>("dr", "DR", value.dr, { amount: 0, requires: [], match: "all" },
    (row, prior, remove) => {
      const amount = input("amount", prior.amount);
      const match = select("match", [["all", say("全部满足", "All")], ["any", say("满足任一", "Any")]], prior.match);
      row.append(line(field(say("减伤", "Reduction"), amount), field(say("匹配", "Match"), match), remove));
      const details = el("details"), summary = el("summary"), choices = line();
      details.dataset.guardRequirements = "";
      details.append(summary, choices);
      const checks = [...new Set([...prior.requires, ...requirements])].map(key => {
        const check = input("requires", prior.requires.includes(key));
        check.value = key;
        choices.append(field(nameOf(key), check));
        return { key, check };
      });
      const selected = () => checks.filter(({ check }) => check.checked).map(({ key }) => key);
      const summarize = () => {
        const names = selected().map(nameOf);
        summary.textContent = `${say("突破条件", "Bypass requirements")}: ${names.length ? names.join(", ") : say("无（不可突破）", "None (cannot be bypassed)")}`;
      };
      details.addEventListener("change", () => { if (guard()) summarize(); }, { signal });
      summarize();
      row.append(details);
      return () => ({ amount: amount.valueAsNumber, requires: selected(), match: match.value });
    });
  const energyTitle = say("能量", "Energy");
  const energy = rows<DefenseArray["energy"][number]>("energy", energyTitle, value.energy,
    { type: energyTypes[0], resistance: 0, immune: false, vulnerable: false }, (row, prior, remove) => {
      const type = select("type", energyTypes.map(key => [key, nameOf(key)] as const), prior.type);
      const resistance = input("resistance", prior.resistance);
      const immune = input("immune", prior.immune), vulnerable = input("vulnerable", prior.vulnerable);
      row.append(line(field(say("类别", "Type"), type), field(resistanceLabel, resistance),
        field(immuneLabel, immune), field(say("易伤", "Vulnerable"), vulnerable), remove));
      return () => ({ type: type.value, resistance: resistance.valueAsNumber, immune: immune.checked, vulnerable: vulnerable.checked });
    });
  const senses = group(say("隐蔽与感知", "Concealment & senses"), "senses");
  const conceal = select("conceal", [["0", "0%"], ["20", "20%"], ["50", "50%"]], String(value.conceal));
  const trueSight = input("trueSight", value.trueSight), seeInvisible = input("seeInvisible", value.seeInvisible);
  senses.append(line(field(say("隐蔽", "Concealment"), conceal), field(say("真知视觉", "True sight"), trueSight),
    field(say("识破隐形", "See invisibility"), seeInvisible)));

  const status = el("p");
  status.dataset.guardStatus = "";
  status.setAttribute("role", "status");
  const freeze = (message: string) => { editor.disabled = true; status.textContent = message; };
  const current = () => {
    try {
      const live = defenseView(actor);
      if (live.actor === view.actor && live.revision === view.revision) return true;
    } catch {
      close();
      ui.notifications.warn(say("此角色的防御数据已不可用。", "This actor’s defenses are no longer available."));
      return false;
    }
    freeze(say("防御数据已变化。请关闭后重新打开。", "Defenses changed. Close and reopen the panel."));
    return false;
  };
  const save = button("save", say("保存", "Save"), async () => {
    if (!current()) return;
    const parsed = arraySchema.safeParse({
      dr: dr(), energy: energy(), conceal: conceal.value === "" ? NaN : Number(conceal.value),
      trueSight: trueSight.checked, seeInvisible: seeInvisible.checked
    });
    if (!parsed.success) {
      status.textContent = say("请检查防御行；减伤和抗力必须为 0 至 10000 的整数。",
        "Check the defense rows. Reduction and resistance must be integers from 0 to 10,000.");
      editor.querySelector<HTMLElement>("input:invalid")?.focus();
      return;
    }
    setBusy(true);
    editor.disabled = true;
    status.textContent = say("正在保存…", "Saving…");
    try {
      await saveDefense(view, parsed.data);
      if (guard()) {
        close();
        ui.notifications.info(say("防御已保存。", "Defenses saved."));
      }
    } catch {
      if (guard() && current()) freeze(say("无法确认保存。请关闭后重新打开并核对防御数据。",
        "Could not confirm the save. Close, reopen, and check the current defenses."));
    } finally { setBusy(false); }
  });
  editor.append(senses, line(save));
  root.append(el("h2", view.actor.name), legacy, editor, status);
  return () => { if (!editor.disabled && current()) updateLegacy(); };
}
