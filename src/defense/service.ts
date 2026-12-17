import { z } from "zod";
import { cn, stamp, type Actor } from "../character/actor";
import { ensureSettled, equal } from "../economy/ledger";
import { requireDirector } from "../lab/authority";
import { finish, signature, start } from "../lab/battle";
import { participants, pending } from "../lab/battle-state";
import { after } from "../lab/clock";
import { writeHealth } from "../lab/health-write";
import { readyForPrivate } from "../lab/private-events";
import { LabError } from "../lab/settlement";
import { digest } from "../lab/stamp";
import { activeTurn, turnWrite } from "../lab/turn";
import { selected } from "../rules/loadout";
import { arraySchema, slotSchema, type CombatChoice, type CombatView, type DefenseArray, type GuardView } from "./model";
import { guards } from "./guards";
import { bindings, images, smiteDefense, tags, targetBonuses } from "./state";

const blocked=()=>new LabError("Blocked");
export function defenseView(actor:Actor):GuardView {
  requireDirector();
  if (!actor.isOwner || actor.system.venue && actor.system.venue!=="none" ||
      (actor.isToken?actor.token?.actor!==actor || actor.token.parent!==game.scenes.active ||
        game.scenes.active?.tokens.get(actor.token.id)!==actor.token || actor.hasPlayerOwner:
        game.actors.get(actor.id)!==actor)) throw blocked();
  return {actor,value:structuredClone(guards(actor)),revision:digest([actor.uuid,stamp(actor)])};
}
export async function saveDefense(v:GuardView,value:DefenseArray) {
  requireDirector();
  const next=arraySchema.parse(value);
  await turnWrite(async()=>{
    await ensureSettled();
    const a=v.actor;
    if (defenseView(a).revision!==v.revision || [...game.combats].some(c=>c.turns.some(p=>p.actor===a) && pending(c)))
      throw new LabError("Conflict");
    const patch={"system.==defenseArray":next};
    const saved=a.isToken && a.token?await writeHealth(a.token,a,patch):await a.update(patch);
    requireDirector();
    if (!saved || !equal(guards(a),next)) throw new LabError("Uncertain");
  });
}
function current() {
  requireDirector();
  const turn=activeTurn();
  if (!turn || !readyForPrivate(turn.combat) || pending(turn.combat)) throw blocked();
  const c=turn.combat,roster=participants(c);
  const source=roster.find(p=>p.id===c.combatant?.id);
  if (!source) throw blocked();
  return {turn,c,roster,source};
}
export function combatView():CombatView {
  const {turn,c,roster,source}=current();
  const targets=roster.filter(p=>p.id!==source.id && p.token.object?.isVisible).map(p=>{
    const bonus=targetBonuses(c,source,p);
    const defense=smiteDefense(c,p,source);
    const preview=[...bonus.notes,...(bonus.first?[`${cn()?"首击":"First hit"} +${bonus.first}`]:[]),
      ...(defense?[`AC +${defense}`]:[])].join(" · ")||"—";
    return {id:p.id,name:p.token.name,tags:tags(p),preview};
  });
  return {revision:digest(signature(turn)),source:source.id,sourceName:source.token.name,images:images(c,source)?.count??0,targets,
    hasScheme:!!selected(source.actor),
    marks:[...bindings(c,source).values()].map(({binding:{slot}})=>({slot:structuredClone(slot),
      label:`${slot.kind} · ${slot.type||targets.find(t=>t.id===slot.target)?.name||"—"}`}))};
}
const imageSchema=z.strictObject({kind:z.literal("images"),count:z.int().min(0).max(8),rounds:z.int().min(1).max(9999)});
export async function setCombat(v:CombatView,input:CombatChoice) {
  requireDirector();
  const choice=input.kind==="images"?imageSchema.parse(input):slotSchema.parse(input);
  await turnWrite(async()=>{
    const {turn,c,source,roster}=current();
    const expected=signature(turn);
    if (source.id!==v.source || v.revision!==digest(expected)) throw new LabError("Conflict");
    const event=start(turn,source,[source],"ruling");
    event.private=true;
    if (choice.kind==="images") {
      event.images={count:choice.count,owner:source.actor.uuid,end:after(c,choice.rounds)};
      event.summary=`${source.token.name} · ${cn()?"镜影":"Images"} ${choice.count}`;
    } else if (!choice.enabled) {
      const existing=bindings(c,source).get(choice.kind);
      if (!existing) throw blocked();
      event.binding={...existing.binding,slot:{...existing.binding.slot,enabled:false}};
      event.summary=`${source.token.name} · ${choice.kind} ×`;
    } else {
      const target=roster.find(p=>p.id===choice.target && p.id!==source.id && p.token.object?.isVisible);
      if (!target || choice.type && !["favored","bane"].includes(choice.kind)) throw blocked();
      const scheme=selected(source.actor)?.id??"";
      if (choice.kind==="bane" && !scheme) throw blocked();
      if (choice.kind==="smite" && source.actor.system.build &&
          !source.actor.system.build.steps.some(s=>s.job==="paladin")) throw blocked();
      if (choice.kind==="favored") {
        if (![2,4,6,8,10].includes(choice.attack)) throw blocked();
        choice.damage=choice.attack;
      }
      event.targets=[target.id];
      event.binding={slot:choice,owner:source.actor.uuid,recipient:target.actor.uuid,scheme};
      event.summary=`${source.token.name} · ${choice.kind} → ${choice.type||target.token.name} ✓`;
    }
    await finish(turn,expected,event);
  });
}
