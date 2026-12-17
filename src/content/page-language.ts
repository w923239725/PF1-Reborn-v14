import { searchable } from "../library";
import { extension } from "../governance/registry";
import { actorLocale, embeddedLocale, sealedLocaleItem } from "./actor-locale";
import { catalogById, publicName } from "./catalog";
import { gearDescription } from "./crb2/gear";
import { canonicalLanguage, language, localizeEntry, localeScope } from "./locale";
import { bilingualName, displayLabel, readableItem } from "./view";

type Actor=foundry.documents.Actor;
type Item=foundry.documents.Item;
type Subject=Actor|Item;
const chinese=(code:string)=>/^(cn|zh)(?:-|$)/i.test(code);
export function pageLanguages(current:string,installed:string[]) {
  return [...new Set([current,"en","cn",...installed.filter(code=>canonicalLanguage(code)===code)])];
}
const allowed=(doc:Subject):boolean=>"items" in doc?
  doc.type==="npc" && searchable(doc) && (game.user.isGM || doc.isOwner || !!Reflect.get(doc,"pack")):
  readableItem(doc) && !sealedLocaleItem(doc) && (!doc.parent || searchable(doc.parent) && doc.parent.items.get(doc.id)===doc);

export function itemLines(item:Item,code:string) {
  const s=item.system,id=s.contentId??"",zh=chinese(code);
  const row=catalogById.get(id),e=row?.type===item.type?row:undefined;
  const extra=extension(id);
  const external=extra?.type===item.type?extra:undefined;
  const t=(code==="en"?undefined:embeddedLocale(item,code))??(e?code==="en"?e.en:localizeEntry(e,code):zh?external?.cn:external?.en);
  const en=e?.en.name??external?.en.name??publicName(item.name);
  const local=e?displayLabel(e,"cn"):external?.cn.name??embeddedLocale(item,"cn")?.name??en;
  const title=bilingualName(local,en);
  const lines=[title,`${zh?"类型":"Type"}: ${item.type}`];
  const custom=publicName(item.name);
  if (custom && custom!==en && custom!==local && custom!==title) lines.push(custom);
  const translated=t && ("displayName" in t?t.displayName:undefined) || t?.name;
  if (translated && translated!==local && translated!==en) lines.push(String(translated));
  if (e && "tier" in e) lines.push(`${zh?"自动化":"Automation"}: ${e.tier}`);
  if (e?.type==="spell") lines.push(`${zh?"职业 / 环级":"Class / level"}: ${e.bindings.map(b=>`${b.book} ${b.level}`).join(" · ")}`);
  if (e?.type==="class") lines.push(...e.features.map(f=>`${f.level} · ${zh?f.cn:f.en}`),...e.pools.map(p=>(zh?p.cn:p.en)??p.id));
  if (e?.type==="race") lines.push(`${e.size} · ${e.speed} ft · ${e.senses.join(", ")} · ${Object.entries(e.modifiers).map(([k,n])=>`${k.toUpperCase()} ${n}`).join(", ")}`);
  if (e?.type==="trait") lines.push(e.category,...e.bonuses.map(b=>`${b.target} +${b.amount}`));
  if (e?.type==="feat") lines.push(e.category);
  if (item.type==="gear") {
    lines.push(`${zh?"数量":"Quantity"}: ${s.quantity}`,e?.type==="gear"?gearDescription(e,zh,s):`${s.price} cp · ${s.weight} lb`,
      `${zh?"携带 / 穿戴":"Carried / equipped"}: ${s.carried?"✓":"—"} / ${s.equipped?"✓":"—"}`);
    if (s.kind==="armor" || s.kind==="shield") lines.push(`AC +${s.defense} · Max DEX ${s.dexCap<0?"—":s.dexCap} · ACP ${-s.penalty}`);
    if (s.product) lines.push(`${s.product.recipe.kind} · CL ${s.product.recipe.cl} · ${zh?"充能":"Charges"} ${s.product.charges}`);
  }
  if (s.technique) {
    const a=s.technique;
    lines.push(`${a.action} · ${a.attack} · ${a.save} · CL ${a.cl}`);
  }
  lines.push(t?.description??publicName(s.summary??""));
  if (s.summary && t?.description && s.summary!==t.description && s.summary!==e?.en.description &&
      s.summary!==e?.cn.description) lines.push(publicName(s.summary));
  return lines;
}
function actorLines(a:Actor,code:string) {
  const s=a.system,pack=Reflect.get(a,"pack"),zh=chinese(code);
  const lookup=(key:string)=>typeof pack==="string"?actorLocale(pack,a.id,key):undefined;
  const title=lookup("cn"),t=code==="en"?undefined:lookup(code);
  const lines=[bilingualName(title?.displayName??title?.name??a.name,a.name),t?.displayName??t?.name??"",t?.description??"",
    `HP ${s.hp.value}/${s.hp.max} (+${s.hp.temp}) · AC ${s.ac} · ${zh?"接触":"Touch"} ${s.defenses.touch??"—"} · ${zh?"措手不及":"Flat-footed"} ${s.defenses.flat??"—"}`,
    `CMB ${s.attack.cmb??"—"} · CMD ${s.defenses.maneuver??"—"} · ${zh?"先攻":"Initiative"} ${s.initiative} · ${zh?"速度":"Speed"} ${s.speed??"—"} ft`,
    `${zh?"强韧 / 反射 / 意志":"Fort / Ref / Will"}: ${[s.battle.fort,s.battle.ref,s.battle.will].map(n=>n??"—").join(" / ")} · DR ${s.dr} · SR ${s.battle.sr}`,
    ...Object.entries(s.energy).filter(([,v])=>v.resistance || v.immune).map(([k,v])=>`${k}: ${v.immune?"Immune":v.resistance}`)];
  if (game.user.isGM || a.isOwner) for (const p of s.loadout.profiles)
    lines.push(`${p.name} · ${p.style} · ${p.count}d${p.faces} · ${p.threshold}–20/×${p.multiplier}`);
  for (const item of a.items) if (allowed(item)) lines.push(...itemLines(item,code));
  return lines;
}

