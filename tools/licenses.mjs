import { copyFile, mkdir, readFile, writeFile } from "node:fs/promises";
import { posix } from "node:path";
import { checkPublicData } from "./validate-content.mjs";

const notices = await Promise.all(["fflate","zod","@noble/hashes","parse5","entities"].map(async name =>
  `${name}\n${await readFile(`node_modules/${name}/LICENSE`,"utf8")}`));
const sharedLegal = ["LICENSE","OGL-1.0a.txt"];
const {changelog,url,version} = JSON.parse(await readFile("public/system.json","utf8"));
const systemDocs = ["README.md","README.en.md","ROADMAP.md","RELEASE_NOTES_v1.5.0.md",changelog,
  "docs/USER_GUIDE.md","docs/USER_GUIDE.en.md","docs/FEATURE_INDEX.md",
  "docs/MODDING.md","docs/MODDING.en.md","docs/p9-world-import-cli.md"];

// Keep the handbooks usable offline without shipping the audit log, source or historical files.
function packagedLinks(file, text) {
  return text.replace(/\]\(((?:\.\.\/)*(?:docs\/)?(?:archive\/|releases\/|review-ledger\.md|src\/|integrations\/)[^)\s]*)\)/g,
    (original, link) => {
      const target = posix.join(posix.dirname(file),link);
      return systemDocs.includes(target) ? original : `](${url}/${link.endsWith("/") ? "tree" : "blob"}/v${version}/${target})`;
    });
}

for (const file of sharedLegal) {
  checkPublicData(await readFile(file,"utf8"));
}
checkPublicData(notices);

for (const dir of process.argv.slice(2)) {
  const isExport = dir.endsWith("-export");
  const included = isExport ? notices.slice(0,3) : notices;
  await writeFile(`${dir}/THIRD-PARTY.txt`,included.join("\n\n"));
  for (const file of sharedLegal) await copyFile(file,`${dir}/${file}`);
  if (!isExport) {
    await mkdir(`${dir}/docs/releases`,{recursive:true});
    for (const file of systemDocs) {
      const text = packagedLinks(file,await readFile(file,"utf8"));
      checkPublicData(text);
      await writeFile(`${dir}/${file}`,text);
    }
  }
}
