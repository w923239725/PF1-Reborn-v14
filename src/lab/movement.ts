import { canTravel, isRoute } from "../rules/movement";
import { aligned, canCross, levelOf, mapStamp, routeFeet, threat } from "./space";
import type { Point, Route } from "../rules/movement";
import { spend } from "../rules/turn";
import { bonuses, complexRegions } from "../spells/effects";
import { speed as groundSpeed } from "../spells/engine";
import { checkGM } from "./authority";
import { LabError } from "./settlement";
import { canSpend, requireTurn, saveTurn, turnText } from "./turn";
import type { ActiveTurn } from "./turn";
import { canReact, disabled, participants, statuses } from "./battle-state";
import { emit } from "../lifecycle";
import { unseen } from "./relations";

const directions = [
  [0, -1], [1, -1], [1, 0], [1, 1], [0, 1], [-1, 1], [-1, 0], [-1, -1]
];
const arrows = ["↑", "↗", "→", "↘", "↓", "↙", "←", "↖"];
type Travel = "step" | "walk" | "charge";

function checkMap(token: LabToken) {
  if (!aligned(token) || token.width!==1 || token.height!==1 || complexRegions(token.parent,token.level)) throw new LabError("Terrain");
}

function priorDiagonals(turn: ActiveTurn) {
  return turn.state.entries.reduce((n, entry) => n + entry.diagonals, 0);
}

export function validateTravel(turn: ActiveTurn, kind: Travel, route: Route) {
  const { token } = turn;
  checkMap(token);
  const mover = participants(turn.combat).find(p => p.token === token);
  if (!mover || disabled(turn.combat, mover) || statuses(turn.combat, mover.id).has("prone") ||
      statuses(turn.combat, mover.id).has("blind")) throw new LabError("Manual");
  if (token.x !== route.x || token.y !== route.y) throw new LabError("StaleTurn");
  if (!canSpend(turn, kind)) throw new LabError("Blocked");
  const base = turn.actor.system.speed;
  const speed = base == null ? null : groundSpeed(base, bonuses(turn.combat, mover));
  if (!isRoute(route)) throw new LabError("InvalidTurn");
  const feet=routeFeet(token,route,kind==="charge"?0:priorDiagonals(turn),kind);
  if (kind === "charge") {
    if (feet < 10 || feet > 2 * (speed ?? 0)) throw new LabError("Speed");
  } else if (!canTravel(kind, route, speed, priorDiagonals(turn)) || feet>(speed??0)) throw new LabError("Speed");
  let from:Point=route;
  for (let i = 1; i <= route.cells; i++) {
    const next={
      x: route.x + i * route.dx * token.parent.grid.size,
      y: route.y + i * route.dy * token.parent.grid.size
    };
    if (!canCross(token,from,next)) throw new LabError("Terrain");
    checkDestination(token,next);
    from=next;
  }
}

export function routeLabel(turn: ActiveTurn, route: Route) {
  const arrow = arrows[directions.findIndex(([x, y]) => x === route.dx && y === route.dy)];
  return `${arrow} ${routeFeet(turn.token,route,priorDiagonals(turn),"walk")} ft`;
}

export async function chooseRoute(turn: ActiveTurn, kind: Travel): Promise<Route | null> {
  checkMap(turn.token);
  const mover = participants(turn.combat).find(p => p.token === turn.token);
  const base = turn.actor.system.speed;
  const speed = base === null || !mover ? null : groundSpeed(base,bonuses(turn.combat,mover));
  if (speed === null || speed < 5 || (kind === "step" && speed === 5)) throw new LabError("Speed");
  const { x, y } = turn.token;
  const content = await foundry.applications.handlebars.renderTemplate(
    "systems/pf1-reborn/templates/route.hbs", { arrows, step: kind === "step", speed }
  );
  const input = await foundry.applications.api.DialogV2.input({
    window: { title: turnText(kind) }, content, rejectClose: false, ok: { label: turnText("Plan") }
  });
  if (!input) return null;
  const direction = directions[Number(input.direction)];
  if (!direction) throw new LabError("InvalidTurn");
  const route = { x, y, dx: direction[0], dy: direction[1], cells: kind === "step" ? 1 : Number(input.cells) };
  if (!isRoute(route)) throw new LabError("InvalidTurn");
  validateTravel(requireTurn(turn.stamp), kind, route);
  return route;
}

function checkCell(token: LabToken, from: Point, to: Point) {
  checkMap(token);
  if (token.x !== from.x || token.y !== from.y) throw new LabError("StaleTurn");
  if (!canCross(token,from,to)) throw new LabError("Terrain");
  checkDestination(token, to);
}

function checkDestination(token: LabToken, to: Point) {
  const scene = token.parent;
  const size = scene.grid.size;
  const rect = scene.dimensions.sceneRect;
  if (!rect.contains(to.x, to.y) || !rect.contains(to.x + size - 1, to.y + size - 1)) throw new LabError("Terrain");
  for (const other of scene.tokens) {
    if (token === other || (!game.user.isGM && (other.hidden || !other.object?.isVisible))) continue;
    if (token.level && other.level && token.level!==other.level) continue;
    if (levelOf(other) && other.elevation!==token.elevation) continue;
    if (to.x < other.x + other.width * size && to.x + size > other.x &&
        to.y < other.y + other.height * size && to.y + size > other.y) throw new LabError("Terrain");
  }
}

