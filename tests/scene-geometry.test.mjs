import { expect, it } from "vitest";
import { digest, makeZip, offlineExporter, onlineExporter, readZip, sha } from "../src/exchange/contract";
import { encodeZip } from "../src/exchange/zip";
import { mapDocument } from "../src/exchange/mapping";
import { v14 } from "../src/exchange/offline/generations";
import { sceneData, tokenPlacement } from "../src/exchange/offline/scene";
import { nativeGeometry } from "../src/exchange/offline/geometry";

const ground="LibraryGround001",loft="loft/upper";
const media=new Set(["maps/floor.png","maps/canopy.png","maps/fog.png","maps/stairs.png"]);
const path=raw=>media.has(raw)?`assets/${raw}`:undefined;
const scene=extra=>({_id:"ArchiveScene0001",width:800,height:600,padding:.25,
  grid:{size:100,distance:5,type:1,units:"ft"},...extra});
const header={format:"pf1-reborn",version:1,system:"pf1",sourceSystem:"pf1",importMode:"pf1-native",
  core:"14.360",sourceFormat:"offline-world",systemVersion:"11.11",exporter:offlineExporter,
  world:"fixture",created:"now",groups:["scenes"],modules:[],media:[],whispers:false};
const base={uuid:"Scene.Map",kind:"Scene",group:"scenes",name:"Map",notes:[],links:[]};
const simple={width:800,height:600,padding:.25,grid:50,gridType:1,units:"ft",distance:5,walls:[]};
const token={...base,kind:"Token",uuid:"Scene.Map.Token.Bird",parent:base.uuid,
  token:{actor:"Actor.Bird",linked:false,hidden:false,x:50,y:50,width:1,height:1,elevation:0,disposition:0,changed:[]}};

async function rejectBoth(head,record) {
  await expect(makeZip(head,[record],{})).rejects.toThrow();
  const bytes=v=>new TextEncoder().encode(JSON.stringify(v));
  const records=bytes([{...record,hash:await digest(record)}]);
  const archive=await encodeZip({"records.json":records,"manifest.json":bytes({...head,recordsHash:await sha(records),count:1})});
  await expect(readZip(archive)).rejects.toThrow();
}

it("allows current scene platform data online and keeps it out of historical exporter formats",async()=>{
  const textures={scaleX:1,scaleY:1,offsetX:0,offsetY:3};
  const record={...base,scene:{...simple,levels:[{_id:ground,name:"Floor",textures,elevation:{bottom:0,top:20}}]}};
  for (const exporter of ["1.3.0","1.3.1","1.3.2","1.3.3","1.3.4","1.4.0","1.4.1","1.4.2","1.4.3","1.4.4","1.4.5","1.4.6","1.4.7","1.4.8","1.4.9","1.4.10","1.4.11","1.4.12","1.4.13","1.4.14","1.4.15","1.4.16","1.4.17","1.4.18","1.4.19","1.4.20","1.4.21","1.4.22","1.4.23","1.4.24","1.4.25","1.4.26","1.4.27","1.4.28","1.4.29","1.4.30","1.4.31","1.4.32",offlineExporter]) {
    const current={...header,exporter};
    const archive=await makeZip(current,[record],{});
    expect((await readZip(archive)).rows[0].scene.levels[0].textures).toEqual(textures);
    for(const sourceFormat of ["v13-exporter",undefined]) {
      const online={...current,sourceFormat,core:"13.351"};
      for(const row of [record,{...base,scene:{...simple,regions:[]}},
        {...token,token:{...token.token,rotation:0}},{...token,token:{...token.token,sight:{enabled:false}}},
        {...token,token:{...token.token,level:ground}}]) {
        if (exporter===onlineExporter) expect((await readZip(await makeZip(online,[row],{}))).rows).toHaveLength(1);
        else await rejectBoth(online,row);
      }
      await rejectBoth(online,{...base,scene:{...simple,textures}});
      expect((await readZip(await makeZip(online,[{...base,scene:simple}],{}))).rows).toHaveLength(1);
    }
  }
  const {sourceSystem,importMode,...old}=header;
  for (const exporter of ["1.2.2","1.2.3","1.2.4"]) {
    await rejectBoth({...old,core:"13.351",exporter},{...base,scene:{...simple,textures}});
    await rejectBoth({...old,core:"13.351",exporter},{...token,token:{...token.token,texture:textures}});
  }
});

