import { branchSkill, buildSkills } from "./branches";
import { specialize, usesChoice, type Selection } from "./specialization";
import { abilities, jobs, races, choices, choiceList } from "./keys";
import { evaluate, facts, featureRules } from "../prereq/check";
import { prerequisites } from "../prereq/schema";
import first from "../content/crb1/feats-a.json";
import second from "../content/crb1/feats-b.json";
import { ruleValue, stats } from "./house";
import type { Body } from "../rules/size";
import { sizeStats } from "../rules/size";
import { bowPenalty } from "../rules/loadout.ts";
import type { Ruling, Source } from "./house";
import { gearSlot, paceAt, wornBonuses, wornGear } from "../content/crb2/gear";
import { damagePenalty, levelCount, type Injuries } from "../depth/rules";

export { abilities, jobs, races, choices, choiceList };
export type Ability = typeof abilities[number];
export type Scores = Record<Ability,number>;
export type Job = typeof jobs[number];
type Race = typeof races[number];
export const coins = ["pp","gp","sp","cp"] as const;
export type Wallet = Record<typeof coins[number],number>;
export type Gear = {
  details?:import("../item/contract").ItemDetails|null;
  identified?:boolean;unidentifiedName?:string;identifyDC?:number|null;seal?:string;
  fxPreset?:import("../qol/fx").FxPreset|null;
  sort?:number;id?:string;
  product?:{recipe:{kind:string;enhancement:number}}|null;
  contentId?:string; reserved?:string;
  quantity:number; weight:number; carried:boolean; equipped:boolean; kind:string;
  defense:number; dexCap:number; penalty:number; restrictive:boolean; heavy:boolean;
};
export const totals = stats;
export type Overrides = Partial<Record<typeof totals[number],number>>;
export interface Level {
  job:Job;
  die:number;
  fcb?:"hp"|"skill"|"variant";
  fcbNote?:string;
  fcbId?:string;
  ranks:Record<string,number>;
  branches?:Record<string,string>;
  boost?:Ability;
  specialist?:boolean;
  variants:string[];
  specializations?:Selection[];
  feats:string[];
  choice:string;
  exception?:{gm:string;reason:string;missing:string[]};
  undo?:{hp:number;after:number;daily:string;approvals?:import("../prereq/records").Grants|null;grantRef?:string;
    bookBefore?:import("../spells/books").Books;bookAfter?:string};
}
export interface Build {
  version:1;
  birthReceipt?:string;
  race:Race;
  flexible:Ability;
  scores:Scores;
  steps:Level[];
}
export interface Extensions {
  tracks:Record<string,number>;
  pools:Record<string,{max:number;spent:number;refresh:"rest"|"manual"}>;
}
export interface Bond { master:string; rank:number; suspended?:boolean }
export type LoadMode = "off"|"light"|"strict";
export type LoadBand = "light"|"medium"|"heavy"|"over";
export type LoadInput = {wallet:Wallet;gear:Gear[];loadMode?:LoadMode;extraWeight?:number;quadruped?:boolean};
export type Inventory = Partial<Injuries> & LoadInput & {form?:import("../forms/contract").FormData;penalty?:number;boosts?:Partial<Scores>; bow?:boolean; enhancement?:number; scheme?:import("../rules/loadout").Scheme; rules?:Source[]; ruling?:Ruling;body?:Body;feats?:string[]};
export const emptyBag = ():Inventory => ({wallet:{pp:0,gp:0,sp:0,cp:0},gear:[]});
export const mod = (score:number) => Math.floor((score-10)/2);
export const dice:Record<Job,number> = {
  barbarian:12,bard:8,cleric:8,druid:8,fighter:10,monk:8,paladin:10,ranger:10,rogue:8,sorcerer:6,wizard:6
};
const points:Record<Job,number> = {
  barbarian:4,bard:6,cleric:2,druid:4,fighter:2,monk:4,paladin:2,ranger:6,rogue:8,sorcerer:2,wizard:2
};
const good:Record<"fort"|"ref"|"will",Job[]> = {
  fort:["barbarian","cleric","druid","fighter","monk","paladin","ranger"],
  ref:["bard","monk","ranger","rogue"],
  will:["bard","cleric","druid","monk","paladin","sorcerer","wizard"]
};
const raceMods:Partial<Record<Race,Partial<Scores>>> = {
  dwarf:{con:2,wis:2,cha:-2},elf:{dex:2,int:2,con:-2},
  gnome:{con:2,cha:2,str:-2},halfling:{dex:2,cha:2,str:-2}
};

