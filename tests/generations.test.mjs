import { expect, it } from "vitest";
import { adaptDocument, detectCore, mediaReference, v9, v10, v11, v12, v13, v14 } from "../src/exchange/offline/generations";
import { normalizeMedia } from "../src/exchange/media";

const stats=(...cores)=>cores.map(coreVersion=>({_stats:{coreVersion}}));
function freeze(value) {
  if (value && typeof value==="object") {
    for (const child of Object.values(value)) freeze(child);
    Object.freeze(value);
  }
  return value;
}

it("prefers an exact declaration and fills a bare major only from that generation's document stats",()=>{
  const docs=stats("10.291","13.9","13.99","13.351","13.351.2","14.360");
  expect(detectCore({coreVersion:"13.315",compatibility:{verified:"14.360"}},docs,"leveldb"))
    .toEqual({core:"13.315",generation:13});
  expect(detectCore({coreVersion:13,compatibility:{verified:"13.390"}},docs,"leveldb"))
    .toEqual({core:"13.351.2",generation:13});
  expect(detectCore({compatibility:{verified:12}},docs,"leveldb")).toEqual({core:"12",generation:12});
  expect(detectCore({compatibleCoreVersion:"9.280"},docs,"nedb")).toEqual({core:"9.280",generation:9});
});

it("reads the newest storage-compatible stats without treating older imported docs as contradictions",()=>{
  const docs=[...stats("10.291","12.331"),{grid:{size:100},_stats:{coreVersion:"11.315"}}];
  const original=structuredClone(docs);
  expect(detectCore({},freeze(docs),"leveldb")).toEqual({core:"12.331",generation:12});
  expect(detectCore({},[docs[2]],"leveldb")).toEqual({core:"11.315",generation:11});
  expect(docs).toEqual(original);
});

it.each([
  [9,"nedb",{data:{quantity:0}}],
  [10,"nedb",{pages:[]}],
  [11,"leveldb",{grid:100,tokens:[{delta:{}}]}],
  [11,"leveldb",{actors:[],journal:[]}],
  [12,"leveldb",{grid:{type:0,size:100},regions:[]}],
  [13,"leveldb",{results:[{documentUuid:"Item.Example"}]}],
  [14,"leveldb",{grid:{size:100},levels:[{background:{src:"maps/base.webp"}}]}]
])("infers v%i from %s with generation-specific document evidence",(generation,storage,doc)=>{
  expect(detectCore({},[doc],storage)).toEqual({core:String(generation),generation});
});

it("rejects ambiguous, contradictory, and future inputs; only a storage-compatible override can recover",()=>{
  expect(()=>detectCore({},[{system:{}}],"leveldb")).toThrow("--core-version");
  expect(()=>detectCore({compatibility:{maximum:"14.360"}},[],"nedb")).toThrow("--core-version");
  expect(()=>detectCore({coreVersion:"10.291"},stats("13.351"),"leveldb")).toThrow(/conflicts with leveldb/);
  expect(()=>detectCore({},stats("13.351"),"nedb")).toThrow(/conflicts with nedb/);
  expect(()=>detectCore({},[{background:{src:"old.webp"},levels:[]}],"nedb")).toThrow(/conflicts with nedb/);
  expect(()=>detectCore({coreVersion:"15.12"},stats("14.360"),"leveldb")).toThrow(/Unsupported.*15/);
  expect(()=>detectCore({},stats("15.12","14.360"),"leveldb")).toThrow(/Unsupported.*15/);
  expect(()=>detectCore({coreVersion:"14.360"},stats("15.12"),"leveldb")).toThrow(/Unsupported.*15/);
  expect(detectCore({coreVersion:"14.360"},stats("15.12"),"leveldb",14)).toEqual({core:"14.360",generation:14});
  expect(detectCore({coreVersion:"15.12"},stats("15.12","14.360"),"leveldb",14))
    .toEqual({core:"14.360",generation:14});
  expect(detectCore({},[],"nedb",9)).toEqual({core:"9",generation:9});
  expect(()=>detectCore({coreVersion:"10.291"},[],"nedb",11)).toThrow(/conflicts with nedb/);
});

