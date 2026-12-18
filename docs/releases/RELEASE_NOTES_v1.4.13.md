# PF1 Reborn 1.4.13 · 生命恢复修正 / HP recovery fixes

- 单卡休息和时间面板休息都扣除仍在生效的战斗负向等级。
- 治疗、休息和体质恢复以无伤时的生命上限为准，不受仅在受伤时生效的加减值干扰。恢复不会倒扣已有生命。
- 同一次复原解除弱能术或角色身上的临时负向等级并恢复体质时，排除已解除的等级再计算生命变化，保留原有伤势。

Sheet and clock-panel rest now account for active combat drain. Healing and recovery use the unwounded HP limit for both positive and negative conditional rules. When restoration clears combat or persistent temporary negative levels and Constitution damage together, the Constitution adjustment uses only the remaining drain, preserving prior wounds.
