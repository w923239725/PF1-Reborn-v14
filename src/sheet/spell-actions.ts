import { flow } from "../flow";
import { canCastInForm } from "../forms/catalog";
import { decision, readPolicy } from "../governance/policy";
import { requireDirector, writerEpoch } from "../lab/authority";
import { disabled, participants, pending } from "../lab/battle-state";
import { sendIntent } from "../lab/intents";
import { LabError } from "../lab/settlement";
import { activeTurn, canSpend } from "../lab/turn";
import { available, slotKey } from "../spells/books";
import { castMenu } from "../spells/cast";
import { byId, liveSpells } from "../spells/catalog";
import { configure } from "../spells/configure";
import { confirm, text } from "../spells/display";
import type { CastPlan } from "../spells/meta-contract";
import { metaAvailable } from "../spells/metamagic";
import type { Book, SpellDefinition } from "../spells/schema";
import { canExploreAction, explore, playMode } from "../ux/exploration";
import { encounterEpoch } from "../ux/requests";
import type { Cell, SheetContext } from "./contract";
import { addSpell, castPreview, editRuling, mountMeta, possibleMeta } from "./spell-picker";
import { prepare, removeRestricted } from "./spell-preparation";

export function spellActions(ctx:SheetContext) {
  const {actor:a,viewer,mode,say,editable,gm}=ctx;
  const turn=mode==="turn"?activeTurn():null;
  const allowed=editable && (gm || !viewer.isGM);
  const free=allowed && mode==="free" && !a.isToken;
  function usableTurn() {
    if (!turn || turn.actor!==a || !turn.token.object?.isVisible || pending(turn.combat)) return false;
    const current=participants(turn.combat).find(p=>p.id===turn.combat.combatant?.id && p.actor===a && p.token===turn.token);
    return !!current && !disabled(turn.combat,current);
  }
  const ready=allowed && (free?canExploreAction(a):usableTurn()) && canCastInForm(a,viewer);
  const image=()=>JSON.stringify([a._stats?.modifiedTime,a.system.spellSlots,a.system.battle,a.system.lastRest,
    encounterEpoch(),writerEpoch(),readPolicy()]);
  const expected=image();
  function verify(book?:Book,s?:SpellDefinition) {
    ctx.verify();
    if (!allowed || game.user!==viewer || a.visible===false || !a.isOwner || !a.testUserPermission(viewer,"OWNER") ||
        (a.isToken?a.token?.actor!==a:game.actors.get(a.id)!==a)) throw new LabError("Blocked");
    if (gm) requireDirector();
    if (mode!==playMode(a) || mode==="turn" && (!usableTurn() || activeTurn()?.stamp!==turn?.stamp ||
        game.combat?.combatant?.token!==turn?.token)) throw new LabError("StaleTurn");
    if (image()!==expected) throw new LabError("Conflict");
    const check=decision(undefined,undefined,viewer);
    if (book && check({contentId:`class-${book}`}).reason ||
        s && (check({contentId:s.id}).reason || byId.get(s.id)!==s || !liveSpells().includes(s))) throw new LabError("Blocked");
  }
  function add(book:Book,level:number,cl:number|null):Cell|undefined {
    if (!editable) return;
    return {text:say("＋ 添加法术","+ Add spell"),run:()=>{
      ctx.verify();
      if (!free || typeof foundry.applications?.api?.DialogV2?.input!=="function") return ctx.browse("spell",book,level);
      return addSpell(ctx,book,level,cl,verify).then(ctx.refresh);
    }};
  }
  function config(book?:Book,level?:number,cl:number|null=null):Cell|undefined {
    if (!free) return;
    if (!gm) {
      if (!book || level===undefined) return;
      return {...add(book,level,cl),text:say("准备申请","Request edits")};
    }
    return {text:say("⚙ 配置","⚙ Configure"),run:async()=>{
      const check=()=>verify(book);
      check();
      await configure(a,{book,level,verify:check});
      ctx.refresh();
    }};
  }
  function notes(book:Book):Cell|undefined {
    if (!free || !gm && (a.system.bond || a.system.masterLink)) return;
    const level=Array.from({length:10},(_,level)=>level).find(n=>a.system.spellSlots[slotKey(book,n)]);
    if (level===undefined) return;
    return {text:say("编辑手裁设置","Edit manual settings"),run:()=>editRuling(ctx,book,level,()=>verify(book))};
  }
  function known(book:Book,level:number,s:SpellDefinition,learned:boolean):Cell {
    return {text:learned?"☑":"☐",active:learned,detail:say("已知列表 · 须经 GM 核准","Known list · GM approval"),run:async()=>{
      const check=()=>verify(book,s);
      check();
      const implicit=!a.system.spellSlots[slotKey(book,level)].known;
      if ((learned || implicit) && !await confirm(text(s).name,learned?say("移出已知列表？","Forget this spell?"):
          say("启用明确的已知列表后，仅能施放列表内法术。","Start an explicit known list? Only listed spells will be castable."))) return;
      await prepare(ctx,book,level,s.id,{kind:learned?"forget":"learn"},check);
      ctx.refresh();
    }};
  }
  function meta(book:Book,s:SpellDefinition,plan?:CastPlan):Cell|undefined {
    const plans=plan?[]:possibleMeta(ctx,book,s);
    if (!plan && !plans.length) return;
    return {text:plan?"−":say("超魔","Meta"),detail:plan?say("取消一份超魔准备","Remove one metamagic preparation"):
      say("用高环通用位准备；专长手裁","Prepare in a higher ordinary slot; review feats"),run:async()=>{
        const check=()=>verify(book,s);
        if (plan) await prepare(ctx,book,plan.base,s.id,{kind:"meta",meta:plan.meta,delta:-1},check);
        else await mountMeta(ctx,book,s,plans,check);
        ctx.refresh();
      }};
  }
  function release(book:Book,level:number,s:SpellDefinition):Cell {
    return {text:say("专用 −1","Restricted −1"),run:async()=>{
      const check=()=>verify(book,s);
      check();
      if (!await confirm(text(s).name,say("清除此专用位准备？","Clear this restricted preparation?"))) return;
      await prepare(ctx,book,level,s.id,{kind:"release"},check);
      ctx.refresh();
    }};
  }
  function adjust(book:Book,level:number,s:SpellDefinition,delta:-1|1):Cell {
    return {text:delta===1?"+":"−",detail:gm?say("调整通用位准备","Adjust ordinary preparation"):
      say("提交 GM 核准","Request GM approval"),run:async()=>{
        await prepare(ctx,book,level,s.id,delta,()=>verify(book,s));
        ctx.refresh();
      }};
  }
  function cast(book:Book,level:number,s:SpellDefinition,cl:number,dc:number|undefined,focus:string,plan?:CastPlan) {
    const action=plan?.action??s.rule.action??"standard",meta=plan?.meta;
    const hasAction=()=>turn?action==="manual" || canSpend(turn,action):free && !plan;
    if (!ready || !hasAction()) return;
    return async()=>{
      verify(book,s);
      if (typeof foundry.applications?.api?.DialogV2?.input==="function" &&
          !await castPreview(ctx,book,s,level,cl,dc,focus,()=>verify(book,s),turn?.token,plan)) return;
      verify(book,s);
      const slots=a.system.spellSlots;
      if (!hasAction() || !turn && !canExploreAction(a) || !canCastInForm(a,viewer) ||
          !(meta?metaAvailable(slots,book,s,meta):available(slots[slotKey(book,level)],book,s))) throw new LabError("NoSlots");
      const choice={kind:"spell" as const,spell:s.id,book,level};
      if (!turn) await explore(a,choice);
      else if (gm) await castMenu(turn,flow(),s.id,false,{book,variant:meta});
      else await sendIntent(a,{...choice,meta});
      ctx.refresh();
    };
  }
  function clear(book:Book,level:number,id:string):Cell|undefined {
    if (!free || !gm) return;
    return {text:say("清除此项","Clear record"),run:async()=>{
      await removeRestricted(a,book,level,id,()=>verify());
      ctx.refresh();
    }};
  }
  return {free,add,config,notes,adjust,known,meta,release,cast,verify,clear};
}
export type SpellActions=ReturnType<typeof spellActions>;
