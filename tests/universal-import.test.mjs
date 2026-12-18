import {execFile} from "node:child_process";
import {mkdtemp,mkdir,readFile,rm,writeFile} from "node:fs/promises";
import {tmpdir} from "node:os";
import {join} from "node:path";
import {promisify} from "node:util";
import {ClassicLevel} from "classic-level";
import {strToU8,zipSync} from "fflate";
import {afterEach,expect,it,vi} from "vitest";
import {adventure,oldWorld} from "./fixtures/universal.mjs";
import {makeZip,readZip} from "../src/exchange/contract";
import {readImport} from "../src/exchange/offline/convert";
import {mapDocument,planRows,richText} from "../src/exchange/mapping";
import {migrate,prepare} from "../src/exchange/importer";
import {createNative,recordOf} from "../src/exchange/native";
import {creatureMatches,matchActor} from "../src/exchange/matching";
import {emptyPolicy} from "../src/governance/policy";
import {books} from "../src/governance/sources";

const temp=[];
const json=value=>strToU8(JSON.stringify(value));
const run=(...args)=>promisify(execFile)(process.execPath,["tools/convert-world.mjs",...args]);
async function directory(){
  const root=await mkdtemp(join(tmpdir(),"universal-import-"));
  temp.push(root);
  return root;
}
afterEach(async()=>{
  vi.unstubAllGlobals();vi.restoreAllMocks();
  for(const dir of temp.splice(0))await rm(dir,{recursive:true,force:true});
});

it.each(["pf2e","dnd5e","D35E","other-rules"])("imports %s maps and inert references, not foreign rules",async system=>{
  const transfer=await readImport(oldWorld(system));
  const {manifest,rows}=transfer;
  expect(manifest).toMatchObject({sourceSystem:system,system,importMode:"cross-system-adventure",exporter:"1.4.50"});
  expect(JSON.stringify(rows)).not.toContain("SECRET_SENTINEL");
  expect(rows.every(r=>!r.actor && !r.item)).toBe(true);
  const scene=rows.find(r=>r.scene?.gridType===2);
  const choices=new Map([[scene.uuid,{action:"create",square:true}]]);
  const plans=await planRows(manifest.world,rows,choices,system);
  const links=new Map(plans.map(p=>[p.row.uuid,p.dest]));
  const media=new Map(manifest.media.map(m=>[m.path,m.path]));
  const native=p=>mapDocument(p,links,media);
  const one=type=>plans.find(p=>p.type===type);
  const npc=native(one("Actor"));
  expect(npc).toMatchObject({type:"npc",system:{stature:{base:"large"}},flags:{"pf1-reborn":{
    adventureReference:{level:"8",cr:"5",system,summary:"Sings after rain."}}}});
  expect(npc.system).not.toHaveProperty("hp");
  expect(npc.system).not.toHaveProperty("ac");
  expect(npc.prototypeToken.texture.src).toContain("stand.png");
  expect(native(one("Item"))).toMatchObject({type:"feat",system:{enabled:false,contentId:""}});
  expect(one("Archive").row.kind).toBe("Macro");
  const token=native(one("Token"));
  // Converting staggered hex rows to square changes the grid padding, not the map-relative position.
  expect(token).toMatchObject({actorId:one("Actor").id,actorLink:false,x:270,rotation:75,hidden:true,elevation:12,
    sight:{enabled:true,range:30},width:2,height:1});
  expect(token.y).toBeCloseTo(400+240-5*30*Math.sqrt(3));
  expect(token.delta).toBeUndefined();
  const converted=native(plans.find(p=>p.row.uuid===scene.uuid));
  expect(converted.grid).toEqual({type:1,size:60,distance:5,units:"ft"});
  expect(converted.walls[0]).toMatchObject({dir:1,door:1,ds:2,light:0});
  expect(converted.regions[0].behaviors).toBeUndefined();
  expect(converted.folder).toBe(one("Folder").id);
  const original=await planRows(manifest.world,rows,new Map(),system);
  expect(original.filter(p=>p.row.scene).map(p=>native(p).grid.type)).toEqual([2,1,4,0]);
  const pages=native(one("JournalEntry")).pages;
  expect(pages[0].text.content).toContain(`<strong>Visit</strong>`);
  expect(pages[0].text.content).toContain(`@UUID[Scene.${converted._id}]`);
  expect(pages[1].type).toBe("image");
  expect(native(one("RollTable")).results[0].documentUuid).toBe(one("JournalEntry").dest);
  expect(native(one("Playlist")).sounds[0].playing).toBe(false);
  const {hash,...actor}=one("Actor").row;
  await expect(makeZip({...manifest,importMode:"pf1-native"},[],{})).rejects.toThrow();
  await expect(makeZip({...manifest,sourceSystem:"pf1"},[],{})).rejects.toThrow();
  await expect(makeZip(manifest,[{...actor,foreign:{...actor.foreign,system:"pf1"}}],{})).rejects.toThrow("Foreign rule");
});

