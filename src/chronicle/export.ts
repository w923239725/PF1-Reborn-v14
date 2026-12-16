import type { Filter, Format, Outcome, Row, View } from "./model";
import { digest } from "../lab/stamp";

const chapterBreaks = Symbol("chapterBreaks");
type Break = { index: number; secret: boolean };
type Selection = readonly Row[] & { [chapterBreaks]?: readonly Break[] };

function validateRange(start: number | undefined, end: number | undefined,
  valid: (n: number) => boolean, name: string): void {
  if ((start !== undefined && !valid(start)) || (end !== undefined && !valid(end)) ||
    (start !== undefined && end !== undefined && start > end)) throw new RangeError(`Invalid ${name} range`);
}

export function select(rows: readonly Row[], filter: Filter, gm = true): Row[] {
  const { from, to, since, until, chapters } = filter;
  validateRange(from, to, Number.isFinite, "game time");
  validateRange(since, until, n => Number.isSafeInteger(n) && n >= 0, "real time");
  const wanted = chapters?.length ? new Set(chapters) : undefined;
  const selected: Row[] = [];
  const breaks: Break[] = [];
  let chapter: string | undefined;
  for (const row of rows) {
    if (!gm && row.secret !== false) continue;
    if (row.kind === "chapter") chapter = row.id;
    if ((!wanted || (chapter !== undefined && wanted.has(chapter))) &&
      (from === undefined || row.time >= from) && (to === undefined || row.time <= to) &&
      (since === undefined || row.at >= since) && (until === undefined || row.at <= until)) selected.push(row);
    else if (row.kind === "chapter") breaks.push({ index: selected.length, secret: row.secret });
  }
  // Keep omitted chapter boundaries for brief rendering, without retaining chapter content.
  if (breaks.length) Object.defineProperty(selected, chapterBreaks, { value: breaks });
  return selected;
}

type Kind = Row["kind"] | "battle-summary";
type Labels = {
  title: string; real: string; game: string; seconds: string; private: string; place: string;
  actors: string; defeats: string; highlights: string; loot: string; list: string;
  kinds: Record<Kind, string>; outcomes: Record<Outcome, string>;
  defeat: (target: string, who?: string) => string;
  quote: (line: string, who?: string) => string;
  actions: (n: number) => string;
};
const en: Labels = {
  title: "Chronicle", real: "Real time", game: "Game time", seconds: "s", private: "Private",
  place: "Location", actors: "Participants", defeats: "Defeated", highlights: "Highlights", loot: "Loot", list: ", ",
  kinds: {
    chapter: "Chapter", note: "Note", battle: "Battle", "battle-summary": "Battle summary", travel: "Travel",
    time: "Time", loot: "Loot", trade: "Trade", craft: "Crafting", gm: "GM", ic: "In character"
  },
  outcomes: { crit_success: "Critical success", success: "Success", failure: "Failure", crit_failure: "Critical failure" },
  defeat: (target, who) => who ? `${who} defeated ${target}` : `Defeated: ${target}`,
  quote: (line, who) => `${who ? `${who}: ` : ""}“${line}”`,
  actions: n => `${n} ${n === 1 ? "action" : "actions"}`
};
const zh: Labels = {
  title: "编年史", real: "现实时间", game: "游戏时间", seconds: "秒", private: "私密",
  place: "地点", actors: "参战者", defeats: "击倒", highlights: "高光", loot: "战利品", list: "、",
  kinds: {
    chapter: "章节", note: "笔记", battle: "战斗", "battle-summary": "战斗摘要", travel: "旅行",
    time: "时间", loot: "战利品", trade: "交易", craft: "制造", gm: "主持人", ic: "角色发言"
  },
  outcomes: { crit_success: "大成功", success: "成功", failure: "失败", crit_failure: "大失败" },
  defeat: (target, who) => who ? `${who}击倒${target}` : `击倒：${target}`,
  quote: (line, who) => `${who ? `${who}：` : ""}“${line}”`,
  actions: n => `${n} 次行动`
};

function action(row: Row, labels: Labels, withPlace: boolean): string {
  const outcome = row.outcome && labels.outcomes[row.outcome];
  return `${row.who ? `${row.who} · ` : ""}${row.text}${row.target ? ` → ${row.target}` : ""}` +
    `${outcome ? ` (${outcome})` : ""}${withPlace && row.place ? ` · ${labels.place}: ${row.place}` : ""}`;
}

type Entry = {
  kind: Kind; label: string; at: number; timestamp: string | null; time: number; secret: boolean; text: string;
};
function entry(row: Row, labels: Labels, kind: Kind, text: string, secret = row.secret): Entry {
  const date = new Date(row.at);
  return { kind, label: labels.kinds[kind], at: row.at,
    timestamp: Number.isFinite(date.valueOf()) ? date.toISOString() : null, time: row.time, secret, text };
}
function detail(row: Row, labels: Labels): Entry {
  const text = row.kind === "battle" ? action(row, labels, true)
    : row.kind === "loot" && row.target ? labels.defeat(row.target, row.who)
    : row.kind === "gm" || row.kind === "ic" ? labels.quote(row.text, row.who)
    : row.text;
  return entry(row, labels, row.kind, text);
}

