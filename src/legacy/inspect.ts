type RecordData = Record<string, unknown>;

function record(value: unknown): value is RecordData {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function integer(value: unknown, path: string): number {
  if (typeof value !== "number" || !Number.isSafeInteger(value)) {
    throw new Error(`${path} 缺失或不是整数，请在旧版角色卡中核对。`);
  }
  return value;
}

// Only inspect the exported source. PF1's prepared HP totals are not stored here.
export function inspectLegacyActor(input: unknown) {
  if (!record(input) || (input.type !== "character" && input.type !== "npc")) {
    throw new Error("请选择单个玩家角色或 NPC 的导出文件。");
  }
  const stats = input._stats;
  const exported = record(stats) && record(stats.exportSource) ? stats.exportSource : undefined;
  const version = exported && ("systemId" in exported || "coreVersion" in exported || "systemVersion" in exported)
    ? exported : stats;
  if (!record(version) || version.systemId !== "pf1" || version.systemVersion !== "11.11" ||
      version.coreVersion !== "13.351") {
    throw new Error("无法确认来源是 Foundry 13.351 和 PF1 11.11，已停止检查。");
  }
  const attributes = record(input.system) && input.system.attributes;
  const hp = record(attributes) && attributes.hp;
  if (!record(hp)) throw new Error("找不到旧版生命值记录。");
  return {
    角色类型: input.type === "character" ? "玩家角色" : "非玩家角色",
    生命值偏移: integer(hp.offset, "hp.offset"),
    临时生命值: integer(hp.temp, "hp.temp"),
    非致命伤害: integer(hp.nonlethal, "hp.nonlethal"),
    待核对: [
      "当前生命和上限须从旧版运行中的角色卡核对，不能把偏移量当成当前生命。",
      "本报告不包含地图上独立棋子的变化，也不代表其他字段可以迁移。"
    ]
  };
}
