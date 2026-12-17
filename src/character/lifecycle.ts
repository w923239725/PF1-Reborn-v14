import { checkGM, report, requireDirector, scope } from "../lab/authority";
import { LabError } from "../lab/settlement";
import { pending } from "../lab/battle-state";
import { turnWrite } from "../lab/turn";
import { confirm, esc, input } from "../spells/display";
import { character, cn, designated, guard, invalidateHealth, label as t, stamp } from "./actor";
import type { Actor } from "./actor";
import { animalStats } from "./companion";
import { aligned, canCross, mapStamp } from "../lab/space";
import { approval } from "../governance/changes";
import { visibleSource } from "../governance/registry";
import { decision } from "../governance/policy";
import { deriveLink, followerOwnership, legacyCompanionVitals, occupied, syncFollower, syncFollowerOwnership } from "../core/followers";

export interface Summon {
  scene:string; token:string; template:string; owner:string; key:string;
  expiry:{mode:"seconds";time:number} | {mode:"rounds";combat:string;round:number;anchor:string;turn:number};
}

export function due(s:Summon,time:number,combat?:foundry.documents.Combat) {
  const end = s.expiry;
  if (end.mode==="seconds") return time>=end.time;
  if (!combat || !combat.started) return true;
  const turn = combat.turns.findIndex(p=>p.id===end.anchor);
  return combat.round>end.round || (combat.round===end.round && combat.turn>=(turn<0 ? end.turn : turn));
}

export async function bind(master:Actor) {
  requireDirector();
  const choices=()=>{
    if (master.type!=="character" || master.isToken || game.actors.get(master.id)!==master ||
        !master.system.build || master.system.bond || master.system.masterLink || occupied(master)) throw new LabError("Blocked");
    const hero=character(master);
    return [...(hero.companion?["companion" as const]:[]),...(hero.features.includes("familiar")?["familiar" as const]:[])];
  };
  const kinds=choices();
  if (!kinds.length) throw new LabError("Blocked");
  const label=(kind:"companion"|"familiar")=>kind==="companion"?t("companion"):cn()?"魔宠":"Familiar";
  const expected = stamp(master);
  const data=await input(kinds.length===1?label(kinds[0]):cn()?"创建随从":"Create follower",
    `<p>${esc(master.name)}</p><select name="kind">${kinds.map(k=>`<option value="${k}">${label(k)}</option>`).join("")}</select>`+
    (kinds.includes("companion")?`<label>${t("companion")}<select name="growth">
      <option value="7">${t("wolf")} · 7</option><option value="4">${cn()?"小型猫科":"Small cat"} · 4</option></select></label>`:"")+
    (kinds.includes("familiar")?`<p>${cn()?"魔宠会绑定主人并使用主人的半数生命上限；其余生物数据请按所选魔宠手填。":"A familiar links to its master and uses half the master's maximum HP. Enter the chosen familiar's remaining creature stats manually."}</p>`:""));
  if (!data) return;
  await turnWrite(async()=>{
    requireDirector();
    guard(master,expected);
    const available=choices();
    const kind=available.find(k=>k===data.kind)??(data.kind===undefined && available.length===1?available[0]:undefined);
    if (!kind || !kinds.includes(kind)) throw new LabError("Blocked");
    const existing = [...game.actors].find(a=>kind==="companion" && a.system.bond?.master===master.id ||
      a.system.masterLink?.kind===kind && a.system.masterLink.master===master.id);
    if (existing) {
      await syncFollowerOwnership(existing);
      await existing.sheet.render({force:true});
      return;
    }
    const growth=kind==="companion"?Number(data.growth):7;
    if (growth!==4 && growth!==7) throw new LabError("Blocked");
    const link=deriveLink(master,{master:master.id,kind,offset:0,growth,evolutionPoints:0});
    const name=kind==="familiar"?label(kind):growth===7?t("wolf"):cn()?"小型猫科":"Small cat";
    const created = await foundry.documents.Actor.create({name:`${master.name} · ${name}`,type:"npc",
      prototypeToken:{actorLink:true},ownership:followerOwnership(master),
      system:{masterLink:link,hp:{value:kind==="familiar"?link.halfHP:animalStats(link).values.hp}}});
    if (!created || created.system.masterLink?.master!==master.id || created.system.masterLink.kind!==kind) throw new LabError("Uncertain");
    await created.sheet.render({force:true});
  });
}

