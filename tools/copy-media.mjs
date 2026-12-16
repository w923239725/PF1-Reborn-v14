import { createHash, randomUUID } from "node:crypto";
import { constants as fs } from "node:fs";
import { link, lstat, mkdir, open, opendir, realpath, rmdir, unlink } from "node:fs/promises";
import { basename, dirname, isAbsolute, join, relative, resolve, sep } from "node:path";
import { setTimeout as sleep } from "node:timers/promises";
import { runnerImport } from "vite";

const MiB=1024*1024;
const MAX_ENTRIES=65535;
const collections=["actors","items","scenes","journal","tables","playlists","folders","macros","adventures"];
const packTypes=new Set(["Actor","Item","Scene","JournalEntry","RollTable","Playlist","Folder","Macro","Adventure"]);
const dbFile=/^(?:CURRENT|MANIFEST-\d+|\d+\.(?:log|ldb|sst))$/;
const sensitive=/^(?:access[-_ ]?tokens?|api[-_ ]?keys?|auth(?:entication)?|backups?|chat(?:log|messages?)?|client[-_ ]?secrets?|config(?:uration)?s?|credentials?|databases?|keys?|licenses?|locks?|logs?|messages?|passwords?|private|secrets?|sessions?|settings|users?)$/i;
const storage=/\.(?:db|ldb|sst|log|json|jsonl|sqlite[23]?|ini|conf|ya?ml|env|pem|key|bak)(?:[.]|$)/i;
const native=/^(?:icons|sounds|canvas|cards|nue|toolclips|tours|ui)$/i;
const target="pf1-reborn-media";
const categories=new Set(["actors","tokens","scenes","items","journals","audio"]);
const absent=error=>error?.code==="ENOENT";

export class CopyError extends Error {}
const fail=message=>{throw new CopyError(message);};
const component=part=>part && part!=="." && part!==".." && !/[\/\\\p{Cc}\p{Cf}\p{Cs}]/u.test(part);
const noSecrets=part=>!part.startsWith(".") && !sensitive.test(part) && !storage.test(part);
const same=(a,b)=>a.dev===b.dev && a.ino===b.ino;
const stable=(a,b)=>same(a,b) && a.size===b.size && a.mtimeNs===b.mtimeNs && a.ctimeNs===b.ctimeNs && a.nlink===b.nlink;
const fdPath=handle=>`/proc/self/fd/${handle.fd}`;
const child=(dir,name)=>{
  if (!component(name)) fail("Unsafe filesystem path");
  return `${fdPath(dir.handle)}/${name}`;
};
async function checkDir(dir) {
  if (await realpath(fdPath(dir.handle))!==dir.path) fail("Directory moved or contains links");
}

// Node does not expose openat. Anchored Linux descriptors keep every lookup relative
// to an already-open directory, and O_NOFOLLOW applies to each next component.
export async function inDirectory(root,use) {
  if (process.platform!=="linux" || !fs.O_NOFOLLOW) fail("Media copying requires Linux with procfs");
  const handle=await open("/",fs.O_RDONLY|fs.O_DIRECTORY|fs.O_NOFOLLOW);
  try {return await subdir({handle,path:"/"},resolve(root).split(sep).filter(Boolean),use);}
  finally {await handle.close();}
}
async function subdir(dir,parts,use,create=false) {
  await checkDir(dir);
  if (!parts.length) return use(dir);
  const [name,...rest]=parts,path=child(dir,name);
  if (create) {
    try {await mkdir(path,{mode:0o755});}
    catch (error) {if (error?.code!=="EEXIST") throw error;}
  }
  const handle=await open(path,fs.O_RDONLY|fs.O_DIRECTORY|fs.O_NOFOLLOW|fs.O_NONBLOCK);
  try {return await subdir({handle,path:join(dir.path,name)},rest,use,create);}
  finally {await handle.close();}
}
async function inspect(dir,name) {
  await checkDir(dir);
  try {return await lstat(child(dir,name),{bigint:true});}
  catch (error) {if (!absent(error)) throw error;}
}
async function withFile(dir,name,use) {
  await checkDir(dir);
  const path=child(dir,name),before=await lstat(path,{bigint:true});
  if (!before.isFile() || before.nlink!==1n) fail("Not a regular single-link file");
  const handle=await open(path,fs.O_RDONLY|fs.O_NOFOLLOW|fs.O_NONBLOCK);
  try {
    const stat=await handle.stat({bigint:true});
    if (!stat.isFile() || !stable(before,stat) || await realpath(fdPath(handle))!==join(dir.path,name))
      fail("File moved or changed");
    const result=await use(handle,stat);
    if (!stable(stat,await handle.stat({bigint:true})) || await realpath(fdPath(handle))!==join(dir.path,name))
      fail("File moved or changed");
    return result;
  } finally {await handle.close();}
}
async function fill(handle,buffer,position=0) {
  for (let offset=0;offset<buffer.length;) {
    const {bytesRead}=await handle.read(buffer,offset,buffer.length-offset,position+offset);
    if (!bytesRead) fail("Source changed while reading");
    offset+=bytesRead;
  }
  return buffer;
}
async function boundedFile(dir,name,max) {
  return withFile(dir,name,(handle,stat)=>{
    if (stat.size>BigInt(max)) fail("Not a regular file or exceeds input limit");
    return fill(handle,Buffer.alloc(Number(stat.size)));
  });
}
function inside(root,path) {
  const rel=relative(root,path);
  return !isAbsolute(rel) && rel!==".." && !rel.startsWith(`..${sep}`);
}

