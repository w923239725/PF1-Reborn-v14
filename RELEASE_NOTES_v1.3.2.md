# PF1 Reborn v1.3.2 · 发布说明 / Release notes

## 简体中文

系统面向 Foundry v14；配套在线助手仍只用于隔离的 Foundry 13.351 / PF1 11.11 副本。升级前请保留原资料，在空白测试世界预检。

- 新增 v9–v14 的 PF1 与跨系统合成世界回归。v9 灯光和棋子的小数位置对齐到最近的整像素；v9、v10 的本地相对媒体地址可使用旧式反斜杠。压缩包内部路径检查不变。旧日志的名称链接按原 ID 或同类型唯一名称重连。
- 文本表项忽略过时链接。导入器检查更多嵌入文档的版本，兼容数字楼层标识，不再把括号内的描述词误当作生物名。
- 导入只处理已支持的静态资料，不能还原源包缺少的资源、损坏的数据库或异系统规则。请完整保留 LevelDB 的 CURRENT、活动清单、表和日志。

## English

The system targets Foundry v14. The live exporter still requires a separate Foundry 13.351 / PF1 11.11 copy. Keep the source backup and preview in an empty test world.

- Synthetic PF1 and cross-system fixtures cover v9–v14. The v9 adapter rounds fractional light and token positions to the nearest pixel. Legacy v9/v10 document references support relative Windows-style media paths; ZIP entry checks remain strict. Legacy journal links resolve by document ID or an unambiguous name of the same type.
- Text table results ignore stale document links. The importer checks more embedded document versions, handles numeric level identifiers, and excludes parenthetical descriptors from primary NPC names.
- Imports do not reconstruct missing assets, incomplete databases or foreign game rules. Keep CURRENT, the active manifest, tables and logs together when copying a LevelDB snapshot.
