import { download, groups, makeZip, validReference } from "./contract";
import type { Data, LegacyActor, Snapshot } from "./contract";
import { collectMedia, safePath } from "./media";

type Group = typeof groups[number];
type Dict = Record<string,unknown>;
interface LegacyDocument {
  uuid:string; id:string; name:string; type:string; documentName:string; system:unknown;
  actor?:LegacyDocument; items?:Iterable<LegacyDocument>; tokens?:Iterable<LegacyDocument>;
  pages?:Iterable<LegacyDocument>; results?:Iterable<LegacyDocument>; sounds?:Iterable<LegacyDocument>;
  author?:{name:string}; rolls?:{formula:string;total:number}[];
  folder?:LegacyDocument; toObject():Dict;
}
interface Pack {
  collection:string; documentName:string; title:string; metadata:{packageType:string};
  folders:Iterable<LegacyDocument>; getDocuments():Promise<LegacyDocument[]>;
}
declare const game:{
  user:{isGM:boolean}; version:string; system:{id:string;version:string}; world:{id:string};
  packs:Iterable<Pack>;modules:Iterable<{id:string;version:string;active:boolean}>;
  folders:Iterable<LegacyDocument>; actors:Iterable<LegacyDocument>;items:Iterable<LegacyDocument>;
  scenes:Iterable<LegacyDocument>;journal:Iterable<LegacyDocument>;tables:Iterable<LegacyDocument>;
  playlists:Iterable<LegacyDocument>;messages:Iterable<LegacyDocument>;macros:Iterable<LegacyDocument>;
};
declare const Hooks:{on(name:string,fn:(app:unknown,html:HTMLElement)=>void):void};
const labels = {folders:"目录 / Folders",actors:"角色与随身物品 / Actors",items:"世界物品 / Items",
  scenes:"场景与独立棋子 / Scenes",journals:"日志 / Journals",tables:"滚动表 / Tables",
  playlists:"播放列表 / Playlists",packs:"世界自建合集 / World packs",chat:"公开聊天 / Public chat",
  archive:"宏与模块隔离说明 / Archive notes"};
const record = (x:unknown):Dict=>x && typeof x==="object" && !Array.isArray(x)?Object.fromEntries(Object.entries(x)):{};
const str = (x:unknown)=>typeof x==="string"?x:"";
const num = (x:unknown)=>typeof x==="number" && Number.isFinite(x)?x:null;
const int = (x:unknown)=>Number.isSafeInteger(x)?Number(x):null;
const name = (x:unknown)=>str(x).trim().slice(0,256)||"—";
function localGM() {
  if (!game.user.isGM || game.version!=="13.351" || game.system.id!=="pf1" || game.system.version!=="11.11") {
    throw new Error("仅限 GM · Foundry 13.351 / PF1 11.11");
  }
}

function actorSnapshot(doc:LegacyDocument):LegacyActor {
  const s = record(doc.system), att=record(s.attributes), hp=record(att.hp), ac=record(att.ac), saves=record(att.savingThrows);
  const total = (o:unknown)=>int(record(o).total);
  const items = Array.from(doc.items??[]);
  const wallet = record(s.currency);
  const pp=int(wallet.pp),gp=int(wallet.gp),sp=int(wallet.sp),cp=int(wallet.cp);
  const attributes = record(s.abilities);
  const ability = (k:string)=>int(record(attributes[k]).value);
  const slots:Snapshot["slots"] = [];
  const books = record(record(att.spells).spellbooks);
  for (const [book,b] of Object.entries(books)) {
    const row=record(b), job=str(row.class);
    for (const [key,slot] of Object.entries(record(row.spells))) {
      const level = /^spell([0-9])$/.exec(key);
      if (!level) continue;
      const min=int(record(slot).remaining)??int(record(slot).value),max=int(record(slot).max);
      if (min || max || job) slots.push({book,job,level:Number(level[1]),min,max,cl:total(row.cl)});
    }
  }
  return {attributes:{str:ability("str"),dex:ability("dex"),con:ability("con"),int:ability("int"),wis:ability("wis"),cha:ability("cha")},
    race:items.find(i=>i.type==="race")?.name??"",wallet:{pp,gp,sp,cp},
    classes:items.filter(i=>i.type==="class").map(i=>({name:i.name,level:int(record(i.system).level),hp:int(record(i.system).hp)})),
    stats:{hp:int(hp.value),max:int(hp.max),temp:int(hp.temp),nonlethal:int(hp.nonlethal),ac:total(ac.normal),touch:total(ac.touch),
      flat:total(ac.flatFooted),cmd:total(att.cmd),fort:total(saves.fort),ref:total(saves.ref),will:total(saves.will),
      bab:total(att.bab),init:total(att.init),speed:total(record(att.speed).land),slots,
      wealth:pp===null||gp===null||sp===null||cp===null?null:pp*1000+gp*100+sp*10+cp}};
}

