import { stamp, type Actor } from "../character/actor";
import { coins, type Wallet } from "../character/rules";
import { gear } from "../character/sheet";
import { itemView, readableItem } from "../content/view";
import { divide, transferMenu } from "../economy/panel";
import { requireDirector, scope } from "../lab/authority";
import { LabError } from "../lab/settlement";
import { disclosed, searchable } from "../library";
import { applyAppearance } from "../sdk/skin";
import { appearance } from "../qol/appearance";
import { byId } from "../spells/catalog";
import { text as spellText } from "../spells/display";
import { bindRegion, openCalculator, readHazard, saveHazard, triggerHazard, undoHazard } from "./hazard";
import { saveWallet } from "./loot";
import { availableBox, retire, sweep, urgent } from "../quarter/panel";
import { attempt, canAttempt } from "../qol/identify";
import { hazardSchema, type Hazard } from "./types";

const { api, apps, sheets } = foundry.applications;
const say = (zh:string,en:string) => /^(cn|zh)([-_]|$)/i.test(game.i18n.lang) ? zh : en;

class CoreActorSheet extends api.HandlebarsApplicationMixin(sheets.ActorSheetV2) {
  static override DEFAULT_OPTIONS = {
    tag: "div",
    form: { submitOnChange: false, closeOnSubmit: false },
    window: { resizable: true },
    position: { width: 460, height: 630 }
  };

  static override PARTS = {
    body: { template: `systems/${scope}/templates/core-actor.hbs` }
  };

  get title() { return say("PF1 Reborn · 危害与战利品", "PF1 Reborn · Hazards & Loot"); }
}

type Sheet = foundry.applications.sheets.ActorSheetV2 & {
  isEditable?:boolean;
  close(options:{animate:false}):Promise<unknown>;
};
type Mode = "hidden" | "director-only" | "read" | "edit" | "trade";
type View = {
  sheet:Sheet; actor:Actor; root:HTMLElement; worldActor:boolean; mode?:Mode; revision:number;
  binding?:Hazard["region"];
};
type Item = foundry.documents.Item;
type Control = HTMLInputElement | HTMLSelectElement;
const views = new Map<Sheet,View>();
const busy = new WeakSet<Actor>();
const outOfCombat = () => !Array.from(game.combats).some(combat => combat.started);
const editable = (mode:Mode) => mode==="edit" || mode==="trade";
const lootWallet = (a:Actor) => a.system.venue==="loot" && !a.hasPlayerOwner;

function modeOf({sheet,actor:a,worldActor}:View):Mode {
  if (!game.ready || sheet.actor!==a || (a.type!=="hazard" && a.type!=="loot") ||
      worldActor && game.actors.get(a.id)!==a ||
      a.isToken && (!a.token || a.token.parent?.tokens.get(a.token.id)!==a.token) ||
      !searchable(a) || !game.user.isGM && a.token?.hidden) return "hidden";
  let director = false;
  try { requireDirector(); director = true; } catch { /* Leave visible loot read-only. */ }
  if (a.type==="hazard" && !director) return "director-only";
  if (a.type==="hazard" && !a.isOwner) return "hidden";
  if (!director || !worldActor || a.isToken || !a.isOwner || sheet.isEditable===false ||
      a.type==="hazard" && (a.hasPlayerOwner || !a.system.secret) ||
      a.type==="loot" && a.system.venue==="market") return "read";
  return a.type==="loot" && game.settings.get(scope,"economy") && !game.settings.get(scope,"externalTrade") ? "trade" : "edit";
}

function node<K extends keyof HTMLElementTagNameMap>(parent:HTMLElement,tag:K,text?:string) {
  const el = parent.ownerDocument.createElement(tag);
  if (text!==undefined) el.textContent = text;
  parent.append(el);
  return el;
}

function section(parent:HTMLElement,key:string,title:string) {
  const el = node(parent,"section");
  el.dataset.coreSection = key;
  node(el,"h3",title);
  return el;
}

function line(parent:HTMLElement,tag:"p"|"small",text:string) {
  const el = node(parent,tag,text);
  el.className = "reborn-core-note";
  return el;
}

function grid(parent:HTMLElement,disabled=false) {
  const el = node(parent,"fieldset");
  el.className = "reborn-core-fields";
  el.disabled = disabled;
  return el;
}

function actions(parent:HTMLElement) {
  const el = node(parent,"div");
  el.className = "reborn-core-actions";
  return el;
}

function field<K extends "input"|"select">(parent:HTMLElement,key:string,title:string,tag:K) {
  const label = node(parent,"label");
  node(label,"span",title);
  const el = node(label,tag);
  el.dataset.coreField = key;
  return el;
}

