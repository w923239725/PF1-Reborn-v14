import { z } from "zod";
import { projectSystem, stamp, type Actor } from "../character/actor";
import { coins, load, type Wallet } from "../character/rules";
import { stature } from "../character/stature";
import { sealedLocaleItem } from "../content/actor-locale";
import { canEquip } from "../content/crb2/gear";
import { itemView, readableItem } from "../content/view";
import { account, addGoods, assertInventory, assertNative, commitInTurn, goods, quantityStep, sameGoods,
  type Draft, type Step } from "../economy/ledger";
import { total, wallet } from "../economy/pricing";
import { id, quantity } from "../economy/shop/config";
import { tradable, transfer } from "../economy/trade";
import { itemRefs } from "../governance/changes";
import { decision } from "../governance/policy";
import { visibleSource } from "../governance/registry";
import { requireDirector, scope, writerEpoch } from "../lab/authority";
import { limitedGear } from "../lab/capacity";
import { LabError } from "../lab/settlement";
import { digest } from "../lab/stamp";
import { turnWrite } from "../lab/turn";
import { disclosed } from "../library";
import { pick } from "../picker";
import { carriedInventory, loadMode, previewLoad } from "../quarter/load";
import { attends, burden } from "../quarter/state";
import { confirm, esc, input } from "../spells/display";
import { playMode } from "../ux/exploration";
import { encounterEpoch, registerRequest, sendRequest, type Review } from "../ux/requests";
import { say } from "../ux/settings";
import type { SheetContext } from "./contract";
import { buildCreation, creation } from "./inventory-create-data";
import { capacity, movable, packing, packingFlag, packingKey } from "./inventory-packing";

type Item=foundry.documents.Item;
const blocked=()=>new LabError("Blocked");
const conflict=()=>new LabError("Conflict");
const proof=z.string().regex(/^[a-f0-9]{64}$/);
const command=z.discriminatedUnion("kind",[
  z.strictObject({kind:z.literal("add"),value:creation}),
  z.strictObject({kind:z.literal("split"),item:id,quantity}),
  z.strictObject({kind:z.literal("give"),item:id,quantity,target:id,targetProof:proof}),
  z.strictObject({kind:z.literal("equip"),item:id,equipped:z.boolean()}),
  z.strictObject({kind:z.literal("carry"),roots:z.array(id).min(1).max(100),carried:z.boolean()}),
  z.strictObject({kind:z.literal("move"),item:id,parent:id.or(z.literal(""))}),
  z.strictObject({kind:z.literal("quantity"),item:id,quantity:z.int().min(0).max(1000000)}),
  z.strictObject({kind:z.literal("coin"),coin:z.enum(coins),value:z.int().min(0).max(100000000)}),
  z.strictObject({kind:z.literal("convert"),coin:z.enum(["cp","sp","gp"])})
]);
const request=z.strictObject({actor:id,revision:proof,action:command});
type Request=z.infer<typeof request>;
const channel="inventory";
export const unique=(item:Item)=>item.system.product?.recipe?.kind==="wand" || limitedGear(item) ||
  item.getFlag?.(scope,"techniqueUses")!=null || !item.system.product && (!!item.system.details?.maximum ||
    !!item.system.details?.charges || item.system.details?.actions?.some(a=>a.technique?.uses>0)===true);

export function convertCoins(before:Wallet,coin:keyof Wallet) {
  const after=wallet.parse(before);
  for (let index=coins.indexOf(coin);index>0;index--) {
    const low=coins[index],high=coins[index-1];
    const count=Math.floor(after[low]/10);
    after[low]-=count*10;
    after[high]+=count;
  }
  if (!wallet.safeParse(after).success || total(before)!==total(after)) throw new LabError("InvalidNumber");
  return after;
}

