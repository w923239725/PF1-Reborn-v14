import { z } from "zod";
import { character, cn, designated, guard, stamp, type Actor } from "../character/actor";
import { ensureSettled, equal } from "../economy/ledger";
import { scope } from "../lab/authority";
import { LabError } from "../lab/settlement";
import { activeTurn, turnWrite } from "../lab/turn";
import { button, confirm, esc, input } from "../spells/display";
import { checkMenu, skillModifier } from "../spells/cast";
import { passiveBonuses, passiveConditions } from "../spells/effects";
import { providerRevision } from "../providers";
import { derive } from "../character/rules";
import { stature } from "../character/stature";
import { applySpecialties, branchId, classPools, definition, family, specialties, traits } from "./character";
import { itemView, skillLabels } from "./view";
import { publicName } from "./catalog";

const say=(zh:string,en:string)=>cn()?zh:en;
const receipt=z.strictObject({before:z.int().min(0),after:z.int().positive(),day:z.number().nullable(),
  round:z.string(),item:z.string(),existed:z.boolean(),gm:z.string()});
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
export async function spendResource(a:Actor,key:string,undo:boolean,expected:string,round=roundKey(a)) {
  await turnWrite(async()=>{
    await ensureSettled();
    guard(a,expected);
    if (roundKey(a)!==round) throw new LabError("StaleTurn");
    const d=a.system.build?character(a):undefined;
    const info=classPools(a,d).find(p=>p.key===key);
    const p=a.system.extensions.pools[key];
    if (!info?.available || !p || !Number.isSafeInteger(p.spent) || p.spent<0) throw new LabError("Invalid");
    const log=usage(a,key),current=log.at(-1),day=a.system.lastRest;
    const raw=a.toObject().system.extensions as typeof a.system.extensions;
    const address=`flags.${scope}.classUsage.${key}`;
    const slot=`system.extensions.pools.${key}`;
    const patch:Record<string,unknown>={};
    if (undo) {
      if (!current || current.day!==day || current.gm!==game.user.id || current.item!==info.itemId ||
          current.after!==p.spent || current.before+1!==current.after || current.round!==round) throw new LabError("Conflict");
      if (current.existed) patch[`${slot}.spent`]=current.before;
      else patch[`system.extensions.pools.-=${key}`]=null;
      log.pop();
    } else {
      if (p.spent>=p.max || (round && info.unit==="round" && log.some(r=>r.round===round)))
        throw new LabError("Blocked");
      const existed=Object.hasOwn(raw.pools,key);
      log.push({gm:game.user.id,day,round,item:info.itemId,existed,before:p.spent,after:p.spent+1});
      if (existed) patch[`${slot}.spent`]=p.spent+1;
      else patch[slot]={refresh:"rest",max:0,spent:p.spent+1};
    }
    patch[address]=log.length?log:null;
    const after=p.spent+(undo?-1:1);
    if (!await a.update(patch) || a.system.extensions.pools[key]?.spent!==after ||
        !equal(usage(a,key),log)) throw new LabError("Uncertain");
  });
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
  await turnWrite(async()=>{
    guard(a,expected);
    if (a.items.get(item.id)!==item || (copy && !expandable)) throw new LabError("Conflict");
    if (entry.type==="skill") {
      const id=branchId(entry.key,branch);
      const other=specialties(a).filter(r=>copy || item.id!==r.itemId);
      if(other.some(r=>r.id===id)) throw new LabError("Duplicate");
      const build=a.system.build;
      if (build) {
        const trial=applySpecialties(derive(build),[...other,{id,key:entry.key,branch,rank,itemId:item.id,contentId:entry.contentId}],build.race==="human");
        if ((trial.ranks.find(r=>r.id===id)?.rank??0)<rank) throw new LabError("Blocked");
      }
    }
    if (copy) {
      const [saved]=await a.createEmbeddedDocuments("Item",[{type:"skill",name:entry.en.name,
        system:{contentId:entry.contentId,rank,branch,summary:entry.en.description}}]);
      if (!saved || saved.system.branch!==branch || saved.system.rank!==rank) throw new LabError("Uncertain");
    } else if (!await item.update({"system.rank":rank,"system.branch":branch}) || item.system.rank!==rank ||
        item.system.branch!==branch) throw new LabError("Uncertain");
  });
}