function number(parent:HTMLElement,key:string,title:string,value:number|null,min:number,max:number,step="1") {
  const el = field(parent,key,title,"input");
  Object.assign(el,{type:"number",min:String(min),max:String(max),step,required:value!==null,value:value===null?"":String(value)});
  return el;
}

function action(view:View,parent:HTMLElement,key:string,title:string,run:()=>unknown,
  options:{write?:boolean;trade?:boolean;redraw?:boolean;combat?:boolean}={}) {
  const el = node(parent,"button",title);
  el.type = "button";
  el.dataset.coreAction = key;
  if (options.combat) {
    el.disabled = !outOfCombat();
    el.title = say("仅可在战斗之外撤销。","Undo is only available outside combat.");
  }
  el.addEventListener("click",async()=>{
    if (el.disabled || busy.has(view.actor) || !sync(view) || !view.root.contains(el)) return;
    if (options.write && !editable(view.mode ?? "hidden") || options.trade && view.mode!=="trade" ||
        options.combat && !outOfCombat()) return;
    busy.add(view.actor);
    el.disabled = true;
    let redraw = false;
    try { redraw = await run()!==false && options.redraw===true; }
    catch (error) {
      if (sync(view)) {
        const key = error instanceof LabError && error.code!=="Invalid" ? `Reborn.Lab.${error.code}` : "";
        const msg = key && game.i18n.localize(key);
        ui.notifications.error(msg && msg!==key ? msg : say("操作未完成，请核对输入或权限。","Action not completed. Check the input or permissions."));
      }
    } finally {
      busy.delete(view.actor);
      if (view.root.contains(el)) el.disabled = false;
      const live = views.get(view.sheet);
      if (live?.actor===view.actor) sync(live,live===view && redraw);
    }
  });
  return el;
}

const hazardLabels = {
  cr: ["挑战等级 (CR)","Challenge rating (CR)"], perception: ["察觉 DC","Perception DC"], disable: ["解除装置 DC","Disable Device DC"],
  trigger: ["触发方式","Trigger mode"], reset: ["重置方式","Reset mode"], disabled: ["已停用","Disabled"],
  attack: ["攻击加值（留空不攻击）","Attack bonus (blank: no attack)"], touch: ["接触攻击","Touch attack"],
  save: ["豁免类型","Save type"], dc: ["豁免 DC","Save DC"], half: ["豁免成功减半","Half damage on save"],
  count: ["伤害骰数","Damage dice"], faces: ["骰面数","Die faces"], flat: ["固定伤害","Flat damage"], damage: ["伤害类型","Damage type"],
  spell: ["法术 ID","Spell ID"], cl: ["施法者等级 (CL)","Caster level (CL)"], sr: ["允许法术抗力","Allows spell resistance"],
  region: ["绑定区域","Bound region"]
} as const satisfies Record<keyof Hazard,readonly [string,string]>;

const hazardLabel = (key:keyof Hazard) => {
  const [zh,en] = hazardLabels[key];
  return say(zh,en);
};
const optionLabels:Record<string,readonly [string,string]> = {
  entry:["进入区域","Region entry"], manual:["手动","Manual"], auto:["自动","Automatic"], none:["无","None"],
  fort:["强韧","Fortitude"], ref:["反射","Reflex"], will:["意志","Will"],
  physical:["物理","Physical"], untyped:["无类型","Untyped"], force:["力场","Force"],
  acid:["强酸","Acid"], cold:["寒冷","Cold"], electricity:["电击","Electricity"], fire:["火焰","Fire"], sonic:["音波","Sonic"]
};

function regionLabel(binding:Hazard["region"]) {
  if (!binding) return say("未绑定","Not bound");
  const scene = game.scenes.get(binding.scene);
  const region = scene?.testUserPermission(game.user,"OBSERVER") ? scene.regions.get(binding.id) : undefined;
  return scene && region && !region.hidden ? `${scene.name} · ${region.name}` : say("绑定区域不可见或已失效","Bound region is hidden or no longer available");
}

function updateRegionLabel(view:View) {
  const region = view.root.querySelector('[data-core-field="region"]');
  if (region && view.binding!==undefined) region.textContent = `${hazardLabel("region")}: ${regionLabel(view.binding)}`;
}

