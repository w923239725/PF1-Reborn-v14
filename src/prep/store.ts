import { z } from "zod";
import { checkGM, scope } from "../lab/authority";
import { LabError } from "../lab/settlement";
import { turnWrite } from "../lab/turn";
import { pending } from "../lab/battle-state";
import { ensureSettled, equal, passageReceipt, prepRecord } from "../economy/ledger";
import { config, type Presets } from "./model";

export const say=(cn:string,en:string)=>game.i18n.lang==="cn"?cn:en;
export function enabled() {
  return !!game.user?.isGM && game.user.active && game.socket.connected &&
    game.settings.get(scope,"labGM")===game.user.id && game.settings.get(scope,"gmPrep")===true;
}
export function guard() {
  checkGM();
  if (!enabled()) throw new LabError("Blocked");
}
export function requirePrep(ok:unknown,cn:string,en:string):asserts ok {
  if (!ok) throw new Error(say(cn,en));
}
const id=z.string().regex(/^[A-Za-z0-9]{16}$/);
const name=z.string().trim().min(1).max(60).regex(/^[^<>\p{C}]+$/u);
const presets=z.strictObject({party:config.shape.party,rows:z.array(z.strictObject({id,name,draft:config})).max(30)
  .refine(rows=>new Set(rows.map(r=>r.id)).size===rows.length)});
const xy=z.strictObject({_id:id,x:z.int(),y:z.int()});
const grid=z.strictObject({width:z.int().positive(),height:z.int().positive(),padding:z.number().min(0).max(.5),
  shiftX:z.int(),shiftY:z.int(),size:z.int().min(20),tokens:z.array(xy),lights:z.array(xy),
  walls:z.array(z.strictObject({_id:id,c:z.array(z.int()).length(4)}))});
export type Frame=z.infer<typeof grid>;
const batch=z.strictObject({
  id,kind:z.enum(["encounter","pair","grid"]),title:z.string().max(512),phase:z.enum(["building","done","clearing"]),
  scene:id,copy:z.boolean().optional(),priorScene:id.optional(),combat:id.optional(),combatants:z.array(id).optional(),
  chest:id.optional(),chestItems:z.union([z.array(id),z.array(z.strictObject({id,quantity:z.int().min(1).max(1000000)}))]).optional(),
  chestWallet:z.record(z.enum(["pp","gp","sp","cp"]),z.int().min(0).max(100000000)).optional(),copyStamp:z.string().optional(),
  actors:z.array(id).max(65),tokens:z.array(id).max(96),
  regions:z.array(z.strictObject({scene:id,id,stamp:z.string().regex(/^[a-f0-9]{64}$/).optional()})).max(2),
  light:z.strictObject({before:z.number(),after:z.number()}).optional(),
  music:z.strictObject({start:id,playing:z.array(id).optional(),paused:z.array(z.strictObject({id,sounds:z.array(id)}))}).optional(),
  restoring:z.strictObject({light:z.boolean(),music:z.boolean(),scene:z.boolean()}).optional(),
  grid:z.strictObject({before:grid,after:grid}).optional()
});
export type Batch=z.infer<typeof batch>;
const state=z.strictObject({version:z.literal(1),presets,batches:z.array(batch).max(50)});
type State=z.infer<typeof state>;
export function start(kind:Batch["kind"],scene:string,title:string):Batch {
  guard();
  return {kind,id:foundry.utils.randomID(),scene,title:title.slice(0,512),phase:"building",actors:[],tokens:[],regions:[]};
}
export async function readPrep():Promise<State> {
  guard();
  const raw=await prepRecord();
  guard();
  return raw==null?{version:1,presets:{party:[],rows:[]},batches:[]}:state.parse(JSON.parse(raw));
}
async function persist(s:State) {
  guard();
  const raw=JSON.stringify(state.parse(s));
  requirePrep(raw.length<=4_000_000,"备团快照过大，请先清理旧批次。","Prep snapshot too large; clear earlier batches first.");
  await prepRecord(raw);
}
async function settled(recovery?:string) {
  guard();
  await ensureSettled();
  const passage=await passageReceipt();
  const data=await readPrep();
  if (data.batches.some(b=>b.phase!=="done" && b.id!==recovery) ||
      passage && JSON.parse(passage).phase!=="done" || [...game.combats].some(c=>pending(c))) throw new LabError("Pending");
  return data;
}
export async function savePresets(next:Presets,prior:Presets) {
  guard();
  const value=presets.parse(next);
  await turnWrite(async()=>{
    const data=await settled();
    if (!equal(prior,data.presets)) throw new LabError("Conflict");
    data.presets=value;
    await persist(data);
  });
  return value;
}
type Undo=(b:Batch)=>Promise<void>;
// Reserve explicit IDs before the first side effect. Replay only the inverse, never a failed creation.
export function commitPrep(b:Batch,run:(checkpoint:()=>Promise<void>)=>Promise<void>,undo:Undo) {
  guard();
  return turnWrite(async()=>{
    const data=await settled();
    if (data.batches.some(other=>other.id===b.id)) throw new LabError("Duplicate");
    if (data.batches.some(other=>other.kind==="encounter" &&
        (b.kind==="encounter" && (other.scene===b.scene || b.music && other.music) ||
         b.kind==="grid" && other.scene===b.scene))) throw new LabError("Conflict");
    data.batches.push(b);
    await persist(data);
    try {
      guard();
      await run(()=>persist(data));
      b.phase="done";
      await persist(data);
    } catch (error) {
      b.phase="building";
      try {
        guard();
        await undo(b);
        data.batches.pop();
        await persist(data);
        ui.notifications.warn(say("未能完成操作，已清理本批写入。","Operation failed; this batch was rolled back."));
      } catch (failure) {
        console.error("PF1 Reborn | Prep recovery required",error,failure);
        throw new LabError("Pending");
      }
      throw error;
    }
  });
}
export function undoPrep(expected:Batch,undo:Undo,preflight?:(b:Batch)=>void) {
  guard();
  return turnWrite(async()=>{
    const data=await settled(expected.id);
    const b=data.batches.find(row=>row.id===expected.id);
    if (!b || !equal(b,expected)) throw new LabError("Conflict");
    if (b.kind==="encounter" && data.batches.slice(data.batches.indexOf(b)+1)
      .some(row=>row.kind==="grid" && row.scene===b.scene)) throw new LabError("Conflict");
    preflight?.(b);
    if (b.phase==="done") {
      b.phase="clearing";
      await persist(data);
    }
    guard();
    await undo(b);
    data.batches.splice(data.batches.indexOf(b),1);
    await persist(data);
  });
}