function racialAbility(build:Build,k:Ability) {
  const changes=raceMods[build.race]??{[build.flexible]:2};
  const score=build.scores[k]+(changes[k]??0)+build.steps.filter(s=>s.boost===k).length;
  if (score<1) throw new RangeError("scores");
  return score;
}
function enhancedAbility(score:number,k:Ability,worn:Scores,bag:Inventory) {
  const physical=k==="str" || k==="dex";
  const changes=bag.rules?.filter(r=>r.typed && r.target===k)??[];
  const bonus=changes.find(r=>r.kind==="adjust" && r.type==="enhancement" && r.amount>0);
  const enhanced=ruleValue(score+Math.max(worn[k],bag.boosts?.[k]??0,bonus?.amount??0),k,changes.filter(r=>r!==bonus));
  return physical && bag.body?Math.max(1,enhanced+bag.body[k]):enhanced;
}
function meldedGear(bag:Inventory) {
  return bag.form?.meld?bag.gear.map(g=>["armor","shield","weapon"].includes(gearSlot(g)??g.kind)?{...g,equipped:false}:g):bag.gear;
}
function currentSize(build:Build,bag:Inventory) {
  return bag.body?.current??sizeStats(build.race==="halfling" || build.race==="gnome"?3:4);
}
export function buildLoad(build:Build,bag:Inventory) {
  const gear=meldedGear(bag);
  const str=enhancedAbility(racialAbility(build,"str"),"str",wornBonuses(gear),bag);
  return load(Math.max(0,str-(bag.abilityDrain?.str??0)),currentSize(build,bag),{...bag,gear});
}

const carryScale=[1/8,1/4,1/2,3/4,1,2,4,8,16];
const quadrupedScale=[1/4,1/2,3/4,1,1.5,3,6,12,24];
export function loadEffects(category:LoadBand) {
  return {cap:category==="light"?Infinity:category==="medium"?3:category==="heavy"?1:0,
    penalty:category==="light"?0:category==="medium"?3:6,slowed:category!=="light"};
}
export function load(strength:number, actual:Body["current"], bag:Inventory) {
  const heavy = [0,10,20,30,40,50,60,70,80,90,100,115,130,150,175,200,230,260,300,350,
    400,460,520,600,700,800,920,1040,1200,1400];
  const steps = Math.max(0,Math.floor((strength-20)/10));
  const max = heavy[strength-10*steps];
  const scale = 4**steps * (bag.quadruped?quadrupedScale:carryScale)[actual.index];
  const limits = [Math.floor(max/3)*scale,Math.floor(max*2/3)*scale,max*scale];
  const {wallet:w,gear} = bag;
  const money = w.pp*1000+w.gp*100+w.sp*10+w.cp;
  const extra=bag.loadMode==="off"?0:bag.extraWeight??0;
  const hundredths = bag.loadMode==="off"?0:coins.reduce((n,k)=>n+w[k]*2,0) + gear.reduce((n,g)=>
    n+(g.carried ? g.quantity*Math.round(g.weight*100) : 0),0);
  const combined=hundredths+Math.round(extra*100);
  const weight = combined/100;
  if (!Number.isSafeInteger(money) || !Number.isSafeInteger(hundredths) || hundredths<0 ||
      !Number.isSafeInteger(combined) || extra<0 || !Number.isFinite(limits[2])) throw new RangeError("Invalid load");
  const category:LoadBand = weight<=limits[0]?"light":weight<=limits[1]?"medium":weight<=limits[2]?"heavy":"over";
  const worn = wornGear(gear).filter(g=>g.kind==="armor" || g.kind==="shield");
  function protection(kind:"armor"|"shield") {
    const item=worn.find(g=>g.kind===kind);
    const recipe=item?.product?.recipe,extra=recipe?0:item?.details?.enhancement??0;
    const total=(item?.defense??0)+extra;
    const permanent=recipe?.kind===kind && Number.isInteger(recipe.enhancement) &&
      recipe.enhancement>0 && recipe.enhancement<=5?Math.min(total,recipe.enhancement):extra;
    return {present:!!item,base:total-permanent,permanent,total};
  }
  const suit=protection("armor"),guard=protection("shield");
  const effects=loadEffects(category);
  const cap = Math.min(effects.cap,...worn.filter(g=>g.dexCap>=0).map(g=>g.dexCap));
  const penalty = Math.max(effects.penalty,worn.reduce((n,g)=>n+g.penalty,0));
  return {weight,money,limits,category,suit,guard,armor:suit.total,shield:guard.total,cap,penalty,
    slowed:effects.slowed || worn.some(g=>g.restrictive || g.heavy),armored:worn.length>0,
    heavyArmor:worn.some(g=>g.kind==="armor" && g.heavy)};
}

