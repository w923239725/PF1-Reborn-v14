# M2 核心七职业 Top 30 法术榜单（已冻结）

> **文档状态**：2026-12-15 产品负责人批准当前 128 条、210 席为 M2 基线。0 环计榜，阶梯法术取代表，14 条 L4 仅展示、计时和记账。不因后续排期、翻译或实现细节改动名次。  
> **性质声明**：本榜单依据 PF1 官方职业法术表可用性、Paizo 官方设计基准与公开社区主流指南/实用频率共识综合整理，**并非真实玩家遥测或数据库实测热度，不采集玩家数据，不编造统计指标**。榜单中不复刻规则书或社区指南原文，中文名为社区通行参考译名，最终范围、排序、译名与自动化分层均以审定结果为准。

## 1. 核对汇总（实算数据）

- **覆盖职业**：吟游诗人（Bard）、牧师（Cleric）、德鲁伊（Druid）、圣武士（Paladin）、游侠（Ranger）、术士（Sorcerer）、法师（Wizard），共 **7** 个核心职业；**术士与法师分别独立计榜**。
- **总席位数**：**210** 个（7 职业 × 连续排名 `1–30`，已逐列校验无重复、无缺失、无跳号）。
- **去重后唯一法术数**：**128** 个（单一主表共 128 行，一法术一行）。
- **跨职业共享法术数（入围 ≥2 个职业 Top 30）**：**52** 个（占去重总数 40.6%，合计覆盖 **134/210** 个席位，占总席位 63.8%）；**单职业独享入围法术数**：**76** 个。
  - 按入围职业数分布：6 职业共享 **1** 个、5 职业共享 **2** 个、4 职业共享 **3** 个、3 职业共享 **14** 个、2 职业共享 **32** 个、1 职业独享 **76** 个（校验：`1×6 + 2×5 + 3×4 + 14×3 + 32×2 + 76×1 = 210`）。
- **术士 vs 法师分化**：两者共享 **22** 个奥术核心法术（各自按自发/准备定位独立排序），术士独入 **8** 个高频泛用/输出/变通法术，法师独入 **8** 个准备系控场/空间工具/触发与召唤代表法术。
- **规则书出处构成**：核心规则书（CRB）**95** 个（74.2%）；非核心规则书 **33** 个（25.8%），其中 APG **20**、UC **5**、UM **3**、CoP **3**、ACG **1**、Cheliax **1**。全部非核心条目均已在表中标明出处与页码。
- **0 环戏法/神祷收录**：仅收录最高频的 **2** 个基石条目（`detect-magic`、`guidance`），其余 126 个均为 1–9 环法术。
- **冻结自动化级别分布**：`L1 全自动` **33** 个、`L2 半自动` **62** 个、`L3 展示+记账` **19** 个、`L4 手动滞后` **14** 个。

- **分职业核对明细**（均为 30 席、排名连续 `1–30`）：
  - **吟游诗人（Bard）**（0–6 环）：核心书 24 / 非核心 6；跨榜共享 19 / 本榜独享 11。
  - **牧师（Cleric）**（0–9 环）：核心书 28 / 非核心 2；跨榜共享 21 / 本榜独享 9。
  - **德鲁伊（Druid）**（0–9 环）：核心书 26 / 非核心 4；跨榜共享 18 / 本榜独享 12。
  - **圣武士（Paladin）**（1–4 环）：核心书 19 / 非核心 11；跨榜共享 15 / 本榜独享 15。
  - **游侠（Ranger）**（1–4 环）：核心书 16 / 非核心 14；跨榜共享 12 / 本榜独享 18。
  - **术士（Sorcerer）**（0–9 环）：核心书 28 / 非核心 2；跨榜共享 23 / 本榜独享 7。
  - **法师（Wizard）**（0–9 环）：核心书 29 / 非核心 1；跨榜共享 26 / 本榜独享 4。

## 2. 选择方法、口径与自动化分级说明

### 2.1 选品与排序方法
1. **官方可用性硬门槛**：全部 210 个席位均逐条对照 Archives of Nethys（AoN）PF1 官方职业法术表核实可用性与精确职业环级（例如游侠 `cure-light-wounds` 为 2 环、`resist-energy` 为 1 环；德鲁伊 `dispel-magic` 为 4 环、`heal` 为 7 环；圣武士 `lesser-restoration` 与 `grace` 为 1 环）。
2. **核心书优先、非核心精选补位**：优先采用 *Core Rulebook*（CRB）基石法术；对圣武士、游侠、吟游诗人等 4/6 环施法者，纳入社区高度共识的 APG/UM/UC/ACG 等核心大扩及少量超高口碑 Player Companion 条目，并逐条标注书目与页码。
3. **社区共识与跑团实用频率并重**：综合 RPGBOT 职业法术指南、Treantmonk 法师指南、Allerseelen *The Spell Codex v2.0*、Paizo 官方 *Ultimate Magic* 法术设计基准及 `r/Pathfinder_RPG` 社区汇编，兼顾 1–12 级最高频实用法术与高阶标志性王牌，避免榜单被 17–20 级纸面理论法术占满。
4. **术士与法师独立建模**：两者共享官方奥术法表，但按“自发施法（有限已知位→高泛用、可重复倾泻、一术多用与超魔载体）”与“准备施法（无限法术书→控场、针对性准备、空间工具与触发/召唤）”分别独立选品与排位。
5. **排除与代表原则**：
   - 排除种族限定（如半精灵限定 *Paragon Surge*、风裔限定 *Windy Escape*）与特定神祇限定（如 *Deadeye's Lore*）法术，保持通用职业基线。
   - 四阵营对称系列（如 *Protection from Evil/Chaos/Good/Law*、*Magic Circle against ...*）仅以最常用的 `Evil` 版本占 1 席位代表，工程实现时可共用模板。
   - 阶梯重复系列（如 *Cure Wounds*、*Summon Monster*、*Summon Nature's Ally*、*Invisibility*）仅收录社区最具代表性的核心环级，不以同族占满多席。
6. **表格职业列口径**：7 个职业列中的 `排名/环级`（如 `1/3` 表示该职业第 1 名、3 环）仅表示**该法术入围该职业 Top 30 的位次与官方环级**；`-` 表示未入围该职业 Top 30（不代表该职业法表一定无法学习该法术，例如 `haste`、`dispel-magic`、`liberating-command` 在部分标 `-` 职业的官方完整法表中也可能存在）。
7. **命名与稳定 Slug 规范**：英文名采用自然语序（如 `Greater Dispel Magic`，对应 AoN 倒装词条 `Dispel Magic, Greater`；`Summon Monster III` 对应 AoN 词条 `Summon Monster 3`）；稳定英文 slug 采用全小写 ASCII kebab-case（`^[a-z0-9]+(-[a-z0-9]+)*$`），无撇号与逗号，便于作为后续内容 ID 与 Babele 映射键。

