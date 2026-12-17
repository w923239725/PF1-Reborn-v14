import { cn, guard, stamp, type Actor } from "../character/actor";
import { energyPacket, guards } from "../defense/guards";
import { die, modifiers, savingThrow } from "../depth/service";
import { snapshot as vitals } from "../depth/rules";
import { healthState, sealDeath } from "../depth/health";
import { commitInTurn, ensureSettled, ledger, undo, type Impact } from "../economy/ledger";
import { issuedSummon } from "../forms/batches";
import { decision } from "../governance/policy";
import { report, requireDirector } from "../lab/authority";
import { finish, signature, start } from "../lab/battle";
import { change } from "../lab/battle-ledger";
import { participants } from "../lab/battle-state";
import { mode } from "../lab/cards";
import { LabError, remaining } from "../lab/settlement";
import { activeTurn, turnWrite } from "../lab/turn";
import { physicalDR } from "../rules/components";
import { energyTypes } from "../rules/mitigation";
import { afterTemporary, consume, type Use } from "../rules/pools";
import { confirm, esc, input } from "../spells/display";
import { liveGrants, pool, pools } from "../spells/effects";
import { stacked } from "../spells/engine";
import { defenseModifier } from "../spells/profile";
import { changeTrap, hazardEpoch, initHazardIndex, readHazard, saveSecret, usableHazard } from "./hazard-store";
import type { Hazard } from "./types";
export { readHazard } from "./hazard-store";
export { openCalculator } from "./calculator";

