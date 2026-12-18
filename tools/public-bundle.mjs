import { readdir, readFile } from "node:fs/promises";
import { join, relative, resolve } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import ts from "typescript";
import { checkPublicData } from "./validate-content.mjs";

async function collectFiles(root, directory, files) {
  for (const entry of await readdir(directory, { withFileTypes: true })) {
    const file = join(directory, entry.name);
    if (entry.isDirectory()) await collectFiles(root, file, files);
    else if (entry.isFile()) files.add(file);
    else if (entry.isSymbolicLink()) throw Error(`${relative(root, file)}: symlinks are not allowed in the public bundle`);
  }
}

function checkReferences(source, file, name, files) {
  const module = ts.createSourceFile(name, source, ts.ScriptTarget.Latest, false, ts.ScriptKind.JS);
  if (module.parseDiagnostics.length) {
    const detail = ts.flattenDiagnosticMessageText(module.parseDiagnostics[0].messageText, "\n");
    throw Error(`${name}: cannot parse bundled JavaScript: ${detail}`);
  }
  const importer = pathToFileURL(file);

  function visit(node) {
    let target;
    if (ts.isImportDeclaration(node) || ts.isExportDeclaration(node)) {
      target = node.moduleSpecifier;
    } else if (ts.isCallExpression(node) && node.expression.kind === ts.SyntaxKind.ImportKeyword) {
      target = node.arguments[0];
      while (target && ts.isParenthesizedExpression(target)) target = target.expression;
      // A computed specifier could point outside the package or at a missing file.
      if (!target || !ts.isStringLiteralLike(target)) throw Error(`${name}: Cannot verify non-literal dynamic import`);
    }
    if (target && /^\.\.?(?:\/|$)/.test(target.text)) {
      const specifier = target.text;
      let path;
      try {
        path = fileURLToPath(new URL(specifier, importer));
      } catch (cause) {
        throw Error(`${name}: invalid relative module reference ${JSON.stringify(specifier)}`, { cause });
      }
      if (!files.has(path) || !/\.m?js$/.test(path)) {
        throw Error(`${name}: relative module reference ${JSON.stringify(specifier)} must point to a .js or .mjs file in the package`);
      }
    }
    ts.forEachChild(node, visit);
  }

  visit(module);
}

export async function checkPublicBundle(directory) {
  const root = resolve(directory);
  const files = new Set();
  await collectFiles(root, root, files);
  if (!files.has(join(root, "main.mjs"))) throw Error("Missing public bundle entry: main.mjs");

  for (const file of files) {
    if (!/\.(?:js|mjs)$/.test(file)) continue;
    const name = relative(root, file);
    const source = await readFile(file, "utf8");
    try {
      checkPublicData(source);
    } catch (cause) {
      throw Error(`${name}: ${cause.message}`, { cause });
    }
    checkReferences(source, file, name, files);
  }
}
