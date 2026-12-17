import { chargeStop } from "../rules/encounter";
import { validProfile } from "../rules/attack";
import { selected } from "../rules/loadout";
import { stature } from "../character/stature";
import { guards } from "../defense/guards";
import { sight } from "../defense/state";
import { confirm } from "../spells/display";
import { bonuses } from "../spells/effects";
import { speed } from "../spells/engine";
import { damageProfile } from "../spells/profile";
import { requireDirector } from "./authority";
import { signature, start } from "./battle";
import { canReact, combatLabel, disabled, events, member, opportunities, participants, pending, statuses, type Participant } from "./battle-state";
import { declareCard, mode, say, verifyDeclaration, type Declaration } from "./cards";
import { cycle } from "./clock";
import { travel, validateTravel } from "./movement";
import { publicParticipant } from "./private-events";
import { grapple, unseen, veil } from "./relations";
import { LabError } from "./settlement";
import { evidence, footprint, meleeReach, threat, withinReach } from "./space";
import { activeTurn, requireTurn, type ActiveTurn } from "./turn";
import { volley } from "./volley";

type Kind="rush"|"aoo";
const text=(k:string)=>game.i18n.localize(`Reborn.Battle.${k}`);
const place=(p:Participant)=>{
  const t=p.token;
  return JSON.stringify([t.x,t.y,t.level,t.elevation,t.width,t.height,t.disposition,t.hidden,t.object?.isVisible,t.movement?.id]);
};

function weapon(p:Participant) {
  const scheme=selected(p.actor);
  if (scheme?.style==="bow" || !scheme && p.actor.system.magic?.bow || stature(p.actor).conflict) throw new LabError("Manual");
  return {id:scheme?.id??"",reach:meleeReach(p.token,scheme,p.actor)};
}
function totalConcealment(turn:ActiveTurn,source:Participant,target:Participant) {
  return unseen(turn.combat,target.id,source.id) ||
    guards(target.actor).conceal===50 && !sight(turn.combat,source).trueSight;
}
function pace(turn:ActiveTurn,source:Participant) {
  const base=source.actor.system.speed;
  return base==null?null:speed(base,bonuses(turn.combat,source));
}

export function planCharge(turn:ActiveTurn,source:Participant,target:Participant) {
  const a=source.token,b=target.token;
  const {reach}=weapon(source);
  const from=footprint(a),to=footprint(b),size=a.parent.grid.size;
  if (!from || !to || !reach?.reach || a.disposition*b.disposition!==-1 ||
      evidence(a,b).kind!=="clear" || totalConcealment(turn,source,target)) throw new LabError("Manual");
  const speed=pace(turn,source);
  const stop=chargeStop(from,to,size,speed,reach);
  if (!stop) throw new LabError("Terrain");
  const route={...stop,x:a.x,y:a.y};
  const end={x:route.x+route.dx*route.cells*size,y:route.y+route.dy*route.cells*size};
  if (evidence(a,b,end).kind!=="clear") throw new LabError("Manual");
  validateTravel(turn,"charge",route);
  return {route,end,reach,speed};
}

function aooAllowed(turn:ActiveTurn,source:Participant,target:Participant) {
  const c=turn.combat;
  if (!canReact(c,source) || source.token.disposition*target.token.disposition!==-1 ||
      !threat(source.token,target.token,source.actor) || totalConcealment(turn,source,target)) throw new LabError("NoReaction");
}

function opening(turn:ActiveTurn,source:Participant,target:Participant) {
  const {combat:c}=turn;
  const known=events(c).reverse().find(e=>e.source===target.id && e.clock.round===c.round &&
    e.clock.turn===c.turn && (e.kind==="cast" && !e.defensive || e.ranged));
  return [turn.key,source.id,target.id,known?.id??"manual"];
}

