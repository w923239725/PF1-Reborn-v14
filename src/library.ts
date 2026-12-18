import { checkGM, report, scope } from "./lab/authority";
import { turnWrite } from "./lab/turn";
import { chooseLanguage, translate } from "./content/translator";
import { catalogByDoc, catalogById } from "./content/catalog";
import { gearDescription } from "./content/crb2/gear";
import { bilingualName, displayLabel, growthLabel, itemView, matchesName, names as entryNames, searchNames } from "./content/view";
import { confirmedHP, fingerprint, inspectSource, mapSource } from "./legacy/import";
import { byDoc, byId } from "./spells/catalog";
import { button, confirm, esc, input, text, tr } from "./spells/display";
import type { Book } from "./spells/schema";
import { configure } from "./spells/configure";
import { featLevel } from "./character/craft-feats";
import { label } from "./character/actor";
import { decision, type Status } from "./governance/policy";
import { extension, listed, managedPack, packEntry } from "./governance/registry";
import { language } from "./content/locale";
import { actorLocale, refreshActorLocales, sealedLocaleItem } from "./content/actor-locale";
import { bindQuickSearch, trackQuickCard } from "./content/quick-key";
import { catalogOrder, itemGroup, spellRank, type IndexData, type OrderRow } from "./content/ordering";

const readable = (p?: LabPack) => p?.visible && p.testUserPermission(game.user, "OBSERVER");

// 14.360 omits "hidden" from PrototypeToken. Missing index data alone is not permission.
export function publicTemplate(a:foundry.documents.Actor) {
  const proto=a.prototypeToken;
  return a.type!=="hazard" && a.system.secret===false && !a.system.bond && !a.system.masterLink && (proto?.hidden===false ||
    proto?.hidden===undefined && proto?.schema?.has("hidden")===false) && searchable(a);
}

export function searchable(actor:foundry.documents.Actor,seen=new Set<string>()):boolean {
  if (!actor.visible || !actor.testUserPermission(game.user,"OBSERVER")) return false;
  if (actor.type==="hazard") return !!game.user.isGM && game.user.role===CONST.USER_ROLES.GAMEMASTER &&
    game.settings.get(scope,"labGM")===game.user.id;
  if (game.user.isGM) return true;
  return disclosed(actor,game.user,seen);
}

export function disclosed(actor:foundry.documents.Actor,user:LabUser,seen=new Set<string>()):boolean {
  if (!actor.testUserPermission(user,"OBSERVER")) return false;
  if (actor.type==="hazard" || actor.system.secret || actor.prototypeToken?.hidden || seen.has(actor.id)) return false;
  seen.add(actor.id);
  const link=actor.system.masterLink??actor.system.bond;
  if (link) {
    const master = game.actors.get(link.master);
    if (!master || !disclosed(master,user,seen)) return false;
  }
  for (const scene of game.scenes) {
    for (const token of scene.tokens) if (token.actorId===actor.id && token.hidden) return false;
  }
  for (const combat of game.combats) {
    for (const p of combat.combatants ?? combat.turns) {
      if (p.hidden && (p.actorId===actor.id || p.actor?.id===actor.id || p.token?.actorId===actor.id)) return false;
    }
  }
  return true;
}

