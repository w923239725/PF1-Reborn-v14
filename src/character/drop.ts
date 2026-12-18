import { ensureSettled } from "../economy/ledger";
import { scope, writer } from "../lab/authority";
import { LabError } from "../lab/settlement";
import { turnWrite } from "../lab/turn";
import { sizeChange } from "../rules/size";
import { validateDetails } from "../item/details";
import { itemType, technique } from "../rules/technique";
import { slotKey, spontaneous } from "../spells/books";
import { liveSpells, byId } from "../spells/catalog";
import { esc, tr } from "../spells/display";
import { classes, isBook, type Book, type SpellDefinition } from "../spells/schema";
import { character, cn, designated, guard, label, stamp, type Actor } from "./actor";
import { admit, notice, objective, strict } from "../prereq/admission";
import { context } from "../prereq/context";
import { casting } from "./daily";
import { validRule } from "./house";
import { feats, type Derived } from "./rules";
import { catalog as entries, catalogById, catalogByDoc, packItem, safeContentText } from "../content/catalog";
import { branchId, specialties } from "../content/character";
import { features } from "../content/ordering";
import { currentEntry, extension, listed, sourceOf } from "../governance/registry";
import { decision } from "../governance/policy";
import { extensionId } from "../governance/sources";
import { approval, itemRefs, restricted } from "../governance/changes";
import { sealedLocaleItem } from "../content/actor-locale";
import { publicLocaleText } from "../content/locale";
import { builtinIcon } from "../content/art";

type Item = foundry.documents.Item & {documentName:string; uuid:string};
type Data = Record<string, unknown>;
type Type = "gear"|"spell"|"feat"|"buff"|"race"|"class"|"trait"|"skill";
type Source = {uuid:string; id:string; pack?:string};
type Template = {name:string; type:Type; system:Data; spell?:SpellDefinition; feat?:string};
type BookPlan = {key:string; known:string[]; notice:string} | {key?:never; notice:string};
type Drag = {type:"Item"; uuid?:unknown;pf1Quick?:unknown};
export type DropIntent = {mode:"auto"|"card"}|{mode:"book";book?:Book;level?:number};

const sourceFlag = "dropSource";
const worldPath = /^Item\.([A-Za-z0-9]{16})$/;
const packPath = /^Compendium\.([a-z0-9_-]+\.[a-z0-9_-]+)\.Item\.([A-Za-z0-9]{16})$/i;
const types = ["gear","spell","feat","buff","race","class","trait","skill"] as const;
const installed = new WeakSet<HTMLElement>();
const sheets = new WeakMap<HTMLElement,Actor>();
const busy = new Set<string>();
let initialized = false;

const say = (zh:string,en:string) => cn()?zh:en;
const blocked = () => new LabError("Blocked");
const invalid = () => new LabError("Invalid");
const record = (v:unknown):Data|undefined => v && typeof v==="object" && !Array.isArray(v) ? v as Data : undefined;
const norm = (v:string) => v.normalize("NFKC").trim().toLowerCase().replace(/[\s_-]+/g,"");
const path = (uuid:unknown):Source|undefined => {
  if (typeof uuid!=="string" || uuid.length>220) return;
  const world = worldPath.exec(uuid);
  if (world?.[0]===uuid) return {uuid,id:world[1]};
  const pack = packPath.exec(uuid);
  if (pack?.[0]===uuid) return {uuid,pack:pack[1],id:pack[2]};
};

export const dropTarget=(a:Actor)=>a.type==="character" && !a.isToken && !a.system.secret && !a.system.bond &&
  !a.system.masterLink && (!a.system.venue || a.system.venue==="none") && game.actors.get(a.id)===a &&
  a.isOwner && a.testUserPermission(game.user,"OWNER");
function target(a:Actor) {
  if (!dropTarget(a)) throw blocked();
}

function worldItem(id:string) {
  const items = game.items as typeof game.items & {get(id:string):Item|undefined};
  return items.get(id);
}

function readers(a:Actor) {
  return [game.user,...[...game.users.values()].filter(u=>u!==game.user && a.testUserPermission(u,"OBSERVER"))];
}

function canRead(doc: {visible:boolean;testUserPermission(user:LabUser, permission:"OBSERVER"):boolean}, users:LabUser[]) {
  return doc.visible && users.every(u=>doc.testUserPermission(u,"OBSERVER"));
}

