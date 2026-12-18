import { existsSync, readFileSync, readdirSync } from "node:fs";
import { dirname, join, relative, resolve } from "node:path";
import GithubSlugger from "github-slugger";
import { marked } from "marked";
import { expect, it } from "vitest";

function* markdownFiles(dir) {
  for (const entry of readdirSync(dir, {withFileTypes:true})) {
    const path = join(dir, entry.name);
    if (entry.isDirectory() && !entry.name.startsWith(".") &&
        !["node_modules", "dist", "coverage", "resource", "tmp", "temp", "backups", "Backups"].includes(entry.name))
      yield* markdownFiles(path);
    if (entry.isFile() && /\.md$/i.test(entry.name)) yield resolve(path);
  }
}

function index(markdown) {
  const slugs = new GithubSlugger(), anchors = new Set(), links = [];
  const plain = tokens => tokens.map(t => t.tokens ? plain(t.tokens) : t.type === "html" ? "" : t.text).join("");
  marked.walkTokens(marked.lexer(markdown), token => {
    if (token.type === "link" || token.type === "image") links.push(token.href);
    if (token.type === "heading") anchors.add(slugs.slug(plain(token.tokens)));
    if (token.type === "html") {
      for (const [, key, value] of token.text.matchAll(/\b(href|src|id|name)=["']([^"']+)["']/gi))
        if (["href", "src"].includes(key.toLowerCase())) links.push(value);
        else anchors.add(value);
    }
  });
  return {anchors, links};
}

it("resolves repository Markdown links, images, references and local heading fragments", () => {
  const docs = new Map([...markdownFiles(".")].map(file => [file, index(readFileSync(file, "utf8"))]));
  const errors = [];
  for (const [file, {links}] of docs) for (const link of links) {
    if (/^(?:[a-z][a-z0-9+.-]*:|\/\/)/i.test(link)) continue;
    const [path, hash] = link.split("#");
    const name = decodeURIComponent(path.split("?")[0]);
    const target = name ? resolve(dirname(file), name) : file;
    if (relative(".", target).startsWith("..") || !existsSync(target) ||
        (hash && /\.md$/i.test(target) && !docs.get(target)?.anchors.has(decodeURIComponent(hash))))
      errors.push(`${relative(".", file)} → ${link}`);
  }
  expect(errors).toEqual([]);
}, 15000);

it("keeps the candidate changelog and import/export versions aligned", () => {
  const json = path => JSON.parse(readFileSync(path, "utf8"));
  const {version} = json("package.json");
  const system = json("public/system.json");
  expect(system.changelog).toBe(`RELEASE_NOTES_v${version}.md`);
  expect(readdirSync(".").filter(file => /^RELEASE_NOTES_v.*\.md$/.test(file))).toEqual([system.changelog]);
  for (const manifest of [system, json("exporter/module.json")]) {
    expect(manifest.version).toBe(version);
    expect(manifest.download).toContain(`/v${version}/`);
  }
  const lock = json("package-lock.json");
  expect(lock.version).toBe(version);
  expect(lock.packages[""].version).toBe(version);
});
