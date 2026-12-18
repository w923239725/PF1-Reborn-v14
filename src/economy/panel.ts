import { checkGM, scope } from "../lab/authority";
import { cn, designated, stamp, write } from "../character/actor";
import { attends, roster } from "../quarter/state";
import type { Actor } from "../character/actor";
import { integer, numeric } from "../character/wizard";
import { gear, gearLabel, wallet } from "../character/sheet";
import { LabError } from "../lab/settlement";
import { AmbiguousGear } from "../lab/capacity";
import { esc, text, tr } from "../spells/display";
import { classes, isBook } from "../spells/schema";
import { liveSpells } from "../spells/catalog";
import { searchable } from "../library";
import { cashAmount, categories, copper, gold, recipe, slots, total, validCircle } from "./pricing";
import { estimate, newComparison, progress, schedule, validBase } from "./crafting";
import type { Design } from "./crafting";
import { account, assertInventory, assertNative, commit, equal, interrupted, jobs, ledger, sealRoute, undo } from "./ledger";
import type { Draft, Entry, Job } from "./ledger";
import { approve, buy, decide, pay, quoteTransfer, split, t, terms, tradable, transfer } from "./trade";
import { flow } from "../flow";
import { panelForm } from "../ux/tool-panel";
import { itemView } from "../content/view";
import { editMarket, initMarket, manageMarket, visit } from "./shop/panel";
import { readOnly } from "./shop/store";

type Form=Record<string,unknown>;
const {input,confirm}=panelForm("economy");
const workshop=panelForm("craft");
async function inline<T>(title:string,html:string,preview:(data:Form)=>{value:T;summary:string},prompt=input) {
  let reviewed:{value:T;summary:string}|undefined;
  const data=await prompt(title,`${html}<p data-quote aria-live="polite"></p>`,game.i18n.localize("Reborn.Flow.submit"),node=>{
    const output=node.querySelector<HTMLElement>("[data-quote]")!;
    const ok=node.querySelector<HTMLButtonElement>("[data-action=ok]")!;
    const update=()=>{
      const form:Form={};
      for (const f of node.querySelectorAll<HTMLInputElement>("input[name],select[name]")) {
        form[f.name]=f.type==="checkbox"?f.checked:f.value;
      }
      try {
        reviewed=preview(form);
        output.textContent=reviewed.summary;
        delete output.dataset.quoteError;
        ok.disabled=false;
      } catch (error) {
        reviewed=undefined;
        ok.disabled=true;
        output.dataset.quoteError="";
        output.textContent=error instanceof AmbiguousGear?error.message:game.i18n.localize("Reborn.Flow.refresh");
        if (!(error instanceof RangeError || error instanceof LabError)) console.warn("Reborn | Preview",error);
      }
    };
    node.addEventListener("input",update);
    node.addEventListener("change",update);
    update();
  });
  if (!data) return;
  if (!reviewed || reviewed.summary!==preview(data).summary) throw new LabError("Conflict");
  return {data,reviewed:reviewed.value};
}

