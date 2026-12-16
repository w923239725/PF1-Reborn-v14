import { sha256 } from "@noble/hashes/sha2.js";
import { bytesToHex } from "@noble/hashes/utils.js";
import { z } from "zod";
import { auditRecord } from "../economy/ledger";
import { plain } from "../governance/sources";
import { checkGM } from "../lab/authority";
import { LabError } from "../lab/settlement";

export const digest=(value:unknown)=>bytesToHex(sha256(new TextEncoder().encode(JSON.stringify(value))));
const hash=z.string().regex(/^[a-f0-9]{64}$/);
const entry=z.strictObject({
  key:hash,actor:plain,gm:plain,at:z.int().nonnegative(),ref:hash,
  action:z.enum(["review","waive","revoke","admit"]),reason:plain
});
const journal=z.array(entry).max(10000);
export const marks=z.record(hash,z.strictObject({ref:hash,action:z.enum(["review","waive","revoke"])}));
// Unbound 1.4.0 receipts remain readable as history, never as an approval for a new owner.
const grant=z.strictObject({actor:plain,ref:hash});
export const admissions=z.record(hash,z.union([grant,hash]));
export type Grants=z.infer<typeof admissions>;
export function scopedGrants(uuid:string,value:unknown) {
  const result:Record<string,z.infer<typeof grant>>={};
  for (const [key,row] of Object.entries(admissions.parse(value??{})))
    if (typeof row!=="string" && row.actor===uuid) result[key]=row;
  return result;
}

export async function readReceipt(ref:string,actor:string) {
  checkGM();
  const raw=await auditRecord();
  checkGM();
  const row=journal.parse(raw==null?[]:JSON.parse(raw)).find(e=>e.ref===ref);
  if (!row || row.actor!==actor) throw new LabError("Conflict");
  return row;
}

// Called inside the designated writer's queue. Only opaque receipt IDs leave the GM ledger.
export async function record(actor:string,key:string,action:z.infer<typeof entry>["action"],reason:string) {
  checkGM();
  const raw=await auditRecord();
  const rows=journal.parse(raw==null?[]:JSON.parse(raw));
  const at=Date.now(),gm=game.user.id;
  const ref=digest([actor,key,action,gm,at,rows.length]);
  const value=JSON.stringify(journal.parse([...rows,{actor,key,action,reason,gm,at,ref}]));
  checkGM();
  if (await auditRecord(value)!==value) throw new LabError("Uncertain");
  return ref;
}
