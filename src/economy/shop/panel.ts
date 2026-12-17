import { cn, designated, type Actor } from "../../character/actor";
import { liveInput } from "../../flow";
import { decision } from "../../governance/policy";
import { checkGM, report, scope } from "../../lab/authority";
import { LabError } from "../../lab/settlement";
import { turnWrite } from "../../lab/turn";
import { disclosed } from "../../library";
import { applyAppearance } from "../../sdk/skin";
import { confirm, esc, input } from "../../spells/display";
import { assertNative, ensureSettled, sold } from "../ledger";
import { copper, gold } from "../pricing";
import { t } from "../trade";
import { categoryText, openShop } from "./browser";
import { keys, loadGearIndexes, offer } from "./catalog";
import { categories, order, preset, settlements, settlementsKeys, shopSchema, type Shop } from "./config";
import { approveMarket } from "./orders";
import { marketEnvelope, marketNumber, orderLabel, pendingMarket } from "./pending";
import { configure, createShop, readOnly, restock, store } from "./store";

const say=(zh:string,en:string)=>cn()?zh:en;
const shops=()=>[...game.actors].filter(a=>a.type==="npc" && a.system.venue==="market" && !a.hasPlayerOwner &&
  a.visible && !a.isToken && disclosed(a,game.user));
const option=(value:string,label:string,selected=false)=>`<option value="${esc(value)}"${selected?" selected":""}>${esc(label)}</option>`;
const amount=(name:string,title:string,cp:number)=>`<label>${title} (gp)<input type="number" min="0" step="0.01" name="${name}" required value="${cp/100}"></label>`;
const number=(name:string,label:string,value:number,min:number,max:number)=>`<label>${label}<input name="${name}" type="number" min="${min}" max="${max}" step="1" value="${value}" required></label>`;
const flag=(name:string,label:string,active:boolean)=>`<label><input type="checkbox" name="${name}" ${active?"checked":""}>${label}</label>`;

async function choose() {
  const list=shops();
  if (!list.length) {ui.notifications.info(t("none"));return;}
  if (list.length===1) return list[0];
  const pick=await input(t("townMarket"),`<select name="market">${list.map(s=>option(s.id,s.name)).join("")}</select>`);
  if (!pick) return;
  const shop=list.find(a=>a.id===pick.market);
  if (!shop) throw new LabError("Invalid");
  return shop;
}

export async function visit(buyer:Actor) {
  const shop=await choose();
  if (shop) await openShop(shop.id,buyer.id);
}

function lotEditor(root:HTMLElement,c:Shop,loaded:ReadonlySet<string>,shop?:Actor) {
  const doc=root.ownerDocument;
  const search=root.querySelector<HTMLInputElement>("[data-stock-search]")!;
  const select=root.querySelector<HTMLSelectElement>("[data-stock-picker]")!;
  const list=root.querySelector<HTMLElement>("[data-special-stock]")!;
  const check=decision();
  const all=keys({...c,categories:[...categories],specialStock:[]},check,loaded);
  for (const item of game.items) if (item.type==="gear" && !item.system.contentId) all.push(`world:${item.id}`);
  const rows=all.flatMap(key=>{
    const o=offer(key,game.user,check);
    return o?[{key,name:cn()?o.cn:o.name,terms:`${o.name} ${o.cn} ${key}`.toLowerCase(),price:o.value}]:[];
  });
  const draw=()=>{
    const q=search.value.trim().toLowerCase();
    select.innerHTML=rows.filter(r=>r.terms.includes(q)).slice(0,25)
      .map(r=>option(r.key,`${r.name} · ${gold(r.price)}`)).join("");
  };
  const add=(key:string,total:number,price?:number)=>{
    if (!key || [...list.children].some(el=>el.getAttribute("data-lot")===key)) return;
    if (list.children.length>=12) return ui.notifications.warn(say("最多 12 项特供。","Up to 12 special offers."));
    const row=doc.createElement("div");
    row.dataset.lot=key;
    const used=shop?sold(shop,key):0;
    row.innerHTML=`<strong>${esc(rows.find(r=>r.key===key)?.name??key)} · ${t("soldCount")} ${used}</strong>
      <div class="shop-fields">${number(`count:${esc(key)}`,say("总量","Total quantity"),total,used,1000000)}
      <label>${say("特价（留空用倍率）","Special price (blank = rate)")} gp<input type="number" min="0.01" step="0.01" name="cost:${esc(key)}" value="${price==null?"":price/100}"></label></div>`;
    list.append(row);
  };
  search.addEventListener("input",draw);
  root.querySelector("[data-add-stock]")!.addEventListener("click",()=>add(select.value,1));
  for (const lot of c.specialStock) add(lot.key,lot.quantity,lot.price);
  draw();
}

