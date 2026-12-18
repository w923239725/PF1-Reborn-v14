import { checkGM, scope } from "../lab/authority";
import { character } from "../character/actor";
import { stature } from "../character/stature";
import { animal, animalStats } from "../character/companion";
import { timedAbilityBoosts } from "../time/effects";
import type { Ability } from "../character/rules";
import { casting } from "../character/daily";
import { isBook } from "../spells/schema";
import { digest, type Snapshot } from "./contract";
import { validBab, type Plan, type Target } from "./mapping";
import type { Sealed } from "./private";
import { matchActor } from "./matching";
import type { Vitals } from "../depth/rules";
import { usableHazard } from "../core/hazard-store";
import type { Hazard } from "../core/types";
import { LabError } from "../lab/settlement";

export interface NativeDoc {
  id:string; uuid:string; name:string; documentName:string;
  getFlag(scope:string,key:string):unknown;
  setFlag(scope:string,key:string,value:object):Promise<unknown>;
  toObject():Target;
  delete():Promise<unknown>;
  createEmbeddedDocuments(type:string,records:Target[],options:Options):Promise<NativeDoc[]>;
  actor?:foundry.documents.Actor;
}
type Options = {keepId:true;keepEmbeddedIds:true;pack?:string};
interface NativePack {
  ownership:{PLAYER:string;TRUSTED:string};
  collection:string;documentName:string;title:string;locked:boolean;
  metadata:{packageType:string};index:{size:number};folders:{size:number};
  testUserPermission(user:LabUser,key:"OBSERVER"):boolean;
  configure(config:object):Promise<unknown>;
  deleteCompendium():Promise<unknown>;
}
declare const CONFIG:Record<string,{documentClass:{create(data:Target,options:Options):Promise<NativeDoc|undefined>}}>;
declare const foundry:{
  utils:{fromUuid(uuid:string):Promise<NativeDoc|null>};
  documents:{collections:{CompendiumCollection:{createCompendium(data:object):Promise<NativePack>}}};
};
declare const game:{
  actors:Iterable<foundry.documents.Actor> & {get(id:string):foundry.documents.Actor|undefined};
  packs:{get(key:string):NativePack|undefined};
  users:Iterable<LabUser>;
  time?:{worldTime:number};
  journal:Iterable<NativeDoc>;
  items:Iterable<NativeDoc>;
  scenes:Iterable<NativeDoc>;
  playlists:Iterable<NativeDoc>;
  tables:Iterable<NativeDoc>;
  settings:{get(scope:string,key:string):Record<string,string>;set(scope:string,key:string,data:object):Promise<unknown>;
    register(scope:string,key:string,config:object):void};
};
const packKey="migrationPacks";
export function registerLedger() {
  game.settings.register(scope,packKey,{scope:"world",config:false,type:Object,default:{}});
}
export function destinations() {
  checkGM();
  return [...game.actors,...game.items,...game.journal,...game.scenes,...game.playlists,...game.tables]
    .map(d=>({uuid:d.uuid,name:d.name}));
}
export function privateArchives() {
  checkGM();
  return [...game.journal].flatMap(doc=>{
    const value=doc.getFlag(scope,"sealed") as Sealed|undefined;
    return value ? [{id:doc.id,value}] : [];
  });
}
export async function lookup(uuid:string) {
  checkGM();
  return foundry.utils.fromUuid(uuid);
}
export async function find(p:Plan) {
  checkGM();
  if (p.type==="Pack") return game.packs.get(p.dest);
  if (p.pack && !game.packs.get(p.pack.dest)) return;
  if (p.parent && p.parent.type!=="Folder" && !await lookup(p.parent.dest)) return;
  return await lookup(p.dest)??undefined;
}
export type Native = NativeDoc|NativePack;
function stable(o:unknown):unknown {
  if (Array.isArray(o)) return o.map(stable);
  if (!o || typeof o!=="object") return o;
  return Object.fromEntries(Object.entries(o).filter(([k])=>k!=="_stats").sort(([a],[b])=>a<b?-1:a>b?1:0)
    .map(([k,v])=>[k,stable(v)]));
}
function generatedBranch(item:unknown,source:unknown) {
  if (!source || !item || typeof item!=="object" || Reflect.get(item,"type")!=="skill") return false;
  return Reflect.get(item,"flags")?.[scope]?.migrationBranch===source;
}
export async function signature(doc:Native) {
  if (!("getFlag" in doc)) return digest([doc.collection,doc.title,doc.documentName]);
  const raw=doc.toObject();
  // Imported children have their own receipts; generated specialties belong to the actor's receipt.
  if (doc.documentName==="Actor" && !doc.getFlag(scope,"matchedTemplate")) {
    const branches=Array.isArray(raw.items)?raw.items.filter(item=>generatedBranch(item,doc.getFlag(scope,"source"))):[];
    if (branches.length) raw.items=branches;
    else delete raw.items;
  }
  if (doc.documentName==="Scene") delete raw.tokens;
  const flags=raw.flags as Record<string,Record<string,unknown>>|undefined;
  if (flags?.[scope]) delete flags[scope].receipt;
  return digest(stable(raw));
}
export function recordOf(doc:Native) {
  if (!("getFlag" in doc)) return game.settings.get(scope,packKey)[doc.collection.split(".")[1]];
  const saved = doc.getFlag(scope,"receipt") as {hash?:string}|undefined;
  return saved?.hash;
}
export async function receipt(p:Plan,doc:Native) {
  return digest([p.hash,await signature(doc)]);
}
export async function saveReceipt(doc:Native,hash:string) {
  checkGM();
  if (!("getFlag" in doc)) {
    const key=doc.collection.split(".")[1];
    await game.settings.set(scope,packKey,{...game.settings.get(scope,packKey),[key]:hash});
  } else await doc.setFlag(scope,"receipt",{hash});
  if (recordOf(doc)!==hash) throw new Error("未能核实导入收据");
}
export function packAllowed(pack:NativePack) {
  return pack.metadata.packageType==="world" && !pack.locked && pack.ownership?.PLAYER==="NONE" && pack.ownership.TRUSTED==="NONE" &&
    ![...game.users].some(u=>!u.isGM && pack.testUserPermission(u,"OBSERVER"));
}
export async function createNative(p:Plan,data:Target):Promise<Native> {
  checkGM();
  if (p.type==="Pack") {
    const ownership={PLAYER:"NONE",TRUSTED:"NONE",ASSISTANT:"OWNER"};
    const pack=await foundry.documents.collections.CompendiumCollection.createCompendium({
      name:p.dest.slice(6),label:p.row.name,type:p.row.subtype,ownership
    });
    try {
      if (pack.collection!==p.dest) throw new Error("合集 ID 与预期不符");
      if (!packAllowed(pack)) {checkGM();await pack.configure({ownership,locked:false});}
      if (!packAllowed(pack)) throw new Error("合集访问范围未能锁定，未写入成员");
    } catch (error) {
      if (!pack.index.size && !pack.folders.size && game.packs.get(pack.collection)===pack) {
        checkGM();
        await pack.deleteCompendium();
      }
      throw error;
    }
    return pack;
  }
  if (p.pack) {
    const pack=game.packs.get(p.pack.dest);
    if (!pack || !packAllowed(pack)) throw new Error("受限合集不可写");
  }
  const options:Options={keepId:true,keepEmbeddedIds:true,...(p.pack && {pack:p.pack.dest})};
  if (p.mapping.template) {
    const actor=await matchActor(p.mapping.template);
    const {system,items}=actor.toObject();
    data={_id:p.id,name:actor.name,type:"npc",img:actor.img,system,items,folder:data.folder??null,
      prototypeToken:{actorLink:false,width:actor.prototypeToken.width,height:actor.prototypeToken.height,
        texture:{src:actor.prototypeToken.texture.src}},ownership:{default:0},
      flags:{[scope]:{source:p.id,matchedTemplate:actor.uuid}}};
    checkGM();
  }
  if (p.row.core?.afflictions?.length) {
    const system=(p.type==="Token"?(data.delta as Target|undefined)?.system:data.system) as Target|undefined;
    const survival=system?.survival as Vitals["survival"]|undefined;
    const now=Math.trunc(game.time?.worldTime??0);
    if (survival?.afflictions && Number.isSafeInteger(now)) survival.afflictions=survival.afflictions.map(a=>
      a.unit==="round"?a:{...a,next:now+a.next});
  }
  const hazard=data.type==="hazard"?(data.system as Target|undefined)?.hazard as Hazard|undefined:undefined;
  if (hazard?.spell) {
    try { usableHazard(hazard); }
    catch (error) {
      if (!(error instanceof LabError) || error.code!=="Blocked") throw error;
      hazard.spell="";
      p.notes.push("危害法术未获本世界治理许可，需 GM 核对");
    }
  }
  let saved:NativeDoc|undefined;
  if (p.parent && p.parent.type!=="Folder") {
    const parent=await lookup(p.parent.dest);
    if (!parent || parent.getFlag(scope,"source")!==p.parent.id || p.parent.mapping.action==="use" ||
        p.parent.mapping.template || parent.getFlag(scope,"matchedTemplate")) throw new Error("父文档非本批可附加来源，拒绝附加");
    checkGM();
    [saved]=await parent.createEmbeddedDocuments(p.type,[data],options);
  } else saved=await CONFIG[p.type].documentClass.create(data,options);
  if (!saved || saved.uuid!==p.dest || saved.getFlag(scope,"source")!==p.id) throw new Error("写入被取消或目标身份变化，请核对");
  return saved;
}
export async function removeIfUntouched(p:Plan,created:Native,original:string) {
  const live=await find(p);
  if (!live || await signature(live)!==original) return false;
  checkGM();
  if (!("getFlag" in live)) {
    if ("getFlag" in created || live.collection!==created.collection || live.index.size || live.folders.size) return false;
    await live.deleteCompendium();
    checkGM();
    const records={...game.settings.get(scope,packKey)};
    delete records[live.collection.split(".")[1]];
    await game.settings.set(scope,packKey,records);
  } else {
    if (!("getFlag" in created) || live.uuid!==created.uuid || live.getFlag(scope,"source")!==p.id) return false;
    const raw=live.toObject();
    if (live.documentName==="Actor" && !p.mapping.template && Array.isArray(raw.items) &&
          raw.items.some(item=>p.mapping.action!=="build" || !generatedBranch(item,p.id)) ||
        live.documentName==="Scene" && Array.isArray(raw.tokens) && raw.tokens.length) return false;
    await live.delete();
  }
  return !await find(p);
}
export function actual(doc:Native,plan:Plan):Snapshot|null {
  if (!("getFlag" in doc)) return null;
  const actor=doc.documentName==="Actor" ? game.actors.get(doc.id) : doc.actor;
  if (!actor || ["loot","hazard"].includes(actor.type) || (doc.documentName==="Actor" && actor.uuid!==doc.uuid)) return null;
  const s=actor.system;
  const d=s.build && character(actor);
  const source=plan.row.actor;
  const fixed=plan.mapping.action==="fixed" ||
    (plan.mapping.action==="create" && plan.row.kind==="Token" && plan.row.token?.linked===false);
  const restored=fixed && validBab(source?.stats.bab) && validBab(s.loadout?.bab);
  const {pp,gp,sp,cp}=s.wallet;
  const slots:Snapshot["slots"]=[];
  for (const [key,row] of Object.entries(s.spellSlots)) {
    const [job,n]=key.split("-"),level=Number(n);
    if (!isBook(job)) continue;
    slots.push({book:key,job,level,min:row.capacity-(level?row.spent.length:0),max:row.capacity,
      cl:d?casting(d,job,level).cl:s.battle.level});
  }
  const nonlethal=source?.stats.nonlethal;
  const body=stature(actor),boosts=timedAbilityBoosts(actor),pet=animal(s);
  const scores=d?.score??(pet?animalStats(pet,body,s,undefined,boosts).score:undefined);
  const score=(k:Ability)=>{
    if (scores) return scores[k]??null;
    const base=s.npcScores?.[k];
    if (base==null) return null;
    return Math.max(0,base+boosts[k]+(k==="str" || k==="dex"?body[k]:0)-(s.abilityDrain?.[k]??0));
  };
  return {hp:s.hp.value,max:s.hp.max,temp:s.hp.temp,nonlethal:nonlethal!=null && nonlethal>=0 && nonlethal<=1000000?
      s.nonlethal??null:null,ac:s.ac,touch:s.defenses.touch,flat:s.defenses.flat,cmb:s.attack?.cmb??null,
    attributes:{str:score("str"),dex:score("dex"),con:score("con"),int:score("int"),wis:score("wis"),cha:score("cha")},
    ...(source?.stats.attack!=null && {attack:s.attack?.base??null}),
    cmd:s.defenses.maneuver,fort:s.battle.fort,ref:s.battle.ref,will:s.battle.will,bab:d?.values.bab??(restored?s.loadout.bab:null),
    init:s.initiative,speed:s.speed,wealth:pp*1000+gp*100+sp*10+cp,slots};
}
