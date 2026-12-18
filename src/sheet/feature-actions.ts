import { z } from "zod";
import { guard, stamp, type Actor } from "../character/actor";
import { commit } from "../economy/ledger";
import { decision } from "../governance/policy";
import { detailSchema, itemDetails } from "../item/details";
import { itemEditor } from "../item/service";
import { displayUsesLeft } from "../lab/actions";
import { requireDirector, scope } from "../lab/authority";
import { charge, usesLeft } from "../lab/capacity";
import { LabError } from "../lab/settlement";
import { digest } from "../lab/stamp";
import { confirm } from "../spells/display";
import { canExploreAction, playMode } from "../ux/exploration";
import { encounterEpoch, registerRequest, sendRequest, type Review } from "../ux/requests";
import { say } from "../ux/settings";
import { effectAction } from "./buff-actions";
import { readable, type CombatState } from "./combat-state";
import type { Cell, Cells } from "./contract";
import { canCreate, checkOwner } from "./feature-creation";

type Item=foundry.documents.Item;
const id=z.string().regex(/^[a-zA-Z0-9]{16}$/);
const change=z.strictObject({actor:id,item:id,remaining:z.int().min(0).max(999),revision:z.string().length(64)});
const kind="featureUses";
const blocked=()=>new LabError("Blocked");
const revision=(a:Actor,i:Item)=>digest([a.uuid,stamp(a),i.uuid,i._stats?.modifiedTime,encounterEpoch(),
  a.getFlag(scope,`techniqueUses.${i.id}`)]);

export function useAmount(raw:string|undefined,current:number,limit:number) {
  const value=raw?.trim();
  if (!value || !/^[=+-]?\d+$/.test(value)) throw new LabError("InvalidNumber");
  const next=Number(value.replace(/^=/,""))+(/^[+-]/.test(value)?current:0);
  if (!Number.isSafeInteger(next) || next<0 || next>limit) throw new LabError("InvalidNumber");
  return next;
}

function checkAbility(a:Actor,i:Item,user:LabUser) {
  checkOwner(a,user);
  const check=decision(undefined,undefined,user),t=i.system.technique;
  if (playMode(a)!=="free" || i.type!=="feat" || !t?.uses || !readable(a,i,user,check) ||
      i.getFlag(scope,"locked") || i.system.reserved || check(i.system).reason ||
      t.spell && check({contentId:t.spell}).reason) throw blocked();
  return t.uses;
}

// Techniques share the combat counter and rest stamp, not details.charges.
// Retain the unchanged prefix when reconciling a GM-approved correction.
async function reconcile(raw:unknown,review?:Review,verifySheet?:()=>void) {
  requireDirector();
  const row=change.parse(raw),a=game.actors.get(row.actor),i=a?.items.get(row.item),user=review?.user??game.user;
  if (!a || !i) throw blocked();
  const expected=stamp(a),max=checkAbility(a,i,user);
  const verify=(cursor=0)=>{
    requireDirector();
    review?.verify();
    if (!i.isOwner || checkAbility(a,i,user)!==max || row.remaining>max) throw blocked();
    if (cursor) return;
    verifySheet?.();
    guard(a,expected);
    if (revision(a,i)!==row.revision) throw new LabError("Conflict");
  };
  verify();
  const summary=`${a.name} · ${i.name} · ${usesLeft(a,i)} → ${row.remaining} / ${max}`;
  if (review && !await confirm(say("调整能力次数","Adjust ability uses"),`${user.name} · ${summary}`)) return;
  await commit("routine",review?.message.id,()=>{
    verify();
    const {before}=charge(a,i),ids=before.ids.slice(0,max-row.remaining);
    while (ids.length<max-row.remaining) ids.push(foundry.utils.randomID());
    return {summary,validateStep:verify,steps:[{kind:"ability",actor:a.id,key:i.id,rest:before.rest,
      stamp:digest([i.name,i.system.technique,i.getFlag(scope,"techniqueUses")]),
      before:structuredClone(a.getFlag(scope,`techniqueUses.${i.id}`)??null),after:{rest:before.rest,ids}}]};
  });
}
registerRequest(kind,reconcile,false);

export function featureControls(state:CombatState,i:Item,off:boolean):Cells {
  const {ctx,ability,access,canAct}=state,{actor:a,say}=ctx;
  if (i.system.details!=null && !detailSchema.safeParse(i.system.details).success)
    return {uses:{text:"?",tone:"danger",detail:say("条目数据无效","Invalid item details")}};
  const t=i.system.technique,action=ability(i),d=itemDetails(i);
  if (t && !action) return {uses:{text:"?"}};
  const maximum=t?.uses??d.maximum??0;
  const left=t?displayUsesLeft(a,i):maximum?d.charges??maximum:Infinity;
  const allowed=!access(i.system).reason && (!t?.spell || !access({contentId:t.spell}).reason);
  const editable=canCreate(ctx) && allowed && (ctx.gm || a.type==="character");
  const usable=!off && allowed && canAct && !!left && (ctx.mode!=="free" || canExploreAction(a));
  const trigger=usable?(action?action.use.run:effectAction(state,{kind:"feature",key:i.id},true)):undefined;
  const hint=say("绝对值或 ± 增减；聚焦后滚轮步进。上限 0 为随意。","Enter an absolute value or ± change; use wheel while focused. Maximum 0 means at will.");
  function input(current:number,limit:number,save:(n:number)=>Promise<void>):Cell {
    const text=String(current);
    if (!editable) return {text};
    return {text,input:"number",min:0,detail:hint,run:async raw=>{
      state.verify();
      const n=useAmount(raw,current,limit);
      if (n!==current) await save(n);
      ctx.refresh();
    }};
  }
  const edit=async(next:typeof d)=>itemEditor(i,true).save({name:i.name,summary:i.system.summary??"",details:next});
  return {
    uses:left===null?{text:"?"}:left===Infinity?{text:"∞"}:input(left,maximum,async remaining=>{
      if (!t) return edit({...d,charges:remaining});
      checkAbility(a,i,ctx.viewer);
      const row=change.parse({actor:a.id,item:i.id,remaining,revision:revision(a,i)});
      if (ctx.gm) return reconcile(row,undefined,state.verify);
      await sendRequest(kind,row,`${a.name} · ${i.name} · ${left} → ${remaining} / ${maximum}`);
    }),
    maximum:input(maximum,t?999:1000000,async value=>{
      if (t) {
        const index=d.activeAction??0;
        if (!d.actions?.[index]) throw blocked();
        return edit({...d,actions:d.actions.map((v,k)=>k===index?{...v,technique:{...t,uses:value}}:v)});
      }
      return edit({...d,maximum:value,charges:Math.min(value,maximum?d.charges??maximum:value)});
    }),
    trigger:{text:"d20",disabled:!trigger,run:trigger,detail:action?.use.detail??(t?say("使用能力","Use ability"):
      say("消耗次数并发送说明卡；效果手裁","Spend a use and post a card; resolve effects manually"))}
  };
}
