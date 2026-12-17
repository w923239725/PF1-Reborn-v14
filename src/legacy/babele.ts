import { baseline, type CatalogRow } from "../spells/schema";

type Translation = { name: string; description?: string };
type Data = Record<string, unknown>;

const unsafeKeys = new Set(["__proto__", "constructor", "prototype"]);
const hiddenTags = new Set(["script", "style", "iframe", "object", "svg", "math", "template"]);
const lineTags = new Set(["br", "p", "div", "li", "tr", "hr", "h1", "h2", "h3", "h4", "h5", "h6"]);
const entities = new Map(Object.entries({
  amp: "&", lt: "<", gt: ">", quot: '"', apos: "'", nbsp: " ", ndash: "–",
  mdash: "—", hellip: "…", lsquo: "‘", rsquo: "’", ldquo: "“", rdquo: "”"
}));

function data(value: unknown): value is Data {
  return value !== null && typeof value === "object" && !Array.isArray(value);
}

function own(value: object, key: string): unknown {
  return Object.getOwnPropertyDescriptor(value, key)?.value;
}

function identifier(value: unknown): string {
  return typeof value === "string" ? value.trim() : "";
}

function nameKey(value: string): string {
  return value.normalize("NFKC").trim().replace(/[‘’]/g, "'").replace(/\s+/g, " ").toLowerCase();
}

export const babeleIdentityFields = ["id", "_id", "original", "originalName"] as const;
export const safeBabeleIdentity = (value: string) => !unsafeKeys.has(value.toLowerCase()) &&
  value.length <= 512 && !/[\p{Cc}\p{Bidi_Control}]/u.test(value);

export function babeleMatcher(rows: Iterable<{ id: string; name: string }>) {
  const ids = new Map<string, Set<string>>();
  const names = new Map<string, Set<string>>();
  for (const { id, name } of rows) {
    add(ids, id, id);
    if (name) add(names, nameKey(name), id);
  }
  return (key: string, row: Record<string, unknown>, array: boolean): string[] => {
    const identity = [array ? "" : key, own(row, "id"), own(row, "_id")];
    const original = [own(row, "original"), own(row, "originalName")];
    const hints = [...identity, ...original].filter((value): value is string => typeof value === "string" && !!value.trim());
    if (hints.some(hint => !safeBabeleIdentity(hint) || !safeBabeleIdentity(nameKey(hint)))) return [];
    const matches = [...identity, ...original].flatMap((raw, i) => {
      const hint = identifier(raw);
      const set = hint && ((i < identity.length ? ids.get(hint) : undefined) ?? names.get(nameKey(hint)));
      return set ? [set] : [];
    });
    const [first, ...rest] = matches;
    if (!first) return [];
    const resolved = [...first].filter(id => rest.every(set => set.has(id)));
    // Distinguish inconsistent hints from an unknown identity.
    return resolved.length ? resolved : [...new Set(matches.flatMap(set => [...set]))];
  };
}

