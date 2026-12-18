import { checkGM } from "../lab/authority";
import { pending } from "../lab/battle-state";
import { writeHealth } from "../lab/health-write";
import { turnWrite } from "../lab/turn";
import { slot, slotKey, spontaneous } from "./books";
import type { Books, Slot } from "./books";
import { liveSpells, byId } from "./catalog";
import { additions, approval, hint, spellHistory, spellRefs } from "../governance/changes";
import { decision } from "../governance/policy";
import { extensionId } from "../governance/sources";
import { confirm, esc, input, text, tr } from "./display";
import type { Meta, Preparation } from "./meta-contract";
import { metaPlans, sameMeta } from "./metamagic";
import { classes, isBook } from "./schema";
import type { Book } from "./schema";
import { casting, storedSlot, validateList } from "../character/daily";
import { character, cn, label, stamp, write } from "../character/actor";
import { admit, type Approval } from "../prereq/admission";
import { context } from "../prereq/context";
import { naturalName } from "../content/natural";
import { searchNames } from "../content/view";
import { bindPicker } from "../picker";
import { applyAppearance } from "../sdk/skin";
import { schools, spellFacts, spellTerms } from "../sheet/spell-details";
import { say } from "../ux/settings";

type Variant = {name:string; prep:Preparation; count:number; allowed:boolean};
const metaName = (key: Meta) => ({
  extend:cn() ? "法术延时" : "Extend",
  empower:cn() ? "法术强效" : "Empower",
  maximize:cn() ? "法术极效" : "Maximize",
  quicken:cn() ? "法术瞬发" : "Quicken"
})[key];

function variants(actor: foundry.documents.Actor, row: Slot, book: Book, level: number): Variant[] {
  if (!level || spontaneous(book)) return [];
  return [...liveSpells()].sort((a,b)=>naturalName(a.name,b.name)).flatMap(spell => {
    if (spell.rule.kind!=="auto") return [];
    const base = spell.bindings.find(b => b.book === book)?.level;
    if (base === undefined || base >= level) return [];
    const known = actor.system.spellSlots[slotKey(book,base)]?.known;
    const allowed = book !== "wizard" || (known ? known.includes(spell.id) : !actor.system.build);
    return metaPlans(spell,book).filter(p => p.level === level).flatMap(({meta}) => {
      const count = row.metamagic?.filter(p => p.spell === spell.id && sameMeta(p.meta,meta)).length ?? 0;
      return allowed || count ? [{name:`${text(spell).name} (${base} → ${level}) · ${meta.map(metaName).join(" + ")}`,
        prep:{spell:spell.id,meta},count,allowed}] : [];
    });
  });
}

function variantFields(entries: Variant[], capacity: number) {
  if (!entries.length) return "";
  const attrs=fieldAttributes();
  return `<details${entries.some(e => e.count) ? " open" : ""}><summary>${cn() ? "超魔预备" : "Metamagic preparation"}</summary>
    <p>${cn() ? "与普通法术共用本环通用位；不能使用专用位。" : "Shares this level’s ordinary capacity; restricted slots cannot be used."}</p>` +
    entries.map(({name,count,allowed,prep},i) => `<label data-book-id="${esc(prep.spell)}" ${attrs(prep.spell)}>${esc(name)}
      ${allowed ? "" : `<small>${cn() ? "已不在法术书中，请清除此预备。" : "No longer in the spellbook; remove this preparation."}</small>`}
      <input type="number" name="meta${i}" ${attrs(prep.spell,true)} value="${count}" min="0" max="${allowed ? capacity : 0}" required></label>`).join("") +
    "</details>";
}