export const replacements = {
  menhir:[
    {at:1,remove:["natureSense","wildEmpathy"],give:"spiritSense"},
    {at:2,remove:["woodlandStride","tracklessStep"],give:"placeMagic"},
    {at:9,remove:[],give:"walkLines"},
    {at:13,remove:["thousandFaces"],give:"emptyBody"}
  ],
  natureFang:[
    {at:1,remove:["natureSense","wildEmpathy","woodlandStride"],give:"study"},
    {at:4,remove:["wildShape"],give:"slayerTalent"},
    {at:4,remove:["resistLure"],give:"sneak"},
    {at:9,remove:["venomImmunity"],give:"swiftStudy"}
  ]
};
export function featureChain(rank:number, variants:string[]) {
  const base:Record<string,number> = {natureSense:1,wildEmpathy:1,woodlandStride:2,tracklessStep:3,
    resistLure:4,wildShape:4,venomImmunity:9,thousandFaces:13,timeless:15};
  const claims = new Set<string>();
  const changes = variants.flatMap(id=>{
    if (id!=="menhir" && id!=="natureFang") throw new RangeError("variant");
    return replacements[id];
  });
  for (const change of changes) for (const id of change.remove) {
    if (claims.has(id)) throw new RangeError("conflict");
    claims.add(id);
  }
  return [...Object.keys(base).filter(k=>base[k]<=rank && !claims.has(k)),
    ...changes.filter(c=>c.at<=rank).map(c=>c.give)];
}

export const feats = ["improvedInitiative","toughness","dodge","mobility","powerAttack","cleave",
  "greatFortitude","lightningReflexes","ironWill","combatReflexes","combatExpertise","naturalSpell","deadlyAim",
  "craftArms","scribeScroll","brewPotion","craftWand","craftWondrous","forgeRing"] as const;
