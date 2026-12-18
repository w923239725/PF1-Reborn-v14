import { afterEach, expect, it, vi } from "vitest";
import { makeZip, onlineExporter, readZip } from "../src/exchange/contract";
import { mapDocument } from "../src/exchange/mapping";
import { sceneData } from "../src/exchange/offline/scene";
import { readImport } from "../src/exchange/offline/convert";
import { zipSync, strToU8 } from "fflate";
import { readFile } from "node:fs/promises";
import { exportScene, mapOffset, mapScene } from "../src/exchange/scene-map";

const row={uuid:"Scene.Board",kind:"Scene",group:"scenes",name:"Board",notes:[],links:[]};
const raw={width:750,height:600,padding:.25,grid:{type:1,size:50,distance:5,units:"ft"},
  background:{src:"map.webp",offsetX:13,offsetY:-9,anchorX:0,anchorY:0},
  walls:[{c:[220,230,260,280],door:1}],lights:[{x:205,y:170,config:{dim:10}}],
  tiles:[{x:200,y:240,width:100,height:100,texture:{src:"marker.webp"}}],
  regions:[{name:"Stairs",shapes:[{type:"polygon",points:[200,200,220,200,200,220],origin:{x:200,y:200}}]}]};
const fromLive=()=>exportScene(raw,{sceneX:175,sceneY:155},[],v=>v);
const plan=(scene,mapping={action:"create"})=>({row:{...row,scene},id:"SceneTarget00001",type:"Scene",mapping,notes:[]});
const header={format:"pf1-reborn",version:1,system:"pf1",sourceSystem:"pf1",importMode:"pf1-native",
  world:"scenes",sourceFormat:"v13-exporter",core:"13.351",systemVersion:"11.11",exporter:onlineExporter,
  created:"now",groups:["scenes"],modules:[],media:[],whispers:false};

afterEach(()=>vi.unstubAllGlobals());

it("M6: a world-only v9 generation selects legacy hex padding before translation",async()=>{
  const json=data=>strToU8(JSON.stringify(data));
  const t=await readImport(zipSync({"world.json":json({id:"hex",system:"pf1",coreVersion:"9.280",systemVersion:"0.81.2"}),
    "data/scenes.db":json({_id:"Hex",name:"Hex",width:750,height:600,padding:.25,grid:60,gridType:2,
      gridDistance:5,gridUnits:"ft",shiftX:13,shiftY:-9,walls:[{c:[220,230,260,280]}]})}));
  const {scene}=t.rows.find(r=>r.kind==="Scene");
  expect(scene).toMatchObject({sceneX:227,sceneY:189});
  expect(mapOffset(plan(scene)).x).toBe(30);
});
it("L3: documents the supported Region shapes and visibly defers path without dropping its neighbor",async()=>{
  const notes=[];
  const data=sceneData({...raw,tiles:[],regions:[{name:"Path",shapes:[
    {type:"path",points:[0,0,10,10]},{type:"circle",x:20,y:30,radius:10}]}]},notes);
  expect(data.regions[0].shapes).toEqual([{type:"circle",x:20,y:30,radius:10}]);
  expect(notes.join(" ")).toContain("(path)");
  const boundary=await readFile(new URL("../docs/archive/p17c1-migration-breakdown-deferred-issues.md",import.meta.url),"utf8");
  for(const type of ["rectangle","ellipse","circle","polygon","cone","line","path"])expect(boundary).toContain("`"+type+"`");
});

it("round-trips the live v13 origin and moves every supported position using the actual host grid",async()=>{
  const hostDimensions=vi.fn(()=>({x:200,y:150}));
  vi.stubGlobal("foundry",{grid:{SquareGrid:class {calculateDimensions=hostDimensions;}}});
  const scene=fromLive();
  expect(scene).toMatchObject({sceneX:175,sceneY:155,offsetX:13,offsetY:-9});
  const {rows}=await readZip(await makeZip(header,[{...row,scene}],{}));
  const parent=plan(rows[0].scene);
  const map=mapScene(parent,"map.webp",v=>v);
  expect(hostDimensions).toHaveBeenCalledWith(750,600,.25);
  expect(map).not.toHaveProperty("_id");
  expect(map).not.toHaveProperty("name");
  expect(map).toMatchObject({
    shiftX:26,shiftY:-18,levels:[{background:{src:"map.webp"},textures:{offsetX:13,offsetY:-9,anchorX:.5,anchorY:.5}}],
    walls:[{c:[232,234,272,284],door:1}],lights:[{x:217,y:174}],
    tiles:[{x:262,y:294,texture:{src:"marker.webp"}}],
    regions:[{shapes:[{points:[212,204,232,204,212,224],origin:{x:212,y:204}}]}]
  });
  const token={actor:"Actor.Party",linked:true,hidden:false,x:225,y:230,width:1,height:1,elevation:0,disposition:1,changed:[]};
  const doc=mapDocument({type:"Token",id:"TokenTarget00001",row:{...row,kind:"Token",token},parent,
    mapping:{action:"create"},notes:[]},new Map([["Actor.Party","Actor.ActorTarget00001"]]),new Map());
  expect(doc).toMatchObject({x:237,y:234});
});

