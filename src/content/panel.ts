import { z } from "zod";
import { character, cn, designated, guard, stamp, type Actor } from "../character/actor";
import { commitInTurn, ensureSettled, equal } from "../economy/ledger";
import { scope } from "../lab/authority";
import { LabError } from "../lab/settlement";
import { activeTurn, turnWrite } from "../lab/turn";
import { button, confirm, esc, input } from "../spells/display";
import { checkMenu, skillModifier } from "../spells/cast";
import { passiveBonuses, passiveConditions } from "../spells/effects";
import { providerRevision } from "../providers";
import { derive } from "../character/rules";
import { groups, hasBranch, isGroup } from "../character/branches";
import { addBranch, branchBudget } from "../character/branches-card";
import { groupTitle } from "../character/branches-ui";
import { stature } from "../character/stature";
import { applySpecialties, bondSource, branchId, classPools, definition, family, pathsFor, sharedDomain, specialties, traits } from "./character";
import { itemView, readableItem, skillLabels, visibleRanks } from "./view";
import { publicName, type ClassEntry, type Pool } from "./catalog";
import { additions, approval, itemRefs } from "../governance/changes";
import { sourceOf } from "../governance/registry";
import { canExploreAction, explore, playMode } from "../ux/exploration";
import { showInMode } from "../hud/free";
import { encounterEpoch, registerRequest, sendRequest, type Review } from "../ux/requests";
import { digest } from "../lab/stamp";
import { disclosed } from "../library";
import { decision } from "../governance/policy";
import { bindPicker } from "../picker";
import { sealedLocaleItem } from "./actor-locale";

const say=(zh:string,en:string)=>cn()?zh:en;
export const poolUnit=(unit:Pool["unit"])=>say({round:"轮",use:"次",point:"点",foot:"尺",minute:"分钟"}[unit],unit);
const receipt=z.strictObject({before:z.int().min(0),after:z.int().positive(),day:z.number().nullable(),
  round:z.string(),item:z.string(),existed:z.boolean(),gm:z.string(),amount:z.int().positive().optional()});
function roundKey(a:Actor) {
  const c=game.combat;
  return c?.started && c.active && c.turns.some(p=>p.actor===a)?`${c.id}:${c.round}`:"";
}
function usage(a:Actor,key:string) {
  const old=a.getFlag(scope,`classUsage.${key}`);
  // 0.16.0 stored only the last debit. Retain it when extending the current rest window.
  const log=old==null?[]:z.array(receipt).parse(Array.isArray(old)?old:[old]);
  return log.filter(r=>r.day===a.system.lastRest);
}
export function poolControls(a:Actor,p:ReturnType<typeof classPools>[number]) {
  let log:ReturnType<typeof usage>;
  try {log=usage(a,p.key);}
  catch (error) {
    if (!(error instanceof z.ZodError)) throw error;
    console.warn("Reborn | Unreadable class pool receipt",p.key,error);
    return null;
  }
  const v=a.system.extensions.pools[p.key],round=roundKey(a),old=log.at(-1);
  const step=p.unit==="foot"?5:1;
  const spend=!!v && v.max-v.spent>=step && !(round && p.oncePerRound && log.some(r=>r.round===round));
  const undo=!!v && !!old && old.gm===game.user.id && old.item===p.itemId && old.after===v.spent && old.round===round;
  return {round,step,spend,undo};
}
const poolRequest=z.strictObject({actor:z.string().regex(/^[a-zA-Z0-9]{16}$/),key:z.string().max(128),
  amount:z.int().positive(),revision:z.string().length(64)});