export function candidates(turn: ActiveTurn, seen: Set<string>) {
  const { token, combat } = turn;
  if (token.hidden || combat.combatant?.hidden) return [];
  return participants(combat).flatMap(c => {
    const other = c.token;
    if (!other || other.parent !== token.parent || other.hidden || c.hidden || c.defeated ||
        other.disposition * token.disposition !== -1 || seen.has(other.id)) return [];
    return threat(other,token) && !unseen(combat,combat.combatant!.id,c.id) && canReact(combat, c) ? [other] : [];
  });
}

// The move action is declared before moving. Token position and the action ledger
// live on different documents; never silently refund or replay an interrupted move.
export async function travel(turn: ActiveTurn, kind: Travel, route: Route,
                             react?: (enemy: LabToken, turn: ActiveTurn) => Promise<void>) {
  checkGM();
  validateTravel(turn, kind, route);
  const { token } = turn;
  const speed = turn.actor.system.speed;
  const size = token.parent.grid.size;
  const map=mapStamp(token.parent),level=token.level,height=token.elevation;
  const seen = new Set(turn.state.entries.flatMap(entry => entry.seen));
  const state = spend(turn.state, kind);
  const entry = state.entries[state.entries.length - 1];
  if (kind === "charge") entry.committed = true;
  let from: Point = route;
  let committed = false;
  const verify = () => {
    checkGM();
    const current = requireTurn(turn.stamp);
    if (current.token !== token || token.hidden || current.combat.combatant?.hidden ||
        current.actor.system.speed !== speed || token.parent.grid.size !== size ||
        token.level!==level || token.elevation!==height || mapStamp(token.parent)!==map) {
      throw new LabError("StaleTurn");
    }
  };
  try {
    for (let i = 0; i < route.cells; i++) {
      verify();
      const to = { x: from.x + size * route.dx, y: from.y + size * route.dy };
      checkCell(token, from, to);
      const threats = kind !== "step" ? candidates(turn, seen) : [];
      if (threats.length) {
        emit("movementPaused", { actionId: turn.stamp, contentId: `movement.${kind}`, source: token,
          targets: threats.map(token => ({ token })), visibility: "gm" });
        if (!committed && react) {
          await saveTurn(turn, state);
          committed = true;
          turn = requireTurn(`${turn.identity}:${state.revision}`);
          verify();
          checkCell(token, from, to);
        }
        for (const enemy of threats) {
          await react?.(enemy, turn);
          verify();
          const mover = participants(turn.combat).find(p => p.token === token);
          if (mover && disabled(turn.combat, mover)) throw new LabError("Blocked");
        }
        const names = threats.map(t => foundry.utils.escapeHTML(t.name)).join(", ");
        const proceed = await foundry.applications.api.DialogV2.confirm({
          window: { title: turnText("Opportunity") }, rejectClose: false,
          content: `<p class="reborn-route">${game.i18n.format("Reborn.Turn.Pause", { names })}</p>`,
          yes: { label: "Reborn.Turn.Continue", disabled: false }, no: { label: "Reborn.Turn.Stop" }
        });
        if (!proceed) {
          if (!committed) ui.notifications.info(turnText("Cancelled"));
          return false;
        }
        verify();
        checkCell(token, from, to);
        if (!committed) validateTravel(turn, kind, route);
        if (candidates(turn, seen).some(t => !threats.includes(t))) throw new LabError("StaleTurn");
        for (const t of threats) {
          seen.add(t.id);
          entry.seen.push(t.id);
        }
      }
      const diagonal = route.dx !== 0 && route.dy !== 0;
      if (diagonal) entry.diagonals++;
      if (!committed || diagonal || threats.length) {
        if (committed) state.revision++;
        await saveTurn(turn, state);
        committed = true;
        turn = requireTurn(`${turn.identity}:${state.revision}`);
        verify();
        checkCell(token, from, to);
        if (kind !== "step" && candidates(turn, seen).length) throw new LabError("StaleTurn");
      }
      // A suspended canvas can leave the animation promise pending after the
      // server moved the document. Guided cells must not hold the GM lock for it.
      if (!await token.move(to,{animate:false})) throw new LabError("Terrain");
      const movement = token.movement;
      await movement.animation.ended;
      if (token.level!==level || token.elevation!==height) throw new LabError("StaleTurn");
      if (token.movement.id !== movement.id || token.x !== to.x || token.y !== to.y) throw new LabError("StaleTurn");
      from = to;
    }
    return true;
  } finally {
    if (committed && (token.x !== route.x + size * route.dx * route.cells ||
        token.y !== route.y + size * route.dy * route.cells)) ui.notifications.warn(turnText("Stopped"));
  }
}
