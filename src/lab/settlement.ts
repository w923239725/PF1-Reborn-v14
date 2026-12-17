import type { AttackResult } from "../rules/attack";
import { digest } from "./stamp";

// The original Phase 0 fixture is independent of adjudicated attacks.
export const testLoss = 2;

export interface Snapshot {
  target: string;
  hp: number;
  temp: number;
  tempInherited: boolean;
  head: string | null;
  inherited: boolean;
  nonlethal?: number;
  nonlethalInherited?: boolean;
  dead?: true;
  deadInherited?: boolean;
  stable?:boolean;
  stableInherited?:boolean;
}

export type HealthWrite = { value: number; temp: number; nonlethal?: number; dead?: true; stable?:boolean };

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
  vitals?: { before: string; after: string; nonlethalInherited?: boolean; stableInherited?:boolean };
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

function validNonlethal(value: number) {
  return Number.isSafeInteger(value) && value >= 0 && value <= 1000000;
}

export function attackVitals(live: Snapshot, attack: AttackResult, sealed?: true): HealthWrite {
  const nonlethal = (live.nonlethal ?? 0) + Number(attack.minimumNonlethal === true);
  if (!validNonlethal(nonlethal)) throw new LabError("InvalidNumber");
  return { ...remaining(live, attack.loss), nonlethal, dead: live.dead ?? sealed,
    ...(live.stable!==undefined && {stable:live.stable && attack.loss<=live.temp}) };
}

// Shared Actor flags carry only state fingerprints, never HP or death snapshots.
function vitalStamp(id: string, target: string, { value, temp, nonlethal, dead,stable }: HealthWrite) {
  // Older receipts predate stability; keep their exact five-element fingerprint.
  return digest([id, target, value, temp, nonlethal ?? 0, dead === true,...(stable===undefined?[]:[stable])]);
}

export function plan(id: string, gm: string, player: string, preview: Snapshot, live: Snapshot,
                     attack?: AttackResult, sealed?: true): Receipt {
  if (preview.target !== live.target || preview.hp !== live.hp || preview.head !== live.head ||
      preview.inherited !== live.inherited || preview.temp !== live.temp || preview.tempInherited !== live.tempInherited ||
      preview.nonlethal !== live.nonlethal || preview.nonlethalInherited !== live.nonlethalInherited ||
      preview.dead !== live.dead || preview.deadInherited !== live.deadInherited ||
      preview.stable!==live.stable || preview.stableInherited!==live.stableInherited) {
    throw new LabError("Conflict");
  }
  const loss = attack ? attack.loss : testLoss;
  const newSeal=sealed && !live.dead;
  if (newSeal && !attack?.hit) throw new LabError("Conflict");
  const after = attack ? attackVitals(live, attack, sealed) : remaining(live, loss);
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
    status: loss || attack?.minimumNonlethal || attack?.uses?.length || newSeal ? "applied" : "resolved",
    ...(shared && {
      attack: shared, uses: shared.uses,
      vitals: {
        before: vitalStamp(id, live.target, { value: live.hp, temp: live.temp, nonlethal: live.nonlethal, dead: live.dead, stable:live.stable }),
        after: vitalStamp(id, live.target, after),
        ...(live.stable!==undefined && {stableInherited:live.stableInherited??false}),
        ...(shared.minimumNonlethal && { nonlethalInherited: live.nonlethalInherited ?? true })
      }
    })
  };
}

export function undoValue(receipt: Receipt, gm: string, live: Snapshot): HealthWrite {
  // Receipts written before temporary HP support affected real HP only.
  const absorbed = receipt.absorbed === undefined ? 0 : receipt.absorbed;
  const hpLoss = receipt.loss - absorbed;
  const proof = receipt.vitals;
  const minimum = proof !== undefined && receipt.attack?.minimumNonlethal === true;
  const sealOnly=!!(proof && receipt.attack?.hit && live.dead && !live.deadInherited && proof.before!==proof.after);
  if (!live.head || receipt.id !== live.head || receipt.gm !== gm || receipt.target !== live.target ||
      receipt.status !== "applied" || !Number.isSafeInteger(receipt.loss) || receipt.loss < 0 ||
      (!receipt.loss && !minimum && !receipt.uses?.length && !sealOnly) ||
      (receipt.attack ? ((receipt.loss > 0 || minimum) && !receipt.attack.hit) ||
        receipt.attack.loss !== receipt.loss : receipt.loss !== testLoss) ||
      !Number.isSafeInteger(absorbed) || absorbed < 0 || absorbed > receipt.loss ||
      (absorbed > 0 && (live.tempInherited || typeof receipt.tempInherited !== "boolean")) ||
      (hpLoss > 0 && live.inherited) || !Number.isSafeInteger(live.temp) || live.temp < 0 ||
      typeof receipt.inherited !== "boolean" || !Number.isSafeInteger(live.hp) ||
      !Number.isSafeInteger(live.hp + hpLoss) || !Number.isSafeInteger(live.temp + absorbed)) {
    throw new LabError("Conflict");
  }
  const after: HealthWrite = { value: live.hp + hpLoss, temp: live.temp + absorbed };
  if (proof === undefined) return after;

  const nonlethal = live.nonlethal ?? 0;
  if (proof?.stableInherited!==undefined) {
    if (typeof live.stable!=="boolean" || typeof proof.stableInherited!=="boolean") throw new LabError("Conflict");
    after.stable=live.stable;
  }
  if (live.nonlethal!==undefined || minimum) after.nonlethal=nonlethal-Number(minimum);
  if (!proof || !receipt.attack || !validNonlethal(nonlethal) || !validNonlethal(after.nonlethal??0) ||
      (minimum && (live.nonlethalInherited || typeof proof.nonlethalInherited !== "boolean")) ||
      proof.after !== vitalStamp(receipt.id, live.target, { value: live.hp, temp: live.temp, nonlethal, dead: live.dead,stable:after.stable })) {
    throw new LabError("Conflict");
  }
  // Only real HP loss can end stability. A hit can add, never clear, a death seal.
  for (const stable of hpLoss>0 && after.stable===false?[false,true]:[after.stable]) {
    for (const dead of live.dead?[undefined,true] as const:[undefined]) {
      const prior={...after,...(dead && {dead}),...(stable!==undefined && {stable})};
      if (proof.before===vitalStamp(receipt.id,live.target,prior)) return prior;
    }
  }
  throw new LabError("Conflict");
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