function accessible(a:Actor,user:LabUser,owner:boolean) {
  if (a.isToken || Reflect.get(a,"pack") || game.actors.get(a.id)!==a || !a.visible ||
      !a.testUserPermission(user,owner?"OWNER":"OBSERVER") || a.system.secret || a.system.bond ||
      a.system.masterLink || !user.isGM && !disclosed(a,user)) return false;
  if (!owner && game.settings.get(scope,"partyRoster")?.version && !attends(a)) return false;
  if (owner && user.isGM && a.type==="loot") return a.system.venue==="loot" && !a.hasPlayerOwner;
  return (!a.system.venue || a.system.venue==="none") &&
    (a.type==="character" || owner && user.isGM && a.type==="npc");
}
export function canTransact(ctx:SheetContext) {
  return ctx.editable && (!ctx.viewer.isGM || ctx.gm) && ctx.mode==="free" &&
    !!game.settings.get(scope,"economy") && !game.settings.get(scope,"externalTrade") &&
    accessible(ctx.actor,ctx.viewer,true);
}

function revision(a:Actor) {
  return digest([a.uuid,a.name,a._stats?.modifiedTime,stamp(a),packingFlag(a),loadMode(),burden(a.id),
    writerEpoch(),encounterEpoch(),playMode(a),[...a.items].filter(i=>i.type==="gear").map(i=>[
      i.id,i._stats?.modifiedTime,i.getFlag(scope,"locked"),i.getFlag(scope,"tradeGood"),i.getFlag(scope,"techniqueUses"),
      a.getFlag(scope,`techniqueUses.${i.id}`)])]);
}

function checkLoad(a:Actor,pounds:number,steps?:Step[],links?:string) {
  if (!Number.isFinite(pounds) || pounds<0) throw blocked();
  if (!pounds && !steps || a.type==="loot" || loadMode()==="off") return;
  if (steps) a=projectItems(a,steps);
  const extra=burden(a.id)+pounds;
  if (a.system.build) {
    if (previewLoad(a,extra,links).band==="over") throw blocked();
  } else if (a.system.npcScores?.str!=null) {
    const body=stature(a),bag=carriedInventory(a,extra,links);
    const strength=Math.max(0,a.system.npcScores.str+body.str+(bag.boosts?.str??0)-(a.system.abilityDrain?.str??0));
    if (load(strength,body.current,bag).category==="over") throw blocked();
  } else if (loadMode()==="strict") {
    if (pounds || !steps) throw blocked();
    for (const step of steps) {
      if (step.actor!==a.id || step.kind!=="item" || !step.after) continue;
      const s=a.items.get(step.id)?.system;
      if (!s || s.weight!==0 || s.details?.changes?.some(r=>r.target==="str")) throw blocked();
    }
  }
}

// Replace only the recipient's affected rows. The same projected collection
// supplies both weight and rules, including the contents of newly carried bags.
function projectItems(a:Actor,steps:Step[]) {
  const items=new Map([...a.items].map(i=>[i.id,i]));
  for (const step of steps) {
    if (step.kind!=="item" || step.actor!==a.id || !step.after) continue;
    const {name,img,system}=step.after;
    items.set(step.id,new foundry.documents.Item({_id:step.id,type:"gear",name,img,system}));
  }
  return projectSystem(a,{},{
    get:id=>items.get(id),[Symbol.iterator]:()=>items.values()
  });
}

function available(a:Actor,item:Item|undefined,user:LabUser):asserts item is Item {
  if (!item || item.parent!==a || a.items.get(item.id)!==item || item.type!=="gear" || !item.isOwner ||
      !readableItem(item) || !item.testUserPermission(user,"OBSERVER") || sealedLocaleItem(item) ||
      item.system.reserved || item.getFlag(scope,"locked") || Reflect.get(item.system,"private") ||
      Reflect.get(item.system,"secret")) throw blocked();
}
function allowed(system:Parameters<typeof itemRefs>[0],actor:Actor,user:LabUser) {
  const check=decision(undefined,undefined,user);
  for (const ref of itemRefs(system)) {
    if (check(ref).reason || !visibleSource(ref,check,user)) throw blocked();
    for (const reader of game.users.values()) {
      if (!actor.testUserPermission(reader,"OBSERVER")) continue;
      const readerCheck=decision(undefined,undefined,reader);
      if (readerCheck(ref).reason || !visibleSource(ref,readerCheck,reader)) throw blocked();
    }
  }
}
function weight(unit:number,count:number) {
  if (!Number.isFinite(unit) || unit<0 || unit>1000000) throw blocked();
  return Math.round(unit*100)*count/100;
}
const gear=(a:Actor)=>[...a.items].filter(i=>i.type==="gear");

