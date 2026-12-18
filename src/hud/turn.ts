import { designated, type Actor } from "../character/actor";
import { buffActive } from "../item/buff";
import { itemView, readableItem } from "../content/view";
import { checkGM, report, scope, writer } from "../lab/authority";
import { canReact, disabled, effects, history, member, opportunities, participants, pending, statuses, undoCandidate } from "../lab/battle-state";
import { interrupt } from "../lab/clock";
import { requestSequence, sendIntent } from "../lab/intents";
import { declare } from "../lab/combat";
import { initiative, resumeReady, undoLast } from "../lab/options";
import { readyForPrivate } from "../lab/private-events";
import { activeStances, grapple } from "../lab/relations";
import { LabError } from "../lab/settlement";
import { activeTurn, canSpend, record, turnText, turnWrite, type ActiveTurn } from "../lab/turn";
import { budget } from "../rules/turn";
import { byId } from "../spells/catalog";
import { confirm, text } from "../spells/display";
import { liveGrants } from "../spells/effects";
import { searchable } from "../library";
import { eligible } from "../qol/reactions";
import { timerLabel, visibleTimers } from "../time/effects";
import { playMode } from "../ux/exploration";
import { say } from "../ux/settings";
import type { RangePreview } from "./gestures";

export const label=(key:string)=>game.i18n.localize(`Reborn.Dock.${key}`);
export const battle=(key:string)=>game.i18n.localize(`Reborn.Battle.${key}`);
export const undisclosedGear=(item:foundry.documents.Item)=>item.type==="gear" && item.system.identified===false;
export const hudItem=(item:foundry.documents.Item)=>!undisclosedGear(item) && readableItem(item);
export interface Tile {
  key:string; name:string; icon:string; hint:string|(()=>string); count?:string; pressed?:boolean; reference?:string;
  range?:()=>RangePreview|undefined;
  run?:()=>Promise<unknown>;
}
export interface Focus {
  actor:Actor; token:LabToken; user:LabUser; gm:boolean; turn:ActiveTurn|null;
  mode:ReturnType<typeof playMode>;
  shortcut?: boolean;
}

function visibleActor(scene: LabScene, token: LabToken, user: LabUser) {
  const actor = token.actor;
  if (!actor || actor.type === "loot" || actor.type === "hazard" || token.parent !== scene || scene.tokens.get(token.id) !== token ||
      token.hidden || !token.object?.isVisible || !actor.isOwner || !actor.testUserPermission(user, "OWNER") || !searchable(actor)) return;
  const base = game.actors.get(token.actorId);
  if (base && (base === actor || searchable(base))) return actor;
}

// A selection never substitutes for the active combatant.
export function focus(shortcut = false):Focus|null {
  if (!game.ready || !shortcut && !game.settings.get(scope,"nativeHUD")) return null;
  const scene=game.scenes.active,user=game.user,gm=designated(),c=game.combat;
  if (!scene || (user.isGM && !gm) || (c?.started && (!c.getFlag(scope,"turnTracker") ||
      !readyForPrivate(c) || pending(c)))) return null;
  const turn=activeTurn();
  // An owner can play on a visible active canvas without directory access to its Scene.
  for (const token of turn?[turn.token]:scene.tokens) {
    if (!turn && !token.object?.controlled) continue;
    const actor = visibleActor(scene, token, user);
    if (!actor || turn && (turn.combat.combatant?.actor!==actor || turn.combat.combatant.hidden)) continue;
    const mode=playMode(actor);
    if ((mode==="turn")!==!!turn) continue;
    return {actor,token,user,turn,mode,gm, ...(shortcut && {shortcut})};
  }
  return null;
}

export function recheck(view:Focus) {
  const live=focus(view.shortcut);
  if (!live || live.actor!==view.actor || live.token!==view.token || live.user!==view.user ||
      live.gm!==view.gm || live.mode!==view.mode || live.turn?.combat!==view.turn?.combat || live.turn?.stamp!==view.turn?.stamp)
    throw new LabError("StaleTurn");
  return live;
}

