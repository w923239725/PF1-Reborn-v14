import { addDropTemplate, dailyPreparationNotice, dropTarget, dropTemplate, noBookNotice, writesKnown } from "../character/drop";
import { character, designated, type Actor } from "../character/actor";
import { casting } from "../character/daily";
import { searchCatalog, itemTypes, type CatalogHit } from "./search";
import { catalogByDoc, catalogById, publicName } from "./catalog";
import { catalogOrder, gearGroup, type GearGroup } from "./ordering";
import { readableItem, searchNames } from "./view";
import { publicLocaleText } from "./locale";
import { sealedLocaleItem } from "./actor-locale";
import { checkGM, report, scope, writer } from "../lab/authority";
import { LabError } from "../lab/settlement";
import { turnWrite } from "../lab/turn";
import { disclosed, publicTemplate, searchable } from "../library";
import { visibleToken } from "../summaries";
import { byId } from "../spells/catalog";
import { confirm, esc, input, tr } from "../spells/display";
import { classes, isBook, type Book } from "../spells/schema";
import { gold } from "../economy/pricing";
import { assertNative } from "../economy/ledger";
import { buy, quoteTransfer } from "../economy/trade";
import { quoteVirtualShop, request, shelf } from "../economy/shop/orders";
import { store } from "../economy/shop/store";
import { family } from "../forms/catalog";
import { panToToken } from "../forms/placement";
import { decision } from "../governance/policy";
import { itemRefs } from "../governance/changes";
import { creatureTags } from "./character";
import { extension, listed, packEntry, visibleSource } from "../governance/registry";
import { quickCardTarget } from "./quick-key";

type Item=foundry.documents.Item;
type Market={shop:string;key:string};
export type QuickHit=Readonly<CatalogHit & {market?:Market}>;
// Undefined permits the global search shortcut. Null is a deliberate browse-only selection.
export type QuickContext={actor?:Actor|null;book?:Book;level?:number};
const itemSet=new Set<string>(itemTypes);
export const quickSay=(cn:string,en:string)=>game.i18n.lang==="cn"?cn:en;
export const rowName=(row:QuickHit)=>row.label??row.name;
const deny=()=>new LabError("Blocked");
const stale=()=>new LabError("Unavailable");
const chatName=(name:string)=>publicLocaleText(name,"name")??quickSay("检索条目","Catalog result");
const contexts=new WeakMap<Item,QuickContext>();
export const detailContext=(item:Item)=>contexts.get(item);
const owned=(a?:Actor):a is Actor=>!!a && dropTarget(a) && searchable(a);

export function currentQuickActor() {
  const controlled=[...game.scenes.active?.tokens??[]].filter(t=>t.object?.controlled &&
    t.actorLink && !t.hidden && owned(t.actor??undefined));
  if (controlled.length===1) return controlled[0].actor??undefined;
  const assigned=(game.user as LabUser & {character?:Actor|null}).character;
  if (owned(assigned??undefined)) return assigned!;
  const candidates=[...game.actors].filter(owned);
  return candidates.length===1?candidates[0]:undefined;
}

export function currentQuickBook(a?:Actor):Book|undefined {
  if (!owned(a)) return;
  const circle=a.sheet?.element?.querySelector<HTMLSelectElement>("[data-dashboard-circle]");
  if (circle) {
    const [book,level]=circle.value.split("-");
    return isBook(book) && /^[0-9]$/.test(level) && circle.value===`${book}-${level}` &&
      Object.hasOwn(a.system.spellSlots,circle.value)?book:undefined;
  }
  const steps=a.system.build?.steps??[];
  const hero=steps.length?character(a):undefined;
  if (hero) {
    const last=steps.slice().reverse().map(s=>s.job).find((job):job is Book=>
      isBook(job) && Array.from({length:10},(_,n)=>n).some(n=>casting(hero,job,n).unlocked));
    if (last) return last;
  }
  return classes.find(book=>Object.keys(a.system.spellSlots).some(key=>key.startsWith(`${book}-`)));
}

