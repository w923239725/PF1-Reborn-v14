import { toggleCondition, useScheme, useTechnique, usesLeft } from "../lab/actions";
import { report } from "../lab/authority";
import { pending, statuses } from "../lab/battle-state";
import { writeHealth } from "../lab/health-write";
import { LabError } from "../lab/settlement";
import { turnWrite } from "../lab/turn";
import { conditions } from "../rules/encounter";
import { loadout } from "../rules/loadout";
import type { Loadout, Scheme } from "../rules/loadout";
import { energyTypes } from "../rules/mitigation";
import { technique } from "../rules/technique";
import { workbench } from "./workbench";
import { bindNPCDraft, syncNPCDraft } from "../ux/drafts";
import type { dismissSheetBreakdown, renderBreakdown, renderDefenseBadges, sheetBreakdowns, Stat } from "./breakdown";
import type { chooseCheck, freeItem } from "../hud/free";
import type { playMode } from "../ux/exploration";

type Actor = foundry.documents.Actor;
type Item = foundry.documents.Item;
type Sheet = foundry.applications.sheets.ActorSheetV2 & { isEditable?: boolean };
type Health = "value" | "temp";
interface View {
  sheet: Sheet;
  actor: Actor;
  full: boolean;
  card: HTMLElement;
  original: DocumentFragment;
  portrait?: HTMLElement;
  vitals?: HTMLElement;
  camp?: HTMLElement;
  panel?: HTMLElement;
  back?: HTMLButtonElement;
}

const text = (zh: string, en: string) => /^(cn|zh)(-|$)/i.test(game.i18n.lang) ? zh : en;
const t = (key: string) => game.i18n.localize(`Reborn.${key}`);
const signed = (n: number | null) => n == null ? "—" : n >= 0 ? `+${n}` : String(n);
const combatants = (actor: Actor) => game.combat?.turns.filter(p =>
  p.actor === actor && (!actor.token || p.token === actor.token)) ?? [];
const canRead = (actor: Actor) => game.user.isGM || (actor.visible && actor.isOwner &&
  actor.testUserPermission(game.user, "OWNER") && !actor.system.secret &&
  !actor.prototypeToken?.hidden && !actor.token?.hidden &&
  !combatants(actor).some(p => p.hidden || p.token?.hidden));
const canWrite = (view: View) => game.user.isGM && game.settings.get("pf1-reborn", "labGM") === game.user.id &&
  view.sheet.isEditable !== false;
const canReadItem = (item: Item) => game.user.isGM ||
  (item.visible && item.testUserPermission(game.user, "OBSERVER"));
const busy = new WeakSet<Actor>();
type Readout={renderBreakdown:typeof renderBreakdown;renderDefenseBadges:typeof renderDefenseBadges;
  sheetBreakdowns:typeof sheetBreakdowns;dismissSheetBreakdown:typeof dismissSheetBreakdown;
  playMode:typeof playMode;chooseCheck:typeof chooseCheck;freeItem:typeof freeItem};
let readout:Readout|undefined;
export function setCompactReadout(next:Readout) {
  readout=next;
}

function node<K extends keyof HTMLElementTagNameMap>(
  parent: HTMLElement, tag: K, className = "", label = ""
): HTMLElementTagNameMap[K] {
  const el = parent.ownerDocument.createElement(tag);
  if (className) el.className = className;
  if (label) el.textContent = label;
  parent.append(el);
  return el;
}

function button(parent: HTMLElement, action: string, label: string, click: (button: HTMLButtonElement) => unknown) {
  const el = node(parent, "button", "", label);
  el.type = "button";
  el.dataset.compactAction = action;
  el.addEventListener("click", () => click(el));
  return el;
}

function section(panel: HTMLElement, key: string, label: string) {
  const block = node(panel, "section", "reborn-compact-section");
  block.dataset.compactSection = key;
  node(block, "h3", "", label);
  return block;
}

