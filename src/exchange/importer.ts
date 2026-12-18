import { checkGM, scope } from "../lab/authority";
import { digest, mediaBytes, type Transfer } from "./contract";
import { differences, mapDocument, planRows, spellLink, type Mapping, type Plan, type Target } from "./mapping";
import { actual, createNative, find, lookup, packAllowed, receipt, recordOf, removeIfUntouched, saveReceipt, signature, type Native } from "./native";
import { restoreMedia } from "./media";
import { seal } from "./private";
import { guard as guardPrep } from "../prep/store";
import { mediaCategories } from "./visual";
import { matchActor } from "./matching";

type Status = "automatic"|"review"|"skipped"|"failed";
type Audit = {
  sourceHash:string; mapping?:Mapping; item?:Plan["row"]["item"];
  source:string; kind:string; name:string; target?:string; status:Status; reason:string; notes:string[];
  links:{source:string;target?:string;valid:boolean}[]; comparison?:ReturnType<typeof differences>;
};
export interface Result {world:string; created:number; paused:boolean; entries:Audit[]; media:string[]}

export function tally(result:Result) {
  const counts:Record<string,Record<Status|"input",number>>={};
  for (const e of result.entries) {
    const row=counts[e.kind]??={input:0,automatic:0,review:0,skipped:0,failed:0};
    row.input++;
    row[e.status]++;
  }
  return counts;
}
export function redact(result:Result) {
  return {counts:tally(result),created:result.created,paused:result.paused,mediaIssues:result.media.length,
    linksNeedingReview:result.entries.reduce((n,e)=>n+e.links.filter(l=>!l.valid).length,0),
    changedFields:result.entries.flatMap(e=>e.comparison?.values.filter(v=>v.source!==v.target).map(v=>v.field)??[])};
}

export async function prepare(transfer:Transfer,choices:Map<string,Mapping>,repairs:Map<string,string>) {
  checkGM();
  const cross=transfer.manifest.importMode==="cross-system-adventure";
  const plans=await planRows(transfer.manifest.world,transfer.rows,choices,transfer.manifest.system);
  const links=new Map<string,string>();
  const prior=new Set<Plan>();
  const templateParents=new Set<Plan>();
  for (const p of plans) {
    if (p.type==="Archive" || p.row.message?.private ||
        (p.parent && p.parent.type!=="Folder" && (p.parent.mapping.action==="use" || templateParents.has(p.parent)))) continue;
    if (p.mapping.template) {
      if (!p.mapping.template.startsWith("Compendium.")) throw new Error("Invalid creature pack");
      await matchActor(p.mapping.template);
      templateParents.add(p);
    }
    if (p.row.foreign && p.mapping.action==="use") await matchActor(p.dest);
    if (p.mapping.action==="skip") {
      const doc=await find(p);
      if (!doc || !recordOf(doc) || ("getFlag" in doc ? doc.getFlag(scope,"source")!==p.id : !packAllowed(doc))) continue;
      if (p.type==="Actor" && "getFlag" in doc && doc.getFlag(scope,"matchedTemplate")) templateParents.add(p);
      prior.add(p);
    } else if (p.type==="Actor" && p.mapping.action==="create" && !p.mapping.template) {
      const existing=await find(p);
      if (existing && "getFlag" in existing && existing.getFlag(scope,"matchedTemplate")) templateParents.add(p);
    }
    if (p.type==="Pack") continue;
    if (p.mapping.action==="use" && !await lookup(p.dest)) throw new Error("关联对象已不存在");
    links.set(p.row.uuid,p.dest);
    for (const page of p.row.pages??[]) {
      const id=page.uuid.split(".").at(-1);
      if (!id || !/^[a-zA-Z0-9]{16}$/.test(id)) continue;
      const dest=`${p.dest}.JournalEntryPage.${id}`;
      if (p.mapping.action!=="use" || await lookup(dest)) links.set(page.uuid,dest);
    }
  }
  for (const [from,to] of repairs) {
    if (cross && (plans.some(p=>p.row.token?.actor===from) || links.has(from))) throw new Error("Protected adventure reference");
    if (cross && to.startsWith("Actor.")) await matchActor(to);
    if (!/^(Actor|Item|JournalEntry|RollTable|Playlist|Scene)\.[A-Za-z0-9]{16}$/.test(to) || !await lookup(to)) {
      throw new Error("修复目标无效");
    }
    links.set(from,to);
  }
  for (const p of plans) {
    for (const ref of p.row.links) {
      const paired=!cross && spellLink(ref);
      if (paired && !links.has(ref)) links.set(ref,paired);
    }
    p.hash=await digest([p.hash,p.dest,p.row.links.map(r=>links.get(r)??null),
      ...(p.parent?.mapping.grid?[p.parent.mapping.grid]:[])]);
  }
  const {recordsHash,importMode,world,system}=transfer.manifest;
  return {plans,links,prior,templateParents,recordsHash,importMode,world,system};
}

