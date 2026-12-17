import { resolveAttack, type AttackFacts } from "../rules/attack";
import { missed } from "../chronicle/record";
import { recording } from "../chronicle/service";
import { loadout, selected, type Scheme } from "../rules/loadout";
import type { Use } from "../rules/pools";
import { bonuses } from "../spells/effects";
import { stacked } from "../spells/engine";
import { applyMagic, damageProfile } from "../spells/profile";
import type { Grant } from "../spells/engine";
import { confirm } from "../spells/display";
import { battleSignal, localDice } from "../lifecycle";
import { attackFacts, breakdown } from "./attack";
import { costFor, signature, start } from "./battle";
import { hitChange } from "./battle-ledger";
import { disabled, events, statuses, tactics, type Event, type Participant } from "./battle-state";
import { attackDefense, trackHit } from "../defense/resolution";
import { say, submit, type Edit, type Line } from "./cards";
import { verdict } from "./outcomes";
import { grapple, veil } from "./relations";
import { rollAttack } from "./rolls";
import { LabError } from "./settlement";
import { rangedAttack, requireLine } from "./space";
import type { ActiveTurn } from "./turn";

interface Strike {scheme?:Scheme;offset:number;extra?:boolean}
interface Rolled extends Strike {p:Participant;facts:AttackFacts;trip?:AttackFacts}
export function routine(source:Participant,id:string,full:boolean,extra:boolean):Strike[] {
  const bag=loadout.parse(source.actor.system.loadout);
  const scheme=bag.profiles.find(s=>s.id===id);
  if (id && !scheme) throw new LabError("Invalid");
  if (!full) return [{scheme,offset:0}];
  const profiles=scheme?.group?bag.profiles.filter(s=>s.group===scheme.group):[scheme];
  const strikes:Strike[]=profiles.flatMap(s=>(s?.routine??Array.from({length:source.actor.system.battle.strikes},(_,i)=>-5*i))
    .map(offset=>({scheme:s,offset})));
  if (extra) strikes.splice(1,0,{scheme,offset:0,extra:true});
  if (!strikes.length || strikes.length>24) throw new LabError("Manual");
  return strikes;
}

function available(u:Use|undefined,prior:Use[]) {
  if (!u) return;
  u.amount=Math.max(0,u.amount-prior.filter(v=>v.stat===u.stat && (v.key===u.key || v.overlapping?.includes(u.key)))
    .reduce((n,v)=>n+v.amount,0));
  return u.amount?u:undefined;
}

