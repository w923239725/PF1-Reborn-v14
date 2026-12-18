# PF1 Reborn 1.5.7 · 并发与时间修复 / Concurrent updates and time

内部开发版。系统和导出助手升至 1.5.7，继续接受 1.5.6 及此前支持的迁移包。三个独立内容包无变更。

- 多人同时改生命时，尚未开始的操作会释放预约。治疗中断只退还已确认的消耗，不会把队友刚改的生命写回旧值。无法确认是否写入时仍须核账。
- 叙事跳时也检查其他场景的独立棋子。阵亡者遗留的计时与豁免不再阻止生者赶路、扎营。流血时不能同时标记为稳定。
- 纯切时段后，即使世界时间由其他方式推进，下次叙事跳时仍能接管原光照覆盖；保留场景锁与手动修改。开战打断跳时会尝试恢复本次已写入的光照。
- 遭遇切换时区分新旧申请，避免写入失败后误拒新单。修正热门法术并列时的环级排序。

Internal build. System and exporter 1.5.7 retain support for 1.5.6 and earlier supported transfers. Content modules are unchanged.

Unstarted edits release their reservations. Interrupted healing rolls back only verified changes; uncertain writes still require reconciliation. Narrative time checks unlinked tokens across scenes, skips dead characters and respects lighting locks and external edits. Bleeding clears stability. Encounter transitions distinguish older requests from fresh ones even when saving fails. Favorite spells now break ties using ranked spell levels.