function button(node:HTMLElement,key:string,run:()=>Promise<unknown>) {
  const b=node.ownerDocument.createElement("button");
  b.type="button"; b.dataset.economy=key; b.textContent=t(key==="market"?"townMarket":key);
  b.onclick=async()=>{
    if (b.disabled) return;
    b.disabled=true;
    try { await run(); }
    catch (error) {
      console.error("PF1 Reborn | Economy",error);
      const reason=error instanceof RangeError ? error.message : error instanceof LabError ? error.code : "invalid";
      const key=`Reborn.Economy.${reason}`;
      ui.notifications.error(error instanceof AmbiguousGear?error.message:
        reason==="difference"?t("upgrade"):game.i18n.localize(key)===key?t("invalid"):t(reason));
    } finally { b.disabled=false; }
  };
  node.append(b);
}
const option=(id:string,label:string,selected=false)=>`<option value="${esc(id)}" ${selected?"selected":""}>${esc(label)}</option>`;
const select=(key:string,content:string)=>`<label>${t(key)}<select name="${key}" required>${content}</select></label>`;
const gp=(key:string,amount=0)=>`<label>${t(key)} (gp)<input name="${key}" type="number" step="0.01" min="0" value="${amount/100}" required></label>`;
const count=(key:string,n:number,min:number,max:number)=>`<label>${t(key)}${numeric(key,n,min,max)}</label>`;
const check=(k:string)=>`<label><input type="checkbox" name="${k}">${t(k)}</label>`;
const actors=(test:(a:Actor)=>boolean)=>[...game.actors].filter(test);
const items=(a:Actor)=>[...a.items].filter(i=>i.type==="gear" && i.system.quantity>0 && !i.system.equipped && !i.system.reserved && tradable(i));
const itemLabel=(i:foundry.documents.Item)=>`${itemView(i).name} × ${i.system.quantity} · ${gold(i.system.price)}`+
  (i.system.product?.recipe.kind==="wand"?` · ${t("charges")} ${i.system.product.charges}/50`:"");
const money=(a:Actor)=>`${a.name} · ${gold(total(a.system.wallet))}`;
const none=()=>ui.notifications.info(t("none"));
function stackWarning(error:unknown) {
  if (!(error instanceof AmbiguousGear)) throw error;
  ui.notifications.warn(error.message);
}
async function setup(a:Actor) {
  checkGM();assertNative("trade");
  if (a.hasPlayerOwner || a.type!=="npc") throw new LabError("Invalid");
  const before=stamp(a);
  const data=await input(t("setup"),`<p>${t("setupHint")}</p>`+
    select("venue",["none","shop","loot"].map(k=>option(k,t(k),a.system.venue===k)).join("")));
  if (!data) return;
  if (!["none","shop","loot"].includes(String(data.venue)) || a.hasPlayerOwner) throw new LabError("Invalid");
  assertNative("trade");
  await write(a,before,{"system.venue":data.venue},()=>a.system.venue===data.venue);
}

async function shopping(a:Actor) {
  assertNative("trade");
  const shops=actors(s=>s.system.venue==="shop" && !s.hasPlayerOwner && searchable(s));
  const listings=shops.flatMap(s=>items(s).filter(i=>i.system.price>0 && i.testUserPermission(game.user,"OBSERVER"))
    .map(item=>({shop:s.id,item:item.id,label:`${s.name} · ${itemLabel(item)}`})));
  if (!listings.length) return none();
  const html=`<p>${esc(money(a))}</p>`+
    select("stock",listings.map((l,i)=>option(String(i),l.label)).join(""))+count("quantity",1,1,1000000);
  const intent=(form:Form)=>{
    const {shop,item}=listings[integer(form.stock,0,listings.length-1)];
    return {shop,item,buyer:a.id,quantity:integer(form.quantity,1,1000000)};
  };
  if (flow()!=="manual") {
    const result=await inline(t("shop"),html,form=>{
      const value=quoteTransfer(intent(form));
      return {value,summary:terms(value)};
    });
    if (result) await buy(intent(result.data),result.reviewed);
    return;
  }
  const data=await input(t("shop"),html);
  if (!data) return;
  await buy(intent(data));
}

