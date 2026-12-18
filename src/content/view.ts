import { branchId, catalogByBranch, catalogById, normalize, oldSkillName, publicName, type Entry } from "./catalog";
import { language, localizeEntry, localeScope, own, publicLocaleText } from "./locale";
import { classPools, specialties } from "./character";
import type { Derived } from "../character/rules";
import { isGroup, parentSkill } from "../character/branches";
import { extension } from "../governance/registry";
import { appearance } from "../qol/appearance";
import { embeddedLocale, sealedLocaleItem } from "./actor-locale";

export const readableItem=(item:foundry.documents.Item)=>item.visible && item.testUserPermission(game.user,"OBSERVER");

export function bilingualName(local:string,english:string):string {
  const title=local.trim().replaceAll("（","(").replaceAll("）",")");
  const en=english.trim().replaceAll("（","(").replaceAll("）",")");
  if (!title || !en || normalize(title)===normalize(en)) return title || en;
  const suffix=/\s*\(([^()]*)\)$/.exec(title);
  if (suffix && normalize(suffix[1])===normalize(en)) return `${title.slice(0,suffix.index).trim()} (${en})`;
  return `${title} (${en})`;
}

export const searchKey=(s:string)=>normalize(s).replace(/[\s\p{P}]+/gu,"");
export function nameQuery(query:string) {
  const normalized=normalize(query),whole=searchKey(normalized);
  const mixed=/\p{Script=Han}/u.test(normalized) && /[a-z]/.test(normalized);
  const parts=mixed?normalized.match(/[\p{Script=Han}]+|[a-z]+[0-9]*|[0-9]+/gu)??[]:[];
  return (terms:readonly string[])=>!normalized || (whole?
    terms.some(s=>s.includes(whole)) || parts.length>1 && parts.every(p=>terms.some(s=>s.includes(p))):
    terms.some(s=>s.includes(normalized)));
}
export function searchNames(query:string) {
  const match=nameQuery(query);
  return (terms:readonly (string|undefined|null)[])=>match(terms.filter((s):s is string=>!!s).map(searchKey));
}

export function visibleRanks(actor:foundry.documents.Actor,d:Derived) {
  const ids=new Set([...actor.items].filter(i=>i.type==="skill" && readableItem(i)).map(i=>i.id));
  const visible=new Set(specialties(actor).filter(row=>ids.has(row.itemId)).map(row=>row.id));
  for (const step of actor.system.build?.steps??[]) for (const id of Object.keys(step.ranks)) visible.add(id);
  return d.ranks.filter(r=>!r.id.includes(":") || visible.has(r.id));
}

export function visiblePools(actor:foundry.documents.Actor,d:Derived) {
  const ids=new Set([...actor.items].filter(i=>i.type==="class" && readableItem(i)).map(i=>i.id));
  const classes=new Map(classPools(actor,d).map(p=>[p.key,p]));
  return Object.entries(actor.system.extensions.pools).filter(([key,value])=>{
    const source=classes.get(key);
    return !source || ids.has(source.itemId) && (source.available || value.max>0 || value.spent>0);
  });
}

const oldFeatNames=new Map(Object.entries({greatFortitude:"健壮强韧",craftArms:"制造魔法武器及防具",
  scribeScroll:"抄录卷轴",brewPotion:"调制魔药",extraKi:"额外斗气"}));
const previousName=(e:Entry)=>e.type==="feat"?oldFeatNames.get(e.key):oldSkillName(e);

function publicNames(e:Entry) {
  return [e.contentId,e.en.name,e.cn.name,e.originalHash?undefined:e.original,previousName(e),...e.aliases]
    .filter((s):s is string=>!!s);
}
export function names(e:Entry) {
  const t=localizeEntry(e);
  return [...new Set([...publicNames(e),t.name,...(t.displayName?[t.displayName]:[]),localizeEntry(e,"cn").name])];
}
// Foundry may construct a fresh default Setting on every get(). Only index
// static names; read overlays once per query, never cache visibility or hits.
const keys=new WeakMap<Entry,string[]>();
export function matchesName(query:string) {
  const q=normalize(query);
  if (!q) return ()=>true;
  const locales=game.settings.get(localeScope,"locales"),legacy=game.settings.get(localeScope,"translations");
  const current=own(locales,language()),chinese=own(locales,"cn");
  const match=nameQuery(q);
  return (e:Entry)=>{
    let terms=keys.get(e);
    if (!terms) {
      terms=publicNames(e).map(searchKey);
      keys.set(e,terms);
    }
    if (match(terms)) return true;
    const local=own(current,e.contentId),cn=own(chinese,e.contentId),old=own(legacy,e.docId);
    if (!local && !cn && !old) return false;
    const title=publicLocaleText(own(cn,"name"),"name")??publicLocaleText(own(old,"name"),"name");
    const overlays=[title,publicLocaleText(own(local,"name"),"name"),publicLocaleText(own(local,"displayName"),"displayName")];
    return match(terms.concat(overlays.flatMap(s=>s?[searchKey(s)]:[])));
  };
}
export function displayLabel(e:Entry,code?:string) {
  const t=localizeEntry(e,code);
  return t.displayName??t.name;
}
export function growthLabel(key:string) {
  const row=extension(key);
  if (row) {
    const pack=game.packs.get(`${row.sourcePack}.${row.pack}`);
    return pack?.visible && pack.testUserPermission(game.user,"OBSERVER")?
      (language()==="cn"?row.cn:row.en).name:(language()==="cn"?"未公开条目":"Private entry");
  }
  const e=catalogById.get(key);
  if (e?.type==="feat") return displayLabel(e);
  const title=game.i18n.localize(`Reborn.Hero.${key}`);
  return title===`Reborn.Hero.${key}` && key.includes("--")?key:title;
}
export function skillLabel(skill:{id:string;en:string;cn:string}) {
  if (isGroup(skill.id) && skill.en===parentSkill(skill.id).en)
    return game.i18n.lang==="cn"?skill.cn:skill.en;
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
  if (sealedLocaleItem(item))
    return {name:appearance(s),description:game.i18n.lang==="cn"?"未鉴定":"Unidentified",aliases:[] as string[]};
  const e=catalogById.get(s?.contentId??"");
  const title=publicName(item.name);
  const summary=s?.summary && publicName(s.summary);
  const translatedItem=item.parent && "pack" in item.parent && item.parent.pack?embeddedLocale(item):undefined;
  if (translatedItem) return {name:translatedItem.displayName??translatedItem.name??title,
    description:translatedItem.description??summary??"",aliases:[title]};
  const external=extension(s?.contentId??"");
  if (external?.type===item.type) {
    const t=language()==="cn"?external.cn:external.en;
    const custom=title!==external.en.name && title!==external.cn.name;
    return {name:custom?title:t.name,description:summary && summary!==external.en.description?summary:t.description,
      aliases:[external.contentId,external.en.name,external.cn.name]};
  }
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
