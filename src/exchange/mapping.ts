import { digest, type Row, type LegacyActor, type Snapshot } from "./contract";
import { abilities, allowance, derive, dice, jobs, races, type Ability, type Build, type Scores } from "../character/rules";
import { skills } from "../character/skills";
import { branchId, catalogByBranch, family } from "../content/catalog";
import { migratedItem, migratedProfiles } from "./equipment";
import { mapOffset, mapScene } from "./scene-map";
import { baseline } from "../spells/schema";
import { byId } from "../spells/catalog";
import type { GridResult } from "../prep/model";
import { normalizeMedia } from "./media";
import { rotation } from "./offline/geometry";
import { referenceSize } from "./matching";
import { emptyHazard, type CoreImport } from "../core/types";
import { importedStats } from "../core/imported";
import { zeros } from "../depth/rules";
import { defaultLoadout, type Loadout } from "../rules/loadout";
import { manualSkillSchema } from "./pf1-actor";

export const primary = ["Actor","Item","Scene","JournalEntry","RollTable","Playlist"];
export type Mapping = {
  action:"create"|"skip"|"fixed"|"build"|"use";
  target?:string; jobs?:string[]; race?:string; flexible?:Ability; spell?:string;
  health?:{value:number;max:number};
  grid?:GridResult;
  square?:true;
  template?:string;
};
export interface Plan {
  row:Row; id:string; dest:string; type:string; hash:string; mapping:Mapping;
  notes:string[]; parent?:Plan; pack?:Plan; origin?:LegacyActor; buildOrigin?:string;
  inventory?:Row[];
}
export type Target = Record<string,unknown>;
const tokenOrigins=new WeakMap<Plan,Plan>();
export const metrics = ["hp","max","temp","ac","touch","flat","cmd","cmb","fort","ref","will","bab","init","speed","wealth","nonlethal","attack",...abilities] as const;
export function differences(source:Snapshot,target:Snapshot,mode:string) {
  const from={...source,...source.attributes},to={...target,...target.attributes};
  const result = metrics.map(k=>({field:k,source:from[k]??null,target:to[k]??null,
    reason:from[k]==null?"旧版无可靠值":from[k]===to[k]?"一致":k==="nonlethal"?"非致命伤单列核对":
      k==="wealth"?"按铜币总值核对，装备价值不自动折价":mode==="build"?"按新职业、属性和已识别来源重算；旧特性与装备待核":
      "保留原型或目标定值，未自动补差"}));
  return {values:result,sourceSlots:source.slots,targetSlots:target.slots,
    slotsNote:"按职业与环级核对：旧值为当前/上限；未确认的准备、已知及额外位需手动录入，不伪造消费收据。"};
}

export function kindOf(row:Row) {
  if (row.kind==="ChatMessage") return "JournalEntry";
  if (row.unidentified || row.kind==="Macro" || row.kind==="Module" || row.kind==="Unsupported") return "Archive";
  if (row.kind==="Pack" && !primary.includes(row.subtype??"")) return "Archive";
  if (row.kind==="Folder" && ![...primary,"Compendium"].includes(row.subtype??"")) return "Archive";
  return row.kind;
}
export const spellFor = (r:Row) => baseline.find(s=>r.links.some(k=>k===`Compendium.pf1.spells.Item.${s.legacyId}`)) ??
  baseline.find(s=>[s.name,s.legacyName].some(n=>n.toLowerCase()===r.name.toLowerCase()));

export function initial(row:Row):Mapping {
  if (row.foreign || row.foreignItem || row.kind==="Actor" && row.core?.kind) return {action:"create"};
  return {action:row.kind==="Actor"?"fixed":"create",
    ...(row.kind==="Item" && row.subtype==="spell" && {spell:spellFor(row)?.id??""})};
}

