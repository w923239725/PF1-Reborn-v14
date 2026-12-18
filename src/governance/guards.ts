import { equal, internalItemWrite } from "../economy/ledger";
import { classEntries } from "./registry";
import { selection } from "../character/specialization";
import { derive } from "../character/rules";
import { checkGM, requireDirector, scope } from "../lab/authority";
import { internalPassage } from "../lab/passage";
import { internalRefund } from "../spells/consumable";
import { actorRefs, additions, itemRefs, restricted } from "./changes";
import { plain } from "./sources";
import { guardAddition, type Approval } from "../prereq/admission";
import { projectedEnabled } from "../prereq/context";
import { fxPreset, spellFx } from "../qol/fx";
import { loadout } from "../rules/loadout";
import { arraySchema, emptyDefense } from "../defense/model";
import { formSchema, masterSchema } from "../core/types";
import { deriveLink, internalLink } from "../core/followers";
import { guardFormFlags } from "../forms/authority";
import { matchesItemType, validateDetails } from "../item/details";

type Item=foundry.documents.Item;
type Actor=foundry.documents.Actor;
type Options=Approval & {rebornLedger?:boolean};
type Row={_id?:string;type?:string;system?:Partial<Item["system"]>};
type Image={system?:Actor["system"];items?:Row[];ownership?:Record<string,number|undefined>};
const audit=`flags.${scope}.governanceApproval`;
function hasReceipts(image:object):boolean {
  const flags=Reflect.get(image,"flags")?.[scope];
  if (flags && ["prereqApproval","auditMarks","governanceApproval","virtualShop","virtualSold","tradeGood","packing","packDrops"].some(key=>Object.hasOwn(flags,key))) return true;
  if (Object.keys(foundry.utils.flattenObject(image)).some(key=>
    /^(?:delta\.)?flags\.pf1-reborn\.(?:prereqApproval|auditMarks|governanceApproval|virtualShop|virtualSold|tradeGood|packing|packDrops)(?:\.|$)/.test(key.replace(/(^|\.)(?:==|-=)/g,"$1")))) return true;
  const items=Reflect.get(image,"items"),delta=Reflect.get(image,"delta");
  return (Array.isArray(items) && items.some(hasReceipts)) || (!!delta && typeof delta==="object" && hasReceipts(delta));
}
function sealed(row:object) {
  const system=Reflect.get(row,"system");
  return system?.identified===false || !!system?.seal || Reflect.get(row,"system.identified")===false || !!Reflect.get(row,"system.seal");
}
function checkCreation(image:object,data:object,userId:string) {
  for (const input of [image,data]) {
    if (Object.keys(foundry.utils.flattenObject(input)).some(k=>
      /^(?:delta\.|prototypeToken\.)?flags\.pf1-reborn\.(?:packing|packDrops)(?:\.|$)/.test(k.replace(/(^|\.)(?:==|-=)/g,"$1"))))
      throw Error("Cannot copy an active pack assignment");
    const rows=Reflect.get(input,"items");
    if (sealed(input) || Array.isArray(rows) && rows.some(sealed))
      throw Error("Sealed items must be issued by the GM ledger");
  }
  if (!hasReceipts(image) && !hasReceipts(data)) return;
  checkGM();
  if (game.user.id!==userId) throw Error("Mismatched receipt writer");
}
function enabledId(before:{enabled?:boolean;contentId?:string}|undefined,after:{enabled?:boolean;contentId?:string}|undefined) {
  return before?.enabled===false && projectedEnabled(after?.enabled) ? after?.contentId??before.contentId : undefined;
}
function incoming(actor:Actor,doc:Actor|null,data:object,creating:boolean,options:Options,userId:string,
                  before:Image,after:Image,changes:ReturnType<typeof additions>) {
  const build=after.system?.build;
  if (build?.steps.some(step=>step.specializations!==undefined) && !equal(before.system?.build,build)) {
    if (build.steps.some(step=>step.specializations!==undefined && !Array.isArray(step.specializations))) throw Error("Invalid class selection");
    derive(build);
    for (const [i,step] of build.steps.entries()) {
      if (!step.specializations?.length) continue;
      const old=before.system?.build?.steps[i];
      if (old?.job===step.job && equal(old.specializations,step.specializations)) continue;
      const rank=build.steps.slice(0,i+1).filter(s=>s.job===step.job).length;
      const valid=classEntries(step.job,rank);
      for (const choice of step.specializations) {
        if (!valid.some(e=>e.contentId===choice.contentId && equal(selection(e),choice))) throw Error("Invalid class selection");
      }
    }
  }
  const choices=after.system?.build?.steps.flatMap((s,i)=>s.choice && before.system?.build?.steps[i]?.choice!==s.choice?[s.choice]:[])??[];
  const embedded=new Set<string>();
  for (const r of changes) if (r.contentId) {
    if (r.embedded) embedded.add(r.contentId);
    else choices.push(r.contentId);
  }
  if (before.items?.length && after.items?.length) {
    const previous=new Map(before.items.map(item=>[item._id,item.system]));
    for (const item of after.items) {
      const id=item._id && enabledId(previous.get(item._id),item.system);
      if (id) embedded.add(id);
    }
  }
  if (choices.length || embedded.size) return guardAddition(actor,doc,data,creating,[...choices,...embedded],
    options,userId,after.system?.build,{items:after.items,embedded});
}
function refs(image:Image) {
  return [...actorRefs(image.system??{}),...(image.items??[]).flatMap(i=>itemRefs(i.system??{}).map(r=>
    ({...r,use:`${i._id??"new"}:${r.use}`,embedded:true as const})))];
}
function project<T extends object>(base:T,changes:object) {
  return foundry.utils.mergeObject(base,foundry.utils.expandObject(changes),{inplace:false,applyOperators:true});
}

