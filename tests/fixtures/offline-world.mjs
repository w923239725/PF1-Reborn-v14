import { strToU8, zipSync } from "fflate";

// Original training scene, also used for the local v14 round trip.
export function training(generation=9) {
  const old=generation===9,key=old?"data":"system",coreVersion=old?"9.280":`${generation}.315`;
  const systemVersion=old?"0.81.2":generation===10?"9.4":generation===11?"9.6":generation===12?"10.5":"11.11";
  const header={id:"training",system:"pf1",coreVersion,systemVersion};
  const items=[
    {_id:"LessonSpell00001",type:"spell",name:"Shield",[key]:{level:1,spellbook:"primary",preparation:{maxAmount:2,preparedAmount:1}}},
    {_id:"LessonFeat000001",type:"feat",name:"Quick count",[key]:{description:{value:"A training note."}}},
    {_id:"LessonGear000001",type:"loot",name:"Twine",[key]:{quantity:3,weight:{value:0.5}}}
  ];
  const actor={_id:"LessonActor00001",name:"Tin runner",type:"npc",items,img:"worlds/training/art/stamp.png",
    [old?"token":"prototypeToken"]:old?{img:"art/stamp.png"}:{texture:{src:"art/stamp.png"}},
    [key]:{attributes:{hp:{value:28,max:32,temp:2,offset:-4,nonlethal:0},init:{total:4},bab:{total:3},cmb:{total:5},
      ac:{normal:{total:16},touch:{total:12},flatFooted:{total:14}},cmd:{total:17},
      savingThrows:{fort:{total:5},ref:{total:3},will:{total:2}},speed:{land:{base:25}},sr:{total:11},
      attack:{total:10},damage:"1d6+3",spells:{spellbooks:{primary:{class:"wizard",cl:{total:3},spells:{spell1:{max:2,value:1}}}}}},
      traits:{dr:{value:2},eres:{value:{fire:5}},di:{value:["acid"]}},
      abilities:Object.fromEntries(["str","dex","con","int","wis","cha"].map((k,i)=>[k,{value:14-i}])),
      currency:{pp:1,gp:2,sp:3,cp:4}}};
  const token={_id:"LessonToken00001",name:"Runner",actorId:actor._id,actorLink:false,x:600,y:600,width:1,height:1,
    disposition:1,[old?"actorData":"delta"]:{[key]:{attributes:{hp:{value:19}}}},...(old?{img:"art/stamp.png"}:{texture:{src:"art/stamp.png"}})};
  const scene={_id:"LessonScene00001",name:"Chalk grid",width:1800,height:1200,padding:.25,
    ...(old?{img:"art/stamp.png",grid:100,gridType:1,gridDistance:5,gridUnits:"ft"}:
      {background:{src:"art/stamp.png"},grid:{type:1,size:100,distance:5,units:"ft"}}),
    tokens:[token,{...token,_id:"LessonToken00002",name:"Pacer",disposition:-1,x:700,[old?"actorData":"delta"]:{}}],
    walls:[{_id:"LessonWall000001",c:[500,500,500,900],door:1,ds:0,...(old?{move:1,sense:2}:{move:20,sight:10})}],
    lights:[{_id:"LessonLight00001",x:800,y:700,...(old?{dim:20,bright:10,tintColor:"#ffdca0"}:{config:{dim:20,bright:10,color:"#ffdca0"}})}],
    flags:{levels:{enabled:true},"monks-tokenbar":{active:true}}};
  const content=`<p>@Actor[${actor._id}]{Runner} <img src="art/stamp.png"></p><script>discard_this</script><div class="secret">hidden_note</div>`;
  const journal={_id:"LessonNotes00001",name:"Course",...(old?{content}:{pages:[
    {_id:"LessonPage000001",name:"Start",text:{content}},{_id:"LessonPage000002",name:"Finish",text:{content:"Done."}}]})};
  return {header,actors:[actor],scenes:[scene],journal:[journal],items:[{...items[2],_id:"LooseTwine000001"}],
    folders:[{_id:"LessonFolder0001",name:"Lessons",type:"Actor"}],
    tables:[{_id:"LessonTable00001",name:"Weather",formula:"1d2",results:[{_id:"LessonResult0001",range:[1,2],weight:1,text:"Clear"}]}],
    playlists:[{_id:"LessonAudio00001",name:"Break",sounds:[]}],
    macros:[{_id:"LessonMacro00001",name:"Retired",type:"script",command:"not_for_execution"}]};
}
export function trainingZip(generation=9) {
  const {header,...docs}=training(generation);
  const db=Object.fromEntries(Object.entries(docs).map(([key,values])=>[`demo/data/${key}.db`,
    strToU8(values.map(v=>JSON.stringify(v)).join("\n")+"\n")]));
  const pixel=Uint8Array.from(Buffer.from("iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNk+A8AAQUBAScY42YAAAAASUVORK5CYII=","base64"));
  return zipSync({"demo/world.json":strToU8(JSON.stringify(header)),...db,"demo/art/stamp.png":pixel});
}