export async function search(query: string, book?: string, level?:number, ranked=false) {
  const matchText=searchNames(query);
  let match:ReturnType<typeof matchesName>|undefined;
  const matches = (name: string) => matchText([name]);
  const matchesEntry=(entry:Parameters<typeof entryNames>[0])=>(match??=matchesName(query))(entry);
  function itemMatch(item:foundry.documents.Item) {
    if (sealedLocaleItem(item)) {
      const view=itemView(item);
      return matches(view.name)?view:undefined;
    }
    const e=catalogById.get(item.system?.contentId??"");
    if (e && e.type===item.type && e.type!=="skill" && !matches(item.name) && !matchesEntry(e)) return;
    const view=itemView(item);
    if (matchText([item.name,view.name,...view.aliases])) return view;
  }
  const spellsOnly=!!book || level!==undefined || ranked;
  const check=decision();
  type Result=Status & { name: string; open: () => Promise<unknown>; rank?: number };
  const rows:{row:Result;order:OrderRow}[]=[];
  const sorted=()=>rows.sort((a,b)=>(ranked?(a.row.rank??31)-(b.row.rank??31):0) ||
    catalogOrder(a.order,b.order,book)).map(({row})=>row);
  function itemOrder(type:string,name:string,system?:IndexData,entry=catalogById.get(system?.contentId??""),
    ext=extension(system?.contentId??"")):OrderRow {
    const source=ext??entry;
    const category=ext?(ext.classOption??ext.archetype)?.classId:entry && "category" in entry?entry.category:undefined;
    const spell=entry?.type==="spell"?entry:source?.type==="spell"?source:undefined;
    const bindings=spell?.bindings?.filter(b=>
      (!book || b.book===book) && (level===undefined || level===b.level) && (!ranked || ("rank" in b && !!b.rank)));
    return {type,name:source?.en.name??name,category,bindings,
      group:itemGroup(type,system,ext,source?.type==="gear"?source.subtype:undefined,category)};
  }
  for (const pack of game.packs) {
    if (!readable(pack) || !["Actor", "Item"].includes(pack.documentName)) continue;
    const core = pack.collection === `${scope}.spells` || pack.collection===`${scope}.sizes`;
    const managed=managedPack(pack.collection);
    if (spellsOnly && !core && !managed) continue;
    // v14 Document.getUserLevel delegates compendium ownership to the pack.
    let index;
    try { index = await pack.getIndex(pack.documentName==="Actor" ?
      {fields:["system.secret","prototypeToken.hidden","system.bond.master","system.masterLink.master","system.creature"]} :
      {fields:["type","system.identified","system.seal","system.contentId","system.sourceBook","system.sourcePack","system.sourcePage",
        "system.featureKind","system.kind","system.product.recipe.kind"]}); }
    catch (error) {
      console.warn("PF1 Reborn | Unavailable index",pack.collection,error);
      ui.notifications.warn(tr("indexError"));
      continue;
    }
    if (!readable(pack)) continue;
    for (const item of index) {
      if (pack.documentName==="Actor" && item.type==="hazard" && (!game.user.isGM ||
          game.user.role!==CONST.USER_ROLES.GAMEMASTER || game.settings.get(scope,"labGM")!==game.user.id)) continue;
      if (item.system && (item.system.identified===false || Reflect.get(item.system,"seal"))) continue;
      const external=packEntry(pack.collection,item._id);
      let identity=pack.documentName==="Actor"?item.system?.creature:item.system;
      let challengeRating=item.system?.creature?.challengeRating;
      if (managed && !external) continue;
      const s = core || external?.type==="spell" ? byDoc.get(item._id) : undefined;
      const binding = spellsOnly?s?.bindings.find(b=>(!book || b.book===book) &&
        (level===undefined || b.level===level) && (!ranked || b.rank)):undefined;
      if (spellsOnly && !binding) continue;
      const rank=ranked && s?spellRank(s.id,book,level):undefined;
      const entry=core || pack.collection===`${scope}.content`?catalogByDoc.get(item._id):undefined;
      const overlay=pack.documentName==="Actor"?actorLocale(pack.collection,item._id):undefined;
      const translated=overlay?.displayName??overlay?.name;
      if (!(translated && matches(translated)) && (entry?!matchesEntry(entry):external?
        !matchText([external.en.name,external.cn.name,external.contentId]):!matches(item.name))) continue;
      if (pack.documentName==="Actor" && (!game.user.isGM || !identity)) {
        if (!game.user.isGM && (item.system?.secret || item.prototypeToken?.hidden || item.system?.bond?.master ||
            item.system?.masterLink?.master) || !readable(pack)) continue;
        const document=await pack.getDocument(item._id);
        if (!document || !("prototypeToken" in document) || !readable(pack) ||
            !(game.user.isGM?searchable(document):publicTemplate(document))) continue;
        identity=document.system.creature??undefined;
        challengeRating=document.system.creature?.challengeRating;
      }
      if (!listed(pack.collection,item._id,identity,check)) continue;
      const title=translated??(entry?[...new Set([displayLabel(entry),displayLabel(entry,"cn"),entry.en.name])].join(" / "):
        external?(language()==="cn"?`${external.cn.name} / ${external.en.name}`:`${external.en.name} / ${external.cn.name}`):item.name);
      const bindings=s && (ranked?text(s).bindings:s.bindings.map(b=>`${tr(b.book)} ${b.level}`).join(" · "));
      const name = s ? `${rank ? `#${rank} ` : ""}${s.tier} · ${title} · ${bindings}` :
        `${pack.collection} · ${entry?.type==="feat"?entry.tier+" · ":""}${title}`;
      const type=item.type??entry?.type??external?.type??pack.documentName;
      const order=pack.documentName==="Actor"?{type,name:external?.en.name??item.name,challengeRating}:
        itemOrder(type,item.name,item.system,entry,external);
      rows.push({order,row:{ name, rank,...check(entry??external??identity??{}),open: async () => {
        if (external && packEntry(pack.collection,item._id)!==external) throw new Error("Content removed");
        if (!readable(pack)) throw new Error("Permission changed");
        const doc = await pack.getDocument(item._id);
        if (!doc?.visible || !readable(pack) || !doc.testUserPermission(game.user,"OBSERVER") ||
            !("prototypeToken" in doc) && sealedLocaleItem(doc) ||
            (!game.user.isGM && pack.documentName==="Actor" && (!("prototypeToken" in doc) ||
              !publicTemplate(doc)))) throw new Error("Unavailable");
        await doc.sheet.render({force:true});
      } }});
    }
  }
  if (spellsOnly) return sorted();
  for (const actor of game.actors) {
    if (!searchable(actor)) continue;
    const open = async () => {
      if (game.actors.get(actor.id)!==actor || !searchable(actor)) throw new Error("Permission changed");
      await actor.sheet.render({force:true});
    };
    if (matches(actor.name)) rows.push({order:{type:actor.type,name:actor.name,challengeRating:actor.system?.creature?.challengeRating},
      row:{name:`${tr("world")} · ${actor.name}`,...check(actor.system?.creature??{}),open}});
    if (!actor.isOwner) continue;
    for (const step of actor.system.build?.steps ?? []) for (const feat of step.feats) {
      const alias=Object.hasOwn(featLevel,feat) ? label(`craftAlias.${feat}`) : label(`alias.${feat}`);
      const e=catalogById.get(feat);
      const names=e?.type==="feat"?entryNames(e):[feat];
      if ([...names,label(feat),alias,feat.replace(/[A-Z]/g,ch=>" "+ch)].some(matches)) {
        rows.push({order:itemOrder("feat",feat,undefined,e,extension(feat)),
          row:{name:`${actor.name} · ${growthLabel(feat)}`,...check({contentId:feat}),open}});
      }
    }
    for (const item of actor.items) {
      if (!item.visible || !item.testUserPermission(game.user,"OBSERVER")) continue;
      const view=itemMatch(item);
      if (view) {
        const system=sealedLocaleItem(item)?undefined:item.system;
        rows.push({order:itemOrder(item.type,view.name,system),
          row:{name:`${actor.name} · ${view.name}`,...check(system??{}),open}});
      }
    }
  }
  for (const doc of game.items) {
    if (!doc.visible || !doc.testUserPermission(game.user,"OBSERVER")) continue;
    const view=itemMatch(doc);
    if (!view) continue;
    const system=sealedLocaleItem(doc)?undefined:doc.system;
    rows.push({order:itemOrder(doc.type,view.name,system),
      row:{name: `${tr("world")} · ${view.name}`,...check(system??{}), open: async () => {
      if (!doc.visible || !doc.testUserPermission(game.user,"OBSERVER")) throw new Error("Permission changed");
      if (sealedLocaleItem(doc)) return confirm(itemView(doc).name,itemView(doc).description);
      await doc.sheet.render({ force:true });
    } }});
  }
  return sorted();
}