async function discover(data) {
  return subdir(data,["worlds"],async worlds=>{
    let result,count=0;
    for await (const entry of await opendir(fdPath(worlds.handle))) {
      if (++count>MAX_ENTRIES) fail("Source exceeds 65535 directory entries");
      if (entry.isSymbolicLink()) fail("Select an exact world directory");
      if (!entry.isDirectory() || !component(entry.name)) continue;
      if (!await subdir(worlds,[entry.name],world=>inspect(world,"world.json"))) continue;
      if (result) fail("Multiple worlds found; select an exact world directory");
      result=join(worlds.path,entry.name);
    }
    if (!result) fail("No world found");
    return {world:result,automaticData:data.path};
  });
}
export async function selectCopyWorld(source,explicitData) {
  const selection=await inDirectory(source,async input=>{
    const module=await inspect(input,"module.json");
    if (module || await inspect(input,"world.json")) {
      const parent=dirname(input.path);
      return {world:input.path,automaticData:basename(parent)===(module?"modules":"worlds")?dirname(parent):undefined};
    }
    const worlds=await inspect(input,"worlds"),data=await inspect(input,"Data");
    if (worlds && data) fail("Ambiguous Data directory; select an exact world directory");
    if (worlds) return discover(input);
    if (data) return subdir(input,["Data"],discover);
    fail("Expected an extracted world or Foundry Data directory");
  });
  return {...selection,data:explicitData?resolve(explicitData):selection.automaticData};
}

