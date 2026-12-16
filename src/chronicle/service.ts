import { scope } from "../lab/authority";
import { LabError } from "../lab/settlement";
import { chronicleSettings } from "../preferences";
import { channels, type Channel, type Draft, type Options, type Row } from "./model";
import { append, authorize, erase, readAll } from "./store";

const keys={
  chronicle:"chronicle",battle:"chronicleBattle",travel:"chronicleTravel",time:"chronicleTime",loot:"chronicleLoot",
  trade:"chronicleTrade",craft:"chronicleCraft",gm:"chronicleGM",ic:"chronicleIC"
} as const;
export function options():Options {
  authorize();
  const get=(k:keyof Options)=>game.settings.get(scope,keys[k])===true;
  return {chronicle:get("chronicle"),battle:get("battle"),travel:get("travel"),time:get("time"),
    loot:get("loot"),trade:get("trade"),craft:get("craft"),gm:get("gm"),ic:get("ic")};
}

// Never borrow the combat or economy lock. A failed entry must not poison later work.
let tail=Promise.resolve();
const retries=new WeakMap<typeof game.packs,Set<string>>();
async function reconcile() {
  const refs=retries.get(game.packs);
  if (!refs?.size) return;
  authorize();
  for (const ref of refs) {
    await erase(ref);
    refs.delete(ref);
  }
}
async function correct(ref:string) {
  try {await erase(ref);}
  catch (error) {
    const pending=retries.get(game.packs)??new Set<string>();
    pending.add(ref);
    retries.set(game.packs,pending);
    throw error;
  }
}
function serial<T>(operation:()=>Promise<T>) {
  const task=tail.then(operation);
  tail=task.then(()=>{},()=>{});
  return task;
}
export function load() {
  return serial(async()=>{await reconcile();return readAll();});
}
export function remove(rows:readonly Row[],revision:string) {
  const selected=structuredClone(rows);
  return serial(async()=>{authorize();await reconcile();await erase({rows:selected,revision});});
}
export function saveOptions(value:Options) {
  const next={...value};
  return serial(async()=>{
    const current=options();
    const order:(keyof Options)[]=next.chronicle?[...channels,"chronicle"]:["chronicle",...channels];
    if (order.some(k=>typeof next[k]!=="boolean")) throw new LabError("Invalid");
    for (const k of order) {
      if (current[k]===next[k]) continue;
      authorize();
      await game.settings.set(scope,keys[k],next[k]);
      if (options()[k]!==next[k]) throw new LabError("Uncertain");
    }
    sync();
  });
}
export function plain(value:string) {
  return value.replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f\u202a-\u202e\u2066-\u2069]/g,"")
    .replace(/\r\n?/g,"\n").trim();
}
function stamp(d:Draft):Row {
  return {...d,id:foundry.utils.randomID(),time:game.time.worldTime,at:Date.now()};
}
export async function insert(kind:"chapter"|"note",text:string,secret:boolean) {
  authorize();
  const value=plain(text);
  if (!value || typeof secret!=="boolean" || !["chapter","note"].includes(kind)) throw new LabError("Invalid");
  const entry=stamp({kind,text:value,secret});
  await serial(async()=>{await append([entry]);await reconcile().catch(failed);});
}
let active:Options|undefined;
export const recording=()=>!!active;
function failed() {
  console.warn("PF1 Reborn | Chronicle write unavailable");
  ui.notifications.warn(game.i18n.lang==="cn"?"编年史记录未确认，请核对。":"Chronicle update unconfirmed. Check the timeline.");
}
export function sync() {
  active=undefined;
  if (!game.ready || !game.user?.isGM || game.settings.get(scope,"labGM")!==game.user.id || !game.socket.connected) return;
  if (retries.get(game.packs)?.size) void serial(reconcile).catch(failed);
  if (game.settings.get(scope,"chronicle")!==true) return;
  try {active=options();} catch {failed();}
}
export function registerChronicleSettings() {
  for (const [key,initial] of Object.entries(chronicleSettings)) {
    const setting=key as keyof typeof chronicleSettings;
    game.settings.register(scope,setting,{name:`Reborn.Economy.${key}`,scope:"world",config:setting==="chronicle",
      type:Boolean,default:initial,onChange:sync});
  }
  Hooks.on("ready",()=>{
    const socket=game.socket as typeof game.socket & {on?(event:string,listener:()=>void):void};
    socket.on?.("connect",sync);
    socket.on?.("disconnect",sync);
    sync();
  });
  Hooks.on("updateUser",sync);
  Hooks.on("userConnected",sync);
  for (const event of ["createSetting","updateSetting","deleteSetting"] as const)
    Hooks.on(event,s=>{if (s.key===`${scope}.labGM`) sync();});
}
export function capture(kind:Channel,source:()=>Draft[]) {
  if (!active?.[kind]) return;
  try {
    authorize();
    const rows=source().map(stamp);
    if (rows.length) void serial(async()=>{await append(rows);await reconcile();}).catch(failed);
  } catch {failed();}
}
export function forget(ref:string) {
  try {
    if (!game.ready || !game.user?.isGM || game.settings.get(scope,"labGM")!==game.user.id) return;
    // Stopping new capture must not resurrect earlier entries on a later undo.
    if (!active && !game.packs?.get?.("world.rebornchronicle")) return;
    void serial(()=>correct(ref)).catch(failed);
  } catch {failed();}
}
