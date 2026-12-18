# PF1 Reborn v14 · 版本与审核交接清单（Review Ledger）

> **用途**：供独立「审核会话」快速定位当前待审版本、开发范围、非目标边界、验证证据与高危审查焦点。  
> **规则与合规基准**：规则/数值/环级冲突唯一权威为 [`https://aonprd.com/`](https://aonprd.com/)；版权规避英文别名对齐 [`https://www.d20pfsrd.com/`](https://www.d20pfsrd.com/)（保留原版/Babele 桥接）；Babele 缺译参考 [`https://chm.zhtrpg.com/`](https://chm.zhtrpg.com/) 通行译名。  
> **协作约定**：每轮阶段完工后，在「最新交付记录」顶部新增一节（最新在前）；审核会话独立跑测与查码后，直接在对应条目下方填写「审核结论」。

---

## 里程碑总览（时间倒序）

| 版本 | 阶段 | 核心开发任务（简述） | 自动测试 | 验收与边界文档 | 状态 |
|---|---|---|---:|---|---|
| **v1.5.15** | **P18.5C-SearchPickersAndItemSheets 特批定向补丁** | 按监督会话特批严格限定闭环 `v1.5.14` 全部 6 Medium + 5 Low（含批准放行 `combat-attacks.ts` `preview()`）：`P18.5C-R3-M1`（`wizard.ts` 妥善捕获 `LabError("Manual")` 使无稳定不动点解时正常展示 `woundHint()` 不崩溃、不误关窗且提交不重弹）、`P18.5C-R3-M2`（`attack-ammo.ts` 未派发重试耗尽时清理 `seen.delete(e.id)` 允许后续补偿扫描）、`P18.5C-R3-M3`（`profile.ts` 分离攻击净增与原始魔化 DR 穿透资格，净增为 0 仍保留 `magic = 1`）、`P18.5C-R3-M4`（`rules.ts`/`profile.ts`/`combat-attacks.ts` 合并永久武器增强与静态 `attack:enhancement` 取高、防临时增强双重抵扣并区分通用无武器 `genericAttack` 目标，64 组交叉验证通过）、`P18.5C-R3-M5`（`rules.ts` 仅向 `bonusFloors` 登记未被固定值覆写生效的正向 `typed` `adjust`）、`P18.5C-R3-M6`（`effects.ts`/`gear.ts`/`profile.ts`/`cast.ts`/`summaries.ts` 纳入 `guidance` 目标净值、补齐 `"skill:perception"` 与非战技 `"attack"`）及 `P18.5C-R3-L1`～`L5`（新增 21 项回归） | 134 文件 / 4,218 项 | [验收](archive/p18.5c-pickers-itemsheets-acceptance.md) · [边界](archive/p18.5c-pickers-itemsheets-deferred-issues.md) | 已验收封板 |
| **v1.5.14** | **P18.5C-SearchPickersAndItemSheets 复审补丁** | 闭环 `v1.5.13` 双盲复审全部 9 项（5 Medium + 4 Low 及复核追加 3 关联净值问题）：`P18.5C-R2-M1`（`private-events.ts`/`attack-ammo.ts`/`cards.ts` 私密事件与卡片就绪触发幂等弹药对账、发卡回执固定所选弹药 `itemId` 杜绝切偏好错扣）、`P18.5C-R2-M2`（`actor.ts`/`wizard.ts` 以升级后无条件上限与保留缺血量重判 `wounded`，无稳定解时升级前提示 GM 手裁不消耗回执不写血，有解时保留缺口并回读 `hp.max`）、`P18.5C-R2-M3`（`quarter/load.ts`/`inventory-transfer.ts` 按交易后完整物品集合投影力量规则与负重）、`P18.5C-R2-M4`（`content/character.ts` `classPools()`/`specialties()` 统一补齐 `!sealedLocaleItem()`）、`P18.5C-R2-M5`（`rules.ts`/`crb2/gear.ts`/`spells/effects.ts`/`defense/*` 汇总有效正向同类加值供 `aboveWorn()` 按防御/豁免/攻击/技能去重取高并保留减值独立累加）及 `P18.5C-R2-L1`～`L4`（`editor.ts` 非 `gear` `preCreateItem` 补 `protectedPath` 并改用 `sealedLocaleItem(item)`、`lab/actions.ts` `Haste` 弹窗前 `requireAmmo`、`ledger.ts` 显式弹药交易元数据标记）（新增 33 项回归） | 134 文件 / 4,197 项 | [验收](archive/p18.5c-pickers-itemsheets-acceptance.md) · [边界](archive/p18.5c-pickers-itemsheets-deferred-issues.md) | **需返工** |
| **v1.5.13** | **P18.5C-SearchPickersAndItemSheets 返工** | 闭环 `v1.5.12` 双盲审查全部 15 项可执行项（6 High + 5 Medium + 4 Low 及复核追加 4 关联边界，`L3` 个人装袋撤回留作备忘）：`P18.5C-H1`～`H6`（`protectedPath()` 纳入 `attackAmmo`/`bookOrigin`/`bookRuling-*`、`actorRules()`/`buffSources()` 接入 `decision()` 禁令过滤、统一 `src/content/sealed.ts` 屏蔽 `_source` 未鉴定与 `seal` 密封件、`attack-ammo.ts` 将 `entered = true` 移至 `reconcile()` 后恢复 20 次瞬态重试且逆序撤回并支持非栈顶核退与同堆冲突保护、`wizard.ts` 用 `projectSystem` 投影升级后状态计算 HP 上限、`previewLoad()` 接入完整 `activeRules(actor)`）、`P18.5C-M1`～`M5`（`traitRules` 与 `worn.*` 同类加值取高不叠加、技能 `set` 覆写替换基础总值、变形融装改用 `gearSlot(s) ?? s.kind` 识别武器、跨观察者来源校验独立构造 `readerCheck`、`src/lab/ammunition.ts` 将 `weaponStock()` 弹药前置拦截下沉至 `useScheme()` 与结算全入口）及 `P18.5C-L1`/`L2`/`L4`/`L5`（新增 38 项回归及 14.360 无头双端复验） | 134 文件 / 4,164 项 | [验收](archive/p18.5c-pickers-itemsheets-acceptance.md) · [边界](archive/p18.5c-pickers-itemsheets-deferred-issues.md) | **需返工** |
| **v1.5.12** | **P18.5C-SearchPickersAndItemSheets** | `P18.5-UIReborn` 收尾阶段全系统搜索优先选择器 + 22 组创建/添加二级弹窗流 + 10 大品类 Item Sheet 详细编辑界面（内部 `v1.5.12`）：① 统一四层 Token「搜索优先选择器」（双语混搜、全半角归一、分类胶囊、规范自然序、前置徽章与详情预览、键盘导航）全面替换建卡/升级向导（种族/职业/专长/选项/变体/FCB、表格化实时总值技能表与 `+ 添加子技能`、自然序法术学习）及语言/感官/熟练/职业路径长下拉；② 对齐模块 9 落地 22 组创建/添加/动作弹窗（背包三合一搜库/改基底/自建弹窗 + 拆堆/赠予/容器/换币、法术书按环搜加/准备超魔/施放配置、特性 6 分栏搜加与次数、战斗由装备生成攻击与攻击确认弹窗含弹药扣减撤回、技能与预制 Buff 模板添加、目录/扎营/时间双布局直达）；③ 对齐模块 10 升级 10 大品类多页签 Item Sheet（武器/防具盾牌/奇物/消耗品/容器/战利品/法术/专长与特性 6 分栏/增益，含声明式 Changes 修正与多 Actions 编辑器，零 `eval`/零 JS、未鉴定防剧透与私有账本防广播） | 134 文件 / 4,126 项 | [验收](archive/p18.5c-pickers-itemsheets-acceptance.md) · [边界](archive/p18.5c-pickers-itemsheets-deferred-issues.md) | **需返工** |
| **v1.5.11** | **P18.5B-DecoupledSheetAndClassicUI 复审补丁** | 闭环 `v1.5.10` 双盲复审全部 7 项（2 Medium + 5 Low）：`P18.5B-R2-M1`（`quick.ts`/`quick-actions.ts` `dragRows` 保存并透传 `actor: Actor \| null \| undefined` 至地图两条拖放入口及购买/召唤分支，严格保留纯浏览 `null`、显式选择与未指定三态）、`P18.5B-R2-M2`（`requests.ts`/`sheet/index.ts` `pendingEpoch` 写入失败先复位再通知 GM 已开角色卡重绘，保障连续改血无假 `Conflict`）及 `P18.5B-R2-L1`～`L5`（补齐 `"-=delta"` 与 `updateActorDelta` 定向刷新、全透明背景统一回退默认颜色模式、AA 通过提示收紧为六组配色、仅 `!preset` 写 `memory`、双语指南明确受限法术清除时机与非退款边界）（新增 12 项回归） | 127 文件 / 4,071 项 | [验收](archive/p18.5b-decoupled-ui-acceptance.md) · [边界](archive/p18.5b-decoupled-ui-deferred-issues.md) | 已验收封板 |
| **v1.5.10** | **P18.5B-DecoupledSheetAndClassicUI 返工** | 闭环 `v1.5.9` 双盲审查全部 13 项（2 High + 7 Medium + 4 Low 及实机追加独立棋子首写定向刷新）：`P18.5B-H1`～`H2`（非关联 NPC 棋子 `tokenHealthControl()` 复用 `plan()` 执行 `sealDeath()` 与 `survival.stable` 不变量单次提交回读并补本地/远端 Delta 刷新；显式 `preset.target` 不可写时置空目标进纯浏览，严禁隐式回退其他 PC）、`P18.5B-M1`～`M7`（`carriedInventory()` 仅对真实世界角色累加公共库负重、`sheet/index.ts` 热更新正则纳入 `hpPermission`/`woundsPC`/`woundsNPC`/`encounterEpoch`、HP 审批纳入 `encounterEpoch()` 与 `explorationRequest` 遭遇失效、拆分只读查看校验并按世界角色门控玩家申请鉴定、`progression.ts` 过滤 `sealedLocaleItem`、`render.ts` 修复负血同等扣减与非负字段滚轮下界夹紧、`header-identity.level` 复用 `manualHD(s)` 不再以 CL 冒充 HD）及 `P18.5B-L1`～`L4`（新增 `tests/p185-controls.test.mjs` 等 25 项回归及 14.360 无头双端复验） | 127 文件 / 4,059 项 | [验收](archive/p18.5b-decoupled-ui-acceptance.md) · [边界](archive/p18.5b-decoupled-ui-deferred-issues.md) | **需返工** |
| **v1.5.9** | **P18.5B-DecoupledSheetAndClassicUI** | `P18.5-UIReborn` 第二段四层完全解耦声明式 UI 底座 + 高还原经典 PF1 10 页签角色卡 + 全自建面板经典 PF1 重搓与更名（内部 `v1.5.9`）：① 四层解耦底座（`buildActorViewModel()` 唯一真源、22 个可组合格子与声明式 Slot 显隐/重排/复原持久化、`classic-pf1` 10 页签与 `modern-dashboard` 双蓝图及 `api.v1.registerLayoutBlueprint()` 纯数据注册卸载、四维正交属性 `data-pf1-layout`/`theme`［5 内置+自定义调色盘含 WCAG AA+11 Token 兼容+`legacy` 无损迁移］/`shape`/`density`，`layout-classic.css` 零硬编码色值）；② 完整还原经典 PF1 模块 1–8（HP 原位直改与相对加减/滚轮遵守三档权限、伤势阈值四档徽章、显式多打 BAB、措手不及 CMD、5 速移动、六维/68 语言与名额/熟练/感官/DR 抗性、战斗直投条与攻击组、全列技能表与动态多子项、0→9 环自然序法术书与脱战自由施法、特性 6 分栏、背包 6 大类与四币/三段负重、状态网格与背景笔记）；③ 全局将「队伍大管家/大管家」正式更名为「团队经济管理面板」（`Party Economy Manager`，保持内部 `quarter/` 路径与键值 100% 兼容）并成套以四层 Token 重搓全部 11 个自建工具窗 | 126 文件 / 4,034 项 | [验收](archive/p18.5b-decoupled-ui-acceptance.md) · [边界](archive/p18.5b-decoupled-ui-deferred-issues.md) | **需返工** |
| **v1.5.8** | **P18.5A-CoreUXAndData 特批定向补丁** | 按监督会话特批严格限定 `ledger.ts`、`narrative.ts` 与可选 `archives.ts` 闭环全部阻断项：`P18.5A-R3-H1`（`ledger.ts` 对已派发未确认步骤 `uncertainStep` 在标 `undone` 前复查 `!landed && verify`，延迟落地绝不误标已撤回且覆盖游标保存/未保存双恢复路径）、`P18.5A-R3-M1`（`ledger.ts` 游标保存前置 `confirmedPrefix = e.cursor` 防误探未派发下一步，`confirmedPrefix === 0` 提前返回前补调 `deliverReversal()` 防玩家端商店单滞留 `pending`）、`P18.5A-R3-M2`（`narrative.ts` `move()` 将 `guard()` 移至 `game.time.advance()` 之前，推进获确认后仅校验 `proof`/`worldTime`/`writerEpoch` 不再误抛 `Blocked`）及 `P18.5A-R3-L1`/`L3`（`archives.ts` 交接视图尊重 `r.rollbackLimit`、验收文案精确表述省略 `bindings` 内 `rank`）（新增 10 项回归） | 120 文件 / 3,999 项 | [验收](archive/p18.5a-core-ux-data-acceptance.md) · [边界](archive/p18.5a-core-ux-data-deferred-issues.md) | 已验收封板 |
| **v1.5.7** | **P18.5A-CoreUXAndData 复审补丁** | 闭环 `v1.5.6` 双盲复审全部 8 项及复核追加照明中断补偿：`P18.5A-R2-H1`～`H2`（`ledger.ts` 严格区分未执行首步失败直接释放预约与已落地前缀补偿，杜绝并发改动使账本卡死 `phase: "applying"`；`requireSafeSkip()` 纳入各场景非链接 NPC 棋子按 UUID 去重检查世界时间折磨/负级豁免）、`P18.5A-R2-M1`～`M4`（已死亡角色残留计时/折磨不再死锁扎营与叙事跳时、`narrative.ts` 跨方式推进后安全接管过期照明覆盖并在跳时/纯切时段/撤回三入口共用中断恢复逻辑、`requests.ts` 按边界隔离旧单并持久化防刷新复活且不误杀新单、`rules.ts`/`vitals.ts` 施加流血清除 `stable` 并维护流血不得稳定不变量）及 `P18.5A-R2-L1`～`L2`（`library.ts` 热门法术过滤与覆写回退、`table-depth.test.mjs` 递增 `modifiedTime` 成功写入与撤回回归）（新增 21 项回归） | 120 文件 / 3,989 项 | [验收](archive/p18.5a-core-ux-data-acceptance.md) · [边界](archive/p18.5a-core-ux-data-deferred-issues.md) | **需返工** |
| **v1.5.6** | **P18.5A-CoreUXAndData 返工** | 闭环 `v1.5.5` 双盲审查全部 18 项（5 High + 8 Medium + 5 Low 及复核追加遭遇代次写失败修复）：`P18.5A-H1`～`H5`（死亡角色拦截生命直改与临时生命、先 `sealDeath()` 再判稳定且流血强制非稳、支持超上限回调；`steps.length === 0` 戏法/无限次能力不写空账目彻底解除撤回阻塞；脱战医疗术 `heal` 复用战内净化投影并可整体撤回；扎营对受影响非参与者同步执行 `requireSafeParty()` 并如实预览扣血；叙事跳时预检区间折磨/负级豁免与危险属性增益拦截防静默漏豁免）、`P18.5A-M1`～`M8`（手填技能 `manualRoll` 接入三态隔离并统一脱战检定口径、`ledger.ts` 将含 `care`/`ability` 的 `"routine"` 纳入 `requireDirector()` 与副 GM 隔离、`woundMode(a)` 严格白名单过滤非生物、探索与职业池请求绑定遭遇代次并修复写失败防拒、`settleHealth()` 写前复核完整初始 `revision`、缺 `flatManeuver` 失敏战技抛 `MissingDefense`、纯切时段覆盖随跳时解除且撤回对称恢复暗度、旧资料库按过滤后绑定排序）及 `P18.5A-L1`～`L5`（新增 39 项回归及 14.360 无头双端复验） | 120 文件 / 3,968 项 | [验收](archive/p18.5a-core-ux-data-acceptance.md) · [边界](archive/p18.5a-core-ux-data-deferred-issues.md) | **需返工** |
| **v1.5.5** | **P18.5A-CoreUXAndData** | `P18.5-UIReborn` 第一段交互规则与数据底座（内部 `v1.5.5`）：① 脱战自由探索模式三态重构（脱战自由探索［默认，不卡回合动作经济，开放脱战施法/吃药/魔杖卷轴/职业能力/自由检定］、战内本人回合、战内等待他人回合）；② PC 自主权限与面板拆分（PC 开放 1 级建卡向导默认自动核验落地、禁用/特批或 GM 开关转批复；拆分全队点名 GM 监控与 PC 可发起「扎营/长休」申请面板；新增「PC 生命值编辑权限」三档策略且走指定 GM 账本可撤回）；③ 轻量化叙事（默认不随现实走表、探索+10m/跳黄昏入夜黎明/纯切时段/一键过夜可撤回）vs 严格化模拟时间模式切换；④ 对齐四层 UI 规范补齐结构化数据模型（68 种预制语言+手填+名额、武器/护甲熟练、结构化感官、5 速+飞行机动性、措手不及 CMD、档案/背景/笔记、Unchained PC/NPC 伤势阈值、动态多子项工艺/表演/专业技能并兼容旧档）；⑤ 根治 `quick.ts` `spellFilter` 串类、拆分专长/特征/职业/种族特性、全库法术/怪物/专长/装备自然数值与字母序默认排序及 `pf1-reborn.content` 分类合集目录（保留全部既有 `contentId`/`docId`/Babele/迁移 100% 兼容） | 120 文件 / 3,929 项 | [验收](archive/p18.5a-core-ux-data-acceptance.md) · [边界](archive/p18.5a-core-ux-data-deferred-issues.md) | **需返工** |
| **v1.5.4** | **P18A-ExpansionFoundationAndAPG 单文件收口** | 按监督会话特批严格限定单业务文件 `src/governance/registry.ts` 闭环全部 5 项：`P18A-R3-M1`（`shadows` 回调排除尚无 `byDoc` 的待定法术覆写，不遮蔽其他合法同名法术）、`P18A-R3-M2`（`classEntries()` 通过二级 `WeakMap` 缓存稳定冻结展示视图透传双语覆写名并保留原所有者能力与来源，兼容 `wizard` `live.has`、`selection()` 与 `guards`）及 `P18A-R3-L1`～`L3`（`currentEntry()` 校验扩展条目仍位于 `registered`、早到覆写包的 `type`/`bindings`/`action` 冲突统一剔除覆写不反拒原包、`extension()` 对普通扩展专长展示覆写继承原所有者 `prerequisites`）（新增 9 项回归） | 114 文件 / 3,846 项 | [验收](archive/p18a-apg-assets-acceptance.md) · [边界](archive/p18a-apg-assets-deferred-issues.md) | 已验收封板 |
| **v1.5.3** | **P18A-ExpansionFoundationAndAPG 复审补丁** | 严格聚焦 2 个业务文件闭环 `v1.5.2` 双盲复审全部 4 项阻断（不动 APG 数据与指纹）：`P18A-R2-H1`（`registry.ts` 区分原所有者与同 ID 展示覆写包，省略 `action` 按原所有者继承且原包未到前不暴露未核定施法定义，显式冲突仅拒绝覆写包不反拒原包）、`P18A-R2-M1`（`prereq/schema.ts` 将 `casterAlternative` 并入 `validateDependencies()` 依赖边拦截混合环）、`P18A-R2-M2`（`registry.ts` 普通展示覆写生效期间 `classEntries()` 保留原职业选项与资格要求并随注销恢复）及 `P18A-R2-M3`（`registry.ts` 阻断 `spec.grants` 冒充跨包命名空间 ID 或本包其他已登记职业选项 `contentId`）（新增 12 项回归） | 114 文件 / 3,837 项 | [验收](archive/p18a-apg-assets-acceptance.md) · [边界](archive/p18a-apg-assets-deferred-issues.md) | **需返工** |
| **v1.5.2** | **P18A-ExpansionFoundationAndAPG 返工** | 按 `aonprd.com` 原文校准并闭环 `v1.5.1` 全部真实缺陷：`P18A-H2`（`Versatile Weapon` 移除自动增强表述，仅记录所选 DR 不自动加攻伤、争议留 GM）、`P18A-H3`（通用扩展法术支持 `standard`/`swift`/`immediate`/`full`/`manual` 施法动作，83 条 APG 法术核准为 75 标准/2 直觉/1 迅捷/3 整轮/2 长施法并额外修正 `Blood Biography`/`Rest Eternal`，支持非本人回合直觉候选与四类动作账目）、`P18A-H4`（通用 `classOption.slot` 占用原生选择槽杜绝游荡者双领）、`P18A-M1`～`M2`/`M4`～`M5`/`L1`（`expansion.mjs` 补齐重复 `slug`/自环/有向环/非法引用拦截、`catalogArt()` 先查 `lookupArt()` 支持第三方与样板包图标覆写、通用 `facts()` 补游侠 `wildEmpathy`、可重复专长明确手动新键边界与回归、`Archer`/`Zen Archer` 拆分 `archer-trick-shot`/`zen-trick-shot`；另收口复核发现的同 ID 覆写包先加载问题）；`P18A-H1`/`M3`/`L2` 经 `aonprd.com` 实查原值正确予以保留并附链接证据（新增 21 项回归及 14.360 两套隔离世界双端实测） | 114 文件 / 3,825 项 | [验收](archive/p18a-apg-assets-acceptance.md) · [边界](archive/p18a-apg-assets-deferred-issues.md) | **需返工** |
| **v1.5.1** | **P18A-ExpansionFoundationAndAPG** | 多书扩展工具链 + 独立可插拔模块 `pf1-reborn-apg`（1.0.0）+ CRB/APG 映射 Foundry v14 原生内置 `icons/` + 6 张原创通用轻量战术遭遇底图：建立通用按书扩展构建/校验脚手架（`tools/expansion.mjs` + `npm run validate:extensions`/`build:apg`），严守 P10 `registerContentPack()` + 逐书开关/Ban/卸载零残留；交付 `pf1-reborn-apg` 224 条文档（6 职业参考卡、16 变体、24 职业子选项、56 专长、12 特征、27 装备、83 法术含 191 原生绑定 + 57 参考绑定与 L4 标注；208 条命中社区 Babele 译名、16 条标准英文占位；含完整 `OGL-1.0a.txt` 与精确 APG §15、零 PI、零与 CRB 冲突）；CRB 与 APG 共 1,532 条文档映射 73 种原生内置 `icons/` 路径（不复制原图、零 404、兼容 `lookupArt()`）；创作 6 张原创轻量战术遭遇底图接入 P11 随机遭遇并与 `pf1-media/maps` 公私目录并存；同步刷新 `README`/`.en.md`/`ROADMAP` `v1.5.0` 已发布小字 | 114 文件 / 3,804 项 | [验收](archive/p18a-apg-assets-acceptance.md) · [边界](archive/p18a-apg-assets-deferred-issues.md) | **需返工** |
| **v1.5.0（复审收口）** | **P17C-2-DocsBaselineSeal 返工** | 严格保持 `src/` 零改动与 `1.5.0` 候选版本不变，闭环 `v1.5.0` 初审全部 7 项：`P17C2-M1`（`tests/modding.test.mjs` 接入最小面板宿主触发 `renderCreatureSheet`，实测双语样板中英文面板输出、`stop()` DOM/CSS 清理、重复停用与重挂）、`P17C2-M2`（双语 `MODDING.md`/`.en.md` 补齐法术环级上限、注册器短名规则与上限、导入适配器后缀/大小限制及 `CatalogFilters` 过滤与互斥约束）、`P17C2-M3`（`tests/documentation.test.mjs` 严格解析 HTML 与首个 `#` 完整 fragment、拦截忽略目录目标并补正反单测）及 `P17C2-L1`～`L4`（补两类报价返回契约、`FEATURE_INDEX.md` 统一对齐「指定正式 GM」、修正验收记录测试增量与台账说明、明确诗人/术士各书内共享次数）（新增 3 项测试） | 113 文件 / 3,792 项 | [验收](archive/p17c2-baseline-seal-acceptance.md) · [Mod手册](MODDING.md) · [速查](FEATURE_INDEX.md) | 已验收封板 |
| **v1.5.0** | **P17C-2-DocsBaselineSeal** | 全规则基准版文档总成册、仓库清爽归档与 `v1.5.0` 候选封板：中英文 Mod 开发者接口手册（`docs/MODDING.md`/`.en.md` 完整覆盖 `api.v1` 22 方法 + 3 属性、4 类 Actor/8 类 Item、7 只读 Hook、Babele/MCP、性能与防剧透红线、诚实两阶段受限账本与 `J-03` 扩展包支持表 + 自动化契约与可卸载样板回归）；双语全系统速查总表（`docs/FEATURE_INDEX.md` 含 51 项设置与字段/服务/快捷键/入口）；刷新双语 `README`（顶部按身份分类一键跳转目录）、`ROADMAP`、`USER_GUIDE` 与 `RELEASE_NOTES_v1.5.0.md` 至 `v1.5.0`（`Q5` 精确分母、零 `modifyBatch`）；将 59 份历史说明归档至 `docs/releases/`、84 份阶段文档归档至 `docs/archive/` 并全仓 156 份 Markdown 0 断链核验（台账仅同步相对归档路径，历史结论逐字节未改）；清单统一升至 `1.5.0`（保留 `1.4.52` 导入兼容，样板 `1.0.0`、核心生物 `1.1.0` + `minimum: "1.4.30"` 及哈希基线不变） | 113 文件 / 3,789 项 | [验收](archive/p17c2-baseline-seal-acceptance.md) · [Mod手册](MODDING.md) · [速查](FEATURE_INDEX.md) | **需返工** |
| **v1.4.52** | **P17C-1-MigrationAndStatBreakdown 单文件收口** | 按监督会话批准严格限定单业务文件 `src/exchange/mapping.ts` 闭环 `P17C1-R4-H1`（停用原型激活武器 `loadout.active = ""` 时若另一半命中或伤害无持久化基值则从武器补存有效基值含增强与重击防归零）、`P17C1-R4-M1`（`!actualOrigin` 外部另行关联独立棋子显式重置 `abilityDamage`/`abilityDrain`/`negativeLevels`/`masterLink`/`activePolymorph`/`timed` 六项污染字段，不影响同源原型继承）及 `P17C1-R4-L1`～`L3`（离线 `fixed` 棋子单独增负级补核对备注、离线 `!actualOrigin` 缺 HP 去误导占位备注、测试桩 `derived()` 默认 `damage.count` 对齐真实 `0`）（新增 13 项回归） | 111 文件 / 3,784 项 | [验收](archive/p17c1-migration-breakdown-acceptance.md) · [边界](archive/p17c1-migration-breakdown-deferred-issues.md) | 已验收封板 |
| **v1.4.51** | **P17C-1-MigrationAndStatBreakdown 特批定向补丁** | 按监督会话特批严格限定 3 个业务文件闭环 `P17C1-R3-H1`（`legacy-items.ts` 分别解析 `uses.max` 与 `uses.maxFormula`，任一不可解析/越界或双字段不等即置 `unresolvedMax: true` 禁止误判满额授次）、`P17C1-R3-M1`～`M3`（`mapping.ts` 非分离独立棋子覆写攻伤与原型激活武器冲突时停用 `loadout.active` 保留 `bab` 且离线 `!actualOrigin` 走 `detachedSystem()` 解除继承、`loadout.ts` 编辑保存手填复合弓保持弓类时完整保留 `strengthDamage`/`composite`/`compositeCap`、`legacy-items.ts` 改用 `present()` 并双源独立校验重击/射程及 `save.dc`/`range`/`ability.max`/`activation.type` 精确域守卫杜绝蒸发漏审）及 `P17C1-R3-L1`～`L2`（离线 `build` 原型未分离棋子去冗余负级备注、补齐 `R2-H1` 真实 delta 合并与 `R2-M1` 可重建原型夹具）（新增 41 项回归） | 111 文件 / 3,771 项 | [验收](archive/p17c1-migration-breakdown-acceptance.md) · [边界](archive/p17c1-migration-breakdown-deferred-issues.md) | **需返工** |
| **v1.4.50** | **P17C-1-MigrationAndStatBreakdown 复审补丁** | 闭环 `v1.4.49` 双盲复审全部 10 项：`P17C1-R2-H1`～`H2`（独立棋子解除 `build` 继承时重置空 `loadout` 杜绝沿用原型武器方案覆写独立命中与伤害；保留旧次数上限公式不可解析标记禁止以职业公式误判满额授次）、`P17C1-R2-M1`～`M5`（独立棋子解除继承后按 `fixed` 计算可靠 `creature.level` 杜绝缺 `hd` 误判 1 级致死、在线 `fixed` 明确 `attack` 总值与首把重组武器不符时置 `active = ""` 保留旧值、复合弓 `fixed` 保留评级与力量伤害跨阈值联动且不双加、`readAction()` 统一拦截越界/不可标准化动作字段避免蒸发漏审并收口空增强误判、在线负向等级还原超 `[-10000,10000]` 仅单项留空记待核不瘫痪整表）及 `P17C1-R2-L1`～`L3`（离线独立棋子补负向等级不确定审计备注、恢复 `lore`/`artistry` 等自定义家族分支名、炸弹测试改用火焰动作与满额正向对照）（新增 32 项回归） | 111 文件 / 3,730 项 | [验收](archive/p17c1-migration-breakdown-acceptance.md) · [边界](archive/p17c1-migration-breakdown-deferred-issues.md) | **需返工** |
| **v1.4.49** | **P17C-1-MigrationAndStatBreakdown 返工** | 闭环 `v1.4.48` 双盲审查全部 14 项：`P17C1-H1`～`H4`（离线独立棋子挂接 `build` 原型按 `separate` 解除构筑继承并置 `build/bond/rulings: null` 且缺上限只取可靠原型值不写占位、`fixed` 模式负向等级基值还原杜绝豁免/CMB/CMD/先攻/攻击/技能二次扣减且离线无法判断项入待核、随包媒体安装/校验失败阻断依赖文档落库签收使故障修复后同包重导可补齐、标准能力与兜底动作 `remaining === undefined` 回退手裁提示不授予满额次数）、`P17C1-M1`～`M6`（`fallback()` 补齐 8 类已解析字段 `manual` 拦截、手填技能与全队点名执行仅受训技能 `trained && !(rank > 0)` 禁自动投骰、`fixed` 模式 `str`/`dex` 武器方案保留真实属性联动、签收 `Snapshot`/`actual()`/`differences()` 补齐六维读回对比、分离可靠导入 HD 与 GM 覆写 `manualHD` 使清空回退原值、离线 `sceneData()` 透传 `generation` 至 `sceneCoordinates()` 修复 v9 六角原点）及 `P17C1-L1`～`L4`（新增 32 项回归及 14.360 隔离双端复验） | 111 文件 / 3,698 项 | [验收](archive/p17c1-migration-breakdown-acceptance.md) · [边界](archive/p17c1-migration-breakdown-deferred-issues.md) | **需返工** |
| **v1.4.48** | **P17C-1-MigrationAndStatBreakdown** | 迁移导出/导入全链路大升级 + 核心数值绿增红减悬停拆解 + NPC 紧凑卡与羊皮纸防御伤情补齐：单语 A/B 导出选项、2×2 媒体估算卡片弹窗与「开始导出/取消」、>85 MiB 自动多卷分包逐卷下载释放内存及末包 `bundle-sha256.txt` 先验验真（缺卷/错卷/乱序/篡改零落库，向后兼容旧单包）、`A15` 保真度矩阵与 `F-11` 版本冲突引用待核传播；无损导入六维/BAB/CMB/非致命伤及 `actual()` 读回、手填/迁移角色三主题完整技能页与投骰/点名、已核定 HD 手填 PC 三条休息路径与战外动物属性 Buff（未知 HD 不猜 1）、旧穿戴装备修正与持用武器自动入战斗栏及标准职业能力模板+`actions[]` 兜底（彻底忽略旧 JS 脚本）；`M04` 源/目标 `sceneX/Y` 与 `levels[0].textures.offsetX/Y` 零像素校正；三主题核心派生栏「基础 + 绿/红调整总值 & 悬停逐条明细气泡」（不泄未鉴定真名）及 `compact.ts`/`parchment.ts` `guards(actor)` 防御/易伤/伤情补齐 | 111 文件 / 3,666 项 | [验收](archive/p17c1-migration-breakdown-acceptance.md) · [边界](archive/p17c1-migration-breakdown-deferred-issues.md) | **需返工** |
| **v1.4.47** | **P17B-GrowthSearchAndCombatPolish 特批定向补丁** | 按监督会话特批严格限定 4 业务文件闭环 `P17B-R3-M1`（`health.ts` `restRisk()` 按升序逐刻模拟 `[now, until]` 全部到期及起点前未清属性增益拦停首个不安全时刻、`time/panel.ts` 放宽至任意属性增益到期）、`P17B-R3-M2`（`ledger.ts` 废弃 `modifiedTime` 改用非空生命/生存/体质计时快照凭据 `vitalsStamp` 覆盖非致命/流血/稳定/属性伤吸/负级往返写入，确保重叠纯计时早操依次撤回对称恢复稳定态且空凭据不误放行）及 `P17B-R3-L1`～`L2`（时间面板勾选休息取消勾选效果结算遇属性增益到期明确阻断、`quick-actions.ts` 环级选择器键失效返回 `undefined` 不静默换职）（新增 25 项回归） | 104 文件 / 3,591 项 | [验收](archive/p17b-growth-search-polish-acceptance.md) · [边界](archive/p17b-growth-search-polish-deferred-issues.md) | 已验收封板 |
| **v1.4.46** | **P17B-GrowthSearchAndCombatPolish 复审补丁** | 闭环 `v1.4.45` 双盲复审全部 9 项：`P17B-R2-H1`（`restRisk()` 预检 `[now, until]` 体质/属性增益到期后实际生命态拦停濒死/死亡、扎营与时间面板统一先结到期扣血再算休息恢复）、`P17B-R2-M1`～`M4`（记录首次实得体质 HP 增量并共享重叠收益杜绝穿脱腰带错扣/白嫖、负血稳定者体质回落不破坏原稳定态、`settlePartyReceipt()` 发布前校验失败安全回滚释放本次 `claimFlag`、快搜按索引分三档有界按需水合使 173 条单字母仅读 5 份文档且不损高级筛选召回）及 `P17B-R2-L1`～`L4`（确认框标题扣战斗负级 HP、法师首级免费额度对齐永久智力、环级下拉改存稳定 `book-level` 键、相对引用核对解析路径 `.js`/`.mjs`）（新增 26 项回归） | 104 文件 / 3,566 项 | [验收](archive/p17b-growth-search-polish-acceptance.md) · [边界](archive/p17b-growth-search-polish-deferred-issues.md) | **需返工** |
| **v1.4.45** | **P17B-GrowthSearchAndCombatPolish 返工** | 闭环 `v1.4.44` 双盲审查全部 13 项：`P17B-H1`～`H2`（新增 `tools/public-bundle.mjs` 递归扫描全部 9 个分包 JS/MJS 与静态/动态引用合法性；熊之坚韧按受装备/GM 覆写/负级影响后的有效上限差额同步增减当前 `hp.value`、计时与生命同笔写入可逆撤回且旧计时只收上限）、`P17B-M1`～`M6`（仅法师与自发职业写入 `known` 且显式 `book` 不可用不换书、换主/解绑/绑已有 NPC/撤权全链路同步随从原生 `ownership`、天生攻击不吃 BAB 迭代且唯一主攻 1.5× 力量、复合弓力不足扣 `-2` 命中、法师 1 级免费戏法+`3+INT` 与每级跨环 2 项免费约束且不受临时智力干扰、快搜分精确/前缀/子串三档不因先满截断后置精确项）及 `P17B-L1`～`L5`（新增 58 项回归及 14.360 六组双端真机复验） | 104 文件 / 3,540 项 | [验收](archive/p17b-growth-search-polish-acceptance.md) · [边界](archive/p17b-growth-search-polish-deferred-issues.md) | **需返工** |
| **v1.4.44** | **P17B-GrowthSearchAndCombatPolish** | KM 式左概要右分步建卡/升级向导 + 里程碑/XP 经验双模式 + 攻击方案随属性推导 + `Ctrl+Space` 可拖拽全局检索与一键入书 + 标题栏整页多语言原文热切 + 大体型长柄冲锋夹击与桌面高频联动打磨：三档 XP 曲线（AoN 表 3–1/12–2）按出席名册均分与原子撤回、KM 式四步向导（FCB、每 4 级加点、`sticky` 技能点条、草稿跨步保留）、攻击方案「随属性推导 / 手填总值」（`A04` 主手/双手 1.5×/副手 0.5×/复合弓/天生攻击自动联动、手填不双加并提示待核）；`Ctrl+Space` 全局检索（5–30 条跨世界同步、中英混搜与全半角归一、严格 `J-02` 分派不伪装免费复制）、`library.ts` 预选本职与原生拖拽/一键入书、窗口标题栏 `[切换][弹出][关闭]` 整页原文热切（保留双语标题、纯视图零写库）；多格矩形夹击与大体型/长柄冲锋借机双模结算含免费摔绊（`AUD-BUG-06`）、靠墙四向寻锚点放大变形退回原格（`AUD-BUG-11`）、P13 智力吸取预算修正/超额专长/已读与豁免分离（`AUD-BUG-12`/`X-02`）、伙伴早操与自动继承 `OWNER`/旧 P3 召唤折叠（`AUD-BUG-13`/`15`）、非致命满额溢真伤 vs 再生、有限次数折磨、同名召唤批次短码与跨图通道抵达可见危害单次触发（`G-02`/`03`/`X-01`/`03`/`J-04`/`A14`/`A18`） | 101 文件 / 3,482 项 | [验收](archive/p17b-growth-search-polish-acceptance.md) · [边界](archive/p17b-growth-search-polish-deferred-issues.md) | **需返工** |
| **v1.4.43** | **P17A-QuartermasterAndActionBars 特批定向补丁** | 按监督会话特批严格限定闭环 `P17A-R3-M1`（`drafts.ts`/`compact.ts` 导出 `syncNPCDraft` 同步非草稿 HP/临时 HP `baseline`/`source` 并收紧 `bindNative()` 同 `root` 守卫杜绝未重绘陈旧 DOM 覆盖远端）、`P17A-R3-M2`（`ledger.ts` 撤回含 `packDrops` 流水强检目标为现役 `roster().vault` 拦截跨库 `Blocked`）及 `P17A-R3-L1`～`L3`（`readableLoad()` 改用 `disclosed(vault, u)` 并获批于 `src/quarter/index.ts` 净增 10 行接入公库棋子/场景/参战者 `refreshLoads()` 缓存联动、`deliverReversal()` 标记写盘独立异常提示、同格慢拖放 ABA 单格修订号）（新增 11 项回归） | 95 文件 / 3,414 项 | [验收](archive/p17a-quartermaster-actionbars-acceptance.md) · [边界](archive/p17a-quartermaster-actionbars-deferred-issues.md) | 已验收封板 |
| **v1.4.42** | **P17A-QuartermasterAndActionBars 复审补丁** | 闭环 `v1.4.41` 双盲复审全部 9 项：`P17A-R2-H1`～`H2`（保留全部 `dropped(a).actors` 参与重量锁定仅放行显式 `recover` 与 `Off` 杜绝失联/暂停卸包提前解锁；解耦可见重量与权威规则负重、禁止分配对承载人所有者不可读物品且失权后两端衍生规则恒等且零泄露）、`P17A-R2-M1`～`M5`（`clearEmptyLoads()` 仅针对现役公库并接入 `domain === "craft"` 解决换库清扫与造物取消退款冲突、NPC 紧凑卡切完整表单重建草稿基线并保留关窗/冲突保护、旧式宝箱扫库跳过零充能等 `!tradable` 物品同时保留未鉴定密封件、非公库宝箱分账遇 `roster.version` 并发冲突自动 `undoInTurn` 补偿）及 `P17A-R2-L1`～`L2`（撤回回执发送失败幂等补发、区分结构性重置代次支持独立格并发慢拖放）（新增 12 项回归） | 95 文件 / 3,403 项 | [验收](archive/p17a-quartermaster-actionbars-acceptance.md) · [边界](archive/p17a-quartermaster-actionbars-deferred-issues.md) | **需返工** |
| **v1.4.41** | **P17A-QuartermasterAndActionBars 返工** | 闭环 `v1.4.40` 双盲审查全部 14 项：`P17A-H1`～`H4`（按账本最终库存原子清理空币/空物品 `pack.places`/`pack.origins` 并忽略 0 重量幽灵键防死锁、`Off` 档不阻断经济操作与正式 GM 回收失联/删除/暂停卸包行囊、按局部差量合并分摊保留不可见队友归属且玩家侧过滤 `!readableItem(i)`、`drafts.ts` 改回原值必检远端冲突且仅推进已回读确认字段支持可空数字字段）、`P17A-M1`～`M5`（旧式 `venue` 宝箱扫库跳过非装备/已装备/预留项、常驻品撤回发关联私密回执并优先于旧成交回执支持跨 GM 撤回、点名/扎营/分账确认与提交绑定 `roster().version`、整袋四币转运解耦单商品定价上限、动作条异步拖放核对布局代次防覆盖恢复默认）及 `P17A-L1`～`L5`（新增 32 项回归及 14.360 双端/冷重载真机复验） | 95 文件 / 3,391 项 | [验收](archive/p17a-quartermaster-actionbars-acceptance.md) · [边界](archive/p17a-quartermaster-actionbars-deferred-issues.md) | **需返工** |
| **v1.4.40** | **P17A-QuartermasterAndActionBars** | 团队大管家与公共物品库/三档负重与实体币 + WoW 风格自由多动作条 + 开战自动回合追踪、系统级 UX 底座与资源目录管理：统一出席小队名册（`G-06`）、原生 `loot` 公共库/金库与大管家权限（`A16` 未鉴定密封延续与 WBL 零剧透）、战利品箱急取与一键扫库及保留收益结案退役遭遇（`G-04`）、三档负重 `Off`/`Light`/`Strict`（`J-01` `Strict` 实体币种 50 枚/磅、次元袋/基地免算、坐骑分摊、战时卸包扣 Move 与离场警示）、幕间批售/金库团购/造物协同看板（`R-01` 重复购买短号查账、`R-02` 活跃流水禁切外部记账方）；多条自定义行列缩放动作条（`(0,0)` 定位、四边与相邻磁吸、锁定/恢复默认、跨世界同步）；开战自动 `turnTracker` 与引导横幅（`AUD-GAP-01`）、4 档 UI 缩放 + 高对比度、5 个原生快捷键（不抢中文输入法、预留 `Ctrl+Space`）、GM 首次 1 页向导与跨世界预设不继承编年史同意（`G-05`）、`data`/`s3` 资源目录安全沙箱（默认 `pf1-media` 兼容 `pf1-reborn-media`）、~35 条术语悬停小百科与工作台代次缓存（`R-04`） | 95 文件 / 3,359 项 | [验收](archive/p17a-quartermaster-actionbars-acceptance.md) · [边界](archive/p17a-quartermaster-actionbars-deferred-issues.md) | **需返工** |
| **v1.4.39** | **P16.8B-MultiplayerAndLocks 单文件收口** | 按监督会话批准严格限定单业务文件 `src/lab/cards.ts` 闭环 `P16.8B-R5-H1`（将 `Card.offerRefresh` 改为 `stale: boolean`，涵盖 `initialState`/`settleState`/`postState` 三检查点漂移并在 `liveContext()` 锁存 `"changed"`，重算保存成功方清 `stale` 解锁、保存失败不解锁，无 `plan.refresh` 提案仅留手裁/废弃、彻底杜绝直接应用旧事实）（新增 4 项回归） | 89 文件 / 3,304 项 | [验收](archive/p16.8b-multiplayer-locks-acceptance.md) · [边界](archive/p16.8b-multiplayer-locks-deferred-issues.md) | 已验收封板 |
| **v1.4.38** | **P16.8B-MultiplayerAndLocks 单文件收口** | 按监督会话批准严格限定单业务文件 `src/lab/cards.ts` 闭环 `P16.8B-R4-M1`（`meleeTargets()` 探测 `hit.ranged` 改传空编辑数组 `edits.map(() => ({}))` 防孤立切片抛 `InvalidRoll` 误删活卡或丢进度）与 `P16.8B-R4-M2`（`card.before` 绑定生成 `lines` 时的快照 `now`，校验 `initialState`/`postState`/`state` 均 `"ready"` 方允许 `auto` 自动落账，覆盖 `A→B→A` 往返与保存期漂移）（新增 5 项回归） | 89 文件 / 3,300 项 | [验收](archive/p16.8b-multiplayer-locks-acceptance.md) · [边界](archive/p16.8b-multiplayer-locks-deferred-issues.md) | **需返工** |
| **v1.4.37** | **P16.8B-MultiplayerAndLocks 特批定向补丁** | 按监督会话特批严格限定 4 业务文件闭环 `P16.8B-R3-M1`～`M3`（仅对实际近战且近战威胁目标的子击采样夹击依赖、不误冻结 60 尺远程/法术卡，混合/投掷转近战重算同步刷新；涉及魔法提案在 `claim()` 前前置 `ensureSettled()` 且迟到未决保留审核卡、覆盖专注失败直通；`submit()` 在 `claim()` 后仅拦 `"expired"` 遇 `"changed"` 保留原骰与草案供 GM 重算）及 `P16.8B-R3-L1`～`L2`（`switch` 重复切同方案前移拦截、分击 `put()` 后复查 `matchesRecord` 与 `writerEpoch()`）（新增 19 项回归） | 89 文件 / 3,295 项 | [验收](archive/p16.8b-multiplayer-locks-acceptance.md) · [边界](archive/p16.8b-multiplayer-locks-deferred-issues.md) | **需返工** |
| **v1.4.36** | **P16.8B-MultiplayerAndLocks 复审补丁** | 闭环 `v1.4.35` 双盲复审全部 8 项：`P16.8B-R2-M1`～`M5`（独立于当前选弓样式按实际近战方案计算夹击依赖、`detachDeletedCard()` 校验私账就绪/无未决或预留收据并按实际终态区分已写/手裁/撤回、`cleanArchive()` 同账更新固化终态草案防复活且收据并发消失拒写、`selfTarget` `casterInputs()` 纳入方案/穿戴装备/魔杖充能/卷轴数量、全部意图与资源消耗路径前置校验提前至 `claim()` 前并认领后复核）及 `P16.8B-R2-L1`～`L3`（公开先攻 `veil` 成员允许 `delay`、治疗改判/重算更新明细文案、对齐交接标题）（新增 25 项回归） | 89 文件 / 3,276 项 | [验收](archive/p16.8b-multiplayer-locks-acceptance.md) · [边界](archive/p16.8b-multiplayer-locks-deferred-issues.md) | **需返工** |
| **v1.4.35** | **P16.8B-MultiplayerAndLocks 返工** | 闭环 `v1.4.34` 双盲审查全部 16 项：`P16.8B-H1`～`H6`（无活动视野回退同层几何视线与 `delay` 独立公开先攻判定、多目标重复分配全力攻击去重、精准指纹纳入第三方夹击/擒抱/`worldTime` 计时与 `selfTarget` 独立资格快照、模态交互移出 `turnWrite` 且取消不占位、治疗重算复核 `undead` 与最新伤病快照、手动结案/删卡解绑不再死锁归档）、`P16.8B-M1`～`M5`（`chargeState`/`reservation` 放行 `issuedSummon`、`owner()` 校验随从主人 `OWNER` 与 `!suspended`、油腻术等 `assist` 改判失败清 `magic.end`、被挤出 20 场战报保留 `finalPhase` 映射、危害索引读失败有限退避与事件唤醒重建）及 `P16.8B-L1`～`L5`（另修同值治疗重算空更新误报；新增 41 项回归及 14.360 八组双端真机复验） | 89 文件 / 3,251 项 | [验收](archive/p16.8b-multiplayer-locks-acceptance.md) · [边界](archive/p16.8b-multiplayer-locks-deferred-issues.md) | **需返工** |
| **v1.4.34** | **P16.8B-MultiplayerAndLocks** | 跨阶段一致性清零下篇（多人战斗自治 + 聊天卡抗微移与治疗改判 + 跨模块死锁解除与首跑 `B05` 五轮对账）：玩家 HUD/角色卡意图自治通道（切武器/姿态/单打含关联 Boss/全力/施法/特技/资源池/延迟预备/结束回合，严守 GM 单写锁与单审批）、开放关联 Boss 与 `masterLink` 伙伴/`issuedSummon` 召唤物攻击、世界×个人自动化降级上限；聊天卡精准指纹抗旁观者微移与 `combatPrivate` 草案持久化、治疗法术绿字预览与改判防反扣血、共享原骰事实改判与全力换目标及超时查账；拆分 `containerId`/`appraiserId` 解除未鉴定跨人/宝箱死锁与密封转交、变形跨图保留与仅活动场景冲突校验、召唤物踩陷阱与 50 异图零账本读场景内存索引、限次奇物与商贸货转手保真、GM 交接/20 场归档/编年史跨设备去噪与生产除“测试”字样；完成 `B05` 固定五轮手算对账（91→91→79→71→66） | 87 文件 / 3,210 项 | [验收](archive/p16.8b-multiplayer-locks-acceptance.md) · [边界](archive/p16.8b-multiplayer-locks-deferred-issues.md) | **需返工** |
| **v1.4.33** | **P16.8A-CoreConsistency 特批定向补丁** | 按监督会话特批严格限定闭环 `P16.8A-R3-H1`（关追踪攻击遇任何战斗池/神导术消耗源在审前与落盘前均转 `Manual` 手裁，共享回执严格白名单剔除 `uses`/`tactics`/私有事件键并整条替换清除旧回执残留）、`P16.8A-R3-M1`～`M3`（非当前行动者未提交防御姿态与擒抱目标均停下手裁、审批期间复核目标生物类型/亚种/亡灵/绑定特征变化拦截 `Conflict`）及 `P16.8A-R3-L1`～`L2`（过期按轮召唤入新遭遇后显式 `dismiss` 报 `Conflict`、零实损补封死分支与 `plan()` `newSeal` 契约一致可达）（新增 14 项回归） | 85 文件 / 3,156 项 | [验收](archive/p16.8a-core-consistency-acceptance.md) · [边界](archive/p16.8a-core-consistency-deferred-issues.md) | 已验收封板 |
| **v1.4.32** | **P16.8A-CoreConsistency 复审补丁** | 闭环 `v1.4.31` 复审全部 10 项：`P16.8A-R2-H1`（关追踪战斗攻击完整接入战术/法术防护/抗力/吸收池及撤回，旧回执无法对称表达的制裁首击与未提交防御姿态明确停下手裁）、`P16.8A-R2-M1`～`M6`（按 `b.round === undefined` 统一区分按秒变形批次并保护脱战跳过/扎营/新遭遇、`drainClock()` 冻结失败窗口 + 有界批处理最多 8 窗口 + 回拨安全重扫、`minimumNonlethal` 清 `m1Head` 并监听 `nonlethal`/`stable`/`dead`、战外/关追踪真实掉血解除稳定并对称撤回、`treat()` 创建事件预设 `e.private = true` 杜绝战报泄露、关追踪豁免与当前行动者倒地解耦）及 `P16.8A-R2-L1`～`L3`（新增 30 项回归） | 85 文件 / 3,142 项 | [验收](archive/p16.8a-core-consistency-acceptance.md) · [边界](archive/p16.8a-core-consistency-deferred-issues.md) | **需返工** |
| **v1.4.31** | **P16.8A-CoreConsistency 返工** | 闭环 `v1.4.30` 审查指出的全部 `P16.8A-H1`～`H5`（战斗防死结界回归单一真源移除墙钟比较、`castingIssue()` 纳入 `passiveConditions(a)` 昏迷/震慑、`time/panel.ts` 原生推进区间写完出队且单条失败不阻塞后续、战外/关追踪玩家回执持久化并对称撤回 `minimumNonlethal` 与 `survival.dead`、`pf1-reborn-creatures-core` 升至 `1.1.0` 且 `minimum: "1.4.30"`）、`P16.8A-M1`～`M8`（战外按秒变形纳入受控跳过与扎营豁免、`printedProfiles()` 透传 `ability`、`restRisk()` 纳入按轮毒药、NPC/魔宠/伙伴措手不及 AC 保留敏伤罚值、DR 去重与 17 条超限双语阻断、旧 `bond` 按真实伤情差额同步、关追踪确认豁免走私有战斗记录、战内召唤提交前落中间阶段防删战斗误返位）及 `P16.8A-L1`/`L2`/`L4`（新增 45 项回归及 14.360 八组双端真机复验；`L3` 留归 `P16.8B`） | 85 文件 / 3,112 项 | [验收](archive/p16.8a-core-consistency-acceptance.md) · [边界](archive/p16.8a-core-consistency-deferred-issues.md) | **需返工** |
| **v1.4.30** | **P16.8A-CoreConsistency** | 跨阶段一致性清零上篇（时钟/到期真源 + 召唤不返位原典裁决 + 生物契约扩容与实例类型 + 生死/资格/一次性来源与生存精度闭环）：统一 `time/panel.ts` 跳过/勾选/自然推进与 `effects`/`warded`/`sight`/`hud` 单一到期真源（扎营不清召唤、回拨不复活已结算项）；召唤返位收敛为仅取消/补偿/GM 战斗撤销退位（`AUD-DEC-01`）；扩展 `forms/contract.ts` 可选字段（`trip`/`ability`/`defenseArray`/`sr`/`criticalImmune`/`speeds`）、补全 239 条召唤映射实例 `creatureType`（`F-07`）并同步核心生物包与 `hashes.json`；根治 `F-01`～`F-06`、`G-01` 与 `AUD-BUG-10`（负级致死持久化、死魔宠/死伙伴不随涨血或升级复活、早操双次资格复核、医疗术清属性伤/毒病/失明保留吸取与负级并可撤回、神导术一次消耗不白嫖、0 HP 标准动作 -1 HP、长休/扎营濒死流血途中豁免前置停顿及 4 处精确规则修正） | 85 文件 / 3,067 项 | [验收](archive/p16.8a-core-consistency-acceptance.md) · [边界](archive/p16.8a-core-consistency-deferred-issues.md) | **需返工** |
| **v1.4.29** | **P16.5B-CoreBestiary 返工** | 闭环 `v1.4.28` 强制双盲脱敏终审全部 9 项：`P16.5B-H1`（独立模块 `OGL-1.0a.txt` 分节列出 `Designation of Open Game Content` 与 `Designation of Product Identity`，完整 16 条 §15 收敛至 `section15.txt` 单一事实来源并由 `validate-creatures.mjs` 逐行比对）、`P16.5B-M1`～`M6`（移除硬编码模块 ID 改按通用 `replacesPacks` + `(name, mode)` 与 P10 整包禁用回退并支持传递替代链、紫菌触手主攻判定、海豚/虎鲸纯游泳水生门禁、强化召唤联动变体 CON DC/双手 1.5×/灵巧反超/`agileManeuvers`、召唤实例摘要剔除传送/跨界/再召/许愿、原牛保留野兽形态 II/自然变身）及 `P16.5B-L1`～`L2`（超大型风元素飞行 120 尺、清理运行环境端口字样）（新增 20 项回归） | 83 文件 / 3,006 项 | [验收](archive/p16.5b-core-bestiary-acceptance.md) · [边界](archive/p16.5b-core-bestiary-deferred-issues.md) | 已验收封板 |
| **v1.4.28** | **P16.5B-CoreBestiary** | 核心 173 只纯 OGL 脱敏生物独立 P10 扩展模块 `pf1-reborn-creatures-core`（独立版本 1.0.0，`priority: 100`）：覆盖 B1–B4（165/3/3/2，0 条 B5/B6）、359 条用途映射（召怪 95/95、自然盟友 90/90、形态 69、动物伙伴 31、魔宠 20）、25 条变体规则（13 种独立变体机械差量：巨蚁工蚁/雄蚁、10 种 Mephit、Pixie）、全量映射至 14 枚原创分类 SVG（支持 `lookupArt()` 覆盖）、模块发行层内嵌完整 `OGL-1.0a.txt` 与 Bestiary 1–4 §15 声明、全量接入 `npm run validate:creatures` 强校验并固化 173 条规范 `contentId` + 纯数据 SHA-256 摘要基线（需强制高级子模型双盲脱敏与脱版权终审） | 83 文件 / 2,986 项 | [验收](archive/p16.5b-core-bestiary-acceptance.md) · [边界](archive/p16.5b-core-bestiary-deferred-issues.md) | **需返工** |
| **v1.4.27** | **P16.5A-FormsAndSummons 复审补丁** | 闭环 `v1.4.26` 复审唯一阻断项 `P16.5A-R2-H1`（关联战斗私密缓存未就绪 `!readyForPrivate(combat)` 时跳过该批次过期/收据裁剪与清理，待私有事件就绪后合并重扫防误删 `released`/`refunded` 撤销收据或误清场回滚 `building` 批次）及 `P16.5A-R2-L1`～`L3`（脱图恢复补精确 `undo` 豁免参数、后续落图校验施法者位置与新棋子六字段异常仅补偿本次落放、补齐创建快照/整块 `flags`/`issue()` 生命周期矩阵单测）（新增 12 项回归） | 82 文件 / 2,972 项 | [验收](archive/p16.5a-forms-summons-acceptance.md) · [边界](archive/p16.5a-forms-summons-deferred-issues.md) | 已验收封板 |
| **v1.4.26** | **P16.5A-FormsAndSummons 返工** | 闭环 `v1.4.25` 审查指出的全部 `P16.5A-H1`～`H5`（7 个新增 GM 权威旗标纳入全四路守卫、`listed()`/`visibleSource()` 透传 `user` 杜绝 GM 私有替代包错杀、`formBatch` 纳入持久化 `undoing` 状态机与先恢复再撤战斗精确退位、多只召唤第 2+ 棋子失回执仅补偿删新建棋子、普通施法与工作台统一变形/自然施法资格及放行 `alter-self`）、`P16.5A-M1`～`M8`（真实文档权检与 `formTemplate` 读取、视线+移动+大体型内部穿墙校验、元素/巨龙按实际体型取阶梯、0.2–3 格施法者占格算射程、`dismiss` 校验玩家状态与战斗回合、非人形屏蔽普通装备护甲及植物增强体质/5 尺移速、同步 `long`/`tall` 触及与超小型敏捷 CMB、异步 `preflight()` 重算）及 `P16.5A-L1`～`L5`（新增 41 项回归及 14.360 双端真机复验） | 82 文件 / 2,960 项 | [验收](archive/p16.5a-forms-summons-acceptance.md) · [边界](archive/p16.5a-forms-summons-deferred-issues.md) | **需返工** |
| **v1.4.25** | **P16.5A-FormsAndSummons** | 召唤与变形工作台核心引擎 + 14 枚原创生物分类 SVG 棋子图标 + 自动化 OGL/PI 脱敏门禁脚本（`npm run validate:creatures`）：统一释放面板（收藏/频次推荐 + 毫秒虚拟检索、遵循 P10 书目/Ban List 与 `replacesPacks` 优先级互斥、校验 CL/自然变身/对立阵营/水生/自然施法）；高环召低环（1 / `1d3` / `1d4+1` + 高等召唤/强化召唤/天界炼狱模板）、本地射程高亮逐点落放（取消不扣位、落怪权威扣位掷骰）与整批遣返/到期/战斗撤销；原位变形悬停属性预览、`activePolymorph` 覆写（装备融合/人形保留）与 `lookupArt`/分类 SVG 替模改占格原子还原；附 6 个纯 OGL 示范生物模板用于全链路实测（不含 173 只全量生物包） | 82 文件 / 2,919 项 | [验收](archive/p16.5a-forms-summons-acceptance.md) · [边界](archive/p16.5a-forms-summons-deferred-issues.md) | **需返工** |
| **v1.4.24** | **P16B-CoreSDK 特批定向补丁** | 按监督会话特批严格限定 2 文件闭环 `P16B-R3-M1`（`actor-locale.ts` 单文档读取 `try/catch` 隔离与单一定时器指数退避、8 次连续 `Conflict` 上限停轮询及新事件恢复）与 `P16B-R3-M2`（`drop.ts` 全扩展类型复制前统一核对显式 `sourcePack` 及全部角色观察者 `readers(a)` 可读性并保护唯一可读 P10 禁用条目的 GM 特批路径）（新增 8 项回归） | 78 文件 / 2,857 项 | [验收](archive/p16b-core-sdk-acceptance.md) · [边界](archive/p16b-core-sdk-deferred-issues.md) | 已验收封板 |
| **v1.4.23** | **P16B-CoreSDK 复审补丁** | 闭环 `v1.4.22` 复审全部 7 项 `P16B-R2-H1`（已加载索引缺文档的异 ID 替代法术不再抛 `RangeError: spell` 拖垮虚拟货架，`currentEntry()` 校验唯一条目可读性）、`P16B-R2-M1`（核心 ID 法术豁免链式 `shadows` 同名异 ID 遮蔽）、`P16B-R2-M2`（`forgetSealed()` 串行队列与脏标记重试确保批量转密与写锁重叠零漏清）、`P16B-R2-M3`（法术商品首次询价解析商品键预载纯法术替代包触发回退）、`P16B-R2-M4` & `L1`（世界物品拖放已让位/不可读/已删扩展法术统一拦截入书）与 `P16B-R2-L2`（仅导入物品译文时同步复核已有 `actor:` 译文）（新增 10 项回归） | 78 文件 / 2,849 项 | [验收](archive/p16b-core-sdk-acceptance.md) · [边界](archive/p16b-core-sdk-deferred-issues.md) | **需返工** |
| **v1.4.22** | **P16B-CoreSDK 返工** | 闭环 `v1.4.21` 审查指出的全部 `P16B-H1`～`H2`（禁止 `replacesPacks` 英文名冒充遮蔽核心法术并分离历史法术 ID 解析与新增候选、贯通配置/自发/造物/货架与单品首次询价让位；`sourceOf()` 显式历史 `sourcePack` 严守原包、省略时按当前权限与策略选活跃胜出者）、`P16B-M1`～`M5`（补齐 `previewLocales`/`ready` 无参 `forgetSealed()`/已开合集窗秘密与失权译文清理、同 ID 核心法术保留原 `tier`/规则/完整 `rank`、已加载索引缺文档回退原包、`grants` 重授 `fastMovement`/`scribeScroll` 贯通速度/前置/制造、战士替换 `bonusFeat` 动态增减专长框并冲突保留）及 `P16B-L1`～`L4`（新增 19 项回归及 14.360 双端真机复验） | 78 文件 / 2,839 项 | [验收](archive/p16b-core-sdk-acceptance.md) · [边界](archive/p16b-core-sdk-deferred-issues.md) | **需返工** |
| **v1.4.21** | **P16B-CoreSDK** | v1 底层封板下篇（扩展契约与公开 SDK 一次性封板）：声明式变体职业（`archetype.replaces`/`grants` 冲突拦截与 P13/P10 联动）及分页职业子选项池（血脉/领域/巫术/发现/狂暴之力等通用池）；内容包通用让位互斥（`replacesPacks` + `priority` 同 `contentId`/规范名覆写、禁用/卸载零残留恢复，零硬编码外部模块 ID）；`game.system.api.v1` 公开动态主题 `registerTheme`（白名单 CSS 变量与跨世界同步）、光标包 `registerCursorPack`（32/64px 本地安全 PNG 优先接管与回退）、逐文件 GM 授权导入适配器 `registerImportAdapter`、只读立绘映射 `registerArtMap`/`lookupArt` 与纯文字只读面板 `registerPanel`；外部公开 `Actor` 合集及其内嵌项 Babele 原生多语言扩展（严格防剧透、私有合集与未鉴定物品隔离） | 78 文件 / 2,820 项 | [验收](archive/p16b-core-sdk-acceptance.md) · [边界](archive/p16b-core-sdk-deferred-issues.md) | **需返工** |
| **v1.4.20** | **P16A-CoreTypes 复审补丁** | 闭环 `v1.4.19` 复审全部 6 项 `P16A-R2-H1`（更新路径拦截无操作符精确键 `flags`/`flags.pf1-reborn` 及整块删除防助理 `labGM` 清除形态凭据）、`P16A-R2-M1`（非链接独立棋子按自身 HD 计算 `drainedLevel`）、`P16A-R2-M2`（统一 5 类空白 SR 槽允许单一防御文本补全）、`P16A-R2-M3`（P11 新箱逐堆记录 `{id, quantity}` 阻止堆叠增数静默删除、兼容旧 `string[]`）、`P16A-R2-L1`（危害棋子补 `ownership` 校验并拒非空 delta）与 `P16A-R2-L2`（独立棋子防御阵列按 DR 与五能量逐项互补合并）（新增 16 项回归） | 74 文件 / 2,771 项 | [验收](archive/p16a-core-types-acceptance.md) · [边界](archive/p16a-core-types-deferred-issues.md) | 已验收封板 |
| **v1.4.19** | **P16A-CoreTypes 返工** | 闭环 `v1.4.18` 审查指出的全部 `P16A-H1`～`H4`（`Token`/`ActorDelta`/`prototypeToken` 危害/宝箱与整块 `flags` 守卫、Exchange 未知 HD 负向等级防误判死、链接角色变形前图独立持久备份与删棋/清场恢复、P11 清场前核验宝箱钱包/关联未撤回 P4 账本）、`P16A-M1`～`M9`（魔宠含空格/中文技能分支、未鉴定物品防剧透隔离占位、战外危害撤回保留非链接原型继承、旧 `bond` 参战锁、低级动物伙伴暂停派生、SBC 拒 `N/unit` 次数型频率、Exchange 混合防御/SR 逐项互补与冲突提示、普通毒病特性不误转折磨）及 `P16A-L1`～`L5`（新增 36 项回归及 14.360 三端真机复验） | 74 文件 / 2,755 项 | [验收](archive/p16a-core-types-acceptance.md) · [边界](archive/p16a-core-types-deferred-issues.md) | **需返工** |
| **v1.4.18** | **P16A-CoreTypes** | v1 底层封板上篇（4 项地基一次封死）：原生 `hazard`（陷阱/危害：GM 私账密封防剧透、快搓 CR/造价公式、一键绑定 Region 自动/半自动双模触发与战内外双撤回）与 `loot`（独立战利品箱：钱袋/物品栏/一键平分赃，P11 遭遇改产 `loot` 并 100% 兼容 `npc+venue`）、`activePolymorph` 形态覆写与 Fine–Colossal Token 占格/立绘原子还原原语（联调变巨/缩小术）、`masterLink` 随从通用框架（动物伙伴 4/7 级成长、魔宠半血/技能级数同步、坐骑/幻灵进化点槽、玩家申请 + GM 复验双方所有权审批、兼容 `bond`）、一次性收口 SBC 与在线/离线/跨系统迁移（多 DR/五能量/SR/折磨/负向等级、`item-piles`→`loot`、陷阱→`hazard`） | 74 文件 / 2,719 项 | [验收](archive/p16a-core-types-acceptance.md) · [边界](archive/p16a-core-types-deferred-issues.md) | **需返工** |
| **v1.4.17** | **P15.9-CombatDefenses 复审补丁** | 闭环 `v1.4.16` 复审唯一阻断项 `P15.9-R2-H1`（`relevant()` 在剥离操作符前显式匹配整块替换/删除 `==system`/`-=system` 覆盖 `Actor`/`ActorDelta`/`Token.delta` 三路径防绕过防御与治理守卫）及 `P15.9-R2-L1`～`L3`（显式 `defenseArray: null` 拒收、战外 0 伤害隐藏旧 DR 突破条件、同会话 `reverse()` 核验非链接棋子实例连续性）（新增 5 项回归） | 71 文件 / 2,683 项 | [验收](archive/p15.9-combat-defenses-acceptance.md) · [边界](archive/p15.9-combat-defenses-deferred-issues.md) | 已验收封板 |
| **v1.4.16** | **P15.9-CombatDefenses 返工** | 闭环 `v1.4.15` 审查指出的全部 `P15.9-H1`（`preUpdateToken`/`preUpdateActorDelta` 完整差量投影与空 `system` 继承守卫）、`P15.9-M1`～`P15.9-M9`（攻击法术/原创能力进攻目标加值与首击撤销、通用战斗写链非链接棋子实例校验、自然 1 不碎像、破敌强校验非空方案、宿敌与 *Instant Enemy* 取高、类法术 CL 扣战斗负向等级、自目标不掷 SR、手填新旧 DR 统一有效强化判定、免费摔绊双骰同锁 `authorityDie`）及 `P15.9-L1`～`L5`（新增 38 项回归及 14.360 双端真机复验） | 71 文件 / 2,678 项 | [验收](archive/p15.9-combat-defenses-acceptance.md) · [边界](archive/p15.9-combat-defenses-deferred-issues.md) | **需返工** |
| **v1.4.15** | **P15.9-CombatDefenses** | 复合防御阵列、SR/失手率/镜影术与目标关联条件加值 3 合 1：多条物理 DR（全/任一突破条件、生效取高、接触/能量不吃 DR）与五能量抗力/免疫/易伤（先 ×1.5 向下取整再减抗力）、GM 权威锁内 SR（含双穿透专长）/20% 与 50% 隐蔽/镜影术（上限 8、判中或近失 ≤5 碎像）全链路可撤销、目标绑定制裁邪恶（命中/等级伤/首击翻倍/偏斜 AC/穿 DR）/宿敌/破敌/研究目标通用槽（换目标退效、零污染全局、不含 SBC/迁移映射） | 71 文件 / 2,640 项 | [验收](archive/p15.9-combat-defenses-acceptance.md) · [边界](archive/p15.9-combat-defenses-deferred-issues.md) | **需返工** |
| **v1.4.14** | **P15.8-TableDepth 最终精确收口** | 按监督会话全库核验批准的 3 文件精确配方闭环 `P15.8-R4-M1`～`M4` 与 `R4-L1`（`campPlan` 传入 `drained` 并以 `recoveryMax` 封顶、`syncCon` 统一 `recoveryMax` 与无负向等级基准求 CON 差值实现双顺序路径守恒、`delta===0` 同批新增负向不拉回及 `recoveryMax` 负参数防御）（新增 5 项回归） | 70 文件 / 2,607 项 | [验收](archive/p15.8-table-depth-acceptance.md) · [边界](archive/p15.8-table-depth-deferred-issues.md) | 已验收封板 |
| **v1.4.13** | **P15.8-TableDepth 特批定向补丁** | 严格限定闭环 `v1.4.12` 仅余 3 处纯数值封顶边界 `P15.8-R3-M1`（单卡与时间面板 `dailyReset()` 扣除战斗负向等级）、`P15.8-R3-M2`（正负值 `when==="wounded"` 房规统一对齐无伤上限且 CON 恢复绝不倒扣血）与 `P15.8-R3-M3`（`syncCon()` 在解除后 `afterDrain` 与前后较少 `baseLevels` 基准下计算 CON 差值）（新增 13 项回归） | 70 文件 / 2,602 项 | [验收](archive/p15.8-table-depth-acceptance.md) · [边界](archive/p15.8-table-depth-deferred-issues.md) | **需返工** |
| **v1.4.12** | **P15.8-TableDepth 复审补丁** | 闭环 `v1.4.11` 复审全部 3 项 Medium `P15.8-R2-M1`（复原弱能术及各类负向等级返还按最终 `drained` 真实新上限封顶）、`P15.8-R2-M2`（`when==="wounded"` 加血房规无伤上限扣除持久与战斗负向等级，同步补齐直接加血与治疗法术封顶）、`P15.8-R2-M3`（战斗弱能术致死写入 `event.freed` 解除擒抱且 `activeHold()` 排除死/昏迷）及 `P15.8-R2-L1`（4 处界面前置禁疗死人）（新增 15 项回归及 14.360 真机复验） | 70 文件 / 2,589 项 | [验收](archive/p15.8-table-depth-acceptance.md) · [边界](archive/p15.8-table-depth-deferred-issues.md) | **需返工** |
| **v1.4.11** | **P15.8-TableDepth 返工** | 闭环 `v1.4.10` 审查指出的全部 `P15.8-H1`（CON 伤害/吸取按前后 `hp.max` 差额同步增减 `hp.value`）、`P15.8-M1`～`P15.8-M7`（保留吸取前 `baseScore`、时钟归属与 `camp` 战斗期拒撤、死亡禁普通治疗/休息/复原/延迟豁免、六属性归 0 昏迷限动、专注失败编年史标 `failure`、手填圣武士 CHA 与 0 下限、`death-ward` 绑定原事件提前解除同步失效）及 `P15.8-L1`～`L6`（新增 26 项回归及 14.360 真机复验） | 70 文件 / 2,574 项 | [验收](archive/p15.8-table-depth-acceptance.md) · [边界](archive/p15.8-table-depth-deferred-issues.md) | **需返工** |
| **v1.4.10** | **P15.8-TableDepth** | 生存损伤、负向等级、专注折磨、全队扎营与 GM 点名速查 7 合 1：GM 专属全队速查矩阵与公开单卡/本地暗骰点名、濒死/失能/流血/稳定/死亡与 P15 编年史联动、属性伤/吸取/非致命伤与 P13 临时黄项区分、负向等级 24h 强韧/防死/复原、可见威胁防御施法专注、轮/分/日毒病折磨追踪及全队 8 小时扎营长休可撤销结算（不含 SBC/迁移字段） | 70 文件 / 2,548 项 | [验收](archive/p15.8-table-depth-acceptance.md) · [边界](archive/p15.8-table-depth-deferred-issues.md) | **需返工** |
| **v1.4.9** | **P15.5-TableQoL 复审补丁** | 闭环 `v1.4.8` 复审唯一余项 `P15.5-R2-M1`（玩家端移动与 GM 确认双有界集合 16 条 / 8 秒按 `move.id` 配对，切图/换回合/删战斗清空缓冲防连续移动交错漏报）与 `P15.5-R2-L1`（早操最终 `phase:"done"` 用独立副本提交不提前改写内存状态）（新增 9 项回归） | 69 文件 / 2,526 项 | [验收](archive/p15.5-table-qol-acceptance.md) · [边界](archive/p15.5-table-qol-deferred-issues.md) · [指南](USER_GUIDE.md) | 已验收封板 |
| **v1.4.8** | **P15.5-TableQoL 返工** | 闭环 `v1.4.7` 审查指出的全部 `P15.5-H1`（无骰申请 + 指定 GM 锁内独立掷骰 + 按 `(seal, actorId, day)` 持久化同日锁）、`P15.5-H2`（引导移动 `entry.seen` 排除秘密/隐藏/隐形威胁者）、`P15.5-M1`～`P15.5-M6`（公开远程/施法双模式脱敏提醒与私有借机/隐形裁剪、派生缓存纳入 `identified`、早操最终写入失败重读账本补偿、规则型 Buff 压制、密封副本与世界装备顶层操作符拦截、实际方案特效绑定）及 `P15.5-L1`～`L3`（新增 15 项回归及 14.360 双端真机复验） | 69 文件 / 2,517 项 | [验收](archive/p15.5-table-qol-acceptance.md) · [边界](archive/p15.5-table-qol-deferred-issues.md) · [指南](USER_GUIDE.md) | **需返工** |
| **v1.4.7** | **P15.5-TableQoL** | 跑团体验高性价比 6 合 1 微增量（不含编队）：一键「早操」多来源长效 Buff 预检/原子串行落账与整批撤回、HUD 四页签槽位拖拽排序与本机只读 PIXI 悬停范围环、未鉴定物品密封发放/全链路防剧透与一键鉴定揭晓撤回、原创 32×32 内联 SVG 暗金光标、纯数据白名单 `fxPreset` 特效绑定与只读通道广播、三档非阻塞反应/借机提醒开关（均接入跨世界偏好同步） | 69 文件 / 2,502 项 | [验收](archive/p15.5-table-qol-acceptance.md) · [边界](archive/p15.5-table-qol-deferred-issues.md) · [指南](USER_GUIDE.md) | **需返工** |
| **v1.4.6** | **P15-Chronicle 返工** | 闭环 `v1.4.5` 审查指出的全部 `P15-H1`（`data-visibility`/受限类名/私密内联骰/大小写系统卡防剧透 + 旧 1.4.5 自动记录保守归 GM-only）、`P15-M1`（公开场景与离场角色 `ownership.default>=2` 及全员可观察校验）、`P15-M2`（预览绑定全账摘要/选中行/渲染签名与删除入队复验）、`P15-M3`（实际状态施加/移除语义投影与自动撤销）及 `P15-L1`～`L4`，并完成 14.360 真机复验（新增 10 项回归） | 66 文件 / 2,474 项 | [验收](archive/p15-chronicle-acceptance.md) · [边界](archive/p15-chronicle-deferred-issues.md) · [指南](USER_GUIDE.md) | 已验收封板 |
| **v1.4.5** | **P15-Chronicle** | 轻量跑团编年史与创作导出器（默认关闭、跨世界仅同步开关与偏好）：8 类细粒度采集开关（含「自动全量录入 GM 发言」与可选玩家 IC）、四档语义结果零骰值/AC/HP 泄露、独立受限日志合集（128 条/页、异步写入与按关联自动撤销去噪）、章标与便签、游戏/现实时间与章节分段、公开/GM 双视角与逐动作/梗概双详略、MD/TXT/JSON/CSV 四格式安全导出与备份+二次确认分段删除 | 66 文件 / 2,464 项 | [验收](archive/p15-chronicle-acceptance.md) · [边界](archive/p15-chronicle-deferred-issues.md) · [指南](USER_GUIDE.md) | **需返工** |
| **v1.4.4** | **P14-VirtualShop 返工** | 闭环 `v1.4.3` 审查指出的全部 `P14-M1`（法术消耗品实时按 `class-${book}` P10 治理重选最低价合法绑定）、`P14-M2`（彻底隔离虚拟商人实体转交/钱包/库存与嵌入写入）、`P14-M3`（扩展包动态注册/注销自动刷新已开货架）、`P14-M4`（配置单调 `version` 纳入 `revision` 防止 `roll→gm→roll` 旧单复活）及 `P14-L1`～`L6`（含中断期间裸 `flags`/命名空间覆写防抹销量），并完成 14.360 真机复验（新增 8 项回归） | 64 文件 / 2,441 项 | [验收](archive/p14-virtual-shop-acceptance.md) · [边界](archive/p14-virtual-shop-deferred-issues.md) · [生态](archive/p4-integrations.md) | 已验收封板 |
| **v1.4.3** | **P14-VirtualShop** | 零物品复制的数据库过滤器式城镇/幕间商店：内置 AoN 8 档聚落预设（`ID=844`）、动态查询 320 件 CRB 装备 + P10 扩展包装备 + 法术消耗品（商人 0 嵌入物品）、常驻/d100 同周期防刷/GM 手裁询货、限量特供并发防超卖、背包回收（折价/贸易品全价/单笔上限）、检索分页与三主题只读详情、只读 `quoteVirtualShop` 与 P4 可撤销账本/P10 硬拦截 | 64 文件 / 2,433 项 | [验收](archive/p14-virtual-shop-acceptance.md) · [边界](archive/p14-virtual-shop-deferred-issues.md) · [生态](archive/p4-integrations.md) | **需返工** |
| **v1.4.2** | **P13-PrereqAudit 复审补丁** | 闭环 `v1.4.1` 复审唯一余项 `P13-R2-M1`（合并前展开操作符/点路径逐行投影、按最终生效专长判定同批依赖及宿主 `BooleanField` 语义对齐）与 `P13-R2-L1`～`L3`（撤级锁内读取、建包后复核助理权限、物品逐项特批不落角色）（新增 12 项回归及 14.360 四路钩子/真机复验） | 63 文件 / 2,414 项 | [验收](archive/p13-prereq-audit-acceptance.md) · [边界](archive/p13-prereq-audit-deferred-issues.md) · [契约](archive/p7a-content-contract.md) | 已验收封板 |
| **v1.4.1** | **P13-PrereqAudit 返工** | 闭环 `v1.4.0` 审查指出的全部 `P13-H1`、`P13-M1`～`P13-M7`、`P13-L1`～`P13-L5`（角色自身 P10 来源与禁用原因指纹、特批绑定 `actor.uuid` 与撤级/撤销清理、4 路径停用重启用严控拦截、职业奖励/种族等效与造物专家限定替代、双选框级联重算、自定义专长黄项及 14.360 真机与 CDP 三主题 0 触发复验）（新增 15 项回归） | 63 文件 / 2,402 项 | [验收](archive/p13-prereq-audit-acceptance.md) · [边界](archive/p13-prereq-audit-deferred-issues.md) · [契约](archive/p7a-content-contract.md) | **需返工** |
| **v1.4.0** | **P13-PrereqAudit** | 按时点触发（平时 0 触发）的轻量声明式前置关联系统 + KM/WotR 式建卡升级筛选 + 玩家一键查卡 / GM 全队批量审卡：补齐 176 项 CRB 专长 AoN 结构化前置与无环 DAG 校验、新增 `soft`/`strict` 前置模式与跨世界预设同步、三主题单卡查卡与指定 GM 全队审卡/私密账本豁免及撤销 | 63 文件 / 2,387 项 | [验收](archive/p13-prereq-audit-acceptance.md) · [边界](archive/p13-prereq-audit-deferred-issues.md) · [契约](archive/p7a-content-contract.md) | **需返工** |
| **v1.3.4** | **P12.5-LegacyTheme 返工** | 闭环 `v1.3.3` 审查指出的全部 `P12.5-M1`（逐窗口/文档/卡片异常隔离与 `mount()` 失败回滚）、`P12.5-M2`（隐藏资源消耗量脱离原生 `<form>`）、`P12.5-M3`（技能分支按 ID 合并统一单一含 `dirty()` 校验检定入口）及 `P12.5-L1`～`L4`，并完成 14.360 真机实测复验（新增 6 项回归） | 62 文件 / 2,373 项 | [验收](archive/p12.5-legacy-theme-acceptance.md) · [边界](archive/p12.5-legacy-theme-deferred-issues.md) | 已验收封板 |
| **v1.3.3** | **P12.5-LegacyTheme** | 系统内置「旧版 PF1 熟悉过渡主题（`legacy`）」：原创暖羊皮纸样式表 `public/legacy.css`、三主题（`fantasy`/`classic`/`legacy`）枚举与跨世界预设同步回滚、PC 七页签熟悉布局（`parchment.ts`，仅移动原节点不复制业务逻辑、页签记忆与跨独立文档同步换肤）、极简 NPC/聊天战报/底部 HUD 换装及 20 级满载实机性能与双端验收 | 62 文件 / 2,367 项 | [验收](archive/p12.5-legacy-theme-acceptance.md) · [边界](archive/p12.5-legacy-theme-deferred-issues.md) | **需返工** |
| **v1.3.2** | **P9-Matrix** | FVTT `v9–v14` 六代世界包 × 多规则系统全矩阵导入验收与定向 Debug：沉淀 12 套原创六代合成回归矩阵（`tests/p9-matrix.test.mjs`），在 14.360 隔离环境完成 25 对首导/重导验收（零写入失败/零冲突/零重复），定向修复 v9 小数坐标灯与棋子、v9 旧名称链接（ID 优先、唯一顶层同名其次）、v9–10 旧路径分隔符及 `v1.3.1` 全部 4 项 Low 备忘 | 62 文件 / 2,360 项 | [验收](archive/p9-matrix-acceptance.md) · [边界](archive/p9-matrix-deferred-issues.md) · [CLI](p9-world-import-cli.md) | 已验收封板 |
| **v1.3.1** | **P12-UniversalImport 返工** | 闭环 `v1.3.0` 审查指出的全部 `P12-H1`、`P12-M1`～`P12-M7`、`P12-L1`～`P12-L5`（三阶段合集模板重导防外来子物品追加、嵌入来源/未来版本/在线离线字段与形状契约收紧、混合多楼层初始层回退、文本表项去旧链、损坏合集容错及 `RELEASE_NOTES_v1.3.1.md`）（新增 8 项回归） | 61 文件 / 2,335 项 | [验收](archive/p12-universal-import-acceptance.md) · [边界](archive/p12-universal-import-deferred-issues.md) · [CLI](p9-world-import-cli.md) | 已验收封板 |
| **v1.3.0** | **P12-UniversalImport** | 通用跨系统团本导入助手（PF2e/D&D 5e/3.5e/其他系统）+ FVTT `v9–v14` 按主版本分层适配架构（自动识别与 `--core-version` 覆盖）+ 六角/无格地图显式处理策略（原样保留或转 5 尺方格并一键跳转 P11 网格对齐助手）；遵守 P10 治理的同名 PF1 生物匹配与极简 NPC 占位卡、静态 Region 与 v14 多楼层支持 | 61 文件 / 2,327 项 | [验收](archive/p12-universal-import-acceptance.md) · [边界](archive/p12-universal-import-deferred-issues.md) · [CLI](p9-world-import-cli.md) | **需返工** |
| **v1.2.4** | **P11.5-RealServerMigration 复审补丁** | 闭环 `v1.2.3` 复审唯一余项 `P11.5-R2-M1`（离线 `assets.path()` 按段重编码消除二次解码）及 `P11.5-R2-L1`～`L3`（SVG 图像函数与属性名收紧、失败结束状态区分、`ROADMAP` 同步）（新增 3 项回归） | 58 文件 / 2,290 项 | [验收](archive/p11.5-real-migration-acceptance.md) · [边界](archive/p11.5-real-migration-deferred-issues.md) · [CLI](p9-world-import-cli.md) | 已验收封板 |
| **v1.2.3** | **P11.5-RealServerMigration 返工** | 闭环 `v1.2.2` 审查指出的全部 `P11.5-H1`（SVG 命名空间 XSS 严格白名单）、`P11.5-H2`（`restoreMedia` 可延后 `issue` 白名单严拒失败条目）、`P11.5-M1`～`P11.5-M3`、`P11.5-L1`～`P11.5-L4` 及脱离正文嵌套媒体回归（新增 14 项回归） | 58 文件 / 2,287 项 | [验收](archive/p11.5-real-migration-acceptance.md) · [边界](archive/p11.5-real-migration-deferred-issues.md) · [CLI](p9-world-import-cli.md) | **需返工** |
| **v1.2.2** | **P11.5-RealServerMigration** | 正式服真实迁移（v13.351/PF1 11.11 → v14.360）媒体与视觉丢失彻底排查与修复：放行任意自定义目录合法媒体与缓存后缀/错后缀 PNG/安全 SVG、缺失媒体忠实保留路径（含先导后拷/先拷后导）、补全原型棋子/图块/导航/日志页、纯 JS SHA-256 兼容非 HTTPS、在线模式 A/B 与离线 `--copy-media` 按用途归整至 `pf1-reborn-media/{actors,tokens,scenes,items,journals,audio}/`（哈希去重防覆盖+旧路径兼容）、新系统选图器默认/空路径预设目录打开与弹窗双语进度 | 58 文件 / 2,273 项 | [验收](archive/p11.5-real-migration-acceptance.md) · [边界](archive/p11.5-real-migration-deferred-issues.md) · [CLI](p9-world-import-cli.md) | **需返工** |
| **v1.2.1** | **P11-GMPrep 返工** | 闭环 `v1.2.0` 审查指出的全部 `P11-H1`/`P11-H2`、`P11-M1`～`P11-M5`、`P11-L1`～`P11-L4`（新增 16 项回归，Gemini 4 Neon 复核零显著问题） | 55 文件 / 2,232 项 | [验收](archive/p11-gmprep-acceptance.md) · [边界](archive/p11-gmprep-deferred-issues.md) | 已验收封板 |
| **v1.2.0** | **P11-GMPrep** | 可关闭「GM 备团百宝箱」（`gmPrep` 域开关与跨世界同步）：零写入随机遭遇生成面板（遵守 P10 书目/Ban List、AoN 五档 CR/XP 与三档财富预览、延迟提交顺序与 P4 宝箱分赃、补偿/清场撤回）、一键双向楼梯/跨图传送门 Region 配对与撤销、交互式地图网格 `3×3`/`5×5` 标定对齐助手（键盘微调/同步平移/一键撤销及迁移预检接入） | 55 文件 / 2,216 项 | [验收](archive/p11-gmprep-acceptance.md) · [边界](archive/p11-gmprep-deferred-issues.md) | **需返工** |
| **v1.1.1** | **P10-ContentGovernance 返工** | 闭环 `v1.1.0` 审查指出的 `P10-M1`、`P10-M2`（方案 B 边界文档 + 真实 `requestItemUse` 回归）、`P10-L1`～`P10-L6` 及异构复核发现的战斗撤销返还精准核验（新增 14 项回归） | 51 文件 / 2,168 项 | [验收](archive/p10-governance-acceptance.md) · [边界](archive/p10-governance-deferred-issues.md) · [契约](archive/p7a-content-contract.md) | 已验收封板 |
| **v1.1.0** | **P10-ContentGovernance** | 按书独立可插拔内容模块架构（`registerContentPack` + 纯数据样板模块）、全目录 1,304 条及生物统一来源书/包标签、GM 书目启用开关与 Ban List（玩家灰显悬停提示 + 前后端双层硬拦截 + 历史保留）、跨世界一键同步与 MCP 可用性状态 | 51 文件 / 2,154 项 | [验收](archive/p10-governance-acceptance.md) · [边界](archive/p10-governance-deferred-issues.md) · [契约](archive/p7a-content-contract.md) | **需返工** |
| **v0.21.2** | **P9-WorldImport 复审补丁** | 闭环 `v0.21.1` 复审唯一余项 `P9-R1`（含本地动物伙伴联结自动推导上限防护）及 `P9-R-L1`/`P9-R-L2`（新增 8 项回归） | 49 文件 / 2,114 项 | [验收第 5 节](archive/p9-world-import-acceptance.md) · [CLI](p9-world-import-cli.md) · [边界](archive/p9-world-import-deferred-issues.md) | 已验收封板 |
| **v0.21.1** | **P9-WorldImport 返工** | 闭环 `v0.21.0` 审查指出的全部 `P9-H1`、`P9-M1`～`P9-M3`、`P9-L1`～`P9-L4` 及异构复核发现的独立棋子 BAB/零值占位块边界（新增 24 项回归并隔离真机复验） | 49 文件 / 2,106 项 | [验收第 4 节](archive/p9-world-import-acceptance.md) · [CLI](p9-world-import-cli.md) · [边界](archive/p9-world-import-deferred-issues.md) | **需返工** |
| **v0.21.0** | **P9-WorldImport** | 离线跨版本 PF1 世界包与冒险模组包转换导入器：覆盖 FVTT v9–v10 NeDB（含浏览器直导）、v11–v13 原始世界 LevelDB 与 Adventure 模组包；统一汇聚 v14 既有向导、判重与回滚保护，附脱敏合成测试夹具与隔离真机验收 | 49 文件 / 2,082 项 | [验收](archive/p9-world-import-acceptance.md) · [CLI](p9-world-import-cli.md) · [边界](archive/p9-world-import-deferred-issues.md) | **需返工** |
| **v0.20.1** | **P8-UI 返工** | 闭环 `v0.20.0` 审查指出的 `P8-M1`～`P8-M4`、`P8-L1`～`P8-L4` 及实测发现的原生侧栏坏计数隔离（新增 10 项回归并双端复验） | 46 文件 / 2,016 项 | [验收第 5 节](archive/p8-ui-acceptance.md) · [边界](archive/p8-ui-deferred-issues.md) | 已验收封板 |
| **v0.20.0** | **P8-UI** | 原创暗金奇幻游戏 UI 与 BG3 风格底部快捷战斗 HUD：角色铭牌、几何动作经济指示灯、分页快捷栏与悬停预览、回合控制、双主题切换（`fantasy`/`classic`）、统一角色/极简 NPC/聊天战报卡样式与双端双视口真机实测 | 46 文件 / 2,006 项 | [验收](archive/p8-ui-acceptance.md) · [边界](archive/p8-ui-deferred-issues.md) | 已返工至 v0.20.1 |
| **v0.19.1** | **CRB-3 返工** | 闭环 `v0.19.0` 审查指出的 `C3-H1`、`C3-M1`～`C3-M5`、`C3-L1`/`L3`/`L5`，并附 AoN 原典核实处理 `C3-M6`/`C3-L2`（新增 20 项回归并双端复验） | 46 文件 / 1,980 项 | [验收第 6 节](archive/crb3-acceptance.md) · [边界](archive/crb3-deferred-issues.md) | 已验收封板 |
| **v0.19.0** | **CRB-3** | 全 CRB 法术补齐与千条压测：新增 526 条补全 AoN CRB 全部 623 法术/1,455 绑定（合计 656 法术、七类 1,304 条），完成千条检索与 20 级满载高环卡回归压测，带入 `C2-R2-L1` | 46 文件 / 1,960 项 | [验收](archive/crb3-acceptance.md) · [边界](archive/crb3-deferred-issues.md) · [契约](archive/p7a-content-contract.md) | 已返工至 v0.19.1 |
| **v0.18.2** | **CRB-2 复审补丁** | 闭环 `v0.18.1` 复审余项 `C2-H3-R1`、`C2-H3-R2`、`C2-R-L1`、`C2-R-L2` 及迟到读取/空账本恢复防护（新增 7 项回归） | 45 文件 / 1,384 项 | [验收](archive/crb2-acceptance.md) · [边界](archive/crb2-deferred-issues.md) | 已验收封板 |
| **v0.18.1** | **CRB-2 返工** | 闭环 `v0.18.0` 合并审查指出的全部 `C2-H1`～`C2-H3`、`C1-M4-R1`、`C2-M1`～`C2-M4`、`C2-L1`～`C2-L4` 及冷加载/账本保护细节（新增 22 项回归并双端复验） | 45 文件 / 1,377 项 | [验收](archive/crb2-acceptance.md) · [边界](archive/crb2-deferred-issues.md) | 已返工至 v0.18.2 |
| **v0.18.0** | **CRB-2** | 装备与标志性魔法物品全量：320 件装备（82 武器弹药、21 护甲盾牌、124 冒险/炼金/工具、93 标志性魔法物品含 48 件自动穿戴加值），联动负重/穿戴限制/同类取高/商店/工坊升级与 MCP 检索 | 45 文件 / 1,355 项 | [验收](archive/crb2-acceptance.md) · [边界](archive/crb2-deferred-issues.md) · [契约](archive/p7a-content-contract.md) | 已返工至 v0.18.1 |
| **v0.17.1** | **CRB-1 返工** | 闭环 `v0.17.0` 审查指出的 `C1-H1`、`C1-M1`～`C1-M5` 与 `C1-L2`～`C1-L4`（新增 16 项回归测试并真机复验） | 44 文件 / 1,320 项 | [验收](archive/crb1-acceptance.md) · [边界](archive/crb1-deferred-issues.md) | 已验收封板（C1-M4-R1 已于 v0.18.1 闭环） |
| **v0.17.0** | **CRB-1** | 角色核心全量：全 7 核心种族、全 11 核心职业（220 条等级记录与完整资源池）、全 35 技能 + 57 分支、四类基础背景 40 条、AoN 官方 CRB 全部 176 项专长，并收口 `v0.16.2` 审查 2 项小建议 | 44 文件 / 1,304 项 | [验收](archive/crb1-acceptance.md) · [边界](archive/crb1-deferred-issues.md) · [契约](archive/p7a-content-contract.md) | 已返工至 v0.17.1 |
| **v0.16.2** | **P7-A 复审补丁** | 闭环 `v0.16.1` 复审指出的全部问题：`R-H1`（存量语言槽兼容）、`R-M1`～`R-M3`、`R-L1`～`R-L2` 及异构复核查出的 3 处联动细节（新增 25 项回归测试并真机复验） | 43 文件 / 1,281 项 | [验收报告](archive/p7a-acceptance.md) · [契约](archive/p7a-content-contract.md) · [MCP](../integrations/foundry-mcp-bridge/README.md) | 已验收封板 |
| **v0.16.1** | **P7-A 返工** | 闭环 `v0.16.0` 审查指出的全部工程缺陷：`H-1`～`H-4`、`M-1`～`M-7`、`L-1`～`L-3` 及运行时 PI 专名清理（新增 55 项回归测试并完成双端真机复验） | 43 文件 / 1,256 项 | [验收第 7 节](archive/p7a-acceptance.md) · [契约](archive/p7a-content-contract.md) · [MCP](../integrations/foundry-mcp-bridge/README.md) | 已返工至 v0.16.2 |
| **v0.16.0** | **P7-A** | 全内容 7 大类型统一 Schema（185 条结构化内容含 55 条新合集）、自动化校验编包脚本、全内容原生多语言 Babele 整合器（简中/繁中/日文分槽+增量+跨世界同步）；扩展 `api.v1` 并交付 `foundry-mcp-bridge` 的 `pf1-reborn` 独立适配 | 41 文件 / 1,201 项 | [验收](archive/p7a-acceptance.md) · [契约](archive/p7a-content-contract.md) · [MCP](../integrations/foundry-mcp-bridge/README.md) · [边界](archive/p7a-deferred-issues.md) | 已返工至 v0.16.1 |
| **v0.15.0** | **P6-Final** | 核心引擎总验收与封板：跑通三套脱敏真实跑团 Log 回放剧本（含超尺寸武器+变巨术专项），集中修复 11 项深层缺陷 | 38 文件 / 1,148 项 | [验收](archive/p6-final-acceptance.md) · [剧本](archive/p6-final-replay-scenarios.md) | 已验收封板 |
| **v0.14.0** | **P6-E** | 九档体型联动、20 级满载高环卡压测与 DOM 减半、开放受控 Provider API 与 MCP 只读摘要 API、角色卡降噪与自由拖放 | 38 文件 / 1,117 项 | [验收](archive/p6e-acceptance.md) · [API](archive/p6e-api.md) · [边界](archive/p6e-deferred-issues.md) | 已验收 |
| **v0.13.0** | **P6-D** | 极简单页 NPC 战斗卡、SBC 多攻击/DR/类法术补强、一页原创快搓工作台、全自动/聊天卡双模一键切换、全力攻击汇总卡、豁免失败自动挂状态 | 35 文件 / 1,068 项 | [验收](archive/p6d-acceptance.md) · [边界](archive/p6d-deferred-issues.md) | 已验收 |
| **v0.12.0** | **P6-C** | 多武器/多套攻击方案、混合伤害与 DR 绕过、主动战斗开关（猛力/瞄准/寓守/防御）、四类超魔框架、擒抱/隐形/延迟与预备 | 31 文件 / 1,010 项 | [验收](archive/p6c-acceptance.md) · [边界](archive/p6c-deferred-issues.md) | 已验收 |
| **v0.11.0** | **P6-B** | v14 原生多层建筑不串层、墙体/门阻挡与掩护提示、困难地形、10 尺触及、Region 楼梯/传送门转场与故障恢复、魔药/卷轴/魔杖实战与撤回 | 28 文件 / 975 项 | [验收](archive/p6b-acceptance.md) · [边界](archive/p6b-deferred-issues.md) | 已验收 |
| **v0.10.0** | **P6-A** | GM 世界时间推进面板（分项更新开关、战外 Buff 按秒到期）、跨世界配置一键同步（共享预设+JSON、含 Mod 与回滚）、高频操作精简 | 26 文件 / 941 项 | [验收](archive/p6a-acceptance.md) · [边界](archive/p6a-deferred-issues.md) | 已验收 |
| **v0.9.0** | **P5** | SBC 中英文 NPC 文本导入器、v14 原生独立窗口验证、全开关解耦验证、13.351 vs 14.360 对标与缺口报告 | 23 文件 / 920 项 | [验收](archive/p5-acceptance.md) · [对标](archive/p5-comparison.md) · [边界](archive/p5-deferred-issues.md) | 已验收 |
| **v0.8.0** | **P4** | 魔法造物定价/附魔升级差价/制作队列/三种消耗品、原生商店并发防超卖与分赃恢复、公开 `api.v1` 与动画/镜头桥接契约 | 22 文件 / 911 项 | [验收](archive/p4-acceptance.md) · [生态](archive/p4-integrations.md) · [边界](archive/p4-deferred-issues.md) | 已验收 |
| **v0.7.0** | **P2 + 房规** | 正式卡手动覆写与无代码白名单 Rule Elements；v13 单文件 `.zip` 分项导出助手 Mod + v14 内置可视化导入按钮/差异签收/私聊口令隔离 | 19 文件 / 862 项 | [验收](archive/p2-acceptance.md) · [边界](archive/p2-deferred-issues.md) | 已验收 |
| **v0.6.0** | **P3** | 正式角色模型（11 职业/7 种族/35 技能）、建卡与可撤销升级、变体/前置与 GM 特批、动物伙伴/召唤、负重货币、休息防重与权限检索 | 15 文件 / 821 项 | [验收](archive/p3-acceptance.md) · [边界](archive/p3-deferred-issues.md) | 已验收 |
| **v0.5.0** | **P1c / M2** | 核心七职业 Top 30（128 项去重法术按 L1–L4 落地）、准备/自发法术位、原生 Region 光环、7 个只读生命周期 Hook、中文 Babele 转换与单角色导入 | 12 文件 / 771 项 | [验收](archive/m2-acceptance.md) · [榜单](archive/m2-spell-candidates.md) · [边界](archive/m2-deferred-issues.md) | 已验收 |
| **v0.4.0** | **P1b / M1** | 战斗 MVP：动作经济、借机/直觉/冲锋/夹击/掩护隐蔽、完整攻击、治疗与状态到期、双端四人队 3 轮无模块遭遇实测 | 7 文件 / 60 项 | [验收](archive/m1-acceptance.md) · [边界](archive/deferred-issues.md) | 已验收 |

---

## 最新交付记录（审核会话优先看这里）

### [已验收封板] v1.5.15 · P18.5C-SearchPickersAndItemSheets 特批极窄定向收口补丁
- **交付版本**：`v1.5.15`（内部开发版，基于 `1016831`；请用 `git diff 1016831..HEAD` 核验；业务源码严格限定特批与放行文件清单，含监督会话批准放行的 `src/sheet/combat-attacks.ts` `preview()`）
- **特批闭环范围（6 Medium + 5 Low 全清）**：
  - `P18.5C-R3-M1`（Medium）：`src/character/wizard.ts` 在 `preview()`/`current()`/`save()` 妥善捕获无稳定不动点解的 `LabError("Manual")`，展示 `woundHint()` 不崩溃、不误关窗，且 `submitStep()` 区分 `review` 不重复弹窗；
  - `P18.5C-R3-M2`（Medium）：`src/sheet/attack-ammo.ts` 在未派发写账（`!entered`）重试耗尽时清理 `seen.delete(e.id)`，允许后续 `ready`/`updateCombat` 补偿扫描（已派发仍保留去重）；
  - `P18.5C-R3-M3`（Medium）：`src/spells/profile.ts` 分离攻击数值净增与原始临时魔化 DR 穿透资格，净增为 `0` 仍保留 `magic = 1`；
  - `P18.5C-R3-M4`（Medium）：`src/character/rules.ts`、`src/spells/profile.ts`、`src/sheet/combat-attacks.ts`（已获监督会话放行）合并永久武器增强与静态 `attack:enhancement` 取高、区分通用无武器 `genericAttack` 目标、确保持武器预览与结算攻击/伤害各按真实底数单次抵扣（64 组组合交叉验证通过）；
  - `P18.5C-R3-M5`（Medium）：`src/character/rules.ts` 仅对未被固定值覆盖生效的目标登记正向 `typed` `adjust` 至 `bonusFloors`；
  - `P18.5C-R3-M6`（Medium）：`src/spells/{effects,profile,cast}.ts`、`src/content/crb2/gear.ts`、`src/summaries.ts` 将 `guidance` 纳入 `net()`/`aboveWorn()` 目标净值，并补齐 `"skill:perception"` 与非战技 `"attack"` 目标；
  - `P18.5C-R3-L1`～`L5`（Low）：`actor.ts` 负向受伤跨零处理、`wizard.ts` 技能预览对齐投影后基准、`inventory-transfer.ts` 非 build 缺力量零重放行、`tests/p185c-growth.test.mjs` 实测 `review` 不写 `routineClaims` 与 `preview()`/`woundHint()`、`editor.ts` 独立世界 `gear` `preCreateItem` 对称 `protectedPath`；系统与导出助手对齐 `1.5.15`（保留 `1.5.14` 及历史兼容，`integrations/` 零改动），新增 `docs/releases/RELEASE_NOTES_v1.5.15.md`。
- **验证结果**：
  - 独立门禁校验（自动调度官复跑）：`npm run validate:content`（1,304 CRB + `pf1-reborn-apg` 224 文档/208 译名）、`npm run validate:creatures`（6 示例 + 173 核心生物 / 359 用途 / 25 变体 / OGL §15）、`VITEST_MAX_WORKERS=4 npm test` 134 个测试文件、**4,218 项全部通过**（较 `v1.5.14` 新增 21 项）；`src/` 严格在特批与放行清单内，`integrations/` 零改动，公开文件零私有路径/本机绝对路径/本地端口，`git ls-files resource` 为 0；
  - 开发侧完整构建：单路 `VITEST_MAX_WORKERS=4 npm run package`、三模块顺序重建及 5 份 ZIP `unzip -tq` 全绿；Gemini 4 Neon 二次只读复核无阻断；纯逻辑与单测验证，未开服或浏览器。
- **审核结论**：**通过（已验收封板）**（`0 Critical / 0 High / 0 Medium / 5 Low`；对比基线 `1016831..ce31a56`，共 31 文件 +379/-57；**`P18.5C-SearchPickersAndItemSheets`（内部开发版本 `v1.5.15`）及整个 `P18.5-UIReborn` 阶段正式验收封板**）
  - **双盲子代理签收状态**：
    - 子代理 A（`gpt-6.3-astra` / `xhigh` / `long_context`）：首次调用即**完整交付独立报告**（确认严格白名单、版本一致、`R3-M2`/`M5`/`M6`/`L3`/`L4`/`L5` 完全通过及 64 组增强断言有效；另提 2 项底层既有边界［① `baseMax()` 自早期不含自定义体质 `details.changes`，仅在「负体质 Changes + 受伤 HP Changes + 满血升级」人工组合下触发；② `profile.ts` 原生 `Bonus` 模型自早期即按 `type === "enhancement"` 判定魔法 DR，`v1.5.15` 的 `weaponMagic` 完整恢复了 `v1.5.13` 既有行为，非本轮回归］及 3 项轻微边界，经主管核对源码仲裁均定级为非阻断 Low 备忘）；
    - 子代理 B（`gemini-4-neon` / `xhigh` / `long_context`）：首次调用即**完整交付独立报告**（意见：**通过**，`0 Critical / 0 High / 0 Medium / 0 Low`，确认特批 6 Medium + 5 Low 与新增 21 项测试全部闭环无回归）。
  - **审查主管单路全量门禁与边界复核**：`npm run validate:content`（1,304 CRB + 224 APG / 208 译名）、`npm run validate:extensions`、`npm run validate:creatures`（6 示例 + 173 核心生物 / 359 用途 / 25 变体 / OGL §15）、`npx tsc --noEmit`、`VITEST_MAX_WORKERS=4 npm test`（134 文件 / **4,218 项**全绿）、5 产物构建与 5 份 ZIP `unzip -tq` 全绿；`src/` 严格仅改动特批 13 个文件，`integrations/` 零改动，清单对齐 `1.5.15`（保留 `1.5.14` 兼容，APG `1.0.0` + `minimum: "1.5.2"`，样板 `1.0.0`，核心生物 `1.1.0` + `minimum: "1.4.30"`），零隐私痕迹，`git ls-files resource` 为 0。
  - **非阻断 Low 备忘（5 项，均不阻断封板）**：
    1. **`P18.5C-R4-L1`** — `src/character/actor.ts:33-44, 87`：`baseMax()` 既有实现未纳入自定义体质 `details.changes`（仅影响同时携带负体质 Changes 与 `when: "wounded"` HP Changes 的人工特例）。
    2. **`P18.5C-R4-L2`** — `src/spells/profile.ts:141-147`、`src/content/crb2/gear.ts:201-204`：既有 `Bonus` 模型未将武器魔化与普通 `kind: "bonus"` `attack:enhancement` 拆分为独立标志，后续如需精细区分可增加显式武器魔化标记。
    3. **`P18.5C-R4-L3`** — `src/character/actor.ts:93-101`：负缺血超上限态（`missing < 0`）遇跨零公式保守转 GM 手裁。
    4. **`P18.5C-R4-L4`** — `src/character/wizard.ts:517-527`：战斗中升级预览技能 `statuses()` 仍读取原参战者状态。
    5. **`P18.5C-R4-L5`** — `src/sheet/combat-attacks.ts:41-46`：无攻击方案天生武器战技预览未同步考虑 `magic.natural`（不影响实战结算）。

---

### [需返工] v1.5.14 · P18.5C-SearchPickersAndItemSheets 第二轮双盲复审收口补丁
- **交付版本**：`v1.5.14`（内部开发版，基于 `9b1339a`；请用 `git diff 9b1339a..HEAD` 核验）
- **本轮返工范围（闭环 `v1.5.13` 双盲复审全部 5 Medium + 4 Low 及复核追加 3 关联净值问题）**：
  - `P18.5C-R2-M1`（Medium）：`src/sheet/attack-ammo.ts`、`src/lab/{private-events,cards,battle-state,foundry,volley,ammunition}.ts` 私密事件/卡片就绪后触发幂等弹药对账（不依赖后续战斗更新），发卡回执固定所选弹药 `itemId` 杜绝切偏好错扣，旧卡缺堆标识不猜测补扣；
  - `P18.5C-R2-M2`（Medium）：`src/character/{actor,wizard}.ts` 以升级后无条件上限与保留缺血量重判 `wounded`，无稳定解时升级前明确提示 GM 手裁不消耗回执不写血，有解时保留缺口并回读校验 `hp.max`；
  - `P18.5C-R2-M3`（Medium）：`src/quarter/load.ts`、`src/sheet/inventory-transfer.ts` 按交易后完整物品集合投影力量规则与负重（含本次携带/新增/获赠无槽位物品自身的正负力量 Changes）；
  - `P18.5C-R2-M4`（Medium）：`src/content/character.ts` `classPools()` 与 `specialties()` 统一补齐 `!sealedLocaleItem()` 过滤；
  - `P18.5C-R2-M5`（Medium）：`src/character/rules.ts`、`src/content/crb2/gear.ts`、`src/spells/{effects,engine,profile,cast}.ts`、`src/defense/{resolution,state}.ts` 汇总有效正向已含同类加值供 `aboveWorn()` 按防御/豁免/攻击/技能去重取高（并收敛复核指出的负向伤势、技能与攻击/防御目标净值），保留减值独立累加；
  - `P18.5C-R2-L1`～`L4`（Low）：`src/character/editor.ts` 非 `gear` `preCreateItem` 补 `protectedPath` 并改用 `sealedLocaleItem(item)`；`src/lab/actions.ts` `Haste` 多目标弹窗前按 `rows.length` 预检余弹；`src/economy/ledger.ts` 非栈顶弹药核退补显式弹药交易元数据标记；系统与导出助手对齐 `1.5.14`（保留 `1.5.13` 及历史兼容，`integrations/` 零改动），新增 `docs/releases/RELEASE_NOTES_v1.5.14.md`。
- **验证结果**：
  - 独立门禁校验（自动调度官复跑）：`npm run validate:content`（1,304 CRB + `pf1-reborn-apg` 224 文档/208 译名）、`npm run validate:creatures`（6 示例 + 173 核心生物 / 359 用途 / 25 变体 / OGL §15）、`VITEST_MAX_WORKERS=4 npm test` 134 个测试文件、**4,197 项全部通过**（较 `v1.5.13` 新增 33 项）；`integrations/` 零改动，公开文件零私有路径/本机绝对路径/本地端口，`git ls-files resource` 为 0；
  - 开发侧完整构建：单路 `VITEST_MAX_WORKERS=4 npm run package`、三模块顺序重建及 5 份 ZIP `unzip -tq` 全绿；Gemini 4 Neon 独立只读二次复核无阻断；纯逻辑与自动化测试验证，未开服或浏览器。
- **审核结论**：**需返工**（`0 Critical / 0 High / 6 Medium / 5 Low`；对比基线 `9b1339a..ad9ae62`，共 46 文件 +590/-127；原 `R2-M4`、`R2-L1`～`L4` 全部闭环，`R2-M1`/`M2`/`M5` 存在 6 处须收口的边界缺陷与净值新回归）
  - **双盲子代理签收状态**：
    - 子代理 A（`gpt-6.3-astra` / `xhigh` / `long_context`）：首次调用即**完整交付独立报告**（意见：**需返工**，`0 Critical / 0 High / 6 Medium / 3 Low`）；
    - 子代理 B（`gemini-4-neon` / `xhigh` / `long_context`）：首次调用即**完整交付独立报告**（意见：**需返工**，`0 Critical / 0 High / 1 Medium / 3 Low`）。
    - 两份报告在 `guidance`（`+1 competence`）遗漏于净值去重以及 `tests/p185c-growth.test.mjs` 回执断言盲区上高度交叉印证；其余独立发现经主管逐行源码核实均成立（其中负向受伤公式跨零保守交 GM 手裁因不致脏写仲裁调降为 Low `P18.5C-R3-L1`）。
  - **审查主管单路全量门禁与边界复核**：`npm run validate:content`（1,304 CRB + 224 APG / 208 译名）、`npm run validate:extensions`、`npm run validate:creatures`（6 示例 + 173 核心生物 / 359 用途 / 25 变体 / OGL §15）、`npx tsc --noEmit`、`VITEST_MAX_WORKERS=4 npm test`（134 文件 / **4,197 项**全绿）、5 产物构建与 5 份 ZIP `unzip -tq` 全绿；清单对齐 `1.5.14`（保留 `1.5.13` 兼容，`integrations/` 零改动，APG `1.0.0` + `minimum: "1.5.2"`，样板 `1.0.0`，核心生物 `1.1.0` + `minimum: "1.4.30"`），零隐私痕迹，`git ls-files resource` 为 0。
  - **Medium（6 项，均须修复以达 `0/0/0` 封板门槛）**：
    1. **`P18.5C-R3-M1`** — `src/character/wizard.ts:205,226,492,505-525,607`：交互升级向导在无稳定不动点解时直接崩溃关闭，`woundHint()` 不可达。`update()` 在 `try/catch` 外同步调用 `preview()`，其 `current()` 仅捕获 `RangeError` 不捕获 `LabError("Manual")`，导致浏览器打开向导瞬间被 `openGrowth` 强制关闭且提交路径重弹重复提示。须在 `current()` 捕获 `LabError("Manual")` 返回 `null` 使预览抵达 `woundHint()`，并在 `submitStep()` 区分 `review` 避免交互提交重复弹窗。
    2. **`P18.5C-R3-M2`** — `src/sheet/attack-ammo.ts:86-114`：弹药对账重试耗尽后 `seen` 未清除导致事件永久跳过。`scan()` 在进入异步重试前即执行 `seen.set(e.id, e.phase)`，若因写锁占用或末尾 `applying` 超过 2.1s 失败（且 `!entered` 尚未派发写账），后续 `ready` 或 `updateCombat` 仍因 `seen` 命中而永久跳过该事件。须在未派发失败（`!entered`）时清除 `seen.delete(e.id)` 允许后续扫描恢复（已派发 `entered === true` 保留去重防双扣）。
    3. **`P18.5C-R3-M3`** — `src/spells/profile.ts:118-120,140-146`（新回归）：临时魔化武器增强被静态 `bonusFloors` 抵扣至 `0` 时错误丢失魔法 DR 穿透资格（`magic = stacked(enhancement, "attack", context) > 0 ? 1 : 0` 变为 `0`）。须将「攻击数值净增」与「具备魔法武器增强效果」分离判定，穿透资格使用满足过滤条件的原始有效增强效果。
    4. **`P18.5C-R3-M4`** — `src/character/rules.ts:225-236,274-280`、`src/spells/profile.ts:118-135`：永久武器增强 `bag.enhancement` 与静态 `attack` `enhancement` Changes 仍重复叠加（`+2 + +2 = +4`），且临时增强同时被 `bonusFloors` 与 `existing` 双重抵扣。须在 `rules.ts` 中将 `attack` `enhancement` 与 `bag.enhancement` 取高并在 `bonusFloors` 记录合并后上限，使临时增强仅按总上限补差额。
    5. **`P18.5C-R3-M5`** — `src/character/rules.ts:224-236,279-280,299`（新回归）：`bonusFloors` 在 `ruleValue()` 处理 `set` / `overrides` / `ruling` 固定值前无条件登记全部正向 `typed` `adjust`，导致被固定值覆盖、实际未生效的 `adjust` 仍吞掉临时 Buff（如强韧 `set 5` + `adjust resistance +4` 吞掉临时 `Resistance +1`）。须仅向 `bonusFloors` 登记实际计入基础总值的正向 `typed` 修正。
    6. **`P18.5C-R3-M6`** — `src/spells/effects.ts:99`、`src/content/crb2/gear.ts:189-193`、`src/spells/profile.ts:117`、`src/spells/cast.ts:779`、`src/summaries.ts:137-139`：`guidance`（`+1 competence`）未纳入 `net()` 与 `aboveWorn()` 目标净值，仍与静态 `competence` Changes 叠加；同时 `cast.ts:779` 手动通用 `"perception"` 检定与 `summaries.ts:139` 摘要未传 `"skill:perception"` 目标，且 `profile.ts:117` 非战技未设 `context.target = "attack"`。须统一纳入并补回归。
  - **Low（5 项，建议顺手清理）**：
    1. **`P18.5C-R3-L1`** — `src/character/actor.ts:82-94`：负向受伤生命公式跨零变正且 `missing === 0` 时存在唯一稳定解（`wounded = false`），可评估两分支或校准文案为「受伤状态切换交 GM 手裁」。
    2. **`P18.5C-R3-L2`** — `src/character/wizard.ts:507-516`：升级技能预览 `modifiers(actor, true)` 复用旧 Actor 基准（含 `@level` 静态士气叠加 *Heroism* 时预览与落库差 1）。
    3. **`P18.5C-R3-L3`** — `src/sheet/inventory-transfer.ts:89-100`：非 `build` 且缺 `npcScores.str` 角色在 `strict` 模式下对零重量且无力量 Changes 的普通物品交易被阻断，恢复零重量无变更放行。
    4. **`P18.5C-R3-L4`** — `tests/p185c-growth.test.mjs:133-159`：补齐 GM `review(m, true)` 实际执行并直接断言 `routineClaims` 未写入，以及覆盖 `preview()` / `woundHint()` 交互预览回归。
    5. **`P18.5C-R3-L5`** — `src/character/editor.ts:104`：`preCreateItem` 对全部 `!designated()` 条目（含无 `parent` 的独立世界 `gear`）统一执行 `protectedPath` 拦截，与 `preUpdateItem:162` 对称。

---

### [需返工] v1.5.13 · P18.5C-SearchPickersAndItemSheets 第一轮双盲审查收口补丁
- **交付版本**：`v1.5.13`（内部开发版，基于 `fdb021d`；请用 `git diff fdb021d..HEAD` 核验）
- **本轮返工范围（闭环 `v1.5.12` 双盲审查全部 6 High + 5 Medium + 4 项可执行 Low 及复核追加 4 关联边界，`L3` 留作备忘）**：
  - `P18.5C-H1`（High）：`src/character/actor.ts` 将 `attackAmmo`、`bookOrigin` 与 `/^bookRuling-/` 纳入 `protectedPath()`，拦截 `OWNER` 玩家直调 `setFlag` 绕过审批；
  - `P18.5C-H2`（High）：`src/character/house.ts`、`src/item/buff.ts`、`src/governance/policy.ts` 接入 `decision()`，禁用书目/模块或 Ban List 后已持有受限条目 Changes 与 Buff 不再在派生中生效；
  - `P18.5C-H3`（High）：新增 `src/content/sealed.ts` 并统一接入 `house.ts`/`buff.ts`/`crb2/gear.ts`/`actor-locale.ts`，完整屏蔽 `_source` 未鉴定与 `seal` 密封件，杜绝派生剧透；
  - `P18.5C-H4`（High）：`src/sheet/attack-ammo.ts`、`src/economy/ledger.ts` 将 `entered = true` 移至 `reconcile()` 后恢复 20 次瞬态重试，多切片 `undone` 改为逆序撤回，跨无关流水走核退补偿并保护同堆后续冲突；
  - `P18.5C-H5`（High）：`src/character/wizard.ts`、`src/item/changes.ts` 使用 `projectSystem(actor, { build: next })` 统一升级预览与保存落库的等级公式与 HP 上限计算；
  - `P18.5C-H6`（High）：`src/quarter/load.ts` `previewLoad()` 传入完整 `rules: activeRules(actor)` 对齐正式派生最大负重；
  - `P18.5C-M1`～`M5`（Medium）：`traitRules` 标记 `typed: true` 归并 `stackChanges()` 且 `derive()` 对 `worn.*` 与同类 `typed` Changes 去重取高；技能 `set` 覆写传入完整 `baseTotal` 替换而非相加；变形融装改用 `gearSlot(s) ?? s.kind` 识别武器；`inventory-transfer.ts`/`inventory-create-data.ts` 跨观察者独立构造 `readerCheck`；新增 `src/lab/ammunition.ts` 将 `weaponStock()` 弹药前置拦截下沉至 `useScheme()` 与结算全入口；
  - `P18.5C-L1`/`L2`/`L4`/`L5`（Low）：停用态 Buff 保存与启用前置校验 `buffEnd()`；`upgrade` 审批补 `commitInTurn("routine", ...)` 防重放并纳入 `stamp`/`encounterEpoch`；选择器初始化调用 `highlight(pos, true)` 滚动入可视区；对齐残留 CSS Token 与验收文案；系统与导出助手对齐 `1.5.13`（保留 `1.5.12` 及历史兼容，`integrations/` 零改动），新增 `docs/releases/RELEASE_NOTES_v1.5.13.md`。
- **验证结果**：
  - 独立门禁校验（自动调度官复跑）：`npm run validate:content`（1,304 CRB + `pf1-reborn-apg` 224 文档/208 译名）、`npm run validate:creatures`（6 示例 + 173 核心生物 / 359 用途 / 25 变体 / OGL §15）、`VITEST_MAX_WORKERS=4 npm test` 134 个测试文件、**4,164 项全部通过**（较 `v1.5.12` 新增 38 项）；`integrations/` 零改动，公开文件零私有路径/本机绝对路径/本地端口，`git ls-files resource` 为 0；
  - 开发侧完整构建与实机：单路 `VITEST_MAX_WORKERS=4 npm run package`、三模块顺序重建及 5 份 ZIP `unzip -tq` 全绿；Gemini 4 Neon 二次只读复核无阻断；14.360 隔离 GM/PC 双端验证已选项定位、OWNER 标记拒写、禁令 AC 13→10→13、满血/受伤升级 15/15→23/23 与 12/15→20/23，零页面/控制台/HTTP 错误，已关浏览器停服清场。
- **审核结论**：**需返工**（`0 Critical / 0 High / 5 Medium / 4 Low`；对比基线 `fdb021d..734ec30`，共 58 文件 +807/-263；原 15 项中 9 项完全闭环、6 项主路径闭合但剩余 5 处经源码核实的边缘/二级路径 Medium 需收口）
  - **双盲子代理签收状态**：
    - 子代理 A（`gpt-6.3-astra` / `xhigh` / `long_context`）：首次调用即**完整交付独立报告**（意见：**需返工**，`0 Critical / 3 High / 3 Medium / 1 Low`；经主管逐行源码与数学核实，原 6 项 High 主路径均已闭合，其指出的重连弹药对账、受伤条件等级公式、交易物自身力量负重、密封技能/职业模板、静态+临时同类叠加及弹药堆绑定均为真实有效的二级/边缘路径缺陷，合并仲裁定级为 5 项 Medium + 1 项 Low）；
    - 子代理 B（`gemini-4-neon` / `xhigh` / `long_context`）：首次调用即**完整交付独立报告**（意见：**通过**，`0 Critical / 0 High / 0 Medium / 3 Low`，另提出 `preCreateItem` 非 `gear` `flags`、`preUpdateItem` 浅拷贝丢 `_source` 与 `Haste` 多目标分配弹窗前余弹提示 3 项非阻断边缘加固 Low）。
  - **审查主管单路全量门禁与边界复核**：`npm run validate:content`（1,304 CRB + 224 APG / 208 译名）、`npm run validate:extensions`、`npm run validate:creatures`（6 示例 + 173 核心生物 / 359 用途 / 25 变体 / OGL §15）、`npx tsc --noEmit`、`VITEST_MAX_WORKERS=4 npm test`（134 文件 / **4,164 项**全绿）、5 产物构建与 5 份 ZIP `unzip -tq` 全绿；系统与导出助手对齐 `1.5.13`（保留 `1.5.12` 兼容，`integrations/` 零改动，APG `1.0.0` + `minimum: "1.5.2"`，样板 `1.0.0`，核心生物 `1.1.0` + `minimum: "1.4.30"`），零隐私痕迹，`git ls-files resource` 为 0。
  - **Medium（5 项，须修复以达 `0/0/0` 封板门槛）**：
    1. **`P18.5C-R2-M1`** — `src/sheet/attack-ammo.ts:68-85`、`src/lab/private-events.ts:130`、`src/lab/cards.ts:319`：战斗弹药对账两处边缘缺口：① `initAttackAmmo()` 仅监听 `updateCombat`，`!readyForPrivate(c)` 时静默返回且未订阅 `private-events` `ready` 恢复事件，重连且无后续战斗更新时可能静默漏扣/漏退（首次观察亦跳过非末尾 `done`）；② `cards.ts:319` 发卡前 `requireAmmo()` 校验后未在 `event.card` 固定所选弹药物品 ID，异步 `reconcile()` 延迟 100ms 后重查 `weaponStock()`，期间若切换偏好/首选堆可能错扣另一堆弹药。须在私密事件/卡片记录就绪后触发幂等弹药对账，并在发卡回执中固定校验通过的弹药 `itemId` 供异步阶段核对同一库存堆。
    2. **`P18.5C-R2-M2`** — `src/character/actor.ts:76-79`、`src/character/house.ts:109-117`、`src/character/wizard.ts:698-710`：受伤条件 + 等级公式 HP Changes 升级失步。`inventory()` 升级投影直接用旧 `hp.value < hp.max` 固定 `projectedWound = true`，跳过 `house.ts:109` 以无条件上限重判的逻辑；若存在 `when: "wounded"`、`target: "hp"`、`formula: "@level"` 修正（如旧 `10/12` 升至无条件上限 `18` / 受伤上限 `20`），`saveLevel()` 算出 `after = 10 + 20 - 12 = 18`，落库后文档按 `18 >= 18` 取消受伤规则导致最终变为 `18/18`（2 点缺血消失且与预览上限 `20` 不符）。须以升级后无条件上限及保留缺血量重新评估 `wounded` 条件，并在 `saveLevel()` 回读校验最终 `hp.max` 与预期一致。
    3. **`P18.5C-R2-M3`** — `src/quarter/load.ts:62-69`、`src/sheet/inventory-transfer.ts:179-228`、`src/character/house.ts:85-93`：背包负重门禁未投影本次携带/新增/获赠无槽位物品自身的力量 Changes（`previewLoad()` 仍读取交易前 `activeRules(actor)`），导致携带/获赠带负向力量 Changes 的重物通过预检后立即超载、或带正向力量 Changes 的重物被误拒。须按交易后完整物品集合投影力量规则与负重（避免重复计重）并补回归。
    4. **`P18.5C-R2-M4`** — `src/content/character.ts:97-115,136-163`：`classPools()`（第 100 行）与 `specialties()`（第 137 行）遗漏 `!sealedLocaleItem()` 过滤（同文件 `traits()` 与 `itemFeats()` 已修复），带 `_source` 未鉴定或 `seal` 的 `class`/`skill` 条目仍可贡献技能阶数、动态分支与职业资源池。须两处统一补 `!sealedLocaleItem()` 并补回归。
    5. **`P18.5C-R2-M5`** — `src/character/rules.ts:222-234`、`src/content/crb2/gear.ts:176-184`、`src/spells/effects.ts:95-104`：静态 `typed` Changes 与临时 Buff 同类加值仍重复叠加。`derive()` 已扣除 `worn.*`，但临时效果结算 `passiveBonuses()` → `aboveWorn()` 仍只读原始 `worn.*`，未扣除已计入静态总值的正向 `typed` Changes（如静态 `+3 resistance` 强韧再叠 `Resistance` `+1` 变为 `+4`）。须汇总有效正向已含同类加值（`Math.max(worn, staticTypedChange)`）供 `aboveWorn()` 去重取高并保留负向减值独立累加。
  - **Low（4 项，建议一并清理）**：
    1. **`P18.5C-R2-L1`** — `src/character/editor.ts:102-119`：`preCreateItem` 非 `gear` `!designated()` 路径补 `Object.keys(foundry.utils.flattenObject(_data)).some(protectedPath)`，防空白条目携带 `flags.pf1-reborn.bookOrigin`。
    2. **`P18.5C-R2-L2`** — `src/character/editor.ts:105,141-157`：`preCreateItem`/`preUpdateItem` 改用 `sealedLocaleItem(item)` 避免 `{...item.system}` 浅拷贝丢失不可枚举 `_source`。
    3. **`P18.5C-R2-L3`** — `src/lab/actions.ts:69-86`：GM 多目标全力攻击且受 `Haste` 加成时，在 `await input(...)` 分配弹窗前用 `rows.length` 提前执行一次 `requireAmmo()`。
    4. **`P18.5C-R2-L4`** — `src/economy/ledger.ts:1023-1040`：为非栈顶弹药核退补充显式弹药交易元数据标记（不长期仅依赖 `purpose === "depth"` 单步 `item` 隐含约定）。

---

### [需返工] v1.5.12 · P18.5C-SearchPickersAndItemSheets（统一搜索优先选择器 + 22 组创建/添加二级弹窗流 + 10 大品类 Item Sheet 详细编辑界面）
- **交付版本**：`v1.5.12`（内部开发版，基于 `78ba417`；请用 `git diff 78ba417..HEAD` 核验）
- **本轮核心范围**：
  - **统一搜索优先选择器（`src/picker/*`、`src/character/{fcb,growth-pickers,wizard,growth,growth-spells,profile-panel}.ts`、`public/picker.css`/`growth-picker.css`）**：以消费四层解耦 Token 的双语搜索优先选择器（全半角归一、分类胶囊、规范排序、前置徽章与详情预览、键盘导航）全面替换建卡/升级向导（种族/职业/专长/选项/变体/FCB、表格化实时总值技能表与 `+ 添加子技能`、自然序法术学习）及语言/感官/熟练/职业路径长下拉；
  - **模块 9 共 22 组创建/添加/快捷动作二级弹窗流（`src/sheet/{inventory-create*,inventory-transfer,spell-picker,spell-record,feature-*,attack-*,buff-duration,skill-rows}.ts`）**：落地背包三合一 `+ 添加物品` 弹窗（搜库直加 / 选标准基底改名精工材质增强 / 空白自定义）+ 行内拆堆/赠予/容器/换币；法术书各环 `+ 添加法术`、准备超魔与一键施放/配置；特性 6 分栏 `+ 添加` 与使用次数编辑；战斗 `+ 添加攻击动作`（由装备生成/天生预设/自定义）与攻击确认弹窗（猛力/致命瞄准/防御/夹击/冲锋/弹药扣减与撤回、试投与正式结算分离）；技能子项/自定义技能添加与预制 Buff 模板添加；目录/扎营/时间双布局一步直达；
  - **模块 10 共 10 大品类多页签 Item Sheet（`src/item/*`、`public/templates/{item,spell}.hbs`、`public/item-details.css`）**：全面升级武器、防具盾牌、奇物衣物、消耗品、容器、战利品杂物、法术、专长/职业特性/特征/种族特性（含 `subType` 6 分栏）、增益共 10 大品类多页签经典 PF1 编辑界面，提供声明式 Changes 数值修正与多 Actions 动作编辑器（零 `eval`/零任意 JS 执行、未鉴定防剧透、权限区分），并阻止私有账本更新广播给无权加载的玩家；
  - **版本、文档与防返工边界**：系统与导出助手对齐 `1.5.12`（保留 `1.5.11` 及历史兼容，`integrations/` 零改动），同步刷新 `README`/`.en.md`、`docs/FEATURE_INDEX.md`、`docs/MODDING.md`/`.en.md`、`docs/USER_GUIDE.md`/`.en.md`，产出 `docs/archive/p18.5c-pickers-itemsheets-{acceptance,deferred-issues}.md` 与 `docs/releases/RELEASE_NOTES_v1.5.12.md`，未启动 `P18B`。
- **验证结果**：
  - 独立门禁校验（自动调度官复跑）：`npm run validate:content`（1,304 CRB + `pf1-reborn-apg` 224 文档/208 译名）、`npm run validate:creatures`（6 示例 + 173 核心生物 / 359 用途 / 25 变体 / OGL §15）、`VITEST_MAX_WORKERS=4 npm test` 134 个测试文件、**4,126 项全部通过**（较 `v1.5.11` 新增 7 文件 / 55 项）；`integrations/` 零改动，公开文件零私有路径/本机绝对路径/本地端口，`git ls-files resource` 为 0；
  - 开发侧完整构建与实机：单路 `VITEST_MAX_WORKERS=4 npm run package`、三模块顺序重建及 5 份 ZIP `unzip -tq` 全绿；Gemini 4 Neon 开发侧只读复核 3 High + 1 Medium 已修正补测并复核；隔离 Foundry 14.360 GM/PC 在经典与现代布局下实跑建卡、背包、武器生成与攻击预览、物品审批、增益到期、动作切换删除，零页面/控制台错误或 404，已关浏览器停服清场。
- **审核结论**：**需返工**（`0 Critical / 6 High / 5 Medium / 5 Low`；对比基线 `78ba417..90b0940`，共 113 文件 +7,126/-516）
  - **双盲子代理签收状态**：
    - 子代理 A（`gpt-6.3-astra` / `xhigh` / `long_context`）：首次调用即**完整交付独立报告**（意见：**需返工**，`0 Critical / 3 High / 4 Medium / 2 Low`）；
    - 子代理 B（`gemini-4-neon` / `xhigh` / `long_context`）：首次调用即**完整交付独立报告**（意见：**需返工**，`0 Critical / 4 High / 4 Medium / 2 Low`）。
    - 两份报告在战斗弹药账本冲突、同类加值与 `details.changes` 叠加、变形融装未识别武器分类三处高度交叉印证；其余独立发现经主管逐项源码核实均成立（其中个人装袋非账本撤回因 `deferred-issues.md` 已明文界定，仲裁调降为 Low `P18.5C-L3`）。
  - **审查主管单路全量门禁与边界复核**：`npm run validate:content`（1,304 CRB + 224 APG / 208 译名）、`npm run validate:extensions`、`npm run validate:creatures`（6 示例 + 173 核心生物 / 359 用途 / 25 变体 / OGL §15）、`npx tsc --noEmit`、`VITEST_MAX_WORKERS=4 npm test`（134 文件 / **4,126 项**全绿）、5 产物构建与 5 份 ZIP `unzip -tq` 全绿；系统与导出助手对齐 `1.5.12`（保留 `1.5.11` 兼容，`integrations/` 零改动，APG `1.0.0` + `minimum: "1.5.2"`，样板 `1.0.0`，核心生物 `1.1.0` + `minimum: "1.4.30"`）；新增 7 份 CSS 零硬编码色值，`src/picker/`/`src/item/`/`src/sheet/` 零 `eval`/`new Function` 且零 `innerHTML`；零隐私痕迹，`git ls-files resource` 为 0。
  - **High（6 项，均须修复）**：
    1. **`P18.5C-H1`** — `src/character/actor.ts:123-125`、`src/sheet/spell-record.ts:27`、`src/sheet/spell-preparation.ts:231-236`：`protectedPath()` 保护名单遗漏 `bookRuling-*`、`attackAmmo` 与 `bookOrigin`，拥有 `OWNER` 权限的玩家可直接在客户端通过 `actor.setFlag("pf1-reborn", "bookRuling-wizard", ...)` 绕过 GM 审批直改法术书手裁标记与备注。须将 `attackAmmo`、`bookOrigin` 及 `/^bookRuling-/` 纳入 `protectedPath()` 并补 `preUpdateActor` 拦截回归。
    2. **`P18.5C-H2`** — `src/character/house.ts:73-104`、`src/item/buff.ts:10-18`、`src/time/effects.ts:26-31,89-94`：P10 治理缺口。`actorRules()` 收集 `itemChanges()` 与 `buffSources()` 收集定时 Buff 预设加值时全程未调用 `decision()`，GM 禁用对应规则书/扩展包或单条 Ban List 后，角色已持有的受限条目 `details.changes` 与 Buff 效果仍在派生数值中持续生效。须在 `actorRules()` 与 `buffSources()` 接入 `decision()` 校验自身及 `details.spell` 并补回归。
    3. **`P18.5C-H3`** — `src/character/house.ts:82,91`、`src/item/buff.ts:4-8`、`src/content/crb2/gear.ts:131,144`：派生引擎未统一使用 `sealedLocaleItem()`（`house.ts`/`buff.ts` 未查 `_source` 未鉴定字段，`crb2/gear.ts` `wornGear()`/`canEquip()` 甚至未查 `seal`），导致带 `_source` 未鉴定标记或 `seal` 的密封件在物品卡遮罩的同时仍在派生数值中生效并剧透。须统一接入 `sealedLocaleItem()`（及 `seal`/`_source` 过滤）并补回归。
    4. **`P18.5C-H4`** — `src/sheet/attack-ammo.ts:123-129,168,180-191`、`src/economy/ledger.ts:989-990`：战斗弹药账本两处高危缺陷：① `e.phase === "done"` 在进入 `turnWrite` 第一行即置 `entered = true`（早于 `reconcile()` 的 `verify()`），导致战斗结算交接期瞬态 `Conflict` 在 `attempt === 0` 立即放弃、20 次重试死代码化而漏扣弹药；② `ledger.ts:989-990` 强制 LIFO 栈顶撤回，在线会话 `changed = prior ? log : ...` 正序处理多切片 `undone` 必撞非栈顶 `Conflict`，且扣弹后若存在其他账本流水则撤回空转 2.1s 后失败无法退弹。须将 `entered = true` 移至 `reconcile()` 校验后即将 `commitInTurn()` 之前，统一逆序处理 `undone` 事件，对非栈顶撤回立即识别并给出明确补偿/核退机制，并用真实账本补交错流水与瞬态重试测试。
    5. **`P18.5C-H5`** — `src/character/wizard.ts:367-374,697-708`、`src/character/actor.ts:52-64`、`src/item/changes.ts:76-87`：升级预览 `forecast()` 与保存落库 `saveLevel()` 计算新 HP 上限均使用升级前的 `inventory(actor)`，而 `itemChanges()` 依赖 `a.system.build?.steps` 求值 `@classes.*.level` / `@level`，导致升级后保存的 `hp.value` 与文档实际重算的 `hp.max` 及等级相关修正失步。须用 `projectSystem(actor, {build: next})` 构造升级后规则上下文统一预览与保存计算，并补跨等级公式回归。
    6. **`P18.5C-H6`** — `src/quarter/load.ts:61-68`、`src/sheet/inventory-transfer.ts:89-99`、`src/character/rules.ts:94-110`：背包负重预检 `previewLoad()` 调用 `buildLoad()` 时未传入 `rules: activeRules(actor)`，忽略了物品力量 Changes，导致添加/赠予/拾回的负重门禁与角色卡正式派生最大负重不一致（正力量修正被误拒、负力量修正被误放行）。须将 `previewLoad()` 统一接入完整 `activeRules(actor)` 并补正负力量 Changes 负重回归。
  - **Medium（5 项，均须修复）**：
    1. **`P18.5C-M1`** — `src/character/actor.ts:52-56`、`src/item/changes.ts:96-103`、`src/character/rules.ts:241-265`、`src/content/character.ts:44-51`：同类加值非法叠加：① `activeRules()` 在 `stackChanges()` 后拼接未设 `typed: true` 的 `traitRules()`，导致目录特征与 `details.changes` 的 `trait` 类型加值叠加而非取高；② `derive()` 对 AC/豁免/移速直接累加 `ruleValue()`，未将 `worn.deflection`/`worn.naturalEnhancement`/`worn.save`/`worn.speed` 与同类型 `typed` Changes 去重取高。须标记 `traitRules` 并统一归并 `stackChanges()`，且在 `derive()` 中对齐同类型装备加值取高并补回归。
    2. **`P18.5C-M2`** — `src/character/rules.ts:273-282`、`src/character/house.ts:54-63`：技能 `set` 覆写把基础总值与 `ruleValue(0, ...)` 相加而非替换，导致原总值 +7 设 `set: 10` 算出 17。须将完整基础技能总值作为 `ruleValue(baseTotal, ...)` 首参数传入并补 `adjust`/`set` 回归。
    3. **`P18.5C-M3`** — `src/character/house.ts:81`、`src/character/rules.ts:101-103`：变形融装（`meld: true`）仍判断 `["armor","shield","weapon"].includes(s.kind)`，但全系统武器均保存为 `kind: "gear"`（靠 `gearSlot(s) === "weapon"` 识别），导致变形期间已装备武器的 `details.changes` 不失效。须统一改为 `gearSlot(s) ?? s.kind` 判断并补回归。
    4. **`P18.5C-M4`** — `src/sheet/inventory-transfer.ts:108-116`、`src/sheet/inventory-create-data.ts:117-124`：跨观察者来源校验在 `reader` 循环中复用了发起方 `check = decision(undefined, undefined, user)`，未为每个 `reader` 独立构造 `readerCheck = decision(undefined, undefined, reader)` 并检查 `!readerCheck(ref).reason`，私有覆盖包场景下可能向无权玩家放行受限来源。须对齐 `spell-preparation.ts`/`item/service.ts` 独立构造 `readerCheck`。
    5. **`P18.5C-M5`** — `src/sheet/attack-confirm.ts:151-156`、`src/lab/actions.ts`、`src/hud/actions.ts`、`src/character/{compact,dashboard}.ts`：弹药充足性前置拦截仅存在于 `attack-confirm.ts`，HUD / 简洁卡 / 仪表盘直调 `useScheme()` 可在零弹药下结算伤害、事后异步扣弹才告警失败。须将 `weaponStock()` 前置校验下沉至 `useScheme()` 及结算核验入口，确保全入口一致拦截。
  - **Low（5 项，建议顺手清理）**：
    1. **`P18.5C-L1`** — `src/sheet/buff-actions.ts:85-92,142-176`、`src/item/service.ts:95`：停用态保存非法 `duration` 后再启用时先消费回执再在 `buffEnd()` 抛错，须在保存与 `read()` 前置校验 `buffEnd()`。
    2. **`P18.5C-L2`** — `src/character/birth.ts:167`、`src/character/wizard.ts:583-587,645-672`：`upgrade` 审批补齐 `commitInTurn("routine", review.message.id, ...)` 防重放并在 `revision()` 纳入 `stamp(a)` 与 `encounterEpoch()`。
    3. **`P18.5C-L3`** — `src/sheet/inventory-transfer.ts:203-206,269-290`：个人容器移动目前仅写 `personalPacking` 不记账本撤回步骤（边界文档已披露，记作后续优化备忘）。
    4. **`P18.5C-L4`** — `src/picker/index.ts:102-116,122-128`：选择器初始化定位已选项时调用 `highlight(pos, true)` 滚动入可视区。
    5. **`P18.5C-L5`** — `public/{growth-picker,picker,item-details}.css` 对齐少量残留固定 `solid`/`padding` 至 Token，并校准 `docs/archive/p18.5c-pickers-itemsheets-acceptance.md:48`「审核账本未改」措辞。

---

### [已验收封板] v1.5.11 · P18.5B-DecoupledSheetAndClassicUI 第二轮双盲复审极窄收口补丁
- **交付版本**：`v1.5.11`（内部开发版，基于 `e1b384d`；请用 `git diff e1b384d..HEAD` 核验）
- **本轮收口范围（闭环 `v1.5.10` 双盲复审全部 2 Medium + 5 Low）**：
  - `P18.5B-R2-M1`（Medium）：`src/content/quick.ts`、`src/content/quick-actions.ts` 在 `dragRows` 保存并透传 `actor: Actor | null | undefined` 至地图两条拖放入口及购买/召唤分支，严格保留纯浏览 `null`、显式下拉目标与全局未指定三态；
  - `P18.5B-R2-M2`（Medium）：`src/ux/requests.ts`、`src/sheet/index.ts` `encounterEpoch` 写入失败后先复位 `pendingEpoch` 再通知 GM 已开角色卡重绘，保障 GM 连续改血不报陈旧 `Conflict`；
  - `P18.5B-R2-L1`～`L5`（Low）：`sheet/index.ts` 补齐 `"-=delta"` 与按 `delta?.parent` 定向的 `updateActorDelta` 刷新；`sdk/skin.ts` 全透明背景（Alpha 为 0）统一回退默认颜色模式；`public/lang/{cn,en}.json` AA 通过提示收紧为六组配色；`quick.ts` 仅 `!preset` 时写入 `memory`；`docs/USER_GUIDE.md`/`.en.md` 明确受限法术清除时机与非退款边界；系统与导出助手对齐 `1.5.11`（保留 `1.5.10` 等兼容白名单，`integrations/` 零改动），新增 `docs/releases/RELEASE_NOTES_v1.5.11.md`。
- **验证结果**：
  - 独立门禁校验（自动调度官复跑）：`npm run validate:content`（1,304 CRB + `pf1-reborn-apg` 224 文档/208 译名）、`npm run validate:creatures`（6 示例 + 173 核心生物 / 359 用途 / 25 变体 / OGL §15）、`VITEST_MAX_WORKERS=4 npm test` 127 个测试文件、**4,071 项全部通过**（较 `v1.5.10` 新增 12 项）；`integrations/` 零改动，公开文件零私有路径/本机绝对路径/本地端口，`git ls-files resource` 为 0；
  - 开发侧完整构建：单路 `VITEST_MAX_WORKERS=4 npm run package`、APG/样板/生物顺序重建及 5 份 ZIP `unzip -tq` 全绿；Gemini 4 Neon 独立只读复核 `0/0/0/0` 通过；纯逻辑与单测验证，未开服或浏览器。
- **审核结论**：**通过（已验收封板）**（`0 Critical / 0 High / 0 Medium / 1 Low`；对比基线 `e1b384d..97750a5`，共 27 文件 +246/-42；**`P18.5B-DecoupledSheetAndClassicUI`（内部开发版本 `v1.5.11`）正式验收封板**）
  - **双盲子代理签收状态**：
    - 子代理 A（`gpt-6.3-astra` / `xhigh` / `long_context`）：首次调用即**完整交付独立报告**（意见：**通过**，`0 Critical / 0 High / 0 Medium / 1 Low`，确认全部 7 项修复彻底闭环、连续遭遇切换串行竞态安全、拖放三态及失效角色拦截准确、12 项新增测试有效）；
    - 子代理 B（`gemini-4-neon` / `xhigh` / `long_context`）：首次调用即**完整交付独立报告**（意见：**通过**，`0 Critical / 0 High / 0 Medium / 0 Low`，确认全部 7 项闭环且无新回归）。
  - **审查主管单路全量门禁与边界复核**：`npm run validate:content`（1,304 CRB + 224 APG / 208 译名）、`npm run validate:extensions`、`npm run validate:creatures`（6 示例 + 173 核心生物 / 359 用途 / 25 变体 / OGL §15）、`npx tsc --noEmit`、`VITEST_MAX_WORKERS=4 npm test`（127 文件 / **4,071 项**全绿）、`npm run build`、`npm run build:exporter`、`npm run build:sample`、`npm run build:creatures`、`npm run build:apg` 与全部 5 份 ZIP `unzip -tq` 全绿；系统与导出助手对齐 `1.5.11`（保留 `1.5.10` 兼容，`integrations/` 零改动，APG `1.0.0` + `minimum: "1.5.2"`，样板 `1.0.0`，核心生物 `1.1.0` + `minimum: "1.4.30"`），零隐私痕迹，`git ls-files resource` 为 0。
  - **非阻断 Low 备忘（1 项，不阻断封板）**：
    1. **`P18.5B-R3-L1`** — `docs/archive/p18.5b-decoupled-ui-acceptance.md:66`：开发自述「未改动独立内容包或审查台账」与后续调度官同步待审记录至 `docs/review-ledger.md` 的快照提交略有时间差表述不一致，后续文档维护顺手改为「未改动独立内容包；审查台账已同步待审记录」。

---

### [需返工] v1.5.10 · P18.5B-DecoupledSheetAndClassicUI 第一轮双盲审查收口补丁
- **交付版本**：`v1.5.10`（内部开发版，基于 `73dd531`；请用 `git diff 73dd531..HEAD` 核验）
- **本轮返工范围（闭环 `v1.5.9` 双盲审查全部 2 High + 7 Medium + 4 Low 及实机追补独立棋子刷新）**：
  - `P18.5B-H1`（High）：`src/ux/vitals.ts`、`src/sheet/index.ts` 非关联 NPC 棋子 `tokenHealthControl()` 复用 `plan()` 生命状态转换（`sealDeath()` 永久死亡封印与负血破稳/治疗稳定/流血禁稳不变量），单次 `writeHealth()` 提交并回读校验，并补齐本地写后与远端 Delta 定向刷新；
  - `P18.5B-H2`（High）：`src/content/quick.ts`、`src/content/quick-actions.ts`、`src/sheet/{actor,inventory}.ts` 传入显式 `preset.target` 不可写时置 `initial.actor = ""` 进入纯浏览模式，杜绝从非关联棋子/NPC/宝箱打开检索隐式代选其他世界 PC；
  - `P18.5B-M1`～`M7`（Medium）：`quarter/load.ts` 仅对真实世界角色累加公共库 `burden()`；`sheet/index.ts` 热更新监听补齐 `hpPermission`/`woundsPC`/`woundsNPC`/`encounterEpoch`；`vitals.ts`/`requests.ts` 将 `encounterEpoch()` 与 `"health"` 纳入遭遇边界失效；`inventory-actions.ts`/`inventory.ts` 拆分只读查看校验供 `open()` 使用并按世界角色门控玩家申请鉴定；`progression.ts` 过滤 `sealedLocaleItem(item)`；`render.ts`/`contract.ts` 修复负血同等相对扣减被吞没与非负字段滚轮下界夹紧；`actor.ts` `header-identity.level` 复用 `manualHD(s)` 不再以施法者等级冒充 HD；
  - `P18.5B-L1`～`L4`（Low）：`sdk/skin.ts` 浅色主题亮度识别扩展支持 `#rgb`/命名色/`rgb(...)`、`sdk/style.ts` 明确并覆盖辅助文字 `muted` 对比度、`sheet/layout.ts` 显式拦截 `"prototype"` 字面键、`docs/USER_GUIDE.md`/`.en.md` 清理团队授权机械替换残留与同步法术书受限法术匿名占位说明；系统与导出助手对齐 `1.5.10`（保留 `1.5.9` 等兼容白名单，`integrations/` 零改动），新增 `docs/releases/RELEASE_NOTES_v1.5.10.md` 与 `tests/p185-controls.test.mjs`。
- **验证结果**：
  - 独立门禁校验（自动调度官复跑）：`npm run validate:content`（1,304 CRB + `pf1-reborn-apg` 224 文档/208 译名）、`npm run validate:creatures`（6 示例 + 173 核心生物 / 359 用途 / 25 变体 / OGL §15）、`VITEST_MAX_WORKERS=4 npm test` 127 个测试文件、**4,059 项全部通过**（较 `v1.5.9` 新增 1 文件 / 25 项）；`integrations/` 零改动，公开文件零私有路径/本机绝对路径/本地端口，`git ls-files resource` 为 0；
  - 开发侧完整构建与实机：单路 `VITEST_MAX_WORKERS=4 npm run package`、APG/样板/生物顺序重建及 5 份 ZIP `unzip -tq` 全绿；Gemini 4 Neon 两次独立只读复核均通过无阻断；14.360 隔离无头 GM/PC 实测覆盖负血同值再扣、独立棋子稳定/受伤/过零/−CON 死亡与冷重载且原型不变、权限与伤势热刷新、只读物品、宝箱/棋子禁代选、四币下界、浅色主题与辅助色对比度，零页面/控制台/HTTP 错误，已关浏览器停服清场。
- **审核结论**：**需返工**（`0 Critical / 0 High / 2 Medium / 5 Low`；对比基线 `73dd531..75dcec7`，共 39 文件 +421/-82；原 `v1.5.9` 13 项中 `H1`、`M1`/`M2`/`M4`/`M5`/`M6`/`M7`、`L3` 已完全闭环，`H2` 与 `M3` 剩余 2 处极窄边界）
  - **双盲子代理签收状态**：
    - 子代理 A（`gpt-6.3-astra` / `xhigh` / `long_context`）：首次调用即**完整交付独立报告**（意见：**需返工**，`0 Critical / 1 High / 2 Medium / 4 Low`；经主管逐行源码复核：其所报 `H-01` 地图拖放丢失目标上下文因下游仍经购买草稿/召唤确认框与权限校验而非静默落账、仲裁定级为 Medium `P18.5B-R2-M1`；其 `M-01` 遭遇代次异步写入成功瞬间玩家竞态拒单与 `P18.5A` 已封板 `exploration.ts` 契约完全一致，属安全失败设计予以驳回；其 `M-02` 写入失败 `pendingEpoch` 回退未重绘 GM 角色卡确为真实阻断，确认 Medium `P18.5B-R2-M2`）；
    - 子代理 B（`gemini-4-neon` / `xhigh` / `long_context`）：首次调用即**完整交付独立报告**（意见：**通过**，`0 Critical / 0 High / 0 Medium / 1 Low`，另指出 `sheet/index.ts` `updateToken` 未覆盖 `updateActorDelta` 与 `"-=delta"`）。
  - **审查主管单路全量门禁与边界复核**：`npm run validate:content`（1,304 CRB + 224 APG / 208 译名）、`npm run validate:extensions`、`npm run validate:creatures`（6 示例 + 173 核心生物 / 359 用途 / 25 变体 / OGL §15）、`npx tsc --noEmit`、`VITEST_MAX_WORKERS=4 npm test`（127 文件 / **4,059 项**全绿）、5 产物构建与 5 份 ZIP `unzip -tq` 全绿；清单对齐 `1.5.10`（保留 `1.5.9` 兼容，`integrations/` 零改动，APG `1.0.0` + `minimum: "1.5.2"`，样板 `1.0.0`，核心生物 `1.1.0` + `minimum: "1.4.30"`），零隐私痕迹，`git ls-files resource` 为 0。
  - **Medium（2 项，须修复以达 `0/0/0` 封板门槛）**：
    1. **`P18.5B-R2-M1`** — `src/content/quick.ts:357`、`src/content/quick-actions.ts:372-401,439-490`：`P18.5B-H2` 地图拖放缺口。检索结果行 `dragstart` 调用 `beginQuickDrag(event, row)` 未携带 `context().actor`，`dragRows` 仅存 `QuickHit`，地图落点 `mapQuick()` 调用 `purchaseDraft(hit)` / `openSummons(hit)` 均传 `preferred = undefined` 而回退 `currentQuickActor()`。从非关联棋子/NPC/宝箱打开纯浏览检索将商店库存或召唤法术拖至地图会绕过 `null` 约束隐式代选其他世界 PC，显式下拉切换目标角色后拖放亦丢失所选角色。须在 `dragRows` 中随行保存 `actor: Actor | null | undefined` 并透传至 `mapQuick()` 及全部分支（保留普通全局搜索 `undefined` 语义），补拖放回归测试。
    2. **`P18.5B-R2-M2`** — `src/ux/requests.ts:89-111`、`src/sheet/index.ts:83-86,104-105`、`src/ux/vitals.ts:23-25,94-105`：`initRequests()` 早于 `initSheetBlueprints()` 注册遭遇钩子；遭遇变化时 GM 端先置 `pendingEpoch = value`，随后 `sheet/index.ts` 重绘 GM 已开世界角色卡使 `healthControl(a)` 捕获含 `pendingEpoch` 的 `revision`；若 `game.settings.set(scope, "encounterEpoch", value)` 失败，`finally` 将 `pendingEpoch` 重置为 `0` 但不触发设置钩子或卡面刷新，导致该已打开 GM 角色卡持续持有陈旧 `revision`，所有合法生命编辑均报 `Conflict` 直至其他事件触发重绘。须在 `pendingEpoch` 写失败回退时通知 `sheet/index.ts` 重绘并补失败回退后 GM 连续改血测试。
  - **Low（5 项，建议一并收口）**：
    1. **`P18.5B-R2-L1`** — `src/sheet/index.ts:87-91`：非关联棋子远端/外部首写（`delta === null` 派发 `updateActorDelta`）与删差量（`"-=delta"`）补齐 `"-=delta" in changes` 及按 `delta?.parent` 定向的 `updateActorDelta` 刷新。
    2. **`P18.5B-R2-L2`** — `src/sdk/skin.ts:25-36,104-126,439-443`：`channelsOf()` 忽略 Alpha，使视觉等价的全透明背景（`transparent`/`#0000` vs `#fff0`/`rgba(255,255,255,0)`）产生不一致的 `light`/`dark` 颜色模式；Alpha 为 0 时统一回退默认模式。
    3. **`P18.5B-R2-L3`** — `src/sdk/style.ts:79-89`、`public/lang/{cn,en}.json:36-37`：自定义调色盘 AA 通过提示由「所有组合」收紧为「上述 6 组配色」（不误称覆盖 `success`/`danger` 语义色）。
    4. **`P18.5B-R2-L4`** — `src/content/quick.ts:177-182`：预设检索窗口从不读取 `memory`，仅 `!preset` 时写入 `memory` 避免无界累积无用过滤缓存。
    5. **`P18.5B-R2-L5`** — `docs/USER_GUIDE.md:351`、`docs/USER_GUIDE.en.md:351`：明确受限法术清除仅在自由探索且准备未锁定时清除非消耗记录、已消耗记录保留且不退款。

---

### [需返工] v1.5.9 · P18.5B-DecoupledSheetAndClassicUI（四层解耦声明式 UI 底座 + 经典 PF1 10 页签角色卡 + 全自建面板统一重搓与「团队经济管理面板」更名）
- **交付版本**：`v1.5.9`（内部开发版，**请务必以完整范围 `git diff 6dfa915..HEAD` 核验**；期间含中间工作区保存提交 `2b2004d`，切勿仅看 `2b2004d..HEAD`）
- **本轮核心范围**：
  - **四层完全解耦声明式 UI 底座**：新增 `src/sheet/*` 与 `public/layout-classic.css` 等，落地层 1 `buildActorViewModel()` 唯一数据与动作真源、层 2 共 22 个标准化格子与声明式 Slot（支持客户端显隐/重排/恢复默认）、层 3 `classic-pf1` 10 页签与 `modern-dashboard` 双蓝图及 `api.v1.registerLayoutBlueprint()` 纯数据注册与卸载清理、层 4 四维正交属性 `data-pf1-layout`/`theme`（5 内置 + `custom` 自由调色盘含 `color()` 校验与 WCAG AA 提示 + 11 Token 第三方兼容 + `theme === "legacy"` 无损迁移）/`shape`/`density`（零硬编码色值）；
  - **经典 PF1 10 页签角色卡（模块 1–8）**：完整交付头部总览（原位 HP/临时 HP/非致命直改与相对加减/滚轮严格遵守三档权限、伤势阈值四档徽章、显式多打 BAB、措手不及 CMD、5 速移动）、属性与特性（六维/68 语言与名额/武器护甲熟练/结构化感官/DR 抗性）、战斗（顶栏直投条/攻击组/姿态/防御详表）、技能（全列技能表+动态多子项）、法术书（职业分书/0→9 环自然序/行内准备与脱战自由施法）、特性 6 分栏、背包 6 大类与四币/三段负重、状态快捷网格与背景/笔记；
  - **全局更名与 11 个自建工具窗统一重搓**：全系统 UI 与公开文档将「队伍大管家/大管家」统一更名为「团队经济管理面板」（`Party Economy Manager`，保留内部 `quarter/` 路径与设置/flag 键 100% 兼容）；团队经济管理面板、虚拟商店、造物工坊、召唤与变形、扎营与点名、叙事/模拟时间控制条、随机遭遇、编年史与规则治理面板统一消费四层解耦 Token；
  - **版本、文档与防返工边界**：系统与导出助手对齐 `1.5.9`（保留 `1.5.8` 等兼容白名单，`integrations/` 零改动），同步更新 `docs/MODDING.md`/`.en.md`、`docs/USER_GUIDE.md`/`.en.md`、`docs/FEATURE_INDEX.md`，产出 `docs/archive/p18.5b-decoupled-ui-{acceptance,deferred-issues}.md` 与 `docs/releases/RELEASE_NOTES_v1.5.9.md`，未提前开启 `P18.5C` 或 `P18B`。
- **验证结果**：
  - 独立门禁校验（自动调度官复跑）：`npm run validate:content`（1,304 CRB + `pf1-reborn-apg` 224 文档/208 译名）、`npm run validate:creatures`（6 示例 + 173 核心生物 / 359 用途 / 25 变体 / OGL §15）、`VITEST_MAX_WORKERS=4 npm test` 126 个测试文件、**4,034 项全部通过**（较 `v1.5.8` 新增 6 文件 / 35 项）；`integrations/` 零改动，全量 `6dfa915` 对比零私有路径/本机绝对路径/本地端口，`git ls-files resource` 为 0；
  - 开发侧完整构建与实机：单路 `VITEST_MAX_WORKERS=4 npm run package`、三模块顺序重建及 5 份 ZIP `unzip -tq` 全绿；Gemini 4 Neon 开发侧只读复核 3H/5M/1L 已修正并复验；14.360 隔离无头 GM/PC 双端验证 10 页签、108 外观组合、格子排序/显隐/复原、模块注册卸载、11 个工具窗、NPC/宝箱/非关联棋子独立 HP 与存量私账写血对照均通过，已关浏览器停服清场。
- **审核结论**：**需返工**（`0 Critical / 2 High / 7 Medium / 4 Low`；完整对比基线 `6dfa915..a10b209`，共 113 文件 +6,621/-1,602）
  - **双盲子代理签收状态**：
    - 子代理 A（`gpt-6.3-astra` / `xhigh` / `long_context`）：首次调用即**完整交付独立报告**（意见：**需返工**，`0 Critical / 2 High / 6 Medium / 3 Low`）；
    - 子代理 B（`gemini-4-neon` / `xhigh` / `long_context`）：首次调用即**完整交付独立报告**（意见：**需返工**，`0 Critical / 1 High / 3 Medium / 3 Low`）。
    - 两份报告在 `tokenHealthControl()` 缺失死亡封印与稳定不变量、非关联棋子/合集角色背包动作恒抛 `Conflict`、`render.ts` 负血相对扣减吞没等问题上高度交叉印证，其余独立发现经审查主管逐项源码核实均成立。
  - **审查主管单路全量门禁与边界复核**：`npm run validate:content`（1,304 CRB + 224 APG / 208 译名）、`npm run validate:extensions`、`npm run validate:creatures`（6 示例 + 173 核心生物 / 359 用途 / 25 变体 / OGL §15）、`npx tsc --noEmit`、`VITEST_MAX_WORKERS=4 npm test`（126 文件 / **4,034 项**全绿）、`npm run build`、`npm run build:exporter`、`npm run build:sample`、`npm run build:creatures`、`npm run build:apg` 与全部 5 份 ZIP `unzip -tq` 全绿；系统与导出助手对齐 `1.5.9`（保留 `1.5.8` 兼容，`integrations/` 零改动，APG `1.0.0` + `minimum: "1.5.2"`，样板 `1.0.0`，核心生物 `1.1.0` + `minimum: "1.4.30"`）；`public/layout-classic.css` 与 `public/panels-classic.css` 硬编码色值为 `0`；`src/sheet/*` 全目录零 `innerHTML`；diff 零私有路径/端口/邮箱，现行 UI 与主文档零残留「大管家」，`git ls-files resource` 为 `0`。
  - **High（2 项，均须修复）**：
    1. **`P18.5B-H1`** — `src/ux/vitals.ts:68-80`（对照同文件 `plan()` `39-51`）：非关联 NPC 棋子原位生命编辑 `tokenHealthControl()` 仅向 `writeHealth()` 写入单一数值字段 `{[\`system.\${path}\`]: next}`，未执行 `sealDeath(a, before, after)` 永久死亡封印，也未同步 `survival.stable`（负血受伤未清 `stable`、濒死治疗未自动稳定、流血 `bleed > 0` 未强制 `stable = false`）。须复用与 `plan()` 一致的生命状态转换逻辑，在单次 `writeHealth()` 中原子提交 HP 与必要 `survival` 字段并回读完整校验，同时在 `tests/table-depth.test.mjs` 补齐跨 `0` / `-CON` / 稳定 / 流血矩阵测试。
    2. **`P18.5B-H2`** — `src/content/quick.ts:165-173`、`src/sheet/actor.ts:68`、`src/sheet/inventory.ts:178-186`：`openQuickSearch(actor, preset)` 先用 `currentQuickActor()` 初始化 `initial.actor`，仅在 `preset.target && usable(preset.target)` 时覆写；当从非关联棋子、NPC 或战利品箱点击「+ 添加 / 浏览」时，因目标不符合 `dropTarget()` 而隐式回退为世界中另一名 PC（乃至独立 PC 棋子的世界原型），导致用户误向他人角色添加物品。须在传入显式 `preset.target` 时严禁隐式回退其他角色：不支持添加的目标应置 `initial.actor = ""` 进入纯浏览模式并提示/要求显式选择目标。
  - **Medium（7 项，均须修复）**：
    1. **`P18.5B-M1`** — `src/quarter/load.ts:40-45`、`src/quarter/state.ts:130-144`：`carriedInventory(actor)` 未排除非关联棋子（`!actor.isToken && game.actors.get(actor.id) === actor`）就直接按 `actor.id` 调 `burden(actor.id)`，导致非关联独立棋子将世界原型承担的公共库分摊计入自身负重与负重档位。须仅对真实世界角色累加公共库 `burden()`。
    2. **`P18.5B-M2`** — `src/sheet/index.ts:84-85`：角色卡设置热更新监听正则漏掉 `hpPermission`、`woundsPC`、`woundsNPC` 与 `encounterEpoch`：GM 切换生命权限或伤势阈值后已打开角色卡权限与罚值长期陈旧；遭遇起止后若玩家端在 GM 异步写回 `encounterEpoch` 前先重绘，新按钮命令快照仍携带旧代次导致首点报 `Conflict`。须将上述 4 个设置键纳入监听并补回归测试。
    3. **`P18.5B-M3`** — `src/ux/vitals.ts:23-25`、`src/ux/requests.ts:16,91-95`：HP 审批申请 `revision()` 未纳入 `encounterEpoch()` 且 `explorationRequest()` 未包含 `"health"`；脱战提交的 HP 申请在经历一次未改该角色的遭遇结束后，`turnContext()` 复归为空仍可通过复核。须将 `encounterEpoch()` 纳入 `vitals.ts` `revision()` 并统一遭遇边界失效规则。
    4. **`P18.5B-M4`** — `src/sheet/inventory-actions.ts:76-81,186,229`、`src/sheet/inventory.ts:193,211`：`inventory.ts` 对非关联棋子与合集角色无条件暴露物品名称点击 `actions.open(item)`，且对玩家查看该类角色未鉴定品渲染「申请鉴定」按钮，但 `open()` 与 `identify()` 均调用强制要求 `!a.isToken && game.actors.get(a.id) === a` 的 `current()` 而恒抛 `Conflict`。须拆分只读查看校验供 `open()` 使用（允许打开只读/自有物品卡），并将玩家「申请鉴定」按钮渲染门控对齐真实世界角色资格。
    5. **`P18.5B-M5`** — `src/sheet/progression.ts:87-101`：`featuresWidget()` 与 `classPools` 过滤遗漏了 `!sealedLocaleItem(item)` 校验（其余 `ctx.items` 消费方均已显式隔离），导致密封的 `feat`/`trait`/`race`/`class` 条目泄露真实分组、启用态、`technique.action`、剩余次数与原始物品卡打开入口。须统一排除 `sealedLocaleItem(item)` 并补回归。
    6. **`P18.5B-M6`** — `src/sheet/render.ts:50-51,73-75`：行内数字输入两处缺陷：① `if (value === initial) return;` 在角色当前为负血（如 `-3`）且用户再次键入相对扣减 `-3`（期望 `-6`）时直接吞没提交；② 滚轮步进对非负字段（`hpTemp`/`nonlethal`/四币/`quantity`）在 `0` 时下滚生成 `"=-1"`，失焦/回车必抛 `InvalidNumber`。须支持按字段下界（如 `min: 0`）夹紧滚轮，并修正负血同等相对增减的提交判定与补渲染交互单测。
    7. **`P18.5B-M7`** — `src/sheet/actor.ts:128`（对照 `src/character/daily.ts:41-57`）：`header-identity.level` 使用 `d?.level ?? s.manualHD ?? s.battle.level`，将手填角色的施法者等级 `s.battle.level` 误显示为等级 / HD，同时漏掉 `manualHD(s)` 支持的导入生物 `s.creature.level`。须复用 `manualHD(s)`，缺失时显示待核定，CL 另行展示。
  - **Low（4 项，建议一并收口）**：
    1. **`P18.5B-L1`** — `src/sdk/skin.ts:413`：`applyTheme()` 仅对 6 位 `#rrggbb` 计算背景亮度，使用 `white`/`#fff`/`rgb(...)` 等合法浅色背景的第三方 `registerTheme()` 会误标 `data-pf1-color-mode="dark"`。
    2. **`P18.5B-L2`** — `src/sdk/style.ts:79-88`、`src/sdk/skin.ts:120-128`：自定义调色盘 WCAG AA 检测覆盖 4 组主色组合，未计入派生 `muted` 辅助文字色（或未明示仅检测 4 组基础配色）。
    3. **`P18.5B-L3`** — `src/sheet/layout.ts:6,82`：纵深防御将键名过滤从 `in Object.prototype` 补齐显式拦截 `"prototype"` 字面键。
    4. **`P18.5B-L4`** — `docs/USER_GUIDE.md:333-334,351`、`docs/USER_GUIDE.en.md:327,351`：修正机械替换残留（「按需勾选团队经济管理面板」「授权团队经济管理面板」及英文 `quartermasters`）并同步新版法术书受限法术匿名占位展示口径。

---

### [已验收封板] v1.5.8 · P18.5A-CoreUXAndData 特批极窄定向收口补丁
- **交付版本**：`v1.5.8`（内部开发版，基于 `c51882e`；请用 `git diff c51882e..HEAD` 核验；业务源码严格限定 `src/economy/ledger.ts`、`src/time/narrative.ts`、`src/lab/archives.ts` + `src/exchange/contract.ts`）
- **特批闭环范围**：
  - `P18.5A-R3-H1`（High）：`src/economy/ledger.ts` 记录已派发未确认步骤 `uncertainStep`，全部 `affected` 回滚校验通过、即将置 `undone` 前强制复查 `!landed(e, uncertainStep, false)` 与 `verify(e.steps[uncertainStep], false)`，延迟落地保留待核对标记且覆盖游标已保存/未保存双恢复路径；
  - `P18.5A-R3-M1`（Medium）：`src/economy/ledger.ts` 在 `apply()` 成功 `e.cursor++` 后、`persist()` 前置 `confirmedPrefix = e.cursor` 防游标丢失确认误探未派发下一步；`confirmedPrefix === 0` 提前返回前补调 `deliverReversal()` 防常驻商店订单首步前冲突令玩家端滞留 `pending`；
  - `P18.5A-R3-M2`（Medium）：`src/time/narrative.ts` `move()` 将 `guard()` 提前至 `game.time.advance()` 调用前，推进获匹配 `proof` 确认后不再调 `guard()`（仅校验 `proof`/`worldTime`/`writerEpoch`），彻底根治推进后瞬间开战/切模式误抛 `Blocked`；
  - `P18.5A-R3-L1` / `L3`（Low）：`src/lab/archives.ts` GM 交接视图尊重 `r.rollbackLimit` 区分待核对/未执行/已撤回步骤；验收文案精确说明省略 `bindings` 内 `rank` 字段；系统与导出助手对齐 `1.5.8`（保留 `1.5.7` 等兼容白名单，`integrations/` 零改动），新增 `docs/releases/RELEASE_NOTES_v1.5.8.md`。
- **验证结果**：
  - 独立门禁校验（自动调度官复跑）：`npm run validate:content`（1,304 CRB + `pf1-reborn-apg` 224 文档/208 译名）、`npm run validate:creatures`（6 示例 + 173 核心生物 / 359 用途 / 25 变体 / OGL §15）、`VITEST_MAX_WORKERS=4 npm test` 120 个测试文件、**3,999 项全部通过**（较 `v1.5.7` 新增 10 项）；`src/` 严格限定 `ledger.ts`/`narrative.ts`/`archives.ts`/`contract.ts`，`integrations/` 零改动，`git ls-files resource` 为 0；
  - 开发侧完整构建：单路 `VITEST_MAX_WORKERS=4 npm run package`、三模块顺序重建及 5 份 ZIP `unzip -tq` 全绿；Gemini 4 Neon 独立只读复核未发现新增回归或遗漏；纯逻辑与单测验证，未开服或浏览器。
- **审核结论**：**通过（已验收封板）**（`0 Critical / 0 High / 0 Medium / 3 Low`；对比基线 `c51882e..7f3cae5`；**`P18.5A-CoreUXAndData`（内部开发版本 `v1.5.8`）正式验收封板**）
  - **双盲子代理签收状态**：
    - 子代理 A（`gpt-6.3-astra` / `xhigh` / `long_context`）：首次调用即**完整交付独立报告**（确认严格 4 文件白名单、版本一致、`R3-M1 ②`、`R3-M2`、`R3-L1` 及 10 项回归测试真实有效；另提 2 项分布式极端边界与 1 项文案细节，经主管逐行核对 `src/economy/ledger.ts:930-1075`：① 终检与最终 `persist(doc, log)` 之间的理论异步窗口属 Foundry VTT 无服务端跨文档数据库事务的固有平台边界［子代理本身亦确认“单纯再增一次读取无法提供绝对保证”，且 `MODDING.md` 已明文界定受限账本非数据库事务］；② 游标丢确认 + 外部改血 + 紧接 `undoing` 保存失败的连续三故障仍安全抛 `Conflict` 停机交 GM 核账、不造成静默脏写；③ 验收文档 `rank` 措辞微瑕，三项均仲裁定级为非阻断 Low 备忘）；
    - 子代理 B（`gemini-4-neon` / `xhigh` / `long_context`）：首次调用即**完整交付独立报告**（意见：**通过**，`0 Critical / 0 High / 0 Medium / 0 Low`，逐项核验白名单范围、版本一致与特批 5 项及全部 10 项新增测试无回归）。
  - **审查主管单路全量门禁与边界复核**：`npm run validate:content`（1,304 CRB + 224 APG / 208 译名）、`npm run validate:extensions`、`npm run validate:creatures`（6 示例 + 173 核心生物 / 359 用途 / 25 变体 / OGL §15）、`npx tsc --noEmit`、`VITEST_MAX_WORKERS=4 npm test`（120 文件 / **3,999 项**全绿）、`npm run build`（0 告警）、`npm run build:exporter`、`npm run build:sample`、`npm run build:creatures`、`npm run build:apg` 与全部 5 份 ZIP `unzip -tq` 全绿；`src/` 严格仅改 `ledger.ts`/`narrative.ts`/`archives.ts`/`contract.ts`，`integrations/` 零改动，清单对齐 `1.5.8`（保留 `1.5.7` 兼容，APG `1.0.0` + `minimum: "1.5.2"`，样板 `1.0.0`，核心生物 `1.1.0` + `minimum: "1.4.30"`），diff 零私有痕迹，`git ls-files resource` 为 0。
  - **非阻断 Low 备忘（3 项，均不阻断封板）**：
    1. **`P18.5A-R4-L1`** — `src/economy/ledger.ts:1059-1069`：Foundry VTT 无跨文档数据库事务，在 `verify(e.steps[uncertainStep], false)` 与最终 `persist(doc, log)` 写 `undone` 的微秒级异步窗口内若恰有延迟 Socket 写入到账属平台固有边界（已在 `MODDING.md` 声明非数据库事务）。
    2. **`P18.5A-R4-L2`** — `src/economy/ledger.ts:943-969, 1010-1050`：游标丢确认 + 下一步目标外部改血 + 紧接 `undoing` 持久化失败的连续三故障下，重入 `undo(id)` 将保守抛 `Conflict` 停机交 GM 人工核账（安全停机，不致脏写）。
    3. **`P18.5A-R4-L3`** — `docs/archive/p18.5a-core-ux-data-acceptance.md:101, 118`：法术展示覆写 `bindings` 中 `rank` 受 `z.strictObject` 禁止提交而非“可省略”，后续顺手校准文案措辞。

---

### [需返工] v1.5.7 · P18.5A-CoreUXAndData 第二轮双盲复审收口补丁
- **交付版本**：`v1.5.7`（内部开发版，基于 `44efa56`；请用 `git diff 44efa56..HEAD` 核验）
- **本轮返工范围（闭环 `v1.5.6` 双盲复审全部 2 High + 4 Medium + 2 Low 及复核追加照明中断恢复）**：
  - `P18.5A-R2-H1`（High）：`src/economy/ledger.ts`、`src/ux/vitals.ts` 明确区分确定未执行的首步失败（直接将预约置为 `undone` 释放，不走 `verify(s, false)`）与已落地前缀补偿（仅回滚 `0..n-1`，不因未执行后缀并发改动使账本卡死 `phase: "applying"`）；
  - `P18.5A-R2-H2`（High）：`src/depth/health.ts` 将各场景非链接 NPC 棋子独立 Actor（按 UUID 去重）纳入 `requireSafeSkip()` 检查，叙事跳时不遗漏非链接棋子的独立世界时间折磨与负级豁免；
  - `P18.5A-R2-M1`～`M4`（Medium）：`party.ts`/`health.ts` 对已死亡非参与者直接清理到期计时器且 `requireSafeSkip()` 跳过已死亡角色，解除阵亡残留导致的扎营与叙事跳时双死锁；`narrative.ts` 安全识别并接管经其他时间推进遗留的照明覆盖（保持场景锁与外部编辑保护），并在跳时、纯切时段与撤回三入口共用中断光照恢复逻辑；`requests.ts` 按边界仅标记旧单并持久化防刷新复活且不误杀结战后新申请；`rules.ts`/`vitals.ts` 施加/增加流血清除 `stable = false` 并在快捷编辑统一维护非死亡流血不得稳定的不变量；
  - `P18.5A-R2-L1`～`L2`（Low）：`library.ts` 过滤 `bindings` 补齐 `ranked` 条件及省略 `bindings` 的扩展展示覆写回退；`tests/table-depth.test.mjs` 增补 `update()` 自动递增 `_stats.modifiedTime` 的生命成功写入与撤回回归；系统与导出助手对齐 `1.5.7`（保留 `1.5.6` 等兼容白名单，`integrations/` 零改动），新增 `docs/releases/RELEASE_NOTES_v1.5.7.md`。
- **验证结果**：
  - 独立门禁校验（自动调度官复跑）：`npm run validate:content`（1,304 CRB + `pf1-reborn-apg` 224 文档/208 译名）、`npm run validate:creatures`（6 示例 + 173 核心生物 / 359 用途 / 25 变体 / OGL §15）、`VITEST_MAX_WORKERS=4 npm test` 120 个测试文件、**3,989 项全部通过**（较 `v1.5.6` 新增 21 项）；`integrations/` 零改动，公开文件零私有路径/本机绝对路径/本地端口，`git ls-files resource` 为 0；
  - 开发侧完整构建：单路 `VITEST_MAX_WORKERS=4 npm run package`、三模块独立重建及 5 份 ZIP `unzip -tq` 全绿；Gemini 4 Neon 只读复核追加发现的纯切时段及其撤回光照中断补偿已先红后绿修复；本轮纯逻辑与单测验证，未开服或浏览器。
- **审核结论**：**需返工**（`0 Critical / 1 High / 2 Medium / 3 Low`；对比基线 `44efa56..3dce3fc`；全部阻断项高度收敛于 **2 个业务文件 `src/economy/ledger.ts` 与 `src/time/narrative.ts`** + 对应测试）
  - **双盲子代理签收状态**：
    - 子代理 A（`gpt-6.3-astra` / `xhigh` / `long_context`）：首次调用即**完整交付独立报告**（意见：**需返工**，报 0 Critical / 2 High / 3 Medium / 1 Low；经主管源码核实：确认本轮新引入的 `ledger.ts` 不确定已派发步骤漏终检 `High`、游标持久化前漏置 `confirmedPrefix` `Medium` 与 `narrative.ts` `move()` 提交后 `guard()` 抛错失回执 `Medium` 成立；首笔预约 `persist()` 丢失确认属 P4 既有安全边界、结战瞬时 `Conflict` 与双持久化故障刷新属极窄边界降级为 Low）；
    - 子代理 B（`gemini-4-neon` / `xhigh` / `long_context`）：首次调用即**完整交付独立报告**（意见：**通过**，报 0 Critical / 0 High / 0 Medium / 2 Low；补充发现 `ledger.ts:1012-1016` `confirmedPrefix === 0` 提前返回漏调 `deliverReversal()` 及 `archives.ts` 诊断视图未感知 `rollbackLimit`）。
  - **审查主管单路全量门禁与已闭环项**：`npm run validate:content`（1,304 CRB + 224 APG / 208 译名）、`npm run validate:extensions`、`npm run validate:creatures`（173 核心生物）、`npx tsc --noEmit`、`VITEST_MAX_WORKERS=4 npm test`（120 文件 / 3,989 项）、全部 5 份构建与 ZIP `unzip -tq` 全绿；清单对齐 `1.5.7`（保留 `1.5.6` 等兼容），`integrations/` 零改动，diff 零私有痕迹，`git ls-files resource` 为 0。`P18.5A-R2-H2`、`R2-M1`、`R2-M3`（常规路径）、`R2-M4`、`R2-L1`、`R2-L2` 均已闭环。
  - **分级问题清单（全部阻断项严格收敛于 `src/economy/ledger.ts` 与 `src/time/narrative.ts` 两文件）**：
    - **High（1 项，阻断）**：
      1. **`P18.5A-R3-H1`（`v1.5.7` 引入回归：`apply()` 已派发但首次探测未落地的不确定步骤被排除在最终 `verify(s, false)` 核账之外，延迟落地可致脏数据与 `undone` 并存）** — `src/economy/ledger.ts:1020-1051`：当 `confirmedPrefix === undefined` 且 `apply(e, n, false)` 抛错/超时，若首次 `landed(e, n, false)` 返回 `false`，第 1025 行 `limit = n` 将步骤 `n` 排除在 `affected` 外；若原写入在保存 `undoing` 异步期间延迟落地，第 1049 行 `for (const s of affected) verify(s, false)` 不复核步骤 `n` 直接置 `e.phase = "undone"`。**修复**：区分确定未派发前缀（`confirmedPrefix !== undefined`）与已派发不确定步骤 `n`，对后者在结束补偿写 `undone` 前必须复查 `!landed(e, n, false)` 且 `verify(e.steps[n], false)`，异常则保留待恢复；补延迟落地回归。
    - **Medium（2 项，阻断）**：
      1. **`P18.5A-R3-M1`（`ledger.ts` 游标保存前未设 `confirmedPrefix = e.cursor` 仍可能误探未派发步骤，且 `confirmedPrefix === 0` 提前返回漏调 `deliverReversal()`）** — `src/economy/ledger.ts:943-947, 1012-1016`：① `apply(e, index, false)` 成功并 `e.cursor++` 后，下一步尚未派发，若第 946 行 `persist(doc, log)` 丢确认且下一步目标被外部修改，因 `confirmedPrefix` 为 `undefined` 将误对下一步执行 `verify(e.steps[n], false)` 卡死；在 `await persist(doc, log)` 前置 `confirmedPrefix = e.cursor` 即可闭环；② 第 1012-1016 行 `confirmedPrefix === 0` 释放预约前补充 `await deliverReversal(doc, log, e)`，防止常驻商店订单首步前冲突令玩家端滞留 `pending`。补两路回归。
      2. **`P18.5A-R3-M2`（`narrative.ts` `move()` 在 `game.time.advance()` 已确认提交后仍调用 `guard()`，遇开战/切模式误抛 `Blocked` 导致时间与光照已改却丢失或保留陈旧 `last` 回执）** — `src/time/narrative.ts:58-63, 79-97, 136`：第 60 行 `guard()` 位于 `await game.time.advance()` 之后，时钟提交成功且已获匹配 `nonce` 的 `proof` 后若开战或切严格模式会误抛 `Blocked`，致使已提交跳时无撤回回执（或反向撤回后残留旧 `last`）。**修复**：将 `guard()` 限制在写入前校验，推进完成后仅校验 `proof` 与 `game.time.worldTime === to`（及 `writerEpoch()`），已确认提交则正常返回 `proof` 并更新/清除 `last`；补回归。
    - **Low（3 项，非阻断建议顺手收口）**：
      1. **`P18.5A-R3-L1`** — `src/lab/archives.ts:505-510`：GM 交接诊断视图参考 `r.rollbackLimit`，避免中断回滚时将未执行后缀显示为「已撤回」。
      2. **`P18.5A-R3-L2`** — `src/ux/requests.ts:58-62, 88-115`：结战代次写入在途窗口内玩家发出的新申请在写入成功路径可能触发瞬时 `Conflict`（重试可通），以及世界设置与 `localStorage` 双失效刷新边界。
      3. **`P18.5A-R3-L3`** — `docs/archive/p18.5a-core-ux-data-acceptance.md`：精确表述 `library.ts` 覆写回退为省略 `bindings` 内 `rank` 字段（`registry.ts` 仍要求法术覆写带 `bindings`）。

---

### [需返工] v1.5.6 · P18.5A-CoreUXAndData 第一轮双盲审查收口补丁
- **交付版本**：`v1.5.6`（内部开发版，基于 `fd79722`；请用 `git diff fd79722..HEAD` 核验）
- **本轮返工范围（闭环 `v1.5.5` 双盲审查全部 5 High + 8 Medium + 5 Low 及复核追加边界）**：
  - `P18.5A-H1`（High）：`src/ux/vitals.ts` 死亡角色拦截生命直改与加临时生命（仅走生存面板 `revive`），先 `sealDeath()` 再判定 `stable`（死亡或流血强制 `stable = false`），允许超上限生命减血回调；
  - `P18.5A-H2`（High）：`src/ux/exploration.ts`、`src/ux/vitals.ts`、`src/depth/party.ts` 无消耗/无效果操作（`steps.length === 0`）不写入可撤回账本，彻底解除全角色卡「撤回生命 / 探索」与「撤回扎营」阻塞；
  - `P18.5A-H3`（High）：`src/ux/exploration.ts`、`src/spells/cast.ts` 脱战医疗术 `heal` 复用战内净化投影，消耗、生命与属性伤/折磨/异常计时净化可一并撤回；
  - `P18.5A-H4`（High）：`src/depth/party.ts`、`src/depth/health.ts` 扎营推进 8 小时对受影响非参与者到期角色同步执行 `requireSafeParty()` 危险检查并在预览如实展示实际 HP 变化；
  - `P18.5A-H5`（High）：`src/time/narrative.ts` 叙事跳时前预检 `(from, to]` 区间内到期折磨、负向等级豁免与危险属性增益节点，有风险时明确拦停提示走严格模式；
  - `P18.5A-M1`～`M8`（Medium）：`manual.ts` 接入 `showInMode()`/`playMode` 并统一脱战检定口径；`ledger.ts` 对含 `care`/`ability` 的 `"routine"` 补齐 `requireDirector()` 与副 GM 隔离；`wounds.ts` 白名单隔离 `loot`/`hazard` 非生物类型；`exploration.ts`/`content/panel.ts`/`requests.ts` 引入遭遇代次校验并修复写入失败防新请求误拒；`vitals.ts` 写前在 `validateStep()` 复核完整初始 `revision`；`spells/profile.ts` 缺 `flatManeuver` 失敏战技抛 `MissingDefense`；`narrative.ts`/`controls.ts` 纯切时段覆盖随跳时解除且撤回对称恢复场景暗度；`library.ts` 仅按满足当前过滤条件的绑定参与排序；
  - `P18.5A-L1`～`L5`（Low）：全队点名动态分支、检定名本地化、`canEditProfile()` 遍历全部遭遇、PC 自建卡与 `classUsage` 边界提示、时钟与探索测试补强；系统与导出助手对齐 `1.5.6`（保留 `1.5.5` 等兼容白名单，`integrations/` 零改动），新增 `docs/releases/RELEASE_NOTES_v1.5.6.md`。
- **验证结果**：
  - 独立门禁校验（自动调度官复跑）：`npm run validate:content`（1,304 CRB + `pf1-reborn-apg` 224 文档/208 译名）、`npm run validate:creatures`（6 示例 + 173 核心生物 / 359 用途 / 25 变体 / OGL §15）、`VITEST_MAX_WORKERS=4 npm test` 120 个测试文件、**3,968 项全部通过**（较 `v1.5.5` 新增 39 项）；`integrations/` 零改动，公开文件零私有路径/本机绝对路径/本地端口，`git ls-files resource` 为 0；
  - 开发侧完整构建与实机：单路 `VITEST_MAX_WORKERS=4 npm run package`、三模块独立重建及 5 份 ZIP `unzip -tq` 全绿；Gemini 4 Neon 独立只读复核追加发现的遭遇代次写入失败问题已先红后绿修复；14.360 无头双端复验手填检定、医疗术与无消耗后撤回、死亡保护、时段光照、危险跳时、未参营 NPC 扣血预览与撤回、跨遭遇申请失效全部通过，零浏览器异常与 404，已停服清场。
- **审核结论**：**需返工**（`0 Critical / 2 High / 4 Medium / 2 Low`；对比基线 `fd79722..eb48f26`）
  - **双盲子代理签收状态**：
    - 子代理 A（`gpt-6.3-astra` / `xhigh` / `long_context`）：首次调用即**完整交付独立报告**（意见：**需返工**，报 0 Critical / 2 High / 4 Medium / 1 Low；全部 7 项经主管源码核实成立，其中 `narrative.ts` 两项场景光照缺陷合并归入 `P18.5A-R2-M2`）；
    - 子代理 B（`gemini-4-neon` / `xhigh` / `long_context`）：首次调用即**完整交付独立报告**（意见：**需返工**，报 0 Critical / 0 High / 2 Medium / 1 Low；全部 3 项经主管源码核实成立，与子代理 A 互补检出已死亡角色残留计时器/折磨致扎营与叙事跳时双死锁回归及 `library.ts` `ranked` 排序绑定遗漏）。
  - **审查主管单路全量门禁与已闭环项**：`npm run validate:content`（1,304 CRB + 224 APG / 208 译名）、`npm run validate:extensions`、`npm run validate:creatures`（173 核心生物）、`npx tsc --noEmit`、`VITEST_MAX_WORKERS=4 npm test`（120 文件 / 3,968 项）、全部 5 份构建与 ZIP `unzip -tq` 全绿；清单对齐 `1.5.6`（保留 `1.5.5` 等历史白名单），`integrations/` 零改动，diff 零私有路径/本地端口/个人邮箱，`git ls-files resource` 为 0。`P18.5A-H2`、`H3` 净化主体、`M1`、`M2`、`M3`、`M6`、`L1`～`L5` 均已闭环。
  - **分级问题清单（均经主管逐条源码核实）**：
    - **High（2 项，阻断）**：
      1. **`P18.5A-R2-H1`（首步写入前 `validateStep()` 触发冲突时，`undoInTurn()` 仍对未执行步骤做 `verify(s, false)`，并发改动 HP/临时 HP 会使账本永久卡死在 `phase: "applying"`）** — `src/economy/ledger.ts:922-959, 999-1033`、`src/ux/vitals.ts:59-67`：`commitInTurn()` 持久化预约 `cursor: 0` 后、调用 `apply(e, 0, false)` 前执行 `validate()`；若角色 HP 在预约期间被并发修改，`validateStep(0)` 抛 `Conflict` 后进入 `undoInTurn(e.id)`，第 1019 行对步骤 0 执行 `verify(s, false)` 因现值 ≠ `before` 再次失败抛 `Uncertain`，将 `phase: "applying"` 留在账本顶阻断全服所有后续 `ensureSettled()` / `commitInTurn()` 操作（多步医疗事务部分落地后目标变动同理）。**修复**：明确区分确定未调用 `apply()` 的首步失败（直接将预约置为 `undone` 持久化释放，不走 `verify(s, false)`）与已执行前缀补偿（仅校验并回滚已落地前缀 `0..n-1`，不因未执行后缀的外部变更卡死）；补真实并发修改 `hp.value` 与多步中断回归。
      2. **`P18.5A-R2-H2`（`requireSafeSkip()` 仅遍历世界 `game.actors` 并跳过 `a.isToken`，叙事跳时遗漏非链接场景 NPC 棋子的独立世界时间折磨/负级豁免）** — `src/depth/health.ts:82-92`、`src/depth/service.ts:28-49`：系统允许战斗中给非链接 NPC 棋子添加独立世界时间折磨，结束战斗保留在场景上后，叙事跳时完全跳过 `a.isToken`，导致世界时间跨过其截止时间直接变成 `expired` 丢失应发豁免。**修复**：将各场景（含活动场景）非链接棋子的独立 Actor（按 UUID 去重）纳入 `requireSafeSkip()` 检查范围，并补非链接棋子跳时回归。
    - **Medium（4 项，阻断）**：
      1. **`P18.5A-R2-M1`（`H4`/`H5` 回归：已死亡角色残留计时器/折磨/负级豁免导致扎营与叙事跳时双死锁）** — `src/depth/party.ts:131-139`、`src/depth/health.ts:45-93`：① 队友或世界 NPC 阵亡后仍残留 8 小时内到期计时器（即使与体质无关）时，`campPlan()` 无条件对其调用 `requireSafeParty([a], to)`，触发 `unsafeRest(v, "dead")` 死锁存活队友过夜长休并弹出「请取消勾选该角色」误导提示；② `requireSafeSkip()` 未跳过 `healthState(a) === "dead"`，阵亡角色残留属性增益/折磨/负级豁免阻断全部叙事跳时（与 `depth/rules.ts:139` `requiresLife` 及 `depth/service.ts:52,57,99` 冲突）。**修复**：`campPlan()` 对已死亡非参与者直接清理到期计时器不走 `requireSafeParty`（存活非参与者走专门风险提示）；`requireSafeSkip()` 跳过 `healthState(a) === "dead"`；补已死亡角色残留计时/折磨回归。
      2. **`P18.5A-R2-M2`（叙事光照覆盖经其他时间推进后残留过时暗度，且 `skip()` 场景写入与写后 `guard()` 位于 `try` 外致中断无法补偿）** — `src/time/narrative.ts:26-29, 64-97, 124-128`：① 纯切正午后若经战斗轮次/扎营/严格模式推进世界时间，`overlay.at !== from` 使 `lightFor()` 返回空，下次探索跳时保留正午暗度 `0` 而标签显示夜晚；② `skip()` 先执行 `await scenePhase()` 再进入 `try`，若异步写入期间开战导致 `scenePhase()` 内部 `guard()` 抛 `Blocked`，场景暗度与标记已被修改却不回滚且旧撤回凭据失效。**修复**：让 `lightFor()` 安全识别系统持有的过期覆盖（保持 `darknessLock`/外部编辑保护）并在 `skip()` 将 `scenePhase()` 纳入统一异常恢复；补回归。
      3. **`P18.5A-R2-M3`（遭遇代次持久化失败时，降级失效集合仅驻留当前 GM 内存且失败回调无差别误拒结战后新申请）** — `src/ux/requests.ts:10-15, 43-52, 62-89`：写 `encounterEpoch` 失败时，`expired`（`WeakSet`）在 GM 刷新客户端后清空致 5 分钟内旧请求复活，且第 77–80 行遍历 `game.messages` 无差别将结战后刚提交的新探索/职业池消息也加入 `expired`。**修复**：按写入失败发生前的时间/快照边界仅标记旧请求并持久化或强制重试恢复 `encounterEpoch` 同步，避免刷新复活旧单与误杀新单；补回归。
      4. **`P18.5A-R2-M4`（流血与稳定并存仍可经生存面板 `adjust bleed` 产生且非 HP 快捷编辑不校正）** — `src/depth/rules.ts:167-175`、`src/ux/vitals.ts:39-48`：`applyTreatment()` 调整 `bleed` 加流血时未清 `s.stable = false`，且 `vitals.ts` 在修改 `temp`/`nonlethal` 时不校正既有 `bleed > 0 && stable` 矛盾态。**修复**：在 `applyTreatment()` 施加/增加 `bleed > 0` 时统一清除 `s.stable = false`，并在 `vitals.ts` 统一维护非死亡流血不得为 `stable` 的不变量；补回归。
    - **Low（2 项，建议一并收口）**：
      1. **`P18.5A-R2-L1`** — `src/library.ts:83-85`：`itemOrder()` 过滤 `bindings` 补齐 `(!ranked || ("rank" in b && !!b.rank))` 及省略 `bindings` 的扩展展示覆写回退 `entry.bindings`，消除无筛选热门排名并列时与 `searchCatalog` 的破平差异。
      2. **`P18.5A-R2-L2`** — `tests/table-depth.test.mjs:54-65, 272-297`：增加 `update()` 自动递增 `_stats.modifiedTime` 的生命成功写入与撤回回归用例，真实验证 M5 写后不因自身修改时间递增误报 `Conflict`。

---

### [需返工] v1.5.5 · P18.5A-CoreUXAndData（脱战自由探索三态 + PC 自主权限与面板拆分 + 叙事/模拟时间切换 + 结构化档案与多分支技能 + 全库自然排序与分类合集目录）
- **交付版本**：`v1.5.5`（内部开发版，基于 `412a636`；请用 `git diff 412a636..HEAD` 核验）
- **本轮核心范围**：
  - **脱战自由探索模式三态重构**：新增 `src/hud/free.ts`、`src/ux/exploration.ts` 并贯通 HUD/动作条/施法/魔杖卷轴/职业能力，明确拆分脱战自由探索（默认不卡回合动作经济）、战内本人回合与战内等待他人回合三态；
  - **PC 自主权限与面板拆分**：新增 `src/character/birth.ts`、`src/ux/requests.ts`、`src/ux/vitals.ts`、`src/depth/camp*.ts`，向 PC 开放 1 级建卡向导（默认自动核验落盘、禁用/特批或 GM 人工开关转批复）；拆分 GM 全队点名监控面板与 PC 可发起「扎营/长休」申请面板；新增「PC 生命值编辑权限」三档策略（允许直改/需 GM 批复/仅 GM，走指定 GM 账本可撤回）；
  - **轻量化叙事 vs 严格化模拟时间模式切换**：新增 `src/time/narrative.ts`、`src/time/controls.ts` 并联动团规预设，轻量化叙事模式（默认）绝不随现实时间自动走表，提供探索 +10m / 跳黄昏入夜黎明 / 纯切时段 / 一键过夜长休与一步撤回，严格化模拟保留秒级推进与全套结算；
  - **结构化档案、伤势阈值与动态多子项技能**：新增 `src/character/{languages.json,profile.ts,profile-panel.ts,branches.ts,branches-card.ts,branches-ui.ts}`、`src/depth/wounds.ts`，补齐 68 种预制语言+自定义+名额、武器/护甲熟练、结构化感官、5 速+飞行机动性、措手不及 CMD、阵营/信仰/性别/年龄/身高/体重/背景/笔记、Unchained PC/NPC 独立伤势阈值开关、以及动态多子项工艺/专业/表演技能（移除硬编码三子项且平滑兼容旧档）；
  - **检索串类根治、全库默认自然排序与分类合集目录**：新增 `src/content/{natural.ts,ordering.ts}`，修复 `quick.ts` `spellFilter` 串类，拆分专长/特征/职业/种族特性，全库按环位/CR→英文原名→罗马/阿拉伯自然数字默认排序，`pf1-reborn.content` 分类整理并保持既有 `contentId`/`docId`/Babele/迁移 100% 兼容；同步更新 `docs/FEATURE_INDEX.md`、`docs/MODDING.md`/`.en.md`、`README`/`.en.md` 及验收/边界/发布文档。
- **验证结果**：
  - 独立门禁校验（自动调度官复跑）：`npm run validate:content`（1,304 CRB + `pf1-reborn-apg` 224 文档/208 译名）、`npm run validate:creatures`（6 示例 + 173 核心生物 / 359 用途 / 25 变体 / OGL §15）、`VITEST_MAX_WORKERS=4 npm test` 120 个测试文件、**3,929 项全部通过**（较 `v1.5.4` 新增 6 文件 / 83 项）；`integrations/` 零改动，公开文件零私有路径/本机绝对路径/本机端口，`git ls-files resource` 为 0；
  - 开发侧完整构建与实机：单路 `VITEST_MAX_WORKERS=4 npm run package`、三模块独立重建及 5 份 ZIP `unzip -tq` 全绿；Gemini 4 Neon 独立复核指出的 2 High / 4 Medium 已全部修正；隔离 14.360 GM/PC 无头双端实测最终轮零浏览器异常、零 404，完整覆盖三态切换、职业池、施法/药水撤回、HP 三档、伤势阈值、建卡与多分支技能、档案、跳时/光照/扎营恢复与打断，已停服清场。
- **审核结论**：**需返工**（`0 Critical / 5 High / 8 Medium / 5 Low`；对比基线 `412a636..273038c`）
  - **双盲子代理签收状态**：
    - 子代理 A（`gpt-6.3-astra` / `xhigh` / `long_context`）：首次调用即**完整交付独立报告**（意见：**需返工**，列出 0 Critical / 3 High / 11 Medium / 1 Low；经主管逐条源码核实，确认 3 High + 6 Medium 成立；其中非活动跨场景战斗锁 `playMode` 为配合 `ledger.ts` 世界级遭遇锁的保守设计、自建卡不自动嵌 `class` 物品及 `classUsage` 与既有向导/职业池设计一致、动态分支点名与子代理 B 共同命中归为 Low 建议）；
    - 子代理 B（`gemini-4-neon` / `xhigh` / `long_context`）：首次调用即**完整交付独立报告**（意见：**需返工**，报 0 Critical / 2 High / 3 Medium / 3 Low，全部 8 项均经主管源码核实成立，并与子代理 A 独立共同命中 0 环戏法空账目阻塞撤回、手填技能 `manualRoll` 绕过三态与动态分支点名缺口）。
  - **审查主管单路全量门禁与合规复核**：`npm run validate:content`（1,304 CRB + 224 APG / 208 译名）、`npm run validate:extensions`、`npm run validate:creatures`（173 核心生物）、`npx tsc --noEmit`、`VITEST_MAX_WORKERS=4 npm test`（120 文件 / 3,929 项）、`npm run build`、`npm run build:exporter`、`npm run build:sample`、`npm run build:creatures`、`npm run build:apg` 及全部 5 份 ZIP `unzip -tq` 全绿；清单对齐 `1.5.5`（保留 `1.5.4` 兼容），`integrations/` 零改动，公开文件零私有路径/本地端口/个人邮箱，`git ls-files resource` 为 0。PC 1 级建卡所有权与重算防提权、`protectedPath` 隔离、结构化 68 语言/熟练/感官/5 速/档案零 XSS、`quick.ts` `spellFilter` 防串类、自然序排序及原生目录编包均核验通过。
  - **分级问题清单（均经主管逐条源码核实）**：
    - **High（5 项，阻断）**：
      1. **`P18.5A-H1`（死亡角色可通过 `vitals.ts` 直接加血/加临时生命，并产生 `dead: true` 与 `stable: true` 并存、流血误稳及超上限无法回调的非法状态）** — `src/ux/vitals.ts:27-45`：`plan()` 未拦 `healthState(a) === "dead"`（`hpPermission = "direct"` 或 GM 入口可给死尸加至正血或加临时生命）；第 42 行在 `sealDeath()` 之前置 `stable = next < 0 && next > current` 且未在死亡或 `bleed > 0` 时清 `stable`；第 30 行 `value > max` 在当前 `hp.value > hp.max` 时拒绝向安全上限回调的减血。**修复**：对已死亡角色拦截直改/临时生命（仅走生存面板 `revive`）；先执行 `sealDeath()` 再判定 `stable`（死亡或 `bleed > 0` 强制 `stable = false`）；`hp` 上界允许 `value <= max || value < before`；补完整状态机单测。
      2. **`P18.5A-H2`（双模型共同命中：脱战施放无计时/无治疗的 0 环戏法或无限次能力写入 `steps: []` 空账目，锁死全角色卡「撤回生命 / 探索」与「撤回扎营」）** — `src/ux/exploration.ts:88-89, 114-121, 155-183`、`src/ux/vitals.ts:87-92`、`src/depth/party.ts:161-166`：`detect-magic` 等 0 环手裁戏法与 `uses === 0` 随意能力 `steps` 为空仍 `commit("routine", ...)`，压入栈顶导致 `vitals.ts:89-90` 对全部角色报 `Conflict` 且阻断 `undoCamp()`。**修复**：当 `steps.length === 0` 时不向可撤回账本写入空条目（玩家审批请求改用轻量已处理标记防重放），并补回归。
      3. **`P18.5A-H3`（脱战施放医疗术 `heal` 仅恢复 HP，遗漏已实现的属性伤害/折磨/异常计时净化且无手裁提示）** — `src/ux/exploration.ts:125-132, 169-178`、`src/spells/automatic.ts:126-131`、`src/spells/cast.ts:513-530`：探索分支将 `heal` 落入通用 `changeHP()`，支付了法术位却跳过战内已实现的净化步骤。**修复**：复用战内 `heal` 净化投影在同一可撤回事务中一并处理属性伤害、折磨、异常计时与体质联动（或未接通前明确转手裁），并补回归。
      4. **`P18.5A-H4`（扎营推进 8 小时结算未参加角色的到期体质增益扣血，但未对受影响非参与者执行危险到期检查与生命变化提示）** — `src/depth/camp.ts:73-78`、`src/depth/party.ts:127-141`：`campPreview()` 仅对参加者调 `requireSafeParty()`，而 `campPlan()` 遍历其他世界角色并调 `syncTimerCon()` 扣血，可使非参与者陷入濒死/死亡且摘要仅写「仅移除到期效果」。**修复**：对所有受该 8 小时推进影响的到期角色一并执行 `requireSafeParty()`（含危险拦截）并在 GM 摘要展示实际 HP 变化；补回归。
      5. **`P18.5A-H5`（叙事跳时直接推进 `worldTime` 而不预检区间内到期折磨/负向等级豁免与危险体质 Buff，可静默跳过应发豁免窗口）** — `src/time/narrative.ts:70-99`、`src/depth/rules.ts:118-126`、`src/depth/health.ts:49-73`：`narrative()` 直接 `move(from, to)`，跨过按分钟毒素/疾病截止时间后 `afflictionStatus()` 直接返回 `expired`，应发豁免永久消失。**修复**：跳时前检测 `(from, to]` 内受影响角色的到期折磨、负向等级豁免及危险属性增益到期节点，存在风险时拦截提示走严格模式或先处理节点，普通无风险跳时保持轻量直通；补回归。
    - **Medium（8 项，阻断）**：
      1. **`P18.5A-M1`（双模型共同命中：手填/迁移角色技能按钮 `manualRoll` 未接入三态 `playMode` 隔离且脱战加值口径分裂）** — `src/character/manual.ts:68-88, 90-115`：`manualRoll` 未调 `showInMode()` 且 `roll()` 未校验 `playMode(a) === "waiting"`，战斗等待他人回合仍可投骰；且玩家点 `manualRoll` 返回 `modifier: 0` 与同卡探索检定（含 `skillModifier()`）结果分裂。**修复**：接入 `showInMode()` 与 `playMode` 拦截，非 GM 脱战统一走探索检定口径并补回归。
      2. **`P18.5A-M2`（`ledger.ts` 对含 `care`/`ability` 的 `"routine"` 账目遗漏 `requireDirector()` 与副 GM 隔离校验）** — `src/economy/ledger.ts:169-173, 631-642`：`assertNative()` 与 `ledgerBook()` 未将含 `care`/`ability` 的 `"routine"` 纳入 `requireDirector()` 与 `ASSISTANT: "NONE"` 校验。**修复**：对齐 `depth`/`camp` 口径将 `"routine"`（或含 `care`/`ability` 步骤）纳入 `director` 守卫并补单测。
      3. **`P18.5A-M3`（`woundMode(a)` 未隔离 `loot`/`hazard` 非生物类型，开启 `woundsPC` 时误作用于战利品与危害）** — `src/depth/wounds.ts:8-20`、`src/summaries.ts:127`：将 `a.type === "npc" ? "woundsNPC" : "woundsPC"` 收紧为白名单（仅 `character` → `woundsPC`、`npc` → `woundsNPC`，其余返回 `0`）并补单测。
      4. **`P18.5A-M4`（自由探索与职业池请求未绑定遭遇代次，跨过一场完整战斗恢复脱战后旧请求仍可被批准）** — `src/ux/exploration.ts:61-66, 136-149`、`src/content/panel.ts:58-89`：引入遭遇代次计数（开战/结战递增）并纳入请求 `revision` 校验，使跨战斗旧请求自动失效；补回归。
      5. **`P18.5A-M5`（`vitals.ts` `settleHealth()` 落账前 `validateStep()` 未复核 `hp.max`、文档修改时间及战斗回合）** — `src/ux/vitals.ts:20-21, 47-63`：首次写入前在 `validateStep()` 复查完整初始 `revision(a)`（写前对比、写后验证预期结果与权限/战斗上下文）杜绝并发上限变更或切回合漏检；补回归。
      6. **`P18.5A-M6`（手填角色缺措手不及 CMD `flatManeuver === null` 时，失敏战技静默沿用普通 CMD 自动结算）** — `src/spells/profile.ts:90-103`、`src/depth/wounds.ts:47-52`：`facts.lostDex && facts.mode === "maneuver"` 且 `flatManeuver == null` 时应抛 `LabError("MissingDefense")`（与常规失敏 AC 一致），不静默沿用普通 CMD；补回归。
      7. **`P18.5A-M7`（纯切时段照明覆盖后接续探索跳时，时间标签回退现实钟但场景暗度仍锁在旧覆盖值且原照明撤回记录被覆盖）** — `src/time/narrative.ts:19-30, 88-99`、`src/time/controls.ts:57-70`：统一照明覆盖与跳时语义（推进时间使覆盖失效时同步恢复目标时段或先前暗度并在跳时回执记录可对称撤回，避免标签与暗度脱节）；补回归。
      8. **`P18.5A-M8`（旧资料库仅按环级筛选时排序未过滤绑定，跨职业低环法术排在同环字母序之前）** — `src/library.ts:77-84, 111-115, 133-139`：在 `itemOrder()` 中仅保留满足当前 `book`/`level` 过滤条件的绑定再传给 `catalogOrder()`，与新检索排序完全对齐；补回归。
    - **Low（5 项，建议顺手收口）**：
      1. **`P18.5A-L1`（双模型共同命中）** — `src/depth/party-panel.ts:212-226`、`src/depth/party.ts:34-45, 72-76`：全队点名下拉与 `partyCheck()` 仅支持 35 项核心基键，对新建角色的 `craft:*`/`perform:*`/`profession:*` 分支返回未受训或「需手裁」，建议动态聚合队伍已有分支或明示分支走单卡检定。
      2. **`P18.5A-L2`** — `src/ux/exploration.ts:192-199, 207`：`checkValue()` 对属性、豁免、先攻与无 `row.name` 手填分支返回未本地化原始键名（如 `fort`/`str`/`perform:stage`），建议复用 `checkOptions()` 本地化名称。
      3. **`P18.5A-L3`** — `src/character/profile-panel.ts:18-23`：`canEditProfile()` 改为遍历 `[...game.combats ?? []]` 检查其他已开战遭遇的隐藏棋子，与 `party.ts`/`exploration.ts` 一致。
      4. **`P18.5A-L4`** — `src/character/birth.ts:146-155`、`src/content/panel.ts:70-135`：PC 自建 1 级卡（同 GM 原向导）未自动嵌入 `class` 物品，且职业池脱战消费走既有 `classUsage` 未并入 `vitals.ts`「撤回生命 / 探索」按钮（可明确提示或后续统一）。
      5. **`P18.5A-L5`** — `tests/p18-clock.test.mjs:8-20`、`tests/p18-hud-mode.test.mjs:27`：时钟测试 Hook 模拟器改支持多回调并按 ID 注销，设备探索测试补真实 `explore()` 扣减/撤回断言。

---

### [已验收封板] v1.5.4 · P18A-ExpansionFoundationAndAPG 特批单文件极窄收口补丁
- **交付版本**：`v1.5.4`（基于 `eac7b6b`；请用 `git diff eac7b6b..HEAD` 核验；业务源码严格仅改 `src/governance/registry.ts` + `src/exchange/contract.ts`，`schema.ts`/`integrations/`/`tools/` 零改动）
- **特批 5 项闭环范围**：
  - `P18A-R3-M1`（Medium）：`src/governance/registry.ts` `currentEntry()` 的 `shadows` 回调增加 `!(other.type === "spell" && !byDoc.has(other.docId))`，杜绝尚未取得原包定义的待定法术覆写遮蔽其他合法同名法术；
  - `P18A-R3-M2`（Medium）：`src/governance/registry.ts` `classEntries()` 通过二级 `WeakMap` 缓存稳定冻结展示视图（仅覆写 `en`/`cn`，保留原所有者 `sourcePack`/`archetype`/`classOption`/`prerequisites`/`docId` 并于 `displayOrigins` 注册解包），确保升级向导双语展示与检索覆写名且兼容 `wizard` `live.has`、`selection()` 与 `guards`；
  - `P18A-R3-L1`～`L3`（Low）：`currentEntry()` 解包后显式校验扩展条目仍在 `registered.get(row.contentId)` 中使已注销旧视图失效；`registerContentPack()` `conflicts` 扩大覆盖早到覆写与原所有者的 `type`/`bindings`/`action` 冲突（仅拒绝覆写包不反拒原包）；`extension()` 在 `display.prerequisites === undefined` 时回退同 ID 可读/未禁原命名空间所有者的 `prerequisites`；
  - 版本对齐 `1.5.4`（`contract.ts` 保留 `1.5.3` 及历史兼容；`pf1-reborn-apg` 维持 `1.0.0` + `minimum: "1.5.2"`，样板 `1.0.0`、核心生物 `1.1.0` + `minimum: "1.4.30"` 及哈希基线未动），新增 `docs/releases/RELEASE_NOTES_v1.5.4.md` 并追加验收记录。
- **验证结果**：
  - 独立门禁校验（自动调度官复跑）：`npm run validate:content`（1,304 CRB + `pf1-reborn-apg` 224 文档/208 译名）、`npm run validate:creatures`（6 示例 + 173 核心生物 / 359 用途 / 25 变体 / OGL §15）、`VITEST_MAX_WORKERS=4 npm test` 114 个测试文件、**3,846 项全部通过**（较 `v1.5.3` 新增 9 项）；`src/` 严格仅改 `registry.ts` + `contract.ts`，`integrations/` 与 `tools/` 零改动，`git ls-files resource` 为 0；
  - 开发侧完整构建：单路 `VITEST_MAX_WORKERS=4 npm run package`、三模块独立重建及 5 份 ZIP `unzip -tq` 全绿；Gemini 4 Neon 独立只读复核 `0/0/0/0` 通过；纯逻辑与单测验证，未开服或浏览器。
- **审核结论**：**通过（已验收封板）**（`0 Critical / 0 High / 0 Medium / 2 Low`；对比基线 `eac7b6b..ae79938`；**`P18A-ExpansionFoundationAndAPG`（`v1.5.4` + `pf1-reborn-apg 1.0.0`）正式验收封板**）
  - **双盲子代理签收状态**：
    - 子代理 A（`gpt-6.3-astra` / `xhigh` / `long_context`）：首次调用即**完整交付独立报告**（确认 `0 Critical / 0 High / 0 Medium / 2 Low`，单业务文件范围、版本白名单与特批 5 项核心逻辑全部落实；仅提 2 项非阻断 Low 细节备忘）；
    - 子代理 B（`gemini-4-neon` / `xhigh` / `long_context`）：因会话重启中断后第 1 次补调**完整交付独立报告**（意见：**通过**，`0 Critical / 0 High / 0 Medium / 0 Low`，逐项核验单文件范围、版本一致与 5 项收口点及新增 9 项测试全部闭环）。
  - **审查主管单路全量门禁与边界复核**：`npm run validate:content`（1,304 CRB + 224 APG / 208 译名）、`npm run validate:extensions`、`npm run validate:creatures`（6 示例 + 173 核心生物 / 359 用途 / 25 变体 / OGL §15）、`npx tsc --noEmit`、`VITEST_MAX_WORKERS=4 npm test`（114 文件 / **3,846 项**全绿）、`npm run build`（0 告警）、`npm run build:exporter`、`npm run build:sample`、`npm run build:creatures`、`npm run build:apg` 与全部 5 份 ZIP `unzip -tq` 全绿；`src/` 严格仅改 `src/governance/registry.ts` + `src/exchange/contract.ts`，`schema.ts`/`integrations/`/`tools/` 零改动，清单对齐 `1.5.4`（保留 `1.5.3` 等兼容白名单，`pf1-reborn-apg` `1.0.0` + `minimum: "1.5.2"`，样板 `1.0.0`，核心生物 `1.1.0` + `minimum: "1.4.30"`），`git ls-files resource` 为 0。
  - **非阻断 Low 备忘（2 项，均不阻断封板）**：
    1. **`P18A-R4-L1`** — `src/governance/registry.ts:84-97, 108-123`：`extension()` 构造继承原所有者 `prerequisites` 的视图时仅在 `displayOrigins` 记了 `display`，后续可一并记录 `owner` 使持有旧视图跨原包注销调用 `currentEntry()` 时亦同步失效（实时调用 `extension()`/`requirement()` 不受影响）。
    2. **`P18A-R4-L2`** — `tests/sdk-content.test.mjs:36-38, 45-63, 290-313`：测试桩 `install()` 可按 `collection` 键替换已有合集并设 `indexed: true`，使重注册场景一并覆盖新合集对象与索引校验。

---

### [需返工] v1.5.3 · P18A-ExpansionFoundationAndAPG 第二轮双盲复审 2 文件收口补丁
- **交付版本**：`v1.5.3`（基于 `a47059e`；请用 `git diff a47059e..HEAD` 核验；业务源码仅修改 `src/governance/registry.ts`、`src/prereq/schema.ts` + `src/exchange/contract.ts`，APG 数据与指纹保持零改动）
- **本轮收口范围（闭环 `v1.5.2` 双盲复审全部 1 High + 3 Medium）**：
  - `P18A-R2-H1`（High）：`src/governance/registry.ts` 区分原所有者（`ownerId === sourcePack`）与同 ID 展示覆写包，省略 `action` 按原所有者继承、原包未到前不暴露未核定施法定义，显式冲突仅拒绝覆写包绝不反向拒绝原包或误撤已有包（覆盖两种加载顺序、多覆写与重载回退）；
  - `P18A-R2-M1`（Medium）：`src/prereq/schema.ts` 将 `casterAlternative` 并入 `validateDependencies()` 依赖边 `refs`，拦截通过高优先级覆写构造的 `casterAlternative` + `features` 混合环；
  - `P18A-R2-M2`（Medium）：`src/governance/registry.ts` 普通展示覆写生效期间 `classEntries()` 保留原职业选项与原有资格要求，仍受权限与禁用约束，注销后恢复原名；
  - `P18A-R2-M3`（Medium）：`src/governance/registry.ts` 阻断 `spec.grants` 冒充非本包命名空间 ID 或本包内其他已登记职业选项 `contentId`；
  - 版本对齐 `1.5.3`（`contract.ts` 保留 `1.5.2` 及历史兼容；`pf1-reborn-apg` 维持 `1.0.0` + `minimum: "1.5.2"`，样板 `1.0.0`、核心生物 `1.1.0` + `minimum: "1.4.30"` 及哈希基线未动），新增 `docs/releases/RELEASE_NOTES_v1.5.3.md` 并追加验收记录。
- **验证结果**：
  - 独立门禁校验（自动调度官复跑）：`npm run validate:content`（1,304 CRB + `pf1-reborn-apg` 224 文档/208 译名）、`npm run validate:creatures`（6 示例 + 173 核心生物 / 359 用途 / 25 变体 / OGL §15）、`VITEST_MAX_WORKERS=4 npm test` 114 个测试文件、**3,837 项全部通过**（较 `v1.5.2` 新增 12 项）；`src/` 严格仅改 `registry.ts`、`prereq/schema.ts` + `contract.ts`，`integrations/` 零改动，`git ls-files resource` 为 0；
  - 开发侧完整构建：单路 `VITEST_MAX_WORKERS=4 npm run package`、三模块独立重建及 5 份 ZIP `unzip -tq` 全绿；Gemini 4 Neon 独立只读复核 `0/0/0/0` 通过；纯逻辑与单测验证，未开服或浏览器。
- **审核结论**：**需返工**（`0 Critical / 0 High / 2 Medium / 3 Low`；对比基线 `a47059e..86d15b3`；全部余项严格收敛在单业务文件 `src/governance/registry.ts` + 对应测试，不动 `schema.ts` 与 APG 数据/指纹）
  - **双盲子代理签收状态**：
    - 子代理 A（`gpt-6.3-astra` / `xhigh` / `long_context`）：首次调用即**完整交付独立报告**（意见：**需返工**，报 0 Critical / 0 High / 2 Medium / 1 Low，全部 3 项经主管源码核实成立）；
    - 子代理 B（`gemini-4-neon` / `xhigh` / `long_context`）：首次调用即**完整交付独立报告**（意见：**通过**，报 0 Critical / 0 High / 0 Medium / 3 Low；其中 `classEntries()` 展示覆写文案未透传至升级向导与子代理 A 独立共同命中，另补充 2 项 `registry.ts` 低级别一致性建议）。
  - **审查主管单路全量门禁与已闭环确认**：`npm run validate:content`（1,304 CRB + 224 APG / 208 译名）、`npm run validate:extensions`、`npm run validate:creatures`（173 核心生物）、`npx tsc --noEmit`、`VITEST_MAX_WORKERS=4 npm test`（114 文件 / 3,837 项）、`npm run build`、`npm run build:exporter`、`npm run build:sample`、`npm run build:creatures`、`npm run build:apg` 与全部 5 份 ZIP `unzip -tq` 全绿；`src/` 严格仅改 `registry.ts`、`prereq/schema.ts` + `contract.ts`，`integrations/` 零改动，`git ls-files resource` 为 0。`P18A-R2-M1`（`casterAlternative` 混合环）与 `P18A-R2-M3`（`spec.grants` 防冒充）已彻底闭环。
  - **分级问题清单（全部收敛在单一业务文件 `src/governance/registry.ts` + `tests/sdk-content.test.mjs`）**：
    - **Medium（2 项，阻断）**：
      1. **`P18A-R3-M1`（未取得原包施法定义的待定扩展法术覆写仍留在 `shadows` 中，经 `currentEntry()` 遮蔽其他合法可施放同名法术）** — `src/governance/registry.ts:115-117, 226-241`：当高优先级展示包 `display` 覆写 `other--mist`（同名 `"Mist"`）且 `replacesPacks: ["base", "other"]`，在 `other` 未加载或注销后，`indexSpell()` 已撤销 `other--mist` 的 `byDoc` 定义，但 `currentEntry()` 判定 `shadows` 同名替换时未排除无 `byDoc` 定义的待定法术覆写，导致 `base--mist` 从 `liveSpells()` 消失。**修复**：在 `currentEntry()` 的 `shadows` 回调中增加 `!(other.type === "spell" && !byDoc.has(other.docId))`，并补三包组合回归测试（未到、注销、重注、禁用恢复）。
      2. **`P18A-R3-M2`（双模型共同命中：同 ID 普通展示覆写生效期间，`classEntries()` 返回原包 `en`/`cn`，升级向导未显示覆写名也无法按新名搜索）** — `src/governance/registry.ts:126-132`（联动 `src/character/wizard.ts:201, 206, 214, 274-277`）：与 `RELEASE_NOTES_v1.5.3.md:6` 及目录/前置提示（`title()`）不一致。**修复**：在 `registry.ts` 中通过按 `(owner, display)` 二级 `WeakMap` 缓存的冻结展示视图（保留原 `sourcePack`/`archetype`/`classOption`/`prerequisites`，仅覆写 `en`/`cn` 并保持对象身份稳定以兼容 `wizard.ts:274-277` 的 `live.has(r)` 及 `selection()`/`guards.ts`），同时在 `displayOrigins` 注册原视图解包；补 `classEntries()` 双语名称/说明/注销恢复与实际 `selection()`/`guards` 回归。
    - **Low（3 项，均在 `src/governance/registry.ts` 内，建议随单文件补丁一并收口）**：
      1. **`P18A-R3-L1`** — `src/governance/registry.ts:105-119`：`currentEntry()` 还原 `displayOrigins` 后，对扩展记录校验当前 `registered.get(row.contentId)?.includes(row)`，避免已注销的旧展示视图在合集对象仍存时误判有效。
      2. **`P18A-R3-L2`** — `src/governance/registry.ts:276-283`：将早到覆写包与原所有者的 `type`/`bindings` 冲突一并纳入 `conflicts`，彻底兑现 `"An earlier overlay cannot veto its owner"`。
      3. **`P18A-R3-L3`** — `src/governance/registry.ts:83-94`：`extension()` 在 `display.prerequisites === undefined` 时同步回退同 ID 原所有者（`r.sourcePack === extensionId(id)`）的 `prerequisites`，覆盖普通扩展专长展示覆写。

---

### [需返工] v1.5.2 · P18A-ExpansionFoundationAndAPG 第一轮双盲审查收口补丁
- **交付版本**：`v1.5.2`（基于 `1e6f434`；请用 `git diff 1e6f434..HEAD` 核验；独立扩展包 `pf1-reborn-apg` 维持 `1.0.0` 且 `minimum: "1.5.2"`）
- **本轮返工与 `aonprd.com` 原文核实校准范围**：
  - **AoN 原文核实校准（按项目唯一权威 `aonprd.com` 保留原值并附链接证据）**：`P18A-H1`（`Guide` APG p.125、`Urban Ranger` p.130、`Mounted Fury` p.79 `Bestial Mount` 替 `uncannyDodge` 与 `improvedUncannyDodge` 均与 AoN 一致）、`P18A-M3`（`Combat Patrol` p.156 直接前置为 `Combat Reflexes, Mobility, BAB +5`）、`P18A-L2`（`Acid Pit` p.204、4 项专长页码及 `Timely Inspiration` p.249 `per five caster levels (maximum +3 bonus)` 均与 AoN 一致）；
  - **`P18A-H2`（校准收口）**：`Versatile Weapon`（APG p.254）移除直接授予增强加值的表述，明确系统只记录所选 DR、不自动加攻伤、争议交 GM 手裁且不冒充官方引文；
  - **`P18A-H3`（High）**：`src/governance/registry.ts` 与 `integrations/pf1-reborn-apg/spells.json` 通用支持可选施法动作（`standard`/`swift`/`immediate`/`full`/`manual`），83 条 APG 法术经 AoN 全量核准（75 标准、2 直觉、1 迅捷、3 整轮、2 长施法，额外修正 `Blood Biography` 与 `Rest Eternal`），支持非本人回合直觉候选与四类动作账目；
  - **`P18A-H4`（High）**：通过通用 `classOption.slot`（`src/character/{keys,rules,specialization,wizard}.ts`、`src/prereq/{schema,selector}.ts`）占用原生选择槽，6 项 APG 游荡者天赋正确消耗本级天赋名额杜绝双倍收益；
  - **`P18A-M1` / `M2` / `M4` / `M5` / `L1`**：`tools/expansion.mjs` 补齐重复 `slug`、自引用、`features` 有向环与非法目标拦截；`src/content/art.ts` 改为先查 `lookupArt()` 支持第三方与样板包图标覆写；`src/prereq/check.ts` 补齐游侠 `wildEmpathy`；明确可重复取得专长（`drop.ts`/描述/边界文档）手动新建记录边界与回归；`Archer`/`Zen Archer` 拆分 `archer-trick-shot`/`zen-trick-shot`；另收口 Gemini 4 Neon 复核发现的同 ID 覆写包先加载误拒问题，同步更新双语 `docs/MODDING.md`/`.en.md`、`docs/releases/RELEASE_NOTES_v1.5.2.md` 与验收/边界记录。
- **验证结果**：
  - 独立门禁校验（自动调度官复跑）：`npm run validate:content`（1,304 CRB + `pf1-reborn-apg` 224 文档/208 译名）、`npm run validate:creatures`（6 示例 + 173 核心生物 / 359 用途 / 25 变体 / OGL §15）、`VITEST_MAX_WORKERS=4 npm test` 114 个测试文件、**3,825 项全部通过**（较 `v1.5.1` 新增 21 项）；公开文件零私有路径/本机绝对路径/本机端口，`git ls-files resource` 为 0；
  - 开发侧完整构建与实机：单路 `VITEST_MAX_WORKERS=4 npm run package`、独立重建生物/样板/APG 及 5 份 ZIP `unzip -tq` 全绿；Gemini 4 Neon 二次只读复核 `0/0/0/0` 通过；两套隔离 14.360 世界双端实测游荡者升级换槽、非本人回合直觉候选及四类动作账目通过，已关浏览器停服清场。
- **审核结论**：**需返工**（`0 Critical / 1 High / 3 Medium / 5 Low`；对比基线 `1e6f434..9e1def2`；全部 4 项阻断项高度收敛在 `src/governance/registry.ts` 与 `src/prereq/schema.ts` 两文件，无需改动 APG 数据与指纹）
  - **双盲子代理签收状态**：
    - 子代理 A（`gpt-6.3-astra` / `xhigh` / `long_context`）：首次调用即**完整交付独立报告**（意见：**需返工**，报 0 Critical / 2 High / 5 Medium / 2 Low；严格遵守 `aonprd.com` 校准口径，独立重算 APG 机械指纹一致，确认 `H2`/`M4`/`M5`/`L1` 与版本边界通过；经主管逐条源码核实，确认本轮 `v1.5.2` 新增或直接耦合的 1 High + 3 Medium 成立，其余属于 P3/P10/P13 既有机制或无重载控制台热重注竞态的 1 High + 2 Medium 仲裁降级为非阻断 Low）；
    - 子代理 B（`gemini-4-neon` / `xhigh` / `long_context`）：首次调用即**完整交付独立报告**（意见：**通过**，`0 Critical / 0 High / 0 Medium / 0 Low`，确认 `H2`～`H4`/`M1`/`M2`/`M4`/`M5`/`L1` 与版本/清单/21 项测试均通过）。
  - **审查主管单路全量门禁与闭环确认**：`npm run validate:content`（1,304 CRB + 224 APG / 208 译名）、`npm run validate:extensions`、`npm run validate:creatures`（6 示例 + 173 核心生物 / 359 用途 / 25 变体 / OGL §15）、`npx tsc --noEmit`、`VITEST_MAX_WORKERS=4 npm test`（114 文件 / 3,825 项）、`npm run build`（0 告警）、`npm run build:exporter`、`npm run build:sample`、`npm run build:creatures`、`npm run build:apg` 与全部 5 份 ZIP `unzip -tq` 全绿；清单对齐 `1.5.2`（`pf1-reborn-apg` `1.0.0` + `minimum: "1.5.2"`，样板 `1.0.0`，核心生物 `1.1.0` + `minimum: "1.4.30"`），diff 零私有路径/本地端口/个人邮箱，`git ls-files resource` 为 0。`P18A-H2`、`P18A-H4` 核心占槽、`P18A-M2`、`P18A-M4`、`P18A-M5`、`P18A-L1` 与 AoN 校准项均已闭环。
  - **分级问题清单（全部阻断项严格收敛于 `src/governance/registry.ts` 与 `src/prereq/schema.ts` + 对应测试，不动 APG 数据与指纹）**：
    - **High（1 项，阻断）**：
      1. **`P18A-R2-H1`（非核心同 ID 扩展法术覆写包省略 `action` 且先于原包加载时，原包后注册抛错失败或覆写包将原动作篡改为 `"standard"`）** — `src/governance/registry.ts:245-246, 283-284`：本轮新增 `!standard && (other.action??"standard")!==(entry.action??"standard")`，当同 ID 展示覆写包（`ownerId !== sourcePack`）省略 `action` 先加载，随后 APG 后加载 `Timely Inspiration`（`action: "immediate"`）时直接抛 `Invalid module ownership, identity or binding` 致整个 APG 224 条注册失败；反之亦未允许覆写包省略 `action` 继承原所有者动作（且第 284 行在覆写包先加载时会永久把覆写包 `byDoc` 的 `rule.action` 写死为 `"standard"`）。**修复**：区分原所有者（`ownerId === sourcePack`）与覆写包；若覆写包省略 `action` 则允许与原所有者并存并在原包到达/解析时继承原所有者 `action`（而非默认 `"standard"`），仅在覆写包显式声明冲突 `action` 时拒绝覆写包（且不得反向拒绝原包）；补两种加载顺序、省略/显式冲突与注销回退单测。
    - **Medium（3 项，阻断）**：
      1. **`P18A-R2-M1`（`validateDependencies()` 未将 `casterAlternative` 加入依赖边 `refs`，本轮新增 `features` 边后可通过高优先级覆写构造绕过环检测的混合环）** — `src/prereq/schema.ts:34-36`：第 34 行仅检查 `casterAlternative` 目标类型，未并入第 36 行 `refs`，与第 29 行注释不符。**修复**：将 `...(p?.casterAlternative ? [p.casterAlternative] : [])` 并入 `refs` 并补混合循环负向单测。
      2. **`P18A-R2-M2`（同 ID 普通展示覆写包生效期间，原职业选项从 `classEntries()` 消失）** — `src/governance/registry.ts:112-117, 182-198`、`tests/expansion.test.mjs:161-176`：如新增测试中的 `OverlaySneak0001`（`priority: 5`，无 `classOption`）生效期间，原 APG `Powerful Sneak` 因 `currentEntry()` 命中 `overlay` 而被过滤、`overlay` 自身又不在 `classesById`，导致 `classEntries("rogue", 2)` 丢失 `Powerful Sneak`（测试因先注销 `overlay` 才检查而漏检）。**修复**：在 `classEntries()` 调用 `currentEntry(r, check, game.user, e => Boolean(e.archetype || e.classOption))`（或以覆写展示文本组合原 `spec` 返回），并补覆写生效期间的 `classEntries()` 与前置校验回归。
      3. **`P18A-R2-M3`（第三方扩展包的 `grants` 可声明其他已登记包的职业选项 `contentId`，绕过 `prerequisites.features` 校验）** — `src/governance/registry.ts:247-248`、`src/character/specialization.ts:47-55`：`specialize()` 将 `contentId` 与 `grant.id` 合并进同一 `features` 集合，而 `registry.ts:248` 未限制 `grants` 借用其他模块的 `--` 命名空间 ID 或冒充本包内其他选项 `contentId`。**修复**：在 `registry.ts:248` 禁止 `spec.grants` 使用非本包命名空间 ID（`g.id.includes("--") && extensionId(g.id) !== sourcePack`）或本包内其他 `classOption`/`archetype` 的 `contentId`，并补负向单测。
    - **Low（5 项，非阻断备忘）**：
      1. **`P18A-R2-L1`** — `src/governance/guards.ts:55-83`：GM 直接调用底层 `actor.update` 绕过向导 UI 在非法等级强写 `choice` 或多写 `feats` 属 P3/P13 既有审卡与旧档兼容边界（本轮同一步 `slot: "choice"` 与 `choice` 互斥已在 `specialize()` 与 `guards.ts` 硬拦截）。
      2. **`P18A-R2-L2`** — `src/spells/cast.ts:648-699`：GM 施法弹窗打开期间控制台热注销并重注同 ID 不同动作法术的极窄竞态，后续可在提交前复查实时 `byId.get(spell.id)?.rule.action`。
      3. **`P18A-R2-L3`** — `src/spells/books.ts:67-79`：战斗中施放扩展法术后无重载热注销该模块再执行 `reverse()` 时，可放宽扩展法术 `restore === true` 的定义存在校验。
      4. **`P18A-R2-L4`** — `src/spells/cast.ts:77-96`：GM 施法菜单可预过滤已耗尽迅捷预算或措手不及者的直觉候选（提交阶段已有严格校验，无越额风险）。
      5. **`P18A-R2-L5`** — `src/content/art.ts:14-21`：`catalogArt()` 可同步兼容混合扁平 `"system.seal"` / `"system.identified"` 索引字段以对齐 `guards.ts`。

---

### [需返工] v1.5.1 · P18A-ExpansionFoundationAndAPG（多书扩展工具链 + 独立模块 `pf1-reborn-apg` + Foundry v14 原生内置图标映射 + 原创战术遭遇底图）
- **交付版本**：`v1.5.1`（基于 `d540c39`；请用 `git diff d540c39..HEAD` 核验；独立扩展包 `pf1-reborn-apg` 为 `1.0.0`）
- **本轮核心范围**：
  - **多书独立扩展模块工具链与去重规范**：新增 `tools/expansion.mjs` 统一构建与校验脚本（`npm run validate:extensions` / `npm run build:apg` 并接入 `validate:content` 与 `package`），全量强校验 Schema、前置无环、递归 PI 脱敏与精确 `OGL-1.0a.txt` / §15 声明，严格通过 P10 `registerContentPack()` + `module.json` 注册，插拔零残留、不改动核心数据模型；
  - **独立模块 `pf1-reborn-apg`（1.0.0）**：交付 224 条 APG 内容文档（6 职业参考卡［诚实遵循 `J-03` 边界不伪造未建模自动成长］、16 职业变体、24 职业子选项、56 专长、12 特征、27 装备/炼金/奇物、83 法术含 191 原生绑定 + 57 参考绑定与 L4 标注；208 条命中社区 Babele 译名、16 条标准英文占位待 `v1.5-i18n` 统一补译；与 CRB `contentId` 零冲突）；
  - **Foundry v14 原生内置 `icons/` 映射**：新增 `src/content/art.ts`、`src/content/icons.json` 与 `tools/content-icons.mjs`，为 CRB 与 APG 共 1,532 条文档映射 73 种原生内置 `icons/` 路径（不复制核心图像文件、仓内零本机绝对路径、100% 校验零 404 且兼容 `lookupArt()` 外部覆写）；
  - **原创轻量通用战术遭遇底图**：新增 `public/maps/` 6 张 100% 原创轻量通用战术底图与 `src/prep/backdrops.ts`，接入 P11 随机遭遇生成器并与 `pf1-media/maps` 公私子目录和平并存叠加；
  - **版本、文档与防返工边界**：系统与导出助手对齐 `1.5.1`（`src/exchange/contract.ts` 保留 `1.5.0` 等历史兼容；样板 `1.0.0`、核心生物包 `1.1.0` + `minimum: "1.4.30"` 及哈希基线未动），同步更新 `README.md`/`.en.md`/`ROADMAP.md` `v1.5.0` 已发布小字，产出 `docs/archive/p18a-apg-assets-acceptance.md`、`docs/archive/p18a-apg-assets-deferred-issues.md`、`docs/releases/RELEASE_NOTES_v1.5.1.md`。
- **验证结果**：
  - 独立门禁校验（自动调度官复跑）：`npm run validate:content`（1,304 条 CRB + `pf1-reborn-apg` 224 文档/208 译名）、`npm run validate:creatures`（6 示例 + 173 核心生物 / 359 用途 / 25 变体 / OGL §15）、`VITEST_MAX_WORKERS=4 npm test` 114 个测试文件、**3,804 项全部通过**（较 `v1.5.0` 新增 12 项）；公开文件零私有路径/本机绝对路径/本机端口，`git ls-files resource` 为 0；
  - 开发侧完整构建与实机：单路 `VITEST_MAX_WORKERS=4 npm run package`、独立重建生物/样板/APG 及全部 5 份 ZIP `unzip -tq` 全绿；Gemini 4 Neon 独立只读复核 5 项纠偏并逐项复核无阻塞；隔离 14.360 双端实测模块启停与 Ban、双端检索、Mounted Fury 建卡速度、1,532 份文档 73 种内置图标解码零 404、6 张原创底图公私目录并存与场景生成均通过，已关浏览器停服清场。
- **审核结论**：**需返工**（`0 Critical / 4 High / 5 Medium / 2 Low`；对比基线 `d540c39..e2f6b7a`）
  - **双盲子代理签收状态**：
    - 子代理 A（`gpt-6.3-astra` / `xhigh` / `long_context`）：首次调用即**完整交付独立报告**（意见：**需返工**，报 0 Critical / 2 High / 3 Medium / 1 Low，全部 6 项经主管源码与规则核实成立）；
    - 子代理 B（`gemini-4-neon` / `xhigh` / `long_context`）：首次调用即**完整交付独立报告**（意见：**需返工**，报 0 Critical / 2 High / 3 Medium / 2 Low，全部 7 项经主管源码与规则核实成立；与子代理 A 独立共同命中 `tools/expansion.mjs` 选项前置环路校验缺失与 `trick-shot` 授予键冲突，并在变体/法术/专长规则精度与 `catalogArt()` 外部美术覆写上形成深度互补）。
  - **审查主管单路全量门禁与合规核验**：`npm run validate:content`（1,304 CRB + 224 APG / 208 译名）、`npm run validate:extensions`、`npm run validate:creatures`（6 示例 + 173 核心生物 / 359 用途 / 25 变体 / OGL §15）、`npx tsc --noEmit`、`VITEST_MAX_WORKERS=4 npm test`（114 文件 / 3,804 项）、`npm run build`（0 告警）、`npm run build:exporter`、`npm run build:sample`、`npm run build:creatures`、`npm run build:apg` 及全部 5 份 ZIP `unzip -tq` 全绿；清单对齐 `1.5.1`（`pf1-reborn-apg` `1.0.0`、样板 `1.0.0`、核心生物 `1.1.0` + `minimum: "1.4.30"`），`pf1-reborn-apg.zip` 仅含 `OGL-1.0a.txt`（含完整 APG §15）、`module.json` 与纯 LevelDB 合集（零运行脚本、零复制 Foundry 原图），6 张原创底图与 P11 遭遇权限/目录穿越防护及 `docs/releases/RELEASE_NOTES_v1.5.1.md` 打包均核验通过；全 diff 零本机绝对路径/本地端口/个人邮箱，`git ls-files resource` 为 0。
  - **分级问题清单（均经主管逐条核实）**：
    - **High（4 项，阻断）**：
      1. **`P18A-H1`（3 个 APG 职业变体存在虚构能力与错误替换键，违反 AoN / APG 官方规则）** — `integrations/pf1-reborn-apg/archetypes.json:19-35, 250-289`：① `Guide`（APG p. 125）虚构了 3 项不存在能力（`rangers-luck@9`、`inspired-moment@11`、`improved-rangers-luck@16`）并错误替换 `evasion`/`quarry`/`improvedEvasion`/`improvedQuarry`（官方仅替 `favoredEnemy` 与 `hunter`/`allies`），多余替换键会阻断合法游侠变体叠加；② `Urban Ranger`（APG p. 130）虚构 17 级 `invisibility-trick` 并错误替换 `hideInPlainSight`；③ `Mounted Fury`（APG p. 79）错误替换 2 级 `uncannyDodge`（官方 5 级 Feral Mount 仅替换 `improvedUncannyDodge`，且特性键应为 `feral-mount`）。**修复**：逐条按 AoN / APG 原文修正 `replaces`、`grants` 与 `description`，重新校验后同步刷新指纹与产物包。
      2. **`P18A-H2`（`Versatile Weapon` 法术摘要反转 APG 规则语义，误授予 `greater magic weapon` 攻伤增强加值）** — `integrations/pf1-reborn-apg/spells.json:82`：当前描述写 `"gains the greater magic weapon effect and can bypass one chosen DR type"`，而 APG p. 254 明文规定 *"...except that it **does not** grant an enhancement bonus to attack or damage rolls"*，导致 GM 按 L4 说明手裁时错发 +1～+5 增强加值。**修复**：改为明确声明不提供攻击/伤害增强加值，仅使目标武器（或 50 发弹药）可克服所选 DR 类型。
      3. **`P18A-H3`（非标准施法时间 APG 法术在注册器被统一定为 `action: "standard"`，污染战斗动作经济并阻断非回合直觉施法）** — `integrations/pf1-reborn-apg/spells.json:21, 39, 55, 62, 65, 77`、`src/governance/registry.ts:264-269`、`src/spells/cast.ts:82, 192-193, 287-290, 594`：`Foe to Friend`（直觉）、`Timely Inspiration`（直觉）、`Resounding Blow`（迅捷）、`Nap Stack`（1 分钟）、`Cloak of Dreams`（1 轮）、`Sacred Bond`（1 轮）全部被写死为标准动作，致直觉法术在非本人回合被排除候选、迅捷法术扣错标准动作、长施法在战内误按标准动作瞬发。**修复**：在通用扩展法术声明支持可选施法动作（`standard`/`swift`/`immediate`/`full`/`manual`，不写按书特判），或若暂不改核心注册契约则明确隔离非标准动作法术避免错误动作结算，并补相应单测。
      4. **`P18A-H4`（APG 6 项游荡者天赋与原生游荡者天赋成长槽同时生效，造成机械双倍收益）** — `integrations/pf1-reborn-apg/options.json:255-345`、`src/character/wizard.ts:101-113`、`src/character/rules.ts:185, 227-230, 323-344`：游荡者 2 级在 `specializations` 选 APG 天赋（如 `Canny Observer`）时，原生 `step.choice` 仍强制必选原生天赋（如 `combatTrick`/`minorMagic`），`derive()` 同时计入二者直接多给额外战斗专长名额或法术池，绝非文档提醒“人工忽略”可消除。**修复**：让通用 `classOption` 机制支持占用/替代原生 `step.choice` 槽（或在保持不改核心成长逻辑前提下将这 6 项游荡者天赋降为参考卡不挂 `classOption`），杜绝双领并补回归。
    - **Medium（5 项，阻断）**：
      1. **`P18A-M1`（双模型共同命中：`tools/expansion.mjs` 扩展校验缺失 `prerequisites.features` 目标类型、自引用、重复 `slug` 与环路检测）** — `tools/expansion.mjs:160-171, 270-276`、`src/prereq/schema.ts:29-51`：`projectBook()` 未断言 `slugs.size === rows.length`，未限定扩展 `features` 引用目标须为同书已登记 `classOption`/`archetype` 且禁止自引用，且 `validateDependencies()` 仅检查 `feats` 未检查 `features` 有向图环路。**修复**：补齐上述全部校验并新增选项自环、双节点环、引用装备/法术及重复 `slug` 负向单测。
      2. **`P18A-M2`（`catalogArt()` 在非白名单 `row.img` 上提前 `return`，导致外部美术包无法覆写第三方 P10 内容包及官方样板包）** — `src/content/art.ts:20-23`：官方样板包使用 `icons/svg/book.svg` 不在 74 个 `.webp` 白名单内，第 21 行 `if (!fallback) return;` 在调用 `lookupArt()` 前即退出，阻断 `registerArtMap()` 覆写。**修复**：先调用 `lookupArt()`，未命中时再回退 `builtinIcon(row.img)`，并补样板包条目覆写与卸载回归测试。
      3. **`P18A-M3`（`Combat Patrol` 专长前置遗漏 `Dodge`）** — `integrations/pf1-reborn-apg/feats.json:52-61`：补齐 `"feats": { "all": ["combatReflexes", "dodge", "mobility"] }` 对齐 APG p. 156 与 CRB 编码约定。
      4. **`P18A-M4`（`Vermin Heart` 专长前置 `features: ["wildEmpathy"]` 在严格模式下误拒 1 级合法游侠）** — `integrations/pf1-reborn-apg/feats.json:553-560`、`src/prereq/check.ts:10-33`：1 级游侠本具 Wild Empathy，但 `facts()` 未给游侠补充 `wildEmpathy` 致严格模式错误阻断。**修复**：在通用 `facts()` 中按变体替换补齐 `has("ranger", "wildEmpathy")`（或若不改 P13 则暂改为人工核验），并补游侠/德鲁伊/替换变体单测。
      5. **`P18A-M5`（官方允许重复取得的专长如 `Elemental Focus`/`Extra Bombs` 被 `drop.ts` 同 `contentId` 去重硬拦截）** — `integrations/pf1-reborn-apg/feats.json:133-146, 173-190, 203-229`、`src/character/drop.ts:276-290`：明确可重复专长的多实例策略；若暂不支持同 `contentId` 多实例，须在专长描述与边界清单明确第二次取得需手动新建记录并补测试明确该边界。
    - **Low（2 项，建议一并收口）**：
      1. **`P18A-L1`（双模型共同命中）** — `integrations/pf1-reborn-apg/archetypes.json:116, 210`：战士 `Archer` 与武僧 `Zen Archer` 共用 `pf1-reborn-apg--trick-shot`，兼职去重丢失来源区分，应分别改为 `pf1-reborn-apg--archer-trick-shot` 与 `pf1-reborn-apg--zen-trick-shot`。
      2. **`P18A-L2`** — `integrations/pf1-reborn-apg/spells.json:2, 77`、`integrations/pf1-reborn-apg/feats.json:238, 248, 328, 338`：修正 `Acid Pit`（`p. 200`）与 4 项专长倒置页码；修正 `Timely Inspiration` 摘要补回基础 `+1`（`+1 competence bonus, plus +1 per five caster levels (max +3)`）。

---

### [已验收封板] v1.5.0（复审收口） · P17C-2-DocsBaselineSeal 第一轮双盲终审轻量收口补丁
- **交付版本**：`v1.5.0` 候选（基于 `22c0bd0`；请用 `git diff 22c0bd0..HEAD` 核验；严格保持 `src/` 零改动与 `1.5.0` 清单不变）
- **本轮收口范围（闭环 `v1.5.0` 初审全部 3 Medium + 4 Low，仅改动 6 份文档 + 2 个测试文件）**：
  - `P17C2-M1`（Medium）：`tests/modding.test.mjs` 接入最小面板宿主触发 `renderCreatureSheet`，实测双语样板中英文面板输出、`stop()` DOM 节点与主题 CSS 自定义属性清理、重复停用及重新挂载；
  - `P17C2-M2`（Medium）：`docs/MODDING.md` 与 `docs/MODDING.en.md` 同步补齐法术绑定各职业环级上限、注册器短名规则与数量上限差异、导入适配器后缀/大小及普通 `ArrayBuffer` 限制、`CatalogFilters` 过滤长度与互斥组合约束；
  - `P17C2-M3`（Medium）：`tests/documentation.test.mjs` 严格解析 HTML 注释与带空格属性、按首个 `#` 保留完整 fragment、禁止相对链接指向忽略目录，并补齐正反例测试；
  - `P17C2-L1`～`L4`（Low）：`tests/modding.test.mjs` 实测 `quoteTransfer` 与 `quoteVirtualShop` 返回契约；`docs/FEATURE_INDEX.md` 统一将 `requireDirector()` 权限对齐为「指定正式 GM / Designated full GM」；`docs/archive/p17c2-baseline-seal-acceptance.md` 修正台账与新增测试构成说明；`FEATURE_INDEX.md` 与 `USER_GUIDE.md`/`.en.md` 明确诗人/术士在各自法术书内同环共享每日次数。
- **验证结果**：
  - 独立门禁校验（自动调度官复跑）：`npm run validate:content`（1,304 条）、`npm run validate:creatures`（6 示例 + 173 核心生物 / 359 用途 / 25 变体 / OGL §15）、`VITEST_MAX_WORKERS=4 npm test` 113 个测试文件、**3,792 项全部通过**（新增 3 项）；`src/` 改动数为 `0`，公开文档零私有路径/本地端口/旧 `modifyBatch` 残留，`git ls-files resource` 为 0；
  - 开发侧完整构建：单路 `VITEST_MAX_WORKERS=4 npm run package`、`npm run build:creatures`、`npm run build:sample` 与四份 ZIP `unzip -tq` 全绿；Gemini 4 Neon 独立只读复核 `0/0/0/0` 通过；未开浏览器或服务。
- **审核结论**：**通过（已验收封板）**（`0 Critical / 0 High / 0 Medium / 3 Low`；对比基线 `22c0bd0..f60d2a0`；**`P17C-2-DocsBaselineSeal` 与 `v1.5.0` 全规则基准版正式验收封板**）
  - **双盲子代理签收状态**：
    - 子代理 A（`gpt-6.3-astra` / `xhigh` / `long_context`）：首次调用即**完整交付独立报告**（确认 `0 Critical / 0 High / 0 Medium / 3 Low`，初审全部 3 项 Medium 核心缺陷与 4 项 Low 均已闭环，严格零 `src/` 改动且历史台账逐字节未改；仅提 3 项非阻断 Low 细节备忘）；
    - 子代理 B（`gemini-4-neon` / `xhigh` / `long_context`）：首次调用即**完整交付独立报告**（意见：**通过**，`0 Critical / 0 High / 0 Medium / 1 Low`，逐项确认零 `src/` 边界、清单冻结及 `M1`～`M3`/`L1`～`L4` 全部闭环，仅记录 1 项与子代理 A 共同发现的非阻断 Low 权限措辞微差）。
  - **审查主管单路全量门禁与边界复核**：`npm run validate:content`（1,304 条）、`npm run validate:creatures`（6 示例 + 173 核心生物 / 359 用途 / 25 变体 / OGL §15）、`npx tsc --noEmit`、`VITEST_MAX_WORKERS=4 npm test`（113 文件 / **3,792 项**全绿）、`npm run build`（0 告警）、`npm run build:exporter`、`npm run build:sample`、`npm run build:creatures` 及全部 4 份 ZIP（`pf1-reborn.zip`、`pf1-reborn-export.zip`、`pf1-reborn-sample-pack.zip`、`pf1-reborn-creatures-core.zip`）`unzip -tq` 全绿；`src/` 改动为 `0`，清单保持 `1.5.0`（保留 `1.4.52` 及历史兼容，样板 `1.0.0`、核心生物 `1.1.0` + `minimum: "1.4.30"`），`git ls-files resource` 为 `0`，历史台账逐字节未改。
  - **非阻断 Low 备忘（3 项，均不阻断封板，可随后续常规文档维护顺手优化）**：
    1. **`P17C2-R1-L1`** — `docs/MODDING.md:188-190` / `docs/MODDING.en.md:188-190`：注册器约束表可补充 `display.ts` 模块 ID 排除 `Object.prototype` 保留键及 `skin.ts`/`import.ts` 名称禁用尖括号与控制字符的细节。
    2. **`P17C2-R1-L2`** — `tests/documentation.test.mjs:8-9, 44-48`：`skipDirectory()` 对目标路径全部分量生效，后续可区分目录分量与最终文件名以允许合法引用已跟踪隐藏文件（如 `.gitignore`）。
    3. **`P17C2-R1-L3`（双模型共同发现）** — `docs/FEATURE_INDEX.md:49, 78, 80, 118, 437`：上述初审未点名行（手填核定 HD、追踪、行动申请、每日休息、全队点名邀请）对应源码亦调用 `requireDirector()`，后续可统一标为「指定正式 GM / Designated full GM」。

---

### [需返工] v1.5.0 · P17C-2-DocsBaselineSeal（全规则基准版文档总成册、仓库清爽归档与 `v1.5.0` 候选封板）
- **交付版本**：`v1.5.0`（基于 `a20c078`；请用 `git diff a20c078..HEAD` 核验）
- **本轮核心范围**：
  - **双语 Mod 开发者接口手册与自动化契约验证（`N06`/`AUD-DEC-04`/`J-03`）**：成册 `docs/MODDING.md` 与 `docs/MODDING.en.md`，覆盖 `game.system.api.v1` 全部 22 方法 + 3 属性真实签名、4 类 Actor / 8 类 Item 契约、7 个只读生命周期 Hook、外部 Actor/内嵌项 Babele 与 MCP 摘要、高性能 `Web Worker`/零 `<style>`/防剧透规范与可运行卸载最小样板、诚实两阶段受限账本说明（全文零 `modifyBatch`）及 `J-03` 扩展包能力支持表；新增自动化契约测试核验公开 API 签名与样板运行/卸载；
  - **双语全系统速查总表（`docs/FEATURE_INDEX.md`）**：按模块系统盘点核心功能、关键数据字段、51 项世界/客户端设置、内部服务函数、公开 `api.v1`、原生快捷键与核心面板入口，每条标明双语用途、权限/作用域与入口途径；
  - **顶层公开文档刷新与仓库目录清爽归档（`Q5`）**：统一刷新 `README.md`/`.en.md`（顶部新增按身份分类一键跳转总目录）、`ROADMAP.md`、`docs/USER_GUIDE.md`/`.en.md`、`RELEASE_NOTES_v1.5.0.md` 至 `v1.5.0` 精确分母；59 份历史发布说明完整迁入 `docs/releases/`、84 份阶段过程文件完整迁入 `docs/archive/`；新增全仓 156 份 Markdown 相对链接与标题自检（0 断链）；`docs/review-ledger.md` 仅同步归档路径前缀（历史封板结论逐字节未改）；
  - **版本与防返工边界**：系统与导出助手对齐 `1.5.0`（`src/` 仅改 `src/exchange/contract.ts` 保留 `1.4.52` 及历史兼容，零改动规则计算与迁移核心逻辑；样板 `1.0.0`、核心 OGL 生物包 `1.1.0` + `minimum: "1.4.30"` 及哈希基线不变），产出 `docs/archive/p17c2-baseline-seal-acceptance.md`。
- **验证结果**：
  - 独立门禁校验（自动调度官复跑）：`npm run validate:content`（1,304 条）、`npm run validate:creatures`（6 示例 + 173 核心生物 / 359 用途 / 25 变体 / OGL §15）、`VITEST_MAX_WORKERS=4 npm test` 113 个测试文件、**3,789 项全部通过**（较 `v1.4.52` 新增 2 文件 / 5 项契约与文档链接测试）；`src/` 仅改 `contract.ts`，台账历史记录逐字节核验一致，公开文档零私有路径/本地端口/旧 `modifyBatch` 残留，`git ls-files resource` 为 0；
  - 开发侧完整构建与实机：单路 `VITEST_MAX_WORKERS=4 npm run package`、`npm run build:creatures`、样板构建、四份 ZIP `unzip -tq` 全绿；Gemini 4 Neon 独立只读复核两处小文案已修正复跑；隔离 14.360 无头 GM/玩家双端实机验证文档样板 Mod 安装/运行/重复注销/停用重载及角色卡/快搜/大管家均正常，已停服清场。
- **审核结论**：**需返工**（`0 Critical / 0 High / 3 Medium / 4 Low`；对比基线 `a20c078..95dce1a`；仅涉文档与 2 个新测试文件的轻量收口，严格保持 `src/` 零新增改动）
  - **双盲子代理签收状态**：
    - 子代理 A（`gpt-6.3-astra` / `xhigh` / `long_context`）：首次调用即**完整交付独立报告**（意见：**需返工**，报 0 Critical / 0 High / 4 Medium / 3 Low；经逐项 AST/正则/法术分母实核确认 22 方法 + 3 属性、51 设置、209 内部符号、Q5 精确分母、143 份归档与 156 份文档 0 断链全部准确；所提 4 Medium 中 3 项经主管核实定为 Medium，另 1 项「签名测试未展开 TS 类型别名」鉴于 `tsc --noEmit` 已做静态类型校验降级为 Low 建议顺手加固）；
    - 子代理 B（`gemini-4-neon` / `xhigh` / `long_context`）：首次调用即**完整交付独立报告**（意见：**通过**，报 0 Critical / 0 High / 0 Medium / 4 Low；其中 3 项 Low 与子代理 A 独立一致命中：样板面板未测 `render()`、速查表 `requireDirector()` 权限口径微差、验收记录台账措辞早于快照，并补充 `documentation.test.mjs` 应拦截落入忽略目录的相对链接）。
  - **审查主管单路全量门禁与合规核验**：`npm run validate:content`（1,304 条）、`npm run validate:creatures`（6 示例 + 173 核心生物 / 359 用途 / 25 变体 / OGL §15）、`npx tsc --noEmit`、`VITEST_MAX_WORKERS=4 npm test`（113 文件 / 3,789 项）、`npm run build`（0 告警）、`npm run build:exporter`、`npm run build:sample`、`npm run build:creatures` 及全部 4 份 ZIP（`pf1-reborn.zip`、`pf1-reborn-export.zip`、`pf1-reborn-sample-pack.zip`、`pf1-reborn-creatures-core.zip`）`unzip -tq` 全绿；`src/` 严格仅改动 `src/exchange/contract.ts`，清单对齐 `1.5.0`（样板 `1.0.0`、核心生物 `1.1.0` + `minimum: "1.4.30"`），`docs/review-ledger.md` 去除新增 `v1.5.0` 条目与归档前缀后历史记录逐字节 100% 一致，顶层公开文档零 `modifyBatch`/私有绝对路径/本地端口/个人邮箱残留，`git ls-files resource` 为 0。
  - **分级问题清单（纯文档 + 2 个新增测试文件，严禁改动 `src/` 已封板核心代码）**：
    - **Medium（3 项，阻断）**：
      1. **`P17C2-M1`（双模型共同命中：`tests/modding.test.mjs` 未调用 `initPanels()` 或触发 `renderCreatureSheet` 验证样板面板的 `render()` 回调输出与卸载后 DOM 清理）** — `tests/modding.test.mjs:49-63, 85-100`、`src/sdk/display.ts:74-116`：测试对 `Hooks.on` 仅设空 mock 且未执行 `initPanels()`，样板中 `render: ({type, language}) => ({ label, value })` 从未实际运行，卸载验证仅依赖二次注册无 ID 冲突。**修复**：接入最小面板宿主（参考 `tests/sdk-content.test.mjs:368-382`）触发 `renderCreatureSheet` 钩子，真实断言中英文面板输出、`stop()` 后 DOM 移除与主题 CSS 自定义属性清除，以及重复注销与重挂。
      2. **`P17C2-M2`（双语 `docs/MODDING.md` / `docs/MODDING.en.md` 遗漏若干会直接导致开发者调用被拒的真实输入与注册器约束）** — `docs/MODDING.md:114, 155, 172-177`、`docs/MODDING.en.md:114, 155, 172-177`（对照 `src/governance/registry.ts:240-244`、`src/sdk/skin.ts:22-23, 55-68`、`src/sdk/display.ts:28-33`、`src/sdk/import.ts:43-46, 78-85`、`src/content/search.ts:22-31, 62-68`）：① 内容包法术绑定未说明各职业环级上限（诗人最高 6 环、圣武士/游侠仅 1–4 环不能 0 环）；② 统一写 `moduleId--slug` 未区分注册器差异（`registerArtMap`/`registerPanel` 要求短名小写字母开头、**禁用下划线**且各限 64 个，而 `skin.ts` 允许下划线）；③ 导入适配器未明示单后缀最长 16 字符、上限 128 个及返回值须普通 `ArrayBuffer` 支撑且长度 22 B–128 MiB；④ `CatalogFilters` 未明示 `traits` 为至多 40 项字符串数组、`size`/`creatureType` 长度上限（30/60）及互斥过滤组合会拒调。**修复**：双语补全上述契约约束表与条目，不改源码校验。
      3. **`P17C2-M3`（`tests/documentation.test.mjs` Markdown 链接与锚点门禁存在可复现漏检与忽略目录盲区）** — `tests/documentation.test.mjs:10-28, 35-43`：① `link.split("#")` 遇到 `#ok#extra` 丢弃后段误通过；② HTML 正则把 `<!-- <a id="ghost"></a> -->` 注释当有效锚点且漏掉 `<a href = "missing.md">` 等号两侧带空格的链接；③ `existsSync(target)` 未拦截相对路径落入 `dist/`、`coverage/`、`tmp/` 等未入库忽略目录。**修复**：改用仓库既有 `parse5`（或剔除 HTML 注释后严格解析 HTML 属性）并按首个 `#` 分离路径与完整 fragment，同时将忽略目录列表复用为目标路径禁止前缀；补充正反单测断言。
    - **Low（4 项，建议随本轮一并收口）**：
      1. **`P17C2-L1`** — `tests/modding.test.mjs:15-43, 67-83`：补充公开返回类型/关键字段契约断言（如 `quoteTransfer` 整数 `revision` vs `quoteVirtualShop` 64 位 hex `revision` 等）。
      2. **`P17C2-L2`（双模型共同命中）** — `docs/FEATURE_INDEX.md:127, 129-131, 158-159, 412, 436, 442, 452`：统一将调用 `requireDirector()` 的行（主从绑定、召唤/变形、大管家 `configure/propose/approve`、`callParty`/`camp`、`sendIntent/authorizeIntent/settleIntent`）权限标注由「指定 GM / Writer」对齐为「指定正式 GM / Designated full GM」。
      3. **`P17C2-L3`（双模型共同命中）** — `docs/archive/p17c2-baseline-seal-acceptance.md:12, 31`、`docs/review-ledger.md:119`：明确区分「历史封板记录逐字节未改，另新增本阶段待审交付节」，并将新增 5 项测试精确写明为 4 项文档/契约测试 + 1 项 `1.4.52` 迁移兼容参数化测试。
      4. **`P17C2-L4`** — `docs/FEATURE_INDEX.md:98`、`docs/USER_GUIDE.md:188`、`docs/USER_GUIDE.en.md:188`：明确吟游诗人与术士在**各自法术书内**同环已知法术共享每日次数、不跨职业共享。

---

### [已验收封板] v1.4.52 · P17C-1-MigrationAndStatBreakdown 单文件极窄收口补丁
- **交付版本**：`v1.4.52`（基于 `619fcaa`；请用 `git diff 619fcaa..HEAD` 核验）
- **特批范围核对（严格限定单业务文件 `src/exchange/mapping.ts` + `contract.ts` 版本兼容白名单）**：
  - `P17C1-R4-H1`（High）：`src/exchange/mapping.ts` 当 `fixed` 原型激活武器因独立棋子覆写命中或伤害而停用（`loadout.active = ""`）时，若另一半战斗参数在原型无持久化基值则从武器补存有效基值（含增强与重击参数），杜绝伤害退化 `0d6+0` 或命中归零；
  - `P17C1-R4-M1`（Medium）：`src/exchange/mapping.ts` 在 `!actualOrigin`（`action: "use"` 外部另行关联目标）分支走 `detachedSystem()` 时显式重置 `abilityDamage`/`abilityDrain`/`negativeLevels`/`masterLink`/`activePolymorph`/`timed` 六项污染字段，不影响 `actualOrigin` 同源原型正常继承；
  - `P17C1-R4-L1`～`L3`（Low）：离线 `fixed` 原型无负级、独立棋子仅新增 `core.negativeLevels` 时补齐离线负级核对备注；离线 `!actualOrigin` 缺已知 HP 时不再向 `notes` 写入误导性占位提示；`tests/p17c1-migration.test.mjs` 测试桩 `derived()` 默认 `damage.count` 对齐真实模型 `0`（`R4-L4` 按范围保留备忘）；
  - 版本统一对齐 `1.4.52`（保留 `1.4.51` 等兼容白名单，样板 `1.0.0`、核心生物 `1.1.0` + `minimum: "1.4.30"`），新增 `RELEASE_NOTES_v1.4.52.md`，未触碰 `P17C-2` 文档边界。
- **验证结果**：
  - 独立门禁校验（自动调度官复跑）：`npm run validate:content`（1,304 条）、`npm run validate:creatures`（6 示例 + 173 核心生物 / 359 用途 / 25 变体 / OGL §15）、`VITEST_MAX_WORKERS=4 npm test` 111 个测试文件、**3,784 项全部通过**（较 `v1.4.51` 新增 13 项回归），`src/` 严格仅改 `mapping.ts` + `contract.ts`，禁止痕迹与本地端口扫描均为 0，`git ls-files resource` 为 0；
  - 开发侧完整构建：单路 `VITEST_MAX_WORKERS=4 npm run package`、`npm run build:creatures`、四份 ZIP `unzip -tq` 全绿；Gemini 4 Neon 独立只读复核未发现遗留问题；本轮纯逻辑与单测验证，未开浏览器或服务。
- **审核结论**：**通过（已验收封板）**（`0 Critical / 0 High / 0 Medium / 1 Low`；对比基线 `619fcaa..d6c0ac6`；`P17C-1-MigrationAndStatBreakdown` 正式验收封板）
  - **双盲子代理签收状态**：
    - 子代理 A（`gpt-6.3-astra` / `xhigh` / `long_context`）：首次调用即**完整交付独立报告**（确认单业务文件范围、版本白名单、`R4-H1`、`R4-L1`、`R4-L2` 及 `R4-M1` 六项 Schema 重置全部通过；另提 1 项 `!actualOrigin` 外部另行关联时不写入棋子 `r.core.negativeLevels` 的疑虑，经主管核对 `src/exchange/mapping.ts:572,579` 原有核心隔离契约本来即明文禁止向未确认原型写入任何 `r.core` 核心差异并附带提示「未向链接、特殊类型或未确认原型写入核心差异」，`v1.4.52` 是在严守既有契约下隔离外部角色污染，故驳回不计为缺陷；另提 1 项测试桩默认 `attack.base`/`hp` 严格度建议定级为非阻断 Low 记入备忘）；
    - 子代理 B（`gemini-4-neon` / `xhigh` / `long_context`）：首次调用即**完整交付独立报告**（意见：**通过**，`0 Critical / 0 High / 0 Medium / 0 Low`，逐项核验单文件边界、版本一致、`R4-H1`、`R4-M1`、`R4-L1`～`L3` 全部闭环无缺陷）。
  - **审查主管单路全量门禁与边界复核**：`npm run validate:content`（1,304 条）、`npm run validate:creatures`（6 示例 + 173 核心生物 / 359 用途 / 25 变体 / OGL §15）、`npx tsc --noEmit`、`VITEST_MAX_WORKERS=4 npm test`（111 文件 / 3,784 项）、`npm run build`（0 告警）、`npm run build:exporter`、`npm run build:creatures` 与 `unzip -tq dist/pf1-reborn-creatures-core.zip` 全绿；`src/` 严格仅改 `src/exchange/mapping.ts` + `src/exchange/contract.ts`，清单对齐 `1.4.52`（保留 `1.4.51` 等历史白名单，样板 `1.0.0`、核心生物 `1.1.0` + `minimum: "1.4.30"`），未触碰 `P17C-2` 文档范围，`git ls-files resource` 为 0。
  - **非阻断 Low 备忘（1 项，不阻断封板）**：
    - **`P17C1-R5-L1`** — `tests/p17c1-migration.test.mjs:214-228, 360-371, 411-425`：测试桩 `derived()` 默认注入 `attack.base: 0` 与 `hp: { value: 8, max: 12 }`，后续常规维护时可补直接断言原始 `delta.attack.base` 与 `delta.hp` 进一步增强测试严密性。

---

### [需返工] v1.4.51 · P17C-1-MigrationAndStatBreakdown 特批极窄 3 文件定向收口补丁
- **交付版本**：`v1.4.51`（基于 `d41077f`；请用 `git diff d41077f..HEAD` 核验）
- **特批范围核对（仅限监督会话批准的 3 个业务文件 + `contract.ts` 版本兼容白名单）**：
  - `P17C1-R3-H1`（High）：`src/exchange/legacy-items.ts` 分别检查并解析 `uses.max` 与 `uses.maxFormula`，任一非空字段不可解析/越界或两者不等一律置 `unresolvedMax = true` 且 `max = undefined`，`uses` 判定完整覆盖四项输入；
  - `P17C1-R3-M3`（Medium）：`src/exchange/legacy-items.ts` 改用 `present()` 选择并双源校验 `critRange`/`critMult`/`range`，对齐 `saveData.dc`（`[0,100]`）、`range`（`[0,10000]`）、`ability.max`（`[0,99]`）与 `activation.type` 白名单，杜绝越界/冲突蒸发绕过手裁；
  - `P17C1-R3-M1` & `L1`（Medium + Low）：`src/exchange/mapping.ts` 非分离独立棋子覆写 `attack.base`/`damage` 与 `fixed` 原型激活武器冲突时在 delta 合并写 `loadout.active = ""`（保留 `loadout.bab`）；离线独立棋子 `!actualOrigin` 走 `detachedSystem()` 解除继承；离线 `build` 原型仅改 `nonlethal` 未分离棋子去除无关离线负向等级备注；
  - `P17C1-R3-M2`（Medium）：`src/character/loadout.ts` 对 `!actor.system.build && data.style === "bow" && old?.style === "bow" && old.strengthDamage && old.compositeCap !== undefined` 保存时完整保留 `strengthDamage`/`compositeCap`/`composite`，改非弓类时清除；
  - `P17C1-R3-L2`（Low）：补齐全部正反回归单测及 `R2-H1` 在线真实 delta 合并、`R2-M1` 合法可重建原型夹具；版本统一对齐 `1.4.51`（保留 `1.4.50` 等兼容白名单，样板 `1.0.0`、核心生物 `1.1.0` + `minimum: "1.4.30"`），新增 `RELEASE_NOTES_v1.4.51.md`，未触碰 `P17C-2` 文档边界。
- **验证结果**：
  - 独立门禁校验（自动调度官复跑）：`npm run validate:content`（1,304 条）、`npm run validate:creatures`（6 示例 + 173 核心生物 / 359 用途 / 25 变体 / OGL §15）、`VITEST_MAX_WORKERS=4 npm test` 111 个测试文件、**3,771 项全部通过**（较 `v1.4.50` 新增 41 项回归），`src/` 严格仅改 3 个特批业务文件 + `contract.ts`，禁止痕迹与本地端口扫描均为 0，`git ls-files resource` 为 0；
  - 开发侧完整构建：单路 `VITEST_MAX_WORKERS=4 npm run package`、`npm run build:creatures`、四份 ZIP `unzip -tq` 全绿；Gemini 4 Neon 独立只读复核未发现遗留项；本轮纯逻辑与单测验证，未开浏览器或服务。
- **审核结论**：**需返工**（`0 Critical / 1 High / 1 Medium / 4 Low`；对比基线 `d41077f..c4eee5a`；阻断项全部收敛于 `src/exchange/mapping.ts` 单文件）
  - **双盲子代理签收状态**：
    - 子代理 A（`gpt-6.3-astra` / `xhigh` / `long_context`）：首次调用即**完整交付独立报告**（意见：**需返工**，报 1 High / 3 Medium / 2 Low；经主管逐条核对源码：确认本轮新引入的 `mapping.ts` 武器停用致另一项战斗参数归零 `High`、`!actualOrigin` 外部原型健康状态污染 `Medium` 及 2 项 `Low` 成立；`featureDraft()` 不拦截 `a.review` 因真实 PF1 11.11 炸弹/学派合集原件天然含 `splash`/`measureTemplate`/公式且 `equipment.ts:166` 有意按职业公式建模加核对提示，判为设计预期予以驳回；`offline/fields.ts` 非标准 `attributes.attack.value` 属上游存量边缘场景，降级为 Low 备忘）；
    - 子代理 B（`gemini-4-neon` / `xhigh` / `long_context`）：首次调用即**完整交付独立报告**（意见：**通过**，报 0 High / 0 Medium / 1 Low；补充发现离线 `!actualOrigin` 缺 HP 时备注残留已丢弃 `HP 1/1` 占位提示的 Low 项，并确认 `R3-H1`/`R3-M2`/`R3-M3` 及特批 3 文件范围与版本边界全部通过）。
  - **审查主管单路全量门禁与闭环确认**：`npm run validate:content`（1,304 条）、`npm run validate:creatures`（6 示例 + 173 核心生物 / 359 用途 / 25 变体 / OGL §15）、`npx tsc --noEmit`、`VITEST_MAX_WORKERS=4 npm test`（111 文件 / 3,771 项）、`npm run build`（0 告警）、`npm run build:exporter`、`npm run build:creatures` 及 `unzip -tq dist/pf1-reborn-creatures-core.zip` 全绿；`src/` 严格仅改特批 3 个业务文件 + `contract.ts`，清单对齐 `1.4.51`（保留 `1.4.50` 兼容，样板 `1.0.0`、核心生物 `1.1.0` + `minimum: "1.4.30"`），未触碰 `P17C-2` 文档范围，`git ls-files resource` 为 0。`P17C1-R3-H1`（`legacy-items.ts` 双上限）、`P17C1-R3-M3`（`legacy-items.ts` 双源动作守卫）与 `P17C1-R3-M2`（`loadout.ts` 复合弓编辑保留）均已 100% 闭环。
  - **分级问题清单（阻断项严格集中在 `src/exchange/mapping.ts` 单文件 + 对应单测）**：
    - **High（1 项，阻断）**：
      1. **`P17C1-R4-H1`（`tokenFields()` 停用原型激活武器后，另一项缺少持久化手填基值的战斗数值直接归零）** — `src/exchange/mapping.ts:379-394`、`src/models.ts:122-128, 164-170, 198-199`：本轮新增 `patch.loadout = { ...patch.loadout, active: "" }` 仅停用整个激活方案而未保护另一项无持久化基值的有效战斗参数：① **在线**原型不导出 `damage`（模型默认 `damage.count = 0, flat = 0`），当独立棋子仅覆写 `attack.base` 时，停用原型武器后棋子伤害退化为 `0d6+0`（现有 `tests/p17c1-migration.test.mjs:221` 因人为注入 `count: 1` 掩盖了此缺陷）；② **离线**原型无 `attack.total` 仅靠激活武器提供 `+7` 命中时，当独立棋子仅覆写 `damage` 时，停用方案后棋子命中从 `+7` 归零为 `0`。**修复**：在 `mapping.ts:389-393` 停用 `loadout.active = ""` 时，若 `!attackChanged && base.attack?.base == null` 则从 `weapon` 补写 `patch.attack = { ...patch.attack, base: weapon.bonus + weapon.enhancement }`；若 `!patch.damage && !base.damage` 则从 `weapon` 补写 `patch.damage = { count: weapon.count, faces: weapon.faces, flat: weapon.flat + weapon.enhancement, threshold: weapon.threshold, multiplier: weapon.multiplier, extraD6: 0 }`；同时将 `tests/p17c1-migration.test.mjs:221` 默认 `damage.count` 对齐模型真实值 `0` 并补双向回归。
    - **Medium（1 项，阻断）**：
      1. **`P17C1-R4-M1`（`!actualOrigin` 另行关联的独立棋子虽走 `detachedSystem()`，但未重置外部目标角色的负向等级、属性伤吸与伙伴/变形/定时状态，污染独立棋子已知生命上限与派生）** — `src/exchange/mapping.ts:369-376, 575-583`、`src/depth/health.ts:94-99`、`src/models.ts:183-189`：当 `action: "use"` 将独立棋子另行关联至目标世界既有角色，且该目标角色带有 `negativeLevels`、`abilityDamage`/`abilityDrain`、`masterLink`（如魔宠半血）、`activePolymorph` 或 `timed` 时，`snapshot` 未清零/置空这些字段，合并后外部目标负向等级会扣减棋子已知上限（如 `12 → 7`）或魔宠半血直接覆盖上限。**修复**：仅在 `!actualOrigin` 分支（不影响 `actualOrigin` 继承原型负向等级）中于 `snapshot` 显式重置 `negativeLevels: { temp: 0, permanent: 0 }`、`abilityDamage`/`abilityDrain` 零对象、`masterLink: null`、`activePolymorph: null`、`timed: { entries: [] }`；补带负向等级/魔宠外部目标回归。
    - **Low（4 项，非阻断，前 3 项随 `mapping.ts` + 测试顺手收口）**：
      1. **`P17C1-R4-L1`** — `src/exchange/mapping.ts:587-595`：离线 `fixed` 原型无负向等级、独立棋子仅新增 `negativeLevels`（无其他普通字段差量）时，`patchCore()` 在过滤之后执行导致遗漏离线负向等级不确定备注（纳入 `prototype.mapping.action !== "build" && core?.negativeLevels` 即可）。
      2. **`P17C1-R4-L2`** — `src/exchange/mapping.ts:575-583`：离线 `!actualOrigin` 独立棋子缺少可靠 HP 且未核定时，直接传 `notes` 给 `actorSystem()` 带入未被写入 `delta` 的 `"仅待核对占位：HP 1/1"` 备注，改用局部备注剔除占位 HP 提示。
      3. **`P17C1-R4-L3`** — `tests/p17c1-migration.test.mjs:215-226, 306-324`：`derived()` 夹具人为设置 `damage.count: 1` 与真实 `models.ts:122` 默认 `0` 不符，随 `P17C1-R4-H1` 一并修正。
      4. **`P17C1-R4-L4`** — `src/exchange/offline/fields.ts:72-78`：上游离线 `tokenActor()` 对非标准自定义 `attributes.attack.value` 覆写未清原型旧 `total`（PF1 11.11 标准结构无此字段，留作非阻断备忘）。

---

### [需返工] v1.4.50 · P17C-1-MigrationAndStatBreakdown 第二轮双盲复审收口补丁
- **交付版本**：`v1.4.50`（基于 `0c79b92`；请用 `git diff 0c79b92..HEAD` 核验）
- **本轮返工范围（闭环 `v1.4.49` 双盲复审全部 2 High + 5 Medium + 3 Low 及复核补充 2 边界）**：
  - `P17C1-R2-H1`（High）：`src/exchange/mapping.ts` 在 `tokenFields()` 与 `!actualOrigin` 分支解除 `build` 继承时显式以默认空 `loadout` 作底再展开 `system`，杜绝缺 `bab` 独立棋子沿用原型 `build` 武器方案覆写独立命中与伤害；
  - `P17C1-R2-H2`（High）：`src/exchange/legacy-items.ts`、`src/exchange/equipment.ts` 保留 `uses` 上限不可解析标记，存在不可解析上限公式时 `uses()` 强制返回 `undefined` 转 `manual` 手裁，杜绝以职业公式误判满额自动授次；
  - `P17C1-R2-M1`～`M5`（Medium）：`mapping.ts` 在解除构筑继承（`patch.build === null`）后按 `{ action: "fixed" }` 计算 `drainedLevel` 写入 `patch.creature`（含 `0` 时记 `unknownHDNote`）杜绝缺 `hd` 独立棋子按 1 级误判死亡；在线 `fixed` 明确 `attack` 总值与首把重组武器不等时保留武器方案但置 `loadout.active = ""` 提示核对切换；`equipment.ts`/`models.ts` 为 `fixed` 复合弓保留评级与力量伤害参数并按 `bowPenalty()`/`strengthDamage()` 差量跨阈值联动且不双加；`legacy-items.ts` `readAction()` 统一拦截越界/不可标准化动作字段并收敛空增强误判；`mapping.ts` 在线负向等级还原后逐项校验 `[-10000, 10000]` 边界，超界单项置 `total: null` 记待核不瘫痪整张技能表；
  - `P17C1-R2-L1`～`L3`（Low）：离线独立棋子含/继承负向等级补齐审计备注（并修正复核发现的棋子备注失真）、`manual.ts` 恢复 `lore`/`artistry` 等非标准技能家族子技能分支名、`tests/p17c1-equipment.test.mjs` 炸弹测试改用火焰动作夹具并配满额正向对照；版本统一对齐 `1.4.50`（保留 `1.4.49` 等兼容白名单，样板 `1.0.0`、核心生物 `1.1.0` + `minimum: "1.4.30"`），新增 `RELEASE_NOTES_v1.4.50.md`，未触碰 `P17C-2` 文档边界。
- **验证结果**：
  - 独立门禁校验（自动调度官复跑）：`npm run validate:content`（1,304 条）、`npm run validate:creatures`（6 示例 + 173 核心生物 / 359 用途 / 25 变体 / OGL §15）、`VITEST_MAX_WORKERS=4 npm test` 111 个测试文件、**3,730 项全部通过**（较 `v1.4.49` 新增 32 项回归），禁止痕迹与本地端口扫描均为 0，`git ls-files resource` 为 0；
  - 开发侧完整构建：单路 `VITEST_MAX_WORKERS=4 npm run package`、`npm run build:creatures`、四份 ZIP `unzip -tq` 全绿；Gemini 4 Neon 独立只读复核补充 2 项均先红后绿修复；本轮纯逻辑与单测复验，未开浏览器或服务。
- **审核结论**：**需返工**（`0 Critical / 1 High / 3 Medium / 2 Low`；对比基线 `0c79b92..513ebf1`）
  - **双盲子代理签收状态**：
    - 子代理 A（`gpt-6.3-astra` / `xhigh` / `long_context`）：首次调用即**完整交付独立报告**（意见：**需返工**，报 1 High / 3 Medium / 1 Low，全部 5 项均经主管源码核实成立）；
    - 子代理 B（`gemini-4-neon` / `xhigh` / `long_context`）：首次调用即**完整交付独立报告**（意见：**需返工**，报 0 High / 2 Medium / 2 Low；其中 2 项 Medium 与子代理 A 独立一致命中，并补充离线 `action: "use"` 路径、邻近 3 个动作字段蒸发与未分离离线棋子备注边界）。
  - **审查主管单路全量门禁与闭环确认**：`npm run validate:content`（1,304 条）、`npm run validate:creatures`（6 示例 + 173 核心生物 / 359 用途 / 25 变体 / OGL §15）、`npx tsc --noEmit`、`VITEST_MAX_WORKERS=4 npm test`（111 文件 / 3,730 项）、`npm run build`（0 告警）、`npm run build:exporter`、`npm run build:creatures` 及 `unzip -tq dist/pf1-reborn-creatures-core.zip` 全绿；清单对齐 `1.4.50`（保留 `1.4.49` 兼容，样板 `1.0.0`、核心生物 `1.1.0` + `minimum: "1.4.30"`），未触碰 `P17C-2` 文档范围，`git ls-files resource` 为 0。`P17C1-R2-M1`、`R2-M5`、`R2-L2`、`R2-L3` 与 Actor 路径 `R2-M2` 均已闭环。
  - **分级问题清单（均经主管逐条源码核实，集中在 3 个业务文件 + 对应测试）**：
    - **High（1 项，阻断）**：
      1. **`P17C1-R3-H1`（`uses.max` 与 `uses.maxFormula` 双字段同时存在时短路忽略 `maxFormula`，冲突或不可解析上限仍可绕过 `unresolvedMax` 自动授次）** — `src/exchange/legacy-items.ts:157-160, 179-180`、`src/exchange/equipment.ts:134-136`：`const cap = present(uses.max) ? uses.max : uses.maxFormula` 在 `uses: { max: 7, maxFormula: "4+4", value: 7, per: "day" }` 或 `{ max: 7, maxFormula: "8", value: 7, per: "day" }` 时仅读 `max = 7` 而完全忽略冲突/不可解析的 `maxFormula`，致 `unresolvedMax` 为假并误判满额自动授次。**修复**：分别解析全部非空上限字段，任一不可解析/越界或两者数值不等即置 `unresolvedMax: true` 禁止自动授次，仅当两者皆空时才允许职业公式回退；补双字段冲突/一致/表达式回归。
    - **Medium（3 项，阻断）**：
      1. **`P17C1-R3-M1`（双模型共同命中：`fixed` 原型激活武器覆写独立棋子显式战斗差异，且离线独立棋子原型选 `action: "use"` 时未解除目标 `build`/`loadout` 继承）** — `src/exchange/mapping.ts:366-378, 461-469, 557-563, 595-609`、`src/models.ts:154-169, 197-199`：① 默认 `fixed` 原型持用武器激活 `loadout.active` 时，独立棋子覆写 `attack.base` 或 `damage` 因 `rebuilt = false` 不停用 `loadout.active`，经 `prepareDerivedData()` 后被原型武器覆写独立命中/伤害；② 离线分支 `if (r.actor?.offline)` 位于 `!actualOrigin` 检查前，当离线原型选 `action: "use"` 时仅传 `prototype?.mapping.action === "build"`（为 `false`）未走 `detachedSystem()`。**修复**：非分离独立棋子若原型含激活武器且棋子覆写独立攻击/伤害（与首把方案不等），在 delta 中停用 `loadout.active = ""` 并提示核对；离线 `!actualOrigin` 分支按在线同口径走 `detachedSystem()` 解除继承；补两路回归。
      2. **`P17C1-R3-M2`（双模型共同命中：`fixed` 复合弓经原生攻击方案面板编辑保存后静默剥离 `strengthDamage`/`composite`/`compositeCap`，力量联动失效）** — `src/character/loadout.ts:195-204, 225-228`、`src/exchange/equipment.ts:310`：`v1.4.50` 首次在 `!actor.system.build` 的复合弓上写入这三项字段，但 `editScheme()` 仍以 `actor.system.build` 门控写回，GM 仅改名或改特效保存即剥离复合弓参数使 `models.ts` 退化为普通弓。**修复**：在 `loadout.ts:225-228` 对 `!actor.system.build && data.style === "bow" && old?.style === "bow" && old.strengthDamage && old.compositeCap !== undefined` 从 `old` 保留 `{ strengthDamage: true, compositeCap: old.compositeCap, ...(old.composite && { composite: true }) }`（改非弓类型时清除）；补「导入→编辑保存→蛮牛之力→撤除」回归。
      3. **`P17C1-R3-M3`（`readAction()` 空嵌套重击字段遮蔽顶层越界值，且邻近 `save.dc`/`range`/`activation.type` 越界或非白名单仍蒸发漏审）** — `src/exchange/legacy-items.ts:90-96, 106-111, 119, 125-126`、`src/exchange/equipment.ts:210-223`：① `ability.critRange ?? a.critRange` 在 `ability: { critRange: "" }, critRange: 21` 时选空串使 `present("")` 为假而忽略顶层越界值；② `saveData.dc`（实际域 `[0, 100]`）、标量 `a.range`/负 `range.value`（实际域 `[0, 10000]`）与非白名单 `activation.type`（如 `"reaction"`）在 `readAction()` 蒸发为 `undefined` 且不置 `review: true`。**修复**：独立校验嵌套与顶层非空重击字段（非法或冲突均置 `review`），并对 `dc`、`range`（含标量）与 `activation.type` 统一按实际域使用 `lost()` 纳入 `review`；补回归。
    - **Low（2 项，建议一并收口）**：
      1. **`P17C1-R3-L1`** — `src/exchange/mapping.ts:325, 560-562`：离线 `build` 原型带负向等级、独立棋子仅改 `nonlethal` 未分离时，直接传入 `fieldNotes: notes` 造成附加无关离线数值负级核对备注，建议同在线分支改用局部 `fieldNotes` 按条件追加。
      2. **`P17C1-R3-L2`** — `tests/p17c1-migration.test.mjs:39-51, 248-293`：完善 `R2-H1` 在线夹具使 `token.delta.system` 真实合并并断言独立命中 13，及 `R2-M1` `own/npc/0` 夹具保留合法可重建原型、仅清棋子职业与 HD 并先映射原型再合并派生。

---

### [需返工] v1.4.49 · P17C-1-MigrationAndStatBreakdown 第一轮双盲审查收口补丁
- **交付版本**：`v1.4.49`（基于 `1373bca`；请用 `git diff 1373bca..HEAD` 核验）
- **本轮返工范围（闭环 `v1.4.48` 双盲审查全部 4 High + 6 Medium + 4 Low 及复核补充边界）**：
  - `P17C1-H1`（High）：`src/exchange/mapping.ts` 离线独立棋子挂接 `build` 原型复用 `separate` 解除构筑继承并置 `build/bond/rulings: null`，并收敛 Gemini 4 Neon 复核指出的缺上限不写占位值边界（仅取可靠原型值否则拦截）；
  - `P17C1-H2`（High）：`src/exchange/exporter.ts`、`src/exchange/mapping.ts`、`src/character/manual.ts` 对明确来自旧实时总值的手填派生总值（豁免/CMB/CMD/先攻/攻击/技能）建立负向等级基值还原杜绝二次扣减，离线无法确认项入待核清单；
  - `P17C1-H3`（High）：`src/exchange/media.ts`、`src/exchange/importer.ts` 区分允许延后的外部引用缺失与随包媒体（`m.included`）安装/校验失败，后者阻断依赖文档落库签收使故障修复后同包重导可完整补齐媒体与音轨；
  - `P17C1-H4`（High）：`src/exchange/equipment.ts` 仅当 `remaining` 明确已确认时自动启用计数结算，`remaining === undefined` 一律回退带 `manual` 核对提示模板；
  - `P17C1-M1`～`M6`（Medium）：`equipment.ts` `fallback()` 补齐 8 类已解析动作字段（`enhancement`/`bab`/`rangeUnit`/`critRange`/`critMult`/`iterative`/`increments`/`hold`）拦截；`manual.ts` 与 `party.ts` 统一执行仅受训技能 `trained && !(rank > 0)` 禁止自动投骰与点名；`fixed` 模式 `str`/`dex` 武器方案保留真实属性联动；`contract.ts`/`native.ts`/`importer.ts` 签收读回补齐六维对比；分离可靠导入 HD 与 GM 覆写 `manualHD` 使清空回退可靠导入值；`offline/scene.ts` 透传 `generation` 至 `sceneCoordinates()` 修复 v9 六角留白原点计算；
  - `P17C1-L1`～`L4`（Low）：知识分支去重括号并修正 `+ 分支` 入口、`manualSkillSchema` 增 `id.includes(":") === Boolean(branch)` 约束、边界文档明确 Region 形状白名单、`F-11` 回归补齐真实正文与表项；版本统一对齐 `1.4.49`（保留 `1.4.48` 等兼容白名单，样板 `1.0.0`、核心生物 `1.1.0` + `minimum: "1.4.30"`），新增 `RELEASE_NOTES_v1.4.49.md`，未触碰 `P17C-2` 文档边界。
- **验证结果**：
  - 独立门禁校验（自动调度官复跑）：`npm run validate:content`（1,304 条）、`npm run validate:creatures`（6 示例 + 173 核心生物 / 359 用途 / 25 变体 / OGL §15）、`VITEST_MAX_WORKERS=4 npm test` 111 个测试文件、**3,698 项全部通过**（较 `v1.4.48` 新增 32 项回归），禁止痕迹与本地端口扫描均为 0，`git ls-files resource` 为 0；
  - 开发侧完整构建与实机：单路 `VITEST_MAX_WORKERS=4 npm run package`、`npm run build:creatures`、四份 ZIP `unzip -tq` 全绿；Gemini 4 Neon 独立只读复核补充 2 项先红后绿；14.360 隔离双端复验重建原型与独立棋子、负向等级恢复、六维签收、手填攻击联动、受训技能限制、知识分支、HD 清空回退、缺次数手裁与随包音轨失败恢复重导（0→1→0）全部通过，未捕获页面异常 0，已停服清场。
- **审核结论**：**需返工**（`0 Critical / 2 High / 5 Medium / 3 Low`；对比基线 `1373bca..380cf8a`）
  - **双盲子代理签收状态**：
    - 子代理 A（`gpt-6.3-astra` / `xhigh` / `long_context`）：首次调用即**完整交付独立报告**（意见：**需返工**，报 3 High / 5 Medium / 2 Low；全部 10 项经主管逐条源码核实均成立，其中「明确旧攻击总值被自动激活武器方案覆盖」按实际触发面仲裁定级为 Medium、`离线独立棋子漏待核提示` 与子代理 B 共同命中定级为 Low）；
    - 子代理 B（`gemini-4-neon` / `xhigh` / `long_context`）：首次调用即**完整交付独立报告**（意见：**需返工**，报 1 High / 1 Medium / 1 Low；全部 3 项均与子代理 A 独立一致命中，并确认 `H3`/`M2`/`M4`/`M6`/`L2`～`L4` 彻底闭环）。
  - **审查主管单路全量门禁与边界复核**：`npm run validate:content`（1,304 条）、`npm run validate:creatures`（6 示例 + 173 核心生物 / 359 用途 / 25 变体 / OGL §15）、`npx tsc --noEmit`、`VITEST_MAX_WORKERS=4 npm test`（111 文件 / 3,698 项）、`npm run build`（0 告警）、`npm run build:exporter`、`npm run build:creatures` 及 `unzip -tq dist/pf1-reborn-creatures-core.zip` 全绿；清单统一对齐 `1.4.49`（保留 `1.4.48` 兼容白名单，样板 `1.0.0`、核心生物 `1.1.0` + `minimum: "1.4.30"`），未触碰 `P17C-2` 文档范围，`git ls-files resource` 为 0。`P17C1-H3`、`P17C1-M2`、`P17C1-M4`、`P17C1-M6`、`P17C1-L2`、`P17C1-L3`、`P17C1-L4` 已彻底闭环。
  - **分级问题清单（均经主管逐条源码核实）**：
    - **High（2 项，阻断）**：
      1. **`P17C1-R2-H1`（双模型共同命中：`tokenFields()` 及 `!actualOrigin` 分支解除构筑继承时未重置 `loadout`，缺 BAB 独立棋子继承原型 `build` 武器方案并覆写独立命中与伤害）** — `src/exchange/mapping.ts:332, 349-360, 443-446, 540, 569, 577`、`src/models.ts:154-169, 196`：原型选 `build` 且带装备武器时会生成 `build` 模式 `loadout`（`bonus` 不含 BAB/力量、`flat` 不含力量且默认激活）；独立棋子缺 `stats.bab`（离线常态）时 `actorSystem()` 不输出 `loadout`，`tokenFields()` 与第 569 行仅写 `build: null, bond: null, rulings: null`，导致合成后继承原型 `build` 方案并在 `prepareDerivedData()` 中覆写棋子独立的 `attack.base` 与 `damage`。**修复**：在 `tokenFields()` 第 360 行与 `!actualOrigin` 第 569 行解除继承时显式以默认空 `loadout`（`{ active: "", profiles: [], bypass: "none", bab: 0 }`）作底再展开 `system`，并补缺 `bab` 原型含武器的 `prepareDerivedData()` 回归。
      2. **`P17C1-R2-H2`（不可解析的旧次数上限公式被静默降为 `undefined` 并回退职业公式，已消耗能力可能误判满额自动授次）** — `src/exchange/legacy-items.ts:149, 168-169`、`src/exchange/equipment.ts:134-136, 159-166, 171-186`：`legacyItem()` 解析 `uses.max ?? uses.maxFormula` 时，对表达式（如 `maxFormula: "4+4"` 或 `@classes.alchemist.level + @abilities.int.mod + 1`）返回 `max: undefined` 却未标记上限不可靠；`equipment.ts:135` `u?.max ?? maximum` 遂用职业公式标准值（如 7）替换原上限（如 8），与剩余次数 `value: 7` 相等后误判满额并自动授予可执行次数。**修复**：保留 `uses` 上限不可解析标记（当 `present(uses.max ?? uses.maxFormula)` 而 `max === undefined` 时记为不可靠或设 `review`），存在不可解析上限时 `uses()` 必须返回 `undefined` 强制回退 `manual`；补回归用例。
    - **Medium（5 项，阻断）**：
      1. **`P17C1-R2-M1`（双模型共同命中：独立棋子从 `build` 原型解除继承并带/继承负向等级时，`drainedLevel()` 仍按原型 `build` 模式提前跳过，缺显式 `hd` 的独立 NPC 回落默认 `battle.level = 1` 误判死亡、PC 丧失职业 HD 回退）** — `src/exchange/mapping.ts:279-286, 526-531, 540, 563, 577, 582`、`src/depth/health.ts:27-30`：`mapping.ts:526` 在 `tokenFields()` 之前即以 `prototype.mapping`（`action: "build"`）调用 `drainedLevel()` 返回 `undefined`，使解除继承后已成手填卡的独立棋子无 `creature.level`。**修复**：在 `tokenFields()` 后若判定已解除继承（`patch.build === null`），改以 `{ action: "fixed" }` 调用 `drainedLevel(r.actor ? r : prototype.row, { action: "fixed" }, levels)` 写入 `patch.creature`（含 `0` 时追加 `unknownHDNote`），并补回归。
      2. **`P17C1-R2-M2`（在线 `fixed` 角色明确恢复的 `attack.base` 在存在已装备武器时被自动激活的重组武器方案静默覆盖）** — `src/exchange/mapping.ts:319-330, 443-446`、`src/models.ts:164-169, 196`、`tests/p17c1-migration.test.mjs:244-261`：当旧角色提供明确 `attack.total`（如 9，经 `H2` 还原基值 11）且持用武器（重组为 7）时，`mapping.ts:445` 无条件将 `loadout.active` 设为 `profiles[0].id`，导致 `models.ts:196` 用 `scheme.bonus`（5）覆写还原后的 `attack.base`（9）；`H2` 测试本身也因删除武器而绕过此路径。**修复**：`fixed` 模式存在明确 `attack` 总值且与首把武器重组总值不等时，仍保留武器方案于 `profiles` 但将 `active` 置 `""` 并提示 GM 核对切换；补保留武器的 `H2` 回归。
      3. **`P17C1-R2-M3`（`fixed` 模式复合弓未保留评级与力量伤害参数，临时力量增减/吸取/伤害跨越评级阈值时命中 `-2` 惩罚与伤害被冻结）** — `src/exchange/equipment.ts:283-312`、`src/models.ts:174-178, 196-197, 213`：`equipment.ts:310-311` 仅在 `mode === "build"` 写入 `strengthDamage`/`composite`/`compositeCap`，且 `models.ts:213` 对 `s.magic.bow` 直接传 `0` 伤害差量、未算 `bowPenalty()` 差值。**修复**：在 `fixed` 模式为复合弓保留 `strengthDamage`/`composite`/`compositeCap`（或等价基准），在 `models.ts` 对 `!s.build && !pet` 同步按 `bowPenalty()` 与 `strengthDamage()` 差量更新命中与伤害，不重复叠加初始力量；补跨越评级阈值回归。
      4. **`P17C1-R2-M4`（越界或无法标准化的动作字段在 `readAction()` 阶段蒸发为 `undefined` 且未置 `review: true`，可绕过 `fallback()` 8 类字段拦截）** — `src/exchange/legacy-items.ts:92-121`、`src/exchange/equipment.ts:214-222`：例如 `enh: { value: 6 }`、`bab: 51`、`range.maxIncrements: 0`、`held: "custom"`、`extraAttacks.type: "custom"` 等超出白名单范围的值在 `readAction()` 中被解析为 `undefined` 且未触发 `review: true`，使 `fallback()` 见不到这些字段并放行自动结算。**修复**：在 `readAction()` 中对全部 8 类字段统一按「原始字段存在且对应标准化结果 === `undefined`（排除已显式白名单空态如 `range.units === "none"`）即 `review = true`」收口，并补回归。
      5. **`P17C1-R2-M5`（在线 `fixed` 负向等级基值还原可使合法技能总值 `10000` 增至 `10001`，触发 `manualSkillsSchema` 失败致整张技能表不可用）** — `src/exchange/pf1-actor.ts:17-22`、`src/exchange/mapping.ts:320-329`、`src/character/manual.ts:89-94`：`basis(s.total)` 未按 `manualSkillSchema`（`[-10000, 10000]`）复验边界，单项超限即导致打开角色卡时 `manualSkillsSchema.safeParse()` 整组失败并替换整个技能表为「技能数据需核对」。**修复**：还原后逐项校验边界，超界单项置 `total: null` 并追加明确待核备注，保证其余技能与契约完好；补回归。
    - **Low（3 项，建议一并收口）**：
      1. **`P17C1-R2-L1`（双模型共同命中）** — `src/exchange/mapping.ts:320-321, 537-539`：离线独立棋子含或继承负向等级时，调用 `actorSystem()` 传丢弃数组 `[]` 且未传 `levels`，缺失「离线攻击、战技、豁免、先攻和技能是否已扣负向等级无法确认，未自动补差，请核对」审计备注。
      2. **`P17C1-R2-L2`** — `src/character/manual.ts:18-25`：本轮 `L1` 修改 `if (!kind || kind==="knowledge" && !row.branch) return base;` 导致非标准技能家族（如 `lore`、`artistry`）的子技能不再拼接 `row.branch`（回归）。
      3. **`P17C1-R2-L3`** — `tests/p17c1-equipment.test.mjs:170-179`：`H4` 参数化测试对 `"Bomb"` 复用冷伤 `touch` 动作，受 `variant` 守卫影响存在假阳性，应为炸弹使用标准火焰动作夹具并配明确满额正向对照。

---

### [需返工] v1.4.48 · P17C-1-MigrationAndStatBreakdown（迁移全链路大升级 + 核心数值悬停拆解 + 紧凑卡/羊皮纸防御伤情补齐）
- **交付版本**：`v1.4.48`（基于 `7281950`；请用 `git diff 7281950..HEAD` 核验）
- **本轮核心范围**：
  - **迁移导出器与分包验真（`N04`/`U7.1`/`A15`/`F-11`）**：单语清晰 A/B 导出选项（A 仅数据+清单，B 全部媒体+数据 ≤85 MiB 单包、>85 MiB 自动分卷下载并立即释放内存）、2×2 媒体估算卡片弹窗与「开始导出/取消」、末包 `bundle-sha256.txt` 记录前列分包整包与末包内件 SHA-256；v14 导入端支持多选分卷与补卷且落库前先验验真（缺卷/乱序/错卷/单字节改动均零落库，100% 兼容既有单包）；展示 `A15` 保真度矩阵与缺项预告，并闭环 `F-11`（版本冲突保留旧目标时向下游新引用日志/滚动表传播待核标记）；
  - **迁移/手填角色保真、技能、休息与战斗装配（`A03`/`AUD-BUG-05`/`U7.2`）**：修复在线导入六维/`loadout.bab`/`attack.cmb` 丢失并补齐在线/离线 `nonlethal`、棋子差量与 `actual()` 真实读回；完整提取旧 PF1 主/子技能并补齐三主题手填/迁移技能页（查看/编辑/投骰/点名）；打通已核定 HD 的 `!system.build` 手填/迁移 PC 角色卡休息/时间面板/全队扎营与战外动物属性 Buff（未知 HD 提示核定不猜 1）；解析旧穿戴装备防御与常驻魔装修正（不与静态手填总值重复叠加）、自动生成持用武器 `loadout.profiles` 攻击方案、按 ID/名称挂载高频标准职业主动能力模板并以旧 `system.actions[]` 纯数值白名单兜底（彻底忽略旧 JS 脚本）；
  - **场景坐标系零偏移（`M04`）**：导出记录源 `dimensions.sceneX/sceneY` 与 `background.offsetX/offsetY`，导入写入 v14 `levels[0].textures.offsetX/offsetY` 并对棋子/墙体/灯光/图块/区域做像素级原点差校正；
  - **核心数值绿红悬停拆解与防御伤情补齐（`U1.2`/`AUD-BUG-09`）**：三主题角色卡对 AC（含接触/措手不及）、六维、三豁免、先攻、CMB/CMD 展示「基础 + 绿/红调整总值」及悬停/聚焦逐条来源明细（严格遵守未鉴定防剧透红线）；`compact.ts` 与 `parchment.ts` 通过 `guards(actor)` 聚合展示复合 DR、五能量抗性/免疫/易伤及非致命伤/流血/负向等级/`healthState`；
  - **版本与防返工边界**：系统与导出器对齐 `1.4.48`（保留 `1.4.47` 等兼容白名单，独立样板 `1.0.0`、核心生物 `1.1.0` + `minimum: "1.4.30"`），产出 `docs/p17c1-migration-breakdown-acceptance.md`、`docs/p17c1-migration-breakdown-deferred-issues.md`、`RELEASE_NOTES_v1.4.48.md`，未触碰 `P17C-2` 文档范围（`MODDING.md`/`FEATURE_INDEX.md`/`README`/`ROADMAP`）。
- **验证结果**：
  - 独立门禁校验（自动调度官复跑）：`npm run validate:content`（1,304 条）、`npm run validate:creatures`（6 示例 + 173 核心生物 / 359 用途 / 25 变体 / OGL §15）、`VITEST_MAX_WORKERS=4 npm test` 111 个测试文件、**3,666 项全部通过**（较 `v1.4.47` 新增 75 项回归），禁止痕迹与本地端口扫描均为 0，`git ls-files resource` 为 0；
  - 开发侧完整构建与实机：单路 `VITEST_MAX_WORKERS=4 npm run package`、`npm run build:creatures`、四份 ZIP `unzip -tq` 全绿；三路 Gemini 4 Neon 只读复核意见已收敛；14.360 隔离双端实机覆盖三卷验真、旧单包、冲突引用、三主题技能/休息、SBC 防御、迁移卡战斗撤回及场景两轴 0 像素偏差（演练后已关浏览器停服清临时目录）。
- **审核结论**：**需返工**（`0 Critical / 4 High / 6 Medium / 4 Low`；对比基线 `7281950..df295ae`）
  - **双盲子代理签收状态**：
    - 子代理 A（`gpt-6.3-astra` / `xhigh` / `long_context`）：首次调用即**完整交付独立报告**（意见：**需返工**，报 4 High / 6 Medium / 2 Low；其中全队点名不支持自定义子技能属跨模式既有范围，知识分支入口项合并入 `P17C1-L1`，其余 11 项均经主管源码复核成立）；
    - 子代理 B（`gemini-4-neon` / `xhigh` / `long_context`）：首次调用即**完整交付独立报告**（意见：**需返工**，报 0 High / 1 Medium / 2 Low，全部 3 项均经主管源码复核成立并与子代理 A 形成互补）。
  - **审查主管单路全量门禁与边界复核**：`npm run validate:content`（1,304 条）、`npm run validate:creatures`（6 示例 + 173 核心生物 / 359 用途 / 25 变体 / OGL §15）、`npx tsc --noEmit`、`VITEST_MAX_WORKERS=4 npm test`（111 文件 / 3,666 项）、`npm run build`（0 告警）、`npm run build:exporter`、`npm run build:creatures` 及 `unzip -tq dist/pf1-reborn-creatures-core.zip` 全部通过；系统/导出器清单对齐 `1.4.48`（保留 `1.4.47` 等兼容白名单，样板 `1.0.0`、核心生物 `1.1.0` + `minimum: "1.4.30"`），未触碰 `P17C-2` 文档范围，`git ls-files resource` 为 0。分卷导出与先验 SHA-256 零落库拦截、三主题悬停拆解与玩家视角防未鉴定剧透、`compact.ts`/`parchment.ts` `guards(actor)` 聚合展示、在线/离线场景原点与图块锚点基础链路均已核验通过。
  - **分级问题清单（均经主管逐条源码核实）**：
    - **High（4 项，阻断）**：
      1. **`P17C1-H1`（离线独立棋子挂接 `build` 原型未解除构筑继承，独立派生值被职业骨架重算覆盖）** — `src/exchange/mapping.ts:512-545`（对比在线分支 `mapping.ts:558-563`）、`src/models.ts:217-239`：离线独立棋子分支（`if (r.actor?.offline)`）未检查 `prototype.mapping.action === "build"` 也未写入 `{ build: null, bond: null, rulings: null }`，合成后继承原型 `system.build` 并在 `prepareDerivedData()` 中被 `character(actor, body)` 重算覆盖独立 HP 上限/AC/豁免/CMB 等。**修复**：复用在线分支的 `separate` 解除继承决策，对存在非 `nonlethal` 独立派生覆盖的离线独立棋子保留完整手填快照并置 `build/bond/rulings: null`，补齐经真实 `prepareDerivedData()` 派生后的离线回归。
      2. **`P17C1-H2`（`fixed` 模式导入含负向等级的旧角色时，对已含负向等级减值的实时总值造成二次扣减）** — `src/exchange/exporter.ts:47-77`、`src/exchange/mapping.ts:264-267, 291, 305-324`、`src/models.ts:184-212`、`src/character/manual.ts:24-34`：导出取旧 PF1 实时总值（已扣除负向等级减值），导入时仅 `maximumWithLevels()` 还原了 `hp.max`（`+5*neg`），`fort`/`ref`/`will`/`cmb`/`cmd`/`init`/`attack.base`/`manualSkills[].total` 原样写入后又被新系统运行时再次扣减 `levelPenalty(actor)`，导致双重扣减且解除负向等级后数值永久偏低。**修复**：对明确来自旧实时总值的手填派生总值建立负向等级基值还原（离线无法确认项保留待核提示不盲猜），补齐负向等级导入/读回/恢复回归。
      3. **`P17C1-H3`（随包媒体安装失败仍创建缺媒体文档并签收正式收据，导致修复存储后同包重导无法补齐）** — `src/exchange/media.ts:683-702`、`src/exchange/importer.ts:89-94, 183-229`：当 `m.included === true` 的随包媒体在 `restoreMedia()` 遭遇 `installMedia()` 或校验失败时，异常被吞入 `issues` 仅置空路径，`importer.ts:220` 仍继续 `writeOne(p, data)` 创建缺失媒体/丢弃音轨的文档并签收正常 `receipt`；后续按边界说明「恢复文件后以同一套卷和相同映射重试」时，`inspectPlan()` 命中收据返回 `"已导入"` 跳过新增与媒体安装分支，永远无法补齐。**修复**：区分允许延后的外部缺失引用与随包媒体安装/校验失败，后者应阻断依赖文档落库签收（标记 `failed` 保留现场），使故障恢复后同包重导可完整安装媒体、创建并签收。
      4. **`P17C1-H4`（标准主动能力与兜底动作在 `remaining` 缺失时默认授予满额可执行次数）** — `src/exchange/equipment.ts:134-136, 165, 182, 210, 219`、`tests/p17c1-equipment.test.mjs:135-143`：`uses()` 允许 `u?.remaining === undefined` 直接返回公式/标称上限 `max`，导致缺失 `uses` 或缺 `uses.value` 的炼金炸弹、学派/领域/血脉能力及兜底动作被静默授予满额可执行次数，直接违背 `docs/p17c1-migration-breakdown-deferred-issues.md:8`「未确认的……剩余次数……不凭空补足」约定。**修复**：仅当存在明确且已确认的 `u?.remaining === max` 时自动启用计数结算，`remaining === undefined` 一律回退带 `manual` 核对提示的模板并修正对应单元测试。
    - **Medium（6 项，阻断）**：
      1. **`P17C1-M1`（`equipment.ts` `fallback()` 遗漏多项已解析动作字段拦截，导致带增强/自定义 BAB/射程单位/重击/迭代/握持的接触攻击静默丢弃参数自动结算）** — `src/exchange/equipment.ts:194-224`、`src/exchange/legacy-items.ts:82-123`：`readAction()` 合法解析 `enhancement`、`bab`、`rangeUnit`（如 `close`/`medium`/`long`/`reach`/`spec` 且 `range` 为空）、`critRange`、`critMult`、`iterative`、`increments`、`hold` 均不设 `a.review = true`，而 `fallback()` 仅检查 `(a.range ?? 0) > 0`。**修复**：在 `fallback()` 的 `manual` 守卫中显式补齐上述 8 类参数拦截并补回归测试。
      2. **`P17C1-M2`（手填技能与全队点名未执行仅受训技能 `trained` 在 `rank === 0` 或未知级数时禁止自动投骰约束）** — `src/character/manual.ts:24-34, 93-95`、`src/depth/party.ts:34-45`：手填模式仅查 `row.total !== null`，使旧卡导出 `rank: 0`（或 `rank: null`）的法术辨识/解除装置/使用魔法装置等 `trained` 技能仍开放 `d20` 按钮与全队点名投骰。**修复**：统一仅受训技能可投骰资格检查，对 `trained && !(rank > 0)` 显示数值但暂停自动投骰与点名。
      3. **`P17C1-M3`（`fixed` 模式迁移武器方案强设 `ability: "manual"`，临时属性增益/吸取时命中冻结而伤害联动变化）** — `src/exchange/equipment.ts:297`、`src/models.ts:198-212`、`src/lab/relations.ts`：`!s.build` 模式下 `models.ts:198-199` 的 `str`/`dex` 仅为临时/体型/吸取/伤害的变化差量，强设 `"manual"` 导致蛮牛之力/猫之优雅/变巨术/力量伤害下命中零变动而伤害变动，并使 `relations.ts` 丢失敏捷近战识别。**修复**：对 `fixed` 模式下 `str`/`dex` 方案保留真实 `ability`（非 `str`/`dex` 才落 `"manual"`），补临时属性起效/到期/撤回与属性伤害回归。
      4. **`P17C1-M4`（六维属性未纳入迁移签收 `Snapshot`/`actual()`/`differences()` 读回对比）** — `src/exchange/contract.ts:21-26`、`src/exchange/native.ts:204-231`、`src/exchange/importer.ts:230-236`：目标角色因构筑重算、种族调整或独立棋子继承导致实际六维偏离源角色时，签收差异报告无法暴露该偏差。**修复**：在 `Snapshot`、`actual()` 与 `differences()` 补齐六维读回对比（缺失保持 `null` 不补零，兼容旧包）。
      5. **`P17C1-M5`（手填 HD 编辑器清空操作丢失普通 PC 的可靠导入 HD，与界面提示「留空沿用可靠导入值」相悖）** — `src/exchange/mapping.ts:317`、`src/character/daily.ts:40-44`、`src/character/sheet.ts:165-180`：普通无负向等级 PC 仅把可靠导入 HD 存于 `system.manualHD` 而未写入 `creature.level`，GM 改写后再按提示留空会把 `manualHD` 置 `null` 永久丢失原值并退回未核定。**修复**：分离可靠导入 HD 与 GM 覆写 `manualHD`，清空仅删覆写并回退可靠导入值。
      6. **`P17C1-M6`（已知离线世界代际 `generation` 未传入 `sceneCoordinates()`，仅世界头声明 v9 的旧六角网格场景误判 `hexKnown = false`）** — `src/exchange/offline/convert.ts:121`、`src/exchange/offline/scene.ts:130-141, 181, 229`：`sceneData()` 接收了 `generation` 却未传给 `sceneCoordinates()`，v9 场景无 `_stats.coreVersion` 导致跳过六角网格留白原点计算与平移。**修复**：向 `sceneCoordinates()` 透传 `generation` 参与 `major`/`legacyHex`/`hexKnown` 判定并补回归测试。
    - **Low（4 项，非阻断建议一并收口）**：
      1. **`P17C1-L1`** — `src/character/manual.ts:17-22, 104-107`：手填技能表知识分支未剥离默认括号显示为「知识（奥秘） (分支名)」，且知识类 `+ 分支` 入口仅挂在 `knowledgeArcana`。
      2. **`P17C1-L2`** — `src/exchange/pf1-actor.ts:17-22`、`src/exchange/mapping.ts:198-212`、`src/character/manual.ts:104`：`manualSkillSchema` 未约束 `s.id.includes(":") === Boolean(s.branch)`，畸形无分支子项可通过校验并在 `mappedBuild()` 重复扣减技能点预算并覆盖级数。
      3. **`P17C1-L3`** — `src/exchange/contract.ts:43-54`、`src/exchange/offline/geometry.ts:57-104`：路径型区域形状（`path`）不在当前形状联合契约内，建议在边界文档明确支持的 Region 形状白名单或补充支持。
      4. **`P17C1-L4`** — `tests/p17c1-migration.test.mjs:161-186`：`F-11` 回归测试引用方日志 `pages: []`、滚动表 `results: []`，建议补充真实页面正文与非空表项以端到端断言正文重写与 `documentUuid`。

---

### [已验收封板] v1.4.47 · P17B-GrowthSearchAndCombatPolish 特批极窄定向收口补丁
- **交付版本**：`v1.4.47`（基于 `a0e2fdf`；请用 `git diff a0e2fdf..HEAD` 核验）
- **特批范围核对（仅限监督会话批准的 4 个业务文件 + `contract.ts` 版本兼容白名单）**：
  - `P17B-R3-M1`（Medium）：`src/depth/health.ts` `restRisk()` 收集 `[now, until]` 及起点前尚未清理的全部属性增益（`timerAbilityBonus(t)`）去重到期时刻并按升序逐刻模拟 `syncTimerCon` + `profile(...).status`，拦停首个 `unsafeRest` 时刻；`src/time/panel.ts` 放宽至 `e.expired.some(t => !!timerAbilityBonus(t))`；
  - `P17B-R3-M2`（Medium）：`src/economy/ledger.ts` 废弃依赖 `actor._stats?.modifiedTime` 的 `stableRevision`，改为非空生命/生存/体质计时快照凭据 `vitalsStamp(actor)`（覆盖 `hp.value`/`hp.temp`/`nonlethal`/`survival.{stable,dead,bleed}`/`abilityDamage`/`abilityDrain`/`negativeLevels` 与当前 `conHP` 计时器集合），重叠纯计时早操依次撤回对称恢复原稳定态，中途发生伤疗/状态往返写入或旧流水凭据缺失均不误恢复稳定；
  - `P17B-R3-L1`（Low）：`src/time/panel.ts` 勾选角色休息但取消勾选效果结算（`!selection.effects`）且存在到期属性增益时明确阻断并提示；
  - `P17B-R3-L2`（Low）：`src/content/quick-actions.ts` 环级选择器键失效时返回 `undefined` 而非静默回退到其他职业；
  - 版本统一 `1.4.47`（`src/exchange/contract.ts` 保留 `1.4.46` 兼容，独立样板 `1.0.0`、核心生物 `1.1.0` + `minimum: "1.4.30"` 不变），新增 `RELEASE_NOTES_v1.4.47.md`，未触碰 `P17C`/`MODDING.md`/`README`/`ROADMAP`。
- **验证结果**：
  - 独立门禁校验（自动调度官复跑）：`npm run validate:content`（1,304 条）、`npm run validate:creatures`（6 示例 + 173 核心生物 / 359 用途 / 25 变体 / OGL §15）、`VITEST_MAX_WORKERS=4 npm test` 104 个测试文件、**3,591 项全部通过**（较 `v1.4.46` 新增 25 项回归），`src/` 仅改 4 个特批业务文件 + `contract.ts`，禁止痕迹扫描 0 命中，`git ls-files resource` 为 0；
  - 开发侧完整构建：单路 `VITEST_MAX_WORKERS=4 npm run package`、`npm run build:creatures`、4 份 ZIP `unzip -tq` 全绿；Gemini 4 Neon 只读复核补充的起点前过期属性增益与生命/生存状态往返写入均已先红后绿修复；未启动临时服或浏览器。
- **审核结论**：**通过（已验收封板）**（复审基线 `a0e2fdf..4e34208`，18 文件 +256/-39；主管单路复跑全量门禁 `validate:content`、`validate:creatures`、`tsc --noEmit`、`VITEST_MAX_WORKERS=4 npm test` 104 文件 / 3,591 项、`build`（0 告警）、`build:exporter`、`build:creatures`、`unzip -tq dist/pf1-reborn-creatures-core.zip` 全绿，业务源码严格限定 4 个特批文件 + `contract.ts`，清单对齐 `1.4.47`（保留 `1.4.46` 导入兼容，独立样板 `1.0.0`、核心生物 `1.1.0` + `minimum: "1.4.30"` 不变），未触碰 `P17C`/`MODDING.md`/`README`/`ROADMAP`，`git ls-files resource` 为 0）：
  - **双盲子代理签收状态**：
    - 子代理 A（`gpt-6.3-astra` / `xhigh` / `long_context`）：首次调用即**完整交付独立报告**（确认 `R3-M1`、`R3-L1`、`R3-L2`、常规 `R3-M2`、版本与 4 文件严格边界全部通过；另提 1 项预留 `stableHP` 到正向 `apply(timed)` 异步窗口内外部并发修改 `survival.stable` 的防御深度疑虑，经主管核对源码：`system.survival.*` 受 `protectedPath` 守卫仅限指定正式 GM 写入且 `commitInTurn()` 持有 `turnWrite` 单写锁，单 GM 单窗口合法前提下无并发改写路径，定级为非阻断 Low）；
    - 子代理 B（`gemini-4-neon` / `xhigh` / `long_context`）：首次调用即**完整交付独立报告**（意见：**通过**，`0 Critical / 0 High / 0 Medium / 0 Low`）；
  - **最终分级**：**`0 Critical / 0 High / 0 Medium / 1 Low`**，满足 `0 Critical / 0 High / 0 Medium` 及双模型完整签收门槛，`P17B-GrowthSearchAndCombatPolish` 正式验收封板：
    - 非阻断记录（1 Low）：`P17B-R4-L1`（`src/economy/ledger.ts:479-493, 882-887`）正向 `apply(timed)` 时可顺手复核当前 `hp.value === s.stableHP && survival.stable` 作为多标签并发防御深度增强。

---

### [需返工] v1.4.46 · P17B-GrowthSearchAndCombatPolish 第二轮双盲复审收口补丁
- **交付版本**：`v1.4.46`（基于 `24a9aa0`；请用 `git diff 24a9aa0..HEAD` 核验）
- **本轮补丁范围（闭环 `v1.4.45` 双盲复审全部 1 High + 4 Medium + 4 Low 及复核补充 2 边界）**：
  - `P17B-R2-H1`（High）：`src/depth/{health,receipt,party}.ts`、`src/time/panel.ts` `restRisk()` 模拟 `[now, until]` 体质/属性增益到期后实际生命态（含非致命/顽强/属性耗尽）及时拦停濒死或死亡；扎营与时间面板统一先结到期体质扣血再按到期后上限恢复休息 HP（可整笔撤回）；
  - `P17B-R2-M1` & `P17B-R2-M2`（Medium）：`src/time/effects.ts`、`src/depth/health.ts`、`src/character/dashboard.ts`、`src/economy/ledger.ts` 新计时记录首次实得 HP 增量（含 0 收益与重叠共享，兼容 1.4.45 布尔与更早计时）杜绝穿脱腰带错扣/白嫖；负血稳定者体质回落不破坏原稳定态（仅由 `>= 0` 跌 `< 0` 置未稳定，跨死亡线正常判死）；
  - `P17B-R2-M3` & `P17B-R2-M4`（Medium）：`src/depth/party-invites.ts` 发布公开结果前遇校验失败仅清除本次未发布的 `claimFlag` 不锁死最早合法回执；`src/content/search.ts` 先按索引/译名/别名分档再按需水合文档（173 条单字母命中显示 5 条仅读 5 份完整文档，高级筛选不受普通预算截断）；
  - `P17B-R2-L1`～`L4`（Low）：`wizard.ts` `summary()` 确认框标题扣除战斗负级 HP；`growth-spells.ts` 法师首级免费额度对齐永久智力；`dashboard.ts`/`drop.ts` 环级下拉改存稳定 `book-level` 键；`tools/public-bundle.mjs` 按解析路径核对 `.js`/`.mjs` 后缀；版本统一 `1.4.46`（兼容 `1.4.45`，独立样板 `1.0.0`、核心生物 `1.1.0` + `minimum: "1.4.30"` 不变），新增 `RELEASE_NOTES_v1.4.46.md`，未触碰 `P17C`/`MODDING.md`/`README`/`ROADMAP`。
- **验证结果**：
  - 独立门禁校验（自动调度官复跑）：`npm run validate:content`（1,304 条）、`npm run validate:creatures`（6 示例 + 173 核心生物 / 359 用途 / 25 变体 / OGL §15）、`VITEST_MAX_WORKERS=4 npm test` 104 个测试文件、**3,566 项全部通过**（较 `v1.4.45` 新增 26 项回归），禁止痕迹扫描 0 命中，`git ls-files resource` 为 0；
  - 开发侧完整构建：单路 `VITEST_MAX_WORKERS=4 npm run package`、`npm run build:creatures`、4 份 ZIP `unzip -tq` 全绿；两路 Gemini 4 Neon 只读复核补充 2 边界均已先红后绿修复；未启动临时服或浏览器。
- **审核结论**：**需返工**（复审基线 `24a9aa0..468615a`，37 文件 +501/-139；主管单路复跑全量门禁 `validate:content`、`validate:creatures`、`tsc --noEmit`、`VITEST_MAX_WORKERS=4 npm test` 104 文件 / 3,566 项、`build`（0 告警）、`build:exporter`、`build:creatures`、`unzip -tq dist/pf1-reborn-creatures-core.zip` 全绿，清单对齐 `1.4.46`、`git ls-files resource` 为 0）：
  - **双盲子代理签收状态**：
    - 子代理 A（`gpt-6.3-astra` / `xhigh` / `long_context`）：首次调用即**完整交付独立报告**（意见：需返工，指出 1 High / 2 Medium / 1 Low）；
    - 子代理 B（`gemini-4-neon` / `xhigh` / `long_context`）：首次调用即**完整交付独立报告**（意见：需返工，指出 0 High / 1 Medium / 0 Low）；
    - 经主管逐条核验源码仲裁，确认 `P17B-R2-M1`、`M3`、`M4`、`L1`、`L2`、`L4` 与防返工/版本边界已全部闭环；仅剩 **`0 Critical / 0 High / 2 Medium / 2 Low`**（集中于 3 个业务文件，适合特批极窄定向补丁一次清零封板）。
  - **Medium（2 项，须封板前闭环）**：
    1. **`P17B-R3-M1`（双盲独立重合命中：`restRisk()` 与时间面板 `plan()` 仅以体质计时器到期刻为锚点，漏检独立或非同步到期的非体质属性增益引发顽强失效/濒死）**：`src/depth/health.ts:39-53`、`src/time/panel.ts:147-153` — `restRisk()` 仅收集 `entries.filter(conTimer)` 并在单刻 `at = Math.max(now, ...con.map(t => t.end))` 模拟；当顽强角色仅靠牛之力量等非体质增益维持非无助态，或熊之坚韧与非体质增益分时到期时，漏检真正跌入 `dying` 的时刻，时间面板与角色卡休息直接放行让濒死角色睡满 8h 回血。请在 `restRisk()` 中收集 `[now, until]` 内全部属性增益（`timerAbilityBonus(t)`）的各去重到期时刻升序遍历模拟，命中首个 `unsafeRest` 即拦停，并在 `time/panel.ts:147` 放宽为 `e.expired.some(t => !!timerAbilityBonus(t))`。
    2. **`P17B-R3-M2`（`ledger.ts` 早操撤回 `stableRevision` 漏判 `undefined === undefined` 且重叠早操依次撤回丢失原稳定态）**：`src/economy/ledger.ts:453-456, 842-847` — ① 若 `actor._stats?.modifiedTime` 与 `s.stableRevision` 均为 `undefined`，`===` 相等比较绕过保护；② 重叠施加早操 A（−3 稳定 → +7）与早操 B（仅增计时器不改血，推进 `modifiedTime`）后依次撤回 B 再撤回 A，因 `modifiedTime` 已变，A 无法恢复原稳定态而变回濒死。请改用仅随生命/生存写入变更的稳定凭据（并要求凭据非空），确保无伤疗纯计时连续撤回对称恢复稳定态。
  - **Low（2 项，建议顺手一并收敛）**：
    1. **`P17B-R3-L1`**：`src/time/panel.ts:145-153` 当 GM 勾选「休息」但刻意取消勾选「结算到期效果」且角色存在影响休息上限的到期属性增益时，建议阻止或提示先勾选效果结算，避免沿用已到期增益上限回血。
    2. **`P17B-R3-L2`**：`src/content/quick-actions.ts:54-66` 角色卡存在 `[data-dashboard-circle]` 选择器但选中的旧键已失效时，`currentQuickBook()` 建议返回 `undefined` 要求重选而非静默回退至其他职业。

---

### [需返工] v1.4.45 · P17B-GrowthSearchAndCombatPolish 第一轮双盲审查收口补丁
- **交付版本**：`v1.4.45`（基于 `3f732b8`；请用 `git diff 3f732b8..HEAD` 核验）
- **本轮返工范围（闭环 `v1.4.44` 双盲审查全部 2 High + 6 Medium + 5 Low 及复核补充 2 边界）**：
  - `P17B-H1` & `P17B-H2`（High）：新增 `tools/public-bundle.mjs` 并在 `tools/pack.mjs` 递归扫描 `dist/pf1-reborn/` 全部 9 个 JS/MJS 分包及其静态/动态导入与再导出合法性；熊之坚韧按受装备/GM 覆写/负级影响后的有效上限差额在施加、到期与撤回时同步增减当前 `hp.value`（计时与生命同笔写入可逆撤回，保留后续伤害/治疗且不抵消非致命伤，旧计时仅收回上限）；
  - `P17B-M1`～`M6`（Medium）：仅法师与自发职业写入 `known`（神术准备职业提示直接预备，显式指定职业/环级失配绝不静默换书）；随从绑定已有 NPC、换主、解绑、主人权限变化/删除及重连全链路同步原生 `ownership`（兼容旧 `bond`，战斗中先撤失权）；无明确次数天生攻击不吃 BAB 迭代，唯一天生主攻 1.5× 正力量加值（不干扰备选方案），复合弓力不足评级扣 `-2` 命中；法师 1 级自动加入获准核心戏法 + 首环 `3 + 永久 INT mod` 免费上限、此后每级跨可施环级合计 2 项免费（不受临时智力干扰）；`Ctrl+Space` 快搜按精确/前缀/子串三档取前项杜绝后置精确匹配被早期截断；
  - `P17B-L1`～`L5`（Low）：`saveLevel()`/预览/撤级统一扣除 `5 * drainedLevels(actor)`；4 级属性加点初始留空须显式选择；公开点名仅允许核准同一邀请最早合法回执；随从早操按申请玩家对主人 `OWNER` 复核；校正验收首段文案；版本统一 `1.4.45`（兼容 `1.4.44`，独立样板 `1.0.0`、核心生物 `1.1.0` + `minimum: "1.4.30"` 不变），新增 `RELEASE_NOTES_v1.4.45.md`，未触碰 `P17C`/`MODDING.md`/`README`/`ROADMAP`。
- **验证结果**：
  - 独立门禁校验（自动调度官复跑）：`npm run validate:content`（1,304 条）、`npm run validate:creatures`（6 示例 + 173 核心生物 / 359 用途 / 25 变体 / OGL §15）、`VITEST_MAX_WORKERS=4 npm test` 104 个测试文件、**3,540 项全部通过**（较 `v1.4.44` 新增 58 项回归），禁止痕迹与本机端口扫描 0 命中，`git ls-files resource` 为 0；
  - 开发侧完整构建与实机：单路 `VITEST_MAX_WORKERS=4 npm run package`、`npm run build:creatures`、4 份 ZIP `unzip -tq` 及 9 个产物脚本与 ZIP 逐字节核对全绿；Foundry 14.360 无头双端 6 组真机回放通过（临时服/浏览器/目录已清）；两路 Gemini 4 Neon 只读复核补充 2 处已修复并复验。
- **审核结论**：**需返工**（复审基线 `3f732b8..1e7a260`，47 文件 +1,525/-203；主管单路复跑全量门禁 `validate:content`、`validate:creatures`、`tsc --noEmit`、`VITEST_MAX_WORKERS=4 npm test` 104 文件 / 3,540 项、`build`（0 告警）、`build:exporter`、`build:creatures`、`unzip -tq dist/pf1-reborn-creatures-core.zip` 全绿，清单对齐 `1.4.45`、`git ls-files resource` 为 0）：
  - **双盲子代理签收状态**：
    - 子代理 A（`gpt-6.3-astra` / `xhigh` / `long_context`）：首次调用即**完整交付独立报告**（意见：需返工，指出 2 High / 4 Medium / 3 Low）；
    - 子代理 B（`gemini-4-neon` / `xhigh` / `long_context`）：首次调用即**完整交付独立报告**（意见：通过，指出 0 High / 0 Medium / 1 Low）；
    - 经主管逐条核验源码仲裁，确认 `P17B-H1`、`M1`～`M4`、`M5`（主体）、`L2`、`L4`、`L5` 与防返工/版本边界已闭环；在 `P17B-H2`、`M6`、`L3` 返工实现中确认 **`0 Critical / 1 High / 4 Medium / 4 Low`**，未达 `0 Critical / 0 High / 0 Medium` 封板门槛。
  - **High（1 项，须封板前闭环）**：
    1. **`P17B-R2-H1`（扎营与时间面板先执行 8h 休息回血、后结算途中到期的熊之坚韧扣血，且 `restRisk()` 未拦阻即将到期的体质致死/濒死）**：`src/depth/receipt.ts:17-24`、`src/time/panel.ts:222-231`、`src/depth/health.ts:34-45` — 5 HD、原始 CON 8、挂熊之坚韧（CON 12）当前 1 HP 且 1 分钟后到期的角色点击扎营 8 小时，真实时间序到期扣 10 HP 为 `-9 HP ≤ -8` 即死；现行逻辑先加休息 5 HP 再扣 10 HP 变为 `-4 HP` 逃避死亡。请在 `restRisk()` 中模拟 `[now, until]` 内即将到期的 `conHP` 计时器（若会跌入濒死/死亡立即拦停提示 GM 分段处理），并在 `restedImage()` 与 `time/panel.ts` 统一先结算到期体质扣血、再按休息上限恢复。
  - **Medium（4 项，均须封板前闭环）**：
    1. **`P17B-R2-M1`（熊之坚韧仅存布尔 `conHP` 未记录实得 HP，生效期穿脱 +4 CON 腰带或改 GM 覆写致到期错扣/白嫖生命）**：`src/time/effects.ts:14`、`src/depth/health.ts:103-115`、`src/character/dashboard.ts:149-161` — 已穿 +4 CON 腰带（15/40）施加熊之坚韧实发 0 HP，脱腰带后法术到期按届时差额倒扣 10 HP 成 5/30；反之裸体施加得 +10 HP 后穿腰带再到期则白嫖 10 HP。请记录实际发放的体质 HP 增量或将装备穿脱同步纳入体质上限差额结算，保证加多少还多少并补齐穿脱腰带/覆写回归。
    2. **`P17B-R2-M2`（`syncTimerCon` 对 `shift < 0` 无条件清除 `stable: false`，负血已稳定角色在熊之坚韧到期时无故变回濒死）**：`src/depth/health.ts:108-125`、`src/economy/ledger.ts:841-846` — 负血稳定角色（−7 HP, `stable: true`）受法术增益升至 −3 HP 后自然到期退回 −7 HP（期间无伤害），被强行置 `stable = false` 变回濒死；早操撤回仅比对 `next.hp === restoreStableHP` 亦无法区分期间伤疗抵消。请区分体质回收与实际伤害：原本即负血稳定者仅在跌破死线时封死，不再因体质回落破坏既有 `stable`（仅由 `>= 0` 跌入 `< 0` 时置未稳定）。
    3. **`P17B-R2-M3`（公开点名并发竞态先写 `claimFlag` 再复核 `firstReceipt`，抛 `Conflict` 后永久锁死邀请）**：`src/depth/party-invites.ts:183-191` — `settlePartyReceipt()` 先持久化 `claimFlag = m.id`，随后复核 `firstReceipt(...) !== m` 或属性变动抛 `Conflict` 时未释放 `claimFlag`，导致未公开结果且连最早合法回执也永久报 `Duplicate` 无法审批。请在尚未创建公开消息前校验失败时安全回滚释放 `claimFlag`（仅当仍为 `m.id`）并补测最早回执恢复可批。
    4. **`P17B-R2-M4`（全局快搜开启 `rankNames` 取消 Actor 合集早停，宽泛词逐条串行 `await pack.getDocument()` 致性能退化）**：`src/content/search.ts:177-194` — 输入单字母等宽泛词对 173 只生物包触发百余次串行 WebSocket 文档加载。请先按索引名称/译文别名分三档有界候选桶，再按优先级仅对命中的有界候选（最多 `f.limit` 条）执行 `getDocument()` 并补宽泛词加载次数上限回归。
  - **Low（4 项，建议顺手收敛）**：
    1. **`P17B-R2-L1`（双审独立重合）**：`src/character/wizard.ts:134` `summary()` 升级/撤级二次确认框标题行仍直接显示 `v.hp`，应统一改为 `advancementMax(d, actor ? drainedLevels(actor) : 0)`。
    2. **`P17B-R2-L2`**：`src/character/growth-spells.ts:18` 法师 1 级免费上限 `spellAllowanceMod()` 扣减 `abilityDrain.int`（与 `casting()` 一致），如需与 `rankBudget()` 统一纯 `permanentInt` 口径可按需对齐并补测。
    3. **`P17B-R2-L3`**：`src/character/dashboard.ts:209-220`、`src/character/drop.ts:432-439` 环级下拉控件建议存稳定 `book-level` 键替代排序下标。
    4. **`P17B-R2-L4`**：`tools/public-bundle.mjs:34-44` 相对引用目标建议校验为 `.js`/`.mjs` 可加载模块。

---

### [需返工] v1.4.44 · P17B-GrowthSearchAndCombatPolish（KM 向导/XP/随属性方案 + 全局检索/原文热切 + 大体型冲锋夹击与桌面打磨）
- **交付版本**：`v1.4.44`（基于 `761bf3a`；请用 `git diff 761bf3a..HEAD` 核验）
- **交付范围**：
  1. **KM 式左概要右分步建卡/升级向导 + 里程碑/XP 经验双模式 + 攻击方案随属性推导（`N03`/`A04`/`A17`/`A18`）**：世界级里程碑/XP 双模式与快/中/慢三档曲线（AoN 表 3–1/12–2）、按 CR 均分出席名册与原子撤回/编年史；重构 `wizard.ts` 为左固定概要 + 右四步（HP/FCB/4 级加点、`sticky` 紧凑双列技能表、专长/子选项、新环法术）且跨步保草稿；攻击方案支持「随属性推导 / 手填总值」（STR 17→18 联动主手/双手 1.5×/副手 0.5×/复合弓/天生攻击，手填不双加并提示待核，撤级完整复原）；
  2. **`Ctrl+Space` 原生全局检索 + 法术筛选断链修复 + 标题栏整页原文热切（`N02`/`A14`/`J-02`）**：绑定 `P17A` 预留快捷键槽的毫秒级全类型检索框（5–30 条跨世界同步、不抢中文输入法、中英混搜与全半角归一、`中文 (English)` 显示、严守玩家可见性与 `J-02` 来源×目标分派不将商品/召唤伪装成免费复制）；`library.ts` 默认预选角色施法职业、原生拖拽交互行与行尾/详情一键加书；标题栏 `[切换] [弹出] [关闭]` 整页语言热切（保留双语标题、纯视图零写库）；
  3. **桌面战斗与跨模块高频联动收口（`AUD-BUG-06`/`11`/`12`/`13`/`15`、`G-02`/`03`、`X-01`～`03`、`J-04`、`A14`/`A18`）**：多格矩形夹击与大体型/长柄冲锋、借机双模结算含免费摔绊；靠墙四向寻锚点放大变形与原格精准复原；P13 智力吸取技能预算修正、超额专长/自发已知上限核对与已读/豁免分离；动物伙伴/魔宠自动继承主人 `OWNER` 权并支持早操（含 4 动物属性 Buff、GM 落账重算剩余秒数）、旧 P3 召唤降级折叠；非致命满额溢真伤 vs 再生与历史校正分离；折磨最大次数/截止点；同名召唤批次短码与退出原因区分；原生通道抵达可见危害单次触发；入口操作权标注、公开点名代投/自投分离与 L2 能力出手清单；
  4. **防返工边界**：未触碰 `P17C`（迁移升级/绿红拆解/文档归档）、`MODDING.md`/`README`/`ROADMAP`，仅交付 `docs/p17b-growth-search-polish-acceptance.md`、`docs/p17b-growth-search-polish-deferred-issues.md`、`RELEASE_NOTES_v1.4.44.md`。
- **验证结果**：
  - 独立门禁校验（自动调度官复跑）：`npm run validate:content`（1,304 条）、`npm run validate:creatures`（6 示例 + 173 核心生物 / 359 用途 / 25 变体 / OGL §15）、`VITEST_MAX_WORKERS=4 npm test` 101 个测试文件、**3,482 项全部通过**（较 `761bf3a` 新增 68 项回归），禁止痕迹与本机端口扫描 0 命中，`git ls-files resource` 为 0；
  - 开发侧完整构建与实机：单路 `VITEST_MAX_WORKERS=4 npm run package`、`npm run build:creatures`、4 份 ZIP `unzip -tq` 全绿；Foundry 14.360 无头双端 12 组全场景回放通过（临时服/浏览器/目录已清）；两路 Gemini 4 Neon 独立复核问题均已修复。
- **审核结论**：**需返工**（审查基线 `761bf3a..955cac9`，106 文件 +5,634/-674；主管单路复跑全量门禁 `validate:content`、`validate:creatures`、`tsc --noEmit`、`VITEST_MAX_WORKERS=4 npm test` 101 文件 / 3,482 项、`build`（0 告警）、`build:exporter`、`build:creatures`、`unzip -tq dist/pf1-reborn-creatures-core.zip` 全绿，清单对齐 `1.4.44`、`git ls-files resource` 为 0）：
  - **双盲子代理签收状态**：
    - 子代理 A（`gpt-6.3-astra` / `xhigh` / `long_context`）：首次调用即**完整交付独立报告**（意见：需返工，指出 2 High / 6 Medium / 2 Low）；
    - 子代理 B（`gemini-4-neon` / `xhigh` / `long_context`）：首次调用即**完整交付独立报告**（意见：需返工，指出 0 High / 3 Medium / 4 Low）；
    - 经主管逐条核验源码仲裁，共确认 **`0 Critical / 2 High / 6 Medium / 5 Low`**，未达 `0 Critical / 0 High / 0 Medium` 封板门槛。
  - **已确认通过的高危板块**：AoN 三档 XP 曲线/CR 奖励表与均分撤回/编年史隔离、KM 四步向导与撤级防护、标题栏整页原文热切零写库零 XSS 与 CSS 作用域、玩家检索权限与 `J-02` 分派不伪装免费复制、`AUD-BUG-06` 多格夹击与大体型/长柄冲锋借机双模、`AUD-BUG-11` 靠墙四向寻锚点与原格复原、`AUD-BUG-12`/`X-02` P13 智力吸取与已读/豁免分离、`G-02`/`03`/`X-01`/`03`/`J-04`/`A14`/`A18`（非致命溢出/再生、有限折磨、同名召唤短码、通道单次触发危害、操作权标注与 L2 能力清单）以及防返工/版本边界均通过。
  - **High（2 项，须封板前闭环）**：
    1. **`P17B-H1`（双盲独立重合命中：动态分包后 `tools/pack.mjs` 仅扫描 29 字节 `main.mjs` 存根，`checkPublicData` 发布合规门禁对 8 个真实业务 chunk 静默失效）**：`tools/pack.mjs:9`、`vite.config.mjs:8`、`src/library.ts:172,178,183`、`src/content/quick-actions.ts:285,294,344` — 新增动态导入使 `vite build` 拆出 9 个文件，`dist/pf1-reborn/main.mjs` 仅为 29 字节入口存根，~3.8 MB 业务逻辑落在另外 8 个 JS chunk；`tools/pack.mjs:9` 仍只读 `main.mjs` 传入 `checkPublicData()`。请遍历扫描 `dist/pf1-reborn/` 下全部 `.js`/`.mjs` 产物并验证相对导入目标存在（或在 `vite.config.mjs` 开启 `inlineDynamicImports: true` 恢复单文件产物）。
    2. **`P17B-H2`（熊之坚韧 `bears-endurance` 只增加 `hp.max` 上限，未同步当前 `hp.value`，违反 PF1 原典体质加值增减生命规则）**：`src/character/rules.ts:204-208, 252`、`src/economy/ledger.ts:447-452`、`src/time/panel.ts:183-193` — 5 HD 角色当前生命 `15/30` 施加熊之坚韧（`+4 CON` → 上限 `+10`）后仅写 `system.timed.entries` 变成 `15/40`（应为 `25/40`）；期间治疗至满血后再到期/撤销未同步扣除当前 HP 亦会导致当前 HP 超上限或未正确归零。请在计时器施加、撤销与到期结算时统一按实得 CON 上限差值同步当前 `hp.value` 并纳入可逆账本（涵盖装备取高、残血、负向等级及随从场景）。
  - **Medium（6 项，均须封板前闭环）**：
    1. **`P17B-M1`（「一键加书 / 拖入法术区」放行神术准备职业写入 `known`，且显式职业筛选失效时被静默改选到兼职另一职业）**：`src/character/drop.ts:269`、`src/content/quick-actions.ts:239-258` — ① `drop.ts:269` 的 `(pick || b.book === "wizard" || spontaneous(b.book))` 与 `quick-actions.ts:244` 允许牧师/德鲁伊/圣武士/游侠写入 `known`（下次日常配置备法会被 `configure.ts:127` 静默清空）；② 用户显式选择 `context.book`（如术士三环未解锁）时，`bindings.length === 1` 回退会静默改写入兼职的法师法术书。请固定要求 `b.book === "wizard" || spontaneous(b.book)`，且显式指定职业/环级时严格匹配失败直接提示，不自动跨职改选。
    2. **`P17B-M2`（随从 `OWNER` 继承仅在新建 `bind()` 时生效，换主人、解绑、绑定已有 NPC 或主人撤权时不同步 `ownership`）**：`src/core/followers.ts:21-24, 96-123`、`src/character/lifecycle.ts:56` — `writeLink()` 与 `syncFollower()` 完全不更新 `ownership`，导致换主/解绑/撤权后原玩家在 Foundry 原生层仍保留 `OWNER (3)` 权限，新主人或绑已有 NPC 的主人却无 `OWNER`。请在 `writeLink()` 与 `syncFollower()` 中同步收敛非 GM `ownership`（解绑重置 `{default: 0}`，绑定/换主对齐 `followerOwnership(master)`）。
    3. **`P17B-M3`（持久天生攻击方案无 `routine` 时错误继承 BAB 迭代攻击，且唯一天生攻击遗漏 1.5× 力量伤害）**：`src/character/loadout.ts:212-218`、`src/lab/volley.ts:31-39`、`src/rules/loadout.ts:36-39` — ① `volley.ts:35` 对无 `routine` 的 `natural`/`secondary` 方案回退 `battle.strikes`，BAB ≥ +6 时错误产生 `0 / -5` 迭代攻击（PF1 天生攻击不随 BAB 获迭代次数）；② `strengthDamage()` 对唯一天生攻击只乘 ×1（与 `forms/mechanics.ts:31-40` 的 ×1.5 不一致）。请将无 `routine` 的天生攻击默认固定为单次 `[0]`，并支持显式「唯一天生攻击（×1.5 STR）」倍率字段。
    4. **`P17B-M4`（复合弓随属性推导在力量不足评级时遗漏命中 `-2` 惩罚）**：`src/rules/loadout.ts:36-39`、`src/character/rules.ts:253-258` — `STR 14 (+2)` 使用 `compositeCap: 4` 的复合弓时伤害按 `+2` 计算，但未对命中扣除力量不足评级的 `-2` 惩罚（区分普通弓与评级 0 复合弓）。
    5. **`P17B-M5`（法师升级向导新增新环法术无免费数量约束，可一次无限免费加入法术书）**：`src/character/growth-spells.ts:29-51, 77-82` — 仅校验了自发施法职业 `limit`，未按 PF1 规则区分法师每级 2 项免费法术（1 级 `3 + INT mod` 个 1 环）与额外抄录/GM 特批。
    6. **`P17B-M6`（`Ctrl+Space` 快搜先按遍历顺序截断 `limit * 2` 再排序，导致世界或靠后合集的精确匹配被遗漏）**：`src/content/search.ts:193, 204-205`、`src/content/quick.ts:361, 389-392` — `limit = 5` 时合集前 10 条子串命中即提前 `break`，导致后续世界/合集中的完全精确同名条目根本无法进入排序。请将精确/前缀/模糊分级桶前移至收集阶段，确保精确匹配绝不被截断。
  - **Low（5 项，建议顺手收敛）**：
    1. **`P17B-L1`**：`src/character/wizard.ts:476-477` `saveLevel()` 计算升级后 HP 增量未像 `revert()` 第 520 行扣减 `5 * drainedLevels(actor)`。
    2. **`P17B-L2`**：`src/character/wizard.ts:94, 321-339` 每 4 级属性加点隐藏域默认预选 `"str"`，应初始留空强制显式选择。
    3. **`P17B-L3`**：`src/depth/party-invites.ts:100-102, 126-138` 公开点名玩家自投未限定仅承认最早一条合法回执，多标签重复提交时 GM 端可出现多按钮。
    4. **`P17B-L4`**：`src/qol/routine.ts:48` 早操目标对随从强制要求调用者为主人 `OWNER`，可确认是否保持保守边界或放宽至出席队友施法者。
    5. **`P17B-L5`（双审重合）**：`docs/p17b-growth-search-polish-acceptance.md:3` 文案“未改审查账本”与同提交新增 `docs/review-ledger.md` 记录不符，顺手修正。

---

### [已验收封板] v1.4.43 · P17A-QuartermasterAndActionBars 特批极窄定向收口补丁
- **交付版本**：`v1.4.43`（基于 `87b7984`；请用 `git diff 87b7984..HEAD` 核验）
- **本轮补丁范围（按监督会话特批严格限定 6 个业务文件 + `contract.ts` 闭环 5 项）**：
  - `P17A-R3-M1`（`src/ux/drafts.ts`、`src/character/compact.ts`）：导出 `syncNPCDraft()` 在 `syncHealth()` 非草稿写入时同步推进 HP/临时 HP `baseline`/`source`（有用户草稿绝不覆盖），收紧 `bindNative()` 同 `root` 保护防止远端改字段抑制重绘后切换紧凑↔完整视图以陈旧 DOM 覆写远端；
  - `P17A-R3-M2`（`src/economy/ledger.ts`）：撤回含 `packDrops` 流水时强制校验目标仍为现役 `roster().vault`，跨库撤回 `recover` 直接抛 `LabError("Blocked")` 拒撤；
  - `P17A-R3-L1`（`src/quarter/state.ts` + 获批连带 `src/quarter/index.ts` 净增 10 行）：`readableLoad()` 改用 `!disclosed(vault, u)` 排除秘密及隐藏公库棋子，将公库棋子/场景/参战者生命周期事件过滤接入已有 `refreshLoads()` 去重刷新承载人派生属性（无关棋子普通移动零触发）；
  - `P17A-R3-L2` & `P17A-R3-L3`（`src/economy/ledger.ts`、`src/hud/bars.ts`）：`deliverReversal()` `persist()` 独立异常提示避免撤回已成却误导失败；自由动作条单格修订号防同格慢拖放 ABA 覆盖；版本统一 `1.4.43`（兼容 `1.4.42`，独立样板 `1.0.0`、核心生物 `1.1.0` + `minimum: "1.4.30"` 不变），新增 `RELEASE_NOTES_v1.4.43.md`，未触碰 `P17B`/`P17C`/`MODDING.md`/`README`/`ROADMAP`。
- **验证结果**：
  - 独立门禁校验（自动调度官复跑）：`npm run validate:content`（1,304 条）、`npm run validate:creatures`（6 示例 + 173 核心生物 / 359 用途 / 25 变体 / OGL §15）、`VITEST_MAX_WORKERS=4 npm test` 95 个测试文件、**3,414 项全部通过**（较 `v1.4.42` 新增 11 项回归），禁止痕迹扫描 0 命中，`git ls-files resource` 为 0；
  - 开发侧完整构建：单路 `VITEST_MAX_WORKERS=4 npm run package`、`npm run build:creatures`、4 份 ZIP `unzip -tq` 全绿；Gemini 4 Neon 独立只读复核与连带刷新补验均通过；未启动临时服或浏览器。
- **审核结论**：**通过（已验收封板）**（复审基线 `87b7984..deecb1f`，22 文件 +281/-45；主管单路复跑全量门禁 `validate:content`、`validate:creatures`、`tsc --noEmit`、`VITEST_MAX_WORKERS=4 npm test` 95 文件 / 3,414 项、`build`（0 告警）、`build:exporter`、`build:creatures`、`unzip -tq dist/pf1-reborn-creatures-core.zip` 全绿，业务源码严格限定 6 个特批文件 + `contract.ts`，`tests/prereq-audit.test.mjs` 仅修 mock 隔离无断言削弱，清单对齐 `1.4.43`（保留 `1.4.42` 导入兼容，独立样板 `1.0.0`、核心生物 `1.1.0` + `minimum: "1.4.30"` 不变），未触碰 `P17B`/`P17C`/`MODDING.md`/`README`/`ROADMAP`，`git ls-files resource` 为 0）：
  - **双盲子代理签收状态**：
    - 子代理 A（`gpt-6.3-astra` / `xhigh` / `long_context`）：首次调用即**完整交付独立报告**（确认 `R3-M2`、`R3-L2`、`R3-L3`、常规 `R3-M1`、版本及特批范围通过；另提 1 项「异步保存 HP 往返内恰好改回旧 `defaultValue` 且不保存反而切紧凑卡」的显示同步边角与 2 项 `L1` 过滤/缓存微调，经主管源码仲裁均定级为非阻断 Low）；
    - 子代理 B（`gemini-4-neon` / `xhigh` / `long_context`）：首次调用即**完整交付独立报告**（意见：**通过**，`0 Critical / 0 High / 0 Medium / 0 Low`）；
  - **最终分级**：**`0 Critical / 0 High / 0 Medium / 3 Low`**，满足 `0 Critical / 0 High / 0 Medium` 及双模型完整签收门槛，`P17A-QuartermasterAndActionBars` 正式验收封板：
    - 非阻断记录（3 Low）：① `P17A-R4-L1`（`src/character/compact.ts:78-87`、`src/ux/drafts.ts:175-183`）异步保存 HP 往返期间将同一 HP 改回恰好等于旧 `defaultValue` 且未保存即切回紧凑卡时，以 `defaultValue` 判定导致显示同步为刚落盘值（后续可统一改查 `NativeDraft.baseline`）；② `P17A-R4-L2`（`src/quarter/index.ts:95-103`）`update*` 含 `actorId`/`tokenId` 变更时未区分更新前关联对象，无关参战者换绑棋子可能多触发一次无害 `refreshLoads()`；③ `P17A-R4-L3`（`src/quarter/state.ts:105-124`）单次负重计算中可按 `(vault, user)` 缓存 `disclosed()` 结果减少大型世界多物品分摊的重复扫描。

---

### [需返工] v1.4.42 · P17A-QuartermasterAndActionBars 第二轮双盲复审收口补丁
- **交付版本**：`v1.4.42`（基于 `1fc9c60`；请用 `git diff 1fc9c60..HEAD` 核验）
- **本轮补丁范围（闭环 `v1.4.41` 双盲复审全部 2 High + 5 Medium + 2 Low）**：
  - `P17A-R2-H1` & `P17A-R2-H2`（High）：`src/economy/ledger.ts`、`src/quarter/{state,orders}.ts` 保留全部 `dropped(a).actors` 参与重量锁定（失联/暂停不再提前解锁，仅放行正式 GM 显式 `recover` 与 `Off`）；彻底解耦界面可见重量与权威规则负重，禁止分配对承载人所有者不可读物品且失权后 GM 与玩家两端（法师/武僧速度、敏限、负重档、AC）严格恒等且零泄露；
  - `P17A-R2-M1` & `P17A-R2-M2`（Medium）：`src/economy/ledger.ts` `clearEmptyLoads()` 仅针对现役公库追加清理步骤（换库后旧箱扫库/移交与撤回不再冲突）并接入 `domain === "craft"` 解决 0 小时团队造物取消退款与旧币幽灵分摊；
  - `P17A-R2-M3`～`M5`（Medium）：`src/character/compact.ts`、`src/ux/drafts.ts` NPC 紧凑卡切完整表单恢复 DOM 时重新绑定草稿基线并保留关窗/远端冲突保护；`src/quarter/orders.ts` 旧式宝箱扫库跳过零充能等 `!tradable` 物品同时保留合法未鉴定密封件整件入库；`src/economy/ledger.ts` 非公库 `domain === "trade"` 宝箱分账遇 `roster.version` 并发冲突自动 `undoInTurn` 补偿回滚；
  - `P17A-R2-L1` & `P17A-R2-L2`（Low）：`src/economy/shop/{pending,receipt}.ts`、`src/economy/ledger.ts` 撤回回执发送失败告知 GM 并于查单幂等补发（只留一份不重复退款）；`src/hud/bars.ts` 区分结构性重置代次与单格写入支持独立空格并发慢拖放；版本统一 `1.4.42`（兼容 `1.4.41`，独立样板 `1.0.0`、核心生物 `1.1.0` + `minimum: "1.4.30"` 不变），新增 `RELEASE_NOTES_v1.4.42.md`，未触碰 `P17B`/`P17C`/`MODDING.md`/`README`/`ROADMAP`。
- **验证结果**：
  - 独立门禁校验（自动调度官复跑）：`npm run validate:content`（1,304 条）、`npm run validate:creatures`（6 示例 + 173 核心生物 / 359 用途 / 25 变体 / OGL §15）、`VITEST_MAX_WORKERS=4 npm test` 95 个测试文件、**3,403 项全部通过**（较 `v1.4.41` 新增 12 项回归），禁止痕迹扫描 0 命中，`git ls-files resource` 为 0；
  - 开发侧完整构建：单路 `VITEST_MAX_WORKERS=4 npm run package`、`npm run build:creatures`、4 份 ZIP `unzip -tq` 全绿；Gemini 4 Neon 独立只读复核未发现范围内遗留缺陷；未启动临时服或浏览器。
- **审核结论**：**需返工**（复审基线 `1fc9c60..ad8a565`，25 文件 +316/-56；主管单路复跑全量门禁 `validate:content`、`validate:creatures`、`tsc --noEmit`、`VITEST_MAX_WORKERS=4 npm test` 95 文件 / 3,403 项、`build`（0 告警）、`build:exporter`、`build:creatures`、`unzip -tq dist/pf1-reborn-creatures-core.zip` 全绿，清单对齐 `1.4.42`、`git ls-files resource` 为 0）：
  - **双盲子代理签收状态**：
    - 子代理 A（`gpt-6.3-astra` / `xhigh` / `long_context`）：首次调用即**完整交付独立报告**（意见：需返工，指出 1 High / 2 Medium / 2 Low）；
    - 子代理 B（`gemini-4-neon` / `xhigh` / `long_context`）：首次调用即**完整交付独立报告**（意见：需返工，指出 0 High / 2 Medium / 0 Low）；
    - 经主管逐条核验源码仲裁，确认 `P17A-R2-M1`、`M2`、`M4`、`M5`、`H2`（主体）、`L1`、`L2` 及版本/防返工边界均已闭环；仅剩 **`0 Critical / 0 High / 2 Medium / 3 Low`**（集中于 3 个业务文件，适合特批极窄定向补丁一次清零封板）。
  - **Medium（2 项，须封板前闭环）**：
    1. **`P17A-R3-M1`（双盲独立重合命中：NPC 紧凑卡与完整表单草稿双向失步）**：`src/character/compact.ts:78-104, 319-339`、`src/ux/drafts.ts:92-116` — ① `syncHealth()` 改写停放在 `view.original` 中的 HP 输入框时未同步推进 `native.get(sheet)` 的 `baseline` 与 `source`，导致零编辑或紧凑卡改血后因 `live()` 仍读停放控件而误报未保存/假冲突并锁死后续保存；② 远端改字段抑制重绘后，撤回编辑再经「紧凑 ↔ 完整」切换，`bindNative()` 仅检 `prior.dirty()` 而用最新 `doc` 覆写 `source`，允许未重绘的陈旧 DOM 静默覆盖远端修改。请导出 `syncNPCDraft` 在 `syncHealth()` 非保留草稿写入时同步推进对应字段 `baseline`/`source`，并收紧 `bindNative()` 守卫（`prior?.root === root && (prior.dirty() || prior.baseline.size > 0)`），防止未重绘 DOM 用新 `doc` 覆写 `source`。
    2. **`P17A-R3-M2`（跨库撤回 `recover` 重新锁死已退役旧公库）**：`src/economy/ledger.ts:335-340, 906-914` — GM 执行 `recover` → `configure()` 切换至新公库 B → `undo(recover)` 时，`checkDropped()` 放行 `recover` 形态且 `undoInTurn()` 未校验 `packDrops` 目标仍为现役 `roster().vault`，将已退役旧公库 A 重新写回卸包标记而当前大管家面板无入口回收。请在撤回含 `packDrops` 的流水时强制校验目标仍为现役 `roster().vault`（跨库抛 `LabError("Blocked")` 拒撤）。
  - **Low（3 项，建议顺手一并收敛）**：
    1. **`P17A-R3-L1`**：`src/quarter/state.ts:104-113` `readableLoad()` 将 `!vault.testUserPermission(u, "OBSERVER")` 收紧为 `!disclosed(vault, u)`，覆盖手工设 `vault.system.secret = true` 或放置隐藏公库棋子的边缘场景。
    2. **`P17A-R3-L2`**：`src/economy/ledger.ts:880-894` `deliverReversal()` 中 `entry.reversalSent = true; await persist(doc, log);` 宜纳入独立异常提示，避免撤回与回执均已成功却因标记落盘失败向外抛错造成反馈歧义。
    3. **`P17A-R3-L3`**：`src/hud/bars.ts:354-363` 同格「空格慢拖放 → 另一拖放落位 → 用户清空 → 旧慢拖放返回」ABA 竞态，可补单格修订号防止已清空空格被过期拖放回填。

---

### [需返工] v1.4.41 · P17A-QuartermasterAndActionBars 第一轮双盲审查收口补丁
- **交付版本**：`v1.4.41`（基于 `cb51ff5`；请用 `git diff cb51ff5..HEAD` 核验）
- **本轮返工范围（闭环 `v1.4.40` 双盲审查全部 4 High + 5 Medium + 5 Low 及复核补充 3 边界）**：
  - `P17A-H1`～`H4`：按账本最终库存原子清理空币/空物品 `pack.places`/`pack.origins` 并忽略 0 重量幽灵键防死锁（撤回对称还原）；`loadMode === "off"` 不阻断经济操作，正式 GM 可在大管家面板回收已删除/离队/暂停/已空/免算下的遗留行囊；负重分摊改为局部差量提交与按申请人权限复核合并（不可见承载人只读不清空、玩家重量排除 `!readableItem(i)`）；`src/ux/drafts.ts` 改回原值必检远端冲突，保存途中继续编辑仅推进已回读确认字段并兼容可空数字字段清空回读；
  - `P17A-M1`～`M5`：旧式 `venue` NPC 宝箱一键扫库跳过非装备/已装备/预留/零数量项；新增 `src/economy/shop/receipt.ts`，常驻品撤回发关联私密回执（跨 GM 仅记签发代次摘要）且短号查账优先识别撤回不再被旧成交回执覆盖；点名、扎营、分账确认弹窗与提交统一绑定 `roster().version`；整袋四币转运使用独立钱包容量与单商品定价上限解耦；自由动作条异步拖放核对布局代次防止重置/删除/导入后旧拖放回填；
  - `P17A-L1`～`L5`：余额不足/非法造物价/超额合并改抛明确业务错误；向玩家大管家开放原生箱与旧 NPC 箱急取/扫库申请入口；`candidates.ts` 监听 `core.moduleConfiguration` 立即失效缓存；`keys.ts` `reservedSearch` 设 `editable: []` 不占 `Ctrl+Space`；缺力量坐骑卸包提示不再显示 `+extra lb`；版本统一 `1.4.41`（兼容 `1.4.40`，独立样板 `1.0.0`、核心生物 `1.1.0` + `minimum: "1.4.30"` 不变），新增 `RELEASE_NOTES_v1.4.41.md`，未触碰 `P17B`/`P17C`/`MODDING.md`/`README`/`ROADMAP`。
- **验证结果**：
  - 独立门禁校验（自动调度官复跑）：`npm run validate:content`（1,304 条）、`npm run validate:creatures`（6 示例 + 173 核心生物 / 359 用途 / 25 变体 / OGL §15）、`VITEST_MAX_WORKERS=4 npm test` 95 个测试文件、**3,391 项全部通过**（较 `v1.4.40` 新增 32 项回归），禁止痕迹与本机端口扫描 0 命中，`git ls-files resource` 为 0；
  - 开发侧完整构建与实机：单路 `VITEST_MAX_WORKERS=4 npm run package`、`npm run build:creatures`、4 份 ZIP `unzip -tq` 全绿；Foundry 14.360 无头双端及冷重载复验全通过（含跨 GM 撤回甲→乙→甲→玩家重载均为 `closed`、无互视局部提交、满额四币、失联回收与可空字段继续编辑；临时服/浏览器/目录已清）；Gemini 4 Neon 只读复核补充 3 边界已先红后绿修复。
- **审核结论**：**需返工**（复审基线 `cb51ff5..a4ac9a9`，38 文件 +666/-138；主管单路复跑全量门禁 `validate:content`、`validate:creatures`、`tsc --noEmit`、`VITEST_MAX_WORKERS=4 npm test` 95 文件 / 3,391 项、`build`（0 告警）、`build:exporter`、`build:creatures`、`unzip -tq dist/pf1-reborn-creatures-core.zip` 全绿，清单对齐 `1.4.41`、`git ls-files resource` 为 0）：
  - **双盲子代理签收状态**：
    - 子代理 A（`gpt-6.3-astra` / `xhigh` / `long_context`）：首次调用即**完整交付独立报告**（意见：需返工，指出 3 High / 4 Medium / 1 Low）；
    - 子代理 B（`gemini-4-neon` / `xhigh` / `long_context`）：首次调用即**完整交付独立报告**（意见：需返工，指出 0 High / 1 Medium / 1 Low）；
    - 经主管逐条核验源码仲裁，确认 `v1.4.40` 的 `M4`、`L1`～`L5` 及大部分主路径与版本/防返工边界均已闭环，但在本轮返工实现中新引入或残留 **`0 Critical / 2 High / 5 Medium / 2 Low`**，未达 `0 Critical / 0 High / 0 Medium` 封板门槛。
  - **High（2 项，须封板前闭环）**：
    1. **`P17A-R2-H1`（`checkDropped` 过滤 `carrier()` 致失联/主从暂停的卸包承载人有重行囊在回收前提前解锁）**：`src/economy/ledger.ts:339`、`src/quarter/state.ts:47-53` — `checkDropped()` 仅保留 `carrier(game.actors.get(k), r)` 为真的卸包记录；一旦背负实际重量的坐骑主从暂停或承载人离队/删除，在 GM 执行 `recover` 回收前，该批卸包物品即可绕过锁定被转移、出售或改分摊。请保留 `dropped(a).actors` 中全部卸包键参与重量锁定，仅对显式 `recover` 流水与 `loadMode === "off"` 放行。
    2. **`P17A-R2-H2`（`burden()` 调用按 `game.user` 过滤的 `shares()` 致公库含玩家不可读物品时 GM 与玩家衍生规则数值分裂）**：`src/quarter/state.ts:92-120`、`src/character/actor.ts:54-76`、`src/character/rules.ts:231-244` — `weights()`/`shares()` 按 `game.user` 过滤 `!visible || !OBSERVER` 物品并被 `burden()` 直接复用，导致 GM 端将隐藏物品计入该玩家的负重/移速/敏捷上限/武僧能力，而玩家端算作 `0`，两端规则派生分裂。请将「玩家可见展示统计」与「权威规则负重」彻底解耦（或在 `assign` 禁止将对承载人所有者不可读的隐藏物品分配给玩家承载，使权威规则负重与玩家可见负重严格恒等且零泄露）。
  - **Medium（5 项，均须封板前闭环）**：
    1. **`P17A-R2-M1`（本轮新引入回归：切换公库后大管家对旧公库执行 `sweep` / 整组 `move` 必抛 `Conflict`）**：`src/economy/ledger.ts:312-333, 794, 800-802` — `clearEmptyLoads()` 为曾作公库的旧箱 `A` 追加 `{actor: A.id, kind: "packing"}` 清理步骤，随后第 801 行硬校验 `domain === "quarter" && s.actor === roster().vault`（现为新公库 `B`）直接抛 `Conflict`，导致切换公库后大管家无法将旧公库余额或旧扫入物品扫入新公库。请将调用方步骤域校验前移至 `clearEmptyLoads()` 之前，或对 `clearEmptyLoads` 生成的旧箱清理步骤放行。
    2. **`P17A-R2-M2`（双审独立重合：`domain === "craft"` 未接入 `clearEmptyLoads`，旧版空币幽灵分摊阻断团队造物取消退款）**：`src/economy/ledger.ts:794`、`src/economy/crafting.ts:132-141, 185-192` — 第 794 行漏列 `domain === "craft"`，导致 0 小时公库出资造物取消退款遇遗留 `coins` 幽灵键被 `checkDropped()` 拦截或重挂旧分摊。请纳入 `|| domain === "craft"`。
    3. **`P17A-R2-M3`（NPC 紧凑卡切完整表单时 `drafts.ts` 采集空控件基线，致 NPC 完整表单丧失草稿与冲突保护）**：`src/main.ts:144, 165`、`src/character/compact.ts:318-334`、`src/ux/drafts.ts:88-134` — 紧凑卡监听先于 `drafts` 注册并将完整表单控件移入 `DocumentFragment`，`drafts` 初次绑定的基线为空；切入完整表单仅 `card.prepend(view.original)` 未重建草稿基线。请在紧凑卡切入完整表单恢复控件时同步触发 `drafts` 重新采集基线并补测。
    4. **`P17A-R2-M4`（旧式 NPC 宝箱扫库未跳过 0 充能消耗品等不可交易装备，致 `transfer()` 整箱拒扫）**：`src/quarter/orders.ts:135-145`（对比 `src/economy/trade.ts:111`）— 漏过滤 `!tradable(i)`（保留合法密封物品 `i.system.identified === false` 走整件移交），导致箱内含 0 充能魔杖等不可交易物品时整箱拒扫。请跳过不可转运项并保持合法密封件正常扫入。
    5. **`P17A-R2-M5`（分账 `trade` 流水执行中途遇 `roster.version` 并发冲突缺自动补偿）**：`src/economy/trade.ts:94-136, 182-192`、`src/economy/ledger.ts:838` — 非公库宝箱分账（`domain === "trade"` 无 `packing` 步骤）在逐步 `validateStep()` 遇名册版本变更抛 `Conflict` 时不触发 `undoInTurn` 自动补偿，将半成品留在 `applying` 阻塞账本。请将带 `validateStep` 的分账流水纳入已验证前缀自动补偿。
  - **Low（2 项，建议顺手收敛）**：
    1. **`P17A-R2-L1`**：`src/economy/ledger.ts:898`、`src/economy/shop/receipt.ts:20-54` — 撤回已在账本落盘 `undone` 后若私密撤回回执发送失败，原流水已不可再撤、玩家端缺少补发入口，建议补充幂等补发机制。
    2. **`P17A-R2-L2`**：`src/hud/bars.ts:350-359, 545-546` — `layoutGeneration` 随普通单格槽位写入递增，连续向两独立空格做慢速异步拖放时前者完成会取消后者；可区分结构性代次（重置/删条/导入）与单格签名。

---

### [需返工] v1.4.40 · P17A-QuartermasterAndActionBars（团队大管家/公共库三档负重 + 自由多动作条 + 系统 UX 与资源目录）
- **交付版本**：`v1.4.40`（基于 `bcf4c47`；请用 `git diff bcf4c47..HEAD` 核验）
- **交付范围**：
  1. **团队大管家与公共物品库/公共金库完整流水线（`A16`/`G-04`/`G-06`/`R-01`/`R-02`/`J-01`）**：统一有版本出席小队名册（点名/扎营/批审/分账复用）；原生 `loot` 公共库与大管家授权（普员只读/认领、GM 审批与 P4 原子撤回、未鉴定品延续密封身份且估价/WBL 零反推）；原生 `loot` 与旧 `venue` 宝箱急用先拿 + 一键扫库（批次来源标签、可撤回）及保留合法收益结案退役临时遭遇；三档负重开关 `Off`/`Light`/`Strict`（`Strict` 保留实体 `pp/gp/sp/cp` 枚数 50 枚/磅、次元袋/基地免算、队员与坐骑实时分摊、战时卸包 `Strict` 扣 Move 与离场警示）；幕间总览（批售限额、金库团购直发、团队造物协同看板、常驻品重复购买短号查账防误批、活跃未结流水拦截切外部记账方）；
  2. **WoW 风格自由多动作条**：纯客户端轻量偏好支持多条自定义行列（`5×1`/`1×6`/`4×2` 等）与缩放、拖入武器/法术/能力/物品/原生 `Macro`、相对视口 `(0,0)` 定位、四边与相邻磁吸、锁定/恢复默认及跨世界同步；
  3. **开战自动回合追踪 + 系统级 UX 底座 + 资源目录管理（`AUD-GAP-01`/`G-05`/`R-04`）**：`combatStart` 自动启用 `turnTracker` 与未设 `labGM` 醒目引导横幅；4 档 UI 缩放（`90%/100%/115%/130%`）+ 高对比度；5 个原生可改键快捷键（不截获中文输入法、预留 `Ctrl+Space`）；GM 首次建服 1 页向导、跨世界预设默认不继承编年史采集同意、客户端一键恢复默认；GM 专用 `data`/`s3` 资源目录管理（安全相对路径沙箱拦截 `..`/绝对路径/保留目录，兼容 `pf1-media` 与 `pf1-reborn-media`）；~35 条 PF1 核心术语悬停小百科、核心表单未保存关闭提醒与远端冲突保护、工作台候选按可读性/治理/合集代次缓存且提交重查原件；
  4. **防返工边界**：未触碰 `P17B`/`P17C`、`MODDING.md`/`README`/`ROADMAP`，仅交付 `docs/p17a-quartermaster-actionbars-acceptance.md`、`docs/p17a-quartermaster-actionbars-deferred-issues.md`、`RELEASE_NOTES_v1.4.40.md`。
- **验证结果**：
  - 独立门禁校验（自动调度官复跑）：`npm run validate:content`（1,304 条）、`npm run validate:creatures`（6 示例 + 173 核心生物 / 359 用途 / 25 变体 / OGL §15）、`VITEST_MAX_WORKERS=4 npm test` 95 个测试文件、**3,359 项全部通过**（较 `bcf4c47` 新增 55 项回归），禁止痕迹与本机端口扫描 0 命中，`git ls-files resource` 为 0；
  - 开发侧完整构建与实机：单路 `VITEST_MAX_WORKERS=4 npm run package`、`npm run build:creatures`、4 份 ZIP `unzip -tq` 全绿；Foundry 14.360 无头多端实机全场景通过（双管家竞争仅成交 1 单、扫库、较真实体币 2,000 cp 花 1 cp 39.98 磅与撤回、卸包扣 Move、遭遇退役留收益、开战引导、多动作条、快捷键与 173 只热读缓存；临时服/浏览器/目录已清）；两路 Gemini 4 Neon 独立复核反馈均已处理。
- **审核结论**：**需返工**（审查基线 `bcf4c47..2e91fe7`，88 文件 +6,258/-428；主管单路复跑全量门禁 `validate:content`、`validate:creatures`、`tsc --noEmit`、`VITEST_MAX_WORKERS=4 npm test` 95 文件 / 3,359 项、`build`（0 告警）、`build:exporter`、`build:creatures`、`unzip -tq dist/pf1-reborn-creatures-core.zip` 全绿，清单对齐 `1.4.40`、`git ls-files resource` 为 0）：
  - **双盲子代理签收状态**：
    - 子代理 A（`gpt-6.3-astra` / `xhigh` / `long_context`）：首次调用即**完整交付独立报告**（意见：需返工，指出 2 High / 6 Medium / 2 Low）；
    - 子代理 B（`gemini-4-neon` / `xhigh` / `long_context`）：首次调用即**完整交付独立报告**（意见：需返工，指出 2 High / 2 Medium / 3 Low）；
    - 经主管逐条源码核验仲裁，共确认 **`0 Critical / 4 High / 5 Medium / 5 Low`**，未达 `0 Critical / 0 High / 0 Medium` 封板门槛。
  - **已确认通过的高危板块**：未鉴定物品密封延续与 WBL/排序零反推、`prep/retire.ts` 退役遭遇保留合法收益安全边界、`Strict` 实体币 50 枚/磅精确算术与百分之一磅合并、活跃流水阻断切外部记账方与预设导入、新增 CSS 零外链零全局污染与零 XSS、开战自动 `turnTracker` 与 `labGM` 引导、4 档缩放/高对比度/IME 避让快捷键、跨世界预设排除编年史采集同意、`data`/`s3` 资源目录安全沙箱、工作台提交前原件重查与防返工/版本边界均通过。
  - **High（4 项，均须封板前闭环）**：
    1. **`P17A-H1`（战时卸包期间公库残留 `"coins"` 或已清空物品的 `pack.places` 幽灵键触发 `checkDropped` 死锁）**：`src/quarter/orders.ts:141-184, 190-206`、`src/quarter/panel.ts:244, 265-272`、`src/economy/ledger.ts:308-320` — `cash`/`buy`/`craft` 扣空公库至 `0 cp`（及多行合售清零某物品或 `trade.ts` 搬空）未删除 `pack.places.coins` / `pack.places[itemId]`。承载人 A 卸包后，`ledger.ts:318` 拦截所有公库收支，`panel.ts:265` 不渲染 0 枚硬币选择框导致提交任意无关物品的 `assign` 均因 `x["coins"] !== y["coins"]` 被 `ledger.ts:316` 拒收，公库收支与全队负重分摊彻底死锁。请在扣空余额/库存时清理对应 `pack.places`/`pack.origins` 键，并在 `checkDropped` 中忽略公库当前已 0 重量的幽灵键。
    2. **`P17A-H2`（卸包承载人失效/删除/主从暂停或切换 `loadMode = "off"` 后，名册修改、拾回与公库操作永久锁死）**：`src/quarter/orders.ts:48-49, 75-77, 207-210`、`src/quarter/panel.ts:239-261`、`src/economy/ledger.ts:308-320` — ① 承载人卸包后若被删除或 `masterLink`/`bond` 暂停，`configure()` 拒绝更改名册/公库而 `authorize({kind:"pack"})` 又拒绝非合法承载人拾回，永久锁死；② 卸包期间切至 `loadMode = "off"` 隐藏拾回入口且 `orders.ts:209` 拒绝拾回，但 `ledger.ts:308` 仍维持卸包阻断。请为 GM 提供可审计的孤立公包回收入口，并在存在卸包记录时阻止切换 `Off` 或保留 `Off` 下的拾回/对账入口。
    3. **`P17A-H3`（默认无队友互视权时普通队员无法提交负重分摊、大管家提交静默清空不可见队友负重，且公库隐藏物品重量向玩家泄露）**：`src/quarter/panel.ts:240, 244-273`、`src/quarter/orders.ts:190-206`、`src/quarter/state.ts:74-92` — 默认无队友 `OBSERVER` 时 `carriers` 不含不可见队友 P1，`<select>` 回退 `""`，提交 `places()` 丢弃 P1 分配：普通队员调自身分摊因触碰 P1 被判 `Blocked`，大管家提交则经 `pack.places = op.places` 直接将 P1 负重静默清零；同时 `weights()`/`shares()` 把 `!readableItem(i)` 隐藏装备重量暴露给玩家并阻断提交。请以只读占位/增量合并保留不可见承载人与不可读物品原归属，`orders.ts` 禁止非 GM 改写不可见承载人归属，玩家侧重量统计过滤 `!readableItem(i)`。
    4. **`P17A-H4`（`src/ux/drafts.ts` 原生表单冲突保护双向缺陷：改回原值跳过冲突检测覆盖远端更新 + 保存往返期间继续编辑触发“自我冲突”锁死）**：`src/ux/drafts.ts:128-148` — ① 本地改字段 A → 远端改字段 B → 本地将 A 改回原值后 `draft.dirty()` 为 `false`，跳过 `conflicts(draft)` 直接调用原生 `submit` 覆盖远端 B；② 保存异步往返期间继续编辑字段 B 时，`saved && !editedDuringSave` 为假且未以保存后文档刷新 `draft.source`，直接落入 `else if (conflicts(draft))` 将自身刚保存的结果判为远端冲突并永久锁死后续保存。请将冲突检测置于 `dirty()` 之前，且保存成功后仅对非本次提交字段发生变化的真远端改动报冲突，否则按已提交字段增量刷新 `draft.source` 保留新脏状态。
  - **Medium（5 项，均须封板前闭环）**：
    1. **`P17A-M1`（旧式 `venue` NPC 宝箱一键扫库遇到非 `gear` 或已装备/预留物品整箱拒扫）**：`src/quarter/orders.ts:130-133`（对比 `src/economy/trade.ts:111`）— 旧 NPC 宝箱常含 `feat`/`spell`/`skill` 或已装备项，`if (i.type !== "gear") throw reject()` 与 `move()` 导致整箱无法一键扫库。请与 `trade.ts:111` 对齐跳过非 `gear`/已装备/预留/数量 0 项（仅整箱无可扫项且 0 币时拒绝）。
    2. **`P17A-M2`（常驻商品撤回后，GM 与玩家按短号查账均误判 `settled`）**：`src/economy/shop/pending.ts:60-68`、`src/economy/ledger.ts:846-855` — 第 64 行 `if (phase === "done" || receipt) status = "settled"` 置于 `else if (phase === "undone")` 之前，致撤回后连 GM 端都因旧 `receipt` 命中 `settled`；且撤回未向玩家发送撤回回执致玩家查账亦停留在 `settled`。请先判 `phase === "undone"` 并在撤回订单时发送关联撤回回执使双端一致显示 `closed`。
    3. **`P17A-M3`（点名、扎营、分账确认弹窗与提交未绑定统一 `roster.version`）**：`src/depth/party.ts:56-64, 108-148`、`src/economy/panel.ts:148-164`、`src/economy/trade.ts:94-100` — 弹窗确认期间若出席名册增减成员（版本变化），仍按旧名单提交，与大管家订单的版本一致性脱节。请统一携带并前后比对 `roster().version`。
    4. **`P17A-M4`（合法满额钱包超 `cp` 单商品定价上限无法一键扫库）**：`src/economy/pricing.ts:8-16`、`src/quarter/orders.ts:124-129`、`src/economy/trade.ts:84-88` — 宝箱持有如 `100,000,000 pp + 1 cp` 时四币种均合法，但 `pay()` 调用 `cp.parse(amount)` 拒收导致无法扫库。请区分单品定价上限与钱包整袋转账容量校验。
    5. **`P17A-M5`（自由动作条异步拖放解析与恢复默认布局竞态回写旧快捷项）**：`src/hud/bars.ts:334-355` — 恢复默认复用相同动作条 ID 与空格签名，慢速合集异步 `resolveBarReference` 返回后仍能通过空格比较写回旧快捷项。请引入布局代次并在重置/删条/导入时自增使旧拖放失效。
  - **Low（5 项，建议顺手收敛）**：
    1. **`P17A-L1`**：`src/quarter/orders.ts:160, 169, 177-180` 团队 `buy`/`cash`/`craft` 余额不足或奇数/0 价格抛裸 `RangeError`/`ZodError`，被 `report()` 误报 `Uncertain`。
    2. **`P17A-L2`**：`src/quarter/panel.ts:73-75`、`src/core/sheets.ts:348-353` 宝箱「急用先拿 / 剩余入库」按钮仅对 `designated()` 渲染，已授权玩家大管家无 UI 入口。
    3. **`P17A-L3`**：`src/forms/candidates.ts:57-62` 未监听 `core.moduleConfiguration`（提交时仍实时重读原件无越权）。
    4. **`P17A-L4`**：`src/ux/keys.ts:16-19, 39-58` `reservedSearch` 实际注册了默认 `Control+Space` 绑定，建议改用 `editable: []` 严格做到不绑定。
    5. **`P17A-L5`**：`src/quarter/panel.ts:249-261` 缺力量坐骑卸包后异常提示仍显示 `+extra lb` 而非 `+0 lb`（另建议文档明确 `Light` 档切换不自动重写存量硬币枚数，仅交易时按最小枚数找零）。

---

### [已验收封板] v1.4.39 · P16.8B-MultiplayerAndLocks 单文件精准收口补丁
- **交付版本**：`v1.4.39`（基于 `acd8f71`；请用 `git diff acd8f71..HEAD` 核验）
- **本轮补丁范围（按监督会话批准严格限定仅改 `src/lab/cards.ts` 闭环 `P16.8B-R5-H1`）**：
  - `P16.8B-R5-H1`（`src/lab/cards.ts`）：将 `Card.offerRefresh` 改为 `stale: boolean`，在 `submit()` 记录 `initialState`/`settleState`/`postState` 三检查点漂移并在 `liveContext()` 锁存 `"changed"`（统一锁住自动写入、整卡应用、逐击应用与改判）；`recalculate()` 与 `render` 统一收敛至 `state === "changed"`，仅在 `put(card, record)` 保存成功后置 `stale: false` 解锁（保存失败不解锁），无 `plan.refresh` 提案仅留手裁/废弃；版本统一 `1.4.39`（兼容 `1.4.38`，独立样板 `1.0.0`、核心生物 `1.1.0` + `minimum: "1.4.30"` 不变），新增 `RELEASE_NOTES_v1.4.39.md`，未触碰其他业务文件或 `P17`/`MODDING.md`/`README`/`ROADMAP`。
- **验证结果**：
  - 独立门禁校验（自动调度官复跑）：`npm run validate:content`（1,304 条）、`npm run validate:creatures`（6 示例 + 173 核心生物 / 359 用途 / 25 变体 / OGL §15）、`VITEST_MAX_WORKERS=4 npm test` 89 个测试文件、**3,304 项全部通过**（较 `v1.4.38` 新增 4 项回归），禁止痕迹扫描 0 命中，`git ls-files resource` 为 0；
  - 开发侧完整构建：单路 `VITEST_MAX_WORKERS=4 npm run package`、`npm run build:creatures`、4 份 ZIP `unzip -tq` 全绿；Gemini 4 Neon 独立只读复核确认 `P16.8B-R5-H1` 关闭；未启动临时服或浏览器。
- **审核结论**：**通过（已验收封板）**（复审基线 `acd8f71..6da9081`，13 文件 +132/-41；主管单路复跑全量门禁 `validate:content`、`validate:creatures`、`tsc --noEmit`、`VITEST_MAX_WORKERS=4 npm test` 89 文件 / 3,304 项、`build`（0 告警）、`build:exporter`、`build:creatures`、`unzip -tq dist/pf1-reborn-creatures-core.zip` 全绿，业务源码严格限定单文件 `src/lab/cards.ts` + `contract.ts`，清单对齐 `1.4.39`（保留 `1.4.38` 导入兼容，独立样板 `1.0.0`、核心生物 `1.1.0` + `minimum: "1.4.30"` 不变），未触碰 `P17`/`MODDING.md`/`README`/`ROADMAP`，`git ls-files resource` 为 0）：
  - **双盲子代理签收状态**：
    - 子代理 A（`gpt-6.3-astra` / `xhigh` / `long_context`）：首次调用即**完整交付独立报告**（确认 `P16.8B-R5-H1`、三检查点、回归测试与版本范围全部关闭；另对发卡后 `apply()` 内最终 `ensureSettled()` 期间 `A→B→A` 恢复提出 1 项疑虑，经主管核对源码：`submit()` 三检查点均为 A 时 `lines` 本身即基于 A 计算，恢复 A 后 `facts(A) === current(A)` 属正常有效可应用语义、不存在陈旧事实，仲裁不成立）；
    - 子代理 B（`gemini-4-neon` / `xhigh` / `long_context`）：首次调用即**完整交付独立报告**（意见：**通过**，`0 Critical / 0 High / 0 Medium / 0 Low`）；
  - **最终分级**：**`0 Critical / 0 High / 0 Medium / 0 Low`**，满足 `0 Critical / 0 High / 0 Medium` 及双模型完整签收门槛，`P16.8B-MultiplayerAndLocks`（暨 `P16.8` 跨阶段一致性清零全阶段）正式验收封板。

---

### [需返工] v1.4.38 · P16.8B-MultiplayerAndLocks 最终单文件精确收口补丁
- **交付版本**：`v1.4.38`（基于 `f35404f`；请用 `git diff f35404f..HEAD` 核验）
- **本轮补丁范围（按监督会话批准严格限定仅改 `src/lab/cards.ts` 闭环 2 项）**：
  - `P16.8B-R4-M1`（`src/lab/cards.ts:78`）：`meleeTargets()` 探测 `hit.ranged` 改传空编辑数组 `edits.map(() => ({}))`，不再透传 GM `damage`/`skip` 编辑至孤立单击切片，保留多击破镜像/击倒后的 `recalculate()` 与分击进度（1/3→3/3）；
  - `P16.8B-R4-M2`（`src/lab/cards.ts:291-330`）：`card.before` 绑定实际生成 `lines` 时的快照 `now`，同时校验 `initialState`/`postState`/`state` 均为 `"ready"` 方允许 `policy === "auto"` 自动落账，彻底覆盖 `A→B→A` 往返、预览前漂移与保存期回漂，保留原骰停卡供 GM 重算且仅认领一次；版本统一 `1.4.38`（兼容 `1.4.37`，独立样板 `1.0.0`、核心生物 `1.1.0` + `minimum: "1.4.30"` 不变），新增 `RELEASE_NOTES_v1.4.38.md`，未触碰其他业务文件或 `P17`/`MODDING.md`/`README`/`ROADMAP`。
- **验证结果**：
  - 独立门禁校验（自动调度官复跑）：`npm run validate:content`（1,304 条）、`npm run validate:creatures`（6 示例 + 173 核心生物 / 359 用途 / 25 变体 / OGL §15）、`VITEST_MAX_WORKERS=4 npm test` 89 个测试文件、**3,300 项全部通过**（较 `v1.4.37` 新增 5 项回归），禁止痕迹扫描 0 命中，`git ls-files resource` 为 0；
  - 开发侧完整构建：单路 `VITEST_MAX_WORKERS=4 npm run package`、`npm run build:creatures`、4 份 ZIP `unzip -tq` 全绿；Gemini 4 Neon 独立只读复核确认两项关闭；未启动临时服或浏览器。
- **审核结论**：**需返工**（复审基线 `f35404f..1fd9fdc`，13 文件 +128/-23；主管单路复跑全量门禁 `validate:content`、`validate:creatures`、`tsc --noEmit`、`VITEST_MAX_WORKERS=4 npm test` 89 文件 / 3,300 项、`build`（0 告警）、`build:exporter`、`build:creatures`、`unzip -tq dist/pf1-reborn-creatures-core.zip` 全绿，业务源码严格限定单文件 `src/lab/cards.ts` + `contract.ts`，清单对齐 `1.4.38`，`git ls-files resource` 为 0）：
  - **双盲子代理签收状态**：
    - 子代理 A（`gpt-6.3-astra` / `xhigh` / `long_context`）：首次调用即**完整交付独立报告**（意见：需返工，指出 **1 High** / 0 Medium / 0 Low）；
    - 子代理 B（`gemini-4-neon` / `xhigh` / `long_context`）：首次调用即**完整交付独立报告**（意见：需返工，指出 **1 High** / 0 Medium / 1 Low）；
    - 两路子代理独立命中同一处 **High** 级回归；主管源码核验确认 **`0 Critical / 1 High / 0 Medium / 0 Low`**（`P16.8B-R4-M1`、自动落盘禁令、单次认领及范围/版本边界均已完全闭环），未达 `0 Critical / 0 High / 0 Medium` 封板门槛。
  - **High（1 项，单文件 `src/lab/cards.ts` 数行修复即可封板）**：
    1. **`P16.8B-R5-H1`（`A → B` 保持 B 及保存期回漂时 `card.before: now` 与可选 `offerRefresh` 绕过手动应用防陈旧门禁）**：`src/lab/cards.ts:48, 124-131, 317-318, 378, 644` — 真实调用方（`volley.ts`/`actions.ts`/`cast.ts`）在异步掷骰前已将状态 A 的 AC/豁免/掩护/夹击等烘焙进提案。若掷骰期间目标漂移为 B 并保持 B（`initialState === "changed"`, `postState === "ready"`），`submit()` 将 `card.before` 覆写为 `now`（B）且仅设 `offerRefresh = true`，未在 `liveContext(card)` 锁存 `"changed"`，导致卡片以 `"ready"` 渲染、不显示「目标已变更」警告、开放全部「应用」按钮且 `validate(card)` 直接放行；对 `manualRefresh: true`（无 `plan.refresh`）的特技/法术卡更无重算按钮却可直接把基于 A 算出的旧结果写入 B（`A → B → A` 于保存期恢复亦同）。**修复**：将 `offerRefresh` 改为 `stale: boolean`（包含 `initialState === "changed" || postState === "changed"` 及 `ensureSettled()` 期间瞬时变更），在 `liveContext(card)` 返回 `state: raw === "ready" && card.stale ? "changed" : raw`；`recalculate()` 与 `render()` 仅依赖 `state === "changed"`，成功重算后置 `stale: false`；无 `refresh` 的提案仅留手裁或废弃，并补齐漂移前构造 `plan` 的断言（重算前 `applyCard === undefined`）。

---

### [需返工] v1.4.37 · P16.8B-MultiplayerAndLocks 特批极窄定向收口补丁
- **交付版本**：`v1.4.37`（基于 `087ef99`；请用 `git diff 087ef99..HEAD` 核验）
- **本轮补丁范围（按监督会话特批严格限定 4 业务文件闭环 5 项）**：
  - `P16.8B-R3-M1`（`src/lab/{battle-state,card-snapshot,cards}.ts`）：仅对实际近战且具备近战威胁范围的目标采样夹击依赖，相邻或 60 尺远程弓击与无 `refresh` 法术卡不再因友军换位误翻 `"changed"`，混合攻击与投掷转近战重算/续卡同步更新；
  - `P16.8B-R3-M2`（`src/lab/cards.ts`）：涉及魔法提案在 `claim()` 前前置 `await ensureSettled()` 与回合复核（含专注失败直通入口），迟到未决保留已生成审核卡供 GM 核对不留孤立草案；
  - `P16.8B-R3-M3`（`src/lab/cards.ts`）：`submit()` 在 `claim()` 后仅拦截 `=== "expired"`，遇 `"changed"` 保留原骰与草案并停卡（自动模式仅 `state === "ready"` 落账），GM 按新状态重算后不二次认领；
  - `P16.8B-R3-L1` & `P16.8B-R3-L2`（`src/lab/{intents,cards}.ts`）：`switch` 重复切同方案前移拦截不占申请不发空更新；分击 `put()` 后重插 `cards.set()` 前复查 `matchesRecord()` 与 `writerEpoch()`；版本统一 `1.4.37`（兼容 `1.4.36`，独立样板 `1.0.0`、核心生物 `1.1.0` + `minimum: "1.4.30"` 不变），新增 `RELEASE_NOTES_v1.4.37.md`，未触碰其他业务文件或 `P17`/`MODDING.md`/`README`/`ROADMAP`。
- **验证结果**：
  - 独立门禁校验（自动调度官复跑）：`npm run validate:content`（1,304 条）、`npm run validate:creatures`（6 示例 + 173 核心生物 / 359 用途 / 25 变体 / OGL §15）、`VITEST_MAX_WORKERS=4 npm test` 89 个测试文件、**3,295 项全部通过**（较 `v1.4.36` 新增 19 项回归），禁止痕迹扫描 0 命中，`git ls-files resource` 为 0；
  - 开发侧完整构建：单路 `npm run package`、`npm run build:creatures`、4 份 ZIP `unzip -tq` 全绿；Gemini 4 Neon 独立只读复核补充边界并复查关闭；未启动临时服或浏览器。
- **审核结论**：**需返工**（复审基线 `087ef99..f481463`，17 文件 +319/-34；主管单路复跑全量门禁 `validate:content`、`validate:creatures`、`tsc --noEmit`、`VITEST_MAX_WORKERS=4 npm test` 89 文件 / 3,295 项、`build`（0 告警）、`build:exporter`、`build:creatures`、`unzip -tq dist/pf1-reborn-creatures-core.zip` 全绿，业务源码严格限定 4 文件 + `contract.ts`，清单对齐 `1.4.37`，`git ls-files resource` 为 0）：
  - **双盲子代理签收状态**：
    - 子代理 A（`gpt-6.3-astra` / `xhigh` / `long_context`）：首次调用即**完整交付独立报告**（意见：需返工，指出 0 High / 3 Medium / 1 Low）；
    - 子代理 B（`gemini-4-neon` / `xhigh` / `long_context`）：首次调用即**完整交付独立报告**（意见：需返工，指出 0 High / 1 Medium / 0 Low）；
    - 经主管逐条核验源码仲裁，确认 `P16.8B-R3-L1`、`P16.8B-R3-L2`、`P16.8B-R3-M2`（主体）、范围与版本边界已闭环，但在单文件 `src/lab/cards.ts` 确认 **`0 Critical / 0 High / 2 Medium / 2 Low`**（均为本轮新增代码直接引入的精准逻辑缺陷），未达 `0 Critical / 0 High / 0 Medium` 封板门槛，建议仅限单文件 `src/lab/cards.ts` 极小补丁一次收口封板。
  - **Medium（2 项，均位于 `src/lab/cards.ts`，须封板前闭环）**：
    1. **`P16.8B-R4-M1`（`meleeTargets()` 单独切片探测 `ranged` 时透传 `edits`，脱离前置击上下文触发 `InvalidRoll` 误删活卡或跳过续卡持久化）**：`src/lab/cards.ts:72-82, 263, 384`、`src/lab/volley.ts:78-96, 117-120` — `meleeTargets()` 仅需读取 `hit.ranged === false`（只与原骰事实相关），但第 78 行调用 `plan.build(first + index, 1, edits.map(e => ({ ...e })))` 透传完整 GM `edits`。当多击全力中前置击已击倒目标触发 `stopped` 或前置击破除镜像使后续击命中（完整 `preview()` 合法通过），后续击在单击切片里脱离前置上下文会判 `!result.hit && edit.damage !== undefined` 抛 `InvalidRoll`，导致 `recalculate()` 直接删掉合法活卡、`apply()` 跳过 `await put(card, updated)` 与 `cards.set()` 丢失分击进度与剩余活卡。**修复**：第 78 行改为 `edits.map(() => ({}))`（传空编辑数组）。
    2. **`P16.8B-R4-M2`（`submit()` 放宽 `claim()` 后 `"changed"` 检查但未锁存变更，A→B→A 竞态下 `liveContext()` 误返 `"ready"` 导致自动落账陈旧事实）**：`src/lab/cards.ts:291-316` — 掷骰前状态 A（`before`）→ 掷骰/预览时状态 B（`now`，`lines` 基于 B 生成）→ `claim()` 期间状态恢复 A；第 303 行忽略 `compare(now, afterClaim) === "changed"`，随后第 314 行 `liveContext(card)` 拿 `card.before`（A）与当前（A）比对返 `"ready"`，自动模式直接用基于状态 B 的结果对状态 A 落账。**修复**：`card.before` 仅在 `before` 与 `now` 一致时以 `before` 为准，否则当 `compare(before, now) !== "ready"` 或 `claim()` 后 `compare(now, afterClaim) !== "ready"` 时，将 `card.before` 设为实际生成 `lines` 时的快照 `now`（使恢复 A 后 `liveContext(card)` 明确判 `"changed"` 停卡供 GM 重算）并禁止直接自动应用。
  - **Low（2 项，非阻断记录）**：
    1. **`P16.8B-R4-L1`**：`src/lab/battle-state.ts:197-214`、`src/lab/card-snapshot.ts:82-88` — 攻方失明等不可夹击状态下 `flankSupport()` 仍可能触发 `"changed"` 误报；以及非当前激活方案的 10 尺长柄武器触及沿用当前方案 `threat()`（与既有 `tactics()` 同源边界）。
    2. **`P16.8B-R4-L2`**：`src/lab/cards.ts:245-248, 325-327` — 极窄微秒跨端窗口下，若 `apply()` 刚过 `ensureSettled()` 而进入 `commit()` 前另一写者置经济账未决，`commit()` 抛 `Pending` 仍会被 `submit()` `catch` 删掉内存活卡。

---

### [需返工] v1.4.36 · P16.8B-MultiplayerAndLocks 第二轮复审收口补丁
- **交付版本**：`v1.4.36`（基于 `2bb50f4`；请用 `git diff 2bb50f4..HEAD` 核验）
- **本轮补丁范围（闭环 `v1.4.35` 双盲复审全部 5 Medium + 3 Low）**：
  - `P16.8B-R2-M1` & `P16.8B-R2-M4`（Medium）：`src/lab/card-snapshot.ts`、`src/lab/battle-state.ts` 按实际近战/弓方案独立计算第三方夹击依赖（激活弓但出近战准确追踪盟友夹击变化）；`selfTarget` `casterInputs()` 纳入激活方案、穿戴机械装备、魔杖充能与卷轴数量变化（变动触发 `"expired"`，普通掉血仍可重算）；
  - `P16.8B-R2-M2` & `P16.8B-R2-M3`（Medium）：`src/lab/cards.ts`、`src/lab/archives.ts`、`src/lab/card-record.ts` `detachDeletedCard()` 立即清本机内存按钮，私账未就绪/写入撤回中/有预留收据时保留持久草案，并按实际事件区分已写/手裁/撤回；`cleanArchive()` 同账更新将终态草案与收据清理同步持久化防 `handoffCombat()` 复活，收据并发消失拒写；
  - `P16.8B-R2-M5`（Medium）：`src/content/panel.ts`、`src/lab/intents.ts` 等将全部确定性前置校验提前至 `claim()` 之前并在认领后复核，无效意图不再提前永久占位；
  - `P16.8B-R2-L1`～`L3`（Low）：公开先攻表 `veil` 成员允许作为 `delay` 参照（攻击仍拒绝）；治疗改判/重算更新 `row.detail` 为封顶后实际治疗量；中英文交接标题明确含待审处置；版本统一 `1.4.36`（兼容 `1.4.35`，独立样板 `1.0.0`、核心生物 `1.1.0` + `minimum: "1.4.30"` 不变），新增 `RELEASE_NOTES_v1.4.36.md`，未触碰 `P17`/`MODDING.md`/`README`/`ROADMAP`。
- **验证结果**：
  - 独立门禁校验（自动调度官复跑）：`npm run validate:content`（1,304 条）、`npm run validate:creatures`（6 示例 + 173 核心生物 / 359 用途 / 25 变体 / OGL §15）、`npm test` 89 个测试文件、**3,276 项全部通过**（较 `v1.4.35` 新增 25 项回归），禁止痕迹扫描 0 命中，`git ls-files resource` 为 0；
  - 开发侧完整构建：单路 `VITEST_MAX_WORKERS=2 npm run package`、`npm run build:creatures`、4 份 ZIP `unzip -tq` 全绿；Gemini 4 Neon 独立只读复核补充边界并最终确认关闭；未启动临时服或浏览器。
- **审核结论**：**需返工**（复审基线 `2bb50f4..f0ac173`，30 文件 +342/-93；主管单路复跑全量门禁 `validate:content`、`validate:creatures`、`tsc --noEmit`、`VITEST_MAX_WORKERS=2 npm test` 89 文件 / 3,276 项、`build`（0 告警）、`build:exporter`、`build:creatures`、`unzip -tq dist/pf1-reborn-creatures-core.zip` 全绿，清单对齐 `1.4.36`、`git ls-files resource` 为 0）：
  - **双盲子代理签收状态**：
    - 子代理 A（`gpt-6.3-astra` / `xhigh` / `long_context`）：首次调用即**完整交付独立报告**（意见：需返工，指出 0 High / 3 Medium / 2 Low）；
    - 子代理 B（`gemini-4-neon` / `xhigh` / `long_context`）：首次调用即**完整交付独立报告**（意见：通过，指出 0 High / 0 Medium / 1 Low）；
    - 经主管逐条核验源码仲裁，确认 `P16.8B-R2-M2`（主路径）、`M3`、`M4`、`L1`～`L3` 及防返工/版本边界已全部闭环，仅确认 **`0 Critical / 0 High / 3 Medium / 2 Low`** 极窄残留边界，未达 `0 Critical / 0 High / 0 Medium` 封板门槛，建议以极窄特批定向补丁一次清零封板。
  - **Medium（3 项，均须封板前闭环）**：
    1. **`P16.8B-R3-M1`（`M1` 反向过度依赖：`flankSupport()` 移除距离约束且不区分卡片类型，致远程弓击与法术卡被 60 尺外友军站位误冻结）**：`src/lab/battle-state.ts:202-213`、`src/lab/card-snapshot.ts:78-85`、`src/rules/encounter.ts:44-52` — `opposed()` 仅测几何共线不限攻方距离，而 `flankSupport()` 移除了 `threat(from.token, to.token)` 且对所有卡片（含非近战弓击及无需夹击的法术卡）无条件计算。导致 60 尺外法师施放无 `refresh` 的法术卡（如定身/油腻/接触/治疗）时，友军走到目标对侧即翻转 `flankSupport()` 令卡片判 `"changed"` 隐藏应用按钮（违背抗旁观者微移目标）。请限定仅对近战攻击卡片/实际可触发夹击的近战触及目标计算夹击支援指纹。
    2. **`P16.8B-R3-M2`（`M5` `submit()` 与 `finish()` 对 `event.magic` 在 `ensureSettled()` 之前执行 `claim()`）**：`src/lab/cards.ts:257-285`、`src/lab/battle.ts:168-176`、`src/lab/battle-ledger.ts:205` — 当经济账存在未决事务（`applying`/`undoing`）时，法术/特技意图先写入 `intentReceipts.${m.id}`，随后 `commit()` 的 `ensureSettled()` 确定性抛 `Pending`（自动模式下还会于 `:285` 删除内存活卡留下孤立草案）。请在 `claim()` 前对 `event.magic` 执行 `await ensureSettled()` 并复核回合，与 `spendResource()` 保持一致。
    3. **`P16.8B-R3-M3`（`M5` `submit()` 在 `claim()` 之后遇目标 `"changed"` 抛 `StaleTurn` 丢弃已认领原骰与草案）**：`src/lab/cards.ts:262-280` — 第 262 行认领前允许 `"changed"`（仅拒 `"expired"`），但第 266 行在 `claim()` 写入防重放收据后遇 `"changed"` 却抛 `StaleTurn`，导致申请已被消费而原骰与草案均丢失。第 266 行改为仅拦截 `=== "expired"`（`:280` 已有 `state === "ready"` 门禁阻止自动落账并展示「保留原骰重算」）。
  - **Low（2 项，建议顺手一并收敛）**：
    1. **`P16.8B-R3-L1`（双审重合）**：`src/lab/intents.ts:164-174` `switch` 意图未在 `claim()` 前拦截 `bag.active === choice.scheme` 的重复切换，同值空更新会占位并误报 `Uncertain`（与 `stance` 不对称）。
    2. **`P16.8B-R3-L2`**：`src/lab/cards.ts:229-241` 分击持久化 `await put(card, updated)` 期间若聊天消息被删，`:241` 重新 `cards.set()` 前未复查 `matchesRecord(message, updated)` 残留内存引用。

---

### [需返工] v1.4.35 · P16.8B-MultiplayerAndLocks 第一轮双盲审查收口补丁
- **交付版本**：`v1.4.35`（基于 `c4db8d1`；请用 `git diff c4db8d1..HEAD` 核验）
- **本轮返工范围（闭环 `v1.4.34` 双盲审查全部 6 High + 5 Medium + 5 Low 及实机发现同值治疗空更新误报）**：
  - `P16.8B-H1`～`H6`：开视野地图 GM 未选中时回退同层几何视线并保留 GM 复核、`delay` 独立按公开先攻顺序判定；多目标重复分配全力攻击（如 `[A, B, A, B]`）去重比对参与者并保留逐击目标序列；精准指纹纳入第三方夹击、第三方擒抱与相关对象 `worldTime` 计时变化，`selfTarget` 单独校验施法资格/位置/槽位/CL/DC；破隐/专注/姿态特批模态弹窗移出全局 `turnWrite` 锁且取消不占位支持再批；治疗卡重算复核 `undead` 变更（转手裁）并按当前伤病快照重建不覆盖挂卡期新增异常（另修同值草案空更新跳过、真拒写仍报错）；手工结案与删消息解绑不再阻塞 20 场归档，离线孤立草案支持正式 GM 核对显式处置；
  - `P16.8B-M1`～`M5`：`chargeState()`/`reservation()` 放行经 GM 签发的 `issuedSummon` 召唤物；`owner()` 对随从同步校验主人 `OWNER` 权限与 `!link.suspended`；`assist` 法术（如油腻术）豁免改判失败清除 `magic.end` 防 `prone` 提前过期；被挤出 20 场战报保留 `finalPhase` 映射导出已撤回事件为 `undone`；危害内存索引读取失败保留重建任务并有限退避、事件唤醒恢复；
  - `P16.8B-L1`～`L5`：自动受理刷新消息清死按钮；拒绝无类型无骰固定扣血申请（旧收据仍可撤回）；`B05` 补齐真实 `commit()`/`reverse()` 集成回归；意图改静态导入消除 `vite build` 告警；对齐验收说明；版本统一 `1.4.35`（兼容 `1.4.34`，独立样板 `1.0.0`，核心生物 `1.1.0` + `minimum: "1.4.30"`），新增 `RELEASE_NOTES_v1.4.35.md`，未触碰 `P17`/`MODDING.md`/`README`/`ROADMAP`。
- **验证结果**：
  - 独立门禁校验（自动调度官复跑）：`npm run validate:content`（1,304 条）、`npm run validate:creatures`（6 示例 + 173 核心生物 / 359 用途 / 25 变体 / OGL §15）、`npm test` 89 个测试文件、**3,251 项全部通过**（较 `v1.4.34` 新增 41 项回归），禁止痕迹与本机端口扫描 0 命中，`git ls-files resource` 为 0；
  - 开发侧完整构建与实机：单路 `VITEST_MAX_WORKERS=2 npm run package`、`npm run build:creatures`、4 份 ZIP `unzip -tq` 全绿；Foundry 14.360 无头双端 8 组全场景回放通过（临时服/浏览器/目录已清）；Gemini 4 Neon 独立只读复核 16 项及追加修复未见残留问题。
- **审核结论**：**需返工**（复审基线 `c4db8d1..13cac33`，42 文件 +1,510/-361；主管单路复跑全量门禁 `validate:content`、`validate:creatures`、`tsc --noEmit`、`VITEST_MAX_WORKERS=2 npm test` 89 文件 / 3,251 项、`build`（0 告警）、`build:exporter`、`build:creatures`、`unzip -tq dist/pf1-reborn-creatures-core.zip` 全绿，清单对齐 `1.4.35`、`git ls-files resource` 为 0）：
  - **双盲子代理签收状态**：
    - 子代理 A（`gpt-6.3-astra` / `xhigh` / `long_context`）：首次调用即**完整交付独立报告**（意见：需返工，指出 1 High / 3 Medium / 2 Low）；
    - 子代理 B（`gemini-4-neon` / `xhigh` / `long_context`）：首次调用即**完整交付独立报告**（意见：需返工，指出 0 High / 1 Medium / 2 Low）；
    - 经主管逐条核验源码仲裁，确认 `v1.4.34` 的 `H1`、`H2`、`H5`、`M1`～`M5`、`L1`～`L5`、同值草案空更新修复及版本/防返工边界均已闭环；仅在 `H3`/`H4`/`H6` 返工实现中残留 **`0 Critical / 0 High / 5 Medium / 3 Low`**，未达 `0 Critical / 0 High / 0 Medium` 封板门槛，建议下一轮小补丁一次性清零封板。
  - **Medium（5 项，均须封板前闭环）**：
    1. **`P16.8B-R2-M1`（`H3` 夹击指纹按当前激活武器而非逐击实际方案计算）**：`src/lab/card-snapshot.ts:76-83`、`src/lab/battle-state.ts:197-208`、`src/lab/volley.ts:175-195` — `flanking(c, from, to)` 依赖 `canFlank(c, from)` 中 `selected(from.actor)?.style !== "bow"`；当角色当前方案为弓而 `volley()` 使用近战方案（混合套路或指定非当前近战方案）时，指纹中夹击恒为 `false`，第三方夹击盟友移开后仍判 `"ready"` 盲写过时 `+2` 夹击。请在 `card-snapshot.ts` 中独立于当前 `selected()` 的弓样式直接记录第三方对 `(from, to)` 的可夹击盟友贡献（或按实际逐击方案计算夹击依赖）。
    2. **`P16.8B-R2-M2`（`H6` 删除待审聊天消息自动解绑草案未校验 `pending(c)` / `applying` / `undoing` 与未落终态私有收据）**：`src/lab/cards.ts:141-172`（对比 `:598-604` 与 `archives.ts:104-137`） — 结算卡处于 `applying`/`undoing` 中断期间若 GM 删除该聊天消息，`detachDeletedCard()` 未校验活战斗未结写入/撤回即直接将草案置为 `"discarded"`，导致 `handoffCombat()` 漏报待处置草案且分击卡撤回恢复后余击被静默丢弃。请在该路径同步校验 `readyForPrivate(c)`、`!projectedLog(c).some(unresolved)` 与无未落终态收据，否则仅 `cards.delete(message.id)` 解除内存活卡、保留 `"review"` 交由 `handoffCombat()`/`closeArchiveDraft()` 显式结案。
    3. **`P16.8B-R2-M3`（`H6` `cleanArchive()` 清理事件收据后，已靠终态事件结案但仍留 `state: "review"` 的草案在 `handoffCombat()` 中复活）**：`src/lab/archives.ts:83-101, 227-280`、`src/lab/card-record.ts:84-96` — 卡片事件已 `done` 或经 `closeManually()` 结案时，若草案仍保留 `state: "review"` 且 `record.first === 0`，清理事件收据（`pruneCombatPrivate`）后 `related` 为空，`progress(r, [])` 回退使用 `record.first`，使已结案卡片重新显示为待处理未结草案。请在 `cleanArchive()` 删收据前（或 `closeManually()` 时）将已由终态事件证明结束的 `review` 草案持久化为明确终态（保留原骰与审计信息），并补测清理后再次 `handoffCombat()`。
    4. **`P16.8B-R2-M4`（`H3` `selfTarget` 的 `casterInputs()` 遗漏消耗品魔杖/卷轴余量与激活装备状态）**：`src/lab/card-snapshot.ts:30-49, 60-66` — `casterInputs()` 仅纳入带 `system.technique` 的物品，对自目标施放魔杖/卷轴法术（`system.product?.recipe`）或切换激活武器/装备状态未纳入 `sourceImage`，导致消耗/丢弃对应卷轴/魔杖或切换激活装备后 `compare()` 返 `"changed"` 而非 `"expired"`。请将角色激活方案及带 `product`/已穿戴机械物品的关键快照纳入 `casterInputs()`（仍排除无关背包整理）。
    5. **`P16.8B-R2-M5`（`H4` `spendResource()` 及部分意图路径在确定性业务前置校验前执行 `claim()`）**：`src/content/panel.ts:47-55`、`src/lab/intents.ts:137-194` — `spendResource()` 在 `turnWrite` 内先 `await ensureSettled()` 与 `await claim()`，随后才做 `guard(a, expected)`、`roundKey(a) !== round` 与余量检查；若并发变更触发确定性拒写，原请求凭据已被永久占位。请将确定性前置校验提前至 `claim()` 之前，并在 `claim()` 后复核一次。
  - **Low（3 项，建议顺手收敛）**：
    1. **`P16.8B-R2-L1`**：`src/lab/intents.ts:60-65, 120` `publicMember()` 包含 `unseen()` 检查，导致玩家对公开先攻表中处于 `veil` 状态的成员发起 `delay` 时在 GM 端被静默拦截（无核准按钮）；将 `unseen()` 下移至 `targetsFor()` 即可。
    2. **`P16.8B-R2-L2`**：`src/spells/cast.ts:534, 561-565`、`src/lab/outcomes.ts:73, 99-113` 治疗卡重算或 GM 改判治疗量后，摘要与 HP 变化反映新值但 `row.detail` 仍复用初始治疗量文案。
    3. **`P16.8B-R2-L3`**：`src/lab/archives.ts:401, 467-482` 交接区标题仍写「交接检查（只读）」，实际已含可持久化处置草案按钮，建议改为「交接检查与待审处置」。

---

### [需返工] v1.4.34 · P16.8B-MultiplayerAndLocks（玩家自治 + 聊天卡/治疗改判 + 跨模块死锁解除 + B05 五轮对账）
- **交付版本**：`v1.4.34`（基于 `4c9451c`；请用 `git diff 4c9451c..HEAD` 核验）
- **交付范围**：
  1. **玩家战斗意图自治通道 + 关联 Boss/伙伴攻击 + 单审批与自动化上限（`AUD-DEC-02`/`AUD-BUG-03`/`A05`/`A06`）**：普通玩家可由底部 HUD 与角色卡发起切武器/姿态/单打含关联 Boss/全力/施法/特技/职业资源池/延迟预备/结束回合意图，指定在线正式 GM 单写锁权威重算并落账（零跨角色直写、零私密泄露）；放行关联 Boss、玩家 `OWNER` 伙伴与 `issuedSummon` 召唤物；常规攻击与标准动作合并单次审批；世界 `auto` 绝不越过个人 `manual`/`assisted`；
  2. **聊天结算卡抗微移、治疗改判防反扣血与战中恢复（`AUD-BUG-04`/`AUD-BUG-08`/`A07`～`A09`）**：精准指纹收窄至本次相关对象（旁观者微移/整理背包不 `StaleTurn`），未应用完卡片最小草案持久化至 `combatPrivate` 支持刷新后余击查账；治疗行绿字 `+N HP` 且 GM 改判走 `applyHealing()`（止血/消非致命/封顶，绝不反扣血）；支持保留共享原骰的事实改判（如单目标豁免成败）与理由记录、全力首击倒敌重指/移交手裁及工作台超时查账；
  3. **跨模块死锁解除、保真防白嫖与生产收口（`AUD-BUG-01`/`02`/`07`、`F-08`～`F-10`、`R-05`、`A10`～`A13`）**：`identify.ts` 拆分 `containerId`/`appraiserId` 解除跨人/宝箱鉴定死锁、同日锁按 `(seal, appraiserActorId, day)` 隔离并支持密封壳体安全转交撤回；变形凭据升级为角色级持久形态 + 跨图传送门自动接管且 `unique()` 仅拦截活动场景冲突；`issuedSummon` 玩家召唤物合法踩陷阱（排除 `dead`）并建 GM 端场景×区域内存索引（无陷阱场景 0 次账本读取）；限次奇物实例周期追踪防转手刷新、商贸货 `tradeGood` 转手回收价不腰斩；GM 交接冻结旧请求与 20 场战报归档清理、编年史持久化去噪及生产彻底移除“测试”按钮与字样；
  4. **首跑 `B05` 五轮固定对账与防返工边界**：完成 4 级战士 vs 100 HP 关联 Boss 五轮独立手算对账（`91→91→79→71→66`、R4 撤回 79 重演 71、R6 双端全一致）；未触碰 `P17` 各项及 `MODDING.md`/`README`/`ROADMAP`，仅交付 `docs/p16.8b-multiplayer-locks-acceptance.md`、`docs/p16.8b-multiplayer-locks-deferred-issues.md`、`RELEASE_NOTES_v1.4.34.md`。
- **验证结果**：
  - 独立门禁校验（自动调度官复跑）：`npm run validate:content`（1,304 条）、`npm run validate:creatures`（6 示例 + 173 核心生物 / 359 用途 / 25 变体 / OGL §15）、`npm test` 87 个测试文件、**3,210 项全部通过**（较 `4c9451c` 新增 54 项回归），禁止痕迹与本机端口扫描 0 命中，`git ls-files resource` 为 0；
  - 开发侧完整构建与实机：单路 `VITEST_MAX_WORKERS=2 npm run package`、`npm run build:creatures`、4 份 ZIP `unzip -tq` 全绿；Foundry 14.360 无头双端实机全场景通过（含 `B05` 五轮、`B01`/`B02`/`B04`/`B07`/治疗 9→22/跨人鉴定/变形跨图/50 异图零读取/交接与 21 场留 20 场；临时服/浏览器/目录已清）；Gemini 4 Neon 首轮指出 2 High + 1 Medium 均已修复并复核关闭。
- **审核结论**：**需返工**（复审基线 `4c9451c..6e84340`，80 文件 +4,457/-702；主管单路复跑全量门禁 `validate:content`、`validate:creatures`、`tsc --noEmit`、`VITEST_MAX_WORKERS=2 npm test` 87 文件 / 3,210 项、`build`、`build:exporter`、`build:creatures`、`unzip -tq dist/pf1-reborn-creatures-core.zip` 全绿，清单对齐 `1.4.34`、`git ls-files resource` 为 0）：
  - **双盲子代理签收状态**：
    - 子代理 A（`gpt-6.3-astra` / `xhigh` / `long_context`）：首次调用触发 HTTP 422 内容过滤，经中性软件工程措辞第 1 次补调后**完整交付独立报告**（意见：不通过，指出 4 High / 5 Medium / 1 Low）；
    - 子代理 B（`gemini-4-neon` / `xhigh` / `long_context`）：首次调用即**完整交付独立报告**（意见：不通过，指出 3 High / 3 Medium / 2 Low）；
    - 经主管逐条核验源码仲裁，共确认 **`0 Critical / 6 High / 5 Medium / 5 Low`**，未达 `0 Critical / 0 High / 0 Medium` 封板门槛。
  - **已确认通过的板块**：未鉴定物品 `containerId`/`appraiserId` 拆分与密封转交撤回、变形跨图传送门多格占格检查与 `unique()` 活动场景限定、限次奇物实例追踪与商贸货 `tradeGood` 白名单、GM 交接 `writerEpoch()` 与编年史跨设备持久化去噪、生产除“测试”字样、`B05` 五轮手算对账（`91→91→79→71→66`）及防返工/版本边界均通过。
  - **High（6 项，均须封板前闭环）**：
    1. **`P16.8B-H1`（`targetsFor()` 在 `tokenVision` 场景硬依赖 GM 端 `vision.fov`，导致常规开视野地图、召唤物及跨墙 `delay` 意图一律被拒单）**：`src/lab/intents.ts:57-67, 110, 195`、`src/forms/execute.ts:189` — `targetsFor()` 在 GM 端要求 `turn.token.object?.vision?.fov?.contains(pos.x, pos.y)`。普通 GM 视角未选中当前玩家棋子时 `vision.active` 为假、GM 签发召唤物未启 `sight.enabled` 致 `vision` 恒为空、`delay` 复用 `targetsFor()` 导致先攻表公开但墙后的目标均被 `Blocked`。请对 `delay` 单独核验公开先攻表，不走 `fov`；对攻击/法术/能力在 `vision?.active` 为真时用 `fov`，否则回退几何视线 `evidence()` + `publicParticipant` + `!unseen`（必要时置 `approval = true` 交 GM 复核）。
    2. **`P16.8B-H2`（多目标全力攻击重复分配目标如 `[A, B, A, B]` 必然触发 `StaleTurn`）**：`src/lab/actions.ts:74-88`、`src/lab/volley.ts:247-248, 300-302`、`src/lab/cards.ts:203-209` — `volley.ts:247` 将未去重击序 `[A, B, A, B]` 传给 `cardStamp()`，而 `build()` 第 300 行去重为 `[A, B]`，`cards.ts:207-209` 重算 `now` 与 `before` 的 `selection` 及 `refs.length` 必不等导致恒抛 `StaleTurn`。请向 `cardStamp()` 统一传入去重后的参与者 ID 集合，另存逐击目标序列。
    3. **`P16.8B-H3`（聊天结算卡精准指纹漏检夹击盟友、第三方擒抱方与 `worldTime` 计时变化，且 `selfTarget` 绕过施法者失能/参数过期校验）**：`src/lab/card-snapshot.ts:12-52`、`src/lab/cards.ts:154, 272-292`、`src/lab/outcomes.ts:95-110`、`src/spells/cast.ts:531-549` — ① `snapshot()` 未覆盖第三方夹击状态、第三方擒抱 `activeHold()` 与相关对象 `visibleTimers(a)` 随 `worldTime` 到期，挂卡期变动仍判 `"ready"` 盲写过时修正；② `compare()` 第 50 行 `!before.selfTarget` 放过施法者自目标时的位置/槽位/CL/DC 变化甚至被打至昏迷，重算仍沿用旧 `spellInput` 落账自疗。请在 `snapshot()` 纳入每对 `flank`、相关对象 `activeHold()` 与 `visibleTimers(a)`（保持不纳旁观者坐标/背包），并对 `selfTarget` 拆分施法者资格/参数快照（变动一律 `"expired"`）。
    4. **`P16.8B-H4`（`settleIntent()` 持有全局非排队 `turnWrite` 锁期间等待 GM 模态弹窗，且取消时已永久消耗请求凭据）**：`src/lab/intents.ts:132-160`、`src/spells/cast.ts:121-126, 273`、`src/lab/volley.ts:249` — 玩家提交受威胁施法或破隐攻击意图时，`intents.ts:152-160` 在 `turnWrite` 内调用 `volley()` / `castRequested()` 弹出 `confirm`/`input`，全程阻塞全服所有并发写（含陷阱重试耗尽），且第 136 行提前占位 `intentReceipts.${m.id}` 导致 GM 取消后该条消息永久不可再核准。请将人机交互移至 `turnWrite` 外，确认后再加锁重验并落盘。
    5. **`P16.8B-H5`（治疗法术卡「保留原骰重算」未复核目标是否已变为不死生物，且回填旧 `care.after` 会覆盖挂卡期新增伤病）**：`src/spells/cast.ts:531-556`、`src/lab/outcomes.ts:62-68, 95-109, 128-136` — 治疗刷新直接按 `row.healingRoll` 调 `applyHealing()`，未校验 `live.magic.undead` 变更（正能量会误治疗新转不死生物）；且 `outcomes.ts:98-102` 复制 `old.care.after.abilityDamage`/`afflictions` 会静默抹掉挂卡后新增的属性伤或毒病。请复查目标生命类型（变更需接触/豁免则转 `Manual`），普通治疗严禁回填旧 `care.after` 无关伤病字段。
    6. **`P16.8B-H6`（手动关闭中断事件后聊天卡隐藏处置按钮，但归档仍视 `review + uncertain` 为未结卡导致永久无法归档）**：`src/lab/card-record.ts:71-81`、`src/lab/cards.ts:544-567`、`src/lab/archives.ts:73-95` — `closeManually()` 置 `phase: "manual"` 后 `progress()` 记入 `uncertain` 且 `remaining` 为空，`cards.ts:545` 仅在 `remaining.length > 0` 时显示移交/废弃按钮，而 `archives.ts:84` 仍以 `audit.uncertain` 阻断 `saveBattleArchive()`（删除待审消息亦产生孤立草案）。请同步处理 `uncertain` 草案与孤立草案的显式关闭处置入口（保留审计记录，解除归档死锁）。
  - **Medium（5 项，均须封板前闭环）**：
    1. **`P16.8B-M1`（`chargeState()` 与 `reservation()` 遗漏 `!issuedSummon(p.token)` 阻断玩家召唤物结算特技/法术）**：`src/lab/capacity.ts:103-105`、`src/spells/resources.ts:13-16` — 入口已放行 `issuedSummon`，但提交资源校验仍硬拒 `(!p.token.actorLink && actor.hasPlayerOwner)` 抛 `Conflict`。请两处补齐 `&& !issuedSummon(p.token)`。
    2. **`P16.8B-M2`（`intents.ts:owner()` 对 `masterLink`/`bond` 随从未校验主人 `OWNER` 权限与 `!link.suspended`）**：`src/lab/intents.ts:49-56` — 仅调 `disclosed(a, user)`（只检主人 `OBSERVER`），在随从改绑、主人撤权或暂停态下仍允许旧玩家提交意图。请与 `followers.ts:126` 对齐，强制 `!link.suspended && !!game.actors.get(link.master)?.testUserPermission(user, "OWNER")`。
    3. **`P16.8B-M3`（`assist` 法术由豁免成功改判失败时未清除 `magic.end`，导致 `prone` 提前自动过期）**：`src/spells/cast.ts:264, 418-423, 539-563` — `cast.ts:562` 仅对 `linked` 删除 `magic.end`，未覆盖 `r.kind === "assist" && r.onFailedSave`（如 *Grease*）。请一并清除 `magic.end`。
    4. **`P16.8B-M4`（战报被第 21 场挤出 20 场窗口后，导出底层收据缺失最终阶段映射，已撤回事件显示为 `done`）**：`src/lab/archives.ts:60-70, 125-127, 152-157` — 淘汰战报后仅剩 `seals` 摘要，底层私账原始事件仍为 `done`。请为保留收据的场次保存精简 `[eventId, finalPhase]` 映射并在导出时附带最终裁决阶段。
    5. **`P16.8B-M5`（危害内存索引读取重试耗尽后调用 `remove()` 并清出 `dirty`，不再安排重建致陷阱静默失效）**：`src/core/hazard-store.ts:94-123, 129-158` — 私账持续占用超 ~5 秒失败后即移除绑定且无后续恢复调度。请区分“确认无绑定”与“加载失败待重建”，保留失败态并安排有界退避重建。
  - **Low（5 项，建议顺手收敛）**：
    1. **`P16.8B-L1`**：`src/lab/intents.ts:200-224` `createChatMessage` 自动受理后未调用 `ui.chat.updateMessage(m)`，与渲染竞态可能残留报 `Duplicate` 的死「核准」按钮。
    2. **`P16.8B-L2`**：`src/lab/foundry.ts:102` 拦截旧 2 HP 无 `kind` 请求依赖 `game.settings.storage` 启发式，建议彻底清理生产中遗留 `testLoss` 分支。
    3. **`P16.8B-L3`**：`tests/multiplayer-locks.test.mjs:149-184` `B05` 单测用局部变量模拟撤回与能力余量，建议补充经真实 `commit()`/`reverse()` 的集成回归。
    4. **`P16.8B-L4`**：`vite build` 提示 `src/lab/intents.ts` 被 `actions.ts`/`foundry.ts` 无效动态导入，可改为静态导入消除构建告警。
    5. **`P16.8B-L5`**：`docs/p16.8b-multiplayer-locks-acceptance.md:3` 文案“未改复审台账”与实际新增 `docs/review-ledger.md` 不符，顺手修正。

---

### [已验收封板] v1.4.33 · P16.8A-CoreConsistency 特批极窄定向收口补丁
- **交付版本**：`v1.4.33`（基于 `9efc22f`；请用 `git diff 9efc22f..HEAD` 核验）
- **本轮补丁范围（按监督会话特批严格限定闭环 6 项）**：
  - `P16.8A-R3-H1`（High）：`src/lab/foundry.ts`、`src/lab/settlement.ts`、`src/spells/effects.ts` 关追踪攻击在审前与落盘前遇任意战斗池/神导术消耗源均抛 `LabError("Manual")` 转手裁；共享 `Receipt` 严格白名单剔除 `uses`/`tactics`/私有事件键，旧版已扣池仅保留只读兼容且撤回时整条替换防递归合并残留私有字段；
  - `P16.8A-R3-M1` & `P16.8A-R3-M2`（Medium）：`src/lab/foundry.ts` 移除 `origin.id === current.id` 限制，对任意攻击者未提交防御姿态及有效擒抱目标（含被擒方与发起方）统一转 `LabError("Manual")` 手裁；
  - `P16.8A-R3-M3`（Medium）：`src/lab/foundry.ts` 审批前后比对目标生物类型/亚种/亡灵标记与目标绑定，变更即触发 `LabError("Conflict")` 拦截（不重投破敌附加骰、不写入共享回执）；
  - `P16.8A-R3-L1` & `P16.8A-R3-L2`（Low）：`src/forms/batches.ts` 过期按轮召唤入新遭遇后显式 `dismiss` 抛出 `LabError("Conflict")`（后台扫描仍跳过）；`src/lab/foundry.ts`、`src/lab/settlement.ts` 零实损命中补封死分支与 `plan()` `newSeal` 契约严格一致可达且对称撤回；版本统一 `1.4.33`（兼容 `1.4.32`，独立样板 `1.0.0`、核心生物 `1.1.0` + `minimum: "1.4.30"` 不变），新增 `RELEASE_NOTES_v1.4.33.md`，未触碰其他业务文件或 `P16.8B`/`MODDING.md`/`README`/`ROADMAP`。
- **验证结果**：
  - 独立门禁校验（自动调度官复跑）：`npm run validate:content`（1,304 条）、`npm run validate:creatures`（6 示例 + 173 核心生物 / 359 用途 / 25 变体 / OGL §15）、`npm test` 85 个测试文件、**3,156 项全部通过**（较 `v1.4.32` 新增 14 项回归），禁止痕迹扫描 0 命中，`git ls-files resource` 为 0；
  - 开发侧完整构建：单路 `VITEST_MAX_WORKERS=2 npm run package`、`npm run build:creatures`、4 份 ZIP `unzip -tq` 全绿；Gemini 4 Neon 二次只读复核放行；未启动临时服或浏览器。
- **审核结论**：**通过（已验收封板）**（复审基线 `9efc22f..11fce9b`；主管单路复跑全量门禁 `validate:content`、`validate:creatures`、`tsc --noEmit`、`VITEST_MAX_WORKERS=2 npm test` 85 文件 / 3,156 项、`build`、`build:exporter`、`build:creatures`、`unzip -tq dist/pf1-reborn-creatures-core.zip` 全绿，业务源码严格限定 4 文件 + `contract.ts`，清单对齐 `1.4.33`（独立生物包 `1.1.0` + `minimum: "1.4.30"`，独立样板 `1.0.0`），未触碰 `P16.8B`/`MODDING.md`/`README`/`ROADMAP`，`git ls-files resource` 为 0；经双盲只读复审 `gpt-6.3-astra` + `gemini-4-neon` 与主管逐条源码核验仲裁，达成 **`0 Critical / 0 High / 0 Medium / 1 Low`**，准予封板 `P16.8A-CoreConsistency`）：
  - **全部 6 项复核焦点确认闭环**：
    - `P16.8A-R3-H1`：关追踪路径在审前（`needsPrivatePool`）、提交二次读回与 `resolveAttack` 后 `result.uses.length` 三重转 `LabError("Manual")`；`sharedAttack()` 严格白名单投影剔除 `uses`/`tactics`/`mods`/私有键；`playerUses()` 仅读存量 `"applied"` 回执，撤回经 `==` 整条替换并核验 `!legacyFields(saved)`；
    - `P16.8A-R3-M1` & `M2`：移除 `origin.id === current.id` 限制对任意攻方未提交防御/近战专攻姿态统一转手裁；以 `recordedHold(combat, recipient.id)` 覆盖被擒方与发起方（含单肢抓取）统一转手裁；
    - `P16.8A-R3-M3`：将 `events`、双方 UUID、`tags(origin)`、`tags(recipient)`、`targetBonuses`、`smiteDefense` 纳入本地 `effects` 指纹，审批期变更即抛 `Conflict`，不重投破敌骰、不写共享回执；
    - `P16.8A-R3-L1` & `L2`：`clearBatch` 明确区分 `"clock" | "background" | "dismiss"`，显式遣返遇新遭遇保护抛 `Conflict`（含竞态恢复 `active`），后台扫描仍安全跳过；零实损命中补封死改为 `result?.hit && !live.state.dead`，与 `plan()` `newSeal` 契约一致可达且对称撤回。
  - **非阻断记录（1 Low）**：`P16.8A-R4-L1`（`src/lab/settlement.ts:24-30`、`src/lab/foundry.ts:559-562`）共享回执脱敏剔除 `mods` 后，存在夹击/倒地等战术修正时重绘已存卡片的公式文本省略战术项而 `total` 保留含修正总值，属纯展示微瑕（不影响规则结算、撤回或隐私保护），可留待后续顺手微调。

---

### [需返工] v1.4.32 · P16.8A-CoreConsistency 第二轮复审收口补丁
- **交付版本**：`v1.4.32`（基于 `e107754`；请用 `git diff e107754..HEAD` 核验）
- **本轮补丁范围（闭环 `v1.4.31` 复审全部 1 High + 6 Medium + 3 Low）**：
  - `P16.8A-R2-H1`（High）：`src/lab/foundry.ts`、`src/spells/profile.ts` 关追踪战斗攻击完整接入战术/法术防护/抗力/吸收池及对称撤回，审批期变绑拒绝旧结果，旧回执无法对称记录的制裁首击与未提交防御姿态明确停下手裁；
  - `P16.8A-R2-M1` & `P16.8A-R2-L1`（Medium/Low）：`src/forms/batches.ts` 统一按 `b.round === undefined` 识别按秒计时批次，保留原战斗 ID 的按秒变形在跳过/扎营/刷新后不被静默解除且新遭遇受保护；清场中断重试先复查参战情况且原场景删除仍可续清；
  - `P16.8A-R2-M2`（Medium）：`src/time/panel.ts` 冻结失败窗口不与新推进合并，在途回拨删空再推仍结算，单次 `turnWrite` 有界批处理最多 8 窗口释放锁后续调度；
  - `P16.8A-R2-M3`/`M4` & `P16.8A-R2-L3`（Medium/Low）：`src/lab/{foundry,settlement}.ts` `minimumNonlethal` 清 `m1Head` 并监听角色/棋子 `nonlethal`/`stable`/`dead` 保护新账，真实 HP 伤害解除 `stable: true` 并对称撤回，仅新增死亡标志的命中同样支持撤销；
  - `P16.8A-R2-M5`/`M6`（Medium）：`src/depth/service.ts`、`src/lab/{battle-ledger,turn}.ts` `treat()` 创建事件预设 `e.private = true` 杜绝公开战报导出泄露可见 NPC 死伤；关追踪豁免与当前行动者倒地解耦；
  - `P16.8A-R2-L2`（Low）：`src/models.ts` 统一极端敏捷/力量吸取叠加负体型修正先合并再截底；版本统一 `1.4.32`（兼容 `1.4.31`，独立样板 `1.0.0`、核心生物 `1.1.0` + `minimum: "1.4.30"` 不变），新增 `RELEASE_NOTES_v1.4.32.md`，未触碰 `P16.8B`/`MODDING.md`/`README`/`ROADMAP`。
- **验证结果**：
  - 独立门禁校验（自动调度官复跑）：`npm run validate:content`（1,304 条）、`npm run validate:creatures`（6 示例 + 173 核心生物 / 359 用途 / 25 变体 / OGL §15）、`npm test` 85 个测试文件、**3,142 项全部通过**（较 `v1.4.31` 新增 30 项回归），禁止痕迹扫描 0 命中，`git ls-files resource` 为 0；
  - 开发侧完整构建：单路 `VITEST_MAX_WORKERS=2 npm run package`、`npm run build:creatures`、4 份 ZIP `unzip -tq` 全绿；Gemini 4 Neon 复核补充边界并二次确认关闭；未启动临时服或浏览器。
- **审核结论**：**需返工**（复审基线 `e107754..fbf5ae7`；主管单路复跑全量门禁 `validate:content`、`validate:creatures`、`tsc --noEmit`、`VITEST_MAX_WORKERS=2 npm test` 85 文件 / 3,142 项、`build`、`build:exporter`、`build:creatures`、`unzip -tq dist/pf1-reborn-creatures-core.zip` 全绿，`git ls-files resource` 为 0；经双盲只读复审 `gpt-6.3-astra` + `gemini-4-neon` 与主管逐条核验源码仲裁，确认 `P16.8A-R2-M1`～`M6`、`R2-L2` 及防返工/版本边界已**全部闭环**，仅在 `P16.8A-R2-H1` 关追踪战斗攻击旧回执路径集中残留 **`0 Critical / 1 High / 3 Medium`** 阻断项与 2 Low，未达 `0 Critical / 0 High / 0 Medium` 封板门槛，建议以极窄定向补丁一次性收口）：
  - **High（1 项，须封板前闭环）**：
    1. **`P16.8A-R3-H1`（关追踪攻击把攻方 `guidance` 及 GM 私有战斗资源池消耗写入目标 NPC 共享 `labReceipts`，移出目标后神导术复活且私有池键泄露给观察者）**：`src/lab/foundry.ts:114-122, 256-271, 348-358`、`src/lab/settlement.ts:95-111`、`src/spells/effects.ts:31-42` — 关追踪路径（`!privateHit`）将 `result.uses` 写入受击独立 NPC 的共享 `flags.pf1-reborn.labReceipts`：① 当攻方携带 `guidance` 命中 NPC B 且随后将 NPC B 从 `combat.turns` 中移除时，`playerUses(c)` 仅遍历当前参战列表，攻方已耗 `guidance` 余量自动复活为 1 可再次白嫖（违反 `F-05`），且原施法撤销的 `playerUses(c)` 冲突校验同步失效；② 共享 `labReceipts` 同步至全体观察者客户端，保留 `uses`（含 GM 私有事件 ID/池键）与 `attack.tactics` 会暴露 GM 私有施法池状态。请在关追踪路径（`!privateHit`）对涉及跨参战者资源（如攻方 `guidance`）或 GM 私有战斗事件池/状态（或任意 `result.uses.length > 0`）直接停下手裁（`LabError("Manual")`），并禁止将私有战斗信息写入共享 `Receipt`。
  - **Medium（3 项，均在 `src/lab/foundry.ts` 同一关追踪守卫块，须封板前闭环）**：
    1. **`P16.8A-R3-M1`（非当前行动者绕过未提交防御姿态保护）**：`src/lab/foundry.ts:266-270`、`src/lab/relations.ts:72-119` — `combatAdjustments()` 对任何开启 `defensive`/近战 `expertise` 的攻方均施加命中罚值，不区分是否当前行动者；`foundry.ts:266` 的 `if (origin.id === current.id)` 导致非当前行动者绕过未提交姿态拦截，再次出现只扣命中不获闪避收益。请移除 `origin.id === current.id` 限制，按实际攻方 `origin.id` 统一检查。
    2. **`P16.8A-R3-M2`（关追踪攻击打倒擒抱目标后撤回无法恢复已解除的擒抱）**：`src/lab/foundry.ts:256-271`、`src/lab/options.ts:158-183` — 目标处于有效擒抱时，关追踪攻击使其负血/昏迷会经 `reconcileHolds()` 永久写入 `endedHolds`，随后撤销独立回执无法还原擒抱。请在关追踪守卫中对处于有效擒抱（`grapple(combat, recipient.id)` / `recordedHold(combat, recipient.id)`）的目标直接 `throw new LabError("Manual")` 停下手裁。
    3. **`P16.8A-R3-M3`（审批提交前复核未覆盖 `attackDefense()` 依赖的目标特征快照）**：`src/lab/foundry.ts:283-292, 318-328` — `original` 在 `attackDefense()` 前生成，提交复核仅比对 `readRequest` 基础 `facts` 与 `events(combat)` 指纹，未复核目标 `creatureType`/`traits` 等 `targetBonuses()` 读取字段（审批期间修改目标特征可致旧宿敌加值或漏拦新出现的 `firstSmite`）。请在 `route` 指纹或提交复核中纳入目标生物特征与非随机 `attackDefense` 静态状态校验。
  - **Low（2 项，建议顺手一并收敛）**：
    1. **`P16.8A-R3-L1`**：`src/forms/batches.ts:163-164`、`src/forms/execute.ts:76-85` — 已过期的按轮召唤物进入新遭遇后，显式点击主动遣返（`dismiss`）调用 `clearBatch` 时被 `protectCombat && !canResume(b)` 静默 `return`，未删棋子却返回成功；请区分自动到期恢复与显式 `dismiss`（或显式遣返遇保护抛 `Blocked`）。
    2. **`P16.8A-R3-L2`**：`src/lab/foundry.ts:348-355`、`src/lab/settlement.ts:91-92` — 生产入口仅在 `result.loss > live.state.temp` 时调用 `sealDeath()`，致使零实际 HP 损失但补写 `survival.dead` 的回执分支仅纯单测可达；如验收要求命中即补封死可在 `result.hit` 时同步判定。

---

### [需返工] v1.4.31 · P16.8A-CoreConsistency 第一轮审查收口补丁
- **交付版本**：`v1.4.31`（独立生物模块 `pf1-reborn-creatures-core` 升至 `1.1.0` 且 `minimum: "1.4.30"`，独立样板保持 `1.0.0`；基于 `844f33e`，请用 `git diff 844f33e..HEAD` 核验）
- **本轮返工范围（闭环 `v1.4.30` 审查全部 5 High + 8 Medium + 3 可顺手收口 Low，`L3` 留归 `P16.8B`）**：
  - `P16.8A-H1`～`H5`：战斗绑定型防死结界回归轮次/事件/取消单一真源、不再由墙钟静默开关；早操 `castingIssue()` 纳入 `passiveConditions(a)` 昏迷/震慑；`time/panel.ts` 原生推进区间写完才出队、不跨越主动跳过时段且单条写入失败不阻塞后续区间；战外及关追踪玩家攻击回执持久化并对称撤回 `minimumNonlethal` 与 `survival.dead`（不复制完整生存快照、拒绝覆盖后续改值）；核心生物包 `module.json` 升至 `1.1.0` 与 `minimum: "1.4.30"`；
  - `P16.8A-M1`～`M8`：战外按秒变形纳入受控跳过与扎营豁免；`printedProfiles()` 透传 `ability`（不重复加算印刷命中，兼容强化力量反超）；`restRisk()` 纳入按轮折磨作为立即风险；NPC/魔宠/动物伙伴措手不及 AC 同步保留敏伤罚值；合法等价 DR 合并取高、超 16 种条件双语明确阻断不截断；旧 `bond` 伙伴同步与撤级预览计入 CON 损伤/吸取/负向等级；关追踪时 GM 确认豁免走可撤回私有战斗记录且不耗神导术；战内召唤在提交战斗前先落中间阶段凭据，删战斗不再误返位；
  - `P16.8A-L1`/`L2`/`L4`：隐藏 0 HP 当前行动者支持 GM 私下登记标准动作；更新 `see-invisibility` 早操预览文案；医疗术撤回恢复独立棋子原有稀疏 Delta 继承；版本统一 `1.4.31`（兼容 `1.4.30`），新增 `RELEASE_NOTES_v1.4.31.md`，未触碰 `P16.8B`/`MODDING.md`/`README`/`ROADMAP`。
- **验证结果**：
  - 独立门禁校验（自动调度官复跑）：`npm run validate:content`（1,304 条）、`npm run validate:creatures`（6 示例 + 173 核心生物 / 359 用途 / 25 变体 / OGL §15）、`npm test` 85 个测试文件、**3,112 项全部通过**（较 `v1.4.30` 新增 45 项回归），禁止痕迹扫描 0 命中，`git ls-files resource` 为 0；
  - 开发侧完整构建与实机：单路 `VITEST_MAX_WORKERS=2 npm run package`、`npm run build:creatures`、4 份 ZIP `unzip -tq` 与 LevelDB 173/173 回读一致；Foundry 14.360 八组无头双端真机复验全通过（含故障注入与重载撤回、临时服/浏览器/目录已清）；Gemini 4 Neon 二次只读复核放行。
- **审核结论**：**需返工**（复审基线 `844f33e..c1ec6c1`；主管单路复跑全量门禁 `validate:content`、`validate:creatures`、`tsc --noEmit`、`VITEST_MAX_WORKERS=2 npm test` 85 文件 / 3,112 项、`build`、`build:exporter`、`build:creatures`、`unzip -tq dist/pf1-reborn-creatures-core.zip` 全绿，清单版本对齐 `1.4.31` / 独立生物包 `1.1.0` + `minimum: "1.4.30"`，`git ls-files resource` 为 0；经双盲只读复审 `gpt-6.3-astra` + `gemini-4-neon` 与主管逐条核验源码仲裁，确认 `v1.4.30` 的 `H1`/`H2`/`H5`/`M2`/`M3`/`M4`（常规边界）/`M5`/`M6`/`M8`/`L1`/`L2`/`L4` 与防返工边界均已闭环，但在 `H3`/`H4`/`M1`/`M7` 的返工实现中新引入或残留 **`0 Critical / 1 High / 6 Medium / 3 Low`**，未达 `0 Critical / 0 High / 0 Medium` 封板门槛）：
  - **High（1 项，须封板前闭环）**：
    1. **`P16.8A-R2-H1`（`H4` 新开放的关追踪战斗攻击路由静默绕过有效战斗法术防护与战术修正）**：`src/lab/foundry.ts:113-124, 227-254` — 本轮 `combatRoute()` 新允许 `combat.started && !turnTracker` 走 `plan()`/`write()` 自动结算玩家攻击，但 `readRequest()` 第 113 行仍仅在 `turnTracker` 开启时调用 `tactics()` 与 `applyMagic()`。当战斗中存在有效法术防护/增益（护盾、能量抗力、吸收池、制裁、破敌、夹击/倒地等）而 GM 关闭回合追踪时，该路径仅检查了 `veil` 与 `obscurity`，静默忽略其余全部战斗法术与战术修正，导致错判命中、过量扣血甚至误封死 `survival.dead = true`。请在关追踪分支要么完整接入非消耗型防护计算并对存在需扣池/战斗效果的情况显式转 `Manual`，要么明确仅在双方无活动战斗法术/效果时允许走旧回执。
  - **Medium（6 项，均须封板前闭环）**：
    1. **`P16.8A-R2-M1`（`M1` 战内施放的按秒变形批次携带 `b.combat` 但无 `b.round`，脱战后跳过/扎营仍被 `initExpiry()` 静默解除且面板漏列）**：`src/forms/execute.ts:147-150`、`src/forms/batches.ts:57-58, 73, 90, 246` — 战内施放的分钟/小时级变形（如自然变身/野兽形态）写入了 `b.combat` 但 `b.round === undefined`。`timedBatches()`/`settleBatches()`/`initExpiry()` 误用 `!b.combat` 而非 `b.round === undefined` 区分按秒时钟批次，导致脱战后时间面板预览漏列、取消勾选跳过或 8h 扎营时仍被 `initExpiry()` 80 ms 后无视 `canSettle()` 静默清除（`undoCamp()` 无法恢复，进入新战斗亦被强行解除）。请统一改用 `b.round === undefined` 判定按秒时钟批次。
    2. **`P16.8A-R2-M2`（`H3` `drainClock()` 回拨后游标跳过新窗口、失败窗口合并新推进与持续占锁）**：`src/time/panel.ts:282-318` — ① 队列为 `[W0(失败), W1(在途)]` 时，若异步期间时钟回拨删空两窗口并紧接着原生推进推入 `W2` 到 `intervals[0]`，`drainClock()` 恢复后因 `i = 1 >= intervals.length` 直接退出且 `scheduled === undefined`，永久滞留 `W2`；② `!draining` 时连续原生推进会按 `last.to === time - delta` 并入已失败的 `last` 窗口，使同一角色新到期效果被旧失败阻塞；③ 动态 `intervals.length` 循环在高频推进下可长期占用 `turnWrite` 写锁。请按本轮尝试集合（如 `WeakSet`）处理有界窗口快照、回拨变更时安全复位扫描并冻结已失败窗口禁止与新推进合并，结束后有余量则重新调度。
    3. **`P16.8A-R2-M3`（`H4` `minimumNonlethal` 回执未清 `m1Head` 致交叉撤销抹掉 `labHead`）**：`src/lab/foundry.ts:173-179, 555-580` — `loss === 0, minimumNonlethal === true` 时 `write()` 仅写 `labHead` 与 `system.nonlethal` 未写 `m1Head = null`，且 `preUpdateActor`/`preUpdateToken` 未监听 `nonlethal`/`survival.dead`；撤销此前仅改 HP 的战斗事件会放行并清空较新的 `labHead`，使最低非致命回执永久失去撤销入口。请于 `!noDamage` 时同步写 `m1Head: null`，并在 `preUpdateActor`/`preUpdateToken` 纳入 `nonlethal` 与 `survival.dead`。
    4. **`P16.8A-R2-M4`（`H4` 战外/关追踪攻击未解除负血稳定 NPC 的 `survival.stable` 状态）**：`src/lab/foundry.ts:327-337`、`src/lab/settlement.ts` — 负血稳定 NPC 再受真实 HP 伤害时仅算 HP 与 `sealDeath`，未复用 `changeHP()` 解除 `stable: true`（并纳入回执冲突核验与撤销），导致与战斗路径（解除稳定转濒死）不一致。
    5. **`P16.8A-R2-M5`（`M7` `treat()` 创建事件未先设 `e.private = true` 致 GM 私有豁免混入公开战报导出）**：`src/depth/service.ts:151`、`src/lab/battle-ledger.ts:252-256`、`src/chronicle/record.ts:91, 103` — `treat()` 为 GM 私下操作且无公开聊天卡，但创建 `e` 时未设 `e.private = true`，使 `battle-ledger.ts:253` 先调用 `cardMode(event, "public")` 加入 `publicCards` 再置私有，在公开消息模式下经 Chronicle 将可见 NPC 的濒死/死亡记录导出给玩家端。请在 `treat()` 创建事件时直接设 `e.private = true`。
    6. **`P16.8A-R2-M6`（`M7` 关追踪豁免仍依赖未 `defeated` 的当前行动者，确认后仍可能抛 `Manual`）**：`src/lab/turn.ts:30-48`、`src/depth/service.ts:118-125` — `activeTurn(true)` 仍要求 `combat.combatant` 存在、未 `defeated` 且在当前活动场景；关追踪时若当前行动者已倒地，另一正常参战者点击确认“剔除一次性加值后继续”仍会触发 `Manual` 死胡同。请将 `untrackedSave` 私有记录上下文与当前行动者行动资格解耦（或在弹确认前即拦截提示手裁）。
  - **Low（3 项，建议顺手收敛）**：
    1. **`P16.8A-R2-L1`**：`src/forms/batches.ts:156-194, 245-248` 时钟清理写入 `clearing` 后中断、角色随后参战再重载时，恢复分支未重新执行 `canSettle()` 参战保护。
    2. **`P16.8A-R2-L2`**：`src/models.ts:160-163, 176-187` 极端敏捷吸取叠加负体型修正跌破 0 时分项差额比合并截底多扣 1 AC（与 `companion.ts` 不一致）。
    3. **`P16.8A-R2-L3`**：`src/lab/settlement.ts:100-108, 120-124` `plan()` 在理论输入 `loss === 0 && !minimumNonlethal && sealed === true` 时未将状态视为 `applied`。

---

### [需返工] v1.4.30 · P16.8A-CoreConsistency（时钟/到期真源 + 召唤不返位 + 生物契约扩容 + 生死/资格/生存精度）
- **交付版本**：`v1.4.30`（基于 `536664e`；请用 `git diff 536664e..HEAD` 核验）
- **交付范围**：
  1. **世界时间与到期单一真源（`A01`/`A02`、`T01–T04`）**：`src/time/panel.ts` 统一管理旧召唤登记与 `formBatch`（跳过保持跨切图/刷新不动、勾选按批幂等清理、外部自然正向推进），扎营推进绝不隐式清理召唤；`time/effects.ts`、`depth/rules.ts`、`defense/state.ts` 与 `hud/turn.ts` 共用单一已结算状态真源，未勾选结算保持有效并标「已到时待 GM 结算」，回拨不复活已结算来源；
  2. **召唤返位回归 PF1 原典（`AUD-DEC-01`、`UAT-C03`）**：`src/forms/batches.ts` 仅在首只落放前取消/写入失败补偿与 GM 战斗撤销时退还每日法术位；自然到期、主动遣返、阵亡删棋与战斗结束均保留消耗不退位；
  3. **生物契约前置扩容与实例 `creatureType` 补全（`AUD-DEC-03`、`F-07`、`UAT-C04`/`FRM-07`）**：扩展 `forms/contract.ts` 可选字段（`natural.trip`/`ability`、`defenseArray`/`sr`/`criticalImmune`/`speeds`），合并固有防御与天界/炼狱模板防御；239 条召唤映射完整写入真实 `system.creature.creatureType` 与变体亚种（不混入用途标签），合集狼与召唤狼宿敌/破敌完全一致；同步核心生物包代表性条目新字段并更新 `hashes.json` 与 `validate:creatures`（分别校验原始机械基线与新增字段摘要）；
  4. **生死持久化、资格复核、一次性来源与生存精度闭环（`F-01`～`F-06`、`G-01`、`AUD-BUG-10`）**：负级致死与战外致死危害持久化跨收战/切图/重登不复活；死魔宠/死动物伙伴不因主人涨血或升级复活；一键早操预览+落账双次复核生命态与形态施法资格；*医疗术* / *群体医疗术* 清除结构化属性伤/毒病/失明并保留吸取与负级且可原子撤销；*神导术* 在 GM 暗点名与折磨豁免中消耗一次余量不白嫖；0 HP 失能非治疗标准动作完成扣 `-1 HP` 且可撤销；长休/扎营对濒死/流血/途中致命豁免前置停顿交 GM 决策；补齐顽强负血含非致命昏迷、正血流血跌负不多扣 1 HP、最低 1 非致命入 `system.nonlethal` 及高敏穿甲措手不及 AC 保留敏伤罚值；
  5. **防返工边界**：未触碰 `P16.8B` 各项、未改 `MODDING.md`/`README`/`ROADMAP`，仅交付 `docs/p16.8a-core-consistency-acceptance.md`、`docs/p16.8a-core-consistency-deferred-issues.md`、`RELEASE_NOTES_v1.4.30.md`。
- **验证结果**：
  - 独立门禁校验（自动调度官复跑）：`npm run validate:content`（1,304 条）、`npm run validate:creatures`（6 示例 + 173 核心生物 / 359 用途 / 25 变体 / OGL §15）、`npm test` 85 个测试文件、**3,067 项全部通过**（较 `536664e` 新增 61 项回归），禁止痕迹扫描 0 命中，`git ls-files resource` 为 0；
  - 开发侧完整构建与实机：单路 `VITEST_MAX_WORKERS=2 npm run package`、`npm run build:creatures`、4 份 ZIP `unzip -tq` 与 LevelDB 173/173 回读一致；Foundry 14.360 七组双端无头隔离演练全通过（临时服/浏览器/目录已清）；Gemini 4 Neon 首轮指出 3 项已修复并二次复核放行。
- **审核结论**：**需返工**（复审基线 `536664e..afe19db`；主管单路复跑全量门禁 `validate:content`、`validate:creatures`、`tsc --noEmit`、`VITEST_MAX_WORKERS=2 npm test` 85 文件 / 3,067 项、`build`、`build:exporter`、`build:creatures`、`unzip -tq dist/pf1-reborn-creatures-core.zip` 全绿，`git ls-files resource` 为 0；经双盲只读审查 `gpt-6.3-astra` + `gemini-4-neon` 与主管逐条核验源码仲裁，共确认 **`0 Critical / 5 High / 8 Medium / 4 Low`**，未达 `0 Critical / 0 High / 0 Medium` 封板门槛）：
  - **已确认通过的高危红线**：
    - **OGL 脱敏与双哈希门禁 100% 合规**：173 只核心生物原有机械基线 `cab825c2...` 零漂移，新增字段（`speeds` 106、`criticalImmune` 25、`trip` 6、`ability` 243）全为受限枚举/布尔/数字，零 PI 专名、零风味散文、零私有路径，`validate-creatures.mjs` 双哈希校验严密；239 条召唤映射 `creatureType` 与亚种准确且与合集狼宿敌/破敌一致；
    - **神导术暗点名 0 公开剧透泄露**、**死亡持久化 `survival.dead` 权限守卫严密**、**死随从不随主人涨血/升级复活**、**医疗术清除结构化异常保留吸取与负级**、**防返工边界严守**（未触碰 `P16.8B` 及 `MODDING.md`/`README`/`ROADMAP`）。
  - **High（5 项，均须封板前闭环）**：
    1. **`P16.8A-H1`（战斗绑定型防死结界仍用墙钟比较，破坏 `A01/A02` 单一到期真源与回拨不复活）**：`src/depth/rules.ts:56-60`、`src/depth/index.ts:78-80` — `warded()` 对计时器型已改为成员真源，但第 59 行对战斗内 `s.survival.ward` 仍执行 `w.end <= now`（且 `updateWorldTime` 触发 `a.reset()`）。战斗轮次未到时，GM 在时间面板**取消全部勾选**推进越过 `w.end` 会导致防死结界静默失效，随后回拨时钟又瞬间复活。请移除 `w.end <= now` 墙钟分支，仅以 `combat`/`round`/`event`/`cancel`（或显式持久结算状态）为单一真源。
    2. **`P16.8A-H2`（早操资格复核漏查结构化 `unconscious`/`stunned` 计时与规则条件，`F-03`）**：`src/qol/routine.ts:30-36, 183-190` — `castingIssue()` 仅校验 `healthState(a)` 与 `canCastInForm(a, user)`，未读取 `passiveConditions(a)`（`src/spells/effects.ts:104-111`）。正 HP 无非致命伤但带有结构化 `unconscious` 或 `stunned` 条件的战外角色，在早操预览、最终提交与逐步 `validateStep()` 均被放行扣位施法。请将 `passiveConditions(a)` 中的失能/昏迷/震慑条件并入统一施法资格检查。
    3. **`P16.8A-H3`（外部连续推进世界时间异步中断可能永久漏结算到期来源，`A01`）**：`src/time/panel.ts:224-272` — `tick()` 进入 `turnWrite` 首位即执行 `interval = undefined`（第 246 行），后续各步检查 `game.time.worldTime !== time` 即 `break`。若多角色/召唤在 `t=60` 同时到期，首个 Actor 写入 await 期间外部推进到 `61`，旧任务中断、新任务新建 `(60, 61]` 窗口，剩余 `end === 60` 的来源将永久不被自然推进结算；且第 227–230 行 `rebornClock` 会清空待触发的原生 `interval`。请改用未完成原生区间队列或已完成游标，异步写入完成前不丢弃旧窗口。
    4. **`P16.8A-H4`（战外或关闭 `turnTracker` 玩家攻击回执路径丢弃「最低 1 非致命」写入与 `sealDeath`，`AUD-BUG-10` & `F-01`）**：`src/lab/foundry.ts:144-174, 280-284`、`src/lab/settlement.ts:55-96` — 非 `privateHit` 回退分支走 `plan()` → `write()`，当 `result.minimumNonlethal === true`（`result.loss === 0`）时既不写入 `system.nonlethal` 也不生成撤销记录；当致命一击将独立 NPC 棋子打至 `<= -CON` 时亦未写入 `system.survival.dead = true`。请在 `Receipt`/`plan()`/`write()`/`undoValue()` 中统一持久化与对称回滚 `nonlethal` 增量及 `survival.dead`。
    5. **`P16.8A-H5`（核心生物包新增字段破坏旧系统 `z.strictObject`，但 `module.json` 仍标 `1.0.0` 且兼容 `>= 1.4.28`）**：`integrations/pf1-reborn-creatures-core/module.json:4, 11-18`、`integrations/pf1-reborn-creatures-core/actors.ts:25` — 新建 LevelDB 嵌入带 `speeds`/`criticalImmune`/`trip`/`ability` 的 `formTemplate`，而 `v1.4.28`/`v1.4.29` 的 `src/forms/statblock.ts` 使用 `z.strictObject` 不识别这 4 个新键，在旧系统安装将导致 `readTemplate()` 拒收全部标注生物。请将独立模块版本升至 `1.1.0` 并将 `relationships.systems[0].compatibility.minimum` 提升至 `1.4.30`（同步检查校验脚本与文档）。
  - **Medium（8 项，均须封板前闭环）**：
    1. **`P16.8A-M1`（战外按秒变形批次绕过时间面板跳过开关并破坏扎营撤回对称性，`A01`/`T01`/`T03`）**：`src/forms/batches.ts:237, 248`、`src/time/panel.ts:183`、`src/depth/party.ts:138` — `batches.ts:237` 仅豁免 `b.template && !b.combat`（召唤），未豁免 `!b.template && !b.combat`（战外按秒变形），且 `updateWorldTime` Hook 无条件触发 `initExpiry()`。时间面板全不勾选跳过或 8h 扎营后 80 ms 会静默解除变形，且 `undoCamp()` 回退时钟后无法恢复变形形态与每日消耗。请将战外按秒变形纳入 `time/panel.ts` 勾选/原生窗口结算，并将 `batches.ts:237` 豁免改为 `!b.combat`。
    2. **`P16.8A-M2`（核心生物包 243 条天生攻击 `ability` 标注在 `printedProfiles()` 中被 `"manual"` 硬编码覆盖成死数据，`AUD-DEC-03`/`F-07`）**：`src/forms/bestiary.ts:124-126`、`src/models.ts:163, 173`、`src/lab/relations.ts:122-123` — 全部核心合集 Actor 与 239 条召唤实例均走 `printedProfiles()`，第 125 行仍写死 `ability: "manual"`，导致新增 243 条 `str`/`dex` 标注在运行时全部失效，狼/猎豹受属性伤或被擒抱时命中派生与轻量化生物分裂。请改为 `a.ability ?? "manual"`（并按 `augment` 下 Weapon Finesse 力量反超规则处理）。
    3. **`P16.8A-M3`（`restRisk()` 过滤按轮毒药导致带毒脱战后可直接长休/扎营不停顿，`G-01`/`VIT-08`）**：`src/depth/health.ts:31-37` — 第 35 行 `s.afflictions.filter(r => r.unit !== "round")` 直接丢弃所有按轮计时毒药，导致中毒脱战角色长休/扎营跳过 GM 停顿直接睡满 8 小时。请将未清除的 `r.unit === "round"` 折磨映射为立即风险 `{ at: now, reason: r.name }` 纳入拦截排序。
    4. **`P16.8A-M4`（高敏穿甲措手不及 AC 保留敏伤罚值未覆盖 NPC/魔宠与动物伙伴，`AUD-BUG-10`/`UAT-E03`）**：`src/models.ts:163, 171, 176-177`、`src/character/companion.ts:34, 42` — 仅 `character/rules.ts:205-210`（正式 PC）保留了敏伤罚值；`models.ts:171` 对 `DEX >= 12` 的 NPC/魔宠计算 `deny` 仍为 `0`，`companion.ts:42` 动物伙伴 `flat`/`flatTouch` 未计负敏与 `-damagePenalty(injuries, "dex")`。请同步修复 NPC/魔宠与动物伙伴的措手不及 AC 派生。
    5. **`P16.8A-M5`（合法 16 条 DR 轻量化生物叠加天界/炼狱模板达 17 条导致 `arraySchema.parse()` 越界失败，`F-07`）**：`src/forms/mechanics.ts:66-80`、`src/defense/model.ts:15-19` — 合法 16 条 DR 输入叠加模板 DR 后达 17 条直接抛错。请在合并前规范化去重或为模板 DR 保留容量校验与清晰预览提示。
    6. **`P16.8A-M6`（旧 `bond` 动物伙伴同步与撤级预览 HP 差额未计入 CON 损伤/吸取/负级，`F-02`）**：`src/character/lifecycle.ts:202`、`src/core/followers.ts:74` — 与 `masterLink` 的 `linkedHP()` 不一致，旧 `bond` 仍用无伤 `companionHP(rank) - companionHP(old.rank)` 计算增量，带 CON 伤升级时可能多回血甚至超上限。请统一复用带当前伤情与负级的上限差额计算。
    7. **`P16.8A-M7`（神导术生效且战斗已开但关闭回合追踪时，折磨/负级豁免 GM 确认继续仍必抛 `Manual`，`F-05`）**：`src/depth/service.ts:108-124` — 第 118 行弹确认提示“剔除一次性加值后继续”，但 GM 确认后第 122 行 `if (current && !turn) throw new LabError("Manual")` 必定失败（现有单测仅测取消分支）。请明确支持无回合受控落账或在弹确认前直接阻断提示手裁，并补测确认路径。
    8. **`P16.8A-M8`（战内召唤提交战斗事件后持久化 `active` 失败且先删战斗，冷恢复会误退位，`AUD-DEC-01`）**：`src/forms/execute.ts:183-191`、`src/forms/batches.ts:154, 232-239` — `commit(turn, event)` 成功后若 `save(rows)`（切 `active`）失败且恢复前战斗被删，冷恢复找不到 `combat` 事件会将残留 `building` 批次当作失败补偿退还法术位。请增加不依赖 `Combat` 存活的落放提交凭证或中间阶段防止误退位。
  - **Low（4 项，建议顺手收敛或记录）**：
    1. **`P16.8A-L1`**：`src/lab/combat.ts:92-96` 隐藏状态的 0 HP 参战者由 GM 点击标准动作时，`member()` 过滤隐藏棋子导致误抛 `StaleTurn`（与 `turn.ts:34` 不一致）。
    2. **`P16.8A-L2`**：`src/qol/routine.ts:161-164` 早操预览仍将已接入防线自动化的 `see-invisibility` 标为「仅计时，效果由 GM 裁定」。
    3. **`P16.8A-L3`（归 `P16.8B` 跟踪）**：`src/lab/foundry.ts:275, 330-335` 仅当回合内 `window` 存在时将攻击与 0 HP 标准动作扣血合入同一 `finish()` 事件；非当前回合审批或分开审批标准动作时为两笔事件，随 `P16.8B` 玩家行动意图重构一并统一。
    4. **`P16.8A-L4`**：`src/lab/battle-ledger.ts:117-138` 独立棋子撤销 *医疗术* 时对非 HP 字段（`timed.entries`/`abilityDamage`/`survival`）回写快照值而未移除新增 Delta 覆盖（撤销数值正确，仅后续原型继承行为不同），建议后续统一增强。

---

### [已验收封板] v1.4.29 · P16.5B-CoreBestiary 第一轮双盲终审收口补丁
- **交付版本**：`v1.4.29`（独立生物模块 `pf1-reborn-creatures-core` `1.0.0`，基于 `5ab0a36`；请用 `git diff 5ab0a36..HEAD` 核验）
- **本轮返工范围（闭环 `v1.4.28` 双盲脱敏终审全部 1 High + 6 Medium + 2 Low）**：
  - `P16.5B-H1`（High，许可正文与 §15 单一事实来源）：`integrations/pf1-reborn-creatures-core/OGL-1.0a.txt` 明确分节列出 `Designation of Open Game Content` 与 `Designation of Product Identity`；`section15.txt` 统一收敛完整 16 条 §15（OGL 1.0a、SRD 3.5、B1–B4、4 种实际转引 ToH 生物、PF1 Reborn 与 PF1 Reborn Core Creatures），由 `tools/validate-creatures.mjs` 提取 `OGL-1.0a.txt` 完整 §15 逐行精确比对并验证两节声明；
  - `P16.5B-M1` & `P16.5B-M6`（Medium）：`src/forms/catalog.ts` 移除硬编码模块 ID，改按通用可读来源、`replacesPacks` 与 `(name, mode)` 判定内置示例遮蔽，支持 P10 整包禁用回退、第三方传递替代链、原牛保留野兽形态 II/自然变身且单项禁令不可借示例绕过；
  - `P16.5B-M2` & `P16.5B-M3`（Medium）：`src/forms/bestiary.ts` 紫菌 4× 触手按主攻判定（`g.actions.length > 1`）；海豚/虎鲸等纯游泳无陆/飞/掘速生物纳入水生门禁；
  - `P16.5B-M4` & `P16.5B-M5`（Medium）：`src/forms/{variants,mechanics,bestiary}.ts` 强化召唤同步提升变体 CON 依赖 DC（Mephit 喷吐 13→15、雄蚁毒 16→18）且不误改非 CON DC，补齐双手武器 1.5×、`weaponFinesse` 力量反超与 `agileManeuvers` CMB 精度；召唤实例摘要剔除传送/跨界/再召/许愿禁用能力（保留合集基卡）；
  - `P16.5B-L1` & `P16.5B-L2`（Low）：`src/forms/shapes.ts` 超大型风元素飞行 120 尺；清理验收记录中的本机运行环境端口号字样；版本统一 `1.4.29`（兼容 `1.4.28`，两独立模块 `1.0.0`，基卡/映射/哈希未改），新增 `RELEASE_NOTES_v1.4.29.md`，未触碰 `MODDING.md`/`README`/`ROADMAP`。
- **验证结果**：
  - 独立门禁校验（自动调度官复跑）：`npm run validate:content`（1,304 条）、`npm run validate:creatures`（6 示例 + 173 核心生物 / 359 用途 / 25 变体 / 完整 OGL §15）、`npm test` 83 个测试文件、**3,006 项全部通过**（较 `v1.4.28` 新增 20 项回归），禁止痕迹扫描 0 命中，`git ls-files resource` 为 0；
  - 开发侧完整构建：单路 `VITEST_MAX_WORKERS=2 npm run package`、`npm run build:creatures`、4 份 ZIP `unzip -tq` 与逐成员比对、LevelDB 173/173 逐条回读与摘要重算全绿；Gemini 4 Neon 独立只读复核 9 项放行；未启动临时服或浏览器。
- **审核结论**：**通过（正式验收封板）**（`0 Critical / 0 High / 0 Medium`，仅 2 项非阻断 Low 备忘，满足 `0 Critical / 0 High / 0 Medium` 封板门槛）
  - **独立门禁复跑（审查主管实测，严格单路串行）**：基线 `5ab0a36..bce3511`（24 文件，+257 / -56 行，173 条机械基卡/359 映射/`hashes.json`/`module.json` 零漂移）；`npm run validate:content` 通过（1,304 条）、`npm run validate:creatures` 通过（6 示例 + 173 核心生物 / 359 用途 / 25 变体 / 完整 16 条 OGL §15）、`npx tsc --noEmit` 通过、`VITEST_MAX_WORKERS=2 npm test` 通过（83 文件 / 3,006 项，+20 新增回归）、`npm run build` / `build:exporter` / `build:creatures` 与 `unzip -tq dist/pf1-reborn-creatures-core.zip`（6 成员，ZIP 内 `OGL-1.0a.txt` 与源码逐字节一致）全部通过；`git ls-files resource` 为 `0`。
  - **🚨 强制双盲脱敏与脱版权专项终审结论（`gpt-6.3-astra` 与 `gemini-4-neon`，均 `xhigh` + `long_context`）：通过（双盲完全一致签收）**：
    - `P16.5B-H1`（`integrations/pf1-reborn-creatures-core/OGL-1.0a.txt:33-73`、`section15.txt:1-31`、`tools/validate-creatures.mjs:115-145`）：独立模块 `OGL-1.0a.txt` 完整包含 OGL 1.0a 正文（1–15 条）并明确分节列出 `Designation of Open Game Content` 与 `Designation of Product Identity`（声明不含第三方 PI）；`section15.txt` 完整收敛全部 16 条 §15（OGL 1.0a、SRD 3.5、PRD、CRB、B1–B4、ToH 主署名及实际涉及的 4 种 ToH 生物、PF1 Reborn 与 PF1 Reborn Core Creatures；无 B5/B6 虚列），与 `OGL-1.0a.txt` §15 逐行完全一致并由 `validate-creatures.mjs` 强校验；
    - **正式签收 173 条核心生物机械基卡过审哈希基线**：`cab825c2beb73316f07f7290abd7cd617cc788c4a737b355dc806ec8d25d43d4`（173/173 纯 OGL 脱敏、零 PI、零版权散文、14 枚原创分类 SVG 白名单、零隐私路径；签收范围严格限于该 173 条规范 `contentId` 与机械数据 SHA-256，不自动免审未来新增变体、映射、许可或运行时代码）。
  - **规则与集成闭环核验**：
    - `P16.5B-M1` & `P16.5B-M6`（`src/forms/catalog.ts:117-206`、`src/forms/execute.ts:106`）：移除目录层硬编码外部模块 ID，改为通用 `replacesPacks` + `(name, mode)` 与 P10 整包禁用回退，保留原牛野兽形态 II/自然变身且单项禁令不可绕过；
    - `P16.5B-M2` & `P16.5B-M3`（`src/forms/bestiary.ts:25-36`）：紫菌 4× 触手按主攻判定，海豚/虎鲸等纯游泳生物纳入水生环境确认门禁；
    - `P16.5B-M4` & `P16.5B-M5`（`src/forms/{variants,mechanics,bestiary,execute}.ts`、`actors.ts`）：强化召唤同步提升变体 CON 依赖 DC（Mephit 喷吐 13→15、雄蚁毒 16→18，不误改非 CON DC），修复双手 1.5×、`weaponFinesse` 力量反超与 `agileManeuvers` CMB 精度；召唤实例剔除传送/跨界/再召/许愿禁用能力（合集基卡保留原能力）；
    - `P16.5B-L1` & `P16.5B-L2`（`src/forms/shapes.ts:103-117`、`docs/review-ledger.md`）：超大型风元素飞行 120 尺（I–III 60 尺），清理本机端口字样；防返工边界（未触碰 `MODDING.md`/`README`/`ROADMAP`）与 `1.4.29` 全清单（保留 `1.4.28` 兼容，两独立模块 `1.0.0`）完全一致。
  - **非阻断 Low 备忘（留待后续顺手优化）**：① `src/forms/bestiary.ts:114` 3 只混打人造武器与自然攻击生物（`Babau`/`Satyr`/`Xill`）的次要自然攻击强化增伤多算 `+1`；② `src/forms/catalog.ts:183-190` 第三方三层传递替代链仅提供部分用途时的示例回退语义可按需细化。
  - **阶段签收**：`P16.5B-CoreBestiary` 173 只纯 OGL 脱敏生物独立模块 `pf1-reborn-creatures-core`（`v1.4.28`～`v1.4.29`）正式验收封板，双盲脱敏与脱版权终审通过。

---

### [已审 · 需返工] v1.4.28 · P16.5B-CoreBestiary（核心 173 只纯 OGL 脱敏生物独立模块 `pf1-reborn-creatures-core`）
- **交付版本**：`v1.4.28`（独立生物模块 `pf1-reborn-creatures-core` `1.0.0`，基于 `7b3c8eb`；请用 `git diff 7b3c8eb..HEAD` 核验）
- **交付范围**：
  1. **独立可插拔官方模块 `pf1-reborn-creatures-core`（`priority: 100`）**：含 173 只纯 OGL 机械生物（B1–B4 为 165/3/3/2，0 条 B5/B6），注册键采用 `pf1-reborn-creatures-core--m...`、`type: "npc"`、`en.name` 严格对齐，原生 LevelDB 合集仅存基卡、零重复复制，全部映射至 14 枚原创分类 SVG（支持 `lookupArt()` 覆盖与高优先级包 `replacesPacks` 让位）；
  2. **359 条用途映射与 25 条变体规则**：完整覆盖 CRB *Summon Monster I–IX*（95/95 选项 / 122 映射）、*Summon Nature's Ally I–IX*（90/90 选项 / 117 映射）、变形 69（野兽/元素/植物/巨龙）、动物伙伴 31、魔宠 20；25 条必须变体（13 种独立差量：巨蚁工蚁/雄蚁、10 种 Mephit、Pixie）先于强化/阵营模板正确应用机械调整；
  3. **自动化脱敏门禁、OGL 发行许可与过审哈希基线**：模块内嵌完整 `OGL-1.0a.txt` 与 Bestiary 1–4 `section15.txt`（不虚列 B5/B6）；固化 173 条规范 `contentId` + 递归键排序纯数据 SHA-256 摘要表 `integrations/pf1-reborn-creatures-core/hashes.json`；纳入 `npm run validate:creatures` 全量强校验；
  4. **防返工边界**：未改 `docs/MODDING.md`、`README`/`ROADMAP`，仅交付 `docs/p16.5b-core-bestiary-acceptance.md`、`docs/p16.5b-core-bestiary-deferred-issues.md`、`RELEASE_NOTES_v1.4.28.md`。
- **验证结果**：
  - 独立门禁校验（自动调度官复跑）：`npm run validate:content`（1,304 条）、`npm run validate:creatures`（6 示例 + 173 核心生物 / 359 用途 / 25 变体 / OGL §15）、`npm test` 83 个测试文件、**2,986 项全部通过**（较 `7b3c8eb` 新增 14 项），禁止痕迹扫描 0 命中，`git ls-files resource` 为 0；
  - 开发侧完整构建与实机：单路 `VITEST_MAX_WORKERS=2 npm run package`、独立生物构建、4 份 ZIP `unzip -tq` 与逐成员核验、LevelDB 回读 173/173 逐字段一致与哈希重算 173/173 全绿；Foundry 14.360 无头双端实装验收通过（工蚁 2 只同批、火系 Mephit 免疫/易伤/每小时 SLA、虎形 2×2 换图复原、priority 200 替代包狼 HP 13→41→13 让位回退，临时服与浏览器已清）；Gemini 4 Neon 已完成开发侧初审。
- **专项审查要求**：**强制由高级子模型（`gpt-6.3-astra` 与 `gemini-4-neon`）执行专门的双盲脱敏与脱版权专项终审**，发现任何脱敏或版权瑕疵直接判 High 阻断返工。
- **审核结论**：**需返工**（`0 Critical / 1 High / 6 Medium / 2 Low`，未达到 `0 Critical / 0 High / 0 Medium` 封板门槛）
  - **独立门禁复跑（审查主管实测，严格单路串行）**：基线 `7b3c8eb..e11433b`（37 文件，+2,031 / -54 行）；`npm run validate:content` 通过（1,304 条）、`npm run validate:creatures` 通过（6 示例 + 173 核心生物 / 359 用途 / 25 变体 / OGL §15）、`npx tsc --noEmit` 通过、`VITEST_MAX_WORKERS=2 npm test` 通过（83 文件 / 2,986 项，+14 新增回归）、`npm run build` / `build:exporter` / `build:creatures` 与 `unzip -tq dist/pf1-reborn-creatures-core.zip`（6 成员含 `OGL-1.0a.txt`）全部通过；`git ls-files resource` 为 `0`。
  - **🚨 强制双盲脱敏与脱版权专项终审结论（`gpt-6.3-astra` 与 `gemini-4-neon`，均 `xhigh` + `long_context`）**：
    - **数据与代码脱敏本体：通过**——双模型全量独立审查全部 173 条 `creatures.json`、359 条 `mappings.json`、`module.json`、`hashes.json`、编译后 LevelDB 与全部新增代码/文档，确认：**零 Paizo/WotC PI 专名、零版权背景/风味/生态散文、173/173 仅使用 14 枚原创分类 SVG 白名单路径（支持 `lookupArt()` 覆盖）、零本机绝对路径或隐私泄露**；分册严格为 B1–B4（165/3/3/2，0 条 B5/B6），173 条递归排序 SHA-256 摘要与 LevelDB 回读 100% 一致，25 条变体（13 种独立差量）均先于强化/阵营模板应用；
    - **独立模块发行许可文件：存在 1 项需收口 High（`P16.5B-H1`）**，按版权红线阻断返工（详见下方 High）；本批哈希须待返工通过复审后再作为免审基线。
  - **High（1 项，版权与许可红线阻断）**：
    - **`P16.5B-H1`（`integrations/pf1-reborn-creatures-core/OGL-1.0a.txt:33-67`、`section15.txt:1-23`、`tools/validate-creatures.mjs:115-133`）**：① 独立模块随 ZIP 发行的 `OGL-1.0a.txt` 第 67 行仅声明了 `Designation of Open Game Content`，未明确写出独立模块的 **Designation of Product Identity** 声明（独立 ZIP 不依赖主系统根目录的许可声明）；② `section15.txt` 仅含第 15 节中间 12 条（省略了 OGL 1.0a、SRD 3.5、PF1 Reborn 与 PF1 Reborn Core Creatures 四条），与 `OGL-1.0a.txt` 第 15 节全文不完全对应，且 `validate-creatures.mjs` 靠片段拼接而非完整 §15 精确比对（注：仅收录实际涉及的 B1–B4 与 4 只 ToH 生物 `Basidirond`/`Mite`/`Shadow Demon`/`Vegepygmy` 版权声明符合 OGL §6，无须虚列未收录生物或 B5/B6）。
      - **整改要求**：在 `integrations/pf1-reborn-creatures-core/OGL-1.0a.txt` 中明确分节列出 `Designation of Open Game Content` 与 `Designation of Product Identity`（声明模块名称/标识、原创分类 SVG 与 UI 资产归属且不含第三方 PI），将完整 §15 统一收敛至 `section15.txt` 作为单一事实来源，并令 `validate-creatures.mjs` 对 `OGL-1.0a.txt` 提取出的完整 §15 与 `section15.txt` 做严格一致校验，同步更新校验摘要与单测。
  - **Medium（6 项，阻断封板）**：
    - **`P16.5B-M1`（`src/forms/catalog.ts:154-158`）**：`sources()` 在 `listed()` 与 `check()` 之前硬编码 `if (source?.sourcePack === "pf1-reborn-creatures-core") shadow.add(...)`——既违反系统公开代码零硬编码外部模块 ID 的约定，又导致 GM 在 P10 中将 `pf1-reborn-creatures-core` 整包禁用（`disabledPacks`）时 6 个内置示例无法回退恢复，且第三方传递替代链 `packA → packB` 会使内置示例复活重复。
      - **整改要求**：移除硬编码 `"pf1-reborn-creatures-core"`，改为按通用 `source.priority > 0 && source.replacesPacks.includes(samplePack)` 判定（仅当该包未被 `policy.disabledPacks` 或 `kind: "pack"` 整包禁用时遮蔽同名示例，整包禁用则恢复内置示例），补 P10 整包禁用回退与传递替代链单测。
    - **`P16.5B-M2`（`src/forms/bestiary.ts:18`）**：`baseCreature()` 生成变形用自然攻击列表时写死 `secondary: secondary.has(v.kind)`（漏加第 88 行已有的 `&& g.actions.length > 1`），导致 *Plant Shape I* 变形 `Violet Fungus`（仅有单一类型 `4× tentacle`）按次要攻击错扣 `-5` 命中且力量增伤减半。
      - **整改要求**：改为 `secondary: secondary.has(v.kind) && g.actions.length > 1`，补 Violet Fungus *Plant Shape I* 主攻回归测试。
    - **`P16.5B-M3`（`src/forms/bestiary.ts:25`）**：`baseCreature()` 仅凭 `r.subtypes.includes("aquatic")` 判定水生，导致不含 `aquatic` 亚种的纯游泳海洋哺乳动物 `Dolphin`（SM I / SNA I）与 `Orca`（SM V / SNA V）`aquatic: false` 绕过水生环境确认门禁并可落于陆地（`speed: 0`）。
      - **整改要求**：补充纯游泳生物判定 `|| (!r.speed.land && !r.speed.fly && !r.speed.burrow && !!r.speed.swim)`，补 Dolphin/Orca 陆地拦截单测。
    - **`P16.5B-M4`（`src/forms/variants.ts:59, 78`、`src/forms/mechanics.ts:54-59, 73-78`、`src/forms/bestiary.ts:62-69, 87-106`）**：强化召唤（`+4 STR / +4 CON`）存在 4 处数值精度偏差：① 未同步提高依赖 CON 的变体 DC（Mephit 喷吐 DC 13→15、巨蚁雄蚁毒素 DC 16→18）；② `printedProfiles()` 未处理双手武器 1.5× 力量倍率（火巨人等 14 只双手武器生物强化少算 1 伤）；③ `weaponFinesse` 仅判 `dex > str`，强化后力量反超敏捷的 7 只生物（如 Cheetah/Leopard/Satyr）命中少算 +1/+2；④ `mechanics.ts:73` 未判 `agileManeuvers`（Succubus 强化后 CMB 误 +2）。
      - **整改要求**：变体应用后对 CON 依赖 DC 随强化 `+2` 联动更新；`printedProfiles()` 为双手武器使用 1.5× 倍率，对 `weaponFinesse` 与 `agileManeuvers` 采用 `Math.max(mod(str + 4), mod(dex)) - Math.max(mod(str), mod(dex))`，补对应单测。
    - **`P16.5B-M5`（`src/forms/bestiary.ts:73-83`、`src/forms/mechanics.ts:76-78`）**：召唤实例能力摘要仍照常列出 PF1 召唤法术明文禁止使用的传送（`greater-teleport`）、再次召唤（`summon`）与许愿（`wish`）等能力（如 Glabrezu、Mephit），易误导 GM。
      - **整改要求**：保留合集原始基卡不变，仅在召唤实例摘要中剔除或显式标注禁用提示（如 `[disabled while summoned]`），补 Glabrezu/Mephit 召唤摘要单测。
    - **`P16.5B-M6`（`src/forms/catalog.ts:155-197`、`src/forms/samples.json:30-36`）**：启用核心生物包后按生物名整体遮蔽内置示例，但核心包 `Aurochs` 未提供 `beastShape` 映射，致使原本内置示例支持的 `Aurochs` 野兽形态 II / 自然变身选项在安装核心包后反而消失。
      - **整改要求**：按 `(name, mode)`（生物名与用途模式）判定示例遮蔽（仅遮蔽同用途同名示例，或为核心包 `Aurochs` 补齐对应形态映射；同时确保 GM 禁用条目不被示例绕过），补回归测试。
  - **Low（2 项，顺手收口）**：
    - **`P16.5B-L1`（`src/forms/shapes.ts:95`）**：*Elemental Body IV*（Huge Air Elemental）飞行速度改为 `120 ft`（I–III 为 `60 ft`）。
    - **`P16.5B-L2`（`docs/review-ledger.md`）**：清理验收摘要中的本机原服端口号等无关运行环境字样。

---

### [已验收封板] v1.4.27 · P16.5A-FormsAndSummons 第二轮复审收口补丁
- **交付版本**：`v1.4.27`（基于 `15cefa0`；请用 `git diff 15cefa0..HEAD` 核验）
- **本轮补丁范围（闭环 `v1.4.26` 复审 1 High + 3 Low）**：
  - `P16.5A-R2-H1`（High）：`src/forms/batches.ts`、`src/lab/private-events.ts` 在关联战斗私密缓存未就绪（`!readyForPrivate(combat)`）时保留该批次（跳过过期、收据裁剪与清理），待私密缓存刷新完成后合并触发重扫，防止冷加载期间误删 `released`/`refunded` 撤销收据或误清场回滚已提交的私密 `building` 批次；
  - `P16.5A-R2-L1`（Low）：`src/forms/batches.ts`、`src/core/forms.ts` 为 `restoreDetached()`/`checkPortrait()` 补齐与 `changeForm()` 一致的精确 `undo` 豁免参数；
  - `P16.5A-R2-L2`（Low）：`src/forms/execute.ts` 后续落图返回后补验施法者位置与新建棋子 `x/y/width/height/level/elevation` 六字段，不符则走 `cancelPlacement()` 仅补偿本次新棋子；
  - `P16.5A-R2-L3`（Low）：`tests/governance.test.mjs` 补齐创建快照、整块 `flags` 替换删除与 `issue()` 凭据生命周期/异常释放矩阵单测；版本统一 `1.4.27`（兼容 `1.4.26`，独立样板 `1.0.0`），新增 `RELEASE_NOTES_v1.4.27.md`，未触碰 `P16.5B`/`MODDING.md`/`README`/`ROADMAP`。
- **验证结果**：
  - 独立门禁校验（自动调度官复跑）：`npm run validate:content`（1,304 条）、`npm run validate:creatures`（6 生物 / 14 SVG）、`npm test` 82 个测试文件、**2,972 项全部通过**（较 `v1.4.26` 新增 12 项回归），`git ls-files resource` 为 0；
  - 开发侧完整构建：单路 `VITEST_MAX_WORKERS=2 npm run package`、独立样板与三份 ZIP `unzip -tq` 及清单核验全绿；Gemini 4 Neon 独立只读复核 4 项放行；未启动浏览器或临时测试服。
- **审核结论**：**通过（正式验收封板）**（`0 Critical / 0 High / 0 Medium`，仅 3 项非阻断 Low 备忘，满足 `0 Critical / 0 High / 0 Medium` 封板门槛）
  - **独立门禁复跑（审查主管实测，严格单路串行）**：基线 `15cefa0..777b436`（19 文件，+235 / -36 行，业务源码限定 4 个文件 + `contract.ts`）；`npm run validate:content` 通过（1,304 条）、`npm run validate:creatures` 通过（6 生物 / 14 SVG）、`npx tsc --noEmit` 通过、`VITEST_MAX_WORKERS=2 npm test` 通过（82 文件 / 2,972 项，+12 新增回归）、`npm run build` 与 `npm run build:exporter` 通过；`git ls-files resource` 为 `0`。
  - **双盲审与主审源码核验闭环**：`gpt-6.3-astra` 与 `gemini-4-neon`（均 `xhigh` + `long_context`）并行独立复审并经主审源码复核确认：
    - `P16.5A-R2-H1`（`src/forms/batches.ts:177-208`、`src/lab/private-events.ts:10-13, 82-104`）：`initExpiry()` 在任何收据裁剪、放置取消与过期清场之前先校验 `readyForPrivate(combat)`，未就绪时跳过该批次并经单一稳定 `resume` 回调注册 `{ once: true }` 监听，待私有事件缓存刷新后自动重扫，彻底保护 `released`/`refunded`/`building`/`active` 四态不被误删或误回滚，正常冷加载期间不阻塞战外与其他就绪战斗；
    - `P16.5A-R2-L1`（`src/core/forms.ts:113-127, 216-220`、`src/forms/batches.ts:154`）：统一抽离 `blockedByCombat(a, undo)`，严格核对战斗 ID、事件 ID、`formBatch`、`undoing` 及形态来源后缀，不放宽其他挂起战斗事件，亦不弱化手工改图保护；
    - `P16.5A-R2-L2`（`src/forms/execute.ts:169-173, 187-193`）：新建召唤棋子后置复核施法者 `position(t)` 及棋子 `x/y/width/height/level/elevation` 六字段，不符即走 `cancelPlacement()` 仅补偿本次新棋子；
    - `P16.5A-R2-L3`（`tests/governance.test.mjs:383-435`）：完整覆盖创建快照、整块 `flags` 替换删除与 `issue()` 凭据生命周期/异常释放矩阵；
    - 防返工边界（未塞入 173 只全量生物包，未触碰 `MODDING.md`/`README`/`ROADMAP`）与 `1.4.27` 全清单（保留 `1.4.26` 兼容、独立样板 `1.0.0`）完全一致。
  - **非阻断 Low 备忘（留待后续顺手优化）**：① `batches.ts:121` 与 `forms.ts:115` 可将 `c.turns.some(...)` 置于 `pending(c)` 之前（降低极端损坏私密账本对无关战斗的影响）；② `clearBatch()` 入口可补 `if (combat && !readyForPrivate(combat)) throw new LabError("Unavailable");` 防极窄手动窗口；③ `governance.test.mjs:47` 可改用带 `.get()` 的 Collection 夹具并补正向对照。
  - **阶段签收**：`P16.5A-FormsAndSummons` 统一召唤与变形工作台引擎、14 枚原创分类 SVG 与 `validate:creatures` 自动化 OGL/PI 脱敏门禁（`v1.4.25`～`v1.4.27`）正式验收封板。

---

### [已审 · 需返工] v1.4.26 · P16.5A-FormsAndSummons 第一轮审查收口补丁
- **交付版本**：`v1.4.26`（基于 `9b49ce2`；请用 `git diff 9b49ce2..HEAD` 核验）
- **本轮返工范围（闭环 `v1.4.25` 审查全部 5 High + 8 Medium + 5 Low 及冷重载私聊配对清理）**：
  - `P16.5A-H1`～`H5`：`alignment`/`summonBatchId`/`summon`/`summoner`/`expires`/`formAttack`/`formTemplate` 纳入 Actor/原型/Token/ActorDelta 全四路指定正式 GM 守卫；`listed()`/`visibleSource()` 透传 `user` 杜绝 GM 私有替代包错杀；`formBatch` 纳入 `battle-ledger.ts` 持久化 `undoing` 状态机并分离实体生命周期与私有资源收据（先恢复原形再撤战斗仍准确退位、冷重载幂等可恢复）；多只召唤第 2+ 棋子失回执仅补偿删本次新建棋子并回退批次；常规施法菜单、`resolve()` 与工作台统一形态/自然施法资格检查并放行人形 `alter-self`；
  - `P16.5A-M1`～`M8`：两趟先索引可读 Actor 合集再以真实 `doc` 权限/公开性/`formTemplate` 核查；射程与落放支持 0.2–3 格施法者占格，同时校验移动/视线双墙体与大体型内部相邻格穿墙；元素/巨龙形态按实际目标尺寸取值；`dismiss` 对非 GM 校验清醒状态与战斗当前回合；非人形融合屏蔽普通装备护甲（保留偏斜等恒定奇物）、植物中型 `+2 CON` 为增强加值同类取高且无自主移动置 5 尺移速；原位变形同步 `long`/`tall` 触及（大型原牛 5 尺）且超小型及以下召唤物 CMB 用敏捷；异步掷骰与写入前 `preflight()` 重算资格/状态/位置；
  - `P16.5A-L1`～`L5`：天界/炼狱破邪/破善每日 1 次提示、人形保留装备超 20 方案不静默截断、GM 代施不向玩家显示无权按钮、两趟合集索引、`validate:creatures` 反向核验 `OGL-1.0a.txt` §15 原文署名及拼接拉丁 PI 专名；另修冷重载临时私聊残留配对清理；版本统一 `1.4.26`（兼容 `1.4.25`，独立样板 `1.0.0`），新增 `RELEASE_NOTES_v1.4.26.md`，未触碰 `P16.5B`/`MODDING.md`/`README`/`ROADMAP`。
- **验证结果**：
  - 独立门禁校验（自动调度官复跑）：`npm run validate:content`（1,304 条）、`npm run validate:creatures`（6 生物 / 14 SVG）、`npm test` 82 个测试文件、**2,960 项全部通过**（较 `v1.4.25` 新增 41 项），`git ls-files resource` 为 0；
  - 开发侧完整构建与实机：单路 `VITEST_MAX_WORKERS=2 npm run package`、独立样板与三 ZIP `unzip -tq` 全绿；Foundry 14.360 无头双端实机验收覆盖权限拦截、原牛 5 尺触及、先恢复再撤、中断战斗最终写入冷重载幂等恢复、第二只落图失回执补偿与 0 残留清理（临时服/浏览器/临时目录已清，原服 `30360` 健康）；Gemini 4 Neon 独立复核 18 项未见阻断。
- **审核结论**：**需返工**（`0 Critical / 1 High / 0 Medium / 3 Low`，未达到 `0 Critical / 0 High / 0 Medium` 封板门槛）
  - **独立门禁复跑（审查主管实测，严格单路串行）**：基线 `9b49ce2..a85d316`（42 文件，+820 / -159 行）；`npm run validate:content` 通过（1,304 条）、`npm run validate:creatures` 通过（6 生物 / 14 SVG）、`npx tsc --noEmit` 通过、`VITEST_MAX_WORKERS=2 npm test` 通过（82 文件 / 2,960 项，+41 新增回归）、`npm run build` 与 `npm run build:exporter` 通过；`git ls-files resource` 为 `0`。双子代理（`gpt-6.3-astra` 与 `gemini-4-neon`，均 `xhigh` + `long_context`）并行独立盲审并经主审源码逐行复核仲裁。
  - **已确认彻底闭环**：`P16.5A-H1`（7 个新增 GM 权威旗标全四路守卫与 `authority.ts` 受控 `issue()` 凭据）、`P16.5A-H2`（`user` 全链路透传）、`P16.5A-H4`（`b.placing` 预留与作用域补偿删棋）、`P16.5A-H5`（`canCastInForm()` 统一常规施法与工作台并放行人形 `alter-self`）、`P16.5A-M1`～`P16.5A-M8`、`P16.5A-L1`～`P16.5A-L5`、冷重载私聊配对清理、防返工边界（未塞入 173 只全量生物包、未触碰 `MODDING.md`/`README`/`ROADMAP`）与 `1.4.26` 全清单一致（保留 `1.4.25` 兼容，独立样板 `1.0.0`）。
  - **High（1 项，阻断封板）**：
    - **`P16.5A-R2-H1`（`src/forms/batches.ts:104-109, 175-196`、`src/lab/private-events.ts:18-33, 81-87`，关联 `P16.5A-H3`）**：冷重载 `ready` 期间，若 `initExpiry()` 的 `run()` 先于 `initPrivateEvents()` 的异步 `combatPrivate()` 缓存加载完成执行，隐形施放的私密 `formBatch` 事件在 `openEvents(combat)` 中会返回不含 `formBatch` 字段的公开投影（此时 `readyForPrivate(combat)` 为 `false`）。后果：① `currentEvent(b)` 误返 `undefined`，导致第 179 行永久删除 `released`/`refunded` 撤销收据，后续 `reverseBatch()` 永远报 `Conflict` 无法完成撤销；② `b.phase === "building"` 时第 188 行检测不到已提交的私密 `formBatch` 事件，导致第 195 行将已成功提交的私密召唤/变形批次误清场回滚。
      - **整改要求**：在 `batches.ts` 的 `initExpiry()` 中，凡 `b.combat` 关联战斗存在且 `!readyForPrivate(combat)` 时，跳过该批次的过期/收据裁剪与清理并等待私有事件缓存就绪后再调度（可在 `readyForPrivate` 未就绪时延迟重试或由私有事件就绪触发重扫），补齐隐形私密 `formBatch` 冷加载延迟恢复回归测试。
  - **Low（3 项，顺手一并收口）**：
    - **`P16.5A-R2-L1`（`src/forms/batches.ts:148-151`、`src/core/forms.ts:93-98, 136-152`）**：为 `restoreDetached()`/`checkPortrait()` 补齐与 `changeForm()` 一致的 `undo` 豁免参数，避免撤回 `undoing` 期间若施法者棋子已离场但战斗员仍在回合表时被 `pending(c)` 拦阻。
    - **`P16.5A-R2-L2`（`src/forms/execute.ts:165-171`）**：后续召唤落图 `createEmbeddedDocuments` 返回后补查 `position(t) === r.position` 及新建棋子 `x/y/width/height/level/elevation` 一致性，异常时走既有 `cancelPlacement()` 补偿。
    - **`P16.5A-R2-L3`（`tests/governance.test.mjs:354-380`）**：补充 `authorityPath`/`guardFormFlags` 在创建快照、整块 `flags` 替换删除及 `issue()` 凭据生命周期与异常释放的完整测试覆盖。

---

### [已审 · 需返工] v1.4.25 · P16.5A-FormsAndSummons（召唤与变形工作台 + 原创分类 SVG + validate:creatures）
- **交付版本**：`v1.4.25`（基于 `d49cb87`；请用 `git diff d49cb87..HEAD` 核验）
- **交付范围**：
  1. **统一召唤与变形工作台**：官方可关闭域，支持手动收藏 + 历史频次自动推荐（仅存轻量本地 ID/计数）及毫秒级虚拟搜索；动态读取已启用生物合集、P10 扩展包与 OGL 形态模板，遵循 `replacesPacks` 优先级互斥、P10 书目/Ban List、CL/自然变身解锁、牧师对立阵营禁召、水生提醒与自然施法提示；
  2. **高环召唤低环与射程逐点落放**：按 `1 / 1d3 / 1d4+1`（含高等召唤 `+1`、强化召唤 `+4 STR/+4 CON`、天界/炼狱模板）计算，本地高亮射程逐点落放非关联临时棋子（取消不扣位、落怪时在 GM 单写锁内权威扣位掷骰，同批共享 `summonBatchId` 与倒计时），支持整批遣返、时间/轮数到期与战斗撤销清场退位（零残留）；
  3. **原位变形与模型占格替换**：悬停气泡预览目标体型/属性/天生护甲/移速/感官/天生武器，复用 `P16A` `activePolymorph` 与占格/立绘原子还原原语，自动查询 `P16B` `lookupArt` 并优雅回退至分类 SVG，非人形自动数值融合护甲武器（人形保留），支持主动恢复、到期复原与战斗撤销；
  4. **14 枚原创分类 SVG + `npm run validate:creatures` 自动化 OGL/PI 脱敏门禁**：覆盖 14 大类原创 SVG 棋子图标（零外链/零可执行脚本）；通用脱敏门禁已接入 `build`/`package` 校验白名单机械字段、SVG 白名单路径、文本长度、Paizo/WotC PI 词表、`contentId` 唯一性与 OGL §15 声明完整性（附 6 个纯 OGL 示范生物模板用于全链路实测）；
  5. **防返工边界**：未塞入 173 只完整核心生物包（留待 `P16.5B`），未编写 `docs/MODDING.md`、未大改 `README`/`ROADMAP`，仅交付 `docs/p16.5a-forms-summons-acceptance.md`、`docs/p16.5a-forms-summons-deferred-issues.md`、`RELEASE_NOTES_v1.4.25.md`。
- **验证结果**：
  - 独立门禁校验（自动调度官复跑）：`npm run validate:content`（1,304 条）、`npm run validate:creatures`（6 生物 / 14 SVG）、`npm test` 82 个测试文件、**2,919 项全部通过**（较 `d49cb87` 新增 62 项），`git ls-files resource` 为 0；
  - 开发侧完整构建与实机：单路 `VITEST_MAX_WORKERS=2 npm run package`、独立样板与三 ZIP `unzip -tq` 全绿；Foundry 14.360 无头双端三主题全场景实机验收通过（临时服/目录与浏览器已清理，原服 `30360` 健康）；Gemini 4 Neon 复核提出的 3 项已修正并复验放行。
- **审核结论**：**需返工**（`0 Critical / 5 High / 8 Medium / 5 Low`，未达到 `0 Critical / 0 High / 0 Medium` 封板门槛）
  - **独立门禁复跑（审查主管实测，严格单路串行）**：基线 `d49cb87..dd69df8`（71 文件，+3,084 / -46 行）；`npm run validate:content` 通过（1,304 条）、`npm run validate:creatures` 通过（6 生物 / 14 SVG）、`npx tsc --noEmit` 通过、`VITEST_MAX_WORKERS=2 npm test` 通过（82 文件 / 2,919 项，+62 新增回归）、`npm run build` 与 `npm run build:exporter` 通过；`git ls-files resource` 为 `0`。双子代理（`gpt-6.3-astra` 与 `gemini-4-neon`，均 `xhigh` + `long_context`）并行独立盲审并经主审源码逐行核验仲裁。
  - **已确认通过的核心维度**：本地收藏/频次隔离与零实体复制/零 XSS；非关联召唤棋子战斗写入放行严格限定于 GM 私账登记的 `issuedSummon(t)`；`1 / 1d3 / 1d4+1`、高等召唤（`roll > 1` 方加 1）、强化召唤与天界/炼狱基础防御数值；首点前取消不扣位；人工改绑保护；14 枚被动几何 SVG 安全零脚本零外链、`validate:creatures` 重复键/深度/体积/PI 主体校验与 6 个 OGL 示范模板基础数值；`public/forms.css` 零外链作用域隔离；未塞入 173 只全量生物包、未触碰 `MODDING.md`/`README`/`ROADMAP`，`1.4.25` 全清单（保留 `1.4.24` 兼容、独立样板 `1.0.0`）一致且 `resource/` 零跟踪。
  - **High（5 项，阻断封板）**：
    - **`P16.5A-H1`（`src/character/actor.ts:112-120`、`src/governance/guards.ts:195-200, 236-266`）**：P16.5A 新增 GM 权威旗标（`alignment`、`summonBatchId`、`summon`、`summoner`、`expires`、`formAttack`、`formTemplate`）全数漏入 `protectedPath()` 与 `governance/guards.ts`：① 拥有自身角色 `OWNER` 的玩家或助理 GM 可直接 `actor.setFlag("pf1-reborn", "alignment", ...)` 绕过牧师对立阵营与天界/炼狱模板禁令；② 召唤玩家对临时模板与召唤棋子拥有 `OWNER`，篡改 `summonBatchId` 后导致到期、`dismiss` 与战斗撤销 `removals(b)` 永久 `Conflict` 卡死；③ 玩家可直接写 `formAttack` 绕过 `switchLoadout()` 权限限制。
      - **整改要求**：将上述 7 个旗标纳入 `protectedPath()` 与 `guards.ts` 正式 GM（`requireDirector()` + `game.user.id === userId`）守卫（对 `execute.ts` 内部建模板/棋子使用受控作用域凭据放行），补权限拦截回归测试。
    - **`P16.5A-H2`（`src/forms/catalog.ts:46, 118`、`src/governance/registry.ts:108-113, 133-140`，双子代理交叉命中）**：`sources(user)` 与 `abilities(a, user)` 调用 `listed()` / `visibleSource()` 时未透传 `user`，GM 端复核玩家申请时按 `game.user`（GM 视角）判定高优先级 GM 私有 `replacesPacks` 覆写，提前丢弃玩家可读的低优先级原包生物或专长，导致错杀合法玩家请求并侧漏 GM 私有替代包存在。
      - **整改要求**：为 `listed()` 与 `visibleSource()` 补可选 `user = game.user` 参数并透传至 `currentEntry()`，`catalog.ts:46, 118` 显式传入 `user`，补 GM 私有替代包 vs 玩家可读原包回归测试。
    - **`P16.5A-H3`（`src/forms/batches.ts:98-136`、`src/lab/battle-ledger.ts:296-319`）**：战斗内 `formBatch` 撤销存在两处事务断口：① `battle-ledger.ts:297` 未将 `e.formBatch` 纳入持久化 `undoing` 阶段，直接先清场返位删凭据，若最终战斗日志提交失败会导致实体与资源已恢复而战斗事件与行动预算卡死；② 战斗中变形后若先点主动「恢复原形」（删批次凭据，保留消耗），再点战斗撤销时 `reverseBatch()` 找不到批次静默返回，战斗事件被标 `undone` 恢复行动预算却漏退法术位/自然变身次数。
      - **整改要求**：将 `e.formBatch` 纳入 `battle-ledger.ts` 的持久化 `undoing` 状态机（幂等补偿 + 冷重载可恢复），并分离形态实体生命周期与资源撤销收据（确保先恢复原形后再撤战斗仍正确退位，或在缺少凭据时拒绝静默标 `undone`），补回归测试。
    - **`P16.5A-H4`（`src/forms/execute.ts:136-158, 173-179`，双子代理交叉命中）**：多只召唤后续逐点落放（`previous` 分支）缺少持久化待确认与补偿：第 2+ 枚棋子 `createEmbeddedDocuments` 实际落盘后若校验或 `validate()` 抛错，`catch` 仅在 `!token` 时退栈，导致地图残留多余未信任棋子且批次索引已推进。
      - **整改要求**：在 `previous` 分支 `catch` 中对已创建且仍满足 `ownedToken(b, token)` 的本次新建棋子执行补偿删除并回退 `b.tokens` 保存，补第 2 只落放失败补偿回归测试。
    - **`P16.5A-H5`（`src/forms/catalog.ts:61-66`、`src/spells/cast.ts:75-96, 545-596`）**：常规施法链（`cast.ts` `options()`/`resolve()`）未统一执行变形/自然施法资格检查——无「自然施法」专长的德鲁伊进入野性变身后，工作台禁召但常规施法菜单仍可施放全部其他法术；同时工作台误将保留装备与施法能力的人形 `alter-self` 一并按不可施法拦截。
      - **整改要求**：抽取统一形态施法资格函数（区分野性变身无自然施法、其他非人形变形与人形 `alter-self`），在工作台、常规施法菜单与 `resolve()` 统一拦截，补回归测试。
  - **Medium（8 项，阻断封板）**：
    - **`P16.5A-M1`（`src/forms/catalog.ts:111-131`，双子代理交叉命中）**：`sources(user)` 仅在 `row.prototypeToken?.hidden === undefined` 时回查真实文档——索引含显式 `hidden: false` 但文档级 `ownership: { default: 0 }` 时跳过 `doc.testUserPermission(user, "OBSERVER")` 泄露无权生物；索引缺失 `secret`/`venue`/`creature`/`formTemplate` 时提前跳过；回查后未以真实 `doc` 的 `formTemplate` 与 `system.creature` 为准。
      - **整改要求**：对候选条目统一回查真实 `doc`（区分明确不符与索引缺字段），校验 `doc.visible && doc.testUserPermission(user, "OBSERVER")` 并以真实 `doc` 字段解析，补回归测试。
    - **`P16.5A-M2`（`src/forms/execute.ts:34-46`、`src/lab/space.ts:53-77`）**：`legal()` 仅查移动墙体 `canCross()`（忽略仅挡视线墙体 `move: 0, sight: 20` 允许穿幻墙/帷幕落放），且 `w > 1` 占格未校验占格内部相邻子格间的实体墙穿插（可将大型/超大型生物嵌在实墙两侧）。
      - **整改要求**：`legal()` 同时检查移动与视线双墙体，并对 `w > 1` 校验占格内部所有相邻子格之间无移动墙体阻隔，补纯视线墙与实墙横切 `2×2` 回归测试。
    - **`P16.5A-M3`（`src/forms/shapes.ts:43-65, 105-121`、`src/forms/execute.ts:80, 160`）**：`Elemental Body II–IV` 与 `Form of the Dragon II–III` 按施法环级授予超大型高额属性/天生护甲/攻击骰，却沿用模板原较小 `c.size`（如 `small-earth-elemental` 得超大型 `+8 STR/+4 CON/+6 NA` 却保持 `small` 的 `+1 AC/命中` 与 `1×1` 占格）。
      - **整改要求**：按目标体型对应阶梯取加值（`elemental[kind][minimum - 1]`、`dragon[minimum - 1]`），或同步更新 `FormData.size` 与占格确保体型与加值严格一致，补回归测试。
    - **`P16.5A-M4`（`src/forms/execute.ts:36`、`src/lab/space.ts:25-27`、`src/forms/placement.ts:59`，双子代理交叉命中）**：带「自然施法」的德鲁伊处于已支持的 `Huge (3×3)`、`Tiny (0.5)` 或 `Diminutive (0.2)` 变身时，`aligned()` 仅放行 `{1, 2}`、`pickCell()` 要求整数宽度，导致合法自然施法召唤全部被 `Terrain` 拒绝。
      - **整改要求**：在 `legal()` 与 `pickCell()` 中对 `formSizes` 覆盖的合法施法者占格（`0.2 / 0.5 / 1 / 2 / 3`）按 5 尺晶格规范化支持（或统一明确几何支持边界并在选择期拦截），补 `Tiny`/`Huge` 自然施法回归测试。
    - **`P16.5A-M5`（`src/forms/execute.ts:78-88`）**：`dismiss` 分支未对 `!user.isGM` 校验 `healthState(a)` 与战斗中 `current(t)` 回合归属，导致濒死/昏迷/死亡或敌方回合内的玩家可即时解除变形改 AC/占格或遣返阻路召唤物并退位。
      - **整改要求**：对玩家 `dismiss` 请求补充 `healthState(a)` 拦截及战斗期 `current(t)` 己方回合校验（保留 GM 随时清理权限），补单测。
    - **`P16.5A-M6`（`src/character/rules.ts:153-161, 201-208`、`src/forms/shapes.ts:25-30, 89-103`）**：非人形融合未屏蔽普通 `gear`（如护甲护腕）提供的 `worn.armor` 加值；`Plant Shape` 中型 `+2 CON` 为增强加值未与增强腰带同类取高，且无自主移动植物未按规则给予 5 尺移速。
      - **整改要求**：融合时将 `worn.armor` 归零；`Plant Shape` CON 加值标注增强类型走同类取高并支持无移动植物 5 尺移速，补单测。
    - **`P16.5A-M7`（`src/character/stature.ts:38-54`、`src/forms/mechanics.ts:51-54`，双子代理交叉命中）**：原位变形未同步四足 `long` / 直立 `tall` 身形，人类德鲁伊变大型原牛（5 尺触及）错误继承 `tall` 获得 10 尺触及；且 `summonStats()` 对 `tiny`/`diminutive` 召唤物 CMB 按力量而非敏捷计算。
      - **整改要求**：将身形（`long`/`tall`）纳入变形形态与 `stature` 派生统一触及，并修正 `tiny`/`diminutive` 召唤物 CMB 用敏捷调整值，补单测。
    - **`P16.5A-M8`（`src/forms/execute.ts:86-128, 141-165`）**：异步掷骰与写入前 `preflight()` 未重算 `abilities()`/`evaluate()` 与 `healthState(a)`，异步期间角色资格或生存状态变化仍按旧结果落盘。
      - **整改要求**：在 `preflight()` 与落盘前重验 `healthState(a)`、`abilities()` 与 `evaluate()`，补单测。
  - **Low（5 项，顺手收口）**：
    - **`P16.5A-L1`（`mechanics.ts:47-59`、`catalog.ts:94-100`）**：天界/炼狱模板补充破邪/破善每日 1 次摘要提示；
    - **`P16.5A-L2`（`mechanics.ts:36-40`）**：人形保留装备时避免天生攻击方案被 `.slice(0, 20)` 静默截断；
    - **`P16.5A-L3`（`forms/index.ts:135-150`、`execute.ts:81`）**：GM 代玩家释放批次时统一 UI 按钮与操作权限表现；
    - **`P16.5A-L4`（`forms/catalog.ts:109-125`）**：`sources(user)` 分两趟先完成所有可读 Actor 合集 `getIndex()` 再执行 `replacesPacks` 过滤；
    - **`P16.5A-L5`（`tools/validate-creatures.mjs:13-23, 51-53, 71-75`）**：增加 `OGL-1.0a.txt` §15 反向完整性断言并对拉丁 PI 专名允许无空格词缀匹配（短缩写保留词边界）。

---

### [已验收封板] v1.4.24 · P16B-CoreSDK 特批 2 文件定向收口补丁
- **交付版本**：`v1.4.24`（基于 `9c7a5c6`；请用 `git diff 9c7a5c6..HEAD` 核验）
- **本轮补丁范围（严格限定仅改 2 个业务文件闭环 `P16B-R3-M1` 与 `P16B-R3-M2`）**：
  - `P16B-R3-M1`（`src/content/actor-locale.ts`）：`cleanLocales()` 单文档 `getLocaleActor()` 独立 `try/catch` 警告跳过不中断同批其余转密译文清理；`initActorLocales()` 为 `forgetSealed()` 管理唯一 `timer` 与连续 `LabError("Conflict")` 计数器，执行 `Math.min(5000, 50 * 2 ** (conflicts - 1))` 指数退避并在第 8 次连续冲突警告停轮询，新事件到达重新触发全量清理；
  - `P16B-R3-M2`（`src/character/drop.ts`）：`template(item, p, users)` 接收 `readers(a)`，在 `if (ext)` 复制前对全部扩展类型统一核验显式 `item.system.sourcePack === ext.sourcePack` 以及全部观察者满足 `currentEntry(ext, check, u)`，法术入书前同步多观察者校验，并保留唯一可读来源仅被 P10 禁用时的 GM 特批路径；版本统一 `1.4.24`（兼容 `1.4.23`，独立样板 `1.0.0`），新增 `RELEASE_NOTES_v1.4.24.md`，未触碰其他业务文件或 `MODDING.md`/`README`/`ROADMAP`。
- **验证结果**：
  - 独立门禁校验（自动调度官复跑）：`npm run validate:content` 通过（1,304 条），`npm test` 78 个测试文件、**2,857 项全部通过**（较 `v1.4.23` 新增 8 项回归），`git ls-files resource` 为 0；
  - 开发侧完整构建：单路 `VITEST_MAX_WORKERS=2 npm run package`（`tsc --noEmit`、三套构建、独立样板与三份 ZIP `unzip -tq` 及逐字节成员比对）全绿；Gemini 4 Neon 独立只读复核放行；未启动浏览器或临时测试服。
- **审核结论**：**通过（正式验收封板）**（`0 Critical / 0 High / 0 Medium`，仅 2 项非阻断 Low 备忘，满足 `0 Critical / 0 High / 0 Medium` 封板门槛）
  - **独立门禁复跑（审查主管实测，严格单路串行）**：基线 `9c7a5c6..f1ddb42`（16 文件，+202 / -38 行，业务源码严格限定 `actor-locale.ts`、`drop.ts` 与 `contract.ts` 版本兼容白名单）；`npm run validate:content` 通过（1,304 条）、`npx tsc --noEmit` 通过、`VITEST_MAX_WORKERS=2 npm test` 通过（78 文件 / 2,857 项，+8 新增回归）、`npm run build` 与 `npm run build:exporter` 通过；`git ls-files resource` 为 `0`。
  - **双盲审与主审源码核验闭环**：`gpt-6.3-astra` 与 `gemini-4-neon`（均 `xhigh` + `long_context`）并行独立复审并经主审源码复核确认：
    - `P16B-R3-M1`（`src/content/actor-locale.ts:226-308`）：`cleanLocales()` 对单文档 `getLocaleActor()` 独立 `try/catch` 隔离并记入 `failed`（不中断同批其余转密译文清理，亦不误删未读文档译文）；`forgetSealed()` 维护唯一 `timer` 与连续 `LabError("Conflict")` 指数退避（`50ms → 3200ms`，封顶 `5000ms`），第 8 次连续冲突记录警告并停轮询，新事件到达时清零计数并升级为全量重扫；
    - `P16B-R3-M2`（`src/character/drop.ts:132-164, 232-233, 281, 320`）：`template(item, p, users)` 接收 `readers(a)`，在 `if (ext)` 复制写入前对全部 7 类扩展条目统一校验显式 `sourcePack === ext.sourcePack` 与全体观察者 `currentEntry(ext, check, u)`，阻断已让位/显式旧来源/不可见/已删/GM 私有合集扩展条目经世界目录拖放落盘或泄露 `ext.en.description`，同时保留唯一可读来源仅被 P10 禁用时的指定 GM 特批路径；
    - 防返工边界（未触碰 `MODDING.md`/`README`/`ROADMAP`）与 `1.4.24` 全清单（保留 `1.4.23` 兼容、独立样板 `1.0.0`）完全一致。
  - **非阻断 Low 备忘（留待后续顺手优化）**：① `P16B-R4-L1`（`src/character/drop.ts:154`）对畸形非字符串 `sourcePack` 可收紧为与 `listed()` 一致的显式类型拒收（Foundry v14 `StringField` 已约束字符串且 `sourceOf(ext)` 会覆写为合法来源）；② `P16B-R4-L2`（`src/content/actor-locale.ts:292`）持续持锁第 8 次冲突扫描窗口内到达的新事件将在下一次相关事件到达时全量补扫，后续可按需区分事件脏标记与冲突重试计数。
  - **阶段签收**：`P16B-CoreSDK` 全部扩展契约、公开 SDK 接口、外部 Actor Babele 翻译及全部审查项（`v1.4.21`～`v1.4.24`）正式验收封板；至此 **`P16A` + `P16B` v1 底层地基全线封板**。

---

### [已审 · 需返工] v1.4.23 · P16B-CoreSDK 第二轮复审收口补丁
- **交付版本**：`v1.4.23`（基于 `28f0534`；请用 `git diff 28f0534..HEAD` 核验）
- **本轮补丁范围（闭环 `v1.4.22` 复审全部 7 项）**：
  - `P16B-R2-H1`（High）：`src/economy/shop/catalog.ts`、`src/governance/registry.ts` 校验 `byId.has(e.contentId)` 与唯一注册条目在已加载索引中的可读性，删除异 ID 替代法术文档时剔除失效商品并回退原包，不再抛 `RangeError: spell` 炸毁虚拟货架；
  - `P16B-R2-M1`（Medium）：`src/governance/registry.ts` `currentEntry()` 对核心 ID 法术豁免 `shadows` 按名遮蔽，彻底阻断链式跳板同名异 ID 替换核心法术；
  - `P16B-R2-M2`（Medium）：`src/content/actor-locale.ts` 为 `forgetSealed()` 增加串行队列与脏标记重扫机制，批量转密或遇写锁 `Conflict` 时合并请求并在锁释放后自动补扫零漏清；
  - `P16B-R2-M3`（Medium）：`src/economy/shop/catalog.ts`、`src/governance/registry.ts` 法术商品首次询价解析商品键提取法术 ID 并预载纯法术替代包索引，同 ID 与同名异 ID 缺文档均准确回退；
  - `P16B-R2-M4` & `P16B-R2-L1`（Medium/Low）：`src/character/drop.ts`、`src/governance/registry.ts` 从世界目录拖放已让位、唯一来源不可见或文档已删的扩展法术统一拒接入书；
  - `P16B-R2-L2`（Low）：`src/content/translator.ts` `needsRecheck` 纳入 `current` 已有 `actor:` 译文键；版本统一 `1.4.23`（兼容 `1.4.22`，独立样板 `1.0.0`），新增 `RELEASE_NOTES_v1.4.23.md`，继续严格未改 `MODDING.md`/`README`/`ROADMAP`。
- **验证结果**：
  - 独立门禁校验（自动调度官复跑）：`npm run validate:content` 通过（1,304 条），`npm test` 78 个测试文件、**2,849 项全部通过**（较 `v1.4.22` 新增 10 项），`git ls-files resource` 为 0；
  - 开发侧完整构建：单路 `VITEST_MAX_WORKERS=2 npm run package`（`tsc --noEmit`、三套构建、独立样板与三份 ZIP `unzip -tq` 及逐字节成员比对）全绿；Gemini 4 Neon 独立只读复核 7 项明确放行；未启动临时服或浏览器，原服 30360 健康。
- **审核结论**：**需返工**（`0 Critical / 0 High / 2 Medium / 0 Low`，未达到 `0 Critical / 0 High / 0 Medium` 封板门槛）
  - **独立门禁复跑（审查主管实测，严格单路串行）**：基线 `28f0534..db9daa3`（21 文件，+201 / -29 行，业务源码限定 5 个文件）；`npm run validate:content` 通过（1,304 条）、`npx tsc --noEmit` 通过、`VITEST_MAX_WORKERS=2 npm test` 通过（78 文件 / 2,849 项，+10 新增回归）、`npm run build` 与 `npm run build:exporter` 通过；`git ls-files resource` 为 `0`。双子代理（`gpt-6.3-astra` 与 `gemini-4-neon`，均 `xhigh` + `long_context`）并行独立盲审并经主审源码逐行复核仲裁。
  - **已确认彻底闭环**：`P16B-R2-H1`（`currentEntry()` 校验唯一条目可读性与 `shop/catalog.ts` `byId.has()` 消除 `RangeError: spell`）、`P16B-R2-M1`（核心 ID 法术豁免链式 `shadows` 按名遮蔽）、`P16B-R2-M3`（法术单品首次询价解析商品键并预载纯法术替代包索引）、`P16B-R2-L2`（纯 Item 译文导入同步复核既有 `actor:` 译文）、防返工边界（未触碰 `MODDING.md`/`README`/`ROADMAP`）与 `1.4.23` 全清单一致（保留 `1.4.22` 兼容，独立样板 `1.0.0`）。
  - **Medium（2 项，仅涉 2 个文件，阻断封板）**：
    - **`P16B-R3-M1`（`src/content/actor-locale.ts:226-282`，双子代理交叉命中）**：`forgetSealed()` 补扫机制存在两处残留边界：① 遇持续 `turnWrite` `Conflict`（如耗时数分钟的全量迁移 `migrate()` 持锁）时，`.finally()` 固定以 `setTimeout(..., 50)` 无退避、无最大连续重试上限无限递归调用，且每次尝试入锁前重复全量 `await getLocaleActor()` 拉取所有合集文档（也未记录清理 timer 句柄）；② `cleanLocales()` 逐条 `await getLocaleActor(pack, target.id)` 无单文档 `try/catch` 隔离，任一文档读取失败会导致整个补扫中止，其余已确认转密的敏感译文漏清。
      - **整改要求**：对 `cleanLocales()` 内的单文档 `getLocaleActor()` 加 `try/catch` 隔离（跳过异常文档，先落盘清理其余已确认密封条目）；为连续 `Conflict` 增加指数退避（如 `50ms × 2^n` 封顶 `5000ms`）与最大连续冲突次数上限（超限打 `console.warn` 停止轮询，新事件到达或成功清理时清零计数并保存/清理 timer 句柄），补单文档异常隔离与持续冲突有界重试回归测试。
    - **`P16B-R3-M2`（`src/character/drop.ts:132-157, 225-226`，双子代理交叉命中）**：世界目录（`!p.pack`）拖放扩展条目存在 3 处漏检：① 仅对 `type === "spell"` 调用 `verifySpell()`，**非法术扩展条目**（`feat`/`gear`/`race`/`class`/`trait`/`skill`）在 `!p.pack` 路径下完全未调用 `currentEntry()`，导致已让位、唯一来源不可见或已加载索引缺文档的扩展专长/装备仍可落盘并写入 `ext.en.description` 到 `system.summary`；② 世界物品显式携带被同 ID 高优先级包替代的旧 `sourcePack`（如 `{ contentId: "orig--bolt", sourcePack: "orig" }`）时，`extension(id)` 静默返回胜出包而不校验 `item.system.sourcePack === ext.sourcePack`，错误改标新来源落盘；③ `!p.pack` 路径未对全部目标角色观察者 `readers(a)` 校验 `currentEntry(ext, check, u)`，GM 拖放带 GM 私有合集 `contentId` 的世界物品占位符到玩家卡时会向玩家泄露 `ext.en.description`。
      - **整改要求**：向 `template()` 传入 `readers(a)`，在 `if (ext)` 分支首部（`Object.assign` 之前）对全部类型统一校验：① 若 `item.system.sourcePack` 非空且不等于 `ext.sourcePack` 则拒收（与 `listed()` 对齐）；② 对 `users` 全体校验 `currentEntry(ext, check, u)`（不影响可读唯一条目被 P10 禁用后的 GM 特批路径）；补齐非法术扩展条目、显式同 ID 旧 `sourcePack` 与私有合集对玩家卡的世界拖放回归测试。

---

### [已审 · 需返工] v1.4.22 · P16B-CoreSDK 第一轮审查收口补丁
- **交付版本**：`v1.4.22`（完整差量基于 `56fe188`；注：含中断恢复自动保存快照 `c633f65`，请务必用 `git diff 56fe188..HEAD` 核验完整改动）
- **本轮返工范围（闭环 `v1.4.21` 审查全部 2 High + 5 Medium + 4 Low 及复核补充 4 处边界）**：
  - `P16B-H1`：禁止声明替换核心包时以同英文名、不同 ID 冒充遮蔽核心法术；分离历史法术 ID 解析（已知/预备/专用槽保留原 ID，HUD/施法可解析）与新增候选列表，配置/自发/造物/货架与单品首次询价统一按当前可用来源过滤已让位旧包法术；
  - `P16B-H2`：`sourceOf()` 区分显式历史 `sourcePack`（严格守原包，缺失报 `missingSource`）与省略 `sourcePack`（按当前权限与政策选取活跃合法胜出者），原包禁用或卸载后仍可合法写入同 ID 覆盖包；
  - `P16B-M1`～`M5`：补齐 `previewLocales`、`ready` 无参 `forgetSealed()` 与已开合集窗秘密/失权/密封译文实时及冷启动清理；同 ID 核心法术覆写保留原 `tier`、规则与完整 `bindings`（含 `rank`）；已加载索引缺文档时 `readable()` 返回 `false` 自动回退原包（含单品首次询价）；`grants` 达级重授 `fastMovement`/`scribeScroll` 贯通速度、制造资格与前置检查；战士替换 `bonusFeat` 与 `planLevel()` 共享判定，向导动态增减奖励框且冲突保留已选专长；
  - `P16B-L1`～`L4`：职业子选项分页栏展示筛选后候选总条数；`initPanels()` 监听 `core.moduleConfiguration` 停用即清；`readableActorPack` 校验 `TRUSTED` 并监听用户变更；拒绝 `grants` 自我授予并对重复特性去重；版本统一 `1.4.22`（兼容 `1.4.21`，独立样板 `1.0.0`），新增 `RELEASE_NOTES_v1.4.22.md`，继续严格未改 `MODDING.md`/`README`/`ROADMAP`。
- **验证结果**：
  - 独立门禁校验（自动调度官复跑）：`npm run validate:content` 通过（1,304 条），`npm test` 78 个测试文件、**2,839 项全部通过**（较 `v1.4.21` 新增 19 项），`git ls-files resource` 为 0；
  - 开发侧完整构建与实机：单路 `VITEST_MAX_WORKERS=2 npm run package`（`tsc --noEmit`、三套构建、独立样板与三 ZIP `unzip -tq` 及逐字节比对）全绿；Foundry 14.360 无头双端实机验收主流程全通过（另如实记录未开合集对照触发 2 次既有 Foundry `#handleUpdateDocuments` `_source` 异常，未屏蔽）；临时服 32622 与浏览器已清理，原服 30360 健康；Gemini 4 Neon 复核补充 4 边界并复查放行。
- **审核结论**：**需返工**（`0 Critical / 1 High / 4 Medium / 2 Low`，未达到 `0 Critical / 0 High / 0 Medium` 封板门槛）
  - **独立门禁复跑（审查主管实测，严格单路串行）**：完整基线 `56fe188..04627d3`（31 文件，+471 / -110 行）；`npm run validate:content` 通过（1,304 条）、`npx tsc --noEmit` 通过、`VITEST_MAX_WORKERS=2 npm test` 通过（78 文件 / 2,839 项，+19 新增回归）、`npm run build` 与 `npm run build:exporter` 通过；`git ls-files resource` 为 `0`。双子代理（`gpt-6.3-astra` 与 `gemini-4-neon`，均 `xhigh` + `long_context`）并行独立盲审并经主审源码逐行核验仲裁。
  - **已确认彻底闭环**：`P16B-H2`（`sourceOf()` 显式历史 `sourcePack` 严守原包、省略时选活跃合法胜出者且无死循环）、`P16B-M2`（同 ID 核心法术覆写保留原 `tier`/规则/完整 `rank`）、`P16B-M4`（`grants` 达级重授贯通速度/制造/前置）、`P16B-M5`（战士替换 `bonusFeat` 动态增减专长框并冲突保留）、`P16B-L1`～`L4`、防返工边界（未触碰 `MODDING.md`/`README`/`ROADMAP`）与 `1.4.22` 全清单一致（保留 `1.4.21` 兼容，独立样板 `1.0.0`）。
  - **High（1 项，阻断封板）**：
    - **`P16B-R2-H1`（`src/economy/shop/catalog.ts:30-39, 128-139`、`src/governance/registry.ts:70-76, 92-104`、`src/economy/pricing.ts:88-90`）**：当异 ID 替代法术文档在已加载索引中被删除时，`currentEntry(e, check)` 因 `group.length === 1 && !catalogById.has(e.contentId)` 未检查 `readable(e, user)` 而仍返回 `true`；随后虚拟商店 `keys()` 对该缺失法术调用 `selectedDevice()` → `devicesFor()` → `price()` → `byId.get()` 返回 `undefined` 并抛出 **`RangeError: spell`**，直接炸毁整个含魔药/卷轴/魔杖分类的虚拟货架。
      - **整改要求**：在 `shop/catalog.ts` `keys()` 枚举法术设备前校验 `byId.has(e.contentId)` 与可读性（同时核对 `currentEntry()` 对已加载索引缺失文档的唯一注册条目返回 `false`），补齐已删文档异 ID 替代法术的虚拟货架回归测试。
  - **Medium（4 项，阻断封板）**：
    - **`P16B-R2-M1`（`src/governance/registry.ts:92-104, 222-223`）**：`P16B-H1` 链式绕过——当包 A 合法同 ID 覆写核心法术（如 `fireball`，`sourcePack: "packa"`），包 B 声明 `replacesPacks: ["packa"]`（不含 `corePack`）注册同名异 ID 手动法术（如 `packb--fireball` 改 1 环）时，`currentEntry()` 命中 `shadows` 同时隐藏包 A 与核心 `fireball`，致使核心法术在搜索、合集、法术库与商店中彻底消失并被 1 环手动法术替代。
      - **整改要求**：在 `currentEntry()` 中对核心 ID 法术豁免 `shadows` 按名遮蔽（`if (!shadows.size || row.type === "spell" && catalogById.has(row.contentId)) return true;`），补链式跳板回归测试。
    - **`P16B-R2-M2`（`src/content/actor-locale.ts:219-262`）**：`P16B-M1` 并发竞态——`forgetSealed()` 直接调用非排队 `turnWrite`（锁忙立即抛 `Conflict`）并在 `.catch()` 中仅打警告丢弃；批量 `Actor.updateDocuments([wolf, bear])` 将多角色同时转秘密（或与 `ready`/`updateUser`/其他写锁重叠）时，后续清理被丢弃，敏感译文永久残留在全局公开设置 `pf1-reborn.locales` 中。
      - **整改要求**：为 `forgetSealed()` 增加串行化队列/脏标记重试机制（进行中或遇 `Conflict` 时合并为待执行全量无参清理，在锁释放后自动补跑），补齐批量同时转秘密全部清零的回归测试。
    - **`P16B-R2-M3`（`src/economy/shop/catalog.ts:57-73`、`src/governance/registry.ts:144-155`，双子代理交叉命中）**：`P16B-M3` 遗漏法术商品首次询价——`loadGearIndexes(user, key)` 直接将完整商品 `key` 传给 `offerSources(key)` 且限定 `e.type === "gear"`，导致 `"scroll:wizard:base--mist"` 等法术商品单品首次询价不解析法术 ID 也不加载纯法术替代包索引，无法触发文档缺失自动回退。
      - **整改要求**：在 `loadGearIndexes(user, key)` 中识别 `category:book:id` 法术商品键提取 `id` 并对 `e.type === "gear" || e.type === "spell"` 均加载对应合集索引，补齐法术单品首次询价同 ID 与同名异 ID 回退回归测试。
    - **`P16B-R2-M4`（`src/character/drop.ts:141-148, 217-233`）**：从世界物品（`!p.pack`）拖放带 `contentId` 的已让位扩展法术到角色卡时，`drop.ts:144` 仅在 `p.pack` 存在时调 `listed()`，未校验 `currentEntry`，导致 `bookPlan()` 仍可将已让位旧包法术重新写入角色已知法术表。
      - **整改要求**：`drop.ts` 对 `!p.pack` 的扩展条目（特别是法术）新增入书前统一复核 `currentEntry` 候选资格，同时保留历史已知法术解析，补世界物品拖放已让位法术拦截单测。
  - **Low（2 项，顺手一并收口）**：
    - **`P16B-R2-L1`（`src/governance/registry.ts:156-171`、`src/character/drop.ts:141-148`）**：唯一原包合集不可见（无任何可读来源）时，补齐写入前可读性校验防止写入无法解析的法术 ID。
    - **`P16B-R2-L2`（`src/content/translator.ts:698-705`）**：`translate()` 的 `needsRecheck` 纳入 `Object.values(current).some(rows => Object.keys(rows).some(isActorLocaleKey))`，避免纯 Item 译文导入跳过既有 `actor:` 译文二次复核。

---

### [已审 · 需返工] v1.4.21 · P16B-CoreSDK（变体/子选项池 + 包让位互斥 + 公开扩展 SDK + 外部 Actor 翻译）
- **交付版本**：`v1.4.21`（基于 `fa614da`；请用 `git diff fa614da..HEAD` 核验）
- **交付范围**：
  1. **声明式变体职业（`archetype.replaces`/`grants`）与分页职业子选项池**：在 P10 内容包 Schema 与建卡/升级推导层支持多变体同特性冲突拦截、每页 12 项虚拟分页与 P13 前置/P10 书目 Ban List 联动，等级记录仅存来源与特性差量，不复制完整职业卡；
  2. **内容扩展包通用让位互斥（`replacesPacks` + `priority`）**：支持同类型/规范英文名及同 `contentId` 优先级覆写（含专长依赖图按 ID 合并防成环、扩展法术按当前来源动态刷新），停用/禁用/注销即刻零残留恢复原包，系统代码零硬编码外部模块 ID；
  3. **公开扩展接口（`game.system.api.v1`）**：
     - `registerTheme`：冻结 `data-pf1-theme` 作用域与 11 项白名单 CSS 变量令牌（禁原始 `<style>` 与远程 URL），卸载自动回退默认主题并接入跨世界同步；
     - `registerCursorPack`：强校验本模块 PNG / 32×32 或 64×64 安全数据（上限 256 KiB），自动模式优先于内置奇幻光标，卸载即时回退并接入跨世界同步；
     - `registerImportAdapter`：仅指定在线正式 GM 逐文件确认后传递字节副本，输出必须通过原生迁移包校验并进入完整预检/映射流程；
     - `registerArtMap` / `lookupArt` & `registerPanel`：只读本地相对路径建议与封闭纯文字展示容器，不暴露 DOM/文档写句柄且异常隔离；
  4. **外部公开 `Actor` 合集及其内嵌项 Babele 原生多语言扩展**：扩展 `src/content/locale.ts`、`src/content/actor-locale.ts` 与 `src/legacy/babele.ts`，按客户端语言渲染名称/说明与内嵌项译文，严守玩家公开权限门槛（私有合集/秘密角色/隐藏原型/危害/随从与未鉴定密封项均隔离防剧透），并兼容旧 Item 译文路由；
  5. **防返工边界**：未编写 `docs/MODDING.md` / `MODDING.en.md`，未大改 `README`/`ROADMAP`，仅交付 `docs/p16b-core-sdk-acceptance.md`、`docs/p16b-core-sdk-deferred-issues.md`、`RELEASE_NOTES_v1.4.21.md`。
- **验证结果**：
  - 独立门禁校验（自动调度官复跑）：`npm run validate:content` 通过（1,304 条），`npm test` 78 个测试文件、**2,820 项全部通过**（较 `fa614da` 新增 49 项），`git ls-files resource` 为 0；
  - 开发侧完整构建与实机：单路 `VITEST_MAX_WORKERS=2 npm run package`（`tsc --noEmit`、三套构建、独立样板与三 ZIP `unzip -tq` 及逐字节比对）全绿；Foundry 14.360 无头 Chromium 中文 GM + 英文 PC 隔离世界真机全场景验收通过（临时服 32621 与浏览器已退出清理、原服 30360 恢复健康）；Gemini 4 Neon 首查 4 项问题已全部修正并获逐项复查放行。
- **审核结论**：**需返工**（`0 Critical / 2 High / 5 Medium / 4 Low`，未达到 `0 Critical / 0 High / 0 Medium` 封板门槛）
  - **独立门禁复跑（审查主管实测，严格单路串行）**：基线 `fa614da..04f2cb4`（81 文件，+3,003 / -348 行）；`npm run validate:content` 通过（1,304 条）、`npx tsc --noEmit` 通过、`VITEST_MAX_WORKERS=2 npm test` 通过（78 文件 / 2,820 项，+49 新增回归）、`npm run build` 与 `npm run build:exporter` 通过；`git ls-files resource` 为 `0`。双子代理（`gpt-6.3-astra` 与 `gemini-4-neon`，均 `xhigh` + `long_context`）并行独立盲审并经主审源码逐行核验仲裁。
  - **已确认通过的核心维度**：声明式变体与职业子选项按本职业等级校验、多变体同特性冲突（含德鲁伊既有变体）、单池单选/全局去重、`structuredClone` 防冻结对象报错、P13 同 ID 专长依赖图合并防成环、撤级恢复；`registerTheme`（11 项白名单颜色 + 零 `<style>` 拼装）、`registerCursorPack`（PNG 魔数/IHDR 32×32 或 64×64/256 KiB/重编码防 TOCTOU 与 `url()` 注入）、`registerImportAdapter`（`requireDirector()` + 逐文件显式授权 + `Uint8Array` 副本 + 原生迁移校验）、`registerArtMap` & `registerPanel`（本模块路径白名单 + 封闭 ShadowRoot 纯文本防 XSS + 异常隔离）；外部 Actor 译文 8 MiB/防原型污染/多层清洗/旧 Item 路由兼容/预设隔离；所有修改 CSS 零外链作用域隔离；未触碰 `MODDING.md`/`README`/`ROADMAP`，`1.4.21` 全清单一致（保留 `1.4.20` 兼容，独立样板 `1.0.0`）且 `resource/` 零跟踪。
  - **High（2 项，双子代理独立交叉实锤，阻断封板）**：
    - **`P16B-H1`（`src/governance/registry.ts:86-101, 152-156, 170-175`、`src/spells/{catalog,configure,cast}.ts`、`src/hud/actions.ts:106`、`src/economy/panel.ts:180`）**：同规范英文名 `replacesPacks` 存在双重缺口：① 仅对同 `contentId` 锁定核心法术环级与自动化，未阻止扩展包声明 `replacesPacks: ["pf1-reborn-core"]` + 正优先级注册**同名异 ID 法术**（如 `mod-x--fireball` 冒名 `"Fireball"` 且篡改为 1 环 `L4 manual`），借 `shadows` 在搜索、拖放、商店中下架核心 3 环自动化火球术并上架 1 环低价伪卷轴/魔杖；② 普通扩展包同英文名异 ID 法术让位亦未贯通 `configure.ts`/`cast.ts`/`hud/actions.ts`/`economy/panel.ts`（`resolveSpell()` 与 `liveSpells()` 未过滤 `shadows`），造成搜索/商店与法术书/施法/HUD/造物五处割裂。
      - **整改要求**：禁止 `replacesPacks` 英文名遮蔽核心法术（拒绝与核心法术同名异 ID 且替换 `pf1-reborn-core` 的法术条目，核心法术覆写必须复用原 `contentId` 并锁定环级/自动化）；分离历史法术 ID 解析（`byId` 仍保留读取旧法术位记录）与新增候选法术列表，法术配置、自发列表与造物入口按 `currentEntry` 过滤已让位旧包法术，补回归测试。
    - **`P16B-H2`（`src/governance/registry.ts:83-89, 126-135`、`src/governance/policy.ts:31-47`、`src/governance/changes.ts:21-28`、`src/spells/configure.ts:59, 90`、`src/prereq/audit.ts:72-86, 115`）**：同 `contentId` 覆写场景下，`sourceOf()` 在省略与显式传入 `sourcePack` 两种方向均与活动来源错位：① **省略 `sourcePack` 时**（法术书、拖放写 `spellSlots` 的 `preUpdateActor` 守卫、审卡），`sourceOf()` 优先回落原属包 `extensionId(id) === r.sourcePack` 而非当前生效高优先级覆写包；停用/禁用原包但保持覆写包合法时，法术书将合法法术标灰禁用、拖放被 `preUpdateActor` 硬拦截（原包卸载时更因 `missingSource: true` 拒 GM 特批）、审卡误报红/黄灯；② **显式携带已注销的历史 `sourcePack` 时**（如角色历史选项保存了已卸载原包），`sourceOf()` 找不到原包后静默退回同 ID 覆写包，导致审卡漏掉 `missingPack` 提示。
      - **整改要求**：显式携带 `sourcePack` 时严格按该历史来源校验（缺失即报 `missingSource`，不静默改归他包）；省略 `sourcePack` 的判定按当前策略与可读性选择活跃合法胜出者，仅无合法提供者时回落原属包或核心条目，补双场景回归测试。
  - **Medium（5 项，阻断封板）**：
    - **`P16B-M1`（`src/content/translator.ts:167-179, 397-403`、`src/content/actor-locale.ts:193-208, 233, 243-264`）**：世界共享设置 `pf1-reborn.locales` 中外部 Actor 译文存在 3 处秘密/失权残留缺口：① `targetState()` 仅对 `sealedLocaleItem(item)` 返回 `"sealed"`，当本世界已安装合集转为私有、角色转为 `secret`/隐藏原型/`hazard`/随从/失观察权或内嵌项失观察权（非 `sealed`）时，`previewLocales` 不清理旧明文译文；② `ready` 时 `forgetSealed()` 无参调用仅查合集级权限，漏检离线期间角色转秘密或内嵌项转未鉴定/密封的旧译文；③ `renderCompendium` 未记录 `collection`，`updateActor` 转秘密后已打开的 Compendium 窗未同步刷新。
      - **整改要求**：对本世界已安装合集将全部不满足 `readableActorPack` / `readableLocaleActor` / `readableLocaleItem` 的现存译文键统一标为 `"sealed"` 清理；无参 `forgetSealed()` 异步巡检已安装合集中已有 `actor:` 译文键并清理失效项；`remember()` 记录 `collection` 同步刷新已开 Compendium 窗，补回归测试。
    - **`P16B-M2`（`src/governance/registry.ts:195-196, 224-229`、`src/library.ts:102-106`、`src/content/search.ts:75-79`）**：核心同 ID 法术覆写时，`registry.ts:224-229` 为其构造 `tier: "L4"`、`rule.kind: "manual"` 且缺 `rank` 元数据的外部定义，导致按 `rank` 检索丢失该核心法术，且目录显示 `L4/manual` 与实际施法走核心自动化割裂。
      - **整改要求**：核心同 ID 法术覆写保留核心 `tier`、规则与完整 `bindings`（含 `rank`），仅替换展示文本与来源元数据，补单测。
    - **`P16B-M3`（`src/governance/registry.ts:69-74, 87-101`、`src/economy/shop/catalog.ts:83-94`）**：`readable()` 仅在 `p.index.get(row.docId)` 存在时检查记录；若高优先级覆写包合集索引已加载但对应文档已被删除，`readable()` 仍返回 `true`，导致原包继续被压制而新包后续因缺文档报错，两包同时失效。
      - **整改要求**：合集索引已加载但缺少 `row.docId` 时 `readable()` 返回 `false` 并自动回退至原合法来源，补单测。
    - **`P16B-M4`（`src/character/specialization.ts:36-44`、`src/character/rules.ts:185-189, 201-204`、`src/economy/crafting.ts:34-36`、`src/prereq/check.ts:9-21`）**：`grants` 对已建模特性的重新授予不完整：野蛮人/武僧变体先 `replaces: ["fastMovement"]` 后由子选项 `grants` 重新授予时，速度计算仅查 `!replaced(...)` 不恢复加速；`scribeScroll` 经 `grants` 授予亦未同步至制造资格（`crafting.ts:34`）与前置检查。
      - **整改要求**：以最终有效特性集（支持移除后经 `grants` 重新授予）统一驱动速度、专长/制造资格与前置检查，补单测。
    - **`P16B-M5`（`src/character/wizard.ts:64-66, 79-81, 206-210`、`src/character/rules.ts:261-265, 286-290`）**：战士变体替换 `bonusFeat` 后，建卡/升级向导仍按未替换前的 `featSlots()` 渲染奖励专长选择框，用户按界面选满后提交才被 `planLevel()` 拒绝。
      - **整改要求**：向导界面随已选变体动态重算并刷新可用专长名额与选择框，与 `planLevel()` 共用口径，补单测。
  - **Low（4 项，顺手收口）**：
    - **`P16B-L1`（`src/character/wizard.ts:138-144, 160-163`）**：职业子选项分页栏补充显示过滤后的候选总条数（`rows.length`）。
    - **`P16B-L2`（`src/sdk/display.ts:88-98`）**：`initPanels()` 监听 `updateSetting` 的 `core.moduleConfiguration`，在模块就地停用时即时重绘移除旧文字面板。
    - **`P16B-L3`（`src/content/actor-locale.ts:11-16, 250-264`）**：`readableActorPack` 补充校验 `pack.ownership.TRUSTED`，`initActorLocales` 挂接 `createUser`/`updateUser` 刷新并清理失效译文。
    - **`P16B-L4`（`src/governance/registry.ts:176-177`、`src/character/specialization.ts:41`）**：拒绝 `archetype`/`classOption` 的 `grants` 声明自身 `contentId`（或汇总 `features` 去重），避免特性列表重复行。

---

### [已验收封板] v1.4.20 · P16A-CoreTypes 第二轮复审收口补丁
- **交付版本**：`v1.4.20`（基于 `326eaa7`；请用 `git diff 326eaa7..HEAD` 核验）
- **本轮补丁范围（闭环 `v1.4.19` 复审全部 6 项）**：
  - `P16A-R2-H1`（High）：`src/governance/guards.ts` 在更新路径（`!creating`）拦截无操作符精确键 `flags`/`flags.pf1-reborn` 及整块替换/删除，杜绝被设为 `labGM` 的助理 GM 清空 `Actor`/`Token` 形态凭据，同时保留创建期默认空 `flags: {}`；
  - `P16A-R2-M1`（Medium）：`src/exchange/mapping.ts` 独立棋子按自身 HD 计算 `drainedLevel`（含继承负向等级与删职业回退 `level: 0`）；
  - `P16A-R2-M2`（Medium）：`src/exchange/core.ts` 统一 `""`/`{}`/`{formula:""}`/`{formula:"",total:0}`/`null` 为空白 SR 槽，允许由唯一防御文字补全 SR 且不误报冲突；
  - `P16A-R2-M3`（Medium）：`src/prep/generate.ts`、`src/prep/store.ts` 新箱逐堆记录 `{ id, quantity }`，堆叠数量增加即阻止清场，同时兼容旧 `string[]` 批次；
  - `P16A-R2-L1`～`L2`（Low）：`specialToken()` 危害棋子补 `ownership` 校验并拒绝非空 `delta`（含链接隐藏差量）；`tokenCore()` 防御阵列按 DR 与五能量逐项互补合并；版本统一 `1.4.20`（兼容 `1.4.19`，独立样板 `1.0.0`），新增 `RELEASE_NOTES_v1.4.20.md`，继续严格未改 `P16B`/`README`/`ROADMAP`/`MODDING.md`。
- **验证结果**：
  - 独立门禁校验（自动调度官复跑）：`npm run validate:content` 通过（1,304 条），`npm test` 74 个测试文件、**2,771 项全部通过**（较 `v1.4.19` 新增 16 项），`git ls-files resource` 为 0；
  - 开发侧完整构建：单路 `VITEST_MAX_WORKERS=2 npm run package`（`tsc --noEmit`、三套构建、独立样板与三份 ZIP `unzip -tq` 及逐字节成员比对）全绿；Gemini 4 Neon 独立只读复核 6 项及版本兼容明确放行；未启动浏览器或临时测试服，原服 30360 健康。
- **审核结论**：**通过（正式验收封板）**（`0 Critical / 0 High / 0 Medium`，仅 1 项非阻断极端双字段三值 SR 文本 Low 备忘，满足 `0 Critical / 0 High / 0 Medium` 封板门槛）
  - **独立门禁复跑（审查主管实测，严格单路串行）**：基线 `326eaa7..9641a78`（20 文件，+261 / -58 行，业务源码限定 5 个文件）；`npm run validate:content` 通过（1,304 条）、`npx tsc --noEmit` 通过、`VITEST_MAX_WORKERS=2 npm test` 通过（74 文件 / 2,771 项，+16 新增回归）、`npm run build` 与 `npm run build:exporter` 通过；`git ls-files resource` 为 `0`。
  - **双盲审与主审源码核验闭环**：`gpt-6.3-astra` 与 `gemini-4-neon`（均 `xhigh` + `long_context`）并行独立复审确认以下全部核心项已彻底闭环：
    - `P16A-R2-H1`（`src/governance/guards.ts:177-182, 214-224, 247-256`）：更新路径（`!creating`）全面拦截无操作符精确键 `flags`/`flags.pf1-reborn` 与整块 `==`/`-=` 替换删除，普通玩家与被设为 `labGM` 的助理 GM 全部拒收，正式 GM 放行，创建期默认空 `flags: {}` 与第三方模块 `flags` 写入不受影响；
    - `P16A-R2-M1`（`src/exchange/mapping.ts:457-463, 491-514`）：非链接独立棋子按自身 `r.actor` 计算 `drainedLevel`（覆盖原型 1 HD vs 独立棋子 4 HD、继承负向等级与删职业回退 `level: 0`）；
    - `P16A-R2-M2`（`src/exchange/core.ts:275-301`）：统一 5 类空白 SR 槽（`""`/`{}`/`{formula:""}`/`{formula:"",total:0}`/`null`）不误报公式失败并允许单一防御文本 SR 补全，明确结构值冲突与双字段冲突正常提示；
    - `P16A-R2-M3`（`src/prep/generate.ts:47-54, 198-206`、`src/prep/store.ts:33`）：P11 新箱逐堆记录 `{ id, quantity }` 防止堆叠增数静默删除，完整兼容旧 `string[]` 批次；
    - `P16A-R2-L1`（`src/governance/guards.ts:183-198`）：`specialToken()` 为危害棋子补齐 `sealedOwnership()` 校验并拒绝非空 `delta`（含链接隐藏差量），不影响正式 GM 正常拖放；
    - `P16A-R2-L2`（`src/exchange/core.ts:368-407`）：`tokenCore()` 对独立棋子防御阵列按 DR 与五能量逐项互补合并；
    - 防返工边界（未触碰 `P16B`/`README`/`ROADMAP`/`MODDING.md`）与 `1.4.20` 全清单（保留 `1.4.19` 兼容、独立样板 `1.0.0`）完全一致。
  - **非阻断 Low 备忘（留待后续顺手优化）**：`P16A-R3-L1`（`src/exchange/core.ts:288-298`）仅当同一旧卡的空白 `sr` 同时在 `traits.defenses` 写同段冲突多值 `"SR 15; SR 18"` 且又在另一防御文本字段 `attributes.defenses` 写第三个值 `"SR 22"` 时，因前者归入 `defenseIssue()`（仍提示 GM 人工核对）而未独立置 `srConflict`，会暂填 `22`；后续可顺手按 `parsed.notes` 单独传递 SR 未决标志。
  - **阶段签收**：`P16A-CoreTypes` 全部 4 项底层核心地基及全部审查项（`v1.4.18`～`v1.4.20`）正式验收封板。

---

### [已审 · 需返工] v1.4.19 · P16A-CoreTypes 第一轮审查收口补丁
- **交付版本**：`v1.4.19`（基于 `9e0c597`；请用 `git diff 9e0c597..HEAD` 核验）
- **本轮返工范围（闭环 `v1.4.18` 审查 4 High + 9 Medium + 5 Low）**：
  - `P16A-H1`～`H4`：`preCreateToken`/`preUpdateToken`/`preUpdateActorDelta` 补齐 `hazard`/`loot` 与整块 `flags`/`flags.pf1-reborn` 守卫（含默认危害棋子自动隐藏与 `prototypeToken` 防注入）；Exchange 手填 PC/NPC/非链接棋子统一保护未知 HD（显式 `level = 0`）防负向等级误判死；链接角色手动变形前图独立持久化备份并防手工改图冲突、删棋/清场均可恢复；P11 清场前核验宝箱初始钱包、库存变动及关联未撤回 P4 账本引用；
  - `P16A-M1`～`M9`：魔宠技能分支支持含空格 CRB 及中文分支；迁移检测未鉴定物品仅留防剧透隔离占位不进可平分库存；战外危害撤回记录并恢复非链接棋子 HP/Temp 原型继承；旧 `bond` 同步与快捷绑定统一查 `c.started`；有效等级 ≤ 0 的伙伴暂停派生且保留最后有效成长档；SBC 拒自动导入 `N/<unit>`（`N>1`）次数型频率并提示手裁；Exchange 混合防御与 SR 逐字段互补并提示冲突、普通毒病特性不误转为已患折磨；
  - `P16A-L1`～`L5`：快搓公式补 `clean()`、0 环魔法装置按 `level || 0.5` 计价（25 gp / DC 25）、`activePolymorph`/`masterLink`/`formSchema` 守卫收紧、合集 `getIndex` 补 `system.masterLink.master`、`identify` 排除 `hazard`；版本统一 `1.4.19`（兼容 `1.4.18`，独立样板 `1.0.0`），新增 `RELEASE_NOTES_v1.4.19.md`，继续严格未改 `P16B`/`README`/`ROADMAP`/`MODDING.md`。
- **验证结果**：
  - 独立门禁校验（自动调度官复跑）：`npm run validate:content` 通过（1,304 条），`npm test` 74 个测试文件、**2,755 项全部通过**（较 `v1.4.18` 新增 36 项），`git ls-files resource` 为 0；
  - 开发侧完整构建与实机：单路 `VITEST_MAX_WORKERS=2 npm run package`（`tsc --noEmit`、三套构建、独立样板与三份 ZIP `unzip -tq` 及逐字节成员比对）全绿；Foundry 14.360 三端（中文正式 GM/助理 GM/英文普通玩家）三主题无头实机复验通过（浏览器与临时 32619 服已关闭清理、原服 30360 健康）；Gemini 4 Neon 首轮指出 5 边界并补充 6 个先红后绿回归后复查通过。
- **审核结论**：**需返工**（`0 Critical / 1 High / 3 Medium / 2 Low`，未达到 `0 Critical / 0 High / 0 Medium` 封板门槛）
  - **独立门禁复跑（审查主管实测，严格单路串行）**：基线 `9e0c597..df55582`（44 文件，+1,011 / -211 行）；`npm run validate:content` 通过（1,304 条）、`npx tsc --noEmit` 通过、`VITEST_MAX_WORKERS=2 npm test` 通过（74 文件 / 2,755 项，+36 新增回归）、`npm run build` 与 `npm run build:exporter` 通过；`git ls-files resource` 为 `0`。双子代理（`gpt-6.3-astra` 与 `gemini-4-neon`，均 `xhigh` + `long_context`）并行独立复审并经主审逐行源码核验仲裁。
  - **已确认彻底闭环**：`P16A-H3`（链接角色变形前图独立备份与删棋/清场/手工改图冲突恢复）、`P16A-M1`～`P16A-M6`、`P16A-M9`、`P16A-L1`～`P16A-L5`、`P16A-H1`/`H2`/`H4`/`M7`/`M8` 主体逻辑、防返工边界（未触碰 `P16B`/`README`/`ROADMAP`/`MODDING.md`）、`1.4.19` 全清单一致（保留 `1.4.18` 兼容）与 `resource/` 零跟踪。
  - **High（1 项，阻断封板）**：
    - **`P16A-R2-H1`（`src/governance/guards.ts:177-181, 210-213, 244-247`）**：`formFlags()` 仅匹配带 `==`/`-=` 操作符的 `flags` / `flags.pf1-reborn`，漏掉无操作符的精确键 `"flags"` 与 `"flags.pf1-reborn"`；当助理 GM（`role = 3`）被设为 `labGM`（跳过 `sheet.ts:255`）时，可通过 `{"flags.pf1-reborn": null}`、`{flags: {"pf1-reborn": null}}` 或 `{flags: null}` 绕过 `requireDirector()` 并清空 `Actor` 侧 `formBackup` 与 `Token` 侧 `polymorph`/`bodyReceipt`/`formPending`。
      - **整改要求**：在更新路径（`!creating`）将精确键 `k === "flags" || k === "flags.pf1-reborn"` 纳入 `formFlags` 拦截（避开创建期默认空 `flags: {}`），并在 `tests/prereq-audit.test.mjs` 补齐 `gm.role = 3`（`labGM`）下对 `Token` 与 `Actor` 执行 `{"flags.pf1-reborn": null}`、`{flags: {"pf1-reborn": null}}`、`{flags: null}` 及 `Actor` 上 `"-=flags"`/`{"==flags": {}}` 的回归测试。
  - **Medium（3 项，阻断封板）**：
    - **`P16A-R2-M1`（`src/exchange/mapping.ts:458`）**：非链接独立棋子计算负向等级 HD 时仍调用 `drainedLevel(prototype.row, ...)` 而未采用独立棋子合并后的 `r.actor.classes`，导致原型为 1 HD、独立棋子职业覆写为 4 HD 且携带 1 级负向等级时仍沿用 1 HD 误判 `dead`。
      - **整改要求**：独立棋子携带 `r.actor` 时改按 `r` 计算 `drainedLevel`（独立棋子无可靠 HD 时同样显式写 `creature: { level: 0 }`），补原型 1 HD vs 独立棋子 4 HD 回归测试。
    - **`P16A-R2-M2`（`src/exchange/core.ts:255-276`）**：`blankSR` 仅覆盖 `rawSR == null` 与 `{ formula: "", total: 0 }`，遗漏旧版常见的 `""`、`{}`、`{ formula: "" }`，导致空白 SR 槽无法由防御文本中唯一明确的 `SR 18` 补全且误报冲突。
      - **整改要求**：统一将 `""`、`{}`、`{ formula: "" }`、`{ formula: "", total: 0 }`、`null` 视为空白 SR 槽（不报公式失败且允许单一防御文本 SR 直接补全），补单测。
    - **`P16A-R2-M3`（`src/prep/generate.ts:50-52, 199-200`、`src/prep/store.ts:34`）**：P11 清场 `chestItems` 仅比对物品 ID 列表，当宝箱内已有物品堆叠数量增加（或内容改动）且钱包未变、无关联账本引用时，清场会静默连箱删除新增数量。
      - **整改要求**：持久化初始宝箱物品 `{ id, quantity }` 快照（兼容旧批次仅存 `chestItems: string[]`），清场前校验既有物品数量未超初始记录，补同 ID 堆叠增数拒清场单测。
  - **Low（2 项，顺手一并收口）**：
    - **`P16A-R2-L1`（`src/governance/guards.ts:182-188`）**：`specialToken()` 为 `hazard` 棋子补充 `ownership` 校验（与 `preUpdateActor` 对齐）并禁止非空 `delta` 覆写。
    - **`P16A-R2-L2`（`src/exchange/core.ts:344-360`）**：`tokenCore()` 对独立棋子 `defenseArray` 差异按子项（DR 与各能量）互补合并，避免因原型中已有的单项不确定放弃独立棋子新增的明确防御。

---

### [已审 · 需返工] v1.4.18 · P16A-CoreTypes（原生 hazard/loot + 变形占格原语 + masterLink + SBC/迁移收口）
- **交付版本**：`v1.4.18`（基于 `a2dcc58`；请用 `git diff a2dcc58..HEAD` 核验）
- **交付范围**：
  1. **原生 `hazard` 与 `loot` 角色类型**：`system.json` + `models.ts` + 专属卡面 + P10 治理与 `searchCatalog()` 扩展；`hazard` 完整配置密封于 `world.rebornledger` 玩家端零泄露、快搓公式试算 CR/造价、一键绑定地图 `Region` 自动/聊天确认双模触发并接入战内外撤回账本；`loot` 独立钱袋/物品栏/一键平均分赃，`P11` 随机遭遇改产原生 `loot` 并保持清场撤回，100% 兼容既有 `npc+venue` 宝箱与 P4/P14 虚拟商店；
  2. **`activePolymorph` 与 Token 占格/立绘原子还原原语**：支持 Fine–Colossal 占格与链接/非链接棋子图像备份复原，联调 *变巨术* / *缩小术* 施法、撤回与到期自动复原，防护跨场景多链接棋子误改图；
  3. **`masterLink` 随从通用框架**：支持 `companion`/`familiar`/`mount`/`eidolon`，100% 兼容既有 `bond` 存档；含动物伙伴 4/7 级成长蜕变、魔宠主人半血与技能级数同步、幻灵进化点预留槽、玩家申请 + 指定正式 GM 复验双方所有权审批与参战期冻结锁；
  4. **SBC 与在线/离线/跨系统迁移收口**：补齐多条 DR、五能量抗力/免疫/易伤、SR、毒病折磨、负向等级解析与映射，以及旧版 `flags["item-piles"]` → `loot`、陷阱类条目 → `hazard`（默认停用/手动/未绑定）自动识别转换；
  5. **防返工边界**：未触碰 `P16B`（`archetype.replaces`/`replacesPacks`/职业子选项池/公开 SDK/Babele 外部 Actor）及 `README`/`ROADMAP`/`MODDING.md`，仅交付 `docs/p16a-core-types-acceptance.md`、`docs/p16a-core-types-deferred-issues.md`、`RELEASE_NOTES_v1.4.18.md`。
- **验证结果**：
  - 独立门禁校验（自动调度官复跑）：`npm run validate:content` 通过（1,304 条），`npm test` 74 个测试文件、**2,719 项全部通过**（较 `a2dcc58` 新增 36 项），`git ls-files resource` 为 0；
  - 开发侧完整构建与实机：单路 `VITEST_MAX_WORKERS=2 npm run package`（`tsc --noEmit`、三套构建、独立样板与三 ZIP `unzip -tq`）全绿；Foundry 14.360 无头 Chromium 中文 GM + 英文 PC 三主题隔离验收通过（均 `finally browser.close()`，未新建侧栏）；Gemini 4 Neon 独立复核提出 6 项并全部修正复验放行。
- **审核结论**：**需返工**（`0 Critical / 4 High / 9 Medium / 5 Low`，未达到 `0 Critical / 0 High / 0 Medium` 封板门槛）
  - **独立门禁复跑（审查主管实测，严格单路串行）**：基线 `a2dcc58..f04d583`（81 文件，+3,377 / -242 行）；`npm run validate:content` 通过（1,304 条）、`npx tsc --noEmit` 通过、`VITEST_MAX_WORKERS=2 npm test` 通过（74 文件 / 2,719 项，+36 新增回归）、`npm run build` 与 `npm run build:exporter` 通过；`git ls-files resource` 为 `0`。双子代理（`gpt-6.3-astra` 与 `gemini-4-neon`，均 `xhigh` + `long_context`）并行独立盲审并经主审源码逐行核验仲裁。
  - **已确认通过的核心维度**：原生 `hazard`/`loot` 数据模型与 `world.rebornledger` 密封存储、P10 法术源阻断、Region 中心入区触发、快搓主体公式、战内撤回、`loot` 整数 `cp` 分赃与 `npc+venue` / P4 / P14 虚拟商店兼容；Fine–Colossal 9 档占格与变巨/缩小术正常路径联动；`masterLink` 玩家申请 + GM 实时复验双方所有权审批与既有 `bond` 兼容；`public/core-actor.css` 零外链作用域隔离、零 XSS；未触碰 `P16B`/`README`/`ROADMAP`/`MODDING.md`，`1.4.18` 全清单一致且 `resource/` 零跟踪。
  - **High（4 项，阻断封板）**：
    - **`P16A-H1`（`src/governance/guards.ts:215-254`、`src/character/actor.ts:112-125`）**：`Token` / `ActorDelta` / `prototypeToken` 路径存在 3 处安全守卫缺口：① `preCreateToken`/`preUpdateToken`/`preUpdateActorDelta` 未校验 `origin.type`/`actor.type` 为 `"hazard"` 或 `"loot"`，具 `TOKEN_CREATE` 权限的助理 GM 可创建带明文 `delta.system.hazard` + `secret: false` + `hidden: false` 的危害棋子或篡改 `loot.venue`；② `guards.ts:218` 正则未匹配 `"-=flags"`、`{ "==flags": {} }`、`"flags.-=pf1-reborn"`、`{ "flags.==pf1-reborn": {} }`，降级助理 `labGM` 可整块删除形态复原凭据；③ `preCreateToken` 未扫 `token.toObject().flags` 且 `protectedPath()` 未覆盖 `prototypeToken.flags.pf1-reborn.*`，普通玩家可向己方 PC 注入伪造 `bodyReceipt` 旗标阻断 GM 拖放或污染新棋子。
      - **整改要求**：在 `preCreateToken`/`preUpdateToken`/`preUpdateActorDelta` 补齐 `hazard`（`requireDirector()` + `userId` + 禁非空 delta/`secret !== true`/`hazard != null`/非隐藏）与 `loot`（`venue === "loot"`）守卫；对 `creating` 同时检查 `token.toObject()` 与 `data` 并覆盖整块 `flags` / `flags.pf1-reborn` 删改；在 `actor.ts` `protectedPath()` 拦截 `prototypeToken.flags.pf1-reborn.*` 及 `prototypeToken` 整块覆盖；补齐权限回归测试。
    - **`P16A-H2`（`src/exchange/mapping.ts:219-250`、`src/models.ts:95`、`src/depth/health.ts:13-16`）**：Exchange 迁移带负向等级的无 HD 手填 NPC 时未写 `creature.level = 0`（而 `sbc/conversion.ts:101-103` 已规避），导致 `profile()` 回退 `battle.level = 1`，角色刚导入即因 `negativeLevels >= 1` 被误判为 `dead`（满血亦然）。
      - **整改要求**：统一两套导入器对未知 HD 的处理（无可靠 HD 时显式置 `creature.level = 0`，不得用默认 `battle.level = 1` 判死），覆盖在线、离线与非链接棋子差异，补回归测试。
    - **`P16A-H3`（`src/core/forms.ts:101-178, 203-231`、`src/prep/generate.ts:84-93, 128-137`）**：链接角色执行手动变形后，原立绘、占格与图符前图 `polymorph` 仅保存在唯一棋子 `flags` 上；删除该棋子或 P11 遭遇清场后，世界角色永久残留新立绘与 `activePolymorph`，恢复凭据随棋子丢失且无法复原。
      - **整改要求**：将链接角色的变形前图同步持久化至独立于棋子的安全存储（如角色或受限记录）并在棋子删除/遭遇清场前检出未恢复形态，支持在重拖棋子或原角色上完成可验证复原，补回归测试。
    - **`P16A-H4`（`src/prep/generate.ts:46-50, 101-106`、`src/economy/ledger.ts:128-131, 603-617`、`src/economy/trade.ts:72-90`）**：P11 遭遇清场仅校验宝箱新增物品 ID，未校验 `wallet` 变化（GM/玩家新存入的货币随箱静默删除），亦未校验经济账本是否存在引用该 `loot` 箱的未结清分赃记录（删箱后 P4 `undo` 因找不到来源 Actor 永久无法撤回）。
      - **整改要求**：记录生成宝箱初始钱包与物品快照，清场前核验钱包/库存变化与关联未撤回 P4 账本引用，有变动或引用时拒绝盲删并提示先撤回或保留宝箱，补回归测试。
  - **Medium（9 项，阻断封板）**：
    - **`P16A-M1`（`src/core/types.ts:28`、`src/core/followers.ts:27, 74`、`src/character/companion.ts:9-17`）**：`masterSchema.shape.ranks` 仅允许 `/^[a-zA-Z0-9:_-]{1,90}$/`，当主人拥有含空格的官方 CRB 技能分支（如 `perform:string instruments`、`profession:stable master`）或自定义中文分支时，`deriveLink()` 必抛 `ZodError`，中断魔宠绑定与全部后续自动同步。
      - **整改要求**：在 `deriveLink()` 仅同步基础技能表 ID（与 `familiarSkills()` 对齐）或放宽 `ranks` 键正则至与 `src/content/panel.ts:81` 一致，补含空格及中文分支回归测试。
    - **`P16A-M2`（`src/exchange/exporter.ts:140-150`、`src/exchange/offline/{fields,convert}.ts`、`src/exchange/mapping.ts:306, 350-369`）**：在线/离线迁移未检测 `item-piles`/`loot` 容器内物品的未鉴定标记（PF1 `identified === false` / PF2e `identification.status === "unidentified"`），静默解封为 `identified: true` 可平分 `gear` 并附明文 `archiveText` 且审计标为 `"automatic"`，开箱或分赃直接剧透并错误平分。
      - **整改要求**：检测未鉴定标记，禁止转为 `quantity > 0` 的已鉴定可平分物品并剥离明文 `archiveText`，强制标记 `"review"` 引导 GM 用 `maskItem()` 密封入账，补回归测试。
    - **`P16A-M3`（`src/core/hazard.ts:129-134`、`src/economy/ledger.ts:267-271`）**：战外危害撤回 `Impact` 未记录非链接棋子的 `inheritHP`/`inheritTemp` 状态，撤回时静态写回数值导致永久切断与原型的 HP 继承。
      - **整改要求**：战外 `Impact` 记录字段继承标记并在撤回核验原型后删除原本不存在的 delta 字段，补单测。
    - **`P16A-M4`（`src/character/lifecycle.ts:26-44, 181-200`、`src/character/actor.ts:94-98`、`src/core/followers.ts:36-44`）**：旧 `bond` 随从同步与角色卡快捷创建伙伴（`bind()`）仅检查 `pending(c)` 未检查 `c.started`，战斗进行中仍可改写旧 `bond` 随从或新建绑定。
      - **整改要求**：统一采用 `started || pending` 参战冻结判定覆盖旧 `bond` 同步、快捷 `bind()`、绑定与解绑，补单测。
    - **`P16A-M5`（`src/core/followers.ts:20-28, 46-55`、`src/core/types.ts:32-35`、`src/models.ts:157-187`）**：主人有效动物伙伴等级 ≤ 0 时，`deriveLink()` 置 `suspended: true` 仍将 `rank` 夹为 `1` 且 `animal()` 照常返回，导致 `writeLink()` 与派生模型强行按 1 级重算并大幅扣减原高等级伙伴血量。
      - **整改要求**：`suspended === true` 时冻结既有属性与 HP（不按 1 级重算改血），恢复资格后再同步，补零级/负偏移/恢复回归测试。
    - **`P16A-M6`（`src/sbc/afflictions.ts:16, 66-69`）**：SBC 将次数型频率 `2/day`（每天两次）无警告误解析为 `unit: "day", interval: 2`（每两天一次）。
      - **整改要求**：仅将 `1/<unit>` 与 `every N <unit>` 映射为间隔 `N`，`N/<unit>`（`N > 1`）拒绝自动导入并输出手裁提示，补单测。
    - **`P16A-M7`（`src/exchange/core.ts:124-131, 196-229, 241-249`）**：Exchange 混合来源防御中，只要任一结构化字段置 `hasDefense = true`（含仅 DR 或空能量数组），后续文本防御（如 `Resist fire 10` / `DR 10/good`）整块跳过且无警告导致静默丢数据。
      - **整改要求**：按 DR、五能量及 SR 分别合并，空数组不阻断另一来源补齐，冲突输出明确核对提示，补单测。
    - **`P16A-M8`（`src/exchange/core.ts:232-239`、`src/exchange/offline/fields.ts:74-76`、`src/exchange/mapping.ts:234-244`）**：`sr = { formula: "15", total: 19 }` 时 `actorCore()` 优先取 `formula = 15` 而离线旧读取优先取 `total = 19`，在线与离线优先级倒置且丢弃实时总值。
      - **整改要求**：统一优先取可靠实时 `total`，`formula` 与 `total` 不一致时保留核对提示，补单测。
    - **`P16A-M9`（`src/exchange/core.ts:119-124, 267-281`）**：Exchange 对非当前状态的普通 `traits.poison` / `traits.disease` 自动补 `Active poison:` 前缀，误将其转为“当前已患折磨”。
      - **整改要求**：仅对明确表示当前生效折磨的来源自动建折磨，普通特性/攻击附毒定义保留参考交 GM 核对，补单测。
  - **Low（5 项，顺手收口）**：
    - **`P16A-L1`（`src/core/sheets.ts:239-259`）**：危害「快搓公式」入口补充 `clean()` 校验未保存表单修改。
    - **`P16A-L2`（`src/core/calculator.ts:11, 25`）**：0 环魔法装置陷阱按 CRB 表 13–5 以 `(level || 0.5)` 计价而非 `0 gp`。
    - **`P16A-L3`（`src/governance/guards.ts:134, 206`、`src/core/types.ts:37-40`）**：`activePolymorph` 补 `userId !== game.user.id` 校验、创建 `masterLink` 补 `!master.system.bond` 校验、将 `art` 路径白名单下沉至 `formSchema`。
    - **`P16A-L4`（`src/prep/encounter.ts:41`、`src/content/search.ts:116`）**：合集 `getIndex({ fields })` 补入 `system.masterLink.master`。
    - **`P16A-L5`（`src/qol/identify.ts:26`）**：`validActor` 排除 `a.type !== "hazard"`。

---

### [已验收封板] v1.4.17 · P15.9-CombatDefenses 第二轮复审收口补丁
- **交付版本**：`v1.4.17`（基于 `13f0922`；请用 `git diff 13f0922..HEAD` 核验）
- **本轮补丁范围**：
  - `P15.9-R2-H1`（High）：`src/governance/guards.ts` `relevant()` 在剥离操作符前显式匹配 `/^(?:==|-=)system(?:\.|$)/`（覆盖世界 `Actor`、`ActorDelta` 与 `Token` `delta.` 三路径），杜绝非空 `==system`/`-=system` 绕过防御守卫与 P10/P13 治理检查，同时保持普通 HP 更新不受影响；
  - `P15.9-R2-L1`（Low）：`checkPresentation()` 区分 `undefined` 与显式 `null`，使显式 `defenseArray: null` 直接 fail-closed 拦截；
  - `P15.9-R2-L2`（Low）：`src/lab/attack.ts` 战外 0 物理伤害未突破旧单条 DR 时将 `result.mixed.required` 纳入 `restricted`，防止 `DR/silver −0` 泄露到聊天正文；
  - `P15.9-R2-L3`（Low）：`src/lab/battle-ledger.ts` 在同会话记录 `commit()` 时非链接棋子实例引用，于 `reverse()` 核验实例连续性防止克隆旗标替身误撤；版本统一 `1.4.17`（兼容 `1.4.16`），新增 `RELEASE_NOTES_v1.4.17.md`，继续严格未改 `sbc`/迁移字段/`README`/`ROADMAP`。
- **验证结果**：
  - 独立门禁校验（自动调度官复跑）：`npm run validate:content` 通过（1,304 条），`npm test` 71 个测试文件、**2,683 项全部通过**（新增 5 项），`git ls-files resource` 为 0；
  - 开发侧完整构建：单路 `VITEST_MAX_WORKERS=2 npm run package`（`tsc --noEmit`、三套构建、独立样板与三份 ZIP `unzip -tq`）全绿；Gemini 4 Neon 独立静态复核 4 项明确放行；Playwright MCP 已 `browser_close` 且未新建侧栏实例。
- **审核结论**：**通过（正式验收封板）**（`0 Critical / 0 High / 0 Medium`，仅 1 项非阻断极端畸形数据纵深防御 Low 备忘，满足 `0 Critical / 0 High / 0 Medium` 封板门槛）
  - **独立门禁复跑（审查主管实测，严格单路串行）**：基线 `13f0922..87b089c`（18 文件，+126 / -23 行，业务源码严格限定 3 个文件）；`npm run validate:content` 通过（1,304 条）、`npx tsc --noEmit` 通过、`VITEST_MAX_WORKERS=2 npm test` 通过（71 文件 / 2,683 项，+5 新增回归）、`npm run build` 与 `npm run build:exporter` 通过；`git ls-files resource` 为 `0`。
  - **双盲审一致确认**：`gpt-6.3-astra` 与 `gemini-4-neon`（均 `xhigh` + `long_context`）并行独立复审均给出 **通过（`0 Critical / 0 High / 0 Medium`）**，并经主审最终 diff 复核闭环：
    - `P15.9-R2-H1`（`src/governance/guards.ts:162-164`）：`relevant()` 在剥离操作符前显式匹配 `/^(?:==|-=)system(?:\.|$)/`，覆盖 `Actor`、`ActorDelta` 与 `Token.delta` 三路径，普通玩家与被设为 `labGM` 的助理 GM 全部拦截、正式 GM 通过、普通 HP 更新不受影响；
    - `P15.9-R2-L1`（`src/governance/guards.ts:125-128`）：`checkPresentation()` 区分 `undefined` 与显式 `null`，显式 `defenseArray: null` 直接 fail-closed 拒收，旧卡缺省仍兼容；
    - `P15.9-R2-L2`（`src/lab/attack.ts:28-29`）：战外 0 物理伤害未突破旧单条 DR 纳入 `restricted`，不向聊天正文泄露 `DR/silver` 条件，指定 GM 本机可读且零 XSS；
    - `P15.9-R2-L3`（`src/lab/battle-ledger.ts:78-86, 216-219, 256, 293, 313`）：`WeakMap` + `WeakRef` 同会话追踪非链接棋子实例连续性并在撤回/手动关闭后清理，重载回退持久收据校验；
    - 未触碰 `sbc`/迁移映射/`README`/`ROADMAP`，`1.4.17` 全清单、`RELEASE_NOTES_v1.4.17.md` 与 `contract.ts`（保留 `1.4.16` 兼容）完全一致。
  - **非阻断 Low 备忘（留待后续顺手处理）**：`P15.9-R3-L1`（仅当通过控制台手工构造 `{bypass:"none", bypassOr:"silver"}` 畸形数据时，`attack.ts:158` 可顺手加 `m.required !== "none"` 门控；所有正常 UI 与 SBC 路径均不产生此状态）。
  - **阶段签收**：`P15.9-CombatDefenses` 全部 3 项高内聚战斗结算模块及全部审查项（`v1.4.15`～`v1.4.17`）正式验收封板。

---

### [已审 · 需返工] v1.4.16 · P15.9-CombatDefenses 独立审查收口补丁
- **交付版本**：`v1.4.16`（基于 `8d67adc`；请用 `git diff 8d67adc..HEAD` 核验）
- **本轮补丁范围**：
  - `P15.9-H1`（High）+ Gemini 空差量复核补强：`governance/guards.ts` `preUpdateToken` 与 `preUpdateActorDelta` 基于原型与完整差量操作符重算真实 `beforeImage`/`afterImage` 守卫 `defenseArray`（含 `actorLink: true`、删差量/删防御及 `ActorDelta.system: null` 继承边界），普通玩家与助理 GM 全部拦截、正式 GM 正常生效；
  - `P15.9-M1`（Medium）：需攻击骰法术（如射线）与原创攻击能力接入 `targetBonuses()`（制裁/宿敌/研究目标；破敌仅限绑定武器方案），统一记录与撤销制裁首击消耗；
  - `P15.9-M2`（Medium）：`health-write.ts`、`battle-state.ts`、`battle-ledger.ts` 通用战斗写链与预览提交统一校验非链接棋子实例与场景归属防错写替身；
  - `P15.9-M3`（Medium）：普通攻击、法术攻击与原创能力攻击三处入口均排除自然 1 触发近失碎像；
  - `P15.9-M4`（Medium）：强制非空攻击方案 ID 方可启用并生效破敌（无方案时面板禁用）；
  - `P15.9-M5`（Medium）：游侠宿敌目标槽与 *Instant Enemy* 按同类 `favored` 加值取高；
  - `P15.9-M6`（Medium）：原创类法术有效 CL 同步扣除生效战斗负向等级（尊重防死结界）；
  - `P15.9-M7`（Medium）：法术与原创能力三处入口排除 `caster === subject`（自目标不掷 SR）；
  - `P15.9-M8`（Medium）：无选中方案的手填攻击按有效强化（含魔武增强）统一判定旧单条 DR 与新复合阵列突破；
  - `P15.9-M9`（Medium）：免费摔绊隐蔽 `1d100` 纳入 `turnWrite` 单写锁并调用 `authorityDie(100)`；
  - `P15.9-L1`～`P15.9-L5`（Low）：无可见目标按 `slot.kind` 清标记、制裁偏斜 AC 计入 CMD 与附带摔绊、魔杖触发不吃法术穿透专长、`result.mixed.bypass` 纳入 `restricted` 战外私密边界、混合伤害能量明细按“易伤 → 吸收 → 抗力”顺序展示；版本统一 `1.4.16`（兼容 `1.4.15`），新增 `RELEASE_NOTES_v1.4.16.md`，继续严格未改 `sbc`/迁移字段/`README`/`ROADMAP`。
- **验证结果**：
  - 独立门禁校验（自动调度官复跑）：`npm run validate:content` 通过（1,304 条），`npm test` 71 个测试文件、**2,678 项全部通过**（新增 38 项），`git ls-files resource` 为 0；
  - 开发侧完整构建与隔离双端真机复验：单路 `VITEST_MAX_WORKERS=2 npm run package`（`tsc --noEmit`、三套构建、独立样板与三份 ZIP `unzip -tq`）全绿；Foundry 14.360 隔离双端实测助理/普通玩家四路改防与空值写入全拒、正式 GM 移除覆盖 `50%→20%`、冰冻射线制裁 `3+5+5` 与非链接 HP `50→37→50`（原型未变）、无方案破敌禁用及隐藏唯一目标后可清槽；Gemini 4 Neon 复核与复查明确放行。
- **审核结论**：**需返工**（`0 Critical / 1 High / 0 Medium / 3 Low`，未达到 `0 Critical / 0 High / 0 Medium` 封板门槛）
  - **独立门禁复跑（审查主管实测，严格单路串行）**：基线 `8d67adc..1563ea9`（50 文件，+585 / -111 行）；`npm run validate:content` 通过（1,304 条）、`npx tsc --noEmit` 通过、`VITEST_MAX_WORKERS=2 npm test` 通过（71 文件 / 2,678 项，+38 新增回归）、`npm run build` 与 `npm run build:exporter` 通过；`git ls-files resource` 为 `0`。双子代理（`gpt-6.3-astra` 与 `gemini-4-neon`，均 `xhigh` + `long_context`）并行独立盲审并经主审源码逐行复核仲裁。
  - **已确认彻底闭环**：`P15.9-M1`～`P15.9-M9`、`P15.9-L1`～`L3`、`L5`、`P15.9-H1` 主体投影路径（`actorLink`、`-=` 删差量/删防御、空 `system: null` 继承）、防返工边界（未触碰 `sbc`/迁移字段/`README`/`ROADMAP`）、`1.4.16` 全清单一致（保留 `1.4.15` 兼容）与 `resource/` 零跟踪。
  - **High（1 项，双子代理独立交叉实锤，阻断封板）**：
    - **`P15.9-R2-H1`（`src/governance/guards.ts:155-156, 175, 208`）**：`relevant()` 在匹配 `system$` 前执行 `.replace(/(?:==|-=)/g, "")` 剥离操作符，导致携带非空子键的整块替换或删除（如 `{ "==system": { hp: { value: 8 } } }`、`{ "==system.hp.value": 8 }`、`{ "-=system": { hp: 1 } }`）经 `flattenObject` 展平剥离后变成 `"system.hp.value"` 而返回 `false`，直接命中 `if (!relevant(...)) return;` 提前放行，使被设为 `labGM` 的助理 GM 或 `ActorDelta` 写路径彻底绕过 `preUpdateActor` / `preUpdateActorDelta` 的 `requireDirector()` 防御守卫与同入口 P10/P13 治理检查（`projectImage` 本身已正确处理 `==system` 语义，仅缺入口放行过滤）。
      - **整改要求**：在 `relevant()` 剥离操作符前显式匹配 `/^(?:==|-=)system(?:\.|$)/.test(k)`，并在 `tests/prereq-audit.test.mjs` 补齐 `preUpdateActor` 与 `preUpdateActorDelta` 对非空 `==system` / `-=system`（覆盖普通玩家、被设为 `labGM` 的助理 GM、指定正式 GM）的回归测试。
  - **Low（3 项，顺手一并收口）**：
    - **`P15.9-R2-L1`（`src/governance/guards.ts:126`）**：`checkPresentation()` 区分 `undefined` 与显式 `null`（`raw === undefined ? emptyDefense : raw`），使显式 `defenseArray: null` 直接 fail-closed 被 `arraySchema.parse()` 拦截而非静默兜底。
    - **`P15.9-R2-L2`（`src/lab/attack.ts:28, 165`）**：战外 0 物理伤害未突破旧单条 DR 时，`restricted` 纳入旧 DR 敏感条件存在性（如 `result.mixed.required && result.mixed.required !== "none"`），杜绝 `DR/silver −0` 泄露到聊天正文。
    - **`P15.9-R2-L3`（`src/lab/battle-ledger.ts:77-85, 246-276`）**：在同会话内记录 `commit()` 时非链接棋子的原始实例引用，于 `reverse()` 校验实例连续性，防止在提交后、撤回前被同 ID 替换且克隆原 `m1Writes`/`m1Head` 旗标的替身绕过撤回拦截。

---

### [已审 · 需返工] v1.4.15 · P15.9-CombatDefenses 复合防御阵列、SR/失手率/镜影术与目标关联条件加值
- **交付版本**：`v1.4.15`（基于 `09663cb`；请用 `git diff 09663cb..HEAD` 核验）
- **本轮开发任务范围（P15.9-CombatDefenses，3 项高内聚战斗结算模块）**：
  1. **复合防御阵列（`src/defense/{model,guards,guard-panel}.ts`、`src/rules/{mitigation,attack,components}.ts`、`public/guard.css`）**：100% 向后兼容既有单条 `Mitigation`，支持同时挂载多条物理 DR（全/任一材质·阵营·魔法·伤害类型突破条件，多条生效取最高单条，接触攻击与能量伤害不吃物理 DR）与五能量（`acid`/`cold`/`electricity`/`fire`/`sonic`）抗力/免疫/易伤（免疫归 0；易伤先 `Math.floor(amount * 1.5)` 再减抗力）；混合伤害逐段独立结算并输出 GM 完整拆解，玩家侧与共享投影严禁泄露未授权防御真值；
  2. **法术抗力（SR）、失手率（Concealment）与镜影术（Mirror Image）（`src/defense/{roll,resolution,state,service}.ts`、`src/spells/{cast,engine}.ts`、`src/lab/{attack,battle,battle-state,outcomes,rolls,settlement,volley}.ts`）**：允许 SR 的法术在指定 GM 权威锁内独立掷 `1d20 + CL (+ 法术穿透/高等法术穿透)` vs 目标 SR（零预览反推、拒客户端伪造骰）；20%/50% 隐蔽与移位/隐形触发权威失手率检定（含真知/看破标示与 GM 临时改判隐蔽防泄露）；镜影术支持上限 8 像、常规施法生成与到期、命中按 `1d(1 + 镜像数)` 判定真身或镜像、判中镜像或近失 ≤ 5 碎 1 像，全链路接入战斗撤销恢复镜像数/HP/法术位；
  3. **目标绑定型动态条件加值（`src/defense/{state,target-panel,resolution}.ts`、`public/targets.css`、`public/templates/attack.hbs`）**：覆盖圣武士制裁邪恶（魅力加命中与对目标偏斜 AC、职业等级加伤、首击对邪恶异界/龙/不死翻倍、穿透目标 DR，含首击翻倍撤回）、游侠宿敌（按目标类型/亚种自动或手动标记加攻伤）、破敌武器（强化 `+2` 与 `+2d6` 绑定至当前攻击方案）及通用研究目标扩展槽；严格按目标隔离、换目标自动退效、零污染角色全局常驻数值，支持战斗撤销与已删非链接棋子自动关窗。
- **明确非目标（不审作缺漏）**：按防返工切分纪律，本阶段**仍不修改** `sbc` 怪物解析器、`exchange` 迁移字段映射（仅更新 `contract.ts` 版本兼容白名单）、`README` 与 `ROADMAP`（留待 `P16-CoreSeal` 一次性收口）；目标标记每日使用次数由 GM 手记、防御配置随角色文档受 Foundry 文档权限约束；宿主 14.360 受限合集已知 `#handleUpdateDocuments` `_source` 日志按既有安全边界未放宽权限或吞错。
- **关键文件与产出**：`src/defense/*`、`public/{guard,targets}.css`、`public/templates/attack.hbs`、`src/rules/{attack,components,mitigation,technique}.ts`、`src/lab/{actions,attack,battle,battle-state,foundry,outcomes,relations,rolls,settlement,volley}.ts`、`src/spells/{cast,engine}.ts`、`src/character/actor.ts`、`src/governance/guards.ts`、`src/models.ts`、`src/summaries.ts`、`tests/combat-defenses.test.mjs`、`docs/p15.9-combat-defenses-acceptance.md`、`docs/p15.9-combat-defenses-deferred-issues.md`、`RELEASE_NOTES_v1.4.15.md`。
- **重点审核焦点**：
  1. **权威骰防伪造与全链路防剧透红线**：核查 SR 穿透、20%/50% 隐蔽失手率（含 GM 临时改判隐蔽）、镜影分流骰全部在指定 GM 权威锁内独立生成（拒绝客户端自带骰值）；玩家端预览、聊天卡、`summaries.ts` 与共享战斗投影严禁泄露未授权目标 DR 条件、抗性/易伤真值、精确 SR、镜像分流骰或制裁首击私有键；普通玩家无两块 GM 面板入口且拒读私账；
  2. **复合防御与战斗结算规则准确性**：核查多条物理 DR 穿透与取高、接触/能量不吃 DR、五能量免疫/易伤（先 `Math.floor(amount * 1.5)` 再减抗力）与混合伤害逐段结算、既有单条 `Mitigation` 100% 向后兼容；SR 双穿透加值与不吃 SR 法术；镜影术上限 8、近失 1–5 碎像、范围效果不碎像、重复预览不重复扣像；
  3. **目标隔离与战斗撤销一致性**：核查制裁邪恶/宿敌/破敌/研究目标仅对匹配/标记目标生效、换目标退效且绝不污染全局常驻数值；撤销攻击精准恢复 HP、镜像数、首击翻倍标记与法术位；非链接棋子删除或同 ID 换实例防错写；
  4. **防返工边界与合规**：确认未触碰 `sbc`/迁移字段/`README`/`ROADMAP`、`guard.css`/`targets.css` 零外链作用域隔离、零 XSS、`1.4.15` 全清单与 `RELEASE_NOTES_v1.4.15.md` 一致、`git ls-files resource` 为 0。
- **验证结果**：
  - 独立门禁校验（自动调度官复跑）：`npm run validate:content` 通过（1,304 条），`npm test` 71 个测试文件、**2,640 项全部通过**（新增 33 项），`git ls-files resource` 为 0；
  - 开发侧完整构建与隔离双端真机验收：单路 `VITEST_MAX_WORKERS=2 npm run package`（`tsc --noEmit`、三套构建、独立样板及三份 ZIP `unzip -tq`）全绿；Foundry 14.360 中文 GM + 英文 PC 覆盖三主题完成混合伤害 `200→181→200`、制裁换目标退效与撤回恢复首击、20%/50% 与手裁 20% 隐蔽私密保护、镜像 `8→7→8` 与施法生成 5 像退位、双穿透 `+4` 对 SR 37/10、删非链接棋子自动关窗与玩家拒读私账实测；Gemini 4 Neon 初审 1 Medium + 1 Low 已修复并复核放行。
- **审核结论**：**需返工**（`0 Critical / 1 High / 9 Medium / 5 Low`，未达到 `0 Critical / 0 High / 0 Medium` 封板门槛）
  - **独立门禁复跑（审查主管实测，严格单路串行）**：基线 `09663cb..7242e89`（52 文件，+2,028 / -140 行）；`npm run validate:content` 通过（1,304 条）、`npx tsc --noEmit` 通过、`VITEST_MAX_WORKERS=2 npm test` 通过（71 文件 / 2,640 项，+33 新增回归）、`npm run build` 与 `npm run build:exporter` 通过；`git ls-files resource` 为 `0`。双子代理（`gpt-6.3-astra` 与 `gemini-4-neon`，均 `xhigh` + `long_context`）并行独立盲审并经主审源码逐行核验仲裁。
  - **已确认通过的核心防线**：主攻击/法术/能力的 GM 权威锁内掷骰与拒收客户端伪造骰值；共享投影 `projected()`、战斗私密事件（含 GM 临时改判隐蔽）、`summaries.ts` 与两块 GM 面板权限入口裁剪；多条物理 DR `all`/`any` 取高、接触/能量不吃 DR、五能量免疫优先与易伤先 `Math.floor(amount * 1.5)` 再吸收/抗力；镜影上限 8 / 重施 / 到期 / 提前解除与连击分击本地扣减；`public/guard.css` 与 `public/targets.css` 零外链作用域隔离、零 XSS；未触碰 `sbc`/迁移映射/`README`/`ROADMAP`，`1.4.15` 全清单与 `RELEASE_NOTES_v1.4.15.md` 一致。
  - **High（1 项，阻断封板）**：
    - **`P15.9-H1`（`src/governance/guards.ts:183-214`、`src/character/sheet.ts:259-277`）**：`preUpdateToken` 与 `preUpdateActorDelta` 的 `defenseArray` 守卫存在状态投影失真，非指定 GM 或助理 GM 可直接绕过 `requireDirector()` 清空或回滚非链接棋子的防御阵列：① `token.update({ actorLink: true })` 因 `before` 未含 `actorLink` 且 `sheet.ts` 不拦 `actorLink`，`checkPresentation` 误判“未修改”放行，直接清除该棋子自定义 `defenseArray`；② `token.update({ "delta.system.-=defenseArray": null })`、`"-=delta": null` 或 `token.delta.update({ "system.-=defenseArray": null })` 在 `mergeObject(..., { applyOperators: true })` 消费掉 `-=` 后又叠加到仍含旧值的 `token.actor.toObject()`（或与 `emptyDefense` 兜底误等），误判“未修改”放行，导致实际回退继承 `origin.system.defenseArray`。
      - **整改要求**：`preUpdateToken` 将 `actorLink` 纳入 `before`，以更新前真实镜像 `(creating ? origin : token.actor)?.toObject() ?? {}` 为 `beforeImage`，更新后若 `next.actorLink` 为真则取 `origin?.toObject() ?? {}`，否则基于 **`origin?.toObject() ?? {}`**（而非 `token.actor.toObject()`）投影完整 `next.delta` 得到 `afterImage` 并调用 `checkPresentation(afterImage, beforeImage, userId)`；`preUpdateActorDelta` 先将 `changes` 以 `applyOperators: true` 合并至 `doc.toObject()` 再叠加到 `doc.parent?.baseActor?.toObject() ?? {}` 计算真实 `afterImage` 并校验；补齐 `actorLink: true`、`-=` 删 `delta` / 删 `defenseArray` 回退继承回归测试。
  - **Medium（9 项，阻断封板）**：
    - **`P15.9-M1`（`src/spells/cast.ts:328-358`、`src/lab/actions.ts:190-229`、`src/defense/resolution.ts:23-41`）**：需要攻击骰的法术（接触/远程接触）与原创攻击能力（`t.attack !== "none"`）仅调用防守侧 `smiteDefense()`，遗漏进攻侧 `targetBonuses()`（制裁邪恶命中/等级伤/首击翻倍/穿 DR、宿敌、研究目标自定义槽；破敌不适用于非法术武器方案），且未统一记录与撤销制裁首击消耗。
      - **整改要求**：抽取按攻击类别过滤的目标进攻加值应用器并接入法术攻击与原创攻击能力（破敌限定绑定武器方案），同步记录与撤销 `e.smites` 首击消耗，补单测。
    - **`P15.9-M2`（`src/lab/health-write.ts:5-21`、`src/lab/battle-state.ts:96-104`、`src/lab/battle-ledger.ts:64-70,209-213`）**：非链接棋子删除或同 ID 换实例校验仅做在 `defenseView()`/`saveDefense()`，未下沉至通用战斗写链（`writeHealth`、`participants`/`prepare` 与战斗预览提交），旧预览持有的失效棋子引用未校验 `token.parent?.tokens?.get(token.id) === token`。
      - **整改要求**：在 `writeHealth()` 与战斗参与者/账本提交校验中加入当前场景 `tokens.get(token.id) === token` 实例一致性检查，补齐攻击提交与撤销期间同 ID 换实例拒绝回归测试。
    - **`P15.9-M3`（`src/rules/attack.ts:126-130`、`src/defense/roll.ts:1-6`、`src/spells/cast.ts:340`、`src/lab/actions.ts:201`）**：自然 1 自动失手时，若 `total - effectiveAC` 落在 `[-5, -1]`，三处攻击入口仍将其送入近失分支错误碎 1 像（导致 `total = AC - 3` 碎像而 `total = AC + 6` 反而不碎）。
      - **整改要求**：明确区分自然 1 自动失手与普通近失，三个入口（普通攻击、法术攻击、原创能力）对自然 1 均不触发近失碎像，补自然 1 边界（`margin = -1 / -5 / 0 / +5`）回归测试。
    - **`P15.9-M4`（`src/defense/service.ts:77-86`、`src/defense/state.ts:54-57`）**：无选中攻击方案时启用破敌保存 `scheme: ""`，结算时 `"" === ""` 匹配通过，使无方案手填攻击错误获得破敌 `+2/+2 + 2d6`（且违背“破敌仅对绑定方案生效”契约）。
      - **整改要求**：`setCombat()` 启用 `bane` 时强制校验 `selected(source.actor)?.id` 非空，`targetBonuses()` 匹配 `bane` 亦拒绝空 `scheme`，同步修正测试并补空方案拒用回归。
    - **`P15.9-M5`（`src/defense/state.ts:58-60`、`src/defense/resolution.ts:23-26`、`src/spells/automatic.ts:103-105`、`src/spells/profile.ts:121-125`）**：游侠宿敌目标槽与 *Instant Enemy* 法术同属 `favored` 加值类型，当前在 `applyMagic` 后由 `attackDefense` 直接相加，造成 `+6` 与 `+4` 叠成 `+10` 而非同类取高 `+6`。
      - **整改要求**：将宿敌目标槽纳入 `favored` 同类取高计算（或只补超出已有 `favored` 法术加值的正差额），补宿敌槽 + *Instant Enemy* 同类取高单测。
    - **`P15.9-M6`（`src/lab/actions.ts:154`、`src/spells/cast.ts:98-102`）**：原创类法术有效 CL 仅减 `levelPenalty(actor)`，漏减战斗中生效的 `drainedLevels(actor)`（且未按 `warded(actor)` 豁免），导致带战斗负向等级的类法术以虚高 CL 穿透 SR。
      - **整改要求**：与 `spellStats()` 统一减去 `(warded(actor) ? 0 : drainedLevels(actor))`，补战斗负向等级压低类法术 CL 与 SR 检定回归测试。
    - **`P15.9-M7`（`src/spells/cast.ts:253`、`src/spells/engine.ts:68`、`src/lab/actions.ts:197`）**：有 SR 的施法者施放包含自己的范围/目标法术（如 *Prayer*）时仍对自己掷 SR 检定并可能抵消己方法术，违背 PF1 自身 SR 永不阻挡己方法术/能力的规则。
      - **整改要求**：`cast.ts`、`engine.ts`、`actions.ts` 统一排除 `caster === subject`（`p.id !== source.id` / `t.caster !== t.subject`），补有 SR 施法者施放 *Prayer* 不被自身 SR 阻挡的单测。
    - **`P15.9-M8`（`src/lab/attack.ts:71-75`、`src/rules/components.ts:19-35`、`src/spells/profile.ts:130-146`）**：无选中攻击方案路径下，目标旧单条 DR（`target.system.dr` + `loadout.bypass`/`bypassOr`）未与新复合 DR 阵列统一按有效强化等级（含魔武类法术增强）判定突破，导致同为 `+3` 强化时新阵列 DR/银被突破而旧单条 DR/银仍错误减伤。
      - **整改要求**：将旧单条 DR 条件规范化纳入统一突破判定并计入生效中的魔法武器强化（无法确定的材质/伤害类型维持原有人工裁决边界），补无方案旧 DR + 新阵列一致突破单测。
    - **`P15.9-M9`（`src/lab/cards.ts:255-264`、`src/lab/volley.ts:169-174`）**：攻击附带免费摔绊的隐蔽 `1d100` 骰直接在结算卡点击回调中掷出，既不在 `turnWrite` 单写锁内，也未调用 `authorityDie(100)`（缺少双 `checkGM()` 与范围校验）。
      - **整改要求**：将免费摔绊隐蔽掷骰纳入 `turnWrite` 并复用 `authorityDie(100)`，补单测。
  - **Low（5 项，顺手收口）**：
    - **`P15.9-L1`（`src/defense/service.ts:75-86`、`src/defense/target-panel.ts:269-284,353-365`，双子代理交叉命中）**：允许 `choice.enabled === false` 按 `slot.kind` 直接清除已有标记，不再强制依赖场上存在其他可见目标。
    - **`P15.9-L2`（`src/defense/resolution.ts:20`、`src/lab/volley.ts:169-174`）**：制裁邪恶偏斜 AC 加值同步计入对目标的战技防御（CMD，含免费摔绊）。
    - **`P15.9-L3`（`src/spells/cast.ts:247`）**：魔杖等触发型 `device` 施法不附加法术穿透专长加值（`device ? 0 : penetrationBonus(source.actor)`）。
    - **`P15.9-L4`（`src/lab/attack.ts:25-32`、`src/lab/foundry.ts:282,446-459`）**：将 `result.mixed.bypass` 纳入 `restricted` 判定，避免非战斗旧单条 DR 突破条件泄露于密语卡片原文，并统一非战斗私密拆解边界。
    - **`P15.9-L5`（`src/lab/attack.ts:159-161`）**：调整混合伤害能量明细展示顺序，与实际结算顺序（易伤 → 吸收池 → 抗力）一致。

---

### [已验收封板] v1.4.14 · P15.8-TableDepth 监督批准最终精确收口补丁
- **交付版本**：`v1.4.14`（基于 `90d3662`；请用 `git diff 90d3662..HEAD` 核验）
- **本轮补丁范围（严格限定 3 个业务源码文件 + 5 项回归）**：
  - `P15.8-R4-L1`（`src/character/daily.ts`）：`recoveryMax(d, combatDrain)` 以 `Math.max(0, combatDrain)` 防御负值参数；
  - `P15.8-R4-M1`（`src/depth/party.ts`）：`campPlan()` 使用 `drained = drainedLevels(a)` 与 `cap = recoveryMax(hero, drained)` 传入 `dailyReset(..., drained)`，并移除 `s.hp.max` 钳制（负值 `wounded` 25 HP 普通扎营→30、长期照料→35）；
  - `P15.8-R4-M2`/`M3`/`M4`（`src/depth/health.ts`）：`syncCon()` 对建卡角色统一返回 `recoveryMax(hero, combat)`（负值 `wounded -5` 34 HP 吃 2 点 CON 伤→29）；CON 变化差值 `delta` 统一在无负向等级基准（`zero`、`combat = 0`）下计算，实现低基血“先弱能后 CON 伤”与“先 CON 伤后弱能”双顺序同批复原守恒（`6/10→-7/1→6/10`）；最终封顶改用 `target <= max ? target : Math.max(Math.min(before.hp, target), max)` 确保 `delta === 0` 同批新增负向保留扣血（`35→30`）；版本统一 `1.4.14`（兼容 `1.4.13`），新增 `RELEASE_NOTES_v1.4.14.md`。
- **验证结果**：
  - 独立门禁校验（自动调度官复跑）：`npm run validate:content` 通过（1,304 条），`npm test` 70 个测试文件、**2,607 项全部通过**（新增 5 项），`git ls-files resource` 为 0；
  - 开发侧完整构建：单路 `VITEST_MAX_WORKERS=2 npm run package`（`tsc --noEmit`、三套构建、独立样板及三份 ZIP `unzip -tq`）全绿；Gemini 4 Neon 只读复核确认 5 项全部闭环。
- **审核结论**：**通过（正式验收封板）**（`0 Critical / 0 High / 0 Medium / 0 Low`，满足 `0 Critical / 0 High / 0 Medium` 封板门槛）
  - **独立门禁复跑（审查主管实测，严格单路串行）**：基线 `90d3662..4be96a8`（16 文件，+101 / -30 行，业务源码严格限定 3 个文件）；`npm run validate:content` 通过（1,304 条）、`npx tsc --noEmit` 通过、`VITEST_MAX_WORKERS=2 npm test` 通过（70 文件 / 2,607 项，+5 新增回归）、`npm run build` 与 `npm run build:exporter` 通过；`git ls-files resource` 为 `0`。
  - **双盲审一致确认**：`gpt-6.3-astra` 与 `gemini-4-neon`（均 `xhigh` + `long_context`）并行独立复审均给出 **通过（`0 Critical / 0 High / 0 Medium / 0 Low`）**，并经主审最终 diff 核验闭环：
    - `P15.8-R4-L1`（`src/character/daily.ts:69-71`）：`recoveryMax()` 以 `5 * Math.max(0, combatDrain)` 防御负值参数；
    - `P15.8-R4-M1`（`src/depth/party.ts:105-109`）：`campPlan()` 传入 `drained = drainedLevels(a)` 与 `cap = recoveryMax(hero, drained)` 并移除 `s.hp.max` 截断，负值 `wounded` 长期照料扎营正确回满且正值不溢顶；
    - `P15.8-R4-M2`/`M3`/`M4`（`src/depth/health.ts:43-61`）：建卡角色统一 `recoveryMax(hero, combat)`；CON 差值 `delta` 统一在无负向等级基准（`zero`、`combat = 0`）下求取，实现低基血双顺序施加与同批复原严格路径守恒且保留每 HD 1 HP 下限与 GM 覆写；最终封顶公式正确区分扣血、恢复与同批新增负向等级（不抹扣血、不倒扣已有生命、不溢顶）；
    - 未触碰 `sbc`/迁移映射/`README`/`ROADMAP`，`1.4.14` 全清单与 `RELEASE_NOTES_v1.4.14.md`、`contract.ts`（保留 `1.4.13` 兼容）完全一致。
  - **阶段签收**：`P15.8-TableDepth` 全部 7 项模块及全部审查项（`v1.4.10`～`v1.4.14`）正式验收封板，无残留问题。

---

### [已审 · 需返工] v1.4.13 · P15.8-TableDepth 特批定向收口补丁
- **交付版本**：`v1.4.13`（基于 `549a32c`；请用 `git diff 549a32c..HEAD` 核验）
- **本轮补丁范围（监督会话特批，严格限定 3 处纯数值封顶边界）**：
  - `P15.8-R3-M1`（Medium）：`src/character/daily.ts` `dailyReset()` 增加可选 `combatDrain = 0` 参数扣除 `5 * combatDrain`，`src/character/sheet.ts` 与 `src/time/panel.ts` 传入 `drainedLevels(a)`，单卡与时间面板休息 `28/30→30/30` 绝不突破真实 `hp.max`；
  - `P15.8-R3-M2`（Medium）：`src/depth/health.ts` `healingCap(a)`、`syncCon()` 与 `dailyReset()` 统一采用 `Math.max(1, (d.restedMax ?? d.values.hp) - 5 * combatDrain)` 作为无伤封顶，正负值 `when === "wounded"` 房规均可正确回到无伤上限且正向 CON 恢复绝不倒扣现有 HP（34 HP 带 1 点 CON 伤恢复后不跌至 30）；
  - `P15.8-R3-M3`（Medium）：`src/depth/health.ts` `syncCon()` 以解除后 `afterDrain = Math.max(0, drained - removedDrain)` 及变更前后较少的一侧 `baseLevels` 计算 CON 变化差值 `delta`，兼顾同批清除战斗弱能或持久负向等级（`-4/1→4/5`、`-4/1→9/10`、满血 `1/1→5/5`）以及反向同批新增（`4/5→-4/1`）；版本统一 `1.4.13`（兼容 `1.4.12`），新增 `RELEASE_NOTES_v1.4.13.md`，严禁修改无关文件。
- **验证结果**：
  - 独立门禁校验（自动调度官复跑）：`npm run validate:content` 通过（1,304 条），`npm test` 70 个测试文件、**2,602 项全部通过**（新增 13 项），`git ls-files resource` 为 0；
  - 开发侧完整构建：单路 `VITEST_MAX_WORKERS=2 npm run package`（`tsc --noEmit`、三套构建、独立样板及三份 ZIP `unzip -tq`）全绿；Gemini 4 Neon 复核确认三项全部闭环。
- **审核结论**：**需返工**（`0 Critical / 0 High / 4 Medium / 1 Low`，未达到 `0 Critical / 0 High / 0 Medium` 封板门槛）
  - **独立门禁复跑（审查主管实测，严格单路串行）**：基线 `549a32c..fcd2880`（17 文件，+137 / -45 行）；`npm run validate:content` 通过（1,304 条）、`npx tsc --noEmit` 通过、`VITEST_MAX_WORKERS=2 npm test` 通过（70 文件 / 2,602 项，+13 新增回归）、`npm run build` 与 `npm run build:exporter` 通过；`git ls-files resource` 为 `0`。双子代理（`gpt-6.3-astra` 与 `gemini-4-neon`，均 `xhigh` + `long_context`）并行独立盲审均建议需返工，并经主审逐行源码与数值验算仲裁。
  - **已确认通过部分**：单卡与时间面板休息（`sheet.ts`、`time/panel.ts`）正确传入 `drainedLevels(a)`；直接加血与治疗法术改用 `healingCap(a)`；范围边界严格（未触碰 `sbc`/迁移映射/`README`/`ROADMAP`），`1.4.13` 全清单一致（保留 `1.4.12` 兼容）且 `resource/` 零跟踪。
  - **Medium（4 项纯数值公式边界，合计仅涉 3 个文件约 15 行代码）**：
    - **`P15.8-R4-M1`（`src/depth/party.ts:101-102`，双子代理交叉命中）**：`campPlan()` 调用 `dailyReset()` 未传 `drainedLevels(a)`，且长期照料封顶仍保留 `s.hp.max`（`Math.min(hero.restedMax, s.hp.max, ...)`），导致负值 `when === "wounded"` 房规角色（无伤上限 35，受伤 `s.hp.max = 30`，当前 25 HP）开启长期照料（`care: true`）扎营时被截断在 `30/30`，丢失看护回血且无法脱离 `wounded`。
      - **整改要求**：统一以 `const drained = drainedLevels(a), cap = recoveryMax(hero, drained)` 计算 `dailyReset(..., drained)` 与看护上限 `Math.max(reset.hp, Math.min(cap, s.hp.value + hero.level * (choice.care ? 2 : 1)))`，补负值 `wounded` 长期照料扎营单测。
    - **`P15.8-R4-M2`（`src/depth/health.ts:43-58`）**：`syncCon()` 在 `delta < 0` 时以 `capRecovery = false` 按受伤上限 `hero.values.hp - 5 * afterDrain` 截断，导致负值 `when === "wounded"`（`-5`，无伤上限 35，受伤上限 30）角色在 `34 HP` 承受 2 点 CON 伤（应降 5 HP 至 `29`）时被强行截断至 **`25`（多扣 4 HP）**。
      - **整改要求**：`syncCon()` 的 `maximum()` 对建卡角色统一采用 `recoveryMax(hero, combat)`（移除 `capRecovery` 分支），补负值 `wounded` 下 `delta < 0` 扣血与恢复单测。
    - **`P15.8-R4-M3`（`src/depth/health.ts:59-61`）**：`after.hp = delta < 0 ? capped : Math.max(before.hp, capped)` 在 `delta === 0` 且同批新增负向等级（如 `before.hp = 35`，新增 1 级临时负向使 `after.hp = 30`，同时 CON 伤 0→1 使 `changed = true` 但 `delta = 0`）时，用 `before.hp = 35` 覆盖 `capped = 30`，抹掉负向等级扣血并形成 `35/30`。
      - **整改要求**：令 `const target = after.hp + delta + 5 * removedDrain; after.hp = delta < 0 ? Math.min(max, target) : target <= max ? target : Math.max(Math.min(before.hp, target), max);`，既不抹掉同批新增负向等级扣血、又不倒扣原有超限血量，补 `delta === 0` 同批新增负向等级单测。
    - **`P15.8-R4-M4`（`src/depth/health.ts:55-58`）**：`syncCon()` 在 `afterDrain` 与 `baseLevels` 下计算 `delta`，导致低基血角色按“先负向等级压至 1 HP 下限 → 再吃 2 点 CON 伤（`delta = 0` 未扣血）→ 同批复原（返还负向等级 + CON 对应 3 HP）”顺序操作时凭空多回 3 HP（3 HD 基血 10、原伤 4 点 `6/10` → 2 级临时负向 `-4/1` → 2 点 CON 伤 `-4/1` → 复原变 **`9/10`** 而非 **`6/10`**），违背路径无关伤势守恒。
      - **整改要求**：`syncCon()` 计算 CON 变更 `delta` 时统一在**无负向等级基准**（`negativeLevels: { temp: 0, permanent: 0 }`、`combat = 0`）下求前后 `maximum` 差值（仍尊重每 HD 1 HP 下限与 GM 覆写），而最终封顶 `max` 仍使用真实的 `after.negativeLevels` 与 `afterDrain`；如此无论“先 CON 伤后弱能”还是“先弱能后 CON 伤”均严格路径守恒且绝不溢顶，补双顺序路径守恒回归测试。
  - **Low（1 项，顺手收口）**：
    - **`P15.8-R4-L1`（`src/character/daily.ts:69-71`）**：`recoveryMax(d, combatDrain)` 建议以 `Math.max(0, combatDrain)` 防御负值参数误抬高恢复上限。

---

### [已审 · 需返工] v1.4.12 · P15.8-TableDepth 第二轮复审收口补丁
- **交付版本**：`v1.4.12`（基于 `0a6b4f3`；请用 `git diff 0a6b4f3..HEAD` 核验）
- **本轮补丁范围**：
  - `P15.8-R2-M1`（Medium）：`cast.ts`/`health.ts`/`service.ts` 复原术先汇总取消的战斗负向等级并纳入真实新 `hp.max` 计算，对解除弱能术及一切持久负向等级返还统一钳制 `v.hp <= newMax`（6/5→5/5、11/10→10/10，不重复返还不溢顶）；
  - `P15.8-R2-M2`（Medium）+ Gemini 补充复核闭环：`rules.ts`/`house.ts`/`health.ts`/`actor.ts`/`cast.ts` 无伤上限与 `when === "wounded"` 触发阈值同步扣除持久与战斗负向等级，补齐 `syncCon()`、休息、面板直接加血及治疗法术四路无伤封顶（34/30→30/30、39/35→35/35，非致命伤按完整治疗量消减且撤回恢复）；
  - `P15.8-R2-M3`（Medium）：`battle-ledger.ts` 计算 `incapacitated` 合并本次授予的新增战斗 `negativeLevels`（达 HD 即写入 `event.freed` 解除擒抱并支持撤销恢复）；`relations.ts` `activeHold()`（含普通与匿名投影）均纳入 `healthState` 排除 `dead`/`unconscious`；
  - `P15.8-R2-L1`（Low）：在生存调整正数 HP、单卡休息、时间面板休息名单及治疗/复原目标列表 4 处界面前置禁用/标注已死亡角色（后台校验保留）；版本统一 `1.4.12`（兼容 `1.4.11`），新增 `RELEASE_NOTES_v1.4.12.md`，继续严格未改 `sbc`/迁移字段/`README`/`ROADMAP`。
- **验证结果**：
  - 独立门禁校验（自动调度官复跑）：`npm run validate:content` 通过（1,304 条），`npm test` 70 个测试文件、**2,589 项全部通过**（新增 15 项），`git ls-files resource` 为 0；
  - 开发侧完整构建与隔离真机复验：单路 `VITEST_MAX_WORKERS=2 npm run package`（`tsc --noEmit`、三套构建、独立样板及三份 ZIP `unzip -tq`）全绿；Foundry 14.360 隔离 GM 端实测受伤房规扎营 `24/30→30/30→24/30` 与 4 处死亡界面限制，直接加血/治疗法术/弱能术/擒抱全量自动化验证并经 Gemini 4 Neon 复核闭环。
- **审核结论**：**需返工**（`0 Critical / 0 High / 3 Medium / 0 Low`，未达到 `0 Critical / 0 High / 0 Medium` 封板门槛）
  - **独立门禁复跑（审查主管实测，严格单路串行）**：基线 `0a6b4f3..2fe185a`（24 文件，+253 / -51 行）；`npm run validate:content` 通过（1,304 条）、`npx tsc --noEmit` 通过、`VITEST_MAX_WORKERS=2 npm test` 通过（70 文件 / 2,589 项，+15 新增回归）、`npm run build` 与 `npm run build:exporter` 通过；`git ls-files resource` 为 `0`。双子代理（`gpt-6.3-astra` 与 `gemini-4-neon`，均 `xhigh` + `long_context`）并行独立盲审并经主审源码逐行验算仲裁。
  - **已确认彻底闭环（无需再改）**：
    - `P15.8-R2-M3`（战斗 `enervation` 新增 `negativeLevels` 达 HD 致死写入 `event.freed` 解除擒抱与撤销恢复、`death-ward` 与不死生物无误杀、`activeHold()` 含普通与匿名投影排除 `dead`/`unconscious` 且零剧透）、`P15.8-R2-L1`（4 处死亡界面前置限制且不阻断纠错/查看/撤回/对不死生物施放伤害型治疗法术）、未触碰 `sbc`/迁移映射/`README`/`ROADMAP`、`1.4.12` 全清单一致（保留 `1.4.11` 兼容）与 `resource/` 零跟踪。
  - **Medium（3 项极小数值边界，阻断封板）**：
    - **`P15.8-R3-M1`（`src/character/daily.ts:74-75`、`src/character/sheet.ts:96-97`、`src/time/panel.ts:112-113`、`src/depth/health.ts:43,66-72`）**：单卡休息与时间面板休息调用 `dailyReset()` 时，使用的上限 `cap` 来自 `character(a)`（未扣除战斗负向等级 `5 * drainedLevels(a)`），且在角色无 CON 伤变化时 `syncCon()` 早退，导致带战斗负向等级的角色（无论有无 `wounded` 房规）休息后直接突破真实 `hp.max`（例：5 级基血 35、1 级战斗弱能 → 实际 `hp.max = 30`、当前 `28/30`，休息后变成 **`33/30`**；带 `wounded +5` 且 `29/30` 时休息后变成 **`34/30`**）。
      - **整改要求**：休息自然回血上限统一扣除 `5 * drainedLevels(a)`（与 `healingCap(a)` / 无伤上限对齐），确保单卡休息、时间面板休息与全队扎营在带战斗负向等级时均不超过真实无伤上限，补齐单测。
    - **`P15.8-R3-M2`（`src/depth/health.ts:32-37,48-51,60-63`、`src/character/daily.ts:74-75`、`src/character/house.ts:34,97-104`）**：合法的负值 `when === "wounded"` 扣血房规（如 `wounded: hp -5`，基础无伤上限 35，受伤上限 30）下存在两处缺陷：① `healingCap()` 与 `dailyReset()` 均以受伤上限 `30` 封顶，导致角色永远无法通过治疗或休息回到无伤阈值 `35` 而永久锁死在 `wounded`；② 当角色满血 35 受伤 1 点至 `34` 且带 1 点 CON 伤（调整值未变，`delta = 0`）时，休息恢复这 1 点 CON 伤会触发 `syncCon()` 用 `Math.min(hero.values.hp, hero.restedMax) = 30` 将当前血量从 **`34` 倒扣至 `30`**。
      - **整改要求**：无论 `when === "wounded"` 房规为正值还是负值，退出 `wounded` 的无伤满血目标上限统一采用 `Math.max(1, hero.restedMax - 5 * combatDrain)`（而非 `Math.min(hero.values.hp, hero.restedMax)`），同步覆盖 `healingCap()`、`syncCon()`（`capRecovery`）与 `dailyReset()`，确保正值不溢顶、负值不锁死且恢复 CON 伤绝不倒扣血，补齐负值 `wounded` 治疗与恢复单测。
    - **`P15.8-R3-M3`（`src/depth/health.ts:59-61`）**：`syncCon()` 在计算 CON 变更 `delta` 时沿用解除弱能前的 `drained`，当角色因低基血 + 战斗弱能 + CON 伤触发 `Math.max(1, ...)` 下限压平时，`maximum` 两侧均被钳制为 `1` 导致 `delta = 0`，组合施放 `restoration` 同批清除 CON 伤与弱能术时吞掉 CON 恢复本应返还的生命（例：3 HD / CON 12 / 基血 5 原有 1 点伤 `4/5` → CON 伤 2 变 `1/2` → 弱能 1 级变 `-4/1` → 复原后仅得 **`1/5`** 而非 **`4/5`**；3 HD 基血 10 + CON 伤 2 + 弱能 2 原有 1 点伤 `-4/1` 复原后仅得 **`6/10`** 而非 **`9/10`**）。
      - **整改要求**：将 `afterDrain = Math.max(0, drained - removedDrain)` 提前，在 `afterDrain` 下计算 CON 变更 `delta = maximum({...after, negativeLevels: before.negativeLevels}, afterDrain) - maximum(before, afterDrain)`（验证满血 `1/1` 仍按 `max` 封顶 `5/5` 不溢顶，带伤 `-4/1` 精准复原 `4/5` 与 `9/10`），补齐组合复原带原有伤势的回归测试。

---

### [已审 · 需返工] v1.4.11 · P15.8-TableDepth 独立审查收口补丁
- **交付版本**：`v1.4.11`（基于 `4671421`；请用 `git diff 4671421..HEAD` 核验）
- **本轮补丁范围**：
  - `P15.8-H1`（High）+ `P15.8-M1`（Medium）：`derive()` 保留吸取前 `baseScore`，消除超量吸取反推溢出；正式建卡、手填卡与动物伙伴变更 CON 伤害/吸取/折磨/复原/休息时按前后实际 `hp.max` 差额同步增减 `hp.value`（下降清 `stable`，回升不超新上限、不重复返还负向等级）；
  - `P15.8-M2`（Medium）：时钟步骤以写入编号、当前 GM 回调、时间终点、增量及 `core.time` 文档修订绑定归属证明（外部先加后减回同终点仍拒绝误撤；1.4.10 无归属旧扎营不自动回拨）；`undoInTurn` 撤销 `camp` 严格校验无进行中战斗；
  - `P15.8-M3`（Medium）+ Gemini 复核补强：普通加血、治疗法术、休息、复原术及 24h 延迟豁免全部禁止作用于已死亡角色（覆盖负血 `-CON`、体质归 0 与负向等级达 HD 三种死因，掷骰前/规则层/界面三处防线）；
  - `P15.8-M4`（Medium）：六属性统一判定非 CON（STR/DEX/INT/WIS/CHA）伤达当前值或吸取归 0 即进入昏迷并限制行动（手填未知属性不猜测）；
  - `P15.8-M5`（Medium）：专注失败选择流失法术记结构化失败结果，P15 编年史正确标 `failure` 且保留 `b:${e.id}` 自动撤销；
  - `P15.8-M6`（Medium）：手填圣武士专注复用统一施法属性映射（CHA），手填专注与能力 DC 对吸取后属性补 `Math.max(0, ...)` 下限；
  - `P15.8-M7`（Medium）：战斗中 `survival.ward` 绑定原施法事件/授予键，效果管理提前解除时同步取消压制、撤销解除时恢复（不误伤独立战外结界）；
  - `P15.8-L1`～`P15.8-L6`（Low）：DEX 伤置护甲最大敏上限后、手填卡优先 `creature.level`、复原消战斗负向清 `stable`、非链接棋子刷新 `ward`、单卡 `rest()` 改 `requireDirector()` 并拒死人、流血中濒死每轮额外 -1 HP、长期照料属性伤 -2 与非致命伤按每小时每 HD 1 点恢复、昏迷/死亡解除擒抱与撤销恢复、分离手动与专长派生 `diehard` 标记；版本统一 `1.4.11`（兼容 `1.4.10`），新增 `RELEASE_NOTES_v1.4.11.md`，继续严格不改 `sbc`/迁移字段/`README`/`ROADMAP`。
- **验证结果**：
  - 独立门禁校验（自动调度官复跑）：`npm run validate:content` 通过（1,304 条），`npm test` 70 个测试文件、**2,574 项全部通过**（新增 26 项），`git ls-files resource` 为 0；
  - 开发侧完整构建与隔离真机复验：单路 `VITEST_MAX_WORKERS=2 npm run package`（`tsc --noEmit`、三套构建、独立样板与三份 ZIP `unzip -tq`）全绿；Foundry 14.360 隔离世界 GM 端实测 CON 伤 `35/35→25/25` 与 `10/35→-5/20` 濒死、长期照料 `5/30→20/35` 与非致命 `60→20` 重载撤回、外部 `+1s/-1s` 仍拒撤、`-12` 死亡禁疗与禁恢复、`death-ward` 解除/撤销 `7/6→8/7→7/6→8/7`；Gemini 4 Neon 复核闭环。
- **审核结论**：**需返工**（`0 Critical / 0 High / 3 Medium / 1 Low`，未达到 `0 Critical / 0 High / 0 Medium` 封板门槛）
  - **独立门禁复跑（审查主管实测，严格单路串行）**：基线 `4671421..f4084b0`（36 文件，+484 / -101 行）；`npm run validate:content` 通过（1,304 条）、`npx tsc --noEmit` 通过、`VITEST_MAX_WORKERS=2 npm test` 通过（70 文件 / 2,574 项）、`npm run build` 与 `npm run build:exporter` 通过；`git ls-files resource` 为 `0`。双子代理（`gpt-6.3-astra` 与 `gemini-4-neon`，均 `xhigh` + `long_context`）并行独立盲审并经主审逐行源码与数值验算仲裁。
  - **已确认彻底闭环的整改项**：
    - `P15.8-M1`（`baseScore` 保留吸取前基准属性消除超量吸取反推溢出）、`P15.8-M2`（时钟随机 `nonce` + 当前 GM + 终点/增量 + `core.time` 修订绑定归属证明，外部 `+1s/-1s` 与 1.4.10 无归属扎营均拒自动回拨，合法重载撤营正常，且扎营与通用流水双入口校验无进行中战斗）、`P15.8-M4`（六属性耗尽昏迷限动）、`P15.8-M5`（专注失败记 `concentrationLost` 编年史标 `failure` 且按 `b:${e.id}` 自动撤销）、`P15.8-M6`（手填圣武士 CHA 与 `Math.max(0, ...)` 下限）、`P15.8-M7`（战斗 `death-ward` 绑定原事件 `event`，提前 `cancel` 即刻取消压制、撤销恢复且不误伤独立战外结界）、`P15.8-L1`～`L4` 与 `L6`；未触碰 `sbc`/迁移映射/`README`/`ROADMAP`，`1.4.11` 全清单一致且 `resource/` 零跟踪。
  - **Medium（3 项，阻断封板）**：
    - **`P15.8-R2-M1`（`src/spells/cast.ts:413-421`、`src/depth/health.ts:34-52`、`src/depth/service.ts:113-114`）**：`restoration` 同时消除战斗弱能术（`enervation`）以及任何仅解除负向等级的恢复路径存在当前 HP 突破恢复后真实 `hp.max` 的溢顶（双子代理交叉命中）。原因：① `cast.ts:415` 先按解除**前**的 `drainedLevels(a)` 执行 `syncCon()`，随后第 418 行无上限地 `v.hp += 5 * levels`（例：手填 3 HD / 基血 5 / CON 12 / CON 伤 2 / 弱能 1 级，满血 `1/1`，施放 `restoration` 后 `syncCon` 算 `delta = 0`，随后 `+5` 变成 **`6/5`**；或 3 HD 基血 10 / 弱能 2 级 `1/1`，复原后变成 **`11/10`**）；② `health.ts:35` 在无 CON 变化时早退，导致 `restore`/`restorePermanent`/`negativeSave`/`adjust` 返还负向等级 HP 时亦未按恢复后实际 `hp.max` 封顶。
      - **整改要求**：解除战斗弱能术与/或恢复持久/临时负向等级后，使用解除后的最终 `drained`（含取消的战斗负向等级）统一计算真实新 `hp.max` 并钳制 `v.hp <= newMax`（保留原有伤势、避免重复返还且不超新上限），补齐低基血 + 弱能术 + CON 伤组合复原单测。
    - **`P15.8-R2-M2`（`src/depth/health.ts:34-52`、`src/character/rules.ts:218-219`、`src/character/house.ts:95-100`）**：带 `when === "wounded"` 加血房规的正式建卡角色，在 `syncCon()` / 休息恢复 CON 伤后可突破脱离 `wounded` 后的真实 `hp.max`。原因：① `rules.ts:218-219` 计算 `restedMax` 漏减 `5 * levelCount(bag)`；② `health.ts:36-51` 复用恢复前的 `bag.rules`（仍含 `wounded` +HP 房规）计算 `maximum(after)` 与封顶，导致恢复后 `after.hp` 超出无伤真实 `hp.max`（例：5 HD / 原始 `hp.max = 35` / `wounded` +5 HP / CON 伤 2 / 临时负向 1 级 / `hp = 24/30`，普通休息 +5 至 29 再经 `syncCon` +5 得 34，落账后 `34 >= 30` 关闭 `wounded` 房规，最终变为 **`34/30`**；直接复原 CON 伤亦同）。
      - **整改要求**：① `rules.ts:219` 的 `restedMax` 同步扣除 `5 * levelCount(bag)`；② `syncCon()` 计算恢复后上限及封顶时若 `bag.rules` 含 `when === "wounded"` 且恢复后血量已达无伤 `restedMax - 5 * drained`，按无伤真实上限钳制 `after.hp`（确保落账重算后绝不出现 `hp.value > hp.max`），补齐 `wounded` 房规 + CON 伤休息/复原单测。
    - **`P15.8-R2-M3`（`src/lab/battle-ledger.ts:157-164`、`src/lab/relations.ts:32-39`）**：战斗中 `enervation`（弱能术，经 `event.magic.grants` 施加战斗 `negativeLevels` 且不生成 `d.care`）导致目标 `levelCount + drainedLevels >= hd` 进入 `dead` 但 `hp.value >= 0` 时，不会解除擒抱（双子代理交叉命中）。`battle-ledger.ts:159-160` 仅检查 `value < 0`、`nonlethal > value` 与 `d.care`，未计入本事件新增 `negativeLevels` 授予；`relations.ts:32-39` `activeHold()` 亦仅查 `hp.value < 0` 未查 `healthState(p.actor)`，致使已死亡角色维持活跃擒抱。
      - **整改要求**：在 `battle-ledger.ts` 判定 `incapacitated` 时合并计算本事件 `event.magic?.grants` 对目标新增的 `negativeLevels`（达到或超过 `hd` 即视为死亡并写入 `event.freed`，撤销可恢复），同时在 `relations.ts` `activeHold()` 中纳入 `healthState(p.actor)` 排除 `dead`/`unconscious` 参与者，补齐 `enervation` 非负血致死解擒抱与撤销恢复单测。
  - **Low（1 项，顺手收口）**：
    - **`P15.8-R2-L1`（`src/depth/panel.ts:315-340`、`src/character/sheet.ts:234`、`src/time/panel.ts:249-265`、`src/spells/cast.ts:118-125`）**：已死亡角色在规则层与掷骰前虽已 100% 拦截（绝不可能复活），但生存面板调整表单正数 HP、单卡休息按钮、时间推进面板休息名单与治疗/复原法术目标列表仍未在界面层前置禁用或提示，顺手补齐即可达成三层完全一致的交互体验。

---

### [已审 · 需返工] v1.4.10 · P15.8-TableDepth 生存损伤、负向等级、专注折磨、全队扎营与 GM 点名速查
- **交付版本**：`v1.4.10`（基于 `d7e59c1`；请用 `git diff d7e59c1..HEAD` 核验）
- **本轮开发任务范围（P15.8-TableDepth，7 项高内聚模块）**：
  1. **GM 一键全队点名检定（公开单卡 / 本机暗骰）+ 全队速查矩阵（`src/depth/{party,party-panel}.ts`、`public/party.css`）**：严格仅指定在线正式 GM 可见可操作；提供全队只读速查矩阵（HP/AC/三豁免/察觉/察言观色/先攻/负重/语言感官）；支持选技能/豁免与可选 DC，公开投发单张全队汇总卡（拒绝非公开角色），暗骰仅在 GM 面板本地汇总零聊天泄露；
  2. **濒死 / 失能 / 流血与稳定检定 + 编年史联动（`src/depth/{health,service}.ts`、`src/lab/{battle-state,battle-ledger,turn,cards}.ts`、`src/chronicle/{record,export}.ts`）**：HP=0 失能、`<0` 濒死昏迷并回合初提示 `DC 10 + 负血量` 体质稳定（失败扣 1 HP、抵达 `-CON` 警示死亡、预留 *Diehard* 特例）、流血每回合初提示扣血并受有效治疗自动止血；接入战斗撤销账本与 P15 编年史高光（濒死/稳定/流血/阵亡，严格防剧透与撤销去噪）；
  3. **属性伤害 / 属性吸取 / 非致命伤联动与 P13 区分（`src/depth/{contract,rules}.ts`、`src/character/{actor,companion,rules}.ts`、`src/prereq/audit.ts`）**：`abilityDamage`（每 2 点降相关检定/AC/攻击/豁免/DC 1 点、日休恢复 1 点、联动次等复原术）、`abilityDrain`（实降属性与上限）与 `nonlethal`（达当前 HP 失能、超之昏迷，治疗等量消减非致命伤，支持撤回）；P13 一键查卡明确区分临时属性伤致前置暂失效（黄项）与正式建卡违章（红项）；
  4. **负向等级与能量吸取（`src/depth/{rules,service}.ts`、`src/spells/{cast,effects}.ts`）**：`negativeLevels: { temp, permanent }` 每级扣检定/攻击/战技/豁免/技能 `-1`、HP 上限/当前 `-5`、有效 CL `-1`（达总 HD 警示死亡）；逐笔追踪 24h 强韧豁免（失败转永久），闭环衔接 *防死结界*（暂压减值与防吸取）与 *复原术*（永久每周限一次）；
  5. **防御施法与专注检定快捷助手（`src/depth/concentration.ts`、`src/spells/{cast,profile}.ts`）**：仅按玩家可见的敌方近战威胁格（严禁泄露秘密/隐藏/隐形威胁者）或擒抱预填 PF1 精确 DC（`15+2×环级`、`10+敌CMB+环级`、持续伤等），一键投 `1d20+CL+施法属性`（失败提示法术流失并保留 GM 裁决与撤销）；
  6. **毒素与疾病周期豁免追踪器（`src/depth/{contract,service,panel}.ts`、`public/depth.css`）**：结构化折磨条目（潜伏期、轮/分/日频率、豁免与 DC、连续成功痊愈次数、发作效果），随战斗轮次与 P6-A 世界时间推进到期提醒过豁免并联动扣血/属性伤与撤销；
  7. **全队扎营长休一键结算（`src/depth/{party,service,receipt}.ts`、`src/economy/ledger.ts`、`src/character/daily.ts`）**：战外 24h 冷却校验，串联跳时 8 小时（含守夜提醒）+ 自然回血（`+1/HD` 或长期照料 `+2/HD`）+ 恢复 1 点属性伤害 + 清零非致命伤 + 触发疾病与临时负向 24h 提醒 + 刷新法术位与每日资源池，预检、逐步回读与受限账本整批撤回（含时钟撤回与冲突保护）。
- **明确非目标（不审作缺漏）**：按防返工切分纪律，本阶段**不修改** `sbc` 怪物解析器、`exchange` 迁移字段映射（仅更新契约版本白名单）、`README` 与 `ROADMAP`（留待 `P16-CoreSeal` 收口）；多文档与时钟非跨文档数据库事务，采用预检+回读+补偿+冲突保护；宿主 14.360 受限合集已知 `#handleUpdateDocuments` `_source` 日志按既有安全边界未放宽权限或吞错。
- **关键文件与产出**：`src/depth/*`、`public/{depth,party}.css`、`src/character/{actor,companion,daily,rules,sheet}.ts`、`src/chronicle/{export,record}.ts`、`src/content/character.ts`、`src/economy/{ledger,panel}.ts`、`src/lab/{actions,authority,battle-ledger,battle-state,cards,turn}.ts`、`src/models.ts`、`src/prereq/audit.ts`、`src/qol/{reactions,routine}.ts`、`src/spells/{cast,effects,profile}.ts`、`tests/table-depth.test.mjs`、`docs/p15.8-table-depth-acceptance.md`、`docs/p15.8-table-depth-deferred-issues.md`、`RELEASE_NOTES_v1.4.10.md`。
- **重点审核焦点**：
  1. **防剧透与权限隔离红线**：全队速查矩阵/点名/伤情/扎营仅指定在线正式 GM 可见可写，普通玩家零入口零越权；暗骰仅 GM 本机汇总零共享泄漏；公开点名拒非公开角色；防御施法专注严禁暴露秘密/隐藏/隐形威胁者；濒死/稳定/流血/死亡写入 P15 编年史严守可见性裁剪；战斗共享摘要零泄露私有 `survival` 明细；
  2. **PF1 规则计算与联动准确性**：属性伤（每 2 点 -1）/吸取/非致命伤（含治疗等量消减与手填 NPC 奇偶/未知属性边界）、负向等级（`-1`/`-5 HP`/`-1 CL`/总 HD 死亡线/24h 强韧/防死结界暂压与到期/复原术每周一次）、濒死 `-CON` 与 *Diehard*、流血与有效治疗止血、P13 临时黄项 vs 红项区分、防御施法与擒抱专注 DC；
  3. **多文档扎营与折磨撤销事务完整性**：核查扎营预检、拒写补偿、外部改时冲突检测、整批撤回（恢复时钟/生命/损伤/折磨/法术位与资源池）、折磨轮/分/日周期边界与撤销恢复、专注失败扣位与撤销；
  4. **防返工边界与合规**：确认未触碰 `sbc`/迁移字段/`README`/`ROADMAP`、`depth.css`/`party.css` 零外链作用域隔离、零 XSS、`1.4.10` 全清单与 `RELEASE_NOTES_v1.4.10.md` 一致、`git ls-files resource` 为 0。
- **验证结果**：
  - 独立门禁校验（自动调度官复跑）：`npm run validate:content` 通过（1,304 条），`npm test` 70 个测试文件、**2,548 项全部通过**（新增 22 项），`git ls-files resource` 为 0；
  - 开发侧完整构建与隔离双端真机验收：`VITEST_MAX_WORKERS=2 npm run package`（`tsc --noEmit`、三套构建、独立样板及三份 ZIP `unzip -tq`）全绿；Foundry 14.360 中文 GM + 英文 PC 覆盖三主题完成全部 7 项实测（公开/暗骰点名与无越权、力量伤 2 与 P13 黄项、吸取与非致命伤、负向等级 `9/35→4/30` 与 24h 强韧撤回、隐形/秘密零专注威胁、DC99 失败扣位撤回、濒死/稳定/流血/死亡写入编年史及撤回、轮毒与日病、全队扎营 `+28,800s` 与 `4→14/9→19 HP`/资源归零及完整撤回）；Gemini 4 Neon 初审 8 项已逐项整改并复核确认。
- **审核结论**：**需返工**（`0 Critical / 1 High / 7 Medium / 6 Low`，未达到 `0 Critical / 0 High / 0 Medium` 封板门槛）
  - **独立门禁复跑（审查主管实测，严格单路串行）**：基线 `d7e59c1..e97cbde`（54 文件，+2,712 / -82 行）；`npm run validate:content` 通过（1,304 条）、`npx tsc --noEmit` 通过、`VITEST_MAX_WORKERS=2 npm test` 通过（70 文件 / 2,548 项）、`npm run build` 与 `npm run build:exporter` 通过；`git ls-files resource` 为 `0`。双子代理（`gpt-6.3-astra` 与 `gemini-4-neon`，均 `xhigh` + `long_context`）并行独立盲审并经主审源码逐行裁决。
  - **已通过的核心防线**：`requireDirector()` + `protectedPath`（含 5 个伤情新字段）+ `ASSISTANT:"NONE"` 受限账本权限隔离；暗骰点名纯本地零聊天零旗标、公开点名拒非公开角色；防御施法专注严格视野裁剪不暴露秘密/隐藏/隐形威胁者；P15 编年史可见性裁剪与战斗共享摘要零泄露 `survival` 明细；未触碰 `sbc`/迁移映射/`README`/`ROADMAP`；`public/depth.css`/`public/party.css` 零外链严格作用域隔离、全链路零 XSS；`1.4.10` 全清单与 `RELEASE_NOTES_v1.4.10.md` 一致。
  - **High（1 项，阻断封板）**：
    - **`P15.8-H1`（`src/depth/rules.ts:82-85,91-99,129-131,163-165`、`src/character/rules.ts:167-168,198`、`src/models.ts:137`、`src/character/companion.ts:20-27`）**：体质（CON）属性伤害与属性吸取仅扣减 `hp.max` 而未按 PF1 规则同步扣减/恢复当前生命 `hp.value`（双子代理共同实锤）。例如 5 HD、CON 12、35/35 HP 角色承受 4 点 CON 伤害后出现 `35/25 HP`（当前血量悬空高于上限）；10/35 HP 承受 6 点 CON 伤害本应降至 `-5/20 HP` 进入濒死，却停在 `10/20` 误判 `well`；后续经复原/休息恢复 CON 伤时亦未同步回补对应的当前 HP。
      - **整改要求**：在直接调整、折磨发作、复原与休息变更 `abilityDamage.con` / `abilityDrain.con` 时，按前后实际最大 HP 变化量（尊重每 HD 至少 1 HP 与 `hp.max >= 1` 下限）同步增减 `v.hp`（下降清除 `stable`，回升至 `>= 0` 清除 `stable` 且回补不超过新 `hp.max`），覆盖建卡角色、手填卡与动物伙伴并补齐单测。
  - **Medium（7 项，阻断封板）**：
    - **`P15.8-M1`（`src/depth/health.ts:8-15`、`src/character/rules.ts:166-168`）**：`profile()` 通过已被 `Math.max(0, ...)` 截断的 `hero.score.con + s.abilityDrain.con` 反推吸取前基准 CON。当 CON 吸取超过基准体质（如 CON 12 吸取 16 → `score.con = 0`）后，减少吸取至 12（真实 CON 仍为 0 应死）或清除吸取但 `hp = -13 <= -12` 时，`base` 被错误反推为 16 导致生死状态与编年史死亡高光严重误判。
      - **整改要求**：在 `derive()` 中保留吸取前基础属性（如 `baseScore`），`health.ts:9` 直接读取吸取前 CON，不再通过截断后的 `hero.score.con` 反推，补齐超限吸取/减吸取/编年史回归测试。
    - **`P15.8-M2`（`src/economy/ledger.ts:206-213,535-556`、`src/depth/party.ts:93-97,133-138`）**：扎营事务两处缺口——① `landed()` 对 `s.kind === "clock"` 只要 `worldTime === s.after` 即无条件返回 `true`（缺少写入归属证明），若外部推进时间恰好命中 `s.after`，补偿会误把外部推进的世界时间倒退；② `undoInTurn()` 撤销 `camp` 时未重新校验 `[...game.combats].some(c => c.started)`，开战后仍能撤营倒退时钟。
      - **整改要求**：为时钟步骤建立写入归属标记（如专用受限时钟修订/标记，无法证明归属时不自动倒退时钟而入待核对）；`undoInTurn()` 对 `camp` 重新校验无进行中战斗，补齐外部同值推进与战斗中拒撤回归测试。
    - **`P15.8-M3`（`src/depth/rules.ts:62-80,112-115`、`src/spells/cast.ts:397-423`）**：普通治疗（生存面板 `+HP` 与法术治疗）可直接将 `status === "dead"` 的已死亡角色（如 `CON 12, HP -12` 治疗 +3 变 `-9`）拉活回 `stable`/`dying`。
      - **整改要求**：普通治疗与自然休息禁止对已死亡角色生效（拒绝或明确要求走独立 GM 纠错/复活操作），补齐死亡目标拒普通治疗单测。
    - **`P15.8-M4`（`src/depth/health.ts:17-22`、`src/depth/rules.ts:62-66`、`src/lab/turn.ts:56-69`）**：非 CON 属性（STR/DEX/INT/WIS/CHA）伤害达到当前属性值或吸取至 0 时，`healthState()` 与 `state()` 仅查了 `con`，仍返回 `well` 允许正常行动（违背 PF1 昏迷/无助规则）。
      - **整改要求**：对已知六项属性统一判断非 CON 属性损伤达阈值或吸取归 0 进入无助/昏迷并限制行动（未知属性手填卡保持手裁），补齐回归测试。
    - **`P15.8-M5`（`src/spells/cast.ts:220-224`、`src/chronicle/record.ts:142-143`）**：专注失败流失法术将 `e.targets = []` 且无 `e.results`，导致 `chronicle/record.ts:142` 的兜底分支误将失败施法记为 `outcome: "success"`。
      - **整改要求**：为专注失败设置结构化标记/结果，使编年史按 `outcome: "failure"` 记录并保留原 `b:${e.id}` 撤销去噪，补单测。
    - **`P15.8-M6`（`src/depth/concentration.ts:33-37`、`src/lab/actions.ts:116`）**：手填 NPC 圣武士专注检定错用 `WIS` 代替 `CHA`（与 `daily.ts:13` 冲突），且 `concentration.ts:37` 与 `actions.ts:116` 的 `score - abilityDrain` 缺少 `Math.max(0, ...)` 下限截断。
      - **整改要求**：复用统一职业施法属性映射（`paladin -> cha`）并对两处吸取计算补齐 `Math.max(0, ...)`，补单测。
    - **`P15.8-M7`（`src/spells/cast.ts:405-406,552-570`、`src/depth/rules.ts:54-57`）**：战斗中施放的 `death-ward` 被效果管理（`cancel`）提前解除后，`warded()` 仍按独立的 `survival.ward` 继续压制负向等级。
      - **整改要求**：将战斗 `survival.ward` 绑定原始法术事件/授予键，提前解除时同步失效、撤销解除时恢复，补单测。
  - **Low（6 项，非阻塞，建议顺手收口）**：
    - **`P15.8-L1`（`src/character/rules.ts:183`）**：高敏穿甲时将敏捷伤罚值应用在护甲最大敏捷上限之后（`Math.min(enc.cap, mod(score.dex)) - damagePenalty(bag, "dex")`），避免 DEX 伤被护甲上限吃掉。
    - **`P15.8-L2`（`src/models.ts:137`、`src/spells/cast.ts:414`、`src/depth/index.ts:61-70`、`src/character/sheet.ts:90-104`）**：`models.ts:137` 优先取 `base.creature?.level ?? base.battle?.level ?? 1`；`cast.ts:414` `restoration` 消 `enervation` 回升 `hp >= 0` 时清 `stable = false`；`depth/index.ts` 刷新 `death-ward` 补充当前场景非链接棋子；单卡 `rest()` 对齐 `requireDirector()` 并拒绝死亡角色。
    - **`P15.8-L3`（`src/depth/service.ts:41-43,93-104`）**：流血中角色在回合初持续伤害后的自动稳定失败 -1 HP 规则细化。
    - **`P15.8-L4`（`src/depth/party.ts:104-107`、`src/depth/rules.ts:82-85`）**：长期照料同步翻倍 8 小时属性伤恢复（`-2`）与非致命伤按小时恢复精度打磨。
    - **`P15.8-L5`（`src/lab/battle-ledger.ts:156-166`）**：非致命伤昏迷与非 HP 死亡同步解除擒抱关系。
    - **`P15.8-L6`（`src/depth/panel.ts:347-360`、`src/depth/health.ts:12-14`）**：编辑语言/感官时分离手动 `diehard` 标记与专长派生值，避免固化专长派生的 `diehard: true`。

---

### [已验收封板] v1.4.9 · P15.5-TableQoL 第二轮复审收口补丁
- **交付版本**：`v1.4.9`（基于 `8e0994c`；请用 `git diff 8e0994c..HEAD` 核验）
- **本轮补丁范围**：
  - `P15.5-R2-M1`（Medium）：`src/qol/reactions.ts` 将玩家端待确认移动与 GM `visibleMove` 确认改为按 `move.id` 索引的双有界短时集合（各保留最近 16 条 / 8 秒过期），按 `updateCombat` 本次消息携带的 `move.id` 配对而非读取易被后续移动覆盖的文档最新值；在 `canvasTearDown`、回合切换与 `deleteCombat` 时清空双侧缓冲；补齐 `move(A)→move(B)→ack(A)→ack(B)`、`ack(A)→ack(B)→move(A)`、文档已前移、容量上限 16、8 秒过期及切图/换回合/删战斗清缓冲全套回归；
  - `P15.5-R2-L1`（Low）：`src/economy/ledger.ts` 持久化早操最终 `phase: "done"` 时用独立副本提交，不在 `await persist(...)` 前原地改写内存 `e.phase`，故障注入复验保存被拒整批补偿与已落地确认丢失不误退；全清单与发布说明统一 `1.4.9`（兼容 `1.4.8` 及历史在线/离线包），新增 `RELEASE_NOTES_v1.4.9.md`。
- **验证结果**：
  - 独立门禁校验（自动调度官复跑）：`npm run validate:content` 通过（1,304 条），`npm test` 69 个测试文件、**2,526 项全部通过**（新增 9 项），`git ls-files resource` 为 0；
  - 开发侧完整构建：`VITEST_MAX_WORKERS=2 npm run package`（`tsc --noEmit`、三套构建、独立样板及三份 ZIP `unzip -tq`）全绿；Gemini 4 Neon 独立只读复核未报告新增重大问题。
- **审核结论**：**通过（P15.5-TableQoL 正式验收封板）**（`0 Critical / 0 High / 0 Medium / 1 非阻塞 Low 测试桩建议`，满足 `0 Critical / 0 High / 0 Medium` 门槛）
  - **独立门禁复跑（审查主管实测）**：基线 `8e0994c..57b0692`（22 文件，+208 / -61 行）；`npm run validate:content` 通过（1,304 条）、`npx tsc --noEmit` 通过、`npm test` 通过（69 文件 / 2,526 项）、`npm run build` 与 `npm run build:exporter` 通过；`git ls-files resource` 为 `0`。双子代理（`gpt-6.3-astra` 与 `gemini-4-neon`，均 `xhigh` + `long_context`）并行独立盲审，一致建议通过。
  - **逐项闭环核验**：
    - `P15.5-R2-M1`（Medium）：**已闭环**（`src/qol/reactions.ts:59-171` 改用 `pending`/`confirmed` 双 `Map` 按 `move.id` 独立配对，各限 16 条 / 8,000 ms TTL + 显式到期时间戳复核；经 `foundry.utils.flattenObject(data)` 从本次更新载荷提取 `visibleMove` 同时兼容点路径与嵌套对象，支持双向乱序交错、文档前移、重复确认去重、超限淘汰，并在 `canvasTearDown`/`combatTurnChange`/`deleteCombat`/回合切换/配置切换时完整清空双侧缓冲与定时器，零隐形敌人泄露、零阻塞）。
    - `P15.5-R2-L1`（Low）：**已闭环**（`src/economy/ledger.ts:471-501` 构造独立完成对象 `completed` 提交持久化，保持内存 `e.phase === "applying"`，保存被拒整批回滚与已落地丢回执不误退双分支均验证通过）。
    - **`1.4.9` 合规与版本**：`package.json`、`package-lock.json`、`public/system.json`、`exporter/module.json`、`src/exchange/contract.ts`（保留 `1.4.8` 及历史迁移白名单）、`RELEASE_NOTES_v1.4.9.md`、`tools/licenses.mjs` 全线一致且 `git ls-files resource` 为 `0`。
  - **非阻塞备注（Low × 1，不阻断封板）**：`tests/table-qol.test.mjs:373` `reactionFixture` 的 `flattenObject` 测试桩为恒等函数，后续可升级为递归展平桩并顺带覆盖嵌套 `{flags: {"pf1-reborn": {visibleMove}}}` 载荷（生产代码直接调用真实 Foundry `flattenObject` 本身已支持双格式）。

---

### [已复审 · 需返工] v1.4.8 · P15.5-TableQoL 独立审查收口补丁
- **交付版本**：`v1.4.8`（基于 `70774d3`；请用 `git diff 70774d3..HEAD` 核验）
- **本轮补丁范围**：
  - `P15.5-H1`（High）+ `P15.5-L2`/`L3`：鉴定申请仅提交无骰结构（拒绝带骰/非数组），由指定 GM 在 `turnWrite` 内独立掷 `1d20` 并按 `(seal, actorId, day)` 持久化受限密封凭据锁定同日重试（跨日放行、撤回揭晓不送重掷）；移除壳文档明文 `identifySkill`，重绘聊天卡回查历史成功徽章，仅最新有效 `reveal` 物品显示撤销按钮；
  - `P15.5-H2`（High）：引导移动 `candidates()` 排除秘密角色、隐藏原型与隐形参与者，共享公开 `entry.seen` 零泄露秘密威胁者 ID；
  - `P15.5-M1`（Medium）：公开非隐藏远程/施法在聊天卡与全自动双模式投影脱敏反应来源（暗骰与隐秘动作不发）；`projected()` 为玩家角色匿名投影私有借机消耗计数（撤销恢复），手动移动按指定 GM 确认的同一移动编号裁剪 `veil` 隐形敌；
  - `P15.5-M2`（Medium）：`actor.ts` `baseMax()` 与 `character()` 派生缓存键及过滤全面纳入 `g.identified`，翻转鉴定状态即时生效；
  - `P15.5-M3`（Medium）：早操最终 `persist` 不提前原地改写内存 `e.phase`，失败时重读受限账本区分未写成（整批补偿）与已确认成功（保留不误退）；
  - `P15.5-M4`（Medium）：早操 `suppressed()` 纳入目标已启用的规则型 Buff 被动加值比较；
  - `P15.5-M5`（Medium）：`preCreateActor`/`preCreateItem` 拦截非账本整卡复制与批量添入旧密封件，并将 `editor.ts` 顶层 `==system`/`-=system` 拦截覆盖全部 `gear`（含世界级装备）；
  - `P15.5-M6`（Medium）：随事件传递实际执行的攻击方案 ID/特效（分击取当次方案、合并多击取首击、显式方案丢失不误回退）；
  - `P15.5-L1`（Low）：早操本地存储读写双端改用 `TextEncoder` 按 256 KiB UTF-8 字节限额；全清单与发布说明统一 `1.4.8`（兼容 `1.4.7` 及历史在线/离线包），新增 `RELEASE_NOTES_v1.4.8.md`。
- **验证结果**：
  - 独立门禁校验（自动调度官复跑）：`npm run validate:content` 通过（1,304 条），`npm test` 69 个测试文件、**2,517 项全部通过**（新增 15 项），`git ls-files resource` 为 0；
  - 开发侧完整构建与隔离双端真机复验：`VITEST_MAX_WORKERS=2 npm run package`（`tsc --noEmit`、三套构建、独立样板及三份 ZIP `unzip -tq`）全绿；Foundry 14.360 双端真机验证 GM 重登同日不重掷/跨日可检定、整卡复制被拒、自动揭晓/成功徽章重绘与撤销、未激活第二方案自动与聊天双模式 `arrow/azure` 特效与匿名双端反应、以及五轮交替隐形/显形 10 次键盘移动均符合预期（另诚实记录一次切图后偶发现象待观察）；Gemini 4 Neon 独立增量复核未报新增重大问题。
- **审核结论**：**需返工**（`0 Critical / 0 High / 1 Medium / 1 Low`，未达到 `0 Critical / 0 High / 0 Medium` 封板门槛）
  - **独立门禁复跑（审查主管实测）**：基线 `70774d3..76686a0`（41 文件，+530 / -138 行）；`npm run validate:content` 通过（1,304 条）、`npx tsc --noEmit` 通过、`npm test` 通过（69 文件 / 2,517 项）、`npm run build` 与 `npm run build:exporter` 通过；`git ls-files resource` 为 `0`。双子代理（`gpt-6.3-astra` 与 `gemini-4-neon`，均 `xhigh` + `long_context`）并行独立盲审并经主审源码逐行裁决。
  - **历史问题核验**：
    - **`P15.5-H1`、`P15.5-H2`、`P15.5-M2`、`P15.5-M3`（功能）、`P15.5-M4`、`P15.5-M5`、`P15.5-M6`、`P15.5-L1`～`P15.5-L3` 与 `1.4.8` 合规**：均**已闭环**（玩家无骰申请 + 指定 GM `turnWrite` 内独立掷 `1d20` + 按 `(seal, actorId, day)` 持久化受限同日锁，重登保持、跨日放行、撤销不送重掷，壳文档移除 `identifySkill` 且兼容 1.4.7 旧壳，GM 聊天重绘历史徽章与精准撤销入口；引导移动 `entry.seen` 双向排除秘密/隐藏/隐形威胁者；`baseMax()`/`character()` 缓存键与过滤纳入 `g.identified`；早操最终写入失败重读服务端真实账本准确区分成功保留与整批补偿；`suppressed()` 纳入 `ruleBonuses(activeRules(a))`；整卡复制/批量密封与世界装备顶层 `==system`/`-=system` 全线拦截；分击/合并多击精准匹配实际 `schemeId` 且显式丢失不误回退；UTF-8 256 KiB 读写限额与 `1.4.8` 全清单一致）。
    - **`P15.5-M1`**：**部分闭环**（聊天/自动双模式公开脱敏反应信号与匿名私有借机计数已闭环，但连续手动移动存在单槽位覆盖竞态，见下 `P15.5-R2-M1`）。
  - **Medium（1 项，阻断封板）**：
    - **`P15.5-R2-M1`（`src/qol/reactions.ts:59-69,103-136`，关联 `P15.5-M1`）**：连续手动移动（如键盘方向键连走两格）时，玩家端单槽位 `manual` 缓冲与单一 `visibleMove` 值匹配会被后续移动覆盖，导致离开威胁格的有效提醒丢失。当发生 `moveToken(A，在威胁格) → moveToken(B，不在威胁格) → GM updateCombat(visibleMove=A) → GM updateCombat(visibleMove=B)`（或 `ack(A) → ack(B) → move(A)`）交错时，`manual.set(c, B)` 直接覆写掉尚未被确认的 `A`，随后 `ack(A)` 因 `pending.id === B !== A` 被丢弃，`ack(B)` 又不在威胁格，导致整段离开威胁格的移动完全零提醒。
      - **整改要求**：将玩家端待确认移动改为按 `move.id` 索引的有界短时集合（如最近 16 条 / 8 秒过期），同时用有界集合记录最近收到的 `visibleMove` 编号（避免连续确认早到时互覆），并在切图（`canvasTearDown`）、回合切换与战斗结束（`deleteCombat`）时清空对应缓冲；补充 `move(A) → move(B) → ack(A) → ack(B)` 与 `ack(A) → ack(B) → move(A)` 连续移动交错回归测试。
  - **Low（1 项，非阻塞，建议顺手收口）**：
    - **`P15.5-R2-L1`（`src/economy/ledger.ts:481-493`）**：持久化早操最终 `phase: "done"` 时使用独立副本对象提交，避免在 `await persist(...)` 前原地改写内存 `e.phase`（虽 `records()` 深拷贝已避免实际功能错误，改为不可变提交可完全对齐状态机不变量）。

---

### [已审 · 需返工] v1.4.7 · P15.5-TableQoL 跑团高性价比微增量 6 合 1
- **交付版本**：`v1.4.7`（基于 `0f4ee4a`；请用 `git diff 0f4ee4a..HEAD` 核验）
- **本轮开发任务范围（P15.5-TableQoL，明确不含阵型/编队集体移动）**：
  1. **一键「早操」多来源长效 Buff 预设（`src/qol/{routine-model,routine,routine-panel}.ts`、`public/routine.css`、`src/time/effects.ts`）**：补齐常见小时级/十分钟级早操长效 Buff 定时白名单；支持维护多套轻量早操预设（施法者 + `slot`/`wand`/`scroll` + 法术 + 目标列表，按本机世界与用户存储），执行前全量预检与同源压制提示，指定 GM 确认后原子串行扣位/充能并按 CL 挂全队战外定时 Buff（无缝衔接 P6-A 跳时到期），支持失败自动回滚与受限账本一键整批撤回；
  2. **HUD 槽位拖拽排序 & 悬停画布范围环（`src/hud/{gestures,dock,actions}.ts`、`public/hud.css`）**：四页签快捷格 HTML5 拖拽重排（按本机 + 角色偏好存顺序键、零写角色文档）与一键恢复默认；新增 `hudRangeRing` 客户端开关，悬停时仅在本机临时只读 PIXI 叠层绘制近战触及/死区双环、远程首档或法术距离圈（移出/关栏立即销毁释放，不探测或泄露隐藏敌人）；
  3. **未鉴定物品密封发放与「一键鉴定」流程（`src/qol/{identify,presentation}.ts`、`src/summaries.ts`、`src/content/{search,view}.ts`、`src/economy/*`、`src/chronicle/record.ts`）**：新增 `identified`/`unidentifiedName`/`identifyDC` 字段，真实数据密封存受限账本；普通玩家在三主题角色卡、库存、检索、商店、聊天卡与 `getActorSummary` 仅见外观名、重量与未鉴定标记（零泄露真名/真价/原图/魔法加值/配方）；玩家一键发起法术辨识或估价检定，GM 卡对比 DC 高亮成败（玩家卡无 DC/真名），支持手动或全自动达标「揭晓真容」与一键撤销重新盖雾，同步匿名接入 P15 编年史；
  4. **原创 32×32 内联 SVG 暗金光标（`public/fantasy-cursor.css`、`src/qol/appearance.ts`）**：三态（常规/可点击/禁用）原创极简内联 SVG 光标，限定系统组件作用域、零外链不污染宿主页面，接入 `fantasyCursor` 客户端开关与跨世界预设同步；
  5. **纯数据可视化特效绑定面板（`src/qol/{fx,fx-panel}.ts`、`src/integrations.ts`）**：在武器方案、法术/快搓能力及消耗品提供严格纯数据白名单 `fxPreset`（`style`/`color`/`asset`，零脚本防注入），随 `actionResolved` 通过既有 `fx` 只读通道按暗骰/隐藏裁剪广播，Sequencer 缺失时完全静默、第三方异常彻底隔离；
  6. **三档非阻塞反应/借机提醒开关（`src/qol/reactions.ts`、`src/lab/{movement,combat,battle}.ts`、`public/qol.css`）**：新增 `reactionAlert`（`off` / `highlight`［默认］ / `banner`），支持引导移动、鼠标拖动与键盘移动（按事件起止点判定修复动画中坐标延迟），对可见且有资格客户端非阻塞提醒、绝不弹出模态框锁死他人移动、隐藏威胁者零提醒。
- **明确非目标（不审作缺漏）**：不含阵型/编队集体移动；未安装真实 Sequencer/JB2A 与 MCP 外部插件（系统内只读摘要与事件通道已完整验证）；宿主 14.360 受限合集写入时的已知 `#handleUpdateDocuments` `_source` 玩家端控制台异常按既有安全边界未放宽权限或吞错。
- **关键文件与产出**：`src/qol/*`、`src/hud/gestures.ts`、`public/{fantasy-cursor,qol,routine}.css`、`src/preferences.ts`、`src/presets/settings.ts`、`src/integrations.ts`、`src/summaries.ts`、`src/time/effects.ts`、`src/lab/{movement,combat,battle,capacity}.ts`、`src/economy/{ledger,panel,trade,shop/*}.ts`、`tests/{table-qol,hud-gestures,fx-panel}.test.mjs`、`docs/p15.5-table-qol-acceptance.md`、`docs/p15.5-table-qol-deferred-issues.md`、`docs/USER_GUIDE{,.en}.md`、`RELEASE_NOTES_v1.4.7.md`。
- **重点审核焦点**：
  1. **未鉴定物品全链路防剧透与密封撤回**：核查 `identified===false` 时玩家从角色文档、三主题卡、库存、检索、商店、聊天卡、`getActorSummary` 与 P15 编年史均零泄露真名/真价/原图/DC/魔法加值/配方，未鉴定物品不可绕过穿戴/交易/制作/消耗，揭晓与撤销盖雾原子一致且不篡改原数据；
  2. **早操批次原子落账、故障补偿与整批撤回**：核查多来源（`slot`/`wand`/`scroll`）累计扣费、目标失败回滚、跳时后撤回不倒转世界时间也不重建已到期效果、受限账本权限隔离与防篡改；
  3. **范围环、反应提醒、特效与光标安全隔离**：核查 PIXI 范围环纯本机零广播零隐藏敌人泄露且移出/关闭即释放；反应提醒三档绝不阻塞移动且隐藏敌人零泄露；`fxPreset` 白名单防注入、暗骰裁剪与第三方异常隔离；`fantasy-cursor.css`/`qol.css`/`routine.css` 零外链严格作用域隔离、三主题零污染；
  4. **跨世界预设同步、性能与合规**：核查 `hudRangeRing`/`fantasyCursor`/`reactionAlert` 白名单同步与回滚（不含本机角色排序/早操角色 ID）；`1.4.7` 全清单/`RELEASE_NOTES_v1.4.7.md`/`contract.ts` 一致、`git ls-files resource` 为 0。
- **验证结果**：
  - 独立门禁校验（自动调度官复跑）：`npm run validate:content` 通过（1,304 条），`npm test` 69 个测试文件、**2,502 项全部通过**（新增 28 项），`git ls-files resource` 为 0；
  - 开发侧完整构建与隔离双端真机验收：`VITEST_MAX_WORKERS=2 npm run package`（`tsc --noEmit`、三套构建、独立样板与三份 ZIP `unzip -tq`）全绿；Foundry 14.360 中文 GM + 英文 PC 覆盖三主题完成全部 6 项真机闭环（早操 `0/7/4→2/6/3` 跳时 600s 与整批撤回、HUD 拖拽与范围环销毁、未鉴定密封/手动自动揭晓撤回与匿名编年史、三态暗金光标、特效订阅与撤回、引导/鼠标拖动/键盘移动反应提醒）及 20 级 600 物品每版 200 次性能对照（卡面 P95 6.8/6.8 ms、HUD P95 30.4/30.4 ms）；Gemini 4 Neon 多轮独审已闭环无新增确定问题。
- **审核结论**：**需返工**（`0 Critical / 2 High / 6 Medium / 3 Low`，未达到 `0 Critical / 0 High / 0 Medium` 封板门槛）
  - **独立门禁复跑（审查主管实测）**：基线 `0f4ee4a..4917a2d`（84 文件，+3,181 / -214 行）；`npm run validate:content` 通过（1,304 条）、`npx tsc --noEmit` 通过、`npm test` 通过（69 文件 / 2,502 项）、`npm run build` 与 `npm run build:exporter` 通过；`git ls-files resource` 为 `0`。双子代理（`gpt-6.3-astra` 与 `gemini-4-neon`，均 `xhigh` + `long_context`）并行独立盲审并经主审源码逐行裁决。
  - **已通过的核心防线**：未鉴定惰性壳文档及三主题角色卡/检索/`getActorSummary`/商店/编年史正常路径防剧透与受限账本 `ASSISTANT:"NONE"` 收紧；早操多来源累计扣费、个人法术/P10 治理、前缀回滚与跳时后整批撤回（不倒转世界时间）；HUD 四页签拖拽排序零写核心文档、本机只读 PIXI 范围环全路径释放；`fxPreset` 纯数据白名单、暗骰裁剪与第三方异常隔离；原创内联 SVG 暗金光标及 `fantasy-cursor.css`/`qol.css`/`routine.css` 零外链严格作用域隔离；新增面板全量 `esc()`/`textContent` 零 XSS；跨世界仅同步 3 个新偏好、`1.4.7` 全清单一致。
  - **High（2 项，阻断封板）**：
    - **`P15.5-H1`（`src/qol/identify.ts:81-118,134-140,188-193`）**：`settlement === "auto"` 模式下普通玩家可通过零工具重复点击或客户端伪造掷骰绕过未鉴定物品密封自动揭晓真容。`attempt()` 在玩家客户端执行 `new Roll("1d20").evaluate()` 并发送已求值结果，失败时既不更新 `modifiedTime` 也不在账本记录失败冷却，导致普通玩家只需连续点击「尝试鉴定」按钮（每次新消息 ID 绕过 `request` 去重），或在客户端预掷/伪造自然 20，即可直接触发 GM 端 `automaticReveal` 将真名/真价/原图/配方/加值全量揭晓。
      - **整改要求**：① 改为玩家仅发送无骰鉴定申请（`{actor, item, seal, revision}`），由指定 GM 客户端在 `turnWrite` 内独立执行 `new foundry.dice.Roll("1d20").evaluate({allowInteractive:false})` 并结算（同时移除玩家壳物品上的 `identifySkill` 明文，杜绝提前泄密凡物/魔法分类）；② 在受限账本持久化每次失败尝试（按 `(seal, actorId, Math.floor(game.time.worldTime / 86400))` 锁定同日重试或待 GM 放行），彻底封堵重复点击刷鉴定与伪造掷骰；补齐单测。
    - **`P15.5-H2`（`src/lab/movement.ts:104-112,144-161`、`src/qol/reactions.ts:13-23,66-73`）**：引导移动 `candidates()` 将未排除 `actor.system.secret` 与 `actor.prototypeToken?.hidden` 的威胁者 `token.id` 写入共享公开回合状态 `entry.seen`（Combat flag），导致普通玩家可从共享战斗数据中读出秘密威胁者身份。
      - **整改要求**：在 `movement.ts:104-112` 的 `candidates()` 中同步排除 `c.actor.system.secret || c.actor.prototypeToken?.hidden`，并确保写入共享 Combat flag 的 `entry.seen` 仅含可公开展示的威胁者（私有去重不写入共享态）；补充秘密角色/隐藏原型零写入共享回合状态的回归测试。
  - **Medium（6 项，阻断封板）**：
    - **`P15.5-M1`（`src/qol/reactions.ts:21-22,75-105`、`src/lab/cards.ts:96-105`、`src/lab/private-events.ts:18-55`）**：① 默认聊天结算卡统一设 `event.private = true`，被 `reactions.ts:76` 跳过导致远程攻击/施法反应提醒大面积失效；② 玩家端缺乏私有借机消耗与 `veil` 隐形投影，导致本轮已耗尽私有借机（如含额外元素伤害的武器）或面对未设 `token.hidden` 的 `veil` 隐形敌时，玩家端在 `moveToken` 中持续误报借机提醒。
      - **整改要求**：对公开非隐藏的远程攻击/施法提供脱敏反应触发信号，确保聊天/自动双模式均正常提醒且不泄公式/AC/HP/暗骰；在 `projected()` 中为非隐藏玩家角色保留匿名借机消耗计数（不泄目标与伤害），并对 `veil` 隐形敌补齐可见性裁剪避免玩家端误报，补齐双模式及隐形/耗尽借机测试。
    - **`P15.5-M2`（`src/character/actor.ts:27-35,63-77`）**：`baseMax()` 与 `character()` 角色派生缓存键均遗漏 `g.identified`（且 `baseMax()` 过滤未排除 `identified === false`），导致装备仅变更鉴定状态时命中旧缓存、加值未及时刷新。
      - **整改要求**：在 `baseMax()` 与 `character()` 缓存键及装备过滤中纳入 `g.identified`，补仅改 `identified` 刷新派生值单测。
    - **`P15.5-M3`（`src/economy/ledger.ts:456-475`）**：早操批次在 `await persist(doc, log)` 写入最终 `phase = "done"` 之前先原地改写了内存中的 `e.phase = "done"`；若最终 `persist` 抛错，catch 中 `e.phase === "applying"` 为假直接跳过自动补偿，导致消耗与效果全落盘但账本仍卡在 `applying`。
      - **整改要求**：`persist` 前不原地提前覆写 `e.phase`（或在 catch 中重读权威账本 `records(doc)`：持久态为 `done` 则收尾、仍为 `applying` 则执行 `undoInTurn(e.id)` 补偿、无法证明则抛 `Uncertain`），补最终 `done` 写入失败单测。
    - **`P15.5-M4`（`src/qol/routine.ts:72-82`）**：早操加值压制提示 `suppressed()` 仅比对穿戴装备与计时器，遗漏目标已启用的规则型 Buff（`activeRules` / `passiveBonuses`），导致如已有高士气 Buff 再施放 `heroism` 时漏报压制。
      - **整改要求**：将规则型 Buff 被动加值纳入 `suppressed()` 比较并补齐单测。
    - **`P15.5-M5`（`src/governance/guards.ts:108-114,155-164`、`src/character/editor.ts:121-126`）**：`preCreateActor` 未拒绝复制/创建携带旧 `seal`/`identified: false` 的非法密封占位物（导致整卡副本永久 `Conflict` 无法揭晓），且 `editor.ts:122` 对世界级装备（无 `parent`）漏拦顶层 `==system` / `-=system` 替换符。
      - **整改要求**：在 `preCreateActor`/`preCreateItem` 统一拦截非账本写入携带 `seal`/`identified: false`，并将 `editor.ts:122` 顶层 `==system`/`-=system` 拦截覆盖至全部 `gear`，补齐回归。
    - **`P15.5-M6`（`src/qol/presentation.ts:6-16`、`src/lab/volley.ts:133-142`、`src/hud/actions.ts:103-112`）**：`bindingFx()` 对攻击类动作硬编码读取当前激活方案 `selected(actor)?.fxPreset`，当通过 HUD/菜单执行非当前激活方案的独立攻击时播错特效。
      - **整改要求**：随结算事件传递实际执行的攻击方案 ID（或已校验的特效快照），使 `bindingFx()` 精准对应实际执行方案，补双方案单测。
  - **Low（3 项，非阻塞，建议顺手收口）**：
    - **`P15.5-L1`（`src/qol/routine-panel.ts:12,41-59,348-359`）**：256 KiB 早操存储上限改用 `TextEncoder` 在读写两端按 UTF-8 字节数统一执行。
    - **`P15.5-L2`（`src/qol/identify.ts:89-90,141-158,173-178`）**：`review()` 校验 `Array.isArray(m.rolls)`；自动揭晓重绘聊天卡时回查账本渲染历史结果徽章；「撤销鉴定」按钮仅在对应物品确实由末条未撤 `reveal` 记录揭晓时渲染。
    - **`P15.5-L3`（`src/qol/identify.ts:29,59`）**：配合 `P15.5-H1` 移除壳文档明文 `identifySkill`（避免提前暴露凡物 vs 魔法分类）。

---

### [已验收封板] v1.4.6 · P15-Chronicle 独立审查收口补丁
- **交付版本**：`v1.4.6`（基于 `44d0c07`；请用 `git diff 44d0c07..HEAD` 核验）
- **本轮补丁范围**：
  - `P15-H1`（High，防剧透加固）：`record.ts` `speech()` 扩展大小写无关系统卡类名识别、`data-visibility`（非 `"all"` 均标私密）、`secret`/`gm-only`/`gm-sensitive-data` 类名及未富化私密内联骰（`[[/gmr]]`/`[[/br]]`/`[[/sr]]`）防护，并对 1.4.5 旧自动记录按 GM-only 保守保留（原章标与手动便签不变）；
  - `P15-M1`（Medium）：`location()` 与无棋子 `actorName()` 校验 `ownership.default >= 2` 及全部非 GM 玩家可观察（缺权限表且无非 GM 时保守标 `secret: true`），杜绝私有场景与离场私有 NPC 泄露；
  - `P15-M2`（Medium）：`export.ts`/`panel.ts` 预览快照绑定全账摘要 + 选中行 + 实际渲染签名，并在删除入队后重验，任何范围外增删撤销或章标变更均拒绝过期下载/删除；
  - `P15-M3`（Medium）：为实际生效的战斗 `status`/`clear` 补齐语义投影（空清除不记、棋子显示名、隐藏目标隐私保护与按 `b:${e.id}` 自动撤销）；
  - `P15-L1`～`P15-L4`（Low）：CSV 统一 `\r\n?` 并逐行保护公式前缀、TXT 保留普通 `&`；`verify(p)` 覆盖助理 GM 且新建失败仅回收确认空包；失权自动移除按钮与关闭窗口；失败撤销待删 `ref` 重试补偿与整页删空回收；全清单与发布说明统一 `1.4.6`（兼容 `1.4.5` 及历史白名单），新增 `RELEASE_NOTES_v1.4.6.md`。
- **验证结果**：
  - 独立门禁校验（自动调度官复跑）：`npm run validate:content` 通过（1,304 条），`npm test` 66 个测试文件、**2,474 项全部通过**（新增 10 项），`git ls-files resource` 为 0；
  - 开发侧完整构建与隔离双端真机复验：`VITEST_MAX_WORKERS=2 npm run package`（`tsc --noEmit`、三套构建、独立样板与三份 ZIP `unzip -tq`）全绿；Foundry 14.360 中文 GM + 英文 PC 完成 7 类受限标记与 3 条未富化钩子私密排除、四格式双视角 8 份实下载逐字节一致、范围外变更拒绝旧下载/删除、状态施加/移除/撤销 `16→18→17`、备份清空索引归零后冷重载及旧 1.4.5 记录保守隔离实测；Gemini 4 Neon 复核与复查全通过。
- **审核结论**：**通过（P15-Chronicle 正式验收封板）**（`0 Critical / 0 High / 0 Medium / 0 Low`，满足 `0 Critical / 0 High / 0 Medium` 门槛）
  - **独立门禁复跑（审查主管实测）**：基线 `44d0c07..a7cb7de`（29 文件，+367 / -109 行）；`npm run validate:content` 通过（1,304 条）、`npx tsc --noEmit` 通过、`npm test` 通过（66 文件 / 2,474 项）、`npm run build` 与 `npm run build:exporter` 通过；`git ls-files resource` 为 `0`。双子代理（`gpt-6.3-astra` 与 `gemini-4-neon`，均 `xhigh` + `long_context`）并行独立盲审，一致零问题建议通过。
  - **逐项闭环核验**：
    - `P15-H1`（High）：**已闭环**（`src/chronicle/record.ts:31-54` 全面覆盖大小写无关系统卡类名、`data-visibility` 非 `"all"` 均标私密、三类受限类名及全部 Foundry 未富化私密内联骰；`src/chronicle/store.ts:83-107,118-166` 以 13 元组版本位区分新旧记录，将 1.4.5 旧自动记录保守归 GM-only 且保持原章标与便签可见性，追加/备份/删除新旧共存无降密）。
    - `P15-M1`（Medium）：**已闭环**（`src/chronicle/record.ts:14-29` `publicDocument()` 强制 `ownership.default >= 2` 与全部非 GM `OBSERVER`，缺权限表且无非 GM 玩家时 fail-closed 标私密，覆盖场景与离场角色）。
    - `P15-M2`（Medium）：**已闭环**（`src/chronicle/export.ts:179-184`、`panel.ts:284-299,505-547`、`service.ts:39-50`、`store.ts:145-164` 预览快照同时绑定全账 `revision = digest(rows)` 与 `signature = digest([selected, file])`，下载与删除入串行写队列后均重验全账摘要与内容）。
    - `P15-M3`（Medium）：**已闭环**（`src/chronicle/record.ts:94-124` 为实际生效的 `status`/`clear` 补齐语义投影，空清除不记、仅显示棋子名、隐藏目标标私密并按 `b:${e.id}` 自动撤销）。
    - `P15-L1`～`P15-L4`、联动改动与 `1.4.6` 合规：**已闭环**（CSV 多行统一 LF 并逐行保护公式前缀、TXT 保留 `&`；`fullGM()` 覆盖助理 GM 与新建失败安全回收空包、整页删空自动回收；失权移除按钮并关闭窗口；按世界 `WeakMap` 隔离的失败待删 `ref` 重试补偿；`src/lab/stamp.ts` 与 `src/prereq/records.ts` 复用 `digest` 无回归；`1.4.6` 全清单、`RELEASE_NOTES_v1.4.6.md`（含 1.4.5 升级警示）、`contract.ts` 与 `git ls-files resource` 为 `0` 全部一致）。

---

### [已审 · 需返工] v1.4.5 · P15-Chronicle 轻量跑团编年史与创作导出器（含「自动全量录入 GM 发言」开关）
- **交付版本**：`v1.4.5`（基于 `e1e9ce3`；请用 `git diff e1e9ce3..HEAD` 核验）
- **本轮开发任务范围（P15-Chronicle）**：
  1. **官方可关闭域与独立受限存储（`src/chronicle/{model,store,service,index}.ts`、`src/preferences.ts`）**：新增世界级可关闭域 `chronicle`（默认关闭，跨世界预设仅同步开关与 8 类分类偏好、严禁同步团史记录本身）；记录存入仅指定正式 GM 可读写的受限世界日志合集 `world.rebornchronicle`（`PLAYER`/`TRUSTED`/`ASSISTANT` 均为 `NONE`），每页最多 128 条紧凑结构化摘要（21 条实测 2,379 字节，约 113 字节/条），完全异步队列且异常隔离，绝不阻塞战斗/交易/移动/造物结算；
  2. **8 类细粒度采集、自动撤销去噪与防剧透（`src/chronicle/record.ts`、`src/lab/{battle,battle-ledger,cards,foundry,passage,volley}.ts`、`src/economy/{ledger,trade,shop/orders}.ts`、`src/prep/generate.ts`、`src/time/panel.ts`）**：覆盖战斗动作四档语义（`crit_success`/`success`/`failure`/`crit_failure`，零骰面/AC/HP 余额泄露）、小队切图/Region 转场/随机遭遇、跳时与休息、击倒与宝箱分赃、实体店与 P14 虚拟店买卖/回收、造物完成、**自动全量录入 GM 发言**（HTML 清洗纯文本、自动跳过系统卡/投骰卡/空消息、私聊/暗语/原生秘密块标 `secret: true`）及可选玩家 IC/表情；订阅战斗与经济撤销按关联 ID 自动剔除撤回项（即使停录后仍清理已录入的历史撤销项）；棋子记当时公开显示名 `token.name`，暗骰/隐藏棋子/秘密角色/秘密场景均从严标 `secret: true`；
  3. **章标/便签、三重分段筛选、双视角/双详略四格式导出与安全删除（`src/chronicle/{export,panel}.ts`、`public/chronicle.css`）**：三主题适配管理面板（仅指定正式 GM 可见），支持插入章标与公开/私密便签；支持游戏内时间、现实时间、章节任意组合筛选；支持公开（无剧透）/GM 完整双视角、逐动作流/精简战斗梗概双详略，导出 `.md`/`.txt`/`.json`/`.csv`（含 CSV 公式注入转义与预览变更防过期下载）；分段删除须二次确认并支持先下载完整备份，公开视角不误删私密记录。
- **明确非目标（不审作缺漏）**：不回填历史聊天、不追踪聊天后续编辑/删除；不自动识别公开台词里人为写出的剧透；非加密保险箱（完整宿主 GM 为信任边界）；按页删除非跨文档数据库事务；宿主 14.360 受限合集写入时的已知 `#handleUpdateDocuments` `_source` 玩家端控制台异常按既有安全边界未放宽权限或吞错。
- **关键文件与产出**：`src/chronicle/*`、`public/chronicle.css`、`src/preferences.ts`、`src/main.ts`、`src/lab/{battle,battle-ledger,cards,foundry,passage,volley}.ts`、`src/economy/{ledger,trade,shop/orders}.ts`、`src/prep/generate.ts`、`src/time/panel.ts`、`tests/chronicle.test.mjs`、`tests/chronicle-export.test.mjs`、`docs/p15-chronicle-acceptance.md`、`docs/p15-chronicle-deferred-issues.md`、`docs/USER_GUIDE.md`、`docs/USER_GUIDE.en.md`、`RELEASE_NOTES_v1.4.5.md`。
- **重点审核焦点**：
  1. **受限账本权限隔离与防剧透红线**：核查 `world.rebornchronicle` 权限始终收紧为 `NONE`（普通玩家无入口、无 `LIMITED`、收到撤销通知不查私账不弹误警）；暗骰/隐藏棋子/秘密角色/秘密场景/GM 私聊/暗语/原生秘密块全部标 `secret: true` 且在公开导出中零泄露；棋子不泄露后台隐藏原型名；战斗条目零骰面/AC/HP 余额泄露；
  2. **异步容错、8 类开关与撤销去噪状态机**：核查停录时新事件零写入、记录器抛错绝不阻塞战斗/经济/转场/时间/造物主链路；GM 发言与玩家 IC 过滤跳过系统结算卡/投骰卡/OOC/空消息；战斗（含全力攻击/击倒关联）与经济（含实体店/虚拟店/造物/分赃）撤销精准清理关联记录，且停录后仍不复活旧误操作；
  3. **导出安全、分段筛选与删除边界**：核查游戏时间/现实时间/章节筛选边界、精简战斗梗概聚合准确性、CSV 公式注入转义（`=`, `+`, `-`, `@`, `\t`, `\r` 及前导空白）、Markdown/面板 DOM 零 XSS 注入、`chronicle.css` 零外链严格作用域隔离、预览后追加记录拒绝过期下载/删除、分段删除二次确认且公开模式不误删私密记录；
  4. **跨世界预设边界与版本合规**：核查跨世界配置同步仅同步开关与分类偏好、绝不同步团史记录；`1.4.5` 全清单/`RELEASE_NOTES_v1.4.5.md`/`contract.ts` 一致、`git ls-files resource` 为 0。
- **验证结果**：
  - 独立门禁校验（自动调度官复跑）：`npm run validate:content` 通过（1,304 条），`npm test` 66 个测试文件、**2,464 项全部通过**（新增 23 项），`git ls-files resource` 为 0；
  - 开发侧完整构建与隔离双端真机验收：`VITEST_MAX_WORKERS=2 npm run package`（`tsc --noEmit`、三套构建、独立样板及三份 ZIP `unzip -tq`）全绿；Foundry 14.360 中文 GM + 英文 PC 三主题实测：GM 旁白/私聊/秘密块、玩家 IC/表情、暗骰/未命中撤销→重击击倒、切图/跳时休息、P14 虚拟购买与撤回、造物完成，21 条紧凑数据 2,379 字节，8 份四格式双视角实下载与预览逐字节一致，备份 24 条并公开按章删 2 条后冷重载 GM 22/公开 15，玩家零入口无权限；Gemini 4 Neon 复核提出的 8 项及玩家端撤销误警回归已修复并复核确认。
- **审核结论**：**需返工**（`0 Critical / 1 High / 3 Medium / 4 Low`，未达到 `0 Critical / 0 High / 0 Medium` 封板门槛）
  - **独立门禁复跑（审查主管实测）**：基线 `e1e9ce3..121e897`（48 文件，+2,071 / -55 行）；`npm run validate:content` 通过（1,304 条）、`npx tsc --noEmit` 通过、`npm test` 通过（66 文件 / 2,464 项）、`npm run build` 与 `npm run build:exporter` 通过；`git ls-files resource` 为 `0`。双子代理（`gpt-6.3-astra` 与 `gemini-4-neon`，均 `xhigh` + `long_context`）并行独立盲审并经主审源码逐行裁决。
  - **已通过的核心防线**：`world.rebornchronicle` 权限严格 `PLAYER`/`TRUSTED`/`ASSISTANT` 均 `NONE`、匿名页号不泄露剧情、普通玩家无入口且收到撤销不查私账不弹误警；独立异步 `serial()` 队列不占 `turnWrite` 主写锁、出错自恢复不卡死、停录零创建零写入且仍清理历史撤销项；棋子只记 `token.name` 不泄露原型名、战斗四档语义零骰面/AC/HP 余额泄露；`panel.ts` 零 `innerHTML`、`public/chronicle.css` 零外链严格作用域、三主题适配；跨世界预设仅同步 9 个开关绝不同步团史记录、`1.4.5` 全清单一致且零版权/私密泄露。
  - **High（1 项，阻断封板）**：
    - **`P15-H1`（`src/chronicle/record.ts:27-46`）**：`speech()` 漏检 Foundry 原生 `data-visibility`（`gm`/`owner`/`none`/`self` 等非 `"all"` 值）、受限类名（`gm-only`/`gm-sensitive-data` 及大小写变体如 `Secret`）以及未富化私密内联骰（`[[/gmr ...]]`、`[[/br ...]]`、`[[/sr ...]]`，在 `createChatMessage` 触发时 `m.isRoll===false` 且 `m.rolls.length===0`），导致 GM 公开聊天中夹带的隐藏剧透被标为 `secret: false` 直泄公开预览与四格式公开导出（双子代理独立命中）。
      - **整改要求**：① `record.ts:36-38` 卡片类名加 `/i`；② 秘密块检测扩展为 `class` 命中 `/(?:^|\s)(?:secret|gm-only|gm-sensitive-data)(?:\s|$)/i` **或**存在 `data-visibility` 属性且 `trim().toLowerCase()!=="all"`；③ 检测文本中的私密内联骰 `/\[\[\s*\/(?:gmr|gmroll|br|broll|blindroll|sr|selfroll)\b/i` 并置 `secret=true`（或跳过）；④ 补齐四类向量在公开/GM 双视角及四格式导出下的回归测试。
  - **Medium（3 项，阻断封板）**：
    - **`P15-M1`（`src/chronicle/record.ts:13-24`）**：`location()` 与无棋子 `actorName()` 缺少 `ownership.default >= 2` 校验，在尚无普通玩家账号（仅有 GM/助理 GM）或仅对单名玩家开放的定向授权下，因空真值将私有场景名与离场私有 NPC 原型名标为 `secret: false` 导致后续剧透泄露。
      - **整改要求**：对齐 `src/lab/passage.ts:26`，存在 `ownership` 时要求 `(ownership.default ?? 0) >= 2`（无 `ownership` 字段且无非 GM 玩家时保守标 `secret: true`），并要求全部非 GM 具备 `OBSERVER`；补「仅 GM 用户集 + `ownership:{default:0}` 场景/离场 NPC 必标 `secret: true`」回归测试。
    - **`P15-M2`（`src/chronicle/export.ts:3-5,27-30`、`src/chronicle/panel.ts:288-296,515-544`）**：预览快照仅比对 `JSON.stringify(selected)`，丢失挂在 `selected` 上的 `Symbol("chapterBreaks")`（决定战斗梗概切分边界）且未校验筛选范围外的全账变化；若预览后新增或删除范围外章标导致梗概条数改变，旧快照仍被放行下载/删除。
      - **整改要求**：预览快照同时绑定全账修订指纹（如 `digest(rows)` + 选中行/最终渲染校验），确保预览后任何新增、撤销、删除或章标变化均严格拒绝下载/删除旧快照并提示重新预览；补齐章标变化改变梗概与范围外追加后的快照失效测试。
    - **`P15-M3`（`src/chronicle/record.ts:108-115`、`src/lab/battle.ts:294-305`）**：战斗中状态施加（`status`）与解除（`clear`）事件仅写 `effect`/`removed`/`cancel` 而无 `results`，`record.ts:108-115` 既跳过无 `results` 目标、兜底分支又不包含 `status`/`clear`，导致战斗状态增删完全漏记。
      - **整改要求**：在 `record.ts:108-115` 为实际生效的 `status`（`e.effect`）与 `clear`（`e.removed?.length || e.cancel?.length`）补充简洁安全的语义投影（复用 `ref = b:${e.id}`、目标可见性 `secret` 判定与自动撤销），不泄露内部数值；补齐状态施加/解除/撤销单测。
  - **Low（4 项，非阻塞，建议顺手收口）**：
    - **`P15-L1`（`src/chronicle/export.ts:143,154-164`）**：`csvCell()` 规范化 `\r\n?` 为 `\n` 并对多行单元格内换行后紧跟公式引导符的行一并安全转义；纯文本 TXT 避免把普通 `&` 改写成 `&amp;`。
    - **`P15-L2`（`src/chronicle/store.ts:34-55`）**：`verify(p)` 用户权限循环改按 `role !== GAMEMASTER` 覆盖助理 GM；`open(true)` 建包后若 `configure()`/`verify()` 失败且合集为空则清理新建空合集。
    - **`P15-L3`（`src/chronicle/index.ts:11-13`）**：`renderJournalDirectory` 先检查 `authorize()`，权限丧失时移除局部重渲染残留的 `[data-open-chronicle]` 按钮。
    - **`P15-L4`（`src/chronicle/service.ts:98-105`、`src/chronicle/store.ts:104-139`）**：可选在内存中维护失败待删 `ref` 重试集合（下次读写/重连时幂等补偿）并对整页删空的空页做安全回收。

---

### [已验收封板] v1.4.4 · P14-VirtualShop 独立审查收口补丁
- **交付版本**：`v1.4.4`（基于 `390b317`；请用 `git diff 390b317..HEAD` 核验）
- **本轮补丁范围**：
  - `P14-M1`（Medium）：`catalog.ts`/`orders.ts` 缓存全部候选职业配方（不缓存治理结果），在货架列表、只读 `quoteVirtualShop` 与 GM 审批实时按 `class-${book}` P10 治理重选最低价合法绑定，禁用法师时自动切至合法替代绑定或全拦截；
  - `P14-M2`（Medium）：`economy/panel.ts`、`trade.ts`、`sheet.ts`、`editor.ts` 全面禁止向 `venue === "market"` 虚拟商人双向实体转交、钱款、库存管理及嵌入写入，严守商人 0 物品不变量；
  - `P14-M3`（Medium）：`governance/registry.ts` 提供轻量注册/注销订阅机制，`shop/browser.ts` 挂载订阅触发已开货架即时刷新并随 `signal.abort` 自动退订；
  - `P14-M4`（Medium）：`shopSchema` 新增单调递增 `version` 并纳入 `revision`（保留原 `cycle` 与 `probeLog` 不解锁重掷），彻底杜绝 `roll → gm → roll` 往返切换后历史旧单复活；
  - `P14-L1`～`P14-L6`（Low）与异构复核补强：跳过未激活/禁用扩展索引并全量逐包 `try/catch` 隔离坏索引；`inventoryBlocked` 对称覆盖 `virtualSold` 并补防裸 `flags`/命名空间覆写与凭证夹带额外字段；贸易品按钮去重、`lotEditor` `esc(key)`、可选链与特供 `sold` 校验、回收 CL 读取与扩展 `active` 校验、明确询货概率 `1–99%`；全清单与发布说明统一 `1.4.4`（兼容 `1.4.3` 及历史白名单），新增 `RELEASE_NOTES_v1.4.4.md`。
- **验证结果**：
  - 独立门禁校验（自动调度官复跑）：`npm run validate:content` 通过（1,304 条），`npm test` 64 个测试文件、**2,441 项全部通过**（新增 8 项），`git ls-files resource` 为 0；
  - 开发侧完整构建与隔离真机复验：`VITEST_MAX_WORKERS=2 npm run package`（`tsc --noEmit`、三套构建、独立样板与三份 ZIP `unzip -tq`）全绿；Foundry 14.360 中文 GM + 英文玩家真机完成禁 `class-wizard` 三重拦截、已开货架动态装卸扩展包 `0→1→0`、修订 `0→2→4→6` 原骰 86 保留且旧单冲突、新单 `500000→499000→500000 cp` 商人 0 件，以及销量已写/扣款中断后三种改写全拒并从流水恢复实测；Gemini 4 Neon 复核确认全部 10 项及追加补丁均闭环。
- **审核结论**：**通过（P14-VirtualShop 正式验收封板）**（`0 Critical / 0 High / 0 Medium / 2 非阻塞 Low 备注`，满足 `0 Critical / 0 High / 0 Medium` 门槛）
  - **独立门禁复跑（审查主管实测）**：基线 `390b317..0375964`（32 文件，+384 / -103 行）；`npm run validate:content` 通过（1,304 条）、`npx tsc --noEmit` 通过、`npm test` 通过（64 文件 / 2,441 项）、`npm run build` 与 `npm run build:exporter` 通过；`git ls-files resource` 为 `0`。双子代理（`gpt-6.3-astra` 与 `gemini-4-neon`，均 `xhigh` + `long_context`）并行独立盲审，一致建议通过。
  - **逐项闭环核验**：
    - `P14-M1`（Medium）：**已闭环**（`src/economy/shop/catalog.ts:28-54,116-139`、`orders.ts:45-85,147-154` 缓存全部候选职业配方并按 `class-${book}` 实时重选最低价合法绑定，`offer()` 严格校验完整 key，阻断旧职业 key 与手拼高价 key）。
    - `P14-M2`（Medium）：**已闭环**（`src/economy/panel.ts:119-121,312`、`trade.ts:49-65`、`sheet.ts:23-24,73-74,258-267`、`editor.ts:99-103`、`ledger.ts:114-116,413` 全链路阻断向 `venue==="market"` 虚拟商人实体转交、钱包、库存与嵌入物品写入，且 `shop`/`loot` 原流程零破坏）。
    - `P14-M3`（Medium）：**已闭环**（`src/governance/registry.ts:28-31,125,137`、`shop/browser.ts:57-61,400,413-417` 基于 `EventTarget` 实现异常隔离的装卸广播，窗口关闭经 `AbortSignal` 自动退订无泄漏）。
    - `P14-M4`（Medium）：**已闭环**（`src/economy/shop/config.ts:16-31`、`store.ts:23-56`、`orders.ts:56-60` 兼容旧店默认 `version: 0`，每次 `configure()` 单调递增并纳入 `revision` 摘要，保留原 `cycle` 与 `probeLog` 不解锁重掷，杜绝 `roll → gm → roll` 旧单复活）。
    - `P14-L1`～`P14-L6` 与 `1.4.4` 合规：**已闭环**（跳过未激活/禁用扩展索引并全量逐包隔离坏索引、中断期间全面拦截裸 `flags`/命名空间覆写与 `virtualSold` 篡改、贸易品按钮去重与 `esc(key)`、可选链/特供 `sold`/回收 CL 与扩展 `active` 校验、概率 `1–99%` 文档边界对齐、`1.4.4` 全清单/`RELEASE_NOTES_v1.4.4.md`/`contract.ts` 一致与 `git ls-files resource` 为 `0`）。
  - **非阻塞备注（Low × 2，留待后续按需打磨，不阻断封板）**：
    1. `src/economy/ledger.ts:77-81`：`internalStockWrite()` 可进一步收窄非 `flags` 业务字段白名单，仅保留必要宿主元数据。
    2. `src/economy/shop/catalog.ts:162-165`：若希望买卖两端 P10 判定完全对称，`resale()` 后续可对消耗品额外核验 `class-${product.recipe.book}`（当前处置存量物品无新增禁用资源、无套利且需指定 GM 审批，符合 P10 历史保留口径）。

---

### [已审 · 需返工] v1.4.3 · P14-VirtualShop 零物品复制的虚拟过滤器式城镇商店
- **交付版本**：`v1.4.3`（基于 `ac3e545`；请用 `git diff ac3e545..HEAD` 核验）
- **本轮开发任务范围（P14-VirtualShop）**：
  1. **零复制虚拟商店配置与 AoN 8 档聚落预设（`src/economy/shop/{config,store,catalog}.ts`、`src/content/crb2/{gear.ts,magic.json}`）**：不在商人 Actor 上复制嵌入物品（商人保持 0 嵌入物品，示例配置 415 字节）；内置 AoN 聚落表 7-36（`ID=844`，Thorp 50/500 gp 至 Metropolis 16,000/100,000 gp）与可微调类别、常驻规则、最大限价、最大 CL（补齐 93 件魔法装备 CL 核对）、售卖倍率、回收开关/折价/宝石商贸全价/单笔限额及少量限量特供 `specialStock`；动态索引现有 320 件 CRB 装备 + P10 动态扩展包装备 + 法术消耗品（魔药/卷轴/魔杖）；
  2. **询货防刷状态机、并发防超卖与 P4 可撤销账本（`src/economy/shop/orders.ts`、`src/economy/ledger.ts`、`pricing.ts`、`src/governance/guards.ts`）**：支持 `roll`（d100 默认 75%，掷骰前先写入待定、同进货周期锁定防刷、GM 刷新进货周期）与 `gm` 人工裁决模式；限量特供双端并发抢购串行化防超卖；所有买卖/回收以整数 `cp` 核算、仅指定在线 GM 落账并写入 P4 受限经济账本，支持未结账本保护（`ensureSettled`）与一键倒序撤销恢复钱款、背包物品与特供销量；严格服从 `economy`/`externalTrade` 只读报价边界及 P10 书目开关/Ban List（含先申请后禁用的审批拦截与 `createSetting`/`updateSetting`/`deleteSetting` 实时下架）；
  3. **三主题检索分页界面与只读报价 API（`src/economy/shop/{browser,panel}.ts`、`public/shop.css`、`src/integrations.ts`）**：顶部中英文毫秒级检索 + 类别/价格筛选 + 每页 12 行分页 + 零实例化只读物品详情弹窗 + 背包可售回收页签（排除预留/锁定品）；暴露异步只读 `api.v1.quoteVirtualShop`（遵守权限与 P10），完整保留既有 P4 实体商店与宝箱分赃零破坏。
- **明确非目标（不审作缺漏）**：不模拟有限商人钱包（双向记账沿用既有 P4 实体商店）；不自动随时间刷新进货周期；特供模板不移植脚本/任意标记；宿主 14.360 受限合集写入时的已知 `#handleUpdateDocuments` `_source` 玩家端控制台异常按既有安全边界未放宽权限或吞错。
- **关键文件与产出**：`src/economy/shop/*`、`public/shop.css`、`src/economy/{ledger,panel,pricing}.ts`、`src/content/crb2/{gear.ts,magic.json}`、`src/governance/{guards,registry}.ts`、`src/integrations.ts`、`tests/virtual-shop.test.mjs`、`docs/p14-virtual-shop-acceptance.md`、`docs/p14-virtual-shop-deferred-issues.md`、`docs/p4-integrations.md`、`docs/p7a-content-contract.md`、`RELEASE_NOTES_v1.4.3.md`。
- **重点审核焦点**：
  1. **零复制架构与 P4/P10 双重红线**：核查虚拟商店严格零嵌入物品复制、不破坏既有 P4 实体商店/宝箱分赃；`economy=false` 或 `externalTrade=true` 时只读报价、旧申请零落账；P10 书目开关与 Ban List 在列表、只读 API 与 GM 审批执行时三重硬拦截（含先申请后禁用、扩展包动态变更）；
  2. **询货防刷状态机、整数 `cp` 精度与并发防超卖**：核查 d100 询货先写待定防中断重刷与同周期锁定、高倍率防整数越界、常规/贸易品回收折价与单笔上限拦截、限量特供双端并发抢购仅成交 1 笔、以及已记销量扣款失败/已交付丢回执等故障注入下的 P4 一键倒序撤销一致性；
  3. **权限隔离、CSS 作用域与 XSS 防护**：核查普通玩家无法越权修改商店配置/刷周期/直接写账/窥探无观察权扩展条目；`public/shop.css` 零外链且作用域隔离；界面与只读详情零 XSS/原始 HTML 注入；
  4. **版本一致性与合规**：核查 8 档 AoN 聚落表数值（`ID=844`）与 93 件魔法装备 CL 准确性、`1.4.3` 全清单/`RELEASE_NOTES_v1.4.3.md`/`contract.ts` 一致、零 PI 专名泄露及 `git ls-files resource` 为 0。
- **验证结果**：
  - 独立门禁校验（自动调度官复跑）：`npm run validate:content` 通过（1,304 条），`npm test` 64 个测试文件、**2,433 项全部通过**（新增 19 项），`git ls-files resource` 为 0；
  - 开发侧完整构建与隔离真机验收：`VITEST_MAX_WORKERS=2 npm run package`（`tsc --noEmit`、三套构建、独立样板及三份 ZIP `unzip -tq`）全绿；Foundry 14.360 中文 GM + 英文玩家（抢购加第二名玩家）三主题实测：商人 0 物品、配置 415 字节、775 项检索中位 0.8 ms/P95 1.6 ms、常驻买卖/回收与撤回、d100 询货防刷与手裁、限量并发抢购仅成交 1 笔（755 cp）并倒序撤回、扩展包装备与卷轴、P10 先申请后禁用及只读退路全通过；Gemini 4 Neon 复核指出的 3 项（动态法术/缓存权限、高倍率越界、非标准模板）已修复并复核闭环。
- **审核结论**：**需返工**（`0 Critical / 0 High / 4 Medium / 6 Low`，未达到 `0 Critical / 0 High / 0 Medium` 封板门槛）
  - **独立门禁复跑（审查主管实测）**：基线 `ac3e545..98fa787`（42 文件，+1,992 / -170 行）；`npm run validate:content` 通过（1,304 条）、`npx tsc --noEmit` 通过、`npm test` 通过（64 文件 / 2,433 项）、`npm run build` 与 `npm run build:exporter` 通过；`git ls-files resource` 为 `0`。双子代理（`gpt-6.3-astra` 与 `gemini-4-neon`，均 `xhigh` + `long_context`）并行独立盲审并经主审源码逐行裁决。
  - **已通过的核心防线**：新建虚拟商店零嵌入物品、配置紧凑；`economy=false`/`externalTrade=true` 只读报价与写入口 `assertNative("trade")` 硬拦截；d100 先写 `"pending"` 防中断重刷状态机与同周期锁定；整数 `cp` 精度、高倍率防溢出、限量特供 `turnWrite` + `recheck` 并发防超卖与 P4 倒序撤销校验；`protectedPath`/`hasReceipts` 权限隔离与无权探测拦截；`public/shop.css` 零外链严格作用域、全链路零 XSS；AoN 聚落表 7-36（`ID=844`）8 档与 93 件魔法装备 CL 实核准确、`1.4.3` 全清单一致且零 PI 泄露。
  - **Medium（4 项，阻断封板）**：
    - **`P14-M1`（`src/economy/shop/catalog.ts:28-48,103-111`、`src/economy/shop/orders.ts:46-59`）**：法术消耗品（魔药/卷轴/魔杖）未校验所选职业绑定 `class-${book}` 的 P10 治理。`devicesFor()` 仅按最低成本选出职业 `book` 并缓存，`offer()` 仅检查法术本体可用性；若某职业（如 `class-wizard`）被单条禁用或所属书目关闭，而法术本身仍允许时，列表、公开报价与 GM 审批仍会出售该被禁职业的配方。
      - **整改要求**：`devicesFor()` 缓存全部候选职业配方（不缓存治理结果），在列出与 `offer()` 报价/审批时按当前 `check` 实时过滤仅保留 `class-${book}` 为 `"allowed"` 的绑定并取其中最低成本配方；补充禁用 `class-wizard` 时的列表/报价/审批三重拦截回归测试。
    - **`P14-M2`（`src/economy/panel.ts:119-134`、`src/economy/trade.ts:49-58`）**：原 P4 通用转交与实体交易流程未排除虚拟商人（`venue === "market"`）。`deal()` 的接收方候选 `actors(a => a !== from && !a.system.bond)` 仍包含虚拟商人，且 `transfer()`/`pay()` 未拦截 `venue === "market"`，GM 误选即可向虚拟商人写入实体物品或钱款，破坏“虚拟商人零嵌入物品”不变量。
      - **整改要求**：在 `src/economy/panel.ts:121` 过滤 `a.system.venue !== "market"`，并在 `src/economy/trade.ts` 的 `transfer()`/`pay()` 与库存管理写入层明确拒绝 `venue === "market"`，补齐回归测试。
    - **`P14-M3`（`src/governance/registry.ts:110-136`、`src/economy/shop/browser.ts:398-415`）**：动态注册或注销 P10 扩展包时，已打开的城镇商店窗口不会主动刷新。`browser.ts` 监听了文档与设置钩子，但未订阅 `registry.ts` 的注册表变更回调，导致动态装卸扩展包后已开货架仍停留在旧商品列表。
      - **整改要求**：在 `registry.ts` 提供轻量变更订阅/通知机制，`browser.ts` 挂载时订阅并随 `signal.abort` 退订触发 `refresh()`，补齐动态注册/注销扩展包自动刷新货架的回归测试。
    - **`P14-M4`（`src/economy/shop/config.ts`、`src/economy/shop/store.ts:42-55`、`src/economy/shop/orders.ts:56-59`）**：询货模式往返切换（`roll → gm → roll`）后，历史未成交申请可因摘要相同重新生效。`configure()` 保留 `cycle` 且 `revision` 仅为配置内容纯哈希，恢复原配置参数后旧私聊申请与新 `revision` 重新匹配。
      - **整改要求**：在 `shopSchema` 增加单调递增整数字段 `version`（默认 `0`），每次 `configure()` 写入时递增 `version` 并纳入 `revision` 摘要计算（保持原 `cycle` 与 `probeLog` 不重置防重掷），补齐 `roll → gm → roll` 后旧申请永久失效的回归测试。
  - **Low（6 项，非阻塞，建议顺手收口）**：
    - **`P14-L1`（`src/economy/shop/catalog.ts:51-59`）**：`loadGearIndexes()` 先跳过未激活或 P10 非 `"allowed"` 的扩展包，全量加载（`!key`）逐包 `try/catch` 隔离损坏索引，防止单个坏扩展包拖垮整店（指定 `key` 保持 fail-closed）。
    - **`P14-L2`（`src/character/sheet.ts:248-256`、`src/economy/ledger.ts:68-74,165`）**：挂起锁 `inventoryBlocked` 对称覆盖 `flags.pf1-reborn.virtualSold` 并补内部写证明校验。
    - **`P14-L3`（`src/economy/shop/panel.ts:65-66,137-148`）**：`renderGearSheet` 贸易品按钮加幂等去重检查；`lotEditor` 的 `name="count:${esc(key)}"`/`cost:${esc(key)}` 统一转义。
    - **`P14-L4`（`src/economy/shop/catalog.ts:94,154`、`src/economy/shop/store.ts:40-43`）**：`item.system.house?.entries?.length` 可选链防御；`configure()` 同步校验新增特供的 `sold`；回收详情 `cl` 回退读取内置/扩展魔法装备 CL。
    - **`P14-L5`（`src/economy/shop/catalog.ts:144`）**：回收校验与出售同口径核验外部 `sourcePack` 模块 `active` 状态。
    - **`P14-L6`（`src/economy/shop/config.ts:21`、`src/economy/shop/panel.ts:98`）**：确认询货概率是否需开放 `0`/`100` 边界（或在文档明确说明 `1–99` 范围）。

---

### [已验收封板] v1.4.2 · P13-PrereqAudit 第二轮复审收口补丁
- **交付版本**：`v1.4.2`（基于 `fb8b541`；请用 `git diff fb8b541..HEAD` 核验）
- **本轮补丁范围**：
  - `P13-R2-M1`（Medium）：`guards.ts`/`changes.ts`/`admission.ts`/`context.ts` 从父层合并前输入按 `_id` 展开并逐行应用 `-=`/`==` 操作符与点路径，区分稀疏差分（`Token`/`ActorDelta`）与整条角色物品替换，对齐 Foundry 14.360 原生 `BooleanField` 语义（`1`/`"true"`/`null`/缺省为真，`0`/`""`/`"false"`/`"0"`/`"1"` 为假），以同批更新后最终生效嵌入式专长集合传入 `context()` 判定（同步闭环 Gemini 4 Neon 复查指出的冲突操作符、ID 更改、集合清空与布尔边界），升级测试桩并补齐正反回归；
  - `P13-R2-L1`（Low）：`wizard.ts` `revert()` 将读取与计算 `prereqApproval` 移入 `turnWrite`（`guard()` 之后），消除与 `markFinding("revoke")` 的并发回写窗口；
  - `P13-R2-L2`（Low）：`ledger.ts` `auditRecord()` 于 `book(true)` 建包后再次调用 `restrictAssistant()` 复核 `ASSISTANT: "NONE"`，收紧失败拒写；
  - `P13-R2-L3`（Low）：批量更新需要物品特批时要求逐项办理，绝不把物品特批凭据落到 `Actor` 旗标；全清单与发布说明统一 `1.4.2`（兼容 `1.4.1` 及历史迁移包），新增 `RELEASE_NOTES_v1.4.2.md`。
- **验证结果**：
  - 独立门禁校验（自动调度官复跑）：`npm run validate:content` 通过（1,304 条），`npm test` 63 个测试文件、**2,414 项全部通过**（新增 12 项），`git ls-files resource` 为 0；
  - 开发侧完整构建与隔离真机复验：`VITEST_MAX_WORKERS=2 npm run package`（`tsc --noEmit`、三套构建、独立样板及三份 ZIP `unzip -tq`）全绿；Foundry 14.360 真实文档四路更新前钩子与角色批量写入实测（删键/替换/空值/`1`/省略 `enabled` 拦截，仅改文案放行；同批停用 `dodge`+启用 `mobility` 被拒、合法同启成功；升级→撤级凭据 `1→0`、`ASSISTANT=NONE`；三主题派生/开卡/HUD/攻击预览 CDP 0 触发、主动审卡正对照 1 次）；Gemini 4 Neon 复核确认闭环。
- **审核结论**：**通过（P13-PrereqAudit 正式验收封板）**（`0 Critical / 0 High / 0 Medium / 2 非阻塞 Low 备注`，满足 `0 Critical / 0 High / 0 Medium` 门槛）
  - **独立门禁复跑（审查主管实测）**：基线 `fb8b541..9eaad47`（26 文件，+339 / -79 行）；`npm run validate:content` 通过（1,304 条）、`npx tsc --noEmit` 通过、`npm test` 通过（63 文件 / 2,414 项）、`npm run build` 与 `npm run build:exporter` 通过；`git ls-files resource` 为 `0`。双子代理（`gpt-6.3-astra` 与 `gemini-4-neon`，均 `xhigh` + `long_context`）并行独立盲审并经主审源码逐行复核确认。
  - **逐项闭环核验**：
    - `P13-R2-M1`（Medium）：**已闭环**（`src/governance/guards.ts:29-105,144-183`、`src/prereq/context.ts:32-45`、`src/prereq/admission.ts:60-91` 从父层合并前输入按 `_id` 展开并应用 `-=`/`==` 操作符与点路径，区分稀疏差分与整条替换，完整对齐 Foundry v14 `BooleanField` 语义并传入更新后最终生效嵌入式专长集判定，覆盖删键/替换/空值/`1`/`"true"`/省略 `enabled`/清空集合/重复或更改 `_id`/非法载荷与三路同批启停依赖，零绕过）。
    - `P13-R2-L1`（Low）：**已闭环**（`src/character/actor.ts:89-96`、`src/character/wizard.ts:205-221` 在 `turnWrite` 单写者锁内 `guard()` 后读取与计算 `prereqApproval`，彻底消除并发回写窗口）。
    - `P13-R2-L2`（Low）：**已闭环**（`src/economy/ledger.ts:298-324`、`tests/economy.test.mjs:184-215` 建包后再次执行 `restrictAssistant()` 复核 `ASSISTANT: "NONE"`，失败拒写）。
    - `P13-R2-L3`（Low）：**已闭环**（`src/governance/changes.ts:9`、`guards.ts:35-53`、`admission.ts:69-73` 拒绝批量嵌入式物品特批写入 `Actor` 旗标，不影响正常 `wizard` 与单条 `Item` 特批）。
    - **平时 0 触发铁律与 `1.4.2` 合规**：未向日常派生/开卡/HUD/战斗预览引入前置或审卡调用；`1.4.2` 全清单、`RELEASE_NOTES_v1.4.2.md`、`contract.ts`（兼容 `1.4.1` 及历史格式）、`tools/licenses.mjs` 一致且 `git ls-files resource` 为 `0`。
  - **非阻塞备注（Low × 2，不阻断封板）**：
    1. `src/governance/guards.ts:97`：`operation(record, "enabled")` 可提前到 `if (full && ...)` 之前，使稀疏行同字段混用 `"-=enabled"` 与 `"enabled"` 时也统一抛冲突错（当前与宿主 `mergeObject` 键序求值完全一致，无绕过）。
    2. `src/economy/ledger.ts:320-324`：`restrictedBook(false)` 读路径后续可在 `await book(false)` 返回后再复核一次 `restrictAssistant()` 以进一步收窄极窄并发窗口。

---

### [已复审 · 需返工] v1.4.1 · P13-PrereqAudit 独立审查收口补丁
- **交付版本**：`v1.4.1`（基于 `8e05503`；请用 `git diff 8e05503..HEAD` 核验）
- **本轮补丁范围**：
  - `P13-H1`（High）：`audit.ts` 将角色自身 `a.system.creature` 纳入 P10 来源检查（关书/单条与整书禁令/缺包），消除 `sources` 绿灯漏报；
  - `P13-M1`（Medium）：`prereqApproval` 凭据绑定并校验 `actor.uuid`（复制角色后不生效，`readReceipt` 校验归属），`wizard.ts` `revert()` 完整还原升级前凭据（且不恢复此前已撤销的旧批准），`markFinding("revoke")` 同步清理对应文档 `prereqApproval`；
  - `P13-M2`（Medium）：`guards.ts` 在 `preUpdateItem`/`preUpdateActor`/`preUpdateToken`/`preUpdateActorDelta` 四条路径拦截 `strict` 模式下停用条目重新启用（`enabled: false -> true`）；
  - `P13-M3`（Medium）：`check.ts` 补齐游侠 3 级 `endurance`、7 级 `woodlandStride`、术士 1 级 `eschewMaterials` 及半精灵（`elf`/`human`）/半兽人（`human`）种族等效资格（保留原种族展示）；
  - `P13-M4`（Medium）：仅对 `Craft Magic Arms and Armor` / `Craft Wondrous Item` 在满足 `masterCraftsman` + 达标 Craft/Profession 级数时将 CL 转为黄色人工核对；
  - `P13-M5`（Medium）：`selector.ts` `draw()` 在发生任意 `selectedIndex` 重置时重跑 `current()` 直至稳定（带迭代上限）；
  - `P13-M6`（Medium）：`audit.ts` `sources/disabled` 的 `evidence` 纳入实际命中的结构化治理原因，切换原因重新提示；
  - `P13-M7`（Medium）：对无 `contentId` 或 `ruleFor(id) === undefined` 的自定义 `feat` 输出黄色人工核对（显式 `{}` 与非专长不误报）；
  - `P13-L1`～`P13-L5`（Low）：`preCreateToken` 补顶层 `flags` 检查与 `hasReceipts` 改用 `flattenObject`、`auditRecord` 收紧旧世界 `ASSISTANT: "NONE"`、`greaterPenetratingStrike` 补熟练提示与 `race`/`features` 去重、`editor.ts` `itemRules` 附加接入 `admit()`、暗金/简约主题 `locate()` 展开内部 `skills`/`features` 子区；版本统一 `1.4.1`（兼容 `1.4.0` 与历史迁移包），新增 `RELEASE_NOTES_v1.4.1.md`。
- **验证结果**：
  - 独立门禁校验（自动调度官复跑）：`npm run validate:content` 通过（1,304 条），`npm test` 63 个测试文件、**2,402 项全部通过**（新增 15 项），`git ls-files resource` 为 0；
  - 开发侧完整构建与隔离真机复验：`VITEST_MAX_WORKERS=2 npm run package`（`tsc --noEmit`、三套构建、独立样板及三份 ZIP `unzip -tq`）全绿；Foundry 14.360 隔离空世界完成特批建卡→升级→撤级（1→2→1）、复制卡特批 0/红 1、撤销清除凭据、房规特批附加、严控拒重启用、双选框级联清空、简约定位与 CDP 三主题派生/开卡/HUD/攻击预览 0 触发（主动查卡正对照 1 次）复验；Gemini 4 Neon 复核确认 13 项全部闭环。
- **审核结论**：**需返工**（`0 Critical / 0 High / 1 Medium / 3 Low`，未达到 `0 Critical / 0 High / 0 Medium` 封板门槛）
  - **独立门禁复跑（审查主管实测）**：基线 `8e05503..3550551`（35 文件，+494 / -108 行）；`npm run validate:content` 通过（1,304 条）、`npx tsc --noEmit` 通过、`npm test` 通过（63 文件 / 2,402 项）、`npm run build` 与 `npm run build:exporter` 通过；`git ls-files resource` 为 `0`。双子代理（`gpt-6.3-astra` 与 `gemini-4-neon`，均 `xhigh` + `long_context`）并行独立盲审并经主审源码逐行裁决。
  - **历史问题核验**：
    - **`P13-H1`、`P13-M1`、`P13-M3`、`P13-M4`、`P13-M5`、`P13-M6`、`P13-M7`、`P13-L1`～`P13-L5`**：均**已闭环**（角色自身 `s.creature` 纳入 `inspect()`；`prereqApproval` 预分配真实 `Actor.${rebornActorId}` 与 `{actor,ref}` 双重绑定，安全过滤 1.4.0 旧格式不崩溃，`readReceipt` 严格校验归属，`revert()` 按 `grantRef` 精准回退且不复活已撤销旧批准，`revoke` 精准清理对应文档旗标；游侠 3/7 级、术士 1 级固定奖励、半精灵/半兽人种族等效、`craftArms`/`craftWondrous` 限定 `masterCraftsman` 替代资格含动态子技能 `craft:*`/`profession:*`；`selector.ts` 级联清空重算；`sources/disabled` 结构化治理原因指纹；自定义未知专长黄色提示；平时 0 触发铁律与 `1.4.1` 全清单一致）。
    - **`P13-M2`**：**部分闭环**（显式 `{system:{enabled:true}}` 拦截已生效，但仍存在操作符/默认真值绕过与批量投影旧快照缺陷，见下 `P13-R2-M1`）。
  - **Medium（1 项，阻断封板）**：
    - **`P13-R2-M1`（`src/governance/guards.ts:27-40,82-126`、`src/prereq/admission.ts:60-67`、`src/prereq/context.ts:30-36`）**：`P13-M2` 停用条目重启用拦截存在两类同源缺口：
      1. **操作符/默认真值/数组点路径绕过**：`enabledId()`（第 28 行）严格判断 `after?.enabled === true`，且 `incoming()`（第 30–40 行）未对 `after.items` 元素执行 `expandObject` / `project` 投影。`strict` 模式下执行 `item.update({"system.-=enabled": null})`、`"==system": {contentId}`、`"system.enabled": null` / `1`，或通过 `Actor`/`Token`/`ActorDelta` 传入 `{items: [{_id, "system.enabled": true}]}` / `{items: [{_id, system: {"-=enabled": null}}]}` 或 `Actor.update` 全量替换 `items` 时省略 `enabled`，Foundry `BooleanField({initial: true})` 与运行时 `enabled !== false` 均将其恢复启用，绕过严控拦截。
      2. **批量更新资格上下文仍用更新前快照**：`preUpdateActor`/`preUpdateToken`/`preUpdateActorDelta` 调用 `guardAddition()` 时，`context(actor, build)` 仍从更新前的 `actor.items` 收集生效专长，导致同批更新“停用 `dodge` 同时启用 `mobility`”被误放行（或同批同时启用两者被误拒）。
      - **整改要求**：① 将 `enabledId(before, after)` 收紧为 `before?.enabled === false && after?.enabled !== false`；② 在 `incoming()` 对 `after.items` 按项执行 `expandObject` 并按 `_id` 合并投影到完整物品快照（区分稀疏更新 `preUpdateToken`/`preUpdateActorDelta` 与全量替换 `preUpdateActor`：仅修改 `name`/`summary` 时保留 `enabled: false` 不误报，删键/`==system`/`null`/`1`/省略 `enabled` 均准确拦截）；③ 将更新后投影出的生效嵌入式专长集合（`enabled !== false`）传入 `context()`，使批量同停同启按更新后最终状态判定；④ 在 `tests/prereq-audit.test.mjs` 升级测试桩支持 `-=`/`==` 与点路径展开并补齐上述正反回归。
  - **Low（3 项，非阻塞，建议顺手收口）**：
    - **`P13-R2-L1`（`src/character/wizard.ts:206-222`）**：将 `revert()` 读取与计算 `prereqApproval` 还原对象的逻辑移入 `turnWrite`（`guard(actor, before)` 之后），消除与 `markFinding("revoke")` 的并发回写窗口。
    - **`P13-R2-L2`（`src/economy/ledger.ts:194-204,298-319`）**：在 `auditRecord()` 于 `book(true)` 首次建包后再次调用 `restrictAssistant()` 复核 `ASSISTANT: "NONE"`，与 `combatPrivate()` 保持一致。
    - **`P13-R2-L3`（`src/governance/guards.ts:91-94`、`src/prereq/admission.ts:77-85`）**：若 `preUpdateActor` 批量更新的待特批项来源于嵌入式物品（非 `system.build`），避免把 Item 级特批写入 `Actor` 旗标导致与 `audit.ts:91` 落点不一致（可直接拒绝批量嵌入特批引导走单条 Item 流程，或落入对应 Item）。

---

### [已审 · 需返工] v1.4.0 · P13-PrereqAudit 按时点触发声明式前置关联 + KM/WotR 式升级筛选 + 玩家一键查卡 / GM 批量审卡
- **交付版本**：`v1.4.0`（基于 `48704fe` / `v1.3.4`；请用 `git diff 48704fe..HEAD` 核验）
- **本轮开发任务范围（P13-PrereqAudit）**：
  1. **轻量白名单声明式前置 Schema 与 176 项 CRB 专长 AoN 核对（`src/prereq/schema.ts`、`src/content/catalog.ts`、`src/content/crb1/feats-{a,b}.json`、`tools/validate-content.mjs`、`src/governance/registry.ts`）**：扩展可选 `prerequisites`（`abilities`/`bab`/`level`/`casterLevel`/`race`/`classLevel`/`skillRank`/`feats`(`all`/`anyOf`)/`features`/`proficiency`/`manualNote`），严格零任意脚本并在 `validate:content` 强校验引用存在性与无环 DAG；176 项 CRB 专长逐条核对 AoN（47 项无前置、123 项含客观条件、6 项仅人工、23 项含人工说明、127 条依赖边），原有字段完全保留；
  2. **平时 0 触发铁律与 KM/WotR 式建卡/升级/合集筛选（`src/prereq/{context,check,selector,admission}.ts`、`src/character/{wizard,drop,actor,rules,keys}.ts`、`src/preferences.ts`、`src/presets/settings.ts`）**：严禁进入 `prepareDerivedData()`、常规开卡重绘、HUD 刷新或战斗预览（CDP 实测 26 次开卡与预览 0 调用）；在建卡/升级与角色卡内合集检索提供「仅显示当前满足前置」过滤、灰显标红具体缺口与前置依赖链展开；新增世界级 `soft`（默认软提示）/ `strict`（严控拦截 + 指定 GM 带理由特批）模式并接入跨世界预设同步；
  3. **三主题单卡查卡 + 指定 GM 全队批量审卡与私密豁免账本（`src/prereq/{audit,records,panel}.ts`、`src/economy/ledger.ts`、`src/governance/guards.ts`）**：PC 顶栏「一键查卡」（适配 `fantasy`/`classic`/`legacy`，玩家仅限自有可见卡）与角色目录顶栏「全队一键审卡」（仅指定 GM 可见）；红/黄/绿分级检测（客观前置失效、P10 禁令/关书、装备槽位超限、技能点/级数/准备位/负重超载、GM 覆写与特批提醒、缺包历史降级、人工前置、余量提醒）与一键高亮定位；指定 GM 可对特定问题写私密理由豁免（存入受限账本、玩家不可见私密理由）并随时撤销。
- **明确非目标（不审作缺漏）**：仅判定当前角色/升级草稿，不回溯历史逐级物品/房规；不自动删除或停用既有条目；不自动猜判武器/学派对应或叙事条件；宿主 14.360 受限合集写入时的已知 `#handleUpdateDocuments` `_source` 控制台异常按既有安全边界未放松权限或吞错。
- **关键文件与产出**：`src/prereq/*`、`src/character/{actor,drop,keys,rules,wizard}.ts`、`src/content/catalog.ts`、`src/content/crb1/feats-{a,b}.json`、`tools/validate-content.mjs`、`src/governance/{guards,index,registry}.ts`、`src/economy/ledger.ts`、`src/preferences.ts`、`src/presets/settings.ts`、`tests/prereq-audit.test.mjs`、`docs/p13-prereq-audit-acceptance.md`、`docs/p13-prereq-audit-deferred-issues.md`、`docs/p7a-content-contract.md`、`RELEASE_NOTES_v1.4.0.md`。
- **重点审核焦点**：
  1. **平时 0 触发铁律与性能隔离**：确认 `prepareDerivedData()`、常规角色卡渲染、HUD 刷新与战斗预览路径零调用前置计算或查卡函数，仅在建卡/升级选单、拖放添加与主动点击查卡/审卡时按需执行；
  2. **前置规则与 DAG/AoN 正确性**：核查 `schema.ts`/`validate-content.mjs`/`registry.ts` 白名单结构严防任意代码或循环依赖（含 `anyOf` 环检测与跨模块引用限制），抽核 CRB 专长 `prerequisites` 对照 AoN 准确性与 `manualNote` 诚实标注、零 PI 专名泄露；
  3. **权限隔离、严控防绕过与私密理由保护**：核查普通玩家无法越权查他人卡或秘密角色、看不到 GM 私有覆写/豁免理由（且文档不泄露私密理由）；`strict` 模式下拖放/建卡/升级/前置文档钩子拦截普通玩家、防创建时伪造/携入审阅标记，指定 GM 特批与豁免撤销走受控校验与审计；
  4. **审卡红/黄/绿零误报与跨世界同步/版本合规**：核查装备槽位、技能点/动态子技能去重、准备容量、负重、Token/Delta 选择、审阅证据稳定性、`soft`/`strict` 跨世界同步回滚、UI 零 XSS 注入、`1.4.0` 全清单与 `resource/` 零跟踪。
- **验证结果**：
  - 独立门禁校验（自动调度官复跑）：`npm run validate:content` 通过（1,304 条），`npm test` 63 个测试文件、**2,387 项全部通过**（新增 14 项），`git ls-files resource` 为 0；
  - 开发侧完整构建与隔离双端真机验收：`VITEST_MAX_WORKERS=2 npm run package`（`tsc --noEmit`、三套构建、独立样板与三份 ZIP `unzip -tq`）全绿；Foundry 14.360 中文 GM + 英文 PC 覆盖三主题完成建卡/升级过滤与依赖链、软/严控拖放与 GM 特批撤级、单卡与全队审卡红项 `1→0→1`、私密理由隔离、重登一致与一键定位实测；20 级满载卡（600 条目/412 已知/0–9 环满准备）26 次开卡与预览 CDP 精确计数 0 触发；Gemini 4 Neon 首审 2 High + 2 Medium 已修复并复核闭环。
- **审核结论**：**需返工**（`0 Critical / 1 High / 7 Medium / 5 Low`，未达到 `0 Critical / 0 High / 0 Medium` 封板门槛）
  - **独立门禁复跑（审查主管实测）**：基线 `48704fe..2628ba2`（52 文件，+1,443 / -321 行）；`npm run validate:content` 通过（1,304 条）、`npx tsc --noEmit` 通过、`npm test` 通过（63 文件 / 2,387 项）、`npm run build` 与 `npm run build:exporter` 通过；`git ls-files resource` 为 `0`。双子代理（`gpt-6.3-astra` 与 `gemini-4-neon`，均 `xhigh` + `long_context`）并行独立盲审并经主审源码逐行裁决。
  - **已通过的核心防线**：平时 0 触发铁律成立（`prepareDerivedData()`/`derive()`/常规开卡/HUD/战斗预览零调用 `src/prereq/*`）；白名单 Schema + 扩展包 `dataOnly` 防注入 + 无环 DAG（含 `anyOf`/自环/间接环/跨包限制）与 176 项 CRB 专长主体抽核无误、零 PI 专名泄露；玩家越权隔离与私密理由保护（玩家无法查他人/仅观察/秘密卡，私密理由仅落 `auditV1` 受限账本且满 10,000 条拒绝覆盖）；全链路 `esc()`/`textContent` 零 XSS 注入、`prerequisiteMode` 跨世界同步回滚及 `1.4.0` 全清单一致。
  - **High（1 项，阻断封板）**：
    - **`P13-H1`（`src/prereq/audit.ts:71-95`，对照 `src/governance/changes.ts:33-35` 与 `src/governance/index.ts:79-82`）**：审卡遗漏角色自身 `a.system.creature` 的 P10 来源检查。`audit()` 仅检查 `itemRefs`、`buildRefs`、`step.choice` 与 `spellRefs`，当角色自身 `system.creature` 所依赖的书目被关闭、条目被禁或来源模块被卸载时，角色卡常规 P10 横幅提示受限，但单卡与全队审卡的 `sources` 类别仍可能误报绿色通过。
      - **整改要求**：将 `a.system.creature` 纳入 `audit()` 的 `inspect()` 流程（对齐 `actorRefs` 语义），补充角色自身关书、禁令、缺包三类回归测试。
  - **Medium（7 项，阻断封板）**：
    - **`P13-M1`（`src/prereq/admission.ts:14-17,51-53`、`src/prereq/audit.ts:57-66,79-81,133-148`、`src/prereq/records.ts:18-23`、`src/prereq/panel.ts:74-79`、`src/character/wizard.ts:169-197`）**：`prereqApproval` 特批凭据未绑定角色 UUID、`readReceipt` 未校归属，且升级 `revert()` / 审卡 `revoke` 未清理旧凭据。① `approvalKey(id,f)` 不含 `a.uuid`，GM 复制带特批角色 A 得到角色 B 后，角色 B 的不合格条目直接命中旧凭据被静默标为 `admit`（`🔴 0`），且回查私密理由不校验 `entry.actor===a.uuid`；② `wizard.ts:169` 的 `undo` 未保存升级前 `prereqApproval`，`revert()` 回退后遗留旧特批旗标，导致 `exceptions` 永久黄灯且后续 `soft` 模式再选同专长被静默豁免；③ `markFinding(..., "revoke")` 未清除对应文档上的 `prereqApproval` 键导致 `exceptions` 持续误报黄灯。
      - **整改要求**：将 `prereqApproval` 凭据绑定目标 `actor.uuid` 并于 `audit()`/`readReceipt()` 严格校验归属；在 `wizard.ts` `undo`/`revert()` 同步保存和还原 `prereqApproval`；撤销 `admit` 时同步移除对应文档的 `prereqApproval` 键，补全跨卡复制、撤级与撤销特批回归测试。
    - **`P13-M2`（`src/governance/guards.ts:60-77,80-108`）**：`strict` 模式下未拦截将既有停用条目重新启用（`system.enabled: false -> true`）。`itemRefs()` 不区分 `enabled`，已有停用不合格专长在切换 `strict` 后改为启用时 `additions()` 为空，`guardAddition()` 不会被触发。
      - **整改要求**：在 `preUpdateItem`、`preUpdateActor`、`preUpdateToken`、`preUpdateActorDelta` 中检测既有物品 `enabled: false -> true` 变更，将其 `contentId` 纳入 `guardAddition` 检查并补单测。
    - **`P13-M3`（`src/prereq/check.ts:9-26,41`）**：遗漏 CRB 固定职业奖励专长（游侠 3 级 `Endurance`、术士 1 级 `Eschew Materials`、游侠 7 级 `woodlandStride`）与半精灵/半兽人种族等效（双子代理独立命中）。合法 3 级游侠选择 `Diehard` 会被 KM 筛选隐藏、`strict` 拦截、查卡判红；半精灵/半兽人角色会被 `race:["elf"]`/`["human"]` 严格相等误拒。
      - **整改要求**：在 `facts()` 补齐游侠 3 级 `endurance`、术士 1 级 `eschewMaterials`（及游侠 7 级 `woodlandStride`），并将种族前置升级为支持 `halfElf`（`elf`/`human`）与 `halfOrc`（`human`）等效资格集合（保留真实种族展示），补齐游侠 2/3 级与半精灵/半兽人单测。
    - **`P13-M4`（`src/prereq/check.ts:24-26,38-40`、`src/content/crb1/feats-a.json:27,31`、`src/content/crb1/feats-b.json:24`）**：未处理 `Master Craftsman` 对 `Craft Magic Arms and Armor` / `Craft Wondrous Item` 的替代制造资格。持有 `masterCraftsman` 且具备对应等级 Craft/Profession 技能的非施法者当前仍被判客观红灯 `CL 5 (now 0)` 并在 `strict` 下硬拦截。
      - **整改要求**：仅对上述两项制造专长，在持有 `masterCraftsman` 且具备达标 Craft/Profession 级数时将 CL 要求降为黄色人工核对（确认所选专精一致），不判客观红灯或硬拦截，补单测。
    - **`P13-M5`（`src/prereq/selector.ts:22-41,56-57`）**：筛选器自动清空隐藏选项后，后续联级下拉框仍使用旧草稿 `f` 渲染。例如同级双选框先选被禁 `Dodge` 再选 `Mobility`，勾选「仅显示当前满足前置」清空 `Dodge` 后，本轮未重调 `current()`，`Mobility` 仍误显满足前置。
      - **整改要求**：若本轮遍历发生任一 `select.selectedIndex` 自动重置，重新计算 `current()` 并重绘至稳定（设有限上限防死循环），补双选框级联清空单测。
    - **`P13-M6`（`src/prereq/audit.ts:45-50,75-80`）**：来源问题指纹未区分不同 P10 治理禁用原因（如关书 vs 关模块，或整书禁令 vs 单条禁令），导致 GM 审阅旧原因后切换治理原因时旧 `auditMarks` 仍直接豁免新原因。
      - **整改要求**：在 `sources/disabled` 的 `evidence` 中加入实际命中的结构化治理原因（命中的禁用书目/模块及 ban 规则类型与目标），确保原因变更后重新触发审阅，补单测。
    - **`P13-M7`（`src/prereq/audit.ts:71-91`、`src/character/drop.ts:294-297`）**：无 `contentId` 或未收录规则的自定义专长在拖放时提示人工核对，但 `audit()` 第 80 行直接 `return` 导致 `prerequisites` 类别可能报绿色通过，口径自相矛盾。
      - **整改要求**：在 `audit()` 中对 `item.type==="feat"` 且缺少 `contentId` 或 `ruleFor(id)===undefined` 的条目输出黄色人工核对提示（显式 `{}` 已收录规则与普通装备/法术不误报），补单测。
  - **Low（5 项，非阻塞，建议顺手收口）**：
    - **`P13-L1`（`src/governance/guards.ts:13-17,81-82`）**：`preCreateToken` `before` 补入 `flags: token.toObject().flags`，`hasReceipts()` 改用 `flattenObject` 去操作符后匹配受保护旗标。
    - **`P13-L2`（`src/economy/ledger.ts:167-171,247-255`）**：`auditRecord` 复用 `combatPrivate` 的旧世界 `ASSISTANT:"NONE"` 自动收紧逻辑。
    - **`P13-L3`（`src/content/crb1/feats-a.json:71`、`src/prereq/schema.ts:17,20`）**：`greaterPenetratingStrike` 补齐 `proficiency` 人工提示；`schema.ts` 对 `race`/`features` 去重校验。
    - **`P13-L4`（`src/character/editor.ts:150-163`）**：`itemRules` 附加世界专长入口在 `strict` 模式下接入 `admit()` 审批弹窗。
    - **`P13-L5`（`src/prereq/panel.ts:29-46`）**：暗金/简约主题 `locate()` 展开 `hero` 后进一步展开内部 `skills`/`features` 子区并高亮具体行。

---

### [已验收封板] v1.3.4 · P12.5-LegacyTheme 独立审查收口补丁
- **交付版本**：`v1.3.4`（基于 `2c45176`；请用 `git diff 2c45176..HEAD` 核验）
- **本轮补丁范围**：
  - `P12.5-M1`（Medium）：`dock.ts` `updateTheme()` 对应用/文档/卡片逐层 `try/catch` 隔离（校验 `querySelectorAll` 与 `!closed`，跨域 `SecurityError`/异常 getter 仅告警不阻断其余文档与主文档），`parchment.ts` `mount()` 增加中途抛错自动回滚恢复原节点、监听与页签状态，补全自动化与真机故障中断回归；
  - `P12.5-M2`（Medium）：`src/content/panel.ts` 为非提交资源消耗量 `<input>` 设置 `form=""` 脱离角色保存 `<form>`，防止隐藏页超限值静默阻断表单提交（资源按钮仍单独校验额度与步长），补 `checkValidity()`/`requestSubmit()` 真机与单测回归；
  - `P12.5-M3`（Medium）：`parchment.ts` 与 `panel.ts` 按稳定技能/分支 ID 合并真实目录技能控件，统一至单一含 `dirty()` 校验的检定入口，退出 `legacy` 时按原节点、原顺序完整归位；
  - `P12.5-L1`～`P12.5-L4`（Low）：保持法术按钮原顺序 `[device,search,book]`、页头主题选择器并发防重入与 `isConnected` 回滚保护、隔离 `legacy` 展开记忆、补全 NPC 表单控件亮色配色与 `:has(...)` 作用域、低高度窄窗（280×250）外层滚动与最小可视高度保护；版本统一 `1.3.4`（兼容 `1.3.3` 与历史格式），新增 `RELEASE_NOTES_v1.3.4.md` 与 `tools/legacy-theme-lab.mjs`（仅开发复验脚本，不打入发行包）。
- **验证结果**：
  - 独立门禁校验（自动调度官复跑）：`npm run validate:content` 通过（1,304 条），`npm test` 62 个测试文件、**2,373 项全部通过**（新增 6 项），`git ls-files resource` 为 0；
  - 开发侧完整构建与隔离真机复验：`VITEST_MAX_WORKERS=2 npm run package`（`tsc --noEmit`、三套构建、独立样板及三份 ZIP `unzip -tq`）全绿；Foundry 14.360 隔离空世界完成单卡中断回滚（原输入 18 保留、残余页签 0、另一张卡正常 7 页）、隐藏消耗量超限不阻断保存（HP 21→20、消耗 0）、未保存技能检定拦截与恢复、NPC 亮色表单及 280×250 小窗复验；Gemini 4 Neon 复核确认 `M1`～`M3`/`L1`～`L4` 全闭环。
- **审核结论**：**通过（P12.5-LegacyTheme 正式验收封板）**（`0 Critical / 0 High / 0 Medium`，满足 `0 Critical / 0 High / 0 Medium` 门槛）
  - **独立门禁复跑（审查主管实测）**：基线 `2c45176..1b9df2e`（22 文件，+377 / -83 行）；`npm run validate:content` 通过（1,304 条）、`npx tsc --noEmit` 通过、`npm test` 通过（62 文件 / 2,373 项）、`npm run build` 与 `npm run build:exporter` 通过；`git ls-files resource` 为 `0`。双子代理（`gpt-6.3-astra` 与 `gemini-4-neon`，均 `xhigh` + `long_context`）并行独立盲审并经主审源码逐行裁决。
  - **逐项闭环核验**：
    - `P12.5-M1`（Medium）：**已闭环**（`src/hud/dock.ts:14-40` 三层 `try/catch` 隔离与 `querySelectorAll`/`!closed` 校验、先 `syncParchment` 再设主题属性；`src/character/parchment.ts:102-155,292-302` 中途失败 LIFO 逆序回滚并恢复 `state.tab`/`state.legacyEdit`/`hero` 延迟状态，`tests/dashboard.test.mjs:350-388` 覆盖全故障向量）。
    - `P12.5-M2`（Medium）：**已闭环**（`src/content/panel.ts:253-260` `amount.setAttribute("form","")` 解除与角色保存 `<form>` 关联，资源按钮独立读取校验；全量排查无其他隐藏阻断 `<input>`，`tests/dashboard.test.mjs:574-590` 验证通过）。
    - `P12.5-M3`（Medium）：**已闭环**（`src/content/panel.ts:270-284`、`src/character/parchment.ts:63-88,283-288` 按稳定 `dataset.skillId` 合并目录技能控件并统一单一含 `dirty()` 校验的检定按钮，退出 `legacy` 时 LIFO 原节点原顺序归位；`panel.ts:178` `designated()` 为三主题共用的既有目录权限策略，普通玩家零越权）。
    - `P12.5-L1`～`P12.5-L4`：**已闭环**（`parchment.ts:133-143` 保留 `[device,search,book]` 原序；`parchment.ts:164-177` 主题选择器防重入与 `isConnected` 回滚；`dashboard.ts:402-406` 与 `parchment.ts:246-252` 隔离 `legacy` 展开记忆；`public/legacy.css:2,28,38-84,294-324,381-457` 补全 NPC `> .reborn-compact-back` 亮色控件、138 条顶层规则 100% 锚定零外链及矮窗外层滚动保护）。
    - **发行包洁净度与 `1.3.4` 合规**：`tools/legacy-theme-lab.mjs` 仅限开发复验（且锁定 `skin-test` 世界与指定 GM），确认未打入 `dist/pf1-reborn/` 或 `dist/pf1-reborn-export/`；`1.3.4` 全清单、`RELEASE_NOTES_v1.3.4.md`、`contract.ts`（兼容 `1.3.0`–`1.3.4` 与历史包）、`tools/licenses.mjs` 一致且 `git ls-files resource` 为 `0`。

---

### [已审 · 需返工] v1.3.3 · P12.5-LegacyTheme 系统内置「旧版 PF1 熟悉过渡主题（legacy）」
- **交付版本**：`v1.3.3`（基于 `1f947f4`；请用 `git diff 1f947f4..HEAD` 核验）
- **本轮开发任务范围（P12.5-LegacyTheme）**：
  1. **三主题扩展与原创暖羊皮纸样式（`src/preferences.ts`、`public/legacy.css`、`public/system.json`、`public/lang/{cn,en}.json`）**：将客户端 `themes` 扩展为 `["fantasy", "classic", "legacy"]`（默认仍 `fantasy`），完整接入个人设置与跨世界配置同步/回滚白名单枚举；纯原创 CSS 暖羊皮纸配色（六组对比度最低 5.30:1），零外链资源、零第三方商业资产、严格作用域限定在系统根节点下；
  2. **PC 角色卡七页签熟悉布局（`src/character/parchment.ts`、`dashboard.ts`、`sheet.ts`、`editor.ts`、`drop.ts`）**：仅 `theme === "legacy"` 时启用顶部常驻身份头（含快捷主题切换）+ 七页签（概要、战斗、物品栏、法术书、特性与专长、技能、增益与房规）与键盘导航/页签记忆；采用移动与还原原 DOM 节点策略，**100% 复用原派生引擎、表单保存、自由拖放、权限裁剪与 GM 审批/撤销账本**，换肤与切页保留未保存输入且不写回派生值；同步支持跨同源独立窗口文档换肤；
  3. **NPC 卡、聊天战报卡与底部 HUD 换装（`src/content/panel.ts`、`src/governance/index.ts`、`src/hud/dock.ts`、`public/legacy.css`）**：极简单页 NPC 卡、聊天战报/审批/公式展开卡与底部战斗 HUD 同步适配 `[data-pf1-theme="legacy"]`，并在说明中告知老玩家可随时关闭 `nativeHUD`。
- **明确非目标（不审作缺漏）**：不复制第二套计算/审批逻辑；不认证所有第三方弹窗模块；手填卡无建卡记录时不猜六维/负重/技能；宿主 14.360 已知 `#handleUpdateDocuments` `_source` 日志按既有安全边界未放松合集权限或吞错。
- **关键文件与产出**：`public/legacy.css`、`src/character/parchment.ts`、`src/character/{dashboard,drop,editor,sheet}.ts`、`src/preferences.ts`、`src/hud/dock.ts`、`src/content/panel.ts`、`src/governance/index.ts`、`src/exchange/contract.ts`、`tests/{dashboard,drop,p6-presets,sheets}.test.mjs`、`docs/p12.5-legacy-theme-acceptance.md`、`docs/p12.5-legacy-theme-deferred-issues.md`、`RELEASE_NOTES_v1.3.3.md`。
- **重点审核焦点**：
  1. **100% 原创视觉与严格 CSS 作用域隔离**：核查 `public/legacy.css` 零外链/`@import`/`url(`、零复制旧版 `pf1` 资产或第三方素材、全部选择器限定在本系统主题/窗口作用域内绝不污染 Foundry 本体；
  2. **单一业务逻辑、DOM 还原与表单安全**：核查 `parchment.ts` 仅做展示编排与原节点移动/还原，切页或三主题往返切换不丢失未保存表单输入、不产生重复监听器/DOM 泄漏、保存表单绝不写回派生值，独立窗口文档同步换肤安全健壮；
  3. **权限裁剪、XSS 防护与跨世界同步**：核查 `legacy` 模式下普通玩家严守零越权/零隐藏秘密字段泄露/零审批撤回按钮、动态文本严格纯文本防 XSS、`themes` 枚举白名单与跨世界预设同步/回滚无回归；
  4. **版本一致性与合规**：核查 `1.3.3` 全清单/`RELEASE_NOTES_v1.3.3.md`/`contract.ts` 与 `tools/licenses.mjs` 完整一致，`git ls-files resource` 为 0。
- **验证结果**：
  - 独立门禁校验（自动调度官复跑）：`npm run validate:content` 通过（1,304 条），`npm test` 62 个测试文件、**2,367 项全部通过**（新增 7 项），`git ls-files resource` 为 0；
  - 开发侧完整构建与隔离双端真机验收：`VITEST_MAX_WORKERS=2 npm run package`（`tsc --noEmit`、三套构建、独立样板及三份 ZIP `unzip -tq`）全绿；Foundry 14.360 双隔离世界中文 GM + 英文 PC 完成三主题切换、七页与键盘导航、HP 表单保存不写回派生值、原生拖放、攻击/施法及撤回、保密卡与玩家权限裁剪、NPC/聊天/HUD 适配、跨世界同步回滚、同源独立文档四次换肤不丢输入及 20 级满载卡（605 条目/412 已知/50 满准备）切页 P95 23.1 ms 实测；Gemini 4 Neon 首审 1 Medium（独立文档换肤不同步）已修并复核闭环。
- **审核结论**：**需返工**（`0 Critical / 0 High / 3 Medium / 4 Low`，未达到 `0 Critical / 0 High / 0 Medium` 封板门槛）
  - **独立门禁复跑（审查主管实测）**：基线 `1f947f4..360bfa0`（33 文件，+1,286 / -85 行）；`npm run validate:content` 通过（1,304 条）、`npx tsc --noEmit` 通过、`npm test` 通过（62 文件 / 2,367 项）、`npm run build` 与 `npm run build:exporter` 通过；`git ls-files resource` 为 `0`。双子代理（`gpt-6.3-astra` 与 `gemini-4-neon`，均 `xhigh` + `long_context`）并行独立盲审并经主审源码逐行裁决。
  - **已通过的核心防线**：`public/legacy.css` 676 行零 `@import`/`@font-face`/`url(`/外链资源，全部规则与 CSS 变量严格限定在系统根节点与 `[data-pf1-theme="legacy"]` 作用域内且全组对比度达 WCAG AA；单一业务逻辑复用（不复制派生/提交/审批）、原 `<form>` 边界与派生只读防写回无破坏、`ownerDocument.createElement` 无跨文档误用；权限裁剪（秘密卡/非 OWNER/隐藏棋子/GM 覆写原因/审批撤回按钮）与全链路纯文本/`esc()` 防 XSS 完整；`themes` 三枚举白名单接入跨世界预设同步/回滚；`1.3.3` 全清单、`RELEASE_NOTES_v1.3.3.md`、`contract.ts` 与中英文语言键（1,008 键）完整一致。
  - **Medium（3 项，阻断封板）**：
    - **`P12.5-M1`（`src/hud/dock.ts:14-29`、`src/character/parchment.ts:237-241`）**：跨独立窗口换肤缺少单窗/单卡异常隔离与 `SecurityError`/非标准 `ownerDocument` 防护，且 `mount()` 缺失败回滚（双子代理独立命中）。`updateTheme()` 遍历全局共享 `foundry.applications.instances` 直接读取 `app.element?.ownerDocument`、`doc.defaultView?.closed` 并顺序调用 `skin(doc)`，全程无 `try/catch` 且未校验 `typeof doc.querySelectorAll==="function"`；任一第三方跨域窗口抛 `SecurityError`、异常 `element` getter 或单卡挂载异常会直接中断在主文档换肤之前，导致全客户端换肤失败或 setting 与界面撕裂；`close=mount(...)` 若中途抛错也会残留半挂载节点且无清理句柄。
      - **整改要求**：在 `updateTheme()` 中逐应用 `try/catch` 收集文档并校验 `typeof doc?.querySelectorAll==="function" && !doc.defaultView?.closed`，逐文档与逐卡 `try/catch` 隔离 `skin()`/`syncParchment()` 异常（仅告警继续处理其余窗口与主文档）；为 `mount()` 增加 `try/catch` 中途失败自动回滚已移动节点与新建包装；补充跨域抛 `SecurityError`、非 Element 实例与单卡异常隔离的回归测试。
    - **`P12.5-M2`（`src/content/panel.ts:253-258`、`src/character/parchment.ts:223-224`）**：隐藏特性页内的资源池消耗数量 `<input type="number" min max>` 仍归属角色卡原生 `<form>`，输入超限/无效值后切回概要页点击「保存」会触发浏览器约束验证失败（`invalid` 且隐藏控件不可聚焦）静默阻断表单提交，且 `parchment.ts:223` 的 `invalid` 监听仅检查 `editor.contains(target)` 而不会定位到隐藏特性页。
      - **整改要求**：将非提交的 `amount` 输入通过 `amount.setAttribute("form","")` 与角色保存 `<form>` 解除关联（资源池按钮已直接通过 `amount.valueAsNumber` 读取，不影响原校验与消费逻辑），并补充“隐藏特性页资源数量输入超限时，概要页原生表单 `checkValidity()`/保存不被阻断”的回归测试。
    - **`P12.5-M3`（`src/character/parchment.ts:63-80,218-220`、`src/content/panel.ts:269-277`）**：技能页重复渲染技能分支行与双「检定」入口，且未保存表单检查不一致。`parchment.ts:218-219` 将 `catalog` 内所有 `[data-content-type=skill]` 行（`content/panel.ts:276` 自带不校验 `dirty()` 的 `rollBranch` 按钮）整体移入 `skills` 页，随后 `skills()` 又遍历 `visibleRanks()` 为全部技能（含该分支）再建一行与另一枚校验 `dirty()` 的 `rollBranch` 按钮，导致带技能分支的角色在同一页看到两行重复技能与两枚行为不一致的检定按钮。
      - **整改要求**：按稳定技能/分支 ID 统一技能页展示，将原目录行的「调整/新分支」控件合并/复用至单一技能行（或避免重复生成技能分支行并统一由单一含 `dirty()` 校验的处理器处理检定，同时确保退出 `legacy` 时所有原目录子节点完整归位），补充带真实目录技能分支的联合渲染与检定一致性回归测试。
  - **Low（4 项，非阻塞，建议顺手收口）**：
    - **`P12.5-L1`（`src/character/parchment.ts:230-231`）**：退出 `legacy` 时 `restore.reverse()` 已将 `device` 归位至原位置（`[device, search, book]`），第 230–231 行无条件 `.append(...)` 会把 `device` 挪到末尾；应改为仅在 `!controls.contains(el)` 时补回。
    - **`P12.5-L2`（`src/character/parchment.ts:106-112`）**：页头快捷主题切换 `<select data-legacy-theme>` 增加并发 `change` 防重入保护（`if (picker.disabled || choice==="legacy") return;` + `try/finally`）与 `picker.isConnected` 回滚检查。
    - **`P12.5-L3`（`src/character/dashboard.ts:395-404`、`public/legacy.css:2,28,286-291,311,378-451`）**：完整表单 `editor` 的 `toggle` 展开记忆避免在 `legacy` 下串污染其他主题；同步补全 NPC 切入完整表单（`> .reborn-compact-back`）在浅色羊皮纸底板下的内部表单控件亮色样式（并统一第 286/290/311 行 `:has(...)` 作用域）。
    - **`P12.5-L4`（`public/legacy.css:39-47,61-84,366-377`）**：窄且低高度窗口下为内容区增加 `min-height` 或低高度外层纵向滚动回退，避免身份头与三列导航挤空内容滚动区。

---

### [已验收封板] v1.3.2 · P9-Matrix FVTT v9–v14 六代世界包 × 多规则系统全矩阵导入验收与定向 Debug
- **交付版本**：`v1.3.2`（基于 `cf972ec`；请用 `git diff cf972ec..HEAD` 核验）
- **本轮开发任务范围（P9-Matrix）**：
  1. **六代 × 多规则系统持续回归矩阵（`tests/fixtures/p9-matrix.mjs`、`tests/p9-matrix.test.mjs`）**：沉淀覆盖 FVTT `v9`、`v10`、`v11`、`v12`、`v13`、`v14` 全部 6 个主版本、每代一套 PF1 同源 + 一套跨系统（5e/3.5e/PF2e）共 12 套原创脱敏合成世界，真实生成 NeDB 与 LevelDB 数据库并在临时目录闭环验证；
  2. **真实早期脏数据定向 Debug（`src/exchange/offline/{generations,assets,convert,source}.ts`、`src/exchange/{contract,exporter,matching}.ts`）**：
     - v9 缺 `id` 由 `name` 识别、小数坐标灯光（0→2）与 14 枚棋子按整像素安全归一；
     - v9 旧日志名称链接重连（0/24→24/24）：按 ID 优先、唯一顶层同类型同名其次，严防误连嵌入物品或跨包同名猜测；
     - 仅限 v9/v10 本地文档引用兼容旧路径反斜杠分隔符，不放松 ZIP 成员与现代版本路径安全；
     - 同步闭环 `v1.3.1` 留下的全部 4 项 `Low` 备忘（非规则嵌入子文档 `_stats.coreVersion` 采集、数字型楼层 ID 归一、在线/代际推断显式文本表项、括号内 `/` 分隔符）以及 Gemini 4 Neon 复核指出的多组括号译名与等级描述分离；
  3. **25 对隔离真机首导/重导验收与诚实边界（`docs/p9-matrix-acceptance.md`、`docs/p9-matrix-deferred-issues.md`、`RELEASE_NOTES_v1.3.2.md`）**：
     - 12 套原创六代 CLI `--copy-media`（新增 108，122/122 媒体可读、110/110 图像解码、60/60 引用解析）+ 4 组 NeDB 浏览器直导 + 6 组真实离线（v9.269/v10.291 开放许可样本、v11 两份 PF1 包、v13 本机副本、v14 本机副本）+ 2 组真实 NeDB 浏览器直导 + 1 组 v13 在线助手，共 25 对首导/重导零写入失败、零冲突、零重复新增；
     - 诚实边界：对无明确授权的分享目录保持版权克制换用开放许可样本；真实 v12.331 候选 7 库均缺 `CURRENT` 指向的活动清单按损坏库拒绝并改用两套严格合成 LevelDB 对照，不虚报真实成功；外链/缺失外部依赖与 v13 在线/离线字段差异逐项单列。
- **明确非目标（不审作缺漏）**：不修补缺活动清单的破损 LevelDB；不伪造未随包外部旧系统/模块图标；不把异系统规则数值硬转为 PF1；v13 在线助手保持既定契约不强加离线专有字段。
- **关键文件与产出**：`src/exchange/{contract,exporter,matching}.ts`、`src/exchange/offline/{assets,convert,generations,source}.ts`、`tests/fixtures/p9-matrix.mjs`、`tests/p9-matrix.test.mjs`、`tests/{exchange,generations,offline-world,scene-geometry,universal-import}.test.mjs`、`docs/p9-matrix-acceptance.md`、`docs/p9-matrix-deferred-issues.md`、`RELEASE_NOTES_v1.3.2.md`、`docs/p9-world-import-cli.md`、`README.md`、`README.en.md`、`ROADMAP.md`。
- **重点审核焦点**：
  1. **定向适配与防污染边界**：v9 小数坐标灯光/棋子整像素归一、v9 旧名称链接（严格 ID 优先、唯一顶层同类型同名其次，不误连嵌入物品/跨类型文档）、v9/v10 旧反斜杠分隔符（绝不放宽 ZIP 成员、防穿越 `..` 或现代版本路径安全）是否严格隔离、无污染其他版本；
  2. **`v1.3.1` 4 项 Low 收口与多组括号匹配**：核查嵌入式子文档 `_stats.coreVersion` 采集、数字楼层 ID 归一、在线/离线显式文本表项判定、多组括号与 `/` 分隔符拆分译名/等级描述的准确性与边界；
  3. **版本契约与六代矩阵测试有效性**：核查 `1.3.2` 全清单/`RELEASE_NOTES_v1.3.2.md`/`contract.ts` 版本兼容（兼容 `1.3.0`/`1.3.1`/`1.3.2` 与历史格式且隔离不降级），`tests/p9-matrix.test.mjs` 真实生成并清理临时 NeDB/LevelDB 世界且覆盖全部 6 代 × 双系统；
  4. **最高版权与隐私红线**：确认全仓、测试夹具、文档与三份构建 ZIP 零任何社区样本文件/媒体/剧情/版权名或正式服私密数据泄露，`git ls-files resource` 为 0。
- **验证结果**：
  - 独立门禁校验（自动调度官复跑）：`npm run validate:content` 通过（1,304 条），`npm test` 62 个测试文件、**2,360 项全部通过**（新增 25 项），`git ls-files resource` 为 0；
  - 开发侧完整构建与隔离实机验收：`VITEST_MAX_WORKERS=2 npm run package`（`tsc --noEmit`、系统/助手/样板三构建、独立样板重建与三份 ZIP `unzip -tq`）全绿；Foundry 14.360 隔离环境 25 对首导/重导全通过（零写入失败/冲突/重复），Gemini 4 Neon 首审 1 Medium（多组括号译名）已修并复核通过；临时服务与 741 MB 演练目录已清理，原实验服无污染。
- **审核结论**：**通过（P9-Matrix 正式验收封板）**（`0 Critical / 0 High / 0 Medium / 3 非阻塞 Low 记录`，满足 `0 Critical / 0 High / 0 Medium` 门槛）
  - **独立门禁复跑（审查主管实测）**：基线 `cf972ec..9ad1bb8`（27 文件，+739 / -53 行）；`npm run validate:content` 通过（1,304 条）、`npx tsc --noEmit` 通过、`npm test` 通过（62 文件 / 2,360 项）、`npm run build` 与 `npm run build:exporter` 通过；`git ls-files resource` 为 `0`。双子代理（`gpt-6.3-astra` 与 `gemini-4-neon`，均 `xhigh` + `long_context`）并行独立盲审并经主审源码逐行裁决。
  - **四大焦点核验通过**：
    1. **定向适配与安全隔离**：`src/exchange/offline/generations.ts:8-10,252-267`、`assets.ts:7,13` 严格将旧反斜杠兼容限定于 v9/v10 本地文档引用（实测 24 组路径穿越/UNC/盘符/`worlds\w1\data\`/现代版本负例全部拦截，`zip.ts` 成员校验未放宽）；v9 小数坐标灯光/棋子整像素归一仅作用于 v9 且保持输入不可变；`generations.ts:14-35` 旧日志名称链接严守 ID 优先、唯一顶层同类型同名其次，同名重复拒绝、零 ReDoS 与零 XSS（`pack` 成员已排除，Adventure 展平为目标世界顶层文档符合 Foundry `@Actor[...]` 语义）。
    2. **`v1.3.1` 4 项 Low 收口与多组括号匹配**：`source.ts:110-112` 完成 8 类非规则嵌入子文档 `_stats.coreVersion` 采集；`generations.ts:5,78,245`、`convert.ts:163`、`exporter.ts:6,193-194` 统一 `textResult()` 显式文本表项判定；`matching.ts:21-50,89-95` 改为单趟状态机，分离括号译名与括号外分隔符并保留主名防误匹配约束。
    3. **版本契约与六代矩阵质量**：`1.3.2` 全清单、`RELEASE_NOTES_v1.3.2.md`（经 `tools/licenses.mjs:7` 打包）、`contract.ts:120-165`（`1.3.0`/`1.3.1`/`1.3.2` 互通且在线/历史格式隔离无降级）完全一致；`tests/fixtures/p9-matrix.mjs` 与 `tests/p9-matrix.test.mjs` 真实构造并 `finally` 完整清理覆盖全部 6 代 × 双系统的 12 套 NeDB/LevelDB 回归矩阵。
    4. **版权与隐私红线**：全仓 diff、测试夹具与验收/边界文档零任何社区样本版权名/媒体/剧情或正式服私密泄露，`git ls-files resource` 为 `0`；对真实 v12 损坏库拒收并如实单列。
  - **非阻塞备注（Low × 3，留待后续迭代按需打磨，不阻断封板）**：
    1. `src/exchange/offline/generations.ts:308-311`：`v14()` 查找 `initialLevel` 建议改用与 `scene.ts:15` 一致的 `levelKey()`（仅接受非空 `string` 与有限 `number`，避免畸形对象型 JSON 触发 `TypeError` 及空串口径差异）。
    2. `src/exchange/matching.ts:31-33`：多组括号 `groups.find(...)` 可跳过形如 `^cr\d+` 的等级描述，提升 `狼（CR 5）（Wolf）` 前置等级写法时的译名召回率（主名约束已防止误匹配）。
    3. `src/exchange/offline/generations.ts:29-33` 与 `source.ts:110-112`：统一 `@Actor[ A ]` 首尾空白 ID 查找与输出口径，并可顺手补采场景 `drawings`/`notes`/`templates` 的 `_stats.coreVersion`。

---

### [已验收封板] v1.3.1 · P12-UniversalImport 独立审查收口补丁
- **交付版本**：`v1.3.1`（基于 `5b88b32`；请用 `git diff 5b88b32..HEAD` 核验）
- **本轮补丁范围**：
  - `P12-H1`（High）：`prepare()`/`migrate()` 与 `createNative()` 统一拦截 `parent.getFlag(scope,"matchedTemplate")` 的父卡外来子物品附加，补三阶段模板重导回归（首次复制 → 取消父卡仅选子物品 → 原映射重导，原物品与收据零变更）；
  - `P12-M1`（Medium）：`source.ts` 校验清单 `info.system` 与 `relationships.systems`/`info.systems` 冲突，并在 `collect()` 递归校验 `Actor.items`、`Scene.tokens[*].delta`/`actorData`/`actorDelta` 及其嵌入式 `items` 的 `_stats.systemId`；
  - `P12-M2`（Medium）：`contract.ts` `checkSource()` 严格禁止在线导出包携带离线/v14 专有字段（`levels`/`initialLevel`/`regions`/`token.level`/`token.sight`），拆分 `levelTransform` 专供 `level.textures` 持有 `offsetX`/`offsetY`（不放宽旧版及在线普通纹理）；
  - `P12-M3`（Medium）：收紧 `region.visibility` 为 `0|1|2`、`token.rotation` 为 `0..360` 并于 `mapping.ts` 归一、将 `shape` 改为按 `type` 校验必填尺寸的 discriminated union；
  - `P12-M4`（Medium）：`generations.ts` 自动识别无 `override` 时先检查文档 `_stats.coreVersion` 是否含 `v15+` 未来版本再返回；
  - `P12-M5`（Medium）：混合多楼层初始层缺背景/前景/纹理时安全回退继承根级资源（不覆写已有层资源），`levelRefs()` 过滤为空按缺省处理并统一归属 `initialLevel ?? levels[0]._id`；
  - `P12-M6`（Medium）：`RollTable` 显式文本项强制置 `ref=""`，不再采用残留 `documentUuid`；
  - `P12-M7`（Medium）：`matching.ts` 无待匹配生物早退，逐合集 `try/catch` 跳过损坏合集并复核 `checkGM()` 不吞权限错误；
  - `P12-L1`～`P12-L5`（Low）：`prepare`/`migrate` 绑定 `recordsHash`/`importMode` 与 `confirmAdventure===true`、`gridMode` 严格校验与 `copy-media.mjs` 禁危险键/保留 `worldId`、保留显式空网格单位、防通用括号描述词误匹配、同步 `README.en.md`、`RELEASE_NOTES_v1.3.1.md`（随核心 ZIP 打包）与 `public/system.json` changelog。
- **验证结果**：
  - 独立门禁校验（自动调度官复跑）：`npm run validate:content` 通过（1,304 条），`npm test` 61 个测试文件、**2,335 项全部通过**（新增 8 项），`git ls-files resource` 为 0；
  - 开发侧完整构建：`VITEST_MAX_WORKERS=2 npm run package`（`tsc --noEmit`、系统/助手/样板三构建、独立样板重建与三份 ZIP `unzip -tq`）全绿；Gemini 4 Neon 复核 `H1`/`M1`～`M7`/`L1`～`L4` 零返工问题。
- **审核结论**：**通过（P12-UniversalImport 正式验收封板）**（`0 Critical / 0 High / 0 Medium / 4 非阻塞 Low 记录`，满足 `0 Critical / 0 High / 0 Medium` 门槛）
  - **独立门禁复跑（审查主管实测）**：基线 `5b88b32..6d91318`（29 文件，+427 / -113 行）；`npm run validate:content` 通过（1,304 条）、`npx tsc --noEmit` 通过、`npm test` 通过（61 文件 / 2,335 项）、`npm run build` 与 `npm run build:exporter` 通过；`git ls-files resource` 为 `0`。双子代理（`gpt-6.3-astra` 与 `gemini-4-neon`，均 `xhigh` + `long_context`）并行独立盲审并经主审源码逐行复核裁决。
  - **逐项闭环核验**：
    - `P12-H1`（High）：**已闭环**（`src/exchange/importer.ts:40-59,155-163`、`src/exchange/native.ts:79,144-147`、`tests/universal-import.test.mjs:201-226` 三层拦截 `matchedTemplate` 父卡附加外来子物品，且不恢复无用媒体、不破坏签名与三阶段重导）。
    - `P12-M1`（Medium）：**已闭环**（`src/exchange/offline/source.ts:56-68,91-113` 清单交集校验与嵌入式 `Actor.items`/三类 `Token` 差量及嵌入式 `items` 递归核验 `_stats.systemId`）。
    - `P12-M2`（Medium）：**已闭环**（`src/exchange/contract.ts:29-34,120-122,151-165` 拆分 `levelTransform`、`platform` 严格拦截 `v13-exporter` 与历史包携带离线/v14 专有字段，同时兼容 `1.3.0`/`1.3.1` 合法包）。
    - `P12-M3`（Medium）：**已闭环**（`src/exchange/contract.ts:36-51,105`、`scene.ts:107-109,205`、`geometry.ts:35-83,100-104`、`mapping.ts:356` 严格对齐 `visibility` `0|1|2`、`token.rotation` `0..360` 归一与 6 类 `shape` discriminated union）。
    - `P12-M4`（Medium）：**已闭环**（`src/exchange/offline/generations.ts:67-73` 无 `override` 时优先拦截 `v15+` 未来版本文档）。
    - `P12-M5`（Medium）：**已闭环**（`generations.ts:264-270`、`scene.ts:53-62,148-151`、`geometry.ts:85-95`、`mapping.ts:324-356` 混合多楼层初始层根级回退不覆盖已有资源、`levelRefs` 全无效回退与统一默认归属）。
    - `P12-M6`（Medium）：**已闭环**（`src/exchange/offline/convert.ts:162-164`、`generations.ts:216` 离线显式文本表项忽略残留 `documentUuid`）。
    - `P12-M7`（Medium）：**已闭环**（`src/exchange/matching.ts:63-103` 无待匹配生物早退、逐合集 `try/catch` 容错、复核 `checkGM()` 不吞权限错误及非字符串名称保护）。
    - `P12-L1`～`P12-L5`：**已闭环**（`importer.ts:85-86,121-125`、`panel.ts:212-216`、`tools/copy-media.mjs:149-155`、`scene.ts:187`、`matching.ts:21-32`、`tools/licenses.mjs:7`、`RELEASE_NOTES_v1.3.1.md`、`README.en.md` 与 `1.3.1` 全清单一致）。
  - **非阻塞备注（Low × 4，可于 `P9-Matrix` 阶段顺手打磨，不阻断封板）**：
    1. `src/exchange/offline/source.ts:91-113` 可扩展收集非规则嵌入子文档（`pages`/`walls`/`results`）的 `_stats.coreVersion` 供 `detectCore()` 检查；
    2. `src/exchange/offline/generations.ts:266` 查找 `initialLevel` 时可用 `String(...)` 与 `scene.ts:17` 统一口径，兼容畸形数字型楼层 `_id`；
    3. `src/exchange/exporter.ts:191` 在线导出与 `generations.ts:47` 代际特征推断可复用显式文本 `RollTable` 项判定；
    4. `src/exchange/matching.ts:21-31` 先剥离完整括号区间再按括号外分隔符拆分，避免 `Wolf (Elite/Scout)` 形态把括号内词拆成独立主名。

---

### [已审 · 需返工] v1.3.0 · P12-UniversalImport 通用跨系统团本导入助手 + FVTT v9–v14 主版本分层适配 + 六角格策略
- **交付版本**：`v1.3.0`（基于 `c053508` / `v1.2.4`；请用 `git diff c053508..HEAD` 核验）
- **本轮开发任务范围（P12-UniversalImport）**：
  1. **按 FVTT 主版本分层适配架构（`src/exchange/offline/generations.ts`、`geometry.ts`、`source.ts`、`scene.ts`、`tools/convert-world.mjs`）**：将离线导入管道重构为「统一识别入口 + `v9`/`v10`/`v11`/`v12`/`v13`/`v14` 独立纯函数前置归一化器」，支持按 `coreVersion`/`compatibility`/存储与字段形态自动路由，同时新增 CLI `--core-version <9|10|11|12|13|14>` 手动覆盖；支持上限由 v13 扩至 v14（含 v14 `Scene.levels` 多楼层与 v12+ 原生静态 `Region` 白名单形状，清除 Region 行为/脚本）；
  2. **通用跨系统团本导入契约与无损通用资产搬运（`src/exchange/contract.ts`、`matching.ts`、`mapping.ts`、`importer.ts`、`panel.ts`、`offline/convert.ts`）**：保持 PF1 在线导出与历史离线迁移包 100% 兼容，新增诚实源系统与模式字段（`sourceSystem`、`importMode: "pf1-native" | "cross-system-adventure"`），导入非 PF1 包前在向导顶部醒目提示并需指定 GM 显式确认；无损搬运场景（底图/偏移/门墙/灯光/图块/导航/静态 Region/v14 楼层）、多页图文日志（安全富文本与内部 UUID 链接重连）、音轨/滚动表/目录与地图 Token 站位/朝向/隐藏/视野，全面复用 `pf1-reborn-media/{actors,tokens,scenes,items,journals,audio}/` 六类归整与安全清洗；
  3. **跨系统生物智能匹配与诚实占位策略（`src/exchange/matching.ts`、`mapping.ts`、`panel.ts`）**：提取非 PF1 Actor 规范参考摘要（原名、立绘/原型 Token、体型、参考等级/CR、原系统与摘要），支持按名称/中英文登记名在当前世界与已启用可读 PF1 Actor 合集（严格遵守 P10 书目开关与观察权限）中匹配复用，或默认生成干净的极简 PF1 NPC 占位卡（绝不硬算错数、不污染已匹配原型、非关联棋子不写异系统差量）；
  4. **六角格（Hex）与无格地图显式处理策略（`src/exchange/panel.ts`、`mapping.ts`、`offline/geometry.ts`）**：导入预检自动识别并标注横/纵六角格与无格场景，默认「原样保留」并支持逐图切换为「转换为 5 尺方格」，在签收页/场景条目旁提供一键跳转 P11 交互式地图网格对齐助手（遵循 `gmPrep` 与指定 GM 权限）。
- **明确非目标（不审作缺漏）**：本轮聚焦分层适配底座与跨系统团本闭环，**不展开六代全矩阵大批量实测**（由下一棒 `P9-Matrix` 专门执行）；不转换异系统数值/规则/脚本/效果/Region 行为；不将方格战斗规则硬套六角格。
- **关键文件与产出**：`src/exchange/{contract,exporter,importer,mapping,matching,native,panel,visual}.ts`、`src/exchange/offline/{assets,convert,generations,geometry,scene,source}.ts`、`tools/{convert-world,copy-media}.mjs`、`tests/fixtures/universal.mjs`、`tests/{generations,scene-geometry,universal-import,offline-world}.test.mjs`、`docs/p12-universal-import-acceptance.md`、`docs/p12-universal-import-deferred-issues.md`、`docs/p9-world-import-cli.md`。
- **重点审核焦点**：
  1. **六代主版本分层适配与 `--core-version` 边界**：核查 `v9`～`v14` 独立纯函数归一化器互不污染、`coreVersion` 自动检测与覆盖校验（不改变 NeDB/LevelDB 数据库类型、正确拒绝 v15+ 或矛盾系统声明）、既有 PF1 v1 与离线格式 100% 向后兼容；
  2. **跨系统契约隔离、反伪造数值与权限/P10 治理**：核查非 PF1 包强制显式 GM 确认、绝不把异系统数值硬算进 PF1 卡、同名匹配严格过滤 P10 书目开关/Ban List 与观察权限、关联世界 NPC 不改原卡、合集复用不遗留外来物品/头像污染、重导判重零新增与失败补偿回滚；
  3. **跨系统安全清洗（HTML/SVG/路径/宏/Region 行为）**：核查非 PF1 宏与脚本彻底隔离仅登记不执行、Region 行为清零、v14 多楼层与图块初始楼层归属合法、富文本/日志标签零 XSS 注入、`pf1-reborn-media/` 媒体归整与防穿越红线无回退；
  4. **六角/无格策略、P11 跳转与合规**：核查横/纵六角与无格逐图策略切换、保留 vs 转 5 尺方格坐标完整性、签收页跳转 P11 标定助手遵循 `gmPrep` 与指定 GM 权限、`1.3.0` 版本清单一致性及 `resource/` 零跟踪与零第三方版权泄露。
- **验证结果**：
  - 独立门禁校验（自动调度官复跑）：`npm run validate:content` 通过（1,304 条），`npm test` 61 个测试文件、**2,327 项全部通过**（新增 37 项），`git ls-files resource` 为 0；
  - 开发侧完整构建与双端真机验收：`VITEST_MAX_WORKERS=2 npm run package`（`tsc --noEmit`、系统/助手/样板三构建、独立样板重建与三份 ZIP `unzip -tq`）全绿；Foundry 14.360 中文 GM + 英文 PC 隔离世界完成 PF2e v14 世界与 5e v13 Adventure 双样本导入（原型匹配新增 12、占位模式新增 13，失败 0，冷重登重导新增 0）、六类媒体 HTTP 200、3.5e 合集 P10 开关匹配与复制、六角保留/转方格与 P11 跳转、v14 多楼层与图块初始层归属及玩家零入口验证；Gemini 4 Neon 首审 3 High + 6 Medium 已全部修复并复核闭环。
- **审核结论**：**需返工**（`0 Critical / 1 High / 7 Medium / 5 Low`，未达到 `0 Critical / 0 High / 0 Medium` 封板门槛）
  - **独立门禁复跑（审查主管实测）**：基线 `c053508..0083eaf`（31 文件，+1,784 / -171 行）；`npm run validate:content` 通过（1,304 条）、`npx tsc --noEmit` 通过、`npm test` 通过（61 文件 / 2,327 项）、`npm run build` 与 `npm run build:exporter` 通过；`git ls-files resource` 为 `0`。双子代理（`gpt-6.3-astra` 与 `gemini-4-neon`，均 `xhigh` + `long_context`）并行独立盲审并经主审源码逐行核验裁决。
  - **已通过的核心防线**：六代纯函数分层不改入参且强制绑定 NeDB/LevelDB 存储类型；跨系统占位卡反伪造数值与非关联棋子零异系统差量；多页日志 9 标签白名单 + 栈配对 + 全量 `esc()`/`.textContent` 零 XSS 注入；非 PF1 宏/脚本/效果/Region 行为/第三方 `flags` 100% 隔离清零；`matching.ts` 正常路径严格执行 P10 书目开关/Ban List/观察权限与 `checkGM()`；六角/无格显式策略与签收页跳转 P11 网格对齐助手权限边界完整；六类 `pf1-reborn-media/` 归整、SVG 白名单、防穿越红线及零第三方版权/私密泄露无回退。
  - **High（1 项，阻断封板）**：
    - **`P12-H1`（`src/exchange/importer.ts:39-48,124,145-147`、`src/exchange/native.ts:81,132,137-139`）**：合集副本重导时取消勾选父 Actor 仍可追加外来子物品导致角色卡污染与后续重导冲突。首次选 PF1 合集原型创建副本时，落库写入 `flags["pf1-reborn"].matchedTemplate` 且跳过外来子物品；二次重导若 GM 取消勾选该 Actor（`action="skip"`，无 `mapping.template`）但保留勾选其内嵌物品，父 Actor 因存在收据进入 `prior`/`accepted`，而 `importer.ts:145` 与 `native.ts:138` 均只检查当次 `mapping.template`/`mapping.action==="use"` 而**未检查父文档持久化标记 `parent.getFlag(scope,"matchedTemplate")`**，放行 `parent.createEmbeddedDocuments("Item", ...)` 将外来物品写入纯净 PF1 副本，并破坏基于 `items` 的 `signature()` 重导判重。
      - **整改要求**：在 `prepare()` / `migrate()` 识别 `prior` 父文档及 `native.ts:138` `createNative()` 写入嵌入式文档前，统一拦截 `parent.getFlag(scope,"matchedTemplate")` 存在时的任何子物品附加，并补充三阶段重导（首次合集复制 → 二次取消勾选父卡仅勾子物品 → 三次正常重导）回归测试。
  - **Medium（7 项，阻断封板）**：
    - **`P12-M1`（`src/exchange/offline/source.ts:47-55,87-95`）**：清单系统声明矛盾与嵌入式规则文档 `_stats.systemId` 未校验。`selectedSystem()` 在 `info.system` 存在时直接返回，未核对非空 `relationships.systems`/`info.systems` 是否与之矛盾；`collect()` 仅检查顶层 `Actor`/`Item`/`Adventure` 的 `_stats.systemId`，遗漏 `Actor.items`、`Scene.tokens[*].delta`（及 `actorData`/`actorDelta`）与其 `items`，使外层声明 PF1 但内嵌异系统规则数据时绕过冲突拒绝。
      - **整改要求**：当 `info.system` 与非空 `relationships.systems`/`systems` 冲突（后者不含 `info.system`）时抛错；在 `collect()` 递归核验 `Actor.items`、`Scene.tokens[*]` 差量及其 `items` 的 `_stats.systemId`，冲突或多系统混杂即拒绝并补齐单测。
    - **`P12-M2`（`src/exchange/contract.ts:29-31,149-152`）**：`v13-exporter` 在线导出包未隔离 v14/离线平台新字段，且共享 `transform` 放宽历史包 `offsetX`/`offsetY` 校验。`contract.ts:149` 仅检查 `head.exporter!==offlineExporter` 而漏掉 `legacy ||`，允许 `sourceFormat: "v13-exporter"` + `exporter: "1.3.0"` 携带 `scene.levels`/`initialLevel`/`regions`/`token.level`/`token.sight` 等字段；同时共享 `transform` 新增 `offsetX`/`offsetY` 使 `1.2.2`–`1.2.4` 历史包及在线包非楼层纹理也可携带新字段。
      - **整改要求**：第 149 行收紧为 `(legacy || head.exporter!==offlineExporter)`；将 `offsetX`/`offsetY` 从共享 `transform` 移出，仅为 `level.textures` 定义专用 `levelTransform`；补齐 `v13-exporter` 与历史包双向负例。
    - **`P12-M3`（`src/exchange/contract.ts:35-45,96`、`src/exchange/offline/scene.ts:104`、`src/exchange/offline/geometry.ts:84`、`src/exchange/mapping.ts:320`）**：Region `visibility`/形状必填参数与 `token.rotation` 校验不足，可致 Foundry v14 DataModel 写入失败或形状静默丢失。`contract.ts:42` 允许任意整数 `visibility`（`scene.ts:104` 允许 `0..4`，超出 v14 `CONST.REGION_VISIBILITY` `0 | 1 | 2`）；`contract.ts:96` 未限制 `token.rotation` 为 `0..360` 且 `mapping.ts:320` 原样透传；`contract.ts:35-45` 的 `shape` 未按 `type` 强制校验必填尺寸（圆 `radius`、椭圆 `radiusX/Y`、矩形 `width/height`、线 `length/width`、锥 `radius/angle`），畸形形状通过 ZIP 校验后在 `nativeGeometry()` 被静默丢弃。
      - **整改要求**：收紧 `region.visibility` 为 `z.literal([0,1,2]).optional()`（同步 `scene.ts:104` 为 `0..2`）；收紧 `token.rotation` 为 `0..360` 并在 `mapping.ts:320` 用 `rotation()` 归一；将 `shape` 改为按 `type` 区分的 discriminated union 与 `regionShape()` 对齐（并明确多边形至少 3 个顶点 / 6 个坐标值或给出一致校验策略），补齐契约负例。
    - **`P12-M4`（`src/exchange/offline/generations.ts:62-84`）**：自动识别时清单低版本声明掩盖文档实际 v15+ 未来版本。`detectCore()` 在未传 `override` 且 `declared` 存在时于第 78 行提前返回，跳过第 82 行对 `versions` 中 `major > 14` 的未来版本拦截。
      - **整改要求**：自动识别（`override === undefined`）时在提前返回前先检查 `versions` 中是否存在 `major > 14`，有即拒绝；保留显式 `--core-version` 覆盖的明确语义并补齐单测。
    - **`P12-M5`（`src/exchange/offline/generations.ts:261-269`、`src/exchange/offline/scene.ts:53-60,138-165`、`src/exchange/mapping.ts:320-346`）**：混合格式多楼层场景丢失根级底图，且多楼层对象默认楼层归属不一致。① 若场景同时含根级 `background.src`（已登记媒体）与 `levels` 数组但初始层无 `background`，`mapping.ts:340` 的 `...geometry` 覆盖默认 `levels` 后根级底图彻底丢失；② `levelRefs()` 过滤全无效楼层 ID 后返回 `[]`（truthy），导致 `tile.levels ?? [...]` 不触发回退，且初始层非首层时未指定楼层的棋子/墙/灯未统一归入 `initialLevel`。
      - **整改要求**：多楼层场景若初始层（或首层）缺背景/前景/纹理时，安全回退继承根级对应资源（不覆盖已有楼层资源）；`levelRefs()` 全无效时记待审并按缺省处理，统一多楼层未指定楼层对象归属 `initialLevel ?? s.levels[0]._id`，补齐混合多楼层与第二层为初始层的回归测试。
    - **`P12-M6`（`src/exchange/offline/convert.ts:158-177`）**：显式文本 `RollTable` 项（`type==="text"` 或 `0`）若残留 `documentUuid` 仍被转为文档项。第 161 行无条件读取 `result.documentUuid`，导致 `mapping.ts:389-394` 在链接可重连时将其改为 `type:"document"`。
      - **整改要求**：当 `result.type==="text" || result.type===0` 时强制忽略 `documentUuid` 与旧集合字段（`ref=""`），补齐含非空 `documentUuid` 的显式文本表项单测。
    - **`P12-M7`（`src/exchange/matching.ts:51-84`）**：单个损坏可读合集阻断整个跨系统导入预检，且无待匹配生物时仍扫描全库。`creatureMatches([])` 未早退，且未对单个合集的 `getIndex()`/`getDocument()` 做异常隔离（或 `row.name` 非字符串保护），任一第三方合集异常将导致纯地图团本预检直接崩溃。
      - **整改要求**：`!names.length` 直接早退；逐合集加 `try/catch`（捕获后复核 `checkGM()` 不吞权限错误，记录告警继续扫描其余合集）并兜底 `typeof row.name==="string"`，补充损坏合集容错单测。
  - **Low（5 项，非阻塞，建议顺手收口）**：
    - **`P12-L1`（`src/exchange/importer.ts:76-78,104-105`）**：`prepare()` 返回中绑定 `recordsHash`/`importMode` 供 `migrate()` 核对一致性，并将跨系统确认收紧为 `options.confirmAdventure!==true`。
    - **`P12-L2`（`src/exchange/panel.ts:206`、`tools/copy-media.mjs:148-153`）**：`panel.ts` 校验 `gridMode${i}` 仅接受空/`"keep"`/`"square"`；`copy-media.mjs` 清单 `JSON.parse` 补禁用属性 reviver 并拒绝保留字 `worldId`。
    - **`P12-L3`（`src/exchange/offline/scene.ts:169-181`）**：原样保留场景时区分显式空单位 `""` 与字段缺失，仅缺失或转 5 尺方格时默认 `"ft"`。
    - **`P12-L4`（`src/exchange/matching.ts:21,61-69`）**：括号/斜杠拆分别名键时避免把通用修饰词（如 `Elite`/`精英`）当作独立名称造成误匹配。
    - **`P12-L5`（`README.en.md:1,9,45-46,79`、`README.md:9,157`、`public/system.json:31`）**：同步英文 README 至 `v1.3.0`，并在发布说明就绪时对齐 `changelog` 链接。

---

### [已验收封板] v1.2.4 · P11.5-RealServerMigration 第二轮复审收口补丁
- **交付版本**：`v1.2.4`（基于 `339ffe0`；请用 `git diff 339ffe0..HEAD` 核验）
- **本轮补丁范围**：
  - `P11.5-R2-M1`（Medium）：`src/exchange/offline/assets.ts` 构造 `local` 时对已解码磁盘相对路径按 `/` 分段重新 `encodeURIComponent`，消除 `normalizeMedia()` 二次解码；合成夹具实测同目录共存字面 `%20`、空格、字面 `%50`、字母 `P` 四个不同文件在 `--media` 与 `--copy-media` 双链路均逐字节比对一致；
  - `P11.5-R2-L1`（Low）：`passiveSVG()` 补拦截 `image-set\s*\(` / `cross-fade\s*\(`，收紧属性名与 `xmlns` 校验；
  - `P11.5-R2-L2`（Low）：导入面板进度与签收页明确区分“全部成功”与“处理结束但存在失败”并显示失败数；
  - `P11.5-R2-L3`（Low）：`ROADMAP.md` 同步模式 A 原路径 vs 模式 B/CLI 六类归整说明；全清单与在线/离线输出统一为 `1.2.4`（兼容 `1.2.2`/`1.2.3`/`1.2.4` 及历史旧版字段隔离）。
- **验证结果**：
  - 独立门禁校验（自动调度官复跑）：`npm run validate:content` 通过（1,304 条），`npm test` 58 个测试文件、**2,290 项全部通过**（新增 3 项），`git ls-files resource` 为 0；
  - 开发侧完整构建：`VITEST_MAX_WORKERS=2 npm run package`（`tsc --noEmit`、系统/助手/样板三构建、独立重建样板与三份 ZIP `unzip -tq`）全绿；Gemini 4 Neon 复核未发现实质问题。
- **审核结论**：**通过（P11.5-RealServerMigration 正式验收封板）**（`0 Critical / 0 High / 0 Medium / 1 非阻塞 Low 记录`，满足 `0 Critical / 0 High / 0 Medium` 门槛）
  - **独立门禁复跑（审查主管实测）**：基线 `339ffe0..dfb1e1e`（19 文件，+115 / -35 行）；`npm run validate:content` 通过（1,304 条）、`npx tsc --noEmit` 通过、`npm test` 通过（58 文件 / 2,290 项）、`npm run build` 与 `npm run build:exporter` 通过；`git ls-files resource` 为 `0`。双子代理（`gpt-6.3-astra` 与 `gemini-4-neon`，均 `xhigh` + `long_context`）并行独立盲审，一致建议通过，并经主审逐行复核确认。
  - **逐项闭环核验**：
    - `P11.5-R2-M1`（Medium）：**已闭环**（`src/exchange/offline/assets.ts:18` 按段重新 `encodeURIComponent` 后再交 `normalizeMedia()` 复验，`source.ts:29-32` 已限定来源 ID 不含 `%` 与 `/`；`tests/copy-media.test.mjs:127-152` 实测同目录共存字面 `%20`、空格、字面 `%50`、字母 `P` 四份不同内容在 `--media` 与 `--copy-media` 双链路均无冲突且逐字节一致）。
    - `P11.5-R2-L1`（Low）：**已闭环**（`src/exchange/media.ts:155,175-176`、`tests/media.test.mjs:96-103` 已补拦截 `image-set`/`cross-fade` 并收紧 `on[\w.-]+` 与大小写归一化 `xmlns` 校验）。
    - `P11.5-R2-L2`（Low）：**已闭环**（`src/exchange/importer.ts:101,115-117,208,228`、`src/exchange/panel.ts:182-212`、`public/lang/{cn,en}.json:10-13`、`tests/offline-world.test.mjs:468-477` 完整区分成功/含失败/暂停三态，进度仅写 `.textContent`、签收动态文本全部经 `esc()` 转义，零 XSS 风险）。
    - `P11.5-R2-L3` 与版本契约：**已闭环**（`package.json`、`package-lock.json`、`public/system.json`、`exporter/module.json`、`src/exchange/contract.ts:78-80` 全部统一输出 `1.2.4`，兼容 `1.2.2`/`1.2.3`/`1.2.4` 且维持旧版视觉字段隔离；`ROADMAP.md` 已同步模式 A 原路径 vs 模式 B/CLI 六类归整说明）。
  - **非阻塞备注（Low × 1，不阻断封板）**：`src/exchange/media.ts:155` 的 `(?:image-set|cross-fade)\s*\(` 预检作用于整份 SVG XML 字符串，若极少数合法静态 SVG 的 `<title>`/`<text>` 纯文本恰好包含字面 `image-set(` 或 `cross-fade(` 会保守拒收，属于安全优先的极低概率兼容边界，留作后续按需优化。

---

### [已复审 · 需返工] v1.2.3 · P11.5-RealServerMigration 独立审查收口补丁
- **交付版本**：`v1.2.3`（基于 `6149f16`；请用 `git diff 6149f16..HEAD` 核验）
- **本轮补丁范围**：
  - `P11.5-H1`（High，安全漏洞）：`passiveSVG()` 弃用 `\b`，改为严格无前缀开始/结束标签白名单、禁止 `xmlns:` 与任何带 `:` 标签名、收紧危险属性边界并拒绝注释/属性值内 `<`，补齐命名空间 SVG 攻击负例（`media.test.mjs`、`copy-media.test.mjs`）；
  - `P11.5-H2`（High）：`restoreMedia()` 增加与 `media-plan.ts` 对齐的可延后 `issue` 白名单，对源端魔数不符/危险 SVG/符号链接/复制冲突等失败条目无论目标 404 还是 200 均严拒写入 `paths` 并保留原失败原因，补真实 CLI/离线→`restoreMedia()` 端到端回归；
  - `P11.5-M1`（Medium）：`picker.ts` 预设子目录 `browse(target)` 失败时重置 `request` 并自动回退重试默认目录，两次均失败才提示，补回归测试；
  - `P11.5-M2`（Medium）：`pathParts()` 精准拦截编码/双编码穿越与控制符，放行合法字面 `%` 文件名（如 `100%beige.png` / `100%25beige.png`），补正反回归；
  - `P11.5-M3`（Medium）：系统、在线助手、离线转换器统一输出 `1.2.3`，`contract.ts` 兼容读取 `1.2.2`/`1.2.3` 与历史旧版，并在 `checkSource()` 严格拒绝旧版（`0.7.0`/`1.0.0` 及 `0.21.0`～`0.21.2`）携带新增视觉字段（加双语重转提示），补版本矩阵单测；
  - `P11.5-L1`～`P11.5-L4`（Low）与异构复核补强：非模块世界 `data/` 入 `scoped`、超大文件豁免限定 `DESTINATION/` 前缀、导出忽略脱离正文节点（含 Gemini 4 Neon 建议的嵌套备用视频源回归）、导入整包一次算分类、进度按已处理条数更新、文档明确区分模式 A 原路径手工复制与模式 B/CLI 六类归整。
- **验证结果**：
  - 独立门禁校验（自动调度官复跑）：`npm run validate:content` 通过（1,304 条），`npm test` 58 个测试文件、**2,287 项全部通过**（新增 14 项），`git ls-files resource` 为 0；
  - 开发侧完整构建：`VITEST_MAX_WORKERS=2 npm run package`（`tsc --noEmit`、系统/助手/样板三构建、独立样板与三份 ZIP `unzip -tq`）全绿；仅用原创合成夹具，未重新解压正式备份；Gemini 4 Neon 复核确认代码闭环无新回退。
- **审核结论**：**需返工**（`0 Critical / 0 High / 1 Medium / 3 Low`，未达到 `0 Critical / 0 High / 0 Medium` 封板门槛）
  - **独立门禁复跑（审查主管实测）**：基线 `6149f16..6032458`（27 文件，+364 / -77 行）；`npm run validate:content` 通过（1,304 条）、`npx tsc --noEmit` 通过、`npm test` 通过（58 文件 / 2,287 项）、`npm run build` 与 `npm run build:exporter` 通过；`git ls-files resource` 为 `0`。双子代理（`gpt-6.3-astra` 与 `gemini-4-neon`，均 `xhigh` + `long_context`）并行只读盲审并经主审源码逐行裁决。
  - **历史问题核验**：
    - `P11.5-H1`（High）：**已闭环**（`src/exchange/media.ts:145-188` 无前缀白名单标签 + 配对栈 + 严格引号属性状态机，彻底阻断 XML 命名空间前缀、`xmlns:`、非 SVG 默认 `xmlns`、事件/链接/样式属性与注释/属性内 `<`，实测 60+ 组攻防向量无同源 Stored XSS 绕过）。
    - `P11.5-H2`（High）：**已闭环**（`src/exchange/media.ts:30-35,202-204,473-488`、`src/exchange/media-plan.ts:53` 共用 `canDeferMedia()`，非可延后失败条目在 `HEAD` 前即拒写并保留原失败原因，格式/SVG 校验提前至超限判定之前）。
    - `P11.5-M1`（Medium）：**已闭环**（`src/exchange/picker.ts:120-127` 预设目录抛错/reject 时复检控件与权限、清空 `request` 并单次回退默认目录）。
    - `P11.5-M2`（Medium）：**部分闭环**（`media.ts:85-109` 本身已正确放行 `100%beige.png` 并拦截多层编码穿越/控制符，但暴露了 `offline/assets.ts:18-19` 对已解码文件名的二次解码缺陷，见下 `P11.5-R2-M1`）。
    - `P11.5-M3`（Medium）：**已闭环**（`src/exchange/contract.ts:78-113`、`panel.ts:29`、`public/lang/{cn,en}.json:10` 与三份清单统一 `1.2.3`，双向拦截旧版携带全部 8 项新增视觉字段并附双语重转提示）。
    - `P11.5-L1`～`P11.5-L4`：**已闭环**（`offline/assets.ts:15`、`media.ts:480-482`、`exporter.ts:92`、`importer.ts:110-116,150,226`、`visual.ts:64-76` 及 `README.md`/`docs/` 均已落地）。
  - **Medium（1 项，阻断封板）**：
    - **`P11.5-R2-M1`（`src/exchange/offline/assets.ts:14-21`）**：离线媒体路径二次解码导致含字面 `%<hex><hex>` 文件名改名或转换中止（关联 `P11.5-M2` 回归，两位独立盲审专家同时捕捉）。`assets.path()` 在第 14–17 行将 `normalized` 经 `decodeURIComponent` 得到磁盘文件系统名 `relative` 并命中 `files.get(relative)` 后，第 18–19 行直接将**未重新编码**的 `relative` 拼入 `local` 再调用 `normalizeMedia(local)`，触发 `decodePart()` 对字面 `%20`/`%50` 执行二次解码（例如磁盘实际文件 `art/100%20beige.png` 经输入 `art/100%2520beige.png` 会被错误归一为 `pf1-offline/src-<id>/art/100%20beige.png` 即空格文件名，与 `media.ts:94` “keep the first decoding as the actual filename” 不变量冲突）。若同目录同时存在 `art/100%20beige.png` 与 `art/100 beige.png`（不同内容），第 21 行将抛出 `Ambiguous offline media path` 直接中止整个离线世界转换；无冲突时也会生成与实际磁盘文件不符的清单路径。
      - **整改要求**：在 `src/exchange/offline/assets.ts:18` 构造 `local` 时对 `relative` 按 `/` 分段重新编码（`relative.split("/").map(encodeURIComponent).join("/")`），并补充同目录共存 `100%20beige.png` 与 `100 beige.png`（内容不同）的离线转换端到端回归测试。
  - **Low（3 项，非阻塞，建议顺手收口）**：
    - **`P11.5-R2-L1`（`src/exchange/media.ts:154-155,175-176`）**：SVG 静态校验纵深加固——补充拦截 `image-set\s*\(` / `cross-fade\s*\(`（防同源直开 `.svg` 时经 `mask` 属性发起被动外链图片请求，非 XSS），并将属性名检查收紧为 `/^(?:on[\w.-]+|href|src|style)$/i` 与 `pair[1].toLowerCase()==="xmlns"`。
    - **`P11.5-R2-L2`（`src/exchange/importer.ts:205-209,225-226`、`src/exchange/panel.ts:181-194`）**：单笔写入异常设 `a.status = "failed"` 时不会置 `result.paused`，循环结束仍调用满额进度回调；建议在面板状态/进度文案上区分“全部成功”与“处理结束（存在失败项）”。
    - **`P11.5-R2-L3`（`ROADMAP.md:79-80`）**：顺手在 `ROADMAP.md` 同步一句“模式 A 按原路径手工复制、模式 B/CLI 按六类归整”的边界说明，与 `README.md` 和验收文档保持一致。

---

### [待审核] v1.2.2 · P11.5-RealServerMigration 正式服真实迁移媒体与视觉修复（含媒体按用途归整与选图器预设目录）
- **交付版本**：`v1.2.2`（基于 `4da8148`；请用 `git diff 4da8148..HEAD` 核验）
- **本轮开发任务范围（P11.5-RealServerMigration）**：
  1. **任意自定义目录合法媒体抓取与精准安全边界（`src/exchange/media.ts`、`media-plan.ts`、`offline/assets.ts`）**：解除对 `worlds/` 等合法媒体目录的正则误杀，无差别识别 `Data/` 下任意自定义目录中的合法图片/音视频，支持数字缓存后缀、中文/空格/标点/URL 编码与静态图形安全检查后的 `.svg`（不放行数据库 `.ldb`/`.db`/`.json`/配置/凭据目录或 `..` 路径穿越）；离线兼容错后缀 PNG（不转码、按真实格式更正落盘后缀）与脱离父场景的孤立测量模板；
  2. **缺失媒体路径忠实保留与视觉字段补全（`src/exchange/mapping.ts`、`exporter.ts`、`visual.ts`、`offline/convert.ts`、`scene.ts`）**：仅对已列清单且确认缺文件的合法本地路径延后保留写入目标文档（未申报或校验失败仍拒写），支持“先导后拷”与“先拷后导”；在线导出补齐 `Actor.prototypeToken`（纹理与尺寸/缩放）、`Scene.tiles` 基础几何与纹理、`Scene.navigation`、`Scene.background` 偏移/缩放、离线/在线完整日志页与富文本图片路径归一化；
  3. **非 HTTPS 纯 JS SHA-256 与大服媒体迁移闭环（`src/exchange/media.ts`、`exporter.ts`、`tools/convert-world.mjs`、`tools/copy-media.mjs`）**：用纯 JS SHA-256 替换 `crypto.subtle` 解决非 HTTPS HTTP 服务器媒体校验崩溃（私聊加密仍保持 HTTPS/localhost 安全要求）；在线助手提供模式 A（轻量数据 + 待复制媒体目录/文件清单）与模式 B（按需随包去重）；离线 CLI 新增 `--copy-media` 直拷并按用途归整全部引用媒体；
  4. **媒体按用途归整与原生选图器预设目录（`src/exchange/media-plan.ts`、`picker.ts`、`panel.ts`、`public/templates/*.hbs`、`src/character/*.ts`）**：导入/搬运媒体按用途归整至 `pf1-reborn-media/{actors,tokens,scenes,items,journals,audio}/`（保留内容哈希去重防覆盖，同时兼容复用既有旧散列路径）；新系统选图器在默认图标或空路径时自动打开对应分类预设目录（保留用户自定义路径、遵守 Foundry 权限、目录不可用优雅回退）；修复导入进度弹窗硬编码文案为双语 i18n 与百分比进度；
  5. **隐私与版权红线**：`.gitignore` 新增 `/resource/`，全仓、测试、文档与构建产物零正式服账号/角色名/世界名/剧情/媒体泄露，所有自动化回归采用原创脱敏合成夹具。
- **明确非目标（不审作缺漏）**：不通过重导覆盖已损坏的旧版导入卡（旧版缺失字段须重新导出至空世界）；不还原第三方模块动态脚本/触发器；`--copy-media` 面向已解压本地世界备份（Linux `/proc`、不跟随符号链接、不处理压缩归档）；私聊解锁/加密仍须安全上下文。
- **关键文件与产出**：`.gitignore`、`exporter/module.json`、`src/exchange/{contract,exporter,importer,mapping,media,media-plan,panel,picker,private,visual}.ts`、`src/exchange/offline/{assets,convert,scene}.ts`、`tools/{convert-world,copy-media,world-level,licenses}.mjs`、`public/templates/{actor,item,spell}.hbs`、`tests/{copy-media,media-picker,media-plan,exchange,media,offline-world,world-level}.test.mjs`、`docs/p11.5-real-migration-acceptance.md`、`docs/p11.5-real-migration-deferred-issues.md`、`docs/p9-world-import-cli.md`。
- **重点审核焦点**：
  1. **任意自定义目录媒体抓取与防越权/防泄密红线**：确认放行 `Data/` 下任意奇异自定义目录中合法媒体（含 `worlds/<id>/...`、中文/空格/标点/`%20`/数字缓存后缀/安全 `.svg`）的同时，仍严格阻断 `..` 路径穿越、符号链接、`Config/`、`worlds/<id>/data/`、`.ldb`/`.db`/`.json`/凭据与非媒体文件；相对 `data/` 不回退至世界数据库目录；
  2. **按用途归整 `pf1-reborn-media/{actors,tokens,scenes,items,journals,audio}/`、去重防覆盖与旧路径兼容**：核查在线模式 A/B 与离线 `--copy-media` 的六类目录归整、内容哈希防覆盖、冲突报错不静默覆盖、旧散列路径兼容复用，以及“仅已列清单且缺文件才延后保留路径、未申报或校验失败拒写”；
  3. **选图器预设目录、视觉字段、非 HTTPS 兼容与弹窗 i18n**：核查默认图标/空路径自动打开对应预设目录且保留已有自定义路径/玩家权限边界/目录不可用回退；核查 `prototypeToken`/`Scene.tiles`/`Scene.navigation`/日志页/富文本图片导入与 v1（`0.7.0`/`1.0.0`/`1.2.2`）及离线（`0.21.0`～`1.2.2`）向后兼容；纯 JS SHA-256 正确性、弹窗双语与百分比无 XSS；
  4. **隐私与仓库洁净度**：确认 `/resource/` 已忽略且零跟踪文件，全仓与 `dist/` 零正式服私密信息或第三方版权内容泄露，`1.2.2` 元信息与第三方许可证清单一致。
- **验证结果**：
  - 独立门禁校验（自动调度官复跑）：`npm run validate:content` 通过（1,304 条），`npm test` 58 个测试文件、**2,273 项全部通过**（新增 41 项），`git ls-files resource` 为 0；
  - 开发侧完整构建与隔离双链路真机验收：`VITEST_MAX_WORKERS=2 npm run package`（`tsc --noEmit`、系统/助手/样板三构建、独立样板与三份 ZIP `unzip -tq`）全绿；隔离 Foundry 13.351/11.11 → 14.360 在线与离线双链路各新建 1,758 文档（失败 0、重导新增 0）、1,774/1,774 路径与 HTTP 200、1,773/1,773 图像解码、15/15 导航、6/6 日志页、316 文件与源 SHA-256 一致、90 MiB 合成音频直拷通过、5 处原生选图器正确；Gemini 4 Neon 首审 2 High + 2 Medium 已修复并复核闭环；临时服务与解压副本已全部清理。
- **审核结论**：**需返工（0 Critical / 2 High / 3 Medium / 4 Low，未达 `0 Medium` 封板门槛）**（2026-12-16，审查主管 + `gpt-6.3-astra` / `gemini-4-neon` 双路 `xhigh` 独立盲审交叉实证，审阅基线 `4da8148..e788d2f`）
  - **主管实测基线**：`npm run validate:content`（1,304 条）、`tsc --noEmit`、`npm run build`、`npm run build:exporter`、`npm test`（58 文件 / 2,273 项，+41 项）全通过；`.gitignore` 含 `/resource/` 且 `git ls-files resource` 为 0；主系统与导出助手两份 `THIRD-PARTY.txt` 与实际打包依赖完全一致，未检出正式服私密信息或 Paizo PI 专名泄露。
  - **已核验通过的核心能力**：`tools/copy-media.mjs` 基于 Linux `/proc/self/fd` + `O_NOFOLLOW` + `nlink===1n` 的防符号链接/硬链接/TOCTOU 与按摘要锁原子发布、任意自定义目录与数字缓存后缀/错后缀 PNG 识别、`pf1-reborn-media/{actors,tokens,scenes,items,journals,audio}/` 六类归整与旧散列目录 `pf1-reborn-media/<hash>/<hash>.<ext>` 复用、选图器权限与保留自定义路径、视觉字段（`prototypeToken`/`tiles`/`navigation`/`background`/日志页补回）、纯 JS `@noble/hashes/sha2` 兼容非 HTTPS 且私聊加密仍守安全上下文、弹窗双语 i18n 零 XSS。
  - **High（封板前必修复，2 项）**：
    - `P11.5-H1` **`passiveSVG()` 使用 `\b` 词边界校验白名单标签，可被合法 XML 命名空间前缀绕过（同源 Stored XSS）**：`src/exchange/media.ts:127-130`（调用方 `tools/copy-media.mjs:348`、`media.ts:213`）。因 `:` 为非词字符，`<svg:script>alert(1)</svg:script>`、`<g:script xmlns:g="http://www.w3.org/1999/xhtml">`、`<g:foreignObject>`、`<svg:use>` 均实测通过 `passiveSVG()` 并落盘至目标同源 Data。整改：弃用 `\b`，改用严格开始/结束标签白名单 `<(?:tag)(?=[\s/>])` 与 `<\/(?:tag)\s*>`，明确禁止 `\bxmlns:` 及任何带 `:` 的标签名；危险属性边界收紧为 `(?:^|[\s"'/:])(?:on[\w-]+|href|src|style)\s*=` 并拒绝注释/属性值内 `<`；补上述 SVG 攻击回归测试。
    - `P11.5-H2`（双路共识）**`restoreMedia()` 未校验 `row.issue`，导致源端判定魔数不符、危险 SVG、符号链接或复制回读冲突的失败条目在导入时仍被延后写入目标文档（200 时甚至零告警放行）**：`src/exchange/media.ts:413-427,452-458`、`tools/copy-media.mjs:365,377`、`src/exchange/offline/assets.ts:32`。整改：在 `media.ts` 维护明确的可延后 `issue` 白名单（与 `media-plan.ts:6-11` 对齐），`restoreMedia()` 在 `!row.included` 入口若 `row.issue` 不在白名单内即抛普通 `Error`（非 `MissingMedia`），确保 404/200 均严格拒写 `paths` 并保留原失败原因进入 `issues`；补 CLI 冲突/危险 SVG/魔数不符走真实 `restoreMedia()` 的端到端回归。
  - **Medium（封板前必修复，3 项）**：
    - `P11.5-M1` **选图器最终 `picker.browse(target)` 失败时未回退至默认目录**：`src/exchange/picker.ts:112-125`。`bindCore` 已拦截原生按钮点击，若 `picker.browse(target, {render: false})` 异常则直接弹告警退出，用户无法继续选图。整改：当 `target` 非空且 `picker.browse(target, ...)` 失败时，重置 `picker.request = ""` 并回退调用 `await picker.browse(undefined, {render: false})`，仍失败再提示；补回归测试。
    - `P11.5-M2` **合法字面百分号文件名（如 `100%beige.png` / `100%25beige.png`）被 `forbidden` 误拒**：`src/exchange/media.ts:75-87`。`pathParts()` 解码后再用 `%[\da-f]{2}` 拦截，误杀所有字面 `%` 后恰跟两位十六进制字母的合法路径。整改：改为精准拦截编码/双编码路径穿越（如 `%2e`/`%2f`/`%5c`/`%25` 复原后含危险段或控制符）而非一刀切禁止字面 `%[0-9a-f]{2}`，补合法 `%beige` 与双编码穿越正反回归测试。
    - `P11.5-M3` **离线导出版本未升级至 `1.2.2`，且新增视觉字段未按来源版本隔离**：`src/exchange/contract.ts:78-105`、`src/exchange/offline/convert.ts:155-160`。整改：将 `offlineExporter` 升为 `"1.2.2"`（保留 `0.21.0`/`0.21.1`/`0.21.2` 兼容），在 `checkSource()` 中对旧版 `0.7.0`/`1.0.0` 与 `0.21.0`～`0.21.2` 拒绝 `1.2.2` 新增视觉字段，补版本矩阵单测。
  - **Low（非阻断，可顺手整理，4 项）**：
    - `P11.5-L1` `src/exchange/offline/assets.ts:15` 非模块世界将 `data/` 纳入 `scoped` 对齐 `copy-media.mjs:306`；`src/exchange/media.ts:419` 超 30 MiB 流式校验豁免补 `asset.url.startsWith(`${DESTINATION}/`)`。
    - `P11.5-L2` `src/exchange/exporter.ts:92` 补 `if (!img.parentNode) continue;` 防 `<video src><source src>` 多余清单项；`src/exchange/importer.ts:148` 可在循环前统一算全局 `mediaCategories`。
    - `P11.5-L3` 文档明确区分模式 A 为原路径手工复制、模式 B 与 CLI `--copy-media` 执行六类归整。
    - `P11.5-L4` `src/exchange/importer.ts:113-129` 进度回调调整为当前文档处理完成后更新计数，避免写入前即显示 100%。

---

### [已封板] v1.2.1 · P11-GMPrep 独立审查收口补丁
- **交付版本**：`v1.2.1`（基于 `4240747`；请用 `git diff 4240747..HEAD` 核验）
- **本轮补丁范围**：
  - `P11-H1`（High）：`checkClear()` 检出已开始的本批次 `combat.started` 并抛出 `LabError("Pending")`，即使无待结算事件亦拒绝误清场；
  - `P11-H2`（High）：保留 `a.system.secret || a.prototypeToken?.hidden || original.hidden` 使隐藏 NPC 棋子与先攻条不曝光，且 `party()` 排除隐藏 PC；
  - `P11-M1`（Medium）：`rating.ts` 导出 AoN 离散阶梯 `crStep(cr)` 修复分数 CR（1/8～1/2）在 `APL=0/1` 时的难度档位计算；
  - `P11-M2`（Medium）：双向通道批次保存两端 Region 原生内容指纹，撤销前先全量核对两端未篡改再统一删除（并在边界文档说明无快照旧通道不自动删除）；
  - `P11-M3`（Medium）：`checkClear()` 跨全 `game.scenes` 检查是否存在已跨图迁移的本批棋子，命中抛 `Conflict` 防遗留孤儿棋子；
  - `P11-M4`（Medium）：迁移预检网格标定二次打开保留原始画幅与独立初始草案（保留小数测量、`scaleMap` 与 `translate` 选项，取消缩放还原原始画幅）；
  - `P11-M5`（Medium）：同场景存在未清场遭遇与网格批次间增加依赖保护，防止互相锁死导致永久 `Conflict`；
  - `P11-L1`～`P11-L4`（Low）：音乐恢复保护 GM 人工切曲、画幅缩放像素上限与统一标题截断、目标 CR 离散档位输入、网格入口统一任意正方格、补充克隆全流程与 `loadImage()` 跨域拦截回归。
- **验证结果**：
  - 独立门禁校验（自动调度官复跑）：`npm run validate:content` 通过（1,304 条），`npm test` 55 个测试文件、**2,232 项全部通过**（新增 16 项）；
  - 开发侧完整构建：`VITEST_MAX_WORKERS=2 npm run package`（`tsc --noEmit`、系统/助手/样板三套构建、独立重建样板与三份 ZIP `unzip -tq`、核心包隔离）全通过；Gemini 4 Neon 独立复核未发现显著问题。
- **审核结论**：**通过（P11-GMPrep 正式验收封板）**（2026-12-16，审查主管 + `gpt-6.3-astra` / `gemini-4-neon` 双路 `xhigh` 独立盲审仲裁，审阅基线 `4240747..50e5406`）
  - **主管实测基线**：`npm run validate:content`（1,304 条）、`tsc --noEmit`、`npm run build`、`npm run build:exporter`、`npm test`（55 文件 / 2,232 项，+16 项）全部通过。
  - **逐项闭环确认**：`P11-H1`（`src/prep/generate.ts:29` `checkClear()` 拦截已开始战斗 `combat?.started` 并抛 `Pending`，不误伤失败补偿或未开始战斗）、`P11-H2`（`generate.ts:134-135,146,253,261-265` 合并 `system.secret || prototypeToken?.hidden || original.hidden` 保护埋伏 NPC 棋子与先攻条，`encounter.ts:27` `party()` 同步排除隐藏 PC）、`P11-M1`（`rating.ts:2-7`、`encounter.ts:117-119` 离散阶梯 `crStep(cr)` 实测 `APL=0/1/4` × 9 档 CR 全部 27 组合与 AoN 表 12-1 一致）、`P11-M2`（`pair.ts:41-72,93-96`、`generate.ts:35,169,251` 双向通道与困难地形 Region 均保存原生内容指纹、撤销前全量预检两端未篡改再统一删除，无快照旧通道保守拒删与边界文档一致）、`P11-M3`（`generate.ts:51-54` 跨全部 `game.scenes` 拦截跨图迁移的本批棋子含关联 PC）、`P11-M4`（`import-grid.ts:9,25-35`、`grid-panel.ts:9,18,124-125,305-308` 原始画幅与独立初始草案分离，保留小数测量、`scaleMap`、`translate` 并支持取消缩放还原原画幅）、`P11-M5`（`store.ts:87-89,119-120` 禁止同图未清场遭遇叠加网格标定并保证逆序撤销）、`P11-L1`～`P11-L4`（音乐曲目快照防误停 GM 人工切曲、`calibration.ts:75` 画幅 65,536 上限与 `store.ts:46` 512 字符统一标题截断、`encounter-panel.ts:424-426` 目标 CR 离散校验、`index.ts:13,86` 网格入口统一任意正方格、克隆全流程与 `loadImage()` 跨域拦截回归及 `1.2.1` 清单一致）均已核验通过。
  - **残留问题**：`Critical: 0` / `High: 0` / `Medium: 0`（满足封板门槛）。仅记录 2 项非阻断 `Low` 防御性备忘：`P11-R-L1`（`src/prep/store.ts:119` 后置网格检查仅针对未公开发布的 `v1.2.0` 快照若存在 `E(clearing)+G(done)` 理论中断态可加 `b.phase==="done" &&` 兜底，正常 `v1.2.1` 不可达）；`P11-R-L2`（`generate.ts:110` 仅对未发布 `v1.2.0` 无 `playing` 旧回执可按 `phase!=="building"` 保守跳过音乐恢复，不影响 `v1.2.1` 新批次）。

---

### [待审核] v1.2.0 · P11-GMPrep GM 备团百宝箱（随机遭遇延迟生成 + 双向通道 Region 预设 + 交互式网格标定助手）
- **交付版本**：`v1.2.0`（基于 `5e8a59b`；请用 `git diff 5e8a59b..HEAD` 核验）
- **本轮开发任务范围（P11-GMPrep）**：
  0. **可关闭模块域与权限隔离（`src/preferences.ts`、`src/prep/index.ts`、`src/prep/store.ts`）**：新增世界级 `gmPrep` 开关（默认开启，接入跨世界配置同步且仅同步布尔开关，零导出预设/小队/场景名/批次）；配置、预设与撤销句柄存入当前世界受限账本 `world.rebornledger`，仅限指定在线 GM 打开与写入，普通玩家零入口且不可调用内部写入接口；
  1. **轻量级 GM 随机遭遇生成面板（`src/prep/rating.ts`、`treasure.ts`、`encounter.ts`、`encounter-panel.ts`、`generate.ts`、`public/prep-encounter.css`）**：配置、抽图、抽怪、重掷与保存轻量 JSON 预设期间严格零场景/文档写入；生物筛选严格遵守 P10 书目开关与 Ban List；按 AoN 表 12-1～3 实时核算 APL、五档总 CR/XP 难度，按表 12-5（慢/中/快三档）或手填 gp 预览战利品并复用 CRB-2/P4 配方；点击生成后严格延迟执行——先准备场景（复用非活动原图或克隆）、再投放 NPC/P4 宝箱/环境暗度与困难地形 Region/先攻/BGM、**最后一步**才拉入预设 PC 小队并激活场景；支持故障自动补偿与批次一键清场撤回（不误删原图对象或已分赃财物）；
  2. **一键双向楼梯 / 跨图传送门 Region 预设（`src/prep/pair.ts`、`space.ts`、`src/lab/passage.ts`）**：复用 P6-B 原生 `Scene Levels` + `Region` 转场机制，避墙与冲突校验后一键生成互相指向的双向配对原生 Region 并支持一键撤销；
  3. **交互式地图网格对齐助手（`src/prep/calibration.ts`、`grid.ts`、`grid-panel.ts`、`import-grid.ts`、`public/prep-grid.css`）**：接入场景目录、场景配置与 P2/P9 迁移预检（仅 GM 可见）；支持 `3×3`/`5×5` 及自定义 `N×M` 拉框反算 `grid.size` 与 `shiftX/shiftY`、高对比辅助网格与键盘微调（应用前零写入）、可选等比缩放画幅与同步平移已有墙/灯/棋子，以及串行快照一键撤销与进行中战斗/待恢复冲突拦截。
- **明确非目标（不审作缺漏）**：遭遇/通道限 5 尺正方格；14.360 `grid.size`（≥20）与 `shiftX/Y` 为宿主整数约束，不重编码原图；清场不撤销已完成的 P4 分赃；已知 14.360 宿主在受限合集更新时的客户端 `_source` 控制台日志按既有安全边界未放松合集权限。
- **关键文件与产出**：`src/prep/*`、`public/prep-encounter.css`、`public/prep-grid.css`、`src/preferences.ts`、`src/economy/ledger.ts`、`src/lab/passage.ts`、`src/exchange/{importer,mapping,panel}.ts`、`tests/prep.test.mjs`、`tests/prep-treasure.test.mjs`、`tests/prep-calibration.test.mjs`、`tests/prep-encounter-panel.test.mjs`、`docs/p11-gmprep-acceptance.md`、`docs/p11-gmprep-deferred-issues.md`。
- **重点审核焦点**：
  1. **权限隔离与隐私边界**：仅指定在线 GM 可见可写，普通玩家不可借随机遭遇、预设、双向通道或网格助手窥探秘密场景/隐藏 NPC 或触发任何写库；跨世界配置同步仅同步 `gmPrep` 布尔开关，零泄露私有预设/小队/批次/场景名；
  2. **延迟执行顺序、故障补偿与精准清场**：配置与保存预设零遭遇文档写入；提交时严格确保 PC 入场与场景激活为最后一步；中途失败自动补偿回滚；清场/撤销严格限定本批次句柄与未篡改快照、绝不误删原图棋子/区域/他人战斗或已分赃物品；
  3. **规则核算与 P10/P4/P6-B 联动**：AoN 五档 CR/XP 与三档财富表公式无误；随机抽怪与列表严格遵守 P10 书目开关与 Ban List；宝箱对接 P4 原生分赃零破坏；双向 Region 避贴边实墙、落点不落入回程触发区；
  4. **网格标定数学精度、冲突拦截与合规**：`3×3`/`5×5` 反算、可选画幅缩放与墙/灯/棋子同步平移/撤销的坐标一致性，存在活动战斗（含未绑定场景全局战斗）或待恢复状态时拒绝覆盖；UI 零 XSS/HTML 注入，版本 `1.2.0` 与 `GPL-3.0-or-later`/`OGL-1.0a.txt` 完整无 PI 专名泄露。
- **验证结果**：
  - 独立门禁校验（自动调度官复跑）：`npm run validate:content` 通过（1,304 条），`npm test` 55 个测试文件、**2,216 项全部通过**（新增 48 项）；
  - 开发侧完整构建与隔离双端真机验收：`VITEST_MAX_WORKERS=2 npm run package`（`tsc --noEmit`、系统/助手/独立样板三构建、三份 ZIP `unzip -tq`）全绿；Foundry 14.360 中文 GM + 英文 PC 隔离世界完成零投放预览、P10 排除、克隆与复用严格延迟提交、P4 60 gp 平分与清场复原、故意拒建战斗自动补偿、双层与跨图往返实走及撤销、`5×5` 网格反算/平移/撤销、离线导入预检标定及关闭 `gmPrep` 验证；原服无污染恢复；Gemini 4 Neon 复核指出的 5 项边界（暗度保护、原图删除清理、已删音轨保护、贴墙落点、全局战斗冲突）已修复并复看闭合。
- **审核结论**：**需返工（0 Critical / 2 High / 5 Medium / 4 Low，未达 `0 Medium` 封板门槛）**（2026-12-16，审查主管 + `gpt-6.3-astra` / `gemini-4-neon` 双路 `xhigh` 独立盲审交叉实证，审阅基线 `5e8a59b..191c314`）
  - **主管实测基线**：`npm run validate:content`（1,304 条）、`tsc --noEmit`、`npm run build`、`npm run build:exporter`、`npm test`（55 文件 / 2,216 项，+48 项）全通过；`dist/pf1-reborn/` 含 `LICENSE`、`OGL-1.0a.txt`、`THIRD-PARTY.txt`，宽口径 PI 专名扫描 15 文件零命中。
  - **已核验通过的核心防线**：指定在线 GM 隔离与 `gmPrep` 关闭零入口、跨世界配置仅同步布尔 `gmPrep` 零私密泄露、浏览零建账本、配置/抽怪/保存预设零遭遇写入、延迟提交顺序（PC 入场与激活场景最后执行、拒复用活动图、不代 PC 掷先攻）、AoN 表 12-2/12-5 数值（60 档财富与 30 档 XP 全准）、P10 书目/Ban List 遵守与 P4 宝箱平分、网格标定数学与 `grid-panel.ts` 零 XSS/同源图片校验、两份 CSS 严格作用域隔离及 `1.2.0` 合规元信息均核验通过。
  - **High（封板前必修复，2 项）**：
    - `P11-H1` **清场可直接删除已经开始的本批次战斗及参战棋子**：`src/prep/generate.ts:24-32,74-78`。`checkClear()` 漏检本批次 `combat.started`，且其他战斗冲突循环排除了 `c === combat`（`pending(c)` 仅检查未结结算），导致 GM 正式开战推进回合后误点清场会直接删除进行中战斗与棋子。整改：在 `checkClear()` 增加 `if (combat?.started) throw new LabError("Pending");`（要求先结束战斗再清场），补已开始且无 `pending` 结算时的拒绝清场回归。
    - `P11-H2` **仅通过 `prototypeToken.hidden` 标记的隐藏 NPC 在生成遭遇时被强制显形并暴露至先攻栏**：`src/prep/generate.ts:120-124,240-243`、`src/prep/encounter.ts:27`。`generate.ts:123` 写死 `hidden: !friendly && !chest && a.system.secret`，覆盖了 `getTokenDocument()` 从 `a.prototypeToken.hidden` 继承的 `true`，导致仅勾选原生“原型隐藏”的埋伏 NPC 投放后棋子与先攻条全部 `hidden: false`、切图瞬间向玩家曝光；`encounter.ts:27` `party()` 亦漏判 `!a.prototypeToken?.hidden`。整改：`generate.ts:123` 改为 `hidden: !friendly && !chest && Boolean(a.system.secret || a.prototypeToken?.hidden || original.hidden)`，`encounter.ts:27` 补 `&& !a.prototypeToken?.hidden`，补回归测试。
  - **Medium（封板前必修复，5 项）**：
    - `P11-M1` **分数 CR（1/8～1/2）难度档位误用实数差 `cr - apl`，导致 1 级小队难度系统性偏高 1～2 档**：`src/prep/encounter.ts:117-119`、`src/prep/rating.ts:2`。按 AoN 表 12-1 分数 CR 为离散阶梯（`1/2→0, 1/3→-1, 1/4→-2, 1/6→-3, 1/8→-4`），现行 `cr - apl` 使 4 人 1 级队（APL 1）打 CR 1/2 或 1/8 均误判“标准”、3 人 1 级队（APL 0）打 CR 1/8 误判“挑战”（应为“简单”）。整改：在 `rating.ts` 导出 `crStep(cr)`，`encounter.ts:117` 改为 `crStep(cr) - apl`，补 `APL = 0 / 1` 分数 CR 五档难度回归。
    - `P11-M2` **双向通道 Region 撤销仅核对 `prepBatch` 旗标，未核对内容快照且无两阶段预检**：`src/prep/pair.ts:40-49,55-70`、`src/prep/store.ts:30-39`。GM 用既有 P6-B 工具重配通道目标/困难地形/形状后 `prepBatch` 仍在，撤销会误删被重配的 Region，且逐端校验可能造成半撤销。整改：批次保存每个 Region 的规范化内容快照（`shapes`/`levels`/`hidden`/`passage`/`difficult` 等），`removeRegions()` 先全量预检两端均匹配再删除，补回归测试。
    - `P11-M3` **跨图移动后的本批次 PC 棋子在清场时残留且批次被移除**：`src/prep/generate.ts:33-50,79-85`。P6-B 跨图迁移保留棋子 ID 于目标场景，但 `checkClear()` 只查原场景 `scene.tokens` 与 `b.actors`（不含 PC），导致 PC 跨图离开后清场会在目标图遗留孤儿棋子并删掉批次。整改：`checkClear()` 跨全部 `game.scenes` 检查是否存在 `s !== scene && b.tokens.includes(t.id)` 的迁移棋子，命中抛 `Conflict` 阻止清场，补回归测试。
    - `P11-M4` **迁移预检重复打开同一地图标定时覆盖原始画幅并静默重置 `translate` 开关**：`src/prep/import-grid.ts:23-24`、`src/prep/grid-panel.ts:107-121`。`...drafts.get(row.uuid)` 覆写原始 `width/height/size/shift`，且 `gridPanel` 未恢复 `translate.checked`，二次打开确认会静默丢弃同步平移且无法取消画幅缩放。整改：`gridPanel` 保持原始 `scene` 几何作为 `input`，通过独立初始草案恢复 `size`/`shiftX`/`shiftY`/`scaleMap`/`translate`，补二次打开应用与导入回归。
    - `P11-M5` **遭遇与网格同场景批次缺少依赖保护，清场后致网格快照永久无法撤销**：`src/prep/store.ts:84-86`、`src/prep/grid.ts:41-52`。在未清场遭遇图上做网格标定会将遭遇棋子录进网格快照，先清场遭遇即令网格撤销永久 `Conflict`。整改：对同场景未清场遭遇禁止叠加网格标定（或在遭遇清场前禁止存在后续同场景网格批次），补回归测试。
  - **Low（非阻断，可顺手带入，4 项）**：
    - `P11-L1` `src/prep/generate.ts:62-72,185-190`：音乐撤销记录生成后播放曲目快照，若 GM 后续人工切曲则比照暗度跳过停止/切回。
    - `P11-L2` `src/prep/calibration.ts:71-75`：画幅等比缩放增加合理最大像素上限（如 `<= 65536`）；`src/prep/store.ts:41` `start()` 统一 `title.slice(0, 512)` 截断。
    - `P11-L3` `src/prep/encounter-panel.ts:31-35`：目标 CR 输入仅接受 `ratings` 支持的离散档位；`src/prep/index.ts:12-15,82-84` 网格助手入口放宽至任意正方格（与核心 `grid.ts:29` 对齐）。
    - `P11-L4` 补充克隆场景完整端到端单测与 `grid-panel.ts` `loadImage()` 跨域/非图协议拦截单测。

---

### [已封板] v1.1.1 · P10-ContentGovernance 独立审查收口补丁
- **交付版本**：`v1.1.1`（基于 `2bcd68d`；请用 `git diff 2bcd68d..HEAD` 核验）
- **本轮补丁范围**：
  - `P10-M1`（Medium）：`registry.ts` 为 `type === "gear"` 扩展条目增加受校验可选 `subtype`（默认 `"gear"`，非装备及未知子类拒注）；样板模块补 `"subtype": "gear"` 并重打独立 ZIP；`search.ts` 合并内置与外部子类投影筛选并输出 `hit.subtype`，补系统 API 与真实 MCP 路由联合回归；
  - `P10-M2`（Medium，采用方案 B）：在 `docs/p10-governance-deferred-issues.md` 与 `integrations/foundry-mcp-bridge/README.md` 明确写明“原生保留既有权益、MCP 外部申请保守禁排”，并在 `tests/item-request.test.mjs` 补充针对真实 `requestItemUse()` 的关书/禁令/缺包及待批期间改策略回归；
  - `P10-L1`～`P10-L6`（Low）：`dataOnly` 节点预算适配 5,000 条七职业绑定清单、中文历史警示去重与纯文本 `dataset.tooltipText`、缺包只读补查 `spent` 收据、补齐两条体型法术页码（277/330）、同步 `ROADMAP.md` 测试计数、补齐扁平点路径/非指定 GM/面板非法输入/原位 `0→1` 增栈及无 `contentId` 配方消耗品回归；
  - 异构复核补修（Gemini 4 Neon）：为战斗撤销药水/卷轴返还补充仅限当前战斗原物品实例、事件、指定 GM、原收据与确切字段的精准核验，杜绝伪造事件号或篡改数量绕过增栈检查（`tests/encounter.test.mjs` 全链回归）。
- **验证结果**：
  - 独立门禁校验（自动调度官复跑）：`npm run validate:content` 通过（1,304 条），`npm test` 51 个测试文件、**2,168 项全部通过**（新增 14 项）；
  - 开发侧完整构建：`npm run package`（`tsc --noEmit`、双构建）、独立样板重打及三份 ZIP `unzip -tq` 全通过，核心 ZIP 不含样板目录或标识；Gemini 4 Neon 复核确认无剩余阻断。
- **审核结论**：**通过（P10-ContentGovernance 正式验收封板）**（2026-12-16，审查主管 + `gpt-6.3-astra` / `gemini-4-neon` 双路 `xhigh` 独立盲审仲裁，审阅基线 `2bcd68d..d162ab7`）
  - **主管实测基线**：`npm run validate:content`（1,304 条）、`tsc --noEmit`、`npm run build`、`npm run build:exporter`、独立样板构建与 `npm test`（51 文件 / 2,168 项，+14 项）全部通过。
  - **逐项闭环确认**：`P10-M1`（`src/governance/registry.ts:16-18,105` 扩展装备 `subtype` 枚举与非装备拒注、`integrations/pf1-reborn-sample-pack/module.json:24` 补 `"subtype":"gear"`、`src/content/search.ts:60-61,93,104` 合并内外部子类先筛后截断，系统 API 与真实 MCP 路由联合回归通过）、`P10-M2`（方案 B 边界明确写入 `docs/p10-governance-deferred-issues.md:6` 与 `integrations/foundry-mcp-bridge/README.md:35`，`tests/item-request.test.mjs:281-303` 实测真实 `requestItemUse()` 覆蓋关书/禁令/缺包及待批期间改策略零落账）、`P10-L1`～`P10-L6`（200,000 节点预算覆盖 5,000 条七职业绑定清单、中文警示去重与纯文本 `tooltipText`、`spellHistory()` 补查 `spent` 收据只读不计新增、体型法术页码 277/330、`ROADMAP.md` 与 `1.1.1` 全清单一致、`count = 1 + quantity` 封堵 `0→1` 与无 `contentId` 配方增栈及扁平路径/多 GM/面板输入回归）与战斗撤销精准返还（`src/spells/consumable.ts:83-105` 私有 `WeakMap` + `checkUse(...,true)` + 全量 `flattenObject` 精确补丁校验）及工坊取消退料（`src/economy/ledger.ts:372-379`）均核验通过。
  - **残留问题**：`Critical: 0` / `High: 0` / `Medium: 0`（满足封板门槛）。记录 3 项非阻断 `Low` 顺手加固备忘：`P10-R-L1`（`src/governance/guards.ts:48` 可在 `!creating && options.rebornRefund !== undefined && !internalRefund(...)` 时直接返回 `false` 快速失败，当前回退普通 `authorize()` 仍严格阻断全部受限新增/增栈，零提权面）；`P10-R-L2`（`tests/item-request.test.mjs:281-303` 可补 `technique.spell`/`product.recipe.spell` 独立用例，`tests/encounter.test.mjs:468-478` 可用忠实 `mergeObject` 桩测全字段投影）；`P10-R-L3`（`src/governance/changes.ts:29` `spellHistory(slots: Books = {})` 补齐默认空对象参数）。

---

### [待审核] v1.1.0 · P10-ContentGovernance 可插拔按书扩展模块架构 + 统一来源书标签 + GM 书目开关与 Ban List
- **交付版本**：`v1.1.0`（基于 `cb32451` / `v1.0.0`；请用 `git diff cb32451..HEAD` 核验）
- **本轮开发任务范围（P10-ContentGovernance）**：
  1. **按书/包拆分的独立可插拔内容模块架构（`src/governance/registry.ts`、`src/integrations.ts`、`integrations/pf1-reborn-sample-pack/`）**：在 `api.v1` 提供声明式 `registerContentPack(manifest)`（含稳定注销句柄与严格数据校验，严禁携带任意 JS 回调或脚本）；模块卸载后核心及其他书目零报错零残留，现役角色卡历史条目保留原数值并标明“来源模块未安装”；提供独立可构建/安装的纯数据样板模块 `integrations/pf1-reborn-sample-pack/`（不打入核心 `pf1-reborn.zip`）；
  2. **统一 `Item` 与 `Actor` 来源书/包标签（`src/governance/sources.ts`、`src/content/catalog.ts`、`src/content/character.ts`、`src/summaries.ts`）**：为全部 7 大内容类型 1,304 条内置目录（含 33 条 M2 扩展法术精确书目）与 `actor.system.creature`（`z.strictObject`）补齐 `sourceBook` / `sourcePack` / `sourcePage`，同步接入 `getActorSummary`、`getTokenSummary`、`searchCatalog`（支持按 `sourceBook`/`sourcePack` 筛选）；
  3. **GM 逐书/逐包开关与禁用清单（`src/governance/policy.ts`、`guards.ts`、`changes.ts`、`panel.ts`、`public/governance.css`）**：仅指定 GM 可见的「书目与内容治理」面板，支持逐书/逐包开关及按书/包或稳定 `contentId` 添加带公开理由的 Ban List；玩家检索可见但灰显（dimmed）并悬停显示中英文来源/禁用理由；UI、拖放（`drop.ts`）、法术书（`configure.ts`/`daily.ts`）、建卡/升级/工作台/工坊/SBC 与 `preCreateItem`/`preUpdateActor`/`preCreateToken` 等前置钩子多层拦截，指定 GM 保留带理由单次特批权；历史存量条目安全保留并醒目标注不粗暴删卡；
  4. **跨世界配置一键同步与 MCP 联动（`src/presets/settings.ts`、`integrations/foundry-mcp-bridge/`）**：书目开关与 Ban List 接入跨世界预设差异预览与一键回滚（严禁导出特批记录与私密信息）；MCP `searchCatalog` / `search-compendium` 返回只读 `availability`（`allowed`/`book_disabled`/`banned`）与 `reason` 状态标识（针对 Bridge 0.8.4 精简层另附摘要前缀）。
- **明确非目标（不审作缺漏）**：Foundry `preCreate`/`preUpdate` 属于客户端前置校验，不能替代服务器权限或约束改造客户端/服务器管理员；不含扩展书全量内容/译文或新职业成长规则；不追溯删除已有角色能力或重算过往战斗。
- **关键文件与产出**：`src/governance/*`、`public/governance.css`、`integrations/pf1-reborn-sample-pack/*`、`src/presets/settings.ts`、`src/summaries.ts`、`integrations/foundry-mcp-bridge/*`、`tests/governance.test.mjs`、`tests/sample-pack.test.mjs`、`docs/p10-governance-acceptance.md`、`docs/p10-governance-deferred-issues.md`、`docs/p7a-content-contract.md`。
- **重点审核焦点**：
  1. **权限与多层拦截防绕过红线**：普通玩家能否经由拖放、法术书准备/已知修改、建卡/升级、工作台、工坊、SBC、非关联 Token 差量或直接文档写库绕过书目开关/Ban List；指定 GM 单次特批是否严格校验 GM 身份与非空理由、跨图移交签名防伪造；
  2. **模块注册声明式隔离与卸载降级**：`registerContentPack` 是否彻底拒绝函数/原型污染/越界 ID/非法类型、注销与物理卸载后是否零内存泄漏且历史角色卡安全展示原数值与缺包警示；核心 `pf1-reborn.zip` 不包含样板模块；
  3. **公开/私密数据边界与跨世界同步**：书目/禁令预设同步与回滚是否严格白名单校验、绝不导出特批理由/GM 身份/账本或泄露私密信息；UI 与悬停提示零 XSS/原始 HTML 注入；
  4. **合规与向后兼容**：`1.1.0` 元信息与 `GPL-3.0-or-later`/`OGL-1.0a.txt` 完整无 PI 专名泄露，旧 v1 导出助手与离线交换契约零破坏，MCP 适配器不破坏既有行为。
- **验证结果**：
  - 独立门禁校验（自动调度官复跑）：`npm run validate:content` 通过（1,304 条），`npm test` 51 个测试文件、**2,154 项全部通过**；
  - 开发侧完整构建与隔离双端真机验收：`npm run package`（`tsc --noEmit`、双构建）、独立构建样板与三份 ZIP `unzip -tq` 全通过；Foundry 14.360 中文 GM + 英文 PC 隔离世界完成样板安装/物理卸载、书目关闭与单条禁令、玩家灰显提示与多入口拒写、GM 单次理由特批、非关联棋子双分支、跨世界同步/回滚及 MCP 0.8.4 实测；原服无污染恢复；Gemini 4 Neon 复核指出的 2 High + 5 Medium 已修复复审闭合。
- **审核结论**：**需返工（0 Critical / 0 High / 2 Medium / 6 Low，未达 `0 Medium` 封板门槛）**（2026-12-16，审查主管 + `gpt-6.3-astra` / `gemini-4-neon` 双路 `xhigh` 独立盲审交叉实证，审阅基线 `cb32451..0ddb194`）
  - **主管实测基线**：`npm run validate:content`（1,304 条）、`tsc --noEmit`、`npm run build`、`npm run build:exporter`、`npm test`（51 文件 / 2,154 项）全部通过；`dist/pf1-reborn/` 含 `LICENSE`、`OGL-1.0a.txt`、`THIRD-PARTY.txt` 且零样板包残留；独立样板构建通过、`install.mjs:17` 历史哈希逐字节一致、宽口径 PI 专名扫描全洁净。
  - **已核验通过的核心防线**：全入口权限与防绕过（拖放/法术书/建卡/升级/工作台/工坊扣款与原样退料/SBC/非关联 Token 双路径/跨图移交私有签名/文档前置钩子与 `protectedPath`）、`registerContentPack` 声明式 `dataOnly()` 防回调与防原型污染、卸载清理与历史卡保留/只读保护、XSS/CSS 作用域隔离、跨世界预设白名单同步与回滚（零导出特批理由/GM 身份/账本）及 1,304 条来源投影均已核验通过。
  - **Medium（封板前必修复，2 项）**：
    - `P10-M1` **扩展包装备无法参与 `subtype`（`gear:*`）子类筛选**：`src/content/search.ts:59,61-73`、`src/governance/registry.ts:12-16`、`integrations/pf1-reborn-sample-pack/module.json`。`search.ts:59` 仅检查内置 `e?.type==="gear" && f.subtype===e.subtype`，导致包括样板挎包在内的所有外部扩展包装备在传入 `subtype`（或 MCP `gear:gear sourcePack:pf1-reborn-sample-pack`）时全部被过滤返回空。整改：为 `type==="gear"` 扩展条目在 `registry.ts` 增加受校验的可选 `subtype`（默认 `"gear"`，非 `gear` 禁填），样板模块补 `"subtype":"gear"`，`search.ts` 合并内置与外部子类投影后再过滤并输出 `hit.subtype`，补系统 API 与 MCP 联合筛选回归。
    - `P10-M2` **MCP `requestItemUse()` 对存量受限物品的行为与“仅限新增、不阻断既有权益”契约未对齐且缺真实函数回归**：`src/content/requests.ts:44-46`、`docs/p10-governance-deferred-issues.md:5`、`integrations/foundry-mcp-bridge/README.md:33`、`tests/mcp-adapter.test.mjs:307-317`。`requestItemUse()` 对角色已拥物品直接以 `availability!=="allowed"` 抛 `Blocked`，既未在边界文档与桥接说明中区分“原生保留既有权益 vs MCP 外部申请保守禁排”，又未对真实 `requestItemUse()` 编写自动化回归（仅 mock）。整改（二选一）：(A) 仅拦截 `missingSource` 缺包条目，存量受限条目允许进入本地 GM 确认窗并在弹窗注明治理状态与理由；或 (B) 保留保守禁排，并在 `docs/p10-governance-deferred-issues.md` 与 `integrations/foundry-mcp-bridge/README.md` 明确写明该 MCP 边界；无论选哪项均须补充针对真实 `requestItemUse()` 的自动化回归测试。
  - **Low（非阻断，可顺手带入，6 项）**：
    - `P10-L1`（双路共识）`src/governance/registry.ts:15,24`：`dataOnly()` 100,000 节点预算低于契约声明的 5,000 条多绑定法术包上限（约 170,000 节点），建议调至 `200000` 或在契约写明节点上限。
    - `P10-L2` `src/governance/index.ts:30,46`：中文历史警示重复拼接“已被 GM 禁用 · 已被 GM 列入禁用清单”，建议删冗余前缀并将 `dataset.tooltip` 改为纯文本 `dataset.tooltipText`。
    - `P10-L3` `src/governance/changes.ts:20-27` / `src/spells/configure.ts:80-86`：缺包只读检测补查 `spent` 消耗收据。
    - `P10-L4` `src/governance/sources.ts:24-33`：补齐 `enlarge-person`/`reduce-person` 两条体型法术的已有页码（`p. 277`/`p. 330`）。
    - `P10-L5` `ROADMAP.md:14`：测试计数基线同步至 `51` 组 / `2,154` 项。
    - `P10-L6` `src/governance/changes.ts:30-36`（GM 原地 `0→1` 或无 `contentId` 卷轴/魔药增栈审计边界）及 `tests/governance.test.mjs:184-207`（补扁平点路径、非指定 GM 拒绝、`panel.ts` 恶意输入与 `__proto__` 回归）。

---

### [已封板] v0.21.2 · P9-WorldImport 第二轮复审收口补丁
- **交付版本**：`v0.21.2`（基于 `e761cbf`；请用 `git diff e761cbf..HEAD` 核验）
- **本轮补丁范围**：
  - `P9-R1`（Medium）：独立棋子的原型若由本批职业重算（`action === "build"`）、关联到本地已有职业构筑（`system.build`），或本地动物伙伴联结自动推导生命上限（Gemini 4 Neon 复核同步补齐），在向导确认前与 `mapDocument()` 映射时双重检查并拒绝棋子手工 HP（防预览后原型变化），手填原型正常放行，不解除职业构筑、不加隐藏永久补差；
  - `P9-R-L1`（Low）：补充带合法记录散列但混入 `actor.offline` 的 v1 助手包负例回归；
  - `P9-R-L2`（Low）：目录遍历新增 65,535/65,536 总条目硬上限（普通文件仍限 20,000）及对应单测与 CLI 说明更新；离线包兼容 `0.21.0`/`0.21.1`/`0.21.2`，CLI 与清单统一产出 `0.21.2`。
- **验证结果**：
  - 独立门禁校验（自动调度官复跑）：`npm run validate:content` 通过（1,304 条），`npm test` 49 个测试文件、**2,114 项全部通过**（新增 8 项）；
  - 开发侧完整构建：`npm run package`（`tsc --noEmit`、两套构建、`unzip -tq`）全绿，仅用原创合成夹具，未改原服，Gemini 4 Neon 独立复核意见已修复复验。
- **审核结论**：**通过（P9-WorldImport 正式验收封板）**（2026-12-16，审查主管 + `gpt-6.3-astra` / `gemini-4-neon` 双路 `xhigh` 独立盲审一致通过，审阅基线 `e761cbf..fc5a77b`）
  - **主管实测基线**：`npm run validate:content`（1,304 条）、`tsc --noEmit`、`npm run build`、`npm run build:exporter`、`npm test`（49 文件 / 2,114 项，+8 项）全部通过。
  - **逐项闭环确认**：`P9-R1`（`src/exchange/mapping.ts:14,60-67,144-155,275-289` 与 `src/exchange/panel.ts:82,143-145` 在向导确认前与 `mapDocument()` 映射时双重识别同批 `action==="build"`、本地 `system.build` 与本地动物伙伴 `system.bond` 自动推导上限并抛出 `HealthInputError`，防预览后原型变化，手填原型及跳过/无手工 HP 棋子正常放行、不解除构筑且零隐藏补差）、`P9-R-L1`（`tests/offline-world.test.mjs:91-104` 合法散列混入 `actor.offline` 双向负例）、`P9-R-L2`（`tools/convert-world.mjs:29-50` 65,535/65,536 总条目硬上限 + 20,000 普通文件限额与 CLI 文档一致）、离线版本白名单 `0.21.0`/`0.21.1`/`0.21.2` 及全清单版本号统一为 `0.21.2` 均核验通过。
  - **残留问题**：`Critical: 0` / `High: 0` / `Medium: 0`（满足封板门槛）。仅附 1 项非阻断 `Low` 测试补充备忘（`P9-R2-L1`：`tests/offline-world.test.mjs:353-369` 后续可顺手补普通文件 20,000/20,001 虚拟目录单测，实现本身已核实无误）。

---

### [待审核] v0.21.1 · P9-WorldImport 独立审查收口补丁
- **交付版本**：`v0.21.1`（基于 `69d5d69`；请用 `git diff 69d5d69..HEAD` 核验）
- **本轮补丁范围**：
  - `P9-H1`（High）：占位值替换前基于原始棋子差异明确存在的当前/上限/临时生命字段与可空数值生成 `patch.hp`，单独叠加 GM 核准棋子 HP，并对无标记的 `0.21.0` 离线包做保守兼容；同步补修 Gemini 4 Neon 复核指出的独立棋子完整零值占位块与 `attributes.hp`/`hp` 混用边界；
  - `P9-M1`（Medium）：v1 助手来源严格限定 `0.7.0`/`1.0.0` 且拒绝离线 `scene.wallData`/`scene.lights`；离线来源限定 `0.21.0`/`0.21.1`（打包与读取双向校验），补带合法记录散列的完整负例回归；
  - `P9-M2`（Medium）：`build`（职业重算）模式与手工 HP 上限核准互斥，向导提示与底层映射双向拒绝且不塞隐藏补差；
  - `P9-M3`（Medium）：手填角色与独立棋子签收对照 `actual()` 正确读回已恢复的有效 `loadout.bab`（区分明确 `0` 与默认 `0`、未知及越界）；
  - `P9-L1`～`P9-L4`（Low）：孤立棋子提示未恢复差异、兼容 `"electric"` 电抗/免疫与对象式 `damage.parts`、NeDB 拒绝嵌套保留属性键、目录不计入文件上限并实测 20,000/20,001 边界、`docs/p9-world-import-cli.md` 明确临时副本清理范围并补 `-o`/单边 HP/多 GM 拒绝单测。
- **验证结果**：
  - 独立门禁校验（自动调度官复跑）：`npm run validate:content` 通过（1,304 条），`npm test` 49 个测试文件、**2,106 项全部通过**（新增 24 项）；
  - 开发侧完整构建与隔离真机复验：`npm run package`（`tsc --noEmit`、两套构建、`unzip -tq`）全通过；14.360 隔离空白世界 6 枚独立棋子读回与原始差量精准命中、职业重算与单侧 HP 拒绝零写入、手填 BAB `3→3`、CLI 首导 11 / 浏览器同源重导 0、原测试服无污染恢复；Gemini 4 Neon 复核意见已修复复验。
- **审核结论**：**需返工（0 Critical / 0 High / 1 Medium / 2 Low，仅余 `P9-R1` 1 处职业重算原型+独立棋子组合边界，未达 `0 Medium` 门槛）**（2026-12-16，审查主管 + `gpt-6.3-astra` / `gemini-4-neon` 双路 `xhigh` 独立盲审仲裁，审阅基线 `69d5d69..e86f45c`）
  - **主管实测基线**：`npm run validate:content`（1,304 条）、`tsc --noEmit`、`npm run build`、`npm run build:exporter`、`npm test`（49 文件 / 2,106 项，+24 项）全通过。
  - **已彻底闭环项**：`P9-H1`（`fields.ts:70-105`、`convert.ts:102-105`、`mapping.ts:200-213,270-280` 占位前差量、`hpFields`、零值占位块、`attributes.hp`/`hp` 混用、GM 核准保留 `temp` 及 `0.21.0` 兼容全过）、`P9-M1`（`contract.ts:67-92,119,141` `makeZip`/`readZip` 双向 `checkSource` 严格隔离）、`P9-M3`（`native.ts:163-183`、`importer.ts:189` 手填角色及独立棋子 BAB 签收对照全过）、Actor 侧 `P9-M2`、`P9-L1`～`P9-L4` 及新增 24 项测试全部核验通过。
  - **Medium（封板前必修复，1 项）**：
    - `P9-R1` **职业重算（`build`）原型下的非关联独立棋子仍可提交手工 HP 上限，但派生会覆盖核准 `max`**：`src/exchange/panel.ts:131-139`、`src/exchange/mapping.ts:60-64,270-280`、`src/models.ts:147-153`。原型 Actor 选 `build`（或关联至已存在带 `system.build` 的本地 Actor）时，其非关联离线 Token 的 `choice.action` 为 `"create"`，`panel.ts:135` 调 `manualHealth("create", ...)` 放行手工 `hp`/`max`，`mapping.ts:277` 仅写 `delta.system.hp` 而未清除原型 `build`，导致 Foundry 合成棋子派生时 `models.ts:147-153` 覆盖 `s.hp.max` 为职业推导上限，却仍记录“独立棋子按 GM 确认的生命值导入”。整改：在 `order()`/`Plan` 与向导提交检查中传递/识别原型是否为职业重算模式（含本次 `action==="build"` 及关联已有 `build` 原型），若为职业重算原型且棋子填写了手工 HP，则在向导与 `mapDocument()` 双向抛出 `HealthInputError(buildHealthHint)` 明确拒绝（绝不塞隐藏补差），并补跨文档组合回归测试。
  - **Low（非阻断，可顺手带入，2 项）**：
    - `P9-R-L1` `tests/offline-world.test.mjs:85-98` 可顺手补 `actor.offline` 混入助手来源的合法散列负例。
    - `P9-R-L2` `tools/convert-world.mjs:38-42` 可为纯空目录树增加宽裕的总条目硬上限（如 `names.size >= 65535`，对齐 ZIP32 上限）。

---

### [待审核] v0.21.0 · P9-WorldImport 离线跨版本 PF1 世界包与冒险模组包转换导入器
- **交付版本**：`v0.21.0`（基于 `e929476`；请用 `git diff e929476..HEAD` 核验）
- **本轮开发任务范围（P9-WorldImport）**：
  1. **覆盖三类社区离线包形态（`src/exchange/offline/`、`tools/convert-world.mjs`、`tools/world-level.mjs`）**：FVTT v9–v10 NeDB `.db` 老世界/模块包（兼容 `data.*`、单页 `JournalEntry.content`、旧 Token `actorData`/Wall/Light 与 v10 `system.*`/多页日志）；FVTT v11–v13 现代原始世界 LevelDB（`.ldb`/`.log`）及随附 `packs/`；FVTT v11–v13 `module.json` + `type: "Adventure"` 模组包；
  2. **PF1 跨版本归一化与安全边界**：兼容 PF1 v0.8x/v9.x/v10.x/v11.x 字段路径差异，缺失或不可靠字段（如 0 上限 HP 等）诚实标明待审，绝不静默填 0 伪造数据或塞隐藏永久补差；独立棋子 `actorData`/`delta` 差值不回写原型；
  3. **契约升级与双入口统一汇聚（`src/exchange/contract.ts`、`importer.ts`、`mapping.ts`、`media.ts`、`panel.ts`、`zip.ts`）**：保持原有 v1 导出助手（`13.351 / 11.11`，`0.7.0` 与 `1.0.0`）100% 向后兼容；支持合法离线源版本声明与 `sourceFormat`；新增 `npm run convert:world -- <输入.zip或目录> -o <输出迁移包.zip> [--media]` CLI 与浏览器端 v9–v10 NeDB `.zip` 直导（拖入 LevelDB `.zip` 时给出明确中文 CLI 引导不崩溃）；隔离旧宏与第三方模块仅作安全报告不执行；
  4. **严格版权隔离与真机验收**：两份本地隔离真实样本仅用于本机只读调试及隔离空白 v14 世界验证，严禁将任何样本文件、图片、剧情或版权名写入仓库/测试/文档/构建产物；所有自动化回归均采用原创脱敏合成夹具（`tests/fixtures/`、`tests/offline-world.test.mjs`、`tests/source-zip.test.mjs`、`tests/world-level.test.mjs`）。
- **明确非目标（不审作缺漏）**：不修复破损/加密数据库，不搬运用户口令/世界设置/聊天骰/第三方模块脚本，不从外站自动下载缺失旧系统资源，不替代「Release」会话的 `v1.0.0` 公开合规封包工作。
- **关键文件与产出**：`src/exchange/contract.ts`、`src/exchange/importer.ts`、`src/exchange/mapping.ts`、`src/exchange/media.ts`、`src/exchange/panel.ts`、`src/exchange/zip.ts`、`src/exchange/offline/`、`tools/convert-world.mjs`、`tools/world-level.mjs`、`tests/fixtures/`、`tests/offline-world.test.mjs`、`tests/source-zip.test.mjs`、`tests/world-level.test.mjs`、`docs/p9-world-import-acceptance.md`、`docs/p9-world-import-cli.md`、`docs/p9-world-import-deferred-issues.md`。
- **重点审核焦点**：
  1. **离线解压与文件安全红线**：防 Zip Slip 路径穿越、符号链接/绝对路径拦截、解压炸弹与单文件/总解压体积上限、恶意 JSON/原型污染、LevelDB 只读打开不篡改源数据；
  2. **跨版本归一化与反伪造红线**：v9 `data.*` / v10–v13 `system.*` 与 PF1 v0.8x–v11.x 字段提取是否诚实保留缺失待审、绝不伪造 HP/AC/豁免或隐藏永久补差；非关联 Token `actorData`/`delta` 是否绝不污染原型；
  3. **向后兼容、判重/回滚与权限隔离**：既有 v1（`0.7.0`/`1.0.0`）严格契约零破坏；二次重导零新增且不覆盖本地编辑；收据/回滚仅清理未改动本笔新文档；非指定 GM 严格拒绝写入；旧宏/第三方模块彻底隔离不执行、无 XSS/HTML 注入；
  4. **版权隔离与第三方依赖合规**：核查仓库、测试夹具、文档、构建产物零泄露任何社区样本版权内容，以及 `package.json`/`tools/licenses.mjs` 依赖与许可证清单准确性。
- **验证结果**：
  - 独立门禁校验（自动调度官复跑）：`npm run validate:content` 通过（1,304 条），`npm test` 49 个测试文件、**2,082 项全部通过**（新增 66 项）；
  - 开发侧完整构建与真机验收：`npm run package`（含 `tsc --noEmit`、两套构建、`unzip -tq`）全通过；Foundry 14.360 三组隔离空白世界首次新增 957/891/12（失败 0）、冷重登二次重导新增与冲突均 0、31/31 地图可读、三组切图及战斗应用与撤销通过；演练后原测试服无污染恢复；Gemini 4 Neon 独立复核意见已整改复验。
- **审核结论**：**需返工（0 Critical / 1 High / 3 Medium / 4 Low，未达 `0 Medium` 封板门槛）**（2026-12-16，审查主管 + `gpt-6.3-astra` / `gemini-4-neon` 双路 `xhigh` 独立盲审交叉实证，审阅基线 `e929476..da1cb90`）
  - **主管实测基线**：`npm run validate:content`（1,304 条）、`tsc --noEmit`、`npm run build`、`npm run build:exporter`、`npm test`（49 文件 / 2,082 项，+66 项）全部通过。
  - **已核验通过的核心防线**：离线 ZIP 防 Zip Slip/符号链接/ZIP64/加密/分卷/流式解压炸弹截断/CRC-32、`convert-world.mjs` `O_NOFOLLOW`+TOCTOU+输出防覆写、`world-level.mjs` WAL/SSTable CRC32C 预检与临时副本只读打开不篡改源库、`parse5` 脱 DOM 清洗防 XSS、二次重导判重/收据失败回滚/非指定 GM 拒写/浏览器 LevelDB 中文 CLI 引导/旧宏与第三方模块隔离、仓库与夹具零社区版权样本泄露，以及 `parse5`/`entities`/`classic-level` 依赖归类与 `dist/pf1-reborn*/THIRD-PARTY.txt` 全部核验通过。
  - **High（封板前必修复，1 项，双路独立命中）**：
    - `P9-H1` **非关联离线 Token 在占位 HP=`1` 替换之后才计算 `deltaFields`，导致明确 HP 覆写撞上占位值时丢失或产生非明确覆写**：`src/exchange/mapping.ts:241-255`、`src/exchange/offline/fields.ts:89-95`。`mapping.ts:244` 将经 `actorSystem()` 替换过占位 `1` 的原型与棋子传给 `deltaFields()`：当原型 HP 未知（占位 `1`，后由 GM 核准为 `30/30`）而棋子明确覆写 `hp.value = 1` 时，`deltaFields` 判定 `1 === 1` 静默丢弃棋子覆写；反之原型 `value:0, max:0, offset:-5`（`current=null`）而棋子仅覆写 `max` 时，`fields.ts:91` 会反推出 `current=0` 写入源差异中未明确指定的 `hp.value`。整改：在占位值替换前基于可空原始 `stats` 与源 `change` 明确存在的字段生成 `patch.hp`，GM 核准棋子 HP 单独叠加，补碰撞与单字段覆写回归测试。
  - **Medium（封板前必修复，3 项）**：
    - `P9-M1` **v1 严格契约未排除离线新增场景字段，且离线来源未锁 `exporter === "0.21.0"`**：`src/exchange/contract.ts:49-53,73-79,129`。`readZip()` 仅对 v1 来源（`!head.sourceFormat || head.sourceFormat==="v13-exporter"`）拒绝了 `row.actor?.offline`，未拒绝 `row.scene?.wallData` / `row.scene?.lights`；且 `manifest.refine` 允许离线来源使用 `"0.7.0"`/`"1.0.0"`。整改：v1 来源同时拒绝 `wallData`/`lights`，离线来源强制 `exporter === "0.21.0"`，补完整记录负例回归。
    - `P9-M2` **职业重算模式（`build`）接受修复台手工核准 HP 但实际 `hp.max` 会被重算覆盖**：`src/exchange/panel.ts:132-142`、`src/exchange/mapping.ts:141-157`、`src/models.ts:147-153`。选择 `build` 模式时仍允许提交 `hp`/`max` 并写明“按 GM 确认的生命值导入”，但模型派生会用职业生命骰覆盖 `s.hp.max`。整改：`build` 模式下禁止/忽略手工核准 `max`（在修复台与 `actorSystem` 显式报错或说明由职业重算推导，需保留核准上限则改选手填模式，绝不加隐藏永久补差），补回归测试。
    - `P9-M3` **手填离线 Actor 的 BAB 已写入 `loadout.bab`，但签收对照 `actual()` 始终返回 `bab: null`**：`src/exchange/mapping.ts:169`、`src/exchange/native.ts:177`。`native.ts:177` 写死 `bab: d?.values.bab ?? null`，未读取手填模式生效的 `s.loadout?.bab`，导致签收差异报告恒将已恢复 BAB 误报为 `null`。整改：手填模式从有效 `s.loadout?.bab` 读回签收值（妥善区分已写值与默认 `0`），补完整手填角色签收对照回归。
  - **Low（非阻断，可顺手整理，4 项）**：
    - `P9-L1` `src/exchange/offline/convert.ts:96`：原型缺失且 `change` 非空的独立棋子补充提示“独立差异未恢复，人工关联后需核对”。
    - `P9-L2` `src/exchange/offline/fields.ts:53-61`：对 `"electricity"` 兼容读取 PF1 原生 `"electric"` 键；`src/exchange/offline/convert.ts:73`：对 v10–v11 `attack` 对象式 `damage.parts` 提取 `{formula}`。
    - `P9-L3` `src/exchange/offline/source.ts:17-23`：NeDB `parse()` 前置拒绝 `__proto__`/`prototype`/`constructor` 键纵深防御；`tools/convert-world.mjs:29-45` 与 `zip.ts:373-382` 统一 20,000 文件计数口径不把目录算作普通文件。
    - `P9-L4` `docs/p9-world-import-cli.md` 明确临时目录清理保证范围（正常退出与可捕获异常）；补 `-o` 落入输入目录拒绝、单边 HP 校验及非指定在线 GM 拒绝单测。

---

### [已封板] v0.20.1 · P8-UI 独立审查收口补丁
- **交付版本**：`v0.20.1`（基于 `f7e79a3`；请用 `git diff f7e79a3..HEAD` 核验）
- **本轮补丁范围**：
  - `P8-M1`～`P8-M4`（Medium）：`dock.ts` `watchLayout()` 无 `root` 提前返回防重挂 `ResizeObserver`；`cancelPending()` 在 `remove()` 时统一清除 `rAF`/100 ms 定时并复位 `scheduled`；`actions.ts`（并同步加固原生侧栏）单条 `try/catch` 隔离损坏 `techniqueUses`/`classUsage` flag；`turn.ts` `statuses()` 合并 `liveGrants` 期限使法术限时状态倒计时一致；
  - `P8-L1`～`P8-L4`（Low）：多击确认放弃剩余项回归、`updateActor` 覆盖参战施法者与 `portraitPath()` 空路径防护、无超魔禁用提示与中文单位本地化、多选中只读回退选首个可展示候选。
- **验证结果**：`npm run validate:content` 通过（1,304 条），`npm test` 46 文件 / **2,016 项通过**（+10 项），Foundry 14.360 中英双端隔离复验与 Gemini 4 Neon 独立复核均通过。
- **审核结论**：**通过（P8-UI 正式验收封板，可移交「Release」会话准备 `v1.0.0` 候选发布包）**（2026-12-16，审查主管 + `gpt-6.3-astra` / `gemini-4-neon` 双路 `xhigh` 独立盲审仲裁，审阅基线 `f7e79a3..1e95674`）
  - **主管实测基线**：`npm run validate:content`（1,304 条）、`tsc --noEmit`、`npm run build`、`npm run build:exporter`、`npm test`（46 文件 / 2,016 项，+10 项）全部通过。
  - **逐项闭环确认**：`P8-M1`（`src/hud/dock.ts:35-40,62-71,290` 无 `root` 提前返回杜绝关闭/卸载后重挂 `ResizeObserver`）、`P8-M2`（`dock.ts:20,29-34,243-257` `cancelPending()` 统一清理 `rAF`/100 ms 定时并以 `scheduled !== draw` 拦截迟到回调）、`P8-M3`（`src/lab/actions.ts:31-38,242-249`、`src/content/panel.ts:31-38,241-246`、`src/hud/actions.ts:141-146,186-190` 单条隔离损坏 `techniqueUses`/`classUsage` 同步覆盖 HUD、角色卡与原生侧栏，且严守写账入口校验未松动）、`P8-M4`（`src/hud/turn.ts:76-102` 合并 `effects()` 与 `liveGrants()` 单源取早/多源取晚并保持匿名投影隔离）、`P8-L1`～`P8-L4`（多击确认放弃成功分支回归、`updateActor` 覆盖参战施法者、`portraitPath()` 空/页路径防护、首次 `watchLayout(false)`、`hasMetamagic()` 禁用提示与 `poolUnit()` 中文单位、多选回退挑首个合法只读候选）及新增 10 项回归测试全部核验通过。
  - **残留问题**：`Critical: 0` / `High: 0` / `Medium: 0`。记录 2 项非阻断 `Low` 防御性备忘：`P8-R-L1`（既有底层 `src/lab/capacity.ts:15` 可补充 `raw.rest === null || typeof raw.rest === "number"`、`src/content/panel.ts:19` 可补 `before + (amount ?? 1) === after` 校验以防手工篡改数据库 flag 绕过 `Conflict`）；`P8-R-L2`（`src/hud/actions.ts:158` 仅影响手工构造“低环 0 容量但含已知+高环正容量”非常规法术表的自发超魔按钮，原生施法入口仍可用）。公开发布合规项按规划移交「Release」会话收口。

---

### [历史审查记录] v0.20.0 · P8-UI 原创暗金奇幻游戏 UI 与 BG3 风格底部快捷战斗 HUD
- **交付版本**：`v0.20.0`（基于 `d604cb9`；请用 `git diff d604cb9..HEAD` 核验）
- **本轮开发任务范围（P8-UI）**：
  1. **底部停靠式奇幻快捷战斗 HUD（`src/hud/`、`public/hud.css`）**：接入 `nativeHUD` 偏好与折叠按钮；左侧角色铭牌（立绘头像、HP/临时 HP 条、AC/先攻盾徽、状态/Buff 微徽标）、顶/中段彩色几何动作经济指示灯（标准/移动/迅捷·直觉/5 尺快步/借机）、主区分页快捷栏（武器与多武器/全力、按环级法术、消耗品与特技、主动开关与职业资源池）及富悬停预览、右侧回合控制（结束/延迟/预备/撤销）；
  2. **暗金奇幻与经典简约双主题（`public/fantasy.css`）**：客户端偏好 `fantasy`（默认）/ `classic` 一键切换并接入跨世界配置同步；统一美化 PC 角色卡、极简单页 NPC 卡与战斗/施法/全力攻击聊天卡，CSS 严格限定在系统作用域内不污染 Foundry 本体；
  3. **零侵权原创视觉**：纯原创 CSS、自绘轻量矢量 SVG 与 Foundry 原生图标，无第三方商业游戏资产；
  4. **性能与双端双视口实测**：1440×900 与 1024×768 双视口、中英双端全流程跑通；20 级满载（214 项、412 法术）同屏 80 次实测首开 70.1 ms、HUD 刷新 P50/P95 7.3/9.3 ms、卡重绘 P50 71.5→70.0 ms / P95 89.5→103.9 ms（诚实记录尾部差异与 WebKit 兜底补丁时序）。
- **明确非目标（不审作缺漏）**：公开发布合规项（`LICENSE`、文档级 OGL v1.0a/CUP、公开版 `README.md`、`L-4` 邮箱与 `v1.0.0` 发布包封装）留待本轮通过后交由专门的「Release」会话完成。
- **关键文件与产出**：`dist/pf1-reborn.zip`、`src/hud/`、`public/hud.css`、`public/fantasy.css`、`docs/p8-ui-acceptance.md`、`docs/p8-ui-deferred-issues.md`。
- **重点审核焦点**：
  1. **安全与权限红线**：HUD 悬停预览、状态微徽标、动作按钮、聊天卡与快捷操作是否严格做 XSS 转义（零原始 HTML 注入）、严格按观察权限裁剪、绝不向普通玩家泄露隐藏目标 AC/HP、暗骰或 GM 私账，且玩家无法借 HUD 绕过 GM 审批直接落账；
  2. **版权与样式隔离**：核查全部新增 CSS/SVG/模板确保 100% 原创零第三方商业游戏资产或外链，且样式作用域不污染 Foundry 原生界面与第三方窗口；
  3. **跨世界预设同步与关闭退路**：核查主题枚举接入 `preferences` / `presets/settings.ts` 安全校验与回滚，验证关闭 `nativeHUD` 或切回 `classic` 主题零功能回归、无内存/监听器泄漏。
- **验证结果**：
  - 独立验证：`npm run validate:content` 通过（1,304 条），`npm test` 46 个测试文件、**2,006 项全部通过**（新增 26 项）；
  - 真机验收：Foundry 14.360 中文 GM / 英文 PC、1440×900 与 1024×768 双视口全流程实测通过，Gemini 4 Neon 独立复核提出的 4 项问题已整改复核。
- **审核结论**：**需返工（0 Critical / 0 High / 4 项小体量 Medium，补丁收口即可封板移交 Release）**（2026-12-16，审查主管 + `gpt-6.3-astra` / `gemini-4-neon` 双路 `xhigh` 独立盲审交叉实证，审阅基线 `d604cb9..f7e79a3`）
  - **主管实测基线**：`npm run validate:content`（1,304 条）、`tsc --noEmit`、`npm run build`、`npm run build:exporter`、`npm test`（46 文件 / 2,006 项，+26 项）全通过；静态扫描 `public/fantasy.css`、`public/hud.css`、`src/hud/*` 零外链资源、零 `@import`/`url(`、零 `innerHTML` 注入点。
  - **高危红线核验全部通过**：零 XSS/HTML 注入（HUD 全程 DOM API + `textContent`，`cards.ts`/`attack.ts`/`sheet.ts` 均做转义）、`portraitPath()` 同源协议拦截 `//evil.com`/`javascript:`/`data:`/`user@origin`、观察权限裁剪与暗骰/GM 私账/隐藏目标隔离严密、普通玩家（含伴生 NPC）绝无法借 HUD 绕过 GM 审批写账、CSS 严格限定在系统根节点内零宿主污染、双主题 `fantasy`/`classic` 跨世界预设同步与回滚校验完好。
  - **Medium（封板前必修复，4 项，合计约 30 行改动）**：
    - `P8-M1`（双路共识）**关闭 `nativeHUD` 或 `canvasTearDown` 后，`watchLayout()` 会重挂 `ResizeObserver`**：`src/hud/dock.ts:28-32,54-62,280` 在 `remove()` 断开 `observer` 后，后续 `collapseSidebar`/`renderSidebar`/`renderHotbar` 仍调用 `watchLayout()` 并未判断 `if (!root) return;`，重新对 5 个宿主 DOM 节点调用 `observe()`。建议首行加 `if (!root) return;` 并补可观测 `observe`/`disconnect` 回归。
    - `P8-M2` **`remove()` 未取消挂起的 `rAF` 与 100 ms 兜底定时器，也未复位 `scheduled`**：`src/hud/dock.ts:19,28-32,229-249` 在 `canvasTearDown` 或短时开关 `nativeHUD` 的 100 ms 窗口内，旧回调可能重新渲染底栏或吞掉新 `refreshHud()`。建议提升 `frame`/`deadline` 为模块级句柄，提取 `cancelPending()` 统一清除并复位 `scheduled = false`。
    - `P8-M3` **`items()` 调 `usesLeft()`（及 `powers()` 调 `poolControls()`）缺少单条 `try/catch` 隔离**：`src/hud/actions.ts:141,164` 未像 `dashboard.ts:170-175`/`compact.ts:241-243` 做异常隔离，单件损坏 `techniqueUses`（或 `classUsage`）flag 抛 `Conflict` 会直接触发 `remove()` 击溃整条 HUD。建议单条 `try/catch` 降级为只读手裁占位并 `console.warn`。
    - `P8-M4` **法术赋予的限时状态在 HUD 徽标中误标为“持续生效”**：`src/hud/turn.ts:76-93` 遍历 `statuses(c,id)` 时仅从普通战斗事件 `effects()` 查结束轮次，漏查 `liveGrants(c,id)` 中赋予该状态的法术期限，导致限时法术状态显示“持续生效”而下方同名法术徽标显示剩余轮数。建议状态期限同步合并 `liveGrants` 对应过期轮次并补单测。
  - **Low（非阻断，可顺手整理，4 项）**：
    - `P8-L1` `src/lab/cards.ts:204-205` 已应用多击汇总战报仅展示目标聚合结果徽标（未命中可能不单列徽标，展开公式完整保留）；`tests/chat-resolution.test.mjs:66-85` 可补确认放弃多击剩余项的成功分支回归。
    - `P8-L2` `src/hud/dock.ts:267-270` `updateActor` 补 `|| game.combat?.turns.some(p=>p.actor===actor)` 防 GM 单独设施法者 `secret` 时玩家徽标延迟刷新；`dock.ts:223-228` `portraitPath()` 过滤纯空白与 `/^[.?#]/` 避免向 `/game` 发破图 GET；`dock.ts:52,191` 首次挂载 `watchLayout(false)` 避免重复排队重绘。
    - `P8-L3` `src/hud/actions.ts:156-158` 无可用超魔变式时禁用按钮并提示；`actions.ts:163,168` 资源池提示复用来中文单位映射与 `cn()`（避免中文出现 `消耗 1 use`/`5 foot`）。
    - `P8-L4` `src/hud/turn.ts:30-44` 多选中 Token 只读回退改为选择首个满足完整展示条件的候选，而非仅校验首个自有 Token。

---

### [已封板] v0.19.1 · CRB-3 独立审查返工补丁
- **交付版本**：`v0.19.1`（基于 `d528e6c`；请用 `git diff d528e6c..HEAD` 核验）
- **本轮返工范围**：
  - `C3-H1`（High）：修复 SBC 普通法术与 SLA 含逗号复合法术名（及带脚注名）被错误拆分为单体法术的问题；
  - `C3-M1`～`C3-M5`（Medium）：补全 `Summon Monster 3` 检索/API/Babele 数字匹配键；SBC SLA 排除体型法术 `rule.body`；移除延迟/陷阱触发法术立即 `save`/`sr`；修复 `dimensional-anchor`/`shout`/`shout-greater`/`telekinetic-sphere` 4 条生物豁免/SR 与摘要；移除 4 条无害属性 Buff 误标 `"sr":true`；
  - `C3-L1`/`C3-L3`/`C3-L5`（Low）：`harm` 补 `"save":"will"`、`engine.ts` `replaceAll`、持用生物 SR 摘要与 7 条新增 Cure 非满血/不死生物回归；
  - **两处按 AoN 官方原典复核说明（请审查对照 `docs/crb3-acceptance.md` 第 6 节 AoN 原文链接复核）**：`C3-M6` 力场手系列（飞击掌/擒拿掌/粉碎掌）战技按 PF1 AoN 为 `CL+9/+11/+13`（不含施法属性调整值，已移除飞击掌预掷并说明）；`C3-L2` PF1 AoN `Animal Growth` 为单只巨型或更小动物（无 3.5e 的每 2 级一只、DR 10/magic 与豁免 +4）。
- **验证结果**：`npm run validate:content` 通过（1,304 条），`npm test` 46 文件 / **1,980 项通过**（+20 项），Foundry 14.360 双端复验与 Gemini 4 Neon 独立复核均通过。
- **审核结论**：**通过（CRB-3 正式验收封板，全 CRB 1,304 条内容收官，可进入 P8-UI）**（2026-12-16，审查主管 + `gpt-6.3-astra` / `gemini-4-neon` 双路 `xhigh` 独立盲审与 AoN 原典在线复核仲裁，审阅基线 `d528e6c..d604cb9`）
  - **主管实测基线**：`npm run validate:content`（1,304 条）、`tsc --noEmit`、`npm run build`、`npm run build:exporter`、`npm test`（46 文件 / 1,980 项，+20 项）全通过。
  - **AoN 原典裁决确认**：在线核实 AoN 官方原文，`C3-M6`（`Forceful Hand` p.285、`Grasping Hand` p.291、`Crushing Hand` p.262 战技 CMB 确为 `CL + 力量 + 大型(1)` = `CL+9/+11/+13`，不含施法属性调整值，与 `Clenched Fist` p.255 直接击打命中不同）与 `C3-L2`（PF1 CRB `Animal Growth` 目标确为单只巨型或更小动物，无 3.5e 的每 2 级一只、DR 10/magic 与豁免 +4）开发方裁决**完全成立**。
  - **逐项闭环确认**：`C3-H1`（`src/sbc/abilities.ts:13-39`、`parser.ts:176` 统一 `spellEntries()` 覆盖全部 48 条含逗号法术及标准括号/脚注/连续注解）、`C3-M1`（`schema.ts:78-81`、`catalog.ts:119-124` `Summon Monster 3` 打通原生检索/API/MCP/Babele/SBC 且保留冻结 ID 与榜位）、`C3-M2`（`schema.ts:73-76`、`cast.ts:407-419`、`abilities.ts:69-70` 共用 `supportsInnate()` 排除 `rule.body`）、`C3-M3`（12 条延迟触发法术移除立即 `save`/`sr`/`roll`）、`C3-M4`（4 条 `yes (object)` 法术补生物豁免/SR 与摘要）、`C3-M5`（4 条无害属性 Buff 移除 `"sr":true`）、`C3-L1`/`C3-L3`/`C3-L5`（`harm` 补意志、`engine.ts:44` `replaceAll`、持用生物 SR 说明及 7 条新 Cure 非满血/混合不死生物群疗回归）均已闭环。
  - **残留问题**：`Critical: 0` / `High: 0` / `Medium: 0`。记录 4 项非阻断 `Low` 顺手润色备忘留待后续版本：`C3-R-L1`（`abilities.ts:28-38` 兼容非标准方括号/`‡` 限定及后续扩展书 `, Communal` 后缀）、`C3-R-L2`（`s-z.json:33-40` 八种符文说明可更精确补充“激活期间进入范围时亦按规则检定”）、`C3-R-L3`（`d-f.json:63` 存量 `explosive-runes` 参照 `C3-M3` 移除立即 `sr`/`roll`）、`C3-R-L4`（`abilities.ts:21-24` 未闭合括号仅降级受损后半段而非整行）。`C3-L4`（魔药与油剂区分）按约留待后续。

---

### [历史审查记录] v0.19.0 · CRB-3 全 CRB 0–9 环法术全量补齐与千条合集性能压测
- **交付版本**：`v0.19.0`（基于 `89d2437`；请用 `git diff 89d2437..HEAD` 核验）
- **本轮开发任务范围（CRB-3）**：
  1. 顺手带入 `v0.18.2` 遗留的 1 项 Low 加固 `C2-R2-L1`（`src/economy/ledger.ts:248` 过时代次读不一致时置位 `uncertain`）；
  2. 对照 AoN 官方 CRB 目录补齐剩余 **526 条** 0–9 环法术（AoN CRB 全书 623 法术、七核心施法职业 1,455 条环级绑定零差异；连同既有 M2 扩展书与体型法术合计 **656 条法术**，全系统七类合计 **1,304 条**），按 `src/content/crb3/` 模块拆分并完整保留原 130 条榜位与 `docId`；
  3. 坚持 L1–L4 诚实分级与既有声明式模板复用，零 JS 脚本注入、零 PI 专名泄露；
  4. 完成千条合集双语检索压测（原生检索 P95 43.0–43.1 ms，API P95 1.2–3.3 ms）与 20 级满载高环角色卡性能回归（412 已知法术按键引用首开 51.3 ms、重绘/改值/预览 P95 40.3/92.9/49.6 ms；诚实报告与 P6-E 同机配对差异及全量内嵌 554 件数据）。
- **明确非目标（不审作缺漏）**：本轮未启动 **P8-UI**（暗金奇幻视觉与 BG3 风格底部战斗 HUD）；怪物图鉴不在公开主线范围；公开发布合规项（`LICENSE`/文档级 OGL/公开版 `README`/`L-4`）留待最终「Release」会话收口。
- **关键文件与产出**：`dist/pf1-reborn.zip`、`src/content/crb3/`、`docs/crb3-acceptance.md`、`docs/crb3-deferred-issues.md`、`tests/crb3.test.mjs`。
- **重点审核焦点**：
  1. 抽查新增 526 条 CRB 法术的 AoN 官方职业环级绑定、L1–L4 配方一致性、`originalHash`/别名合规性与全仓零 Paizo PI 专名泄露；
  2. 重点核查本次对 `src/spells/*`、`src/economy/pricing.ts`（消耗品/药水配方扩展）、`src/time/effects.ts`、`src/sbc/*`、`src/library.ts`、`src/content/search.ts`（检索索引/缓存优化）与 `src/economy/ledger.ts`（`C2-R2-L1`）的联动改动，确保无缓存脏数据、无越权泄露、无破坏既有 1,384 项核心回归；
  3. 核验 `tools/validate-content.mjs` 与 `tests/crb3.test.mjs` 对 1,304 条全量目录的校验覆盖真实有效。
- **验证结果**：
  - 独立验证：`npm run validate:content` 通过（**1,304 条**：7 种族、12 职业、41 背景、92 技能、176 专长、320 装备、**656 法术**），`npm test` 46 个测试文件、**1,960 项全部通过**（净增 576 项）；
  - 真机验收：Foundry 14.360 双端验证 0–9 环 L1–L4、准备/自发、Babele ZIP、MCP 路由及 31 笔演练全撤回，完成检索与 20 级卡压测；两路 Gemini 4 Neon 独立复核通过。
- **审核结论**：**需返工**（2026-12-16，审查主管 + `gpt-6.3-astra` / `gemini-4-neon` 双路 `xhigh` 独立盲审交叉实证，审阅基线 `89d2437..d528e6c`）
  - **主管实测基线**：`npm run validate:content`（1,304 条，含 656 法术）、`tsc --noEmit`、`npm run build`、`npm run build:exporter`、`npm test`（46 文件 / 1,960 项，+576 项）全通过；宽口径专名扫描（含 Paizo 设定/神祇及 WotC 版权法师名）对 `dist/pf1-reborn/main.mjs` 与 `src/content/crb3/*` 全部零命中。
  - **已核实通过项**：`C2-R2-L1`（`src/economy/ledger.ts:248-252` 迟到缓存失配锁闭与 `writeBook` 三域共用写保护）、623 CRB 法术 / 1,455 职业环级绑定零差异、全部 15 条 L1 模板公式与不死生物分支、检索静态索引与 20 级卡性能优化（无脏缓存、无越权泄露、无跳过快照/权限校验）及新增 4 魔药定价均已核验通过。
  - **High（封板前必修复，1 项）**：
    - `C3-H1` **SBC 英文含逗号复合法术名被拆分为错误单体法术**：`src/sbc/abilities.ts:32-49` 与 `src/sbc/parser.ts:173-180` 按 `/[,、;]/` 拆分法术列表，而新增 CRB 法术含 41 条带逗号英文名（如 `Cure Serious Wounds, Mass`，`src/content/crb3/a-c.json:101-102`），会被拆成 `Cure Serious Wounds`（直接命中真实 L1 单体法术）与 `Mass`，静默导入错误的法术身份、目标与环级。建议：普通法术与 SLA 在拆分前识别 `, Mass` / `, Greater` / `, Lesser` 等目录合法后缀或执行最长目录名匹配，并补回归测试。
  - **Medium（建议本轮一并修复，6 项）**：
    - `C3-M1` **`Summon Monster III` 仅修详情 URL，未补数字名 `Summon Monster 3` 检索与译包匹配**：`src/content/catalog.ts:119-124` 仅将 `Summon Monster 3` 用于生成 `source`，未纳入匹配索引（与 `docs/crb3-deferred-issues.md:12` 承诺不符）。建议：在投影层为其补充数字英文匹配键（不改冻结 `id`/`docId`/榜位），并补 API/原生检索/Babele 测试。
    - `C3-M2` **SBC 未排除体型法术 `rule.body`，将 `Enlarge Person`/`Reduce Person` 识别为必报 `Manual` 的 SLA**：`src/sbc/abilities.ts:45-54` 接入 `allSpells` 后未排除 `rule.body`，而 `src/spells/cast.ts:407-426` `checkInnate()` 明确拒绝 `r.body`。建议：在 `slaEntries` 中排除 `rule.body`（与 `checkInnate` 共用判据）。
    - `C3-M3` **延迟/陷阱触发型 L2 法术在布置施法时提前掷豁免与法抗**：`src/content/crb3/d-f.json:76`（`fire-trap`）、`q-s.json:42,76`（`sepia-snake-sigil`、`spike-stones`）、`s-z.json:33-40,48`（`symbol-of-*`、`teleportation-circle`）仍带立即 `save`/`sr`，布置时会对选中或默认施法者目标提前检定。建议：参照 `sanctuary`（`q-s.json:28`）移除立即 `save`/`sr`，保留在双语提示中。
    - `C3-M4` **`yes (object)` 规则误读致 4 条进攻/控制 L2 法术漏配生物 SR 或豁免**：`src/content/crb3/d-f.json:27`（`dimensional-anchor` 漏 `"sr":true` 且摘要误写“只在适用物品上核对法抗”）、`q-s.json:54-55`（`shout`/`shout-greater` 漏 `"save":"fort","sr":true` 且摘要偏窄）、`s-z.json:44`（`telekinetic-sphere` 漏 `"save":"ref","sr":true`，与 `resilient-sphere` `q-s.json:21` 不一致）。建议补全字段并修正摘要。
    - `C3-M5` **4 条无害友方属性 Buff 误标 `"sr": true`**：`src/content/crb3/d-f.json:47-48,91-92`（`eagles-splendor`、`eagles-splendor-mass`、`foxs-cunning`、`foxs-cunning-mass`）误配 `"sr":true`，与同组其余 8 条对称属性 Buff 及全仓 `(harmless)` Buff 不一致。建议移除。
    - `C3-M6` **`forceful-hand` 辅助战技骰与力场手系列摘要漏算施法属性调整值**：`src/content/crb3/d-f.json:86`（`forceful-hand` `roll:"1d20 + @cl + 9"`）、`g-l.json:17`（`grasping-hand`）与 `a-c.json:95`（`crushing-hand`）均漏了施法属性调整值（对比 `clenched-fist` `a-c.json:68`）。建议补全 3 条摘要并移除 `forceful-hand` 不完整 `roll`（或显式标明未含施法属性调整值）。
  - **Low（非阻断，可顺手整理，5 项）**：
    - `C3-L1` `src/content/crb3/g-l.json:23` `harm` 补 `"save":"will"`（对齐 8 条 `inflict-*-wounds`）。
    - `C3-L2` `src/content/crb3/a-c.json:10` `animal-growth` 摘要补正目标数（每 2 级 1 只动物）及 DR 10/magic、豁免 +4 抗力。
    - `C3-L3` `src/spells/engine.ts:44` `roll.replace("@cl",...)` 改 `replaceAll`；`a-c.json:64`/`g-l.json:26`/`s-z.json:43` 摘要明确持用生物亦查 SR。
    - `C3-L4` `src/economy/pricing.ts:53-60` 基线魔药白名单含仅物件法术（`bless-weapon`/`greater-magic-weapon`/`magic-vestment`），后续可区分油剂。
    - `C3-L5` `tests/encounter.test.mjs` / `tests/crb3.test.mjs` 可为 7 条新增 Cure 补非满血骰面/上限独立断言及混合不死生物目标回归。

---

### [已封板] v0.18.2 · CRB-2 账本并发与读取保护最终收口补丁
- **交付版本**：`v0.18.2`（基于 `ec2aa49`；请用 `git diff ec2aa49..HEAD` 快速核验）
- **本轮补丁范围**：
  - `C2-H3-R1`（High）：`ledger.ts` `book()` 在 `writing.has(pack)` 时直接抛 `Pending`，且 `persist()` 异常分支确保 `uncertain.add(pack)`；
  - `C2-H3-R2`（Medium）：已预热后 `pack.getDocument(bookId)` 抛错或已有账本异常读回 `undefined` 均置位 `uncertain.add(pack)` 并抛 `Uncertain`，并补齐迟到读取与首次空账本恢复防护；
  - `C2-R-L1` & `C2-R-L2`（Low）：无甲持强化盾允许衣物作魔化法衣目标；`sheet.ts` / `editor.ts` 打开窗口前提前 `ensureSettled()`。
- **验证结果**：`npm run validate:content` 通过（778 条），`npm test` 45 文件 / **1,384 项通过**（+7 项），Foundry 14.360 原服双端核验及 Gemini 4 Neon 独立复核均通过。
- **审核结论**：**通过（CRB-2 正式验收封板，可进入 CRB-3）**（2026-12-16，审查主管 + `gpt-6.3-astra` / `gemini-4-neon` 双路 `xhigh` 独立盲审交叉仲裁，审阅基线 `ec2aa49..89d2437`）
  - **主管实测基线**：`npm run validate:content`（778 条）、`tsc --noEmit`、`npm run build`、`npm run build:exporter`、`npm test`（45 文件 / 1,384 项，+7 项）全部通过。
  - **逐项闭环确认**：`C2-H3-R1`（`src/economy/ledger.ts:63-67,222-238,323-339` `beginWrite` 递增 `revisions`、写入期间拒绝并发读、异常分支保持 `uncertain` 仅由单并发 `getDocuments` 权威对账解除，迟到读不覆盖 `loaded`）、`C2-H3-R2`（`ledger.ts:224-254` 预热后读失败或已有账本异常缺失置位 `uncertain` 并抛 `Uncertain`，空世界首读失败 fail-closed 且经权威空回读正常解锁）、`C2-R-L1`（`src/spells/profile.ts:55-71` 无甲持强化盾允许衣物作魔化法衣目标且不与护腕重叠）、`C2-R-L2`（`src/character/sheet.ts:22-23`、`src/character/editor.ts:156-175` 打开输入/选择窗前提前 `ensureSettled()`）及新增 7 项回归测试全部核验有效。
  - **残留问题**：`Critical: 0` / `High: 0` / `Medium: 0`。记录 1 项非阻断 `Low` 防御性加固建议（`C2-R2-L1`）：`src/economy/ledger.ts:248` 过时代次分支可顺手检查若 `pack.get?.(bookId) !== loaded.get(pack)` 则置位 `uncertain.add(pack)`，防范理论上的乱序迟到 `getDocument` 回填污染合集内存缓存（单 GM 有序 WebSocket 下实机可达性极低，留待后续顺手补入，不阻塞 CRB-2 封板）。

---

### [历史审查记录] v0.18.1 · CRB-2（及 C1-M4-R1）独立审查返工补丁
- **交付版本**：`v0.18.1`（基于 `2a74fb1`；请用 `git diff 2a74fb1..HEAD` 核验逐项修复，含新增 `src/content/order.ts`）
- **本轮返工范围**：
  - 3 项 High：`C2-H1`（力量装备派生伤害不污染完整表单原始 `damage.flat`）、`C2-H2`（`Magic Vestment` 与工坊增强甲盾及护甲护腕按基础+最高增强先合并再取高）、`C2-H3`（未结账本中断及冷重登恢复期间原生表单保存/删除/规则编辑统一受 `ensureSettled()` 门禁保护）；
  - 5 项 Medium：`C1-M4-R1`（`visiblePools()` 保留非职业自定义 `0/0` 池）、`C2-M1`（`summaries.ts` `modifiers.ac` 改走 `defenseModifier`）、`C2-M2`（`restPatch()` 遍历原始 `spellSlots` 清空卸头带后隐藏环级 `spent` 并对齐延迟文档口径）、`C2-M3`（`editor.ts` 布尔归一化 + `wornBonuses()` 按序槽位上限截断）、`C2-M4`（负重 `load()` 传入实际体型 `actual`）；
  - 4 项 Low（`C2-L1`～`C2-L4`）及 Gemini 4 Neon 复核补充的冷加载/不确定写入、钱包与甲盾同穿细节。
- **验证结果**：`npm run validate:content` 通过（778 条），`npm test` 45 个测试文件、**1,377 项全部通过**（新增 22 项），Foundry 14.360 双端定向复验及 Gemini 4 Neon 独立复核均通过。
- **审核结论**：**需返工（仅余 `C2-H3` 账本状态机 2 处微补丁，其余 11 项及 CRB-1 已全部通过）**（2026-12-16，审查主管 + `gpt-6.3-astra` / `gemini-4-neon` 双路 `xhigh` 独立盲审交叉仲裁，审阅基线 `2a74fb1..ec2aa49`）
  - **主管实测基线**：`npm run validate:content`（778 条）、`tsc --noEmit`、`npm run build`、`npm run build:exporter`、`npm test`（45 文件 / 1,377 项，+22 项）全通过；`install.mjs:16` 登记的 `v0.18.0` 适配器 SHA-256 经独立复算逐字节一致。
  - **已彻底闭环项（11/12 + CRB-1 全闭环）**：`C1-M4-R1`（CRB-1 正式全部闭环）、`C2-H1`、`C2-H2`（含甲盾同穿与配方缓存键）、`C2-M1`～`C2-M4`、`C2-L1`～`C2-L4`、冷启动未加载保护、钱包门禁与时间跳转休息预览均已核验通过，无新回归。
  - **待修复问题（仅 `C2-H3` 新增状态机，共 1 High + 1 Medium）**：
    - `C2-H3-R1`（**High**）**并发查询流水可提前解除不确定写入保护**：`src/economy/ledger.ts:299-306` 在 `persist()` 开始时置位 `writing` 与 `uncertain`，但 `book()`（`src/economy/ledger.ts:217-226`）遇到 `uncertain` 直接 `pack.getDocuments({_id:bookId})` 回读并 `uncertain.delete(pack)`，未先阻断 `writing.has(pack)`。若写入进行中并发打开流水读取到旧镜像并清空 `uncertain`，随后原写入在服务端落盘但丢回执抛 `Uncertain`、`finally` 清除 `writing`，将导致 `writing`/`uncertain` 双空且 `loaded` 保留旧快照，同步门禁 `inventoryBlocked()` 错误放行。建议：`book()` 在 `writing.has(pack)` 时直接抛 `LabError("Pending")`（禁止写入中并发回读清状态），且 `persist()` 异常分支重新确保 `uncertain.add(pack)`，并补写入中并发读流水的单测。
    - `C2-H3-R2`（**Medium**）**已预热账本读取失败或异常缺失时未保持 fail-closed**：`src/economy/ledger.ts:228-230` 的 `pack.getDocument(bookId)` 抛错时未置位 `uncertain`，同步门禁仍沿用先前 `loaded` 的已结清旧快照放行；且先前 `loaded.get(pack)` 非空而后续 `getDocument` 返回 `undefined` 时直接覆写为 `null` 按空账本放行。建议：`getDocument` 失败或曾存在账本异常消失时均置位 `uncertain.add(pack)` 并抛 `LabError("Uncertain")`，补对应单测。
  - **Low（非阻断，可顺手带入，2 项）**：
    - `C2-R-L1` `src/spells/profile.ts:67-68` 无甲但持已永久增强盾牌（如 `+2` 盾、`hasArmor===false && hasShield===true`）时，`suitGain` 因 `hasArmor || !hasShield` 被强制置 `0` 未按普通衣物 `+0` 护甲目标结算 `Magic Vestment`（去掉该前置条件即可覆盖）。
    - `C2-R-L2` `src/character/sheet.ts:22` `gear()` 与 `src/character/editor.ts:142-148` 附加世界装备规则可在打开前提前 `ensureSettled()` 统一交互提示（写入已被底层钩子拦截，无安全风险）。

---

### [历史审查记录] v0.18.0 · CRB-2 装备、武器防具与标志性魔法物品全量（连同 v0.17.1 合并审核）
- **交付版本**：`v0.18.0`（与 `v0.17.1` 合并送审；整段变更请用 `git diff ca154fc..HEAD`，其中 `ca154fc..c0b34ed` 为 `v0.17.1` CRB-1 返工、`c0b34ed..HEAD` 为 `v0.18.0` CRB-2）
- **本轮开发任务范围（CRB-2）**：
  1. 完整收录 **320 件** CRB 装备与魔法物品（保留全部 4 件旧样板，净增 316 件），按 `src/content/crb2/` 模块拆分：武器与弹药 **82** 件、护甲盾牌及配件 **21** 件、冒险装备/炼金物品/工具套件 **124** 件、标志性高频魔法物品 **93** 件（其中 48 件提供穿戴自动派生加值，45 件保留清晰手裁边界）；
  2. 补强 `tools/validate-content.mjs` 装备价格（整数 cp）/重量/武器骰与重击/防具范围/零 PI 门禁校验；
  3. 联动角色穿戴限制、负重、护甲+盾牌推导、魔法物品同类加值取高（戒指/披风/护符/腰带/头带/加速靴等）、商店买卖、工坊升级底材/成品展示与 `foundry-mcp-bridge` 检索适配。
- **明确非目标（不审作缺漏）**：本轮未启动 CRB-3（剩余 CRB 0–9 环法术全量）；怪物图鉴不在主线范围；公开发布合规项（`LICENSE`/文档级 OGL/公开版 `README`/`L-4`）留待 `v1.0.0` 发布会话收口。
- **关键文件与产出**：`dist/pf1-reborn.zip`、`src/content/crb2/`、`src/content/source.ts`、`docs/crb2-acceptance.md`、`docs/crb2-deferred-issues.md`、`tests/crb2.test.mjs`、`integrations/foundry-mcp-bridge/`。
- **重点审核焦点**：
  1. **合并复审 `v0.17.1`（`ca154fc..c0b34ed`）**：核验 `C1-H1`（术士兼职法师物品联结池不丢/不清空 `secondPath`）、`C1-M1`～`C1-M5`、`C1-L2`～`C1-L4` 是否彻底闭环；
  2. **审核 `v0.18.0`（`c0b34ed..HEAD`）**：
     - 抽查 320 件武器/防具/装备/魔法物品价格（cp）、重量、骰面、重击、防具参数与 AoN 官方 CRB 一致性，确认零 PI 专名泄露；
     - 重点检查 48 件自动穿戴魔法物品的加值类型叠加（偏斜/抗力/天生护甲/属性增强/速度增强）、穿戴槽位或装备状态切换、与既有 Buff/房规/体型联动的交互、以及移除/卸下/撤销后无脏数据残留；
     - 核查 `economy/crafting.ts`、`economy/panel.ts` 与 `integrations/foundry-mcp-bridge/` 改动是否维持单记账方、工坊底材/升级差价准确性与 MCP 权限裁剪边界。
- **验证结果**：
  - 独立验证：`npm run validate:content` 通过（**778 条**：7 种族、12 职业、41 背景、92 技能、176 专长、**320 装备**、130 法术），`npm test` 45 个测试文件、**1,355 项全部通过**（新增 35 项）；
  - 真机抽验：Foundry 14.360 双端验证甲盾与负重联动、同类戒指取高、披风与腰带加值、商店购买、工坊升级及逐笔撤回；两路 Gemini 4 Neon 独立复核查出的速度叠加、穿戴限制、工坊底材与成品显示问题均已修复。
- **审核结论**：**需返工**（2026-12-16，审查主管 + `gpt-6.3-astra` / `gemini-4-neon` 双路 `xhigh` 独立盲审交叉仲裁，合并审阅基线 `ca154fc..2a74fb1`）
  - **分版判定**：`v0.17.1`（CRB-1 返工，`ca154fc..c0b34ed`）**基本通过**（`C1-H1`、`C1-M1`～`C1-M3`、`C1-M5`、`C1-L2`～`C1-L4` 全部彻底闭环，仅余 1 行微瑕 `C1-M4-R1`）；`v0.18.0`（CRB-2，`c0b34ed..2a74fb1`）**需返工**（320 件装备基础数据质量高、零 PI 泄露、`install.mjs` 历史哈希链完整，但运行链查出 3 项 High 与 4 项 Medium）。
  - **主管实测基线**：`npm run validate:content`（778 条，含 320 装备）、`tsc --noEmit`、`npm run build`、`npm run build:exporter`、`npm test`（45 文件 / 1,355 项）全通过；宽口径 Paizo 专名扫描 `dist/pf1-reborn/main.mjs` 与 `src/content/crb2/*` 全部零命中。CRB-3、怪物图鉴及公开发布合规项不作本轮阻断。
  - **High（封板前必修复，3 项）**：
    - `C2-H1` **力量装备派生伤害可被原生角色表单永久写回污染**：`src/models.ts:171-173` 将力量腰带差值加到派生 `s.damage.flat`，但 `src/character/sheet.ts:264-268` 与 `src/character/size-panel.ts:105-110` 仅在启用攻击方案/伙伴/变体型时禁用 `system.damage.*`。无方案且未变体型的正式角色佩戴力量装备后提交完整表单（`public/templates/actor.hbs:113`），派生值会覆盖原始 `_source.system.damage.flat` 并在卸下后永久残留。建议：力量装备产生非零伤害增量时同步禁用并剥离 `system.damage.flat` 的 `name`（或改为绑定原始值）。
    - `C2-H2` **`Magic Vestment`（魔化法衣）与工坊增强甲盾、护甲护腕存在重复叠加**：`src/economy/crafting.ts:82-90` 将永久增强直接并入 `defense`，`src/spells/profile.ts:55-60` 的 `defenseModifier()` 未扣除已有甲盾永久增强，也未在 `实甲+armorEnhancement` 与护腕之间取高（`+1` 胸甲 + CL 8 魔化法衣 `+2` 算成 `+9` 而非 `+8`；护腕 `+8` + 皮甲 `+2` + 魔化法衣 `+2` 算成 `+10` 而非 `max(8,2+2)=8`）。建议：保留/推导实甲与盾牌的基础防御及永久增强分量，先取高增强值再与护腕/法师护甲比较。
    - `C2-H3` **未结账本恢复期间，原生物品卡与装备规则编辑/删除绕过 `ensureSettled()`**：`src/character/editor.ts:94-116` 的 `preUpdateItem`/`preDeleteItem` 仅拦 `reserved` 物品，未在账本中断（`applying`/`undoing`）时阻断同角色未预留装备的原生表单保存（`public/templates/item.hbs:5-25`）、删除及规则编辑，可能破坏 `src/economy/ledger.ts:72-80` 的 `sameGoods()` 恢复快照。建议：补同步未结账本门禁与规则编辑入口 `ensureSettled()`。
  - **Medium（建议本轮一并修复，5 项）**：
    - `C1-M4-R1`（`v0.17.1`）`src/content/view.ts:20` `visiblePools()` 对无职业来源的非职业自定义池仍判断 `value.max>0 || value.spent>0`，误隐藏合法的自定义 `0/0` 池（非职业池应直接返回 `true`）。
    - `C2-M1` `src/summaries.ts:125-126` 只读摘要 `modifiers.ac` 直接用 `stacked(list,"ac",...)` 而非 `defenseModifier(list,a,false,false)`，致护腕/实甲与 `Mage Armor` 同开时实际战斗净增 `0` 但摘要误报 `+4`。
    - `C2-M2` `src/character/sheet.ts:96-98` `restPatch()` 仅遍历派生 `a.system.spellSlots` 而非原始 `a.toObject().system.spellSlots`，导致卸下属性头带后被 `deriveBooks()`（`src/character/daily.ts:46-47`）隐藏环级的 `spent` 无法随每日休息清空（重戴后仍呈已耗）；同时请对齐 `docs/crb2-deferred-issues.md:10`“不自动追踪额外法术位资格”与 `daily.ts:17` 立即增加额外法术位的口径。
    - `C2-M3` `src/character/editor.ts:104` 使用 `change("equipped")===true`（非布尔真值如 `1` 可绕过 `canEquip`）；且 `src/content/crb2/gear.ts:101-113` `wornBonuses()` 对批量/存量超槽位装备未按槽位截断（同批写入两条腰带可同时生效）。建议：`editor.ts` 归一化布尔，并在 `wornBonuses()` 按 `byOrder` 执行槽位上限截断。
    - `C2-M4` `src/character/rules.ts:168-172` 负重计算 `load(score.str,small,bag)` 仍传种族静态 `small` 而非实际体型 `actual`，变巨术等改体型后未套用对应体型负重倍率（如大型 ×2）。
  - **Low（非阻断，可顺手整理，4 项）**：
    - `C2-L1` `src/content/crb2/weapons.json:2585,2598`（`weapon-spiked-armor`）与 `armor.json:129,132`（`accessory-armor-spikes`）中文主名均叫 `"甲刺"` 易致 MCP 精确名歧义，且 4 条盾击附着武器缺 `refs`。
    - `C2-L2` `tools/validate-content.mjs:86` `!Number.isSafeInteger(r.weight*100)` 存在 IEEE-754 浮点精度风险，建议改用 `Math.abs(r.weight*100-Math.round(r.weight*100))>1e-9` 并可补魔法物品预期目标断言。
    - `C2-L3` `src/content/search.ts:62,127` 世界非防具物品输出默认 `defense:0/dexCap:-1/penalty:0`；`src/character/drop.ts:115-119` 英文界面无 `contentId` 拖放新中文专长名未匹配；`src/character/sheet.ts:212` 库存折叠区可补 `readableItem`。
    - `C2-L4` `integrations/foundry-mcp-bridge/adapter.mjs:70-81,264-272` 包装对象外层未深冻结（嵌套值仍来自系统 API 冻结副本，不影响源数据安全）。
  - **主管仲裁备注**：`GearData` 按既定数据模型以 `equipped`/`carried`/`reserved` 控制生效，未设 `enabled` 字段属正常设计，不计缺陷。

---

### [待与 CRB-2 合并复审] v0.17.1 · CRB-1 独立审查返工补丁
- **交付版本**：`v0.17.1`（基于 `ca154fc`；请与后续 CRB-2 合并审核时一并用 `git diff ca154fc..HEAD` 核验）
- **本轮返工范围**：
  - `C1-H1`（High）：统一解析唯一 `crb-bonded-object` 联结来源，术士兼职法师/启停或移除法师模板/撤回升级均不丢失联结池也不清空术士 `secondPath`；
  - `C1-M1`～`C1-M5`（Medium）：游侠 9 级反射闪避中英文补全中甲；`crafting.ts` 过滤已禁用制造专长；`editor.ts` 规则元素按钮幂等防双渲染；对齐 `panel.ts` 与 `sheet.ts` 权限可见性裁剪并隐藏顶栏未解锁 `0/0` 未来资源池；统一 `greatFortitude`/`craftArms`/`scribeScroll`/`brewPotion` 4 项专长主名与旧名检索兼容；
  - `C1-L2`～`C1-L4`（Low）：清理 4 处旧译术语、距离池 `< 5` 尺禁用消费按钮、补强 `validate:content` 门禁校验（`C1-L1` 吟游诗人技能联动保留为后续延后项）。
- **验证结果**：`npm run validate:content` 通过（462 条），`npm test` 44 个测试文件、**1,320 项全部通过**（新增 16 项），双端真机复验及 Gemini 4 Neon 独立复核均通过。
- **审核结论**：**基本通过（见上方 `v0.18.0` 合并审核结论：`C1-H1`、`C1-M1`～`C1-M3`、`C1-M5`、`C1-L2`～`C1-L4` 全部闭环，仅 `C1-M4-R1` 1 行自定义 `0/0` 池过滤微瑕随 CRB-2 补丁一并收口）**

---

### [历史审查记录] v0.17.0 · CRB-1 角色核心全量（种族 / 职业与资源池 / 技能分支 / 基础背景 / 全 CRB 专长）
- **交付版本**：`v0.17.0`（基于 `7b636cf`；请用 `git diff 7b636cf..HEAD` 核验）
- **本轮开发任务范围（CRB-1）**：
  1. 收口 `v0.16.2` 审查留下的 2 项非阻断建议（`wizard.ts` 技能名多语同步、`view.ts` `skillLabels()` 条目可见性过滤）；
  2. 全 7 个 CRB 核心种族；
  3. 全 11 个 CRB 核心职业（含 220 条 1–20 级特性记录与全部可建模每日/每轮资源池）；
  4. 全 35 项原生技能 + 57 个动态子技能分支模板（知识/工艺/表演/专业）；
  5. 四类基础背景 Traits（Combat/Faith/Magic/Social 各 10 条，共 40 条，加既有样板共 41 条）；
  6. AoN 官方 CRB 全部 **176 / 176** 项专长（其中 7 自动推导、13 操作辅助、149 手动记录、7 GM 裁决），按模块拆分在 `src/content/crb1/`。
- **明确非目标（不审作缺漏）**：本轮未启动 CRB-2（武器/护甲/冒险装备与魔法物品全量）与 CRB-3（剩余 CRB 法术全量）；公开发布合规项（`LICENSE`、文档级 OGL/CUP、公开版 `README`、`L-4`）仍留待 `v1.0.0` 发布会话收口。
- **关键文件与产出**：`dist/pf1-reborn.zip`、`src/content/crb1/`、`docs/crb1-acceptance.md`、`docs/crb1-deferred-issues.md`、`tests/crb1.test.mjs`。
- **重点审核焦点**：
  1. 11 个职业资源池公式与 AoN 官方职业页是否准确无误，多职业叠加/消耗/撤销/休息清空有无串池或重复计算；
  2. 7 种族、40 条基础背景（同类压制与不同类取高）及 176 条 CRB 专长是否零重复叠加、无伪造自动化、无版权专名（PI）泄露、来源 URL 均合法合规；
  3. `wizard.ts` / `view.ts` / `actor.ts` / `models.ts` / `summaries.ts` / `drop.ts` 联动改动是否影响既有 1,281 项核心回归或 MCP 摘要权限边界。
- **验证结果**：
  - 独立验证：`npm run validate:content` 通过（**462 条**：7 种族、12 职业、41 背景、92 技能及分支、4 装备、176 专长、130 法术），`npm test` 44 个测试文件、**1,304 项全部通过**（新增 23 项）；
  - 真机抽验：Foundry 14.360 双端验证多职业资源消耗/撤回/休息、种族与专长防重、背景同类压制、技能多语显示及 MCP 查询；Gemini 4 Neon 独立复核发现的资源重复、权限和窗口重复显示问题均已修复。
- **审核结论**：**需返工**（2026-12-16，审查主管 + `gpt-6.3-astra` / `gemini-4-neon` 双路 `xhigh` 独立盲审交叉仲裁，审阅基线 `7b636cf..ca154fc`）
  - **主管实测基线**：`npm run validate:content`（462 条）、`tsc --noEmit`、`npm run build`、`npm run build:exporter`、`npm test`（44 文件 / 1,304 项，+23 项）全通过；宽口径 Paizo 设定/神祇/地区专名扫描 `dist/pf1-reborn/main.mjs` 与 `src/content/crb1/*` 全部零命中。CRB-2/CRB-3、公开发布合规项及 `docs/crb1-deferred-issues.md` 手裁边界不作本轮阻断。
  - **整体评估**：全 7 种族、40 条基础背景（13 条自动加值零失效）、AoN 官方 176/176 CRB 专长（L1–L4 分级诚实）、92 技能分支、11 职业 127 项核心资源公式及 MCP 观察权限/深冻结边界整体质量极高；但查出 **1 项 High 兼职联结池丢失缺陷** 及 **5 项小体量 Medium**，建议定向补丁收口后封板 CRB-1：
  - **High（封板前必修复，1 项）**：
    - `C1-H1` **奥术血统术士兼职法师后物品联结资源池丢失**：`src/content/character.ts:75-76` 写死 `!d.levels.wizard && item.system.secondPath==="object"`，导致术士升级兼职法师但尚未拖入（或已禁用/移除）法师职业模板时 `crb-bonded-object` 立刻消失；且此时打开术士路线弹窗（`src/content/panel.ts:72,80`）保存会清空 `secondPath`，撤销升级也无法恢复。建议：统一按实际可用的联结来源解析唯一 `crb-bonded-object`（仅存在已启用法师模板且 `d.features.includes("object")` 时由法师承接，并与魔宠互斥），兼职不清空术士既有 `secondPath`。
  - **Medium（建议本轮一并修复，5 项）**：
    - `C1-M1` **游侠 9 级反射闪避漏中甲**：`src/content/crb1/classes.json:9` 中英文均写为“穿轻甲或无甲时生效 / in light or no armor”；AoN 官方游侠反射闪避明确包含**轻甲、中甲或无甲**（非无助状态），请同步修正中英文文本。
    - `C1-M2` **已禁用制造专长仍满足 L2 制造资格**：`src/economy/crafting.ts:31` 收集 `[...a.items].filter(i=>i.type==="feat")` 未检查 `i.system.enabled!==false`，禁用制造专长条目后仍免除缺专长特批。
    - `C1-M3` **v14 物品双钩子导致专长/增益卡重复渲染「规则元素」按钮**：`src/character/editor.ts:103-106` 同时监听 `renderGearSheet` 与 `renderSpellSheet` 且未做 `!root.querySelector("[data-reborn=rules]")` 幂等检查，指定 GM 打开任意 176 项专长卡均出现双按钮。
    - `C1-M4` **角色卡/面板可见性裁剪不对称且顶栏暴露未解锁 `0/0` 未来池**：`src/content/panel.ts:149` 漏了 `i.visible && i.testUserPermission(game.user,"OBSERVER")`；`src/character/sheet.ts:165,190` 直接遍历全部 `extensions.pools` 与 `d.ranks`，既未与摘要/内容面板对齐可见性裁剪（不可见自定义分支仅改名未隐行），也将 1–19 级游侠 5 条未解锁 `crb-hunter-1..5 0/0` 等未来池全部铺在顶栏。
    - `C1-M5` **4 项核心专长在 `public/lang/cn.json` 与 CRB-1 目录间中文主名不统一**：`greatFortitude`（健壮强韧 vs 强韧加强）、`craftArms`（及 vs 和）、`scribeScroll`（抄录 vs 抄写）、`brewPotion`（调制魔药 vs 制造药水）（`public/lang/cn.json:42,46,48,65,67`、`src/content/crb1/feats-a.json:19,27,65`、`feats-b.json:45`），导致角色卡成长区与合集卡展示分裂，且 `src/library.ts:90-95` 检索新中文名时漏掉建卡习得该专长的角色。
  - **Low（非阻断，可顺手优化，4 项）**：
    - `C1-L1` 吟游诗人逸闻知识（1 级起知识 +½ 等级且可未受训）与万事通（10 级限受训可未受训、16 级全本职）尚未接入 `src/character/rules.ts:198-207` 技能推导（属既有引擎能力边界，非 CRB-1 回归，可后续联动）。
    - `C1-L2` 摘要 4 处旧译残留：`src/content/crb1/feats-a.json:55`（斗气→气）、`feats-a.json:7`（驯兽→驯养动物）、`src/content/crb1/skills.json:312,318`（手艺→工艺）。
    - `C1-L3` `src/content/panel.ts:219-225` 距离池经非 5 尺倍数房规调整后剩余 `< 5` 尺时应禁用/隐藏消费按钮。
    - `C1-L4` `tools/validate-content.mjs:8-40` 可补 L4 显式白名单、精确背景分类计数（`=== 10`）及关键职业等级算例门禁。

---

### [已封板] v0.16.2 · P7-A 复审收口补丁
- **交付版本**：`v0.16.2`（基于 `8954796` 的收口提交；请用 `git diff 8954796..HEAD` 核验逐项改动）
- **本轮补丁范围**：
  - `R-H1`（High）：将 `publicName()` 从 `localeText()` 移至展示层与新译包导入归一化处，恢复 `v0.16.0` 存量语言槽平滑升级兼容，同时保持界面/API 零 PI 专名回显；
  - `R-M1`～`R-M3`（Medium）：`requestItemUse` 前置拦截未登记/纯手裁类法术；`models.ts` 仅对已启用职业应用 `ownedPools` 房规防僵尸池；统一动态技能卡面与战外检定名称读取多语译文覆盖；
  - `R-L1`～`R-L2`（Low）：URL `decodeURIComponent` 后做专名校验、`summaries.ts` 缺池兜底 `max: 0`、`originalHash` 改 `Set` 追加、休息补丁清空旧 `classUsage`、Actor 合集过滤后再计限额、拦截空 userinfo URL，并补齐 `device` `auto` 审批/`PREVIOUS_ADAPTER`/写入失败回读用例及异构复核顺带发现的目标数量、属性 DC 与内置技能译名细节。
- **验证结果**：
  - 独立验证：`npm run validate:content` 通过（185 条），`npm test` 43 个测试文件、**1,281 项全部通过**（新增 25 项回归测试）；
  - 真机复验：在隔离副本复现旧语言槽升级故障并验证修复后旧译文平滑可用、导出回读零变更、界面与 MCP 零专名回显；中日文技能名、类法术审批、禁用职业资源池及休息清账均通过；Gemini 4 Neon 独立复核通过。
- **审核结论**：**通过（P7-A 正式验收封板）**（2026-12-15，审查主管 + `gpt-6.3-astra` / `gemini-4-neon` 双路 `xhigh` 独立盲审一致通过，审阅基线 `8954796..7b636cf`）
  - **主管实测基线**：`npm run validate:content`（185 条）、`tsc --noEmit`、`npm run build`、`npm run build:exporter`、`npm test`（43 文件 / 1,281 项，较 `v0.16.1` 新增 25 项）全通过；`dist/pf1-reborn/main.mjs` 零残留 `Cheliax`/`Wayang`；单层百分号编码专名与空 userinfo URL 均被 CLI 负例以 exit=1 拦截。
  - **逐项闭环确认**：`R-H1`（`localeText()` 与 `publicLocaleText()`/`publicName()` 解耦，存量旧原名语言槽平滑兼容校验/导入/导出/预设同步与原值回滚，界面/API/MCP/ZIP/预设零专名回显）、`R-M1`（`checkInnate()` 与 `difficulty()` 前置拦截未登记/纯手裁/空间/能量/目标数/DC 缺失类法术，且不误伤 `self`/法术/消耗品）、`R-M2`（`ownedPools` 房规仅作用于已派生且可用的职业池，禁用职业不重建僵尸池且保留已用次数与休息清零）、`R-M3`（`skillLabels()` 统一角色卡、战内外检定与非嵌入内置技能实时按当前语言及 `locales` 覆盖解析，无缓存过期残留）、`R-L1`～`R-L2`（URL 解码门禁、空 userinfo 拦截、缺池 `max: 0`、哈希冲突追加 `Set`、休息清空 `classUsage` 并回读、Actor 限额前置过滤、`device` `auto` 审批与 `PREVIOUS_ADAPTER` 升级回归）全部核验通过。
  - **残留问题**：`Critical: 0` / `High: 0` / `Medium: 0`。仅 2 项非阻断顺手优化留待后续版本（`src/character/wizard.ts:58` 建卡向导技能名同步内容语言、`src/content/view.ts:18-25` `skillLabels()` 防御性过滤条目可见性）。公开发布合规项（`B-1`、文档级 OGL/CUP、`M-8`、`L-4`）按既定规划交由 `v1.0.0` 发布会话收口。

---

### [历史审查记录] v0.16.1 · P7-A 独立审查返工修复
- **交付版本**：`v0.16.1`（基于 `66df558` 的定向返工提交；请用 `git diff 66df558..HEAD` 核验逐项改动）
- **本轮返工范围**：
  - 全部 4 项 High：`H-1`（动物伙伴持有 `class` 时 `extensions.pools` 与摘要防崩）、`H-2` & 运行时 `B-2`（`original` 专名严格限于内部索引不入公开 `aliases`/MCP 输出，清理 `frozen.json` 中的 `Cheliax` PI 专名并补门禁检查）、`H-3`（职业轮数资源按遭遇+轮次防倒回重复扣费）、`H-4`（新增 `tests/content-resources.test.mjs`、`tests/item-request.test.mjs` 真实函数级回归测试）；
  - 全部 7 项技术 Medium（`M-1`～`M-7`）：统一控制字符/BiDi/URL 空白与 `trait.category` 小写/重复 `target` 校验、`requestItemUse` 在 `auto` 模式下显式确认不悄悄落账、战外动态技能聚合房规/计时/Provider 加值与 `specialties()` 排序、中英文技能分支去重映射、体型法术统一校验与投影一致性、搜索仅覆写官方合集名、译包导出同世界回读零隐式写入；
  - 3 项 Low（`L-1`～`L-3`）：优化 MCP 无子类型搜索避免 8 次并发全扫、修补展示与多件装备拖放细节、完善 `.gitignore`。
- **明确延后至 `v1.0.0` 发布会话收口（本轮不阻塞）**：`B-1`（最终开源 `LICENSE`、`package.json`/`system.json`/`module.json` 公开元信息）、`B-2` 文档级 OGL v1.0a Section 15 / CUP 声明、`M-8`（公开版 `README.md` 与历史验收文档脱敏整理）、`L-4`（首次 push 前邮箱隐私处理）。
- **关键文件与产出**：`dist/pf1-reborn.zip`、`docs/p7a-acceptance.md`（第 7 节返工明细）、`tests/content-resources.test.mjs`、`tests/item-request.test.mjs`、`integrations/foundry-mcp-bridge/`。
- **验证结果**：
  - 独立验证：`npm run validate:content` 通过（185 条），`npm test` 43 个测试文件、**1,256 项全部通过**（较 `v0.16.0` 新增 55 项）；
  - 真机复验：Foundry 14.360 双端复测动物伙伴摘要、倒回轮次防重、全自动模式下 MCP 首次确认仅预览且双击不重扣、动态技能加值、中英文分支去重、译包回读零变更与运行时专名清理均通过；三路 Gemini 4 Neon 独立复核通过。
- **审核结论**：**需返工**（2026-12-15，审查主管 + `gpt-6.3-astra` / `gemini-4-neon` 双路 `xhigh` 独立盲审交叉仲裁，审阅基线 `66df558..8954796`）
  - **主管实测基线**：`npm run validate:content`（185 条）、`tsc --noEmit`、`npm run build`、`npm run build:exporter`、`npm test`（43 文件 / 1,256 项）及 6 组新负例（全部 exit=1）均通过；`dist/pf1-reborn/main.mjs` 零残留 `Cheliax`/`Wayang`；`docs/review-ledger.md` 原 MCP 死链已修复。`B-1`、文档级 OGL、`M-8`、`L-4` 按既定规划延后至 `v1.0.0`，不作本轮阻断。
  - **原缺陷闭环状态**：`H-1`、`H-2`（含运行时 PI 清理）、`H-3`、`H-4`（两路均核实 `content-resources.test.mjs` 与 `item-request.test.mjs` 零受测业务 mock、真实有效）、`M-1`、`M-2`、`M-3`、`M-5`、`M-6`、`L-1`～`L-3` 均已高质量闭环；但本轮改码引入 **1 项 High 升级回归**，并遗留 **3 项小体量 Medium**，需补丁收口后再封板 P7-A：
  - **High（封板前必修复，1 项）**：
    - `R-H1` **存量语言槽升级阻断回归**：`src/content/locale.ts:45` 将 `publicName()` 放入 `localeText()`，而 `validLocales()`（`src/content/locale.ts:74`）要求 `localeText(text, key) === text`。导致 `v0.16.0` 合法保存过旧原名的世界升级后 `validLocales()` 返回 `false`，全面阻断 `exportLocales()`、`previewLocales()`（`src/content/translator.ts:100,353`，连更新无关词条也失败）与跨世界预设校验（`src/presets/settings.ts:62`）。建议：`localeText()` 仅做 XSS/markup/BiDi 清洗以保持存量兼容，将 `publicName()` 移至展示层（`localizeEntry`/`itemView`/`searchCatalog`）与新译包导入归一化处，并补回归用例。
  - **Medium（建议随补丁一并修复，3 项）**：
    - `R-M1` **不可执行类法术仍进审批队列**：`src/content/requests.ts:29` 仅检查 `usesLeft(actor, item)` 与 `technique?.manual`，未校验 `technique.spell` 是否已登记且支持 `innateCast`（`src/lab/actions.ts:121-122`、`src/spells/cast.ts:404-419`），导致未登记法术或纯手裁法术（如 `silent-image`）仍排队弹窗、确认后才报错（无静默扣账）。
    - `R-M2` **禁用职业叠加 `pool:crb-*` 房规重建僵尸池**：`src/models.ts:166-173` 在 `derivedPools()` 删除已禁用职业池后，仍对所有 `pool:` 房规遍历并重建对应键，使主卡展示僵尸池而职业面板/摘要均视为禁用（`src/content/character.ts:74-78`）。建议：对 `ownedPools` 中的键仅在对应职业已派生启用时应用房规。
    - `R-M3` **动态技能检定名未同步多语译文覆盖**：`src/content/view.ts:21-26` 卡面走 `displayLabel(mapped)` 读取 `locales` 覆盖，但 `src/content/character.ts:107-108` 与 `src/content/panel.ts:116` 仍使用硬编码 `en.name`/`cn.name`，导入多语译包后卡面名与战外检定名不一致。
  - **Low（非阻断，可顺手加固）**：
    - `R-L1` `tools/validate-content.mjs:6` 对 URL 做 `decodeURIComponent` 后再做专名门禁检查，防百分号编码绕过构建期门禁。
    - `R-L2` `src/summaries.ts:88-92` 缺池兜底显式返回 `max: 0`；`src/content/translator.ts:46-47` `originalHash` 索引改为追加 `Set` 而非覆盖；`src/character/sheet.ts:89-106` 休息补丁可顺带物理清空旧 `classUsage`；`src/content/search.ts:79-85` Actor 合集先过滤原生类型再计入 `docs.length` 限额；`src/content/catalog.ts:16-20` 拦截空 userinfo URL；后续顺手补 `device` 的 MCP `auto` 用例、`PREVIOUS_ADAPTER` 升级状态测试及写入失败回读测试。

---

### [历史审查记录] v0.16.0 · P7-A 全内容生产线定型与 MCP 适配（含首次全项目基线审查）
- **交付版本**：`v0.16.0`（`main` 首个本地 Git 快照基线；首次公开仓库发布定于 `v1.0.0` CRB 全量完成后由发布会话执行）
- **本轮开发任务范围（P7-A）**：
  1. 统一 7 大内容类型 Schema（种族、职业与特色资源池、背景 Traits、动态子技能分支、专长、物品/装备、法术），产出 185 条校验通过的结构化内容（含 55 条新增样板合集）与生产契约 `docs/p7a-content-contract.md`；
  2. 自动化内容校验脚本 `npm run validate:content` 接入构建门禁，拦截重复 ID、坏引用、缺键、非法字段与错误权威来源（6 组负例实测拦截）；
  3. 全内容原生多语言整合器（支持 Babele `.json`/`.zip` 按语言代码分槽导入整合、HTML/XSS 清洗、系统新增条目后旧译文保留、增量刷新、导出回读与跨世界同步/回滚）；
  4. 扩展 `game.system.api.v1`（`getActorSummary` 覆盖新类型，新增 `getTokenSummary` 与权限过滤 `searchCatalog`），并交付独立可还原的 `foundry-mcp-bridge` `pf1-reborn` 适配（`integrations/foundry-mcp-bridge/`）。
- **明确非目标（不审作缺漏）**：本轮仅做代表样板定型生产线，未提前大规模铺 CRB 全量数百上千条内容（留待下一阶段 **v1.0.0 里程碑**）。
- **关键文件与产出**：`dist/pf1-reborn.zip`、`docs/p7a-acceptance.md`、`docs/p7a-content-contract.md`、`docs/p7a-deferred-issues.md`、`integrations/foundry-mcp-bridge/`、`tools/validate-content.mjs`。
- **重点审核焦点**：
  1. **P7-A 核心风险**：Schema 与角色卡扩展是否破坏核心回归；校验脚本负例是否真拦截；多语言整合器清洗是否防 XSS/脚本注入；MCP 新 API 与桥接补丁是否严格按观察权限裁剪、绝不绕过 GM 审批直接落账、且未破坏 `foundry-mcp-bridge` 原有系统分支；
  2. **首次公开发布前全仓库自检**：检查全仓库源码/文档中是否存在本机绝对路径泄露、私人数据/凭据残留、未授权版权原文、许可证文件（`LICENSE`）缺失或 `package.json` 发布元信息待补项。
- **验证结果**：
  - 独立验证：`npm test` 41 个测试文件、**1,201 项全部通过**，`npm run validate:content` 通过；
  - 真机验收：Foundry 14.360 双端实测通过（含吟游表演消耗/撤回/休息、同类背景不叠加、多语言简/繁/日分槽与增量刷新、6 条真实 MCP 工具路由与同原型双 NPC 独立读血）；三路 Gemini 4 Neon 独立复核阻塞项已全部关闭。
- **审核结论**：**需返工**（2026-12-15，审查主管 + `gpt-6.3-astra` / `gemini-4-neon` 双路 `xhigh` 独立盲审交叉核验，审阅基线 `main` `66df558`）
  - **分项判定**：P7-A 工程质量 **需返工**（架构与核心安全防线扎实，需定向修复高/中危边界与回归盲区）；首次公开发布 **阻塞（需返工）**（许可证与 OGL/PI 合规未闭环；全仓 232 文件未检出本机绝对路径、凭据密钥或规则书原文抄录）。
  - **主管实测基线**：`npm run validate:content`（185 条）、`tsc --noEmit`、`npm run build`、`npm run build:exporter`、`npm test`（41 文件 / 1,201 项）及 6 组 CLI 负例（全部 exit=1）均通过。
  - **Critical / Blocker（阻塞首次公开发布，2 项）**：
    - `B-1` 缺少开源 `LICENSE`，且 `README.md:3` 明示“许可证待定，暂不公开分发”；`package.json:1-25`、`public/system.json:1-24`（标题仍含 `(P7-A)`）、`exporter/module.json:1-9` 缺少公开发布元信息（`tools/licenses.mjs:1-8` 仅打包第三方依赖许可）。
    - `B-2` 缺少 PF1 规则数据分发所需的 OGL v1.0a（Section 15）/ Paizo CUP 授权声明，且运行时数据/界面残留 Paizo Product Identity 专有词条：`src/spells/frozen.json:36`（`"Cheliax p.23"`，由 `src/library.ts:220` 直接渲染）与 `src/content/samples.json:24`（`"original":"Wayang Spellhunter"`）。
  - **High（P7-A 封板前必修复，4 项）**：
    - `H-1` 动物伙伴（`system.bond` 非空且无 `system.build`）持有 `class` 条目时，`src/models.ts:123-125,160-170` 未填充 `s.extensions.pools`，导致 `src/summaries.ts:96-99` 解引用 `v.max` 抛出未捕获 `TypeError`。
    - `H-2` `src/content/view.ts:4-7,25-26` 将 `e.original` 混入 `aliases` 并经 `src/summaries.ts:85-90` 与 `integrations/foundry-mcp-bridge/adapter.mjs:69-76,131-141` 对外输出，违背 `docs/p7a-content-contract.md:29`“原名只用作匹配索引”契约。
    - `H-3` 职业轮数资源仅在 `flags.*.classUsage.<key>` 保存最后一笔收据（`src/content/panel.ts:15-22,36-49`），遭遇追踪器回退轮次时可绕过同遭遇同轮防重。
    - `H-4` `spendResource()` 与 `requestItemUse()` 缺少业务函数级自动化回归测试（`tests/content.test.mjs:41-118` 未测扣费/撤回与 GM 审批流，`tests/mcp-adapter.test.mjs:33,168-204` 对 `requestItemUse` 使用 mock）。
  - **Medium（建议本轮修复，8 项）**：
    - `M-1` `validate:content` 边缘漏检：`src/content/catalog.ts:11` 控制字符范围小于 `src/character/drop.ts:88-91`（放行 `\u000b`/`\u001b`/BiDi 致拖放失败）；`catalog.ts:16-19` `new URL()` 静默忽略换行/制表符；`catalog.ts:31-33` `trait.category` 未限定小写致 `src/content/character.ts:35` 同类去重可被大小写绕过，且未禁同条重复 `target`。
    - `M-2` `src/content/requests.ts:49-57` 弹窗文案承诺“仅打开使用面板，仍由 GM 确认”，但 `technique` 分支调用 `useTechnique`（`src/lab/actions.ts:116-195`、`src/lab/cards.ts:127-130`）在世界 `settlement === "auto"` 且无额外条件弹窗时会直接投骰并落账。
    - `M-3` 战外动态技能检定（`src/content/panel.ts:93-106`）漏算房规/战外计时/Provider 技能加值；`src/content/character.ts:79-87` `specialties()` 未按 `sort`/`id` 确定性排序。
    - `M-4` `src/content/catalog.ts:54-62` `branchId()` 未纳入 `src/content/samples.json:25-27` 新增技能样板的双语映射，中英文分别建分支会生成重复技能键（如 `perform:dance` 与 `perform:舞蹈`）。
    - `M-5` 体型法术（`src/spells/size.ts:4-16`）未走 `src/spells/schema.ts:70-76` `definitions()` 配方层级一致性校验；`tools/pack.mjs:13-45` 与 `tools/validate-content.mjs:5-9` 对法术存在两条投影路径。
    - `M-6` `src/content/search.ts:40-44,87-94` 对所有 `source === "pack"` 条目无条件覆写为标准译名，未区分官方合集与第三方自建合集自定义名。
    - `M-7` `src/content/translator.ts:203-215,358-368` 导出会合入旧中文 `translations`，但回读同世界时未对比回退值，导致触发隐式新增写入而非零变更。
    - `M-8` 文档死链：`docs/review-ledger.md:13` 的 `[MCP](integrations/foundry-mcp-bridge/README.md)` 缺少 `../`；且 `README.md:71,75,108,125,165,188-191,201,208` 混杂作者私人世界 `reborn-lab`/`pf1-baseline` 与内部开发 SOP，部分验收文档（`docs/p6c-acceptance.md:53`、`docs/p6d-acceptance.md:84`、`docs/p6e-acceptance.md:59`）与 `tools/p7a-fixtures.mjs:6` 含本机端口/备份路径。
  - **Low（后续整理/优化，4 项）**：
    - `L-1` `integrations/foundry-mcp-bridge/adapter.mjs:262-273` 在 `packType: "Item"` 未指定子类型时并发触发 8 次全合集扫描（`src/content/search.ts:63-79`）。
    - `L-2` 展示与细节微瑕：`src/character/sheet.ts:165` 资源余量未钳制下限 `Math.max(0, ...)`；`src/content/character.ts:44` 背景规则 `type: "untyped"`；`src/character/drop.ts:232-241` 同 `contentId` 装备拖放去重；`src/content/view.ts:20-24` 动态知识分支展示名未取 `base` 本地化名。
    - `L-3` `.gitignore:1-3` 覆盖偏窄，建议补充本地配置/日志/备份忽略规则。
    - `L-4` 基线提交 `66df558` 作者邮箱为个人 Gmail，若不希望公开可在首次 push 前改用 GitHub noreply 邮箱。

---

### [已封板] v0.15.0 · P6-Final 核心引擎总验收与修 Bug
- **开发任务范围**：基于 `docs/p6-final-replay-scenarios.md` 三套真实跑团 Log 剧本（骨巷多敌混战、潮井 10 级 Boss 战 + 超尺寸武器/变巨术专项、完整跑团日闭环）完成双端真机总回放，并集中修复暴露出的核心引擎 Bug。
- **验证结果**：
  - 独立跑测：`npm test` 38 个测试文件、**1,148 项全部通过**（`dist/pf1-reborn.zip` 已产出并部署至本地 14.360 测试服）；
  - 真机回放：三套剧本全通，16 个对象冷重载双端 SHA-256 一致，共修复并加回归测试覆盖 **11 项深层缺陷**（详见 [docs/p6-final-acceptance.md](archive/p6-final-acceptance.md)），包括武器物理基准体型分离（`3d6→4d6`、`4d6→6d6`、`1d8→2d6→3d6` 压制冲击）、双条件 DR、单击改判、负向等级上限/CMD/CL 联动、普通擒抱 vs 单肢抓取、免费摔绊、GM 私密状态剥离、跳时终检与待恢复账本校验。
- **审核结论**：`已通过（监督会话复核确认封板）`

---

## 新增记录模板（后续每阶段完工复制到「最新交付记录」顶部）

```markdown
### [待审] vX.Y.Z · 阶段名
- **开发任务范围**：本次要求实现的核心功能（3–5 句简述）
- **明确非目标**：本轮刻意延后或不包含的内容
- **关键文件与产出**：`dist/...`、`docs/...`、主要改动目录
- **重点审核焦点**：高危规则、权限/隐私、撤销/并发或边界校验
- **验证结果**：`npm test` 通过数、真机验收结论、异构复核结论
- **审核结论**：`待审核`（由审核会话填写：通过 / 需返工 + 问题摘要）
```
