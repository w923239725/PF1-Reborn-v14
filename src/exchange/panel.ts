import { checkGM, scope } from "../lab/authority";
import { turnWrite } from "../lab/turn";
import { designated, label } from "../character/actor";
import { abilities, jobs, races } from "../character/rules";
import { confirm, esc, input } from "../spells/display";
import { baseline } from "../spells/schema";
import { download, VisualVersionError, type Transfer } from "./contract";
import { readImport } from "./offline/convert";
import { readBundle } from "./bundle";
import { NeedsCli } from "./offline/source";
import { buildHealthHint, checkTokenHealth, HealthInputError, initial, manualHealth, primary, type Mapping, type Plan } from "./mapping";
import { inspectPlan, migrate, prepare, redact, tally, type Result } from "./importer";
import { destinations, privateArchives, registerLedger } from "./native";
import { unseal } from "./private";
import { enabled as prepEnabled, guard as guardPrep, say } from "../prep/store";
import { bindImportGrid } from "../prep/import-grid";
import { calibrate } from "../prep/grid";
import { creatureMatches, type Match } from "./matching";
import type { GridResult } from "../prep/model";
import { liveInput } from "../flow";
import { IMPORT_FILE_LIMIT, ImportAdapterError, listImportAdapters, readAdaptedImport } from "../sdk/import";

const title="导入 PF1 / 跨系统团本 · Import adventure";
const api = () => foundry.applications.api.DialogV2;
const adapterProblem = (code: ImportAdapterError["code"]) => {
  switch (code) {
    case "consent": return say("请明确授权将本次选择的文件交给该模块。","Authorize sharing the selected file with this module.");
    case "file": return say("请选择适配器支持的扩展名，文件须大于 0 且不超过 128 MiB。","Select a supported extension and a nonempty file up to 128 MiB.");
    case "timeout": return say("适配器超时，结果不会进入预览。","The adapter timed out. Its result will not be previewed.");
    case "busy": return say("适配器仍在运行，请稍后重试。","The adapter is still running. Try again later.");
    case "archive": return say("适配器未返回有效或受支持的原生迁移 ZIP。","The adapter did not return a valid, supported native transfer ZIP.");
    case "conversion": return say("适配器转换失败，未导入数据。","The adapter failed to convert the file. No data was imported.");
    default: return say("适配器已不可用，或当前不是指定在线正式 GM。","The adapter is unavailable, or you are not the designated online full GM.");
  }
};
function bind(root:HTMLElement,key:string,text:string,run:()=>Promise<void>) {
  const b=root.ownerDocument.createElement("button");
  b.type="button";b.dataset.migration=key;b.textContent=text;
  b.addEventListener("click",async()=>{
    if (b.disabled) return;
    b.disabled=true;
    try { checkGM();await run(); }
    catch (error) {
      if (error instanceof ImportAdapterError) return ui.notifications.warn(adapterProblem(error.code));
      if (error instanceof VisualVersionError) return ui.notifications.warn(game.i18n.localize("Reborn.Import.VisualVersion"));
      if (error instanceof NeedsCli || error instanceof HealthInputError) return ui.notifications.warn(error.message);
      console.error("PF1 Reborn | Import",error instanceof Error?error.name:"Unknown");
      ui.notifications.error("操作未完成，请检查指定 GM、ZIP 版本、校验、映射及归档口令。不要重复覆盖目标。");
    } finally { b.disabled=false; }
  });
  root.append(b);
}

