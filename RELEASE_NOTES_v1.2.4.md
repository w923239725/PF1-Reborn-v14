# PF1 Reborn `v1.2.4` Release Notes / 发布说明

[English](#english) | [简体中文](#简体中文)

---

<a id="english"></a>

## English

**Target Platform**: Foundry VTT v14 (verified on `14.360`, compatible with `14`)  
**Companion Migration Exporter**: `pf1-reborn-export` `v1.2.4` (for isolated Foundry VTT `13.351` + PF1 `11.11` copies; the v14 importer remains backward-compatible with `0.7.0`, `1.0.0`, `1.2.2`, `1.2.3` live packages and `0.21.0`–`0.21.2` / `1.2.2`–`1.2.4` offline packages)

### Manifest URLs (Install or Update in Foundry)
- **Core System (Foundry VTT v14)**:
  ```text
  https://github.com/w923239725/PF1-Reborn-v14/releases/latest/download/system.json
  ```
- **Legacy Read-Only Migration Exporter (Optional, Foundry VTT `13.351` + PF1 `11.11`)**:
  ```text
  https://github.com/w923239725/PF1-Reborn-v14/releases/latest/download/module.json
  ```

### What's New Since `v1.0.0` (`P10` + `P11` + `P11.5`)

`v1.2.4` is a major feature and migration-reliability release combining three audited milestones: **Content Governance (`P10`)**, the **GM Prep Toolkit (`P11`)**, and **Real-Server Media Migration & Categorized Storage (`P11.5`)**.

#### 1. Pluggable Content Packs, Unified Source Labels & GM Governance (`P10`, `v1.1.0`–`v1.1.1`)
- **Unified `sourceBook` Tags**: All **1,304** structured entries across 7 types (plus external packs) expose standardized `sourceBook` and `sourcePack` provenance tags for filtering, tooltips, and MCP queries.
- **GM Sourcebook Toggles & Ban List**: Open **Compendiums → Sourcebooks & Content Governance** to disable entire books/packs or ban specific items, spells, feats, or actors with a public reason.
  - Restricted entries remain readable (greyed out with reason) to players, but adding, learning, preparing, crafting, or MCP `use-item` execution is blocked.
  - Previously owned items on existing characters are preserved with historical notices; the designated GM can grant single-item exceptions with an audit reason (saved on the document only, excluded from cross-world preset sync).
  - Combat undo refunds for previously consumed potions/scrolls remain safely permitted even if a rule is later restricted.
- **Standalone Pluggable Pack Contract**: Ships with an original bilingual data-only sample module template ([`integrations/pf1-reborn-sample-pack/`](https://github.com/w923239725/PF1-Reborn-v14/tree/main/integrations/pf1-reborn-sample-pack)) built independently of the core system ZIP.

#### 2. GM Prep Toolkit — Three Core Workflows (`P11`, `v1.2.0`–`v1.2.1`)
Accessible via **Scenes → GM Prep Toolkit** (designated online GM only; can be toggled off in World Settings):
- **Deferred-Commit Random Encounter Generator**: Calculates party APL and AoN XP budget tables (Tables 12-1 to 12-3, including fractional CR steps), filters enemies automatically against active Ban Lists & disabled sourcebooks, drafts darkness/difficult terrain and per-encounter treasure (Table 12-5), and supports rerolls and saved presets with **zero world writes** until you click **Deploy Encounter**. Supports scene cloning or reusing an inactive scene, preserves hidden NPCs/initiatives, integrates P4 even loot splitting, and offers safe batch cleanup & undo (with automatic compensation if deployment is interrupted).
- **One-Click Paired Stairs & Cross-Scene Portal `Region`s**: Creates linked two-way trigger zones across levels or scenes with wall-aware adjacent landing squares, content-fingerprint checks, and atomic pair undo.
- **Interactive Map Grid Calibrator (`3×3` / `5×5` / custom cells)**: Also reachable directly from Scene Configuration and Migration Preflight. Drag a reference box, fine-tune with arrow keys (`Shift` for 5 px), optionally scale canvas dimensions for fractional grid sizes (source image untouched), and shift existing walls, lights, and tokens with snapshot undo.

#### 3. Legacy World Media Migration, Categorized Storage & FilePicker Defaults (`P11.5`, `v1.2.2`–`v1.2.4`)
- **Full Media & Visual Fidelity Fixes**: Resolves missing numeric cache-buster suffixes (`?12345`), literal `%20`/`%50` vs space filename collisions, prototype token textures, scene tiles, scene navigation bar preservation, static journal page recovery, strict static-SVG sanitization, and accurate failed-item progress/reconciliation reporting.
- **Three Flexible Transfer Modes**:
  - **Live Mode A** (large servers): Lightweight ZIP + media manifest; copy authorized files manually to original relative paths under target `Data/` (missing authorized local paths stay intact and resolve automatically once copied).
  - **Live Mode B**: Bundle avatars/tokens/media directly in the transfer ZIP (up to 30 MiB per file / 85 MiB total) and auto-organize on import.
  - **Offline CLI `--copy-media`** (Linux): Copy and SHA-256 deduplicate only actually referenced media directly from a stopped backup into target `Data/` while emitting a tiny structure ZIP. See [`docs/p9-world-import-cli.md`](https://github.com/w923239725/PF1-Reborn-v14/blob/main/docs/p9-world-import-cli.md).
- **Categorized Media Layout & Smart FilePicker Defaults**: Mode B bundled media and CLI `--copy-media` assets are stored under `Data/pf1-reborn-media/{actors,tokens,scenes,items,journals,audio}/`. Opening Foundry's native FilePicker on empty/default actor portraits, prototype tokens, items, or scene backgrounds automatically opens the matching category directory (falling back cleanly if unavailable).
- **LAN HTTP Checksum Support**: Standard migration & media SHA-256 verification now works over LAN HTTP via pure-JS `@noble/hashes` (whisper archive encryption/unlock still requires HTTPS or `localhost`).

### Quality & Real-World Migration Verification Baseline
- **Automated Gate**: `npm run validate:content` (**1,304** items verified, AoN fingerprints & zero-PI gate), `tsc --noEmit`, core + exporter + sample-pack builds, and **58 test files / 2,290 passing tests** (`+175` tests since `v1.0.0`).
- **End-to-End Anonymized Real-Server Migration Benchmark** (`v13.351 / PF1 11.11` → `v14.360`, tested on both Live Exporter and Offline `--copy-media` pipelines):
  - **1,758 / 1,758** managed documents imported (`0` write failures, `0` new documents on idempotent re-import);
  - **1,774 / 1,774** media path references verified HTTP 200 (44/44 actor portraits, 44/44 prototype tokens, 1,572/1,572 item icons, 15/15 scene backgrounds with navigation restored, 1/1 tile, 96/96 scene tokens, 1/1 journal image page, 1/1 playlist audio);
  - **1,773 / 1,773** images decoded cleanly in browser (audio verified readable), 334 local references deduplicated to 316 verified files.

### Release Assets
- `pf1-reborn.zip` — Foundry VTT v14 core system package (includes `system.json`, compiled packs, `LICENSE`, `OGL-1.0a.txt`, `THIRD-PARTY.txt`, `README.md`, `README.en.md`, `ROADMAP.md`, and `RELEASE_NOTES_v1.2.4.md`)
- `pf1-reborn-export.zip` — Foundry VTT `13.351` + PF1 `11.11` read-only migration exporter module (`v1.2.4`, includes `module.json`, `LICENSE`, `OGL-1.0a.txt`, `THIRD-PARTY.txt`)
- `system.json` / `module.json` — Foundry Manifest files
- `SHA256SUMS.txt` — SHA-256 verification checksums

### Known Notes & Upgrade Guidance
1. **Re-Exporting Legacy Worlds That Lost Images Previously**: Update `pf1-reborn-export` to `v1.2.4` and re-export from an isolated legacy world copy into a fresh blank v14 world; re-importing the same package never overwrites existing live characters.
2. **Offline Media `--copy-media` Scope**: Targets unpacked stopped-world backups on Linux (requires `/proc`); does not follow symlinks or scrape external URLs. Static SVG copying accepts safe drawing elements only (`<= 2 MiB`).
3. **What's Next (Platform-First Roadmap)**: `v1.3.0` (`P12-UniversalImport` cross-system adventure importer + v9–v14 layered adapters) → `P9-Matrix` (six-generation v9–v14 × multi-system import verification) → `v1.4.0` (`P13-PrereqAudit` zero-runtime-overhead declarative prerequisites, filtered character building, and one-click Player/GM/Party sheet audit) → `v1.5+` (per-book pluggable expansion packs & Mythic pilot). See [`ROADMAP.md`](https://github.com/w923239725/PF1-Reborn-v14/blob/main/ROADMAP.md).

### Feedback & Licensing
- **Feedback**: **[GitHub Issues](https://github.com/w923239725/PF1-Reborn-v14/issues)** · **[Tencent Docs Feedback Form (中文用户免 GitHub 账号 / QQ 可直接填写)](https://docs.qq.com/smartsheet/form/bcRABHWtnxwz%2Ft00i2h%2Fv97z9U?tab=t00i2h)**
- **Licensing**: Software source code under [`GPL-3.0-or-later`](https://github.com/w923239725/PF1-Reborn-v14/blob/main/LICENSE); Pathfinder 1e mechanical game data under [`OGL-1.0a.txt`](https://github.com/w923239725/PF1-Reborn-v14/blob/main/OGL-1.0a.txt) (with Section 15 notices, Product Identity exclusions, and Paizo CUP notice); bundled third-party licenses in `THIRD-PARTY.txt`.

---

<a id="简体中文"></a>

## 简体中文

**目标平台**：Foundry VTT v14（已验证 `14.360`，兼容 `14`）  
**配套迁移导出模块**：`pf1-reborn-export` `v1.2.4`（用于 Foundry VTT `13.351` + PF1 `11.11` 隔离副本；v14 导入器向后兼容 `0.7.0`、`1.0.0`、`1.2.2`、`1.2.3` 在线包与 `0.21.0`–`0.21.2`/`1.2.2`–`1.2.4` 离线包）

### Manifest 一键安装 / 更新地址
- **核心系统（Foundry VTT v14）**：
  ```text
  https://github.com/w923239725/PF1-Reborn-v14/releases/latest/download/system.json
  ```
- **旧世界只读迁移导出助手（可选，Foundry VTT `13.351` + PF1 `11.11`）**：
  ```text
  https://github.com/w923239725/PF1-Reborn-v14/releases/latest/download/module.json
  ```

---

### 自 `v1.0.0` 以来的全部新增亮点（`P10` + `P11` + `P11.5`）

`v1.2.4` 整合了三项完整通过独立审查封板的里程碑更新：**书目与内容治理（`P10`）**、**GM 备团百宝箱三大件（`P11`）** 以及 **正式服旧世界迁移媒体全量修复与规范化媒体目录（`P11.5`）**。

#### 1. 可插拔按书分包契约、统一来源书标签与 GM 内容治理（`P10`，`v1.1.0`–`v1.1.1`）
- **统一 `sourceBook` 来源标签**：全量 **1,304** 条 7 大类核心内容及外部扩展包统一携带标准化 `sourceBook` 与 `sourcePack` 标识，支持检索筛选、悬停提示与 MCP 查询。
- **GM 书目开关与条目级禁用名单（Ban List）**：指定 GM 在「合集 → 书目与内容治理」中可按书目或内容包一键开关，或对单条物品、法术、专长、生物添加公开禁用理由。
  - 玩家端仍可查阅灰显条目及禁令理由，但无法新增、学习、准备、制造或通过 MCP `use-item` 触发受限条目。
  - 角色已有历史条目完整保留并附警示；指定 GM 可在拖入、升级或准备时填单次理由特批（仅保存在该文档，不随跨世界预设同步）。
  - 战斗撤销返还已消耗的药水/卷轴等原扣款不受后续禁令误拦。
- **独立可插拔内容模块样板**：随仓库提供零脚本、纯数据的原创双语样板包（[`integrations/pf1-reborn-sample-pack/`](https://github.com/w923239725/PF1-Reborn-v14/tree/main/integrations/pf1-reborn-sample-pack)），独立构建不混入系统 ZIP；卸载扩展模块后已导入世界的角色与物品保持完整。

#### 2. GM 备团百宝箱三大件（`P11`，`v1.2.0`–`v1.2.1`）
指定在线 GM 在「场景 → GM 备团百宝箱」中使用（默认启用，可在世界设置独立关闭）：
- **延迟提交式随机遭遇生成面板**：按 AoN 表 12-1～12-3 核算小队 APL 与 XP 预算（精确支持分数 CR 阶梯），自动剔除被禁用与关书条目，按表 12-5 估算单场遭遇宝物，支持环境暗度/困难地形与无限次重掷、保存小队及预设——**确认投放前对世界零写入**；点击「生成此预览的遭遇」后支持克隆地图或复用非活动场景，保留隐藏 NPC 与先攻状态，无缝衔接 P4 平分战利品并支持按批次清场撤销（写入中途失败自动回滚补偿）。
- **一键配对双向楼梯与跨图传送门 `Region`**：一键生成同图跨楼层或跨场景互连的双向触发区与避墙安全落点，附两端内容指纹校验与原子成对撤销。
- **交互式地图网格对齐助手（`3×3` / `5×5` / 自定义格数）**：同步提供备团百宝箱、场景配置与迁移预检三处入口；支持拉框反算格距、方向键（+`Shift`）像素微调、小数格距自动缩放画幅（源底图不变）以及已有墙、灯、棋子同步平移与快照撤销。

#### 3. 旧世界真实迁移媒体全量修复、按用途归整目录与选图器预设（`P11.5`，`v1.2.2`–`v1.2.4`）
- **全面修复旧世界丢图与丢页问题**：修复数字缓存后缀（`?12345`）、同目录字面 `%20`/`%50` 与空格/字母文件名冲突、原型棋子贴图、场景图块、场景导航栏开关及静态日志页恢复；收紧静态 SVG 安全检查，并在进度条与签收页清晰区分正常完成与存在写入失败的条目。
- **在线模式 A / B 与离线 `--copy-media` 三路线**：
  - **在线模式 A（大服推荐）**：导出轻量结构 ZIP + 媒体清单，GM 按原相对路径手工复制到新服 `Data/`（合法本地缺文件路径会保留，补图刷新即可恢复）。
  - **在线模式 B**：随包直接打包头像、棋子等媒体（单件上限 30 MiB / 合计 85 MiB）并在导入时自动归整。
  - **离线 CLI `--copy-media`（Linux）**：直接从停机解压备份按实际引用直拷并按 SHA-256 去重至目标 `Data/`，生成极小结构包。详见 [`docs/p9-world-import-cli.md`](https://github.com/w923239725/PF1-Reborn-v14/blob/main/docs/p9-world-import-cli.md)。
- **六类规范化媒体目录与选图器默认预设**：模式 B 随包文件与 CLI `--copy-media` 直拷文件统一归整至 `Data/pf1-reborn-media/{actors,tokens,scenes,items,journals,audio}/`；在角色卡、原型棋子、物品卡或空白场景打开原生选图器时自动进入对应分类目录（不可用时安全回退默认位置，普通玩家不会代建目录）。
- **局域网 HTTP 校验支持**：普通数据与媒体校验现已改用纯 JS `@noble/hashes`，局域网 HTTP 环境即可直接迁移（私聊归档加解密仍须 HTTPS 或 `localhost`）。

---

### 质量与真实迁移验证基线

- **全量自动化门禁**：`npm run validate:content`（**1,304** 条内容、AoN 来源指纹与零 PI 专名门禁）、`tsc --noEmit`、系统 / 导出助手 / 样板包三套构建、**58 组自动化测试 / 2,290 项全部通过**（较 `v1.0.0` 新增 175 项回归测试）。
- **脱敏真实旧服全量迁移双链路实测**（`v13.351 / PF1 11.11` → `v14.360`，在线助手与离线 `--copy-media` 两条完整链路均验证通过）：
  - **1,758 / 1,758** 份受管文档全部成功签收（写入失败 `0`，同包重复导入新增 `0`）；
  - **1,774 / 1,774** 处媒体路径引用 HTTP 200 一致（角色头像 44/44、原型棋子 44/44、随身物品图标 1,572/1,572、地图底图 15/15 且全部恢复导航、场景图块 1/1、场景棋子 96/96、日志图片页 1/1、播放列表音频 1/1）；
  - **1,773 / 1,773** 张图像在浏览器中完整解码成功（音频可读验证通过），334 处本地引用去重归整为 316 个逐字节 SHA-256 一致文件。

---

### 发行产物清单

- `pf1-reborn.zip` — Foundry VTT v14 核心系统安装包（内含 `system.json`、编译合集、`LICENSE`、`OGL-1.0a.txt`、`THIRD-PARTY.txt`、`README.md`、`README.en.md`、`ROADMAP.md` 与 `RELEASE_NOTES_v1.2.4.md`）
- `pf1-reborn-export.zip` — Foundry VTT `13.351` + PF1 `11.11` 只读迁移导出助手模块包（`v1.2.4`，内含 `module.json`、`LICENSE`、`OGL-1.0a.txt`、`THIRD-PARTY.txt`）
- `system.json` / `module.json` — Foundry Manifest 清单文件
- `SHA256SUMS.txt` — 发行包 SHA-256 校验清单

---

### 升级说明与后续路线

1. **旧版已丢图世界的迁移建议**：请将 v13 导出助手同步更新至 `v1.2.4`，从旧服隔离副本重新导出并在新的空白 v14 测试世界导入；同包重导不会覆盖现有已签收角色。
2. **离线直拷 `--copy-media` 边界**：适用于 Linux（需 `/proc`）下已解压的停机世界备份，不跟随符号链接或抓取外链；静态 SVG 仅复制通过安全子集检查且 `<= 2 MiB` 的文件。
3. **下一步系统底座优先路线**：`v1.3.0`（`P12-UniversalImport` 通用跨系统团本导入助手 + `v9–v14` 分层适配器）→ `P9-Matrix`（FVTT `v9–v14` 六代 × 多系统全矩阵验收与 Debug）→ `v1.4.0`（`P13-PrereqAudit` 按时点触发零开销声明式前置、建卡升级过滤、玩家一键查卡 & GM 一键/全队审卡）→ `v1.5+`（按书可插拔扩展模块 APG/UM/UC/UE/ACG 与神话试点）。详见随包附带的 [`ROADMAP.md`](https://github.com/w923239725/PF1-Reborn-v14/blob/main/ROADMAP.md)。

---

### 问题反馈与许可说明

- **问题反馈**：**[【腾讯文档】PF1 Reborn 反馈收集表单](https://docs.qq.com/smartsheet/form/bcRABHWtnxwz%2Ft00i2h%2Fv97z9U?tab=t00i2h)**（中文用户可直接通过 QQ 填写，无需 GitHub 账号） · **[GitHub Issues](https://github.com/w923239725/PF1-Reborn-v14/issues)**
- **许可与合规**：软件源码按 [`LICENSE`](https://github.com/w923239725/PF1-Reborn-v14/blob/main/LICENSE)（`GPL-3.0-or-later`）许可；游戏机械规则数据按 [`OGL-1.0a.txt`](https://github.com/w923239725/PF1-Reborn-v14/blob/main/OGL-1.0a.txt)（含 Section 15 版权声明、Product Identity 排除说明与 Paizo CUP 免责声明）分发；第三方依赖许可随发行包附于 `THIRD-PARTY.txt`。
