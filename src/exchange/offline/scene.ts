import { sha256 } from "@noble/hashes/sha2.js";
import { bytesToHex } from "@noble/hashes/utils.js";
import type { Data } from "../contract";
import { sceneVisual, texture } from "../visual";
import { dict, int, list, number, object, string, title, type Raw } from "./fields";
import { angle, finite, gridPadding, levelTexture, regionShape, rotation } from "./geometry";

type Scene=NonNullable<Data["scene"]>;
type Level=NonNullable<Scene["levels"]>[number];
type Region=NonNullable<Scene["regions"]>[number];
type Wall=NonNullable<Scene["wallData"]>[number];
type Path=(raw:unknown)=>string|undefined;
const nativeId=/^[a-zA-Z0-9]{16}$/;
const defaultLevel="defaultLevel0000";
const levelLimit=256;
const encoder=new TextEncoder();
const levelKey=(v:unknown)=>typeof v==="string" && v?v:finite(v)?.toString();
const warn=(notes:string[],note:string)=>{if (!notes.includes(note)) notes.push(note);};

function restriction(v:unknown) {
  if (v===0 || v===10 || v===20) return v;
  if (v===1) return 20;
  if (v===2) return 10;
}
const sense=(v:unknown)=>v===30 || v===40?v:restriction(v);
const movement=(v:unknown)=>v===0?0:restriction(v)!==undefined?20:undefined;
const mode=(v:unknown)=>v===0 || v===1 || v===2?v:undefined;
const color=(v:unknown)=>typeof v==="string" && /^#[\da-f]{6}$/i.test(v)?v:undefined;

function levelIndex(scene:Raw) {
  const all=list(scene.levels),raws=all.slice(0,levelLimit),keys=raws.map(l=>levelKey(l._id));
  const reserved=new Set(keys.filter((id):id is string=>!!id && nativeId.test(id)));
  reserved.add(defaultLevel);
  const used=new Set<string>(),aliases=new Map<string,string>();
  const levels=raws.map((raw,i)=>{
    const key=keys[i];
    let id=key;
    if (!id || !nativeId.test(id) || used.has(id)) {
      let n=0;
      do {
        const seed=JSON.stringify([levelKey(scene._id),key??null,key && !aliases.has(key)?null:i,n++]);
        id=bytesToHex(sha256(encoder.encode(seed))).slice(0,16);
      } while (reserved.has(id) || used.has(id));
    }
    used.add(id);
    if (key && !aliases.has(key)) aliases.set(key,id);
    return {raw,id,key};
  });
  if (!levels.length) aliases.set(defaultLevel,defaultLevel);
  return {levels,aliases,truncated:all.length>raws.length};
}

function levelRefs(raw:unknown,ids:Map<string,string>,notes:string[]) {
  if (!Array.isArray(raw)) return;
  const refs=new Set<string>();
  for (const ref of raw) {
    const id=ids.get(levelKey(ref)??"");
    if (id) refs.add(id);
    else warn(notes,"未识别的楼层引用已忽略，需核对");
  }
  return raw.length && !refs.size?undefined:[...refs];
}

function elevation(raw:Raw,fallback:Level["elevation"],notes:string[]) {
  function bound(v:unknown,otherwise:number|null) {
    return v===null?null:finite(v)??otherwise;
  }
  const bottom=bound(raw.bottom,fallback.bottom),top=bound(raw.top,fallback.top);
  if (bottom!==null && top!==null && bottom>top) {
    warn(notes,"楼层或区域的高程上下界无效，已恢复默认值");
    return fallback;
  }
  return {bottom,top};
}

function sceneLevels(index:ReturnType<typeof levelIndex>,path:Path,notes:string[]):Level[] {
  if (index.truncated) notes.push("场景楼层超过迁移上限，部分楼层未导入");
  return index.levels.map(({raw,id,key})=>{
    if (id!==key) warn(notes,"楼层 ID 无效或重复，已替换为稳定的本地 ID");
    const media=(v:unknown)=>path(object(v)?v.src:v);
    const background=media(raw.background),foreground=media(raw.foreground),fog=media(raw.fog),sort=int(raw.sort);
    const visibleLevels=levelRefs(dict(raw.visibility).levels??raw.visibleLevels,index.aliases,notes);
    return {_id:id,name:title(raw.name),elevation:elevation(dict(raw.elevation),{bottom:0,top:20},notes),
      ...(background && {background}),...(foreground && {foreground}),...(fog && {fog}),
      ...(object(raw.textures) && {textures:levelTexture(raw.textures)}),
      ...(visibleLevels && {visibleLevels}),...(sort!==null && {sort})};
  });
}