async function choose() {
  const adapters=listImportAdapters();
  let files:File[]=[];
  let adapter:(typeof adapters)[number]|undefined;
  let share=false;
  const ok=await api().confirm({window:{title},rejectClose:false,
    content:`<section class="reborn-battle"><p>${say("请在独立备份世界试导，不要分享私聊。旧单包 ≤128 MiB。分卷按主包、2、3…顺序选择，可分次补选；验真失败不写入。",
      "Use a backup world. Keep private chat private. Legacy ZIP ≤128 MiB. Select the main ZIP, then parts 2, 3… in order. Add files as needed. No writes before verification.")}</p>
      <table data-fidelity><thead><tr><th>${say("来源","Source")}</th><th>${say("保留","Preserved")}</th><th>${say("需核对","Review")}</th></tr></thead><tbody>
      <tr><td>PF1 13.351</td><td>${say("实时总值、技能、装备","Live totals, skills, equipment")}</td><td>${say("职业重建、条件效果","Class rebuild, conditional effects")}</td></tr>
      <tr><td>${say("离线 PF1","Offline PF1")}</td><td>${say("存档明确值与场景","Stored values and scenes")}</td><td>${say("缺少的派生值与 HP","Missing totals and HP")}</td></tr>
      <tr><td>${say("跨系统","Other systems")}</td><td>${say("地图、日志和媒体","Maps, journals, media")}</td><td>${say("无战斗规则转换","No combat conversion")}</td></tr></tbody></table>
      <p>${say("未鉴定物品仅保留外壳；不执行旧脚本。未随包的文件需手动补齐。","Unidentified items remain shells. No legacy scripts run. Copy missing media separately.")}</p>
      <p>${say("选择迁移包或 v9–10 NeDB 原包。支持 PF1、PF2e、5e、3.5e 等。v11–14 原包先运行：",
        "Select a transfer ZIP or a v9–10 NeDB package. For v11–14 worlds and adventures run:")}</p>
      <code>npm run convert:world -- "input.zip" -o "transfer.zip" --media</code>
      ${adapters.length?`<label>${say("导入格式","Import format")} <select name="adapter">
        ${option("",say("普通 ZIP（不共享）","Standard ZIP (not shared)"))}
        ${adapters.map(a=>option(a.id,`${a.name} · ${a.moduleId}`)).join("")}</select></label>
        <div data-adapter-consent hidden>
          <p>${say("只选您信任的模块。已安装的 JS 模块具有客户端权限，并非独立隔离进程；系统只向回调传递本次授权的文件字节副本。",
            "Use only modules you trust. Installed JS modules have client privileges and are not isolated processes. The callback receives only a copy of the file bytes authorized here.")}</p>
          <label><input type="checkbox" name="shareAdapter" disabled> ${say("授权将本次所选文件交给模块：","Authorize sharing this selected file with module:")} <span data-adapter-module></span></label>
        </div>`:""}
      <label data-drop style="border:1px dashed;padding:1em"><span data-file-hint>${say("选择或拖放一个 .zip","Choose or drop one .zip")}</span>
      <input type="file" name="archive" multiple accept=".zip,application/zip"></label><small data-picked></small>
      <button type="button" data-clear-files>${say("清空重选","Clear files")}</button></section>`,
    render:(_,dialog)=>{
      const input=dialog.element.querySelector<HTMLInputElement>("[name=archive]")!;
      const target=dialog.element.querySelector<HTMLElement>("[data-drop]")!;
      const method=dialog.element.querySelector<HTMLSelectElement>("[name=adapter]");
      const consent=dialog.element.querySelector<HTMLInputElement>("[name=shareAdapter]");
      const refresh=()=>{
        const current=adapters.find(a=>a.id===method?.value);
        adapter=current;
        share=false;
        input.accept=current?current.extensions.map(e=>`.${e}`).join(","):".zip,application/zip";
        input.multiple=!current;
        dialog.element.querySelector("[data-picked]")!.textContent=files.map((f,i)=>`${i+1}. ${f.name}`).join(" · ");
        dialog.element.querySelector("[data-file-hint]")!.textContent=current
          ?`${say("选择或拖放一个文件","Choose or drop one file")} (${input.accept})`
          :say("选择或拖放 ZIP（按卷序追加）","Choose or drop ZIPs in order");
        if (consent) {
          dialog.element.querySelector<HTMLElement>("[data-adapter-consent]")!.hidden=!current;
          dialog.element.querySelector("[data-adapter-module]")!.textContent=current?.moduleId??"";
          consent.checked=false;
          consent.disabled=!current || files.length!==1;
        }
      };
      const pick=(selection?:FileList|null)=>{
        const added=Array.from(selection??[]);
        files=adapter?added:files.concat(added);
        input.value="";
        refresh();
      };
      const clear=()=>{files=[];input.value="";refresh();};
      method?.addEventListener("change",clear);
      dialog.element.querySelector("[data-clear-files]")!.addEventListener("click",clear);
      if (consent) consent.addEventListener("change",()=>{share=consent.checked && !consent.disabled;});
      input.addEventListener("change",()=>pick(input.files));
      target.addEventListener("dragover",e=>e.preventDefault());
      target.addEventListener("drop",e=>{
        e.preventDefault();e.stopPropagation();
        pick(e.dataTransfer?.files);
      });
      refresh();
    }});
  if (!ok) return;
  const selected=files[0];
  if (adapter) {
    if (files.length!==1) throw new ImportAdapterError("file");
    return readAdaptedImport(adapter,selected,share);
  }
  if (!selected || files.some(f=>!f.size || !/\.zip$/i.test(f.name))) throw new Error("ZIP");
  checkGM();
  if (files.length>1) return readBundle(files);
  if (selected.size>IMPORT_FILE_LIMIT) throw new NeedsCli("浏览器上限为 128 MiB。原包请先运行：npm run convert:world -- \"输入.zip\" -o \"迁移.zip\"");
  return readImport(new Uint8Array(await selected.arrayBuffer()));
}

