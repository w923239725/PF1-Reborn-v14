import { budget, isAction, readTurn, spend } from "../rules/turn";
import type { Action, Turn } from "../rules/turn";
import { isRoute } from "../rules/movement";
import type { Route } from "../rules/movement";
import { checkGM, requireDirector, scope, writer, writerEpoch } from "./authority";
import { LabError, singleWriter } from "./settlement";
import { pending } from "./battle-state";
import { bonuses } from "../spells/effects";
import { stacked } from "../spells/engine";
import { emit } from "../lifecycle";
import { grapple } from "./relations";
import { interrupt, turnKey } from "./clock";
import { readyForPrivate } from "./private-events";
import { healthState } from "../depth/health";

export const turnText = (key: string) => game.i18n.localize(`Reborn.Turn.${key}`);
export const turnWrite = singleWriter();

export interface ActiveTurn {
  intent?:{id:string;verify:()=>void;claim:()=>Promise<void>};
  untrackedSave?:string;
  combat: foundry.documents.Combat;
  token: LabToken;
  actor: foundry.documents.Actor;
  key: string;
  identity: string;
  stamp: string;
  state: Turn;
}

export function activeTurn(saveSubject?:string): ActiveTurn | null {
  const combat = game.combat;
  const enabled = combat?.getFlag(scope, "turnTracker");
  const current = enabled?combat?.combatant:combat?.turns.find(p=>p.id===saveSubject);
  const token = current?.token;
  if (!combat?.started || !combat.active || !enabled && !(saveSubject && game.user.isGM) || !current || current.defeated || !readyForPrivate(combat) ||
      !token?.actor || token.actor.type==="hazard" || token.actor.type==="loot" || token.parent !== game.scenes.active ||
      (!game.user.isGM && (token.hidden || current.hidden || !token.actor.isOwner))) return null;
  const key = turnKey(combat,current.id);
  let state: Turn;
  try {
    state = readTurn(combat.getFlag(scope, key));
  } catch (error) {
    console.error(error);
    throw new LabError("InvalidTurn");
  }
  const identity = `${combat.id}:${enabled}:${key}:${token.id}:${token.actor.id}:${token.level??""}:${token.elevation}:${combat.getFlag(scope,"orderRevision")??""}:${writerEpoch()}`;
  const stamp = `${identity}:${state.revision}`;
  return { combat, token, actor: token.actor, key, identity, stamp, state, ...(!enabled && {untrackedSave:current.id}) };
}

export function requireTurn(stamp: string,saveSubject?:string): ActiveTurn {
  const turn = activeTurn(saveSubject);
  if (!turn || turn.stamp !== stamp) throw new LabError("StaleTurn");
  return turn;
}

export function canSpend(turn: ActiveTurn, kind: Action) {
  if (turn.untrackedSave) return false;
  const member = turn.combat.turns.find(p => p.token === turn.token);
  const { entries } = turn.state;
  if (!budget(entries)[kind]) return false;
  if (!member?.actor || !member.token) return false;
  const life=healthState(member.actor);
  if (["dead","dying","stable","unconscious"].includes(life)) return false;
  if (interrupt(turn.combat,member.id) && kind!=="standard") return false;
  if (["walk","step","charge"].includes(kind) && grapple(turn.combat,member.id)) return false;
  const effects = bonuses(turn.combat, { ...member, id: member.id, actor: member.actor, token: member.token });
  if (stacked(effects, "dazed")) return false;
  if (life!=="disabled" && life!=="diehard" && !stacked(effects, "staggered")) return true;
  return kind !== "full" && kind !== "charge" && (["swift", "step", "immediate"].includes(kind) ||
    !entries.some(e => ["standard", "walk", "move", "full", "charge"].includes(e.kind)));
}

export interface Intent {
  stamp: string;
  kind: Action;
  route?: Route;
}

export function attackIntent(source: foundry.documents.Actor): Intent | undefined {
  const turn = activeTurn();
  if (turn?.actor === source && canSpend(turn, "standard")) {
    return { stamp: turn.stamp, kind: "standard" };
  }
}

export function readIntent(value: unknown): Intent {
  if (!value || typeof value !== "object" || !("stamp" in value) || typeof value.stamp !== "string" ||
      !("kind" in value) || !isAction(value.kind) || value.kind === "charge" ||
      value.kind === "immediate") throw new LabError("InvalidTurn");
  const { kind, stamp } = value;
  if (kind !== "walk" && kind !== "step") return { kind, stamp };
  if (!("route" in value) || !isRoute(value.route)) throw new LabError("InvalidTurn");
  const { x, y, dx, dy, cells } = value.route;
  return { kind, stamp, route: { x, y, dx, dy, cells } };
}

export function reviewIntent(message: LabMessage): Intent {
  requireDirector();
  const intent = readIntent(message.getFlag(scope, "turnRequest"));
  const turn = requireTurn(intent.stamp);
  const author = message.author;
  if (!author || author.isGM || game.users.get(author.id) !== author ||
      game.messages.get(message.id) !== message || !message.whisper.includes(game.user.id) ||
      message.blind || !message.isContentVisible || turn.token.hidden || turn.combat.combatant?.hidden ||
      !turn.actor.testUserPermission(author, "OWNER")) throw new LabError("StaleTurn");
  return intent;
}

export async function requestAction(intent: Intent) {
  const gm = writer();
  const turn = requireTurn(intent.stamp);
  if (!canSpend(turn, intent.kind)) throw new LabError("Blocked");
  const message = await foundry.documents.ChatMessage.create({
    content: game.i18n.format("Reborn.Turn.Request", {
      name: foundry.utils.escapeHTML(turn.token.name), action: turnText(intent.kind), round: turn.combat.round
    }),
    whisper: [gm.id, game.user.id], flags: { [scope]: { turnRequest: intent } }
  });
  if (!message) throw new LabError("Uncertain");
  ui.notifications.info(turnText("Sent"));
}

export async function saveTurn(turn: ActiveTurn, state: Turn) {
  checkGM();
  if (pending(turn.combat)) throw new LabError("Pending");
  requireTurn(turn.stamp);
  const saved = await turn.combat.update({ [`flags.${scope}.${turn.key}`]: state });
  if (!saved || JSON.stringify(readTurn(turn.combat.getFlag(scope, turn.key))) !== JSON.stringify(state)) {
    throw new LabError("Uncertain");
  }
}

export async function record(turn: ActiveTurn, kind: Action | "undo") {
  const { state } = turn;
  const detail = { source:turn.token, visibility:"gm" as const, actionId:`${turn.identity}:${kind === "undo" ? state.revision : state.revision + 1}`,
    contentId:`action.${kind === "undo" ? state.entries.at(-1)?.kind : kind}` };
  if (kind === "undo") {
    if (!state.entries.length || state.entries.at(-1)?.committed) throw new LabError("Blocked");
    await saveTurn(turn, { revision: state.revision + 1, entries: state.entries.slice(0, -1) });
    emit("actionUndone",detail);
  } else {
    if (!canSpend(turn, kind)) throw new LabError("Blocked");
    emit("actionDeclared",detail);
    await saveTurn(turn, spend(state, kind));
    emit("actionResolved",detail);
  }
}