function summary(rows: readonly Row[], labels: Labels): Entry {
  const places = new Set<string>(), actors = new Set<string>();
  const defeats: string[] = [], highlights: string[] = [], loot: string[] = [];
  let count = 0, secret = false;
  for (const row of rows) {
    secret ||= row.secret;
    if (row.place) places.add(row.place);
    if (row.kind === "battle" || row.target) {
      if (row.who) actors.add(row.who);
      if (row.target) actors.add(row.target);
    }
    if (row.kind === "battle") {
      count++;
      if (row.outcome === "crit_success" || row.outcome === "crit_failure" ||
          ["濒死","稳定","死亡","Dying","Stable","Dead"].includes(row.text)) highlights.push(action(row, labels, false));
    } else if (row.target) defeats.push(labels.defeat(row.target, row.who));
    else loot.push(row.text);
  }
  const lines: string[] = count ? [labels.actions(count)] : [];
  if (places.size) lines.push(`${labels.place}: ${[...places].join(labels.list)}`);
  if (actors.size) lines.push(`${labels.actors}: ${[...actors].join(labels.list)}`);
  if (defeats.length) lines.push(`${labels.defeats}: ${defeats.join(labels.list)}`);
  if (highlights.length) lines.push(`${labels.highlights}:\n${highlights.join("\n")}`);
  if (loot.length) lines.push(`${labels.loot}:\n${loot.join("\n")}`);
  return entry(rows[0], labels, "battle-summary", lines.join("\n"), secret);
}

function entries(rows: Selection, view: View, labels: Labels): Entry[] {
  const gm = view.gm === true;
  const visible = rows.map((row, index) => ({ row, index })).filter(({ row }) => gm || row.secret === false);
  if (!view.brief) return visible.map(({ row }) => detail(row, labels));
  const breaks = rows[chapterBreaks]?.filter(b => gm || b.secret === false) ?? [];
  let next = 0;
  const ordered: (Row | Row[])[] = [];
  const fights = new Map<string, Row[]>();
  for (const { row, index } of visible) {
    while (next < breaks.length && breaks[next].index <= index) {
      fights.clear();
      next++;
    }
    if (row.kind === "chapter") fights.clear();
    if (row.fight && (row.kind === "battle" || row.kind === "loot")) {
      let group = fights.get(row.fight);
      if (!group) {
        group = [];
        fights.set(row.fight, group);
        ordered.push(group);
      }
      group.push(row);
    } else ordered.push(row);
  }
  return ordered.map(item => Array.isArray(item) ? summary(item, labels) : detail(item, labels));
}

const plainText = (text: string): string => text.replace(/</g, "&lt;").replace(/>/g, "&gt;");
const mdText = (text: string): string => text.replace(/^[ \t]+|[\x21-\x2f\x3a-\x40\x5b-\x60\x7b-\x7e]/g,
  match => [...match].map(c => `&#${c.charCodeAt(0)};`).join(""));
const lines = (text: string): string[] => text.split(/\r\n?|\n/);

function prose(rows: readonly Entry[], labels: Labels, md: boolean): string {
  const chunks = [md ? `# ${labels.title}` : labels.title];
  for (const { kind, label, at, timestamp, time, secret, text } of rows) {
    const meta = `${secret ? `[${labels.private}] · ` : ""}${label} · ` +
      `${labels.real}: ${timestamp ?? `${at} ms`} · ${labels.game}: ${time} ${labels.seconds}`;
    if (md && kind === "chapter") chunks.push(`## ${mdText(lines(text).join(" "))}\n\n${meta}`);
    else if (md) chunks.push(`${meta}\n\n${lines(text).map(line => line ? `> ${mdText(line)}` : ">").join("\n")}`);
    else chunks.push(`${meta}\n${lines(text).map(line => `  ${plainText(line)}`).join("\n")}`);
  }
  return `${chunks.join("\n\n")}\n`;
}

const columns = ["kind", "label", "at", "timestamp", "time", "secret", "text"] as const satisfies readonly (keyof Entry)[];
function csvCell(value: Entry[keyof Entry]): string {
  if (typeof value !== "string") return String(value ?? "");
  const safe=lines(value).map(line=>/^\t|^[\s\p{Cc}\p{Cf}]*[-+=@－＋＝＠−]/u.test(line)?`'${line}`:line).join("\n");
  return `"${plainText(safe.replace(/&/g,"&amp;")).replace(/"/g, '""')}"`;
}
export function render(rows: readonly Row[], view: View, format: Format): string {
  const labels = view.zh ? zh : en;
  const records = entries(rows, view, labels);
  switch (format) {
    case "json": return JSON.stringify(records, null, 2).replace(/[<>&\u2028\u2029]/g,
      c => `\\u${c.charCodeAt(0).toString(16).padStart(4, "0")}`);
    case "csv": return [columns.join(","), ...records.map(r => columns.map(c => csvCell(r[c])).join(","))].join("\r\n") + "\r\n";
    case "md": return prose(records, labels, true);
    case "txt": return prose(records, labels, false);
  }
}

// A filtered-out chapter can split a battle without changing the selected row IDs.
export function projection(rows: readonly Row[], filter: Filter, view: View, format: Format) {
  const selected = select(rows, filter, view.gm);
  const file = render(selected, view, format);
  return { selected, file, revision: digest(rows), signature: digest([selected, file]) };
}
