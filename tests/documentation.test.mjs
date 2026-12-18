import { existsSync, readFileSync, readdirSync } from "node:fs";
import { dirname, join, relative, resolve, sep } from "node:path";
import GithubSlugger from "github-slugger";
import { marked } from "marked";
import { parseFragment } from "parse5";
import { expect, it } from "vitest";

const ignored = new Set(["node_modules", "dist", "coverage", "resource", "tmp", "temp", "backups", "Backups"]);
const skipDirectory = name => name.startsWith(".") || ignored.has(name);

function* markdownFiles(dir) {
  for (const entry of readdirSync(dir, {withFileTypes:true})) {
    const path = join(dir, entry.name);
    if (entry.isDirectory() && !skipDirectory(entry.name)) yield* markdownFiles(path);
    if (entry.isFile() && /\.md$/i.test(entry.name)) yield resolve(path);
  }
}

function index(markdown) {
  const slugs = new GithubSlugger(), anchors = new Set(), links = [];
  const plain = tokens => tokens.map(t => t.tokens ? plain(t.tokens) : t.type === "html" ? "" : t.text).join("");
  function visit(node) {
    for (const {name, value} of node.attrs ?? []) {
      if (name === "href" || name === "src") links.push(value);
      if (name === "id" || (name === "name" && node.tagName === "a")) anchors.add(value);
    }
    node.childNodes?.forEach(visit);
  }
  marked.walkTokens(marked.lexer(markdown), token => {
    if (token.type === "link" || token.type === "image") links.push(token.href);
    if (token.type === "heading") anchors.add(slugs.slug(plain(token.tokens)));
    if (token.type === "html") visit(parseFragment(token.text));
  });
  return {anchors, links};
}

function brokenLinks(docs, exists = existsSync) {
  const errors = [];
  for (const [file, {links}] of docs) for (const link of links) {
    if (/^(?:[a-z][a-z0-9+.-]*:|\/\/)/i.test(link)) continue;
    const split = link.indexOf("#");
    const path = split < 0 ? link : link.slice(0, split);
    const hash = split < 0 ? "" : link.slice(split + 1);
    const name = decodeURIComponent(path.split("?")[0]);
    const target = name ? resolve(dirname(file), name) : file;
    if (relative(".", target).split(sep).some(skipDirectory) || !exists(target) ||
        (hash && /\.md$/i.test(target) && !docs.get(target)?.anchors.has(decodeURIComponent(hash))))
      errors.push(`${relative(".", file)} → ${link}`);
  }
  return errors;
}

it("resolves repository Markdown links, images, references and local heading fragments", () => {
  const docs = new Map([...markdownFiles(".")].map(file => [file, index(readFileSync(file, "utf8"))]));
  expect(brokenLinks(docs)).toEqual([]);
}, 15000);

it("distinguishes real HTML anchors and spaced attributes from comments and partial fragments", () => {
  const file = resolve("README.md");
  const page = index(`# OK

<!-- <a id="ghost" href="ignored.md"></a> -->
<div><a name = 'legacy'></a><span id="two#parts"></span></div>

[heading](#ok) [named](#legacy) [full](#two#parts) [comment](#ghost) [partial](#ok#extra)

<a href = "missing.md">Missing</a> <img src = 'missing.png'>
`);
  expect(brokenLinks(new Map([[file, page]]), target => target === file)).toEqual([
    "README.md → #ghost", "README.md → #ok#extra", "README.md → missing.md", "README.md → missing.png"
  ]);
});

it("rejects ignored directories even when local builds exist, but allows similarly named paths", () => {
  const file = resolve("docs/guide.md");
  const page = index("[ok](../distribution/readme.md) [build](../dist/) [report](coverage/index.html) [temp](../docs/../%74mp/file.md)");
  expect(brokenLinks(new Map([[file, page]]), () => true)).toEqual(
    ["../dist/", "coverage/index.html", "../docs/../%74mp/file.md"].map(link => `${relative(".", file)} → ${link}`)
  );
});

it("keeps the candidate changelog and import/export versions aligned", () => {
  const json = path => JSON.parse(readFileSync(path, "utf8"));
  const {version} = json("package.json");
  const system = json("public/system.json");
  expect(system.changelog).toBe(`docs/releases/RELEASE_NOTES_v${version}.md`);
  expect(existsSync(system.changelog)).toBe(true);
  expect(readdirSync(".").filter(file => /^RELEASE_NOTES_v.*\.md$/.test(file))).toEqual(["RELEASE_NOTES_v1.5.0.md"]);
  for (const manifest of [system, json("exporter/module.json")]) {
    expect(manifest.version).toBe(version);
    expect(manifest.download).toContain(`/v${version}/`);
  }
  const lock = json("package-lock.json");
  expect(lock.version).toBe(version);
  expect(lock.packages[""].version).toBe(version);
});
