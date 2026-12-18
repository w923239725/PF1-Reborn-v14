import { books } from "../governance/sources";
import { LabError } from "../lab/settlement";
import type { Build, Job, Level } from "./rules";

type Race=Build["race"];
type Reward=readonly [cn:string,en:string];
const domain:Reward=["选 1 级领域能力（基础每日 3 + 感知调整值），每日次数 +1/2。",
  "One level-1 domain power normally usable 3 + Wis modifier times/day: +1/2 use/day."];
const school:Reward=["选 1 级学派能力（基础每日 3 + 智力调整值），每日次数 +1/2。",
  "One level-1 school power normally usable 3 + Int modifier times/day: +1/2 use/day."];
const rage:Reward=["每日狂暴 +1 轮。","Daily rage: +1 round."];
const song:Reward=["每日吟游表演 +1 轮。","Daily bardic performance: +1 round."];
const known:Reward=["从本职业列表多学 1 个已知法术，须低于可施放最高环。",
  "Learn one additional spell from this class list, below your highest castable spell level."];
const disarm:Reward=["防缴械、击破：CMD +1。","CMD +1 against disarm and sunder."];
const companion:Reward=["动物伙伴 +1 技能阶；更换时继承。","Animal companion: +1 skill rank; carries over to a replacement."];

// AoN RacesDisplay.aspx → Favored Class Options. Only rows citing APG for
// a playable class; ARG-only and Horror Adventures options are not APG rows.
const pages:Record<Race,number>={dwarf:11,elf:13,gnome:15,halfElf:17,halfOrc:19,halfling:21,human:23};
const names:Record<Race,string>={dwarf:"Dwarf",elf:"Elf",gnome:"Gnome",halfElf:"Half-Elf",halfOrc:"Half-Orc",halfling:"Halfling",human:"Human"};
const rewards:Record<Race,Partial<Record<Job,Reward>>>={
  human:{
    barbarian:["陷阱感知 +1/2 或迷信狂暴之力加值 +1/3。","Trap sense +1/2 or Superstition rage power bonus +1/3."],
    bard:known,cleric:["克服异界生物法术抗力的施法者等级检定 +1。","CL checks to beat outsiders’ spell resistance: +1."],
    druid:["改变态度时交涉、威吓 +1/2。","Diplomacy and Intimidate +1/2 when shifting attitudes."],
    fighter:["选两种战技，抵抗时 CMD +1。","Choose two maneuvers; +1 CMD against both."],
    monk:["气池 +1/4 点。","Ki pool +1/4 point."],
    paladin:["所选一种能量抗力 +1（最多 +10）。","One energy resistance +1 (bonus capped at +10)."],
    ranger:["动物伙伴 +1 HP 或 +1 技能阶；更换时继承。","Animal companion: +1 HP or +1 skill rank; carries over to a replacement."],
    rogue:["游荡者天赋 +1/6 项。","Gain 1/6 of a rogue talent."],sorcerer:known,
    wizard:["法术书增加 1 个法师列表法术，须低于可施放最高环。","Scribe one extra wizard spell below your highest castable spell level."]
  },
  dwarf:{
    barbarian:rage,cleric:domain,fighter:["防冲撞、绊摔：CMD +1。","CMD +1 against bull rush and trip."],
    paladin:["施放圣武士法术时专注 +1。","Concentration +1 for paladin spells."],
    ranger:["对地下栖居的动物与魔法兽使用野性认同 +1/2。","Wild empathy +1/2 with subterranean animals and magical beasts."],
    rogue:["针对石制陷阱，解除装置和陷阱感知各 +1/2。","Stone traps: +1/2 each to Disable Device and trap sense."]
  },
  elf:{
    barbarian:["基础速度 +1 尺；与快速移动同条件且叠加，战斗中每满 5 次生效 5 尺。",
      "Base speed +1 ft; stacks with fast movement under its conditions. Combat counts complete 5-ft increments."],
    bard:disarm,fighter:disarm,
    ranger:["选长弓、长剑、刺剑、短弓、短剑或名称含 elven 的武器；重击确认 +1/2，最多 +4，不叠加重击专攻。",
      "Pick longbow, longsword, rapier, shortbow, short sword or an “elven” weapon. Critical confirmation +1/2 (max +4); no stacking with Critical Focus."],
    sorcerer:["选 1 级血脉能力（基础每日 3 + 魅力调整值），每日次数 +1/2。",
      "One level-1 bloodline power normally usable 3 + Cha modifier times/day: +1/2 use/day."],wizard:school
  },
  gnome:{
    bard:song,druid:["酸、寒、电、火任选一种抗力 +1，每种最多 10。","Acid, cold, electricity or fire resistance +1; cap 10 each."],
    ranger:["动物伙伴获得 DR 1/魔法；后续每次 +1/2，最多 10；更换时继承。",
      "Animal companion: DR 1/magic, then +1/2 per further pick (max 10); carries over to a replacement."],
    rogue:["涉及魔法文字（含符文、卷轴等）时，解除装置和使用魔法装置 +1/2。",
      "Magical writing, including glyphs and scrolls: +1/2 to Disable Device and Use Magic Device."],wizard:school
  },
  halfElf:{
    bard:song,druid:["领域联结：选 1 级领域能力（每日 3 + 感知调整值），每日次数 +1/2；动物联结：伙伴 +1 技能阶，更换时继承。",
      "Bond: +1/2 use/day for a level-1 domain power (3 + Wis modifier/day), or +1 skill rank for the companion, retained on replacement."],
    fighter:["防缴械、闯越：CMD +1。","CMD +1 against disarm and overrun."],ranger:companion,
    rogue:["虚招时唬骗、收集情报时交涉各 +1/2。","Bluff to feint and Diplomacy to gather information: +1/2 each."]
  },
  halfOrc:{
    barbarian:rage,fighter:["濒死时稳定伤势检定 +2。","Checks to stabilize while dying: +2."],
    ranger:["动物伙伴 +1 HP；更换时继承。","Animal companion: +1 HP; carries over to a replacement."],
    sorcerer:["施放造成火焰伤害的法术时火焰伤害 +1/2。","Spells dealing fire damage deal +1/2 fire damage."]
  },
  halfling:{
    bard:["传递密讯的唬骗、收集情报的交涉、易容为精灵／半精灵／人类儿童各 +1/2。",
      "+1/2 to Bluff for secret messages, Diplomacy for information, and Disguise as an elf, half-elf or human child."],
    cleric:domain,fighter:["防绊摔、擒抱：CMD +1。","CMD +1 against trip and grapple."],
    monk:["防擒抱 CMD +1；每日震慑攻击次数 +1/2。","CMD +1 against grapple; +1/2 stunning attack per day."],
    paladin:["圣疗治疗或伤害 +1/2 HP。","Lay on hands: +1/2 HP healed or dealt."],
    ranger:["对宿敌 AC 获 +1/4 闪避加值。","AC against favored enemies: +1/4 dodge bonus."],
    rogue:["选投石索、匕首或名称含 halfling 的武器；重击确认 +1/2，最多 +4，不叠加重击专攻。",
      "Pick sling, dagger or a “halfling” weapon. Critical confirmation +1/2 (max +4); no stacking with Critical Focus."]
  }
};

