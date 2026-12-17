import { actions, budget, initiativeOrder } from "../rules/turn";
import type { Action } from "../rules/turn";
import { checkGM, report, requireDirector, scope, writerEpoch } from "./authority";
import { LabError } from "./settlement";
import { chooseRoute, routeLabel, travel, validateTravel } from "./movement";
import {
  activeTurn, readIntent, record, requestAction, requireTurn, reviewIntent, turnText, turnWrite
} from "./turn";
import type { ActiveTurn, Intent } from "./turn";
import { archive, battleMenu, costFor, finish, quickStrike, recover, signature, start } from "./battle";
import { actingMember, disabled, participants, pending, statuses, undoCandidate } from "./battle-state";
import { castMenu, checkMenu, manageEffects } from "../spells/cast";
import { canSpend } from "./turn";
import { deviceMenu, undoDevice } from "../spells/device-panel";
import { mapStamp } from "./space";
import { flow } from "../flow";
import { switches } from "../rules/loadout";
import { switchLoadout } from "../character/loadout";
import { activeStances } from "./relations";
import { initiative, relations, resumeReady, toggle, undoLast } from "./options";
import { interrupt } from "./clock";
import { readyForPrivate } from "./private-events";
import { actionBar } from "./actions";
import { searchable } from "../library";
import { autoTrackerOn, fullGM, say, write } from "../ux/settings";
import { canAutoTrack } from "../ux/policy";
import { renderTrackerGuideHud, trackerGuideButton, type TrackerGuide } from "../hud/turn";

class RebornCombat extends foundry.documents.Combat {
  protected override _sortCombatants(a: LabCombatant, b: LabCombatant) {
    return initiativeOrder(a.initiative, b.initiative, a.actor?.system.initiative ?? 0,
      b.actor?.system.initiative ?? 0) || super._sortCombatants(a, b);
  }
}

function currentStamp() {
  try {
    return activeTurn()?.stamp;
  } catch (error) {
    report(error);
    return undefined;
  }
}

function button(parent: HTMLElement, key: string, handle: () => Promise<void>, enabled = true, stamp?: string) {
  const b = parent.ownerDocument.createElement("button");
  b.type = "button";
  b.dataset.rebornTurn = key;
  b.textContent = turnText(key);
  if (stamp) b.dataset.turnStamp = stamp;
  const disabled = () => !enabled || (stamp !== undefined && stamp !== currentStamp());
  b.disabled = disabled();
  b.addEventListener("click", async e => {
    if (b.disabled || e.detail > 1) return;
    b.setAttribute("aria-busy", "true");
    b.disabled = true;
    try {
      await handle();
    } catch (error) {
      report(error);
    } finally {
      b.removeAttribute("aria-busy");
      b.disabled = disabled();
    }
  });
  parent.append(b);
  return b;
}

async function perform(intent: Intent, message?: LabMessage, external=false) {
  checkGM();
  const { kind, stamp, route } = intent;
  const turn = requireTurn(stamp);
  const previewMap=route?mapStamp(turn.token.parent):undefined;
  if (!budget(turn.state.entries)[kind]) throw new LabError("Blocked");
  if (message || route || external) {
    const details = [foundry.utils.escapeHTML(turn.token.name), turnText(kind)];
    if (route && (kind === "walk" || kind === "step")) {
      validateTravel(turn, kind, route);
      details.push(routeLabel(turn, route), turnText("Clear"));
    }
    const approved = await foundry.applications.api.DialogV2.confirm({
      window: { title: turnText("Approve") }, rejectClose: false,
      content: `<p class="reborn-route">${details.join(" · ")}</p>`
    });
    if (approved !== true) return;
  }
  await turnWrite(async () => {
    if (route && mapStamp(turn.token.parent)!==previewMap) throw new LabError("StaleTurn");
    if (message && JSON.stringify(reviewIntent(message)) !== JSON.stringify(intent)) throw new LabError("StaleTurn");
    const live = requireTurn(stamp);
    if (kind === "walk" || kind === "step") {
      if (!route) throw new LabError("InvalidTurn");
      await travel(live, kind, route);
    } else if (kind==="standard" && live.actor.system.hp.value===0) {
      const p=actingMember(live.combat);
      const event=start(live,p,[],"ruling");
      event.private=true;
      event.summary=turnText(kind);
      await finish(live,signature(live),event,costFor(live,p,event,kind));
    } else await record(live, kind);
  });
}

