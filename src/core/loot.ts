import { z } from "zod";
import { guard, type Actor } from "../character/actor";
import { coins, type Wallet } from "../character/rules";
import { ensureSettled, equal } from "../economy/ledger";
import { requireDirector } from "../lab/authority";
import { LabError } from "../lab/settlement";
import { turnWrite } from "../lab/turn";

export async function saveWallet(a:Actor,expected:string,wallet:Wallet) {
  const value=z.record(z.enum(coins),z.int().min(0).max(100000000)).parse(wallet);
  await turnWrite(async()=>{
    requireDirector();
    await ensureSettled();
    requireDirector();guard(a,expected);
    if (a.type!=="loot" || a.system.venue!=="loot" || a.hasPlayerOwner) throw new LabError("Blocked");
    if (!await a.update({"system.wallet":value}) || !equal({...a.system.wallet},value)) throw new LabError("Uncertain");
  });
}
