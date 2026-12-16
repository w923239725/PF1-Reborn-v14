import { execFile } from "node:child_process";
import { createHash, randomUUID } from "node:crypto";
import { link, mkdir, readFile, readdir, rm, symlink, truncate, writeFile } from "node:fs/promises";
import { dirname, join, relative } from "node:path";
import { promisify } from "node:util";
import { zipSync } from "fflate";
import { afterEach, expect, it, vi } from "vitest";
import { normalizeMedia, restoreMedia } from "../src/exchange/media";
import { readZip } from "../src/exchange/contract";
import { safeSourcePath } from "../src/exchange/zip";
import { readWorldDatabases, selectCopyWorld } from "../tools/copy-media.mjs";

const run=(...args)=>promisify(execFile)(process.execPath,["tools/convert-world.mjs",...args]);
const fixtures=[];
const header={id:"example",system:"pf1",coreVersion:"10.291",systemVersion:"0.82.5"};
const png=(size=17,fill=42)=>Buffer.concat([Buffer.from([137,80,78,71,13,10,26,10]),Buffer.alloc(size,fill)]);
const svg='<svg xmlns="http://www.w3.org/2000/svg" width="10" height="10"><rect width="10" height="10"/></svg>';
const actor=(id,img,extra={})=>({_id:id,name:id,type:"npc",img,...extra});
const dataPath=(bytes,category="actors",ext="png")=>{
  const hash=createHash("sha256").update(bytes).digest("hex");
  return ["pf1-reborn-media",category,hash,`${hash}.${ext}`].filter(Boolean).join("/");
};
async function put(root,path,value) {
  const file=join(root,path);
  await mkdir(dirname(file),{recursive:true});
  await writeFile(file,value);
  return file;
}
async function records(root,path,values) {
  await put(root,path,values.map(x=>JSON.stringify(x)).join("\n"));
}
async function setup() {
  const dir=join(process.cwd(),`.copy-media-fixture-${randomUUID()}`);
  fixtures.push(dir);
  const source=join(dir,"fvttdata"),data=join(source,"Data"),world=join(data,"worlds","example");
  const destination=join(dir,"v14","Data"),out=join(dir,"transfer.zip");
  await mkdir(destination,{recursive:true});
  await put(world,"world.json",JSON.stringify(header));
  return {dir,source,data,world,destination,out};
}
afterEach(async()=>{
  vi.unstubAllGlobals();
  for (const dir of fixtures.splice(0)) await rm(dir,{recursive:true,force:true});
});

async function expectQuarantined(entries) {
  expect(entries.length).toBeGreaterThan(0);
  for(const status of [404,200]) {
    const fetch=vi.fn(async()=>new Response(null,{status}));
    vi.stubGlobal("fetch",fetch);
    const restored=await restoreMedia(entries,{},vi.fn());
    expect(restored.paths.size).toBe(0);
    expect(restored.issues).toHaveLength(entries.length);
    for(const entry of entries) expect(restored.issues).toContain(`${JSON.stringify(entry.path)}：${entry.issue}`);
    expect(fetch).not.toHaveBeenCalled();
  }
}

it("reads only supported databases and storage files for declared PF1 packs",async()=>{
  const {world}=await setup();
  await put(world,"world.json",JSON.stringify({...header,packs:[
    {name:"approved",type:"Item",path:"./packs/approved.db"},
    {name:"foreign",type:"Item",path:"packs/foreign",system:"other"},
    {name:"odd",type:"Unknown",path:"packs/odd"}
  ]}));
  await records(world,"data/actors.db",[actor("actor","unused.png")]);
  await put(world,"packs/approved/CURRENT","MANIFEST-000002\n");
  await put(world,"packs/approved/MANIFEST-000002","snapshot fixture");
  await put(world,"packs/approved/000003.ldb","snapshot fixture");
  await put(world,"packs/approved/LOCK","unneeded snapshot file");
  await put(world,"packs/foreign.db","not a selected pack");
  const unreferenced=await put(world,"art/unreferenced.png",Buffer.alloc(0));
  await truncate(unreferenced,129*1024*1024);
  for (const name of ["users.db","settings.db","messages.db","scenes.db.bak"])
    await symlink(unreferenced,join(world,"data",name));
  await symlink(unreferenced,join(world,"packs","approved","secret.json"));
  const {files}=await readWorldDatabases(world,safeSourcePath);
  expect([...files.keys()].sort()).toEqual([
    "data/actors.db","packs/approved/000003.ldb","packs/approved/CURRENT","packs/approved/MANIFEST-000002","world.json"
  ]);
  for(const name of ["settings.db","users.db","messages.db","credentials"]) {
    await put(world,"world.json",JSON.stringify({...header,packs:[{name:"forged",type:"Item",path:`packs/${name}`}]}));
    await expect(readWorldDatabases(world,safeSourcePath)).rejects.toThrow("Unsafe declared database");
  }
});

