import { character, cn, type Actor } from "../character/actor";
import { casting } from "../character/daily";
import { drainedLevels } from "../character/stature";
import { levelPenalty, warded } from "../depth/rules";
import { injuredCL, wounds } from "../depth/wounds";
import { classPools, creatureSchema } from "../content/character";
import { actorLocale } from "../content/actor-locale";
import { normalize } from "../content/catalog";
import { decision, readPolicy } from "../governance/policy";
import { listed, packEntry, visibleSource, type Extension } from "../governance/registry";
import { scope } from "../lab/authority";
import { LabError } from "../lab/settlement";
import { digest } from "../lab/stamp";
import { lookupArt } from "../sdk/display";
import { available, slotKey } from "../spells/books";
import { allSpells } from "../spells/catalog";
import { text, tr } from "../spells/display";
import type { Book } from "../spells/schema";
import { alignments, type Cast, type Creature, type Entry, type Menu, type Mode, type Options } from "./contract";
import { readTemplate, variantSummary } from "./bestiary";
import { adjustedVariant } from "./variants";
import { wildKey } from "./batches";
import { examples, samplePack, sampleRefs } from "./library";
import { opposed, quantity, smiteHint, summonDefenses, templateFor, type Template } from "./mechanics";
import { shapeFor } from "./shapes";
import { candidateSnapshot, freshCandidateActor, readableCandidateActor, readableCandidatePack } from "./candidates";

export const say=(zh:string,en:string)=>cn()?zh:en;
export const enabled=()=>game.settings.get(scope,"formsSummons")===true;
export function eligibleOrigin(a:Actor,t:LabToken) {
  return a.type==="character" && !a.isToken && !a.system.secret && !a.prototypeToken.hidden &&
    a.system.venue==="none" && t.actorLink && !t.hidden && t.actor===a && t.parent===game.scenes.active;
}
const modes:Record<string,Mode>={"summon-monster":"monster","summon-natures-ally":"ally",
  "beast-shape":"beast","elemental-body":"elemental","plant-shape":"plant","form-of-the-dragon":"dragon"};
