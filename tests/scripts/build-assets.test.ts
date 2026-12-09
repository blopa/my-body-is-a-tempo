import { spawnSync } from "node:child_process";
import { cpSync, existsSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { portfolioFixtures } from "../helpers";

const root = path.resolve(import.meta.dirname, "../..");
let work: string;
let dir: string;
let out: string;

// A copy of the real content, with a Career Log that points at the test portfolio (the script reads it from PORTFOLIO_DIR).
beforeEach(() => {
  work = mkdtempSync(path.join(tmpdir(), "resume-game-build-"));
  dir = path.join(work, "content");
  out = path.join(work, "public");
  cpSync(path.join(root, "content"), dir, { recursive: true });
  writeFileSync(
    path.join(dir, "career-log.json"),
    JSON.stringify([{ id: "acme", kind: "work", source: "acme", match: "Current job.", title: { en: "Acme", "pt-br": "Acme" } }]),
  );
});
afterEach(() => rmSync(work, { recursive: true, force: true }));

const run = () =>
  spawnSync("node", [path.join(root, "scripts/build-assets.mjs")], {
    cwd: root,
    encoding: "utf8",
    env: { ...process.env, PORTFOLIO_DIR: portfolioFixtures, GAME_DIR: dir, GAME_OUT_DIR: out },
  });

// eslint-disable-next-line @typescript-eslint/no-explicit-any -- each test edits a different JSON shape
const edit = (file: string, change: (data: any) => void) => {
  const target = path.join(dir, file);
  const data = JSON.parse(readFileSync(target, "utf8"));
  change(data);
  writeFileSync(target, JSON.stringify(data));
};

describe("scripts/build-assets.mjs", () => {
  it("checks the content and copies what the browser needs, without the licence notes or the Career Log", () => {
    const result = run();
    expect(result.status, result.stderr).toBe(0);
    expect(result.stdout).toContain("3 tracks");
    for (const file of ["tracks.json", "enemies.json", "patterns.json", "environments.json", "credits.json", "music/extended.mp3", "sfx/coin.mp3", "actors/player.png"]) {
      expect(existsSync(path.join(out, file)), file).toBe(true);
    }
    expect(existsSync(path.join(out, "CREDITS.md"))).toBe(false);
    // The Career Log is resolved on the server from the portfolio: it is not shipped as a file.
    expect(existsSync(path.join(out, "career-log.json"))).toBe(false);
  });

  it("starts from nothing: a file that is gone does not stay in the output", () => {
    run();
    writeFileSync(path.join(out, "stale.json"), "{}");
    run();
    expect(existsSync(path.join(out, "stale.json"))).toBe(false);
  });

  it("fails with every problem at once, and writes nothing", () => {
    edit("career-log.json", (log) => (log[0].source = "nowhere"));
    // Left and middle, then middle and right on the next beat: no lane is safe for both.
    edit("enemies.json", (enemies) => (enemies[0].phases[0].cycles = ["lr"]));
    edit("tracks.json", (tracks) => (tracks[0].file = "missing.mp3"));
    const result = run();
    expect(result.status).toBe(1);
    expect(result.stderr).toContain("no work entry with id \"nowhere\"");
    expect(result.stderr).toContain("cannot be dodged");
    expect(result.stderr).toContain("assets/music/missing.mp3 is missing");
    expect(existsSync(out)).toBe(false);
  });

  it("fails when a pattern cannot be crossed without a fight, or a string is missing in one language", () => {
    edit("patterns.json", (patterns) => patterns.push({ id: "wall", minTier: 0, rows: ["eee"] }));
    edit("i18n/pt-br.json", (strings) => delete strings.menu_play);
    const result = run();
    expect(result.status).toBe(1);
    expect(result.stderr).toContain('patterns.json "wall"');
    expect(result.stderr).toContain('"menu_play" is missing');
  });

  it("fails when the Career Log text no longer matches the portfolio", () => {
    edit("career-log.json", (log) => (log[0].match = "Rewrote"));
    const result = run();
    expect(result.status).toBe(1);
    expect(result.stderr).toContain('no longer starts with "Rewrote"');
  });
});