function stat(grid: HTMLElement, key: string, title: string, value: string | number | null) {
  const pair = node(grid, "div", "reborn-compact-stat");
  pair.dataset.compactStat = key;
  node(pair, "dt", "", title);
  return node(pair, "dd", "", String(value ?? "—"));
}

function syncHealth(view: View) {
  const synced: Health[] = [];
  for (const key of ["value", "temp"] as const) {
    const field = view.original.querySelector<HTMLInputElement>(`[name="system.hp.${key}"]`);
    if (!field || field.value !== field.defaultValue) continue;
    const value = String(view.actor.system.hp[key]);
    field.defaultValue = value;
    field.value = value;
    synced.push(key);
  }
  syncNPCDraft(view.sheet,synced,view.actor);
}

async function writeHP(view: View, key: Health, next: number, expected: number) {
  await turnWrite(async () => {
    const { actor } = view;
    if (!canWrite(view) || view.sheet.actor !== actor || actor.system.hp[key] !== expected) throw new LabError("Conflict");
    if ([...game.combats].some(c => c.turns.some(p => p.actor === actor) && pending(c))) throw new LabError("Pending");
    const patch = { [`system.hp.${key}`]: next };
    const token = actor.token;
    const saved = actor.isToken
      ? token && await writeHealth(token, actor, patch)
      : await actor.update(patch);
    const live = actor.isToken ? token?.actor : actor;
    if (!saved || live?.system.hp[key] !== next) throw new LabError("Uncertain");
    syncHealth(view);
  });
}

type Run = (el: HTMLButtonElement | HTMLInputElement, action: () => unknown) => Promise<void>;

function health(panel: HTMLElement, view: View, run: Run) {
  const { hp } = view.actor.system;
  const bar = node(panel, "div", "reborn-compact-health");
  for (const key of ["value", "temp"] as const) {
    const label = t(key === "value" ? "HP" : "TempHP");
    const holder = node(bar, canWrite(view) ? "label" : "span");
    holder.dataset.compactHealth = key;
    node(holder, "span", "reborn-compact-health-label", label);
    if (canWrite(view)) {
      const input = node(holder, "input");
      input.dataset.compactHp = key;
      input.type = "number";
      input.step = "1";
      if (key === "temp") input.min = "0";
      input.value = String(hp[key]);
      input.disabled = busy.has(view.actor);
      const expected = hp[key];
      const commit = () => {
        const next = input.valueAsNumber;
        if (next === expected && view.actor.system.hp[key] === expected) return;
        return run(input, () => {
          if (!Number.isSafeInteger(next) || (key === "temp" && next < 0)) throw new LabError("InvalidNumber");
          return writeHP(view, key, next, expected);
        });
      };
      input.addEventListener("change", commit);
      input.addEventListener("keydown", event => {
        if (event.key !== "Enter") return;
        event.preventDefault();
        event.stopPropagation();
        return commit();
      });
    } else node(holder, "strong", "reborn-compact-health-value", String(hp[key]));
    if (key === "value") node(holder, "span", "reborn-compact-health-max", `/ ${hp.max}`);
  }
}

