import { afterEach, expect, it, vi } from "vitest";
import { execFile } from "node:child_process";
import { promisify } from "node:util";
import { mkdtemp, mkdir, readFile, readdir, rm, symlink, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { zipSync, strToU8 } from "fflate";
import { ClassicLevel } from "classic-level";
import { training, trainingZip } from "./fixtures/offline-world.mjs";
import { actorData } from "../src/exchange/offline/fields";
import { readImport, convertSource } from "../src/exchange/offline/convert";
import { makeZip, readZip } from "../src/exchange/contract";
import { buildHealthHint, checkTokenHealth, differences, HealthInputError, manualHealth, mapDocument, planRows } from "../src/exchange/mapping";
import { actual } from "../src/exchange/native";
import { decodeZip, encodeZip } from "../src/exchange/zip";
import { migrate, prepare } from "../src/exchange/importer";
import { readLevel } from "../tools/world-level.mjs";

const temp=[];
async function sandbox() {
  const dir=await mkdtemp(join(tmpdir(),"p9-original-"));
  temp.push(dir);
  return dir;
}
afterEach(async()=>{
  vi.unstubAllGlobals();vi.restoreAllMocks();
  for(const dir of temp.splice(0)) await rm(dir,{recursive:true,force:true});
});
const json=data=>strToU8(JSON.stringify(data));
const run=(...args)=>promisify(execFile)(process.execPath,["tools/convert-world.mjs",...args]);

async function tokenPlan(delta,gen=10,review) {
  const {header,actors,scenes}=training(gen),key=gen===9?"data":"system";
  actors[0][key].attributes.hp={value:0,max:0,offset:-5};
  const token=scenes[0].tokens[0];
  token[gen===9?"actorData":"delta"]={[key]:{attributes:{hp:delta}}};
  const t=await readImport(zipSync({"world.json":json(header),"data/actors.db":json(actors[0]),"data/scenes.db":json(scenes[0])}));
  const choices=new Map([[`Actor.${actors[0]._id}`,{action:"fixed",health:{value:30,max:30}}]]);
  if (review) choices.set(t.rows.find(r=>r.kind==="Token").uuid,{action:"create",health:review});
  const plans=await planRows(t.manifest.world,t.rows,choices);
  const links=new Map(plans.map(p=>[p.row.uuid,p.dest]));
  const plan=plans.find(p=>p.type==="Token");
  return {plan,links,t,actor:mapDocument(plans.find(p=>p.type==="Actor"),links,new Map())};
}
it.each([
  [9,{value:1}],[10,{max:1}],[10,{value:0}],[9,{max:42}],[10,{temp:0}],[10,{value:-2,temp:4}]
])("keeps explicit v%i HP fields %j separate from inherited defaults",async(gen,delta)=>{
  const {plan,links,t,actor}=await tokenPlan(delta,gen);
  expect(t.manifest.exporter).toBe("1.5.15");
  expect(actor.system.hp).toMatchObject({value:30,max:30});
  expect(mapDocument(plan,links,new Map()).delta.system.hp).toEqual(delta);
  if(!("value" in delta))expect(plan.row.actor.stats.hp).toBeNull();
});
it("applies a GM-approved token pair last while keeping explicit temporary HP",async()=>{
  const {plan,links}=await tokenPlan({value:1,temp:4},10,{value:8,max:16});
  expect(mapDocument(plan,links,new Map()).delta.system.hp).toEqual({value:8,max:16,temp:4});
});
it("does not turn a complete unprepared HP block into a zero override",async()=>{
  const {plan,links}=await tokenPlan({value:0,max:0,offset:-5});
  expect(plan.row.actor.stats.hp).toBeNull();
  expect(mapDocument(plan,links,new Map()).delta).toBeUndefined();
  const known=await tokenPlan({value:0,max:25,offset:-5});
  expect(mapDocument(known.plan,known.links,new Map()).delta.system.hp).toEqual({value:0,max:25});
});
it("reads the explicit HP path even when the prototype uses the other legacy shape",async()=>{
  const {header,actors,scenes}=training(10);
  scenes[0].tokens[0].delta={system:{hp:{value:1,temp:0}}};
  const t=await readImport(zipSync({"world.json":json(header),"data/actors.db":json(actors[0]),"data/scenes.db":json(scenes[0])}));
  const plans=await planRows(t.manifest.world,t.rows,new Map());
  const token=plans.find(p=>p.type==="Token");
  expect(token.row.actor.stats).toMatchObject({hp:1,temp:0,max:32});
  expect(mapDocument(token,new Map(plans.map(p=>[p.row.uuid,p.dest])),new Map()).delta.system.hp).toEqual({value:1,temp:0});
});
function oldHeader({sourceSystem,importMode,...head}) {return head;}
function preVisualRows(rows) {
  return rows.map(({hash,...row})=>{
    const r=structuredClone(row);
    delete r.core;
    if(r.actor) {delete r.actor.prototype;delete r.actor.stats.cmb;delete r.actor.hd;delete r.actor.skills;}
    if(r.item) delete r.item.legacy;
    if(r.token) {delete r.token.texture;delete r.token.overrides;}
    if(r.scene) for(const key of ["navigation","shiftX","shiftY","textures","foreground","tiles","sceneX","sceneY","offsetX","offsetY"]) delete r.scene[key];
    return r;
  });
}
it("reads 0.21.0 records without a presence mask, comparing raw values instead of synthetic defaults",async()=>{
  const {t}=await tokenPlan({max:24});
  const data=preVisualRows(t.rows);
  const token=data.find(r=>r.actor && r.token);
  delete token.token.hpFields;
  token.actor.stats.hp=0;
  const old=await readZip(await makeZip({...oldHeader(t.manifest),exporter:"0.21.0"},data,{}));
  const plans=await planRows(old.manifest.world,old.rows,new Map());
  const links=new Map(plans.map(p=>[p.row.uuid,p.dest]));
  expect(mapDocument(plans.find(p=>p.type==="Token"),links,new Map()).delta.system.hp).toEqual({max:24});
});
it.each(["0.21.1","0.21.2","1.2.2","1.2.3","1.2.4"])("keeps %s token field provenance when reading an offline archive",async exporter=>{
  const {t}=await tokenPlan({value:1});
  const data=preVisualRows(t.rows);
  const prior=await readZip(await makeZip({...oldHeader(t.manifest),exporter},data,{}));
  expect(prior.rows.find(r=>r.kind==="Token").token.hpFields).toEqual(["value"]);
  await expect(makeZip({...oldHeader(t.manifest),exporter:"0.21.0"},data,{})).rejects.toThrow("provenance");
});
it("gates every new visual field by exporter version on both write and read",async()=>{
  const {manifest,rows}=await readImport(trainingZip(10));
  const legacy=preVisualRows(rows);
  const actor=legacy.find(r=>r.kind==="Actor"),scene=legacy.find(r=>r.kind==="Scene"),token=legacy.find(r=>r.kind==="Token");
  delete actor.actor.offline;
  delete scene.scene.wallData;
  delete scene.scene.lights;
  delete token.actor;
  delete token.token.hpFields;
  const transform={scaleX:1,scaleY:1};
  const visuals=[{...actor,actor:{...actor.actor,prototype:{width:1,height:1,texture:transform}}},
    {...token,token:{...token.token,texture:transform}},
    ...Object.entries({navigation:false,shiftX:0,shiftY:0,textures:transform,foreground:"",tiles:[]})
      .map(([key,value])=>({...scene,scene:{...scene.scene,[key]:value}}))];
  for(const [head,old] of [
    [{...manifest,sourceFormat:"v13-exporter",core:"13.351",systemVersion:"11.11"},["0.7.0","1.0.0"]],
    [manifest,["0.21.0","0.21.1","0.21.2"]]
  ]) {
    for(const visual of visuals) {
      for(const exporter of ["1.2.2","1.2.3","1.2.4"]) {
        const archive=await makeZip({...oldHeader(head),media:[],exporter},[visual],{});
        expect((await readZip(archive)).rows[0]).toMatchObject(visual);
      }
      const files=await decodeZip(await makeZip({...oldHeader(head),media:[],exporter:"1.2.4"},[visual],{}));
      const header=JSON.parse(new TextDecoder().decode(files["manifest.json"]));
      for(const exporter of old) {
        const older={...header,exporter};
        await expect(makeZip(older,[visual],{})).rejects.toThrow("Visual fields");
        await expect(readZip(await encodeZip({...files,"manifest.json":json(older)}))).rejects.toThrow("Visual fields");
      }
    }
  }
});
it.each(["wallData","lights","actor.offline"])("rejects even a correctly hashed %s field in a legacy source",async field=>{
  const {manifest,rows}=await readImport(trainingZip(9));
  const {hash,core,...record}=rows.find(r=>r.kind===(field==="actor.offline"?"Actor":"Scene"));
  if(record.scene)delete record.scene[field==="lights"?"wallData":"lights"];
  const files=await decodeZip(await makeZip({...manifest,media:[]},[record],{}));
  const head=JSON.parse(new TextDecoder().decode(files["manifest.json"]));
  for(const sourceFormat of [undefined,"v13-exporter"]){
    const older={...oldHeader(head),sourceFormat,core:"13.351",systemVersion:"11.11",exporter:"1.0.0"};
    await expect(makeZip(older,[record],{})).rejects.toThrow("Offline fields");
    await expect(readZip(await encodeZip({...files,"manifest.json":json(older)}))).rejects.toThrow("Offline fields");
  }
  for(const exporter of ["0.7.0","1.0.0"])
    await expect(readZip(await encodeZip({...files,"manifest.json":json({...head,exporter})}))).rejects.toThrow("Invalid source");
});
it.each([
  ["build",null,true],["use","build",true],["use","bond",true],["use",null,false],["fixed",null,false]
])("checks %s prototype (local derivation: %s) both before approval and when mapping token HP",async(action,derived,blocked)=>{
  const {t}=await tokenPlan({value:1,temp:4});
  const actor=t.rows.find(r=>r.kind==="Actor"),token=t.rows.find(r=>r.actor && r.kind==="Token");
  const local={id:"localActor000001",system:{build:derived==="build"?{version:1}:null,bond:derived==="bond"?{rank:4}:null}};
  vi.stubGlobal("game",{actors:new Map([[local.id,local]])});
  const choices=new Map([[actor.uuid,action==="use"?{action,target:`Actor.${local.id}`}:{action}],
    [token.uuid,{action:"create",health:{value:9,max:16}}]]);
  const plans=await planRows(t.manifest.world,[...t.rows].reverse(),choices);
  const plan=plans.find(p=>p.row.uuid===token.uuid),links=new Map(plans.map(p=>[p.row.uuid,p.dest]));
  const apply=()=>mapDocument(plan,links,new Map());
  if (blocked) {
    expect(()=>checkTokenHealth(plan,links)).toThrow(HealthInputError);
    expect(apply).toThrow(buildHealthHint);
    expect(plan.notes.join("")).not.toContain("独立棋子按 GM");
    delete plan.mapping.health;
    expect(()=>checkTokenHealth(plan,links)).not.toThrow();
    expect(apply().delta.system.hp).toEqual({value:1,temp:4});
  } else {
    expect(()=>checkTokenHealth(plan,links)).not.toThrow();
    expect(apply().delta.system.hp).toEqual({value:9,max:16,temp:4});
    if(action==="use") {
      local.system.build={version:1};
      expect(apply).toThrow(HealthInputError);
    }
  }
});
it("rejects partial health and refuses to promise a user-set maximum for build mode",async()=>{
  for (const [value,max] of [["","16"],[5,null],[undefined,12],["0",""],["2",0]])
    expect(()=>manualHealth("fixed",value,max)).toThrow("成对");
  expect(manualHealth("fixed","0","12")).toEqual({value:0,max:12});
  expect(manualHealth("build","","")).toBeUndefined();
  expect(()=>manualHealth("build",5,12)).toThrow("职业重算");
  const {plan}=await tokenPlan({value:1});
  const p={row:{kind:"Actor",actor:plan.origin},mapping:{action:"build",health:{value:5,max:12}},notes:[]};
  expect(()=>mapDocument(p,new Map(),new Map())).toThrow("职业重算");
  expect(p.notes.join("")).not.toContain("按 GM");
});
it.each([[0,0],[3,3],[null,null],[51,null]])("checks the fixed actor's actual BAB with source %s",async(bab,expected)=>{
  const {header,actors}=training(10);
  actors[0].system.attributes.bab={total:bab};
  const t=await readImport(zipSync({"world.json":json(header),"data/actors.db":json(actors[0])}));
  const plans=await planRows(t.manifest.world,t.rows,new Map()),plan=plans.find(p=>p.type==="Actor");
  const data=mapDocument(plan,new Map(),new Map());
  const doc={documentName:"Actor",id:data._id,uuid:plan.dest,getFlag:()=>null,
    system:{spellSlots:{},loadout:{bab:0},...data.system}};
  vi.stubGlobal("game",{actors:new Map([[doc.id,doc]])});
  const result=actual(doc,plan);
  expect(result.bab).toBe(expected);
  expect(differences(plan.row.actor.stats,result,"fixed").values.find(v=>v.field==="bab").target).toBe(expected);
  if (expected!==null) {
    doc.system.loadout.bab=7;
    expect(actual(doc,plan).bab).toBe(7);
  }
});
it.each([undefined,0,6])("checks independent token BAB after inheritance or an override of %s",async override=>{
  const {header,actors,scenes}=training(10);
  if(override!==undefined)scenes[0].tokens[0].delta.system.attributes.bab={total:override};
  const t=await readImport(zipSync({"world.json":json(header),"data/actors.db":json(actors[0]),"data/scenes.db":json(scenes[0])}));
  const plans=await planRows(t.manifest.world,t.rows,new Map()),links=new Map(plans.map(p=>[p.row.uuid,p.dest]));
  const actor=mapDocument(plans.find(p=>p.type==="Actor"),links,new Map());
  const plan=plans.find(p=>p.type==="Token"),token=mapDocument(plan,links,new Map());
  const system={...actor.system,spellSlots:{},loadout:{...actor.system.loadout,...token.delta.system.loadout}};
  const target=actual({documentName:"Token",getFlag:()=>null,actor:{system}},plan);
  expect(target.bab).toBe(override??3);
  expect(differences(plan.row.actor.stats,target,"create").values.find(v=>v.field==="bab").reason).toBe("一致");
});
it("warns on lost token overrides and reads legacy electric immunity, resistance and object dice",async()=>{
  const {header,actors,scenes}=training(10);
  scenes[0].tokens[0].actorId="missing";
  actors[0].system.traits={eres:{value:{electric:10}},di:{value:["electric"]}};
  actors[0].items.push({_id:"hit",type:"attack",system:{actions:[{damage:{parts:[{formula:"2d6+3"},["1d4","fire"]]}}]}});
  const {rows}=await readImport(zipSync({"world.json":json(header),"data/actors.db":json(actors[0]),"data/scenes.db":json(scenes[0])}));
  expect(rows.find(r=>r.kind==="Token").notes.join("")).toContain("独立差异未恢复");
  expect(rows.find(r=>r.kind==="Actor").actor.offline.energy.electricity).toEqual({resistance:10,immune:true});
  expect(rows.find(r=>r.subtype==="attack").notes.join("")).toContain("2d6+3, 1d4");
});
it.each(["__proto__","prototype","constructor"])("rejects disallowed nested NeDB key %s",async key=>{
  const {header}=training(9);
  const data={_id:"A",data:{items:[{[key]:{field:1}}]}};
  await expect(readImport(zipSync({"world.json":json(header),"data/actors.db":json(data)}))).rejects.toThrow("Invalid JSON");
});
it.each(["0.7.0","1.0.0"])("keeps legacy v1 exporter %s strict and readable",async exporter=>{
  const header={format:"pf1-reborn",world:"old",core:"13.351",version:1,system:"pf1",systemVersion:"11.11",
    groups:[],whispers:false,modules:[],media:[],created:"now",exporter};
  for(const sourceFormat of [undefined,"v13-exporter"]) {
    const t=await readImport(await makeZip({...header,sourceFormat},[],{}));
    expect(t.manifest).toMatchObject(header);
  }
  await expect(makeZip({...header,core:"11.315"},[],{})).rejects.toThrow();
  await expect(makeZip({...header,sourceFormat:"offline-world",core:"14.360"},[],{})).rejects.toThrow();
  await expect(makeZip({...header,sourceFormat:"nedb-world",core:"9.280",whispers:true},[],{})).rejects.toThrow();
});

it.each([9,10])("converts a v%i NeDB ZIP into mapped native data without executing content",async gen=>{
  const input=trainingZip(gen),t=await readImport(input);
  expect(t.manifest).toMatchObject({sourceFormat:"nedb-world",systemVersion:training(gen).header.systemVersion});
  expect(t.manifest.media).toHaveLength(1);
  const media=new Map([[t.manifest.media[0].path,"restored/map.png"]]);
  const plans=await planRows(t.manifest.world,t.rows,new Map());
  const links=new Map(plans.map(p=>[p.row.uuid,p.dest]));
  const find=k=>plans.find(p=>p.type===k);
  const native=k=>mapDocument(find(k),links,media);
  const actor=native("Actor");
  expect(actor).toMatchObject({type:"npc",img:"restored/map.png",prototypeToken:{texture:{src:"restored/map.png"}},
    system:{hp:{value:28,max:32,temp:2},ac:16,defenses:{touch:12,flat:14,maneuver:17},battle:{sr:11,fort:5,ref:3,will:2},
      npcScores:{str:14,cha:9},attack:{base:10,cmb:5},damage:{count:1,faces:6,flat:3},speed:25,initiative:4,
      dr:2,energy:{acid:{immune:true},fire:{resistance:5}},wallet:{pp:1,gp:2,sp:3,cp:4}}});
  expect(find("Actor").row.actor.stats.slots[0]).toMatchObject({cl:3,level:1,min:1,max:2});
  expect(native("Token")).toMatchObject({actorId:actor._id,actorLink:false});
  expect(native("Token").delta.system).toEqual({hp:{value:19}});
  expect(native("Scene")).toMatchObject({active:false,navigation:false,grid:{size:100,distance:5},walls:[{c:[500,500,500,900],move:20,sight:10}],
    lights:[{config:{dim:20,bright:10,color:"#ffdca0"}}],levels:[{background:{src:"restored/map.png"}}]});
  const journal=native("JournalEntry");
  expect(journal.pages).toHaveLength(gen===9?1:2);
  expect(journal.pages[0].text.content).toContain(`@UUID[Actor.${actor._id}]`);
  expect(journal.pages[0].text.content).toContain("restored/map.png");
  expect(JSON.stringify(t.rows)).not.toMatch(/not_for_execution|discard_this|hidden_note/);
  expect(plans.filter(p=>p.type==="Archive")).toHaveLength(3);
  expect(plans.filter(p=>p.parent?.type==="Actor")).toHaveLength(3);
  expect((await readImport(input)).rows.map(r=>r.hash)).toEqual(t.rows.map(r=>r.hash));
});

it("preserves absent derived HP and stored offset distinctly and allows a GM repair",async()=>{
  const notes=[];
  const actor=actorData({data:{attributes:{hp:{value:0,max:0,offset:-7}}}},notes);
  expect(actor.stats).toMatchObject({hp:null,max:null,ac:null,init:null,wealth:null});
  expect(actor.offline).toMatchObject({value:0,max:0,offset:-7,attack:null,damage:null});
  expect(notes.join(" ")).toContain("偏移");
  const p={row:{kind:"Actor",subtype:"npc",name:"Stage",actor},type:"Actor",id:"id",mapping:{action:"fixed"},notes};
  expect(mapDocument(p,new Map(),new Map()).flags["pf1-reborn"].offlineReview).toBe("hp");
  p.mapping.health={value:7,max:14};
  const out=mapDocument(p,new Map(),new Map());
  expect(out.system.hp).toMatchObject({value:7,max:14});
  expect(out.system.rulings).toBeUndefined();
  expect(out.flags["pf1-reborn"].offlineReview).toBe("stats");
});

it("leaves empty delta shells inherited and maps only actual actorDelta differences",async()=>{
  const {header,actors,scenes}=training(10);
  const [first,second]=scenes[0].tokens;
  delete first.delta;
  first.actorDelta={system:{attributes:{hp:{value:7}}}};
  second.delta={_id:"token",system:{},items:[],effects:[{_id:"check"}]};
  const t=await readImport(zipSync({"world.json":json(header),"data/actors.db":json(actors[0]),"data/scenes.db":json(scenes[0])}));
  const source=t.rows.find(r=>r.kind==="Actor");
  const plans=await planRows(t.manifest.world,t.rows,new Map([[source.uuid,{action:"fixed",health:{value:24,max:36}}]]));
  const links=new Map(plans.map(p=>[p.row.uuid,p.dest]));
  const [a,b]=plans.filter(p=>p.type==="Token");
  expect(mapDocument(a,links,new Map()).delta.system).toEqual({hp:{value:7}});
  expect(b.row.actor).toBeUndefined();
  expect(b.notes.join("")).toContain("独立效果");
  expect(mapDocument(b,links,new Map()).delta).toBeUndefined();
});
it("does not report or write placeholder HP on a defense-only token inheriting a repaired prototype",async()=>{
  const {header,actors,scenes}=training(10);
  actors[0].system.attributes.hp={value:0,max:0,offset:-5};
  scenes[0].tokens[0].delta={system:{attributes:{ac:{normal:{total:19}}}}};
  const t=await readImport(zipSync({"world.json":json(header),"data/actors.db":json(actors[0]),"data/scenes.db":json(scenes[0])}));
  const plans=await planRows(t.manifest.world,t.rows,new Map([[`Actor.${actors[0]._id}`,{action:"fixed",health:{value:21,max:26}}]]));
  const p=plans.find(p=>p.type==="Token");
  expect(mapDocument(p,new Map(plans.map(p=>[p.row.uuid,p.dest])),new Map()).delta.system).toEqual({ac:19});
  expect(p.notes.join("")).not.toContain("占位");
});
it("never substitutes a local file for another package’s matching relative path",async()=>{
  const header={...training(9).header,id:"world-1"};
  const images=["worlds/world-1/a.png","worlds/other/a.png","modules/world-1/a.png","modules/other/a.png"];
  const items=images.map((img,i)=>({_id:`i${i}`,img,name:"Sample",type:"loot"}));
  const archive=zipSync({"world.json":json(header),"a.png":Uint8Array.of(137,80,78,71,13,10,26,10),
    "data/items.db":strToU8(items.map(i=>JSON.stringify(i)).join("\n"))});
  const t=await readImport(archive);
  expect(t.manifest.media.filter(m=>m.included).map(m=>m.path)).toEqual(["pf1-offline/src-world-1/a.png"]);
  expect(t.rows.slice(1).some(r=>r.img===t.rows[0].img)).toBe(false);
});
it("retains only active spellbooks and distinguishes literal SR from a dynamic expression",()=>{
  const attributes={spells:{spellbooks:{primary:{spells:{spell0:{max:0,value:0},spell1:{}}}}},sr:{total:0,formula:"16"}};
  const literal=actorData({system:{attributes}},[]);
  expect(literal.stats.slots).toEqual([]);
  expect(literal.offline.sr).toBe(16);
  attributes.sr.formula="11 + @attributes.hd.total";
  const notes=[];
  expect(actorData({system:{attributes}},notes).offline.sr).toBeNull();
  expect(notes.join("")).toContain("SR");
});
it("resolves v9 document, v10 pack and PF1 spell result links without guessing an unknown pack",async()=>{
  const {header}=training(9);
  header.packs=[{name:"bag",path:"packs/bag.db",entity:"Item"}];
  const results=[{collection:"Actor",resultId:"A"},{documentCollection:"world.bag",documentId:"B"},
    {documentCollection:"pf1.spells",documentId:"S"},{collection:"outside.collection",resultId:"C"}];
  const t=await readImport(zipSync({"world.json":json(header),"data/tables.db":json({_id:"T",results}),
    "packs/bag.db":json({_id:"B",type:"loot"})}));
  const table=t.rows.find(r=>r.kind==="RollTable");
  expect(table.links).toEqual(["Actor.A","Compendium.world.bag.Item.B","Compendium.pf1.spells.Item.S"]);
  expect(table.notes.join("")).toContain("未知外部合集");
});

it("replays NeDB updates, index markers and tombstones in a module pack",async()=>{
  const pack={name:"supply",path:"packs/supply.db",entity:"Item",system:"pf1"};
  const entries=[{$$indexCreated:{fieldName:"sort"}},{_id:"gone",name:"Gone"},{_id:"gone",$$deleted:true},
    {_id:"stock",name:"Old"},{_id:"stock",name:"Final",type:"loot",data:{quantity:2,weight:1}}];
  const files={"module.json":json({name:"demo",compatibleCoreVersion:"9.280",packs:[pack]}),
    "packs/supply.db":strToU8(entries.map(e=>JSON.stringify(e)).join("\r\n"))};
  const t=await readImport(zipSync(files));
  expect(t.rows.map(r=>r.kind)).toEqual(["Pack","Item"]);
  expect(t.rows[1]).toMatchObject({name:"Final",pack:"Compendium.demo.supply",item:{count:2}});
  expect(t.manifest.systemVersion).toBe("unknown");
  await expect(readImport(zipSync({...files,"packs/supply.db":strToU8("{invalid")}))).rejects.toThrow("JSON");
});

async function database(path,rows) {
  await mkdir(path,{recursive:true});
  const db=new ClassicLevel(path,{valueEncoding:"json"});
  try {await db.batch(rows.map(([key,value])=>({type:"put",key,value})));}
  finally {await db.close();}
  return Object.fromEntries(await Promise.all((await readdir(path)).map(async k=>[k,await readFile(join(path,k))])));
}
it.each([11,12,13])("imports v%i LevelDB Adventure roots and deduplicates matching world IDs",async gen=>{
  const {header,...content}=training(gen),dir=await sandbox();
  const files=new Map();
  const db=await database(join(dir,"adv"),[["!adventures!story",{_id:"story",...content,
    _stats:{systemId:"pf1",systemVersion:header.systemVersion,coreVersion:"10.291"}}],
    [`!folders!${content.folders[0]._id}`,{_id:content.folders[0]._id,type:"Adventure",name:"Pack folder"}]]);
  for(const [k,v] of Object.entries(db))files.set(`packs/adv/${k}`,v);
  const packs=[{type:"Adventure",system:"pf1",name:"adv",path:"packs/adv"}];
  files.set("module.json",json({id:"test",compatibility:{verified:header.coreVersion},packs}));
  await expect(readImport(zipSync(Object.fromEntries(files)))).rejects.toThrow("npm run convert:world");
  const t=await readZip(await convertSource(files,false,readLevel));
  expect(t.manifest).toMatchObject({sourceFormat:"adventure-pack",core:header.coreVersion,systemVersion:header.systemVersion});
  for(const kind of ["Actor","Item","Scene","Token","JournalEntry","Folder","RollTable","Playlist","Macro"])
    expect(t.rows.some(r=>r.kind===kind)).toBe(true);
  expect(t.rows.find(r=>r.kind==="Token").actor.stats.hp).toBe(19);
  expect(t.rows.filter(r=>r.kind==="Folder").map(r=>r.subtype)).toEqual(["Actor"]);
  if (gen===13) {
    files.set("module.json",json({id:"test",compatibility:{verified:"15.360"},packs}));
    await expect(convertSource(files,false,async()=>[{collection:"adventures",document:{...content,
      _id:"adv",_stats:{systemId:"pf1",coreVersion:"13.351",systemVersion:"11.11"}}}])).rejects.toThrow();
  }
  const world=await database(join(dir,"world"),[["!actors!LessonActor00001",{...content.actors[0],name:"Current"}]]);
  files.delete("module.json");files.set("world.json",json({...header,packs}));
  for(const [k,v] of Object.entries(world))files.set(`data/actors/${k}`,v);
  const again=await readZip(await convertSource(files,false,readLevel));
  expect(again.manifest.sourceFormat).toBe("offline-world");
  expect(again.rows.filter(r=>r.kind==="Actor").map(r=>r.name)).toEqual(["Current"]);
  expect(again.rows.find(r=>r.kind==="Token").actor.stats.hp).toBe(19);
});

it("counts empty directories in the total entry limit, separately from the file budget",async()=>{
  const root=join(tmpdir(),"virtual-world");
  let count=65535;
  vi.doMock("node:fs/promises",async original=>({
    ...await original(),realpath:async path=>path,
    opendir:async function* (dir) {
      if(dir!==root)return;
      for(let i=0;i<count;i++)yield {name:`folder-${i}`,isDirectory:()=>true,isSymbolicLink:()=>false};
    }
  }));
  try {
    const {readDirectory}=await import("../tools/convert-world.mjs");
    expect((await readDirectory(root,()=>true)).size).toBe(0);
    count++;
    await expect(readDirectory(root,()=>true)).rejects.toThrow("65535 directory entries");
  } finally {vi.doUnmock("node:fs/promises");}
},15000);

it("reads a source directory without creating anything in it, refuses symlinks and does not overwrite",async()=>{
  const dir=await sandbox(),root=join(dir,"input"),out=join(dir,"result.zip");
  await mkdir(join(root,"data"),{recursive:true});
  const v=training(10);
  await writeFile(join(root,"world.json"),json(v.header));
  await writeFile(join(root,"data/actors.db"),json(v.actors[0]));
  await expect(run(root,"-o",join(root,"data","out.zip"))).rejects.toThrow("outside the source");
  expect(await readdir(join(root,"data"))).toEqual(["actors.db"]);
  await run(root,"-o",out);
  const raw=await readFile(out);
  expect((await readZip(raw)).rows.filter(r=>r.kind==="Actor")).toHaveLength(1);
  await expect(run(root,"-o",out)).rejects.toThrow();
  expect(await readFile(out)).toEqual(raw);
  await symlink(out,join(root,"art.png"));
  await expect(run(root,"-o",join(dir,"second.zip"))).rejects.toThrow();
  expect(await readdir(dir)).toHaveLength(2);
},20000);

async function migrationFixture(omitMedia=false) {
  const gm={id:"gm",active:true,isGM:true};
  const user=gm;
  const docs=new Map();
  vi.stubGlobal("game",{user,users:new Map([[user.id,gm]]),socket:{connected:true},settings:{get:()=>gm.id}});
  vi.stubGlobal("foundry",{utils:{fromUuid:async id=>docs.get(id)}});
  const create=vi.fn(async data=>{
    const uuid=`Item.${data._id}`;
    const doc={id:data._id,documentName:"Item",uuid,raw:data,toObject:()=>structuredClone(data),
      getFlag:(ns,k)=>data.flags[ns][k],setFlag:async(ns,k,v)=>{data.flags[ns][k]=v;},
      delete:async()=>docs.delete(uuid)};
    docs.set(uuid,doc);
    return doc;
  });
  vi.stubGlobal("CONFIG",{Item:{documentClass:{create}}});
  const {header,items}=training(10);
  if (omitMedia) {
    items[0].img="art/unlisted.png";
    items[0].system.description={value:'<img src="art/unlisted.png">'};
    items.push({...items[0],_id:"SecondItem000001"});
  }
  const data=await readImport(zipSync({"world.json":json(header),"data/items.db":strToU8(items.map(item=>JSON.stringify(item)).join("\n"))}));
  if (omitMedia) data.manifest.media=[];
  const plan=()=>prepare(data,new Map(),new Map());
  const run=async(options={})=>migrate(data,await plan(),{limit:100,secret:"",stop:()=>false,progress:()=>{},media:false,...options});
  return {docs,create,run,data};
}
it("does not silently omit a shared file after a verified volume becomes unreadable",async()=>{
  const {create,run,data}=await migrationFixture(true);
  data.manifest.media=[{path:data.rows[0].img,size:8,sha256:"a".repeat(64),included:true,issue:""}];
  data.loadMedia=vi.fn().mockRejectedValueOnce(new Error("volume removed")).mockResolvedValue(new Uint8Array(8));
  vi.spyOn(console,"error").mockImplementation(()=>{});
  const result=await run({media:true});
  expect(result.entries.map(e=>[e.status,e.reason])).toEqual([["failed","volume removed"],["failed","Media checksum mismatch"]]);
  expect(data.loadMedia).toHaveBeenCalledTimes(2);
  expect(create).not.toHaveBeenCalled();
});
it("counts a document only after its receipt, and never announces completion for a paused import",async()=>{
  const {docs,run}=await migrationFixture(true);
  const events=[];
  const progress=(n,total)=>events.push([n,total,[...docs.values()].filter(d=>d.getFlag("pf1-reborn","receipt")).length]);
  expect((await run({limit:1,progress})).paused).toBe(true);
  expect(events).toEqual([[0,2,0],[1,2,1]]);
  events.length=0;
  expect((await run({progress})).created).toBe(1);
  expect(events).toEqual([[0,2,1],[1,2,1],[2,2,2]]);
});
it("keeps failed writes visible when a later document succeeds and progress reaches 100%",async()=>{
  const {create,run}=await migrationFixture(true);
  create.mockRejectedValueOnce(new Error("Unable to write first item"));
  vi.spyOn(console,"error").mockImplementation(()=>{});
  const progress=vi.fn();
  const result=await run({progress});
  expect(result.created).toBe(1);
  expect(result.entries.map(entry=>entry.status)).toEqual(["failed","review"]);
  expect(progress.mock.calls).toEqual([[0,2,0],[1,2,1],[2,2,1]]);
});
it("does not consume a world database directory as a relative media folder",async()=>{
  const {header,items}=training(10);
  items[0].img="data/art.png";
  const {manifest,rows}=await readImport(zipSync({"world.json":json(header),"data/items.db":json(items[0]),
    "data/art.png":Uint8Array.of(137,80,78,71,13,10,26,10,1)}));
  expect(rows[0].img).toBe("data/art.png");
  expect(manifest.media[0]).toMatchObject({path:"data/art.png",included:false,size:null});
});
it("does not relink undeclared images in documents, rich text or later repeated references",async()=>{
  const fetch=vi.fn();
  vi.stubGlobal("fetch",fetch);
  const {docs,run}=await migrationFixture(true);
  const result=await run();
  expect(result.created).toBe(2);
  expect(result.media).toEqual([expect.stringContaining("清单没有此媒体")]);
  expect(fetch).not.toHaveBeenCalled();
  for (const {raw} of docs.values()) {
    expect(raw.img).toBeUndefined();
    expect(raw.flags["pf1-reborn"].archiveText).not.toContain("<img");
  }
});
it("reuses a verified receipt, never rewrites a local edit, and rejects a non-writer",async()=>{
  const {docs,create,run}=await migrationFixture();
  expect((await run()).created).toBe(1);
  expect((await run()).entries[0].reason).toBe("已导入");
  const [doc]=docs.values();
  doc.raw.name="Local correction";
  expect((await run()).entries[0].reason).toContain("冲突");
  expect(doc.raw.name).toBe("Local correction");
  game.user={id:"other",isGM:true,active:true};
  game.users.set(game.user.id,game.user);
  await expect(run()).rejects.toThrow("Unavailable");
  game.user={id:"player",isGM:false};
  await expect(run()).rejects.toThrow("Unavailable");
  expect(create).toHaveBeenCalledOnce();
});
it.each([false,true])("compensates a receipt failure only for an untouched new document (edited=%s)",async edited=>{
  const {docs,create,run}=await migrationFixture();
  const make=create.getMockImplementation();
  create.mockImplementationOnce(async data=>{
    const doc=await make(data);
    doc.setFlag=async()=>{if(edited)data.name="Changed";throw Error("write interrupted");};
    return doc;
  });
  vi.spyOn(console,"error").mockImplementation(()=>{});
  const audit=await run();
  expect(audit.created).toBe(0);
  expect(audit.entries[0].status).toBe("failed");
  expect(docs.size).toBe(Number(edited));
});
