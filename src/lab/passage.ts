import { z } from "zod";
import { designated } from "../character/actor";
import { spatialStamp } from "./stamp";
import { passageReceipt } from "../economy/ledger";
import { travel } from "../chronicle/record";
import { forget, recording } from "../chronicle/service";
import { button, confirm, esc, input } from "../spells/display";
import { checkGM, report, scope } from "./authority";
import { pending } from "./battle-state";
import { LabError } from "./settlement";
import { turnWrite } from "./turn";
import { aligned, regionContains, spaceText as t, square } from "./space";

const id=z.string().regex(/^[A-Za-z0-9]{16}$/);
const end=z.strictObject({scene:id,level:id,x:z.int(),y:z.int(),elevation:z.number().finite()});
const passage=z.strictObject({target:end,auto:z.boolean()});
type End=z.infer<typeof end>;
const receipt=z.strictObject({from:end,to:end,token:id,actor:id,before:z.string(),after:z.string(),journey:id.optional(),
  phase:z.enum(["reserved","copied","done","reversing"])});
type Receipt=z.infer<typeof receipt>;
const conflict=()=>new LabError("Conflict");
const locationOf=(token:LabToken):End=>({scene:token.parent.id,level:token.level,x:token.x,y:token.y,elevation:token.elevation});
const matches=(token:LabToken,point:LabPoint)=>token.level===point.level && token.elevation===point.elevation &&
  token.x===point.x && token.y===point.y;
const label=(p:End)=>`${game.scenes.get(p.scene)?.name} · ${game.scenes.get(p.scene)?.levels.get(p.level)?.name} · (${p.x}, ${p.y}) · ${p.elevation} ft`;
const visible=(s:LabScene)=>s.navigation && (s.ownership.default??0)>=2 &&
  [...game.users.values()].every(u=>u.isGM || s.testUserPermission(u,"OBSERVER"));
async function read() {
  const raw=await passageReceipt();
  return raw?receipt.parse(JSON.parse(raw)):undefined;
}
async function save(row:Receipt) {
  checkGM();
  await passageReceipt(JSON.stringify(receipt.parse(row)));
}
function movable(token:LabToken,cross:boolean) {
  const a=token.actor;
  return !!a && token.parent.tokens.get(token.id)===token && !token.hidden && !a.system.secret &&
    !a.prototypeToken.hidden && token.actorLink && !a.isToken && token.width===1 && token.height===1 &&
    aligned(token) && !token.getFlag(scope,"summon") && !token.getFlag(scope,"polymorph") &&
    !token.getFlag(scope,"formPending") && !token.getFlag(scope,"bodyReceipt") &&
    ![...game.combats].some(c=>[...(c.combatants??c.turns)].some(p=>p.token===token && (cross || p.hidden || pending(c))));
}
const competing=(r:LabRegion)=>[...r.behaviors].some(b=>!b.disabled && b.type!=="modifyMovementCost");
export function landing(source:LabScene,p:End,reverse=false) {
  const scene=game.scenes.get(p.scene),level=scene?.levels.get(p.level);
  if (!scene || !level || !square(scene) || (scene!==source && (!visible(scene) || !visible(source))) ||
      p.elevation<(level.elevation.bottom??-Infinity) || p.elevation>=(level.elevation.top??Infinity)) throw conflict();
  const size=scene.grid.size,rect=scene.dimensions.sceneRect;
  if (p.x%size || p.y%size || !rect.contains(p.x,p.y) || !rect.contains(p.x+size-1,p.y+size-1) ||
      [...scene.regions].some(r=>(!r.levels.size || r.levels.has(p.level)) &&
        (competing(r) || r.hidden || !reverse && r.getFlag(scope,"passage")) &&
        r.testPoint({...p,x:p.x+size/2,y:p.y+size/2}))) throw new LabError("Terrain");
  return scene;
}
function destination(token:LabToken,p:End,reverse=false) {
  const scene=landing(token.parent,p,reverse);
  const cross=scene!==token.parent;
  if (!movable(token,cross) || (cross && scene.tokens.get(token.id)) || (!cross && matches(token,p))) throw conflict();
  const size=scene.grid.size;
  const occupied=[...scene.tokens].filter(other=>other!==token && other.level===p.level && other.elevation===p.elevation &&
    other.x<p.x+size && other.y<p.y+size && p.x<other.x+size*other.width && p.y<other.y+size*other.height);
  if (occupied.length) throw new LabError(occupied.some(o=>o.hidden)?"Manual":"Terrain");
  return scene;
}
function portable(token:LabToken) {
  const data=token.toObject();
  delete data._regions;
  delete data._movementHistory;
  delete data._stats;
  return data;
}
export function imageHash(image:ReturnType<typeof portable>) {
  const normalized=JSON.stringify(image,(k,v)=>{
    if (k==="_stats" || k==="sort") return;
    if (v && typeof v==="object" && !Array.isArray(v)) {
      const obj=Object.fromEntries(Object.entries(v).sort(([a],[b])=>a.localeCompare(b)));
      if (k==="delta") delete obj._id;
      return obj;
    }
    return v;
  });
  return spatialStamp(normalized);
}
function signature(token:LabToken) {
  return imageHash(portable(token));
}