function registry() { return game.settings.get(scope,"summons"); }

export async function summon(master:Actor) {
  checkGM();
  const scene = game.scenes.active;
  const origins = scene && [...scene.tokens].filter(t=>t.actor===master && !t.hidden);
  if (!scene || origins?.length!==1 || !aligned(origins[0]) || origins[0].width!==1 || origins[0].height!==1) {
    throw new LabError("Terrain");
  }
  const [origin]=origins;
  const position=()=>JSON.stringify([origin.x,origin.y,origin.level,origin.elevation,mapStamp(scene)]);
  const initial=position();
  const check=decision();
  const actors = [...game.actors].filter(a=>a.type==="npc" && !a.hasPlayerOwner && !a.system.bond && !a.system.masterLink && visibleSource(a.system.creature,check) &&
    !a.system.secret && !a.prototypeToken.hidden);
  if (!actors.length) return ui.notifications.warn(t("npc"));
  const c = game.combat;
  const anchor = c?.combatant?.id;
  const inCombat = c?.started && c.scene===scene && anchor;
  const clock = [c?.round,c?.turn];
  const expected = stamp(master);
  const data = await input(cn()?"手动投放（不消耗法术位）":"Manual placement (no spell slot spent)",`<select name="template">${actors.map(a=>`<option value="${a.id}">${esc(a.name)}</option>`).join("")}</select>
    <select name="mode">${inCombat?`<option value="rounds">${t("rounds")}</option>`:""}<option value="seconds">${t("seconds")}</option></select>
    <input type="number" name="duration" min="1" max="864000" required value="1">
    <small>${cn()?"仅投放临时棋子，不施法、不消耗法术位。":"Places a temporary token only; does not cast a spell or spend a spell slot."} ${t("summonHint")}</small>`);
  if (!data) return;
  const duration = Number(data.duration);
  const template = actors.find(a=>a.id===data.template);
  if (!Number.isInteger(duration) || duration<1 || duration>864000 || !template) throw new LabError("Invalid");
  const options=await approval([{...template.system.creature,use:"creature"}]);
  if (!options) return;
  await turnWrite(async()=>{
    const verify = () => {
      guard(master,expected);
      if (scene!==game.scenes.active || position()!==initial || origin.actor!==master || origin.hidden || scene.tokens.get(origin.id)!==origin ||
          game.actors.get(template.id)!==template || !visibleSource(template.system.creature,decision()) || template.hasPlayerOwner || template.system.secret ||
          template.system.bond || template.system.masterLink || template.prototypeToken.hidden) throw new LabError("Conflict");
      if (data.mode==="rounds" && (!c?.started || c.scene!==scene || game.combat!==c || c.combatant?.id!==anchor ||
          clock[0]!==c.round || clock[1]!==c.turn)) throw new LabError("StaleTurn");
    };
    verify();
    let expiry:Summon["expiry"];
    if (data.mode==="rounds") {
      if (!c || !inCombat || !anchor) throw new LabError("StaleTurn");
      expiry = {mode:"rounds",combat:c.id,round:c.round+duration,anchor,turn:c.turn};
    } else if (data.mode==="seconds") expiry = {mode:"seconds",time:game.time.worldTime+duration};
    else throw new LabError("Invalid");
    const size = scene.grid.size;
    const cell = [[1,0],[-1,0],[0,1],[0,-1],[1,1],[1,-1],[-1,1],[-1,-1]].map(([dx,dy])=>
      ({x:origin.x+dx*size,y:origin.y+dy*size})).find(({x,y})=>
      scene.dimensions.sceneRect.contains(x,y) && scene.dimensions.sceneRect.contains(x+size-1,y+size-1) &&
      canCross(origin,origin,{x,y}) && ![...scene.tokens].some(t=>t.level===origin.level &&
        t.x<x+size && t.x+size*t.width>x && t.y<y+size && t.y+size*t.height>y));
    if (!cell) throw new LabError("Terrain");
    const key = foundry.utils.randomID();
    const doc = await template.getTokenDocument({...cell,level:origin.level,elevation:origin.elevation,actorLink:false,hidden:false,width:1,height:1,
      name:`${t("summon")} · ${template.name}`,disposition:origin.disposition,flags:{[scope]:{summon:key}}});
    verify();
    const [token] = await scene.createEmbeddedDocuments("Token",[doc.toObject()],options);
    if (!token || token.actorLink || token.getFlag(scope,"summon")!==key) throw new LabError("Uncertain");
    const entry:Summon = {key,scene:scene.id,token:token.id,template:template.id,owner:master.id,expiry};
    try {
      await game.settings.set(scope,"summons",[...registry(),entry]);
      if (!registry().some(r=>r.key===key)) throw new LabError("Uncertain");
    } catch (error) {
      if (token.getFlag(scope,"summon")===key && !token.actorLink && token.actorId===template.id) {
        await scene.deleteEmbeddedDocuments("Token",[token.id]);
      }
      throw error;
    }
  });
  schedule();
}

