import { z } from "zod";
import { publicTemplate, searchable } from "../library";
import { LabError } from "../lab/settlement";
import { freeze, visibleToken } from "../summaries";
import { classes } from "../spells/schema";
import { stature } from "../character/stature";
import { catalogByDoc, catalogById, publicName, normalize, type Entry } from "./catalog";
import { itemView, matchesName } from "./view";
import { language, localizeEntry, publicLocaleText } from "./locale";
import { actorLocale } from "./actor-locale";
import { creatureTags } from "./character";
import { gearFacts, subtypes } from "./crb2/gear";
import { decision, type Status } from "../governance/policy";
import { sourceId, type Identity } from "../governance/sources";
import { extension, listed, managedPack, packEntry, sourceOf, visibleSource } from "../governance/registry";

const cr=z.number().min(0).max(100);
const itemTypes=["race","class","trait","skill","feat","gear","spell","buff"] as const;
const items=new Set<string>(itemTypes);
const actorTypes=["character","npc","hazard","loot"] as const;
const actors=new Set<string>(actorTypes);
const filters=z.strictObject({
  type:z.enum([...itemTypes,...actorTypes]).optional(),
  subtype:z.enum(subtypes).optional(),
  sourceBook:sourceId.optional(),sourcePack:sourceId.optional(),
  book:z.enum(classes).optional(),level:z.int().min(0).max(30).optional(),
  source:z.enum(["pack","world","token"]).optional(),limit:z.int().min(1).max(1000).default(50),
  packType:z.enum(["Actor","Item"]).optional(),
  size:z.string().max(30).optional(),creatureType:z.string().max(60).optional(),hasSpells:z.boolean().optional(),
  traits:z.array(z.string().min(1).max(60)).max(40).optional(),
  challengeRating:z.union([cr,z.strictObject({min:cr.default(0),max:cr.default(100)}).refine(r=>r.min<=r.max)]).optional()
});
type Hit=Partial<Status> & Partial<Omit<ReturnType<typeof gearFacts>,"category">> & {id:string;uuid:string;name:string;type:string;source:"pack"|"world"|"token";pack?:string;
  contentId?:string;description?:string;level?:number;size?:string;traits?:string[];challengeRating?:number;tier?:string;category?:string;
  creatureType?:string;hasSpells?:boolean;bindings?:{book:string;level:number}[]};