function option(id:string,name:string,selected=false) {
  return `<option value="${esc(id)}" ${selected?"selected":""}>${esc(name)}</option>`;
}
const options=(keys:readonly string[],selected?:string)=>keys.map(k=>option(k,label(k),k===selected)).join("");

function gridChoice(p:Plan,i:number) {
  const type=p.row.scene?.gridType;
  if (type===undefined || type===1) return "";
  const name=type===0?say("无格","Gridless"):type<4?say("横向排列六角格（尖顶）","Row hexes (pointy)"):say("纵向排列六角格（平顶）","Column hexes (flat)");
  return `<label><strong>⚠ ${name}</strong><select name="gridMode${i}" data-grid-choice="${type}">
    ${option("keep",say("原样保留 · 探索或手裁（推荐）","Keep original · exploration (recommended)"))}
    ${option("square",say("改为 5 尺方格 · 战斗用，导入后可标定","Convert to 5 ft squares · align after import"))}</select></label>`;
}

function details(p:Plan,i:number,docs:ReturnType<typeof destinations>,matches:Match[]) {
  const r=p.row;
  if (r.kind==="Actor" && r.core?.kind) return `<small>${r.core.kind==="loot"
    ?say("新建战利品容器；玩家默认无权","Create loot container; no player access by default")
    :say("新建禁用的秘密危害；仅手动触发","Create disabled, secret hazard; manual trigger only")}</small>`;
  if (r.foreign) {
    const f=r.foreign;
    const info=[f.system,f.size,f.level && `Level ${f.level}`,f.cr && `CR ${f.cr}`,f.summary.slice(0,250)].filter(Boolean);
    return `<p>${esc(info.join(" · "))}</p>${r.pack?"":`<label>${say("匹配 PF1 生物","Match PF1 creature")}
      <select name="match${i}" data-creature-match="${i}">${option("",say("新建 NPC 占位卡（默认）","Create NPC placeholder (default)"))}
      ${matches.map(c=>option(c.uuid,`${c.name} · ${c.pack??"World"} · ${c.uuid.slice(-6)}`)).join("")}</select></label>
      ${matches.length===1?`<button type="button" data-use-match="${i}">${say("关联唯一同名生物","Use unique name match")}</button>`:""}
      <button type="button" data-find-match="${i}">${say("另按名称查找","Find another by name")}</button>`}`;
  }
  if (r.foreignItem) return `<small>${say("仅图文参考","Reference only")}</small>`;
  const actors=r.actor?.classes??[];
  const duplicates=docs.filter(d=>d.uuid.startsWith(`${p.type}.`) && d.name===r.name);
  const choices=duplicates.map(d=>option(d.uuid,`${d.name} · ${d.uuid}`)).join("");
  let form="";
  if (choices && primary.includes(p.type) && !p.parent?.row.actor && !r.pack && !r.message) {
    form+=`<label>同名：<select name="existing${i}">${option("","另建，不覆盖")}${choices}</select></label>`;
  }

  if (r.kind==="Actor") {
    form+=`<p>HP ${r.actor?.stats.hp??"?"}/${r.actor?.stats.max??"?"} · AC ${r.actor?.stats.ac??"?"} · ${esc(r.actor?.race??"")}</p>
      <select name="mode${i}">${option("fixed","手填卡：确认旧版实时值，不加永久修正")}${option("build","按下列映射重算：核对种族前属性 / 生命骰合计")}</select>
      <label>种族<select name="race${i}">${option("","请选择")}${options(races,r.actor?.race.toLowerCase())}</select></label>
      <label>自由 +2<select name="ability${i}">${options(abilities)}</select></label>`+
      actors.map((a,n)=>`<label>${esc(a.name)} ${a.level??"?"} / HP ${a.hp??"?"}<select name="job${i}_${n}">${option("","待定")}${options(jobs,a.name.toLowerCase())}</select></label>`).join("");
  }
  if (r.actor?.offline) {
    const o=r.actor.offline;
    form+=`<p>${esc(r.notes.join(" · "))}</p><p>HP 偏移 ${o.offset??"?"}，不可直接当作生命。</p>
      <p>${r.kind==="Token"?"独立棋子继承原型的生命推导。":""}${esc(buildHealthHint)}</p>
      <label>确认当前 HP（可留空）<input type="number" step="1" name="hp${i}"></label>
      <label>确认最大 HP（与当前值成对填写）<input type="number" step="1" min="1" name="max${i}"></label>`;
  }
  if (r.kind==="Item" && r.subtype==="spell") {
    form+=`<select name="spell${i}">${option("","仅归档")}${baseline.map(s=>option(s.id,`${s.name} · ${s.cn}`,s.id===p.mapping.spell)).join("")}</select>`;
  }
  return form ? `<details><summary>修复映射 ${duplicates.length?"· 同名":""}</summary>${form}</details>` : "";
}

