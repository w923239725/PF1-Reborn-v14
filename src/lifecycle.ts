import type { Combat, Event as BattleEvent } from "./lab/battle-state";
import { fxPreset, type FxPreset } from "./qol/fx";
import { bindingFx } from "./qol/presentation";

export const stages = ["actionDeclared", "actionRolled", "actionResolved", "actionUndone",
  "effectChanged", "turnChanged", "movementPaused"] as const;
export type Stage = typeof stages[number];
export interface Result {
  hit?: boolean;
  critical?: boolean;
  saved?: boolean;
  resisted?: boolean;
  healing?: number;
  damage?: { type: string; amount: number }[];
}
export interface Signal {
  fxPreset?:FxPreset|null;
  actionId: string;
  contentId: string;
  source?: LabToken | null;
  targets?: { token: LabToken; result?: Result }[];
  visibility: "gm" | "public" | "whisper";
  recipients?: string[];
  blind?: boolean;
  change?: "enter" | "leave";
}

function frozen<T>(value: T): T {
  if (value && typeof value === "object") {
    for (const child of Object.values(value)) frozen(child);
    Object.freeze(value);
  }
  return value;
}

function visible(t: LabToken) {
  if (!game.user.isGM && (t.actor?.system?.secret || t.actor?.prototypeToken?.hidden)) return false;
  for (const c of game.combats ?? []) {
    for (const p of c.combatants ?? c.turns) if (p.hidden && p.token===t) return false;
  }
  return !t.hidden && t.parent === game.scenes.active && t.object?.isVisible === true &&
    !game.combat?.turns.some(p => p.token === t && p.hidden);
}

export function project(stage: Stage, input: Signal) {
  const { user } = game;
  if (!user || !["gm","public","whisper"].includes(input.visibility) || (input.visibility === "gm" && !user.isGM) ||
      (input.visibility === "whisper" && !input.recipients?.includes(user.id))) return null;
  if (input.blind && !user.isGM) return null;
  if (input.source && !visible(input.source)) return null;
  const targets = (input.targets ?? []).filter(t => visible(t.token)).map(({ token, result }) => ({
    token: token.id,
    ...(!input.blind && result && (user.isGM || input.visibility === "whisper" ||
      token.actor?.testUserPermission(user,"OBSERVER")) && {
      hit: result.hit, critical: result.critical, saved: result.saved, resisted: result.resisted,
      healing: result.healing,
      damage: result.damage?.map(({ type, amount }) => ({ type, amount }))
    })
  }));
  if (input.targets?.length && !targets.length) return null;
  const preset=stage==="actionResolved" && !input.blind && input.fxPreset && input.source &&
    !input.source.actor?.system?.secret && targets.length===(input.targets?.length??0) &&
    !input.targets?.some(t=>t.token.actor?.system?.secret) && fxPreset.safeParse(input.fxPreset);
  return frozen({
    ...(preset && preset.success && preset.data.style!=="none" && {fxPreset:preset.data}),
    version: 1, stage, actionId: input.actionId, contentId: input.contentId,
    scene: game.scenes.active?.id, source: input.source?.id, targets,
    visibility: input.visibility, blind: Boolean(input.blind), change: input.change
  });
}

function failed(error: unknown) {
  console.warn("PF1 Reborn | Lifecycle listener failed", error);
}

export function notify(callback: () => void) {
  try { callback(); } catch (error) { failed(error); }
}

// ChatMessage owns its rolls. Only unposted GM dice go to this local renderer.
export function localDice(roll:foundry.dice.Roll,blind=false) {
  if (blind || typeof game==="undefined" || !game.ready) return;
  setTimeout(()=>notify(()=>{
    if (!game.user.isGM || game.settings.get("pf1-reborn","labGM")!==game.user.id ||
        !game.settings.get("pf1-reborn","diceBridge") || !game.modules.get("dice-so-nice")?.active ||
        !game.dice3d || !Number.isFinite(roll.total)) return;
    const serialized=roll.toJSON();
    if (!serialized.evaluated) return;
    const copy=foundry.dice.Roll.fromData(structuredClone(serialized));
    if (!copy.toJSON().evaluated || copy.total!==roll.total) return;
    Promise.resolve(game.dice3d.showForRoll(copy,game.user,false,[game.user.id],false)).catch(failed);
  }),0);
}

