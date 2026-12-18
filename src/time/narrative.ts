import { elapsed } from "../chronicle/record";
import { requireSafeSkip } from "../depth/health";
import { ensureSettled } from "../economy/ledger";
import { requireDirector, scope, writerEpoch } from "../lab/authority";
import { LabError } from "../lab/settlement";
import { turnWrite } from "../lab/turn";
import { clockRevision, clockText, dayNumber, inEncounter, jumpTo, periodAt, periods, type Jump, type Period } from "./plan";
import { say } from "../ux/settings";

export type TimeMode="narrative"|"strict";
export const timeMode=():TimeMode=>game.settings.get(scope,"timeMode")==="strict"?"strict":"narrative";
const phaseKey="narrativePhase";
type Phase={key:Period;at:number;marker:string};
type Light={scene:LabScene;overlay:Phase;before:number;after:number};
type Receipt={epoch:string;revision:string;at:number} & (
  {kind:"jump";from:number;light?:Light} |
  {kind:"phase";scene:LabScene;phase:Phase;before:Phase|null;darkness:number}
);
let last:Receipt|undefined;

function phase(scene:LabScene) {
  const raw=scene.getFlag(scope,phaseKey) as Phase|undefined;
  return raw && periods.some(p=>p.key===raw.key) && Number.isSafeInteger(raw.at) && typeof raw.marker==="string"?
    {key:raw.key,at:raw.at,marker:raw.marker}:null;
}
export function currentPeriod() {
  const now=game.time.worldTime,scene=game.scenes.active,overlay=scene && phase(scene);
  const owned=overlay && periods.find(row=>row.key===overlay.key);
  return owned && scene.environment.darknessLevel===owned.darkness?owned:periodAt(now);
}
export function timeLabel() {
  const now=game.time.worldTime,p=currentPeriod(),day=dayNumber(now);
  return `${say(`第 ${day} 天`,`Day ${day}`)} · ${say(p.cn,p.en)} · ${clockText(now)}`;
}
function guard() {
  requireDirector();
  if (!game.ready || timeMode()!=="narrative" || inEncounter()) throw new LabError("Blocked");
}
export async function setTimeMode(next:TimeMode) {
  if (next!=="strict" && next!=="narrative") throw new LabError("Invalid");
  await turnWrite(async()=>{
    requireDirector();
    await game.settings.set(scope,"timeMode",next);
    requireDirector();
    if (timeMode()!==next) throw new LabError("Uncertain");
  });
}

// Foundry advances combat rounds independently.
async function move(from:number,to:number) {
  guard();
  if (!Number.isSafeInteger(from) || from<0 || !Number.isSafeInteger(to) || to<0 || to>1e12 || from===to)
    throw new LabError("InvalidNumber");
  const delta=to-from,nonce=foundry.utils.randomID(),epoch=writerEpoch();
  let proof="";
  const hook=Hooks.on("updateWorldTime",(time:number,amount:number,options:{campMarker?:string},id:string)=>{
    if (id===game.user.id && time===to && amount===delta && options?.campMarker===nonce) proof=clockRevision();
  });
  try {await game.time.advance(delta,{rebornClock:true,campMarker:nonce});}
  finally {Hooks.off("updateWorldTime",hook);}
  if (!proof || proof!==clockRevision() || epoch!==writerEpoch() || game.time.worldTime!==to) throw new LabError("Uncertain");
  elapsed(delta);
  return proof;
}
async function scenePhase(scene:LabScene,next:Phase|null,darkness:number) {
  requireDirector();
  if (scene!==game.scenes.active || scene.environment.darknessLock) throw new LabError("Blocked");
  const flag=`flags.${scope}.${next?"":"-="}${phaseKey}`;
  const saved=await scene.update({"environment.darknessLevel":darkness,[flag]:next});
  if (!saved || scene.environment.darknessLevel!==darkness || JSON.stringify(phase(scene))!==JSON.stringify(next))
    throw new LabError("Uncertain");
}
function lightFor(to:number):Light|undefined {
  const scene=game.scenes.active,overlay=scene && phase(scene);
  if (!scene || !overlay) return;
  const before=periods.find(p=>p.key===overlay.key)!.darkness;
  return {scene,overlay,before,after:periodAt(to).darkness};
}
async function changeLight(scene:LabScene,next:Phase|null,value:number,jump?:{to:number;reverse:boolean}) {
  const expected=phase(scene),prior=scene.environment.darknessLevel;
  const from=game.time.worldTime,revision=clockRevision(),epoch=writerEpoch();
  try {
    await scenePhase(scene,next,value);
    guard();
    if (scene!==game.scenes.active || scene.environment.darknessLock || game.time.worldTime!==from ||
        revision!==clockRevision() || epoch!==writerEpoch()) throw new LabError("Conflict");
    if (!jump) return revision;
    if (!jump.reverse) requireSafeSkip(from,jump.to);
    return await move(from,jump.to);
  } catch (error) {
    // Compensation may run after combat started, but never over another writer's edit.
    if (scene===game.scenes.active && !scene.environment.darknessLock &&
        game.time.worldTime===from && revision===clockRevision() && epoch===writerEpoch() &&
        scene.environment.darknessLevel===value && JSON.stringify(phase(scene))===JSON.stringify(next))
      await scenePhase(scene,expected,prior);
    throw error;
  }
}
async function skip(from:number,to:number,light?:Light,reverse=false) {
  if (!reverse) requireSafeSkip(from,to);
  if (!light) return move(from,to);
  const {scene,overlay,before,after}=light;
  if (scene.environment.darknessLevel!==(reverse?after:before) ||
      JSON.stringify(phase(scene))!==JSON.stringify(reverse?null:overlay)) throw new LabError("Conflict");
  return changeLight(scene,reverse?overlay:null,reverse?before:after,{to,reverse});
}
export async function narrative(action:Jump|"undo"|{phase:Period}) {
  guard();
  const from=game.time.worldTime,beforeRevision=clockRevision(),epoch=writerEpoch();
  await turnWrite(async()=>{
    await ensureSettled();
    guard();
    if (from!==game.time.worldTime || beforeRevision!==clockRevision() || epoch!==writerEpoch()) throw new LabError("Conflict");
    if (action==="undo") {
      const step=last;
      if (!step || step.epoch!==epoch || step.revision!==beforeRevision || step.at!==from) throw new LabError("Conflict");
      if (step.kind==="jump") await skip(from,step.from,step.light,true);
      else {
        if (phase(step.scene)?.marker!==step.phase.marker ||
            step.scene.environment.darknessLevel!==periods.find(p=>p.key===step.phase.key)?.darkness)
          throw new LabError("Conflict");
        await changeLight(step.scene,step.before,step.darkness);
      }
      last=undefined;
    } else if (typeof action==="object") {
      const scene=game.scenes.active,target=periods.find(p=>p.key===action.phase);
      if (!scene || !target) throw new LabError("Unavailable");
      const before=phase(scene),darkness=scene.environment.darknessLevel;
      const next={key:target.key,at:from,marker:foundry.utils.randomID()};
      await changeLight(scene,next,target.darkness);
      last={kind:"phase",epoch,revision:beforeRevision,at:from,scene,phase:next,before,darkness};
    } else {
      const to=jumpTo(from,action);
      const light=lightFor(to);
      const proof=await skip(from,to,light);
      last={kind:"jump",epoch,revision:proof,at:to,from,light};
    }
  });
}