export async function editMarket(shop?:Actor) {
  checkGM();assertNative("trade");
  const initial=shop?store(shop):preset("smallTown",foundry.utils.randomID());
  const name=say("城镇商店","Town market");
  const c=initial;
  const html=`<section class="reborn-shop" data-pf1-theme data-market-config>
    ${shop?`<strong>${esc(shop.name)}</strong>`:`<label>${t("name")}<input name="name" required maxlength="160" value="${name}"></label>`}
    <label>${say("城镇规模","Settlement")}<select name="settlement">${settlementsKeys().map(s=>option(s,t(s),c.settlement===s)).join("")}</select></label>
    <div class="shop-fields">
      ${amount("baseValue",say("询货基础价值","Base value"),c.baseValue)}
      ${amount("purchaseLimit",say("单笔回收上限","Buyback limit per order"),c.purchaseLimit)}
      ${amount("maxPrice",say("最高售价","Maximum price"),c.maxPrice)}
      ${number("maxCL",say("最高 CL","Maximum CL"),c.maxCL,0,20)}
      ${amount("alwaysBelow",say("常驻价上限","Guaranteed through"),c.alwaysBelow)}
      ${number("saleRate",say("售价 %","Sale %"),c.saleRate,1,1000)}
      <div class="shop-categories">${categories.map(k=>flag(k,categoryText(k),c.categories.includes(k))).join("")}</div>
      ${flag("mundane",say("非魔法商品常驻","Always stock mundane goods"),c.mundane)}
      ${flag("buyback",say("接受回收","Allow buyback"),c.buyback)}
      ${number("buyRate",say("常规回收 %","Buyback %"),c.buyRate,1,100)}
      ${number("tradeRate",say("宝石与商贸货 %","Gems & trade goods %"),c.tradeRate,1,100)}
      <label>${say("询货","Inquiries")}<select name="mode">${option("roll","d100",c.mode==="roll")}${option("gm",say("GM 裁定","GM ruling"),c.mode==="gm")}</select></label>
      ${number("chance",say("有货概率（1–99%）","Chance (1–99%)"),c.chance,1,99)}
    </div>
    <details><summary>${say("限量特供（最多 12 项）","Special stock (up to 12)")}</summary>
      <small>${say("总量含已售数量，设为 0 移除未售条目。刷新周期只重置询货。特供仍受类别、限价和 CL 限制。",
        "Total includes sold units. Set unsold stock to 0 to remove. Refresh resets inquiries only. Category, price and CL caps still apply.")}</small>
      <input type="search" data-stock-search placeholder="${say("搜索物品名或 ID","Search by name or ID")}">
      <select data-stock-picker></select><button type="button" data-add-stock>${say("加入特供","Add special offer")}</button>
      <div data-special-stock></div>
    </details></section>`;
  const loaded=await loadGearIndexes(game.user);
  checkGM();assertNative("trade");
  const form=await liveInput(t(shop?"manageMarket":"createMarket"),html,t("confirm"),root=>{
    const surface=root.querySelector<HTMLElement>("[data-market-config]");
    if (surface) applyAppearance(surface);
    const size=root.querySelector<HTMLSelectElement>("[name=settlement]")!;
    size.addEventListener("change",()=>{
      const key=settlementsKeys().find(k=>k===size.value);
      if (!key) return;
      const [base,limit]=settlements[key];
      root.querySelector<HTMLInputElement>("[name=baseValue]")!.value=String(base);
      root.querySelector<HTMLInputElement>("[name=purchaseLimit]")!.value=String(limit);
    });
    lotEditor(root,c,loaded,shop);
  });
  if (!form) return;
  const specialStock=Object.keys(form).filter(k=>k.startsWith("count:")).flatMap(k=>{
    const key=k.slice(6),price=form[`cost:${key}`],quantity=Number(form[k]);
    return quantity===0?[]:[{key,quantity,...(price!=null && price!=="" && {price:copper(price)})}];
  });
  const next=shopSchema.parse({...c,settlement:form.settlement,baseValue:copper(form.baseValue),maxPrice:copper(form.maxPrice),
    purchaseLimit:copper(form.purchaseLimit),alwaysBelow:copper(form.alwaysBelow),maxCL:Number(form.maxCL),
    categories:categories.filter(k=>form[k]===true),mundane:form.mundane===true,buyback:form.buyback===true,
    buyRate:Number(form.buyRate),tradeRate:Number(form.tradeRate),saleRate:Number(form.saleRate),
    mode:form.mode,chance:Number(form.chance),specialStock});
  if (shop) await configure(shop,c,next);
  else await createShop(String(form.name??""),next);
  ui.notifications.info(t("settled"));
}

