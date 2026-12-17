import { readPolicy } from "../governance/policy";
import { watchContentPacks } from "../governance/registry";
import { LabError } from "../lab/settlement";

type Actor=foundry.documents.Actor;
type Readable={pack:LabPack;generation:number;access:string};
type Cached={generation:number;viewer:string;user:string;value:Promise<unknown>};
const generations=new WeakMap<LabPack,number>();
const changes=new EventTarget();
let cache=new WeakMap<LabPack,Map<string,Cached>>();
let epoch=0, hookSource:typeof Hooks|undefined;
let globalEvents:AbortController|undefined;

function invalidate(pack?:LabPack) {
  if (pack) {
    if (pack.documentName!=="Actor") return;
    generations.set(pack,(generations.get(pack)??0)+1);
    cache.delete(pack);
  } else {
    epoch++;
    cache=new WeakMap();
  }
  changes.dispatchEvent(new Event("change"));
}
function install() {
  if (typeof Hooks==="undefined" || hookSource===Hooks) return;
  hookSource=Hooks;
  globalEvents?.abort();
  globalEvents=new AbortController();
  const {signal}=globalEvents;
  // Foundry's dynamic compendium hooks are not in the local declarations.
  const on=(name:string,fn:(arg:unknown)=>void)=>
    (Hooks.on as (event:string,callback:(arg:unknown)=>void)=>void)(name,arg=>{if (!signal.aborted) fn(arg);});
  const packOf=(value:unknown):LabPack|undefined=>{
    if (typeof value==="string") return game.packs.get(value);
    if (!value || typeof value!=="object") return;
    const key=Reflect.get(value,"collection");
    if (typeof key==="string" && typeof Reflect.get(value,"getIndex")==="function") return value as LabPack;
    if (typeof Reflect.get(value,"pack")==="string") return packOf(Reflect.get(value,"pack"));
  };
  for (const name of ["updateCompendium","createCompendium","deleteCompendium"])
    on(name,arg=>{const pack=packOf(arg);if (pack) invalidate(pack);else invalidate();});
  for (const name of ["closeCompendium","closeApplicationV2"])
    on(name,arg=>{
      const pack=packOf(arg)??(arg && typeof arg==="object"?packOf(Reflect.get(arg,"collection")):undefined);
      if (pack) invalidate(pack);
    });
  for (const name of ["createActor","updateActor","deleteActor"])
    on(name,doc=>{const pack=packOf(doc);if (pack) invalidate(pack);});
  for (const name of ["createItem","updateItem","deleteItem"])
    on(name,doc=>{
      const pack=doc && typeof doc==="object"?packOf(Reflect.get(doc,"parent")):undefined;
      if (pack) invalidate(pack);
    });
  for (const name of ["createUser","updateUser","deleteUser"]) on(name,()=>invalidate());
  for (const name of ["createSetting","updateSetting","deleteSetting"])
    on(name,setting=>{
      const key=setting && typeof setting==="object" && Reflect.get(setting,"key");
      if (["core.compendiumConfiguration","core.moduleConfiguration","pf1-reborn.governance","pf1-reborn.contentLanguage","pf1-reborn.locales"]
        .includes(key as string)) invalidate();
    });
  watchContentPacks(()=>invalidate(),signal);
}
export function watchCandidates(listener:()=>void,signal:AbortSignal) {
  install();
  changes.addEventListener("change",listener,{signal});
}
export function readableCandidatePack(pack:LabPack,user:LabUser) {
  return game.packs.get(pack.collection)===pack && pack.documentName==="Actor" && pack.visible &&
    pack.testUserPermission(game.user,"OBSERVER") && pack.testUserPermission(user,"OBSERVER");
}
export function readableCandidateActor(actor:Actor,user:LabUser) {
  return actor.visible && actor.testUserPermission(game.user,"OBSERVER") && actor.testUserPermission(user,"OBSERVER");
}
function userKey(user:LabUser) {
  const director=user.isGM && (user.role===undefined ||
    typeof CONST!=="undefined" && user.role===CONST.USER_ROLES?.GAMEMASTER);
  return [user.id,director?"gm":user.role,user.isGM,user.active,game.users?.get(user.id)===user];
}
function readablePacks(user:LabUser):Readable[] {
  return [...game.packs].flatMap(pack=>{
    if (!readableCandidatePack(pack,user)) {
      const rows=cache.get(pack);
      if (rows) for (const [k,v] of rows)
        if (v.viewer===game.user.id && v.user===user.id) rows.delete(k);
      return [];
    }
    return [{pack,generation:generations.get(pack)??0,access:JSON.stringify(Object.entries(pack.ownership??{}).sort())}];
  });
}
export function candidateSnapshot(user:LabUser,policy=readPolicy()) {
  install();
  const viewer=game.user,world=game.world?.id,all=game.packs,revision=epoch;
  const policyKey=JSON.stringify(policy),access=JSON.stringify([userKey(viewer),userKey(user),game.i18n?.lang]);
  const entries=readablePacks(user);
  const valid=()=>{
    if (game.user!==viewer || game.packs!==all || game.world?.id!==world || epoch!==revision ||
        JSON.stringify(readPolicy())!==policyKey ||
        JSON.stringify([userKey(viewer),userKey(user),game.i18n?.lang])!==access) return false;
    const current=readablePacks(user);
    return current.length===entries.length && entries.every(({pack,generation,access},i)=>
      current[i].pack===pack && current[i].generation===generation && current[i].access===access);
  };
  const verify=()=>{if (!valid()) throw new LabError("Conflict");};
  async function load<T>(pack:LabPack,kind:string,read:()=>Promise<T>):Promise<T> {
    verify();
    const entry=entries.find(r=>r.pack===pack);
    if (!entry) throw new LabError("Conflict");
    let rows=cache.get(pack);
    if (!rows) {rows=new Map();cache.set(pack,rows);}
    const key=JSON.stringify([kind,world,access,entry.access,policyKey]);
    let hit=rows.get(key);
    if (!hit || hit.generation!==entry.generation) {
      if (rows.size>=32) rows.clear();
      hit={generation:entry.generation,viewer:viewer.id,user:user.id,value:Promise.resolve().then(read)};
      rows.set(key,hit);
    }
    try {
      const value=await hit.value;
      verify();
      return value as T;
    } catch (error) {
      if (rows.get(key)===hit) rows.delete(key);
      throw error;
    }
  }
  return {packs:entries.map(r=>r.pack),verify,load};
}

export async function freshCandidateActor(pack:LabPack,id:string,user:LabUser) {
  if (!readableCandidatePack(pack,user)) throw new LabError("Blocked");
  const doc=pack.getDocuments?(await pack.getDocuments({_id__in:[id]})).find(a=>a.id===id):
    await pack.getDocument(id);
  if (!readableCandidatePack(pack,user) || !doc || doc.id!==id || !("prototypeToken" in doc) ||
      pack.index && !pack.index.has(id) || !readableCandidateActor(doc,user)) throw new LabError("Blocked");
  return doc;
}
