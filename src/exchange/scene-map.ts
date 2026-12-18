import type { Data } from "./contract";
import type { Plan, Target } from "./mapping";
import { MIN_GRID_SIZE, origin, type Point } from "../prep/calibration";
import { gridPadding, nativeGeometry, withSceneTextureOffset } from "./offline/geometry";
import { sceneData } from "./offline/scene";

type Scene=NonNullable<Data["scene"]>;
type Grid={type:number;size:number;distance:number;units:string};
type GridClass=new(config:Omit<Grid,"type">&{columns:boolean;even:boolean})=>{
  calculateDimensions(width:number,height:number,padding:number):Point;
};
const zero:Point={x:0,y:0};
const defaultLevel="defaultLevel0000";

export function exportScene(raw:Record<string,unknown>,dimensions:unknown,notes:string[],
  path:(v:unknown)=>string|undefined):Scene {
  return sceneData(raw,notes,path,dimensions,13);
}

function frame(p:Plan,s:Scene,calibrated:boolean) {
  const g=calibrated?p.mapping.grid:undefined;
  const grid=p.mapping.square?{type:1,size:Math.max(MIN_GRID_SIZE,s.grid),distance:5,units:"ft"}:
    {type:s.gridType,size:Math.max(MIN_GRID_SIZE,g?.size??s.grid),distance:s.distance,units:s.units};
  // v13's offset was already baked into its artwork origin. V14 applies level offsets after scene
  // positioning, so compensate the legacy layer offset in the scene shift to preserve map/grid phase.
  const art=s.levels?.length?zero:{x:Math.round(s.offsetX??0),y:Math.round(s.offsetY??0)};
  return {grid,art,width:g?.width??s.width,height:g?.height??s.height,
    shiftX:(g?.shiftX??s.shiftX??0)+art.x,shiftY:(g?.shiftY??s.shiftY??0)+art.y};
}

function targetPadding(width:number,height:number,padding:number,grid:Grid):Point {
  const host=(globalThis as typeof globalThis & {foundry?:{grid?:{
    GridlessGrid?:GridClass;SquareGrid?:GridClass;HexagonalGrid?:GridClass;
  }}}).foundry?.grid;
  const Grid=grid.type===0?host?.GridlessGrid:grid.type===1?host?.SquareGrid:host?.HexagonalGrid;
  const pad=Number((Math.round(padding/.05)*.05).toFixed(2)); // Cleaned by the v14 Scene NumberField.
  return Grid?new Grid({...grid,distance:grid.distance||1,columns:grid.type>=4,even:grid.type%2===1})
    .calculateDimensions(width,height,pad):gridPadding(width,height,pad,grid.size,grid.type);
}

export function mapOffset(p?:Plan):Point {
  const s=p?.row.scene,g=p?.mapping.grid;
  if (!p || !s) return zero;
  const prior=g?.translate?origin(s.width,s.height,s.padding,s.grid,s.shiftX??0,s.shiftY??0):zero;
  const next=g?.translate?origin(g.width,g.height,s.padding,g.size,g.shiftX,g.shiftY):zero;
  const legacy={x:next.x-prior.x,y:next.y-prior.y};
  if (s.sceneX===undefined && s.sceneY===undefined) return legacy;
  const {width,height,grid,shiftX,shiftY,art}=frame(p,s,g?.translate===true);
  const pad=targetPadding(width,height,s.padding,grid);
  // Native level textures are already relative to the scene rectangle on both sides.
  return {x:s.sceneX===undefined?legacy.x:pad.x-(shiftX-art.x)-s.sceneX,
    y:s.sceneY===undefined?legacy.y:pad.y-(shiftY-art.y)-s.sceneY};
}

export function mapScene(p:Plan,img:string|undefined,resolve:(path:string|undefined)=>string|undefined):Target {
  const s=p.row.scene!,{notes}=p,{x,y}=mapOffset(p);
  const {width,height,shiftX,shiftY,grid}=frame(p,s,true);
  const foreground=resolve(s.foreground);
  const geometry=nativeGeometry(s,resolve,{x,y},img);
  const initial=s.initialLevel??s.levels?.[0]._id;
  const defaultLevels=(refs?:string[])=>initial && !refs?.length?{levels:[initial]}:{};
  const legacyArt=!s.levels?.length && [s.sceneX,s.sceneY,s.offsetX,s.offsetY].some(n=>n!==undefined);
  // V13 draws legacy scene art from the upper-left; v14 positions the level sprite by its center.
  const textures=withSceneTextureOffset(s,legacyArt
    ?{scaleX:1,scaleY:1,...s.textures,anchorX:.5,anchorY:.5}:s.textures);
  if (p.mapping.square) notes.push(x||y?"已改为 5 尺方格；仅按场景原点差量平移，请核对网格":
    "已改为 5 尺方格；保留原坐标，请核对网格");
  return {active:false,navigation:s.navigation??false,ownership:{default:0},width,height,padding:s.padding,
    ...(s.initialLevel && {initialLevel:s.initialLevel}),...(s.tokenVision!==undefined && {tokenVision:s.tokenVision}),
    shiftX,shiftY,grid,
    walls:s.walls.map((c,i)=>({c:c.map((v,j)=>v+(j%2?y:x)),...s.wallData?.[i],...defaultLevels(s.wallData?.[i]?.levels)})),
    ...(s.lights && {lights:s.lights.map(l=>({...l,...defaultLevels(l.levels),x:l.x+x,y:l.y+y}))}),
    ...(s.tiles && {tiles:s.tiles.flatMap(({src,texture,...tile})=>{
      const path=resolve(src);
      if (!path) {notes.push("未导入不安全图块");return [];}
      return [{...tile,x:tile.x+x,y:tile.y+y,levels:tile.levels?.length?tile.levels:[initial??defaultLevel],
        texture:{...texture,src:path}}];
    })}),
    levels:[{_id:defaultLevel,name:"Ground",background:{src:img??null},
      ...(foreground && {foreground:{src:foreground}}),...(textures && {textures})}],...geometry};
}