async function chooseActor(preferred?:Actor|null) {
  if (preferred===null) {
    ui.notifications.info(quickSay("请先在检索窗口选择操作角色。","Select an acting character in the search window first."));
    return;
  }
  if (preferred) {
    if (!owned(preferred)) throw deny();
    return preferred;
  }
  const a=currentQuickActor();
  if (a) return a;
  const choices=[...game.actors].filter(owned);
  if (!choices.length) throw deny();
  const pick=await input(quickSay("选择有操作权的角色","Select an owned character"),
    `<select name="actor" required>${choices.map(a=>`<option value="${esc(a.id)}">${esc(publicName(a.name))}</option>`).join("")}</select>`);
  if (!pick) return;
  const chosen=choices.find(a=>a.id===pick.actor);
  if (!owned(chosen)) throw deny();
  return chosen;
}

export function nativeRow(uuid:string,source:CatalogHit["source"],inventory=false) {
  return searchCatalog("",{source,limit:1},{uuid,inventory,labels:true}).then(rows=>rows[0]);
}

async function live(row:QuickHit) {
  if (row.market) throw stale();
  const user=game.user,check=()=>{
    if (game.user!==user || !game.ready) throw stale();
  };
  const found=await nativeRow(row.uuid,row.source,!!row.parentId);
  check();
  if (!found || found.type!==row.type || found.parentId!==row.parentId) throw stale();
  let item:Item|undefined,actor:Actor|undefined,pack:LabPack|undefined,token:LabToken|undefined;
  if (found.pack) {
    const key=found.pack;
    pack=game.packs.get(key);
    const permitted=()=>pack && game.packs.get(key)===pack && pack.index?.has(found.id)!==false &&
      pack.visible && pack.testUserPermission(user,"OBSERVER");
    if (!pack || !permitted()) throw stale();
    const doc=await pack.getDocument(found.id);
    check();
    if (!permitted() || !doc || doc.uuid!==found.uuid || doc.type!==found.type) throw stale();
    if ("prototypeToken" in doc) {
      if (!(user.isGM?searchable(doc):publicTemplate(doc))) throw stale();
      actor=doc;
    } else item=doc;
  } else if (found.parentId) {
    const a=game.actors.get(found.parentId);
    if (!a || !searchable(a)) throw stale();
    item=a.items.get(found.id);
    if (!item || item.parent!==a) throw stale();
  } else if (found.source==="token") {
    const scene=game.scenes.active;
    token=scene?.tokens.get(found.id);
    if (!scene || !token || found.uuid!==`Scene.${scene.id}.Token.${token.id}` || !visibleToken(scene,token)) throw stale();
    actor=token.actor??undefined;
  } else if (itemSet.has(found.type)) item=[...game.items].find(i=>i.id===found.id && !i.parent);
  else actor=game.actors.get(found.id);
  if (!(item || actor) || item && (item.uuid!==found.uuid || !readableItem(item)) ||
      actor && (!token && actor.uuid!==found.uuid || !searchable(actor))) throw stale();
  if (item && (sealedLocaleItem(item)!==!!found.unidentified || pack && sealedLocaleItem(item))) throw stale();
  if (found.unidentified) return {row:found,item,actor,pack,token};
  const checkStatus=decision(),identity=item?.system??(actor && creatureTags(actor))??{};
  if (pack ? !listed(pack.collection,found.id,identity,checkStatus) : !visibleSource(identity,checkStatus)) throw stale();
  const base=pack && (packEntry(pack.collection,found.id)??(pack.collection.startsWith(`${scope}.`)?
    catalogByDoc.get(found.id):undefined));
  const policy=checkStatus(base||identity);
  return {row:quickBlocked(found)?found:{...found,...policy},item,actor,pack,token};
}

export function quickBlocked(row:QuickHit) {
  return !!(row.reason || row.availability && row.availability!=="allowed");
}
const allow=(row:QuickHit)=>{if (quickBlocked(row)) throw deny();};
const allowedItem=(item:Item)=>{
  const check=decision();
  return itemRefs(item.system).every(ref=>!check(ref).reason && visibleSource(ref,check));
};

