import type { Creature, FormData, Mode } from "./contract";

type Category = Creature["category"];
type Size = Creature["size"];
type Tier = 1 | 2 | 3 | 4;
type Mods = readonly [str: number, dex: number, con: number, armor: number];
type SizeLadder<T> = Partial<Record<Size, T>>;
type SizeRules = SizeLadder<readonly [minTier: Tier, mods: Mods]>;
type Attack = FormData["attacks"][number];

const animal: SizeRules = {
  small: [1, [0, 2, 0, 1]],
  medium: [1, [2, 0, 0, 2]],
  tiny: [2, [-2, 4, 0, 1]],
  large: [2, [4, -2, 0, 4]],
  diminutive: [3, [-4, 6, 0, 1]],
  huge: [3, [6, -4, 0, 6]]
};
const magicalBeast: SizeRules = {
  small: [3, [0, 4, 0, 2]],
  medium: [3, [4, 0, 0, 4]],
  tiny: [4, [-2, 8, 0, 3]],
  large: [4, [6, -2, 2, 6]]
};
const plant: SizeRules = {
  small: [1, [0, 0, 2, 2]],
  medium: [1, [2, 0, 2, 2]],
  large: [2, [4, 0, 2, 4]],
  huge: [3, [8, -2, 4, 6]]
};
const alter: SizeRules = {small: [1, [0, 2, 0, 0]], medium: [1, [2, 0, 0, 0]]};

const wild: Partial<Record<Category, {
  mode: "beast" | "elemental" | "plant";
  levels: readonly (readonly [level: number, tier: Tier])[];
}>> = {
  animal: {mode: "beast", levels: [[8, 3], [6, 2], [4, 1]]},
  elemental: {mode: "elemental", levels: [[12, 4], [10, 3], [8, 2], [6, 1]]},
  plant: {mode: "plant", levels: [[12, 3], [10, 2], [8, 1]]}
};

const elements = ["air", "earth", "fire", "water"] as const;
const elementalSizes: SizeLadder<Tier> = {small: 1, medium: 2, large: 3, huge: 4};
// Higher tiers unlock additional sizes; the chosen body determines the benefits.
const elemental: Record<typeof elements[number], readonly Mods[]> = {
  air: [[0, 2, 0, 2], [0, 4, 0, 3], [2, 4, 0, 4], [4, 6, 0, 4]],
  earth: [[2, 0, 0, 4], [4, 0, 0, 5], [6, -2, 2, 6], [8, -2, 4, 6]],
  fire: [[0, 2, 0, 2], [0, 4, 0, 3], [0, 4, 2, 4], [0, 6, 4, 4]],
  water: [[0, 0, 2, 4], [0, 0, 4, 5], [2, -2, 6, 6], [4, -2, 8, 6]]
};

const dragonSizes: SizeLadder<Tier> = {medium: 1, large: 2, huge: 3};
const coreDragon = /^(?:(?:young|adult|ancient) )?(?:black|blue|green|red|white|brass|bronze|copper|gold|silver) dragon$/i;
type DragonAttack = readonly [name: Attack["name"], type: Attack["type"], number: number, secondary: boolean];
// The contract stores one damage type even when a natural attack qualifies as several.
const dragonAttackTypes: readonly DragonAttack[] = [
  ["bite", "piercing", 1, false], ["claw", "slashing", 2, false],
  ["wing", "bludgeoning", 2, true], ["tail slap", "bludgeoning", 1, true]
];
const dragon: readonly {
  mods: Mods; senses: readonly string[]; dice: readonly (readonly [count: number, faces: Attack["faces"]])[];
}[] = [
  {mods: [4, 0, 2, 4], senses: ["darkvision 60 ft"], dice: [[1, 8], [1, 6], [1, 4]]},
  {mods: [6, 0, 4, 6], senses: ["darkvision 60 ft"], dice: [[2, 6], [1, 8], [1, 6], [1, 8]]},
  {mods: [10, 0, 8, 8], senses: ["blindsense 60 ft", "darkvision 120 ft"], dice: [[2, 8], [2, 6], [1, 8], [2, 6]]}
];

