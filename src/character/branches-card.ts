import { z } from "zod";
import { rankSources } from "../content/catalog";
import { specialties } from "../content/character";
import { skillLabel } from "../content/view";
import { approval, restricted } from "../governance/changes";
import { LabError } from "../lab/settlement";
import { digest } from "../lab/stamp";
import { disclosed } from "../library";
import { confirm } from "../spells/display";
import { sendRequest, type Review } from "../ux/requests";
import { character, cn, designated, stamp, write, type Actor } from "./actor";
import { branchId, branchName, branchSkill, groups, hasBranch, type Group } from "./branches";
import { pickBranch } from "./branches-ui";
import { allowance, rankBudget } from "./rules";

const request=z.strictObject({
  actor:z.string().regex(/^[a-zA-Z0-9]{16}$/),revision:z.string().length(64),
  group:z.enum(groups),name:z.string().min(1).max(48),rank:z.int().min(0).max(20)
});
const revision=(a:Actor)=>digest([a.uuid,a._stats?.modifiedTime,a.system.build]);
const allowed=(a:Actor,user:LabUser)=>a.type==="character" && !a.isToken && a.system.build?.steps.length &&
  game.actors.get(a.id)===a && (user.isGM?designated():a.testUserPermission(user,"OWNER") && disclosed(a,user));

export function branchBudget(a:Actor) {
  const build=a.system.build!,last=build.steps.at(-1)!,d=character(a);
  const total=rankBudget(d,build.race==="human"),used=d.ranks.reduce((sum,r)=>sum+r.rank,0);
  const points=allowance({...build,steps:build.steps.slice(0,-1)},last.job,last.boost,last.fcb);
  const spent=Object.values(last.ranks).reduce((sum,n)=>sum+n,0);
  return {total,used,cap:Math.max(0,Math.min(d.level,points-spent,total-used))};
}

export async function receiveBranch(data:unknown,ctx?:Review) {
  if (ctx && !ctx.manual) return;
  const {actor,revision:expected,group,name,rank}=request.parse(data);
  const a=game.actors.get(actor),user=ctx?.user??game.user;
  if (!a || !allowed(a,user) || expected!==revision(a)) throw new LabError("Conflict");
  const before=stamp(a),build=a.system.build!,branch=branchName(name),id=branchId(group,branch);
  if (build.steps.some(step=>hasBranch(step,id)) || specialties(a).some(row=>row.id===id))
    throw new LabError("Duplicate");
  if (rank>branchBudget(a).cap) throw new LabError("Blocked");
  const steps=build.steps.slice(),last=steps.pop()!;
  steps.push({...last,ranks:{...last.ranks,[id]:rank},branches:{...last.branches,[id]:branch}});
  const refs=rankSources(id).map(contentId=>({contentId,use:"rank"})),policy=digest(restricted(refs));
  const detail=`${user.name} · ${a.name} · ${skillLabel(branchSkill(id,branch))} ${rank}`;
  if (ctx && !await confirm(cn()?"添加技能分支":"Add specialty",detail)) return;
  const options=await approval(refs);
  if (!options) return;
  await write(a,before,()=>{
    if (!allowed(a,user) || expected!==revision(a) || digest(restricted(refs))!==policy) throw new LabError("Conflict");
    ctx?.verify();
    return {"system.build.steps":steps};
  },()=>JSON.stringify(a.system.build?.steps)===JSON.stringify(steps),options);
}

export async function addBranch(a:Actor,group:Group) {
  if (!allowed(a,game.user)) throw new LabError("Blocked");
  const expected=revision(a);
  const choice=await pickBranch(group,branchBudget(a).cap);
  if (!choice) return;
  const {id,name,rank}=choice;
  if (a.system.build!.steps.some(step=>hasBranch(step,id)) || specialties(a).some(row=>row.id===id))
    throw new LabError("Duplicate");
  const data={actor:a.id,revision:expected,group,name,rank};
  if (designated()) return receiveBranch(data);
  await sendRequest("branch",data,`${a.name} · + ${skillLabel(branchSkill(id,name))} ${rank}`);
}