function hazardEditor(view:View,panel:HTMLElement,h:Hazard,expected?:string) {
  const a = view.actor;
  const fields = grid(panel,expected===undefined);
  const input = (key:keyof Hazard,min:number,max:number,step?:string) =>
    number(fields,key,hazardLabel(key),h[key] as number|null,min,max,step);
  const check = (key:"disabled"|"touch"|"half"|"sr") => {
    const el = field(fields,key,hazardLabel(key),"input");
    el.type = "checkbox";
    el.checked = h[key];
    return el;
  };
  const select = (key:"trigger"|"reset"|"save"|"damage") => {
    const el = field(fields,key,hazardLabel(key),"select");
    for (const value of hazardSchema.shape[key].options) {
      const option = node(el,"option",say(...optionLabels[value]));
      option.value = value;
    }
    el.value = h[key];
    return el;
  };
  const inputs = {
    cr:input("cr",0,100,"any"), perception:input("perception",1,99), disable:input("disable",1,99),
    trigger:select("trigger"), reset:select("reset"), disabled:check("disabled"),
    attack:input("attack",-100,100), touch:check("touch"), save:select("save"), dc:input("dc",1,99), half:check("half"),
    count:input("count",0,40), faces:input("faces",2,100), flat:input("flat",0,10000), damage:select("damage"),
    spell:field(fields,"spell",hazardLabel("spell"),"input"), cl:input("cl",1,20), sr:check("sr")
  };
  inputs.attack.required = false;
  Object.assign(inputs.spell,{type:"text",value:h.spell,maxLength:90,pattern:"[a-z0-9\\-]*",autocomplete:"off",spellcheck:false});
  const summary = line(panel,"p","");
  summary.dataset.coreSpell = "";
  summary.setAttribute("aria-live","polite");
  const preview = () => {
    const id = inputs.spell.value;
    const spell = byId.get(id);
    if (spell) {
      const {name,summary:description} = spellText(spell);
      summary.textContent = `${name} · ${description}`;
    } else {
      summary.textContent = id ? say("未知法术 ID；保存时由后端校验。","Unknown spell ID; the backend validates it on save.") : "";
    }
    summary.hidden = !id;
  };
  inputs.spell.addEventListener("input",preview);
  preview();
  const region = line(panel,"p","");
  region.dataset.coreField = "region";
  view.binding = h.region;
  updateRegionLabel(view);
  if (expected===undefined) {
    line(panel,"p",say("此危害为只读。","This hazard is read-only."));
    return;
  }

  const value = (el:Control) => {
    if (el.tagName==="SELECT" || el.type==="text") return el.value;
    const input = el as HTMLInputElement;
    return input.type==="checkbox" ? input.checked : input===inputs.attack && !input.value ? null : input.valueAsNumber;
  };
  const read = () => Object.fromEntries(Object.entries(inputs).map(([key,el])=>[key,value(el)]));
  const original = JSON.stringify(read());
  const clean = () => {
    if (Object.values(inputs).some(el=>!el.validity.valid) || JSON.stringify(read())!==original) throw new LabError("Unsaved");
  };
  const bar = actions(panel);
  action(view,bar,"save-hazard",say("保存危害","Save hazard"),async()=>{
    if (!Object.values(inputs).every(el=>el.reportValidity())) return false;
    const data = hazardSchema.safeParse({...read(),region:h.region});
    if (!data.success) throw new LabError("Invalid");
    await saveHazard(a,expected,data.data);
  },{write:true,redraw:true});
  action(view,bar,"bind-region",say("绑定／解绑区域","Bind / unbind region"),()=>{
    clean(); return bindRegion(a);
  },{write:true,redraw:true});
  action(view,bar,"trigger-hazard",say("触发所选目标","Trigger selected target"),()=>{
    clean(); return triggerHazard(a);
  },{write:true,redraw:true});
  action(view,bar,"open-calculator",say("快搓公式","Quick formula"),()=>{
    clean(); return openCalculator(a);
  },{write:true});
  action(view,bar,"undo-hazard",say("战外撤销","Undo outside combat"),()=>{
    clean(); return undoHazard(a);
  },{write:true,redraw:true,combat:true});
}

async function loadHazard(view:View,mode:Mode,revision:number) {
  const panel = section(view.root,"hazard",say("危害设定","Hazard settings"));
  const title = panel.firstElementChild!;
  const note = line(panel,"p",say("正在读取受限账本…","Reading the restricted ledger…"));
  note.setAttribute("role","status");
  const current = () => sync(view) && view.revision===revision;
  try {
    // Keep the save stamp tied to this read, and recheck access after the await.
    const expected = editable(mode) ? stamp(view.actor) : undefined;
    const h = await readHazard(view.actor);
    if (!current()) return;
    hazardEditor(view,panel,hazardSchema.parse(h),expected);
    note.remove();
  } catch {
    if (current()) {
      delete view.binding;
      panel.replaceChildren(title,note);
      note.textContent = say("无法读取危害。请核对受限账本及权限后重新打开。","Hazard unavailable. Check the restricted ledger and permissions, then reopen.");
    }
  }
}

