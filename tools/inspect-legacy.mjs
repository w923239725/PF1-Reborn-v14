import { readFileSync } from "node:fs";
import { inspectLegacyActor } from "../src/legacy/inspect.ts";

const file = process.argv[2];
if (!file) {
  console.error("请指定一个旧版角色 JSON 文件。");
  process.exitCode = 1;
} else {
  try {
    const source = JSON.parse(readFileSync(file, "utf8"));
    console.log(JSON.stringify(inspectLegacyActor(source), null, 2));
  } catch (error) {
    console.error(error instanceof SyntaxError ? "文件不是有效的 JSON。" : error.message);
    process.exitCode = 1;
  }
}
