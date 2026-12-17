import type { Actor } from "../../character/actor";
import { plain } from "../../governance/sources";
import { checkGM, scope } from "../../lab/authority";
import { LabError } from "../../lab/settlement";
import { turnWrite } from "../../lab/turn";
import { disclosed } from "../../library";
import { account, assertNative, ensureSettled, equal, sold } from "../ledger";
import { id, shopSchema, type Shop } from "./config";

export const readOnly=()=>!game.settings.get(scope,"economy") || game.settings.get(scope,"externalTrade");
export function store(a:Actor,user:LabUser=game.user) {
  if (a.type!=="npc" || a.system.venue!=="market" || a.hasPlayerOwner || a.isToken || !a.visible ||
      game.actors.get(a.id)!==a || !disclosed(a,user) || !disclosed(a,game.user)) throw new LabError("Unavailable");
  return shopSchema.parse(a.getFlag(scope,"virtualShop"));
}
export function marketAccess(shopId:string,user:LabUser) {
  if ((!game.user.isGM && user!==game.user) || game.users.get(user.id)!==user) throw new LabError("Unavailable");
  const shop=account(id.parse(shopId));
  return {shop,config:store(shop,user)};
}
export function access(shopId:string,buyerId:string,user:LabUser) {
  const market=marketAccess(shopId,user),buyer=account(id.parse(buyerId));
  if (buyer.type!=="character" || !buyer.visible ||
      !buyer.testUserPermission(user,"OWNER") || !disclosed(buyer,user)) throw new LabError("Unavailable");
  return {...market,buyer};
}

export async function createShop(name:string,config:Shop) {
  const initial=shopSchema.parse({...config,version:0,cycle:foundry.utils.randomID(),probeLog:{}});
  await turnWrite(async()=>{
    checkGM();assertNative("trade");await ensureSettled();
    checkGM();assertNative("trade");
    const shop=await foundry.documents.Actor.create({name:plain.parse(name),type:"npc",ownership:{default:2},
      system:{venue:"market"},flags:{[scope]:{virtualShop:initial}}});
    if (!shop || [...shop.items].length || !equal(store(shop),initial)) throw new LabError("Uncertain");
  });
}

// The caller holds the economy writer lock. Replace the object so refresh really removes old probe keys.
export async function replaceStore(shop:Actor,expected:Shop,next:Shop) {
  checkGM();assertNative("trade");
  const checked=shopSchema.parse(next);
  if (!equal(store(shop),expected)) throw new LabError("Conflict");
  if (!await shop.update({[`flags.${scope}.==virtualShop`]:checked}) || !equal(store(shop),checked))
    throw new LabError("Uncertain");
}
export async function configure(shop:Actor,expected:Shop,changes:Shop) {
  await turnWrite(async()=>{
    checkGM();assertNative("trade");await ensureSettled();
    for (const {key} of [...expected.specialStock,...changes.specialStock]) {
      const total=changes.specialStock.find(lot=>lot.key===key)?.quantity??0;
      if (total<sold(shop,key)) throw new LabError("Conflict");
    }
    await replaceStore(shop,expected,{...changes,version:expected.version+1,cycle:expected.cycle,probeLog:expected.probeLog});
  });
}
export async function restock(shop:Actor,expected:Shop) {
  await turnWrite(async()=>{
    checkGM();assertNative("trade");await ensureSettled();
    await replaceStore(shop,expected,{...expected,cycle:foundry.utils.randomID(),probeLog:{}});
  });
}