async function repair(t:Transfer) {
  const initialPlan=await prepare(t,new Map(),new Map());
  const m=t.manifest,cross=m.importMode==="cross-system-adventure";
  const matches=cross?await creatureMatches(t.rows.filter(r=>r.foreign && !r.pack && !r.core?.kind).map(r=>r.name)):new Map<string,Match[]>();
  const docs=destinations();
  const rows:string[]=[];
  const grids=new Map<string,GridResult>();
  const missing=new Set<string>();
  const privateRows=t.rows.filter(r=>r.message?.private).length;
  for (const [i,p] of initialPlan.plans.entries()) {
    const r=p.row;
    const state=await inspectPlan(p);
    for (const ref of r.links) if (!initialPlan.links.has(ref)) missing.add(ref);
    rows.push(`<div><label><input type="checkbox" name="pick${i}" data-kind="${r.kind}" checked>
      ${r.kind} · ${esc(r.message?.private?"私聊":r.name)} · ${state}</label>
      <small>${esc(r.uuid)} ${r.notes.length?" · 待核对":""}</small>${gridChoice(p,i)}${details(p,i,docs,matches.get(r.name)??[])}
      ${r.scene?.gridType===1 && r.scene.grid>=20 && prepEnabled()?`<button type="button" data-prep-import="${i}">网格标定 / Grid</button>`:""}</div>`);
  }
  const refs=[...missing];
  const offline=!cross && m.sourceFormat && m.sourceFormat!=="v13-exporter";
  const incomplete=t.rows.filter(r=>r.kind==="Actor" && r.actor?.offline && (r.actor.stats.hp===null || r.actor.stats.max===null)).length;
  const actors=t.rows.flatMap(r=>r.kind==="Actor" && r.actor && !r.core?.kind?[r.actor]:[]);
  const absent=(test:(a:typeof actors[number])=>boolean)=>actors.filter(test).length;
  const gaps=actors.length?[
    ["HP",absent(a=>a.stats.hp===null || a.stats.max===null)],
    ["HD",absent(a=>!a.hd)],
    [say("六维","Abilities"),absent(a=>Object.values(a.attributes).some(v=>v===null))],
    ["BAB / CMB",absent(a=>a.stats.bab===null || (a.stats.cmb??a.offline?.cmb)==null)],
    [say("非致命伤","Nonlethal"),absent(a=>a.stats.nonlethal===null)],
    [say("技能","Skills"),absent(a=>!a.skills?.length || a.skills.some(s=>s.total===null))]
  ]:[];
  const data=await liveInput("预检与映射修复台 / Review",`${cross?`<fieldset data-adventure-warning>
    <legend><strong>⚠ ${say("跨系统团本模式","Cross-system adventure")}</strong></legend>
    <p>${say("搬运地图、日志与媒体。生物可关联已有 PF1 原型或生成占位卡。物品仅作参考；不转换原系统战斗数值。合集匹配会复制为世界 NPC。",
      "Imports maps, journals and media. Match PF1 creatures or create placeholders. Items are references only. No combat stats are converted. Pack matches create a world NPC.")}</p>
    <label><input type="checkbox" name="confirmAdventure">${say("我确认按跨系统模式导入","Confirm adventure-only import")}</label></fieldset>`:""}
    <p>${esc(m.world)} · ${m.sourceFormat??"v13-exporter"} · ${m.core} / ${esc(m.system)} ${esc(m.systemVersion)} · v${m.version}
    ${m.count} 条 · ${m.media.length} 路径 / ${m.media.filter(x=>x.included).length} 文件 · 受限聊天 ${privateRows}</p>
    ${gaps.length?`<p data-missing-fields>${say("缺项预告（角色数）","Missing or partial fields (actors)")}：
      ${gaps.map(([key,n])=>`${key} ${n}`).join(" · ")}</p>`:""}
    ${offline?`<p>离线原包没有旧系统实时推导。生命不完整 ${incomplete} 项；请展开映射核准。留空时仅建待审卡：未知当前生命暂用 1，未知上限暂用当前生命（最低 1）；缺失防御、攻击等沿用新卡初值，不代表原值。宏和模块只进隔离报告。</p>`:""}
    <select name="selection">${option("picked","按下方勾选（默认全选）")}${option("all","整包全选")}${option("none","仅预检，不写入")}</select>
    <label>本次最多新增（0 不限）<input type="number" min="0" max="100000" name="limit" value="0" required></label>
    <label><input type="checkbox" name="media" ${m.media.some(x=>x.included)?"checked":""}>恢复随包本地媒体</label>
    ${privateRows?`<label><input type="checkbox" name="private">授权导入受限聊天 · 仅 GM 解锁</label>
      <label>自定归档口令（至少 12 位，另行保管）<input name="secret" type="password" autocomplete="new-password"></label>`:""}
    <details ${refs.length?"open":""}><summary>断开的引用 ${refs.length}</summary>
      ${refs.map((ref,i)=>`<label>${esc(ref)}<select name="ref${i}">${option("","不猜测，列入待核对")}${docs.map(d=>option(d.uuid,`${d.name} · ${d.uuid}`)).join("")}</select></label>`).join("")}</details>
    <p>已存在的目标不覆盖；重新选择同包和相同映射即可续传。仅在明确关联时使用同名文档。</p>${rows.join("")}`,"核对选择",
    root=>{
      if (prepEnabled()) bindImportGrid(root,t,initialPlan.plans.map(p=>p.row),grids);
      for (const b of root.querySelectorAll<HTMLButtonElement>("[data-use-match]")) b.onclick=()=>{
        const select=root.querySelector<HTMLSelectElement>(`[data-creature-match="${b.dataset.useMatch}"]`);
        if (select) select.selectedIndex=1;
      };
      for (const b of root.querySelectorAll<HTMLButtonElement>("[data-find-match]")) b.onclick=async()=>{
        const i=Number(b.dataset.findMatch);
        const select=root.querySelector<HTMLSelectElement>(`[data-creature-match="${i}"]`);
        if (!select) return;
        try {
          checkGM();
          const form=await input(say("输入 PF1 生物名称","Enter a PF1 creature name"),'<input name="name" required maxlength="256">');
          const name=String(form?.name??"").trim();
          if (!name) return;
          const found=(await creatureMatches([name])).get(name)??[];
          if (!found.length) return ui.notifications.warn(say("没有可用的同名生物。","No available creature matched."));
          const choices=matches.get(initialPlan.plans[i].row.name)!;
          for (const match of found) {
            if (!choices.some(c=>c.uuid===match.uuid)) choices.push(match);
            if (![...select.options].some(o=>o.value===match.uuid))
              select.add(new Option(`${match.name} · ${match.pack??"World"} · ${match.uuid.slice(-6)}`,match.uuid));
          }
          select.value=found.length===1?found[0].uuid:"";
          if (found.length>1) ui.notifications.info(say("有多项匹配，请从列表选择。","Multiple matches. Select one from the list."));
        } catch {ui.notifications.warn(say("请核对权限与合集。","Check access to creature packs."));}
      };
    });
  if (!data || data.selection==="none") return;
  checkGM();
  if (cross && data.confirmAdventure!==true) {
    ui.notifications.warn(say("请先确认跨系统团本模式。","Confirm cross-system adventure mode first."));
    return;
  }
  const choices=new Map<string,Mapping>(),repairs=new Map<string,string>();
  refs.forEach((ref,i)=>{if(data[`ref${i}`]) repairs.set(ref,String(data[`ref${i}`]));});
  for (const [i,p] of initialPlan.plans.entries()) {
    const r=p.row;
    const choice=initial(r);
    if ((data.selection!=="all" && data[`pick${i}`]!==true) || (r.message?.private && data.private!==true)) choice.action="skip";
    else if (r.foreign) {
      const value=data[`match${i}`];
      if (value) {
        const pick=matches.get(r.name)?.find(c=>c.uuid===value);
        if (!pick || r.pack) throw new Error("Unknown creature selection");
        if (pick.pack) choice.template=pick.uuid;
        else {choice.action="use";choice.target=pick.uuid;}
      }
    } else if (data[`existing${i}`]) {
      choice.action="use";choice.target=String(data[`existing${i}`]);
    } else if (r.kind==="Actor" && data[`mode${i}`]==="build") {
      choice.action="build";choice.race=String(data[`race${i}`]);choice.flexible=abilities.find(k=>k===data[`ability${i}`]);
      choice.jobs=r.actor?.classes.map((_,n)=>String(data[`job${i}_${n}`]));
    } else if (!r.foreignItem && r.kind==="Item" && r.subtype==="spell") choice.spell=String(data[`spell${i}`]??"");
    const gridMode=data[`gridMode${i}`];
    if (r.scene && r.scene.gridType!==1) {
      if (gridMode!=="keep" && gridMode!=="square") throw new Error("Invalid grid choice");
      if (choice.action==="create" && gridMode==="square") choice.square=true;
    } else if (gridMode!==undefined) throw new Error("Unexpected grid choice");
    if (r.actor?.offline && (choice.action==="fixed" || choice.action==="build" || r.kind==="Token" && choice.action==="create")) {
      const health=manualHealth(choice.action,data[`hp${i}`],data[`max${i}`]);
      if (health) choice.health=health;
    }
    if (choice.action==="create" && grids.has(r.uuid)) {
      guardPrep();
      choice.grid=grids.get(r.uuid);
    }
    choices.set(r.uuid,choice);
  }
  const secret=data.private===true?String(data.secret??""):"";
  if (data.private===true && !globalThis.crypto?.subtle) throw new Error("私聊归档需要 HTTPS 或 localhost / Private archives require HTTPS or localhost");
  if (data.private===true && secret.length<12) throw new Error("Password too short");
  const prepared=await prepare(t,choices,repairs);
  const selected=prepared.plans.filter(p=>p.mapping.action!=="skip");
  for (const plan of selected) checkTokenHealth(plan,prepared.links);
  const limit=Number(data.limit);
  if (!selected.length || !Number.isSafeInteger(limit) || limit<0) return;
  const placeholders=selected.filter(p=>p.type==="Actor" && p.row.actor?.offline && p.mapping.action!=="use" && !p.mapping.health &&
    (p.row.actor.stats.hp===null || p.row.actor.stats.max===null)).length;
  if (!await confirm(title,`${selected.length} 条 · ${selected.filter(p=>p.row.message?.private).length} 受限聊天
${placeholders?`其中 ${placeholders} 张卡缺少实时生命，确认仅建待核对占位卡？进入战斗前须核准。\n`:""}
已备份目标世界，确认开始？公开聊天将对玩家只读，私聊以口令加密，其他文档默认仅 GM。`)) return;
  const progress=document.createElement("dialog");
  if (grids.size) guardPrep();
  const status=document.createElement("p"),pause=document.createElement("button");
  status.textContent=game.i18n.localize("Reborn.Import.Preparing");
  pause.type="button";
  pause.textContent=game.i18n.localize("Reborn.Import.PauseAfterCurrent");
  progress.append(status,pause);
  document.body.append(progress);
  let stop=false;
  progress.addEventListener("cancel",()=>{stop=true;});
  pause.onclick=()=>{stop=true;pause.disabled=true;};
  progress.showModal();
  try {
    let outcome:Result|undefined;
    await turnWrite(async()=>{
      outcome=await migrate(t,prepared,{secret,limit:limit||Infinity,media:data.media===true,confirmAdventure:data.confirmAdventure===true,stop:()=>stop,
        progress:(n,total,failed)=>{
          status.textContent=`${Math.floor(n*100/Math.max(1,total))}% · ${n} / ${total}`+
            (failed?` · ${game.i18n.localize("Reborn.Import.Failed")}: ${failed}`:"");
        }});
    });
    return outcome;
  } finally {progress.remove();}
}

