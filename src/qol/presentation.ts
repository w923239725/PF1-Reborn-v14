import type { Event } from "../lab/battle-state";
import { loadout, selected } from "../rules/loadout";
import { fxPreset, type FxPreset } from "./fx";

const colors={gold:0xe8b041,crimson:0xbc3347,azure:0x4186ef,emerald:0x32b87b,violet:0x956be8,frost:0xaeefff,flame:0xe16929};
export function bindingFx(actor:foundry.documents.Actor,e:Event) {
  const id=e.technique?.item??e.magic?.item?.id;
  const spell=e.magic?.spell;
  if (id) {
    const item=actor.items.get(id);
    if (!item || item.system.identified===false) return;
    return item.system.fxPreset;
  }
  if (["strike","series","aoo","rush"].includes(e.kind)) {
    if (e.schemeId===undefined) return selected(actor)?.fxPreset;
    return loadout.safeParse(actor.system.loadout).data?.profiles.find(p=>p.id===e.schemeId)?.fxPreset;
  }
  if (spell && e.kind==="cast") return actor.system.spellFx?.[spell]??
    [...actor.items].find(i=>i.type==="spell" && i.system.contentId===spell && i.system.enabled!==false)?.system.fxPreset;
}

interface Effect {
  file(key:string):Effect;atLocation(token:object):Effect;stretchTo(token:object):Effect;tint(color:number):Effect;
}
interface Sequence {
  effect():Effect;
  play(options:{local:true}):Promise<unknown>;
}
export async function playPreset(source:string|undefined,targets:string[],raw:FxPreset) {
  if (!source || !game.modules?.get("sequencer")?.active) return;
  const preset=fxPreset.parse(raw);
  if (preset.style==="none" || !preset.asset) return;
  const {Sequence}=globalThis as typeof globalThis & {Sequence?:new()=>Sequence};
  const tokens=game.scenes.active?.tokens;
  const origin=tokens?.get(source);
  if (!Sequence || !origin?.object?.isVisible || origin.hidden || origin.actor?.system.secret) return;
  const sequence=new Sequence();
  let count=0;
  for (const key of targets.length?targets:[source]) {
    const target=tokens?.get(key);
    if (!target?.object?.isVisible || target.hidden || target.actor?.system.secret) continue;
    const ray=["arrow","beam","thrust"].includes(preset.style) && target!==origin;
    const effect=sequence.effect().file(preset.asset).tint(colors[preset.color]).atLocation(ray?origin.object:target.object);
    if (ray) effect.stretchTo(target.object);
    count++;
  }
  if (count) await sequence.play({local:true});
}
