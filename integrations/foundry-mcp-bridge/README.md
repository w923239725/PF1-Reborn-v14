# PF1 Reborn · Foundry MCP Bridge 0.8.4

这是独立的 Foundry 端适配。安装器只针对经核对的 0.8.4 构建，检查 manifest 身份、版本、入口和相关发行文件的 SHA-256。它不替换或改写 Node MCP server，不改模块源码、世界数据或 PF1 Reborn 系统文件，也不重新分发上游文件。

## 在隔离副本安装和恢复

P10 可从已核验的 0.16.0、0.16.1–0.17.1、0.18.0、0.18.1 适配文件升级。`check` 显示 `upgrade available` 时可按下列流程升级，原始查询备份保持不变。未知改动仍拒绝覆盖。请同时更新系统和适配文件：来源筛选依赖支持 P10 的 `api.v1.searchCatalog`，不支持时不回退到旧检索。`search-compendium` 仍只委托一次系统查询；路由返回的包装对象递归冻结。

只对隔离副本操作。安装或恢复时退出该副本的 Foundry 客户端，且不要同时运行插件更新或其他安装器。使用 Node.js 24，从本仓库根目录执行：

```bash
bridge='/absolute/path/to/isolated/Data/modules/foundry-mcp-bridge'
node integrations/foundry-mcp-bridge/install.mjs check "$bridge"
node integrations/foundry-mcp-bridge/install.mjs install "$bridge"
node integrations/foundry-mcp-bridge/install.mjs check "$bridge"
# 回滚（回滚后需要重新载入客户端）
node integrations/foundry-mcp-bridge/install.mjs restore "$bridge"
```

`check` 只读，正常状态为 `pristine` 或 `installed`。`install` 保留 `dist/queries.js.pf1-reborn-0.8.4-original`，放置 `dist/pf1-reborn-adapter.mjs`，再原子替换 `dist/queries.js`。重复执行不叠加补丁。`restore` 核对备份后原子还原查询文件、移除适配文件，保留原始备份。中断后若出现 `original queries with staged adapter` 或 `patched queries missing adapter`，可重新执行 `install` 或 `restore`。若进程异常退出遗留 `dist/.pf1-reborn-install.lock`，先确认没有安装器正在执行，再移除该空目录并重新检查。签名不符时不要强制覆盖；恢复精确的受信 0.8.4 副本，或重新核对并制作适配。

## 路由与边界

原桥的连接、GM 鉴权、Foundry 状态检查及响应包络不变；六条路由只在 `game.system.id === "pf1-reborn"` 时走 `game.system.api.v1`，接口不可用时返回错误，不回退到其他系统的读写逻辑。其他系统及其他路由不受补丁影响。保留桥接启用开关和原审计机制；`use-item` 还要求启用 **Allow Write Operations**，调用申请前先提交审计记录，之后记录排队结果。桥原有审计写入是异步的，不等于 GM 已确认或执行。

| 工具 | PF1 Reborn 行为 |
|---|---|
| `get-character` | 世界 Actor 的 ID 或不区分大小写的精确名称；也接受 `Scene.x.Token.y`。Token 使用自己的摘要和 `spellbook.slots`，不会读取原型以填补字段。 |
| `search-character-items` | 使用摘要中的物品、别名、内容 ID、描述及公开状态。`type:gear` 查全部装备，另可用 `weapon/armor/shield/accessory/magic`。类别仅支持 `cantrip`、`equipped`、`carried`（有明确的未装备标记）。 |
| `get-character-entity` | 使用嵌入物品 ID、精确名称、内容 ID、别名或返回的 `condition:…` ID；不读取原始动作或效果。名称或别名有歧义时要求 ID。用保留键 `pf1-reborn:summary` 读取 `system.pf1Reborn` 全量只读摘要，兼容世界 Actor 和 `Scene.x.Token.y`，不创建真实物品。 |
| `list-creatures-by-criteria` | 将条件交给系统 catalog，合并世界 NPC、可见 Token 和合集 NPC。支持体型、种类、CR（小数或范围）、确切等级、法术标志、特征、`sourceBook` / `sourcePack` 和数量限制。不走旧增强索引，也不做名称猜测。 |
| `search-compendium` | 只查合集；不指定 `packType` 时包含全部系统支持类型。`Actor` 查 `npc`、`character`；`Item` 查 `gear`、`spell`、`feat`、`buff`、`race`、`class`、`skill`、`trait`。示例：`wizard:3`、`book:wizard level:3 fireball`、`gear:magic 防护戒指`、`gear:shield 重钢盾`。`gear:all` 查所有装备，`gear:gear` 仅查普通物资；另支持 `gear:weapon`、`gear:armor`、`gear:accessory`。按子类筛选再截断，不与法术条件混用。 |
| `use-item` | 只调用系统既有 `requestItemUse` 守卫；受理后返回 `status: "pending"` 和 `requestId`，系统拒绝则报错。查询返回的治理状态不是授权凭据。目标可用行动场景中的 Token ID、精确名、同场景 Token UUID 或无歧义的 `self`；隐藏、找不到、重复或有歧义的目标报错。桥将场景内 Token ID 交给系统。Node 0.8.4 自动设置的 `consume: true` / `skipDialog: true` 不改变确认或消耗规则，不支持指定升环或强制不消耗。 |

