# PF1 Reborn 1.5.8 · 撤回与时间回执 / Undo and clock receipts

内部开发版。系统与导出助手同步升至 1.5.8，继续接受 1.5.7 及此前支持的迁移包。三个独立内容包不变。

- 撤回完成前再次核对结果不明的写入。若发现延迟到账，保留待核对记录，不误报为已撤回。GM 交接面板区分待核对、未执行和已撤回的步骤。
- 保存进度丢失确认时，不把尚未发出的下一步当成已发出。常驻商店订单在第一步之前发生冲突，玩家也能收到私密关闭回执。
- 跳时或撤回已获时钟确认后，即使随即开战或切换模式，仍正确记录本次结果。没有匹配凭据时仍须核对。

Internal build. System and exporter 1.5.8 retain support for 1.5.7 and earlier supported transfers. Companion packs are unchanged.

Rollback rechecks uncertain writes before closing. Delayed writes remain pending for GM review. Handoff distinguishes unverified, untouched and reversed steps. A lost progress acknowledgement does not implicate the next step. Players receive private closure receipts for standing orders cancelled before dispatch. Confirmed time changes retain their undo status even when combat starts or the clock mode changes immediately afterwards.
