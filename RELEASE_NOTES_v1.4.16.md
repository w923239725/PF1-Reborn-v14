# PF1 Reborn 1.4.16 · Combat defenses / 战斗防御修正

**GM**：非链接棋子重新链接、清除单独设置或改用原型数据时，系统会重新核对实际防御变化和指定 GM 身份。删除或换掉棋子后，请重新预览；若已开始写账，请先用战斗记录检查未完成操作。

- 需要攻击骰的法术和自制能力也计算制裁、宿敌和自定义目标修正。制裁首击随结算撤回，失手、镜影和法抗挡下不消耗。宿敌与即时宿敌不重复叠加。破敌必须绑定具体攻击方案。
- 自己施放的法术不会被自己的法术抗力挡住。类法术能力计入战斗负向等级和防死结界；魔杖等物品不借用使用者的穿透专长。
- 自然 1 不再因近失打碎镜像。制裁偏斜加值也影响战技防御；免费摔绊的隐蔽骰由指定 GM 在同次操作中投出。无方案攻击也按有效强化检查新旧减伤。
- 无可见目标仍可清除已有标记。战外敏感拆解只在当前 GM 客户端显示，不保存进聊天正文。伤害明细按易伤、吸收、抗力排序。

**GM:** Re-linking a token or removing a local override now checks the resulting inherited defenses. Reopen a preview after replacing a token. Attack-roll spells and custom abilities honor target bonuses; bane requires its bound profile. Natural ones leave images intact, personal SR is skipped, and free-trip concealment is resolved by the designated GM. Sensitive out-of-combat details are session-local. The exporter accepts 1.4.15 data; legacy field mappings are unchanged.