function defenses(panel: HTMLElement, actor: Actor) {
  const { ac, defenses, battle, initiative, speed, attack, dr, energy } = actor.system;
  const grid = node(panel, "dl", "reborn-compact-stats");
  const values=readout?.sheetBreakdowns(actor);
  function metric(key:Stat,title:string,fallback:string|number|null) {
    const value=values?.get(key);
    const cell=stat(grid,key,title,value?"":fallback);
    if (value) readout?.renderBreakdown(cell,panel,key,title,value);
  }
  metric("ac","AC",ac);
  metric("touch",text("接触 AC","Touch AC"),defenses.touch);
  metric("flat",text("措手 AC","Flat AC"),defenses.flat);
  metric("fort",t("Battle.fort"),signed(battle.fort));
  metric("ref",t("Battle.ref"),signed(battle.ref));
  metric("will",t("Battle.will"),signed(battle.will));
  metric("initiative",text("先攻","Init."),signed(initiative));
  stat(grid, "speed", text("移速", "Speed"), speed == null ? null : `${speed} ${text("尺", "ft")}`);
  metric("cmb","CMB",signed(attack.cmb));
  metric("cmd","CMD",defenses.maneuver);
  const bag = loadout.safeParse(actor.system.loadout);
  if (readout) {
    stat(grid, "sr", "SR", battle.sr);
    for (const key of ["str","dex","con","int","wis","cha"] as const) metric(key,t(`Hero.${key}`),null);
    readout.renderDefenseBadges(panel,actor);
    return bag.success ? bag.data : null;
  }
  const bypass = bag.success ? bag.data.bypass : "none";
  const bypassLabel: Record<Exclude<typeof bypass, "none">, [string, string]> = {
    bludgeoning: ["钝击", "bludgeoning"], piercing: ["穿刺", "piercing"], slashing: ["挥砍", "slashing"],
    magic: ["魔法", "magic"], silver: ["银", "silver"], coldIron: ["寒铁", "cold iron"],
    adamantine: ["精金", "adamantine"], good: ["善良", "good"], evil: ["邪恶", "evil"],
    lawful: ["守序", "lawful"], chaotic: ["混乱", "chaotic"]
  };
  const other=bag.data?.bypassOr;
  const alt=other && other!=="none"?`${text("或"," or ")}${text(...bypassLabel[other])}`:"";
  stat(grid, "dr", "DR", dr ? `${dr}/${bypass === "none" ? "—" : text(...bypassLabel[bypass])}${alt}` : 0);
  stat(grid, "sr", "SR", battle.sr);
  const guards = node(panel, "dl", "reborn-compact-mitigation");
  if (bag.data?.criticalImmune) node(guards,"span","",text("免疫重击","Critical immunity"));
  if (bag.data?.precisionImmune) node(guards,"span","",text("免疫精确","Precision immunity"));
  const types = (immune: boolean) => energyTypes.flatMap(key => {
    const guard = energy[key];
    if (immune ? !guard.immune : !guard.resistance || guard.immune) return [];
    return [t(`Attack.Type.${key}`) + (immune ? "" : ` ${guard.resistance}`)];
  }).join(" · ") || "—";
  stat(guards, "resistance", t("Attack.Resistance"), types(false));
  stat(guards, "immunity", text("免疫", "Immunity"), types(true));
  return bag.success ? bag.data : null;
}

function schemes(panel: HTMLElement, actor: Actor, bag: Loadout | null, run?: Run) {
  const block = section(panel, "schemes", text("攻击方案", "Attacks"));
  if (!bag) {
    node(block, "p", "", text("攻击方案无效", "Invalid attack schemes"));
    return;
  }
  const { profiles, active } = bag;
  const groups = new Map<string, Pick<Scheme, "id" | "name" | "routine" | "group">[]>();
  for (const p of profiles) {
    const key = p.group ? `group:${p.group}` : `scheme:${p.id}`;
    if (!groups.has(key)) groups.set(key, []);
    groups.get(key)!.push(p);
  }
  if (!groups.size) groups.set("base", [{ id: "", name: text("基础攻击", "Base attack") }]);
  for (const list of groups.values()) {
    const cluster = node(block, "div", "reborn-compact-group");
    if (list[0].group) cluster.dataset.compactGroup = list[0].group;
    for (const p of list) {
      const row = node(cluster, "div", "reborn-compact-row");
      row.dataset.compactScheme = p.id;
      const name = node(row, "span", "reborn-compact-name", p.name);
      if (p.id && p.id === active) name.dataset.compactActive = "";
      if (p.routine?.length) {
        const hits = node(name, "small", "", ` ×${p.routine.length}`);
        hits.title = `${text("多击序列", "Multiattack routine")}: ${p.routine.map(signed).join(" / ")}`;
      }
      if (!run) continue;
      const strike = button(row, "attack", text("攻击", "Attack"), el =>
        run(el, () => useScheme(actor, p.id, false)));
      strike.setAttribute("aria-label", `${strike.textContent}: ${p.name}`);
      if (p === list[0]) {
        const full = button(row, "full-attack", text("全力攻击", "Full attack"), el =>
          run(el, () => useScheme(actor, p.id, true)));
        full.setAttribute("aria-label", `${full.textContent}: ${list.map(v => v.name).join(" / ")}`);
        full.disabled = busy.has(actor);
      }
      strike.disabled = busy.has(actor);
    }
  }
}

