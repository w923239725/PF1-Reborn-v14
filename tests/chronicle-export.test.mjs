import { describe, expect, it } from "vitest";
import { projection, render, select } from "../src/chronicle/export";

const epoch = Date.parse("2026-01-02T03:04:05.000Z");
const pub = { gm: false, brief: false, zh: false };
const brief = { ...pub, brief: true };
const formats = ["md", "txt", "json", "csv"];
const row = (id, patch = {}) => ({ id, kind: "note", text: id, at: epoch, time: 12, secret: false, ...patch });
const chapter = (id, patch) => row(id, { kind: "chapter", ...patch });
const ids = rows => rows.map(r => r.id);
const json = (rows, view = pub) => JSON.parse(render(rows, view, "json"));

describe("chronicle selection", () => {
  it("does not split a public chapter at an invisible private marker",()=>{
    const rows=[chapter("public"),row("before"),chapter("private",{secret:true}),row("after")];
    expect(ids(select(rows,{chapters:["public"]},false))).toEqual(["public","before","after"]);
    expect(ids(select(rows,{chapters:["private"]},false))).toEqual([]);
    expect(ids(select(rows,{chapters:["private"]},true))).toEqual(["private","after"]);
  });
  it("intersects inclusive game time, real time and chapter IDs in insertion order", () => {
    const rows = Object.freeze([
      row("prelude", { time: 8 }),
      chapter("a", { text: "same chapter title", time: 80, at: epoch + 99 }),
      row("on upper bounds", { time: 9.5, at: epoch + 20, secret: true }),
      row("outside game", { time: 10, at: epoch + 15 }),
      row("outside real", { time: 8, at: epoch + 21 }),
      chapter("b", { time: 9, at: epoch + 15 }),
      row("other chapter", { time: 8, at: epoch + 12 }),
      chapter("c", { text: "same chapter title", time: 8, at: epoch + 10 }),
      row("on lower bounds", { time: 8, at: epoch + 10 })
    ].map(Object.freeze));
    const filter = { from: 8, to: 9.5, since: epoch + 10, until: epoch + 20, chapters: ["c", "a", "missing"] };
    expect(ids(select(rows, filter))).toEqual(["on upper bounds", "c", "on lower bounds"]);
    expect(select(rows, filter)[0]).toBe(rows[2]);
    expect(ids(select(rows, { ...filter, chapters: [] }))).toEqual(
      ["on upper bounds", "b", "other chapter", "c", "on lower bounds"]);
    expect(select(rows, { chapters: ["same chapter title"] })).toEqual([]);
    expect(select(rows, {})).toEqual(rows);
  });

  it("rejects malformed or reversed ranges, allowing a zero-width range and negative game seconds", () => {
    for (const filter of [
      { from: 1, to: 0 }, { since: 2, until: 1 }, { from: NaN }, { to: Infinity }, { from: null },
      { until: -1 }, { since: 0.1 }, { until: Infinity }, { since: "1" }, { until: 2 ** 53 }
    ]) expect(() => select([], filter)).toThrow(RangeError);
    const exact = row("exact", { time: -0.5, at: 0 });
    expect(select([exact], { from: -0.5, to: -0.5, since: 0, until: 0 })).toEqual([exact]);
  });
});

