import type { Transfer, Row } from "../exchange/contract";
import { offlineMediaIssue } from "../exchange/media";
import { gridPanel } from "./grid-panel";
import { guard, say } from "./store";
import type { GridResult } from "./model";

export function bindImportGrid(root:HTMLElement,transfer:Transfer,rows:Row[],drafts:Map<string,GridResult>) {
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
          const bytes=transfer.files[`media/${media.sha256}`];
          if (bytes && !offlineMediaIssue(media.path,bytes,0,0))
            src=URL.createObjectURL(new Blob([new Uint8Array(bytes)]));
        }
        if (!src) ui.notifications.warn(say("未附可预览的位图，仅显示网格。","No bundled raster; showing the grid only."));
        const result=await gridPanel({name:row.name,src,width:scene.width,height:scene.height,padding:scene.padding,
          size:scene.grid,shiftX:0,shiftY:0,...drafts.get(row.uuid)},guard);
        if (result && root.isConnected) {
          guard();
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
