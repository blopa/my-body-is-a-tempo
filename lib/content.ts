import { readFileSync } from "node:fs";
import path from "node:path";
import { type Credit, parseCredits } from "./credits";
import { readGameStrings } from "./strings";
import { type Text, localize } from "./text";
import type { Locale } from "./i18n";
import { readPortfolio } from "./portfolio";
import { type CareerEntry, type CareerRef, resolveCareerLog } from "./career";
import type { EnemyDef } from "./enemies";
import type { Pattern } from "./generator";
import type { TrackDef } from "./tracks";
import type en from "../content/i18n/en.json";

// What the /resume-game page reads on the server and hands to the client as props, so no JSON is imported into the
// client bundle and the Career Log is resolved from the portfolio in the page's language.

export type ResumeGameStrings = typeof en;

/** How a floor looks. The floors of the dungeon go through them in order; `training` is the tutorial's room, before them. */
export type Environment = { id: string; floor: string; floorFrame: number; tint: string; torch: string; background: string; training?: boolean };
export type LocalCredit = { name: string; what: string; url: string; license?: string };

export type ResumeGameContent = {
  tracks: TrackDef[];
  enemies: EnemyDef[];
  patterns: Pattern[];
  environments: Environment[];
  /** The Career Log in the page's language. */
  entries: CareerEntry[];
  credits: LocalCredit[];
};

/** The folder of the game's content. `GAME_DIR` lets tests and the build point somewhere else. */
export const resumeGameDir = () => process.env.GAME_DIR ?? path.join(process.cwd(), "content");

const read = <T>(name: string, dir = resumeGameDir()): T => JSON.parse(readFileSync(path.join(dir, name), "utf8")) as T;

export const loadResumeGameStrings = (locale: Locale, dir = resumeGameDir()) => readGameStrings(locale, dir) as ResumeGameStrings;

function localCredits(credits: Credit[], locale: Locale): LocalCredit[] {
  return credits.map((credit) => ({
    name: credit.name,
    what: localize(credit.what as Text, locale),
    url: credit.url,
    license: credit.license ? localize(credit.license as Text, locale) : undefined,
  }));
}

export function loadResumeGameContent(locale: Locale, dir = resumeGameDir()): ResumeGameContent {
  const credits = parseCredits(read("credits.json", dir), "content/credits.json");
  if (credits.errors.length > 0) throw new Error(credits.errors.join("\n"));
  return {
    tracks: read<TrackDef[]>("tracks.json", dir),
    enemies: read<EnemyDef[]>("enemies.json", dir),
    patterns: read<Pattern[]>("patterns.json", dir),
    environments: read<Environment[]>("environments.json", dir),
    entries: resolveCareerLog(read<CareerRef[]>("career-log.json", dir), readPortfolio(locale), locale),
    credits: localCredits(credits.credits, locale),
  };
}
