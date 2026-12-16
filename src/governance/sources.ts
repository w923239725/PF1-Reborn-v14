import { z } from "zod";
import frozen from "../spells/frozen.json";
import { sizeSpells } from "../spells/size";

export const corePack="pf1-reborn-core";
export const resourceId=z.string().regex(/^[A-Za-z][A-Za-z0-9_-]{0,95}$/).refine(k=>!(k in Object.prototype));
export const sourceId=z.string().regex(/^[a-z][a-z0-9-]{0,63}$/).refine(k=>!(k in Object.prototype));
export const plain=z.string().trim().min(1).max(160).regex(/^[^<>\p{C}]+$/u).refine(s=>!/\[\[|@[\w-]+\[|https?:\/\//i.test(s));
export const bookSchema=z.strictObject({id:sourceId,en:plain,cn:plain});
export const sourceFields={contentId:resourceId.optional(),sourceBook:bookSchema.optional(),
  sourcePack:sourceId.optional(),sourcePage:plain.optional()};
export type SourceBook=z.infer<typeof bookSchema>;
export type Source={sourceBook:SourceBook;sourcePack:string;sourcePage?:string};
export type Identity=Partial<Source> & {contentId?:string};
const book=(id:string,en:string,cn:string)=>Object.freeze({id,en,cn});
export const books=[
  book("crb","Core Rulebook","核心规则书"),book("apg","Advanced Player’s Guide","进阶玩家指南"),
  book("uc","Ultimate Combat","终极战斗"),book("um","Ultimate Magic","终极魔法"),
  book("acg","Advanced Class Guide","进阶职业指南"),book("cop","Champions of Purity","纯洁斗士"),
  book("ucam","Ultimate Campaign","终极战役"),
  book("pc-eod","Player Companion · EoD","玩家伴侣 · EoD"),
  book("dep","Dragon Empires Primer","龙之帝国入门")
] as const;
const byBook=new Map(books.map(b=>[b.id,b]));
const citations=new Map([...frozen,...sizeSpells].map(s=>[s.id,s.source]));
export function coreSource(id:string,type:string):Source {
  const citation=type==="spell"?citations.get(id):undefined;
  const [code,page]=citation?.split(" p.")??[];
  const key=code==="Player Companion"?"pc-eod":code?.toLowerCase()??(id==="class-magus"?"um":
    id==="trait-omen"?"ucam":id==="trait-metamagic-master"?"dep":type==="trait"?"apg":"crb");
  const sourceBook=byBook.get(key);
  if (!sourceBook) throw Error(`Missing source book for ${id}`);
  const sourcePage=page?`p. ${page}`:id==="trait-metamagic-master"?"p. 14":undefined;
  return {sourceBook,sourcePack:corePack,...(sourcePage && {sourcePage})};
}
export const extensionId=(id:string)=>/^([a-z][a-z0-9-]{0,63})--[a-z][a-z0-9-]*$/.exec(id)?.[1];