it("derives legacy hex origins only from reliable fields and reports missing axes without guessing",()=>{
  const notes=[];
  const old=sceneData({...raw,grid:{...raw.grid,type:2,size:60},_stats:{coreVersion:"9.269"}},notes,v=>v);
  expect(old).toMatchObject({sceneX:227,sceneY:189,offsetX:13,offsetY:-9});
  const converted=mapOffset(plan(old,{action:"create",square:true}));
  expect(converted).toStrictEqual({x:0,y:0});
  const hex=mapOffset(plan(old));
  expect(hex.x).toBe(30);
  expect(hex.y).toBeCloseTo(60*Math.sqrt(3)*1.5+9-189);
  expect(notes).toEqual([]);

  const incomplete=sceneData({...raw,padding:undefined,sceneY:-17,background:{offsetX:13}},notes);
  expect(incomplete).toMatchObject({sceneY:-17,offsetX:13});
  expect(incomplete).not.toHaveProperty("sceneX");
  expect(incomplete).not.toHaveProperty("offsetY");
  expect(mapOffset(plan(incomplete)).x).toBe(0);
  expect(notes).toEqual(expect.arrayContaining([expect.stringMatching(/场景原点 X.*核对/),expect.stringMatching(/背景偏移 Y.*核对/)]));
});

it("keeps native v14 scene shift separate from first-floor and other level texture offsets",()=>{
  const first="FirstFloor000001",upper="SecondFloor00001";
  const scene=sceneData({...raw,shiftX:-7,shiftY:3,initialLevel:upper,dimensions:{sceneX:207,sceneY:147},
    levels:[{_id:first,name:"Ground",textures:{offsetX:-11,offsetY:0}},{_id:upper,name:"Upper",textures:{offsetX:20,offsetY:22}}]},[]);
  expect(scene).toMatchObject({sceneX:207,sceneY:147,shiftX:-7,shiftY:3,offsetX:-11,offsetY:0});
  const p=plan(scene);
  expect(mapOffset(p)).toEqual({x:0,y:0});
  const anchored=sceneData({...raw,levels:[{_id:first,name:"Ground"}]},[],v=>v);
  expect(anchored.tiles[0]).toMatchObject({x:200,y:240});
  expect(mapScene(p,undefined,v=>v)).toMatchObject({
    shiftX:-7,shiftY:3,initialLevel:upper,
    levels:[{_id:first,textures:{offsetX:-11,offsetY:0}},{_id:upper,textures:{offsetX:20,offsetY:22}}]
  });
});

it("adds manual calibration only when requested and keeps the old archive fallback",()=>{
  const scene=fromLive();
  const grid={width:740,height:580,size:60,shiftX:15,shiftY:-3,translate:true};
  const mapping={action:"create",grid};
  expect(mapOffset(plan(scene,mapping))).toEqual({x:50,y:28});
  const withoutTranslation=plan(scene,{...mapping,grid:{...grid,translate:false}});
  expect(mapOffset(withoutTranslation)).toEqual({x:12,y:4});
  expect(mapScene(withoutTranslation,undefined,v=>v)).toMatchObject({width:740,height:580,
    shiftX:28,shiftY:-12,grid:{size:60},walls:[{c:[232,234,272,284]}]});
  const {sceneX,sceneY,offsetX,offsetY,...old}=scene;
  expect(mapScene(plan(old),undefined,v=>v)).toMatchObject({shiftX:13,shiftY:-9,walls:[{c:[220,230,260,280]}]});
  expect(mapOffset(plan(old,mapping))).toEqual({x:38,y:24});
  expect(mapOffset(plan(old,withoutTranslation.mapping))).toEqual({x:0,y:0});
});
