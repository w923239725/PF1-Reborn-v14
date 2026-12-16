# PF1 Reborn v1.3.1 · 发布说明 / Release notes

## 简体中文

主系统面向 Foundry v14。在线助手仍只用于隔离的 Foundry 13.351 / PF1 11.11 副本。离线世界与 Adventure 导入支持按 v9–v14 区分数据格式；其他系统只迁移团本资料，不转换战斗数值。请先备份，在空白测试世界预检。

- 重导时即使跳过父卡，也不会把外来物品追加到已匹配的合集副本。重新选择包或切换导入模式需要重新预检。
- 检查来源声明、嵌入文档、原生区域尺寸和楼层引用。混合地图缺图时优先补到初始层，不替换已有的楼层资源。明确标为文本的表项不再采纳旧链接。
- 损坏的生物合集会提示并跳过；其他候选和新建占位卡仍然可用。六角和无格图默认保留原网格，可按图选择改成 5 尺方格。
- 可读符合原格式的 v1.3.0 和历史 PF1 包。若旧包包含非法字段或混用来源，请从原备份重新转换，不要手改迁移包。

## English

The system targets Foundry v14. The live exporter still requires an isolated Foundry 13.351 / PF1 11.11 copy. Offline imports recognize v9–v14 worlds and Adventure packs. Cross-system imports transfer adventure assets, not combat rules. Back up first and preview in an empty world.

- Skipping a previously matched actor no longer lets foreign items modify the compendium copy. Changing packages or import modes requires a fresh preview.
- The importer checks declared and embedded sources, Region geometry and level references. Missing artwork falls back to the initial level without overwriting explicit assets. Text table results ignore stale links.
- A broken creature compendium no longer blocks other matches. Hex and gridless maps keep their grid unless the GM selects 5 ft squares.
- Valid v1.3.0 and historical PF1 packages remain readable. Reconvert inconsistent packages from the original backup instead of editing them.