function verifySource(a:Actor,p:Source,item?:Item) {
  const users = readers(a);
  const world = p.pack ? undefined : worldItem(p.id);
  const pack = p.pack ? game.packs.get(p.pack) : undefined;
  if (p.pack ? !pack || pack.documentName!=="Item" || pack.index?.has(p.id)===false || !canRead(pack,users)
      : !world || world.documentName!=="Item" || world.uuid!==p.uuid || world.parent || !canRead(world,users)) throw blocked();
  if (item && (item.documentName!=="Item" || item.parent || item.uuid!==p.uuid || item.id!==p.id ||
      (!p.pack && item!==world) || !canRead(item,users))) throw blocked();
}

async function resolve(a:Actor,p:Source) {
  target(a);
  verifySource(a,p);
  const user=game.user,pack=p.pack?game.packs.get(p.pack):undefined;
  const utils = foundry.utils as typeof foundry.utils & {fromUuid(uuid:string):Promise<Item|null>};
  const item = await utils.fromUuid(p.uuid);
  target(a);
  if (!item || game.user!==user || p.pack && game.packs.get(p.pack)!==pack) throw blocked();
  verifySource(a,p,item);
  return item;
}

function plain(v:unknown,max:number) {
  if (typeof v!=="string" || v.length>max || !safeContentText(v)) throw invalid();
  return v.trim();
}

function number(v:unknown,initial:number,min:number,max:number,integer=true) {
  const n = v === undefined ? initial : v;
  if (typeof n!=="number" || !Number.isFinite(n) || n<min || n>max || (integer && !Number.isSafeInteger(n))) throw invalid();
  return n;
}

function boolean(v:unknown,initial:boolean) {
  if (v===undefined) return initial;
  if (typeof v!=="boolean") throw invalid();
  return v;
}

function catalog(item:Item,p:Source,ref:string) {
  if (p.pack===`${scope}.spells` || p.pack===`${scope}.sizes`) {
    const pinned = liveSpells().find(s=>s.docId===p.id);
    if (pinned) return pinned;
  }
  if (ref) return byId.get(ref);
  const matches = liveSpells().filter(s=>[s.id,s.name,s.cn,s.legacyName].some(n=>norm(n)===norm(item.name)));
  return matches.length===1 ? matches[0] : undefined;
}

function featKey(name:string,id?:string) {
  if (id) return catalogById.get(id)?.type==="feat"?id:undefined;
  const matches=entries.filter(e=>e.type==="feat" && [e.contentId,e.cn.name,e.en.name].some(n=>norm(n)===norm(name)));
  if (matches.length===1) return matches[0].contentId;
  const craft = {craftArms:"Craft Magic Arms and Armor",craftWondrous:"Craft Wondrous Item"} as Record<string,string>;
  return feats.find(key=>{
    const entry=catalogById.get(key);
    return key===id || [key,entry?.cn.name,entry?.en.name,label(key),label(`alias.${key}`),label(`craftAlias.${key}`),
      game.i18n.localize(`Reborn.Economy.${key}`),craft[key]].some(n=>n && norm(n)===norm(name));
  });
}

function verifySpell(id:string,users:LabUser[]) {
  const row=extension(id);
  const spell=byId.get(id),check=decision();
  if (!row || row.type!=="spell" || !users.every(u=>currentEntry(row,check,u)) || !spell) throw blocked();
  return spell;
}

export function dropTemplate(item:foundry.documents.Item) {
  const s=record(item.system);
  return !!path(item.uuid) && !item.parent && !!s && types.some(t=>t===item.type) &&
    !sealedLocaleItem(item) && !s.secret && !s.private && !s.locked && !s.reserved && !s.product &&
    !s.stock && !s.container && !s.summon &&
    !["financeStep","itemUse","tradeGood","techniqueUses","packing","packDrops","prepBatch","summonBatchId","summon","summonProfile"]
      .some(key=>item.getFlag(scope,key));
}

