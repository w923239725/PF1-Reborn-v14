import { character, cn, designated, invalidateHealth, stamp, type Actor } from "../character/actor";
import { animal, animalStats, companionHP } from "../character/companion";
import { drainedLevels } from "../character/stature";
import { healthState, manualMax } from "../depth/health";
import { equal } from "../economy/ledger";
import { currentRequest, requireDirector, scope, writer, writerEpoch } from "../lab/authority";
import { pending } from "../lab/battle-state";
import { LabError } from "../lab/settlement";
import { turnWrite } from "../lab/turn";
import { searchable } from "../library";
import { button, esc, input } from "../spells/display";
import { masterSchema, type MasterLink, type Pet } from "./types";
import { timedAbilityBoosts } from "../time/effects";

const kinds=masterSchema.shape.kind.options;
const say=(zh:string,en:string)=>cn()?zh:en;
const name=(k:MasterLink["kind"])=>cn()?({companion:"动物伙伴",familiar:"魔宠",mount:"坐骑",eidolon:"幻灵"})[k]:k;
type Choice=Pick<MasterLink,"kind"|"master"|"offset"|"growth"|"evolutionPoints">;
const conflict=()=>new LabError("Conflict");
const validMaster=(a:Actor)=>a.type==="character" && !a.isToken && !a.system.masterLink && !a.system.bond && a.isOwner && searchable(a);
export function followerOwnership(master:Actor) {
  const owners=[...game.users.values()].filter(u=>!u.isGM && master.testUserPermission(u,"OWNER"));
  return {...Object.fromEntries(owners.map(u=>[u.id,3])),default:0};
}
export function deriveLink(master:Actor,choice:Choice,max=master.system.hp.max):MasterLink {
  const hero=master.system.build?character(master):undefined;
  const base=hero?(choice.kind==="companion"?hero.companion:hero.level):master.system.creature?.level??master.system.battle.level;
  const level=base+choice.offset;
  const familiar=choice.kind==="familiar";
  const {master:owner,kind,offset,growth}=choice;
  return masterSchema.parse({master:owner,kind,offset,growth,rank:Math.min(20,Math.max(0,level)),suspended:level<1,
    halfHP:familiar?Math.max(1,Math.floor(max/2)):1,
    ranks:familiar?Object.fromEntries((hero?.ranks??[]).filter(r=>r.rank>0).map(r=>[r.id,r.rank])):{},
    evolutionPoints:choice.kind==="eidolon"?choice.evolutionPoints:0});
}
const writing=new WeakMap<Actor,MasterLink|null>();
export function internalLink(a:Actor,next:MasterLink|null|undefined,userId:string) {
  if (!writing.has(a) || userId!==game.user.id || !equal(next,writing.get(a))) return false;
  requireDirector();
  return true;
}
export function occupied(pet:Actor,master?:Actor) {
  const ids=new Set([pet.id,master?.id,pet.system.masterLink?.master,pet.system.bond?.master].filter((s):s is string=>!!s));
  return [...game.combats].some(c=>(c.started || pending(c)) && c.turns.some(p=>ids.has(p.actor?.id??p.token?.actorId??"")));
}
function mayBind(pet:Actor,master?:Actor) {
  requireDirector();
  if (!pet.isOwner || pet.type!=="npc" || pet.isToken || pet.system.venue!=="none" || pet.system.build || pet.system.bond ||
      game.actors.get(pet.id)!==pet || master && (!validMaster(master) || game.actors.get(master.id)!==master) ||
      occupied(pet,master)) throw new LabError("Blocked");
}
function freezeCompanion(pet:Actor,next:MasterLink) {
  if (next.suspended && next.kind==="companion") {
    const prior=animal(pet.system);
    if (prior) return {...next,paused:{rank:prior.rank,growth:prior.growth}};
  }
  return next;
}
function companionMax(link:Pet,s:Actor["system"],drain:number,boosts:ReturnType<typeof timedAbilityBoosts>) {
  return Math.max(1,companionHP(link.rank,s.rulings,animalStats(link,undefined,s,undefined,boosts).values.hp)-5*drain);
}
function linkedHP(pet:Actor,next:MasterLink|null) {
  const {hp}=pet.system;
  if (next?.paused || healthState(pet)==="dead") return hp.value;
  const raw=pet.toObject().system;
  const candidate={...raw,masterLink:next};
  const link=animal(candidate),drain=drainedLevels(pet);
  const boosts=timedAbilityBoosts(pet);
  const max=link?companionMax(link,raw,drain,boosts):manualMax(candidate,raw,drain,boosts.con);
  return Math.min(max,hp.value+max-hp.max);
}
export function legacyCompanionVitals(pet:Actor,rank:number) {
  const s=pet.system,{bond,hp}=s;
  const dead=healthState(pet)==="dead";
  if (!bond || !rank || rank===bond.rank || dead) return {value:hp.value,dead};
  const drain=drainedLevels(pet);
  const boosts=timedAbilityBoosts(pet);
  const before=companionMax({rank:bond.rank,growth:7},s,drain,boosts);
  const after=companionMax({rank,growth:7},s,drain,boosts);
  return {value:Math.min(after,hp.value+after-before),dead};
}
function syncedLink(pet:Actor,prior:MasterLink,master?:Actor,max?:number) {
  return freezeCompanion(pet,master && validMaster(master)?deriveLink(master,prior,max):{...prior,suspended:true,ranks:{}});
}
export function followerPreview(pet:Actor,master:Actor,max:number) {
  const {masterLink,bond,hp}=pet.system;
  if (masterLink) {
    const next=syncedLink(pet,masterLink,master,max);
    return {value:equal(next,masterLink)?hp.value:linkedHP(pet,next),masterLink:next,bond,suspended:next.suspended};
  }
  if (!bond) throw conflict();
  const rank=character(master).companion;
  const {value}=legacyCompanionVitals(pet,rank);
  return {value,masterLink,bond:rank?{master:bond.master,rank}:{...bond,suspended:true},suspended:!rank};
}
async function writeLink(pet:Actor,next:MasterLink|null) {
  const hp=linkedHP(pet,next);
  const patch:Record<string,unknown>={"system.==masterLink":next};
  if (healthState(pet)==="dead") patch["system.survival.dead"]=true;
  if (hp!==pet.system.hp.value) Object.assign(patch,{"system.hp.value":hp},invalidateHealth);
  writing.set(pet,next);
  try {
    if (!await pet.update(patch) ||
        !equal(pet.system.masterLink,next) || pet.system.hp.value!==hp ||
        patch["system.survival.dead"] && !pet.system.survival.dead) throw new LabError("Uncertain");
  } finally {writing.delete(pet);}
}
export async function setMaster(pet:Actor,expected:string,choice:Choice|null,request?:LabMessage) {
  requireDirector();
  await turnWrite(async()=>{
    const master=choice?game.actors.get(choice.master):undefined;
    if (stamp(pet)!==expected || choice && !master) throw conflict();
    mayBind(pet,master);
    if (request) verifyRequest(request,pet,master);
    await writeLink(pet,master && choice?freezeCompanion(pet,deriveLink(master,choice)):null);
  });
}
export async function syncFollower(pet:Actor) {
  if (!pet.system.masterLink) return;
  const prior=masterSchema.parse(pet.system.masterLink);
  const master=game.actors.get(prior.master);
  if (occupied(pet,master)) return;
  const next=syncedLink(pet,prior,master);
  if (equal(next,prior)) return;
  mayBind(pet,master && validMaster(master)?master:undefined);
  await writeLink(pet,next);
}
function verifyRequest(m:LabMessage,pet:Actor,master?:Actor) {
  requireDirector();
  currentRequest(m);
  const author=m.author,old=pet.system.masterLink;
  if (!author || author.isGM || game.users.get(author.id)!==author || game.messages.get(m.id)!==m || m.blind ||
      !m.isContentVisible || !m.whisper.includes(game.user.id) || m.getFlag(scope,"linkRequest")!==pet.id ||
      !pet.testUserPermission(author,"OWNER") || old && !game.actors.get(old.master)?.testUserPermission(author,"OWNER") ||
      master && !master.testUserPermission(author,"OWNER")) throw new LabError("Blocked");
}
async function requestLink(a:Actor) {
  const gm=writer();
  if (game.user.isGM || !a.isOwner || !searchable(a) || occupied(a) ||
      a.system.masterLink && !game.actors.get(a.system.masterLink.master)?.isOwner) throw new LabError("Blocked");
  const message=await foundry.documents.ChatMessage.create({whisper:[gm.id,game.user.id],
    content:esc(say("申请调整随从绑定","Request follower link review")),flags:{[scope]:{linkRequest:a.id,writerEpoch:writerEpoch()}}});
  if (!message) throw new LabError("Uncertain");
}
export function initFollowers() {
  Hooks.on("renderChatMessageHTML",(m,html)=>{
    const id=m.getFlag(scope,"linkRequest");
    if (!designated() || typeof id!=="string" || !m.isContentVisible || !m.whisper.includes(game.user.id)) return;
    const pet=game.actors.get(id);
    if (!pet || pet.type!=="npc" || !m.author || m.author.isGM || !pet.testUserPermission(m.author,"OWNER")) return;
    button(html,"approveFollower",()=>edit(pet,m));
    html.lastElementChild!.textContent=`${say("审核绑定","Review link")} · ${pet.name}`;
  });
}
async function edit(pet:Actor,request?:LabMessage) {
  mayBind(pet);
  if (request) verifyRequest(request,pet);
  const expected=stamp(pet),v=pet.system.masterLink;
  const roles=pet.system.creature?.traits??[];
  const suggested=v?.kind??(roles.includes("familiar")?"familiar":"companion");
  const masters=[...game.actors].filter(a=>validMaster(a) && (!request || !!request.author && a.testUserPermission(request.author,"OWNER")));
  const data=await input(say("随从绑定","Follower link"),
    `<label>${say("主人","Master")}<select name="master"><option value="">${say("解除","Unlink")}</option>`+
    masters.map(m=>`<option value="${m.id}" ${v?.master===m.id?"selected":""}>${esc(m.name)}</option>`).join("")+
    `</select></label><select name="kind">${kinds.map(k=>`<option value="${k}" ${k===suggested?"selected":""}>${name(k)}</option>`).join("")}</select>
    ${roles.includes("companion") || roles.includes("familiar")?`<small>${say("原卡并非随从成长表；请核对伙伴成长或特殊魔宠资格。","Check companion progression or familiar eligibility separately from the base creature.")}</small>`:""}
    <label>${say("有效等级调整","Effective level offset")} <input type="number" min="-20" max="20" name="offset" value="${v?.offset??0}"></label>
    <label>${say("动物伙伴成长","Animal progression")}<select name="growth"><option value="7">${say("狼 · 7级","Wolf · 7")}</option>
    <option value="4" ${v?.growth===4?"selected":""}>${say("小型猫科 · 4级","Small cat · 4")}</option></select></label>
    <label>${say("幻灵进化点（预留）","Eidolon evolution points (reserved)")}<input name="points" type="number" min="0" max="100" value="${v?.evolutionPoints??0}"></label>`);
  if (!data) return;
  const kind=kinds.find(k=>k===data.kind),growth=Number(data.growth);
  if (!kind || growth!==4 && growth!==7 || data.master && !masters.some(m=>m.id===data.master)) throw conflict();
  await setMaster(pet,expected,data.master?{master:String(data.master),kind,growth,offset:Number(data.offset),evolutionPoints:Number(data.points)}:null,request);
}
export function followerControl(a:Actor,bar:HTMLElement) {
  if (a.type!=="npc" || !a.isOwner || a.isToken || a.system.build || a.system.bond || a.system.venue!=="none" ||
      game.user.isGM && !designated() || !searchable(a)) return;
  button(bar,"masterLink",()=>game.user.isGM?edit(a):requestLink(a));
  const link=a.system.masterLink;
  bar.lastElementChild!.textContent=link?`${name(link.kind)} · ${link.suspended?say("暂停","Suspended"):link.rank}`:say("绑定随从","Link follower");
  if (!game.user.isGM) bar.lastElementChild!.textContent=say("申请调整绑定","Request link review");
  if (link?.kind==="familiar") bar.lastElementChild!.setAttribute("title",Object.entries(link.ranks).map(([k,n])=>`${k}: ${n}`).join(" · "));
}