const restricted=".secret,.gm-only,.gm-sensitive-data,[data-visibility='gm'],[data-visibility='owner'],[data-visibility='self']";
function cleanPath(path:unknown,media:Set<string>,notes:string[]) {
  if (!path) return;
  if (typeof path!=="string" || path.length>2048 || !safePath(path)) {
    notes.push("内联或不支持的媒体未搬运，请人工核对");
    return;
  }
  media.add(path);
  return path;
}
function plain(html:unknown,media?:Set<string>,notes:string[]=[]) {
  const el=document.createElement("template");
  el.innerHTML=str(html);
  const content=el.content;
  const hidden=content.querySelectorAll(restricted);
  if (hidden.length) notes.push("发现受限内容，未拍平成公开文本");
  if (media) for (const node of hidden) node.remove();
  for (const node of content.querySelectorAll("script,style,iframe,object,form,button,input,svg,template,noscript")) node.remove();
  for (const link of content.querySelectorAll<HTMLElement>("[data-uuid]")) {
    const uuid=link.dataset.uuid;
    link.replaceWith(`@UUID[${uuid}]{${link.textContent?.trim()??""}}`);
  }
  for (const img of content.querySelectorAll("img,video,audio")) {
    const path=media && cleanPath(img.getAttribute("src"),media,notes);
    if (path) img.replaceWith(`\n[media:${path.replaceAll("]","%5D")}]\n`);
  }
  for (const block of content.querySelectorAll("p,br,div,li,h1,h2,h3,tr")) block.after("\n");
  return (content.textContent??"").trim().replace(/\n{3,}/g,"\n\n");
}
function refs(text:string) {
  return [...text.matchAll(/@UUID\[([a-zA-Z0-9_.-]+)\]/g)].map(m=>m[1]);
}
function snapshot(doc:LegacyDocument,group:Group,media:Set<string>,pack?:string,parent?:string):Data[] {
  const raw=doc.toObject();
  const kind = doc.documentName;
  const system=record(doc.system);
  const row:Data = {uuid:doc.uuid,kind:"Unsupported",group,name:name(doc.name),notes:[],links:[],pack,
    parent:parent??doc.folder?.uuid,subtype:str(doc.type)};
  const children:Data[]=[];
  const mediaPath=(x:unknown)=>cleanPath(x,media,row.notes);
  const flags=Object.keys(record(raw.flags)).filter(k=>k!=="core" && k!=="pf1");
  if (flags.length) row.notes.push(`未执行模块数据: ${flags.join(", ").slice(0,410)}`);
  if (Array.isArray(raw.effects) && raw.effects.length) row.notes.push(`效果需复核: ${raw.effects.length}`);
  switch (kind) {
    case "Folder":
      row.kind=kind;row.subtype=str(raw.type);break;
    case "Actor":
      row.kind=kind;row.actor=actorSnapshot(doc);row.img=mediaPath(raw.img);
      row.body=plain(record(record(system.details).biography).value,media,row.notes);
      for (const item of doc.items??[]) children.push(...snapshot(item,group,media,pack,doc.uuid));
      break;
    case "Item": {
      row.kind=kind;row.img=mediaPath(raw.img);row.body=plain(record(system.description).value,media,row.notes);
      const prep=record(system.preparation);
      const weight=num(system.weight)??num(record(system.weight).value);
      if (weight!==null && (weight<0 || weight>1000000)) row.notes.push("重量超出支持范围");
      row.item={count:int(system.quantity),weight:weight!==null && weight>=0 && weight<=1000000?weight:null,equipped:system.equipped===true,
        book:str(system.spellbook),level:int(system.level),prepared:int(prep.maxAmount),remaining:int(prep.preparedAmount)};
      const ref=str(record(raw._stats).compendiumSource);
      if (ref) row.links.push(ref);
      if (Array.isArray(system.actions) && system.actions.length) row.notes.push(`自定义动作未启用: ${system.actions.length}`);
      break;
    }
    case "Scene": {
      row.kind=kind;row.img=mediaPath(record(raw.background).src);
      const grid=record(raw.grid);
      row.scene={width:Number(raw.width),height:Number(raw.height),padding:Number(raw.padding),grid:Number(grid.size),
        distance:Number(grid.distance),units:str(grid.units),gridType:Number(grid.type),walls:[]};
      for (const w of Array.isArray(raw.walls)?raw.walls:[]) {
        const c=record(w).c;
        if (Array.isArray(c) && c.length===4 && c.every(Number.isSafeInteger)) row.scene.walls.push([c[0],c[1],c[2],c[3]]);
      }
      for (const field of ["drawings","tiles","regions","lights","notes","templates","sounds","walls"]) {
        const values=raw[field];
        if (Array.isArray(values) && values.length) row.notes.push(`${field}: ${values.length}（几何/行为需核对）`);
      }
      for (const token of doc.tokens??[]) children.push(...snapshot(token,group,media,pack,doc.uuid));
      break;
    }
    case "Token": {
      row.kind=kind;row.img=mediaPath(record(raw.texture).src);
      row.token={actor:raw.actorId?`Actor.${raw.actorId}`:null,linked:raw.actorLink===true,hidden:raw.hidden===true,
        x:Number(raw.x),y:Number(raw.y),width:Number(raw.width),height:Number(raw.height),
        elevation:Number(raw.elevation),disposition:Number(raw.disposition),changed:Object.keys(record(record(raw.delta).system))};
      if (doc.actor && !row.token.linked) row.actor=actorSnapshot(doc.actor);
      if (row.token.actor) row.links.push(row.token.actor);
      for (const field of ["items","effects"]) {
        const values=record(raw.delta)[field];
        if (Array.isArray(values) && values.length) row.notes.push(`独立 ${field}: ${values.length}（需核对）`);
      }
      break;
    }
    case "JournalEntry":
      row.kind=kind;row.pages=Array.from(doc.pages??[],p=>{
        const raw=p.toObject();
        const text=plain(record(raw.text).content,media,row.notes);
        row.links.push(...refs(text));
        return {uuid:p.uuid,name:name(p.name),text,img:mediaPath(raw.src)};
      });
      break;
    case "RollTable":
      row.kind=kind;row.body=str(raw.formula);
      row.results=Array.from(doc.results??[],r=>{
        const d=r.toObject(), range=Array.isArray(d.range)?d.range:[1,1];
        const ref=validReference(d.documentUuid)?d.documentUuid:undefined;
        if (d.documentUuid && !ref) row.notes.push("表项引用无效");
        if (ref) row.links.push(ref);
        const description=plain(d.description??d.text,media,row.notes);
        row.links.push(...refs(description));
        const low=int(range[0])??1,high=int(range[1])??low;
        const weight=int(d.weight);
        if (!weight || weight<1 || weight>1000000 || high<low || !Array.isArray(d.range)) row.notes.push("表项范围或权重需核对");
        return {name:plain(d.name,media,row.notes),description,low,high:Math.max(low,high),
          weight:weight && weight>0 && weight<=1000000?weight:1,ref};
      });
      break;
    case "Playlist":
      row.kind=kind;row.sounds=Array.from(doc.sounds??[],s=>{
        const raw=s.toObject();
        return {name:name(s.name),path:mediaPath(raw.path)??"",volume:Number(raw.volume),repeat:!!raw.repeat};
      });
      break;
    case "Macro":
      row.kind="Macro";row.notes.push("仅记录宏名称与类型，未携带命令");break;
    default:
      row.subtype=kind;row.notes.push("此文档类型仅归档标识");
  }
  if (kind!=="RollTable") row.links.push(...refs(row.body??""));
  if (!row.links.every(validReference)) row.notes.push("格式异常的引用仅保留文本");
  row.links=[...new Set(row.links.filter(validReference))];
  return [row,...children];
}

