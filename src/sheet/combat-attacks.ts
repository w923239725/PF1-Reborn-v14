import type { Actor } from "../character/actor";
import { manage, nameOf, switchLoadout } from "../character/loadout";
import { stature } from "../character/stature";
import { catalogById } from "../content/catalog";
import icons from "../content/icons.json";
import { featureGroup } from "../content/ordering";
import { itemView, searchNames } from "../content/view";
import { useScheme } from "../lab/actions";
import type { Participant } from "../lab/battle-state";
import { sendIntent } from "../lab/intents";
import { LabError } from "../lab/settlement";
import { canSpend } from "../lab/turn";
import { routine } from "../lab/volley";
import { penalty, tacticalModifiers } from "../rules/encounter";
import { defaultLoadout, loadout, selected, type Scheme } from "../rules/loadout";
import { stanceValues } from "../rules/stances";
import { bonuses, passiveBonuses } from "../spells/effects";
import { stacked, type Context } from "../spells/engine";
import { damageProfile } from "../spells/profile";
import type { CombatState } from "./combat-state";
import type { Cell, Cells, SheetGroup, WidgetData, WidgetDef } from "./contract";

export const attackDef:WidgetDef={id:"attacks-table",cn:"攻击",en:"Attacks",
  fields:[["search","搜索攻击","Search attacks"],["category","分类","Category"],["hideEmpty","隐藏空组","Hide empty groups"],
    ["manage","管理方案","Manage profiles"],["scope","使用说明","Resolution"]],
  columns:[["name","名称","Name"],["sequence","命中序列","Attack bonuses"],["damage","伤害","Damage"],
    ["critical","重击","Critical"],["distance","射程 / 触及","Range / reach"],["ammo","弹药 / 次数","Ammo / uses"],
    ["select","当前方案","Active profile"],["single","单次","Single"],["full","全力","Full"]]};
const categories=[["weapon","武器攻击","Weapon attacks"],["natural","天生武器","Natural attacks"],
  ["class","职业能力","Class abilities"],["racial","种族能力","Racial abilities"],
  ["item","物品攻击","Item attacks"],["misc","杂项","Miscellaneous"]] as const;
export const signed=(n:number)=>n>=0?`+${n}`:String(n);
const dice=(count:number,faces:number,flat:number)=>count?`${count}d${faces}${flat?signed(flat):""}`:String(flat);

// Only unconditional attack modifiers belong in an untargeted preview. Mark,
// cover, flanking, consumable guidance and other situational effects stay in volley.
export function preview(state:CombatState,a:Actor,style:Scheme["style"],maneuver=false,generic=false) {
  const {ctx:{actor,hero},battle,keys,bab,mods}=state;
  const list=a===actor?mods.list:battle?bonuses(battle.c,{...battle.p,id:battle.p.id,actor:a,token:battle.p.token}):passiveBonuses(a);
  const ranged=style==="bow";
  const filters:Context={filters:[ranged?"ranged":"melee",ranged && !generic?"bow":undefined,
    style==="natural" || style==="secondary"?"natural":undefined]};
  const positive=list.filter(b=>b.type==="enhancement" && b.value>0);
  const existing=maneuver || generic?0:a.system.magic?.enhancement??0;
  const boost=(stat:"attack"|"damage")=>Math.min(existing,stacked(positive,stat,filters));
  const morale=Math.max(a.system.attack.morale??0,stacked(list.filter(b=>b.type==="morale" && b.value>0),"attack",filters));
  const stance=stanceValues(keys,bab,style,maneuver,hero?.ranks.find(r=>r.id==="acrobatics")?.rank);
  const tactics=tacticalModifiers({ranged,sourceProne:mods.conditions.has("prone"),attackPenalty:penalty(mods.conditions),
    targetProne:false,charge:false,flank:false,cover:false,conceal:0,percentile:1,index:0,damagePenalty:0,defensePenalty:0});
  const attack=morale+stacked(list.filter(b=>b.type!=="morale" || b.value<0),"attack",filters)-
    boost("attack")-stacked(list,"negativeLevels")+stance.attack+tactics.attack;
  const damage=stance.damage+stacked(list,"damage",filters)-boost("damage")-(mods.conditions.has("sickened")?2:0);
  return {attack,damage,list};
}

