import { readFile, writeFile } from "node:fs/promises";

const notices = await Promise.all(["fflate","zod","@noble/hashes","parse5","entities"].map(async name =>
  `${name}\n${await readFile(`node_modules/${name}/LICENSE`,"utf8")}`));
for (const dir of process.argv.slice(2)) {
  const included=dir.endsWith("-export")?notices.slice(0,2):notices;
  await writeFile(`${dir}/THIRD-PARTY.txt`,included.join("\n\n"));
}
