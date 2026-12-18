import { sheetBreakdowns } from "../character/breakdown";
import { ruleValue } from "../character/house";
import { canReadLoadout, stature } from "../character/stature";
import { initiativeCheck } from "../depth/service";
import { sendIntent } from "../lab/intents";
import { toggle } from "../lab/options";
import { readyForPrivate } from "../lab/private-events";
import { selected, switches } from "../rules/loadout";
import { stacked } from "../spells/engine";
import { buffDefs, buffWidgets } from "./buffs";
import { attackDef, attacks, preview, signed } from "./combat-attacks";
import { combatState, type CombatState } from "./combat-state";
import type { Cells, SheetContext, WidgetData, WidgetDef } from "./contract";

const core=[
  ["babIteratives","基础攻击加值","BAB"],["meleeTotal","近战命中","Melee"],
  ["rangedTotal","远程命中","Ranged"],["cmb","战技加值","CMB"],["initiative","先攻","Initiative"]
] as const;
const stances=[
  ["power","猛力攻击","Power Attack"],["aim","致命瞄准","Deadly Aim"],
  ["expertise","寓守于攻","Combat Expertise"],["defensive","防御式战斗","Fighting Defensively"]
] as const;
export const combatDefs:readonly WidgetDef[]=[
  {id:"combat-core",cn:"战斗数据",en:"Combat",fields:core},
  {id:"stances",cn:"战斗姿态",en:"Stances",fields:[...stances,["scope","适用范围","Scope"]]},
  attackDef,...buffDefs
];

function stanceFields(state:CombatState):Cells {
  const {ctx:{actor,mode,say,gm},canAct,ready,keys,locked,pref}=state;
  const scope=mode==="free"?say("仅本机试投，不改 AC、不落账，进入战斗后重置",
    "Local test rolls only; no AC changes or settlement. Resets on combat entry."):
    mode==="waiting"?say("等待回合","Waiting for turn"):gm?say("战斗账本","Battle ledger"):say("提交战斗申请","Combat request");
  const fields:Cells={scope:{text:scope}};
  for (const key of switches) {
    const active=keys.includes(key),committed=locked.includes(key);
    const allowed=canAct && state.validBab && !committed;
    fields[key]={text:active?say("开启","On"):say("关闭","Off"),active,disabled:!allowed,
      detail:committed?say("本轮已锁定","Committed this round"):scope,
      run:allowed?state.action(()=>{
        if (mode==="free") {
          pref.stance=active?keys.filter(k=>k!==key):[...keys,key];
          return;
        }
        return gm?toggle(ready!,key):sendIntent(actor,{kind:"stance",key,enabled:!active});
      }):undefined};
  }
  return fields;
}

function coreFields(state:CombatState):Cells {
  const {ctx:{say,actor:a,hero,mode,editable,roll},mods,bab}=state;
  if (!state.validBab) return {babIteratives:{text:say("请核对 BAB","Review BAB"),tone:"danger"}};
  const body=stature(a),stats=state.ctx.breakdowns??sheetBreakdowns(a,hero);
  const iteratives=Array.from({length:Math.min(4,Math.max(1,Math.ceil(bab/5)))},(_,i)=>signed(bab-5*i)).join(" / ");
  const fields:Cells={};
  for (const [id,cn,en] of core) {
    let total:number|null=bab;
    const parts:string[]=[];
    if (id==="babIteratives") parts.push(`BAB ${iteratives}`,say("直投首击加值","Roll the first bonus"));
    else if (id==="initiative" || id==="cmb") {
      const stat=stats.get(id);
      const base=id==="initiative"?a.system.initiative:a.system.attack.cmb;
      parts.push(...stat?.rows.map(row=>`${row.name} ${signed(row.value)}`)??[],...stat?.notes??[]);
      total=base==null?null:id==="initiative"?initiativeCheck(a,mods):body.conflict?null:
        base+preview(state,a,selected(a)?.style??(a.system.magic?.bow?"bow":"main"),true).attack;
      if (!stat?.rows.length && base!=null) parts.push(`${say(cn,en)} ${signed(base)}`);
      if (total!=null && base!=null && total!==base) parts.push(`${say("状态及效果","Conditions & effects")} ${signed(total-base)}`);
    } else {
      const ranged=id==="rangedTotal",key=ranged?"dex":"str";
      const bonus=preview(state,a,ranged?"bow":"main",false,true);
      if (body.conflict) total=null;
      else if (hero) {
        const base=bab+hero.mods[key]+body.current.attack;
        const adjusted=ruleValue(base,"attack",hero.rules,hero.ruling,hero.mods,key);
        total=adjusted-hero.negativePenalty-hero.woundPenalty+bonus.attack;
        parts.push(`BAB ${signed(bab)}`,`${key.toUpperCase()} ${signed(hero.mods[key])}`,
          `${say("体型","Size")} ${signed(body.current.attack)}`,`${say("杂项","Misc")} ${signed(adjusted-base)}`,
          `${say("负向等级","Negative levels")} ${signed(-hero.negativePenalty)}`,`${say("伤势","Wounds")} ${signed(-hero.woundPenalty)}`,
          `${say("状态、姿态及效果","Conditions, stances & effects")} ${signed(bonus.attack)}`,
          say("不含具体武器及目标情境","Excludes weapon and target-specific modifiers"));
      } else {
        // A fixed NPC attack is a total for its configured style, not BAB.
        total=ranged===!!a.system.magic?.bow?a.system.attack.base+preview(state,a,selected(a)?.style??(ranged?"bow":"main")).attack:null;
        parts.push(say("按当前手填方案；未录入的另一攻击方式不推算","Current manual profile only; other style not inferred"));
      }
    }
    if (stacked(mods.list,"guidance")) parts.push(say("不计一次性加值","Excludes one-use bonuses"));
    const detail=parts.join(" · "),value=total;
    fields[id]={text:value==null?"—":id==="babIteratives"?iteratives:signed(value),detail,
      run:editable && mode!=="waiting" && (mode==="free" || !!state.ready) && value!=null && Number.isSafeInteger(value)?
        state.action(()=>roll(say(cn,en),value,detail)):undefined};
  }
  return fields;
}

export function combatWidgets(ctx:SheetContext):Record<string,WidgetData> {
  const {actor,viewer}=ctx;
  if (!["character","npc"].includes(actor.type) || viewer!==game.user || !canReadLoadout(actor) ||
      !actor.testUserPermission(viewer,"OBSERVER") || game.combat?.started && !readyForPrivate(game.combat))
    return Object.fromEntries(combatDefs.map(d=>[d.id,{}]));
  const state=combatState(ctx);
  return {"combat-core":{fields:coreFields(state)},stances:{fields:stanceFields(state)},
    "attacks-table":attacks(state),...buffWidgets(state)};
}
