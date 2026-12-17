import { crossing, separation, sight, stepFeet, threatens, type Body, type Segment } from "../rules/geometry";
import type { MeleeReach } from "../rules/encounter";
import type { Point, Route } from "../rules/movement";
import { LabError } from "./settlement";
import { selected, type Scheme } from "../rules/loadout";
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
export function footprint(t:LabToken,p:Point=t):Body|undefined {
  const {size}=t.parent.grid;
  if (!Number.isFinite(size) || size<=0) return;
  const axis=(at:number,n:number)=>{
    if (!Number.isFinite(at) || !Number.isFinite(n) || n<=0) return;
    if (n<1) return [Math.floor(at/size+n/2)*size,1] as const;
    if (Number.isSafeInteger(n) && at%size===0) return [at,n] as const;
  };
  const x=axis(p.x,t.width),y=axis(p.y,t.height);
  if (x && y && x[1]*y[1]<=256) return {x:x[0],y:y[0],width:x[1],height:y[1]};
}
export function aligned(t:LabToken) {
  return square(t.parent) && !!levelOf(t) && !!footprint(t);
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
export function difficult(t:LabToken,p:Point,whole=false) {
  if (!t.parent.regions.size) return false;
  const f=whole?footprint(t,p):undefined,size=t.parent.grid.size;
  const id=levelOf(t);
  let hard=false;
  for (const region of t.parent.regions) {
    if (!at(region,t,p) && !(f && id && applies(region.levels,id) && cells(f,size).some(cell=>
      region.testPoint({x:cell.x+size/2,y:cell.y+size/2,level:id,elevation:t.elevation})))) continue;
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
function cells(body:Body,size:number):Body[] {
  return Array.from({length:body.width*body.height},(_,i)=>({
    x:body.x+(i%body.width)*size,y:body.y+Math.floor(i/body.width)*size,width:1,height:1
  }));
}
export function canCrossFootprint(t:LabToken,a:Point,b:Point):boolean {
  const walls=barriers(t,true),s=t.parent.grid.size,from=footprint(t,a),to=footprint(t,b);
  if (!walls || !from || !to) return false;
  if (from.x!==to.x && from.y!==to.y) {
    const side={x:b.x,y:a.y},other={x:a.x,y:b.y};
    return canCrossFootprint(t,a,side) && canCrossFootprint(t,side,b) &&
      canCrossFootprint(t,a,other) && canCrossFootprint(t,other,b);
  }
  const left=Math.min(from.x,to.x)+s*1e-6,top=Math.min(from.y,to.y)+s*1e-6;
  const right=Math.max(from.x,to.x)+from.width*s-s*1e-6,bottom=Math.max(from.y,to.y)+from.height*s-s*1e-6;
  const corners=[{x:left,y:top},{x:right,y:top},{x:right,y:bottom},{x:left,y:bottom}];
  return walls.every(w=>{
    const inside=(x:number,y:number)=>x>=left && x<=right && y>=top && y<=bottom;
    return !inside(w[0],w[1]) && !inside(w[2],w[3]) &&
      corners.every((p,i)=>!crossing(p,corners[(i+1)%corners.length],[w]));
  });
}
function footprintSight(a:Body,b:Body,size:number,walls:Segment[]) {
  if (!walls.length) return "clear";
  if (Math.max(a.width,a.height,b.width,b.height)<=2) return sight(a,b,size,walls);
  let cover=false,unknown=false;
  for (const x of cells(a,size)) for (const y of cells(b,size)) {
    const line=sight(x,y,size,walls);
    if (line==="clear") return line;
    cover ||= line==="cover";
    unknown ||= line==="unknown";
  }
  return cover?"cover":unknown?"unknown":"blocked";
}
export function evidence(a:LabToken,b:LabToken,origin:Point=a) {
  if (a.parent!==b.parent || !aligned(a) || !aligned(b)) return {kind:"unknown" as const};
  const s=a.parent.grid.size;
  const dx=((b.x-origin.x)/s+(b.width-a.width)/2)*5;
  const dy=((b.y-origin.y)/s+(b.height-a.height)/2)*5;
  const dz=b.elevation-a.elevation;
  const from=footprint(a,origin),to=footprint(b)!;
  if (!from) return {kind:"unknown" as const};
  const metric={dz,feet:separation(from,to,s),distance:Math.round(Math.hypot(dx,dy,dz)*10)/10};
  if (a===b) return {...metric,kind:"clear" as const};
  if (!onPlane(a,b)) return {...metric,kind:"vertical" as const};
  const walls=barriers(a,false);
  return {...metric,kind:walls?footprintSight(from,to,s,walls):"unknown" as const};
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
export function meleeReach(a:LabToken,scheme?:Scheme,actor=a.actor):MeleeReach|undefined {
  if (scheme?.style==="bow") return;
  let {reach=5,minimum=5}=actor?.system.battle??{};
  if (scheme && actor) {
    const body=stature(actor);
    if (body.conflict) return;
    reach=linkedReach(actor,scheme.reach,body);
    minimum=body.delta && scheme.minimum>body.original.reach && body.original.reach>0?body.current.reach+5:scheme.minimum;
  }
  if (reach===0 && minimum===5) minimum=0;
  if (![0,5,10,15,20,30].includes(reach) || !Number.isSafeInteger(minimum) || minimum<0 || minimum>reach) return;
  return {reach,minimum};
}
export function withinReach(a:LabToken,b:LabToken,profile:MeleeReach|undefined) {
  if (!profile || !onPlane(a,b) || !aligned(a) || !aligned(b)) return false;
  const size=a.parent.grid.size,from=footprint(a)!,to=footprint(b)!;
  const feet=separation(from,to,size);
  if (feet===0) return a!==b && profile.minimum<=5 && [a,b].some(t=>t.width<1 || t.height<1);
  return threatens(from,to,size,profile.reach,profile.minimum);
}
export function inReach(a:LabToken,b:LabToken) {
  return withinReach(a,b,meleeReach(a));
}
export function rangedAttack(a:LabToken,b:LabToken,scheme=a.actor && selected(a.actor)) {
  const from=footprint(a),to=footprint(b);
  const feet=from && to?separation(from,to,a.parent.grid.size):Infinity;
  if (scheme) {
    if (scheme.style==="bow") {
      if (feet>scheme.range) throw new LabError("Manual");
      return true;
    }
    const profile=meleeReach(a,scheme);
    if (!withinReach(a,b,profile)) {
      if (profile && feet>profile.reach && feet<=scheme.range && onPlane(a,b)) return true;
      throw new LabError("Manual");
    }
    return false;
  }
  if (a.actor?.system.magic?.bow) return true;
  const profile=meleeReach(a);
  if (!profile || !onPlane(a,b) || !aligned(a) || !aligned(b)) throw new LabError("Manual");
  if (withinReach(a,b,profile)) return false;
  if (feet<=profile.reach) throw new LabError("Manual");
  return true;
}
export function threat(a:LabToken,b:LabToken,actor=a.actor) {
  const scheme=actor && selected(actor);
  if (!scheme && actor?.system.magic?.bow) return false;
  const profile=meleeReach(a,scheme??undefined,actor);
  return !!profile?.reach && withinReach(a,b,profile) && evidence(a,b).kind==="clear";
}
export function routeFeet(t:LabToken,route:Route,prior:number,kind:"step"|"walk"|"charge") {
  const s=t.parent.grid.size,diagonal=!!(route.dx && route.dy);
  let total=0;
  for (let i=1;i<=route.cells;i++) {
    const hard=difficult(t,{x:route.x+i*route.dx*s,y:route.y+i*route.dy*s},kind==="charge");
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
