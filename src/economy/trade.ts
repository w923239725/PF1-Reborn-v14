import { z } from "zod";
import { checkGM, currentRequest, scope, writer, writerEpoch } from "../lab/authority";
import { LabError } from "../lab/settlement";
import { AmbiguousGear, limitedGear, movedUses, requireWholeGear } from "../lab/capacity";
import { cn } from "../character/actor";
import { appearance } from "../qol/appearance";
import { disclosed, searchable } from "../library";
import { assertInventory, assertNative, account, addGoods, commit, equal, goods, quantityStep, sealRoute } from "./ledger";
import type { Draft, Step } from "./ledger";
import { cashAmount, cp, gold, total } from "./pricing";
import { payCoins } from "../quarter/load";
import { attends, checkRoster, roster } from "../quarter/state";
import type { Actor } from "../character/actor";
import { confirm, esc } from "../spells/display";

const id=z.string().regex(/^[A-Za-z0-9]{16}$/);
export const intent=z.strictObject({shop:id,buyer:id,item:id,quantity:z.int().min(1).max(1000000)});
export type Intent=z.infer<typeof intent>;
const order=intent.extend({price:cp,stock:z.int().positive(),name:z.string().max(256),revision:z.int().nonnegative(),
  tradeGood:z.literal(true).optional()});
export type Order=z.infer<typeof order>;
export const t=(k:string)=>game.i18n.localize(`Reborn.Economy.${k}`);
export function tradable(item:foundry.documents.Item) {
  const s=item.system;
  if (s.identified===false) return false;
  return s.product?.recipe.kind!=="wand" || (s.quantity===1 && Number.isInteger(s.product.charges) &&
    s.product.charges>0 && s.product.charges<=50);
}

function venue(a:Actor,kind:"shop"|"loot") {
  if (!(a.type==="npc" || kind==="loot" && a.type==="loot") || a.hasPlayerOwner ||
      a.system.venue!==kind || !disclosed(a,game.user)) throw new LabError("Invalid");
}
function publicOrder(input:Intent,user:LabUser):Order {
  if (!game.settings.get(scope,"economy")) throw new LabError("Blocked");
  const v=intent.parse(input);
  const shop=account(v.shop), buyer=account(v.buyer);
  venue(shop,"shop");
  if (buyer.id===shop.id || buyer.type!=="character" || !buyer.testUserPermission(user,"OWNER") ||
      !disclosed(shop,user) || !disclosed(buyer,user)) throw new LabError("Invalid");
  const item=shop.items.get(v.item);
  if (!item || item.type!=="gear" || !tradable(item) || item.system.equipped || item.system.reserved || item.system.quantity<v.quantity ||
      !item.testUserPermission(user,"OBSERVER")) throw new LabError("Conflict");
  requireWholeGear(item,v.quantity);
  const price=cp.parse(item.system.price*v.quantity);
  if (!price || total(buyer.system.wallet)<price) throw new LabError("Blocked");
  return order.parse({...v,price,stock:item.system.quantity,name:item.name,revision:item._stats.modifiedTime??0,
    ...(item.getFlag(scope,"tradeGood")===true && {tradeGood:true})});
}
export function quoteTransfer(input:Intent) {
  if (!game.settings.get(scope,"economy")) throw new LabError("Blocked");
  const v=intent.parse(input);
  if (!searchable(account(v.shop)) || !searchable(account(v.buyer))) throw new LabError("Invalid");
  return Object.freeze(publicOrder(v,game.user));
}
export const terms=(o:Order)=>`${account(o.buyer).name} ← ${account(o.shop).name} · ${o.name} × ${o.quantity} · ${gold(o.price)}`;
const values=(o:Order):Intent=>({shop:o.shop,buyer:o.buyer,item:o.item,quantity:o.quantity});

export function transfer(from:Actor,to:Actor,itemId:string,quantity:number,price:number):Draft {
  assertInventory(from);assertInventory(to);
  if (from===to || from.id===to.id || !Number.isSafeInteger(quantity) || quantity<=0) throw new LabError("Invalid");
  cp.parse(price);
  const item=from.items.get(itemId);
  if (!item || item.type!=="gear") throw new LabError("Conflict");
  if (item.system.identified===false) {
    if (price || item.parent!==from || !sealRoute(from,to) || !id.safeParse(item.system.seal).success || item.system.equipped || item.system.reserved ||
        item.system.quantity!==quantity) throw new LabError("Blocked");
    const shell=goods(item);
    return {steps:[{kind:"item",actor:from.id,id:itemId,before:shell,after:null},addGoods(to,shell)],
      summary:`${from.name} → ${to.name} · ${appearance(item.system)} × ${quantity}`};
  }
  const source=quantityStep(from,itemId,-quantity);
  if (!tradable(item)) throw new LabError("Blocked");
  const value=source.before!;
  const techniqueUses=movedUses(item,to);
  if (techniqueUses) source.after=null;
  const steps:Step[]=[source];
  if (price) steps.push(...pay(to,from,price).steps);
  steps.push(addGoods(to,{...value,...(techniqueUses && {flags:{...value.flags,techniqueUses}}),
    system:{...value.system,quantity,equipped:false,carried:true}}));
  return {steps,summary:`${from.name} → ${to.name} · ${item.name} × ${quantity} · ${gold(price)}`};
}

