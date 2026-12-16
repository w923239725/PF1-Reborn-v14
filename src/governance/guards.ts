import { internalItemWrite } from "../economy/ledger";
import { checkGM, scope } from "../lab/authority";
import { internalPassage } from "../lab/passage";
import { internalRefund } from "../spells/consumable";
import { actorRefs, additions, itemRefs, restricted } from "./changes";
import { plain } from "./sources";

type Item=foundry.documents.Item;
type Actor=foundry.documents.Actor;
type Options={rebornReason?:string;rebornLedger?:boolean};
type Image={system?:Actor["system"];items?:{_id?:string;system?:Item["system"]}[]};
const audit=`flags.${scope}.governanceApproval`;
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
      const next=creating?current:project(current,data);
      return authorize(item,data,creating,options,userId,additions(creating?[]:itemRefs(current.system),itemRefs(next.system)));
    }));
    Hooks.on(creating?"preCreateActor":"preUpdateActor",(actor,data,options,userId)=>safeguard(()=>{
      if (!creating && !relevant(data)) return;
      const current:Image=actor.toObject();
      return authorize(actor,data,creating,options,userId,additions(creating?[]:refs(current),refs(creating?current:project(current,data))));
    }));
    Hooks.on(creating?"preCreateToken":"preUpdateToken",(token,data,options,userId)=>safeguard(()=>{
      if (creating && internalPassage(token,userId)) return;
      if (!creating && !Object.keys(data).some(k=>/^(?:==|-=)?(?:actorId|actorLink|delta)(?:\.|$)/.test(k))) return;
      const before={actorId:token.actorId,delta:token.toObject().delta};
      const next=creating?before:project(before,data);
      const origin=game.actors.get(next.actorId);
      const changed=creating || next.actorId!==before.actorId;
      const extra=changed?actorRefs({creature:origin?.system.creature}):[];
      // A sparse delta omits inherited spells. Compare against the complete synthetic actor.
      const image=(changed?origin:token.actor)?.toObject()??{};
      const delta=next.delta??{};
      return authorize(token,data,creating,options,userId,[...extra,...additions(refs(image),refs(project(image,delta)))]);
    }));
  }
  Hooks.on("preUpdateActorDelta",(doc,changes,options,userId)=>safeguard(()=>{
    if (!relevant(changes)) return;
    const actor=doc.syntheticActor;
    if (!actor) return false;
    const image=actor.toObject();
    return authorize(actor,changes,false,options,userId,additions(refs(image),refs(project(image,changes))));
  }));
}
