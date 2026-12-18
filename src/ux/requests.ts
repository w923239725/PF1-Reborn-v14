import { currentRequest, report, requireDirector, scope, writer, writerEpoch } from "../lab/authority";
import { LabError } from "../lab/settlement";
import { digest } from "../lab/stamp";
import { button, esc } from "../spells/display";
import { say } from "./settings";

export type Review={user:LabUser;message:LabMessage;verify:()=>void;manual:boolean};
type Handler=(data:unknown,context:Review)=>Promise<void>;
const handlers=new Map<string,{handler:Handler;auto:boolean}>();
const pending=new Set<string>();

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
    if (!Number.isFinite(age) || age< -30000 || age>300000 || message.blind || !message.isContentVisible ||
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
