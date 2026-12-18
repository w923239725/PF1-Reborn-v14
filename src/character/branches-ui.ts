import { catalog } from "../content/catalog";
import { displayLabel } from "../content/view";
import { LabError } from "../lab/settlement";
import { esc, input } from "../spells/display";
import { backgroundPresets, branchId, branchName, groups, parentSkill, type Group } from "./branches";

const say=(zh:string,en:string)=>game.i18n.lang==="cn"?zh:en;
export function groupTitle(group:Group) {
  const s=parentSkill(group);
  return say(s.cn,s.en)+(group==="artistry" || group==="lore"?say("（可选）"," (optional)"):"");
}

export async function pickBranch(group:Group,cap?:number) {
  const choices=catalog.flatMap(e=>e.type==="skill" && e.key===group?
    [{name:e.branch??e.en.name,label:displayLabel(e)}]:[]);
  if (group==="artistry" || group==="lore")
    for (const [zh,en] of backgroundPresets[group]) choices.push({name:en,label:say(zh,en)});
  const answer=await input(groupTitle(group),`<label>${say("常用预设","Presets")}<select name="preset">
    <option value="">—</option>${choices.map(c=>`<option value="${esc(c.name)}">${esc(c.label)}</option>`).join("")}
    </select></label><label>${say("或自定义分支名","Or enter a specialty")}<input name="branch" maxlength="48"></label>`+
    (cap===undefined?"":`<label>${say("初始阶数","Starting ranks")}<input name="rank" type="number" value="0" min="0" max="${cap}" required></label>`));
  if (!answer) return;
  const name=branchName(String(answer.branch??"").trim() || String(answer.preset??""));
  const rank=Number(answer.rank??0);
  if (!Number.isSafeInteger(rank) || rank<0 || rank>(cap??0)) throw new LabError("Invalid");
  return {id:branchId(group,name),group,name,rank};
}

export function branchButtons() {
  return groups.map(group=>`<button type="button" data-growth-branch="${group}">+ ${esc(groupTitle(group))}</button>`).join("");
}
