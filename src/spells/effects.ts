import type { Combat, Event, Participant } from "../lab/battle-state";
import type { Clock } from "../rules/encounter";
import type { EnergyType } from "../rules/mitigation";
import type { Debit } from "./books";
import { stacked } from "./engine";
import type { Bonus, Grant } from "./engine";
import { emit, notify } from "../lifecycle";
import type { Use } from "../rules/pools";
import { ruleBonuses } from "../character/house";
import { activeRules, character } from "../character/actor";
import { aboveWorn } from "../content/crb2/gear";
import { timedBonuses, visibleTimers } from "../time/effects";
import { conditions } from "../rules/encounter";
import { evidence, levelOf, regionContains } from "../lab/space";
import { reached } from "../lab/clock";
import { openEvents } from "../lab/private-events";
import { designated } from "../character/actor";
import { provided } from "../providers";
import { warded } from "../depth/rules";

export interface MagicCast {
  item?:import("./consumable").ItemUse;
  spell: string;
  debit: Debit|null;
  owner: string;
  grants: Grant[];
  end?: Clock;
  region?: string;
  plane?:{level:string;elevation:number};
}
export type LiveGrant = Grant & { key: string };

// Read-only compatibility for debits saved before 1.4.33. Dropping them here
// would restore already spent pools and allow an out-of-order spell refund.
export function playerUses(c: Combat) {
  const uses: Use[] = [];
  for (const p of c.turns) {
    if (p.token?.actorLink || p.actor?.hasPlayerOwner) continue;
    const receipts = p.actor?.getFlag?.("pf1-reborn", "labReceipts");
    if (!receipts || typeof receipts !== "object") continue;
    for (const r of Object.values(receipts)) {
      if (r?.status==="applied" && r.target===p.actor?.uuid && Array.isArray(r.uses)) uses.push(...r.uses);
    }
  }
  return uses;
}

export function liveGrants(c: Combat, id: string,raw = openEvents(c)): LiveGrant[] {
  if (!raw?.length) return [];
  const log = raw.filter(e => e.phase==="done" && reached(c,e.clock));
  const cancelled = new Set(log.flatMap(e => e.cancel ?? []));
  const target = c.turns.find(p => p.id === id);
  if (!target?.token || !target.actor) return [];
  const uses = log.flatMap(e => e.uses ?? []).concat(playerUses(c));
  const result: LiveGrant[] = [];
  for (const e of log) {
    if (e.playerEffects && target.actor.isOwner && !target.hidden && !target.token.hidden) {
      if (cancelled.has(`${e.id}:${id}`) || (e.expiry && reached(c,e.expiry))) continue;
      if (e.area) {
        const region=target.token.parent.regions.get(e.area.region);
        if (!region || !regionContains(region,target.token) || levelOf(target.token)!==e.area.level ||
            target.token.elevation!==e.area.elevation) continue;
      }
      for (const g of e.playerEffects) if (g.subject===id &&
        (g.rounds===null || !reached(c,{...e.clock,round:e.clock.round+g.rounds}))) {
        result.push({...g,caster:"",spell:"",key:`${e.id}:${id}`});
      }
    }
    const m = e.magic;
    if (!m || (m.end && reached(c,m.end))) continue;
    if (m.region) {
      const region: LabRegion | undefined = target.token.parent.regions.get(m.region);
      if (!region || !regionContains(region,target.token)) continue;
      const caster=c.turns.find(p=>p.id===e.source);
      if (m.plane && (m.plane.level!==levelOf(target.token) || m.plane.elevation!==target.token.elevation)) continue;
      if (caster?.token) {
        if (caster.hidden || caster.token.hidden || !["clear","cover"].includes(evidence(caster.token,target.token).kind)) continue;
      } else if (target.token.parent.levels.size!==1 || target.token.parent.walls.size || m.plane) continue;
    }
    for (const grant of m.grants) {
      const key = `${e.id}:${id}`;
      if (grant.subject !== id || (grant.recipient && grant.recipient !== target.actor.uuid) || cancelled.has(key) ||
          (grant.rounds !== null && reached(c,{...e.clock,round:e.clock.round+grant.rounds}))) continue;
      const bonuses = grant.bonuses.map(b => {
        const used = uses.filter(u => (u.key === key || u.overlapping?.includes(key)) && u.stat === b.stat)
          .reduce((n, u) => n + u.amount, 0);
        return used ? { ...b, value: Math.max(0, b.value - used) } : b;
      });
      result.push({ ...grant, key, bonuses });
    }
  }
  return result;
}

