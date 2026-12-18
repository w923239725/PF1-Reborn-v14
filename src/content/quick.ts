import { actorTypes, itemTypes, searchCatalog, type CatalogFilters } from "./search";
import { publicName } from "./catalog";
import { catalogOrder, gearGroups, groups, spellRank, type Group } from "./ordering";
import { catalogArt } from "./art";
import { isBook, classes, type Book } from "../spells/schema";
import { tr } from "../spells/display";
import { report, scope } from "../lab/authority";
import { byId } from "../spells/catalog";
import { character, designated, type Actor } from "../character/actor";
import { casting } from "../character/daily";
import { dropTarget, dropTemplate } from "../character/drop";
import { searchable } from "../library";
import { family } from "../forms/catalog";
import { watchContentPacks } from "../governance/registry";
import { context as prereqContext, requirement } from "../prereq/context";
import type { Facts } from "../prereq/check";
import { acquireQuick, beginQuickDrag, currentQuickActor, currentQuickBook, detailContext, initQuickDrops,
  marketMatches, nativeRow, openQuickDetail, openSummons, purchaseDraft, quickBlocked, quickSay as say, rowName,
  shareQuick, type QuickContext, type QuickHit } from "./quick-actions";

type Kind=NonNullable<CatalogFilters["type"]>|Group;
type Source=NonNullable<CatalogFilters["source"]>|"market"|"";
type Mode="all"|"circle"|"popular";
type Filter={q:string;kind:Kind|"";source:Source;book:Book|"";level:string;mode:Mode;actor:string;qualified:boolean;page:number};
type Item=foundry.documents.Item;
const dialogClass="reborn-quick-search";
const kinds=["race","class","classFeat","racial","feat","trait","other","skill","gear",...gearGroups,"spell","buff",...actorTypes];
const kindLabels:Record<Kind,[string,string]>={
  race:["种族","Race"],class:["职业","Class"],trait:["特征","Trait"],skill:["技能","Skill"],feat:["专长","Feat"],
  classFeat:["职业特性","Class feature"],racial:["种族特性","Racial feature"],other:["其他特性","Other feature"],
  gear:["全部装备","All gear"],weapon:["武器与弹药","Weapons & ammunition"],armor:["护甲","Armor"],shield:["盾牌","Shields"],
  accessory:["护甲配件","Armor accessories"],magic:["奇物与魔法装备","Magic items"],consumable:["消耗品","Consumables"],
  supply:["冒险装备与补给","Adventuring gear & supplies"],spell:["法术","Spell"],buff:["增益","Buff"],character:["角色","Character"],
  npc:["怪物与 NPC","Monsters & NPCs"],hazard:["危害","Hazard"],loot:["战利品容器","Loot container"]
};
const kindName=(kind:string)=>Object.hasOwn(kindLabels,kind)?say(...kindLabels[kind as Kind]):kind;
const memory=new Map<string,Filter>();
const active=new Map<string,{focus:()=>void;redraw:()=>Promise<unknown>}>();
const detailPasses=new WeakMap<HTMLElement,object>();
const usable=(actor:Actor)=>dropTarget(actor) && searchable(actor);
const pageSize=30;
const classLevel=(actor:Actor|undefined,book:Book|undefined)=>{
  if (!actor || !book || !usable(actor)) return;
  const actorBook=actor.sheet?.element?.querySelector<HTMLSelectElement>("[data-dashboard-circle]");
  const [shown,level]=actorBook?.value.split("-")??[];
  if (actorBook && shown===book && Object.hasOwn(actor.system.spellSlots,actorBook.value)) return Number(level);
  if (!actor.system.build) return;
  const hero=character(actor);
  return Array.from({length:10},(_,i)=>9-i).find(n=>casting(hero,book,n).unlocked);
};

export function quickLimit(value:number) {
  return Number.isFinite(value)?Math.min(30,Math.max(5,Math.trunc(value))):10;
}

