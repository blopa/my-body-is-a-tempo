import { readFileSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { type CareerRef, careerLogProblems, resolveCareerLog } from "@/lib/career";
import { locales } from "@/lib/i18n";
import { readPortfolio } from "@/lib/portfolio";

// The real content: career-log.json against the portfolio saved from the blog (content/portfolio), in both languages.
// A portfolio edit that breaks a memory shows up here when `npm run fetch-portfolio` brings it in, and again in the build.
describe("content/career-log.json", () => {
  const content = path.join(process.cwd(), "content");
  const log = JSON.parse(readFileSync(path.join(content, "career-log.json"), "utf8")) as CareerRef[];
  const portfolios = Object.fromEntries(locales.map((locale) => [locale, readPortfolio(locale, path.join(content, "portfolio"))])) as Record<(typeof locales)[number], ReturnType<typeof readPortfolio>>;

  it("is a sizeable collection", () => {
    expect(log.length).toBeGreaterThanOrEqual(40);
  });

  it("points only at things the portfolio has, and its texts still match", () => {
    expect(careerLogProblems(log, portfolios)).toEqual([]);
  });

  // The blog's own pages are on another origin now: a link that starts with "/" would open this game's 404.
  it("links only to the web, never to a path of the blog", () => {
    for (const locale of locales) {
      for (const entry of resolveCareerLog(log, portfolios[locale], locale)) {
        if (entry.url) expect(entry.url, `${locale} ${entry.id}`).toMatch(/^https?:\/\//);
        expect(entry.description, `${locale} ${entry.id}`).not.toMatch(/\]\(\//);
      }
    }
  });
});
