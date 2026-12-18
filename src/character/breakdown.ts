import { gearSlot, wornBonuses, wornGear } from "../content/crb2/gear";
import { sealedLocaleItem } from "../content/actor-locale";
import { traits } from "../content/character";
import { itemView } from "../content/view";
import { guards, protection } from "../defense/guards";
import { healthState, lifeLabel } from "../depth/health";
import { damagePenalty, levelPenalty } from "../depth/rules";
import { wounds } from "../depth/wounds";
import { followerLoad } from "../quarter/load";
import { bypasses, type Bypass } from "../rules/loadout";
import { energyTypes } from "../rules/mitigation";
import { timedAbilityBoosts } from "../time/effects";
import { character, label, type Actor } from "./actor";
import { animal, animalStats } from "./companion";
import type { Source } from "./house";
import { abilities, derive, emptyBag, loadEffects, mod, type Ability, type Derived } from "./rules";
import { drainedLevels, stature } from "./stature";

type Item = foundry.documents.Item;
export const combatStats=["ac","touch","flat","fort","ref","will","initiative","cmb","cmd"] as const;
export type CombatStat=typeof combatStats[number];
export type Stat=Ability|CombatStat;
type Row={name:string;value:number;base?:true};
export type Breakdown={total:number|null;base:number|null;adjustment:number|null;rows:Row[];notes:string[];modifier?:number};
const text=(zh:string,en:string)=>/^(cn|zh)(-|$)/i.test(game.i18n.lang)?zh:en;
const hidden=()=>text("未公开来源","Undisclosed source");
const review=()=>text("未分解差额：请核对","Unreconciled difference: review");
const signed=(value:number)=>`${value>=0?"+":""}${value}`;
const number=(n:unknown):number|null=>typeof n==="number" && Number.isFinite(n)?n:null;
const isSigned=(key:Stat)=>key==="fort" || key==="ref" || key==="will" || key==="initiative" || key==="cmb";
const saveAbilities={fort:"con",ref:"dex",will:"wis"} as const;
const saveFeats={fort:"greatFortitude",ref:"lightningReflexes",will:"ironWill"} as const;
const sourceValues=(s:Pick<Actor["system"],"ac"|"defenses"|"initiative"|"battle"|"attack">)=>({
  ac:s.ac,touch:s.defenses?.touch,flat:s.defenses?.flat,fort:s.battle?.fort,ref:s.battle?.ref,will:s.battle?.will,
  initiative:s.initiative,cmb:s.attack?.cmb,cmd:s.defenses?.maneuver
});

function itemName(a:Actor,item?:Item) {
  if (!item || item.parent!==a || sealedLocaleItem(item) ||
      (!game.user.isGM && (!item.visible || Reflect.get(item.system,"secret") || Reflect.get(item.system,"private") ||
        !item.testUserPermission(game.user,"OBSERVER")))) return hidden();
  return itemView(item).name;
}

function ruleName(a:Actor,r:Source) {
  if (r.source.startsWith("item:")) return itemName(a,a.items.get(r.source.slice(5)));
  if (r.source.startsWith("trait:")) {
    const row=traits(a).find(row=>row.active && row.entry.contentId===r.source.slice(6));
    return itemName(a,row?.item);
  }
  if (r.source==="world") return text("世界规则","World rule");
  if (r.source==="actor") return text("角色规则","Actor rule");
  return hidden();
}

function finish(total:number|null, rows:Row[], notes:string[]=[], modifier?:number):Breakdown {
  const known=rows.some(r=>r.base);
  const base=known?rows.reduce((n,r)=>n+(r.base?r.value:0),0):null;
  const adjustment=known && total!==null?rows.reduce((n,r)=>n+(r.base?0:r.value),0):null;
  const difference=base===null || adjustment===null || total===null?null:total-base-adjustment;
  if (difference) rows.push({name:review(),value:difference});
  if (total!==null && !known) notes.push(text("缺少基础明细：请核对","Base details unavailable: review"));
  return {total,base,adjustment:difference?null:adjustment,rows,notes,modifier};
}