function ammunition(state:CombatState):Cell {
  const {ctx:{say}}=state;
  const stock=state.visible.flatMap(item=>{
    const s=item.system,entry=catalogById.get(s.contentId??"");
    if (item.type!=="gear" || entry?.type!=="gear" || entry.weapon?.mode!=="ammunition" || !entry.bundle ||
        s.reserved || !s.carried || s.quantity<=0) return [];
    return [`${itemView(item).name} × ${s.quantity} (${s.quantity*entry.bundle})`];
  });
  return {text:stock.join(" · ")||"—",detail:say("随身弹药包总览，方案未绑定弹种，不自动扣减","Carried packs; no profile binding or automatic debit")};
}

function strike(state:CombatState,scheme?:Scheme) {
  const {ctx:{actor,say}}=state;
  const a=scheme && scheme.id!==actor.system.loadout.active?
    actor.clone({[actor.system.activePolymorph?.mechanics?"flags.pf1-reborn.formAttack":"system.loadout.active"]:scheme.id},{keepId:true}):actor;
  if (selected(a)?.id!==scheme?.id) throw new LabError("Conflict");
  const {battle,magic,attack}=a.system,style=scheme?.style??(magic?.bow?"bow":magic?.natural?"natural":"main");
  const bonus=preview(state,a,style);
  const p=damageProfile(a,bonus.list,style==="bow");
  const damage=[p.count?dice(p.count,p.faces,p.flat+bonus.damage):say("手裁","Manual"),
    ...(p.extraD6?[`${p.extraD6}d6`]:[]),...(p.parts??[]).map(v=>`${dice(v.count,v.faces,v.flat)} ${nameOf(v.type)}`)].join(" + ");
  const critical=p.count?`${p.threshold===20?"20":`${p.threshold}–20`}/×${p.multiplier}`:"—";
  const reach=battle.minimum>5 && battle.reach>battle.minimum?`${battle.minimum}–${battle.reach}`:String(battle.reach);
  const distance=[style!=="bow" && `${reach} ft`,scheme?.range && `${scheme.range} ft`].filter(Boolean).join(" / ");
  const name=scheme?.name??say("基础攻击","Base attack");
  const total=attack.base+bonus.attack;
  if (!Number.isSafeInteger(total) || stature(a).conflict) throw new LabError("Manual");
  return {name,total,damage,critical,distance,style,automatic:!!p.count};
}

function profiles(state:CombatState,groups:SheetGroup[]) {
  const {ctx:{actor:a,mode,say,gm},ready,battle,canAct}=state;
  const bag=loadout.safeParse(a.system.loadout??defaultLoadout);
  if (!bag.success) throw new LabError("Invalid");
  const {active,profiles}=bag.data;
  const stock=ammunition(state),extra=stacked(state.mods.list,"extraAttack")>0;
  const cache=new Map<string,ReturnType<typeof strike>>();
  const read=(scheme?:Scheme)=>{
    const id=scheme?.id??"";
    if (!cache.has(id)) cache.set(id,strike(state,scheme));
    return cache.get(id)!;
  };
  for (const scheme of active?profiles:[...profiles,undefined]) {
    const id=scheme?.id??"",selected=id===active,free=mode==="free";
    const style=scheme?.style??(a.system.magic?.natural?"natural":"main");
    const category=style==="natural" || style==="secondary"?"natural":scheme?"weapon":"misc";
    const name=scheme?.name??say("基础攻击","Base attack");
    const cells:Cells={name:{text:name,image:style==="bow"?icons.bow:category==="natural"?icons.fist:icons.sword,
      detail:scheme?`${nameOf(scheme.style)} · ${nameOf(scheme.ability)} · ${nameOf(scheme.type)}`:undefined}};
    groups.find(g=>g.id===category)!.rows.push({id:id||"base",cells});
    const select=canAct && !selected && !!scheme && (gm?!a.isToken:!!ready);
    cells.select={text:selected?say("当前","Active"):say("切换","Switch"),active:selected,disabled:!select,
      run:select?state.action(()=>gm?switchLoadout(a,id,state.verify):sendIntent(a,{kind:"switch",scheme:id})):undefined};
    try {
      const hit=read(scheme);
      cells.damage={text:hit.damage};
      cells.critical={text:hit.critical};
      cells.distance={text:hit.distance||"—"};
      if (hit.style==="bow") cells.ammo=stock;
      const one=[hit];
      const action=(full:boolean,hits:typeof one):Cell=>{
        const allowed=canAct && (free || !!ready && (gm || selected) && hits.every(h=>h.automatic) &&
          canSpend(ready,full?"full":"standard"));
        return {text:free?(full?say("试投全力","Test full"):say("试投","Test")):(full?say("全力","Full"):say("单次","Single")),
          disabled:!allowed,detail:!free && !gm && !selected?say("请先切换方案","Switch profile first"):undefined,
          run:allowed?state.action(async()=>{
            if (!free) {
              if (!ready || !canSpend(ready,full?"full":"standard")) throw new LabError("Blocked");
              return useScheme(a,id,full);
            }
            for (const [index,h] of hits.entries()) {
              state.verify();
              await state.ctx.roll(`${h.name} · ${index+1}/${hits.length}`,h.total,
                `${h.damage} · ${h.critical} · ${say("仅试投命中，不结算","Attack test only; no settlement")}`);
            }
          }):undefined};
      };
      cells.single=action(false,one);
      // routine only reads the actor. No encounter or token is synthesized for a test roll.
      const hits=routine(battle?.p??{actor:a} as Participant,id,true,extra).map(({scheme,offset})=>{
        const h=read(scheme);
        return {...h,total:h.total+offset};
      });
      cells.sequence={text:hits.map(h=>signed(h.total)).join(" / "),
        detail:hits.map(h=>`${h.name} ${signed(h.total)} · ${h.damage} · ${h.critical}`).join("\n")};
      cells.full=action(true,hits);
    } catch {
      cells.sequence={text:say("需手裁","Review"),tone:"danger"};
    }
  }
}