**存量物品也要区分入口。** 原生角色卡不因新禁令自动删除或停用已有条目；MCP `use-item` 调用的 `requestItemUse()` 对禁用、来源关闭或缺包的物品（包括所引用的特技法术、配方法术）不予排队。能检索到不等于能代办。申请时和 GM 确认后均复核，待确认时新增禁令会在投骰或消耗前中止。需特例使用时请由 GM 在原生角色卡处理。

未传目标时，申请会列出 GM 当前地图选择；批准时应与所示目标一致。首次批准允许投骰和预览，不是同意扣账。即使世界选择全自动，MCP 的特技、类法术与法术仍需 GM 在待审卡或最终确认窗中明确应用；消耗品沿用原生消耗确认。直接从游戏内发动仍遵守世界设置。

桥只在解析身份时查看 Foundry 的 ID、名称和 Token 可见性元数据，不读取 Actor/Item 的原始 `system`、flags 或活文档数据。当前 GM 的可见性由系统公开接口判定；桥的 GM 权限不能用于代查并转发给普通玩家。

## 来源筛选与治理状态

`sourceBook` 是书目 ID，`sourcePack` 是内容包 ID，不是结果的 Foundry 合集 `pack` 或位置 `source`。桥将 ID 规范为小写并与其他条件一起交给 `api.v1.searchCatalog`，由系统负责匹配和权限校验。Node 0.8.4 的 `search-compendium` 推荐使用 `query` 限定词；直接调用桥路由也可用结构化 `filters: { sourceBook: "apg", sourcePack: "pf1-reborn-core" }`，此时可省略关键词。直接调用生物列表路由时，这两个条件与其他筛选放在同一级。

- `sourceBook:apg sourcePack:pf1-reborn-core`：不写关键词，按书目和内容包查询合集。
- `sourceBook:apg book:wizard level:0 light`：`sourceBook:` 限书目，`book:` 仍限施法职业，可同时使用。
- `gear:shield sourcePack:pf1-reborn-core`：只筛该内容包的盾牌，不触发法术筛选。
- `gear:gear sourcePack:pf1-reborn-sample-pack`：安装样板后只返回「云缝挎包」，旧扩展未声明装备子类时也按 `gear` 匹配。
- `sourceBook:`、`sourcePack:pf1/reborn` 或 `sourceBook:apg sourceBook:crb`：空值、无效 ID 和冲突条件在查询前报错。结构化与查询词指定不同的同一条件也报错。

目录、Actor/Token 摘要及其物品条目透传系统提供的 `sourceBook: { id, en, cn }`、`sourcePack`、`sourcePage`、`contentId`、`availability`（`allowed` / `book_disabled` / `banned`）、`reason`、`missingSource`；旧条目未提供的字段不补默认值。`get-character` 在角色和 `items[]` 条目上返回这些字段，条目 `system` 也保留这些字段。完整摘要仍可通过 `get-character-entity` 的 `pf1-reborn:summary` 读取。桥不根据这些字段重新判定可用性，也不把 `allowed` 用作写授权。

## Node 0.8.4 兼容性与验收

`search-compendium` 的 Node 精简结果会丢掉新增字段。适配器另在 `system.description.value` 开头保留 `[availability=banned; reason=…]` 等标记，供精简客户端阅读。原生 `searchCatalog` 仍返回独立字段和原摘要，绝不将前缀写回合集。

- 传输仍为 `mcp-response.data = {success, data}`（异常时为 `{success: false, error}`）。合集查询返回数组；生物查询为 `{response: {creatures, searchSummary}}`；实体详情保留 `{success, entityType, entity}`。
- Node 将 PF1 Reborn 归为 `other`，套用其原有展示格式。它会保留角色 HP、普通 AC、嵌入物品 ID 及法术位；不会展示桥返回的所有摘要字段，例如接触/措手不及 AC。生物的真实来源、治理状态、UUID、CR、特征等在 `searchSummary.pf1Reborn`，因为 Node 0.8.4 会丢弃单条生物的部分自定义字段。Token 的 `id` 是可复用的完整 UUID。Node 本身的旧工具描述和过滤 schema 不变；合集职业/环级及来源条件应写入 `query`，不能依赖 Node 透传新过滤字段。
- 本地检验：`npm test -- tests/mcp-adapter.test.mjs`。隔离部署后，确认安装检查结果为 `installed`，以 GM 检查六条工具的包络与结果；用未安装系统验证原路由，用非 GM 和禁写状态验证无法排队。确认一条请求只产生待审项，取消后不消耗、不投骰、不改目标；再验证回滚后安装检查为 `pristine`。