it("rejects reserved identifiers and dangerous keys before reading declared packs",async()=>{
  const {world}=await setup();
  for(const key of ["__proto__","constructor","prototype"]) {
    for (const manifest of [{...header,id:key},{...header,packs:[{[key]:"invalid"}]}]) {
      await put(world,"world.json",JSON.stringify(manifest));
      await expect(readWorldDatabases(world,safeSourcePath)).rejects.toThrow("Invalid world manifest");
    }
  }
},15000);

it("accepts descriptive pack prefixes but never falls back to a world's data directory for media",async()=>{
  const {world,data,destination,out}=await setup();
  const packs=["session-notes","user_homebrew","key cards"].map((label,i)=>({name:`pack${i}`,type:"Item",path:`packs/${label}.db`}));
  await put(world,"world.json",JSON.stringify({...header,packs}));
  for (const pack of packs) await records(world,pack.path,[{_id:pack.name,name:"Fixture",type:"loot"}]);
  await put(world,"data/reserved.png",png(10));
  await put(data,"data/portrait.png",png(23));
  await records(world,"data/actors.db",[actor("reserved","data/reserved.png"),actor("portrait","data/portrait.png")]);
  const {stdout}=await run(world,"-o",out,"--copy-media",destination);
  expect(JSON.parse(stdout)).toMatchObject({copied:1,unresolvedMedia:1,counts:{Item:3}});
  const {manifest,rows}=await readZip(await readFile(out));
  expect(manifest.media.find(x=>x.path==="data/reserved.png").issue).toContain("未找到");
  expect(rows.find(r=>r.name==="portrait").img).toBe(dataPath(png(23)));
},15000);

it("locates a single world in Data or fvttdata but requires exact selection with more worlds",async()=>{
  const {world,data,source,destination}=await setup();
  for (const path of [world,data,source]) {
    await expect(selectCopyWorld(path)).resolves.toMatchObject({world,data});
  }
  await put(data,"worlds/other/world.json",JSON.stringify({...header,id:"other"}));
  await expect(selectCopyWorld(source)).rejects.toThrow("Multiple worlds");
  await expect(selectCopyWorld(world,destination)).resolves.toMatchObject({world,data:destination});
});

it("keeps the legacy --media ZIP workflow separate from directory copying",async()=>{
  const {dir,destination,out}=await setup();
  const source=await put(dir,"world.zip",zipSync({
    "world.json":Buffer.from(JSON.stringify(header)),
    "data/actors.db":Buffer.from(JSON.stringify(actor("legacy","art/stamp.png"))),
    "art/stamp.png":png()
  }));
  await expect(run(source,"-o",out,"--copy-media",destination)).rejects.toMatchObject({code:1});
  const {stdout}=await run(source,"-o",out,"--media");
  expect(JSON.parse(stdout)).toMatchObject({included:1,manualMedia:0});
  const {manifest}=await readZip(await readFile(out));
  expect(manifest.media).toMatchObject([{included:true,size:png().length}]);
  expect(await readdir(destination)).toEqual([]);
},15000);

it("keeps literal percent sequences distinct from spaces and letters in both offline workflows",async()=>{
  const {world,dir,destination,out}=await setup();
  const samples=[
    ["100%20beige.png","100%2520beige.png",png(17,1)],
    ["100 beige.png","100%20beige.png",png(17,2)],
    ["100%50beige.png","100%2550beige.png",png(17,3)],
    ["100Pbeige.png","100Pbeige.png",png(17,4)]
  ];
  for (const [file,,bytes] of samples) await put(world,`art/${file}`,bytes);
  await records(world,"data/actors.db",samples.map(([,url],i)=>actor(`example${i}`,`worlds/example/art/${url}`)));
  await run(world,"-o",out,"--media");
  const bundled=await readZip(await readFile(out));
  const copied=join(dir,"copied.zip");
  await run(world,"-o",copied,"--copy-media",destination);
  const direct=await readZip(await readFile(copied));
  for (const [i,[,url,bytes]] of samples.entries()) {
    const path=`pf1-offline/src-example/art/${url}`;
    expect(normalizeMedia(path)).toBe(path);
    expect(bundled.rows.find(r=>r.name===`example${i}`).img).toBe(path);
    const entry=bundled.manifest.media.find(m=>m.path===path);
    expect(Buffer.from(bundled.files[`media/${entry.sha256}`])).toEqual(bytes);
    const target=direct.rows.find(r=>r.name===`example${i}`).img;
    expect(target).toBe(dataPath(bytes));
    expect(await readFile(join(destination,target))).toEqual(bytes);
  }
},15000);

