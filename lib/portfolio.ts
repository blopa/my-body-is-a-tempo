import { existsSync, readFileSync } from "node:fs";
import path from "node:path";
import { type Locale } from "./i18n";

// The portfolio is not in this repo: it is the blog's. pablo.gg serves it as /{lang}/portfolio.json (the blog's JSON
// API), scripts/fetch-portfolio.mjs saves what the game reads of it to content/portfolio/{lang}.json at build time,
// and the Career Log (career.ts) points at it by id. This file is that contract: what the game needs from the blog,
// checked, so a change on the blog's side fails the build with a message instead of a memory with a hole in it.
// Everything else in the blog's file (timeline, stats, images, post links) is dropped on the way in.

export type PortfolioLink = { label: string; url: string };
/** `end` is a year, or "now" for something still going. Equal years mean a single year. */
export type YearRange = { start: number; end: number | "now" };

export type PortfolioProject = {
  id: string;
  name: string;
  years: YearRange;
  description: string;
  /** Inline markdown, one line each. */
  highlights: string[];
  stack: string[];
  links: PortfolioLink[];
};

export type WorkEntry = {
  id: string;
  name: string;
  url?: string;
  /** YYYY or YYYY-MM. */
  start: string;
  /** YYYY or YYYY-MM; omitted for the current job. */
  end?: string;
  summary: string;
  highlights: string[];
  stack: string[];
};

export type Recognition = { id: string; year: number; summary: string; url?: string };

export type Portfolio = {
  work: WorkEntry[];
  /** The projects the portfolio puts first. The Career Log looks in these and in `projects`. */
  featured: PortfolioProject[];
  projects: PortfolioProject[];
  recognition: Recognition[];
};

type Raw = Record<string, unknown>;

const isObject = (value: unknown): value is Raw => typeof value === "object" && value !== null && !Array.isArray(value);

function fail(where: string, message: string): never {
  throw new Error(`${where}: ${message}`);
}

function text(value: unknown, where: string): string {
  if (typeof value !== "string" || value.trim() === "") fail(where, "must be a non-empty string.");
  return value;
}

function optionalText(value: unknown, where: string): string | undefined {
  return value === undefined || value === null ? undefined : text(value, where);
}

function list(value: unknown, where: string): unknown[] {
  if (!Array.isArray(value)) fail(where, "must be a list.");
  return value;
}

function texts(value: unknown, where: string): string[] {
  return list(value, where).map((item, i) => text(item, `${where}[${i}]`));
}

function year(value: unknown, where: string): number {
  if (typeof value !== "number" || !Number.isInteger(value)) fail(where, "must be a year.");
  return value;
}

function object(value: unknown, where: string): Raw {
  if (!isObject(value)) fail(where, "must be an object.");
  return value;
}

function project(raw: unknown, where: string): PortfolioProject {
  const item = object(raw, where);
  const years = object(item.years, `${where}.years`);
  const end = years.end === "now" ? "now" : year(years.end, `${where}.years.end`);
  return {
    id: text(item.id, `${where}.id`),
    name: text(item.name, `${where}.name`),
    years: { start: year(years.start, `${where}.years.start`), end },
    description: text(item.description, `${where}.description`),
    highlights: texts(item.highlights, `${where}.highlights`),
    stack: texts(item.stack, `${where}.stack`),
    links: list(item.links, `${where}.links`).map((link, i) => {
      const entry = object(link, `${where}.links[${i}]`);
      return { label: text(entry.label, `${where}.links[${i}].label`), url: text(entry.url, `${where}.links[${i}].url`) };
    }),
  };
}

function work(raw: unknown, where: string): WorkEntry {
  const item = object(raw, where);
  const url = optionalText(item.url, `${where}.url`);
  const end = optionalText(item.end, `${where}.end`);
  return {
    id: text(item.id, `${where}.id`),
    name: text(item.name, `${where}.name`),
    ...(url ? { url } : {}),
    start: text(item.start, `${where}.start`),
    ...(end ? { end } : {}),
    summary: text(item.summary, `${where}.summary`),
    highlights: texts(item.highlights, `${where}.highlights`),
    stack: texts(item.stack, `${where}.stack`),
  };
}