it("uses a valid manual major override only with matching storage, including direct copying",async()=>{
  const dir=await directory(),source=join(dir,"world"),dest=join(dir,"dest");
  await mkdir(join(source,"data"),{recursive:true});await mkdir(dest);
  await writeFile(join(source,"world.json"),json({id:"fixture",system:"D35E"}));
  await writeFile(join(source,"data/actors.db"),json({_id:"origin",name:"Uncertain"}));
  const args=[source,"-o",join(dir,"result.zip")];
  await expect(run(...args)).rejects.toThrow();
  for(const invalid of ["8","11","15","9.2"]) await expect(run(...args,"--core-version",invalid)).rejects.toThrow();
  const report=await run(...args,"--core-version","9","--copy-media",dest);
  expect(JSON.parse(report.stdout)).toMatchObject({core:"9",sourceSystem:"D35E",records:1});
  const normal=await run(source,"-o",join(dir,"manual.zip"),"--core-version","10");
  expect(JSON.parse(normal.stdout).core).toBe("10");
},20000);

it("reads a real LevelDB Adventure module and resolves each level, token and sound from the module directory",async()=>{
  const dir=await directory(),root=join(dir,"atlas"),output=join(dir,"out.zip"),dest=join(dir,"dest");
  const {content,files}=adventure("dnd5e");
  await mkdir(join(root,"packs"),{recursive:true});await mkdir(dest);
  await writeFile(join(root,"module.json"),json({id:"atlas",relationships:{systems:[{id:"dnd5e"}]},
    compatibility:{verified:"14.360"},packs:[{name:"atlas",path:"packs/atlas",type:"Adventure",system:"dnd5e"}]}));
  for(const [path,bytes] of Object.entries(files)){
    await mkdir(join(root,path.split("/")[0]),{recursive:true});
    await writeFile(join(root,path),bytes);
  }
  content.actors[0].img="modules/atlas/art/portrait.png";
  const db=new ClassicLevel(join(root,"packs/atlas"),{valueEncoding:"json"});
  try {await db.put("!adventures!Map",{_id:"Map",...content});} finally {await db.close();}
  const {stdout}=await run(root,"-o",output,"--copy-media",dest);
  expect(JSON.parse(stdout)).toMatchObject({sourceSystem:"dnd5e",sourceFormat:"adventure-pack",copied:8,unresolvedMedia:0});
  const {rows,manifest}=await readZip(await readFile(output));
  const scene=rows.find(r=>r.scene?.levels);
  expect(scene.scene.levels).toHaveLength(2);
  expect(scene.scene.initialLevel).toBe(scene.scene.levels[1]._id);
  const plan=(await planRows(manifest.world,rows,new Map(),manifest.system)).find(p=>p.row===scene);
  const target=mapDocument(plan,new Map(),new Map(manifest.media.map(m=>[m.path,m.path])));
  expect(target.tiles[0].levels).toEqual([scene.scene.initialLevel]);
  expect(scene.scene.levels.every(l=>l.background.startsWith("pf1-reborn-media/scenes/"))).toBe(true);
  expect(rows.find(r=>r.token).token.level).toBe(scene.scene.levels[1]._id);
  expect(new Set(manifest.media.map(m=>m.path.split("/")[1]))).toEqual(new Set(["actors","items","tokens","audio","journals","scenes"]));
  expect(JSON.stringify(rows)).not.toMatch(/SECRET_SENTINEL|executeScript/);
},15000);