const coreFeats=new Map<string,{category:string;prerequisites?:unknown}>([...first,...second].map(e=>[e.key,e]));
export function derive(build:Build,bag:Inventory=emptyBag(),overrides:Overrides={}) {
  if (bag.form?.meld) bag={...bag,gear:meldedGear(bag)};
  const {steps,race,scores,flexible} = build;
  const level = steps.length;
  if (build.version!==1 || !races.includes(race) || !abilities.includes(flexible) || level>20 ||
      !abilities.every(k=>Number.isInteger(scores[k]) && scores[k]>=1 && scores[k]<=50)) throw new RangeError("scores");
  const worn=wornBonuses(bag.gear);
  if (bag.form?.meld) worn.armor=0;
  const score = {...scores};
  const baseScore = {...scores};
  const mods = {...scores};
  let originalStrength=0;
  let hpCon=0;
  for (const k of abilities) {
    const racial=racialAbility(build,k);
    if (k==="str") originalStrength=mod(racial);
    score[k]=enhancedAbility(racial,k,worn,bag);
    if (k==="con") {
      hpCon=mod(Math.max(0,score.con-(bag.abilityDrain?.con??0)))-damagePenalty(bag,"con");
      if (bag.form) score.con=Math.max(1,score.con+(bag.form.conType==="enhancement"?
        Math.max(0,bag.form.con-Math.max(worn.con,bag.boosts?.con??0)):bag.form.con));
    }
    baseScore[k]=score[k];
    score[k]=Math.max(0,baseScore[k]-(bag.abilityDrain?.[k]??0));
    mods[k] = mod(score[k])-damagePenalty(bag,k);
  }
  const levels = Object.fromEntries(jobs.map(k=>[k,steps.filter(s=>s.job===k).length])) as Record<Job,number>;
  const trained = jobs.filter(k=>levels[k]);
  const progression = (job:Job) => ["wizard","sorcerer"].includes(job) ? 0.5 :
    ["barbarian","fighter","paladin","ranger"].includes(job) ? 1 : 0.75;
  const base = trained.reduce((sum,k)=>sum+Math.floor(levels[k]*progression(k)),0);
  const actual=currentSize(build,bag);
  const enc = load(score.str,actual,bag);
  enc.armor=Math.max(enc.armor,worn.armor);
  // Worn effects are already included in the base totals. Keep only the
  // excess of a competing positive adjustment on the same statistic.
  const bonusFloors:Record<string,number>={};
  const fixed=new Set((bag.rules??[]).filter(r=>r.kind==="set").map(r=>r.target));
  for (const key of totals) {
    const slot=bag.ruling?.slots?.[key];
    if (overrides[key]!=null || slot?.mode==="set" || !slot && bag.ruling?.values[key]!=null) fixed.add(key);
  }
  const weaponEnhancement=bag.enhancement??0;
  const rules = (bag.rules??[]).map(r=>{
    if (!r.typed || r.kind!=="adjust" || r.amount<=0 || fixed.has(r.target)) return r;
    const armored=r.target==="ac" || r.target==="flat";
    const included=armored && (r.type==="armor" || r.type==="shield")?enc[r.type]:
      armored && r.type==="naturalEnhancement"?worn.naturalEnhancement:
      ["ac","flat","touch","flatTouch","cmd"].includes(r.target) && r.type==="deflection"?worn.deflection:
      ["fort","ref","will"].includes(r.target) && r.type==="resistance"?worn.save:0;
    if (!["untyped","dodge","circumstance"].includes(r.type)) {
      const key=`${r.target}:${r.type}`;
      bonusFloors[key]=Math.max(bonusFloors[key]??0,included,r.amount);
    }
    return included?{...r,amount:Math.max(0,r.amount-included)}:r;
  });
  // Generic melee and ranged rolls reuse the full attack rules without a weapon.
  const staticAttack=bonusFloors["attack:enhancement"]??0;
  if (staticAttack) {
    bonusFloors["genericAttack:enhancement"]=staticAttack;
    bonusFloors["attack:enhancement"]=Math.max(staticAttack,weaponEnhancement);
  }
  const bab = overrides.bab ?? ruleValue(base,"bab",rules,bag.ruling);
  const variants = steps.flatMap(s=>s.variants);
  const druid=featureChain(levels.druid,variants);
  const changeset=steps.some(s=>s.specializations?.length)?specialize(steps,levels,
    variants.flatMap(k=>k==="menhir" || k==="natureFang"?replacements[k].flatMap(c=>c.remove):[])):undefined;
  const replaced=(job:Job,id:string)=>!!changeset?.removed.has(`${job}:${id}`);
  const features = [...druid.filter(id=>!replaced("druid",id)),
    ...steps.flatMap(s=>s.choice && !replaced(s.job,s.choice)?[s.choice]:[])];
  if (steps.some(s=>s.specialist) && !replaced("wizard","specialist")) features.push("specialist");
  for (const id of changeset?.added??[]) if (!features.includes(id)) features.push(id);
  const taken = [...new Set([...steps.flatMap(s=>s.feats),...(bag.feats??[])])];
  const small = race==="halfling" || race==="gnome";
  const size=actual.attack;
  const dexPenalty=damagePenalty(bag,"dex");
  const dex = Math.min(enc.cap,mod(score.dex))-dexPenalty;
  const monk = levels.monk && !replaced("monk","acBonus") && !enc.armored && enc.category==="light" ? Math.max(0,mods.wis)+Math.floor(levels.monk/4) : 0;
  const dodge = Number(taken.includes("dodge"));
  const flat = 10+size+Math.min(0,mod(score.dex))-dexPenalty+monk+worn.deflection;
  const touch = 10+size+dex+monk+dodge+worn.deflection;
  const armor = enc.armor+enc.shield+worn.naturalEnhancement+(bag.form?.armor??0);
  const naturalSpeed = bag.form?.speed??(small || race==="dwarf" ? 20 : 30);
  const fast=levels.barbarian && !replaced("barbarian","fastMovement") && !enc.heavyArmor && enc.category!=="heavy" ? 10 : 0;
  const monkSpeed=!replaced("monk","fastMovement") && !enc.armored && enc.category==="light"?Math.floor(levels.monk/3)*10:0;
  const speedBonus=fixed.has("speed")?undefined:rules.find(r=>r.typed && r.target==="speed" && r.kind==="adjust" && r.type==="enhancement" && r.amount>0);
  const pace={base:enc.category==="over"?0:naturalSpeed+fast,enhancement:Math.max(worn.speed,monkSpeed,speedBonus?.amount??0),
    slowed:race!=="dwarf" && enc.slowed};
  const speed=paceAt(pace);
  const save = (k:keyof typeof good,ability:Ability,feat:string) => mods[ability]+
    trained.reduce((sum,job)=>sum+(good[k].includes(job) ? 2+Math.floor(levels[job]/2) : Math.floor(levels[job]/3)),0)+
    (levels.paladin>=2 && !replaced("paladin","divineGrace") ? Math.max(0,mods.cha) : 0)+(taken.includes(feat)?2:0)+Number(race==="halfling")+worn.save;
  const hp = steps.reduce((sum,s)=>sum+Math.max(1,s.die+hpCon)+Number(s.fcb==="hp"),0)+(taken.includes("toughness") ? Math.max(3,level) : 0);
  const ability=bag.scheme?.ability??(bag.bow?"dex":"str");
  const values = {bab,hp,ac:touch+armor,touch,flat:flat+armor,flatTouch:flat,
    cmb:bab+(actual.index<=2?mods.dex:mods.str)-size,cmd:10+bab+mods.str+mods.dex-size+dodge+monk+worn.deflection,
    fort:save("fort","con","greatFortitude"),ref:save("ref","dex","lightningReflexes"),will:save("will","wis","ironWill"),
    initiative:mods.dex+(taken.includes("improvedInitiative")?4:0),speed,
    attack:(ability==="manual"?size-(bag.body?.original.attack??size):bab+mods[ability]+size)+(bag.scheme?.bonus??0)+
      Math.max(0,weaponEnhancement-staticAttack)+bowPenalty(bag.scheme,mods.str)};
  const defaults:Partial<Record<typeof totals[number],Ability>> = {
    attack:ability==="manual"?undefined:ability,initiative:"dex",fort:"con",ref:"dex",will:"wis",cmb:actual.index<=2?"dex":"str"
  };
  for (const k of totals) if (k!=="bab") {
    values[k] = overrides[k] ?? ruleValue(values[k],k,k==="speed" && speedBonus?rules.filter(r=>r!==speedBonus):rules,bag.ruling,mods,defaults[k]);
  }
  const negativePenalty=bag.penalty??levelCount(bag);
  for (const key of ["attack","cmb","cmd","fort","ref","will","initiative"] as const) values[key]-=negativePenalty;
  const levelLoss=5*levelCount(bag);
  values.hp = Math.max(1,values.hp-levelLoss);
  const restedMax=rules.some(r=>r.when==="wounded" && r.target==="hp") ?
    Math.max(1,(overrides.hp??ruleValue(hp,"hp",rules.filter(r=>r.when!=="wounded"),bag.ruling))-levelLoss):values.hp;
  values.speed = Math.max(0,values.speed);
  const ranks = buildSkills(steps).map(skill=>{
    const rank = steps.reduce((sum,s)=>sum+(s.ranks[skill.id] ?? 0),0);
    const classSkill = trained.some(job=>skill.classes.includes(job));
    const raceBonus = (skill.id==="intimidate" && race==="halfOrc") ||
      (skill.id==="perception" && ["elf","halfElf","gnome","halfling"].includes(race)) ||
      (race==="halfling" && ["acrobatics","climb"].includes(skill.id)) ? 2 : 0;
    const special = features.includes("natureSense") && ["knowledgeNature","survival"].includes(skill.id) ? 2 : 0;
    const adjustment = skill.id==="stealth" ? actual.stealth : skill.id==="fly" ? actual.fly : 0;
    const baseTotal=rank+mods[skill.ability]-negativePenalty+(classSkill && rank ? 3 : 0)-
      enc.penalty*skill.penalty+adjustment+raceBonus+special;
    return {...skill,rank,classSkill,total:ruleValue(baseTotal,`skill:${skill.id.split(":")[0]}`,rules)};
  });
  const companion = (features.includes("animal") ? levels.druid : 0)+(features.includes("hunter") ? Math.max(0,levels.ranger-3) : 0);
  const temporaryMental={int:0,wis:0,cha:0};
  for (const key of ["int","wis","cha"] as const)
    temporaryMental[key]=Math.max(0,(bag.boosts?.[key]??0)-worn[key]);
  return {score,temporaryMental,baseScore,mods,negativePenalty,worn,pace,bonusFloors,weaponEnhancement,originalStrength,restedMax,level,levels,enc,features,taken,values,ranks,companion,rules,ruling:bag.ruling,
    permanentInt:racialAbility(build,"int"),favoredRanks:steps.filter(s=>s.fcb==="skill").length,
    ...(changeset && {replaced:[...changeset.removed]}),
    strikes:Math.min(4,Math.max(1,Math.ceil(bab/5))),reflexes:taken.includes("combatReflexes")};
}