// Replay the original dice against a local copy of resource pools, never the documents.
export function volleyRows(rows:Rolled[],edits:Edit[],prior:Use[]=[],prone=new Set<string>(),earlier:Event[]=[]) {
  const balances=new Map<string,{p:Participant;value:number;temp:number}>();
  const uses:Use[]=[],lines:Line[]=[];
  const hits=new Map<string,ReturnType<typeof resolveAttack>[]>();
  const trips=new Set<string>();
  const spentDefense:Pick<Event,"imageHits"|"smites">={};
  const images=earlier.flatMap(e=>e.imageHits??[]),smites=new Set(earlier.flatMap(e=>e.smites??[]));
  for (const [i,row] of rows.entries()) {
    const {p,scheme,offset}=row;
    const f=structuredClone(row.facts);
    if (f.mirror) {
      const key=f.mirror.key;
      f.mirror.count-=images.filter(k=>k===key).length;
      if (!f.mirror.count) delete f.mirror;
    }
    if (f.firstSmite && smites.has(f.firstSmite.key)) delete f.firstSmite;
    const down=prone.has(p.id) || trips.has(p.id) || f.tactics?.targetProne;
    if (down && f.tactics) f.tactics.targetProne=true;
    const hp=balances.get(p.id)??{p,value:p.actor.system.hp.value,temp:p.actor.system.hp.temp};
    f.sheetTemp=hp.temp;
    const spent=prior.concat(uses);
    f.guidance=available(f.guidance,spent);
    if (!f.guidance) f.base-=f.guidanceBonus??0;
    for (const pool of f.temporary??[]) available(pool,spent);
    for (const pool of Object.values(f.components?.barriers??{})) available(pool,spent);
    const edit=edits[i];
    if (edit.morale) f.morale=Math.max(f.morale,edit.morale);
    const result=resolveAttack(f,{die:edit.die??f.die,confirmation:edit.confirm,adjustment:edit.adjustment??0,
      precisionImmune:edit.precisionImmune,criticalImmune:edit.criticalImmune,damage:edit.damage??null});
    if (!result.hit && !edit.skip && edit.damage!==undefined) throw new LabError("InvalidRoll");
    const damage=edit.skip?0:result.override??result.automatic;
    const extra=row.extra?say("（额外一击）"," (extra attack)"):"";
    const label=`${scheme?.name??say("攻击","Attack")}${extra} ${offset>=0?"+":""}${offset} → ${p.token.name} · ${edit.skip?say("无效","Ignored"):verdict({hit:result.hit,critical:result.confirmation?.hit})}`;
    if (!edit.skip) {
      trackHit(spentDefense,result);
      if (result.imageHit) images.push(result.imageHit);
      if (result.smiteHit) smites.add(result.smiteHit);
      uses.push(...result.uses);
      const absorbed=Math.min(hp.temp,result.loss);
      hp.temp-=absorbed;
      hp.value-=result.loss-absorbed;
      balances.set(p.id,hp);
      hits.set(p.id,[...(hits.get(p.id)??[]),result]);
    }
    const detail=[...breakdown(result).children].map(n=>n.textContent).join("\n");
    lines.push({label,target:p.id,damage,detail:`${detail}\nHP → ${hp.value} · ${say("临时","Temp")} ${hp.temp}`,success:!edit.skip && result.hit,
      precisionImmune:edit.precisionImmune??f.components?.precisionImmune,criticalImmune:edit.criticalImmune??f.criticalImmune});
    const line=lines[i];
    if (!line.success || !row.trip || down) continue;
    line.trip=true;
    const trip=structuredClone(row.trip);
    line.tripConceal=!!trip.tactics?.conceal;
    if (edit.tripDie===undefined || edit.omitTrip) continue;
    if (trip.tactics && line.tripConceal) {
      if (!edit.tripChance || edit.tripChance>100) throw new LabError("InvalidRoll");
      trip.tactics.percentile=edit.tripChance;
    }
    trip.die=edit.tripDie;
    trip.morale=Math.max(trip.morale,edit.morale??0);
    trip.guidance=available(trip.guidance,prior.concat(uses));
    if (!trip.guidance) trip.base-=trip.guidanceBonus??0;
    const check=resolveAttack(trip,{die:trip.die,adjustment:0,damage:null});
    uses.push(...check.uses);
    line.detail+=`\n${say("免费摔绊","Free trip")} · d20 ${trip.die} + ${check.total-trip.die} = ${check.total} / CMD ${trip.ac+(check.mods?.defense??0)}`+
      `${line.tripConceal?` · d100 ${edit.tripChance}`:""} · ${check.hit?say("成功","Success"):say("失败","Failure")}`;
    if (check.hit) {
      trips.add(p.id);
      line.effect=say("倒地，直到起身","Prone until cleared");
    }
  }
  const changes=[...balances.values()].flatMap(h=>{
    const nonlethal=hits.get(h.p.id)!.filter(r=>r.minimumNonlethal).length;
    const d=hitChange(h.p,h,nonlethal);
    return d.hp || d.temp || nonlethal?[d]:[];
  });
  const results=Object.fromEntries([...hits].map(([id,group])=>[id,{
    hit:group.some(r=>r.hit),critical:group.some(r=>r.confirmation?.hit),
    damage:group.flatMap(r=>r.mixed && r.override===null?r.mixed.packets:[{type:r.damageType??"physical",amount:r.override??r.automatic}])
  }]));
  if (recording()) for (const [id,group] of hits)
    if (!results[id].hit && group.some(r=>r.die===1)) missed(results[id]);
  return {uses,changes,results,lines,trips,...spentDefense};
}

