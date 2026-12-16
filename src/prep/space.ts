import { square } from "../lab/space";
import { LabError } from "../lab/settlement";
import { guard } from "./store";

export type Spot={x:number;y:number;width:number;height:number};
export function inBattle(scene:LabScene) {
  return [...game.combats].some(c=>c.started && (c.scene===scene ||
    [...c.combatants].some(p=>p.sceneId===scene.id || p.token?.parent===scene)));
}
// Clip the wall to the open footprint; a wall along a cell edge does not occupy that cell.
function cuts(c:number[],x:number,y:number,w:number,h:number) {
  if (c.length!==4 || !c.every(Number.isFinite)) return true;
  let lo=0,hi=1;
  for (const [a,d,min,max] of [[c[0],c[2]-c[0],x,x+w],[c[1],c[3]-c[1],y,y+h]]) {
    if (!d) {if (a<=min || a>=max) return false;continue;}
    const p=(min-a)/d,q=(max-a)/d;
    lo=Math.max(lo,Math.min(p,q));hi=Math.min(hi,Math.max(p,q));
  }
  return lo<hi;
}
export function free(scene:LabScene,level:string,spot:Spot,used:Spot[]=[]) {
  const {x,y,width,height}=spot,s=scene.grid.size,w=width*s,h=height*s,rect=scene.dimensions.sceneRect;
  if (![x,y,width,height].every(Number.isSafeInteger) || width<1 || height<1 || width>64 || height>64 ||
      !square(scene) || !scene.levels.get(level) || x%s || y%s || !rect.contains(x,y) ||
      !rect.contains(x+w-1,y+h-1)) return false;
  const overlap=(t:Spot)=>t.x<x+w && t.y<y+h && t.x+t.width*s>x && t.y+t.height*s>y;
  if (used.some(overlap)) return false;
  for (const t of scene.tokens) if (t.level===level && overlap(t)) return false;
  for (const wall of scene.walls) if ((!wall.levels?.size || wall.levels.has(level)) && wall.move &&
      !(wall.door && wall.ds===1) && cuts(wall.c,x,y,w,h)) return false;
  for (const r of scene.regions) {
    if (r.levels.size && !r.levels.has(level) || !r.hidden && !r.getFlag("pf1-reborn","passage") &&
        ![...r.behaviors].some(b=>!b.disabled && b.type!=="modifyMovementCost")) continue;
    for (let i=0;i<width;i++) for (let j=0;j<height;j++)
      if (r.testPoint({x:x+s*(i+.5),y:y+s*(j+.5),level,elevation:scene.levels.get(level)!.elevation.base})) return false;
  }
  return true;
}
export function place(scene:LabScene,level:string,sizes:{width:number;height:number}[]) {
  guard();
  if (!square(scene)) throw new LabError("Terrain");
  const {sceneX,sceneY}=scene.dimensions,s=scene.grid.size;
  const x0=Math.ceil(sceneX/s)*s,y0=Math.ceil(sceneY/s)*s;
  const cols=Math.floor((sceneX+scene.width-x0)/s),rows=Math.floor((sceneY+scene.height-y0)/s);
  const used:Spot[]=[];
  if (cols<=0 || rows<=0 || cols*rows<sizes.length) throw new LabError("Terrain");
  for (const {width,height} of sizes) {
    const start=Math.floor(Math.random()*cols*rows);
    let found=false;
    for (let i=0;i<Math.min(10000,cols*rows);i++) {
      const n=(start+i)%(cols*rows);
      const spot={x:x0+n%cols*s,y:y0+Math.floor(n/cols)*s,width,height};
      if (!free(scene,level,spot,used)) continue;
      used.push(spot);found=true;break;
    }
    if (!found) throw new LabError("Terrain");
  }
  return used;
}
