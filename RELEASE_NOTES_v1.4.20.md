# PF1 Reborn 1.4.20 · 地图和导入修正 / Map and import fixes

**地图和清场**：助理 GM 不能通过清空整组标记删除角色或棋子的形态备份。危害棋子沿用受限角色权限，不接受独立配置。新生成的遭遇宝箱记录每叠物品的初始数量；后来补进同一叠的物品需先取出，才能清场。旧批次仍按原有物品 ID 核对，无法追溯当时的数量。

**导入**：带负向等级的非链接棋子优先使用自己的生命骰，无法确认时留给 GM 核对。空白法术抗力可由防御文字中的唯一明确值补足。个别防御需要手裁时，仍会保留其他可确认的减伤和能量防护。兼容 1.4.19 导入包。

**English:** Assistant GMs cannot erase form backups by clearing actor or token flags. Hazard tokens require restricted ownership and no independent overrides. New encounter chests track initial stack counts. Remove extra units before cleanup. Older batches still use item IDs only.

Drained unlinked tokens use their own hit dice when available; unknown values require review. A single explicit SR in defense text can fill a blank slot. Uncertain defenses no longer suppress other verified physical or energy defenses. Transfers from 1.4.19 remain readable.