function placement(a:Actor,user:LabUser,item:Item,parent:string) {
  if (a.type==="loot" || !movable(item)) throw blocked();
  const existing=gear(a).filter(i=>i.id!==item.id);
  const all=[...existing,item],before=packing(all,packingFlag(a)),links=new Map(before.parents);
  const old=links.get(item.id);
  if (old) available(a,a.items.get(old),user);
  const bag=parent?a.items.get(parent):undefined;
  if (parent) {
    available(a,bag,user);
    if (!movable(bag) || bag.system.quantity!==1 || capacity(bag)==null) throw blocked();
    links.set(item.id,parent);
  } else links.delete(item.id);
  const value=JSON.stringify([...links]),next=packing(all,value);
  if (next.parents.size!==links.size || (next.parents.get(item.id)??"")!==parent) throw blocked();
  for (let key=parent;key;key=next.parents.get(key)??"") {
    available(a,a.items.get(key),user);
    if (next.overloaded.has(key)) throw blocked();
  }
  let delta=0;
  if (a.items.get(item.id)===item) {
    if ((old??"")===parent) throw blocked();
    for (const member of before.branch(item)) {
      available(a,member,user);
      const {weight:unit,quantity:n}=member.system;
      delta+=weight(next.weights.get(member.id)??unit,n)-weight(before.weights.get(member.id)??unit,n);
    }
    if (item.system.carried && delta>0) checkLoad(a,delta);
  }
  return {value,label:bag?itemView(bag).name:say("背包顶层","Outside")};
}

