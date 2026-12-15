import { pilot } from "./pilot";
import { automatic } from "./automatic";
import { assisted } from "./assisted";
import { reference } from "./reference";
import { baseline, definitions } from "./schema";
import { sizeSpells } from "./size";

export const spells = [pilot, automatic, assisted, reference].flatMap(batch => definitions(batch));
export const allSpells=[...spells,...sizeSpells];
export const byId = new Map(allSpells.map(s => [s.id, s]));
if (spells.length !== baseline.length || byId.size !== baseline.length+sizeSpells.length) throw new Error("Incomplete spell catalog");
