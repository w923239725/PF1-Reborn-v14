import { character, cn, type Actor } from "../character/actor";
import { casting } from "../character/daily";
import { drainedLevels } from "../character/stature";
import { levelPenalty, warded } from "../depth/rules";
import { classPools, creatureSchema } from "../content/character";
import { actorLocale } from "../content/actor-locale";
import { normalize } from "../content/catalog";
import { decision, readPolicy } from "../governance/policy";
import { currentEntry, listed, packEntry, visibleSource } from "../governance/registry";
import { scope } from "../lab/authority";
import { LabError } from "../lab/settlement";
import { digest } from "../lab/stamp";
import { lookupArt } from "../sdk/display";
import { available, slotKey } from "../spells/books";
import { allSpells } from "../spells/catalog";
import { text, tr } from "../spells/display";
import type { Book } from "../spells/schema";
import { alignments, creature, type Cast, type Creature, type Entry, type Menu, type Mode, type Options } from "./contract";
import { wildKey } from "./batches";
import { examples, samplePack, sampleRefs } from "./library";
import { opposed, quantity, templateFor } from "./mechanics";
import { shapeFor } from "./shapes";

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
export function abilities(a:Actor,user:LabUser,reserved?:string) {
  const check=decision(),d=a.system.build?character(a):undefined;
  const has=(id:string)=>!check({contentId:id}).reason && (d?.taken.includes(id) || [...a.items].some(i=>{
    const ref=i.system;
    return i.type==="feat" && ref.enabled!==false && i.visible && i.testUserPermission(user,"OBSERVER") &&
      (ref.contentId===id || id==="superiorSummoning" && ref.contentId?.endsWith("--superior-summoning")) &&
      !check(ref).reason && visibleSource(ref,check);
  }));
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
      const stats=d?casting(d,book,level):undefined;
      const cl=(stats?.cl??a.system.battle.level-levelPenalty(a))-(warded(a)?0:drainedLevels(a));
      const reason=check({contentId:s.id}).reason || check({contentId:`class-${book}`}).reason ||
        (!d && !["monster","ally"].includes(spec.mode)?say("需要正式角色属性","Requires a built character"):undefined) ||
        (cl<1 || (stats?!stats.unlocked:cl<2*level-1)?say("施法等级不足","Caster level too low"):
        !available(row,book,s)?say("未准备、未知或已用完","Not prepared, unknown or spent"):
        active && !(active.source.startsWith("wild:") && natural && ["monster","ally"].includes(spec.mode))?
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
  return {augment,natural,superior,alignment,casts};
}
export type Powers=ReturnType<typeof abilities>;
export function evaluate(c:Creature,cast:Offer,p:Powers,opt:Options) {
  const rank=cast.mode==="monster"?c.monster:cast.mode==="ally"?c.ally:undefined;
  const formula=rank && quantity(cast.tier,rank);
  const form=shapeFor(c,cast.mode,cast.tier);
  const template:ReturnType<typeof templateFor>|undefined=cast.mode==="monster" && c.template?templateFor(p.alignment??"n",opt.template):undefined;
  const reason=cast.reason || (!formula && !form?say("不在该档位或形态范围内","Ineligible tier or form"):
    formula && (cast.book==="cleric" || template) && !p.alignment?say("请 GM 登记阵营","GM must set alignment"):
    template && opt.template!=="auto" && template!==opt.template?say("模板与阵营冲突","Incompatible template"):
    formula && cast.book==="cleric" && p.alignment && opposed(p.alignment,[...c.subtypes,...(template?[template==="celestial"?"good":"evil"]:[])])?
      say("牧师不能召唤对立阵营","Opposed cleric alignment"):
    c.aquatic && !opt.water?say("需确认水生环境","Confirm aquatic environment"):undefined);
  const model=form??c;
  const detail=[c.size,form?`STR ${form.str} / DEX ${form.dex} / CON ${form.con} · ${say("天生护甲","Natural AC")} +${form.armor}`:
    `HP ${c.hp+(p.augment && opt.augment?2*c.hd:0)} · AC ${c.ac} · ${formula??"—"} ${template??""}`,
    `${model.speed} ft`,...model.senses,...model.attacks.map(v=>`${v.number}× ${v.name} ${v.count}d${v.faces}`),
    form?.meld?say("普通武器与护甲融合","Arms and armor meld"):""].filter(Boolean).join(" · ");
  const warning=c.aquatic?say("仅限适宜水域","Suitable water only"):cast.mode==="wild" && !p.natural?
    say("无自然施法，变身后不能常规施法","No Natural Spell in wild shape"):undefined;
  return {formula,form,template,reason,detail,warning};
}

type Source={c:Creature;id:string;local?:string;reason?:string};
export async function sources(user:LabUser):Promise<Source[]> {
  const policy=readPolicy(),check=decision(policy);
  const rows:Source[]=[],shadow=new Set<string>();
  for (const pack of game.packs) {
    const readable=()=>game.packs.get(pack.collection)===pack && pack.visible &&
      pack.testUserPermission(game.user,"OBSERVER") && pack.testUserPermission(user,"OBSERVER");
    if (pack.documentName!=="Actor" || !readable()) continue;
    const index=await pack.getIndex({fields:["system.creature","system.venue","system.bond.master","system.masterLink.master",
      "system.secret","prototypeToken.hidden",`flags.${scope}.formTemplate`]});
    if (!readable()) throw new LabError("Conflict");
    for (const row of index) {
      const s=row.system;
      if (row.type!=="npc" || s?.secret!==false || row.prototypeToken?.hidden || s.bond?.master ||
          s.masterLink?.master || s.venue!=="none" || !listed(pack.collection,row._id,s.creature,check)) continue;
      const ref=creatureSchema.safeParse(s.creature),source=packEntry(pack.collection,row._id);
      const data=creature.safeParse(row.flags?.[scope]?.formTemplate);
      if (!ref.success || !data.success || ref.data.contentId!==data.data.contentId ||
          !source && (ref.data.sourcePack || !pack.collection.startsWith("world.")) ||
          source && !currentEntry(source,check,user)) continue;
      if (row.prototypeToken?.hidden===undefined) {
        const doc=await pack.getDocument(row._id);
        if (!doc || !("prototypeToken" in doc) || !readable() || !doc.testUserPermission(user,"OBSERVER") ||
            doc.type!=="npc" || doc.system.secret!==false || doc.system.bond || doc.system.masterLink || doc.system.venue!=="none" ||
            !(doc.prototypeToken.hidden===false || doc.prototypeToken.hidden===undefined && doc.prototypeToken.schema?.has("hidden")===false) ||
            doc.system.creature?.contentId!==data.data.contentId) continue;
      }
      const c=data.data;
      const reason=check(source??ref.data).reason;
      if (!reason && source && source.priority>0 && source.replacesPacks.includes(samplePack)) shadow.add(normalize(c.name));
      const label=actorLocale(pack.collection,row._id);
      rows.push({c,id:`${pack.collection}:${row._id}`,local:label?.displayName??label?.name,reason});
    }
  }
  if (JSON.stringify(policy)!==JSON.stringify(readPolicy())) throw new LabError("Conflict");
  for (const [i,c] of examples.entries()) if (!shadow.has(normalize(c.name)))
    rows.push({c,id:`${samplePack}:${c.contentId}`,reason:check(sampleRefs[i]).reason});
  return rows;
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
    return rows.map(({c,reason},i)=>{
      const v=evaluate(c,cast,p,opt);
      return {...labels[i],detail:v.detail,reason:reason||v.reason,warning:v.warning};
    });
  }};
}
export function fingerprint(c:Creature,cast:Offer,p:Powers) {
  return digest([c,cast.id,cast.cl,cast.tier,p.augment,p.superior,p.natural,p.alignment]);
}
