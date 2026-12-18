import { z } from "zod";
import { abilities } from "../character/keys";
import type { Ability, Scores } from "../character/rules";
import { LabError } from "../lab/settlement";
import { visibleTimers } from "../time/effects";
import type { Affliction, AfflictionStatus, Regeneration, Treatment } from "./contract";

export const day=86400;
export const zeros:Scores={str:0,dex:0,con:0,int:0,wis:0,cha:0};
const small=z.int().min(0).max(999);
const positive=z.int().min(1).max(999);
const dc=z.int().min(1).max(99);
const safeText=(limit:number)=>z.string().trim().max(limit).regex(/^[^<>\p{C}]*$/u);
const deadline=z.int().min(1).max(1e12);
const regenerationMode=z.enum(["unknown","applies","absent"]);
export const affliction=z.strictObject({
  kind:z.enum(["poison","disease"]),name:safeText(60).refine(s=>s.length>0),
  onset:small,unit:z.enum(["round","minute","day"]),interval:positive,
  save:z.enum(["fort","ref","will"]),dc,cures:positive,target:z.enum(["hp",...abilities]),amount:positive,
  maxSaves:positive.optional(),expiresAt:deadline.optional()
});
const id=z.string().regex(/^[a-zA-Z0-9]{16}$/);
const afflictionRow=affliction.extend({id,next:z.int(),successes:small,combat:z.string(),
  attempts:small.optional(),pausedAt:z.int().optional()
}).refine(row=>(row.attempts??0)<=(row.maxSaves??0));
const survival=z.strictObject({
  dead:z.literal(true).optional(),
  stable:z.boolean(),bleed:small,diehard:z.boolean(),lastCheck:z.string(),lastBleed:z.string(),
  saves:z.array(z.strictObject({at:z.int(),dc})).max(999),restored:z.int().nullable(),
  afflictions:z.array(afflictionRow).max(32),languages:safeText(120),senses:safeText(120),
  ward:z.strictObject({end:z.int(),combat:z.string(),round:z.int(),event:z.string().optional()}).nullable()
});
export const initialSurvival:z.infer<typeof survival>={stable:false,bleed:0,diehard:false,lastCheck:"",lastBleed:"",
  saves:[],restored:null,afflictions:[],languages:"",senses:"",ward:null};
const score=z.record(z.enum(abilities),small);
const levels=z.strictObject({temp:small,permanent:small});
const vitals=z.strictObject({abilityDamage:score,abilityDrain:score,negativeLevels:levels,nonlethal:z.int().min(0).max(1000000),
  survival,hp:z.int()});