export async function volley(turn:ActiveTurn,source:Participant,targets:Participant[],id:string,full:boolean) {
  const c=turn.combat;
  if (source.id!==c.combatant?.id || disabled(c,source) || !targets.length ||
      targets.some(t=>t.actor.uuid===source.actor.uuid || t.defeated || !t.token.object?.isVisible)) throw new LabError("Manual");
  const strikes=routine(source,id,full,stacked(bonuses(c,source),"extraAttack")>0);
  if (grapple(c,source.id) && strikes.some(s=>s.scheme?.style==="twoHanded" || s.scheme?.style==="bow")) throw new LabError("Blocked");
  if (targets.length>strikes.length) throw new LabError("Manual");
  const expected=signature(turn);
  const base=start(turn,source,targets,full?"series":"strike");
  const cost=costFor(turn,source,base,full?"full":"standard");
  if (veil(c,source.id)==="invisible") {
    if (!await confirm(say("破隐","Reveal"),game.i18n.localize("Reborn.Battle.breakAttack"))) return;
    base.reveal=true;
  }
  const shots=strikes.map(({scheme,offset,extra},i)=>{
    const p=targets[i%targets.length];
    requireLine(source.token,p.token);
    const actor=scheme && scheme.id!==selected(source.actor)?.id?
      source.actor.clone({[source.actor.system.activePolymorph?.mechanics?"flags.pf1-reborn.formAttack":"system.loadout.active"]:scheme.id},{keepId:true}):source.actor;
    if (selected(actor)?.id!==scheme?.id) throw new LabError("Conflict");
    const from={...source,id:source.id,actor,token:source.token};
    const profile=damageProfile(actor,bonuses(c,from),rangedAttack(source.token,p.token,scheme));
    if (!profile.count) throw new LabError("Manual");
    return {p,from,scheme,offset,profile,extra};
  });
  battleSignal(c,base,"actionDeclared");
  const rolled:Rolled[]=[];
  for (const {from,p,scheme,offset,profile,extra} of shots) {
    const rolls=await rollAttack("normal",from.actor,p.token,profile);
    localDice(rolls[0]);
    const facts=attackFacts({rolls},from.actor,p.actor,"normal","physical",p.token,profile);
    if (!facts.percentile) throw new LabError("InvalidRoll");
    facts.tactics=tactics(c,from,p,facts.percentile);
    facts.base+=offset;
    applyMagic(c,from,p,facts,!!base.reveal && rolled.length>0);
    await attackDefense(c,from,p,facts,rolled.filter(row=>row.p.id===p.id).length);
    let trip:AttackFacts|undefined;
    if (scheme?.trip && !facts.tactics.ranged && !facts.tactics.targetProne) {
      const cmb=from.actor.system.attack.cmb,cmd=p.actor.system.defenses.maneuver;
      if (cmb==null || cmd==null) throw new LabError("Manual");
      trip={mode:"maneuver",base:cmb,ac:cmd,die:1,marked:facts.marked,markedMorale:facts.markedMorale,
        morale:from.actor.system.attack.morale,tactics:tactics(c,from,p,facts.percentile)};
      applyMagic(c,from,p,trip,!!base.reveal);
      await attackDefense(c,from,p,trip);
    }
    rolled.push({p,scheme,offset,facts,extra,trip});
  }
  battleSignal(c,base,"actionRolled");
  const title=`${source.token.name} · ${say(full?"全力攻击":"攻击",full?"Full attack":"Strike")}`;
  await submit(turn,expected,{title,cost,attack:true,size:rolled.length,build:(first,count,edits)=>{
    const log=first?events(c):[];
    const ref=log.find(e=>e.id===base.id)?.card?.id;
    const earlier=ref?log.filter(e=>e.card?.id===ref && e.phase==="done"):[];
    const prior=earlier.flatMap(e=>e.uses??[]);
    const prone=new Set(first?targets.filter(p=>statuses(c,p.id).has("prone")).map(p=>p.id):[]);
    const {lines,trips,...details}=volleyRows(rolled.slice(first,first+count),edits.slice(first,first+count),prior,prone,earlier);
    const event:typeof base={...structuredClone(base),...details,targets:[...new Set(lines.map(r=>r.target))],
      reveal:!first && !!base.reveal,ranged:rolled[first].facts.tactics?.ranged,schemeId:rolled[first].scheme?.id??""};
    if (trips.size) {
      const grants:Grant[]=Array.from(trips,subject=>({subject,caster:source.id,spell:"combat.trip",condition:"prone",
        recipient:targets.find(p=>p.id===subject)!.actor.uuid,rounds:null,bonuses:[]}));
      event.magic={owner:source.actor.uuid,spell:"combat.trip",debit:null,grants};
    }
    return {event,lines};
  }});
}
