import { z } from "zod";
import { publicTemplate, searchable } from "../library";
import { LabError } from "../lab/settlement";
import { freeze, visibleToken } from "../summaries";
import { classes } from "../spells/schema";
import { stature } from "../character/stature";
import { catalogByDoc, catalogById, publicName, normalize, type Entry } from "./catalog";
import { bilingualName, itemView, matchesName, names, readableItem, searchKey, searchNames } from "./view";
import { language, localizeEntry, publicLocaleText } from "./locale";
import { actorLocale, sealedLocaleItem } from "./actor-locale";
import { creatureTags } from "./character";
import { gearFacts, subtypes } from "./crb2/gear";
import { decision, type Status } from "../governance/policy";
import { sourceId, type Identity } from "../governance/sources";
import { extension, listed, managedPack, packEntry, sourceOf, visibleSource } from "../governance/registry";
import { catalogOrder, gearGroups, groups, itemGroup, spellRank, type Group, type OrderRow } from "./ordering";

const cr=z.number().min(0).max(100);
export const itemTypes=["race","class","trait","skill","feat","gear","spell","buff"] as const;
const items=new Set<string>(itemTypes);
export const actorTypes=["character","npc","hazard","loot"] as const;
const actors=new Set<string>(actorTypes);
const filters=z.strictObject({
  type:z.enum([...itemTypes,...actorTypes]).optional(),
  group:z.enum(groups).optional(),
  subtype:z.enum(subtypes).optional(),
  sourceBook:sourceId.optional(),sourcePack:sourceId.optional(),
  book:z.enum(classes).optional(),level:z.int().min(0).max(30).optional(),
  source:z.enum(["pack","world","token"]).optional(),limit:z.int().min(1).max(1000).default(50),
  packType:z.enum(["Actor","Item"]).optional(),
  size:z.string().max(30).optional(),creatureType:z.string().max(60).optional(),hasSpells:z.boolean().optional(),
  traits:z.array(z.string().min(1).max(60)).max(40).optional(),
  challengeRating:z.union([cr,z.strictObject({min:cr.default(0),max:cr.default(100)}).refine(r=>r.min<=r.max)]).optional()
});
export type CatalogFilters=z.input<typeof filters>;
export type CatalogHit=Partial<Status> & Partial<Omit<ReturnType<typeof gearFacts>,"category">> & {id:string;uuid:string;name:string;type:string;source:"pack"|"world"|"token";pack?:string;
  contentId?:string;description?:string;level?:number;size?:string;traits?:string[];challengeRating?:number;tier?:string;category?:string;
  creatureType?:string;hasSpells?:boolean;bindings?:{book:string;level:number}[];
  group?:Group;english?:string;label?:string;parentId?:string;parentName?:string;stock?:boolean;unidentified?:boolean};
