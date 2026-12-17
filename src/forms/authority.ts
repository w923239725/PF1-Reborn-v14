import { requireDirector, scope, writerEpoch } from "../lab/authority";
import { LabError } from "../lab/settlement";

const keys=new Set(["alignment","summonBatchId","summon","summoner","expires","summonDisplay","formAttack","formTemplate","summonProfile"]);
type Issuance={id:string;batch:string;scene?:LabScene;actor?:string};
let issuing:Issuance|undefined;

export function verifyFormEpoch(epoch:string) {
  requireDirector();
  if (epoch!==writerEpoch()) throw new LabError("Conflict");
}

export async function issue<T>(expected:Issuance,create:()=>Promise<T>) {
  requireDirector();
  if (issuing) throw new LabError("Conflict");
  issuing=expected;
  try {return await create();}
  finally {issuing=undefined;}
}

export function authorityPath(path:string,creating=false) {
  const parts=path.split(".");
  while (parts[0]==="delta" || parts[0]==="prototypeToken") parts.shift();
  if (/^(?:==|-=)(?:delta|prototypeToken)$/.test(parts[0])) return !creating;
  const [root,domain,key]=parts.map(v=>v.replace(/^(?:==|-=)/,""));
  return root==="flags" && (parts[0]!==root || !creating && !domain || domain===scope &&
    (parts[1]!==domain || !creating && !key || keys.has(key)));
}

export function guardFormFlags(fields:string[],userId:string,doc?:foundry.documents.Actor|LabToken) {
  if (!fields.some(k=>authorityPath(k,!!doc))) return;
  requireDirector();
  if (game.user.id!==userId) throw new LabError("Blocked");
  if (!doc) return;
  const batch=doc.getFlag(scope,"summonBatchId");
  if (batch!=null && (!issuing || batch!==issuing.batch || doc.id!==issuing.id ||
      ("actorLink" in doc?doc.actorLink || doc.parent!==issuing.scene || doc.actorId!==issuing.actor:
        !!issuing.scene || doc.type!=="npc"))) throw new LabError("Blocked");
}