const say=(zh:string,en:string)=>cn()?zh:en;
const stale=()=>new LabError("Conflict");
function verify(a:Actor,expected:string) {
  requireDirector();guard(a,expected);
  if (a.type!=="hazard" || !a.isOwner || a.hasPlayerOwner || !a.system.secret) throw new LabError("Blocked");
}
export async function saveHazard(a:Actor,expected:string,h:Hazard) {
  await turnWrite(async()=>{
    await ensureSettled();verify(a,expected);
    const before=a.system.hazardKey,after=await saveSecret(h);
    verify(a,expected);
    await changeTrap({actor:a.id,before,after},false);
  });
}
export async function bindRegion(a:Actor) {
  const expected=stamp(a),h=await readHazard(a);
  const scene=game.scenes.active;
  if (!scene) throw new LabError("Manual");
  const rows=[...scene.regions];
  const data=await input(say("绑定当前地图区域","Bind active scene region"),
    `<select name="region"><option value="">${say("解除绑定","Unbind")}</option>`+
    rows.map(r=>`<option value="${r.id}" ${h.region?.scene===scene.id && h.region.id===r.id?"selected":""}>${esc(r.name)}</option>`).join("")+`</select>`);
  if (!data) return;
  const r=rows.find(row=>row.id===data.region);
  if (scene!==game.scenes.active || data.region && (!r || scene.regions.get(r.id)!==r)) throw stale();
  await saveHazard(a,expected,{...h,region:r?{scene:scene.id,id:r.id}:null,trigger:r?"entry":"manual"});
}
function inside(r:LabRegion,t:LabToken,p:LabPoint) {
  const s=t.parent.grid.size;
  return (!r.levels.size || r.levels.has(p.level)) &&
    r.testPoint({...p,x:p.x+t.width*s/2,y:p.y+t.height*s/2});
}
export function entered(r:LabRegion,t:LabToken,from:LabPoint,to:LabPoint) {
  return !inside(r,t,from) && inside(r,t,to);
}
export function arrivalEntry(r:LabRegion,t:LabToken,from:LabPoint & {scene:string},to:LabPoint) {
  return !r.hidden && (from.scene!==t.parent.id || !inside(r,t,from)) && inside(r,t,to);
}
function recipient(t:LabToken,arrival?:()=>boolean) {
  const a=t.actor;
  if (a && ["npc","character"].includes(a.type) && a.system.venue==="none" &&
      (arrival?arrival():t.parent===game.scenes.active) && t.parent.tokens.get(t.id)===t &&
      (t.actorLink || !a.hasPlayerOwner || a.isToken && a.token===t && issuedSummon(t))) return a;
}
function target(t:LabToken,entry?:Entry) {
  const a=recipient(t,entry?.arrival);
  if (!a) throw stale();
  if (healthState(a)==="dead") throw new LabError("Blocked");
  return a;
}
type Entry={region:LabRegion;epoch:string;arrival?:()=>boolean};
async function settle(a:Actor,t:LabToken,h:Hazard,expected:string,entry?:Entry) {
  const recipient=target(t,entry),prior=stamp(recipient);
  const region=entry?.region;
  const c=game.combat?.started?game.combat:undefined;
  const turn=c?activeTurn():null,p=c && participants(c).find(p=>p.token===t);
  if (c && (!turn || !p)) throw new LabError("Manual");
  const snapshot=turn && signature(turn);
  const check=()=>{
    verify(a,expected);usableHazard(h);
    if (h.disabled || decision()(a.system.creature??{}).availability!=="allowed") throw new LabError("Blocked");
    if (target(t,entry)!==recipient || prior!==stamp(recipient) || (game.combat?.started?game.combat:undefined)!==c ||
        entry && hazardEpoch()!==entry.epoch ||
        region && (h.region?.scene!==t.parent.id || t.parent.regions.get(h.region.id)!==region) ||
        turn && snapshot!==signature(turn)) throw stale();
  };
  check();
  const s=recipient.system,{list,save}=modifiers(recipient),uses:Use[]=[];
  const grants=p && c?liveGrants(c,p.id):[];
  const notes=[`${a.name} → ${t.name}`,h.spell];
  let hit=true,resisted=false,saved=false;
  if (h.attack!=null) {
    const base=h.touch?s.defenses.touch:s.ac;
    if (base==null) throw new LabError("MissingDefense");
    const ac=base+defenseModifier(list,recipient,h.touch,false);
    const n=await die();
    hit=savingThrow(n,h.attack,ac);
    notes.push(`d20 ${n} + ${h.attack} / AC ${ac} ${hit?"✓":"×"}`);
  }
  if (hit && h.sr && s.battle.sr) {
    const n=await die();resisted=n+h.cl<s.battle.sr;
    notes.push(`d20 ${n} + ${h.cl} / SR ${s.battle.sr} ${resisted?"×":"✓"}`);
  }
  if (hit && !resisted && h.save!=="none") {
    const mod=save(h.save);
    if (mod==null) throw new LabError("MissingSave");
    const n=await die();saved=savingThrow(n,mod,h.dc);
    consume(uses,pool(grants,"guidance"),1);
    notes.push(`${h.save} ${n} + ${mod} / DC ${h.dc} ${saved?"✓":"×"}`);
  }
  let damage=0;
  if (hit && !resisted && (!saved || h.half)) {
    const dice=[];
    for (let i=0;i<h.count;i++) dice.push(await die(h.faces));
    damage=dice.reduce((n,v)=>n+v,h.flat);
    notes.push(`${h.count}d${h.faces} [${dice.join(", ")}] + ${h.flat} = ${damage}`);
    if (saved) damage=Math.floor(damage/2);
    const energy=energyTypes.find(k=>k===h.damage);
    if (energy) {
      const row=energyPacket(recipient,energy,damage,stacked(list,"resist",{energy}),uses,pool(grants,"absorb",energy));
      damage=row.net;notes.push(row.detail);
    } else if (h.damage==="physical" && !(h.attack!=null && h.touch))
      damage=Math.max(0,damage-physicalDR(s.dr,guards(recipient).dr).amount);
  }
  const hp=s.hp,loss=afterTemporary(uses,pools(grants,"temp"),hp.temp,damage);
  const next=remaining({hp:hp.value,temp:hp.temp,target:recipient.uuid,head:null,inherited:false,tempInherited:false},loss);
  notes.push(`${h.damage} −${damage} · HP ${hp.value} → ${next.value} · ${hp.temp} → ${next.temp}`);
  const summary=notes.filter(Boolean).join("\n");
  check();
  const trap={actor:a.id,before:a.system.hazardKey,after:await saveSecret({...h,disabled:h.reset!=="auto"})};
  check();
  if (turn && snapshot && p) {
    const e=start(turn,p,[p],"ruling");
    e.private=true;e.trap=trap;e.summary=summary;e.uses=uses;
    e.results={[p.id]:{hit,resisted,saved,damage:[{type:h.damage,amount:damage}]}};
    if (loss) e.changes.push(change(p,next));
    await finish(turn,snapshot,e);
  } else {
    const priorVitals=vitals(recipient),nextVitals=structuredClone(priorVitals);
    nextVitals.hp=next.value;
    sealDeath(recipient,priorVitals,nextVitals);
    const before:Impact={hp:hp.value,temp:hp.temp,stable:s.survival.stable,...(s.survival.dead && {dead:true})};
    const after:Impact={hp:next.value,temp:next.temp,stable:loss>hp.temp?false:before.stable,
      ...(nextVitals.survival.dead && {dead:true})};
    const delta=t.actorLink?null:t.delta.toObject().system?.hp;
    await commitInTurn("hazard",undefined,()=>{
      check();
      return {summary,steps:[{kind:"trap",...trap},...(loss?[{kind:"impact" as const,actor:t.actorId,scene:t.parent.id,
        token:t.id,uuid:recipient.uuid,linked:t.actorLink,before,after,
        inheritHP:!t.actorLink && delta?.value===undefined,inheritTemp:!t.actorLink && delta?.temp===undefined}]:[])]};
    });
  }
  ui.notifications.info(esc(summary));
}
async function trigger(a:Actor,t:LabToken,entry?:Entry) {
  const current=target(t,entry),revision=stamp(current);
  const expected=stamp(a),h=await readHazard(a);
  if (entry && (hazardEpoch()!==entry.epoch || h.disabled || h.trigger!=="entry" ||
      h.region?.scene!==t.parent.id || h.region.id!==entry.region.id || t.parent.regions.get(entry.region.id)!==entry.region)) return;
  verify(a,expected);
  if (h.disabled) throw new LabError("Blocked");
  if (current!==target(t,entry) || stamp(current)!==revision) throw stale();
  if ((!entry || mode()!=="auto") && !await confirm(say("触发危害","Trigger hazard"),
    `${a.name} → ${t.name} · ${h.save} DC ${h.dc} · ${h.count}d${h.faces}+${h.flat} ${h.damage} ${h.spell}`)) return;
  const combat=game.combat;
  // Guided movement owns the writer until its last cell. Only retry admission;
  // a roll or write that already started must never be replayed.
  for (let i=0;;i++) {
    if (entry && hazardEpoch()!==entry.epoch) return;
    let started=false;
    try {
      return await turnWrite(async()=>{
        started=true;
        await ensureSettled();
        if (entry && hazardEpoch()!==entry.epoch) return;
        if (game.combat!==combat || current!==target(t,entry) || stamp(current)!==revision) throw stale();
        await settle(a,t,h,expected,entry);
      });
    } catch (error) {
      if (started || !entry || i>=100 || !(error instanceof LabError) || error.code!=="Conflict") throw error;
      await new Promise(resolve=>setTimeout(resolve,50));
    }
  }
}
export async function triggerHazard(a:Actor) {
  requireDirector();
  const picked=[...game.user.targets];
  if (picked.length!==1 || !picked[0].isVisible) throw new LabError("Manual");
  await trigger(a,picked[0].document);
}
export async function undoHazard(a:Actor) {
  requireDirector();
  if ([...game.combats].some(c=>c.started)) throw new LabError("Blocked");
  const e=(await ledger()).filter(r=>r.phase!=="undone").at(-1);
  if (e?.purpose!=="hazard" || e.steps[0]?.actor!==a.id) throw stale();
  if (await confirm(say("撤回危害","Undo hazard"),e.summary)) await undo(e.id);
}
type Arrival=(token:LabToken,from:LabPoint & {scene:string},to:LabPoint,valid:()=>boolean)=>void;
export let passageArrival:Arrival|undefined;
export function initHazards() {
  const candidates=initHazardIndex();
  let seen=new WeakMap<LabToken,Set<string>>(),queue=Promise.resolve(),owner:string|undefined;
  passageArrival=(token,from,to,valid)=>{
    const epoch=hazardEpoch(),scene=token.parent,actor=token.actor;
    if (!epoch || !actor) return;
    const live=()=>hazardEpoch()===epoch && valid() && token.actor===actor && !token.hidden && token.actorLink &&
      game.scenes.get(scene.id)===scene && scene.tokens.get(token.id)===token && healthState(actor)!=="dead";
    queue=queue.then(async()=>{
      if (!live()) return;
      const traps=await candidates(scene,epoch,r=>arrivalEntry(r,token,from,to));
      for (const {id,region} of traps) {
        if (!live()) return;
        const a=game.actors.get(id);
        if (!a || a.type!=="hazard") continue;
        const arrival=()=>live() && scene.regions.get(region.id)===region && arrivalEntry(region,token,from,to);
        if (arrival()) try {await trigger(a,token,{region,epoch,arrival});}
        catch (error) {report(error);}
      }
    }).catch(report);
  };
  Hooks.on("moveToken",(token,move,options,user)=>{
    const epoch=hazardEpoch();
    if (epoch===undefined || !move.id ||
        options?.isUndo || options?.rebornPassage || move.method==="undo") return;
    const actor=recipient(token);
    if (!user || !actor || !user.isGM && !actor.testUserPermission(user,"OWNER")) return;
    if (owner!==epoch) {owner=epoch;seen=new WeakMap();queue=Promise.resolve();}
    const segment={id:move.id,origin:{...move.origin},destination:{...move.destination}};
    const key=JSON.stringify(segment);
    const recent=seen.get(token)??new Set<string>();
    if (recent.has(key)) return;
    recent.add(key);
    if (recent.size>64) recent.delete([...recent][0]);
    seen.set(token,recent);
    const live=()=>hazardEpoch()===epoch && recipient(token)===actor &&
      (user.isGM || actor.testUserPermission(user,"OWNER")) && healthState(actor)!=="dead";
    queue=queue.then(async()=>{
      if (!live()) return;
      const traps=await candidates(token.parent,epoch,r=>entered(r,token,segment.origin,segment.destination));
      for (const {id,region} of traps) {
        if (!live()) return;
        const a=game.actors.get(id);
        if (!a || a.type!=="hazard") continue;
        try {await trigger(a,token,{region,epoch});}
        catch (error) {report(error);}
      }
    }).catch(report);
  });
}
