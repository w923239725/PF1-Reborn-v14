import { LabError } from "./settlement";

export function currentToken(token:LabToken) {
  return token.actorLink || token.parent?.tokens?.get?.(token.id)===token;
}

// 14.360 needs Actor.update to materialize a null ActorDelta. Once present,
// both writes and deletions must go through the same Token document.
export function writeHealth(token: LabToken, actor: foundry.documents.Actor, patch: Record<string, unknown>,
  options?:{rebornReason?:string}) {
  if (token.actor !== actor || !currentToken(token)) throw new LabError("Conflict");
  if (token.actorLink) {
    if (actor.isToken) throw new LabError("Conflict");
    return options?.rebornReason?actor.update(patch,options):actor.update(patch);
  }
  if (!actor.isToken || actor.token !== token) throw new LabError("Conflict");
  if (token.toObject().delta === null) {
    if (Object.keys(patch).some(key => key.includes(".-="))) throw new LabError("Conflict");
    return options?.rebornReason?actor.update(patch,options):actor.update(patch);
  }
  // After a deletion the server can omit an identical re-applied value from
  // its diff but still write the receipt. Force only the two numeric leaves.
  const change=Object.fromEntries(Object.entries(patch).map(([key, value]) =>
    [`delta.${key.replace(/^system\.hp\.(value|temp)$/, "system.hp.==$1")}`, value]));
  return options?.rebornReason?token.update(change,options):token.update(change);
}
