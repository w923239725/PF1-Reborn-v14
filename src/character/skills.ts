// PF1 Core Rulebook references:
// Skills: https://aonprd.com/Skills.aspx
// Base class lists: https://aonprd.com/Classes.aspx
// Armor: https://aonprd.com/Rules.aspx?ID=361
// Baseline flags only: no situational exceptions or class-feature additions.
export type Skill = {
  id: string;
  en: string;
  cn: string;
  ability: "str" | "dex" | "con" | "int" | "wis" | "cha";
  penalty: number;
  trained: boolean;
  classes: string[];
};
export const skills:Skill[] = [
  { id: "acrobatics", en: "Acrobatics", cn: "特技", ability: "dex", penalty: 1, trained: false,
    classes: ["barbarian", "bard", "monk", "rogue"] },
  { id: "appraise", en: "Appraise", cn: "估价", ability: "int", penalty: 0, trained: false,
    classes: ["bard", "cleric", "rogue", "sorcerer", "wizard"] },
  { id: "bluff", en: "Bluff", cn: "唬骗", ability: "cha", penalty: 0, trained: false,
    classes: ["bard", "rogue", "sorcerer"] },
  { id: "climb", en: "Climb", cn: "攀爬", ability: "str", penalty: 1, trained: false,
    classes: ["barbarian", "bard", "druid", "fighter", "monk", "ranger", "rogue"] },
  { id: "craft", en: "Craft", cn: "工艺", ability: "int", penalty: 0, trained: false,
    classes: ["barbarian", "bard", "cleric", "druid", "fighter", "monk", "paladin", "ranger", "rogue", "sorcerer", "wizard"] },
  { id: "diplomacy", en: "Diplomacy", cn: "交涉", ability: "cha", penalty: 0, trained: false,
    classes: ["bard", "cleric", "paladin", "rogue"] },
  { id: "disableDevice", en: "Disable Device", cn: "解除装置", ability: "dex", penalty: 1, trained: true,
    classes: ["rogue"] },
  { id: "disguise", en: "Disguise", cn: "易容", ability: "cha", penalty: 0, trained: false,
    classes: ["bard", "rogue"] },
  { id: "escapeArtist", en: "Escape Artist", cn: "逃脱", ability: "dex", penalty: 1, trained: false,
    classes: ["bard", "monk", "rogue"] },
  { id: "fly", en: "Fly", cn: "飞行", ability: "dex", penalty: 1, trained: false,
    classes: ["druid", "sorcerer", "wizard"] },
  { id: "handleAnimal", en: "Handle Animal", cn: "驯养动物", ability: "cha", penalty: 0, trained: true,
    classes: ["barbarian", "druid", "fighter", "paladin", "ranger"] },
  { id: "heal", en: "Heal", cn: "医疗", ability: "wis", penalty: 0, trained: false,
    classes: ["cleric", "druid", "paladin", "ranger"] },
  { id: "intimidate", en: "Intimidate", cn: "威吓", ability: "cha", penalty: 0, trained: false,
    classes: ["barbarian", "bard", "fighter", "monk", "ranger", "rogue", "sorcerer"] },
  { id: "knowledgeArcana", en: "Knowledge (Arcana)", cn: "知识（奥秘）", ability: "int", penalty: 0, trained: true,
    classes: ["bard", "cleric", "sorcerer", "wizard"] },
  { id: "knowledgeDungeoneering", en: "Knowledge (Dungeoneering)", cn: "知识（地城）", ability: "int", penalty: 0, trained: true,
    classes: ["bard", "fighter", "ranger", "rogue", "wizard"] },
  { id: "knowledgeEngineering", en: "Knowledge (Engineering)", cn: "知识（工程）", ability: "int", penalty: 0, trained: true,
    classes: ["bard", "fighter", "wizard"] },
  { id: "knowledgeGeography", en: "Knowledge (Geography)", cn: "知识（地理）", ability: "int", penalty: 0, trained: true,
    classes: ["bard", "druid", "ranger", "wizard"] },
  { id: "knowledgeHistory", en: "Knowledge (History)", cn: "知识（历史）", ability: "int", penalty: 0, trained: true,
    classes: ["bard", "cleric", "monk", "wizard"] },
  { id: "knowledgeLocal", en: "Knowledge (Local)", cn: "知识（地方）", ability: "int", penalty: 0, trained: true,
    classes: ["bard", "rogue", "wizard"] },
  { id: "knowledgeNature", en: "Knowledge (Nature)", cn: "知识（自然）", ability: "int", penalty: 0, trained: true,
    classes: ["barbarian", "bard", "druid", "ranger", "wizard"] },
  { id: "knowledgeNobility", en: "Knowledge (Nobility)", cn: "知识（贵族）", ability: "int", penalty: 0, trained: true,
    classes: ["bard", "cleric", "paladin", "wizard"] },
  { id: "knowledgePlanes", en: "Knowledge (Planes)", cn: "知识（位面）", ability: "int", penalty: 0, trained: true,
    classes: ["bard", "cleric", "wizard"] },
  { id: "knowledgeReligion", en: "Knowledge (Religion)", cn: "知识（宗教）", ability: "int", penalty: 0, trained: true,
    classes: ["bard", "cleric", "monk", "paladin", "wizard"] },
  { id: "linguistics", en: "Linguistics", cn: "语言学", ability: "int", penalty: 0, trained: true,
    classes: ["bard", "cleric", "rogue", "wizard"] },
  { id: "perception", en: "Perception", cn: "察觉", ability: "wis", penalty: 0, trained: false,
    classes: ["barbarian", "bard", "druid", "monk", "ranger", "rogue"] },
  { id: "perform", en: "Perform", cn: "表演", ability: "cha", penalty: 0, trained: false,
    classes: ["bard", "monk", "rogue"] },
  { id: "profession", en: "Profession", cn: "专业", ability: "wis", penalty: 0, trained: true,
    classes: ["bard", "cleric", "druid", "fighter", "monk", "paladin", "ranger", "rogue", "sorcerer", "wizard"] },
  { id: "ride", en: "Ride", cn: "骑术", ability: "dex", penalty: 1, trained: false,
    classes: ["barbarian", "druid", "fighter", "monk", "paladin", "ranger"] },
  { id: "senseMotive", en: "Sense Motive", cn: "察言观色", ability: "wis", penalty: 0, trained: false,
    classes: ["bard", "cleric", "monk", "paladin", "rogue"] },
  { id: "sleightOfHand", en: "Sleight of Hand", cn: "巧手", ability: "dex", penalty: 1, trained: true,
    classes: ["bard", "rogue"] },
  { id: "spellcraft", en: "Spellcraft", cn: "法术辨识", ability: "int", penalty: 0, trained: true,
    classes: ["bard", "cleric", "druid", "paladin", "ranger", "sorcerer", "wizard"] },
  { id: "stealth", en: "Stealth", cn: "隐匿", ability: "dex", penalty: 1, trained: false,
    classes: ["bard", "monk", "ranger", "rogue"] },
  { id: "survival", en: "Survival", cn: "生存", ability: "wis", penalty: 0, trained: false,
    classes: ["barbarian", "druid", "fighter", "ranger"] },
  { id: "swim", en: "Swim", cn: "游泳", ability: "str", penalty: 1, trained: false,
    classes: ["barbarian", "druid", "fighter", "monk", "ranger", "rogue"] },
  { id: "useMagicDevice", en: "Use Magic Device", cn: "使用魔法装置", ability: "cha", penalty: 0, trained: true,
    classes: ["bard", "rogue", "sorcerer"] }
];
