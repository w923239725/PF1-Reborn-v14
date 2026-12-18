import { groups } from "./contract";
import type { Media } from "./media";
import { exportMediaEstimate, exportMediaPlan } from "./media-plan";

type ExportPlan = {count:number;size:number;parts:()=>AsyncGenerator<Uint8Array>};
export const exportChinese=(lang:string|undefined)=>/^(cn|zh)([-_]|$)/i.test(lang??"");
const say=(zh:boolean,cn:string,en:string)=>zh?cn:en;
const labels={
  folders:["目录","Folders"],actors:["角色与随身物品","Actors and carried items"],items:["世界物品","World items"],
  scenes:["场景与独立棋子","Scenes and unlinked tokens"],journals:["日志","Journals"],tables:["滚动表","Roll tables"],
  playlists:["播放列表","Playlists"],packs:["世界自建合集","World packs"],chat:["公开聊天","Public chat"],
  archive:["宏与模块隔离说明","Macro and module archive notes"]
} as const;
const legal=(zh:boolean)=>say(zh,"仅限合法自用：只迁移本人创建或获授权使用的媒体。导出包和清单仅供本地 GM 保管，请勿分享。",
  "For lawful personal use only: migrate only media you created or are authorized to use. Keep the export and checklist private to the local GM.");
export const verifyVolumes=(zh:boolean)=>say(zh,
  "分卷时请逐卷点击下载。为保真数据无缺，最后一包附带前序包的 SHA 校验及哈希，校验通过后才会全部导入。请按顺序提交所有卷，以便逐卷核对 SHA-256。",
  "If split, click to download each volume. To preserve data integrity, the last volume contains the SHA-256 checksums of the preceding volumes. Provide all volumes; import starts only after all checks pass.");

export function exportOptions(zh:boolean) {
  return `<div style="display:grid;gap:5px;max-height:60vh;overflow:auto">
    <select name="mode"><option value="all">${say(zh,"整个世界","Entire world")}</option>
    <option value="some">${say(zh,"仅勾选项","Selected categories")}</option></select>
    ${groups.map(k=>`<label><input type="checkbox" name="${k}">${labels[k][zh?0:1]}</label>`).join("")}
    <hr><fieldset><legend>${say(zh,"导出方式","Export mode")}</legend>
    <label style="display:block"><input type="radio" name="media" value="light" checked> A · ${say(zh,
      "仅导出数据 + 媒体清单（不含图音，适合自行复制 Data 目录）",
      "Export data + media checklist only (no media files; copy files yourself from Data/)")}</label>
    <label style="display:block"><input type="radio" name="media" value="bundle"> B · ${say(zh,
      "全部媒体 + 游戏数据一同导出（单包上限 85 MiB，超限自动分包下载）",
      "Export all media with game data (up to 85 MiB per ZIP volume; splits automatically when needed)")}</label>
    <p><strong>${verifyVolumes(zh)}</strong></p>
    <small>${say(zh,"B 优先收录头像和棋子；单个媒体文件最多 30 MiB，内置与 SVG 仅保留引用。",
      "Mode B prioritizes portraits and tokens. Media files are capped at 30 MiB each; built-in assets and SVG are reference only.")}</small>
    </fieldset>
    <label><input type="checkbox" name="private">${say(zh,"另含私聊、暗骰归档（需再次确认）","Include whispers and blind rolls (requires separate confirmation)")}</label>
    <p><strong>${legal(zh)}</strong><br>${say(zh,"选择 B 并继续即确认符合上述授权要求。",
      "By continuing with B, you confirm that you have these rights.")}</p></div>`;
}

export function confirmExport(zh:boolean,title:string,content:string,label:string) {
  return foundry.applications.api.DialogV2.confirm({window:{title},content,rejectClose:false,
    yes:{label,disabled:false},no:{label:say(zh,"取消","Cancel")}});
}

export function reviewExport(zh:boolean,media:readonly Media[],plan:ExportPlan,include:boolean) {
  return confirmExport(zh,say(zh,"媒体估算","Media estimate"),exportMediaEstimate(media,plan,zh)+
    (include || plan.count>1?`<p style="border-inline-start:3px solid currentColor;padding-inline-start:8px"><strong>${verifyVolumes(zh)}</strong></p>`:"")+
    `<p style="border-inline-start:3px solid currentColor;padding-inline-start:8px"><strong>${legal(zh)}</strong></p>`,say(zh,"开始导出","Start export"));
}

export async function downloadVolumes(plan:ExportPlan,base:string,
  save:(name:string,bytes:Uint8Array,part:number,total:number)=>Promise<boolean>) {
  let part=0;
  for await (const bytes of plan.parts()) {
    if (++part>plan.count) throw new Error("Export contains more volumes than planned");
    const name=part===1?`${base}.zip`:`${base}-media-part${part}.zip`;
    if (!await save(name,bytes,part,plan.count)) return false;
  }
  if (part!==plan.count) throw new Error("Export ended before all volumes were produced");
  return true;
}

async function downloadLink(zh:boolean,filename:string,data:Uint8Array|string,title:string,authorize:()=>void) {
  authorize();
  const file=typeof data==="string"?data:data.buffer instanceof ArrayBuffer?
    new Uint8Array(data.buffer,data.byteOffset,data.byteLength):new Uint8Array(data);
  const url=URL.createObjectURL(new Blob([file],{type:typeof data==="string"?"text/plain;charset=utf-8":"application/zip"}));
  let dialog:foundry.applications.api.DialogV2|undefined, clicked=false, closed=false;
  try {
    dialog=new foundry.applications.api.DialogV2({window:{title,resizable:false},position:{width:Math.min(460,innerWidth-24)},
      content:"<p data-export-file></p>",modal:true,buttons:[{action:"cancel",label:say(zh,"取消","Cancel"),type:"button"}]});
    const canceled=new Promise<false>(resolve=>dialog!.addEventListener("close",()=>{closed=true;resolve(false);},{once:true}));
    await dialog.render({force:true});
    if (closed) return false;
    const link=document.createElement("a");
    link.href=url;
    link.download=filename;
    link.textContent=say(zh,`下载 ${filename}`,`Download ${filename}`);
    const selected=new Promise<true>((resolve,reject)=>{
      link.onclick=event=>{
        // Foundry turns bubbled hyperlink clicks into window.open and discards the download name.
        event.stopPropagation();
        if (clicked || closed) { event.preventDefault(); return; }
        try {
          authorize();
          clicked=true;
          // Leave the native link alive through the click's default action.
          setTimeout(()=>resolve(true),0);
        } catch (error) {
          event.preventDefault();
          reject(error);
        }
      };
    });
    dialog.element.querySelector("[data-export-file]")!.append(link);
    link.focus();
    return await Promise.race([selected,canceled]);
  } finally {
    if (!closed) await dialog?.close({animate:false}).catch(()=>undefined);
    // Let the browser claim the clicked URL, then release it before asking for the next volume.
    if (clicked) await new Promise(resolve=>setTimeout(resolve,1000));
    URL.revokeObjectURL(url);
  }
}

export async function downloadExport(zh:boolean,plan:ExportPlan,base:string,media:readonly Media[],authorize:()=>void) {
  if (!await downloadVolumes(plan,base,(name,bytes,part,total)=>downloadLink(zh,name,bytes,
    say(zh,`下载导出包 ${part} / ${total}`,`Download export volume ${part} / ${total}`),authorize))) return false;
  if (media.length) await downloadLink(zh,`${base}-media.txt`,exportMediaPlan(media,zh),
    say(zh,"下载媒体清单","Download media checklist"),authorize);
  return true;
}
