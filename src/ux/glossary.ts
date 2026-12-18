import { say } from "./settings";

const terms = [
  ["acp", "Armor Check Penalty|防具检定减值|护甲检定减值", "护甲和盾牌可能拖累攀爬、潜行等技能；这是检定要减掉的数。", "Armor and shields can hinder skills like Climb or Stealth. Subtract this penalty on affected checks."],
  ["fcb", "Favored Class Bonus|天赋职业奖励|天赋职业加值", "提升天赋职业等级时可选的额外奖励，通常是生命值或技能点。", "A benefit when you gain a level in your favored class, usually a hit point or skill rank."],
  ["wbl", "Wealth by Level|角色身家|等级财富", "这个等级的参考身家，不是欠款。未鉴定的物品不参与差额比较。", "Suggested character wealth for this level, not a debt. No comparison is made for unidentified goods."],
  ["hp", "HP|Hit Points|生命值|当前生命", "还能挨多少伤；降到 0 后就可能无法正常行动。", "How much injury you can take before you can no longer act normally."],
  ["maxhp", "Max HP|Maximum HP|生命上限|最大生命", "平常能恢复到的最高生命值。", "The most HP you can normally heal back to."],
  ["temphp", "Temp HP|Temporary HP|临时生命|临时生命值", "先替你挡伤害的一次性生命，不是治疗。", "A temporary buffer lost before regular HP. It is not healing."],
  ["ac", "AC|Armor Class|防御等级|防御等级 AC|护甲等级", "对方攻击掷骰加上加值，通常得达到这个数才命中。", "An ordinary attack normally has to reach this number to hit you."],
  ["touch", "Touch|Touch AC|接触|接触 AC", "只看能不能碰到你；护甲、盾牌和天生护甲通常不算。", "Defense against being touched; armor, shield and natural armor normally do not count."],
  ["flat", "Flat AC|Flat-footed AC|措手 AC|措手不及|措手不及 AC", "来不及反应时的防御，通常失去敏捷和闪避加值。", "Defense when caught unready, usually without Dexterity and dodge bonuses."],
  ["flatTouch", "Flat-footed touch AC|措手不及接触 AC", "既来不及闪避，也只需要碰到你时使用的防御。", "Defense against a touch when you are also caught unready."],
  ["bab", "BAB|Base Attack Bonus|基本攻击加值", "职业成长给的基础攻击加值，不含力量或武器加值。", "The attack bonus from class advancement before ability or weapon bonuses."],
  ["cmb", "CMB|Combat Maneuver Bonus|战技加值 CMB", "推撞、绊摔等战技掷骰时加上的数。", "Add this to the roll when attempting a maneuver such as a trip or bull rush."],
  ["cmd", "CMD|Maneuver defense (CMD)|战技防御 CMD", "别人用战技对付你时，通常必须达到的数。", "The number a maneuver against you normally has to reach."],
  ["fort", "Fort|Fortitude|强韧", "靠身体撑过毒素、疾病等影响的豁免。", "A save to endure threats like poison or disease."],
  ["ref", "Ref|Reflex|反射", "靠反应躲开爆炸、陷阱等影响的豁免。", "A save to dodge dangers like blasts or traps."],
  ["will", "Will|意志", "抵抗魅惑、恐惧等精神影响的豁免。", "A save against mental threats like charms or fear."],
  ["initiative", "Init.|Initiative|先攻", "战斗开始时掷骰，用结果决定谁先行动。", "Roll this at the start of combat to decide who goes first."],
  ["speed", "Speed|移速|速度|移动速度", "一次移动动作通常能走多远。", "How far one move action normally takes you."],
  ["dr", "DR|Damage Reduction|伤害减免", "从适用的物理伤害中扣掉固定数值，满足绕过条件时不扣。", "Subtracts an amount from applicable physical damage unless the attack bypasses it."],
  ["resistance", "Energy Resistance|能量抗性", "从对应种类的能量伤害中扣掉固定数值。", "Subtracts a fixed amount from damage of that energy type."],
  ["sr", "SR|Spell Resistance|法术抗力|法抗", "有些法术要先通过施法者等级检定，才能影响你。", "Some spells affect you only if the caster passes a caster level check."],
  ["cl", "CL|Caster Level|施法者等级|施法等级", "表示法术有多强，常影响距离、持续时间和对抗法抗。", "A measure of spell power, often used for range, duration and spell resistance."],
  ["dc", "DC|Difficulty Class|难度等级", "检定或豁免必须达到的目标数。", "The target number a check or save has to reach."],
  ["reach", "Reach|Melee reach|触及|近战触及", "近战可以攻击或威胁到多远。", "How far you can attack or threaten in melee."],
  ["range", "Range Increment|射程增量|远程首档", "远程攻击每多跨一档，通常会再吃一次距离罚值。", "Each extra band of distance normally adds another ranged attack penalty."],
  ["aoo", "AoO|Attack of Opportunity|借机攻击|借机", "敌人在你威胁范围内露出破绽时，你可能趁机打一下。", "A quick attack when an enemy gives you an opening within your reach."],
  ["standard", "Standard|Standard Action|标准|标准动作", "通常一回合一次；可以用来攻击一次或施放很多法术。", "Usually one per turn, used for a single attack or many spells."],
  ["move", "Move|Move Action|移动|移动动作", "通常一回合一次，用来走路或做某些简单动作。", "Usually one per turn, used to move or take certain simple actions."],
  ["swift", "Swift|Swift Action|迅捷|迅捷动作", "自己回合里的小动作，通常一回合只有一次。", "A quick action on your turn, normally limited to one."],
  ["immediate", "Immediate|Immediate Action|直觉动作|立即动作", "紧急时能在别人回合用；通常会占掉你下回合的迅捷动作。", "Can be used on another turn; usually uses up your next swift action."],
  ["full", "Full-round|Full-round Action|整轮|整轮动作", "通常同时占用本回合的标准动作和移动动作。", "Normally takes both the standard and move action for your turn."],
  ["step", "5-foot Step|5-ft Step|5 尺步|五尺快步|五尺步", "只挪 5 尺，通常不引发借机攻击，也不能和同回合普通移动一起用。", "Move 5 feet without provoking, generally only if you take no other movement that round."],
  ["delay", "Delay|延迟|延迟行动", "现在不行动，等这一轮更靠后时再选一个时机。", "Wait and take your turn at a later point in the round."],
  ["ready", "Ready|准备动作|预备动作", "先说好要做什么以及触发条件，条件发生时再做。", "Choose an action and a trigger now, then act when the trigger happens."],
  ["flank", "Flanking|夹击", "和队友从相对方向威胁同一敌人，通常得到近战加值。", "Threaten an enemy from opposite sides with an ally for a melee bonus."],
  ["concealment", "Concealment|隐蔽|遮蔽", "目标不好看清；就算攻击够高，也可能因为看不清而打偏。", "A target is hard to see, so an otherwise successful attack can still miss."],
  ["critical", "Critical|Critical Hit|重击", "先掷出威胁，再确认；确认后通常让伤害成倍增加。", "Roll a threat and then confirm it, usually to multiply damage."],
  ["nonlethal", "Nonlethal|Nonlethal damage|非致命伤害|非致命伤", "单独记伤；太高会让你昏倒，不直接扣当前生命。", "Tracked separately; enough can knock you out without reducing current HP."],
  ["load", "Load|Encumbrance|负重", "带的东西太重时，可能让速度变慢或让动作更难。", "Carrying too much may slow you down or penalize actions."],
  ["concentration", "Concentration|专注|专注检定", "施法被打扰时，检定能否继续完成法术。", "A check to finish casting while being distracted or interrupted."]
] as const;