it("uses the explicit source Data root for an independently extracted world",async()=>{
  const {dir,data,destination,out}=await setup();
  const world=join(dir,"extracted");
  await put(world,"world.json",JSON.stringify({...header,packs:[{name:"approved",type:"Item",path:"packs/approved.db"}]}));
  const bytes=png(),local=png(33);
  await put(data,"modules/example/stamp.png",bytes);
  await put(world,"pictures/portrait.png",local);
  await records(world,"data/actors.db",[actor("local","Data/worlds/example/pictures/portrait.png")]);
  await records(world,"packs/approved.db",[{_id:"item",name:"From pack",type:"loot",img:"modules/example/stamp.png"}]);
  const {stdout}=await run(world,"-o",out,"--data-root",data,"--copy-media",destination);
  expect(JSON.parse(stdout)).toMatchObject({copied:2,reused:0,manualMedia:0});
  const {rows}=await readZip(await readFile(out));
  expect(rows.find(row=>row.kind==="Actor").img).toBe(dataPath(local));
  expect(rows.find(row=>row.kind==="Item")).toMatchObject({group:"packs",img:dataPath(bytes,"items")});
},15000);

it("copies actual references including local core overrides, with cross-category deduplication",async()=>{
  const {world,source,data,destination,out}=await setup();
  const a=png(150000),b=png(19),c=png(20),d=png(21),e=png(22),override=png(32);
  const music=Buffer.from("OggS synthetic audio");
  const paths={
    world:"art/古 图 #1.png",module:"modules/example/art/stamp.png",system:"systems/another/data/stamp.png",
    user:"users/100%beige name.png",native:"icons/svg/mystery-man.svg",override:"icons/custom/header.jpg"
  };
  await put(world,paths.world,a);
  await put(data,paths.module,b);
  await put(data,paths.system,c);
  await put(data,paths.user,d);
  await put(data,paths.override,override);
  await put(data,"sounds/local.ogg",music);
  await put(world,paths.user,e);
  await put(world,paths.module,e);
  await put(world,paths.system,e);
  await put(world,"tokens/passive.svg",svg);
  await put(world,"packs/example/stamp.png",a);
  await put(world,"users/own.png",a);
  await put(world,"art/extra.png",e);
  await records(world,"data/actors.db",[
    actor("world","art/古%20图%20%231.png",{prototypeToken:{texture:{src:"Data/worlds/example/art/古%20图%20%231.png"}}}),
    actor("module",paths.module),actor("system",paths.system),actor("user","/Data/users/100%25beige%20name.png?v=17"),
    actor("pack","worlds/example/packs/example/stamp.png"),actor("owner","worlds/example/users/own.png"),
    actor("native",paths.native),actor("override",`Data/${paths.override}`)
  ]);
  await records(world,"data/journal.db",[{_id:"journal",name:"Journal",content:
    '<p>art/古 图 #1.png is just text</p><img src="worlds/example/art/古%20图%20%231.png"><img src="tokens/passive.svg">'}]);
  await records(world,"data/playlists.db",[{_id:"music",name:"Music",sounds:[{name:"Local",path:"Data/sounds/local.ogg"}]}]);
  const {stdout,stderr}=await run(source,"-o",out,"--copy-media",destination);
  expect(JSON.parse(stdout)).toMatchObject({copied:7,reused:0,builtinMedia:1,manualMedia:0,included:0});
  expect(stdout+stderr).not.toMatch(/古|beige|transfer\.zip|example\/art/);
  const {rows,manifest,files}=await readZip(await readFile(out));
  const index=new Map(rows.map(row=>[row.name,row]));
  expect(index.get("world")).toMatchObject({img:dataPath(a),actor:{offline:{portrait:dataPath(a)}}});
  for (const [id,bytes] of [["module",b],["system",c],["user",d]])
    expect(index.get(id).img).toBe(dataPath(bytes));
  for (const id of ["pack","owner"]) expect(index.get(id).img).toBe(dataPath(a));
  expect(index.get("native").img).toBe(paths.native);
  expect(index.get("override").img).toBe(dataPath(override));
  expect(await readFile(join(destination,dataPath(override)))).toEqual(override);
  expect(index.get("Music").sounds[0].path).toBe(dataPath(music,"audio","ogg"));
  expect(index.get("Journal").pages[0].text).toContain(dataPath(a));
  expect(index.get("Journal").pages[0].text).toContain("art/古 图 #1.png is just text");
  expect(index.get("Journal").pages[0].text).toContain(dataPath(svg,"journals","svg"));
  expect(manifest.media).toHaveLength(8);
  expect(manifest.media.find(x=>x.path===dataPath(a))).toEqual({
    path:dataPath(a),size:a.length,sha256:createHash("sha256").update(a).digest("hex"),included:false,issue:""
  });
  expect(Object.keys(files).sort()).toEqual(["manifest.json","records.json"]);
  expect(await readFile(join(destination,dataPath(a)))).toEqual(a);
  expect((await readdir(join(destination,"pf1-reborn-media"))).sort()).toEqual(["actors","audio","journals"]);
  expect(await readdir(join(destination,"pf1-reborn-media","actors"))).toHaveLength(5);
  expect(await readdir(join(destination,"pf1-reborn-media","journals"))).toHaveLength(1);
},15000);