function chat(doc:LegacyDocument,privateOK:boolean):Data[] {
  const d=doc.toObject();
  const notes:string[]=[];
  const body=[plain(d.flavor,undefined,notes),plain(d.content,undefined,notes)].filter(Boolean).join("\n");
  const privateMessage = d.blind!==false || !Array.isArray(d.whisper) || d.whisper.length>0 || !!notes.length;
  if (privateMessage && !privateOK) return [];
  return [{kind:"ChatMessage",group:"chat",uuid:doc.uuid,name:privateMessage?"Whisper":"Chat",
    body,links:[],notes:[],
    message:{private:privateMessage,author:name(record(d.speaker).alias||doc.author?.name),at:Number(d.timestamp),
      rolls:Array.from(doc.rolls??[],r=>`${r.formula} = ${r.total}`.slice(0,512))}}];
}

async function exportWorld(selected:Group[],privateOK:boolean,include:boolean) {
  localGM();
  const mediaPaths=new Set<string>();
  const rows:Data[]=[];
  for (const group of selected) {
    if (group==="chat") {
      for (const m of game.messages) rows.push(...chat(m,privateOK));
    } else if (group==="packs") {
      for (const p of game.packs) {
        if (p.metadata.packageType!=="world" || !p.collection.startsWith("world.")) continue;
        const key=`Compendium.${p.collection}`;
        rows.push({group,uuid:key,name:name(p.title),kind:"Pack",subtype:p.documentName,notes:[],links:[]});
        for (const f of p.folders) rows.push(...snapshot(f,group,mediaPaths,key));
        for (const d of await p.getDocuments()) rows.push(...snapshot(d,group,mediaPaths,key));
      }
    } else {
      const list = group==="archive"?game.macros:group==="journals"?game.journal:game[group];
      for (const doc of list) rows.push(...snapshot(doc,group,mediaPaths));
    }
  }
  const modules=[...game.modules].filter(m=>m.active).map(m=>({id:m.id,version:m.version}));
  if (selected.includes("archive")) for (const m of modules) {
    rows.push({kind:"Module",group:"archive",uuid:`Module.${m.id}`,name:name(m.id),subtype:m.version,links:[],notes:["仅版本清单，不执行脚本或移植设置"]});
  }
  const {media,files} = await collectMedia([...mediaPaths],include,async size=>
    !!await confirm(`确认媒体均为自建或已授权，打包 ${size} 字节（约 ${(size/1048576).toFixed(2)} MiB）？超大资源请单独复制媒体目录。`));
  localGM();
  const zip = await makeZip({format:"pf1-reborn",version:1,core:"13.351",system:"pf1",systemVersion:"11.11",
    exporter:"1.0.0",world:game.world.id,created:new Date().toISOString(),groups:selected,modules,media,whispers:privateOK},rows,files);
  localGM();
  download(`pf1-${game.world.id}-${Date.now()}.zip`,zip);
  ui.notifications.info(`ZIP · ${rows.length} 条 / ${media.filter(m=>m.included).length} 媒体 / ${media.filter(m=>m.issue).length} 待核对`);
  if (include && media.some(m=>!m.included && m.issue.includes("单独复制"))) ui.notifications.warn("部分媒体未打包，请按清单单独复制本地资源目录。");
}

