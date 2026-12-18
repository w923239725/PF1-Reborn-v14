import { classes } from "../spells/schema";
import { featLevel } from "../character/craft-feats";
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
  const has=(job:keyof typeof l,id:string,min=1)=>l[job]>=min && !d.replaced?.includes(`${job}:${id}`);
  if (has("cleric","channelEnergy") || has("paladin","channelEnergy",4)) features.add("channelEnergy");
  if (has("monk","kiPool",4)) features.add("kiPool");
  if (has("paladin","layOnHands",2)) features.add("layOnHands");
  if (has("paladin","mercy",3)) features.add("mercy");
  if (has("bard","bardicPerformance")) features.add("bardicPerformance");
  if (has("barbarian","rage")) features.add("rage");
  if (has("wizard","scribeScroll")) feats.add("scribeScroll");
  for (const id of [...Object.keys(featLevel),"endurance","eschewMaterials",
    "shieldProficiency","towerShieldProficiency","improvedUnarmedStrike","stunningFist","weaponFinesse"])
    if (features.has(id)) feats.add(id);
  if (has("ranger","endurance",3)) feats.add("endurance");
  if (has("ranger","wildEmpathy")) features.add("wildEmpathy");
  if (has("ranger","woodlandStride",7)) features.add("woodlandStride");
  if (has("sorcerer","eschewMaterials")) feats.add("eschewMaterials");
  if ((["barbarian","bard","cleric","druid","fighter","paladin","ranger"] as const)
    .some(job=>has(job,"shieldProficiency"))) feats.add("shieldProficiency");
  if (has("fighter","towerShieldProficiency")) feats.add("towerShieldProficiency");
  if (has("monk","improvedUnarmedStrike")) feats.add("improvedUnarmedStrike");
  if (has("monk","stunningFist")) feats.add("stunningFist");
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
