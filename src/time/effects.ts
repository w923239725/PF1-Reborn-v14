import { z } from "zod";
import { conditions } from "../rules/encounter";
import { byId, allSpells as spells } from "../spells/catalog";
import { rounds } from "../spells/schema";
import { scale, type Bonus } from "../spells/engine";

const timer=z.strictObject({id:z.string().regex(/^[a-zA-Z0-9]{16}$/),end:z.int(),level:z.int().min(1).max(20),
  kind:z.enum(["spell","condition"]),key:z.string().max(96)});
export type Timed=z.infer<typeof timer>;
// Pools, reactions and area membership need a combat ledger. Never create
// a second copy of those sources in the world clock.
export const timedSpells=spells.filter(({rule:r})=>r.kind==="auto" && !r.region && !r.damage && !r.healing &&
  !r.sr && !r.save && !r.touch && !r.chooseEnergy && !r.counter && r.modifiers?.length &&
  r.modifiers.every(m=>!m.filter && m.stats.every(s=>["ac","attack","save","damage","skill","speed","ref","perception","missileImmunity"].includes(s))) &&
  !!rounds(r.duration,1));
export function timers(a:foundry.documents.Actor) {
  const values=z.array(timer).max(100).parse(a.system.timed===undefined?[]:a.system.timed.entries);
  if (new Set(values.map(v=>v.id)).size!==values.length || values.some(v=>v.kind==="condition"?
    !conditions.some(k=>k===v.key):!timedSpells.some(s=>s.id===v.key))) throw new RangeError("timer");
  return values;
}
export function visibleTimers(a:foundry.documents.Actor) {
  try {return timers(a);}
  catch {
    console.warn("Reborn | Invalid timed effects ignored",a.uuid);
    return [];
  }
}
export function timedBonuses(a:foundry.documents.Actor):Bonus[] {
  return visibleTimers(a).flatMap(v=>{
    const r=v.kind==="spell" && byId.get(v.key)?.rule;
    if (!r || r.kind!=="auto") return [];
    return (r.modifiers??[]).flatMap(m=>m.stats.map(stat=>({source:v.key,stat,type:m.type,value:scale(m.value,v.level)})));
  });
}
