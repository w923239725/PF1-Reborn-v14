import { chargePath, conditions, reactionAllowed } from "../rules/encounter";
import { after, cycle, dueSwift, interrupt } from "./clock";
import type { Condition } from "../rules/encounter";
import { resolveAttack } from "../rules/attack";
import { missed } from "../chronicle/record";
import { mapStamp, requireLine, threat } from "./space";
import { budget, spend } from "../rules/turn";
import type { Action, Turn } from "../rules/turn";
import { checkGM, requireDirector, scope, writerEpoch } from "./authority";
import { adjudicate, attackFacts, breakdown, publishAttack } from "./attack";
import { rollAttack } from "./rolls";
import { battleSignal, localDice } from "../lifecycle";
import { cn, itemImage } from "../character/actor";
import { liveInput } from "../flow";
import type { Flow } from "../flow";
import { applyMagic } from "../spells/profile";
import { bonuses, complexRegions, liveGrants } from "../spells/effects";
import { stacked, speed } from "../spells/engine";
import { canSpend } from "./turn";
import {
  canReact, clock, disabled, effects, events, flatFooted, history, member, opportunities, participants,
  pending, statuses, tactics, turnState, undoCandidate
} from "./battle-state";
import type { Command, Event, Participant } from "./battle-state";
import { hitChange, closeManually, commit, reverse } from "./battle-ledger";
import { LabError, remaining } from "./settlement";
import { activeTurn, requireTurn, turnWrite } from "./turn";
import type { ActiveTurn } from "./turn";
import { travel, validateTravel } from "./movement";
import { grapple, unseen, veil } from "./relations";
import { volley } from "./volley";
import { mode as settlement } from "./cards";
import { selected } from "../rules/loadout";
import { providerRevision } from "../providers";
import { attackDefense, trackHit } from "../defense/resolution";
import { cardMode } from "../chronicle/record";
import { saveBattleArchive } from "./archives";

const tr = (k: string) => game.i18n.localize(`Reborn.Battle.${k}`);
const esc = (s: string) => foundry.utils.escapeHTML(s);
const describe = (p: Participant) => `${p.token.name} · ${p.token.id.slice(-4)}`;
const commands = ["strike", "series", "rush", "aoo", "immediate", "status", "clear"] as const;

function number(value: unknown, min: number, max: number) {
  if (value == null || value === "") throw new LabError("InvalidNumber");
  const n = Number(value);
  if (!Number.isSafeInteger(n) || n < min || n > max) throw new LabError("InvalidNumber");
  return n;
}

function targetState(p: Participant) {
  const { value, temp } = p.actor.system.hp;
  return { target: p.actor.uuid, hp: value, temp, head: null, inherited: false, tempInherited: false };
}

function ordinaryMelee(source: Participant, target: Participant) {
  const scene = source.token.parent;
  const { grid } = scene;
  return !source.actor.system.magic.bow && source.token.disposition * target.token.disposition === -1 &&
    grid.type === CONST.GRID_TYPES.SQUARE && grid.distance === 5 && grid.units === "ft" &&
    !complexRegions(scene,source.token.level) && threat(source.token,target.token) &&
    [source.token, target.token].every(t => t.width === 1 && t.height === 1);
}