export async function inspectPlan(p:Plan) {
  if (p.type==="Archive") return "本地隔离";
  if (p.mapping.action==="use") return "仅关联";
  const doc=await find(p);
  if (!doc) return "新增";
  return recordOf(doc)===await receipt(p,doc) ? "已导入" : "冲突：来源、映射或目标变化；保留原件";
}

async function writeOne(p:Plan,data:Target) {
  checkGM();
  if (await find(p)) throw new Error("预览后出现同 ID 目标，未覆盖");
  const created=await createNative(p,data);
  const original=await signature(created);
  try {
    const hash=await digest([p.hash,original]);
    await saveReceipt(created,hash);
    const live=await find(p);
    if (!live || recordOf(live)!==hash || await signature(live)!==original) throw new Error("写入回读不一致");
    return live;
  } catch (error) {
    let removed=false;
    try { removed=await removeIfUntouched(p,created,original); }
    catch (cleanup) { console.error("PF1 Reborn | Recovery requires GM verification",p.id,cleanup); }
    throw new Error(removed?"收据失败，已退回本笔未修改的新文档":"文档已改变或身份不确定，保留现场，请恢复备份核对",{cause:error});
  }
}

export async function migrate(transfer:Transfer,prepared:Awaited<ReturnType<typeof prepare>>,options:{
  confirmAdventure?:boolean;
  secret:string; limit:number; stop:()=>boolean; progress:(done:number,total:number,failed:number)=>void; media:boolean
}) {
  checkGM();
  const {recordsHash,importMode,world,system}=transfer.manifest;
  if (prepared.recordsHash!==recordsHash || prepared.importMode!==importMode ||
      prepared.world!==world || prepared.system!==system) throw new Error("Import package changed after preview");
  const cross=importMode==="cross-system-adventure";
  if (cross && options.confirmAdventure!==true) throw new Error("Confirm cross-system adventure import");
  const {plans,links}=prepared;
  const result:Result={world:transfer.manifest.world,created:0,paused:false,entries:[],media:[]};
  const assets=new Map<string,string>();
  const pendingMedia=new Set<string>();
  const manifest=new Map(transfer.manifest.media.map(m=>[m.path,m]));
  const byRow=new Map<string,Set<string>>();
  const categories=mediaCategories(transfer.rows,byRow);
  const accepted=new Set(prepared.prior);
  const sources=new Map(plans.map(p=>[p.row.uuid,p]));
  const checked = new Map<string,boolean>();
  let failed=0;
  for (const [completed,p] of plans.entries()) {
    if (!result.paused) options.progress(completed,plans.length,failed);
    const r=p.row;
    const a:Audit={source:r.uuid,kind:r.kind,name:r.message?.private?"私聊（不展示内容）":r.name,status:"skipped",
      sourceHash:r.hash,...(!r.message && {mapping:p.mapping,item:r.item}),
      reason:"未选择",links:[],notes:r.message?.private?[]:[...p.notes]};
    result.entries.push(a);
    if (p.mapping.action==="skip") continue;
    if (p.type==="Archive") {
      a.reason="仅限本地隔离报告，不创建或执行";
      a.status="review";
      continue;
    }
    if (result.paused || options.stop() || result.created>=options.limit) {
      result.paused=true;a.reason="中断待续：重新选择同包";continue;
    }
    checkGM();
    if (p.parent && p.parent.type!=="Folder" && (!accepted.has(p.parent) || p.parent.mapping.action==="use" || prepared.templateParents.has(p.parent)) ||
        p.pack && !accepted.has(p.pack)) {
      a.status="review";a.reason="依赖未导入或冲突，未向其他文档写入";continue;
    }
    try {
      if (p.parent?.type==="Actor" && (await lookup(p.parent.dest))?.getFlag(scope,"matchedTemplate")) {
        a.status="review";a.reason="保留已匹配的合集副本，不追加外来物品";continue;
      }
      if (r.foreign && p.mapping.action==="use") await matchActor(p.dest);
      if (p.mapping.template) await matchActor(p.mapping.template);
      if (r.token) {
        const key=r.token.actor;
        const dest=key && links.get(key);
        const source=key && sources.get(key);
        if (cross && (!source || !source.row.foreign || dest && source.dest!==dest)) throw new Error("Invalid adventure prototype");
        if (cross && source && source.mapping.action==="use") await matchActor(source.dest);
        if (source && source.mapping.template) await matchActor(source.mapping.template);
        if (!dest || !/^Actor\.[a-zA-Z0-9]{16}$/.test(dest) || (source && source.dest===dest && !accepted.has(source)) ||
            !await lookup(dest)) {
          a.status="review";a.reason="未找到已确认的原型，未写入棋子";continue;
        }
      }
      const state=await inspectPlan(p);
      if (state.startsWith("冲突")) {a.status="review";a.reason=state;continue;}
      let doc:Native|undefined;
      if (state==="新增") {
        const paths=p.mapping.template?[]:[...(byRow.get(r.uuid)??[])].map(path=>manifest.has(path)?path:path.replaceAll("%5D","]"));
        for (const path of paths) {
          if (!path || assets.has(path) || options.stop()) continue;
          const m=manifest.get(path);
          if (!m) {
            result.media.push(`清单没有此媒体：${path}`);
            pendingMedia.add(path);
            assets.set(path,"");
            continue;
          }
          const key=`media/${m.sha256}`;
          const bytes=options.media && m.included?await mediaBytes(transfer,m):undefined;
          const resolved=await restoreMedia([options.media?m:{...m,included:false}],
            bytes?{[key]:bytes}:{},checkGM,categories);
          result.media.push(...resolved.issues);
          if (options.media && m.included && (resolved.issues.length || !resolved.paths.get(path)))
            throw new Error(`随包媒体安装或回读失败，未创建文档。修复存储后重导：${path}`);
          if (resolved.issues.length) pendingMedia.add(path);
          // Only a missing local reference may be deferred. Do not relink corrupt bytes.
          assets.set(path,resolved.paths.get(path)??"");
        }
        if (options.stop()) {result.paused=true;a.reason="中断待续：重新选择同包";continue;}
        if (paths.some(path=>pendingMedia.has(path))) p.notes.push("媒体待核对：缺失文件按清单补齐后刷新；校验失败的文件未关联");
        let data:Target;
        if (p.mapping.template) {
          data=p.parent?.type==="Folder" && accepted.has(p.parent)?{folder:p.parent.id}:{};
          p.notes.push("已选择 PF1 合集原型，复制其数值与图像，不使用外来角色资料");
        } else if (r.message?.private) {
          if (!options.secret) {a.reason="未授权私聊";continue;}
          const sealed=await seal(r,options.secret,p.id);
          data={_id:p.id,name:`[PF1] 受限归档 ${p.id.slice(-5)}`,ownership:{default:0},
            pages:[{name:"GM",type:"text",text:{content:"<p>仅指定 GM 可从迁移面板解锁此历史记录。</p>"}}],
            flags:{[scope]:{sealed}}};
        } else data=p.type==="Pack"?{}:mapDocument(p,links,assets);
        const flags=data.flags as Record<string,Target>|undefined;
        data.flags={[scope]:{...flags?.[scope],source:p.id}};
        if (p.parent?.type==="Folder" && !accepted.has(p.parent)) {
          delete data.folder;p.notes.push("目录缺失，暂放根目录");
        }
        if (p.mapping.grid || p.parent?.mapping.grid) guardPrep();
        doc=await writeOne(p,data);
        result.created++;
        a.notes=r.message?.private?[]:[...p.notes];
        a.reason="新增并回读确认";
        a.status=a.notes.length?"review":"automatic";
      } else {
        doc=await find(p);
        if (!doc) throw new Error("目标已变化");
        a.reason=state;
        if (state==="仅关联") a.status="review";
      }
      accepted.add(p);a.target=p.dest;
      if (r.actor) {
        const values=actual(doc,p);
        if (values) {
          a.comparison=differences({...r.actor.stats,attributes:r.actor.attributes},values,p.mapping.action);
          if (a.comparison.values.some(v=>v.source!==v.target) ||
              JSON.stringify(a.comparison.sourceSlots)!==JSON.stringify(a.comparison.targetSlots)) a.status="review";
        } else { a.status="review";a.notes.push("目标实时值不可用"); }
      }
    } catch (error) {
      a.status="failed";
      failed++;
      a.reason=r.message?.private?"受限归档失败，核对权限与口令":error instanceof Error?error.message:"写入失败";
      console.error("PF1 Reborn | Migration",p.id,r.message?.private?"Private archive failed":error);
    }
  }
  const unresolved=new Set<string>();
  for (const p of plans) {
    if (accepted.has(p)) continue;
    unresolved.add(p.dest);
    for (const page of p.row.pages??[]) unresolved.add(`${p.dest}.JournalEntryPage.${page.uuid.split(".").at(-1)}`);
  }
  for (const [i,p] of plans.entries()) {
    const entry=result.entries[i];
    if (!entry.target) continue;
    for (const ref of p.row.links) {
      const target=links.get(ref);
      if (target && !checked.has(target)) {
        try { checked.set(target,!!await lookup(target)); }
        catch (error) { console.warn("PF1 Reborn | Unresolved link",error);checked.set(target,false); }
      }
      const valid=!!target && !!checked.get(target) && !unresolved.has(target);
      entry.links.push({source:ref,target,valid});
      if (!valid && entry.status!=="failed") {
        entry.status="review";
        if (target && unresolved.has(target)) entry.notes.push(`引用待核对：${ref} 未按本次版本导入，保留原件。`);
      }
    }
  }
  checkGM();
  if (!result.paused) options.progress(plans.length,plans.length,failed);
  return result;
}