export async function marketMatches(query:string,a:Actor|undefined,limit:number,signal?:AbortSignal,group?:GearGroup):Promise<QuickHit[]> {
  if (!owned(a)) return [];
  const user=game.user,match=searchNames(query);
  const shops=[...game.actors].filter(s=>{
    if (s.type!=="npc" || s.system.venue!=="market" || s.system.bond || s.system.masterLink || !searchable(s)) return false;
    try {store(s,user);return true;} catch {return false;}
  });
  const rows=await Promise.all(shops.map(async s=>{
    try {
      const page=await shelf(s.id,a.id);
      if (user!==game.user || !owned(a) || !searchable(s) || game.actors.get(s.id)!==s) return [];
      const name=publicName(s.name);
      return page.buy.flatMap((row):QuickHit[]=>{
        if (!match([row.name,row.terms,row.key,name])) return [];
        const id=row.key.replace(/^(?:potion|scroll|wand):[a-z]+:/,"");
        const entry=extension(id)??catalogById.get(id);
        const kind=gearGroup(entry?.type==="gear"?entry.subtype:row.category,
          entry && "category" in entry?entry.category:undefined,row.category);
        if (group && group!==kind) return [];
        return [{id:row.key,uuid:`Market.${s.id}.${row.key}`,name:row.name,type:"gear",source:"world",parentId:s.id,
          group:kind,english:entry?.en.name??row.name,parentName:name,description:row.description,stock:true,
          market:{shop:s.id,key:row.key}}];
      }).sort(catalogOrder).slice(0,limit);
    } catch {return [];}
  }));
  signal?.throwIfAborted();
  return rows.flat().sort(catalogOrder).slice(0,limit);
}

export async function purchaseDraft(hit:QuickHit,preferred?:Actor|null) {
  const buyer=await chooseActor(preferred);
  if (!buyer) return;
  assertNative("trade");
  const user=game.user;
  if (hit.market) {
    const {shop,key}=hit.market;
    const read=async()=>{
      const page=await shelf(shop,buyer.id);
      if (page.readOnly || user!==game.user || !owned(buyer)) throw deny();
      const row=page.buy.find(r=>r.key===key);
      if (!row) throw stale();
      return {page,row};
    };
    const {page,row}=await read();
    if (row.state!=="buy" && row.state!=="probe") throw deny();
    const title=row.state==="buy"?quickSay("购买草稿","Purchase draft"):quickSay("询货草稿","Stock inquiry draft");
    const form=await input(title,`<p>${esc(`${page.name} · ${row.name} · ${gold(row.price)}`)}</p>
      <label>${quickSay("数量","Quantity")}<input name="quantity" type="number" min="1" max="${
        row.state==="probe" || row.category==="wand"?1:row.remaining??1000000}" value="1" required></label>`);
    if (!form) return;
    const current=await read();
    if (current.page.cycle!==page.cycle || current.row.state!==row.state || current.row.price!==row.price) throw new LabError("Conflict");
    const raw={shop,key,buyer:buyer.id,action:row.state,quantity:Number(form.quantity)} as const;
    const quote=await quoteVirtualShop(raw);
    if (quote.readOnly || quote.unit!==row.price || quote.cycle!==page.cycle) throw new LabError("Conflict");
    await request(raw,quote);
    return;
  }
  const {row,item}=await live(hit);
  allow(row);
  if (!row.stock || !row.parentId || !item || !allowedItem(item)) throw deny();
  const unit=item.system.price;
  const form=await input(quickSay("购买草稿","Purchase draft"),
    `<p>${esc(`${row.parentName??""} · ${rowName(row)} · ${gold(unit)}`)}</p>
    <label>${quickSay("数量","Quantity")}<input name="quantity" type="number" min="1" max="${item.system.quantity}" value="1" required></label>`);
  if (!form) return;
  if (user!==game.user || !owned(buyer)) throw stale();
  const raw={shop:row.parentId,item:row.id,buyer:buyer.id,quantity:Number(form.quantity)};
  const quote=quoteTransfer(raw);
  if (quote.price!==raw.quantity*unit || !await confirm(quickSay("核对购买报价","Review purchase quote"),
    `${chatName(rowName(row))} × ${raw.quantity} · ${gold(quote.price)}`)) return;
  const current=await live(hit);
  allow(current.row);
  if (game.user!==user || !owned(buyer) || !current.row.stock || current.item!==item || unit!==item.system.price ||
      !allowedItem(item)) throw new LabError("Conflict");
  await buy(raw,quote);
}