export async function openLibrarySearch(actor?:foundry.documents.Actor,preset?:Parameters<typeof import("./content/quick").openQuickSearch>[1]) {
  const {openQuickSearch}=await import("./content/quick");
  return openQuickSearch(actor?.type==="character"?actor:undefined,preset);
}

export async function renderLibraryDetail(root:HTMLElement,item:foundry.documents.Item,
  context?:{actor?:foundry.documents.Actor;book?:Book;level?:number}) {
  const {renderQuickDetail}=await import("./content/quick");
  return renderQuickDetail(root,item,context);
}

export async function redrawLibrarySearch() {
  const {redrawQuickSearch}=await import("./content/quick");
  await redrawQuickSearch();
}

const paste = () => `<label>${tr("paste")}<textarea name="json" rows="6" required></textarea></label>`;

async function migrate() {
  checkGM();
  const data = await input(tr("import"), `${paste()}<label>${tr("origin")}<input name="world" required></label>
    <label>${tr("current")}<input type="number" name="value" required></label>
    <label>${tr("maximum")}<input type="number" name="max" min="1" required></label>`);
  if (!data) return;
  const raw = JSON.parse(String(data.json));
  const source = inspectSource(raw,String(data.world).trim());
  const mapped = mapSource(source, confirmedHP(data.value), confirmedHP(data.max));
  const digest = await fingerprint(JSON.stringify([raw,mapped]));
  const id = (await fingerprint(source.key)).slice(0,16);
  const report = `${source.name} · ${source.key}\nHP ${mapped.system.hp.value}/${mapped.system.hp.max} · ${tr("temp")} ${source.temp} · ${tr("speed")} ${source.speed ?? "—"}\n` +
    `${tr("offset")} ${source.offset} · ${tr("nonlethal")} ${source.nonlethal}\n${tr("skipped")} ${source.items} · ${source.classes.join(", ")}\n${tr("review")}`;
  const existing = () => [...game.actors].find(a => a.id === id || a.getFlag(scope,"origin.key") === source.key);
  const prior = existing();
  if (prior) {
    const hp = prior.system.hp;
    const same = prior.getFlag(scope,"origin.digest") === digest && prior.name === mapped.name &&
      hp.value === mapped.system.hp.value && hp.max === mapped.system.hp.max && hp.temp === source.temp &&
      prior.system.speed === source.speed;
    await confirm(tr(same ? "duplicate" : "conflict"), `${report}\n${tr("unchanged")} · ${prior.name} · HP ${hp.value}/${hp.max}`);
    return;
  }
  const clash = [...game.actors].some(a => a.name === mapped.name);
  if (!await confirm(tr("import"), `${report}\n${clash ? tr("sameName") : ""}`)) return;
  await turnWrite(async () => {
    checkGM();
    if (existing()) throw new Error("Duplicate import");
    const actor = await foundry.documents.Actor.create({ ...mapped, _id:id,
      flags:{ [scope]:{origin:{key:source.key,digest,report}} } }, { keepId:true });
    if (!actor || actor.id !== id || existing() !== actor || actor.system.hp.value !== mapped.system.hp.value ||
        actor.system.hp.max !== mapped.system.hp.max || actor.system.hp.temp !== source.temp) throw new Error("Import mismatch");
    await actor.sheet.render({force:true});
  });
}