export async function declare(turn: ActiveTurn, kind: Action, external=false) {
  const live = requireTurn(turn.stamp);
  const intent: Intent = { kind, stamp: live.stamp };
  if (kind === "walk" || kind === "step") {
    const route = await chooseRoute(live, kind);
    if (!route) return;
    intent.route = route;
  }
  if (game.user.isGM) await perform(intent,undefined,external);
  else await requestAction(intent);
}

type Combat = foundry.documents.Combat;
const trackerFlag = `flags.${scope}.turnTracker`;

async function setTracker(combat: Combat, expected: unknown, enabled: boolean) {
  requireDirector();
  if (game.combat !== combat || !combat.active || combat.getFlag(scope, "turnTracker") !== expected ||
      !readyForPrivate(combat) || pending(combat)) throw new LabError("StaleTurn");
  const value = enabled ? foundry.utils.randomID() : false;
  const saved = await combat.update({[trackerFlag]: value});
  if (!saved || combat.getFlag(scope, "turnTracker") !== value) throw new LabError("Uncertain");
}

function trackerGuide(combat: Combat | null): TrackerGuide | undefined {
  const gm = game.settings.get(scope, "labGM");
  if (!combat?.active || combat !== game.combat || !fullGM() || !game.socket.connected ||
      gm && gm !== game.user.id || combat.getFlag(scope, "turnTracker") ||
      !readyForPrivate(combat) || pending(combat)) return;
  const expected = combat.getFlag(scope, "turnTracker");
  return {key: JSON.stringify([combat.id, gm, expected]), claim: !gm, run: async () => {
    if (!gm && !await foundry.applications.api.DialogV2.confirm({
      window: {title: say("指定战斗裁定 GM", "Assign combat adjudicator")}, rejectClose: false,
      content: `<p>${say("把本世界的战斗裁定权限指定给自己，并为当前遭遇开启追踪？",
        "Assign yourself as this world’s combat adjudicator and enable tracking for the current encounter?")}</p>`
    })) return;
    await turnWrite(async () => {
      if (game.combat !== combat || game.settings.get(scope, "labGM") !== gm ||
          combat.getFlag(scope, "turnTracker") !== expected || !trackerGuide(combat)) throw new LabError("StaleTurn");
      if (!gm) await write("labGM", game.user.id);
      await setTracker(combat, expected, true);
    });
  }};
}

function refreshTrackerGuideHud() {
  if (!game.ready) return;
  try {
    const combat = game.combat;
    renderTrackerGuideHud(combat?.started && game.settings.get(scope, "nativeHUD") ? trackerGuide(combat) : undefined);
  } catch (error) {
    renderTrackerGuideHud();
    report(error);
  }
}

function initAutoTracker() {
  type Start = {round: number; turn: number};
  type Options = {rebornTrackerStart?: true};
  const hooks = Hooks as unknown as {
    on(event: "combatStart", handler: (combat: Combat, start: Start) => void): void;
    on(event: "preUpdateCombat" | "updateCombat", handler: (combat: Combat, changes: Partial<Start>, options: Options) => void): void;
  };
  const starting = new WeakMap<Combat, Start>();
  hooks.on("combatStart", (combat, start) => {
    if (!combat.started && start.round === 1) starting.set(combat, {...start});
  });
  // combatStart itself only fires on the initiating client. Pass the start marker with the native update.
  hooks.on("preUpdateCombat", (combat, changes, options) => {
    const start = starting.get(combat);
    if (!start) return;
    starting.delete(combat);
    if (!combat.started && changes.round === start.round && (changes.turn ?? combat.turn) === start.turn)
      options.rebornTrackerStart = true;
  });
  const handled = new WeakSet<Combat>();
  const enable = (combat: Combat) => {
    if (!game.ready || handled.has(combat) || !fullGM() || game.settings.get(scope, "labGM") !== game.user.id ||
        !game.user.active || !game.socket.connected) return;
    try {
      const epoch = writerEpoch();
      const tracker = combat.getFlag(scope, "turnTracker");
      if (!canAutoTrack({enabled: autoTrackerOn(), designated: true, active: game.combat === combat && combat.active,
        started: combat.started, initialRound: combat.round === 1, tracker,
        ready: readyForPrivate(combat) && !pending(combat)})) return;
      handled.add(combat);
      void turnWrite(async () => {
        if (writerEpoch() !== epoch || !autoTrackerOn() || combat.round !== 1 || !combat.started ||
            combat.getFlag(scope, "turnTracker") !== undefined) return;
        await setTracker(combat, undefined, true);
      }).catch(report);
    } catch (error) { report(error); }
  };
  hooks.on("updateCombat", (combat: Combat, changes: Partial<Start>, options?: Options) => {
    if (options?.rebornTrackerStart && changes.round === 1) enable(combat);
  });
  // The post-update transition also handles clients that do not receive custom operation options.
  Hooks.on("combatTurnChange", (combat: Combat, prior: {round: number}, next: {round: number}) => {
    if (prior.round === 0 && next.round === 1) enable(combat);
  });
}

