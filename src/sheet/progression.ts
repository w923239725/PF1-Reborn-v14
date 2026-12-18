import { label, stamp } from "../character/actor";
import { hasBranch, isGroup } from "../character/branches";
import { canRollManualSkill, editManualSkill, manualSkillName, manualSkillTotal, rollManualSkill } from "../character/manual";
import { featSlots, rankBudget } from "../character/rules";
import { skills } from "../character/skills";
import { wizard } from "../character/wizard";
import { canUpgrade } from "../character/birth";
import { classPools, definition, pathsFor, specialties, traits } from "../content/character";
import { sealedLocaleItem } from "../content/actor-locale";
import { featureGroup } from "../content/ordering";
import { configurePaths, poolControls, poolUnit, rollSkill, spendFreePool, spendResource } from "../content/panel";
import { growthLabel, itemView, skillLabels, visibleRanks } from "../content/view";
import { displayUsesLeft } from "../lab/actions";
import { activeTurn } from "../lab/turn";
import { sendIntent } from "../lab/intents";
import { LabError } from "../lab/settlement";
import { skillModifier } from "../spells/cast";
import { canExploreAction } from "../ux/exploration";
import type { modifiers } from "../depth/service";
import type { ManualSkill } from "../exchange/pf1-actor";
import type { Cells, SheetContext, SheetGroup, SheetRow, WidgetData } from "./contract";
import { combatState } from "./combat-state";
import { canCreate, sections } from "./feature-creation";
import { addFeature, addSkill } from "./feature-picker";
import { featureControls, useAmount } from "./feature-actions";
import { customSkills, skillParents } from "./skill-rows";

export const signed=(n:number)=>n>=0?`+${n}`:String(n);
export const text=(n?:string|number|null)=>({text:n==null || n===""?"—":String(n)});

export function skillsWidget(ctx:SheetContext,effects:ReturnType<typeof modifiers>|undefined):WidgetData {
  const {actor:a,hero:d,say,editable,gm,mode}=ctx;
  const fields:Cells={},rows:SheetRow[]=[];
  const parents=skillParents(ctx);
  const canRoll=editable && mode!=="waiting" && (gm || mode==="free" && canExploreAction(a));
  if (d) {
    const total=rankBudget(d,a.system.build?.race==="human");
    const names=skillLabels(a),ranks=visibleRanks(a,d);
    const used=ranks.reduce((sum,r)=>sum+r.rank,0);
    fields.budget={text:`${used} / ${total}`,progress:{value:used,max:total}};
    const branches=new Set(specialties(a).filter(s=>ctx.items.some(i=>i.id===s.itemId)).map(s=>s.id));
    for (const r of ranks) {
      const extra=effects?skillModifier(r,effects.list,effects.conditions):0;
      const total=r.total+extra,cs=r.classSkill && r.rank?3:0,acp=-r.penalty*d.enc.penalty,ability=d.mods[r.ability];
      const misc=total-r.rank-cs-acp-ability;
      const detail=`${r.rank} ${signed(cs)} ${signed(acp)} ${signed(ability)} ${signed(misc)} = ${total}\n`+
        `${say("含临时修正","Includes situational modifiers")} ${signed(extra)}`;
      if (isGroup(r.id) && !branches.has(r.id) && !a.system.build?.steps.some(s=>hasBranch(s,r.id))) continue;
      const key=r.id.split(":")[0],target=isGroup(key)?parents.get(key)!.children!:rows;
      target.push({id:r.id,cells:{
        name:text(names(r)),roll:{text:"d20",disabled:!canRoll || r.trained && !r.rank,
          run:()=>a.isToken?ctx.roll(names(r),total,detail):rollSkill(a,r.id)},
        total:{text:signed(total),detail},rank:text(r.rank),classSkill:text(cs?"✓ +3":r.classSkill?"✓":""),
        acp:text(r.penalty?acp:null),trained:text(r.trained?"RT":""),ability:text(label(r.ability)),modifier:text(signed(ability)),misc:text(signed(misc))
      }});
    }
  } else {
    const manual=new Map<string,ManualSkill>(skills.map(s=>[s.id,{id:s.id,key:s.id,ability:s.ability,rank:null,cs:null,total:null}]));
    for (const r of a.system.manualSkills??[]) manual.set(r.id,r);
    for (const r of manual.values()) {
      const base=manualSkillTotal(a,r.id);
      const extra=effects?skillModifier({id:r.key,ability:r.ability,rank:r.rank??undefined},effects.list,effects.conditions):0;
      if (isGroup(r.key) && !r.branch && r.total==null && r.rank==null) continue;
      const target=isGroup(r.key)?parents.get(r.key)!.children!:rows;
      target.push({id:r.id,cells:{
        name:{text:manualSkillName(r),run:gm && !a.isToken?()=>editManualSkill(a,r):undefined},
        roll:{text:"d20",disabled:!canRoll || base===null || !canRollManualSkill(r),
          run:()=>a.isToken && base!==null?ctx.roll(manualSkillName(r),base+extra):rollManualSkill(a,r)},
        total:text(base===null?null:signed(base+extra)),rank:text(r.rank),classSkill:text(r.cs?"✓":""),ability:text(label(r.ability)),
        trained:text(skills.find(s=>s.id===r.key)?.trained?"RT":""),misc:text(extra?signed(extra):null)
      }});
    }
  }
  const extra=customSkills({...ctx,effects},canRoll,parents);
  rows.push(...parents.values(),...extra);
  if (canCreate(ctx)) {
    const add={text:say("+ 添加自定义技能","+ Add custom skill"),run:()=>addSkill(ctx)};
    fields.addSkill=add;
    rows.push({id:"add-custom-skill",cells:{name:add}});
  }
  fields.hint=text(say("RT 需受训；— 未核定。预览不计一次性加值，以结算为准。","RT requires training. — unverified. Previews exclude one-use bonuses."));
  return {fields,groups:[{id:"skills",title:say("检定","Checks"),rows,open:true}]};
}

