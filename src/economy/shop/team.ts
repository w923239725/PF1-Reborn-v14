import { z } from "zod";
import { cn } from "../../character/actor";
import { decision } from "../../governance/policy";
import { LabError } from "../../lab/settlement";
import { disclosed } from "../../library";
import { digest } from "../../prereq/records";
import { account, assertInventory, assertNative, type Step } from "../ledger";
import { cp, gold } from "../pricing";
import { buyRows, listing, loadGearIndexes, offer, resale } from "./catalog";
import { purchaseStep, saleStep, stockStep } from "./checkout";
import { id, quantity, sku, type Listing } from "./config";
import { marketAccess } from "./store";

const sales=z.array(z.strictObject({actor:id,item:id,quantity}));
const purchases=z.array(z.strictObject({actor:id,key:sku,quantity}));
type Line=z.infer<typeof purchases>[number];
const say=(zh:string,en:string)=>cn()?zh:en;

export async function teamListings(shopId:string,user:LabUser):Promise<Listing[]> {
  const viewer=game.user;
  marketAccess(shopId,user);
  const loaded=await loadGearIndexes(user);
  if (viewer!==game.user) throw new LabError("Conflict");
  const {shop,config}=marketAccess(shopId,user);
  return buyRows(shop,config,user,decision(),loaded).filter(row=>row.state==="buy");
}

function participant(actorId:string,user:LabUser) {
  const a=account(actorId);
  assertInventory(a);
  if (!(a.type==="character" || a.type==="loot" && a.system.venue==="loot" && !a.hasPlayerOwner) ||
      !a.visible || !disclosed(a,user) || !disclosed(a,game.user)) throw new LabError("Unavailable");
  return a;
}

function grouped(rows:Line[]) {
  const byLine=new Map<string,Line>();
  for (const row of rows) {
    const key=`${row.key}:${row.actor}`,previous=byLine.get(key);
    byLine.set(key,{...row,quantity:quantity.parse(row.quantity+(previous?.quantity??0))});
  }
  return [...byLine].sort(([a],[b])=>a<b?-1:a>b?1:0).map(([,row])=>row);
}

export function teamQuote(shopId:string,lines:{actor:string;item:string;quantity:number}[],
  buys:{actor:string;key:string;quantity:number}[],user:LabUser
):{steps:Step[];cost:number;income:number;summary:string;revision:string} {
  assertNative("trade");
  const {shop,config}=marketAccess(shopId,user),check=decision();
  const selling=grouped(sales.parse(lines).map(({actor,item,quantity})=>({actor,key:item,quantity})));
  const buying=grouped(purchases.parse(buys));
  if (!selling.length && !buying.length) throw new LabError("Invalid");
  const byProduct=new Map<string,{count:number;lines:Line[]}>();
  for (const line of buying) {
    const batch:{count:number;lines:Line[]}=byProduct.get(line.key)??{count:0,lines:[]};
    batch.count=quantity.parse(batch.count+line.quantity);
    batch.lines.push(line);
    byProduct.set(line.key,batch);
  }
  const steps:Step[]=[], details=[shop.name], terms:unknown[]=[];
  let cost=0,income=0;
  for (const line of selling) {
    const a=participant(line.actor,user),item=a.items.get(line.key);
    const row=item && resale(item,user,config,check);
    if (!item || !row || line.quantity>(row.remaining??0)) throw new LabError("Blocked");
    const value=cp.parse(row.price*line.quantity);
    income=cp.parse(income+value);
    if (income>config.purchaseLimit) throw new LabError("Blocked");
    const step=saleStep(a,item,line.quantity);
    steps.push(step);
    terms.push([line,row.price,item._stats.modifiedTime,step]);
    details.push(`${say("回收","Sell")} · ${a.name} · ${row.name} × ${line.quantity} · ${gold(value)}`);
  }
  for (const [key,{count,lines}] of byProduct) {
    const template=offer(key,user,check),row=template && listing(shop,config,template);
    if (!template || !row || row.state!=="buy" || count>(row.remaining??1000000) ||
        row.category==="wand" && count!==1) throw new LabError("Blocked");
    cost=cp.parse(cost+cp.parse(row.price*count));
    const stock=row.remaining===undefined?undefined:stockStep(shop,key,count);
    if (stock) steps.push(stock);
    terms.push([key,row.price,config.probeLog[key],stock,template.name,template.system,template.cl]);
    for (const line of lines) {
      const a=participant(line.actor,user);
      steps.push(purchaseStep(a,template,line.quantity));
      details.push(`${say("购买","Buy")} · ${a.name} · ${row.name} × ${line.quantity} · ${gold(row.price*line.quantity)}`);
    }
  }
  const {probeLog:_,...policy}=config;
  details.push(say(`购入 ${gold(cost)} · 回收 ${gold(income)}`,`Purchases ${gold(cost)} · Buyback ${gold(income)}`));
  // Newly created item IDs are allocated by the ledger helper, not part of the reviewed terms.
  return {steps,cost,income,summary:details.join("\n"),revision:digest([shop.id,policy,selling,buying,terms])};
}
