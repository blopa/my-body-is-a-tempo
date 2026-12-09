import { describe, expect, it } from "vitest";
import type { Locale } from "@/lib/i18n";
import { type CareerRef, careerLogProblems, resolveCareerLog } from "@/lib/career";
import type { Portfolio } from "@/lib/portfolio";

const portfolioFor = (locale: Locale): Portfolio => {
  const pt = locale === "pt-br";
  return {
    featured: [],
    projects: [
      {
        id: "musclog",
        name: "Musclog",
        years: { start: 2023, end: "now" },
        description: pt ? "Um app de treino." : "A workout app.",
        highlights: [pt ? "Armazenamento criptografado." : "Encrypted storage."],
        stack: ["React Native"],
        links: [{ label: "Site", url: "https://musclog.app" }],
      },
    ],
    work: [
      {
        id: "studocu",
        name: "Studocu",
        url: "https://studocu.com",
        start: "2018-05",
        summary: pt ? "Desenvolvedor." : "Full-stack developer.",
        highlights: [pt ? "Migrou o frontend." : "Migrated the frontend."],
        stack: ["Next.js"],
      },
      { id: "muxi", name: "Muxi", start: "2016", end: "2018-04", summary: "Payments.", highlights: [], stack: [] },
    ],
    recognition: [{ id: "hack-2022", year: 2022, summary: pt ? "Primeiro lugar." : "First place.", url: "https://example.com" }],
  };
};
const portfolios = { en: portfolioFor("en"), "pt-br": portfolioFor("pt-br") };

const titles = (en: string): CareerRef["title"] => ({ en, "pt-br": `${en} (pt)` });
const log: CareerRef[] = [
  { id: "a", kind: "work", source: "studocu", highlight: 0, match: "Migrated the", title: titles("Out of CoffeeScript"), major: true },
  { id: "b", kind: "project", source: "musclog", match: "A workout", title: titles("Musclog") },
  { id: "c", kind: "recognition", source: "hack-2022", match: "First", title: titles("Hackathon win") },
  { id: "d", kind: "work", source: "muxi", match: "Payments", title: titles("Muxi") },
];

describe("careerLogProblems", () => {
  it("accepts a log whose sources exist and whose text still matches", () => {
    expect(careerLogProblems(log, portfolios)).toEqual([]);
  });

  it("reports a source that is gone, a highlight out of range, and a text that changed", () => {
    const bad: CareerRef[] = [
      { ...log[0], id: "x1", source: "nowhere" },
      { ...log[0], id: "x2", highlight: 4 },
      { ...log[0], id: "x3", match: "Rewrote" },
    ];
    const problems = careerLogProblems(bad, portfolios).join("\n");
    expect(problems).toContain('no work entry with id "nowhere"');
    expect(problems).toContain("has no highlight 4");
    expect(problems).toContain('no longer starts with "Rewrote"');
  });

  it("reports a repeated id and a missing title in a language", () => {
    const problems = careerLogProblems([log[0], { ...log[1], id: "a", title: { en: "x", "pt-br": "" } }], portfolios).join("\n");
    expect(problems).toContain("duplicate id");
    expect(problems).toContain("title.pt-br is missing");
  });
});

describe("resolveCareerLog", () => {
  it("takes every fact from the portfolio and only the title from the log, in the page's language", () => {
    const [work, project, recognition, summaryOnly] = resolveCareerLog(log, portfolios["pt-br"], "pt-br");
    expect(work).toMatchObject({ id: "a", title: "Out of CoffeeScript (pt)", description: "Migrou o frontend.", category: "work", org: "Studocu", date: "2018-05 –", tags: ["Next.js"], url: "https://studocu.com", major: true });
    expect(project).toMatchObject({ description: "Um app de treino.", org: "Musclog", date: "2023 –", url: "https://musclog.app", major: false });
    expect(recognition).toMatchObject({ category: "recognition", date: "2022", description: "Primeiro lugar.", tags: [] });
    expect(summaryOnly).toMatchObject({ description: "Payments.", date: "2016 – 2018-04" });
  });

  it("throws when a source is missing", () => {
    expect(() => resolveCareerLog([{ ...log[0], source: "nowhere" }], portfolios.en, "en")).toThrow("nowhere");
  });
});
