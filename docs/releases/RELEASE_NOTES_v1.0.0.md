# PF1 Reborn `v1.0.0` Release Notes / 发布说明

[English](#english) | [简体中文](#简体中文)

---

<a id="english"></a>

## English

**Target Platform**: Foundry VTT v14 (verified on `14.360`, compatible with `14`)  
**Companion Migration Exporter**: `pf1-reborn-export` `v1.0.0` (for isolated Foundry VTT `13.351` + PF1 `11.11` copies; backward-compatible with `0.7.0` archives)

### Manifest URLs (One-Click Foundry Install)
- **Core System (Foundry VTT v14)**:
  ```text
  https://github.com/w923239725/PF1-Reborn-v14/releases/latest/download/system.json
  ```
- **Legacy Read-Only Migration Exporter (Optional, Foundry VTT `13.351` + PF1 `11.11`)**:
  ```text
  https://github.com/w923239725/PF1-Reborn-v14/releases/latest/download/module.json
  ```

### Highlights

`v1.0.0` is the first official milestone release of **PF1 Reborn**, a ground-up native **Pathfinder 1e** rewrite for **Foundry VTT v14**. It delivers a complete Core Rulebook (CRB) structured catalog, an original dark-gold fantasy UI with a docked bottom combat HUD, dual-mode combat resolution with full reverse undo, live and offline legacy world/adventure migration, a native multi-language Babele integrator, and open `api.v1` + optional MCP bridge support — with **zero mandatory third-party module dependencies**.

#### 1. Complete Core Rulebook (CRB) Catalog — 1,304 AoN-Verified Entries (1,308 Compendium Documents)
Every rule value and class spell level is verified against [Archives of Nethys (AoN)](https://aonprd.com/), using OGL-safe generic naming with zero Paizo/WotC Product Identity prose:

| Category | Count | Details |
|---|---:|---|
| **Races (`race`)** | 7 | All 7 CRB core races |
| **Classes (`class`)** | 12 | All 11 CRB core classes (220 bilingual Lv 1–20 progression rows + 127 class/branch resource pool definitions) + 1 Magus pool sample |
| **Skills (`skill`)** | 92 | All 35 native skills + 57 Craft / Perform / Profession dynamic sub-skill branches |
| **Traits (`trait`)** | 41 | 40 Basic Traits (10 each in Combat / Faith / Magic / Social) + 1 regional sample |
| **Feats (`feat`)** | 176 | All 176 AoN CRB feats (L1 Auto 7 / L2 Assist 13 / L3 Record 149 / L4 Manual 7) |
| **Equipment & Magic Items (`gear`)** | 320 | 82 weapons & ammo, 21 armor/shields/extras, 124 supplies/tools/alchemy, 93 iconic magic items (48 with automatic worn bonuses & slot caps) |
| **Spells (`spell`)** | 656 | All **623** AoN CRB Lv 0–9 spells (**1,455** bindings across the 7 core casting classes; L1 44 / L2 337 / L3 109 / L4 133) + 33 supplemental spells |
| **Size Helper Buffs** | +4 | In `Reborn · Size`, paired with the 9-step size-scaling engine |

#### 2. Original Dark-Gold Fantasy Theme & Bottom Combat HUD
- **Dual Themes**: Instant per-client toggle between **Gilded Fantasy (`fantasy`, default)** and **Classic (`classic`)**, strictly scoped to system roots (zero Foundry host CSS pollution) and synced across worlds.
- **Docked Bottom Combat HUD**: Character nameplate (portrait, HP/temp HP bar, AC/Initiative badges, live status & spell duration timers), 5 geometric action-economy indicators (Standard / Move / Swift·Immediate / 5-ft Step / AoO), 4-tab action bar (Attacks & Full Attack, Spells, Consumables & Abilities, Tactical Toggles & Class Pools) with hover previews, plus turn controls and undo.
- **Clean Fallback & Fault Isolation**: Collapse or disable the HUD anytime; native PC sheets, compact single-page NPC sheets, and the Combat Tracker work independently, and malformed per-item flags degrade safely without breaking the HUD.

#### 3. Combat Engine, Multi-Level Maps, Migration, Multi-Language & Open API
- **Dual-Mode Resolution & Restricted Undo**: World-level toggle between **Chat Card Confirmation** (per-hit breakdown & post-roll overrides) and **Full Auto**. The designated GM reserves work in a restricted two-phase ledger, writes and reads back each change, then compensates on failure or resumes recovery. Resolve undo before ending combat.
- **Deep Rules & GM Prep**: Multi-weapon loadouts, mixed damage & dual-condition DR bypass, 4 metamagic families, grapple/invisibility/delay/ready, 9-step size & oversized weapon scaling, v14 `Scene Levels` + `Region` multi-floor isolation/auras/stairs/portals, bilingual SBC NPC statblock importer, one-page quick-craft workbench, magic crafting/upgrade pricing & queues, potion/scroll/wand combat use, concurrency-safe native shops & loot splitting, selective world-time advancement, and cross-world preset sync.
- **Online & Offline Migration (Foundry v9–v13)**:
  - **Live v13 Exporter (`pf1-reborn-export`)**: Read-only `.zip` export from Foundry `13.351` / PF1 `11.11` with public chat and passphrase-encrypted whisper archives.
  - **Offline Cross-Version Importer**: Direct browser drag-and-drop for **FVTT v9–v10 NeDB (`.db`)** `.zip` archives, plus `npm run convert:world` CLI conversion for **FVTT v11–v13 LevelDB** worlds and `Adventure` module packs (preserving scenes, walls/doors, lights, actors, unlinked token deltas, journal pages, and optional media while quarantining legacy scripts; idempotent re-import). See [`docs/p9-world-import-cli.md`](https://github.com/w923239725/PF1-Reborn-v14/blob/main/docs/p9-world-import-cli.md).
- **Native Babele Multi-Language Integrator**: Import community Babele `.json` / `.zip` packs into per-language display slots without any external localization mod, preserving translations across system updates.
- **Open `api.v1` & Optional MCP Bridge**: Versioned `game.system.api.v1` (controlled rule Providers, 7 permission-filtered read-only lifecycle Hooks, read-only actor/token summaries & catalog search) plus a standalone, reversible `foundry-mcp-bridge` `0.8.4` adapter ([`integrations/foundry-mcp-bridge/README.md`](https://github.com/w923239725/PF1-Reborn-v14/blob/main/integrations/foundry-mcp-bridge/README.md)).

### Quality & Benchmark Baseline
- **Automated Verification**: `npm run validate:content` (1,304 entries, AoN source fingerprints & zero-PI gate), `tsc --noEmit`, dual-package builds, and **49 test files / 2,115 passing tests**.
- **Measured Performance** (Foundry VTT `14.360`, full 1,304-entry catalog & Lv 20 loaded character sheet):
  - Full-catalog bilingual search: Native UI P50 ≈ `42.6 ms` / P95 ≈ `43.1 ms`; Public API P50 ≈ `1.1 ms` / P95 ≈ `2.6 ms`.
  - Lv 20 loaded sheet (214 items, 412 known spells, 12 active buffs) alongside Bottom HUD: Cold open median `72.3 ms`, Open P50/P95 `44.5 / 70.1 ms`, HUD refresh P50/P95 `7.3 / 9.3 ms`.
- **Live Dual-Client Testing**: Verified on isolated Foundry VTT `14.360` instances with concurrent GM + Player clients across `1440×900` and `1024×768` viewports, three end-to-end replay scenarios, and permission/XSS negative tests.

### Release Assets
- `pf1-reborn.zip` — Foundry VTT v14 core system package (includes `system.json`, compiled packs, `LICENSE`, `OGL-1.0a.txt`, `THIRD-PARTY.txt`, `README.md`, `ROADMAP.md`, and release notes)
- `pf1-reborn-export.zip` — Foundry VTT `13.351` + PF1 `11.11` read-only migration exporter module
- `system.json` / `module.json` — Foundry Manifest files
- `SHA256SUMS.txt` — SHA-256 verification checksums

### Known Limitations
1. **Designated Online GM Required for Automated Commits**: Manual rolls and permissioned edits still work offline/without a designated GM; player actions via HUD or external APIs never bypass GM approval.
2. **Cataloged ≠ Fully Automated**: Subjective spells (illusions, full polymorph, freeform shaping, *Wish*-class effects) and conditional feats remain L3 (Record) or L4 (GM Adjudication) by design.
3. **Area Selection & Hover Previews**: GMs confirm actual targets inside cones/lines/bursts; HUD hover previews reflect the actor's base values while GM resolution cards remain authoritative for target defenses, resistances, and per-hit totals.
4. **Desktop Viewports**: The bottom HUD is built and verified for desktop browsers (down to `1024×768`); mobile/touch layouts and custom drag-reordering of HUD slots are not yet included.
5. **Offline World / Adventure Import Scope**: Reads intact stopped NeDB/LevelDB databases only (no corrupted/encrypted DB repair, no legacy script execution, no user/password/chat transfer). Missing derived HP/combat values are explicitly flagged for GM review; live Foundry `13.351` + PF1 `11.11` campaigns should prefer `pf1-reborn-export`.
6. **Future Roadmap**: Modular per-book expansion packs, GM sourcebook toggles & Ban Lists (`v1.1.0`), deferred-commit GM random encounter generator, one-click paired stairs/portal Region presets (`v1.2+`), optional PF2e adventure importer, and Mythic pilot are tracked in [`ROADMAP.md`](https://github.com/w923239725/PF1-Reborn-v14/blob/main/ROADMAP.md).

### Feedback & Licensing
- **Feedback**: **[GitHub Issues](https://github.com/w923239725/PF1-Reborn-v14/issues)** · **[Tencent Docs Feedback Form (中文用户免 GitHub 账号 / QQ 可直接填写)](https://docs.qq.com/smartsheet/form/bcRABHWtnxwz%2Ft00i2h%2Fv97z9U?tab=t00i2h)**
- **Licensing**: Software source code is licensed under [`GPL-3.0-or-later`](https://github.com/w923239725/PF1-Reborn-v14/blob/main/LICENSE); mechanical Pathfinder 1e game data is distributed under [`OGL-1.0a.txt`](https://github.com/w923239725/PF1-Reborn-v14/blob/main/OGL-1.0a.txt) (with full Section 15 notices, Product Identity exclusions, and Paizo Community Use Policy notice); bundled third-party notices ship in `THIRD-PARTY.txt`.

---

<a id="简体中文"></a>

## 简体中文

**目标平台**：Foundry VTT v14（已验证 `14.360`，兼容 `14`）  
**配套迁移导出模块**：`pf1-reborn-export` `v1.0.0`（用于 Foundry VTT `13.351` + PF1 `11.11` 隔离副本，向后兼容 `0.7.0` 迁移包）

### Manifest 一键安装地址
- **核心系统（Foundry VTT v14）**：
  ```text
  https://github.com/w923239725/PF1-Reborn-v14/releases/latest/download/system.json
  ```
- **旧世界只读迁移导出助手（可选，Foundry VTT `13.351` + PF1 `11.11`）**：
  ```text
  https://github.com/w923239725/PF1-Reborn-v14/releases/latest/download/module.json
  ```

---

### 核心亮点

`v1.0.0` 是 **PF1 Reborn** 面向 Foundry VTT v14 的首个正式里程碑版本，汇集完整规则内核、《核心规则书（CRB）》全量结构化内容、原创暗金奇幻界面与底部快捷战斗 HUD、原生多语言 Babele 整合器、旧世界在线只读迁移以及离线跨版本 PF1 世界/冒险模组包导入工具，无需安装任何第三方模块即可运行完整桌面跑团流程。

#### 1. 完整《核心规则书（CRB）》合集（1,304 条校验条目 / 1,308 份合集文档）
全部规则数值与职业法表均逐条核对 [Archives of Nethys（AoN）](https://aonprd.com/)，对外名称遵循 OGL 通用命名规范，不含 Paizo/WotC Product Identity 专有设定原文：

| 内容类别 | 收录数量 | 说明 |
|---|---:|---|
| **种族（`race`）** | 7 | 全部 7 个 CRB 核心种族 |
| **职业（`class`）** | 12 | 全部 11 个 CRB 核心职业（220 条 1–20 级双语成长表 + 127 项职业/分支资源池定义）+ 1 份魔战士资源池样板 |
| **技能（`skill`）** | 92 | 35 项原生技能 + 57 项工艺 / 表演 / 专业动态子技能分支 |
| **背景特征（`trait`）** | 41 | 战斗 / 信念 / 魔法 / 社会四类基础背景各 10 条（40 条）+ 1 条区域样板 |
| **专长（`feat`）** | 176 | AoN CRB 全量 176 项专长（L1 自动 7 / L2 辅助 13 / L3 记录 149 / L4 手裁 7） |
| **装备与魔法物品（`gear`）** | 320 | 82 武器弹药、21 护甲盾牌配件、124 冒险/炼金/工具物资、93 标志性魔法物品（含 48 件自动穿戴加值与槽位上限校验） |
| **法术（`spell`）** | 656 | AoN CRB 全量 **623** 条 0–9 环法术（七核心施法职业共 **1,455** 条绑定；L1 44 / L2 337 / L3 109 / L4 133）+ 33 条高频扩展法术 |
| **体型辅助 Buff** | +4 | 位于 `Reborn · Size / 体型` 合集，与九档体型联动引擎配合使用 |

#### 2. 原创暗金奇幻双主题 UI 与底部快捷战斗 HUD
- **双主题切换**：客户端个人设置支持 **暗金奇幻（`fantasy`，默认）** 与 **经典简约（`classic`）** 即时切换，样式严格限定在本系统根节点内，不污染 Foundry 宿主界面，且支持跨世界配置同步与回滚。
- **底部停靠式战斗 HUD**：集成角色铭牌（头像、HP/临时生命条、AC/先攻盾徽与实时状态/法术倒计时微徽标）、五类彩色几何动作经济灯（标准/移动/迅捷·直觉/5 尺快步/借机）、四页快捷栏（攻击与全力、法术、消耗品与特技、战术开关与职业资源池）及悬停预览、右侧回合控制与撤销入口。
- **完整退路与容错**：一键折叠或关闭 HUD 后，原生角色卡、极简单页 NPC 卡与战斗追踪器完全独立可用；单条异常物品记录自动隔离降级，不击溃界面。

#### 3. 完整战斗、多层空间与 GM 运营闭环
- **双模结算**：世界设置一键切换 **「聊天卡点按钮确认」**（逐击展开、骰后改判）与 **「全自动一条龙」**；指定 GM 通过受限账本两阶段预占、逐笔写入并回读校验，失败时补偿或恢复撤销。战斗撤销须在结束战斗前处理。
- **深度规则覆盖**：动作经济、借机/冲锋/夹击/掩护、多武器方案、混合伤害与双条件 DR 绕过、四类超魔、擒抱/隐形/延迟与预备、九档体型与跨档武器联动、v14 原生多层建筑不串层、困难地形与 `Region` 光环/楼梯/跨场景传送门。
- **GM 备团与经济**：中英文 SBC 怪物数据块导入、极简一页 NPC 战斗卡、原创能力/物品快搓工作台、魔法造物定价/附魔升级差价与制作队列、魔药/卷轴/魔杖实战消耗与撤销、原生商店并发防超卖与平均分赃、GM 世界时间分项推进、跨世界配置一键同步。
- **原生多语言与在线旧世界迁移**：内置全内容 Babele `.json`/`.zip` 多语言分槽整合器（无需安装外部汉化插件）；配套 v13 只读 `.zip` 导出助手 + v14 可视化导入向导（含差异签收与私聊口令加密归档）。
- **离线跨版本 PF1 世界包与冒险模组包导入（Foundry v9–v13）**：
  - 支持 **FVTT v9–v10 NeDB（`.db`）** 文本世界/模块 `.zip` 直接拖入 v14「导入 PF1 迁移包」向导预检导入；
  - 支持 **FVTT v11–v13 LevelDB** 原始世界目录/压缩包及 `Adventure` 冒险模组包通过 `npm run convert:world` 一键离线转换为标准迁移包再导入 v14（保留场景背景、网格、墙体与门、灯光、角色、独立棋子差异、多页日志与可选媒体，隔离旧宏与模块脚本，重复导入零新增）。详见 [`docs/p9-world-import-cli.md`](https://github.com/w923239725/PF1-Reborn-v14/blob/main/docs/p9-world-import-cli.md)。
- **外部生态接口**：版本化公开接口 `game.system.api.v1`（规则 Provider、7 项只读生命周期 Hook、权限裁剪只读摘要与检索），另提供独立的 `foundry-mcp-bridge` `0.8.4` 可选适配安装器（[`integrations/foundry-mcp-bridge/README.md`](https://github.com/w923239725/PF1-Reborn-v14/blob/main/integrations/foundry-mcp-bridge/README.md)）。

---

### 质量与性能验证基线

- **构建与自动化测试**：`npm run validate:content`（1,304 条内容、AoN 来源指纹与零 PI 专名门禁）、`tsc --noEmit` 严格类型检查、`pf1-reborn` 与 `pf1-reborn-export` 双包构建、**49 组自动化测试 / 2,115 项全部通过**。
- **检索与高环性能实测**（Foundry VTT `14.360`，全量 1,304 条合集与 20 级满载角色卡）：
  - 全量 1,304 条目录中/英文原生面板检索 P50 ≈ `42.6 ms` / P95 ≈ `43.1 ms`；公开 API 检索 P50 ≈ `1.1 ms` / P95 ≈ `2.6 ms`。
  - 20 级满载卡（214 条嵌入项、412 个已知法术、12 个启用 Buff）同屏底部 HUD 实测：冷开中位数 `72.3 ms`、打开 P50/P95 `44.5 / 70.1 ms`、HUD 刷新 P50/P95 `7.3 / 9.3 ms`。
- **双端实机验收**：已在 Foundry VTT `14.360` 隔离环境完成中英文 GM + 玩家双端实测（涵盖 `1440×900` 与 `1024×768` 双视口、三套实战跑团回放剧本及全部权限/防 XSS 负例）。

---

### 发行产物清单

- `pf1-reborn.zip` — Foundry VTT v14 核心系统安装包（内含 `system.json`、编译合集、`LICENSE`、`OGL-1.0a.txt`、`THIRD-PARTY.txt`、`README.md`、`ROADMAP.md` 与本发布说明）
- `pf1-reborn-export.zip` — Foundry VTT `13.351` + PF1 `11.11` 只读迁移导出助手模块包（内含 `module.json`、`LICENSE`、`OGL-1.0a.txt`、`THIRD-PARTY.txt`）
- `system.json` / `module.json` — Foundry Manifest 清单文件
- `SHA256SUMS.txt` — 发行包 SHA-256 校验清单

---

### 已知边界与注意事项

1. **自动落账需一名指定在线 GM**：无指定 GM 在线时，玩家仍可在原生权限内进行手动投掷与记录；玩家通过 HUD 或外部接口发起的高风险动作仍需 GM 审批。
2. **收录不等于全自动**：复杂主观法术（如幻象、变形、自由塑形、愿望类效果）与条件专长按 L3/L4 保留记录与 GM 手裁，不以隐藏脚本替代桌游裁决。
3. **跨档与多目标微调**：区域法术与锥形/直线目标入选名单由 GM 在桌面确认；HUD 悬停预览展示角色自身基础数值，实际命中、抗性与逐击明细以 GM 结算战报为准。
4. **视口与设备范围**：底部 HUD 面向桌面浏览器设计（实测至 `1024×768`），暂不承诺手机端、触控或第三方浮窗完整适配；快捷栏暂为四页固定分组，后续将依据真实跑团反馈规划自定义编排。
5. **离线世界/模组导入边界**：仅读取停机后的完整标准 NeDB / LevelDB 数据库，不修复破损或加密库、不执行旧脚本、不搬运用户口令与聊天历史；原始库中缺失的派生生命上限与战斗数值会明确标为待审交由 GM 核对，绝不静默伪造。能运行 Foundry `13.351` + PF1 `11.11` 的战役仍推荐优先使用 `pf1-reborn-export` 在线导出实时值。
6. **扩展内容与后续规划**：本版完整覆盖 CRB 核心书目；`v1.1.0`（可插拔按书分包模块 + GM 书目开关与 Ban List + 统一来源书标签）与 `v1.2+`（延迟提交式 GM 随机遭遇生成面板、一键双向楼梯/传送门 Region 预设、PF2e 导入助手与神话试点）见 [`ROADMAP.md`](https://github.com/w923239725/PF1-Reborn-v14/blob/main/ROADMAP.md)。

---

### 问题反馈与许可说明

- **主要反馈通道**：**[【腾讯文档】PF1 Reborn 反馈收集表单](https://docs.qq.com/smartsheet/form/bcRABHWtnxwz%2Ft00i2h%2Fv97z9U?tab=t00i2h)**（中文用户可直接通过 QQ 填写，无需 GitHub 账号） · [GitHub Issues](https://github.com/w923239725/PF1-Reborn-v14/issues)
- **许可与合规**：软件源码按 [`LICENSE`](https://github.com/w923239725/PF1-Reborn-v14/blob/main/LICENSE)（`GPL-3.0-or-later`）许可；游戏机械规则数据按 [`OGL-1.0a.txt`](https://github.com/w923239725/PF1-Reborn-v14/blob/main/OGL-1.0a.txt)（含 Section 15 版权声明、Product Identity 排除说明与 Paizo CUP 免责声明）分发；第三方依赖许可随发行包附于 `THIRD-PARTY.txt`。
