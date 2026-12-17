import { afterTemporary, type Use } from "../rules/pools";
import { liveGrants, pool, pools, bonuses } from "../spells/effects";
import { stacked, type Outcome } from "../spells/engine";
import { energyPacket } from "../defense/guards";
import { energyTypes } from "../rules/mitigation";
import { applyHealing, snapshot } from "../depth/rules";
import { abilities } from "../character/keys";
import { healingCap, healthState, syncCon } from "../depth/health";
import type { Result } from "../lifecycle";
import type { Event, Participant } from "./battle-state";
import { combatLabel, events } from "./battle-state";
import { careChange, change } from "./battle-ledger";
import { say, submit, type Edit, type Line, type Proposal } from "./cards";
import { LabError, remaining } from "./settlement";
import { requireLine } from "./space";
import type { ActiveTurn } from "./turn";

export interface TargetRoll {
  p:Participant;detail:string;uses:Use[];
  imageHit?:string;smiteHit?:string;
  healingRoll?:number;
  undead?:boolean;
  cleanse?:boolean;
  replaySave?:(saved?:boolean)=>Outcome;
  manualRefresh?:boolean;
  facts?:string;
}
export function verdict(r:Result) {
  return [r.hit===undefined?"":r.hit?say("命中","Hit"):say("未命中","Miss"),
    r.critical?say("重击","Critical"):"",
    r.resisted===undefined?"":r.resisted?say("SR 阻挡","SR blocked"):say("通过 SR","SR passed"),
    r.saved===undefined?"":r.saved?say("豁免成功","Saved"):say("豁免失败","Failed save")].filter(Boolean).join(" · ");
}

function recalculate(turn:ActiveTurn,event:Event,row:TargetRoll,saved?:boolean) {
  if (!row.replaySave) throw new LabError("Manual");
  const {p}=row,id=p.id,grants=liveGrants(turn.combat,id),list=bonuses(turn.combat,p);
  const out=row.replaySave(saved),uses=row.uses.filter(u=>u.stat==="guidance"),notes=[row.facts];
  if (out.saved===undefined || out.resisted || out.cleanse || out.counter || out.healing ||
      out.damage.some(d=>d.type==="drain")) throw new LabError("Manual");
  const magic=event.magic!;
  magic.grants=magic.grants.filter(g=>g.subject!==id);
  if (out.grant) magic.grants.push({...out.grant,recipient:p.actor.uuid});
  for (const d of out.damage) {
    const energy=energyTypes.find(k=>k===d.type);
    if (!energy) continue;
    const hit=energyPacket(p.actor,energy,d.amount,stacked(list,"resist",{energy}),uses,pool(grants,"absorb",energy));
    d.amount=hit.net;
    notes.push(hit.detail);
  }
  const hp=p.actor.system.hp;
  const loss=afterTemporary(uses,pools(grants,"temp"),hp.temp,out.damage.reduce((sum,d)=>sum+d.amount,0));
  event.changes=event.changes.filter(d=>d.id!==id);
  if (loss) event.changes.push(change(p,remaining({hp:hp.value,temp:hp.temp,target:p.actor.uuid,
    head:null,inherited:false,tempInherited:false},loss)));
  Object.assign(event.results![id],{saved:out.saved,damage:out.damage});
  return {...row,uses,detail:notes.join(" · ")};
}