export async function openQuickDetail(hit:QuickHit,context:QuickContext={}) {
  if (hit.stock || hit.market) return purchaseDraft(hit,context.actor);
  const {row,item,actor}=await live(hit);
  if (row.stock) return purchaseDraft(row,context.actor);
  if (item && row.unidentified) {
    await confirm(row.name,quickSay("未鉴定；仅显示外观。","Unidentified; appearance only."));
    return;
  }
  if (item) {
    contexts.set(item,context);
    return item.sheet.render({force:true});
  }
  return actor?.sheet.render({force:true});
}

function learnable(a:Actor,row:QuickHit) {
  if (!a.system.build) return [];
  const hero=character(a);
  return (row.bindings??[]).flatMap(b=>isBook(b.book) && casting(hero,b.book,b.level).unlocked?
    [{book:b.book,level:b.level}]:[]);
}

export async function acquireQuick(hit:QuickHit,mode:"book"|"card",context:QuickContext={}) {
  const a=await chooseActor(context.actor);
  if (!a) return;
  const {row,item}=await live(hit);
  if (!item || !dropTemplate(item) || row.stock || row.unidentified || quickBlocked(row) && !designated()) throw deny();
  if (mode==="card") return addDropTemplate(a,row.uuid,{mode});
  if (row.type!=="spell") throw deny();
  const matching=learnable(a,row).filter(b=>(context.book===undefined || b.book===context.book) &&
    (context.level===undefined || b.level===context.level));
  const bindings=matching.filter(b=>writesKnown(b.book));
  if (!bindings.length) {
    if (matching.length) return ui.notifications.info(dailyPreparationNotice());
    if (context.book!==undefined || context.level!==undefined) return ui.notifications.info(noBookNotice(true));
    throw new LabError("NoSlots");
  }
  const preferred=context.book??currentQuickBook(a);
  let selected=bindings.length===1?bindings[0]:bindings.find(b=>b.book===preferred);
  if (!selected) {
    const pick=await input(quickSay("选择法术书与环级","Select spellbook and circle"),
      `<select name="binding" required>${bindings.map((b,i)=>`<option value="${i}">${esc(tr(b.book))} · ${b.level}</option>`).join("")}</select>`);
    if (!pick) return;
    selected=bindings[Number(pick.binding)];
  }
  if (!selected) throw new LabError("NoSlots");
  return addDropTemplate(a,row.uuid,{mode,book:selected.book,level:selected.level});
}

