import { currentRequest, report, requireDirector, scope, writer, writerEpoch } from "../lab/authority";
import { LabError } from "../lab/settlement";
import { digest } from "../lab/stamp";
import { button, esc } from "../spells/display";
import { fullGM, say } from "./settings";

export type Review={user:LabUser;message:LabMessage;verify:()=>void;manual:boolean};
type Handler=(data:unknown,context:Review)=>Promise<void>;
const handlers=new Map<string,{handler:Handler;auto:boolean}>();
const pending=new Set<string>();
const expired=new WeakSet<LabMessage>();
let pendingEpoch=0;
export function encounterEpoch() {
  return Math.max(pendingEpoch,game.settings.get(scope,"encounterEpoch")??0);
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
    if (expired.has(message) || !Number.isFinite(age) || age< -30000 || age>300000 || message.blind || !message.isContentVisible ||
        !user.active || user.isGM || message.author!==user || game.users.get(user.id)!==user ||
        game.messages.get(message.id)!==message || message.whisper.length!==2 ||
        ![user.id,game.user.id].every(id=>message.whisper.includes(id)) ||
        message.getFlag(scope,"writerEpoch")!==writerEpoch() || digest(read(message)??null)!==proof)
      throw new LabError("Conflict");
  };
  verify();
  pending.add(message.id);
  try {await entry.handler(value.data,{user,message,manual,verify});}
  finally {pending.delete(message.id);}
}
export function initRequests() {
  const designated=()=>game.user.isGM && game.user.id===game.settings.get(scope,"labGM");
  game.settings.register(scope,"encounterEpoch",{scope:"world",type:Number,config:false,default:0});
  let active=new Set<string>(),saving=Promise.resolve();
  const encounters=()=>new Set([...game.combats].filter(c=>c.started).map(c=>c.id));
  const observe=()=>{
    const next=encounters(),changed=next.size!==active.size || [...next].some(id=>!active.has(id));
    active=next;
    if (!changed || !designated() || !game.user.active || !game.socket.connected || !fullGM()) return;
    // Invalidate locally before awaiting the world write, even for a 1-round encounter.
    const value=pendingEpoch=encounterEpoch()+1;
    saving=saving.then(async()=>{
      try {
        requireDirector();
        await game.settings.set(scope,"encounterEpoch",value);
        if (game.settings.get(scope,"encounterEpoch")!==value) throw new LabError("Uncertain");
      } catch (error) {
        // Do not revive old approvals when falling back to the persisted epoch.
        for (const m of game.messages.values()) {
          const kind=read(m)?.kind;
          if (kind==="pool" || kind==="exploration") expired.add(m);
        }
        report(error);
      } finally {
        if (pendingEpoch===value) pendingEpoch=0;
      }
    });
    return saving;
  };
  Hooks.on("ready",()=>{active=encounters();});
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
