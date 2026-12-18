import { resolveAttack, type AttackFacts } from "../rules/attack";
import { missed } from "../chronicle/record";
import { recording } from "../chronicle/service";
import { defaultLoadout, loadout, selected, type Scheme } from "../rules/loadout";
import type { Use } from "../rules/pools";
import { bonuses } from "../spells/effects";
import { stacked } from "../spells/engine";
import { applyMagic, damageProfile } from "../spells/profile";
import type { Grant } from "../spells/engine";
import { confirm } from "../spells/display";
import { battleSignal, localDice } from "../lifecycle";
import { attackFacts, breakdown } from "./attack";
import { costFor, start } from "./battle";
import { hitChange } from "./battle-ledger";
import { combatLabel, disabled, events, member, statuses, tactics, type Combat, type Event, type Participant } from "./battle-state";
import { attackDefense, trackHit } from "../defense/resolution";
import { obscurity, smiteDefense, targetBonuses } from "../defense/state";
import { healthState, profile as healthProfile } from "../depth/health";
import { changeHP, snapshot as vitals } from "../depth/rules";
import { auditDeclaration, cardStamp, say, submit, type Declaration, type Edit, type Line, type Proposal } from "./cards";
import { verdict } from "./outcomes";
import { grapple, veil } from "./relations";
import { rollAttack } from "./rolls";
import { LabError } from "./settlement";
import { rangedAttack, requireLine } from "./space";
import type { ActiveTurn } from "./turn";
import { requireAmmo } from "./ammunition";