type Options={signal?:AbortSignal;uuid?:string;inventory?:boolean;stockOnly?:boolean;labels?:boolean;ranked?:boolean;rankNames?:boolean};
type IndexRow=Awaited<ReturnType<LabPack["getIndex"]>> extends Iterable<infer Row>?Row:never;
type NameRank=0|1|2;
function monster(a:foundry.documents.Actor) {
  const s=a.system,meta=creatureTags(a);
  if (a.type==="loot" || a.type==="hazard") return {...sourceOf(meta),challengeRating:meta.challengeRating};
  const items=[...a.items].filter(i=>!sealedLocaleItem(i) && readableItem(i));
  return {...sourceOf(meta),size:stature(a).current.name,level:s.build?.steps.length??meta.level,
    hasSpells:items.some(i=>i.type==="spell" || !!i.system.technique?.spell) || Object.keys(s.spellSlots??{}).length>0,
    challengeRating:meta.challengeRating,creatureType:meta.creatureType,traits:meta.traits??[]};
}
const readable=(pack:LabPack)=>pack.visible && pack.testUserPermission(game.user,"OBSERVER");
const officialPacks=new Set(["pf1-reborn.spells","pf1-reborn.sizes","pf1-reborn.content"]);
const actorReadReserve=5;
export async function searchCatalog(query:string,input:CatalogFilters={},options:Options={}) {
  if (!game.ready || typeof query!=="string" || query.length>200) throw new LabError("Invalid");
  const f=filters.parse(input),user=game.user,match=matchesName(query),matchText=searchNames(query);
  const live=()=>{
    options.signal?.throwIfAborted();
    if (game.user!==user || !game.ready) throw new LabError("Unavailable");
  };
  const accepts=(uuid:string)=>!options.uuid || uuid===options.uuid;
  live();
  if (f.subtype) {
    if (f.type && f.type!=="gear" || f.packType==="Actor" || f.source==="token" || f.book) throw new LabError("Invalid");
    f.type="gear";
  }
  if (f.packType) {
    if (f.source && f.source!=="pack") throw new LabError("Invalid");
    f.source="pack";
  }
  const key=options.rankNames?searchKey(query):"";
  const mixed=/\p{Script=Han}/u.test(key) && /[a-z]/.test(key)?key.match(/\p{Script=Han}+|[^\p{Script=Han}]+/gu):null;
  function nameRank(terms:readonly (string|undefined)[],packActor=false):NameRank {
    const values=terms.filter((s):s is string=>!!s).map(searchKey);
    if (values.includes(key)) return 0;
    // A bilingual Actor query can name each alias in either script order.
    if (packActor && mixed?.length===2) {
      if (mixed.every(part=>values.includes(part))) return 0;
      if (mixed.every(part=>values.some(value=>value.startsWith(part)))) return 1;
    }
    return values.some(value=>value.startsWith(key))?1:2;
  }
  const creature=f.hasSpells!==undefined || f.size || f.creatureType || f.challengeRating!==undefined || f.traits?.length;
  const needsActorDetails=!!creature || f.level!==undefined || !!f.sourceBook || !!f.sourcePack;
  const gearOnly=gearGroups.some(g=>g===f.group);
  let check=decision();
  function resolveHit(hit:CatalogHit,e?:Entry,official=false,current?:foundry.documents.Item["system"],identity:Identity=current??hit,aliases?:string[]) {
    if (!accepts(hit.uuid) || (f.type && f.type!==hit.type) || options.stockOnly && !hit.stock) return;
    if (f.group && (gearOnly?hit.type!=="gear":!["class","race","feat","trait"].includes(hit.type))) return;
    if (hit.source!=="pack" && !visibleSource(identity,check)) return;
    const external=hit.pack?packEntry(hit.pack,hit.id):extension(identity.contentId??"");
    if (hit.pack && (!listed(hit.pack,hit.id,identity,check) || external && external.type!==hit.type)) return;
    const translation=hit.pack && actors.has(hit.type)?actorLocale(hit.pack,hit.id):undefined;
    const chinese=hit.pack && actors.has(hit.type)?actorLocale(hit.pack,hit.id,"cn"):undefined;
    const translated=translation?.displayName??translation?.name,local=chinese?.displayName??chinese?.name;
    const safeName=publicName(hit.name),native=[safeName,translated,local,...(aliases??[]),
      ...(key?[translation?.name,chinese?.name]:[])];
    let terms=native;
    if (f.book && (hit.type!=="spell" || e?.type!=="spell" && !external?.bindings)) return;
    if (hit.type==="gear") hit.subtype=external?.type==="gear"?external.subtype:e?.type==="gear"?e.subtype:undefined;
    if (f.subtype && f.subtype!==hit.subtype) return;
    if (!official || e?.type!==hit.type) hit.name=safeName;
    if (external && external.type===hit.type) {
      terms=[...native,external.contentId,external.en.name,external.cn.name];
      if (!matchText(terms)) return;
      const t=language()==="cn"?external.cn:external.en;
      if (hit.pack) hit.name=t.name;
      hit.description??=t.description;
      if (external.bindings) {
        const standard=catalogById.get(external.contentId);
        const spell=standard?.type==="spell"?standard:undefined;
        hit.tier=spell?.tier??"L4";
        hit.bindings=(spell?.bindings??external.bindings).filter(b=>(!f.book || b.book===f.book) &&
          (f.level===undefined || b.level===f.level) && (!options.ranked || ("rank" in b && b.rank)));
        if (!hit.bindings.length) return;
        if (new Set(hit.bindings.map(b=>b.level)).size===1) hit.level=hit.bindings[0].level;
      }
      if (options.labels && (hit.pack || hit.name===external.en.name || hit.name===external.cn.name))
        hit.label=bilingualName(external.cn.name,external.en.name);
    } else if (e?.type===hit.type) {
      if (e.type==="spell" && (f.book || f.level!==undefined) &&
          !e.bindings.some(b=>(!f.book || b.book===f.book) && (f.level===undefined || b.level===f.level))) return;
      if (!match(e) && (official || !matchText(native))) return;
      if (key) terms=[...native,...names(e)];
      const t=localizeEntry(e);
      hit.contentId=e.contentId;
      if (official) hit.name=t.displayName??t.name;
      hit.description??=t.description;
      if (e.type==="feat" || e.type==="spell") hit.tier=e.tier;
      if (e.type==="feat" || e.type==="trait") hit.category=e.category;
      if (e.type==="gear") Object.assign(hit,gearFacts(e,current));
      if (e.type==="spell") {
        const allowed=e.bindings.filter(b=>(!f.book || b.book===f.book) && (f.level===undefined || b.level===f.level) &&
          (!options.ranked || b.rank));
        if (!allowed.length) return;
        hit.bindings=allowed.map(({book,level})=>({book,level}));
        if (new Set(allowed.map(b=>b.level)).size===1) hit.level=allowed[0].level;
      }
      if (options.labels && (official || hit.name===t.name || hit.name===t.displayName || hit.name===e.en.name)) {
        const cn=localizeEntry(e,"cn");
        hit.label=bilingualName(cn.displayName??cn.name,e.en.name);
      }
    } else if (!matchText(native)) return;
    if (items.has(hit.type) && (current || hit.source==="pack")) {
      const group=itemGroup(hit.type,current??identity,external,hit.subtype,hit.category);
      if (group) hit.group=group;
      if (group==="classFeat") hit.category=(external?.classOption??external?.archetype)?.classId;
    }
    if (f.group && hit.group!==f.group) return;
    if (options.ranked && (hit.type!=="spell" || !hit.bindings?.length)) return;
    if (options.labels && local) hit.label=bilingualName(local,external?.en.name??safeName);
    if (translated) hit.name=translated;
    if (translation?.description) hit.description=translation.description;
    if (f.book && !hit.bindings || f.level!==undefined && f.level!==hit.level &&
        !hit.bindings?.some(b=>b.level===f.level)) return;
    if (creature && !actors.has(hit.type) ||
        f.hasSpells!==undefined && f.hasSpells!==hit.hasSpells ||
        f.size && normalize(hit.size??"")!==normalize(f.size) ||
        f.creatureType && normalize(hit.creatureType??"")!==normalize(f.creatureType) ||
        f.traits?.some(t=>!hit.traits?.some(v=>normalize(v)===normalize(t)))) return;
    const rating=f.challengeRating;
    if (rating!==undefined && (hit.challengeRating==null || (typeof rating==="number"?hit.challengeRating!==rating:
        hit.challengeRating<rating.min || hit.challengeRating>rating.max))) return;
    const info=check(external??e??identity);
    if (f.sourceBook && f.sourceBook!==info.sourceBook?.id || f.sourcePack && f.sourcePack!==info.sourcePack) return;
    const rank:NameRank=key?nameRank([...terms,hit.name,hit.label],!!hit.pack && actors.has(hit.type)):2;
    const english=external?.type===hit.type?external.en.name:e?.type===hit.type?e.en.name:safeName;
    const favorite=options.ranked?spellRank(info.contentId,f.book,f.level):0;
    return {result:{...hit,...info,english},rank,favorite};
  }
  type Match={result:OrderRow;rank:NameRank;favorite?:number};
  const compare=(a:Match,b:Match)=>a.rank-b.rank || (a.favorite??0)-(b.favorite??0) || catalogOrder(a.result,b.result,f.book);
  const hits:NonNullable<ReturnType<typeof resolveHit>>[]=[];
  function add(...args:Parameters<typeof resolveHit>) {
    const resolved=resolveHit(...args);
    if (resolved) hits.push(resolved);
  }
  const currentPack=(pack:LabPack)=>game.packs.get(pack.collection)===pack && readable(pack);
  const visibleActor=(a:foundry.documents.Actor)=>user.isGM?searchable(a):publicTemplate(a);
  const actorRow=(pack:LabPack,row:IndexRow)=>accepts(`Compendium.${pack.collection}.Actor.${row._id}`) &&
    row.type && actors.has(row.type) && (row.type!=="hazard" || user.isGM);
  function actorIndexTerms(pack:LabPack,row:IndexRow) {
    if (f.type && row.type!==f.type || !user.isGM && (row.system?.secret || row.prototypeToken?.hidden ||
        row.system?.bond?.master || row.system?.masterLink?.master)) return;
    const external=packEntry(pack.collection,row._id);
    if (managedPack(pack.collection) && !external) return;
    const en=publicName(row.name),translation=actorLocale(pack.collection,row._id),chinese=actorLocale(pack.collection,row._id,"cn");
    const local=chinese?.displayName??chinese?.name;
    const terms=[en,translation?.displayName,translation?.name,chinese?.displayName,chinese?.name,
      external?.en.name,external?.cn.name,external?.contentId];
    if (!matchText(terms)) return;
    if (key && options.labels) {
      if (local) terms.push(bilingualName(local,external?.en.name??en));
      else if (external) terms.push(bilingualName(external.cn.name,external.en.name));
    }
    return terms;
  }
  async function loadActor(pack:LabPack,row:IndexRow) {
    const doc=await pack.getDocument(row._id).catch(error=>{
      live();
      if (!options.labels && !options.uuid && readable(pack)) throw error;
    });
    live();
    if (doc && "prototypeToken" in doc && doc.type===row.type && listed(pack.collection,row._id,creatureTags(doc),check) &&
        visibleActor(doc)) return doc;
  }
  const packActorHit=(pack:LabPack,a:foundry.documents.Actor):CatalogHit=>
    ({id:a.id,uuid:a.uuid,pack:pack.collection,name:a.name,type:a.type,source:"pack",...monster(a)});
  const packs:LabPack[]=[];
  if (!options.stockOnly && (!f.source || f.source==="pack")) for (const pack of game.packs) {
    if (!readable(pack) || !["Actor","Item"].includes(pack.documentName) ||
        options.uuid && !options.uuid.startsWith(`Compendium.${pack.collection}.${pack.documentName}.`)) continue;
    if (pack.collection==="pf1-reborn.content" && (f.book || f.type==="spell")) continue;
    if (f.packType && pack.documentName!==f.packType) continue;
    if ((f.book || f.group || f.type && !actors.has(f.type)) && pack.documentName!=="Item") continue;
    if ((creature || f.type && actors.has(f.type)) && pack.documentName!=="Actor") continue;
    packs.push(pack);
  }
  const indexes=(await Promise.all(packs.map(async pack=>{
    let index;
    try {
      index=await pack.getIndex(pack.documentName==="Actor"?
        {fields:["type","system.secret","system.bond.master","system.masterLink.master","prototypeToken.hidden",
          "system.creature.challengeRating"]}:
        {fields:["type","system.identified","system.seal","system.contentId","system.sourceBook","system.sourcePack","system.sourcePage",
          "system.featureKind","system.kind","system.details.category","system.product.recipe.kind"]});
    } catch (error) {
      live();
      if (!options.labels && !options.uuid && readable(pack)) throw error;
      return;
    }
    live();
    const docs:foundry.documents.Actor[]=[];
    return {pack,index,docs};
  }))).filter(row=>row!==undefined);
  live();
  if (indexes.some(({pack})=>pack.documentName==="Actor")) {
    check=decision();
    type Candidate=Match & {pack:LabPack;row:IndexRow;docs:foundry.documents.Actor[]};
    // Ordinary quick search has a fixed read budget. Advanced filters like CR
    // cannot reject an index row until its document has actually been checked.
    const maxReads=needsActorDetails || !options.rankNames?Infinity:f.limit+actorReadReserve;
    const candidates:Candidate[]=[];
    for (const {pack,index,docs} of indexes) {
      if (pack.documentName!=="Actor" || !currentPack(pack)) continue;
      for (const row of index) {
        if (!actorRow(pack,row) || pack.index?.has(row._id)===false) continue;
        const terms=actorIndexTerms(pack,row);
        if (!terms) continue;
        const rank=key?nameRank(terms,true):2;
        const name=packEntry(pack.collection,row._id)?.en.name??publicName(row.name);
        candidates.push({pack,row,docs,rank,result:{name,type:row.type!,challengeRating:row.system?.creature?.challengeRating}});
      }
    }
    const picked:{candidate:Candidate;doc:foundry.documents.Actor;match:Match}[]=[];
    let reads=0;
    for (const candidate of candidates.sort(compare)) {
      live();
      const {pack,row}=candidate;
      if (reads>=maxReads) break;
      if (!currentPack(pack) || pack.index?.has(row._id)===false) continue;
      // A stale index can overstate a document's rank; only confirmed better hits can stop reads.
      if (picked.length>=f.limit && picked.filter(p=>compare(p.match,candidate)<=0 &&
          currentPack(p.candidate.pack) && p.candidate.pack.index?.has(p.doc.id)!==false && visibleActor(p.doc)).length>=f.limit) break;
      reads++;
      const doc=await loadActor(pack,row);
      if (!doc || doc.id!==row._id || !currentPack(pack) || pack.index?.has(row._id)===false) continue;
      const resolved=resolveHit(packActorHit(pack,doc));
      if (resolved) picked.push({candidate,doc,match:resolved});
    }
    for (const {candidate,doc} of picked) candidate.docs.push(doc);
  }
  // All asynchronous lookups finish before the final visibility pass.
  check=decision();
  for(const {pack,index,docs} of indexes) {
    if (!currentPack(pack)) continue;
    for(const a of docs) if (pack.index?.has(a.id)!==false && visibleActor(a)) add(packActorHit(pack,a));
    if (pack.documentName==="Item") for (const row of index) {
      if (row.system && (row.system.identified===false || Reflect.get(row.system,"seal"))) continue;
      if (pack.index?.has(row._id)===false) continue;
      const official=officialPacks.has(pack.collection);
      const e=official?catalogByDoc.get(row._id):catalogById.get(row.system?.contentId??"");
      const type=row.type??e?.type??"item";
      if (f.packType && !items.has(type)) continue;
      add({id:row._id,uuid:`Compendium.${pack.collection}.Item.${row._id}`,pack:pack.collection,name:row.name,
        type,source:"pack"},e,official,undefined,row.system);
    }
  }
  if (!f.source || f.source==="world") {
    if (!f.book && !f.group && !options.stockOnly) for (const a of game.actors) {
      if (accepts(a.uuid) && searchable(a) && (!f.type || f.type===a.type))
        add({id:a.id,uuid:a.uuid,name:a.name,type:a.type,source:"world",...monster(a)});
    }
    function addItem(i:foundry.documents.Item,a?:foundry.documents.Actor) {
      if (!accepts(i.uuid) || !readableItem(i)) return;
      const view=itemView(i);
      const base={id:i.id,uuid:i.uuid,name:view.name,type:i.type,source:"world" as const,
        ...(a && {parentId:a.id,parentName:publicName(a.name)})};
      if (sealedLocaleItem(i)) {
        if (!f.group) add({...base,...(options.labels && {unidentified:true}),description:view.description,weight:i.system.weight});
        return;
      }
      const stock=a?.type==="npc" && a.system.venue==="shop" && !a.hasPlayerOwner && !a.system.bond && !a.system.masterLink &&
        i.type==="gear" && i.system.quantity>0 && i.system.price>0 && !i.system.reserved && !i.system.equipped;
      add({...base,...(stock && {stock}),description:publicLocaleText(view.description,"description")},
        catalogById.get(i.system.contentId??""),false,i.system,i.system,view.aliases);
    }
    if (!options.stockOnly) for (const i of game.items) {
      addItem(i);
    }
    if (options.inventory) for (const a of game.actors) {
      if (a.isToken || !searchable(a) || a.type==="hazard" || !visibleSource(creatureTags(a),check) ||
          options.uuid && !options.uuid.startsWith(`${a.uuid}.Item.`)) continue;
      if (options.stockOnly && a.system.venue!=="shop") continue;
      for (const i of a.items) {
        if (i.parent===a) addItem(i,a);
      }
    }
  }
  const scene=(!f.source || f.source==="token") && game.scenes.active;
  if (scene && !f.book && !f.group && !options.stockOnly && (!f.source || f.source==="token")) for (const t of scene.tokens) {
    const uuid=`Scene.${scene.id}.Token.${t.id}`;
    if (accepts(uuid) && visibleToken(scene,t) && t.actor) add({id:t.id,uuid,name:t.name,
      type:t.actor.type,source:"token",...monster(t.actor)});
  }
  const page=hits.sort(compare).slice(0,f.limit).map(({result:{english,...hit}}):CatalogHit=>
    options.labels?{...hit,english}:hit);
  return freeze(structuredClone(page));
}
