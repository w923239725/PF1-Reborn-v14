import { readFileSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { marked } from "marked";
import ts from "typescript";
import { afterEach, expect, it, vi } from "vitest";
import { stages } from "../src/lifecycle";
import { currentTheme } from "../src/sdk/skin";

const text = file => readFileSync(file, "utf8");
const system = JSON.parse(text("public/system.json"));
const manuals = ["docs/MODDING.md", "docs/MODDING.en.md"];

// JS arity alone cannot distinguish trailing options, defaults or parameter types.
// Resolve shorthand exports to their declarations without loading a second type checker.
function signatures() {
  const parse = file => ts.createSourceFile(file, text(file), ts.ScriptTarget.Latest, true);
  const entry = parse("src/integrations.ts");
  const declarations = new Map();
  for (const statement of entry.statements) {
    if (ts.isFunctionDeclaration(statement)) declarations.set(statement.name.text, statement);
    if (!ts.isImportDeclaration(statement) || statement.importClause?.isTypeOnly) continue;
    const bindings = statement.importClause?.namedBindings;
    if (!bindings || !ts.isNamedImports(bindings)) continue;
    const file = resolve(dirname(entry.fileName), `${statement.moduleSpecifier.text}.ts`);
    const source = parse(file);
    for (const spec of bindings.elements) {
      const fn = source.statements.find(s => ts.isFunctionDeclaration(s) &&
        s.name?.text === (spec.propertyName ?? spec.name).text);
      if (fn) declarations.set(spec.name.text, fn);
    }
  }
  const api = entry.statements.filter(ts.isVariableStatement).flatMap(s => s.declarationList.declarations)
    .find(d => d.name.getText() === "apiV1").initializer.arguments[0];
  return new Map(api.properties.flatMap(property => {
    const name = property.name.text;
    const fn = ts.isMethodDeclaration(property) ? property : declarations.get(name);
    if (!fn) return [];
    const async = fn.modifiers?.some(m => m.kind === ts.SyntaxKind.AsyncKeyword);
    const args = fn.parameters.map(p => p.getText().replace(/\s/g, "")).join(",");
    const firstDefault = fn.parameters.findIndex(p => p.initializer);
    return [[name, {signature:`${async ? "async " : ""}${name}(${args})`,
      arity:firstDefault < 0 ? fn.parameters.length : firstDefault}]];
  }));
}

const expected = signatures();
afterEach(() => vi.unstubAllGlobals());

it.each(manuals)("N06: %s matches the published API and runs and unloads its actual example", async file => {
  const markdown = text(file);
  const tokens = marked.lexer(markdown);
  const [manifest, script] = tokens.filter(token => token.type === "code");
  const mod = {...JSON.parse(manifest.text), active:true};
  const ready = [];
  vi.stubGlobal("Hooks", {on:vi.fn(), once:(name, fn) => {
    expect(name).toBe("ready");
    ready.push(fn);
  }});
  vi.stubGlobal("game", {system:{id:system.id}, modules:new Map([[mod.id, mod]]),
    settings:{register:vi.fn(), get:(_, key) => key === "theme" ? `${mod.id}--lake` : undefined}});
  vi.stubGlobal("foundry", {documents:{Combat:class {}}});
  const {initIntegrations} = await import("../src/integrations");
  initIntegrations();
  const api = game.system.api.v1;
  expect(Object.isFrozen(api)).toBe(true);
  expect(api.version).toBe(1);
  expect(Object.keys(api).sort()).toEqual(["version","preferences","themeTokens",...expected.keys()].sort());
  const index = marked.lexer(text("docs/FEATURE_INDEX.md"));
  const members = index.find(t => t.type === "table" && t.header[0].text.includes("Member"));
  expect(members.rows.map(([cell]) => cell.tokens[0].text).sort()).toEqual(Object.keys(api).sort());
  const rows = tokens.find(t => t.type === "table").rows.map(([cell]) => cell.tokens[0].text);
  expect(rows.sort()).toEqual([...expected.values()].map(v => v.signature).sort());
  for (const [name, {arity}] of expected) {
    expect(api[name], name).toBeTypeOf("function");
    expect(api[name].length, name).toBe(arity);
  }
  for (const key of ["preferences", "themeTokens"]) {
    expect(Object.isFrozen(api[key])).toBe(true);
    expect(markdown).toContain(`\`${key}\``);
  }
  for (const key of [...api.themeTokens, ...stages]) expect(markdown).toContain(`\`${key}\``);
  for (const [family, types] of Object.entries(system.documentTypes))
    for (const key of Object.keys(types)) expect(markdown).toContain(`\`${family}.${key}\``);

  expect(mod.esmodules).toEqual(["main.mjs"]);
  expect(currentTheme()).toBe("fantasy");
  const url = `data:text/javascript,${encodeURIComponent(script.text)}#${file}`;
  await import(/* @vite-ignore */ url);
  expect(ready).toHaveLength(1);
  try {
    ready[0]();
    expect(currentTheme()).toBe("reborn-notes--lake");
    mod.api.stop();
    mod.api.stop();
    expect(currentTheme()).toBe("fantasy");
    ready[0](); // A leaked panel would reject its duplicate ID.
    expect(currentTheme()).toBe("reborn-notes--lake");
  } finally {
    mod.api?.stop();
  }
});
