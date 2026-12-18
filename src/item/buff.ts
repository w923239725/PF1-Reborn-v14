export const buffSpells:ReadonlySet<string>=new Set(["mage-armor","shield","bless","bulls-strength","cats-grace",
  "foxs-cunning","owls-wisdom","eagles-splendor","haste","heroism","barkskin","prayer","invisibility","resistance"]);

export function buffActive(item:foundry.documents.Item) {
  const s=item.system,end=s.details?.expiresAt;
  return item.type==="buff" && s.enabled!==false && !s.seal && s.identified!==false &&
    (end==null || Number.isSafeInteger(end) && end>game.time.worldTime);
}

export function buffSources(actor:foundry.documents.Actor) {
  const out:{key:string;level:number}[]=[];
  for (const item of actor.items??[]) {
    const d=item.system?.details;
    if (!d?.spell || d.category!=="buff" || !buffSpells.has(d.spell) || !buffActive(item)) continue;
    const level=d.level??1;
    if (Number.isInteger(level) && level>=1 && level<=20) out.push({key:d.spell,level});
  }
  return out;
}