export type Derived = ReturnType<typeof derive>;
export function rankBudget(d:Derived,human:boolean) {
  // Audit ranks purchased at level-up, not temporary enhancement, gear or subsequent drain.
  const intellect=mod(d.permanentInt);
  return jobs.reduce((sum,j)=>sum+d.levels[j]*(Math.max(1,points[j]+intellect)+Number(human)),d.favoredRanks);
}
export function allowance(build:Build,job:Job,boost?:Ability,fcb?:Level["fcb"]) {
  const d = derive(build);
  const now = mod(d.score.int+Number(boost==="int"));
  const earned = (j:Job,bonus:number)=>Math.max(1,points[j]+bonus);
  const retroactive = build.steps.reduce((n,s)=>n+earned(s.job,now)-earned(s.job,d.mods.int),0);
  return earned(job,now)+Number(build.race==="human")+retroactive+Number(fcb==="skill");
}

export function featSlots(build:Build,job:Job,selected:Level["specializations"]=[]) {
  const next = build.steps.length+1;
  const rank = build.steps.filter(s=>s.job===job).length+1;
  const paths=job==="fighter"?[...build.steps.flatMap(s=>s.job===job?s.specializations??[]:[]),...selected]:[];
  const replaced=paths.some(s=>s.archetype?.replaces.includes("bonusFeat")) &&
    !paths.some(s=>(s.archetype??s.classOption)?.grants.some(g=>g.id==="bonusFeat" && g.level<=rank));
  return {general:next%2+Number(next===1 && build.race==="human"),
    fighter:job==="fighter" && !replaced && (rank===1 || rank%2===0)};
}

