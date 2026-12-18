import { guard, stamp } from "../character/actor";
import { coins, type Wallet } from "../character/rules";
import { sealedLocaleItem } from "../content/actor-locale";
import { canEquip } from "../content/crb2/gear";
import { readableItem } from "../content/view";
import { assertInventory, commit, ensureSettled, inventoryBlocked } from "../economy/ledger";
import { wallet } from "../economy/pricing";
import { additions, approval, itemRefs, restricted } from "../governance/changes";
import { freeItem } from "../hud/free";
import { requireDirector, scope } from "../lab/authority";
import { LabError } from "../lab/settlement";
import { activeTurn, turnWrite } from "../lab/turn";
import { appearance } from "../qol/appearance";
import { appraisal, attempt, canAttempt, maskItem, reveal } from "../qol/identify";
import { loadMode } from "../quarter/load";
import { dropped, packing as sharedPacking } from "../quarter/state";
import { deviceMenu } from "../spells/device-panel";
import { confirm } from "../spells/display";
import { playMode } from "../ux/exploration";
import type { SheetContext } from "./contract";
import { capacity, movable, packing, packingFlag, packingKey } from "./inventory-packing";
import { addInventory } from "./inventory-create";
import type { GearCategory } from "./inventory-create-data";
import { canTransact, convertCoins, transact, transferDialog, unique } from "./inventory-transfer";
export { convertCoins, unique };

type Item=foundry.documents.Item;
type Coin=keyof Wallet;
const blocked=()=>new LabError("Blocked");
const conflict=()=>new LabError("Conflict");
const uncertain=()=>new LabError("Uncertain");

function amount(value:string|undefined,current:number,max:number) {
  const raw=value?.trim();
  if (!raw || !/^[=+-]?[0-9]+$/.test(raw)) throw new LabError("InvalidNumber");
  const next=Number(raw.replace(/^=/,""))+(/^[+-]/.test(raw)?current:0);
  if (!Number.isSafeInteger(next) || next<0 || next>max) throw new LabError("InvalidNumber");
  return next;
}

