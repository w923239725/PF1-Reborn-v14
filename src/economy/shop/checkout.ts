import { limitedGear } from "../../lab/capacity";
import { addGoods, goods, quantityStep, sold, type Step } from "../ledger";
import type { Offer } from "./catalog";

type Actor=foundry.documents.Actor;

export function saleStep(actor:Actor,item:foundry.documents.Item,quantity:number) {
  const step=quantityStep(actor,item.id,-quantity);
  if (limitedGear(item)) step.after=null;
  return step;
}

export function purchaseStep(actor:Actor,template:Offer,quantity:number) {
  const product=new foundry.documents.Item({type:"gear",name:template.name,img:"icons/svg/item-bag.svg",
    system:{...template.system,quantity,equipped:false,carried:true}});
  return addGoods(actor,goods(product));
}

export function stockStep(shop:Actor,key:string,quantity:number):Extract<Step,{kind:"stock"}> {
  const before=sold(shop,key);
  return {kind:"stock",actor:shop.id,key,before,after:before+quantity};
}