let copying:{target:LabScene;row:Receipt;after:string}|undefined;
export function internalPassage(token:LabToken,userId:string) {
  return !!copying && designated() && userId===game.user.id && token.parent===copying.target &&
    token.actorLink && token.id===copying.row.token && token.actorId===copying.row.actor && signature(token)===copying.after;
}

// Never delete the source until the new, linked token has been read back.
export async function transferToken(token:LabToken,to:End,expected:string,undo?:Receipt) {
  checkGM();
  const from=locationOf(token),source=token.parent;
  if (signature(token)!==expected) throw conflict();
  const target=destination(token,to,!!undo);
  const {x,y,level,elevation}=to;
  const image={...portable(token),x,y,level,elevation};
  const after=imageHash(image);
  const row:Receipt=undo?{...undo,phase:"reversing"}:{token:token.id,actor:token.actorId,from,to,before:expected,after,phase:"reserved"};
  if (!undo && recording()) row.journey=foundry.utils.randomID();
  if (undo && after!==row.before) throw conflict();
  await save(row);
  try {
    if (signature(token)!==expected || !matches(token,from) || target!==destination(token,to,!!undo)) throw conflict();
    checkGM();
  } catch (error) {
    if (undo) await save(undo);
    else await passageReceipt(null);
    throw error;
  }
  let next:LabToken|undefined;
  if (target===source) {
    next=await token.update({x,y,level,elevation},{animate:false,rebornPassage:true});
  } else {
    copying={target,row,after};
    try {[next]=await target.createEmbeddedDocuments("Token",[image],{keepId:true});}
    finally {copying=undefined;}
  }
  checkGM();
  if (!next || next.id!==row.token || next.actorId!==row.actor || !next.actorLink || next.hidden ||
      !matches(next,to) || target.tokens.get(row.token)!==next) throw new LabError("Uncertain");
  if (signature(next)!==after) throw new LabError("Uncertain");
  if (target!==source) {
    if (!undo) {row.phase="copied";await save(row);}
    if (signature(token)!==expected || signature(next)!==after ||
        !movable(token,true) || !movable(next,true) || !visible(source) || !visible(target)) throw conflict();
    checkGM();
    await source.deleteEmbeddedDocuments("Token",[token.id]);
    if (source.tokens.get(token.id) || target.tokens.get(token.id)!==next) throw new LabError("Uncertain");
  }
  if (undo) await returned(row);
  else {
    row.phase="done";await save(row);
    if (row.journey) travel(target,next,`p:${row.journey}`);
  }
  ui.notifications.info(`${t("arrived")} ${esc(label(to))}`);
}
async function returned(row:Receipt) {
  await passageReceipt(null);
  if (row.journey) forget(`p:${row.journey}`);
}
export async function recoverPassage(closeOnly=false) {
  checkGM();
  const row=await read();
  if (!row) return ui.notifications.info(t("noPassage"));
  const absent=!game.scenes.get(row.from.scene)?.tokens.get(row.token) && !game.scenes.get(row.to.scene)?.tokens.get(row.token);
  if (!await confirm(t(closeOnly?"closePassage":"return"),`${label(row.to)} → ${label(row.from)} · ${row.phase}${absent?`\n${t("absent")}`:""}`)) return;
  await turnWrite(async()=>{
    checkGM();
    if (JSON.stringify(await read())!==JSON.stringify(row)) throw conflict();
    const a=game.scenes.get(row.from.scene)?.tokens.get(row.token);
    const b=game.scenes.get(row.to.scene)?.tokens.get(row.token);
    const original=a && matches(a,row.from) && a.actorId===row.actor && signature(a)===row.before;
    if (closeOnly) {
      if (a && b && a!==b || absent!==(!a && !b)) throw conflict();
      await passageReceipt(null);
      return;
    }
    if (original && (!b || a===b) && row.phase!=="done") {
      await returned(row);return;
    }
    if (!b || !matches(b,row.to) || b.actorId!==row.actor || !movable(b,a!==b) || signature(b)!==row.after) throw conflict();
    if (a && a!==b) {
      if (row.phase==="done" || !a.actorLink || a.actorId!==row.actor || (row.phase==="reversing" && !original) ||
          a.parent.tokens.get(a.id)!==a) throw conflict();
      checkGM();
      await b.parent.deleteEmbeddedDocuments("Token",[b.id]);
      if (b.parent.tokens.get(b.id) || a.parent.tokens.get(a.id)!==a) throw new LabError("Uncertain");
      await returned(row);
    } else await transferToken(b,row.from,row.after,row);
  });
}
function enter(token:LabToken,origin:LabPoint,dest:LabPoint) {
  if (token.parent!==game.scenes.active || !matches(token,dest) || origin.level!==dest.level ||
      origin.elevation!==dest.elevation || !movable(token,false)) return;
  const s=token.parent.grid.size;
  const regions=[...token.parent.regions].filter(r=>r.getFlag(scope,"passage") && regionContains(r,token) &&
    !r.testPoint({...origin,x:origin.x+s/2,y:origin.y+s/2}));
  if (regions.length>1 || regions.length && [...token.parent.regions].some(r=>competing(r) &&
      (!r.levels.size || r.levels.has(dest.level)) && r.testPoint({...dest,x:dest.x+s/2,y:dest.y+s/2}))) throw new LabError("Manual");
  return regions[0];
}
async function arrive(token:LabToken,move:{id:string;origin:LabPoint;destination:LabPoint},userId:string) {
  checkGM();
  const user=game.users.get(userId);
  const region=enter(token,move.origin,move.destination);
  if (!region || !user || (!user.isGM && !token.actor?.testUserPermission(user,"OWNER"))) return;
  const config=passage.parse(region.getFlag(scope,"passage"));
  const pendingRow=await read();
  if (pendingRow && pendingRow.phase!=="done") throw new LabError("Pending");
  const proof=signature(token);
  const check=()=>{
    checkGM();
    if (token.movement.id!==move.id || enter(token,move.origin,move.destination)!==region ||
        (!user.isGM && !token.actor?.testUserPermission(user,"OWNER")) ||
        JSON.stringify(passage.parse(region.getFlag(scope,"passage")))!==JSON.stringify(config)) throw conflict();
    destination(token,config.target);
  };
  check();
  if (!config.auto && !await confirm(t("passage"),`${token.name} · ${region.name} → ${label(config.target)}`)) return;
  await turnWrite(async()=>{
    const prior=await read();
    if (prior && prior.phase!=="done") throw new LabError("Pending");
    check();
    await transferToken(token,config.target,proof);
  });
}