async function report(result:Result) {
  checkGM();
  const counts=tally(result);
  const failed=Object.values(counts).reduce((sum,c)=>sum+c.failed,0);
  const state=game.i18n.localize(result.paused?"Reborn.Import.Paused":
    failed?"Reborn.Import.FinishedWithFailures":"Reborn.Import.Finished");
  const view=Object.entries(counts).map(([kind,v])=>`${kind} ${v.input} = ${v.automatic} / ${v.review} / ${v.skipped} / ${v.failed}`);
  const scenes=result.entries.filter(e=>e.kind==="Scene" && e.target);
  const navHint=scenes.length && scenes.every(e=>![...game.scenes].some(s=>`Scene.${s.id}`===e.target && s.navigation));
  const alignable=scenes.filter(e=>e.mapping?.square && e.target?.startsWith("Scene."));
  const data=await liveInput("迁移签收 / Audit",`<strong>${esc(state)} · ${esc(game.i18n.localize("Reborn.Import.Failed"))}: ${failed} · 新增 ${result.created} · 核账 ${result.entries.length}</strong>
    ${prepEnabled()?alignable.map((e,i)=>`<button type="button" data-align-import="${i}">${esc(e.name)} · ${say("标定 5 尺方格","Align 5 ft grid")}</button>`).join(""):""}
    <p>输入 = 自动 / 待审 / 跳过 / 失败\n${esc(view.join("\n"))}</p>
    <p>${say("待核对引用","References needing review")} · ${redact(result).linksNeedingReview}</p>
    ${navHint?`<p>${esc(game.i18n.localize("Reborn.Import.NoNavigation"))}</p>`:""}
    <details><summary>${esc(game.i18n.localize("Reborn.Import.CopyList"))} (${result.media.length})</summary>
    <pre style="white-space:pre-wrap">${esc(result.media.join("\n"))}</pre></details>
    <label><input type="checkbox" name="full">下载完整报告（仅本地 GM）</label>
    <label><input type="checkbox" name="redacted">下载脱敏统计</label>
    <label><input type="checkbox" name="sign">已核对，签收无待续、无失败批次</label>`+
    result.entries.map(e=>`<details><summary>${esc(e.name)} · ${esc(e.reason)}</summary>
      <pre style="white-space:pre-wrap">${esc(JSON.stringify(e,null,2))}</pre></details>`).join(""),"完成",root=>{
        for (const b of root.querySelectorAll<HTMLButtonElement>("[data-align-import]")) b.onclick=async()=>{
          b.disabled=true;
          try {
            guardPrep();
            const scene=game.scenes.get(alignable[Number(b.dataset.alignImport)].target!.slice(6));
            if (!scene || scene.getFlag(scope,"source")!==scene.id) throw new Error("Scene changed");
            await calibrate(scene);
          } catch {ui.notifications.warn(say("无法标定，请核对场景和权限。","Check the scene and GM permissions."));}
          finally {b.disabled=false;}
        };
      });
  if (!data) return;
  checkGM();
  const signed=!!data.sign && !result.paused && !failed;
  if (data.sign && !signed) ui.notifications.warn("有失败或待续项目，未签收。");
  if (data.full || signed) download("pf1-audit.json",JSON.stringify({...result,counts,signed,gm:game.user.id},null,2));
  if (data.redacted) download("pf1-summary.json",JSON.stringify(redact(result),null,2));
}