export function orderLibrary(rows:readonly QuickHit[],book?:Book,level?:number,mode:Mode="all") {
  const circle=mode==="popular"?undefined:level;
  return rows.map(row=>{
    const spell=row.english && row.bindings?undefined:byId.get(row.contentId??"");
    const order=spell?{...row,english:row.english??spell.name,bindings:row.bindings??spell.bindings}:row;
    return {row,order,rank:mode==="all"?0:spellRank(row.contentId,book,circle)};
  }).filter(r=>r.rank<=30).sort((a,b)=>a.rank-b.rank || catalogOrder(a.order,b.order,book)).map(r=>r.row);
}

export function quickFilters(filter:Pick<Filter,"kind"|"source"|"mode"|"book"|"level">,library:boolean) {
  const kind=library?"spell":filter.kind,source=library?"pack":filter.source;
  const spell=kind==="spell" && source!=="market" && source!=="token";
  const mode=library?filter.mode:"all";
  const book=spell && isBook(filter.book)?filter.book:undefined;
  const level=spell && mode!=="popular" && /^[0-9]$/.test(filter.level)?Number(filter.level):undefined;
  const group=groups.find(g=>g===kind);
  const gear=gearGroups.find(g=>g===kind);
  const args:CatalogFilters={source:source==="market"?"world":source||undefined};
  if (group) args.group=group;
  else if (kind) args.type=[...actorTypes,...itemTypes].find(t=>t===kind);
  if (spell) Object.assign(args,{book,level});
  return {args,mode,spell,book,level,gear,market:source==="market",compatible:!kind || kind==="gear" || !!gear};
}

function ensureStyle(doc:Document) {
  if (doc.head.querySelector("[data-reborn-quick-css]")) return;
  const link=doc.createElement("link");
  link.rel="stylesheet";
  link.href=`systems/${scope}/quick-search.css`;
  link.dataset.rebornQuickCss="";
  doc.head.append(link);
}
function node<K extends keyof HTMLElementTagNameMap>(doc:Document,tag:K,text="") {
  const el=doc.createElement(tag);
  el.textContent=text;
  return el;
}
function action(doc:Document,key:string,label:string,run:()=>Promise<unknown>) {
  const el=node(doc,"button",label);
  el.type="button";
  el.dataset.quickAction=key;
  el.addEventListener("click",()=>{
    if (el.disabled) return;
    el.disabled=true;
    void Promise.resolve().then(run).catch(report).finally(()=>{el.disabled=false;});
  });
  return el;
}
function authority(row:QuickHit) {
  if (row.stock) return say("购买须走核价与交易审批。","Purchases use a live quote and trade approval.");
  if (row.parentId) return say("库存仅供查看，不能复制。","Inventory is view-only and cannot be copied.");
  if (row.unidentified) return say("未鉴定：仅显示外观。","Unidentified: appearance only.");
  if (!itemTypes.some(type=>type===row.type)) return "";
  return designated()?say("指定 GM 可核准添加模板。","The designated GM can add eligible templates."):
    say("添加模板须由指定 GM 复核。","Adding templates requires designated GM review.");
}
function acquisition(root:HTMLElement,row:QuickHit,context:()=>QuickContext) {
  const doc=root.ownerDocument;
  const {actor}=context();
  if (actor===null || actor && !usable(actor)) return;
  if (game.user.isGM && !designated() || quickBlocked(row) && !designated() || row.missingSource) return;
  const gm=designated();
  if (row.type==="spell" && row.bindings?.length)
    root.append(action(doc,"add-book",gm?say("加书","Add to book"):say("申请加书","Request book addition"),
      ()=>acquireQuick(row,"book",context())));
  root.append(action(doc,"add-card",gm?say("加角色卡","Add to character card"):say("申请加角色卡","Request card addition"),
    ()=>acquireQuick(row,"card",context())));
}

