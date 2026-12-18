# PF1 Reborn `v1.3.4` Release Notes / 发布说明

[English](#english) | [简体中文](#简体中文)

---

<a id="english"></a>

## English

**Target Platform**: Foundry VTT v14 (verified on `14.360`, compatible with `14`)  
**Companion Migration Exporter**: `pf1-reborn-export` `v1.3.4` (for isolated Foundry VTT `13.351` + PF1 `11.11` copies; the v14 importer remains backward-compatible with `0.7.0`, `1.0.0`, `1.2.2`–`1.2.4`, `1.3.0`–`1.3.3` live packages and `0.21.0`–`0.21.2` / `1.2.2`–`1.2.4` / `1.3.0`–`1.3.3` offline packages)

### Manifest URLs (Install or Update in Foundry)
- **Core System (Foundry VTT v14)**:
  ```text
  https://github.com/w923239725/PF1-Reborn-v14/releases/latest/download/system.json
  ```
- **Legacy Read-Only Migration Exporter (Optional, Foundry VTT `13.351` + PF1 `11.11`)**:
  ```text
  https://github.com/w923239725/PF1-Reborn-v14/releases/latest/download/module.json
  ```

### What's New Since `v1.2.4` (`P12` + `P9-Matrix` + `P12.5`)

`v1.3.4` delivers three independently audited milestones focused on **zero-friction adoption for veteran PF1 tables** and **six-generation cross-system adventure migration**:

#### 1. Classic PF1 Parchment Transition Theme (`P12.5`, `v1.3.3`–`v1.3.4`)
- **Warm Parchment Aesthetic & 7-Tab PC Sheet**: Select **Classic PF1 Parchment (`legacy`)** in per-client **Interface theme** settings (**Gilded Fantasy** remains the default). Built PC sheets automatically reorganize existing controls into **7 familiar tabs** (**Summary / Combat / Inventory / Spellbook / Features / Skills / Buffs & rules**) with Left/Right/`Home`/`End` keyboard navigation and **Summary → Full form** editing.
- **Lossless Instant 3-Theme Switching**: Switch seamlessly among **Gilded Fantasy**, **Classic**, and **Classic PF1 Parchment** from client settings or directly via the PC sheet header dropdown — preserving unsaved form inputs, sharing the exact same data/permissions/undo flows, and syncing cleanly across worlds with rollback. Prefer sheet-only play? Simply turn off **Combat dock (`nativeHUD`)**.
- **`v1.3.4` Hardening**: Isolates inaccessible/detached windows and failed sheet mounts (restoring original control order automatically), validates hidden class-resource inputs independently of character saves, deduplicates dynamic skill-branch roll buttons with unsaved-edit checks, and polishes NPC full-form contrast and short-viewport scrolling.

#### 2. Universal Cross-System Adventure Importer & Hex Grid Strategy (`P12`, `v1.3.0`–`v1.3.1`)
- **Static Asset Import from PF2e, D&D 5e, 3.5e & Other Systems**: Via **Actors → Import adventure** (and `npm run convert:world` for LevelDB), the designated GM can explicitly confirm cross-system mode to import **scenes, multi-floor levels, walls & doors, lights, tiles, static Regions, tokens, multi-page journals, roll tables, folders, playlists, and media** without activating foreign scripts, macros, or Region behaviors.
- **Safe Creature Matching**: Match foreign creatures by name to existing PF1 world or compendium NPCs (respecting Content Governance/Ban Lists and creating a protected local copy) or generate clear PF1 placeholder cards for manual/SBC completion — never copying incompatible foreign AC/HP numbers.
- **Explicit Hex & Gridless Strategy**: Row hex, column hex, and gridless scenes keep their original grid by default; per scene, GMs can opt to convert to **5 ft squares** and launch **Align 5 ft grid** right from the import audit report.

#### 3. Foundry VTT `v9–v14` Six-Generation Adapters & 25-Pair Matrix Verification (`P9-Matrix`, `v1.3.2`)
- **Layered `v9–v14` Adapters**: Clean per-generation normalization across NeDB (`v9–v10`, direct browser drop or CLI) and LevelDB (`v11–v14`, CLI `--media` / `--copy-media`, with `--core-version` fallback when legacy metadata is incomplete).
- **25-Pair Matrix Verified on Live v14.360**: End-to-end initial + idempotent re-import verified across **25 distinct pairs** (12 synthetic six-generation PF1/cross-system CLI worlds, 4 synthetic NeDB browser drops, 6 real-world offline packages, 2 real browser drops, and 1 live v13 exporter pair) — `0` write failures, `0` re-import duplicates, and targeted fixes for v9 fractional light/token coordinates, legacy paths, and name-based journal link relinking. See [`docs/archive/p9-matrix-acceptance.md`](https://github.com/w923239725/PF1-Reborn-v14/blob/main/docs/archive/p9-matrix-acceptance.md).

### Quality & Verification Baseline
- **Automated Gate**: `npm run validate:content` (**1,304** items verified, AoN fingerprints & zero-PI gate), `tsc --noEmit`, core + exporter + sample-pack builds, and **62 test files / 2,373 passing tests** (`+83` tests since `v1.2.4`).
- **Bilingual Step-by-Step Guide**: Full GM & Player handbook now included in [`docs/USER_GUIDE.en.md`](https://github.com/w923239725/PF1-Reborn-v14/blob/main/docs/USER_GUIDE.en.md) and [`docs/USER_GUIDE.md`](https://github.com/w923239725/PF1-Reborn-v14/blob/main/docs/USER_GUIDE.md).

### Release Assets
- `pf1-reborn.zip` — Foundry VTT v14 core system package (includes `system.json`, compiled packs, `LICENSE`, `OGL-1.0a.txt`, `THIRD-PARTY.txt`, `README.md`, `README.en.md`, `ROADMAP.md`, and `RELEASE_NOTES_v1.3.4.md`)
- `pf1-reborn-export.zip` — Foundry VTT `13.351` + PF1 `11.11` read-only migration exporter module (`v1.3.4`, includes `module.json`, `LICENSE`, `OGL-1.0a.txt`, `THIRD-PARTY.txt`)
- `system.json` / `module.json` — Foundry Manifest files
- `SHA256SUMS.txt` — SHA-256 verification checksums

### Roadmap & Feedback
- **Next Up (`v1.x` Finale & `v2.0` Vision)**: `P13-PrereqAudit` (zero-overhead declarative prerequisites & one-click Player/GM/Party sheet audit) → `P14-VirtualShop` (zero-copy virtual town shops) → `P15-Chronicle` (session chronicle) → `P15.5-TableQoL` (pre-buff queue, HUD drag-sort & range rings, item identification, fantasy cursor, `fxPreset`) → `P16-ModdingSDK` → `v1.5+` pluggable book packs → `P-Final-PerfAudit` (Vite code splitting & full audit) → `v2.0` vision. See [`ROADMAP.md`](https://github.com/w923239725/PF1-Reborn-v14/blob/main/ROADMAP.md).
- **Feedback**: **[GitHub Issues](https://github.com/w923239725/PF1-Reborn-v14/issues)** · **[Tencent Docs Feedback Form (中文用户免 GitHub 账号 / QQ 可直接填写)](https://docs.qq.com/smartsheet/form/bcRABHWtnxwz%2Ft00i2h%2Fv97z9U?tab=t00i2h)**
- **Licensing**: Software source under [`GPL-3.0-or-later`](https://github.com/w923239725/PF1-Reborn-v14/blob/main/LICENSE); Pathfinder 1e mechanical game data under [`OGL-1.0a.txt`](https://github.com/w923239725/PF1-Reborn-v14/blob/main/OGL-1.0a.txt) (with Section 15 notices, Product Identity exclusions, and Paizo CUP notice); third-party licenses in `THIRD-PARTY.txt`.

---

<a id="简体中文"></a>

## 简体中文

**目标平台**：Foundry VTT v14（已验证 `14.360`，兼容 `14`）  
**配套迁移导出模块**：`pf1-reborn-export` `v1.3.4`（用于 Foundry VTT `13.351` + PF1 `11.11` 隔离副本；v14 导入器向后兼容 `0.7.0`、`1.0.0`、`1.2.2`–`1.2.4`、`1.3.0`–`1.3.3` 在线包与 `0.21.0`–`0.21.2`/`1.2.2`–`1.2.4`/`1.3.0`–`1.3.3` 离线包）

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

### 自 `v1.2.4` 以来的三大核心升级（`P12` + `P9-Matrix` + `P12.5`）

`v1.3.4` 整合了三项完整通过独立审查封板的里程碑：**旧版 PF1 熟悉过渡主题（`P12.5`）**、**通用跨系统团本导入与六角格策略（`P12`）** 以及 **FVTT `v9–v14` 六代全矩阵验收与定向修复（`P9-Matrix`）**。

#### 1. 旧版 PF1 熟悉过渡主题（`P12.5`，`v1.3.3`–`v1.3.4`）
- **暖羊皮纸风格 + 7 页签角色卡**：个人设置「界面主题」新增 **「旧版过渡 · 羊皮纸」**（`legacy`，默认仍为 **暗金奇幻**）。正式角色卡自动重组为老玩家熟悉的 **7 个页签**（**概要 / 战斗 / 物品栏 / 法术书 / 特性与专长 / 技能 / 增益与房规**，支持左右方向键 / `Home` / `End` 切页），改血与保存位于 **「概要 → 完整表单」**。
- **顶部快捷三主题一键无损切换**：可从角色卡顶部下拉框或个人设置在 **暗金奇幻 / 经典简约 / 旧版过渡 · 羊皮纸** 间即时切换，保留未保存输入，完全共用一套角色数据、权限与撤销流程，并支持跨世界预设同步与回滚；习惯只用角色卡的玩家可随时关闭 **「底部战斗栏」（`nativeHUD`）**。
- **`v1.3.4` 稳定性收口**：单个异常窗口或挂载失败不再影响其他窗口换肤并自动还原原控件顺序；隐藏页的资源消耗输入不再阻塞角色卡保存；动态技能分支去重为单行单检定入口且提示未保存修改；优化 NPC 完整表单配色对比度与矮窗口滚动体验。

#### 2. 通用跨系统团本导入与六角格显式策略（`P12`，`v1.3.0`–`v1.3.1`）
- **无损搬运 PF2e / 5e / 3.5e 等跨系统团本资产**：通过 **角色目录 → 「导入 PF1 / 跨系统团本 · Import adventure」**（LevelDB 先运行 `npm run convert:world`），指定 GM 显式勾选确认跨系统模式即可迁入**场景底图、多楼层、墙体与门、灯光、图块、静态 Region、棋子、多页日志、滚动表、目录、播放列表与媒体**；绝不执行异系统脚本、宏或区域行为。
- **安全生物匹配与占位**：外来生物可按名匹配当前世界的 PF1 NPC 或可读合集模板（遵守书目治理与 Ban List，复用合集时创建受保护本地副本），或新建清晰的 PF1 待补占位卡供手填/SBC 补齐，绝不照搬异系统 AC/HP。
- **六角格与无格显式策略**：横向/纵向六角格与无格地图默认原样保留；需要用于 PF1 战术战斗时，可逐图选择 **「改为 5 尺方格 · 战斗用，导入后可标定」**，导入后直接从签收页打开 P11 网格标定助手校准。

#### 3. FVTT `v9–v14` 六代分版本适配器与 25 对矩阵实测（`P9-Matrix`，`v1.3.2`）
- **六代分层适配**：按 Foundry 主版本清晰分层支持 NeDB（`v9–v10`，浏览器直导或 CLI）与 LevelDB（`v11–v14`，CLI 支持 `--media` / `--copy-media` 以及元数据不全时的 `--core-version` 手动指定）。
- **25 对实机导入/重导零失败**：在真实 Foundry `14.360` 隔离环境完成 **25 对**首次与同映射重复导入验证（12 对原创六代 PF1/跨系统 CLI 世界、4 对 NeDB 浏览器直导、6 对真实离线包、2 对真实浏览器直导、1 对在线助手），写入失败 `0`、重导重复新增 `0`，并定向修复 v9 小数坐标灯光/棋子、旧路径与名称日志链接重连。详见 [`docs/archive/p9-matrix-acceptance.md`](https://github.com/w923239725/PF1-Reborn-v14/blob/main/docs/archive/p9-matrix-acceptance.md)。

---

### 质量与文档基线

- **全量自动化门禁**：`npm run validate:content`（**1,304** 条内容、AoN 来源指纹与零 PI 专名门禁）、`tsc --noEmit`、系统 / 导出助手 / 样板包三套构建、**62 组自动化测试 / 2,373 项全部通过**（较 `v1.2.4` 新增 83 项回归测试）。
- **中英双语保姆级操作指南**：新增 [`docs/USER_GUIDE.md`](https://github.com/w923239725/PF1-Reborn-v14/blob/main/docs/USER_GUIDE.md) 与 [`docs/USER_GUIDE.en.md`](https://github.com/w923239725/PF1-Reborn-v14/blob/main/docs/USER_GUIDE.en.md)，覆盖首次配置、三主题角色卡、战斗 HUD、备团百宝箱、书目治理、汉化与全代迁移。

---

### 发行产物清单

- `pf1-reborn.zip` — Foundry VTT v14 核心系统安装包（内含 `system.json`、编译合集、`LICENSE`、`OGL-1.0a.txt`、`THIRD-PARTY.txt`、`README.md`、`README.en.md`、`ROADMAP.md` 与 `RELEASE_NOTES_v1.3.4.md`）
- `pf1-reborn-export.zip` — Foundry VTT `13.351` + PF1 `11.11` 只读迁移导出助手模块包（`v1.3.4`，内含 `module.json`、`LICENSE`、`OGL-1.0a.txt`、`THIRD-PARTY.txt`）
- `system.json` / `module.json` — Foundry Manifest 清单文件
- `SHA256SUMS.txt` — 发行包 SHA-256 校验清单

---

### 后续路线与反馈

- **接下来路线（`v1.x` 收官 & `v2.0` 远景）**：`P13-PrereqAudit`（零开销轻量声明式前置 + KM 式升级筛选 + 一键查卡/审卡）→ `P14-VirtualShop`（零复制虚拟城镇商店）→ `P15-Chronicle`（跑团编年史）→ `P15.5-TableQoL`（一键早操队列/HUD 拖拽与范围环/鉴定/原创光标/`fxPreset`）→ `P16-ModdingSDK` → `v1.5+` 按书扩展模块与神话试点 → `P-Final-PerfAudit`（Vite 动态拆包与全项目总审核）→ `v2.0` 远景。详见随包 [`ROADMAP.md`](https://github.com/w923239725/PF1-Reborn-v14/blob/main/ROADMAP.md)。
- **问题反馈**：**[【腾讯文档】PF1 Reborn 反馈收集表单](https://docs.qq.com/smartsheet/form/bcRABHWtnxwz%2Ft00i2h%2Fv97z9U?tab=t00i2h)**（中文用户可直接通过 QQ 填写，无需 GitHub 账号） · **[GitHub Issues](https://github.com/w923239725/PF1-Reborn-v14/issues)**
- **许可与合规**：软件源码按 [`LICENSE`](https://github.com/w923239725/PF1-Reborn-v14/blob/main/LICENSE)（`GPL-3.0-or-later`）许可；机械规则数据按 [`OGL-1.0a.txt`](https://github.com/w923239725/PF1-Reborn-v14/blob/main/OGL-1.0a.txt)（含 Section 15 声明、Product Identity 排除说明与 Paizo CUP 免责声明）分发；第三方依赖许可随发行包附于 `THIRD-PARTY.txt`。