// v14 callAll catches synchronous errors but ignores returned promises. Use
// the public registration list so rejected promises are isolated per subscriber.
export function emit(stage: Stage, input: Signal) {
  try {
    if (typeof Hooks === "undefined" || !Hooks.events || !game.ready ||
        game.settings.get("pf1-reborn", "lifecycle") === false) return;
    const key = `pf1-reborn.${stage}`;
    const entries = [...(Hooks.events[key] ?? [])];
    if (!entries.length) return;
    const payload = project(stage, input);
    if (!payload) return;
    for (const entry of entries) {
      if (entry.once) Hooks.off(key, entry.id);
      setTimeout(() => {
        try {
          if (game.settings.get("pf1-reborn", "lifecycle") === false) return;
          const current = project(stage, input);
          if (current && current.scene === payload.scene && current.source === payload.source &&
              current.targets.length === payload.targets.length &&
              current.targets.every((t,i) => t.token === payload.targets[i].token)) {
            const listener = entry.fn;
            Promise.resolve(listener(current)).catch(failed);
          }
        } catch (error) { failed(error); }
      }, 0);
    }
  } catch (error) { failed(error); }
}

export function battleSignal(c: Combat, e: BattleEvent, stage: Stage) {
  try {
    if (!e.source || !e.targets || typeof game === "undefined" || !game.ready) return;
    const source = c.turns.find(t => t.id === e.source);
    const origin = source?.token && !source.hidden && visible(source.token) ? source.token : undefined;
    if (!origin && stage !== "effectChanged" && stage !== "actionUndone") return;
    const targets = e.targets.flatMap(id => {
      const p = c.turns.find(t => t.id === id);
      return p?.token && !p.hidden ? [{ token: p.token, result: e.results?.[id] }] : [];
    });
    if ((!origin || e.targets.length) && !targets.length) return;
    emit(stage, {
      actionId: e.id, contentId: e.magic?.spell ?? `combat.${e.kind}`,
      source: origin, targets, visibility: "gm",
      ...(stage==="actionResolved" && game.settings.get("pf1-reborn","fx")===true && origin?.actor &&
        game.settings.get("core","messageMode")==="public" && !e.request &&
        targets.length===e.targets.length && !targets.some(t=>t.token.actor?.system.secret) &&
        {fxPreset:bindingFx(origin.actor,e)})
    });
  } catch (error) { failed(error); }
}

export function initLifecycle() {
  game.settings.register("pf1-reborn", "lifecycle", {
    name: "Reborn.Magic.Events", scope: "client", type: Boolean, default: true, config: true
  });
  Hooks.on("combatTurnChange", (c, previous, current) => notify(() => {
    if (game.combat !== c || !c.started) return;
    if (c.combatant?.token && !c.combatant.hidden) {
      emit("turnChanged", { actionId: `${c.id}:${c.round}:${c.turn}`, contentId: "combat.turn",
        source: c.combatant.token, visibility: "public" });
    }
    if (previous.round !== current.round || previous.turn !== current.turn) {
      const log = c.getFlag("pf1-reborn", "events");
      if (!Array.isArray(log)) return;
      for (const event of log) {
        if (event?.phase !== "done") continue;
        const end = event.effect?.end;
        if (end?.round===current.round && (end.anchor?end.anchor===c.combatant?.id:end.turn===current.turn)) {
          battleSignal(c,event,"effectChanged");
        }
      }
    }
  }));
}
