import { character, cn, inventory, label, type Actor } from "../character/actor";
import { derive, type Build } from "../character/rules";
import { applySpecialties, specialties } from "../content/character";
import { catalogById, rankSources } from "../content/catalog";
import { displayLabel, readableItem } from "../content/view";
import { extension } from "../governance/registry";
import { evaluate, facts, featureRules, type Facts } from "./check";

export function ruleFor(id:string) {
  return featureRules.get(id)??extension(id)?.prerequisites??catalogById.get(id)?.prerequisites;
}
const featureNames:Record<string,[string,string]>={
  channelEnergy:["引导能量","Channel energy"],kiPool:["气池","Ki pool"],layOnHands:["圣疗","Lay on hands"],
  mercy:["恩惠","Mercy"],bardicPerformance:["吟游表演","Bardic performance"],rage:["狂暴","Rage"]
};
export function title(id:string) {
  if (Object.hasOwn(featureNames,id)) return featureNames[id][cn()?0:1];
  const external=extension(id);
  if (external) {
    const pack=game.packs.get(`${external.sourcePack}.${external.pack}`);
    if (!game.user.isGM && (!pack?.visible || !pack.testUserPermission(game.user,"OBSERVER")))
      return cn()?"未公开条目":"Private entry";
    return (cn()?external.cn:external.en).name;
  }
  const row=catalogById.get(id);
  if (row) return displayLabel(row);
  const text=label(id);
  return text.startsWith("Reborn.")?id:text;
}
export type ProjectedItem={_id?:string;type?:string;system?:{enabled?:boolean;contentId?:string}};
// V14 BooleanField(initial: true) defaults nullish values and accepts only the literal "true" string.
export function projectedEnabled(value:unknown) {
  return typeof value==="string"?value==="true":value==null || Boolean(value);
}
export function context(actor:Actor,build=actor.system.build,items?:readonly ProjectedItem[]) {
  if (!build) return null;
  const d=build===actor.system.build?character(actor):
    applySpecialties(derive(build,inventory(actor,undefined,build),actor.system.rulings?.values),specialties(actor),build.race==="human");
  const extra=items?items.flatMap(row=>{
    const original=row._id?actor.items.get(row._id):undefined;
    return (row.type??original?.type)==="feat" && row.system?.contentId && projectedEnabled(row.system.enabled) &&
      (game.user.isGM || original && readableItem(original))?[row.system.contentId]:[];
  }):[...actor.items].flatMap(i=>i.type==="feat" && i.system.enabled!==false && i.system.contentId &&
    (game.user.isGM || readableItem(i))?[i.system.contentId]:[]);
  return facts(build,{...d,taken:build.steps.flatMap(step=>step.feats)},extra);
}
export function requirement(id:string,f:Facts|null) {
  return evaluate(ruleFor(id),f,cn(),title);
}
export function selections(build:Build) {
  const step=build.steps.at(-1)!;
  return [...step.feats,...(step.specializations??[]).map(s=>s.contentId),...(step.choice?[step.choice]:[]),`class-${step.job}`,
    ...Object.keys(step.ranks).flatMap(rankSources)];
}

export function chain(id:string,f:Facts|null) {
  const list:{id:string;depth:number;any:boolean;held:boolean;status:ReturnType<typeof requirement>}[]=[];
  const seen=new Set<string>();
  function visit(key:string,depth:number,any=false) {
    if (seen.has(key) || seen.size>=128) return;
    seen.add(key);
    const feats=ruleFor(key)?.feats;
    for (const k of feats?.all??[]) visit(k,depth+1);
    for (const k of feats?.anyOf??[]) visit(k,depth+1,true);
    list.push({id:key,depth,any,held:!!f?.feats.has(key),status:requirement(key,f)});
  }
  visit(id,0);
  return list;
}