function freePool(a:Actor,key:string,amount:number,user:LabUser) {
  if (playMode(a)!=="free" || !canExploreAction(a) || !a.system.build || game.actors.get(a.id)!==a ||
      !a.testUserPermission(user,"OWNER") || !user.isGM && !disclosed(a,user)) throw new LabError("Blocked");
  const p=classPools(a,character(a)).find(p=>p.key===key),item=p && a.items.get(p.itemId);
  if (!p?.available || p.atWill || !item?.visible || !item.testUserPermission(user,"OBSERVER") ||
      decision(undefined,undefined,user)(item.system).availability!=="allowed") throw new LabError("Blocked");
  const pool=a.system.extensions.pools[key];
  if (!pool || !Number.isSafeInteger(amount) || amount<1 || amount>pool.max-pool.spent ||
      p.oncePerRound && amount!==1 || p.unit==="foot" && amount%5) throw new LabError("InvalidNumber");
  return {actor:a.id,key,amount,revision:digest([a.uuid,a._stats?.modifiedTime,p.itemId,pool,a.system.lastRest,encounterEpoch()]),
    summary:`${a.name} · ${say(p.cn,p.en)} −${amount} ${poolUnit(p.unit)}`};
}
export async function spendFreePool(a:Actor,key:string,amount:number) {
  const {summary,...row}=freePool(a,key,amount,game.user);
  if (!designated()) return sendRequest("pool",row,summary);
  return spendResource(a,key,false,stamp(a),"",amount,async()=>{
    if (freePool(a,key,amount,game.user).revision!==row.revision) throw new LabError("Conflict");
  });
}
export function initPoolRequests() {
  registerRequest("class-path",async(data,ctx)=>{
    const row=pathRequest.parse(data),actor=game.actors.get(row.actor),item=actor?.items.get(row.item);
    if (!actor || !item || !ctx.manual) throw new LabError("Blocked");
    await changePaths(actor,item,row,ctx);
  },false);
  registerRequest("pool",async(data,ctx)=>{
    const {actor,key,amount,revision}=poolRequest.parse(data),a=game.actors.get(actor);
    if (!a) throw new LabError("Blocked");
    const validate=()=>{
      ctx.verify();
      const live=freePool(a,key,amount,ctx.user);
      if (live.revision!==revision) throw new LabError("Conflict");
      return live.summary;
    };
    const expected=stamp(a);
    if (!await confirm(say("批准能力消耗","Approve resource use"),validate())) return;
    await spendResource(a,key,false,expected,"",amount,async()=>{validate();});
  },false);
}
export async function spendResource(a:Actor,key:string,undo:boolean,expected:string,round=roundKey(a),amount=1,claim?:()=>Promise<void>) {
  await turnWrite(async()=>{
    await ensureSettled();
    const plan=()=>resourcePatch(a,key,undo,expected,round,amount);
    const debit=plan();
    if (claim) {
      await claim();
      if (!equal(debit,plan())) throw new LabError("Conflict");
    }
    if (!await a.update(debit.patch) || a.system.extensions.pools[key]?.spent!==debit.after ||
        !equal(usage(a,key),debit.log)) throw new LabError("Uncertain");
  });
}

function resourcePatch(a:Actor,key:string,undo:boolean,expected:string,round:string,amount:number) {
  guard(a,expected);
  if (roundKey(a)!==round) throw new LabError("StaleTurn");
  const d=a.system.build?character(a):undefined;
  const info=classPools(a,d).find(p=>p.key===key);
  const p=a.system.extensions.pools[key];
  if (!info?.available || info.atWill || !p || !Number.isSafeInteger(p.spent) || p.spent<0) throw new LabError("Invalid");
  const log=usage(a,key),current=log.at(-1),day=a.system.lastRest;
  const raw=a.toObject().system.extensions as typeof a.system.extensions;
  const address=`flags.${scope}.classUsage.${key}`;
  const slot=`system.extensions.pools.${key}`;
  const patch:Record<string,unknown>={};
  if (undo) {
    if (!current || current.day!==day || current.gm!==game.user.id || current.item!==info.itemId ||
        current.after!==p.spent || current.before+(current.amount??1)!==current.after || current.round!==round) throw new LabError("Conflict");
    if (current.existed) patch[`${slot}.spent`]=current.before;
    else patch[`system.extensions.pools.-=${key}`]=null;
    log.pop();
  } else {
    if (!Number.isSafeInteger(amount) || amount<1 || amount>p.max-p.spent || info.oncePerRound && amount!==1 ||
        (info.unit==="foot" && amount%5!==0) || (round && info.oncePerRound && log.some(r=>r.round===round)))
      throw new LabError("Blocked");
    const existed=Object.hasOwn(raw.pools,key);
    log.push({gm:game.user.id,day,round,item:info.itemId,existed,before:p.spent,after:p.spent+amount,amount});
    if (existed) patch[`${slot}.spent`]=p.spent+amount;
    else patch[slot]={refresh:"rest",max:0,spent:p.spent+amount};
  }
  patch[address]=log.length?log:null;
  const after=undo?current!.before:p.spent+amount;
  return {patch,after,log};
}