function renderTracker(combat: foundry.documents.Combat | null, html: HTMLElement) {
  html.querySelector(".reborn-turn")?.remove();
  if (combat && !readyForPrivate(combat)) return;
  const header = html.querySelector(".combat-tracker-header");
  const gm = game.settings.get(scope, "labGM");
  const designated = fullGM() && gm === game.user.id;
  if (game.user.isGM) {
    const stamp = designated ? currentStamp() : undefined;
    for (const b of html.ownerDocument.querySelectorAll<HTMLButtonElement>("button[data-reborn-turn][data-turn-stamp]")) {
      b.disabled = b.hasAttribute("aria-busy") || b.dataset.turnStamp !== stamp;
    }
  }
  if (!header || !combat || combat !== game.combat) return;
  const panel = html.ownerDocument.createElement("section");
  panel.className = "reborn-turn";
  const guide = trackerGuide(combat);
  if (guide) {
    trackerGuideButton(panel, guide);
    header.after(panel);
    return;
  }
  if (!gm || game.user.isGM && !designated) return;
  if (pending(combat)) {
    if (designated) {
      button(panel, "Recover", () => recover(combat));
      header.after(panel);
    }
    return;
  }
  const enabled = combat.getFlag(scope, "turnTracker");
  if (designated) {
    if (enabled) button(panel, "Disable", () => turnWrite(() => setTracker(combat, enabled, false)));
    const tied = combat.turns.some((c, i) => i > 0 && c.initiative !== null &&
      c.initiative === combat.turns[i - 1].initiative &&
      c.actor?.system.initiative === combat.turns[i - 1].actor?.system.initiative);
    if (tied) panel.append(turnText("Tie"));
  }
  header.after(panel);
  if (designated && combat.started && enabled) {
    const archiveMenu = html.ownerDocument.createElement("details");
    const label = html.ownerDocument.createElement("summary");
    label.textContent = turnText("End");
    archiveMenu.append(label);
    button(archiveMenu, "Archive", () => archive(combat));
    panel.append(archiveMenu);
  }
  // The tracker remains the fallback even when the client hides the floating dock.
  const turn = activeTurn();
  if (!turn || (!designated && (!turn.token.object?.isVisible || !searchable(turn.actor) ||
      !turn.actor.testUserPermission(game.user,"OWNER")))) {
    if (!designated) panel.remove();
    else if (enabled && combat.started && undoCandidate(combat)?.phase==="done") button(panel,"UndoEvent",()=>undoLast(combat));
    return;
  }
  const { entries } = turn.state;
  const available = budget(entries);
  const summary = html.ownerDocument.createElement("strong");
  summary.textContent = `${turn.token.name} · ${turnText(designated ? "Record" : "Ask")}`;
  panel.append(summary);
  const labels = combat.combatant ? [...statuses(combat, combat.combatant.id)].map(k => game.i18n.localize(`Reborn.Battle.${k}`)) : [];
  if (labels.length) panel.append(labels.join(" · "));
  if (designated) {
    button(panel, "Battle", () => battleMenu(turn, flow()));
    button(panel, "Cast", () => castMenu(turn, flow()));
    button(panel, "Effects", () => manageEffects(turn));
    button(panel, "Check", () => checkMenu(turn));
    button(panel, "Quick", () => quickStrike(turn, flow()), canSpend(turn,"standard"));
    const last=undoCandidate(combat);
    if (last?.magic?.item && last.phase==="done") button(panel,"UndoDevice",()=>undoDevice(turn));
    else if (last?.phase==="done") button(panel,"UndoEvent",()=>undoLast(combat));
    if (combat.combatant && !combat.combatant.hidden && !turn.token.hidden) {
      button(panel,"Scheme",()=>switchLoadout(turn.actor),turn.token.actorLink);
      actionBar(panel,turn.actor,true);
      button(panel,"Relations",()=>relations(turn));
      if (interrupt(combat,combat.combatant.id)) button(panel,"Resume",()=>resumeReady(turn));
      else button(panel,"Sequence",()=>initiative(turn));
      const bar=html.ownerDocument.createElement("div");
      bar.className="reborn-actions";
      const active=activeStances(combat,combat.combatant.id);
      for (const k of switches) {
        const b=button(bar,k,()=>toggle(turn,k));
        b.setAttribute("aria-pressed",String(active.includes(k)));
        if (active.includes(k)) b.prepend("✓ ");
      }
      panel.append(bar);
    }
  }
  const current=participants(combat).find(p=>p.id===combat.combatant?.id);
  if (current?.token.actorLink) button(panel,"Device",()=>deviceMenu(turn),
    canSpend(turn,"standard") && !pending(combat) && !disabled(combat,current));
  const controls = html.ownerDocument.createElement("div");
  controls.className = "reborn-actions";
  for (const kind of actions) {
    if (kind === "charge" || kind === "immediate") continue;
    const b = button(controls, kind, () => declare(turn, kind), canSpend(turn,kind));
    if ((kind === "move" || kind === "walk") && available.move && !available.moveSlot) {
      b.textContent += ` (${turnText("Convert")})`;
    }
  }
  panel.append(controls);
  const history = html.ownerDocument.createElement("small");
  history.textContent = entries.length ? entries.map(e => turnText(e.kind)).join(" → ") : turnText("Fresh");
  panel.append(history);
  if (designated && (available.step || available.walk)) {
    const manual = html.ownerDocument.createElement("details");
    const title = html.ownerDocument.createElement("summary");
    title.textContent = turnText("Manual");
    manual.append(title);
    for (const kind of ["step", "walk"] as const) {
      button(manual, kind, () => turnWrite(() => record(requireTurn(turn.stamp), kind)), available[kind]);
    }
    panel.append(manual);
  }
  if (designated && entries.length && !entries.at(-1)?.committed) {
    button(panel, "Undo", () => turnWrite(() => record(requireTurn(turn.stamp), "undo")));
  }
}

