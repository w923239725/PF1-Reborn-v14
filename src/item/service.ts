import { z } from "zod";
import { designated, stamp } from "../character/actor";
import { sealedLocaleItem } from "../content/actor-locale";
import { canEquip } from "../content/crb2/gear";
import { featureGroup, features } from "../content/ordering";
import { commitInTurn, ensureSettled, equal, inventoryBlocked } from "../economy/ledger";
import { additions, approval, itemRefs } from "../governance/changes";
import { decision } from "../governance/policy";
import { currentEntry, extension, visibleSource } from "../governance/registry";
import { requireDirector, scope, writerEpoch } from "../lab/authority";
import { pending } from "../lab/battle-state";
import { limitedGear } from "../lab/capacity";
import { LabError } from "../lab/settlement";
import { digest } from "../lab/stamp";
import { turnWrite } from "../lab/turn";
import { disclosed } from "../library";
import { admit } from "../prereq/admission";
import { context } from "../prereq/context";
import { compatible, deviceOnly } from "../rules/technique";
import { buffEnd } from "../sheet/buff-duration";
import { packing, packingFlag } from "../sheet/inventory-packing";
import { byId } from "../spells/catalog";
import { confirm } from "../spells/display";
import { encounterEpoch, registerRequest, sendRequest, type Review } from "../ux/requests";
import { say } from "../ux/settings";
import { buffSpells } from "./buff";
import { safeText } from "./changes";
import type { ItemEdit } from "./contract";
import { detailSchema, matchesItemType } from "./details";

