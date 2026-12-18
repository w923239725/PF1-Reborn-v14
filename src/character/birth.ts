import { z } from "zod";
import { approval, buildRefs, restricted } from "../governance/changes";
import { decision } from "../governance/policy";
import { classEntries, currentEntry, extension } from "../governance/registry";
import { extensionId, plain, resourceId } from "../governance/sources";
import { requireDirector, scope } from "../lab/authority";
import { LabError } from "../lab/settlement";
import { digest } from "../lab/stamp";
import { turnWrite } from "../lab/turn";
import { admit, notice, strict } from "../prereq/admission";
import { facts } from "../prereq/check";
import { title } from "../prereq/context";
import { byId } from "../spells/catalog";
import { confirm, text } from "../spells/display";
import { skillLabel } from "../content/view";
import { registerRequest, sendRequest, type Review } from "../ux/requests";
import { label } from "./actor";
import { branchId, branchName, isGroup } from "./branches";
import { receiveBranch } from "./branches-card";
import { say } from "./growth";
import { planBooks, rawBooks, type Learn } from "./growth-spells";
import { sourceRules } from "./house";
import { abilities, derive, dice, emptyBag, jobs, planLevel, races, type Build, type Level } from "./rules";
import { selection } from "./specialization";
import { skills } from "./skills";

export function startingBag() {
  return {...emptyBag(),rules:sourceRules(game.settings.get(scope,"house"),"world",{armored:false,bow:false,wounded:false})};
}

// The wire format contains choices only. No actor image, class grants, spell
// definitions, hit die, exception, previous steps or permissions cross it.
const birth=z.strictObject({
  name:plain.refine(s=>s.length<=100),race:z.enum(races),flexible:z.enum(abilities),job:z.enum(jobs),
  scores:z.record(z.enum(abilities),z.int().min(3).max(18)),
  ranks:z.array(z.strictObject({key:resourceId,branch:z.string().min(1).max(48).optional(),rank:z.int().min(0).max(1)})).max(96),
  choice:z.string().max(96),feats:z.array(resourceId).max(3),variants:z.array(z.enum(["menhir","natureFang"])).max(1),
  options:z.array(resourceId).max(32),specialist:z.literal(true).optional(),
  fcb:z.enum(["hp","skill","variant"]).optional(),fcbNote:z.string().min(1).max(200).optional(),
  spells:z.array(z.strictObject({key:z.string().regex(/^[a-z]+-[01]$/),id:resourceId})).max(128)
});

export function planBirth(data:unknown,user:LabUser) {
  const valid=birth.safeParse(data);
  if (!valid.success) throw new LabError("Invalid");
  const {name,race,flexible,scores,job,choice,feats,variants,options,specialist,fcb,fcbNote,spells}=valid.data;
  const base:Build={version:1,race,flexible,scores,steps:[]};
  const ranks:Level["ranks"]={},branches:Record<string,string>={};
  for (const row of valid.data.ranks) {
    const {key,branch,rank}=row;
    let id=key;
    if (isGroup(key)) {
      if (!branch) throw new LabError("Invalid");
      const name=branchName(branch);
      id=branchId(key,name);
      branches[id]=name;
    } else if (branch!==undefined || !rank || !skills.some(s=>s.id===key)) throw new LabError("Invalid");
    if (Object.hasOwn(ranks,id)) throw new LabError("Duplicate");
    ranks[id]=rank;
  }
  const check=decision(undefined,undefined,user);
  const paths=classEntries(job,1).filter(row=>options.includes(row.contentId) && currentEntry(row,check,user));
  if (paths.length!==options.length) throw new LabError("Conflict");
  const step:Level={job,die:dice[job],choice,feats,variants,ranks,...(Object.keys(branches).length && {branches}),
    ...(paths.length && {specializations:paths.map(selection)}),...(specialist && {specialist}),
    ...(fcb && {fcb}),...(fcbNote && {fcbNote})};
  const build=planLevel(base,step),bag=startingBag(),hero=derive(build,bag);
  const picked=spells.map(({id,key})=>{
    const spell=byId.get(id);
    if (!spell) throw new LabError("Invalid");
    if (extensionId(id)) {
      const row=extension(id);
      if (!row || row.docId!==spell.docId || !currentEntry(row,check,user)) throw new LabError("Blocked");
    }
    return {key,spell};
  });
  const plan=planBooks(derive(base,bag),hero,{},picked);
  const refs=[...buildRefs(build),...(plan?.refs??[])];
  const gmSource=decision(),playerSources=refs.map(ref=>({...check(ref),use:ref.use}));
  // A private overlay available to the writer must not mask a disabled player source.
  for (const [i,row] of playerSources.entries()) if (row.reason && row.sourcePack &&
      gmSource(refs[i]).sourcePack!==row.sourcePack) refs.push(row);
  const ids=refs.flatMap(r=>r.contentId?[r.contentId]:[]).concat(choice?[choice]:[]);
  const projected=facts(build,hero);
  const notes=notice(ids,projected);
  const denied=restricted(refs);
  const scoresCost=[-4,-2,-1,0,1,2,3,5,7,10,13,17];
  if (abilities.reduce((n,k)=>n+(scoresCost[scores[k]-7]??Infinity),0)>25)
    notes.push(say("属性超出 25 点购点范围，请核对投骰。","Outside the 25-point buy range; review rolled scores."));
  if (fcb==="variant") notes.push(say("变体天赋职业奖励需 GM 手裁。","Variant favored class bonus requires GM review."));
  const manual=game.settings.get(scope,"creationApproval") || !!notes.length || !!denied.length;
  const summary=[`${name} · ${label(race)} · ${label(job)} 1 · HP ${hero.values.hp}`,
    say("一级建卡只记录职业等级。使用职业资源池前，请由 GM 拖入对应职业条目。",
      "Level 1 records class levels only. Ask the GM to add the class item for resource pools."),
    abilities.map(k=>`${label(k)} ${scores[k]} → ${hero.score[k]}`).join(" · "),
    ...[...variants,...feats,...hero.features].map(title),
    ...(fcb?[`FCB: ${fcb} ${fcbNote??""}`]:[]),
    ...hero.ranks.filter(r=>Object.hasOwn(ranks,r.id)).map(r=>`${skillLabel(r)} ${r.rank}`),
    ...(plan?.learned??[]).map(p=>`${text(p.spell).name} (${p.key})`),...notes,
    ...denied.map(r=>`${r.contentId} · ${r.reason}`)].join("\n");
  const book=plan?.book,hp=hero.values.hp;
  return {name,build,hp,refs,ids,projected,book,manual,summary,
    proof:digest([name,build,hp,book,bag.rules,summary,playerSources,denied,manual,strict()])};
}

