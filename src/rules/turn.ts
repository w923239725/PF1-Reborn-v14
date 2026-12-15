export const actions = ["standard", "move", "swift", "full", "step", "walk", "charge", "immediate"] as const;
export type Action = typeof actions[number];

export interface Entry {
  kind: Action;
  diagonals: number;
  seen: string[];
  committed?: boolean;
}

export interface Turn {
  revision: number;
  entries: Entry[];
}

export function isAction(value: unknown): value is Action {
  return actions.some(kind => kind === value);
}

export function budget(entries: Entry[]) {
  const used = entries.map(entry => entry.kind);
  const moves = used.filter(k => k === "move" || k === "walk").length;
  const full = used.includes("full") || used.includes("charge");
  const standard = !full && !used.includes("standard") && moves < 2;
  const moveSlot = !full && !moves;
  const swift = !used.includes("swift") && !used.includes("immediate");
  return {
    standard, moveSlot, move: moveSlot || standard, swift, immediate: swift,
    full: standard && moveSlot,
    charge: standard && moveSlot && !used.includes("step"),
    step: !used.includes("step") && !used.includes("walk") && !used.includes("charge"),
    walk: (moveSlot || standard) && !used.includes("step")
  };
}

export function spend(turn: Turn, kind: Action): Turn {
  if (!budget(turn.entries)[kind]) throw new Error("Unavailable action");
  return {
    revision: turn.revision + 1,
    entries: [...turn.entries, { kind, diagonals: 0, seen: [] }]
  };
}

export function readTurn(value: unknown): Turn {
  if (value == null) return { revision: 0, entries: [] };
  if (typeof value === "object" && "revision" in value && "entries" in value &&
      typeof value.revision === "number" && Number.isSafeInteger(value.revision) &&
      Array.isArray(value.entries) && value.revision >= value.entries.length) {
    const entries: Entry[] = [];
    const raw: unknown[] = value.entries;
    for (const e of raw) {
      if (!e || typeof e !== "object" || !("kind" in e && "diagonals" in e && "seen" in e) ||
          !isAction(e.kind) || !budget(entries)[e.kind] ||
          typeof e.diagonals !== "number" || !Number.isSafeInteger(e.diagonals) || e.diagonals < 0 ||
          !Array.isArray(e.seen) || !e.seen.every((id: unknown) => typeof id === "string")) {
        throw new Error("Invalid turn entry");
      }
      entries.push({ kind: e.kind, diagonals: e.diagonals, seen: [...e.seen],
        ...("committed" in e && e.committed === true && { committed: true }) });
    }
    return { revision: value.revision, entries };
  }
  throw new Error("Invalid turn ledger");
}

export function initiativeOrder(a: number | null, b: number | null, modA: number, modB: number) {
  if (a === b) return a === null ? 0 : modB - modA;
  if (a === null) return 1;
  if (b === null) return -1;
  return b - a;
}
