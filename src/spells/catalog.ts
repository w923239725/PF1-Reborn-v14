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
const optional=new Map<string,()=>SpellDefinition|undefined>();
const coreSize=allSpells.length;
class SpellIndex extends Map<string,SpellDefinition> {
  override get(id:string) {
    const resolve=optional.get(id);
    if (!resolve) return super.get(id);
    const current=resolve();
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
export function optionalSpell(id:string,resolve?:()=>SpellDefinition|undefined) {
  if (resolve) optional.set(id,resolve);
  else optional.delete(id);
  byId.refresh(id,resolve?.());
}
export function liveSpells() {
  for (const id of optional.keys()) byId.get(id);
  return allSpells;
}
