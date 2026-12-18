import { stamp, type Actor } from "../character/actor";
import { manualHD, manualRestActor } from "../character/daily";
import { requireDirector } from "../lab/authority";
import { LabError } from "../lab/settlement";
import { digest } from "../lab/stamp";
import { attends, pc } from "../quarter/state";
import { clockRevision, clockText, dayNumber, inEncounter } from "../time/plan";
import type { CampChoice } from "./contract";
import { healthState, requireSafeParty, restRisk, verifyHDLabel } from "./health";
import { image, restedImage, type Care } from "./receipt";
import { day } from "./rules";
import { say } from "./service";

export const campSeconds=28800;
export function partyMember(a:Actor) {
  return a.type==="character" && a.hasPlayerOwner && !a.isToken && attends(a) && (!a.system.venue || a.system.venue==="none");
}
export function campMember(a:Actor,user=game.user) {
  if (game.actors.get(a.id)!==a || !user.active || game.users.get(user.id)!==user) return false;
  if (user.isGM) return user===game.user && a.isOwner && partyMember(a);
  return pc(a) && a.visible!==false && !a.prototypeToken?.hidden && a.testUserPermission(user,"OWNER") && attends(a);
}
export function checkCampAccess(user=game.user) {
  if (!game.ready || !game.socket.connected || !user.active || game.users.get(user.id)!==user || inEncounter())
    throw new LabError("Blocked");
  if (game.user.isGM) requireDirector();
  if (user!==game.user && (!game.user.isGM || user.isGM)) throw new LabError("Blocked");
}
export function canCamp(a:Actor,end:number) {
  const s=a.system;
  return (!!s.build || manualRestActor(a) && manualHD(s)!==null) && healthState(a)!=="dead" &&
    (s.lastRest==null || end-s.lastRest>=day);
}
export function campBlock(a:Actor,end:number) {
  if (manualRestActor(a) && manualHD(a.system)===null) return verifyHDLabel();
  if (a.system.lastRest!=null && end-a.system.lastRest<day) return say("距上次恢复不足 24 小时","Less than 24 hours since recovery");
  const risk=restRisk(a,end);
  if (risk) return `${risk.reason} · ${risk.at}s`;
  return canCamp(a,end)?"":say("无法休息","Cannot rest");
}
function unique(ids:string[],members?:string[]) {
  return Array.isArray(ids) && ids.length<=64 && new Set(ids).size===ids.length &&
    ids.every(id=>typeof id==="string" && (!members || members.includes(id)));
}
export function watches({size,ids}:NonNullable<CampChoice["shifts"]>,from:number) {
  if (![0,1,2].includes(size) || !unique(ids) || (size===0?ids.length>0:ids.length<size)) throw new LabError("Invalid");
  if (!size) return [];
  // With an odd number of double-watch volunteers rotate twice, so everyone serves equally.
  const count=size===2 && ids.length%2===0?ids.length/2:ids.length;
  const boundary=(i:number)=>from+Math.floor(campSeconds*i/count);
  return Array.from({length:count},(_,i)=>({start:boundary(i),end:boundary(i+1),
    ids:Array.from({length:size},(_,j)=>ids[(i*size+j)%ids.length])}));
}
function recovery(a:Actor,before:Care,after:Care,care:boolean) {
  const slots=Object.values(before.daily!.slots).reduce((sum,row)=>sum+(row.spent?.length??0),0);
  const pools=Object.values(before.daily!.pools).filter(p=>p.refresh==="rest" && p.spent>0).length;
  const damage=(v:Care)=>Object.values(v.vitals.abilityDamage).reduce((sum,n)=>sum+n,0);
  return [`${a.name}${care?say("（长期照料）"," (long-term care)"):""}`,`HP ${before.vitals.hp} → ${after.vitals.hp}`,
    `${say("非致命","Nonlethal")} ${before.vitals.nonlethal} → ${after.vitals.nonlethal}`,
    `${say("属性伤害","Ability damage")} ${damage(before)} → ${damage(after)}`,
    `${say("刷新法术位 / 资源池","Slots / pools refreshed")} ${slots} / ${pools}`].join(" · ");
}

// This projection is also used by players: never traverse the GM matrix or non-participants.
export function campPreview(choice:CampChoice,user=game.user) {
  checkCampAccess(user);
  const {ids,care,careIds,watch,shifts}=choice;
  if (!unique(ids) || !ids.length || typeof care!=="boolean" || typeof watch!=="string" || watch.length>200 ||
      /[<>\p{C}]/u.test(watch) || careIds!==undefined && (care || !unique(careIds,ids)) ||
      shifts!==undefined && (watch || !shifts || !unique(shifts.ids,ids))) throw new LabError("Blocked");
  const from=game.time.worldTime,to=from+campSeconds;
  if (!Number.isFinite(from) || from<0 || to>1e12) throw new LabError("InvalidNumber");
  const selected=ids.map(id=>{
    const a=game.actors.get(id);
    if (!a || !campMember(a,user) || !canCamp(a,to)) throw new LabError("Blocked");
    return a;
  });
  requireSafeParty(selected,to);
  const names=new Map(selected.map(a=>[a.id,a.name]));
  const schedule=shifts?watches(shifts,from).map(w=>
    `${clockText(w.start)}–${clockText(w.end)} · ${w.ids.map(id=>names.get(id)).join(" + ")}`).join("\n"):watch;
  const lines=[`${say("扎营 8 小时","Camp 8 hours")} · ${clockText(from)} → ${say("第","Day ")}${dayNumber(to)}${say(" 天","")} ${clockText(to)}`,
    `${say("守夜","Watch")}: ${schedule||say("无","None")}`];
  const steps=selected.map(a=>{
    const treated=care || !!careIds?.includes(a.id);
    const before=image(a,true),after=restedImage(a,before,Math.floor(to),treated);
    lines.push(recovery(a,before,after,treated));
    return {kind:"care" as const,actor:a.id,before,after};
  });
  return {from,to,lines,steps,revision:digest([from,clockRevision(),choice,selected.map(a=>[a.name,stamp(a)]),steps])};
}