function dailyForm(title:string,body:string,row:Slot) {
  const content=`<section data-book-setup class="reborn-battle">
    <header><input type="search" data-book-query placeholder="${say("法术、别名、学派、描述符","Spell, alias, school, descriptor")}" maxlength="160">
    <select data-book-school aria-label="${say("学派","School")}"><option value="">${say("全部学派","All schools")}</option>
      ${Object.entries(schools).map(([key,name])=>`<option value="${key}">${say(name,key)}</option>`).join("")}</select>
    <label><input type="checkbox" data-book-known>${say("仅书内","In book")}</label><output></output></header>
    <div data-book-options>${body}</div></section>`;
  return foundry.applications.api.DialogV2.input({window:{title},content,rejectClose:false,
    ok:{label:game.user.isGM?tr("save"):tr("close")},render:(_,dialog)=>{
      const root=dialog.element.querySelector<HTMLElement>("[data-book-setup]")!;
      applyAppearance(dialog.element);
      const query=root.querySelector<HTMLInputElement>("[data-book-query]")!;
      const school=root.querySelector<HTMLSelectElement>("[data-book-school]")!;
      const known=root.querySelector<HTMLInputElement>("[data-book-known]")!;
      const special=root.querySelector<HTMLSelectElement>('[name="special"]');
      if (special) bindPicker(special,undefined,label("restricted"));
      const rows=[...root.querySelectorAll<HTMLElement>("[data-book-id]")].flatMap(node=>{
        const s=byId.get(node.dataset.bookId!);
        return s?[{node,s,terms:spellTerms(s),group:spellFacts(s).school}]:[];
      });
      const present=new Set([...row.known??[],...row.prepared,row.special,...row.metamagic?.map(m=>m.spell)??[]]);
      function update() {
        const match=searchNames(query.value);
        let count=0;
        for (const {node,s,terms,group} of rows) {
          // Keep filtered inputs successful so saving never drops another preparation.
          node.hidden=!!school.value && group!==school.value || known.checked && !present.has(s.id) ||
            !match([...terms,node.textContent??""]);
          if (!node.hidden) count++;
        }
        root.querySelector("output")!.textContent=`${count} / ${rows.length}`;
      }
      query.addEventListener("input",update);known.addEventListener("change",update);school.addEventListener("change",update);
      update();query.focus();
    }});
}

function fieldAttributes() {
  const check=decision();
  return (id:string,control=false)=>{
    const status=check({contentId:id});
    return hint(status)+(control && status.reason && !game.user.isGM?" disabled":"");
  };
}

function preparations(form: Record<string,unknown>, entries: Variant[], capacity: number, row: Slot) {
  if (!entries.length && row.metamagic === undefined) return undefined;
  return entries.flatMap(({prep,allowed},i) => {
    const count = Number(form[`meta${i}`]);
    if (!Number.isInteger(count) || count < 0 || count > (allowed ? capacity : 0)) throw new RangeError("Invalid preparation");
    return Array<Preparation>(count).fill(prep);
  });
}

export async function authorizePreparation(actor:foundry.documents.Actor,key:string,row:Slot,next:Slot,
  save:(options:Approval)=>Promise<void>) {
  const changes=additions(spellRefs({[key]:row}),spellRefs({[key]:next}));
  const options=await approval(changes);
  if (!options) return;
  const ids=changes.flatMap(r=>r.contentId?[r.contentId]:[]);
  return admit(actor,ids,context(actor),permit=>save({...options,...permit}));
}

type SheetSelection={book?:Book;level?:number;verify:()=>void};
// A temporary capacity reduction can truncate the derived list. Editing that
// projection would silently discard the other preparations in the saved book.
export function canReprepare(actor:foundry.documents.Actor,key:string,row:Slot) {
  if (!key.endsWith("-0") && row.spent.length) return false;
  if (!actor.system.build) return true;
  const original=(actor.system._source as {spellSlots?:Books})?.spellSlots?.[key];
  return !original || JSON.stringify(original.prepared??[])===JSON.stringify(row.prepared) &&
    JSON.stringify(original.metamagic??[])===JSON.stringify(row.metamagic??[]) &&
    JSON.stringify(original.spent??[])===JSON.stringify(row.spent) &&
    (!original.special || original.special===row.special);
}

