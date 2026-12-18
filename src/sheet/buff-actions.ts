import { z } from "zod";
import { activeRules, guard, stamp, type Actor } from "../character/actor";
import { healthState } from "../depth/health";
import { image } from "../depth/receipt";
import { fight } from "../depth/service";
import { commit, commitInTurn } from "../economy/ledger";
import { decision } from "../governance/policy";
import { requireDirector, scope } from "../lab/authority";
import { runCommand } from "../lab/battle";
import { toggleCondition } from "../lab/actions";
import { pending, statuses } from "../lab/battle-state";
import { publicParticipant } from "../lab/private-events";
import { LabError } from "../lab/settlement";
import { digest } from "../lab/stamp";
import { activeTurn, turnWrite } from "../lab/turn";
import { disclosed } from "../library";
import { conditions, type Condition } from "../rules/encounter";
import { confirm } from "../spells/display";
import { liveGrants, passiveConditions } from "../spells/effects";
import { timers } from "../time/effects";
import { playMode } from "../ux/exploration";
import { encounterEpoch, registerRequest, sendRequest, type Review } from "../ux/requests";
import { say } from "../ux/settings";
import { readable, type CombatState } from "./combat-state";

const id=z.string().regex(/^[A-Za-z0-9]{16}$/);
const edit=z.discriminatedUnion("kind",[
  z.strictObject({kind:z.literal("condition"),key:z.enum(conditions)}),
  z.strictObject({kind:z.literal("buff"),key:id})
]);
const request=z.strictObject({actor:id,edit,enabled:z.boolean(),revision:z.string().length(64)});
type Request=z.infer<typeof request>;
const kind="sheetEffect";
const title=()=>say("切换增益或状态","Toggle buff or condition");
const conflict=()=>new LabError("Conflict");

