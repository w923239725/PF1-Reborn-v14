import { z } from "zod";
import { cn, designated } from "../character/actor";
import { stature } from "../character/stature";
import { equal } from "../economy/ledger";
import { report, requireDirector, scope } from "../lab/authority";
import { events, pending, undoCandidate, type Combat, type Event } from "../lab/battle-state";
import { readyForPrivate } from "../lab/private-events";
import { LabError } from "../lab/settlement";
import { turnWrite } from "../lab/turn";
import { writeHealth } from "../lab/health-write";
import { labels, sizeStats, sizes, type Size } from "../rules/size";
import { button, confirm, esc, input } from "../spells/display";
import { liveGrants } from "../spells/effects";
import { art, formSchema, type ActivePolymorph } from "./types";
import { issuedSummon } from "../forms/batches";
import { anchorCandidates, expandsAnchor, formLanding, sameCell } from "../forms/anchors";
import type { Point } from "../forms/contract";
import { pickFormAnchor } from "../forms/placement";

const key="bodyReceipt";
const dimensions=z.strictObject({width:z.number().positive(),height:z.number().positive()});
const binding={scene:z.string(),token:z.string(),actor:z.string(),linked:z.boolean()};
const receipt=z.strictObject({...binding,combat:z.string(),before:dimensions,after:dimensions});
const conflict=()=>new LabError("Conflict");
export function squares(size:Size) {
  return sizeStats(sizes.indexOf(size)).space/5;
}
function live(t:LabToken) {
  requireDirector();
  const a=t.actor;
  if (!a || !["character","npc"].includes(a.type) || game.scenes.get(t.parent.id)!==t.parent ||
      t.parent.tokens.get(t.id)!==t || !t.actorLink && (a.token!==t || a.hasPlayerOwner && !issuedSummon(t))) throw conflict();
  return a;
}
function identity(t:LabToken) {
  return {scene:t.parent.id,token:t.id,actor:live(t).uuid,linked:t.actorLink};
}
function read(t:LabToken) {
  const raw=t.getFlag(scope,key);
  if (!raw) return;
  const r=receipt.parse(raw);
  if (!equal(r,{...r,...identity(t)}) || r.after.width!==t.width || r.after.height!==t.height) throw conflict();
  return r;
}
async function resize(t:LabToken,combat:string,size?:Size) {
  if (t.getFlag(scope,pendingKey) || t.getFlag(scope,"polymorph") || t.actor?.system.activePolymorph) throw conflict();
  const owner=identity(t),prior=read(t);
  if (prior && prior.combat!==combat) throw conflict();
  if (!size && !prior) return;
  const before=prior?.before??{width:t.width,height:t.height};
  const after=size?{width:squares(size),height:squares(size)}:before;
  if (size && equal(after,prior?.after)) return;
  const next=size?{...owner,combat,before,after}:null;
  const path=`flags.${scope}.${size?"==":"-="}${key}`;
  if (!await t.update({...after,[path]:next},{animate:false}) || !equal(identity(t),owner) ||
      !equal(t.getFlag(scope,key)??null,next) || t.width!==after.width || t.height!==after.height)
    throw new LabError("Uncertain");
}
function planSize(c:Combat,p:LabCombatant,log:Event[]) {
  const t=p.token;
  if (!t || !p.actor || t.parent!==c.scene || t.actor!==p.actor) throw conflict();
  const shifts=c.active && c.started?liveGrants(c,p.id,log).flatMap(g=>g.body?[g.body]:[]):[];
  if (!shifts.length && !t.getFlag(scope,key)) return;
  if (live(t)!==p.actor || t.getFlag(scope,pendingKey) || t.getFlag(scope,"polymorph") ||
      p.actor.system.activePolymorph || new Set(shifts).size>1 || c.turns.some(q=>q!==p && q.actor===p.actor)) throw new LabError("Manual");
  const prior=read(t);
  if (prior && prior.combat!==c.id) throw conflict();
  const base=stature(p.actor).original.index;
  const size=shifts.length?sizes[Math.max(0,Math.min(sizes.length-1,base+shifts[0]))]:undefined;
  return {t,size};
}
export function bodySubjects(e:Event,log:Event[]) {
  const ids=new Set(e.magic?.grants.filter(g=>g.body).map(g=>g.subject));
  if (e.cancel?.length) for (const row of log) for (const g of row.magic?.grants??[]) {
    if (g.body && e.cancel.includes(`${row.id}:${g.subject}`)) ids.add(g.subject);
  }
  return ids;
}
export function preflightForms(c:Combat,log:Event[],subjects:Set<string>) {
  if (!subjects.size) return;
  requireDirector();
  if (!c.scene || !readyForPrivate(c)) throw conflict();
  for (const id of subjects) {
    const p=c.turns.find(p=>p.id===id);
    if (!p) throw conflict();
    planSize(c,p,log);
  }
}
export async function reconcileForms(c:Combat,log:Event[]=events(c),subjects?:Set<string>) {
  if (!game.ready || !c.scene || !readyForPrivate(c)) return;
  for (const p of c.turns) {
    if (subjects && !subjects.has(p.id)) continue;
    if (!subjects && (!p.token || !p.actor)) continue;
    try {
      const plan=planSize(c,p,log);
      if (plan) await resize(plan.t,c.id,plan.size);
    } catch (error) {
      if (subjects) throw error;
      report(error);
    }
  }
}

