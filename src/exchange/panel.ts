import { checkGM, scope } from "../lab/authority";
import { turnWrite } from "../lab/turn";
import { designated, label } from "../character/actor";
import { abilities, jobs, races } from "../character/rules";
import { confirm, esc, input } from "../spells/display";
import { baseline } from "../spells/schema";
import { download, readZip, type Transfer } from "./contract";
import { initial, primary, type Mapping, type Plan } from "./mapping";
import { inspectPlan, migrate, prepare, redact, tally, type Result } from "./importer";
import { destinations, privateArchives, registerLedger } from "./native";
import { unseal } from "./private";

const title="导入 PF1 迁移包 / Import PF1 ZIP";
const api = () => foundry.applications.api.DialogV2;
function bind(root:HTMLElement,key:string,text:string,run:()=>Promise<void>) {
  const b=root.ownerDocument.createElement("button");
  b.type="button";b.dataset.migration=key;b.textContent=text;
  b.addEventListener("click",async()=>{
    if (b.disabled) return;
    b.disabled=true;
    try { checkGM();await run(); }
    catch (error) {
      console.error("PF1 Reborn | Import",error instanceof Error?error.name:"Unknown");
      ui.notifications.error("操作未完成，请检查指定 GM、ZIP 版本、校验、映射及归档口令。不要重复覆盖目标。");
    } finally { b.disabled=false; }
  });
  root.append(b);
}

async function choose() {
  let selected:File|undefined;
  const ok=await api().confirm({window:{title},rejectClose:false,
    content:`<section class="reborn-battle"><p>仅在备份后的独立世界试导。请勿分享带私聊的原包。单包 ≤128 MiB。</p>
      <label data-drop style="border:1px dashed;padding:1em">选择或拖放一个 .zip / Drop ZIP
      <input type="file" name="archive" accept=".zip,application/zip"></label><small data-picked></small></section>`,
    render:(_,dialog)=>{
      const input=dialog.element.querySelector<HTMLInputElement>("[name=archive]")!;
      const target=dialog.element.querySelector<HTMLElement>("[data-drop]")!;
      const pick=(file?:File)=>{
        selected=file;
        dialog.element.querySelector("[data-picked]")!.textContent=file?.name??"";
      };
      input.addEventListener("change",()=>pick(input.files?.[0]));
      target.addEventListener("dragover",e=>e.preventDefault());
      target.addEventListener("drop",e=>{e.preventDefault();e.stopPropagation();pick(e.dataTransfer?.files[0]);});
    }});
  if (!ok) return;
  if (!selected || !/\.zip$/i.test(selected.name) || selected.size>128*1024*1024) throw new Error("ZIP");
  checkGM();
  return readZip(new Uint8Array(await selected.arrayBuffer()));
}

function option(id:string,name:string,selected=false) {
  return `<option value="${esc(id)}" ${selected?"selected":""}>${esc(name)}</option>`;
}
const options=(keys:readonly string[],selected?:string)=>keys.map(k=>option(k,label(k),k===selected)).join("");

function details(p:Plan,i:number,docs:ReturnType<typeof destinations>) {
  const r=p.row;
  const actors=r.actor?.classes??[];
  const duplicates=docs.filter(d=>d.uuid.startsWith(`${p.type}.`) && d.name===r.name);
  const choices=duplicates.map(d=>option(d.uuid,`${d.name} · ${d.uuid}`)).join("");
  let form="";
  if (choices && primary.includes(p.type) && !p.parent?.row.actor && !r.pack && !r.message) {
    form+=`<label>同名：<select name="existing${i}">${option("","另建，不覆盖")}${choices}</select></label>`;
  }
  if (r.kind==="Actor") {
    form+=`<p>HP ${r.actor?.stats.hp}/${r.actor?.stats.max} · AC ${r.actor?.stats.ac} · ${esc(r.actor?.race??"")}</p>
      <select name="mode${i}">${option("fixed","手填卡：确认旧版实时值，不加永久修正")}${option("build","按下列映射重算：核对种族前属性 / 生命骰合计")}</select>
      <label>种族<select name="race${i}">${option("","请选择")}${options(races,r.actor?.race.toLowerCase())}</select></label>
      <label>自由 +2<select name="ability${i}">${options(abilities)}</select></label>`+
      actors.map((a,n)=>`<label>${esc(a.name)} ${a.level??"?"} / HP ${a.hp??"?"}<select name="job${i}_${n}">${option("","待定")}${options(jobs,a.name.toLowerCase())}</select></label>`).join("");
  }
  if (r.kind==="Item" && r.subtype==="spell") {
    form+=`<select name="spell${i}">${option("","仅归档")}${baseline.map(s=>option(s.id,`${s.name} · ${s.cn}`,s.id===p.mapping.spell)).join("")}</select>`;
  }
  return form ? `<details><summary>修复映射 ${duplicates.length?"· 同名":""}</summary>${form}</details>` : "";
}

