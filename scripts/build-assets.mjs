// Checks content and copies what the browser needs into public/assets. Runs before dev and build,
// like build-game-assets.mjs, and exits 1 with every problem found, so a broken Career Log, track or string fails the build.
import { cpSync, mkdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import path from "node:path";
import { createJiti } from "jiti";

const root = process.cwd();
const jiti = createJiti(import.meta.url, { alias: { "@": root }, moduleCache: false });
const dir = process.env.GAME_DIR ?? path.join(root, "content");
const outDir = process.env.GAME_OUT_DIR ?? path.join(root, "public", "assets");

const read = (name) => JSON.parse(readFileSync(path.join(dir, name), "utf8"));
const problems = [];

const { gameStringProblems } = await jiti.import(path.join(root, "lib/strings.ts"));
problems.push(...gameStringProblems(dir));

const tracks = read("tracks.json");
const enemies = read("enemies.json");
const patterns = read("patterns.json");
const environments = read("environments.json");
const credits = read("credits.json");
const log = read("career-log.json");

const { trackProblems } = await jiti.import(path.join(root, "lib/tracks.ts"));
const { enemyProblems } = await jiti.import(path.join(root, "lib/enemies.ts"));
const { parseRow, avoidable } = await jiti.import(path.join(root, "lib/generator.ts"));
const { careerLogProblems } = await jiti.import(path.join(root, "lib/career.ts"));
const { parseCredits } = await jiti.import(path.join(root, "lib/credits.ts"));

problems.push(...trackProblems(tracks), ...enemyProblems(enemies));
for (const track of tracks) {
  try {
    readFileSync(path.join(dir, "assets", "music", track.file));
  } catch {
    problems.push(`tracks.json "${track.id}": assets/music/${track.file} is missing`);
  }
}
for (const pattern of patterns) {
  try {
    if (!avoidable(pattern.rows.map(parseRow), [0, 1, 2])) problems.push(`patterns.json "${pattern.id}": cannot be crossed without a fight`);
  } catch (error) {
    problems.push(`patterns.json "${pattern.id}": ${error.message}`);
  }
}
if (!patterns.some((p) => p.minTier === 0)) problems.push("patterns.json: needs a pattern for tier 0");
if (environments.length === 0) problems.push("environments.json: needs at least one environment");
problems.push(...parseCredits(credits, "content/credits.json").errors);

// The Career Log is checked against the saved portfolio (content/portfolio, from the blog's API) in both languages.
try {
  const { readPortfolio } = await jiti.import(path.join(root, "lib/portfolio.ts"));
  problems.push(...careerLogProblems(log, { en: readPortfolio("en"), "pt-br": readPortfolio("pt-br") }));
} catch (error) {
  problems.push(`career-log.json: could not read the portfolio (${error instanceof Error ? error.message : error})`);
}

if (problems.length > 0) {
  console.error(`[build-assets] ${problems.length} problem(s):\n${problems.map((p) => `  - ${p}`).join("\n")}`);
  process.exit(1);
}

rmSync(outDir, { recursive: true, force: true });
mkdirSync(outDir, { recursive: true });
cpSync(path.join(dir, "assets"), outDir, { recursive: true, filter: (src) => !src.endsWith("CREDITS.md") });
for (const [name, data] of Object.entries({ tracks, enemies, patterns, environments, credits })) {
  writeFileSync(path.join(outDir, `${name}.json`), JSON.stringify(data));
}
console.log(`[build-assets] ${tracks.length} tracks, ${enemies.length} enemies, ${patterns.length} patterns, ${log.length} career entries -> ${path.relative(root, outDir)}`);