export { deal as transferMenu };
async function deal(from:Actor) {
  assertNative("trade");checkGM();assertInventory(from);
  const targets=actors(a=>a!==from && a.type!=="hazard" && !a.system.bond && !a.system.masterLink && a.system.venue!=="market");
  if (!targets.length) return none();
  const sealed=[...from.items].filter(i=>i.type==="gear" && i.system.identified===false &&
    i.system.quantity>0 && !i.system.equipped && !i.system.reserved && i.system.seal && targets.some(a=>sealRoute(from,a)));
  const rows=[...items(from).map(i=>option(i.id,itemLabel(i))),...sealed.map(i=>option(i.id,`${gearLabel(i)} ×${i.system.quantity}`))].join("");
  const note=sealed.length?`<p>${cn()?"密封物品仅可在战利品箱与角色之间整批、无价转交。":
    "Transfer sealed lots whole and at no price between loot and a character."}</p>`:"";
  const data=await input(t("transfer"),`<p>${esc(money(from))}</p>`+note+select("stock",rows+option("cash",t("cash")))+
    select("recipient",targets.map(a=>option(a.id,money(a))).join(""))+count("quantity",1,1,1000000)+gp("total"));
  if (!data) return;
  const to=targets.find(a=>a.id===data.recipient);
  if (!to) throw new LabError("Invalid");
  if (data.stock==="cash") {
    const amount=await input(t("cash"),gp("payment"));
    if (amount) await decide(()=>pay(account(from.id),account(to.id),copper(amount.payment,cashAmount)));
    return;
  }
  await decide(()=>transfer(account(from.id),account(to.id),String(data.stock),
    integer(data.quantity,1,1000000),copper(data.total))).catch(stackWarning);
}

export async function divide(from:Actor) {
  assertNative("trade");checkGM();
  const version=roster().version,party=actors(a=>a.type==="character" && attends(a));
  const html=`<p>${esc(money(from))}\n${esc(items(from).map(itemLabel).join("\n"))}</p>
    <p>${t("splitHint")}</p>`+party.map(a=>`<label><input type="checkbox" name="p${a.id}">${esc(a.name)}</label>`).join("");
  const build=(data:Form)=>split(account(from.id),party.filter(a=>data[`p${a.id}`]===true).map(a=>account(a.id)),version);
  if (flow()!=="manual") {
    const result=await inline(t("split"),html,data=>{
      const value=build(data);
      return {value,summary:value.summary};
    });
    if (result) await decide(()=>build(result.data),result.reviewed).catch(stackWarning);
    return;
  }
  const data=await input(t("split"),html);
  if (!data) return;
  await decide(()=>build(data)).catch(stackWarning);
}

