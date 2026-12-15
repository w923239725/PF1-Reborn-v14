import { z } from "zod";
import { checkGM, scope } from "./lab/authority";
import { LabError } from "./lab/settlement";
import type { Bonus } from "./spells/engine";
import { abilityKeys } from "./character/house";
import { character } from "./character/actor";

// Providers are data, not callbacks into the GM's document graph. The host
// evaluates a small, bounded vocabulary against the current actor.
const name=z.string().regex(/^[a-z][a-z0-9-]{0,47}:[a-z][a-z0-9-]{0,47}$/);
const formula=z.strictObject({
  read:z.enum(["level","bab",...abilityKeys]),per:z.int().min(1).max(20).default(1),
  add:z.int().min(-100).max(100).default(0)
});
const modifier=z.strictObject({
  stat:z.enum(["attack","damage","ac","save","ref","skill","speed","perception"]),
  type:z.union([name,z.enum(["luck","dodge","untyped","competence","morale","enhancement"])]),
  value:z.union([z.int().min(-100).max(100),formula]),
  when:z.enum(["always","wounded","bloodied","armored"]).default("always")
});
const provider=z.strictObject({actorId:z.string().regex(/^[a-zA-Z0-9]{16}$/).optional(),
  modifiers:z.array(modifier).min(1).max(32)});
const types=new Map<string,"highest"|"sum">();
const providers=new Map<string,z.infer<typeof provider>>();
let revision=0;
export const providerRevision=()=>revision;
export const stacksBySource=(id:string)=>types.get(id)==="sum";
function validateId(id:string) {
  checkGM();
  name.parse(id);
  if (id.startsWith(`${scope}:`) || id.startsWith("core:")) throw new LabError("Invalid");
}
// Reject getters, class instances and asynchronous values before reading the schema.
function dataOnly(value:unknown,depth=0) {
  if (value===null || typeof value==="boolean" || typeof value==="number" ||
      (typeof value==="string" && value.length<=128)) return;
  if (depth>=5 || typeof value!=="object") throw new LabError("Invalid");
  const proto=Object.getPrototypeOf(value);
  if (proto!==(Array.isArray(value)?Array.prototype:Object.prototype) && proto!==null) throw new LabError("Invalid");
  const fields=Reflect.ownKeys(value);
  if (fields.length>(Array.isArray(value)?33:8)) throw new LabError("Invalid");
  for (const k of fields) {
    if (typeof k!=="string" || ["__proto__","constructor","prototype"].includes(k)) throw new LabError("Invalid");
    const field=Object.getOwnPropertyDescriptor(value,k);
    if (!field || !("value" in field)) throw new LabError("Invalid");
    dataOnly(field.value,depth+1);
  }
}
function changed() {
  revision++;
  if (typeof ui!=="undefined") ui.combat?.render();
}
function handle(remove:()=>boolean) {
  let closed=false;
  return ()=>{
    if (closed) return;
    closed=true;
    if (remove()) changed();
  };
}
export function registerBonusType(id:string,stacking:"highest"|"sum"="highest") {
  validateId(id);
  if (types.size>=128 || types.has(id) || (stacking!=="highest" && stacking!=="sum")) throw new LabError("Invalid");
  types.set(id,stacking);
  changed();
  return handle(()=>{
    types.delete(id);
    for (const [key,p] of providers) if (p.modifiers.some(m=>m.type===id)) providers.delete(key);
    return true;
  });
}
export function registerRuleProvider(id:string,descriptor:unknown) {
  validateId(id);
  if (providers.size>=128 || providers.has(id) || !descriptor || typeof descriptor!=="object") throw new LabError("Invalid");
  dataOnly(descriptor);
  const data=provider.parse(structuredClone(descriptor));
  if (data.modifiers.some(m=>m.type.includes(":") && !types.has(m.type))) throw new LabError("Invalid");
  providers.set(id,data);
  changed();
  return handle(()=>providers.get(id)===data && providers.delete(id));
}
export function provided(actor:foundry.documents.Actor):Bonus[] {
  if (!providers.size || !game.user.isGM || game.user.id!==game.settings.get(scope,"labGM")) return [];
  const s=actor.system,results:Bonus[]=[];
  let hero:ReturnType<typeof character>|undefined;
  for (const key of [...providers.keys()].sort()) {
    const entry=providers.get(key)!;
    if (entry.actorId && entry.actorId!==actor.id) continue;
    try {
      const additions:Bonus[]=[];
      for (const [i,m] of entry.modifiers.entries()) {
        if ((m.when==="wounded" && s.hp.value>=s.hp.max) || (m.when==="bloodied" && s.hp.value*2>s.hp.max)) continue;
        if (m.when==="armored") {
          const armored=s.build?(hero??=character(actor)).enc.armored:s.magic.armor || s.magic.shield;
          if (!armored) continue;
        }
        let value:number;
        if (typeof m.value==="number") value=m.value;
        else {
          if (!s.build) continue;
          hero??=character(actor);
          const {read,per,add}=m.value;
          const base=read==="level"?hero.level:read==="bab"?hero.values.bab:hero.mods[read];
          value=Math.floor(base/per)+add;
        }
        if (!Number.isSafeInteger(value) || Math.abs(value)>100) throw new RangeError("Provider modifier");
        additions.push({source:`provider:${key}:${i}`,stat:m.stat,type:m.type,value});
      }
      results.push(...additions);
    } catch (error) {
      console.warn("Reborn | Ignored invalid provider output",key,error);
    }
  }
  return results;
}
