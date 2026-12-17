import { designated } from "../character/actor";
import { checkGM, report } from "../lab/authority";
import { LabError } from "../lab/settlement";
import { button, confirm, esc, input } from "../spells/display";
import { liveInput } from "../flow";
import { prepareStorage } from "../exchange/directories-native";
import { address, apply, collect, decode, diff, discardCorrupt, encode, group, limit, rollback, saved, visibleValue, type Setting } from "./settings";

declare const CONFIG:{ux:{FilePicker:{
  browse(source:"data",root:string):Promise<{files:string[];dirs:string[]}>;
  createDirectory(source:"data",root:string):Promise<unknown>;
  upload(source:"data",root:string,file:File,body:object,options:{notify:false}):Promise<{path:string}>;
}}};
declare const ROUTE_PREFIX:string|undefined;
const t=(k:string)=>game.i18n.localize(`Reborn.Sync.${k}`);
const directory="pf1-reborn-presets";
const safe=/^pf1-reborn-presets\/[a-zA-Z0-9_-]+\.json$/;

async function files(create=false) {
  checkGM();
  const picker=CONFIG.ux.FilePicker;
  const root=await picker.browse("data","");
  if (!root.dirs.includes(directory)) {
    if (!create) return [];
    checkGM();
    await picker.createDirectory("data",directory);
  }
  const result=await picker.browse("data",directory);
  checkGM();
  return result.files.filter(path=>safe.test(path)).sort().reverse();
}
async function load(path:string) {
  checkGM();
  if (!safe.test(path)) throw new LabError("Invalid");
  const prefix=typeof ROUTE_PREFIX==="string" && ROUTE_PREFIX?`/${ROUTE_PREFIX.replace(/^\/|\/$/g,"")}`:"";
  const url=new URL(`${prefix}/${path}`,location.origin);
  if (url.origin!==location.origin) throw new LabError("Invalid");
  const response=await fetch(url,{cache:"no-store",redirect:"error"});
  if (!response.ok || !response.body || Number(response.headers.get("Content-Length"))>limit) throw new LabError("Invalid");
  const reader=response.body.getReader();
  const decoder=new TextDecoder("utf-8",{fatal:true});
  let size=0,raw="";
  for (;;) {
    const part=await reader.read();
    if (part.done) break;
    size+=part.value.length;
    if (size>limit) {await reader.cancel();throw new LabError("Invalid");}
    raw+=decoder.decode(part.value,{stream:true});
  }
  return raw+decoder.decode();
}
async function choose(rows:Setting[],note:string,exporting:boolean) {
  const names=[...new Set(rows.map(group))];
  const html=names.map((name,i)=>`<label><input type="checkbox" name="g${i}" ${name.startsWith("mod:")?"":"checked"}>
    ${name.startsWith("mod:")?esc(name.slice(4)):t(name)} (${rows.filter(r=>group(r)===name).length})</label>`).join("");
  const answer=await input(t("scope"),`<p>${esc(note)}</p>${html}`+(exporting?
    `<details><summary>${t("inspect")}</summary>${rows.map(r=>`<p>${esc(address(r))}: ${esc(JSON.stringify(r.value))}</p>`).join("")}</details>`:""));
  if (!answer) return;
  const selected=rows.filter(r=>answer[`g${names.indexOf(group(r))}`]===true);
  if (!selected.length) ui.notifications.warn(t("empty"));
  return selected;
}
async function send(shared:boolean) {
  const rows=await choose(collect(),t(shared?"public":"local"),true);
  if (!rows?.length) return;
  const raw=encode(rows);
  const name=`${Date.now()}-${foundry.utils.randomID()}.json`;
  const file=new File([raw],name,{type:"application/json"});
  if (shared) {
    const listed=await files(true);
    const path=`${directory}/${name}`;
    if (listed.includes(path)) throw new LabError("Conflict");
    checkGM();
    const result=await CONFIG.ux.FilePicker.upload("data",directory,file,{},{notify:false});
    if (result.path!==path || await load(path)!==raw) throw new LabError("Uncertain");
    ui.notifications.info(`${t("saved")} ${path}`);
  } else {
    const a=document.createElement("a");
    a.download=name;a.href=URL.createObjectURL(file);a.click();
    setTimeout(()=>URL.revokeObjectURL(a.href),1000);
  }
}
async function receive(shared:boolean) {
  let raw:string;
  if (shared) {
    const paths=await files();
    if (!paths.length) return ui.notifications.warn(t("empty"));
    const answer=await input(t("sync"),`<select name="path">${paths.map(p=>`<option>${p}</option>`).join("")}</select>`);
    if (!answer) return;
    if (!paths.includes(String(answer.path))) throw new LabError("Invalid");
    raw=await load(String(answer.path));
  } else {
    let file:File|undefined;
    const pick=await liveInput(t("import"),`<input type="file" accept=".json" required name="file">`,t("next"),node=>{
      const field=node.querySelector<HTMLInputElement>("[name=file]")!;
      field.onchange=()=>{file=field.files?.[0];};
    });
    if (!pick) return;
    if (!file || !/\.json$/i.test(file.name) || file.size>limit) throw new LabError("Invalid");
    raw=await file.text();
  }
  const {result,missing,blocked}=decode(raw);
  const note=`${t("missing")}: ${missing.join(", ")||"—"}\n${t("filtered")}: ${blocked}`;
  if (!result.length) return ui.notifications.warn(`${t("empty")} · ${esc(note)}`);
  const selected=await choose(result,note,false);
  if (!selected?.length) return;
  const changes=diff(selected);
  if (!changes.length) return ui.notifications.info(t("same"));
  const answer=await input(t("preview"),`<p>${t("replace")}</p>`+changes.map(({before,after},i)=>
    `<label><input type="checkbox" name="p${i}" checked>${esc(address(after))} (${t(after.scope)})</label>
    <p>${esc(JSON.stringify(visibleValue(before)))} → ${esc(JSON.stringify(visibleValue(after)))}</p>`).join(""),t("apply"));
  if (!answer) return;
  const approved=changes.filter((_,i)=>answer[`p${i}`]===true);
  if (!approved.length) return ui.notifications.warn(t("empty"));
  await apply(approved);
  ui.notifications.info(t("done"));
}
async function menu() {
  checkGM();
  const options=["save","sync","export","import","rollback"];
  const data=await input(t("title"),`<p>${t("boundary")}</p><select name="op">${options.map(o=>`<option value="${o}">${t(o)}</option>`).join("")}</select>`);
  if (!data) return;
  await prepareStorage();
  checkGM();
  if (data.op==="save" || data.op==="export") return send(data.op==="save");
  if (data.op==="sync" || data.op==="import") return receive(data.op==="sync");
  if (data.op!=="rollback") throw new LabError("Invalid");
  let prior;
  try {prior=saved();}
  catch (error) {
    if (!(error instanceof LabError && error.code==="Conflict")) throw error;
    if (await confirm(t("rollback"),t("corrupt"))) discardCorrupt();
    return;
  }
  if (!prior) return ui.notifications.warn(t("empty"));
  if (await confirm(t("rollback"),prior.changes.map(c=>address(c.before)).join("\n"))) {
    await rollback(prior);
    ui.notifications.info(t("done"));
  }
}
export function initPresets() {
  Hooks.on("renderCompendiumDirectory",(_,html)=>{
    if (!designated() || html.querySelector("[data-reborn=presets]")) return;
    button(html.querySelector(".directory-header")??html,"presets",async()=>{
      try {await menu();}
      catch (error) {
        if (error instanceof LabError) return report(error);
        ui.notifications.error(t("error"));
      }
    });
  });
}
