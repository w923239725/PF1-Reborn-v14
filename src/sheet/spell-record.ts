import { z } from "zod";
import { safeContentText } from "../content/catalog";
import { safeText } from "../item/changes";
import { baseDetails, itemDetails, validateDetails } from "../item/details";
import { scope } from "../lab/authority";
import { LabError } from "../lab/settlement";
import { text } from "../spells/display";
import type { Book, SpellDefinition } from "../spells/schema";
import { say } from "../ux/settings";
import { details } from "./spell-details";

export const recordFields=[
  ["school","学派","School"],["subSchool","子学派","Subschool"],["descriptors","描述符","Descriptors"],
  ["time","施法时间","Casting time"],["components","成分","Components"],["distance","距离","Range"],
  ["area","区域","Area"],["target","目标","Target"],["duration","持续时间","Duration"],
  ["save","豁免","Save"],["sr","法抗","SR"]
] as const;
const plain=(n:number)=>safeText(n).refine(safeContentText).trim();
const field=plain(128).optional();
export const rulingFields=[
  ["ability","施法属性","Ability"],["tradition","施法类型","Tradition"],["mode","准备模式","Preparation"],
  ["curve","成长曲线","Progression"],["dc","基础 DC","Base DC"],["restricted","领域 / 学派位","Domain / school slots"],
  ["cl","额外 CL","Extra CL"],["focus","额外专注","Extra concentration"]
] as const;
export const bookRuling=z.strictObject({ability:field,tradition:field,mode:field,curve:field,dc:field,restricted:field,
  cl:field,focus:field,points:z.boolean(),notes:plain(2000)});
export const rulingKey=(book:Book)=>`bookRuling-${book}`;
export function readRuling(actor:foundry.documents.Actor,book:Book):z.infer<typeof bookRuling> {
  const value=actor.getFlag?.(scope,rulingKey(book));
  if (typeof value==="string" && value.length<=20000) {
    try {return bookRuling.parse(JSON.parse(value));}
    catch (error) {if (!(error instanceof SyntaxError || error instanceof z.ZodError)) throw error;}
  }
  return {points:false,notes:""};
}
export const spellRecord=z.strictObject({
  name:plain(120).refine(v=>!!v && !/\p{C}/u.test(v)),summary:plain(8000),
  school:field,subSchool:field,descriptors:field,time:field,components:field,distance:field,
  area:field,target:field,duration:field,save:field,sr:field
});
type RecordData=z.infer<typeof spellRecord>;

export function recordDefaults(s?:SpellDefinition):RecordData {
  if (!s) return {name:"",summary:""};
  const base=baseDetails(s.id,"spell"),cells=details(s,say,null),display=text(s);
  const defaults:RecordData={name:display.name,summary:display.summary};
  for (const [key] of recordFields) {
    const value=base[key] || cells[key==="distance"?"range":key]?.text;
    if (value && value!==say("查阅","Check")) defaults[key]=value;
  }
  return defaults;
}

// A customization copies text, not the identity, automation or admission of its basis.
export function recordData(raw:unknown,book:Book,level:number) {
  const {name,summary,...fields}=spellRecord.parse(raw);
  const details=validateDetails({category:"spell",bindings:book,level,...fields});
  if (details.category!=="spell" || details.bindings!==book || details.level!==level ||
      details.spell || details.actions?.length || details.changes?.length) throw new LabError("Invalid");
  return {type:"spell",name,system:{contentId:"",enabled:false,summary,details}};
}

export function manualRecord(i:foundry.documents.Item) {
  if (i.type!=="spell" || i.system.contentId || i.system.details?.category!=="spell") return;
  try {return itemDetails(i);}
  catch (error) {if (!(error instanceof z.ZodError)) throw error;}
}
