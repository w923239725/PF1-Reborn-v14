import { rollSkill } from "../content/panel";
import { skillLabels, visibleRanks } from "../content/view";
import type { badges } from "../hud/turn";
import { report, scope } from "../lab/authority";
import { LabError } from "../lab/settlement";
import { readyForPrivate } from "../lab/private-events";
import { themes } from "../preferences";
import { button } from "../spells/display";
import { character, label, type Actor } from "./actor";
import { abilities, coins, jobs, type Derived } from "./rules";
import { wizard } from "./wizard";

const tabs=["summary","combat","inventory","spellbook","features","skills","buffs"] as const;
type Tab=typeof tabs[number];
export type TabState={actor:Actor;tab?:Tab};
interface Parts {
  card:HTMLElement; header:HTMLElement; dashboard:HTMLElement; combat:HTMLElement; editor:HTMLDetailsElement;
  sections:HTMLElement; hero:HTMLElement|null; prepareHero:(derived?:Derived)=>void; tools:HTMLElement[]; spells:HTMLElement[];
  state:TabState; manageable:()=>boolean; dirty:()=>boolean;
}
const layouts=new WeakMap<HTMLElement,(enabled:boolean,readBadges:typeof badges)=>void>();
const t=(key:string)=>game.i18n.localize(`Reborn.Parchment.${key}`);
const dock=(key:string)=>game.i18n.localize(`Reborn.Dock.${key}`);

function add<K extends keyof HTMLElementTagNameMap>(parent:HTMLElement,tag:K,value?:string) {
  const el=parent.ownerDocument.createElement(tag);
  if (value!==undefined) el.textContent=value;
  parent.append(el);
  return el;
}

function overview(parent:HTMLElement,actor:Actor) {
  const {hp,ac,defenses,attack,battle,dr,energy,build}=actor.system;
  const d=build?character(actor):null;
  const grid=add(parent,"div");
  grid.dataset.legacySummary="";
  const scores=add(grid,"div"),stats=add(grid,"div");
  scores.dataset.legacyAbilities="";
  stats.dataset.legacyStats="";
  function cell(group:HTMLElement,name:string,value:string|number|null|undefined) {
    const block=add(group,"span");
    add(block,"small",name);
    add(block,"b",String(value??"—"));
  }
  for (const key of abilities) cell(scores,label(key),d?`${d.score[key]} (${d.mods[key]>=0?"+":""}${d.mods[key]})`:"—");
  cell(stats,"HP",`${hp.value}/${hp.max}`);
  cell(stats,game.i18n.localize("Reborn.TempHP"),hp.temp);
  cell(stats,"AC",ac);
  cell(stats,label("touch"),defenses.touch);
  cell(stats,label("flat"),defenses.flat);
  for (const key of ["fort","ref","will"] as const) cell(stats,label(key),battle[key]);
  cell(stats,"BAB",d?.values.bab??actor.system.loadout?.bab);
  cell(stats,"CMB",attack.cmb);
  cell(stats,"CMD",defenses.maneuver);
  cell(stats,"DR",dr);
  cell(stats,"SR",battle.sr);
  for (const [key,v] of Object.entries(energy)) if (v.immune || v.resistance)
    cell(stats,game.i18n.localize(`Reborn.Attack.Type.${key}`),v.immune?game.i18n.localize("Reborn.Attack.Immune"):v.resistance);
  if (!d) add(parent,"small",t("unbuilt"));
  return d;
}

function skills(page:HTMLElement,{state,manageable,dirty}:Parts) {
  const {actor}=state;
  if (!actor.system.build) return add(page,"small",t("unbuilt"));
  const names=skillLabels(actor);
  add(page,"h3",label("skills"));
  for (const skill of visibleRanks(actor,character(actor))) {
    const row=add(page,"div");
    row.className="reborn-dashboard-row";
    row.dataset.legacySkill=skill.id;
    const trained=!skill.trained || skill.rank>0;
    add(row,"span",`${names(skill)} ${skill.classSkill?"★":""} · ${skill.rank} → ${trained?skill.total:"—"}`);
    if (!manageable() || !trained) continue;
    button(row,"rollBranch",async()=>{
      if (!manageable() || !visibleRanks(actor,character(actor)).some(r=>r.id===skill.id)) throw new LabError("Unavailable");
      if (dirty()) throw new LabError("Unsaved");
      return rollSkill(actor,skill.id);
    });
    row.lastElementChild!.textContent=t("roll");
  }
}

