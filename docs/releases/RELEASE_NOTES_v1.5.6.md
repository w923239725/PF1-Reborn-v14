# PF1 Reborn 1.5.6 · 探索与撤回修复 / Exploration and undo fixes

内部开发版。系统和导出助手同步至 1.5.6，继续接受 1.5.5 和先前已支持的迁移包。三个独立模块无变更。

- 死亡角色请从生存面板复活。生命调整在写入前重查上限、权限和回合；流血中不会因手动改值误判稳定。
- 无消耗、无效果的操作不再挤占撤回位置。战外医疗术与战内共用净化规则，消耗、生命和已处理异常可一并撤回。
- 探索和职业资源申请不能跨遭遇使用。建卡只记录职业等级，职业池需添加对应职业条目；由 GM 在池旁撤回上次消耗。
- 扎营也检查未参加但会失去增益的角色。叙事跳时遇危险节点会停下，改用严格模式分段推进；时段覆盖随跳时解除，撤回会恢复光照。
- 手填技能遵守回合限制；修正检定名称、伤势适用范围、失敏战技、隐藏棋子档案权限及按环级查法术的排序。

Internal build. The system and exporter still accept 1.5.5 and earlier supported transfers. Companion packages are unchanged.

Use the survival panel to revive a dead character. Free actions without effects no longer block undo. Exploration Heal now clears supported ailments and reverses with its cost. A combat invalidates pending exploration and class-pool requests. Add the class item to use its pool and refund from the pool itself. Camp checks affected nonparticipants; risky skips require detailed settlement. Undoing a skip restores the scene override. Manual checks, hidden profiles, wound eligibility, missing flat-footed CMD and spell sorting now follow the same rules as their other entry points.