const normalize = (value: string) => value.trim().replace(/[：:]\s*$/, "").replace(/\s+/g, " ").toLowerCase();
const glossary = new Map<string, readonly [string, string]>();
for (const [key, aliases, zh, en] of terms)
  for (const alias of [key, ...aliases.split("|")]) glossary.set(normalize(alias), [zh, en]);
export const glossaryEntry = (label: string) => glossary.get(normalize(label));

const fields: Record<string, string> = {
  "system.hp.value": "hp", "system.hp.max": "maxhp", "system.hp.temp": "temphp",
  "system.ac": "ac", "system.defenses.touch": "touch", "system.defenses.flat": "flat",
  "system.defenses.flatTouch": "flatTouch", "system.defenses.maneuver": "cmd", "system.attack.cmb": "cmb",
  "system.grit.bab": "bab", "system.initiative": "initiative", "system.speed": "speed",
  "system.battle.reach": "reach", "system.battle.level": "cl", "system.battle.dc": "dc", "system.battle.sr": "sr",
  "system.battle.fort": "fort", "system.battle.ref": "ref", "system.battle.will": "will",
  "system.dr": "dr"
};
const surfaces = ".reborn-card, .reborn-resolution, .reborn-breakdown, .reborn-turn, .pf1-reborn-dock, " +
  ".reborn-party, .reborn-quarter, .reborn-ux-pane, [data-core-actor], [data-sheet-root], " +
  "[data-widget-options], .reborn-style, [data-pf1-panel]";