interface Strike {scheme?:Scheme;offset:number;extra?:boolean}
interface Rolled extends Strike {p:Participant;facts:AttackFacts;trip?:AttackFacts;rolls?:string;targetLabel?:string}
interface SpecialAttack {event:Event;draft:Declaration;verify:(turn:ActiveTurn)=>void}
export function routine(source:Participant,id:string,full:boolean,extra:boolean):Strike[] {
  const bag=loadout.parse(source.actor.system.loadout??defaultLoadout);
  const scheme=bag.profiles.find(s=>s.id===id);
  if (id && !scheme) throw new LabError("Invalid");
  if (!full) return [{scheme,offset:0}];
  const profiles=scheme?.group?bag.profiles.filter(s=>s.group===scheme.group):[scheme];
  const strikes:Strike[]=profiles.flatMap(s=>(s?.routine??(s?.style==="natural" || s?.style==="secondary"?[0]:
    Array.from({length:source.actor.system.battle.strikes},(_,i)=>-5*i)))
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

function originalDice(f:AttackFacts) {
  const pool=f.pool;
  return [`d20 ${f.die}`,pool && `Confirm d20 ${pool.confirmation}`,f.percentile && `d100 ${f.percentile}`,
    ...(pool?.groups.map(group=>`[${group.join(", ")}]`)??[]),pool?.extra.length && `Extra [${pool.extra.join(", ")}]`,
    ...(pool?.components?.map(group=>`[${group.join(", ")}]`)??[]),f.bane && `Bane [${f.bane.join(", ")}]`,
    ...(Object.entries(f.mirror?.rolls??{}).map(([n,die])=>`Image d${Number(n)+1} ${die}`))].filter(Boolean).join(" · ");
}

const grounded=(state:ReturnType<typeof healthState>)=>["unconscious","dead","dying","stable"].includes(state);

function falls(p:Participant,hp:number,nonlethal:number) {
  const a=p.actor;
  if (!a.system.survival) return hp<0;
  const next=vitals(a);
  changeHP(next,hp-next.hp);
  next.nonlethal+=nonlethal;
  return grounded(healthProfile(a,next).status);
}

// Replay the original dice against a local copy of resource pools, never the documents.
export function volleyRows(rows:Rolled[],edits:Edit[],prior:Use[]=[],prone=new Set<string>(),earlier:Event[]=[]) {
  const balances=new Map<string,{p:Participant;value:number;temp:number;nonlethal:number;fallen:boolean}>();
  const uses:Use[]=[],lines:Line[]=[];
  const hits=new Map<string,ReturnType<typeof resolveAttack>[]>();
  const trips=new Set<string>();
  const spentDefense:Pick<Event,"imageHits"|"smites">={};
  const images=earlier.flatMap(e=>e.imageHits??[]),smites=new Set(earlier.flatMap(e=>e.smites??[]));
  let stopped=false;
  for (const [i,row] of rows.entries()) {
    const {p,scheme,offset}=row;
    const extra=row.extra?say("（额外一击）"," (extra attack)"):"";
    const title=`${scheme?.name??say("攻击","Attack")}${extra} ${offset>=0?"+":""}${offset} → ${row.targetLabel??p.token.name}`;
    const rolls=row.rolls??originalDice(row.facts);
    const hp=balances.get(p.id)??{p,value:p.actor.system.hp.value,temp:p.actor.system.hp.temp,nonlethal:0,
      fallen:p.defeated || grounded(healthState(p.actor))};
    if (stopped || hp.fallen) {
      stopped=true;
      lines.push({label:title,target:p.id,damage:0,rolls,manual:true,
        detail:say("剩余击需手裁，保留原骰。","Remaining strikes require manual adjudication. Keep the original dice.")});
      continue;
    }
    const f=structuredClone(row.facts);
    if (f.mirror) {
      const key=f.mirror.key;
      f.mirror.count-=images.filter(k=>k===key).length;
      if (f.mirror.count<=0) delete f.mirror;
    }
    if (f.firstSmite && smites.has(f.firstSmite.key)) delete f.firstSmite;
    const down=prone.has(p.id) || trips.has(p.id) || f.tactics?.targetProne;
    if (down && f.tactics) f.tactics.targetProne=true;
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
    const label=`${title} · ${edit.skip?say("无效","Ignored"):verdict({hit:result.hit,critical:result.confirmation?.hit})}`;
    if (!edit.skip) {
      trackHit(spentDefense,result);
      if (result.imageHit) images.push(result.imageHit);
      if (result.smiteHit) smites.add(result.smiteHit);
      uses.push(...result.uses);
      const absorbed=Math.min(hp.temp,result.loss);
      hp.temp-=absorbed;
      hp.value-=result.loss-absorbed;
      if (result.minimumNonlethal) hp.nonlethal++;
      if (result.loss>absorbed || result.minimumNonlethal) hp.fallen=falls(p,hp.value,hp.nonlethal);
      if (hp.fallen) stopped=true;
      balances.set(p.id,hp);
      hits.set(p.id,[...(hits.get(p.id)??[]),result]);
    }
    const detail=[...breakdown(result).children].map(n=>n.textContent).join("\n");
    lines.push({label,target:p.id,damage,rolls,detail:`${detail}\nHP → ${hp.value} · ${say("临时","Temp")} ${hp.temp}`,success:!edit.skip && result.hit,
      precisionImmune:edit.precisionImmune??f.components?.precisionImmune,criticalImmune:edit.criticalImmune??f.criticalImmune});
    const line=lines[i];
    if (!line.success || !row.trip || down || hp.fallen) continue;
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
    const d=hitChange(h.p,h,h.nonlethal);
    return d.hp || d.temp || h.nonlethal?[d]:[];
  });
  const results=Object.fromEntries([...hits].map(([id,group])=>[id,{
    hit:group.some(r=>r.hit),critical:group.some(r=>r.confirmation?.hit),
    damage:group.flatMap(r=>r.mixed && r.override===null?r.mixed.packets:[{type:r.damageType??"physical",amount:r.override??r.automatic}])
  }]));
  if (recording()) for (const [id,group] of hits)
    if (!results[id].hit && group.some(r=>r.die===1)) missed(results[id]);
  return {uses,changes,results,lines,trips,...spentDefense};
}

export function requireVolleyAmmo(c:Combat,source:Participant,id:string,full:boolean,request?:string) {
  if (!source.actor.system.loadout?.profiles.some(s=>s.id===id && s.group===`weapon_${id}`)) return;
  const count=full?routine(source,id,true,stacked(bonuses(c,source),"extraAttack")>0).length:1;
  requireAmmo(source.actor,id,count,request);
}

function strikeOrder(c:Combat,source:Participant,targets:Participant[],id:string,full:boolean,special?:SpecialAttack) {
  if (special?.event.kind!=="aoo" && source.id!==c.combatant?.id || disabled(c,source) || !targets.length ||
      targets.some(t=>t.actor.uuid===source.actor.uuid)) throw new LabError("Manual");
  const strikes=routine(source,id,full,stacked(bonuses(c,source),"extraAttack")>0);
  if (grapple(c,source.id) && strikes.some(s=>s.scheme?.style==="twoHanded" || s.scheme?.style==="bow")) throw new LabError("Blocked");
  if (targets.length>strikes.length) throw new LabError("Manual");
  return strikes;
}

function shot(c:Combat,source:Participant,p:Participant,{scheme,offset,extra}:Strike,intent:ActiveTurn["intent"],special?:SpecialAttack) {
  if (p.defeated || !intent && !p.token.object?.isVisible) throw new LabError("Manual");
  requireLine(source.token,p.token);
  const actor=scheme && scheme.id!==selected(source.actor)?.id?
    source.actor.clone({[source.actor.system.activePolymorph?.mechanics?"flags.pf1-reborn.formAttack":"system.loadout.active"]:scheme.id},{keepId:true}):source.actor;
  if (selected(actor)?.id!==scheme?.id) throw new LabError("Conflict");
  const from={...source,id:source.id,actor,token:source.token};
  const ranged=rangedAttack(source.token,p.token,scheme);
  if (special && ranged) throw new LabError("Manual");
  const profile=damageProfile(actor,bonuses(c,from),ranged);
  if (!profile.count && !special) throw new LabError("Manual");
  return {p,from,scheme,offset,profile,extra};
}

type Shot=ReturnType<typeof shot>;
type Rolls=Awaited<ReturnType<typeof rollAttack>>;
function shotFacts(c:Combat,{p,from,offset,profile}:Shot,rolls:Rolls,revealed:boolean,charge=false) {
  const facts=attackFacts({rolls},from.actor,p.actor,"normal","physical",p.token,profile);
  if (!facts.percentile) throw new LabError("InvalidRoll");
  facts.tactics=tactics(c,from,p,facts.percentile,0,charge);
  facts.base+=offset;
  applyMagic(c,from,p,facts,revealed);
  return facts;
}

function tripFacts(c:Combat,{p,from,scheme}:Shot,facts:AttackFacts,revealed:boolean) {
  if (!scheme?.trip || !facts.tactics || facts.tactics.ranged || facts.tactics.targetProne) return;
  const cmb=from.actor.system.attack.cmb,cmd=p.actor.system.defenses.maneuver;
  if (cmb==null || cmd==null) throw new LabError("Manual");
  const trip:AttackFacts={mode:"maneuver",base:cmb,ac:cmd,die:1,marked:facts.marked,markedMorale:facts.markedMorale,
    morale:from.actor.system.attack.morale,tactics:tactics(c,from,p,facts.tactics.percentile)};
  applyMagic(c,from,p,trip,revealed);
  return trip;
}

// Recompute the same defense pipeline without calling its die supplier.
function replayDefense(c:Combat,{from,p}:Shot,f:AttackFacts,original:AttackFacts|undefined,prior:number) {
  const {conceal,mirror}=obscurity(c,from,p,statuses(c,from.id).has("blind"));
  if (f.tactics) f.tactics.conceal=conceal;
  const ac=smiteDefense(c,from,p,f.mode);
  if (ac) {
    f.ac+=ac;
    (f.notes??=[]).push(`${say("制裁偏斜","Smite deflection")} · ${f.mode==="maneuver"?"CMD":"AC"} +${ac}`);
  }
  if (f.mode==="maneuver") return;
  const bonus=targetBonuses(c,from,p);
  if (bonus.notes.length) {
    f.base+=bonus.attack;
    (f.notes??=[]).push(...bonus.notes);
    if (f.pool) f.pool.profile.flat+=bonus.damage;
    if (bonus.smite) {
      if (f.components) f.components.ignoreDR=true;
      if (f.guard?.type==="physical") f.guard.amount=0;
      if (bonus.first) f.firstSmite={key:bonus.smite,amount:bonus.first};
    }
    if (bonus.bane) {
      if (!original?.bane) throw new LabError("Manual");
      if (f.components) f.components.enhancement+=2;
      f.bane=original.bane;
    }
  }
  if (mirror) {
    const saved=original?.mirror;
    if (saved?.key!==mirror.key) throw new LabError("Manual");
    for (let n=mirror.count;n>=Math.max(1,mirror.count-prior);n--)
      if (!saved.rolls[n]) throw new LabError("Manual");
    f.mirror={...mirror,rolls:saved.rolls};
  }
}

export async function volley(turn:ActiveTurn,source:Participant,targets:Participant[],id:string,full:boolean,requireApproval=false,
                             revealConfirmed=false,special?:SpecialAttack) {
  const c=turn.combat;
  special?.verify(turn);
  if (!full) requireAmmo(source.actor,id,1,turn.intent?.id);
  const strikes=strikeOrder(c,source,targets,id,full,special);
  if (full) requireAmmo(source.actor,id,strikes.length,turn.intent?.id);
  const base=special?.event??start(turn,source,targets,full?"series":"strike");
  const title=`${combatLabel(c,source)} · ${special?game.i18n.localize(`Reborn.Battle.${base.kind}`):
    say(full?"全力攻击":"攻击",full?"Full attack":"Strike")}`;
  const targetIds=targets.map(p=>p.id);
  const expected=cardStamp(turn,source.id,targetIds,base.request);
  const cost=special?undefined:costFor(turn,source,base,full?"full":"standard");
  if (veil(c,source.id)==="invisible") {
    if (turn.intent && !revealConfirmed) throw new LabError("StaleTurn");
    if (!revealConfirmed && !await confirm(say("破隐","Reveal"),game.i18n.localize("Reborn.Battle.breakAttack"))) return;
    base.reveal=true;
  }
  turn.intent?.verify();
  const shots=strikes.map((strike,i)=>shot(c,source,targets[i%targets.length],strike,turn.intent,special));
  battleSignal(c,base,"actionDeclared");
  const original:(Rolled & {dice:Rolls})[]=[];
  for (const current of shots) {
    const {from,p,scheme,offset,profile,extra}=current;
    const rolls=await rollAttack("normal",from.actor,p.token,profile,!turn.intent);
    localDice(rolls[0]);
    const targetLabel=combatLabel(c,p);
    if (special) await auditDeclaration(turn,special.draft,{target:p.id,label:`${title} → ${targetLabel}`,damage:0,
      detail:say("原骰；核对后手裁。","Original dice; verify before adjudicating manually."),
      rolls:rolls.map(r=>`${r.formula}: ${r.dice.flatMap(d=>d.values).join(", ")}`).join(" · ")});
    const facts=shotFacts(c,current,rolls,!!base.reveal && original.length>0,base.kind==="rush");
    await attackDefense(c,from,p,facts,original.filter(row=>row.p.id===p.id).length);
    const trip=tripFacts(c,current,facts,!!base.reveal);
    if (trip) await attackDefense(c,from,p,trip);
    original.push({p,scheme,offset,facts,extra,trip,dice:rolls,rolls:originalDice(facts),targetLabel});
  }
  battleSignal(c,base,"actionRolled");
  function written() {
    const log=events(c);
    const ref=log.find(e=>e.id===base.id)?.card?.id;
    return ref?log.filter(e=>e.card?.id===ref && e.phase==="done"):[];
  }
  const plan=(rolled:Rolled[],rebasedAt=0):Proposal=>({title,cost,attack:true,size:rolled.length,requireApproval,request:base.request,
    manualDamage:!!special && !shots[0].profile.count,verify:special?.verify,
    refresh:live=>{
      if (live.combat!==c) throw new LabError("StaleTurn");
      special?.verify(live);
      const current=member(c,source.id),fresh=targetIds.map(id=>member(c,id));
      const order=strikeOrder(c,current,fresh,id,full,special);
      if (order.length!==strikes.length || order.some((s,i)=>s.scheme?.id!==strikes[i].scheme?.id ||
          s.offset!==strikes[i].offset || s.extra!==strikes[i].extra)) throw new LabError("Manual");
      const next=written().reduce((n,e)=>n+e.card!.count,0);
      return plan(original.map((saved,i)=>{
        if (i<next) return saved;
        const p=fresh[i%fresh.length];
        if (p.token!==saved.p.token || p.actor!==saved.p.actor) throw new LabError("StaleTurn");
        const s=shot(c,current,p,order[i],live.intent,special);
        const revealed=!!base.reveal && i>0;
        const facts=shotFacts(c,s,saved.dice,revealed,base.kind==="rush");
        const prior=original.slice(next,i).filter(row=>row.p.id===p.id).length;
        replayDefense(c,s,facts,saved.facts,prior);
        const trip=tripFacts(c,s,facts,!!base.reveal);
        if (trip) replayDefense(c,s,trip,saved.trip,0);
        return {...saved,p,scheme:s.scheme,facts,trip,targetLabel:combatLabel(c,p)};
      }),next);
    },
    build:(first,count,edits)=>{
    const earlier=first?written().filter(e=>e.card!.first>=rebasedAt):[];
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
  await submit(turn,expected,plan(original),special?.draft);
}