export function pay(from:Actor,to:Actor,amount:number):Draft {
  assertInventory(from);assertInventory(to);
  if (from.id===to.id || !amount) throw new LabError("Invalid");
  if (!cashAmount.safeParse(amount).success) throw new LabError("InvalidNumber");
  const [out,incoming]=payCoins(from.system.wallet,to.system.wallet,amount);
  return {summary:`${from.name} → ${to.name} · ${gold(amount)}`,steps:[
    {kind:"wallet",actor:from.id,before:{...from.system.wallet},after:out},
    {kind:"wallet",actor:to.id,before:{...to.system.wallet},after:incoming}]};
}

export function split(from:Actor,players:Actor[],version=roster().version):Draft {
  checkRoster(version);
  venue(from,"loot");
  if (!players.length || new Set(players.map(p=>p.id)).size!==players.length ||
      players.some(p=>p.type!=="character" || p===from || !attends(p))) throw new LabError("Invalid");
  const value=total(from.system.wallet);
  const share=Math.floor(value/players.length);
  const steps:Step[]=[];
  if (share) {
    let cash={...from.system.wallet};
    for (const p of players) {
      const [left,after]=payCoins(cash,p.system.wallet,share);
      steps.push({kind:"wallet",actor:p.id,before:{...p.system.wallet},after});
      cash=left;
    }
    steps.unshift({kind:"wallet",actor:from.id,before:{...from.system.wallet},after:cash});
  }
  const lines=[`${from.name} → ${players.map(p=>p.name).join(", ")} · ${t("each")} ${gold(share)} · ${t("remainder")} ${value%players.length} cp`];
  for (const item of from.items) {
    if (item.type!=="gear" || item.system.equipped || item.system.reserved || !item.system.quantity) continue;
    if (!tradable(item)) {
      if (item.system.identified===false) lines.push(`${appearance(item.system)} · ${cn()?"密封物品请整件转交":"Sealed goods require a separate whole transfer"}`);
      continue;
    }
    if (limitedGear(item)) {
      if (players.length>1) {
        if (item.system.quantity>1) throw new AmbiguousGear();
        lines.push(`${item.name} · ${t("remainder")} 1`);
        continue;
      }
      const {steps:moved,summary}=transfer(from,players[0],item.id,item.system.quantity,0);
      steps.push(...moved);lines.push(summary);
      continue;
    }
    const n=Math.floor(item.system.quantity/players.length);
    lines.push(`${item.name} · ${t("each")} ${n} · ${t("remainder")} ${item.system.quantity%players.length}`);
    if (!n) continue;
    steps.push(quantityStep(from,item.id,-n*players.length));
    const value=goods(item);
    for (const player of players) steps.push(addGoods(player,{...value,system:{...value.system,quantity:n,carried:true}}));
  }
  if (!steps.length) throw new LabError("Blocked");
  return {steps,summary:lines.join("\n"),deal:"split",validateStep:()=>checkRoster(version)};
}

function authenticated(m:LabMessage) {
  checkGM();
  currentRequest(m);
  assertNative("trade");
  const user=m.author;
  if (!user || user.isGM || game.users.get(user.id)!==user || game.messages.get(m.id)!==m ||
      m.blind || !m.isContentVisible || !m.whisper.includes(game.user.id) || !m.whisper.includes(user.id)) {
    throw new LabError("Invalid");
  }
  const original=order.parse(m.getFlag(scope,"purchase"));
  const live=publicOrder(values(original),user);
  if (!equal(live,original)) throw new LabError("Conflict");
  return live;
}
async function checkout(expected:Order,message?:LabMessage) {
  const author=message?.author;
  await commit("trade",message?.id,()=>{
    const live=message?authenticated(message):quoteTransfer(values(expected));
    if (message?.author!==author || !equal(expected,live)) throw new LabError("Conflict");
    return {...transfer(account(live.shop),account(live.buyer),live.item,live.quantity,live.price),
      deal:{shop:live.shop,buyer:live.buyer,action:"buy"}};
  });
  ui.notifications.info(t("settled"));
}
export async function buy(value:Intent,reviewed?:Order) {
  assertNative("trade");
  const original=quoteTransfer(value);
  const gm=writer();
  if (reviewed && !equal(reviewed,original)) throw new LabError("Conflict");
  if (!reviewed && !await confirm(t("order"),terms(original))) return;
  assertNative("trade");
  if (!equal(original,quoteTransfer(value)) || writer()!==gm) throw new LabError("Conflict");
  if (game.user.isGM) return checkout(original);
  const sent=await foundry.documents.ChatMessage.create({whisper:[gm.id,game.user.id],
    content:`<p>${esc(t("order"))} · ${esc(terms(original))}</p>`,flags:{[scope]:{purchase:original,writerEpoch:writerEpoch()}}});
  if (!sent) throw new LabError("Uncertain");
  ui.notifications.info(t("sent"));
}
export async function approve(m:LabMessage) {
  const original=authenticated(m);
  if (await confirm(t("approve"),`${m.author!.name}\n${terms(original)}`)) await checkout(original,m);
}

export async function decide(preview:()=>Draft,reviewed?:Draft) {
  checkGM();assertNative("trade");
  const original=reviewed??preview();
  if (!reviewed && !await confirm(t("confirm"),original.summary)) return;
  await commit("trade",undefined,()=>{
    original.validateStep?.();
    const live=preview();
    const normalize=(d:Draft)=>d.steps.map(s=>s.kind==="item" && !s.before?{...s,id:"new"}:s);
    if (!equal(normalize(original),normalize(live)) || original.summary!==live.summary) throw new LabError("Conflict");
    return original;
  });
  ui.notifications.info(t("settled"));
}
