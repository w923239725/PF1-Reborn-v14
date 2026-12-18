# PF1 Reborn · v1.5+ 按书扩展路线图

**v1.5.0 全规则基准版已正式发布，现进入 v1.5+ 按书增量扩展阶段。** 首批 P18A 提供独立《进阶玩家指南》模块、内置图标映射和遭遇底图。阶段验收记录不等同于新版本发布决定。

[中文首页](README.md) · [English](README.en.md) · [v1.5.2 扩展说明](docs/releases/RELEASE_NOTES_v1.5.2.md) · [功能索引](docs/FEATURE_INDEX.md) · [审查台账](docs/review-ledger.md) · [阶段档案](docs/archive/) · [历版说明](docs/releases/)

## 当前基线

- **平台**：`pf1-reborn` 面向 Foundry VTT v14，清单验证版本 `14.360`，无强制第三方模块依赖。可选 `pf1-reborn-export` 用于 Foundry `13.351` + PF1 `11.11` 的隔离副本，不是 v14 运行依赖。
- **内置目录**：七类 **1,304 条，含保留扩展**。种族 7、职业 12（11 核心及 1 个魔战士模板）、背景特征 41、技能及分支 92、专长 176、装备 320、法术 656。另有 4 个体型辅助 Buff，三个合集共 1,308 份文档。
- **独立内容**：「核心生物」提供 **173 只 OGL 生物**，供召唤、变形与随从筛选等用途。需单独安装启用，不计入系统内置目录；候选标签不代表所有成长与特殊能力自动处理。

| 法术范围 | 条目 | 职业环级绑定 | L1 自动 | L2 辅助 | L3 记录 | L4 手裁 |
|---|---:|---:|---:|---:|---:|---:|
| 内置全部（含 33 条保留扩展） | 656 | 1,542 | 50 | 362 | 111 | 133 |
| 其中《核心规则书》（CRB） | 623 | 1,455 | 44 | 337 | 109 | 133 |

一条法术可在多个职业法表中有不同环级。收录不等于自动化；即使启用自动结算，主观效果、自由塑形或无法确认的空间关系仍需 GM 裁决。

## 阶段与交付范围

| 阶段 | 已进入当前基线的能力 |
|---|---|
| P0–P1、M1–M2 | v14 文档与非关联棋子处理、修正来源、动作经济、全力攻击、重击、治疗、法术位与效果计时。 |
| P2–P5 | 正式角色、建卡升级与随从；旧世界只读导出、差异签收、房规覆写；魔法物品制作、交易分赃、双语 NPC 数据块导入与公开接口。 |
| P6 | 世界时间与跨世界预设、多层地图与区域、消耗品、混合伤害、多武器、超魔、体型联动、紧凑 NPC 卡、聊天确认及自动结算。 |
| P7A、CRB-1–3、P8 | 结构化目录与校验、核心职业成长、装备和分级法术、Babele 显示译文、主题与底部战斗栏。 |
| P9–P12.5 | 离线世界及冒险包转换、按书目和条目治理、遭遇预览、楼梯与传送门、网格标定、媒体整理、跨系统静态资料导入及羊皮纸主题。 |
| [P13](docs/archive/p13-prereq-audit-acceptance.md) · [P14](docs/archive/p14-virtual-shop-acceptance.md) | 前置筛选、个人查卡、全队审卡及特批；按城镇规模生成虚拟货架，支持询货、限量库存和回收。 |
| [P15](docs/archive/p15-chronicle-acceptance.md) · [P15.5](docs/archive/p15.5-table-qol-acceptance.md) | 可选编年史与分段导出；早操预设、未鉴定物品、底栏排序、范围环、特效绑定和反应提醒。 |
| [P15.8](docs/archive/p15.8-table-depth-acceptance.md) · [P15.9](docs/archive/p15.9-combat-defenses-acceptance.md) | 全队点名、伤情、毒病、专注和扎营；复合减伤、能量防御、隐蔽、镜影、目标标记与法术抗力。 |
| [P16A](docs/archive/p16a-core-types-acceptance.md) · [P16B](docs/archive/p16b-core-sdk-acceptance.md) | 原生危害与战利品箱、随从绑定、形态覆写；职业变体和选项池、内容包优先级、主题、光标、导入适配器、美术映射及面板接口。 |
| [P16.5A](docs/archive/p16.5a-forms-summons-acceptance.md) · [P16.5B](docs/archive/p16.5b-core-bestiary-acceptance.md) | 召唤与变形工作台、放置与整批遣返、恢复原形；独立核心生物包。恢复原形与撤销施法含义不同。 |
| [P16.8A](docs/archive/p16.8a-core-consistency-acceptance.md) · [P16.8B](docs/archive/p16.8b-multiplayer-locks-acceptance.md) | 统一时钟、召唤与生命状态的核对逻辑；多人战斗请求校验、私有收据、战报和 GM 交接检查。 |
| [P17A](docs/archive/p17a-quartermaster-actionbars-acceptance.md) | 团队大管家、出席名单、公库分配、团购与工坊委托、负重和战时卸包；可编排动作条、初始设置与改键。 |
| [P17B](docs/archive/p17b-growth-search-polish-acceptance.md) | 升级预览、里程碑及经验分配、双语全局快搜、拖放与页面语言切换；夹击、冲锋、随从与召唤等实战修订。 |
| [P17C-1](docs/archive/p17c1-migration-breakdown-acceptance.md) | 迁移选路、分卷校验、预检与映射修复、手填卡与生命骰核定、技能和休息、数值来源明细。 |
| P17C-2（已发布基线） | 双语入口、[操作手册](docs/USER_GUIDE.md)、[开发手册](docs/MODDING.md)、功能索引及历史档案。 |