export async function rollSkill(a:Actor,id:string) {
  const expected=stamp(a);
  const d=character(a),s=d.ranks.find(r=>r.id===id);
  if (!s || s.trained && !s.rank || stature(a).conflict) throw new LabError("Manual");
  if (roundKey(a)) {
    const turn=activeTurn();
    if (!turn) throw new LabError("StaleTurn");
    return checkMenu(turn,{actor:a,id});
  }
  guard(a,expected);
  const revision=providerRevision();
  const modifier=skillModifier(s,passiveBonuses(a),passiveConditions(a));
  const roll=await new foundry.dice.Roll("1d20").evaluate({allowInteractive:true});
  guard(a,expected);
  if (revision!==providerRevision() || roundKey(a)) throw new LabError("Conflict");
  const content=`${a.name} · ${skillLabels(a)(s)} · ${roll.total} + (${s.total}) + (${modifier}) = ${roll.total+s.total+modifier}`;
  if (!await foundry.documents.ChatMessage.create({whisper:[game.user.id],flags:{},content:`<p>${esc(content)}</p>`}))
    throw new LabError("Uncertain");
}

function section(a:Actor,card:HTMLElement) {
  if (!a.isOwner || a.isToken || a.type!=="character" || card.querySelector("[data-catalog-panel]")) return;
  const list=[...a.items].filter(i=>["race","class","trait","skill"].includes(i.type) && definition(i));
  if (!list.length && ![...a.items].some(i=>definition(i))) return;
  const d=a.system.build?character(a):undefined,editable=designated();
  const pools=classPools(a,d),chosen=traits(a),branches=specialties(a);
  const root=card.ownerDocument.createElement("details");
  root.dataset.catalogPanel="";
  const summary=card.ownerDocument.createElement("summary");
  summary.textContent=list.length?`${say("种族、职业资源、特征与技能","Race, pools, traits & skills")} (${list.length})`:
    say("来源译文","Source translations");
  root.append(summary);
  const expected=stamp(a);
  button(root,"refreshContent",async()=>{
    const changes=[...a.items].filter(i=>definition(i) && i.visible && i.testUserPermission(game.user,"OBSERVER")).flatMap(i=>{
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
      for (const p of pools.filter(p=>p.itemId===i.id)) {
        const v=a.system.extensions.pools[p.key];
        row.append(`${p.level} · ${p.key.slice(4)} · ${v?Math.max(0,v.max-v.spent):0}/${v?.max??0}`);
        if (!p.available) row.append(say("核对职业等级或属性","Check level or score"));
        else if (editable && v) {
          const round=roundKey(a),log=usage(a,p.key),old=log.at(-1);
          if (v.spent<v.max && !(round && p.unit==="round" && log.some(r=>r.round===round)))
            control("spendPool",p.unit==="round"?say("消耗一轮","Spend round"):say("消耗 1","Spend 1"),()=>spendResource(a,p.key,false,expected,round));
          if (old && old.gm===game.user.id && old.item===i.id && old.round===round && old.after===v.spent)
            control("undoPool",say("撤回上次","Undo last"),()=>spendResource(a,p.key,true,expected,round));
        }
      }
      if (editable && d && e.key==="magus") control("classRank",say("手填等级","Manual level"),()=>configureBranch(a,i,false));
    }
    if (e.type==="skill") {
      const b=branches.find(x=>x.itemId===i.id);
      const r=d?.ranks.find(s=>s.id===b?.id);
      if (b && r && b.rank>r.rank) row.append(say("超出可用技能点，已限额","Capped at available ranks"));
      row.append(r?` · ${r.rank} → ${r.trained && !r.rank?"—":r.total}`:say("需正式角色","Build required"));
      if (editable) {
        control("skillRank",say("调整","Edit"),()=>configureBranch(a,i,false));
        if (family(e.key)) control("addBranch",say("新分支","New branch"),()=>configureBranch(a,i,true));
        if (r && (!r.trained || r.rank)) control("rollBranch",say("检定","Roll"),()=>rollSkill(a,r.id));
      }
    }
  }
  const header=card.querySelector("[data-dashboard-overview]");
  if (header) header.after(root);else card.prepend(root);
}
export function initContentPanel() {
  Hooks.on("renderCreatureSheet",({actor},html)=>{
    const root=html.querySelector<HTMLElement>(".reborn-card");
    if (root) section(actor,root);
  });
}