const pathId=z.string().regex(/^[a-zA-Z0-9]{16}$/);
const pathRequest=z.strictObject({actor:pathId,item:pathId,revision:z.string().length(64),
  path:z.string().max(96),second:z.string().max(96),bond:z.boolean()});
const pathRevision=(a:Actor)=>digest([stamp(a),encounterEpoch()]);
async function changePaths(a:Actor,item:foundry.documents.Item,row:z.infer<typeof pathRequest>,review?:Review) {
  const user=review?.user??game.user;
  function inspect() {
    review?.verify();
    const e=definition(item);
    if (e?.type!=="class" || item.type!=="class" || e.key==="magus" || a.items.get(item.id)!==item ||
        !a.system.build || item.system.enabled===false || sealedLocaleItem(item) || !readableItem(item) ||
        item.getFlag?.(scope,"locked") || decision()(item.system).reason ||
        !user.isGM && (a.isToken || !a.testUserPermission(user,"OWNER") || !disclosed(a,user) ||
          !item.testUserPermission(user,"OBSERVER") || playMode(a)!=="free" || decision(undefined,undefined,user)(item.system).reason))
      throw new LabError("Blocked");
    if (pathRevision(a)!==row.revision) throw new LabError("Conflict");
    const hero=character(a),paths=pathsFor(e,hero);
    const {path,second,bond}=row;
    const keep=e.key==="sorcerer" && hero.levels.wizard>0;
    if (!hero.levels[e.key] || !paths.length || e.key==="wizard" && !hero.features.includes("specialist") ||
        [path,second].some(id=>id && !paths.some(o=>o.id===id)) || second && (e.key!=="cleric" || path===second) ||
        bond && (e.key!=="sorcerer" || keep || path!=="arcane")) throw new LabError("Invalid");
    if ((e.key==="cleric" || e.key==="druid") && sharedDomain(a,hero,{job:e.key,path,second}))
      throw new LabError("Duplicate");
    const other=keep?item.system.secondPath:bond?"object":second;
    const label=(id?:string)=>{const p=paths.find(p=>p.id===id);return p?say(p.cn,p.en):id||"—";};
    return {other,keep,summary:`${a.name} · ${itemView(item).name} → ${label(path)} / ${label(other)}`};
  }
  const expected=stamp(a),{other,keep,summary}=inspect();
  if (item.system.path===row.path && item.system.secondPath===other) return;
  if (!game.user.isGM) return sendRequest("class-path",pathRequest.parse(row),summary);
  if (review && !await confirm(say("核准职业路径","Approve class paths"),`${user.name} · ${summary}`)) return;
  await turnWrite(async()=>{
    const validate=()=>{guard(a,expected);inspect();};
    validate();
    if (review) await commitInTurn("routine",review.message.id,()=>({steps:[],summary,validateStep:validate}));
    validate();
    if (!await item.update({"system.path":row.path,...(!keep && {"system.secondPath":other})}) ||
        item.system.path!==row.path || item.system.secondPath!==other) throw new LabError("Uncertain");
  });
}
export async function configurePaths(a:Actor,item:foundry.documents.Item,e:ClassEntry) {
  const revision=pathRevision(a),hero=character(a),paths=pathsFor(e,hero);
  const keepBond=e.key==="sorcerer" && hero.levels.wizard>0;
  const bond=keepBond?bondSource(a,hero):undefined;
  const bondHint=bond==="familiar"?say("魔宠生效，物品联结暂停。","Familiar active; bonded object suspended."):
    bond==="wizard"?say("由法师模板承接。","Managed by the wizard template."):
      say("仅奥术血统可使用原选择。","The saved choice applies only to the arcane bloodline.");
  const pick=(key:string,value?:string)=>`<select name="${key}"><option value="">—</option>${paths.map(p=>
    `<option value="${p.id}" ${value===p.id?"selected":""}>${esc(say(p.cn,p.en))}</option>`).join("")}</select>`;
  const inputData=await input(itemView(item).name,`<p>${say("仅登记已取得的能力，资格由 GM 核对。切换不恢复消耗。",
    "Record granted powers only. GM checks eligibility. Changing paths does not refund uses.")}</p>`+
    pick("path",item.system.path)+(e.key==="cleric"?pick("second",item.system.secondPath):keepBond?
      `<p>${say("兼职期间保留术士物品联结选择","Sorcerer bond retained while multiclassed")}: ${
        item.system.secondPath==="object"?say("已选","selected"):say("未选","not selected")} · ${bondHint}</p>`:e.key==="sorcerer"?
      `<label><input type="checkbox" name="bond" ${item.system.secondPath==="object"?"checked":""}>${say("奥术血统：物品联结","Arcane bloodline: bonded object")}</label>`:""),
    undefined,root=>{
      const rows=paths.map(p=>({id:p.id,label:say(p.cn,p.en),aliases:[p.en,p.cn,p.id],source:p.source,
        detail:p.pools.map(pool=>`${say(pool.cn??pool.id,pool.en??pool.id)} · ${pool.start}+ · ${poolUnit(pool.unit)}`).join("\n")}));
      for (const select of root.querySelectorAll<HTMLSelectElement>('select[name="path"],select[name="second"]'))
        bindPicker(select,rows,say("职业能力路径","Class paths"));
    });
  if (!inputData) return;
  const path=String(inputData.path??""),second=String(inputData.second??"");
  if ([path,second].some(id=>id && !paths.some(o=>o.id===id)) || (second && (e.key!=="cleric" || path===second)))
    throw new LabError("Invalid");
  if ((e.key==="cleric" || e.key==="druid") && sharedDomain(a,hero,{job:e.key,path,second}))
    return ui.notifications.warn(say("两职业的同名领域须由 GM 裁决，未增加第二份额度。","Shared domain: GM review required. No second allowance granted."));
  await changePaths(a,item,{actor:a.id,item:item.id,path,second,revision,bond:!keepBond && path==="arcane" && inputData.bond===true});
}

