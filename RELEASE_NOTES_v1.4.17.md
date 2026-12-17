# PF1 Reborn 1.4.17 · 防御权限与撤销 / Defense permissions and undo

- 整块替换或删除角色数据时，即使只填写生命值，也会检查防御、资源许可与建卡前置条件。显式写入空防御对象 `null` 会被拒绝；旧卡缺少该字段仍可读取。
- 战外物理伤害为零时，聊天正文不再显示减伤的突破条件。指定 GM 仍能在本机查看明细。
- 同一会话内，删除非链接棋子后，即便用相同编号和记录重建，也不能把旧伤害撤回到新棋子上。重新载入后仍按原有持久记录核对。

Whole-system updates now go through the same defense, content and prerequisite checks as individual edits. Explicit null defenses are invalid. Zero-damage reports keep DR requirements out of chat. During the current session, undo checks the original unlinked token instance as well as its receipts. Import compatibility includes 1.4.16; field mappings are unchanged.
