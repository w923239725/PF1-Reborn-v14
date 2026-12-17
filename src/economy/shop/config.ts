import { z } from "zod";
import { cp } from "../pricing";
import { LabError } from "../../lab/settlement";
import { digest } from "../../lab/stamp";

// GameMastery Guide, table 7-36. Stored prices are copper pieces.
export const settlements={
  thorp:[50,500],hamlet:[200,1000],village:[500,2500],smallTown:[1000,5000],
  largeTown:[2000,10000],smallCity:[4000,25000],largeCity:[8000,50000],metropolis:[16000,100000]
} as const;
export const categories=["weapon","armor","supply","magic","potion","scroll","wand"] as const;
export type Category=typeof categories[number];
export const id=z.string().regex(/^[a-zA-Z0-9]{16}$/);
export const sku=z.string().max(128).regex(/^(?:[a-zA-Z][a-zA-Z0-9_-]{0,95}|world:[a-zA-Z0-9]{16}|(?:potion|scroll|wand):[a-z]+:[a-zA-Z][a-zA-Z0-9_-]{0,95})$/)
  .refine(v=>!(v in Object.prototype));
const lot=z.strictObject({key:sku,quantity:z.int().min(1).max(1000000),price:cp.optional()});
export const shopSchema=z.strictObject({
  version:z.int().nonnegative().default(0),settlement:z.enum(settlementsKeys()),baseValue:cp,purchaseLimit:cp,
  categories:z.array(z.enum(categories)).min(1).max(categories.length).refine(v=>v.length===new Set(v).size),
  mundane:z.boolean(),alwaysBelow:cp,maxPrice:cp,maxCL:z.int().min(0).max(20),
  saleRate:z.int().min(1).max(1000),buyback:z.boolean(),buyRate:z.int().min(1).max(100),
  tradeRate:z.int().min(1).max(100),mode:z.enum(["roll","gm"]),chance:z.int().min(1).max(99),
  cycle:id,specialStock:z.array(lot).max(12).refine(v=>new Set(v.map(s=>s.key)).size===v.length),
  probeLog:z.record(sku,z.union([z.boolean(),z.literal("pending"),z.int().min(-100).max(100).refine(v=>v!==0)]))
});
export type Shop=z.infer<typeof shopSchema>;
export type Size=keyof typeof settlements;
export function settlementsKeys() {return Object.keys(settlements) as Size[];}
export function preset(settlement:Size,cycle:string):Shop {
  const [base,limit]=settlements[settlement];
  return {version:0,settlement,cycle,baseValue:base*100,purchaseLimit:limit*100,
    categories:["weapon","armor","supply","magic"],mundane:true,alwaysBelow:0,
    maxPrice:100000000000,maxCL:20,saleRate:100,buyback:true,buyRate:50,tradeRate:100,
    mode:"roll",chance:75,specialStock:[],probeLog:{}};
}
export const quantity=z.int().min(1).max(1000000);
export const intent=z.strictObject({shop:id,buyer:id,key:sku.or(id),action:z.enum(["buy","sell","probe"]),quantity});
export type Intent=z.infer<typeof intent>;
export const order=intent.extend({cycle:id,revision:z.string().regex(/^[0-9a-f]{64}$/),price:cp});
export type Order=z.infer<typeof order>;

export type Listing={
  key:string;name:string;terms:string;category:Category;description:string;price:number;cl:number;
  state:"buy"|"sell"|"probe"|"pending"|"absent"|"sold"|"unpriced";
  remaining?:number;roll?:number;tradeGood?:boolean;
};
export type Shelf={
  shop:string;buyer:string;name:string;cycle:string;readOnly:boolean;chance:number;mode:Shop["mode"];
  purchaseLimit:number;buyback:boolean;balance:number;buy:Listing[];sell:Listing[];
};

export function marketRevision(config:Shop,row:Listing,image:unknown) {
  const {probeLog,...policy}=config;
  return digest([policy,probeLog[row.key],row.remaining,row.tradeGood,image]);
}

export function filterShelf(rows:readonly Listing[],query:string,category:Category|"",maxPrice:number) {
  const term=query.normalize("NFKC").trim().toLowerCase();
  return rows.filter(r=>(!category || r.category===category) && r.price<=maxPrice && r.terms.includes(term));
}

// Price each unit once. Round shop sales up and payouts down; never multiply through a float.
export function unitPrice(value:number,percent:number,buyback=false) {
  cp.parse(value);
  if (!Number.isSafeInteger(percent) || percent<1 || percent>1000) throw new LabError("Invalid");
  return cp.parse(Math.floor((value*percent+(buyback?0:99))/100));
}