const start=(name:string,value:number):Row=>({name,value,base:true});
function add(rows:Row[],name:string,value:number,base=false) {
  if (value) rows.push(base?start(name,value):{name,value});
}
const adjustName=(name:string)=>`${text("调整","Adjustment")} · ${name}`;
const stored=()=>text("录入基值（内含未拆分项目）","Entered baseline (includes unsplit components)");
const scoreDamage=()=>text("属性伤害仅降低调整值，不降低属性值","Ability damage reduces the modifier, not the score");
const negative=()=>text("负向等级","Negative levels");
const size=()=>text("体型","Size");
const template=()=>text("动物伙伴基值","Companion baseline");
const gm=()=>text("GM 裁决","GM ruling");
const fixed=(name:string)=>`${text("设定值","Set value")} · ${name}`;

function applyRules(a:Actor,key:CombatStat|"bab",d:Derived,rows:Row[],ability?:Ability) {
  const matching=d.rules.filter(r=>r.target===key);
  const set=matching.filter(r=>r.kind==="set").at(-1);
  const sub=matching.filter(r=>r.kind==="substitute").at(-1);
  const value=a.system.rulings?.values[key],slot=d.ruling?.slots?.[key];
  if (value!=null) return [start(fixed(gm()),value)];
  if (slot?.mode==="set") return [start(fixed(gm()),slot.amount)];
  if (set) rows=[start(fixed(ruleName(a,set)),set.amount)];
  else {
    if (sub && ability && sub.ability!==ability) {
      const index=rows.findIndex(r=>r.base && r.name===label(ability));
      if (index!==-1) rows[index]=start(`${label(sub.ability)} · ${text("属性替换","Ability substitution")} · ${ruleName(a,sub)}`,
        d.mods[sub.ability]);
    }
    for (const r of matching) if (r.kind==="adjust") add(rows,adjustName(ruleName(a,r)),r.amount);
  }
  add(rows,adjustName(gm()),slot?.amount??d.ruling?.adjustments?.[key]??0);
  return rows;
}