it("skips unselected module systems before opening declared pack paths in direct copy",async()=>{
  const dir=await directory(),root=join(dir,"module"),destination=join(dir,"dest"),out=join(dir,"out.zip");
  await mkdir(join(root,"packs"),{recursive:true});await mkdir(destination);
  await writeFile(join(root,"module.json"),json({id:"assorted",coreVersion:"10.291",
    relationships:{systems:[{id:"pf1"},{id:"dnd5e"}]},packs:[
      {name:"native",type:"Item",path:"packs/local.db",system:"pf1"},
      {name:"ignored",type:"Item",path:"packs/private.db",system:"dnd5e"}]}));
  await writeFile(join(root,"packs/local.db"),json({_id:"Seed",name:"Bean",type:"loot"}));
  await run(root,"-o",out,"--copy-media",destination);
  const t=await readZip(await readFile(out));
  expect(t.manifest.importMode).toBe("pf1-native");
  expect(t.rows.map(r=>r.kind)).toEqual(["Pack","Item"]);
},15000);

it("rejects a conflicting Adventure system before projecting children without system metadata",async()=>{
  const files={"module.json":json({id:"other",coreVersion:"10.291",system:"pf1",
    packs:[{name:"story",type:"Adventure",path:"packs/story.db"}]}),
    "packs/story.db":json({_id:"Story",_stats:{systemId:"dnd5e"},actors:[{_id:"Other",name:"Unmarked"}]})};
  await expect(readImport(zipSync(files))).rejects.toThrow("Mixed adventure");
});

it("checks every declared system list and all nested actor, delta and item sources",async()=>{
  const header={id:"fixture",system:"pf1",coreVersion:"10.291"};
  const load=(meta,key,doc)=>readImport(zipSync({"world.json":json({...header,...meta}),[`data/${key}.db`]:json({_id:"A",...doc})}));
  for (const inconsistent of [{systems:["dnd5e"]},{relationships:{systems:[{id:"pf2e"}]}},
    {systems:["pf1","dnd5e"],relationships:{systems:[{id:"D35E"}]}}])
    await expect(load(inconsistent,"actors",{})).rejects.toThrow("Conflicting system");
  const wrong={_id:"child",_stats:{systemId:"dnd5e"}};
  await expect(load({},"actors",{items:[wrong]})).rejects.toThrow("Mixed");
  for (const key of ["delta","actorData","actorDelta"]) for (const change of [wrong,{items:[wrong]}]) {
    await expect(load({},"scenes",{tokens:[{_id:"T",[key]:change}]})).rejects.toThrow("Mixed");
  }
  const valid=await load({systems:["pf1","dnd5e"],relationships:{systems:[{id:"pf1"}]}},"actors",
    {items:[{_id:"I",type:"loot",_stats:{systemId:"pf1"}}]});
  expect(valid.manifest.importMode).toBe("pf1-native");
});

it("preserves literal tags, public notes and explicitly non-document table results",async()=>{
  const stale={documentCollection:"Actor",documentId:"Bird",range:[1,1]};
  const t=await readImport(zipSync({"world.json":json({id:"case",system:"pf2e",coreVersion:"10"}),
    "data/actors.db":json({_id:"Bird",name:"Bird",system:{details:{biography:{},publicNotes:"On watch"}}}),
    "data/tables.db":json({_id:"Draw",results:[{...stale,type:"text",documentUuid:"Actor.Bird"},
      {...stale,type:0,documentUuid:"Actor.Bird"},{...stale,documentUuid:null}]}),
    "data/journal.db":json({_id:"Book",pages:[{_id:"Case",text:{content:
      "<i>First</i> &lt;b&gt; @UUID[Actor.Bird]{&lt;code&gt;} &amp; text"}}]})}));
  expect(t.rows.find(r=>r.foreign).foreign.summary).toBe("On watch");
  const table=t.rows.find(r=>r.results);
  expect(table.links).toEqual([]);
  expect(table.results.every(r=>!r.ref)).toBe(true);
  const page=t.rows.find(r=>r.pages).pages[0];
  const links=new Map([["Actor.Bird","Actor.local"]]);
  const html=richText(page.text,links,new Map(),page.formatted);
  expect(html).toContain("<i>First</i> &lt;b&gt; @UUID[Actor.local]{&lt;code&gt;} &amp; text");
  expect(richText("<b>text</b>",links,new Map())).toBe("<p>&lt;b&gt;text&lt;/b&gt;</p>");
  expect(richText("<b>unpaired",links,new Map(),true)).not.toContain("<b>");
});

