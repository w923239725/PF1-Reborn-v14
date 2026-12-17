import { pilot } from "./pilot";
import { automatic } from "./automatic";
import { assisted } from "./assisted";
import { reference } from "./reference";
import { availableSpells, baseline, checkedDefinition, definitions, supplements, type SpellDefinition } from "./schema";
import { sizeSpells } from "./size";

export const spells = [pilot, automatic, assisted, reference].flatMap(batch => definitions(batch));
export const allSpells=[...spells,...sizeSpells.map(checkedDefinition),...supplements.map(checkedDefinition)];
// Core rules never become manual spells. Only optional, non-core IDs are
// resolved through the live directory, including while a spellbook is open.
type Candidates=(includeRestricted:boolean)=>((id:string)=>boolean);
const optional=new Map<string,{resolve:()=>SpellDefinition|undefined;candidates:Candidates}>();
const coreSize=allSpells.length;
class SpellIndex extends Map<string,SpellDefinition> {
  override get(id:string) {
    const entry=optional.get(id);
    if (!entry) return super.get(id);
    const current=entry.resolve();
    if (current!==super.get(id)) this.refresh(id,current);
    return current;
  }
  override has(id:string) {return optional.has(id)?!!this.get(id):super.has(id);}
  refresh(id:string,current?:SpellDefinition) {
    const prior=super.get(id);
    if (prior===current) return;
    const index=prior?allSpells.indexOf(prior,coreSize):-1;
    if (current) {
      super.set(id,current);
      if (index<0) allSpells.push(current);
      else allSpells[index]=current;
    } else {
      if (index>=0) allSpells.splice(index,1);
      super.delete(id);
    }
  }
}
export const byId = new SpellIndex(allSpells.map(s => [s.id, s]));
export const byDoc = new Map(allSpells.map(s => [s.docId, s]));
if (spells.length !== baseline.length || byId.size !== availableSpells.length || byDoc.size!==byId.size)
  throw new Error("Incomplete spell catalog");
export function optionalSpell(id:string,resolve:(()=>SpellDefinition|undefined)|undefined,candidates:Candidates) {
  if (resolve) optional.set(id,{resolve,candidates});
  else optional.delete(id);
  byId.refresh(id,resolve?.());
}
export function liveSpells({includeRestricted=false}={}) {
  const first=optional.values().next().value;
  if (!first) return allSpells;
  const candidate=first.candidates(includeRestricted);
  for (const id of optional.keys()) byId.get(id);
  return allSpells.filter(s=>!optional.has(s.id) || candidate(s.id));
}