export function badges({actor,token,gm}:Pick<Focus,"actor"|"token"|"gm">) {
  const rows:{name:string;detail:string}[]=[];
  const add=(name:string,source:string,duration=label("constant"))=>{
    rows.push({name,detail:`${label("source")}: ${source}\n${label("timer")}: ${duration}`});
  };
  const rounds=(n:number)=>`${Math.max(0,n)} ${label(n===1?"oneRound":"turns")}`;
  const spellName=(id:string)=>{
    const s=byId.get(id);
    return s?text(s).name:label("private");
  };
  for (const item of actor.items) {
    if (buffActive(item) && hudItem(item))
      add(itemView(item).name,label("rule"));
  }
  for (const timer of visibleTimers(actor)) {
    add(timer.kind==="condition"?battle(timer.key):spellName(timer.key),label("timed"),timerLabel(timer,label("seconds")));
  }
  const c=game.combat,id=c?.turns.find(p=>p.token===token && !p.hidden)?.id;
  if (c?.active && c.started && id) {
    const clock=effects(c,id),log=history(c);
    const grants=liveGrants(c,id).map(g=>{
      const e=log.find(v=>`${v.id}:${id}`===g.key);
      const end=e?.magic?.end??e?.expiry;
      const until=g.rounds!=null && e?Math.min(e.clock.round+g.rounds,end?.round??Infinity):end?.round;
      return {g,e,until};
    });
    for (const k of statuses(c,id)) {
      // A condition remains active until its last source expires.
      const ends=clock.flatMap(e=>e.effect?.kind===k?[e.effect.end.round]:[]);
      for (const {g,until} of grants) if (g.condition===k) ends.push(until??Infinity);
      const end=Math.max(...ends);
      if (!rows.some(r=>r.name===battle(k))) add(battle(k),label("condition"),
        Number.isFinite(end)?rounds(end-c.round):ends.length?label("manual"):undefined);
    }
    if (grapple(c,id)) add(turnText("grapple"),label("condition"));
    for (const key of activeStances(c,id)) add(turnText(key),label("powers"),rounds(1));
    for (const {g,e,until} of grants) {
      const caster=c.turns.find(p=>p.id===g.caster);
      const known=gm || (!e?.private && caster?.actor && !caster.hidden && !caster.token?.hidden &&
        caster.token?.object?.isVisible && searchable(caster.actor));
      const source=known?caster?.token?.name:undefined;
      add(known && g.spell?spellName(g.spell):label("private"),source??label("spells"),
        until==null?label("manual"):rounds(until-c.round));
    }
  }
  return rows;
}

export function reactions(view:Focus) {
  const c=game.combat;
  if (view.mode!=="waiting" || !c?.active || !c.started || !c.combatant || pending(c) || !readyForPrivate(c)) return [];
  const roster=participants(c);
  const source=roster.find(p=>p.id===c.combatant?.id);
  const reactor=roster.find(p=>p.actor===view.actor && p.token===view.token);
  if (!source || !reactor) return [];
  return ["aoo","immediate"].filter(k=>eligible(c,source,reactor,k==="aoo")).map(battle);
}

export function economy(view:Focus):Tile[] {
  const turn=view.turn;
  if (!turn) return [];
  const c=turn.combat,p=member(c,c.combatant!.id),b=p.actor.system.battle;
  const stopped=disabled(c,p),allowance=b.reflexes?b.opportunities:Math.min(1,b.opportunities);
  const left=Math.max(0,allowance-opportunities(c,p).length);
  const move=budget(turn.state.entries).moveSlot;
  const entries:Tile[]=(["standard","move","swift","step"] as const).map(key=>{
    const on=!stopped && canSpend(turn,key) && (key!=="move" || move);
    return {key,name:label(key),icon:key,count:on?"1":"0",pressed:on,
      hint:on?`${turnText(view.gm?"Record":"Ask")} · ${turnText(key)}`:label("spent"),
      run:on?()=>declare(turn,key):undefined};
  });
  entries.push({key:"aoo",name:label("aoo"),icon:"aoo",count:String(left),pressed:canReact(c,p),
    hint:`${battle("opportunities")} · ${left}/${allowance}`});
  return entries;
}