type Plan=Draft & {place?:{id:string;value:string};move?:string};
function plan(a:Actor,user:LabUser,action:Request["action"]):Plan {
  if (action.kind==="add") {
    const {name,description,system}=buildCreation(action.value,a,user);
    const product=new foundry.documents.Item({type:"gear",name,img:"icons/svg/item-bag.svg",system});
    allowed(product.system,a,user);
    const step=addGoods(a,goods(product));
    if (step.kind!=="item") throw blocked();
    const target=action.value.container;
    const dest=target?placement(a,user,new foundry.documents.Item({_id:step.id,type:"gear",name,system}),target):undefined;
    checkLoad(a,0,[step],dest?.value);
    return {summary:`${a.name} · ${say("添加","Add")} ${name} × ${action.value.quantity}${dest?` → ${dest.label}`:""}\n${description}`,
      steps:[step],place:dest?{id:step.id,value:dest.value}:undefined};
  }
  if (action.kind==="coin" || action.kind==="convert") {
    const before=wallet.parse(a.system.wallet),after=action.kind==="coin"?
      wallet.parse({...before,[action.coin]:action.value}):convertCoins(before,action.coin);
    if (coins.every(k=>before[k]===after[k])) throw blocked();
    checkLoad(a,Math.max(0,coins.reduce((n,k)=>n+after[k]-before[k],0))/50);
    return {summary:`${a.name} · ${coins.map(k=>`${k}: ${before[k]} → ${after[k]}`).join(" · ")}`,
      steps:[{kind:"wallet",actor:a.id,before,after}]};
  }
  const bags=packing(gear(a),packingFlag(a));
  if (action.kind==="carry") {
    const steps:Step[]=[],names:string[]=[];
    if (a.type==="loot" || new Set(action.roots).size!==action.roots.length) throw blocked();
    for (const id of action.roots) {
      const root=a.items.get(id);
      available(a,root,user);
      if (bags.parents.has(id)) throw blocked();
      for (const i of bags.branch(root)) {
        available(a,i,user);
        if (!movable(i) || i.system.carried===action.carried || steps.length>=200) throw blocked();
        allowed(i.system,a,user);
        const before=goods(i);
        steps.push({kind:"item",actor:a.id,id:i.id,before,after:{...before,system:{...before.system,carried:action.carried}}});
        names.push(itemView(i).name);
      }
    }
    if (action.carried) checkLoad(a,0,steps);
    return {summary:`${a.name} · ${action.carried?say("拾回","Carry"):say("卸下","Drop")} · ${names.join(", ")}`,steps};
  }
  const item=a.items.get(action.item);
  available(a,item,user);
  const s=item.system;
  allowed(s,a,user);
  const title=`${a.name} · ${itemView(item).name}`;
  if (action.kind==="move") {
    const dest=placement(a,user,item,action.parent);
    return {summary:`${title} → ${dest.label}`,steps:[],move:dest.value};
  }
  if (bags.parents.has(item.id) || bags.children.has(item.id)) throw blocked();
  if (action.kind==="equip") {
    if (a.type==="loot" || s.equipped===action.equipped || action.equipped && !canEquip(a,item.id,s)) throw blocked();
    const before=goods(item),after={...before,system:{...before.system,equipped:action.equipped}};
    return {summary:`${title} · ${action.equipped?say("装备","Equip"):say("卸装","Unequip")}`,
      steps:[{kind:"item",actor:a.id,id:item.id,before,after}]};
  }
  const n=action.quantity;
  if (action.kind==="quantity") {
    if (s.equipped || unique(item) || s.quantity===n) throw blocked();
    const steps=[quantityStep(a,item.id,n-s.quantity)];
    if (s.carried && n>s.quantity) checkLoad(a,0,steps);
    return {summary:`${title} · ${s.quantity} → ${n}`,steps};
  }
  if (!movable(item) || !s.carried || !tradable(item) || n>s.quantity || unique(item) && s.quantity!==1) throw blocked();
  if (action.kind==="give") {
    if (item.getFlag(scope,"techniqueUses")!=null && !limitedGear(item)) throw blocked();
    const target=account(action.target);
    allowed(s,target,user);
    const transferPlan=transfer(a,target,item.id,n,0);
    checkLoad(target,0,transferPlan.steps);
    return transferPlan;
  }
  if (unique(item) || n>=s.quantity) throw blocked();
  const source=quantityStep(a,item.id,-n),before=source.before!;
  return {summary:`${title} · ${say("拆分","Split")} ${s.quantity} → ${s.quantity-n} + ${n}`,
    steps:[source,addGoods(a,{...before,system:{...before.system,quantity:n}})]};
}

function prepare(data:Request,user:LabUser) {
  const {action}=data,a=account(data.actor),to=action.kind==="give"?account(action.target):undefined;
  const flags=packingFlag(a),original=stamp(a);
  function verify(cursor=0) {
    assertNative("trade");
    assertInventory(a);
    if (!accessible(a,user,true) || playMode(a)!=="free" || packingFlag(a)!==flags ||
        to && (a===to || !accessible(to,user,false) || playMode(to)!=="free")) throw blocked();
    if (!cursor && revision(a)!==data.revision ||
        cursor<2 && action.kind==="give" && to && revision(to)!==action.targetProof) throw conflict();
  }
  verify();
  const reviewed=plan(a,user,action);
  function recheck(steps:Step[],cursor=0) {
    verify(cursor);
    for (const step of steps) if (step.kind==="item" && step.after) allowed(step.after.system,account(step.actor),user);
    if (action.kind==="add") buildCreation(action.value,a,user);
    if (!cursor && "item" in action) available(a,a.items.get(action.item),user);
    if (!cursor && action.kind==="carry") for (const s of steps) if (s.kind==="item") available(a,a.items.get(s.id),user);
  }
  return {a,original,reviewed,recheck};
}

