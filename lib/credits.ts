import { Report, isRecord } from "./schema";
import { type Text, textProblem } from "./text";

// content/credits.json: who made what the game is built from, shown by the credits item of the title
// and pause menus. A list of { name, what, url, license? }: `name` is a name (not translated), `what` says
// what it was used for (both languages), `url` is where it lives and `license` is optional.

export type Credit = {
  name: string;
  what: Text;
  url: string;
  license?: Text;
};

export type CreditsResult = { credits: Credit[]; errors: string[] };

const FIELDS = ["name", "what", "url", "license"];

/** Only web links: the credits panel opens them in a new tab, so nothing else (javascript:, data:) may get in. */
export const isWebUrl = (value: unknown): value is string => {
  if (typeof value !== "string") return false;
  try {
    const url = new URL(value);
    return url.protocol === "https:" || url.protocol === "http:";
  } catch {
    return false;
  }
};

export function parseCredits(raw: unknown, file = "credits.json"): CreditsResult {
  const report = new Report(file);
  if (!Array.isArray(raw)) return { credits: [], errors: [`${file}: must be a list of { name, what, url, license? }`] };
  if (raw.length === 0) report.error("credits", "is empty: credit at least the art the game is made of");
  const credits: Credit[] = [];
  raw.forEach((entry, index) => {
    if (!isRecord(entry)) return report.error(`credit #${index + 1}`, "is not an object");
    const name = typeof entry.name === "string" ? entry.name.trim() : "";
    const where = name ? `credit "${name}"` : `credit #${index + 1}`;
    const mark = report.errors.length;
    if (!name) report.error(where, "needs a name");
    const what = textProblem(entry.what);
    if (what) report.error(where, `what ${what}`);
    if (!isWebUrl(entry.url)) report.error(where, `url must be a web link starting with https:// (got ${JSON.stringify(entry.url)})`);
    if (entry.license !== undefined) {
      const license = textProblem(entry.license);
      if (license) report.error(where, `license ${license}`);
    }
    for (const key of Object.keys(entry)) if (!FIELDS.includes(key)) report.error(where, `${key} is not a field the game knows (it knows ${FIELDS.join(", ")})`);
    if (credits.some((other) => other.name === name)) report.error(where, "appears twice");
    if (report.cleanSince(mark)) credits.push({ name, what: entry.what as Text, url: entry.url as string, ...(entry.license ? { license: entry.license as Text } : {}) });
  });
  return { credits, errors: report.errors };
}