const walletLimit = 100_000_000;
const validCoin = (value:number) => Number.isSafeInteger(value) && value>=0 && value<=walletLimit;

function loot(view:View,mode:Mode) {
  const {actor:a,root} = view;
  const wallet = section(root,"wallet",say("钱包","Wallet"));
  const saved = a.system.wallet;
  const walletEditable = editable(mode) && lootWallet(a);
  let cleanWallet = () => {};
  if (!saved || !coins.every(k=>validCoin(saved[k]))) {
    line(wallet,"p",say("钱包数据不可用。","Wallet data is unavailable."));
  } else {
    const fields = grid(wallet,!walletEditable);
    const entries = coins.map(k=>[k,number(fields,k,k.toUpperCase(),saved[k],0,walletLimit)] as const);
    if (walletEditable) {
      cleanWallet = () => {
        if (entries.some(([k,el])=>el.valueAsNumber!==saved[k])) throw new LabError("Unsaved");
      };
      const expected = stamp(a);
      action(view,actions(wallet),"save-wallet",say("保存钱包","Save wallet"),async()=>{
        if (!lootWallet(a)) throw new LabError("Unavailable");
        if (!entries.every(([,el])=>el.reportValidity())) return false;
        const next = Object.fromEntries(entries.map(([k,el])=>[k,el.valueAsNumber])) as Wallet;
        if (!coins.every(k=>validCoin(next[k]))) throw new LabError("Invalid");
        await saveWallet(a,expected,next);
      },{write:true,redraw:true});
    } else line(wallet,"p",say("钱包为只读。","Wallet is read-only."));
  }

  const panel = section(root,"items",say("物品栏","Inventory"));
  const sealed = (item:Item) => item.system.identified===false || !!item.system.seal;
  const readable = (item:Item) => item.parent===a && a.items.get(item.id)===item && readableItem(item);
  const items = [...a.items].filter(readable);
  if (items.length) {
    const list = node(panel,"ul");
    list.className = "reborn-core-items";
    for (const item of items) {
      const row = node(list,"li");
      if (sealed(item)) {
        node(row,"span",appearance(item.system));
        line(row,"small",say("未鉴定","Unidentified"));
        if (canAttempt(item)) action(view,row,"identify",say("申请鉴定","Request appraisal"),()=>attempt(item));
      } else {
        const {name} = itemView(item);
        node(row,"span",item.type==="gear" ? `${name} × ${item.system.quantity}` : name);
        action(view,row,"open-item",say("打开物品","Open item"),()=>{
          if (!readable(item) || sealed(item)) throw new LabError("Unavailable");
          return item.sheet.render({force:true});
        });
      }
    }
  } else line(panel,"p",say("没有可见物品。","No visible items."));

  if (mode==="read" && view.worldActor && !game.user.isGM && availableBox(a)) {
    const bar=actions(panel);
    action(view,bar,"urgent",say("申请急取","Request item"),()=>urgent(a));
    action(view,bar,"sweep",say("申请剩余入库","Request sweep"),()=>sweep(a));
  }
  if (editable(mode)) {
    const bar = actions(panel);
    action(view,bar,"add-item",say("添加普通物品","Add ordinary item"),()=>{
      cleanWallet(); return gear(a);
    },{write:true,redraw:true});
    if (mode==="trade") {
      if (availableBox(a)) {
        action(view,bar,"urgent",say("急用先拿","Take now"),()=>{cleanWallet();return urgent(a);},{trade:true,redraw:true});
        action(view,bar,"sweep",say("剩余入库","Sweep to vault"),()=>{cleanWallet();return sweep(a);},{trade:true,redraw:true});
        if (a.getFlag(scope,"prepBatch")) action(view,bar,"retire",say("保留收益结案","Retire encounter"),
          ()=>{cleanWallet();return retire(a);},{trade:true,redraw:true});
      }
      if (lootWallet(a) && disclosed(a,game.user)) action(view,bar,"divide",say("分配战利品","Divide loot"),()=>{
        if (!lootWallet(a) || !disclosed(a,game.user)) throw new LabError("Unavailable");
        cleanWallet(); return divide(a);
      },{trade:true,redraw:true});
      action(view,bar,"transfer",say("转移","Transfer"),()=>{
        cleanWallet(); return transferMenu(a);
      },{trade:true,redraw:true});
    } else line(panel,"p",say("原生交易不可用。","Native trade is unavailable."));
  }
}

