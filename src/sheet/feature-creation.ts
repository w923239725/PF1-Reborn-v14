import { z } from "zod";
import { guard, stamp, type Actor } from "../character/actor";
import { groups } from "../character/branches";
import { abilities } from "../character/rules";
import { rolls } from "../character/house";
import { safeContentText, type Entry } from "../content/catalog";
import { approval, itemRefs } from "../governance/changes";
import { decision, readPolicy } from "../governance/policy";
import { currentEntry, resources, sourceOf, type Extension } from "../governance/registry";
import { baseDetails, validateDetails } from "../item/details";
import { changeTypes } from "../item/contract";
import { commitInTurn, equal } from "../economy/ledger";
import { requireDirector } from "../lab/authority";
import { LabError } from "../lab/settlement";
import { digest } from "../lab/stamp";
import { turnWrite } from "../lab/turn";
import { disclosed } from "../library";
import { admit } from "../prereq/admission";
import { context } from "../prereq/context";
import { confirm } from "../spells/display";
import { playMode } from "../ux/exploration";
import { encounterEpoch, registerRequest, sendRequest, type Review } from "../ux/requests";
import { say } from "../ux/settings";
import { buffEnd, buffGroups, buffPreset } from "./buff-duration";
import type { SheetContext } from "./contract";

export const sections=[
  ["classFeat","职业特性","Class features"],["feat","专长","Feats"],["trait","特征","Traits"],
  ["racial","种族特性","Racial features"],["template","模板","Templates"],["other","杂项","Other"]
] as const;
export type Section=typeof sections[number][0];
type Resource=Entry|Extension;
const section=z.enum(sections.map(([id])=>id));
const name=z.string().trim().min(1).max(160).refine(s=>safeContentText(s) && !/[\r\n\t]/.test(s));
const summary=z.string().max(8000).refine(safeContentText);
const change=z.strictObject({target:z.enum(rolls),type:z.enum(changeTypes),amount:z.int().min(-999).max(999)});
const custom={name,summary,changes:z.array(change).max(8)};
const base=z.string().min(1).max(128).optional();
const creation=z.discriminatedUnion("kind",[
  z.strictObject({kind:z.literal("feature"),section,base,edit:z.strictObject({...custom,
    maximum:z.int().min(0).max(999),prerequisites:z.string().max(500).refine(safeContentText)}).optional()}),
  z.strictObject({kind:z.literal("buff"),base,edit:z.strictObject({...custom,level:z.int().min(1).max(20),
    group:z.enum(buffGroups.map(([id])=>id)),duration:z.string().max(24),enabled:z.boolean()}).optional()}),
  z.strictObject({kind:z.literal("skill"),name,group:z.enum(groups).optional(),skill:z.strictObject({ability:z.enum(abilities),rank:z.int().min(0).max(20),
    trained:z.boolean(),classSkill:z.boolean(),acp:z.boolean(),background:z.boolean()})})
]);
export type Creation=z.infer<typeof creation>;
const request=z.strictObject({actor:z.string().regex(/^[a-zA-Z0-9]{16}$/),create:creation,revision:z.string().length(64)});
const kind="sheetCreate";
const blocked=()=>new LabError("Blocked");
const conflict=()=>new LabError("Conflict");

export function featureSection(e:Resource):Section|undefined {
  if ("pack" in e && e.archetype) return "template";
  if (e.type==="class" || "pack" in e && e.classOption) return "classFeat";
  if (e.type==="race") return "racial";
  if (e.type==="trait" || e.type==="feat") return e.type;
}
export function creationCatalog(user:LabUser,match:(e:Resource)=>boolean) {
  const check=decision(undefined,undefined,user);
  return resources().filter(e=>{
    if (!match(e) || !currentEntry(e,check,user) || check(e).availability!=="allowed") return false;
    if ("pack" in e) return true;
    const pack=game.packs.get(`pf1-reborn.${e.type==="spell"?"spells":"content"}`);
    return pack?.documentName==="Item" && pack.visible && pack.testUserPermission(user,"OBSERVER") &&
      pack.index?.has(e.docId)!==false;
  });
}
export function canCreate(ctx:SheetContext) {
  const {actor:a,mode,editable,gm,viewer}=ctx;
  return editable && mode==="free" && !a.isToken && ["character","npc"].includes(a.type) &&
    (!a.system.venue || a.system.venue==="none") && (gm || !viewer.isGM && !a.system.masterLink && !a.system.bond);
}
export function checkOwner(a:Actor,user:LabUser) {
  if (a.isToken || game.actors.get(a.id)!==a || a.visible===false || !["character","npc"].includes(a.type) ||
      a.system.venue && a.system.venue!=="none" || !a.testUserPermission(user,"OWNER") ||
      !user.isGM && (!disclosed(a,user) || a.system.masterLink || a.system.bond)) throw blocked();
}
function revision(a:Actor) {
  return digest([a.uuid,a._stats?.modifiedTime,stamp(a),readPolicy(),encounterEpoch(),game.time.worldTime]);
}

