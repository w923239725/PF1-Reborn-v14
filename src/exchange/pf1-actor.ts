import { z } from "zod";
import { skills } from "../character/skills";
import { dict, int, object, string, type Raw } from "./offline/primitives";

const aliases=new Map(Object.entries({
  acr:"acrobatics",apr:"appraise",art:"artistry",blf:"bluff",clm:"climb",crf:"craft",dip:"diplomacy",
  dev:"disableDevice",dis:"disguise",esc:"escapeArtist",fly:"fly",han:"handleAnimal",hea:"heal",int:"intimidate",
  kar:"knowledgeArcana",kdu:"knowledgeDungeoneering",ken:"knowledgeEngineering",kge:"knowledgeGeography",
  khi:"knowledgeHistory",klo:"knowledgeLocal",kna:"knowledgeNature",kno:"knowledgeNobility",kpl:"knowledgePlanes",
  kre:"knowledgeReligion",lin:"linguistics",lor:"lore",per:"perception",prf:"perform",pro:"profession",rid:"ride",
  sen:"senseMotive",slt:"sleightOfHand",spl:"spellcraft",ste:"stealth",sur:"survival",swm:"swim",umd:"useMagicDevice"
}));
const names=new Map(skills.map(s=>[s.id,s]));
const ability=z.enum(["str","dex","con","int","wis","cha"]);
const label=z.string().trim().min(1).max(128).regex(/^[^<>\p{C}]+$/u);
const key=z.string().regex(/^[A-Za-z0-9_-]{1,80}$/).refine(k=>!(k in Object.prototype));
export const manualSkillSchema=z.strictObject({
  id:z.string().regex(/^[A-Za-z0-9_-]{1,80}(?::[A-Za-z0-9_-]{1,80})?$/).refine(k=>!(k in Object.prototype)),
  key,name:label.optional(),branch:label.optional(),ability,
  rank:z.int().min(0).max(100).nullable(),cs:z.boolean().nullable(),total:z.int().min(-10000).max(10000).nullable()
}).refine(s=>s.id.split(":")[0]===s.key && s.id.includes(":")===Boolean(s.branch));
export const manualSkillsSchema=z.array(manualSkillSchema).max(512).refine(rows=>new Set(rows.map(s=>s.id)).size===rows.length);
export type ManualSkill=z.infer<typeof manualSkillSchema>;

function readSkills(raw:Raw,notes:string[]) {
  const rows=new Map<string,ManualSkill>();
  function add(code:string,main:Raw,child?:string,source=main) {
    const base=aliases.get(code)??code,known=names.get(base);
    const id=child?`${base}:${child}`:base;
    const name=string(source.name??source.label);
    const value=manualSkillSchema.safeParse({id,key:base,
      ability:source.ability??main.ability??known?.ability??(base==="artistry" || base==="lore"?"int":undefined),
      ...(child?{branch:name||child}:name?{name}:{}),
      rank:int(source.rank??source.ranks,0,100),cs:typeof source.cs==="boolean"?source.cs:
        typeof main.cs==="boolean"?main.cs:null,total:int(source.mod??source.total,-10000,10000)});
    if (!value.success || rows.has(id) || rows.size>=512) {
      if (!notes.includes("部分旧技能标识、属性或数量异常，需手工核对")) notes.push("部分旧技能标识、属性或数量异常，需手工核对");
      return;
    }
    rows.set(id,value.data);
  }
  for (const [code,v] of Object.entries(raw)) {
    if (!object(v)) continue;
    add(code,v);
    for (const [id,sub] of Object.entries(dict(v.subSkills??v.subskills))) if (object(sub)) add(code,v,id,sub);
  }
  const result=[...rows.values()];
  if (result.some(r=>r.total===null || r.rank===null || r.cs===null)) notes.push("部分技能未提供总值、级数或本职标记；留空待核对。");
  return result;
}

export function actorExtras(s:Raw,notes:string[]) {
  const hd=dict(s.attributes).hd??s.hd;
  const rows=readSkills(dict(s.skills),notes);
  const scores=dict(s.abilities);
  const base=(key:string)=>int(dict(scores[key]).value??scores[key]);
  const split=ability.options.some(k=>dict(scores[k]).total!=null && base(k)!==null && base(k)!==dict(scores[k]).total);
  return {...(hd!=null && {hd:int(object(hd)?hd.total??hd.value:hd,1,100)}),...(rows.length && {skills:rows}),
    ...(split && {baseAttributes:{str:base("str"),dex:base("dex"),con:base("con"),int:base("int"),wis:base("wis"),cha:base("cha")}})};
}

export function readNonlethal(s:Raw) {
  const att=dict(s.attributes);
  for (const value of [dict(att.hp).nonlethal,dict(s.hp).nonlethal,att.nonlethal,s.nonlethal,
    s["attributes.hp.nonlethal"],s["hp.nonlethal"]]) {
    const n=int(object(value)?value.value??value.total:value,0,1000000);
    if (n!==null) return n;
  }
  return null;
}
type Overrides=NonNullable<NonNullable<import("./contract").Data["token"]>["overrides"]>;
export function actorOverrides(s:Raw):Overrides {
  const att=dict(s.attributes),scores=dict(s.abilities);
  const keys:Overrides=[];
  if (readNonlethal(s)!==null) keys.push("nonlethal");
  for (const k of ["cmb","bab","hd"] as const) if (Object.hasOwn(att,k) || Object.hasOwn(s,k)) keys.push(k);
  for (const k of ability.options) if (Object.hasOwn(scores,k)) keys.push(k);
  if (Object.hasOwn(s,"skills")) keys.push("skills");
  return keys;
}