function sceneRegions(doc:Raw,ids:Map<string,string>,notes:string[]):Region[] {
  const all=list(doc.regions);
  if (all.length>10000) notes.push("场景区域超过迁移上限，部分区域未导入");
  return all.slice(0,10000).map(raw=>{
    if (Array.isArray(raw.behaviors) && raw.behaviors.length) warn(notes,"区域行为已隔离，不执行");
    const shapes:Region["shapes"]=[];
    const input=Array.isArray(raw.shapes)?raw.shapes:[];
    if (input.length>10000) warn(notes,"区域形状超过迁移上限，部分形状未导入");
    for (const value of input.slice(0,10000)) {
      const shape=regionShape(dict(value));
      if (shape) shapes.push(shape);
      else {
        const type=dict(value).type;
        const label=typeof type==="string" && /^[a-zA-Z][a-zA-Z0-9_-]{0,31}$/.test(type)?` (${type})`:"";
        warn(notes,`区域形状无效或不支持${label}，未导入`);
      }
    }
    const visible=raw.visibility,tint=color(raw.color),levels=levelRefs(raw.levels,ids,notes);
    const visibility=visible===0 || visible===1 || visible===2?visible:undefined;
    if (visible!=null && visibility===undefined) warn(notes,"区域可见性无效，已恢复默认值");
    return {name:title(raw.name),shapes,...(tint && {color:tint}),...(visibility!==undefined && {visibility}),
      ...(typeof raw.hidden==="boolean" && {hidden:raw.hidden}),...(levels && {levels}),
      ...(object(raw.elevation) && {elevation:elevation(raw.elevation,{bottom:null,top:null},notes)})};
  });
}

function wallThreshold(raw:Raw):Wall["threshold"] {
  function positive(v:unknown) {
    if (v===null) return null;
    const n=number(v);
    if (n!==null && n>0) return n;
  }
  const light=positive(raw.light),sight=positive(raw.sight),sound=positive(raw.sound);
  const attenuation=typeof raw.attenuation==="boolean"?raw.attenuation:undefined;
  if ([light,sight,sound,attenuation].some(v=>v!==undefined)) return {
    ...(light!==undefined && {light}),...(sight!==undefined && {sight}),...(sound!==undefined && {sound}),
    ...(attenuation!==undefined && {attenuation})
  };
}

