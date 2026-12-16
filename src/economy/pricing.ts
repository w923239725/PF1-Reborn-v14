import { z } from "zod";
import { classes } from "../spells/schema";
import { byId } from "../spells/catalog";
import { baseSlots } from "../character/progression";
import type { Wallet } from "../character/rules";
import { featLevel } from "../character/craft-feats";

export const denominations = {pp:1000,gp:100,sp:10,cp:1} as const;
export const cp = z.int().min(0).max(100_000_000_000);
const coin = z.int().min(0).max(100_000_000);
export const wallet = z.strictObject({pp:coin,gp:coin,sp:coin,cp:coin});
export function total(w:Wallet) {
  const {pp,gp,sp,cp}=wallet.parse(w);
  return pp*1000+gp*100+sp*10+cp;
}
export function exchange(w:Wallet,delta:number):Wallet {
  if (!Number.isSafeInteger(delta)) throw new RangeError("amount");
  if (!delta) return wallet.parse(w);
  const sum=total(w)+delta;
  if (!Number.isSafeInteger(sum) || sum<0) throw new RangeError("funds");
  const pp=Math.min(100_000_000,Math.floor(sum/1000));
  const gp=Math.min(100_000_000,Math.floor((sum-pp*1000)/100));
  const lower=sum-pp*1000-gp*100;
  const sp=Math.min(100_000_000,Math.floor(lower/10));
  return wallet.parse({pp,gp,sp,cp:lower-sp*10});
}
export function copper(input:unknown) {
  const v=String(input).trim();
  if (!/^\d{1,10}(?:\.\d{1,2})?$/.test(v)) throw new RangeError("amount");
  const [units,fraction=""]=v.split(".");
  return cp.parse(Number(units)*100+Number(fraction.padEnd(2,"0")));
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
