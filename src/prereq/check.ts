import { classes } from "../spells/schema";
import type { Build, Derived } from "../character/rules";
import type { Prerequisites } from "./schema";

export const featureRules=new Map<string,Prerequisites>([
  ["minorMagic",{abilities:{int:10}}],
  ["majorMagic",{abilities:{int:11},features:["minorMagic"]}]
]);
export function facts(build:Build,d:Derived,extra:Iterable<string>=[]) {
  const feats=new Set([...d.taken,...extra]);
  const features=new Set(d.features);
  const l=d.levels;
  if (l.cleric || l.paladin>=4) features.add("channelEnergy");
  if (l.monk>=4) features.add("kiPool");
  if (l.paladin>=2) features.add("layOnHands");
  if (l.paladin>=3) features.add("mercy");
  if (l.bard) features.add("bardicPerformance");
  if (l.barbarian) features.add("rage");
  if (l.wizard) feats.add("scribeScroll");
  if (l.ranger>=3) feats.add("endurance");
  if (l.ranger>=7) features.add("woodlandStride");
  if (l.sorcerer) feats.add("eschewMaterials");
  if (l.barbarian || l.bard || l.cleric || l.druid || l.fighter || l.paladin || l.ranger) feats.add("shieldProficiency");
  if (l.fighter) feats.add("towerShieldProficiency");
  if (l.monk) {feats.add("improvedUnarmedStrike");feats.add("stunningFist");}
  if (l.rogue && features.has("finesseRogue")) feats.add("weaponFinesse");
  const ranks=new Map(d.ranks.map(s=>[s.id,s.rank]));
  const caster=Math.max(0,...classes.map(k=>l[k]-(k==="paladin" || k==="ranger"?3:0)));
  const races=new Set([build.race]);
  if (build.race==="halfElf") races.add("elf");
  if (build.race==="halfElf" || build.race==="halfOrc") races.add("human");
  return {score:d.score,bab:d.values.bab,level:d.level,caster,race:build.race,races,levels:l,ranks,feats,features};
}
export type Facts=ReturnType<typeof facts>;
export type Result={missing:string[];manual:string[]};
export function evaluate(p:Prerequisites|undefined,f:Facts|null,zh=false,name:(id:string)=>string=id=>id):Result {
  const missing:string[]=[],manual:string[]=[];
  if (!p) return {missing,manual};
  const min=(key:string,need:number|undefined,actual:number)=>{
    if (need!==undefined && actual<need) missing.push(`${key} ${need} (${zh?"当前":"now"} ${actual})`);
  };
  if (f) {
    for (const key of Object.keys(p.abilities??{}) as (keyof Facts["score"])[]) min(zh?name(key):key.toUpperCase(),p.abilities?.[key],f.score[key]);
    min("BAB",p.bab,f.bab);
    min(zh?"总等级":"Level",p.level,f.level);
    const cl=p.casterLevel;
    if (p.casterAlternative==="masterCraftsman" && cl && f.caster<cl &&
        f.feats.has("masterCraftsman") && [...f.ranks].some(([id,n])=>/^(craft|profession)(:|$)/.test(id) && n>=Math.max(5,cl)))
      manual.push(zh?"造物专家：请核实所选工艺或专业与本次制造相符":"Master Craftsman: verify the selected Craft or Profession specialty");
    else min("CL",cl,f.caster);
    if (p.race && !p.race.some(r=>f.races.has(r))) missing.push(`${p.race.map(name).join(" / ")} (${name(f.race)})`);
    for (const key of Object.keys(p.classLevel??{}) as (keyof Facts["levels"])[]) min(name(key),p.classLevel?.[key],f.levels[key]);
    for (const [id,n] of Object.entries(p.skillRank??{})) min(name(`skill-${id}`),n,f.ranks.get(id)??0);
    for (const id of p.feats?.all??[]) if (!f.feats.has(id)) missing.push(name(id));
    if (p.feats?.anyOf && !p.feats.anyOf.some(id=>f.feats.has(id))) missing.push(`${zh?"任选一项":"Any one"}: ${p.feats.anyOf.map(name).join(" / ")}`);
    for (const id of p.features??[]) if (!f.features.has(id)) missing.push(name(id));
  } else if (Object.keys(p).some(k=>k!=="proficiency" && k!=="manualNote")) {
    manual.push(zh?"手填卡，无法核实前置":"Manual sheet; requirements unverified");
  }
  for (const text of [p.proficiency,p.manualNote]) if (text) manual.push(typeof text==="string"?text:zh?text.cn:text.en);
  return {missing,manual};
}