export async function planRows(world:string,rows:Row[],choices:Map<string,Mapping>,sourceSystem="pf1") {
  const map = new Map<string,Plan>();
  for (const row of rows) {
    const id=(await digest([sourceSystem,world,row.uuid])).slice(0,16);
    const mapping = choices.get(row.uuid)??initial(row);
    const type=kindOf(row);
    if (mapping.template && (!row.foreign || row.core?.kind || row.pack || mapping.action!=="create") ||
        mapping.square && (!row.scene || row.scene.gridType===1 || mapping.grid) ||
        row.foreign && !["skip","create","use"].includes(mapping.action) ||
        row.kind==="Actor" && row.core?.kind && !["skip","create"].includes(mapping.action))
      throw new Error("Invalid adventure mapping");
    const dest=type==="Pack"?`world.rb${id}`:`${type}.${id}`;
    map.set(row.uuid,{row,id,dest,type,hash:await digest([row.hash,mapping]),mapping,notes:[...row.notes]});
  }
  const ordered:Plan[]=[];
  const visiting=new Set<Plan>(),finished=new Set<Plan>();
  function order(p:Plan) {
    if (finished.has(p)) return;
    if (visiting.has(p) || visiting.size>24) throw new Error("目录或父级引用存在环路");
    visiting.add(p);
    const {row,mapping}=p;
    const parent=row.parent ? map.get(row.parent):undefined;
    const pack=row.pack ? map.get(row.pack):undefined;
    const prototype=row.token?.actor && map.get(row.token.actor);
    if (prototype) {
      order(prototype);
      tokenOrigins.set(p,prototype);
      if (row.actor?.offline) {
        p.origin=prototype.row.actor;
        if (prototype.mapping.action==="build") p.buildOrigin=prototype.dest;
      }
    }
    if (parent) order(parent);
    if (pack?.type==="Archive") p.type="Archive";
    else if (pack) {
      if (pack.type!=="Pack" || pack.row.pack || pack.row.parent) throw new Error("无效合集归属");
      order(pack);
      p.pack=pack;
      p.dest=`Compendium.${pack.dest}.${p.type}.${p.id}`;
    }
    if (parent?.type==="Archive" || p.type==="Archive") p.type="Archive";
    else if (parent) {
      if (parent.row.pack!==row.pack) throw new Error("父级与合集不一致");
      if (parent.type==="Actor" && p.type==="Item" || parent.type==="Scene" && p.type==="Token") {
        if (parent.mapping.action==="use") p.notes.push("不改手动关联的既有父文档");
        p.dest=`${parent.dest}.${p.type}.${p.id}`;
      } else if (parent.type!=="Folder" || parent.row.subtype!==(p.type==="Folder"?row.subtype:p.type)) {
        throw new Error("无效父文档");
      }
      p.parent=parent;
    } else if (row.parent) p.notes.push(`未随包提供父级 ${row.parent}`);
    if (pack && (!parent || parent.type==="Folder") && pack.row.subtype!==(p.type==="Folder"?row.subtype:p.type)) p.type="Archive";
    if (row.pack && !pack || row.kind==="Token" && parent?.type!=="Scene" ||
        row.kind==="Item" && row.parent && /(?:^|\.)Actor\./.test(row.parent) && parent?.type!=="Actor") p.type="Archive";
    if (p.type==="Item" && parent?.row.core?.kind==="hazard") {
      p.type="Archive";
      p.notes.push("危害附属物品只归档，不导入动作或效果");
    }
    if (mapping.action==="use") {
      if (row.pack || (parent && parent.type!=="Folder") || row.message ||
          !primary.includes(p.type) || !mapping.target?.startsWith(`${p.type}.`) ||
          !/^[A-Za-z]+[.][A-Za-z0-9]{16}$/.test(mapping.target)) throw new Error("手动目标类型不匹配");
      p.dest=mapping.target;
    }
    visiting.delete(p);finished.add(p);ordered.push(p);
  }
  for (const p of map.values()) order(p);
  for (const p of ordered) {
    if (p.type==="Item" && p.row.item?.legacy && p.parent?.type==="Actor" && p.parent.row.actor && !p.parent.row.core?.kind) {
      if (p.mapping.action==="create") (p.parent.inventory??=[]).push(p.row);
      p.hash=await digest([p.hash,p.parent.row.hash,p.parent.mapping.action]);
    }
  }
  for (const p of ordered) {
    if (p.inventory) p.hash=await digest([p.hash,p.inventory.map(r=>r.hash)]);
    const prototype=tokenOrigins.get(p);
    if (prototype && (p.row.core || prototype.row.core || p.row.token?.overrides))
      p.hash=await digest([p.hash,prototype.row.hash,prototype.mapping,
        ...(p.row.actor && prototype.inventory && prototype.mapping.action==="fixed"?[prototype.hash]:[])]);
  }
  return ordered;
}

export function spellLink(ref:string) {
  const match=baseline.find(s=>ref===`Compendium.pf1.spells.Item.${s.legacyId}`);
  return match ? `Compendium.pf1-reborn.spells.Item.${match.docId}` : undefined;
}
export const literal = (s:string)=>s.replaceAll("&","&amp;").replaceAll("<","&lt;").replaceAll(">","&gt;")
  .replaceAll('"',"&quot;").replaceAll("'","&#39;").replaceAll("@","＠").replaceAll("[","［").replaceAll("]","］");

function resolved(path:string|undefined,media:Map<string,string>) {
  if (!path) return;
  const target=media.get(path)??media.get(path.replaceAll("%5D","]"));
  return target?normalizeMedia(target):undefined;
}
export function richText(s:string,links:Map<string,string>,media:Map<string,string>,formatted=false) {
  const render=(v:string)=>literal(formatted?v.replaceAll("&lt;","<").replaceAll("&amp;","&"):v);
  const parts:string[]=[],open:{tag:string;index:number}[]=[];
  let last=0;
  for (const m of s.matchAll(/@UUID\[([\w.-]+)\](?:\{([^{}\n]*)\})?|\[media:([^\]\n]+)\]|<(\/?)(strong|b|em|i|u|s|code|sub|sup)>/g)) {
    parts.push(render(s.slice(last,m.index)));
    const to=links.get(m[1]);
    const src=resolved(m[3],media);
    // Only emit paired inline markup from the offline parser, never from UUID labels.
    if (formatted && m[5] && !m[4]) {
      open.push({tag:m[5],index:parts.length});
      parts.push(render(m[0]));
    } else if (formatted && m[5] && open.at(-1)?.tag===m[5]) {
      parts[open.pop()!.index]=`<${m[5]}>`;
      parts.push(`</${m[5]}>`);
    } else if (to) parts.push(`@UUID[${to}]{${render(m[2]||"Link")}}`);
    else if (src && /\.(a?png|webp|gif|jpe?g|avif|svg)$/i.test(src)) {
      parts.push(`<img src="${literal(src)}">`);
    }
    else if (src) {
      const tag=/\.(webm|mp4|m4v|ogv)$/i.test(src)?"video":"audio";
      parts.push(`<${tag} controls preload="none" src="${literal(src)}"></${tag}>`);
    }
    else parts.push(render(m[0]));
    last=(m.index??0)+m[0].length;
  }
  parts.push(render(s.slice(last)));
  return `<p>${parts.join("").replaceAll("\n","<br>")}</p>`;
}

