# PF1 Reborn 1.4.14 · 生命上限修正 / HP limits

扎营和长期照料按无伤上限及生效中的战斗负向等级计算，负数参数不再抬高上限。体质伤害独立计算，避免受伤房规重复扣血，或同时增加负向等级时漏扣生命。先受体质伤还是先受弱能，不再改变同批复原后的原有伤势。

Camp and long-term care use the unwounded HP limit and active combat drain. Negative drain inputs cannot raise the limit. Constitution changes are calculated independently so conditional HP adjustments do not double-charge damage or erase a simultaneous drain. Restoring both effects preserves prior wounds in either order.