export function conditionPolicy(a:Actor) {
  const rules=new Map(activeRules(a).map(r=>[r.target,r.kind]));
  const battle=fight(a);
  const fear=battle && liveGrants(battle.c,battle.p.id).some(g=>g.bonuses.some(b=>b.stat==="fearImmunity"));
  return (key:Condition)=>({
    immune:rules.get(key)==="suppress" || key==="shaken" && !!fear,
    fixed:rules.get(key)==="grant" ||
      key==="unconscious" && ["unconscious","stable","dead","dying"].includes(healthState(a))
  });
}
function revision(a:Actor,choice:Request["edit"]) {
  const turn=playMode(a)==="turn"?activeTurn():null;
  const item=choice.kind==="buff"?a.items.get(choice.key):undefined;
  return digest([a.uuid,a._stats?.modifiedTime,encounterEpoch(),playMode(a),turn?.stamp,
    turn?.combat.getFlag(scope,"events"),game.time.worldTime,a.system.timed?.entries,
    item && [item.uuid,item.name,item._stats?.modifiedTime,item.system._source??item.system]]);
}
function read(row:Request,user:LabUser) {
  const a=game.actors.get(row.actor);
  if (!a || a.isToken || a.visible===false || !["character","npc"].includes(a.type) ||
      a.system.venue && a.system.venue!=="none" || !a.testUserPermission(user,"OWNER") ||
      !user.isGM && (!disclosed(a,user) || a.system.masterLink || a.system.bond) ||
      revision(a,row.edit)!==row.revision) throw conflict();
  const mode=playMode(a),battle=fight(a),turn=mode==="turn"?activeTurn():null;
  if (mode==="waiting" || mode==="turn" && (!battle || !turn || turn.actor!==a || turn.token!==battle.p.token ||
      !publicParticipant(battle.p) || !turn.token.object?.isVisible || pending(turn.combat))) throw new LabError("StaleTurn");
  const {key}=row.edit;
  const item=row.edit.kind==="buff"?a.items.get(key):undefined;
  let name:string;
  if (row.edit.kind==="buff") {
    if (!item || item.type!=="buff" || !readable(a,item,user) || item.system.enabled!==!row.enabled ||
        row.enabled && decision(undefined,undefined,user)(item.system).availability!=="allowed") throw conflict();
    name=item.name;
  } else {
    const condition=row.edit.key;
    const active=battle?statuses(battle.c,battle.p.id):passiveConditions(a);
    const sources=timers(a).filter(t=>t.kind==="condition" && t.key===condition);
    const {immune,fixed}=conditionPolicy(a)(condition);
    if (active.has(condition)===row.enabled || immune || fixed ||
        sources.length!==(battle || row.enabled?0:1)) throw conflict();
    name=game.i18n.localize(`Reborn.Battle.${condition}`)+(row.enabled?(turn?say(" · 1 轮"," · 1 round"):say(" · 6 秒"," · 6 seconds")):"");
  }
  return {a,item,turn,summary:`${a.name} · ${name} · ${row.enabled?say("启用","Enable"):say("解除","Clear")}`};
}
async function settle(data:unknown,review?:Review,verifySheet?:()=>void) {
  requireDirector();
  const row=request.parse(data),user=review?.user??game.user;
  const {a,item,turn,summary}=read(row,user),expected=stamp(a);
  if (review && !await confirm(title(),`${user.name} · ${summary}`)) return;
  const verify=()=>{
    requireDirector();
    verifySheet?.();
    review?.verify();
    guard(a,expected);
    const live=read(row,user);
    if (live.a!==a || live.item!==item || live.summary!==summary || live.turn?.token!==turn?.token ||
        live.turn?.combat!==turn?.combat || item && !item.isOwner) throw conflict();
  };
  const choice=row.edit;
  if (choice.kind==="condition" && !turn) {
    await commit("routine",review?.message.id,()=>{
      verify();
      const before=image(a,false,false,true),after=structuredClone(before);
      if (row.enabled) {
        if (after.timers!.length>=100) throw new LabError("Blocked");
        after.timers!.push({id:foundry.utils.randomID(),kind:"condition",key:choice.key,level:1,end:Math.floor(game.time.worldTime)+6});
      } else after.timers=after.timers!.filter(t=>t.kind!=="condition" || t.key!==choice.key);
      const epoch=encounterEpoch();
      return {summary,steps:[{kind:"care",actor:a.id,before,after}],validateStep:(cursor=0)=>{
        if (!cursor) return verify();
        requireDirector();
        review?.verify();
        if (game.actors.get(a.id)!==a || playMode(a)!=="free" || epoch!==encounterEpoch() ||
            !a.testUserPermission(user,"OWNER") || !user.isGM && !disclosed(a,user)) throw conflict();
      }};
    });
    return;
  }
  await turnWrite(async()=>{
    verify();
    // Reserve a reviewed message exactly once before handing control to the
    // native item writer or battle ledger, even if the acknowledgement is lost.
    if (review) {
      if (turn) {
        const key=`intentReceipts.${review.message.id}`;
        if (!id.safeParse(review.message.id).success || turn.combat.getFlag(scope,key)!=null) throw new LabError("Duplicate");
        if (!await turn.combat.update({[`flags.${scope}.${key}`]:true}) || turn.combat.getFlag(scope,key)!==true)
          throw new LabError("Uncertain");
      } else await commitInTurn("routine",review.message.id,()=>({summary,steps:[],validateStep:verify}));
      verify();
    }
    if (choice.kind==="condition" && turn?.combat.combatant) {
      const subject=turn.combat.combatant.id;
      return runCommand(turn,row.enabled?"status":"clear",subject,[subject],choice.key,1);
    }
    if (!item) throw conflict();
    const saved=await item.update({"system.enabled":row.enabled});
    if (saved?.id!==item.id || a.items.get(item.id)!==item || item.parent!==a || item.system.enabled!==row.enabled)
      throw new LabError("Uncertain");
  });
}
registerRequest(kind,settle,false);
export function effectAction(state:CombatState,choice:Request["edit"],enabled:boolean) {
  const {ctx:{actor,mode,editable,viewer,gm},ready}=state;
  if (actor.isToken && gm && editable && mode==="turn" && ready && choice.kind==="condition")
    return state.action(()=>toggleCondition(actor,choice.key));
  if (!editable || actor.isToken || mode==="waiting" || mode==="turn" && !ready ||
      !gm && (viewer.isGM || actor.system.masterLink || actor.system.bond)) return;
  return state.action(()=>{
    const row=request.parse({actor:actor.id,edit:choice,enabled,revision:revision(actor,choice)});
    const preview=read(row,viewer);
    if (preview.a!==actor || choice.kind==="buff" && !state.visible.includes(preview.item!)) throw conflict();
    return gm?settle(row,undefined,state.verify):sendRequest(kind,row,preview.summary);
  });
}
