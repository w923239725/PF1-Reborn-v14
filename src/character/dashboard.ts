import { useScheme, useTechnique, usesLeft } from "../lab/actions";
import { report } from "../lab/authority";
import { attempt } from "../qol/identify";
import { LabError } from "../lab/settlement";
import { activeTurn, turnWrite } from "../lab/turn";
import { selected } from "../rules/loadout";
import { castMenu } from "../spells/cast";
import { byId, liveSpells } from "../spells/catalog";
import { text as spellText, tr } from "../spells/display";
import { spontaneous } from "../spells/books";
import { isBook } from "../spells/schema";
import { cn, designated, guard, label as heroLabel, stamp, type Actor } from "./actor";
import { abilities } from "./rules";
import { fillHero, gear, gearLabel, lazyDetails } from "./sheet";
import { restrictedUsed } from "../spells/metamagic";
import { itemView } from "../content/view";
import { catalogById } from "../content/catalog";
import { featureGroup, features, firstCircle, naturalName } from "../content/ordering";
import { canEquip, magicSlot } from "../content/crb2/gear";
import { ensureSettled } from "../economy/ledger";
import { chooseCheck, freeItem, freeLabel, freeSpell, showInMode } from "../hud/free";
import { playMode } from "../ux/exploration";
import { bindParchment, type TabState } from "./parchment";
import { dismissSheetBreakdown, renderBreakdown, renderDefenseBadges, sheetBreakdowns, type Stat } from "./breakdown";
import { setCompactReadout } from "./compact";
import { renderManualSkills } from "./manual";
import { stats as rulingStats } from "./house";

type Item = foundry.documents.Item;
type Sheet = foundry.applications.sheets.ActorSheetV2 & {isEditable?:boolean};
type State = {open:Set<string>} & TabState;
const pageSize = 20;
const kinds = ["buff","spell","gear","feat"] as const;
const text = (zh:string,en:string) => cn()?zh:en;
const label = (key:string) => game.i18n.localize(`Reborn.${key}`);

function node<K extends keyof HTMLElementTagNameMap>(parent:HTMLElement,tag:K,value?:string) {
  const el = parent.ownerDocument.createElement(tag);
  if (value!==undefined) el.textContent = value;
  parent.append(el);
  return el;
}

function button(parent:HTMLElement,key:string,label:string,run:(el:HTMLButtonElement)=>unknown) {
  const el = node(parent,"button",label);
  el.type = "button";
  el.dataset.dashboardAction = key;
  el.addEventListener("click",async()=>{
    if (el.disabled) return;
    el.disabled = true;
    try { await run(el); }
    catch (error) { report(error); }
    finally { el.disabled = false; }
  });
  return el;
}

function itemReadable(actor:Actor,item:Item) {
  return item.parent===actor && (game.user.isGM || (item.visible && item.testUserPermission(game.user,"OBSERVER")));
}

function canManage(sheet:Sheet,actor:Actor) {
  return sheet.actor===actor && sheet.isEditable!==false && !actor.isToken && actor.isOwner && designated();
}

export async function toggleBuff(sheet:Sheet,item:Item,prior:boolean,revision:number|null) {
  const actor = item.parent;
  if (!actor || !canManage(sheet,actor) || !item.isOwner) throw new LabError("Unavailable");
  const unchanged = () =>
    item.type==="buff" && item.parent===actor && actor.items.get(item.id)===item &&
      item.system.enabled===prior && item._stats.modifiedTime===revision;
  if (typeof prior!=="boolean" || !unchanged()) throw new LabError("Conflict");
  const expected = stamp(actor);
  await turnWrite(async()=>{
    if (!canManage(sheet,actor) || !item.isOwner) throw new LabError("Unavailable");
    guard(actor,expected);
    if (!unchanged()) throw new LabError("Conflict");
    const saved = await item.update({"system.enabled":!prior});
    if (saved?.id!==item.id || actor.items.get(item.id)!==item || item.parent!==actor ||
        item.type!=="buff" || item.system.enabled!==!prior) throw new LabError("Uncertain");
  });
}