export async function quickStrike(turn: ActiveTurn, mode: Flow = "manual") {
  checkGM();
  requireTurn(turn.stamp);
  const picked = [...game.user.targets];
  const source = turn.combat.combatant?.id;
  if (!source) throw new LabError("StaleTurn");
  const roster = participants(turn.combat);
  let target = roster.find(p => p.token === picked[0]?.document);
  if (picked.length !== 1 || !target || !picked[0].isVisible) {
    if (mode === "manual") throw new LabError("Manual");
    const attacker = member(turn.combat, source);
    if (disabled(turn.combat, attacker) || !canSpend(turn, "standard")) throw new LabError("Blocked");
    const candidates = roster.filter(p => p.actor.uuid !== attacker.actor.uuid && p.token.object?.isVisible);
    const opponents = candidates.filter(p => attacker.token.disposition * p.token.disposition === -1);
    const [opponent] = opponents;
    if (mode === "auto" && !picked.length && opponents.length === 1 && !opponent.defeated &&
        ordinaryMelee(attacker, opponent) && !statuses(turn.combat, source).has("blind")) {
      target = opponent;
    } else {
      if (!candidates.length) throw new LabError("Manual");
      const expected = signature(turn);
      const data = await foundry.applications.api.DialogV2.input({
        window: { title: tr("strike") }, rejectClose: false, ok: { label: cn() ? "掷攻击骰" : "Roll attack" },
        content: `<div class="reborn-battle"><p>${esc(describe(attacker))}</p><label>${tr("target")}
          <select name="target" required><option value="">—</option>${candidates.map(p =>
            `<option value="${esc(p.id)}">${esc(describe(p))}</option>`).join("")}</select></label></div>`
      });
      if (!data) return;
      verify(turn, expected);
      target = candidates.find(p => p.id === data.target);
      if (!target?.token.object?.isVisible) throw new LabError("Manual");
    }
  }
  const id = target.id;
  await turnWrite(() => runCommand(turn, "strike", source, [id], "prone", 1, mode));
}

export async function archive(c: ActiveTurn["combat"]) {
  requireDirector();
  const epoch=writerEpoch();
  if (!await confirm("archive",cn()
    ?"将本战斗保存到仅正式 GM 可访问的最近 20 场战报，再确认结束。未结单时不会归档；结束后不能撤销。"
    :"Save this encounter in the last 20 full-GM-only reports, then confirm ending combat. Open settlements block archiving; ending combat disables undo.")) return;
  await turnWrite(async () => {
    await saveBattleArchive(c,()=>participants(c).map(p => {
      const hp = p.actor.system.hp;
      const spent = Object.entries(p.actor.system.spellSlots).map(([key, row]) =>
        `${key}: ${key.endsWith("-0") ? 0 : row.spent.length}`).join(", ");
      return `${describe(p)} · HP ${hp.value}/${hp.max} · ${tr("temp")} ${hp.temp} · ${tr("slots")} ${spent || "—"}`;
    }),epoch);
    requireDirector();
    if (epoch!==writerEpoch() || game.combat!==c || !c.started) throw new LabError("StaleTurn");
    ui.notifications.info(tr("archived"));
    await c.endCombat();
  });
}

// A deleted token can be recreated with identical ID, actor UUID and values.
const previewTokens=new WeakMap<LabToken,number>();
let previewSequence=0;
function previewIdentity(token:LabToken) {
  if (token.actorLink) return;
  if (!previewTokens.has(token)) previewTokens.set(token,++previewSequence);
  return previewTokens.get(token);
}

// No private AC, DC or HP values are written to combat flags.
export function signature(turn: ActiveTurn) {
  return JSON.stringify([turn.stamp,turn.combat.turn,providerRevision(),settlement(),game.settings.get("core","messageMode"),
    events(turn.combat).length,events(turn.combat).at(-1)?.phase,
    turn.combat.turns.map(p=>[p.id,p.initiative]),
    mapStamp(turn.token.parent),
    participants(turn.combat).map(p => [p.id, p.actor.uuid, p.token.x, p.token.y, p.token.level,p.token.elevation,p.token.width,p.token.height,
      p.token.id,previewIdentity(p.token),p.token.name,p.token.disposition, p.defeated, p.actor.system._source??p.actor.system, p.actor.getFlag(scope, "attackMark"),
      p.actor.getFlag(scope,"techniqueUses"),Array.from(p.actor.items??[],itemImage),liveGrants(turn.combat,p.id)]),
    game.settings.get(scope,"house"),
    turn.token.parent.regions.size ? [...turn.token.parent.regions].map(r => [r.id,r.hidden,[...r.tokens].map(t => t.id)]) : []]);
}

function verify(turn: ActiveTurn, expected: string) {
  checkGM();
  const live = requireTurn(turn.stamp,turn.untrackedSave);
  if (pending(live.combat) || signature(live) !== expected) throw new LabError("StaleTurn");
}

