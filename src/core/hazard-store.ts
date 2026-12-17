import { hazardRecord } from "../economy/ledger";
import { decision } from "../governance/policy";
import { requireDirector, scope } from "../lab/authority";
import { LabError } from "../lab/settlement";
import { byId } from "../spells/catalog";
import { emptyHazard, hazardSchema, type Hazard } from "./types";

type Actor=foundry.documents.Actor;
export type TrapStep={actor:string;before:string;after:string};
export function usableHazard(h:Hazard) {
  if (h.spell && (!byId.has(h.spell) || decision()({contentId:h.spell}).availability!=="allowed"))
    throw new LabError("Blocked");
}
export async function saveSecret(h:Hazard) {
  requireDirector();
  const data=hazardSchema.parse(h);
  usableHazard(data);
  const key=foundry.utils.randomID()+foundry.utils.randomID();
  await hazardRecord(key,JSON.stringify(data));
  return key;
}
export async function sealHazard(a:Actor) {
  requireDirector();
  const h=a.system.hazard??(a.system.hazardKey?hazardSchema.parse(JSON.parse(await hazardRecord(a.system.hazardKey))):emptyHazard);
  const key=await saveSecret({...h,region:null});
  a.updateSource({"system.hazard":null,"system.hazardKey":key,"system.secret":true,"==ownership":{default:0}});
}
export async function readHazard(a:Actor) {
  requireDirector();
  if (a.type!=="hazard" || !a.isOwner || a.isToken) throw new LabError("Blocked");
  const key=a.system.hazardKey;
  const h=hazardSchema.parse(JSON.parse(await hazardRecord(key)));
  if (a.system.hazardKey!==key) throw new LabError("Conflict");
  return h;
}
export function trapActor(step:TrapStep) {
  requireDirector();
  const a=game.actors.get(step.actor);
  if (a?.type!=="hazard" || a.isToken || !a.isOwner) throw new LabError("Conflict");
  return a;
}
export async function changeTrap(step:TrapStep,undo:boolean,proof?:string) {
  const a=trapActor(step),key=undo?step.before:step.after;
  if (a.system.hazardKey!==(undo?step.after:step.before)) throw new LabError("Conflict");
  const saved=await a.update({"system.hazardKey":key,...(proof && {[`flags.${scope}.financeStep`]:proof})});
  if (!saved || trapActor(step)!==a || a.system.hazardKey!==key) throw new LabError("Uncertain");
  return saved;
}