async function repair(t:Transfer) {
  const initialPlan=await prepare(t,new Map(),new Map());
  const docs=destinations();
  const rows:string[]=[];
  const missing=new Set<string>();
  const privateRows=t.rows.filter(r=>r.message?.private).length;
  for (const [i,p] of initialPlan.plans.entries()) {
    const r=p.row;
    const state=await inspectPlan(p);
    for (const ref of r.links) if (!initialPlan.links.has(ref)) missing.add(ref);
    rows.push(`<div><label><input type="checkbox" name="pick${i}" data-kind="${r.kind}" checked>
      ${r.kind} · ${esc(r.message?.private?"私聊":r.name)} · ${state}</label>
      <small>${esc(r.uuid)} ${r.notes.length?" · 待核对":""}</small>${details(p,i,docs)}</div>`);
  }
  const refs=[...missing];
  const m=t.manifest;
  const data=await input("预检与映射修复台 / Review",`<p>${esc(m.world)} · ${m.core} / PF1 ${m.systemVersion} · v${m.version}
    ${m.count} 条 · ${m.media.length} 路径 / ${m.media.filter(x=>x.included).length} 文件 · 受限聊天 ${privateRows}</p>
    <select name="selection">${option("picked","按下方勾选（默认全选）")}${option("all","整包全选")}${option("none","仅预检，不写入")}</select>
    <label>本次最多新增（0 不限）<input type="number" min="0" max="100000" name="limit" value="0" required></label>
    <label><input type="checkbox" name="media" ${m.media.some(x=>x.included)?"checked":""}>恢复随包本地媒体</label>
    ${privateRows?`<label><input type="checkbox" name="private">授权导入受限聊天 · 仅 GM 解锁</label>
      <label>自定归档口令（至少 12 位，另行保管）<input name="secret" type="password" autocomplete="new-password"></label>`:""}
    <details ${refs.length?"open":""}><summary>断开的引用 ${refs.length}</summary>
      ${refs.map((ref,i)=>`<label>${esc(ref)}<select name="ref${i}">${option("","不猜测，列入待核对")}${docs.map(d=>option(d.uuid,`${d.name} · ${d.uuid}`)).join("")}</select></label>`).join("")}</details>
    <p>已存在的目标不覆盖；重新选择同包和相同映射即可续传。仅在明确关联时使用同名文档。</p>${rows.join("")}`,"核对选择");
  if (!data || data.selection==="none") return;
  checkGM();
  const choices=new Map<string,Mapping>(),repairs=new Map<string,string>();
  refs.forEach((ref,i)=>{if(data[`ref${i}`]) repairs.set(ref,String(data[`ref${i}`]));});
  for (const [i,p] of initialPlan.plans.entries()) {
    const r=p.row;
    const choice=initial(r);
    if ((data.selection!=="all" && data[`pick${i}`]!==true) || (r.message?.private && data.private!==true)) choice.action="skip";
    else if (data[`existing${i}`]) {
      choice.action="use";choice.target=String(data[`existing${i}`]);
    } else if (r.kind==="Actor" && data[`mode${i}`]==="build") {
      choice.action="build";choice.race=String(data[`race${i}`]);choice.flexible=abilities.find(k=>k===data[`ability${i}`]);
      choice.jobs=r.actor?.classes.map((_,n)=>String(data[`job${i}_${n}`]));
    } else if (r.kind==="Item" && r.subtype==="spell") choice.spell=String(data[`spell${i}`]??"");
    choices.set(r.uuid,choice);
  }
  const secret=data.private===true?String(data.secret??""):"";
  if (data.private===true && secret.length<12) throw new Error("Password too short");
  const prepared=await prepare(t,choices,repairs);
  const selected=prepared.plans.filter(p=>p.mapping.action!=="skip");
  const limit=Number(data.limit);
  if (!selected.length || !Number.isSafeInteger(limit) || limit<0) return;
  if (!await confirm(title,`${selected.length} 条 · ${selected.filter(p=>p.row.message?.private).length} 受限聊天
已备份目标世界，确认开始？公开聊天将对玩家只读，私聊以口令加密，其他文档默认仅 GM。`)) return;
  const progress=document.createElement("dialog");
  progress.innerHTML="<p>准备中…</p><button>本笔后暂停 / Pause</button>";
  document.body.append(progress);
  let stop=false;
  progress.addEventListener("cancel",()=>{stop=true;});
  progress.querySelector("button")!.onclick=()=>{stop=true;};
  progress.showModal();
  try {
    let outcome:Result|undefined;
    await turnWrite(async()=>{
      outcome=await migrate(t,prepared,{secret,limit:limit||Infinity,media:data.media===true,stop:()=>stop,
        progress:(n,total)=>{progress.querySelector("p")!.textContent=`${n} / ${total}`;}});
    });
    return outcome;
  } finally {progress.remove();}
}

async function report(result:Result) {
  checkGM();
  const counts=tally(result);
  const view=Object.entries(counts).map(([kind,v])=>`${kind} ${v.input} = ${v.automatic} / ${v.review} / ${v.skipped} / ${v.failed}`);
  const data=await input("迁移签收 / Audit",`<strong>${result.paused?"已暂停":"处理结束"} · 新增 ${result.created} · 核账 ${result.entries.length}</strong>
    <p>输入 = 自动 / 待审 / 跳过 / 失败\n${esc(view.join("\n"))}</p>
    <details><summary>媒体待核对 ${result.media.length}</summary><p>${esc(result.media.join("\n"))}</p></details>
    <label><input type="checkbox" name="full">下载完整报告（仅本地 GM）</label>
    <label><input type="checkbox" name="redacted">下载脱敏统计</label>
    <label><input type="checkbox" name="sign">已核对，签收无待续、无失败批次</label>`+
    result.entries.map(e=>`<details><summary>${esc(e.name)} · ${esc(e.reason)}</summary>
      <pre style="white-space:pre-wrap">${esc(JSON.stringify(e,null,2))}</pre></details>`).join(""),"完成");
  if (!data) return;
  checkGM();
  const signed=!!data.sign && !result.paused && !result.entries.some(e=>e.status==="failed");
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