it("rejects missing dimensions, unsupported visibility and unbounded rotations on both ZIP paths",async()=>{
  const region={name:"Test",shapes:[]};
  for (const type of ["circle","ellipse","rectangle","line","polygon","cone"]) {
    await rejectBoth(header,{...base,scene:{...simple,regions:[{...region,shapes:[{type,x:0,y:0}]}]}});
  }
  for (const visibility of [3,4,-1]) await rejectBoth(header,{...base,scene:{...simple,regions:[{...region,visibility}]}});
  for (const rotation of [-1,361]) await rejectBoth(header,{...token,token:{...token.token,rotation}});
  const notes=[];
  expect(sceneData(scene({regions:[{...region,visibility:4}]}),notes).regions[0].visibility).toBeUndefined();
  expect(notes.join()).toContain("可见性");
});

it("applies legacy root art and unscoped objects to the second initial floor without replacing explicit assignments",async()=>{
  const second="LibraryFloor0002";
  const raw=scene({initialLevel:second,grid:{type:0,size:80,distance:3,units:""},
    background:{src:"maps/floor.png",scaleX:2,scaleY:3},foreground:"maps/canopy.png",
    levels:[{_id:ground,name:"Below",background:{src:"maps/fog.png"}},{_id:second,name:"Above"}],
    walls:[{c:[1,2,3,4],levels:["gone"]},{c:[2,3,4,5],levels:[ground]}],
    lights:[{x:30,y:80,dim:8}],tiles:[{img:"maps/stairs.png",width:50,height:50,levels:["gone"]}]});
  const project=async raw=>{
    const s=sceneData(v14("Scene",raw),[],path);
    const row={...base,img:path(raw.background.src),scene:s};
    const {rows}=await readZip(await makeZip(header,[row],{}));
    const parent={row:rows[0],id:"Test",type:"Scene",mapping:{action:"create"},notes:[]};
    const assets=new Map([...media].map(src=>[path(src),src]));
    const native=mapDocument(parent,new Map(),assets);
    const child=mapDocument({parent,row:{...token,token:{...token.token,rotation:360}},type:"Token",mapping:{action:"create"},notes:[]},
      new Map([["Actor.Bird","Actor.MatchWorld000001"]]),assets);
    return {native,child};
  };
  const {native,child}=await project(raw);
  expect(native.grid.units).toBe("");
  expect(native.levels[0].background.src).toBe("maps/fog.png");
  expect(native.levels[1]).toMatchObject({background:{src:"maps/floor.png"},foreground:{src:"maps/canopy.png"},
    textures:{scaleX:2,scaleY:3}});
  for(const obj of [native.walls[0],native.lights[0],native.tiles[0]]) expect(obj.levels).toEqual([second]);
  expect(native.walls[1].levels).toEqual([ground]);
  expect(child).toMatchObject({level:second,rotation:0});
  raw.levels[1].background={src:"maps/stairs.png"};
  raw.levels[1].textures={scaleX:4};
  expect((await project(raw)).native.levels[1]).toMatchObject({background:{src:"maps/stairs.png"},textures:{scaleX:4,scaleY:3}});
  delete raw.background;
  expect(v14("Scene",raw).background.src).toBe("maps/stairs.png");
});

