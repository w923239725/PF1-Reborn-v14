import { equal } from "../economy/ledger";
import { LabError } from "../lab/settlement";
import { guard, commitPrep, requirePrep, say, start, type Batch, type Frame } from "./store";
import { origin } from "./calibration";
import { gridPanel } from "./grid-panel";
import type { GridResult } from "./model";
import { inBattle } from "./space";

export function frame(scene:LabScene):Frame {
  guard();
  const sort=(a:{_id:string},b:{_id:string})=>a._id.localeCompare(b._id);
  const xy=({id,x,y}:{id:string;x:number;y:number})=>({_id:id,x,y});
  const {width,height,padding,shiftX,shiftY}=scene;
  return {width,height,padding,shiftX,shiftY,size:scene.grid.size,
    tokens:[...scene.tokens].map(xy).sort(sort),lights:[...scene.lights].map(xy).sort(sort),
    walls:[...scene.walls].map(w=>({_id:w.id,c:[...w.c]})).sort(sort)};
}
export function translated(before:Frame,result:GridResult):Frame {
  const {translate,...values}=result;
  const after={...before,...values};
  if (!translate) return after;
  const point=(v:Frame)=>origin(v.width,v.height,v.padding,v.size,v.shiftX,v.shiftY);
  const a=point(before),b=point(after),dx=b.x-a.x,dy=b.y-a.y;
  const move=(v:Frame["tokens"][number])=>({...v,x:v.x+dx,y:v.y+dy});
  return {...after,tokens:before.tokens.map(move),lights:before.lights.map(move),
    walls:before.walls.map(w=>({...w,c:w.c.map((n,i)=>n+(i%2?dy:dx))}))};
}
function check(scene:LabScene) {
  guard();
  if (game.scenes.get(scene.id)!==scene || scene.grid.type!==CONST.GRID_TYPES.SQUARE) throw new LabError("Terrain");
  if (inBattle(scene)) throw new LabError("Pending");
}
async function update(scene:LabScene,before:Frame,to:Frame) {
  check(scene);
  if (!equal(frame(scene),before)) throw new LabError("Conflict");
  const {size,width,height,shiftX,shiftY}=to;
  const patch:Record<string,unknown>={grid:{size},width,height,shiftX,shiftY};
  for (const field of ["walls","lights","tokens"] as const) if (!equal(before[field],to[field])) patch[field]=to[field];
  if (!await scene.update(patch,{autoReposition:false,animate:false}) || !equal(frame(scene),to)) throw new LabError("Uncertain");
}
export function checkGridUndo(b:Batch) {
  guard();
  const scene=game.scenes.get(b.scene);
  if (!scene || !b.grid) throw new LabError("Conflict");
  check(scene);
  const current=frame(scene);
  if (!equal(current,b.grid.after) && !equal(current,b.grid.before)) throw new LabError("Conflict");
}
export async function restoreGrid(b:Batch) {
  checkGridUndo(b);
  const scene=game.scenes.get(b.scene)!;
  if (!equal(frame(scene),b.grid!.before)) await update(scene,b.grid!.after,b.grid!.before);
}
export async function calibrate(scene:LabScene) {
  check(scene);
  const before=frame(scene);
  const src=scene.initialLevel.background?.src??"";
  const {width,height,padding,size,shiftX,shiftY}=before;
  const result=await gridPanel({width,height,padding,size,shiftX,shiftY,name:scene.name,src},guard);
  if (!result) return;
  check(scene);
  if (!equal(before,frame(scene)) || (scene.initialLevel.background?.src??"")!==src) throw new LabError("Conflict");
  const after=translated(before,result);
  requirePrep(!equal(before,after),"网格没有变化。","No grid change.");
  const batch=start("grid",scene.id,`${scene.name} · ${before.size} → ${after.size}px`);
  batch.grid={before,after};
  let attempted=false;
  await commitPrep(batch,async()=>{
    if (!equal(frame(scene),before) || (scene.initialLevel.background?.src??"")!==src) throw new LabError("Conflict");
    attempted=true;
    await update(scene,before,after);
  },async b=>{if (attempted) await restoreGrid(b);});
  ui.notifications.info(say("网格已应用，可从备团工具撤销。","Grid applied. Undo from GM prep."));
}
