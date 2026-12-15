import type { Recipes } from "./schema";

export const pilot = {
  "cure-light-wounds": {
    kind: "auto", target: "one", duration: 0, healing: "dice", undead: true, save: "will", check: "half",
    dice: { count: 1, faces: 8, bonus: { per: 1, cap: 5 } },
    en: "Restore HP to a willing living target. Undead instead take positive energy damage.",
    zh: "治疗自愿活物；对不死目标改为正能量伤害。"
  },
  "resist-energy": {
    kind: "auto", target: "one", duration: "10min/level", chooseEnergy: true,
    modifiers: [{ stats: ["resist"], type: "resistance", value: { steps: [[1, 10], [7, 20], [11, 30]] } }],
    en: "Choose one energy type. Resistance applies once to each hit.", zh: "选一种能量，每次受击分别抵抗。"
  },
  haste: {
    kind: "auto", target: "many", duration: "round/level", counter: "slow",
    modifiers: [
      { stats: ["attack"], type: "haste", value: 1 }, { stats: ["ac", "ref"], type: "dodge", value: 1 },
      { stats: ["speed"], type: "enhancement", value: 30 }, { stats: ["extraAttack"], type: "extra", value: 1 }
    ],
    en: "Faster movement and an extra full-attack strike at top bonus.", zh: "提高移速；完整攻击多一次最高加值攻击。"
  },
  slow: {
    kind: "auto", target: "many", duration: "round/level", save: "will", check: "negate", sr: true, counter: "haste",
    modifiers: [{ stats: ["ac", "attack", "ref"], type: "slow", value: -1 }, { stats: ["staggered", "halfSpeed"], type: "slow", value: 1 }],
    en: "Will negates. Restricts actions and halves speed.", zh: "意志成功无效，否则限制行动并减半速度。"
  },
  bless: {
    kind: "auto", target: "many", duration: "minute/level", region: true,
    modifiers: [{ stats: ["attack", "fearSave"], type: "morale", value: 1, filter: "ally" }],
    en: "Morale bonus to attacks and saves against fear.", zh: "友方攻击与抗恐惧豁免获得士气加值。"
  },
  fireball: {
    kind: "auto", target: "many", duration: 0, save: "ref", check: "half", sr: true,
    dice: { count: { per: 1, cap: 10 }, faces: 6 }, damage: "fire",
    en: "Shared fire damage; each target checks resistance and Reflex separately.", zh: "共用火焰伤害骰，逐目标结算法抗与反射减半。"
  },
  "dispel-magic": {
    kind: "assist", aid: "check", duration: 0, roll: "1d20 + @cl",
    en: "Select the opposing effect; compare against 11 + its caster level.", zh: "指定效果，检定对抗 11 加原施法等级；由 GM 决定解除项。"
  },
  grease: {
    kind: "assist", aid: "region", duration: "minute/level", save: "ref", onFailedSave:"prone",
    en: "Mark the slippery area. Review Reflex and balance before applying prone.", zh: "选择油滑区域，辅助反射检定；平衡及倒地由 GM 确认。"
  },
  "detect-magic": { kind: "record", duration: "concentration",
    en: "Concentrate up to one minute per level. The GM reveals auras.", zh: "专注至多每级一分钟，由 GM 揭示灵光。" },
  "freedom-of-movement": { kind: "record", duration: "10min/level",
    en: "Track the duration; GM resolves restraints and exceptions.", zh: "记录持续时间，由 GM 处理束缚和移动特例。" },
  "silent-image": { kind: "manual", duration: "concentration",
    en: "Visual illusion. The GM adjudicates perception and interaction.", zh: "视觉幻象，互动与识破完全手裁。" },
  wish: { kind: "manual", duration: "manual",
    en: "Record expenditure only. Agree on wording and scope with the GM.", zh: "只记消耗。愿望措辞和结果由 GM 裁定。" }
} satisfies Recipes;
