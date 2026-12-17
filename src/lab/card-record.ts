import { cardRecords, saveCardRecord } from "../economy/ledger";
import { checkGM, report, writerEpoch } from "./authority";
import type { Combat, Event } from "./battle-state";
import type { Line } from "./cards";
import { LabError } from "./settlement";

export interface CardRecord {
  version:1; nonce:string; gm:string; epoch:string; boundary:string; title:string;
  state:"review"|"manual"|"discarded"|"closed";
  first:number; original:Line[]; lines:Line[]; request?:string; declaration?:string;
}

export function cardRecordKeys(store:Record<string,string>) {
  return Object.keys(store).flatMap(key=>{
    const ref=/^card_([a-zA-Z0-9]{16})_([a-zA-Z0-9]{16})$/.exec(key);
    return ref?[{combatId:ref[1],messageId:ref[2]}]:[];
  });
}

let cache=new WeakMap<Combat,Record<string,string>>();
let local=new WeakMap<Combat,Record<string,string>>();
let loading=new WeakMap<Combat,Set<()=>void>>();
export function resetRecords() {cache=new WeakMap();local=new WeakMap();loading=new WeakMap();}

export function readRecord(raw:string|undefined):CardRecord|undefined {
  if (!raw) return;
  const r=JSON.parse(raw) as CardRecord;
  if (r?.version!==1 || typeof r.nonce!=="string" || typeof r.gm!=="string" ||
      !["review","manual","discarded","closed"].includes(r.state) || !Array.isArray(r.lines) ||
      !Array.isArray(r.original) || r.original.length!==r.lines.length || r.lines.length>100 ||
      (r.declaration!==undefined && (typeof r.declaration!=="string" || !/^[a-f0-9]{64}$/.test(r.declaration) ||
        r.lines.length>1 || !r.lines.length && r.state!=="manual")) ||
      !Number.isInteger(r.first) || r.first<0 || r.first>r.lines.length) throw new LabError("Conflict");
  return r;
}

export function cachedRecord(c:Combat,id:string) {
  return readRecord(local.get(c)?.[id]??cache.get(c)?.[id]);
}

async function readHistory(c:Combat,generation:typeof cache) {
  const epoch=writerEpoch();
  for (let attempt=0;generation===cache && epoch===writerEpoch();attempt++) {
    try {return await cardRecords(c.id);}
    catch (error) {
      if (!(error instanceof LabError && error.code==="Pending") || attempt>=20) throw error;
      await new Promise(resolve=>setTimeout(resolve,100));
    }
  }
}

export function loadRecords(c:Combat,resume:()=>void) {
  if (cache.has(c)) return;
  const pending=loading.get(c);
  if (pending) {pending.add(resume);return;}
  checkGM();
  const generation=cache;
  const requests=loading,resumes=new Set([resume]);
  requests.set(c,resumes);
  void readHistory(c,generation).then(rows=>{
    if (!rows || generation!==cache) return;
    checkGM();
    cache.set(c,rows);
    for (const ready of resumes) ready();
  }).finally(()=>requests.delete(c)).catch(error=>{
    if (!(error instanceof LabError && error.code==="Unavailable")) report(error);
  });
}

export async function persistRecord(combatId:string,id:string,r:CardRecord,c?:Combat) {
  const raw=JSON.stringify(r);
  const generation=local;
  await saveCardRecord(combatId,id,raw);
  if (!c || generation!==local) return;
  const known=local.get(c)??Object.create(null) as Record<string,string>;
  known[id]=raw;
  local.set(c,known);
}

export function persist(c:Combat,id:string,r:CardRecord) {
  return persistRecord(c.id,id,r,c);
}

export type CardEvent=Pick<Event,"card">&{phase:Event["phase"]|"unknown"};

export function progress(record:CardRecord,log:CardEvent[]) {
  const rows=Array<CardEvent["phase"]|undefined>(record.lines.length);
  for (const e of log) {
    const ref=e.card!;
    if (ref.total!==rows.length || ref.first<0 || ref.count<1 || ref.first+ref.count>rows.length) continue;
    for (let i=ref.first;i<ref.first+ref.count;i++) rows[i]=e.phase;
  }
  const written=log.length?rows.filter(v=>v==="done").length:record.first;
  const unresolved=rows.filter(v=>v==="applying" || v==="undoing").length;
  const unknown=rows.filter(v=>v==="unknown").length;
  const uncertain=unresolved+unknown+rows.filter(v=>v==="manual").length;
  const remaining=Array.from(rows, (v,i)=>v===undefined && i>=record.first?i:-1).filter(i=>i>=0);
  return {written,uncertain,unresolved,unknown,remaining,rows};
}

export function terminalRecord(record:CardRecord,audit:ReturnType<typeof progress>):CardRecord {
  if (audit.unresolved || audit.unknown) throw new LabError("Pending");
  const state=audit.rows.includes("manual")?"manual":audit.remaining.length?"discarded":"closed";
  return {...record,first:audit.written,state};
}
