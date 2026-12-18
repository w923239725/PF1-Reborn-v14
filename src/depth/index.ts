import { designated, type Actor } from "../character/actor";
import { report } from "../lab/authority";
import { button, esc } from "../spells/display";
import { openDepth } from "./panel";
import { openParty } from "./party-panel";
import { openCamp } from "./camp-panel";
import { initCampRequests } from "./camp-requests";
import { initPartyInvites } from "./party-invites";
import { dueLabels, eligibleDepthActor, expiredLabels, say, view } from "./service";
import { healthState, lifeLabel } from "./health";
import { levelCount } from "./rules";

const director=()=>game.ready && designated() && game.socket.connected &&
  (game.user.role??game.data.users.find(u=>u._id===game.user.id)?.role)===CONST.USER_ROLES.GAMEMASTER;
function control(root:HTMLElement,key:string,label:string,run:()=>Promise<void>) {
  root.querySelector(`[data-reborn="${key}"]`)?.remove();
  if (!director()) return;
  button(root,key,run);
  root.lastElementChild!.textContent=label;
}
function due(a:Actor,includeDue=true,prior:{now?:number;round?:number}={}) {
  if (!director() || !a.system.survival || a.system.venue!=="none" || !eligibleDepthActor(a)) return;
  const v=view(a),labels=[...(includeDue?dueLabels(v):[]),...expiredLabels(v,prior)];
  if (labels.length) ui.notifications.warn(esc(`${a.name} · ${labels.join(" / ")} · ${say("打开生存面板","Open survival panel")}`));
}
export function initDepth() {
  initPartyInvites();
  initCampRequests();
  // The directory can render before ready, when GM-only buttons are not yet admissible.
  const refreshDirectory=()=>{if (game.ready) ui.actors?.render();};
  Hooks.on("ready",refreshDirectory);
  for (const event of ["createSetting","updateSetting","deleteSetting"] as const)
    Hooks.on(event,({key})=>{if (key==="pf1-reborn.labGM") refreshDirectory();});
  Hooks.on("renderActorDirectory",(_,html)=>{
    const root=html.querySelector<HTMLElement>(".directory-header")??html;
    control(root,"party",say("GM 全队速查与点名","GM party overview & roll call"),openParty);
    root.querySelector("[data-reborn=camp]")?.remove();
    if (!game.user.isGM || director()) {
      button(root,"camp",()=>openCamp());
      root.lastElementChild!.textContent=say("扎营 / 长休","Camp / Long rest");
    }
  });
  Hooks.on("renderCreatureSheet",({actor:a},html)=>{
    const root=html.querySelector<HTMLElement>(".reborn-card");
    if (!root || root.hasAttribute("data-reborn-restricted") || !a.system.survival || a.system.venue!=="none") return;
    const bar=root.querySelector<HTMLElement>("[data-dashboard-overview],.reborn-compact-toolbar")??root;
    if (eligibleDepthActor(a)) control(bar,"depth",say("生存面板","Survival"),()=>openDepth(a));
    if (!a.isOwner) return;
    const s=a.system,life=healthState(a);
    root.querySelector("[data-vital-state]")?.remove();
    if (life!=="well" || s.survival.bleed || s.nonlethal || levelCount(s)) {
      const el=root.ownerDocument.createElement("strong");el.dataset.vitalState=life;
      el.textContent=`${lifeLabel(life)} · ${say("非致命","Nonlethal")} ${s.nonlethal} · ${say("流血","Bleed")} ${s.survival.bleed} · ${say("负向等级","Negative levels")} ${levelCount(s)}`;
      bar.prepend(el);
    }
    if (!s.build && (levelCount(s) || Object.values(s.abilityDamage).some(Boolean) || Object.values(s.abilityDrain).some(Boolean)))
      for (const input of root.querySelectorAll<HTMLInputElement>("input[name^='system.']")) {
        if (/^system\.(?:hp\.max|ac|initiative|defenses\.|battle\.(?:ref|fort|will)|attack\.(?:base|cmb)|damage\.flat)/.test(input.name)) {
          input.disabled=true;input.removeAttribute("name");
        }
      }
  });
  Hooks.on("renderCombatTracker",(_,html)=>{
    const a=game.combat?.combatant?.actor;
    if (a && a.system.venue==="none" && eligibleDepthActor(a))
      control(html.querySelector<HTMLElement>(".reborn-turn")??html,"depth",say("本回合伤情","Turn health"),()=>openDepth(a));
  });
  Hooks.on("combatTurnChange",(c,previous,current)=>{
    if (game.combat!==c || !c.started) return;
    try {
      const prior=previous && current && current.round>previous.round?{round:previous.round}:{};
      const seen=new Set<Actor>();
      for (const p of c.turns) if (p.actor) {
        if (p.actor.system.survival?.ward) {p.actor.reset();p.actor.render(false);}
        const acting=p.actor===c.combatant?.actor;
        if (!seen.has(p.actor) && (acting || prior.round!==undefined && p.actor.system.survival?.afflictions.length)) {
          seen.add(p.actor);due(p.actor,acting,prior);
        }
      }
    } catch(error) {report(error);}
  });
  const worldAndTokens=()=>{
    const actors=new Set(game.actors);
    for (const token of game.scenes.active?.tokens??[]) if (!token.actorLink && token.actor) actors.add(token.actor);
    return actors;
  };
  const refreshWards=()=>{
    if (!game.ready) return;
    for (const a of worldAndTokens()) if (a.system.survival?.ward) {a.reset();a.render(false);}
  };
  Hooks.on("deleteCombat",refreshWards);
  Hooks.on("updateCombat",(c,changes)=>{
    if ("active" in changes || "started" in changes) refreshWards();
    else if (c===game.combat && ("flags" in changes || "flags.pf1-reborn.events" in changes))
      for (const {actor} of c.turns) if (actor?.system.survival?.ward) {actor.reset();actor.render(false);}
  });
  Hooks.on("updateWorldTime",(now,delta)=>{
    if (!game.ready) return;
    for (const a of worldAndTokens()) {
      const s=a.system.survival;
      if (!s) continue;
      try {
        const crossed=[...a.items].some(i=>{
          const end=i.system.details?.expiresAt;
          return i.type==="buff" && i.system.enabled!==false && end!=null && (end>now)!==(end>now-delta);
        });
        if (crossed) a.reset();
        if (crossed || s.ward || a.system.timed.entries.length) a.render(false);
        if (delta>0 && (s.saves.length || s.afflictions.length)) due(a,true,{now:Math.floor(now-delta)});
      } catch(error) {report(error);}
    }
  });
  Hooks.on("updateActor",(a,data)=>{
    if (!director() || !a.system.survival || !Object.keys(foundry.utils.flattenObject(data))
      .some(k=>/^system\.(?:==)?(?:hp\.value|nonlethal|negativeLevels|abilityDrain|abilityDamage|survival)(?:\.|$)/.test(k))) return;
    const life=healthState(a);
    if (life!=="well") ui.notifications.warn(esc(`${a.name} · ${lifeLabel(life)}`));
  });
}