export async function manageMarket() {
  checkGM();assertNative("trade");
  const shop=await choose();
  if (!shop) return;
  const initial=store(shop);
  const choice=await input(t("manageMarket"),`<p>${esc(shop.name)} · ${t(initial.settlement)}</p><select name="op">
    ${option("edit",say("修改条件与特供","Edit terms and stock"))}${option("refresh",t("restock"))}
    ${option("pending",say("查询待批订单","Look up pending orders"))}</select>`);
  if (!choice) return;
  if (choice.op==="edit") return editMarket(shop);
  if (choice.op==="pending") return reviewPending(shop.id);
  if (choice.op!=="refresh") throw new LabError("Invalid");
  if (await confirm(t("restock"),say("清空本周期询货记录，旧申请失效。限量特供不补货。","Clear inquiries and expire open requests. Limited quantities are unchanged.")))
    await restock(shop,initial);
}

async function reviewPending(shopId:string) {
  const title=say("待批订单","Pending orders");
  const search=await input(title,`<label>${say("订单短号（留空列出待批）","Order number (blank lists pending)")}
    <input type="search" name="number" maxlength="17"></label>`);
  if (!search) return;
  checkGM();assertNative("trade");
  const list=await pendingMarket(shopId,undefined,String(search.number??""));
  if (!list.length) return ui.notifications.info(say("没有匹配的订单。","No matching orders."));
  const reviewable=list.filter(o=>o.status==="pending");
  const labels=list.map(o=>`<li>${esc(`${orderLabel(o,list.some(p=>p!==o && p.number===o.number))} · ${o.author.name}`)}</li>`).join("");
  const pick=await input(title,`<ul>${labels}</ul>${reviewable.length?`<select name="order" required>
    <option value="">${say("请选择要复核的单据","Select an order to review")}</option>
    ${reviewable.map(o=>option(o.message.id,`${orderLabel(o,true)} · ${o.author.name}`)).join("")}</select>`:""}`);
  const selected=reviewable.find(o=>o.message.id===pick?.order);
  if (selected) await approveMarket(selected.message);
}

export function initMarket(button:(root:HTMLElement,key:string,run:()=>Promise<unknown>)=>void) {
  Hooks.on("renderGearSheet",({item},html)=>{
    const actor=item.parent;
    const root=html.querySelector<HTMLElement>(".reborn-card");
    if (!root || !actor || actor.isToken || item.type!=="gear" || item.system.identified===false || !designated() || readOnly() || item.system.reserved ||
        root.querySelector("[data-economy=fullValue],[data-economy=normalValue]")) return;
    const full=item.getFlag(scope,"tradeGood")===true;
    button(root,full?"normalValue":"fullValue",()=>turnWrite(async()=>{
      await ensureSettled();checkGM();assertNative("trade");
      if (actor.items.get(item.id)!==item || item.system.reserved || full!==(item.getFlag(scope,"tradeGood")===true))
        throw new LabError("Conflict");
      if (!await item.update({[`flags.${scope}.tradeGood`]:!full}) || item.getFlag(scope,"tradeGood")!==!full)
        throw new LabError("Uncertain");
    }));
  });
  Hooks.on("createChatMessage",message=>{
    if (!designated() || readOnly() || message.blind || !message.isContentVisible ||
        !message.whisper.includes(game.user.id)) return;
    const parsed=order.safeParse(message.getFlag(scope,"marketOrder"));
    if (parsed.success && parsed.data.action==="probe") void approveMarket(message,true).catch(report);
  });
  Hooks.on("renderChatMessageHTML",(m,html)=>{
    const envelope=marketEnvelope(m);
    if (!envelope) return;
    if (envelope.order.action==="buy" && m.getFlag(scope,"marketStanding")===true &&
        !html.querySelector("[data-market-number]")) {
      const number=html.ownerDocument.createElement("small");
      number.dataset.marketNumber="";
      number.textContent=marketNumber(m.id);
      html.append(number);
    }
    if (envelope.gm!==game.user || !designated() || readOnly() || html.querySelector("[data-economy=reviewMarket]")) return;
    button(html,"reviewMarket",()=>approveMarket(m));
  });
}