type RangedSense = "darkvision" | "blindsense" | "tremorsense";
type SenseLimits = Partial<Record<RangedSense, number>> & {"low-light vision": true; scent?: true};
const plantSenses: SenseLimits = {darkvision: 60, "low-light vision": true};
const basicSenses: SenseLimits = {...plantSenses, scent: true};
const beastSenses: Record<Tier, SenseLimits> = {
  1: basicSenses, 2: basicSenses,
  3: {...basicSenses, blindsense: 30},
  4: {...basicSenses, blindsense: 60, darkvision: 90, tremorsense: 60}
};

function selectSenses(senses: readonly string[], limits: SenseLimits): string[] {
  return [...new Set(senses.flatMap(raw => {
    const sense = raw.toLowerCase();
    if (sense === "low-light vision" || sense === "scent") return limits[sense] ? [sense] : [];
    const match = /^(darkvision|blindsense|tremorsense) ([1-9]\d*)(?: ft| feet)?$/.exec(sense);
    if (!match) return [];
    const cap = limits[match[1] as RangedSense];
    return cap === undefined ? [] : [`${match[1]} ${Math.min(cap, Number(match[2]))} ft`];
  }))];
}

/** Projects core polymorph rules onto the contract's combat fields, not a full stat block. */
export function shapeFor(c: Creature, mode: Mode, tier: number): FormData | undefined {
  if (!Number.isInteger(tier) || tier < 1) return;
  const movement=c.entry?.record.speed;
  if ((c.aquatic || !c.speed && c.category!=="plant") && !movement?.swim && !movement?.fly) return;
  if (mode === "wild") {
    if (tier > 20) return;
    const rule = wild[c.category];
    const level = rule?.levels.find(([min]) => tier >= min);
    return rule && level ? shapeFor(c, rule.mode, level[1]) : undefined;
  }
  if (tier > 4) return;
  if (c.entry && (c.entry.mode!==mode || tier<c.entry.level)) return;
  const rank = tier as Tier;
  const speed=c.speed || (c.category==="plant"?5:Math.min(movement?.swim??0,rank*30));
  const build = ([str, dex, con, armor]: Mods, senses: string[], attacks = c.attacks, meld = true) =>
    // The assumed body's attacks do not grant its feats or special attacks.
    ({str, dex, con, armor, speed, senses, attacks: attacks.map(({ability,trip,...attack}) => attack), meld,
      shape:c.shape??(c.category==="animal"?"long" as const:"tall" as const),
      ...(c.category==="plant" && c.size==="medium" && {conType:"enhancement" as const})});

  if (mode === "elemental") {
    const minimum = elementalSizes[c.size];
    if (c.category !== "elemental" || !minimum || rank < minimum) return;
    // An elemental subtype alone also matches non-core forms such as lightning elementals.
    const kind = elements.find(e => c.name.toLowerCase() === `${c.size} ${e} elemental` && c.subtypes.includes(e));
    if (!kind) return;
    const form=build(elemental[kind][minimum - 1], ["darkvision 60 ft"]);
    if (kind==="air") form.speed=minimum===4?120:60;
    return form;
  }
  if (mode === "dragon") {
    const minimum = dragonSizes[c.size];
    if (c.category !== "dragon" || !minimum || rank < minimum || rank > 3 || !coreDragon.test(c.name)) return;
    const {mods, senses, dice} = dragon[minimum - 1];
    const attacks = dice.map(([count, faces], i) => {
      const [name, type, number, secondary] = dragonAttackTypes[i];
      return {name, type, number, secondary, count, faces};
    });
    return build(mods, [...senses], attacks);
  }
  if (mode === "beast") {
    const rule = c.category === "animal" ? animal[c.size] : c.category === "magical-beast" ? magicalBeast[c.size] : undefined;
    if (rule && rank >= rule[0]) return build(rule[1], selectSenses(c.senses, beastSenses[rank]));
  } else if (mode === "plant" && c.category === "plant" && rank <= 3) {
    const rule = plant[c.size];
    if (rule && rank >= rule[0]) return build(rule[1], selectSenses(c.senses, plantSenses));
  } else if (mode === "alter" && (c.category === "humanoid" || c.category === "giant") && rank === 1) {
    const rule = alter[c.size];
    if (rule) return build(rule[1], selectSenses(c.senses, basicSenses), c.attacks, false);
  }
}