function withoutMarkup(value: string): string {
  const tags = /<!--[\s\S]*?(?:-->|$)|<![^>]*>|<\/?([a-z][\w:-]*)(?=[\s/>])(?:[^<>"']|"[^"]*"|'[^']*')*>/gi;
  const hidden: string[] = [];
  let text = "";
  let end = 0;
  for (const match of value.matchAll(tags)) {
    if (!hidden.length) text += value.slice(end, match.index);
    const markup = match[0];
    end = match.index + markup.length;
    const tag = match[1]?.toLowerCase();
    if (!tag) continue;
    if (hiddenTags.has(tag)) {
      if (markup.startsWith("</")) {
        const index = hidden.lastIndexOf(tag);
        if (index !== -1) hidden.length = index;
      } else if (!markup.endsWith("/>") || tag === "script" || tag === "style") {
        hidden.push(tag);
      }
    } else if (!hidden.length && lineTags.has(tag)) {
      text += "\n";
    } else if (!hidden.length && (tag === "td" || tag === "th")) {
      text += " ";
    }
  }
  return text + (hidden.length ? "" : value.slice(end));
}

export function displayText(value: unknown, multiline = false): string {
  if (typeof value !== "string") return "";
  const stripControls = (s: string) => s.replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f-\u009f]/g, "");
  const unescaped = withoutMarkup(stripControls(value)).replace(
    /&(#x[\da-f]+|#\d+|[a-z]+);/gi, (entity, key: string) => {
      if (!key.startsWith("#")) return entities.get(key.toLowerCase()) ?? entity;
      const code = Number(key.replace(/^#x/i, "0x").replace(/^#/, ""));
      return code <= 0x10ffff && !(code >= 0xd800 && code <= 0xdfff) ? String.fromCodePoint(code) : entity;
    });
  const text = withoutMarkup(stripControls(unescaped))
    .replace(/\[\[[\s\S]*?(?:\]\]|$)(?:\{[^{}]*\})?|@[a-z][\w-]*\[[^\]]*(?:\]|$)(?:\{[^{}]*\})?/gi, " ");
  if (/<(?:\/?[a-z]|[!?])/i.test(text)) return "";
  return multiline
    ? text.split(/\r\n?|\n/).map(line => line.replace(/\s+/g, " ").trim()).filter(Boolean).join("\n")
    : text.replace(/\s+/g, " ").trim();
}

function quote(value: string): string {
  return JSON.stringify(displayText(value).slice(0, 100));
}

function add(index: Map<string, Set<string>>, key: string, docId: string): void {
  const matches = index.get(key);
  if (matches) matches.add(docId);
  else index.set(key, new Set([docId]));
}

// The output is for literal text display, not for HTML insertion or Foundry enrichment.
export function convertBabele(input: unknown, rows: CatalogRow[] = baseline): {
  entries: Record<string, { name: string; description?: string }>;
  issues: string[];
} {
  const entries: Record<string, Translation> = Object.create(null);
  const issues: string[] = [];
  const collection = data(input) ? own(input, "entries") : undefined;
  if (!Array.isArray(collection) && !data(collection)) {
    return { entries, issues: ["entries 必须是数组或字典。"] };
  }

  const ids = new Map<string, Set<string>>();
  const names = new Map<string, Set<string>>();
  for (const row of rows) {
    if (row.legacyId) add(ids, row.legacyId, row.docId);
    for (const alias of [row.name, row.legacyName, row.id, row.id.replace(/-/g, " ")]) {
      const key = nameKey(alias);
      if (key) add(names, key, row.docId);
    }
  }

  const matched = new Map<string, { translation: Translation; sources: string[]; conflict: boolean }>();
  const array = Array.isArray(collection);
  for (const key of Object.keys(collection)) {
    if (array && (!/^(0|[1-9]\d*)$/.test(key) || Number(key) >= collection.length)) continue;
    const source = array ? `entries[${key}]` : `entries[${quote(key)}]`;
    const item = own(collection, key);
    if (unsafeKeys.has(key)) {
      issues.push(`${source} 含危险键，已跳过。`);
      continue;
    }
    if (!data(item)) {
      issues.push(`${source} 不是翻译对象。`);
      continue;
    }

    const identity = [array ? "" : key.trim(), identifier(own(item, "id")), identifier(own(item, "_id"))].filter(Boolean);
    const aliases = [...identity, identifier(own(item, "originalName"))].filter(Boolean);
    if (aliases.some(alias => unsafeKeys.has(alias))) {
      issues.push(`${source} 含危险标识，已跳过。`);
      continue;
    }
    const candidates = new Set(identity.flatMap(id => [...(ids.get(id) ?? [])]));
    if (!candidates.size) {
      for (const alias of aliases) {
        for (const id of names.get(nameKey(alias)) ?? []) candidates.add(id);
      }
    }
    const label = aliases.length ? `${source} (${[...new Set(aliases)].map(quote).join(", ")})` : source;
    if (candidates.size !== 1) {
      issues.push(candidates.size
        ? `${label} 匹配有歧义：${[...candidates].map(quote).join(", ")}。`
        : `${label} 未知条目，未匹配目录。`);
      continue;
    }
    const [docId] = candidates;
    if (!docId || unsafeKeys.has(docId)) {
      issues.push(`${label} 的目标 docId 不安全，已跳过。`);
      continue;
    }
    const name = displayText(own(item, "name"));
    if (!name) {
      issues.push(`${label} 缺少可显示的 name。`);
      continue;
    }
    const description = displayText(own(item, "description"), true);
    const translation = description ? { name, description } : { name };
    const prior = matched.get(docId);
    if (prior) {
      prior.sources.push(source);
      prior.conflict ||= prior.translation.name !== name || prior.translation.description !== translation.description;
    } else {
      matched.set(docId, { translation, sources: [source], conflict: false });
    }
  }

  for (const [docId, match] of matched) {
    if (match.conflict) {
      issues.push(`${match.sources.join(", ")} 对 ${quote(docId)} 的翻译重复且冲突，已跳过。`);
    } else {
      entries[docId] = match.translation;
    }
  }
  return { entries, issues };
}