function mappedBuild(a:LegacyActor,choice:Mapping,notes:string[]):Build {
  const race=races.find(k=>k===choice.race);
  const scores=a.baseAttributes??a.attributes;
  if (!race || !choice.flexible || !abilities.includes(choice.flexible) || !a.classes.length ||
      abilities.some(k=>scores[k]==null)) throw new Error("正式推导需完整六维、种族与职业选择");
  const build:Build={version:1,race,flexible:choice.flexible,scores:scores as Scores,steps:[]};
  for (const [i,entry] of a.classes.entries()) {
    const job=jobs.find(k=>k===choice.jobs?.[i]);
    const rank=entry.level,hp=entry.hp;
    if (!job || !rank || rank<1 || rank+build.steps.length>20 || !hp || hp<rank || hp>rank*dice[job]) {
      throw new Error("职业等级或生命骰合计无法确认，请在修复台选择手填卡");
    }
    // Preserve the class's verified HP sum. No level choices or approvals are invented.
    for (let j=0;j<rank;j++) build.steps.push({job,die:Math.floor(hp/rank)+Number(j<hp%rank),
      ranks:{},choice:"",variants:[],feats:[]});
  }
  const pending=(a.skills??[]).filter(s=>s.rank && !s.branch).map(s=>({key:s.key,left:s.rank!,placed:0}));
  if (pending.length) {
    const known=new Set(skills.map(s=>s.id));
    for (const [i,step] of build.steps.entries()) {
      let budget=allowance({...build,steps:build.steps.slice(0,i)},step.job);
      for (const s of pending.sort((a,b)=>b.left-a.left)) {
        if (!budget) break;
        if (!known.has(s.key) || !s.left) continue;
        const n=Math.min(s.left,i+1-s.placed,budget);
        if (n>0) {
          step.ranks[s.key]=n;
          s.left-=n;s.placed+=n;budget-=n;
        }
      }
    }
    if (pending.some(s=>s.left)) notes.push("超出预算或未匹配的技能级数保留在旧技能表，需核对。");
  }
  derive(build);
  return build;
}

function buildSpecialties(a:LegacyActor,notes:string[],source:string) {
  const entries=new Map<string,{type:"skill";name:string;system:{contentId:string;branch:string;rank:number}}>();
  for (const s of a.skills??[]) {
    if (!s.branch) continue;
    const base=catalogByBranch.get(s.key);
    if (!family(s.key) || !base || s.rank===null || s.rank>20 || s.branch.length>48 || /[\[\]@]/.test(s.branch)) {
      notes.push(`未重建分支 ${s.branch}：请核对来源和级数。`);
      continue;
    }
    const id=branchId(s.key,s.branch);
    if (entries.has(id)) {
      notes.push(`重名分支 ${s.branch}：仅保留一项，请核对。`);
      continue;
    }
    const entry=catalogByBranch.get(id)??base;
    entries.set(id,{type:"skill",name:s.branch,system:{contentId:entry.contentId,branch:s.branch,rank:s.rank}});
  }
  if (entries.size) notes.push("分支级数按技能点预算与等级上限生效，请核对。");
  return [...entries.values()].map(item=>({...item,flags:{"pf1-reborn":{migrationBranch:source}}}));
}

export class HealthInputError extends Error {}
export const buildHealthHint="职业重算或动物伙伴联结会自动推导生命上限。请清空两项 HP；要保留核准上限，请改用手填原型。";
export function checkTokenHealth(p:Plan,links:Map<string,string>) {
  const token=p.row.token;
  if (!token?.actor || token.linked || !p.row.actor?.offline || !p.mapping.health || p.mapping.action==="skip") return;
  const uuid=links.get(token.actor);
  if (!uuid?.startsWith("Actor.")) return;
  // An existing actor can change after preview. Recheck the actual destination at mapping time.
  const system=typeof game!=="undefined"?game.actors?.get(uuid.slice(6))?.system:undefined;
  if (p.buildOrigin===uuid || system?.build || system?.bond)
    throw new HealthInputError(buildHealthHint);
}
export function manualHealth(action:Mapping["action"],current:unknown,maximum:unknown):Mapping["health"] {
  const empty=(v:unknown)=>v==null || typeof v==="string" && !v.trim();
  if (empty(current) && empty(maximum)) return;
  if (action==="build") throw new HealthInputError(buildHealthHint);
  const integer=(v:unknown)=>typeof v==="number" || typeof v==="string" && /^-?\d+$/.test(v.trim())?Number(v):NaN;
  const value=integer(current),max=integer(maximum);
  if (!Number.isSafeInteger(value) || !Number.isSafeInteger(max) || max<1)
    throw new HealthInputError("请成对填写当前 HP 和最大 HP，或同时留空。上限须为正整数。");
  return {value,max};
}
export const validBab=(value:unknown):value is number=>typeof value==="number" && Number.isSafeInteger(value) && value>=0 && value<=50;

function maximumWithLevels(max:number,levels:CoreImport["negativeLevels"]) {
  return Math.max(1,max)+5*((levels?.temp??0)+(levels?.permanent??0));
}
const negativeHealthNote="负向等级由新系统扣减上限；手填基础上限按旧值已经扣减处理，当前 HP 不重复扣减；其余派生总值请核对";
const unknownHDNote="负向等级已恢复；没有可靠生命骰，暂不按默认等级判定死亡，需 GM 核对";

function drainedLevel(row:Row,mapping:Mapping,levels:CoreImport["negativeLevels"]) {
  if (row.core?.kind ||
      mapping.action!=="fixed" && mapping.action!=="create" || mapping.template ||
      !(levels && (levels.temp || levels.permanent))) return;
  if (row.actor?.hd) return row.actor.hd;
  const classes=row.actor?.classes;
  if (!classes?.length || classes.some(c=>c.level===null || !Number.isInteger(c.level) || c.level<0)) return 0;
  const hd=classes.reduce((sum,c)=>sum+(c.level??0),0);
  return hd<=30?hd:0;
}

