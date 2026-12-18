# PF1 Reborn 1.4.9 · 连续移动提醒 / Consecutive movement alerts

连续移出威胁格时，即使下一步先走完，或 GM 的确认先到，第一步的借机提醒也能按移动编号匹配。两边各保留最近 16 条、最长 8 秒。切换场景、换回合或删除战斗会清空待匹配记录。没有 GM 确认的私密战斗移动不提示，也不暂停棋子。

早操用独立副本保存最终完成状态。若保存结果不明确，仍以账本回读为准：未完成的批次按原流程退还，已经完成的批次不会因确认丢失而误退。

Consecutive manual moves and GM confirmations now match by movement ID in either order. Each local buffer holds at most 16 entries for up to eight seconds. Scene teardown, turn changes and combat deletion clear both buffers. A missing confirmation in a private combat log suppresses the notice without stopping movement.

Daily buffs now persist the final completed receipt as a separate copy. Recovery still checks the stored ledger before refunding an interrupted batch, so a lost acknowledgement does not reverse a completed one.