export function controls(view:Focus):Tile[] {
  const {turn,gm}=view;
  if (!turn) return [];
  const c=turn.combat,p=member(c,c.combatant!.id),window=interrupt(c,p.id);
  const rows:Tile[]=[];
  if (!gm) {
    if (window) return [];
    return [
      {key:"end",name:label("end"),icon:"next",hint:label("endConfirm"),run:()=>sendIntent(turn.actor,{kind:"end"})},
      {key:"delay",name:label("delay"),icon:"delay",hint:turnText("delay"),run:()=>requestSequence(turn,"delay")},
      {key:"ready",name:label("ready"),icon:"ready",hint:turnText("readyHint"),run:()=>requestSequence(turn,"ready")}
    ];
  }
  if (window) rows.push({key:"resume",name:turnText("Resume"),icon:"next",hint:turnText("resumeHint"),run:()=>resumeReady(turn)});
  else {
    rows.push({key:"end",name:label("end"),icon:"next",hint:label("endConfirm"),run:async()=>{
      if (!await confirm(label("end"),label("endConfirm"))) return;
      await turnWrite(async()=>{
        checkGM();recheck(view);
        if (interrupt(c,p.id)) throw new LabError("Blocked");
        await c.nextTurn();
      });
    }});
    const able=!disabled(c,p);
    const delay=able && !turn.state.entries.length && !activeStances(c,p.id).length &&
      !history(c).some(e=>e.kind==="delay" && e.source===p.id && e.clock.round===c.round) &&
      c.turns.slice(c.turn+1).some(x=>!x.defeated && !x.hidden && !x.token?.hidden);
    rows.push({key:"delay",name:label("delay"),icon:"delay",hint:turnText("delay"),
      run:delay?()=>initiative(turn,"delay"):undefined},
    {key:"ready",name:label("ready"),icon:"ready",hint:turnText("readyHint"),
      run:able && canSpend(turn,"standard")?()=>initiative(turn,"ready"):undefined});
  }
  const last=undoCandidate(c);
  const manual=turn.state.entries.length && !turn.state.entries.at(-1)?.committed;
  if (manual || last?.phase==="done" && last.gm===game.user.id) rows.push({
    key:"undo",name:label("undo"),icon:"undo",hint:turnText(manual?"Undo":"UndoEvent"),reference:manual?turn.stamp:last?.id,
    run:manual?()=>turnWrite(()=>record(recheck(view).turn!,"undo")):()=>undoLast(c)});
  return rows;
}

export async function dispatch(view:Focus,tile:Tile,list:(live:Focus)=>Tile[]) {
  const live=recheck(view);
  if (live.mode==="waiting" || !tile.run) throw new LabError("Blocked");
  if (live.turn) writer();
  const now=list(live).find(t=>t.key===tile.key);
  if (!now?.run || now.name!==tile.name || now.pressed!==tile.pressed || now.count!==tile.count ||
      now.reference!==tile.reference) throw new LabError("StaleTurn");
  if (live.turn && disabled(live.turn.combat,member(live.turn.combat,live.turn.combat.combatant!.id)) &&
      !["undo","end","resume"].includes(tile.key)) throw new LabError("Blocked");
  return now.run();
}

export function openCurrentCard(): boolean {
  const scene = game.scenes.active;
  if (!game.ready || !scene) return false;
  const combat = game.combat, current = combat?.active && combat.started ? combat.combatant : undefined;
  const token = current?.token && !current.hidden ? current.token : undefined;
  const actor = (token && visibleActor(scene, token, game.user)) ??
    [...scene.tokens].filter(candidate => candidate.object?.controlled)
      .map(candidate => visibleActor(scene, candidate, game.user)).find(Boolean);
  if (!actor) return false;
  void actor.sheet.render({force:true}).catch(report);
  return true;
}

let ending = false;
export function endCurrentTurn(): boolean {
  if (ending) return true;
  const view = focus(true);
  if (!view?.turn) return false;
  const tile = controls(view).find(row => row.key === "end" && row.run);
  if (!tile) return false;
  ending = true;
  void dispatch(view,tile,controls).catch(report).finally(() => { ending = false; });
  return true;
}

export type TrackerGuide = { key: string; claim: boolean; run: () => Promise<void> };

export function trackerGuideButton(parent: HTMLElement, guide: TrackerGuide) {
  const button = parent.ownerDocument.createElement("button");
  button.type = "button";
  button.dataset.rebornTurn = guide.claim ? "Setup" : "Enable";
  button.textContent = guide.claim
    ? say("指定自己并开启追踪", "Assign myself & enable tracking")
    : say("开启回合追踪", "Enable turn tracking");
  button.addEventListener("click", async () => {
    if (button.disabled) return;
    button.disabled = true;
    try { await guide.run(); }
    catch (error) { report(error); }
    finally { button.disabled = false; }
  });
  parent.append(button);
}

export function renderTrackerGuideHud(guide?: TrackerGuide) {
  const selector = ".reborn-tracker-guide-hud";
  let panel = document.querySelector<HTMLElement>(selector);
  if (!guide) { panel?.remove(); return; }
  const host = panel ?? document.createElement("aside");
  host.className = "reborn-tracker-guide-hud";
  host.setAttribute("aria-label", say("战斗追踪", "Combat tracking"));
  if (!panel) document.body.append(host);
  panel = host;
  const hotbar = document.getElementById("hotbar")?.getBoundingClientRect();
  panel.style.bottom = `${hotbar?.height && hotbar.top > innerHeight / 2 ? Math.max(8, innerHeight - hotbar.top + 8) : 12}px`;
  const previous = panel.querySelector("button");
  if (previous && panel.dataset.encounter === guide.key) return;
  panel.dataset.encounter = guide.key;
  panel.replaceChildren();
  trackerGuideButton(panel, guide);
}
