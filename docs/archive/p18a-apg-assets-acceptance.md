# P18A · 按书扩展、图标与遭遇底图验收

基线 `d540c39`。系统、旧服导出助手 1.5.1，保留 1.5.0 输入；本批只有《进阶玩家指南》（APG）一个新模块，独立版本 1.0.0，最低系统 1.5.1。未改角色模型、规则计算、P10 注册器、P13 前置判定或迁移映射。见[安装说明](../releases/RELEASE_NOTES_v1.5.1.md)与[限制清单](p18a-apg-assets-deferred-issues.md)。

## 目录与边界

以 [AoN 本书目录](https://aonprd.com/SourceDisplay.aspx?FixedSource=Advanced%20Player%27s%20Guide)及相应详情为依据。下表只计新增的独立记录，不把系统已有的 APG 来源条目再打包。共 224 条，非整本逐页复刻。**L3 表示记录与已支持字段联动，L4 表示效果手裁**，没有把新规则冒充 L1 或 L2。

| 分类 | 条数 | 命中社区中文名 | 生效范围 |
|---|---:|---:|---|
| 基础职业 | 6 | 6 | 职业资料卡，见下表 |
| 职业变体 | 16 | 16 | 战士 3、德鲁伊 1，野蛮人、吟游诗人、武僧、圣武士、游侠、游荡者各 2 个 |
| 职业选项 | 24 | 20 | 3 血脉、4 子领域、7 狂暴之力、6 游荡者天赋、4 元素学派 |
| 专长 | 56 | 45 | 41 条有前置；专长依赖 17 条指向原生、6 条同包。15 项带人工核对说明 |
| 特征 | 12 | 12 | 种族及地域各 6 项；不从说明生成额外数值 |
| 装备 | 27 | 26 | 8 炼金、5 冒险用品、2 防具、2 武器、10 奇物；价格、重量及防具字段入原生文档 |
| 法术 | 83 | 83 | 191 条可用绑定：术士/法师各 48、牧师 17、德鲁伊 30、游侠 15、圣武士 11、吟游诗人 22 |
| 合计 | **224** | **208** | L3 141、L4 83。其余 16 条显示英文，不猜译 |

### J-03：六职业实际能做什么

六张卡都能按书目检索、拖入角色、阅读职业特性和资源提示。它们不是建卡向导新增的职业键，**没有自动等级、专属资源扣费、法表或休息刷新**。既有工具可单独使用，不能把相近的武器、随从或法术模板当成职业实现。40 条法术另有 57 条 APG 职业参考信息，只出现在说明，不进入七个原生职业的 `bindings`。

| 职业 | 资料与人工跟踪 | 可以复用的已有入口 | 本批参考绑定 |
|---|---|---|---:|
| 炼金术士 | 炸弹次数、提取物、诱变剂 | 手填攻击、物品与使用次数 | 14 |
| 骑士 | 挑战次数、骑士团、坐骑 | 坐骑绑定、手填攻击 | 0 |
| 审判者 | 审判次数、领域 | 状态或手动修正 | 11 |
| 先知 | 秘示域、诅咒、启示 | 对照牧师法表，不能扣牧师的位 | 17 |
| 召唤师 | 幻灵和召唤能力的互斥及次数 | 幻灵绑定、符合已有条件的召唤入口 | 6 |
| 女巫 | 巫术、魔宠、守护神法术 | 魔宠绑定、手动效果 | 9 |

## 生产与维护

1. [书目声明](../../integrations/pf1-reborn-apg/book.json)指定书键、版本、分片、优先级和署名。扩展源按类型分片；`pf1-reborn-书键--slug` 唯一标识，文档 ID 由该标识稳定派生。已发行的 `slug` 不随显示名修改。下一本书复制这种目录结构，先扩充所需的来源页面、参考法表和相应书目的署名及核验基线，不改核心注册器。
2. [工具](../../tools/expansion.mjs)的 `match` 只用于维护时刷新短名称：`node --experimental-strip-types tools/expansion.mjs match apg translations`。输入为本地授权、已解压的社区 Babele JSON 目录。按类型区分同名项，优先内容 ID、文档 ID、原名散列，再按规范英文名或带职业的名称匹配。只保存无歧义名称，不带入译稿正文或动作。发布构建只读 `cn.json`，不依赖本地资源。需改名时用 [d20PFSRD](https://www.d20pfsrd.com/) 的通用名，源映射只保留 `originalHash` 和 `aliasSource`，不输出专名；本批未选取必须公开专名才能定位的项目。
3. `npm run validate:extensions` 自动发现各书，在独立命令进程中使用真实 `registerContentPack` 注册并逆序注销，校验字段、引用、循环、重复、来源、白名单及机械数据指纹。`npm run validate:content` 包含这一步。审核数值变更时必须重新核实原始资料，不能只刷新指纹。`npm run build:apg` 或 `node --experimental-strip-types tools/expansion.mjs build apg` 输出独立 ZIP。包内只有原生 Item 合集、含 `flags["pf1-reborn"].contentPack` 的 `module.json` 和完整 `OGL-1.0a.txt`；第 15 节包括[本书署名](https://www.d20pfsrd.com/srd-content-source/advanced-players-guide/)。模块无运行脚本。
4. 图标由[语义规则](../../tools/content-icons.mjs)从[核实过的相对路径清单](../../src/content/icons.json)选择。新增路径先对照 14.360 文件清单，核对路径、更新白名单摘要并在客户端解码。不随包复制 Foundry 图像。外部美术仅按当前客户端 `lookupArt()` 结果展示，不改原始文档。

## 实机与回归

在隔离的 Foundry 14.360 世界，使用两个独立无头浏览器上下文登录指定 GM 和普通玩家。先安装但不启用，再启用、重载、测试、停用并重载。操作只使用合成角色与演练用的两张目录图片。

| 项目 | 实测 |
|---|---|
| 插拔与治理 | 未启用时 APG 查询为 0；启用后两端各查到 224 条。按中文「重负术」命中 Ant Haul。关闭书目后 Acid Pit 为 `book_disabled`，停用包来源后 Bodyguard 同样受限；单条禁用后两端均为 `banned`。停用模块并重载，两端均为 0，已选升级记录仍保留。 |
| 建卡 | 野蛮人一级在向导中出现两个变体。选 Mounted Fury 并确认保存，人类移速为 30 尺，原快速移动已被替换。卸载不会抹掉已取得的差量。 |
| 原生图标 | 检查系统 648 + 654 + 6 和 APG 224 份文档，共 1,532 份。73 个不同的内置 WebP 路径全部通过浏览器解码，图标与新地图请求无 404。 |
| 遭遇 | 六幅原创底图均为 1,920 × 1,280 像素，合计 900,316 字节。列表同时出现六张底图、公版目录图和自建目录图。选择林道伏击后不能复用原图；生成 1 个独立敌人，读取新场景底图、80 像素方格、5 尺距离及未激活状态均正确。 |

自动化另覆盖 [P10 注册/注销、P13 资格、循环与未鉴定防护](../../tests/expansion.test.mjs)、[底图分组、浏览权限与撤销](../../tests/prep.test.mjs)及[界面克隆约束](../../tests/prep-encounter-panel.test.mjs)。四个内容分片任务分别负责职业变体和子项、专长、法术、装备与特征；主线负责契约、六职业、整合、图标与原创底图、验收。

## 构建和交付核对

- 首次全量回归发现旧 NPC 替代测试的场景集合仅支持遍历。底图库改为按遍历快照核对世界 ID 冲突，避免对每张图重复扫描文件夹。相关 90 项回归通过。
- `VITEST_MAX_WORKERS=4 npm run package` 串行通过：1,304 条系统内容、224 条扩展、173 只独立生物及既有指纹、类型检查、系统及导出助手构建。初次修复后 3,801 项，复核修订后 **114 个文件、3,804 项全部通过**。再依次执行 `npm run build:creatures`、`npm run build:sample`、`npm run build:apg` 和五份 ZIP 的 `unzip -tq`，均无错误。生物包 1.1.0（最低系统 1.4.30）与样板 1.0.0 不变。
- 直接解压系统及 APG 成品，空世界重复以上各项；全局搜索框输入 Acid Pit，结果行加载并解码对应强酸图标。系统包内 11 份 Markdown 的相对目标和版本仓库路径均有对应文件；未把图标文件或测试材料装入包内。

## 独立只读复核后的修订

Gemini 4 Neon 首轮指出以下五项。修正后由同一审查员复核，确认无阻塞项，可移交独立终审。

1. OGL 第 15 节按仓库根许可中的完整 APG 行逐字匹配，拒绝截断署名。直接回读最终 ZIP，署名恰好一次，224 份 LevelDB 文档的 ID、类型、来源、名称、摘要和图标均与清单及白名单相符。
2. 医护骑士将“替换原正能量通道”与“4 级具备引导能量资格”分开声明。3 级不能选选择性导能，4 级通过资格检查。现有声明无法准确表达的城镇德鲁伊改为战士弓手，原因见[范围清单](p18a-apg-assets-deferred-issues.md)。P13 和核心资源算法未加按书特判。
3. 野兽图腾、高等野兽图腾与致死突袭的前置指向可检索的选项 ID，不引用内部授予标记。验证了可见时的名称、失去权限后的脱敏和取得前置后的判断。
4. 书目、嵌套字段、输出清单与文档均递归检查专名；按目录名稳定校验各书。本批 224 个来源与 AoN 书目逐项对照，未发现缺失页面。
5. 目录自建图在读取前、解码后和写入前重查权限及根目录。测试覆盖中途切换目录不产生批次；最终第三个空世界重跑双端，并分别从内置林道和自建目录成功生成新场景。全部演练脚本均在 `finally` 关闭浏览器，演练服已停止。

## 第一轮终审返工 · 1.5.2

基线 `1e6f434`。系统和导出助手升级至 1.5.2，旧版 1.5.1 输入保留。APG 仍为 1.0.0；因旧注册器拒绝新字段，最低系统版本调整为 1.5.2。总数仍是 224 条。以下为本轮证据，取代前文旧版的使用限制，不改历史审核结论。

### 按 AoN 校准的审查项

逐页核对 16 个变体的替换和授予、83 个法术的施法时间，以及 56 项专长的页码和重复取得条款。共取得 155 份详情；同页列出多个法术时，按对应法术标题定位，不取页面首个来源。监督会话已复核并确认以下三项保留原值：

| 审查项 | 核对结果 |
|---|---|
| H1 | [Guide，第 125 页](https://aonprd.com/ArchetypeDisplay.aspx?FixedName=Ranger%20Guide) 的 Ranger’s Luck、Inspired Moment、Improved Ranger’s Luck 分别在 9、11、16 级，取代反射闪避、两档猎物与精通反射闪避。[Urban Ranger，第 130 页](https://aonprd.com/ArchetypeDisplay.aspx?FixedName=Ranger%20Urban%20Ranger) 的 Invisibility Trick 在 17 级取代 Hide in Plain Sight。[Mounted Fury，第 79 页](https://aonprd.com/ArchetypeDisplay.aspx?FixedName=Barbarian%20Mounted%20Fury) 在 5 级取得 Bestial Mount，替换 Uncanny Dodge 与 Improved Uncanny Dodge。未删改这些真实特性。 |
| M3 | [Combat Patrol，第 156 页](https://aonprd.com/FeatDisplay.aspx?ItemName=Combat%20Patrol) 的直接前置是 Combat Reflexes、Mobility、BAB +5。[Dodge 是 Mobility 的前置](https://aonprd.com/FeatDisplay.aspx?ItemName=Mobility)，不另加为直接条件。 |
| L2 | [Acid Pit](https://aonprd.com/SpellDisplay.aspx?ItemName=Acid%20Pit) 的独立条目是第 204 页。[Focused Spell](https://aonprd.com/FeatDisplay.aspx?ItemName=Focused%20Spell) 161、[Following Step](https://aonprd.com/FeatDisplay.aspx?ItemName=Following%20Step) 160、[In Harm’s Way](https://aonprd.com/FeatDisplay.aspx?ItemName=In%20Harm%27s%20Way) 164、[Intensified Spell](https://aonprd.com/FeatDisplay.aspx?ItemName=Intensified%20Spell) 163，不能按字母顺序交换页码。[Timely Inspiration，第 249 页](https://aonprd.com/SpellDisplay.aspx?ItemName=Timely%20Inspiration) 为每五施法者等级 +1，最多 +3，未另加基础 +1。 |

### 修复与回归

先在未修改实现时运行针对性用例：16 项失败、3 项通过。修正后联跑扩展、战斗、拖放、升级、审卡及 SDK 七组测试，872 项通过。

| 审查项 | 修正与验证 |
|---|---|
| H2 | [Versatile Weapon，第 254 页](https://aonprd.com/SpellDisplay.aspx?ItemName=Versatile%20Weapon) 不再写成直接获得高等魔化武器的攻伤效果。摘要提示 GM 记录一种 DR 绕过类型，系统不自动给攻伤增强；这是 L4 处理边界，不将有争议的解释冒充官方原句。 |
| H3 | 通用扩展法术允许 `action`。75 条标准；Foe to Friend、Timely Inspiration 为直觉，Resounding Blow 为迅捷；Cloak of Dreams、Sacred Bond 和另查出的 [Rest Eternal](https://aonprd.com/SpellDisplay.aspx?ItemName=Rest%20Eternal) 为一轮；Nap Stack 和另查出的 [Blood Biography](https://aonprd.com/SpellDisplay.aspx?ItemName=Blood%20Biography) 为一分钟。现有施法路径可直接处理，未加书目分支。[战斗回归](../../tests/encounter.test.mjs)通过 GM 菜单逐类检查候选、动作、扣位与撤回。 |
| H4 | 六个游荡者天赋声明 `classOption.slot:"choice"`。有原生选择的等级才可占槽，不能再领同级原生天赋及战斗诡计附带专长；关闭选项恢复原选择。成长预览、保存、派生和前置提示一致。 |
| M1 | 同书 `slug` 唯一；特性前置只接受原生白名单或本包变体/职业选项。前置图同时检查特性与专长边，包括前向引用、跨类型、自环及双节点环，拒绝无效包后不留下法术索引。 |
| M2 | 先过可见性与未鉴定检查，再查美术提供器，最后回退内置白名单。用官方样板的 SVG 记录验证注册和注销，不把未受信的原图作为白名单图片。 |
| M4 | 野性认同按职业来源判断：游侠 1 级、德鲁伊 1 级可满足 Vermin Heart；相关能力被变体替掉则不能凭该职业通过。 |
| M5 | 11 项允许多次取得的专长补上另建手动记录的提示，规则与累计方式见各卡。[重复拖放测试](../../tests/drop.test.mjs)确认不复制同一模板，另见[边界清单](p18a-apg-assets-deferred-issues.md)。 |
| L1 | [Archer](https://aonprd.com/ArchetypeDisplay.aspx?FixedName=Fighter%20Archer) 和 [Zen Archer](https://aonprd.com/ArchetypeDisplay.aspx?FixedName=Monk%20Zen%20Archer) 的 Trick Shot 分别在战士 3 级和武僧 11 级授予，采用不同键。以上内容与治理回归见[扩展测试](../../tests/expansion.test.mjs)。 |

### 隔离实机复验

Foundry 14.360 空白世界，指定 GM，无头 Chromium。读取系统 1.5.2 与 APG 224 条记录。首次模拟点击被无头浏览器的硬件加速提示遮挡，改为在原生界面触发同一按钮事件后完整复跑通过。

1. 新建游荡者并升至 2 级，先选战斗诡计及 Dodge，再选 Canny Observer、撤选、重选。原生天赋和附带专长随选择隐藏并禁用，撤选后恢复。最终保存 `choice` 为空、`feats` 为空、仅占用一个扩展天赋槽。
2. 用关联棋子和实际 APG 法术位开启战斗。他人回合只显示 Timely Inspiration；确认后扣施法者下一轮迅捷预算。同一施法者在不同轮施放 Resounding Blow、Sacred Bond、Nap Stack，分别记录迅捷、整轮、无自动动作。四次均核对施法者本人的已用位。浏览器在 `finally` 中关闭，演练服已停止。

### 1.5.2 门禁

Gemini 4 Neon 独立复核发现一处加载顺序问题：同 ID 的覆写包先登记时，合并依赖图会丢掉原包的选项类型。先补两个加载顺序的测试，复现覆写先加载失败、原包先加载通过。修正后保留两侧的类型和前置边，两种顺序及注销回退均通过。复核员再次检查，确认无剩余问题。

`VITEST_MAX_WORKERS=4 npm run package` 首次通过 3,823 项，补齐上述两个用例后最终 **114 个文件、3,825 项测试全部通过**。按顺序重建 `build:creatures`、`build:sample`、`build:apg`，五份 ZIP 的 `unzip -tq` 全部通过。核对系统包 11 份 Markdown 的相对链接、APG 224 条登记与版本。独立样板为 1.0.0，生物包仍为 1.1.0、最低系统 1.4.30。未修改审查台账。

另将最终 ZIP 直接安装到第二个空世界，复验升级换槽与四类战斗计费。驱动首次在旧弹窗关闭动画期间匹配到两个施法窗口；改为等前窗退出后用新遭遇完整复跑，四类账目与前述一致。已停服并清理临时环境。

## 第二轮终审返工 · 1.5.3

基线 `a47059e`。本轮仅修正注册、来源解析及前置依赖图，导出版本白名单保留 1.5.2 及此前支持的输入。[版本说明](../releases/RELEASE_NOTES_v1.5.3.md)。没有修改 APG 数据、机械指纹、审查台账或角色存档。

**先红后绿**：改实现前先运行 12 个针对性用例，11 项失败；原包先到时拒绝显式冲突这一项原已通过。修正后再加入原包失败、重载及多个覆写共存的组合场景，13 项全部通过。测试入口：[多包注册与回退](../../tests/sdk-content.test.mjs)、[APG 真实选项](../../tests/expansion.test.mjs)。

| 阻断项 | 验证结果 |
|---|---|
| H1 · 同 ID 法术 | 原包先到和覆写先到均可继承直觉动作，按文档及内容 ID 查询结果一致。原包未到时不发布未核定的施法定义。显式动作相同可共存，动作冲突只拒绝覆写包；迟到的原包必须先通过完整校验，再移除冲突包及其附带选项。禁用或注销覆写后恢复原法术；原包重新登记时按新动作重新解析。 |
| M1 · 替代施法资格 | 高优先级包试图让 `masterCraftsman` 依赖职业特性、该特性又依赖 `craftArms`，经 `casterAlternative` 回到 `masterCraftsman`。注册前拒绝循环，不发布该包的职业选项。 |
| M2 · 职业选项 | 原包与展示包以两种顺序加载。展示包仍启用时，游荡者 2 级能选 Powerful Sneak，10 级 Deadly Sneak 的缺项提示和取得后的前置判定均正确。另测改名不抹掉属性门槛，隐藏或停用原包后不能凭展示包获得选项。 |
| M3 · 伪造授予 | 拒绝跨包命名空间、同包其他选项和同包变体的冒名授予；原先合法的原生能力与本包独立授予标记保持可用。 |

**门禁**：`VITEST_MAX_WORKERS=4 npm run package` 通过 114 个文件、3,837 项测试。随后依次重建 `build:creatures`、`build:sample`、`build:apg`，系统、导出助手、核心生物、样板和 APG 五份 ZIP 均通过 `unzip -tq`。APG 1.0.0 仍需系统至少 1.5.2，样板 1.0.0，核心生物 1.1.0 最低系统 1.4.30。仅做逻辑与打包验证，未开服或启动浏览器。

**独立复核**：Gemini 4 Neon 对上述四项及兼容性做了只读复核，本轮范围内未发现遗留缺陷，可送正式复审。另核对了五份压缩包内的实际版本、APG 的 224 条登记及系统包内 11 份 Markdown 的链接目标。

## 定向收口 · 1.5.4

基线 `eac7b6b`。业务只改[内容包注册器](../../src/governance/registry.ts)；导出版本改为 1.5.4，兼容名单保留 1.5.3 及此前版本。见[版本说明](../releases/RELEASE_NOTES_v1.5.4.md)。未修改前置图、扩展数据、机械指纹、集成模块或审查台账。

先在原实现运行[八项定向用例](../../tests/sdk-content.test.mjs)，八项均复现问题，已有向导对照用例通过。修复后八项均通过；向导用例进一步覆盖已有角色升级和实际写入守卫。

| 项目 | 复验结果 |
|---|---|
| M1 · 三包同名法术 | 原包未到或被注销时，待定覆写不再挤掉另一个可用法术。原包登记、重登、停用与恢复展示包、最后注销展示包，逐步核对可施放目录和原法术可见性。 |
| M2 · 职业选项 | 向导按覆写后的英文和中文均可搜到选项，显示新名称与说明。相同来源组合重复读取保持同一冻结视图，升级保存的是原包选项和能力；`preUpdateActor` 接受原来源、拒绝伪造的展示包来源。隐藏或注销展示包后恢复原名。 |
| L1 · 旧视图 | 即使 Foundry 仍保留可读的合集对象，注销后旧展示视图和原登记对象也不再有效。 |
| L2 · 提前加载的冲突包 | 两种方向的类型冲突和不同法表绑定均有覆盖。原包校验失败时不清除现状；通过后剔除冲突展示包及其他登记。晚到的非法覆写同样被拒绝。 |
| L3 · 普通专长 | 两种加载顺序下，纯改名继承原包前置。原包隐藏或禁用时不读取其条件；展示包明确声明新前置时使用新条件，注销后恢复。 |

**门禁**：`VITEST_MAX_WORKERS=4 npm run package` 通过 114 个文件、3,846 项测试（比 1.5.3 增加 8 项注册回归和 1 项迁移兼容输入）。随后依次执行 `npm run build:creatures`、`npm run build:sample`、`npm run build:apg`，五份 ZIP 通过 `unzip -tq`。包内核对 APG 1.0.0（最低系统 1.5.2，224 条）、样板 1.0.0、核心生物 1.1.0（最低系统 1.4.30）以及 11 份系统 Markdown 的链接目标。本轮未启动浏览器或临时服。

**独立复核**：Gemini 4 Neon 对照 `eac7b6b` 逐项只读复核，五项均已闭环，未发现直接回归（严重、较高、中等、较低各 0 项）。该结论供正式复审使用，不改变审查台账。
