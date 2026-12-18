import type { Data } from "../contract";
import { texture } from "../visual";
import { dict, int, type Raw } from "./fields";

type Scene=NonNullable<Data["scene"]>;
type Shape=NonNullable<Scene["regions"]>[number]["shapes"][number];
type LevelTexture=NonNullable<NonNullable<Scene["levels"]>[number]["textures"]>;
type Point={x:number;y:number};
const zero:Point={x:0,y:0};
export const finite=(v:unknown)=>typeof v==="number" && Number.isFinite(v)?v:undefined;
export const angle=(v:unknown,max=360)=>{
  const n=finite(v);
  return n!==undefined && n>=0 && n<=max?n:undefined;
};
export function rotation(v:number) {
  const n=v%360;
  return n<0?n+360:n||0;
}

// Keep reciprocal multiplication: division rounds differently at some exact cell boundaries.
export function gridPadding(width:number,height:number,padding:number,size:number,type:number,legacyHex=false):Point {
  const hex=type>=2 && !legacyHex,columns=type>=4;
  const stride=hex ? .75*(2*size/Math.sqrt(3)) : size;
  const dx=hex && columns?stride:size,dy=hex && !columns?stride:size;
  let x=Math.ceil(padding*width*(1/dx))*dx,y=Math.ceil(padding*height*(1/dy))*dy;
  if (hex && Math.round(columns?x/dx:y/dy)%2!==0) {
    if (columns) y+=size/2;
    else x+=size/2;
  }
  return {x,y};
}

export function levelTexture(raw:Raw) {
  const offsetX=int(raw.offsetX),offsetY=int(raw.offsetY);
  return {...texture(raw),...(offsetX!==null && {offsetX}),...(offsetY!==null && {offsetY})};
}

export function withSceneTextureOffset(scene:Scene,textures?:LevelTexture):LevelTexture|undefined {
  const x=scene.offsetX,y=scene.offsetY;
  if (x===undefined && y===undefined) return textures;
  return {...textures,scaleX:textures?.scaleX??1,scaleY:textures?.scaleY??1,
    ...(x!==undefined && {offsetX:Math.round(x)}),...(y!==undefined && {offsetY:Math.round(y)})};
}

function moved(x:unknown,y:unknown,offset:Point):Point|undefined {
  const a=finite(x),b=finite(y);
  if (a===undefined || b===undefined) return;
  const u=finite(a+offset.x),v=finite(b+offset.y);
  if (u!==undefined && v!==undefined) return {x:u,y:v};
}

const dimension=(v:unknown)=>{
  const n=finite(v);
  return n!==undefined && n>=0?n:undefined;
};

export function regionShape(raw:Raw,offset=zero):Shape|undefined {
  const {type}=raw,hole=typeof raw.hole==="boolean"?{hole:raw.hole}:{};
  if (type==="polygon") {
    if (!Array.isArray(raw.points) || raw.points.length<4 || raw.points.length>100000 || raw.points.length%2) return;
    const points:number[]=[];
    for (let i=0;i<raw.points.length;i+=2) {
      const p=moved(raw.points[i],raw.points[i+1],offset);
      if (!p) return;
      points.push(p.x,p.y);
    }
    const original=dict(raw.origin),origin=raw.origin===null?null:moved(original.x,original.y,offset);
    return {type,...hole,points,...(origin!==undefined && {origin})};
  }
  const p=moved(raw.x,raw.y,offset);
  if (!p) return;
  const base={...hole,...p,...(typeof raw.gridBased==="boolean" && {gridBased:raw.gridBased})};
  const r=finite(raw.rotation),turned={...base,...(r!==undefined && {rotation:rotation(r)})};
  switch (type) {
    case "rectangle": {
      const width=dimension(raw.width),height=dimension(raw.height);
      if (width===undefined || height===undefined) return;
      const anchorX=finite(raw.anchorX),anchorY=finite(raw.anchorY);
      return {type,...turned,width,height,...(anchorX!==undefined && {anchorX}),...(anchorY!==undefined && {anchorY})};
    }
    case "ellipse": {
      const radiusX=dimension(raw.radiusX),radiusY=dimension(raw.radiusY);
      if (radiusX!==undefined && radiusY!==undefined) return {type,...turned,radiusX,radiusY};
      return;
    }
    case "circle": {
      const radius=dimension(raw.radius);
      if (radius!==undefined) return {type,...base,radius};
      return;
    }
    case "cone": {
      const radius=dimension(raw.radius);
      const curvature=raw.curvature==="flat" || raw.curvature==="semicircle" || raw.curvature==="round"?raw.curvature:undefined;
      if (raw.curvature!==undefined && !curvature) return;
      const spread=angle(raw.angle,curvature==="flat"?90:curvature==="semicircle"?180:360);
      if (radius!==undefined && spread!==undefined) return {type,...turned,radius,angle:spread,...(curvature && {curvature})};
      return;
    }
    case "line": {
      const length=dimension(raw.length),width=dimension(raw.width);
      if (length!==undefined && width!==undefined) return {type,...turned,length,width};
    }
  }
}

export function nativeGeometry(scene:Scene,resolve:(path:string|undefined)=>string|undefined,offset:Point,
  rootBackground?:string):{levels?:object[];regions?:object[]} {
  const initial=scene.initialLevel??scene.levels?.[0]._id;
  const levels=scene.levels?.map(({_id,name,elevation,sort,background,foreground,fog,textures,visibleLevels},i)=>{
    const inherit=_id===initial;
    const bg=background?resolve(background):inherit?rootBackground:undefined;
    const fg=resolve(foreground??(inherit?scene.foreground:undefined)),overlay=fog?resolve(fog):undefined;
    const stored=textures??(inherit?scene.textures:undefined);
    const base=stored && levelTexture(stored);
    const transform=i===0?withSceneTextureOffset(scene,base):base;
    return {_id,name,elevation:{bottom:elevation.bottom,top:elevation.top},...(sort!==undefined && {sort}),
      ...(bg && {background:{src:bg}}),...(fg && {foreground:{src:fg}}),...(overlay && {fog:{src:overlay}}),
      ...(transform && {textures:transform}),...(visibleLevels && {visibility:{levels:[...visibleLevels]}})};
  });
  const regions=scene.regions?.map(({name,color,visibility,hidden,levels,elevation,shapes})=>({
    name,...(color!==undefined && {color}),...(visibility!==undefined && {visibility}),...(hidden!==undefined && {hidden}),
    ...(levels && {levels:[...levels]}),...(elevation && {elevation:{bottom:elevation.bottom,top:elevation.top}}),
    shapes:shapes.map(s=>{
      const moved=regionShape(s,offset);
      if (!moved) throw new Error("Invalid region geometry");
      return moved;
    })
  }));
  return {...(levels?.length && {levels}),...(regions && {regions})};
}
