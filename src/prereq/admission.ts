import { cn, type Actor } from "../character/actor";
import type { Build } from "../character/rules";
import { plain } from "../governance/sources";
import { checkGM, scope } from "../lab/authority";
import { LabError } from "../lab/settlement";
import { turnWrite } from "../lab/turn";
import { esc, input } from "../spells/display";
import { evaluate, type Facts } from "./check";
import { context, requirement, ruleFor, title, type ProjectedItem } from "./context";
import { admissions, digest, record } from "./records";

export const strict=()=>game.settings.get(scope,"prerequisiteMode")==="strict";
export function approvalKey(uuid:string,id:string,f:Facts|null) {
  const rule=ruleFor(id);
  return digest([uuid,id,rule,evaluate(rule,f).missing]);
}
export function notice(ids:string[],f:Facts|null) {
  return [...new Set(ids)].flatMap(id=>{
    const {missing,manual}=requirement(id,f);
    const messages=[missing.length && `${cn()?"缺":"Missing"}: ${missing.join(", ")}`,
      manual.length && `${cn()?"需 GM 核对":"GM review"}: ${manual.join("; ")}`].filter(Boolean);
    const p=ruleFor(id);
    const baseline=p?.abilities && p.bab && !cn()?
      ` (${Object.entries(p.abilities).map(([k,n])=>`${k.toUpperCase()} ${n}`).join(" / ")} / BAB ${p.bab})`:"";
    return messages.length?[`${title(id)}${baseline} · ${messages.join(" · ")}`]:[];
  });
}
export function objective(ids:string[],f:Facts|null) {
  return [...new Set(ids)].filter(id=>evaluate(ruleFor(id),f).missing.length>0);
}
type Permit={actor?:Actor;uuid:string;keys:Set<string>;gm:string};
const pending=new Map<string,Permit>();
export type Approval={rebornPrereq?:string;rebornReason?:string;rebornActorId?:string};

export async function admit(actor:Actor|undefined,ids:string[],f:Facts|null,run:(options:Approval)=>Promise<unknown>) {
  const notes=notice(ids,f);
  const blocked=objective(ids,f);
  if (!blocked.length || !strict()) {
    if (notes.length) ui.notifications.warn(esc(notes.join("\n")));
    return run({});
  }
  checkGM();
  const answer=await input(cn()?"指定 GM 前置特批":"Prerequisite exception",
    `<p>${esc(notes.join("\n"))}</p><label>${cn()?"私密理由":"Private reason"}<input name="reason" required maxlength="160"></label>`,
    cn()?"特批本次新增":"Approve this addition");
  if (!answer) return;
  const reason=plain.parse(answer.reason);
  const rebornActorId=actor?undefined:foundry.utils.randomID();
  const uuid=actor?.uuid??`Actor.${rebornActorId}`;
  const keys=new Set(blocked.map(id=>approvalKey(uuid,id,f)));
  let ref="";
  await turnWrite(async()=>{ref=await record(uuid,digest([...keys]),"admit",reason);});
  checkGM();
  pending.set(ref,{actor,uuid,keys,gm:game.user.id});
  try {return await run({rebornPrereq:ref,...(rebornActorId && {rebornActorId})});}
  finally {pending.delete(ref);}
}

// Native creation and bulk updates must not bypass the same policy as drag/drop.
export function guardAddition(actor:Actor,doc:Actor|foundry.documents.Item|null,data:object,creating:boolean,
  ids:string[],options:Approval,userId:string,build?:Build|null,
  batch?:{items?:readonly ProjectedItem[];embedded:ReadonlySet<string>}) {
  if (actor.type!=="character" || !ids.some(id=>ruleFor(id)) || !strict()) return;
  if (!game.user.isGM && (!actor.isOwner || actor.system.secret || actor.token?.hidden || actor.prototypeToken?.hidden))
    return false;
  const f=context(actor,build,batch?.items);
  const blocked=objective(ids,f);
  if (!blocked.length) return;
  if (blocked.some(id=>batch?.embedded.has(id))) {
    ui.notifications.warn(cn()?"批量修改中有条目前置不足，请逐项添加并由指定 GM 特批。":
      "An embedded entry needs an exception. Add it separately with the designated GM.");
    return false;
  }
  const ref=options.rebornPrereq;
  const permit=ref && pending.get(ref);
  // A token delta is not an independent PC: grant exceptions only on the world document.
  if (!doc || actor.isToken || !ref || !permit || permit.uuid!==actor.uuid || permit.gm!==userId || userId!==game.user.id ||
      (permit.actor?permit.actor!==actor:!creating || doc!==actor)) {
    ui.notifications.warn(cn()?"前置不足，请指定 GM 特批。":"Missing prerequisites. Ask the designated GM.");
    return false;
  }
  checkGM();
  const prior=creating?{}:admissions.parse(doc.getFlag(scope,"prereqApproval")??{});
  for (const id of blocked) {
    const key=approvalKey(actor.uuid,id,f);
    if (!permit.keys.has(key)) throw new LabError("Conflict");
    prior[key]={actor:actor.uuid,ref};
  }
  const path=`flags.${scope}.prereqApproval`;
  if (creating) doc.updateSource({[path]:prior});
  else foundry.utils.setProperty(data,path,prior);
}
