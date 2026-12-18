import { character, stamp, type Actor } from "../character/actor";
import { manualHD, manualRestActor } from "../character/daily";
import { manualSkillTotal } from "../character/manual";
import { attends, checkRoster, roster } from "../quarter/state";
import { skills } from "../character/skills";
import { catalogById } from "../content/catalog";
import { commit, ledger, undo, type Step } from "../economy/ledger";
import { requireDirector as checkGM, scope } from "../lab/authority";
import { publicParticipant, readyForPrivate } from "../lab/private-events";
import { veil } from "../lab/relations";
import { LabError } from "../lab/settlement";
import { digest } from "../lab/stamp";
import { activeTurn, turnWrite } from "../lab/turn";
import { member } from "../lab/battle-state";
import { finish, signature, start } from "../lab/battle";
import { skillModifier } from "../spells/cast";
import { confirm, esc } from "../spells/display";
import { defenseModifier } from "../spells/profile";
import { timers } from "../time/effects";
import type { CampChoice, PartyRow, Save } from "./contract";
import { healthState, requireSafeParty, syncTimerCon, verifyHDLabel } from "./health";
import { image, restedImage } from "./receipt";
import { day } from "./rules";
import { die, dueLabels, readOnlyModifiers, rollSource, savingThrow, say, view } from "./service";

export function canShare(a:Actor) {
  if (a.system.secret || a.prototypeToken?.hidden || (a.ownership?.default??0)<2 ||
      [...game.users.values()].some(u=>!u.isGM && !a.testUserPermission(u,"OBSERVER"))) return false;
  for (const t of game.scenes.active?.tokens??[]) if (t.actor===a && (t.hidden || !t.object?.isVisible)) return false;
  return ![...game.combats].some(c=>c.started && c.turns.some(p=>p.actor===a &&
    (!publicParticipant(p) || !readyForPrivate(c) || veil(c,p.id))));
}
function skill(a:Actor,key:string,context=readOnlyModifiers(a)) {
  if (!a.system.build) {
    if (!manualRestActor(a)) return null;
    const skill=skills.find(r=>r.id===key);
    if (!skill) return null;
    const total=manualSkillTotal(a,key);
    if (total===null) return null;
    const row=a.system.manualSkills?.find(r=>r.id===key);
    return total+skillModifier({id:key,ability:row?.ability??skill.ability,rank:row?.rank??undefined},context.list,context.conditions);
  }
  const s=character(a).ranks.find(r=>r.id===key);
  return !s || s.trained && !s.rank?null:s.total+skillModifier(s,context.list,context.conditions);
}
export function partyMember(a:Actor) {
  return a.type==="character" && a.hasPlayerOwner && !a.isToken && attends(a) && (!a.system.venue || a.system.venue==="none");
}
export function party():PartyRow[] {
  checkGM();
  return [...game.actors].filter(a=>a.isOwner && partyMember(a)).map(actor=>{
    const s=actor.system,d=s.build && character(actor),v=view(actor),ctx=readOnlyModifiers(actor);
    const manual=manualRestActor(actor),unverified=manual && manualHD(s)===null;
    const race=s.build && catalogById.get(`race-${s.build.race}`);
    const senses=race?.type==="race"?race.senses.map(k=>k==="lowLight"?say("昏暗视觉","Low-light vision"):say("黑暗视觉 60 尺","Darkvision 60 ft")).join(", "):"";
    return {actor,name:actor.name,hp:`${s.hp.value}/${s.hp.max}`,state:unverified?`${v.state} · ${verifyHDLabel()}`:v.state,
      ac:s.ac+defenseModifier(ctx.list,actor,false,false),
      saves:{fort:ctx.save("fort"),will:ctx.save("will"),ref:ctx.save("ref")},
      perception:skill(actor,"perception",ctx),senseMotive:skill(actor,"senseMotive",ctx),
      initiative:s.initiative,load:d?`${d.enc.weight}/${d.enc.limits[2]} lb`:"—",
      senses:v.senses||senses||"—",languages:v.languages||"—",public:canShare(actor),
      canCamp:(!!d || manual && !unverified) && healthState(actor)!=="dead" &&
        (s.lastRest==null || game.time.worldTime+28800-s.lastRest>=day)};
  });
}
function members(ids:string[]) {
  checkGM();
  if (!Array.isArray(ids) || !ids.length || ids.length>64 || new Set(ids).size!==ids.length) throw new LabError("Invalid");
  const roster=party();
  return ids.map(id=>{
    const row=roster.find(r=>r.actor.id===id);
    if (!row) throw new LabError("Blocked");
    return row;
  });
}
const saves:Save[]=["fort","ref","will"];
export function partyCheck(key:string,dc:number|null) {
  const save=saves.find(s=>s===key),entry=skills.find(s=>s.id===key);
  if ((!save && !entry) || dc!==null && (!Number.isSafeInteger(dc) || dc<1 || dc>99)) throw new LabError("Invalid");
  return {save,title:entry?say(entry.cn,entry.en):game.i18n.localize(`Reborn.Battle.${key}`),
    bonus:(a:Actor,ctx:ReturnType<typeof readOnlyModifiers>)=>save?ctx.save(save):skill(a,key,ctx)};
}
export const partyPublicName=(a:Actor)=>[...game.scenes.active?.tokens??[]].find(t=>t.actor===a)?.name??a.name;
export const partyChatText=(line:string)=>esc(line).replaceAll("[","&#91;").replaceAll("@","&#64;");

