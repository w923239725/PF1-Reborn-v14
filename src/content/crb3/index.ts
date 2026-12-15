import { z } from "zod";
import type { Book, SpellDefinition } from "../../spells/schema";
import { templates } from "./templates";
import ac from "./a-c.json";
import df from "./d-f.json";
import gl from "./g-l.json";
import mp from "./m-p.json";
import qs from "./q-s.json";
import sz from "./s-z.json";

const common={
  en:z.string().trim().min(1).max(1200),zh:z.string().trim().min(1).max(1200),
  action:z.enum(["standard","full","manual","immediate","swift"]),
  duration:z.union([z.int().min(0).max(999999),z.enum(["round/level","minute/level","10min/level",
    "hour/level","day/level","manual","concentration"])])
};
const scaled=z.strictObject({per:z.union([z.literal(1),z.literal(2)]),cap:z.int().min(1).max(40),
  min:z.literal(1).optional()});
const aidRoll=z.union([
  z.string().regex(/^(?:[1-9]|[1-9]\d)d(?:2|3|4|6|8|10|12|20|100)(?: \+ (?:@cl|\d{1,3})){0,2}$/),
  z.strictObject({count:z.union([z.int().min(1).max(25),scaled]),faces:z.union([z.literal(4),z.literal(6),z.literal(8),z.literal(10)]),
    bonus:scaled.optional()})
]);
const recipe=z.discriminatedUnion("kind",[
  z.strictObject({...common,kind:z.literal("auto")}),
  z.strictObject({...common,kind:z.literal("assist"),aid:z.enum(["save","check","region","condition","roll","choice"]),
    save:z.enum(["fort","ref","will"]).optional(),sr:z.literal(true).optional(),radius:z.int().min(1).max(10000).optional(),
    roll:aidRoll.optional()}),
  z.strictObject({...common,kind:z.literal("record")}),
  z.strictObject({...common,kind:z.literal("manual")})
]);
const roman=["","I","II","III","IV","V","VI","VII","VIII","IX"];
export const fragments=[...ac,...df,...gl,...mp,...qs,...sz];
export function parseCoreSpells(books:readonly Book[],input:unknown=fragments):SpellDefinition[] {
  const row=z.strictObject({
    id:z.string().regex(/^[a-z][a-z0-9-]*$/),docId:z.string().regex(/^[a-f0-9]{16}$/),
    name:z.string().trim().min(1),cn:z.string().trim().min(1),source:z.string(),
    bindings:z.array(z.strictObject({book:z.enum(books),level:z.int().min(0).max(9)})).min(1).max(7),
    tier:z.enum(["L1","L2","L3","L4"]),rule:recipe
  });
  const ids=new Set<string>(),docs=new Set<string>();
  return z.array(row).parse(input).map(({name,rule,...s})=>{
    if (ids.has(s.id) || docs.has(s.docId) || new Set(s.bindings.map(b=>b.book)).size!==s.bindings.length ||
        s.source!==`https://aonprd.com/SpellDisplay.aspx?ItemName=${encodeURIComponent(name).replaceAll("'","%27")}`)
      throw Error(`Invalid core spell: ${s.id}`);
    ids.add(s.id);docs.add(s.docId);
    const auto=templates.get(s.id);
    if (s.tier!==({auto:"L1",assist:"L2",record:"L3",manual:"L4"})[rule.kind] ||
        !!auto!==(rule.kind==="auto") || (auto && (rule.duration!==auto.duration || rule.action!=="standard")) ||
        (rule.kind==="assist" && ((rule.aid==="roll" && !rule.roll) || (rule.aid==="save" && !rule.save))))
      throw Error(`Invalid core recipe: ${s.id}`);
    const title=name.startsWith("Summon ")?name.replace(/ ([1-9])$/,(_,n)=>` ${roman[Number(n)]}`):name;
    const base={...s,name:title,legacyName:name,legacyId:""};
    if (rule.kind!=="auto") return {...base,rule};
    if (!auto) throw Error(`Unapproved automatic spell: ${s.id}`);
    return {...base,rule:{...rule,...auto}};
  });
}
