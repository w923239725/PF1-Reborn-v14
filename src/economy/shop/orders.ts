import { cn } from "../../character/actor";
import { decision } from "../../governance/policy";
import { checkGM, currentRequest, scope, writer, writerEpoch } from "../../lab/authority";
import { LabError } from "../../lab/settlement";
import { turnWrite } from "../../lab/turn";
import { limitedGear, requireWholeGear } from "../../lab/capacity";
import { digest } from "../../prereq/records";
import { confirm, esc, input } from "../../spells/display";
import { addGoods, assertNative, commit, ensureSettled, equal, goods, quantityStep, sold, walletStep, type Step } from "../ledger";
import { cp, gold, total } from "../pricing";
import { t } from "../trade";
import { intent, order, type Intent, type Listing, type Order, type Shelf } from "./config";
import { keys, listing, loadGearIndexes, offer, resale } from "./catalog";
import { access, readOnly, replaceStore, store } from "./store";

const say=(zh:string,en:string)=>cn()?zh:en;
export async function shelf(shopId:string,buyerId:string):Promise<Shelf> {
  const user=game.user;
  access(shopId,buyerId,user);
  const loaded=await loadGearIndexes(user);
  if (game.user!==user) throw new LabError("Conflict");
  const {shop,buyer,config}=access(shopId,buyerId,user),check=decision();
  const buy:Listing[]=[],sell:Listing[]=[];
  for (const key of keys(config,check,loaded)) {
    const item=offer(key,user,check);
    const row=item && listing(shop,config,item);
    if (row) buy.push(row);
  }
  if (config.buyback) for (const item of buyer.items) {
    const row=resale(item,user,config,check);
    if (row) sell.push(row);
  }
  buy.sort((a,b)=>Number(b.remaining!==undefined)-Number(a.remaining!==undefined));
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
  const {probeLog,...policy}=config;
  const revision=digest([policy,probeLog[v.key],row.remaining,row.tradeGood,
    item?[item.id,item._stats.modifiedTime,goods(item)]:[template!.name,template!.system,template!.cl]]);
  const quote=order.parse({...v,price,revision,cycle:config.cycle});
  return {quote,shop,buyer,config,item,template,row};
}

export async function quoteVirtualShop(raw:Intent) {
  const v=intent.parse(raw),user=game.user;
  access(v.shop,v.buyer,user);
  if (v.action!=="sell") await loadGearIndexes(user,v.key);
  if (user!==game.user) throw new LabError("Conflict");
  const {quote,row}=resolve(v,user);
  return Object.freeze({...quote,name:row.name,unit:row.price,readOnly:readOnly()});
}

function authenticated(m:LabMessage) {
  checkGM();assertNative("trade");
  currentRequest(m);
  const user=m.author;
  if (!user || user.isGM || game.users.get(user.id)!==user || game.messages.get(m.id)!==m || m.blind ||
      !m.isContentVisible || !m.whisper.includes(user.id) || !m.whisper.includes(game.user.id)) throw new LabError("Unavailable");
  return {user,request:order.parse(m.getFlag(scope,"marketOrder"))};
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
async function checkout(expected:Order,user:LabUser,m?:LabMessage) {
  await commit("trade",m?.id,()=>{
    const {buyer,shop,quote,row,template,item}=recheck(expected,user,m);
    const steps:Step[]=[];
    if (quote.action==="sell") {
      const source=quantityStep(buyer,quote.key,-quote.quantity);
      if (item && limitedGear(item)) source.after=null;
      steps.push(source,walletStep(buyer,quote.price));
    } else if (quote.action==="buy" && template) {
      if (row.remaining!==undefined) {
        const before=sold(shop,quote.key);
        steps.push({kind:"stock",actor:shop.id,key:quote.key,before,after:before+quote.quantity});
      }
      const product=new foundry.documents.Item({type:"gear",name:template.name,img:"icons/svg/item-bag.svg",
        system:{...template.system,quantity:quote.quantity,equipped:false,carried:true}});
      steps.push(walletStep(buyer,-quote.price),addGoods(buyer,goods(product)));
    } else throw new LabError("Invalid");
    return {steps,summary:terms(quote,row.name),deal:{shop:shop.id,buyer:buyer.id,action:quote.action}};
  });
  ui.notifications.info(t("settled"));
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

export async function request(raw:Intent,expected:{cycle:string;unit:number}):Promise<void> {
  assertNative("trade");
  const gm=writer(),user=game.user;
  const live=await quoteVirtualShop(raw);
  if (expected.cycle!==live.cycle || expected.unit!==live.unit) throw new LabError("Conflict");
  const {unit,name,readOnly:_,...quote}=live;
  const text=terms(quote,name);
  if (quote.action!=="probe" && !await confirm(t("order"),text)) return;
  assertNative("trade");
  if (user!==game.user || writer()!==gm || !equal(resolve(values(quote),user).quote,quote)) throw new LabError("Conflict");
  if (user.isGM) return quote.action==="probe"?probe(quote,user):checkout(quote,user);
  const sent=await foundry.documents.ChatMessage.create({whisper:[gm.id,user.id],content:`<p>${esc(text)}</p>`,
    flags:{[scope]:{marketOrder:quote,writerEpoch:writerEpoch()}}});
  if (!sent) throw new LabError("Uncertain");
  ui.notifications.info(t("sent"));
}

export async function approveMarket(message:LabMessage,autoOnly=false) {
  const {user,request}=authenticated(message);
  if (autoOnly && request.action!=="probe") return;
  if (request.action!=="sell") await loadGearIndexes(user,request.key);
  const live=recheck(request,user,message);
  if (autoOnly && live.config.mode!=="roll") return;
  if (request.action==="probe") return probe(request,user,message);
  if (await confirm(t("approve"),`${user.name}\n${terms(request,live.row.name)}`)) await checkout(request,user,message);
}
