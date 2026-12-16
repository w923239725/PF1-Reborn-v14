import type { AttackResult } from "../rules/attack";

// The original Phase 0 fixture is independent of adjudicated attacks.
export const testLoss = 2;

export interface Snapshot {
  target: string;
  hp: number;
  temp: number;
  tempInherited: boolean;
  head: string | null;
  inherited: boolean;
}

export interface Receipt {
  id: string;
  gm: string;
  player: string;
  target: string;
  loss: number;
  absorbed?: number;
  tempInherited?: boolean;
  inherited: boolean;
  status: "applied" | "undone" | "resolved";
  attack?: AttackResult;
  packets?:{type:string;amount:number}[];
  uses?: AttackResult["uses"];
}

export type Failure = "Unavailable" | "Invalid" | "InvalidRoll" | "RollMismatch" | "MissingDefense" |
  "MissingCMB" | "InvalidNumber" | "Unsaved" |
  "Conflict" | "Duplicate" | "Uncertain" | "StaleTurn" | "Blocked" | "Terrain" | "Speed" | "InvalidTurn" |
  "Manual" | "Pending" | "NoReaction" | "NoSlots" | "MissingSave";

export class LabError extends Error {
  constructor(readonly code: Failure) {
    super(code);
  }
}

export function requireWriter(current: string, designated: string, isGM: boolean, connected: boolean) {
  if (!connected || !isGM || !designated || designated !== current) throw new LabError("Unavailable");
}

export function remaining({ hp, temp }: Snapshot, loss: number) {
  if (!Number.isSafeInteger(loss) || loss < 0 || !Number.isSafeInteger(hp) ||
      !Number.isSafeInteger(temp) || temp < 0) throw new LabError("InvalidNumber");
  const absorbed = Math.min(temp, loss);
  const value = hp - (loss - absorbed);
  if (!Number.isSafeInteger(value)) throw new LabError("InvalidNumber");
  return { value, temp: temp - absorbed };
}

export function plan(id: string, gm: string, player: string, preview: Snapshot, live: Snapshot,
                     attack?: AttackResult): Receipt {
  if (preview.target !== live.target || preview.hp !== live.hp || preview.head !== live.head ||
      preview.inherited !== live.inherited || preview.temp !== live.temp || preview.tempInherited !== live.tempInherited) {
    throw new LabError("Conflict");
  }
  const loss = attack ? attack.loss : testLoss;
  const after = remaining(live, loss);
  // Actor flags replicate to observers. Keep GM-only sources and immunities off the shared receipt.
  const shared=attack && {...attack};
  if (shared) {
    delete shared.notes;
    delete shared.imageHit;
    delete shared.imageRoll;
    delete shared.smiteHit;
    delete shared.criticalImmune;
    delete shared.confirmed;
    delete shared.grappleCheck;
    delete shared.mixed;
  }
  return {
    id, gm, player, target: live.target, inherited: live.inherited, loss,
    absorbed: live.temp - after.temp, tempInherited: live.tempInherited,
    status: loss || attack?.uses?.length ? "applied" : "resolved", ...(shared && { attack:shared, uses: shared.uses })
  };
}

export function undoValue(receipt: Receipt, gm: string, live: Snapshot) {
  // Receipts written before temporary HP support affected real HP only.
  const absorbed = receipt.absorbed === undefined ? 0 : receipt.absorbed;
  const hpLoss = receipt.loss - absorbed;
  if (!live.head || receipt.id !== live.head || receipt.gm !== gm || receipt.target !== live.target ||
      receipt.status !== "applied" || !Number.isSafeInteger(receipt.loss) || receipt.loss < 0 ||
      (!receipt.loss && !receipt.uses?.length) ||
      (receipt.attack ? (receipt.loss > 0 && !receipt.attack.hit) || receipt.attack.loss !== receipt.loss : receipt.loss !== testLoss) ||
      !Number.isSafeInteger(absorbed) || absorbed < 0 || absorbed > receipt.loss ||
      (absorbed > 0 && (live.tempInherited || typeof receipt.tempInherited !== "boolean")) ||
      (hpLoss > 0 && live.inherited) || !Number.isSafeInteger(live.temp) || live.temp < 0 ||
      typeof receipt.inherited !== "boolean" || !Number.isSafeInteger(live.hp) ||
      !Number.isSafeInteger(live.hp + hpLoss) || !Number.isSafeInteger(live.temp + absorbed)) {
    throw new LabError("Conflict");
  }
  return { value: live.hp + hpLoss, temp: live.temp + absorbed };
}

// Reject concurrent submissions instead of queuing a stale approval behind another write.
export function singleWriter() {
  let busy = false;
  return async (write: () => Promise<void>) => {
    if (busy) throw new LabError("Conflict");
    busy = true;
    try {
      await write();
    } finally {
      busy = false;
    }
  };
}
