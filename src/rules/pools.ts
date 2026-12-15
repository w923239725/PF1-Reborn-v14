export interface Use {
  key: string;
  stat: "absorb" | "temp" | "guidance";
  amount: number;
  overlapping?: string[];
}

export function consume(uses: Use[], grant: Use | undefined, amount: number) {
  if (!grant || grant.amount<=0 || amount <= 0) return amount;
  const spent = Math.min(amount, grant.amount);
  uses.push({ ...grant, amount: spent });
  return amount - spent;
}

// The original sheet pool predates combat. Additional sources are ordered by cast.
// Leave sheet absorption to remaining(), which also tracks inherited token HP.
export function afterTemporary(uses: Use[], pools: Use[], sheet: number, damage: number) {
  const manual = Math.min(sheet,damage);
  let loss = damage - manual;
  for (const pool of pools) loss = consume(uses,pool,loss);
  return manual + loss;
}