function paged<T>(parent:HTMLElement,entries:T[],name:(entry:T)=>string,row:(list:HTMLElement,entry:T)=>void) {
  if (!entries.length) {
    node(parent,"small",tr("none"));
    return;
  }
  const search = node(parent,"input");
  search.type = "search";
  search.placeholder = text("按名称筛选","Filter by name");
  search.setAttribute("aria-label",search.placeholder);
  const list = node(parent,"ul");
  list.className = "reborn-dashboard-list";
  const bar = node(parent,"div");
  bar.className = "reborn-dashboard-row";
  const status = node(bar,"small");
  status.setAttribute("aria-live","polite");
  let page = 0;
  const previous = node(bar,"button",text("上一页","Previous"));
  const next = node(bar,"button",text("下一页","Next"));
  previous.type = next.type = "button";
  previous.dataset.dashboardAction = "previous";
  next.dataset.dashboardAction = "next";
  function draw() {
    const q = search.value.trim().toLowerCase();
    const matches = q ? entries.filter(e=>name(e).toLowerCase().includes(q)) : entries;
    const start = page * pageSize;
    const end = Math.min(start+pageSize,matches.length);
    list.replaceChildren();
    for (const entry of matches.slice(start,end)) row(list,entry);
    status.textContent = matches.length?`${start+1}–${end} / ${matches.length}`:tr("none");
    previous.disabled = !page;
    next.disabled = end>=matches.length;
  }
  search.addEventListener("input",()=>{page=0;draw();});
  previous.addEventListener("click",()=>{if (page) {page--;draw();}});
  next.addEventListener("click",()=>{if (!next.disabled) {page++;draw();}});
  draw();
}

function dirty(card:HTMLElement) {
  return [...card.querySelectorAll<HTMLInputElement | HTMLTextAreaElement | HTMLSelectElement>(
    '[data-dashboard-edit] :is(input,textarea,select)[name]:not(:disabled)'
  )].some(field=>{
    if (field.tagName==="SELECT") return [...(field as HTMLSelectElement).options].some(o=>o.selected!==o.defaultSelected);
    if (field.type==="checkbox" || field.type==="radio") return (field as HTMLInputElement).checked!==(field as HTMLInputElement).defaultChecked;
    return field.value!==(field as HTMLInputElement | HTMLTextAreaElement).defaultValue;
  });
}

function inMode(el:HTMLElement,actor:Actor,mode:"free"|"turn"|"free turn") {
  showInMode(el,playMode(actor),mode);
}

function syncMode(card:HTMLElement,actor:Actor) {
  const mode=playMode(actor);
  for (const el of card.querySelectorAll<HTMLElement>("[data-play-mode]")) showInMode(el,mode,el.dataset.playMode!);
  const status=card.querySelector<HTMLElement>("[data-play-status]");
  if (status) status.textContent=mode==="free"?freeLabel():mode==="waiting"?label("Dock.offTurn"):
    text("当前回合","Your turn");
}

