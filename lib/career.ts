// The Career Log: collectible memories drawn from the public portfolio (content/portfolio.json). The log file
// (content/career-log.json) only says WHICH piece of the portfolio each entry shows and gives it a
// title. The description, company, date, tags and link always come from the portfolio itself, in the page's
// language, so the game cannot say anything the portfolio does not. A `match` prefix pins the highlight's text:
// if the portfolio line is edited or reordered, the build fails instead of showing a memory with the wrong title.
import type { Locale } from "./i18n";
import { locales } from "./i18n";
import type { Portfolio } from "./portfolio";

export type CareerKind = "work" | "project" | "recognition";

/** One line of career-log.json. */
export type CareerRef = {
  id: string;
  kind: CareerKind;
  /** The id of the work entry, project or recognition in portfolio.json. */
  source: string;
  /** For work and projects: the index of the highlight to show. Without it the summary / description is shown. */
  highlight?: number;
  /** The start of the English text of that highlight (or summary): a guard against the portfolio changing. */
  match: string;
  title: Record<Locale, string>;
  /** Bosses prefer these. */
  major?: boolean;
};

export type CareerEntry = {
  id: string;
  title: string;
  /** Inline markdown, as the portfolio writes it. */
  description: string;
  category: CareerKind;
  org?: string;
  date?: string;
  tags: string[];
  url?: string;
  major: boolean;
};

type Resolved = { description: string; org?: string; date?: string; tags: string[]; url?: string };

function resolve(ref: CareerRef, portfolio: Portfolio): Resolved | string {
  if (ref.kind === "work") {
    const work = portfolio.work.find((item) => item.id === ref.source);
    if (!work) return `no work entry with id "${ref.source}"`;
    const description = ref.highlight === undefined ? work.summary : work.highlights[ref.highlight];
    if (description === undefined) return `work "${ref.source}" has no highlight ${ref.highlight}`;
    const date = work.end ? `${work.start} – ${work.end}` : `${work.start} –`;
    return { description, org: work.name, date, tags: work.stack, url: work.url };
  }
  if (ref.kind === "project") {
    const project = [...portfolio.featured, ...portfolio.projects].find((item) => item.id === ref.source);
    if (!project) return `no project with id "${ref.source}"`;
    const description = ref.highlight === undefined ? project.description : project.highlights[ref.highlight];
    if (description === undefined) return `project "${ref.source}" has no highlight ${ref.highlight}`;
    const { start, end } = project.years;
    const date = end === "now" ? `${start} –` : start === end ? `${start}` : `${start} – ${end}`;
    return { description, org: project.name, date, tags: project.stack, url: project.links[0]?.url };
  }
  const recognition = portfolio.recognition.find((item) => item.id === ref.source);
  if (!recognition) return `no recognition with id "${ref.source}"`;
  return { description: recognition.summary, date: String(recognition.year), tags: [], url: recognition.url };
}

/**
 * Everything wrong with the log: a source that is gone, a highlight out of range, a text that no longer starts with
 * `match` (checked in English, the language `match` is written in), a missing title, a repeated id.
 */
export function careerLogProblems(log: readonly CareerRef[], portfolios: Record<Locale, Portfolio>): string[] {
  const problems: string[] = [];
  const seen = new Set<string>();
  for (const ref of log) {
    const where = `career-log.json "${ref.id}"`;
    if (seen.has(ref.id)) problems.push(`${where}: duplicate id`);
    seen.add(ref.id);
    for (const locale of locales) {
      if (!ref.title?.[locale]?.trim()) problems.push(`${where}: title.${locale} is missing`);
      const found = resolve(ref, portfolios[locale]);
      if (typeof found === "string") problems.push(`${where} (${locale}): ${found}`);
      else if (locale === "en" && !found.description.startsWith(ref.match)) {
        problems.push(`${where}: the portfolio text no longer starts with "${ref.match}" (it starts with "${found.description.slice(0, 40)}")`);
      }
    }
    if (!ref.match) problems.push(`${where}: match is empty`);
  }
  return problems;
}

/** The entries of the log in one language. Throws on a problem: the build has already checked them. */
export function resolveCareerLog(log: readonly CareerRef[], portfolio: Portfolio, locale: Locale): CareerEntry[] {
  return log.map((ref) => {
    const found = resolve(ref, portfolio);
    if (typeof found === "string") throw new Error(`career-log.json "${ref.id}": ${found}`);
    return { id: ref.id, title: ref.title[locale], category: ref.kind, major: ref.major === true, ...found };
  });
}