it("keeps native floor IDs and consistently rewrites local floor references after dropping bad assets and walls",()=>{
  const raw=scene({
    navigation:true,shiftX:12,
    levels:[
      {_id:ground,name:"Reading Room",sort:1000,elevation:{bottom:null,top:25},
        background:{src:"maps/floor.png"},fog:{src:"maps/fog.png"},visibility:{levels:[loft,"missing",loft]},
        textures:{offsetX:-14,offsetY:3,anchorX:.25,scaleX:-1,scaleY:2,fit:"contain",unexpected:true}},
      {_id:loft,name:"Balcony",sort:2000,elevation:{bottom:25,top:null},
        foreground:{src:"maps/canopy.png"},visibility:{levels:[ground]},flags:{untrusted:true}}
    ],
    walls:[
      {c:[0,0,10],levels:[ground]},
      {c:[10,20,30,40],move:20,sight:30,sound:40,light:10,levels:[loft],
        threshold:{sight:7.5,sound:null,light:0,attenuation:false,script:"excluded"}}
    ],
    tiles:[
      {img:"maps/stairs.png",width:0,height:80,levels:[ground]},
      {img:"bad.png",width:80,height:80,levels:[ground]},
      {texture:{src:"maps/stairs.png"},width:80,height:80,levels:[loft]}
    ],
    lights:[{x:1,y:2,config:{dim:10,bright:5},elevation:28.5,levels:[loft]}],
    regions:[{name:"Balcony rails",levels:[loft],shapes:[{type:"circle",x:0,y:0,radius:12}]}]
  });
  const notes=[],data=sceneData(raw,notes,path),local=data.levels[1]._id;
  expect(local).toMatch(/^[a-zA-Z0-9]{16}$/);
  expect(sceneData(structuredClone(raw),[],path).levels[1]._id).toBe(local);
  expect(data).toMatchObject({
    navigation:true,shiftX:12,
    levels:[
      {_id:ground,sort:1000,elevation:{bottom:null,top:25},background:"assets/maps/floor.png",
        fog:"assets/maps/fog.png",visibleLevels:[local],textures:{offsetX:-14,offsetY:3,anchorX:.25,scaleX:-1,scaleY:2,fit:"contain"}},
      {_id:local,elevation:{bottom:25,top:null},visibleLevels:[ground]}
    ],
    walls:[[10,20,30,40]],wallData:[{move:20,sight:30,sound:40,light:10,levels:[local]}],
    lights:[{elevation:28.5,levels:[local]}],tiles:[{src:"assets/maps/stairs.png",levels:[local]}],
    regions:[{name:"Balcony rails",levels:[local]}]
  });
  expect(data.wallData[0].threshold).toStrictEqual({sound:null,sight:7.5,attenuation:false});
  expect(tokenPlacement({level:loft,rotation:-45,sight:{enabled:false,range:null,angle:360,visionMode:"discard"}},raw,notes))
    .toStrictEqual({level:local,rotation:315,sight:{enabled:false,range:null,angle:360}});
  expect(tokenPlacement({level:"other"},raw,notes)).toStrictEqual({});
  expect(notes.join(" ")).toMatch(/楼层引用/);
  expect(JSON.stringify(data)).not.toMatch(/untrusted|unexpected|excluded/);

  const native=nativeGeometry(data,p=>p?.includes("floor")?undefined:p,{x:10,y:15});
  expect(native.levels[0]).toMatchObject({_id:ground,fog:{src:"assets/maps/fog.png"},
    textures:{offsetX:-14,offsetY:3},visibility:{levels:[local]}});
  expect(native.levels[0]).not.toHaveProperty("background");
  expect(native.levels[1]).toMatchObject({foreground:{src:"assets/maps/canopy.png"},visibility:{levels:[ground]}});
});

it("reserves valid IDs before repairing collisions and keeps duplicate source references deterministic",()=>{
  const raw=scene({levels:[{_id:loft,name:"First"}]});
  const collision=sceneData(raw,[]).levels[0]._id;
  raw.levels.push({_id:collision,name:"Native collision"},{_id:loft,name:"Duplicate"},{name:"Untitled floor"});
  const data=sceneData(raw,[]);
  expect(data.levels[1]._id).toBe(collision);
  expect(new Set(data.levels.map(l=>l._id)).size).toBe(4);
  expect(tokenPlacement({level:loft},raw,[]).level).toBe(data.levels[0]._id);
  expect(tokenPlacement({level:collision},raw,[]).level).toBe(collision);
});

