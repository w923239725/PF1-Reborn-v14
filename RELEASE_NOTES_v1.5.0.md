# PF1 Reborn v1.5.0 · 全规则基准版候选 / Rules baseline candidate

[简体中文](#cn) · [English](#en)

<a id="cn"></a>
## 简体中文

**发布说明草案，尚未发布。** 这是 P17C-2 的文档与接口基准，不是一次规则重算或新扩展书发布。系统和旧服导出助手为 **1.5.0**；系统目标 Foundry VTT v14，验证版本 **14.360**。

- **上手**：[玩家与 GM 手册](docs/USER_GUIDE.md)从建卡、战斗、法术和装备讲到备团、商店、编年史、随从与变形。P17 整合了团队大管家（`Alt+B`）、动作条、升级预览、双语快搜（`Ctrl+Space`）、手填卡和数值来源。
- **开发**：[双语速查](docs/FEATURE_INDEX.md)按功能查入口、权限和字段。[Mod 手册](docs/MODDING.md)列出实际公开接口、可卸载示例与内容包的能力边界。新增自动检查比对接口签名、运行样板、检查相对链接和标题。阶段资料及旧说明分别保存在[档案](docs/archive/)和[历版说明](docs/releases/)。
- **内容**：七类目录 1,304 条，含 656 条法术（L1/L2/L3/L4：50/362/111/133），其中核心规则书 623 条（44/337/109/133），另 33 条为保留扩展。收录不等于全自动。173 只 OGL 生物在独立可选包 **1.1.0**（系统最低 1.4.30），不计入系统目录。数据样板维持 **1.0.0**。
- **开团前**：停服备份，在独立空世界试装。13.351 + PF1 11.11 可用隔离副本导出，保留 1.4.52 等旧包兼容。其他停机备份见[离线导入](docs/p9-world-import-cli.md)。先预检再分批核对；跨系统不转换战斗数值。v9–14 共 12 个合成世界通过，真实样本通过五代，真实 v12 因数据库不完整被拒。
- **战斗结束前**：指定在线 GM 核对受限账本。两阶段预占后逐笔写入、回读，失败时补偿或恢复撤销。先处理撤销再结束战斗。正式 GM 可看最近 20 场战报，不能据此战后撤销。

<a id="en"></a>
## English

**Draft, not published.** P17C-2 establishes documentation and API coverage, not a new rulebook or a change to game calculations. System and legacy exporter: **1.5.0**. Target: Foundry VTT v14, verified on **14.360**.

- **At the table**: the [user guide](docs/USER_GUIDE.en.md) covers characters, combat, spells, gear, preparation, shops, chronicles, followers and forms. P17 brings together Quartermaster (`Alt+B`), action bars, level previews, bilingual quick search (`Ctrl+Space`), manual sheets and stat breakdowns.
- **For authors**: use the [bilingual index](docs/FEATURE_INDEX.md) for entry points, permissions and fields. The [mod handbook](docs/MODDING.en.md) documents the actual API, a removable example and pack limitations. New tests compare signatures, run the example and check relative links and headings. See [phase records](docs/archive/) and [past notes](docs/releases/).
- **Content**: 1,304 entries across seven categories include 656 spells (L1/L2/L3/L4: 50/362/111/133). Of these, 623 are Core Rulebook spells (44/337/109/133), plus 33 retained extras. Catalog coverage is not full automation. The optional **1.1.0** creature pack (minimum system 1.4.30) contains 173 OGL creatures outside that count. The data sample remains **1.0.0**.
- **Before play**: stop and back up the server, then try a separate empty world. Export from an isolated 13.351 + PF1 11.11 copy; older transfers including 1.4.52 remain supported. For offline backups see the [CLI guide](docs/p9-world-import-cli.md). Preflight and verify small batches. Cross-system imports do not translate combat statistics. Twelve synthetic worlds passed across v9–14; real samples passed in five generations. The incomplete real v12 database was rejected.
- **Before ending combat**: the designated online GM checks the restricted two-phase ledger. Reservation precedes per-write read-back verification, with compensation or resumable undo on failure. Finish undo before ending combat. The last 20 reports are for full GMs, not post-combat undo.
