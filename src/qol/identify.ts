import { z } from "zod";
import { character, cn, designated } from "../character/actor";
import { catalogById } from "../content/catalog";
import { extension } from "../governance/registry";
import { itemRefs, restricted } from "../governance/changes";
import { addGoods, commit, goods, ledger, sameGoods, undo, type Entry } from "../economy/ledger";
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
const check=z.strictObject({actor:id,item:id,seal:id,revision:z.int().nonnegative()});
const skill=z.enum(["spellcraft","appraise"]);
const dc=z.int().min(1).max(999);
const say=(zh:string,en:string)=>cn()?zh:en;
const blocked=()=>new LabError("Blocked");
const validActor=(a:Actor)=>!a.isToken && a.system.venue!=="market" && game.actors.get(a.id)===a;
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
      system:{identified:false,unidentifiedName:label,identifySkill:info.skill,seal:key,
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
function bonus(a:Actor,item:Item) {
  const key=skill.parse(item.system.identifySkill);
  if (!a.system.build) throw new LabError("Manual");
  const s=character(a).ranks.find(r=>r.id===key);
  if (!s || s.trained && !s.rank) throw new LabError("Manual");
  return {key,total:s.total+skillModifier(s,passiveBonuses(a),passiveConditions(a))};
}
function review(m:LabMessage) {
  checkGM();
  const u=m.author;
  if (!u || game.users.get(u.id)!==u || m.blind || !m.isContentVisible || game.messages.get(m.id)!==m ||
      !m.whisper.includes(u.id) || !m.whisper.includes(game.user.id)) throw blocked();
  const value=check.parse(m.getFlag(scope,"identify"));
  const item=game.actors.get(value.actor)?.items.get(value.item);
  if (!item || (item._stats.modifiedTime??0)!==value.revision || item.system.seal!==value.seal) throw new LabError("Conflict");
  const a=current(item,u),roll=m.rolls?.[0];
  if (m.rolls.length!==1 || roll.formula!=="1d20" || !roll.toJSON().evaluated || roll.dice.length!==1 ||
      roll.dice[0].faces!==20 || roll.dice[0].values.length!==1 || roll.dice[0].values[0]!==roll.total ||
      !Number.isInteger(roll.total) || roll.total<1 || roll.total>20) throw new LabError("InvalidRoll");
  return {item,total:roll.total+bonus(a,item).total};
}
export async function reveal(item:Item,m?:LabMessage,automatic=false) {
  checkGM();
  await commit("identify",m?.id,log=>{
    const a=current(item,game.user),record=secret(log,item);
    if (m) {
      const checked=review(m);
      if (item!==checked.item || automatic && (checked.total<record.dc || game.settings.get(scope,"settlement")!=="auto")) throw blocked();
    } else if (automatic) throw blocked();
    return {steps:[{kind:"item",actor:a.id,id:item.id,before:goods(item),after:record.original}],
      reveal:record.key,summary:`${t("reveal")} · ${appearance(item.system)}`};
  });
}
export async function attempt(item:Item) {
  const gm=writer(),user=game.user,a=current(item,user),mod=bonus(a,item);
  const label=`${appearance(item.system)} · ${mod.key==="spellcraft"?say("法术辨识","Spellcraft"):say("估价","Appraise")}`;
  const data=check.parse({actor:a.id,item:item.id,revision:item._stats.modifiedTime??0,seal:item.system.seal});
  if (!await confirm(t("identify"),`${label} · 1d20 ${mod.total>=0?"+":""}${mod.total}`)) return;
  const roll=await new foundry.dice.Roll("1d20").evaluate({allowInteractive:true});
  if (writer()!==gm || current(item,user)!==a || (item._stats.modifiedTime??0)!==data.revision ||
      bonus(a,item).total!==mod.total) throw new LabError("Conflict");
  if (!await foundry.documents.ChatMessage.create({rolls:[roll],whisper:[...new Set([gm.id,user.id])],
    content:`<p>${esc(label)} · ${roll.total+mod.total}</p>`,flags:{[scope]:{identify:data}}}))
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
type Verdict={total:number;dc:number};
const adjudicating=new WeakMap<LabMessage,Promise<Verdict|undefined>>();
async function automaticReveal(m:LabMessage):Promise<Verdict> {
  const log=await ledger();
  const {item,total}=review(m);
  const {dc}=secret(log,item);
  if (total>=dc && game.settings.get(scope,"settlement")==="auto") await reveal(item,m,true);
  return {total,dc};
}
async function receipt(m:LabMessage,html:HTMLElement) {
  // Chat can render twice while auto-reveal is writing its receipt. Never race that write.
  const auto=await adjudicating.get(m);
  checkGM();
  if (m.blind || !m.isContentVisible || !m.whisper.includes(game.user.id)) return;
  const pending=auto && auto.total>=auto.dc?undefined:review(m);
  const verdict=auto??(pending && {total:pending.total,dc:secret(await ledger(),pending.item).dc});
  checkGM();
  if (!verdict || !m.isContentVisible || m.blind || !m.whisper.includes(game.user.id)) return;
  const passed=verdict.total>=verdict.dc;
  if (html.querySelector("[data-identification]")) return;
  const result=html.ownerDocument.createElement("strong");
  result.className="reborn-identification";
  result.dataset.identification=passed?"passed":"failed";
  result.textContent=`${verdict.total} / DC ${verdict.dc} · ${passed?say("成功","Success"):say("失败","Failure")}`;
  html.append(result);
  if (pending) add(html,"reveal",()=>reveal(pending.item,m));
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
      if (item.parent && item.getFlag(scope,"financeStep")) add(root,"undoReveal",async()=>{
        const last=(await ledger()).filter(e=>e.phase!=="undone").at(-1);
        if (!last?.reveal || !last.steps.some(s=>s.kind==="item" && s.id===item.id && s.actor===item.parent?.id))
          throw new LabError("Conflict");
        if (await confirm(t("undoReveal"),last.summary)) await undo(last.id);
      });
    }
  });
  Hooks.on("renderChatMessageHTML",(m,html)=>{
    if (!designated() || !m.getFlag(scope,"identify") || !m.isContentVisible || m.blind) return;
    void receipt(m,html).catch(error=>{
      if (error instanceof LabError && ["Blocked","Conflict"].includes(error.code)) return;
      report(error);
    });
  });
  Hooks.on("createChatMessage",m=>{
    if (!designated() || !m.getFlag(scope,"identify") || game.settings.get(scope,"settlement")!=="auto" || adjudicating.has(m)) return;
    const write=automaticReveal(m).catch(error=>{report(error);return undefined;});
    adjudicating.set(m,write);
    void write.finally(()=>adjudicating.delete(m));
  });
}
