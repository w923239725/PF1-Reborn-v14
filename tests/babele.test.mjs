import { expect, it, vi } from "vitest";
import { convertBabele } from "../src/legacy/babele";
import { baseline } from "../src/spells/schema";

const haste = "f18a950349aacf5a";
const greaterDispel = "a6f7dfaa02506a71";
const slow = "31b4f85a519cd008";

it("converts array entries by frozen legacy ID before considering English names", () => {
  const result = convertBabele({ label: "法术", entries: [
    { id: "s9amdo5398alb5p0", originalName: "Slow", name: "加速术", description: "提升速度。" },
    { _id: "jcr72piqo6g549e1", id: "Haste", name: "缓慢术" },
    { id: "unknown-id", originalName: "Greater Dispel Magic", name: "高等解除魔法" }
  ] });
  expect(result).toEqual({
    entries: { [haste]: { name: "加速术", description: "提升速度。" },
      [slow]: { name: "缓慢术" }, [greaterDispel]: { name: "高等解除魔法" } },
    issues: []
  });
});

it("converts dictionary keys containing IDs, canonical names and catalog aliases", () => {
  expect(convertBabele({ entries: {
    "s9amdo5398alb5p0": { name: "加速术" },
    "  dIsPeL  mAgIc,   gReAtEr  ": { name: "高等解除魔法" },
    "Hero’s Defiance": { name: "英雄抗争" },
    "summon-monster-3": { name: "三级怪物召唤术" }
  } })).toEqual({
    entries: { [haste]: { name: "加速术" }, [greaterDispel]: { name: "高等解除魔法" },
      a0529659fddea0f4: { name: "英雄抗争" }, d62c915d1c67c4c6: { name: "三级怪物召唤术" } },
    issues: []
  });
});

it("lists unknown and ambiguous matches without guessing or using the translated name", () => {
  const hasteRow = baseline.find(row => row.docId === haste);
  const slowRow = baseline.find(row => row.docId === slow);
  const { entries, issues } = convertBabele({ entries: [
    { id: "Haste", name: "加速术" },
    { id: "s9amdo5398alb5p0", _id: "jcr72piqo6g549e1", name: "冲突" },
    { id: "Not a catalog spell", name: "Slow" },
    { id: "jcr72piqo6g549e1", name: "缓慢术" }
  ] }, [hasteRow, { ...slowRow, legacyName: "Haste" }]);
  expect(entries).toEqual({ [slow]: { name: "缓慢术" } });
  expect(issues).toEqual([
    expect.stringMatching(/entries\[0\].*歧义/),
    expect.stringMatching(/entries\[1\].*歧义/),
    expect.stringMatching(/entries\[2\].*Not a catalog spell.*未知/)
  ]);
});

it("deduplicates identical text but withholds all conflicting translations", () => {
  const { entries, issues } = convertBabele({ entries: [
    { id: "s9amdo5398alb5p0", name: "加速术" },
    { id: "Haste", name: "加速术", description: "不同的说明" },
    { id: "Haste", name: "加速术" },
    { id: "jcr72piqo6g549e1", name: "缓慢术", description: "<p>降低速度。</p>" },
    { id: "Slow", name: "缓慢术", description: "降低速度。" }
  ] });
  expect(entries).toEqual({ [slow]: { name: "缓慢术", description: "降低速度。" } });
  expect(issues).toEqual([expect.stringMatching(/entries\[0\].*entries\[1\].*entries\[2\].*冲突/)]);
});

it("outputs only display text and ignores scripts, macros, formulas and nested data", () => {
  expect(convertBabele({ entries: [{
    id: "jcr72piqo6g549e1",
    name: "<b>缓慢术</b><img src=x onerror=\"run('>')\">",
    description: "<p>效果&nbsp;说明</p><script>doNotKeep()</script>" +
      "<p>减速 &#50; 米。[[/r 1d6]] @Macro[Danger]{运行}</p>" +
      "&lt;script&gt;encodedScript()&lt;/script&gt;",
    script: "doNotKeep()", macro: "Danger", formula: "1d6",
    system: { description: { value: "not on the whitelist" } },
    "description.value": "not on the whitelist"
  }] })).toEqual({ entries: { [slow]: { name: "缓慢术", description: "效果 说明\n减速 2 米。" } }, issues: [] });
});

it("skips dangerous keys, inherited fields, and accessors without invoking them", () => {
  const getName = vi.fn(() => "不读取");
  const ownAccessor = Object.defineProperty({ id: "Slow" }, "name", { get: getName });
  const dictionary = JSON.parse('{"__proto__":{"id":"Haste","name":"坏"},"constructor":{"id":"Haste","name":"坏"},' +
    '"prototype":{"id":"Haste","name":"坏"}}');
  dictionary.Slow = ownAccessor;
  dictionary.Haste = Object.assign(Object.create({ description: "不读取" }), {
    name: "加速术", description: { value: "也不读取" }
  });
  const { entries, issues } = convertBabele({ entries: dictionary });
  expect(entries).toEqual({ [haste]: { name: "加速术" } });
  expect(Object.getPrototypeOf(entries)).toBeNull();
  expect(issues.filter(issue => issue.includes("危险键"))).toHaveLength(3);
  expect(issues).toContainEqual(expect.stringMatching(/Slow.*缺少/));
  expect(getName).not.toHaveBeenCalled();
  expect(convertBabele(Object.create({ entries: dictionary })).issues).toHaveLength(1);
});