export async function configureBranch(a:Actor,item:foundry.documents.Item,copy:boolean) {
  const entry=definition(item);
  if (!entry || (entry.type!=="skill" && entry.type!=="class")) throw new LabError("Invalid");
  const expandable=entry.type==="skill" && family(entry.key);
  const expected=stamp(a);
  const answer=await input(itemView(item).name,`${expandable?`<label>${say("分支名（另建分支请填新名）","Specialty name")}
    <input name="branch" maxlength="48" value="${copy?"":esc(item.system.branch??"")}" ${copy?"required":""}></label>`:""}
    <label>${say("级数（不叠加同名已有级数）","Ranks (not added to existing ranks)")}
    <input type="number" name="rank" min="0" max="20" required value="${copy?0:item.system.rank??0}"></label>`);
  if (!answer) return;
  const rank=Number(answer.rank),branch=expandable?String(answer.branch??"").normalize("NFKC").trim():"";
  if (!Number.isInteger(rank) || rank<0 || rank>20 || branch.length>48 || /[<>[\]@\p{C}]/u.test(branch) ||
      ((copy || entry.type==="skill" && entry.branch) && !branch) ||
      (entry.type==="skill" && a.system.build && rank>a.system.build.steps.length)) throw new LabError("Invalid");
  const system={...sourceOf(entry),rank,branch,summary:entry.en.description};
  const options=await approval(additions(copy?[]:itemRefs(item.system),itemRefs(copy?system:{...item.system,branch})));
  if (!options) return;
  await turnWrite(async()=>{
    guard(a,expected);
    if (a.items.get(item.id)!==item || (copy && !expandable)) throw new LabError("Conflict");
    if (entry.type==="skill") {
      const id=branchId(entry.key,branch);
      const other=specialties(a).filter(r=>copy || item.id!==r.itemId);
      if(other.some(r=>r.id===id) || (copy || id!==branchId(entry.key,item.system.branch||entry.branch||"")) &&
          a.system.build?.steps.some(s=>hasBranch(s,id))) throw new LabError("Duplicate");
      const build=a.system.build;
      if (build) {
        const trial=applySpecialties(derive(build),[...other,{id,key:entry.key,branch,rank,itemId:item.id,contentId:entry.contentId}],build.race==="human");
        if ((trial.ranks.find(r=>r.id===id)?.rank??0)<rank) throw new LabError("Blocked");
      }
    }
    if (copy) {
      const [saved]=await a.createEmbeddedDocuments("Item",[{type:"skill",name:entry.en.name,system}],options);
      if (!saved || saved.system.branch!==branch || saved.system.rank!==rank) throw new LabError("Uncertain");
    } else if (!await item.update({"system.rank":rank,"system.branch":branch},options) || item.system.rank!==rank ||
        item.system.branch!==branch) throw new LabError("Uncertain");
  });
}

