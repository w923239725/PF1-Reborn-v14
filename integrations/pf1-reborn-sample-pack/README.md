# Field Notes / 野外笔记

为 Foundry VTT 14.360 上的 PF1 Reborn 提供可独立安装的原创双语示例。运行内容只有 `module.json` 和两套原生 LevelDB 合集，不加载 JavaScript、宏或房规。两个合集均允许玩家观察。内容固定为 L4 手裁；法术的法师 1 环绑定用于检索和选用，不自动结算效果。

## 构建与安装

1. 安装仓库依赖后，在仓库根目录运行 `node integrations/pf1-reborn-sample-pack/build.mjs`（Node.js 22.12+）。该脚本使用已安装的 `@foundryvtt/foundryvtt-cli`，生成 `dist/pf1-reborn-sample-pack/` 和 `dist/pf1-reborn-sample-pack.zip`。可传入一个输出目录作为参数。产物不纳入源码，构建也不会读取或改写系统安装包。
2. 将生成的模块目录复制到 Foundry 用户数据的 `Data/modules/`，或将 ZIP 解压到 `Data/modules/`。最终路径应为 `Data/modules/pf1-reborn-sample-pack/module.json`。
3. 打开 PF1 Reborn 世界，在模块管理中启用 **PF1 Reborn · Field Notes / 野外笔记**，并重载世界。请勿将此模块解压至 `Data/systems/`。

## 演示

- 从合集 `items` 导入 **Cloudstitch Satchel / 云缝挎包**（125 cp、1.5 lb）和 **Chalkpause Stride / 驻足留痕**。同一合集另有种族、职业、技能、特征，以及 **Margin Motes / 页边微芒**。
- 从合集 `actors` 导入 **Foldglow Wisp / 折纸微灵**。这只训练 NPC 的生命值、护甲等级和速度为原生角色数据，从角色目录打开即可查看。
- 禁用模块并重载后，合集与注册的双语索引不再可用。已经导入世界的独立文档不会随模块卸载被删除：例如上述装备的价格、重量和训练 NPC 的生命值仍保留在卡上。

`module.json` 中的 `flags["pf1-reborn"].contentPack` 是双语名称、描述和来源的源码。构建器按相同 `docId` 编译合集，并保存英文名称、纯文本摘要、内容 ID 和书目；中文展示由 PF1 Reborn 的内容注册处理。原生卡和索引不含规则书摘抄。
