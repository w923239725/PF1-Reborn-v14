import { mediaBytes, type Transfer, type Row } from "../exchange/contract";
import { offlineMediaIssue } from "../exchange/media";
import { gridPanel, type GridSession } from "./grid-panel";
import { initialGrid } from "./calibration";
import { guard, say } from "./store";
import type { GridResult } from "./model";

export function bindImportGrid(root:HTMLElement,transfer:Transfer,rows:Row[],drafts:Map<string,GridResult>) {
  const sessions=new Map<string,GridSession>();
  for (const button of root.querySelectorAll<HTMLButtonElement>("[data-prep-import]")) {
    const row=rows[Number(button.dataset.prepImport)],scene=row?.scene;
    if (!scene) continue;
    button.onclick=async()=>{
      let src="";
      button.disabled=true;
      try {
        guard();
        const media=transfer.manifest.media.find(m=>m.path===row.img && m.included);
        if (media && /\.(png|webp|jpe?g|gif)$/i.test(media.path)) {
          const bytes=await mediaBytes(transfer,media);
          guard();
          if (!offlineMediaIssue(media.path,bytes,0,0))
            src=URL.createObjectURL(new Blob([new Uint8Array(bytes)]));
        }
        if (!src) ui.notifications.warn(say("未附可预览的位图，仅显示网格。","No bundled raster; showing the grid only."));
        const input={name:row.name,src,width:scene.width,height:scene.height,padding:scene.padding,
          size:scene.grid,shiftX:scene.shiftX??0,shiftY:scene.shiftY??0};
        // Retain the unrounded measurement separately from the import mapping, never the temporary URL.
        const session=structuredClone(sessions.get(row.uuid)??{draft:initialGrid(input),scaleMap:false,translate:false});
        const result=await gridPanel(input,guard,session);
        if (result && root.isConnected) {
          guard();
          sessions.set(row.uuid,session);
          drafts.set(row.uuid,result);
          button.textContent=`${say("待导入","Draft")} · ${result.size}px (${result.shiftX}, ${result.shiftY})`;
        }
      } catch (error) {
        console.warn("PF1 Reborn | Import grid",error);
        ui.notifications.error(say("无法标定此地图。","Could not calibrate this map."));
      } finally {
        if (src) URL.revokeObjectURL(src);
        button.disabled=false;
      }
    };
  }
}
