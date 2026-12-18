import { additions, hint, spellHistory, spellRefs } from "../governance/changes";
import { decision } from "../governance/policy";
import { naturalName } from "../content/ordering";
import { searchNames } from "../content/view";
import { details } from "../sheet/spell-details";
import { corePack, extensionId } from "../governance/sources";
import { LabError } from "../lab/settlement";
import { slotKey, spontaneous, type Books } from "../spells/books";
import { byId, liveSpells } from "../spells/catalog";
import { esc, text, tr } from "../spells/display";
import { classes, spellIndexName, type Book, type SpellDefinition } from "../spells/schema";
import { cn, type Actor } from "./actor";
import { casting, deriveBooks, validateList } from "./daily";
import { mod, type Derived } from "./rules";

type Ring = {book:Book; level:number; key:string; limit:number; known:string[]; locked:boolean};
export type Learn = {key:string; spell:SpellDefinition};
export const rawBooks = (actor?:Actor):Books => actor?.toObject().system.spellSlots ?? {};
const say = (zh:string,en:string) => typeof game!=="undefined" && cn()?zh:en;
const firstWizard = (before:Derived,after:Derived) => !before.levels.wizard && after.levels.wizard===1;
const wizardLimit = (before:Derived,after:Derived) => firstWizard(before,after)?Math.max(0,3+mod(after.permanentInt)):2;
const usesWizardAllowance = (row:Ring,first:boolean) => row.book==="wizard" && (!first || row.level!==0);
const learns = (book:Book) => book==="wizard" || spontaneous(book);
const binds = (spell:SpellDefinition,row:Ring) => spell.bindings.some(b=>b.book===row.book && b.level===row.level);
const scribingHint = () => say("超过免费的法师法术名额时，请另行抄录到法术书。",
  "For spells beyond the free wizard allowance, use additional scribing in the spellbook.");

export class WizardScribingLimit extends RangeError {
  constructor() {super(scribingHint());}
}

export function newRings(before:Derived,after:Derived,stored:Books):Ring[] {
  return classes.flatMap(book=>Array.from({length:10},(_,level)=>{
    const rule=casting(after,book,level);
    const previous=casting(before,book,level),alreadyUnlocked=previous.unlocked;
    const gainsKnown=spontaneous(book) && rule.limit>previous.limit;
    if (!rule.unlocked || (book==="wizard"?after.levels.wizard<=before.levels.wizard:alreadyUnlocked && !gainsKnown)) return [];
    const key=slotKey(book,level), row=stored[key];
    return [{book,level,key,limit:rule.limit,known:row?.known??[],locked:!!row && (
      !alreadyUnlocked && level>0 && !!row.spent?.length || spellHistory({[key]:row}).some(r=>
        !!r.contentId && !!extensionId(r.contentId) && !byId.has(r.contentId)))}];
  }).flat());
}

function startingCantrips(rows:Ring[],first:boolean,spells:readonly SpellDefinition[],check=decision()):Learn[] {
  const row=first && rows.find(r=>r.book==="wizard" && r.level===0 && !r.locked);
  if (!row) return [];
  return spells.flatMap(spell=>{
    if (!binds(spell,row) || row.known.includes(spell.id)) return [];
    // Optional sources and restricted spells must be selected explicitly, never granted on save.
    const status=check({contentId:spell.id});
    return !status.reason && status.sourcePack===corePack && status.sourceBook?.id==="crb"?[{key:row.key,spell}]:[];
  });
}

export function planBooks(before:Derived,after:Derived,stored:Books,picked:readonly Learn[]) {
  const first=firstWizard(before,after);
  if (!picked.length && !first) return;
  const rings=newRings(before,after,stored),rows=new Map(rings.map(row=>[row.key,row]));
  const spells=liveSpells({includeRestricted:true}), available=new Set(spells);
  const selected=[...startingCantrips(rings,first,spells),...picked];
  if (!selected.length) return;
  const book={...stored};
  const touched=new Set<Ring>();
  let used=0;
  for (const {key,spell} of selected) {
    const row=rows.get(key);
    const known=book[key]?.known??[];
    if (!row || row.locked || !learns(row.book) || !available.has(spell) || !binds(spell,row) ||
        known.includes(spell.id)) throw new LabError("Conflict");
    if (usesWizardAllowance(row,first) && ++used>wizardLimit(before,after)) throw new WizardScribingLimit();
    book[key]={...book[key],known:[...known,spell.id]};
    touched.add(row);
  }
  for (const {key,book:classBook,level,limit} of touched) {
    const row=book[key];
    validateList(classBook,level,0,limit,row.known??[],[],"review");
  }
  deriveBooks(after,book);
  return {book,refs:additions(spellRefs(stored),spellRefs(book)),learned:selected};
}