export async function rollSkill(a:Actor,id:string) {
  const mode=playMode(a);
  if (mode==="waiting") throw new LabError("StaleTurn");
  if (!game.user.isGM && mode==="free") {
    if (!a.isOwner || !a.system.build || !visibleRanks(a,character(a)).some(r=>r.id===id))
      throw new LabError("Blocked");
    return explore(a,{kind:"check",key:id});
  }
  const expected=stamp(a);
  const d=character(a),s=d.ranks.find(r=>r.id===id);
  if (!s || s.trained && !s.rank || stature(a).conflict) throw new LabError("Manual");
  if (mode==="turn") {
    const turn=activeTurn();
    if (!turn || turn.actor!==a || !designated()) throw new LabError("StaleTurn");
    return checkMenu(turn,{actor:a,id});
  }
  guard(a,expected);
  const revision=providerRevision();
  const modifier=skillModifier(s,passiveBonuses(a),passiveConditions(a));
  const roll=await new foundry.dice.Roll("1d20").evaluate({allowInteractive:true});
  guard(a,expected);
  if (revision!==providerRevision() || playMode(a)!=="free") throw new LabError("Conflict");
  const content=`${a.name} · ${skillLabels(a)(s)} · ${roll.total} + (${s.total}) + (${modifier}) = ${roll.total+s.total+modifier}`;
  if (!await foundry.documents.ChatMessage.create({whisper:[game.user.id],flags:{[scope]:{skillReport:true}},content:`<p>${esc(content)}</p>`}))
    throw new LabError("Uncertain");
}

function branchPanel(a:Actor,card:HTMLElement) {
  const build=a.system.build;
  if (!build?.steps.length || game.user.isGM && !designated() || card.querySelector("[data-branch-controls]")) return;
  const root=card.ownerDocument.createElement("details");
  root.dataset.branchControls="";
  const summary=card.ownerDocument.createElement("summary");
  const {used,total,cap}=branchBudget(a);
  summary.textContent=`${say("技能分支","Skill specialties")} · ${used}/${total} · ${say("本级可新增","Available this level")} ≤ ${cap}`;
  const controls=card.ownerDocument.createElement("div");
  controls.className="reborn-actions";
  for (const group of groups) {
    button(controls,"newSpecialty",()=>addBranch(a,group));
    controls.lastElementChild!.textContent=`+ ${groupTitle(group)}`;
  }
  if (designated() || !game.user.isGM) {
    const names=skillLabels(a);
    for (const skill of visibleRanks(a,character(a))) {
      if (!isGroup(skill.id.split(":")[0]) || !build.steps.some(s=>hasBranch(s,skill.id)) ||
          skill.trained && !skill.rank) continue;
      button(controls,"rollBranch",()=>rollSkill(a,skill.id));
      controls.lastElementChild!.textContent=`${names(skill)} · ${say("检定","Roll")} (${skill.total})`;
      showInMode(controls.lastElementChild as HTMLElement,playMode(a),designated()?"free turn":"free");
    }
  }
  root.append(summary,controls);
  const header=card.querySelector("[data-dashboard-overview]");
  if (header) header.after(root);else card.prepend(root);
}