function abilities(panel: HTMLElement, actor: Actor, run?: Run, free?: Run) {
  const block = section(panel, "techniques", text("物品与特殊能力", "Items & abilities"));
  let shown = 0;
  for (const item of actor.items) {
    if (!canReadItem(item) || item.system.identified===false) continue;
    const tile=free && readout?.freeItem(actor,item);
    if (free && tile?.run) {
      const row=node(block,"div","reborn-compact-row");
      row.dataset.compactItem=item.id;
      node(row,"span","reborn-compact-name",tile.name);
      node(row,"small","",tile.count);
      button(row,"explore-item",text("使用","Use"),el=>free(el,tile.run!));
      shown++;
      continue;
    }
    const parsed = technique.safeParse(item.system.technique);
    if (!parsed.success) continue;
    const { template, manual } = parsed.data;
    const row = node(block, "div", "reborn-compact-row");
    row.dataset.compactItem = item.id;
    node(row, "span", "reborn-compact-name", item.name + (template === "sla" ? " · SLA" : ""));
    shown++;
    if (manual) {
      if (!run) {
        const label = node(row, "small", "", text("手裁", "Manual"));
        label.title = game.user.isGM ? manual : t("Lab.Manual");
        continue;
      }
      const details = node(block, "p", "reborn-compact-manual",
        manual);
      details.hidden = true;
      const hint = button(row, "manual", text("手裁", "Manual"), el => {
        if (!game.user.isGM) return;
        details.hidden = !details.hidden;
        el.setAttribute("aria-expanded", String(!details.hidden));
      });
      hint.setAttribute("aria-expanded", "false");
      continue;
    }
    let left: number | null;
    try { left = usesLeft(actor, item); }
    catch { left = null; }
    const available = left !== null && left > 0;
    node(row, "small", "", left === Infinity ? "∞" : String(left ?? "—"));
    if (!run) continue;
    const use = button(row, "technique", text("使用", "Use"), el => run(el, () => {
      const live = actor.items.get(item.id);
      if (!live) throw new LabError("Blocked");
      if (!(usesLeft(actor, live) > 0)) throw new LabError("NoSlots");
      return useTechnique(actor, live.id);
    }));
    use.setAttribute("aria-label", `${use.textContent}: ${item.name}`);
    use.disabled = !available || busy.has(actor) ||
      (item.type === "gear" && (!item.system.carried || item.system.quantity < 1 || !!item.system.reserved));
  }
  if (!shown) node(block, "p", "", text("没有可见能力", "No visible abilities"));
}

function conditionButtons(panel: HTMLElement, actor: Actor, run?: Run) {
  const block = section(panel, "conditions", text("状态", "Conditions"));
  const row = node(block, "div", "reborn-compact-conditions");
  const native = (actor as Actor & { statuses?: Set<string> }).statuses;
  const c = game.combat;
  const matches = combatants(actor);
  // A linked actor can back several combatants. Use encounter state only when it is unambiguous.
  let state: ReturnType<typeof statuses> | undefined;
  let unavailable = matches.filter(p => !p.hidden && !p.token?.hidden).length > 1;
  if (c?.started && matches.length === 1) {
    try { state = statuses(c, matches[0].id); }
    catch { unavailable = true; }
  }
  for (const key of conditions) {
    const active = (state ?? native)?.has(key) ?? false;
    if (!run) {
      if (active) node(row, "span", "reborn-compact-condition", t(`Battle.${key}`));
      continue;
    }
    const el = button(row, "condition", t(`Battle.${key}`), button =>
      run(button, () => toggleCondition(actor, key)));
    el.dataset.compactCondition = key;
    el.setAttribute("aria-pressed", String(active));
    el.disabled = unavailable || busy.has(actor);
  }
  if (!row.hasChildNodes()) node(row, "span", "", "—");
}

