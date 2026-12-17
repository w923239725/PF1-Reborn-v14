import { conditions } from "../rules/encounter";
import { technique, type Technique } from "../rules/technique";
import { allSpells as spells } from "../spells/catalog";
import { spellIndexName, supportsInnate } from "../spells/schema";
import { splitDamage, typedDice } from "./strikes";
import { energyOf, physicalOf, splitOutside } from "./text";

export const slaHeader=/^(?:spell[- ]like abilities\b|类法术能力)\s*:?\s*(.*)/i;
export const specialHeader=/^(?:special attacks\b|特殊攻击)\s*:?\s*(.*)/i;
const clLabel=/(?:\bCL\b|施法者等级)\s*:?\s*(\d+)(?:st|nd|rd|th|级)?(?=$|[\s);,])/gi;
const dcLabel=/(?:\bDC\b|难度(?:等级)?|豁免难度(?:等级)?)\s*:?\s*(\d+)(?![\d.])/i;
const frequency=/^(at[- ]will|随意(?:施展|使用)?|无限次|constant|常驻|每[日天周月年时]\s*\d+\s*次|\d+\s*次?\s*\/\s*(?:day\b|week\b|month\b|year\b|hour\b|[日天周月年时]))\s*[-—:]+\s*(.+)$/i;
const spellKey=(s:string)=>s.normalize("NFKC").trim().toLowerCase().replace(/\s+/g," ");
const byName=new Map<string,Set<typeof spells[number]>>();
for (const spell of spells) for (const alias of [spell.id,spell.name,spell.cn,spellIndexName(spell)]) {
  const key=spellKey(alias);
  if (!byName.has(key)) byName.set(key,new Set());
  byName.get(key)!.add(spell);
}
// A comma can belong to an indexed spell name. Never join across semicolons
// or list marks, and leave the trailing CL/DC notes attached to the full name.
export function spellEntries(text:string) {
  const groups=splitOutside(text,/[、;]/);
  if (!groups.length) return [text];
  return groups.flatMap(group=>{
    const pieces=splitOutside(group,/[,，]/),result:string[]=[];
    for (let i=0;i<pieces.length;i++) {
      let entry=pieces[i];
      if (i+1<pieces.length && !entry.includes("(")) {
        const pair=`${entry}, ${pieces[i+1]}`;
        // Match just the title. Unsupported qualifiers stay on the whole entry
        // for review rather than turning a variant into its base spell.
        const name=pair.split("(",1)[0].trim().replace(/[*†.。]+$/,"");
        if (byName.has(spellKey(name))) {
          entry=pair;
          i++;
        }
      }
      result.push(entry.replace(/[*†.。]+$/,"").trim());
    }
    return result;
  });
}
export type AbilityEntry={name:string;source:string;value:Technique|null;slaId?:string};

function clOf(text:string) {
  const cls=[...text.matchAll(clLabel)];
  const cl=cls.length===1?+cls[0][1]:0;
  return cl>=1 && cl<=20?cl:undefined;
}

export function slaEntries(text:string,header:string):AbilityEntry[]|null {
  const tier=text.match(frequency);
  if (!tier) return null;
  const headerCl=clOf(header);
  const digits=tier[1].match(/\d+/)?.[0];
  const uses=digits?(/day|日|天/i.test(tier[1]) && +digits>0?+digits:undefined):/^(?:constant|常驻)$/i.test(tier[1])?undefined:0;
  return spellEntries(tier[2]).map(source=>{
    const spellText=source.match(/^(.*?)\s*\(([^()]*)\)$/);
    const name=spellText?.[1]??source;
    const notes=spellText?splitOutside(spellText[2],/[,、;]/):[];
    const dcs=notes.filter(note=>note.match(dcLabel)?.[0]===note);
    const localCls=notes.filter(note=>note.match(clLabel)?.[0]===note);
    const cl=localCls.length===1?clOf(localCls[0]):headerCl;
    const dc=dcs[0]?.match(dcLabel);
    const defs=byName.get(spellKey(name));
    const spell=defs?.size===1?[...defs][0]:undefined;
    const rule=spell?.rule;
    const entry={name,source:`${tier[1]} — ${source}`,slaId:spell?.id};
    if (!spell || !rule || !cl || uses===undefined || !supportsInnate(rule) ||
        (rule.kind==="auto" && (rule.touch || rule.check==="partial" || spell.id==="instant-enemy")) ||
        localCls.length>1 || notes.length!==dcs.length+localCls.length ||
        (rule.save ? dcs.length!==1 || !dc || +dc[1]<1 : dcs.length!==0))
      return {...entry,value:null};
    const value=technique.safeParse({template:"sla",spell:spell.id,cl,uses,save:rule.save??"none",
      ...(dc && {dc:+dc[1]}),sr:!!rule.sr,action:rule.action??"standard",
      check:rule.kind==="auto" && rule.check==="half"?"half":"negate"});
    return {...entry,value:value.success?value.data:null};
  });
}

