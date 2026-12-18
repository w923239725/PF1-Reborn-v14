# PF1 Reborn 扩展开发手册 · v1.5.2

[English](MODDING.en.md) · [功能、字段与开关速查](FEATURE_INDEX.md) · [玩家和 GM 手册](USER_GUIDE.md) · [返回首页](../README.md)

想让玩家查到新条目，用[内容包](#content)；想给现有职业加选项，用变体或选项池；只改配色或加一行提示，先跑下面的样板。**能查到一张卡，不代表系统会替它算规则。**

### 搜索与物品卡兼容（1.5.12）

扩展仍通过内容包登记公开名称、别名、分类及来源。不要依赖下拉列表的 DOM：长列表可能被可检索按钮代理。筛选前先按当前用户裁剪内容；隐藏项不能进入别名、来源或预览。

`system.details` 是可选的本地编辑数据，不是新的模块注册接口。`changes` 最多 32 行，每行限定目标、条件和类型；数值可用整数、括号、四则运算、`min`、`max`、`ceil`、`floor`、`@item.level`、`@classes.fighter.level` 等已登记职业等级。示例：`min(5, floor(@item.level / 3) + 1)`。公式最长 160 字符，结果绝对值不得超过 999；不接受脚本、宏或骰式。`actions` 最多 12 条，仅选中的兼容模板接入原动作服务。不要直接修改 GM 账本、密封件、物品来源或生成客户端审批标志。

1.5.13 起，`@level` 读取正式角色总等级，`@item.level` 仍指条目等级。升级预览和批准时均按拟新增等级重算。`attackAmmo`、`bookOrigin` 与 `bookRuling-*` 受指定 GM 写入保护。

<a id="example"></a>
## 1. 十分钟做一个可卸载的模块

关闭测试服，在用户数据的 `Data/modules/reborn-notes/` 下分别保存以下两个文件。重启后在 PF1 Reborn 测试世界启用模块并重载。无需指定 GM，不会读写角色。

**module.json**

```json
{
  "id": "reborn-notes",
  "title": "Reborn Notes",
  "version": "1.0.0",
  "compatibility": {"minimum": "14", "verified": "14.360", "maximum": "14"},
  "relationships": {"systems": [{"id": "pf1-reborn", "type": "system"}]},
  "esmodules": ["main.mjs"]
}
```

**main.mjs**

```js
Hooks.once("ready", () => {
  const mod = game.modules.get("reborn-notes");
  const api = game.system.api?.v1;
  if (game.system.id !== "pf1-reborn" || api?.version !== 1 || !mod?.active) return;
  const moduleId = mod.id;
  const off = [];
  const stop = () => { while (off.length) off.pop()(); };
  try {
    off.push(api.registerTheme({
      moduleId, id: `${moduleId}--lake`, name: "Lake",
      tokens: {accent: "#087f8c", "accent-text": "#ffffff"}
    }));
    off.push(api.registerPanel({
      moduleId, id: `${moduleId}--note`,
      render: ({type, language}) => ({
        label: language === "cn" ? "卡片类型" : "Sheet type", value: type
      })
    }));
    mod.api = Object.freeze({stop});
  } catch (error) {
    stop();
    throw error;
  }
});
```

1. 在系统设置选 **Lake**，打开有观察权限的角色卡，核对主题与「卡片类型」。示例不替用户改偏好。
2. 在控制台执行 `game.modules.get("reborn-notes").api.stop()`，当前页提示行消失、主题回退；重复执行无副作用。它只撤掉本次注册，不停用模块。
3. 正式卸载请在模块管理停用并重载。仍启用时重载会重新注册。资料包请另看[可构建的无脚本样板](../integrations/pf1-reborn-sample-pack/README.md)。

<a id="api"></a>
## 2. 公开入口与调用表

系统在 `init` 发布冻结的 `game.system.api.v1`。`setup` 时才读模块合集声明；一般代码等 `ready`。先判断系统 ID 和 `version === 1`。`preferences` 是冻结的 `{key,scope,initial}[]` 偏好说明，不是实时值或全部设置；当前值用 `game.settings.get("pf1-reborn", key)`。`themeTokens` 是冻结的颜色键数组。其余公开成员如下，**没有通用写入接口**。

签名按[实际入口](../src/integrations.ts)列出；`async` 表示返回 Promise，右栏为成功值。`unknown` 代表先验收输入，合法结构见下文。两种 `Intent` 不是同一类型。注册返回的 `off()` 只管本次注册，按相反顺序释放。普通失败抛错，异步失败拒绝 Promise；捕获后提示用户刷新或交 GM 处理，不重试落账。

| 调用 | 成功值、权限及用途 |
|---|---|
| `subscribe(channel:"fx"\|"camera",callback:Listener)` | 当前客户端订阅；返回取消函数，调用返回是否移除。 |
| `quoteTransfer(input:Intent)` | 实物商店只读报价，见下。 |
| `async quoteVirtualShop(raw:Intent)` | 虚拟商店只读报价。 |
| `registerTheme(manifest:unknown)` | 客户端主题 → `off`。 |
| `registerLayoutBlueprint(manifest:unknown)` | 注册纯数据角色卡布局，返回可重复调用的注销函数。 |
| `registerCursorPack(manifest:unknown)` | 客户端光标 → `off`；图片另行校验。 |
| `registerImportAdapter(adapter:unknown)` | 外部格式转换器 → `off`；授权不随注册授予。 |
| `registerArtMap(provider:unknown)` | 本地美术建议 → `off`。 |
| `lookupArt(input:unknown)` | 冻结的 `{portrait?,token?}` 或 `null`，不换图。 |
| `registerPanel(provider:unknown)` | 观察者卡片文字行 → `off`。 |
| `registerBonusType(id:string,stacking:"highest"\|"sum"="highest")` | 指定在线 GM 注册叠加类型 → `off`。 |
| `registerRuleProvider(id:string,descriptor:unknown)` | 指定在线 GM 注册修正数据 → `off`。 |
| `registerContentPack(value:unknown)` | 已启用模块的内容清单 → `off`；见第 4 节。 |
| `getActorSummary(actorId:string)` | 世界角色或 NPC 的冻结摘要。 |
| `getSpellbookSummary(actorId:string)` | 世界角色法术位计数 `{version,id,slots}`。 |
| `getTokenSummary(sceneId:string,tokenId:string)` | 当前可见场景的独立或关联棋子摘要。 |
| `async searchCatalog(query:string,input:CatalogFilters={},options:Options={})` | 按权限返回冻结的命中数组，空结果为 `[]`。 |
| `async requestItemUse(actorId:string,itemId:string,targets:string[]=[])` | 指定在线 GM 本机送审，返回 `{status:"pending",requestId}`，不是执行成功。 |
| `listActions(token:string)` | 当前棋子可列出的冻结动作数组，包括不可用项。 |
| `previewAction(token:string,kind:string)` | 单项 `{kind,label,enabled,stamp}`；不投骰。 |
| `async requestAction(token:string,kind:string,stamp:string)` | 发起原生流程，成功值 `undefined`，不是落账收据。 |
| `queryModifiers(token:string)` | 冻结的 `{stat,type,value,energy?,filter?}[]`，不是最终合计。 |
| `portrait(actorId:string)` | `portraitBridge` 开启且角色可查、本人有所有权时返回 `{img,prototypeToken:{texture:{src}}}`。 |

`searchCatalog` 的 `group` 是可选细类筛选：`feat`、`trait`、`classFeat`、`racial`、`other`、`race`、`class` 或 `weapon`、`armor`、`shield`、`accessory`、`magic`、`consumable`、`supply`。角色摘要的 `flatCmd` 是措手不及 CMD，`wounds` 给出档位、倍数和实际惩罚；不返回私人笔记。

### 外接动作栏与报价

`externalHUD` 控制四个战斗查询/请求，和 `nativeHUD` 分开。传当前回合棋子 **ID**，须可见、可查且有所有权，GM 还须是指定者。`standard/move/swift/full/step/walk` 是动作声明，不列冲锋或直觉动作；指定 GM 另有 `battle/cast`。仅在用户点击后拿刚预览的 `stamp` 请求；回合过期、不可用或待审时重读，不猜时间戳。请求需要在线写账 GM。

```js
const api = game.system.api.v1;
const id = game.combat?.combatant?.token?.id;
if (id) {
  const move = api.previewAction(id, "move");
  if (move.enabled) console.log(move.label); // 点击确认后才调用 requestAction
}
```

两种报价都用可见商店 NPC、本人拥有的 PC 的世界 ID，数量为 1–1,000,000 的整数，价格单位 cp。**报价不锁价、不预留、不扣款**。

- 实物 `Intent={shop,buyer,item,quantity}`，`item` 为商店内嵌装备 ID，需 `economy` 开启、库存可售且余额足够。同步返回冻结的原字段及 `price` 总价、`stock,name,revision,tradeGood?`。`revision` 是非负整数。
- 虚拟 `Intent={shop,buyer,key,action,quantity}`，`buy/probe` 用在售商品键，`sell` 用买家内嵌 ID；询货或魔杖数量限 1。等待 Promise 后得到冻结的原字段及 `price,unit,name,cycle,revision,readOnly`。`revision` 是 64 位小写十六进制字符串，不是实物报价的整数；经济关闭或交外部交易时只读。

### 摘要、检索与 MCP

所有读取按**调用端当前用户**重新判断，不得将 GM 视角转发给玩家。角色至少要有观察权限；玩家还排除秘密角色、隐藏原型/棋子/参战者及主人不可见的随从。棋子只查当前活动场景，要求棋子可见、原型和实际角色均可读，玩家还须观察场景。`Unavailable` 不区分不存在和不可见，`Invalid` 不要补猜。结果脱离文档、逐层冻结；不得跨用户缓存。

- 角色摘要含 `version,id,type,name,level,race,classes,resources,items,branches,traits,abilities,skills,spellbook`、`hp,ac,saves,bab,attack,cmb,cmd,speed,initiative,size,damage,profiles,conditions,inCombat,modifiers` 与来源状态。`dr,sr,energy` 等只给 GM/所有者。未鉴定装备只给 `id,type,identified:false,name,weight`。棋子另含 `sceneId,tokenId,actorLink,uuid`。不要把条件修正再次累加。危害与战利品不是战斗角色。
- `slots[]` 每行 `book,level,capacity,remaining,restrictedRemaining,known,prepared,atWill`；零环 `remaining:null`，看 `atWill`。已知和准备是数量。损坏法术位可使角色摘要内 `spellbook` 返回 `{error:"Invalid"}`，单独查则抛错。
- `query` 最多 200 字符。`CatalogFilters` 各键可省略，未知键或以下冲突组合会拒绝请求，不是返回空数组。

| 筛选键 | 类型、限制与互斥条件 |
|---|---|
| `type`, `subtype` | `type` 取下表 12 类之一。`subtype` 取 gear/armor/shield/accessory/weapon/magic，自动限定 `type:"gear"`；不能与其他 `type`、`packType:"Actor"`、`source:"token"` 或 `book` 同用。 |
| `source`, `packType` | `source` 取 pack/world/token。`packType` 取 Actor/Item，自动限定合集，不能与 world 或 token 同用。 |
| `sourceBook`, `sourcePack`, `book`, `level` | 书目和包 ID 须匹配 `[a-z][a-z0-9-]{0,63}`，不取对象原型保留键。`book` 取第 4 节的职业键；`level` 为 0–30 的整数。查法术时职业与环级须命中同一绑定。 |
| `size`, `creatureType`, `hasSpells`, `traits` | 前两项分别为最长 30、60 字符的字符串；`hasSpells` 为布尔值；`traits` 为最多 40 项的字符串数组，每项 1–60 字符。 |
| `challengeRating`, `limit` | CR 为 0–100 的数或 `{min,max}`，下限不得高于上限，省略时分别为 0、100。`limit` 为 1–1000 的整数，默认 50。 |

- `Options` 允许 `signal` 中止、`uuid` 限定、布尔 `inventory,stockOnly,labels,ranked,rankNames`；查世界持有物需 `inventory:true`。命中含 `id,uuid,name,type,source`，可带 `contentId,pack,bindings,availability,reason` 等；禁用历史记录不代表可选。
- `await game.system.api.v1.searchCatalog("fireball",{type:"spell",book:"wizard",level:3,limit:5})`。传 ID 而非检索名称给摘要。`requestItemUse` 仅当前回合，关联棋子可用角色 ID，独立棋子须用 `Scene.<id>.Token.<id>`；`itemId` 是内嵌条目，目标为至多 100 个不重复棋子 ID，空数组取当前选择。GM 须核对同一批目标，批准预览后仍需确认应用。无权限、保留中、手裁或过期请求不可强制执行。[MCP 桥](../integrations/foundry-mcp-bridge/README.md)另负责鉴权和分发。

## 3. 数据边界

以下为 `system` 下的主要字段，不是可直接写入的补丁。以[数据模型](../src/models.ts)和[注册位置](../src/main.ts)为准。普通角色和 NPC 共享 `hp,ac,defenses,attack,damage,battle,loadout,spellSlots,stature,defenseArray,survival,abilityDamage,abilityDrain,negativeLevels,activePolymorph,masterLink,bond,extensions,secret`。Item 共用 `contentId,sourceBook,sourcePack,sourcePage,summary,house,technique,fxPreset`；除装备外还有 `enabled,sizeChange`。可空的来源不能按名称臆造。

| 文档 | 原生职责 |
|---|---|
| `Actor.character` | `build` 记录种族、六维及等级步骤；`experience` 为经验。无正式构筑时保留手填值。 |
| `Actor.npc` | `npcScores,manualHD,manualSkills,creature`，商店看 `venue`；未知生命骰为 `null`。 |
| `Actor.hazard` | `hazard,hazardKey,secret,creature`；默认保密，交指定正式 GM 处理。 |
| `Actor.loot` | `wallet,venue,secret,creature`；用原生分配流程，不视作 PC。 |
| `Item.race` | 种族资料；正式种族由 `build.race` 决定，不重复加成。 |
| `Item.class` | `rank,branch,path,secondPath`；职业资源与等级记录联动。 |
| `Item.trait` | 背景类别和修正来自已登记定义，不从描述猜测。 |
| `Item.skill` | `rank,branch`，分支与原生技能键对应。 |
| `Item.feat` | 资格、前置与已有规则依内容键解析。 |
| `Item.gear` | `price` 为 cp，`weight` 为磅；`quantity,carried,equipped,kind,defense,dexCap,penalty,product,reserved,identified,unidentifiedName,seal`。 |
| `Item.spell` | 法表绑定取目录；准备与消耗看角色 `spellSlots`。 |
| `Item.buff` | 可开关效果，`sizeChange` 或白名单规则；不是扩展清单类型。 |

<a id="content"></a>
## 4. 内容包与成长边界（J-03）

以[完整 module.json](../integrations/pf1-reborn-sample-pack/module.json)为起点。为每个文档建立真实同类型合集记录，保持 ID 一致。在 `flags["pf1-reborn"].contentPack` 填下列结构，系统在 `setup` 逐客户端登记，不要重复手调。指定 GM 也可临时调用 `registerContentPack` 预览活跃模块的清单；其他客户端只接受模块声明原对象。公开 flags 不能装秘密。

```json
{
  "version": 1, "sourcePack": "field-guide", "priority": 0, "replacesPacks": [],
  "sourceBook": {"id": "field", "en": "Field Guide", "cn": "实地手册"},
  "entries": [{
    "pack": "items", "docId": "FieldGuideFeat01", "type": "feat",
    "contentId": "field-guide--pace", "sourcePage": "p. 1",
    "en": {"name": "Steady Pace", "description": "Mark the route."},
    "cn": {"name": "稳步", "description": "标记路线。"},
    "prerequisites": {"bab": 1}
  }]
}
```

`sourcePack` 是活跃模块 ID，`pack` 是合集短名。新 `contentId` 用 `模块--短名`（小写字母开头、数字与连字符，总长 ≤96），`docId` 为全局独立的 16 位字母数字串。每包 1–5000 项，合计最多 128 包、20000 项。双语名称和说明为纯文本，单项换书目仅限 NPC。装备可加 `subtype,cl`（1–20）。`prerequisites` 可查属性、职业、技能、专长等，依赖专长限核心或同包，拒绝循环。详见[前置结构](../src/prereq/schema.ts)与[清单校验](../src/governance/registry.ts)。

只有法术允许且必须填写 `bindings`，例如 `bindings:[{book:"wizard",level:1}]`。每项法术填 1–7 条，每个职业至多一次，术士和法师分开登记。环级须为整数：吟游诗人 `bard` 为 0–6；圣武士 `paladin`、游侠 `ranger` 仅 1–4，不能填 0；牧师 `cleric`、德鲁伊 `druid`、术士 `sorcerer`、法师 `wizard` 为 0–9。新增法术效果只接 L4。

**1.5.2 起的可选字段**（使用时请声明系统最低版本 1.5.2）：

- 法术条目顶层的 `action` 指定施法动作，省略时为 `standard`（标准）。`swift` 扣迅捷；`immediate` 可由 GM 在其他人回合的施法菜单选择，受措手不及与当轮或下轮迅捷预算限制；`full` 占整轮，效果完成时点由 GM 确认；`manual` 供长施法，确认时记法术位，不扣标准动作，时间与动作另计。同 ID 覆盖不得更改原动作，非施法条目不得声明。
- `classOption.slot:"choice"` 让该选项占用本次升级的原生职业选择，而非额外叠加。只可声明该职业本来就有选择的等级；即使池名不同，同一级也只能有一个占槽选项。存入该步时 `choice` 为空，不授予被替掉的原生奖励。省略 `slot` 沿用独立选项池。
- `prerequisites.features` 可引用原生特性白名单或同包已登记的变体、职业选项 `contentId`，不能用内部授予键、其他包或任意物品。支持前向引用；自引用、专长与特性混合形成的循环都会拒绝整包。`lookupArt` 可为有读取权限且未封存的扩展条目推荐图片，不要求原图属于系统白名单。注销后回退原生显示，不把外部推荐写进文档。

| 扩展条目 | 可检索 | 可建卡/导入 | 可成长 | 可自动结算 |
|---|---|---|---|---|
| 新种族、职业 | 是 | 可拖资料卡，非新增向导职业或种族 | 无新成长表 | 不派生新底盘 |
| 职业变体、选项（class/feat） | 是 | 对应原生职业可选 | 按职业等级保存差量 | 仅已实现的特性 |
| 技能、特征、专长 | 是 | 可拖资料卡 | 前置与已建模资格，不新增技能算法 | 无任意新效果 |
| 装备 | 是 | 可拖、可穿用合规字段 | 非等级条目 | 原生负重、防具等；不从说明生成魔法 |
| 法术 | 是 | 适配法表才入书 | 按绑定选择、准备 | 新增效果手裁；同 ID 核心沿用原规则 |
| NPC、角色 | 是 | 导入原生 Actor | 仅已有构筑 | 仅原生字段能表示的动作 |
| 危害、战利品、Buff | 不接此清单 | 走原生文档 | 无清单成长 | 不由清单授权 |

- 变体 `archetype:{classId:"class-barbarian",replaces:["fastMovement"],grants:[{id:"field-guide--pace",level:2}]}` 在职业一级选。子项 `classOption:{classId:"class-barbarian",pool:"training",levels:[2,4],grants:[]}` 同一次升级同池限选一个。二者互斥、只用于本包 class/feat，不能授予自身；已获得差量不随卸载删除，缺失来源须审卡。
- `priority` 为 −10000 至 10000，默认 0。同 ID 在可见、合规候选中高者先，同分按 `sourcePack` 升序。覆盖核心须正优先级、同类型，法术绑定必须原样保留。不同 ID 只在更高优先级、同类型、规范英文同名且 `replacesPacks` 列出目标包时让位；替代核心同名法术须沿用规范 ID。不是删除整包。禁用、失权或注销后回退到可用来源，不删除已导入副本。

## 5. 模块外观、导入与规则

主题、光标、导入、美术和面板注册都要求已启用的 `moduleId`。每类注册的 `id` 必须唯一且采用 `模块ID--短名`，例如 `reborn-notes--lake`；仅传 `lake` 会被拒绝。主题、光标和导入另须 `name`。除导入转换外，回调均应同步、轻量。

| 注册器 | 模块 ID 与短名（整段匹配） | 每类上限 |
|---|---|---:|
| `registerTheme`、`registerCursorPack` | 模块 ID 为 `[a-z0-9][a-z0-9_-]{0,79}`。短名长 1–80，用小写字母或数字组成，允许单个 `-` 或 `_` 分隔，不能以分隔符开头或结尾。完整 ID 最长 162，非空名称最长 120。 | 各 128 |
| `registerLayoutBlueprint` | 已启用模块；`id` 为 `模块ID--小写短名`。只接受普通对象、密集数组和标量，无 getter、脚本、样式或文档。 | 32 |
| `registerArtMap`、`registerPanel` | 模块 ID 为 `[a-z][a-z0-9-]{0,63}`，短名为 `[a-z][a-z0-9-]*`。两者都须小写字母开头，禁止下划线；完整 ID 最长 96。 | 各 64 |
| `registerImportAdapter` | 模块 ID 和短名各为 `[a-z0-9][a-z0-9_-]{0,63}`，短名不能再含 `--`。非空名称最长 128。 | 128 |

- **主题**：`tokens` 至少一个安全颜色，作用域固定在 `[data-pf1-theme]`，CSS 变量 `--pf1-theme-` 加以下 11 键：`background`、`surface`、`control`、`text`、`muted`、`border`、`accent`、`accent-text`、`focus`、`success`、`danger`。优先用十六进制，不传选择器、URL 或样式表。**禁止注入 `<style>`**。主题由用户选择，缺失回退 `fantasy`。
- **光标**：`src` 为本模块 `modules/<moduleId>/…png` 或 PNG data URI，`size` 为 32 或 64，须同宽高且 ≤256 KiB；可选有限数 `priority`，自动模式高者先，同分按 ID 升序。校验失败会注销。偏好跨世界只带 ID。
- **美术**：`lookupArt({contentId?,name?})` 至少一个键。`lookup` 收冻结查询，名字已规范化；返回 `null` 或本模块路径 `{portrait?,token?}`，文件限 webp/png/jpg/jpeg/avif。**面板** `render({type,language})` 只收冻结上下文，返回 `null` 或 `{label,value}` 纯文本，不拿 DOM、文档或操作句柄。两者可选整数 `priority`（±10000），高者先，同分按 ID 升序；异常跳过。
- **导入**：`extensions` 为 1–16 个不重复的后缀，每个仅用 1–16 个小写字母或数字，不带点。仅指定在线正式 GM 逐文件允许后，`convert(bytes)` 才收到非空、最多 128 MiB 的 `Uint8Array` 副本。直接返回或用 Promise 返回原生迁移 ZIP：须为普通 `ArrayBuffer` 支撑的 `Uint8Array`，视图长度 22 B–128 MiB（含两端）；不接受裸缓冲区或 `SharedArrayBuffer` 支撑的视图。10 秒超时，不能抢占同步代码；注销取消待处理调用。仍须原生校验、预检与确认，不能直接创建世界文档。
- **规则**：指定在线 GM 先 `registerBonusType("field:focus","highest")`，再 `registerRuleProvider("field:training",{modifiers:[{stat:"attack",type:"field:focus",value:1,when:"wounded"}]})`。仅本机，重载重注册。名称为 `namespace:key`，每段小写字母开头，限小写字母、数字、连字符及 48 字符，保留 `core` 和 `pf1-reborn`。`highest` 正值取高，`sum` 按来源叠加。注销类型连带移除依赖提供器。
- 描述符可限 `actorId`（16 位字母数字），含 1–32 条 `modifiers`。`stat` 为 attack/damage/ac/save/ref/skill/speed/perception；`type` 为注册键或 luck/dodge/untyped/competence/morale/enhancement；`when` 为 always（默认）/wounded/bloodied/armored。`value` 为 ±100 内整数或 `{read:"level",per:4,add:0}`，读取等级、`bab` 或六维调整值，整除向下再加常量；`per` 为 1–20，缺正式构筑跳过公式。只接受数据，不接受回调；每类最多 128 个注册。按键排序，异常隔离，不靠 Hook 顺序裁决。

### 布局蓝图

在模块 `ready` 时注册，保存返回的 `off`，停用时调用。注册只增加本机可选项，绝不自动替用户切换。停用后回退经典卡，不重写用户偏好。`data-pf1-layout`、`data-pf1-theme`、`data-pf1-shape`、`data-pf1-density` 相互独立。

```js
const off = game.system.api.v1.registerLayoutBlueprint({
  moduleId: "reborn-notes", id: "reborn-notes--brief", name: "Quick reference",
  mode: "tabbed",
  header: {id:"head", name:"Identity", widgets:[{id:"header-identity"}]},
  tabs: [{id:"combat", name:"Combat", columns:2, widgets:[
    {id:"combat-core", colSpan:2}, {id:"vitals-hp"}, {id:"defenses-table", collapsed:true}
  ]}],
  defaults: {"combat-core": {order:["initiative","cmb"], hidden:["rangedTotal"]}}
});
```

`tabbed` 只用 `tabs`，`flow` 只用 `zones`。除常驻 `header` 外设 1–16 个不同分区，每区 1–4 栏、1–32 个不重复格子。`colSpan` 默认 1 且不能超过栏数。`defaults` 仅接受已登记格子与其槽位；本机自定义优先，恢复默认后重新使用蓝图配置。完整 ID 见 `src/sheet/definitions.ts` 及同目录 `combat`、`combat-attacks`、`inventory`、`spells`、`buffs` 的定义。格子只使用系统已授权的数据和操作；蓝图不能加入读写函数、HTML、任意字段路径或 CSS。

## 6. 事件、翻译和运行纪律

`Hooks.on("pf1-reborn.actionResolved", listener)` 返回监听号，用 `Hooks.off` 及同名、同号移除。七个只读通知：`actionDeclared` 声明、`actionRolled` 掷骰、`actionResolved` 结算、`actionUndone` 撤销、`effectChanged` 效果变化、`turnChanged` 回合切换、`movementPaused` 移动暂停。不能靠返回值取消动作。

`Listener` 收冻结的 `{version:1,stage,actionId,contentId,scene?,source?,targets,visibility,blind,change?,fxPreset?}`。`source` 是棋子 ID；目标只有 `token` 和获准的可选 `hit,critical,saved,resisted,healing,damage[]`（`type,amount`）。`visibility` 为 public/gm/whisper，`change` 为 enter/leave。`lifecycle` 开启才在稍后重新裁剪并通知；不可见的源或无剩余目标可导致不发。暗骰不给玩家，呈现订阅还要开 `fx` 或 `camera`，不接暗骰。不要从缺失结果推断未命中。

**Babele**：指定 GM 从合集目录整合 JSON 或 ZIP，选语言与公开 Actor 合集。可用文件名 `field-guide.actors.json` 指向唯一合集。按文档 ID 或唯一英文原名匹配；内嵌项只在父角色内查。示例：

```json
{"entries":{"FieldGuideWolf01":{"name":"山狼","items":{"Bite":{"name":"啮咬"}}}}}
```

仅 `name,description,displayName` 清洗后作显示覆盖。普通与受信玩家和所有现有非 GM 须能观察；秘密、隐藏、危害、绑定随从及封存/未鉴定内嵌项不得写入共享译文。先预览歧义与缺译再合并，跨世界用译文 ZIP 重新检查，不靠普通预设搬运 Actor 译文。

**性能与安全**：索引先过滤、按页取详情，搜索取消旧请求，卸载清定时器和监听。重导入或批处理必须用 Web Worker 或分片让出主线程；不要在角色派生、每帧或每次重绘扫描合集。不要转发秘密、还原未鉴定名称、注入脚本或信任安装模块自称的权限。接口约束不是对第三方 JS 的进程沙箱。

**写账与恢复**：原生多人流程采用受限账本两阶段预占、逐笔回读校验、失败补偿或可恢复撤销；不是数据库事务。冲突先停手核对，不重放。战斗结束前处理撤销，正式 GM 最近 20 场战报不能用于战后撤销。[历史契约](archive/p7a-content-contract.md)用于追溯，不替代本版接口。
