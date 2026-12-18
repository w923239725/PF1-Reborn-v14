import { body, labels, resizeDice, sizeChange, sizes, weaponSizing, type Body, type SizeChange } from "../rules/size";
import { selected } from "../rules/loadout";
import { animal } from "../core/types";
import { LabError } from "../lab/settlement";
import type { DamageProfile } from "../rules/attack";
import { buffActive } from "../item/buff";

type Actor=foundry.documents.Actor;
export type CombatSize=SizeChange & {label?:string};
const combatChanges=new Map<string,CombatSize[]|null>();
const drains=new Map<string,number>();
export const drainedLevels=(a:Actor)=>drains.get(a.uuid)??0;
const baseProfiles=new WeakMap<object,DamageProfile>();
const unsupported=new WeakSet<object>();

export function replaceCombatSizes(next:ReadonlyMap<string,CombatSize[]|null>,levels:ReadonlyMap<string,number>=new Map()) {
  const changed=new Set<string>();
  for (const id of new Set([...drains.keys(),...levels.keys()])) {
    if (levels.get(id)===drains.get(id)) continue;
    const n=levels.get(id);
    if (n) drains.set(id,n);
    else drains.delete(id);
    changed.add(id);
  }
  for (const id of new Set([...combatChanges.keys(),...next.keys()])) {
    const before=combatChanges.get(id),after=next.get(id);
    if (JSON.stringify(before)===JSON.stringify(after)) continue;
    if (after!==undefined) combatChanges.set(id,after);
    else combatChanges.delete(id);
    changed.add(id);
  }
  return changed;
}
function readStature(a:Actor,names?:Map<SizeChange,string>):Body {
  const s=a.system;
  const pet=animal(s);
  const inferred=pet?(pet.growth===4?(pet.rank<4?"small":"medium"):pet.rank>=7?"large":"medium"):
    s.build && ["halfling","gnome"].includes(s.build.race)?"small":"medium";
  const base=s.activePolymorph?.size??sizes.find(k=>k===s.stature?.base)??inferred;
  const changes:SizeChange[]=[];
  for (const i of a.items??[]) {
    if (!buffActive(i) || !i.system.sizeChange) continue;
    const parsed=sizeChange.safeParse(i.system.sizeChange);
    if (!parsed.success) {console.warn("Reborn | Invalid size change",i.id);continue;}
    changes.push(parsed.data);
    if (names && i.isOwner && i.visible!==false) names.set(parsed.data,i.name);
  }
  for (const change of combatChanges.get(a.uuid)??[]) {
    changes.push(change);
    if (names && change.label && game.user?.isGM) names.set(change,change.label);
  }
  const form=s.activePolymorph?.mechanics;
  const b=body(base,form?.shape??(s.stature?.shape==="long" || (pet && s.stature?.base==="auto")?"long":"tall"),
    s.activePolymorph?changes.filter(change=>change.kind!=="actual"):changes);
  if (form) {b.str=form.str;b.dex=form.dex;}
  if (combatChanges.get(a.uuid)===null) b.conflict=true;
  if (!s.build && !pet && (b.current.index<=2)!==(b.original.index<=2) &&
      (s.npcScores?.str==null || s.npcScores?.dex==null)) b.conflict=true;
  return b;
}
export function stature(a:Actor):Body {
  return readStature(a);
}
export function linkedReach(a:Actor,base:number,b=stature(a)) {
  if (!b.delta && (!a.system.stature?.base || a.system.stature.base==="auto") && !animal(a.system) && !a.system.activePolymorph) return base;
  if (!b.current.reach) return 0;
  if (base>b.original.reach && b.original.reach>0) return b.delta?b.current.reach*2:base;
  return b.current.reach;
}
function damageSizing(a:Actor,ranged:boolean,b:Body,extra=0) {
  const scheme=selected(a);
  const bow=scheme?scheme.style==="bow":!!a.system.magic?.bow;
  const natural=scheme?scheme.style==="natural" || scheme.style==="secondary":!!a.system.magic?.natural;
  const base=!natural && scheme?.weaponSize?sizes.indexOf(scheme.weaponSize):b.original.index;
  return {...weaponSizing(b,bow,natural,ranged,extra,base),bow};
}
const originalProfile=(a:Actor)=>baseProfiles.get(a.system)??a.system.damage;

export function scaledProfile(a:Actor,ranged:boolean,extra=0,b=stature(a)) {
  if (b.conflict) throw new LabError("Manual");
  const sizing=damageSizing(a,ranged,b,extra);
  if (sizing.problem) throw new LabError("Manual");
  const profile={...originalProfile(a)};
  try {
    return Object.assign(profile,resizeDice(profile.count,profile.faces,sizing.base,sizing.damage));
  } catch (error) {
    if (!(error instanceof RangeError)) throw error;
    throw new LabError("Manual");
  }
}