export function uniqueSla(entries:AbilityEntry[]) {
  const counts=new Map<string,number>();
  for (const {slaId:k} of entries) if (k) counts.set(k,(counts.get(k)??0)+1);
  return entries.map(e=>e.slaId && counts.get(e.slaId)!>1?{...e,value:null}:e);
}

const saves={
  fort:"Fort(?:itude)?|强韧",ref:"Ref(?:lex)?|反射",will:"Will|意志"
} as const;
const results={half:"(?:for )?half(?: damage)?|减半|伤害减半",negate:"negates?|无效|抵消"} as const;
function savingThrow(text:string) {
  for (const [save,s] of Object.entries(saves)) for (const [check,c] of Object.entries(results)) {
    const dc="(?:DC|难度(?:等级)?|豁免难度)\\s*:?\\s*(\\d+)";
    const m=text.match(new RegExp(`^(?:(?:${s})(?:\\s*豁免)?\\s*${dc}|${dc}\\s*(?:${s})(?:\\s*豁免)?)\\s*(?:成功\\s*)?(?:${c})$`,"i"));
    if (m) return {save,check,dc:Number(m[1]??m[2])};
  }
}

export function specialEntries(text:string):AbilityEntry[] {
  const pieces=splitOutside(text,/[,、;]/);
  return (pieces.length?pieces:[text]).map(source=>{
    const detail=source.match(/^([^()]+?)\s*\((.+)\)$/);
    const name=(detail?.[1]??source.split(dcLabel)[0]).trim();
    const template=/\bbreath\b|吐息|喷吐/i.test(name)?"breath":/\bgaze\b|凝视/i.test(name)?"gaze":"special";
    const clauses=detail?splitOutside(detail[2],/[,、;]/):[];
    const dcs=[...source.matchAll(new RegExp(dcLabel.source,"gi"))];
    const dc=dcs.length===1?+dcs[0][1]:0;
    const validName=name.length>0 && name.length<=100 && !/[<>\[\]@]/.test(name);
    const manual=()=>({name,source,value:dc>=1 && dc<=100 && validName && source.length<=500
      ? technique.parse({template,dc,manual:source}) : null});
    if (dc<1 || dc>100 || !validName || !clauses.length) return manual();
    const save=savingThrow(clauses[1]??"");
    const use=/^(?:per day\s+|每日\s*)(\d+)\s*次?$|^(\d+)\s*次?\s*\/\s*(?:day|日|天)$/i.exec(clauses[2]??"");
    const uses=use?Number(use[1]??use[2]):0;
    const atWill=/^(?:at[- ]will|随意(?:施展|使用)?|不限次数)$/i.test(clauses[2]??"");
    if (!save || save.dc!==dc || clauses.length!==3 || !(uses || atWill)) return manual();
    const damage=splitDamage(clauses[0]);
    const parts=damage.map(chunk=>{
      const rolled=typedDice(chunk);
      if (!rolled) return;
      const label=rolled.rest;
      const type=energyOf(label)??(physicalOf(label) || /^(?:physical|物理)$/.test(label)?"physical":
        /^(?:force|力场)$/.test(label)?"force":/^(?:untyped|无类型)$/.test(label)?"untyped":undefined);
      if (type) return {type,count:rolled.count,faces:rolled.faces,flat:rolled.flat};
    });
    const gaze=/\bactive gaze\b|主动凝视/i.test(name) && save.check==="negate" &&
      clauses[0].match(/^([a-z]+)\s+(?:for\s+)?(\d+)\s+rounds?$/i);
    const fail=gaze && conditions.some(k=>k===gaze[1].toLowerCase())?
      {condition:gaze[1].toLowerCase(),rounds:+gaze[2]}:undefined;
    if (!fail && (template!=="breath" || !parts.length || parts.some(p=>!p))) return manual();
    const value=technique.safeParse({template,...save,uses,...(fail?{fail}:{parts})});
    return value.success?{name,source,value:value.data}:manual();
  });
}
