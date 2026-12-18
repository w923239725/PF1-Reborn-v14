import { configuredDirectories, configuredDirectory, defaultDirectory, sensitiveMediaName } from "../exchange/directories";
import { canBrowse, field, fileStore, listedPath } from "../exchange/directories-native";
import { LabError } from "../lab/settlement";
import { digest } from "../lab/stamp";
import { guard, say } from "./store";

const originals = [
  ["forest-road","林道伏击","Forest road"], ["stone-hall","地城石廊","Stone hall"],
  ["tavern","酒馆大厅","Tavern"], ["cavern","地下洞窟","Cavern"],
  ["camp","野外营地","Camp"], ["ruins","古代遗迹","Ancient ruins"]
] as const;
type Backdrop = {id:string; name:string; folder:string; src:string; root?:{key:"maps"|"mapsPublic"|"mapsPrivate";path:string}};
export type MapTemplate = {name:string; src:string; width:number; height:number};

function localChild(value:unknown, parent:string) {
  if (typeof value!=="string") return;
  let path:string;
  try {path=decodeURIComponent(value.replace(/\/$/,""));}
  catch {return;}
  const name=path.slice(parent.length+1);
  if (path.startsWith(`${parent}/`) && /^[\p{L}\p{N} _().-]{1,160}$/u.test(name) &&
      name.trim()===name && !name.startsWith(".") && !sensitiveMediaName.test(name)) return path;
}

export async function backdropLibrary() {
  guard();
  const maps=new Map<string,Backdrop>(),folders=new Map<string,string>();
  const add=(src:string,name:string,label:string,root?:Backdrop["root"])=>{
    const group=root?.key??"builtin";
    const id=digest(["backdrop",src]).slice(0,16),folder=digest(["map-folder",group]).slice(0,16);
    if (maps.has(id)) return;
    folders.set(folder,label);
    maps.set(id,{id,name:`${label} · ${name}`,folder,src,root});
  };
  for (const [key,cn,en] of originals)
    add(`systems/pf1-reborn/maps/${key}.webp`,say(cn,en),say("内置底图","Built-in"));
  const store=fileStore(),settings=configuredDirectories();
  if (store && canBrowse()) {
    const visited=new Set<string>();
    for (const key of ["mapsPublic","mapsPrivate","maps"] as const) {
      const dir=settings==null?defaultDirectory(key):configuredDirectory(settings,key);
      if (dir?.source!=="data") continue;
      const label=key==="mapsPublic"?say("公版","Public"):key==="mapsPrivate"?say("自建","Custom"):say("地图","Maps");
      const queue=[dir.path];
      for (let i=0;i<queue.length && i<32;i++) {
        const folder=queue[i];
        if (visited.has(folder)) continue;
        visited.add(folder);
        guard();
        if (!canBrowse()) throw new LabError("Blocked");
        let result:unknown;
        try {result=await store.browse("data",folder);}
        catch (error) {
          console.warn("PF1 Reborn | Optional map directory unavailable",key,error);
          continue;
        }
        guard();
        if (!canBrowse()) throw new LabError("Blocked");
        const target=field(result,"target"),files=field(result,"files"),dirs=field(result,"dirs");
        if (target!==undefined && !listedPath(target,folder)) continue;
        if (Array.isArray(files)) for (const file of files) {
          const src=localChild(file,folder);
          if (src && /\.(?:webp|png|jpe?g)$/i.test(src)) add(src,src.slice(dir.path.length+1),label,{key,path:dir.path});
        }
        if (key!=="maps" && Array.isArray(dirs)) for (const sub of dirs) {
          if (queue.length>=32) break;
          const path=localChild(sub,folder);
          if (path && !visited.has(path)) queue.push(path);
        }
      }
    }
  }
  const scenes=new Set([...game.scenes].map(s=>s.id)),worldFolders=new Set([...game.folders].map(f=>f.id));
  for (const [id,map] of maps) if (scenes.has(id) || worldFolders.has(map.folder)) maps.delete(id);
  const groups=new Set([...maps.values()].map(m=>m.folder));
  return {maps,folders:[...folders].filter(([id])=>groups.has(id)).map(([id,name])=>({id,name}))};
}

export function checkBackdrop(map:Backdrop) {
  guard();
  if (!map.root) return;
  if (!canBrowse()) throw new LabError("Blocked");
  const settings=configuredDirectories(),{key,path}=map.root;
  const dir=settings==null?defaultDirectory(key):configuredDirectory(settings,key);
  if (dir?.source!=="data" || dir.path!==path || !map.src.startsWith(`${path}/`)) throw new LabError("Conflict");
}

export async function mapTemplate(map:Backdrop):Promise<MapTemplate> {
  checkBackdrop(map);
  const {name,src}=map;
  if (!map.root) return {name,src,width:1920,height:1280};
  const image=new Image();
  image.src=src;
  await image.decode();
  checkBackdrop(map);
  if (image.naturalWidth<80 || image.naturalHeight<80 ||
      Math.max(image.naturalWidth,image.naturalHeight)>16384) throw new LabError("Terrain");
  return {name,src,width:image.naturalWidth,height:image.naturalHeight};
}
