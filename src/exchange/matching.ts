import { normalize } from "../content/catalog";
import { creatureSchema } from "../content/character";
import { actorRefs, itemRefs, restricted } from "../governance/changes";
import { decision } from "../governance/policy";
import { extension, listed, packEntry } from "../governance/registry";
import { checkGM, scope } from "../lab/authority";
import { LabError } from "../lab/settlement";
import { sizes, type Size } from "../rules/size";

const sizeNames:Record<string,Size>={
  dim:"diminutive",sm:"small",med:"medium",lg:"large",grg:"gargantuan",garg:"gargantuan",col:"colossal",
  超微型:"fine",微型:"diminutive",超小型:"tiny",小型:"small",中型:"medium",大型:"large",超大型:"huge",巨型:"gargantuan",超巨型:"colossal"
};
export function referenceSize(value:string):Size|"auto" {
  const key=normalize(value);
  return sizes.find(s=>s===key)??(Object.hasOwn(sizeNames,key)?sizeNames[key]:"auto");
}

type Actor=foundry.documents.Actor;
export type Match={uuid:string;name:string;pack?:string};
const keys=(s:string)=>normalize(s).split(/[()（）/|]/).map(k=>k.replace(/[\s'’._-]/g,"")).filter(Boolean);
const readable=(pack:LabPack)=>pack.documentName==="Actor" && pack.visible &&
  game.packs.get(pack.collection)===pack && pack.testUserPermission(game.user,"OBSERVER");

function allowed(a:Actor,pack?:LabPack) {
  if (a.type!=="npc" || !a.visible || !a.testUserPermission(game.user,"OBSERVER") ||
      a.system.bond || a.hasPlayerOwner || a.system.venue && a.system.venue!=="none" ||
      a.getFlag(scope,"adventureReference") || a.getFlag(scope,"prepBatch") || a.getFlag(scope,"matchedTemplate")) return false;
  const parsed=creatureSchema.safeParse(a.system.creature??{});
  if (!parsed.success || decision()(parsed.data).availability!=="allowed") return false;
  if (pack && (!readable(pack) || !pack.index?.has(a.id) || !listed(pack.collection,a.id,parsed.data))) return false;
  return !restricted([...actorRefs(a.system),...Array.from(a.items??[]).flatMap(i=>itemRefs(i.system))]).length;
}

export async function matchActor(uuid:string) {
  checkGM();
  const ref=/^Compendium\.([\w-]+\.[\w-]+)\.Actor\.([a-zA-Z0-9]{16})$/.exec(uuid);
  const pack=ref?game.packs.get(ref[1]):undefined;
  if (ref? !pack || !readable(pack):!/^Actor\.[a-zA-Z0-9]{16}$/.test(uuid)) throw new LabError("Blocked");
  if (pack && ref && !pack.index?.has(ref[2])) {
    await pack.getIndex({fields:["type","system.creature"]});
    checkGM();
    if (!readable(pack) || !pack.index?.has(ref[2])) throw new LabError("Blocked");
  }
  const doc=pack && ref?await pack.getDocument(ref[2]):game.actors.get(uuid.slice(6));
  checkGM();
  if (!doc || !("prototypeToken" in doc) || doc.uuid!==uuid || !allowed(doc,pack)) throw new LabError("Blocked");
  return doc;
}

export async function creatureMatches(names:string[]) {
  checkGM();
  const queries=new Map<string,Set<string>>(),matches=new Map<string,Match[]>();
  for (const name of new Set(names)) {
    matches.set(name,[]);
    for (const key of keys(name)) {
      const group=queries.get(key)??new Set<string>();
      group.add(name);queries.set(key,group);
    }
  }
  function matching(name:string,entry?:ReturnType<typeof extension>) {
    const aliases=[name,entry?.en.name??"",entry?.cn.name??""];
    return new Set(aliases.flatMap(keys).flatMap(key=>[...queries.get(key)??[]]));
  }
  function add(a:Actor,pack?:LabPack) {
    if (!allowed(a,pack)) return;
    const entry=pack?packEntry(pack.collection,a.id):extension(a.system.creature?.contentId??"");
    for (const name of matching(a.name,entry))
      matches.get(name)!.push({uuid:a.uuid,name:a.name,pack:pack?.collection});
  }
  for (const a of game.actors) add(a);
  for (const pack of game.packs) {
    if (!readable(pack)) continue;
    const index=await pack.getIndex({fields:["type","system.creature"]});
    checkGM();
    for (const row of index) {
      if (!readable(pack)) break;
      if (row.type!=="npc" || !matching(row.name,packEntry(pack.collection,row._id)).size) continue;
      const a=await pack.getDocument(row._id);
      checkGM();
      if (a && "prototypeToken" in a && a.uuid===`Compendium.${pack.collection}.Actor.${row._id}`) add(a,pack);
    }
  }
  return matches;
}
