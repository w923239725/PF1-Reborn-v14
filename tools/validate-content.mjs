import { runnerImport } from "vite";
import { readFile } from "node:fs/promises";
import { pathToFileURL } from "node:url";

export function checkPublicData(rows) {
  const text=JSON.stringify(rows).replace(/https?:\/\/[^"\\\s]+/gi,url=>decodeURIComponent(url))
    .normalize("NFKC").replace(/%20|[+_-]/gi," ");
  if (/\b(?:Cheliax|Wayang\s+Spellhunter|Golarion|Absalom|Varisia)\b/i.test(text))
    throw Error("Private setting name in distributed content; use the public alias and a hashed match key");
}
export async function validated(file) {
  const {module:content}=await runnerImport("./src/content/catalog.ts",{configFile:false});
  const rows=file?content.validateContent(JSON.parse(await readFile(file,"utf8"))):content.catalog;
  checkPublicData(rows);
  return rows.map(content.packItem);
}
if (import.meta.url===pathToFileURL(process.argv[1]).href) {
  const items=await validated(process.argv[2]);
  console.log("PF1 Reborn | verified",items.length,"items",Object.fromEntries(
    Object.entries(Object.groupBy(items,e=>e.type)).map(([type,list])=>[type,list.length])));
}
