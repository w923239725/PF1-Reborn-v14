import { activeRules } from "../character/actor";
import icons from "../content/icons.json";
import { itemView } from "../content/view";
import { healthState } from "../depth/health";
import { buffActive, buffSpells } from "../item/buff";
import { history } from "../lab/battle-state";
import { grapple, veil } from "../lab/relations";
import { conditions } from "../rules/encounter";
import { byId } from "../spells/catalog";
import { text } from "../spells/display";
import { liveGrants } from "../spells/effects";
import { stacked } from "../spells/engine";
import { rounds } from "../spells/schema";
import { timerLabel, visibleTimers } from "../time/effects";
import { conditionPolicy, effectAction } from "./buff-actions";
import { buffGroups as categories, buffPreset } from "./buff-duration";
import { canCreate } from "./feature-creation";
import { addBuff } from "./feature-picker";
import type { CombatState } from "./combat-state";
import type { Cells, SheetGroup, WidgetData, WidgetDef } from "./contract";

const grid=[
  ["bleeding","流血","Bleeding","strike"],["blind","目盲","Blinded","sight"],
  ["confused","困惑","Confused","charm"],["cowering","畏缩","Cowering","dark"],
  ["dazed","晕眩","Dazed","time"],["dazzled","目眩","Dazzled","light"],
  ["deafened","耳聋","Deafened","sound"],["disabled","失能","Disabled","heal"],
  ["dying","濒死","Dying","death"],["entangled","纠缠","Entangled","nature"],
  ["exhausted","力竭","Exhausted","move"],["fatigued","疲乏","Fatigued","boots"],
  ["frightened","惊惧","Frightened","dark"],["panicked","恐慌","Panicked","charm"],
  ["shaken","战栗","Shaken","target"],["grappled","擒抱","Grappled","fist"],
  ["helpless","无助","Helpless","bind"],["invisible","隐形","Invisible","cloak"],
  ["nauseated","反胃","Nauseated","bottle"],["paralyzed","麻痹","Paralyzed","bind"],
  ["petrified","石化","Petrified","earth"],["pinned","压制","Pinned","shield"],
  ["prone","倒地","Prone","move"],["sickened","恶心","Sickened","poison"],
  ["stunned","震慑","Stunned","bolt"],["staggered","恍惚","Staggered","time"],
  ["unconscious","昏迷","Unconscious","death"]
] as const;
export const buffDefs:readonly WidgetDef[]=[
  {id:"conditions",cn:"状态",en:"Conditions",fields:grid.map(([id,cn,en])=>[id,cn,en])},
  {id:"buffs-grouped",cn:"增益",en:"Buffs",fields:[["add","添加","Add"],["browse","浏览增益","Browse buffs"]],
    columns:[["name","名称","Name"],["duration","持续时间","Duration"],["level","等级","Level"],
      ["uses","次数","Uses"],["trigger","发动","Trigger"],["enabled","启用","Enabled"]]}
];

function conditionGrid(state:CombatState):WidgetData {
  const {ctx:{actor:a,mode,say,editable,gm},battle,mods,pref}=state;
  const life=healthState(a),timed=visibleTimers(a),policy=conditionPolicy(a);
  const native=(a as typeof a & {statuses?:Set<string>}).statuses;
  const derived=new Set<string>(mods.conditions);
  if (a.system.survival?.bleed) derived.add("bleeding");
  if (life==="dying" || life==="disabled") derived.add(life);
  if (["unconscious","dying","dead","stable"].includes(life)) derived.add("unconscious");
  if (battle && grapple(battle.c,battle.p.id)) derived.add("grappled");
  if (battle && veil(battle.c,battle.p.id)) derived.add("invisible");
  for (const key of ["dazed","staggered"] as const) if (stacked(mods.list,key)>0) derived.add(key);
  const fields:Cells={};
  for (const [key,,,icon] of grid) {
    const known=conditions.find(k=>k===key);
    const source=known?policy(known):undefined,immune=source?.immune;
    const applied=derived.has(key) || !!native?.has(key);
    const active=applied || pref.markers.has(key);
    const sources=timed.filter(t=>t.kind==="condition" && t.key===key);
    const fixed=applied && (!known || !mods.conditions.has(key) || source?.fixed ||
      sources.length>(battle?0:1));
    const marker=!known && !applied && !["bleeding","disabled","dying","grappled","invisible","dazed","staggered"].includes(key);
    const mark=()=>{if (active) pref.markers.delete(key);else pref.markers.add(key);};
    const run=immune || fixed || mode==="waiting"?undefined:known?effectAction(state,{kind:"condition",key:known},!active):
      marker && editable?state.action(mark):undefined;
    const hint=marker?say("仅本机标记，遭遇切换时重置；不改变规则或 Token","Local marker until encounter change; no rules or token effects"):
      immune?say("免疫或已被规则压制","Immune or suppressed by a rule"):
      !known || fixed?say("来自生命、能力、关系或计时来源；请在来源处调整","Managed by health, ability, relation or timer source"):
      mode==="waiting"?say("等待回合，只读","Waiting for turn; read only"):
      [!gm && say("提交 GM 核准","GM review"),mode==="turn"?say("战斗账本 · 1 轮","Battle ledger · 1 round"):
        say("世界计时 · 6 秒，结算到期后解除","World timer · 6 seconds; removed on expiry settlement")].filter(Boolean).join(" · ");
    fields[key]={text:immune?say("免疫","Immune"):marker?say(active?"已标记":"标记",active?"Marked":"Mark"):
      active?say("生效","Active"):"—",image:icons[icon],active,disabled:!run,run,
      detail:[hint,...sources.map(t=>timerLabel(t,say("秒","s")))].join(" · ")};
  }
  return {fields};
}

