import { type Actor, itemImage } from "../character/actor";
import { animal, animalStats } from "../character/companion";
import { canReadLoadout } from "../character/stature";
import { sealedLocaleItem } from "../content/actor-locale";
import { fight, modifiers } from "../depth/service";
import { decision, readPolicy } from "../governance/policy";
import { visibleSource } from "../governance/registry";
import { displayUsesLeft, useTechnique } from "../lab/actions";
import { requireDirector, scope, writerEpoch } from "../lab/authority";
import { disabled, pending } from "../lab/battle-state";
import { readyForPrivate } from "../lab/private-events";
import { activeStances, committedStances } from "../lab/relations";
import { LabError } from "../lab/settlement";
import { activeTurn, canSpend } from "../lab/turn";
import { providerRevision } from "../providers";
import type { Switch } from "../rules/loadout";
import { compatible, technique } from "../rules/technique";
import { canExploreAction, playMode } from "../ux/exploration";
import { encounterEpoch } from "../ux/requests";
import type { Cell, SheetContext } from "./contract";

type Item=foundry.documents.Item;
type Local={viewer:LabUser;epoch:number;free:boolean;stance:Switch[];markers:Set<string>;search:string;group:string;hideEmpty:boolean};
const local=new WeakMap<Actor,Local>();
function preferences({actor,viewer,mode}:SheetContext) {
  const epoch=encounterEpoch();
  const free=mode==="free";
  let data=local.get(actor);
  if (!data || data.viewer!==viewer || data.epoch!==epoch || data.free!==free) {
    data={viewer,epoch,free,stance:[],markers:new Set(),search:"",group:"",hideEmpty:false};
    local.set(actor,data);
  }
  return data;
}

export function readable(actor:Actor,item:Item,user:LabUser,check=decision(undefined,undefined,user)) {
  return item.parent===actor && actor.items.get(item.id)===item && item.visible &&
    item.testUserPermission(user,"OBSERVER") && !sealedLocaleItem(item) &&
    !Reflect.get(item.system,"private") && !Reflect.get(item.system,"secret") && visibleSource(item.system,check,user);
}

export function combatState(ctx:SheetContext) {
  const {actor:a,viewer,mode,editable,gm,hero,say}=ctx;
  const pref=preferences(ctx),battle=fight(a);
  const turn=mode==="turn" && battle && activeTurn();
  const ready=turn && turn.actor===a && turn.token===battle?.p.token && !pending(turn.combat) &&
    turn.token.object?.isVisible && !turn.token.hidden && !turn.combat.combatant?.hidden ? turn:undefined;
  const canAct=editable && (gm || !viewer.isGM) && (mode==="free" || !!ready && !!battle && !disabled(ready.combat,battle.p));
  const keys=battle?activeStances(battle.c,battle.p.id):mode==="free"?[...pref.stance]:[];
  const locked=battle?committedStances(battle.c,battle.p.id):[];
  const pet=animal(a.system);
  const bab=hero?.values.bab??(pet?animalStats(pet).values.bab:a.system.loadout?.bab??0);
  const validBab=Number.isInteger(bab) && bab>=0 && bab<=100;
  const mods=ctx.effects??modifiers(a);
  const access=decision(undefined,undefined,viewer);
  const visible=ctx.items.filter(i=>readable(a,i,viewer,access));
  // All actions from this projection share one before-image. Never trust an old
  // row after a re-preparation, a new turn, or a local preview change.
  function snapshot() {
    const s=a.system,c=game.combat;
    return JSON.stringify([a.uuid,a._stats?.modifiedTime,s._source??s,s.loadout,s.attack,s.battle,s.damage,s.initiative,
      Array.from(a.items,i=>[itemImage(i),i._stats?.modifiedTime,i.visible,i.system.enabled,i.system.identified,
        i.getFlag?.(scope,"techniqueUses"),i.getFlag?.(scope,"attackAmmo")]),a.getFlag(scope,"techniqueUses"),game.settings.get(scope,"house"),
      encounterEpoch(),writerEpoch(),providerRevision(),readPolicy(),c?.id,c?.turn,c?.round,c?.combatant?.id,c?.getFlag(scope,"events"),
      pref.stance,[...pref.markers],Array.from((a as Actor & {statuses?:Set<string>}).statuses??[])]);
  }
  const expected=snapshot(),combat=game.combat;
  function verify() {
    ctx.verify();
    if (gm) requireDirector();
    if (!editable || game.user!==viewer || !a.isOwner || !a.testUserPermission(viewer,"OWNER") || !canReadLoadout(a) ||
        a.visible===false || (a.isToken?a.token?.actor!==a:game.actors.get(a.id)!==a)) throw new LabError("Blocked");
    if (combat!==game.combat || mode!==playMode(a) || mode==="turn" && (!ready || activeTurn()?.stamp!==ready.stamp ||
        ready.token!==combat?.combatant?.token || ready.token.hidden || combat?.combatant?.hidden ||
        !ready.token.object?.isVisible || !readyForPrivate(ready.combat) ||
        pending(ready.combat))) throw new LabError("StaleTurn");
    if (expected!==snapshot() || preferences(ctx)!==pref) throw new LabError("Conflict");
  }
  function action(run:()=>unknown) {
    return async()=>{verify();await run();ctx.refresh();};
  }
  function ability(item:Item) {
    if (!item.system.technique) return;
    const t=technique.safeParse(item.system.technique).data;
    if (!t || !compatible(item,t.template)) return;
    const left=displayUsesLeft(a,item);
    const allowed=(check:typeof access)=>check(item.system).availability==="allowed" &&
      (!t.spell || check({contentId:t.spell}).availability==="allowed");
    const usable=canAct && item.system.enabled!==false && !!left && allowed(access) &&
      (ready?canSpend(ready,t.action):canExploreAction(a));
    const use:Cell={text:say("使用","Use"),disabled:!usable,detail:t.manual??(mode==="free"?
      say("探索消耗次数，效果手裁","Exploration spends uses; resolve effects manually"):undefined),
      run:usable?action(()=>{
        if (!readable(a,item,viewer) || !allowed(decision(undefined,undefined,viewer)) || item.system.enabled===false ||
            displayUsesLeft(a,item)!==left || (ready?!canSpend(ready,t.action):!canExploreAction(a))) throw new LabError("Blocked");
        return useTechnique(a,item.id);
      }):undefined};
    return {t,use,uses:{text:left===null?"?":left===Infinity?"∞":`${left} / ${t.uses}`}};
  }
  return {ctx,pref,battle,ready,canAct,keys,locked,bab,validBab,mods,visible,verify,action,ability,access};
}
export type CombatState=ReturnType<typeof combatState>;