function session(){
  const user={id:"gm",active:true,isGM:true},policy=emptyPolicy();
  const local={id:"MatchWorld000001",uuid:"Actor.MatchWorld000001",type:"npc",name:"蓝雀（Blue-Finch）",system:{},
    visible:true,testUserPermission:()=>true,prototypeToken:{width:1,height:1,texture:{src:"art/basic.png"}},
    getFlag:()=>undefined,items:[],toObject:()=>({system:{hp:{max:42}},items:[]})};
  const entry={...local,system:{},id:"MatchInPack00001",uuid:"Compendium.world.birds.Actor.MatchInPack00001"};
  const pack={collection:"world.birds",documentName:"Actor",visible:true,testUserPermission:()=>true,
    getIndex:async()=>[{_id:entry.id,type:"npc",name:entry.name}],getDocument:async()=>entry,index:new Set([entry.id])};
  const items=new Map([[local.uuid,local]]);
  const actors=Object.assign([local],{get:id=>items.get(`Actor.${id}`)});
  const packs=Object.assign([pack],{get:key=>key===pack.collection?pack:undefined});
  vi.stubGlobal("game",{user,users:new Map([[user.id,user]]),socket:{connected:true},actors,packs,
    settings:{settings:new Set(["pf1-reborn.governance"]),get:(_,k)=>k==="governance"?policy:user.id},i18n:{lang:"cn"}});
  vi.stubGlobal("foundry",{utils:{fromUuid:async key=>items.get(key)}});
  const create=vi.fn(async data=>{
    const uuid=`Actor.${data._id}`;
    const doc={uuid,id:data._id,documentName:"Actor",toObject:()=>structuredClone(data),
      getFlag:(s,k)=>data.flags[s][k],setFlag:async(s,k,v)=>{data.flags[s][k]=v;},delete:async()=>items.delete(uuid)};
    items.set(uuid,doc);return doc;
  });
  vi.stubGlobal("CONFIG",{Actor:{documentClass:{create}}});
  return {local,entry,pack,policy,create,items};
}
const simple=()=>readImport(zipSync({"world.json":json({id:"test",system:"pf2e",coreVersion:"10.291"}),
  "data/actors.db":json({_id:"Blue",name:"Blue Finch",type:"npc",system:{attributes:{hp:{max:999}}}})}));