const anchor=z.strictObject({dx:z.int().min(0).max(5),dy:z.int().min(0).max(5)});
const backup=z.strictObject({...binding,before:dimensions.extend({portrait:art,texture:art}),form:formSchema,
  anchor:anchor.optional()});
const reservation=backup.extend({restore:z.boolean(),missing:z.literal(true).optional(),attack:z.string().optional()});
const pendingKey="formPending";
export class FormSceneConflict extends LabError {
  constructor(scene:LabScene) {
    super("Conflict");
    this.message+=cn()?`：场景「${scene.name}」有多枚同角色棋子。`:`: multiple tokens for this actor in scene “${scene.name}”.`;
  }
}
export function singleProjection(t:LabToken,scene=t.parent) {
  if (t.actorLink && [...scene.tokens].some(other=>other!==t && other.actorLink && other.actorId===t.actorId))
    throw new FormSceneConflict(scene);
}
function appearance(data:z.infer<typeof backup>) {
  const {form,before}=data;
  const width=squares(form.size);
  if (data.anchor && (before.width!==1 || before.height!==1 || width<=1 ||
      data.anchor.dx>=width || data.anchor.dy>=width)) throw conflict();
  return {width,height:width,texture:art.parse(form.texture??before.texture),
    portrait:art.parse(form.portrait??before.portrait)};
}
const backupKey="formBackup";
export type FormBackup=z.infer<typeof backup>;
type FormUndo={combat?:string;id:string};
type FormPlacement={anchor?:Point;verify?:()=>void;beforeActor?:()=>void};
const spatial=(t:LabToken)=>({x:t.x,y:t.y,level:t.level,elevation:t.elevation,size:t.parent.grid?.size});
const hasMap=(t:LabToken)=>!!(t.parent.grid && t.parent.dimensions?.sceneRect && t.parent.walls);
function blockedByCombat(a:foundry.documents.Actor,scene:string,undo?:FormUndo) {
  return [...game.combats].some(c=>{
    if (!c.started || !c.turns.some(p=>p.actor===a && (p.token?.parent.id??p.sceneId??c.scene?.id??scene)===scene) || !pending(c)) return false;
    const e=undoCandidate(c);
    return !(undo && c.id===undo.combat && e?.id===undo.id && e.formBatch && e.phase==="undoing" &&
      a.system.activePolymorph?.source.endsWith(`:${undo.id}`));
  });
}
function checkPortrait(a:foundry.documents.Actor,data:z.infer<typeof backup>,undo?:FormUndo) {
  requireDirector();
  if (a.isToken || game.actors.get(a.id)!==a || !data.linked || data.actor!==a.uuid ||
      !equal(a.system.activePolymorph,data.form) || a.img!==appearance(data).portrait ||
      blockedByCombat(a,data.scene,undo)) throw conflict();
}
function checkedForm(t:LabToken,other?:FormBackup) {
  const a=live(t),projection=t.getFlag(scope,"polymorph"),saved=a.getFlag(scope,backupKey);
  const data=backup.parse(projection);
  checkPortrait(a,saved?backup.parse(saved):data);
  const current={width:t.width,height:t.height,texture:t.texture.src,portrait:a.img};
  if (!other) singleProjection(t);
  if (!equal(data,{...data,...identity(t)}) || !equal(current,appearance(data)) ||
      t.getFlag(scope,pendingKey) || saved && !equal(saved,data) && !equal(saved,other)) throw conflict();
  return {a,data,saved};
}
export function passageForm(t:LabToken) {
  if (!t.getFlag(scope,"polymorph") && !t.actor?.system.activePolymorph && !t.actor?.getFlag(scope,backupKey)) return;
  return checkedForm(t).data;
}
export function relocateForm(data:FormBackup,scene:string):FormBackup {
  return {...data,scene};
}
export async function handoffForm(from:LabToken,to:LabToken) {
  const f=backup.parse(from.getFlag(scope,"polymorph")),g=backup.parse(to.getFlag(scope,"polymorph"));
  if (!equal(relocateForm(f,to.parent.id),g)) throw conflict();
  const left=checkedForm(from,g),right=checkedForm(to,f);
  if (left.a!==right.a) throw conflict();
  if (!equal(right.saved,g)) {
    requireDirector();
    if (!await right.a.update({[`flags.${scope}.==${backupKey}`]:g}) || !equal(right.a.getFlag(scope,backupKey),g))
      throw new LabError("Uncertain");
  }
  return g;
}
export function formProjection(a:foundry.documents.Actor) {
  const raw=a.getFlag(scope,backupKey);
  if (!raw) return;
  const data=backup.parse(raw);
  if (a.isToken || !data.linked || data.actor!==a.uuid) throw conflict();
  const t=game.scenes.get(data.scene)?.tokens.get(data.token);
  if (t?.actor===a && t.actorLink) return t;
}
// Find detached backups too: a previous cleanup may have stopped after deleting the scene.
export function cleanupForms(scene:string,tokens:string[]) {
  const forms=new Set<foundry.documents.Actor>();
  const map=game.scenes.get(scene);
  for (const id of tokens) {
    const t=map?.tokens.get(id);
    if (!t?.actorLink) continue;
    if (t.getFlag(scope,pendingKey)) throw conflict();
    if (t.getFlag(scope,"polymorph")) forms.add(checkedForm(t).a);
  }
  for (const a of game.actors) {
    const raw=a.getFlag(scope,backupKey);
    if (!raw || typeof raw!=="object" || Reflect.get(raw,"scene")!==scene || !tokens.includes(Reflect.get(raw,"token"))) continue;
    const data=backup.parse(raw);
    checkPortrait(a,data);
    const t=map?.tokens.get(data.token);
    if (t && (t.actor!==a || !t.actorLink || !forms.has(a))) throw conflict();
    forms.add(a);
  }
  return forms;
}
// 1.4.18 stored the only copy on the token. Promote it only while both images still agree.
export async function preserveLinkedForm(t:LabToken) {
  const {a,data,saved}=checkedForm(t);
  if (saved) return;
  if (!await a.update({[`flags.${scope}.==${backupKey}`]:data}) || !equal(a.getFlag(scope,backupKey),data))
    throw new LabError("Uncertain");
}
async function writeActor(t:LabToken,img:string,shape:ActivePolymorph|null,data:FormBackup,attack?:string) {
  const patch:Record<string,unknown>={img,"system.==activePolymorph":shape};
  if (attack!==undefined) patch[`flags.${scope}.formAttack`]=attack;
  else if (live(t).getFlag(scope,"formAttack")!=null) patch[`flags.${scope}.-=formAttack`]=null;
  if (t.actorLink) patch[`flags.${scope}.${shape?"==":"-="}${backupKey}`]=shape?data:null;
  if (t.parent===game.scenes.active) singleProjection(t);
  if (!await writeHealth(t,live(t),patch) || live(t).img!==img ||
      !equal(live(t).system.activePolymorph,shape) ||
      (live(t).getFlag(scope,"formAttack")??undefined)!==attack ||
      t.actorLink && !equal(live(t).getFlag(scope,backupKey)??null,shape?data:null)) throw new LabError("Uncertain");
}

