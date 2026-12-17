import { cn } from "../../character/actor";
import { decision } from "../../governance/policy";
import { currentRequest, scope } from "../../lab/authority";
import { LabError } from "../../lab/settlement";
import { digest } from "../../lab/stamp";
import { esc } from "../../spells/display";
import { ledger, type Entry } from "../ledger";
import { gold } from "../pricing";
import { guaranteed, listing, loadGearIndexes, offer } from "./catalog";
import { id, marketRevision, order, type Order, type Shop, type Listing } from "./config";
import { access, marketAccess } from "./store";

const say=(zh:string,en:string)=>cn()?zh:en;
export const marketNumber=(id:string)=>`#${digest(id).slice(0,8).toUpperCase()}`;
const pair=(m:LabMessage,a:string,b:string)=>a!==b && m.whisper.length===2 && m.whisper.includes(a) && m.whisper.includes(b);
const privateMessage=(m:LabMessage)=>!m.blind && m.isContentVisible && !m.rolls?.length &&
  game.messages.get(m.id)===m && m.whisper.includes(game.user.id);

export function marketEnvelope(m:LabMessage) {
  const author=m.author;
  if (!privateMessage(m) || !id.safeParse(m.id).success || !author || author.isGM || game.users.get(author.id)!==author) return;
  const gm=game.users.get(m.whisper.find(id=>id!==author.id)??"");
  if (!gm?.isGM || !pair(m,author.id,gm.id)) return;
  const parsed=order.safeParse(m.getFlag(scope,"marketOrder"));
  if (parsed.success) return {message:m,author,gm,order:parsed.data};
}
type Envelope=NonNullable<ReturnType<typeof marketEnvelope>>;
type Status="pending"|"settled"|"closed"|"processing"|"expired";
type PendingOrder=Envelope & {number:string; status:Status; row?:Listing};
type Filter={shop:string;buyer?:string;author?:LabUser;key?:string};

function records(filter:Filter,log:Entry[]|undefined,onlyPending:boolean):PendingOrder[] {
  const viewer=game.user,check=decision();
  const spent=new Map(log?.map(e=>[e.request,e.phase]));
  const receipts=new Map<string,LabMessage[]>();
  const orders:Envelope[]=[];
  for (const m of game.messages.values()) {
    if (!privateMessage(m)) continue;
    const ref=id.safeParse(m.getFlag(scope,"marketReceipt"));
    if (!log && ref.success && m.author?.isGM && game.users.get(m.author.id)===m.author) {
      const existing=receipts.get(ref.data);
      if (existing) existing.push(m);
      else receipts.set(ref.data,[m]);
      continue;
    }
    const v=marketEnvelope(m);
    if (!v || v.order.action!=="buy" || v.order.shop!==filter.shop ||
        filter.buyer!==undefined && v.order.buyer!==filter.buyer || filter.key!==undefined && v.order.key!==filter.key ||
        filter.author && v.author!==filter.author || (viewer.isGM ? v.gm!==viewer : v.author!==viewer)) continue;
    orders.push(v);
  }
  const result:PendingOrder[]=[];
  for (const v of orders) {
    const o=v.order;
    try {
      const {shop,config}=access(o.shop,o.buyer,v.author);
      const template=offer(o.key,v.author,check),row=template && listing(shop,config,template);
      const standing=row && standingOrder(config,row,template);
      if (!standing && v.message.getFlag(scope,"marketStanding")!==true) continue;
      const phase=spent.get(v.message.id);
      const receipt=receipts.get(v.message.id)?.some(m=>m.author===v.gm && pair(m,v.author.id,v.gm.id) &&
        m.getFlag(scope,"marketReceiptTerms")===digest(o) &&
        m.getFlag(scope,"writerEpoch")===v.message.getFlag(scope,"writerEpoch"));
      let status:Status="expired";
      if (phase==="done" || receipt) status="settled";
      else if (phase==="undone") status="closed";
      else if (phase) status="processing";
      else if (v.gm.id===game.settings.get(scope,"labGM") && template && row && standing &&
        config.cycle===o.cycle && row.price*o.quantity===o.price && (row.category!=="wand" || o.quantity===1) &&
        marketRevision(config,row,[template.name,template.system,template.cl])===o.revision) {
        try { currentRequest(v.message); status="pending"; }
        catch (error) { if (!(error instanceof LabError) || error.code!=="StaleTurn") throw error; }
      }
      if (!onlyPending || status==="pending") result.push({...v,row,number:marketNumber(v.message.id),status});
    } catch (error) {
      if (!(error instanceof LabError) || !["Unavailable","Conflict","Blocked"].includes(error.code)) throw error;
    }
  }
  return result.sort((a,b)=>a.message.id<b.message.id?-1:a.message.id>b.message.id?1:0);
}

