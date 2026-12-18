import { catalog, catalogByBranch, catalogById, branchId, rankSources } from "../content/catalog";
import { checkGM } from "../lab/authority";
import { esc, input } from "../spells/display";
import { decision, type Status } from "./policy";
import { plain, type Identity } from "./sources";
import type { Build } from "../character/rules";
import { hasBranch, isGroup } from "../character/branches";
import type { Books } from "../spells/books";
import { rewardRefs } from "../character/fcb";

type Intent=Identity & {use:string;count?:number;embedded?:true};
type ItemData=Identity & {quantity?:number;branch?:string;technique?:{spell?:string}|null;product?:{recipe:{spell?:string}}|null;
  details?:import("../item/contract").ItemDetails|null};
type ActorData={creature?:Identity|null;build?:Build|null;spellSlots?:Books};
const races=new Map(catalog.flatMap(e=>e.type==="race"?[[e.key,e.contentId] as const]:[]));
export function buildRefs(build?:Build|null):Intent[] {
  if (!build) return [];
  return [{use:"race",contentId:races.get(build.race)},...build.steps.flatMap(step=>[
    ...rewardRefs(build.race,step),
    {use:"class",contentId:`class-${step.job}`},...step.feats.map(contentId=>({use:"feat",contentId})),
    ...(step.specializations??[]).map(({contentId,sourcePack})=>({use:"specialization",contentId,sourcePack})),
    ...Object.entries(step.ranks).flatMap(([id,count])=>{
      const selected=isGroup(id.split(":")[0]) && hasBranch(step,id);
      return rankSources(id).map(contentId=>({use:"rank",contentId,count:count+Number(selected)}));
    })
  ])];
}
export function spellRefs(slots:Books={}):Intent[] {
  return Object.entries(slots).flatMap(([key,row])=>[
    ...(row.known??[]).map(contentId=>({use:`${key}:known`,contentId})),
    ...(row.prepared??[]).map(contentId=>({use:`${key}:prepared`,contentId})),
    ...(row.special?[{use:`${key}:special`,contentId:row.special}]:[]),
    ...(row.metamagic??[]).map(p=>({use:`${key}:${p.meta.join("+")}`,contentId:p.spell}))
  ]);
}
// Receipts are history, not acquisitions. They must not block ordinary spending or reversal.
export function spellHistory(slots:Books) {
  return [...spellRefs(slots),...Object.values(slots).flatMap(row=>
    (row.spent??[]).map(s=>({contentId:s.spell})))];
}
export function actorRefs(s:ActorData):Intent[] {
  return [...(s.creature?[{...s.creature,use:"creature"}]:[]),...buildRefs(s.build),...spellRefs(s.spellSlots)];
}
export function itemRefs(s:ItemData):Intent[] {
  const row=catalogById.get(s.contentId??"");
  const branch=row?.type==="skill" && s.branch && catalogByBranch.get(branchId(row.key,s.branch));
  const spell=s.technique?.spell,recipe=s.product?.recipe?.spell;
  // Account for the document itself even when its stack is empty.
  const count=1+(s.quantity??1);
  return [{...s,use:"item",count},
    ...(branch?[{use:"branch",contentId:branch.contentId}]:[]),
    ...(s.details?.spell?[{use:"details",contentId:s.details.spell,count}]:[]),
    ...(s.details?.actions??[]).flatMap(a=>a.technique.spell?[{use:"action",contentId:a.technique.spell,count}]:[]),
    ...(spell?[{use:"technique",contentId:spell,count}]:[]),...(recipe?[{use:"recipe",contentId:recipe,count}]:[])];
}
// A known spell, an ordinary preparation and a restricted slot are distinct acquisitions.
export function additions(before:Intent[],after:Intent[]) {
  const balances=new Map<string,number>();
  const key=(r:Intent)=>JSON.stringify([r.use,r.contentId,r.sourceBook?.id,r.sourcePack]);
  for (const r of before) balances.set(key(r),(balances.get(key(r))??0)+(r.count??1));
  return after.filter(r=>{
    const k=key(r),remaining=(balances.get(k)??0)-(r.count??1);
    balances.set(k,remaining);
    return remaining<0;
  });
}
export function restricted(changes:Intent[]) {
  const check=decision();
  return changes.flatMap(r=>{
    const status=check(r);
    return status.availability==="allowed"?[]:[{...status,use:r.use}];
  });
}
export async function approval(changes:Intent[]) {
  const denied=restricted(changes);
  if (!denied.length) return {};
  checkGM();
  if (denied.some(r=>r.missingSource)) {
    ui.notifications.warn(denied.find(r=>r.missingSource)!.reason);
    return;
  }
  const zh=game.i18n.lang==="cn";
  const form=await input(zh?"GM 单次特批":"One-time GM exception",
    denied.map(r=>`<p>${esc(`${r.contentId??r.sourcePack} · ${r.reason}`)}</p>`).join("")+
    `<label>${zh?"特批理由（随文档保存，勿填隐私）":"Reason (stored with document; no private information)"}<input name="reason" maxlength="160" required></label>`);
  if (!form) return;
  checkGM();
  return {rebornReason:plain.parse(form.reason)};
}
export function hint(s:Status) {
  if (!s.reason) return "";
  return `class="pf1-reborn-restricted" title="${esc(s.reason)}"`;
}
