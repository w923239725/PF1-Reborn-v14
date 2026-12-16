import type { Data } from "../contract";
import { dict, int, list, number, string, type Raw } from "./fields";

type Scene=NonNullable<Data["scene"]>;
function restriction(v:unknown) {
  if (v===0 || v===10 || v===20) return v;
  if (v===1) return 20;
  if (v===2) return 10;
}
const mode=(v:unknown)=>v===0 || v===1 || v===2?v:undefined;
export function sceneData(doc:Raw,notes:string[]):Scene {
  const grid=dict(doc.grid),walls:Scene["walls"]=[],wallData:NonNullable<Scene["wallData"]>=[],lights:NonNullable<Scene["lights"]>=[];
  for (const w of list(doc.walls)) {
    const points=Array.isArray(w.c)?w.c:[w.x1,w.y1,w.x2,w.y2];
    if (points.length!==4 || points.some(v=>int(v)===null)) {notes.push("墙体坐标无效，未导入");continue;}
    const [x,y,u,v]=points.map(Number);
    walls.push([x,y,u,v]);
    wallData.push({move:restriction(w.move),sight:restriction(w.sight??w.sense),light:restriction(w.light??w.sense),
      sound:restriction(w.sound??w.sense),door:mode(w.door),ds:mode(w.ds),dir:mode(w.dir)});
  }
  for (const l of list(doc.lights)) {
    const cfg=dict(l.config),x=int(l.x),y=int(l.y),dim=number(cfg.dim??l.dim),bright=number(cfg.bright??l.bright);
    if (x===null || y===null || dim===null && bright===null || Math.abs(dim??0)>100000 || Math.abs(bright??0)>100000) {
      notes.push("光源位置或范围缺失，需重建");continue;
    }
    const color=string(cfg.color??l.tintColor??l.color),alpha=number(cfg.alpha??l.tintAlpha??l.alpha);
    const angle=number(cfg.angle??l.angle);
    lights.push({x,y,hidden:l.hidden===true,rotation:((number(l.rotation)??0)%360+360)%360,
      config:{dim:dim??0,bright:bright??0,angle:angle!==null && angle>=0 && angle<=360?angle:360,
        ...(/^#[\da-f]{6}$/i.test(color)&&{color}),...(alpha!==null && alpha>=0 && alpha<=1 && {alpha})}});
  }
  const width=int(doc.width,1),height=int(doc.height,1),padding=number(doc.padding),size=int(grid.size??doc.grid,1);
  if (!width || !height) throw new Error("Scene size missing");
  const distance=number(grid.distance??doc.gridDistance),gridType=int(grid.type??doc.gridType,0,5);
  if (!size || !distance || gridType===null || padding===null) notes.push("场景网格或留白不完整，需核对");
  for (const key of ["tiles","drawings","sounds","regions","templates","notes"]) {
    const count=list(doc[key]).length;
    if (count) notes.push(`${key}: ${count}，需手工恢复`);
  }
  return {width,height,padding:padding!==null && padding>=0 && padding<=.5?padding:.25,
    grid:size??100,distance:distance && distance>0?distance:5,gridType:gridType??0,
    units:string(grid.units??doc.gridUnits)||"ft",walls,wallData,lights};
}
