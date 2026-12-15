import type { Recipes } from "./schema";

export const reference = {
  "death-ward": {
    kind: "record", duration: "minute/level",
    en: "Touch 1 living creature for 1 min/CL. GM grants +4 morale vs death effects (allowing a save if none) and immunity to negative energy and energy drain; suppresses existing negative-level penalties while active without removing them.",
    zh: "接触 1 名活物，持续 1 分钟/级。GM 裁定抗即死效果豁免 +4 士气加值（原本无豁免者亦可豁免）并免疫负能量与能量吸取；持续期内暂压既有负向等级减值但不清除。"
  },
  "wall-of-stone": {
    kind: "manual", duration: 0,
    en: "Medium range; instant permanent stone. Choose a shape up to one 5-ft square/CL (1 in. thick per 4 CL; halve thickness to double area). Must merge with existing stone, avoid occupied spaces, allow Reflex vs enclosure, and ignore SR; GM draws layout and handles breaching.",
    zh: "中距，瞬发永久石墙。自选造型，至多每级 1 块 5 尺方格（每 4 级厚 1 寸，可减半厚度以加倍面积）；须与现有岩石衔接且不得占格，围困目标可作反射豁免，无视法抗；由 GM 绘墙并裁决承重与破墙。"
  },
  teleport: {
    kind: "record", duration: 0,
    en: "Personal plus touched willing allies (1 Medium creature per 3 CL, within max load) up to 100 mi/CL on the same plane; instant. Choose destination and familiarity; GM rolls d% accuracy, resolves off-target drift or mishaps, and blocks unwilling targets.",
    zh: "自身及接触的自愿友方（每 3 级 1 名中型生物，不超负重），同位面至多每级 100 英里，瞬发。选定落点并确认熟悉度，由 GM 掷百分骰裁决偏差或失误；不可带走非自愿目标。"
  },
  restoration: {
    kind: "record", duration: 0, action: "manual",
    en: "3-round cast; touch 1 creature; instant. Choose standard restoration (100 gp diamond dust: clears fatigue/exhaustion, ability damage, one score's drain, temp negative levels) or 1 permanent negative level (1,000 gp dust, max 1/week per target); GM verifies cost and updates state.",
    zh: "施法 3 轮，接触 1 名生物，瞬发。选择常规复原（耗 100 gp 钻石粉：清除疲乏/力竭、属性损伤、单项属性吸取与临时负向等级）或消除 1 级永久负向等级（耗 1,000 gp，每目标每周限 1 次）；由 GM 核销耗材并更新状态。"
  },
  "delay-poison": {
    kind: "record", duration: "hour/level",
    en: "Touch 1 creature for 1 hr/CL. Suspends all poison damage and secondary effects while active without curing them; GM records pending exposures and resumes poison saves once the timer ends.",
    zh: "接触 1 名生物，持续 1 小时/级。持续期内暂停一切毒素伤害与效果但不根除；由 GM 记录滞留毒性，到期后恢复豁免与结算。"
  },
  "true-seeing": {
    kind: "record", duration: "minute/level",
    en: "Touch 1 creature for 1 min/CL (consumes 250 gp ointment). Reveals darkness, invisibility, illusions, blur/displacement, polymorphs, and the Ethereal within 120 ft; cannot pierce solid cover, mundane disguise, or extradimensional spaces; GM reveals true forms.",
    zh: "接触 1 名生物，持续 1 分钟/级（耗 250 gp 眼膏）。120 尺内看破黑暗、隐形、幻术、朦胧/移位、变形与以太界；不穿透实体遮蔽、凡俗伪装或异次元空间；由 GM 披露真实形态。"
  },
  "shadow-conjuration": {
    kind: "manual", duration: "manual",
    en: "Choose a sorc/wiz conjuration (summoning/creation) spell of 3rd level or lower; mimics its range and duration (track manually). Targets get Will disbelief and SR; disbelievers face 20% real damage/HP or 20% chance for non-damaging effects; GM resolves mimicked rules.",
    zh: "选定 3 环及以下术士/法师咒法系（召唤或创造）法术，复制其射程与持续时间（手动计时）。允许意志识破并受法抗影响；识破者仅受 20% 真实伤害/生命或 20% 非伤害生效概率；由 GM 裁决复制效果。"
  },
  "time-stop": {
    kind: "manual", duration: "manual",
    en: "Personal; instant to onlookers, 1d4+1 apparent rounds (roll and track manually). Take solo turns to reposition or stage self/delayed effects; cannot target, harm, or move other creatures or attended gear during pause; GM inserts solo turns and triggers lingering areas after.",
    zh: "自身，外界视作瞬发，施法者获 1d4+1 轮表观时间（手动掷骰计时）。可独行移动、自增益或布设延迟效果；期间不得指定、伤害或移动他人及其随身物；由 GM 安排独占回合并在结束后结算持续区域。"
  },
  goodberry: {
    kind: "record", duration: "day/level",
    en: "Touch freshly picked berries for 1 day/CL; empowers 2d4 berries. Each eaten berry heals 1 HP and feeds a Medium creature for 24 hours; cap 8 HP healed per creature per 24 hours; GM tracks remaining berries and daily limit.",
    zh: "接触新采浆果，持续 1 天/级，转化 2d4 颗神莓。每颗回复 1 HP 并顶中型生物一日口粮；同一生物每 24 小时至多靠此回复 8 HP；由 GM 记录余量与日上限。"
  },
  "abundant-ammunition": {
    kind: "record", duration: "minute/level",
    en: "Touch 1 ammo container for 1 min/CL. Refills nonmagical ammo or shuriken (including masterwork) drawn last round while prior shots vanish; excludes magic, special-material, alchemical, or treated ammo; GM tracks the container and later ammo-buff spells.",
    zh: "接触 1 个弹药容器，持续 1 分钟/级。每轮开始补满上轮取出的非魔法弹药或手里剑（含精制），上轮射出者随之消散；不含魔法、特殊材质、炼金或附处理弹药；由 GM 记录容器及后续弹药增益。"
  },
  "endure-elements": {
    kind: "record", duration: 14400,
    en: "Touch 1 creature for 24 hours (14,400 rounds). Keeps subject and worn gear safe in ambient temperatures from -50°F to 140°F (-45°C to 60°C); grants no energy resistance or combat fire/cold reduction; GM handles extreme weather.",
    zh: "接触 1 名生物，持续 24 小时（14,400 轮）。保护目标及随身装备免受 -45°C 至 60°C 极端气候伤害；不提供元素抗力或战斗火/冷减伤；由 GM 裁决环境危害。"
  },
  "feather-fall": {
    kind: "record", duration: "manual", action: "immediate",
    en: "Immediate action; close range; pick up to 1 Medium-or-smaller freefalling creature/object per CL (larger counts as 2/4/etc.), max 20 ft apart. Manual duration: until landing or 1 rd/CL. Slows fall to 60 ft/rd with no landing damage while active; Will/SR applies to unwilling targets.",
    zh: "直觉动作，近距，选择至多每级 1 个中型及以下自由坠落生物或物体（更大体型按 2/4 倍计），任意两者相距不超 20 尺。手动时长：至着陆或 1 轮/级。生效期间降至每轮 60 尺且免着陆伤；非自愿目标可作意志豁免并受法抗影响。"
  },
  "pass-without-trace": {
    kind: "record", duration: "hour/level",
    en: "Touch up to 1 creature/CL for 1 hr/CL. Subjects leave no tracks or scent and cannot be tracked nonmagically; does not conceal sight, sound, or magical divination; GM adjusts Survival tracking and scent checks.",
    zh: "接触至多每级 1 名生物，持续 1 小时/级。目标不留足迹与气味，无法以非魔法手段追踪；不遮蔽视觉、声响或魔法预言；由 GM 调整追踪与嗅觉判定。"
  },
  "plane-shift": {
    kind: "record", duration: 0,
    en: "Touch self plus up to 7 willing allies holding hands, or melee touch 1 unwilling creature (Will negates, SR yes); instant. Requires an attuned forked metal rod focus; arrives 5 to 500 miles off target on the chosen plane; GM resolves destination and planar risks.",
    zh: "接触自身及至多 7 名牵手的自愿友方，或近战接触 1 名非自愿生物（意志无效、法抗有效），瞬发。须持对应位面的调谐金属叉法器；抵达所选位面时距目标偏移 5 至 500 英里；由 GM 裁决落点与位面风险。"
  },
  "stone-shape": {
    kind: "manual", duration: 0,
    en: "Touch 1 stone or section up to 10 cu. ft. plus 1 cu. ft./CL; instant permanent reshaping. Choose a rough form (passage, door, ramp, recess); fine moving mechanisms have a 30% failure risk and magical stone requires GM ruling; GM updates map terrain and structural integrity.",
    zh: "接触 1 块或一段石材，体积至多 10 立方尺加每级 1 立方尺，瞬发永久塑形。自选粗略造型（通道、石门、斜坡、凹槽）；精细活动结构有 30% 失灵风险，魔法石材须由 GM 裁定；由 GM 改绘地形并判定承重。"
  },
  darkvision: {
    kind: "record", duration: "hour/level",
    en: "Touch 1 creature for 1 hr/CL. Grants 60-ft black-and-white vision in normal darkness; does not pierce magical darkness, fog, or other concealment; GM updates token sight.",
    zh: "接触 1 名生物，持续 1 小时/级。赋予普通黑暗中 60 尺黑白视觉；无法看穿魔法黑暗、雾气或其他隐蔽；由 GM 更新棋子视野。"
  },
  contingency: {
    kind: "manual", duration: "manual", action: "manual",
    en: "Manual cast (>=10 min, cast alongside companion spell); personal; manual duration: 1 day/CL (dismissible) or until triggered. Choose 1 personal companion spell (max level CL/3, cap 6th) and a clear trigger; requires 1,500 gp ivory statuette focus, max 1 active; GM tracks trigger and fires companion spell.",
    zh: "手动施法（至少 10 分钟，与伴随法术同施），自身；手动时长：1 天/级（可解消）或至触发。选定 1 个作用于自身的伴随法术（最高环级为施法等级/3，上限 6 环）与明确触发条件；须 1,500 gp 象牙小像法器且同时限存 1 个；由 GM 监控条件并触发。"
  },
  "rope-trick": {
    kind: "manual", duration: "hour/level",
    en: "Touch 1 rope (5–30 ft long) for 1 hr/CL. Opens a hidden extradimensional pocket above the rope holding up to 8 creatures; rope may be pulled inside. Spells and attacks cannot cross the entrance, extradimensional storage bags risk GM ruling, and occupants drop out when duration ends.",
    zh: "接触 1 条 5 至 30 尺长绳索，持续 1 小时/级。于绳端上方开启隐蔽异次元空间，可容纳至多 8 名生物，绳索可拉入其中；攻击与法术无法穿透入口，携带异次元储物袋须由 GM 裁定，到期后全员坠出。"
  },
  "see-invisibility": {
    kind: "record", duration: "10min/level",
    en: "Personal for 10 min/CL. Reveals invisible and ethereal creatures or objects within normal sight range (ethereal appear translucent); does not pierce illusions, blur, darkness, or mundane Stealth; GM reveals hidden tokens.",
    zh: "自身，持续 10 分钟/级。常规视距内看清隐形与以太生物或物体（以太目标呈半透明）；不破除幻术、朦胧、黑暗或凡俗隐匿；由 GM 显现隐藏棋子。"
  },
  "life-bubble": {
    kind: "record", duration: "manual",
    en: "Touch up to 1 creature/CL; manual duration: 2 hr/CL total divided freely among targets. Provides breathable air and blocks inhaled poisons, cloud spells, vacuum, pressure, and ambient temperatures (-50°F to 140°F); does not stop direct energy damage or solid hazards; GM tracks each share.",
    zh: "接触至多每级 1 名生物；手动时长：总计 2 小时/级，可在目标间自由分配。提供可呼吸空气并隔绝吸入毒素、毒云法术、真空、水压及 -45°C 至 60°C 极端气候；不抵挡直接能量伤害或实体威胁；由 GM 分别计时。"
  },
  "summon-monster-3": {
    kind: "manual", duration: "round/level", action: "full",
    en: "1-round cast (arrives start of next turn); close range; 1 rd/CL (dismissible). Choose 1 creature from the 3rd-level list, 1d3 from 2nd, or 1d4+1 from 1st (with allowed alignment template); cannot appear in lethal environments or oppose caster alignment; GM places tokens and runs summons.",
    zh: "整轮施法（下回合开始时现身），近距，持续 1 轮/级（可解消）。选择 1 只三环列表生物、1d3 只二环或 1d4+1 只一环生物（附允许的阵营模板）；不得召入致死环境或冲突阵营子型；由 GM 放置并操控召唤物。"
  },
  "baleful-polymorph": {
    kind: "manual", duration: "manual",
    en: "Close range, 1 creature; manual duration: permanent until dispelled or reversed. Choose a Tiny-or-smaller harmless animal form (<=1 HD, suited to environment); Fort negates, then Will partial (failure replaces mind with the animal's); SR applies, gear melds, incorporeal/gaseous immune, shapechangers can revert as a standard action; GM swaps form manually.",
    zh: "近距，1 名生物；手动时长：永久（直至解除或逆转）。选定超小型及以下无害动物形态（至多 1 HD 且适配环境）；强韧无效，失败后另作意志部分豁免（失利则心智化为动物）；法抗有效，装备融合，虚体/气态免疫，变形生物可用标准动作还原；由 GM 手动替换形态。"
  },
  "raise-dead": {
    kind: "record", duration: 0, action: "manual",
    en: "1-minute cast; touch 1 corpse dead <=1 day/CL; instant. Consumes a 5,000 gp diamond and requires a free, willing soul and intact body; fails on death effects, old age, undead, or constructs. Restores life at 1 HP/HD with 2 permanent negative levels (or 2 Con drain at 1 HD) and 50% spell-slot loss; GM applies recovery and penalties.",
    zh: "施法 1 分钟，接触死亡不超 1 天/级的遗体，瞬发。消耗 5,000 gp 钻石，须灵魂自由自愿且遗体完整；对即死效果、寿终、不死或构装无效。复活后生命等于 HD，附 2 级永久负向等级（1 HD 改为 2 点体质吸取）且随机损失半数已备/剩余法术位；由 GM 结算恢复与惩罚。"
  },
  "limited-wish": {
    kind: "manual", duration: "manual",
    en: "Consumes a 1,500 gp diamond (plus extra costly components). Choose a duplicated spell (sorc/wiz <=6th or other <=5th; opposition schools capped 1 level lower) or a comparable minor twist (e.g. undo misfortune or -7 on next save); range, duration (track manually), save, and SR match the chosen effect; GM adjudicates scope.",
    zh: "消耗 1,500 gp 钻石（另计超额贵重耗材）。选择复制法术（术士/法师至多 6 环、其余至多 5 环；对立学派各降 1 环）或等价微调效果（如撤销厄运或下次豁免 -7）；射程、持续时间（手动计时）、豁免与法抗依所选效果而定；由 GM 裁定尺度。"
  },
  "tree-stride": {
    kind: "record", duration: "manual",
    en: "Personal; manual duration: 1 hr/CL or until you exit a tree or spend all jumps. Enter a living tree at least your size up to 1 time/CL (full-round action per jump) to step into a same-species tree within 1,000–3,000 ft by wood type; GM verifies species, tree map positions, and remaining jumps.",
    zh: "自身；手动时长：1 小时/级，或于离开树木/耗尽次数时终止。每级至多进树 1 次（每次跃迁占整轮动作），从不小于自身体型的活树跃至同树种活树，视树种最远 1,000 至 3,000 尺；由 GM 核对树种、落点与余次。"
  },
  "transport-via-plants": {
    kind: "record", duration: 1,
    en: "Unlimited range on the same plane; enter 1 living plant >= your size with touched willing allies and carried gear for 1 round. Choose a destination living plant of the same species (or direction and distance for the nearest match); fails and ejects you if the named plant is dead; GM confirms arrival.",
    zh: "同位面无限距离，持续 1 轮，携接触的自愿友方及随身物步入不小于自身体型的活植物。选定同种活植物为落点（或报方向与距离取最近匹配）；若指定植物已枯死则失败并弹出；由 GM 核定树种与落点。"
  },
  "commune-with-nature": {
    kind: "manual", duration: 0, action: "manual",
    en: "10-minute cast; personal; instant. Covers 1 mi/CL outdoors or 100 ft/CL in natural caverns, failing in towns or built dungeons. Choose 3 regional natural facts (terrain, water, settlements, creatures, unnatural presence, etc.); GM delivers narrative intel.",
    zh: "施法 10 分钟，自身，瞬发。野外半径 1 英里/级，天然洞穴 100 尺/级；城镇或人工地城内无效。自选 3 类区域自然情报（地形、水源、聚落、生物、异界/不死痕迹等）；由 GM 叙事披露。"
  },
  miracle: {
    kind: "manual", duration: "manual",
    en: "Standard plea (no material cost) duplicates cleric <=8th or other <=7th spells, or reverses harm; major divine intervention consumes 25,000 gp powdered diamond. Range, duration (track manually), save, and SR match the granted effect; request must fit patron deity's ethos; GM rules on deity response.",
    zh: "常规祈求（无耗材）可复制 8 环及以下牧师法术、7 环及以下其他法术或逆转灾厄；重大神力干预须耗 25,000 gp 钻石粉。射程、持续时间（手动计时）、豁免与法抗随所获效果而定；祈愿须契合主神教义，由 GM 裁决神祇回应。"
  },
  shapechange: {
    kind: "manual", duration: "10min/level",
    en: "Personal for 10 min/CL (requires 1,500 gp jade circlet focus). Assume forms allowed by alter self, beast shape IV, elemental body IV, form of the dragon III, giant form II, or plant shape III, shifting once per round as a free action before or after your regular action; gear melds as needed; GM tracks form stats.",
    zh: "自身，持续 10 分钟/级（须 1,500 gp 玉冠法器）。可化为变身术、四级野兽形态、四级元素体、三级龙形、二级巨人形态或三级植物形态允许的形态，每轮可在常规动作前后以自由动作换形 1 次；装备按形态融合；由 GM 追踪形态数值与能力。"
  }
} satisfies Recipes;
