import { animal, animalStats } from "../character/companion";
import { buildLoad, emptyBag, load, type Inventory, type LoadBand, type LoadMode, type Wallet } from "../character/rules";
import { stature } from "../character/stature";
import { orderedGear, wornBonuses } from "../content/crb2/gear";
import { exchange, physicalExchange, physicalPayment } from "../economy/pricing";
import type { Body } from "../rules/size";
import { visibleTimers } from "../time/effects";
import { burden } from "./state";

export function loadMode():LoadMode {
  try {
    const mode=typeof game==="undefined"?undefined:game.settings?.get?.("pf1-reborn","loadMode");
    return mode==="strict" || mode==="off"?mode:"light";
  } catch {
    // Foundry throws before settings are registered.
    return "light";
  }
}

export function walletAfter(wallet:Wallet,delta:number):Wallet {
  return loadMode()==="strict"?physicalExchange(wallet,delta):exchange(wallet,delta);
}

export function payCoins(from:Wallet,to:Wallet,amount:number):[Wallet,Wallet] {
  if (!Number.isSafeInteger(amount) || amount<0) throw new RangeError("amount");
  return loadMode()==="strict"?physicalPayment(from,to,amount):[exchange(from,-amount),exchange(to,amount)];
}

type Actor=foundry.documents.Actor;
export function carriedInventory(actor:Actor,extraWeight?:number):Inventory {
  const s=actor.system;
  const boosts={str:0,dex:0};
  if (s.timed?.entries?.length) for (const timer of visibleTimers(actor)) {
    if (timer.key==="bulls-strength") boosts.str=4;
    if (timer.key==="cats-grace") boosts.dex=4;
  }
  const mode=loadMode();
  return {wallet:s.wallet??emptyBag().wallet,gear:actor.items?orderedGear(actor):[],boosts,loadMode:mode,
    extraWeight:mode==="off"?0:extraWeight??(actor.id?burden(actor.id):0)};
}

export function followerLoad(actor:Actor,body:Body,companionStrength?:number,extraWeight?:number) {
  const s=actor.system,link=s.masterLink??s.bond;
  if (!link || link.suspended) return;
  if ("kind" in link && link.kind!=="mount" && link.kind!=="companion") return;
  const mount="kind" in link && link.kind==="mount";
  const base=mount?s.npcScores?.str:companionStrength;
  if (base==null || !Number.isSafeInteger(base) || base<0) return;
  const bag=carriedInventory(actor,extraWeight);
  const natural=mount?base+body.str-(s.abilityDrain?.str??0):base;
  const str=Math.max(0,natural+Math.max(wornBonuses(bag.gear).str,bag.boosts?.str??0));
  return load(str,body.current,{...bag,quadruped:true});
}

export function previewLoad(actor:Actor,extra:number):{weight:number;light:number;band:LoadBand} {
  const body=stature(actor),s=actor.system;
  const pet=!s.build && animal(s);
  const enc=s.build?buildLoad(s.build,{...carriedInventory(actor,extra),body,
    abilityDrain:s.abilityDrain,form:s.activePolymorph?.mechanics}):
    followerLoad(actor,body,pet?animalStats(pet,body,s).score.str:undefined,extra);
  if (!enc) throw new RangeError("Invalid load carrier");
  return {weight:enc.weight,light:enc.limits[0],band:enc.category};
}