function embedded(panel:HTMLElement,rows:Item[],sheet:Sheet,actor:Actor,card:HTMLElement) {
  paged(panel,rows,i=>i.system.identified===false?itemView(i).name:[i.name,...itemView(i).aliases].join(" "),(list,item)=>{
    const row = node(list,"li");
    row.dataset.dashboardItem = item.id;
    const s = item.system;
    const spell = item.type==="spell" && byId.get(s.contentId??"");
    const view=itemView(item);
    node(row,"span",item.type==="gear"?gearLabel(item,view.name):view.name);
    const feat=item.type==="feat" && catalogById.get(s.contentId??"");
    if (feat && feat.type==="feat") node(row,"small",feat.tier);
    if (spell) node(row,"small",spell.bindings.map(b=>`${tr(b.book)} ${b.level}`).join(" · "));
    const actions = node(row,"div");
    actions.className = "reborn-dashboard-row";
    button(actions,"open-item",text("打开条目","Open item"),()=>{
      if (actor.items.get(item.id)!==item || !itemReadable(actor,item)) throw new LabError("Conflict");
      return item.sheet.render({force:true});
    });
    if (item.type==="gear" && s.identified===false) {
      if (actor.isOwner && !actor.isToken) button(actions,"identify",text("尝试鉴定","Identify"),()=>attempt(item));
      return;
    }
    if (item.type==="gear" && !s.reserved && canManage(sheet,actor)) {
      const slot=magicSlot(s.contentId);
      if (s.kind==="armor" || s.kind==="shield" || (slot && slot!=="none")) {
        const prior=s.equipped,revision=item._stats.modifiedTime;
        button(actions,"wear",prior?text("卸下","Unequip"):text("穿戴","Equip"),async()=>{
          if (dirty(card)) throw new LabError("Unsaved");
          const expected=stamp(actor);
          await turnWrite(async()=>{
            await ensureSettled();
            guard(actor,expected);
            if (!canManage(sheet,actor) || !itemReadable(actor,item) || !item.isOwner || item.system.reserved ||
                item.system.equipped!==prior || item._stats.modifiedTime!==revision) throw new LabError("Conflict");
            if (!prior && !canEquip(actor,item.id,item.system)) return ui.notifications.warn(heroLabel("equipConflict"));
            if (!await item.update({"system.equipped":!prior}) || item.system.equipped!==!prior ||
                actor.items.get(item.id)!==item) throw new LabError("Uncertain");
          });
        });
      }
      button(actions,"edit-gear",text("编辑装备","Edit gear"),()=>{
        if (actor.items.get(item.id)!==item || !canManage(sheet,actor)) throw new LabError("Conflict");
        if (dirty(card)) throw new LabError("Unsaved");
        return gear(actor,item.id);
      });
    }
    if (actor.isOwner && sheet.isEditable!==false && (s.technique || item.type==="gear" && s.product)) {
      const tile=freeItem(actor,item);
      if (tile?.run) {
        const use=button(actions,"explore-item",`${text("使用","Use")} (${tile.count})`,()=>{
          if (dirty(card)) throw new LabError("Unsaved");
          if (sheet.actor!==actor || actor.items.get(item.id)!==item || !itemReadable(actor,item) ||
              tile.reference!==String(item._stats.modifiedTime)) throw new LabError("Conflict");
          return tile.run!();
        });
        inMode(use,actor,"free");
      }
    }
    if (item.type==="feat" && s.technique && actor.isOwner && sheet.isEditable!==false && designated()) {
      let left:number;
      try {left=usesLeft(actor,item);}
      catch (error) {
        console.warn("Reborn | Unavailable ability counter",item.id,error);
        node(actions,"small",text("次数异常，请 GM 核对","Invalid counter; GM review"));
        return;
      }
      const use = button(actions,"use-feat",`${text("使用","Use")}${left===Infinity?"":` (${left})`}`,()=>{
        if (actor.items.get(item.id)!==item) throw new LabError("Conflict");
        if (dirty(card)) throw new LabError("Unsaved");
        return useTechnique(actor,item.id);
      });
      use.disabled = !left;
      inMode(use,actor,"turn");
    }
    if (item.type!=="buff") return;
    let enabled = s.enabled;
    let revision = item._stats.modifiedTime;
    if (typeof enabled==="boolean" && item.isOwner && canManage(sheet,actor)) {
      const stateLabel = () => enabled?text("已启用","Enabled"):text("已停用","Disabled");
      const toggle = button(actions,"toggle-buff",stateLabel(),async el=>{
        if (dirty(card)) throw new LabError("Unsaved");
        await toggleBuff(sheet,item,enabled!,revision);
        enabled = item.system.enabled;
        revision = item._stats.modifiedTime;
        describe(el);
        updateBuffCount(card,visibleItems(actor,"buff"));
      });
      function describe(el:HTMLButtonElement) {
        el.textContent = stateLabel();
        el.setAttribute("aria-pressed",String(enabled));
        el.setAttribute("aria-label",`${text("切换增益","Toggle buff")}: ${item.name}`);
      }
      describe(toggle);
    } else node(actions,"small",enabled!==false?text("已启用","Enabled"):text("已停用","Disabled"));
  });
}

