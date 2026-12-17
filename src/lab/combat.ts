import { actions, budget, initiativeOrder } from "../rules/turn";
import type { Action } from "../rules/turn";
import { checkGM, report, scope } from "./authority";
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

function renderTracker(combat: foundry.documents.Combat | null, html: HTMLElement) {
  html.querySelector(".reborn-turn")?.remove();
  if (combat && !readyForPrivate(combat)) return;
  const header = html.querySelector(".combat-tracker-header");
  const gm = game.settings.get(scope, "labGM");
  const designated = game.user.isGM && gm === game.user.id;
  if (game.user.isGM) {
    const stamp = designated ? currentStamp() : undefined;
    for (const b of html.ownerDocument.querySelectorAll<HTMLButtonElement>("button[data-reborn-turn][data-turn-stamp]")) {
      b.disabled = b.hasAttribute("aria-busy") || b.dataset.turnStamp !== stamp;
    }
  }
  if (!header || !gm || !combat || combat !== game.combat || (game.user.isGM && !designated)) return;
  const panel = html.ownerDocument.createElement("section");
  panel.className = "reborn-turn";
  if (pending(combat)) {
    if (designated) {
      button(panel, "Recover", () => recover(combat));
      header.after(panel);
    }
    return;
  }
  const enabled = combat.getFlag(scope, "turnTracker");
  if (designated) {
    button(panel, enabled ? "Disable" : "Enable", () => turnWrite(async () => {
      checkGM();
      if (game.combat !== combat || combat.getFlag(scope, "turnTracker") !== enabled) throw new LabError("StaleTurn");
      const value = enabled ? null : foundry.utils.randomID();
      const saved = await combat.update({ [`flags.${scope}.turnTracker`]: value });
      if (!saved || combat.getFlag(scope, "turnTracker") !== value) throw new LabError("Uncertain");
    }));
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
    } catch (error) {
      report(error);
    }
  });
  Hooks.on("renderChatMessageHTML", (message, html) => {
    const data = message.getFlag(scope, "turnRequest");
    if (!data || !game.user.isGM || game.settings.get(scope, "labGM") !== game.user.id ||
        message.blind || !message.isContentVisible || !message.whisper.includes(game.user.id)) return;
    if (message.getFlag(scope,"labRequest") && game.combat?.combatant &&
        (!readyForPrivate(game.combat) || interrupt(game.combat,game.combat.combatant.id))) return;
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
