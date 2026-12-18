import { cn, designated, type Actor } from "../character/actor";
import { coins } from "../character/rules";
import { itemView, readableItem } from "../content/view";
import { ledger, undo } from "../economy/ledger";
import { queue } from "../economy/panel";
import { copper, gold, total } from "../economy/pricing";
import { teamListings } from "../economy/shop/team";
import { report, requireDirector, scope, writer } from "../lab/authority";
import { LabError } from "../lab/settlement";
import { searchable } from "../library";
import { canCloseLootEncounter, closeLootEncounter } from "../prep/retire";
import { esc } from "../spells/display";
import { paintPanel, panelForm, panelPages } from "../ux/tool-panel";
import { previewLoad, loadMode } from "./load";
import { configure, memberIds, propose, publicLabel, say, supervisor } from "./orders";
import { canRecover, carrier, chest, currentPlace, dropped, enabled, packing, pc, roster, shares, vaultFor, weights, type Allocation, type Roster } from "./state";

type Item=foundry.documents.Item;
const title=()=>say("团队经济管理面板","Party Economy Manager");
const {input,confirm}=panelForm("quarter-form");
const option=(value:string,text:string,selected=false)=>`<option value="${esc(value)}" ${selected?"selected":""}>${esc(text)}</option>`;
const choices=(list:Actor[])=>list.map(a=>option(a.id,a.name)).join("");
const number=(name:string,n=1,max=1000000)=>`<input type="number" name="${name}" min="1" max="${max}" value="${n}" step="1" required>`;
const readable=(a:Actor)=>[...a.items].filter(i=>i.type==="gear" && i.system.quantity>0 && readableItem(i));
const label=(i:Item)=>i.system.identified===false || i.system.seal?publicLabel(i):itemView(i).name;
const pcs=(r:Roster)=>r.members.map(k=>game.actors.get(k)).filter(pc).filter(a=>searchable(a));
const panelId="reborn-quarter";
let filter="";
let current:foundry.applications.api.DialogV2|undefined;
const requireFresh=(r:Roster)=>{
  if (!enabled() || r.version!==roster().version) throw new LabError("Conflict");
};
// AoN, CRB table 12–4. Level one uses class-specific starting wealth instead.
const wealth=[0,0,1000,3000,6000,10500,16000,23500,33000,46000,62000,82000,108000,140000,185000,240000,315000,410000,530000,685000,880000];
export function assets(a:Actor) {
  const cash=total(a.system.wallet);
  const items=readable(a);
  const unknown=items.some(i=>i.system.identified===false || !!i.system.seal);
  const known=cash+items.reduce((n,i)=>i.system.identified===false || i.system.seal?n:n+i.system.price*i.system.quantity,0);
  const goal=wealth[a.system.build?.steps.length??a.system.battle?.level??0]*100;
  return {cash,known,unknown,goal:!unknown && goal>0?goal:null};
}
export async function setupParty() {
  requireDirector();
  const r=roster(),actors=[...game.actors],members=actors.filter(pc);
  const boxes=actors.filter(a=>chest(a) && a.type==="loot" && !a.system.secret && !a.getFlag(scope,"prepBatch"));
  const data=await input(title(),`<p>${say("只勾选本次出席角色。请先给队员公库观察权，不要授予所有权。","Select attending PCs only. Grant vault Observer, not Owner, to their players.")}</p>
    <label>${say("公共物品库","Shared vault")}<select name="vault">${option("","—")}${boxes.map(a=>option(a.id,a.name,a.id===r.vault)).join("")}</select></label>
    <div class="qm-matrix" tabindex="0"><table><thead><tr><th scope="col">${say("角色","PC")}</th><th scope="col">${say("出席","Present")}</th><th scope="col">${title()} · ${say("管理权限","Manager access")}</th></tr></thead><tbody>${members.map(a=>
      `<tr><th scope="row">${esc(a.name)}</th>${([["m",r.members],["q",r.stewards]] as const).map(([k,ids])=>
        `<td><input type="checkbox" aria-label="${k==="m"?say("出席","Present"):say("管理权限","Manager access")} · ${esc(a.name)}" name="${k}${a.id}" ${ids.includes(a.id)?"checked":""}></td>`).join("")}</tr>`).join("")}</tbody></table></div>`,say("保存名单","Save roster"));
  if (!data) return;
  const selected=(k:string)=>members.filter(a=>data[k+a.id]===true).map(a=>a.id);
  await configure(r,{...r,members:selected("m"),stewards:selected("q"),vault:String(data.vault)});
}
export async function urgent(box:Actor) {
  const r=roster(),items=readable(box).filter(i=>!i.system.equipped && !i.system.reserved);
  const data=await input(say("急用先拿","Take now"),`<select name="item">${items.map(i=>option(i.id,`${label(i)} × ${i.system.quantity}`)).join("")}</select>
    <select name="actor">${choices(pcs(r))}</select>${number("quantity")}`);
  if (!data) return;
  requireFresh(r);
  const i=items.find(i=>i.id===data.item);
  if (!i) throw new LabError("Invalid");
  await propose({kind:"move",lines:[{actor:box.id,item:i.id,quantity:i.system.identified===false?i.system.quantity:Number(data.quantity),to:String(data.actor)}]});
}
export async function retire(box:Actor) {
  if (!await canCloseLootEncounter(box.id)) {
    ui.notifications.warn(say("没有可结案的临时遭遇。请先核对剩余物品与战斗。","No eligible temporary encounter. Check remaining loot and combat."));
    return;
  }
  await closeLootEncounter(box.id);
}
export function availableBox(a:Actor) {
  if (!enabled() || !chest(a) || !game.settings.get(scope,"economy") || game.settings.get(scope,"externalTrade")) return false;
  const r=roster();
  return r.vault!==a.id && (designated() || !game.user.isGM && !!r.vault && searchable(a) && supervisor(game.user,r));
}
export function loadPreview(a:Actor,assigned:number,down:boolean) {
  const extra=down?0:assigned;
  const prefix=`${a.name} · +${extra} lb · `;
  try {
    const view=previewLoad(a,extra);
    const band=cn()?{light:"轻载",medium:"中载",heavy:"重载",over:"超载"}[view.band]:view.band;
    return `${prefix}${view.weight} lb · ${band} · ${say("轻载余量","Light margin")} ${Math.round((view.light-view.weight)*100)/100} lb`;
  } catch (error) {
    if (!(error instanceof RangeError)) throw error;
    return prefix+say("缺少力量或角色资料","Strength or build unavailable");
  }
}
export async function sweep(a:Actor) {
  const done=await propose({kind:"sweep",box:a.id});
  if (done && designated() && a.getFlag(scope,"prepBatch") && await canCloseLootEncounter(a.id)) await closeLootEncounter(a.id);
}
async function claim(vault:Actor,i:Item,r:Roster) {
  const user=game.user,gm=writer(),keys=memberIds(user,r);
  const data=await input(say("想要认领","Request item"),`<p>${esc(label(i))}</p><select name="pc">${choices(pcs(r).filter(a=>keys.includes(a.id)))}</select>`);
  if (!data) return;
  requireFresh(r);
  const actor=game.actors.get(String(data.pc));
  if (!actor || !memberIds(user,r).includes(actor.id) || writer()!==gm || vaultFor(r)!==vault ||
      !searchable(vault) || !readable(vault).includes(i)) throw new LabError("Unavailable");
  const whisper=[gm.id,user.id,...[...game.users.values()].filter(u=>!u.isGM && supervisor(u,r) &&
    actor.testUserPermission(u,"OBSERVER") && vault.testUserPermission(u,"OBSERVER")).map(u=>u.id)];
  if (!await foundry.documents.ChatMessage.create({whisper:[...new Set(whisper)],
    content:`<p>${esc(actor.name)} · ${say("想要认领","Would like")} ${esc(label(i))}</p>`,
    flags:{[scope]:{quarterClaim:{actor:actor.id,item:i.id,version:r.version}}}})) throw new LabError("Uncertain");
}
async function buy(shop:string,people:Actor[],r:Roster) {
  const list=await teamListings(shop,game.user);
  if (!list.length) throw new LabError("Unavailable");
  const rows=list.map(l=>option(l.key,`${l.name} · ${gold(l.price)}`)).join("");
  const form=await input(say("金库团购","Vault order"),`<section data-cart></section><button type="button" data-more>${say("＋ 添加商品","＋ Add item")}</button>`,
    say("核价","Quote"),el=>{
      const cart=el.querySelector<HTMLElement>("[data-cart]")!;
      const more=el.querySelector<HTMLButtonElement>("[data-more]")!;
      let n=0;
      more.onclick=()=>{
        cart.insertAdjacentHTML("beforeend",`<div><select name="key${n}">${rows}</select><select name="to${n}">${choices(people)}</select>${number(`n${n}`)}</div>`);
        more.disabled=++n>=20;
      };
      more.click();
    });
  if (!form) return;
  requireFresh(r);
  const lines=Object.keys(form).filter(k=>/^key\d+$/.test(k)).map(k=>{
    const n=k.slice(3);
    return {actor:String(form[`to${n}`]),key:String(form[k]),quantity:Number(form[`n${n}`])};
  });
  await propose({kind:"buy",shop,lines});
}
async function commission(members:Actor[],r:Roster) {
  const data=await input(say("团队定制造物","Team commission"),`<label>${say("工匠","Maker")}<select name="maker">${choices(members)}</select></label>
    <label>${say("交货给","Recipient")}<select name="to">${choices(members)}</select></label>
    <label>${say("定制奇物","Custom wondrous item")}<input name="title" required maxlength="80"></label>
    <label>CL ${number("cl",3,20)}</label><label>${say("核准市价","Approved market")} gp<input type="number" name="price" min="0.02" step="0.02" required></label>
    <output></output>`,say("核算","Estimate"),root=>{
      const price=root.querySelector<HTMLInputElement>("[name=price]")!;
      price.oninput=()=>{root.querySelector("output")!.textContent=`${say("公库出资 / 节省","Vault cost / savings")} · ${(price.valueAsNumber/2).toFixed(2)} gp`;};
    });
  if (!data) return;
  requireFresh(r);
  let price:number;
  try {price=copper(data.price);}
  catch (error) {
    if (error instanceof RangeError || error instanceof Error && error.name==="ZodError") throw new LabError("InvalidNumber");
    throw error;
  }
  await propose({kind:"craft",maker:String(data.maker),to:String(data.to),name:String(data.title),price,cl:Number(data.cl)});
}
function render(root:HTMLElement) {
  const r=roster(),gm=designated();
  root.replaceChildren();
  const button=(parent:HTMLElement,key:string,name:string,run:()=>Promise<unknown>)=>{
    const b=document.createElement("button");
    b.type="button";b.dataset.qm=key;b.textContent=name;
    b.onclick=async()=>{
      if (b.disabled) return;
      b.disabled=true;
      try {requireFresh(r);await run();if (root.isConnected) render(root);}
      catch (error) {report(error);}
      finally {b.disabled=false;}
    };
    parent.append(b);
    return b;
  };
  const tools=document.createElement("div");tools.className="qm-tools";root.append(tools);
  const heading=document.createElement("h2");heading.textContent=title();tools.append(heading);
  if (gm) {
    requireDirector();
    button(tools,"setup",say("出席与授权","Roster & access"),setupParty);
    button(tools,"undo",say("撤回上笔团队流水","Undo last team entry"),async()=>{
      const last=(await ledger()).filter(e=>e.phase!=="undone").at(-1);
      if (!last || last.purpose!=="quarter" && !last.job?.funding) throw new LabError("Conflict");
      if (await confirm(title(),last.summary)) await undo(last.id);
    });
  }
  if (!r.vault || !gm && !memberIds(game.user,r).length) {
    root.append(say("请指定 GM 先勾选出席角色，并选择公共库。","Ask the designated GM to set attendance and select a vault."));
    return;
  }
  const vault=vaultFor(r);
  if (!searchable(vault)) throw new LabError("Unavailable");
  const manage=supervisor(game.user,r),members=pcs(r),people=[vault,...members],pack=packing(vault);
  const shops=[...game.actors].filter(a=>a.system.venue==="market" && searchable(a));
  const shop=document.createElement("select");
  shop.setAttribute("aria-label",say("交易商店","Trading partner"));
  shop.innerHTML=choices(shops);
  if (manage) {
    if (shops.length) {
      tools.append(shop);
      button(tools,"buy",say("金库团购","Vault order"),()=>buy(shop.value,people,r));
    }
    button(tools,"cash",say("发钱 / 平分","Pay / split"),async()=>{
      const data=await input(title(),`<select name="to">${option("all",say("全体平分，余数留库","Split, keep remainder"))}${choices(members)}</select>
        <label>cp ${number("amount",total(vault.system.wallet),total(vault.system.wallet))}</label>`);
      if (data) {requireFresh(r);await propose({kind:"cash",to:String(data.to),amount:Number(data.amount)});}
    });
    button(tools,"craft",say("协同造物","Commission"),()=>commission(members,r));
  }
  const summary=document.createElement("section");
  summary.innerHTML=`<h3>${say("可见现金","Visible cash")} · ${gold(people.reduce((n,a)=>n+total(a.system.wallet),0))} · v${r.version}</h3>`;
  for (const a of people) {
    const {cash,known,unknown,goal}=assets(a);
    const row=document.createElement("div");row.className="qm-tools";
    row.innerHTML=`<b>${esc(a.name)}</b> ${gold(cash)} · ${say("已知身家","Known assets")} ${gold(known)} ${unknown?" + ?":""}
      ${goal?`<meter max="${goal}" value="${Math.min(goal,known)}"></meter> <abbr>WBL</abbr> ${gold(goal)} (${gold(known-goal)})`:""}`;
    if (manage) button(row,"exchange",say("兑换","Exchange"),async()=>{
      const fields=coins.map(k=>`<label>${k}<input type="number" min="0" step="1" required name="${k}" value="${a.system.wallet[k]}"></label>`).join("");
      const data=await input(`${a.name} · ${gold(cash)}`,fields);
      if (data) {requireFresh(r);await propose({kind:"exchange",actor:a.id,coins:{pp:Number(data.pp),gp:Number(data.gp),sp:Number(data.sp),cp:Number(data.cp)}});}
    });
    if (gm && a!==vault) button(row,"jobs",say("排程","Queue"),()=>queue(a));
    summary.append(row);
  }
  for (const [key,job] of Object.entries(pack.work??{})) {
    const maker=members.find(a=>a.id===job.maker),buyer=members.find(a=>a.id===job.to);
    if (!maker || !buyer) continue;
    const board=document.createElement("p");summary.append(board);
    board.textContent=`#${key.slice(-6)} · ${maker.name} → ${buyer.name} · ${game.i18n.localize(`Reborn.Economy.${job.state}`)} · ${job.hours}/${job.duration}h · ${gold(job.cost)} · ${say("节省","Save")} ${gold(job.saving)}`;
  }
  const stock=document.createElement("section");
  const bar=document.createElement("div");bar.className="qm-tools";stock.append(bar);
  const search=document.createElement("input");search.type="search";search.placeholder=say("筛选物品","Filter items");search.value=filter;bar.append(search);
  search.setAttribute("aria-label",search.placeholder);
  const matrix=document.createElement("div");matrix.className="qm-matrix";matrix.tabIndex=0;stock.append(matrix);
  matrix.setAttribute("role","region");
  matrix.setAttribute("aria-label",say("物品分配","Inventory"));
  const table=document.createElement("table");matrix.append(table);
  const columns=[say("持有者","Holder"),say("物品 / 批次","Item / batch"),"lb",
    ...(manage?[say("选取数量","Select quantity"),say("交给","Send to")]:[say("操作","Action")])];
  table.innerHTML=`<thead><tr>${columns.map(name=>`<th scope="col">${name}</th>`).join("")}</tr></thead>`;
  const body=table.createTBody();
  const selected:{actor:string;item:string;check:HTMLInputElement;count:HTMLInputElement;to:HTMLSelectElement}[]=[];
  for (const a of people) for (const i of readable(a)) {
    const row=body.insertRow(),s=i.system,batch=a===vault?pack.origins[i.id]:null;
    row.insertCell().textContent=a.name;
    row.insertCell().textContent=`${label(i)} × ${s.quantity}${batch?` · #${batch.slice(-6)}`:""}`;
    row.insertCell().textContent=String(Math.round(s.weight*100)*s.quantity/100);
    row.dataset.term=`${a.name} ${label(i)}`.toLowerCase();
    if (manage && !s.equipped && !s.reserved) {
      const count=row.insertCell(),to=row.insertCell();
      count.innerHTML=`<input type="checkbox">${number("count",s.quantity,s.quantity)}`;
      to.innerHTML=`<select>${choices(people.filter(p=>p!==a))}</select>`;
      const input=count.querySelector<HTMLInputElement>("[type=number]")!,check=count.querySelector("input")!,recipient=to.querySelector("select")!;
      const item=`${a.name} · ${label(i)}`;
      check.setAttribute("aria-label",`${say("选取","Select")} · ${item}`);
      input.setAttribute("aria-label",`${say("数量","Quantity")} · ${item}`);
      recipient.setAttribute("aria-label",`${say("交给","Send to")} · ${item}`);
      input.disabled=s.identified===false;
      selected.push({actor:a.id,item:i.id,check,count:input,to:recipient});
    } else {
      const actions=row.insertCell();
      actions.colSpan=manage?2:1;
      if (!game.user.isGM && a===vault) button(actions,"claim",say("想要认领","Claim"),()=>claim(vault,i,r));
      else actions.textContent="—";
    }
  }
  const match=()=>{
    filter=search.value;
    for (const row of table.querySelectorAll<HTMLElement>("[data-term]")) row.hidden=!row.dataset.term?.includes(filter.trim().toLowerCase());
  };
  search.oninput=match;match();
  if (manage) {
    const picked=()=>selected.filter(s=>s.check.checked && !s.check.closest("tr")?.hidden);
    const all=document.createElement("button");
    all.type="button";all.textContent=say("选中可见项","Select visible");bar.append(all);
    all.onclick=()=>{
      for (const s of selected) s.check.checked=!s.check.closest("tr")?.hidden;
    };
    button(bar,"move",say("批量分配","Distribute"),()=>propose({kind:"move",lines:picked().map(s=>
      ({actor:s.actor,item:s.item,quantity:s.count.valueAsNumber,to:s.to.value}))}));
    if (shops.length) {
      const split=document.createElement("label");split.innerHTML=`<input type="checkbox">${say("回款平分","Split income")}`;bar.append(split);
      button(bar,"sell",say("打包出售","Sell batch"),()=>propose({kind:"sell",shop:shop.value,split:split.querySelector("input")!.checked,
        lines:picked().map(s=>({actor:s.actor,item:s.item,quantity:s.count.valueAsNumber}))}));
    }
  }
  const drop=dropped(vault);
  if (gm) for (const key of Object.keys(drop.actors)) if (canRecover(vault,r,key)) {
    button(tools,"recover",`${say("收回遗留行囊","Reclaim pack")} · ${game.actors.get(key)?.name??key}`,
      ()=>propose({kind:"recover",actor:key}));
  }
  const pages=[
    {key:"assets",label:say("资产与排程","Assets & jobs"),content:summary},
    {key:"stock",label:say("物品分配","Inventory"),content:stock}
  ];
  if (loadMode()==="off") return panelPages(root,title(),pages,root.dataset.pf1Page);
  const carriers=[...game.actors].filter(a=>carrier(a,r) && searchable(a));
  const area=document.createElement("section");
  area.innerHTML=`<h3>${say("公共负重分摊","Shared load")} · ${loadMode()}</h3>`;
  const fields=new Map<string,HTMLSelectElement>();
  const preview=document.createElement("div");area.append(preview);
  const changes=()=>Object.fromEntries([...fields].filter(([,el])=>!el.disabled && el.value!==el.dataset.prior)
    .map(([key,el])=>[key,el.value||null]));
  const draw=()=>{
    const places:Allocation={...pack.places};
    for (const [key,value] of Object.entries(changes())) {
      if (value) places[key]=value;
      else delete places[key];
    }
    const {loads,total,exempt,free}=shares(vault,r,places);
    preview.innerHTML=`${total/100} lb · ${say("免算","Exempt")} ${exempt/100} lb · <b class="${free && loadMode()==="strict"?"qm-alert":""}">${say("未分配","Unassigned")} ${free/100} lb</b>`;
    for (const a of carriers) {
      const row=document.createElement("div"),down=!!drop.actors[a.id],extra=(loads.get(a.id)??0)/100;
      row.className="qm-tools";
      row.textContent=loadPreview(a,extra,down);
      if (down) row.classList.add("qm-alert");
      if (gm || a.isOwner) button(row,"pack",down?say("拾回","Pick up"):say("卸包","Drop"),()=>propose({kind:"pack",actor:a.id,drop:!down}));
      preview.append(row);
    }
  };
  for (const [k,n] of weights(vault)) {
    const field=document.createElement("label"),select=document.createElement("select");
    const i=vault.items.get(k);
    if (i && !readableItem(i)) continue;
    field.textContent=`${i?label(i):say("硬币","Coins")} · ${n/100} lb`;
    select.innerHTML=option("","—")+choices(carriers)+option("bag",say("次元袋","Bag"))+option("base",say("基地","Base"));
    const prior=currentPlace(pack.places[k],r,drop.actors);
    if (prior && prior!=="base" && prior!=="bag" && (drop.actors[prior] || !carriers.some(a=>a.id===prior))) {
      select.innerHTML=option("",drop.actors[prior]?say("已卸包 · 待拾回","Dropped · awaiting pickup"):say("已分配 · 只读","Assigned · read only"));
      select.disabled=true;
    } else select.value=prior??"";
    select.dataset.prior=select.value;
    select.onchange=draw;select.dataset.load=k;
    fields.set(k,select);field.append(select);area.append(field);
  }
  draw();
  button(area,"assign",say("提交负重分摊","Submit load plan"),()=>propose({kind:"assign",places:changes()}));
  pages.push({key:"load",label:say("负重分摊","Shared load"),content:area});
  panelPages(root,title(),pages,root.dataset.pf1Page);
}
export async function openParty() {
  if (!enabled()) throw new LabError("Blocked");
  if (current) await current.close({animate:false});
  const dialog=new foundry.applications.api.DialogV2({window:{title:title(),resizable:true},position:{width:Math.min(920,innerWidth-24)},
    content:`<section class="${panelId}" data-pf1-panel="quarter" data-pf1-theme></section>`,modal:false,buttons:[{type:"button",action:"close",label:say("关闭","Close")}]});
  current=dialog;
  dialog.addEventListener("close",()=>{if (current===dialog) current=undefined;},{once:true});
  await dialog.render({force:true});
  const root=dialog.element.querySelector<HTMLElement>(`.${panelId}`)!;
  paintPanel(root);
  render(root);
  dialog.setPosition?.({left:null,top:null});
}
export function invalidatePanel() {
  const root=current?.element?.querySelector<HTMLElement>(`.${panelId}`);
  if (!root?.isConnected) return;
  root.replaceChildren();
  const refresh=document.createElement("button");refresh.type="button";
  refresh.textContent=say("资料已变，点击重新读取","Data changed — refresh");
  refresh.onclick=()=>void openParty().catch(report);
  root.append(refresh);
}