### 2.2 自动化级别定义（对齐 P1c / M2 单层 5 尺方格与指定在线 GM 边界）
- **`L1 全自动`**：单/多目标攻伤、治疗、标准数值修正或标准状态写入规则客观清晰，可按规则书直接完成自动结算并支持回滚。
- **`L2 半自动`**：涉及 5 尺方格模板、持续地形/光环、位移/高度、直觉插队、施法者等级驱散检定或条件触发，由系统提供模板/投骰/状态辅助，关键裁决由 GM 确认。
- **`L3 展示+记账`**：主要为非战探测、跨场景传送、长效环境防护或规则特例免疫（如 `death-ward`、`freedom-of-movement`），重点为消耗法术位、挂状态时长与输出提示卡。
- **`L4 手动滞后`**：**主观幻术**（如 `silent-image`、`shadow-conjuration`）、自由几何地形改写（如 `wall-of-stone`、`stone-shape`）、开放叙事问答/愿望/触发嵌套（如 `commune-with-nature`、`contingency`、`limited-wish`、`wish`、`miracle`、`time-stop`、`rope-trick`）以及完整怪物形态/独立召唤体管理（如 `shapechange`、`baleful-polymorph`、`summon-monster-3`），首版仅展示规则摘要与消耗记账，**明确滞后由 GM 手动处理**。

## 3. M2 核心七职业去重法术总表（共 128 条 / 210 席位）

> **排序方式**：按入围职业数降序 → 最高排名升序 → 最低环级升序 → 英文 slug 升序，便于审定时优先评估跨职业复用率最高的法术。