function book(panel:HTMLElement,sheet:Sheet,actor:Actor,card:HTMLElement) {
  const rows = Object.entries(actor.system.spellSlots).sort(([a],[b])=>naturalName(a,b));
  if (!rows.length) return;
  const field = node(panel,"label",text("法术书 · 剩余 / 容量","Spellbook · Remaining / capacity"));
  const pick = node(field,"select");
  pick.dataset.dashboardCircle = "";
  rows.forEach(([key,s])=>{
    const [book,level] = key.split("-");
    const atWill = isBook(book) && spontaneous(book)?!s.known || s.known.length>0:!!(s.prepared.length || s.special);
    const spentSpecial=restrictedUsed(s);
    const left = level==="0" ? (s.capacity>0 && atWill ? "∞" : "0") : Math.max(0,s.capacity-s.spent.length+Number(spentSpecial));
    const special=s.special?` · ${text("专用","Restricted")} ${Number(!spentSpecial)}/1`:"";
    node(pick,"option",`${tr(book)} ${level} · ${left} / ${s.capacity}${special}`).value = key;
  });
  pick.value=rows[0][0];
  const content = node(panel,"div");
  function draw() {
    const selected = rows.find(([key])=>key===pick.value);
    content.replaceChildren();
    if (!selected) return;
    const [circle,s] = selected;
    const [book,level]=circle.split("-");
    type Entry = {id:string;name:string;english:string;known?:boolean;copies:number;special?:boolean;meta?:string;spent:number};
    const spells = new Map<string,Entry>();
    function entry(id:string,meta?:string) {
      const key = `${id}:${meta??""}`;
      const existing = spells.get(key);
      if (existing) return existing;
      const def = byId.get(id);
      const value:Entry = {id,name:def?spellText(def).name:id,english:def?.name??id,copies:0,spent:0,meta};
      spells.set(key,value);
      return value;
    }
    const known=s.known??(isBook(book) && spontaneous(book) && s.capacity?
      liveSpells().filter(v=>v.bindings.some(b=>b.book===book && b.level===Number(level))).map(v=>v.id):[]);
    for (const id of known) entry(id).known = true;
    for (const id of s.prepared) entry(id).copies++;
    if (s.special) entry(s.special).special = true;
    for (const p of s.metamagic??[]) entry(p.spell,p.meta.map(tr).join(" + ")).copies++;
    for (const p of s.spent) entry(p.spell,p.meta?.map(tr).join(" + ")).spent++;
    paged(content,[...spells.values()].sort((a,b)=>naturalName(a.english,b.english)),v=>`${v.name} ${v.english}`,(list,v)=>{
      const li=node(list,"li",[v.name,v.meta,v.known&&heroLabel("known"),v.copies&&`×${v.copies}`,
        v.special&&text("专用位","Restricted slot"),v.spent&&`${text("已用","Used")} ${v.spent}`].filter(Boolean).join(" · "));
      if (v.meta || !actor.isOwner || sheet.isEditable===false || !isBook(book)) return;
      const tile=freeSpell(actor,book,Number(level),s,v.id);
      if (tile?.run) inMode(button(li,"explore-spell",text("施放","Cast"),()=>{
        if (dirty(card)) throw new LabError("Unsaved");
        if (sheet.actor!==actor || pick.value!==circle) throw new LabError("Conflict");
        return tile.run!();
      }),actor,"free");
    });
  }
  pick.addEventListener("change",draw);
  draw();
}

