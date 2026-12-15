import { LabError } from "./settlement";

// 14.360 needs Actor.update to materialize a null ActorDelta. Once present,
// both writes and deletions must go through the same Token document.
export function writeHealth(token: LabToken, actor: foundry.documents.Actor, patch: Record<string, unknown>) {
  if (token.actor !== actor) throw new LabError("Conflict");
  if (token.actorLink) {
    if (actor.isToken) throw new LabError("Conflict");
    return actor.update(patch);
  }
  if (!actor.isToken || actor.token !== token) throw new LabError("Conflict");
  if (token.toObject().delta === null) {
    if (Object.keys(patch).some(key => key.includes(".-="))) throw new LabError("Conflict");
    return actor.update(patch);
  }
  // After a deletion the server can omit an identical re-applied value from
  // its diff but still write the receipt. Force only the two numeric leaves.
  return token.update(Object.fromEntries(Object.entries(patch).map(([key, value]) =>
    [`delta.${key.replace(/^system\.hp\.(value|temp)$/, "system.hp.==$1")}`, value])));
}