export function family(id:string) {
  if (id==="alter-self") return {mode:"alter" as const,tier:1};
  const match=/^(.+)-(i|ii|iii|3|iv|v|vi|vii|viii|ix)$/.exec(id);
  if (!match || !Object.hasOwn(modes,match[1])) return;
  return {mode:modes[match[1]],tier:["","i","ii","iii","iv","v","vi","vii","viii","ix"].indexOf(match[2]==="3"?"iii":match[2])};
}
export const summoning=(c:Cast)=>c.mode==="monster" || c.mode==="ally";
export type Offer=Cast & {spell?:string;level:number;book:Book;free?:boolean};
function hasFeat(a:Actor,user:LabUser,id:string,check=decision(undefined,undefined,user)) {
  return !check({contentId:id}).reason && (!!a.system.build?.steps.some(s=>s.feats.includes(id)) || [...a.items??[]].some(i=>{
    const ref=i.system;
    return i.type==="feat" && ref.enabled!==false && i.visible && i.testUserPermission(user,"OBSERVER") &&
      (ref.contentId===id || id==="superiorSummoning" && ref.contentId?.endsWith("--superior-summoning")) &&
      !check(ref).reason && visibleSource(ref,check,user);
  }));
}
export function canCastInForm(a:Actor,user=game.user,natural?:boolean) {
  const active=a.system.activePolymorph;
  return !active || active.source.startsWith("alter:") && active.mechanics?.meld===false ||
    active.source.startsWith("wild:") && (natural??hasFeat(a,user,"naturalSpell"));
}
export function abilities(a:Actor,user:LabUser,reserved?:string) {
  const check=decision(undefined,undefined,user),d=a.system.build?character(a):undefined;
  const has=(id:string)=>hasFeat(a,user,id,check);
  const augment=has("augmentSummoning"),natural=has("naturalSpell"),superior=has("superiorSummoning");
  const alignment=alignments.find(v=>v===a.getFlag(scope,"alignment"));
  const casts:Offer[]=[];
  const active=a.system.activePolymorph;
  for (const s of allSpells) {
    const spec=family(s.id);
    if (!spec) continue;
    for (const {book,level} of s.bindings) {
      const original=a.system.spellSlots[slotKey(book,level)];
      const row=reserved && original?{...original,spent:original.spent.filter(s=>s.id!==reserved)}:original;
      if (!row && !d?.levels[book]) continue;
      const drain=warded(a)?0:drainedLevels(a);
      const stats=d?casting(d,book,level,drain):undefined;
      const cl=stats?.cl??injuredCL(a.system.battle.level-levelPenalty(a)-drain,wounds(a).penalty);
      const reason=check({contentId:s.id}).reason || check({contentId:`class-${book}`}).reason ||
        (!d && !["monster","ally"].includes(spec.mode)?say("需要正式角色属性","Requires a built character"):undefined) ||
        (cl<1 || (stats?!stats.unlocked:cl<2*level-1)?say("施法等级不足","Caster level too low"):
        !available(row,book,s)?say("未准备、未知或已用完","Not prepared, unknown or spent"):
        active && (!canCastInForm(a,user,natural) || !["monster","ally"].includes(spec.mode))?
          say("先恢复原形或取得自然施法","Restore form or acquire Natural Spell"):undefined);
      casts.push({...spec,book,level,spell:s.id,id:`${book}:${s.id}`,cl,reason,
        label:`${tr(book)} ${level} · ${text(s).name} · CL ${cl}`});
    }
  }
  if (d?.levels.druid) {
    const pool=classPools(a,d).find(p=>p.key===wildKey);
    const left=a.system.extensions.pools[wildKey];
    const reason=check({contentId:"class-druid"}).reason || (active?say("请先恢复原形","Restore form first"):
      !pool?.available?say("需德鲁伊 4 级、自然变身及职业条目","Requires druid 4, wild shape and class item"):
      !pool.atWill && (!left || left.spent>=left.max)?say("次数已用完","Uses exhausted"):undefined);
    casts.unshift({id:"wild",label:say("自然变身","Wild shape")+` · ${d.levels.druid}`,book:"druid",
      mode:"wild",tier:d.levels.druid,cl:d.levels.druid,level:0,free:pool?.atWill,reason});
  }
  return {augment,natural,superior,alignment,casts,profiles:a.system.loadout?.profiles?.length??0};
}
export type Powers=ReturnType<typeof abilities>;
function templateDefenseReason(c:Creature,template?:Template) {
  if (!template) return;
  const plan=summonDefenses(c,template);
  if ("blocking" in plan) return plan.blocking==="dr"?
    say("叠加模板后伤害减免超过 16 种，须由 GM 手裁","Template would exceed 16 distinct DR entries; manual GM ruling required"):
    say("无法完整表示叠加模板后的防护，须由 GM 手裁","Template defenses cannot be represented in full; manual GM ruling required");
}
export function evaluate(c:Creature,cast:Offer,p:Powers,opt:Options) {
  const rank=cast.mode==="monster"?c.monster:cast.mode==="ally"?c.ally:undefined;
  const formula=rank && quantity(cast.tier,rank);
  const form=shapeFor(c,cast.mode,cast.tier);
  const template=cast.mode==="monster" && c.template?templateFor(p.alignment??"n",opt.template):undefined;
  const reason=cast.reason || (!formula && !form?say("不在该档位或形态范围内","Ineligible tier or form"):
    form && !form.meld && form.attacks.length+p.profiles>20?say("保留装备后攻击方案超过 20 项","More than 20 attack profiles with retained gear"):
    formula && (cast.book==="cleric" || template) && !p.alignment?say("请 GM 登记阵营","GM must set alignment"):
    template && opt.template!=="auto" && template!==opt.template?say("模板与阵营冲突","Incompatible template"):
    formula && cast.book==="cleric" && p.alignment && opposed(p.alignment,[...c.subtypes,...(template?[template==="celestial"?"good":"evil"]:[])])?
      say("牧师不能召唤对立阵营","Opposed cleric alignment"):
    c.aquatic && !opt.water?say("需确认水生环境","Confirm aquatic environment"):formula?templateDefenseReason(c,template):undefined);
  const model=form??c;
  const detail=[c.size,form?`STR ${form.str} / DEX ${form.dex} / CON ${form.con} · ${say("天生护甲","Natural AC")} +${form.armor}`:
    `HP ${c.hp+(p.augment && opt.augment?2*c.hd:0)} · AC ${c.ac} · ${formula??"—"} ${template??""}`,
    c.entry?.variant?variantSummary(adjustedVariant(c.entry.variant,p.augment && opt.augment)):"",
    `${model.speed} ft`,...model.senses,...model.attacks.map(v=>`${v.number}× ${v.name} ${v.count}d${v.faces}`),
    template?smiteHint(template,cn()):"",form?.meld?say("普通武器与护甲融合","Arms and armor meld"):""].filter(Boolean).join(" · ");
  const warning=c.aquatic?say("仅限适宜水域","Suitable water only"):cast.mode==="wild" && !p.natural?
    say("无自然施法，变身后不能常规施法","No Natural Spell in wild shape"):undefined;
  return {formula,form,template,reason,detail,warning};
}