function operation(data:object,key:string) {
  const matches=[key,`==${key}`,`-=${key}`].filter(k=>Object.hasOwn(data,k));
  if (matches.length>1) throw Error(`Conflicting ${key} operations`);
  return matches[0];
}
// V14 consumes nested operators even when replacing an array. Use the pre-merge
// rows so that -=enabled and ==system run against the corresponding item by ID.
function projectImage(base:Image,changes:object,sparse:boolean,rawDelta?:unknown):Image {
  const patch={...foundry.utils.expandObject(changes)};
  // A null ActorDelta.system inherits the entire base system, including its defenses.
  if (sparse) {
    const key=operation(patch,"system");
    if (key && patch[key]===null) delete patch[key];
  }
  const after=foundry.utils.mergeObject(base,patch,{inplace:false,applyOperators:true});
  const source=rawDelta && typeof rawDelta==="object" && operation(rawDelta,"items")?rawDelta:patch;
  const op=operation(source,"items");
  if (!op) return after;
  if (op==="-=items") return {...after,items:[]};
  const replace=op==="==items";
  const updates:unknown=Reflect.get(source,op);
  if (!Array.isArray(updates)) throw Error("Expected embedded item rows");
  const previous=new Map((base.items??[]).map(row=>[row._id,row]));
  const rows:Row[]=[];
  const touched=new Set<string>();
  for (const update of updates) {
    if (!update || typeof update!=="object" || Array.isArray(update)) throw Error("Invalid embedded update");
    const fields=foundry.utils.expandObject(update);
    if (Object.hasOwn(fields,"==_id") || Object.hasOwn(fields,"-=_id")) throw Error("Cannot replace an embedded ID");
    const id=fields._id;
    if (id!==undefined && typeof id!=="string") throw Error("Invalid embedded ID");
    if (id) {
      if (touched.has(id)) throw Error("Duplicate embedded update");
      touched.add(id);
    }
    const prior=id?previous.get(id):undefined;
    const row:Row=foundry.utils.mergeObject(prior??{},fields,{inplace:false,applyOperators:true});
    // An actor's replacement record defaults enabled to true. A delta or a
    // name/summary edit inherits the old flag unless it explicitly removes it.
    const systemOp=operation(fields,"system");
    const system=systemOp && fields[systemOp];
    const record=system && typeof system==="object"?system:{};
    const identity=operation(record,"contentId");
    const full=replace || !sparse && (identity==="contentId" || identity==="==contentId");
    if (full && row.system && !operation(record,"enabled") && systemOp!=="==system")
      row.system={...row.system,enabled:true};
    if ((sealed(row) || prior && sealed(prior)) && (!prior || row.system?.seal!==prior.system?.seal ||
        row.system?.identified!==prior.system?.identified)) throw Error("Cannot transfer a sealed item");
    rows.push(row);
  }
  if (sparse && !replace) for (const row of base.items??[]) {
    if (row._id && !touched.has(row._id)) rows.push(row);
  }
  return {...after,items:rows};
}
function checkPresentation(image:Image,before:Image,userId:string,linkWrite=false) {
  const link=image.system?.masterLink;
  if (link) masterSchema.parse(link);
  if (!linkWrite && JSON.stringify(link??null)!==JSON.stringify(before.system?.masterLink??null))
    throw Error("Use follower binding");
  const form=image.system?.activePolymorph;
  if (form) formSchema.parse(form);
  if (JSON.stringify(form??null)!==JSON.stringify(before.system?.activePolymorph??null)) {
    requireDirector();
    if (userId!==game.user.id) throw Error("Mismatched form writer");
  }
  const read=(raw:unknown)=>arraySchema.parse(raw===undefined?emptyDefense:raw);
  const next=read(image.system?.defenseArray);
  const previous=read(before.system?.defenseArray);
  if (JSON.stringify(next)!==JSON.stringify(previous)) {
    requireDirector();
    if (game.user.id!==userId) throw Error("Mismatched defense writer");
  }
  if (image.system?.spellFx!==undefined) spellFx.parse(image.system.spellFx);
  if (image.system?.loadout?.profiles?.some(p=>p.fxPreset!==undefined)) loadout.parse(image.system.loadout);
  const prior=new Map((before.items??[]).map(i=>[i._id,i]));
  for (const i of image.items??[]) {
    if (i.system?.fxPreset!=null) fxPreset.parse(i.system.fxPreset);
    const old=i._id?prior.get(i._id):undefined;
    const details=i.system?.details;
    if (!equal(old?.system?.details??null,details??null) || details && old?.type!==i.type) {
      requireDirector();
      if (game.user.id!==userId || details!=null && !matchesItemType(i.type,validateDetails(details).category))
        throw Error("Invalid embedded item details");
    }
  }
  if (before.items?.some(i=>i.system?.details && !image.items?.some(row=>row._id===i._id))) {
    requireDirector();
    if (game.user.id!==userId) throw Error("Mismatched item writer");
  }
}
function safeguard(run:()=>false|void) {
  try {return run();}
  catch (error) {
    console.warn("PF1 Reborn | Content write not verified",error);
    ui.notifications.warn(game.i18n.lang==="cn"?"无法确认资源许可，已取消。":"Content authorization failed.");
    return false;
  }
}
function authorize(doc:Actor|Item|LabToken,data:object,creating:boolean,options:Options,userId:string,
  changes:ReturnType<typeof additions>) {
  const blocked=restricted(changes);
  if (!blocked.length) return;
  const reason=plain.safeParse(options.rebornReason);
  if (!reason.success || blocked.some(r=>r.missingSource) || userId!==game.user.id || !game.user.isGM) {
    ui.notifications.warn(blocked[0].reason);
    return false;
  }
  checkGM();
  const prior=creating?[]:doc.getFlag(scope,"governanceApproval");
  const records=[...(Array.isArray(prior)?prior:[]),{gm:userId,at:Date.now(),reason:reason.data,resources:blocked}];
  if (creating) doc.updateSource({[audit]:records});
  else foundry.utils.setProperty(data,audit,records);
}
const relevant=(data:object)=>Object.keys(foundry.utils.flattenObject(data))
  .some(k=>/^(?:==|-=)system(?:\.|$)/.test(k) ||
    /^(?:items(?:\.|$)|system$|system\.(?:build|spellSlots|creature|loadout|spellFx|defenseArray|masterLink|activePolymorph|venue|hazard|hazardKey)(?:\.|$))/.test(k.replace(/(?:==|-=)/g,"")));
