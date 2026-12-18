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
import type { CastPlan } from "../spells/meta-contract";
import { metaAvailable } from "../spells/metamagic";
import type { Book, SpellDefinition } from "../spells/schema";
import { canExploreAction, explore, playMode } from "../ux/exploration";
import { encounterEpoch } from "../ux/requests";
import type { Cell, SheetContext } from "./contract";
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
  function config(book?:Book,level?:number):Cell|undefined {
    if (!free || !gm) return;
    return {text:say("配置","Configure"),run:async()=>{
      const check=()=>verify(book);
      check();
      await configure(a,{book,level,verify:check});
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
  function cast(book:Book,level:number,s:SpellDefinition,plan?:CastPlan) {
    const action=plan?.action??s.rule.action??"standard",meta=plan?.meta;
    const hasAction=()=>turn?action==="manual" || canSpend(turn,action):free && !plan;
    if (!ready || !hasAction()) return;
    return async()=>{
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
  return {free,config,adjust,cast,verify,clear};
}
export type SpellActions=ReturnType<typeof spellActions>;