function built(a:Actor,d:Derived,make:(key:Stat,result:Breakdown)=>void) {
  const s=a.system,build=s.build!,body=stature(a),boosts=timedAbilityBoosts(a);
  const innate=derive({...build,steps:build.steps.map(step=>({...step,feats:[]}))},emptyBag());
  const gear=[...a.items].filter(i=>i.type==="gear" && !sealedLocaleItem(i) && !(s.activePolymorph?.mechanics?.meld &&
    ["armor","shield","weapon"].includes(gearSlot(i.system)??i.system.kind)));
  const worn=wornGear(gear.map(i=>({...i.system,id:i.id,sort:i.sort})));
  const wornSource=(key:keyof Derived["worn"])=>itemName(a,gear.find(i=>i.id===worn.find(g=>
    won(g,key))?.id));
  function won(g:typeof worn[number],key:keyof Derived["worn"]) {
    return d.worn[key]>0 && wornBonuses([g])[key]===d.worn[key];
  }
  const protectionName=(kind:"armor"|"shield")=>itemName(a,gear.find(i=>i.id===worn.find(g=>g.kind===kind)?.id));
  const featName=(key:string)=>build.steps.some(step=>step.feats.includes(key))?label(key):
    itemName(a,[...a.items].find(i=>i.type==="feat" && i.system.enabled!==false && i.system.contentId===key));
  const classFeature=(job:string,name:string)=>!d.replaced?.includes(`${job}:${name}`);
  const grace=d.levels.paladin>=2 && classFeature("paladin","divineGrace");
  const monk=d.levels.monk && classFeature("monk","acBonus") && !d.enc.armored && d.enc.category==="light";
  const racial=Number(build.race==="halfling");
  for (const key of abilities) {
    const rows=[start(text("创建属性值","Starting score"),build.scores[key])],notes:string[]=[];
    const advances=build.steps.filter(step=>step.boost===key).length;
    add(rows,text("种族","Ancestry"),innate.score[key]-build.scores[key]-advances);
    add(rows,text("升级加点","Level increases"),advances);
    const item=d.worn[key],timer=boosts[key];
    if (timer>item) add(rows,text("临时属性增强","Timed ability enhancement"),timer);
    else add(rows,`${text("装备增强","Worn enhancement")} · ${wornSource(key)}`,item);
    const change=d.baseScore[key]-innate.score[key]-Math.max(item,timer);
    add(rows,text("体型／形态","Size / form"),change);
    add(rows,text("属性吸取（实际扣除）","Ability drain (applied)"),d.score[key]-d.baseScore[key]);
    if (damagePenalty(s,key)) notes.push(`${scoreDamage()} (${signed(-damagePenalty(s,key))})`);
    make(key,finish(d.score[key],rows,notes,d.mods[key]));
  }
  const totals=sourceValues(s);
  const babRows=applyRules(a,"bab",d,[start("BAB",innate.values.bab)]).map(row=>
    row.name==="BAB"?row:{...row,name:`BAB · ${row.name}`});
  const capGear=worn.find(g=>(g.kind==="armor" || g.kind==="shield") && g.dexCap===d.enc.cap);
  const capSource=loadEffects(d.enc.category).cap===d.enc.cap || !capGear?text("负重","Load"):
    itemName(a,gear.find(i=>i.id===capGear.id));
  const cmbAbility=body.current.index<=2?"dex":"str";
  for (const key of combatStats) {
    const rows:Row[]=[];
    let ability:Ability|undefined;
    if (key==="ac" || key==="touch" || key==="flat" || key==="cmd") {
      rows.push(start(key==="cmd"?text("CMD 规则基值","CMD rule base"):text("AC 规则基值","AC rule base"),10));
      if (key==="cmd") rows.push(...babRows,...[start(label("str"),d.mods.str),start(label("dex"),d.mods.dex)]);
      else if (key==="flat") rows.push(start(label("dex"),Math.min(0,mod(d.score.dex))-damagePenalty(s,"dex")));
      else {
        rows.push(start(label("dex"),d.mods.dex));
        add(rows,`${text("敏捷上限","Dexterity cap")} · ${capSource}`,Math.min(0,d.enc.cap-mod(d.score.dex)));
      }
      add(rows,size(),(key==="cmd"?-1:1)*body.current.attack);
      if (monk) {
        add(rows,`${label("wis")} · ${label("monk")}`,Math.max(0,d.mods.wis),true);
        add(rows,label("monk"),Math.floor(d.levels.monk/4));
      }
      if (key!=="flat" && d.taken.includes("dodge")) add(rows,featName("dodge"),1);
      if (d.worn.deflection) add(rows,`${text("偏斜","Deflection")} · ${wornSource("deflection")}`,d.worn.deflection);
      if (key==="ac" || key==="flat") {
        add(rows,`${text("护甲","Armor")} · ${d.worn.armor>d.enc.suit.total?wornSource("armor"):protectionName("armor")}`,d.enc.armor);
        add(rows,`${text("盾牌","Shield")} · ${protectionName("shield")}`,d.enc.shield);
        if (d.worn.naturalEnhancement) add(rows,`${text("天生护甲增强","Natural armor enhancement")} · ${wornSource("naturalEnhancement")}`,d.worn.naturalEnhancement);
        add(rows,text("形态护甲","Form armor"),s.activePolymorph?.mechanics?.armor??0);
      }
    } else if (key==="cmb") {
      ability=cmbAbility;
      rows.push(...babRows,start(label(ability),d.mods[ability]));
      add(rows,size(),-body.current.attack);
    } else if (key==="initiative") {
      ability="dex";
      rows.push(start(label(ability),d.mods[ability]));
      if (d.taken.includes("improvedInitiative")) add(rows,featName("improvedInitiative"),4);
    } else {
      ability=saveAbilities[key];
      const base=innate.values[key]-innate.mods[ability]-racial-(grace?Math.max(0,innate.mods.cha):0);
      rows.push(start(text("职业基础豁免","Class base save"),base),start(label(ability),d.mods[ability]));
      if (grace) add(rows,`${label("cha")} · ${label("paladin")}`,Math.max(0,d.mods.cha),true);
      if (d.taken.includes(saveFeats[key])) add(rows,featName(saveFeats[key]),2);
      add(rows,label(build.race),racial);
      if (d.worn.save) add(rows,`${text("抗力","Resistance")} · ${wornSource("save")}`,d.worn.save);
    }
    const applied=applyRules(a,key,d,rows,ability);
    if (["fort","ref","will","initiative","cmb","cmd"].includes(key)) add(applied,negative(),-d.negativePenalty);
    add(applied,text("伤势","Wounds"),-wounds(a).penalty);
    make(key,finish(number(totals[key]),applied));
  }
}

