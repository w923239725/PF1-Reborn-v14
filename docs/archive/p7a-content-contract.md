# P7-A 内容生产契约 v1

适用至 1.4.4。CRB-1 扩展角色目录，CRB-2 扩展装备目录，CRB-3 补齐核心法术，不改变既有条目 ID。正文、图像和译文另做许可审查。不得把旧合集当作可直接再分发的素材。

## 先定来源，再交样板

| 用途 | 唯一允许的来源 | 校验方式 |
|---|---|---|
| 规则、数值、法表、FAQ 与勘误 | [AoN](https://aonprd.com/) | `rules` 固定；每条 `source` 必须为该站 HTTPS 详情地址。与旧系统不同的地方以 AoN 为准。 |
| 对外通用名称 | [d20PFSRD](https://www.d20pfsrd.com/) | `naming` 固定；有通用别名则必须填写本站 `aliasSource`，不从该站导入数值或第三方内容。 |
| 中文术语 | [中文参考站](https://chm.zhtrpg.com/) | `terminology` 固定。Babele 本地译文优先；只查缺失的名词，不搬正文。 |

机器能检查引用、字段、范围和一致性，**不能替代人工核对来源页上的规则或判断授权**。新增机制先核对来源、写独立算例、复核后再给内容作者开放模板。资源池公式来自 [吟游诗人](https://aonprd.com/ClassDisplay.aspx?ItemName=Bard)、[野蛮人](https://aonprd.com/ClassDisplay.aspx?ItemName=Barbarian)、[牧师](https://aonprd.com/ClassDisplay.aspx?ItemName=Cleric)、[圣武士](https://aonprd.com/ClassDisplay.aspx?ItemName=Paladin)、[武僧](https://aonprd.com/ClassDisplay.aspx?ItemName=Monk)、[魔战士](https://aonprd.com/ClassDisplay.aspx?ItemName=Magus)各自的职业页。

## 文件、标识与并行生产

[合并入口](../../src/content/source.ts) 将[保留样板及旧 ID](../../src/content/samples.json)、各类型 JSON 和声明式资源表组装为完整清单。[校验器](../../src/content/catalog.ts) 是实际契约。根键 `version:1`、`rules`、`naming`、`terminology`、`legacy`、`entries`。`legacy` 是规范 ID 到已核实的旧版文档 ID 的映射，不填猜测值。每行至少有：

```json
{
  "contentId": "trait-reactionary", "docId": "TraitReaction001", "type": "trait",
  "source": "https://aonprd.com/TraitDisplay.aspx?ItemName=Reactionary",
  "en": {"name":"Reactionary","description":"Gain a +2 trait bonus to initiative."},
  "cn": {"name":"应变者","description":"先攻获得 +2 背景加值。"},
  "category": "combat", "bonuses": [{"target":"initiative","amount":2}]
}
```

`contentId` 是全局稳定键；英文开头，后续仅字母、数字、下划线、短横线，总长不超过 96。`docId` 为稳定的 16 位字母数字 Foundry ID。改名不改 ID，不回收旧 ID。`refs` 引用规范键；`legacyIds` 可补充旧键。`aliases` 仅填通用别名。专有名称只保留 `originalHash`（`nameHash` 归一化后的 SHA-256，供旧译包匹配），不得把原名写入 `original`、公开字段或来源 URL。`en.name` 与 `aliases` 使用公开别名，`aliasSource` 记录命名依据。例如[区域背景](https://aonprd.com/Traits.aspx?Type=Region)桥接 [Metamagic Master](https://www.d20pfsrd.com/traits/regional-traits/metamagic-master/)，不自动减环。

批产时每个作者领取互斥的键范围，交 JSON 片段和对照算例，不直接改公共接口或合并后的索引。主控合并到完整清单后运行 `npm run validate:content -- 路径/完整候选清单.json`。不带路径则验证项目实际源。再执行 `npm run package`；构建先跑同一校验，编包时再读取同一注册表。检查终端数量、打开合集和拖放实测。旧 ZIP 不代表当前构建成功。不要把开发脚本或样本世界塞入系统包。

## 七种类型

| `type` | 机械字段、生产位置与约束 |
|---|---|
| `race` | `key` 引用已有种族；`modifiers/flexible/size/speed/senses` 记录固定修正、自选属性、体型、速度和感官。`build.race` 是唯一计算来源，拖入不会叠加或改种族。 |
| `class` | 核心职业 `features[]` 按 1–20 级连续排列，每级 `level/en/cn`。按 `key` 关联 `pools[]` 和 `options[]`，不隐式创建职业等级。魔战士仅保留旧资源模板。 |
| `trait` | 小写 `category` 和 `bonuses[]`。同类按排序只取首个启用项；不同分类的同一目标背景加值只取最大。只接受有限目标（含 `skill:原生技能键`）及正整数；同条不可重复目标。没有可执行效果时写 `[]`，标明手裁。 |
| `skill` | `key` 引用[原生技能表](../../src/character/skills.ts)。35 项含十种知识；57 个额外分支。`branch` 仅知识、工艺、表演、专业可用。卡上 `rank` 不反写升级步骤；中英同名分支、已有级数不重复加。 |
| `feat` | `contentId === key`。`category` 为 general/combat/metamagic/creation。`tier`：L1 自动推导、L2 对应操作辅助、L3 记录手动、L4 GM 裁决。录入不等于获得自动化资格；只有白名单键进入角色推导。同一专长与建卡记录合并去重。 |
| `gear` | `subtype` 为 `gear/armor/shield/accessory/weapon/magic`。`price` 为非负整数 cp，`weight` 为非负磅数，最多两位小数。四份 JSON 及其[字段约束](../../src/content/crb2/gear.ts)共用同一投影。不自动替换角色已有攻击方案。 |
| `spell` | 保留[冻结法表](../../src/spells/frozen.json)、两条体型法术和已有配方，补充条目放入 [CRB-3 分片](../../src/content/crb3/)，不在 `samples.json` 重复声明。规范化时 `id → contentId`，同一法术一条，`bindings` 中 `book` 不重复，`level` 为 0–9；`rank` 只是职业榜位。L1/2/3/4 分别对应 auto/assist/record/manual，配方分类、双语摘要及职业环级必须同时成立。 |

物品保存稳定键，规则由登记表读取。标准装备继续使用原库存模型；已有交易记录只有缺失与空白展示字段可视为等价。三套合集为 `pf1-reborn.content`、`pf1-reborn.spells`、`pf1-reborn.sizes`。体型合集的四个辅助 Buff 不计为第八种生产类型。

### 法术注册、分级与检索

`spells` 仅表示原有 128 个榜单法术，`baseline` 是对应冻结元数据；游戏功能统一从 `allSpells`、`byId`、`byDoc` 或不依赖配方的 `availableSpells` 取完整列表。体型两条仍只编进 `sizes`。新增 JSON 记录 `id/docId/name/cn/source/bindings/tier/rule`，禁止旧排名、任意脚本和更新路径。`name` 按 AoN 详情键；召唤系列显示罗马编号并保留数字键供检索和译包匹配。不得为保留原名而绕过专名哈希规则。

`rule` 必填 `kind/action/duration/en/zh`。L1 仅可绑定[经核准的模板](../../src/content/crb3/templates.ts)，不能从 JSON 注入任意效果。L2 的 `aid` 限定为 `save/check/region/condition/roll/choice`，允许结构化豁免、法抗、半径和受限骰式；辅助投骰不等于自动扣血。L3、L4 均不接收数值效果；不确定的动作或时间写 `manual`，并在卡面说明。详见[分片校验器](../../src/content/crb3/index.ts)。

生产时从 [AoN 核心书目](https://aonprd.com/SourceDisplay.aspx?FixedSource=PRPG%20Core%20Rulebook)逐条提取详情键，将七份职业页按环级反向汇总，再比对详情页的 `Level`。`checkSpells` 固定两个独立核对值：按行排序的 `详情键|职业:环级,...`，以及新增行的 `id|docId|详情键|职业:环级,...`，职业也按键排序；以换行拼接后计算 SHA-256。指纹只防清单漂移，不能代替复核摘要。升级数据的唯一出口仍是 `validateContent → packItem → pack.mjs`。

检索面板可选职业、环级及仅看前 30 名，0 环与空条件不同。`searchCatalog("闪电束",{source:"pack",book:"wizard",level:3})` 先按同一职业绑定筛环再截断。静态名称可复用索引；权限、世界物品与当前译文每次重读，不缓存可见结果。

### 装备的计价与生效

启用消耗品时，按职业和环级缓存符合 P4 限制的各职业候选配方；魔药仍限 P4 白名单。每次列出、报价和审批都要复查法术与 `class-<职业键>`，只提供当前允许的最低价配方。扩展法术必须来自已启用、可观察的原属合集，不借用核心法术合集权限。装卸内容包自动刷新已打开的商店，按同一 ID 重新登记会重算。扩展装备索引读取失败时，全店浏览跳过该索引并告警，单项报价直接失败。

自 1.4.3 起，内置 93 件魔法装备以 `magic.cl` 记录物品施法者等级（1–20），不是制造专长的前置等级。扩展 `registerContentPack` 的 `gear` 可在登记条目上提供 `cl`；`subtype:"magic"` 缺少它仍可登记，但不在城镇出售。货架只读有观察权限的 Item 合集索引：`docId` 对应 `type:"gear"`，`system.contentId`、`sourcePack`、`sourceBook.id` 必须匹配，`system.price` 和 `weight` 必须有效。仅投影基础装备字段和来源，不复制任意标记、脚本、预留品或成品配方。

`quantity` 是整份商品数量，`bundle` 仅说明成组件数或一份内可用次数，不再乘价重。依附护甲或盾的攻击资料以 `refs` 关联实物，不重复计重计价。`weapon` 的 `types` 是 B/P/S 数组，`combine` 区分单一、任选、并用、无；`physical` 只兼容首类型。`second` 单列第二端，`range` 表示增量，`maximumRange` 表示独立上限。不能造成常规伤害的行不生成虚构骰。

防具的 `defense` 是加值，`dexCap=-1` 才是无限制，`penalty` 存非负减值幅度。`armor` 另记分类、失败百分比和两档移动参考值。正式角色穿戴时按实际库存值计算，改造件的模板文字标作原型说明，不能用目录价覆盖账本。

`magic.slot` 指定穿戴位，`none` 不是可穿戴槽。`effects` 只允许已登记的目标、类型与数值组合；`manual:true` 表示仍有手裁部分，可与固定加值并存。只有随身、数量为正、未预留且已装备的登记条目贡献固定值。戒指两槽，其他各一；同类取高。预留和账本写入沿用原收据，不把规则脚本存进 Item。

`game.system.api.v1.searchCatalog("", {source:"pack", type:"gear", subtype:"magic", limit:400})` 在截断前按子类过滤。省略 `subtype` 查全部装备；单独指定它隐含 `type:"gear"`。新增目录时先核对 AoN 详情和 CRB 表，再更新 `checkEquipment` 中按分组、解码后详情键排序并以换行拼接的 SHA-256 清单，不能只为通过门禁而更新指纹。

### 资源与技能

职业专属池只在相应职业启用且可用时接受房规调整。禁用不删除累计消耗；休息同时重置已保存的每日消耗并清除 `classUsage`。技能名称在展示或检定时解析，优先使用同一条目的自定义名或当前内容语言覆盖，不把客户端语言写进角色派生缓存。

[资源定义](../../src/content/crb1/pools.ts)由构建时白名单展开。`ability` 可省略（不加属性）；`feature` 绑定已获得特性，`stepAt/end/unlimitedAt` 分别表示额外一次、最后适用等级、转随意使用。`atWill` 不写消费收据。`oncePerRound` 也可用于按次池；`foot` 按 5 尺倍数，`minute` 按整分钟。`amount` 为本笔实际消耗，旧收据按 1 读取。职业条目的 `path/secondPath` 仅保存已登记选项键，不能携带公式。具体口径见 [CRB-1 验收](crb1-acceptance.md)。

池定义包含 `id/unit/start/base/ability/growth/divisor/offset/minimum`。不到起始职业等级不可用；把职业等级减去偏移后乘成长值、除以分母并向下取整，取不低于 `minimum` 的值，再加基础和对应属性修正，最低为 0。`round` 按轮扣每日额度，`point` 和 `use` 按点/次扣。消耗由指定 GM 点按；按休息周期保留遭遇 ID 和轮次收据，回拨不允许重复扣轮。只能原 GM 撤销同条目、同轮、同休息周期且未变动的末笔，保留前面各轮。0.16.0 只有末笔可继承，不能反推更早的轮次。最大值不写回原始角色。每日休息刷新，跨午夜不刷新。房规 `pool:crb-performance` 一类目标只计算一次。

技能分支的 `id` 是实际检定键；`key` 和 `contentId` 标记创建它的模板，例如从奥秘新增 Nature 后检定用 `knowledgeNature`。本职、检定属性、受训限制、总技能点及单项等级上限重新计算。未知知识专业不借用模板专属职业加值。战斗内走原检定与确认流程，战外用原生 Roll 私发 GM。模板数据不能提供宏、函数、HTML 脚本、动态表达式或任意文档更新路径。

## 翻译包与同步

旧槽校验只检查结构与文本安全，不因历史原名而阻断升级。公开展示、检索、导出及新导入统一使用公开别名。相同显示值回读不产生变更；跨世界同步的本地回滚快照保留原值，不用公开别名覆盖原始备份。

合集目录的「整合翻译包」只给指定 GM。「内容语言」是各端偏好，空值跟随 Foundry。接受 UTF-8 JSON 和普通 ZIP 的存储/Deflate 数据，单 JSON 8 MiB、压缩包及所提取 JSON 合计各 32 MiB、最多 512 个文件项。危险路径、元数据文件不参与整合。示例：

```json
{"language":"zh-TW","entries":{"haste":{"name":"加速術","displayName":"加速","description":"每級一輪。"}}}
```

`entries` 可为字典或数组。未标语言时填入界面指定代码；多语整合包按自身 `locales` 分槽。精确规范 ID → 旧 ID/本版 docId → 英文本名 → 通用别名。名称归一化，不拿目标译名反猜原名。`Fly` 可指技能或法术，带类型提示或 ID；不明确则列清单。仅允许 `name/description/displayName`，逐字段刷新。缺字段不删旧译，冲突、清洗及待译项先预览。未命中时 `cn` 可回退原中文法术覆盖，中文系用内置中文，其余语言回退英文。

导出 ZIP 内 `locales.json` 为 `{format:"pf1-reborn-locales",version:1,locales:{语言代码:{规范键:{展示字段}}}}`。内容语言不重写原件；自定义名称保留。「预览来源译文」列出卡片与展示差异。跨世界使用「内置翻译覆盖」组；与增量导入不同，它按预设替换整个所选设置，先核对差异，再应用或回滚。

## 公开接口

### P13 · 可选的 `prerequisites`

内置目录与 `registerContentPack` 的每个条目可使用同一份前置定义。规则随目录登记，角色只保留稳定 ID。内置 176 项 CRB 专长必须逐条填写，没有前置时写 `{}`，而不是靠缺字段猜测。效果分级与是否符合学习门槛是两回事。

```json
{
  "prerequisites": {
    "abilities": {"dex": 13},
    "bab": 4,
    "feats": {"all": ["dodge", "mobility"]}
  }
}
```

- 所有字段之间为「且」。`abilities` 的键为 `str/dex/con/int/wis/cha`，值为 1–50 的整数。`bab`、`level`、`casterLevel` 为 1–20 的整数下限；施法者等级取已建卡的七种职业中最高的有效职业施法者等级，圣武士、游侠按职业等级减三，不相加。
- `race` 是允许的核心种族键数组。`classLevel` 和 `skillRank` 为「职业键或原生技能键 → 最低等级或级数」，整数 1–20。查投入级数而非检定加值。`features` 是[白名单](../../src/prereq/schema.ts)中的职业特性键数组，不把任意说明文字当作特性。
- `race` 与 `features` 不得重复。半精灵的种族资格还包括精灵和人类，半兽人还包括人类，不改卡面种族。固定奖励按等级加入资格集合（例如游侠 3 级耐力、7 级穿林，术士 1 级施法免材）。
- 仅 `craftArms` 与 `craftWondrous` 可声明 `casterAlternative:"masterCraftsman"`，须同时有 `casterLevel`。正常施法者等级不足时，已持有造物专家且同一项工艺或专业投入至少 5 级并达到目标 CL 时，提示 GM 复核所选专精。不是提升实际施法等级，也不能用于其他物品制造专长。
- `feats.all` 要求全部持有，`feats.anyOf` 要求至少一个；两者均为 1–32 个不同的专长 `contentId`。不使用空组。必须能在内置目录或同一模块清单内解析，支持前向引用，不能依赖另一个可单独卸载的模块。两类边均参与环检测。整个清单验证成功才注册；不能引用装备等非专长条目。
- `proficiency`、`manualNote` 用纯文本或 `{"en":"…","cn":"…"}` 写需要人工核实的条件，每段至多 160 字符，不写脚本、文档链接、专有名词或私密内容。没有可靠数据时不伪造客观失败。

选择时用本次升级草稿（含同级选择）预览；新增、重新启用与主动审卡用当时状态。禁止在派生、重绘、HUD 或战斗预览中调用资格检查。严控不替代 P10：某条前置豁免不代表允许使用禁书，也不改变数值和槽位。GM 理由与审卡记录不属于内容包或跨世界设置。

### P10 · 可插拔内容

内置 `validateContent → packItem` 及扩展的原生 Item 均在 `system` 放置 `contentId`、`sourceBook: {id,en,cn}`、`sourcePack` 和可选的 `sourcePage`（短文本）。生物改放在 `system.creature`，和等级、CR、种类、特征共存。来源网址 `source`、施法职业 `book`、Foundry 合集地址 `pack` 与这几个字段互不替代。内置条目按稳定 ID 回查；旧卡不需要重写。

推荐按[样板模块](../../integrations/pf1-reborn-sample-pack/module.json)将清单放在 `module.json` 的 `flags["pf1-reborn"].contentPack`。系统在 `setup` 自动调用 `game.system.api.v1.registerContentPack(manifest)`；不要对同一包再调一次。无自动清单时，指定 GM 可在本客户端注册已启用模块的声明做预览。返回的函数只注销本次注册，重复调用无效；它不会更改世界安装状态。所有客户端持久生效应启用含清单的模块并重载。模块 flags 是公开数据，不可填秘密剧情。

- 每包一个 `version:1` 清单，`sourcePack` 必须与启用的模块 ID 完全相同，`sourceBook` 同 ID 要求中英文书名相同。`entries` 每条写模块内的 `pack` 短名、`docId`、`contentId`、`type`、`en` / `cn`（各含 `name` 与 `description`）及可选 `sourcePage`。原生合集与清单必须使用同一标识、类型和来源。`contentId` 为 `模块ID--短名`，小写，字母开头，最多 96 字符。`docId` 为 16 位字母数字。每包上限 5,000 条，最多 128 包、合计 20,000 个扩展条目。
- `type` 可用上述七类或 `npc`、`character`。仅法术须填 `bindings:[{book,level}]`，每职业一项；不插入冻结榜。第一版扩展法术只接手裁 L4，不接受可执行逻辑。装备原生字段随文档保留；外部职业、种族等按资料卡收录，不会仅凭新名称获得内置职业的成长算法。注销移除目录和法术索引，不删除世界文档。
- `await game.system.api.v1.searchCatalog("", {source:"pack",sourceBook:"apg",sourcePack:"pf1-reborn-core",book:"wizard",level:1})` 同时约束书目、包和同一个职业环级。查询结果、角色与棋子摘要及其物品附来源和 `availability`、`reason`。优先级为单条禁令、整包禁令、整书禁令、关闭包或书、允许；未装来源在无禁令时为 `book_disabled`，另带 `missingSource:true`。禁用不增加观察权限，不接受客户端回传的状态作为许可。
- 仅 `type:"gear"` 的扩展条目可填 `subtype`，沿用内置 `gear / weapon / armor / shield / accessory / magic`；省略时为 `gear`。`subtype` 与 `sourcePack`、`sourceBook` 联合过滤，先筛选再应用数量上限。清单另限 200,000 个数据节点，足以容纳 5,000 条各绑定七职业的法术。

调用 `game.system.api.v1`。角色、棋子、检索和法术书返回深冻结的普通数据，不包含活动文档、flags、原骰、账本或可执行回调。

| 方法 | 行为 |
|---|---|
| `getActorSummary(actorId)` | 世界角色基础面板、种族、职业等级、六维、资源、特征生效标志、分支、武器、状态、物品及法术位。异常书目显式报错，不冒充空书。 |
| `getTokenSummary(sceneId,tokenId)` | 当前活动场景可见棋子；同时核对场景、原型、实际 Actor 与参战者，非关联用自身差异值。 |
| `await searchCatalog(query,filters)` | `source` 取 `world/pack/token`，`packType` 取 `Item/Actor` 并限定合集；`type` 取原生条目类型或 `character/npc`，`book/level` 必须同一绑定成立；支持 `size/creatureType/challengeRating/traits/hasSpells/limit`。自建合集保留自定义名；NPC 只用明确登记的 `system.creature` 资料，不按名称猜 CR。 |
| `await requestItemUse(actorId,itemId,targets)` | 指定在线 GM 的活动回合，目标为当前场景 Token ID；未传目标时列出 GM 当前选择。仅返回 `pending` 与请求号。首次确认只允许投骰和预览；即使世界全自动仍需 GM 明确应用。审批前改变回合、权限或目标即拒绝。详见[独立补丁说明](../../integrations/foundry-mcp-bridge/README.md)。 |