const confirm = (content:string)=>foundry.applications.api.DialogV2.confirm({
  window:{title:"PF1 · 只读导出 / Export"},content:`<p>${content}</p>`,rejectClose:false
});
async function panel() {
  localGM();
  const data=await foundry.applications.api.DialogV2.input({window:{title:"PF1 11.11 → Reborn · ZIP"},
    content:`<div style="display:grid;gap:5px;max-height:60vh;overflow:auto">
      <select name="mode"><option value="all">一键全选整世界 / Entire world</option><option value="some">仅勾选项 / Selection</option></select>
      ${groups.map(k=>`<label><input type="checkbox" name="${k}">${labels[k]}</label>`).join("")}
      <hr><label><input type="checkbox" name="media">附带本地媒体 / Include media</label>
      <label><input type="checkbox" name="private">另含私聊、暗骰归档（需再次确认）/ Private history</label>
      <small>只读。全选不含私聊和媒体文件。宏仅列名称，不含命令。请只导出有权搬迁的内容。</small></div>`,
    ok:{label:"生成 ZIP / Export"},rejectClose:false});
  if (!data) return;
  const selected=groups.filter(k=>data.mode==="all"||data[k]===true);
  if (!selected.length) throw new Error("请至少选择一个类别");
  const privateOK = data.private===true && selected.includes("chat");
  if (privateOK && !await confirm("ZIP 里会包含明文私聊及暗骰。仅供受信任 GM 本地保管，禁止分享。确认继续？")) return;
  await exportWorld(selected,privateOK,data.media===true);
}
function install(_:unknown,html:HTMLElement) {
  if (!game.user.isGM || !(html instanceof HTMLElement) || html.querySelector("[data-pf1-export]")) return;
  const button=document.createElement("button");
  button.type="button";button.dataset.pf1Export="zip";
  button.textContent="导出 PF1 迁移包 / Export ZIP";
  button.onclick=async()=>{
    button.disabled=true;
    try { await panel(); }
    catch (error) { console.error("PF1 export",error); ui.notifications.error("未导出。请确认版本、类别及大小；超大媒体请单独复制。"); }
    finally {button.disabled=false;}
  };
  (html.querySelector(".directory-header")??html.querySelector(".settings-sidebar")??html).prepend(button);
}
Hooks.on("renderSettings",install);
Hooks.on("renderActorDirectory",install);