function sceneCoordinates(doc:Raw,dimensions:unknown,baseLevel:Raw|undefined,notes:string[],width:number,height:number,
  padding:number|null,size:number|null,type:number|null,generation?:number) {
  const background=dict(doc.background),textures=dict(doc.textures),baseTextures=dict(baseLevel?.textures);
  const measured=dict(dimensions),stored=dict(doc.dimensions),sceneRect=dict(stored.sceneRect),liveRect=dict(measured.sceneRect);
  const major=Number(/^(\d+)/.exec(string(dict(doc._stats).coreVersion))?.[1]??generation);
  const native=!!baseLevel || major>=14;
  const flag=dict(dict(doc.flags).core).legacyHex;
  const legacyHex=flag===true || major===9;
  // Flat hex data without a generation or a compatibility flag does not identify its padding algorithm.
  const hexKnown=native || object(doc.grid) && doc.gridType===undefined || Number.isFinite(major) || typeof flag==="boolean";
  const pad=padding===0?{x:0,y:0}:padding!==null && padding>=0 && padding<=.5 && size!==null && type!==null &&
    (type<2 || hexKnown)?gridPadding(width,height,padding,size,type,legacyHex):undefined;
  const result:Pick<Scene,"sceneX"|"sceneY"|"offsetX"|"offsetY"|"shiftX"|"shiftY">={};
  for (const [axis,originKey,offsetKey,shiftKey] of [
    ["x","sceneX","offsetX","shiftX"],["y","sceneY","offsetY","shiftY"]
  ] as const) {
    const rawShift=number(doc[shiftKey]),oldOffset=number(background[offsetKey]),directOffset=number(doc[offsetKey]);
    const levelOffset=number(baseTextures[offsetKey]??textures[offsetKey]);
    const origin=finite(measured[originKey])??finite(liveRect[axis])??number(doc[originKey])??number(stored[originKey])??number(sceneRect[axis]);
    const fallback=pad?.[axis];
    const inferredShift=origin!==null && fallback!==undefined?int(fallback-origin):null;
    const sourceShift=native?rawShift??inferredShift??(doc[shiftKey]===undefined?0:null):oldOffset??rawShift??directOffset;
    const sourceOrigin=origin??(fallback!==undefined && sourceShift!==null?fallback-sourceShift:undefined);
    const offset=directOffset??levelOffset??(native
      ?baseLevel && baseTextures[offsetKey]===undefined && textures[offsetKey]===undefined?0:null
      :oldOffset??rawShift??inferredShift);
    const shift=sourceShift??inferredShift;
    if (sourceOrigin!==undefined) result[originKey]=sourceOrigin;
    else notes.push(`场景原点 ${axis.toUpperCase()} 缺失且无法可靠推导；该轴不自动平移，请核对`);
    if (offset!==null) result[offsetKey]=offset;
    else notes.push(`背景偏移 ${axis.toUpperCase()} 缺失且无法可靠推导；请核对`);
    if (shift!==null) {
      const integer=int(Math.round(shift));
      if (integer!==null) result[shiftKey]=integer;
    }
  }
  return result;
}

