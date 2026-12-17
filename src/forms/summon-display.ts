import { z } from "zod";
import { scope } from "../lab/authority";
import { viewToken } from "./anchors";

export const batchCode = (id: string) => id.slice(-6);
export const unitCode = (code: string, index: number) => `${code}-${String(index).padStart(2, "0")}`;
export function newBatchCode(id: string, used: readonly string[]) {
  for (let n = 6; n <= id.length; n++) if (!used.includes(id.slice(-n))) return id.slice(-n);
  return id;
}

export const summonDisplay = z.strictObject({
  code: z.string().regex(/^[A-Za-z0-9]{6,16}$/), index: z.int().min(1).max(6),
  caster: z.string().regex(/^[A-Za-z0-9]{16}$/),
  rounds: z.int().positive(),
  combat: z.string().regex(/^[A-Za-z0-9]{16}$/).optional()
});

type SummonRow = {
  code: string; origin: LabToken; dismiss: boolean;
  units: { token: LabToken; code: string; rounds?: number; total?: number }[];
};
export function summonRows(actor: foundry.documents.Actor) {
  const scene = game.scenes.active, rows = new Map<string, SummonRow>();
  if (!scene || !actor.isOwner || actor.system.secret) return rows;
  for (const token of scene.tokens) {
    const batch = token.getFlag(scope, "summonBatchId"), source = token.getFlag(scope, "summoner");
    if (typeof batch !== "string" || token.getFlag(scope,"summon")!==batch || typeof source !== "string" || token.actorLink || !token.actor?.isOwner ||
        !viewToken(token)) continue;
    const origin = scene.tokens.get(source);
    if (!origin || origin.actor !== actor || origin.hidden) continue;
    const raw = summonDisplay.safeParse(token.getFlag(scope, "summonDisplay"));
    const info = raw.success ? raw.data : undefined, code = info?.code ?? batchCode(batch);
    const row: SummonRow = rows.get(batch) ?? { code, origin, dismiss: game.user.isGM || !info || info.caster === game.user.id, units: [] };
    const expires = token.getFlag(scope, "expires");
    const combat = info?.combat && [...game.combats].find(c => c.id === info.combat && c.scene === scene && c.started);
    const rounds = !info || typeof expires !== "number" ? undefined :
      combat ? Math.max(0, Math.min(info.rounds, expires - combat.round)) :
      info.combat ? undefined : Math.max(0, Math.min(info.rounds, Math.ceil((expires - game.time.worldTime) / 6)));
    row.units.push({ token, code: info ? unitCode(code, info.index) : `${code}-${batchCode(token.id)}`,
      rounds, total: info?.rounds });
    rows.set(batch, row);
  }
  for (const row of rows.values()) row.units.sort((a, b) => a.code.localeCompare(b.code));
  return rows;
}
