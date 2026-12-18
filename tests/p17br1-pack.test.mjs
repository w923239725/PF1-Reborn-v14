import { join, resolve, sep } from "node:path";
import { beforeEach, expect, it, vi } from "vitest";

const { files, compilePack } = vi.hoisted(() => ({ files: new Map(), compilePack: vi.fn() }));
const root = resolve("dist/pf1-reborn");

vi.mock("@foundryvtt/foundryvtt-cli", () => ({ compilePack }));
vi.mock("../src/spells/size.ts", () => ({ sizeBuffs: [], sizeSpells: [] }));
vi.mock("../tools/validate-content.mjs", async (importOriginal) => ({
  ...(await importOriginal()),
  validated: async () => []
}));
vi.mock("node:fs/promises", async (importOriginal) => ({
  ...(await importOriginal()),
  async readdir(path) {
    const folder = resolve(path);
    const entries = new Map();
    for (const file of files.keys()) {
      if (!file.startsWith(`${folder}${sep}`)) continue;
      const [name, child] = file.slice(folder.length + 1).split(sep);
      entries.set(name, { name, isFile: () => !child, isDirectory: () => !!child, isSymbolicLink: () => false });
    }
    return [...entries.values()];
  },
  async readFile(path) {
    const file = resolve(path);
    if (!files.has(file)) throw Object.assign(new Error(`Missing fixture file: ${file}`), { code: "ENOENT" });
    return files.get(file);
  },
  mkdir: vi.fn(),
  mkdtemp: vi.fn(async () => "mock-pack-source"),
  rm: vi.fn(),
  writeFile: vi.fn()
}));

function bundle(sources) {
  for (const [path, source] of Object.entries(sources)) files.set(resolve(root, path), source);
  return import("../tools/pack.mjs");
}

beforeEach(() => {
  vi.resetModules();
  vi.clearAllMocks();
  files.clear();
});

it.each(["chunks/live.js", "chunks/deep/orphan.mjs"])("checks private data in the independent chunk %s", async (file) => {
  const outcome = bundle({
    "main.mjs": 'import "./chunks/live.js";',
    "chunks/live.js": "export {};",
    [file]: 'export const privateName = "Sarenrae";'
  });
  await expect(outcome).rejects.toThrow(join(file));
  await expect(outcome).rejects.toThrow("Private setting name");
  expect(compilePack).not.toHaveBeenCalled();
});

it.each([
  ['import "./missing.js";', "./missing.js"],
  ['import value from "./missing.js";', "./missing.js"],
  ['export { value } from "./missing.js";', "./missing.js"],
  ['export * from "./missing.js";', "./missing.js"],
  ['const lazy = () => import("./missing.js");', "./missing.js"],
  ['const lazy = () => import(`./missing.js`);', "./missing.js"],
  ['import "./directory";', "./directory"],
  ['import "./data.json";', "./data.json"],
  ['export * from "./data.json?file=ok.mjs";', "./data.json?file=ok.mjs"],
  ['export * from "../../outside.js";', "../../outside.js"]
])("rejects a non-file or out-of-package reference: %s", async (source, reference) => {
  const outcome = bundle({
    "main.mjs": "export {};",
    "chunks/orphan.js": source,
    "chunks/directory/index.js": "export {};",
    "chunks/data.json": "{}",
    "../outside.js": "export {};"
  });
  await expect(outcome).rejects.toThrow(join("chunks", "orphan.js"));
  await expect(outcome).rejects.toThrow(reference);
  expect(compilePack).not.toHaveBeenCalled();
});

it("rejects dynamic imports whose target cannot be checked statically", async () => {
  await expect(bundle({
    "main.mjs": 'const lazy = name => import(`./${name}.js`);'
  })).rejects.toThrow("Cannot verify non-literal dynamic import");
  expect(compilePack).not.toHaveBeenCalled();
});

it("allows existing targets and ignores lookalikes in comments, regexes and strings", async () => {
  await bundle({
    "main.mjs": `
      import "./chunks/feature.js";
      export { value } from "./value.mjs";
      // import "./not-an-import.js";
      const hint = 'export * from "./not-an-export.js";';
      const regex = /import\\(".\\/not-an-import.js"\\)/;
    `,
    "chunks/feature.js": `
      export * from "../value.mjs";
      const lazy = () => import(\`./nested/space%20file.js?mode=lazy#v1\`);
      const escaped = () => import("./nested/\\u0076alue.js");
    `,
    "chunks/nested/space file.js": "export {};",
    "chunks/nested/value.js": "export {};",
    "value.mjs": "export const value = 1;"
  });
  expect(compilePack).toHaveBeenCalled();
});

it("still requires the package entry even if other chunks exist", async () => {
  await expect(bundle({ "chunks/orphan.js": "export {};" })).rejects.toThrow("main.mjs");
  expect(compilePack).not.toHaveBeenCalled();
});
