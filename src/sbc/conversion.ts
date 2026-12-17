import { digest, validate, type Snapshot } from "../exchange/contract";
import { mapDocument, planRows } from "../exchange/mapping";
import { importedStats } from "../core/imported";
import type { CoreImport } from "../core/types";
import { attackScheme, defaultLoadout, loadout } from "../rules/loadout";
import { technique } from "../rules/technique";
import type { EnergyType } from "../rules/mitigation";
import { fields, keyOf, validValue, type Parsed, type Request, type Values } from "./parser";

export interface Candidate {
  kind:Request["kind"]; name:string; uuid:string; aliases:string[]; contentId?:string;
}
export function options(block:Parsed,index:Candidate[]) {
  const matches=new Map<string,Candidate[]>();
  for (const r of block.requests) matches.set(`${r.kind}:${keyOf(r.name)}`,[]);
  for (const c of index) {
    for (const alias of new Set([c.name,...c.aliases].map(keyOf))) matches.get(`${c.kind}:${alias}`)?.push(c);
  }
  return [...matches.values()].map((list,i)=>block.slaOnly[i]?[]:list.sort((a,b)=>a.uuid.localeCompare(b.uuid)));
}
export const attackFields=["attack","count","faces","flatDamage","threshold","multiplier"] as const;
export const structuredAttack=(block:Parsed)=>block.attacks.some(g=>g.profiles.length) && block.source.attack===undefined;
export function accept(block:Parsed,choices:Candidate[][],form:Record<string,unknown>) {
  const name=String(form.name??"").trim();
  if (!name || name.length>100 || /[<>\[\]@\r\n]/.test(name) || form.review!==true) throw new RangeError("review");
  const values:Values={};
  for (const k of fields) {
    if (structuredAttack(block) && attackFields.some(f=>f===k)) continue;
    const raw=form[k];
    if (raw==="" || raw==null) {
      if (k==="hp" || k==="ac") throw new RangeError(k);
      continue;
    }
    if (!/^[+-]?\d+$/.test(String(raw)) || !validValue(k,Number(raw))) throw new RangeError(k);
    values[k]=Number(raw);
  }
  if (values.count && (values.faces===undefined || values.attack===undefined)) throw new RangeError("attack");
  const profiles=block.attacks.flatMap(g=>g.profiles);
  if (profiles.length===1 && values.count && block.source.attack!==undefined) {
    for (const k of ["attack","flatDamage"] as const) {
      if (Math.abs((values[k]??0)-profiles[0].enhancement)>999) throw new RangeError(k);
    }
  }
  const refs=block.requests.map((r,i)=>{
    if (block.slaOnly[i]) return null;
    const uuid=form[`ref${i}`];
    const match=choices[i].find(c=>c.uuid===uuid);
    if (uuid!=="skip" && !match) throw new RangeError("mapping");
    return match??null;
  });
  return {name,values,refs};
}
export type Review=ReturnType<typeof accept>;

export async function identity(block:Parsed,origin:string) {
  const content=await digest(block.rows.map(r=>keyOf(r.line)));
  const key=await digest(["sbc",keyOf(origin)||keyOf(block.name)||content]);
  return {key,content};
}