function legacyGuards(o:NonNullable<LegacyActor["offline"]>,defense:CoreImport["defenseArray"]) {
  const flat=defense?.dr.find(d=>!d.requires.length);
  const energy=Object.fromEntries(Object.entries(o.energy).map(([type,value])=>{
    const guard=defense?.energy.find(e=>e.type===type);
    return [type,guard?.resistance && value.resistance!==undefined
      ?{...value,resistance:Math.min(value.resistance,guard.resistance)}:value];
  }));
  return {...(o.dr!==null && {dr:flat?Math.min(o.dr,flat.amount):o.dr}),energy};
}

function actorSystem(a:LegacyActor,mapping:Mapping,notes:string[],core?:CoreImport,
  token?:{defense?:CoreImport["defenseArray"];levels?:CoreImport["negativeLevels"];fieldNotes?:string[]}) {
  const x=a.stats,o=a.offline,review=o && mapping.health;
  if (mapping.action==="build" && mapping.health) throw new HealthInputError(buildHealthHint);
  if (!o && (x.hp===null || x.max===null)) throw new Error("缺少旧系统实时 HP，暂不创建角色");
  if (review && (!Number.isSafeInteger(review.value) || !Number.isSafeInteger(review.max) || review.max<1))
    throw new Error("手工生命值无效");
  const value=review?.value??x.hp??1,max=review?.max??x.max??Math.max(1,value);
  const hp={value,max:maximumWithLevels(max,core?.negativeLevels),temp:Math.max(0,x.temp??0)};
  if (!token && !review && (x.hp===null || x.max===null)) notes.push(`仅待核对占位：HP ${value}/${max}，不是旧版实时生命`);
  if (review) notes.push("按 GM 在修复台确认的生命值导入");
  if (max<1) notes.push("旧卡生命上限小于 1；新卡最小上限为 1，需核定。");
  if (hp.max!==Math.max(1,max) && mapping.action!=="build") notes.push(negativeHealthNote);
  const wallet=Object.fromEntries(Object.entries(a.wallet).filter(([,n])=>n!==null && n>=0));
  if (Object.keys(wallet).length!==4) notes.push("货币字段不完整，请核对");
  const nonlethal=x.nonlethal;
  const known=nonlethal!==null && nonlethal>=0 && nonlethal<=1000000;
  if (!known) notes.push("未提供有效非致命伤，卡面初始值不代表原值");
  const base={hp,wallet,...(known && {nonlethal}),...(a.skills && {manualSkills:a.skills}),...(core && importedStats(core))};
  const sr=core?.sr??o?.sr;
  if (mapping.action==="build") {
    const build=mappedBuild(a,mapping,notes);
    notes.push("按 GM 选择建立职业骨架；按职业均分原生命骰合计；种族原始调整、升级顺序与可选能力待核");
    return {...base,build,...(core?.sr!==undefined && {battle:{sr:core.sr}})};
  }
  notes.push(o?"离线手填卡：仅恢复明确字段；未导出的派生值、职业、装备和法术书需核对":
    "经确认按旧卡实时值建立手填模式，无隐藏加值；职业、装备、资源与法术书待核");
  // Online snapshots already include the drain. The native model and skill rolls subtract it at runtime.
  // Token deltas discard whole-actor HP and build decisions. Only propagate relevant field warnings.
  const levels=token?.levels??core?.negativeLevels,fieldNotes=token?.fieldNotes??notes;
  const drain=(levels?.temp??0)+(levels?.permanent??0);
  if (o && drain) fieldNotes.push("离线攻击、战技、豁免、先攻和技能是否已扣负向等级无法确认，未自动补差，请核对。");
  const basis=(v:number|null)=>v===null || o?v:v+drain;
  const attack=o?o.attack:x.attack;
  return {...base,...(x.ac!==null && {ac:x.ac}),speed:x.speed,...(x.init!==null && {initiative:basis(x.init)}),
    defenses:{touch:x.touch,flat:x.flat,maneuver:basis(x.cmd)},
    battle:{fort:basis(x.fort),ref:basis(x.ref),will:basis(x.will),...(sr!=null && {sr})},
    npcScores:Object.fromEntries(Object.entries(a.attributes).filter(([,v])=>v!==null)),
    ...(a.hd && {creature:{level:a.hd}}),
    ...(!o && drain && a.skills && {manualSkills:a.skills.map(s=>{
      const restored={...s,total:basis(s.total)};
      if (manualSkillSchema.safeParse(restored).success) return restored;
      fieldNotes.push(`技能 ${s.id} 还原负向等级后的基值超出范围，已留空，请 GM 核对。`);
      return {...s,total:null};
    })}),
    attack:{...(attack!=null && {base:basis(attack)}),cmb:basis(x.cmb??o?.cmb??null)},
    ...(o?.damage && {damage:o.damage}),...(o && legacyGuards(o,token?.defense??core?.defenseArray)),
    ...(validBab(x.bab) && {loadout:{active:"",profiles:[],bypass:"none",bab:x.bab}})};
}

function weaponLoadout(p:Plan,base:number|null|undefined,notes:string[]):Loadout|undefined {
  const owner=p.row.actor;
  if (!owner || !p.inventory) return;
  const profiles=migratedProfiles(p.inventory,owner,p.mapping.action==="build"?"build":"fixed",notes);
  const first=profiles[0];
  if (!first) return;
  const conflict=base!=null && base!==first.bonus+first.enhancement;
  if (conflict) notes.push("旧卡命中总值与首个武器方案不一致，保留原值；请 GM 核对后手动切换方案。");
  return {active:conflict?"":first.id,profiles,bypass:"none",bab:validBab(owner.stats.bab)?owner.stats.bab:0};
}

