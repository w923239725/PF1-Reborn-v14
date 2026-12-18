# PF1 Reborn 1.5.3 · 多包兼容 / Content pack compatibility

**中文**：系统与旧服导出助手升级至 1.5.3，继续读取 1.5.2 及此前支持的迁移包。APG 保持 1.0.0，最低系统版本仍为 1.5.2。没有改动书目数据或角色存档。

- 展示包不填施法动作时，沿用同一法术原包的动作，不再把直觉、迅捷等误当成标准动作。原包尚未登记时暂不提供该法术的施法定义。若展示包明确改写动作，只拒绝冲突的展示包，不阻止原包加载。
- 同一职业选项换了显示名，升级时仍能选择，且保留原有资格要求。停用展示包后恢复原名。
- 校验专长依赖时也检查替代施法资格。扩展不能通过授予标记冒充其他包或本包的职业选项。

**English**: System and legacy exporter 1.5.3 retain support for 1.5.2 and earlier supported transfers. APG remains 1.0.0, requiring system 1.5.2 or later. No book data or saved characters were changed.

- A presentation overlay that omits a spell’s action inherits it from the original pack. Casting definitions wait for the owner. An explicit action conflict rejects the overlay, not the owner, regardless of load order.
- Display overrides no longer hide class choices or remove the original eligibility checks. Unloading the overlay restores the original label.
- Dependency checks include alternative casting qualifications. Grants cannot impersonate another pack’s identifiers or registered options in the same pack.