const options={confirmAdventure:true,secret:"",limit:10,stop:()=>false,progress:()=>{},media:false};
it("keeps template inventory and receipt unchanged across matching, partial and repeated imports",async()=>{
  const {entry,items}=session();
  entry.toObject=()=>({system:{hp:{value:12,max:20}},items:[{_id:"NativeItem000001",system:{}}]});
  const transfer=await readImport(zipSync({"world.json":json({id:"nested",system:"pf2e",coreVersion:"10"}),
    "data/actors.db":json({_id:"Bird",name:"Blue Finch",items:[{_id:"Other",type:"feat",name:"Other",img:"art/skipped.png"}]})}));
  const actor=transfer.rows.find(r=>r.foreign),child=transfer.rows.find(r=>r.foreignItem);
  const plan=choice=>prepare(transfer,new Map([[actor.uuid,choice]]),new Map());
  const match={action:"create",template:entry.uuid};
  const first=await migrate(transfer,await plan(match),options);
  expect(first.created).toBe(1);
  const doc=items.get(first.entries.find(e=>e.source===actor.uuid).target);
  const before=doc.toObject(),receipt=recordOf(doc);
  doc.createEmbeddedDocuments=vi.fn();
  const partial=await plan({action:"skip"});
  expect(partial.links.has(child.uuid)).toBe(false);
  const second=await migrate(transfer,partial,options);
  expect(second).toMatchObject({created:0,media:[]});
  expect(second.entries.find(e=>e.source===child.uuid).status).toBe("review");
  await expect(createNative(partial.plans.find(p=>p.row===child),{})).rejects.toThrow("拒绝附加");
  const third=await migrate(transfer,await plan(match),options);
  expect(third.created).toBe(0);
  expect(third.entries.find(e=>e.source===actor.uuid).reason).toBe("已导入");
  expect(doc.createEmbeddedDocuments).not.toHaveBeenCalled();
  expect(doc.toObject()).toEqual(before);
  expect(recordOf(doc)).toBe(receipt);
});
it("binds the review to the original source and requires literal confirmation",async()=>{
  const {create}=session(),t=await simple();
  const plan=await prepare(t,new Map(),new Map());
  for (const patch of [{recordsHash:"1".repeat(64)},{importMode:"pf1-native"},{world:"replacement"},{system:"pf1"}]) {
    await expect(migrate({...t,manifest:{...t.manifest,...patch}},plan,options)).rejects.toThrow("changed after preview");
  }
  await expect(migrate(t,plan,{...options,confirmAdventure:"true"})).rejects.toThrow("Confirm");
  expect(create).not.toHaveBeenCalled();
});
it("ignores descriptive suffixes, skips empty searches and recovers from a broken pack",async()=>{
  const {pack,entry,local}=session();
  vi.stubGlobal("ui",{notifications:{warn:vi.fn()}});
  vi.spyOn(console,"warn").mockImplementation(()=>{});
  const broken={...pack,collection:"world.invalid",getIndex:vi.fn(async()=>{throw new Error("offline");})};
  game.packs.unshift(broken);
  game.packs.get=k=>game.packs.find(p=>p.collection===k);
  expect((await creatureMatches([])).size).toBe(0);
  expect(broken.getIndex).not.toHaveBeenCalled();
  pack.getIndex=async()=>[{_id:"skip",type:"npc",name:undefined},{_id:entry.id,type:"npc",name:entry.name}];
  local.name="Falcon (Elite)";
  const hits=await creatureMatches(["Wolf (Elite)","Blue Finch","蓝雀"]);
  expect(hits.get("Wolf (Elite)")).toEqual([]);
  expect(hits.get("Blue Finch")[0].uuid).toBe(entry.uuid);
  expect(hits.get("蓝雀")[0].uuid).toBe(entry.uuid);
  local.name="鹰（Elite）";
  expect((await creatureMatches(["狼（Elite）"])).get("狼（Elite）")).toEqual([]);
  local.name="Wolf (Elite/Scout) | 雪狼";
  const parenthetical=await creatureMatches(["Elite","Scout","Wolf","雪狼"]);
  expect(parenthetical.get("Elite")).toEqual([]);
  expect(parenthetical.get("Scout")).toEqual([]);
  expect(parenthetical.get("Wolf")[0].uuid).toBe(local.uuid);
  expect(parenthetical.get("雪狼")[0].uuid).toBe(local.uuid);
  local.name="Falcon (Elite)";
  pack.getDocument=async()=>{throw new Error("document unavailable");};
  expect((await creatureMatches(["Blue Finch","Falcon"])).get("Falcon")[0].uuid).toBe(local.uuid);
  expect(ui.notifications.warn).toHaveBeenCalled();
  broken.getIndex=async()=>{game.user.isGM=false;throw new Error("revoked");};
  await expect(creatureMatches(["Blue Finch"])).rejects.toThrow("Unavailable");
});
it("filters unreadable or banned NPCs in both candidate sources and rechecks after selection",async()=>{
  const {local,entry,pack,policy}=session();
  const find=async()=>[...(await creatureMatches(["blue finch"])).get("blue finch")].map(c=>c.uuid);
  expect(await find()).toEqual([local.uuid,entry.uuid]);
  local.system.creature={contentId:"fixture",sourceBook:books[0]};
  policy.disabledBooks.push("crb");
  expect(await find()).toEqual([entry.uuid]);
  pack.visible=false;
  expect(await find()).toEqual([]);
  pack.visible=true;entry.testUserPermission=()=>false;
  expect(await find()).toEqual([]);
  policy.disabledBooks=[];policy.bans.push({kind:"content",id:"fixture",reason:"House rule"});
  await expect(matchActor(local.uuid)).rejects.toThrow("Blocked");
  game.user={id:"pc",isGM:false};
  await expect(creatureMatches(["Blue Finch"])).rejects.toThrow();
});
it("keeps a bilingual alias separate from subsequent rank and slash-delimited descriptors",async()=>{
  const {local,pack}=session();
  pack.visible=false;
  for(const [name,alias] of [["蓝雀 (Blue Finch) (Elite)","Blue Finch"],["Wolf（雪狼） (Elite/Scout)","雪狼"]]) {
    local.name=name;
    const hits=await creatureMatches([alias,"Elite","Scout","Blue Finch Elite"]);
    expect(hits.get(alias).map(r=>r.uuid)).toEqual([local.uuid]);
    for(const other of ["Elite","Scout","Blue Finch Elite"]) expect(hits.get(other)).toEqual([]);
  }
});
it("requires explicit GM confirmation and treats an existing world match as read-only",async()=>{
  const {local,create}=session(),t=await simple();
  const p=await prepare(t,new Map([[t.rows[0].uuid,{action:"use",target:local.uuid}]]),new Map());
  await expect(migrate(t,p,{...options,confirmAdventure:false})).rejects.toThrow("Confirm");
  const result=await migrate(t,p,options);
  expect(result.entries[0]).toMatchObject({target:local.uuid,status:"review"});
  expect(create).not.toHaveBeenCalled();
  local.visible=false;
  vi.spyOn(console,"error").mockImplementation(()=>{});
  expect((await migrate(t,p,options)).entries[0].status).toBe("failed");
  game.user={id:"pc",isGM:false};
  await expect(migrate(t,p,options)).rejects.toThrow();
});
it("marks the token for review when its actor was deliberately excluded, but never redirects it",async()=>{
  const {items,create}=session();
  const t=await readImport(oldWorld());
  const choices=new Map(t.rows.map(r=>[r.uuid,{action:r.kind==="Token"?"create":"skip"}]));
  const scene=t.rows.find(r=>r.scene?.gridType===2);
  const p=(await planRows(t.manifest.world,t.rows,choices,t.manifest.system)).find(p=>p.row===scene);
  items.set(p.dest,{getFlag:(_,key)=>key==="source"?p.id:{hash:"saved"}});
  const plan=await prepare(t,choices,new Map());
  const result=await migrate(t,plan,options);
  expect(result.entries.filter(e=>e.kind==="Token").map(e=>e.status)).toEqual(["review","review"]);
  expect(create).not.toHaveBeenCalled();
  await expect(prepare(t,choices,new Map([[t.rows.find(r=>r.token).token.actor,"Actor.MatchWorld000001"]]))).rejects.toThrow("Protected");
});
it("loads a cold index and uses only the selected pack artwork and audit description",async()=>{
  const {pack,entry,create}=session(),t=await simple();
  pack.index.clear();
  pack.getIndex=vi.fn(async()=>{pack.index.add(entry.id);return [{_id:entry.id,type:"npc",name:entry.name}];});
  const row=t.rows[0];
  row.img="discarded/unused.png";
  const plan=await prepare(t,new Map([[row.uuid,{action:"create",template:entry.uuid}]]),new Map());
  const result=await migrate(t,plan,options);
  expect(pack.getIndex).toHaveBeenCalledOnce();
  expect(result.media).toEqual([]);
  expect(result.entries[0].notes.join()).not.toContain("占位卡");
  expect(result.entries[0].notes.join()).toContain("合集原型");
  expect(create.mock.calls[0][0].prototypeToken.texture.src).toBe("art/basic.png");
});
it.each([false,true])("reimports without duplicates and compensates only the current write (pack=%s)",async copy=>{
  const {entry,create,items}=session(),t=await simple();
  const run=async()=>migrate(t,await prepare(t,new Map([[t.rows[0].uuid,{action:"create",...(copy&&{template:entry.uuid})}]]),new Map()),options);
  const make=create.getMockImplementation();
  create.mockImplementationOnce(async data=>{
    const doc=await make(data);
    doc.setFlag=async()=>{throw Error("Interrupted");};return doc;
  });
  vi.spyOn(console,"error").mockImplementation(()=>{});
  expect((await run()).entries[0].status).toBe("failed");
  expect(items.size).toBe(1);
  expect((await run()).created).toBe(1);
  expect(create.mock.calls[1][0].system.hp?.max).toBe(copy?42:undefined);
  expect((await run()).created).toBe(0);
  expect(create).toHaveBeenCalledTimes(2);
});
it("keeps missing-prototype map tokens via a new inert NPC and scopes target IDs to the source system",async()=>{
  const make=system=>readImport(zipSync({"world.json":json({id:"same",system,coreVersion:"9.280"}),
    "data/scenes.db":json({_id:"Scene",name:"Camp",grid:55,width:400,height:300,gridType:0,
      tokens:[{_id:"Tok",x:10,y:50,name:"Missing",actorId:"Unknown"}]})}));
  const ids=[];
  for (const system of ["pf2e","dnd5e"]) {
    const t=await make(system);
    const p=await planRows(t.manifest.world,t.rows,new Map(),system);
    const actor=p.find(x=>x.row.foreign);
    ids.push(actor.id);
    const token=mapDocument(p.find(x=>x.row.token),new Map(p.map(a=>[a.row.uuid,a.dest])),new Map());
    expect(token).toMatchObject({actorId:actor.id,x:10,y:50});
  }
  expect(ids[0]).not.toBe(ids[1]);
});