function section(a:Actor,card:HTMLElement) {
  if (!a.isOwner || a.isToken || a.type!=="character" || card.querySelector("[data-catalog-panel]")) return;
  branchPanel(a,card);
  const readable=[...a.items].filter(i=>readableItem(i) && definition(i));
  if (!readable.length) return;
  const list=readable.filter(i=>["race","class","trait","skill"].includes(i.type));
  const d=list.length && a.system.build?character(a):undefined,editable=designated();
  const pools=list.length?classPools(a,d):[],chosen=list.length?traits(a):[],branches=list.length?specialties(a):[];
  const root=card.ownerDocument.createElement("details");
  root.dataset.catalogPanel="";
  const summary=card.ownerDocument.createElement("summary");
  summary.textContent=list.length?`${say("种族、职业资源、特征与技能","Race, pools, traits & skills")} (${list.length})`:
    say("来源译文","Source translations");
  root.append(summary);
  const expected=list.length && editable?stamp(a):"";
  button(root,"refreshContent",async()=>{
    const changes=[...a.items].filter(i=>readableItem(i) && definition(i)).flatMap(i=>{
      const display=itemView(i);
      return display.name===i.name && display.description===(i.system.summary??"")?[]:
        [`${publicName(i.name)} → ${display.name} · ${display.description.slice(0,100)}`];
    });
    if (!changes.length) return ui.notifications.info(say("没有显示差异","No display differences"));
    if (await confirm(say("按来源刷新展示，不改原件","Refresh display only"),changes.join("\n"))) a.render(false);
  });
  root.lastElementChild!.textContent=say("预览来源译文","Preview source translations");
  for (const i of list) {
    const e=definition(i)!;
    const row=card.ownerDocument.createElement("div");
    row.className="reborn-actions";
    row.dataset.contentId=e.contentId;
    row.dataset.contentType=e.type;
    root.append(row);
    const control=(key:string,name:string,run:()=>Promise<unknown>)=>{
      button(row,key,run);row.lastElementChild!.textContent=name;
    };
    control("openContent",itemView(i).name,()=>i.sheet.render({force:true}));
    if (e.type==="race") row.append(d && e.key===a.system.build?.race?say("已由角色种族生效","Applied by build"):
      say("参考，不覆盖已有种族","Reference; does not replace race"));
    if (e.type==="trait") {
      const active=chosen.find(t=>t.item===i)?.active;
      row.append(`${e.category} · ${!d?say("需正式角色","Build required"):active?
        e.bonuses.length?say("生效","Active"):say("手裁","Manual"):say("已关闭或同类压制","Off or suppressed")}`);
      if (editable) control("toggleTrait",i.system.enabled===false?say("启用","Enable"):say("关闭","Disable"),async()=>{
        await turnWrite(async()=>{
          guard(a,expected);
          const next=i.system.enabled===false;
          if (!await i.update({"system.enabled":next}) || i.system.enabled!==next) throw new LabError("Uncertain");
        });
      });
    }
    if (e.type==="class") {
      const level=d && e.key!=="magus"?d.levels[e.key]:i.system.rank??0;
      row.append(` · ${level}`);
      if (pools.some(p=>p.itemId===i.id && p.available && !p.atWill)) row.append(say(
        " · 资源消耗由 GM 在本池「撤回上次」，不走「撤回生命 / 探索」。",
        " · The GM refunds here with Undo last, not Undo health / exploration."));
      if (d && (e.key==="cleric" || e.key==="druid") && sharedDomain(a,d))
        row.append(say("同名领域计次暂停，交 GM 裁决","Overlapping domain paused for GM review"));
      if (editable && d && level && pathsFor(e,d).length && !(e.key==="wizard" && !d.features.includes("specialist")))
        control("classPaths",say("选择能力 / 领域","Select powers / domains"),()=>configurePaths(a,i,e));
      if (level && e.features.length) {
        const details=card.ownerDocument.createElement("details");
        details.innerHTML=`<summary>${say("已获特性（按原职业表）","Base class features")}</summary>`+
          e.features.slice(0,level).map(f=>`<div>${f.level} · ${esc(say(f.cn,f.en))}</div>`).join("");
        row.append(details);
      }
      for (const p of pools.filter(p=>p.itemId===i.id)) {
        if (p.start>level && level>0) continue;
        const line=card.ownerDocument.createElement("div");
        line.className="reborn-actions";line.dataset.pool=p.key;
        row.append(line);
        const v=a.system.extensions.pools[p.key];
        line.append(`${say(p.cn,p.en)} · ${p.atWill?"∞":`${v?Math.max(0,v.max-v.spent):0}/${v?.max??0}`} ${poolUnit(p.unit)}`);
        if (p.key==="crb-lay-on-hands" && level>=4) line.append(say(" · 引导正能量耗 2"," · Channel costs 2"));
        if (p.key==="crb-smite" && level>=11) line.append(say(" · 审判灵氲耗 2"," · Aura of justice costs 2"));
        if (!p.available) line.append(say("核对职业等级或属性","Check level or score"));
        else if ((editable || !game.user.isGM) && a.system.build && v) {
          const controls=poolControls(a,p);
          if (!controls) {
            line.append(` · ${game.i18n.localize("Reborn.Dock.manual")}`);
            continue;
          }
          const {round,step,spend,undo}=controls;
          if (spend && (editable || canExploreAction(a))) {
            const amount=card.ownerDocument.createElement("input");
            // The spend action validates this value independently of the actor form.
            amount.setAttribute("form","");
            amount.type="number";amount.min=amount.step=amount.value=String(step);
            amount.max=String(v.max-v.spent);amount.style.width="5em";
            amount.setAttribute("aria-label",say("消耗数量","Amount"));
            if (!p.oncePerRound && v.max-v.spent>1) {
              line.append(amount);
              showInMode(amount,playMode(a),editable?"free turn":"free");
            }
            button(line,"spendPool",()=>{
              const mode=playMode(a);
              if (mode==="free") return spendFreePool(a,p.key,amount.valueAsNumber);
              if (mode!=="turn" || !editable || activeTurn()?.actor!==a) throw new LabError("StaleTurn");
              return spendResource(a,p.key,false,expected,roundKey(a),amount.valueAsNumber);
            });
            line.lastElementChild!.textContent=editable?say("消耗","Spend"):say("申请消耗","Request use");
            showInMode(line.lastElementChild as HTMLElement,playMode(a),editable?"free turn":"free");
          }
          if (editable && undo) {
            button(line,"undoPool",()=>spendResource(a,p.key,true,expected,round));
            line.lastElementChild!.textContent=say("撤回上次","Undo last");
          }
        }
      }
      if (editable && d && e.key==="magus") control("classRank",say("手填等级","Manual level"),()=>configureBranch(a,i,false));
    }
    if (e.type==="skill") {
      const b=branches.find(x=>x.itemId===i.id);
      const r=d?.ranks.find(s=>s.id===b?.id);
      if (r) row.dataset.skillId=r.id;
      if (b && r && b.rank>r.rank) {
        const note=card.ownerDocument.createElement("small");
        note.textContent=say("超出可用技能点，已限额","Capped at available ranks");
        row.append(note);
      }
      row.append(r?` · ${r.rank} → ${r.trained && !r.rank?"—":r.total}`:say("需正式角色","Build required"));
      if (editable) {
        control("skillRank",say("调整","Edit"),()=>configureBranch(a,i,false));
        if (family(e.key)) control("addBranch",say("新分支","New branch"),()=>configureBranch(a,i,true));
      }
      if ((editable || !game.user.isGM) && r && (!r.trained || r.rank) &&
          !a.system.build?.steps.some(step=>isGroup(r.id.split(":")[0]) && hasBranch(step,r.id))) {
        control("rollBranch",say("检定","Roll"),()=>rollSkill(a,r.id));
        showInMode(row.lastElementChild as HTMLElement,playMode(a),editable?"free turn":"free");
      }
    }
  }
  const header=card.querySelector("[data-dashboard-overview]");
  if (header) header.after(root);else card.prepend(root);
}
export function initContentPanel() {
  Hooks.on("renderCreatureSheet",({actor},html)=>{
    const root=html.querySelector<HTMLElement>(".reborn-card");
    if (root && root.dataset.rebornRestricted===undefined) section(actor,root);
  });
}
