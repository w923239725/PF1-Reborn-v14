import { z } from "zod";
import { scope } from "../lab/authority";
import { say } from "../ux/settings";
import type { SlotDef, WidgetDef } from "./contract";

const safeKey=(k:string)=>k!=="prototype" && !(k in Object.prototype);
const key=z.string().max(64).regex(/^[a-zA-Z][a-zA-Z0-9_-]*$/).refine(safeKey);
const title=z.string().trim().min(1).max(80).regex(/^[^<>\p{C}]+$/u);
const keys=z.array(key).max(96).refine(v=>new Set(v).size===v.length);
const placement=z.strictObject({id:key,colSpan:z.int().min(1).max(4).default(1),collapsed:z.boolean().default(false)});
const zone=z.strictObject({id:key,name:title,columns:z.int().min(1).max(4).default(1),
  widgets:z.array(placement).min(1).max(32)}).refine(v=>v.widgets.every(w=>w.colSpan<=v.columns) &&
    new Set(v.widgets.map(w=>w.id)).size===v.widgets.length);
const slots=z.strictObject({order:keys.optional(),hidden:keys.optional()});
const overrides=z.record(key,slots);
const choices=z.strictObject({widgets:overrides,zones:overrides});
const prefix=z.string().max(80).regex(/^[a-z0-9][a-z0-9_-]*$/);
const blueprint=z.strictObject({moduleId:prefix,id:z.string().max(162),name:title,mode:z.enum(["flow","tabbed"]),
  header:zone,tabs:z.array(zone).min(1).max(16).optional(),zones:z.array(zone).min(1).max(16).optional(),
  defaults:overrides.optional()});
export type Zone=z.output<typeof zone>;
export type Customization=z.output<typeof choices>;
export type Blueprint=Omit<z.output<typeof blueprint>,"moduleId"> & {moduleId?:string};
export const widgetRegistry=new Map<string,WidgetDef>();
const extensions=new Map<string,Blueprint>();
const listeners=new Set<()=>void>();
let monitor:ReturnType<typeof setInterval>|undefined;

const place=(id:string,colSpan=1,collapsed=false)=>({id,colSpan,collapsed});
const zoneOf=(id:string,name:string,columns:number,...widgets:Zone["widgets"]):Zone=>({id,name,columns,widgets});
const core=["header-identity","vitals-hp","combat-core","defenses-table","speeds-senses","quick-actions",
  "abilities-grid","attributes","proficiencies","defense-details","stances","attacks-table","wealth",
  "inventory-grouped","encumbrance","features-grouped","skills-table","spellbook-rings","conditions","buffs-grouped","biography","notes"];