export function planLevel(build:Build,step:Level):Build {
  const before = derive(build);
  const rank = before.levels[step.job]+1;
  const next = before.level+1;
  const choices = choiceList(step.job,rank);
  const slots = featSlots(build,step.job,step.specializations);
  if (step.fcb!==undefined && (!["hp","skill","variant"].includes(step.fcb) ||
      new Set([...build.steps.filter(s=>s.fcb).map(s=>s.job),step.job]).size>(build.race==="halfElf"?2:1)) ||
      step.fcbNote!==undefined && (step.fcb!=="variant" || typeof step.fcbNote!=="string" ||
        step.fcbNote.length>200 || /[\p{C}<>]/u.test(step.fcbNote))) throw new RangeError("step");
  if (!jobs.includes(step.job) || next>20 || !Number.isInteger(step.die) || step.die<1 || step.die>dice[step.job] ||
      (step.specialist && (step.job!=="wizard" || rank!==1)) ||
      (next===1 && step.die!==dice[step.job]) || (step.variants.length && (step.job!=="druid" || rank!==1)) ||
      (next%4===0 ? !step.boost || !abilities.includes(step.boost) : !!step.boost) ||
      (choices.length && !usesChoice(step.specializations) ? !choices.includes(step.choice) : !!step.choice) ||
      (step.choice && before.features.includes(step.choice)) || step.exception || step.undo) throw new RangeError("step");
  const draft = {...build,steps:[...build.steps,{...step,feats:[]}]};
  const d = derive(draft);
  for (const [id,label] of Object.entries(step.branches??{})) {
    if (!Object.hasOwn(step.ranks,id) || typeof label!=="string") throw new RangeError("ranks");
    branchSkill(id,label);
  }
  if (Object.entries(step.ranks).some(([k,n])=>!d.ranks.some(s=>s.id===k) || !Number.isInteger(n) || n<0) ||
      d.ranks.some(s=>s.rank>next) || Object.values(step.ranks).reduce((a,b)=>a+b,0)>allowance(build,step.job,step.boost,step.fcb)) {
    throw new RangeError("ranks");
  }
  const bonus = Number(slots.fighter)+
    Number(step.choice==="combatTrick" && d.features.includes("combatTrick"));
  if (step.feats.length>slots.general+bonus || step.feats.filter(f=>coreFeats.get(f)?.category!=="combat").length>slots.general ||
      step.feats.some(f=>!coreFeats.has(f)) || new Set([...before.taken,...step.feats]).size!==before.taken.length+step.feats.length) {
    throw new RangeError("feats");
  }
  return {...build,steps:[...build.steps,step]};
}

export function advance(build:Build,step:Level,approval?:{gm:string;reason:string}) {
  const next=planLevel(build,step);
  const context=facts(next,derive(next));
  const missing=[...step.feats.map(id=>prerequisites.parse(coreFeats.get(id)?.prerequisites)),
    featureRules.get(step.choice)].flatMap(rule=>evaluate(rule,context).missing);
  if (missing.length && (!approval?.gm || !approval.reason.trim())) throw new Prerequisite(missing);
  const granted = missing.length && approval ? {...step,exception:{gm:approval.gm,reason:approval.reason.trim(),missing}} : step;
  return {...build,steps:[...build.steps,granted]};
}

export class Prerequisite extends Error {
  constructor(readonly missing:string[]) { super(missing.join(", ")); }
}
