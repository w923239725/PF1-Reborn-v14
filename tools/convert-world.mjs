import { constants, openAsBlob } from "node:fs";
import { lstat, open, opendir, realpath, unlink } from "node:fs/promises";
import { basename, dirname, join, relative, resolve, sep } from "node:path";
import { pathToFileURL } from "node:url";
import { runnerImport } from "vite";
import { CopyError, copyReferencedMedia, readWorldDatabases, selectCopyWorld, withCopyOutput } from "./copy-media.mjs";
import { readLevel } from "./world-level.mjs";

const MiB=1024*1024;
const usage=`npm run convert:world -- <输入.zip或目录> -o <输出迁移包.zip> [--media] [--core-version 9|10|11|12|13|14]
npm run --silent convert:world -- <已解压世界、模块或Data目录> -o <输出迁移包.zip> --copy-media <v14的Data目录> [--data-root <源Data目录>] [--core-version 9|10|11|12|13|14]
--copy-media 仅限 Linux/procfs，不与 --media 同用。只复制有权迁移的本地引用；多世界须指定世界目录。
媒体按分类存入 pf1-reborn-media，也可复用经校验的旧路径。--media 超过 85 MiB 时另写 -media-part2.zip 等分卷，导入时请按顺序选择全部分卷。`;
const load=async key=>(await runnerImport(`./src/exchange/${key}.ts`,{configFile:false})).module;

async function bytes(path,max) {
  const file=await open(path,constants.O_RDONLY|constants.O_NOFOLLOW|constants.O_NONBLOCK);
  try {
    const stat=await file.stat();
    if (!stat.isFile() || stat.size>max) throw new Error("Not a regular file or exceeds input limit");
    const result=new Uint8Array(stat.size);
    let offset=0;
    while (offset<result.length) {
      const {bytesRead}=await file.read(result,offset,result.length-offset,offset);
      if (!bytesRead) throw new Error("Source changed while reading");
      offset+=bytesRead;
    }
    const after=await file.stat();
    if (after.size!==stat.size || after.mtimeMs!==stat.mtimeMs) throw new Error("Source changed while reading");
    return result;
  } finally {await file.close();}
}

export async function readDirectory(root,safe) {
  const files=new Map(),names=new Set();
  let remaining=512*MiB;
  async function visit(dir,depth) {
    if (depth>32 || await realpath(dir)!==dir) throw new Error("Directory is too deep or contains links");
    for await (const entry of await opendir(dir)) {
      if (names.size>=65535) throw new Error("Source exceeds 65535 directory entries");
      const path=join(dir,entry.name);
      const key=relative(root,path).split(sep).join("/");
      const canonical=key.normalize("NFC").toLowerCase();
      if (!safe(key) || names.has(canonical) || entry.isSymbolicLink()) throw new Error("Invalid directory entry or input limit");
      names.add(canonical);
      if (entry.isDirectory()) await visit(path,depth+1);
      else if (entry.isFile()) {
        if (files.size>=20000) throw new Error("Source exceeds 20000 files");
        const buffer=await bytes(path,Math.min(remaining,128*MiB));
        remaining-=buffer.length;
        files.set(key,buffer);
      } else throw new Error("Unsupported file type");
    }
  }
  await visit(root,0);
  return files;
}

function summarize(m,rows,manualMedia=m.media.filter(x=>!x.included).length) {
  const counts={};
  for (const r of rows) counts[r.kind]=(counts[r.kind]??0)+1;
  return {sourceFormat:m.sourceFormat,sourceSystem:m.sourceSystem,importMode:m.importMode,core:m.core,systemVersion:m.systemVersion,records:m.count,counts,
    walls:rows.reduce((n,r)=>n+(r.scene?.walls.length??0),0),lights:rows.reduce((n,r)=>n+(r.scene?.lights?.length??0),0),
    review:rows.filter(r=>r.notes.length).length,media:m.media.length,included:m.media.filter(x=>x.included).length,manualMedia};
}

async function convertAndCopy(from,to,{copyMedia,dataRoot,coreVersion}) {
  const selection=await selectCopyWorld(from,dataRoot);
  return withCopyOutput(selection,from,to,copyMedia,async destination=>{
    const [{safeSourcePath},{convertSource},{readZip,makeZip},mediaAPI,{rewriteMedia,mediaCategories}]=await Promise.all(
      ["zip","offline/convert","contract","media","visual"].map(load));
    if (![mediaAPI.normalizeMedia,mediaAPI.mediaFormat,mediaAPI.passiveSVG,rewriteMedia,mediaCategories].every(fn=>typeof fn==="function"))
      throw new CopyError("Media migration interfaces unavailable");
    const {files,worldId}=await readWorldDatabases(selection.world,safeSourcePath);
    const transfer=await readZip(await convertSource(files,false,readLevel,coreVersion));
    const {rows,media,stats}=await copyReferencedMedia(transfer,{...selection,worldId},destination,{...mediaAPI,rewriteMedia,mediaCategories});
    const {count,recordsHash,...manifest}=transfer.manifest;
    const archive=await makeZip({...manifest,media},rows,{});
    const checked=await readZip(archive);
    return {archive,report:{...summarize(checked.manifest,checked.rows,stats.unresolvedMedia),...stats}};
  });
}

