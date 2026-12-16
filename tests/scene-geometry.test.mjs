import { expect, it } from "vitest";
import { makeZip, offlineExporter, readZip } from "../src/exchange/contract";
import { sceneData, tokenPlacement } from "../src/exchange/offline/scene";
import { nativeGeometry } from "../src/exchange/offline/geometry";

const ground="LibraryGround001",loft="loft/upper";
const media=new Set(["maps/floor.png","maps/canopy.png","maps/fog.png","maps/stairs.png"]);
const path=raw=>media.has(raw)?`assets/${raw}`:undefined;
const scene=extra=>({_id:"ArchiveScene0001",width:800,height:600,padding:.25,
  grid:{size:100,distance:5,type:1,units:"ft"},...extra});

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