| 稳定英文 slug | 英文名 | 中文参考名 | 吟游诗人 | 牧师 | 德鲁伊 | 圣武士 | 游侠 | 术士 | 法师 | 出处 | 建议自动化级别 | 入选理由与自动化要点 |
| --- | --- | --- | :---: | :---: | :---: | :---: | :---: | :---: | :---: | --- | --- | --- |
| `dispel-magic` | Dispel Magic | 解除魔法 | 10/3 | 9/3 | 11/4 | 14/3 | - | 12/3 | 12/3 | CRB | L2 半自动 | 横跨 6 职业的通用解魔与反制基石；可自动投施法者等级检定，待解除目标效果由 GM 选定确认。 |
| `cure-light-wounds` | Cure Light Wounds | 治疗轻伤 | 14/1 | 11/1 | 13/1 | 18/1 | 12/2 | - | - | CRB | L1 全自动 | 跨越 5 职业的 1 环基础治疗与魔杖标准，兼顾对抗不死生物伤害；骰数与生命恢复可直接结算。 |
| `greater-dispel-magic` | Greater Dispel Magic | 高等解除魔法 | 19/5 | 20/6 | 25/6 | - | - | 25/6 | 26/6 | CRB | L2 半自动 | 高阶多效果与区域驱散核心；需支持多目标/多增益逐一检定并由 GM 确认生效结果。 |
| `freedom-of-movement` | Freedom of Movement | 行动自如 | 13/4 | 3/4 | 4/4 | - | 5/4 | - | - | CRB | L3 展示+记账 | 横跨 4 职业的 4 环顶级防护，彻底免除擒抱、麻痹与地形束缚；属特例免疫，挂状态并在受控时提示。 |
| `resist-energy` | Resist Energy | 抵抗能量伤害 | - | 8/2 | 6/2 | 9/2 | 6/1 | - | - | CRB | L1 全自动 | 横跨 4 职业的成长型元素抗力基准法术（游侠 1 环即得）；选定元素后直接写入对应元素抗力数值。 |
| `detect-magic` | Detect Magic | 侦测魔法 | 17/0 | 24/0 | - | - | - | 26/0 | 20/0 | CRB | L3 展示+记账 | 全游戏最高频 0 环探测戏法，涵盖魔法灵光发现与物品鉴定；信息披露交由 GM 展示。 |
| `haste` | Haste | 加速术 | 1/3 | - | - | - | - | 1/3 | 1/3 | CRB | L1 全自动 | 奥术与诗人公认第一群体增益（额外攻击、攻击/AC/反射加值与移速提升）；标准数值修正可自动写入。 |
| `grease` | Grease | 油腻术 | 2/1 | - | - | - | - | 4/1 | 3/1 | CRB | L2 半自动 | 1 环跨三职业常青树，兼具倒地控场、缴械与 +10 脱擒三用途；需模式选择、模板与每轮反射/特技确认。 |
| `glitterdust` | Glitterdust | 闪光尘 | 3/2 | - | - | - | - | 2/2 | 2/2 | CRB | L2 半自动 | 2 环奥术常青树，无视法抗兼顾反隐身与多轮范围致盲；需模板、首轮及每轮末意志豁免追踪。 |
| `lesser-restoration` | Lesser Restoration | 次等复原术 | - | 10/2 | 17/2 | 3/1 | - | - | - | CRB | L2 半自动 | 解除属性伤害、疲乏与缓解力竭的核心低环恢复（圣武士 1 环性价比极高）；投 1d4 并由 GM/玩家指定恢复属性。 |
| `mirror-image` | Mirror Image | 镜影术 | 4/2 | - | - | - | - | 3/2 | 11/2 | CRB | L2 半自动 | 2 环奥术/诗人公认最强物理自保；规则为确定性镜像计数与随机挡刀（非主观幻术），系统维护层数并由 GM 确认命中。 |
| `death-ward` | Death Ward | 防死结界 | - | 4/4 | 24/5 | 12/4 | - | - | - | CRB | L3 展示+记账 | 中后期刚需防护，免疫即死效果、负能量与能量吸取；属于规则特例免疫，适合状态标记+裁决提示。 |
| `dimension-door` | Dimension Door | 任意门 | 8/4 | - | - | - | - | 5/4 | 5/4 | CRB | L2 半自动 | 4 环瞬发跨障、救场与脱擒机动核心；落点校验、同行者携带与余回合动作终止需 GM 确认。 |
| `protection-from-evil` | Protection from Evil | 防护邪恶 | - | 6/1 | - | 6/1 | - | - | 19/1 | CRB | L2 半自动 | 1 环核心防护，提供对抗邪恶偏斜/抗力、免疫心智控制重投及阻挡召唤物接触；条件性加值与反控需半自动确认。 |
| `invisibility` | Invisibility | 隐形术 | 6/2 | - | - | - | - | 10/2 | 10/2 | CRB | L2 半自动 | 2 环侦察、潜行与辅助施法基准法术；可挂隐形状态与修正提示，破隐条件与感知对抗由 GM 确认。 |
| `greater-invisibility` | Greater Invisibility | 高等隐形术 | 7/4 | - | - | - | - | 7/4 | 13/4 | CRB | L2 半自动 | 4 环战斗核心隐形，攻击与施法不破隐；系统维护隐形状态与攻防修正，反隐与定位由 GM 确认。 |
| `wall-of-stone` | Wall of Stone | 石墙术 | - | 23/5 | - | - | - | 20/5 | 7/5 | CRB | L4 手动滞后 | 5 环公认最强永久地形分割墙（可塑为墙/桥/穹顶且无视法抗）；自由几何塑形、承重与围困反射豁免须由 GM 手动绘墙与裁决。 |
| `heightened-awareness` | Heightened Awareness | 警觉提升 | 22/1 | - | 22/1 | - | 9/1 | - | - | ACG p.183 | L2 半自动 | 长效察觉与知识加值，且可在投先攻时提前结束以换取 +4 先攻；需支持先攻阶段主动消耗触发。 |
| `slow` | Slow | 缓慢术 | 15/3 | - | - | - | - | 16/3 | 15/3 | CRB | L1 全自动 | 3 环友军安全多目标行动经济压制，废除敌方全力攻击并降 AC/反射/移速；豁免与标准缓慢状态可自动结算。 |
| `liberating-command` | Liberating Command | 解放指令 | 23/1 | - | - | 19/1 | 16/1 | - | - | UC p.233 | L2 半自动 | 1 环直觉动作赋予队友立即投掷带高额加值的脱逃术摆脱擒抱；需直觉插队与战技/CMD 对抗确认。 |
| `entangle` | Entangle | 纠缠术 | - | - | 1/1 | - | 7/1 | - | - | CRB | L2 半自动 | 德鲁伊与游侠 1 环标志性大范围控场，强力压制移动与攻击；需 40 尺模板、每轮豁免与困难地形标记。 |
| `barkskin` | Barkskin | 树肤术 | - | - | 2/2 | - | 4/2 | - | - | CRB | L1 全自动 | 长效成长型天生护甲增强加值，德鲁伊、游侠及动物伙伴高频常驻；按施法者等级自动计算修正。 |
| `heal` | Heal | 医疗术 | - | 2/6 | 27/7 | - | - | - | - | CRB | L1 全自动 | 牧师 6 环/德鲁伊 7 环终极战中大额恢复并一口气清除多种严重异常；按施法者等级自动计算恢复量并列清异常清单。 |
| `air-walk` | Air Walk | 凌空微步 | - | 14/4 | 3/4 | - | - | - | - | CRB | L2 半自动 | 神术体系核心立体机动手段，规避地面障碍与近战；需结合高度状态与 GM 移动确认。 |
| `fly` | Fly | 飞行术 | - | - | - | - | - | 6/3 | 4/3 | CRB | L2 半自动 | 3 环奥术里程碑机动增益，规避近战与地面地形；涉及高度与飞行技能检定，单层方格需 GM 确认。 |
| `divine-favor` | Divine Favor | 神恩术 | - | 12/1 | - | 5/1 | - | - | - | CRB | L1 全自动 | 牧师与圣武士 1 环招牌自强，提供稀缺的幸运攻击与伤害加值；数值随施法者等级自动计算。 |
| `teleport` | Teleport | 传送术 | - | - | - | - | - | 14/5 | 6/5 | CRB | L3 展示+记账 | 5 环团队跨场景战略机动基石；可辅助投掷熟悉度偏差百分骰，具体落点与遭遇由 GM 裁决。 |
| `bless` | Bless | 祝福术 | - | 7/1 | - | 10/1 | - | - | - | CRB | L1 全自动 | 1 环全队攻击与抗恐惧标准士气增益，低中级高频开局术；可直接向友方批量写入标准修正。 |
| `longstrider` | Longstrider | 大步奔行 | - | - | 15/1 | - | 8/1 | - | - | CRB | L1 全自动 | 1 环小时级 +10 尺基础地面速度，德鲁伊与游侠极易常驻；直接写入地面速度增强加值。 |
| `spike-growth` | Spike Growth | 荆棘丛生 | - | - | 8/3 | - | 11/2 | - | - | CRB | L2 半自动 | 小时级隐蔽地形伤害与移动减速控场（游侠 2 环即获）；需方格区域移动触发计步伤害与反射检定确认。 |
| `black-tentacles` | Black Tentacles | 黑触手 | - | - | - | - | - | 13/4 | 8/4 | CRB | L2 半自动 | 4 环奥术招牌区域擒抱控场，对施法者威胁极大；需方格模板、每轮战技检定与 GM 确认。 |
| `mage-armor` | Mage Armor | 法师护甲 | - | - | - | - | - | 9/1 | 16/1 | CRB | L1 全自动 | 1 环小时级 +4 力场护甲 AC（可对抗虚体接触），低中级奥术常备基石；标准 AC 修正可自动结算。 |
| `greater-magic-fang` | Greater Magic Fang | 高等魔牙术 | - | - | 9/3 | - | 10/3 | - | - | CRB | L1 全自动 | 德鲁伊与游侠 3 环小时级天生武器增强，动物伙伴与野性形态核心；按施法者等级自动写入武器加值。 |
| `stinking-cloud` | Stinking Cloud | 臭云术 | - | - | - | - | - | 17/3 | 9/3 | CRB | L2 半自动 | 3 环强韧豁免范围反胃控场基准法术，令成片敌人丧失标准动作；需 20 尺遮蔽模板与滞留状态追踪。 |
| `emergency-force-sphere` | Emergency Force Sphere | 应急力场球 | - | - | - | - | - | 11/4 | 23/4 | Cheliax p.23 | L2 半自动 | 4 环直觉动作力场穹顶，社区公认奥术保命王牌；涉直觉打断时点与阻断线效，需模板与 GM 确认。 |
| `silence` | Silence | 沉默术 | 12/2 | 19/2 | - | - | - | - | - | CRB | L2 半自动 | 诗人/牧师 2 环强力反施法与潜行控场（施于物体可避开敌方豁免）；需 20 尺静音模板与施法语音阻断提示。 |
| `web` | Web | 蛛网术 | - | - | - | - | - | 18/2 | 14/2 | CRB | L2 半自动 | 2 环持久范围纠缠+掩蔽控场基准法术，中高级仍有效；需 20 尺模板、锚点校验、抓握状态与点燃交互确认。 |
| `sleet-storm` | Sleet Storm | 雪雨暴 | - | - | 16/3 | - | - | - | 22/3 | CRB | L2 半自动 | 3 环无豁免、无视法抗超大范围致盲与极端滑倒地形；需 40 尺模板、视线遮蔽与移动特技检定确认。 |
| `restoration` | Restoration | 复原术 | - | 16/4 | - | 17/4 | - | - | - | CRB | L3 展示+记账 | 牧师与圣武士 4 环清除永久负向等级与属性吸取的刚需恢复术；记录耗材并辅助清理负向等级与属性损伤。 |
| `guidance` | Guidance | 神导术 | - | 18/0 | 18/0 | - | - | - | - | CRB | L1 全自动 | 0 环高频小增益，赋予单次攻击/豁免/技能检定 +1 表现加值；可自动挂载单次消耗型修正。 |
| `delay-poison` | Delay Poison | 延缓毒素 | - | - | - | 29/2 | 18/1 | - | - | CRB | L3 展示+记账 | 低环小时级暂时免疫一切毒素伤害与效果，待战后再行根除；记录状态与到期倒计时即可。 |
| `silent-image` | Silent Image | 无声幻影 | 18/1 | - | - | - | - | - | 18/1 | CRB | L4 手动滞后 | 1 环最具创造力的主观幻术（Figment），用于战术欺骗与视线阻隔；互动判定与识破时机完全依赖 GM 裁决。 |
| `burst-of-radiance` | Burst of Radiance | 光耀爆发 | - | 26/2 | 21/2 | - | - | - | - | CoP p.29 | L2 半自动 | 神术少见的 2 环远程范围致盲/目眩控场并兼顾对抗邪恶伤害；需范围模板与阵营判定。 |
| `overland-flight` | Overland Flight | 长途飞行 | - | - | - | - | - | 24/5 | 21/5 | CRB | L2 半自动 | 5 环小时级全天候飞行标准配置，解放 3 环法术位；持续时间长，高度与机动仍需单层地图 GM 确认。 |
| `true-seeing` | True Seeing | 真知术 | - | 21/5 | - | - | - | - | 28/6 | CRB | L3 展示+记账 | 中后期破除隐身、幻术与变形的终极视觉保障；挂接真知状态，真实形态与可见性由 GM 披露。 |
| `prayer` | Prayer | 祈祷术 | - | 25/3 | - | 22/3 | - | - | - | CRB | L1 全自动 | 牧师/圣武士 3 环无豁免 40 尺群体幸运增益兼削弱周围敌人（攻击/伤害/豁免/技能 ±1）；标准修正可批量自动写入。 |
| `shadow-conjuration` | Shadow Conjuration | 幽影咒法术 | 27/4 | - | - | - | - | 23/4 | - | CRB | L4 手动滞后 | 诗人/术士 4 环一术多用工具箱，以 20% 真实度模拟低环咒法；涉主观识破豁免、嵌套复制任意法术与比例折算，须手动滞后。 |
| `break-enchantment` | Break Enchantment | 破除结界 | 29/4 | - | - | 25/4 | - | - | - | CRB | L2 半自动 | 解除附魔、诅咒与石化等顽固异常的核心恢复术；可自动投施法者等级检定，具体移除条目由 GM 确认。 |
| `burst-of-speed` | Burst of Speed | 爆发疾速 | - | - | - | 26/3 | 26/3 | - | - | UC p.225 | L2 半自动 | 迅捷动作大幅提速且可穿越敌人空间不引借机；需与移动引导及借机提示模块联动确认。 |
| `remove-curse` | Remove Curse | 移除诅咒 | - | 27/3 | - | 30/3 | - | - | - | CRB | L2 半自动 | 牧师与圣武士 3 环解除各类诅咒与诅咒物品绑定的经典恢复术；自动投施法者等级检定，由 GM 确认解除项。 |
| `time-stop` | Time Stop | 时间停止 | - | - | - | - | - | 29/9 | 29/9 | CRB | L4 手动滞后 | 9 环奥术终极节奏统治，获得 1d4+1 轮隔离铺场时间；涉及临时回合插入与延迟生效规则，须由 GM 手动掌控。 |
| `wish` | Wish | 祈愿术 | - | - | - | - | - | 30/9 | 30/9 | CRB | L4 手动滞后 | 9 环终极万能奥术，涵盖跨职业法术复制、永久固有属性提升与开放许愿；非标许愿条款完全依赖 GM 裁决。 |
| `heros-defiance` | Hero's Defiance | 英雄抗争 | - | - | - | 1/1 | - | - | - | APG p.226 | L2 半自动 | 圣武士 1 环公认保命神术：将倒地时直觉触发强化圣疗逆转濒死；涉致命伤拦截时点需 GM 确认。 |
| `instant-enemy` | Instant Enemy | 宿敌转化 | - | - | - | - | 1/3 | - | - | APG p.229 | L1 全自动 | 游侠公认全职业第一神术：迅捷动作无豁免将任意目标视为最高宿敌；可自动叠加游侠最高宿敌加值。 |
| `blessing-of-fervor` | Blessing of Fervor | 热忱祝福 | - | 1/4 | - | - | - | - | - | APG p.205 | L2 半自动 | 牧师公认 4 环第一群体增益，对标加速术且支持每轮自选收益；需轮初选项切换提示。 |
| `grace` | Grace | 优雅步态 | - | - | - | 2/1 | - | - | - | APG p.226 | L2 半自动 | 圣武士 1 环迅捷动作核心，本轮移动不触发借机，切入战线或救人极强；需与移动借机提示联动。 |
| `gravity-bow` | Gravity Bow | 重力弓 | - | - | - | - | 2/1 | - | - | APG p.226 | L1 全自动 | 游侠 1 环弓箭核心自强，将弓箭武器伤害骰提升一档；可直接映射伤害骰升级规则自动结算。 |
| `lead-blades` | Lead Blades | 重铅刃 | - | - | - | - | 3/1 | - | - | APG p.230 | L1 全自动 | 游侠 1 环近战核心自强，将近战武器伤害骰提升一档；可直接映射伤害骰升级规则自动结算。 |
| `holy-sword` | Holy Sword | 圣剑术 | - | - | - | 4/4 | - | - | - | CRB | L2 半自动 | 圣武士 4 环招牌终极增益，令武器变为 +5 神圣并自带反邪恶法阵；武器附魔与附带光环需半自动确认。 |
| `good-hope` | Good Hope | 希望之光 | 5/3 | - | - | - | - | - | - | CRB | L1 全自动 | 吟游诗人 3 环专属全队士气全能增益（攻击/伤害/豁免/技能均 +2），与英勇鼓舞叠加；标准修正可自动写入。 |
| `breath-of-life` | Breath of Life | 生命吐息 | - | 5/5 | - | - | - | - | - | CRB | L2 半自动 | 牧师 5 环战中急救复活神术，1 轮内挽回刚阵亡队友且无昂贵耗材；涉死亡阈值判定需 GM 确认。 |
| `wall-of-thorns` | Wall of Thorns | 荆棘之墙 | - | - | 5/5 | - | - | - | - | CRB | L2 半自动 | 德鲁伊 5 环标志性无豁免霸道控场墙，按力量检定与 AC 结算穿行伤害；需墙体模板与穿行检定半自动提示。 |
| `bless-weapon` | Bless Weapon | 祝福武器 | - | - | - | 7/1 | - | - | - | CRB | L2 半自动 | 圣武士 1 环经典附魔，对邪恶目标穿透善良减伤并自动确认重击；重击自动确认需阵营条件判定。 |
| `faerie-fire` | Faerie Fire | 妖火术 | - | - | 7/1 | - | - | - | - | CRB | L2 半自动 | 德鲁伊 1 环无豁免破除隐身、模糊与移位神技；需区域模板命中标记与移除隐蔽状态。 |
| `paladins-sacrifice` | Paladin's Sacrifice | 圣武士牺牲 | - | - | - | 8/2 | - | - | - | APG p.234 | L2 半自动 | 圣武士 2 环直觉动作替濒危队友代受全部伤害与异常；涉伤害/效果转嫁时点需 GM 确认。 |
| `fireball` | Fireball | 火球术 | - | - | - | - | - | 8/3 | - | CRB | L1 全自动 | 术士标志性 3 环范围火焰爆发与超魔载体（Paizo 官方基准法术）；范围模板+反射减半+火焰抗力可自动结算。 |
| `heroism` | Heroism | 英雄气概 | 9/2 | - | - | - | - | - | - | CRB | L1 全自动 | 诗人 2 环提前获得的 10 分钟/级全检定士气加值（攻击/豁免/技能 +2）；标准修正可直接自动写入。 |
| `flame-strike` | Flame Strike | 烈焰风暴 | - | - | 10/4 | - | - | - | - | CRB | L1 全自动 | 德鲁伊 4 环经典柱状爆发，一半火焰一半神圣能量以缓解火抗；需拆分两段伤害类型自动结算。 |
| `saving-finale` | Saving Finale | 救命终曲 | 11/1 | - | - | - | - | - | - | APG p.241 | L2 半自动 | 吟游诗人 1 环招牌直觉救场，主动结束表演令队友重投失败豁免；涉表演终止与豁免重投确认。 |
| `litany-of-righteousness` | Litany of Righteousness | 正义祷文 | - | - | - | 11/2 | - | - | - | UC p.235 | L2 半自动 | 圣武士 2 环迅捷爆发增伤，令邪恶目标受善良阵营攻击承受双倍伤害；涉阵营条件与翻倍结算需 GM 确认。 |
| `obscuring-mist` | Obscuring Mist | 隐雾术 | - | - | 12/1 | - | - | - | - | CRB | L2 半自动 | 1 环瞬时遮蔽视线，防远程集火与掩护撤退；需 20 尺雾区模板与 20%/50% 隐蔽失手率提示。 |
| `shield-of-faith` | Shield of Faith | 虔诚护盾 | - | 13/1 | - | - | - | - | - | CRB | L1 全自动 | 牧师 1 环成长型偏斜 AC 增益，全程实用且可作用于队友；按施法者等级自动计算偏斜加值。 |
| `protection-from-energy` | Protection from Energy | 防护能量伤害 | - | - | - | - | 13/2 | - | - | CRB | L1 全自动 | 游侠 2 环提前获得的元素伤害吸收池，有效抵御高额单次爆发；按施法者等级自动建池并扣减对应元素伤害。 |
| `greater-angelic-aspect` | Greater Angelic Aspect | 高等天使形态 | - | - | - | 13/4 | - | - | - | CoP p.28 | L2 半自动 | 圣武士 4 环强力变身增益（高速飞行、元素免疫/抗力、DR 与光环）；多效果需状态组合与 GM 复核。 |
| `aspect-of-the-falcon` | Aspect of the Falcon | 猎鹰形态 | - | - | - | - | 14/1 | - | - | APG p.203 | L1 全自动 | 游侠 1 环远程输出与侦察增益，提供弓箭命中与重击威胁调整；数值修正清晰可自动写入。 |
| `goodberry` | Goodberry | 神莓术 | - | - | 14/1 | - | - | - | - | CRB | L3 展示+记账 | 德鲁伊 1 环高效战外续航与补给手段；记录剩余浆果数与单日 8 点治疗上限即可。 |
| `magic-missile` | Magic Missile | 魔法飞弹 | - | - | - | - | - | 15/1 | - | CRB | L1 全自动 | 1 环力场基准法术：必中、无豁免、可伤虚体并可分摊目标，术士高效补刀利器；可全自动分弹结算。 |
| `greater-magic-weapon` | Greater Magic Weapon | 高等魔化武器 | - | - | - | 15/3 | - | - | - | CRB | L1 全自动 | 圣武士 3 环小时级武器增强加值，与神圣联结叠加性价比极高；按施法者等级自动写入武器增强。 |
| `strong-jaw` | Strong Jaw | 强力巨颚 | - | - | - | - | 15/3 | - | - | APG p.247 | L1 全自动 | 游侠 3 环动物伙伴输出倍增神术，令天生武器伤害骰连升两档；可直接映射伤害骰双档升级规则。 |
| `divine-power` | Divine Power | 神力术 | - | 15/4 | - | - | - | - | - | CRB | L1 全自动 | 战斗牧师 4 环爆发王牌，提供幸运攻伤加值、临时生命与额外攻击；标准数值增益可自动写入。 |
| `gallant-inspiration` | Gallant Inspiration | 英勇激励 | 16/2 | - | - | - | - | - | - | APG p.225 | L2 半自动 | 诗人 2 环直觉动作事后补加 2d4 逆转关键攻击或技能失手；需支持对刚完成检定的事后补正确认。 |
| `shield-other` | Shield Other | 护卫他人 | - | - | - | 16/2 | - | - | - | CRB | L2 半自动 | 圣武士 2 环小时级分担脆皮队友一半伤害，配合迅捷自疗极强；需在目标受伤时提示半伤转嫁至施法者。 |
| `abundant-ammunition` | Abundant Ammunition | 充盈弹药 | - | - | - | - | 17/1 | - | - | UC p.222 | L3 展示+记账 | 持续补给普通与特殊材质箭矢，弓箭游侠必备经济续航；标记容器与持续时间即可。 |
| `color-spray` | Color Spray | 七彩喷射 | - | - | - | - | - | - | 17/1 | CRB | L2 半自动 | 低级奥术最强一发清场控场，按目标生命骰分段施加昏迷/目盲/震慑；需锥形模板与 HD 分档查表。 |
| `magic-vestment` | Magic Vestment | 魔化法衣 | - | 17/3 | - | - | - | - | - | CRB | L1 全自动 | 牧师 3 环小时级护甲/盾牌增强加值，大幅节省中期装备资金；按施法者等级自动写入护甲/盾牌增强。 |
| `feather-step` | Feather Step | 轻羽步 | - | - | - | - | 19/1 | - | - | APG p.221 | L2 半自动 | 游侠 1 环无视困难地形（含可五尺快步），配合队友地形控场极佳；需在移动引导中豁免地形减速。 |
| `create-pit` | Create Pit | 造坑术 | - | - | - | - | - | 19/2 | - | APG p.213 | L2 半自动 | 2 环无视法抗的反射落穴控场，分割战场极佳；涉及落坑深度、坠落伤害与攀爬脱困，需模板与 GM 确认。 |
| `aqueous-orb` | Aqueous Orb | 水球术 | - | - | 19/3 | - | - | - | - | APG p.202 | L2 半自动 | 德鲁伊 3 环可操控移动控场，兼具非致命伤害、卷入吞噬与强制位移；需模板移动与 GM 确认。 |
| `endure-elements` | Endure Elements | 忍受环境 | - | - | - | - | 20/1 | - | - | CRB | L3 展示+记账 | 游侠 1 环 24 小时极端气候生存保障，不提供战斗元素抗力；仅需记录长效环境免疫标记。 |
| `vanish` | Vanish | 消逝术 | 20/1 | - | - | - | - | - | - | APG p.253 | L2 半自动 | 吟游诗人 1 环短效隐身，低级保命、撤退与偷袭极佳；同隐形术处理状态标记与破隐确认。 |
| `saddle-surge` | Saddle Surge | 鞍上疾涌 | - | - | - | 20/2 | - | - | - | APG p.240 | L2 半自动 | 骑乘流圣武士 2 环招牌高额冲锋增伤；加值按实际移动距离动态折算，需结合移动步数半自动确认。 |
| `call-lightning` | Call Lightning | 召雷术 | - | - | 20/3 | - | - | - | - | CRB | L2 半自动 | 德鲁伊 3 环省位持续输出，单次施放可多轮降雷；需维护剩余雷击次数与环境增幅确认。 |
| `feather-fall` | Feather Fall | 羽落术 | 21/1 | - | - | - | - | - | - | CRB | L3 展示+记账 | 1 环直觉动作防坠落救命手段，诗人低环经典应急牌；记录直觉触发与免坠落伤状态即可。 |
| `pass-without-trace` | Pass without Trace | 无踪步 | - | - | - | - | 21/1 | - | - | CRB | L3 展示+记账 | 游侠 1 环小时级隐匿足迹与反追踪核心，野外渗透常用；仅需状态标记与持续时间记账。 |
| `shield` | Shield | 护盾术 | - | - | - | - | - | 21/1 | - | CRB | L1 全自动 | 术士 1 环 +4 盾牌 AC 并免疫魔法飞弹，与法师护甲完美叠加；数值修正与飞弹免疫标记可自动写入。 |
| `litany-of-escape` | Litany of Escape | 逃脱祷文 | - | - | - | 21/3 | - | - | - | UC p.234 | L2 半自动 | 圣武士 3 环迅捷动作无豁免瞬移受困/被擒队友 10 尺脱困；需目标格校验与 GM 确认位置。 |
| `wind-wall` | Wind Wall | 风墙术 | - | - | - | - | 22/2 | - | - | CRB | L2 半自动 | 游侠 2 环提前获得的反普通远程弹矢与阻隔毒云屏障；需线型模板并在远程穿越时由 GM 确认偏转。 |
| `enervation` | Enervation | 弱能术 | - | - | - | - | - | 22/4 | - | CRB | L1 全自动 | 术士 4 环无豁免远程接触削弱利器，直接施加 1d4 临时负向等级；命中与负向等级计数可自动结算。 |
| `plane-shift` | Plane Shift | 异界传送 | - | 22/5 | - | - | - | - | - | CRB | L3 展示+记账 | 牧师 5 环跨位面战略旅行核心，亦可用作高危接触放逐；跨位面落点偏移及进攻放逐交由 GM 裁决。 |
| `stone-call` | Stone Call | 唤石术 | - | - | - | - | 23/2 | - | - | APG p.247 | L2 半自动 | 游侠 2 环无豁免、无视法抗的大范围即时钝击伤害与困难地形制造；需 40 尺模板自动结算伤害并标记地形。 |
| `archons-aura` | Archon's Aura | 执政官灵光 | - | - | - | 23/3 | - | - | - | UM p.206 | L2 半自动 | 长效光环削弱周围敌人的攻击、豁免与防御；需追踪进入光环目标及首次豁免。 |
| `stone-shape` | Stone Shape | 塑石术 | - | - | 23/3 | - | - | - | - | CRB | L4 手动滞后 | 德鲁伊 3 环地下城破墙开路与战术地形重塑利器；自由三维造型与场景结构破坏高度依赖 GM 裁决。 |
| `confusion` | Confusion | 困惑术 | 24/3 | - | - | - | - | - | - | CRB | L2 半自动 | 群体心智控场，吟游诗人 3 环提前获得；系统可按轮自动投 d100 随机行为表，由 GM 确认目标动作。 |
| `darkvision` | Darkvision | 黑暗视觉 | - | - | - | - | 24/3 | - | - | CRB | L3 展示+记账 | 游侠 3 环小时级感官保障，解决无黑暗视觉角色的夜间与地下城侦察；挂接视觉状态与时长即可。 |
| `magic-circle-against-evil` | Magic Circle against Evil | 反邪恶法阵 | - | - | - | 24/3 | - | - | - | CRB | L2 半自动 | 10 分钟/级 10 尺群体防邪恶光环（偏斜/抗力/防心智控制/防召唤）；光环范围与阵营条件需半自动确认。 |
| `contingency` | Contingency | 触发术 | - | - | - | - | - | - | 24/6 | CRB | L4 手动滞后 | 法师 6 环标志性预设触发保命与破局手段；自然语言触发条件与嵌套延迟施法须由 GM 人工裁决。 |
| `ear-piercing-scream` | Ear-Piercing Scream | 刺耳尖啸 | 25/1 | - | - | - | - | - | - | UM p.218 | L1 全自动 | 吟游诗人稀缺的 1 环强韧豁免晕眩控制，补足意志系盲区；单体伤害、豁免与晕眩状态可直接结算。 |
| `rope-trick` | Rope Trick | 魔绳术 | - | - | - | - | - | - | 25/2 | CRB | L4 手动滞后 | 法师 2 环经典地下城安全休整与准备法术工具；异次元入口隐蔽、空间容量与外界交互高度依赖 GM 裁决。 |
| `fickle-winds` | Fickle Winds | 善变之风 | - | - | - | - | 25/3 | - | - | UM p.219 | L2 半自动 | 游侠 3 环提前获得的进阶风墙，阻挡敌方箭矢且不碍己方射击；涉远程攻击判定拦截需 GM 确认。 |
| `see-invisibility` | See Invisibility | 识破隐形 | 26/3 | - | - | - | - | - | - | CRB | L3 展示+记账 | 2 环稳定反隐感知手段，持续 10 分钟/级；挂接反隐状态标记，隐形棋子可见性由 GM 同步。 |
| `sirocco` | Sirocco | 热风术 | - | - | 26/6 | - | - | - | - | APG p.244 | L2 半自动 | 德鲁伊 6 环持续区域火焰伤害、击倒兼施加疲乏/力竭的顶级控场；需柱状模板、每轮豁免与多层状态推进。 |
| `angelic-aspect` | Angelic Aspect | 天使形态 | - | - | - | 27/3 | - | - | - | CoP p.28 | L2 半自动 | 圣武士 3 环一体式自强（飞行、抗力、低阶减伤与防护）；多项复合效果需状态挂接与确认。 |
| `life-bubble` | Life Bubble | 生命泡 | - | - | - | - | 27/3 | - | - | APG p.230 | L3 展示+记账 | 游侠 3 环提前两环获得的团队跨环境防护，抵御窒息、极端温压与毒云；挂长效环境免疫状态即可。 |
| `summon-monster-3` | Summon Monster III | 三级怪物召唤术 | - | - | - | - | - | - | 27/3 | CRB | L4 手动滞后 | 法师招牌召唤系代表环级（兼具战斗、侦察与类法术控场）；召唤独立生物实体、多模板与动作管理在首版滞后手动处理。 |
| `disintegrate` | Disintegrate | 解离术 | - | - | - | - | - | 27/6 | - | CRB | L1 全自动 | 术士 6 环高爆发单体射线兼破除力场障壁；常规对生物攻击、强韧豁免与伤害可全自动结算（破墙由 GM 裁决）。 |
| `remove-paralysis` | Remove Paralysis | 移除麻痹 | - | - | - | 28/2 | - | - | - | CRB | L2 半自动 | 圣武士 2 环即时解除麻痹、定身或提供重投机会；按目标人数处理直接清除或加值重投。 |
| `aspect-of-the-wolf` | Aspect of the Wolf | 恶狼形态 | - | - | - | - | 28/4 | - | - | APG p.204 | L2 半自动 | 游侠 4 环增强体能与嗅觉，并允许迅捷动作无借机绊摔；含战技动作交互需半自动确认。 |
| `baleful-polymorph` | Baleful Polymorph | 恶性变形术 | - | - | 28/5 | - | - | - | - | CRB | L4 手动滞后 | 强力双豁免单体彻底失效术；涉及目标永久重塑为动物形态、装备融合与心智改写，高度依赖 GM 裁决。 |
| `greater-heroism` | Greater Heroism | 高等英雄气概 | 28/5 | - | - | - | - | - | - | CRB | L1 全自动 | 诗人 5 环高阶全能强化，+4 士气加值、免疫恐惧并附带临时生命；数值与临时生命池可直接结算。 |
| `raise-dead` | Raise Dead | 死者复活 | - | 28/5 | - | - | - | - | - | CRB | L3 展示+记账 | 牧师 5 环团队标准复活保障，消耗昂贵钻石并附带永久负向等级；记录耗材、状态恢复与负向等级即可。 |
| `limited-wish` | Limited Wish | 有限祈愿术 | - | - | - | - | - | 28/7 | - | CRB | L4 手动滞后 | 术士 7 环应急万能钥匙，可跨职业复制低环法术或施加特殊效果；动态跨法表复用与非标请求须由 GM 裁决。 |
| `tree-stride` | Tree Stride | 林木跃迁 | - | - | - | - | 29/4 | - | - | CRB | L3 展示+记账 | 游侠 4 环森林环境高机动多跳跃迁；记录剩余跃迁次数与持续时间，树木位置与落点由 GM 确认。 |
| `blade-barrier` | Blade Barrier | 剑刃障壁 | - | 29/6 | - | - | - | - | - | CRB | L2 半自动 | 牧师 6 环高额力场伤害墙与掩蔽分割；需墙体模板绘制、穿行豁免与半自动伤害结算。 |
| `transport-via-plants` | Transport via Plants | 借木传送 | - | - | 29/6 | - | - | - | - | CRB | L3 展示+记账 | 德鲁伊 6 环无距离限制植物间长程传送；属跨场景旅行工具，记账消耗并由 GM 处理目的地即可。 |
| `commune-with-nature` | Commune with Nature | 通晓自然 | - | - | - | - | 30/4 | - | - | CRB | L4 手动滞后 | 游侠 4 环野外大范围情报探测核心；反馈内容完全依赖剧情地理与 GM 叙事裁决。 |
| `irresistible-dance` | Irresistible Dance | 狂舞术 | 30/6 | - | - | - | - | - | - | CRB | L2 半自动 | 诗人 6 环提前获得的近乎无解单体强控，豁免成功仍至少受控 1 轮；挂标准罚值与禁移动状态，借机由 GM 确认。 |
| `miracle` | Miracle | 神迹术 | - | 30/9 | - | - | - | - | - | CRB | L4 手动滞后 | 牧师 9 环终极神术，可免耗材复制大量法术或祈求神祇直接干预；开放式神迹效果必须由 GM 裁决。 |
| `shapechange` | Shapechange | 形体变化 | - | - | 30/9 | - | - | - | - | CRB | L4 手动滞后 | 德鲁伊 9 环终极可变形态变形神术，可每轮切换多种怪物形态与特殊能力；规则体量巨大且强依赖 GM 裁决。 |