export async function convertWorld(from,to,options=false) {
  const {include=false,copyMedia,dataRoot,coreVersion}=typeof options==="boolean"?{include:options}:options;
  if (dataRoot && !copyMedia || copyMedia && include) throw new CopyError("Invalid media conversion options");
  if (copyMedia) return convertAndCopy(from,to,{copyMedia,dataRoot,coreVersion});
  const source=resolve(from),stat=await lstat(source);
  if (stat.isSymbolicLink() || (!stat.isDirectory() && !stat.isFile())) throw new Error("Invalid input type");
  const input=await realpath(source);
  const output=join(await realpath(dirname(resolve(to))),basename(to));
  if (!/\.zip$/i.test(output) || input===output || stat.isDirectory() && output.startsWith(input+sep))
    throw new Error("Output must be a separate ZIP outside the source");
  const {decodeSourceZip,safeSourcePath}=await load("zip");
  const files=stat.isDirectory()?await readDirectory(input,safeSourcePath):await decodeSourceZip(await bytes(input,512*MiB));
  const {convertVolumes}=await load("offline/convert");
  const plan=await convertVolumes(files,include,readLevel,coreVersion);
  const {readBundle}=await load("bundle");
  const written=[];
  try {
    for await (const archive of plan.parts()) {
      const path=written.length?output.replace(/\.zip$/i,`-media-part${written.length+1}.zip`):output;
      const file=await open(path,"wx",0o600);
      try {
        const {dev,ino}=await file.stat();
        written.push({path,dev,ino});
        await file.writeFile(archive);
      } finally {await file.close();}
    }
    const {manifest,rows}=await readBundle(await Promise.all(written.map(f=>openAsBlob(f.path))));
    return {...summarize(manifest,rows),volumes:plan.count};
  } catch (error) {
    for (const {path,dev,ino} of written) {
      try {
        const current=await lstat(path);
        if (dev===current.dev && ino===current.ino) await unlink(path);
      } catch (cleanup) {
        if (cleanup?.code!=="ENOENT") console.warn("未能清理部分分卷，请核对输出目录。",cleanup?.code);
      }
    }
    throw error;
  }
}

function parseOptions(args) {
  if (args.length<3 || args[1]!=="-o" || !args[0] || !args[2]) return;
  const options={};
  const flags=new Map([["--media","include"],["--copy-media","copyMedia"],["--data-root","dataRoot"],["--core-version","coreVersion"]]);
  for (let i=3;i<args.length;i++) {
    const key=flags.get(args[i]);
    if (!key || Object.hasOwn(options,key)) return;
    if (key==="include") options.include=true;
    else {
      const value=args[++i];
      if (!value || value.startsWith("-")) return;
      if (key==="coreVersion" && !/^(9|1[0-4])$/.test(value)) return;
      options[key]=key==="coreVersion"?Number(value):value;
    }
  }
  if (options.include && options.copyMedia || options.dataRoot && !options.copyMedia) return;
  return options;
}

if (process.argv[1] && pathToFileURL(process.argv[1]).href===import.meta.url) {
  const args=process.argv.slice(2);
  const options=parseOptions(args);
  if (args.length===1 && args[0]==="--help") console.log(usage);
  else if (!options) {
    console.error(usage);process.exitCode=1;
  } else {
    try {
      const report=await convertWorld(args[0],args[2],options);
      console.log(JSON.stringify(report));
      if (report.manualMedia) console.warn(options.copyMedia?
        "有未复制的媒体。请在输出包 manifest.json 的 media 清单核对。" :
        "有未打包媒体。请在输出包 manifest.json 的 media 清单核对路径、体积和原因（单件 30 MiB，每卷 85 MiB）。");
    } catch (error) {
      const reason=error?.code==="EEXIST"?"输出文件已存在，拒绝覆盖":error?.code==="ENOENT"?"输入文件或输出目录不存在":
        error?.name==="ZodError"?"数据字段或版本不受支持":
          (error instanceof CopyError || !options.copyMedia && error instanceof Error) && /^[a-zA-Z0-9 .:/,();-]{1,120}$/.test(error.message)?error.message:"请检查来源、版本和体积限制";
      console.error(`转换失败：${reason}`);process.exitCode=1;
    }
  }
}
