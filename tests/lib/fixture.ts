import { cpSync, mkdtempSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";

/**
 * A copy of content whose Career Log points at the entries of the test portfolio (tests/fixtures/content),
 * since the page and the content loader read the portfolio from there. The assets are left out: tests do not need them.
 */
export function fixtureDir(): string {
  const dir = mkdtempSync(path.join(tmpdir(), "resume-game-"));
  cpSync(path.join(process.cwd(), "content"), dir, { recursive: true, filter: (src) => !src.includes(`${path.sep}assets`) });
  writeFileSync(
    path.join(dir, "career-log.json"),
    JSON.stringify([
      { id: "acme", kind: "work", source: "acme", match: "Current job.", title: { en: "Acme years", "pt-br": "Anos de Acme" }, major: true },
      { id: "award", kind: "recognition", source: "award-2021", match: "Won it", title: { en: "The award", "pt-br": "O prêmio" } },
    ]),
  );
  return dir;
}