export function featuresWidget(ctx:SheetContext):WidgetData {
  const {actor:a,hero:d,say,editable,gm,mode}=ctx;
  const items=ctx.items.filter(i=>["feat","trait","race","class"].includes(i.type) && !sealedLocaleItem(i));
  const state=editable && items.length?combatState(ctx):undefined;
  const groups:SheetGroup[]=sections.map(([id,cn,en])=>({id,title:say(cn,en),open:true,rows:[],
    tools:{add:canCreate(ctx)?{text:say("+ 添加","+ Add"),run:()=>addFeature(ctx,id)}:undefined}}));
  const rows=(id:string)=>groups.find(g=>g.id===id)!.rows;
  const build=a.system.build,fields:Cells={};
  if (d && build) {
    let quota=0,used=0;
    for (const [index,step] of build.steps.entries()) {
      const slots=featSlots({...build,steps:build.steps.slice(0,index)},step.job,step.specializations);
      quota+=slots.general+Number(slots.fighter)+Number(step.choice==="combatTrick" && d.features.includes("combatTrick"));
      used+=step.feats.length;
      for (const feat of step.feats) rows("feat").push({id:`${index}-${feat}`,cells:{name:text(growthLabel(feat)),source:text(`${label(step.job)} · ${index+1}`)}});
      for (const key of [...step.variants,...step.specializations?.map(s=>s.contentId)??[]])
        rows("template").push({id:`${index}-${key}`,cells:{name:text(growthLabel(key)),source:text(label(step.job))}});
    }
    fields.quota={text:`${used} / ${quota}`,progress:{value:used,max:quota}};
    if (editable && canUpgrade(a)) fields.advance={text:say("升级","Level up"),run:()=>wizard(a)};
    for (const key of d.features) rows("classFeat").push({id:key,cells:{name:text(growthLabel(key)),source:text(say("成长","Build"))}});
    rows("racial").push({id:build.race,cells:{name:text(label(build.race)),source:text(say("基础种族","Ancestry"))}});
  }
  const chosen=traits(a);
  for (const item of items) {
    if (state && !state.visible.includes(item)) continue;
    const group=item.system.details?.subType==="template"?"template":item.type==="race"?"racial":item.type==="class"?"classFeat":featureGroup(item);
    const view=itemView(item),tech=item.system.technique;
    const off=item.system.enabled===false || chosen.some(t=>t.item===item && !t.active);
    const entry=item.type==="class"?definition(item):undefined;
    const path=entry?.type==="class" && entry.key!=="magus" && d?.levels[entry.key] && !off &&
      canCreate(ctx) && pathsFor(entry,d).length && (entry.key!=="wizard" || d.features.includes("specialist"))?
      {text:say("能力路径","Paths"),run:()=>configurePaths(a,item,entry)}:undefined;
    const counters=state?featureControls(state,item,off):{
      uses:text(tech?tech.uses?displayUsesLeft(a,item):"∞":item.system.details?.charges),
      maximum:text(tech?.uses??item.system.details?.maximum)
    };
    rows(group).push({id:item.id,cells:{
      name:{text:view.name,detail:view.description,run:()=>item.sheet.render({force:true})},
      source:text(off?say("关闭 / 压制","Off / suppressed"):say("条目","Item")),
      action:path??text(tech?.action),...counters
    }});
  }
  const expected=stamp(a);
  for (const p of classPools(a,d)) {
    if (!items.some(i=>i.id===p.itemId) || !p.available) continue;
    const v=a.system.extensions.pools[p.key],ctrl=poolControls(a,p);
    const cells:Cells={name:text(say(p.cn,p.en)),source:text(label(p.job)),
      uses:text(`${p.atWill?"∞":v?Math.max(0,v.max-v.spent):0} ${poolUnit(p.unit)}`),maximum:text(p.atWill?"∞":v?.max??0)};
    if (ctrl && v && !p.atWill && editable && !a.isToken && (gm || !ctx.viewer.isGM)) {
      if (mode==="free" && canExploreAction(a) && ctrl.spend && d) {
        const left=v.max-v.spent;
        cells.uses={text:String(left),input:"number",min:0,detail:`${poolUnit(p.unit)} · `+
          say("仅可减少，恢复请撤回或休息。","Spend only; undo or rest to recover."),run:async raw=>{
            ctx.verify();
            const amount=left-useAmount(raw,left,left);
            if (amount) await spendFreePool(a,p.key,amount);
          }};
      }
      if (mode==="free"?canExploreAction(a):mode==="turn") cells.spend={text:`−${ctrl.step}`,disabled:!ctrl.spend,run:()=>{
        if (mode==="free") return spendFreePool(a,p.key,ctrl.step);
        if (!gm) return sendIntent(a,{kind:"pool",key:p.key});
        if (activeTurn()?.actor!==a) throw new LabError("StaleTurn");
        return spendResource(a,p.key,false,expected,ctrl.round,ctrl.step);
      }};
      if (gm && ctrl.undo) cells.undo={text:"↶",run:()=>spendResource(a,p.key,true,expected,ctrl.round)};
    }
    rows("classFeat").push({id:p.key,cells});
  }
  return {fields,groups};
}