export async function shareQuick(hit:QuickHit,preferred?:Actor|null) {
  if (hit.market) {
    const buyer=await chooseActor(preferred);
    if (!buyer) return;
    const {shop,key}=hit.market,user=game.user;
    const fetchName=async()=>{
      const page=await shelf(shop,buyer.id),row=page.buy.find(r=>r.key===key);
      if (!row || game.user!==user || !owned(buyer)) throw stale();
      return chatName(row.name);
    };
    const name=await fetchName();
    if (!await confirm(quickSay("仅私发给自己","Send privately to yourself"),name)) return;
    if (name!==await fetchName()) throw stale();
    if (!await foundry.documents.ChatMessage.create({whisper:[user.id],flags:{},content:`<p>${esc(name)}</p>`}))
      throw new LabError("Uncertain");
    return;
  }
  const {row,item,actor,pack,token}=await live(hit);
  const user=game.user,all=[...game.users.values()].filter(u=>!u.isGM);
  const audience=!(token || row.stock || row.parentId || row.unidentified || row.type==="hazard" || quickBlocked(row)) &&
    (!pack || all.every(u=>pack.testUserPermission(u,"OBSERVER"))) &&
    (!item || all.every(u=>item.testUserPermission(u,"OBSERVER"))) &&
    (!actor || all.every(u=>disclosed(actor,u)));
  const title=quickSay("发送检索条目","Send catalog result");
  const name=chatName(rowName(row));
  if (!await confirm(title,`${name}\n${audience?quickSay("发送到公开聊天","Send to public chat"):quickSay("仅私发给自己","Send privately to yourself")}`)) return;
  const current=await live(hit);
  const readers=[...game.users.values()].filter(u=>!u.isGM);
  if (game.user!==user || chatName(rowName(current.row))!==name || !!current.row.unidentified!==!!row.unidentified ||
      audience && (quickBlocked(current.row) || current.pack && !readers.every(u=>current.pack!.testUserPermission(u,"OBSERVER")) ||
        current.item && !readers.every(u=>current.item!.testUserPermission(u,"OBSERVER")) ||
        current.actor && !readers.every(u=>disclosed(current.actor!,u)))) throw new LabError("Conflict");
  if (!await foundry.documents.ChatMessage.create({whisper:audience?[]:[user.id],flags:{},content:`<p>${esc(name)}</p>`}))
    throw new LabError("Uncertain");
}

type Point={x:number;y:number};
type Board={scene?:LabScene;level?:{id:string};canvasCoordinatesFromClient?(point:Point):Point};
const board=()=> (globalThis as typeof globalThis & {canvas?:Board}).canvas;
const creaturePreview=(a:Actor)=>a.type==="npc" && !a.system.bond && !a.system.masterLink &&
  !a.getFlag(scope,"prepBatch") && !a.getFlag(scope,"summonBatchId") && (!a.system.venue || a.system.venue==="none");

export async function openSummons(hit:QuickHit,preferred?:Actor|null) {
  const a=await chooseActor(preferred);
  if (!a) return;
  const {row,item,actor}=await live(hit);
  allow(row);
  const {workbench}=await import("../forms");
  if (actor) {
    if (!await confirm(quickSay("召唤部署申请","Summon deployment request"),
      `${rowName(row)} · ${quickSay("请在工作台选择该生物与合法施法来源。","Select this creature and a legal cast in the workbench.")}`)) return;
    allow((await live(hit)).row);
    if (!owned(a)) throw deny();
    return workbench(a);
  }
  const spell=item?.system.contentId && byId.get(item.system.contentId);
  const mode=spell && family(spell.id)?.mode;
  if (!spell || mode!=="monster" && mode!=="ally") throw deny();
  const {abilities}=await import("../forms/catalog");
  const offers=abilities(a,game.user).casts.filter(c=>c.spell===spell.id && !c.reason);
  if (!offers.length) throw new LabError("NoSlots");
  const only=offers.length===1?offers[0]:offers.find(o=>o.book===currentQuickBook(a));
  if (only) {
    allow((await live(hit)).row);
    if (!owned(a)) throw deny();
    return workbench(a,only.id);
  }
  const form=await input(quickSay("召唤部署申请","Summon deployment request"),`<select name="cast" required>${
    offers.map((o,i)=>`<option value="${i}">${esc(o.label)}</option>`).join("")}</select>`);
  if (!form) return;
  const selected=offers[Number(form.cast)];
  if (!selected || !owned(a)) throw deny();
  allow((await live(hit)).row);
  return workbench(a,selected.id);
}

