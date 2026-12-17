export function orderKey(world:string|undefined,user:string,actor:string,tab:string) {
  return world && user && actor?`pf1-reborn.hud-order.v1:${JSON.stringify([world,user,actor,tab])}`:undefined;
}

export function readOrder(key:string|undefined):string[] {
  if (!key) return [];
  try {
    const data:unknown=JSON.parse(globalThis.localStorage.getItem(key)??"null");
    if (Array.isArray(data)) return [...new Set(data.filter((v):v is string=>typeof v==="string"))];
  } catch { /* Storage can be blocked by the browser. */ }
  return [];
}

export function writeOrder(key:string,order?:string[]) {
  try {
    if (order) globalThis.localStorage.setItem(key,JSON.stringify(order));
    else globalThis.localStorage.removeItem(key);
    return true;
  } catch {return false;}
}

export function sortRows<T extends {key:string}>(rows:T[],order:string[]) {
  const index=new Map(order.map((key,i)=>[key,i]));
  return [...rows].sort((a,b)=>(index.get(a.key)??order.length)-(index.get(b.key)??order.length));
}

export function moveTile(visible:string[],stored:string[],from:string,to:string,after:boolean) {
  if (from===to || !visible.includes(from) || !visible.includes(to)) return;
  const sorted=visible.filter(k=>k!==from);
  sorted.splice(sorted.indexOf(to)+Number(after),0,from);
  if (sorted.every((k,i)=>k===visible[i])) return;
  // Keep the relative positions of other spell circles and currently unavailable tiles.
  const keys=new Set(visible);
  let i=0;
  return [...new Set([...stored,...visible])].map(k=>keys.has(k)?sorted[i++]:k);
}

export interface BarBox {x:number;y:number;width:number;height:number}
interface BarSize {width:number;height:number}
export function clampBar(box:BarBox,viewport:BarSize):{x:number;y:number} {
  const fit=(n:number,size:number,screen:number)=>Math.max(0,Math.min(Math.round(n),Math.floor(screen-size)));
  return {x:fit(box.x,box.width,viewport.width),y:fit(box.y,box.height,viewport.height)};
}

export function snapBar(box:BarBox,viewport:BarSize,neighbors:readonly BarBox[],threshold=10) {
  const {x,y}=clampBar(box,viewport),{width:w,height:h}=box;
  const right=Math.max(0,Math.floor(viewport.width-w)),bottom=Math.max(0,Math.floor(viewport.height-h));
  const xs=[0,right],ys=[0,bottom];
  for (const other of neighbors) {
    const r=other.x+other.width,b=other.y+other.height;
    if (y+h>=other.y-threshold && y<=b+threshold) xs.push(other.x-w,r);
    if (x+w>=other.x-threshold && x<=r+threshold) ys.push(other.y-h,b);
  }
  const nearest=(n:number,max:number,candidates:number[])=>candidates.reduce((best,c)=>{
    const p=Math.round(c);
    return p>=0 && p<=max && Math.abs(p-n)<=threshold && Math.abs(p-n)<Math.abs(best-n)?p:best;
  },Infinity);
  const sx=nearest(x,right,xs),sy=nearest(y,bottom,ys);
  return {x:Number.isFinite(sx)?sx:x,y:Number.isFinite(sy)?sy:y};
}

export type Ring = {feet:number;kind:"melee"|"dead"|"increment"|"spell"|"close"|"medium"|"long"};
export type RangePreview = {rings:Ring[];reference?:boolean};
type Distance = number|"close"|"medium"|"long"|"none";

// Explicit PF1 casting distances, not area sizes, travel limits, or target spacing.
const verified = new Map<string,Distance>([
  ["acid-splash","close"],["acid-arrow","long"],["bless",50],["black-tentacles","medium"],
  ["burning-hands",15],["color-spray",15],["dimension-door","long"],["fireball","long"],
  ["flaming-sphere","medium"],["fog-cloud","medium"],["glitterdust","medium"],["grease","close"],
  ["haste","close"],["lightning-bolt",120],["magic-missile","medium"],["ray-of-frost","close"],
  ["scorching-ray","close"],["sleep","medium"],["slow","close"],["web","medium"],
  ["cure-light-wounds","none"],["mage-armor","none"],["shield","none"]
]);

export function spellRange(id:string,description:string,cl:number):RangePreview|undefined {
  // Only a leading canonical range statement is considered; never parse localized tooltips.
  const prefix=description.trim().replace(/^[^;]*\b(?:action|cast)(?:\s*\([^;]*\))?;\s*/i,"");
  const declared=/^(close|medium|long) range\b/i.exec(prefix)?.[1]?.toLowerCase() as "close"|"medium"|"long"|undefined;
  const distance=verified.get(id)??declared??(/^(?:personal|touch(?:ed)?|melee touch|unlimited range)\b/i.test(prefix)?"none":undefined);
  if (distance==="none") return;
  if (typeof distance==="number") return {rings:[{feet:distance,kind:"spell"}]};
  if (!Number.isSafeInteger(cl) || cl<1) return;
  const ranges={close:25+5*Math.floor(cl/2),medium:100+10*cl,long:400+40*cl};
  if (distance) return {rings:[{feet:ranges[distance],kind:distance}]};
  return {reference:true,rings:[
    {kind:"close",feet:ranges.close},{kind:"medium",feet:ranges.medium},{kind:"long",feet:ranges.long}
  ]};
}

