import { z } from "zod";
import { ledger } from "../economy/ledger";
import { currentRequest, requireDirector, scope, writer, writerEpoch } from "../lab/authority";
import { LabError } from "../lab/settlement";
import { digest } from "../lab/stamp";
import { turnWrite } from "../lab/turn";
import { checkRoster, id, roster } from "../quarter/state";
import { button } from "../spells/display";
import { inEncounter } from "../time/plan";
import { campMember, campPreview, checkCampAccess } from "./camp";
import { camp, partyChatText } from "./party";
import { say } from "./service";

const lifetime=10*60*1000;
const list=z.array(id).max(64).refine(ids=>new Set(ids).size===ids.length);
const selection=z.strictObject({ids:list,care:z.literal(false),careIds:list,watch:z.literal(""),
  shifts:z.strictObject({size:z.union([z.literal(0),z.literal(1),z.literal(2)]),ids:list})});
const ticket=z.strictObject({choice:selection,version:z.int().nonnegative(),until:z.int().positive(),
  ref:z.string().regex(/^[0-9a-f]{64}$/)});
const blocked=()=>new LabError("Blocked");
// v14 serverTime is uptime; document creation timestamps use Unix milliseconds.
const now=()=>Date.now();
let lastEncounter=0;
const privatePair=(m:LabMessage,gm:LabUser,owner:LabUser)=>game.messages.get(m.id)===m && id.safeParse(m.id).success &&
  !m.blind && m.isContentVisible && !m.rolls?.length && m.whisper.length===2 && m.whisper.includes(gm.id) && m.whisper.includes(owner.id);
function reference(choice:z.infer<typeof selection>,owner:LabUser) {
  return digest([owner.id,campPreview(choice,owner).revision]);
}
function authenticate(m:LabMessage) {
  requireDirector();
  currentRequest(m);
  const owner=m.author,gm=game.user;
  if (!owner || owner.isGM || !privatePair(m,gm,owner)) throw blocked();
  checkCampAccess(owner);
  const parsed=ticket.safeParse(m.getFlag(scope,"campRequest"));
  if (!parsed.success) throw blocked();
  const data=parsed.data;
  const created=m._stats?.createdTime??m.timestamp;
  const at=now();
  if (m.getFlag(scope,"writerEpoch")!==writerEpoch() || !created || !Number.isSafeInteger(created) ||
      created<=lastEncounter || created>at+5000 || at-created>=lifetime || data.until<=at || data.until>created+lifetime+5000)
    throw new LabError("StaleTurn");
  checkRoster(data.version);
  for (const ref of data.choice.ids) {
    const a=game.actors.get(ref);
    if (!a || !campMember(a,owner)) throw blocked();
  }
  for (const record of game.messages.values()) {
    if (record.author===gm && record.getFlag(scope,"campInterrupted")===m.id && privatePair(record,gm,owner))
      throw new LabError("Duplicate");
  }
  return {owner,data};
}

export async function requestCamp(value:unknown) {
  const parsed=selection.safeParse(value),owner=game.user,gm=writer();
  if (owner.isGM || !parsed.success ||
      (gm.role??game.data.users.find(u=>u._id===gm.id)?.role)!==CONST.USER_ROLES.GAMEMASTER) throw blocked();
  const choice=parsed.data,epoch=writerEpoch();
  const data={choice,ref:reference(choice,owner),version:roster().version,until:Math.floor(now())+lifetime};
  const doc=await foundry.documents.ChatMessage.create({whisper:[gm.id,owner.id],
    content:partyChatText(say("扎营申请 · 8 小时 · 等待指定 GM 复核（10 分钟内）",
      "Camp request · 8 hours · awaiting GM review (10 minutes)")),
    flags:{[scope]:{campRequest:data,writerEpoch:epoch}}});
  if (!doc || doc.author!==owner || !privatePair(doc,gm,owner)) throw new LabError("Uncertain");
  return doc;
}

async function pending(m:LabMessage) {
  requireDirector();
  if ((await ledger()).some(e=>e.request===m.id)) throw new LabError("Duplicate");
  const {owner,data}=authenticate(m);
  if (reference(data.choice,owner)!==data.ref) throw new LabError("Conflict");
  return {owner,data};
}
export async function approveCamp(m:LabMessage) {
  const {owner,data}=await pending(m);
  return camp(data.choice,{id:m.id,check:()=>{
    const live=authenticate(m);
    if (live.owner!==owner || digest(live.data)!==digest(data)) throw new LabError("Conflict");
  }});
}
export async function interruptCamp(m:LabMessage) {
  await turnWrite(async()=>{
    const {owner}=await pending(m),gm=game.user;
    const doc=await foundry.documents.ChatMessage.create({whisper:[gm.id,owner.id],
      content:partyChatText(say("遭遇打断 · 本次扎营未推进时间、未恢复。","Encounter interrupted camp. No time or recovery applied.")),
      flags:{[scope]:{campInterrupted:m.id}}});
    if (!doc || doc.author!==gm || !privatePair(doc,gm,owner)) throw new LabError("Uncertain");
  });
}
export function initCampRequests() {
  const mark=()=>{if (inEncounter()) lastEncounter=now();};
  Hooks.on("createCombat",mark);
  Hooks.on("updateCombat",mark);
  const handled=new WeakSet<LabMessage>();
  Hooks.on("renderChatMessageHTML",(m,html)=>{
    html.querySelectorAll("[data-camp-request]").forEach(node=>node.remove());
    if (!game.user.isGM || handled.has(m) || !m.getFlag(scope,"campRequest")) return;
    try {authenticate(m);} catch {return;}
    const add=(action:string,label:string,run:()=>Promise<unknown>)=>{
      button(html,action,async()=>{
        if (await run()!==false) {
          handled.add(m);
          await ui.chat.updateMessage(m);
        }
      },true);
      html.lastElementChild!.setAttribute("data-camp-request",action);
      html.lastElementChild!.textContent=label;
    };
    add("approve-camp",say("预览并批复","Review and approve"),()=>approveCamp(m));
    add("interrupt-camp",say("遭遇打断","Interrupt for encounter"),()=>interruptCamp(m));
  });
}