export async function callParty(ids:string[],key:string,dc:number|null,blind:boolean,onOmitted?:()=>void) {
  checkGM();
  const version=roster().version;
  const check=partyCheck(key,dc);
  if (typeof blind!=="boolean") throw new LabError("Invalid");
  const {save,title}=check;
  const prepare=()=>members(ids).map(row=>{
    if (!blind && !row.public) throw new LabError("Blocked");
    const {ctx,use,participant}=rollSource(row.actor);
    const bonus=check.bonus(row.actor,ctx);
    const shown=blind?row.name:partyPublicName(row.actor);
    return {id:row.actor.id,name:shown,bonus,omitted:ctx.omittedOneShot,...(bonus!==null && use && {use,participant})};
  });
  let result="";
  await turnWrite(async()=>{
    const rows=prepare(),lines=[`${title}${dc===null?"":` · DC ${dc}`}`];
    const turn=activeTurn(),expected=turn && signature(turn);
    for (const r of rows) {
      if (r.bonus===null) {lines.push(`${r.name} · ${say("需手裁","Manual")}`);continue;}
      const face=await die(),total=face+r.bonus;
      const success=dc===null?null:save?savingThrow(face,r.bonus,dc):total>=dc;
      lines.push(`${r.name} · ${total}${success===null?"":success?" ✓":" ✗"}`);
    }
    checkRoster(version);
    if (digest(rows)!==digest(prepare())) throw new LabError("Conflict");
    const used=rows.flatMap(r=>r.use && r.participant?[{use:r.use,id:r.participant}]:[]);
    if (used.length) {
      if (!turn || !expected) throw new LabError("Conflict");
      const targets=used.map(r=>member(turn.combat,r.id));
      const e=start(turn,targets[0],targets,"ruling");
      e.private=true;e.uses=used.map(r=>r.use);e.summary=title;
      await finish(turn,expected,e);
    }
    checkRoster(version);
    if (rows.some(r=>r.omitted)) onOmitted?.();
    result=lines.join("\n");
    if (!blind) {
      const body=[say("GM 代投","GM-rolled"),...lines].map(partyChatText).join("<br>");
      if (!await foundry.documents.ChatMessage.create({content:`<section class="reborn-party-check" data-party-check-mode="gm-proxy">${body}</section>`,
        whisper:[],flags:{[scope]:{partyCheck:true}}})) throw new LabError("Uncertain");
    }
    checkGM();
  });
  return result;
}

export function campPlan(choice:CampChoice) {
  checkGM();
  if (typeof choice.care!=="boolean" || typeof choice.watch!=="string" || choice.watch.length>200 ||
      /[<>\p{C}]/u.test(choice.watch) || [...game.combats].some(c=>c.started)) throw new LabError("Blocked");
  const from=game.time.worldTime,to=from+28800;
  if (!Number.isFinite(from) || from<0 || to>1e12) throw new LabError("InvalidNumber");
  const steps:Step[]=[],facts:string[]=[];
  const lines=[say("扎营 8 小时","Camp 8 hours"),`${say("守夜","Watch")}: ${choice.watch||say("请安排守夜","Assign watches")}`];
  const selected=members(choice.ids);
  requireSafeParty(selected.map(row=>row.actor),to);
  for (const row of selected) {
    const a=row.actor,s=a.system;
    if (!row.canCamp) throw new LabError("Blocked");
    const before=image(a,true);
    const after=restedImage(a,before,Math.floor(to),choice.care);
    const due=dueLabels(view(a),to);
    lines.push(`${row.name} · HP ${s.hp.value} → ${after.vitals.hp}${due.length?` · ${say("待豁免","Saves due")}: ${due.join(", ")}`:""}`);
    facts.push(stamp(a));
    steps.push({kind:"care",actor:a.id,before,after});
  }
  for (const a of game.actors) {
    if (a.isToken || choice.ids.includes(a.id) || !a.system.timed?.entries?.length || !timers(a).some(e=>e.end<=to)) continue;
    if (!a.isOwner || a.system.venue==="market") throw new LabError("Blocked");
    const before=image(a,true),after=structuredClone(before);
    after.daily!.timed=after.daily!.timed.filter(e=>e.end>to);
    syncTimerCon(a,after.vitals,after.daily!.timed);
    steps.push({kind:"care",actor:a.id,before,after});
    lines.push(`${a.name} · ${say("仅移除到期效果","Expired timers only")}`);
  }
  steps.push({kind:"clock",actor:choice.ids[0],before:from,after:to});
  return {summary:lines.join("\n"),steps,revision:digest([choice,facts,steps])};
}
export async function camp(choice:CampChoice) {
  const version=roster().version,planned=campPlan(choice);
  if (!await confirm(say("扎营","Camp"),planned.summary)) return;
  await commit("camp",undefined,()=>{
    checkRoster(version);
    const live=campPlan(choice);
    if (live.revision!==planned.revision) throw new LabError("Conflict");
    return {steps:live.steps,summary:live.summary,validateStep:()=>checkRoster(version)};
  });
}
export async function undoCamp() {
  checkGM();
  if ([...game.combats].some(c=>c.started)) throw new LabError("Blocked");
  const entry=(await ledger()).filter(e=>e.phase!=="undone").at(-1);
  if (entry?.purpose!=="camp") throw new LabError("Conflict");
  if (await confirm(say("撤回扎营","Undo camp"),entry.summary)) await undo(entry.id);
}
