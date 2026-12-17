import { character, cn, designated, guard, stamp, type Actor } from "../character/actor";
import { attends } from "../quarter/state";
import { casting } from "../character/daily";
import { circles } from "../character/house";
import { abilities, featSlots, rankBudget } from "../character/rules";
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
import { digest, marks, record, scopedGrants } from "./records";

type Item=foundry.documents.Item;
type Category="prerequisites"|"featCount"|"sources"|"gear"|"skills"|"spellbook"|"load"|"exceptions";
export type Action="waive"|"review"|"revoke";
export type Finding={
  key:string;code:string;category:Category;severity:"red"|"yellow";message:string;item?:string;
  target?:string;grant?:string;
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
                 evidence:unknown,item?:Item,target?:string,grant?:string,approved?:string) {
    const key=digest([a.uuid,category,code,item?.id,evidence,...(approved?[approved]:[])]);
    const prior=saved[key];
    const mark=prior?.action??(approved?"admit":undefined);
    issues.set(key,{key,category,code,severity,message,item:item?.id,target,grant,mark,ref:prior?.ref??approved});
  }
  const s=a.system,build=s.build;
  const f=context(a),policy=readPolicy(),check=decision(policy);
  const items=[...a.items].filter(i=>game.user.isGM || readableItem(i)).sort(byOrder);
  const approvals=new Map<Actor|Item,ReturnType<typeof scopedGrants>>();
  const exceptions=new Map<string,unknown>();
  if (s.rulings) exceptions.set("rulings",s.rulings);
  build?.steps.forEach((step,i)=>{if (step.exception) exceptions.set(`level:${i+1}`,step.exception);});
  for (const doc of [a,...items]) {
    const entries=scopedGrants(a.uuid,doc.getFlag(scope,"prereqApproval"));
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
    const origin={content:id,pack:status.sourcePack,book:status.sourceBook?.id};
    const closedBook=policy.disabledBooks.includes(origin.book??"");
    const closedPack=policy.disabledPacks.includes(origin.pack??"");
    if (status.availability==="banned" || closedBook || closedPack) {
      const bans=policy.bans.filter(b=>origin[b.kind]===b.id).sort((a,b)=>a.kind.localeCompare(b.kind));
      issue("sources","disabled","red",`${name} · ${say("书目关闭或已禁用","Disabled source or banned entry")}`,
        {origin,closedBook,closedPack,bans},item,id);
    }
    if (status.missingSource) issue("sources","missingPack","yellow",`${name} · ${say("来源模块缺失","Source module unavailable")}`,
      [id,status.sourcePack],item);
    if (!id || !ruleFor(id)) return;
    const result=requirement(id,f);
    if (f && !result.missing.length && s.abilityDamage) {
      const score={...f.score};
      for (const k of abilities) score[k]-=s.abilityDamage[k]??0;
      const lost=requirement(id,{...f,score}).missing;
      if (lost.length) issue("prerequisites","injured","yellow",
        `${name} · ${say("属性伤害：暂不满足","Ability damage: temporarily unavailable")} · ${lost.join(" · ")}`,
        [id,lost,score],item,id);
    }
    if (result.missing.length) {
      const key=approvalKey(a.uuid,id,f);
      issue("prerequisites","missing","red",`${name} · ${say("缺","Missing")}: ${result.missing.join(" · ")}`,
        key,item,id,key,approvals.get(item??a)?.[key]?.ref);
    }
    if (result.manual.length) issue("prerequisites","manual","yellow",`${name} · ${result.manual.join(" · ")}`,
      [id,evaluate(ruleFor(id),f).manual],item,id);
  }
  if (s.creature) inspect(s.creature);
  for (const item of items) {
    for (const ref of itemRefs(item.system)) inspect(ref,item);
    const id=item.system.contentId;
    if (item.type==="feat" && (!id || !ruleFor(id)))
      issue("prerequisites","manual","yellow",`${itemView(item).name} · ${say("未登记专长前置，需核对","Unregistered feat requirements; review manually")}`,
        [id,item.name],item);
  }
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
    const slots=build.steps.reduce((total,s,i)=>{
      const n=featSlots({...build,steps:build.steps.slice(0,i)},s.job,s.specializations);
      return total+n.general+Number(n.fighter)+Number(s.choice==="combatTrick" && d.features.includes("combatTrick"));
    },0);
    const selected=build.steps.flatMap(s=>s.feats);
    const extras=items.filter(i=>i.type==="feat" && i.system.enabled!==false);
    const count=selected.length+extras.length;
    checked.add("featCount");
    if (count!==slots) issue("featCount",count>slots?"excessFeats":"unusedFeats",count>slots?"red":"yellow",
      `${say("已启用专长 / 成长名额","Enabled feats / growth slots")} ${count}/${slots}`,
      [slots,selected,extras.map(i=>[i.id,i.system.contentId])]);
    const ranks=new Map<string,number>();
    for (const step of build.steps) for (const [id,n] of Object.entries(step.ranks)) ranks.set(id,(ranks.get(id)??0)+n);
    const branches=new Set<string>(),visible=new Map(items.map(i=>[i.id,i]));
    for (const branch of specialties(a)) {
      if (!visible.has(branch.itemId) || branches.has(branch.id)) continue;
      branches.add(branch.id);
      ranks.set(branch.id,Math.max(ranks.get(branch.id)??0,branch.rank));
    }
    for (const [id,n] of ranks) if (n>d.level) issue("skills","rank","red",
      `${say("技能级数超过总等级","Rank exceeds level")} · ${id} ${n}/${d.level}`,[id,n,d.level],undefined,id);
    const used=[...ranks.values()].reduce((sum,n)=>sum+n,0),max=rankBudget(d,build.race==="human");
    if (used!==max) issue("skills",used>max?"excess":"unused",used>max?"red":"yellow",
      `${say("技能点","Skill points")} ${used}/${max}`,[used,max]);
    for (const key of circles) {
      const [book,level]=key.split("-");
      if (!isBook(book) || (!d.levels[book] && !raw[key])) continue;
      const row=raw[key],limit=casting(d,book,Number(level));
      if (spontaneous(book)) {
        const n=row?.known?.length??0,max=Math.max(0,limit.limit);
        if (n>max) issue("spellbook","excessKnown","red",
          `${key} · ${say("已知法术","Spells known")} ${n}/${max}`,[key,row.known,max]);
        continue;
      }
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
  const active=rows.filter(r=>r.mark!=="waive" && r.mark!=="admit");
  const green=[...checked].filter(key=>!rows.some(r=>r.category===key));
  return {rows,red:active.filter(r=>r.severity==="red").length,yellow:active.filter(r=>r.severity==="yellow").length,
    green,waived:rows.filter(r=>r.mark==="waive").length,reviewed:rows.filter(r=>r.mark==="review").length,
    admitted:rows.filter(r=>r.mark==="admit").length};
}

export function party() {
  checkGM();
  return [...game.actors].filter(a=>a.hasPlayerOwner && attends(a) && canAudit(a)).map(actor=>({actor,result:audit(actor)}));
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
    if (current.mark==="admit" && action==="revoke") {
      const doc=current.item?a.items.get(current.item):a;
      const key=current.grant;
      if (!doc || !key || scopedGrants(a.uuid,doc.getFlag(scope,"prereqApproval"))[key]?.ref!==current.ref)
        throw new LabError("Conflict");
      if (!await doc.update({[`flags.${scope}.prereqApproval.-=${key}`]:null}) ||
          scopedGrants(a.uuid,doc.getFlag(scope,"prereqApproval"))[key]) throw new LabError("Uncertain");
      return;
    }
    if (!await a.update({[`flags.${scope}.auditMarks.${prior.key}`]:{ref,action}}) || reviews(a)[prior.key]?.ref!==ref)
      throw new LabError("Uncertain");
  });
}