async function configure() {
  checkGM();
  const scene=game.scenes.active;
  const regions=scene?[...scene.regions].filter(r=>!r.hidden):[];
  const select=await input(t("passage"),`<select name="region">${regions.map(r=>`<option value="${r.id}">${esc(r.name)}</option>`).join("")}</select>
    <select name="action">${["stairs","difficult","clearRegion","return","closePassage"].map(k=>`<option value="${k}">${t(k)}</option>`).join("")}</select><p>${t("passageHint")}</p>`);
  if (!select) return;
  if (select.action==="return" || select.action==="closePassage") return recoverPassage(select.action==="closePassage");
  if (!scene) throw new LabError("Terrain");
  const region=regions.find(r=>r.id===select.region);
  if (!region || !["stairs","difficult","clearRegion"].includes(String(select.action))) throw new LabError("Invalid");
  const before=JSON.stringify(region.toObject());
  let config:z.infer<typeof passage>|null=null;
  if (select.action==="stairs") {
    const levels=[...game.scenes].filter(s=>square(s) && (s===scene || visible(scene) && visible(s)))
      .flatMap(s=>[...s.levels].map(l=>({scene:s,level:l})));
    const answer=await input(t("stairs"),`<select name="level">${levels.map(({scene:s,level:l},i)=>
      `<option value="${i}">${esc(s.name)} · ${esc(l.name)} · ${l.elevation.base} ft</option>`).join("")}</select>
      <p>${t("pixel")}</p>${["x","y"].map(k=>`<label>${k}<input required name="${k}" type="number" min="0" step="1"></label>`).join("")}
      <label><input type="checkbox" name="auto">${t("auto")}</label>`);
    if (!answer) return;
    const dest=levels[Number(answer.level)];
    if (!dest) throw new LabError("Invalid");
    config=passage.parse({target:{scene:dest.scene.id,level:dest.level.id,x:Number(answer.x),y:Number(answer.y),
      elevation:dest.level.elevation.base},auto:answer.auto===true});
  }
  const hard=select.action==="difficult";
  if (!await confirm(t("passage"),`${region.name} · ${t(String(select.action))} ${config?label(config.target):""}`)) return;
  await turnWrite(async()=>{
    checkGM();
    if (scene!==game.scenes.active || scene.regions.get(region.id)!==region || before!==JSON.stringify(region.toObject())) throw conflict();
    if (config) {
      const p=config.target,dest=landing(scene,p),size=dest.grid.size;
      if (competing(region) || (dest===scene && (!region.levels.size || region.levels.has(p.level)) &&
          region.testPoint({...p,x:p.x+size/2,y:p.y+size/2}))) throw new LabError("Terrain");
    }
    const saved=await region.update({[`flags.${scope}.passage`]:config,[`flags.${scope}.difficult`]:hard});
    if (!saved || region.getFlag(scope,"difficult")!==hard ||
        JSON.stringify(region.getFlag(scope,"passage")??null)!==JSON.stringify(config)) throw new LabError("Uncertain");
  });
}

