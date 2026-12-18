import { sealedLocaleItem } from "../content/sealed";
import { decision } from "../governance/policy";

export const buffSpells:ReadonlySet<string>=new Set(["mage-armor","shield","bless","bulls-strength","cats-grace",
  "foxs-cunning","owls-wisdom","eagles-splendor","haste","heroism","barkskin","prayer","invisibility","resistance"]);

export function buffActive(item:foundry.documents.Item) {
  const s=item.system,end=s.details?.expiresAt;
  return item.type==="buff" && s.enabled!==false && !sealedLocaleItem(item) &&
    (end==null || Number.isSafeInteger(end) && end>game.time.worldTime);
}

export function allowedChanges(item:foundry.documents.Item,check:ReturnType<typeof decision>) {
  const s=item.system,spell=s.details?.spell;
  return check(s).availability==="allowed" && (!spell || check({contentId:spell}).availability==="allowed");
}

export function buffSources(actor:foundry.documents.Actor) {
  const out:{key:string;level:number}[]=[];
  let check:ReturnType<typeof decision>|undefined;
  for (const item of actor.items??[]) {
    const d=item.system?.details;
    if (!d?.spell || d.category!=="buff" || !buffSpells.has(d.spell) || !buffActive(item) ||
        !allowedChanges(item,check??=decision())) continue;
    const level=d.level??1;
    if (Number.isInteger(level) && level>=1 && level<=20) out.push({key:d.spell,level});
  }
  return out;
}
