export const energyTypes = ["acid", "cold", "electricity", "fire", "sonic"] as const;
export type EnergyType = typeof energyTypes[number];
export type DamageType = "physical" | EnergyType;

export interface Mitigation {
  type: DamageType;
  amount: number;
  immune: boolean;
}

export function isDamageType(value: unknown): value is DamageType {
  return value === "physical" || energyTypes.some(type => value === type);
}

// One homogeneous packet per hit. This is not a per-die or per-critical-group reduction.
export function mitigate(amount: number, guard: Mitigation, touch: boolean) {
  if (!isDamageType(guard.type) || !Number.isSafeInteger(guard.amount) || guard.amount < 0 ||
      typeof guard.immune !== "boolean" || !Number.isSafeInteger(amount) || amount < 0) {
    throw new RangeError("Invalid damage or defense");
  }
  if (guard.type === "physical") {
    if (touch) return amount;
  } else if (guard.immune) return 0;
  return Math.max(0, amount - guard.amount);
}