function recognition(raw: unknown, where: string): Recognition {
  const item = object(raw, where);
  const url = optionalText(item.url, `${where}.url`);
  return {
    id: text(item.id, `${where}.id`),
    year: year(item.year, `${where}.year`),
    summary: text(item.summary, `${where}.summary`),
    ...(url ? { url } : {}),
  };
}

/** Checks what the blog's /{lang}/portfolio.json says and keeps the part the game uses. Throws on the first thing wrong. */
export function parsePortfolio(raw: unknown, where = "portfolio.json"): Portfolio {
  const data = object(raw, where);
  const parsed: Portfolio = {
    work: list(data.work, `${where}: work`).map((item, i) => work(item, `${where}: work[${i}]`)),
    featured: list(data.featured, `${where}: featured`).map((item, i) => project(item, `${where}: featured[${i}]`)),
    projects: list(data.projects, `${where}: projects`).map((item, i) => project(item, `${where}: projects[${i}]`)),
    recognition: list(data.recognition, `${where}: recognition`).map((item, i) => recognition(item, `${where}: recognition[${i}]`)),
  };
  const ids = [...parsed.work, ...parsed.featured, ...parsed.projects, ...parsed.recognition].map((item) => item.id);
  const repeated = ids.find((id, i) => ids.indexOf(id) !== i);
  if (repeated) fail(where, `the id "${repeated}" is used twice.`);
  return parsed;
}

/** The folder of the saved portfolios. `PORTFOLIO_DIR` lets tests point somewhere else. */
export const portfolioDir = () => process.env.PORTFOLIO_DIR ?? path.join(process.cwd(), "content", "portfolio");

export const portfolioFile = (locale: Locale, dir = portfolioDir()) => path.join(dir, `${locale}.json`);

/** The saved portfolio in one language (content/portfolio/{locale}.json), checked again on the way in. */
export function readPortfolio(locale: Locale, dir = portfolioDir()): Portfolio {
  const file = portfolioFile(locale, dir);
  if (!existsSync(file)) throw new Error(`${path.relative(process.cwd(), file)} is missing: run \`npm run fetch-portfolio\`.`);
  return parsePortfolio(JSON.parse(readFileSync(file, "utf8")), path.relative(process.cwd(), file));
}

export type FetchErrorKind =
  /** The request never got an answer: offline, DNS, blocked. */
  | "network"
  /** The server answered, but not with the file (404 before the blog deploys the endpoint, 5xx). */
  | "http"
  /** The answer is not what the blog's API promises. Never worked around: the contract changed. */
  | "invalid";

export class PortfolioFetchError extends Error {
  constructor(
    readonly kind: FetchErrorKind,
    message: string,
  ) {
    super(message);
    this.name = "PortfolioFetchError";
  }
}

type FetchLike = (url: string) => Promise<Pick<Response, "ok" | "status" | "json">>;

/** Reads `{base}/{locale}/portfolio.json` from the blog's API. `fetchImpl` is for tests. */
export async function fetchPortfolio(base: string, locale: Locale, fetchImpl: FetchLike = (url) => fetch(url, { headers: { Accept: "application/json" } })): Promise<Portfolio> {
  const url = `${base.replace(/\/+$/, "")}/${locale}/portfolio.json`;
  let response: Awaited<ReturnType<FetchLike>>;
  try {
    response = await fetchImpl(url);
  } catch (error) {
    throw new PortfolioFetchError("network", `${url} could not be reached (${error instanceof Error ? error.message : String(error)})`);
  }
  if (!response.ok) throw new PortfolioFetchError("http", `${url} answered ${response.status}`);
  let raw: unknown;
  try {
    raw = await response.json();
  } catch {
    throw new PortfolioFetchError("invalid", `${url} is not JSON`);
  }
  try {
    return parsePortfolio(raw, url);
  } catch (error) {
    throw new PortfolioFetchError("invalid", error instanceof Error ? error.message : String(error));
  }
}
