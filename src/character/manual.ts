import { cn, designated, guard, stamp, write, type Actor } from "./actor";
import { mod } from "./rules";
import { skills } from "./skills";
import { stature } from "./stature";
import { skillLabel } from "../content/view";
import { family } from "../content/catalog";
import { damagePenalty, levelPenalty } from "../depth/rules";
import { wounds } from "../depth/wounds";
import { oneShotRollHint, readOnlyModifiers } from "../depth/service";
import { manualSkillsSchema, type ManualSkill } from "../exchange/pf1-actor";
import { scope } from "../lab/authority";
import { LabError } from "../lab/settlement";
import { skillModifier } from "../spells/cast";
import { button, esc, input } from "../spells/display";
import { timedAbilityBoosts } from "../time/effects";
import { explore, playMode } from "../ux/exploration";
import { showInMode } from "../hud/free";

const known=new Map(skills.map(s=>[s.id,s]));
const say=(zh:string,en:string)=>cn()?zh:en;
export function manualSkillName(row:ManualSkill) {
  const skill=known.get(row.key);
  const base=skill?skillLabel(skill):row.name??row.key;
  const kind=family(row.key);
  if (!row.branch && (!kind || kind==="knowledge")) return base;
  const group=kind?base.split(/[（(]/)[0].trim():base;
  if (!row.branch) return group;
  return cn()?`${group}（${row.branch}）`:`${group} (${row.branch})`;
}

export function canRollManualSkill(row:ManualSkill) {
  return !known.get(row.key)?.trained || (row.rank??0)>0;
}
export function manualSkillTotal(a:Actor,id:string):number|null {
  const s=a.system,row=s.manualSkills?.find(r=>r.id===id);
  if (s.build || !row || row.total==null || !Number.isSafeInteger(row.total)) return null;
  const body=stature(a);
  if (body.conflict) return null;
  const k=row.ability,base=s.npcScores?.[k];
  const change=timedAbilityBoosts(a)[k]-(s.abilityDrain?.[k]??0)+(k==="str" || k==="dex"?body[k]:0);
  if (base==null && change%2) return null;
  const delta=base==null?change/2:mod(Math.max(0,base+change))-mod(base);
  const size=row.key==="stealth" || row.key==="fly"?body.current[row.key]-body.original[row.key]:0;
  return row.total+delta+size-damagePenalty(s,k)-levelPenalty(a)-wounds(a).penalty;
}

async function edit(a:Actor,row:ManualSkill,branch=false) {
  const expected=stamp(a);
  guard(a,expected);
  const data=await input(manualSkillName(row),`<p>${say("填写原始总加值，不含本系统临时修正。留空表示未知。","Enter the original total without temporary adjustments. Blank means unknown.")}</p>
    ${branch?`<label>${say("分支","Branch")}<input name="branch" maxlength="128" required></label>`:""}
    <label>${say("级数","Ranks")}<input type="number" min="0" max="100" name="rank" value="${row.rank??""}"></label>
    <label>${say("本职","Class skill")}<select name="cs">${[null,true,false].map(v=>
      `<option value="${v}" ${v===row.cs?"selected":""}>${v===null?"—":v?"★":say("否","No")}</option>`).join("")}</select></label>
    <label>${say("总加值","Total")}<input type="number" min="-10000" max="10000" name="total" value="${row.total??""}"></label>`);
  if (!data) return;
  const nullable=(v:unknown)=>v==null || v===""?null:Number(v);
  const rows=a.system.manualSkills??[],label=String(data.branch??"").trim();
  if (branch && rows.some(r=>r.key===row.key && r.branch?.toLowerCase()===label.toLowerCase())) throw new LabError("Conflict");
  const changed={...row,...(branch && {branch:label,id:`${row.key}:${foundry.utils.randomID()}`}),
    rank:nullable(data.rank),total:nullable(data.total),cs:data.cs==="null"?null:data.cs==="true"};
  const value=manualSkillsSchema.safeParse([...rows.filter(r=>r.id!==changed.id),changed]);
  if (!value.success) throw new LabError("Manual");
  await write(a,expected,{"system.manualSkills":value.data},
    ()=>JSON.stringify(a.system.manualSkills)===JSON.stringify(value.data));
}

export {edit as editManualSkill,roll as rollManualSkill};
async function roll(a:Actor,row:ManualSkill) {
  const mode=playMode(a);
  if (mode==="waiting") throw new LabError("StaleTurn");
  if (!game.user.isGM && mode==="free") return explore(a,{kind:"check",key:row.id});
  const expected=stamp(a);
  const check=()=>{
    if (playMode(a)!==mode) throw new LabError("StaleTurn");
    if (a.system.build || a.isToken || !a.isOwner || !a.visible || game.actors.get(a.id)!==a ||
        !a.testUserPermission(game.user,"OWNER") || expected!==stamp(a)) throw new LabError("Conflict");
    const current=a.system.manualSkills.find(s=>s.id===row.id);
    const total=manualSkillTotal(a,row.id);
    if (!current || !canRollManualSkill(current) || total===null) throw new LabError("Manual");
    if (!designated() || (game.user.role??game.data.users.find(u=>u._id===game.user.id)?.role)!==CONST.USER_ROLES.GAMEMASTER)
      return {total,modifier:0,notice:say("仅手填值及属性、体型与等级修正","Manual value, ability, size and level changes only")};
    guard(a,expected);
    const ctx=readOnlyModifiers(a);
    return {total,modifier:skillModifier({id:row.key,ability:row.ability,rank:row.rank??undefined},ctx.list,ctx.conditions),
      notice:ctx.omittedOneShot?oneShotRollHint():""};
  };
  const result=check();
  const die=await new foundry.dice.Roll("1d20").evaluate({allowInteractive:true});
  if (JSON.stringify(result)!==JSON.stringify(check())) throw new LabError("Conflict");
  const {total,modifier,notice}=result;
  const line=`${a.name} · ${manualSkillName(row)} · ${die.total} + (${total}) + (${modifier}) = ${die.total+total+modifier} ${notice}`;
  if (!await foundry.documents.ChatMessage.create({whisper:[game.user.id],flags:{[scope]:{skillReport:true}},content:`<p>${esc(line)}</p>`}))
    throw new LabError("Uncertain");
}

export function renderManualSkills(a:Actor,root:HTMLElement) {
  if (a.system.build || !a.isOwner || a.isToken) return;
  const parsed=manualSkillsSchema.safeParse(a.system.manualSkills??[]);
  if (!parsed.success) {root.textContent=say("技能数据需核对","Check skill data");return;}
  const rows=new Map<string,ManualSkill>(skills.map(s=>[s.id,{id:s.id,key:s.id,ability:s.ability,rank:null,cs:null,total:null}]));
  for (const row of parsed.data) rows.set(row.id,row);
  const gm=designated();
  root.textContent=say("技能 · 本职 / 级数 → 当前加值（— 未核定）","Skill · class / ranks → current bonus (— unknown)");
  for (const row of rows.values()) {
    const line=root.ownerDocument.createElement("div"),total=manualSkillTotal(a,row.id);
    line.className="flexrow";
    line.dataset.manualSkill=row.id;
    const title=root.ownerDocument.createElement("span");
    title.textContent=`${manualSkillName(row)} · ${row.cs===null?"?":row.cs?"★":"☆"} ${row.rank??"—"} → ${total??"—"}`;
    title.style.flex="3";
    line.append(title);
    if (total!==null && canRollManualSkill(row)) {
      button(line,"manualRoll",()=>roll(a,row),true);
      line.lastElementChild!.textContent="d20";
      showInMode(line.lastElementChild as HTMLElement,playMode(a),"free turn");
    }
    if (gm) {
      button(line,"manualEdit",()=>edit(a,row));
      line.lastElementChild!.textContent=say("编辑","Edit");
      if (!row.branch && family(row.key)) {
        button(line,"manualBranch",()=>edit(a,row,true));
        line.lastElementChild!.textContent=say("+ 分支","+ Branch");
      }
    }
    root.append(line);
  }
}
