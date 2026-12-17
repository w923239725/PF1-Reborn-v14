import type { CoreImport } from "../core/types";
import { activeAffliction, afflictionLabel } from "./afflictions";
import { energyFields, qualifiedEnergy } from "./defenses";
import { attackLine, headers, keyOf, narrative, normalize, physicalOf, splitOutside, tagOf } from "./text";

type ArrayDefense=NonNullable<CoreImport["defenseArray"]>;
type Energy=ArrayDefense["energy"][number];
type Reduction=ArrayDefense["dr"][number];
type Levels=NonNullable<CoreImport["negativeLevels"]>;
const drLabel=String.raw`(?:DR\b|Damage Reduction\b|伤害减免|伤害削减|减伤)`;
const resistLabel=String.raw`(?:Resist(?:ances?)?\b|(?:能量)?(?:抗性|抗力))`;
const immuneLabel=String.raw`(?:Immun(?:e|ities|ity)\b|免疫)`;
const vulnerableLabel=String.raw`(?:Vulnerab(?:le|ility|ilities)\b|Weakness(?:es)?\b|(?:能量)?(?:易伤|弱点|脆弱))`;
const srLabel=String.raw`(?:SR\b|Spell Resistance\b|法术抗力|法术抗性)`;
const levelLabel=String.raw`(?:negative levels?\b|负向等级|负等级)`;
const duration=String.raw`(?:temporary\b|permanent\b|临时|永久)`;
const levelsStart=String.raw`(?:${levelLabel}|(?:\d+\s*(?:级\s*)?)?${duration}\s*${levelLabel})`;
const otherDefenses=String.raw`(?:Regeneration\b|Fast Healing\b|Defensive Abilities\b|再生|快速医疗|防御能力)`;
const labels=[drLabel,resistLabel,immuneLabel,vulnerableLabel,srLabel,afflictionLabel,levelsStart,otherDefenses].join("|");
const clauseBreak=new RegExp(String.raw`;|[,、]\s*(?=(?:${labels}))`,"i");
const starts=(pattern:string)=>new RegExp(`^${pattern}\\s*(?::\\s*)?`,"i");
const drHead=starts(drLabel),srHead=starts(srLabel),afflictionHead=starts(afflictionLabel);
const levelsHead=starts(levelsStart);
const energyHead=([["resist",resistLabel],["immune",immuneLabel],["vulnerable",vulnerableLabel]] as const)
  .map(([kind,pattern])=>({kind,head:starts(pattern)}));