export async function requestBirth(name:string,base:Build,step:Level,picked:Learn[]) {
  const data={
    name,race:base.race,flexible:base.flexible,scores:base.scores,job:step.job,
    ranks:Object.entries(step.ranks).map(([id,rank])=>({key:id.split(":")[0],rank,
      ...(step.branches?.[id] && {branch:step.branches[id]})})),
    choice:step.choice,feats:step.feats,variants:step.variants,options:step.specializations?.map(s=>s.contentId)??[],
    ...(step.specialist && {specialist:true}),...(step.fcb && {fcb:step.fcb}),...(step.fcbNote && {fcbNote:step.fcbNote}),
    spells:picked.map(({key,spell})=>({key,id:spell.id}))
  };
  const {summary,manual}=planBirth(data,game.user);
  const heading=manual?say("申请建卡 · 需 GM 核对","Create hero · GM review required"):say("申请建卡","Create hero");
  if (!await confirm(heading,summary)) return false;
  await sendRequest("birth",data,`${heading} · ${name} · ${label(step.job)} 1`);
  return true;
}

async function receiveBirth(data:unknown,{user,message,manual,verify}:Review) {
  const id=message.id;
  const check=()=>{
    requireDirector();
    if (!/^[a-zA-Z0-9]{16}$/.test(id) || user.isGM || !user.active || !user.id || user.id==="default" ||
        game.users.get(user.id)!==user || message.author!==user) throw new LabError("Blocked");
    if (game.actors.get(id) || [...game.actors].some(a=>a.system?.build?.birthReceipt===id))
      throw new LabError("Duplicate");
  };
  check();
  const plan=planBirth(data,user);
  if (plan.manual && !manual) return;
  if (manual && !await confirm(`${say("确认建卡并分配给","Create and assign to")} ${user.name}`,plan.summary)) return;
  const recheck=()=>{
    check();
    if (planBirth(data,user).proof!==plan.proof) throw new LabError("Conflict");
    verify();
  };
  if (manual) recheck();
  const policy=await approval(plan.refs);
  if (!policy) return;
  if ("rebornReason" in policy) recheck();
  await admit(undefined,plan.ids,plan.projected,async permit=>{
    await turnWrite(async()=>{
      // Strict prerequisite grants are bound to a freshly issued actor UUID.
      // Preserve the message receipt inside the GM-protected build in that case.
      const {rebornActorId,...options}=permit;
      const actorId=rebornActorId??id;
      const build=rebornActorId?{...plan.build,birthReceipt:id}:plan.build;
      const system={build,hp:{value:plan.hp},...(plan.book && {spellSlots:plan.book})};
      recheck();
      const actor=await foundry.documents.Actor.create({_id:actorId,type:"character",name:plan.name,
        ownership:{default:0,[user.id]:3},prototypeToken:{actorLink:true},system},{...policy,...options,keepId:true});
      if (!actor || actor.id!==actorId || !actor.testUserPermission(user,"OWNER") ||
          JSON.stringify(actor.system.build)!==JSON.stringify(build) || actor.system.hp.value!==plan.hp ||
          actor.system.hp.max!==plan.hp || plan.book && JSON.stringify(rawBooks(actor))!==JSON.stringify(plan.book))
        throw new LabError("Uncertain");
    });
  });
}

export function initBirth() {
  registerRequest("birth",receiveBirth,true);
  registerRequest("branch",receiveBranch,false);
}