export function adjustOutcome(turn:ActiveTurn,event:Event,row:TargetRoll,edit:Edit,refresh=false):Line {
  const {p}=row;
  const id=p.id,hp=p.actor.system.hp;
  const result=event.results![id];
  const magic=event.magic!;
  const healing=row.healingRoll!==undefined || !!result.healing;
  if (healing && row.undead!==undefined && !!p.actor.system.magic.undead!==row.undead) throw new LabError("Manual");
  if (healing && edit.damage!==undefined || !healing && edit.healing!==undefined ||
      edit.saved!==undefined && (edit.damage!==undefined || edit.healing!==undefined || edit.noEffect || edit.skip))
    throw new LabError("Invalid");
  if (refresh && row.manualRefresh) throw new LabError("Manual");
  if (refresh) requireLine(turn.token,p.token);
  if (edit.saved!==undefined || refresh && !healing) row=recalculate(turn,event,row,edit.saved);
  const detail=row.detail;
  const omit=edit.noEffect || edit.skip;
  if (omit) {
    magic.grants=magic.grants.filter(g=>g.subject!==id);
    event.cancel=event.cancel?.filter(k=>!k.endsWith(`:${id}`));
    if (event.removed?.length) {
      const own=new Set(events(turn.combat).filter(e=>e.effect?.subject===id).map(e=>e.id));
      event.removed=event.removed.filter(k=>!own.has(k));
    }
  }
  const grant=magic.grants.find(g=>g.subject===id);
  const effect=grant?[grant.body && `${say("体型","Size")} ${grant.body>0?"+1":"−1"}`,grant.condition && game.i18n.localize(`Reborn.Battle.${grant.condition}`),
    ...grant.bonuses.map(b=>`${b.stat} ${b.value}`),`${grant.rounds??"∞"} ${say("轮","rounds")}`].filter(Boolean).join(" "):"";
  const status=verdict(result)||say("生效","Resolved");
  const success=result.saved??(result.resisted?false:result.hit);
  if (edit.skip) {
    if (row.smiteHit) event.smites=event.smites?.filter(key=>key!==row.smiteHit);
    if (event.imageHits) {
      const image=row.imageHit;
      if (image) event.imageHits=event.imageHits.filter(key=>key!==image);
    }
    event.changes=event.changes.filter(d=>d.id!==id);
    event.results![id]={};
    return {target:id,label:`${combatLabel(turn.combat,p)} · ${say("改判无效","Ignored")}`,damage:0,detail};
  }
  const uses=row.uses.filter(u=>edit.damage===undefined || u.stat==="guidance");
  if (edit.healing!==undefined || refresh && healing) {
    const amount=edit.healing??row.healingRoll;
    if (amount===undefined || !Number.isSafeInteger(amount) || amount<0 || healthState(p.actor)==="dead") throw new LabError("Invalid");
    const old=event.changes.find(d=>d.id===id),before=snapshot(p.actor),next=structuredClone(before);
    if (row.cleanse) {
      for (const key of abilities) next.abilityDamage[key]=0;
      next.survival.afflictions=[];
    }
    const cap=syncCon(p.actor,before,next)??healingCap(p.actor);
    applyHealing(next,amount,cap);
    const delta=careChange(p,next);
    if (row.cleanse && old?.timers) delta.timers=old.timers;
    event.changes=event.changes.filter(d=>d.id!==id);
    if (amount || old?.care) event.changes.push(delta);
    result.healing=next.hp-before.hp;
  }
  if (edit.damage!==undefined) {
    event.changes=event.changes.filter(d=>d.id!==id);
    const loss=afterTemporary(uses,pools(liveGrants(turn.combat,id),"temp"),hp.temp,edit.damage);
    const next=remaining({hp:hp.value,temp:hp.temp,target:p.actor.uuid,head:null,inherited:false,tempInherited:false},loss);
    if (loss) event.changes.push(change(p,next));
    result.damage=[{type:"GM",amount:edit.damage}];
    result.healing=0;
  }
  event.uses!.push(...uses);
  const d=event.changes.find(d=>d.id===id);
  const damage=result.damage?.reduce((n,v)=>n+v.amount,0)??0;
  return {target:id,label:`${combatLabel(turn.combat,p)} · ${status}${edit.damage!==undefined || edit.healing!==undefined || edit.saved!==undefined || omit?" · GM":""}`,damage,success,effect,
    ...(healing && {healing:result.healing??0}),...(row.replaySave && {saved:result.saved,canChangeSave:true}),
    ...(edit.reason && {reason:edit.reason}),
    detail:`${detail}${healing?` · +${result.healing??0} HP`:""}\nHP ${hp.value} → ${hp.value+(d?.hp??0)} · ${say("临时","Temp")} ${hp.temp} → ${hp.temp+(d?.temp??0)}`};
}

export function submitEffects(turn:ActiveTurn,expected:Parameters<typeof submit>[1],title:string,base:Event,cost:Proposal["cost"],rows:TargetRoll[],
                              requireApproval=false) {
  const plan=(live:ActiveTurn,refresh=false):Proposal=>({title,cost,requireApproval,size:rows.length,
    refresh:rows.every(r=>!r.manualRefresh && (r.replaySave || r.healingRoll!==undefined))?
      next=>plan(next,true):undefined,build:(_first,_count,edits)=>{
    const event=structuredClone(base);
    event.uses=[];
    const lines=rows.map((r,i)=>adjustOutcome(live,event,r,edits[i],refresh));
    return {event,lines};
  }});
  return submit(turn,expected,plan(turn));
}
