import { checkGM, scope, writerEpoch } from "../../lab/authority";
import { LabError } from "../../lab/settlement";
import { digest } from "../../lab/stamp";
import { order, type Order } from "./config";
import type { Entry } from "../ledger";

export const marketNumber=(id:string)=>`#${digest(id).slice(0,8).toUpperCase()}`;
export function receiptFor(user:LabUser,expected:Order,epoch:unknown) {
  return {user:user.id,terms:digest(expected),epoch:typeof epoch==="string"?epoch:""};
}
export type MarketReceipt=ReturnType<typeof receiptFor>;

const history=()=>game.settings.get(scope,"marketReversalEpochs")??[];
export function authorizedReversal(m:LabMessage) {
  const epoch=m.getFlag(scope,"reversalEpoch");
  return !!m.author?.isGM && typeof epoch==="string" && epoch.startsWith(`${m.author.id}:`) &&
    (epoch===writerEpoch() || history().includes(digest(epoch)));
}

export async function sendMarketReceipt(request:string,receipt:MarketReceipt,closed=false) {
  const zh=game.i18n.lang==="cn";
  const label=closed?(zh?"已撤回":"Reversed"):(zh?"已成交":"Settled");
  const sent=await foundry.documents.ChatMessage.create({whisper:[receipt.user,game.user.id],
    content:`<p>${marketNumber(request)} · ${label}</p>`,
    flags:{[scope]:{marketReceipt:request,marketReceiptTerms:receipt.terms,writerEpoch:receipt.epoch,
      ...(closed && {marketReversed:true,reversalEpoch:writerEpoch()})}}});
  if (!sent) throw new LabError("Uncertain");
}

export function needsReversal(entry:Entry) {
  return entry.phase==="undone" && !entry.reversalSent && !!entry.request && !entry.purpose && !entry.job &&
    (!!entry.market || game.messages?.get(entry.request)?.getFlag(scope,"marketStanding")===true);
}
export async function notifyReversal(entry:Entry) {
  if (!entry.request || !needsReversal(entry)) return;
  checkGM();
  let receipt=entry.market;
  if (!receipt) {
    // 1.4.40 did not persist the recipient. Only reuse a matching private order and settlement.
    const m=game.messages?.get(entry.request),author=m?.author;
    if (!m || !author || author.isGM || !m.isContentVisible || !m.getFlag(scope,"marketStanding")) return;
    const result=order.safeParse(m.getFlag(scope,"marketOrder"));
    if (!result.success || result.data.action!=="buy") return;
    receipt=receiptFor(author,result.data,m.getFlag(scope,"writerEpoch"));
    const terms=receipt.terms;
    if (![...game.messages.values()].some(r=>r.author?.id===entry.gm && r.isContentVisible && r.whisper.includes(author.id) &&
      r.getFlag(scope,"marketReceipt")===m.id && r.getFlag(scope,"marketReceiptTerms")===terms)) return;
  }
  if (!game.users.has(receipt.user)) return;
  // A lost acknowledgement can leave an already delivered receipt in the chat collection.
  for (const m of game.messages.values()) {
    if (!m.author?.isGM || !m.isContentVisible || m.blind || m.whisper.length!==2 ||
        !m.whisper.includes(receipt.user) || !m.whisper.includes(m.author.id) ||
        m.getFlag(scope,"marketReceipt")!==entry.request || m.getFlag(scope,"marketReversed")!==true ||
        m.getFlag(scope,"marketReceiptTerms")!==receipt.terms || m.getFlag(scope,"writerEpoch")!==receipt.epoch) continue;
    if (m.author.id===entry.gm || authorizedReversal(m)) return true;
  }
  if (entry.gm!==game.user.id) {
    // Record one writer epoch per handoff, never order IDs, amounts or recipients.
    checkGM();
    const epoch=writerEpoch(),key=digest(epoch),known=history();
    if (!known.includes(key)) await game.settings.set(scope,"marketReversalEpochs",[...known,key]);
    checkGM();
    if (writerEpoch()!==epoch || !history().includes(key)) throw new LabError("Uncertain");
  }
  await sendMarketReceipt(entry.request,receipt,true);
  return true;
}