const now=()=>Math.floor(game.time.worldTime/86400);
export async function design(a:Actor) {
  checkGM();assertNative("craft");
  const mode=flow();
  const before=stamp(a);
  const old=items(a).filter(i=>{
    if (i.system.quantity!==1 || !i.system.price) return false;
    if (i.system.product) return !["scroll","potion","wand"].includes(i.system.product.recipe.kind);
    return validBase(i.system.contentId);
  });
  const first=await workshop.input(t("craft"),select("kind",categories.map(k=>option(k,t(k))).join(""))+
    select("original",option("new",t("new"))+old.map(i=>option(i.id,itemLabel(i))).join(""))+
    select("book",classes.map(b=>option(b,tr(b))).join("")));
  if (!first) return;
  const original=old.find(i=>i.id===first.original);
  if (first.original!=="new" && !original) throw new LabError("Invalid");
  const prior=original?.system.product?.recipe;
  const kind=prior?.kind??categories.find(k=>k===first.kind);
  const book=first.book;
  if (!kind || !isBook(book)) throw new LabError("Invalid");
  const consumable=["scroll","potion","wand"].includes(kind);
  const custom=kind==="custom";
  const armor=!original && (kind==="armor" || kind==="shield");
  const choices=consumable?liveSpells().flatMap(s=>s.bindings.filter(b=>b.book===book && validCircle(kind,s.id,b.level))
    .map(b=>option(s.id,`${b.level} · ${text(s).name}`))).join(""):"";
  const html=`<fieldset><legend>${t(kind)}</legend><label>${t("name")}<input name="name" required maxlength="100" value="${esc(original?.name??"")}"></label>`+
    count("cl",prior?.cl??(consumable?1:3),1,20)+
    (consumable ? select("spell",choices)+gp("component")+(kind==="potion"?check("eligibleTarget"):"") :
      (original?`<p>${esc(itemLabel(original))}</p>`:gp("base"))+count("missing",0,0,20)+
      gp("component",prior?.component)+
      (custom ? select("slot",slots.map(k=>option(k,t(k),k===(prior?.slot??"none"))).join(""))+
        gp("custom",prior?.custom)+gp("additional",prior?.additional) :
        count("enhancement",prior?.enhancement??1,1,5)+count("equivalent",prior?.equivalent??0,0,10)+
        gp("fixed",prior?.fixed)+(prior?"":check("masterwork"))))+
    (armor ? count("defense",1,1,94)+count("dexCap",-1,-1,99)+count("penalty",0,0,99)+check("restrictive")+check("heavy") : "")+
    (original?"":`<label>${t("weight")}<input name="weight" type="number" step="0.01" min="0" max="1000000" required value="0"></label>`)+
    `</fieldset><fieldset><legend>${t("material")} · ${t("schedule")}</legend>`+
    select("material",option("none",t("noMaterial"))+items(a).filter(i=>i!==original).map(i=>option(i.id,itemLabel(i))).join(""))+
    count("units",1,1,1000000)+count("start",now(),0,100000000)+`</fieldset><p>${t("costHint")}</p>`;
  const parse=(form:Form):Design=>({name:String(form.name??"").trim(),start:integer(form.start,0,100000000),reason:String(form.reason??"").trim(),
    ...(original && {original:original.id}),masterwork:!!prior || form.masterwork===true,eligibleTarget:form.eligibleTarget===true,
    ...(!original && {properties:{weight:Number(form.weight),...(armor && {defense:integer(form.defense,1,94),
      dexCap:integer(form.dexCap,-1,99),penalty:integer(form.penalty,0,99),restrictive:form.restrictive===true,heavy:form.heavy===true})}}),
    ...(form.material!=="none" && {material:{id:String(form.material),quantity:integer(form.units,1,1000000)}}),
    recipe:recipe.parse({kind,book,cl:Number(form.cl),slot:custom?form.slot:consumable?"none":kind==="weapon"?"hand":kind,
      base:prior?.base??original?.system.price??copper(form.base??0),enhancement:Number(form.enhancement??0),equivalent:Number(form.equivalent??0),
      fixed:copper(form.fixed??0),additional:copper(form.additional??0),custom:copper(form.custom??0),
      component:copper(form.component??0),spell:form.spell??"",missing:Number(form.missing??0)})});
  const inspect=(form:Form)=>{
    const value=parse(form);
    const {q}=estimate(a,value);
    const fresh=newComparison(value);
    const summary=[`${money(a)} · ${value.name}`,`${t("market")} ${gold(q.market)} · ${t("prior")} ${gold(q.prior)}`,
      `${t("difference")} ${gold(q.delta)} · ${t("newCost")} ${gold(fresh.cost)}`,
      `${t("cost")} ${gold(q.cost)} = ${gold(q.base)} + ${gold(q.supplies)} + ${gold(q.material)}`,
      `${q.hours} h · DC ${q.dc} · ${t("charges")} ${q.charges} · ${t("start")} ${value.start}`,
      value.material?`${a.items.get(value.material.id)?.name} × ${value.material.quantity}`:"",
      q.exceptions.map(t).join(" / "),t("reserve")].join("\n");
    return {value,summary,q};
  };
  const title=`${t("craft")} · ${t(kind)}`;
  const compact=mode!=="manual";
  const form=compact?(await inline(title,html,inspect,workshop.input))?.data:await workshop.input(title,html);
  if (!form) return;
  if (before!==stamp(a)) throw new LabError("Conflict");
  const {q,value:design,summary:detail}=inspect(form);
  if (q.exceptions.length) {
    const ruling=await workshop.input(t("exception"),`<p>${esc(detail)}</p><label>${t("reason")}<input name="reason" maxlength="240" required></label>`,
      compact?t("schedule"):undefined);
    if (!ruling) return;
    design.reason=String(ruling.reason??"").trim();
  }
  if (!compact && !await workshop.confirm(t("schedule"),`${detail}\n${design.reason}`)) return;
  const id=foundry.utils.randomID();
  await commit("craft",undefined,log=>{
    if (before!==stamp(account(a.id)) || jobs(log).some(j=>j.id===id)) throw new LabError("Conflict");
    return schedule(a,design,id);
  });
  ui.notifications.info(t("settled"));
}

