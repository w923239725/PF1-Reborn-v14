# PF1 Reborn · v1.5.0 候选功能速查 / Release candidate feature index

<a id="top"></a>

[入口与快捷键 / Controls](#controls) · [建卡 / Characters](#characters) · [内容 / Content](#content) · [战斗 / Combat](#combat) · [施法 / Magic](#magic) · [生存与时间 / Survival & time](#survival) · [变形与召唤 / Forms & summons](#forms) · [备团 / GM prep](#prep) · [经济与团队 / Economy & party](#economy) · [记录与迁移 / Records & migration](#records)

[文档类型 / Types](#types) · [角色字段 / Actor fields](#actors) · [物品字段 / Item fields](#items) · [客户端设置 / Client settings](#client) · [世界设置 / World settings](#world) · [隐藏设置 / Hidden settings](#hidden) · [公开接口 / Public API](#api) · [内部服务 / Internal services](#services)

操作指南 / User guide：[中文](USER_GUIDE.md) · [English](USER_GUIDE.en.md)　扩展手册 / Modding：[中文](MODDING.md) · [English](MODDING.en.md)　[迁移命令行 / Migration CLI](p9-world-import-cli.md)

**读表 / Reading the tables.** “指定 GM”指 `labGM` 指向且已联网的结算者；“正式 GM”指 Foundry 的 `GAMEMASTER` 角色；“所有者”指 OWNER，不等于获得所有写权限。只开一个结算窗口。申请、预览、报价不等于写入；跨文档操作可能部分完成。中断先查对应账本、收据和现状，不能假定原子回滚或直接重试。

“Writer” means the connected approving GM selected by `labGM`; “full GM” means Foundry’s `GAMEMASTER` role. OWNER does not grant every write. Use one writer window. Requests, previews and quotes are not commits. Multi-document work can stop partway: check the relevant ledger, receipts and live state before retrying. Do not assume atomic rollback.

<a id="controls"></a>
## 入口、界面与原生快捷键 / Entry points, UI & native keybindings

在 **游戏设置 → 配置控制 → PF1 Reborn** 改键。以下五项通过 Foundry `game.keybindings` 注册；输入框、输入法组合、重复按键及已处理事件会让行。面板内的 Delete、Esc 等不是全局绑定。  
Rebind under **Game Settings → Configure Controls → PF1 Reborn**. These five Foundry bindings yield to editable fields, IME composition, repeats and handled events. In-panel Delete and Escape are not global bindings. Source: `src/ux/keys.ts`, `src/ux/policy.ts`, `src/hud/turn.ts`.

| 标识 / ID | 用途 / Purpose | 归属与权限 / Scope & access | 默认入口 / Default control |
|---|---|---|---|
| `currentCard` | 打开当前卡；其次找选中棋子 / Open the active card, then fall back to a selected token | 本机所有者，可见生物 / Local owner, visible creature | 画布按 / On canvas: `Alt+C` |
| `endCurrentTurn` | 结束回合或发出申请；中断期间不可用 / End or request end of turn; unavailable during an interrupt | 当前所有者申请、指定 GM 确认 / Current owner requests, writer confirms | 当前回合按 / On turn: `Alt+E` |
| `toggleBarsLock` | 切换动作条总锁 / Toggle global action bar lock | 本机用户 / Local user | 按键或动作条管理 / Key or bar manager: `Alt+L` |
| `publicLibrary` | 打开团队经济管理面板，不是图鉴 / Open Party Economy Manager, not the catalog | 本机入口，受团队权限限制 / Local shortcut, roster access applies | 按键或角色目录 / Key or Actors: `Alt+B` |
| `reservedSearch` | 打开全局检索 / Open global search | 本机用户，按可见性筛选 / Local user, visibility filtered | 按键或目录检索 / Key or directory search: `Ctrl+Space` |

| 面板 / Panel | 用途 / Purpose | 归属与权限 / Scope & access | 入口 / How to open |
|---|---|---|---|
| 快速配置 / Quick setup | 配主题、内容语言、结算、负重和自动追踪；另选结算者 / Set theme, content language, resolution, load and tracking; choose writer separately | 在线正式 GM；混合本机和世界设置 / Connected full GM; local and world settings | 新空世界提示或设置 → PF1 快速配置 / New empty world prompt or Settings → PF1 quick setup |
| 重置偏好 / Reset preferences | 恢复系统界面、内容语言、按键、排序和动作条，清除钉选 / Reset UI, language, bindings, order and bars, including pins | 当前客户端，不改世界 / Current client, world unchanged | 设置 → 重置 PF1 客户端偏好 / Settings → Reset PF1 client preferences |
| 界面辅助 / UI aids | 缩放、高对比、术语解释；检测部分未保存的修改 / Scale, contrast, glossary and selected unsaved-edit warnings | 本机用户，非自动保存 / Local user, not autosave | 设置；表单悬停、关闭或刷新 / Settings; hover, close or refresh a form |
| 战斗栏 / Combat dock | 本回合查看动作、状态、持续时间，选攻击、法术、物品、战术；可折叠、排序、预览范围 / Inspect budget and effects, choose attacks, spells, items or tactics; fold, reorder and preview range | 可见自有棋子；非回合选中仅预览 / Visible owned token; selection outside a turn is preview only | 画布底部 → 头像、页签或图块 / Bottom dock → portrait, tabs or tiles |
| 动作条 / Action bars | 最多 12 条；显示、位置、行列、比例、锁定和钉选 / Up to 12 bars with visibility, position, grid, scale, locks and pins | 本机布局，槽位按世界和用户复核 / Local layout, pins checked per world and user | 动作条按钮或条头 `⋯` → 管理 / Action bars button or bar header `⋯` → Manage |
| 快捷格 / Slots | 固定攻击、法术变式、能力、装置、物品或宏引用；不复制实体 / Pin attacks, spell variants, abilities, devices, items or macros by reference | 本机用户；执行仍校验权限 / Local user; permission checks still apply | 解锁后从卡内“动作条拖放”、物品或宏栏拖入；Delete 清格 / Unlock and drag from sheet shortcuts, inventory or macro bar; Delete clears a slot |
| 外接展示 / Presentation | 动作特效、镜头订阅、本地骰子、头像和扩展文本行 / Action FX, camera listeners, local dice, portraits and extension text | 本机选择，受事件和可见性限制 / Client opt-in and visibility gates | 设置 → 桥接；角色或物品卡 → 特效 / Settings → bridges; actor or item sheet → FX |

<a id="characters"></a>
## 建卡、成长与角色卡 / Creation, advancement & sheets

| 功能 / Feature | 用途 / Purpose | 归属与权限 / Scope & access | 入口 / How to open |
|---|---|---|---|
| 成长向导 / Growth wizard | 选种族、六维、职业、生命骰、技能、专长、偏好职业奖励和可用法术；逐步预览 / Preview ancestry, scores, class, HD, skills, feats, favored class bonus and eligible spells | 指定 GM；正式构筑 / Writer; built PCs | 角色目录 → 创建 1 级角色 / Actors → Create level 1 character |
| 升级与回退 / Level history | 兼职、属性提升、职业选项与替换；核对前后状态再撤最后一级 / Multiclass, boost scores and choose options or replacements; check state before undoing the last level | 指定 GM，世界构筑角色，最高 20 级 / Writer, world builds up to level 20 | 角色卡 → 升级、撤销升级、等级历史 / Sheet → Gain a level, Undo last level, history |
| 经验 / Experience | 里程碑或三种经验曲线；按 CR 给出席者均分、舍余，可撤回，不自动升级 / Milestones or three XP tracks; split CR awards among attendees, discard remainder, undo without auto-leveling | 指定正式 GM；经验模式 / Designated full GM; XP modes | 角色目录 → 经验分发 / 撤回；卡上看进度 / Actors → Award or undo XP; progress on sheet |
| 经典卡与仪表盘 / Classic & dashboard | 总览、属性、战斗、背包、特性、技能、法术书、增益、背景、笔记 / Summary, attributes, combat, inventory, features, skills, spells, buffs, biography, notes | 权限决定操作 / Controls depend on access | 打开角色 → 外观或自定义 / Actor → Appearance or Customize |
| 紧凑 NPC / Compact NPC | 快查生命、攻击组、能力、状态和手裁注记 / Review HP, attack groups, abilities, conditions and manual notes | 按 NPC 权限；结算归指定 GM / NPC access; writer resolves | NPC 卡 → 紧凑战斗 ↔ 完整表单 / NPC sheet → Compact combat ↔ Full sheet |
| 手填与旧卡 / Manual & legacy sheets | 固定值、HD、六维和技能分支；缺值待核对，不当作零 / Fixed stats, HD, abilities and skill branches; unknown totals stay unknown | 无构筑生物；指定 GM 修订 / Unbuilt creature; writer edits | 完整卡 → 手填属性、技能、生命骰 / Full sheet → manual stats, skills and HD |
| 数值拆解 / Stat breakdown | 展示六维、AC、接触、措手不及、三豁免、先攻、CMB、CMD 来源和未解释差额 / Inspect abilities, AC variants, saves, initiative, CMB, CMD and unexplained differences | 只读，隐藏未公开来源 / Read only, undisclosed sources masked | 卡上悬停、聚焦或点击数值；Esc 关闭 / Hover, focus or click a sheet stat; Escape dismisses |
| 覆写 / Overrides | 固定或增减总值、调整法术位；记录理由，可清除 / Set totals or apply deltas, adjust slots, record reasons and clear | 指定 GM；单卡 / Writer; per actor | 构筑卡 → GM 覆写 / Built sheet → GM override |
| 房规 / House rules | 按条件调整、设值、替换属性、给加值、授予或压制；查看生效来源 / Conditional adjust, set, substitute, bonus, grant or suppress; inspect active sources | 指定 GM 编辑；世界、角色或适用物品 / Writer edits world, actor or eligible item rules | 物品目录 → 世界房规；角色、专长、增益或装备卡 → 规则 / Items → World rules; actor, feat, buff or gear → Rules |
| 物品与资源 / Inventory & pools | 携带、穿戴、槽位冲突、护甲负担、钱包；职业路径、领域、次数与撤回 / Carry, equip, check slot conflicts and armor load, edit coins, paths, domains, spends and refunds | 所有者查看，指定 GM 管理受保护值 / Owners view; writer manages protected values | 角色卡 → 物品栏、钱包、职业和资源 / Sheet → Inventory, Wallet, classes and pools |
| 技能与特征 / Skills & traits | 管理本职、受训门槛、级数预算、分支及特征启用 / Handle class skills, training, rank budgets, branches and trait toggles | 按卡和可编辑权限 / Sheet and edit permissions | 角色卡 → 技能检定、分支、特征 / Sheet → skill rolls, branches and traits |
| 体型与武器 / Size & weapons | 基础体型、体态、变化与跨档武器骰；冲突需裁决 / Base size, shape, changes and weapon dice steps; review conflicts | 指定 GM 配置；所有者看解释 / Writer configures; owner inspects | 角色卡 → 体型；增益卡 → 体型变化 / Actor → Size; buff → Size change |
| 隐私 / Privacy | 从玩家检索隐藏角色与库存；不是 Foundry 权限替代品 / Hide actor and inventory from player search, not a substitute for document permissions | 指定 GM；另查隐藏棋子、参战者及主人 / Writer; hidden tokens, combatants and master also matter | 角色卡 → 搜索隐私；另配所有权 / Sheet → Search privacy; configure ownership separately |

<a id="content"></a>
## 内容、检索、语言与审卡 / Content, search, language & audit

| 功能 / Feature | 用途 / Purpose | 归属与权限 / Scope & access | 入口 / How to open |
|---|---|---|---|
| 系统合集 / System packs | 查角色选项、装备、法术和体型模板；条目存在不意味着全自动 / Browse character options, gear, spells and sizes; coverage does not imply automation | 可见合集的观察者 / Observers of visible packs | 合集目录 → `content`、`spells`、`sizes` / Compendiums → corresponding pack |
| 全局检索 / Global search | 中英混搜世界、合集、可见棋子及物品；筛选、看详情和来源 / Mixed-language search across world, packs, visible tokens and items; filter and inspect sources | 当前用户可读范围 / Current user’s readable scope | 角色、物品或合集目录 → 搜索；↑↓ 选择，Enter 打开 / Actors, Items or Compendiums → Search; arrows select, Enter opens |
| 快捷操作 / Quick actions | 按条目加书、加卡、分享、核价购买、部署或转召唤；库存不可随意复制 / Add to book or sheet, share, quote purchases, deploy or open summons as eligible; no free stock copies | 所有者申请；指定 GM 复核，分享另验受众 / Owners request; writer reviews; audience rechecked | 检索结果 → 详情或拖至卡、地图 / Search result → details or drag to sheet/map |
| 拖放 / Template drops | 核验来源、防重复；加已知法术不等于改准备或重置消耗 / Validate source and duplicates; adding known spells does not prepare or refresh them | 所有者申请，指定 GM 写入 / Owner requests, writer applies | 模板拖到自有角色卡 / Drag a template onto an owned sheet |
| 内容语言 / Content language | 选择内容语言或跟随 Foundry；单页对照名称、说明及角色译文 / Choose content locale or follow Foundry; compare names, descriptions and actor translations | 本机用户；页面切换非世界写入 / Local user; page switching is not a world write | 合集目录 → 语言；卡片 → 语言按钮 / Compendiums → Language; sheet → language button |
| 译文管理 / Translation management | 预览、导入和导出多语言覆盖，转换兼容的 Babele 数据 / Preview, import and export locale overrides; convert compatible Babele data | 指定 GM；世界覆盖，受来源可见性限制 / Writer; world overrides subject to source visibility | 合集目录 → 翻译；角色卡 → 预览来源译文 / Compendiums → Translate; sheet → Preview source translations |
| 书目治理 / Governance | 禁用书目或内容包、禁用单项、查原因及缺源；影响新增和使用，不批量删旧卡 / Disable books, packs or entries, inspect reasons and missing sources; no bulk deletion of prior sheets | 指定 GM 制定，世界生效 / Writer configures, world scope | 合集目录 → 书目与内容治理 / Compendiums → Content governance |
| 前置 / Prerequisites | 选项过滤、客观条件校验、手裁提示和严控特批 / Filter choices, check objective requirements, flag manual checks and support strict exceptions | 世界策略；指定 GM 写理由 / World policy; writer records exceptions | 成长、加卡或审卡 → 前置与特批 / Growth, additions or audit → requirements and exceptions |
| 审卡 / Audit | 查专长名额、技能、书目、装备、负重、准备位和覆写；定位、标记、撤标 / Check feats, skills, sources, gear, load, preparations and overrides; locate, mark or revoke | 所有者查本人世界 PC；指定 GM 审队和标记 / Owners audit own world PCs; writer marks and audits party | 角色卡 → 一键查卡；角色目录 → 全队审卡 / Sheet → Audit Sheet; Actors → Audit Party |

<a id="combat"></a>
## 战斗、空间与防御 / Combat, space & defenses

| 功能 / Feature | 用途 / Purpose | 归属与权限 / Scope & access | 入口 / How to open |
|---|---|---|---|
| 追踪 / Tracking | 创建遭遇后启用或关闭系统追踪；满足初轮条件才自动开启 / Enable or disable system tracking; auto-start only for eligible new encounters | 指定 GM；每场战斗 / Writer; per combat | 原生战斗追踪器 → 启用、关闭或恢复 / Native Combat Tracker → enable, disable or recover |
| 动作经济 / Action economy | 标准、移动、迅捷、直觉、整轮、快步、行走、冲锋，含手工记账和撤回 / Standard, move, swift, immediate, full, step, walk and charge, with manual accounting and undo | 当前所有者申请；指定 GM 记账 / Current owner requests; writer records | 追踪器、角色卡动作列表或战斗栏 / Tracker, sheet action list or dock |
| 行动申请 / Intents | 复核回合标记、行动源、目标、资源和旧申请；确认或拒绝 / Recheck turn stamp, source, targets, costs and stale requests; accept or decline | 玩家申报，指定 GM 审核 / Player declares, writer reviews | 角色卡或战斗栏 → 申请 → GM 聊天卡 / Sheet or dock → request → GM chat card |
| 单目标申请 / Single-target request | 选中一个可见目标，标记或提交攻击；常规物理攻击在本回合可走战斗申请 / Mark one visible target or submit an attack; normal physical strikes can route through on-turn intents | 玩家自有世界 PC，指定 GM 复核 / Player-owned world PC, writer reviews | PC 卡 → 标记或攻击 → 私聊卡 / PC sheet → Mark or Attack → whisper card |
| 先攻与插入 / Initiative & interrupts | 延迟、预备、插入、恢复顺序与结束回合 / Delay, ready, interrupt, resume and end turn | 当前所有者申请、指定 GM 裁决 / Current owner requests; writer resolves | 追踪器 → 顺序、恢复；战斗栏 → 回合按钮 / Tracker → sequence, resume; dock → turn controls |
| 路径与借机 / Paths & AoO | 校验步距、斜步、困难地形、离开威胁、借机机会和暂停 / Check distance, diagonals, terrain and threatened exits; handle AoO and pauses | 回合内申请；指定 GM 复核 / On-turn request; writer reviews | 追踪器 → 快步、行走、冲锋 → 路径 / Tracker → step, walk or charge → route |
| 空间证据 / Spatial checks | 占格、触及、射程、夹击、墙与掩护；高差、跨层或证据不足转手裁 / Footprint, reach, range, flank, walls and cover; defer elevation, cross-level or unresolved cases | 当前场景；指定 GM 判定 / Active scene; writer adjudicates | 选目标后看攻击或施法预览 / Target tokens and inspect attack or cast preview |
| 攻击方案 / Attack profiles | 主副手、双手、弓、主次天生武器、材质、增强、附伤、连击组 / Main/off-hand, two-handed, bow, natural and secondary attacks, materials, enhancement, riders and routines | 指定 GM 配置；依回合切换 / Writer configures; switching subject to turn | 角色卡 → 攻击方案；追踪器或战斗栏 → 切换 / Sheet → loadout; tracker or dock → switch |
| 攻击与全攻 / Strikes & volleys | 普通、接触、措手不及、措手接触、战技，含威胁重击确认、附伤和减免 / Normal, touch, flat-footed, flat touch and maneuvers; confirm criticals and apply riders and mitigation | 当前所有者申请、指定 GM 结算 / Current owner requests, writer resolves | 追踪器 → 战斗、快速攻击；战斗栏 → 攻击、全力攻击 / Tracker → battle, quick strike; dock → strike, full attack |
| 战术与关系 / Tactics & relations | 猛力、致命瞄准、寓守于攻、防御式战斗；擒抱、隐形、状态与借机 / Power Attack, Deadly Aim, Expertise, defensive fighting, grapple, invisibility, conditions and reactions | 当前战斗；指定 GM 处理复杂关系 / Current encounter; writer handles complex relations | 追踪器 → 关系、开关、效果；战斗栏 → 战术 / Tracker → relations, toggles, effects; dock → tactics |
| 复合防御 / Defenses | 多条 DR 取适用最高值；能量抗性、免疫、易伤、隐蔽、真视与识破隐形 / Highest applicable DR; resistance, immunity, vulnerability, concealment, true seeing and see invisibility | 指定正式 GM 配置，卡上有只读徽标 / Designated full GM edits; sheet badges read only | 生物卡 → 复合防御 / Creature sheet → Defenses |
| 目标与镜影 / Marks & images | 绑定破邪、宿敌、破敌或自定义修正，管理镜影数与轮数 / Bind smite, favored enemy, bane or custom modifiers; manage images and rounds | 指定正式 GM；已开始战斗 / Designated full GM; started combat | 战斗追踪器 → 目标与镜影 / Combat Tracker → Marks & images |
| 骰后裁决 / Post-roll review | 查明细、改判、填净伤害、略过效果、分击或整批应用；手裁行会拦停 / Inspect rolls, override, enter net damage, omit effects and apply next/all eligible strikes; manual rows stop processing | 指定 GM；依聊天卡状态 / Writer; depends on card state | 聊天结果卡 → 编辑、应用或转手裁 / Result card → edit, apply or hand off |
| 恢复与撤回 / Recovery & undo | 撤最近可逆应用，处理待决、中断或人工结案；不重掷重放 / Reverse eligible latest application, reconcile pending or interrupted work or close manually; no automatic replay | 指定 GM；核对回合、账本与快照 / Writer; turn, ledger and snapshot checks | 结果卡 → 撤回；追踪器 → 恢复或撤销 / Result card → undo; tracker → recover or reverse |

<a id="magic"></a>
## 法术、能力与装置 / Spells, techniques & devices

| 功能 / Feature | 用途 / Purpose | 归属与权限 / Scope & access | 入口 / How to open |
|---|---|---|---|
| 法术书 / Spellbooks | 七类书；容量、已知、准备、特殊槽、已用；吟游诗人与术士仅在各自法术书内同环已知法术共享每日次数，不跨职业 / Seven books; capacity, known, prepared, restricted and spent slots. Bards and sorcerers share daily uses among known spells of the same level within each book, never across classes | 所有者查看、指定 GM 保存 / Owner views, writer saves | 角色卡 → 法术书与准备 / Sheet → Spellbook and preparation |
| 施法分层 / Casting tiers | L1 计算；L2 辅助；L3 跟踪消耗与时间；L4 卡片与消耗，主观效果手裁 / L1 calculation, L2 assistance, L3 cost and time, L4 card and cost; subjective effects stay manual | 所有者申请，指定 GM 按条目裁决 / Owner requests; writer adjudicates per entry | 法术卡看层级；追踪器 → 施法或战斗栏 → 法术 / Inspect tier on spell; Tracker → Cast or dock → Spells |
| 超魔 / Metamagic | 延时、强效、极效、瞬发；核对组合、升环、动作及准备 / Extend, Empower, Maximize and Quicken; check combinations, slot, action and preparation | 按书和当前可用位 / Per book and available slots | 法术书 → 超魔准备；施法 → 变式 / Spellbook → metamagic preparation; Cast → variants |
| 效果与检定 / Effects & checks | 豁免、法抗、接触、治疗、加值叠加、状态、持续轮与支持的 Region 光环 / Saves, SR, touch, healing, stacking, conditions, duration and supported Region auras | 指定 GM；战斗和场景 / Writer; encounter and scene | 追踪器 → 施法、效果、检定 / Tracker → Cast, Effects, Check |
| 专注 / Concentration | 按施法情境复核专注与防御施法，处理失败消耗 / Check concentration and defensive casting, including failed-cast costs | 指定 GM；适用施法流程 / Writer; applicable casts | 施法确认 → 专注选项 / Cast review → concentration options |
| 快搓工作台 / Action workshop | 创建或编辑武器、奇物、护甲、类法术、特殊能力、喷吐、凝视、增益；配次数、伤害包和成功失败分支 / Build weapons, wondrous items, armor, SLA, special, breath, gaze or buff actions with uses, packets and outcome branches | 指定 GM；自有生物 / Writer; owned creature | 生物卡或紧凑卡 → 工作台；动作 → 编辑 / Creature or compact sheet → Workshop; action → Edit |
| 消耗品 / Consumables | 魔药、卷轴、魔杖的使用校验、扣数量或充能、符合条件时撤回 / Check potions, scrolls and wands, debit quantity or charges and refund eligible uses | 关联棋子或世界角色；玩家申请、指定 GM 结算 / Linked token or world actor; player requests, writer resolves | 角色卡或追踪器 → 装置；结果卡核对 / Sheet or Tracker → Device; review receipt |
| 鉴定 / Identification | 以外观代替未鉴定真值，记录当日尝试，复核或揭示 / Mask unidentified details, track daily attempts, review or reveal | 合格所有者申请、指定 GM 裁定 / Eligible owner requests, writer rules | 装备或战利品卡 → 申请鉴定 → 聊天审批 / Gear or loot → Request appraisal → chat review |
| 一键早操 / Routines | 预演法术位、魔杖或卷轴施法队列，按支持范围扣费和撤回 / Preview slot, wand or scroll casting queues; settle and undo supported entries | 所有者申请，指定 GM 复核 / Owner requests, writer reviews | 角色目录 → 早操 → 预览、发送或撤回 / Actors → Routines → preview, send or undo |

<a id="survival"></a>
## 生存、时间与全队检定 / Survival, time & party checks

| 功能 / Feature | 用途 / Purpose | 归属与权限 / Scope & access | 入口 / How to open |
|---|---|---|---|
| 伤情 / Vitals | 处理非致命、流血、濒死、稳定、顽强、死亡和复活；查看伤情提示 / Handle nonlethal, bleed, dying, stabilization, Diehard, death and revival; inspect warnings | 所有者看状态，指定正式 GM 处置 / Owner sees state; designated full GM treats | 生物卡 → 生存面板；追踪器 → 本回合伤情 / Creature → Survival; Tracker → Turn health |
| 损伤与复原 / Injury & restoration | 分记属性伤害、吸取、临时及永久负向等级；核对豁免、复原和防死 / Separate ability damage, drain and temporary/permanent negative levels; review saves, restoration and death ward | 指定正式 GM；逐角色 / Designated full GM; per actor | 生存面板 → 调整、复原与撤回 / Survival → adjust, restore or undo |
| 毒病 / Afflictions | 登记潜伏期、频率、DC、解除次数；到期提示，非无人值守判定 / Record onset, frequency, DC and cures; due reminders, not unattended resolution | 指定正式 GM；按轮或世界时间 / Designated full GM; rounds or world time | 生存面板 → 毒病、豁免、暂停或移除 / Survival → afflictions, save, pause or remove |
| 计时 / Timers | 设置世界时间法术或状态，查看剩余和到期 / Set world-time spells or conditions; inspect remaining time and expiry | 指定 GM 设置；所有者看可见计时 / Writer sets; owner sees visible timers | 世界角色卡 → 计时效果；战斗栏 → 状态 / World actor → Timed effects; dock → badges |
| 推进 / Advance time | 分项预览时间、休整、制作与到期事件；核对每项结果 / Preview time, rest, work and expiries; review each result | 指定 GM；世界时间 / Writer; world clock | 角色目录 → 推进世界时间 / Actors → Advance world time |
| 每日休息 / Daily rest | 按资格恢复生命、已用位和每日资源；手填卡先核 HD / Restore eligible HP, spell uses and daily pools; verify HD on manual sheets | 指定 GM；符合条件的世界角色 / Writer; eligible world actor | 角色卡 → 休息或手填休息撤回 / Sheet → rest or undo manual rest |
| 全队速查 / Party overview | 汇总伤情、检定、语言和感官；GM 代投或邀请玩家掷骰 / Inspect health, checks, languages and senses; GM rolls or invites players | 指定正式 GM 发起，受邀所有者回应 / Designated full GM initiates; invited owners reply | 角色目录 → 全队速查与扎营 → 点名；聊天回应 / Actors → Party overview & camp → checks; reply in chat |
| 扎营 / Camp | 选择队员，预检风险、集中休息，按收据撤回 / Select members, check risks, rest together and undo against receipts | 指定正式 GM；不等于团队金库 / Designated full GM; separate from Party Economy Manager | 全队速查与扎营 → 扎营、撤回 / Party overview & camp → camp or undo |

<a id="forms"></a>
## 随从、变形与召唤 / Followers, forms & summons

| 功能 / Feature | 用途 / Purpose | 归属与权限 / Scope & access | 入口 / How to open |
|---|---|---|---|
| 主从绑定 / Master links | 动物伙伴、魔宠、坐骑、幻灵；按类型同步等级、生命、技能、负重或记录进化点 / Link companions, familiars, mounts or eidolons; type-specific level, HP, skill or load updates and evolution records | 所有者申请绑定调整，指定正式 GM 裁定 / Owner requests changes; designated full GM approves | 主人卡 → 伙伴；随从卡 → 主人绑定 / Master sheet → companion; follower → master link |
| 手动变形 / Manual form | 切换体型、头像和棋子图，核对占格并恢复 / Change size, portrait and token art, check footprint and restore | 指定正式 GM；适用世界生物 / Designated full GM; eligible world creature | 生物卡 → 变形、恢复原形 / Creature → polymorph, restore form |
| 召唤与变形 / Summons & forms | 选择施法或变形来源，筛选范例、可读候选及可用变体；核对天生攻击和装备融合 / Select source, filter samples, readable candidates and variants; check natural attacks and melding | 自有 PC 申请；指定正式 GM 写入 / PC owner requests; designated full GM commits | 角色卡 → 召唤与变形；适用施法或检索详情 / Sheet → Summons & forms; eligible spell or search detail |
| 怪物模板与自然变身 / Bestiary & wild shape | 核对阵营模板、水生限制、强化召唤、高等召唤和自然施法；不能表示的防御交手裁 / Check alignment templates, aquatic limits, Augment and Superior Summoning and Natural Spell; defer unsupported defenses | 自有 PC 与可用来源，指定正式 GM 设阵营 / Owned PC and eligible source; designated full GM sets alignment | 工作台 → 法术或能力、模板、候选详情 / Workbench → Spell or ability, Template, candidate details |
| 落点与批次 / Placement & batches | 选合法锚点或逐只放置；首个落点确认前可无消耗取消；定位、查批次、整批遣返不退款 / Pick a footprint or place units; cancel before first confirmation without cost; locate, check batch or dismiss without refund | 原申请人或指定正式 GM 请求，指定正式 GM 执行 / Original requester or designated full GM requests; designated full GM executes | 工作台 → 地图选点；卡上召唤列表 → 定位、遣返 / Workbench → map placement; sheet list → locate or dismiss |
| 临时棋子 / Temporary token | 手动投放、按时限清理；不走工作台法术位扣费 / Place manually and track expiry; no workbench spell-slot cost | 指定 GM；独立登记 / Writer; separate registry | 构筑卡 → 其他投放工具或手动召唤 / Built sheet → Other placement tools or manual summon |

<a id="prep"></a>
## 备团、场景与危害 / GM prep, scenes & hazards

| 功能 / Feature | 用途 / Purpose | 归属与权限 / Scope & access | 入口 / How to open |
|---|---|---|---|
| 数据块导入 / SBC | 粘贴中英数据块，核对攻击、防御、类法术和特殊条目，确认后另建固定 NPC / Parse Chinese or English statblocks, review strikes, defenses, SLAs and special entries; create a separate fixed NPC | 指定 GM；未识别内容需手裁 / Writer; review unrecognized content | 角色目录 → 导入 NPC 数据块 / Actors → Import NPC statblock |
| 随机遭遇 / Encounter | 按环境、难度、队伍和 XP 预算预览阵容、落点、宝物后生成 / Preview roster, placement and treasure by environment, difficulty, party and XP budget before generating | 指定 GM；备团批次 / Writer; prep batch | 场景目录 → GM 备团百宝箱 → 随机遭遇 / Scenes → GM prep → Encounter |
| 结案与清场 / Close or clear | 保留收益结案不同于清场撤销；先查战斗、箱子及交易 / Keeping loot is distinct from cleanup; review combat, chests and transactions first | 指定 GM；按批次检查 / Writer; batch checks | GM 备团 → 保留收益并结案或清场 / GM prep → Close encounter, keep loot or Clear / undo |
| 楼梯与传送门 / Passages | 标记原生 Region 为通道或困难地形；跨图限公开场景和非战斗关联棋子 / Mark native Regions for passage or terrain; cross-scene use needs public scenes and linked noncombat tokens | 指定 GM 配置；按通道确认或自动 / Writer configures; confirmation or automatic per passage | 场景目录 → 楼梯、传送门与地形；备团 → 双向通道 / Scenes → Stairs, portals and terrain; GM prep → Paired passage |
| 网格标定 / Grid calibration | 按参考格测量、预览比例和位置，检查后应用或恢复 / Measure reference squares, preview scale and positions, apply or restore after checks | 指定 GM；单场景 / Writer; per scene | 备团、场景配置或迁移后 → 网格标定 / GM prep, Scene Configuration or post-import → Align grid |
| 危害 / Hazards | 设置侦察、解除、触发、重置、攻击、豁免、伤害或适用法术；估算 CR 和造价 / Set detection, disablement, triggers, reset, attacks, saves, damage or eligible spell; estimate CR and cost | 指定正式 GM；受限账本 / Designated full GM; restricted ledger | 危害原卡 → 设定、快搓公式、绑定区域、触发、战外撤销 / Original hazard sheet → settings, quick formula, bind, trigger, undo outside combat |

<a id="economy"></a>
## 制造、交易与团队经济管理面板 / Crafting, trade & Party Economy Manager

| 功能 / Feature | 用途 / Purpose | 归属与权限 / Scope & access | 入口 / How to open |
|---|---|---|---|
| 制作与升级 / Craft or upgrade | 估价、核资格及 DC、材料和升级差价；预付、保留、记工、暂停、取消、完工核定 / Estimate price, eligibility, DC, materials and upgrade delta; prepay, reserve, work, pause, cancel or review completion | 指定 GM；合格工匠 / Writer; eligible maker | 角色卡 → 造物、队列；时间面板 → 工时 / Sheet → Craft, Queue; time panel → work |
| 实体商店 / Stocked shop | 配置无玩家所有者的 NPC 商店；按库存、资金、数量复核购买 / Configure an NPC shop without player owners; check stock, funds and quantity | 买方 PC 所有者申请、指定 GM 审批 / Buyer PC owner requests, writer approves | NPC 卡 → 设置；PC 卡 → 购物 → 聊天审批 / NPC → setup; PC → shop → chat approval |
| 虚拟商店 / Virtual shop | 设货架、价格、库存周期、限购和回收；询货、买卖、补货 / Configure listings, prices, stock cycles, limits and buyback; probe, buy, sell and restock | 指定 GM 管店；买方访问，可能只读 / Writer manages; buyer access may be read only | 角色目录 → 创建或管理市场；PC 卡 → 市场 / Actors → create/manage market; PC → market |
| 订单与回执 / Orders & receipts | 区分待批、处理中、成交、关闭或过期；同类申请不自动合单，撤回查冲正通知 / Distinguish pending, processing, settled, closed and expired orders; no automatic merging; check reversal notices | 买方查本单、指定 GM 逐单审批 / Buyer checks own order; writer approves per order | 市场待批列表或私聊编号 / Market pending list or whisper order number |
| 战利品 / Loot | 管理钱包和普通物品，转移、分配、急取或剩余入库 / Manage coins and ordinary items, transfer, divide, take now or sweep to vault | 按可见性及团队授权申请，指定 GM 落账 / Visibility and roster gates; writer commits | 战利品箱或战利品 NPC 卡 → 相应操作 / Loot container or loot NPC sheet → relevant action |
| 流水与恢复 / Ledger & recovery | 查交易、造物、冲正和中断步骤；符合条件才撤销或恢复 / Inspect trade, craft, reversals and interrupted steps; only eligible entries can be reversed or recovered | 指定 GM；受限记录 / Writer; restricted records | 角色目录 → 流水与恢复 / Actors → Ledger and recovery |
| 出席与授权 / Roster & access | 设出席 PC、管家与公库；给队员公库观察权而非所有权 / Set attending PCs, stewards and shared vault; grant players Observer, not Owner, on vault | 指定正式 GM 配置 / Designated full GM configures | 角色目录、设置或 `Alt+B` → 团队经济管理面板 → 出席与授权 / Actors, Settings or shortcut → Party Economy Manager → Roster & access |
| 团队财物 / Party assets | 查现金和已知资产、申请认领、发钱平分、兑换、批量分配、团购、出售或协同造物 / Inspect cash and known assets, claim, pay, split, exchange, distribute, bulk buy/sell or commission | 队员按可见性查看；管家提案，指定正式 GM 复核 / Members view permitted data; steward proposes, designated full GM reviews | 团队经济管理面板 → 财物、订单和队列；聊天审批 / Party Economy Manager → assets, orders and queue; chat approval |
| 公共负重 / Shared load | 分给队员、伙伴、坐骑、次元袋或基地；预览余量、卸包、拾回 / Allocate to members, companions, mounts, bag or base; preview capacity, drop and reclaim packs | 管家分摊、所有者管自有包，指定正式 GM 落账 / Steward allocates, owners handle own packs, designated full GM commits | 团队经济管理面板 → 公共负重分摊 / Party Economy Manager → Shared load |

<a id="records"></a>
## 记录、同步与迁移 / Records, sync & migration

| 功能 / Feature | 用途 / Purpose | 归属与权限 / Scope & access | 入口 / How to open |
|---|---|---|---|
| 战报与交接 / Archives & handoff | 检查最近 20 场战报、导出、清理及交接；战斗结束前处理待决与撤销，归档不是回滚 / Inspect last 20 reports, export, clean up and hand off; resolve pending work and undo before combat ends, not from archives | 指定正式 GM；受限战报 / Designated full GM; restricted reports | 追踪器 → 归档；日志目录 → 战报与 GM 交接 / Tracker → Archive; Journals → Archives & GM handoff |
| 编年史 / Chronicle | 配录入频道、章节、注记及筛选；核补待确认批次、预览公开与私密导出、备份后清理 / Set channels, chapters, notes and filters; reconcile pending batches, preview public/private exports and back up before cleanup | 指定正式 GM；完整备份可能含私密内容 / Designated full GM; full backup can contain private data | 日志目录 → 跑团编年史 / Journals → Chronicle |
| 跨世界配置 / World presets | 选择范围、共享或交换 JSON、比较后逐项应用；本地保留上次回退快照 / Select scope, share or exchange JSON, compare and apply selected changes; local last-sync rollback | 指定 GM；仅改当前世界和本机，共享文件非私密 / Writer; current world and client only, shared files not private | 合集目录 → 世界配置预设 / Compendiums → World presets |
| 旧角色 / Legacy actor | 单独检查旧 PF1 11.11 角色、HP 和偏移，查看导入报告 / Inspect a single legacy PF1 11.11 actor, HP and offsets; review import report | 指定 GM 导入 / Writer imports | 角色目录 → 导入旧角色；卡上 → 来源报告 / Actors → Import 11.11 character; sheet → origin report |
| 迁移来源 / Migration sources | 在线导出助手快照、离线 v9–v14 转换或兼容适配器；大型原包、数据库走 CLI / Online exporter snapshot, offline v9–v14 conversion or compatible adapter; use CLI for large sources or databases | 源世界 GM 或备份操作员 / Source GM or backup operator | 源端导出或[离线转换 / offline conversion](p9-world-import-cli.md) → 迁移包 / Source export or CLI → transfer bundle |
| 世界导入 / World import | 选 ZIP 或分卷，预检、修复映射、仅预览或选择写入；跨系统侧重团本，不移植规则脚本 / Select ZIP or volumes, preflight, repair mappings, preview only or import selection; cross-system mode targets adventures, not rule scripts | 指定 GM；先备份，在独立世界核验 / Writer; back up first and verify in a separate world | 角色目录 → 导入 PF1 / 跨系统团本 → 预检 / Actors → Import adventure → Review |
| 团本映射 / Adventure mapping | 核对文件夹、地图、棋子、日志、表、播放列表和合集；异系统生物匹配 PF1 原型或建占位，物品仅供参考 / Review folders, maps, tokens, journals, tables, playlists and packs; map foreign creatures to PF1 templates or placeholders and keep items as references | 指定 GM；不转换异系统战斗值 / Writer; no foreign combat-stat conversion | 迁移预检 → 跨系统确认与匹配 / Import review → adventure confirmation and matching |
| 数值与报告 / Stats & reports | 选择固定值或构筑重算；复核 HP、HD、技能、攻击与防御；当前项后暂停，查失败和脱敏摘要 / Choose fixed or rebuilt stats; review HP, HD, skills, attacks and defenses; pause after current item, inspect failures and redacted summary | 指定 GM；不是全包事务 / Writer; not a bundle-wide transaction | 导入映射台 → 进度 → 签收报告；卡上看提示 / Mapping → progress → audit report; inspect sheet warnings |
| 受限历史 / Restricted history | 显式选择并解锁受限聊天；与公开报告分离 / Explicitly opt into and unlock restricted chat separately from public reports | 获授权指定 GM / Authorized writer | 导入 → 受限聊天；角色目录 → GM archive / Import → restricted chat; Actors → GM archive |
| 媒体 / Media | 配图像、地图与音频目录，选图、核对包内资源、补拷缺件；目录名不是访问控制 / Set art, map and audio directories, pick media, check bundled assets and copy missing files; names are not ACLs | GM 管理，文件操作另受 Foundry 权限限制 / GM management; Foundry file permissions apply | 设置 → 管理目录 `mediaDirectoriesMenu`；卡片选择器或迁移报告 / Settings → Manage directories; sheet picker or migration report |

[返回目录 / Contents](#top)

<a id="types"></a>
## 四种 Actor、八种 Item / Four Actor and eight Item types

类型与本地化 / Types and localization: `public/system.json`, `public/lang/cn.json`, `public/lang/en.json`. 注册与模型 / Registration and models: `src/main.ts`, `src/models.ts`, `src/core/sheets.ts`. 下表是文档类型，不是可用操作授权表 / These are document types, not authorization grants.

| `type` | 用途 / Purpose | 归属与模型 / Document & model | 入口 / Entry |
|---|---|---|---|
| `character` | 玩家角色，构筑或手填 / Built or manual PC | 角色 / Actor · `CreatureData` | 角色目录 → 建卡或创建角色 / Actors → wizard or create |
| `npc` | 非玩家生物、随从或商贩 / NPC, follower or vendor | 角色 / Actor · `CreatureData` | 角色目录 → 创建或 SBC / Actors → create or SBC |
| `hazard` | 陷阱与危害 / Traps and hazards | 角色 / Actor · `HazardData` | 角色目录 → 危害原卡 / Actors → original hazard sheet |
| `loot` | 战利品与公库容器 / Loot or shared vault container | 角色 / Actor · `LootData` | 角色目录 → 战利品箱 / Actors → Loot container |
| `gear` | 物品、装备及消耗品 / Goods, equipment and devices | 物品 / Item · `GearData` | 物品目录或库存 → 装备卡 / Items or inventory → Gear sheet |
| `spell` | 法术条目，非已用位 / Spell reference, not a spent slot | 物品 / Item · `SpellData` | 法术合集或角色法术库 / Spells pack or character spell library |
| `feat` | 专长及适用规则 / Feat and applicable rules | 物品 / Item · `SpellData` | 合集或卡上专长 / Pack or sheet feats |
| `buff` | 增益、状态或体型效果 / Buff, condition or size effect | 物品 / Item · `SpellData` | 物品目录或卡上增益 / Items or sheet buffs |
| `race` | 种族条目，非整套构筑 / Ancestry reference, not a whole build | 物品 / Item · `SpellData` | 内容合集 → 种族 / Content pack → ancestry |
| `class` | 职业、路径和资源 / Class, paths and resources | 物品 / Item · `ClassData` | 内容合集或卡上职业 / Content pack or sheet classes |
| `trait` | 背景特征与启用状态 / Background trait and activation | 物品 / Item · `SpellData` | 内容合集或卡上特征 / Content pack or sheet traits |
| `skill` | 技能、级数与专业分支 / Skill, ranks and specialty | 物品 / Item · `SpecialtyData` | 内容合集或卡上技能 / Content pack or sheet skills |

<a id="actors"></a>
## 角色关键字段 / Actor field map

路径以文档为根。下表“生物”仅指 `character`、`npc`。`prepareDerivedData()` 会按构筑、伤情、体型、方案等重算部分值；表内路径用于定位，非绕过表单直接写入的承诺。  
Paths start at the document. “Creature” means `character` or `npc`. Derived preparation can recalculate stats from build, injuries, size and loadout. These are inspection paths, not a direct-write contract.

| 路径 / Path | 用途 / Purpose | 归属 / Scope | 查看或维护 / Inspect or manage |
|---|---|---|---|
| `system.secret` | 玩家检索隐私；危害初始为真，其余为假 / Player-search privacy; initially true on hazards, false elsewhere | 四种角色 / All Actors | 搜索隐私、危害封存 / Search privacy, hazard sealing |
| `system.creature` | 来源、等级、CR、类别和标签 / Provenance, level, CR, type and traits | 四种角色，可空 / All Actors, nullable | 目录筛选、导入映射 / Catalog filters, import mapping |
| `system.hazard` · `system.hazardKey` | 危害数据入口与受限记录键；不能从公开字段推断完整配置 / Hazard input and restricted record key; public fields are not the full record | 危害，指定正式 GM / Hazard, designated full GM | 危害卡读取受限账本 / Hazard sheet reads restricted ledger |
| `system.venue` | 非场所、商店、战利品或虚拟市场 / None, shop, loot or market role | 生物默认 `none`，箱默认 `loot` / Creature or loot container | 商店设置、战利品卡 / Shop setup, loot sheet |
| `system.wallet` | `pp`、`gp`、`sp`、`cp` 分币种数量 / Counts by denomination | 生物与箱 / Creature and loot | 钱包、交易或金库 / Wallet, trade or vault |
| `system.build` | `race`、`flexible`、`scores`、`steps` 等构筑源；空值表示无构筑 / Ancestry, flexible ability, scores and level steps; null means no build | 生物 / Creature | 成长向导与历史 / Growth wizard and history |
| `system.experience` | 累计经验，不是等级 / Accrued XP, not level | 生物 / Creature | 经验分发与进度 / XP awards and progress |
| `system.summary` · `system.npcScores` | 简介和手填六维 / Summary and manual scores | 生物 / Creature | 完整表单或导入 / Full form or import |
| `system.manualHD` | 手填生命骰数，未知可空 / Manual HD count, null if unknown | 无构筑生物 / Unbuilt creature | 手填生命骰、休息核对 / Manual HD and rest review |
| `system.manualSkills` | `id/key/name/branch/ability/rank/cs/total`；原始总值不含本系统临时修正 / Skill identity, branch, ability, ranks, class flag and original total before local temporary modifiers | 无构筑生物 / Unbuilt creature | 手填技能、旧卡迁移 / Manual skills, legacy import |
| `system.rulings` · `system.house` | GM 覆写与本卡规则条目 / GM rulings and actor rule entries | 生物 / Creature | 覆写、房规编辑器 / Override and rule editor |
| `system.bond` · `system.masterLink` | 旧伙伴记录及主从链接，含主人、类型、成长和暂停状态 / Legacy bond and master, kind, progression and suspension | 随从生物 / Creature follower | 伙伴或绑定面板 / Companion or link panel |
| `system.activePolymorph` | 当前形态的名称、来源、体型、图像和可选机制 / Current form name, source, size, art and optional mechanics | 生物，可空 / Creature, nullable | 变形与恢复 / Form and restore controls |
| `system.stature` | `base` 与 `shape`，初始 `auto`、`tall` / Base size and tall/long shape | 生物 / Creature | 体型面板 / Size panel |
| `system.hp` · `system.hp.value` · `system.hp.max` · `system.hp.temp` | 当前、上限与临时生命 / Current, maximum and temporary HP | 生物 / Creature | 生命栏、战斗结算 / HP controls, combat resolution |
| `system.nonlethal` | 非致命累计，独立于当前生命 / Accrued nonlethal damage separate from HP | 生物 / Creature | 生存面板与受击 / Survival and hits |
| `system.abilityDamage` | 六维伤害，按每两点算相应减值 / Ability damage; penalties per two points | 生物，按属性 / Creature, per ability | 生存 → 调整或次级复原 / Survival → adjust or lesser restoration |
| `system.abilityDrain` | 六维吸取，影响有效属性 / Drain reduces effective scores | 生物，按属性 / Creature, per ability | 生存 → 吸取或复原 / Survival → drain or restoration |
| `system.negativeLevels` | `temp` 与 `permanent` 分账 / Separate temporary and permanent levels | 生物 / Creature | 生存 → 负向等级与豁免 / Survival → negative levels and saves |
| `system.survival` · `system.survival.afflictions` | 稳定、流血、顽强、死亡、毒病、豁免、防死、语言与感官 / Stability, bleed, Diehard, death, afflictions, saves, ward, languages and senses | 生物 / Creature | 生存面板、全队速查 / Survival and party overview |
| `system.initiative` · `system.speed` | 先攻与速度；速度允许未知 / Initiative and speed; speed may be unknown | 生物 / Creature | 战斗区、移动预览 / Combat section, movement preview |
| `system.ac` · `system.defenses` | 常规 AC；`touch`、`flat`、`flatTouch`、`maneuver` 分列 / Normal, touch, flat-footed and flat-touch AC plus CMD | 生物 / Creature | 防御数值拆解 / Defense breakdown |
| `system.dr` · `system.energy` | 基础减伤与按能量分类的抗性、免疫 / Base DR and per-energy resistance/immunity | 生物 / Creature | 完整卡与防御徽标 / Full sheet and defense badges |
| `system.defenseArray` | `dr` 的 `requires`、`match` 条件，`energy`、`conceal`、`trueSight`、`seeInvisible` / Conditional DR, energy rules, concealment and senses | 生物 / Creature | 复合防御面板 / Defenses panel |
| `system.battle` | 触及与威胁、借机、连击次数、等级、位数、DC、SR、`fort/ref/will` / Reach, threat, AoO, strikes, level, slots, DC, SR and saves | 生物 / Creature | 完整卡、回合与施法 / Full sheet, turn and casting |
| `system.attack` · `system.damage` | 命中、CMB、士气；骰数、骰面、固定值、额外骰、重击范围及倍率 / Attack, CMB and morale; dice, flat bonus, extra dice, threat and multiplier | 生物 / Creature | 完整卡或当前攻击方案 / Full sheet or active attack profile |
| `system.loadout` | `active`、`profiles`、`bab`、绕过标签及精准和重击免疫 / Active profile, alternatives, BAB, bypass tags and precision/critical immunity | 生物 / Creature | 攻击方案管理 / Loadout manager |
| `system.magic` | 不死、宿敌、天生武器、弓、护甲、盾与增强参数 / Undead, favored, natural, bow, armor, shield and enhancement inputs | 生物 / Creature | 完整卡与方案推导 / Full sheet and profile derivation |
| `system.spellSlots` | 按书和环级索引容量、已知、准备、特殊槽、超魔和消耗收据 / Capacity, known, prepared, restricted, metamagic and spent receipts keyed by book and level | 生物 / Creature | 法术书，如 `wizard-1` / Spellbook, e.g. `wizard-1` |
| `system.spellFx` · `system.timed` | 法术特效映射与世界时间效果 `entries` / Spell FX map and world-time effects | 生物 / Creature | 法术特效与计时面板 / Spell FX and timers |
| `system.extensions` · `system.extensions.pools` | `tracks` 与资源池的上限、消耗、刷新方式 / Tracks and pool maximum, spent and refresh mode | 生物 / Creature | 职业与资源区 / Class and resource controls |
| `system.lastRest` | 上次休息时间，初始为空 / Last rest time, initially null | 生物 / Creature | 休息或扎营 / Rest or camp |

<a id="items"></a>
## 物品关键字段 / Item field map

**1.5.12** · `system.details` 是各类卡片共用的可选详情，不增加原生 Item 类型。`category` 指定编辑界面，`changes` 存条件修正，`actions` / `activeAction` 存动作及当前选择，`expiresAt` 为限时增益的世界秒数。`capacity` 按磅计，`weightPercent` 是内容计重比例而非减免比例。旧条目缺此字段时按原目录读，不修改合集。

Optional per-copy `system.details` selects a category editor without introducing document types. Changes are conditional modifiers; actions store alternatives and the active index. Expiry uses world seconds. Capacity is in pounds; the weight percentage is the share **counted**. Legacy items use catalog defaults. See [search and item sheets](releases/RELEASE_NOTES_v1.5.12.md).

| 路径 / Path | 用途 / Purpose | 归属 / Scope | 查看或维护 / Inspect or manage |
|---|---|---|---|
| `system.contentId` · `system.summary` | 内容标识和简介；不是文档 UUID / Catalog identity and summary, not document UUID | 全部物品 / All Items | 目录详情与物品卡 / Catalog details and sheet |
| `system.sourceBook` · `system.sourcePack` · `system.sourcePage` | 书目、来源包和页码 / Book, pack origin and page | 全部物品 / All Items | 来源显示与治理 / Provenance and governance |
| `system.fxPreset` · `system.technique` | 展示预设与动作模板、次数、攻击、豁免、效果或手裁描述 / FX preset and technique, uses, attack, save, effects or manual note | 全部物品模型，按类型适用 / All models, type dependent | 特效面板、动作工作台 / FX panel, action workshop |
| `system.house` | 物品规则条目 / Item rule entries | 全部物品模型，编辑限适用类型 / All models, eligible types editable | 装备、专长或增益 → 规则 / Gear, feat or buff → Rules |
| `system.identified` · `system.unidentifiedName` | 默认已鉴定；未鉴定时按外观显示 / Identified by default; otherwise display appearance | 装备 / Gear | 装备卡 → 隐藏或揭示 / Gear sheet → mask or reveal |
| `system.identifyDC` · `system.seal` | 鉴定难度字段与封存关联键；外壳不保证可恢复真值 / Appraisal DC field and custody key; a shell may lack recoverable originals | 装备，受限真值 / Gear, restricted originals | 鉴定申请与 GM 流水 / Appraisal and GM ledger |
| `system.quantity` · `system.weight` · `system.price` | 数量、单位重量（磅）和单价（铜币） / Quantity, unit weight in lb and unit price in cp | 装备 / Gear | 库存、商店核价 / Inventory, shop quote |
| `system.kind` · `system.carried` · `system.equipped` | 类别、是否携带和穿戴 / Kind, carried and equipped state | 装备 / Gear | 库存 → 编辑 / Inventory → edit |
| `system.defense` · `system.dexCap` · `system.penalty` · `system.restrictive` · `system.heavy` | 护甲或盾防御、敏捷上限、检定减值和移动限制 / Armor or shield defense, Dex cap, check penalty and speed restrictions | 装备 / Gear | 装备卡与负重拆解 / Gear sheet and load details |
| `system.reserved` · `system.product` | 占用标识、制成品配方及适用充能 / Reservation marker, recipe and applicable charges | 装备 / Gear | 制造队列、消耗品 / Crafting queue, devices |
| `system.enabled` · `system.sizeChange` | 启用标记和可选体型变化 / Enabled flag and optional size change | 非装备物品 / Non-gear Items | 特征、增益开关或体型编辑 / Trait or buff controls, size editor |
| `system.rank` · `system.branch` | 等级或级数与分支 / Level or ranks and specialty | 职业、技能 / Class and skill | 卡上职业和技能条目 / Sheet class and skill entries |
| `system.path` · `system.secondPath` | 主要与次要路径选项 / Primary and secondary path choices | 职业 / Class | 职业 → 选择能力或领域 / Class → Select powers or domains |

[返回目录 / Contents](#top)

<a id="client"></a>
## 客户端设置 / Client settings

注册命名空间 / Namespace: `pf1-reborn`. 读取 / Read: `game.settings.get("pf1-reborn", key)`. 共 51 项：本机 19、世界 32，含[隐藏项](#hidden)。表中为注册默认值，不是本桌当前值；引号表示字符串。“设置”指游戏设置 → 配置设置 → PF1 Reborn。  
51 registrations: 19 client and 32 world, including [hidden entries](#hidden). Defaults are registration values, not this world’s current values. Quotes denote strings. “Settings” means Game Settings → Configure Settings → PF1 Reborn.

| Key | 默认 / Default | 用途 / Purpose | 作用域 / Scope | 入口 / Entry |
|---|---|---|---|---|
| `theme` | `"parchment"` | 五套配色、自选或扩展 / Five palettes, custom or extension | 客户端 / Client | 角色卡 → 外观 / Sheet → Appearance |
| `sheetLayout` | `"classic-pf1"` | 十页签、现代或扩展 / Tabs, dashboard or extension | 客户端 / Client | 角色卡 → 外观 / Sheet → Appearance |
| `sheetShape` | `"classic"` | 方角、圆角、切角 / Classic, rounded or chamfered | 客户端 / Client | 角色卡 → 外观 / Sheet → Appearance |
| `sheetDensity` | `"compact"` | 紧凑、舒适、宽松 / Compact, comfortable or spacious | 客户端 / Client | 角色卡 → 外观 / Sheet → Appearance |
| `customPalette` | `{"accent":"#743b28","background":"#faf1df","surface":"#fffaef","text":"#30241b"}` | 自选配色 / Custom colors | 客户端 / Client | 外观 → 自选 / Appearance → Custom |
| `sheetWidgets` | `{}` | 分布局格子与字段顺序 / Per-layout order and visibility | 客户端 / Client | 自定义格子与元素 / Customize widgets & fields |
| `sheetStyleMigrated` | `false` | 旧版偏好已转换 / Old preferences converted | 客户端 / Client | 首次载入 / First load |
| `cursorPack` | `"auto"` | `auto` 优先可用光标包，无包时仅暗金主题按 `fantasyCursor` 决定是否使用内置光标；`off` 关闭全部自定义光标，恢复原生指针 / `auto` prefers available packs, falling back to `fantasyCursor` only in the fantasy theme; `off` disables all custom cursors and restores the native pointer | 客户端 / Client | 设置 → 光标包 / Settings → Pointer pack |
| `fantasyCursor` | `false` | 内置暗金光标 / Built-in fantasy cursor | 客户端 / Client | 设置 → 暗金奇幻光标 / Settings → Fantasy cursor |
| `uiScale` | `"100"` | 系统界面缩放，90、100、115、130% / System zoom at four percentages | 客户端 / Client | 设置 → 系统界面缩放 / Settings → System UI scale |
| `highContrast` | `false` | 加强系统界面对比度 / Increase system UI contrast | 客户端 / Client | 设置 → 高对比度 / Settings → High contrast |
| `glossary` | `true` | 显示术语提示 / Show glossary tooltips | 客户端 / Client | 设置 → 悬停术语解释 / Settings → Glossary tooltips |
| `searchLimit` | `10` | 全局检索条数，范围 5–30 / Global result count, range 5–30 | 客户端 / Client | 设置 → 全局检索条数 / Settings → Global search results |
| `flow` | `"assisted"` | 交互确认节奏 `manual`、`assisted`、`auto`；非世界结算策略 / Confirmation workflow, not world resolution policy | 客户端 / Client | 设置 → 确认流程 / Settings → Confirmation workflow |
| `reactionAlert` | `"highlight"` | 反应提示 `off`、`highlight` 或 `banner` / Disable, highlight or show reaction banner | 客户端 / Client | 设置 → 反应提醒 / Settings → Reaction alert |
| `nativeHUD` | `true` | 显示底部战斗栏，不是独立动作条布局 / Show combat dock, separate from action bar layouts | 客户端 / Client | 设置 → 底部战斗栏 / Settings → Combat dock |
| `hudRangeRing` | `true` | 悬停预览适用射程，不裁定效果线 / Preview supported ranges, not line-of-effect rulings | 客户端 / Client | 设置 → 范围环 / Settings → Preview ranges |
| `externalHUD` | `true` | 允许外接行动栏查询与申请，不授予写权限 / Allow external HUD queries and requests, not write privileges | 客户端 / Client | 设置 → 外接行动栏 / Settings → External HUD |
| `lifecycle` | `true` | 派发只读生命周期事件 / Dispatch read-only lifecycle events | 客户端 / Client | 设置 → 只读动作事件 / Settings → Read-only action events |
| `fx` | `true` | 允许特效订阅和适用预设播放 / Enable FX subscribers and eligible presets | 客户端 / Client | 设置 → 动作动画桥接 / Settings → Action effects bridge |
| `camera` | `false` | 放行镜头订阅，不自带跟拍逻辑 / Allow camera listeners, not built-in tracking | 客户端 / Client | 设置 → 镜头桥接 / Settings → Camera bridge |
| `diceBridge` | `false` | 可用时演出本地 GM 骰子 / Present local GM dice when supported | 客户端，GM / Client, GM | 设置 → 本地骰子演出 / Settings → Local GM dice |
| `portraitBridge` | `true` | 允许受限头像和原型棋子路径查询 / Permit guarded portrait and prototype token path queries | 客户端 / Client | 设置 → 头像路径适配 / Settings → Portrait path bridge |

<a id="world"></a>
## 世界设置 / World settings

| Key | 默认 / Default | 用途 / Purpose | 作用域 / Scope | 入口 / Entry |
|---|---|---|---|---|
| `labGM` | `""` | 未指定；选一名在线正式 GM 结算 / Unassigned; select one online full GM as writer | 世界，GM / World, GM | 设置 → 指定结算 GM / Settings → Designated approving GM |
| `settlement` | `"chat"` | 聊天卡复核；自动应用须世界策略与结算端 `flow` 均为 `auto`，且无审批、手填伤害、绊摔或手裁等阻碍 / Chat review; auto-apply requires both world policy and writer flow on auto, no required approval, manual damage, trip or manual rows | 世界，GM / World, GM | 设置 → 世界战斗结算；指定 GM 可切换 / Settings → World combat resolution; writer can toggle |
| `autoTracker` | `true` | 自动追踪满足条件的新遭遇，不覆盖明确关闭 / Track eligible new encounters without overriding opt-out | 世界，指定正式 GM 执行 / World, designated full GM acts | 设置 → 新遭遇自动追踪 / Settings → Automatically track new encounters |
| `timeMode` | `"narrative"` | 轻量叙事或严格模拟，均不按现实时间推进 / Narrative or strict, both manual | 世界，GM / World, GM | 设置 → 世界时间模式 / Settings → World time mode |
| `hpPermission` | `"approval"` | 玩家直改、申请或仅 GM，均由指定 GM 记账 / Owner, approval or GM only, designated writer records changes | 世界，GM / World, GM | 设置 → 玩家生命值编辑权限 / Settings → Player HP editing |
| `creationApproval` | `false` | 强制人工审核合规建卡 / Require manual approval for valid builds | 世界，GM / World, GM | 设置 → 玩家建卡需人工审批 / Settings → Manually review player creation |
| `woundsPC` | `"off"` | 玩家角色伤势关闭、标准或重度 / PC wounds off, standard or double | 世界，GM / World, GM | 设置 → 伤势阈值 PC / Settings → Wound thresholds PC |
| `woundsNPC` | `"off"` | 非玩家角色伤势关闭、标准或重度 / NPC wounds off, standard or double | 世界，GM / World, GM | 设置 → 伤势阈值 NPC / Settings → Wound thresholds NPC |
| `xpMode` | `"milestone"` | 里程碑或 `fast`、`medium`、`slow` 经验曲线 / Milestones or fast, medium, slow XP | 世界，GM / World, GM | 设置 → 升级方式 / Settings → Advancement |
| `prerequisiteMode` | `"soft"` | 软提示；`strict` 拦截未达客观条件的新增 / Warn, or block unmet objective prerequisites in strict mode | 世界，GM / World, GM | 设置 → 前置校验 / Settings → Prerequisite checks |
| `loadMode` | `"light"` | `off` 免负重，轻规则计重，`strict` 另按实体币支付 / Off skips load, light counts weight, strict adds physical coin settlement | 世界，GM / World, GM | 设置 → 负重与实体币 / Settings → Encumbrance & coinage |
| `quartermaster` | `true` | 启用团队经济管理面板与出席名单 / Enable Party Economy Manager and attendance | 世界，GM / World, GM | 设置 → 团队经济管理面板 / Settings → Party Economy Manager |
| `formsSummons` | `true` | 启用召唤与变形工作台 / Enable summons and forms workbench | 世界，GM / World, GM | 设置 → 召唤与变形 / Settings → Summoning and transformation |
| `gmPrep` | `true` | 开放备团工具 / Enable prep toolkit | 世界，GM / World, GM | 设置 → GM 备团，需重载 / Settings → GM prep, reload |
| `sbc` | `true` | 开放 GM 数据块导入器 / Enable statblock importer | 世界，GM / World, GM | 设置 → SBC，需重载 / Settings → SBC, reload |
| `crafting` | `true` | 启用造物与排程 / Enable crafting and scheduling | 世界，GM / World, GM | 设置 → 魔法制造，需重载 / Settings → Crafting, reload |
| `economy` | `true` | 启用原生经济功能 / Enable native commerce | 世界，GM / World, GM | 设置 → 原生经济，需重载 / Settings → Native commerce, reload |
| `externalTrade` | `false` | 外接商店独占交易记账，停用原生交易写入 / Make external store sole trade writer; disable native trade writes | 世界，GM / World, GM | 设置 → 外部商店独占，需重载 / Settings → External store, reload |
| `chronicle` | `false` | 编年史录入总开关；下列频道不能单独启动录入 / Master recording switch; channels cannot start recording alone | 世界，GM / World, GM | 设置或日志 → 跑团编年史 / Settings or Journals → Chronicle |

<a id="hidden"></a>
## 隐藏设置 / Hidden settings (`config: false`)

**8 个频道开关 / Eight channel switches.** 不在通用配置清单，但可在编年史面板设置 / Not listed in standard settings; configurable in the Chronicle panel.

| Key | 默认 / Default | 用途 / Purpose | 作用域 / Scope | 入口 / Entry |
|---|---|---|---|---|
| `chronicleBattle` | `true` | 战斗动作结果 / Combat results | 世界，指定正式 GM / World, designated full GM | 编年史 → 战斗 / Chronicle → Combat |
| `chronicleTravel` | `true` | 切图与转场 / Scene changes and travel | 世界，指定正式 GM / World, designated full GM | 编年史 → 转场 / Chronicle → Travel |
| `chronicleTime` | `true` | 时间与休整 / Time and rest | 世界，指定正式 GM / World, designated full GM | 编年史 → 时间 / Chronicle → Time |
| `chronicleLoot` | `true` | 击倒与分赃 / Defeats and loot | 世界，指定正式 GM / World, designated full GM | 编年史 → 战利品 / Chronicle → Loot |
| `chronicleTrade` | `true` | 购买、出售及回收 / Purchases, sales and buyback | 世界，指定正式 GM / World, designated full GM | 编年史 → 交易 / Chronicle → Trade |
| `chronicleCraft` | `true` | 制造与升级 / Crafting and upgrades | 世界，指定正式 GM / World, designated full GM | 编年史 → 制造 / Chronicle → Crafting |
| `chronicleGM` | `false` | 收录符合条件的本结算 GM 发言 / Include eligible speech by the recording GM | 世界，指定正式 GM / World, designated full GM | 编年史 → GM 发言 / Chronicle → GM speech |
| `chronicleIC` | `false` | 收录符合条件的玩家角色发言及表情 / Include eligible player IC and emotes | 世界，指定正式 GM / World, designated full GM | 编年史 → 角色发言 / Chronicle → IC |

**12 个隐藏状态或配置值，非开关 / Twelve hidden state or configuration values, not switches.** 不要手改收据、序号或登记表 / Do not hand-edit receipts, revisions or registries.

| Key | 默认 / Default | 用途 / Purpose | 作用域 / Scope | 入口或维护方 / Entry or maintainer |
|---|---|---|---|---|
| `contentLanguage` | `""` | 跟随 Foundry 或指定内容语言 / Follow Foundry or select content locale | 客户端 / Client | 合集 → 语言 / Compendiums → Language |
| `actionBars` | `{"version":1,"locked":false,"bars":[{"id":1,"enabled":true,"locked":false,"x":76,"y":80,"rows":1,"columns":6,"scale":1}]}` | 初始一条未锁定空栏，保存布局与钉选 / One unlocked empty bar; stores layouts and pins | 客户端 / Client | 动作条管理 / Action bar manager |
| `uxSetupState` | `""` | 初次提示状态，完成或不再提示为 `complete` 或 `dismissed` / First-run prompt state; completed or dismissed | 世界，正式 GM / World, full GM | 快速配置向导 / Quick setup wizard |
| `house` | `{"entries":[]}` | 世界规则条目 / World rule entries | 世界，指定 GM / World, writer | 物品目录 → 世界房规 / Items → World rules |
| `governance` | `{"disabledBooks":[],"disabledPacks":[],"bans":[]}` | 书目、包和条目限制 / Book, pack and entry restrictions | 世界，指定 GM / World, writer | 合集 → 内容治理 / Compendiums → Governance |
| `partyRoster` | `{"version":0,"members":[],"stewards":[],"vault":""}` | 出席、授权、金库和修订号 / Attendance, stewards, vault and revision | 世界，指定正式 GM / World, designated full GM | 团队经济管理面板 → 出席与授权 / Party Economy Manager → Roster & access |
| `summons` | `[]` | 手动临时召唤登记，并非工作台批次开关 / Manual summon registry, not a workbench batch switch | 世界，系统维护 / World, system maintained | 手动投放与到期清理 / Manual placement and expiry |
| `marketReversalEpochs` | `[]` | 核验交接后的市场冲正通知，记录结算者任期摘要 / Writer epoch digests for checking post-handoff market reversals | 世界，系统维护 / World, system maintained | 市场收据服务 / Market receipt service |
| `locales` | `{}` | 按语言保存的内容覆盖 / Locale-specific content overrides | 世界，指定 GM / World, writer | 合集 → 翻译 / Compendiums → Translate |
| `translations` | `{}` | 旧中文译文回退数据 / Legacy Chinese fallback translations | 世界，兼容读取 / World, compatibility reads | 译文预览、导出与显示 / Translation preview, export and display |
| `migrationPacks` | `{}` | 迁移合集签名记录 / Migrated pack signature ledger | 世界，系统维护 / World, system maintained | 世界导入与核对 / World import and verification |
| `mediaDirectories` | `defaultDirectories()` | 八类媒体目录，展开值见下 / Eight media locations, expanded below | 世界，GM / World, GM | 设置 → 管理目录 / Settings → Manage directories |

`mediaDirectories` 的每个值为 `{source:"data",path:"pf1-media/<suffix>"}`。键与后缀 / Each value uses this object shape; keys → suffixes: `maps` → `maps`, `mapsPublic` → `maps/public`, `mapsPrivate` → `maps/private`, `actors` → `actors`, `tokens` → `tokens`, `items` → `items`, `journals` → `journals`, `audio` → `audio`. `mediaDirectoriesMenu` 是受限菜单，不是第 52 个设置 / is a restricted menu, not another setting.

核对来源 / Registration sources: `src/preferences.ts`, `src/integrations.ts`, `src/ux/settings.ts`, `src/main.ts`, `src/library.ts`, `src/lifecycle.ts`, `src/flow.ts`, `src/hud/dock.ts`, `src/hud/bars.ts`, `src/hud/bars-state.ts`, `src/lab/foundry.ts`, `src/lab/cards.ts`, `src/character/experience.ts`, `src/character/editor.ts`, `src/character/lifecycle.ts`, `src/chronicle/service.ts`, `src/governance/index.ts`, `src/governance/policy.ts`, `src/prereq/panel.ts`, `src/qol/reactions.ts`, `src/quarter/index.ts`, `src/quarter/state.ts`, `src/exchange/native.ts`, `src/exchange/directories.ts`.

[返回目录 / Contents](#top)

<a id="api"></a>
## 公开接口 / Public API · `game.system.api.v1`

`src/integrations.ts` 的冻结对象：3 个属性、22 个方法。下表以 `const v1 = game.system.api.v1` 为前提。等系统初始化后再取对象，文档查询等到 `ready`；调用失败要处理异常或拒绝。注册在当前运行环境生效，保留返回的注销函数。  
Frozen object in `src/integrations.ts`: three properties and 22 methods. Obtain `v1` after initialization and wait for `ready` for document queries. Handle exceptions and promise rejections. Registrations are runtime-local; retain returned disposers.

| 成员 / Member | 用途 / Purpose | 归属与条件 / Scope & guards | 调用 / Usage |
|---|---|---|---|
| `version` | 接口主版本，值 `1`，非发行版本 / API major version, not release number | 公共只读 / Public, read only | 比较 / Check `v1.version === 1` |
| `preferences` | 偏好描述 `key/scope/initial`，不是当前值或全部注册项 / Preference descriptors, not live values or the entire registry | 公共只读 / Public, read only | 遍历 / Iterate `v1.preferences` |
| `themeTokens` | 支持的 11 个主题颜色键 / Eleven supported theme color names | 公共只读 / Public, read only | 枚举 / Enumerate `v1.themeTokens` |
| `getActorSummary` | 冻结的生物摘要，部分防御仅所有者或 GM 可见 / Frozen creature summary; some defenses limited to owner or GM | 可检索的世界生物，非箱或危害 / Searchable world creature, not loot or hazard | 传角色 ID / Pass actor ID: `v1.getActorSummary(actorId)` |
| `getSpellbookSummary` | 按环列容量、剩余、特殊位、已知与准备数量 / Capacity, remaining and restricted slots, known and prepared counts | 可检索世界角色，须有合法书数据 / Searchable world actor with valid books | 传角色 ID / Pass actor ID: `v1.getSpellbookSummary(actorId)` |
| `getTokenSummary` | 取指定棋子的生物摘要，含独立棋子上下文 / Creature summary with token-specific context | 活动场景可见棋子，原卡和当前卡均须可读 / Visible active-scene token, readable base and live actor | 传场景和棋子 ID / Pass IDs: `v1.getTokenSummary(sceneId, tokenId)` |
| `searchCatalog` | 按名称、来源、职业书、等级、子类、体型、CR 等筛选 / Search by name, source, book, level, subtype, size, CR and more | 当前用户可见范围；接口默认上限 50 / Current user visibility; API default limit 50 | 异步检索 / Search: `await v1.searchCatalog(query, filters, options)` |
| `portrait` | 取 `img` 和 `prototypeToken.texture.src` / Return portrait and prototype token texture paths | `portraitBridge` 开启，可检索且自有 / Bridge enabled, searchable and owned | 传世界角色 ID / Pass world actor ID: `v1.portrait(actorId)` |
| `listActions` | 列出动作、可用性和回合戳，不含冲锋和直觉 / List actions, availability and turn stamp; excludes charge and immediate | `externalHUD`，可见当前棋子所有者；GM 须为指定者 / HUD bridge, visible current owner; GM must be writer | 传棋子 ID / Pass token ID: `v1.listActions(tokenId)` |
| `previewAction` | 读取一个已列动作，不扣动作 / Inspect one listed action without spending it | 外接栏开启，当前回合所有者 / HUD bridge, current turn owner | 传动作类型 / Pass kind: `v1.previewAction(tokenId, kind)` |
| `requestAction` | 重验最新回合戳与可用性后进入原生申报 / Revalidate stamp and availability, enter native declaration flow | 外接栏开启，当前所有者，需在线指定 GM / HUD bridge, current owner, connected writer required | 用列表中的戳 / Use listed stamp: `await v1.requestAction(tokenId, kind, stamp)` |
| `queryModifiers` | 返回受限的修正项投影，不是文档全集 / Return projected modifiers, not documents | 外接栏开启，当前可见棋子所有者 / HUD bridge, owner of visible current token | 查当前棋子 / Query token: `v1.queryModifiers(tokenId)` |
| `requestItemUse` | 请求原生法术、装置或能力确认，不是远程直接写入 / Open native spell, device or technique review, not remote direct write | **仅指定 GM**，当前回合自有物品，目标须可见 / **Writer only**, current owned item, visible targets | 关联角色 ID 或棋子 UUID，目标为棋子 ID 数组 / Linked actor ID or token UUID, target token IDs: `await v1.requestItemUse(actorId, itemId, targets)` |
| `quoteTransfer` | 实体店只读报价与库存核对 / Read-only stocked shop quote and stock check | 原生经济开启、买方所有者、可读商店与物品 / Economy on, buyer owner, readable shop and item | 传订单 / Pass intent: `v1.quoteTransfer({shop,buyer,item,quantity})` |
| `quoteVirtualShop` | 虚拟市场核价并返回只读状态 / Quote virtual listing and return read-only status | 买方 PC 所有者、可访问商店，不成交 / Buyer PC owner, accessible shop, no sale | 选择 `buy`、`sell` 或 `probe` / Choose action: `await v1.quoteVirtualShop({shop,buyer,key,action,quantity})` |
| `subscribe` | 订阅过滤后的展示事件，不接收盲投载荷 / Subscribe to filtered presentation events, excluding blind payloads | 本机，受生命周期和对应频道设置控制 / Local, lifecycle and channel settings apply | 选择 `fx` 或 `camera` / Choose channel: `const off = v1.subscribe(channel, callback)` |
| `registerBonusType` | 注册加值叠加策略，默认 `highest`，亦可 `sum` / Define bonus stacking, highest by default or sum | 指定 GM；带命名空间的 ID / Writer; namespaced ID | 传类型与策略 / Pass type and policy: `v1.registerBonusType(id, stacking)` |
| `registerRuleProvider` | 注册声明式修正，可限定角色，不接受规则回调 / Register declarative modifiers, optionally actor-specific, not rule callbacks | 指定 GM；扩展类型须已注册 / Writer; custom types must already exist | 传规则数据 / Pass data: `v1.registerRuleProvider(id, {actorId, modifiers})` |
| `registerContentPack` | 注册来源、条目、优先级与替代关系 / Register sources, entries, priority and replacements | 已启用模块的声明对象；其他清单限指定 GM / Active module’s declared object; other manifests writer only | 传纯数据清单 / Pass data manifest: `v1.registerContentPack(manifest)` |
| `registerTheme` | 增加令牌配色主题 / Add a token-based color theme | 已启用模块，本机注册 / Active module, local registry | 提交配色 / Supply colors: `v1.registerTheme({moduleId,id,name,tokens})` |
| `registerLayoutBlueprint` | 新增角色卡排布 / Register actor layout | 已启用模块，纯数据 / Active module, data only | 注册蓝图 / Register: `v1.registerLayoutBlueprint({moduleId,id,name,mode,header,tabs})` |
| `registerCursorPack` | 注册 32 或 64 像素 PNG 光标和优先级 / Register 32 or 64 px PNG cursor and priority | 已启用模块，本地 PNG 或 PNG 数据 / Active module, local PNG or PNG data | 提交光标 / Supply cursor: `v1.registerCursorPack({moduleId,id,name,src,size,priority})` |
| `registerImportAdapter` | 为导入向导增加格式转换器，输出仍须校验 / Add an import converter; output still requires validation | 已启用模块注册，指定正式 GM 使用 / Active module registers, designated full GM uses | 传后缀和转换器 / Supply suffixes and converter: `v1.registerImportAdapter({moduleId,id,name,extensions,convert})` |
| `registerArtMap` | 注册同步头像或棋子图推荐 / Register synchronous portrait or token art recommendations | 已启用模块，仅模块自有合法路径 / Active module, valid paths in its own package | 传同步查询 / Supply sync lookup: `v1.registerArtMap({moduleId,id,priority,lookup})` |
| `lookupArt` | 按优先级取首个有效建议，无结果为 `null` / First valid recommendation by priority, or null | 本机只读，不更改图像 / Local read only, no image change | 至少传标识或名称 / Provide ID or name: `v1.lookupArt({contentId,name})` |
| `registerPanel` | 注册同步纯文本 `label/value` 行，不注入 DOM / Register a synchronous plain-text label/value row, not DOM | 已启用模块；观察者可读生物卡 / Active module; observer-readable creature sheet | 传渲染函数 / Supply renderer: `v1.registerPanel({moduleId,id,priority,render})` |

另有只读生命周期钩子，非额外 `v1` 成员 / Read-only lifecycle hooks, not extra `v1` members: `Hooks.on("pf1-reborn.actionResolved", callback)`. 阶段 / Stages: `actionDeclared`, `actionRolled`, `actionResolved`, `actionUndone`, `effectChanged`, `turnChanged`, `movementPaused`. 权限投影后才分发；不能据此确认所有写入或代替结算收据 / Events are visibility-projected, not proof of every write or substitutes for settlement receipts.

<a id="services"></a>
## 核心内部服务索引 / Internal service map — 非 API / Not API

以下均为源码定位符，**非公开 API**，即使在 TypeScript 中 `export` 也不保证兼容性。路径从仓库根起；“调用处”指排查时跟踪的流程，不建议从宏直接调用。  
All symbols below are **internal, not API**, even if exported by TypeScript. Paths are repository-relative. Follow the listed caller when troubleshooting; do not import these helpers into macros.

| 内部函数 · 非 API / Internal symbol · not API | 用途 / Purpose | 模块或权限 / Module or guard | 路径与调用处 / Path & caller |
|---|---|---|---|
| `prepareDerivedData` | 汇合构筑、伤情、负重、形态与方案 / Combine build, injuries, load, form and profile | 生物模型 / Creature model | `src/models.ts` · 准备数据 / Data preparation |
| `character` · `activeRules` · `guard` · `write` | 取推导和规则，核对版本后写卡 / Resolve stats and rules, check revision before edits | 角色，受保护写入 / Actor, guarded writes | `src/character/actor.ts` · 表单提交 / Sheet submit |
| `derive` · `load` · `planLevel` · `advance` | 算属性与负重、预演和应用等级 / Derive stats and load, plan and apply levels | 构筑规则 / Build rules | `src/character/rules.ts` · 成长预览 / Growth preview |
| `wizard` · `revert` · `overrideStats` | 建卡、升级、回退、覆写 / Create, level, revert and override | 指定 GM / Writer | `src/character/wizard.ts` · 建卡或升级 / Creation or advancement |
| `planBooks` · `spellPicker` | 拟定成长时新增法术 / Plan spells gained with a level | 成长草稿 / Growth draft | `src/character/growth-spells.ts` · 向导选法术 / Wizard spell selection |
| `sheetBreakdowns` · `renderBreakdown` · `defenseBadges` | 拆解数值并隐藏未公开来源 / Explain totals and mask undisclosed sources | 卡片只读 / Sheet readout | `src/character/breakdown.ts` · 卡上提示 / Sheet tooltips |
| `manualSkillTotal` · `canRollManualSkill` | 复算已知总值并查受训门槛 / Adjust known totals and check training | 手填卡 / Manual sheet | `src/character/manual.ts` · 技能检定 / Skill checks |
| `deriveBooks` · `dailyReset` | 推导法术书与每日恢复 / Derive books and daily recovery | 角色日常 / Character daily cycle | `src/character/daily.ts` · 准备或休息 / Preparation or rest |
| `stature` · `prepareProfile` | 合并体型和武器变化 / Combine size and weapon changes | 生物推导 / Creature derivation | `src/character/stature.ts` · 方案重算 / Profile refresh |
| `validRule` · `actorRules` | 校验并汇集房规 / Validate and collect house rules | 角色规则 / Actor rules | `src/character/house.ts` · 规则编辑与推导 / Rule editor and derivation |
| `dropTemplate` · `addDropTemplate` | 筛选模板并路由加卡申请 / Check templates and route additions | 卡片，按所有权 / Sheet, owner checks | `src/character/drop.ts` · 拖放与检索 / Drop and search |
| `searchable` · `disclosed` · `publicTemplate` | 校验可读性、隐私与公开模板资格 / Check visibility, privacy and public eligibility | 资料库，当前用户 / Library, current user | `src/library.ts` · 检索与摘要 / Search and summaries |
| `openQuickSearch` · `orderLibrary` | 打开检索并排序 / Open and order search results | 客户端 / Client | `src/content/quick.ts` · 快捷键或目录 / Shortcut or directory |
| `acquireQuick` · `shareQuick` · `mapQuick` | 复核获取、分享或地图操作 / Recheck acquisition, sharing and canvas operations | 检索，受众权限 / Search, audience checks | `src/content/quick-actions.ts` · 结果详情 / Result details |
| `previewLocales` · `translate` · `exportLocales` | 比较、应用和导出译文 / Compare, apply and export locales | 世界翻译 / World translations | `src/content/translator.ts` · 合集工具 / Compendium tools |
| `decision` · `savePolicy` | 评估书目限制并核对保存 / Evaluate restrictions and guard saves | 世界治理 / World governance | `src/governance/policy.ts` · 治理面板 / Governance panel |
| `admit` · `guardAddition` | 前置准入与特批保护 / Gate additions and exceptions | 前置策略 / Prerequisite policy | `src/prereq/admission.ts` · 新增条目 / Adding entries |
| `audit` · `markFinding` | 生成发现、标记审阅或豁免 / Find issues and record review or exception | 审卡，指定 GM 标记 / Audit, writer marks | `src/prereq/audit.ts` · 单卡或全队 / Sheet or party |
| `writer` · `checkGM` · `requireDirector` · `writerEpoch` · `currentRequest` | 校验结算者、正式角色与申请任期 / Check writer, full role and request epoch | 多人权限 / Multiplayer authority | `src/lab/authority.ts` · 审批前 / Before approval |
| `singleWriter` · `plan` · `undoValue` | 忙时拒绝并发提交、比较生命快照、求可撤值 / Reject concurrent submissions while busy, compare HP snapshots and compute undo values | 本地互斥，非分布式事务 / Local exclusion, not a distributed transaction | `src/lab/settlement.ts` · 应用和撤回 / Apply and undo |
| `turnWrite` · `activeTurn` · `requireTurn` · `canSpend` | 互斥写入并复核当前回合与动作 / Guard writes and recheck turn and action | 战斗回合 / Combat turn | `src/lab/turn.ts` · 动作提交 / Action submit |
| `budget` · `spend` | 算可用动作和消费结果 / Determine action budget and spend | 纯回合规则 / Turn rules | `src/rules/turn.ts` · 回合校验 / Turn validation |
| `sendIntent` · `authorizeIntent` · `settleIntent` | 发送、鉴权和处理申请 / Send, authorize and settle requests | 玩家提交，指定正式 GM 鉴权与结算 / Player submits; designated full GM authorizes and settles | `src/lab/intents.ts` · 聊天审批 / Chat approval |
| `declare` · `initCombat` | 路由本地操作或玩家申报，挂接追踪 / Route local or player declarations and attach tracking | 战斗追踪 / Combat tracking | `src/lab/combat.ts` · 追踪器 / Tracker |
| `evidence` · `requireLine` · `withinReach` | 判断空间证据、效果线和触及 / Check spatial evidence, line of effect and reach | 活动场景 / Active scene | `src/lab/space.ts` · 目标校验 / Target validation |
| `validateTravel` · `travel` | 校验路径和执行移动 / Validate route and execute movement | 回合移动 / Turn movement | `src/lab/movement.ts` · 路径确认 / Route confirmation |
| `transferToken` · `recoverPassage` | 处理跨区棋子及中断收据 / Handle crossings and interrupted receipts | 指定 GM，场景 / Writer, scene | `src/lab/passage.ts` · 区域进入与恢复 / Region entry and recovery |
| `resolveAttack` | 计算攻击、重击与损失 / Resolve attacks, criticals and loss | 攻击规则 / Attack rules | `src/rules/attack.ts` · 命中计算 / Hit resolution |
| `routine` · `volley` | 组合全攻与逐击结果 / Build full attack routines and strike results | 战斗攻击 / Combat attacks | `src/lab/volley.ts` · 全力攻击 / Full attack |
| `useScheme` · `useTechnique` · `toggleCondition` | 使用攻击方案、动作或切换状态 / Use profiles, techniques or toggle conditions | 战斗动作 / Combat actions | `src/lab/actions.ts` · 卡与战斗栏 / Sheet and dock |
| `submit` · `authorizedCard` · `closeCardDraft` | 处理聊天卡、权限和草稿结案 / Handle cards, authority and draft closure | 结算卡片 / Resolution cards | `src/lab/cards.ts` · 结果复核 / Result review |
| `commit` · `reverse` · `closeManually` | 提交、补偿或人工结案 / Commit, compensate or close manually | 战斗账本 / Battle ledger | `src/lab/battle-ledger.ts` · 应用与恢复 / Apply and recover |
| `projectedLog` · `secure` · `readyForPrivate` | 限制事件投影与私密状态访问 / Limit event projections and private state access | 战斗隐私 / Combat privacy | `src/lab/private-events.ts` · 读取事件前 / Before reading events |
| `archiveExport` · `cleanArchive` · `handoffCombat` | 导出、清理和交接战报 / Export, clean up and hand off | 指定正式 GM / Designated full GM | `src/lab/archives.ts` · 日志工具 / Journal tools |
| `guards` · `protection` · `energyPacket` | 解析有效防御与能量减免 / Resolve applicable defenses and energy mitigation | 防御规则 / Defense rules | `src/defense/guards.ts` · 受击计算 / Damage calculation |
| `attackDefense` · `trackHit` · `intercept` | 判定防御、命中与拦截 / Check defenses, hits and interception | 战斗防御 / Combat defenses | `src/defense/resolution.ts` · 攻击结算 / Attack resolution |
| `castMenu` · `castRequested` · `innateCast` · `useDevice` | 分派法术、类法术和装置 / Route spells, innate abilities and devices | 施法流程 / Casting workflow | `src/spells/cast.ts` · 施法或申请 / Cast or request |
| `available` · `spendSlot` | 校验可用位及扣回 / Check availability, debit or restore slots | 法术书 / Spellbook | `src/spells/books.ts` · 施法成本 / Casting costs |
| `planSpell` · `metaChoices` | 计算超魔变式与动作 / Calculate metamagic variants and actions | 超魔规则 / Metamagic rules | `src/spells/metamagic.ts` · 变式列表 / Variant list |
| `resolveSpell` · `stacked` | 解析法术效果及叠加 / Resolve spell outcomes and stacking | 法术规则 / Spell rules | `src/spells/engine.ts` · 效果预览 / Effect preview |
| `liveGrants` · `bonuses` · `initRegions` | 汇总生效授予和加值，挂接区域 / Collect active grants and bonuses and bind Regions | 战斗与场景 / Combat and scene | `src/spells/effects.ts` · 效果管理 / Effect management |
| `checkUse` · `debitItem` | 检查装置并处理消耗 / Check and debit devices | 消耗品 / Consumables | `src/spells/consumable.ts` · 使用装置 / Device use |
| `planRoutine` · `settleRoutine` · `undoRoutine` | 预演、结算或撤销早操 / Plan, settle or undo routines | 队列审批 / Queue approval | `src/qol/routine.ts` · 早操面板 / Routines panel |
| `maskItem` · `attempt` · `adjudicate` · `reveal` | 封存、申请、裁定与揭示 / Seal, request, adjudicate and reveal | 鉴定，受限账本 / Appraisal, restricted ledger | `src/qol/identify.ts` · 装备和聊天卡 / Gear and chat |
| `state` · `applyTreatment` · `resolveNonlethalDamage` | 计算生命状态、处理与非致命溢出 / Calculate life state, treatment and nonlethal overflow | 生存规则 / Survival rules | `src/depth/rules.ts` · 伤情预览 / Health preview |
| `treat` · `undoDepth` · `savingThrow` | 应用或撤销处置，处理豁免 / Apply or undo care and handle saves | 生存服务 / Survival service | `src/depth/service.ts` · 生存面板 / Survival panel |
| `callParty` · `campPlan` · `camp` · `undoCamp` | 团队检定与扎营计划、执行、撤销 / Group checks and camp planning, execution and undo | 指定正式 GM / Designated full GM | `src/depth/party.ts` · 全队面板 / Party overview |
| `inviteParty` · `rollPartyInvite` · `settlePartyReceipt` | 邀请玩家并复核掷骰回执 / Invite players and check roll receipts | GM 和受邀者 / GM and invitees | `src/depth/party-invites.ts` · 聊天邀请 / Chat invitation |
| `plan` · `advance` · `tick` | 分项规划与推进时间 / Plan and advance time by component | 世界时钟 / World clock | `src/time/panel.ts` · 时间面板 / Time panel |
| `setMaster` · `deriveLink` · `syncFollower` | 绑定并同步随从 / Link and synchronize followers | 指定正式 GM 写入 / Designated full GM commits | `src/core/followers.ts` · 绑定审核 / Link review |
| `changeForm` · `reconcileForms` · `recoverForm` | 变形、对账和恢复 / Change, reconcile and recover forms | 指定正式 GM 写入 / Designated full GM commits | `src/core/forms.ts` · 变形流程 / Transformation flow |
| `evaluate` · `sources` · `createMenu` | 验证形态来源并生成选择 / Validate form sources and build choices | 召唤与变形 / Summons and forms | `src/forms/catalog.ts` · 工作台 / Workbench |
| `inspectSummon` · `legal` · `execute` | 复核召唤与落点后执行 / Review summon and placement before execution | 指定正式 GM 执行 / Designated full GM executes | `src/forms/execute.ts` · 工作台申请 / Workbench request |
| `settleBatches` · `clearBatch` · `reverseBatch` | 处理到期、清理与逆向操作 / Handle expiry, cleanup and reversal | 指定正式 GM / Designated full GM | `src/forms/batches.ts` · 批次管理 / Batch management |
| `saveHazard` · `bindRegion` · `triggerHazard` · `undoHazard` | 保存、绑定、触发和战外撤销 / Save, bind, trigger and undo out of combat | 危害，指定正式 GM / Hazard, designated full GM | `src/core/hazard.ts` · 危害卡 / Hazard sheet |
| `parseBlock` · `convert` | 解析并转换已复核数据块 / Parse and convert reviewed statblocks | GM 导入 / GM import | `src/sbc/parser.ts`、`src/sbc/conversion.ts` · SBC 向导 / SBC wizard |
| `generate` · `clearEncounter` | 落实预览批次或清场 / Materialize a preview batch or clear it | 备团 / GM prep | `src/prep/generate.ts` · 遭遇工具 / Encounter tools |
| `makePair` · `calibrate` · `restoreGrid` | 配对通道、标定与还原网格 / Pair passages, align and restore grids | 场景备团 / Scene prep | `src/prep/pair.ts`、`src/prep/grid.ts` · 备团工具 / Prep tools |
| `estimate` · `schedule` · `progress` | 估价、排程和推进制作 / Estimate, schedule and advance crafts | 制作规则 / Crafting rules | `src/economy/crafting.ts` · 制作与队列 / Craft and queue |
| `transfer` · `pay` · `split` · `approve` | 准备转移、付款、分配和审批 / Prepare transfers, payments, divisions and approvals | 实体交易 / Stocked trade | `src/economy/trade.ts` · 交易或分赃 / Trade or loot |
| `shelf` · `request` · `approveMarket` | 构建货架、提单、复核市场订单 / Build shelf, submit and review market orders | 虚拟市场 / Virtual market | `src/economy/shop/orders.ts` · 购买或出售 / Purchase or resale |
| `ensureSettled` · `commit` · `undo` · `retryReversals` | 检查未决步骤、记账、撤销及补发冲正 / Check pending steps, commit, undo and retry reversal notices | 经济账本 / Economy ledger | `src/economy/ledger.ts` · 流水与恢复 / Ledger and recovery |
| `configure` · `propose` · `approve` | 配置出席、提交和审批团队操作 / Configure roster, submit and review team operations | 管家、队员按授权提案；指定正式 GM 配置、审批与执行 / Stewards and members propose as permitted; designated full GM configures, approves and executes | `src/quarter/orders.ts` · 团队经济管理面板 / Party Economy Manager |
| `carriedInventory` · `followerLoad` · `previewLoad` | 汇总库存和分摊，预演随从负重 / Aggregate carried and assigned load; preview follower burden | 负重规则 / Load rules | `src/quarter/load.ts` · 负重分配 / Load allocation |
| `capture` · `chronicleReview` · `finishChronicleBatch` | 采集、核对与确认补记 / Capture, review and reconcile entries | 编年史，独立队列 / Chronicle, separate queue | `src/chronicle/service.ts` · 事件与复核 / Events and review |
| `collect` · `diff` · `apply` · `rollback` | 收集允许的配置、比较、应用及本地回退 / Collect allowed settings, compare, apply and roll back locally | 配置预设 / Presets | `src/presets/settings.ts` · 配置同步 / Preset sync |
| `snapshot` · `convertSource` · `convertVolumes` | 在线快照与离线单包、分卷转换 / Online snapshots and offline single or multi-volume conversion | 导出端与 CLI / Exporter and CLI | `src/exchange/exporter.ts`、`src/exchange/offline/convert.ts` · 生成迁移包 / Build transfer |
| `prepare` · `inspectPlan` · `migrate` · `redact` | 预检、审查计划、逐项写入及生成脱敏报告 / Preflight, review plan, write per item and redact report | 指定 GM，导入 / Writer, import | `src/exchange/importer.ts` · 映射与签收 / Mapping and report |
| `actorExtras` · `readNonlethal` · `actorOverrides` | 提取旧卡字段与覆写 / Extract legacy stats and overrides | PF1 映射 / PF1 mapping | `src/exchange/pf1-actor.ts` · 转换角色 / Actor conversion |
| `collectMedia` · `restoreMedia` · `safePath` | 收集、检查和恢复支持的媒体 / Collect, validate and restore supported media | 文件与目录权限 / File and directory permissions | `src/exchange/media.ts` · 资源迁移 / Media transfer |
| `project` · `emit` · `localDice` | 过滤事件、发送钩子和演出本地骰子 / Project events, emit hooks and present local dice | 客户端展示 / Client presentation | `src/lifecycle.ts` · 生命周期 / Lifecycle |
| `focus` · `dispatch` · `recheck` | 选择当前来源并在执行前复核 / Resolve and recheck acting source | 本机战斗栏 / Local dock | `src/hud/turn.ts` · 快捷操作 / Dock actions |
| `resolveBarReference` · `portableBars` | 解析钉选并导出不含槽位引用的布局 / Resolve pins and export layout without slot references | 本机动作条 / Local bars | `src/hud/bars-actions.ts`、`src/hud/bars-state.ts` · 点击与同步 / Activation and sync |
| `initKeys` · `resetKeys` · `shortcutBlocked` | 注册、重置与保护输入焦点 / Bind keys, reset and respect text input | 本机快捷键 / Local shortcuts | `src/ux/keys.ts`、`src/ux/policy.ts` · 初始化与重置 / Init and reset |

[返回目录 / Contents](#top) · [公开接口 / Public API](#api) · [客户端 / Client](#client) · [世界 / World](#world) · [隐藏项 / Hidden settings](#hidden)
