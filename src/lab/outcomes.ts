import { afterTemporary, type Use } from "../rules/pools";
import { liveGrants, pools } from "../spells/effects";
import type { Result } from "../lifecycle";
import type { Event, Participant } from "./battle-state";
import { events } from "./battle-state";
import { change } from "./battle-ledger";
import { say, submit, type Edit, type Line, type Proposal } from "./cards";
import { remaining } from "./settlement";
import type { ActiveTurn } from "./turn";

export interface TargetRoll {
  p:Participant;detail:string;uses:Use[];
  imageHit?:string;smiteHit?:string;
}
export function verdict(r:Result) {
  return [r.hit===undefined?"":r.hit?say("命中","Hit"):say("未命中","Miss"),
    r.critical?say("重击","Critical"):"",
    r.resisted===undefined?"":r.resisted?say("SR 阻挡","SR blocked"):say("通过 SR","SR passed"),
    r.saved===undefined?"":r.saved?say("豁免成功","Saved"):say("豁免失败","Failed save")].filter(Boolean).join(" · ");
}

export function adjustOutcome(turn:ActiveTurn,event:Event,row:TargetRoll,edit:Edit):Line {
  const {p,detail}=row;
  const id=p.id,hp=p.actor.system.hp;
  const result=event.results![id];
  const magic=event.magic!;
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
    return {target:id,label:`${p.token.name} · ${say("改判无效","Ignored")}`,damage:0,detail};
  }
  const uses=row.uses.filter(u=>edit.damage===undefined || u.stat==="guidance");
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
  return {target:id,label:`${p.token.name} · ${status}${edit.damage!==undefined || omit?" · GM":""}`,damage,success,effect,
    detail:`${detail}\nHP ${hp.value} → ${hp.value+(d?.hp??0)} · ${say("临时","Temp")} ${hp.temp} → ${hp.temp+(d?.temp??0)}`};
}

export function submitEffects(turn:ActiveTurn,expected:string,title:string,base:Event,cost:Proposal["cost"],rows:TargetRoll[],
                              requireApproval=false) {
  return submit(turn,expected,{title,cost,requireApproval,size:rows.length,build:(_first,_count,edits)=>{
    const event=structuredClone(base);
    event.uses=[];
    const lines=rows.map((r,i)=>adjustOutcome(turn,event,r,edits[i]));
    return {event,lines};
  }});
}
