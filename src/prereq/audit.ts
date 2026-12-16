import { character, cn, designated, guard, stamp, type Actor } from "../character/actor";
import { casting } from "../character/daily";
import { circles } from "../character/house";
import { rankBudget } from "../character/rules";
import { specialties } from "../content/character";
import { magicSlot, wornGear } from "../content/crb2/gear";
import { byOrder } from "../content/order";
import { itemView, readableItem } from "../content/view";
import { ensureSettled } from "../economy/ledger";
import { buildRefs, itemRefs, spellRefs } from "../governance/changes";
import { decision, readPolicy } from "../governance/policy";
import type { Identity } from "../governance/sources";
import { checkGM, scope } from "../lab/authority";
import { LabError } from "../lab/settlement";
import { turnWrite } from "../lab/turn";
import { searchable } from "../library";
import { spontaneous } from "../spells/books";
import { isBook } from "../spells/schema";
import { approvalKey } from "./admission";
import { evaluate, featureRules } from "./check";
import { context, requirement, ruleFor, title } from "./context";
import { admissions, digest, marks, record } from "./records";

type Item=foundry.documents.Item;
type Category="prerequisites"|"sources"|"gear"|"skills"|"spellbook"|"load"|"exceptions";
export type Action="waive"|"review"|"revoke";
export type Finding={
  key:string;code:string;category:Category;severity:"red"|"yellow";message:string;item?:string;
  mark?:Action|"admit";ref?:string;
};
const say=(zh:string,en:string)=>cn()?zh:en;

export function canAudit(a:Actor) {
  return a.type==="character" && !a.isToken && game.actors.get(a.id)===a &&
    (game.user.isGM || a.isOwner && a.testUserPermission(game.user,"OWNER") && searchable(a));
}
function reviews(a:Actor) {
  return marks.parse(a.getFlag(scope,"auditMarks")??{});
}

