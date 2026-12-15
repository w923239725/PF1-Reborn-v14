import { branchId, catalogByBranch, catalogById, nameHash, type Entry } from "./catalog";
import { localizeEntry } from "./locale";

export function names(e:Entry) {
  const t=localizeEntry(e);
  return [...new Set([e.contentId,e.en.name,e.cn.name,...e.aliases,t.name,t.displayName,localizeEntry(e,"cn").name]
    .filter((s):s is string=>!!s))];
}
export function displayLabel(e:Entry,code?:string) {
  const t=localizeEntry(e,code);
  return t.displayName??t.name;
}
export function itemView(item:foundry.documents.Item) {
  const s=item.system;
  const e=catalogById.get(s?.contentId??"");
  if (!e || e.type!==item.type) return {name:item.name,description:s?.summary??"",aliases:[] as string[]};
  const t=localizeEntry(e);
  const custom=item.name!==e.en.name && item.name!==e.original && item.name!==e.cn.name &&
    (!e.originalHash || nameHash(item.name)!==e.originalHash);
  const translated=t.displayName??t.name;
  if (!custom && e.type==="skill" && s.branch && s.branch!==e.branch) {
    const mapped=catalogByBranch.get(branchId(e.key,s.branch));
    const base=mapped??catalogById.get(`skill-${e.key}`);
    const name=mapped?displayLabel(mapped):`${translated.split(/[（(]/)[0].trim()} (${s.branch})`;
    return {name,description:base?localizeEntry(base).description:"",aliases:[name,s.branch]};
  }
  return {name:custom?item.name:translated,
    description:s.summary && s.summary!==e.en.description?s.summary:t.description,aliases:names(e)};
}