async function execute(data:Request,user:LabUser,verify:()=>void,review?:Review) {
  requireDirector();
  const {a,original,reviewed,recheck}=prepare(data,user);
  if (review && !await confirm(say("核对背包申请","Review inventory request"),`${user.name}\n${reviewed.summary}`)) return;
  await turnWrite(async()=>{
    const {steps,summary,place,move}=reviewed;
    const validateStep=(cursor=0)=>{
      requireDirector();
      if (!cursor || review) verify();
      recheck(steps,cursor);
    };
    validateStep();
    await commitInTurn(move?"routine":"trade",review?.message.id,()=>{
      validateStep();
      return {steps,summary,validateStep};
    });
    if (move) {
      validateStep();
      if (plan(a,user,data.action).move!==move) throw conflict();
      if (!await a.update({[`flags.${scope}.${packingKey}`]:move}) || packingFlag(a)!==move) throw new LabError("Uncertain");
      return;
    }
    if (!place) return;
    // Personal links are not team-chest ledger steps. Never retry a committed acquisition if linking fails.
    try {
      validateStep(steps.length);
      const item=a.items.get(place.id),step=steps[0];
      available(a,item,user);
      if (data.action.kind!=="add" || stamp(a,item.id)!==original ||
          step.kind!=="item" || !sameGoods(goods(item),step.after) ||
          placement(a,user,item,data.action.value.container).value!==place.value) throw conflict();
      if (!await a.update({[`flags.${scope}.${packingKey}`]:place.value}) || packingFlag(a)!==place.value) throw conflict();
    } catch {
      ui.notifications.warn(say("物品已入账，请核对所在容器；不要重复添加。","Item added. Verify its container; do not add it again."));
    }
  });
}
export function initInventoryCreation() {
  registerRequest(channel,async(raw,review)=>{
    review.verify();
    if (!review.manual) throw blocked();
    await execute(request.parse(raw),review.user,review.verify,review);
  },false);
}

export async function transact(ctx:SheetContext,action:Request["action"]) {
  ctx.verify();
  if (!canTransact(ctx) || ctx.viewer!==game.user) throw blocked();
  const data=request.parse({actor:ctx.actor.id,revision:revision(ctx.actor),action});
  if (ctx.gm) await execute(data,ctx.viewer,ctx.verify);
  else await sendRequest(channel,data,prepare(data,ctx.viewer).reviewed.summary);
  ctx.refresh();
}
export async function transferDialog(ctx:SheetContext,item:Item,kind:"split"|"give") {
  ctx.verify();
  if (!canTransact(ctx)) throw blocked();
  const max=item.system.quantity-Number(kind==="split"),name=itemView(item).name,expected=revision(ctx.actor);
  let target:Actor|undefined,targetProof="";
  if (kind==="give") {
    const actors=Array.from<Actor>(game.actors instanceof Map?game.actors.values():game.actors)
      .filter(a=>a!==ctx.actor && accessible(a,ctx.viewer,false));
    if (!actors.length) {ui.notifications.warn(say("没有可见的队友。","No visible recipients."));return;}
    const choice=await pick({title:say("赠予队友","Give to teammate"),rows:actors.map(a=>({id:a.id,label:a.name}))});
    if (!choice) return;
    target=actors.find(a=>a.id===choice.id);
    if (!target || !accessible(target,ctx.viewer,false)) throw conflict();
    targetProof=revision(target);
  }
  const form=await input(kind==="split"?say("拆分堆叠","Split stack"):say("赠予队友","Give to teammate"),
    `<label data-inventory-transfer="${kind}">${esc(name)}${target?` → ${esc(target.name)}`:""} · ${say("数量","Quantity")}
    <input type="number" name="quantity" min="1" max="${max}" value="1" required></label>`,
    ctx.gm?say("确认","Confirm"):say("申请","Request"));
  if (!form) return;
  if (ctx.actor.items.get(item.id)!==item || revision(ctx.actor)!==expected) throw conflict();
  const n=quantity.parse(Number(form.quantity));
  return transact(ctx,target?{kind:"give",item:item.id,target:target.id,targetProof,quantity:n}:
    {kind:"split",item:item.id,quantity:n});
}
