import { z } from "zod";
import { normalize, publicName } from "../content/catalog";
import { plain, resourceId, sourceId } from "../governance/sources";

const query=z.strictObject({contentId:resourceId.optional(),name:plain.optional()}).refine(v=>v.contentId || v.name);
const recommendation=z.strictObject({portrait:z.string().optional(),token:z.string().optional()})
  .refine(v=>v.portrait || v.token);
const registration=z.strictObject({moduleId:sourceId,id:resourceId,priority:z.int().min(-10000).max(10000).default(0)});
type Registration=z.infer<typeof registration>;
type Provider<T>=Registration & {read:(input:Readonly<T>)=>unknown};
type Context={type:string;language:string};
const maps=new Map<string,Provider<z.infer<typeof query>>>();
const panels=new Map<string,Provider<Context>>();
const active=(r:Registration)=>game.modules.get(r.moduleId)?.active===true;
const ordered=(a:Registration,b:Registration)=>b.priority-a.priority || (a.id<b.id?-1:1);

function data(raw:unknown) {
  if (!raw || typeof raw!=="object" || ![Object.prototype,null].includes(Object.getPrototypeOf(raw)))
    throw Error("Expected plain provider data");
  const out:Record<string,unknown>=Object.create(null);
  for (const k of Reflect.ownKeys(raw)) {
    const d=Object.getOwnPropertyDescriptor(raw,k);
    if (typeof k!=="string" || k in Object.prototype || !d?.enumerable || !("value" in d)) throw Error("Invalid provider field");
    out[k]=d.value;
  }
  return out;
}
function register<T>(target:Map<string,Provider<T>>,raw:unknown,key:string) {
  const fields=data(raw),read=fields[key];
  delete fields[key];
  const info=registration.parse(fields);
  if (!active(info) || !info.id.startsWith(`${info.moduleId}--`) || !/^[a-z][a-z0-9-]*$/.test(info.id.slice(info.moduleId.length+2)) ||
      target.has(info.id) || target.size>=64 || typeof read!=="function") throw Error("Invalid display provider");
  const provider={...info,read:(v:Readonly<T>):unknown=>read(v)};
  target.set(info.id,provider);
  return ()=>{
    if (target.get(info.id)===provider) target.delete(info.id);
  };
}
function invoke<T>(p:Provider<T>,input:Readonly<T>) {
  const value=p.read(input);
  if (value instanceof Promise) {
    void value.catch(()=>console.warn("PF1 Reborn | Async display provider failed",p.id));
    throw Error("Expected synchronous result");
  }
  return value;
}
export function registerArtMap(provider:unknown) {
  return register(maps,provider,"lookup");
}
export function lookupArt(input:unknown) {
  const q=query.parse(data(input));
  if (q.name) q.name=normalize(publicName(q.name));
  Object.freeze(q);
  for (const p of [...maps.values()].sort(ordered)) {
    if (!active(p)) continue;
    try {
      const raw=invoke(p,q);
      if (raw==null) continue;
      const result=recommendation.parse(data(raw));
      for (const path of Object.values(result)) {
        if (typeof path!=="string" || path.length>512 || !path.startsWith(`modules/${p.moduleId}/`) ||
            !/^(?:[a-z0-9_-]+\/)+[a-z0-9_-]+\.(?:webp|png|jpe?g|avif)$/i.test(path)) throw Error("Invalid local path");
      }
      if (active(p) && maps.get(p.id)===p) return Object.freeze(result);
    } catch {console.warn("PF1 Reborn | Skipped art provider",p.id);}
  }
  return null;
}

// A provider returns text, never DOM, markup or a handler. It cannot retain a host node.
const line=z.strictObject({label:plain,value:plain});
const mounts=new Map<object,{root:HTMLElement;context:Context}>();
function render(root:HTMLElement,context:Context) {
  root.querySelector("[data-reborn-panels]")?.remove();
  if (!panels.size) return;
  const host=root.ownerDocument.createElement("aside");
  host.dataset.rebornPanels="";
  const shadow=host.attachShadow({mode:"closed"});
  for (const p of [...panels.values()].sort(ordered)) {
    if (!active(p)) continue;
    try {
      const result=invoke(p,context);
      if (result==null || panels.get(p.id)!==p || !active(p)) continue;
      const {label,value}=line.parse(data(result));
      const row=root.ownerDocument.createElement("div");
      row.textContent=`${publicName(label)}: ${publicName(value)}`;
      shadow.append(row);
    } catch {console.warn("PF1 Reborn | Skipped panel provider",p.id);}
  }
  if (shadow.childElementCount) root.append(host);
}
function redraw() {
  for (const [app,{root,context}] of mounts) {
    if (root.isConnected) render(root,context);
    else mounts.delete(app);
  }
}
export function registerPanel(provider:unknown) {
  const dispose=register(panels,provider,"render");
  redraw();
  return ()=>{dispose();redraw();};
}
export function initPanels() {
  Hooks.on("renderCreatureSheet",(sheet,html)=>{
    mounts.delete(sheet);
    const {actor}=sheet;
    const root=html.querySelector<HTMLElement>("[data-sheet-extensions]")??html.querySelector<HTMLElement>(".reborn-card");
    if (!root || !actor.visible || !actor.testUserPermission(game.user,"OBSERVER")) return;
    const context=Object.freeze({type:actor.type,language:game.i18n.lang});
    mounts.set(sheet,{root,context});
    render(root,context);
  });
  Hooks.on("closeApplicationV2",app=>{mounts.delete(app);});
  for (const event of ["createSetting","updateSetting","deleteSetting"] as const)
    Hooks.on(event,({key})=>{if (key==="core.moduleConfiguration") redraw();});
}