function manual(a:Actor,make:(key:Stat,result:Breakdown)=>void) {
  const s=a.system,body=stature(a),boosts=timedAbilityBoosts(a),penalty=levelPenalty(a),pet=animal(s);
  // Foundry's source contains stored NPC totals, not the prepared values shown on the sheet.
  const raw=s._source as Partial<Actor["system"]>;
  const baseline=raw?.defenses && raw.battle && raw.attack?sourceValues(raw as Actor["system"]):undefined;
  const animalBase=pet && animalStats(pet),animalLive=pet && animalStats(pet,body,s,penalty,boosts);
  const companionEnc=animalLive && pet && followerLoad(a,body,animalStats(pet,body,s).score.str);
  for (const key of abilities) {
    const n=number(animalBase?.score[key]??s.npcScores?.[key]);
    if (n===null) {make(key,finish(null,[]));continue;}
    const rows=[start(animalBase?template():stored(),n)],notes:string[]=[];
    const bodyChange=key==="str" || key==="dex"?body[key]:0;
    add(rows,size(),bodyChange);
    add(rows,text("临时属性增强","Timed ability enhancement"),boosts[key]);
    const current=Math.max(0,n+bodyChange+boosts[key]-(s.abilityDrain?.[key]??0));
    add(rows,text("属性吸取／下限（实际变化）","Ability drain / score floor (applied)"),current-n-bodyChange-boosts[key]);
    if (damagePenalty(s,key)) notes.push(`${scoreDamage()} (${signed(-damagePenalty(s,key))})`);
    make(key,finish(animalLive?.score[key]??current,rows,notes,mod(current)-damagePenalty(s,key)));
  }
  const totals=sourceValues(s);
  const enc=!pet && followerLoad(a,body);
  const sizeDelta=body.current.attack-body.original.attack;
  const dexDamage=damagePenalty(s,"dex");
  const scoreShift=(k:Ability)=>{
    const before=number(s.npcScores?.[k]),amount=boosts[k]-(s.abilityDrain?.[k]??0)+(k==="str" || k==="dex"?body[k]:0);
    return (before===null?Math.trunc(amount/2):mod(Math.max(0,before+amount))-mod(before))-damagePenalty(s,k);
  };
  const dex=scoreShift("dex"),str=scoreShift("str");
  for (const key of combatStats) {
    const total=number(totals[key]);
    const base=number(animalBase?.values[key]??baseline?.[key]);
    if (base===null || total===null) {make(key,finish(total,[]));continue;}
    const rows=[start(pet?template():stored(),base)],notes=pet?[]:
      [text("录入基值的组成无法推断；仅分解规则实际附加的变化。","The entered baseline cannot be split; only prepared changes are itemized.")];
    if (pet && animalBase && animalLive) {
      const fixedValue=number(s.rulings?.values[key]);
      if (fixedValue!==null) {
        rows.splice(0,rows.length,start(fixed(gm()),fixedValue));
      } else {
        const oldSize=animalBase.values.touch-10-mod(animalBase.score.dex);
        add(rows,size(),(["ac","touch","flat"].includes(key)?1:["cmd","cmb"].includes(key)?-1:0)*
          (body.current.attack-oldSize));
        if (["fort","ref","will","initiative","cmb","cmd"].includes(key)) add(rows,negative(),-penalty);
        const before=(k:Ability)=>mod(animalBase.score[k]);
        const after=(k:Ability)=>mod(animalLive.score[k])-damagePenalty(s,k);
        if (key==="flat") add(rows,label("dex"),Math.min(0,mod(animalLive.score.dex))-
          Math.min(0,before("dex"))-dexDamage,true);
        else if (key==="ac" || key==="touch") {
          add(rows,label("dex"),after("dex")-before("dex"),true);
          if (companionEnc) add(rows,text("负重的敏捷上限","Load Dexterity cap"),
            Math.min(0,loadEffects(companionEnc.category).cap-mod(animalLive.score.dex)));
        } else if (key==="cmb") {
          const ability=body.current.index<=2?"dex":"str";
          add(rows,label(ability),after(ability)-before("str"),true);
        } else if (key==="cmd") {
          for (const ability of ["str","dex"] as const) add(rows,label(ability),after(ability)-before(ability),true);
        } else {
          const ability=key==="initiative"?"dex":saveAbilities[key];
          add(rows,label(ability),after(ability)-before(ability),true);
        }
      }
    } else {
      add(rows,size(),(["ac","touch","flat"].includes(key)?1:["cmd","cmb"].includes(key)?-1:0)*sizeDelta);
      if (["fort","ref","will","initiative","cmb","cmd"].includes(key)) add(rows,negative(),-penalty);
      switch (key) {
        case "ac": case "touch": case "flat": {
          const before=number(s.npcScores?.dex);
          const old=before===null?(baseline?.ac??0)-(baseline?.flat??baseline?.ac??0):mod(before);
          const now=old+dex+dexDamage;
          if (key==="flat") add(rows,label("dex"),Math.min(0,now)-Math.min(0,old)-dexDamage,true);
          else {
            add(rows,label("dex"),dex,true);
            add(rows,text("负重的敏捷上限","Load Dexterity cap"),Math.min(0,loadEffects(enc?enc.category:"light").cap-now));
          }
          break;
        }
        case "cmb": {
          const old=body.original.index<=2?"dex":"str",now=body.current.index<=2?"dex":"str";
          add(rows,label(now),scoreShift(now),true);
          if (old!==now) {
            const prev=number(s.npcScores?.[old]),next=number(s.npcScores?.[now]);
            if (prev===null || next===null) notes.push(review());
            add(rows,text("战技属性切换","Maneuver ability switch"),(next===null?0:mod(next))-(prev===null?0:mod(prev)),true);
          }
          break;
        }
        case "cmd": add(rows,label("str"),str,true);add(rows,label("dex"),dex,true);break;
        default: {
          const ability=key==="initiative"?"dex":saveAbilities[key];
          add(rows,label(ability),scoreShift(ability),true);
        }
      }
    }
    add(rows,text("伤势","Wounds"),-wounds(a).penalty);
    make(key,finish(total,rows,notes));
  }
}