function monster(a:foundry.documents.Actor) {
  const s=a.system,meta=creatureTags(a);
  if (a.type==="loot" || a.type==="hazard") return {...sourceOf(meta),challengeRating:meta.challengeRating};
  const items=[...a.items].filter(i=>i.system.identified!==false && i.visible && i.testUserPermission(game.user,"OBSERVER"));
  return {...sourceOf(meta),size:stature(a).current.name,level:s.build?.steps.length??meta.level,
    hasSpells:items.some(i=>i.type==="spell" || !!i.system.technique?.spell) || Object.keys(s.spellSlots??{}).length>0,
    challengeRating:meta.challengeRating,creatureType:meta.creatureType,traits:meta.traits??[]};
}
const readable=(pack:LabPack)=>pack.visible && pack.testUserPermission(game.user,"OBSERVER");
const officialPacks=new Set(["pf1-reborn.spells","pf1-reborn.sizes","pf1-reborn.content"]);
export async function searchCatalog(query:string,input:z.input<typeof filters>={}) {
  if (!game.ready || typeof query!=="string" || query.length>200) throw new LabError("Invalid");
  const f=filters.parse(input),user=game.user,q=normalize(query);
  if (f.subtype) {
    if (f.type && f.type!=="gear" || f.packType==="Actor" || f.source==="token" || f.book) throw new LabError("Invalid");
    f.type="gear";
  }
  if (f.packType) {
    if (f.source && f.source!=="pack") throw new LabError("Invalid");
    f.source="pack";
  }
  const hits:Hit[]=[];
  const creature=f.hasSpells!==undefined || f.size || f.creatureType || f.challengeRating!==undefined || f.traits?.length;
  function add(hit:Hit,e?:Entry,official=false,current?:foundry.documents.Item["system"],identity:Identity=current??hit) {
    if (hits.length>=f.limit || (f.type && f.type!==hit.type)) return;
    if (hit.source==="world" && !visibleSource(identity,check)) return;
    const external=hit.pack?packEntry(hit.pack,hit.id):extension(identity.contentId??"");
    if (hit.pack && (!listed(hit.pack,hit.id,identity,check) || external && external.type!==hit.type)) return;
    const translation=hit.pack && actors.has(hit.type)?actorLocale(hit.pack,hit.id):undefined;
    const translated=translation?.displayName??translation?.name;
    if (f.book && (hit.type!=="spell" || e?.type!=="spell" && !external?.bindings)) return;
    if (hit.type==="gear") hit.subtype=external?.type==="gear"?external.subtype:e?.type==="gear"?e.subtype:undefined;
    if (f.subtype && f.subtype!==hit.subtype) return;
    if (!official || e?.type!==hit.type) hit.name=publicName(hit.name);
    if (external && external.type===hit.type) {
      if (![hit.name,translated,external.contentId,external.en.name,external.cn.name].some(n=>n && normalize(n).includes(q))) return;
      const t=language()==="cn"?external.cn:external.en;
      if (hit.pack) hit.name=t.name;
      hit.description??=t.description;
      if (external.bindings) {
        const standard=catalogById.get(external.contentId);
        const spell=standard?.type==="spell"?standard:undefined;
        hit.tier=spell?.tier??"L4";
        hit.bindings=(spell?.bindings??external.bindings).filter(b=>(!f.book || b.book===f.book) && (f.level===undefined || b.level===f.level));
        if (!hit.bindings.length) return;
        if (new Set(hit.bindings.map(b=>b.level)).size===1) hit.level=hit.bindings[0].level;
      }
    } else if (e?.type===hit.type) {
      if (e.type==="spell" && (f.book || f.level!==undefined) &&
          !e.bindings.some(b=>(!f.book || b.book===f.book) && (f.level===undefined || b.level===f.level))) return;
      if (!match(e) && (official || !normalize(hit.name).includes(q))) return;
      const t=localizeEntry(e);
      hit.contentId=e.contentId;
      if (official) hit.name=t.displayName??t.name;
      hit.description??=t.description;
      if (e.type==="feat" || e.type==="spell") hit.tier=e.tier;
      if (e.type==="feat" || e.type==="trait") hit.category=e.category;
      if (e.type==="gear") Object.assign(hit,gearFacts(e,current));
      if (e.type==="spell") {
        const allowed=e.bindings.filter(b=>(!f.book || b.book===f.book) && (f.level===undefined || b.level===f.level));
        if (!allowed.length) return;
        hit.bindings=allowed.map(({book,level})=>({book,level}));
        if (new Set(allowed.map(b=>b.level)).size===1) hit.level=allowed[0].level;
      }
    } else if (!normalize(hit.name).includes(q) && !(translated && normalize(translated).includes(q))) return;
    if (translated) hit.name=translated;
    if (translation?.description) hit.description=translation.description;
    if (f.book && !hit.bindings || f.level!==undefined && f.level!==hit.level) return;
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
    hits.push({...hit,...info});
  }
  // All asynchronous lookups finish before the final visibility pass.
  const indexes=[];
  if (!f.source || f.source==="pack") for (const pack of game.packs) {
    if (!readable(pack) || !["Actor","Item"].includes(pack.documentName)) continue;
    if (pack.collection==="pf1-reborn.content" && (f.book || f.type==="spell")) continue;
    if (f.packType && pack.documentName!==f.packType) continue;
    if ((f.book || f.type && !actors.has(f.type)) && pack.documentName!=="Item") continue;
    if ((creature || f.type && actors.has(f.type)) && pack.documentName!=="Actor") continue;
    const index=await pack.getIndex(pack.documentName==="Actor"?
      {fields:["type","system.secret","system.bond.master","system.masterLink.master","prototypeToken.hidden"]}:
      officialPacks.has(pack.collection)?undefined:{fields:["type","system.identified","system.contentId","system.sourceBook","system.sourcePack","system.sourcePage"]});
    const docs=[];
    if (pack.documentName==="Actor" && readable(pack)) for (const row of index) {
      if (!row.type || !actors.has(row.type) || row.type==="hazard" && !user.isGM) continue;
      if (docs.length>=f.limit && !creature && f.level===undefined && !f.sourceBook && !f.sourcePack && !managedPack(pack.collection)) break;
      const external=packEntry(pack.collection,row._id);
      const translation=actorLocale(pack.collection,row._id);
      if (!user.isGM && (row.system?.secret || row.prototypeToken?.hidden || row.system?.bond?.master || row.system?.masterLink?.master) ||
          ![row.name,translation?.displayName,translation?.name,external?.en.name,external?.cn.name,external?.contentId].some(n=>n && normalize(n).includes(q)) ||
          (f.type && row.type!==f.type)) continue;
      if (!readable(pack)) break;
      const doc=await pack.getDocument(row._id);
      if (doc && "prototypeToken" in doc && doc.type===row.type && doc.visible && doc.testUserPermission(user,"OBSERVER") &&
          (user.isGM || publicTemplate(doc))) docs.push(doc);
    }
    indexes.push({pack,index,docs});
  }
  if (game.user!==user || !game.ready) throw new LabError("Unavailable");
  const match=matchesName(q);
  const check=decision();
  for(const {pack,index,docs} of indexes) {
    if (game.packs.get(pack.collection)!==pack || !readable(pack)) continue;
    for(const a of docs) if (pack.index?.has(a.id)!==false && (user.isGM?searchable(a):publicTemplate(a)))
      add({id:a.id,uuid:a.uuid,pack:pack.collection,name:a.name,type:a.type,source:"pack",...monster(a)});
    if (pack.documentName==="Item") for (const row of index) {
      if (row.system?.identified===false) continue;
      if (hits.length>=f.limit) break;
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
    if (!f.book) for (const a of game.actors) {
      if (hits.length>=f.limit) break;
      if (searchable(a) && (!f.type || f.type===a.type))
        add({id:a.id,uuid:a.uuid,name:a.name,type:a.type,source:"world",...monster(a)});
    }
    for (const i of game.items) if (i.visible && i.testUserPermission(user,"OBSERVER")) {
      const view=itemView(i);
      if (i.system.identified===false) {
        add({id:i.id,uuid:i.uuid,name:view.name,type:i.type,source:"world",description:view.description,weight:i.system.weight});
        continue;
      }
      add({id:i.id,uuid:i.uuid,name:view.name,type:i.type,source:"world",description:publicLocaleText(view.description,"description")},
        catalogById.get(i.system.contentId??""),false,i.system);
    }
  }
  const scene=(!f.source || f.source==="token") && game.scenes.active;
  if (scene && !f.book && (!f.source || f.source==="token")) for (const t of scene.tokens) {
    if (hits.length>=f.limit) break;
    if (visibleToken(scene,t) && t.actor) add({id:t.id,uuid:`Scene.${scene.id}.Token.${t.id}`,name:t.name,
      type:t.actor.type,source:"token",...monster(t.actor)});
  }
  return freeze(structuredClone(hits));
}
