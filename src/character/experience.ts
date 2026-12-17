import { commit, ledger, undo, type Draft } from "../economy/ledger";
import { report, requireDirector, scope } from "../lab/authority";
import { LabError } from "../lab/settlement";
import { ratings, xpFor } from "../prep/rating";
import { pc, roster } from "../quarter/state";
import { confirm, esc, input } from "../spells/display";
import { say } from "../ux/settings";
import { designated, type Actor } from "./actor";

// AoN Character Advancement, table 3–1. Index = current level, value = next threshold.
const curves={
  fast:[0,1300,3300,6000,10000,15000,23000,34000,50000,71000,105000,145000,210000,295000,425000,600000,850000,1200000,1700000,2400000],
  medium:[0,2000,5000,9000,15000,23000,35000,51000,75000,105000,155000,220000,315000,445000,635000,890000,1300000,1800000,2550000,3600000],
  slow:[0,3000,7500,14000,23000,35000,53000,77000,115000,160000,235000,330000,475000,665000,955000,1350000,1900000,2700000,3850000,5350000]
};
export type XPMode=keyof typeof curves|"milestone";
const mode=()=>game.settings.get(scope,"xpMode");
export const threshold=(track:XPMode,level:number)=>track==="milestone"?undefined:curves[track]?.[level];
const label=(cr:number)=>cr<1?`1/${Math.round(1/cr)}`:String(cr);

export function xpDraft(cr:number):Draft {
  requireDirector();
  const track=mode(),r=roster(),amount=xpFor(cr);
  if (!ratings.includes(cr) || !amount || track==="milestone" || !Object.hasOwn(curves,track) || !r.members.length)
    throw new LabError("Invalid");
  const share=Math.floor(amount/r.members.length),remainder=amount%r.members.length;
  if (!share) throw new LabError("Invalid");
  const actors=r.members.map(id=>{
    const a=game.actors.get(id);
    if (!pc(a)) throw new LabError("Unavailable");
    return a;
  });
  const summary=`CR ${label(cr)} · ${amount} XP · ${actors.length} × ${share} XP`+
    (remainder?` · ${say("不足均分，舍去","Discarded remainder")} ${remainder}`:"");
  return {summary,steps:actors.map(a=>({kind:"xp",actor:a.id,before:a.system.experience,after:a.system.experience+share})),
    validateStep:()=>{
      requireDirector();
      const now=roster();
      if (mode()!==track || now.version!==r.version || now.members.length!==actors.length ||
          actors.some((a,i)=>!pc(a) || game.actors.get(now.members[i])!==a)) throw new LabError("Conflict");
    }};
}
async function award() {
  requireDirector();
  const title=say("出席小队 · 经验","Party XP");
  const latest=(await ledger()).filter(e=>e.phase!=="undone").at(-1);
  const available=latest?.purpose==="xp";
  const data=await input(title,`<label>CR <select name="cr">${ratings.map(n=>
    `<option value="${n}"${n===1?" selected":""}>${label(n)} · ${xpFor(n)} XP</option>`).join("")}</select></label>
    ${available?`<label><input type="checkbox" name="reverse">${say("改为撤回上笔","Undo instead")} · ${esc(latest.summary)}</label>`:""}`,
    say("预览","Preview"));
  if (!data) return;
  if (available && data.reverse===true) {
    if (await confirm(say("撤回经验","Undo XP"),latest.summary)) await undo(latest.id);
    return;
  }
  const draft=xpDraft(Number(data.cr));
  const names=draft.steps.map(s=>game.actors.get(s.actor)!.name).join(" · ");
  if (!await confirm(title,`${draft.summary}\n${names}`)) return;
  await commit("xp",undefined,()=>{draft.validateStep!();return draft;});
  ui.notifications.info(draft.summary);
}
function progress(a:Actor,root:HTMLElement) {
  root.querySelector("[data-xp]")?.remove();
  if (mode()==="milestone" || a.type!=="character" || a.system.bond || a.system.masterLink ||
      !a.testUserPermission(game.user,"OBSERVER")) return;
  const xp=a.system.experience,level=a.system.build?.steps.length,next=level?threshold(mode(),level):undefined;
  const bar=root.ownerDocument.createElement("div");
  bar.dataset.xp="";
  bar.textContent=`XP ${xp} / ${next??(level===20?"MAX":"—")} `;
  if (next) {
    const meter=bar.ownerDocument.createElement("progress");
    meter.max=next;meter.value=xp;bar.append(meter);
    if (xp>=next) {
      const notice=bar.ownerDocument.createElement("mark");
      notice.textContent=say("可升级","Level up available");
      bar.append(notice);
    }
  }
  root.prepend(bar);
}
export function initExperience() {
  const sheets=new Map<object,()=>void>();
  game.settings.register(scope,"xpMode",{type:String,scope:"world",config:true,default:"milestone",
    name:say("升级方式","Advancement"),choices:{milestone:say("里程碑","Milestones"),
      fast:say("经验 · 快","XP · Fast"),medium:say("经验 · 中","XP · Medium"),slow:say("经验 · 慢","XP · Slow")},
    onChange:()=>{for (const refresh of sheets.values()) refresh();}});
  Hooks.on("renderCreatureSheet",(app,html)=>{
    const root=html.querySelector<HTMLElement>("[data-dashboard-overview]");
    if (!root) return;
    const refresh=()=>progress(app.actor,root);
    sheets.set(app,refresh);refresh();
  });
  Hooks.on("closeApplicationV2",app=>{sheets.delete(app);});
  Hooks.on("renderActorDirectory",(app,html)=>{
    const head=html.querySelector<HTMLElement>(".directory-header")??html;
    head.querySelector("[data-award-xp]")?.remove();
    const button=head.ownerDocument.createElement("button");
    button.type="button";button.dataset.awardXp="";
    button.textContent=say("经验分发 / 撤回","Award / undo XP");
    button.addEventListener("click",async()=>{
      if (button.disabled) return;
      button.disabled=true;
      try {await award();}
      catch (error) {report(error);}
      finally {button.disabled=false;}
    });
    const refresh=()=>{button.hidden=!designated() || mode()==="milestone";};
    if (app && typeof app==="object") sheets.set(app,refresh);
    refresh();head.append(button);
  });
  for (const key of ["createSetting","updateSetting","deleteSetting"] as const)
    Hooks.on(key,s=>{if (s.key===`${scope}.labGM`) for (const refresh of sheets.values()) refresh();});
}
