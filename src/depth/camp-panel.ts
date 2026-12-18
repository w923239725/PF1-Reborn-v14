import type { Actor } from "../character/actor";
import { report, scope, writerEpoch } from "../lab/authority";
import { LabError } from "../lab/settlement";
import { checkRoster, roster } from "../quarter/state";
import { paintPanel } from "../ux/tool-panel";
import { esc } from "../spells/display";
import { campBlock, campMember, campPreview, campSeconds, checkCampAccess } from "./camp";
import { requestCamp } from "./camp-requests";
import { camp, undoCamp } from "./party";
import { say } from "./service";

let closeActive:(()=>void)|undefined;
export async function openCamp(actor?:foundry.documents.Actor):Promise<void> {
  checkCampAccess();
  const user=game.user,epoch=writerEpoch(),version=roster().version,from=game.time.worldTime;
  const actors=[...game.actors].filter(a=>campMember(a));
  if (actor && !actors.includes(actor) || !user.isGM && !actors.length) throw new LabError("Blocked");
  closeActive?.();
  const title=say("扎营 / 长休 · 8 小时","Camp / Long rest · 8 hours");
  const dialog=new foundry.applications.api.DialogV2({
    window:{title,resizable:true},position:{width:Math.min(680,Math.floor(window.innerWidth*.95))},
    content:'<section class="reborn-party" data-camp-panel data-pf1-panel="camp" data-pf1-theme></section>',modal:false,
    buttons:[{action:"close",label:say("关闭","Close"),type:"button"}]
  });
  const hooks:[string,unknown][]=[];
  const socket=game.socket as typeof game.socket & {on?(event:string,fn:()=>void):void;off?(event:string,fn:()=>void):void};
  let root:HTMLElement|undefined,busy=false,closed=false;
  const dispose=()=>{
    if (closed) return;
    closed=true;
    root?.replaceChildren();
    if (closeActive===close) closeActive=undefined;
    for (const [event,id] of hooks) if (typeof id==="number") Hooks.off(event,id);
    socket.off?.("disconnect",close);
  };
  const close=()=>{
    if (closed) return;
    dispose();
    void dialog.close({animate:false}).catch(report);
  };
  const validate=()=>{
    checkCampAccess();
    checkRoster(version);
    if (closed || user!==game.user || writerEpoch()!==epoch || game.time.worldTime!==from || actors.some(a=>!campMember(a)))
      throw new LabError("Conflict");
  };
  const guard=()=>{
    try {validate();return true;}
    catch {close();return false;}
  };
  closeActive=close;
  dialog.addEventListener("close",dispose,{once:true});
  try {
    await dialog.render({force:true});
    if (!guard()) return;
    const panel=dialog.element.querySelector<HTMLElement>("[data-camp-panel]");
    if (!panel) throw new LabError("Unavailable");
    root=panel;
    paintPanel(panel);
    const labels={join:say("参加","Join"),watch:say("守夜","Watch"),care:say("长期照料","Long-term care")};
    const row=(a:Actor,i:number)=>{
      const reason=campBlock(a,from+campSeconds);
      const input=(key:keyof typeof labels)=>`<td><input type="checkbox" data-camp-${key}="${i}"
        aria-label="${labels[key]} · ${esc(a.name)}"${reason?" disabled":key!=="care" && (!actor || actor===a)?" checked":""}></td>`;
      return `<tr><th scope="row">${esc(a.name)}${reason?` · ${esc(reason)}`:""}</th>${input("join")}${input("watch")}${input("care")}</tr>`;
    };
    panel.innerHTML=`<h2>${title}</h2><p>${user.isGM?say("仅结算勾选角色；其他角色的到期计时效果会一并移除。",
      "Only selected characters rest. Expired timed effects on other characters also end."):
      say("仅列出你拥有的角色。由指定 GM 批复后才会推进时间并恢复。",
        "Only your characters are shown. Time and recovery require designated GM approval.")}</p>
      <fieldset><legend>${say("守夜排班","Watch schedule")}</legend>
      <select data-camp-size aria-label="${say("轮值人数","Watch size")}">
        <option value="0">${say("无守夜","No watch")}</option><option value="1">${say("单人轮值","Single watch")}</option>
        <option value="2">${say("双人轮值","Paired watch")}</option>
      </select>
      <div data-party-matrix tabindex="0" role="region" aria-label="${say("守夜排班","Watch schedule")}"><table><thead><tr><th scope="col">${say("角色","Character")}</th>
        ${Object.values(labels).map(text=>`<th scope="col">${text}</th>`).join("")}</tr></thead>
        <tbody>${actors.map(row).join("")}</tbody></table></div></fieldset>
      <div data-party-result><h3>${say("休息预览","Rest preview")}</h3><pre data-camp-preview role="status"></pre></div>
      <div data-party-actions><button type="button" data-camp-submit>${user.isGM?say("复核并扎营","Review and camp"):
        say("提交扎营申请","Request camp")}</button>
      ${user.isGM?`<button type="button" data-camp-interrupt>${say("遭遇打断","Interrupt for encounter")}</button>
        <button type="button" data-camp-undo>${say("撤回上次扎营","Undo last camp")}</button>`:""}</div>`;
    const preview=panel.querySelector<HTMLElement>("[data-camp-preview]")!;
    const submit=panel.querySelector<HTMLButtonElement>("[data-camp-submit]")!;
    const undo=panel.querySelector<HTMLButtonElement>("[data-camp-undo]");
    const fields=panel.querySelector("fieldset")!;
    const choice=()=>{
      const size=Number(panel.querySelector<HTMLSelectElement>("[data-camp-size]")!.value) as 0|1|2;
      const ids:string[]=[],careIds:string[]=[],watch:string[]=[];
      actors.forEach((a,i)=>{
        const get=(key:keyof typeof labels)=>panel.querySelector<HTMLInputElement>(`[data-camp-${key}="${i}"]`)!;
        const join=get("join"),participating=join.checked && !join.disabled;
        const care=get("care"),guard=get("watch");
        care.disabled=!participating;
        guard.disabled=!participating || !size;
        if (!participating) return;
        ids.push(a.id);
        if (care.checked) careIds.push(a.id);
        if (size && guard.checked) watch.push(a.id);
      });
      return {ids,watch:"",care:false,careIds,shifts:{size,ids:watch}};
    };
    let revision="";
    const draw=()=>{
      if (!guard() || busy) return;
      revision="";
      submit.disabled=true;
      const draft=choice();
      if (!draft.ids.length || draft.shifts.ids.length<draft.shifts.size) {
        preview.textContent=say("请勾选参加角色及足够的守夜人。","Select participants and enough watchers.");
        return;
      }
      try {
        const plan=campPreview(draft);
        revision=plan.revision;
        preview.textContent=plan.lines.join("\n");
        submit.disabled=false;
      } catch (error) {
        preview.textContent=game.i18n.localize(`Reborn.Lab.${error instanceof LabError?error.code:"Invalid"}`);
      }
    };
    const run=async(reverse:boolean)=>{
      if (busy || !guard()) return;
      busy=fields.disabled=submit.disabled=true;
      if (undo) undo.disabled=true;
      try {
        if (reverse) await undoCamp();
        else {
          const draft=choice();
          if (!revision || campPreview(draft).revision!==revision) throw new LabError("Conflict");
          if (user.isGM) {
            if (!await camp(draft)) return;
          } else {
            await requestCamp(draft);
            ui.notifications.info(say("已私聊指定 GM，申请 10 分钟内有效。","Whisper sent to the GM. Valid for 10 minutes."));
          }
        }
        close();
      } catch (error) {report(error);}
      finally {
        busy=fields.disabled=false;
        if (undo) undo.disabled=false;
        if (!closed) draw();
      }
    };
    panel.addEventListener("change",draw);
    submit.addEventListener("click",()=>void run(false));
    undo?.addEventListener("click",()=>void run(true));
    panel.querySelector("[data-camp-interrupt]")?.addEventListener("click",()=>{
      if (busy) return;
      close();
      ui.notifications.info(say("遭遇打断，未推进时间或恢复。","Encounter interrupted camp. No time or recovery applied."));
    });
    for (const event of ["updateUser","userConnected","createCombat"] as const)
      hooks.push([event,Hooks.on(event,guard)]);
    for (const event of ["updateCombat","updateWorldTime","deleteActor"] as const)
      hooks.push([event,Hooks.on(event,guard)]);
    hooks.push(["updateActor",Hooks.on("updateActor",a=>{if (actors.includes(a)) draw();})]);
    const setting=({key}:{key:string})=>{if (key===`${scope}.partyRoster` || key===`${scope}.labGM`) guard();};
    for (const event of ["createSetting","updateSetting","deleteSetting"] as const) hooks.push([event,Hooks.on(event,setting)]);
    if (socket.on && socket.off) socket.on("disconnect",close);
    draw();
    dialog.setPosition({left:null,top:null});
  } catch (error) {close();throw error;}
}
