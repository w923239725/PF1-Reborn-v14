import { catalog } from "../content/catalog";
import { LabError } from "../lab/settlement";
import { entryRow, pick, type PickRow } from "../picker";
import { esc, input } from "../spells/display";
import { backgroundPresets, branchId, branchName, groups, parentSkill, type Group } from "./branches";

const say=(zh:string,en:string)=>game.i18n.lang==="cn"?zh:en;
export function groupTitle(group:Group) {
  const s=parentSkill(group);
  return say(s.cn,s.en)+(group==="artistry" || group==="lore"?say("（可选）"," (optional)"):"");
}

export async function pickBranch(group:Group,cap?:number) {
  const choices:PickRow[]=catalog.flatMap(e=>e.type==="skill" && e.key===group?
    [{...entryRow(e),id:e.branch??e.en.name}]:[]);
  if (group==="artistry" || group==="lore")
    for (const [zh,en] of backgroundPresets[group]) choices.push({id:en,label:say(zh,en),aliases:[en,zh]});
  const title=groupTitle(group);
  const interactive=typeof window!=="undefined" && typeof foundry.applications.api.DialogV2==="function";
  const chosen=interactive?await pick({title,rows:choices,custom:true,placeholder:say("搜索预设或输入分支名","Find a preset or type a specialty")}):undefined;
  if (interactive && !chosen) return;
  const answer=chosen && cap===undefined?{rank:0,branch:""}:await input(title,
    (chosen?`<p>${esc(chosen.custom??chosen.id)}</p>`:`<input name="branch" maxlength="48" required>`)+
    (cap===undefined?"":`<label>${say("初始阶数","Starting ranks")}<input name="rank" type="number" value="0" min="0" max="${cap}" required></label>`));
  if (!answer) return;
  const name=branchName(chosen?.custom??chosen?.id??String(answer.branch??""));
  const rank=Number(answer.rank??0);
  if (!Number.isSafeInteger(rank) || rank<0 || rank>(cap??0)) throw new LabError("Invalid");
  return {id:branchId(group,name),group,name,rank};
}

export function branchButtons() {
  return groups.map(group=>`<button type="button" data-growth-branch="${group}">+ ${esc(groupTitle(group))}</button>`).join("");
}