it("round-trips each whitelisted shape without importing behavior, flags, or unsupported geometry",async()=>{
  const shapes=[
    {type:"rectangle",x:10,y:20,width:30,height:40,rotation:180,anchorX:.25,anchorY:.75,gridBased:true},
    {type:"ellipse",x:20,y:30,radiusX:15,radiusY:5,rotation:90},
    {type:"circle",x:21,y:31,radius:11,hole:true,gridBased:false},
    {type:"polygon",points:[0,0,12,0,8,7],origin:{x:4,y:3},hole:true},
    {type:"polygon",points:[0,0,1,1],origin:null},
    {type:"cone",x:2,y:3,radius:6,angle:89.5,rotation:25,curvature:"flat",gridBased:true},
    {type:"line",x:2,y:3,length:25,width:4,rotation:90}
  ];
  const notes=[],data=sceneData(scene({regions:[{
    name:"Catalog room",color:"#166b42",visibility:0,hidden:false,levels:[],
    elevation:{bottom:-3,top:null},behaviors:[{type:"executeScript",system:{source:"regionScript"}}],flags:{danger:true},
    shapes:[...shapes.map(shape=>({...shape,extra:"unsafeShape",flags:{danger:true}})),
      {type:"ring",x:0,y:0,radius:4},{type:"circle",x:1,y:3,radius:-1},
      {type:"polygon",points:[0,0,1,1,2]}, {type:"cone",x:0,y:0,radius:5,angle:95,curvature:"flat"}]
  }]}),notes);
  expect(data.regions[0].shapes).toStrictEqual(shapes);
  expect(notes.join(" ")).toMatch(/ring/);
  expect(notes.join(" ")).toMatch(/区域行为已隔离/);
  const zip=await makeZip({format:"pf1-reborn",version:1,system:"pf1",sourceSystem:"pf1",importMode:"pf1-native",
    world:"library",sourceFormat:"offline-world",core:"14.360",systemVersion:"1.3.0",exporter:offlineExporter,
    created:"now",groups:["scenes"],modules:[],media:[],whispers:false},
  [{uuid:"Scene.ArchiveScene0001",kind:"Scene",group:"scenes",name:"Library",scene:data,notes,links:[]}],{});
  const {rows}=await readZip(zip);
  expect(nativeGeometry(rows[0].scene,()=>undefined,{x:30,y:-20})).toStrictEqual({regions:[{
    name:"Catalog room",color:"#166b42",visibility:0,hidden:false,levels:[],
    elevation:{bottom:-3,top:null},
    shapes:[
      {...shapes[0],x:40,y:0},{...shapes[1],x:50,y:10},{...shapes[2],x:51,y:11},
      {...shapes[3],points:[30,-20,42,-20,38,-13],origin:{x:34,y:-17}},
      {...shapes[4],points:[30,-20,31,-19]},
      {...shapes[5],x:32,y:-17},{...shapes[6],x:32,y:-17}
    ]
  }]});
  expect(JSON.stringify(data)).not.toMatch(/regionScript|danger|unsafeShape/);
});

it("keeps v9–10 flat scenes and legacy token vision usable without fabricating a level",()=>{
  const raw=scene({grid:70,gridType:1,gridDistance:5,shiftX:-2,
    foreground:"maps/canopy.png",walls:[{x1:1,y1:2,x2:3,y2:4,move:1,sense:2}],
    lights:[{x:1,y:2,dim:20,bright:10,tintColor:"#123456"}]});
  const data=sceneData(raw,[],path);
  expect(data).toMatchObject({grid:70,gridType:1,distance:5,shiftX:-2,foreground:"assets/maps/canopy.png",
    walls:[[1,2,3,4]],wallData:[{move:20,sight:10,light:10,sound:10}],
    lights:[{config:{dim:20,bright:10,color:"#123456"}}]});
  expect(data).not.toHaveProperty("levels");
  expect(nativeGeometry(data,()=>undefined,{x:0,y:0})).toStrictEqual({});
  expect(tokenPlacement({rotation:0,vision:true,dimSight:25,brightSight:10,sightAngle:180},raw,[]))
    .toStrictEqual({rotation:0,sight:{enabled:true,range:25,angle:180}});
  const notes=[];
  expect(tokenPlacement({level:"defaultLevel0000"},raw,notes)).toStrictEqual({});
  expect(notes).toStrictEqual([]);
});
