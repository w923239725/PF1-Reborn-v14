import { z } from "zod";
import { classes } from "../spells/schema";
import { byId } from "../spells/catalog";
import { baseSlots } from "../character/progression";
import type { Wallet } from "../character/rules";
import { featLevel } from "../character/craft-feats";

export const denominations = {pp:1000,gp:100,sp:10,cp:1} as const;
export const cp = z.int().min(0).max(100_000_000_000);
const maxCoins=100_000_000;
export const cashAmount=z.int().positive().max(maxCoins*Object.values(denominations).reduce((sum,n)=>sum+n,0));
const coin = z.int().min(0).max(maxCoins);
export const wallet = z.strictObject({pp:coin,gp:coin,sp:coin,cp:coin});
const faces=["pp","gp","sp","cp"] as const;
export function total(w:Wallet) {
  const {pp,gp,sp,cp}=wallet.parse(w);
  return pp*1000+gp*100+sp*10+cp;
}
function mint(sum:number,into:Wallet={pp:0,gp:0,sp:0,cp:0}):Wallet {
  const out={...into};
  for (const k of faces) {
    const n=Math.min(maxCoins-out[k],Math.floor(sum/denominations[k]));
    out[k]+=n;
    sum-=n*denominations[k];
  }
  if (sum) throw new RangeError("wallet capacity");
  return out;
}
export function exchange(w:Wallet,delta:number):Wallet {
  if (!Number.isSafeInteger(delta)) throw new RangeError("amount");
  if (!delta) return wallet.parse(w);
  const sum=total(w)+delta;
  if (!Number.isSafeInteger(sum) || sum<0) throw new RangeError("funds");
  return mint(sum);
}
function tender(w:Wallet,amount:number):[Wallet,Wallet] {
  const left=wallet.parse(w),paid:Wallet={pp:0,gp:0,sp:0,cp:0};
  if (total(left)<amount) throw new RangeError("funds");
  for (const k of faces) {
    paid[k]=Math.min(left[k],Math.floor(amount/denominations[k]));
    left[k]-=paid[k];
    amount-=paid[k]*denominations[k];
  }
  if (!amount) return [left,paid];
  // Break the smallest remaining coin without collecting smaller coins just to give them back as change.
  const broken=[...faces].reverse().find(k=>left[k]>0)!;
  for (const k of faces) if (denominations[k]<denominations[broken]) {
    amount+=paid[k]*denominations[k];
    left[k]+=paid[k];
    paid[k]=0;
  }
  left[broken]--;
  return [mint(denominations[broken]-amount,left),mint(amount,paid)];
}
export function physicalExchange(w:Wallet,delta:number):Wallet {
  if (!Number.isSafeInteger(delta)) throw new RangeError("amount");
  return delta<0?tender(w,-delta)[0]:mint(delta,wallet.parse(w));
}
export function physicalPayment(from:Wallet,to:Wallet,amount:number):[Wallet,Wallet] {
  if (!Number.isSafeInteger(amount) || amount<0) throw new RangeError("amount");
  const [left,paid]=tender(from,amount);
  const received=wallet.parse(to);
  for (const k of faces) received[k]+=paid[k];
  return [left,wallet.parse(received)];
}
export function copper(input:unknown,limit=cp) {
  const v=String(input).trim();
  if (!/^\d{1,10}(?:\.\d{1,2})?$/.test(v)) throw new RangeError("amount");
  const [units,fraction=""]=v.split(".");
  return limit.parse(Number(units)*100+Number(fraction.padEnd(2,"0")));
}
export const gold=(n:number)=>`${(n/100).toFixed(2)} gp`;
export const categories=["armor","shield","weapon","scroll","potion","wand","custom"] as const;
export const slots=["armor","shield","hand","none","belt","body","chest","eyes","feet","hands","head","headband","neck","ring","shoulders","wrists"] as const;
const cl = z.int().min(1).max(20);
export const recipe = z.strictObject({
  kind:z.enum(categories),slot:z.enum(slots),cl,base:cp,enhancement:z.int().min(0).max(5),
  equivalent:z.int().min(0).max(10),fixed:cp,additional:cp,component:cp,
  spell:z.string().max(100),book:z.enum(classes),custom:cp,missing:z.int().min(0).max(20)
});
export type Recipe=z.infer<typeof recipe>;
export const basic:Recipe={kind:"armor",slot:"armor",cl:3,base:0,enhancement:1,equivalent:0,fixed:0,
  additional:0,component:0,spell:"",book:"cleric",custom:0,missing:0};
export const featFor={armor:"craftArms",shield:"craftArms",weapon:"craftArms",scroll:"scribeScroll",
  potion:"brewPotion",wand:"craftWand",custom:"craftWondrous"} as const;
export interface Qualification {
  level:number; bookLevel?:number; feats:string[]; spellReady:boolean; eligibleTarget:boolean; masterwork:boolean;
}
// Only creature/object-targeted applications. The GM still verifies the
// actual casting time, target and component requirements at the table.
export const potionSpells=new Set(["cure-light-wounds","resist-energy","guidance","haste","slow","barkskin",
  "protection-from-evil","invisibility","fly","mage-armor","greater-magic-fang","delay-poison","remove-curse",
  "good-hope","bless-weapon","heroism","shield-of-faith","protection-from-energy","greater-magic-weapon",
  "strong-jaw","magic-vestment","feather-step","endure-elements","vanish","pass-without-trace","darkvision",
  "remove-paralysis","ear-piercing-scream","cure-moderate-wounds","cure-serious-wounds","resistance","virtue"]);