function template(item:Item,p:Source,users:LabUser[]):Template {
  const type = types.find(t=>t===item.type);
  const s = record(item.system);
  if (!type || !s) throw invalid();
  if (!dropTemplate(item)) throw blocked();
  const name = plain(item.name,256);
  if (!name || /[\r\n\t]/.test(name)) throw invalid();
  const system:Data = {};
  if (s.details!=null && !p.pack) {
    try {system.details=validateDetails(s.details);}
    catch {throw invalid();}
  }
  const out:Template = {name,type,system};
  const official=p.pack===`${scope}.content`;
  const ext=extension(item.system.contentId??"");
  if (p.pack && !listed(p.pack,p.id,item.system) || !ext && extensionId(item.system.contentId??"")) throw blocked();
  if (ext) {
    const {sourcePack}=item.system;
    if (typeof sourcePack==="string" && sourcePack && sourcePack!==ext.sourcePack) throw blocked();
    const check=decision();
    if (!users.every(u=>currentEntry(ext,check,u))) throw blocked();
    if (ext.type!==type) throw invalid();
    Object.assign(system,sourceOf(ext),{summary:ext.en.description});
    if (type==="spell") {
      out.spell=byId.get(ext.contentId);
      if (!out.spell) throw blocked();
    }
    if (type!=="gear") return out;
  }
  const entry=official?catalogByDoc.get(p.id):typeof s.contentId==="string"?catalogById.get(s.contentId):undefined;
  if (official && (!entry || entry.type!==type || entry.contentId!==s.contentId)) throw invalid();
  if (entry?.type===type && official) out.name=entry.en.name;
  if (official && entry?.type==="gear") {
    Object.assign(system,packItem(entry).system);
    return out;
  }
  if (type==="race" || type==="class" || type==="trait" || type==="skill") {
    if (!entry || entry.type!==type) throw invalid();
    Object.assign(system,packItem(entry).system,{enabled:true});
    return out;
  }
  if (type==="gear") {
    const kind = s.kind ?? "gear";
    if (!["gear","armor","shield"].some(k=>k===kind)) throw invalid();
    number(s.quantity,1,1,1000000);
    Object.assign(system,{kind,quantity:1,carried:true,equipped:false,
      price:number(s.price,0,0,100000000000),weight:number(s.weight,0,0,1000000,false),
      defense:number(s.defense,0,0,99),dexCap:number(s.dexCap,-1,-1,99),penalty:number(s.penalty,0,0,99),
      restrictive:boolean(s.restrictive,false),heavy:boolean(s.heavy,false)});
    if (entry?.type==="gear") Object.assign(system,{contentId:entry.contentId,summary:entry.en.description});
  } else {
    const ref = plain(s.contentId ?? "",160);
    system.summary = plain(s.summary ?? "",8000);
    if (type==="spell") {
      out.spell = catalog(item,p,ref);
      system.contentId = out.spell?.id ?? "";
    } else if (type==="feat") {
      out.feat = entry?.type==="feat"?entry.key:featKey(name,ref);
      system.contentId = entry?.type==="feat"?entry.contentId:out.feat??"";
      if (!system.contentId && s.featureKind) {
        if (!features.some(k=>k===s.featureKind)) throw invalid();
        system.featureKind=s.featureKind;
      }
    } else {
      system.enabled = boolean(s.enabled,true);
      if (s.sizeChange!=null) {
        const change = sizeChange.safeParse(s.sizeChange);
        if (!change.success) throw invalid();
        system.sizeChange = change.data;
      }
    }
  }
  if (type!=="spell" && s.house!=null) {
    const entries = record(s.house)?.entries;
    if (!Array.isArray(entries) || entries.length>64 || !entries.every(validRule)) throw invalid();
    for (const rule of entries) plain(rule.reason,120);
    system.house = {entries:entries.map(r=>({...r}))};
  }
  if (s.technique!=null) {
    const parsed = technique.safeParse(s.technique);
    if (!parsed.success || itemType(parsed.data.template)!==type ||
        (type==="gear" && (parsed.data.template==="armor")!==(system.kind!=="gear")) ||
        (parsed.data.spell && !byId.has(parsed.data.spell))) throw invalid();
    if (parsed.data.manual) plain(parsed.data.manual,500);
    for (const branch of [parsed.data.fail,parsed.data.success]) {
      for (const rule of branch?.rules ?? []) plain(rule.reason,120);
    }
    system.technique = parsed.data;
  }
  return out;
}

function protectsUndo(a:Actor, raw:Data) {
  const steps = a.system.build?.steps ?? [];
  const undo = steps.at(-1)?.undo;
  // The wizard compares this exact daily snapshot. Leave a still-undoable level intact.
  return steps.length>1 && undo && a.system.hp.value===undo.after &&
    undo.daily===JSON.stringify([raw.spellSlots,raw.lastRest,raw.extensions,raw.rulings]);
}

