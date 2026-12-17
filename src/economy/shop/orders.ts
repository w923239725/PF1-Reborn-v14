import { cn } from "../../character/actor";
import { decision } from "../../governance/policy";
import { checkGM, currentRequest, scope, writer, writerEpoch } from "../../lab/authority";
import { LabError } from "../../lab/settlement";
import { turnWrite } from "../../lab/turn";
import { requireWholeGear } from "../../lab/capacity";
import { confirm, esc, input } from "../../spells/display";
import { assertNative, commit, ensureSettled, equal, goods, ledger, walletStep, type Entry, type Step } from "../ledger";
import { cp, gold, total } from "../pricing";
import { t } from "../trade";
import { intent, marketRevision, order, type Intent, type Listing, type Order, type Shelf } from "./config";
import { buyRows, listing, loadGearIndexes, offer, resale } from "./catalog";
import { purchaseStep, saleStep, stockStep } from "./checkout";
import { marketEnvelope, marketNumber, mergeNote, relatedOrders, standingOrder } from "./pending";
import { receiptFor, sendMarketReceipt } from "./receipt";
import { access, readOnly, replaceStore, store } from "./store";

const say=(zh:string,en:string)=>cn()?zh:en;
export async function shelf(shopId:string,buyerId:string):Promise<Shelf> {
  const user=game.user;
  access(shopId,buyerId,user);
  const loaded=await loadGearIndexes(user);
  if (game.user!==user) throw new LabError("Conflict");
  const {shop,buyer,config}=access(shopId,buyerId,user),check=decision();
  const buy=buyRows(shop,config,user,check,loaded),sell:Listing[]=[];
  if (config.buyback) for (const item of buyer.items) {
    const row=resale(item,user,config,check);
    if (row) sell.push(row);
  }
  return {shop:shop.id,buyer:buyer.id,name:shop.name,cycle:config.cycle,readOnly:readOnly(),chance:config.chance,
    mode:config.mode,purchaseLimit:config.purchaseLimit,buyback:config.buyback,balance:total(buyer.system.wallet),buy,sell};
}

function terms(o:Order,name:string) {
  const action=o.action==="buy"?say("购买","Buy"):o.action==="sell"?say("回收","Sell"):say("询货","Check stock");
  return `${game.actors.get(o.shop)!.name} · ${game.actors.get(o.buyer)!.name}\n${action} · ${name} × ${o.quantity} · ${gold(o.price)}`;
}
function values(o:Order):Intent {
  return {shop:o.shop,buyer:o.buyer,key:o.key,quantity:o.quantity,action:o.action};
}

// Recompute from world documents under the writer lock. No price, status or inventory data is trusted from chat.
function resolve(v:Intent,user:LabUser) {
  const {shop,buyer,config}=access(v.shop,v.buyer,user),check=decision();
  const item=v.action==="sell"?buyer.items.get(v.key):undefined;
  const template=v.action!=="sell"?offer(v.key,user,check):undefined;
  const row=item?resale(item,user,config,check):template && listing(shop,config,template);
  if (!row || row.state!==v.action || v.quantity>(row.remaining??1000000) ||
      (v.action==="probe" || row.category==="wand") && v.quantity!==1) throw new LabError("Blocked");
  if (item) requireWholeGear(item,v.quantity);
  const price=cp.parse(row.price*v.quantity);
  if (!price || v.action==="sell" && price>config.purchaseLimit || v.action==="buy" && price>total(buyer.system.wallet))
    throw new LabError("Blocked");
  // The signed policy includes the edit counter, even if a GM restores previous terms.
  const revision=marketRevision(config,row,
    item?[item.id,item._stats.modifiedTime,goods(item)]:[template!.name,template!.system,template!.cl]);
  const quote=order.parse({...v,price,revision,cycle:config.cycle});
  return {quote,shop,buyer,config,item,template,row};
}

async function preview(raw:Intent,user:LabUser) {
  const v=intent.parse(raw);
  access(v.shop,v.buyer,user);
  if (v.action!=="sell") await loadGearIndexes(user,v.key);
  if (user!==game.user) throw new LabError("Conflict");
  return resolve(v,user);
}

export async function quoteVirtualShop(raw:Intent) {
  const {quote,row}=await preview(raw,game.user);
  return Object.freeze({...quote,name:row.name,unit:row.price,readOnly:readOnly()});
}

function authenticated(m:LabMessage) {
  checkGM();assertNative("trade");
  currentRequest(m);
  const envelope=marketEnvelope(m);
  if (!envelope || envelope.gm!==game.user) throw new LabError("Unavailable");
  return {user:envelope.author,request:envelope.order};
}

function recheck(expected:Order,user:LabUser,m?:LabMessage) {
  checkGM();assertNative("trade");
  if (m) {
    const current=authenticated(m);
    if (current.user!==user || !equal(expected,current.request)) throw new LabError("Conflict");
  } else if (user!==game.user) throw new LabError("Unavailable");
  const live=resolve(values(expected),user);
  if (!equal(live.quote,expected)) throw new LabError("Conflict");
  return live;
}
async function checkout(expected:Order,user:LabUser,m?:LabMessage,guard?:(log:Entry[])=>void) {
  const reviewer=game.user,epoch=m?.getFlag(scope,"writerEpoch");
  const market=m && guard?receiptFor(user,expected,epoch):undefined;
  await commit("trade",m?.id,log=>{
    const {buyer,shop,quote,row,template,item}=recheck(expected,user,m);
    guard?.(log);
    const steps:Step[]=[];
    if (quote.action==="sell" && item) {
      steps.push(saleStep(buyer,item,quote.quantity),walletStep(buyer,quote.price));
    } else if (quote.action==="buy" && template) {
      if (row.remaining!==undefined) steps.push(stockStep(shop,quote.key,quote.quantity));
      steps.push(walletStep(buyer,-quote.price),purchaseStep(buyer,template,quote.quantity));
    } else throw new LabError("Invalid");
    return {steps,summary:terms(quote,row.name),deal:{shop:shop.id,buyer:buyer.id,action:quote.action},...(market && {market})};
  });
  ui.notifications.info(t("settled"));
  if (m && market) {
    if (game.user!==reviewer) throw new LabError("Uncertain");
    await sendMarketReceipt(m.id,market);
  }
}