type Source={c:Creature;id:string;local?:string;reason?:string;modes?:Set<Mode>};
function supportedModes(c:Creature) {
  const modes=new Set<Mode>();
  if (c.monster) modes.add("monster");
  if (c.ally) modes.add("ally");
  for (const [mode,tier] of [["beast",4],["plant",3],["elemental",4],["dragon",3],["alter",1],["wild",20]] as const)
    if (shapeFor(c,mode,tier)) modes.add(mode);
  return modes;
}
const selections=new WeakMap<LabUser,{entry:string;verify?:()=>void}>();
// The executor already reads sources under the turn writer. Scope the requested
// row to that invocation, so it can re-read the one original rather than every pack.
export async function withLiveFormSource<T>(user:LabUser,entry:string,run:(verify:()=>void)=>Promise<T>) {
  if (selections.has(user)) throw new LabError("Conflict");
  const selection:{entry:string;verify?:()=>void}={entry};
  selections.set(user,selection);
  try {return await run(()=>selection.verify?.());}
  finally {selections.delete(user);}
}
function formCandidate(doc:Actor,pack:LabPack,user:LabUser) {
  const s=doc.system,proto=doc.prototypeToken;
  if (!readableCandidateActor(doc,user) || doc.type!=="npc" || s.secret!==false || s.bond || s.masterLink || s.venue!=="none" ||
      !(proto?.hidden===false || proto?.hidden===undefined && proto?.schema?.has("hidden")===false)) return;
  const ref=creatureSchema.safeParse(s.creature),source=packEntry(pack.collection,doc.id);
  if (!ref.success || !ref.data.contentId ||
      (source?source.type!=="npc" || source.contentId!==ref.data.contentId || ref.data.sourcePack && source.sourcePack!==ref.data.sourcePack:
        ref.data.sourcePack || !pack.collection.startsWith("world."))) return;
  const template=readTemplate(doc.getFlag(scope,"formTemplate"),ref.data.contentId);
  if (template) return {pack:pack.collection,id:doc.id,template,ref:ref.data,source};
}
async function formDocuments(pack:LabPack,user:LabUser,ids:string[]) {
  const docs:Actor[]=[];
  if (pack.getDocuments && ids.length>1) {
    const byId=new Map<string,Actor>();
    for (let offset=0;offset<ids.length;offset+=100) {
      if (!readableCandidatePack(pack,user)) throw new LabError("Conflict");
      for (const doc of await pack.getDocuments({_id__in:ids.slice(offset,offset+100)})) byId.set(doc.id,doc);
    }
    for (const id of ids) {
      const doc=byId.get(id);
      if (doc) docs.push(doc);
    }
  } else for (const id of ids) {
    if (!readableCandidatePack(pack,user)) throw new LabError("Conflict");
    const doc=await pack.getDocument(id);
    if (doc && doc.id===id && "prototypeToken" in doc) docs.push(doc);
  }
  return docs;
}
export async function sourceSnapshot(user:LabUser,entry?:string,freshAll=false) {
  const policy=readPolicy(),check=decision(policy,undefined,user);
  const rows:Source[]=[];
  const disabled=new Set([...policy.disabledPacks,...policy.bans.filter(b=>b.kind==="pack").map(b=>b.id)]);
  const snapshot=candidateSnapshot(user,policy);
  const [collection,key]=entry?.split(":")??[];
  const original=collection && collection!==samplePack?snapshot.packs.find(p=>p.collection===collection):undefined;
  if (collection && collection!==samplePack && (!original || !/^[A-Za-z0-9]{16}$/.test(key))) throw new LabError("Blocked");
  // Populate every readable index before resolving documents or replacements.
  const locators=new Map<LabPack,string[]>();
  for (const pack of snapshot.packs) {
    const read=async()=>[...await pack.getIndex({fields:["type"]})].filter(row=>!row.type || row.type==="npc").map(row=>row._id);
    locators.set(pack,await (freshAll?read():snapshot.load(pack,"forms-index",read)));
  }
  snapshot.verify();
  const documents=new Map<LabPack,{doc:Actor;row:NonNullable<ReturnType<typeof formCandidate>>}[]>();
  for (const [pack,ids] of locators) {
    const read=async()=>(await formDocuments(pack,user,ids)).flatMap(doc=>{
      const row=formCandidate(doc,pack,user);
      return row?[{doc,row}]:[];
    });
    documents.set(pack,await (freshAll?read():snapshot.load(pack,"forms",read)));
  }
  const live=original && await freshCandidateActor(original,key,user);
  snapshot.verify();
  const originalProof=live && original && formCandidate(live,original,user);
  const signed=originalProof && digest(originalProof);
  const verify=()=>{
    snapshot.verify();
    if (live && original && (!signed || digest(formCandidate(live,original,user)??null)!==signed ||
        original.index && !original.index.has(live.id))) throw new LabError("Conflict");
  };
  const allowed=new Set<Extension>();
  const candidates=[];
  for (const [pack,docs] of documents) {
    for (const {doc,row} of docs) {
      if (live && pack===original && live.id===doc.id || pack.index && !pack.index.has(doc.id) ||
          !readableCandidateActor(doc,user)) continue;
      if (row.source) allowed.add(row.source);
      candidates.push(row);
    }
  }
  if (originalProof) {
    if (originalProof.source) allowed.add(originalProof.source);
    candidates.push(originalProof);
  }
  // Follow replacement ancestry before filtering out the intermediate pack.
  const remaining=new Map(examples.map(c=>[normalize(c.name),{modes:supportedModes(c),packs:new Map([[samplePack,0]])}]));
  for (const {template,source} of [...candidates].sort((a,b)=>(a.source?.priority??0)-(b.source?.priority??0))) {
    const sample=remaining.get(normalize(template.name));
    if (!sample || !source || !source.replacesPacks.some(k=>(sample.packs.get(k)??Infinity)<source.priority)) continue;
    sample.packs.set(source.sourcePack,source.priority);
    if (disabled.has(source.sourcePack)) {
      if (policy.bans.some(b=>b.kind==="content" && b.id===source.contentId)) sample.modes.clear();
      continue;
    }
    // A book or entry ban must not be bypassed via a differently keyed sample.
    if (check(source).reason) sample.modes.clear();
    else for (const {c} of template.rows) for (const mode of supportedModes(c)) sample.modes.delete(mode);
  }
  for (const {pack,id,template,ref,source} of candidates) {
    if (source && disabled.has(source.sourcePack) && remaining.get(normalize(template.name))?.packs.has(source.sourcePack)) continue;
    if (!listed(pack,id,ref,check,user,e=>allowed.has(e))) continue;
    const reason=check(source??ref).reason;
    const label=actorLocale(pack,id);
    for (const {key,c,suffix} of template.rows) {
      const local=label?.displayName??label?.name??(cn()?source?.cn.name:undefined);
      rows.push({c,id:`${pack}:${id}${key?`:${key}`:""}`,local:suffix?`${local??c.name} (${suffix})`:local,reason});
    }
  }
  for (const [i,c] of examples.entries()) {
    const {modes,packs}=remaining.get(normalize(c.name))!;
    if (modes.size) rows.push({c,id:`${samplePack}:${c.contentId}`,reason:check(sampleRefs[i]).reason,
      ...(packs.size>1 && {modes})});
  }
  snapshot.verify();
  return {rows,verify};
}
export async function sources(user:LabUser):Promise<Source[]> {
  const selection=selections.get(user);
  // An unscoped caller has not identified an original to refresh selectively.
  const result=await sourceSnapshot(user,selection?.entry,!selection);
  if (selection) selection.verify=result.verify;
  return result.rows;
}
export function artwork(c:Creature) {
  const art=lookupArt({contentId:c.contentId,name:c.name});
  return {texture:art?.token??c.img,portrait:art?.portrait??art?.token??c.img};
}
export function createMenu(p:Powers,rows:Source[]):Menu {
  const labels=rows.map(({c,local,id})=>({id,label:local??(cn()?c.cn:c.name),img:artwork(c).texture,
    terms:[c.name,c.cn,c.contentId,c.category,local].join(" ")}));
  return {...p,rows(id,opt):Entry[]{
    const cast=p.casts.find(v=>v.id===id);
    if (!cast) return [];
    return rows.flatMap(({c,reason,modes},i)=>{
      if (modes && !modes.has(cast.mode)) return [];
      if (c.entry && (cast.mode==="wild"?!["beast","plant","elemental"].includes(c.entry.mode):c.entry.mode!==cast.mode)) return [];
      const v=evaluate(c,cast,p,opt);
      return [{...labels[i],detail:v.detail,reason:reason||v.reason,warning:v.warning}];
    });
  }};
}
export function fingerprint(c:Creature,cast:Offer,p:Powers) {
  return digest([c,cast.id,cast.cl,cast.tier,p.augment,p.superior,p.natural,p.alignment]);
}
