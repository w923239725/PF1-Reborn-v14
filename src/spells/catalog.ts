import { pilot } from "./pilot";
import { automatic } from "./automatic";
import { assisted } from "./assisted";
import { reference } from "./reference";
import { availableSpells, baseline, checkedDefinition, definitions, supplements } from "./schema";
import { sizeSpells } from "./size";

export const spells = [pilot, automatic, assisted, reference].flatMap(batch => definitions(batch));
export const allSpells=[...spells,...sizeSpells.map(checkedDefinition),...supplements.map(checkedDefinition)];
export const byId = new Map(allSpells.map(s => [s.id, s]));
export const byDoc = new Map(allSpells.map(s => [s.docId, s]));
if (spells.length !== baseline.length || byId.size !== availableSpells.length || byDoc.size!==byId.size)
  throw new Error("Incomplete spell catalog");