function panelKind(item:Item) {
  return item.type==="trait" || (item.type==="class" || item.type==="race") && featureGroup(item)!=="other"?"feat":item.type;
}

function visibleItems(actor:Actor,type:typeof kinds[number]) {
  const rows=[...actor.items].filter(i=>itemReadable(actor,i) && panelKind(i)===type);
  if (type!=="spell") return rows;
  const books=new Set(Object.keys(actor.system.spellSlots).map(key=>key.split("-")[0]));
  return rows.map(item=>{
    const s=byId.get(item.system.contentId??"");
    const bindings=s?.bindings.filter(b=>books.has(b.book))??[];
    return {item,name:s?.name??item.name,level:firstCircle(bindings.length?bindings:s?.bindings??[])};
  }).sort((a,b)=>a.level-b.level || naturalName(a.name,b.name)).map(r=>r.item);
}

function updateBuffCount(card:HTMLElement,rows:Item[]) {
  const summary = card.querySelector("[data-dashboard-buff-count]");
  if (summary) summary.textContent = `${text("增益","Buffs")} (${rows.filter(i=>i.system.enabled!==false).length}/${rows.length})`;
}

function initCard(sheet:Sheet,card:HTMLElement,state:State) {
  const actor = sheet.actor;
  const original = [...card.children] as HTMLElement[];
  const hero = card.querySelector<HTMLElement>(".reborn-hero");
  const stature = card.querySelector<HTMLElement>("[data-stature]");
  const portrait = card.querySelector<HTMLElement>('[data-reborn-media="actors"]');
  const dashboard = node(card,"section");
  dashboard.dataset.dashboard = "";
  const header = node(dashboard,"header");
  header.dataset.dashboardOverview = "";
  if (portrait) header.append(portrait);
  node(header,"h2",actor.name);
  const {hp,speed,rulings} = actor.system;
  const values=sheetBreakdowns(actor);
  const stats = node(header,"div");
  stats.className = "reborn-dashboard-row";
  stats.dataset.dashboardStats = "";
  for (const [key,title,value] of [
    ["hp",label("HP"),hp.value],["ac","AC"],["touch",heroLabel("touch")],["flat",heroLabel("flat")],
    ["fort",label("Battle.fort")],["ref",label("Battle.ref")],["will",label("Battle.will")],
    ["initiative",text("先攻","Initiative")],["cmb","CMB"],["cmd","CMD"],["speed",label("Turn.Speed"),speed],
    ...abilities.map(k=>[k,heroLabel(k)] as const)
  ] as const) {
    const stat = node(stats,"span");
    stat.dataset.dashboardStat = key;
    node(stat,"span",`${title} `).dataset.dashboardStatLabel = "";
    const data=values.get(key as Stat);
    if (data) renderBreakdown(stat,dashboard,key as Stat,title,data).dataset.dashboardStatValue="";
    else node(stat,"span",String(value??"—")).dataset.dashboardStatValue="";
    if (key==="hp") node(stat,"span",`/${hp.max}${hp.temp?` (+${hp.temp})`:""}`).dataset.dashboardStatDetail = "";
    const rulingKey=rulingStats.find(v=>v===key);
    if (rulingKey && rulings?.values[rulingKey]!=null) node(stat,"strong"," *=");
    else if (rulingKey && rulings?.adjustments?.[rulingKey]!=null) node(stat,"strong",` *Δ${rulings.adjustments[rulingKey]}`);
  }
  if (stature) header.append(stature);
  const actions=node(header,"div");
  actions.className="reborn-dashboard-row";
  actions.dataset.dashboardActions="";
  node(actions,"strong").dataset.playStatus="";
  if (actor.isOwner && sheet.isEditable!==false) inMode(button(actions,"explore-check",label("Dock.check"),()=>{
    if (dirty(card)) throw new LabError("Unsaved");
    if (sheet.actor!==actor) throw new LabError("Conflict");
    return chooseCheck(actor);
  }),actor,"free");
  if (rulings) {
    const badge = node(header,"small",text("GM 覆写","GM override")+(game.user.isGM?` · ${rulings.gm}: ${rulings.reason}`:""));
    badge.dataset.dashboardRuling = "";
    badge.title = `${heroLabel("set")} (*=) · ${heroLabel("adjust")} (*Δ)`;
  }

  const manualSkills=!actor.system.build?lazyDetails(dashboard,heroLabel("skills"),body=>{
    body.dataset.manualSkills="";
    if (!actor.isOwner || actor.system.build) return;
    if (actor.isToken) {
      node(body,"small",text("请打开原始角色卡查看手填技能。","Open the original character sheet for manual skills."));
      return;
    }
    renderManualSkills(actor,body);
    if (sheet.isEditable===false) for (const control of body.querySelectorAll("[data-reborn=manualEdit],[data-reborn=manualBranch]"))
      control.remove();
  },state.open.has("manual-skills"),open=>{
    if (card.dataset.pf1Theme==="legacy") return;
    if (open) state.open.add("manual-skills");
    else state.open.delete("manual-skills");
  }):undefined;
  if (manualSkills) manualSkills.dataset.dashboardManualSkills="";
  const combat = node(dashboard,"section");
  combat.dataset.dashboardCombat = "";
  node(combat,"h3",text("攻击与常用开关","Attacks & switches"));
  const quick = node(combat,"div");
  quick.className = "reborn-dashboard-row";
  const scheme = selected(actor);
  const canAct = actor.isOwner && sheet.isEditable!==false && designated();
  inMode(node(combat,"small",canAct?text("本人执行 · 指定 GM","Execute · designated GM"):
    !game.user.isGM && actor.isOwner?text("本人回合可发申请","Request on your turn"):
    text("仅预览 · 请指定 GM 操作","Preview only · ask the designated GM")),actor,"turn");
  inMode(quick,actor,"turn");
  if (scheme && canAct) {
    for (const full of [false,true]) {
      button(quick,full?"full-attack":"attack",full?label("Turn.FullAttack"):text("单次攻击","Single attack"),()=>{
        if (dirty(card)) throw new LabError("Unsaved");
        if (selected(actor)?.id!==scheme.id) throw new LabError("Conflict");
        return useScheme(actor,scheme.id,full);
      });
    }
  }
  if (canAct && Object.values(actor.system.spellSlots).some(s=>s.capacity>0)) {
    inMode(button(quick,"cast",text("施法","Cast spell"),()=>{
      if (dirty(card)) throw new LabError("Unsaved");
      const turn = activeTurn();
      if (!turn || turn.actor!==actor) throw new LabError("StaleTurn");
      return castMenu(turn);
    }),actor,"turn");
  }

  const sections = node(dashboard,"div");
  sections.className = "reborn-dashboard-sections";
  function panel(key:string,title:string,fill:(body:HTMLElement)=>void) {
    const detail = lazyDetails(sections,title,fill,state.open.has(key),open=>{
      if (card.dataset.pf1Theme==="legacy") return;
      if (open) state.open.add(key);
      else state.open.delete(key);
    });
    detail.dataset.dashboardPanel = key;
    return detail;
  }
  const spells:HTMLElement[] = [], buffs:HTMLElement[] = [], tools:HTMLElement[] = [], form:HTMLElement[] = [];
  for (const el of original) {
    if (el===stature || el===hero || el===portrait) continue;
    if (el.matches(".reborn-lab[data-action-name=Attack]")) inMode(el,actor,"turn");
    for (const use of el.querySelectorAll<HTMLElement>("[data-reborn=technique]")) inMode(use,actor,actor.isToken?"turn":"free turn");
    if (el.matches("[data-vitals],[data-reborn=camp],[data-reborn-profile]")) {
      actions.append(el);
    } else if (!actor.system.build && el.matches("[data-reborn=rest],[data-reborn=manualHD],[data-reborn=undoManualRest]")) {
      const actions=header.querySelector<HTMLElement>("[data-manual-actions]")??node(header,"div");
      actions.className="reborn-dashboard-row";
      actions.dataset.manualActions="";
      if (sheet.isEditable===false) el.setAttribute("disabled","");
      actions.append(el);
    } else if (el.matches("[data-stances],[data-reborn-loadouts],[data-action-list],.reborn-lab") ||
        el.querySelector(".reborn-mode")) combat.append(el);
    else if (el.matches("[data-reborn=search],[data-reborn=book],[data-reborn=device]")) {
      if (el.dataset.reborn==="device") inMode(el,actor,"free turn");
      spells.push(el);
      el.remove();
    } else if (el.matches("[data-reborn=timer],small")) {
      buffs.push(el);
      el.remove();
    } else if (el.matches("label,fieldset,input,.reborn-health,button[type=submit]") || el.querySelector("input,textarea,select")) {
      form.push(el);
    } else {
      tools.push(el);
      el.remove();
    }
  }
  const titles = [text("增益","Buffs"),text("法术","Spells"),text("装备","Equipment"),text("专长与特性","Feats & abilities")];
  const counts=new Map<string,number>(),visibleBuffs:Item[]=[];
  for (const item of actor.items) if (itemReadable(actor,item)) {
    const kind=panelKind(item);
    counts.set(kind,(counts.get(kind)??0)+1);
    if (item.type==="buff") visibleBuffs.push(item);
  }
  for (const [index,type] of kinds.entries()) {
    const count = counts.get(type)??0;
    const detail = panel(type,`${titles[index]} (${count})`,body=>{
      if (type==="buff") body.append(...buffs);
      if (type==="spell") {
        const actions = node(body,"div");
        actions.className = "reborn-dashboard-row";
        actions.dataset.spellControls="";
        actions.append(...spells.filter(el=>!el.closest("[data-legacy-page]")));
        syncMode(actions,actor);
        book(body,sheet,actor,card);
        node(body,"h4",text("嵌入法术条目","Embedded spells"));
      }
      const rows=visibleItems(actor,type);
      if (type!=="feat" || !rows.length) return embedded(body,rows,sheet,actor,card);
      const names={feat:text("专长","Feats"),trait:text("特征","Traits"),classFeat:text("职业特性","Class features"),
        racial:text("种族特性","Racial traits"),other:text("其他特性","Other features")};
      const groups=new Map<ReturnType<typeof featureGroup>,Item[]>();
      for (const item of rows) {
        const group=featureGroup(item);
        if (!groups.has(group)) groups.set(group,[]);
        groups.get(group)!.push(item);
      }
      for (const key of features) {
        const items=groups.get(key);
        if (!items?.length) continue;
        const section=node(body,"section");
        section.dataset.featureGroup=key;
        node(section,"h4",`${names[key]} (${items.length})`);
        const english=(item:Item)=>catalogById.get(item.system.contentId??"")?.en.name??item.name;
        embedded(section,items.sort((a,b)=>naturalName(english(a),english(b))),sheet,actor,card);
      }
    });
    if (type==="buff") {
      detail.querySelector("summary")!.setAttribute("data-dashboard-buff-count","");
      updateBuffCount(card,visibleBuffs);
    }
  }
  function prepareHero(derived?:Parameters<typeof fillHero>[3]) {
    if (!hero || hero.dataset.deferredGrowth===undefined) return;
    const extras=[...hero.children];
    fillHero(actor,hero,false,derived);
    hero.append(...extras);
    delete hero.dataset.deferredGrowth;
  }
  if (hero) {
    hero.querySelector("[data-hero-section=gear]")?.remove();
    panel("hero",text("角色成长与数值","Build & statistics"),body=>{
      prepareHero();
      body.append(hero);
    });
    if (!state.open.has("hero")) hero.remove();
  }
  if (tools.length) panel("tools",text("其他工具与管理","Other tools & management"),body=>{
    body.dataset.toolControls="";
    body.append(...tools.filter(el=>!el.closest("[data-legacy-page]")));
    syncMode(body,actor);
  });

  // Keep the original successful controls connected for Foundry serialization and validation.
  const editor = node(dashboard,"details");
  editor.dataset.dashboardEdit = "";
  editor.open = state.open.has("edit");
  node(editor,"summary",text("完整表单","Full form"));
  editor.append(...form);
  bindParchment({card,header,dashboard,combat,editor,sections,hero,prepareHero,tools,spells,state,manualSkills,
    manageable:()=>canManage(sheet,actor),editable:()=>actor.isOwner && sheet.isEditable!==false,
    syncMode:()=>syncMode(card,actor),dirty:()=>dirty(card)});
  syncMode(card,actor);
  editor.addEventListener("toggle",()=>{
    if (editor.closest("[data-legacy-page]")) return;
    if (editor.open) state.open.add("edit");
    else state.open.delete("edit");
  });
  card.addEventListener("invalid",event=>{
    const target = event.target as HTMLElement|null;
    if (!target || !editor.contains(target)) return;
    for (let details = target.closest("details"); details && card.contains(details);
      details = details.parentElement?.closest("details")??null) details.open = true;
  },true);
  card.addEventListener("keydown",event=>{
    if (event.key!=="Enter" || event.isComposing) return;
    const target = event.target as HTMLInputElement|null;
    if (target?.tagName==="INPUT" && !["button","submit","reset"].includes(target.type)) event.preventDefault();
  },true);
}