export function expiringSummons(time:number) {
  return registry().filter(row=>row.expiry.mode==="seconds" && row.expiry.time<=time);
}

export async function expireSeconds(expected:Summon[]) {
  checkGM();
  for (const row of expected) {
    const current=registry().find(s=>s.key===row.key);
    const scene=game.scenes.get(row.scene);
    const token=scene?.tokens.get(row.token);
    if (!scene || !token || token.actorLink || token.actorId!==row.template || token.getFlag(scope,"summon")!==row.key ||
        JSON.stringify(current)!==JSON.stringify(row) || row.expiry.mode!=="seconds" || row.expiry.time>game.time.worldTime ||
        [...game.combats].some(c=>c.turns.some(p=>p.token===token))) throw new LabError("Conflict");
    checkGM();
    await scene.deleteEmbeddedDocuments("Token",[token.id]);
    if (scene.tokens.get(token.id)) throw new LabError("Uncertain");
    checkGM();
    await game.settings.set(scope,"summons",registry().filter(s=>s.key!==row.key));
    if (registry().some(s=>s.key===row.key)) throw new LabError("Uncertain");
  }
}

const canReconcile=()=>designated() && game.ready && game.socket.connected;
async function reconcile() {
  if (!canReconcile()) return;
  checkGM();
  const rows = registry();
  const remaining:Summon[] = [];
  for (const row of rows) {
    const scene = game.scenes.get(row.scene);
    const token = scene?.tokens.get(row.token);
    if (!scene || !token) continue;
    const expiry = row.expiry;
    if (expiry.mode==="seconds") {remaining.push(row);continue;}
    const combat = [...game.combats].find(c=>c.id===expiry.combat);
    if (!due(row,game.time.worldTime,combat) ||
        [...game.combats].some(c=>pending(c) && c.turns.some(p=>p.token===token))) { remaining.push(row); continue; }
    if (token.actorLink || token.actorId!==row.template || token.getFlag(scope,"summon")!==row.key) {
      ui.notifications.warn(t("changedSummon"));
      continue;
    }
    try {
      checkGM();
      await scene.deleteEmbeddedDocuments("Token",[token.id]);
      if (scene.tokens.get(token.id)) throw new LabError("Uncertain");
    } catch (error) {
      remaining.push(row);
      report(error);
    }
  }
  if (remaining.length!==rows.length) {
    checkGM();
    await game.settings.set(scope,"summons",remaining);
    if (JSON.stringify(registry())!==JSON.stringify(remaining)) report(new LabError("Uncertain"));
  }
  for (const pet of game.actors) {
    try { await synchronize(pet); }
    catch (error) {
      if (error instanceof LabError && error.code==="Conflict") schedule();
      else report(error);
    }
  }
}

