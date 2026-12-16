import { internalItemWrite } from "../economy/ledger";
import { checkGM, scope } from "../lab/authority";
import { internalPassage } from "../lab/passage";
import { internalRefund } from "../spells/consumable";
import { actorRefs, additions, itemRefs, restricted } from "./changes";
import { plain } from "./sources";
import { guardAddition, type Approval } from "../prereq/admission";

type Item=foundry.documents.Item;
type Actor=foundry.documents.Actor;
type Options=Approval & {rebornLedger?:boolean};
type Image={system?:Actor["system"];items?:{_id?:string;system?:Item["system"]}[]};
const audit=`flags.${scope}.governanceApproval`;
function hasReceipts(image:object):boolean {
  const flags=Reflect.get(image,"flags")?.[scope];
  if (flags && ["prereqApproval","auditMarks","governanceApproval"].some(key=>Object.hasOwn(flags,key))) return true;
  if (Object.keys(foundry.utils.flattenObject(image)).some(key=>
    /^(?:delta\.)?flags\.pf1-reborn\.(?:prereqApproval|auditMarks|governanceApproval)(?:\.|$)/.test(key.replace(/(^|\.)(?:==|-=)/g,"$1")))) return true;
  const items=Reflect.get(image,"items"),delta=Reflect.get(image,"delta");
  return (Array.isArray(items) && items.some(hasReceipts)) || (!!delta && typeof delta==="object" && hasReceipts(delta));
}
function checkCreation(image:object,data:object,userId:string) {
  if (!hasReceipts(image) && !hasReceipts(data)) return;
  checkGM();
  if (game.user.id!==userId) throw Error("Mismatched receipt writer");
}
function enabledId(before:{enabled?:boolean;contentId?:string}|undefined,after:{enabled?:boolean;contentId?:string}|undefined) {
  return before?.enabled===false && after?.enabled===true ? after.contentId??before.contentId : undefined;
}
function incoming(before:Image,after:Image,changes:ReturnType<typeof additions>) {
  const choices=after.system?.build?.steps.flatMap((s,i)=>s.choice && before.system?.build?.steps[i]?.choice!==s.choice?[s.choice]:[])??[];
  if (before.items?.length && after.items?.length) {
    const previous=new Map(before.items.map(item=>[item._id,item.system]));
    for (const item of after.items) {
      const id=item._id && enabledId(previous.get(item._id),item.system);
      if (id) choices.push(id);
    }
  }
  return [...choices,...changes.flatMap(r=>r.contentId?[r.contentId]:[])];
}
function refs(image:Image) {
  return [...actorRefs(image.system??{}),...(image.items??[]).flatMap(i=>itemRefs(i.system??{}).map(r=>
    ({...r,use:`${i._id??"new"}:${r.use}`})))];
}
function project<T extends object>(base:T,changes:object) {
  return foundry.utils.mergeObject(base,foundry.utils.expandObject(changes),{inplace:false,applyOperators:true});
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
  .some(k=>/^(?:items(?:\.|$)|system$|system\.(?:build|spellSlots|creature)(?:\.|$))/.test(k.replace(/(?:==|-=)/g,"")));
export function initGuards() {
  for (const creating of [true,false]) {
    Hooks.on(creating?"preCreateItem":"preUpdateItem",(item,data,options,userId)=>safeguard(()=>{
      if (internalItemWrite(item,options) || !creating && internalRefund(item,data,options.rebornRefund,userId)) return;
      const current=item.toObject();
      if (creating) checkCreation(current,data,userId);
      const next=creating?current:project(current,data);
      const changes=additions(creating?[]:itemRefs(current.system),itemRefs(next.system));
      if (authorize(item,data,creating,options,userId,changes)===false) return false;
      const enabled=!creating && enabledId(current.system,next.system);
      if (item.parent && (changes.length || enabled)) return guardAddition(item.parent,item,data,creating,
        [...(enabled?[enabled]:[]),...changes.flatMap(r=>r.contentId?[r.contentId]:[])],options,userId);
    }));
    Hooks.on(creating?"preCreateActor":"preUpdateActor",(actor,data,options,userId)=>safeguard(()=>{
      if (!creating && !relevant(data)) return;
      const current:Image=actor.toObject();
      if (creating) checkCreation(current,data,userId);
      const next=creating?current:project(current,data);
      const changes=additions(creating?[]:refs(current),refs(next));
      if (authorize(actor,data,creating,options,userId,changes)===false) return false;
      const ids=incoming(creating?{}:current,next,changes);
      if (ids.length) return guardAddition(actor,actor,data,creating,ids,options,userId,next.system?.build);
    }));
    Hooks.on(creating?"preCreateToken":"preUpdateToken",(token,data,options,userId)=>safeguard(()=>{
      if (creating && internalPassage(token,userId)) return;
      if (!creating && !Object.keys(data).some(k=>/^(?:==|-=)?(?:actorId|actorLink|delta)(?:\.|$)/.test(k))) return;
      const {delta:stored,flags}=token.toObject();
      const before={actorId:token.actorId,delta:stored,flags};
      if (creating) checkCreation(before,data,userId);
      const next=creating?before:project(before,data);
      const origin=game.actors.get(next.actorId);
      const changed=creating || next.actorId!==before.actorId;
      const extra=changed?actorRefs({creature:origin?.system.creature}):[];
      // A sparse delta omits inherited spells. Compare against the complete synthetic actor.
      const actor=changed?origin:token.actor;
      const image=actor?.toObject()??{};
      const delta=next.delta??{};
      const merged:Image=project(image,delta);
      const changes=additions(refs(image),refs(merged));
      if (authorize(token,data,creating,options,userId,[...extra,...changes])===false) return false;
      const ids=incoming(image,merged,changes);
      if (actor && ids.length) return guardAddition(actor,null,data,creating,ids,options,userId,merged.system?.build);
    }));
  }
  Hooks.on("preUpdateActorDelta",(doc,changes,options,userId)=>safeguard(()=>{
    if (!relevant(changes)) return;
    const actor=doc.syntheticActor;
    if (!actor) return false;
    const image=actor.toObject();
    const next=project(image,changes);
    const added=additions(refs(image),refs(next));
    if (authorize(actor,changes,false,options,userId,added)===false) return false;
    const ids=incoming(image,next,added);
    if (ids.length) return guardAddition(actor,null,changes,false,ids,options,userId,next.system.build);
  }));
}