describe("chronicle views", () => {
  const fight = "combat-internal_42";
  const battle = (id, patch = {}) => row(id, {
    kind: "battle", fight, who: "Lina", target: "Wolf", place: "Ford", text: "Attack", ...patch
  });
  const defeat = row("fell", { kind: "loot", fight, text: "击倒", who: "Lina", target: "Wolf" });
  const share = row("share", { kind: "loot", fight, text: "Lina took two coins." });
  const note = row("note", { text: "Wait for dusk.\nMeet at the bridge.", fight });
  const ic = row("speech", { kind: "ic", who: "Lina", text: "Not yet.", fight });
  const gm = row("speech-gm", { kind: "gm", who: "Keeper", text: "The lantern flickers.", fight });
  const other = row("loose", { kind: "loot", text: "The party kept the map." });
  const scene = [
    chapter("ca", { text: "At the ford" }),
    battle("ordinary", { text: "Feint", outcome: "success" }), note,
    battle("critical", { text: "Cast · Heal", who: "Nia", target: "Lina", place: "Road", outcome: "crit_success" }),
    ic, gm, battle("fumble", { text: "Save", outcome: "crit_failure" }),
    defeat, share, other,
    chapter("cb", { text: "The next day" }), battle("again", { who: "Ivo", target: undefined, outcome: "failure" })
  ];

  it("groups combat, defeats and loot by fight and chapter without swallowing speech or notes", () => {
    const [opening, summary, keepNote, keepIc, keepGm, keepLoot, next, second] = json(scene, brief);
    expect(json(scene, brief)).toHaveLength(8);
    expect([opening.text, next.text]).toEqual(["At the ford", "The next day"]);
    expect(summary).toMatchObject({ kind: "battle-summary", at: epoch, time: 12 });
    expect(summary.text).toContain("3 actions\nLocation: Ford, Road\nParticipants: Lina, Wolf, Nia");
    expect(summary.text).toContain("Defeated: Lina defeated Wolf");
    expect(summary.text).toContain("Nia · Cast · Heal → Lina (Critical success)");
    expect(summary.text).toContain("Lina · Save → Wolf (Critical failure)");
    expect(summary.text).toContain("Loot:\nLina took two coins.");
    expect(summary.text).not.toContain("Feint");
    expect([keepNote.text, keepIc.text, keepGm.text, keepLoot.text]).toEqual([
      "Wait for dusk.\nMeet at the bridge.", "Lina: “Not yet.”", "Keeper: “The lantern flickers.”", other.text
    ]);
    expect(second.text).toContain("1 action\nLocation: Ford\nParticipants: Ivo");
    expect(second.text).not.toMatch(/Wolf|Highlights|coins/);
    expect(render(scene, { ...brief, zh: true }, "txt")).toContain("地点: Ford、Road\n  参战者: Lina、Wolf、Nia");
  });

  it("renders detailed actions, defeated targets and full loot sentences in insertion order", () => {
    const details = json(scene);
    expect(details.map(e => e.kind)).toEqual(scene.map(r => r.kind));
    expect(details[1].text).toBe("Lina · Feint → Wolf (Success) · Location: Ford");
    expect(details[7].text).toBe("Lina defeated Wolf");
    expect(details[8].text).toBe(share.text);
    expect(details.at(-1).text).toBe("Ivo · Attack (Failure) · Location: Ford");
    expect(json(scene, { ...pub, zh: true })[7].text).toBe("Lina击倒Wolf");
  });

  it("keeps grouping boundaries when a time filter removes a public chapter heading", () => {
    const rows = [battle("first"), chapter("filtered", { time: 31 }), battle("second", { who: "Nia" })];
    const filtered = select(rows, { to: 12 });
    expect(ids(filtered)).toEqual(["first", "second"]);
    const entries = json(filtered, brief);
    expect(entries).toHaveLength(2);
    expect(entries[0].text).not.toContain("Nia");
    expect(entries[1].text).toContain("Nia");
  });

  it("prunes private rows before any grouping and never exports internal or unknown fields", () => {
    const makeVisible = patch => battle("row-internal_17", {
      ref: "Actor.ref-internal_08", unknown: { value: "unknown-field-private" },
      toJSON() { throw new Error("raw row serialized"); }, ...patch
    });
    const open = [makeVisible({ text: "Open action", outcome: "crit_success" }), note,
      makeVisible({ text: "Another open action", at: epoch + 2 })];
    const closed = [
      chapter("secret-header", { text: "Secret room name", secret: true }),
      battle("secret-row", { text: "Secret critical action", outcome: "crit_success",
        who: "Secret actor", target: "Secret target", place: "Secret location", secret: true, at: epoch + 1 }),
      row("secret-note", { secret: true, text: "Secret note text" }),
      row("secret-share", { kind: "loot", fight, secret: true, text: "Secret share text" }),
      battle("hidden-only", { fight: "private-fight-id", secret: true, text: "Entirely private combat" })
    ];
    const mixed = select([open[0], ...closed, ...open.slice(1)], {});
    for (const format of formats) {
      expect(render(mixed, pub, format)).toBe(render(open, pub, format));
      expect(render(mixed, brief, format)).toBe(render(open, brief, format));
      for (const view of [{ ...pub, gm: true }, { ...brief, gm: true }]) {
        const exported = render(mixed, view, format);
        expect(exported).toContain("Secret critical action");
        expect(exported).toContain(format === "json" ? '"secret": true' : format === "csv" ? ",true," : "[Private]");
        expect(exported).not.toMatch(/row-internal_|ref-internal_|combat-internal_|private-fight-id|unknown-field-private|toJSON/);
      }
    }
    const [publicBattle, , mixedBattle, , hiddenBattle] = json(mixed, { ...brief, gm: true });
    expect(publicBattle.secret).toBe(false);
    expect(mixedBattle).toMatchObject({ kind: "battle-summary", secret: true });
    expect(mixedBattle.text).toContain("Secret location");
    expect(hiddenBattle).toMatchObject({ kind: "battle-summary", secret: true });
    const omitted = select([open[0], { ...closed[0], time: 99 }, open[2]], { to: 12 });
    expect(json(omitted, brief)).toHaveLength(1);
    expect(json(omitted, { ...brief, gm: true })).toHaveLength(2);
  });
});

