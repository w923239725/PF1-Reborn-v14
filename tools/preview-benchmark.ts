// Developer-only entry: bundle separately from the release. Never mutate a world.
import { effects, participants, tactics } from "../src/lab/battle-state";
import { resolveAttack } from "../src/rules/attack";

export function benchmark() {
  const c = game.combat;
  if (!game.user.isGM || !c || !c.started || c.turns.length !== 20) throw new Error("Expected the 20-token test encounter");
  const roster = participants(c);
  if (roster.length !== 20 || roster.some(p => effects(c, p.id).length !== 10)) throw new Error("Invalid fixtures");
  const source = roster[0];
  const { base, morale, markedMorale } = source.actor.system.attack;
  const preview = () => roster.slice(1, 6).map(target => resolveAttack({
    die: 15, base, ac: target.actor.system.ac, morale, markedMorale, marked: true,
    tactics: tactics(c, source, target, 51),
    guard: { type: "physical", amount: target.actor.system.dr, immune: false },
    pool: {
      profile: { count: 1, faces: 8, flat: 3, extraD6: 1, threshold: 19, multiplier: 2 },
      confirmation: 18, groups: [[5], [4]], extra: [2]
    }
  }, { die: 15, damage: null, adjustment: 0 }));
  for (let i = 0; i < 20; i++) preview();
  const times = Array.from({ length: 100 }, () => {
    const start = performance.now();
    const results = preview();
    const ms = performance.now() - start;
    if (results.length !== 5 || results.some(r => !Number.isFinite(r.total))) throw new Error("Invalid preview");
    return ms;
  }).sort((a, b) => a - b);
  return { tokens: roster.length, sources: 200, targets: 5, samples: times.length,
    p50: times[49], p95: times[94], max: times[99], browser: navigator.userAgent };
}
