import { copyFile, readFile, writeFile } from "node:fs/promises";
import { checkPublicData } from "./validate-content.mjs";

const notices = await Promise.all(["fflate","zod","@noble/hashes","parse5","entities"].map(async name =>
  `${name}\n${await readFile(`node_modules/${name}/LICENSE`,"utf8")}`));
const sharedLegal = ["LICENSE","OGL-1.0a.txt"];
const systemDocs = ["README.md","README.en.md","ROADMAP.md","RELEASE_NOTES_v1.4.29.md"];

for (const file of [...sharedLegal,...systemDocs]) {
  checkPublicData(await readFile(file,"utf8"));
}
checkPublicData(notices);

for (const dir of process.argv.slice(2)) {
  const isExport = dir.endsWith("-export");
  const included = isExport ? notices.slice(0,3) : notices;
  await writeFile(`${dir}/THIRD-PARTY.txt`,included.join("\n\n"));
  for (const file of sharedLegal) await copyFile(file,`${dir}/${file}`);
  if (!isExport) {
    for (const file of systemDocs) await copyFile(file,`${dir}/${file}`);
  }
}
