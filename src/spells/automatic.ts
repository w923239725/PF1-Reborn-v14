import type { Recipes, Scale } from "./schema";

const enhancement: Scale = { per: 4, min: 1, cap: 5 };
const inspiration = ["attack", "save", "skill"] as const;

export const automatic = {
  // Timed bonuses.
  barkskin: {
    kind: "auto", target: "one", duration: "10min/level",
    modifiers: [{ stats: ["ac"], type: "naturalEnhancement", value: { per: 3, offset: -3, base: 2, min: 2, cap: 5 } }],
    en: "Enhance natural armor, not touch defense.", zh: "增强天生护甲，不计入接触防御。"
  },
  "divine-favor": {
    kind: "auto", target: "self", duration: 10,
    modifiers: [{ stats: ["attack", "damage"], type: "luck", value: { per: 3, min: 1, cap: 3 } }],
    en: "Luck on attacks and physical damage.", zh: "自身攻击及物理伤害获得幸运加值。"
  },
  longstrider: {
    kind: "auto", target: "self", duration: "hour/level",
    modifiers: [{ stats: ["speed"], type: "enhancement", value: 10 }],
    en: "Improve land speed by 10 ft.", zh: "地面速度获得 10 尺增强加值。"
  },
  "mage-armor": {
    kind: "auto", target: "one", duration: "hour/level",
    modifiers: [{ stats: ["ac"], type: "armor", value: 4 }],
    en: "Force armor; use the better armor bonus.", zh: "力场护甲；同类护甲加值取高。"
  },
  heroism: {
    kind: "auto", target: "one", duration: "10min/level",
    modifiers: [{ stats: [...inspiration], type: "morale", value: 2 }],
    en: "Morale on attacks, saves and skills.", zh: "攻击、豁免和技能获得士气加值。"
  },
  "greater-heroism": {
    kind: "auto", target: "one", duration: "minute/level",
    modifiers: [{ stats: [...inspiration], type: "morale", value: 4 },
      { stats: ["fearImmunity"], type: "immunity", value: 1 },
      { stats: ["temp"], type: "heroic", value: { per: 1, cap: 20 } }],
    en: "Morale, temporary HP and fear immunity.", zh: "士气强化、临时生命和恐惧免疫。"
  },
  "good-hope": {
    kind: "auto", target: "many", duration: "minute/level", region: true,
    modifiers: [{ stats: [...inspiration, "damage"], type: "morale", value: 2 }],
    en: "Morale affects attacks, physical damage, skills and saves.", zh: "群体士气强化攻击、物理伤害、技能与豁免。"
  },
  prayer: {
    kind: "auto", target: "many", duration: "round/level", sr: true, region: true,
    modifiers: [
      { stats: [...inspiration, "damage"], type: "luck", value: 1, filter: "ally" },
      { stats: [...inspiration, "damage"], type: "luck", value: -1, filter: "enemy" }
    ],
    en: "Separate friendly and hostile modifiers. Check neutral targets manually.",
    zh: "友方获得幸运加值，敌方受减值；中立目标由 GM 指定立场。"
  },
  "shield-of-faith": {
    kind: "auto", target: "one", duration: "minute/level",
    modifiers: [{ stats: ["ac"], type: "deflection", value: { base: 2, per: 6, cap: 5 } }],
    en: "Scaling deflection, including touch defense.", zh: "随等级成长的偏斜加值，计入接触防御。"
  },
  shield: {
    kind: "auto", target: "self", duration: "minute/level",
    modifiers: [{ stats: ["ac"], type: "shield", value: 4 }, { stats: ["missileImmunity"], type: "immunity", value: 1 }],
    en: "Shield defense and immunity to force missiles.", zh: "盾牌防御并免疫魔法飞弹。"
  },
  // Attack profile, pools and conditional effects.
  "greater-magic-fang": {
    kind: "auto", target: "one", duration: "hour/level",
    modifiers: [{ stats: ["attack", "damage"], type: "enhancement", value: enhancement, filter: "natural" }],
    en: "Enhance the chosen natural attack profile.", zh: "增强选定的天生攻击方案；全体 +1 变体手裁。"
  },
  "greater-magic-weapon": {
    kind: "auto", target: "one", duration: "hour/level",
    modifiers: [{ stats: ["attack", "damage"], type: "enhancement", value: enhancement }],
    en: "Enhance the recipient’s current attack profile.", zh: "增强受术者当前攻击方案。"
  },
  "magic-vestment": {
    kind: "auto", target: "one", duration: "hour/level",
    modifiers: [{ stats: ["ac"], type: "armorEnhancement", value: enhancement }],
    en: "Enhance one armor or shield, choosing the higher net gain. No touch AC bonus.",
    zh: "只增强一件甲或盾，同穿时取净增较高的一件，不影响接触防御。"
  },
  "gravity-bow": {
    kind: "auto", target: "self", duration: "minute/level",
    modifiers: [{ stats: ["size"], type: "effectiveSize", value: 1, filter: "bow" }],
    en: "Increase bow damage by one size step.", zh: "弓类攻击的伤害骰提高一档。"
  },
  "lead-blades": {
    kind: "auto", target: "self", duration: "minute/level",
    modifiers: [{ stats: ["size"], type: "effectiveSize", value: 1, filter: "melee" }],
    en: "Increase melee damage by one size step.", zh: "近战方案的基础伤害骰提高一档。"
  },
  "strong-jaw": {
    kind: "auto", target: "one", duration: "minute/level",
    modifiers: [{ stats: ["size"], type: "effectiveSize", value: 2, filter: "natural" }],
    en: "Raise natural attack damage by two steps.", zh: "天生攻击的伤害骰提高两档，超大型特例手裁。"
  },
  "aspect-of-the-falcon": {
    kind: "auto", target: "self", duration: "minute/level",
    modifiers: [{ stats: ["perception"], type: "competence", value: 3 },
      { stats: ["attack"], type: "competence", value: 1, filter: "ranged" },
      { stats: ["critical"], type: "aspect", value: 1, filter: "bow" }],
    en: "Improve Perception and ranged accuracy; bow threat 19–20, ×3.", zh: "察觉与远程攻击强化；弓类重击范围 19–20，三倍。"
  },
  "instant-enemy": {
    kind: "auto", target: "one", duration: "minute/level", action: "swift",
    modifiers: [{ stats: ["attack", "damage", "skill"], type: "favored", value: 1, filter: "marked" }],
    en: "Apply the caster’s configured favored bonus against this target only.", zh: "只对该敌人应用施法者设置的最高宿敌加值。"
  },
  "protection-from-energy": {
    kind: "auto", target: "one", duration: "10min/level", chooseEnergy: true,
    modifiers: [{ stats: ["absorb"], type: "absorption", value: { per: 1, cap: 120, factor: 12 } }],
    en: "Consume a finite energy pool before applying resistance.", zh: "选定元素；优先消耗有限吸收池，再算抗力。"
  },
  "divine-power": {
    kind: "auto", target: "self", duration: "round/level",
    modifiers: [{ stats: ["attack", "damage", "strength"], type: "luck", value: { per: 3, min: 1, cap: 6 } },
      { stats: ["temp"], type: "divine", value: { per: 1, cap: 20 } },
      { stats: ["extraAttack"], type: "extra", value: 1 }],
    en: "Luck, temporary HP and a non-stacking extra strike.", zh: "幸运攻伤、临时生命和一次不叠加的额外攻击。"
  },
  guidance: {
    kind: "auto", target: "one", duration: 10,
    modifiers: [{ stats: ["guidance"], type: "competence", value: 1 }],
    en: "Use once on the next eligible attack, save or skill check.", zh: "下一次适用的攻击、豁免或技能检定获得一次表现加值。"
  },
  // Instant healing, damage and rays.
  heal: {
    kind: "auto", target: "one", duration: 0, healing: { per: 1, factor: 10, cap: 150 },
    cleanse: true, undead: true, save: "will", check: "half",
    en: "Restore HP and clear supported ailments. Against undead, cannot reduce below 1 HP.",
    zh: "治疗并解除已支持的异常；对不死目标最多降至 1 点生命。"
  },
  "flame-strike": {
    kind: "auto", target: "many", duration: 0, damage: "split", dice: { count: { per: 1, cap: 15 }, faces: 6 },
    save: "ref", check: "half", sr: true,
    en: "Split after Reflex; only the fire portion meets fire defenses.", zh: "反射后拆分，只有火焰段受到火抗与免疫影响。"
  },
  "magic-missile": {
    kind: "auto", target: "many", duration: 0, damage: "force", missiles: true, sr: true,
    dice: { count: { per: 2, offset: 1, cap: 5 }, faces: 4 },
    en: "Allocate one or more missiles to each recipient. Check SR once per target.", zh: "每个目标至少一弹，每弹另加 1；每个目标只过一次法抗。"
  },
  enervation: {
    kind: "auto", target: "one", duration: "hour/level", touch: true, sr: true, damage: "negative",
    dice: { count: 1, faces: 4 },
    en: "Ranged touch inflicts temporary negative levels. Undead gain temporary HP instead.", zh: "远程接触命中后获得临时负向等级；不死生物改获临时生命。"
  },
  "ear-piercing-scream": {
    kind: "auto", target: "one", duration: 1, save: "fort", check: "half", sr: true,
    dice: { count: { per: 2, min: 1, cap: 5 }, faces: 6 }, damage: "sonic",
    modifiers: [{ stats: ["dazed"], type: "condition", value: 1 }],
    en: "Fortitude halves sonic damage and prevents daze.", zh: "强韧成功音波减半并免除一轮晕眩。"
  },
  disintegrate: {
    kind: "auto", target: "one", duration: 0, touch: true, sr: true, save: "fort", check: "partial",
    damage: "untyped", dice: { count: { per: 1, factor: 2, cap: 40 }, faces: 6 }, successDice: { count: 5, faces: 6 },
    en: "Ranged touch against a creature; Fortitude replaces the damage with 5d6. Objects are manual.",
    zh: "生物目标远程接触；强韧成功另用 5d6，物体与解离后果手裁。"
  }
} satisfies Recipes;