export async function renderQuickDetail(root:HTMLElement,item:Item,context?:QuickContext) {
  const pass={};
  detailPasses.set(root,pass);
  root.querySelector("[data-reborn-library-detail]")?.remove();
  if (!dropTemplate(item) || !item.visible || !item.testUserPermission(game.user,"OBSERVER")) return;
  const user=game.user,source=item.uuid.startsWith("Compendium.")?"pack":"world";
  const row=await nativeRow(item.uuid,source);
  if (!row || !root.isConnected || detailPasses.get(root)!==pass || user!==game.user ||
      !dropTemplate(item) || !item.visible || !item.testUserPermission(user,"OBSERVER")) return;
  ensureStyle(root.ownerDocument);
  const section=node(root.ownerDocument,"section");
  section.dataset.rebornLibraryDetail="";
  if (row.contentId) section.dataset.contentId=row.contentId;
  mark(section,row);
  section.append(node(root.ownerDocument,"strong",rowName(row)),node(root.ownerDocument,"small",authority(row)));
  const controls=node(root.ownerDocument,"div");
  controls.className="reborn-quick-actions";
  acquisition(controls,row,()=>context??detailContext(item)??{});
  section.append(controls);
  root.prepend(section);
}

function mark(el:HTMLElement,row:QuickHit) {
  if (row.availability) el.dataset.availability=row.availability;
  if (row.reason) {
    el.classList.add("pf1-reborn-restricted");
    el.title=row.reason;
  }
}
function composition(event:KeyboardEvent) {
  return event.isComposing || event.keyCode===229 || event.key==="Process" || event.key==="Dead";
}

export async function openQuickSearch(actor?:Actor,preset?:{type:string;book?:string;level?:number;target?:Actor}) {
  if (!game.ready) return;
  const target=preset?.target;
  const selected=target?(usable(target)?target:undefined):actor??currentQuickActor();
  if (target && actor!==selected) actor=undefined;
  const library=!!actor,viewer=game.user;
  const key=JSON.stringify([game.world?.id,viewer.id,actor?.id,...(preset?[preset.type,preset.book,preset.level,target?.uuid??target?.id,selected?.id]:[])]);
  const old=active.get(key);
  if (old) {if (preset) await old.redraw();else old.focus();return;}
  const lifetime=new AbortController(),{signal}=lifetime;
  const defaultBook=currentQuickBook(actor);
  const initial:Filter={q:"",kind:library?"spell":"",source:library?"pack":"",book:defaultBook??"",level:"",
    mode:"all",actor:selected?.id??"",qualified:false,page:0};
  if (preset) {
    initial.kind=kinds.find((k):k is Kind=>k===preset.type && Object.hasOwn(kindLabels,k))??"";
    initial.source="pack";
    initial.book=classes.find(k=>k===preset.book)??"";
    initial.level=preset.level==null?"":String(preset.level);
  }
  const saved=preset?initial:memory.get(key)??initial;
  const state=quickFilters(saved,library);
  saved.book=state.book??"";
  saved.level=state.level?.toString()??"";
  saved.mode=state.mode;
  if (!preset) memory.set(key,saved);
  let focus=()=>{};
  const title=library?say("角色法术库","Character spell library"):say("全局检索","Global catalog search");
  let dialog:foundry.applications.api.DialogV2|undefined;
  const windowState={focus:()=>focus(),redraw:async()=>{
    if (!dialog || signal.aborted) return;
    await dialog.close({animate:false});
    dispose();
    if (game.user===viewer && game.ready) await openQuickSearch(actor,preset);
  }};
  const dispose=()=>{lifetime.abort();if (active.get(key)===windowState) active.delete(key);};
  active.set(key,windowState);
  try {
    initQuickDrops();
    ensureStyle(document);
    dialog=new foundry.applications.api.DialogV2({
      classes:[dialogClass],window:{title,resizable:true},modal:false,
      position:{width:Math.min(820,Math.floor(window.innerWidth*0.94))},
      content:'<section data-reborn-quick-search></section>',
      buttons:[{action:"close",label:say("关闭","Close"),type:"button"}]
    });
    dialog.addEventListener("close",dispose,{once:true});
    await dialog.render({force:true});
    if (signal.aborted) return;
    const root=dialog.element.querySelector<HTMLElement>("[data-reborn-quick-search]");
    if (!root) throw new Error("Catalog surface unavailable");
    const user=game.user;
    if (user!==viewer || !game.ready) {
      await dialog.close({animate:false});
      dispose();
      return;
    }
    focus=mount(root,saved,actor,viewer,signal,()=>{void dialog?.close({animate:false}).catch(report);},!!target);
    focus();
  } catch (error) {
    dispose();
    await dialog?.close({animate:false});
    throw error;
  }
}

