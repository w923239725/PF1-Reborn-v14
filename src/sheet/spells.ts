import { casting, castingAbility, manualCastingLevel } from "../character/daily";
import { baseSlots } from "../character/progression";
import { mod } from "../character/rules";
import { drainedLevels } from "../character/stature";
import icons from "../content/icons.json";
import { naturalName } from "../content/natural";
import { searchNames } from "../content/view";
import { damagePenalty, levelPenalty, warded } from "../depth/rules";
import { injuredCL, wounds } from "../depth/wounds";
import { decision } from "../governance/policy";
import { LabError } from "../lab/settlement";
import { available, slotKey, spontaneous, type Slot } from "../spells/books";
import { liveSpells } from "../spells/catalog";
import { canReprepare } from "../spells/configure";
import { tr } from "../spells/display";
import type { CastPlan, Meta } from "../spells/meta-contract";
import { metaAvailable, planSpell, restrictedUsed, sameMeta } from "../spells/metamagic";
import { classes, type Book, type SpellDefinition } from "../spells/schema";
import type { Cell, Cells, SheetContext, SheetGroup, SheetRow, WidgetData, WidgetDef } from "./contract";
import { armorFailure } from "./inventory";
import { spellActions, type SpellActions } from "./spell-actions";
import { details, ranges } from "./spell-details";
import { room, spellReference } from "./spell-preparation";

export const spellDefs:readonly WidgetDef[]=[{
  id:"spellbook-rings",cn:"法术书",en:"Spellbooks",
  fields:[["cl","施法者等级","Caster level"],["concentration","专注","Concentration"],["asf","奥术失败率","ASF"],
    ["close","近距","Close"],["medium","中距","Medium"],["long","远距","Long"],
    ["casting","施法","Casting"],["configure","配置","Configure"],["search","查找法术","Find spell"],
    ["circle","环级","Circle"],["preparedOnly","仅已准备","Prepared only"],["hideEmpty","隐藏空环","Hide empty"]],
  tools:[["settings","配置本环","Configure circle"],["add","搜索添加","Browse & add"]],
  columns:[["name","法术","Spell"],["count","剩余 / 准备","Left / Prepared"],["decrease","减","Reduce"],["increase","增","Prepare"],
    ["cast","施放","Cast"],["time","施法时间","Casting time"],["components","成分","Components"],["range","距离","Range"],
    ["save","豁免","Save"],["sr","法抗","SR"],["school","学派","School"],["summary","摘要","Summary"]]
}];

const levels=Array.from({length:10},(_,level)=>level);
const signed=(n:number)=>n<0?String(n):`+${n}`;
const filters=new WeakMap<SheetContext["actor"],{viewer:LabUser;search:string;circle:string;preparedOnly:boolean;hideEmpty:boolean}>();
function controls(ctx:SheetContext) {
  const {actor,viewer,say}=ctx;
  const prior=filters.get(actor);
  const prefs=prior?.viewer===viewer?prior:{viewer,search:"",circle:"",preparedOnly:false,hideEmpty:false};
  filters.set(actor,prefs);
  function change(update:()=>void) {
    ctx.verify();
    update();
    ctx.refresh();
  }
  const toggle=(key:"preparedOnly"|"hideEmpty"):Cell=>({
    text:prefs[key]?say("开","On"):say("关","Off"),active:prefs[key],run:()=>change(()=>{prefs[key]=!prefs[key];})
  });
  const fields:Cells={
    search:{text:prefs.search,input:"text",value:prefs.search,run:v=>change(()=>{prefs.search=(v??"").slice(0,100);})},
    circle:{text:prefs.circle,input:"select",value:prefs.circle,options:[{value:"",label:say("全部","All")},
      ...levels.map(n=>({value:String(n),label:String(n)}))],run:v=>change(()=>{
      if (v===undefined || !/^\d?$/.test(v)) throw new LabError("Invalid");
      prefs.circle=v;
    })},
    preparedOnly:toggle("preparedOnly"),hideEmpty:toggle("hideEmpty")
  };
  return {...prefs,fields,match:searchNames(prefs.search)};
}