async function probe(expected:Order,user:LabUser,m?:LabMessage) {
  const initial=recheck(expected,user,m);
  const auto=initial.config.mode==="roll";
  let allow=false;
  if (!auto) {
    const data=await input(say("裁定供货","Decide availability"),`<p>${esc(terms(expected,initial.row.name))}</p>
      <select name="decision" required><option value="yes">${say("本周期有货","Available this cycle")}</option>
      <option value="no">${say("本周期缺货","Unavailable this cycle")}</option></select>`);
    if (!data) return;
    if (data.decision!=="yes" && data.decision!=="no") throw new LabError("Invalid");
    allow=data.decision==="yes";
  }
  await turnWrite(async()=>{
    await ensureSettled();
    const {shop,config,row}=recheck(expected,user,m);
    const key=expected.key;
    let roll:foundry.dice.Roll|undefined;
    let before=config;
    if (auto) {
      // Reserve before rolling. A disconnect leaves an explicit pending entry, never a second roll.
      before={...config,probeLog:{...config.probeLog,[key]:"pending"}};
      await replaceStore(shop,config,before);
      roll=await new foundry.dice.Roll("1d100").evaluate({allowInteractive:false});
      if (!Number.isInteger(roll.total) || roll.total<1 || roll.total>100) throw new LabError("InvalidRoll");
      allow=roll.total<=config.chance;
    }
    const result=roll?(allow?roll.total:-roll.total):allow;
    await replaceStore(shop,before,{...before,probeLog:{...before.probeLog,[key]:result}});
    if (store(shop).probeLog[key]!==result) throw new LabError("Uncertain");
    const note=`${shop.name} · ${row.name} · ${allow?say("有货","Available"):say("本周期缺货","Out this cycle")}`;
    if (!await foundry.documents.ChatMessage.create({whisper:[...new Set([user.id,game.user.id])],
      content:`<p>${esc(note)}</p>`,flags:{[scope]:{marketResult:true}},...(roll && {rolls:[roll]})})) throw new LabError("Uncertain");
  });
}

const peerSnapshot=(peers:ReturnType<typeof relatedOrders>)=>peers.map(p=>[p.message.id,p.order]);
function checkPeers(before:ReturnType<typeof relatedOrders>,after:ReturnType<typeof relatedOrders>) {
  if (equal(peerSnapshot(before),peerSnapshot(after))) return;
  ui.notifications.warn(say("同款待批订单已变化，请重新查询并核对后确认。","Pending orders for this item changed. Look them up before confirming again."));
  throw new LabError("Conflict");
}

export async function request(raw:Intent,expected:{cycle:string;unit:number}):Promise<string|void> {
  assertNative("trade");
  const gm=writer(),user=game.user,epoch=writerEpoch();
  const {quote,row,config,template}=await preview(raw,user);
  if (expected.cycle!==quote.cycle || expected.unit!==row.price) throw new LabError("Conflict");
  const standing=standingOrder(config,row,template);
  const text=terms(quote,row.name);
  const peerCheck=standing && !user.isGM;
  const peers=peerCheck?relatedOrders(quote,user):[];
  if (quote.action!=="probe" && !await confirm(t("order"),text+(peerCheck?mergeNote(peers):""))) return;
  assertNative("trade");
  if (user!==game.user || writer()!==gm || writerEpoch()!==epoch || !equal(resolve(values(quote),user).quote,quote))
    throw new LabError("Conflict");
  if (peerCheck) checkPeers(peers,relatedOrders(quote,user));
  if (user.isGM) return quote.action==="probe"?probe(quote,user):checkout(quote,user);
  const sent=await foundry.documents.ChatMessage.create({whisper:[gm.id,user.id],content:`<p>${esc(text)}</p>`,
    flags:{[scope]:{marketOrder:quote,writerEpoch:epoch,...(standing && {marketStanding:true})}}});
  if (!sent) throw new LabError("Uncertain");
  if (standing) {
    const number=marketNumber(sent.id);
    ui.notifications.info(say(`待 GM 审批 ${number}`,`Pending GM approval ${number}`));
    return number;
  }
  ui.notifications.info(t("sent"));
}

export async function approveMarket(message:LabMessage,autoOnly=false) {
  const {user,request}=authenticated(message);
  if (autoOnly && request.action!=="probe") return;
  if (request.action!=="sell") await loadGearIndexes(user,request.key);
  const live=recheck(request,user,message);
  if (autoOnly && live.config.mode!=="roll") return;
  if (request.action==="probe") return probe(request,user,message);
  if (!standingOrder(live.config,live.row,live.template)) {
    if (await confirm(t("approve"),`${user.name}\n${terms(request,live.row.name)}`)) await checkout(request,user,message);
    return;
  }
  const log=await ledger();
  if (log.some(e=>e.request===message.id)) throw new LabError("Duplicate");
  recheck(request,user,message);
  const peers=relatedOrders(request,user,log,message.id);
  if (await confirm(t("approve"),`${marketNumber(message.id)} · ${user.name}\n${terms(request,live.row.name)}${mergeNote(peers,true)}`)) {
    await checkout(request,user,message,current=>checkPeers(peers,relatedOrders(request,user,current,message.id)));
  }
}
