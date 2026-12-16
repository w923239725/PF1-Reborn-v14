import { strToU8, zipSync, zlibSync } from "fflate";

// Small original, solid-colour PNGs. Distinct pixels make accidental path aliasing visible.
function image(shade) {
  const u32=n=>Uint8Array.of(n>>>24,n>>>16,n>>>8,n);
  const chunk=(key,bytes)=>{
    const body=[...strToU8(key),...bytes];
    let crc=-1;
    for(const value of body) {
      crc^=value;
      for(let i=0;i<8;i++) crc=crc>>>1^(crc&1?0xedb88320:0);
    }
    return [...u32(bytes.length),...body,...u32(~crc)];
  };
  const data=Uint8Array.from({length:32*97},(_,i)=>i%97===0?0:(i%3+1)*shade);
  return Uint8Array.of(137,80,78,71,13,10,26,10,...chunk("IHDR",[...u32(32),...u32(32),8,2,0,0,0]),
    ...chunk("IDAT",zlibSync(data)),...chunk("IEND",[]));
}
function audio() {
  const bytes=new Uint8Array(8044),view=new DataView(bytes.buffer);
  bytes.set(strToU8("RIFF"));bytes.set(strToU8("WAVEfmt "),8);bytes.set(strToU8("data"),36);
  for(const [i,n] of [[4,8036],[16,16],[24,8000],[28,8000],[40,8000]]) view.setUint32(i,n,true);
  for(const [i,n] of [[20,1],[22,1],[32,1],[34,8]]) view.setUint16(i,n,true);
  bytes.fill(128,44);
  return bytes;
}
export function adventure(system="pf2e",multi=true) {
  const marker=system==="pf2e"?"Rain":"Sun";
  const lower="FirstLevel000001",upper="UpperLevel000001";
  const folder={_id:"AtlasFolder00001",name:`${marker} Atlas`,type:"Scene"};
  const actors=["Blue Finch",`${marker} Nomad`].map((name,i)=>({
    _id:`DemoCreature000${i}`,name,type:"npc",img:"art/portrait.png",
    prototypeToken:{width:2,height:2,texture:{src:"art/stand.png"}},
    system:{traits:{size:{value:"lg"}},details:{level:{value:8},cr:5,publicNotes:"Sings after rain."},
      attributes:{hp:{max:999,value:967},ac:{total:88}}},items:i?[{_id:"DemoCharm0000001",name:"Glass Seed",type:"spell",
        img:"art/charm.png",system:{level:9,description:{value:"A note."}}}]:[]
  }));
  const token={_id:"DemoToken0000001",actorId:actors[0]._id,name:"Watch",x:300,y:400,width:2,height:1,rotation:75,
    elevation:12,hidden:true,actorLink:true,texture:{src:"art/stand.png"},sight:{enabled:true,range:30,angle:180},
    ...(multi && {level:upper}),delta:{system:{attributes:{hp:{value:888}}}}};
  const scene={_id:"Overland00000001",name:`${marker} Road`,folder:folder._id,navigation:true,
    width:1200,height:900,padding:.25,grid:{type:2,size:60,distance:6,units:"mi"},
    ...(multi?{shiftX:7,shiftY:-4,initialLevel:upper,tokenVision:true,levels:[
      {_id:lower,name:"Floor",elevation:{bottom:0,top:10},background:{src:"maps/floor.png"}},
      {_id:upper,name:"Loft",elevation:{bottom:10,top:30},background:{src:"maps/loft.png"},visibility:{levels:[lower]}}
    ]}:{background:{src:"maps/floor.png",offsetX:7,offsetY:-4}}),
    walls:[{_id:"DemoWall00000001",c:[60,60,120,60],door:1,ds:2,dir:1,move:20,sight:20,sound:10,light:0,...(multi&&{levels:[upper]})}],
    lights:[{_id:"DemoLamp00000001",x:150,y:200,config:{dim:15,bright:5,color:"#ffaa88"}}],
    regions:[{_id:"DemoZone00000001",name:"Shallows",shapes:[{type:"rectangle",x:440,y:550,width:100,height:80,rotation:0}],
      behaviors:[{_id:"DemoAction000001",type:"executeScript",system:{source:"SECRET_SENTINEL"}}],...(multi && {levels:[lower]})}],
    tiles:[{_id:"DemoTile00000001",x:220,y:260,width:120,height:80,texture:{src:"maps/marker.png"}}],
    tokens:[token,{...token,_id:"DemoToken0000002",actorId:actors[1]._id,name:"Scout",hidden:false,x:600}]};
  const scenes=[scene,...[1,4,0].map((type,i)=>({_id:`SmallMap0000000${i}`,name:`${marker} Map ${i}`,folder:folder._id,
    width:900,height:900,padding:.25,background:{src:"maps/floor.png"},grid:{type,size:50,distance:5,units:"ft"}}))];
  const journal=[{_id:"FieldJournal0001",name:`${marker} Log`,pages:[
    {_id:"FieldNotes000001",name:"Entry",type:"text",text:{content:`<strong>Visit</strong> @UUID[Scene.${scene._id}] @UUID[Actor.${actors[1]._id}] <img src="art/journal.png"><script>SECRET_SENTINEL</script><p class="secret">SECRET_SENTINEL</p>`}},
    {_id:"FieldImage000001",name:"Sketch",type:"image",src:"art/journal.png"}
  ]}];
  const playlists=[{_id:"Score00000000001",name:`${marker} Air`,sounds:[{_id:"DemoTrack0000001",name:"Rest",path:"sound/quiet.wav",volume:.25,repeat:true}]}];
  const tables=[{_id:"DemoRollTable001",name:`${marker} Table`,formula:"1d2",results:[
    {_id:"DemoResult000001",range:[1,2],weight:2,name:"Arrive",documentUuid:`JournalEntry.${journal[0]._id}`}]}];
  const content={scenes,actors,folders:[folder],journal,playlists,tables,
    macros:[{_id:"DemoMacro0000001",name:"Note",command:"SECRET_SENTINEL",type:"script"}]};
  const files=Object.fromEntries(["art/portrait","art/stand","art/charm","art/journal","maps/floor","maps/loft","maps/marker"]
    .map((path,i)=>[path+".png",image(20+i*8)]));
  files["sound/quiet.wav"]=audio();
  return {content,files,system};
}
export function oldWorld(system="pf2e",coreVersion="10.291") {
  const {content,files}=adventure(system,false);
  const db=Object.fromEntries(Object.entries(content).map(([key,docs])=>[`data/${key}.db`,strToU8(docs.map(v=>JSON.stringify(v)).join("\n"))]));
  return zipSync({"world.json":strToU8(JSON.stringify({id:"universal-lab",system,coreVersion,systemVersion:"5.2.1"})),...db,...files});
}