export async function convert(block:Parsed,source:Awaited<ReturnType<typeof identity>>,review:Review) {
  const {values:v,refs,name}=review;
  const stats:Snapshot={hp:v.hp!,max:v.hp!,temp:0,ac:v.ac!,touch:v.touch??null,flat:v.flat??null,
    cmd:v.cmd??null,fort:v.fort??null,ref:v.ref??null,will:v.will??null,bab:v.bab??null,init:v.init??null,
    speed:v.speed??null,slots:[],wealth:null,nonlethal:null};
  const row=validate({uuid:`Actor.${source.key}`,name,kind:"Actor",subtype:"npc",group:"actors",
    actor:{stats,attributes:block.attributes,wallet:{pp:0,gp:0,sp:0,cp:0},race:"",classes:[]},
    links:refs.flatMap(r=>r?[r.uuid]:[]),notes:[]});
  const selected=new Map(refs.flatMap(r=>r?[[r.uuid,r] as const]:[]));
  let profiles=block.attacks.flatMap(g=>g.profiles);
  if (profiles.length===1 && block.source.attack!==undefined) {
    const [p]=profiles;
    profiles=v.count && v.attack!==undefined && v.faces!==undefined ? [attackScheme.parse({...p,
      bonus:v.attack-p.enhancement,count:v.count,faces:v.faces,flat:(v.flatDamage??0)-p.enhancement,
      threshold:v.threshold??20,multiplier:v.multiplier??2})] : [];
  }
  const npcScores=Object.fromEntries(Object.entries(block.attributes).filter(([,n])=>n!==null));
  const {defenseArray,negativeLevels,afflictions}=block.core;
  const candidate=block.defenses.find(e=>e.defense?.kind==="dr")?.defense;
  const reduction=defenseArray?.dr.length===1?defenseArray.dr[0]:undefined;
  const dr=candidate?.kind==="dr" && reduction?.amount===candidate.amount &&
    (candidate.bypassOr?reduction.match==="any" && reduction.requires.length===2 &&
      reduction.requires[0]===candidate.bypass && reduction.requires[1]===candidate.bypassOr
      :candidate.bypass==="none"?!reduction.requires.length
      :reduction.requires.length===1 && reduction.requires[0]===candidate.bypass)?candidate:undefined;
  const energy:Partial<Record<EnergyType,{resistance?:number;immune?:boolean}>>={};
  for (const {defense:d} of block.defenses) {
    if (!d || d.kind==="dr") continue;
    const proven=defenseArray?.energy.find(e=>e.type===d.type);
    if (d.kind==="resist" && proven?.resistance===d.amount) (energy[d.type]??={}).resistance=d.amount;
    if (d.kind==="immune" && proven?.immune) (energy[d.type]??={}).immune=true;
  }
  // Keep the old fields and hash when they already express the reviewed mechanics.
  const arrayDR=dr?[]:defenseArray?.dr??[];
  const arrayEnergy=defenseArray?.energy.filter(e=>e.vulnerable || e.resistance!==(energy[e.type]?.resistance??0) ||
    e.immune!==(energy[e.type]?.immune??false))??[];
  const core:CoreImport={...(defenseArray && (arrayDR.length || arrayEnergy.length) &&
    {defenseArray:{...defenseArray,dr:arrayDR,energy:arrayEnergy}}),
    ...(negativeLevels && {negativeLevels}),...(afflictions && {afflictions})};
  const added=importedStats(core);
  const penalty=(negativeLevels?.temp??0)+(negativeLevels?.permanent??0);
  // With unknown HD, the injury engine must not use caster level (or its default of 1) as the death threshold.
  const creature=penalty?{level:block.hitDice??0}:undefined;
  const bag=loadout.parse({...defaultLoadout,active:profiles[0]?.id??"",profiles,
    ...(v.bab!==undefined && v.bab>=0 && v.bab<=50 && {bab:v.bab}),
    ...(dr && {bypass:dr.bypass,...(dr.bypassOr && {bypassOr:dr.bypassOr})})});
  // Never copy arbitrary pack effects, flags, descriptions or scripts.
  const items=[...[...selected.values()].map(r=>({type:r.kind,name:r.name,system:{contentId:r.contentId??""}})),
    ...block.abilities.flatMap(({name,value})=>value?[{type:"feat" as const,name,system:{technique:technique.parse(value)}}]:[])];
  const hash=await digest([source.content,row,v,bag,energy,dr?.amount??null,items,
    ...(Object.keys(core).length?[core]:[]),...(creature?[creature]:[])]);
  const [plan]=await planRows("sbc",[{...row,hash}],new Map());
  const data=mapDocument(plan,new Map(),new Map());
  const system=data.system as Record<string,unknown>;
  return {...data, _id:plan.id, name, items, flags:{"pf1-reborn":{sbc:{...source,hash:plan.hash,
    printed:block.source,derived:block.derived,values:v,attributes:block.attributes}}},
    system:{...system,...added,npcScores,loadout:bag,...(dr && {dr:dr.amount}),...(creature && {creature}),energy,
      hp:{value:Math.max(1,v.hp!-5*penalty),max:v.hp!,temp:0},
      defenses:{touch:stats.touch,flat:stats.flat,maneuver:stats.cmd},attack:{base:v.attack??0,cmb:v.cmb??null},
      damage:{count:v.count??0,faces:v.faces??6,flat:v.flatDamage??0,threshold:v.threshold??20,multiplier:v.multiplier??2},
      battle:{fort:stats.fort,ref:stats.ref,will:stats.will,sr:v.sr??0,level:v.cl??1}}};
}
