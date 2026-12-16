# P4–P5 外接工具兼容表与接口 v1

P4 基准为 PF1 Reborn 0.8.0，P5 复核版本为 0.9.0，核心均为 Foundry 14.360。**已实测的是原生功能和连接接口，不是未安装的第三方插件。** 未取得可验证的 v14 版本时标为「待第三方 v14 发布实测」，不推断插件是否已发布。旧端安装情况与计时见[对标报告](p5-comparison.md)。

| 对象 | 版本及证据 | 入口、关闭办法与退路 |
|---|---|---|
| SBC | 原生 0.9.0，双端四类样本；旧插件未装，待对标 | `sbc` 世界开关。关后保留现有 NPC 和手填卡，不改任何已导入数据。 |
| Roll Bonuses、Buff Distributor | 原生规则、效果来源和 Region；插件未装，待对标 | 不读取外部脚本。使用原生白名单规则、状态和手动裁决。 |
| Babele | 原生中英与导入转换；插件未装，待对标 | 演练未装 Babele；SBC 同时识别冻结中英文名和已导入的中文别名。 |
| 原生商店、工坊、分赃 | 系统 0.8.0，双端零模块实测 | 世界 `economy`、`crafting` 独立开关。关闭冻结写入、保留流水和成品，恢复前重启对应域。 |
| Token Action HUD | 外部版未装，待第三方 v14 发布实测；五接口已实测 | `externalHUD` 控制查询和申请。`nativeHUD` 可单独关闭，角色卡仍可用。由适配器消费 API，不修改第三方核心。 |
| Item Piles | 外部版未装，待第三方 v14 发布实测；独占切换已实测 | 原生默认唯一记账方。接管前完成或恢复原生交易，再开启 `externalTrade`。外部自行写账，原生只报价、不写入、不撤销其交易。外部失效时先停外部并核对未决交易，再关闭独占开关。**不自动重投旧请求**。 |
| Dice So Nice | 未装，待第三方 v14 发布实测；原生 Roll 复制与模拟回归 | 聊天骰由原生消息及插件自行处理，不再调用第二次。开启 `diceBridge` 后，未发聊天的 GM 骰仅在有可用模块及 `showForRoll` 时用已求值副本在本地演出；禁同步、仅 GM、无重投。关闭退回普通骰。 |
| Tokenizer | 未装，待第三方 v14 发布实测；头像路径已实测 | `portraitBridge` 提供标准 `img` 与 `prototypeToken.texture.src`，不代改其他角色或同步既有独立棋子。无模块用原生选择器。 |
| Force Client Controls | 未装，待第三方 v14 发布实测；设置清单已实测 | 消费 `preferences`，不把个人偏好当权限；不提供代写其他用户设置接口。 |
| Sequencer、Automated Animations、镜头跟随 | 未装，待第三方 v14 发布实测；双端故障注入、模拟七事件 | `fx`、`camera` 分开；`lifecycle` 可关闭本机全部系统通知。无监听时不需要占位模块。 |
| Socketlib | 未依赖，待第三方 v14 发布实测 | 当前由原生 ChatMessage 作者、所有权和指定 GM 审批。传输层不能授予权限。 |
| PopOut! | 插件未装，待对标；v14 原生独立窗口见下 | 从角色卡菜单分离或合回。若宿主拦截弹窗，用原站内卡；不依赖插件。 |

### P5 独立窗口证据