export function audit(a:Actor) {
  if (!canAudit(a)) throw new LabError("Unavailable");
  const issues=new Map<string,Finding>(),checked=new Set<Category>(["prerequisites","sources","gear","exceptions"]);
  const saved=reviews(a);
  function issue(category:Category,code:string,severity:Finding["severity"],message:string,
                 evidence:unknown,item?:Item,approved?:string) {
    const key=digest([a.uuid,category,code,item?.id,evidence]);
    const prior=saved[key];
    const mark=prior?.action??(approved?"admit":undefined);
    issues.set(key,{key,category,code,severity,message,item:item?.id,mark,ref:prior?.ref??approved});
  }
  const s=a.system,build=s.build;
  const f=context(a),policy=readPolicy(),check=decision(policy);
  const items=[...a.items].filter(i=>game.user.isGM || readableItem(i)).sort(byOrder);
  const approvals=new Map<Actor|Item,ReturnType<typeof admissions.parse>>();
  const exceptions=new Map<string,unknown>();
  if (s.rulings) exceptions.set("rulings",s.rulings);
  build?.steps.forEach((step,i)=>{if (step.exception) exceptions.set(`level:${i+1}`,step.exception);});
  for (const doc of [a,...items]) {
    const entries=admissions.parse(doc.getFlag(scope,"prereqApproval")??{});
    const id=doc===a?"actor":`item:${doc.id}`;
    if (Object.keys(entries).length) {
      approvals.set(doc,entries);
      exceptions.set(`approved:${id}`,Object.entries(entries).sort());
    }
    const history=doc.getFlag(scope,"governanceApproval");
    if (Array.isArray(history) && history.length) exceptions.set(`policy:${id}`,history);
  }
  if (exceptions.size) issue("exceptions","override","yellow",say("有 GM 覆写或特批记录","GM override or exception on file"),
    digest([...exceptions].sort(([x],[y])=>x<y?-1:x>y?1:0)));
  function inspect(ref:Identity,item?:Item) {
    const id=ref.contentId;
    const status=check(ref);
    const name=id?title(id):item?itemView(item).name:say("来源","Source");
    const disabled=status.availability==="banned" || policy.disabledBooks.includes(status.sourceBook?.id??"") ||
      policy.disabledPacks.includes(status.sourcePack??"");
    if (disabled) issue("sources","disabled","red",`${name} · ${say("书目关闭或已禁用","Disabled source or banned entry")}`,
      [id,status.sourcePack,status.sourceBook?.id,status.availability],item);
    if (status.missingSource) issue("sources","missingPack","yellow",`${name} · ${say("来源模块缺失","Source module unavailable")}`,
      [id,status.sourcePack],item);
    if (!id || !ruleFor(id)) return;
    const result=requirement(id,f);
    if (result.missing.length) {
      const key=approvalKey(id,f);
      issue("prerequisites","missing","red",`${name} · ${say("缺","Missing")}: ${result.missing.join(" · ")}`,
        key,item,approvals.get(item??a)?.[key]);
    }
    if (result.manual.length) issue("prerequisites","manual","yellow",`${name} · ${result.manual.join(" · ")}`,
      [id,evaluate(ruleFor(id),f).manual],item);
  }
  for (const item of items) for (const ref of itemRefs(item.system)) inspect(ref,item);
  for (const ref of buildRefs(build)) inspect(ref);
  for (const step of build?.steps??[]) if (featureRules.has(step.choice)) inspect({contentId:step.choice});
  const raw=a.toObject().system.spellSlots??{};
  for (const ref of spellRefs(raw)) inspect(ref);
  const worn=items.filter(i=>i.type==="gear" && i.system.carried && i.system.equipped && !i.system.reserved &&
    i.system.quantity>0 && (i.system.kind!=="gear" || (magicSlot(i.system.contentId)??"none")!=="none"));
  const effective=new Set(wornGear(worn.map(i=>i.system)));
  for (const item of worn) if (!effective.has(item.system))
    issue("gear","slot","red",`${itemView(item).name} · ${say("装备槽位已满，未生效","Slot full; item suppressed")}`,
      [item.system.contentId,item.system.kind],item);
  if (build) {
    checked.add("skills");checked.add("spellbook");checked.add("load");
    const d=character(a);
    const ranks=new Map<string,number>();
    for (const step of build.steps) for (const [id,n] of Object.entries(step.ranks)) ranks.set(id,(ranks.get(id)??0)+n);
    const branches=new Set<string>(),visible=new Map(items.map(i=>[i.id,i]));
    for (const branch of specialties(a)) {
      if (!visible.has(branch.itemId) || branches.has(branch.id)) continue;
      branches.add(branch.id);
      ranks.set(branch.id,Math.max(ranks.get(branch.id)??0,branch.rank));
    }
    for (const [id,n] of ranks) if (n>d.level) issue("skills","rank","red",
      `${say("技能级数超过总等级","Rank exceeds level")} · ${id} ${n}/${d.level}`,[id,n,d.level]);
    const used=[...ranks.values()].reduce((sum,n)=>sum+n,0),max=rankBudget(d,build.race==="human");
    if (used!==max) issue("skills",used>max?"excess":"unused",used>max?"red":"yellow",
      `${say("技能点","Skill points")} ${used}/${max}`,[used,max]);
    for (const key of circles) {
      const [book,level]=key.split("-");
      if (!isBook(book) || spontaneous(book) || (!d.levels[book] && !raw[key])) continue;
      const row=raw[key],limit=casting(d,book,Number(level));
      // A restricted slot cannot absorb excess ordinary preparations, or vice versa.
      const count=(row?.prepared?.length??0)+(row?.metamagic?.length??0);
      const special=Number(!!row?.special),cap=limit.capacity,extra=Number(limit.restricted);
      const over=count>cap || special>extra;
      if (over || count<cap || special<extra) issue("spellbook",over?"overprepared":"free",over?"red":"yellow",
        `${key} · ${say("准备","Prepared")} ${count}/${cap}${extra||special?` + ${special}/${extra}`:""}`,[key,count,cap,special,extra]);
    }
    if (d.enc.category==="over") issue("load","overloaded","red",
      `${say("超载","Overloaded")} ${d.enc.weight}/${d.enc.limits[2]} lb`,[d.enc.weight,d.enc.limits[2]]);
  } else issue("prerequisites","noBuild","yellow",say("手填卡，等级与成长需核对","Manual character; check advancement"),"manual");
  const rows=[...issues.values()];
  const active=rows.filter(r=>!r.mark || r.mark==="revoke");
  const green=[...checked].filter(key=>!rows.some(r=>r.category===key));
  return {rows,red:active.filter(r=>r.severity==="red").length,yellow:active.filter(r=>r.severity==="yellow").length,
    green,waived:rows.length-active.length};
}

export function party() {
  checkGM();
  return [...game.actors].filter(a=>a.hasPlayerOwner && canAudit(a)).map(actor=>({actor,result:audit(actor)}));
}

export async function markFinding(a:Actor,prior:Finding,action:Action,reason:string) {
  checkGM();
  if (!["review","waive","revoke"].includes(action)) throw new LabError("Invalid");
  const expected=stamp(a);
  await turnWrite(async()=>{
    await ensureSettled();
    guard(a,expected);
    const current=audit(a).rows.find(r=>r.key===prior.key);
    if (!current || current.ref!==prior.ref || (action==="revoke")!==!!(current.mark && current.mark!=="revoke"))
      throw new LabError("Conflict");
    const ref=await record(a.uuid,current.key,action,reason);
    guard(a,expected);
    if (!designated() || !audit(a).rows.some(r=>r.key===prior.key && r.ref===prior.ref)) throw new LabError("Conflict");
    if (!await a.update({[`flags.${scope}.auditMarks.${prior.key}`]:{ref,action}}) || reviews(a)[prior.key]?.ref!==ref)
      throw new LabError("Uncertain");
  });
}