function bookStats(ctx:SheetContext,book:Book,asf:number|null,drain:number,actions:SpellActions) {
  const {actor,hero,say}=ctx,s=actor.system,key=castingAbility[book],score=s.npcScores?.[key];
  const modifier=hero?hero.mods[key]:score==null?null:mod(Math.max(0,score-(s.abilityDrain?.[key]??0)))-damagePenalty(s,key);
  const base=hero?casting(hero,book,0,drain).cl:injuredCL(s.battle?.level-levelPenalty(actor)-drain,wounds(actor).penalty);
  const cl=Number.isSafeInteger(base) && base>0?base:null;
  const ability=key.toUpperCase(),name=tr(book),manual=say("手裁","Manual");
  const title=`${name} · CL ${cl??"—"}`;
  const arcane=book==="bard" || book==="sorcerer" || book==="wizard";
  function roll(label:string,bonus:number|null,detail:string):Cell {
    const run=ctx.editable && bonus!==null?()=>{
      actions.verify(book);
      return ctx.roll(`${name} · ${label}`,bonus,detail);
    }:undefined;
    return {text:bonus===null?manual:signed(bonus),detail,run};
  }
  const d=ranges(cl),feet=(n?:number)=>({text:n?`${n} ${say("尺","ft")}`:"—"});
  const fields:Cells={
    cl:roll(say("施法者等级检定","Caster level check"),cl,
      `${title} · ${say("过法抗等检定；额外修正手裁","SR and other CL checks; apply other modifiers manually")}`),
    concentration:roll(say("专注","Concentration"),cl && modifier!==null?cl+modifier:null,
      `CL ${cl??"—"} + ${ability} (${modifier===null?manual:signed(modifier)})`),
    asf:{text:!arcane?"—":asf===null?manual:`${asf}%`,detail:arcane?
      say("装备基础值；姿势成分、吟游诗人轻甲等例外手裁","Equipment baseline; review somatic components and exceptions such as bard light armor"):undefined},
    close:feet(d?.close),medium:feet(d?.medium),long:feet(d?.long),
    casting:{text:[ability,arcane?say("奥术","Arcane"):say("神术","Divine"),
      spontaneous(book)?say("自发","Spontaneous"):say("准备","Prepared")].join(" · ")}
  };
  return {title,fields,cl};
}

interface Entry {spell:SpellDefinition;plan?:CastPlan;copies:number;known:boolean;special:boolean;used:number}
function entries(row:Slot,book:Book,level:number,visible:Map<string,SpellDefinition>,references:Set<string>) {
  const rows=new Map<string,Entry>();
  function add(id:string,meta?:Meta[]) {
    const spell=visible.get(id);
    if (!spell || !spell.bindings.some(b=>b.book===book && (meta || b.level===level))) return;
    const plan=meta?planSpell(spell,book,1,meta):undefined;
    if (plan && plan.level!==level) return;
    const key=`${id}:${plan?.meta.join("-")??""}`;
    if (rows.has(key)) return;
    rows.set(key,{spell,plan,known:!plan && !!row.known?.includes(id),special:!plan && row.special===id,
      copies:plan?(row.metamagic??[]).filter(p=>p.spell===id && sameMeta(p.meta,plan.meta)).length:
        row.prepared.filter(v=>v===id).length,
      used:level?row.spent.filter(p=>p.spell===id && sameMeta(p.meta,plan?.meta)).length:0});
  }
  if (spontaneous(book) && !row.known && row.capacity) for (const id of visible.keys()) add(id);
  for (const id of row.known??[]) add(id);
  for (const id of row.prepared) add(id);
  if (row.special) add(row.special);
  for (const p of row.metamagic??[]) add(p.spell,p.meta);
  for (const p of row.spent) if (level) add(p.spell,p.meta);
  if (!spontaneous(book)) for (const id of references) add(id);
  return [...rows.values()].sort((a,b)=>naturalName(a.spell.name,b.spell.name));
}

