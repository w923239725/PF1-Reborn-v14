import { elapsed } from "../chronicle/record";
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
type Receipt={epoch:string;revision:string;at:number} & (
  {kind:"jump";from:number} |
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
  return overlay && overlay.at===now?periods.find(row=>row.key===overlay.key)!:periodAt(now);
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

// An explicit skip is clock-only. Foundry advances combat rounds independently.
async function move(from:number,to:number) {
  if (!Number.isSafeInteger(from) || from<0 || !Number.isSafeInteger(to) || to<0 || to>1e12 || from===to)
    throw new LabError("InvalidNumber");
  const delta=to-from,nonce=foundry.utils.randomID(),epoch=writerEpoch();
  let proof="";
  const hook=Hooks.on("updateWorldTime",(time:number,amount:number,options:{campMarker?:string},id:string)=>{
    if (id===game.user.id && time===to && amount===delta && options?.campMarker===nonce) proof=clockRevision();
  });
  try {await game.time.advance(delta,{rebornClock:true,campMarker:nonce});}
  finally {Hooks.off("updateWorldTime",hook);}
  guard();
  if (!proof || proof!==clockRevision() || epoch!==writerEpoch() || game.time.worldTime!==to) throw new LabError("Uncertain");
  elapsed(delta);
  return proof;
}
async function scenePhase(scene:LabScene,next:Phase|null,darkness:number) {
  if (scene!==game.scenes.active || scene.environment.darknessLock) throw new LabError("Blocked");
  const flag=`flags.${scope}.${next?"":"-="}${phaseKey}`;
  const saved=await scene.update({"environment.darknessLevel":darkness,[flag]:next});
  guard();
  if (!saved || scene.environment.darknessLevel!==darkness || JSON.stringify(phase(scene))!==JSON.stringify(next))
    throw new LabError("Uncertain");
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
      if (step.kind==="jump") await move(from,step.from);
      else {
        if (phase(step.scene)?.marker!==step.phase.marker ||
            step.scene.environment.darknessLevel!==periods.find(p=>p.key===step.phase.key)?.darkness)
          throw new LabError("Conflict");
        await scenePhase(step.scene,step.before,step.darkness);
      }
      last=undefined;
    } else if (typeof action==="object") {
      const scene=game.scenes.active,target=periods.find(p=>p.key===action.phase);
      if (!scene || !target) throw new LabError("Unavailable");
      const before=phase(scene),darkness=scene.environment.darknessLevel;
      const next={key:target.key,at:from,marker:foundry.utils.randomID()};
      await scenePhase(scene,next,target.darkness);
      last={kind:"phase",epoch,revision:beforeRevision,at:from,scene,phase:next,before,darkness};
    } else {
      const to=jumpTo(from,action);
      const proof=await move(from,to);
      last={kind:"jump",epoch,revision:proof,at:to,from};
    }
  });
}