export function initLibrary() {
  bindQuickSearch(()=>void openLibrarySearch().catch(report));
  const refresh=()=>{
    if (!game.ready) return;
    refreshActorLocales();
    void redrawLibrarySearch().catch(report);
    for (const a of game.actors) if (a.isOwner) a.render(false);
  };
  game.settings.register(scope,"searchLimit",{type:Number,scope:"client",config:true,default:10,
    range:{min:5,max:30,step:1},name:game.i18n.lang==="cn"?"全局检索条数":"Global search results",
    onChange:()=>{if (game.ready) void redrawLibrarySearch().catch(report);}});
  game.settings.register(scope,"locales",{name:"Reborn.Magic.translate",scope:"world",config:false,type:Object,default:{},onChange:refresh});
  game.settings.register(scope,"contentLanguage",{name:"Reborn.Magic.language",scope:"client",config:false,type:String,default:"",onChange:refresh});
  game.settings.register(scope,"translations",{name:"Reborn.Magic.translate",scope:"world",config:false,type:Object,default:{},onChange:refresh});
  for (const hook of ["renderActorDirectory","renderItemDirectory","renderCompendiumDirectory"] as const) {
    Hooks.on(hook, (_,html) => {
      const parent = html.querySelector<HTMLElement>(".directory-header") ?? html;
      if (parent.querySelector("[data-reborn=search]")) return;
      button(parent,"search",()=>openLibrarySearch());
      if (hook==="renderCompendiumDirectory") button(parent,"language",chooseLanguage);
      if (!game.user.isGM || game.settings.get(scope,"labGM") !== game.user.id) return;
      if (hook === "renderActorDirectory") button(parent,"import",migrate);
      if (hook === "renderCompendiumDirectory") button(parent,"translate",translate);
    });
  }
  Hooks.on("renderCreatureSheet", ({actor},html) => {
    const parent = html.querySelector<HTMLElement>(".reborn-card");
    if (!parent) return;
    trackQuickCard(parent,actor);
    if (parent.querySelector("[data-reborn=search]")) return;
    button(parent,"search",()=>openLibrarySearch(actor));
    if (actor.isOwner) button(parent,"book",() => configure(actor));
    const origin = actor.getFlag(scope,"origin.report");
    if (game.user.isGM && typeof origin === "string") button(parent,"report",() => confirm(tr("report"),origin));
  });
  for (const hook of ["renderGearSheet","renderSpellSheet"] as const) Hooks.on(hook,({item},html)=>{
    const root=html.querySelector<HTMLElement>(".reborn-card");
    if (sealedLocaleItem(item)) {
      root?.querySelector("[data-reborn-library-detail]")?.remove();
      html.querySelector("[data-translated]")?.remove();
      const view=itemView(item);
      for (const [selector,value] of [["[data-spell-name]",view.name],["[data-spell-summary]",view.description],["[data-spell-bindings]",""]]) {
        const field=html.querySelector(selector);
        if (field) field.textContent=value;
      }
      return;
    }
    if (game.ready && root && !item.parent && typeof item.uuid==="string" && (hook==="renderSpellSheet" || item.type==="gear"))
      void renderLibraryDetail(root,item).catch(report);
    if (item.type!=="spell") {
      const e=catalogById.get(item.system.contentId??"");
      const external=extension(item.system.contentId??"");
      // V14 emits both the concrete sheet hook and the inherited GearSheet hook.
      if ((e??external)?.type!==item.type || !item.visible || !item.testUserPermission(game.user,"OBSERVER") ||
          html.querySelector("[data-translated]")) return;
      const view=itemView(item);
      const panel=html.ownerDocument.createElement("div");
      panel.dataset.translated=item.system.contentId;
      panel.textContent=`${view.name} · ${view.description}`;
      if (!e) {
        html.querySelector(".reborn-card")?.prepend(panel);
        return;
      }
      const zh=game.i18n.lang==="cn";
      if (e.type==="gear") {
        const facts=html.ownerDocument.createElement("div");
        facts.textContent=gearDescription(e,zh,item.system);
        panel.prepend(facts);
      }
      if (e.type==="feat") {
        const tier=zh?{L1:"自动推导",L2:"配合相应操作",L3:"仅记录，手动应用",L4:"GM 裁决"}:
          {L1:"Automatic",L2:"Assisted",L3:"Record only · manual",L4:"GM adjudication"};
        panel.prepend(`${e.tier} · ${tier[e.tier]} · `);
      }
      if (e.type==="class" && e.features.length) {
        const details=html.ownerDocument.createElement("details");
        const summary=html.ownerDocument.createElement("summary");
        summary.textContent=zh?"1–20 级基础职业特性":"Base class features · 1–20";
        details.append(summary);
        for (const f of e.features) {
          const line=html.ownerDocument.createElement("div");
          line.textContent=`${f.level} · ${zh?f.cn:f.en}`;
          details.append(line);
        }
        panel.append(details);
      }
      html.querySelector(".reborn-card")?.prepend(panel);
      return;
    }
    const s = byId.get(item.system.contentId ?? "");
    if (!s) return;
    const view=itemView(item);
    const name = html.querySelector("[data-spell-name]");
    const summary = html.querySelector("[data-spell-summary]");
    const bindings = html.querySelector("[data-spell-bindings]");
    const entry=catalogById.get(s.id),detail=bilingualName(entry?displayLabel(entry,"cn"):s.cn,s.name);
    const native=[s.name,s.cn,s.legacyName,entry?.en.name,entry?.cn.name].includes(item.name);
    if (name) name.textContent = `${s.tier} · ${!item.parent && native?detail:view.name}`;
    if (summary) summary.textContent = view.description;
    if (bindings) bindings.textContent = `${s.source} · ${text(s).bindings} · ${tr(s.tier)}`;
  });
}