function buffs(state:CombatState):WidgetData {
  const {ctx:{actor:a,mode,say,gm,editable,browse},battle}=state;
  const groups:SheetGroup[]=categories.map(([id,cn,en])=>({id,title:say(cn,en),rows:[]}));
  const rows=(type:typeof categories[number][0])=>groups.find(g=>g.id===type)!.rows;
  const enabled={text:say("生效","Active"),active:true};
  const duration=(n:number|null)=>n===null?say("持续","Ongoing"):`${n} ${say("轮","rounds")}`;
  for (const timer of visibleTimers(a)) {
    if (timer.kind!=="spell") continue;
    const spell=byId.get(timer.key);
    if (!spell) continue;
    rows("spell").push({id:`timer-${timer.id}`,cells:{name:{text:text(spell).name,image:icons.spell},
      level:{text:`CL ${timer.level}`},duration:{text:timerLabel(timer,say("秒","s"))},enabled}});
  }
  if (battle) {
    const {c,p}=battle;
    const events=new Map(history(c).map(e=>[`${e.id}:${p.id}`,e]));
    for (const [index,g] of liveGrants(c,p.id).entries()) {
      const event=events.get(g.key),spell=byId.get(g.spell);
      const end=event && g.rounds!==null?event.clock.round+g.rounds:event?.magic?.end?.round??event?.expiry?.round;
      rows(spell?"spell":"temp").push({id:`grant-${index}`,cells:{
        name:{text:spell?text(spell).name:say("战斗效果","Combat effect"),image:icons.buff},
        duration:{text:end===undefined?duration(g.rounds):say(`至第 ${end} 轮`,`Until round ${end}`)},enabled}});
    }
  }
  const sources=new Set(activeRules(a).map(r=>r.source));
  for (const item of state.visible) {
    const s=item.system,buff=item.type==="buff",ability=state.ability(item),t=ability?.t;
    const d=s.details,passive=!!s.house?.entries?.length || !!d?.changes?.length;
    if (!buff && !(["feat","gear"].includes(item.type) && (passive || t?.fail?.rules.length || t?.success?.rules.length))) continue;
    const spell=byId.get(d?.spell??t?.spell??s.contentId??"");
    const periods=[...new Set([t?.fail?.rounds,t?.success?.rounds,t && spell?rounds(spell.rule.duration,t.cl):undefined]
      .filter((v):v is number=>v!=null && v!==0))];
    const type=item.type==="gear"?"item":item.type==="feat"?"feat":categories.find(([id])=>id===d?.subType)?.[0]??
      (spell?"spell":periods.length?"temp":passive || s.sizeChange?"perm":"misc");
    const active=buff?buffActive(item):sources.has(`item:${item.id}`);
    const run=buff && typeof s.enabled==="boolean" && (active || state.access(s).availability==="allowed" &&
      (!d?.spell || state.access({contentId:d.spell}).availability==="allowed"))?
      effectAction(state,{kind:"buff",key:item.id},!active):undefined;
    const view=itemView(item);
    const indefinite=passive || s.sizeChange;
    const expired=buff && s.enabled!==false && d?.expiresAt!=null && !active;
    const remaining=active && d?.expiresAt!=null?`${Math.ceil(d.expiresAt-game.time.worldTime)} ${say("秒","s")}`:undefined;
    const level=d?.level??t?.cl;
    const summary=buff && d?.spell && spell && buffSpells.has(d.spell)?buffPreset(d.spell,level).summary:"";
    const local=summary && spell && item.name===spell.name?text(spell):undefined;
    rows(type).push({id:item.id,cells:{
      name:{text:local?.name??view.name,image:item.img,detail:[local?.summary??view.description,summary].filter(Boolean).join("\n"),
        run:()=>item.sheet.render({force:true})},
      duration:{text:remaining??d?.duration??(periods.length?periods.map(duration).join(" / "):indefinite?say("启用期间","While enabled"):"—"),
        detail:d?.duration},
      level:{text:level?`CL ${level}`:String(s.rank??"—")},uses:ability?.uses,trigger:expired?undefined:ability?.use,
      enabled:buff?{active,text:active?say("已启用","Enabled"):expired?say("到期 · 重启","Expired · Restart"):say("已停用","Disabled"),disabled:!run,run,
        detail:!gm && run?say("提交 GM 核准","Request GM approval"):undefined}:
        passive?active?enabled:{text:"—"}:undefined
    }});
  }
  return {groups,fields:{add:canCreate(state.ctx)?{text:say("+ 添加增益","+ Add buff"),run:()=>addBuff(state.ctx)}:undefined,
    browse:{text:say("浏览增益","Browse buffs"),
    run:editable && mode!=="waiting"?state.action(()=>browse("buff")):undefined}}};
}

export function buffWidgets(state:CombatState) {
  return {conditions:conditionGrid(state),"buffs-grouped":buffs(state)};
}
