import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { afterEach, describe, expect, it, vi } from "vitest";
import { PortfolioFetchError, fetchPortfolio, parsePortfolio, portfolioDir, portfolioFile, readPortfolio } from "@/lib/portfolio";
import { portfolioFixtures } from "../helpers";

const project = (extra: object = {}) => ({
  id: "musclog",
  name: "Musclog",
  years: { start: 2023, end: "now" },
  description: "A workout app.",
  highlights: ["Encrypted storage."],
  stack: ["React Native"],
  links: [{ label: "Site", url: "https://musclog.app" }],
  ...extra,
});
const work = (extra: object = {}) => ({ id: "studocu", name: "Studocu", start: "2018-05", summary: "Developer.", highlights: [], stack: [], ...extra });
const raw = (extra: object = {}) => ({
  work: [work()],
  featured: [project()],
  projects: [project({ id: "gotinha", name: "Gotinha", years: { start: 2019, end: 2020 } })],
  recognition: [{ id: "hack-2022", year: 2022, summary: "First place." }],
  ...extra,
});

describe("parsePortfolio", () => {
  it("keeps what the Career Log reads and drops the rest of the blog's file", () => {
    const parsed = parsePortfolio({
      ...raw({ work: [work({ role: "Dev", location: "Amsterdam", posts: [{ title: "x", url: "/en/x/" }], url: "https://studocu.com", end: "2020" })] }),
      heading: "Portfolio",
      timeline: { years: [], lanes: [] },
      stats: { since: 2007 },
    });
    expect(Object.keys(parsed).sort()).toEqual(["featured", "projects", "recognition", "work"]);
    expect(parsed.work[0]).toEqual({ id: "studocu", name: "Studocu", url: "https://studocu.com", start: "2018-05", end: "2020", summary: "Developer.", highlights: [], stack: [] });
    expect(parsed.featured[0].years).toEqual({ start: 2023, end: "now" });
    expect(parsed.recognition[0]).toEqual({ id: "hack-2022", year: 2022, summary: "First place." });
  });

  it("leaves out the optional fields that are not there", () => {
    const parsed = parsePortfolio(raw());
    expect(parsed.work[0]).not.toHaveProperty("url");
    expect(parsed.work[0]).not.toHaveProperty("end");
    expect(parsed.recognition[0]).not.toHaveProperty("url");
  });

  it("names the field that is wrong", () => {
    expect(() => parsePortfolio(null)).toThrow(/must be an object/);
    expect(() => parsePortfolio(raw({ work: "nope" }))).toThrow(/work: must be a list/);
    expect(() => parsePortfolio(raw({ work: [work({ id: "" })] }))).toThrow(/work\[0\]\.id: must be a non-empty string/);
    expect(() => parsePortfolio(raw({ featured: [project({ years: { start: "2023", end: "now" } })] }))).toThrow(/featured\[0\]\.years\.start: must be a year/);
    expect(() => parsePortfolio(raw({ projects: [project({ links: [{ label: "Site" }] })] }))).toThrow(/links\[0\]\.url/);
    expect(() => parsePortfolio(raw({ recognition: [{ id: "a", year: "2022", summary: "x" }] }))).toThrow(/recognition\[0\]\.year: must be a year/);
  });

  it("refuses an id used twice: the Career Log points at ids", () => {
    expect(() => parsePortfolio(raw({ projects: [project()] }))).toThrow(/the id "musclog" is used twice/);
  });

  it("says where it was reading when it fails", () => {
    expect(() => parsePortfolio({}, "https://pablo.gg/en/portfolio.json")).toThrow(/^https:\/\/pablo\.gg\/en\/portfolio\.json: work: must be a list/);
  });
});

describe("readPortfolio", () => {
  let dir: string;
  afterEach(() => {
    vi.unstubAllEnvs();
    if (dir) rmSync(dir, { recursive: true, force: true });
  });

  it("reads the saved file of a language, from PORTFOLIO_DIR in tests", () => {
    expect(portfolioDir()).toBe(portfolioFixtures);
    expect(readPortfolio("en").work.map((entry) => entry.id)).toContain("acme");
    expect(readPortfolio("pt-br").work.map((entry) => entry.id)).toContain("acme");
  });

  it("looks in content/portfolio when nothing says otherwise", () => {
    vi.stubEnv("PORTFOLIO_DIR", "");
    vi.unstubAllEnvs();
    delete process.env.PORTFOLIO_DIR;
    expect(portfolioDir()).toBe(path.join(process.cwd(), "content", "portfolio"));
    expect(portfolioFile("pt-br")).toBe(path.join(process.cwd(), "content", "portfolio", "pt-br.json"));
    process.env.PORTFOLIO_DIR = portfolioFixtures;
  });

  it("tells you what to run when the file is missing, and refuses a file that broke the contract", () => {
    dir = mkdtempSync(path.join(tmpdir(), "portfolio-"));
    expect(() => readPortfolio("en", dir)).toThrow(/is missing: run `npm run fetch-portfolio`/);
    writeFileSync(path.join(dir, "en.json"), JSON.stringify({ work: [] }));
    expect(() => readPortfolio("en", dir)).toThrow(/featured: must be a list/);
  });
});

describe("fetchPortfolio", () => {
  const answer = (body: unknown, status = 200) => async () => ({ ok: status < 400, status, json: async () => body }) as never;

  it("asks the blog for the language's file, with or without a slash on the base", async () => {
    const seen: string[] = [];
    const fetchImpl = async (url: string) => {
      seen.push(url);
      return { ok: true, status: 200, json: async () => raw() } as never;
    };
    await fetchPortfolio("https://pablo.gg", "pt-br", fetchImpl);
    await fetchPortfolio("https://pablo.gg/", "en", fetchImpl);
    expect(seen).toEqual(["https://pablo.gg/pt-br/portfolio.json", "https://pablo.gg/en/portfolio.json"]);
  });

  it("returns the checked portfolio", async () => {
    const portfolio = await fetchPortfolio("https://pablo.gg", "en", answer({ ...raw(), heading: "dropped" }));
    expect(portfolio.work[0].id).toBe("studocu");
    expect(portfolio).not.toHaveProperty("heading");
  });

  it("calls an unreachable blog a network error", async () => {
    const error = await fetchPortfolio("https://pablo.gg", "en", async () => Promise.reject(new TypeError("fetch failed"))).catch((e) => e);
    expect(error).toBeInstanceOf(PortfolioFetchError);
    expect(error).toMatchObject({ kind: "network" });
    expect(error.message).toContain("could not be reached (fetch failed)");
  });

  it("calls an answer that is not the file an http error: the endpoint is not deployed yet, or the blog is down", async () => {
    const error = await fetchPortfolio("https://pablo.gg", "en", answer({}, 404)).catch((e) => e);
    expect(error).toMatchObject({ kind: "http" });
    expect(error.message).toContain("answered 404");
  });

  it("calls an answer that breaks the contract invalid, so nobody falls back from it", async () => {
    const notJson = await fetchPortfolio("https://pablo.gg", "en", async () => ({ ok: true, status: 200, json: async () => Promise.reject(new SyntaxError("x")) }) as never).catch((e) => e);
    expect(notJson).toMatchObject({ kind: "invalid" });
    const wrongShape = await fetchPortfolio("https://pablo.gg", "en", answer({ work: [] })).catch((e) => e);
    expect(wrongShape).toMatchObject({ kind: "invalid" });
    expect(wrongShape.message).toContain("https://pablo.gg/en/portfolio.json");
  });
});