async function deploymentReview(hit:QuickHit,scene:LabScene,point:Point) {
  const user=game.user,gm=writer(),title=quickSay("地图部署申请","Map deployment request");
  const {row}=await live(hit);
  allow(row);
  if (!await confirm(title,`${rowName(row)} · ${publicName(scene.name)}`)) return;
  const current=await live(hit);
  allow(current.row);
  if (user!==game.user || gm!==writer() || game.scenes.active!==scene || board()?.scene!==scene ||
      !scene.testUserPermission(user,"OBSERVER") || !scene.dimensions.sceneRect.contains(point.x,point.y)) throw stale();
  if (!await foundry.documents.ChatMessage.create({whisper:[...new Set([gm.id,user.id])],flags:{},content:
    `<p>${esc(`${title} · ${chatName(rowName(current.row))} · ${chatName(scene.name)}`)}</p>`+
    `<p>${esc(`${current.row.uuid} · ${point.x}, ${point.y}`)}</p>`})) throw new LabError("Uncertain");
  ui.notifications.info(quickSay("已发送指定 GM；不会直接创建棋子。","Sent to the designated GM; no token was created."));
}

export async function mapQuick(hit:QuickHit,active:Board,point:Point,preferred?:Actor|null) {
  if (hit.stock) return purchaseDraft(hit,preferred);
  const {row,item,actor,token}=await live(hit);
  allow(row);
  if (token) {
    if (!visibleToken(token.parent,token) || !await panToToken(token)) throw stale();
    return;
  }
  if (item) {
    const spec=item.type==="spell" && family(item.system.contentId??"");
    if (spec && (spec.mode==="monster" || spec.mode==="ally")) return openSummons(hit,preferred);
    throw deny();
  }
  const scene=active.scene,level=active.level?.id;
  if (!scene || scene!==game.scenes.active || board()?.scene!==scene || !scene.dimensions.sceneRect.contains(point.x,point.y)) throw stale();
  if (!actor) throw deny();
  if (!creaturePreview(actor) && actor.type!=="character") {
    const tokens=[...scene.tokens].filter(t=>t.actorId===actor.id && visibleToken(scene,t));
    if (row.source==="world" && tokens.length===1 && await panToToken(tokens[0])) return;
    throw deny();
  }
  if (actor.getFlag(scope,"formTemplate")) {
    if (!designated()) return openSummons(hit,preferred);
    const choice=await input(quickSay("地图部署草稿","Map deployment draft"),
      `<p>${esc(rowName(row))}</p><select name="placement">
        <option value="summon">${quickSay("召唤或变形申请","Summon or form request")}</option>
        <option value="encounter">${quickSay("普通遭遇布置（仅指定 GM）","Ordinary encounter (designated GM only)")}</option>
      </select>`);
    if (!choice) return;
    if (choice.placement==="summon") return openSummons(hit,preferred);
    if (choice.placement!=="encounter" || game.scenes.active!==scene || board()?.scene!==scene) throw stale();
    allow((await live(hit)).row);
  }
  if (!game.user.isGM) return deploymentReview(hit,scene,point);
  checkGM();
  if (row.source==="pack") {
    const [{menuData,tools},{encounterPanel}]=await Promise.all([import("../prep/encounter"),import("../prep/encounter-panel")]);
    const menu=await menuData();
    allow((await live(hit)).row);
    if (!menu.npcs.some(c=>c.uuid===row.uuid)) throw deny();
    menu.npcs=menu.npcs.filter(c=>c.uuid===row.uuid);
    return encounterPanel(menu,tools(menu));
  }
  const title=quickSay("放置链接棋子","Place linked token");
  if (!await confirm(title,`${rowName(row)} · ${publicName(scene.name)}`)) return;
  await turnWrite(async()=>{
    const verify=()=>{
      checkGM();
      if (board()?.scene!==scene || scene!==game.scenes.active || board()?.level?.id!==level ||
          game.actors.get(actor.id)!==actor || !searchable(actor) || actor.system.secret || actor.prototypeToken?.hidden ||
          actor.system.bond || actor.system.masterLink || actor.system.venue && actor.system.venue!=="none" ||
          actor.getFlag(scope,"prepBatch") || actor.getFlag(scope,"summonBatchId") ||
          !scene.dimensions.sceneRect.contains(point.x,point.y)) throw stale();
    };
    const fresh=await live(hit);
    allow(fresh.row);
    verify();
    const doc=await actor.getTokenDocument({x:point.x,y:point.y,actorLink:true,
      ...(level && {level})},{parent:scene});
    verify();
    if (decision()(actor.system.creature??{}).reason) throw deny();
    const [placed]=await scene.createEmbeddedDocuments("Token",[doc.toObject()]);
    if (!placed || scene.tokens.get(placed.id)!==placed || placed.actorId!==actor.id || !placed.actorLink)
      throw new LabError("Uncertain");
  });
}