export function sheetBreakdowns(a:Actor,d?:Derived) {
  const map=new Map<Stat,Breakdown>();
  const set=(key:Stat,row:Breakdown)=>map.set(key,row);
  const totals=sourceValues(a.system);
  try {
    if (a.system.build) built(a,d??character(a),set);
    else manual(a,set);
  } catch {
    for (const key of [...abilities,...combatStats]) if (!map.has(key)) {
      const score=d?.score[key as Ability]??a.system.npcScores?.[key as Ability];
      set(key,finish(number(key in totals?totals[key as CombatStat]:score),[],[review()]));
    }
  }
  return map;
}

function node<K extends keyof HTMLElementTagNameMap>(parent:HTMLElement,tag:K,value?:string) {
  const el=parent.ownerDocument.createElement(tag);
  if (value!==undefined) el.textContent=value;
  parent.append(el);
  return el;
}

let id=0;
const openTip=new WeakMap<Document,{trigger:HTMLElement;close:()=>void}>();
export function dismissSheetBreakdown(root:HTMLElement) {
  const current=openTip.get(root.ownerDocument);
  if (current && (!current.trigger.isConnected || root.contains(current.trigger))) current.close();
}
export function renderBreakdown(parent:HTMLElement,root:HTMLElement,key:Stat,title:string,value:Breakdown) {
  const showNumber=(n:number|null)=>n===null?"—":isSigned(key)?signed(n):String(n);
  const trigger=node(parent,"button",showNumber(value.total));
  trigger.type="button";
  trigger.dataset.sheetBreakdown=key;
  const modifier=value.modifier===undefined?"":` (${signed(value.modifier)})`;
  const unverified=value.total!==null && value.base===null?text("待核对","Review"):"";
  const arithmetic=value.base===null?(unverified?` · ${unverified}`:""):
    ` · ${text("基值","Base")} ${showNumber(value.base)} · ${text("非属性调整","Non-ability adjustment")} ${
      value.adjustment===null?text("待核对","Review"):signed(value.adjustment)}`;
  trigger.setAttribute("aria-label",`${title}: ${showNumber(value.total)}${modifier}${arithmetic}`);
  if (unverified) trigger.dataset.breakdownReview=unverified;
  if (value.modifier!==undefined) node(trigger,"small",` (${signed(value.modifier)})`);
  if (value.total!==null && value.base!==null) {
    const math=node(trigger,"small");
    math.dataset.breakdownMath="";
    node(math,"span",`${text("基","Base")} ${showNumber(value.base)} `);
    const amount=node(math,"span",value.adjustment===null?text("待核对","Review"):signed(value.adjustment));
    if (value.adjustment) amount.dataset.breakdownSign=value.adjustment>0?"positive":"negative";
  }
  const tip=node(root,"div");
  tip.dataset.sheetBreakdownTip=key;
  tip.id=`reborn-sheet-breakdown-${++id}`;
  tip.setAttribute("role","tooltip");
  tip.setAttribute("popover","manual");
  trigger.setAttribute("aria-describedby",tip.id);
  node(tip,"strong",`${title} · ${text("角色卡数值","Sheet value")} ${showNumber(value.total)}`);
  const list=node(tip,"ul");
  for (const row of value.rows) {
    const line=node(list,"li");
    node(line,"span",row.name);
    const amount=node(line,"span",signed(row.value));
    if (!row.base && row.value) amount.dataset.breakdownSign=row.value>0?"positive":"negative";
  }
  for (const note of value.notes) node(tip,"p",note);
  if (value.total===null) node(tip,"p",text("未录入或不适用","Unset or not applicable"));
  else node(tip,"small",text("仅显示角色卡已计入的数值；情境结算另计。","Includes only prepared sheet values; situational rolls are separate."));
  const doc=root.ownerDocument;
  let visible=false,over=false,wait:ReturnType<typeof setTimeout>;
  function show() {
    clearTimeout(wait);
    if (visible || !trigger.isConnected) return;
    openTip.get(doc)?.close();
    openTip.set(doc,{trigger,close});
    tip.showPopover();
    visible=true;
    doc.addEventListener("keydown",escape,true);
    doc.addEventListener("scroll",scroll,true);
    const rect=trigger.getBoundingClientRect(),bubble=tip.getBoundingClientRect(),win=doc.defaultView!;
    const left=Math.max(4,Math.min(rect.left,win.innerWidth-bubble.width-4));
    const above=rect.top-bubble.height;
    const top=rect.bottom+bubble.height<=win.innerHeight-4?rect.bottom:
      above>=4?above:Math.max(4,win.innerHeight-bubble.height-4);
    tip.style.left=`${left}px`;
    tip.style.top=`${top}px`;
  }
  function close() {
    clearTimeout(wait);
    if (!visible) return;
    visible=false;
    if (tip.isConnected) tip.hidePopover();
    doc.removeEventListener("keydown",escape,true);
    doc.removeEventListener("scroll",scroll,true);
    if (openTip.get(doc)?.close===close) openTip.delete(doc);
  }
  function escape(event:KeyboardEvent) {
    if (event.key!=="Escape") return;
    event.stopPropagation();
    close();
  }
  function scroll(event:Event) {if (event.target!==tip) close();}
  function leave() {
    over=false;
    wait=setTimeout(()=>{if (!over && doc.activeElement!==trigger) close();},100);
  }
  for (const el of [trigger,tip]) {
    el.addEventListener("pointerenter",()=>{over=true;show();});
    el.addEventListener("pointerleave",leave);
  }
  trigger.addEventListener("focus",show);
  trigger.addEventListener("blur",()=>{if (!over) close();});
  trigger.addEventListener("click",show);
  tip.addEventListener("toggle",()=>{if (!tip.matches(":popover-open")) close();});
  return trigger;
}

