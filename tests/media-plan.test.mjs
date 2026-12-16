import { parseFragment } from "parse5";
import { describe, expect, it } from "vitest";
import { mediaPlan, mediaSummary } from "../src/exchange/media-plan";

const MiB = 1024 * 1024;
const row = (path, size = null, included = false, issue = "") =>
  Object.freeze({ path, size, included, issue, sha256: null });

describe("media migration checklist and summary", () => {
  it("counts each outcome and lists decoded files by exact directory and copy action", () => {
    const rows = Object.freeze([
      row("worlds/lantern-lab/%E5%9C%B0%E5%9B%BE/%E7%BA%B8%E6%A1%A5%20A.png", 1024),
      row("worlds/lantern-lab/地图/剪影.webp", 512, true),
      row("art/loop.ogg"),
      row("systems/clock-kit/art/dial.webp", 90),
      row("modules/harbor-kit/tiles/lamp.png", 120),
      row("icons/svg/origami.svg", 40),
      row("art/licensed-fixture/pier.webp", 70),
      row("art/missing.png", null, false, "资源不可用（HTTP 404）。")
    ]);
    const summary = mediaSummary(rows);
    expect(summary).toContain("1856 B；体积未知 / Unknown size: 2");
    expect(summary).toContain("Bundled: 1；需手动复制 / Copy manually: 5；仅引用 / Reference only: 1");
    expect(summary).toContain("Invalid or not found: 1");
    for (const root of ["Data/worlds/lantern-lab/", "Data/systems/clock-kit/", "Data/modules/harbor-kit/",
      "Data/art/", "icons/"]) {
      expect(summary).toContain(`<code>${root}</code>`);
    }
    expect(summary).not.toContain("纸桥");

    const checklist = mediaPlan(rows);
    expect(checklist).toContain("Data/worlds/lantern-lab/地图/ — 2 项 / entries；1536 B");
    const copy = checklist.split("\n需手动复制 / Copy manually: 5\n")[1].split("\n内置、软件包或授权")[0];
    expect(copy).toContain("Data/worlds/lantern-lab/地图/纸桥 A.png");
    expect(copy).toContain("Data/art/loop.ogg — 体积未知 / Unknown size");
    expect(copy).not.toMatch(/剪影|icons|missing/);
    expect(copy).toContain("Data/systems/clock-kit/art/dial.webp");
    expect(copy).toContain("Data/modules/harbor-kit/tiles/lamp.png");
    expect(checklist).toContain("icons/svg/origami.svg");
    expect(checklist).toContain("Data/art/licensed-fixture/pier.webp");
    expect(checklist).toContain("Data/art/missing.png");
    expect(checklist).toContain("可先复制再导入，也可先导入再复制");
    expect(checklist).toContain("不要复制数据库、宏或整个世界、系统或模块目录");
    expect(checklist).toContain("30 MiB/文件 (per file), 85 MiB/合计 (total), 4090 项 (entries)");
  });

  it("escapes the HTML summary and omits untrusted issues and unsafe paths from both formats", () => {
    const rows = [
      row("纸海%20%26%20O%27Pine/ink.png", 100, false, "无法确认打包：FIXTURE_PRIVATE <img>"),
      row("art/faded.png", null, false, "FIXTURE_PRIVATE <script>bad</script> /example/private/session.png"),
      row("/example/private/ABSOLUTE_ADDRESS.png", 200, true),
      row(String.raw`C:\fixture\WINDOWS_ADDRESS.png`, 200),
      row("https://invalid.test/REMOTE_ADDRESS.png?key=SYNTHETIC_TOKEN"),
      row("art/%2e%2e/TRAVERSAL_ADDRESS.png"),
      row("art/NEW_LINE%E2%80%A8ADDRESS.png"),
      row("art/%3Cimg%20src=x%3E.png")
    ];
    const summary = mediaSummary(rows);
    const checklist = mediaPlan(rows);
    expect(summary).toContain("<code>Data/纸海 &amp; O&#39;Pine/</code>");
    expect(checklist).toContain("Data/纸海 & O'Pine/ink.png");
    expect(checklist).toContain("Data/art/faded.png");
    expect(summary).toContain("100 B；体积未知 / Unknown size: 7");
    expect(summary).toContain("Invalid or not found: 7");
    for (const output of [summary, checklist]) {
      expect(output).not.toMatch(/FIXTURE_PRIVATE|<img|<script|\/example\/private|ADDRESS|SYNTHETIC_TOKEN/);
    }
    const pending = [...parseFragment(summary).childNodes];
    while (pending.length) {
      const node = pending.pop();
      if (node.tagName) {
        expect(["p", "details", "summary", "ul", "li", "code", "br"]).toContain(node.tagName);
        expect(node.attrs).toEqual([]);
      }
      pending.push(...(node.childNodes ?? []));
    }
  });

  it("recommends lightweight mode at 85 MiB or for package references, not for small local or built-in media", () => {
    for (const render of [mediaPlan, mediaSummary]) {
      const local = [row("art/large-1.png", 30 * MiB), row("art/large-2.png", 30 * MiB)];
      expect(render([...local, row("art/large-3.png", 25 * MiB - 1)])).not.toContain("模式 A");
      expect(render([...local, row("art/large-3.png", 25 * MiB)])).toContain("模式 A");
      for (const path of ["systems/lantern-fixture/art/ink.png", "modules/lantern-fixture/art/ink.png"]) {
        expect(render([row(path, 10)])).toContain("--copy-media");
      }
      expect(render([row("icons/origami.svg", 8)])).not.toContain("模式 A");
      expect(render([])).toContain("0 B；体积未知 / Unknown size: 0");
    }
  });
});
