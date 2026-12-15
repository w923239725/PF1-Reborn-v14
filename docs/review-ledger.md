# PF1 Reborn v14 · 版本与审核交接清单（Review Ledger）

> **用途**：供独立「审核会话」快速定位当前待审版本、开发范围、非目标边界、验证证据与高危审查焦点。  
> **规则与合规基准**：规则/数值/环级冲突唯一权威为 [`https://aonprd.com/`](https://aonprd.com/)；版权规避英文别名对齐 [`https://www.d20pfsrd.com/`](https://www.d20pfsrd.com/)（保留原版/Babele 桥接）；Babele 缺译参考 [`https://chm.zhtrpg.com/`](https://chm.zhtrpg.com/) 通行译名。  
> **协作约定**：每轮阶段完工后，在「最新交付记录」顶部新增一节（最新在前）；审核会话独立跑测与查码后，直接在对应条目下方填写「审核结论」。

---

## 里程碑总览（时间倒序）

| 版本 | 阶段 | 核心开发任务（简述） | 自动测试 | 验收与边界文档 | 状态 |
|---|---|---|---:|---|---|
| **v0.16.1** | **P7-A 返工** | 闭环 `v0.16.0` 审查指出的全部工程缺陷：`H-1`～`H-4`、`M-1`～`M-7`、`L-1`～`L-3` 及运行时 PI 专名清理（新增 55 项回归测试并完成双端真机复验） | 43 文件 / 1,256 项 | [验收第 7 节](p7a-acceptance.md) · [契约](p7a-content-contract.md) · [MCP](../integrations/foundry-mcp-bridge/README.md) | **待复审** |
| **v0.16.0** | **P7-A** | 全内容 7 大类型统一 Schema（185 条结构化内容含 55 条新合集）、自动化校验编包脚本、全内容原生多语言 Babele 整合器（简中/繁中/日文分槽+增量+跨世界同步）；扩展 `api.v1` 并交付 `foundry-mcp-bridge` 的 `pf1-reborn` 独立适配 | 41 文件 / 1,201 项 | [验收](p7a-acceptance.md) · [契约](p7a-content-contract.md) · [MCP](../integrations/foundry-mcp-bridge/README.md) · [边界](p7a-deferred-issues.md) | 已返工至 v0.16.1 |
| **v0.15.0** | **P6-Final** | 核心引擎总验收与封板：跑通三套脱敏真实跑团 Log 回放剧本（含超尺寸武器+变巨术专项），集中修复 11 项深层缺陷 | 38 文件 / 1,148 项 | [验收](p6-final-acceptance.md) · [剧本](p6-final-replay-scenarios.md) | 已验收封板 |
| **v0.14.0** | **P6-E** | 九档体型联动、20 级满载高环卡压测与 DOM 减半、开放受控 Provider API 与 MCP 只读摘要 API、角色卡降噪与自由拖放 | 38 文件 / 1,117 项 | [验收](p6e-acceptance.md) · [API](p6e-api.md) · [边界](p6e-deferred-issues.md) | 已验收 |
| **v0.13.0** | **P6-D** | 极简单页 NPC 战斗卡、SBC 多攻击/DR/类法术补强、一页原创快搓工作台、全自动/聊天卡双模一键切换、全力攻击汇总卡、豁免失败自动挂状态 | 35 文件 / 1,068 项 | [验收](p6d-acceptance.md) · [边界](p6d-deferred-issues.md) | 已验收 |
| **v0.12.0** | **P6-C** | 多武器/多套攻击方案、混合伤害与 DR 绕过、主动战斗开关（猛力/瞄准/寓守/防御）、四类超魔框架、擒抱/隐形/延迟与预备 | 31 文件 / 1,010 项 | [验收](p6c-acceptance.md) · [边界](p6c-deferred-issues.md) | 已验收 |
| **v0.11.0** | **P6-B** | v14 原生多层建筑不串层、墙体/门阻挡与掩护提示、困难地形、10 尺触及、Region 楼梯/传送门转场与故障恢复、魔药/卷轴/魔杖实战与撤回 | 28 文件 / 975 项 | [验收](p6b-acceptance.md) · [边界](p6b-deferred-issues.md) | 已验收 |
| **v0.10.0** | **P6-A** | GM 世界时间推进面板（分项更新开关、战外 Buff 按秒到期）、跨世界配置一键同步（共享预设+JSON、含 Mod 与回滚）、高频操作精简 | 26 文件 / 941 项 | [验收](p6a-acceptance.md) · [边界](p6a-deferred-issues.md) | 已验收 |
| **v0.9.0** | **P5** | SBC 中英文 NPC 文本导入器、v14 原生独立窗口验证、全开关解耦验证、13.351 vs 14.360 对标与缺口报告 | 23 文件 / 920 项 | [验收](p5-acceptance.md) · [对标](p5-comparison.md) · [边界](p5-deferred-issues.md) | 已验收 |
| **v0.8.0** | **P4** | 魔法造物定价/附魔升级差价/制作队列/三种消耗品、原生商店并发防超卖与分赃恢复、公开 `api.v1` 与动画/镜头桥接契约 | 22 文件 / 911 项 | [验收](p4-acceptance.md) · [生态](p4-integrations.md) · [边界](p4-deferred-issues.md) | 已验收 |
| **v0.7.0** | **P2 + 房规** | 正式卡手动覆写与无代码白名单 Rule Elements；v13 单文件 `.zip` 分项导出助手 Mod + v14 内置可视化导入按钮/差异签收/私聊口令隔离 | 19 文件 / 862 项 | [验收](p2-acceptance.md) · [边界](p2-deferred-issues.md) | 已验收 |
| **v0.6.0** | **P3** | 正式角色模型（11 职业/7 种族/35 技能）、建卡与可撤销升级、变体/前置与 GM 特批、动物伙伴/召唤、负重货币、休息防重与权限检索 | 15 文件 / 821 项 | [验收](p3-acceptance.md) · [边界](p3-deferred-issues.md) | 已验收 |
| **v0.5.0** | **P1c / M2** | 核心七职业 Top 30（128 项去重法术按 L1–L4 落地）、准备/自发法术位、原生 Region 光环、7 个只读生命周期 Hook、中文 Babele 转换与单角色导入 | 12 文件 / 771 项 | [验收](m2-acceptance.md) · [榜单](m2-spell-candidates.md) · [边界](m2-deferred-issues.md) | 已验收 |
| **v0.4.0** | **P1b / M1** | 战斗 MVP：动作经济、借机/直觉/冲锋/夹击/掩护隐蔽、完整攻击、治疗与状态到期、双端四人队 3 轮无模块遭遇实测 | 7 文件 / 60 项 | [验收](m1-acceptance.md) · [边界](deferred-issues.md) | 已验收 |

---

## 最新交付记录（审核会话优先看这里）

### [待复审] v0.16.1 · P7-A 独立审查返工修复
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
- **审核结论**：`待复审（请审查会话核验 H-1~H-4、M-1~M-7、L-1~L-3 及运行时 PI 清理后填写：通过 / 需返工）`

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
  - 真机回放：三套剧本全通，16 个对象冷重载双端 SHA-256 一致，共修复并加回归测试覆盖 **11 项深层缺陷**（详见 [docs/p6-final-acceptance.md](p6-final-acceptance.md)），包括武器物理基准体型分离（`3d6→4d6`、`4d6→6d6`、`1d8→2d6→3d6` 压制冲击）、双条件 DR、单击改判、负向等级上限/CMD/CL 联动、普通擒抱 vs 单肢抓取、免费摔绊、GM 私密状态剥离、跳时终检与待恢复账本校验。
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