export function start(turn: ActiveTurn, source: Participant, targets: Participant[], kind: Command): Event {
  return {
    id: foundry.utils.randomID(), source: source.id, targets: targets.map(t => t.id),
    gm: game.user.id, clock: clock(turn.combat), changes: [], kind, phase: "done", summary: "",
    ...(turn.intent && {request:turn.intent.id,private:true})
  };
}

export function costFor(turn: ActiveTurn, source: Participant, event: Event, kind: Action, round = turn.combat.round) {
  if (source.id === turn.combat.combatant?.id && !canSpend(turn, kind)) throw new LabError("Blocked");
  const { key, state: before } = turnState(turn.combat, source, round);
  if (!budget(before.entries)[kind]) throw new LabError("Blocked");
  const state = spend(before, kind);
  state.entries[state.entries.length - 1].committed = true;
  event.cost = { key, before, revision: state.revision,after:state.entries };
  return { key, state };
}

export async function finish(turn: ActiveTurn, expected: string, event: Event, cost?: { key: string; state: Turn }) {
  verify(turn, expected);
  // Card-backed actions claimed the request when publishing the preview, including split hits.
  if (turn.intent && !event.card) {
    await turn.intent.claim();
    verify(turn,expected);
  }
  await commit(turn, event, cost);
  ui.notifications.info(`${tr(event.kind)} · ${tr("done")}`);
}

async function confirm(title: string, detail: string) {
  return await foundry.applications.api.DialogV2.confirm({
    window: { title: tr(title) }, content: `<p class="reborn-route">${esc(detail)}</p>`, rejectClose: false
  }) === true;
}