export function canReadLoadout(a:Actor) {
  return game.user?.isGM || (a.isOwner && !a.system.secret && !a.prototypeToken?.hidden && !a.token?.hidden);
}
export function sizeExplanation(a:Actor,ranged:boolean,extra=0):string|undefined {
  if (!a.isOwner || !canReadLoadout(a)) return;
  const zh=typeof game!=="undefined" && game.i18n?.lang==="cn";
  const text=(cn:string,en:string)=>zh?cn:en;
  const label=(index:number)=>zh?labels[index]:sizes[index];
  const names=new Map<SizeChange,string>();
  const b=readStature(a,names);
  const manual=(reason:string)=>`${text("须手裁","Manual ruling required")}: ${reason}`;
  if (b.conflict) return manual(text("实际体型冲突或资料不足","Conflicting actual sizes or missing size data"));
  const sizing=damageSizing(a,ranged,b,extra);
  if (sizing.problem==="wielding") return manual(text("武器与持有者相差超过两档，须确认能否持用",
    "The weapon differs from the wielder by more than two sizes; verify it can be wielded"));
  if (sizing.problem==="physical") return manual(text("武器实际体型超出九档","Physical weapon size is outside the nine categories"));
  if (sizing.problem==="effective") return manual(text("有效伤害档超出九档","Effective damage size is outside the nine categories"));
  const {base,held,actual,damage,effective,applied,suppressed,bow}=sizing;
  if (!b.delta && base===b.original.index && !effective && b.actual.length<2) return;
  const profile=originalProfile(a);
  let dice:string;
  try {
    const result=resizeDice(profile.count,profile.faces,base,damage);
    dice=profile.count?`${profile.count}d${profile.faces} → ${result.count}d${result.faces}`:
      text("手填伤害","Manual damage");
  } catch (error) {
    if (!(error instanceof RangeError)) throw error;
    return manual(text("伤害骰超出骰表或无对应骰梯","Damage dice are outside the chart or have no supported progression"));
  }
  const source=(change:SizeChange|undefined)=>change && names.get(change) || text("未公开效果","Undisclosed effect");
  const notes=[`${text("伤害档（武器基础 → 实际用于伤害","Damage size (weapon base → actual for damage")}`+
    `${effective?text(" → 有效"," → effective"):""}): ${label(base)} → ${label(actual)}`+
    `${effective?` → ${label(damage)}`:""} · ${dice}`];
  if (b.actual.length>1) {
    const strongest=b.actual.find(c=>c.steps===b.shift && (!b.person || c.person));
    notes.push(`${text("实际体型同类不叠加","Actual sizes do not stack")}: ${source(strongest)} · `+
      `${text("被压制","Suppressed")}: ${b.actual.filter(c=>c!==strongest).map(source).join(", ")}`);
  }
  if (base!==b.original.index) notes.push(text("跨档持用按已配置的攻击方案；须确认持用资格及命中调整",
    "Mismatched weapon: confirm wielding eligibility and attack adjustments in the configured scheme"));
  if (held!==actual) notes.push(bow?text("变巨术的投射物按原武器档结算","Enlarge Person projectiles use the weapon's original size"):
    text("投掷武器脱手后恢复原档","Thrown weapon returns to its original size on release"));
  if (effective) notes.push(`${text("生效的有效增档","Applied effective size increase")} +${effective}: ${source(applied)}`);
  if (suppressed.length) notes.push(`${text("被压制","Suppressed")}: ${suppressed.map(effect=>source(effect)).join(text("、",", "))}`+
    ` (${text("同类有效增档不叠加，只取最高一项","Effective size increases do not stack; only the highest one applies")})`);
  return notes.join(" · ");
}
export function prepareProfile(a:Actor,b:Body,flat:number) {
  const s=a.system;
  baseProfiles.set(s,{...s.damage,flat:s.damage.flat+flat});
  unsupported.delete(s);
  try { Object.assign(s.damage,scaledProfile(a,!!s.magic.bow,0,b)); }
  catch (error) {
    if (!(error instanceof LabError)) throw error;
    unsupported.add(s);
  }
  const extended=s.battle.reach>b.original.reach && b.original.reach>0;
  s.battle.reach=linkedReach(a,s.battle.reach,b);
  if (extended && b.delta && s.battle.minimum>b.original.reach) s.battle.minimum=b.current.reach+5;
  if (b.conflict || !s.battle.reach) s.battle.threatens=false;
}
export const needsRuling=(a:Actor)=>unsupported.has(a.system);