const docs = new WeakSet<Document>();

function install(doc: Document) {
  if (docs.has(doc)) return;
  docs.add(doc);
  let tip: HTMLElement | undefined;
  let origin: Element | undefined;
  const id = "pf1-reborn-glossary-tip";
  const clear = () => {
    if (origin) {
      const ids = (origin.getAttribute("aria-describedby") ?? "").split(/\s+/).filter(value => value && value !== id);
      if (ids.length) origin.setAttribute("aria-describedby", ids.join(" "));
      else origin.removeAttribute("aria-describedby");
    }
    tip?.remove();
    tip = undefined;
    origin = undefined;
  };
  const show = (target: EventTarget | null) => {
    const node = (target as Element | null)?.closest?.(
      "label, [data-dashboard-stat-label], [data-slot] > small, dt, [data-dock], [data-reborn-turn], th, abbr, summary");
    if (!node || !node.closest(surfaces) || !doc.documentElement.hasAttribute("data-reborn-glossary")) {clear(); return;}
    if (node === origin) return;
    const field = node.querySelector("[name]")?.getAttribute("name") ?? "";
    const key = fields[field] ?? node.parentElement?.getAttribute("data-slot") ?? node.parentElement?.getAttribute("data-dashboard-stat") ??
      node.parentElement?.getAttribute("data-compact-stat") ?? node.getAttribute("data-reborn-turn") ??
      node.getAttribute("data-dock");
    const label = [...node.childNodes].filter(n => n.nodeType === 3).map(n => n.textContent).join(" ");
    const entry = key && glossaryEntry(key) || glossaryEntry(node.getAttribute("aria-label") ?? label);
    clear();
    if (!entry) return;
    origin = node;
    tip = doc.createElement("aside");
    tip.id = id;
    tip.className = "reborn-ux-glossary";
    tip.setAttribute("role", "tooltip");
    tip.textContent = say(...entry);
    doc.body.append(tip);
    node.setAttribute("aria-describedby", `${node.getAttribute("aria-describedby") ?? ""} ${id}`.trim());
    const bounds = node.getBoundingClientRect();
    const viewport = doc.documentElement;
    const top = bounds.bottom + 6 + tip.offsetHeight <= viewport.clientHeight
      ? bounds.bottom + 6 : Math.max(0, bounds.top - tip.offsetHeight - 6);
    tip.style.top = `${top}px`;
    tip.style.left = `${Math.max(4, Math.min(bounds.left, viewport.clientWidth - tip.offsetWidth - 4))}px`;
  };
  doc.addEventListener("pointerover", event => show(event.target));
  doc.addEventListener("focusin", event => show(event.target));
  for (const event of ["pointerout", "focusout"] as const) doc.addEventListener(event, e => {
    if (origin?.contains(e.target as Node) && !origin.contains(e.relatedTarget as Node | null)) clear();
  });
  doc.addEventListener("scroll", clear, true);
  doc.addEventListener("keydown", event => {if (event.key === "Escape") clear();});
}

export function initGlossary() {
  Hooks.on("ready", () => install(document));
  Hooks.on("renderApplicationV2", (_, html) => {
    if (html?.ownerDocument) install(html.ownerDocument);
  });
}
