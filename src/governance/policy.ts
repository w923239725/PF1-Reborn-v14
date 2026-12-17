import { z } from "zod";
import { checkGM, scope } from "../lab/authority";
import { LabError } from "../lab/settlement";
import { turnWrite } from "../lab/turn";
import { mounted, ownsEntry, sourceOf } from "./registry";
import { extensionId, plain, resourceId, sourceId, type Identity } from "./sources";

const portable=(s:string)=>!/(?:\b(?=[a-z0-9]{16}\b)(?=\w*\d)(?=\w*[a-z])[a-z0-9]{16}\b|(?:actor|item|scene|token|user|journalentry|compendium)\.|(?:token|api.?key|password|secret)\s*[:=]|\S+@\S+|[/\\]|javascript:)/i.test(s);
const source=sourceId.refine(portable);
const unique=z.array(source).max(256).refine(ids=>new Set(ids).size===ids.length);
const ban=z.strictObject({kind:z.enum(["book","pack","content"]),id:resourceId.refine(portable),
  reason:z.union([z.literal(""),plain.refine(portable)])}).refine(b=>b.kind==="content" || source.safeParse(b.id).success);
export const policySchema=z.strictObject({disabledBooks:unique,disabledPacks:unique,
  bans:z.array(ban).max(2048).refine(list=>new Set(list.map(b=>`${b.kind}:${b.id}`)).size===list.length)});
export type Policy=z.infer<typeof policySchema>;
export const emptyPolicy=():Policy=>({disabledBooks:[],disabledPacks:[],bans:[]});
export function readPolicy():Policy {
  if (typeof game==="undefined" || !game.settings?.settings?.has(`${scope}.governance`)) return emptyPolicy();
  return policySchema.parse(game.settings.get(scope,"governance"));
}
export function savePolicy(next:Policy,expected:Policy) {
  const data=policySchema.parse(next);
  return turnWrite(async()=>{
    checkGM();
    if (JSON.stringify(readPolicy())!==JSON.stringify(expected)) throw new LabError("Conflict");
    await game.settings.set(scope,"governance",data);
    if (JSON.stringify(readPolicy())!==JSON.stringify(data)) throw new LabError("Uncertain");
  });
}
export type Status=Identity & {availability:"allowed"|"book_disabled"|"banned";reason:string;missingSource?:boolean};
export function decision(policy=readPolicy(),zh=typeof game!=="undefined" && game.i18n?.lang==="cn",user?:LabUser) {
  const bans=new Map(policy.bans.map(b=>[`${b.kind}:${b.id}`,b.reason]));
  const books=new Set(policy.disabledBooks),packs=new Set(policy.disabledPacks);
  const check=(ref:Identity):Status=>{
    const info=sourceOf(ref,check,user);
    const {contentId:id,sourceBook:book,sourcePack:pack}=info;
    const missing=!!(pack && (!mounted(pack) || id && (extensionId(id) || ref.sourcePack) && !ownsEntry(pack,id)));
    const ban=(id?bans.get(`content:${id}`):undefined)??(pack?bans.get(`pack:${pack}`):undefined)??
      (book?bans.get(`book:${book.id}`):undefined);
    const name=book && (zh?book.cn:book.en);
    const label=[name,pack && (packs.has(pack) || !name)?pack:""].filter(Boolean).join(" · ");
    const reasons:string[]=[];
    if (ban!==undefined) reasons.push((zh?"已被 GM 列入禁用清单":"Banned by the GM")+(ban?` · ${ban}`:""));
    else if (pack && packs.has(pack) || book && books.has(book.id))
      reasons.push(zh?`GM 未启用此资源（来源：《${label}》）`:`Not enabled by the GM (source: ${label})`);
    if (missing) reasons.push(`${zh?"来源模块未安装":"Source module not installed"} · ${pack}`);
    return {...info,availability:ban!==undefined?"banned":reasons.length?"book_disabled":"allowed",
      reason:reasons.join(" · "),...(missing && {missingSource:true})};
  };
  return check;
}