## 4. 审阅历史（已按推荐项批准，以下备选不生效）

建议保持表内 128 项，按共享度先做低中环常用条目。审阅时只需指出不想保留的条目、替换法术和希望调整的优先级。以下备选理由供查阅，不要求逐项回复。

1. **范围**：推荐保留核心书 95 项及其余 33 项，若只跑核心书，再单独出替补名单。
2. **计数**：推荐 0 环也占榜位，阶梯法术只做实际入围条目，避免模板变成无限追加内容。
3. **手裁**：推荐保留 14 项 L4 席位，初期只做消耗、展示和手动入口，不用第 31 名补位。

### 可选替换与边界说明

1. **Player Companion 小册子条目是否保留**：本草案共包含 4 条出自 Paizo *Player Companion* 系列的社区超高口碑法术——`emergency-force-sphere`（*Cheliax, Empire of Devils* p.23，常在严格桌面引发平衡争议）、`burst-of-radiance`（*Champions of Purity* p.29）、`angelic-aspect` 与 `greater-angelic-aspect`（*Champions of Purity* p.28）。若审定希望严格限定在精装主线规则书（CRB/APG/UM/UC/ACG）内，建议分别以 `wall-of-force` / `resilient-sphere`（术士/法师）、`spiritual-weapon` / `flaming-sphere`（牧师/德鲁伊）、`daylight` / `dispel-evil`（圣武士）平替。
2. **游侠非核心占比与 *Sense Vitals* 取舍**：游侠 CRB 1–4 环强力法术池天然较窄（本榜 CRB 16 / 非核心 14），已剔除出自 *Dirty Tactics Toolbox* 的 `sense-vitals` 而优先采用 CRB `darkvision`。若审定希望纳入社区高频偷袭增伤法术 `sense-vitals`（游侠 2 环），可直接替换 `darkvision` 或 `endure-elements`。
3. **阶梯系列法术的展开策略**：当前仅收录 `summon-monster-3` 作为召唤系代表、未单列 *Summon Nature's Ally*、*Cure Moderate/Serious Wounds*、*Communals*（如 *Communal Resist Energy*）及四阵营其余三变体（*Chaos/Good/Law*）。请审定 M2 交付口径是“按去重表逐条实装”还是“对同族模板法术统一展开支持”。
4. **0 环戏法/神祷**：`detect-magic` 与 `guidance` 各占 4 席和 2 席，合计 6 席。若改为单列 0 环包，可释放这 6 席给更高环级法术。
5. **高阶 9 环王牌 vs 低中环高频法术的 M2 工程优先级**：`wish`、`miracle`、`time-stop`、`shapechange` 与 `limited-wish` 属于社区必认的职业顶峰招牌，但全部落在 `L4 手动滞后` 且多在 15–17+ 级才出场。请审定是否在 Top 30 榜单中保留其展示/记账席位，或把 M2 首批自动化精力向 1–5 环高频战斗法术倾斜。
6. **`wall-of-stone`、`baleful-polymorph`、`summon-monster-3` 的自动化分级边界**：三者规则虽非主观幻术，但在“单层 5 尺方格 + 首版战斗结算”边界下，自由几何筑墙、完整动物形态重写与独立召唤生物体均极度依赖 GM 手动管理，故草案暂标 `L4 手动滞后`；若 M2 后期引入墙体绘制器或召唤物生成器，可平滑升级为 `L2 半自动`。

