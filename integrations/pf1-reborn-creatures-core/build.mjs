import { compilePack } from "@foundryvtt/foundryvtt-cli";
import { zipSync } from "fflate";
import { runnerImport } from "vite";
import { mkdir, mkdtemp, readFile, readdir, rename, rm, writeFile } from "node:fs/promises";
import { join, resolve } from "node:path";
import { checkCoreDocument, validatedCore, validateCreatureIcons } from "../../tools/validate-creatures.mjs";

const {templates,manifest,license}=await validatedCore();
await validateCreatureIcons();
const {module:{nativeActor}}=await runnerImport("./integrations/pf1-reborn-creatures-core/actors.ts",{configFile:false});
const dist=resolve("dist"),id=manifest.id,archive=id+".zip";
await mkdir(dist,{recursive:true});
const stage=await mkdtemp(join(dist,`.${id}-`));
const dir=join(stage,id),pack=join(dir,"packs/actors"),src=join(stage,"records");
try {
  await mkdir(src);
  await mkdir(join(dir,"packs"),{recursive:true});
  for (const t of templates) {
    const doc=nativeActor(t);
    checkCoreDocument(doc,t);
    await writeFile(join(src,`${doc._id}.json`),JSON.stringify(doc),{flag:"wx"});
  }
  await compilePack(src,pack);
  const files={};
  for (const f of await readdir(pack)) {
    if (/^(?:LOG(?:\.old)?|LOCK)$/.test(f)) {
      await rm(join(pack,f));
      continue;
    }
    if (!/^(?:CURRENT|MANIFEST-\d+|\d+\.(?:ldb|log|sst))$/.test(f)) throw Error(`Unexpected pack file: ${f}`);
    files[`${id}/packs/actors/${f}`]=await readFile(join(pack,f));
  }
  for (const [f,bytes] of [["module.json",JSON.stringify(manifest)],["OGL-1.0a.txt",license]]) {
    const data=Buffer.from(bytes);
    files[`${id}/${f}`]=data;
    await writeFile(join(dir,f),data);
  }
  await writeFile(join(stage,archive),zipSync(files));
  await rm(join(dist,id),{recursive:true,force:true});
  await rename(dir,join(dist,id));
  await rename(join(stage,archive),join(dist,archive));
  console.log(`Built ${archive}: ${templates.length} NPCs, ${Object.keys(files).length} members`);
} finally {
  await rm(stage,{recursive:true,force:true});
}
