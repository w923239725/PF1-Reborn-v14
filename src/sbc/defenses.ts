import type { Bypass } from "../rules/loadout";
import type { EnergyType } from "../rules/mitigation";
import { energyOf, physicalOf, splitOutside, tagOf } from "./text";

type Defense={kind:"dr";amount:number;bypass:Bypass;bypassOr?:Bypass} |
  {kind:"resist";amount:number;type:EnergyType} | {kind:"immune";type:EnergyType};
type Entry={source:string;slot?:"dr";defense:Defense|null};
const label=/\b(?:DR|Damage Reduction|Immun(?:e|ities|ity)|Resist(?:ance[s]?)?)\b|伤害减免|伤害削减|减伤|免疫|(?:能量)?(?:抗性|抗力)/i;
export const energySeparator=/(?:[,、]\s*)?(?:\band\b|和|与|及)|[,、]/;
export const qualifiedEnergy=/[()]|\b(?:except|only|against|unless|vs)\b|仅|只对|除外|除非|对抗/i;

export function energyFields(source:string,kind:"resist"|"immune"|"vulnerable") {
  const shared=kind==="resist" && source.match(/^(.+?)\s*(\d+)$/);
  if (shared && +shared[2]<=10000) {
    const types=splitOutside(shared[1],energySeparator).map(energyOf);
    if (types.length>1 && types.every(d=>d!==undefined))
      return types.map(type=>({entry:source,type,amount:+shared[2]}));
  }
  const entries=splitOutside(source,energySeparator);
  return (entries.length?entries:[source]).map(entry=>{
    if (kind!=="resist") return {entry,type:energyOf(entry),amount:0};
    const m=entry.match(/^(.*?)\s*(\d+)$/)??entry.match(/^(\d+)\s*(.+)$/);
    const first=!!m && /^\d+$/.test(m[1]);
    const type=m?energyOf(m[first?2:1]):undefined;
    const amount=m?Number(m[first?1:2]):0;
    return {entry,type:amount<=10000?type:undefined,amount};
  });
}
export function defenseEntries(line:string) {
  const clauses=splitOutside(line,/;|,\s*(?=(?:DR|Damage Reduction|Immun(?:e|ities|ity)|Resist(?:ance[s]?)?|SR|Regeneration|Fast Healing)\b|伤害减免|伤害削减|减伤|免疫|能量抗性|抗性|能量抗力|抗力|法术抗力|再生|快速医疗)/);
  return clauses.flatMap<Entry>(clause=>{
    const header=clause.match(label);
    if (!header || header.index!==0) return [];
    const source=clause.replace(label,"").replace(/^\s*(?::\s*)?(?:to\b\s*|于)?\s*/i,"");
    const kind=header[0];
    if (/^(?:DR|Damage Reduction|伤害减免|伤害削减|减伤)$/i.test(kind)) {
      const m=source.match(/^(\d+)\s*\/\s*(.+)$/);
      const parts=m?.[2].split(/\s+(?:or)\s+|或者|或/i)??[];
      const keys=parts.map(s=>/^(?:[-—]+|none|无)$/i.test(s)?"none":physicalOf(s)??tagOf(s));
      const [bypass,bypassOr]=keys;
      const valid=keys.length===1 || (keys.length===2 && bypassOr && !keys.includes("none") && bypass!==bypassOr);
      return [{source:clause,slot:"dr",defense:m && valid && bypass && +m[1]<=10000
        ?{kind:"dr",amount:+m[1],bypass,...(bypassOr && {bypassOr})}:null}];
    }
    if (qualifiedEnergy.test(source))
      return [{source:clause,defense:null}];
    const immune=/^immun|免疫/i.test(kind);
    return energyFields(source,immune?"immune":"resist").map(({entry,type,amount})=>({
      source:`${kind} ${entry}`,defense:!type?null:immune?{kind:"immune",type}:{kind:"resist",type,amount}
    }));
  });
}

export function uniqueDefenses(entries:ReturnType<typeof defenseEntries>) {
  const key=(d:Defense)=>d.kind==="dr"?"dr":`${d.kind}:${d.type}`;
  const counts=new Map<string,number>();
  for (const e of entries) {
    const k=e.slot??(e.defense && key(e.defense));
    if (k) counts.set(k,(counts.get(k)??0)+1);
  }
  return entries.map(e=>e.defense && counts.get(key(e.defense))!==1?{...e,defense:null}:e);
}
