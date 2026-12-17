import { additions, hint, spellHistory, spellRefs } from "../governance/changes";
import { decision } from "../governance/policy";
import { extensionId } from "../governance/sources";
import { LabError } from "../lab/settlement";
import { slotKey, spontaneous, type Books } from "../spells/books";
import { byId, liveSpells } from "../spells/catalog";
import { esc, text, tr } from "../spells/display";
import { classes, type Book, type SpellDefinition } from "../spells/schema";
import { cn, type Actor } from "./actor";
import { casting, deriveBooks, validateList } from "./daily";
import type { Derived } from "./rules";

type Ring = {book:Book; level:number; key:string; limit:number; known:string[]; locked:boolean};
export type Learn = {key:string; spell:SpellDefinition};
export const rawBooks = (actor?:Actor):Books => actor?.toObject().system.spellSlots ?? {};
const say = (zh:string,en:string) => cn()?zh:en;

export function newRings(before:Derived,after:Derived,stored:Books):Ring[] {
  return classes.flatMap(book=>Array.from({length:10},(_,level)=>{
    const rule=casting(after,book,level);
    if (!rule.unlocked || casting(before,book,level).unlocked) return [];
    const key=slotKey(book,level), row=stored[key];
    return [{book,level,key,limit:rule.limit,known:row?.known??[],locked:!!row && (
      level>0 && !!row.spent?.length || spellHistory({[key]:row}).some(r=>
        !!r.contentId && !!extensionId(r.contentId) && !byId.has(r.contentId)))}];
  }).flat());
}

const learns = (book:Book) => book==="wizard" || spontaneous(book);
const binds = (spell:SpellDefinition,row:Ring) => spell.bindings.some(b=>b.book===row.book && b.level===row.level);

export function planBooks(before:Derived,after:Derived,stored:Books,picked:readonly Learn[]) {
  if (!picked.length) return;
  const rows=new Map(newRings(before,after,stored).map(row=>[row.key,row]));
  const available=new Set(liveSpells({includeRestricted:true}));
  const book={...stored};
  const touched=new Set<Ring>();
  for (const {key,spell} of picked) {
    const row=rows.get(key);
    const known=book[key]?.known??[];
    if (!row || row.locked || !learns(row.book) || !available.has(spell) || !binds(spell,row) ||
        known.includes(spell.id)) throw new LabError("Conflict");
    book[key]={...book[key],known:[...known,spell.id]};
    touched.add(row);
  }
  for (const {key,book:classBook,level,limit} of touched) {
    const row=book[key];
    validateList(classBook,level,0,limit,row.known??[],[],"review");
  }
  deriveBooks(after,book);
  return {book,refs:additions(spellRefs(stored),spellRefs(book))};
}

export function spellPicker(root:HTMLElement,stored:Books,changed:()=>void) {
  const query=root.querySelector<HTMLInputElement>("[data-growth-spell-query]")!;
  const output=root.querySelector<HTMLElement>("[data-growth-spell-list]")!;
  const clear=root.querySelector<HTMLButtonElement>("[data-growth-clear-spells]")!;
  const choices=new Map<string,Learn>(), offered=new Map<string,Learn>();
  let rings:Ring[]=[];
  let image="";
  const keyOf=({key,spell}:Learn)=>`${key}:${spell.id}`;
  const valid=()=>[...choices].every(([id,val])=>offered.get(id)?.spell===val.spell);
  const draw=()=>{
    const check=decision();
    const q=query.value.trim().toLowerCase();
    clear.disabled=!choices.size;
    clear.textContent=`${say("清空待加入法术","Clear queued spells")} (${choices.size})`;
    const list=rings.map(row=>{
      const {book,level,key,limit,known,locked}=row;
      const added=[...choices.values()].filter(p=>p.key===key).length;
      const labelText=book==="wizard"?say("抄录","Scribe"):say("习得","Learn");
      const candidates=[...offered].filter(([id,p])=>p.key===key && (choices.has(id) || !q ||
        [p.spell.name,p.spell.cn,p.spell.id,text(p.spell).name].some(s=>s.toLowerCase().includes(q))));
      return `<section class="growth-ring"><h4>${esc(tr(book))} · ${say("环级","Spell level")} ${level}</h4>${
        !learns(book)?`<p>${say("本职业在日常法术配置中预备，无需逐个习得。","This class prepares spells in the daily spell setup; no individual learning is needed.")}</p>`:
        locked?`<p>${say("保留旧书目；请先休息或恢复缺失的来源。","Existing entries are preserved; rest or restore the missing source first.")}</p>`:
        `<p>${say("待加入","Queued")}: ${added}${spontaneous(book)?` · ${say("已知","Known")} ${known.length+added}/${limit}`:""}</p>
        <div class="growth-spells">${candidates.map(([id,p])=>{
          const picked=choices.has(id), status=check({contentId:p.spell.id});
          return `<button type="button" data-growth-learn="${esc(id)}" aria-pressed="${picked}" ${
            !picked && (status.missingSource || spontaneous(book) && known.length+added>=limit)?"disabled":""} ${hint(status)}>
            ${picked?"✓":labelText} · ${esc(text(p.spell).name)}${status.reason?" ⚠":""}</button>`;
        }).join("") || `<small>${say("没有匹配的法术。","No matching spells.")}</small>`}</div>`}</section>`;
    }).join("") || `<p>${say("本级没有新解锁的法术环级。可直接保存。","No new spell levels unlock here. You can save without adding spells.")}</p>`;
    output.innerHTML=(!valid()?`<p>${say("有法术不再可选；清空待加入法术后重新选择。","Some queued spells are no longer available. Clear the queue and choose again.")}</p>`:"")+list;
  };
  query.addEventListener("input",draw);
  output.addEventListener("click",event=>{
    const button=(event.target as Element).closest<HTMLButtonElement>("[data-growth-learn]");
    if (!button || button.disabled) return;
    const key=button.dataset.growthLearn!, offer=offered.get(key);
    if (!offer) return;
    if (choices.has(key)) choices.delete(key);else choices.set(key,offer);
    changed();
    draw();
    [...output.querySelectorAll<HTMLButtonElement>("[data-growth-learn]")]
      .find(node=>node.dataset.growthLearn===key)?.focus({preventScroll:true});
  });
  return {
    refresh(before:Derived,after:Derived,force=false) {
      rings=newRings(before,after,stored);
      const fingerprint=JSON.stringify(rings);
      if (!force && fingerprint===image) return;
      image=fingerprint;
      offered.clear();
      const spells=rings.some(r=>learns(r.book) && !r.locked)?liveSpells({includeRestricted:true}):[];
      for (const row of rings.filter(r=>learns(r.book) && !r.locked)) {
        for (const spell of spells.filter(s=>binds(s,row) && !row.known.includes(s.id))) {
          const offer={key:row.key,spell};
          offered.set(keyOf(offer),offer);
        }
      }
      query.hidden=!offered.size;
      draw();
    },
    selected() {return [...choices.values()];},
    valid,
    clear() {choices.clear();changed();draw();}
  };
}
