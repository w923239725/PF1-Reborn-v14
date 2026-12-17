# PF1 Reborn 1.4.24 · 译文清理与拖放 / Translation cleanup and drops

**译文清理**：读不到某个角色时，系统会记录警告、跳过该角色并继续清理其他角色的非公开译文。写入冲突时逐步延长等待时间，连续 8 次冲突后暂停并警告；下一次相关变更会重新检查。

**角色卡拖放**：扩展条目必须来自当前有效来源，且所有能查看角色卡的人都能读取该来源。已让位、来源不符或仅 GM 可读的条目不会被复制到玩家卡上。只有书目限制、没有权限问题时，仍可由指定 GM 特批。兼容 1.4.23 迁移包。

**English:** One unreadable actor no longer interrupts the rest of translation cleanup. Repeated write conflicts back off and pause after eight attempts until the next relevant change. Drops require a matching active source readable by all sheet observers. GM exceptions remain available for policy restrictions, not missing permissions. Version 1.4.23 transfers remain supported.
