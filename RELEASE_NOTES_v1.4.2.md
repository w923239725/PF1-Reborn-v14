# PF1 Reborn 1.4.2 · 批量前置检查 / Batch prerequisites

严控模式按整批修改后的专长判断资格。同批启用已满足条件的前置和后续专长可以通过；停用前置的同时启用后续专长会被拦截。清除启用字段或恢复默认值也会检查。只改名称和说明不会触发。需要特批的嵌入条目请逐项添加，不把物品凭据记在角色上。

撤级时在写入锁内重新读取批准状态，首次创建私账后再次核对助理权限。迁移包继续兼容 1.4.1 及此前支持的版本。

Strict mode now checks the final active feats in a batch. Clearing an enabled flag or restoring its default is checked too; renaming an item is not. Add an embedded item separately if it needs a GM exception. Undo reads current approvals inside the write lock. Private ledger access is checked again after creation. Supported migration packages through 1.4.1 remain readable.
