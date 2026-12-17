# PF1 Reborn 1.4.19 · Core actor fixes / 原生角色修正

**地图与撤回**：危害棋子必须隐藏，宝箱不能借棋子改成商店。新施加的链接变形在角色上也保存原图；删除唯一棋子或清场后可恢复，手工换图时停止而不覆盖。战外撤回危害会恢复棋子对原型生命和临时生命的继承。宝箱余额有变或分赃尚未撤回时，先处理账目再清场。旧批次若没有余额快照，非空钱袋会阻止自动清场。

**随从与工具**：战斗中暂停旧伙伴绑定与同步。有效等级不足时不再把动物伙伴降到一级。魔宠支持带空格和中文的技能分支。危害试算前请先保存，零环魔法装置按半环计价。

**导入**：未鉴定物品只在核对报告中留通用占位，不自动进入库存。缺少生命骰的负向等级 NPC 请手工核对。防御按项合并，法术抗力定值冲突会提示；普通毒病特性不再当作已患状态，每单位时间发作多次的频率交给 GM。仍可读取 1.4.18 数据；导入前请备份，已丢失的旧图片或未记录的继承关系无法追溯。

**English:** Hazard tokens stay hidden and loot stays loot. New linked forms retain a portrait backup on the actor. Out-of-combat hazard undo restores inherited HP and temporary HP. Resolve outstanding distributions and wallet changes before clearing encounters; older chests without a wallet snapshot must be empty.

Legacy companion changes pause in combat. Ineligible companions no longer drop to level one. Familiar skills accept spaces and localized branches. Save trap edits before calculating; cantrip devices cost half a spell level.

Unidentified items are review-only placeholders. Verify unknown hit dice and conflicting SR values. Defense sources now complement each other. Ordinary poison and disease traits do not inflict conditions; multiple occurrences per unit require manual review. Back up before importing. Earlier transfers remain readable, but missing historical artwork and inheritance records cannot be reconstructed.
