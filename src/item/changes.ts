import { z } from "zod";
import { abilities, jobs } from "../character/keys";
import { skills } from "../character/skills";
import type { Facts, Source } from "../character/house";
import { changeTypes } from "./contract";

type Actor=foundry.documents.Actor;
const variables=new Set(["@item.level",...jobs.map(job=>`@classes.${job}.level`)]);
const variable=/^@(?:level|item\.level|classes\.[a-z]+\.level)/;
const integer=/^\d{1,6}/;
const op=/^(?:min|max|floor|ceil|[()+*/,-])/;

// The grammar deliberately cannot access arbitrary properties, dice, macros or functions.
export function formula(input:string,level=1,steps:readonly {job:string}[]=[]) {
  if (!input.trim() || input.length>160) throw new RangeError("Invalid formula");
  let rest=input.trim(),budget=80;
  function take() {
    const token=(variable.exec(rest)??integer.exec(rest)??op.exec(rest))?.[0];
    if (!token || --budget<0) throw new RangeError("Invalid expression");
    rest=rest.slice(token.length).trimStart();
    return token;
  }
  function atom(depth:number):number {
    if (depth>12) throw new RangeError("Expression too deep");
    const token=take();
    if (token==="+" || token==="-") return (token==="-"?-1:1)*atom(depth+1);
    if (token==="@level") return steps.length;
    if (variables.has(token)) return token==="@item.level"?level:steps.filter(s=>s.job===token.split(".")[1]).length;
    if (/^\d+$/.test(token)) return Number(token);
    if (token==="(") {
      const n=expression(depth+1);
      if (take()!==")") throw new RangeError("Expected closing parenthesis");
      return n;
    }
    if (!["min","max","floor","ceil"].includes(token) || take()!=="(") throw new RangeError("Invalid operator");
    let n=expression(depth+1);
    if (token==="floor") n=Math.floor(n);
    else if (token==="ceil") n=Math.ceil(n);
    else {
      if (take()!==",") throw new RangeError("Expected two arguments");
      const other=expression(depth+1);
      n=token==="min"?Math.min(n,other):Math.max(n,other);
    }
    if (take()!==")") throw new RangeError("Expected closing parenthesis");
    return n;
  }
  function term(depth:number) {
    let n=atom(depth);
    while (/^[*/]/.test(rest)) {
      const operator=take(),other=atom(depth);
      n=operator==="*"?n*other:n/other;
      if (!Number.isFinite(n) || Math.abs(n)>1e9) throw new RangeError("Invalid product");
    }
    return n;
  }
  function expression(depth:number) {
    let n=term(depth);
    while (/^[+-]/.test(rest)) n+=(take()==="+"?1:-1)*term(depth);
    return n;
  }
  const n=expression(0);
  if (rest || !Number.isFinite(n) || Math.abs(n)>999) throw new RangeError("Invalid formula result");
  return Math.trunc(n);
}

const numeric=new Set(["hp","ac","touch","flat","flatTouch","bab","cmb","cmd","fort","ref","will",
  "initiative","attack","speed",...abilities,...skills.map(s=>`skill:${s.id}`)]);
const rollTargets=new Set(["attack","damage","ac","save","skill"]);
export const safeText=(max:number)=>z.string().max(max).refine(v=>!/[\p{Bidi_Control}<>\x00-\x08\x0b\x0c\x0e-\x1f\x7f-\x9f]/u.test(v));
export const changeSchema=z.strictObject({
  kind:z.enum(["adjust","set","bonus"]),target:safeText(64),formula:safeText(160),type:z.enum(changeTypes),
  when:z.enum(["always","wounded","armored","bow"]),reason:safeText(120)
}).refine(c=>(c.kind==="bonus"?rollTargets:numeric).has(c.target) && !!c.reason.trim(),"Unsupported change")
  .refine(c=>{try {formula(c.formula);return true;} catch {return false;}},"Invalid formula");
export const changesSchema=z.array(changeSchema).max(32);

export function itemChanges(a:Actor,i:foundry.documents.Item,facts:Facts):Source[] {
  const d=i.system.details;
  if (!d?.changes?.length) return [];
  const parsed=changesSchema.safeParse(d.changes);
  if (!parsed.success) {console.warn("PF1 Reborn | Invalid changes ignored",i.id);return [];}
  const out:Source[]=[];
  for (const c of parsed.data) {
    if (c.when!=="always" && !facts[c.when]) continue;
    try {
      const amount=formula(c.formula,d.level??1,a.system.build?.steps);
      out.push({kind:c.kind,amount,type:c.type,target:c.target,when:c.when,reason:c.reason,
        source:`item:${i.id}`,ability:"str",typed:true});
    } catch (error) {
      if (!(error instanceof RangeError)) throw error;
      console.warn("PF1 Reborn | Change needs review",i.id,c.target);
    }
  }
  return out;
}

export function stackChanges(list:Source[]) {
  const best=new Map<string,Source>();
  const key=(r:Source)=>`${r.target}:${r.type}`;
  const exclusive=(r:Source)=>r.typed && r.kind==="adjust" && r.amount>0 &&
    !["untyped","dodge","circumstance"].includes(r.type);
  for (const r of list) if (exclusive(r) && (best.get(key(r))?.amount??0)<r.amount) best.set(key(r),r);
  return list.filter(r=>!exclusive(r) || best.get(key(r))===r);
}
