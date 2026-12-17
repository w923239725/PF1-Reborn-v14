import { hasLiveReference, interrupted, ledger, type Entry, type Step } from "../economy/ledger";
import { total } from "../economy/pricing";
import { scope, writerEpoch } from "../lab/authority";
import { LabError } from "../lab/settlement";
import { confirm } from "../spells/display";
import { checkClear, clearEncounter, prepActorStamp } from "./generate";
import { guard, readLootPrep, requirePrep, retirePrep, say, type Batch } from "./store";

function moved(step:Step) {
  if (step.kind==="wallet") return total(step.after)-total(step.before);
  if (step.kind==="item") return Number(step.after?.system.quantity??0)-Number(step.before?.system.quantity??0);
  return 0;
}
function distributed(entries:Entry[],lootId:string) {
  return entries.some(e=>e.phase==="done" && (!e.purpose || e.purpose==="quarter") && !e.job && e.steps.some(out=>
    out.actor===lootId && moved(out)<0 && e.steps.some(into=>into.actor!==lootId && into.kind===out.kind && moved(into)>0)));
}
async function prepare(b:Batch,lootId:string,epoch:string) {
  const entries=await ledger();
  const chest=game.actors.get(lootId);
  if (!chest || interrupted(entries)) throw new LabError("Conflict");
  const paid=distributed(entries,lootId);
  // An impact receipt needs the exact projection even if the linked actor is kept.
  if (entries.some(e=>e.phase!=="undone" && e.steps.some(s=>s.kind==="impact" &&
      s.scene===b.scene && b.tokens.includes(s.token)))) throw new LabError("Conflict");
  const verify=()=>{
    guard();
    if (writerEpoch()!==epoch || game.actors.get(lootId)!==chest || chest.isToken || chest.type!=="loot" ||
        chest.system.venue!=="loot" || chest.getFlag(scope,"prepBatch")!==b.id) throw new LabError("Conflict");
    const empty=total({...chest.system.wallet})===0 && [...chest.items].every(i=>
      i.type==="gear" && i.system.quantity===0 && i.system.identified!==false && !i.system.seal && !i.system.reserved);
    requirePrep(paid || empty,"请先完成分赃、扫库或清空宝箱；结案不会自动转账。",
      "Distribute or empty this chest first. Closing does not transfer any loot.");
  };
  const mode={verify,keepActor:(actor:foundry.documents.Actor)=>
    // Keep the original account, including zero stacks, residues and any seal,
    // so custody/undo can still resolve the receipts by their original IDs.
    actor===chest || !b.actorStamps?.[actor.id] || hasLiveReference(actor.id) ||
    entries.some(e=>e.job?.actor===actor.id || e.mask?.checks?.some(k=>k.appraiserActorId===actor.id || k.containerId===actor.id)) ||
    prepActorStamp(actor)!==b.actorStamps[actor.id]};
  checkClear(b,mode);
  return ()=>clearEncounter(b,mode);
}

export async function canCloseLootEncounter(lootId:string):Promise<boolean> {
  try {
    guard();
    const epoch=writerEpoch();
    await prepare(await readLootPrep(lootId),lootId,epoch);
    return true;
  } catch {
    return false;
  }
}

export async function closeLootEncounter(lootId:string):Promise<void> {
  guard();
  const epoch=writerEpoch(),b=await readLootPrep(lootId);
  await prepare(b,lootId,epoch);
  if (!await confirm(say("确认结案并退役遭遇","Close and retire encounter"),`${b.title}\n${say(
    "清除核验过的临时棋子、战斗及克隆地图；保留原宝箱、余额、余货、密封与账本，不撤回分赃或扫库。被改动或有账本引用的临时角色保留。",
    "Remove verified temporary tokens, combat and scene copy. Keep the original chest, any balance, stock, seals and ledger. Do not reverse payouts or sweeps. Changed or ledger-referenced temporary actors are retained.")}`)) return;
  await retirePrep(lootId,b,row=>prepare(row,lootId,epoch));
  ui.notifications.info(say("遭遇已结案，收益保留。","Encounter closed. Loot and receipts were retained."));
}