export function initDashboard() {
  setCompactReadout({dismissSheetBreakdown,renderBreakdown,renderDefenseBadges,sheetBreakdowns,playMode,chooseCheck,freeItem});
  const views = new WeakMap<Sheet,State>();
  const cards=new Map<Sheet,HTMLElement>();
  for (const event of ["createCombat","updateCombat","deleteCombat","createCombatant","updateCombatant","deleteCombatant"] as const)
    Hooks.on(event,()=>{
      for (const [sheet,card] of cards) {
        if (!card.isConnected) cards.delete(sheet);
        else syncMode(card,sheet.actor);
      }
    });
  Hooks.on("closeCreatureSheet",sheet=>{
    const card=cards.get(sheet);
    if (card) dismissSheetBreakdown(card);
    cards.delete(sheet);
    views.delete(sheet);
  });
  Hooks.on("renderCreatureSheet",(sheet,html)=>{
    if (sheet.actor.type!=="character") return;
    const card = html.querySelector<HTMLElement>(".reborn-card");
    if (!card || card.querySelector("[data-dashboard],.reborn-compact")) return;
    dismissSheetBreakdown(cards.get(sheet)??card);
    cards.set(sheet,card);
    const a=sheet.actor;
    if (!game.user.isGM && (!a.isOwner || a.visible===false || a.system.secret || a.token?.hidden ||
        a.prototypeToken?.hidden || game.combat?.turns.some(p=>p.actor===a && (p.hidden || p.token?.hidden)))) {
      card.dataset.rebornRestricted="";
      card.textContent=label("Parchment.locked");
      return;
    }
    const head = card.ownerDocument.head;
    // Foundry loads the main document's styles in a cascade layer, not as individual links.
    if (head && typeof document!=="undefined" && card.ownerDocument!==document) {
      for (const file of ["dashboard.css","legacy.css"]) if (!head.querySelector(`link[href$="${file}"]`)) {
        const style = node(head,"link");
        style.rel = "stylesheet";
        style.href = `systems/pf1-reborn/${file}`;
      }
    }
    const saved = views.get(sheet);
    const state = saved?.actor===sheet.actor?saved:{actor:sheet.actor,open:new Set<string>()};
    views.set(sheet,state);
    for (const button of card.querySelectorAll<HTMLButtonElement>("button:not([type])")) button.type = "button";
    initCard(sheet,card,state);
  });
}