// Keep the original form mounted (including unsaved values and listeners). The alternate
// page is a text-only projection, never a second form and never a global i18n override.
export function languageButton(root:HTMLElement,subject:Subject) {
  const header=root.querySelector<HTMLElement>(".window-header"),body=root.querySelector<HTMLElement>(".window-content");
  if (!body || !header) return;
  const previous=header.querySelector<HTMLButtonElement>("[data-page-language]");
  const page=root.querySelector<HTMLElement>("[data-original-page]");
  const current=page?.dataset.originalPage;
  if (page) {page.remove();body.hidden=false;body.style.removeProperty("display");}
  previous?.remove();
  if (!allowed(subject)) return;
  const doc=root.ownerDocument,button=doc.createElement("button");
  const codes=pageLanguages(language(),Object.keys(game.settings.get(localeScope,"locales")??{}));
  let index=Math.max(0,codes.indexOf(current??""));
  button.type="button";button.className="header-control";button.dataset.pageLanguage="";
  const title=header.querySelector(".window-title");
  const anchor=header.querySelector(':scope > [data-action*="pop" i], :scope > .popout, :scope > [data-action="close"]');
  header.insertBefore(button,anchor);
  const draw=()=>{
    root.querySelector("[data-original-page]")?.remove();
    body.hidden=false;body.style.removeProperty("display");
    if (!allowed(subject)) {button.remove();return;}
    const next=codes[(index+1)%codes.length];
    button.textContent=`文 / ${next.toUpperCase()}`;
    button.title=chinese(language())?"整页切换语言 · 只读":"Switch page language · read only";
    const lines="items" in subject?actorLines(subject,codes[index]):itemLines(subject,codes[index]);
    if (title && lines[0].includes(" (")) title.textContent=lines[0];
    if (!index) return;
    const view=doc.createElement("section");
    view.className="window-content";view.dataset.originalPage=codes[index];
    view.style.overflow="auto";view.style.userSelect="text";
    for (const [i,text] of lines.entries()) if (text) {
      const line=doc.createElement(i?"p":"h3");
      line.textContent=text;view.append(line);
    }
    body.hidden=true;body.style.display="none";body.after(view);
  };
  button.addEventListener("click",()=>{index=(index+1)%codes.length;draw();});
  draw();
}
export function initPageLanguages() {
  for (const hook of ["renderSpellSheet","renderGearSheet"] as const)
    Hooks.on(hook,({item},html)=>languageButton(html,item));
  Hooks.on("renderCreatureSheet",({actor},html)=>{if (actor.type==="npc") languageButton(html,actor);});
}