## 5. 出版出处简称与公开参考资料

### 5.1 表中规则书出处简称对照
- **CRB**：*Pathfinder Roleplaying Game: Core Rulebook*
- **APG**：*Pathfinder Roleplaying Game: Advanced Player's Guide*
- **UM**：*Pathfinder Roleplaying Game: Ultimate Magic*
- **UC**：*Pathfinder Roleplaying Game: Ultimate Combat*
- **ACG**：*Pathfinder Roleplaying Game: Advanced Class Guide*
- **CoP**：*Pathfinder Player Companion: Champions of Purity*
- **Cheliax**：*Pathfinder Companion: Cheliax, Empire of Devils*

### 5.2 官方规则与职业法术表核对来源
- Archives of Nethys PF1 官方职业法术表：
  - 吟游诗人（Bard）：<https://www.aonprd.com/Spells.aspx?Class=Bard>
  - 牧师（Cleric）：<https://www.aonprd.com/Spells.aspx?Class=Cleric>
  - 德鲁伊（Druid）：<https://www.aonprd.com/Spells.aspx?Class=Druid>
  - 圣武士（Paladin）：<https://www.aonprd.com/Spells.aspx?Class=Paladin>
  - 游侠（Ranger）：<https://www.aonprd.com/Spells.aspx?Class=Ranger>
  - 术士（Sorcerer）：<https://www.aonprd.com/Spells.aspx?Class=Sorcerer>
  - 法师（Wizard）：<https://www.aonprd.com/Spells.aspx?Class=Wizard>
