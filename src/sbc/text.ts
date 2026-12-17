import type { EnergyType } from "../rules/mitigation";

export const normalize=(s:string)=>s.normalize("NFKC").replace(/[−﹣‐‑‒–]/g,"-").replace(/\s+/g," ").trim();
export const keyOf=(s:string)=>normalize(s).toLowerCase();
export const headers:Record<string,RegExp>={
  defense:/^(?:defen[cs]e\b|防御(?:数据|属性)?(?=$|[\s:])|防御能力:?$)/i,
  offense:/^(?:offen[cs]e\b|(?:进攻|攻击(?:数据|能力|属性)?)(?=$|[\s:]))/i,
  stats:/^(?:statistics\b|(?:基础数据|属性数据|数据统计|属性|统计|基本数据)(?=$|[\s:]))/i,
  other:/^(?:ecology\b|tactics\b|special abilities\b|生态|战术|特殊能力)/i
};
export const narrative=/^(?:(?:combat |other )?gear\b|special attacks\b|base statistics\b|(?:战斗|其他)?装备|特殊攻击|基础数值|基础属性|skills\b|技能|languages\b|语言)/i;
export const attackLine=/^(?:melee\b|ranged\b|近战(?:攻击)?|远程(?:攻击)?)/i;

export function splitOutside(text:string,separator:RegExp) {
  const parts:string[]=[];
  let start=0,depth=0;
  for (const match of text.matchAll(new RegExp(`[()]|${separator.source}`,"gi"))) {
    if (match[0]==="(") depth++;
    else if (match[0]===")") { if (--depth<0) return []; }
    else if (!depth) {
      parts.push(text.slice(start,match.index).trim());
      start=match.index!+match[0].length;
    }
  }
  return depth?[]:[...parts,text.slice(start).trim()];
}

const aliases={
  acid:"acid|强酸|酸蚀|酸",cold:"cold|寒冷|寒冰|冰冷",electricity:"electricity|electric|电击|闪电|雷电|电",
  fire:"fire|火焰|火",sonic:"sonic|sound|音波|声波"
} satisfies Record<EnergyType,string>;
const types={
  bludgeoning:"bludgeoning|钝击|钝器",piercing:"piercing|穿刺",slashing:"slashing|挥砍|斩击|劈砍"
} as const;
const tags={
  magic:"magic|魔法",silver:"silver|alchemical silver|银|银质|炼银|镀银",coldIron:"cold[- ]?iron|寒铁|冷铁",
  adamantine:"adamantine|精金",good:"good|善良|善",evil:"evil|邪恶|恶",
  lawful:"lawful|守序|秩序",chaotic:"chaotic|混乱"
} as const;
const exact=<T extends string>(terms:Record<T,string>,name:string)=>
  (Object.keys(terms) as T[]).find(k=>new RegExp(`^(?:${terms[k]})$`,"i").test(name.trim()));
export const energyOf=(name:string)=>exact(aliases,name.replace(/(?:\s+damage|伤害)$/i,""));
export const physicalOf=(name:string)=>exact(types,name);
export const tagOf=(name:string)=>exact(tags,name);