export async function pendingMarket(shop:string,buyer?:string,query="") {
  const viewer=game.user;
  marketAccess(shop,viewer);
  if (buyer!==undefined && !viewer.isGM) access(shop,buyer,viewer);
  const key=query.trim().replace(/^#/,"");
  const [log]=await Promise.all([viewer.isGM?ledger():undefined,loadGearIndexes(viewer)]);
  if (viewer!==game.user) throw new LabError("Conflict");
  marketAccess(shop,viewer);
  return records({shop,buyer},log,!key).filter(r=>!key ||
    r.number.slice(1)===key.toUpperCase() || r.message.id===key);
}

export function relatedOrders(order:Order,author:LabUser,log?:Entry[],except?:string) {
  const {shop,buyer,key}=order;
  return records({shop,buyer,key,author},log,true).filter(r=>r.message.id!==except);
}

export function standingOrder(config:Shop,row:Listing,template:Parameters<typeof guaranteed>[1]|undefined) {
  return row.state==="buy" && row.remaining===undefined && !!template && guaranteed(config,template);
}

export function orderLabel(r:PendingOrder,full=false) {
  const state={
    pending:game.user.isGM?say("待批","Pending approval"):say("待批 / 未收到成交回执","Pending / no settlement receipt"),
    settled:say("已收到成交回执","Settlement recorded"),closed:say("已撤回","Reversed"),
    processing:say("结算中，待核对","Settlement needs reconciliation"),expired:say("报价已失效","Quote expired")
  }[r.status];
  return `${r.number}${full?` (${r.message.id})`:""} · ${state}`+
    (r.row?` · ${r.row.name} × ${r.order.quantity} · ${gold(r.order.price)}`:"");
}

export function mergeNote(peers:PendingOrder[],gm=false) {
  if (!peers.length) return gm?"":say(
    "\n如需多件，请填写同一订单的数量；每次提交都会另发申请。",
    "\nEnter the full quantity in one order. Each submission sends a separate request.");
  const counts=peers.map(r=>`${r.number} × ${r.order.quantity}`).join(" · ");
  return gm?say(
    `\n同一申请人和角色还有待批订单：${counts}。本次只批当前短号；若原意是并单，请先与申请人核对，不要逐单误批。`,
    `\nOther pending orders for this requester and character: ${counts}. This approves only the selected number. If the orders were meant to be combined, check with the requester first.`)
    :say(
      `\n该角色已有同款待批申请：${counts}。请优先核对原申请；继续会发独立新单，不会合并。`,
      `\nThis character already has pending orders for this item: ${counts}. Check those first. Continuing sends a separate order; it will not merge them.`);
}

export async function sendMarketReceipt(messageId:string,user:LabUser,expected:Order,epoch:unknown) {
  const sent=await foundry.documents.ChatMessage.create({whisper:[user.id,game.user.id],
    content:`<p>${esc(`${marketNumber(messageId)} · ${say("已成交","Settled")}`)}</p>`,
    flags:{[scope]:{marketReceipt:messageId,marketReceiptTerms:digest(expected),writerEpoch:epoch}}});
  if (!sent) throw new LabError("Uncertain");
}
