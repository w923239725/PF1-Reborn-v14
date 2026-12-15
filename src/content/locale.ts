import { displayText } from "../legacy/babele";
import { publicName, type Entry } from "./catalog";

export type Locales = Record<string, Record<string, { name?: string; description?: string; displayName?: string }>>;
export type LocaleText = Locales[string][string];

export const localeFields = ["name", "description", "displayName"] as const;
export const localeFileLimit = 8 * 1024 * 1024;
export const localeRowLimit = 16000;
export const localeLanguageLimit = 64;
export const localeScope = "pf1-reborn";

export function localeRecord(value: unknown): value is Record<string, unknown> {
  if (!value || typeof value !== "object") return false;
  const proto = Object.getPrototypeOf(value);
  return proto === null || proto === Object.prototype;
}

export function own(value: unknown, key: string): unknown {
  return value !== null && typeof value === "object" ? Object.getOwnPropertyDescriptor(value, key)?.value : undefined;
}

export function safeKey(key: string): boolean {
  return !["__proto__", "prototype", "constructor"].includes(key.toLowerCase());
}

export function canonicalLanguage(value: unknown): string | undefined {
  const code = typeof value === "string" ? value.trim() : "";
  if (code.length > 35 || !/^[a-z]{2,3}(?:-[a-z\d]{2,8})*$/i.test(code)) return;
  try { return Intl.getCanonicalLocales(code)[0]; }
  catch { return undefined; }
}

export function language(): string {
  return canonicalLanguage(game.settings.get(localeScope, "contentLanguage")) ??
    canonicalLanguage(game.i18n.lang) ?? "en";
}

export function localeText(value: unknown, field: typeof localeFields[number]): string | undefined {
  if (typeof value !== "string" || value.length > (field === "description" ? 32768 : 256)) return;
  // Repeat until stable so nested entity encodings cannot recreate Foundry markup after export.
  let text = value;
  for (let i = 0; i < 8; i++) {
    const cleaned = displayText(text.replace(/[\u061c\u200e\u200f\u202a-\u202e\u2066-\u2069]/g, ""), field === "description");
    if (cleaned === text) return text || undefined;
    text = cleaned;
  }
}

// Storage validation must accept safe text saved before the public alias was introduced.
export function publicLocaleText(value: unknown, field: typeof localeFields[number]) {
  const text=localeText(value,field);
  return text && publicName(text);
}

export function validLocales(value: unknown): boolean {
  if (!localeRecord(value)) return false;
  const codes = Reflect.ownKeys(value);
  if (codes.length > localeLanguageLimit) return false;
  let count = 0;
  let units = 0;
  for (const code of codes) {
    if (typeof code !== "string" || canonicalLanguage(code) !== code) return false;
    const dictionary = own(value, code);
    if (!localeRecord(dictionary)) return false;
    const keys = Reflect.ownKeys(dictionary);
    count += keys.length;
    if (count > localeRowLimit) return false;
    for (const id of keys) {
      if (typeof id !== "string" || !safeKey(id) || !/^[a-z0-9][a-z0-9._:-]{0,127}$/i.test(id)) return false;
      const row = own(dictionary, id);
      if (!localeRecord(row)) return false;
      const fields = Reflect.ownKeys(row);
      if (!fields.length) return false;
      for (const field of fields) {
        const key = localeFields.find(k => k === field);
        if (!key) return false;
        const text = own(row, key);
        if (typeof text !== "string" || !Object.prototype.propertyIsEnumerable.call(row, key)) return false;
        units += text.length;
        if (units > localeFileLimit || localeText(text, key) !== text) return false;
      }
      if (!Object.prototype.propertyIsEnumerable.call(dictionary, id)) return false;
    }
    if (!Object.prototype.propertyIsEnumerable.call(value, code)) return false;
  }
  return new TextEncoder().encode(JSON.stringify(value)).length <= localeFileLimit - 128;
}

export function localizeEntry(entry: Entry, code = language()): {
  name: string; description: string; displayName?: string;
} {
  const lang = canonicalLanguage(code) ?? "en";
  const fallback = /^(?:cn|zh)(?:-|$)/.test(lang) ? entry.cn : entry.en;
  const override = own(own(game.settings.get(localeScope, "locales"), lang), entry.contentId);
  const legacy = lang === "cn" ? own(game.settings.get(localeScope, "translations"), entry.docId) : undefined;
  const translated = (field: typeof localeFields[number]) => publicLocaleText(own(override, field), field) ??
    (field === "displayName" ? undefined : publicLocaleText(own(legacy, field), field));
  const displayName = translated("displayName");
  return {
    name: translated("name") ?? fallback.name,
    description: translated("description") ?? fallback.description,
    ...(displayName ? { displayName } : {})
  };
}