const apg=books.find(b=>b.id==="apg")!;
export function racialReward(race:Race,job:Job) {
  const reward=rewards[race]?.[job];
  if (!reward) return;
  const page=pages[race],id=`fcb-apg-${race}-${job}`;
  return {id,cn:reward[0],en:reward[1],page,source:`https://aonprd.com/RacesDisplay.aspx?ItemName=${names[race]}`,
    ref:{contentId:id,sourceBook:apg,sourcePage:`p. ${page}`,use:"fcb"}};
}

export function favored(race:Race,job:Job,{fcb,fcbId,fcbNote}:Pick<Level,"fcb"|"fcbId"|"fcbNote">) {
  if (fcbId!==undefined) {
    const entry=racialReward(race,job);
    if (fcb!=="variant" || !entry || entry.id!==fcbId || fcbNote!==undefined) throw new LabError("Invalid");
    const note=game.i18n.lang==="cn"?entry.cn:entry.en;
    return {fcb,fcbId,fcbNote:`APG p. ${entry.page} · ${note}`};
  }
  if (fcbNote!==undefined && fcb!=="variant") throw new LabError("Invalid");
  return {...(fcb && {fcb}),...(fcbNote && {fcbNote})};
}

export function rewardReview(base:Build,step:Level) {
  const zh=game.i18n.lang==="cn";
  if (!step.fcb) return "";
  if (step.fcb==="hp") return "FCB: +1 HP";
  if (step.fcb==="skill") return zh?"FCB: +1 技能点":"FCB: +1 skill rank";
  if (!step.fcbId) return `FCB · ${zh?"房规手裁":"House rule"}: ${step.fcbNote??"—"}`;
  const count=1+base.steps.filter(s=>s.fcbId===step.fcbId).length;
  return `FCB · ${zh?"需手裁，累计次数":"GM review, total picks"} ${count}: ${step.fcbNote}`;
}

// https://aonprd.com/ArchetypeDisplay.aspx?FixedName=Druid%20Menhir%20Savant
// https://aonprd.com/ArchetypeDisplay.aspx?FixedName=Druid%20Nature%20Fang
export function variantRef(id:string) {
  if (id!=="menhir" && id!=="natureFang") return;
  return {contentId:id,use:"archetype",sourceBook:books.find(b=>b.id===(id==="menhir"?"um":"acg"))!,
    sourcePage:id==="menhir"?"p. 38":"p. 92"};
}
export function rewardRefs(race:Race,step:Level) {
  const row=step.fcbId && racialReward(race,step.job);
  const variants=(step.variants??[]).flatMap(id=>variantRef(id)??[]);
  return row && row.id===step.fcbId?[...variants,row.ref]:variants;
}