export const writesKnown=(book:Book)=>book==="wizard" || spontaneous(book);
export const dailyPreparationNotice=()=>say("该职业在日常法术配置中预备，无需加入已知法术。",
  "This class prepares spells in daily spell setup; no known spells need to be added.");
export const noBookNotice=(explicit:boolean)=>explicit?
  say("指定的职业或环级没有可用法术书。","No eligible class spellbook matches the selected class or circle."):
  say("没有可用的职业法术书。","No eligible class spellbook.");

function bookPlan(a:Actor,s:SpellDefinition|undefined,hero?:Derived,pick?:{book?:Book;level?:number}):BookPlan {
  if (s && extensionId(s.id) && verifySpell(s.id,readers(a))!==s) throw blocked();
  const reference = pick?say("未修改法术书","Spellbook unchanged"):say("仅保留法术参考","Kept as a spell reference");
  const usable = s && hero ? s.bindings.filter(b=>
    (pick?.book===undefined || b.book===pick.book) && (pick?.level===undefined || b.level===pick.level) &&
    casting(hero,b.book,b.level).unlocked) : [];
  const bindings = usable.filter(b=>writesKnown(b.book));
  if (!s || !hero || bindings.length!==1) return {notice:`${reference} · ${bindings.length>1
    ? say("多个职业可用，请手动选择法术书","Multiple eligible classes; choose the book manually")
    : usable.length ? dailyPreparationNotice() : noBookNotice(pick?.book!==undefined || pick?.level!==undefined)}`};
  const {book,level} = bindings[0];
  const key = slotKey(book,level);
  const row = a.system.spellSlots[key];
  const known = row?.known ?? [];
  if (known.includes(s.id)) return {notice:say("法术已在书中；未更改准备或消耗。","Already in the book; preparation and spent uses are unchanged.")};
  if (spontaneous(book) && known.length>=casting(hero,book,level).limit) return {
    notice:`${reference} · ${say("自发施法的已知法术表已满","Spontaneous known list is full")}`};
  if (protectsUndo(a,a.toObject().system)) return {
    notice:`${reference} · ${say("保留升级撤销；之后可重拖或手动加入法术书","Level-up undo preserved; re-drop later or add it manually")}`};
  return {key,known:[...known,s.id],notice:`${tr(book)} ${level} · ${say("已加入已知法术；未更改准备或消耗","Added to known spells; preparation and spent uses are unchanged")}`};
}

function existing(a:Actor,t:Template,p:Source) {
  if (t.type==="gear" && t.system.contentId) return false;
  if (t.type==="skill") {
    const e=catalogById.get(String(t.system.contentId));
    return e?.type==="skill" && specialties(a).some(v=>v.id===branchId(e.key,e.branch??""));
  }
  return [...a.items].some(i=>i.type===t.type && (i.getFlag(scope,sourceFlag)===p.uuid ||
    (t.system.contentId && i.system.contentId===t.system.contentId) ||
    (t.spell && i.system.contentId===t.spell.id) ||
    (t.feat && featKey(i.name,i.system.contentId)===t.feat)));
}

