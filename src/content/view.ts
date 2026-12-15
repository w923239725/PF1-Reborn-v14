import { branchId, catalogByBranch, catalogById, oldSkillName, publicName, type Entry } from "./catalog";
import { localizeEntry } from "./locale";
import { classPools, specialties } from "./character";
import type { Derived } from "../character/rules";

export const readableItem=(item:foundry.documents.Item)=>item.visible && item.testUserPermission(game.user,"OBSERVER");

export function visibleRanks(actor:foundry.documents.Actor,d:Derived) {
  const ids=new Set([...actor.items].filter(i=>i.type==="skill" && readableItem(i)).map(i=>i.id));
  const visible=new Set(specialties(actor).filter(row=>ids.has(row.itemId)).map(row=>row.id));
  return d.ranks.filter(r=>!r.id.includes(":") || visible.has(r.id));
}

export function visiblePools(actor:foundry.documents.Actor,d:Derived) {
  const ids=new Set([...actor.items].filter(i=>i.type==="class" && readableItem(i)).map(i=>i.id));
  const classes=new Map(classPools(actor,d).map(p=>[p.key,p]));
  return Object.entries(actor.system.extensions.pools).filter(([key,value])=>{
    const source=classes.get(key);
    return source?ids.has(source.itemId) && (source.available || value.max>0 || value.spent>0):
      value.max>0 || value.spent>0;
  });
}

const oldFeatNames=new Map(Object.entries({greatFortitude:"健壮强韧",craftArms:"制造魔法武器及防具",
  scribeScroll:"抄录卷轴",brewPotion:"调制魔药",extraKi:"额外斗气"}));
const previousName=(e:Entry)=>e.type==="feat"?oldFeatNames.get(e.key):oldSkillName(e);

export function names(e:Entry) {
  const t=localizeEntry(e);
  return [...new Set([e.contentId,e.en.name,e.cn.name,previousName(e),...e.aliases,t.name,t.displayName,localizeEntry(e,"cn").name]
    .filter((s):s is string=>!!s))];
}
export function displayLabel(e:Entry,code?:string) {
  const t=localizeEntry(e,code);
  return t.displayName??t.name;
}
export function growthLabel(key:string) {
  const e=catalogById.get(key);
  return e?.type==="feat"?displayLabel(e):game.i18n.localize(`Reborn.Hero.${key}`);
}
export function skillLabel(skill:{id:string;en:string;cn:string}) {
  const entry=catalogByBranch.get(skill.id);
  return entry?displayLabel(entry):game.i18n.lang==="cn"?skill.cn:skill.en;
}
export function skillLabels(actor:foundry.documents.Actor) {
  const labels=new Map<string,string>();
  const items=new Map([...actor.items].map(i=>[i.id,i]));
  for (const row of specialties(actor)) {
    const item=items.get(row.itemId);
    if (!item || labels.has(row.id)) continue;
    if (readableItem(item)) labels.set(row.id,itemView(item).name);
    else if (!catalogByBranch.has(row.id)) labels.set(row.id,game.i18n.lang==="cn"?"未公开分支":"Private specialty");
  }
  return (skill:Parameters<typeof skillLabel>[0])=>labels.get(skill.id)??skillLabel(skill);
}
export function itemView(item:foundry.documents.Item) {
  const s=item.system;
  const e=catalogById.get(s?.contentId??"");
  const title=publicName(item.name);
  const summary=s?.summary && publicName(s.summary);
  if (!e || e.type!==item.type) return {name:title,description:summary??"",aliases:[] as string[]};
  const t=localizeEntry(e);
  const custom=title!==e.en.name && title!==e.original && title!==e.cn.name && title!==previousName(e);
  const translated=t.displayName??t.name;
  if (!custom && e.type==="skill" && s.branch && s.branch!==e.branch) {
    const mapped=catalogByBranch.get(branchId(e.key,s.branch));
    const base=mapped??catalogById.get(`skill-${e.key}`);
    const name=mapped?displayLabel(mapped):`${translated.split(/[（(]/)[0].trim()} (${s.branch})`;
    return {name,description:base?localizeEntry(base).description:"",aliases:[name,s.branch]};
  }
  const modified=e.type==="gear" && (s.price!==e.price || s.weight!==e.weight ||
    e.armor && (s.defense!==e.defense || s.dexCap!==e.dexCap || s.penalty!==e.penalty));
  const prefix=modified?(game.i18n.lang==="cn"?"原型说明：":"Base item: "):"";
  return {name:custom?title:translated,
    description:summary && summary!==e.en.description?summary:prefix+t.description,aliases:names(e)};
}
