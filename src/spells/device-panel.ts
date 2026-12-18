import { character, designated } from "../character/actor";
import { explore, playMode } from "../ux/exploration";
import { casting } from "../character/daily";
import { checkGM, scope, writer } from "../lab/authority";
import { disabled, events, member, pending } from "../lab/battle-state";
import { ensureSettled } from "../economy/ledger";
import { reverse } from "../lab/battle-ledger";
import { LabError } from "../lab/settlement";
import { activeTurn, canSpend, requireTurn, turnWrite, type ActiveTurn } from "../lab/turn";
import { button, confirm, esc, input, text, tr } from "./display";
import { device, deviceAction, devices, type Device } from "./consumable";
import { useDevice } from "./cast";

function access(a:foundry.documents.Actor,d:Device) {
  if (d.use.kind==="potion") return tr("drink");
  const hero=a.system.build && character(a);
  const umd=hero?.ranks.find(r=>r.id==="useMagicDevice");
  const arcane=(book:string)=>["bard","wizard","sorcerer"].includes(book);
  const scroll=d.use.kind==="scroll";
  const classes=d.spell.bindings.filter(b=>hero?.levels[b.book] && (!scroll || arcane(b.book)===arcane(d.book))).map(b=>{
    const book=casting(hero!,b.book,b.level);
    return `${tr(b.book)} ${b.level} · CL ${Math.max(0,book.cl)} · ${book.ability} ${hero!.score[book.ability]}`+
      (scroll && book.cl<d.use.cl?` · ${tr("clCheck")} DC ${d.use.cl+1}`:"");
  });
  return `${tr(d.book)} · ${tr(arcane(d.book)?"arcane":"divine")}\n${classes.join(", ")||tr("noClass")}\nUMD ${umd?.rank?umd.total:"—"} · DC ${d.use.kind==="wand"?20:20+d.use.cl}\n${tr("verifyItem")}`;
}
function current(turn:ActiveTurn) {
  const live=requireTurn(turn.stamp);
  if (live.actor!==turn.actor || !live.token.actorLink || !live.actor.isOwner || live.token.hidden ||
      !live.combat.combatant || live.combat.combatant.hidden || pending(live.combat) ||
      disabled(live.combat,member(live.combat,live.combat.combatant.id)) || !canSpend(live,"standard")) throw new LabError("Blocked");
  return live;
}
function review(turn:ActiveTurn,d:Device,message?:LabMessage) {
  checkGM();
  const live=current(turn);
  if (deviceAction(d)==="full" && !canSpend(live,"full")) throw new LabError("Blocked");
  const item=live.actor.items.get(d.use.id);
  const now=item && device(item);
  if (!now?.left || JSON.stringify(now.use)!==JSON.stringify(d.use) || now.spell.id!==d.spell.id || !item ||
      item.name!==d.name || item.parent!==live.actor) throw new LabError("Conflict");
  if (!message) return;
  const user=message.author;
  const request=message.getFlag(scope,"device") as {id?:string;stamp?:string;revision?:number;left?:number;prior?:string|null}|undefined;
  if (!user || user.isGM || game.users.get(user.id)!==user || game.messages.get(message.id)!==message ||
      message.blind || !message.isContentVisible || !message.whisper.includes(game.user.id) ||
      !message.whisper.includes(user.id) || !live.actor.testUserPermission(user,"OWNER") ||
      request?.id!==item.id || request.stamp!==live.stamp || request.revision!==d.use.revision ||
      request.left!==d.left || request.prior!==d.use.prior) throw new LabError("Conflict");
}
async function activate(turn:ActiveTurn,d:Device,message?:LabMessage) {
  await ensureSettled();
  const verify=()=>review(turn,d,message);
  verify();
  await useDevice(turn,d,access(turn.actor,d),verify);
}
export async function deviceMenu(turn:ActiveTurn,itemId?:string) {
  const live=current(turn);
  const list=devices(live.actor).filter(d=>!itemId || d.use.id===itemId);
  if (!list.length) return ui.notifications.warn(tr("emptyDevice"));
  const data=await input(tr("device"),`<select name="id">${list.map(d=>
    `<option value="${d.use.id}">${esc(d.name)} · ${esc(text(d.spell).name)} · CL ${d.use.cl} · DC ${d.use.dc} · ${d.left}</option>`).join("")}</select>`);
  if (!data) return;
  const choice=list.find(d=>d.use.id===data.id);
  if (!choice) throw new LabError("Invalid");
  current(live);
  if (deviceAction(choice)==="full" && !canSpend(live,"full")) throw new LabError("Blocked");
  if (game.user.isGM) return activate(live,choice);
  const gm=writer();
  const sent=await foundry.documents.ChatMessage.create({whisper:[gm.id,game.user.id],
    content:`<p>${esc(tr("device"))} · ${esc(live.actor.name)} · ${esc(choice.name)}</p>`,
    flags:{[scope]:{device:{id:choice.use.id,stamp:live.stamp,revision:choice.use.revision,left:choice.left,prior:choice.use.prior}}}});
  if (!sent) throw new LabError("Uncertain");
}
export async function undoDevice(turn:ActiveTurn) {
  checkGM();
  const e=events(turn.combat).at(-1);
  if (!e?.magic?.item || e.phase!=="done" || e.gm!==game.user.id) throw new LabError("Conflict");
  if (!await confirm(tr("undoDevice"),e.summary)) return;
  await turnWrite(()=>reverse(turn.combat,e.id));
}
export function initDevices() {
  Hooks.on("renderCreatureSheet",({actor},html)=>{
    const root=html.querySelector<HTMLElement>(".reborn-card");
    if (!root || !actor.isOwner || actor.isToken || root.querySelector("[data-reborn=device]")) return;
    button(root,"device",async()=>{
      if (playMode(actor)==="free") {
        const list=devices(actor);
        if (!list.length) return ui.notifications.warn(tr("emptyDevice"));
        const pick=await input(tr("device"),`<select name="id">${list.map(d=>
          `<option value="${d.use.id}">${esc(d.name)} · ${esc(text(d.spell).name)} · ${d.left}</option>`).join("")}</select>`);
        if (pick && typeof pick.id==="string") await explore(actor,{kind:"device",item:pick.id});
        return;
      }
      const turn=activeTurn();
      if (!turn || turn.actor!==actor) throw new LabError("StaleTurn");
      await deviceMenu(turn);
    });
  });
  Hooks.on("renderChatMessageHTML",(message,html)=>{
    if (!designated() || message.blind || !message.isContentVisible || !message.whisper.includes(game.user.id) ||
        !message.getFlag(scope,"device") || html.querySelector("[data-reborn=device]")) return;
    button(html,"device",async()=>{
      const turn=activeTurn();
      if (!turn) throw new LabError("StaleTurn");
      const request=message.getFlag(scope,"device") as {id?:string};
      const d=devices(turn.actor).find(d=>d.use.id===request.id);
      if (!d) throw new LabError("Conflict");
      await activate(turn,d,message);
    });
  });
}