function circle(ctx:SheetContext,actions:SpellActions,book:Book,level:number,cl:number|null,drain:number,blocked:boolean,
  visible:Map<string,SpellDefinition>,references:Set<string>,filter:ReturnType<typeof controls>):SheetGroup {
  const {actor,hero,say}=ctx,key=slotKey(book,level),slots=actor.system.spellSlots,row=slots[key];
  const rule=hero && casting(hero,book,level,drain),free=spontaneous(book);
  const capacity=row?.capacity??rule?.capacity??0;
  const unlocked=rule?rule.unlocked:!!capacity;
  const dc=rule?.dc??actor.system.battle?.dc;
  const restricted=row && restrictedUsed(row);
  const used=level && row?row.spent.length-Number(!!restricted):0;
  const left=Math.max(0,capacity-used);
  const atWill=row && capacity && (free?!row.known || row.known.length:row.prepared.length || row.special);
  const badges=[`DC ${dc??"—"}`,`${say("每日","Daily")} ${level?left:atWill?"∞":"—"} / ${capacity}`];
  if (rule?.restricted || row?.special) badges.push(`${say("专用","Restricted")} +${Number(!!row?.special && !restricted)}/1`+
    (!row?.special?say(" 未准备"," empty"):""));
  if (!unlocked) {
    if (hero && hero.score[castingAbility[book]]<10+level) badges.push(say("属性不足","Low ability"));
    if (hero && baseSlots(book,hero.levels[book])[level]<0) badges.push(say("职业等级不足","Class level too low"));
    else badges.push(say("未解锁","Locked"));
  } else if (!free && row && room(row)>0) badges.push(say(`待准备 ${room(row)}`,`${room(row)} unprepared`));
  if (row && !canReprepare(actor,key,row)) badges.push(say("准备已锁定","Preparation locked"));
  const canEdit=actions.free && (ctx.gm || !actor.system.masterLink && !actor.system.bond) &&
    (!row || canReprepare(actor,key,row)) && (!hero || unlocked);
  const tools:Cells={settings:canEdit && !blocked?actions.config(book,level):undefined,
    add:ctx.editable && !blocked?{text:say("＋ 搜索添加","+ Browse"),run:()=>{
      ctx.verify();
      return ctx.browse("spell",book,level);
    }}:undefined};
  const rows:SheetRow[]=[];
  if (row) {
    const ids=new Set([...(row.known??[]),...row.prepared,...row.metamagic?.map(m=>m.spell)??[],...row.spent.map(s=>s.spell)]);
    if (row.special) ids.add(row.special);
    for (const id of ids) {
      if (!blocked && visible.has(id)) continue;
      const known=!!row.known?.includes(id),special=row.special===id;
      const prepared=row.prepared.filter(v=>v===id).length+(row.metamagic??[]).filter(m=>m.spell===id).length;
      const used=row.spent.filter(s=>s.spell===id).length;
      const tag=say("受限或来源不可用","Restricted or unavailable");
      rows.push({id:`history-${rows.length}`,cells:{
        name:{text:`${tag} #${rows.length+1}`,tone:"danger"},
        count:{text:[known && say("已知","Known"),special && say("专用","Restricted"),
          `${say("准备","Prepared")} ${prepared}`,`${say("已用","Spent")} ${used}`].filter(Boolean).join(" · ")},
        decrease:canReprepare(actor,key,row) && (known || special || prepared)?actions.clear(book,level,id):undefined
      }});
    }
  }
  if (blocked) return {id:key,book,title:say(`${level} 环`,`Circle ${level}`),summary:say("职业已禁用","Class disabled"),rows,open:!!rows.length};
  const castable=unlocked && !!cl && cl<=20 && (ctx.mode!=="free" || hero || manualCastingLevel(actor,book)!==null);
  if (row) for (const {spell:s,plan,copies,special,known,used} of entries(row,book,level,visible,references)) {
    if (filter.preparedOnly && !free && !copies && !special) continue;
    const cells=details(s,say,cl,plan);
    if (!filter.match([s.name,s.cn,cells.name?.text])) continue;
    const remaining=plan?metaAvailable(slots,book,s,plan.meta):available(row,book,s);
    const total=free?capacity:copies+Number(special);
    cells.name={...cells.name,text:cells.name!.text+(plan?` · ${plan.meta.map(tr).join(" + ")} (${plan.base} → ${level})`:""),
      image:icons.spell};
    cells.count={text:[`${remaining===Infinity?"∞":remaining} / ${total}`,known && say("已知","Known"),
      special && say("专用","Restricted"),used && `${say("已用","Used")} ${used}`].filter(Boolean).join(" · ")};
    if (!free && !plan && canEdit && unlocked) {
      if (copies>0) cells.decrease=actions.adjust(book,level,s,-1);
      if (room(row)>0 && (book!=="wizard" || !row.known || known)) cells.increase=actions.adjust(book,level,s,1);
    }
    const run=castable && remaining>0?actions.cast(book,level,s,plan):undefined;
    const manual=plan && ctx.mode==="free";
    cells.cast={text:manual?say("超魔手裁","Manual"):say("施放","Cast"),run,disabled:!run,
      detail:[cells.range?.text,cells.save?.text,`SR ${cells.sr?.text}`,ctx.mode==="waiting" && say("等待回合","Waiting for turn"),
        !ctx.gm && say("提交 GM 核准","GM review")].filter(Boolean).join(" · ")};
    rows.push({id:`${key}-${s.docId}${plan?`-${plan.meta.join("-")}`:""}`,cells});
  }
  return {id:key,book,title:say(`${level} 环`,`Circle ${level}`),summary:badges.join(" · "),tools,rows,open:!!rows.length};
}