function jobLine(j:Job) {
  return `${j.name} · ${t(j.state)} · ${j.hours}/${j.quote.hours} h · ${gold(j.quote.cost)} · ${t("start")} ${j.start}`;
}
export async function queue(a:Actor) {
  const log=await ledger();
  const owned=jobs(log).filter(j=>j.actor===a.id);
  const open=owned.filter(j=>["queued","working","paused"].includes(j.state));
  if (!open.length || !game.settings.get(scope,"crafting")) {
    if (!owned.length) return none();
    await workshop.confirm(t("queue"),owned.map(jobLine).join("\n"));return;
  }
  const data=await workshop.input(t("queue"),`<p>${t("day")} ${now()} · ${t("workHint")}</p>`+
    select("job",open.map(j=>option(j.id,jobLine(j))).join(""))+
    select("operation",["work","pause","resume","cancel"].map(k=>option(k,t(k))).join(""))+
    `<details><summary>${t("history")}</summary><p>${esc(owned.map(jobLine).join("\n"))}</p></details>`);
  if (!data) return;
  const job=open.find(j=>j.id===data.job);
  const op=data.operation;
  if (!job || !(op==="work" || op==="pause" || op==="resume" || op==="cancel")) throw new LabError("Invalid");
  const hours=Math.min(8,job.quote.hours-job.hours);
  let check:number|undefined;
  if (op==="work" && job.hours+hours===job.quote.hours) {
    const form=await workshop.input(`DC ${job.quote.dc}`,`<p>${t("finishHint")}</p>`+
      `<label>${t("check")}<input type="number" min="-999" max="999" name="check" required></label>`);
    if (!form) return;
    check=integer(form.check,-999,999);
  }
  const before=stamp(a);
  const preview=progress(a,job,log,op,hours,check);
  const note=op==="cancel"?t(job.hours?"startedCancel":"refund"):"";
  if (!await workshop.confirm(t(op),`${preview.summary}\n${note}\n${detail(preview)}`)) return;
  await commit("craft",undefined,live=>{
    if (before!==stamp(account(a.id)) || !equal(jobs(live),jobs(log))) throw new LabError("Conflict");
    const planned=progress(a,job,live,op,hours,check);
    if (planned.job?.day!==preview.job?.day) throw new LabError("Conflict");
    return planned;
  });
  ui.notifications.info(t("settled"));
}

