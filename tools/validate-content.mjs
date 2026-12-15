import { runnerImport } from "vite";
import { readFile } from "node:fs/promises";
import { pathToFileURL } from "node:url";

export async function validated(file) {
  const {module:content}=await runnerImport("./src/content/catalog.ts",{configFile:false});
  const rows=file?content.validateContent(JSON.parse(await readFile(file,"utf8"))):content.catalog;
  return rows.map(content.packItem);
}
if (import.meta.url===pathToFileURL(process.argv[1]).href) {
  const items=await validated(process.argv[2]);
  console.log("PF1 Reborn | verified",items.length,"items",Object.fromEntries(
    Object.entries(Object.groupBy(items,e=>e.type)).map(([type,list])=>[type,list.length])));
}