async function synchronize(pet:Actor) {
    if (pet.system.masterLink) return syncFollower(pet);
    await syncFollowerOwnership(pet);
    const old = pet.system.bond;
    if (!old || pet.type!=="npc" || pet.system.build) return;
    const master = game.actors.get(old.master);
    const rank = master?.system.build ? character(master).companion : 0;
    if (occupied(pet,master)) return;
    if (!rank) {
      if (!old.suspended) {
        checkGM();
        if (!await pet.update({"system.bond.suspended":true}) || !pet.system.bond?.suspended) throw new LabError("Uncertain");
      }
      return;
    }
    if (rank===old.rank && !old.suspended) return;
    const {value,dead}=legacyCompanionVitals(pet,rank);
    checkGM();
    if (!await pet.update({"system.bond.rank":rank,"system.hp.value":value,...invalidateHealth,
      ...(dead && {"system.survival.dead":true}),
      ...(old.suspended && {"system.bond.-=suspended":null})}) ||
        pet.system.bond?.suspended || pet.system.bond?.rank!==rank || pet.system.hp.value!==value ||
        dead && !pet.system.survival.dead) throw new LabError("Uncertain");
}

let timer:ReturnType<typeof setTimeout>;
let revoking=false,revocationsPending=false;
function schedule() {
  if (!designated()) return;
  clearTimeout(timer);
  timer = setTimeout(()=>void turnWrite(reconcile).catch(error=>{
    if (error instanceof LabError && error.code==="Conflict") schedule();
    else report(error);
  }),80);
}

function refreshOwnership() {
  schedule();
  if (!canReconcile()) return;
  revocationsPending=true;
  if (!revoking) void revokeOwnership();
}

async function revokeOwnership() {
  // Restrict native access now; combat and ledger locks still govern growth and rebinding.
  revoking=true;
  try {
    do {
      revocationsPending=false;
      await Promise.all([...game.actors].map(async pet=>{
        try { await syncFollowerOwnership(pet,true); }
        catch (error) {
          if (error instanceof LabError && error.code==="Conflict") schedule();
          else report(error);
        }
      }));
    } while (revocationsPending && canReconcile());
  } finally {revoking=false;}
}

function changesAccess(changes:object) {
  const paths=(data:object)=>Object.keys(data).map(k=>k.replace(/(?:==|-=)/g,""));
  const link=/^(?:masterLink|bond)(?:\.|$)/;
  if ("==system" in changes || "-=system" in changes ||
      paths(changes).some(key=>/^ownership(?:\.|$)/.test(key) || key.startsWith("system.") && link.test(key.slice(7)))) return true;
  const system=Reflect.get(changes,"system");
  return !!system && typeof system==="object" && paths(system).some(key=>link.test(key));
}

export function initDaily() {
  game.settings.register(scope,"summons",{scope:"world",config:false,type:Array,default:[]});
  for (const event of ["updateCombat","deleteCombat","deleteToken","deleteCombatant"] as const) {
    Hooks.on(event,schedule);
  }
  for (const event of ["ready","createUser","updateUser","deleteUser"] as const)
    Hooks.on(event,refreshOwnership);
  Hooks.on("createActor",refreshOwnership);
  Hooks.on("deleteActor",refreshOwnership);
  Hooks.on("userConnected",refreshOwnership);
  const socket=game.socket as typeof game.socket & {on?(event:"connect",callback:()=>void):void};
  socket.on?.("connect",refreshOwnership);
  Hooks.on("updateActor",(_,changes)=>{
    if (changes && changesAccess(changes)) refreshOwnership();
    else schedule();
  });
  Hooks.on("updateSetting",setting=>{ if (setting.key===`${scope}.labGM`) refreshOwnership(); });
}