function detail(e:Draft) {
  return e.steps.map(s=>{
    const name=game.actors.get(s.actor)?.name??s.actor;
    if (s.kind==="trap" || s.kind==="packing" || s.kind==="packDrops") return name;
    if (s.kind==="impact") return `${name} · HP ${s.before.hp} → ${s.after.hp}`;
    if (s.kind==="xp") return `${name} · XP ${s.before} → ${s.after}`;
    if (s.kind==="ability") return `${name} · ${s.key} · −1`;
    if (s.kind==="clock") return `${s.before}s → ${s.after}s`;
    if (s.kind==="care") return `${name} · HP ${s.before.vitals.hp} → ${s.after.vitals.hp}`;
    if (s.kind==="wallet") return `${name} · ${gold(total(s.before))} → ${gold(total(s.after))}`;
    if (s.kind==="spell") return `${name} · ${s.key} · ${s.before.length} → ${s.after.length}`;
    if (s.kind==="timed") return `${name} · ${s.after.map(v=>v.key).join(", ")}`;
    if (s.kind==="stock") return `${name} · ${s.key} · ${t("soldCount")} ${s.before} → ${s.after}`;
    return `${name} · ${s.before?.name??s.after?.name} · ${s.before?.system.quantity??0} → ${s.after?.system.quantity??0}`;
  }).join("\n");
}
async function history() {
  const log=await ledger();
  if (!log.length) return none();
  const last=log.filter(e=>e.phase!=="undone").at(-1);
  const line=(e:Entry)=>`#${e.id.slice(-6)} · ${e.phase} · ${e.summary}\n${detail(e)}`;
  const choice=await input(t("history"),`<p>${interrupted(log)?t("Pending"):""}</p>`+
    (last?check("undo"):"")+log.reverse().map(e=>`<details><summary>${esc(`${e.phase} · ${e.summary}`)}</summary>
    <p>${esc(line(e))}</p><small>${esc(`GM ${e.gm} · ${e.time}s · ${e.cursor}/${e.steps.length} · ${e.request??e.id}`)}</small>
    ${e.job?`<p>${esc(`${jobLine(e.job)} · DC ${e.job.quote.dc}\n${e.job.quote.exceptions.map(t).join(" · ")} ${e.job.reason}`)}</p>`:""}</details>`).join(""));
  if (choice?.undo && last && await confirm(t("undo"),line(last))) {
    await undo(last.id);ui.notifications.info(t("settled"));
  }
}

export function initEconomy() {
  initMarket(button);
  Hooks.on("renderActorDirectory",(_,html)=>{
    if (designated() && !html.querySelector("[data-economy=history]")) {
      const root=html.querySelector<HTMLElement>(".directory-header")??html;
      button(root,"history",history);
      if (!readOnly()) {
        button(root,"createMarket",()=>editMarket());
        button(root,"manageMarket",manageMarket);
      }
    }
  });
  Hooks.on("renderCreatureSheet",({actor:a},html)=>{
    if (a.isToken || !a.isOwner || game.actors.get(a.id)!==a || a.system.venue==="market") return;
    const root=html.querySelector<HTMLElement>(".reborn-card");
    if (!root || root.querySelector("[data-market]")) return;
    const bar=root.ownerDocument.createElement("div");
    bar.dataset.market="1";bar.className="reborn-actions";
    root.prepend(bar);
    if (a.type==="character") button(bar,"market",()=>visit(a));
    if (game.settings.get(scope,"economy") && !game.settings.get(scope,"externalTrade")) {
      if (a.type==="character") button(bar,"shop",()=>shopping(a));
      if (designated()) {
        if (a.type==="npc" && !a.hasPlayerOwner) button(bar,"setup",()=>setup(a));
        if (a.system.venue==="loot") button(bar,"split",()=>divide(a));
        button(bar,"transfer",()=>deal(a));
      }
    }
    if (designated() && !a.system.bond) {
      if (!a.system.build) {
        button(bar,"inventory",async()=>{
          const choice=await input(money(a),select("stock",option("new",t("new"))+
            [...a.items].filter(i=>i.type==="gear" && i.system.identified!==false && !i.system.reserved).map(i=>option(i.id,itemLabel(i))).join("")));
          if (choice) await gear(a,choice.stock==="new"?undefined:String(choice.stock));
        });
        button(bar,"wallet",()=>wallet(a));
      }
      if (game.settings.get(scope,"crafting")) button(bar,"craft",()=>design(a));
      button(bar,"queue",()=>queue(a));
    }
  });
  Hooks.on("renderChatMessageHTML",(message,html)=>{
    if (!designated() || message.blind || !game.settings.get(scope,"economy") || game.settings.get(scope,"externalTrade") ||
        !message.isContentVisible || !message.whisper.includes(game.user.id) ||
        !message.getFlag(scope,"purchase") || html.querySelector("[data-economy=approve]")) return;
    button(html,"approve",()=>approve(message));
  });
}
