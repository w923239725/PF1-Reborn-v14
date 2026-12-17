import { esc, confirm, input } from "../spells/display";
import { LabError } from "../lab/settlement";
import { report } from "../lab/authority";
import { enabled, guard, readPrep, say, undoPrep, type Batch } from "./store";
import { encounterPanel } from "./encounter-panel";
import { menuData, tools } from "./encounter";
import { checkClear, clearEncounter } from "./generate";
import { calibrate, checkGridUndo, restoreGrid } from "./grid";
import { pairPanel, removeRegions } from "./pair";
import { closeLootEncounter } from "./retire";

async function gridPicker() {
  guard();
  const scenes=[...game.scenes].filter(s=>s.grid.type===CONST.GRID_TYPES.SQUARE);
  const data=await input(say("网格标定","Grid calibration"),`<select name="scene">${scenes.map(s=>
    `<option value="${s.id}" ${s.active?"selected":""}>${esc(s.name)}</option>`).join("")}</select>`);
  if (!data) return;
  const scene=scenes.find(s=>s.id===data.scene);
  if (!scene) throw new LabError("Terrain");
  await calibrate(scene);
}
function undo(b:Batch) {
  if (b.kind==="grid") return undoPrep(b,restoreGrid,checkGridUndo);
  return undoPrep(b,b.kind==="pair"?removeRegions:clearEncounter,checkClear);
}
async function cleanup() {
  guard();
  const batches=(await readPrep()).batches.filter(b=>b.phase!=="retiring");
  if (!batches.length) return ui.notifications.info(say("没有待清理批次。","No batches to clear."));
  const labels={pair:say("通道","Passage"),grid:say("网格","Grid"),encounter:say("遭遇","Encounter")};
  const data=await input(say("清场 / 撤销","Clear / undo"),`<select name="batch">${batches.reverse().map(b=>
    `<option value="${b.id}">${b.phase!=="done"?"⚠ ":""}${labels[b.kind]} · ${esc(b.title)} · ${b.id.slice(-5)}</option>`).join("")}</select>`);
  if (!data) return;
  guard();
  const b=batches.find(row=>row.id===data.batch);
  if (!b) throw new LabError("Conflict");
  if (b.combat && [...game.combats].some(c=>c.id===b.combat && c.started)) {
    ui.notifications.warn(say("本次战斗仍在进行，请先结束战斗再清场。","End this combat before clearing the encounter."));
    return;
  }
  const warning=b.kind==="grid"?say("还原标定前的网格和坐标。","Restore original grid and positions."):
    b.kind==="pair"?say("仅清除这对通道，不移动棋子。","Remove this pair only; tokens will not move."):
    say("清场会删除临时战斗、棋子、宝箱及本批克隆地图。请先撤回宝箱交易和分赃，核对余额并取走后来放入的物品。",
      "Clears temporary combat, tokens, the chest and the cloned scene. First undo chest trades and distributions, check the balance and remove any added items.");
  if (!await confirm(labels[b.kind],`${b.title}\n${warning}`)) return;
  await undo(b);
  ui.notifications.info(say("已撤销。","Reverted."));
}
async function closeLootPicker() {
  guard();
  const batches=(await readPrep()).batches.filter(b=>b.kind==="encounter" && b.chest &&
    (b.phase==="done" || b.phase==="retiring")).reverse();
  if (!batches.length) {
    ui.notifications.info(say("没有带宝箱的待结案遭遇。","No loot encounters to close."));
    return;
  }
  const data=await input(say("保留收益并结案","Close encounter, keep loot"),
    `<p>${say("分赃、扫库或清空宝箱后使用；中断的结案在此继续，不走撤销。",
      "Use after distribution, sweep or emptying the chest. Resume an interrupted closure here, not through Undo.")}</p>`+
    `<select name="loot">${batches.map(b=>`<option value="${b.chest}">${b.phase==="retiring"?"⚠ ":""}${esc(b.title)} · ${b.id.slice(-5)}</option>`).join("")}</select>`);
  if (!data) return;
  const {loot}=data;
  if (typeof loot!=="string" || !batches.some(b=>b.chest===loot)) throw new LabError("Conflict");
  await closeLootEncounter(loot);
}
async function encounter() {
  const menu=await menuData();
  await encounterPanel(menu,{...tools(menu),retire:closeLootPicker});
}
function action(root:HTMLElement,key:string,title:string,run:()=>Promise<unknown>) {
  if (root.querySelector(`[data-prep="${key}"]`)) return;
  const b=root.ownerDocument.createElement("button");
  b.type="button";b.dataset.prep=key;b.textContent=title;
  b.onclick=async()=>{
    if (b.disabled) return;
    b.disabled=true;
    try {guard();await run();}
    catch (error) {
      if (error instanceof LabError) report(error);
      else {
        console.error("PF1 Reborn | GM prep",error);
        ui.notifications.error(say("操作未完成，请核对配置和待恢复批次。","Operation failed. Check settings and pending batches."));
      }
    } finally {b.disabled=false;}
  };
  root.append(b);
}
export function initPrep() {
  Hooks.on("renderSceneDirectory",(_,html)=>{
    html.querySelector("[data-prep-tools]")?.remove();
    if (!enabled()) return;
    const root=html.ownerDocument.createElement("details");
    root.dataset.prepTools="";
    const summary=html.ownerDocument.createElement("summary");
    summary.textContent=say("GM 备团百宝箱","GM prep");
    root.append(summary);
    action(root,"encounter",say("随机遭遇","Encounter"),encounter);
    action(root,"retire",say("保留收益并结案","Close encounter, keep loot"),closeLootPicker);
    action(root,"pair",say("双向楼梯 / 传送门","Paired passage"),pairPanel);
    action(root,"grid",say("网格标定","Align grid"),gridPicker);
    action(root,"undo",say("清场 / 撤销","Clear / undo"),cleanup);
    (html.querySelector(".directory-header")??html).append(root);
  });
  Hooks.on("renderSceneConfig",({document},html)=>{
    if (enabled() && document?.id && document.grid.type===CONST.GRID_TYPES.SQUARE)
      action(html.querySelector("footer")??html,"calibrate",say("网格标定","Align grid"),()=>calibrate(document));
  });
  const invalidate=()=>{
    if (enabled()) return;
    for (const el of document.querySelectorAll<HTMLElement>("[data-prep-tools],[data-prep],[data-prep-import]")) el.remove();
    for (const el of document.querySelectorAll<HTMLElement>("[data-encounter=panel],[data-prep-grid]")) {
      el.replaceChildren();
      el.closest("dialog")?.querySelector<HTMLButtonElement>('[data-action="close"]')?.click();
    }
  };
  Hooks.on("updateSetting",s=>{if (s.key==="pf1-reborn.gmPrep" || s.key==="pf1-reborn.labGM") invalidate();});
  Hooks.on("updateUser",invalidate);
}