1. 本机侧栏 WebKit 显示 `Detach Window`，实际点击返回弹窗拦截提示，卡仍在主文档，未当成功。改用本机 Playwright Chromium 159 的普通 PC，点「窗口菜单 → Detach Window」，生成 `/detached/index.html`，卡片所属文档不同于主页面。
2. 子窗 HP 输入框可获得焦点，保存锦葵 10→9，GM 在另一客户端读到 9。子窗点检索，**查询弹窗在主窗口**，检索未授权的 Copper Finch 返回无结果。别在子窗等第二个弹窗；未承诺操作系统级自动抢焦点。
3. 主页面取真实原生法术拖放数据，向子窗卡片派发浏览器 `DataTransfer` / `drop`。事件被接收，魔法飞弹入卡，嵌入物 1→2，GM 同步。此为跨文档放下事件，并非物理鼠标跨屏拖动。移除测试条目、保存 HP 10、合回，卡的所属文档回到主页面，GM 读回 10 和 1 件物品。物理跨屏、跨浏览器拖放和富文本未验；不支持时先合回操作。

## 调用约定

在 Foundry `ready` 后读取 `game.system.api.v1`，先核对 `version === 1`。ID 是当前世界真实文档 ID，不是名称。下列返回对象只读，不传可编辑的 Document。查询不落账，动作执行仍走原生权限和确认。

| 方法 | 用途 |
|---|---|
| `listActions(tokenId)` | 当前可见、可控制、轮到的棋子。返回 `kind, label, enabled, stamp`；复杂动作由 GM 菜单选择。 |
| `previewAction(tokenId, kind)` | 取得当前动作及版本戳。不投骰、不改动作。 |
| `requestAction(tokenId, kind, stamp)` | 异步请求；玩家产生待审卡，GM 也需确认。完成请求不表示已获批。旧版本戳、越权及不可用动作会被拒。 |
| `queryModifiers(tokenId)` | 当前行动者的战斗修正副本，含 `stat, type, value, filter, energy`，不带秘密来源、目标防御、余额或原始暗骰。 |
| `quoteTransfer({shop,buyer,item,quantity})` | 只读商店报价，`item` 为店内嵌入物 ID，`price` 为铜币总额；含 `stock, name, revision`。无任意文档写入口。 |
| `await game.system.api.v1.quoteVirtualShop({shop,buyer,key,action,quantity})` | 虚拟城镇单项只读报价。`shop`、`buyer` 为世界角色 ID；`action` 为 `buy`、`probe` 或 `sell`。购买/询货用目录键（如 `gear-backpack`）、`world:<物品ID>` 特供键或 `种类:职业:法术ID`；出售用背包物品 ID。数量为正整数，询货、魔杖限 1。返回冻结的请求字段及 `name, unit, price, cycle, revision, readOnly`，金额为铜币，询货报价不掷骰、不扣款。操作与现状不符、越权、禁用或超过限额时拒绝；原生经济停用或外部接管仍可只读估价。报价不是授权或预留。 |
| `portrait(actorId)` | 仅允许读取可见、本人有所有权的角色头像与原型纹理路径。 |

### P15.5 展现与隐私

1.4.8 起，鉴定申请不携带骰子或技能。指定 GM 独立检定，受限凭据绑定原物品、角色及游戏日。多方案攻击使用本批首击实际执行的方案，不回退到另一个已激活方案。

结算卡保持私有；公开施法或远程攻击只投影可见来源的反应提示，不传原卡内容。玩家角色的借机消耗只提供计数所需的参战者标识与周期，不带对手或结果。存在私有战斗记录时，自由移动需将本机观察到的移动编号与指定 GM 确认的 `visibleMove` 匹配；没有确认就不提示，移动本身不等待。

1.4.9 起，按 `updateCombat` **本次更新**携带的编号匹配，不回读可能已被下一步覆盖的标志。玩家端的移动与确认各缓存最近 16 条，最多 8 秒；配对后重新检查权限、可见性和借机次数。同一编号不会重复提醒。切图、换回合、删除战斗或切换提醒档位都会清空缓存。不增加共享历史或额外广播。

