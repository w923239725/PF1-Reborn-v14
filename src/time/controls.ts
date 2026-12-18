import { designated } from "../character/actor";
import { openCamp } from "../depth/camp-panel";
import { undoCamp } from "../depth/party";
import { report, requireDirector, scope } from "../lab/authority";
import { applyAppearance } from "../sdk/skin";
import { fullGM, say } from "../ux/settings";
import { currentPeriod, narrative, setTimeMode, timeLabel, timeMode } from "./narrative";
import { inEncounter, periods, type Jump } from "./plan";

const director=()=>designated() && fullGM() && game.socket.connected;
const quick:readonly [Jump,string,string][]=[
  ["explore","探索 +10 分","Explore +10 min"],["travel","赶路 +1 时","Travel +1 h"],
  ["dusk","跳至黄昏","To dusk"],["night","入夜","To night"],["dawn","次日黎明","Next dawn"]
];
export function initTimeControls(strict:()=>Promise<void>) {
  const clock=typeof CONFIG!=="undefined" && (CONFIG as typeof CONFIG & {time?:{roundTime:number;turnTime:number}}).time;
  if (clock) {clock.roundTime=6;clock.turnTime=0;}
  let dialog:foundry.applications.api.DialogV2|undefined;
  let strip:HTMLElement|undefined,busy=false;
  function draw(root:HTMLElement,compact:boolean) {
    root.replaceChildren();
    const doc=root.ownerDocument;
    const mode=timeMode(),strictMode=mode==="strict",combat=inEncounter();
    const actions=doc.createElement("div");
    actions.dataset.partyActions="";
    root.append(actions);
    const add=(key:string,label:string,work:()=>Promise<unknown>,disabled=false)=>{
      const control=doc.createElement("button");
      control.type="button";
      control.textContent=label;
      control.dataset.clockAction=key;
      control.disabled=disabled || busy;
      control.addEventListener("click",async event=>{
        if (busy || event.detail>1 || timeMode()!==mode) return;
        busy=true;
        control.disabled=true;
        try {requireDirector();await work();}
        catch (error) {report(error);}
        finally {busy=false;refresh();}
      });
      actions.append(control);
    };
    const label=timeLabel();
    if (!director()) {actions.textContent=label;return;}
    if (compact) add("panel",label,openClock);
    else {
      const heading=doc.createElement("strong");
      heading.textContent=label;
      root.prepend(heading);
    }
    add("mode",strictMode?say("严格 → 叙事","Strict → Narrative"):say("叙事 → 严格","Narrative → Strict"),
      ()=>setTimeMode(strictMode?"narrative":"strict"));
    if (strictMode) add("strict",say("精确推进与结算","Advance & settle"),strict);
    else if (!combat) {
      for (const [key,zh,en] of quick) add(key,say(zh,en),()=>narrative(key));
      const locked=!game.scenes.active || game.scenes.active.environment.darknessLock;
      if (compact) {
        const next=periods[(periods.indexOf(currentPeriod())+1)%periods.length];
        add("phase",say(`仅切${next.cn}`,`Lighting: ${next.en}`),()=>narrative({phase:next.key}),locked);
      } else {
        const select=doc.createElement("select");
        select.setAttribute("aria-label",say("场景时段","Scene period"));
        for (const p of periods) {
          const option=doc.createElement("option");
          option.textContent=say(p.cn,p.en);option.value=p.key;
          select.append(option);
        }
        actions.append(select);
        add("phase",say("纯切时段 · 仅光照","Change period · lighting only"),
          ()=>narrative({phase:periods[select.selectedIndex].key}),locked);
      }
      add("undo",say("撤回上一步","Undo step"),()=>narrative("undo"));
    }
    if (!combat) {
      add("camp",say("过夜长休 · 8 小时","Overnight · 8 h"),()=>openCamp());
      if (!compact) add("undo-camp",say("撤回扎营","Undo camp"),undoCamp);
    }
    if (!compact) {
      const hint=doc.createElement("p");
      hint.textContent=strictMode?say("分项预览秒数、效果、召唤、休息和工坊。","Preview seconds, effects, summons, rests and crafting."):
        combat?say("战斗按轮计时，每轮 6 秒。","Combat advances 6 seconds per round."):
        say("讨论时静止。跳时不自动结算，遇危险节点请用严格模式。纯切时段只改当前场景；下次跳时恢复目标时段光照，可一并撤回。",
          "Paused during discussion. Skips do not settle effects; use strict mode for risky events. A scene period override ends at the next skip. Undo restores both light and time.");
      root.append(hint);
    }
  }
  function refresh() {
    if (!game.ready || typeof document==="undefined") return;
    const panel=dialog?.element?.querySelector<HTMLElement>("[data-clock-panel]");
    if (panel && !director()) {
      panel.replaceChildren();
      void dialog?.close({animate:false}).catch(report);
    } else if (panel) draw(panel,false);
    if (!game.settings.get(scope,"nativeHUD")) {strip?.remove();return;}
    const anchor=document.getElementById("ui-top")??document.getElementById("interface");
    if (!anchor) return;
    if (!strip?.isConnected) {
      strip=document.createElement("aside");
      strip.className="reborn-party";
      strip.dataset.clockBar="";
      Object.assign(strip.style,{pointerEvents:"auto",width:"fit-content",maxWidth:"100%",padding:".2rem",alignSelf:"center"});
      if (anchor.id==="interface") Object.assign(strip.style,{position:"absolute",top:"3rem",left:"50%",transform:"translateX(-50%)"});
      anchor.append(strip);
    }
    applyAppearance(strip);
    draw(strip,true);
  }
  async function openClock() {
    requireDirector();
    if (dialog) {
      (dialog as typeof dialog & {bringToFront?:()=>void}).bringToFront?.();
      refresh();
      return;
    }
    const app=dialog=new foundry.applications.api.DialogV2({
      window:{title:say("世界时间","World time"),resizable:true},position:{width:Math.min(600,Math.floor(window.innerWidth*.95))},
      content:'<section class="reborn-party" data-clock-panel data-pf1-theme></section>',modal:false,
      buttons:[{action:"close",label:say("关闭","Close"),type:"button"}]
    });
    app.addEventListener("close",()=>{if (dialog===app) dialog=undefined;},{once:true});
    try {
      await app.render({force:true});
      const panel=app.element.querySelector<HTMLElement>("[data-clock-panel]");
      if (panel) applyAppearance(panel);
      refresh();
      app.setPosition({left:null,top:null});
    } catch (error) {dialog=undefined;throw error;}
  }
  for (const event of ["ready","canvasReady","createCombat","updateUser","userConnected"] as const) Hooks.on(event,refresh);
  for (const event of ["updateWorldTime","updateCombat","deleteCombat","updateScene"] as const) Hooks.on(event,refresh);
  for (const event of ["createSetting","updateSetting","deleteSetting"] as const) Hooks.on(event,({key})=>{
    if (["timeMode","labGM","nativeHUD","theme"].some(k=>key===`${scope}.${k}`)) refresh();
  });
  return openClock;
}