export async function specialAttack(turn:ActiveTurn,source:Participant,target:Participant,kind:Kind,requireApproval:boolean) {
  if (!mode() || turn.intent || turn.untrackedSave || target.defeated || !target.token.object?.isVisible) throw new LabError("Manual");
  requireDirector();
  const c=turn.combat;
  const activeWeapon=weapon(source),targetPlace=place(target);
  if (!Number.isSafeInteger(source.actor.system.attack.base) || !Number.isSafeInteger(target.actor.system.ac) ||
      !validProfile(damageProfile(source.actor,bonuses(c,source),false))) throw new LabError("Manual");
  const plan=kind==="rush"?planCharge(turn,source,target):undefined;
  if (kind==="aoo") aooAllowed(turn,source,target);
  const initial=signature(turn),visibility=game.settings.get("core","messageMode"),policy=mode();
  const reveal=veil(c,source.id)==="invisible";
  if (kind==="rush" && !await confirm(text(kind),
      `${combatLabel(c,source)} → ${combatLabel(c,target)} · ${text("rushHint")}\n`+
      say("请核对回合开始时的视线与借机。移动一经记账，不随攻击撤回。","Confirm start-of-turn sight and any reactions. Spent movement is not undone with the strike."))) return;
  if (reveal && !await confirm(text("ruling"),text("breakAttack"))) return;
  const stable=()=>{
    const from=member(c,source.id),to=member(c,target.id);
    if (from.token!==source.token || from.actor!==source.actor || to.token!==target.token || to.actor!==target.actor ||
        place(to)!==targetPlace || to.defeated || disabled(c,from) || reveal!==(veil(c,from.id)==="invisible") ||
        JSON.stringify(weapon(from))!==JSON.stringify(activeWeapon) ||
        policy!==mode() || visibility!==game.settings.get("core","messageMode")) throw new LabError("StaleTurn");
  };
  const verifyStart=()=>{
    requireDirector();
    const live=requireTurn(turn.stamp);
    if (pending(c) || signature(live)!==initial) throw new LabError("StaleTurn");
    stable();
    if (kind==="aoo") aooAllowed(live,source,target);
  };
  verifyStart();
  const key=kind==="rush"?[kind,turn.key,source.id]:[kind,...opening(turn,source,target)];
  const title=`${combatLabel(c,source)} · ${text(kind)}`;
  let draft:Declaration|undefined;
  const reserve=async()=>{
    verifyStart();
    draft=await declareCard(turn,key,title);
    verifyStart();
  };
  if (plan) {
    const finished=await travel(turn,"charge",plan.route,()=>{
      if (draft) verifyDeclaration(turn,draft);
      stable();
      const state=statuses(c,source.id);
      if (state.has("prone") || state.has("blind") || grapple(c,source.id) ||
          pace(turn,source)!==plan.speed) throw new LabError("StaleTurn");
    },async threats=>{
      const names=participants(c).filter(p=>threats.includes(p.token)).map(p=>combatLabel(c,p));
      return await confirm(text("aoo"),`${names.join(" / ")} · `+say(
        "确认无须在此处理借机才继续；取消会停在当前格，交由 GM 手裁。",
        "Continue only if no reaction needs resolving here. Cancel to stop on this square for manual adjudication."))===true;
    },reserve);
    if (!finished) return;
    const live=activeChargeTurn(turn);
    if (!live) throw new LabError("StaleTurn");
    turn=live;
  } else await reserve();
  if (!draft) throw new LabError("Conflict");
  const declared=turn;
  const landing=place(source);
  const event=start(declared,source,[target],kind);
  // The card and receipt stay restricted. Do not project owner notices for a concealed declaration.
  if ([source,target].some(p=>!publicParticipant(p) || veil(c,p.id))) event.private=true;
  if (reveal) event.reveal=true;
  if (kind==="aoo") {
    event.cycle=cycle(c,source.id);
    event.opportunity=draft.record.declaration;
  }
  const verify=(live:ActiveTurn)=>{
    if (live.combat!==c || live.stamp!==declared.stamp || place(source)!==landing) throw new LabError("StaleTurn");
    stable();
    if (kind==="aoo") {
      aooAllowed(live,source,target);
      if (cycle(c,source.id)!==event.cycle || opportunities(c,source).some(e=>e.opportunity===event.opportunity))
        throw new LabError("NoReaction");
    } else if (!plan || source.token.x!==plan.end.x || source.token.y!==plan.end.y || live.token!==source.token ||
        !live.state.entries.at(-1)?.committed || live.state.entries.at(-1)?.kind!=="charge" ||
        !withinReach(source.token,target.token,plan.reach) || evidence(source.token,target.token).kind!=="clear")
      throw new LabError("StaleTurn");
  };
  return volley(declared,source,[target],activeWeapon.id,false,requireApproval,reveal,{event,draft,verify});
}

function activeChargeTurn(turn:ActiveTurn) {
  const live=activeTurn();
  if (live?.combat===turn.combat && live.identity===turn.identity && live.state.revision>turn.state.revision) return live;
}