export function validCircle(kind:Recipe["kind"],id:string,level:number) {
  return kind==="potion"?level<=3 && potionSpells.has(id):kind!=="wand" || level<=4;
}

export function minimumCL(book:Recipe["book"],circle:number) {
  const rank=Array.from({length:20},(_,i)=>i+1).find(n=>baseSlots(book,n)[circle]>=0);
  if (!rank) throw new RangeError("circle");
  return Math.max(1,rank-(book==="ranger" || book==="paladin"?3:0));
}

export function price(input:Recipe) {
  const r=recipe.parse(input);
  const level=r.enhancement+r.equivalent;
  const enchanted=["weapon","armor","shield"].includes(r.kind);
  if (level>10 || (!r.enhancement && (r.equivalent || r.fixed) && enchanted)) throw new RangeError("cap");
  let magic=0,material=0,charges=0,circle=-1,minimum=1;
  if (enchanted) {
    if (r.slot!==(r.kind==="weapon"?"hand":r.kind) || r.additional || r.custom || r.spell) throw new RangeError("slot");
    magic=level*level*(r.kind==="weapon"?200000:100000)+r.fixed;
    material=r.component;
    minimum=Math.max(1,3*r.enhancement);
    if (r.cl<minimum) throw new RangeError("minimum");
  } else if (r.kind==="custom") {
    if (level || r.fixed || r.spell || !r.custom) throw new RangeError("custom");
    material=r.component;
    // The GM supplies the approved base value. Only an independent extra
    // ability on an occupied slot attracts the combination surcharge.
    magic=r.custom+r.additional*(r.slot==="none"?1:1.5);
  } else {
    if (r.slot!=="none" || level || r.base || r.fixed || r.additional || r.custom || r.missing) throw new RangeError("slot");
    const spell=byId.get(r.spell);
    const binding=spell?.bindings.find(b=>b.book===r.book);
    if (!spell || !binding) throw new RangeError("spell");
    circle=binding.level;
    if (!validCircle(r.kind,spell.id,circle)) throw new RangeError("circle");
    minimum=minimumCL(r.book,circle);
    if (r.cl<minimum) throw new RangeError("minimum");
    charges=r.kind==="wand"?50:1;
    material=r.component*charges;
    magic=(circle||0.5)*r.cl*({scroll:2500,potion:5000,wand:75000} as Record<string,number>)[r.kind];
  }
  if (!Number.isSafeInteger(magic)) throw new RangeError("fraction");
  const market=cp.parse(r.base+magic+material);
  return {market,magic,material,charges,circle,minimum};
}

export function quote(target:Recipe,q:Qualification,existing?:Recipe) {
  const next=price(target);
  let prior=0,priorMaterial=0;
  if (existing) {
    const old=price(existing);
    if (old.charges || existing.kind!==target.kind || existing.slot!==target.slot || existing.base!==target.base ||
        existing.enhancement>target.enhancement || existing.equivalent>target.equivalent ||
        existing.fixed>target.fixed || existing.additional>target.additional || existing.custom>target.custom ||
        old.material>next.material || existing.cl>target.cl) throw new RangeError("upgrade");
    prior=old.market;
    priorMaterial=old.material;
  }
  const base=existing?0:target.base;
  const delta=next.market-prior;
  const material=next.material-priorMaterial;
  const magic=delta-base-material;
  if (magic<=0) throw new RangeError("difference");
  if (magic%2) throw new RangeError("fraction");
  const supplies=magic/2;
  const cost=cp.parse(base+supplies+material);
  const hours=(target.kind==="scroll"||target.kind==="potion") && magic<=25000 ? 2 : 8*Math.ceil(magic/100000);
  const feat=target.kind==="custom" && target.slot==="ring"?"forgeRing":featFor[target.kind];
  const exceptions:string[]=[];
  if (!q.feats.includes(feat)) exceptions.push(feat);
  if (q.level<featLevel[feat] || q.level<next.minimum ||
      (next.charges && (q.bookLevel??q.level)<target.cl)) exceptions.push("casterLevel");
  if (next.charges && !q.spellReady) exceptions.push("spellReady");
  if (target.kind==="potion" && !q.eligibleTarget) exceptions.push("eligibleTarget");
  if (target.kind==="custom") exceptions.push("custom");
  if (["armor","shield","weapon"].includes(target.kind) && !q.masterwork) exceptions.push("masterwork");
  return {...next,prior,delta,magic,material,base,supplies,cost,hours,dc:5+target.cl+5*target.missing,exceptions};
}
export type Quote=ReturnType<typeof quote>;
// Spell completion and trigger items use the minimum ability for this circle.
export function itemDC(circle:number) {
  if (!Number.isInteger(circle) || circle<0 || circle>9) throw new RangeError("circle");
  return 10+circle+Math.floor(circle/2);
}