const bypassNames:Record<Exclude<Bypass,"none">,[string,string]>={
  bludgeoning:["钝击","bludgeoning"],piercing:["穿刺","piercing"],slashing:["挥砍","slashing"],
  magic:["魔法","magic"],silver:["银","silver"],coldIron:["寒铁","cold iron"],adamantine:["精金","adamantine"],
  good:["善良","good"],evil:["邪恶","evil"],lawful:["守序","lawful"],chaotic:["混乱","chaotic"]
};
type Badge={key:string;name:string;value:string};
export function defenseBadges(a:Actor):Badge[] {
  const rows:Badge[]=[],s=a.system;
  const push=(key:string,name:string,value:string|number)=>rows.push({key,name,value:String(value)});
  function dr(amount:number,requires:Exclude<Bypass,"none">[],all:boolean) {
    const value=`${amount}/${requires.map(k=>text(...bypassNames[k])).join(all?text(" 且 "," and "):text(" 或 "," or "))||"—"}`;
    if (amount>0 && !rows.some(r=>r.key==="dr" && r.value===value)) push("dr","DR",value);
  }
  const legacy=[s.loadout?.bypass,s.loadout?.bypassOr].filter((k):k is Exclude<Bypass,"none">=>
    k!==undefined && k!=="none" && bypasses.includes(k));
  dr(s.dr,s.loadout?.bypass==="none"?[]:[...new Set(legacy)],false);
  let array:ReturnType<typeof guards>|undefined;
  try {array=guards(a);}
  catch {push("review",text("防御明细","Defense details"),text("请核对","Review required"));}
  for (const row of array?.dr??[]) dr(row.amount,row.requires,row.match==="all");
  for (const key of energyTypes) {
    const base=s.energy?.[key];
    if (!base) continue;
    const {resistance,immune,vulnerable}=array?protection(a,key,array):{...base,vulnerable:false};
    const name=game.i18n.localize(`Reborn.Attack.Type.${key}`);
    if (immune) push("immunity",name,text("免疫","Immune"));
    else {
      if (resistance>0) push("resistance",name,`${text("抗性","Resistance")} ${resistance}`);
      if (vulnerable) push("vulnerability",name,`${text("易伤","Vulnerability")} ×1.5`);
    }
  }
  if (s.loadout?.criticalImmune) push("critical",text("重击","Critical hits"),text("免疫","Immune"));
  if (s.loadout?.precisionImmune) push("precision",text("精确伤害","Precision damage"),text("免疫","Immune"));
  if (s.nonlethal) push("nonlethal",text("非致命伤","Nonlethal"),s.nonlethal);
  if (s.survival?.bleed) push("bleed",text("流血","Bleed"),s.survival.bleed);
  const levels=(s.negativeLevels?.temp??0)+(s.negativeLevels?.permanent??0)+drainedLevels(a);
  if (levels) push("negative-levels",negative(),levels);
  try {push("health",text("生命状态","Health state"),lifeLabel(healthState(a)));}
  catch {push("health",text("生命状态","Health state"),text("请核对","Review required"));}
  return rows;
}

export function renderDefenseBadges(root:HTMLElement,a:Actor) {
  const group=node(root,"ul");
  group.dataset.sheetDefenses="";
  group.setAttribute("aria-label",text("防御与伤情","Defenses and injuries"));
  for (const badge of defenseBadges(a)) {
    const row=node(group,"li",`${badge.name} · ${badge.value}`);
    row.dataset.defenseBadge=badge.key;
    if (badge.key==="dr") {
      row.title=text("若有多项 DR，只取当前攻击适用的最高值。","DR does not stack; use the highest value that applies to the attack.");
      row.setAttribute("aria-label",`${row.textContent}. ${row.title}`);
    }
  }
}
