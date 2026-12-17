import { character } from "../character/actor";
import { featLevel } from "../character/craft-feats";
import type { Actor } from "../character/actor";
import { LabError } from "../lab/settlement";
import { available, slotKey, spendSlot } from "../spells/books";
import { casting } from "../character/daily";
import { byId, liveSpells } from "../spells/catalog";
import { classes } from "../spells/schema";
import { account, addGoods, equal, goods, jobs, quantityStep, sameGoods, walletStep } from "./ledger";
import { attends, chest, packing, pc, projectJob } from "../quarter/state";
import { scope } from "../lab/authority";
import type { Draft, Entry, Job, Step } from "./ledger";
import { basic, gold, itemDC, price, quote } from "./pricing";
import type { Recipe } from "./pricing";
import { t } from "./trade";
import { catalogById } from "../content/catalog";
import { decision } from "../governance/policy";

export interface Design {
  name:string;recipe:Recipe;start:number;reason:string;material?:{id:string;quantity:number};
  original?:string;masterwork:boolean;eligibleTarget:boolean;
  properties?:Job["properties"];
}
function spellSlot(a:Actor,r:Recipe) {
  const spell=byId.get(r.spell);
  const binding=spell?.bindings.find(b=>b.book===r.book);
  if (!spell || !binding) return;
  const key=slotKey(r.book,binding.level);
  const row=a.system.spellSlots[key];
  return row && available(row,r.book,spell)>0 ? {row,key,level:binding.level} : undefined;
}
export function qualification(a:Actor,d:Design) {
  const hero=a.system.build && character(a);
  const r=d.recipe;
  const level=hero?Math.max(0,...classes.map(book=>casting(hero,book,0).cl)):a.system.battle.level;
  const bookLevel=hero?casting(hero,r.book,0).cl:level;
  const feats=[...(hero?.taken??[]),...[...a.items].filter(i=>i.type==="feat" && i.system.enabled!==false).map(i=>i.system.contentId??"")];
  if (hero?.levels.wizard && !hero.replaced?.includes("wizard:scribeScroll")) feats.push("scribeScroll");
  if (hero) for (const id of hero.features) if (Object.hasOwn(featLevel,id) && !feats.includes(id)) feats.push(id);
  return {level,bookLevel,feats,spellReady:!!spellSlot(a,r) || d.start>Math.floor(game.time.worldTime/86400),
    eligibleTarget:d.eligibleTarget,masterwork:d.masterwork};
}
export function validBase(id?:string,kind?:string) {
  const entry=catalogById.get(id??"");
  if (!entry) return true;
  return entry.type==="gear" && (!kind || entry.subtype===kind) &&
    (entry.subtype==="armor" || entry.subtype==="shield" ||
      (entry.subtype==="weapon" && !entry.bundle && entry.weapon?.mode!=="ammunition" &&
        entry.weapon?.category!=="unarmed" && !entry.weapon?.tags.includes("ammunition-rules")));
}
export function estimate(a:Actor,d:Design) {
  const item=d.original && a.items.get(d.original);
  if (d.original && (!item || item.type!=="gear" || item.system.quantity!==1 ||
      item.system.equipped || d.material?.id===d.original)) throw new LabError("Invalid");
  let base=item ? item.system.product?.recipe : undefined;
  if (item && !base) {
    const r=d.recipe;
    if (!validBase(item.system.contentId,r.kind)) throw new LabError("Invalid");
    if (!d.masterwork || !["weapon","armor","shield"].includes(r.kind) ||
        item.system.kind!==(r.kind==="weapon"?"gear":r.kind) || !item.system.price ||
        item.system.price!==r.base) throw new LabError("Invalid");
    base={...basic,kind:r.kind,slot:r.slot,cl:1,base:item.system.price,enhancement:0};
  }
  const q=quote(d.recipe,qualification(a,d),base);
  return {q,original:item?{id:item.id,goods:goods(item)}:undefined};
}
export function schedule(a:Actor,d:Design,id:string,team?:{vault:Actor;recipient:Actor}):Draft {
  if (d.recipe.spell && (decision()({contentId:d.recipe.spell}).reason ||
      !liveSpells().some(s=>s.id===d.recipe.spell))) throw new LabError("Blocked");
  if (!d.name.trim() || !Number.isSafeInteger(d.start) || d.start<0 || d.name.length>100 || d.reason.length>240) throw new LabError("Invalid");
  if (d.properties && (!Number.isFinite(d.properties.weight) || d.properties.weight!<0 || d.properties.weight!>1000000)) throw new LabError("InvalidNumber");
  const {q,original}=estimate(a,d);
  if (q.exceptions.length && !d.reason.trim()) throw new LabError("Blocked");
  if (team && (original || d.material || !chest(team.vault) || team.vault.type!=="loot" ||
    !pc(team.recipient) || !attends(team.recipient))) throw new LabError("Blocked");
  const steps:Step[]=[walletStep(team?.vault??a,-q.cost)];
  if (original) steps.push(quantityStep(a,original.id,-1,id));
  if (d.material) {
    if (!Number.isSafeInteger(d.material.quantity) || d.material.quantity<=0) throw new LabError("Invalid");
    steps.push(quantityStep(a,d.material.id,-d.material.quantity,id));
  }
  const job:Job={id,name:d.name,actor:a.id,state:"queued",recipe:d.recipe,quote:q,start:d.start,hours:0,
    ...(team && {funding:team.vault.id,recipient:team.recipient.id}),
    ...(d.properties && {properties:d.properties}),...(d.material && {materialImage:goods(a.items.get(d.material.id)!)}),
    reason:d.reason.trim(),day:null,...(original && {original}),...(d.material && {material:d.material})};
  return {job,steps,summary:`${t("schedule")} · ${a.name} · ${d.name} · ${gold(q.cost)} · ${q.hours} h · ${job.reason}`};
}
export type Operation="work"|"pause"|"resume"|"cancel";
function output(a:Actor,job:Job):Step {
  const {recipe:r,quote:q,original}=job;
  const product={recipe:r,charges:q.charges,...(q.charges && {dc:itemDC(q.circle)})};
  if (original) {
    const item=a.items.get(original.id);
    const expected={...original.goods,system:{...original.goods.system,quantity:0,reserved:job.id}};
    if (!item || !sameGoods(expected,goods(item))) throw new LabError("Conflict");
    const system={...original.goods.system,product,price:q.market};
    if (r.kind==="armor" || r.kind==="shield") {
      Object.assign(system,{defense:item.system.defense+r.enhancement-(item.system.product?.recipe.enhancement??0)});
    }
    return {kind:"item",actor:a.id,id:item.id,before:expected,after:{...original.goods,name:job.name,system}};
  }
  const kind=["armor","shield"].includes(r.kind)?r.kind:"gear";
  const value=new foundry.documents.Item({type:"gear",name:job.name,img:"icons/svg/item-bag.svg",
    system:{...job.properties,quantity:1,kind,price:q.market,product,defense:kind==="gear"?0:(job.properties?.defense??0)+r.enhancement}});
  return addGoods(a,goods(value));
}
export function progress(a:Actor,prior:Job,log:Entry[],op:Operation,hours=0,check?:number,workDay?:number):Draft {
  const current=jobs(log).find(j=>j.id===prior.id);
  if (!current || !equal(current,prior) || prior.actor!==a.id || ["failed","complete","cancelled"].includes(prior.state)) {
    throw new LabError("Conflict");
  }
  const job=structuredClone(prior);
  const steps:Step[]=[];
  const today=Math.floor(game.time.worldTime/86400);
  const day=workDay??today;
  if (workDay!==undefined && (!Number.isSafeInteger(day) || day<0 || day>today ||
      op!=="work" || job.recipe.spell || job.hours+hours>=job.quote.hours)) throw new LabError("Blocked");
  const others=jobs(log).filter(j=>j.actor===a.id && j.id!==job.id);
  const releaseBase=()=>{
    if (job.original) {
      const release=quantityStep(a,job.original.id,1,"",job.id);
      if (!sameGoods(release.after,job.original.goods)) throw new LabError("Conflict");
      steps.push(release);
    } else if (job.quote.base) {
      // A failed enchantment leaves the purchased mundane base, not cash.
      const kind=["armor","shield"].includes(job.recipe.kind)?job.recipe.kind:"gear";
      const blank=new foundry.documents.Item({type:"gear",name:`${t("blank")} · ${job.name}`,img:"icons/svg/item-bag.svg",
        system:{...job.properties,quantity:1,kind,price:job.quote.base}});
      steps.push(addGoods(a,goods(blank)));
    }
  };
  if (op==="cancel") {
    if (!job.hours) {
      const payer=job.funding?account(job.funding):a;
      if (job.funding && (!chest(payer) || payer.type!=="loot")) throw new LabError("Conflict");
      steps.push(walletStep(payer,job.quote.cost));
      if (job.original) releaseBase();
      if (job.material) {
        const step=quantityStep(a,job.material.id,job.material.quantity,"",job.id);
        if (step.kind!=="item" || !step.after || !job.materialImage ||
            !sameGoods({...step.after,system:{...step.after.system,quantity:job.materialImage.system.quantity}},job.materialImage)) {
          throw new LabError("Conflict");
        }
        steps.push(step);
      }
    } else {
      releaseBase();
    }
    job.state="cancelled";
  } else if (op==="pause" && job.state!=="paused") job.state="paused";
  else if (op==="resume" && job.state==="paused") {
    if (job.hours && others.some(j=>j.state==="working")) throw new LabError("Blocked");
    job.state=job.hours?"working":"queued";
  }
  else if (op==="work" && job.state!=="paused") {
    if (job.recipe.spell && decision()({contentId:job.recipe.spell}).reason) throw new LabError("Blocked");
    if (day<job.start || (job.day!==null && day<=job.day) || others.some(j=>j.state==="working" ||
        (j.day!==null && j.day>=day)) || !Number.isInteger(hours) || hours!==Math.min(8,job.quote.hours-job.hours)) throw new LabError("Blocked");
    if (job.recipe.spell) {
      const slot=spellSlot(a,job.recipe);
      if (!slot && (!job.reason || !job.quote.exceptions.includes("spellReady"))) throw new LabError("NoSlots");
      if (slot) {
        const next=spendSlot(slot.row,{book:job.recipe.book,level:slot.level,spell:job.recipe.spell,id:`craft${job.id}${day}`});
        steps.push({kind:"spell",actor:a.id,key:slot.key,before:slot.row.spent,after:next.spent});
      }
    }
    job.hours+=hours;job.day=day;job.state="working";
    if (job.hours===job.quote.hours) {
      if (!Number.isSafeInteger(check) || check===undefined) throw new LabError("InvalidNumber");
      job.check=check;
      if (check>=job.quote.dc) {
        const recipient=job.recipient?account(job.recipient):a;
        if (job.recipient && (!pc(recipient) || !attends(recipient))) throw new LabError("Conflict");
        const product=output(recipient,job);
        steps.push(product);
        if (product.kind==="item") job.result=product.id;
        job.state="complete";
      } else {
        job.state="failed";
        releaseBase();
      }
    }
  } else throw new LabError("Blocked");
  if (job.material && job.hours && ["complete","failed","cancelled"].includes(job.state)) {
    steps.push(quantityStep(a,job.material.id,0,"",job.id));
  }
  if (job.funding) {
    const vault=account(job.funding),before=vault.getFlag(scope,"packing");
    if (!chest(vault) || vault.type!=="loot" || typeof before!=="string") throw new LabError("Conflict");
    const pack=packing(vault);
    if (!pack.work?.[job.id]) throw new LabError("Conflict");
    projectJob(pack,job);
    steps.push({kind:"packing",actor:vault.id,before,after:JSON.stringify(pack)});
  }
  return {job,steps,summary:`${t(op)} · ${a.name} · ${job.name} · ${job.hours}/${job.quote.hours} h · ${t(job.state)} `+
    (job.check===undefined?"":`${job.check} / DC ${job.quote.dc}`)};
}

export function newComparison(d:Design) {
  const p=price(d.recipe);
  return {market:p.market,cost:d.recipe.base+p.magic/2+p.material};
}