export function spellPicker(root:HTMLElement,stored:Books,changed:()=>void) {
  const query=root.querySelector<HTMLInputElement>("[data-growth-spell-query]")!;
  const filterControl=(selector:string)=>{
    const select=root.querySelector<HTMLSelectElement>(selector);
    return select?.options?select:null;
  };
  const school=filterControl("[data-growth-school]");
  const circle=filterControl("[data-growth-circle]");
  const output=root.querySelector<HTMLElement>("[data-growth-spell-list]")!;
  const clear=root.querySelector<HTMLButtonElement>("[data-growth-clear-spells]")!;
  const choices=new Map<string,Learn>(), offered=new Map<string,Learn>();
  const info=new Map<string,ReturnType<typeof details>>();
  let rings:Ring[]=[];
  let first=false,budget=2,automatic=0;
  let image="";
  const keyOf=({key,spell}:Learn)=>`${key}:${spell.id}`;
  const counted=(p:Learn)=>rings.some(row=>row.key===p.key && usesWizardAllowance(row,first));
  const used=()=>[...choices.values()].filter(counted).length;
  const valid=()=>used()<=budget && [...choices].every(([id,val])=>offered.get(id)?.spell===val.spell);
  const draw=()=>{
    const check=decision();
    const matches=searchNames(query.value);
    const wizardUsed=used();
    clear.disabled=!choices.size;
    clear.textContent=`${say("清空待加入法术","Clear queued spells")} (${choices.size})`;
    const list=rings.filter(row=>!circle?.value || String(row.level)===circle.value).map(row=>{
      const {book,level,key,limit,known,locked}=row;
      const added=[...choices.values()].filter(p=>p.key===key).length;
      const labelText=book==="wizard"?say("加入法术书","Add to book"):say("习得","Learn");
      const candidates=[...offered].filter(([id,p])=>{
        if (p.key!==key) return false;
        const cells=info.get(id)!;
        return (!school?.value || cells.school?.text===school.value) && matches(
          [p.spell.name,p.spell.cn,p.spell.id,cells.name?.text,cells.school?.text,cells.components?.text]);
      });
      return `<section class="growth-ring"><h4>${esc(tr(book))} · ${say("环级","Spell level")} ${level}</h4>${
        !learns(book)?`<p>${say("本职业在日常法术配置中预备，无需逐个习得。","This class prepares spells in the daily spell setup; no individual learning is needed.")}</p>`:
        locked?`<p>${say("保留旧书目；请先休息或恢复缺失的来源。","Existing entries are preserved; rest or restore the missing source first.")}</p>`:
        `<p>${say("待加入","Queued")}: ${added}${spontaneous(book)?` · ${say("已知","Known")} ${known.length+added}/${limit}`:""}${
          book==="wizard" && first && level===0?` · ${say("自动加入的允许核心戏法","Allowed core cantrips automatically added")}: ${automatic}`:""}</p>
        <div class="growth-spells">${candidates.map(([id,p])=>{
          const picked=choices.has(id), status=check({contentId:p.spell.id});
          const cells=info.get(id)!;
          const detail=[cells.summary?.detail,`${say("距离","Range")}: ${cells.range?.text} · ${say("豁免","Save")}: ${cells.save?.text} · SR: ${cells.sr?.text}`,p.spell.source].join("\n");
          return `<article data-growth-spell><button type="button" data-growth-learn="${esc(id)}" aria-pressed="${picked}" ${
            !picked && (status.missingSource || usesWizardAllowance(row,first) && wizardUsed>=budget ||
              spontaneous(book) && known.length+added>=limit)?"disabled":""} ${hint(status)}>
            ${picked?"✓":labelText} · ${esc(cells.name!.text)}${status.reason?" ⚠":""}</button>
            <details title="${esc(detail)}"><summary>${esc([cells.school?.text,cells.time?.text,cells.components?.text].join(" · "))}</summary>
              <p>${esc(detail)}</p></details></article>`;
        }).join("") || `<small>${say("没有匹配的法术。","No matching spells.")}</small>`}</div>`}</section>`;
    }).join("") || `<p>${say("本级没有可新增的法术环级。可直接保存。","No spell levels can be changed here. You can save without adding spells.")}</p>`;
    const allowance=rings.some(row=>usesWizardAllowance(row,first))?
      `<p>${say("免费法师法术","Free wizard spells")}: ${wizardUsed}/${budget} · ${scribingHint()}</p>`:"";
    const queue=[...choices.values()].map(p=>esc(`${text(p.spell).name} (${p.key})`)).join(" · ");
    output.innerHTML=allowance+(queue?`<p>✓ ${queue}</p>`:"")+(!valid()?`<p>${say("有法术不再可选；清空待加入法术后重新选择。","Some queued spells are no longer available. Clear the queue and choose again.")}</p>`:"")+list;
  };
  query.addEventListener("input",draw);
  school?.addEventListener("change",draw);
  circle?.addEventListener("change",draw);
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
      first=firstWizard(before,after);
      budget=wizardLimit(before,after);
      const fingerprint=JSON.stringify([rings,first,budget]);
      if (!force && fingerprint===image) return;
      image=fingerprint;
      offered.clear();info.clear();
      const spells=rings.some(r=>learns(r.book) && !r.locked)?liveSpells({includeRestricted:true}):[];
      const cantrips=new Set(startingCantrips(rings,first,spells).map(keyOf));
      automatic=cantrips.size;
      const schools=new Set<string>();
      for (const row of rings.filter(r=>learns(r.book) && !r.locked)) {
        const choices=spells.filter(s=>binds(s,row) && !row.known.includes(s.id))
          .sort((a,b)=>naturalName(spellIndexName(a),spellIndexName(b)));
        for (const spell of choices) {
          const offer={key:row.key,spell};
          const id=keyOf(offer);
          if (cantrips.has(id)) continue;
          offered.set(id,offer);
          const cells=details(spell,say,null);
          info.set(id,cells);
          schools.add(cells.school!.text);
        }
      }
      query.hidden=!offered.size;
      const filter=(select:HTMLSelectElement|null,title:string,values:string[])=>{
        if (!select) return;
        const prior=select.value;
        select.innerHTML=`<option value="">${title}</option>`+values.map(v=>
          `<option value="${esc(v)}"${prior===v?" selected":""}>${esc(v)}</option>`).join("");
        select.hidden=!offered.size;
      };
      filter(school,say("全部学派","All schools"),[...schools].sort(naturalName));
      filter(circle,say("全部环级","All spell levels"),[...new Set(rings.map(r=>String(r.level)))].sort());
      draw();
    },
    selected() {return [...choices.values()];},
    valid,
    clear() {choices.clear();changed();draw();}
  };
}
