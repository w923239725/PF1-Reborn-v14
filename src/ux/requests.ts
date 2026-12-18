import { currentRequest, report, requireDirector, scope, writer, writerEpoch } from "../lab/authority";
import { LabError } from "../lab/settlement";
import { digest } from "../lab/stamp";
import { button, esc } from "../spells/display";
import { fullGM, say } from "./settings";
import { z } from "zod";

export type Review={user:LabUser;message:LabMessage;verify:()=>void;manual:boolean};
type Handler=(data:unknown,context:Review)=>Promise<void>;
const handlers=new Map<string,{handler:Handler;auto:boolean}>();
const pending=new Set<string>();
const expired=new Set<string>();
let pendingEpoch=0,saving=Promise.resolve();
const epochEvents=new EventTarget();
export function onEpochRollback(listener:()=>void) {
  epochEvents.addEventListener("rollback",listener);
}
const boundary=z.strictObject({epoch:z.int().positive(),until:z.int().positive(),ids:z.array(z.string())});
const boundaryKey=()=>`${scope}.encounterBoundary:${game.world.id}:${game.user.id}`;
const explorationRequests=new Set(["pool","exploration","spell-preparation","sheetEffect","health","edit-item",
  "upgrade","sheetCreate","featureUses","addAttack","inventory","attackSetup","class-path"]);
const explorationRequest=(kind?:string)=>kind!==undefined && explorationRequests.has(kind);
export function encounterEpoch() {
  return Math.max(game.user.isGM?pendingEpoch:0,game.settings.get(scope,"encounterEpoch")??0);
}

export function registerRequest(kind:string,handler:Handler,auto:boolean) {
  if (handlers.has(kind)) throw new Error(`Duplicate request handler: ${kind}`);
  handlers.set(kind,{handler,auto});
}

export async function sendRequest(kind:string,data:unknown,summary:string) {
  const gm=writer();
  if (game.user.isGM || !handlers.has(kind)) throw new LabError("Blocked");
  const message=await foundry.documents.ChatMessage.create({
    content:`<p>${esc(summary)}</p>`,whisper:[gm.id,game.user.id],
    flags:{[scope]:{writerEpoch:writerEpoch(),uxRequest:{kind,data}}}
  });
  if (!message) throw new LabError("Uncertain");
  ui.notifications.info(game.i18n.localize("Reborn.Economy.sent"));
}

function read(message:LabMessage) {
  const value=message.getFlag(scope,"uxRequest");
  if (value && typeof value==="object" && "kind" in value && typeof value.kind==="string" && "data" in value)
    return {kind:value.kind,data:value.data};
}
export async function review(message:LabMessage,manual:boolean) {
  const value=read(message),user=message.author;
  const entry=value && handlers.get(value.kind);
  if (!entry || !user || !manual && !entry.auto || pending.has(message.id)) return;
  const proof=digest(value);
  const verify=()=>{
    requireDirector();
    currentRequest(message);
    const age=Date.now()-(message._stats?.createdTime??message.timestamp??0);
    if (expired.has(message.id) || !Number.isFinite(age) || age< -30000 || age>300000 || message.blind || !message.isContentVisible ||
        !user.active || user.isGM || message.author!==user || game.users.get(user.id)!==user ||
        game.messages.get(message.id)!==message || message.whisper.length!==2 ||
        ![user.id,game.user.id].every(id=>message.whisper.includes(id)) ||
        message.getFlag(scope,"writerEpoch")!==writerEpoch() || digest(read(message)??null)!==proof)
      throw new LabError("Conflict");
  };
  verify();
  pending.add(message.id);
  try {
    if (explorationRequest(value.kind)) {await saving;verify();}
    await entry.handler(value.data,{user,message,manual,verify});
  }
  finally {pending.delete(message.id);}
}
export function initRequests() {
  expired.clear();
  const designated=()=>game.user.isGM && game.user.id===game.settings.get(scope,"labGM");
  game.settings.register(scope,"encounterEpoch",{scope:"world",type:Number,config:false,default:0});
  let active=new Set<string>(),generation=0;
  const mayWrite=()=>designated() && game.user.active && game.socket.connected && fullGM();
  const restore=()=>{
    if (!game.user.isGM || !game.world?.id || typeof localStorage==="undefined") return;
    const raw=localStorage.getItem(boundaryKey());
    if (!raw) return;
    const saved=boundary.parse(JSON.parse(raw));
    generation=Math.max(generation,saved.epoch);
    if (saved.until>Date.now()) for (const id of saved.ids) expired.add(id);
    else localStorage.removeItem(boundaryKey());
  };
  const encounters=()=>new Set([...game.combats].filter(c=>c.started).map(c=>c.id));
  const observe=()=>{
    const next=encounters(),changed=next.size!==active.size || [...next].some(id=>!active.has(id));
    active=next;
    if (!changed || !mayWrite()) return;
    // Snapshot at the transition, not in the failure callback: a fresh whisper
    // can arrive while the world write is pending. Only IDs are stored locally.
    const value=Math.max(generation,encounterEpoch())+1;
    generation=value;
    pendingEpoch=value;
    const now=Date.now();
    expired.clear();
    for (const m of game.messages.values()) {
      if (now-(m._stats?.createdTime??m.timestamp??0)<=300000 && explorationRequest(read(m)?.kind)) expired.add(m.id);
    }
    let saved=false;
    try {
      if (game.world?.id && typeof localStorage!=="undefined") {
        localStorage.setItem(boundaryKey(),JSON.stringify({epoch:value,until:now+330000,ids:[...expired]}));
        saved=true;
      }
    } catch (error) {report(error);}
    saving=saving.then(async()=>{
      let confirmed=false;
      try {
        requireDirector();
        await game.settings.set(scope,"encounterEpoch",value);
        if (game.settings.get(scope,"encounterEpoch")!==value) throw new LabError("Uncertain");
        confirmed=true;
        if (saved && pendingEpoch===value) localStorage.removeItem(boundaryKey());
      } catch (error) {
        // Do not invalidate new requests by advancing the world epoch late.
        // The next transition resumes above the durable high-water mark.
        report(error);
      } finally {
        if (pendingEpoch===value) {
          pendingEpoch=0;
          // A rejected write has no setting hook to invalidate controls built against the tentative epoch.
          if (!confirmed) epochEvents.dispatchEvent(new Event("rollback"));
        }
      }
    });
    return saving;
  };
  Hooks.on("ready",()=>{
    active=encounters();
    try {restore();}
    catch (error) {report(error);}
  });
  for (const event of ["createCombat","updateCombat","deleteCombat"] as const) Hooks.on(event,observe);
  Hooks.on("createChatMessage",(m,_,id)=>{
    if (designated() && id===m.author?.id && read(m)) void review(m,false).catch(report);
  });
  Hooks.on("renderChatMessageHTML",(m,root)=>{
    const value=read(m);
    if (!designated() || !value || !handlers.has(value.kind) || !m.isContentVisible || root.querySelector("[data-reborn=uxReview]")) return;
    const el=root.querySelector<HTMLElement>(".message-content")??root;
    button(el,"uxReview",()=>review(m,true));
    el.lastElementChild!.textContent=say("核对申请","Review request");
  });
}