it("reuses verified targets, never overwrites conflicts, and rejects outputs inside the source",async()=>{
  const {world,data,destination,out,dir}=await setup();
  const bytes=png(),relativePath=dataPath(bytes,""),existing=join(destination,relativePath);
  await put(world,"art/a.png",bytes);
  await records(world,"data/actors.db",[actor("a","art/a.png")]);
  for (const [where,target] of [[join(data,"nested.zip"),destination],[out,data]]) {
    await expect(run(world,"-o",where,"--copy-media",target)).rejects.toMatchObject({stderr:expect.stringMatching(/outside the source/)});
  }
  await expect(run(world,"-o",out,"--copy-media",destination,"--media")).rejects.toMatchObject({code:1});
  await expect(run(world,"-o",out,"--data-root",data)).rejects.toMatchObject({code:1});
  await put(destination,relativePath,bytes);
  const result=await run(world,"-o",out,"--copy-media",destination);
  expect(JSON.parse(result.stdout)).toMatchObject({copied:0,reused:1,manualMedia:0});
  expect((await readZip(await readFile(out))).rows[0].img).toBe(relativePath);
  await expect(run(world,"-o",out,"--copy-media",destination)).rejects.toMatchObject({code:1});
  const wrong=png(17,99);
  await writeFile(existing,wrong);
  const again=join(dir,"again.zip");
  const conflict=await run(world,"-o",again,"--copy-media",destination);
  const {rows,manifest}=await readZip(await readFile(again));
  expect(JSON.parse(conflict.stdout)).toMatchObject({copied:0,reused:0,manualMedia:1});
  expect(rows[0].img).toBe("art/a.png");
  expect(manifest.media[0]).toMatchObject({path:"art/a.png",issue:expect.stringContaining("回读校验失败"),included:false});
  await expectQuarantined(manifest.media);
  expect(await readFile(existing)).toEqual(wrong);
},20000);

it("reuses another category's file even when the new document has a different category",async()=>{
  const {world,data,destination,out}=await setup();
  const bytes=png(66);
  await put(data,"any/place/stamp.png",bytes);
  const existing=dataPath(bytes,"items");
  await put(destination,existing,bytes);
  await records(world,"data/actors.db",[actor("a","any/place/stamp.png")]);
  const {stdout}=await run(world,"-o",out,"--copy-media",destination);
  expect(JSON.parse(stdout)).toMatchObject({copied:0,reused:1,manualMedia:0});
  expect((await readZip(await readFile(out))).rows[0].img).toBe(existing);
  expect(await readdir(join(destination,"pf1-reborn-media"))).toEqual(["items"]);
},15000);