function passive(actor:foundry.documents.Actor) {
  return [...ruleBonuses(activeRules(actor)),...timedBonuses(actor),...provided(actor)];
}
function net(actor:foundry.documents.Actor,list:Bonus[]) {
  if (!actor.system.build || !list.some(b=>b.value>0 && (b.type==="resistance" || b.type==="deflection" ||
    b.type==="naturalEnhancement" || b.stat==="speed" && b.type==="enhancement"))) return list;
  return aboveWorn(list,character(actor));
}
export function passiveBonuses(actor:foundry.documents.Actor) {
  return net(actor,passive(actor));
}
export function passiveConditions(actor:foundry.documents.Actor) {
  const result=new Set<string>();
  for (const t of visibleTimers(actor)) if (t.kind==="condition" && conditions.some(k=>k===t.key)) result.add(t.key);
  for (const r of activeRules(actor)) if (conditions.some(k=>k===r.target)) {
    if (r.kind==="grant") result.add(r.target);
    if (r.kind==="suppress") result.delete(r.target);
  }
  return result;
}
export function bonuses(c: Combat, p: Participant, against?: Participant) {
  const list = liveGrants(c, p.id).flatMap(g => g.bonuses.filter(b => b.filter !== "marked"));
  list.push(...passive(p.actor));
  if (against) {
    for (const g of liveGrants(c, against.id)) {
      if (g.caster === p.id) list.push(...g.bonuses.filter(b => b.filter === "marked"));
    }
  }
  return net(p.actor,warded(p.actor)?list.filter(b=>b.stat!=="negativeLevels"):list);
}

// A debit records exactly which casts overlapped at that instant. A later recast
// never inherits earlier spending, even if the old sources are still active.
export function pools(grants: LiveGrant[], stat: Use["stat"], energy?: EnergyType) {
  const groups = new Map<string,Use>();
  for (const g of grants) {
    const b = g.bonuses.find(b => b.stat === stat && b.energy === energy && b.value > 0);
    if (!b) continue;
    const prior = groups.get(g.spell);
    if (!prior) groups.set(g.spell,{key:g.key,stat,amount:b.value});
    else if (b.value > prior.amount) {
      groups.delete(g.spell);
      groups.set(g.spell,{key:g.key,stat,amount:b.value,overlapping:[prior.key,...(prior.overlapping ?? [])]});
    } else (prior.overlapping ??= []).push(g.key);
  }
  return [...groups.values()];
}

export function pool(grants: LiveGrant[], stat: "absorb" | "guidance", energy?: EnergyType) {
  return pools(grants,stat,energy)[0];
}

export function saveBonus(list: Bonus[], save: string) {
  return stacked(list, save === "ref" ? ["save", "ref", "guidance"] : ["save", "guidance"]) -
    stacked(list, "negativeLevels");
}

export function complexRegions(scene: LabScene,level:string) {
  if (!scene.regions.size) return false;
  return [...scene.regions].some(r => (!r.levels?.size || r.levels.has(level)) &&
    (r.hidden || (r.behaviors.size>0 && [...r.behaviors].some(b=>!b.disabled && b.type!=="modifyMovementCost"))));
}

// Region membership is authoritative: no copied ActiveEffects to orphan on exit.
export function initRegions() {
  const members = new Map<string, Map<string,LiveGrant>>();
  const scan = () => {
    const c = game.combat;
    if (!c?.started || !designated()) { members.clear(); return; }
    for (const p of c.turns) {
      if (!p.token || !p.actor) continue;
      const key = `${c.id}:${p.id}`;
      const before = members.get(key) ?? new Map<string,LiveGrant>();
      const now = new Map(liveGrants(c, p.id).map(g => [g.key,g]));
      members.set(key, now);
      for (const id of new Set([...before.keys(), ...now.keys()])) {
        if (before.has(id) === now.has(id)) continue;
        const grant = now.get(id) ?? before.get(id);
        const source = c.turns.find(t => t.id === grant?.caster);
        if (!grant) continue;
        emit("effectChanged", {
          visibility: "gm", actionId: id.split(":")[0], contentId: grant.spell,
          source:source?.hidden || source?.token?.hidden ? undefined : source?.token,
          change: now.has(id) ? "enter" : "leave",
          targets: [{ token: p.token }]
        });
      }
    }
  };
  const schedule = () => setTimeout(() => notify(scan), 0);
  Hooks.on("updateToken", schedule);
  Hooks.on("moveToken",schedule);
  for (const hook of ["createWall","updateWall","deleteWall","updateLevel","updateScene","updateRegion", "deleteRegion", "updateCombat", "canvasReady", "ready"] as const) {
    Hooks.on(hook, schedule);
  }
}
