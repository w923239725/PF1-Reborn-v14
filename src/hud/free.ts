import { character, label as hero, type Actor } from "../character/actor";
import { canRollManualSkill } from "../character/manual";
import { abilities } from "../character/rules";
import { skills } from "../character/skills";
import { itemView, readableItem, skillLabel, skillLabels, visibleRanks } from "../content/view";
import { displayUsesLeft } from "../lab/actions";
import { LabError } from "../lab/settlement";
import { technique } from "../rules/technique";
import { available, type Slot } from "../spells/books";
import { byId } from "../spells/catalog";
import { device } from "../spells/consumable";
import { esc, input, text, tr } from "../spells/display";
import type { Book } from "../spells/schema";
import { explore, playMode, type ExploreIntent } from "../ux/exploration";
import { say } from "../ux/settings";
import type { Tile } from "./turn";

export const freeLabel=()=>say("自由探索","Free exploration");
export const worldActor=(actor:Actor)=>!actor.isToken && game.actors.get(actor.id)===actor;

export function showInMode(el:HTMLElement,mode:ReturnType<typeof playMode>,allowed:string) {
  el.dataset.playMode=allowed;
  el.hidden=!allowed.split(" ").includes(mode);
  el.style.display=el.hidden?"none":"";
}

export function checkOptions(actor:Actor) {
  const options:{key:string;name:string}[]=[
    ...abilities.map(key=>({key,name:hero(key)})),
    ...["fort","ref","will"].map(key=>({key,name:game.i18n.localize(`Reborn.Battle.${key}`)})),
    {key:"initiative",name:say("先攻","Initiative")}
  ];
  if (actor.system.build) {
    const name=skillLabels(actor);
    for (const row of visibleRanks(actor,character(actor))) {
      if (!row.trained || row.rank) options.push({key:row.id,name:name(row)});
    }
  } else {
    for (const row of actor.system.manualSkills??[]) {
      if (row.total==null || !canRollManualSkill(row) || options.some(o=>o.key===row.id)) continue;
      const skill=skills.find(s=>s.id===row.key);
      const base=skill?skillLabel(skill):row.name??row.key;
      options.push({key:row.id,name:row.branch?`${base} (${row.branch})`:base});
    }
  }
  return options;
}

export async function runFree(actor:Actor,intent:ExploreIntent) {
  if (!actor.isOwner || playMode(actor)!=="free" || intent.kind!=="check" && !worldActor(actor))
    throw new LabError("StaleTurn");
  return explore(actor,intent);
}

export async function chooseCheck(actor:Actor) {
  if (playMode(actor)!=="free") throw new LabError("StaleTurn");
  const choices=checkOptions(actor);
  const result=await input(game.i18n.localize("Reborn.Dock.check"),`<select name="key">${choices.map(o=>
    `<option value="${esc(o.key)}">${esc(o.name)}</option>`).join("")}</select>`);
  if (!result) return;
  const choice=choices.find(o=>o.key===result.key);
  if (!choice) throw new LabError("Invalid");
  return runFree(actor,{kind:"check",key:choice.key});
}

export function freeSpell(actor:Actor,book:Book,level:number,row:Slot,id:string):Tile|undefined {
  const spell=byId.get(id);
  if (!spell || !worldActor(actor) || !spell.bindings.some(b=>b.book===book && b.level===level)) return;
  let left;
  try {left=available(row,book,spell);}
  catch (error) {console.warn("Reborn | Invalid spell circle",book,level,error);return;}
  const display=text(spell);
  return {key:`spell:${book}-${level}:${id}:`,name:display.name,icon:"spells",count:left===Infinity?"∞":String(left),
    hint:`${freeLabel()} · ${tr(book)} ${level}\n${display.summary}`,
    run:left?()=>runFree(actor,{kind:"spell",spell:id,book,level}):undefined};
}

export function freeItem(actor:Actor,item:foundry.documents.Item):Tile|undefined {
  if (!worldActor(actor) || item.parent!==actor || !readableItem(item) || item.system.identified===false || item.system.enabled===false) return;
  let d:ReturnType<typeof device>;
  try {d=device(item);}
  catch (error) {console.warn("Reborn | Invalid consumable",item.id,error);return;}
  if (!d && (!item.system.technique || !technique.safeParse(item.system.technique).success)) return;
  const left=d?d.left:displayUsesLeft(actor,item);
  const kind=d?"device":"technique",view=itemView(item);
  return {key:`${d?"device":"ability"}:${item.id}`,name:view.name,icon:d?"items":"ability",
    count:left===null?"?":left===Infinity?"∞":String(left),reference:String(item._stats.modifiedTime),
    hint:d?`${text(d.spell).name} · CL ${d.use.cl} · DC ${d.use.dc}`:view.description||game.i18n.localize("Reborn.Dock.items"),
    run:left && left>0 && (!d || d.use.charges>0)?()=>runFree(actor,{kind,item:item.id}):undefined};
}