export function weaponRange(reach:number,minimum:number,increment?:number):RangePreview|undefined {
  const rings:Ring[]=[];
  if (Number.isFinite(reach) && reach>0 && minimum<=reach) {
    rings.push({feet:reach,kind:"melee"});
    // PF1 minimum is the first allowed 5-ft band, not the radius of the excluded band.
    if (minimum>5) rings.push({feet:minimum-5,kind:"dead"});
  }
  if (increment && Number.isFinite(increment) && increment>0) rings.push({feet:increment,kind:"increment"});
  return rings.length?{rings}:undefined;
}

interface Point {x:number;y:number}
interface Graphics {
  eventMode:"none"; interactiveChildren:boolean;
  parent?:{removeChild(child:Graphics):unknown}|null;
  destroyed?:boolean;
  destroy():void;
  circle?(x:number,y:number,r:number):Graphics;
  stroke?(style:{color:number;alpha:number;width:number}):unknown;
  lineStyle?(width:number,color:number,alpha:number):unknown;
  drawCircle?(x:number,y:number,r:number):unknown;
}
interface RangeCanvas {
  ready:boolean;scene?:LabScene;level?:{id:string}|null;
  interface?:{addChild(child:Graphics):unknown};
}
declare const canvas:RangeCanvas|undefined;
declare const PIXI:{Graphics?:new()=>Graphics}|undefined;

const colors:Record<Ring["kind"],number>={
  melee:0xf6cf7c, dead:0xf07f72, increment:0x9fe5cd, spell:0xf6cf7c,
  close:0x9fe5cd, medium:0xf6cf7c, long:0xc2b0ff
};

function isPoint(value:unknown):value is Point {
  return typeof value==="object" && value!==null && "x" in value && "y" in value &&
    typeof value.x==="number" && typeof value.y==="number" && Number.isFinite(value.x) && Number.isFinite(value.y);
}

export function drawRange(token:LabToken,preview:RangePreview):(()=>void)|undefined {
  const board=typeof canvas==="undefined"?undefined:canvas;
  const layer=board?.interface,object=token.object;
  const GraphicsClass=typeof PIXI==="undefined"?undefined:PIXI?.Graphics;
  if (!board?.ready || board.scene!==token.parent || !layer || typeof layer.addChild!=="function" ||
      typeof GraphicsClass!=="function" || token.hidden || !object?.isVisible ||
      (board.level?.id && token.level && board.level.id!==token.level)) return;
  const {size,distance,units}=token.parent.grid;
  if (!Number.isFinite(size) || size<=0 || !Number.isFinite(distance) || distance<=0 ||
      !/^(?:ft\.?|feet|foot|英尺)$/i.test(units?.trim())) return;
  const center="center" in object?object.center:undefined;
  const x=isPoint(center)?center.x:token.x+token.width*size/2;
  const y=isPoint(center)?center.y:token.y+token.height*size/2;
  if (!Number.isFinite(x) || !Number.isFinite(y)) return;
  let graphic:Graphics|undefined;
  const clear=()=>{
    const model=graphic;
    graphic=undefined;
    if (!model || model.destroyed) return;
    try {model.parent?.removeChild(model);}
    finally {if (!model.destroyed) model.destroy();}
  };
  try {
    graphic=new GraphicsClass();
    graphic.eventMode="none";
    graphic.interactiveChildren=false;
    const modern=typeof graphic.circle==="function" && typeof graphic.stroke==="function";
    if (!modern && (typeof graphic.drawCircle!=="function" || typeof graphic.lineStyle!=="function")) {
      clear();
      return;
    }
    for (const {kind,feet} of preview.rings) {
      const footprint=token.actor?.system.activePolymorph?.mechanics?Math.max(0,Math.max(token.width,token.height)-1)*size/2:0;
      const r=feet*size/distance+footprint;
      if (!Number.isFinite(r) || r<=0) continue;
      const color=colors[kind],alpha=preview.reference ? .55 : .88,width=Math.max(2,Math.min(4,size/25));
      if (modern) graphic.circle!(x,y,r).stroke!({color,alpha,width});
      else {graphic.lineStyle!(width,color,alpha);graphic.drawCircle!(x,y,r);}
    }
    layer.addChild(graphic);
    return clear;
  } catch {
    clear();
    return;
  }
}