`actionResolved` 可带冻结的 `fxPreset`：`style` 取 `slash/thrust/arrow/beam/burst/aura`，`none` 不发送；`color` 取 `gold/crimson/azure/emerald/violet/frost/flame`，可选 `asset` 只接受 `jb2a.` 开头的点分段键（字母、数字、下划线、连字符），不接收路径、URL 或代码。已启用 Sequencer 且存在键时尝试本地播放；不下载素材，不用特效消息广播私密战果。`movementPaused` 为保留兼容的威胁通知名，不再意味着有人等待弹窗。

`getActorSummary` / `getTokenSummary` 的未鉴定装备条目只含 `id/type/identified:false/name/weight`，其中 `name` 是外观名。插件不得用物品 ID 反查 GM 账本。`hudRangeRing` 默认开、`fantasyCursor` 默认关、`reactionAlert` 为 `off/highlight/banner`，默认 `highlight`。三项可跨世界同步；预设队列和排序包含世界内 ID，不同步。

### 参考桥接

```js
Hooks.once("ready", () => {
  const api = game.system.api?.v1;
  if (api?.version !== 1) return;
  const stopFX = api.subscribe("fx", e => {
    if (e.stage === "actionResolved") console.info(e.contentId, e.targets);
  });
  const stopCamera = api.subscribe("camera", e => {
    if (e.stage === "turnChanged" && e.source) console.info("Focus", e.scene, e.source);
  });
  // 插件关闭时调用 stopFX() 和 stopCamera()。
});
```

桥接消费 `pf1-reborn.actionDeclared`、`actionRolled`、`actionResolved`、`actionUndone`、`effectChanged`、`turnChanged`、`movementPaused`（均带同一命名空间）。载荷含 `version, stage, actionId, contentId, scene, source, targets, visibility, blind, change`；按情况提供命中、重击、法抗、豁免、治疗和伤害分量。事件仅在本地投递，不会把 GM 的战斗收据广播给玩家。桥接不转交暗骰；公开结果按观察权限裁剪，私聊仅参与者，隐藏或跨场景对象不发。监听器没有否决权，返回的 Promise 不被结算等待。监听端按动作 ID、阶段、目标和变更去重。不可在通知中再次申请扣款或结算。

## 设置范围

`game.system.api.v1.preferences` 列出可配置开关、范围与默认值。以下是完整范围说明：

P6-A 追加 `flow`（客户端枚举 `manual` / `assisted` / `auto`，默认 `assisted`）。原 11 项仍是布尔开关，读取方不要把所有 `initial` 都当布尔值。`flow` 只影响原生入口，不授权外接调用者跳过复核。世界时间、跳时审计、计时效果、指定 GM、战斗与交易流水、召唤登记、迁移账本以及回滚快照不属于可同步配置。同步规则见 [P6-A](p6a-acceptance.md)。

- **世界**：`sbc`、`crafting`、`economy` 默认开，`externalTrade` 默认关；`labGM` 为指定 GM 身份，不是可强推的客户端偏好。`house`、`summons`、`translations`、`migrationPacks` 为内部世界数据，不通过偏好接口输出。
- **客户端**：`lifecycle`、`fx`、`nativeHUD`、`externalHUD`、`portraitBridge` 默认开；`camera`、`diceBridge` 默认关。设置改变后按 Foundry 提示刷新。关闭原生栏不会关闭轮次追踪。

P5 在隔离世界中关闭上述全部 11 个布尔开关，双方重载。指定 GM 看不到导入按钮，霜叶角色卡仍能列出 8 个回合操作，玩家从卡上申请固定 2 点伤害，GM 确认后独立 NPC 19→17，撤回 19，原型不变。已制成装备和既有卡保留。开关恢复默认。另验正在确认时关闭 SBC 不创建。`externalTrade` 开启的相反路径见 P4。

**不要把按需操作当作独立总开关。** 角色成长、休息、全局检索、迁移向导按按钮使用；战斗追踪按遭遇启停。基础数据、权限、推导、原生表单和撤销常驻。上述清单不承诺每个子功能都有全局禁用项，也不代表 11 项所有排列组合都测过。
