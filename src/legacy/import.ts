import { inspectLegacyActor } from "./inspect";

function record(value: unknown): value is Record<string, unknown> {
  return !!value && typeof value === "object" && !Array.isArray(value);
}

export function inspectSource(data: unknown, world: string) {
  const hp = inspectLegacyActor(data);
  world = world.trim().toLowerCase();
  if (!record(data) || !record(data.system) || !record(data.system.attributes) ||
      typeof data.name !== "string" || !data.name.trim() || data.name.length > 128 ||
      !/^[a-z0-9_-]{1,80}$/.test(world) || !Array.isArray(data.items)) throw new Error("Invalid source");
  const exported = record(data._stats) && data._stats.exportSource;
  const uuid = record(exported) && typeof exported.uuid === "string" ? exported.uuid : "";
  const fromExport = /^Actor\.([A-Za-z0-9]{16})$/.exec(uuid)?.[1];
  const id = data._id ?? fromExport;
  if (typeof id !== "string" || !/^[A-Za-z0-9]{16}$/.test(id) || (fromExport && id !== fromExport) ||
      (record(exported) && (["worldId","world"].some(k => k in exported &&
        (typeof exported[k] !== "string" || exported[k].toLowerCase() !== world)) || ("uuid" in exported && !fromExport))) ||
      hp.临时生命值 < 0 || hp.非致命伤害 < 0) throw new Error("Invalid identity or HP");
  const land = data.system.attributes.speed;
  const base = record(land) && record(land.land) ? land.land.base : null;
  const speed = typeof base === "number" && Number.isSafeInteger(base) && base >= 0 ? base : null;
  const classes = data.items.filter(i => record(i) && i.type === "class").map(i => `${i.name} (${i.system?.level ?? "?"})`);
  return {
    key: `pf1:${world}:${id}`, name: data.name.trim(), type: data.type === "npc" ? "npc" : "character",
    offset: hp.生命值偏移, temp: hp.临时生命值, nonlethal: hp.非致命伤害, speed,
    classes, items: data.items.length
  };
}

export function confirmedHP(input: unknown) {
  if (typeof input === "number" && Number.isSafeInteger(input)) return input;
  if (typeof input !== "string" || !/^-?\d+$/.test(input.trim())) throw new Error("Missing confirmed HP");
  return Number(input);
}

export function mapSource(source: ReturnType<typeof inspectSource>, value: number, max: number) {
  if (![value, max].every(Number.isSafeInteger) || max < 1 || value > max) throw new Error("Invalid confirmed HP");
  return {
    name: source.name, type: source.type, ownership: { default: 0 },
    system: { hp: { value, max, temp: source.temp }, speed: source.speed }
  };
}

export async function fingerprint(text: string) {
  const bytes = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(text));
  return Array.from(new Uint8Array(bytes), n => n.toString(16).padStart(2, "0")).join("");
}
