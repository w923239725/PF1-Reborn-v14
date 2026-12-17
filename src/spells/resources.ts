import { issuedSummon } from "../forms/batches";
import type { Combat, Event } from "../lab/battle-state";
import { LabError } from "../lab/settlement";
import { checkGM } from "../lab/authority";
import { writeHealth } from "../lab/health-write";
import { slotKey, spendSlot } from "./books";
import { isBook } from "./schema";

export function reservation(c: Combat, event: Event, undo: boolean) {
  if (!event.magic || event.magic.item || event.technique) return null;
  if (["strike","series","rush","aoo"].includes(event.kind) && event.magic.spell==="combat.trip" && event.magic.debit===null) return null;
  checkGM();
  const p = c.turns.find(candidate => candidate.id === event.source);
  if (!p?.actor || !p.token || p.actor.uuid !== event.magic.owner || p.token.actor !== p.actor ||
      p.token.parent !== game.scenes.active || (!p.token.actorLink && p.actor.hasPlayerOwner && !issuedSummon(p.token)) ||
      (!undo && (p.hidden || p.token.hidden || c.round !== event.clock.round || c.turn !== event.clock.turn))) {
    throw new LabError("Conflict");
  }
  const { debit } = event.magic;
  if (!debit || !isBook(debit.book) || !Number.isInteger(debit.level) || debit.level < 0 || debit.level > 9) throw new LabError("Conflict");
  const key = slotKey(debit.book, debit.level);
  const books = p.actor.system.spellSlots;
  const row = books[key];
  if (!row || debit.id !== event.id || debit.spell !== event.magic.spell) throw new LabError("Conflict");
  if (undo && event.phase !== "done" && !row.spent.some(s => s.id === debit.id)) return null;
  try {
    return { actor: p.actor, token: p.token, key, next: spendSlot(row, debit, undo, books) };
  } catch (error) {
    if (!(error instanceof RangeError)) throw error;
    throw new LabError(undo ? "Conflict" : "NoSlots");
  }
}

export async function updateSlot(c: Combat, event: Event, undo: boolean) {
  const change = reservation(c, event, undo);
  if (!change) return;
  const { actor, token, key, next } = change;
  const saved = await writeHealth(token, actor, actor.system.build ?
    { [`system.spellSlots.${key}.spent`]:next.spent } : { [`system.spellSlots.${key}`]:next });
  if (!saved || token.actor?.uuid !== event.magic?.owner ||
      JSON.stringify(token.actor?.system.spellSlots[key]) !== JSON.stringify(next)) throw new LabError("Uncertain");
}