it("normalizes a v9 actor and its unlinked scene token without dropping explicit zeroes or old fields",()=>{
  const item={_id:"pouch",data:{quantity:0,scriptCalls:[{value:"not executed"}]}};
  const actor=freeze({data:{attributes:{hp:{value:0,max:0,offset:-5}}},
    token:{img:"runner.webp",scale:.5,mirrorX:true},items:[item]});
  const scene=freeze({img:"board.webp",shiftX:-7,shiftY:0,grid:100,gridType:0,gridDistance:2.5,gridUnits:"m",
    tokens:[{img:"runner.webp",mirrorY:true,texture:{scaleY:.75},actorLink:false,actorData:{data:{attributes:{hp:{temp:0}}},items:[
      item,{_id:"retired",_t:"d"}],effects:[{_id:"spell",disabled:false}]}}]});

  expect(v9("Actor",actor)).toMatchObject({...actor,system:actor.data,
    prototypeToken:{img:"runner.webp",texture:{src:"runner.webp",scaleX:-.5,scaleY:.5}},items:[{...item,system:item.data}]});
  const adapted=adaptDocument(9,"Scene",scene);
  const [token]=adapted.tokens;
  expect(adapted).toMatchObject({img:"board.webp",shiftX:-7,shiftY:0,gridType:0,
    grid:{size:100,type:0,distance:2.5,units:"m"},background:{src:"board.webp",offsetX:-7,offsetY:0}});
  expect(token).toMatchObject({...scene.tokens[0],texture:{src:"runner.webp",scaleY:.75},
    delta:{...scene.tokens[0].actorData,system:{attributes:{hp:{temp:0}}},
      items:[{...item,system:item.data},{_id:"retired",_t:"d"}]}});
  expect(token.delta.system.attributes.hp).toEqual({temp:0});
  expect(actor).not.toHaveProperty("system");
  expect(scene.tokens[0]).not.toHaveProperty("delta");
});

it("projects legacy journal content verbatim without replacing modern pages or stripping scripts",()=>{
  const content="<p>Read</p><script>doNotRun()</script>";
  const legacy=freeze({name:"Notes",content,img:"cover.webp"});
  const journal=v9("JournalEntry",legacy);
  expect(journal).toMatchObject({...legacy,pages:[
    {_id:"LegacyPage000001",name:"Notes",type:"text",text:{content},src:"cover.webp"}
  ]});
  expect(v9("JournalEntry",legacy)).toEqual(journal);
  const modern=freeze({...legacy,pages:[{_id:"modern",type:"text",text:{content:"New text"}}]});
  expect(v10("JournalEntry",modern)).toEqual(modern);
  expect(v9("Macro",{type:"script",command:"doNotRun()"})).toEqual({type:"script",command:"doNotRun()"});
});

it("bridges v10 actorData.system and journal page aliases without replacing native v10 fields",()=>{
  const actor=freeze({system:{hp:{value:0}},data:{hp:{value:99}},
    prototypeToken:{texture:{src:"current.webp",scaleX:-1}},token:{img:"older.webp"}});
  expect(v10("Actor",actor)).toEqual(actor);
  const actorData={system:{attributes:{hp:{value:0,temp:0}}},data:{attributes:{hp:{value:99}}}};
  const source=freeze({grid:100,gridType:0,gridDistance:2.5,gridUnits:"m",tokens:[
    {texture:{src:"native.webp",scaleY:0.75},img:"old.webp",actorData},
    {texture:{src:"empty.webp"},actorData,delta:{}}
  ]});
  expect(v10("Scene",source)).toEqual({...source,grid:{type:0,size:100,distance:2.5,units:"m"},tokens:[
    {...source.tokens[0],delta:actorData},source.tokens[1]
  ]});
  expect(source.tokens[0]).not.toHaveProperty("delta");
  const journal=freeze({pages:[
    {_id:"formatted",content:"<script>keep()</script>",text:{format:1},img:"page.webp"},
    {_id:"native",content:"old",text:{content:"",format:1},src:"native.webp",img:"other.webp"}
  ]});
  expect(v10("JournalEntry",journal).pages).toEqual([
    {...journal.pages[0],text:{format:1,content:"<script>keep()</script>"},src:"page.webp"},journal.pages[1]
  ]);
});

it("handles v11 native ActorDelta and its embedded items, without merging legacy overrides or expanding Adventure",()=>{
  const modern=freeze({grid:{type:0,size:100},gridType:1,gridDistance:5,
    tokens:[
      {texture:{src:"modern.webp",scaleY:0.75},img:"old.webp",delta:{},actorData:{data:{hp:{value:9}}}},
      {actorDelta:{data:{hp:{value:0}}},actorData:{data:{hp:{value:9}}}},
      {delta:{_id:"delta",system:{hp:{temp:0}},items:[
        {_id:"supply",data:{quantity:0}},{_id:"removed",_t:"d"}],effects:[{_id:"effect",disabled:true}]},
        actorData:{system:{hp:{value:9}}}}
    ]});
  const [unmodified,older,token]=modern.tokens;
  const expected={...modern,grid:{type:0,size:100,distance:5},tokens:[
    unmodified,{...older,delta:{data:{hp:{value:0}},system:{hp:{value:0}}}},
    {...token,delta:{...token.delta,items:[
      {_id:"supply",data:{quantity:0},system:{quantity:0}},token.delta.items[1]
    ]}}
  ]};
  expect(v11("Scene",modern)).toEqual(expected);
  expect(token.delta.items[0]).not.toHaveProperty("system");
  const adventure=freeze({actors:[{data:{hp:{value:0}}}],scenes:[modern]});
  expect(v11("Adventure",adventure)).toEqual(adventure);
});