// The sender supplies choices, never an Item document or a trusted expiration timestamp.
function project(a:Actor,user:LabUser,c:Creation) {
  checkOwner(a,user);
  if (playMode(a)!=="free") throw blocked();
  if (c.kind==="skill") {
    if (a.system.build && (c.group || c.skill.rank>a.system.build.steps.length)) throw blocked();
    const details=validateDetails({category:"skill",skill:c.skill,...(c.group && {subType:c.group})});
    return {type:"skill",name:c.name,system:{enabled:true,details,contentId:"",summary:""}};
  }
  const entry=c.base?creationCatalog(user,e=>e.contentId===c.base)[0]:undefined;
  if (c.base && !entry || !c.base && !c.edit) throw blocked();
  if (entry) {
    for (const observer of game.users.values()) {
      if (observer!==user && (observer===game.user || a.testUserPermission(observer,"OBSERVER")) &&
          !currentEntry(entry,decision(undefined,undefined,observer),observer)) throw blocked();
    }
  }
  const name=c.edit?.name??entry!.en.name,summary=c.edit?.summary??entry!.en.description;
  const changes=c.edit?.changes.map(({target,type,amount})=>({
    kind:"bonus",type,target,formula:String(amount),when:"always",reason:name.slice(0,120)
  }))??[];
  if (c.kind==="buff") {
    if (entry && entry.type!=="spell") throw blocked();
    const preset=c.base?buffPreset(c.base,c.edit?.level):undefined;
    const enabled=c.edit?.enabled??true,duration=c.edit?.duration??preset!.duration;
    const end=buffEnd(duration);
    if (end===undefined && duration!=="permanent") throw blocked();
    const details=validateDetails({category:"buff",subType:c.edit?.group??"spell",level:c.edit?.level??preset!.level,
      duration,...(enabled && end!==undefined && {expiresAt:end}),...(entry && {spell:entry.contentId}),changes});
    return {name,type:"buff",system:{contentId:"",summary,enabled,details}};
  }
  if (entry && featureSection(entry)!==c.section) throw blocked();
  const type=entry?.type??(c.section==="trait"?"trait":"feat");
  if (entry && [...a.items].some(i=>i.system.contentId===entry.contentId)) throw new LabError("Duplicate");
  const original=baseDetails(c.base??"",type);
  const details=validateDetails({...original,subType:c.section,...(c.edit && {
    maximum:c.edit.maximum,charges:c.edit.maximum,prerequisites:c.edit.prerequisites,
    changes:[...original.changes??[],...changes]
  })});
  const system={...(entry?sourceOf(entry):{contentId:""}),summary,enabled:true,details,
    featureKind:c.section==="template"?"other":c.section};
  const sort=type==="trait"?Math.max(0,...[...a.items].filter(i=>i.type==="trait").map(i=>i.sort??0))+1:undefined;
  return {name,type,system,...(sort && {sort})};
}

function describe(a:Actor,c:Creation,doc:ReturnType<typeof project>) {
  const d=doc.system.details;
  return [`${a.name} · + ${doc.name} (${doc.type})`,d.subType,doc.system.contentId,d.spell,
    d.skill && JSON.stringify(d.skill),d.duration && `CL ${d.level} · ${d.duration}`,
    !doc.system.enabled && say("未启用","Disabled"),d.maximum && `${d.charges} / ${d.maximum}`,
    d.prerequisites,...d.changes?.map(x=>`${x.target} ${x.type} ${x.formula}`)??[],
    c.kind!=="skill" && c.edit && c.edit.summary].filter(Boolean).join("\n");
}
async function save(raw:unknown,review?:Review,verifySheet?:()=>void) {
  requireDirector();
  const row=request.parse(raw),user=review?.user??game.user,a=game.actors.get(row.actor);
  if (!a || revision(a)!==row.revision) throw conflict();
  const expected=stamp(a),doc=project(a,user,row.create),summary=describe(a,row.create,doc);
  const validate=()=>{
    requireDirector();
    review?.verify();verifySheet?.();
    guard(a,expected);
    if (!a.isOwner || revision(a)!==row.revision || digest(project(a,user,row.create))!==digest(doc)) throw conflict();
  };
  if (review && !await confirm(say("核对新增条目","Review addition"),`${user.name} · ${summary}`)) return;
  validate();
  const refs=itemRefs(doc.system);
  const policy=await approval(refs);
  if (!policy) return;
  await admit(a,refs.flatMap(r=>r.contentId?[r.contentId]:[]),context(a),permit=>turnWrite(async()=>{
    validate();
    if (review) {
      await commitInTurn("routine",review.message.id,()=>({summary,steps:[],validateStep:validate}));
      validate();
    }
    const [saved]=await a.createEmbeddedDocuments("Item",[doc],{...policy,...permit});
    if (!saved || saved.parent!==a || a.items.get(saved.id)!==saved || saved.type!==doc.type ||
        saved.name!==doc.name || saved.system.enabled!==doc.system.enabled ||
        (saved.system.contentId??"")!==(doc.system.contentId??"") ||
        !equal(saved.system.details,doc.system.details)) throw new LabError("Uncertain");
  }));
}
registerRequest(kind,save,false);
export async function createOnSheet(ctx:SheetContext,create:Creation) {
  ctx.verify();
  if (!canCreate(ctx)) throw blocked();
  const row=request.parse({actor:ctx.actor.id,revision:revision(ctx.actor),create});
  if (ctx.gm) await save(row,undefined,ctx.verify);
  else await sendRequest(kind,row,describe(ctx.actor,row.create,project(ctx.actor,ctx.viewer,row.create)));
  ctx.refresh();
}