export function sceneData(doc:Raw,notes:string[],path:Path=()=>undefined,dimensions?:unknown,generation?:number):Scene {
  const grid=dict(doc.grid),walls:Scene["walls"]=[],wallData:NonNullable<Scene["wallData"]>=[],lights:NonNullable<Scene["lights"]>=[];
  const index=levelIndex(doc),{aliases}=index;
  const media=new Map<unknown,string|undefined>();
  const resolve=(raw:unknown)=>{
    if (!media.has(raw)) media.set(raw,path(raw));
    return media.get(raw);
  };
  const visual=sceneVisual(doc,resolve,notes);
  if (object(doc.textures)) visual.textures=texture({...dict(doc.background),...doc.textures});
  // Match only the tiles that sceneVisual actually retained, not their original array indices.
  const shown=list(doc.tiles).filter(t=>finite(t.width) && finite(t.height) && resolve(dict(t.texture).src??t.img));
  const anchored=generation!==undefined?generation>=14:index.levels.length>0 || Number(string(dict(doc._stats).coreVersion).split(".")[0])>=14;
  visual.tiles?.forEach((tile,i)=>{
    // V13 positioned the sprite at the rectangle center; v14 uses document x/y as its pivot.
    if (!anchored) {
      tile.x+=Math.round(tile.width/2);
      tile.y+=Math.round(tile.height/2);
    }
    const levels=levelRefs(shown[i]?.levels,aliases,notes);
    if (levels) tile.levels=levels;
  });
  const levels=sceneLevels(index,resolve,notes),regions=sceneRegions(doc,aliases,notes);
  const initialLevel=aliases.get(levelKey(doc.initialLevel)??"");
  if (doc.initialLevel && !initialLevel) warn(notes,"初始楼层不存在，需核对");
  const start=levels.findIndex(l=>l._id===(initialLevel??levels[0]?._id));
  if (start>=0 && (object(doc.textures) || levels[start].textures)) {
    levels[start].textures=levelTexture({...visual.textures,...dict(doc.textures),...dict(index.levels[start].raw.textures)});
  }
  for (const w of list(doc.walls)) {
    const points=Array.isArray(w.c)?w.c:[w.x1,w.y1,w.x2,w.y2];
    if (points.length!==4 || points.some(v=>int(v)===null)) {notes.push("墙体坐标无效，未导入");continue;}
    const [x,y,u,v]=points.map(Number);
    walls.push([x,y,u,v]);
    const levels=levelRefs(w.levels,aliases,notes),threshold=wallThreshold(dict(w.threshold));
    wallData.push({move:movement(w.move),sight:sense(w.sight??w.sense),light:sense(w.light??w.sense),
      sound:sense(w.sound??w.sense),door:mode(w.door),ds:mode(w.ds),dir:mode(w.dir),
      ...(levels && {levels}),...(threshold && {threshold})});
  }
  for (const l of list(doc.lights)) {
    const cfg=dict(l.config),x=int(l.x),y=int(l.y),dim=number(cfg.dim??l.dim),bright=number(cfg.bright??l.bright);
    if (x===null || y===null || dim===null && bright===null || Math.abs(dim??0)>100000 || Math.abs(bright??0)>100000) {
      notes.push("光源位置或范围缺失，需重建");continue;
    }
    const color=string(cfg.color??l.tintColor??l.color),alpha=number(cfg.alpha??l.tintAlpha??l.alpha);
    const angle=number(cfg.angle??l.angle);
    const levels=levelRefs(l.levels,aliases,notes),elevation=number(l.elevation);
    lights.push({x,y,hidden:l.hidden===true,rotation:rotation(number(l.rotation)??0),
      ...(levels && {levels}),...(elevation!==null && {elevation}),
      config:{dim:dim??0,bright:bright??0,angle:angle!==null && angle>=0 && angle<=360?angle:360,
        ...(/^#[\da-f]{6}$/i.test(color)&&{color}),...(alpha!==null && alpha>=0 && alpha<=1 && {alpha})}});
  }
  const width=int(doc.width,1),height=int(doc.height,1),padding=number(doc.padding),size=int(grid.size??doc.grid,1);
  if (!width || !height) throw new Error("Scene size missing");
  const distance=number(grid.distance??doc.gridDistance),gridType=int(grid.type??doc.gridType,0,5);
  if (!size || !distance || gridType===null || padding===null) notes.push("场景网格或留白不完整，需核对");
  for (const key of ["drawings","sounds","templates","notes"]) {
    const count=list(doc[key]).length;
    if (count) notes.push(`${key}: ${count}，需手工恢复`);
  }
  return {...visual,...sceneCoordinates(doc,dimensions,index.levels[0]?.raw,notes,width,height,padding,size,gridType,generation),
    ...(levels.length && {levels}),...(regions.length && {regions}),
    ...(initialLevel && {initialLevel}),...(typeof doc.tokenVision==="boolean" && {tokenVision:doc.tokenVision}),
    width,height,padding:padding!==null && padding>=0 && padding<=.5?padding:.25,
    grid:size??100,distance:distance && distance>0?distance:5,gridType:gridType??0,
    units:typeof (grid.units??doc.gridUnits)==="string"?string(grid.units??doc.gridUnits):"ft",walls,wallData,lights};
}

export function tokenPlacement(token:Raw,scene:Raw,notes:string[]):Pick<NonNullable<Data["token"]>,"level"|"rotation"|"sight"> {
  const key=levelKey(token.level),index=key?levelIndex(scene):undefined,resolved=key?index?.aliases.get(key):undefined;
  const level=index?.levels.length?resolved:undefined;
  if (!resolved && token.level!=null && token.level!=="") warn(notes,"棋子的楼层引用无效，需核对");
  const r=number(token.rotation),cfg=dict(token.sight);
  const legacy=[number(token.dimSight),number(token.brightSight)]
    .filter((n):n is number=>n!==null && n>=0);
  const value=number(cfg.range)??(legacy.length?Math.max(...legacy):undefined);
  const range=cfg.range===null?null:value!==undefined && value>=0 && value<=1000000?value:undefined;
  const facing=angle(number(cfg.angle??token.sightAngle));
  const hasVision=typeof cfg.enabled==="boolean"?cfg.enabled:typeof token.vision==="boolean"?token.vision:undefined;
  const sight=hasVision!==undefined || range!==undefined || facing!==undefined?{
    enabled:hasVision??((range??0)>0),...(range!==undefined && {range}),...(facing!==undefined && {angle:facing})
  }:undefined;
  return {...(level && {level}),...(r!==null && {rotation:rotation(r)}),...(sight && {sight})};
}