async function apply(a:Actor,p:Source,item:Item,initial:Template,intent:DropIntent) {
  if (initial.type!=="spell" && existing(a,initial,p))
    return ui.notifications.info(initial.type==="feat"?
      say("卡上已有此专长。若规则允许重复取得，请另建手动专长记录并注明选择。",
        "Feat already present. If repeatable, create a separate manual feat record and note the choice."):
      say("卡上已有此模板。","This template is already on the card."));
  const expected = stamp(a);
  const policy=await approval(itemRefs(initial.system));
  if (!policy) return;
  const ids=itemRefs(initial.system).flatMap(r=>r.contentId?[r.contentId]:[]);
  await admit(a,ids,context(a),permit=>turnWrite(async()=>{
    const options={...policy,...permit};
    guard(a,expected);
    if (item.type==="gear") await ensureSettled();
    const fresh=await resolve(a,p);
    if (fresh.type!==item.type) throw new LabError("Conflict");
    item=fresh;
    target(a);
    guard(a,expected);
    verifySource(a,p,item);
    const t = template(item,p,readers(a));
    Object.assign(t.system,sourceOf({...item.system,...t.system}));
    if (JSON.stringify(initial)!==JSON.stringify(t)) throw new LabError("Conflict");
    const hero = a.system.build && t.type==="spell" ? character(a) : undefined;
    const plan = t.type==="spell" && intent.mode!=="card"
      ? bookPlan(a,t.spell,hero,intent.mode==="book"?intent:undefined) : undefined;
    const found = existing(a,t,p);
    let added:string|undefined;
    if (!found && intent.mode!=="book") {
      const sort=t.type==="trait"?Math.max(0,...[...a.items].filter(i=>i.type==="trait").map(i=>i.sort??0))+1:undefined;
      const img=builtinIcon(item.img);
      const [saved] = await a.createEmbeddedDocuments("Item",[{name:t.name,type:t.type,system:t.system,...(img && {img}),...(sort && {sort}),
        flags:{[scope]:{[sourceFlag]:p.uuid}}}],options);
      if (!saved || a.items.get(saved.id)!==saved || saved.getFlag(scope,sourceFlag)!==p.uuid) throw new LabError("Uncertain");
      added=saved.id;
    }
    if (plan?.key) {
      target(a);
      guard(a,expected,added);
      verifySource(a,p,item);
      const live = bookPlan(a,t.spell,character(a),intent.mode==="book"?intent:undefined);
      if (live.key) {
        if (live.key!==plan.key || JSON.stringify(live.known)!==JSON.stringify(plan.known)) throw new LabError("Conflict");
        const patch={[`system.spellSlots.${live.key}.known`]:live.known};
        const saved = options.rebornReason || options.rebornPrereq?await a.update(patch,options):await a.update(patch);
        if (!saved || JSON.stringify(a.system.spellSlots[live.key]?.known)!==JSON.stringify(live.known)) throw new LabError("Uncertain");
      }
      ui.notifications.info(live.notice);
    } else if (plan) ui.notifications.info(plan.notice);
    else if (found) ui.notifications.info(say("卡上已有此模板。","This template is already on the card."));
    else {
      if (t.type==="feat" && !t.system.contentId) ui.notifications.warn(say("自定义专长需核对前置。","Review custom feat prerequisites."));
      else ui.notifications.info(t.type==="feat"
        ? say("专长已加入角色卡；未更改升级记录。","Feat added to the card; level-up history is unchanged.")
        : say("已加入角色卡。","Added to the character card."));
    }
  }));
}

async function drop(a:Actor,p:Source,intent:DropIntent) {
  const item = await resolve(a,p);
  const t = template(item,p,readers(a));
  Object.assign(t.system,sourceOf({...item.system,...t.system}));
  if (intent.mode==="book") {
    if (!t.spell) throw blocked();
    const plan=bookPlan(a,t.spell,a.system.build?character(a):undefined,intent);
    if (!plan.key) return ui.notifications.info(plan.notice);
  }
  if (designated()) return apply(a,p,item,t,intent);
  const denied=restricted(itemRefs(t.system));
  if (denied.length) return ui.notifications.warn(denied[0].reason);
  const ids=itemRefs(t.system).flatMap(r=>r.contentId?[r.contentId]:[]);
  const f=context(a),notes=notice(ids,f);
  if (notes.length) ui.notifications.warn(esc(notes.join("\n")));
  if (strict() && objective(ids,f).length) return;
  const action=intent.mode==="book"?`${say("加书","Add to spellbook")} ${intent.book?tr(intent.book):""} ${intent.level??""}`.trim():
    say("加角色卡","Add to character card");
  const handoff = intent.mode==="auto"
    ? say("请指定 GM 核对来源并拖入角色卡。","Ask the designated GM to verify the source and drop it onto the card.")
    : say("请指定 GM 核对角色、来源和权限后，在法术库执行指定操作。",
      "Ask the designated GM to verify the character, source and permissions, then perform the selected library action.");
  if (game.user.isGM) return ui.notifications.warn(handoff);
  let gm:LabUser;
  try { gm = writer(); }
  catch { return ui.notifications.warn(handoff); }
  // A whisper is a handoff, not an executable approval. The GM repeats the drop against live permissions.
  const sent = await foundry.documents.ChatMessage.create({whisper:[gm.id,game.user.id],flags:{},
    content:`<p>${esc(say("拖放复核","Drop review"))} · ${esc(publicLocaleText(a.name,"name")??a.id)} · ${esc(t.name)}</p>`+
      `<p>${esc(a.uuid)} · ${esc(p.uuid)}</p><p>${esc(action)} · ${esc(handoff)}</p>`});
  if (!sent) throw new LabError("Uncertain");
  ui.notifications.info(say("已私聊指定 GM，等待复核。","Whisper sent to the designated GM for review."));
}