const identifiers=new Set(core);
export function installWidgets(definitions:readonly WidgetDef[]) {
  for (const def of definitions) {
    if (!identifiers.has(def.id) || widgetRegistry.has(def.id)) throw Error(`Unexpected widget: ${def.id}`);
    const all=[...def.fields??[],...def.columns??[],...def.tools??[]].map(s=>s[0]);
    if (!keys.safeParse(all).success) throw Error(`Invalid slots: ${def.id}`);
    widgetRegistry.set(def.id,def);
  }
  if (widgetRegistry.size!==identifiers.size) throw Error("Incomplete sheet registry");
}
export function builtins():Blueprint[] {
  const header=zoneOf("header",say("常驻栏","Header"),2,place("header-identity"),place("vitals-hp"));
  const tabs=[
    zoneOf("summary",say("总览","Summary"),2,place("combat-core",2),place("defenses-table"),place("speeds-senses"),place("quick-actions",2)),
    zoneOf("attributes",say("属性","Attributes"),2,place("abilities-grid",2),place("attributes"),place("proficiencies"),place("defense-details",2)),
    zoneOf("combat",say("战斗","Combat"),2,place("combat-core",2),place("stances",2),place("attacks-table",2),place("defenses-table"),place("defense-details")),
    zoneOf("inventory",say("背包","Inventory"),1,place("wealth"),place("inventory-grouped"),place("encumbrance")),
    zoneOf("features",say("特性","Features"),1,place("features-grouped")),
    zoneOf("skills",say("技能","Skills"),1,place("skills-table")),
    zoneOf("spells",say("法术书","Spells"),1,place("spellbook-rings")),
    zoneOf("buffs",say("增益","Buffs"),1,place("conditions"),place("buffs-grouped")),
    zoneOf("biography",say("背景","Biography"),1,place("biography")),
    zoneOf("notes",say("笔记","Notes"),1,place("notes"))
  ];
  const used=new Set(header.widgets.map(w=>w.id));
  const zones=tabs.map(tab=>({...tab,widgets:tab.widgets.filter(w=>{
    if (used.has(w.id)) return false;
    used.add(w.id);return true;
  })})).filter(z=>z.widgets.length).sort((a,b)=>Number(b.id==="combat")-Number(a.id==="combat"));
  return [
    {id:"classic-pf1",name:say("经典 PF1","Classic PF1"),mode:"tabbed",header,tabs},
    {id:"modern-dashboard",name:say("现代仪表盘","Modern dashboard"),mode:"flow",header,zones},
    {id:"npc-lite",name:say("精简 NPC","NPC lite"),mode:"tabbed",header,tabs:[
      zoneOf("summary",tabs[0].name,2,place("combat-core",2),place("defenses-table"),place("attributes"),
        place("attacks-table",2),place("conditions",2),place("abilities-grid",2,true),place("skills-table",2,true),place("spellbook-rings",2,true)),tabs[9]]},
    {id:"loot-box",name:say("战利品箱","Loot box"),mode:"tabbed",header:zoneOf("header",header.name,1,place("header-identity")),tabs:[tabs[3],tabs[9]]}
  ];
}