type Item=foundry.documents.Item;
const edit=z.strictObject({
  name:safeText(256).refine(s=>!!s.trim() && !/\p{C}/u.test(s)),summary:safeText(8000),details:detailSchema,
  enabled:z.boolean().optional(),gear:z.strictObject({
    quantity:z.int().min(0).max(1000000),price:z.int().min(0).max(1e11),weight:z.number().min(0).max(1e6),
    carried:z.boolean(),equipped:z.boolean(),defense:z.int().min(0).max(99),dexCap:z.int().min(-1).max(99),
    penalty:z.int().min(0).max(99),restrictive:z.boolean(),heavy:z.boolean()
  }).optional()
});
const id=z.string().regex(/^[a-zA-Z0-9]{16}$/);
const request=z.strictObject({actor:id,item:id,revision:z.string().length(64),edit});
const blocked=()=>new LabError("Blocked");
const conflict=()=>new LabError("Conflict");
const active=new WeakSet<Item>();
export function editingDetails(item:Item) {return active.has(item);}
function authorized(i:Item,user:LabUser) {
  const s=i.system,a=i.parent;
  if (!game.ready || sealedLocaleItem(i) || !i.visible || !i.testUserPermission(user,"OBSERVER") ||
      s.reserved || i.getFlag(scope,"locked") || Reflect.get(i,"pack") || Reflect.get(s,"private") || Reflect.get(s,"secret")) return false;
  if (!a) return user===game.user && designated() && i.isOwner && [...game.items].includes(i);
  if (a.isToken || a.items.get(i.id)!==i || game.actors.get(a.id)!==a || !a.visible ||
      !a.testUserPermission(user,"OWNER") || a.system.venue==="market" || a.type==="hazard") return false;
  return user.isGM?user===game.user && designated() && i.isOwner:
    a.type==="character" && !a.system.masterLink && !a.system.bond && disclosed(a,user);
}
function revision(i:Item) {
  return digest([i.uuid,i._stats.modifiedTime,i.name,i.toObject().system,i.parent && [stamp(i.parent),packingFlag(i.parent)],
    writerEpoch(),encounterEpoch()]);
}
function prepare(i:Item,v:ItemEdit,user:LabUser) {
  const s=i.system,a=i.parent,d=structuredClone(v.details);
  const gear=i.type==="gear",type=d.category;
  if (gear!==!!v.gear || !matchesItemType(i.type,type)) throw new LabError("Invalid");
  if (!authorized(i,user) || !authorized(i,game.user) || [...game.combats].some(c=>pending(c) ||
      c.started && a && c.turns.some(t=>t.actor===a))) throw blocked();
  const patch:Record<string,unknown> & {"system.==technique"?:Item["system"]["technique"]}={
    name:v.name.trim(),"system.summary":v.summary};
  if (gear && v.gear) {
    const g=v.gear,kind=type==="armor" || type==="shield"?type:"gear";
    if (s.product && (s.kind!==kind || !equal(s.quantity,g.quantity) || g.price!==s.price || g.weight!==s.weight) ||
        limitedGear(i) && g.quantity!==1 || g.equipped && (!a || !canEquip(a,i.id,{...s,...g,kind,details:d}))) throw blocked();
    if (a) {
      const links=packing([...a.items].filter(item=>item.type==="gear"),packingFlag(a));
      if ((links.parents.has(i.id) || links.children.has(i.id)) && (g.equipped || g.carried!==s.carried ||
          g.quantity!==s.quantity || kind!==s.kind || links.children.has(i.id) && type!=="container")) throw blocked();
    }
    for (const [key,value] of Object.entries({...g,kind})) patch[`system.${key}`]=value;
  }
  if (!gear && v.enabled!==undefined) patch["system.enabled"]=v.enabled;
  if (i.type==="feat" && d.subType && d.subType!==(s.details?.subType??featureGroup(i))) {
    if (s.contentId || d.subType!=="template" && !features.some(k=>k===d.subType)) throw blocked();
    patch["system.featureKind"]=d.subType==="template"?"other":d.subType;
  }
  if (type==="buff") {
    if (d.spell && !buffSpells.has(d.spell)) throw blocked();
    const end=buffEnd(d.duration);
    const until=v.enabled===false?undefined:s.enabled===false || s.details?.duration!==d.duration?
      end:s.details?.expiresAt;
    delete d.expiresAt;
    if (until!=null) d.expiresAt=until;
  } else if (d.expiresAt!=null) throw blocked();
  const check=decision(undefined,undefined,user);
  if (!visibleSource(s,check,user) || check(s).reason || decision()(s).reason) throw blocked();
  for (const spell of [d.spell,...(d.actions??[]).map(action=>action.technique.spell)]) {
    if (!spell) continue;
    const ext=extension(spell);
    if (!byId.has(spell) || check({contentId:spell}).reason || decision()({contentId:spell}).reason ||
        ext && [...game.users.values()].some(reader=>(i.testUserPermission(reader,"OBSERVER") || reader===user) &&
          !currentEntry(ext,decision(undefined,undefined,reader),reader))) throw blocked();
  }
  const selected=d.actions?.[d.activeAction??0]?.technique;
  const projected={type:i.type,system:{kind:type==="armor" || type==="shield"?type:"gear"}};
  if (selected && compatible(projected,selected.template) && !deviceOnly(i)) {
    if (gear && selected.uses && v.gear?.quantity!==1) throw blocked();
    patch["system.==technique"]=selected;
  } else if ((d.actions!==undefined || s.details?.actions?.length) && s.technique && !deviceOnly(i)) patch["system.==technique"]=null;
  patch["system.==details"]=d;
  return patch;
}
async function apply(i:Item,v:ItemEdit,expected:string,review?:Review) {
  const verify=()=>{
    requireDirector();review?.verify();
    if (revision(i)!==expected || active.has(i)) throw conflict();
    return prepare(i,v,review?.user??game.user);
  };
  const patch=verify(),a=i.parent;
  if (review && !await confirm(say("核验条目修改","Review item changes"),
    `${review.user.name} · ${a?.name} · ${i.name} → ${v.name}\n${JSON.stringify(v,null,2)}`)) return;
  const next={...i.system,details:v.details,quantity:v.gear?.quantity??i.system.quantity,
    technique:Object.hasOwn(patch,"system.==technique")?patch["system.==technique"]:i.system.technique};
  const refs=additions(itemRefs(i.system),itemRefs(next)),policy=await approval(refs);
  if (!policy) return;
  const ids=refs.flatMap(r=>r.contentId?[r.contentId]:[]);
  if (v.enabled && i.system.enabled===false && i.system.contentId) ids.push(i.system.contentId);
  await admit(a??undefined,ids,a?context(a):null,async permit=>{
    await turnWrite(async()=>{
      if (i.type==="gear") await ensureSettled();
      const validate=()=>{
        if (!equal(patch,verify()) || a && i.type==="gear" && inventoryBlocked(a)) throw conflict();
      };
      validate();
      if (review) {
        await commitInTurn("routine",review.message.id,()=>({summary:`${v.name} · ${review.user.name}`,steps:[],validateStep:validate}));
        validate();
      }
      active.add(i);
      try {
        if (!await i.update({...patch},{...policy,...permit}) || a && a.items.get(i.id)!==i) throw new LabError("Uncertain");
        for (const [path,value] of Object.entries(patch)) {
          const actual=path==="name"?i.name:Reflect.get(i.system,path.replace(/^system\.(==)?/,""));
          if (!equal(value,actual)) throw new LabError("Uncertain");
        }
      } finally {active.delete(i);}
    });
  });
}
export function itemEditor(item:Item,editable:boolean) {
  const user=game.user;
  const mode=!editable || !authorized(item,user)?"read" as const:user.isGM?"direct" as const:"review" as const;
  const before=mode==="read"?"":revision(item);
  return {mode,save:async(value:ItemEdit)=>{
    if (mode==="read" || game.user!==user || !authorized(item,user)) throw blocked();
    if (revision(item)!==before) throw conflict();
    const data=edit.parse(value);
    if (data.details.category==="buff") buffEnd(data.details.duration);
    if (mode==="direct") return apply(item,data,before);
    const payload=request.parse({actor:item.parent?.id,item:item.id,revision:before,edit:data});
    await sendRequest("edit-item",payload,`${item.parent?.name} · ${item.name} → ${data.name}`);
  }};
}
export function initItemEdits() {
  registerRequest("edit-item",async(raw,review)=>{
    const data=request.parse(raw),i=game.actors.get(data.actor)?.items.get(data.item);
    if (!i || !review.manual) throw blocked();
    await apply(i,data.edit,data.revision,review);
  },false);
}