export async function readWorldDatabases(world,safe) {
  return inDirectory(world,async root=>{
    const files=new Map(),names=new Map();
    let remaining=512*MiB,entries=0;
    function count() {
      if (++entries>MAX_ENTRIES) fail("Source exceeds 65535 directory entries");
    }
    function check(path) {
      if (!safe(path) || path.split("/").length>33) fail("Invalid directory entry or input limit");
      const canonical=path.normalize("NFC").toLowerCase();
      if (names.has(canonical) && names.get(canonical)!==path) fail("Invalid directory entry or input limit");
      names.set(canonical,path);
    }
    async function add(dir,name,key) {
      if (files.has(key)) return;
      check(key);
      if (files.size>=20000) fail("Source exceeds 20000 files");
      const buffer=await boundedFile(dir,name,Math.min(remaining,128*MiB));
      remaining-=buffer.length;
      files.set(key,buffer);
    }
    const module=await inspect(root,"module.json"),key=module?"module.json":"world.json";
    if (module && await inspect(root,"world.json")) fail("Ambiguous source manifest");
    await add(root,key,key);
    let header;
    try {header=JSON.parse(new TextDecoder("utf-8",{fatal:true}).decode(files.get(key)));}
    catch {fail("Invalid world manifest");}
    if (!header || typeof header!=="object") fail("Expected a Foundry package");
    const worldId=header.id??header.name;
    if (typeof worldId!=="string" || !/^[\w-]{1,128}$/.test(worldId)) fail("Invalid world identifier");
    const {module:{selectedSystem}}=await runnerImport("./src/exchange/offline/source.ts",{configFile:false});
    const selected=selectedSystem(header);
    const databases=new Set(module?[]:collections.map(name=>`data/${name}`));
    if (Array.isArray(header.packs)) for (const pack of header.packs) {
      if (!pack || !packTypes.has(pack.type??pack.entity) || pack.system && pack.system!==selected) continue;
      const path=typeof pack.path==="string"?pack.path.replace(/^\.\//,"").replace(/\/$/,""):"";
      if (!path.startsWith("packs/") || !safe(path) || path.split("/").slice(1).some(part=>
        !noSecrets(part.replace(/\.db$/i,""))))
        fail("Unsafe declared database path");
      databases.add(path);
      if (databases.size>20000) fail("Source exceeds 20000 files");
    }
    for (const db of databases) {
      const parts=db.split("/");
      const leaf=parts.pop();
      const flat=db.endsWith(".db")?leaf:`${leaf}.db`,nested=leaf.replace(/\.db$/i,"");
      const base=parts.join("/");
      check(db);
      for (let i=1;i<=parts.length;i++) check(parts.slice(0,i).join("/"));
      // Only a declared package or supported collection may reach file reads.
      async function read(parent) {
        if (await inspect(parent,flat)) {count();await add(parent,flat,`${base}/${flat}`);}
        if (!await inspect(parent,nested)) return;
        count();
        await subdir(parent,[nested],async level=>{
          for await (const entry of await opendir(fdPath(level.handle))) {
            count();
            if (dbFile.test(entry.name)) await add(level,entry.name,`${base}/${nested}/${entry.name}`);
          }
        });
      }
      async function parents(dir,i) {
        if (i===parts.length) return read(dir);
        const name=parts[i];
        if (await inspect(dir,name)) await subdir(dir,[name],next=>parents(next,i+1));
      }
      await parents(root,0);
    }
    return {files,worldId};
  });
}

async function stream(handle,size,consume) {
  const hash=createHash("sha256"),buffer=Buffer.alloc(Math.min(size,64*1024));
  for (let pos=0;pos<size;) {
    const chunk=buffer.subarray(0,Math.min(buffer.length,size-pos));
    await fill(handle,chunk,pos);
    hash.update(chunk);
    if (consume) await consume(chunk,pos);
    pos+=chunk.length;
  }
  return hash.digest("hex");
}
async function verify(dir,name,size,digest) {
  return withFile(dir,name,async (handle,stat)=>{
    if (stat.size!==BigInt(size) || await stream(handle,size)!==digest) fail("Stored media checksum mismatch");
  });
}
async function publish(store,category,source,size,digest,name) {
  return subdir(store,[category,digest],async dir=>{
    const staging=`.copy-${randomUUID()}`;
    await mkdir(child(dir,staging),{mode:0o700});
    try {
      const reused=await subdir(dir,[staging],async stage=>{
        const path=child(stage,"media");
        const output=await open(path,fs.O_WRONLY|fs.O_CREAT|fs.O_EXCL|fs.O_NOFOLLOW,0o644);
        try {
          try {
            const copied=await stream(source,size,async (chunk,pos)=>{
              for (let offset=0;offset<chunk.length;) {
                const {bytesWritten}=await output.write(chunk,offset,chunk.length-offset,pos+offset);
                if (!bytesWritten) fail("Unable to write staged media");
                offset+=bytesWritten;
              }
            });
            if (copied!==digest) fail("Source changed while copying");
            await output.sync();
          } finally {await output.close();}
          await verify(stage,"media",size,digest);
          await checkDir(dir);
          try {await link(path,child(dir,name));}
          catch (error) {
            if (error?.code!=="EEXIST") throw error;
            return true;
          }
          return false;
        } finally {await unlink(path);}
      });
      await verify(dir,name,size,digest);
      return reused?"reused":"copied";
    } finally {await rmdir(child(dir,staging));}
  },true);
}

async function findStored(store,category,size,digest,extension,accepts) {
  const expected=`${digest}.${extension}`;
  const folders=[[],[category],...[...categories].filter(value=>value!==category).map(value=>[value])];
  for (const folder of folders) {
    let found;
    try {
      found=await subdir(store,[...folder,digest],async dir=>{
        let name=expected;
        if (!await inspect(dir,name)) {
          const names=[];
          let count=0;
          for await (const entry of await opendir(fdPath(dir.handle))) {
            if (++count>MAX_ENTRIES) fail("Stored media directory exceeds input limit");
            if (entry.name.startsWith(`${digest}.`) && accepts(entry.name.slice(digest.length+1))) names.push(entry.name);
          }
          name=names.sort()[0];
          if (!name) return;
        }
        await verify(dir,name,size,digest);
        return [target,...folder,digest,name].join("/");
      });
    } catch (error) {
      if (!absent(error)) throw error;
    }
    if (found) return found;
  }
}

async function install(destination,source,size,digest,extension,category,accepts) {
  return subdir(destination,[target],async store=>{
    // Lock by digest, not category: simultaneous conversions must not publish the same bytes twice.
    const lockName=`.copy-lock-${digest}`,lock=child(store,lockName);
    for (let attempt=0;;attempt++) {
      await checkDir(store);
      try {await mkdir(lock,{mode:0o700});break;}
      catch (error) {
        if (error?.code!=="EEXIST" || attempt>=40) throw error;
        const held=await inspect(store,lockName);
        if (held && !held.isDirectory()) fail("Invalid media publication lock");
        await sleep(50);
      }
    }
    try {
      const existing=await findStored(store,category,size,digest,extension,accepts);
      if (existing) return {path:existing,status:"reused"};
      const name=`${digest}.${extension}`;
      const status=await publish(store,category,source,size,digest,name);
      return {path:`${target}/${category}/${digest}/${name}`,status};
    } finally {await rmdir(lock);}
  },true);
}

function addresses(address,world,data,worldId,module) {
  const [first,second]=address;
  if (!address.every(part=>!part.startsWith(".") && !storage.test(part))) return [];
  const lower=first.toLowerCase();
  const home=module?"modules":"worlds";
  if (lower===home) {
    const choices=data?[[data,address]]:[];
    const selectedId=basename(dirname(world.path))===home?basename(world.path):worldId;
    if (address.length>=3 && dirname(world.path)!==join(data?.path??"/",home) && second===selectedId)
      choices.push([world,address.slice(2)]);
    return choices;
  }
  if (lower==="data" || lower==="modules" || lower==="systems" || lower==="worlds") return data?[[data,address]]:[];
  return data?[[data,address],[world,address]]:[[world,address]];
}

export async function copyReferencedMedia(transfer,{world,data,worldId},destination,{normalizeMedia,mediaFormat,passiveSVG,rewriteMedia,mediaCategories}) {
  const byCategory=mediaCategories(transfer.rows);
  const rows=transfer.rows.map(({hash,...row})=>row);
  const references=new Map(),results=new Map(),targets=new Map();
  const original=new Map(transfer.manifest.media.map(entry=>[entry.path,entry]));
  for (const row of rows) rewriteMedia(row,src=>{
    if (src && !references.has(src)) {
      const url=normalizeMedia(src);
      if (url) references.set(src,url);
    }
    return src;
  });
  let builtinMedia=0,unresolvedMedia=0;
  async function copy(worldDir,dataDir) {
    for (const [src,url] of references) {
      const old=original.get(src)??{path:src,sha256:null,size:null,included:false,issue:""};
      let parts;
      try {parts=url.split("/").map(part=>decodeURIComponent(part));} catch {}
      let issue="未找到可用的本地媒体；未复制。";
      if (parts?.length && parts.every(component)) {
        const svg=/\.svg$/i.test(parts.at(-1)),format=mediaFormat(url);
        let extension=svg?"svg":format?.extension;
        if (extension && /^[a-z0-9]{1,8}$/.test(extension) && parts.length<=33) {
          const sources=addresses(parts,worldDir,dataDir,worldId,transfer.manifest.world.startsWith("module."));
          const group=byCategory.get(url),category=categories.has(group)?group:"journals";
          let nativeFallback=sources.length>0 && parts.length>1 && native.test(parts[0]);
          for (const [dir,address] of sources) {
            // Unqualified paths are Data-relative first, then world-relative if absent.
            // Unsafe, linked or wrong-format files never trigger a fallback.
            let located=false;
            try {
              const copied=await subdir(dir,address.slice(0,-1),parent=>withFile(parent,address.at(-1),async (handle,stat)=>{
                located=true;
                if (!stat.size || stat.size>BigInt(svg?2*MiB:Number.MAX_SAFE_INTEGER)) fail("Media size limit exceeded");
                const size=Number(stat.size);
                const prefix=await fill(handle,Buffer.alloc(svg?size:Math.min(size,4096)));
                // Some PF1 distribution assets named .jpg actually contain PNG bytes.
                if (format?.extension==="jpg" && mediaFormat("image.png")?.matches(prefix)) extension="png";
                else if (svg?!passiveSVG(prefix):!format.matches(prefix)) fail("Media does not match allowed format");
                const digest=svg?createHash("sha256").update(prefix).digest("hex"):await stream(handle,size);
                if (!stable(stat,await handle.stat({bigint:true}))) fail("Source changed while reading");
                const accepts=ext=>{
                  if (ext===extension) return true;
                  if (svg || !/^[a-z0-9]{1,8}$/.test(ext)) return false;
                  const candidate=mediaFormat(`media.${ext}`);
                  return candidate?.extension===ext && candidate.matches(prefix);
                };
                return {...await install(destination,handle,size,digest,extension,category,accepts),size,sha256:digest};
              }));
              if (!targets.has(copied.path)) targets.set(copied.path,copied.status);
              results.set(src,{path:copied.path,size:copied.size,sha256:copied.sha256,included:false,issue:""});
              break;
            } catch (error) {
              if (!located && absent(error)) continue;
              nativeFallback=false;
              issue="本地媒体无法安全复制，或目标回读校验失败；未覆盖。";
              break;
            }
          }
          if (!results.has(src) && nativeFallback) {
            builtinMedia++;
            results.set(src,old);
          }
        }
      }
      if (!results.has(src)) {
        unresolvedMedia++;
        results.set(src,{...old,issue});
      }
    }
  }
  await inDirectory(world,worldDir=>data?inDirectory(data,dataDir=>copy(worldDir,dataDir)):copy(worldDir));
  for (const row of rows) rewriteMedia(row,src=>results.get(src)?.path??src);
  const media=new Map();
  for (const entry of new Map([...original,...results]).values()) {
    if (!media.has(entry.path) || targets.has(entry.path) && !entry.issue) media.set(entry.path,entry);
  }
  return {rows,media:[...media.values()],stats:{
    copied:[...targets.values()].filter(status=>status==="copied").length,
    reused:[...targets.values()].filter(status=>status==="reused").length,builtinMedia,
    unresolvedMedia:unresolvedMedia+[...original.keys()].filter(path=>!references.has(path)).length
  }};
}

export async function withCopyOutput(selection,from,to,destination,use) {
  const output=resolve(to),dest=resolve(destination);
  const sources=[resolve(from),selection.world,selection.data,selection.automaticData].filter(Boolean);
  if (!/\.zip$/i.test(output) || sources.some(source=>inside(source,output) || inside(source,dest) || inside(dest,source)) ||
      inside(join(dest,target),output))
    fail("Outputs must be outside the source and separate from the media store");
  return inDirectory(dirname(output),async out=>inDirectory(dest,async data=>{
    if (await inspect(out,basename(output))) fail("Output already exists; refusing to overwrite");
    const {archive,report}=await use(data);
    await checkDir(out);
    const file=await open(child(out,basename(output)),fs.O_WRONLY|fs.O_CREAT|fs.O_EXCL|fs.O_NOFOLLOW,0o600);
    try {await file.writeFile(archive);}
    finally {await file.close();}
    return report;
  }));
}