it("preserves structured v12 grid settings and completes only missing Region elevation bounds",()=>{
  const scene=freeze({grid:{type:0,size:125,units:"m",diagonals:1},gridType:1,gridDistance:2.5,gridUnits:"ft",
    regions:[
      {_id:"unbounded-below",elevation:{top:0},shapes:[{type:"rectangle",x:0,y:0,width:125,height:125}],
        behaviors:[{type:"script",system:{source:"keep()"}}]},
      {_id:"unbounded-above",elevation:{bottom:-5,top:null}}
    ]});
  expect(v12("Scene",scene)).toEqual({...scene,grid:{...scene.grid,distance:2.5},regions:[
    {...scene.regions[0],elevation:{bottom:null,top:0}},scene.regions[1]
  ]});
  expect(scene.regions[0].elevation).toEqual({top:0});
  expect(v12("Scene",scene)).not.toHaveProperty("levels");
});

it("preserves native v13 table links and projects only unambiguous old world references",()=>{
  const table=freeze({results:[
    {documentUuid:"Compendium.world.loot.Item.X",documentCollection:"Actor",documentId:"Y",description:"",text:"old"},
    {collection:"Item",resultId:"Z",text:"<script>keep()</script>",range:[0,2],weight:0},
    {documentCollection:"world.loot",documentId:"X"},
    {documentUuid:null,documentCollection:"Actor",documentId:"Y"},
    {type:"text",description:"Text only",documentCollection:"Actor",documentId:"Y"}
  ]});
  expect(v13("RollTable",table)).toEqual({results:[
    table.results[0],{...table.results[1],documentUuid:"Item.Z",description:"<script>keep()</script>"},
    ...table.results.slice(2)
  ]});
});

it("preserves v14 level geometry and projects only the first background when needed",()=>{
  const legacy=freeze({grid:{type:1,size:100,distance:5,units:"ft"},regions:[{_id:"region",behaviors:[{type:"script"}]}]});
  const scene=freeze({...legacy,shiftX:-8,shiftY:0,level:"base",levels:[
    {_id:"base",background:{src:"ground.webp",scaleX:0.75}},{_id:"upper",background:{src:"roof.webp"}}
  ],tokens:[{texture:{src:"runner.webp"},level:"upper"}],walls:[{levels:["upper"]}],lights:[{level:"base"}]});
  expect(adaptDocument(14,"Scene",scene)).toEqual({...scene,
    background:{src:"ground.webp",scaleX:0.75,offsetX:-8,offsetY:0}});
  expect(scene).not.toHaveProperty("background");
  expect(v14("Scene",{...scene,background:{src:"local.webp",offsetY:9}}).background)
    .toEqual({src:"local.webp",offsetX:-8,offsetY:9});
  expect(v14("Scene",{levels:[{},scene.levels[1]]}).background).toBeUndefined();
  expect(v14("Scene",{initialLevel:"2",levels:[{_id:1,background:{src:"first.png"}},
    {_id:2,background:{src:"second.png"}}]}).background.src).toBe("second.png");
});

it("does not infer v13 from stale UUIDs in text results",()=>{
  const results=[{type:0,documentUuid:"Actor.Old"},{type:"text",documentUuid:"Actor.Old"}];
  expect(detectCore({},[{grid:{size:80},results}],"leveldb").generation).toBe(12);
});

it("rounds fractional v9 placement to native pixels without changing the original or modern numbers",()=>{
  const doc=freeze({lights:[{x:101.49,y:204.75,config:{bright:5}}],tokens:[{x:42.5,y:-11.3}]});
  expect(v9("Scene",doc)).toMatchObject({lights:[{x:101,y:205,config:{bright:5}}],tokens:[{x:43,y:-11}]});
  expect(v14("Scene",doc)).toEqual(doc);
  expect(doc.tokens[0].x).toBe(42.5);
});

it("normalizes only literal legacy separators and still refuses non-local or reserved addresses",()=>{
  for(const version of [9,10]) {
    expect(normalizeMedia(mediaReference("art\\sub\\tile.png",version))).toBe("art/sub/tile.png");
    for (const input of ["C:\\maps\\a.png","\\\\server\\art\\a.png","/\\server\\a.png",
      "maps\\..\\a.png","maps\\%252E%252E\\a.png","maps%5ca.png","worlds\\test\\data\\a.png","Config\\image.png"])
      expect(normalizeMedia(mediaReference(input,version)),input).toBeUndefined();
  }
  for (const version of [11,12,13,14]) expect(normalizeMedia(mediaReference("art\\tile.png",version))).toBeUndefined();
});