// Reject accessors before schema parsing. Even non-enumerable properties,
// sparse arrays and extension keys on arrays are outside the wire format.
function plain(value:unknown) {
  let remaining=2048;
  function visit(v:unknown,depth:number):unknown {
    if (--remaining<0 || depth>10) throw Error("Layout exceeds bounds");
    if (typeof v==="string" || typeof v==="boolean" || typeof v==="number" && Number.isFinite(v)) return v;
    if (!v || typeof v!=="object") throw Error("Plain layout data required");
    const proto=Object.getPrototypeOf(v),array=Array.isArray(v);
    if (array?proto!==Array.prototype:proto!==Object.prototype && proto!==null) throw Error("Invalid layout prototype");
    const fields=Reflect.ownKeys(v);
    if (fields.length>128 || array && fields.length!==v.length+1) throw Error("Invalid layout collection");
    const result:Record<string,unknown>=Object.create(null);
    for (const [i,k] of fields.entries()) {
      if (array && k==="length") continue;
      const d=Object.getOwnPropertyDescriptor(v,k);
      if (typeof k!=="string" || !safeKey(k) || array && k!==String(i) ||
          !d?.enumerable || !("value" in d)) throw Error("Invalid layout field");
      result[k]=visit(d.value,depth+1);
    }
    return array?Object.values(result):result;
  }
  return visit(value,0);
}
export function zonesOf(b:Blueprint) {return [b.header,...(b.tabs??b.zones??[])];}
export function slotsOf(def:WidgetDef) {return [...def.fields??[],...def.columns??[],...def.tools??[]];}
function validateOverrides(map:Customization["widgets"],allowed:Map<string,string[]>) {
  for (const [id,prefs] of Object.entries(map)) {
    const fields=allowed.get(id);
    if (!fields || [...prefs.order??[],...prefs.hidden??[]].some(k=>!fields.includes(k))) throw Error("Unknown slot");
  }
}
const widgetKeys=()=>new Map([...widgetRegistry].map(([k,w])=>[k,slotsOf(w).map(f=>f[0])]));
export function parseBlueprint(manifest:unknown):Blueprint {
  const b=blueprint.parse(plain(manifest)),regions=zonesOf(b);
  if (!b.id.startsWith(`${b.moduleId}--`) || !/^[a-z][a-z0-9-]{0,79}$/.test(b.id.slice(b.moduleId.length+2)) ||
      (b.mode==="tabbed")!==!!b.tabs || !!b.zones===!!b.tabs || new Set(regions.map(z=>z.id)).size!==regions.length ||
      regions.flatMap(z=>z.widgets).some(w=>!identifiers.has(w.id))) throw Error("Invalid layout blueprint");
  if (b.defaults) validateOverrides(b.defaults,widgetKeys());
  return b;
}
function changed() {
  if (!extensions.size && monitor!==undefined) {clearInterval(monitor);monitor=undefined;}
  for (const f of listeners) f();
}
export function onLayoutChange(listener:()=>void) {listeners.add(listener);return ()=>listeners.delete(listener);}
export function registerLayoutBlueprint(manifest:unknown):()=>void {
  const b=parseBlueprint(manifest);
  if (!b.moduleId || game.modules.get(b.moduleId)?.active!==true || extensions.has(b.id) || extensions.size>=32)
    throw Error("Inactive module, duplicate or excessive layouts");
  extensions.set(b.id,b);
  monitor??=setInterval(()=>{
    for (const [id,b] of extensions) if (!game.modules.get(b.moduleId!)?.active) {
      extensions.delete(id);changed();
    }
  },500);
  changed();
  return ()=>{if (extensions.get(b.id)===b) {extensions.delete(b.id);changed();}};
}
export function layoutChoices():Record<string,string> {
  return Object.fromEntries([...builtins().slice(0,2),...[...extensions.values()].filter(b=>game.modules.get(b.moduleId!)?.active)]
    .map(b=>[b.id,b.name]));
}
export function currentLayoutId() {
  const value=game.settings?.settings?.has(`${scope}.sheetLayout`)?game.settings.get(scope,"sheetLayout"):"";
  if (value==="modern-dashboard") return value;
  const ext=extensions.get(value);
  return ext && game.modules.get(ext.moduleId!)?.active?value:"classic-pf1";
}
export function layoutFor(type:string,lite=false):Blueprint {
  const built=builtins();
  if (type==="loot") return built[3];
  if (type==="npc" && lite) return built[2];
  const id=currentLayoutId();
  return extensions.has(id)?structuredClone(extensions.get(id)!):built[id==="modern-dashboard"?1:0];
}
export function preferencesFor(b:Blueprint):Customization {
  const empty={widgets:{},zones:{}};
  const saved=game.settings.get(scope,"sheetWidgets");
  if (!saved || !Object.hasOwn(saved,b.id)) return empty;
  try {
    const prefs=choices.parse(plain(saved[b.id]));
    validateOverrides(prefs.widgets,widgetKeys());
    validateOverrides(prefs.zones,new Map(zonesOf(b).map(z=>[z.id,z.widgets.map(w=>w.id)])));
    return prefs;
  } catch (error) {console.warn("PF1 Reborn | Outdated sheet preferences",error);return empty;}
}
export function arrange<T>(entries:readonly T[],id:(item:T)=>string,prefs?:z.output<typeof slots>,all=false) {
  const position=(entry:T)=>prefs?.order?.indexOf(id(entry))??-1;
  const rank=(v:T)=>position(v)<0?Infinity:position(v);
  return entries.filter(v=>all || !prefs?.hidden?.includes(id(v))).sort((a,b)=>rank(a)-rank(b));
}
export function orderSlots(defs:readonly SlotDef[]|undefined,b:Blueprint,p:Customization,id:string) {
  return arrange(defs??[],s=>s[0],{...b.defaults?.[id],...p.widgets[id]});
}
export async function openCustomization(layout=layoutFor("character")) {
  const {customize}=await import("./customize");
  await customize(layout);
}
export function initLayouts() {
  game.settings.register(scope,"sheetLayout",{name:say("角色卡布局","Sheet layout"),type:String,scope:"client",
    config:true,choices:layoutChoices(),default:"classic-pf1",onChange:changed});
  game.settings.register(scope,"sheetWidgets",{scope:"client",config:false,type:Object,default:{},onChange:changed});
  onLayoutChange(()=>{
    const entry=game.settings.settings.get(`${scope}.sheetLayout`);
    if (entry && typeof entry==="object" && "choices" in entry) entry.choices=layoutChoices();
  });
}
