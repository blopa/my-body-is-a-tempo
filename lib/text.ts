import { type Locale, locales } from "./i18n";

// Every line the game shows that lives in data (dialogue, item names) carries both languages side by
// side, so a missing translation is a build error and not a hole in the game.

export type Text = Record<Locale, string>;

export const LANGS: readonly Locale[] = locales;

/** The line in `lang`. */
export const localize = (text: Text, lang: Locale): string => text[lang];

export const isText = (value: unknown): value is Text =>
  typeof value === "object" &&
  value !== null &&
  LANGS.every((lang) => typeof (value as Record<string, unknown>)[lang] === "string" && (value as Record<string, string>)[lang].trim() !== "");

/** What is wrong with a value that should be a Text, or null when it is fine. */
export function textProblem(value: unknown): string | null {
  if (typeof value !== "object" || value === null || Array.isArray(value)) {
    return `needs { ${LANGS.map((lang) => `"${lang}"`).join(", ")} } texts`;
  }
  const missing = LANGS.filter((lang) => {
    const line = (value as Record<string, unknown>)[lang];
    return typeof line !== "string" || line.trim() === "";
  });
  return missing.length === 0 ? null : `is missing the ${missing.join(" and ")} text`;
}

/** Fills the {name} holes of a UI string: fill("Got {item}", { item: "Herb" }). A hole with no value stays as it is. */
export function fill(template: string, values: Record<string, string | number>): string {
  return template.replace(/\{(\w+)\}/g, (hole, name: string) => (name in values ? String(values[name]) : hole));
}