export function initPassages() {
  const starts=new WeakMap<LabToken,{origin:LabPoint;next:LabPoint;id:string}>();
  Hooks.on("renderSceneDirectory",(_,html)=>{
    if (designated() && !html.querySelector("[data-reborn=passage]")) button(html.querySelector(".directory-header")??html,"passage",configure);
  });
  Hooks.on("moveToken",(token,move,options,user)=>{
    if (options?.rebornPassage || options?.isUndo || ["undo","teleport"].includes(move.method) ||
        !designated() || token.hidden || !token.actorLink || ![...token.parent.regions].some(r=>r.getFlag(scope,"passage"))) {
      starts.delete(token);return;
    }
    const previous=starts.get(token);
    const origin=previous && previous.id===move.id && previous.next.x===move.origin.x && previous.next.y===move.origin.y &&
      previous.next.level===move.origin.level && previous.next.elevation===move.origin.elevation?previous.origin:move.origin;
    if (move.pending.waypoints.length) {starts.set(token,{origin,next:move.destination,id:move.id});return;}
    starts.delete(token);
    const process=async()=>{
      await token.movement.animation.ended;
      if (token.movement.id!==move.id || !matches(token,move.destination)) return;
      await arrive(token,{...move,origin},user.id);
    };
    setTimeout(()=>void process().catch(report),100);
  });
}