const hasLabel=new RegExp(`(?:^|[;,、]\\s*)(?:${labels})`,"i");
const attackContinuation=/^(?:(?:or|and)\b|或者|或|以及|及|与|和).*?[+-]\s*\d+\s*(?:\/[+-]?\s*\d+\s*)?\(/i;
const qualifier=/^(?:only\b|against\b|unless\b|except\b|vs\b|仅|只对|对抗|除外|除非)/i;
const nonEnergyImmunity=/^(?:poison|disease|paralysis|sleep(?: effects)?|death effects|mind-affecting effects|fear|critical hits|precision damage|ability damage|ability drain|energy drain|毒素?|疾病|麻痹|睡眠|死亡效果|影响心灵效果|恐惧|重击|精确伤害|属性伤害|属性吸取|能量吸取)$/i;
const untypedAffliction=/^(?:afflictions?\b|(?:poison|disease)\b|折磨|毒素|疾病)/i;
const levelKinds=(s:string):keyof Levels=>/^(?:permanent|永久)$/i.test(s)?"permanent":"temp";
const explicitLevel=new RegExp(String.raw`^(?:(${duration})\s*${levelLabel}\s*:?\s*(\d+)\s*级?|(\d+)\s*级?\s*(${duration})\s*${levelLabel})$`,"i");
const shortLevel=new RegExp(String.raw`^(?:(${duration})\s*:?\s*(\d+)\s*级?|(\d+)\s*级?\s*(${duration}))$`,"i");
const levelSeparator=/(?:[,、]\s*)?(?:\band\b|和|与|及)|[,、]/;

function negativeLevels(clause:string):[keyof Levels,number][] {
  const direct=clause.match(explicitLevel);
  if (direct) return [[levelKinds(direct[1]??direct[4]),Number(direct[2]??direct[3])]];
  const head=clause.match(starts(levelLabel));
  if (!head) return [];
  const result:[keyof Levels,number][]=[];
  for (const part of splitOutside(clause.slice(head[0].length),levelSeparator)) {
    const m=part.match(shortLevel);
    if (!m) return [];
    result.push([levelKinds(m[1]??m[4]),Number(m[2]??m[3])]);
  }
  return result;
}

function reduction(source:string):Reduction|undefined {
  const m=source.match(/^(\d+)\s*\/\s*(.+)$/);
  if (!m || +m[1]>10000) return;
  const amount=+m[1],bypass=m[2];
  if (/^(?:[-—]+|none|无)$/i.test(bypass)) return {amount,requires:[],match:"all"};
  const conjunction=/\band\b|以及|和|与|及|且/i,disjunction=/\bor\b|或者|或/i;
  const all=conjunction.test(bypass),any=disjunction.test(bypass);
  if (all && any) return;
  const requires=bypass.split(all?conjunction:disjunction).map(part=>physicalOf(part)??tagOf(part));
  if (requires.some(k=>!k) || new Set(requires).size!==requires.length) return;
  return {amount,requires:requires as Reduction["requires"],match:any?"any":"all"};
}

function drList(source:string):Reduction[]|undefined {
  const rows=source.split(/[,、;]/).map(part=>reduction(part.trim()));
  if (rows.length>16 || !rows.every(r=>r!==undefined)) return;
  if (new Set(rows.map(r=>`${r.requires.length>1?r.match:""}:${[...r.requires].sort()}`)).size!==rows.length) return;
  return rows;
}

type Found<T>={line:number;value:T|undefined};
const manual={
  syntax:"格式或括号不完整；请手裁 / Unclear formatting or parentheses; manual review.",
  dr:"DR 不完整、条件混合或重复；不导入 DR / Unclear or repeated DR; no DR imported.",
  sr:"法术抗力不明确或重复；不导入 / Unclear or repeated spell resistance; not imported.",
  energy:"存在不受支持、限定或重复的免疫、抗力或易伤；未导入该项 / Unsupported, qualified or repeated energy defense omitted.",
  levels:"负向等级需明确临时或永久及唯一数量；请手裁 / Specify unambiguous temporary or permanent negative levels.",
  affliction:"需明确当前已患的毒病、潜伏期、频率、豁免和固定伤害及治愈次数；请手裁 / Require active poison or disease, onset, frequency, save, fixed damage and cure."
} as const;

/**
 * Parses only declarative stat-block facts. Output notes carry line numbers, not excerpts.
 * Multiple DR rows belong to one explicitly labelled list; repeated DR headers may describe variants.
 */
export function parseCoreText(text:string):{core:CoreImport;notes:string[]} {
  const core:CoreImport={}, notes=new Set<string>();
  if (text.length>32000) return {core,notes:[manual.syntax]};
  const lines=text.split(/\r\n?|\n/);
  if (lines.filter(l=>l.trim()).length>300 || lines.some(l=>normalize(l).length>1500))
    return {core,notes:[manual.syntax]};
  const note=(i:number,key:keyof typeof manual)=>notes.add(`${i}: ${manual[key]}`);
  const dr:Found<Reduction[]>[]=[],sr:Found<number>[]=[];
  const energy=new Map<Energy["type"],Partial<Record<"resist"|"immune"|"vulnerable",Found<number>[]>>>();
  const levels:{temp:Found<number>[];permanent:Found<number>[]}={temp:[],permanent:[]};
  const afflictions=new Map<string,Found<NonNullable<CoreImport["afflictions"]>[number]>[]>();
  let section="header";
  for (const [i,raw] of lines.entries()) {
    let line=normalize(raw);
    const n=i+1;
    const header=Object.entries(headers).find(([,re])=>re.test(line));
    if (header) {section=header[0];line=line.replace(header[1],"").replace(/^\s*:?\s*/,"");}
    if (!line || section==="offense" || section==="other" || narrative.test(line) ||
        attackLine.test(line) || attackContinuation.test(line)) continue;
    const chunks=splitOutside(line,clauseBreak);
    if (!chunks.length) {
      if (hasLabel.test(line)) {
        note(n,"syntax");
        const parts=line.split(clauseBreak);
        if (parts.some(p=>drHead.test(p.trim()))) dr.push({line:n,value:undefined});
        if (parts.some(p=>srHead.test(p.trim()))) sr.push({line:n,value:undefined});
      }
      continue;
    }
    for (let j=0;j<chunks.length;j++) {
      let clause=chunks[j].replace(/[.。]$/,"");
      while (qualifier.test(chunks[j+1]??"")) clause+=`; ${chunks[++j]}`;
      if (afflictionHead.test(clause)) {
        const value=activeAffliction(clause);
        if (!value) {note(n,"affliction");continue;}
        const id=`${value.kind}:${keyOf(value.name)}`;
        const found=afflictions.get(id)??[];
        found.push({line:n,value});afflictions.set(id,found);
      } else if (untypedAffliction.test(clause)) {
        note(n,"affliction");
      } else if (levelsHead.test(clause)) {
        const found=negativeLevels(clause);
        if (!found.length) {note(n,"levels");continue;}
        for (const [kind,value] of found) levels[kind].push({line:n,value:value<=999?value:undefined});
      } else if (section==="defense" || section==="header") {
        if (drHead.test(clause)) {
          let list=clause.replace(drHead,"");
          while (/^\d+\s*\//.test(chunks[j+1]??"")) list+=`;${chunks[++j]}`;
          dr.push({line:n,value:drList(list)});
        } else if (srHead.test(clause)) {
          const value=clause.replace(srHead,"").match(/^\+?(\d+)$/);
          sr.push({line:n,value:value && +value[1]<=100?+value[1]:undefined});
        } else {
          const match=energyHead.find(({head})=>head.test(clause));
          if (!match) continue;
          const {kind,head}=match;
          let body=clause.replace(head,"").replace(/^(?:to\b\s*|于)/i,"").trim();
          if (kind==="vulnerable") {
            const prefix=/^(?:vulnerab(?:le|ility|ilities)\s+to\b|易伤(?:于)?)\s*/i;
            const suffix=/\s+(?:vulnerability|vulnerable)$|易伤$/i;
            if (/^(?:weakness|(?:能量)?弱点)/i.test(clause) && !prefix.test(body) && !suffix.test(body)) {
              note(n,"energy");continue;
            }
            body=body.replace(prefix,"").replace(suffix,"");
          }
          if (qualifiedEnergy.test(body)) {note(n,"energy");continue;}
          const entries=energyFields(body,kind);
          const unsupported=entries.filter(e=>!e.type);
          if (unsupported.length) note(n,"energy");
          if (unsupported.some(e=>kind!=="immune" || !nonEnergyImmunity.test(e.entry))) continue;
          for (const {type,amount} of entries) if (type) {
            const row=energy.get(type)??{};
            (row[kind]??=[]).push({line:n,value:amount});energy.set(type,row);
          }
        }
      }
    }
  }
  function unique<T>(items:Found<T>[],key:keyof typeof manual):T|undefined {
    if (items.length===1 && items[0].value!==undefined) return items[0].value;
    for (const found of items) note(found.line,key);
  }
  const reductions=unique(dr,"dr")??[];
  const energyRows:Energy[]=[];
  for (const [type,row] of energy) {
    const resist=unique(row.resist??[],"energy"),immune=unique(row.immune??[],"energy")!==undefined;
    const vulnerable=unique(row.vulnerable??[],"energy")!==undefined;
    if (resist!==undefined || immune || vulnerable) energyRows.push({type,resistance:resist??0,immune,vulnerable});
  }
  if (reductions.length || energyRows.length) core.defenseArray={dr:reductions,energy:energyRows,conceal:0,trueSight:false,seeInvisible:false};
  const resistance=unique(sr,"sr");
  if (resistance!==undefined) core.sr=resistance;
  const temp=unique(levels.temp,"levels"),permanent=unique(levels.permanent,"levels");
  if (temp!==undefined || permanent!==undefined) core.negativeLevels={temp:temp??0,permanent:permanent??0};
  const active=[...afflictions.values()].flatMap(rows=>unique(rows,"affliction")??[]);
  if (active.length>32) {
    for (const rows of afflictions.values()) for (const found of rows) note(found.line,"affliction");
  } else if (active.length) core.afflictions=active;
  return {core,notes:[...notes]};
}