export function spellWidgets(ctx:SheetContext):Record<string,WidgetData> {
  const {actor,hero,viewer}=ctx;
  const check=decision(undefined,undefined,viewer);
  const active=classes.filter(book=>hero?.levels[book] || levels.some(level=>actor.system.spellSlots?.[slotKey(book,level)]));
  const groups:SheetGroup[]=[],books:NonNullable<WidgetData["books"]>=[];
  const actions=spellActions(ctx);
  const fields:Cells={configure:actions.config()};
  if (active.length) {
    const visible=new Map(liveSpells().filter(s=>!check({contentId:s.id}).reason).map(s=>[s.id,s]));
    const references=new Set(ctx.items.flatMap(i=>spellReference(actor,i,viewer,check)??[]));
    const drain=warded(actor)?0:drainedLevels(actor),asf=armorFailure(ctx);
    for (const book of active) {
      const stats=bookStats(ctx,book,asf,drain,actions),filter=controls(ctx);
      const blocked=!!check({contentId:`class-${book}`}).reason;
      books.push({id:book,title:blocked?`${tr(book)} · ${ctx.say("已禁用","Disabled")}`:stats.title,
        fields:blocked?filter.fields:{...stats.fields,...filter.fields}});
      for (const level of levels) {
        if (filter.circle && filter.circle!==String(level)) continue;
        let group:SheetGroup;
        try {group=circle(ctx,actions,book,level,stats.cl,drain,blocked,visible,references,filter);}
        catch (error) {
          if (!(error instanceof RangeError)) throw error;
          groups.push({id:slotKey(book,level),book,title:ctx.say(`${level} 环`,`Circle ${level}`),
            summary:ctx.say("法术位记录需核对，暂不可操作","Review slot records; actions disabled"),rows:[]});
          continue;
        }
        if (group.rows.length || !filter.hideEmpty && !filter.search) groups.push(group);
      }
    }
  }
  return {"spellbook-rings":{books,groups,fields}};
}