export async function redrawQuickSearch() {
  await Promise.all([...active.values()].map(window=>window.redraw()));
}

function mount(root:HTMLElement,filter:Filter,actor:Actor|undefined,viewer:LabUser,signal:AbortSignal,close:()=>void,explicit:boolean) {
  const doc=root.ownerDocument,library=!!actor;
  const bar=node(doc,"div"),q=node(doc,"input"),tip=node(doc,"p"),status=node(doc,"p"),list=node(doc,"ul");
  bar.className="reborn-quick-filters";
  q.type="search";q.autocomplete="off";q.maxLength=200;q.value=filter.q;
  q.dataset.quickQuery="";
  q.placeholder=say("中文、English 或混合输入…","Chinese, English or both…");
  q.setAttribute("aria-label",say("检索名称","Search names"));
  q.setAttribute("role","combobox");q.setAttribute("aria-autocomplete","list");q.setAttribute("aria-expanded","false");
  list.dataset.quickResults="";list.id=`quick-${foundry.utils.randomID()}`;
  list.setAttribute("role","listbox");
  list.setAttribute("aria-label",say("检索结果","Search results"));
  q.setAttribute("aria-controls",list.id);
  tip.dataset.quickHint="";
  status.dataset.quickStatus="";status.setAttribute("role","status");
  const field=(title:string,control:HTMLElement)=>{
    const label=node(doc,"label",title);
    label.append(control);
    bar.append(label);
  };
  const select=(key:string,choices:readonly (readonly [string,string])[],value:string)=>{
    const el=node(doc,"select");el.dataset.quickFilter=key;
    for (const [id,label] of choices) {const option=node(doc,"option",label);option.value=id;el.append(option);}
    el.value=value;
    return el;
  };
  field(say("名称","Name"),q);
  const kind=select("type",[["",say("全部","All")],...kinds.map(k=>[k,kindName(k)] as const)],filter.kind);
  const source=select("source",[
    ["",say("全部","All")],["pack",say("合集","Compendium")],["world",say("世界与可见库存","World and visible inventory")],
    ["token",say("当前地图","Active scene")],["market",say("商店商品","Shop goods")]
  ],filter.source);
  const book=select("book",[["",say("所有施法职业","All classes")],...classes.map(b=>[b,tr(b)] as const)],filter.book);
  const level=select("level",[["",say("所有环级","All circles")],...Array.from({length:10},(_,n)=>[String(n),String(n)] as const)],filter.level);
  const mode=select("mode",[["all",say("全部法术","All spells")],["circle",say("本环热门","Circle favorites")],
    ["popular",say("跨全环热门 30","Top 30 across circles")]],filter.mode);
  const qualified=node(doc,"input");
  qualified.type="checkbox";qualified.dataset.qualified="";qualified.checked=filter.qualified;
  const target=select("actor",[],filter.actor);
  const targets=()=>{
    const choices=[...game.actors].filter(usable);
    target.replaceChildren(...[["",say("按需选择","Choose when needed")],...choices.map(a=>[a.id,publicName(a.name)])]
      .map(([id,name])=>{const option=node(doc,"option",name);option.value=id;return option;}));
    target.value=choices.some(a=>a.id===filter.actor)?filter.actor:"";
    return actor??choices.find(a=>a.id===target.value);
  };
  if (!library) {
    field(say("类别","Type"),kind);field(say("来源","Source"),source);
    field(say("操作角色","Acting character"),target);
  }
  field(say("职业","Class"),book);field(say("环级","Circle"),level);
  if (library) {
    field(say("范围","Browse"),mode);
    if (actor && usable(actor)) field(say("仅显示当前满足前置","Only show qualified choices"),qualified);
  }
  const pager=node(doc,"div");
  pager.dataset.quickPages="";
  const pageButton=(key:string,title:string,delta:number)=>{
    const button=node(doc,"button",title);
    button.type="button";button.dataset.quickAction=key;
    button.addEventListener("click",()=>showPage(page+delta),{signal});
    return button;
  };
  const previous=pageButton("previous",say("上一页","Previous"),-1),next=pageButton("next",say("下一页","Next"),1);
  pager.append(previous,next);
  root.append(bar,tip,status,list,pager);
  let timer:ReturnType<typeof setTimeout>|undefined,work:AbortController|undefined;
  let composing=false,selected=0,rows:readonly QuickHit[]=[],titles:HTMLButtonElement[]=[];
  let page=filter.page,libraryRows:readonly QuickHit[]=[],libraryFacts:Facts|null|undefined;

  const context=():QuickContext=>{
    const {book,level}=quickFilters(filter,library);
    const chosen=actor??(target.value?game.actors.get(target.value):undefined);
    return {actor:chosen??(explicit?null:undefined),book,level};
  };
  const selectRow=(next:number,scroll=false)=>{
    if (!titles.length) return;
    titles[selected]?.setAttribute("aria-selected","false");
    selected=(next+titles.length)%titles.length;
    const el=titles[selected];
    el.setAttribute("aria-selected","true");
    q.setAttribute("aria-activedescendant",el.id);
    if (scroll) el.scrollIntoView({block:"nearest"});
  };
  const draw=(found:readonly QuickHit[],message:string,keep="",facts?:Facts|null)=>{
    rows=found;titles=[];selected=0;
    const ctx=context();
    status.textContent=message;
    q.removeAttribute("aria-activedescendant");
    q.setAttribute("aria-expanded",String(!!found.length));
    list.replaceChildren(...found.map((row,index)=>{
      const li=node(doc,"li");
      li.setAttribute("role","presentation");
      li.dataset.quickRow="";
      li.dataset.quickType=row.type;
      if (row.group) li.dataset.quickGroup=row.group;
      li.dataset.quickSource=row.stock?"market":row.source;
      if (row.contentId) li.dataset.contentId=row.contentId;
      mark(li,row);
      const open=action(doc,row.stock?"purchase":"open",rowName(row),()=>openQuickDetail(row,context()));
      const pack=row.pack && game.packs.get(row.pack);
      const src=pack && catalogArt(pack,row.id);
      if (src) {
        const icon=node(doc,"img");
        icon.alt="";icon.width=28;icon.height=28;icon.loading="lazy";icon.src=src;
        open.prepend(icon);
      }
      open.id=`${list.id}-${index}`;
      open.setAttribute("role","option");
      open.setAttribute("aria-selected","false");
      titles.push(open);
      open.addEventListener("focus",()=>selectRow(index));
      const bRank=library && filter.mode!=="all"?spellRank(row.contentId,ctx.book,ctx.level):31;
      const badge=bRank<=30?` · #${bRank}`:"";
      const sourceLabel=row.pack??row.parentName??(row.source==="token"?say("当前地图","Active scene"):say("世界","World"));
      const bindings=row.bindings?.filter(b=>!filter.book || b.book===filter.book).map(b=>`${tr(b.book)} ${b.level}`).join(" / ");
      const prereq=facts!==undefined && row.contentId?requirement(row.contentId,facts):undefined;
      if (prereq?.missing.length || prereq?.manual.length) li.classList.add("reborn-unqualified");
      const metadata=node(doc,"small",[`${kindName(row.group??row.type)}${badge}`,sourceLabel,row.tier,bindings,
        row.challengeRating===undefined?"":`CR ${row.challengeRating}`,row.reason,
        ...(prereq?.missing??[]),...(prereq?.manual??[]),authority(row)]
        .filter(Boolean).join(" · "));
      const controls=node(doc,"div");
      controls.className="reborn-quick-actions";
      const spell=row.type==="spell" && family(row.contentId??"");
      if (spell && (spell.mode==="monster" || spell.mode==="ally") && !quickBlocked(row))
        controls.append(action(doc,"deploy",say("召唤部署申请","Summon deployment request"),()=>openSummons(row,context().actor)));
      if (row.stock && !quickBlocked(row)) controls.append(action(doc,"purchase",say("购买草稿","Purchase draft"),()=>purchaseDraft(row,context().actor)));
      controls.append(action(doc,"chat",say("发聊天","Send to chat"),()=>shareQuick(row,context().actor)));
      if (!row.parentId && !row.stock && !row.unidentified && itemTypes.some(type=>type===row.type))
        acquisition(controls,row,context);
      li.draggable=!row.unidentified && !quickBlocked(row);
      if (li.draggable) li.addEventListener("dragstart",event=>beginQuickDrag(event,row,context().actor));
      li.append(open,metadata,controls);
      return li;
    }));
    if (found.length) selectRow(Math.max(0,found.findIndex(row=>row.uuid===keep)));
  };
  function showPage(index:number,keep="") {
    const pages=Math.max(1,Math.ceil(libraryRows.length/pageSize));
    page=Math.min(pages-1,Math.max(0,index));
    filter.page=page;
    pager.hidden=pages===1;
    previous.disabled=page===0;next.disabled=page+1===pages;
    const result=libraryRows.slice(page*pageSize,(page+1)*pageSize);
    draw(result,result.length?
      say(`${libraryRows.length} 条 · ${page+1}/${pages} 页`,`${libraryRows.length} results · page ${page+1}/${pages}`):
      say("无匹配条目","No matching results"),keep,libraryFacts);
    list.scrollTop=0;
  }
  async function find(controller:AbortController,keep:string) {
    try {
      if (game.user!==viewer || actor && !searchable(actor)) {close();return;}
      const acting=targets();
      const limit=quickLimit(game.settings.get(scope,"searchLimit"));
      const {args,mode,market,compatible,gear}=quickFilters(filter,library);
      if (mode==="circle") args.level??=classLevel(acting,args.book);
      tip.textContent=explicit && !acting?say("仅浏览。要添加条目，请先选择操作角色。","Browse only. Select an acting character before adding items."):library?(mode==="all"?
        say("按环级及英文原名排序；未选职业时取最低环级。","Sorted by circle and English name. With no class selected, the lowest circle applies."):
        say("热门榜仅供参考；加书不改变准备和消耗。","Favorites are suggestions. Adding never prepares or spends a spell.")):
        say("↑ ↓ 选择，回车打开；按结果类型可拖放或申请。","↑ ↓ select, Enter opens; drop or request according to result type.");
      if (mode==="circle" && args.level===undefined) {
        draw([],say("请选择环级后查看本环热门。","Select a circle to see its favorites."));
        return;
      }
      args.limit=library?1000:limit;
      let found:readonly QuickHit[];
      if (market && !compatible) found=[];
      else {
        const [catalog,virtual]=await Promise.all([
          searchCatalog(filter.q,args,{signal:controller.signal,inventory:!library,stockOnly:market,
            labels:true,ranked:mode!=="all",rankNames:!library && !market}),
          market?marketMatches(filter.q,acting,limit,controller.signal,gear):[]
        ]);
        found=market?[...catalog,...virtual].sort(catalogOrder):catalog;
      }
      if (signal.aborted || controller.signal.aborted || game.user!==viewer) return;
      const facts=actor && usable(actor)?prereqContext(actor):undefined;
      const qualifiedRows=filter.qualified && facts!==undefined?found.filter(row=>{
        if (quickBlocked(row)) return false;
        if (!row.contentId) return true;
        const result=requirement(row.contentId,facts);
        return !result.missing.length && !result.manual.length;
      }):found;
      if (library) {
        const ordered=orderLibrary(qualifiedRows,args.book,args.level,mode);
        libraryRows=mode==="popular"?ordered.slice(0,pageSize):ordered;
        libraryFacts=facts;
        showPage(page,keep);
        return;
      }
      const visible=qualifiedRows.slice(0,limit);
      const summary=visible.length?say(`预选 ${visible.length} 条`,`${visible.length} results`):
        market && !acting?say("选择购货角色以显示虚拟商店。","Choose a buyer to include virtual shops."):
          say("无匹配条目","No matching results");
      draw(visible,summary,keep,facts);
    } catch (error) {
      if (signal.aborted || controller.signal.aborted) return;
      draw([],say("检索暂不可用。","Search temporarily unavailable."));
      console.warn("PF1 Reborn | Catalog search",error);
    }
  }
  function refresh(delay=0) {
    const keep=rows[selected]?.uuid;
    work?.abort();clearTimeout(timer);
    const controller=new AbortController();
    work=controller;
    pager.hidden=true;
    libraryRows=[];
    draw([],say("检索中…","Searching…"));
    if (delay) timer=setTimeout(()=>void find(controller,keep??""),delay);
    else void find(controller,keep??"");
  }
  const read=(reset=true)=>{
    if (reset) page=filter.page=0;
    filter.q=q.value;
    filter.kind=kind.value as Filter["kind"];
    filter.source=source.value as Source;
    filter.book=isBook(book.value)?book.value:"";
    filter.level=level.value;
    filter.mode=mode.value as Mode;
    filter.actor=target.value;
    filter.qualified=qualified.checked;
    const state=quickFilters(filter,library);
    book.disabled=!state.spell;level.disabled=!state.spell || state.mode==="popular";
    filter.book=book.value=state.book??"";
    filter.level=level.value=state.level?.toString()??"";
    filter.mode=state.mode;
    mode.value=state.mode;
  };
  for (const el of [kind,source,target,book,level,mode,qualified]) el.addEventListener("change",()=>{read();refresh();},{signal});
  q.addEventListener("compositionstart",()=>{
    composing=true;work?.abort();clearTimeout(timer);
  },{signal});
  q.addEventListener("compositionend",()=>{composing=false;read();refresh(70);},{signal});
  q.addEventListener("input",event=>{
    if (composing || (event as InputEvent).isComposing) return;
    read();refresh(70);
  },{signal});
  root.addEventListener("keydown",event=>{
    if (composition(event) || composing || event.target!==q && !titles.some(el=>el===event.target)) return;
    if (event.key==="ArrowDown" || event.key==="ArrowUp") {
      event.preventDefault();event.stopPropagation();selectRow(selected+(event.key==="ArrowDown"?1:-1),true);q.focus();
    } else if (event.key==="Enter" && event.target===q) {
      event.preventDefault();event.stopPropagation();titles[selected]?.click();
    }
  },{signal});
  const hooks=Hooks as unknown as {on(name:string,fn:(...args:unknown[])=>void):number;off(name:string,id:number):void};
  const update=()=>{
    if (signal.aborted) return;
    if (composing) {work?.abort();draw([],"");}
    else refresh(70);
  };
  const events=["updateUser","createActor","updateActor","deleteActor","createItem","updateItem","deleteItem","createToken",
    "updateToken","deleteToken","canvasReady","canvasTearDown","updateCompendium","deleteCompendium","createCompendium",
    "createSetting","updateSetting","deleteSetting"];
  const registered=events.map(name=>[name,hooks.on(name,(arg)=>{
    const key=arg && typeof arg==="object"?Reflect.get(arg,"key"):undefined;
    if (name.endsWith("Setting") && typeof key==="string" && !key.startsWith(`${scope}.`) &&
        key!=="core.compendiumConfiguration" && key!=="core.moduleConfiguration") return;
    update();
  })] as const);
  watchContentPacks(update,signal);
  signal.addEventListener("abort",()=>{
    work?.abort();clearTimeout(timer);
    for (const [name,id] of registered) hooks.off(name,id);
  },{once:true});
  targets();read(false);refresh();
  return ()=>{q.focus();q.select();};
}