export async function addDropTemplate(a:Actor,uuid:string,intent:DropIntent={mode:"card"}) {
  const p=path(uuid);
  if (!p) throw blocked();
  if (busy.has(a.uuid)) throw new LabError("Pending");
  busy.add(a.uuid);
  try { await drop(a,p,intent); }
  finally { busy.delete(a.uuid); }
}

function itemDrag(event:DragEvent):Drag|undefined {
  try {
    const data = record(JSON.parse(event.dataTransfer?.getData("text/plain") ?? ""));
    if (data?.type==="Item") return data as Drag;
  } catch { /* Not a Foundry document drag. */ }
}

function onCard(html:HTMLElement,event:DragEvent) {
  const target=event.target as Element|null;
  const card=target?.closest?.(".reborn-card")??target?.closest?.("[data-sheet-root]");
  return !!card && !card.hasAttribute("data-reborn-restricted") && html.contains(card);
}

export function initDrops() {
  if (initialized) return;
  initialized = true;
  Hooks.on("renderCreatureSheet",({actor},html)=>{
    sheets.set(html,actor);
    if (installed.has(html)) return;
    installed.add(html);
    html.addEventListener("dragover",event=>{
      if (sheets.get(html)?.type==="character" && onCard(html,event) &&
          event.dataTransfer?.types.includes("text/plain")) event.preventDefault();
    },true);
    html.addEventListener("drop",event=>{
      const a = sheets.get(html);
      if (!a || a.type!=="character") return;
      const data = itemDrag(event);
      if (!data) return;
      if (!onCard(html,event)) {
        event.preventDefault();
        event.stopImmediatePropagation();
        ui.notifications.warn(say("请拖到角色卡内容区。","Drop onto the character sheet contents."));
        return;
      }
      if (typeof data.uuid==="string" && Object.keys(data).length===2 &&
          data.uuid.startsWith(`${a.uuid}.Item.`)) {
        const own = a.items.get(data.uuid.slice(a.uuid.length+6));
        if (own?.parent===a && !own.system.reserved && a.isOwner &&
            !(event.target as Element|null)?.closest?.("[data-dashboard-panel=spell],[data-quick-book]")) return;
      }
      event.preventDefault();
      event.stopImmediatePropagation();
      if (typeof data.uuid!=="string" || !path(data.uuid)) {
        ui.notifications.warn(say("只能拖入可观察的世界或合集物品模板；库存物品请走交易。","Use an observable world or compendium Item template; trade inventory items instead."));
        return;
      }
      if (busy.has(a.uuid)) return;
      const bookZone=(event.target as Element|null)?.closest?.<HTMLElement>("[data-dashboard-panel=spell],[data-quick-book]");
      const circle=bookZone?.dataset?.quickBook || bookZone?.querySelector<HTMLSelectElement>("[data-dashboard-circle]")?.selectedOptions[0]?.value;
      const [book,level]=circle?.split("-")??[];
      if (circle && (!isBook(book) || !/^[0-9]$/.test(level??"") || circle!==slotKey(book,Number(level)) ||
          !Object.hasOwn(a.system.spellSlots,circle))) {
        ui.notifications.info(noBookNotice(true));
        return;
      }
      const intent:DropIntent=bookZone?{mode:"book",...(isBook(book) && {book,level:Number(level)})}:
        {mode:typeof data.pf1Quick==="string"?"card":"auto"};
      void addDropTemplate(a,data.uuid,intent).catch(error=>{
        if (error instanceof LabError && error.code==="Blocked") {
          ui.notifications.warn(say("角色、来源权限或物品账目不允许此次拖放。","Actor, source permissions, or item accounting disallow this drop."));
        } else if (error instanceof LabError && error.code==="Invalid") {
          ui.notifications.warn(say("模板包含无效或不受支持的数据。","The template contains invalid or unsupported data."));
        } else {
          ui.notifications.error(say("拖放失败；重试前请检查角色卡。","Drop failed; check the character card before retrying."));
        }
      });
    },true);
  });
}