function effects(page:HTMLElement,actor:Actor,readBadges:typeof badges) {
  const c=game.combat;
  const tokens=c?.turns.filter(p=>p.actor===actor && !p.hidden && p.token && !p.token.hidden);
  const token=tokens?.length===1 && tokens[0].token;
  if (!token || !c?.started || !c.active || !readyForPrivate(c) || !token.object?.isVisible) return;
  for (const row of readBadges({actor,token,user:game.user,gm:game.user.isGM,turn:null})) {
    add(page,"small",row.name).title=row.detail;
  }
}

function mount(parts:Parts,readBadges:typeof badges) {
  const {card,dashboard,header,combat,editor,sections,hero,tools,spells,state}=parts;
  const {actor}=state;
  const original=[...dashboard.children];
  // Move live controls, not copies. Restore in reverse order so unsaved values and listeners survive.
  const restore:(()=>void)[]=[];
  function move(to:HTMLElement,el?:HTMLElement|null) {
    if (!el) return;
    const parent=el.parentElement,next=el.nextSibling;
    restore.push(()=>{if (parent) parent.insertBefore(el,next?.parentNode===parent?next:null);else el.remove();});
    to.append(el);
  }
  const identity=add(header,"small");
  identity.dataset.legacyIdentity="";
  const picker=add(header,"select");
  picker.dataset.legacyTheme="";
  picker.title=dock("themeHint");
  picker.setAttribute("aria-label",dock("theme"));
  for (const theme of themes) add(picker,"option",dock(theme)).value=theme;
  picker.value="legacy";
  picker.addEventListener("change",async()=>{
    const choice=themes.find(k=>picker.value===k);
    if (!choice) {picker.value="legacy";return report(new LabError("Invalid"));}
    try {await game.settings.set(scope,"theme",choice);}
    catch (error) {picker.value="legacy";report(error);}
  });
  const nav=add(dashboard,"nav");
  nav.dataset.legacyTabs="";
  nav.setAttribute("role","tablist");
  const pages=new Map<Tab,HTMLElement>();
  const buttons=new Map<Tab,HTMLButtonElement>();
  const visited=new Set<Tab>();
  function activate(tab:Tab) {
    state.tab=tab;
    for (const [key,page] of pages) {
      page.hidden=key!==tab;
      const b=buttons.get(key)!;
      b.setAttribute("aria-selected",String(key===tab));
      b.tabIndex=key===tab?0:-1;
    }
    const page=pages.get(tab)!;
    if (tab==="combat" || tab==="buffs") {
      const status=page.querySelector<HTMLElement>("[data-legacy-status]")!;
      status.replaceChildren();
      effects(status,actor,readBadges);
    }
    if (visited.has(tab)) return;
    if (tab==="skills") skills(page,parts);
    for (const detail of page.querySelectorAll<HTMLDetailsElement>("[data-dashboard-panel],[data-catalog-panel],[data-hero-section=features]")) {
      const open=detail.open;
      restore.push(()=>{detail.open=open;});
      detail.open=true;
    }
    visited.add(tab);
  }
  for (const [index,key] of tabs.entries()) {
    const b=add(nav,"button",t(key));
    b.type="button";
    b.dataset.legacyTab=key;
    b.setAttribute("role","tab");
    b.addEventListener("click",()=>activate(key));
    b.addEventListener("keydown",event=>{
      const step=event.key==="ArrowRight"?1:event.key==="ArrowLeft"?-1:0;
      if (!step && event.key!=="Home" && event.key!=="End") return;
      event.preventDefault();
      const next=step?tabs[(index+step+tabs.length)%tabs.length]:event.key==="Home"?"summary":"buffs";
      activate(next);
      buttons.get(next)!.focus();
    });
    buttons.set(key,b);
    const page=add(dashboard,"article");
    page.dataset.legacyPage=key;
    page.setAttribute("role","tabpanel");
    page.setAttribute("aria-label",t(key));
    pages.set(key,page);
  }
  const summary=pages.get("summary")!,inventory=pages.get("inventory")!,features=pages.get("features")!;
  const fight=pages.get("combat")!,buffs=pages.get("buffs")!,book=pages.get("spellbook")!;
  const d=overview(summary,actor);
  parts.prepareHero(d??undefined);
  const {build,wallet}=actor.system;
  identity.textContent=d && build?[label(build.race),...jobs.filter(k=>d.levels[k]).map(k=>`${label(k)} ${d.levels[k]}`),
    `${label("level")} ${d.level}`].join(" · "):t("manual");
  move(summary,header.querySelector("[data-stature]"));
  const ruling=hero?.querySelector<HTMLElement>("[data-hero-ruling]");
  move(ruling?sections:buffs,header.querySelector("[data-dashboard-ruling]"));
  move(buffs,ruling);
  move(summary,hero?.querySelector("[data-controls]"));
  if (parts.manageable()) {
    button(summary,"create",()=>wizard());
    summary.lastElementChild!.textContent=t("new");
  }
  move(summary,hero?.querySelector("[data-hero-time]"));
  move(summary,editor);
  move(fight,combat);
  move(book,combat.querySelector("[data-dashboard-action=cast]"));
  for (const page of [fight,buffs]) add(page,"div").dataset.legacyStatus="";
  for (const el of tools) {
    if (el.matches("[data-market]")) move(inventory,el);
    else if (el.matches("[data-reborn=rules],[data-reborn=itemRules],[data-active-rules]")) move(buffs,el);
    else if (el.querySelector("[data-reborn=workbench]")) move(fight,el);
    else move(summary,el);
  }
  const device=spells.find(el=>el.dataset.reborn==="device");
  move(inventory,device);
  move(inventory,summary.querySelector("[data-reborn=inventory]"));
  move(inventory,summary.querySelector("[data-reborn=money]"));
  if (d && hero) {
    move(inventory,hero.querySelector("[data-hero-wallet]"));
    for (const el of hero.querySelectorAll<HTMLElement>("[data-hero-load]")) move(inventory,el);
    const load=add(inventory,"progress");
    load.dataset.legacyLoad=d.enc.category;
    load.setAttribute("aria-label",t("load"));
    load.max=Math.max(1,d.enc.limits[2]);
    load.value=d.enc.weight;
    add(inventory,"small",["light","medium","heavy","over"].map(k=>
      `${d.enc.category===k?"✓ ":""}${label(k)}`).join(" · "));
    move(features,hero.querySelector("[data-hero-pools]"));
    for (const key of ["features","history"]) move(features,hero.querySelector(`[data-hero-section=${key}]`));
    move(buffs,hero.querySelector("[data-active-rules]"));
  } else {
    add(inventory,"small",coins.map(k=>`${wallet[k]} ${k}`).join(" · "));
    move(features,hero);
  }
  const catalog=dashboard.querySelector<HTMLElement>("[data-catalog-panel]");
  move(features,catalog);
  if (catalog) for (const el of catalog.querySelectorAll<HTMLElement>("[data-content-type=skill]")) move(pages.get("skills")!,el);
  for (const [key,page] of [["feat",features],["buff",buffs],["gear",inventory],["spell",book]] as const)
    move(page,sections.querySelector(`[data-dashboard-panel=${key}]`));
  sections.remove();
  const invalid=(event:Event)=>{if (editor.contains(event.target as Node)) activate("summary");};
  card.addEventListener("invalid",invalid,true);
  activate(state.tab??"summary");
  return ()=>{
    card.removeEventListener("invalid",invalid,true);
    for (const back of restore.reverse()) back();
    dashboard.append(...original);
    if (device) sections.querySelector("[data-spell-controls]")?.append(device);
    sections.querySelector("[data-tool-controls]")?.append(...tools);
    for (const el of [nav,identity,picker,...pages.values()]) el.remove();
  };
}

export function bindParchment(parts:Parts) {
  let close:(()=>void)|undefined;
  layouts.set(parts.card,(enabled,readBadges)=>{
    if (enabled && !close) close=mount(parts,readBadges);
    if (!enabled && close) {close();close=undefined;}
  });
}

export function syncParchment(card:HTMLElement,legacy:boolean,readBadges:typeof badges) {
  layouts.get(card)?.(legacy,readBadges);
}
