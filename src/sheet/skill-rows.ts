import { label } from "../character/actor";
import { branchSkill, groups, isGroup, parentSkill, type Group } from "../character/branches";
import { addBranch } from "../character/branches-card";
import { pickBranch } from "../character/branches-ui";
import { load } from "../character/rules";
import { stature } from "../character/stature";
import { itemView, skillLabel } from "../content/view";
import { levelPenalty } from "../depth/rules";
import { wounds } from "../depth/wounds";
import { validateDetails } from "../item/details";
import { carriedInventory } from "../quarter/load";
import { skillModifier } from "../spells/cast";
import { readable } from "./combat-state";
import { canCreate, createOnSheet } from "./feature-creation";
import type { SheetContext, SheetRow } from "./contract";

const signed=(v:number)=>v>=0?`+${v}`:String(v);
async function newBranch(ctx:SheetContext,group:Group) {
  ctx.verify();
  if (ctx.hero) return addBranch(ctx.actor,group);
  const result=await pickBranch(group,20);
  if (!result) return;
  const skill=branchSkill(result.id,result.name);
  return createOnSheet(ctx,{kind:"skill",group,name:skillLabel(skill),skill:{
    ability:skill.ability,rank:result.rank,classSkill:false,trained:skill.trained,acp:!!skill.penalty,
    background:group==="lore" || group==="artistry"
  }});
}

export function skillParents(ctx:SheetContext) {
  const {actor,hero,say}=ctx;
  const parents=new Map<Group,SheetRow>();
  for (const group of groups) {
    const skill=parentSkill(group);
    const classSkill=hero && skill.classes.some(job=>Object.entries(hero.levels).some(([id,n])=>job===id && n>0));
    const add=canCreate(ctx) && (!hero || hero.level && actor.type==="character")?
      {text:say("+ 添加子技能","+ Specialty"),run:()=>newBranch(ctx,group)}:undefined;
    parents.set(group,{id:`parent-${group}`,children:[],cells:{name:{text:say(skill.cn,skill.en)},roll:add,
      ability:{text:label(skill.ability)},trained:skill.trained?{text:"RT"}:undefined,classSkill:classSkill?{text:"✓"}:undefined}});
  }
  return parents;
}

export function customSkills(ctx:SheetContext,canRoll:boolean,parents:Map<Group,SheetRow>) {
  const {actor:a,hero,effects,say}=ctx;
  const rows:SheetRow[]=[];
  let penalty=hero?.enc.penalty;
  for (const i of ctx.items) {
    if (i.type!=="skill" || i.system.contentId || i.system.enabled===false || !i.system.details?.skill ||
        !readable(a,i,ctx.viewer)) continue;
    let details;
    try {details=validateDetails(i.system.details);}
    catch {continue;}
    const skill=details.skill;
    if (!skill) continue;
    const {ability,classSkill,trained,rank,background}=skill,cs=classSkill && rank>0?3:0;
    const modifier=hero?.mods[ability]??ctx.breakdowns?.get(ability)?.modifier;
    if (skill.acp && penalty==null) {
      const str=ctx.breakdowns?.get("str")?.total;
      if (str!=null) penalty=load(str,stature(a).current,carriedInventory(a)).penalty;
    }
    const acp=skill.acp?penalty==null?undefined:-penalty:0;
    const extra=effects?skillModifier({id:i.id,ability,rank},effects.list,effects.conditions):0;
    const misc=extra-(hero?.negativePenalty??levelPenalty(a))-(hero?.woundPenalty??wounds(a).penalty);
    const total=modifier==null || acp==null?undefined:rank+cs+modifier+acp+misc;
    const view=itemView(i),name=view.name+(background?say(" · 背景"," · Background"):"");
    const detail=total==null?say("属性或护甲减值未核定","Ability or armor penalty unavailable"):
      `${rank} ${signed(cs)} ${signed(modifier!)} ${signed(acp!)} ${signed(misc)} = ${total}`;
    const usable=canRoll && total!=null && (!trained || rank>0);
    const row:SheetRow={id:`skill-${i.id}`,cells:{
      name:{text:name,detail:view.description,run:()=>i.sheet.render({force:true})},
      roll:{text:"d20",disabled:!usable,run:usable?()=>ctx.roll(name,total,detail):undefined},
      total:{text:total==null?"—":signed(total),detail},ability:{text:label(ability)},rank:{text:String(rank)},
      classSkill:classSkill?{text:cs?"✓ +3":"✓"}:undefined,trained:trained?{text:"RT"}:undefined,
      modifier:{text:modifier==null?"—":signed(modifier)},acp:skill.acp?{text:String(acp??"—")}:undefined,misc:{text:signed(misc)}
    }};
    const group=details.subType;
    if (group && isGroup(group)) parents.get(group)!.children!.push(row);
    else rows.push(row);
  }
  return rows;
}