async function strike(turn: ActiveTurn, source: Participant, target: Participant,
                      kind: "strike" | "series" | "rush" | "aoo", opportunity?: string, mode: Flow = "manual") {
  const c = turn.combat;
  const line=requireLine(source.token,target.token);
  if ((kind==="strike" || kind==="series") && settlement() && source.actor.system.damage.count) {
    return volley(turn,source,[target],selected(source.actor)?.id??"",kind==="series",mode!=="auto");
  }
  if (kind==="rush" && (line!=="clear" || source.actor.system.magic.bow || (source.actor.system.battle.reach??5)!==5 ||
      (source.actor.system.battle.minimum??5)!==5 ||
      [source.token,target.token].some(t=>t.width!==1 || t.height!==1))) {
    throw new LabError("Manual");
  }
  const event = start(turn, source, [target], kind);
  if (veil(c,source.id) || veil(c,target.id)) event.private=true;
  let cost;
  let index = 0;
  if (kind === "aoo") {
    event.cycle=cycle(c,source.id);
    if (!canReact(c, source) || unseen(c,target.id,source.id) || source.id === target.id || source.token.disposition * target.token.disposition !== -1 ||
        !threat(source.token,target.token) ||
        (opportunity && opportunities(c, source).some(e => e.opportunity === opportunity))) throw new LabError("NoReaction");
    if (opportunity) event.opportunity = opportunity;
  } else if (kind === "series") {
    if (interrupt(c,source.id)) throw new LabError("Blocked");
    index = history(c).filter(e => e.source === source.id && e.kind === kind && e.clock.round === c.round).length;
    const extra = stacked(bonuses(c, source), "extraAttack") > 0 ? 1 : 0;
    if (index >= source.actor.system.battle.strikes + extra) throw new LabError("Blocked");
    if (!index) cost = costFor(turn, source, event, "full");
    event.sequence = index + 1;
    index = Math.max(0, index - extra);
  } else if (kind === "rush") {
    const route = chargePath(source.token, target.token, source.token.parent.grid.size,
      speed(source.actor.system.speed ?? 0, bonuses(c, source)));
    if (!route || source.token.disposition * target.token.disposition !== -1) throw new LabError("Terrain");
    validateTravel(turn, "charge", route);
    const before = signature(turn);
    if (!await confirm("rush", `${describe(source)} → ${describe(target)} · ${tr("rushHint")}`)) return;
    verify(turn, before);
    if (!await travel(turn, "charge", route)) return;
    const live = activeTurn();
    if (!live || live.identity !== turn.identity || live.state.entries.at(-1)?.kind !== "charge" ||
        !threat(source.token,target.token)) throw new LabError("StaleTurn");
    turn = live;
    event.effect = { subject: source.id, kind: "charging", start: clock(c), end:after(c,1) };
  } else cost = costFor(turn, source, event, "standard");
  const expected = signature(turn);
  battleSignal(c, event, "actionDeclared");
  const rolls = await rollAttack("normal", source.actor, target.token);
  localDice(rolls[0]);
  const facts = attackFacts({ rolls }, source.actor, target.actor, "normal", "physical", target.token);
  if (facts.percentile === undefined) throw new LabError("InvalidRoll");
  facts.tactics = tactics(c, source, target, facts.percentile, index, kind === "rush");
  applyMagic(c, source, target, facts);
  await attackDefense(c,source,target,facts);
  battleSignal(c, event, "actionRolled");
  const t = facts.tactics;
  const compact = mode === "auto" && kind === "strike" && !target.defeated && ordinaryMelee(source, target) &&
    Boolean(facts.pool?.profile.count) && !t.ranged && !t.flank && !t.cover && !t.conceal &&
    !t.sourceProne && !t.targetProne && !t.attackPenalty && !t.damagePenalty && !t.defensePenalty;
  const ruling = await adjudicate(facts, targetState(target), {
    player: tr(kind), source: describe(source), target: describe(target), token: target.token.id
  }, compact);
  if (!ruling) {
    if (kind === "rush") ui.notifications.warn(tr("rushStopped"));
    return;
  }
  if (veil(c,source.id)==="invisible") {
    if (!await confirm("ruling",tr("breakAttack"))) return;
    event.reveal=true;
  }
  const result = resolveAttack(facts, ruling);
  trackHit(event,result);
  event.ranged=result.tactics?.ranged??false;
  if (!event.private && (facts.components || facts.mirror || facts.firstSmite || facts.bane || facts.notes?.length ||
      facts.tactics?.conceal || result.tactics?.conceal || facts.guard?.amount || target.actor.system.defenseArray?.dr.length)) {
    const mode=game.settings.get("core","messageMode");
    cardMode(event,mode);
    if (mode==="public" && event.ranged) event.publicReaction=true;
    event.private=true;
  }
  event.uses = result.uses;
  event.results = { [target.id]: { hit: result.hit, critical: !!result.confirmation?.hit,
    damage:result.mixed && result.override===null?result.mixed.packets:[{ type: result.damageType ?? "physical", amount: result.loss }] } };
  if (!result.hit && result.die===1) missed(event.results[target.id]);
  if (result.loss || result.minimumNonlethal)
    event.changes.push(hitChange(target,remaining(targetState(target),result.loss),Number(result.minimumNonlethal)));
  event.summary = `${describe(source)} → ${describe(target)}\n` +
    [...breakdown(result).children].map(el => el.textContent).join("\n");
  await finish(turn, expected, event, cost);
  await publishAttack(event,source.token.name,target.token.name,result);
}

export async function recover(c: ActiveTurn["combat"]) {
  checkGM();
  const last = undoCandidate(c);
  if (!last || !pending(c)) throw new LabError("Conflict");
  const choice = await foundry.applications.api.DialogV2.input({
    window: { title: tr("recover") }, rejectClose: false, ok: { label: tr("next") },
    content: `<div class="reborn-battle"><p>${esc(last.summary)}</p><select name="method">` +
      `<option value="reverse">${tr("reverse")}</option><option value="manual">${tr("manual")}</option></select></div>`
  });
  if (!choice) return;
  await turnWrite(async () => {
    if (choice.method === "reverse") await reverse(c, last.id);
    else if (choice.method === "manual" && await confirm("manual", tr("manualHint"))) await closeManually(c, last.id);
  });
}

