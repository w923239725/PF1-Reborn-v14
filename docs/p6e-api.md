# Reborn v1 · 规则扩展与只读摘要

入口 `game.system.api.v1`，`version === 1`。原 HUD、交易、生命周期接口保持不变。以下接口在 `ready` 后调用。

v1.1.0 新增独立内容注册与按来源查询，详见[内容清单、注销句柄和治理状态](p7a-content-contract.md#p10--可插拔内容)。它与指定 GM 的规则加值注册是两个不同接口。

## 给外部助手

```js
const api = game.system.api.v1;
const actorId = game.user.character?.id;
if (actorId) {
  const panel = api.getActorSummary(actorId);
  const books = api.getSpellbookSummary(actorId);
  console.log(panel.name, panel.ac, panel.size, books.slots);
}
```

两个同步方法只接受当前世界的角色 ID，不是 UUID、名字或独立 Token ID。每次按**实际调用客户端的当前用户**重新检查可见性和至少观察者权限。不允许在 GM 端冒充普通玩家查询后把结果转发出去。桥如果连接 GM，得到的是 GM 视角；桥的调用者鉴权、转发对象和用户授权仍由桥负责。这里提供系统 API，不向第三方插件注入新的网络端点。

- `getActorSummary`：`hp`、`ac`、`saves`、`bab/cmb/cmd`、`initiative`、`speed`、`attack`、`damage`、`dr/bypass/energy/sr`、`size`、`skills`、`profiles`、`inCombat`、`conditions` 和 `modifiers`。`profiles` 是各方案的配置；`damage` 是当前方案派生骰。面板值已包含实际体型，条件修正另列，不能把所有修正无条件再加一次；未指定敌人不推测夹击或宿敌。战斗状态只取唯一的当前关联参战者，不合并原型名下独立 NPC 的私账。
- `getSpellbookSummary`：`slots` 按职业与环级返回 `capacity`、`remaining`、`restrictedRemaining`、`known`、`prepared`、`atWill`。已知与准备是数量。零环 `remaining` 为 `null`，以 `atWill` 区分是否可反复施放。专用位与通用位分列。
- 返回值脱离文档且逐层冻结。没有 Actor 引用、钱包、私聊、投骰、收据、GM 覆写理由、消耗流水或未过滤原始 flags。无权、秘密、隐藏、未知或无法安全确定返回范围时抛 `Unavailable`，不透露对象是否存在。授权后发现损坏数据可报 `Invalid`，不要猜值。快照不会随下一次写入自动改变；权限可能改变，不要在用户间共享缓存。

## 给模块和世界宏

注册只在指定 GM 的当前客户端有效。示例把同名不同来源的加值取高，再用等级决定另一项。直接在宏中调用时应由宏保存注销句柄；模块在卸载时调用。

```js
const api = game.system.api.v1;
const removeType = api.registerBonusType("example:focus", "highest");
const removeRules = api.registerRuleProvider("example:discipline", {
  // actorId: "一个真实的16位角色ID", // 省略表示所有适用角色
  modifiers: [
    {stat: "attack", type: "example:focus", value: 2},
    {stat: "attack", type: "example:focus", value: 4, when: "wounded"},
    {stat: "damage", type: "example:focus", value: {read: "level", per: 4, add: 0}}
  ]
});
// 在停用时执行：
removeRules();
removeType();
```

名称为小写 `namespace:key`，每段以字母开头，后续可用数字和连字符，最长 48 字符。保留 `core` 和 `pf1-reborn`。不覆盖同名注册。`highest` 正加值取最高，`sum` 按来源叠加；负值沿用系统惩罚规则。注销类型会一起移除依赖它的提供器，重复注销没有副作用。注册表不写入世界，重载后须由模块重新注册。已打开待审卡不会偷偷套用新规则，规则变化后需重开。

| 允许项 | 值 |
|---|---|
| `stat` | `attack`、`damage`、`ac`、`save`、`ref`、`skill`、`speed`、`perception` |
| `type` | 已注册类型，或 `luck`、`dodge`、`untyped`、`competence`、`morale`、`enhancement` |
| `when` | `always`（默认）、`wounded`、`bloodied`（半血及以下）、`armored` |
| `value` | -100 至 100 的整数；或从正式角色读取 `level`、`bab`、六维调整值之一，除以 `per`（1–20，默认 1）向下取整再加 `add`。没有正式数据时跳过该公式。 |

每类最多 128 个注册，每个提供器最多 32 项。**提供器是声明式数据，不是任意 JS 回调。** 注册时检查字段、范围和类型，复制输入，不接受函数、访问器、Promise 或脚本文本。按名称排序，同步求值；异常只丢弃该提供器本次输出并记录警告。数据只能给出白名单修正，不能修改角色、读私账、代替 GM 操作。它不是对已安装的第三方 JavaScript 本身的进程级沙箱；不要安装不信任的模块。
