import type { Recipes } from "./schema";

export const assisted = {
  "greater-dispel-magic": {
    kind: "assist", aid: "check", action: "standard", duration: 0, radius: 20, roll: "1d20 + @cl",
    en: "Choose targeted, 20-ft. burst, or counterspell. Reuse one check against 11 + each effect's caster level (curse DC for a targeted curse); highest effects first, up to one removal per four caster levels on a single target. In a burst, check each target, skip magic items, and distinguish effects originating inside from overlaps.",
    zh: "先选单体、20 尺爆发或反制。同一次检定对抗各效果的施法者等级加 11；针对诅咒则用诅咒 DC。单体从高等级效果查起，每四个施法者等级最多解除一个；区域内逐个目标核对，跳过魔法物品，并区分效果源在区域内还是仅与其重叠。"
  },
  glitterdust: {
    kind: "assist", aid: "region", action: "standard", duration: "round/level", radius: 10, save: "will", condition: "blind", onFailedSave:"blind",
    en: "Select creatures and objects in the spread when cast. Outline even invisible subjects and give coated creatures −40 Stealth regardless of the save. Blinded creatures retry Will at the end of each of their turns; success clears only blindness.",
    zh: "圈出施法时扩散范围内的生物和物体。即使通过豁免，尘粉仍会勾勒隐形目标，并使沾粉生物的隐匿检定受 −40。只有意志失败才标记目盲，受影响者每回合结束可重投解除目盲。"
  },
  "lesser-restoration": {
    kind: "assist", aid: "roll", action: "manual", duration: 0, save: "will", sr: true, roll: "1d4",
    en: "Allow three rounds to cast. For one ability, remove a magical penalty or roll to heal ability damage, never drain. Also remove fatigue or reduce exhaustion to fatigue. The defenses are harmless.",
    zh: "手动处理三轮施法。选一项属性，解除降低它的魔法效果，或掷骰治疗属性伤害，不恢复属性抽离。另外清除疲乏，或把力竭降为疲乏；豁免和法抗均为无害项。"
  },
  "mirror-image": {
    kind: "assist", aid: "roll", action: "standard", duration: "minute/level", roll: "1d4",
    en: "Track the roll plus one image per three caster levels, capped at eight total. If the attacker sees the images, randomly assign a hit to caster or image; a miss by at most 5 deletes one image. Area effects and effects without attack rolls bypass the images.",
    zh: "镜像数为骰值加每三级一个，合计最多八个。攻击者看得见镜像时，命中后随机判定击中本体还是镜像；只差 5 点以内未命中也消耗一像。范围效果和无需攻击检定的效果不受影响。"
  },
  "dimension-door": {
    kind: "assist", aid: "choice", action: "standard", duration: 0, save: "will", sr: true,
    en: "Confirm a destination within long range and a chain of contact with willing passengers (one Medium equivalent per three caster levels). Use Will and SR only for objects where applicable. Resolve occupied destinations and shunting, then bar caster actions until their next turn.",
    zh: "确认远距内的落点与同行者的接触链，每三级可带一名中型等量的自愿乘员。只在适用的物品上检定意志和法抗。由 GM 处理被占落点及弹离，施法者到下回合前不能再行动。"
  },
  "protection-from-evil": {
    kind: "assist", aid: "choice", action: "standard", duration: "minute/level", save: "will",
    en: "Mark +2 deflection AC and resistance on saves against evil sources. Against eligible evil control, retry the original save at +2 morale to suspend it; block new control. Check an evil summoned creature's SR, not the warded target's, before blocking contact; attacking it can break the ward against contact.",
    zh: "对邪恶来源的攻击与效果分别记 +2 偏斜 AC、+2 抗力豁免。邪恶来源的适用控制按原 DC 加 2 士气重投，成功则暂时压制；新的控制直接阻止。阻止邪恶召唤物接触前查召唤物、而非受保护者的法抗；主动攻击可使接触防护失效。"
  },
  invisibility: {
    kind: "assist", aid: "choice", action: "standard", duration: "minute/level", save: "will", sr: true,
    en: "Mark the subject and carried gear invisible, not silent; items set down reappear. Handle detection and concealment manually. End the spell when the subject attacks a creature, including a spell that directly affects foes.",
    zh: "手动记录目标及随身装备隐形而非静音，放下的装备会显形。由 GM 判定定位和隐蔽；目标攻击生物（含直接作用于敌人的法术）时结束隐形。"
  },
  "greater-invisibility": {
    kind: "assist", aid: "choice", action: "standard", duration: "round/level", save: "will", sr: true,
    en: "Mark the caster or touched creature invisible and adjudicate each observer's detection and miss chance. Attacking does not remove this marker.",
    zh: "在施法者或所触生物身上记隐形；按观察者分别判定能否定位、攻击失手率等。攻击不会提前结束此效果。"
  },
  "heightened-awareness": {
    kind: "assist", aid: "choice", action: "standard", duration: "10min/level",
    en: "While active, grant +2 competence to Perception and trained Knowledge checks. Before rolling initiative, the caster can end the spell for +4 to that initiative roll.",
    zh: "生效时察觉和受训的知识检定获得 +2 表现加值。掷先攻前可选择消耗此效果，本次先攻改获 +4，并清除原计时。"
  },
  "liberating-command": {
    kind: "assist", aid: "check", action: "immediate", duration: 0, save: "will", sr: true,
    en: "If Escape Artist can defeat the restraint and the target has an immediate action, let it roll now at the normal DC. Add a competence bonus of twice caster level (max +20); this does not remove paralysis or other ineligible effects.",
    zh: "束缚必须可用脱逃术挣脱，且受束缚者有可用的直觉动作，才立刻按原 DC 检定。表现加值为施法者等级两倍、最多 +20；麻痹等不适用效果不解除。"
  },

  entangle: {
    kind: "assist", aid: "region", action: "standard", duration: "minute/level", radius: 40, save: "ref",
    en: "Link the plant-covered spread as difficult terrain. Check Reflex on casting, entry, and at the end of the caster's turn for creatures still in the area that are not entangled. Failed entrants stop; an entangled creature can try Strength or Escape Artist against spell DC as a move action.",
    zh: "将有植物的扩散区关联为困难地形；施放、进入及施法者回合结束时仍在其中且未被纠缠者，都查反射。进入时失败便停步并记纠缠；已纠缠者可用移动动作投力量或脱逃术，对抗法术 DC。"
  },
  "air-walk": {
    kind: "assist", aid: "choice", action: "standard", duration: "10min/level", sr: true,
    en: "Track altitude for the touched creature, Gargantuan or smaller. It walks on air; climbs or descents of up to 45° cost double movement. Adjudicate strong wind and the slow descent on expiry (60 ft. per round for 1d6 rounds).",
    zh: "为接触的超巨型或更小生物记录高度，允许踏空行走；升降角最多 45°，沿坡移动耗费加倍。手动处理强风和到期缓降（每轮 60 尺，持续 1d6 轮）。"
  },
  fly: {
    kind: "assist", aid: "choice", action: "standard", duration: "minute/level", save: "will", sr: true,
    en: "Assign good maneuverability and fly speed 60 ft. (40 ft. in medium/heavy armor or load). Track altitude and Fly checks with half caster level as a bonus. On expiry, allow 60 ft. of descent per round for 1d6 rounds; distinguish dispelling from antimagic.",
    zh: "飞行速度记 60 尺，中重甲或中重载改为 40 尺，机动性良好。手记高度，飞行检定加一半施法者等级。正常到期每轮缓降 60 尺、共 1d6 轮；驱散与反魔法分别裁定。"
  },
  "spike-growth": {
    kind: "assist", aid: "region", action: "standard", duration: "hour/level", save: "ref", sr: true, roll: "1d4",
    en: "Link one 20-ft. square of suitable ground per caster level. After SR, roll piercing damage per 5 ft. traveled on foot. Anyone damaged must save or halve land speed for 24 hours; a cure spell or successful wound treatment can end that penalty.",
    zh: "每级选一个合适地面的 20 尺方区。先查法抗，徒步每走 5 尺掷一次穿刺伤害；受伤才投反射，失败则陆速减半 24 小时。治疗法术或成功处理伤口可提前清除减速。"
  },
  "black-tentacles": {
    kind: "assist", aid: "region", action: "standard", duration: "round/level", radius: 20, roll: "1d20 + @cl + 5",
    en: "Use difficult terrain. Compare one shared grapple roll to each CMD on casting and at the start of the caster's turns; check entrants too. Add another +5 against already grappled targets, and apply 1d6+4 damage on success. The tentacles neither move nor pin targets.",
    zh: "区域内为困难地形。施放时及施法者回合开始，用同一个擒抱结果逐一对抗 CMD；进入者也要检定。对已被触手擒抱者再加 5，成功造成 1d6+4 伤害。触手不能拖动或压制目标。"
  },
  "stinking-cloud": {
    kind: "assist", aid: "region", action: "standard", duration: "round/level", radius: 20, save: "fort", roll: "1d4 + 1",
    en: "Link the cloud and handle concealment. Exposed living creatures that fail Fortitude become nauseated, not sickened; apply poison immunity as appropriate. Recheck successful creatures still inside on the caster's turn, and roll lingering nausea separately for each affected creature on departure.",
    zh: "关联毒雾并裁定隐蔽。暴露的活物强韧失败时记反胃而非恶心，须核对毒素免疫。通过后若仍留在雾中，在施法者回合重投；已反胃者离开时逐个掷骰记剩余轮数。"
  },
  "emergency-force-sphere": {
    kind: "assist", aid: "region", action: "immediate", duration: "round/level", radius: 5,
    en: "Confirm the immediate-action window, then link a hemisphere centered on the caster. Adjudicate line of effect and trapped occupants; track hardness 20 and 10 HP per caster level. Check what happens to piled debris when the dome falls.",
    zh: "先确认可插入直觉动作的时点，再关联以施法者为中心的半球。由 GM 判断效果线与罩内成员；穹顶硬度 20、每级 10 HP。罩子消失时另判堆积物是否坍落。"
  },
  silence: {
    kind: "assist", aid: "region", action: "manual", duration: "round/level", radius: 20, save: "will", sr: true,
    en: "Allow one round to cast. Center the silence on a point, object, or creature; move it with a mobile anchor. Check Will and SR only for an unwilling creature or protected object used as the anchor. Within the field block sound, verbal casting, and sonic or language-dependent effects.",
    zh: "手动处理一轮施法。以地点、物品或生物为中心，锚点可移动则静音区跟随。不情愿的生物或享有防护的物品作为锚点时才查意志与法抗。区内无声，禁止言语成分，也阻挡音波和依赖语言的效果。"
  },
  web: {
    kind: "assist", aid: "region", action: "standard", duration: "10min/level", radius: 20, save: "ref",
    en: "Require opposed solid anchors. At casting, failed Reflex means grappled. Thereafter use CMB or Escape Artist vs. spell DC to escape as a standard action or move through the difficult terrain; adjudicate cover and burning squares.",
    zh: "两侧要有相对的牢固锚点。施法时反射失败者被擒抱；此后按法术 DC 投战技或脱逃术，用标准动作挣脱，或随移动检定穿过困难地形。掩护和燃烧方格由 GM 处理。"
  },
  "sleet-storm": {
    kind: "assist", aid: "region", action: "standard", duration: "round/level", radius: 40, condition: "prone",
    en: "Use a 20-ft.-high cylinder and block all sight, including darkvision. Movement on the ice needs DC 10 Acrobatics at half speed; failure stops movement that round and a miss by at least 5 also means prone. There is no save.",
    zh: "关联 20 尺高的雪雨柱，阻断视线（包括黑暗视觉）。冰面以半速移动并投 DC 10 特技；失败本轮不能移动，差至少 5 点再标倒地。此处不投豁免。"
  },

  "burst-of-radiance": {
    kind: "assist", aid: "region", action: "standard", duration: "manual", radius: 10, save: "ref", sr: true, roll: "1d4", condition: "blind",
    en: "Select creatures in the flash and check SR. Set each affected creature's timer from the 1d4 duration roll: blind on failed Reflex, dazzled otherwise. Roll damage separately for evil creatures (1d4 per caster level, max 5d4); Reflex does not reduce it.",
    zh: "选中闪光范围内生物并先查法抗。给受影响者手填 1d4 轮：反射失败记目盲，成功记目眩。邪恶者另受每级 1d4、最多 5d4 的伤害，这部分不因反射成功而减少。"
  },
  "overland-flight": {
    kind: "assist", aid: "choice", action: "standard", duration: "hour/level", save: "will", sr: true,
    en: "Track self-only flight at 40 ft., or 30 ft. in medium/heavy armor or load, with good maneuverability and half caster level on Fly checks. Use fly's descent rules; overland hustling deals no nonlethal damage, but forced marches still require checks.",
    zh: "仅给施法者记飞行，通常 40 尺，中重甲或中重载 30 尺；机动性良好，飞行检定加一半施法者等级。到期按飞行术缓降；长途疾行不受非致命伤害，强行军仍须检定。"
  },
  "break-enchantment": {
    kind: "assist", aid: "check", action: "manual", duration: 0, roll: "1d20",
    en: "Allow one minute to cast. Check each eligible enchantment, transmutation, or curse: add caster level (max +15) vs. 11 + source caster level, or the cursed item's curse DC. Check the 5th-level limit for otherwise non-dispellable spells; free victims without cleansing permanent items.",
    zh: "手动处理一分钟施法。逐个核对可解除的附魔、变化或诅咒：骰值加施法者等级（至多 +15），对抗来源施法者等级加 11；诅咒物品改用诅咒 DC。其他方式不能驱除的法术受五环上限，永久物品只解除对受害者的影响。"
  },
  "burst-of-speed": {
    kind: "assist", aid: "choice", action: "swift", duration: "manual",
    en: "Set the effect to end on this turn, not next round. Add 20 ft. of speed (10 ft. in medium/heavy armor), suppress only movement-triggered opportunity attacks, and permit passing through larger creatures but not ending in an occupied space.",
    zh: "手动设为本回合结束即失效。速度加 20 尺（中重甲加 10 尺），只免除移动引发的借机；能穿过比自己体型大的生物占地，但不能停在被占格。"
  },
  "remove-curse": {
    kind: "assist", aid: "check", action: "standard", duration: 0, save: "will", sr: true, roll: "1d20 + @cl",
    en: "Identify the curses on the touched subject. After any harmless defenses, check against each curse DC on a creature and remove only successes. For a cursed weapon, shield, or armor, a successful check permits removal rather than cleansing the item.",
    zh: "列出接触目标身上的诅咒；先处理适用的无害豁免与法抗。生物身上的诅咒逐条对抗各自 DC，只清除检定成功的项。受诅咒武器、盾或护甲只能成功解下，不能据此净化物品。"
  },
  "heros-defiance": {
    kind: "assist", aid: "roll", action: "immediate", duration: 0, roll: "1d6",
    en: "Interrupt just before the paladin would reach 0 HP or less. Spend one lay on hands use and add the roll to normal self-healing. Resolve the triggering loss; the paladin stays up if the result exceeds 0 HP.",
    zh: "将降至 0 HP 或更低之前才可插入。消耗一次圣疗，把额外骰值加进正常自疗；结算引发此施法的损失后，仍高于 0 HP 才不会倒下。"
  },
  "blessing-of-fervor": {
    kind: "assist", aid: "choice", action: "standard", duration: "round/level", save: "fort", sr: true,
    en: "At each affected ally's turn start, pick one: +30 ft. speed, safe swift stand, one extra full-attack strike at highest bonus, +2 attacks and +2 dodge AC/Reflex, or free Enlarge/Extend/Silent/Still on one spell of 2nd level or less. Do not stack with haste.",
    zh: "每名受益者轮初选一项：移速 +30 尺、迅捷安全起身、完整攻击用最高加值多打一次、攻击 +2 且 AC/反射获 +2 闪避，或给一个二环以下（含二环）法术免费选增远、延时、默发、定发之一。不与加速术叠加。"
  },
  grace: {
    kind: "assist", aid: "choice", action: "swift", duration: "manual",
    en: "End the marker at the end of this turn. Ignore opportunity attacks caused by the caster's movement only; leave all other provoking actions unchanged.",
    zh: "手动设为当前回合结束时撤标。只略过施法者因移动引发的借机攻击，其他会引发借机的动作照常处理。"
  },
  "holy-sword": {
    kind: "assist", aid: "region", action: "standard", duration: "round/level", radius: 10,
    en: "Mark a touched non-artifact melee weapon as +5 holy, replacing existing magical weapon properties. Link its magic circle against evil and adjudicate warded creatures as it moves. End the spell one round after the weapon leaves the caster's hand.",
    zh: "所触非神器近战武器暂记为 +5 神圣，原有魔法武器属性暂停。关联其反邪恶法阵，由 GM 随武器位置判定受保护者。武器离手一轮后全术结束。"
  },
  "breath-of-life": {
    kind: "assist", aid: "roll", action: "standard", duration: 0, save: "will", sr: true, roll: "5d8",
    en: "Add caster level (max +25) to healing. Revive only if death was within one round, not from a death effect, and healed HP is above minus Constitution; stabilize and log a one-day negative level. Undead instead take damage, Will half.",
    zh: "骰值加施法者等级（至多 +25）。死去不超过一轮且不是死于即死效果的目标，治疗后 HP 若高于负体质值则复活并稳定，另记一天负向等级。对不死生物改为伤害，意志成功减半。"
  },

  "wall-of-thorns": {
    kind: "assist", aid: "region", action: "standard", duration: "10min/level",
    en: "Link the shaped wall (one 10-ft. cube per caster level). On creation or attempted passage, deal 25 minus AC as piercing, ignoring Dex and dodge bonuses, minimum 0. A full-round Strength check moves 5 ft. per full 5 above 20, capped by land speed; exempt creatures that pass through overgrowth unhindered.",
    zh: "关联自定形状的墙，每级一个 10 尺立方。墙内起始或尝试穿越时，造成 25 减 AC 的穿刺伤害，不计敏捷和闪避加值，最低 0。整轮力量检定每超过 20 满 5 点走 5 尺，不超陆速；能无碍穿行植物者例外。"
  },
  "bless-weapon": {
    kind: "assist", aid: "choice", action: "standard", duration: "minute/level",
    en: "Mark the weapon good-aligned and treat it as +1 only for DR and incorporeal interactions against evil foes. Confirm critical threats against evil unless the weapon already has a magical critical effect. Treat each arrow or bolt separately from its launcher.",
    zh: "武器暂记为善良阵营；对邪恶目标跨越减伤或打击虚体时按 +1 处理，不加命中或伤害。对邪恶的重击威胁直接确认，但已有魔法重击特性的武器例外。弓弩不会把祝福传给箭矢。"
  },
  "faerie-fire": {
    kind: "assist", aid: "region", action: "standard", duration: "minute/level", radius: 5, sr: true,
    en: "Select creatures and objects in the burst, then mark subjects the spell affects. Apply −20 Stealth and ignore concealment from invisibility, blur, displacement or ordinary darkness against those subjects; 2nd-level or higher magical darkness still works.",
    zh: "选施放时爆发范围内的生物和物品，查法抗后仅标记被照亮者。其隐匿 −20，隐形、模糊、移位或普通黑暗不再给其隐蔽；二环或更高的魔法黑暗照常有效。"
  },
  "paladins-sacrifice": {
    kind: "assist", aid: "choice", action: "immediate", duration: 0, save: "fort", sr: true,
    en: "After the ally is hit or fails a save, but before applying the result, transfer that full damage and adverse effects to the paladin. Apply the paladin's own resistance or immunity, not another save. If also affected directly, resolve both instances.",
    zh: "同伴被命中或豁免失败、后果未落账时插入，将该次全部伤害和不利效果转给圣武士。按圣武士自己的抗力或免疫结算，不另重投原豁免；若圣武士也直接受影响，分别算两份。"
  },
  "saving-finale": {
    kind: "assist", aid: "check", action: "immediate", duration: 0, save: "will", sr: true,
    en: "When a living creature benefiting from the current performance fails a save, end that performance and have it immediately reroll the original save. This spell's harmless Will defense is not the reroll.",
    zh: "正在受当前表演影响的活物豁免失败时，可立即结束表演，让该目标重投原豁免。本法术自身的无害意志豁免不是那次重投。"
  },
  "litany-of-righteousness": {
    kind: "assist", aid: "save", action: "swift", duration: 1, save: "will", sr: true, roll: "1d4",
    en: "Check SR, Will, and whether the target qualifies as evil under your table's reading of the evil-subtype clause. Double damage only from attackers with a good aura, not merely good alignment. On qualifying hits, an evil-subtype target is also dazzled for 1d4 rounds. Do not overlap litanies.",
    zh: "查法抗和意志，并按本桌对邪恶亚种条款的解释确认目标资格。只有具善良灵光的攻击者才打出双倍伤害，单有善良阵营不够；合格命中还使邪恶亚种目标目眩 1d4 轮。不能与其他祷文重叠。"
  },
  "obscuring-mist": {
    kind: "assist", aid: "region", action: "standard", duration: "minute/level", radius: 20,
    en: "Link a stationary, 20-ft.-high cloud at the caster's position. Through mist, within 5 ft. use concealment (20%); beyond 5 ft. use total concealment (50% if the square is known). Handle wind and dispersal manually.",
    zh: "在施法位置关联高 20 尺的固定雾区。隔雾 5 尺内为隐蔽（20% 失手），超过 5 尺为全隐蔽（已知目标格才投 50% 失手）。风力和驱散由 GM 处理。"
  },
  "greater-angelic-aspect": {
    kind: "assist", aid: "region", action: "standard", duration: "minute/level", radius: 20,
    en: "Track 60-ft. good flight, low-light/darkvision 60 ft., DR 10/evil, acid/cold/petrification immunity, electricity/fire resistance 10, +4 racial poison saves, and truespeech. Link the moving aura: +4 deflection AC and resistance to saves against evil, with magic circle and lesser globe protections.",
    zh: "手记 60 尺良好飞行、昏暗视觉及黑暗视觉 60 尺、DR 10/邪恶，酸寒与石化免疫，电火抗力各 10，抗毒豁免种族 +4 及真实言语。关联随身灵光：对抗邪恶的 AC 偏斜和豁免抗力各 +4，另有法阵与次级法术无效结界。"
  },
  "gallant-inspiration": {
    kind: "assist", aid: "roll", action: "immediate", duration: 0, save: "will", sr: true, roll: "2d4",
    en: "When a living creature fails an attack roll or skill check, add the rolled competence bonus to that same result and compare again. This neither rerolls the d20 nor applies to a save.",
    zh: "活物攻击检定或技能检定失败时插入，把骰值作为表现加值加到原结果后再比较。不重投 d20，也不用于豁免。"
  },
  "shield-other": {
    kind: "assist", aid: "choice", action: "standard", duration: "hour/level", save: "will", sr: true,
    en: "Verify both worn rings, then note +1 deflection AC and +1 resistance on the warded creature's saves. Manually leave half its HP damage on it and transfer the remainder to the caster; do not split non-HP effects. End on separation beyond range.",
    zh: "确认双方各戴一枚配对戒指，给目标记 AC 偏斜与豁免抗力各 +1。受护者留一半 HP 伤害、余量转给施法者，非 HP 后果不分担。双方超出法术距离即结束。"
  },

  "color-spray": {
    kind: "assist", aid: "region", action: "standard", duration: "manual", save: "will", sr: true, condition: "stunned",
    en: "Use the 15-ft. cone; ignore sightless creatures. On failed Will set timers by HD: 2 or fewer, 2d4 rounds blind/stunned (also unconscious if living), then 1d4 blind/stunned; 3–4 HD start at 1d4 blind/stunned. Both end with 1 round stunned, the only phase for 5+ HD.",
    zh: "选 15 尺锥形区域，排除无视觉者。意志失败按生命骰手填分段：2 以下（含 2）先目盲、震慑 2d4 轮（活物还昏迷），再目盲、震慑 1d4 轮；3–4 直接从后段开始。这两组最后再震慑 1 轮，5 及以上只有这最后一轮。"
  },
  "feather-step": {
    kind: "assist", aid: "choice", action: "standard", duration: "10min/level", save: "fort", sr: true,
    en: "Ignore the movement cost of difficult terrain for the marked creature, and allow 5-ft. steps there. Keep any separate terrain hazards and checks in force.",
    zh: "目标移动时忽略困难地形妨碍，也可在其中五尺快步。地形附带的独立伤害或检定照常，不因轻羽步免除。"
  },
  "create-pit": {
    kind: "assist", aid: "region", action: "standard", duration: "manual", save: "ref",
    en: "Link a 10-ft. square on a horizontal surface and enter 1 + caster level rounds. Depth is 10 ft. per two caster levels (max 30). Save at creation and at the end of a turn adjacent (+2); forced pushes grant no extra save. Handle falling, DC 25 Climb, and return to ground on expiry.",
    zh: "在水平表面关联 10 尺方坑，手填施法者等级加 1 轮；每两级深 10 尺、最多 30 尺。生成时投反射，回合结束仍邻坑也投（加 2）；被推入不另给反射。手裁坠落、DC 25 攀爬及到期上升。"
  },
  "aqueous-orb": {
    kind: "assist", aid: "region", action: "standard", duration: "round/level", radius: 5, save: "ref", roll: "2d6",
    en: "As a move action guide the orb up to 30 ft. On its path, Reflex negates nonlethal damage; a Large or smaller creature that fails saves again against engulfment. Track capacity and breath; occupants take damage on their turn start and retry Reflex each round to escape.",
    zh: "用移动动作推水球最多 30 尺。路径上反射成功免非致命伤害；大型或更小者失败后再判一次以免卷入。手记容量、憋气与随球位移；被卷入者轮初受伤，每轮可重投反射逃出。"
  },
  vanish: {
    kind: "assist", aid: "choice", action: "standard", duration: "manual", save: "will", sr: true,
    en: "Set invisibility for one round per caster level, capped at five. Use the normal detection and concealment rules; clear it early when the subject attacks a creature.",
    zh: "按施法者等级手填每级一轮，最多五轮，并记隐形。按通常规则裁定侦测和隐蔽；目标攻击生物时提前撤标。"
  },
  "saddle-surge": {
    kind: "assist", aid: "choice", action: "standard", duration: "round/level",
    en: "For each 5 ft. the mount moves that round, give the rider +1 competence to Ride and both +1 morale to weapon or natural damage for one round, up to caster level. End the spell immediately if rider and mount separate.",
    zh: "本轮坐骑每移动 5 尺，骑手骑术获 +1 表现、双方的武器或天生攻击伤害获 +1 士气，均不超过施法者等级，持续一轮。骑手离开坐骑即解除整项法术。"
  },
  "call-lightning": {
    kind: "assist", aid: "roll", action: "manual", duration: "minute/level", save: "ref", sr: true, roll: "3d6",
    en: "Allow one round to cast. Pick a 5-ft.-wide vertical strike for each bolt; one may fire at completion, later bolts cost a standard action. Track one bolt per caster level (max ten); use 3d10 instead outdoors in stormy weather. Apply SR and Reflex half.",
    zh: "手动处理一轮施法。每道雷选 5 尺宽的竖直路径，完成施法可立即落一道，之后每道用标准动作。总数每级一道、至多十道；户外风暴天气改掷 3d10。逐个结算法抗及反射减半。"
  },
  "litany-of-escape": {
    kind: "assist", aid: "choice", action: "swift", duration: 0, sr: true,
    en: "Choose a willing grappled creature and verify an available space 10 ft. away; without one the spell fails. After any SR, move it and remove grappled and pinned. Do not apply another litany concurrently.",
    zh: "选自愿且被擒抱的生物，确认 10 尺外有可用落点，否则法术失败。处理适用法抗，再移位并清除擒抱和压制。不要与另一道祷文同时作用。"
  },
  "wind-wall": {
    kind: "assist", aid: "region", action: "standard", duration: "round/level", save: "ref", sr: true,
    en: "Link a continuous vertical wall, up to 10 ft. long and 5 ft. high per caster level. Block arrows, bolts, most gases, and Tiny/Small fliers; ordinary other missiles miss 30%, massive ones pass. Reflex only keeps hold of light objects; adjudicate SR for creatures.",
    zh: "关联连续竖墙，每级最长 10 尺、高 5 尺。挡箭矢、多数气体及微型与小型飞行生物；其他普通投射受 30% 失手，巨型投射不受影响。反射仅用于握紧轻物，生物法抗另查。"
  },
  "stone-call": {
    kind: "assist", aid: "region", action: "standard", duration: "round/level", radius: 40, roll: "2d6",
    en: "Link a 20-ft.-high cylinder. Deal rolled bludgeoning damage only to creatures inside when cast, without save or SR. Leave difficult terrain on the ground until expiry; entering later deals no damage.",
    zh: "关联高 20 尺的柱区。仅施放当下在区内者受骰值钝击伤害，不查豁免或法抗。地面碎石留下困难地形直到到期，后来踏入不会再受伤。"
  },

  "archons-aura": {
    kind: "assist", aid: "region", action: "standard", duration: "minute/level", radius: 20, save: "will", sr: true,
    en: "Keep the aura centered on the caster. For each hostile creature first exposed, check SR and Will; failures suffer −2 attacks, saves, and AC until expiry or until they hit the caster. Do not reapply this casting after a creature resists or breaks it.",
    zh: "灵光跟随施法者。敌对生物首次受影响时查法抗和意志，失败者攻击、豁免与 AC 各 −2，直至法术结束或其命中施法者。抵抗或打破后不再受本次施法影响。"
  },
  confusion: {
    kind: "assist", aid: "region", action: "standard", duration: "round/level", radius: 15, save: "will", sr: true, roll: "1d100",
    en: "Mark initial targets that fail Will after SR. On each subject's turn, prioritize retaliation against its attacker; otherwise roll: 01–25 normal, 26–50 babble, 51–75 self-damage 1d8 + Str modifier, 76–100 attack the nearest other creature, excluding its familiar.",
    zh: "只标记施放时法抗被穿透且意志失败的目标。其轮初优先回击上次的攻击者，否则掷百分骰：01–25 正常，26–50 胡言，51–75 自伤 1d8 加力量调整值，76–100 攻击最近的其他生物，不计自己的魔宠。"
  },
  "magic-circle-against-evil": {
    kind: "assist", aid: "region", action: "standard", duration: "manual", radius: 10, save: "will",
    en: "Choose orientation. Outward: enter 10 minutes per caster level, link the moving ward, and allow one control-suppression save per subject; check evil summons' SR separately. Inward: for an eligible called creature set up to 24 hours per caster level and adjudicate binding and escape.",
    zh: "先选朝向。向外手填每级 10 分钟并关联随身法阵，每人仅有一次豁免可压制控制；驱拒邪恶召唤物另查其法抗。向内束缚合格唤来生物，手填最多每级 24 小时，束缚与脱困由 GM 裁定。"
  },
  "fickle-winds": {
    kind: "assist", aid: "choice", action: "standard", duration: "minute/level", sr: true,
    en: "Keep all targets within 30 ft. of one another. Budget one Medium equivalent per caster level (Large and larger cost 4/8/16/32). Apply wind wall to incoming attacks without impeding targets' own shots. Higher-level wind or weather magic overrides it.",
    zh: "任意两目标相距不超过 30 尺；每级一个中型等量，大型至超巨型依次占 4/8/16/32 个。射入的攻击按风墙处理，受护者自己射击不受阻；更高环的风或天气魔法覆盖此术。"
  },
  sirocco: {
    kind: "assist", aid: "region", action: "standard", duration: "round/level", radius: 20, save: "fort", sr: true, roll: "4d6 + @cl", condition: "prone",
    en: "Resolve exposure in the 60-ft.-high cylinder each round. After SR, Fortitude halves fire and prevents prone; damage causes fatigue, or exhaustion if already fatigued. Adjudicate falling damage on failed DC 15 Fly checks against the downdraft. Water subtype: −4 on saves, double damage.",
    zh: "每轮处理高 60 尺柱区内的暴露者。穿透法抗后，强韧成功则火伤减半且不倒；受伤记疲乏，已有疲乏改力竭。飞行者对抗下压投 DC 15 飞行，失败另算坠落伤害。水亚种豁免 −4 且伤害翻倍。"
  },
  "angelic-aspect": {
    kind: "assist", aid: "choice", action: "standard", duration: "minute/level",
    en: "Track self-only 30-ft. average flight, low-light vision and 60-ft. darkvision, acid/cold resistance 10, DR 5/evil, and protection from evil. Treat natural and wielded weapons as good only for bypassing DR.",
    zh: "只给施法者记 30 尺普通飞行、昏暗视觉及黑暗视觉 60 尺、酸寒抗力各 10、DR 5/邪恶以及防护邪恶。天生和持用武器仅在跨越减伤时视为善良。"
  },
  "remove-paralysis": {
    kind: "assist", aid: "choice", action: "standard", duration: 0, save: "will", sr: true,
    en: "Choose up to four creatures with qualifying paralysis, hold, or related magic. One target is freed directly; for two targets reroll their original saves at +4 resistance, or +2 for three or four. The spell's harmless Will defense is separate.",
    zh: "选至多四名受麻痹、定身或相关魔法影响的生物。单目标直接解除；两名各按原豁免加 +4 抗力重投，三至四名改为 +2。本术自身的无害意志豁免另算。"
  },
  "aspect-of-the-wolf": {
    kind: "assist", aid: "check", action: "standard", duration: "minute/level",
    en: "Mark +4 enhancement to Strength and Dexterity, scent, and +2 enhancement on trip attempts. A trip may be made as a swift action without provoking; resolve it as a combat maneuver against CMD.",
    zh: "记录力量、敏捷各 +4 增强，获得灵敏嗅觉，绊摔检定 +2 增强。可用迅捷动作尝试且不引借机，仍按战技检定对抗 CMD，不直接倒地。"
  },
  "blade-barrier": {
    kind: "assist", aid: "region", action: "standard", duration: "minute/level", save: "ref", sr: true,
    en: "Link a 20-ft.-high wall up to 20 ft. long per caster level, or a ring up to 5 ft. in radius per two levels. Crossing deals 1d6 per level (max 15d6), Reflex half. At creation, success instead lets occupants choose a side and take no damage. The wall grants cover.",
    zh: "关联 20 尺高的墙：直墙每级至多 20 尺长，环墙每两级至多 5 尺半径。穿越受每级 1d6、最多 15d6 伤害，反射减半。生成时就在墙上的生物若成功，则选一侧跳开并免伤。隔墙还要算掩护。"
  },
  "irresistible-dance": {
    kind: "assist", aid: "roll", action: "standard", duration: "manual", save: "will", sr: true, roll: "1d4 + 1",
    en: "Touch a living target and check SR. Set one round on a successful Will save, otherwise enter the rolled duration. The target only dances in place, takes −4 AC and −10 Reflex, loses its shield AC bonus, and provokes each turn.",
    zh: "触及活物并查法抗。意志成功手填一轮，否则填掷出的轮数。目标只能原地跳舞：AC −4、反射 −10、失去盾牌 AC 加值，并在自己每个回合引发借机。"
  }
} satisfies Recipes;