type TokenSystem=Target & {attack?:{base?:number|null;cmb:number|null};manualSkills?:LegacyActor["skills"];
  damage?:{count:number;faces:number;flat:number}};
function explicitOverrides(row:Row,patch:Target,system:TokenSystem) {
  const keys=row.token?.overrides,a=row.actor;
  if (!keys || !a) return;
  const {nonlethal,bab,cmb}=a.stats;
  if (keys.includes("nonlethal") && nonlethal!==null && nonlethal>=0 && nonlethal<=1000000) patch.nonlethal=nonlethal;
  if (keys.includes("bab") && validBab(bab)) patch.loadout={bab};
  if (keys.includes("cmb") && cmb!=null && system.attack) patch.attack={...patch.attack as Target,cmb:system.attack.cmb};
  if (keys.includes("hd") && a.hd) patch.creature={level:a.hd};
  if (keys.includes("skills") && a.skills) patch.manualSkills=system.manualSkills;
  for (const k of abilities) if (keys.includes(k) && a.attributes[k]!==null)
    patch.npcScores={...patch.npcScores as Target,[k]:a.attributes[k]};
}

function detachedSystem(row:Row,system:Target,levels:CoreImport["negativeLevels"],notes:string[]):Target {
  // A synthetic actor must not retain a build's active weapon or its unadjusted attack parameters.
  const hd=drainedLevel(row,{action:"fixed"},levels);
  if (hd===0) notes.push(unknownHDNote);
  return {loadout:structuredClone(defaultLoadout),...system,build:null,bond:null,rulings:null,
    ...(hd!==undefined && {creature:{level:hd}})};
}

function tokenFields(row:Row,base:TokenSystem,system:TokenSystem,prototype:Plan,
  hp:{max?:number},origin:LegacyActor,levels:CoreImport["negativeLevels"],notes:string[]):Target {
  const patch=deltaFields(base,system);
  explicitOverrides(row,patch,system);
  const attackChanged=system.attack?.base!=null && system.attack.base!==base.attack?.base;
  if (prototype.mapping.action==="fixed" && (attackChanged || patch.damage)) {
    const bag=weaponLoadout(prototype,base.attack?.base,[]);
    const weapon=bag?.profiles.find(s=>s.id===bag.active);
    const damage=system.damage;
    if (weapon && (attackChanged && system.attack?.base!==weapon.bonus+weapon.enhancement ||
        patch.damage && damage && (damage.count!==weapon.count || damage.faces!==weapon.faces ||
          damage.flat!==weapon.flat+weapon.enhancement))) {
      patch.loadout={...patch.loadout as Target,active:""};
      // Deactivating a scheme removes both halves of its prepared attack, even if only one changed.
      if (!attackChanged && base.attack?.base==null)
        patch.attack={...patch.attack as Target,base:weapon.bonus+weapon.enhancement};
      if (!patch.damage && !base.damage)
        patch.damage={count:weapon.count,faces:weapon.faces,flat:weapon.flat+weapon.enhancement,
          threshold:weapon.threshold,multiplier:weapon.multiplier,extraD6:0};
      notes.push("独立棋子的命中或伤害与原型武器方案不同，仅在该棋子上停用方案，请 GM 核对。");
    }
  }
  if (prototype.mapping.action!=="build" || hp.max===undefined && Object.keys(patch).every(key=>key==="nonlethal")) return patch;
  // A fixed actor can display placeholder HP for review. Never copy it into an independent delta.
  const max=hp.max??row.actor?.stats.max??origin.stats.max;
  if (max===null || max<1) throw new HealthInputError("独立棋子缺少可靠生命上限；请核实旧卡后重导，或改用手填原型并核定生命。");
  hp.max=max;
  if (row.actor?.stats.max==null) notes.push("独立棋子未提供有效生命上限，沿用旧原型的已知上限，请核对。");
  notes.push("独立棋子有单独派生值，保留手填快照，不让职业骨架重算覆盖。");
  return detachedSystem(row,system,levels,notes);
}

// Compare only normalized, whitelisted fields. Inherited values must follow later GM repairs.
function deltaFields(base:Target,updated:Target):Target {
  const out:Target={};
  for (const [key,value] of Object.entries(updated)) {
    if (value==null || JSON.stringify(value)===JSON.stringify(base[key])) continue;
    if (typeof value==="object" && !Array.isArray(value)) {
      const fields=deltaFields((base[key]??{}) as Target,value as Target);
      if (Object.keys(fields).length) out[key]=fields;
    } else out[key]=value;
  }
  return out;
}

function tokenHealth(row:Row,origin:LegacyActor,review:Mapping["health"]) {
  const {stats,offline}=row.actor!;
  const fields=row.token!.hpFields;
  // 0.21.0 carried merged values but not field presence. Only a changed raw value proves an override.
  const value=fields?fields.includes("value"):offline!.value!==origin.offline!.value;
  const max=fields?fields.includes("max"):offline!.max!==origin.offline!.max;
  const temp=fields?fields.includes("temp"):stats.temp!==origin.stats.temp;
  return {
    ...(value && stats.hp!==null && {value:stats.hp}),
    ...(max && stats.max!==null && stats.max>0 && {max:stats.max}),
    ...(temp && stats.temp!==null && stats.temp>=0 && {temp:stats.temp}),
    ...review
  };
}
function onlineTokenHealth(row:Row) {
  const {hp,max,temp}=row.actor!.stats,fields=row.token!.changed;
  return {...(fields.includes("hp.value") && hp!==null && {value:hp}),
    ...(fields.includes("hp.max") && max!==null && max>0 && {max}),
    ...(fields.includes("hp.temp") && temp!==null && temp>=0 && {temp})};
}

