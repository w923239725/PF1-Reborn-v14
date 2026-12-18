import { rollSkill } from "../content/panel";
import { skillLabels, visibleRanks } from "../content/view";
import { runFree, showInMode } from "../hud/free";
import type { badges } from "../hud/turn";
import { report, scope } from "../lab/authority";
import { LabError } from "../lab/settlement";
import { readyForPrivate } from "../lab/private-events";
import { currentTheme, populateAppearanceSelect, validTheme } from "../sdk/skin";
import { button } from "../spells/display";
import { playMode } from "../ux/exploration";
import { character, label, type Actor } from "./actor";
import { abilities, coins, jobs } from "./rules";
import { wizard } from "./wizard";
import { dismissSheetBreakdown, renderBreakdown, renderDefenseBadges, sheetBreakdowns, type Stat } from "./breakdown";

const tabs=["summary","combat","inventory","spellbook","features","skills","buffs"] as const;
type Tab=typeof tabs[number];
export type TabState={actor:Actor;tab?:Tab;legacyEdit?:boolean};
interface Parts {
  card:HTMLElement; header:HTMLElement; dashboard:HTMLElement; combat:HTMLElement; editor:HTMLDetailsElement;
  sections:HTMLElement; hero:HTMLElement|null; prepareHero:(derived?:ReturnType<typeof character>)=>void; tools:HTMLElement[]; spells:HTMLElement[];
  state:TabState; manageable:()=>boolean; editable:()=>boolean; syncMode:()=>void; dirty:()=>boolean; manualSkills?:HTMLDetailsElement;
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

function themePicker(picker: HTMLSelectElement, legacy = false) {
  if (legacy) picker.dataset.legacyTheme="";
  else picker.dataset.pf1ThemePicker="";
  picker.title=dock("themeHint");
  picker.setAttribute("aria-label",dock("theme"));
  populateAppearanceSelect(picker,"theme");
  if (legacy) picker.value="legacy";
  picker.addEventListener("change",async event=>{
    event.stopPropagation?.();
    if (picker.disabled || !picker.isConnected) return;
    const previous=legacy?"legacy":currentTheme(),choice=picker.value;
    if (choice===previous) return;
    if (!validTheme(choice)) {picker.value=previous;return report(new LabError("Invalid"));}
    picker.disabled=true;
    try {await game.settings.set(scope,"theme",choice);}
    catch (error) {
      if (picker.isConnected) picker.value=previous;
      report(error);
    } finally {
      if (picker.isConnected) picker.disabled=false;
    }
  });
}

export function syncSheetThemePicker(card: HTMLElement, value: string) {
  const header=card.querySelector<HTMLElement>("[data-dashboard-overview],.reborn-compact-toolbar");
  if (!header) return;
  const normal=header.querySelector<HTMLSelectElement>("[data-pf1-theme-picker]");
  const legacy=header.querySelector<HTMLSelectElement>("[data-legacy-theme]");
  if (value==="legacy" && legacy) {
    normal?.remove();
    populateAppearanceSelect(legacy,"theme");
  } else if (normal) populateAppearanceSelect(normal,"theme");
  else themePicker(add(header,"select"));
}

function overview(parent:HTMLElement,actor:Actor) {
  const {hp,battle,build}=actor.system;
  const d=build?character(actor):null;
  const breakdowns=sheetBreakdowns(actor,d??undefined);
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
  function metric(group:HTMLElement,key:Stat,name:string) {
    const block=add(group,"span");
    block.dataset.legacyStat=key;
    add(block,"small",name);
    renderBreakdown(block,parent,key,name,breakdowns.get(key)!);
  }
  for (const key of abilities) metric(scores,key,label(key));
  cell(stats,"HP",`${hp.value}/${hp.max}`);
  cell(stats,game.i18n.localize("Reborn.TempHP"),hp.temp);
  metric(stats,"ac","AC");
  metric(stats,"touch",label("touch"));
  metric(stats,"flat",label("flat"));
  for (const key of ["fort","ref","will"] as const) metric(stats,key,label(key));
  metric(stats,"initiative",/^(cn|zh)(-|$)/i.test(game.i18n.lang)?"先攻":"Initiative");
  cell(stats,"BAB",d?.values.bab??actor.system.loadout?.bab);
  metric(stats,"cmb","CMB");
  metric(stats,"cmd","CMD");
  cell(stats,"SR",battle.sr);
  renderDefenseBadges(parent,actor);
  return d;
}

type Move=(to:HTMLElement,el?:HTMLElement|null)=>void;

function skills(page:HTMLElement,{state,manageable,editable,dirty}:Parts,catalog:HTMLElement,move:Move) {
  const {actor}=state;
  if (!actor.system.build) return;
  const names=skillLabels(actor);
  const branches=[...catalog.children] as HTMLElement[];
  add(page,"h3",label("skills"));
  for (const skill of visibleRanks(actor,character(actor))) {
    const row=add(page,"div");
    row.className="reborn-dashboard-row";
    row.dataset.legacySkill=skill.id;
    const trained=!skill.trained || skill.rank>0;
    const sources=branches.filter(el=>el.dataset.skillId===skill.id);
    if (!sources.length) add(row,"span",names(skill));
    for (const source of sources) {
      for (const el of source.querySelectorAll<HTMLElement>("button:not([data-reborn=rollBranch]),small")) move(row,el);
    }
    add(row,"span",`${skill.classSkill?"★ ":""}${skill.rank} → ${trained?skill.total:"—"}`);
    if (!editable() || !trained) continue;
    const gm=manageable();
    button(row,gm?"rollBranch":"exploreSkill",async()=>{
      if (!visibleRanks(actor,character(actor)).some(r=>r.id===skill.id)) throw new LabError("Unavailable");
      if (dirty()) throw new LabError("Unsaved");
      if (playMode(actor)==="free") return runFree(actor,{kind:"check",key:skill.id});
      if (!manageable() || playMode(actor)!=="turn") throw new LabError("StaleTurn");
      return rollSkill(actor,skill.id);
    });
    const roll=row.lastElementChild as HTMLButtonElement;
    roll.textContent=t("roll");
    showInMode(roll,playMode(actor),gm?"free turn":"free");
  }
}

function effects(page:HTMLElement,actor:Actor,readBadges:typeof badges) {
  const c=game.combat;
  const tokens=c?.turns.filter(p=>p.actor===actor && !p.hidden && p.token && !p.token.hidden);
  const token=tokens?.length===1 && tokens[0].token;
  if (!token || !c?.started || !c.active || !readyForPrivate(c) || !token.object?.isVisible) return;
  for (const row of readBadges({actor,token,gm:game.user.isGM})) {
    add(page,"small",row.name).title=row.detail;
  }
}

function mount(parts:Parts,readBadges:typeof badges) {
  const restore:(()=>void)[]=[];
  const close=()=>{
    for (const back of restore.reverse()) {
      try {back();}
      catch (error) {console.warn("Reborn | Could not restore a sheet control",error);}
    }
  };
  const {hero,state}=parts;
  const previous=state.tab,previousEdit=state.legacyEdit;
  const deferred=hero?.dataset.deferredGrowth!==undefined?[...hero.children]:undefined;
  try {
    arrange(parts,readBadges,restore);
    return close;
  } catch (error) {
    close();
    state.tab=previous;
    state.legacyEdit=previousEdit;
    if (hero && deferred) {
      hero.replaceChildren(...deferred);
      hero.dataset.deferredGrowth="";
    }
    throw error;
  }
}

function arrange(parts:Parts,readBadges:typeof badges,restore:(()=>void)[]) {
  const {card,dashboard,header,combat,editor,sections,hero,tools,spells,state,manualSkills}=parts;
  const {actor}=state;
  const original=[...dashboard.children];
  // Move live controls, not copies. Restore in reverse order so unsaved values and listeners survive.
  restore.push(()=>{
    dashboard.append(...original);
    for (const [key,items] of [["spell",spells],["tool",tools]] as const) {
      const controls=sections.querySelector(`[data-${key}-controls]`);
      if (!controls) continue;
      for (const [index,el] of items.entries()) if (!controls.contains(el)) {
        const next=items.slice(index+1).find(other=>other.parentElement===controls);
        controls.insertBefore(el,next??null);
      }
    }
  });
  function owned<K extends keyof HTMLElementTagNameMap>(parent:HTMLElement,tag:K) {
    const el=parent.ownerDocument.createElement(tag);
    restore.push(()=>el.remove());
    parent.append(el);
    return el;
  }
  function move(to:HTMLElement,el?:HTMLElement|null) {
    if (!el) return;
    const parent=el.parentElement,next=el.nextSibling;
    restore.push(()=>{if (parent) parent.insertBefore(el,next?.parentNode===parent?next:null);else el.remove();});
    to.append(el);
  }
  const identity=owned(header,"small");
  identity.dataset.legacyIdentity="";
  themePicker(owned(header,"select"),true);
  const nav=owned(dashboard,"nav");
  nav.dataset.legacyTabs="";
  nav.setAttribute("role","tablist");
  const pages=new Map<Tab,HTMLElement>();
  const buttons=new Map<Tab,HTMLButtonElement>();
  const visited=new Set<Tab>();
  const skillSources=card.ownerDocument.createElement("div");
  function activate(tab:Tab) {
    dismissSheetBreakdown(card);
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
    if (tab==="skills") skills(page,parts,skillSources,move);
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
    const page=owned(dashboard,"article");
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
  move(summary,header.querySelector("[data-dashboard-actions]"));
  move(summary,header.querySelector("[data-manual-actions]"));
  if (manualSkills) {
    const wasOpen=manualSkills.open;
    restore.push(()=>{manualSkills.open=wasOpen;});
    move(pages.get("skills")!,manualSkills);
    manualSkills.open=true;
  }
  const ruling=hero?.querySelector<HTMLElement>("[data-hero-ruling]");
  move(ruling?sections:buffs,header.querySelector("[data-dashboard-ruling]"));
  move(buffs,ruling);
  move(summary,hero?.querySelector("[data-controls]"));
  if (parts.manageable()) {
    button(summary,"create",()=>wizard());
    summary.lastElementChild!.textContent=t("new");
  }
  move(summary,hero?.querySelector("[data-hero-time]"));
  const previousEdit=editor.open;
  restore.push(()=>{
    state.legacyEdit=editor.open;
    editor.open=previousEdit;
  });
  move(summary,editor);
  editor.open=state.legacyEdit??false;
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
  move(pages.get("skills")!,dashboard.querySelector("[data-branch-controls]"));
  if (catalog) for (const el of catalog.querySelectorAll<HTMLElement>("[data-content-type=skill]")) {
    // Park ranked rows off-form; only their editor controls join the single derived skill row.
    move(el.dataset.skillId?skillSources:pages.get("skills")!,el);
  }
  for (const [key,page] of [["feat",features],["buff",buffs],["gear",inventory],["spell",book]] as const)
    move(page,sections.querySelector(`[data-dashboard-panel=${key}]`));
  sections.remove();
  const invalid=(event:Event)=>{if (editor.contains(event.target as Node)) activate("summary");};
  restore.push(()=>card.removeEventListener("invalid",invalid,true));
  card.addEventListener("invalid",invalid,true);
  activate(state.tab??"summary");
  parts.syncMode();
}

export function bindParchment(parts:Parts) {
  let close:(()=>void)|undefined;
  layouts.set(parts.card,(enabled,readBadges)=>{
    if (enabled && !close) close=mount(parts,readBadges);
    if (!enabled && close) {dismissSheetBreakdown(parts.card);close();close=undefined;}
  });
}

export function syncParchment(card:HTMLElement,legacy:boolean,readBadges:typeof badges) {
  layouts.get(card)?.(legacy,readBadges);
}
