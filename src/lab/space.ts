import { crossing, separation, sight, stepFeet, threatens, type Segment } from "../rules/geometry";
import type { Point, Route } from "../rules/movement";
import { LabError } from "./settlement";
import { selected } from "../rules/loadout";
import { linkedReach, stature } from "../character/stature";

export const spaceText=(k:string)=>game.i18n.localize(`Reborn.Space.${k}`);
export function square(scene:LabScene) {
  const g=scene.grid;
  return g.type===CONST.GRID_TYPES.SQUARE && g.distance===5 && (!g.units || g.units==="ft") && g.size>0;
}
export function levelOf(token:LabToken) {
  const levels=token.parent.levels;
  if (!levels?.size || !Number.isFinite(token.elevation)) return null;
  if (typeof levels.get!=="function") return levels.size===1?token.level??"single":null;
  const level=levels.get(token.level);
  if (!level || token.elevation<(level.elevation.bottom??-Infinity) ||
      token.elevation>=(level.elevation.top??Infinity)) return null;
  return level.id;
}
export function onPlane(a:LabToken,b:LabToken) {
  const level=levelOf(a);
  return !!level && a.parent===b.parent && level===levelOf(b) && a.elevation===b.elevation;
}
export function aligned(t:LabToken) {
  const size=t.parent.grid.size;
  return square(t.parent) && !!levelOf(t) && [t.width,t.height].every(n=>n===1 || n===2) &&
    t.x%size===0 && t.y%size===0;
}
// Sub-square bodies occupy the cell containing their centre for spell range.
export function castingFootprint(t:LabToken) {
  const size=t.parent.grid.size,w=t.width;
  if (![0.2,0.5,1,2,3].includes(w) || t.height!==w || !Number.isFinite(size) || size<=0 ||
      ![t.x,t.y].every(Number.isFinite)) return;
  if (w>=1) return t.x%size || t.y%size?undefined:{x:t.x,y:t.y,width:w,height:w};
  const anchor=(n:number)=>Math.floor(n/size+w/2)*size;
  return {x:anchor(t.x),y:anchor(t.y),width:1,height:1};
}
function applies(levels:Set<string>|undefined,id:string) {
  return !levels?.size || levels.has(id);
}
export function regionContains(region:LabRegion,t:LabToken) {
  const id=levelOf(t);
  return !!id && !region.hidden && applies(region.levels,id) && region.tokens.has(t);
}
export function at(region:LabRegion,t:LabToken,p:Point) {
  const id=levelOf(t),s=t.parent.grid.size;
  if (!id || !applies(region.levels,id)) return false;
  return region.testPoint({x:p.x+t.width*s/2,y:p.y+t.height*s/2,level:id,elevation:t.elevation});
}
export function difficult(t:LabToken,p:Point) {
  if (!t.parent.regions.size) return false;
  let hard=false;
  for (const region of t.parent.regions) {
    if (!at(region,t,p)) continue;
    if (region.hidden) throw new LabError("Terrain");
    if (region.getFlag("pf1-reborn","difficult")===true) hard=true;
    for (const b of region.behaviors) if (!b.disabled && b.type==="modifyMovementCost") {
      const cost=b.system.difficulties?.walk;
      if (cost===2) hard=true;
      else if (cost!==1) throw new LabError("Manual");
    }
  }
  return hard;
}
function barriers(t:LabToken,move:boolean|"placement") {
  const id=levelOf(t);
  if (!id) return null;
  const result:Segment[]=[];
  const walls=t.parent.walls;
  if (!walls.size) return result;
  if (!walls[Symbol.iterator]) return null;
  for (const w of walls) {
    if (!applies(w.levels,id) || w.door && w.ds===1) continue;
    if (w.dir || ![0,20].includes(w.move) || ![0,20].includes(w.sight) ||
        w.c.length!==4 || !w.c.every(Number.isFinite)) return null;
    if (!move && w.move!==w.sight) return null;
    if (move==="placement"?w.move || w.sight:move?w.move:w.sight) result.push(w.c);
  }
  return result;
}
export function clearPlacement(origin:LabToken,p:Point,w:number) {
  const walls=barriers(origin,"placement"),size=origin.parent.grid.size;
  if (!walls) return false;
  if (!walls.length) return true;
  const from={x:origin.x+origin.width*size/2,y:origin.y+origin.height*size/2};
  const center=(x:number,y:number)=>({x:p.x+(x+0.5)*size,y:p.y+(y+0.5)*size});
  for (let x=0;x<w;x++) for (let y=0;y<w;y++) {
    const cell=center(x,y);
    if (crossing(from,cell,walls) || x && crossing(center(x-1,y),cell,walls) ||
        y && crossing(center(x,y-1),cell,walls)) return false;
  }
  return true;
}
export function canCross(t:LabToken,a:Point,b:Point) {
  const walls=barriers(t,true),s=t.parent.grid.size;
  const center=(p:Point)=>({x:p.x+s/2,y:p.y+s/2});
  return !!walls && !crossing(center(a),center(b),walls);
}
export function evidence(a:LabToken,b:LabToken) {
  if (a.parent!==b.parent || !aligned(a) || !aligned(b)) return {kind:"unknown" as const};
  const s=a.parent.grid.size;
  const dx=((b.x-a.x)/s+(b.width-a.width)/2)*5;
  const dy=((b.y-a.y)/s+(b.height-a.height)/2)*5;
  const dz=b.elevation-a.elevation;
  const metric={dz,feet:separation(a,b,s),distance:Math.round(Math.hypot(dx,dy,dz)*10)/10};
  if (a===b) return {...metric,kind:"clear" as const};
  if (!onPlane(a,b)) return {...metric,kind:"vertical" as const};
  const walls=barriers(a,false);
  return {...metric,kind:walls?sight(a,b,s,walls):"unknown" as const};
}
export function spatialLabel(a:LabToken,b:LabToken) {
  const e=evidence(a,b);
  return spaceText(e.kind)+("distance" in e?` · ${e.feet} ft · Δh ${e.dz} ft · 3D ${e.distance} ft`:"");
}
export function requireLine(a:LabToken,b:LabToken) {
  if (a===b) return "clear";
  const {kind}=evidence(a,b);
  if (kind==="clear" || kind==="cover") return kind;
  if (typeof ui!=="undefined") ui.notifications?.warn?.(spatialLabel(a,b));
  throw new LabError("Manual");
}
export function inReach(a:LabToken,b:LabToken) {
  const profile=a.actor?.system.battle;
  return onPlane(a,b) && aligned(a) && aligned(b) &&
    threatens(a,b,a.parent.grid.size,profile?.reach??5,profile?.minimum??5);
}
export function rangedAttack(a:LabToken,b:LabToken,scheme=a.actor && selected(a.actor)) {
  if (scheme) {
    if (scheme.style==="bow") {
      if (separation(a,b,a.parent.grid.size)>scheme.range) throw new LabError("Manual");
      return true;
    }
    const body=a.actor && stature(a.actor);
    const reach=a.actor && body?linkedReach(a.actor,scheme.reach,body):scheme.reach;
    const minimum=body?.delta && scheme.minimum>body.original.reach?body.current.reach+5:scheme.minimum;
    if (!onPlane(a,b) || !aligned(a) || !aligned(b) || !threatens(a,b,a.parent.grid.size,reach,minimum)) {
      const feet=separation(a,b,a.parent.grid.size);
      if (feet>reach && feet<=scheme.range) return true;
      throw new LabError("Manual");
    }
    return false;
  }
  if (a.actor?.system.magic?.bow) return true;
  const {reach=5,minimum=5}=a.actor?.system.battle??{};
  if (![5,10,15,20,30].includes(reach) || ![5,10,15,20].includes(minimum) || minimum>reach ||
      separation(a,b,a.parent.grid.size)<minimum) throw new LabError("Manual");
  return !inReach(a,b);
}
export function threat(a:LabToken,b:LabToken) {
  return inReach(a,b) && evidence(a,b).kind==="clear";
}
export function routeFeet(t:LabToken,route:Route,prior:number,kind:"step"|"walk"|"charge") {
  const s=t.parent.grid.size,diagonal=!!(route.dx && route.dy);
  let total=0;
  for (let i=1;i<=route.cells;i++) {
    const hard=difficult(t,{x:route.x+i*route.dx*s,y:route.y+i*route.dy*s});
    if (hard && kind!=="walk") throw new LabError("Terrain");
    total+=stepFeet(diagonal,prior+i-1,hard);
  }
  return total;
}
export function mapStamp(scene:LabScene) {
  return JSON.stringify([scene.grid.type,scene.grid.distance,scene.grid.units,scene.grid.size,
    typeof scene.levels.get==="function"?[...scene.levels].map(l=>[l.id,l.elevation.bottom,l.elevation.top]):scene.levels.size,
    scene.walls.size && scene.walls[Symbol.iterator]?[...scene.walls].map(w=>[w.id,w.c,[...(w.levels??[])],w.move,w.sight,w.dir,w.door,w.ds]):scene.walls.size,
    scene.regions.size?[...scene.regions].map(r=>r.toObject?.()??r.id):[]]);
}
