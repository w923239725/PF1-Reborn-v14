import { z } from "zod";
import { character, cn, designated } from "../character/actor";
import { catalogById } from "../content/catalog";
import { extension } from "../governance/registry";
import { itemRefs, restricted } from "../governance/changes";
import { addGoods, commit, commitInTurn, goods, identifyInTurn, ledger, sameGoods, undo, type Entry } from "../economy/ledger";
import { turnWrite } from "../lab/turn";
import { t } from "../economy/trade";
import { checkGM, report, scope, writer } from "../lab/authority";
import { LabError } from "../lab/settlement";
import { disclosed } from "../library";
import { passiveBonuses, passiveConditions } from "../spells/effects";
import { skillModifier } from "../spells/cast";
import { button, confirm, esc, input } from "../spells/display";
import { appearance } from "./appearance";

type Item=foundry.documents.Item;
type Actor=foundry.documents.Actor;
const id=z.string().regex(/^[A-Za-z0-9]{16}$/);
const check=z.strictObject({actor:id,item:id,seal:id,revision:z.int().nonnegative(),day:z.int()});
const today=()=>Math.floor(game.time.worldTime/86400);
const skill=z.enum(["spellcraft","appraise"]);
const dc=z.int().min(1).max(999);
const say=(zh:string,en:string)=>cn()?zh:en;
const blocked=()=>new LabError("Blocked");
const validActor=(a:Actor)=>a.type!=="hazard" && !a.isToken && a.system.venue!=="market" && game.actors.get(a.id)===a;
export function appraisal(item:Item) {
  const s=item.system;
  const entry=catalogById.get(s.contentId??"")??extension(s.contentId??"");
  const cl=s.product?.recipe.cl??(entry?.type==="gear"?("pack" in entry?entry.cl:entry.magic?.cl):undefined);
  return {dc:dc.parse(s.identifyDC??(15+(cl??0))),skill:skill.parse(cl || s.technique?"spellcraft":"appraise")};
}
function current(item:Item,user:LabUser) {
  const a=item.parent;
  if (!a || !validActor(a) || a.items.get(item.id)!==item || item.type!=="gear" ||
      !item.visible || !item.testUserPermission(user,"OBSERVER") || !a.testUserPermission(user,"OWNER") ||
      (!user.isGM && !disclosed(a,user)) || item.system.identified!==false ||
      item.system.reserved || !item.system.quantity || item.system.equipped) throw blocked();
  return a;
}
export async function maskItem(item:Item,target:Actor,alias:string,difficulty:number) {
  checkGM();
  const original=goods(item),key=foundry.utils.randomID(),label=appearance({unidentifiedName:alias});
  if (alias.trim() && alias.trim()!==label) throw new LabError("Invalid");
  const info=appraisal(item);
  await commit("identify",undefined,()=>{
    const s=item.system;
    if (!validActor(target) || !target.isOwner || !item.isOwner || item.type!=="gear" || s.identified===false ||
        s.equipped || !s.quantity || s.reserved || !sameGoods(original,goods(item)) ||
        (item.parent?item.parent!==target || target.items.get(item.id)!==item:![...game.items].includes(item)) ||
        restricted(itemRefs(s)).length) throw blocked();
    if (item.parent) {
      const data=item.toObject();
      const flags=Reflect.get(data,"flags")??{};
      if (Object.entries(flags).some(([namespace,value])=>namespace!==scope ||
          Object.keys(value??{}).some(k=>k!=="financeStep")) || Reflect.get(data,"effects")?.length)
        throw new LabError("Manual");
    }
    // The replicated document is an inert shell. All real properties and DC stay in the GM ledger.
    const shell=new foundry.documents.Item({type:"gear",name:label,img:"icons/svg/item-bag.svg",
      system:{identified:false,unidentifiedName:label,seal:key,
        quantity:s.quantity,weight:s.weight,carried:s.carried}});
    const after=goods(shell);
    return {steps:[item.parent?{actor:target.id,id:item.id,kind:"item",before:original,after}:addGoods(target,after)],
      mask:{key,dc:dc.parse(difficulty),skill:info.skill,original},summary:`${t("mask")} · ${label}`};
  });
}
function secret(log:Entry[],item:Item) {
  const key=id.parse(item.system.seal);
  const entry=log.find(e=>e.phase==="done" && e.mask?.key===key);
  const s=entry?.steps[0];
  if (!entry?.mask || s?.kind!=="item" || s.id!==item.id || s.actor!==item.parent?.id ||
      !sameGoods(s.after,goods(item))) throw new LabError("Conflict");
  return entry.mask;
}
function bonus(a:Actor,key:"spellcraft"|"appraise") {
  if (!a.system.build) throw new LabError("Manual");
  const s=character(a).ranks.find(r=>r.id===key);
  if (!s || s.trained && !s.rank) throw new LabError("Manual");
  return {key,total:s.total+skillModifier(s,passiveBonuses(a),passiveConditions(a))};
}
function request(m:LabMessage) {
  checkGM();
  const u=m.author;
  if (!u || game.users.get(u.id)!==u || m.blind || !m.isContentVisible || game.messages.get(m.id)!==m ||
      !m.whisper.includes(u.id) || !m.whisper.includes(game.user.id) ||
      m.whisper.some(k=>k!==u.id && k!==game.user.id) ||
      !Array.isArray(m.rolls) || m.rolls.length || m.isRoll) throw blocked();
  return {u,value:check.parse(m.getFlag(scope,"identify"))};
}
function review(m:LabMessage) {
  const {u,value}=request(m);
  const item=game.actors.get(value.actor)?.items.get(value.item);
  if (!item || value.day!==today() || (item._stats.modifiedTime??0)!==value.revision || item.system.seal!==value.seal)
    throw new LabError("Conflict");
  return {item,a:current(item,u),u,value};
}
function revealInTurn(item:Item,m?:LabMessage,automatic=false) {
  checkGM();
  return commitInTurn("identify",m?.id,log=>{
    const a=current(item,game.user),record=secret(log,item);
    if (m) {
      const {item:live,u,value}=review(m);
      const checked=record.checks?.find(r=>r.request===m.id && r.user===u.id && r.day===value.day);
      if (item!==live || !checked || automatic && (checked.total<record.dc || game.settings.get(scope,"settlement")!=="auto")) throw blocked();
    } else if (automatic) throw blocked();
    return {steps:[{kind:"item",actor:a.id,id:item.id,before:goods(item),after:record.original}],
      reveal:record.key,summary:`${t("reveal")} · ${appearance(item.system)}`};
  });
}
export function reveal(item:Item,m?:LabMessage) {
  return turnWrite(()=>revealInTurn(item,m));
}
export async function attempt(item:Item) {
  const gm=writer(),user=game.user,a=current(item,user);
  const label=`${appearance(item.system)} · ${t("identify")}`;
  const data=check.parse({actor:a.id,item:item.id,revision:item._stats.modifiedTime??0,seal:item.system.seal,day:today()});
  if (!await confirm(t("identify"),`${label} · ${say("由 GM 掷骰，每件每天一次","GM rolls once per item per game day")}`)) return;
  if (writer()!==gm || current(item,user)!==a || (item._stats.modifiedTime??0)!==data.revision ||
      item.system.seal!==data.seal || today()!==data.day) throw new LabError("Conflict");
  if (!await foundry.documents.ChatMessage.create({whisper:[...new Set([gm.id,user.id])],
    content:`<p>${esc(label)}</p>`,flags:{[scope]:{identify:data}}}))
    throw new LabError("Uncertain");
}
async function configure(item:Item) {
  checkGM();
  const original=goods(item),info=appraisal(item);
  const targets=item.parent?[item.parent]:[...game.actors].filter(a=>a.isOwner && validActor(a));
  const data=await input(t(item.parent?"mask":"sealCopy"),`<p>${say("请先卸下物品。已见过的真名无法从玩家记忆中撤回。","Unequip first. Prior disclosures cannot be recalled.")}</p>
    <select name="recipient">${targets.map(a=>`<option value="${esc(a.id)}">${esc(a.name)}</option>`).join("")}</select>
    <label>${t("unidentified")}<input name="appearance" maxlength="100" value="${esc(appearance(item.system))}"></label>
    <label>${info.skill} DC<input name="dc" type="number" min="1" max="999" required value="${info.dc}"></label>`);
  if (!data) return;
  const a=targets.find(a=>a.id===data.recipient);
  if (!a || !sameGoods(original,goods(item))) throw new LabError("Conflict");
  await maskItem(item,a,String(data.appearance??""),Number(data.dc));
}
const adjudicating=new WeakMap<LabMessage,Promise<void>>();
export async function adjudicate(m:LabMessage) {
  await turnWrite(async()=>{
    let approved:Item|undefined;
    await identifyInTurn(async log=>{
      const {item,a,u,value}=review(m);
      const record=secret(log,item);
      if (record.checks?.some(r=>r.day===value.day) ||
          log.some(e=>e.mask?.checks?.some(r=>r.request===m.id))) throw new LabError("Duplicate");
      const mod=bonus(a,record.skill);
      const {total:die}=await new foundry.dice.Roll("1d20").evaluate({allowInteractive:false});
      if (!Number.isInteger(die) || die<1 || die>20) throw new LabError("InvalidRoll");
      const latest=review(m);
      if (latest.item!==item || latest.u!==u || latest.a!==a || latest.value.day!==value.day ||
          secret(log,item)!==record || bonus(a,record.skill).total!==mod.total) throw new LabError("Conflict");
      const total=die+mod.total;
      (record.checks??=[]).push({request:m.id,user:u.id,day:value.day,die,total});
      if (total>=record.dc && game.settings.get(scope,"settlement")==="auto") approved=item;
    });
    if (approved) await revealInTurn(approved,m,true);
  });
}
async function receipt(m:LabMessage,html:HTMLElement) {
  await adjudicating.get(m);
  const log=await ledger();
  const {u,value}=request(m);
  const entry=log.find(e=>e.mask?.key===value.seal),step=entry?.steps[0];
  if (!entry?.mask || step?.kind!=="item" || step.actor!==value.actor || step.id!==value.item) return;
  const record=entry.mask,verdict=record.checks?.find(r=>r.request===m.id && r.user===u.id && r.day===value.day);
  if (html.querySelector("[data-identification]")) return;
  if (!verdict) {
    if (record.checks?.some(r=>r.day===value.day)) {
      const note=html.ownerDocument.createElement("small");
      note.dataset.identification="duplicate";
      note.textContent=say("本日已尝试鉴定","Already checked today");html.append(note);
    }
    return;
  }
  const passed=verdict.total>=record.dc;
  const result=html.ownerDocument.createElement("strong");
  result.className="reborn-identification";
  result.dataset.identification=passed?"passed":"failed";
  const label=record.skill==="spellcraft"?say("法术辨识","Spellcraft"):say("估价","Appraise");
  result.textContent=`${label} · ${verdict.total} / DC ${record.dc} · ${passed?say("成功","Success"):say("失败","Failure")}`;
  html.append(result);
  if (!log.some(e=>e.request===m.id)) {
    const {item}=review(m);
    add(html,"reveal",()=>reveal(item,m));
  }
}
function latestReveal(item:Item,log:Entry[]) {
  const last=log.filter(e=>e.phase!=="undone").at(-1);
  return last?.phase==="done" && last.reveal && last.steps.some(s=>s.kind==="item" &&
    s.id===item.id && s.actor===item.parent?.id && sameGoods(s.after,goods(item)))?last:undefined;
}
function add(root:HTMLElement,key:string,fn:()=>Promise<unknown>) {
  button(root,key,fn);root.lastElementChild!.textContent=t(key);
}
export function initIdentification() {
  Hooks.on("renderGearSheet",({item},html)=>{
    if (item.type!=="gear" || item.parent?.isToken || item.system.reserved) return;
    const root=html.querySelector<HTMLElement>(".reborn-card");
    if (!root || root.dataset.identifyControls) return;
    root.dataset.identifyControls="1";
    if (item.system.identified===false) {
      if (item.parent?.isOwner) add(root,"identify",()=>attempt(item));
      if (designated()) add(root,"reveal",()=>reveal(item));
    } else if (item.isOwner && designated()) {
      add(root,item.parent?"mask":"sealCopy",()=>configure(item));
      if (item.parent && item.getFlag(scope,"financeStep")) void ledger().then(log=>{
        const last=latestReveal(item,log);
        if (!last || !designated() || item.parent?.items.get(item.id)!==item) return;
        add(root,"undoReveal",async()=>{
          if (latestReveal(item,await ledger())?.id!==last.id) throw new LabError("Conflict");
          if (await confirm(t("undoReveal"),last.summary)) await undo(last.id);
        });
      }).catch(report);
    }
  });
  Hooks.on("renderChatMessageHTML",(m,html)=>{
    if (!designated() || !m.isContentVisible || m.blind) return;
    const flag=m.getFlag(scope,"identify");
    if (!flag || !check.safeParse(flag).success) return;
    void receipt(m,html).catch(error=>{
      if (error instanceof LabError && ["Blocked","Conflict"].includes(error.code)) return;
      report(error);
    });
  });
  Hooks.on("createChatMessage",m=>{
    if (!designated() || !m.getFlag(scope,"identify") || adjudicating.has(m)) return;
    const write=adjudicate(m).catch(error=>{
      if (!(error instanceof LabError && error.code==="Duplicate")) report(error);
    });
    adjudicating.set(m,write);
    void write.then(()=>{
      adjudicating.delete(m);
      if (designated() && m.isContentVisible) return ui.chat.updateMessage(m);
    }).catch(report);
  });
}