export function initCombat() {
  CONFIG.Combat.initiative.formula = "1d20 + @initiative";
  CONFIG.Combat.documentClass = RebornCombat;
  initAutoTracker();
  const guideEvents = ["ready", "canvasReady", "updateCombat", "createCombat", "deleteCombat",
    "userConnected", "updateUser", "renderHotbar", "collapseSidebar"] as const;
  const guideHooks = Hooks as unknown as {
    on(event: typeof guideEvents[number], callback: () => void): void;
  };
  for (const event of guideEvents) guideHooks.on(event, refreshTrackerGuideHud);
  for (const event of ["createSetting", "updateSetting", "deleteSetting"] as const) Hooks.on(event, ({key}) => {
    if (key === `${scope}.labGM` || key === `${scope}.nativeHUD`) refreshTrackerGuideHud();
  });
  Hooks.on("moveToken", (token, move) => {
    if (!game.user.isGM || game.settings.get(scope, "labGM") !== game.user.id ||
        !["dragging", "keyboard"].includes(move.method) || move.pending.waypoints.length) return;
    try {
      if (activeTurn()?.token === token) ui.notifications.warn(turnText("ManualHint"));
    } catch (error) {
      report(error);
    }
  });
  Hooks.on("renderCombatTracker", (app, html) => {
    try {
      renderTracker(app.viewed, html);
      refreshTrackerGuideHud();
    } catch (error) {
      report(error);
    }
  });
  Hooks.on("renderChatMessageHTML", (message, html) => {
    const data = message.getFlag(scope, "turnRequest");
    if (!data || !game.user.isGM || game.settings.get(scope, "labGM") !== game.user.id ||
        message.blind || !message.isContentVisible || !message.whisper.includes(game.user.id)) return;
    if (message.getFlag(scope,"labRequest") || message.getFlag(scope,"combatIntent")) return;
    let intent: Intent;
    try {
      intent = readIntent(data);
    } catch (error) {
      report(error);
      return;
    }
    const b = button(html, "Approve", async () => {
      const live = reviewIntent(message);
      if (JSON.stringify(live) !== JSON.stringify(intent)) throw new LabError("StaleTurn");
      await perform(live, message);
    }, true, intent.stamp);
    b.textContent += ` · ${turnText(intent.kind)}`;
  });
}