export function attacks(state:CombatState):WidgetData {
  const {ctx:{actor:a,mode,editable,say,gm},pref}=state;
  const groups:SheetGroup[]=categories.map(([id,cn,en])=>({id,title:say(cn,en),rows:[]}));
  const filter=(key:"search"|"group"|"hideEmpty")=>(value="")=>{
    state.verify();
    if (key==="hideEmpty") pref.hideEmpty=!pref.hideEmpty;
    else if (key==="search") pref.search=value.slice(0,120);
    else if (value==="" || groups.some(g=>g.id===value)) pref.group=value;
    else throw new LabError("Invalid");
    state.ctx.refresh();
  };
  const fields:Cells={
    search:{text:pref.search,value:pref.search,input:"text",run:editable?filter("search"):undefined},
    category:{text:pref.group,value:pref.group,input:"select",run:editable?filter("group"):undefined,
      options:[{value:"",label:say("全部","All")},...groups.map(g=>({value:g.id,label:g.title}))]},
    hideEmpty:{text:pref.hideEmpty?say("开启","On"):say("关闭","Off"),active:pref.hideEmpty,run:editable?filter("hideEmpty"):undefined},
    manage:gm && editable && mode==="free" && !a.isToken && !a.system.activePolymorph?.mechanics?
      {text:say("新增 / 编辑 / 删除","Add / edit / delete"),run:state.action(()=>manage(a,state.verify))}:undefined,
    scope:{text:mode==="waiting"?say("等待回合，只读","Waiting for turn; read only"):
      mode==="free"?say("方案仅试投命中，不落账。使用能力按探索规则消耗次数。","Profiles test to-hit only. Ability use spends exploration resources."):
        say("未计目标与情境；以战斗结算为准","Target and situational effects apply at settlement")}
  };
  try {profiles(state,groups);}
  catch {fields.scope={text:say("攻击方案无效","Invalid attack profiles"),tone:"danger"};}
  for (const item of state.visible) {
    const ability=state.ability(item);
    if (!ability || ability.t.template==="buff") continue;
    const {t,uses,use}=ability,view=itemView(item);
    const type=item.type==="gear"?"item":featureGroup(item);
    const category=type==="item" || type==="racial"?type:type==="classFeat"?"class":"misc";
    const cells:Cells={name:{text:view.name,image:item.img,detail:view.description},ammo:uses,single:use,
      sequence:{text:t.attack==="none"?"—":signed(t.bonus),detail:say("能力基础命中","Ability base attack")},
      damage:{text:t.parts.map(p=>`${dice(p.count,p.faces,p.flat)} ${p.type}`).join(" + ")||"—"}};
    groups.find(g=>g.id===category)!.rows.push({id:`ability-${item.id}`,cells});
  }
  const matches=searchNames(pref.search);
  for (const group of groups) group.rows=group.rows.filter(r=>matches([r.cells.name?.text]));
  return {fields,groups:groups.filter(g=>(!pref.group || g.id===pref.group) && (!pref.hideEmpty || g.rows.length))};
}
