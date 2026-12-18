# PF1 Reborn 1.5.14 · 重连对账与派生修正 / Reconnection and derived statistics

内部修订版。系统和导出助手升级到 1.5.14，继续接受 1.5.13 及此前支持的迁移包。三个独立内容模块不变。

- 攻击结算记录本次选中的弹药堆，重连后核对私密卡片和库存流水，不再根据新的偏好扣另一堆。跨交易退弹要求专用凭证；旧卡没有堆标识时不猜测补扣。加速后的多目标全力攻击先查余弹再分配目标。
- 升级按新等级复算受伤条件并核对保存后的生命上限。如果保持原缺血量会让条件反复开关，升级前会提示 GM 处理，不自动补血。
- 拾回、添加和受赠按操作后的背包算力量与负重。密封职业和技能不提供资源或阶数。静态修正和临时效果按具体防御、豁免、攻击或技能取同类最高值，减值照常扣除。
- 创建空白条目不能夹带受保护标记。原始资料仍处于密封状态时，不能靠修改装备绕开鉴定。

Internal build. System and exporter retain support for 1.5.13 and earlier supported imports. Companion packs are unchanged.

Attack receipts pin the selected ammunition stack and reconcile after reconnect. Refunds across intervening trades require an explicit ammo record. Hasted attacks check stock before assigning targets. Advancement checks the projected and saved HP caps and stops for a GM ruling if the injury condition cannot stabilize. Carrying checks use the resulting inventory. Sealed classes and skills grant no resources or ranks. Static and temporary bonuses compete per defense, save, attack or skill; penalties still apply. Protected flags and original identification data are checked before item creation or edits.

[复验记录 / Verification](../archive/p18.5c-pickers-itemsheets-acceptance.md)