## 规则、撤销与迁移边界

**规则依据与扩展。** 以 [Archives of Nethys](https://aonprd.com/) 核对机械规则和职业法表。房规通过有来源的覆写或声明式规则元素表达；扩展使用 `game.system.api.v1` 和内容包契约。译文为显示层，不改变机械数值。参见 [Modding guide](docs/MODDING.en.md) 和[内容包样板](integrations/pf1-reborn-sample-pack/README.md)。

**多人写入。** 指定在线正式 GM 串行核验权限、回合和目标。受限账本分两阶段处理：先预占、记录待处理状态，再逐笔写入并回读核对后结单。失败按已确认的变化补偿；中断可根据收据恢复撤销。遇到并发改动或凭据不符时先核对冲突，不强行覆盖。

**战斗收尾。** 结束前处理未结单，并从最近可撤销事件倒序处理需要回退的操作。仅正式 GM 可查看最近 **20 场**已归档战报。战报、私有收据和可选编年史用途不同；归档供复查与交接，**战斗结束后不能撤销战斗操作**。编年史默认关闭，私密记录不应随公开材料分享。

**迁移证据。** [六代矩阵](docs/archive/p9-matrix-acceptance.md)的 v9–v14 指输入格式：**12 个合成世界**覆盖六代；真实数据通过五代，真实 v12 样本因缺失活动数据库清单被拒绝，**不计成功**。迁移应从隔离副本或停机备份进入空白测试世界，先预检再按报告核对。跨系统只搬运支持的团本资料，不换算战斗数值、不执行旧脚本。详见[离线指南](docs/p9-world-import-cli.md)。

## 后续方向

1. **候选复核**：比对清单、包内文档及目录数据，复查多人结算与恢复、迁移差异、权限和许可边界。以[审查台账](docs/review-ledger.md)记录结论，不把开发侧验收当作发布批准。
2. **维护与性能**：按实测瓶颈改进大目录检索、高等级角色卡和低频工具加载，保留手动流程及可解释的数值来源。
3. **可选扩展**：按书目独立扩充内容，评估更多规则、冒险包适配和战役管理工具。此处列出方向，不承诺发布日期或默认随系统分发。

## 反馈与许可

[腾讯文档反馈表](https://docs.qq.com/smartsheet/form/bcRABHWtnxwz%2Ft00i2h%2Fv97z9U?tab=t00i2h) · [GitHub Issues](https://github.com/w923239725/PF1-Reborn-v14/issues)。请只提交脱敏复现信息。

源码、样式、模板与原创界面资产采用 [GPL-3.0-or-later](LICENSE)。指定为开放游戏内容的机械数据采用 [OGL v1.0a](OGL-1.0a.txt)，含第 15 节版权声明、Product Identity 排除条款和 Paizo 社区使用政策声明。第三方依赖声明见系统与导出助手包内 `THIRD-PARTY.txt`。