it("publishes only one file when concurrent categories share a digest",async()=>{
  const {world,data,destination,out,dir}=await setup();
  const other=join(data,"worlds","other"),second=join(dir,"second.zip");
  await put(other,"world.json",JSON.stringify({...header,id:"other"}));
  await put(data,"art/shared.png",png(150000));
  await records(world,"data/actors.db",[actor("a","art/shared.png")]);
  await records(other,"data/journal.db",[{_id:"j",name:"Journal",content:'<img src="art/shared.png">'}]);
  const results=await Promise.all([
    run(world,"-o",out,"--copy-media",destination),
    run(other,"-o",second,"--copy-media",destination),
  ]);
  expect(results.map(({stdout})=>JSON.parse(stdout).copied).sort()).toEqual([0,1]);
  const [actorZip,journalZip]=await Promise.all([out,second].map(async path=>readZip(await readFile(path))));
  expect(journalZip.manifest.media[0].path).toBe(actorZip.manifest.media[0].path);
  expect(await readdir(join(destination,"pf1-reborn-media"))).toHaveLength(1);
},15000);

it("quarantines unsupported XML and wrong binary signatures in both offline workflows",async()=>{
  const {world,dir,destination,out}=await setup();
  const assets={"art/wrong.png":Buffer.from("plain text")};
  for(const [i,tag] of ["svg:script","g:script","g:foreignObject","svg:use"].entries())
    assets[`art/rejected${i}.svg`]=Buffer.from(`<svg><${tag}/></svg>`);
  const rows=Object.keys(assets).map((img,i)=>actor(`fixture${i}`,img));
  await records(world,"data/actors.db",rows);
  for(const [path,bytes] of Object.entries(assets)) await put(world,path,bytes);
  await run(world,"-o",out,"--copy-media",destination);
  const zip=join(dir,"embedded.zip");
  await run(world,"-o",zip,"--media");
  for (const file of [out,zip]) {
    const {manifest}=await readZip(await readFile(file));
    expect(manifest.media).toHaveLength(rows.length);
    expect(manifest.media.every(m=>!m.included && m.issue)).toBe(true);
    await expectQuarantined(manifest.media);
  }
  expect(await readdir(destination)).toEqual([]);
},15000);

it("rejects links, unsafe names, non-media and active or oversized SVGs without publishing them",async()=>{
  const {dir,data,world,destination,out}=await setup();
  const outside=await put(dir,"not-a-source/asset.png",png());
  await mkdir(join(world,"assets"));
  await symlink(outside,join(world,"assets","symlink.png"));
  await symlink(dirname(outside),join(world,"alias"));
  await link(outside,join(world,"assets","hardlink.png"));
  await put(world,"assets/unsafe-data.png",png());
  await mkdir(join(data,"assets"));
  await symlink(outside,join(data,"assets","unsafe-data.png"));
  await mkdir(join(data,"icons"));
  await symlink(outside,join(data,"icons","unsafe.png"));
  await put(world,"modules/example/missing.png",png());
  await put(world,"worlds/unrelated/art/file.png",png());
  await put(world,"assets/active.svg",'<svg xmlns="http://www.w3.org/2000/svg"><script>anything()</script></svg>');
  const large=await put(world,"assets/large.svg",svg);
  await truncate(large,2*1024*1024+1);
  await put(world,"assets/wrong.png","not a png");
  await put(world,"credentials/faux.png",png());
  const names=["assets/symlink.png","assets/hardlink.png","alias/asset.png","modules/example/missing.png","icons/unsafe.png",
    "assets/unsafe-data.png","worlds/unrelated/art/file.png",
    "assets/active.svg","assets/large.svg","assets/wrong.png","credentials/faux.png","../not-a-source/asset.png"];
  await records(world,"data/actors.db",names.map((name,i)=>actor(`ref${i}`,name)));
  const {stdout,stderr}=await run(world,"-o",out,"--copy-media",destination);
  expect(JSON.parse(stdout)).toMatchObject({copied:0,reused:0,builtinMedia:0});
  expect(stdout+stderr).not.toMatch(/symlink\.png|active\.svg|credentials|not-a-source/);
  expect(await readdir(destination)).toEqual([]);
  const {rows}=await readZip(await readFile(out));
  expect(rows.filter(row=>row.img?.startsWith("pf1-reborn-media/"))).toHaveLength(0);
  const targetLink=join(dir,"v14-link");
  await symlink(destination,targetLink);
  await expect(run(world,"-o",join(dir,"other.zip"),"--copy-media",relative(process.cwd(),targetLink))).rejects.toMatchObject({code:1});
},15000);
