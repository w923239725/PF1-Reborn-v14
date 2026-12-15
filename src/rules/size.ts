import { z } from "zod";

export const sizes=["fine","diminutive","tiny","small","medium","large","huge","gargantuan","colossal"] as const;
export type Size=typeof sizes[number];
export type Stature={base:Size|"auto";shape:"tall"|"long"};
export const sizeChange=z.discriminatedUnion("kind",[
  z.strictObject({kind:z.literal("actual"),steps:z.int().min(-8).max(8).refine(n=>n!==0),person:z.boolean().optional()})
    .refine(c=>!c.person || Math.abs(c.steps)===1),
  z.strictObject({kind:z.literal("effective"),steps:z.int().min(1).max(8),filter:z.enum(["bow","melee","natural","all"])})
]);
export type SizeChange=z.infer<typeof sizeChange>;

export const labels=["超微型","微型","超小型","小型","中型","大型","超大型","巨型","超巨型"];
const attack=[8,4,2,1,0,-1,-2,-4,-8];
const spaces=[0.5,1,2.5,5,5,10,15,20,30];
const reach={tall:[0,0,0,5,5,10,15,20,30],long:[0,0,0,5,5,5,10,15,20]};
export function sizeStats(index:number,shape:Stature["shape"]="tall") {
  if (!sizes[index]) throw new RangeError("Invalid body size");
  return {index,name:sizes[index],attack:attack[index],maneuver:0-attack[index],
    stealth:4*(4-index),fly:2*(4-index),space:spaces[index],reach:reach[shape][index]};
}
export function body(base:Size,shape:Stature["shape"],changes:SizeChange[]) {
  const original=sizeStats(sizes.indexOf(base),shape);
  const actual=changes.filter(c=>c.kind==="actual");
  const positive=Math.max(0,...actual.map(c=>c.steps)),negative=Math.min(0,...actual.map(c=>c.steps));
  const conflict=positive>0 && negative<0;
  const shift=conflict?0:positive || negative;
  const index=Math.max(0,Math.min(8,original.index+shift));
  const delta=index-original.index;
  const person=actual.some(c=>c.person && c.steps===shift);
  const str=person?Math.sign(delta)*2:0;
  return {original,current:sizeStats(index,shape),delta,str,dex:-str,person,conflict,actual,shift,
    effective:changes.filter(c=>c.kind==="effective")};
}
export type Body=ReturnType<typeof body>;

// PF1 FAQ "Size Changes, Effective Size Changes, and Damage Dice Progression".
const ladder=[1,2,3,4,6,8,10].map(faces=>({count:1,faces})).concat(
  [2,3,4,6,8,12].flatMap(count=>[6,8].map(faces=>({count,faces}))),{count:16,faces:6});
function shiftOne(count:number,faces:number,size:number,up:boolean) {
  if (faces===10 && count>1) {
    const next=count*(up?2:1);
    if (next>12) throw new RangeError("Damage outside PF1 chart");
    return {count:next,faces:8};
  }
  if (faces===4 && count>1) {
    if (count%2===0) {count/=2;faces=8;}
    else if (count%3===0) {count=count/3*2;faces=6;}
    else throw new RangeError("Ambiguous d4 progression");
  }
  if (faces===12) {count*=2;faces=6;}
  let at=ladder.findIndex(d=>d.count===count && d.faces===faces);
  if (at<0 && count>1 && count<16) {
    if (faces===6) {
      const lower=ladder.filter(d=>d.faces===6 && d.count<count).at(-1);
      at=ladder.findIndex(d=>d.faces===8 && d.count===lower?.count);
    } else if (faces===8) at=ladder.findIndex(d=>d.faces===6 && d.count>count);
  }
  if (at<0) throw new RangeError("Unsupported damage progression");
  const steps=up?(size<=3 || at<=4?1:2):(size<=4 || at<=5?-1:-2);
  const next=ladder[Math.max(0,at+steps)];
  if (!next || next.count>16) throw new RangeError("Damage outside PF1 chart");
  return next;
}
export function resizeDice(count:number,faces:number,from:number,to:number) {
  if (!Number.isInteger(from) || !Number.isInteger(to) || from<0 || from>8 || to<0 || to>8) throw new RangeError("Size");
  if (count) for(let i=from;i!==to;i+=Math.sign(to-from)) {
    ({count,faces}=shiftOne(count,faces,i,to>from));
  }
  return {count,faces};
}
export function weaponSizing(b:Body,bow:boolean,natural:boolean,ranged:boolean,additional=0,base=b.original.index) {
  const effects=b.effective.filter(v=>v.filter==="all" || (v.filter==="bow" && bow) ||
    (v.filter==="natural" && natural) || (v.filter==="melee" && !ranged && !bow && !natural));
  const best=effects.reduce<(typeof effects)[number]|undefined>(
    (best,v)=>!best || v.steps>best.steps?v:best,undefined);
  const applied=best && best.steps>=additional?best:undefined;
  const effective=Math.max(applied?.steps??0,additional);
  const held=base+b.delta;
  // Enlarge returns projectiles to normal; Reduce shrinks bow damage, not thrown damage.
  const normal=b.person && (bow?b.delta>0:ranged);
  const actual=normal?base:held;
  const damage=actual+effective;
  // The GM-authored scheme supplies the actual grip and attack adjustment, not a way to infer wielding feats.
  const problem=Math.abs(base-b.original.index)>2?"wielding":
    !sizes[held]?"physical":!sizes[damage]?"effective":undefined;
  return {base,held,actual,damage,effective,applied,suppressed:effects.filter(v=>v!==applied),problem};
}

export function weaponSize(b:Body,bow:boolean,natural:boolean,ranged:boolean,additional=0) {
  const sizing=weaponSizing(b,bow,natural,ranged,additional);
  if (sizing.problem) throw new RangeError("Weapon size outside PF1 chart");
  return sizing.damage;
}