export async function runCommand(turn: ActiveTurn, kind: typeof commands[number], sourceId: string, ids: string[],
                                 condition: Condition, duration: number, mode: Flow = "manual") {
  checkGM();
  requireTurn(turn.stamp);
  const c = turn.combat;
  if (pending(c)) throw new LabError("Pending");
  const source = member(c, sourceId);
  const targets = ids.map(id => member(c, id));
  const target = targets[0];
  const expected = signature(turn);
  const event = start(turn, source, targets, kind);
  if (kind === "status" || kind === "clear") {
    if (!target || !conditions.includes(condition)) throw new LabError("InvalidTurn");
    if (kind === "status") event.effect = {
      subject: target.id, kind: condition, start: clock(c), end:after(c,number(duration,1,100))
    };
    else {
      event.removed = effects(c, target.id).filter(e => e.effect?.kind === condition).map(e => e.id);
      event.cancel = liveGrants(c,target.id).filter(g => g.condition === condition).map(g => g.key);
    }
    event.summary = `${describe(target)} · ${tr(condition)} · ${kind === "status" ? `${duration} ${tr("rounds")}` : tr("clear")}`;
    await finish(turn, expected, event);
    return;
  }
  if (disabled(c, source)) throw new LabError("Blocked");
  if (kind === "immediate") {
    const round = dueSwift(c,source.id);
    const used = !budget(turnState(c, source, round).state.entries).swift;
    if (!reactionAllowed(kind, flatFooted(c, source), false, false, Number(used), 1)) throw new LabError("NoReaction");
    const cost = costFor(turn, source, event, kind, round);
    event.summary = `${describe(source)} · ${tr("swiftDebt")} ${round}`;
    if (await confirm(kind, event.summary)) await finish(turn, expected, event, cost);
    return;
  }
  if (kind !== "aoo" && source.id !== c.combatant?.id) throw new LabError("StaleTurn");
  if (!target || targets.length !== 1 || source.actor.uuid === target.actor.uuid) throw new LabError("Manual");
  return strike(turn, source, target, kind, undefined, mode);
}

// Callers outside the native tracker retain the step-by-step flow.
export async function battleMenu(turn: ActiveTurn, mode: Flow = "manual") {
  checkGM();
  const c = turn.combat;
  const log = events(c);
  const last = log.at(-1);
  const options = participants(c).map(p => {
    const b = p.actor.system.battle;
    return {
      id: p.id, name: describe(p), current: p.id === c.combatant?.id,
      selected: [...game.user.targets].some(t => t.document === p.token),
      used: opportunities(c, p).length, max: b.reflexes ? b.opportunities : Math.min(b.opportunities, 1),
      effects: [...statuses(c, p.id),...(grapple(c,p.id)?["grapple"]:[]),...(veil(c,p.id)?[veil(c,p.id)!]:[])].map(tr).join(", "), canReact: canReact(c, p)
    };
  });
  const content = await foundry.applications.handlebars.renderTemplate("systems/pf1-reborn/templates/battle.hbs", {
    options, commands, conditions, pending: pending(c), canUndo: last?.phase === "done",
    recent: log.slice(-12).reverse().map(e => ({ label: tr(e.kind), phase: tr(e.phase), round: e.clock.round, summary: e.summary }))
  });
  const data = mode === "manual" ? await foundry.applications.api.DialogV2.input({
    window: { title: tr("title") }, content, rejectClose: false, ok: { label: tr("next") }
  }) : await liveInput(tr("title"), content, tr("next"), node => {
    const command = node.querySelector<HTMLSelectElement>('[name="command"]')!;
    const status = node.querySelector('[name="condition"]')?.closest("details");
    if (!status) return;
    const duration = status.querySelector<HTMLInputElement>('[name="duration"]')!;
    const refresh = () => {
      const usesStatus = command.value === "status" || command.value === "clear";
      status.hidden = !usesStatus;
      status.open = usesStatus;
      duration.disabled = command.value !== "status";
    };
    command.addEventListener("change", refresh);
    refresh();
  });
  if (!data) return;
  await turnWrite(async () => {
    if (data.command === "reverse" && last) {
      if (await confirm("reverse", last.summary)) await reverse(c, last.id);
      return;
    }
    const kind = commands.find(k => k === data.command);
    const status = conditions.find(k => k === data.condition);
    if (!kind || !status || typeof data.source !== "string") throw new LabError("InvalidTurn");
    const ids = kind === "immediate" ? [] : [String(data.target)];
    await runCommand(turn, kind, data.source, ids, status, Number(data.duration), mode);
  });
}
