import { landing } from "../lab/passage";
import { square } from "../lab/space";
import { crossing } from "../rules/geometry";
import { equal } from "../economy/ledger";
import { scope } from "../lab/authority";
import { LabError } from "../lab/settlement";
import { spatialStamp } from "../lab/stamp";
import { confirm, esc, input } from "../spells/display";
import { free } from "./space";
import { commitPrep, guard, requirePrep, say, start, type Batch } from "./store";

type End={scene:string;level:string;x:number;y:number;width:number;height:number};
function endpoint(p:End,from:End) {
  const scene=game.scenes.get(p.scene),source=game.scenes.get(from.scene);
  const floor=scene?.levels.get(p.level);
  if (!scene || !source || !floor || ![p.width,p.height].every(n=>Number.isInteger(n) && n>=1 && n<=8) ||
      !free(scene,p.level,p)) throw new LabError("Terrain");
  const s=scene.grid.size;
  const at=(x:number,y:number)=>({scene:scene.id,level:floor.id,elevation:floor.elevation.base,x,y});
  for (let i=0;i<p.width;i++) for (let j=0;j<p.height;j++) landing(source,at(p.x+i*s,p.y+j*s));
  // The reciprocal trigger cannot itself be the landing square (P6-B prevents bounce loops).
  const walls=[...scene.walls].filter(w=>(!w.levels?.size || w.levels.has(p.level)) && w.move &&
    !(w.door && w.ds===1)).map(w=>w.c);
  const neighbors:number[][]=[];
  for (let j=0;j<p.height;j++) neighbors.push([p.width,j],[-1,j]);
  for (let i=0;i<p.width;i++) neighbors.push([i,p.height],[i,-1]);
  const dest=neighbors.map(([i,j])=>at(p.x+i*s,p.y+j*s)).find(q=>{
    const x=Math.min(Math.max(q.x,p.x),p.x+(p.width-1)*s),y=Math.min(Math.max(q.y,p.y),p.y+(p.height-1)*s);
    return free(scene,p.level,{...q,width:1,height:1}) &&
      !crossing({x:q.x+s/2,y:q.y+s/2},{x:x+s/2,y:y+s/2},walls);
  });
  if (!dest) throw new LabError("Terrain");
  landing(source,dest);
  return {scene,point:p,s,dest,label:`${scene.name} / ${floor.name} (${p.x}, ${p.y}) → (${dest.x}, ${dest.y})`};
}
export function previewPair(a:End,b:End) {
  guard();
  if (a.scene===b.scene && a.level===b.level) throw new LabError("Terrain");
  return [endpoint(a,b),endpoint(b,a)];
}
export function regionStamp(region:LabRegion) {
  const raw=region.toObject();
  // Ignore write metadata and set ordering, not geometry, behaviours, or P6-B flags.
  return spatialStamp(JSON.stringify(raw,(key,value)=>{
    if (key==="_stats") return undefined;
    if (key==="levels" && Array.isArray(value)) return [...value].sort();
    if (value && typeof value==="object" && !Array.isArray(value))
      return Object.fromEntries(Object.entries(value).sort(([a],[b])=>a<b?-1:a>b?1:0));
    return value;
  }));
}
export function checkRegions(batch:Batch) {
  guard();
  for (const ref of batch.regions) {
    const doc=game.scenes.get(ref.scene)?.regions.get(ref.id);
    if (!doc) continue;
    if (doc.getFlag(scope,"prepBatch")!==batch.id || (ref.stamp?regionStamp(doc)!==ref.stamp:
        batch.kind==="pair" && batch.phase!=="building")) throw new LabError("Conflict");
  }
}
export async function removeRegions(batch:Batch) {
  checkRegions(batch);
  for (const sceneId of new Set(batch.regions.map(r=>r.scene))) {
    const scene=game.scenes.get(sceneId);
    if (!scene) continue;
    const ids=batch.regions.filter(r=>r.scene===sceneId && scene.regions.get(r.id)).map(r=>r.id);
    if (!ids.length) continue;
    checkRegions(batch);
    await scene.deleteEmbeddedDocuments("Region",ids);
    if (ids.some(id=>scene.regions.get(id))) throw new LabError("Uncertain");
  }
}
export async function makePair(a:End,b:End) {
  const ends=previewPair(a,b);
  const summary=ends.map(e=>e.label).join("\n");
  if (!await confirm(say("确认双向通道","Confirm paired passage"),`${summary}\n${say("落点在触发区旁，走回区域即可返回。","Land beside each trigger. Step back into it to return.")}`)) return;
  guard();
  const batch=start("pair",a.scene,summary);
  batch.regions=ends.map(e=>({scene:e.scene.id,id:foundry.utils.randomID()}));
  await commitPrep(batch,async checkpoint=>{
    for (const [i,e] of ends.entries()) {
      guard();
      const current=endpoint(e.point,ends[1-i].point);
      if (current.scene!==e.scene || current.s!==e.s || JSON.stringify(current.dest)!==JSON.stringify(e.dest))
        throw new LabError("Conflict");
      const {x,y,width,height,level}=e.point,id=batch.regions[i].id;
      const passage={target:ends[1-i].dest,auto:true};
      const [r]=await e.scene.createEmbeddedDocuments("Region",[{_id:id,name:a.scene===b.scene?say("楼梯","Stairs"):say("传送门","Portal"),
        shapes:[{type:"rectangle",x,y,width:width*e.s,height:height*e.s}],levels:[level],hidden:false,
        flags:{[scope]:{prepBatch:batch.id,passage}}}],{keepId:true});
      if (!r || r.id!==id || r.getFlag(scope,"prepBatch")!==batch.id || !equal(r.getFlag(scope,"passage"),passage))
        throw new LabError("Uncertain");
      batch.regions[i].stamp=regionStamp(r);
      if (!i) await checkpoint();
    }
    checkRegions(batch);
  },removeRegions);
}
export async function pairPanel() {
  guard();
  const floors=[...game.scenes].filter(square).flatMap(s=>[...s.levels].map(l=>({s,l})));
  requirePrep(floors.length>=2,"需要两层楼或两张 5 尺方格地图。","Choose two levels or two 5-ft maps.");
  const form=await input(say("配对楼梯 / 传送门","Stairs / portals"),
    `<p>${say("同图不同层为楼梯，跨图为传送门。以地图可用区域左上第一整格为 (0,0)。","Same map: stairs. Different maps: portals. First full cell at top left is (0,0).")}</p>`+
    ["A","B"].map((k,i)=>`<fieldset><legend>${k}</legend><select name="floor${k}">${floors.map(({s,l},n)=>
      `<option value="${n}" ${i===n?"selected":""}>${esc(s.name)} / ${esc(l.name)}</option>`).join("")}</select>`+
      ["x","y","width","height"].map((f,j)=>`<label>${["X","Y",say("宽","Width"),say("高","Height")][j]}<input name="${f}${k}" type="number" min="${j<2?0:1}" max="${j<2?9999:8}" value="1" required></label>`).join("")+"</fieldset>").join(""));
  if (!form) return;
  guard();
  function end(k:string) {
    const f=floors[Number(form![`floor${k}`])];
    if (!f) throw new LabError("Invalid");
    const {s,l}=f,g=s.grid.size;
    return {scene:s.id,level:l.id,x:(Math.ceil(s.dimensions.sceneX/g)+Number(form![`x${k}`]))*g,
      y:(Math.ceil(s.dimensions.sceneY/g)+Number(form![`y${k}`]))*g,width:Number(form![`width${k}`]),height:Number(form![`height${k}`])};
  }
  await makePair(end("A"),end("B"));
}