async function archive() {
  const rows=privateArchives();
  if (!rows.length) return ui.notifications.info("没有受限归档。");
  const form=await input("解锁历史 / GM",`<select name="id">${rows.map(r=>option(r.id,r.id.slice(-5))).join("")}</select>
    <input type="password" name="secret" autocomplete="off" required>`);
  if (!form) return;
  const row=rows.find(r=>r.id===form.id);
  if (!row) throw new Error("Archive missing");
  const content=await unseal(row.value,String(form.secret),row.id);
  await confirm("GM · 只读 / Read only",content);
}

export function initImport() {
  registerLedger();
  Hooks.on("renderCreatureSheet",({actor},html)=>{
    if (!game.user.isGM) return;
    const reference=actor.getFlag(scope,"adventureReference");
    const state=actor.getFlag(scope,"offlineReview");
    const header=html.querySelector("[data-dashboard-overview],.reborn-compact-toolbar,.reborn-hero");
    if (header && reference && !header.querySelector("[data-adventure-reference]")) {
      const warning=html.ownerDocument.createElement("strong");
      warning.dataset.adventureReference="";
      warning.textContent=say("跨系统占位卡：待 GM 用 SBC 或手填补齐战斗数值。","Placeholder: GM must supply PF1 stats via SBC or by hand.");
      const info=html.ownerDocument.createElement("small");
      info.textContent=Object.entries(reference).map(([k,v])=>`${k}: ${v}`).join(" · ");
      warning.append(info);header.append(warning);
    }
    if (!header || !state || header.querySelector("[data-import-review]")) return;
    const warning=html.ownerDocument.createElement("small");
    warning.dataset.importReview="";
    warning.textContent=state==="hp"?"离线导入时生命有占位；参战前核准 HP 与战斗数据。":"离线导入：请按签收报告复核派生值。";
    header.append(warning);
  });
  Hooks.on("renderActorDirectory",(_,html)=>{
    if (!designated() || html.querySelector("[data-migration=import]")) return;
    const host=html.querySelector<HTMLElement>(".directory-header")??html;
    bind(host,"import",title,async()=>{
      const zip=await choose();
      if (!zip) return;
      const result=await repair(zip);
      if (result) await report(result);
    });
    bind(host,"archive","受限历史 / GM archive",archive);
  });
}
