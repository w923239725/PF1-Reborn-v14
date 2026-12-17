# 1.4.27 · 召唤与变形撤销 / Summons and forms recovery

GM 重新进入世界时，系统会等私密战斗记录加载完再处理相关批次，避免误删撤销凭据或撤掉已成功的召唤。施法者棋子离场后，仍可撤销对应的变形。若落图过程中施法者移动，或新棋子的位置、占格或楼层与选择不符，系统会取消这次落放，保留同批已成功的棋子。

Batch cleanup waits for private combat history. A matching transformation can be reversed after its token leaves the scene. Placement now checks the caster and the resulting token before accepting a new summon.

保留 1.4.26 导入兼容。 / Imports from 1.4.26 remain supported.