export async function configure(actor: foundry.documents.Actor,sheet?:SheetSelection) {
  if (!actor.isOwner) throw new Error("Permission changed");
  sheet?.verify();
  const offeredBooks=()=>classes.filter(b=>!decision()({contentId:`class-${b}`}).reason);
  const selection = sheet?.book && sheet.level!==undefined ? sheet : await input(`${actor.name} · ${tr("book")}`,
    `<select name="book">${offeredBooks().sort(naturalName).map(b => `<option value="${b}">${tr(b)}</option>`).join("")}</select>
    <label>${tr("level")}<input type="number" min="0" max="9" name="level" value="1" required></label>`);
  if (!selection) return;
  sheet?.verify();
  const selected = selection.book;
  const level = Number(selection.level);
  if (!isBook(selected) || !offeredBooks().includes(selected) || !Number.isInteger(level) || level < 0 || level > 9) throw new Error("Invalid binding");
  const book:Book=selected;
  const choices=()=>{
    const check=decision();
    return liveSpells().filter(s=>s.bindings.some(b=>b.book===book && b.level===level) &&
      !check({contentId:s.id}).reason).sort((a,b)=>naturalName(a.name,b.name));
  };
  const list=choices();
  const key = slotKey(book,level);
  const before = JSON.stringify(actor.system.spellSlots[key]);
  const row = actor.system.spellSlots[key] ?? slot(0,[],book,level);
  if (sheet && !canReprepare(actor,key,row)) return ui.notifications.warn(label("restFirst"));
  if (spellHistory({[key]:row}).some(r=>r.contentId && extensionId(r.contentId) && !byId.has(r.contentId)))
    return ui.notifications.warn(cn()?"来源模块未安装，本环仅保留原记录。":"Source module not installed; this level is read-only.");
  const offered=new Set(list.map(s=>s.id));
  const priorKnown=row.known?.filter(id=>!offered.has(id))??[];
  const priorPrepared=row.prepared.filter(id=>!offered.has(id));
  const priorSpecial=row.special && !offered.has(row.special)?row.special:"";
  const retained=priorKnown.length || priorPrepared.length || priorSpecial?
    `<p>${cn()?"已让位的旧法术保留在原槽位，不在此处新增。":"Superseded spells remain in their original slots and cannot be added here."}</p>`:"";
  const attrs=fieldAttributes();
  async function authorize(next:Slot,save:(options:Approval)=>Promise<void>) {
    const current=choices();
    if (!offeredBooks().includes(book) || current.length!==list.length || current.some((s,i)=>s!==list[i]) ||
        next.metamagic?.some(p=>decision()({contentId:p.spell}).reason || !liveSpells().includes(byId.get(p.spell)!)))
      throw new Error("Conflict");
    sheet?.verify();
    return authorizePreparation(actor,key,row,next,save);
  }
  const free = spontaneous(book);
  const permitted=decision();
  const entries = variants(actor,row,book,level).filter(e=>!permitted({contentId:e.prep.spell}).reason);
  if (row.metamagic?.some(p=>!entries.some(e=>e.prep.spell===p.spell && sameMeta(e.prep.meta,p.meta))))
    return ui.notifications.warn(label("spellList"));
  if (actor.system.build) {
    const expected = stamp(actor);
    const rule = casting(character(actor),book,level);
    if (!rule.unlocked) return ui.notifications.warn(label("locked"));
    const learns = free || book==="wizard";
    const known = row.known ?? [];
    const form = await dailyForm(`${tr(book)} · ${level}`,
      `${retained}<strong>CL ${rule.cl} · DC ${rule.dc} · ${label(rule.ability)} · ${tr("capacity")} ${rule.capacity}
       · ${tr("spent")} ${level ? row.spent.length : 0}</strong>
       <p>${free ? `${label("known")} ≤ ${rule.limit}` : label("prepare")}</p>`+
      (rule.restricted && !priorSpecial ? `<label>${label("restricted")}<select name="special"><option value="">—</option>`+
        list.map(s=>`<option value="${s.id}" ${attrs(s.id,true)} ${s.id===row.special?"selected":""}>${esc(text(s).name)}</option>`).join("")+
        `</select></label>` : "")+
      list.map(s=>`<label data-book-id="${esc(s.id)}" ${attrs(s.id)}>${esc(text(s).name)}
        ${learns ? `<input ${attrs(s.id,true)} type="checkbox" name="learn${s.docId}" ${known.includes(s.id)?"checked":""}>${label("known")}` : ""}
        ${free ? "" : `<input ${attrs(s.id,true)} type="number" name="n${s.docId}" value="${row.prepared.filter(id=>id===s.id).length}" min="0" max="${rule.capacity}" required>`}
        </label>`).join("")+variantFields(entries,rule.capacity),row);
    if (!form || !game.user.isGM) return;
    if (level && row.spent.length) return ui.notifications.warn(label("restFirst"));
    const learned = priorKnown.concat(list.filter(s=>learns && form[`learn${s.docId}`]===true).map(s=>s.id));
    const prepared = free ? [] : priorPrepared.concat(list.flatMap(s=>{
      const count = Number(form[`n${s.docId}`]);
      if (!Number.isInteger(count) || count<0 || count>rule.capacity) throw new Error("Invalid preparation");
      return Array<string>(count).fill(s.id);
    }));
    const special = priorSpecial || (rule.restricted && form.special ? String(form.special) : "");
    if (special && !priorSpecial && !offered.has(special)) throw new Error("Invalid preparation");
    let metamagic: Preparation[] | undefined;
    try {
      validateList(book,level,rule.capacity,rule.limit,learned,prepared,"review");
      if (special) validateList(book,level,1,rule.limit,learned,[special],"review");
      ({metamagic} = slot(rule.capacity,prepared,book,level,preparations(form,entries,rule.capacity,row)));
    }
    catch (error) {
      if (!(error instanceof RangeError)) throw error;
      return ui.notifications.warn(label("spellList"));
    }
    const next = storedSlot({...row,known:learned,prepared,metamagic,preparedAt:rule.capacity,...(rule.restricted && {special})});
    await authorize({...row,...next},async options=>{
      await write(actor,expected,()=>{
        sheet?.verify();
        return {[`system.spellSlots.${key}`]:next};
      },()=>
        JSON.stringify(storedSlot(actor.system.spellSlots[key]))===JSON.stringify(next),options);
      ui.notifications.info(`${tr(book)} ${level} · ${rule.capacity}`);
    });
    return;
  }
  const data = await dailyForm(`${tr(book)} · ${level}`,
    `${retained}<p>${tr(free ? "spontaneous" : "prepare")} · ${tr("spent")} ${level ? row.spent.length : 0}</p>
    <label>${tr("capacity")}<input name="capacity" type="number" min="0" max="99" required value="${row.capacity}"></label>` +
    (free && list.length ? `<p>${cn() ? "勾选已知法术以明确书目；未设置书目时，普通施法不受书目限制，但不能超魔。" :
      "Check known spells to set an explicit list. Without a list, ordinary casting remains unrestricted but metamagic is unavailable."}</p>` : "") +
    list.map(s => {
      const n = row.prepared.filter(id => id === s.id).length;
      const used = row.spent.filter(x => x.spell === s.id && x.meta === undefined).length;
      return `<label data-book-id="${esc(s.id)}" ${attrs(s.id)}>${esc(text(s).name)} · ${tr("spent")} ${level ? used : 0}
        ${free ? `<input ${attrs(s.id,true)} type="checkbox" name="learn${s.docId}" ${row.known?.includes(s.id) ? "checked" : ""}>${label("known")}` :
          `<input ${attrs(s.id,true)} type="number" name="${s.id}" value="${n}" min="0" max="99" required>`}</label>`;
    }).join("") + variantFields(entries,99) +
    (level && row.spent.length ? `<label><input type="checkbox" name="reset">${tr("reset")}</label>` : ""),
    row);
  if (!data || !game.user.isGM) return;
  checkGM();
  if (level && row.spent.length && (!data.reset || !await confirm(tr("reset"),tr("resetHint")))) return;
  const prepared = free ? [] : priorPrepared.concat(list.flatMap(s => {
    const count = Number(data[s.id]);
    if (!Number.isInteger(count) || count < 0 || count > 99) throw new Error("Invalid preparation");
    return Array<string>(count).fill(s.id);
  }));
  const capacity = Number(data.capacity);
  const learned = free ? priorKnown.concat(list.filter(s => data[`learn${s.docId}`] === true).map(s => s.id)) : [];
  let next: Slot;
  try {
    next = {...row,...slot(capacity,prepared,book,level,preparations(data,entries,capacity,row)),
      ...(free && (row.known !== undefined || learned.length > 0) && {known:learned})};
  } catch (error) {
    if (!(error instanceof RangeError)) throw error;
    return ui.notifications.warn(label("spellList"));
  }
  // Cantrip receipts protect retries and undo, but never lock preparation.
  if (!level) next.spent = row.spent;
  await authorize(next,options=>turnWrite(async () => {
    checkGM();
    sheet?.verify();
    if ([...game.combats].some(c => pending(c) && c.turns.some(p => p.actor?.uuid === actor.uuid)) ||
        before !== JSON.stringify(actor.system.spellSlots[key])) throw new Error("Conflict");
    const patch = { [`system.spellSlots.${key}`]: next };
    const saved = actor.token ? await writeHealth(actor.token,actor,patch,options) : await actor.update(patch,options);
    const live = actor.token?.actor ?? game.actors.get(actor.id);
    if (!saved || JSON.stringify(live?.system.spellSlots[key]) !== JSON.stringify(next)) throw new Error("Slot write mismatch");
    ui.notifications.info(`${tr(book)} ${level} · ${next.capacity}`);
  }));
}