// Keep the actor local to this gesture. A null selection must never become an implicit buyer or caster.
const dragRows=new Map<string,{row:QuickHit;actor:QuickContext["actor"]}>();
export function beginQuickDrag(event:DragEvent,row:QuickHit,actor?:Actor|null) {
  const data=event.dataTransfer;
  if (!data || row.unidentified || quickBlocked(row)) {event.preventDefault();return;}
  const key=foundry.utils.randomID();
  if (dragRows.size>=50) dragRows.delete(dragRows.keys().next().value!);
  dragRows.set(key,{row,actor});
  const native=itemSet.has(row.type) && !row.stock &&
    (!row.parentId || owned(game.actors.get(row.parentId)));
  data.effectAllowed="copy";
  data.setData("application/x-pf1-reborn-quick",key);
  data.setData("text/plain",JSON.stringify({type:native?"Item":"PF1RebornQuickResult",...(native && {uuid:row.uuid}),pf1Quick:key}));
  (event.currentTarget as HTMLElement|null)?.addEventListener("dragend",()=>dragRows.delete(key),{once:true});
}

let installed=false;
export function initQuickDrops() {
  if (installed) return;
  installed=true;
  const hooks=Hooks as unknown as {
    on(name:string,run:(canvas:Board,data:{pf1Quick?:unknown;x?:number;y?:number})=>boolean|void):void
  };
  hooks.on("dropCanvasData",(canvas,data)=>{
    const key=data?.pf1Quick;
    if (typeof key!=="string") return;
    const drag=dragRows.get(key);
    dragRows.delete(key);
    if (drag && Number.isFinite(data.x) && Number.isFinite(data.y))
      void mapQuick(drag.row,canvas,{x:Math.round(data.x!),y:Math.round(data.y!)},drag.actor).catch(report);
    return false;
  });
  document.addEventListener("dragover",event=>{
    if ((event.target as Element|null)?.closest?.("#board") &&
        event.dataTransfer?.types.includes("application/x-pf1-reborn-quick")) event.preventDefault();
  },true);
  document.addEventListener("drop",event=>{
    const element=event.target as Element|null;
    const card=element?.closest?.<HTMLElement>(".reborn-card")??element?.closest?.<HTMLElement>("[data-sheet-root]");
    const target=card && quickCardTarget(card);
    const canvas=element?.closest?.("#board")?board():undefined;
    if (!target && !canvas?.canvasCoordinatesFromClient) return;
    try {
      const data=JSON.parse(event.dataTransfer?.getData("text/plain")??"");
      if (typeof data?.pf1Quick!=="string" || target && data.type!=="PF1RebornQuickResult") return;
      event.preventDefault();
      event.stopImmediatePropagation();
      const drag=dragRows.get(data.pf1Quick);
      dragRows.delete(data.pf1Quick);
      if (!drag) return;
      const {row,actor}=drag;
      if (canvas?.canvasCoordinatesFromClient) {
        const point=canvas.canvasCoordinatesFromClient({x:event.clientX,y:event.clientY});
        if (Number.isFinite(point.x) && Number.isFinite(point.y))
          void mapQuick(row,canvas,{x:Math.round(point.x),y:Math.round(point.y)},actor).catch(report);
        return;
      }
      if (!target || card?.hasAttribute("data-reborn-restricted") || !dropTarget(target)) return;
      if (row.stock) void purchaseDraft(row,target).catch(report);
      else ui.notifications.warn(quickSay("此条目不是可复制模板。","This result is not a copyable template."));
    } catch { /* Unrelated Foundry drop. */ }
  },true);
}