// Called under turnWrite, including after deleting the containing scene.
export async function restoreDetached(a:foundry.documents.Actor,undo?:FormUndo) {
  requireDirector();
  const raw=a.getFlag(scope,backupKey);
  if (!raw) return;
  const data=backup.parse(raw);
  if (a.isToken || game.actors.get(a.id)!==a || !data.linked || data.actor!==a.uuid) throw conflict();
  if (formProjection(a)) return;
  checkPortrait(a,data,undo);
  if (!await a.update({img:data.before.portrait,"system.==activePolymorph":null,[`flags.${scope}.-=${backupKey}`]:null,
        ...(a.getFlag(scope,"formAttack")!=null && {[`flags.${scope}.-=formAttack`]:null})}) ||
      game.actors.get(a.id)!==a || a.img!==data.before.portrait || a.system.activePolymorph || a.getFlag(scope,backupKey))
    throw new LabError("Uncertain");
}
// Both sides of a form change have a durable pre-image until the token update
// replaces the reservation. Recover only a provably unchanged prefix.
export async function recoverForm(t:LabToken) {
  const raw=t.getFlag(scope,pendingKey);
  if (!raw) return;
  const {restore,missing,attack,...data}=reservation.parse(raw);
  const changed=appearance(data),from=restore?changed:data.before,to=restore?data.before:changed;
  const old=restore?data.form:null,next=restore?null:data.form;
  const verify=()=>{
    if (t.parent===game.scenes.active) singleProjection(t);
    if (!equal(data,{...data,...identity(t)}) || !equal(t.getFlag(scope,pendingKey),raw) ||
        !equal(t.getFlag(scope,"polymorph")??null,restore && !missing?data:null) ||
        t.width!==from.width || t.height!==from.height || t.texture.src!==from.texture) throw conflict();
  };
  verify();
  const a=live(t),saved=a.getFlag(scope,backupKey)??null;
  if (a.img===to.portrait && equal(a.system.activePolymorph,next)) {
    if (t.actorLink && (saved || data.anchor) && !equal(saved,next?data:null) ||
        a.getFlag(scope,"formAttack")!=null) throw conflict();
    // A native move may have happened while pending. Roll back the actor, never the move.
    await writeActor(t,from.portrait,old,data,attack);
  }
  verify();
  if (a!==live(t) || a.img!==from.portrait || !equal(a.system.activePolymorph,old) ||
      data.anchor && t.actorLink && !equal(a.getFlag(scope,backupKey)??null,old?data:null) ||
      attack!==undefined && a.getFlag(scope,"formAttack")!==attack) throw conflict();
  if (!await t.update({[`flags.${scope}.-=${pendingKey}`]:null},{animate:false}) || t.getFlag(scope,pendingKey))
    throw new LabError("Uncertain");
}
export async function setPolymorph(t:LabToken,value:ActivePolymorph|null) {
  requireDirector();
  const before=spatial(t), size=value && squares(value.size);
  let placement:FormPlacement|undefined, direction:string|undefined;
  if (size && expandsAnchor(t,size) && hasMap(t)) {
    const sheet=live(t).sheet;
    if (t.parent!==game.scenes.active) throw conflict();
    singleProjection(t);
    const minimize=anchorCandidates(t,size,true).length>1 && sheet?.rendered && !sheet.minimized;
    if (minimize) await sheet.minimize();
    try {
      const choice=await pickFormAnchor(t,size,cn()?"选择变形占格（保留原格）":"Choose a form footprint containing the original square");
      if (choice.state==="empty") throw new LabError("Terrain");
      if (choice.state==="unavailable") throw new LabError("Unavailable");
      if (choice.state!=="chosen") return;
      placement={anchor:choice.cell};
      direction=choice.direction;
    } finally { if (minimize && sheet.rendered && sheet.minimized) await sheet.maximize(); }
  }
  await turnWrite(()=>{
    if (!equal(before,spatial(t))) throw conflict();
    return changeForm(t,value,undefined,placement);
  });
  if (direction) ui.notifications.info(cn()?`已自动向${direction}扩展占格。`:`Footprint automatically expanded ${direction}.`);
}
function planForm(t:LabToken,value:ActivePolymorph|null,undo?:FormUndo,placement?:FormPlacement) {
    const a=live(t),owner=identity(t),prior=t.getFlag(scope,"polymorph");
    if (t.parent===game.scenes.active) singleProjection(t);
    if ((value && t.parent!==game.scenes.active) || read(t) || t.getFlag(scope,pendingKey) ||
        blockedByCombat(a,t.parent.id,value?undefined:undo)) throw conflict();
    const current={width:t.width,height:t.height,texture:t.texture.src,portrait:a.img};
    const saved=t.actorLink && a.getFlag(scope,backupKey);
    const data=value?backup.parse({...owner,before:current,form:value}):backup.parse(saved||prior);
    if (saved && (value || prior && !equal(prior,data))) throw conflict();
    const {form,before}=data;
    const changed=appearance(data);
    if (value?(prior || a.system.activePolymorph):(!equal(data,{...data,...owner}) ||
        !equal(current,changed) || !equal(form,a.system.activePolymorph))) throw conflict();
    const next=value?changed:before;
    let destination:Point|undefined;
    if (value && expandsAnchor(t,changed.width) && (placement || hasMap(t))) {
      const candidates=anchorCandidates(t,changed.width,true);
      if (placement?.anchor) {
        if (!candidates.some(p=>sameCell(p,placement.anchor!))) throw new LabError("Terrain");
        destination=placement.anchor;
      } else {
        if (candidates.length!==1) throw new LabError(candidates.length?"Manual":"Terrain");
        destination=candidates[0];
      }
      const size=t.parent.grid.size;
      data.anchor=anchor.parse({dx:(t.x-destination.x)/size,dy:(t.y-destination.y)/size});
    } else if (placement?.anchor) throw new LabError("Invalid");
    else if (!value && data.anchor) {
      const size=t.parent.grid.size;
      // The anchor is a cell within the current body, not a teleport to a former scene or position.
      destination={x:t.x+data.anchor.dx*size,y:t.y+data.anchor.dy*size};
    }
    const checkLanding=()=>{
      if (destination || hasMap(t) && (next.width>current.width || next.height>current.height) && !data.anchor) {
        if (!formLanding(t,destination??t,next.width,next.height,true)) throw new LabError("Terrain");
      }
    };
    checkLanding();
    return {a,owner,prior,current,form,data,next,destination,checkLanding,saved};
}
export function preflightRestore(t:LabToken,undo?:FormUndo) {
  planForm(t,null,undo);
}
export async function changeForm(t:LabToken,value:ActivePolymorph|null,undo?:FormUndo,placement?:FormPlacement) {
    const {a,owner,prior,current,form,data,next,destination,checkLanding,saved}=planForm(t,value,undo,placement);
    const from=spatial(t);
    const check=()=>{
      placement?.verify?.();
      if (live(t)!==a || value && t.parent!==game.scenes.active || !equal(spatial(t),from)) throw conflict();
      checkLanding();
    };
    const attack=a.getFlag(scope,"formAttack");
    const marker={...data,restore:!value,...(!value && !prior && {missing:true}),...(typeof attack==="string" && {attack})};
    check();
    try {
      if (!await t.update({[`flags.${scope}.==${pendingKey}`]:marker},{animate:false}) ||
          !equal(t.getFlag(scope,pendingKey),marker) || !equal(identity(t),owner) ||
          live(t).img!==current.portrait || !equal(live(t).system.activePolymorph,value?null:form) ||
          live(t).getFlag(scope,"formAttack")!==attack || !equal(t.getFlag(scope,"polymorph"),prior) ||
          t.actorLink && !equal(live(t).getFlag(scope,backupKey),saved)) throw new LabError("Uncertain");
      check();
      placement?.beforeActor?.();
      await writeActor(t,next.portrait,value?form:null,data);
      check();
      if (t.parent===game.scenes.active) singleProjection(t);
      if (!equal(identity(t),owner) || !equal(t.getFlag(scope,pendingKey),marker) ||
          t.width!==current.width || t.height!==current.height || t.texture.src!==current.texture ||
          !await t.update({width:next.width,height:next.height,"texture.src":next.texture,...destination,
            [`flags.${scope}.-=${pendingKey}`]:null,
            [`flags.${scope}.${value?"==":"-="}polymorph`]:value?data:null},{animate:false}) ||
          !equal(identity(t),owner) || t.width!==next.width || t.height!==next.height || t.texture.src!==next.texture ||
          !equal(spatial(t),{...from,...destination}) ||
          t.getFlag(scope,pendingKey) || !equal(t.getFlag(scope,"polymorph")??null,value?data:null)) throw new LabError("Uncertain");
    } catch (error) {
      if (equal(t.getFlag(scope,pendingKey),marker)) await recoverForm(t);
      throw error;
    }
}
async function editForm(a:foundry.documents.Actor) {
  requireDirector();
  const candidates=[...game.scenes.active?.tokens??[]].filter(t=>t.actor===a);
  if (candidates.length>1) throw new FormSceneConflict(game.scenes.active!);
  const t=formProjection(a)??(a.getFlag(scope,backupKey)?undefined:candidates[0]);
  if (!t && !a.isToken && a.getFlag(scope,backupKey)) {
    return turnWrite(async()=>{
      await restoreDetached(a);
      if (a.getFlag(scope,backupKey)) throw new LabError("Manual");
    });
  }
  if (!t) throw new LabError("Manual");
  const title=cn()?"形态覆写":"Form override";
  if (t.getFlag(scope,pendingKey)) return turnWrite(()=>recoverForm(t));
  if (a.system.activePolymorph) {
    if (await confirm(title,cn()?"恢复立绘、图符和原占格？":"Restore portrait, texture and footprint?")) await setPolymorph(t,null);
    return;
  }
  const chosen=stature(a).current.name;
  const data=await input(title,`<select name="size">${sizes.map((k,i)=>`<option value="${k}" ${k===chosen?"selected":""}>${cn()?labels[i]:k}</option>`).join("")}</select>
    <label>${cn()?"形态名":"Form"}<input name="name" maxlength="80" required></label>
    <label>${cn()?"新立绘（可选本地路径）":"Portrait (optional local path)"}<input name="portrait"></label>
    <label>${cn()?"新图符（可选本地路径）":"Token (optional local path)"}<input name="texture"></label>`);
  if (!data) return;
  if (live(t)!==a) throw conflict();
  await setPolymorph(t,formSchema.parse({name:data.name,size:data.size,source:"gm",
    ...(data.portrait?{portrait:data.portrait}:{}),...(data.texture?{texture:data.texture}:{})}));
}
export function formControl(a:foundry.documents.Actor,bar:HTMLElement) {
  if (a.system.activePolymorph?.mechanics) return;
  if (!designated() || game.user.role!==CONST.USER_ROLES.GAMEMASTER || !a.isOwner || a.system.venue!=="none") return;
  button(bar,"polymorph",()=>editForm(a).catch(error=>{
    if (!(error instanceof FormSceneConflict)) throw error;
    ui.notifications.error(esc(error.message));
  }));
  bar.lastElementChild!.textContent=a.system.activePolymorph?(cn()?"恢复形态":"Restore form"):(cn()?"形态覆写":"Form override");
}
export function initForms() {
  Hooks.on("renderCreatureSheet",({actor:a},html)=>{
    if (a.type!=="character") return;
    const root=html.querySelector<HTMLElement>(".reborn-card");
    if (!root || root.querySelector("[data-reborn=polymorph]")) return;
    formControl(a,root.querySelector<HTMLElement>("[data-dashboard-overview]")??root);
  });
  let timer:ReturnType<typeof setTimeout>;
  const run=async()=>{
    if (!game.ready || !designated() || game.user.role!==CONST.USER_ROLES.GAMEMASTER) return;
    for (const a of game.actors) if (a.getFlag(scope,backupKey)) {
      try {await restoreDetached(a);} catch (error) {report(error);}
    }
    for (const s of game.scenes) for (const t of s.tokens) {
      try {
        if (t.getFlag(scope,pendingKey)) await recoverForm(t);
        if (t.actorLink && t.getFlag(scope,"polymorph") && !t.actor?.getFlag(scope,backupKey)) await preserveLinkedForm(t);
        const saved=t.getFlag(scope,key);
        if (!saved) continue;
        const r=receipt.parse(saved);
        const c=[...game.combats].find(c=>c.id===r.combat);
        if (!c || !pending(c) && (!c.active || !c.started || !c.turns.some(p=>p.token===t))) await resize(t,r.combat);
      } catch (error) {report(error);}
    }
    for (const c of game.combats) {
      try {
        if (c.active && c.started && c.scene && !pending(c)) await reconcileForms(c);
      } catch (error) {report(error);}
    }
  };
  const schedule=()=>{
    clearTimeout(timer);
    timer=setTimeout(()=>{
      let entered=false;
      void turnWrite(async()=>{entered=true;await run();}).catch(e=>{
        if (!entered && e instanceof LabError && e.code==="Conflict") schedule();
        else report(e);
      });
    },100);
  };
  for (const hook of ["ready","canvasReady","updateCombat","deleteCombat","deleteCombatant","updateCombatant","deleteToken","deleteScene"] as const) Hooks.on(hook,schedule);
}