export type Vitals=z.infer<typeof vitals>;
export type Injuries=Pick<Vitals,"abilityDamage"|"abilityDrain"|"negativeLevels">;
export type Clock={now:number;combat:string;round:number;turn:string};
type Actor=foundry.documents.Actor;
export const treatment=z.discriminatedUnion("kind",[
  z.strictObject({kind:z.literal("adjust"),target:z.enum(["hp","nonlethal","bleed","temp","permanent",...abilities]),
    amount:z.int().min(-999).max(999).refine(n=>n!==0),drain:z.boolean(),dc}),
  z.strictObject({kind:z.literal("nonlethal"),amount:positive,regeneration:regenerationMode}),
  z.strictObject({kind:z.literal("afflict"),entry:affliction}),
  z.strictObject({kind:z.enum(["save","remove","pause","resume"]),id}),
  z.strictObject({kind:z.enum(["stabilize","bleed","negativeSave","restorePermanent","revive"])}),
  z.strictObject({kind:z.enum(["lesser","restore"]),ability:z.enum(abilities)}),
  z.strictObject({kind:z.literal("profile"),languages:safeText(120),senses:safeText(120),diehard:z.boolean()})
]);
export function snapshot(a:Actor):Vitals {
  const s=a.system;
  return vitals.parse({hp:s.hp.value,abilityDamage:{...zeros,...s.abilityDamage},abilityDrain:{...zeros,...s.abilityDrain},
    negativeLevels:s.negativeLevels??{temp:0,permanent:0},nonlethal:s.nonlethal??0,survival:s.survival??initialSurvival});
}
export function vitalPatch(v:Vitals):Record<string,unknown> {
  const {hp,survival,...fields}=vitals.parse(v);
  return {"system.hp.value":hp,"system.==survival":survival,
    ...Object.fromEntries(Object.entries(fields).map(([key,value])=>[`system.${key}`,value]))};
}
export function warded(a:Actor) {
  const w=a.system.survival?.ward;
  if (visibleTimers(a).some(t=>t.kind==="spell" && t.key==="death-ward")) return true;
  if (!w || typeof game==="undefined" || !game.combat?.active || !game.combat.started || game.combat.id!==w.combat || game.combat.round>=w.round) return false;
  if (!w.event) return true; // Legacy wards predate the event link.
  const c=game.combat,log=c.getFlag("pf1-reborn","events");
  const target=c.turns.find(p=>p.actor===a);
  if (!target || !Array.isArray(log) || !log.some(e=>e.id===w.event && e.phase==="done")) return false;
  return !log.some(e=>e.phase==="done" && e.cancel?.includes(`${w.event}:${target.id}`));
}
export const levelCount=(s:Partial<Injuries>)=>(s.negativeLevels?.temp??0)+(s.negativeLevels?.permanent??0);
export const levelPenalty=(a:Actor)=>levelCount(a.system) && !warded(a)?levelCount(a.system):0;
export const damagePenalty=(s:Partial<Injuries>,k:Ability)=>Math.floor((s.abilityDamage?.[k]??0)/2);
export function state(v:Vitals,con:number|null,hd:number,diehard:boolean,base:Partial<Scores>={}) {
  if (v.survival.dead || con!==null && (con<=v.abilityDamage.con || v.hp<=-con) || hd>0 && levelCount(v)>=hd) return "dead";
  const helpless=abilities.some(k=>k!=="con" && base[k]!=null && v.abilityDamage[k]+v.abilityDrain[k]>=base[k]);
  if (v.hp<0) return diehard && v.nonlethal>0?"unconscious":diehard && !helpless?"diehard":v.survival.stable?"stable":"dying";
  if (helpless) return "unconscious";
  if (v.nonlethal>v.hp) return "unconscious";
  return v.hp===0 || v.nonlethal===v.hp?"disabled":"well";
}
export function changeHP(v:Vitals,amount:number) {
  v.hp+=amount;
  if (amount>0) {
    v.nonlethal=Math.max(0,v.nonlethal-amount);
    v.survival.bleed=0;
  }
  if (amount) v.survival.stable=v.hp<0 && amount>0;
}
// Only this hit can overflow. An older count above the cap is not converted retroactively.
export function resolveNonlethalDamage(current:number,incoming:number,maximum:number,regeneration:Regeneration) {
  if (![current,incoming,maximum].every(Number.isSafeInteger) || current<0 || incoming<0 || maximum<1 ||
      !regenerationMode.safeParse(regeneration).success) throw new LabError("InvalidNumber");
  const overflow=Math.max(0,incoming-Math.max(0,maximum-current));
  if (overflow && regeneration==="unknown") throw new LabError("Manual");
  const lethal=regeneration==="applies"?0:overflow;
  const nonlethal=current+(incoming-lethal);
  if (!Number.isSafeInteger(nonlethal)) throw new LabError("InvalidNumber");
  return {nonlethal,lethal};
}
export function applyHealing(v:Vitals,amount:number,max:number) {
  if (amount<=0) return;
  const before=v.hp;
  changeHP(v,amount);
  v.hp=Math.max(before,Math.min(max,v.hp));
}
export function recover(v:Vitals,hp:number,hd:number,care=false) {
  const nonlethal=v.nonlethal;
  if (hp>v.hp) changeHP(v,hp-v.hp);
  for (const key of abilities) v.abilityDamage[key]=Math.max(0,v.abilityDamage[key]-(care?2:1));
  v.nonlethal=Math.max(0,nonlethal-8*hd);
}
function afflictionTime(row:Pick<Affliction,"unit"|"combat">,t:Clock) {
  return row.unit==="round"?t.combat && t.combat===row.combat?t.round:undefined:t.now;
}
export function afflictionStatus(row:Affliction,t:Clock):AfflictionStatus {
  const at=afflictionTime(row,t);
  if (row.maxSaves!==undefined && (row.attempts??0)>=row.maxSaves ||
      at!==undefined && row.expiresAt!==undefined && at>=row.expiresAt) return "expired";
  if (row.pausedAt!==undefined) return "paused";
  if (at===undefined) return "combat";
  return at>=row.next?"due":"waiting";
}
export const due=(row:Affliction,t:Clock)=>afflictionStatus(row,t)==="due";
const factor=(unit:Affliction["unit"])=>unit==="day"?day:unit==="minute"?60:1;
export function restore(v:Vitals,kind:"restore"|"restorePermanent"|"lesser",ability:Ability,amount:number,now:number) {
  const s=v.survival,n=v.negativeLevels;
  if (kind==="lesser") v.abilityDamage[ability]=Math.max(0,v.abilityDamage[ability]-amount);
  else if (kind==="restorePermanent") {
    if (!n.permanent || s.restored!==null && now-s.restored<7*day) throw new LabError("Blocked");
    n.permanent--;s.restored=now;v.hp+=5;
  } else {
    v.abilityDamage={...zeros};v.abilityDrain[ability]=0;
    v.hp+=5*n.temp;n.temp=0;s.saves=[];
  }
  if (v.hp>=0) s.stable=false;
}
export function requiresLife(action:Treatment) {
  return action.kind==="adjust"?action.target==="hp" && action.amount>0:
    action.kind!=="profile" && action.kind!=="remove" && action.kind!=="revive" && action.kind!=="pause";
}
export function applyTreatment(before:Vitals,input:Treatment,t:Clock,options:{
  max:number;ward:boolean;canBleed:boolean;canStabilize:boolean;passed?:boolean;amount?:number;
  con?:number|null;diehard?:boolean;dead?:boolean;temporaryHP?:number
}) {
  const action=treatment.parse(input),v=structuredClone(before),s=v.survival,n=v.negativeLevels;
  const reject=()=>new LabError("Blocked");
  if (options.dead && requiresLife(action)) throw reject();
  switch(action.kind) {
    case "revive":
      if (!options.dead) throw reject();
      delete s.dead;
      v.hp=Math.max(1,v.hp);
      s.stable=false;
      break;
    case "profile": Object.assign(s,{languages:action.languages,senses:action.senses,diehard:action.diehard});break;
    case "nonlethal": {
      const {nonlethal,lethal}=resolveNonlethalDamage(v.nonlethal,action.amount,options.max,action.regeneration);
      // Survival care receipts snapshot real HP, not the temporary HP pool.
      if (lethal && (options.temporaryHP??0)>0) throw new LabError("Manual");
      v.nonlethal=nonlethal;
      changeHP(v,-lethal);
      break;
    }
    case "adjust": {
      const {target,amount}=action;
      if (target==="hp") {
        if (amount>0) applyHealing(v,amount,options.max);
        else changeHP(v,amount);
      }
      else if (target==="nonlethal") v.nonlethal=Math.max(0,v.nonlethal+amount);
      else if (target==="bleed") s.bleed=Math.max(0,s.bleed+amount);
      else if (target==="temp" || target==="permanent") {
        if (amount>0 && options.ward || n[target]+amount<0) throw reject();
        n[target]+=amount;
        if (target==="temp") {
          if (amount>0) for(let i=0;i<amount;i++) s.saves.push({at:t.now+day,dc:action.dc});
          else s.saves.splice(0,-amount);
          s.saves.sort((a,b)=>a.at-b.at);
        }
        v.hp-=5*amount;
        if (amount>0 || v.hp>=0) s.stable=false;
      } else {
        const pool=action.drain?v.abilityDrain:v.abilityDamage;
        pool[target]=Math.max(0,pool[target]+amount);
      }
      break;
    }
    case "bleed":
      if (!options.canBleed || !t.turn || !s.bleed || s.lastBleed===t.turn) throw reject();
      s.lastBleed=t.turn;changeHP(v,-s.bleed);
      if (before.hp<0 && !before.survival.stable && options.con!=null && v.hp> -options.con && !options.diehard && s.lastCheck!==t.turn) {
        s.lastCheck=t.turn;
        changeHP(v,-1);
      }
      break;
    case "stabilize":
      if (!options.canStabilize || !t.turn || s.lastCheck===t.turn || options.passed===undefined) throw reject();
      s.lastCheck=t.turn;
      if (options.passed) s.stable=true;
      else changeHP(v,-1);
      break;
    case "negativeSave":
      if (!n.temp || !s.saves.length || s.saves[0].at>t.now || options.passed===undefined) throw reject();
      n.temp--;s.saves.shift();
      if (options.passed) {v.hp+=5;if (v.hp>=0) s.stable=false;}
      else n.permanent++;
      break;
    case "afflict": {
      const a=action.entry,round=a.unit==="round";
      if (round && !t.combat) throw reject();
      const next=(round?t.round:t.now)+a.onset*factor(a.unit);
      if (a.expiresAt!==undefined && a.expiresAt<=next) throw new LabError("Invalid");
      s.afflictions.push({...a,id:foundry.utils.randomID(),successes:0,combat:round?t.combat:"",
        next});
      break;
    }
    case "pause":case "resume": {
      const a=s.afflictions.find(r=>r.id===action.id);
      if (!a) throw reject();
      const at=afflictionTime(a,t),status=afflictionStatus(a,t);
      if (at===undefined || status==="expired") throw reject();
      if (action.kind==="pause") {
        if (a.pausedAt!==undefined) throw reject();
        a.pausedAt=at;
      } else {
        if (a.pausedAt===undefined || at<a.pausedAt) throw reject();
        a.next=at+Math.max(0,a.next-a.pausedAt);
        delete a.pausedAt;
      }
      break;
    }
    case "save":case "remove": {
      const a=s.afflictions.find(r=>r.id===action.id);
      if (!a) throw reject();
      if (action.kind==="save") {
        if (!due(a,t) || options.passed===undefined) throw reject();
        if (a.maxSaves!==undefined) a.attempts=(a.attempts??0)+1;
        a.successes=options.passed?a.successes+1:0;
        if (!options.passed) {
          if (a.target==="hp") changeHP(v,-a.amount);
          else v.abilityDamage[a.target]+=a.amount;
        }
        a.next+=a.interval*factor(a.unit);
      }
      if (action.kind==="remove" || a.successes>=a.cures) s.afflictions=s.afflictions.filter(row=>row!==a);
      break;
    }
    case "lesser":case "restore":case "restorePermanent":
      restore(v,action.kind,"ability" in action?action.ability:"con",options.amount??0,t.now);
  }
  if (s.bleed>0) s.stable=false;
  return vitals.parse(v);
}
