# PF1 Reborn 1.5.4 · 内容包加载与显示 / Pack loading and display

**中文**：系统与导出助手升至 1.5.4，保留 1.5.3 及此前支持的迁移包。APG 仍为 1.0.0，最低系统版本 1.5.2；无需重建角色或改动合集。

- 如果展示包依赖的原法术尚未加载或已注销，其他包中可用的同名法术不再消失。先到的展示包若与原包的类型、法表绑定或动作冲突，只拒绝冲突包。
- 升级向导可以按覆写后的中英文名检索职业选项，保存的仍是原包的能力和来源。注销后恢复原名，旧展示记录失效。
- 普通扩展专长只改名字时，仍检查可读且已启用的原包前置。覆写包明确声明新前置时，按新声明检查。

**English**: System and exporter 1.5.4 retain support for 1.5.3 and previously supported transfers. APG stays at 1.0.0, requiring system 1.5.2 or later. No character or compendium rebuild is needed.

- A pending overlay no longer hides another pack’s usable spell of the same name. Conflicting types, spell bindings or actions disqualify the overlay, not the original pack.
- The advancement wizard displays and searches both localized labels from the overlay while saving the original option and source. Removing the overlay restores the original labels and invalidates stale views.
- Renaming an extension feat preserves its accessible, enabled owner’s prerequisites unless the overlay explicitly supplies its own.