- Legacy Archives of Nethys 核心规则书职业法术表：<https://legacy.aonprd.com/coreRulebook/spellLists.html>
- Paizo 官方 *Ultimate Magic* 法术设计基准（Spell Design Benchmarks）：<https://www.aonprd.com/Rules.aspx?ID=1006>

### 5.3 社区主流评价与实用共识参考
- RPGBOT PF1e 七职业指南与法术评价：
  - Bard：<https://rpgbot.net/pathfinder/characters/classes/bard/>
  - Cleric：<https://rpgbot.net/pathfinder/characters/classes/cleric/>
  - Druid：<https://rpgbot.net/pathfinder/characters/classes/druid/>
  - Paladin：<https://rpgbot.net/pathfinder/characters/classes/paladin/>
  - Ranger：<https://rpgbot.net/pathfinder/characters/classes/ranger/>
  - Sorcerer：<https://rpgbot.net/pathfinder/characters/classes/sorcerer/>
  - Wizard：<https://rpgbot.net/pathfinder/characters/classes/wizard/>
  - Treantmonk's Guide to Pathfinder Wizards（RPGBOT 归档版）：<https://rpgbot.net/pathfinder/characters/classes/treantmonks-wizard/>
- Zenith Games: The Comprehensive Pathfinder Guides Guide（PF1e 社区权威指南总目录）：<https://zenithgames.blogspot.com/2012/11/the-comprehensive-pathfinder-guides.html>
- Pathfinder Guide Archive（Treantmonk、Professor Q、Iluzry 等经典指南归档）：<https://feeneygames.github.io/PFGuideArchive/>
- Allerseelen, *The Spell Codex v2.0*（PF1e 全量 3,040 法术社区评分典发布与讨论）：<https://www.reddit.com/r/Pathfinder_RPG/comments/103dw3d/the_spell_codex_v20_allerseelens_ratings_guide_to/>
- `r/Pathfinder_RPG` 全职业最佳法术社区汇编帖：<https://www.reddit.com/r/Pathfinder_RPG/comments/k8vpjm/id_like_to_compile_a_list_of_the_best_spells_for/>
