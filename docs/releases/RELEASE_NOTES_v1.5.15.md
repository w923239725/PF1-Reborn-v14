# PF1 Reborn 1.5.15 · 升级与战斗修正 / Advancement and combat corrections

内部补丁。系统和导出助手继续接受 1.5.14 及此前支持的迁移包，三个独立模块保持原版。

- 升级时若无法同时满足受伤规则和原缺血量，向导保留草稿并提示 GM，不写入角色或消耗申请。技能预览使用新等级。
- 弹药对账在写入前因忙碌超时，可在下次同步补核。已经发出的写入不自动重试。
- 武器增强对命中与伤害分别取高。通用近战和远程命中保留角色自身的增强，不受所选武器影响。临时魔化即使命中净增为零，仍能克服魔法减伤。固定值覆盖的修正不再抵扣临时加值，神导术按实际检定去重。
- 严格负重下，力量未填也能接收零重且不改变力量的普通物品。独立世界物品也不能夹带受保护的标记。

Internal patch. Imports from 1.5.14 and earlier supported releases remain compatible. Companion modules are unchanged.

The advancement wizard keeps drafts open on unresolved HP conditions and previews skills at the new level. Ammunition checks that time out before dispatch can resume on a later sync. Dispatched writes are not retried. Weapon enhancements use separate attack and damage baselines; an applicable temporary enchantment still qualifies against magic DR. Generic melee and ranged rolls retain the character’s own bonuses independently of the selected weapon. Overridden changes no longer suppress buffs, and Guidance uses the actual check target. Strict carrying rules allow inert weightless items without a Strength score. Protected flags also apply to world gear.

[复验记录 / Verification](../archive/p18.5c-pickers-itemsheets-acceptance.md)
