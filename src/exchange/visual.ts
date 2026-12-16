import type { Data } from "./contract";

type Path=(raw:unknown)=>string|undefined;
type Scene=NonNullable<Data["scene"]>;
const obj=(v:unknown):Record<string,unknown>=>v && typeof v==="object"?Object.fromEntries(Object.entries(v)):{};
const number=(v:unknown,otherwise=0)=>typeof v==="number" && Number.isFinite(v)?v:otherwise;
const dimension=(v:unknown)=>Math.max(.01,number(v,1));
export function texture(raw:unknown) {
  const t=obj(raw);
  const fit=(["fill","contain","cover","width","height"] as const).find(v=>v===t.fit);
  return {scaleX:number(t.scaleX,1),scaleY:number(t.scaleY,1),
    ...(fit && {fit}),...(typeof t.rotation==="number" && {rotation:number(t.rotation)}),
    ...(typeof t.anchorX==="number" && {anchorX:number(t.anchorX,.5)}),
    ...(typeof t.anchorY==="number" && {anchorY:number(t.anchorY,.5)})};
}
export function prototypeVisual(raw:unknown,path:Path) {
  const token=obj(raw),t=obj(token.texture);
  return {src:path(t.src??token.img),width:dimension(token.width),height:dimension(token.height),
    texture:texture(t),...(typeof token.actorLink==="boolean" && {actorLink:token.actorLink})};
}
export function sceneVisual(raw:Record<string,unknown>,path:Path,notes:string[]):Partial<Scene> {
  const background=obj(raw.background);
  const tiles:NonNullable<Scene["tiles"]>=[];
  for (const value of Array.isArray(raw.tiles)?raw.tiles:[]) {
    const t=obj(value),tex=obj(t.texture);
    const src=path(tex.src??t.img);
    if (!src || !number(t.width) || !number(t.height)) {
      notes.push("图块缺少有效媒体或尺寸，未投放");
      continue;
    }
    tiles.push({src,x:Math.round(number(t.x)),y:Math.round(number(t.y)),
      width:Math.round(Math.abs(number(t.width))),height:Math.round(Math.abs(number(t.height))),
      elevation:number(t.elevation,t.overhead?1:0),sort:Math.round(number(t.sort,number(t.z))),
      rotation:number(t.rotation),alpha:Math.max(0,Math.min(1,number(t.alpha,1))),
      hidden:t.hidden===true,locked:t.locked===true,texture:texture(tex)});
  }
  return {navigation:raw.navigation===true,shiftX:Math.round(number(background.offsetX,number(raw.shiftX))),
    shiftY:Math.round(number(background.offsetY,number(raw.shiftY))),textures:texture(background),
    foreground:path(obj(raw.foreground).src??raw.foreground),tiles};
}

// One inventory for browser restoration and offline copying. Chat is literal, never parsed as media.
export const categories=["actors","tokens","scenes","items","journals","audio"] as const;
export type MediaCategory=typeof categories[number];
export function rewriteMedia(row:Data,resolve:(src:string,category:MediaCategory)=>string) {
  if (row.message) return;
  const rich=(s:string)=>s.replace(/\[media:([^\]\n]+)\]/g,(_,src:string)=>`[media:${resolve(src,"journals").replaceAll("]","%5D")}]`);
  if (row.img) row.img=resolve(row.img,row.kind==="Actor"?"actors":row.kind==="Token"?"tokens":row.kind==="Scene"?"scenes":"items");
  if (row.actor?.prototype?.src) row.actor.prototype.src=resolve(row.actor.prototype.src,"tokens");
  if (row.foreign?.prototype?.src) row.foreign.prototype.src=resolve(row.foreign.prototype.src,"tokens");
  if (row.actor?.offline?.portrait) row.actor.offline.portrait=resolve(row.actor.offline.portrait,"tokens");
  if (row.scene?.foreground) row.scene.foreground=resolve(row.scene.foreground,"scenes");
  for (const level of row.scene?.levels??[]) {
    for (const key of ["background","foreground","fog"] as const) {
      const src=level[key];
      if (src) level[key]=resolve(src,"scenes");
    }
  }
  for (const tile of row.scene?.tiles??[]) tile.src=resolve(tile.src,"scenes");
  if (row.body) row.body=rich(row.body);
  for (const page of row.pages??[]) {
    if (page.img) page.img=resolve(page.img,"journals");
    page.text=rich(page.text);
  }
  for (const result of row.results??[]) {
    result.name=rich(result.name);
    if (result.description) result.description=rich(result.description);
  }
  for (const sound of row.sounds??[]) if (sound.path) sound.path=resolve(sound.path,"audio");
}
export function mediaCategories(rows:readonly Data[],byRow?:Map<string,Set<string>>) {
  const paths=new Map<string,MediaCategory>();
  for (const row of rows) rewriteMedia(structuredClone(row),(path,category)=>{
    if (byRow) {
      const refs=byRow.get(row.uuid)??new Set<string>();
      refs.add(path);
      byRow.set(row.uuid,refs);
    }
    const prior=paths.get(path);
    if (!prior || categories.indexOf(category)<categories.indexOf(prior)) paths.set(path,category);
    return path;
  });
  return paths;
}