export function inventoryActions(ctx:SheetContext,items:Item[],bags:ReturnType<typeof packing>,complete:boolean) {
  const {actor:a,viewer,say}=ctx;
  const raw=packingFlag(a),expected=stamp(a);
  const revisions=new Map(items.map(i=>[i,i._stats?.modifiedTime]));
  const turn=ctx.mode==="turn"?activeTurn():undefined;
  const mutable=()=>ctx.gm && ctx.editable && a.isOwner && !a.isToken && !Reflect.get(a,"pack") &&
    game.actors.get(a.id)===a && a.system.venue!=="market" &&
    a.type!=="hazard" && (a.type!=="loot" || a.system.venue==="loot" && !a.hasPlayerOwner);
  function checkItem(item:Item,masked=false) {
    if (!revisions.has(item) || item.parent!==a || a.items.get(item.id)!==item ||
        item.type!=="gear" || !readableItem(item) || revisions.get(item)!==item._stats?.modifiedTime ||
        sealedLocaleItem(item)!==masked || Reflect.get(item.system,"private") || Reflect.get(item.system,"secret")) throw conflict();
  }
  function inspect(item?:Item,masked=false) {
    ctx.verify();
    if (game.user!==viewer || stamp(a)!==expected) throw conflict();
    if (item) checkItem(item,masked);
  }
  function current(item?:Item,masked=false) {
    inspect(item,masked);
    if (a.isToken || game.actors.get(a.id)!==a || packingFlag(a)!==raw || ctx.mode!==playMode(a)) throw conflict();
  }
  function available(item?:Item) {
    if (item && (!item.isOwner || item.system.reserved || item.getFlag?.(scope,"locked"))) throw blocked();
    if (a.type==="loot" && a.getFlag(scope,"packDrops") && loadMode()!=="off") {
      const carrier=sharedPacking(a).places[item?.id??"coins"];
      if (carrier && dropped(a).actors[carrier]) throw blocked();
    }
  }
  function authorize(item?:Item,masked=false) {
    current(item,masked);
    requireDirector();
    guard(a,expected);
    assertInventory(a);
    if (!mutable()) throw blocked();
    if (inventoryBlocked(a)) throw new LabError("Pending");
    available(item);
  }
  async function edit(item:Item|undefined,write:()=>Promise<unknown>) {
    await turnWrite(async()=>{
      await ensureSettled();
      authorize(item);
      await write();
    });
    ctx.refresh();
  }
  const canPack=()=>complete && a.type!=="loot" && a.system.venue!=="loot" && (loadMode()!=="strict" || playMode(a)==="free");
  function coin(key:Coin,value?:string) {
    if (!ctx.gm) {
      current();
      return transact(ctx,{kind:"coin",coin:key,value:amount(value,a.system.wallet[key],100000000)});
    }
    return edit(undefined,async()=>{
      const next=wallet.parse(a.system.wallet);
      next[key]=amount(value,next[key],100000000);
      if (next[key]===a.system.wallet[key]) return;
      if (!await a.update({"system.wallet":next}) || !coins.every(k=>a.system.wallet[k]===next[k])) throw uncertain();
    });
  }
  async function convert(key:Coin) {
    current();
    if (!ctx.gm && key!=="pp") return transact(ctx,{kind:"convert",coin:key});
    await commit("trade",undefined,()=>{
      authorize();
      const before=wallet.parse(a.system.wallet),after=convertCoins(before,key);
      if (coins.every(k=>before[k]===after[k])) throw blocked();
      return {summary:`${a.name} · ${say("向上换算","Convert currency")} · ${key.toUpperCase()}`,
        validateStep:index=>{if (!index) {current();requireDirector();}},
        steps:[{kind:"wallet",actor:a.id,before,after}]};
    });
    ctx.refresh();
  }
  async function quantity(item:Item,value?:string) {
    if (!ctx.gm) {
      current(item);
      return transact(ctx,{kind:"quantity",item:item.id,quantity:amount(value,item.system.quantity,1000000)});
    }
    await ensureSettled();
    authorize(item);
    const s=item.system;
    if (s.equipped || unique(item) || bags.children.has(item.id)) throw blocked();
    const quantity=amount(value,s.quantity,1000000);
    if (quantity===s.quantity) return;
    const options=quantity>s.quantity?await approval(additions(itemRefs(s),itemRefs({...s,quantity}))):{};
    if (!options) return;
    await edit(item,async()=>{
      if (unique(item) || item.system.equipped) throw blocked();
      if (!await item.update({"system.quantity":quantity},options) ||
          a.items.get(item.id)!==item || item.system.quantity!==quantity) throw uncertain();
    });
  }
  function wear(item:Item) {
    if (!ctx.gm) {
      current(item);
      return transact(ctx,{kind:"equip",item:item.id,equipped:!item.system.equipped});
    }
    return edit(item,async()=>{
      const equipped=!item.system.equipped;
      if (bags.parents.has(item.id) || bags.children.has(item.id) ||
          equipped && (!canEquip(a,item.id,item.system) || restricted(itemRefs(item.system)).length)) throw blocked();
      if (!await item.update({"system.equipped":equipped}) || a.items.get(item.id)!==item ||
          item.system.equipped!==equipped) throw uncertain();
    });
  }
  function carry(roots:Item[],carried:boolean) {
    if (!ctx.gm) {
      current(roots[0]);
      return transact(ctx,{kind:"carry",roots:roots.map(i=>i.id),carried});
    }
    return edit(roots[0],async()=>{
      if (!canPack() || !roots.length || roots.some(i=>bags.parents.has(i.id))) throw blocked();
      const rows=roots.flatMap(bags.branch);
      for (const i of rows) {
        checkItem(i);
        available(i);
        if (!movable(i) || i.system.carried===carried) throw blocked();
      }
      if (rows.length===1) {
        if (!await rows[0].update({"system.carried":carried})) throw uncertain();
      } else {
        // One native embedded batch, so every member also passes the usual preUpdateItem hooks.
        if (!("updateEmbeddedDocuments" in a) || typeof a.updateEmbeddedDocuments!=="function") throw blocked();
        const saved=await a.updateEmbeddedDocuments("Item",rows.map(i=>({_id:i.id,"system.carried":carried})));
        if (saved?.length!==rows.length) throw uncertain();
      }
      if (rows.some(i=>a.items.get(i.id)!==i || i.system.carried!==carried)) throw uncertain();
    });
  }
  function move(item:Item,parent?:string) {
    if (!ctx.gm && parent!==undefined) {
      current(item);
      return transact(ctx,{kind:"move",item:item.id,parent});
    }
    return edit(item,async()=>{
      if (!canPack() || parent===undefined || !movable(item)) throw blocked();
      const links=new Map(bags.parents);
      for (const member of bags.branch(item)) {
        checkItem(member);
        available(member);
      }
      const old=links.get(item.id);
      if (old) {
        const prior=a.items.get(old);
        if (!prior) throw conflict();
        checkItem(prior);
        available(prior);
      }
      if (parent) {
        const bag=a.items.get(parent);
        if (!bag || capacity(bag)==null) throw blocked();
        checkItem(bag);
        available(bag);
        links.set(item.id,parent);
      } else links.delete(item.id);
      const value=JSON.stringify([...links]),next=packing(items,value);
      if (links.size!==next.parents.size) throw blocked();
      for (let id=parent;id;id=next.parents.get(id)??"") if (next.overloaded.has(id)) throw blocked();
      if (!await a.update({[`flags.${scope}.${packingKey}`]:value}) || packingFlag(a)!==value) throw uncertain();
    });
  }
  async function identify(item:Item) {
    current(item,true);
    if (ctx.gm) {
      await ensureSettled();
      authorize(item,true);
      await reveal(item);
    } else {
      if (viewer.isGM || !canAttempt(item)) throw blocked();
      await attempt(item);
    }
    ctx.refresh();
  }
  async function mask(item:Item) {
    await ensureSettled();
    authorize(item);
    if (!movable(item) || unique(item) && item.system.quantity!==1) throw blocked();
    const alias=appearance(item.system),{dc}=appraisal(item);
    if (!await confirm(say("密封物品","Mask item"),`${item.name} → ${alias} · DC ${dc}`)) return;
    authorize(item);
    await maskItem(item,a,alias,dc);
    ctx.refresh();
  }
  async function editor(item:Item) {
    await ensureSettled();
    authorize(item);
    if (unique(item) || bags.parents.has(item.id) || bags.children.has(item.id) || item.system.equipped) throw blocked();
    await item.sheet.render({force:true});
    ctx.refresh();
  }
  async function use(item:Item) {
    current(item);
    if (!ctx.editable || !a.isOwner || item.system.reserved || !item.system.carried || !item.system.quantity ||
        item.getFlag?.(scope,"locked")) throw blocked();
    if (ctx.mode==="free") {
      const run=freeItem(a,item)?.run;
      if (!run) throw blocked();
      await run();
    } else {
      if (!turn || turn.actor!==a || activeTurn()?.stamp!==turn.stamp) throw new LabError("StaleTurn");
      await deviceMenu(turn,item.id);
    }
    ctx.refresh();
  }
  return {mutable:mutable(),trade:canTransact(ctx),canPack:canPack(),coin,convert,quantity,wear,carry,move,identify,mask,editor,use,
    add:(category?:GearCategory)=>{current();return addInventory(ctx,category,complete && canPack()?items:[]);},
    transfer:(item:Item,kind:"split"|"give")=>{current(item);return transferDialog(ctx,item,kind);},
    open:async(item:Item)=>{inspect(item);await item.sheet.render({force:true});}};
}