function formFlags(fields:string[],creating:boolean) {
  return fields.some(k=>
    !creating && (k==="flags" || k===`flags.${scope}`) ||
    /^(?:==|-=)flags(?:\.|$)|^flags\.(?:==|-=)pf1-reborn(?:\.|$)/.test(k) ||
    /^flags\.pf1-reborn\.(?:formPending|polymorph|bodyReceipt|formBackup)(?:\.|$)/.test(k.replace(/(?:==|-=)/g,"")));
}
function sealedOwnership(ownership:Image["ownership"]) {
  return ownership?.default===0 && Object.entries(ownership).every(([id,level])=>
    level===0 || game.users.get(id)?.role===CONST.USER_ROLES.GAMEMASTER);
}
function emptyDelta(delta:object|null|undefined) {
  return delta==null || Object.entries(delta).every(([key,value])=>
    key==="_id" || value==null || typeof value==="object" && !Object.keys(value).length);
}
function specialToken(base:Actor|undefined,image:Image,hidden:boolean,userId:string,delta:object|null|undefined) {
  if (base?.type==="loot" && image.system?.venue!=="loot") throw Error("Invalid loot container");
  if (base?.type!=="hazard") return;
  requireDirector();
  if (userId!==game.user.id || hidden!==true || !emptyDelta(delta) || !sealedOwnership(image.ownership) ||
      image.system?.secret!==true || image.system.hazard!=null ||
      image.system.hazardKey!==base.system.hazardKey) throw Error("Unsealed hazard token");
}
export function initGuards() {
  for (const creating of [true,false]) {
    Hooks.on(creating?"preCreateItem":"preUpdateItem",(item,data,options,userId)=>safeguard(()=>{
      if (internalItemWrite(item,options) || !creating && internalRefund(item,data,options.rebornRefund,userId)) return;
      const current=item.toObject();
      if (creating) checkCreation(current,data,userId);
      const next=creating?current:project(current,data);
      const preset=Reflect.get(next.system,"fxPreset");
      if (preset!=null) fxPreset.parse(preset);
      const changes=additions(creating?[]:itemRefs(current.system),itemRefs(next.system));
      if (authorize(item,data,creating,options,userId,changes)===false) return false;
      const enabled=!creating && enabledId(current.system,next.system);
      if (item.parent && (changes.length || enabled)) return guardAddition(item.parent,item,data,creating,
        [...(enabled?[enabled]:[]),...changes.flatMap(r=>r.contentId?[r.contentId]:[])],options,userId);
    }));
    Hooks.on(creating?"preCreateActor":"preUpdateActor",(actor,data,options,userId)=>safeguard(()=>{
      const snapshot=creating?actor.toObject():undefined;
      const fields=Object.keys(foundry.utils.flattenObject(data));
      if (snapshot) fields.push(...Object.keys(foundry.utils.flattenObject(snapshot)));
      if (!creating && Reflect.get(data,"prototypeToken")===null) fields.push("==prototypeToken");
      guardFormFlags(fields,userId,creating?actor:undefined);
      if (fields.some(k=>/^prototypeToken\.flags\.pf1-reborn\.(?:formPending|polymorph|bodyReceipt|formBackup)(?:\.|$)/.test(k.replace(/(?:==|-=)/g,""))))
        throw Error("Cannot store form receipts on a prototype");
      if (formFlags(fields,creating)) {
        requireDirector();
        if (creating || game.user.id!==userId) throw Error("Cannot transfer a form receipt");
      }
      if (!creating && actor.type!=="hazard" && !relevant(data)) return;
      const current:Image=snapshot??actor.toObject();
      if (creating) checkCreation(current,data,userId);
      const next=creating?current:projectImage(current,data,false);
      if (actor.type==="loot" && next.system?.venue!=="loot") throw Error("Invalid loot container");
      if (actor.type==="hazard") {
        requireDirector();
        if (game.user.id!==userId || next.system?.hazard!=null || next.system?.secret!==true ||
            !/^[a-zA-Z0-9]{32}$/.test(next.system.hazardKey) || !sealedOwnership(next.ownership))
          throw Error("Unsealed hazard");
      }
      const link=next.system?.masterLink;
      if (creating && link) {
        requireDirector();
        const master=game.actors.get(link.master);
        if (actor.type!=="npc" || !master || master.type!=="character" || master.isToken || master.system.masterLink || master.system.bond ||
            next.system?.build || next.system?.bond || next.system?.venue!=="none" ||
            JSON.stringify(masterSchema.parse(link))!==JSON.stringify(deriveLink(master,link))) throw Error("Invalid follower");
      }
      checkPresentation(next,creating?{}:current,userId,creating?!!link:internalLink(actor,link,userId));
      const changes=additions(creating?[]:refs(current),refs(next));
      if (authorize(actor,data,creating,options,userId,changes)===false) return false;
      return incoming(actor,actor,data,creating,options,userId,creating?{}:current,next,changes);
    }));
    Hooks.on(creating?"preCreateToken":"preUpdateToken",(token,data,options,userId)=>safeguard(()=>{
      if (creating && internalPassage(token,userId)) return;
      const hazard=token.actor?.type==="hazard" || token.baseActor?.type==="hazard";
      const fields=Object.keys(foundry.utils.flattenObject(data));
      if (creating) fields.push(...Object.keys(foundry.utils.flattenObject(token.toObject())));
      if (!creating && Reflect.get(data,"delta")===null) fields.push("==delta");
      guardFormFlags(fields,userId,creating?token:undefined);
      if (formFlags(fields,creating)) {
        if (creating || userId!==game.user.id) throw Error("Cannot transfer a form receipt");
        requireDirector();
      }
      if (hazard) {
        requireDirector();
        if (game.user.id!==userId) throw Error("Mismatched hazard writer");
        // v14 PrototypeToken has no hidden field. Hide the new document before it is saved.
        if (creating && !token.hidden) token.updateSource({hidden:true});
      }
      if (!creating && !hazard && !Object.keys(data).some(k=>/^(?:==|-=)?(?:actorId|actorLink|delta)(?:\.|$)/.test(k))) return;
      const {delta:stored,flags,hidden}=token.toObject();
      const before={actorId:token.actorId,actorLink:token.actorLink,delta:stored,flags,hidden:hidden??token.hidden};
      if (creating) checkCreation(before,data,userId);
      const patch=creating?{}:foundry.utils.expandObject(data);
      const deltaKey=operation(patch,"delta");
      const next=creating?before:foundry.utils.mergeObject(before,patch,{inplace:false,applyOperators:true});
      const origin=game.actors.get(next.actorId);
      const changed=creating || next.actorId!==before.actorId;
      const extra=changed?actorRefs({creature:origin?.system.creature}):[];
      // Deleting an override reveals the base value, not the previous synthetic value.
      const actor=changed?origin:token.actor;
      const image=(creating?origin:token.actor)?.toObject()??{};
      const base=origin?.toObject()??{};
      const special=origin?.type==="hazard" || origin?.type==="loot";
      const overlay=next.actorLink && !special?base:projectImage(base,next.delta??{},true,deltaKey && patch[deltaKey]);
      if (special) specialToken(origin,overlay,next.hidden,userId,next.delta);
      const merged=next.actorLink?base:overlay;
      checkPresentation(merged,image,userId);
      const changes=additions(refs(image),refs(merged));
      if (authorize(token,data,creating,options,userId,[...extra,...changes])===false) return false;
      if (actor) return incoming(actor,null,data,creating,options,userId,image,merged,changes);
    }));
  }
  Hooks.on("preUpdateActorDelta",(doc,changes,options,userId)=>safeguard(()=>{
    guardFormFlags(Object.keys(foundry.utils.flattenObject(changes)),userId);
    const actor=doc.syntheticActor;
    if (actor?.type!=="hazard" && doc.parent?.baseActor?.type!=="hazard" && !relevant(changes)) return;
    if (!actor) return false;
    const image=actor.toObject();
    const patch=foundry.utils.expandObject(changes);
    const delta=foundry.utils.mergeObject(doc.toObject(),patch,{inplace:false,applyOperators:true});
    const next=projectImage(doc.parent?.baseActor?.toObject()??{},delta,true,patch);
    specialToken(doc.parent?.baseActor??actor,next,doc.parent?.hidden,userId,delta);
    checkPresentation(next,image,userId);
    const added=additions(refs(image),refs(next));
    if (authorize(actor,changes,false,options,userId,added)===false) return false;
    return incoming(actor,null,changes,false,options,userId,image,next,added);
  }));
}