describe("chronicle formats", () => {
  it("changes the preview when an out-of-range chapter splits otherwise identical selected rows",()=>{
    const a=row("a",{fight:"x",kind:"battle"}),b=row("b",{fight:"x",kind:"battle"});
    const before=projection([a,b],{to:12},brief,"txt");
    const after=projection([a,chapter("outside",{time:25}),b],{to:12},brief,"txt");
    expect(JSON.stringify(after.selected)).toBe(JSON.stringify(before.selected));
    expect(after.revision).not.toBe(before.revision);
    expect(after.signature).not.toBe(before.signature);
    expect(after.file).not.toBe(before.file);
  });
  it("provides both time axes, localized labels and a white-listed machine-readable schema", () => {
    const rows = [row("ignored", { text: "Dust rises.", time: -12.5 })];
    const timestamp = "2026-01-02T03:04:05.000Z";
    expect(json(rows)).toEqual([{
      kind: "note", label: "Note", at: epoch, timestamp, time: -12.5, secret: false, text: "Dust rises."
    }]);
    expect(render(rows, { ...pub, zh: true }, "csv")).toBe(
      `kind,label,at,timestamp,time,secret,text\r\n"note","笔记",${epoch},"${timestamp}",-12.5,false,"Dust rises."\r\n`);
    expect(render(rows, pub, "md")).toContain(`# Chronicle\n\nNote · Real time: ${timestamp} · Game time: -12.5 s`);
    expect(render(rows, { ...pub, zh: true, gm: true }, "txt")).toContain(
      `编年史\n\n笔记 · 现实时间: ${timestamp} · 游戏时间: -12.5 秒`);
    const max = row("outside ISO date range", { at: Number.MAX_SAFE_INTEGER });
    expect(json([max])[0]).toMatchObject({ at: Number.MAX_SAFE_INTEGER, timestamp: null });
    expect(render([max], pub, "txt")).toContain(`${Number.MAX_SAFE_INTEGER} ms`);
  });

  it("keeps CSV quotes, separators and line breaks in one cell and neutralizes formulas", () => {
    const content = '=HYPERLINK("https://example.test","open");, next\r\nnew line';
    const rows = [row("payload", { text: content }), ...[" +1", "\tfirst", "\uFEFF@SUM(A1)", "＝1", "-2"].map(
      (text, i) => row(`unsafe-${i}`, { text }))];
    const csv = render(rows, pub, "csv");
    expect(csv).toContain(`,"'=HYPERLINK(""https://example.test"",""open"");, next\nnew line"\r\n`);
    for (const { text } of rows.slice(1)) expect(csv).toContain(`,"'${text}"\r\n`);
    expect(json(rows)[0].text).toBe(content);
  });

  it("protects formula-like continuation lines and preserves ordinary ampersands in plain text",()=>{
    const rows=[row("note",{text:"Salt & pepper\r\n=3\r +2\n@x\n\t-1"})];
    expect(render(rows,pub,"txt")).toContain("Salt & pepper");
    expect(render(rows,pub,"csv")).toContain("\n'=3\n' +2\n'@x\n'\t-1");
  });

  it("treats Markdown delimiters and HTML as text, even in chapter headings and multiline notes", () => {
    const title = "# [Click](javascript:alert(1))";
    const text = '    # Nested heading\n```html\n<img src=x onerror="alert(1)">\n</script>&\n[link]: javascript:alert(1)';
    const rows = [chapter("unsafe-chapter", { text: title }), row("unsafe-note", { text })];
    const md = render(rows, pub, "md");
    expect(md).toContain("## &#35; &#91;Click&#93;");
    expect(md).toContain("> &#32;&#32;&#32;&#32;&#35; Nested heading\n> &#96;&#96;&#96;html\n> &#60;img");
    expect(md).toContain("> &#91;link&#93;&#58;");
    expect(md).not.toMatch(/```|\[Click\]|\[link\]|<img|<\/script>/);
    for (const format of formats) expect(render(rows, pub, format)).not.toMatch(/<img|<\/script>/);
    expect(json(rows).map(e => e.text)).toEqual([title, text]);
  });
});