function patchCore(patch:Target,core:CoreImport) {
  const {survival,...stats}=importedStats(core);
  Object.assign(patch,stats);
  if (core.afflictions) patch.survival={afflictions:survival?.afflictions??[]};
  if (core.sr!==undefined) patch.battle={...(patch.battle as Target|undefined),sr:core.sr};
}
export function mapDocument(p:Plan,links:Map<string,string>,media:Map<string,string>):Target {
  const {row:r,id,notes}=p;
  if (r.unidentified) throw new Error("未鉴定物品仅限隔离报告");
  const data:Target={_id:id,name:r.name};
  if (p.parent?.type==="Folder" && links.has(p.parent.row.uuid)) data.folder=p.parent.id;
  if (primary.includes(p.type) && p.type!=="Scene") data.ownership={default:0};
  const img=resolved(r.img,media);
  if (r.img && !img) notes.push("媒体路径无效，已隔离");
  if (r.body && ["Actor","Item"].includes(p.type)) data.flags={"pf1-reborn":{archiveText:richText(r.body,links,media)}};
  switch (r.kind) {
    case "Folder": data.type=r.subtype;break;
    case "Actor": {
      if (r.foreign) {
        const {prototype,...reference}=r.foreign;
        data.type="npc";
        data.system={stature:{base:referenceSize(reference.size),shape:"tall"},
          ...(r.core && !r.core.kind && importedStats(r.core)),...(r.core?.sr!==undefined && {battle:{sr:r.core.sr}})};
        data.flags={"pf1-reborn":{...(r.body && {archiveText:richText(r.body,links,media)}),
          adventureReference:{...reference,name:r.name}}};
        if (!r.core?.kind) notes.push("待 GM 用 SBC 或手填补齐战斗数值，当前仅为占位卡");
      }
      if (r.core?.kind==="hazard") {
        const hazard={...emptyHazard,...r.core.hazard,disabled:true,trigger:"manual" as const,region:null};
        if (hazard.spell && (r.foreign || !byId.has(hazard.spell))) {
          hazard.spell="";
          notes.push("危害法术没有可确认的 PF1 目录映射，需 GM 核对");
        }
        data.type="hazard";
        // Actor data (including flags) can replicate even without Observer access.
        delete data.flags;
        data.system={secret:true,hazard};
      } else if (r.core?.kind==="loot") {
        data.type="loot";
        const wallet=Object.fromEntries(Object.entries(r.actor?.wallet??{}).filter(([,n])=>n!==null && n>=0 && n<=100000000));
        if (r.actor && Object.keys(wallet).length!==4) notes.push("部分战利品货币数值缺失或超出范围，需 GM 核对");
        data.system={venue:"loot",wallet};
      } else if (!r.foreign) {
        data.type=r.subtype==="npc"?"npc":"character";
        const mapped=actorSystem(r.actor!,p.mapping,notes,r.core);
        const system:Target=mapped;
        if (p.mapping.action==="build" && r.actor?.skills) data.items=buildSpecialties(r.actor,notes,p.id);
        const loadout=weaponLoadout(p,"attack" in mapped?mapped.attack.base:undefined,notes);
        if (loadout) system.loadout=loadout;
        data.system=system;
      }
      const hd=drainedLevel(r,p.mapping,r.core?.negativeLevels);
      if (hd!==undefined) {
        data.system={...(data.system as Target),creature:{level:hd}};
        if (hd===0) notes.push(unknownHDNote);
      }
      const proto=r.foreign?.prototype??r.actor?.prototype;
      const src=resolved(proto?.src??r.actor?.offline?.portrait,media);
      data.prototypeToken={actorLink:data.type==="loot"?true:data.type==="hazard" || r.foreign?false:proto?.actorLink??data.type==="character",
        ...(proto && {width:proto.width,height:proto.height}),...((src||proto) && {texture:{...proto?.texture,...(src && {src})}})};
      if (r.actor?.offline && !r.core?.kind) {
        const unknown=!p.mapping.health && (r.actor.stats.hp===null || r.actor.stats.max===null);
        data.flags={"pf1-reborn":{...(r.body && {archiveText:richText(r.body,links,media)}),offlineReview:unknown?"hp":"stats"}};
      }
      if (img) data.img=img;
      break;
    }
    case "Item": {
      if (r.foreignItem) {
        data.type="feat";data.system={contentId:"",enabled:false,summary:r.body??""};
        if (img) data.img=img;
        break;
      }
      const s=r.item!;
      if (p.parent?.row.core?.kind==="loot") {
        if (["weapon","equipment","consumable","loot","container","tool","gear"].includes(r.subtype??"")) {
          if (s.count===null || s.count<0 || s.count>1000000) notes.push("战利品数量未知或无效；暂不进入可分配库存");
          if (s.weight===null) notes.push("战利品重量未确定，需 GM 核对");
          data.type="gear";data.system={quantity:s.count!==null && s.count>=0 && s.count<=1000000?s.count:0,
            weight:s.weight??0,equipped:false,carried:true};
        } else {
          data.type="feat";data.system={contentId:"",enabled:false,summary:r.body??""};
          notes.push("非明确装备的物品只保留参考，不进入可分配库存");
        }
        if (img) data.img=img;
        break;
      }
      const spell=byId.get(p.mapping.spell??"");
      const mapped=!spell && s.legacy && migratedItem(r,p.parent?.row.actor,p.parent?.mapping.action==="build"?"build":"fixed",notes);
      if (spell) {
        data.type="spell";data.system={contentId:spell.id,summary:spell.rule.en};
        notes.push("法术已关联目录；抄录、准备和消耗请对照原书核定");
      } else if (mapped) Object.assign(data,mapped);
      else if (["feat","class","spell","buff","race"].includes(r.subtype??"")) {
        data.type=r.subtype==="buff"?"buff":"feat";
        data.system={summary:r.body??"",contentId:""};
        notes.push(`按无脚本条目保留 ${r.subtype}，不启用原效果`);
      } else {
        data.type="gear";data.system={quantity:Math.max(0,s.count??1),weight:s.weight??0,equipped:false,carried:true};
        if (s.equipped || s.weight===null || s.count===null) notes.push("装备、数量或重量需人工检查");
      }
      if (img) data.img=img;
      break;
    }
    case "Scene": {
      Object.assign(data,mapScene(p,img,path=>resolved(path,media)));
      break;
    }
    case "Token": {
      const token=r.token!;
      const offset=mapOffset(p.parent);
      const scene=p.parent?.row.scene;
      const level=token.level??scene?.initialLevel??scene?.levels?.[0]._id;
      if (token.level && !p.parent?.row.scene?.levels?.some(l=>l._id===token.level)) throw new Error("Unknown token level");
      checkTokenHealth(p,links);
      const uuid=token.actor && links.get(token.actor);
      if (!uuid || !/^Actor\.[A-Za-z0-9]{16}$/.test(uuid)) throw new Error("原型未关联，请先修复角色链接");
      const prototype=tokenOrigins.get(p),coreOrigin=prototype?.row.core;
      const actualOrigin=!!prototype && prototype.dest===uuid && prototype.mapping.action!=="use" && !prototype.mapping.template;
      const special=actualOrigin?coreOrigin?.kind:undefined;
      Object.assign(data,{actorId:uuid.slice(6),actorLink:special==="loot" || token.linked,hidden:special==="hazard" || token.hidden,
        ...(level && {level}),...(token.rotation!==undefined && {rotation:rotation(token.rotation)}),
        ...(token.sight && {sight:token.sight}),
        x:token.x+offset.x,y:token.y+offset.y,width:token.width,height:token.height,elevation:token.elevation,disposition:token.disposition});
      if (img || token.texture) data.texture={...token.texture,...(img && {src:img})};
      if (r.core?.kind) notes.push("棋子不能改写角色类型或危害配置，已隔离");
      const core=actualOrigin && prototype?.mapping.action!=="skip" && !r.core?.kind?r.core:undefined;
      const levels=core?.negativeLevels??(actualOrigin?coreOrigin?.negativeLevels:undefined);
      const hd=prototype && actualOrigin && !special && (r.actor || core?.negativeLevels)
        ?drainedLevel(r.actor?r:prototype.row,prototype.mapping,levels):undefined;
      const inheritedHD=prototype?drainedLevel(prototype.row,prototype.mapping,coreOrigin?.negativeLevels):undefined;
      const npcHD=actualOrigin && prototype.row.subtype==="npc" && r.actor?.hd &&
        (token.overrides?.includes("hd") || r.actor.hd!==prototype.row.actor?.hd)?r.actor.hd:undefined;
      const tokenHD=npcHD?{creature:{level:npcHD}}:hd!==undefined && hd!==inheritedHD?{creature:{level:hd}}:{};
      if ((token.linked || special || !core) && r.core) notes.push("未向链接、特殊类型或未确认原型写入核心差异");
      if (!token.linked && !special && (r.actor || core)) {
        if (r.actor && !actualOrigin) {
          const {hp,...system}=actorSystem(r.actor,{action:"fixed",health:p.mapping.health},notes,undefined,{levels});
          const stats=r.actor.stats;
          const knownHP={...(stats.hp!==null && {value:hp.value}),...(stats.max!==null && {max:hp.max}),
            ...(stats.temp!==null && {temp:hp.temp}),...p.mapping.health};
          const snapshot={...detachedSystem(r,system,levels,notes),
            abilityDamage:{...zeros},abilityDrain:{...zeros},negativeLevels:{temp:0,permanent:0},
            masterLink:null,activePolymorph:null,timed:{entries:[]},
            ...(Object.keys(knownHP).length && {hp:knownHP})};
          data.delta={_id:id,system:snapshot,items:[],effects:[]};
          notes.push("原型另行关联，独立棋子按旧卡快照恢复，不继承目标职业构筑和武器方案；请核对缺失字段。");
        } else if (r.actor?.offline) {
          if (!prototype || !p.origin?.offline) throw new Error("独立棋子缺少同源快照，需核对");
          const hp=tokenHealth(r,p.origin,p.mapping.health);
          const fieldNotes:string[]=[];
          const {hp:baseHP,...base}=actorSystem(p.origin,{action:"fixed"},[],undefined,{defense:coreOrigin?.defenseArray});
          const {hp:tokenHP,...system}=actorSystem(r.actor,{action:"fixed",health:p.mapping.health},[],undefined,
            {defense:core?.defenseArray??coreOrigin?.defenseArray,levels,fieldNotes});
          const patch=tokenFields(r,base,system,prototype,hp,p.origin,levels,notes);
          if (patch.build===null || (prototype.mapping.action!=="build" && core?.negativeLevels) ||
              patch.attack || patch.battle || patch.initiative!==undefined ||
              patch.manualSkills || patch.defenses && Object.hasOwn(patch.defenses,"maneuver")) notes.push(...fieldNotes);
          if (core) {
            patchCore(patch,core);
            // Legacy numeric guards and new array guards are additive fallbacks in the target.
            if (core.defenseArray && coreOrigin?.defenseArray) {
              const {dr,energy}=core.defenseArray,old=coreOrigin.defenseArray;
              if (!dr.some(d=>d.requires.length===0) && old.dr.some(d=>d.requires.length===0) &&
                  p.origin.offline.dr && r.actor.offline.dr===null) patch.dr=0;
              const legacy=patch.energy as Target|undefined;
              const cleared:Target={};
              for (const prior of old.energy) {
                const cur=energy.find(e=>e.type===prior.type);
                const oldNumeric=p.origin.offline.energy[prior.type],newNumeric=r.actor.offline.energy[prior.type];
                if (!oldNumeric) continue;
                const clear={...(oldNumeric.resistance && !newNumeric?.resistance && !cur?.resistance && {resistance:0}),
                  ...(oldNumeric.immune && !newNumeric?.immune && !cur?.immune && {immune:false})};
                if (Object.keys(clear).length) cleared[prior.type]={...(legacy?.[prior.type] as Target|undefined),...clear};
              }
              if (Object.keys(cleared).length) patch.energy={...legacy,...cleared};
            }
          }
          if (hp.max!==undefined && levels) hp.max=maximumWithLevels(hp.max,levels);
          if (Object.keys(hp).length) patch.hp=hp;
          Object.assign(patch,tokenHD);
          if (Object.keys(patch).length) data.delta={_id:id,system:patch};
          if (p.mapping.health) notes.push("独立棋子按 GM 确认的生命值导入");
          else notes.push("只覆盖已知差异；未核定的生命字段继承原型");
        } else if (r.actor && (!prototype?.row.actor || !coreOrigin && !core && !token.overrides)) {
          const system=actorSystem(r.actor,{action:"fixed"},notes,core);
          data.delta={_id:id,system:detachedSystem(r,{...system,...tokenHD},levels,notes),items:[],effects:[]};
        } else {
          const patch:Target={};
          if (r.actor && prototype?.row.actor) {
            const fieldNotes:string[]=[];
            const {hp:baseHP,...base}=actorSystem(prototype.row.actor,{action:"fixed"},[],undefined,{levels:coreOrigin?.negativeLevels});
            const {hp:tokenHP,...system}=actorSystem(r.actor,{action:"fixed"},[],undefined,{levels,fieldNotes});
            const hp=onlineTokenHealth(r);
            Object.assign(patch,tokenFields(r,base,system,prototype,hp,prototype.row.actor,levels,notes));
            if (patch.manualSkills) notes.push(...fieldNotes);
            if (hp.max!==undefined && levels) hp.max=maximumWithLevels(hp.max,levels);
            if (Object.keys(hp).length) patch.hp=hp;
          }
          if (core) patchCore(patch,core);
          Object.assign(patch,tokenHD);
          if (Object.keys(patch).length) data.delta={_id:id,system:patch};
        }
        if (tokenHD.creature?.level===0) notes.push(unknownHDNote);
        if (core?.negativeLevels) notes.push("独立负向等级单独恢复；未确认的 HP 差异继承原型，请核对");
        notes.push(`独立棋子核对：${token.changed.join(", ")||"继承"}`);
      }
      break;
    }
    case "JournalEntry":
      data.pages=r.pages?.map(page=>{
        const key=page.uuid.split(".").at(-1);
        const valid=key && /^[a-zA-Z0-9]{16}$/.test(key);
        if (!valid) notes.push("旧页 ID 不规范，已交由新系统生成");
        const src=resolved(page.img,media);
        const common={...(valid&&{_id:key}),name:page.name};
        if (src && !page.text.trim() && /\.(a?png|webp|gif|jpe?g|avif|svg)$/i.test(src)) return {...common,type:"image",src};
        return {...common,type:"text",
          text:{content:richText(`${page.text}${src && page.img?`\n[media:${page.img.replaceAll("]","%5D")}]`:""}`,links,media,page.formatted)}};
      })??[];
      break;
    case "RollTable":
      data.formula=/^\d{1,4}d\d{1,6}(?:\s*[+-]\s*\d{1,6})?$/i.test(r.body??"")?r.body:`1d${Math.max(1,...(r.results??[]).map(t=>t.high))}`;
      data.results=r.results?.map(v=>{
        const uuid=v.ref && links.get(v.ref);
        const weight=Math.max(1,Math.round(v.weight));
        if (weight!==v.weight) notes.push(`权重 ${v.weight} → ${weight}`);
        return {name:literal(v.name).slice(0,250),description:richText(v.description||v.name,links,media),
          range:[v.low,v.high],weight,type:uuid?"document":"text",...(uuid&&{documentUuid:uuid})};
      })??[];
      break;
    case "Playlist":
      data.sounds=r.sounds?.flatMap(s=>{
        const path=resolved(s.path,media);
        if (!path) { notes.push(`未找到音源：${s.name}`);return []; }
        return [{...s,path,playing:false}];
      })??[];
      break;
    case "ChatMessage": {
      const m=r.message!;
      if (m.private) throw new Error("私聊必须走专用归档");
      data.name=`[PF1] ${new Date(m.at).toISOString()} · ${m.author}`;
      data.ownership={default:2};
      data.pages=[{name:"History",type:"text",text:{content:`<pre>${literal([m.author,new Date(m.at).toISOString(),r.body,...m.rolls].join("\n"))}</pre>`}}];
      break;
    }
    default: throw new Error("仅隔离报告");
  }
  return data;
}