function dispose(view:View) {
  delete view.binding;
  view.root.replaceChildren();
  if (views.get(view.sheet)===view) views.delete(view.sheet);
}

function sync(view:View,redraw=false):boolean {
  if (views.get(view.sheet)!==view) return false;
  if (!view.root.isConnected) { dispose(view); return false; }
  const mode = modeOf(view);
  if (view.mode && ["read","edit","trade"].includes(view.mode) &&
      (mode==="hidden" || mode==="director-only")) {
    dispose(view);
    void view.sheet.close({animate:false}).catch(()=>{});
    return false;
  }
  applyAppearance(view.root);
  if (!redraw && mode===view.mode) {
    const undo = view.root.querySelector<HTMLButtonElement>('[data-core-action="undo-hazard"]');
    if (undo) undo.disabled = !outOfCombat() || busy.has(view.actor);
    return true;
  }
  view.mode = mode;
  delete view.binding;
  const revision = ++view.revision;
  view.root.replaceChildren();
  if (mode==="hidden") line(view.root,"p",say("此文档不可见或无权查看。","This document is unavailable or not visible to you."));
  else if (mode==="director-only") line(view.root,"p",say("仅指定的在线正式 GM 可查看危害。","Only the designated, connected full GM can view hazards."));
  else {
    node(view.root,"h2",view.actor.name);
    if (view.actor.type==="hazard") {
      if (view.actor.isToken) line(view.root,"p",say("请打开原始危害角色卡，而非独立图符。","Open the original hazard Actor sheet instead of the unlinked token."));
      else void loadHazard(view,mode,revision);
    } else loot(view,mode);
  }
  return true;
}

export function initCoreSheets():void {
  apps.DocumentSheetConfig.registerSheet(foundry.documents.Actor,scope,CoreActorSheet,{
    label:say("PF1 Reborn · 危害与战利品","PF1 Reborn · Hazards & Loot"),types:["hazard","loot"],makeDefault:true
  });
  Hooks.on("renderCoreActorSheet",(app,html)=>{
    const sheet = app as Sheet;
    const {actor} = sheet;
    if (actor.type!=="hazard" && actor.type!=="loot") return;
    const root = html.matches("[data-core-actor]") ? html : html.querySelector<HTMLElement>("[data-core-actor]");
    if (!root) return;
    const old = views.get(sheet);
    if (old && old.root!==root) old.root.replaceChildren();
    const worldActor = old?.actor===actor ? old.worldActor : !actor.isToken && game.actors.get(actor.id)===actor;
    const view = {sheet,actor,root,worldActor,mode:old?.mode,revision:0};
    views.set(sheet,view);
    sync(view,true);
  });
  const hooks = Hooks as typeof Hooks & {on(event:"closeCoreActorSheet",callback:(sheet:Sheet)=>void):void};
  hooks.on("closeCoreActorSheet",sheet=>{
    const view = views.get(sheet);
    if (view) dispose(view);
  });
  const refresh = (redraw?:(view:View)=>boolean) => {
    for (const view of views.values()) sync(view,redraw?.(view));
  };
  Hooks.on("updateActor",actor=>refresh(view=>view.actor===actor || view.actor.token?.baseActor===actor));
  Hooks.on("updateToken",token=>refresh(view=>view.actor.token===token));
  for (const event of ["createItem","updateItem","deleteItem"] as const) {
    Hooks.on(event,item=>refresh(view=>view.actor===item.parent || view.actor.token?.baseActor===item.parent));
  }
  for (const event of ["ready","updateUser","deleteActor","deleteToken","updateCombat","deleteCombat",
    "createCombatant","updateCombatant","deleteCombatant"] as const) {
    Hooks.on(event,()=>refresh());
  }
  Hooks.on("userConnected",()=>refresh());
  Hooks.on("createCombat",()=>refresh());
  for (const event of ["updateRegion","deleteRegion","updateScene"] as const) Hooks.on(event,()=>{
    for (const view of views.values()) if (sync(view)) updateRegionLabel(view);
  });
  for (const event of ["createSetting","updateSetting","deleteSetting"] as const) Hooks.on(event,({key})=>{
    if ([`${scope}.partyRoster`,`${scope}.quartermaster`].includes(key)) refresh(view=>view.actor.type==="loot");
    if ([`${scope}.labGM`,`${scope}.theme`,`${scope}.economy`,`${scope}.externalTrade`].includes(key)) refresh();
  });
  const socket = game.socket as typeof game.socket & {on?(event:"connect"|"disconnect",listener:()=>void):void};
  for (const event of ["connect","disconnect"] as const) socket.on?.(event,()=>refresh());
}