export function initCompact(extra?:(actor:Actor,toolbar:HTMLElement)=>void,observerLoot?:(actor:Actor,toolbar:HTMLElement)=>void) {
  const views = new Map<Sheet, View>();
  const forms = new WeakSet<HTMLFormElement>();

  function showHeader(view: View, parent: HTMLElement) {
    if (view.vitals) parent.append(view.vitals);
    if (view.camp) parent.append(view.camp);
    if (!view.portrait) return;
    const img = view.portrait.querySelector("img");
    if (view.actor.img && img?.getAttribute("src") !== view.actor.img) img?.setAttribute("src", view.actor.img);
    if (!view.actor.img) img?.removeAttribute("src");
    parent.prepend(view.portrait);
  }

  function show(view: View) {
    const { actor, card } = view;
    readout?.dismissSheetBreakdown(card);
    if (view.back?.parentNode === card) view.back.remove();
    if (view.panel?.parentNode === card) view.panel.remove();
    if (!game.user.isGM) {
      card.replaceChildren();
      view.original.replaceChildren();
      view.full = false;
    } else if (view.full) {
      if (view.original.hasChildNodes()) {
        syncHealth(view);
        card.prepend(view.original);
        bindNPCDraft(view.sheet,card);
      }
      showHeader(view, card);
      const back = button(card, "show-compact", text("紧凑战斗", "Compact combat"), () => {
        view.full = false;
        show(view);
        view.panel?.querySelector<HTMLButtonElement>('[data-compact-action="show-full"]')?.focus();
      });
      back.className = "reborn-compact-back";
      card.prepend(back);
      view.back = back;
      return;
    } else {
      // Keep the Handlebars part attached, but leave no full-sheet controls in its form.
      if (!view.original.hasChildNodes()) view.original.append(...card.childNodes);
      else card.replaceChildren();
      syncHealth(view);
    }

    const panel = node(card, "section", "reborn-compact");
    view.panel = panel;
    const toolbar = node(panel, "div", "reborn-compact-toolbar");
    const visible = canRead(actor);
    node(toolbar, "h2", "", visible ? actor.name : text("NPC 战斗视图", "NPC combat view"));
    if (!visible) {
      if (actor.system.venue==="loot") observerLoot?.(actor,toolbar);
      node(panel, "p", "", text("无权查看战斗数据。", "Combat details are not available."));
      return;
    }
    showHeader(view, toolbar);
    const handle = (allow:()=>boolean):Run => async (el, action) => {
      if (el.disabled || !panel.contains(el) || panel.parentNode !== card || busy.has(actor)) return;
      if (!allow() || view.sheet.actor !== actor) return refresh(v => v === view);
      busy.add(actor);
      el.disabled = true;
      try { await action(); }
      catch (error) { report(error); }
      finally {
        busy.delete(actor);
        refresh(v => v.actor === actor);
      }
    };
    const run=handle(()=>canWrite(view));
    const shortcuts = canWrite(view) ? run : undefined;
    const mode=readout?.playMode(actor);
    const canExplore=()=>actor.isOwner && canRead(actor) && view.sheet.isEditable!==false && readout?.playMode(actor)==="free";
    const free=canExplore()?handle(canExplore):undefined;
    if (free) button(toolbar,"explore-check",text("自由探索 · 检定","Free exploration · Check"),
      el=>free(el,()=>readout!.chooseCheck(actor)));
    else if (mode==="waiting") node(toolbar,"small","",t("Dock.offTurn"));
    if (game.user.isGM) {
      if (shortcuts) button(toolbar, "workbench", text("工作台", "Workbench"), el => shortcuts(el, () => workbench(actor)));
      button(toolbar, "show-full", text("完整表单", "Full sheet"), () => {
        if (!game.user.isGM) return show(view);
        view.full = true;
        show(view);
        view.back?.focus();
      });
    }
    extra?.(actor,toolbar);
    health(panel, view, run);
    const bag = defenses(panel, actor);
    if (actor.system.summary && (actor.getFlag("pf1-reborn","summonProfile") || actor.getFlag("pf1-reborn","formTemplate"))) {
      const details=node(panel,"details","reborn-compact-section");
      node(details,"summary","",text("生物特性与用途","Creature abilities and roles"));
      node(details,"p","",actor.system.summary);
    }
    const combat=mode && mode!=="turn"?undefined:shortcuts;
    schemes(panel, actor, bag, combat);
    abilities(panel, actor, combat, free);
    conditionButtons(panel, actor, shortcuts);
  }

  function refresh(match: (view: View) => boolean = () => true) {
    for (const [sheet, view] of views) {
      if (!view.card.isConnected) views.delete(sheet);
      else if ((!view.full || !game.user.isGM) && match(view)) show(view);
    }
  }

  Hooks.on("renderCreatureSheet", (sheet, html) => {
    const { actor } = sheet;
    const card = html.querySelector<HTMLElement>(".reborn-card");
    if (!card || actor.type !== "npc") return;
    const previous = views.get(sheet);
    const view = previous?.card === card && previous.actor === actor &&
      (previous.panel?.parentNode === card || previous.back?.parentNode === card) ? previous :
      { sheet, actor, card, full: previous?.actor === actor && previous.full, original: card.ownerDocument.createDocumentFragment(),
        vitals: card.querySelector<HTMLElement>("[data-vitals]") ?? undefined,
        camp: card.querySelector<HTMLElement>("[data-reborn=camp]") ?? undefined,
        portrait: card.querySelector<HTMLElement>('[data-reborn-media="actors"]') ?? undefined };
    views.set(sheet, view);
    const form = card.closest("form");
    if (form && !forms.has(form)) {
      forms.add(form);
      form.addEventListener("submit", event => {
        if (!form.querySelector(".reborn-card > .reborn-compact")) return;
        event.preventDefault();
        event.stopImmediatePropagation();
      }, true);
    }
    show(view);
  });
  Hooks.on("updateActor", actor => refresh(v => v.actor === actor || v.actor.token?.baseActor === actor));
  Hooks.on("updateToken", token => refresh(v => v.actor.token === token ||
    (token as LabToken).actor === v.actor || (token as LabToken).baseActor === v.actor));
  for (const event of ["createCombat", "updateCombat", "deleteCombat", "createCombatant", "updateCombatant", "deleteCombatant", "updateUser", "updateWorldTime"] as const) {
    Hooks.on(event, () => refresh());
  }
  for (const event of ["createSetting","updateSetting","deleteSetting"] as const) Hooks.on(event,({key})=>{
    if (key==="pf1-reborn.labGM") refresh();
    if (["partyRoster","quartermaster","economy","externalTrade"].some(k=>key===`pf1-reborn.${k}`))
      refresh(view=>view.actor.system.venue==="loot");
  });
  const hooks = Hooks as typeof Hooks & {
    on(event: "createItem" | "updateItem" | "deleteItem", callback: (item: Item) => void): void;
    on(event: "createActiveEffect" | "updateActiveEffect" | "deleteActiveEffect", callback: (effect: { parent: object }) => void): void;
  };
  hooks.on("closeCreatureSheet", sheet => {
    const view=views.get(sheet);
    if (view) readout?.dismissSheetBreakdown(view.card);
    views.delete(sheet);
  });
  for (const event of ["createItem", "updateItem", "deleteItem"] as const) {
    hooks.on(event, item => refresh(v => v.actor === item.parent || v.actor.token?.baseActor === item.parent));
  }
  for (const event of ["createActiveEffect", "updateActiveEffect", "deleteActiveEffect"] as const) {
    hooks.on(event, effect => refresh(v => v.actor === effect.parent || v.actor.token?.baseActor === effect.parent));
  }
}
